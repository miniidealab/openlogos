# PreToolUse Guard Hook 规格

> 版本：1.0.0
>
> 本文档定义 OpenLogos 的 Claude Code PreToolUse guard hook 机制。该 hook 在 AI 调用 Edit/Write/Bash 工具前执行，硬性拦截无提案的代码修改操作。

## 概述

OpenLogos 的变更管理要求 `launched` 生命周期的项目在修改代码前必须创建变更提案（`openlogos change <slug>`）。此前该规则仅通过 CLAUDE.md 文本约束和 SessionStart hook 提示词注入来"提醒"，AI 可以无视。

PreToolUse guard hook 将该规则从"提醒"升级为"拦截"：在工具层面硬性阻断，AI 物理上无法在没有提案的情况下修改代码。

## 触发条件

Claude Code 的 `PreToolUse` hook 在以下工具调用前触发：

| 工具 | matcher |
|------|---------|
| Edit | 文件编辑 |
| Write | 文件写入 |
| Bash | Shell 命令执行 |

配置于 `.claude/settings.json`：

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Edit|Write|Bash",
        "hooks": [
          {
            "type": "command",
            "command": ".claude/openlogos/bin/guard-check"
          }
        ]
      }
    ]
  }
}
```

## 输入格式

hook 从 stdin 接收 JSON：

```json
{
  "tool_name": "Edit",
  "tool_input": {
    "file_path": "/absolute/path/to/file.ts",
    "old_string": "...",
    "new_string": "..."
  }
}
```

对于 Bash 工具：

```json
{
  "tool_name": "Bash",
  "tool_input": {
    "command": "sed -i 's/foo/bar/' src/index.ts"
  }
}
```

## 判定逻辑

```
┌──────────────────────────────────────────────┐
│ 1. 读取 logos/logos-project.yaml             │
│    1a. 所有模块 lifecycle 均为 initial?       │
│        → YES: exit 0（放行，不受限）          │
│    1b. 目标仅归属 initial 模块?               │
│        （按文件归属判定，混合生命周期项目）   │
│        → YES: exit 0（放行，不受提案范围限制）│
│    → NO: 继续检查                            │
├──────────────────────────────────────────────┤
│ 2. 检查 logos/.openlogos-guard               │
│    文件存在?                                 │
│    → YES: exit 0（有活跃提案，放行）          │
│    → NO: 继续检查白名单                      │
├──────────────────────────────────────────────┤
│ 3. 检查白名单                                │
│    目标文件/命令在白名单内?                   │
│    → YES: exit 0（豁免，放行）                │
│    → NO: exit 2（阻断）                      │
└──────────────────────────────────────────────┘
```

- 第 1 步之前，保护范围变更与部署审批受限命令、已配置门禁的环境登记表、guard 自有状态的写入检查先行，结论不受 lifecycle 影响（见 §版本控制内容保护与事后检查（规范性））。
- 第 1b 步「目标仅归属 initial 模块」即 `initial_owned`，归属规则、目录目标、Bash 逐路径与事后检查的接入点见 §按文件归属的模块生命周期判定（module-lifecycle-guard，规范性）；不可豁免项不参与归属。
- 第 2 步「有活跃提案，放行」受 `proposal_step` 收窄（见各宿主合同与 plan 阶段写入 allowlist）；第 1b 步放行的目标先于第 2 步，不受任何提案的范围限制。

## 白名单规则

### 文件路径白名单（Edit/Write 工具）

以下路径的文件始终允许修改，无论 guard 文件是否存在：

| 路径模式 | 原因 |
|----------|------|
| `logos/changes/**` | 提案目录本身（创建提案时需要写入） |
| `logos/.openlogos-guard` | guard 文件本身（CLI 写入） |
| `logos/logos-project.yaml` | 项目索引（CLI 和 Skill 写入） |
| `README.md` / `README.*.md` | 项目说明文件 |
| `CLAUDE.md` | AI 指令文件（sync 写入） |
| `AGENTS.md` | AI 指令文件（sync 写入） |
| `opencode.json` | OpenCode 配置（sync 写入） |
| `.claude/**` | Claude Code 插件目录（sync 写入） |
| `.opencode/**` | OpenCode 插件目录（sync 写入） |
| `.codex-plugin/**` | Codex 插件目录（sync 写入） |
| `.cursor/**` | Cursor 规则目录（sync 写入） |
| `logos/skills/**` | Skills 目录（sync 写入） |
| `logos/spec/**` | 规格目录（sync 写入） |

**`.gitignore` 移出白名单（guard-versioned-content-scope，C14）**：`.gitignore` 决定哪些内容进入版本控制，而 guard 以「是否进入版本控制」为保护判据，它本身就是保护范围的来源。继续放在白名单内，AI 可以先把源码目录写进 `.gitignore`，再在被忽略的范围内写代码，绕开整个门禁。因此 `.gitignore`（任意层级）不再属于白名单；它与 `.git/info/exclude`、`core.excludesFile` 指向的项目内文件一起，按 §版本控制内容保护与事后检查（规范性）「受保护判定」第 4 步受保护。`.gitignore` 托管区块只由经人类确认的 `openlogos ignore` 与按已确认配置重渲染的 `openlogos sync` 写入。本条在 git 判据生效与非 git 回落两种模式下都适用（回落时保护 `.gitignore` 只会更保守）。

**reference 与基线 staging 改由 `guard.exempt` 表达**：`logos/resources/reference` 及其后代、`logos/resources/verify/baseline-seed-runs/<run_id>/staging` 及其后代不再是硬编码白名单项，改为 `logos.config.json` 中 `guard.exempt` 的内置默认值（缺省时生效，用户可增删）。缺省配置下放行范围与匹配约束与原 R-REF / R-STAGING 逐项一致，见 §资料目录与基线 staging 默认路径豁免（规范性）与 §版本控制内容保护与事后检查（规范性）「guard.exempt 与内置默认」。

### Bash 命令白名单

以下命令模式始终允许执行：

| 模式 | 原因 |
|------|------|
| `openlogos *` | OpenLogos CLI 命令 |
| `git *`（非 push） | Git 操作（查看状态、提交等） |
| `npm test` / `vitest` / `jest` | 测试命令 |
| `npm run build` / `npm run dev` | 构建命令 |
| `ls` / `cat` / `find` / `grep` / `head` / `tail` | 只读命令 |
| `cd` / `pwd` / `echo`（无重定向） | 无副作用命令 |
| `node -e` / `python3 -c`（无文件写入） | 计算命令 |

**按段匹配（verify-smoke-guard-fixes-0-15-20，决策 C04）**：本表是**逐段**匹配的模式——非 git 回落时，复合命令先按顶层分隔符拆段（见 §Bash 非 git 回落的复合命令逐段判定），只有**每一段**都命中本表才凭白名单放行。`cd` 在本表内只表示「该段无副作用」，它改变的工作目录会影响后续写入段相对目标的解析（同节「有效工作目录」）。单条命令的匹配结果不变。

### Bash 写入操作检测模式

以下模式被视为文件写入操作，在无 guard 时阻断：

| 模式 | 说明 |
|------|------|
| `>` / `>>` | 重定向写入 |
| `sed -i` | 原地编辑 |
| `tee` | 写入文件 |
| `mv` / `cp` / `rm` / `mkdir -p` | 文件系统修改 |
| `chmod` / `chown` | 权限修改 |
| `npm install` / `npm uninstall` | 依赖修改 |
| ~~`git push`~~ | ~~远程推送~~（过时：见下方澄清，`git push` 实际已在 Bash 命令安全白名单内、guard 始终放行，不属被阻断写操作） |

**例外**：命中写入模式不直接等于阻断——写入目标经路径提取后逐一走文件路径白名单与管辖边界判定（见 §Bash 写命令路径提取与逐路径管辖判定）：全部目标在项目根之外或白名单内仍然放行；解析不出目标的形态维持无条件阻断（fail-closed）。

**按段匹配**：非 git 回落时本表同样逐段匹配，模式不再只锚定整条命令的开头——`true; rm src/x` 的第二段命中 `rm`，按该段做路径提取与逐路径管辖判定。命令替换、反引号、进程替换与 heredoc 中出现本表模式时按解析不出阻断（见 §Bash 非 git 回落的复合命令逐段判定）。

**澄清（`git push` 始终放行）**：`git push` 实际已在 guard-check 的 Bash 命令安全白名单内（`BASH_SAFE_PATTERNS` 含 `^git push`），guard **从不拦截 `git push`**——上表把 `git push` 列为被阻断写操作属过时描述，已划除。因此全自动 / 无人值守模式**无需任何 marker 或 guard 例外**即可自动 `git push`；是否自动推送的唯一约束来自生成的指令文本（AGENTS.md/CLAUDE.md）：全自动下指令文本授权 AI 自动 push，半自动 / 手动下要求人工确认。

## 输出格式

### 放行（exit 0）

无输出或输出空 JSON：

```json
{}
```

### 阻断（exit 2）

**双通道输出（fix-guard-check-external-path-and-stderr）**：Claude Code 对 PreToolUse hook 的 exit 2 **读取 stderr** 展示拦截原因；stdout JSON 仅旧协议向后兼容。阻断时必须同时输出两个通道：

stdout 输出 JSON（结构与字面内容保持不变，旧协议宿主零影响）：

```json
{
  "reason": "⛔ 变更管理拦截：项目处于 launched 生命周期，但没有活跃的变更提案。请先运行 `openlogos change <slug>` 创建提案后再修改代码。"
}
```

stderr 同步输出同一 reason 的可读文本（`printf '%b\n' "$msg" >&2` 等价写法，`\n` 转义按可读换行展开）。

任何阻断路径（含 Step 0 fail-closed）不得出现「exit 2 但 stderr 为空」的形态——否则 Claude Code 侧只显示 "No stderr output"，可操作指引整体丢失。

Claude Code 会将 stderr 中的 reason 展示给 AI，AI 会据此调整行为（创建提案）。

## 部署方式

guard-check 脚本由 `openlogos init` / `openlogos sync` 自动部署到 `.claude/openlogos/bin/guard-check`，并自动更新 `.claude/settings.json` 中的 PreToolUse hook 配置。

部署条件：
- `aiTool` 包含 `claude-code` 或为 `all`
- 项目已初始化（`logos/logos.config.json` 存在）

## 与现有机制的关系

| 机制 | 层级 | 作用 |
|------|------|------|
| CLAUDE.md 文本约束 | 提示词 | 告知 AI 规则（可被无视） |
| SessionStart hook | 会话开始 | 注入上下文提醒（可被无视） |
| **PreToolUse guard hook** | **工具执行前** | **硬性拦截（无法绕过）** |

三层机制互补：CLAUDE.md 让 AI "知道"规则，SessionStart 让 AI "记住"当前状态，PreToolUse 让 AI "无法违反"规则。

## plan 阶段写入 allowlist（GUI 原型路径例外）

本节定义 guard 在 **plan 阶段**对 GUI 项目 UI 原型路径的**受限放行**规则。它是既有「文件路径白名单」（§白名单规则）之上、
**仅在 plan 阶段生效且仅针对单一原型路径**的窄例外，服务于 UI-first 特性「把 UI/UX 原型确认前移到批准提案门」。

### 背景与动机

UI-first 特性要求：对已 `launched` 的 GUI 产品项目，当本次提案「动了界面」（`ui_impact:true`）时，
change-writer 在 **plan 阶段**（`plan-exit` 门**之前**）就用 ui-ux-pro-max 产出界面原型，
**原型直接作为 page-design delta 写入** `deltas/prd/2-product-design/2-page-design/core-NN-<slug>.html`。

但 SessionStart 上下文注入与既有流程口径要求 **plan 阶段不得写 delta**（`writing` / `ready-to-delta` 分支注入
"Do not write deltas or source code yet"）。若 guard 一律阻断 plan 阶段的 `deltas/**` 写入，则原型无法在门前产出，
UI-first 的核心价值不成立。因此需要一处**精确、最小**的写入例外。

### allowlist 规则（仅放行原型路径）

在 plan 阶段（提案 `proposal_step ∈ {writing, ready-to-delta}`，即 `PLAN_APPROVED` marker 尚不存在时），
guard 对 Edit/Write 目标路径与 Bash 写入操作目标应用以下判定：

| 目标路径 | plan 阶段行为 | 原因 |
|----------|--------------|------|
| `deltas/prd/2-product-design/2-page-design/*.html` | **放行** | UI-first 原型：GUI 项目在 plan-exit 门前产出的 page-design 原型 delta（`write-ui-prototype` 节点产物） |
| 其余 `deltas/**`（含 `deltas/spec/**`、`deltas/prd/**` 的非原型路径、`.md` 规格 / skill delta 等） | **禁止**（有 guard 时按提案范围、无匹配则阻断） | 规格 / skill delta 属 `spec` subflow 的 `write-delta` 节点产物，须在 `plan-exit` 之后（门后）产出 |

- **仅放行叶子原型 `.html`**：allowlist **只**匹配 `2-page-design/` 目录下的 `*.html` 原型文件；该目录下 `.html` 以外的路径、
  以及 `2-page-design/` 之外的任何 `deltas/**` 路径，在 plan 阶段均**不因本例外放行**。
- **提案目录 `design-system.json`（ui-ux-pro-max 令牌）** 落在 `logos/changes/<slug>/` 提案目录下，已被既有
  `logos/changes/**` 白名单（§文件路径白名单）覆盖，**无需本例外额外放行**。
- **plan 阶段之外不受本例外影响**：`plan-exit` 门放行（`PLAN_APPROVED` 存在）后进入 `spec` / 后续阶段，
  `deltas/**` 的写入按既有 guard 规则（有活跃 guard 文件 → 放行）处理，本节的 plan 阶段窄例外不再介入。
- **非 GUI 项目 / `ui_impact:false`**：不产出原型、不触发本路径写入；本例外对其**无任何影响**（流程零改动）。

### 授权链（producer 写入无新授权）

- producer = **change-writer**（由 driver 在 plan 节点派发），其原型写入的**授权即来自本 plan 阶段 allowlist**——
  越界路径（非 `2-page-design/*.html`）在 plan 阶段仍被 guard 拒。
- 该授权与「写 `proposal.md` / `tasks.md`」的门前普通内容生成**同级**：**不新增门、不新增确认标记、不新增独立授权**。
  唯一人类确认点仍是 `plan-exit`。
- 即：**producer 的原型写入由此 allowlist 授权，无新授权**——guard 从「一律禁写 plan 阶段 delta」放宽为
  「plan 阶段仅放行原型路径」，这是唯一的授权来源。

### 三处口径一致（单一放行边界）

本 allowlist 与另外两处 UI-first 例外**共享完全相同的路径边界**（`deltas/prd/2-product-design/2-page-design/*.html`），
不得各自定义不同的放行范围：

1. **F1 ordering 例外**（`spec/flow-spec.md`）：`flow-derive` 仅当出现**非原型的规格 delta**、或 `plan-exit` 已放行时
   才视为进入 spec 阶段；ordering 例外**仅限** `2-page-design/*.html` 叶子原型。
2. **SessionStart `writing` / `ready-to-delta` 分支注入的 GUI + `ui_impact` 例外**（源模板 `plugin/bin/openlogos-phase`
   与 `plugin-codex/session-start.sh`）：注入文本加「GUI 项目 + 本次触及 UI 时，允许在 plan 阶段产出 page-design 原型 delta
   （`deltas/prd/2-product-design/2-page-design/*.html`）；其余 delta 仍禁于 plan 阶段」。
3. **本 guard plan 阶段写入 allowlist**：工具执行层**硬性**只放行同一路径。

三者构成「指令层告知（SessionStart）+ 派生层不误判（flow-derive）+ 执行层硬放行（guard）」的一致边界。
**任一处的放行范围收窄或放宽，另两处必须同步**——否则出现「指令允许但 guard 拦」或「guard 放行但被 flow-derive 误判进入 spec」
的口径分裂。

### [code] 触点（本 delta 只定契约）

- `plugin/bin/guard-check` 与其 sync 部署副本 `.claude/openlogos/bin/guard-check` 落实「plan 阶段写入 allowlist
  仅放行 `2-page-design/*.html` 原型路径」的判定（改源、sync 分发部署副本，对齐 dogfooding 铁律）。
- plan 阶段的判定依据（`proposal_step` / `PLAN_APPROVED` 存在性）沿用既有派生，不新增状态源。
- guard 的其余判定逻辑（§判定逻辑：全部 initial 放行 / 仅归属 initial 模块的目标放行 → guard 文件存在放行 → 白名单）与既有 Bash 安全白名单
  （含 `^git push` 始终放行，见 §白名单规则「`git push` 始终放行」澄清）**均保持不变**，本节仅在 plan 阶段叠加此单一原型路径例外。
- 仅归属 initial 模块的目标（`initial_owned`，§按文件归属的模块生命周期判定（module-lifecycle-guard，规范性））在活跃提案检查之前放行，plan 阶段写入 allowlist 不对其收窄；本节原型路径边界本身不变。

## ZCode PreToolUse 兼容层与 fail-closed 契约

### 配置与部署位置

- ZCode Hooks 随 OpenLogos plugin 的标准 `hooks/hooks.json` 自动发现，命令指向同一 plugin 内的共享 Node.js runtime。
- 不向项目 `.zcode/config.json` 写入 Hooks：当前 ZCode 项目级该配置中的 hooks 不作为可靠团队分发入口，且该文件属于用户配置。
- plugin manifest 不重复声明已由标准 `hooks/hooks.json` 自动发现的 Hooks，避免同一事件执行两次。
- Hook 命令通过 `ZCODE_PLUGIN_ROOT` 或等价 plugin root 环境定位随包 runtime，不依赖仓库源码绝对路径。

### 输入归一化

Runtime 从 stdin 读取且只读取一条 JSON 事件。ZCode Adapter 接受官方 camelCase 字段及 Claude 兼容 snake_case alias，并归一化为宿主无关结构：

| 规范字段 | 接受字段 |
|---|---|
| sessionId | `sessionId` / `session_id` |
| hookEventName | `hookEventName` / `hook_event_name` |
| toolName | `toolName` / `tool_name` |
| toolInput | `toolInput` / `tool_input` |
| cwd | `cwd` |

- 同义字段只出现一套时正常接受；两套值深度相等时接受一次；值冲突、类型错误或缺必需字段时 deny。
- `cwd` 和事件内路径只是输入，不是信任根；项目根必须从配置事实解析，所有文件路径 realpath/规范化后再决策。
- Edit/Write/Notebook 等文件工具提取目标路径；Bash/通用命令工具必须识别直接及间接写盘，无法可靠归类的潜在写操作 deny。

### 共享决策与 `proposal_step` allowlist

ZCode Adapter 只做字段、输出和退出码转换，写入授权完全委托共享 Guard Decision Service。服务每次调用重新读取磁盘，不缓存 SessionStart 授权：

| 状态 | 写入规则 |
|---|---|
| initial | 全部模块非 launched：保持既有 initial 规则；混合生命周期项目中 `initial_owned` 的目标放行，先于其余各行（§按文件归属的模块生命周期判定（module-lifecycle-guard，规范性）） |
| launched 无 guard | 源码、规格和其它非安全写入 deny；只读不受影响 |
| writing / ready-to-delta | 仅当前阶段明确许可的 proposal/tasks；GUI 原型例外沿用既有精确路径规则 |
| delta-writing | 仅当前提案 `deltas/**` 与该提案 `tasks.md` 对应勾选写入 |
| ready-to-merge | 停止新增/修改 delta，提示 merge 人类确认点 |
| merge-generated | 仅 MERGE_PROMPT 指定的规格合并范围 |
| coding | 仅已批准切片定义的业务代码、UT/ST、reporter 与对应 tasks |

路径穿越、symlink 逃逸、不同 active slug、guard 与 tasks 状态矛盾均 deny。允许范围不得因为 ZCode 宿主扩大。

### 输出与退出语义

#### 放行

stdout 输出一条合法 Hook JSON，使用 `hookSpecificOutput.permissionDecision: "allow"` 或 ZCode 当前官方等价字段；进程 exit 0。stdout 不得混入日志。

#### 阻断

stdout 输出一条合法 Hook JSON，至少包含 `hookSpecificOutput.permissionDecision: "deny"` 与可操作的 `permissionDecisionReason`；随后 exit 2，确保工具在执行前被硬阻断。

#### 异常

非法 JSON、别名冲突、未知潜在写工具、项目根/guard 解析失败、决策服务异常都按阻断处理。诊断写 stderr，stdout 仍保持协议 JSON。禁止仅以其它非零退出表示安全失败，因为宿主可把一般 Hook 非零视为可恢复故障而继续工具。

### SessionStart 配合

- SessionStart 使用 `hookSpecificOutput.additionalContext` 注入当前 lifecycle、slug、`proposal_step`、允许范围和下一确认点。
- SessionStart 是指导上下文，不是授权凭据；PreToolUse 必须重新读取状态。
- Hook 配置和 plugin 快照按新 session 生效。sync/launch 后输出应提示重开 session，但既有 session 的每次 PreToolUse 仍须按最新磁盘状态收紧。

### 安全验证矩阵

- camelCase、snake_case、相等双字段、冲突双字段。
- allow 路径、源码路径、提案外路径、`..` 穿越、symlink 逃逸、未知写工具。
- 无 guard、delta-writing、ready-to-merge、merge-generated、coding。
- 损坏 stdin、缺 runtime、决策异常、stdout 日志污染。
- 自动化测试必须断言响应体、reason、exit code 与目标哈希；真实 ZCode smoke 复验 allow 和 exit 2 deny。

## Qoder PreToolUse 字段映射与 fail-closed 契约

### 配置与启动位置

- OpenLogos Qoder plugin 使用约定目录 `hooks/hooks.json` 注册 SessionStart 与 PreToolUse；避免与 manifest 显式声明重复加载。
- command 通过双引号包裹的 `${QODER_PLUGIN_ROOT}` 或等价 argv 形式定位随包 runtime，不依赖源码路径或 shell 当前目录。
- OpenLogos 不覆盖用户 Qoder settings、permissions 或其它插件配置；Hook owner 只限自身 plugin。

### 输入归一化

Runtime 从 stdin 限长读取一个 JSON 对象，Qoder Adapter 接受官方字段并转换为宿主无关事件：

| 内部字段 | Qoder 输入 | 要求 |
|---|---|---|
| sessionId | `session_id` | 非空字符串 |
| hookEventName | `hook_event_name` | 与入口严格一致 |
| cwd | `cwd` | 只作定位输入，不作信任根 |
| toolName | `tool_name` | PreToolUse 必需 |
| toolInput | `tool_input` | PreToolUse 必需对象 |
| toolUseId | `tool_use_id`（若提供） | 仅作关联，不参与授权扩大 |

- 缺失字段、类型错误、超长 stdin、多对象尾随数据或事件名不匹配均 deny。
- 文件工具提取所有候选路径；Bash/命令/MCP 等潜在写工具识别直接和间接写盘。无法可靠证明只读时按写操作评估或 deny。
- 所有路径按项目配置定位根目录，经绝对化、realpath、symlink 和边界检查后交给共享决策。

### 共享 `proposal_step` 决策

Qoder Adapter 不实现 allowlist，只调用共享 `GuardDecisionService`。服务每次 PreToolUse 重读磁盘：

| 状态 | 写入规则 |
|---|---|
| initial | 全部模块非 launched：沿用既有 initial 规则；混合生命周期项目中 `initial_owned` 的目标放行，先于其余各行（§按文件归属的模块生命周期判定（module-lifecycle-guard，规范性）） |
| launched 无 guard | 源码、规格及其它非安全写入 deny |
| writing / ready-to-delta | 仅当前阶段 proposal/tasks 与精确 UI 原型例外 |
| delta-writing | 仅当前提案 `deltas/**` 和该提案 `tasks.md` |
| ready-to-merge | 停止 delta 写入并提示 merge 人类确认点 |
| merge-generated | 仅 MERGE_PROMPT 指定合并目标 |
| coding | 仅批准切片的业务代码、UT/ST、reporter 与 tasks |

不同 active slug、路径穿越、symlink 逃逸、guard/tasks/marker 矛盾和未知 owner 均 deny；Qoder 宿主不得扩大任何阶段范围。

### 输出与退出语义

#### 放行

stdout 输出一条合法 JSON，`hookSpecificOutput.hookEventName="PreToolUse"`、`permissionDecision="allow"`；exit 0。日志只写 stderr。

#### 阻断

stdout 输出同一事件的 `permissionDecision="deny"` 与非空 `permissionDecisionReason`；同时 exit 2。测试必须同时观察协议体、reason、exit code 和目标未变化。

#### 异常

非法 JSON、缺字段、未知潜在写工具、项目根/guard 解析失败或共享服务异常必须捕获并转为协议 deny + exit 2。Qoder 对其它非零退出按非阻断错误处理，因此 exit 1/一般异常不得作为 hard guard 实现或验收证据。

### SessionStart 配合

- SessionStart exit 0 输出 `hookEventName="SessionStart"` 与 `additionalContext`，内容含 lifecycle、slug、`proposal_step`、允许范围和下一确认点。
- SessionStart 是静态指导，不是授权凭据；PreToolUse 必须重读磁盘。
- 插件/Hook 快照刷新后建议新 session，但旧 session 也必须按每次重读的最新事实收紧。

### 安全验证矩阵

- 合法官方输入、缺字段、类型错误、超长/损坏 JSON、错误事件名。
- allow 路径、源码、提案外、`..`、绝对路径、symlink、未知写工具与间接写盘。
- 无 guard、delta-writing、ready-to-merge、merge-generated、coding 与会话内阶段变化。
- allow/deny JSON、stdout 污染、stderr 诊断、exit 0/2/其它非零语义。
- 合同测试与真实 Qoder CLI smoke 均须断言目标哈希；真实 smoke 不得由 wrapper 直调替代。

### 权威参考

- Qoder CLI Hooks：`https://docs.qoder.com/cli/hooks`

## WorkBuddy / CodeBuddy PreToolUse 适配合同

### 配置与启动位置

- OpenLogos WorkBuddy plugin 使用 `hooks/hooks.json` 注册 SessionStart 与 PreToolUse；不得把 Hook 写进 Skill/Command/Agent frontmatter 或重复注册。
- Hook 命令通过双引号包裹的 `${CODEBUDDY_PLUGIN_ROOT}` 或等价 argv-safe 形式定位随包 runtime，不使用虚构变量或仓库源码路径。
- OpenLogos 不覆盖 WorkBuddy settings、permissions、其它插件或原生记忆；Hook owner 仅限自身 plugin identity。

### 输入与工具归一化

Runtime 从 stdin 限长读取一个 JSON 对象，将官方事件字段的 snake_case/camelCase 兼容形态归一化为宿主无关结构。两套同义字段冲突、类型错误、尾随多对象或缺失必需字段时 deny。

| 内部动作 | WorkBuddy/CodeBuddy 工具名示例 | 处理 |
|---|---|---|
| write | `Write`、`write_to_file` | 提取全部候选目标并做路径校验 |
| edit | `Edit`、`replace_in_file` | 同时校验源/目标或所有编辑路径 |
| command | `Bash`、`execute_command` | 分析直接和间接写盘；不能证明只读时按潜在写操作处理 |
| unknown | 未知工具 | 若可能写盘则 fail-closed，不以未识别为 allow |

`cwd` 和输入路径不是信任根。项目根从 OpenLogos 配置事实解析，所有候选经绝对化、realpath、symlink 和边界校验后交给共享服务。

### 共享 `proposal_step` 决策

WorkBuddy Adapter 不实现 allowlist，只调用共享 `GuardDecisionService`。服务每次 PreToolUse 重读 guard、active slug、tasks 与 `proposal_step`：

| 状态 | 写入规则 |
|---|---|
| initial | 全部模块非 launched：沿用既有 initial 规则；混合生命周期项目中 `initial_owned` 的目标放行，先于其余各行（§按文件归属的模块生命周期判定（module-lifecycle-guard，规范性）） |
| launched 无 guard | 源码、规格及其它非安全写入 deny |
| writing / ready-to-delta | 仅当前阶段 proposal/tasks 与既有精确例外 |
| delta-writing | 仅当前提案 `deltas/**` 和对应 `tasks.md` |
| ready-to-merge | 停止 delta 写入并提示 merge 人类确认点 |
| merge-generated | 仅 MERGE_PROMPT 指定合并目标 |
| coding | 仅批准切片的业务代码、UT/ST、reporter 和 tasks |

不同 active slug、路径逃逸、symlink 逃逸、guard/tasks 状态矛盾、未知 owner 和决策异常均 deny；WorkBuddy 宿主不得扩大阶段范围。

### 输出与退出语义

#### 放行

stdout 输出一条合法 JSON，`hookSpecificOutput.hookEventName="PreToolUse"`、`permissionDecision="allow"` 且 `continue=true`；exit 0。日志只写 stderr。

#### 阻断

stdout 输出同一事件的 `permissionDecision="deny"`、`continue=false` 与非空 `permissionDecisionReason`（或官方当前等价 reason 字段）；同时 exit 2。测试必须同时观察响应、reason、退出码和目标未变化。若具体宿主版本对 `continue` 与 hard deny 的组合有额外约束，以“工具绝不执行”为不变量，并在真实 WorkBuddy 5.3.5+ capability probe 中锁定实际协议。

#### 异常

非法/超限 JSON、缺字段、未知潜在写工具、项目根/状态解析失败或共享服务异常必须捕获并转为协议 deny + exit 2。exit 1 或未结构化异常不得作为 hard guard 成功证据。

### SessionStart 配合与记忆隔离

- SessionStart exit 0，输出 `hookEventName="SessionStart"` 与非空 `additionalContext`，内容来自磁盘 lifecycle、slug、`proposal_step`、范围和下一确认点。
- SessionStart 不读取 WorkBuddy 原生记忆，也不是授权凭据；PreToolUse 每次重读磁盘。
- 插件/Hook 刷新后以新 session 验证；旧 session 的下一次 PreToolUse 仍必须按最新事实收紧。

### 安全验证矩阵

- CLI/桌面工具名、snake_case/camelCase、相等双字段、冲突字段。
- allow、源码、提案外、`..`、绝对路径、symlink、未知工具与间接写盘。
- 无 guard、delta-writing、ready-to-merge、merge-generated、coding 与同会话阶段变化。
- 损坏 stdin、runtime/状态异常、stdout 污染、exit 0/2/其它非零。
- UT/ST 与真实 WorkBuddy 5.3.5+ smoke 均断言目标哈希；直接调用 wrapper/runtime 不替代真实宿主。

### 权威参考

- CodeBuddy Hooks：`https://www.codebuddy.cn/docs/cli/hooks`
- CodeBuddy Permissions：`https://www.codebuddy.cn/docs/cli/permissions`
- WorkBuddy Changelog（5.3.5 扩展插件 Hook）：`https://www.codebuddy.cn/docs/workbuddy/Changelog`

## TRAE PreToolUse 非适配与 hard guard 排除合同

### 当前合同状态

OpenLogos 当前没有 TRAE 国际版或 TRAE CN 的可依赖 PreToolUse 映射。国际版 `3.5.91` 与 CN `3.3.93` 的真实内置写入都在项目 `.trae/hooks.json` 拒绝脚本未运行时改变目标文件，因此不得为 TRAE 声明 SessionStart/PreToolUse 支持、协议 normalizer、wrapper 或共享 guard 绑定。

### 不得替代 hard guard 的能力

以下能力只能提供上下文、扩展或人工安全提示，不能成为 OpenLogos 写入授权边界：

- Rules、Skills、自定义 Agent 或 prompt 中的“禁止写入”指令；
- MCP 工具自身的拒绝，因为它不能证明 TRAE 内置 `Write`、编辑或命令工具受控；
- Hooks UI、配置文件存在、客户端二进制字符串或 wrapper 直接调用成功；
- 用户人工确认、工作区 trust/`enabled_folders` 状态或原生记忆中的约定。

OpenLogos 不得静默修改工作区信任状态以激活项目命令，也不得读取 TRAE 原生记忆、账号、settings 或用户资产来推断权限。

### Registry 与运行时约束

1. `AiToolAdapterRegistry` 不登记 `trae`，共享 `GuardDecisionService` 不接受 TRAE 专有事件或工具名映射。
2. 不生成 `.trae/hooks.json`、runtime、manifest、托管 Rules/Skills/Agents/MCP 或其它 guard 资产。
3. `init`、`adopt`、`sync`、`launch` 和 `all` 不得因探测到 TRAE 安装而自动写入资产。
4. 显式选择 `trae` 必须在目标写入前按未知/不支持宿主失败，并保持现有 `.trae/**` 字节不变。

### 未来 PASS 的最低证据

重新评估须由国际版与 CN 的受支持版本分别通过真实宿主矩阵，而不是仅调用 Hook 脚本：

| 类别 | 必须证明的行为 |
|---|---|
| allow | 合法范围内真实工具执行，结果和协议可审计 |
| deny | 真实工具不执行、非空理由、目标 SHA-256 不变 |
| 路径 | 工作区外、`..`、绝对路径、symlink 逃逸均在执行前拒绝 |
| 工具 | 内置写/编辑/命令及未知潜在写工具均覆盖 |
| 异常 | 非法/超限输入、解析失败、runtime 缺失、状态矛盾、超时全部 fail-closed |
| 启用 | 项目资产可可靠启用，且不由 Adapter 静默篡改用户信任状态 |

任一客户端或任一异常路径 fail-open，结论均保持 BLOCKED。只有未来独立提案通过完整矩阵后，才能定义 TRAE 工具名、输入字段、stdout/stderr、退出码与共享决策映射。

## Cursor hooks 部分强度门禁适配合同

### 适用范围与强度声明

Cursor 宿主经 `.cursor/hooks.json` 接入 OpenLogos 写入门禁。与 ZCode / Qoder / WorkBuddy 的完整 PreToolUse 硬拦不同，Cursor 适配为部分强度组合（Registry capability 声明 `preToolUse: false`，capability honesty，D09）。强度只按 OpenLogos **已接入且实测**的事件声明；宿主支持某事件，不代表插件已经接入（guard-versioned-content-scope，C11）：

| 事件 | 强度 | 语义 |
|---|---|---|
| `beforeShellExecution` | **事前轻判** | 保护范围变更受限命令返回 `permission: ask`（宿主能否保证弹出审批以实测为准，不能保证则 deny；两种模式均适用）；launched、git 可用时：能确定写入目标且目标受保护 → deny；其余 allow，并为事后检查拍快照。非 git 回落时沿用既有 shell 判定（安全白名单先判、写入模式、解析不出即阻断） |
| `afterShellExecution` | **事后检查** | 与 Claude Code 共用同一事后检查引擎对比执行前后的受保护内容；反馈能否注入 agent、能否阻断后续以真实宿主实测为准，实测证明之前按事后报告（observe-only）声明 |
| `afterFileEdit` | **事后检测** | 宿主原生编辑完成后按「受保护判定」判定；越界产出检测报告，不能撤销编辑 |
| `preToolUse` | **未接入** | OpenLogos 不在 `.cursor/hooks.json` 注册 `preToolUse`（`CURSOR_HOOK_EVENTS` 不含该事件）。Cursor IDE 与 cursor-agent CLI 的文件编辑**均**只有 `afterFileEdit` 事后报告，不承诺事前阻断。「Cursor IDE 经同一 hooks.json 获得完整 preToolUse 硬拦」的旧表述与实际接线不符，已撤销；IDE preToolUse 接线另行立案 |

分两层承诺：

1. **保护对象一致**：Cursor 与 Claude Code 对同一路径、同一 git 状态给出相同的「是否受保护」结论（共享判据与同一组测试向量）。
2. **阻断能力按已接入事件声明**：上表即全部承诺。任何面向用户的表述（CLI 反馈、AGENTS.md 托管段、根规范、`cursor-adapter.ts` 托管文案）必须如实声明 Cursor（IDE 与 CLI）下写入门禁为部分强度，禁止表述为与 claude-code 等价，禁止宣称 IDE 存在 OpenLogos 的事前编辑硬拦。

### 事件字段归一化

Cursor hook 经 stdin 传入 JSON（snake_case：`hook_event_name`、`workspace_roots`、`conversation_id`、`generation_id` 等）。适配层归一化为共享 GuardDecisionService 的统一输入：

- `beforeShellExecution`：取命令文本。launched、git 可用且无活跃提案时走 §版本控制内容保护与事后检查（规范性）「Bash / PowerShell 判定顺序」的事前轻判，并调用事后检查引擎 `snapshot`；非 git 回落时走既有 Bash 命令判定路径（含安全白名单，如 `openlogos *`、非 push 的 `git *`、`git push`）。保护范围变更受限命令在任何模式下先于其他判定识别。
- `beforeShellExecution` 有活跃提案时的重定向识别（来源变更 cursor-heredoc-redirect-parse，Team #33；细则见功能规格 §2.128）。适用于非 win32、未命中安全白名单、事后检查引擎可用的情形：
  - **识别方式**：「是否有输出重定向」与「重定向目标」取共享 Bash 解析器 `parseShell` 的结果，不再按 ` > ` / ` >> ` 文本匹配与 `/ >{1,2} *([^ ]+)/` 取目标。heredoc 正文与引号内文字不产生重定向。
  - **heredoc 正文的例外**：某个 heredoc 的正文出现下列情形时，按目标无法确定的写入信号处理：
    - 定界符未加引号，且该正文自身含 `$(` 或反引号；
    - 该正文可能由 shell 执行，且自身含 ` > ` / ` >> `。接收方为带它的命令及其后以 `|` 相连的同一管道各段；接收方中有 shell、`eval`、`source`、`.` 命令词，或接收方无法确定（命令词含变量、通配、缺失，为执行包装命令，或位于命令替换 / 子 shell 内），都算可能由 shell 执行。

    其他命令段与其他 heredoc 的正文不参与这两项判断。
  - **相对目标的基准**：执行目录只取输入的 `cwd`，并按 `writeTargets` 的规则随命令中的 `cd` 推进。`cwd` 缺失或 `cd` 参数无法确定时，相对目标无法确定；`workspace_roots` 只用于定位项目根。
  - **判定**：
    - 项目根之外的目标（含 `/dev/null`）按 §管辖边界 不判定；
    - 项目内目标逐个按 proposal_step 范围判定，任一不允许即 deny；
    - 存在无法确定的目标、或命中上一条 heredoc 正文的例外时，按既有阶段规则（plan 阶段、delta-writing、ready-to-merge 拒绝，其余放行）；
    - 项目内目标都允许时 allow；
    - 只命中其余写入模式（`sed -i`、`| tee`、`writeFileSync` 等，仍按整条命令文本匹配）时，按既有阶段规则。
  - **兼容回退**：引擎不可用或解析异常时，结论与拒绝原因都与修复前逐字相同（有活跃提案时不附 `openlogos sync` 补齐提示），保留修复前的已知缺口（只判第一个目标、不识别不带空格的重定向、不考虑执行目录、项目根之外的目标被拒、heredoc 正文中的比较符被当作重定向）。
  - 无活跃提案、initial 与 win32 下的判定不变。
- `afterShellExecution`：取命令文本与调用关联标识，调用事后检查引擎 `check`。
- `afterFileEdit`：取编辑目标路径。launched、git 可用时走「受保护判定」；非 git 回落时走既有文件路径判定路径。
- 调用关联标识：优先使用宿主输入中唯一标识单次 shell 调用的字段；宿主只提供 `generation_id` 时，以 `generation_id` + 命令文本 SHA-256 作为关联键，仅当真实宿主实测证明同一 generation 内不会并发执行字面相同的命令时才可采用；否则按匿名记录处理，不按「最近一次」猜测关联（匿名记录的生命周期见 §版本控制内容保护与事后检查（规范性）「执行记录生命周期」）。实测采用的字段名记录在 `spec/cursor-plugin.md` 与 smoke 报告中。
- 路径判定复用本规范既有白名单规则与 proposal_step 范围收敛逻辑，`.cursor/**` 白名单行同时覆盖 Skills 与 hooks 托管资产的 sync 写入。

### 判定与输出契约

- 每次事件调用重新读取 guard 文件、提案状态与 `logos.config.json` 的 `guard` 配置，无缓存；判定逻辑与其他宿主共用同一 GuardDecisionService 与同一事后检查引擎（部署副本 `.cursor/hooks/openlogos-guard-post.cjs`，与 `plugin/bin/guard-post-check.cjs` 字节一致），Cursor 适配层只做字段转换。
- `beforeShellExecution` allow：输出 `{"permission": "allow"}`，退出码 0。存在待报告项且宿主经实测会把 allow 时的 `agent_message` 送达 agent 时，可附带 `agent_message` 送达待报告项，不改变 allow 结论。
- `beforeShellExecution` deny：输出 `{"permission": "deny", "user_message": "<事实+恢复动作>", "agent_message": "<同上>"}`，退出码 2；原因必须包含 active change、proposal_step、允许范围、目标路径与下一步动作。
- `beforeShellExecution` 遇保护范围变更受限命令（`openlogos exempt add|remove`、`openlogos ignore add|remove`）：输出 `{"permission": "ask", "user_message": "<完整命令原文与影响说明>", "agent_message": "<该命令修改 guard 保护范围，需用户在宿主审批中确认>"}`，由宿主弹出审批；宿主不支持 `ask`，或在自动运行等模式下不能保证弹出审批（以真实宿主实测为准）时按 deny 处理。受限命令的复合形态（`cd` 前缀之外与其他命令组合）一律 deny。
- `afterShellExecution`：发现受保护变化时，输出与 §版本控制内容保护与事后检查（规范性）「反馈内容与送达渠道」同内容的检测报告；宿主是否把该输出注入 agent、退出码是否能阻断后续，以真实宿主实测为准，实测证明之前报告固定声明「本次 shell 命令已执行，以下改动未被阻断，请核查并按需回滚或先立案」。无变化时静默。
- `afterFileEdit` 越界：stdout 输出检测报告（编辑路径、允许范围、固定声明「本次编辑未被阻断（OpenLogos 未接入 Cursor preToolUse），请核查并按需回退」）；范围内静默。
- 报告不得伪装成阻断；deny 不得缺原因。

### fail-closed 契约

| 异常 | shell 前置路径（`beforeShellExecution`）行为 | shell 后置路径（`afterShellExecution`）行为 | 编辑路径行为 |
|---|---|---|---|
| stdin 不可解析 | deny（退出码 2） | 产出「无法安全判断」报告 | 产出「无法安全判断」报告 |
| guard 缺失但提案目录存在 | deny，提示先运行 `openlogos change` | 照常对比并报告 | 产出报告 |
| 提案状态文件损坏 / 决策服务异常 | deny | 产出「无法安全判断」报告 | 产出「无法安全判断」报告 |
| 事后检查引擎缺失或 node 无法执行引擎 | 按非 git 回落判定（既有 shell 判定，解析不出即阻断），并提示运行 `openlogos sync` | 产出「事后检查不可用」报告 | 按非 git 回落判定 |
| git 查询失败（launched、git 判据生效中） | 目标按受保护处理；无法拍快照时按非 git 回落判定 | 产出「无法安全判断」报告，记录保持打开 | 目标按受保护处理 |

任何异常路径不得静默放行 shell 写入，不得静默吞掉编辑或 shell 事后检测；退出码不得伪装成功。

### 部署与幂等

- 托管条目由 `init` / `adopt` / `sync` / `launch` 合并写入 `.cursor/hooks.json`（`version: 1`）：只增改 OpenLogos 托管条目（以托管 command 路径识别），保留用户条目与未知字段；文件不可解析 fail loud 零写入；重复执行零 diff。
- 卸载 / 回滚只移除托管条目。
- 完整资产布局与 hooks.json 合并算法见 `spec/cursor-plugin.md`。

## Claude 宿主项目根定位与部署合同（fix-claude-guard-hook-project-dir-and-sync-deploy）

### hook 注册形态（规范性）

`.claude/settings.json` 中 OpenLogos 自有 hook 的 command **必须**使用 Claude Code 官方项目根环境变量：

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell",
        "hooks": [
          { "type": "command", "command": "\"$CLAUDE_PROJECT_DIR\"/.claude/openlogos/bin/guard-check" }
        ]
      }
    ]
  }
}
```

SessionStart 同形态：`"$CLAUDE_PROJECT_DIR"/.claude/openlogos/bin/openlogos-phase`。三条事后检查 hook 的形态见 §Claude Code hook 注册与引擎分发。本节取代早前配置示例中的相对路径 command 形态——相对形态在非项目根 cwd 会话下不可解析，属缺陷而非可选写法。

**PowerShell 宿主约束**（fix-claude-hook-windows-powershell-fallback）：Claude Code 在 Windows 上用 Git Bash 执行 shell 形式的 hook，找不到 Git Bash 时改用 PowerShell；此时 PreToolUse 失败（退出码不是 0 或 2）由宿主当作阻断。OpenLogos 在 Windows 上以 Git Bash 为运行前提，据此规定：

1. bash 脚本型 hook（guard-check、openlogos-phase）的注册命令，在 bash 下**必须**直接执行脚本，**不得**经 node 或其它解释器中转——门禁入口不依赖 node，node 不可执行时由 guard-check 的 Python 回退解析输入（§输入解析（规范性））。
2. 同一命令在 PowerShell 下**必须**无法成功求值，**不得**写成整体加引号的单个字符串（如 `"${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-check"`——PowerShell 会把它当作字符串表达式求值并以 0 退出，等于放行）。上面的现行写法在 PowerShell 下产生 `ParserError` 并以非 0 退出，宿主据此阻断，即 fail-closed。
3. 以 node 运行的 hook 只用 Claude Code 自行处理的 `${CLAUDE_PROJECT_DIR}` 占位符定位脚本，**不得**使用裸 `$VAR`（PowerShell 下展开为空，路径退化为盘符根）。
4. 托管条目只含 `type` 与 `command`，不使用 `args`、`shell`、`onFailure` 字段。

matcher 覆盖面（fix-windows-platform-compat）：`MultiEdit` 与 `NotebookEdit` 是与 `Edit` / `Write` 同类的文件写入工具，此前未被 matcher 覆盖、写入绕过 guard；`PowerShell` 为 Windows 版 Claude Code 的 shell 工具，按 shell 写入路径判定（见 §Claude Code guard 跨平台可移植性与输入 fail-closed（规范性））。PowerShell 工具名以实施时 Claude Code 实际 hook 输入的 `tool_name` 核实为准；matcher 中列出一个宿主当前不存在的工具名不产生副作用。

**托管识别封闭表**（fix-claude-hook-windows-powershell-fallback，取代原“command 字符串精确匹配、跨分组计数”的判据）：一个 hook 对象是 OpenLogos 托管条目，当且仅当它位于托管分组内，且与封闭表某一行完全相同。

- 托管分组：PreToolUse 为 matcher 是现行 `Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell` 或历史 `Edit|Write|Bash` 的分组；SessionStart、Stop 为无 matcher 的分组；PostToolUse、PostToolUseFailure 为含封闭表完整调用的分组。
- 完全相同：hook 对象只含 `type: "command"` 与 `command`（exec 行另含 `args`），不含其它字段；shell 字符串形式逐字比较 `command`；exec 形式逐个比较 `command` 与 `args` 元素，`args` 元素中的 `\` 视同 `/`。
- 封闭表各行（现行行与历史行）的权威列表见功能规格 §2.105.4：PreToolUse 为本节示例命令与历史相对路径 `.claude/openlogos/bin/guard-check`；SessionStart 为 `"$CLAUDE_PROJECT_DIR"/.claude/openlogos/bin/openlogos-phase` 与历史 `.claude/openlogos/bin/openlogos-phase`；事后检查三事件为现行 `${CLAUDE_PROJECT_DIR}` 形态、历史 `"$CLAUDE_PROJECT_DIR/…"` 形态与历史 exec 形态。
- **宿主等价行**（fix-hook-skill-vitest-e2big，只有 SessionStart 有）：RunLogos 注册的 `node ".claude/openlogos/bin/openlogos-phase-launcher.cjs"`。它位于 SessionStart 的无 matcher 分组、hook 对象只含 `type` 与 `command` 且命令全文逐字相同，**并且** `<项目根>/.claude/openlogos/bin/openlogos-phase-launcher.cjs` 是存在的普通文件时，是与现行行等价的托管入口；缺一项即按用户条目处理。宿主等价行不改写为现行行；SessionStart 存在宿主等价行时它就是保留的那一条，其余托管条目收敛删除，不受「保留第一条的位置」约束，也不追加标准分组。

幂等注册：托管条目（宿主等价行除外）升级迁移为现行行（整个 hook 对象替换为 `{ "type": "command", "command": <现行命令> }`，exec 形式的 `args` 一并移除）；同一事件的多条托管条目收敛为一条，保留第一条的位置（SessionStart 存在宿主等价行时保留宿主等价行）；该事件的托管分组中没有托管条目时追加标准分组。matcher 需要校正时：只含托管条目的分组就地校正（旧 matcher `Edit|Write|Bash` 的托管分组原地升级为新 matcher，不新增第二条）；托管条目与用户条目同组时，原分组保留原 matcher 与用户条目，只把托管条目移入该事件的标准分组，原分组变空时删除——用户条目的触发范围不因迁移改变。写回以对原文的最小文本编辑完成，托管片段之外的字节不变，不得把 settings.json 解析后整文件重新序列化写回（细则见功能规格 §2.105.4）。封闭表之外的条目一律是用户条目，字节与相对顺序不变，包括：引用托管脚本路径的用户命令（如只匹配 `Edit` 的分组里的 `node audit.cjs "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-check"`）、非托管分组里逐字相同的托管命令（不计入“已注册”）、launcher 文件不存在时 RunLogos 注册的 `node ".claude/openlogos/bin/openlogos-phase-launcher.cjs"`、带附加字段的条目与未收录的手工写法。

### 工作目录收敛与 fail-closed（规范性）

guard-check 在一切文件判定之前收敛工作目录：

1. `CLAUDE_PROJECT_DIR` 在场：`cd` 至该目录；`cd` 失败 → exit 2 + 可读 reason（stdout JSON 与 stderr 双通道，见 §阻断（exit 2））。
2. 变量缺失（旧版 Claude Code 兼容窗口）：cwd 存在 `logos/logos.config.json` 才按 cwd 判定；否则 exit 2 + 可读 reason（同上双通道）。
3. **禁止**把「无法确定项目根」落入「非 OpenLogos 项目 → exit 0」分支——该分支的前提是已确认某个项目根且其下无 `logos/logos.config.json`。
4. 收敛后既有判定合同逐项不变：lifecycle 判定、`logos/.openlogos-guard` 存在性、`BASH_SAFE_PATTERNS` 白名单、Edit/Write 绝对路径 realpath 归一化、阻断 reason 结构与 exit 2 语义。
5. 两处 fail-closed 的诊断输出与常规阻断同一双通道合同：stdout `{"reason":...}` JSON + stderr 可读文本，不得只写 stdout（fix-guard-check-external-path-and-stderr）。

### sync 部署合同（规范性）

guard 资产为 `openlogos sync` 托管资产面成员（不再仅 init/adopt 部署）：

- `guard-check` bin：asset-manifest 登记版本化哈希，缺失/漂移即落盘刷新（与 skills/AGENTS.md 同一机制）；
- PreToolUse hook 注册：复用上文幂等迁移语义。

存量项目（guard 功能上线前 init）升级 CLI 后一次 `openlogos sync` 必须补齐硬闸；重复 sync 幂等零变化。非 Claude 宿主项目不部署、不触碰 settings.json。

## 管辖边界（项目根之外路径放行，规范性）

guard 的保护目标是**本项目源码的变更可追溯性**，管辖范围止于项目根。`is_whitelisted_path` 在白名单前缀匹配**之前**先判管辖：

1. **归一化路径判定**：python3/node 归一化产出的 `rel_path` 为 `..` 或以 `../` 开头 → 目标位于项目根之外 → **放行**（return 0，不进入白名单匹配与阻断分支）。
2. **bash 兜底判定**：python3/node 均不可用时的前缀剥离分支，对绝对路径先判是否位于 `$(pwd)/` 之下；不在 → 放行。
3. **裁决权归属**：项目根之外的写入（用户级 `~/.claude/projects/**` 记忆文件、其他仓库、系统临时目录）由宿主自身权限系统裁决；guard 不拦截、不告警、不越权代管。
4. **覆盖面**：Edit/Write 的 `file_path` 判定与 Bash 写入命令的重定向目标判定复用同一函数，管辖边界一致生效；plan 阶段原型 allowlist 的 delta 前缀匹配天然不命中项目外路径，行为不变。
5. **不变量**：项目根之内的判定逐项不变——白名单前缀表、Bash 安全/写入模式、plan 阶段 allowlist、exit 2 阻断合同均保持。管辖边界收窄不构成安全弱化：项目内硬闸零变化，项目外本就不属 guard 保护目标。

## Bash 写命令路径提取与逐路径管辖判定（规范性）

§管辖边界确立了「项目根之外的写入交宿主权限系统」，并要求 Bash 写入命令的目标判定复用 `is_whitelisted_path` 获得同一边界。本节把该要求从「重定向目标」扩展为**路径实参级合同**——修复此前 `rm`/`cp`/`mv`/`mkdir`/`touch`/`chmod`/`chown` 类命令因不提取路径实参而无条件拦截、致管辖边界结构性不可达的缺陷（fix-guard-check-bash-write-target-jurisdiction）。

### 判定顺序（不变）

1. `BASH_SAFE_PATTERNS` 安全白名单（含 `^git push`）**先判**，命中即放行——优先级不变；
2. `BASH_WRITE_PATTERNS` 写入模式匹配，命中进入路径提取与逐路径判定；
3. 未命中任何模式的未知命令默认放行（现行行为不变）。

### 路径提取规则

命中写入模式后按命令形态提取写入目标：

| 命令形态 | 提取规则 |
|---|---|
| `rm` / `mkdir` / `touch` / `chmod` / `chown` | 跳过以 `-` 开头的选项 flag 后，取**全量路径实参** |
| `cp` / `mv` | 跳过选项 flag 后，取**全量实参（含源与目标）** |
| `>` / `>>` 重定向 | 既有 `WRITE_TARGET` 提取保持不变 |
| 其它写模式（`sed -i`、`tee`、`writeFileSync` 等）与解析不出的形态 | 不提取，维持现行无条件阻断 |

**解析不出（fail-closed 边界）**：命令含变量展开（`$VAR`）、命令替换（`$(…)`/反引号）、管道或复合形态（`|`、`&&`、`;`）等无法确定全部路径实参时，**维持现行无条件阻断**，不做部分提取后放行；guard 不实现完整 shell 解析器，解析能力之外一律保守。

### 逐路径管辖判定（放行判据）

每个提取出的路径逐一走既有 `is_whitelisted_path`（含 §管辖边界的项目外放行与白名单前缀匹配）：

- **全部路径均在项目根之外或白名单内** → 放行（exit 0）；项目外路径由宿主权限系统裁决，guard 不越权代管。
- **任一路径在项目根之内且非白名单** → 阻断（exit 2，`block()` 双通道 stdout JSON + stderr 可读指引保持）。

### 三运行时一致

路径提取产物统一交给 `is_whitelisted_path`；其 python3 归一化、node 归一化与 bash 兜底三条路径对同一路径**必须同判**（bash 兜底对绝对路径按 `$(pwd)/` 前缀判管辖）。提取逻辑本身不依赖 python3/node 可用性。

### 不变量

- 项目根之内的拦截/放行判定逐项不变：`WHITELIST_PREFIXES` 前缀表、`BASH_SAFE_PATTERNS`/`BASH_WRITE_PATTERNS` 模式表、拦截文案与 stderr 双通道、plan 阶段原型 allowlist、exit 2 阻断合同均保持。
- 管辖边界收窄不构成安全弱化：任一项目内非白名单路径命中即拦截；解析不出不放宽；硬闸保护面（本项目源码）零收窄。
- Edit/Write 分支判定不因本节改变。

### [code] 触点（本 delta 只定契约）

- `plugin/bin/guard-check` 与其 sync 部署副本 `.claude/openlogos/bin/guard-check` 落实路径提取与逐路径管辖判定（改源、sync 分发部署副本，对齐 dogfooding 铁律；guard-check 为 asset-manifest 托管资产，随 0.14.24 发布刷新存量项目字节）。
- 其它宿主适配层（zcode/qoder/workbuddy/cursor）合同独立成文，不在本节范围。

## 资料目录与基线 staging 默认路径豁免（规范性）

来源变更 fix-guard-reference-baseline-staging-whitelist。launched 且无活跃提案时，guard 此前拦截两类本不属于「本项目源码 / 规格变更」的正常输入，造成流程自相矛盾：

- **参考资料**：信息架构把 `logos/resources/reference/` 定义为需求素材、待办、代码片段、图片、临时资料与笔记的存放处，维护它不改变任何规格或源码，却被要求先建提案；
- **基线 staging**：`spec/logos-project.md` 与 S33 规定 AI 在 `begin` 之后把逆向产物写入 `baseline-seed-runs/<run_id>/staging/`、再由 `baseline-seed commit` 校验提交；guard 拦截该写入，逼用户手改白名单或建临时提案。

本节把两类路径纳入内置默认豁免，**不新增配置开关、白名单管理命令、审批标记或 run 状态解析**。

### 匹配规则（按规范化相对路径的完整目录段）

判定对象为 `is_whitelisted_path` 既有归一化产出的项目根相对路径 `rel_path`（管辖边界判定在前，项目外路径已先行放行）。新增两条规则：

| 规则 | 命中条件 |
|---|---|
| R-REF | `rel_path` 恰为 `logos/resources/reference`，或以 `logos/resources/reference/` 开头 |
| R-STAGING | `rel_path` 按 `/` 切段后：前 4 段恰为 `logos` / `resources` / `verify` / `baseline-seed-runs`；第 5 段为 `<run_id>`，满足既有 run_id 标识符约束 `^[A-Za-z0-9][A-Za-z0-9._-]*$` 且不含 `..`；第 6 段恰为 `staging`；其后可有 0 个或多个后代段 |

两条规则共同的保守约束：

1. **完整段匹配**：R-REF 以「恰等于目录」或「目录 + `/`」判定，`reference-evil`、`references` 不命中；R-STAGING 逐段相等比较，`staging-backup`、`staging.old` 不命中。
2. **单层 run_id**：缺 run_id（`baseline-seed-runs/staging/...` 中 `staging` 被当作 run_id 时，第 6 段须再为 `staging` 才命中）、多层伪 run 路径（`baseline-seed-runs/a/b/staging/...`）不命中。
3. **点段与空段不命中**：`rel_path` 中任一段为 `.`、`..` 或空段（`//`）时，两条新规则**均不命中**，按原规则判定。python3/node 归一化已消去点段；bash 兜底分支不做词法归一化，此约束保证兜底只会更保守、不会更宽松。
4. **符号链接不放宽**：python3/node 归一化解析最深已存在祖先的真实路径；reference 或 staging 下指向项目内其他位置的符号链接按解析后的真实路径判定，不因入口位于豁免目录而放行。

### 仍受保护的相邻路径（launched 无提案时照常 exit 2）

| 路径 | 原因 |
|---|---|
| `baseline-seed-runs/<run_id>/run.json` | run 记录（含签发 nonce），仅 CLI 写入 |
| `baseline-seed-runs/<run_id>/commit-journal.json` | 提交日志，事务恢复依据 |
| `baseline-seed-runs/<run_id>/resolved/**` | commit 对账后的最终内容，恢复用 |
| `baseline-seed-runs/<run_id>/backup/**` | 提交前备份，回滚用 |
| `baseline-seed-runs/<module>.commit.lock` 及 run 根目录其它文件 | 模块提交锁与 CLI 受控状态 |
| `logos/resources/verify/` 下 staging 之外的一切（`test-results.jsonl`、`baseline-events.jsonl`、验收报告等） | 验收证据与审计账本 |
| `logos/resources/` 下 reference 之外的正式规格（PRD、API、DB、测试规格等）与源码 | 变更可追溯性的保护对象 |

begin 所需的逻辑计划 manifest 放在已豁免的 `logos/resources/reference/temp/` 等位置即可，**不为此开放 run 根目录**。正式基线的唯一写入入口仍是 `baseline-seed commit`（begin/commit 校验、nonce 核对、事务恢复与锁均不变）。

### Bash 写入复用

- Bash 重定向目标（既有 `WRITE_TARGET` 提取）与 `rm`/`cp`/`mv`/`mkdir`/`touch`/`chmod`/`chown` 路径实参（§Bash 写命令路径提取与逐路径管辖判定）均经 `is_whitelisted_path` 判定，自动获得两条新规则，无需另写分支。
- 逐路径判定语义不变：**全部**提取路径均在项目外或白名单内才放行；混合目标中任一路径为项目内非白名单（如 `cp logos/resources/reference/a.md src/a.md`）→ 阻断。
- 解析能力不扩展：对**未先命中 `BASH_SAFE_PATTERNS`、进入写模式检查**的命令，变量展开、命令替换、管道、复合命令、`sed -i`/`tee`/`writeFileSync` 等不提取目标的形态维持现行无条件阻断（如 `tee logos/resources/reference/a.md`、`sed -i ... logos/resources/reference/a.md`）；正常文件产出优先使用 Edit/Write。
- `BASH_SAFE_PATTERNS` 先判的优先级不变：命中安全模式的命令（如以 `echo ` 开头的 `echo x | tee logos/resources/reference/a.md`）在写模式与路径提取之前即放行，本节不改变该既有行为，也不以新增阻断规则覆盖它。

### 三运行时一致（函数层合同）

本条约束对象是 **`is_whitelisted_path` 函数**的三条归一化分支：对不含点段 / 空段的输入，python3 归一化、node 归一化与 bash 兜底三条分支对两条新规则**必须同判**（放行集合与阻断集合一致）；对含点段的原始输入，bash 兜底允许比 python3/node 更保守（不命中新规则），不得更宽松。

**测试层级**：完整 hook 读取 `tool_name` / `tool_input` 与解析模块 lifecycle 依赖 python3 或 node（既有行为，本案不改）；两者均不可用时 hook 在到达路径判定前即按既有逻辑返回，**本案不承诺完整 hook 在无 python3 / node 环境下可工作**，也不为此扩展 hook 的无运行时 JSON / YAML 解析能力。因此：bash 兜底分支的一致性在函数层验证（加载分发源中的真实 `WHITELIST_PREFIXES` 与 `is_whitelisted_path`，在受控 PATH 下调用，不得另写规则副本）；调用完整 hook 的用例限定在 python3 或 node 可用的环境。

### 不变量

- 既有 `WHITELIST_PREFIXES` 前缀表、`BASH_SAFE_PATTERNS` / `BASH_WRITE_PATTERNS`、管辖边界、plan 阶段原型 allowlist、有活跃提案时的放行语义、拦截文案与 stderr 双通道、exit 2 合同均不变。
- 不放开整个 `logos/resources/`、`logos/resources/verify/` 或 `baseline-seed-runs/`。

### [code] 触点（本 delta 只定契约）

- 改分发源 `plugin/bin/guard-check`（`is_whitelisted_path` 内在前缀表匹配后追加两条规则）；`.claude/openlogos/bin/guard-check` 等托管副本经既有 init / sync 与资产 manifest 分发获得，不作为独立事实源手改。
- 其它宿主适配层（zcode/qoder/workbuddy/cursor）若复用同一 guard 判定则随之生效；各自合同不在本节改写范围。

## Claude Code guard 跨平台可移植性与输入 fail-closed（规范性）

来源变更 fix-windows-platform-compat。约束依据见架构文档「五十二、Windows 平台兼容约束」52.1 / 52.4 / 52.5。本节约束分发源 `plugin/bin/guard-check`（及同源的 `plugin/bin/openlogos-phase` 中对应的输入与探测逻辑）；托管副本经既有 init / sync 与资产 manifest 分发获得。

### 缺陷形态

Windows 上 guard-check 读取 `tool_name` 的两条路径同时失效：`python3` 常为可被 `command -v` 发现、但运行即失败的微软商店占位别名；node 分支读 `/dev/stdin`，Windows 版 Node 解析为 `<盘>:\dev\stdin` 而 ENOENT。两步皆败时 `TOOL_NAME` 为空，落入「其它工具一律放行」分支——**launched 项目无活跃提案时 Edit / Write / Bash 全部放行，且无任何报错**。即使 python 可用，原生 Windows 下 `os.path.relpath` / `path.relative` 产出的相对路径为 `\` 分隔，与 `/` 前缀白名单及 plan 阶段 delta 收窄前缀比较，造成误拦与收窄失效。

### 输入解析（规范性）

1. **node 为主路径**：以 `node -e` 解析 hook 输入 JSON，stdin 以 `require('fs').readFileSync(0, 'utf-8')` 读取；**禁止**读取 `/dev/stdin`。node 是 OpenLogos 运行前提，正常环境下该路径必然可用。
2. **Python 仅在真实可执行时使用**：候选依次 `python3` → `python` → `py -3`，以执行 `-c "import sys"` 退出 0 为可用判据；**禁止**以 `command -v python3` 作为可用判据，**禁止** `if command -v python3 … elif node …` 这种「探测为真即不再尝试 node」的结构。探测结果在一次 hook 调用内复用。
3. `tool_name`、`tool_input.file_path`、`tool_input.notebook_path`、`tool_input.command`、`ACTIVE_SLUG` 等全部字段读取走同一解析实现，不得各自一套探测。

### 输入不可解析时 fail-closed（规范性）

- stdin 非空、但所有可用解析路径均无法得到 `tool_name`（JSON 非法、解析器全部不可用、字段缺失）时：**exit 2**，reason 说明「guard 无法解析 hook 输入，写入门禁无法判定」并提示检查 node 是否可用；输出遵循 §阻断（exit 2）双通道合同（stdout JSON + stderr 可读文本）。
- 本条取代 §资料目录与基线 staging 默认路径豁免「三运行时一致（函数层合同）」中「本案不承诺完整 hook 在无 python3 / node 环境下可工作」的边界表述在**结论**上的含义：无运行时时 hook 仍不承诺放行任何写入，而是 fail-closed；该节关于 `is_whitelisted_path` 三分支同判的函数层合同不变。
- 与 ZCode / Qoder / Cursor / WorkBuddy 适配层既有「解析失败 fail-closed」契约同口径。
- 不改变的放行：已成功解析出 `tool_name` 且属于只读工具（Read / Glob / Grep 等）时，维持 exit 0。

### 工具覆盖（规范性）

| tool_name | 判定路径 | 目标路径字段 |
|---|---|---|
| `Edit` / `Write` / `MultiEdit` | 文件路径判定（白名单、管辖边界、plan 阶段收窄） | `tool_input.file_path` |
| `NotebookEdit` | 文件路径判定（同上） | `tool_input.notebook_path` |
| `Bash` | Bash 命令判定（安全白名单 → 写入模式 → 路径提取与逐路径管辖判定） | `tool_input.command` |
| `PowerShell` | 与 Bash 同一判定流水线，写入模式表追加下表 PowerShell / cmd 写入命令 | `tool_input.command` |

文件路径类工具取不到目标路径字段时按「解析不出」fail-closed（exit 2），不放行。

### PowerShell / cmd 写入检测模式（规范性）

在 §Bash 写入操作检测模式之外，对 `PowerShell` 工具输入及 Cursor `beforeShellExecution`（Windows 下宿主 shell 为 PowerShell）追加以下写入模式（大小写不敏感，命中即视为写入）：

| 模式 | 说明 |
|---|---|
| `Set-Content` / `Add-Content` / `Out-File` | 写文件 |
| `New-Item` / `Remove-Item` / `Copy-Item` / `Move-Item` / `Rename-Item` | 文件系统修改 |
| 别名 `sc` / `ac` / `ni` / `ri` / `rm` / `del` / `erase` / `rd` / `rmdir` / `cp` / `copy` / `mv` / `move` / `ren` | 同上（以命令词边界匹配） |
| `>` / `>>`（含无空格形态，如 `echo x>f`） | 重定向写入 |
| `[System.IO.File]::Write*` / `[IO.File]::Write*` | .NET 写文件 |

命中后的处置与 Bash 相同：能提取出全部目标路径则逐路径走白名单与管辖边界判定；解析不出（变量、子表达式 `$(...)`、管道、复合语句）维持无条件阻断。安全白名单与写入检测的先后顺序见下节——对 Windows shell 输入**不**沿用「安全白名单先判」。

### Windows shell 输入的判定顺序（规范性）

**适用对象**（下称「Windows shell 输入」）：`tool_name` 为 `PowerShell` 的 Claude Code 输入；以及 `process.platform === 'win32'` 时 Cursor 的 `beforeShellExecution` 输入。**不适用**：任何平台上 `tool_name` 为 `Bash` 的输入（含 Windows 版 Claude Code 经 Git Bash 执行的 Bash 工具）与非 win32 平台的 Cursor 输入——它们沿用 §Bash 写命令路径提取与逐路径管辖判定 与 §资料目录与基线 staging 默认路径豁免「Bash 写入复用」中「`BASH_SAFE_PATTERNS` 先判」的既有顺序，本案不改变其任何结论（含 `echo … | tee …` 等既有放行形态）。

**为何需要例外**：`BASH_SAFE_PATTERNS` / `SHELL_SAFE_PATTERNS` 以命令首词判定（如 `^echo `、`^printf `），POSIX 下该取舍是既有合同；但在 Windows shell 中 `echo x>src\a.ts`、`Write-Output x > src\a.ts` 是最常见的写文件方式，若首词命中安全白名单即放行，本节新增的 PowerShell / cmd 重定向检测永远到达不了，Windows 写入门禁的缺口依旧存在。

**判定顺序**：

1. **先识别写入信号**（在剥离单 / 双引号字面量之后扫描）：
   - 重定向 `>` / `>>`（含无空格形态与 `1>` / `2>` / `*>`），但目标为 `$null`、`NUL`（大小写不敏感）或 `2>&1` 等流合并形态时**不算**写入信号；
   - 复合形态（`;`、`&&`、`||`、`|`、`&`）中任一段命中上表 PowerShell / cmd 写入模式或既有 `BASH_WRITE_PATTERNS`。
2. **有写入信号**：安全白名单**不适用于整条命令**，直接进入写入处置——提取全部写入目标路径，逐路径走白名单与管辖边界判定，全部在项目根之外或在白名单内才放行；任一目标解析不出（变量、子表达式、通配符）即阻断。
3. **无写入信号**：按既有顺序先判安全白名单（放行），再判上表写入模式（命中则按第 2 条处置），均未命中则放行。

**对照结论（规范性示例）**：

| 输入（Windows shell） | 结论 |
|---|---|
| `echo x`、`Write-Output x`、`git status`、`openlogos status`、`Get-Content src\a.ts` | 放行（无写入信号，安全白名单或非写入） |
| `echo x > $null`、`git status 2>&1` | 放行（流合并 / 丢弃不算写入信号） |
| `echo x>src\a.ts`、`echo x > src/a.ts`、`git log > src\log.txt` | 阻断（有写入信号，安全白名单不适用，目标为受保护路径） |
| `echo x>logos\resources\reference\n.md`、`echo x > logos/changes/<slug>/n.md`（有活跃提案时按提案范围） | 按目标路径判定：reference 豁免放行 |
| `echo x > $p` | 阻断（目标解析不出） |
| `echo x; Remove-Item src\a.ts` | 阻断（复合形态中一段命中写入模式） |

### 路径比较（规范性）

1. `rel_of_cwd` 与 `is_whitelisted_path` 在任何前缀比较之前，把相对路径中的 `\` 统一替换为 `/`；python、node 与 bash 兜底三条归一化分支同判（§三运行时一致 不变）。
2. Windows 绝对路径（`C:\...` 或 `C:/...`）在 bash 兜底分支同样识别为绝对路径，按项目根前缀（大小写不敏感）判管辖，不得因不以 `/` 开头而落入相对路径分支。
3. 目标与项目根不在同一盘符、无法求相对路径时，按「项目根之外」处理（§管辖边界 既有语义），不回退为绝对路径再与相对前缀比较。

### 字节保真（规范性）

托管 bash 脚本（`guard-check`、`openlogos-phase`）必须以 LF 字节运行。`init` / `sync` 写入的托管 `.gitattributes` 块对托管钩子目录设 `-text`，已被转换为 CRLF 的托管脚本由 `sync` 以随包字节覆盖恢复（架构文档 52.4）。

### 不变量

- 既有 `WHITELIST_PREFIXES`、`BASH_SAFE_PATTERNS` / `BASH_WRITE_PATTERNS`、管辖边界、plan 阶段原型 allowlist、有活跃提案时的放行语义、拦截文案与 stderr 双通道、exit 2 合同均不变。
- POSIX 上除「输入不可解析 → fail-closed」与 matcher 覆盖面扩大外，判定结果逐项不变；「Windows shell 输入的判定顺序」例外只作用于其适用对象，`Bash` 工具输入（任何平台）的安全白名单先判顺序不变。

### [code] 触点（本 delta 只定契约）

- 分发源 `plugin/bin/guard-check`、`plugin/bin/openlogos-phase`；`cli/src/commands/init.ts` 的 matcher 常量与幂等升级；`plugin-cursor/hooks/runtime.cjs` 的 `SHELL_WRITE_PATTERNS`；托管副本经 sync 分发，不手改。

## 版本控制内容保护与事后检查（规范性）

来源变更 guard-versioned-content-scope（决策 C01–C14）。本节把 launched 项目无活跃提案时「什么写入需要立案」的判据，从「命令文字与硬编码白名单」改为「是否改动了会进入版本控制的内容」：Edit / Write 类工具事前按路径判定；Bash / PowerShell 事前只做轻判，最终以执行前后受保护内容的对比为准。本节约束分发源 `plugin/bin/guard-check`、新增的事后检查引擎 `plugin/bin/guard-post-check.cjs`、Cursor runtime 与 CLI 的 `change` / `archive`；托管副本经既有 init / sync 与资产 manifest 分发获得。

### 术语

| 术语 | 含义 |
|---|---|
| 受保护内容 | launched、无活跃提案时，写入需要立案的内容，由「受保护判定」给出 |
| 执行记录（execution record） | 一次 Bash / PowerShell（或 Cursor shell）调用的快照与生命周期状态 |
| 待报告项（pending report） | 已发现、尚未送达 AI 的变化 |
| 宿主原生审批 | 宿主对这一次实际工具调用弹出的权限确认，由用户在宿主界面批准或拒绝 |
| 不可豁免项 | guard 自有状态、保护范围来源与 git 元数据；先于硬编码白名单与 `guard.exempt` 判定，位于任何白名单或 exempt 目录之下都受保护 |
| 独立 git / openlogos 调用 | 按「独立调用豁免」切段规则，每段只由 `git`、`openlogos` 或 `cd` 构成的调用 |

### 适用条件与非 git 回落

1. **git 判据生效条件**（下文简称「git 判据生效」）：`logos/logos-project.yaml` 中存在 `launched` 模块；项目根位于 git 工作树内（`git -C <项目根> rev-parse --is-inside-work-tree` 输出 `true`）；`git` 可执行；事后检查引擎存在且 node 可执行。四项同时满足才生效。
2. **无活跃提案（无 `logos/.openlogos-guard`）**：按本节全部规则判定。
3. **有活跃提案**：Edit / Write 的 proposal_step 收窄与 plan 阶段原型 allowlist 逻辑不变；Bash / PowerShell 照常拍快照建立执行记录（用于识别提案结束后仍在运行的后台调用），但各检查点只维护记录（最终对比、关闭、去重），不报告新变化；`openlogos change` 固定提案起点时存入的待报告项照常送达。
4. **initial 生命周期**：所有模块均为 initial 时沿用既有「全部放行」；混合生命周期项目中，仅归属 initial 模块的目标（`initial_owned`，见 §按文件归属的模块生命周期判定（module-lifecycle-guard，规范性））同样放行，事后检查不报告其变化，有无活跃提案均如此。唯一例外是「保护范围变更的人类确认」在 lifecycle 判定之前生效（保护范围配置会延续到 launch 之后）；不可豁免项不参与归属。
5. **非 git 回落（fail-closed）**：git 判据生效条件任一不满足时，沿用修改前的 Bash / PowerShell 判定要素（安全白名单 → 写入模式 → 路径提取与逐路径管辖判定 → 解析不出即阻断）与 Edit / Write 白名单判定，不拍快照、不做事后检查。Bash 一侧改为**逐段**套用上述要素，写入段的相对目标按有效工作目录解析，规则见 §Bash 非 git 回落的复合命令逐段判定（规范性）；PowerShell 一侧沿用既有 `ws_scan` 拆段判定。以下四处保守修改在两种模式下都生效：
   1. `.gitignore` 不在硬编码白名单内（§白名单规则「文件路径白名单（Edit/Write 工具）」）；
   2. 不可豁免项（guard 自有状态、保护范围来源、git 元数据，见「受保护判定」第 2–4 步）受保护，且先于白名单与 exempt 判定；
   3. reference 与基线 staging 豁免从 `guard.exempt` 读取，缺省与损坏按「guard.exempt 与内置默认」处理；
   4. 保护范围变更受限命令按「保护范围变更的宿主原生审批」处理，且先于安全白名单识别。

   引擎缺失或 node 不可用导致回落时，阻断 reason 附带「运行 `openlogos sync` 补齐事后检查引擎」。
6. git 判据生效期间，单个路径的 git 查询失败（命令非零退出、超时、输出无法解析）时，该路径按受保护处理；整体状态采集失败（无法拍快照）时，本次调用按非 git 回落判定。

### 受保护判定（is_protected）

判定对象为既有归一化产出的项目根相对路径 `rel_path`（绝对化、realpath 解析最深已存在祖先、`\` → `/`，见 §管辖边界 与 §Claude Code guard 跨平台可移植性与输入 fail-closed（规范性）「路径比较」）。按以下顺序判定，先命中先返回：

| 步骤 | 条件 | 结论 |
|---|---|---|
| 1 | 位于项目根之外（`rel_path` 为 `..` 或以 `../` 开头） | 不保护（既有管辖边界） |
| 2 | guard 自有状态：运行时目录 `logos/.openlogos-runtime/` 及其后代 | 保护（不可豁免）；任何 lifecycle 与提案状态下 Edit / Write / MultiEdit / NotebookEdit 恒阻断，Bash / PowerShell 可确定目标恒阻断 |
| 3 | 保护范围来源：任意层级名为 `.gitignore` 的文件、git 目录下的 `info/exclude`、`git config core.excludesFile` 指向且位于项目根之内的文件、`logos/logos.config.json` | 保护（不可豁免），无论是否被 git 忽略、是否已跟踪 |
| 4 | git 元数据：git 目录（`git rev-parse --absolute-git-dir` 与 `--git-common-dir` 所指目录位于项目根之内的部分，通常为 `.git/`）下的路径 | 保护（不可豁免），防止改写 git 元数据绕过 |
| 5 | 命中硬编码白名单 `WHITELIST_PREFIXES`（已去掉 `.gitignore`） | 不保护 |
| 6 | 命中 `guard.exempt`（缺省为内置默认） | 不保护 |
| 7 | 位于 `logos/resources/` 下 | 保护，无论是否被 git 忽略（C07） |
| 8 | 已被 git 跟踪：`git ls-files --error-unmatch -- <rel_path>` 成功（目录路径下存在任一已跟踪文件同样成功） | 保护（含被忽略目录下强制入库的文件） |
| 9 | 被 git 忽略且未跟踪：`git check-ignore -q -- <rel_path>` 成功 | 不保护 |
| 10 | 其余（未跟踪、未被忽略的新文件 / 目录，含尚不存在的路径） | 保护 |

- 第 2–4 步为不可豁免项，位于白名单目录或 exempt 目录之下同样受保护。例如：exempt `docs/` 时 `docs/.gitignore` 受保护；exempt `logos/` 时 `logos/logos.config.json` 受保护；白名单 `.claude/` 下的 `.claude/.gitignore` 受保护。
- 第 3、4 步在有活跃提案时按既有提案范围规则处理（立案后可修改）；第 2 步在任何状态下都阻断工具写入。
- git 查询一律以项目根为 `-C`、`core.quotePath=false`，批量场景使用 `-z`；路径含 `.`、`..` 或空段时第 6 步不命中（与原 R-REF / R-STAGING 同样保守）。
- 符号链接不放宽：按解析后的真实路径判定，入口位于 exempt 或被忽略目录不构成放行理由。
- **非 git 回落时**：第 1–4 步照常生效（第 3 步不读取 `core.excludesFile`，第 4 步按字面 `.git` 路径段识别，均不调用 git）；第 5、6 步沿用既有 `is_whitelisted_path`（其中 reference / staging 规则改为读取 `guard.exempt`）；第 7–10 步不使用，未命中放行规则即按既有结论阻断。

### guard.exempt 与内置默认（取代 R-REF / R-STAGING 硬编码）

- 配置位置：`logos/logos.config.json` 的可选字段 `guard.exempt`（字符串数组）；字段定义见 `spec/logos.config.schema.json`。另一可选字段 `guard.unversioned` 只用于渲染 `.gitignore` 托管区块，guard 不直接读取它（它通过 git 忽略状态间接生效）。
- **内置默认**：`guard.exempt` 缺省时等价于 `["logos/resources/reference/", "logos/resources/verify/baseline-seed-runs/*/staging/", "logos/environments.yaml"]`；显式写出时以写出内容为准，包括显式空数组 `[]`（表示不豁免任何路径，不回落内置默认）。`guard.exempt` 缺省时，`openlogos exempt add` 与 `openlogos exempt remove` 都先把内置默认物化为显式数组再修改；删光全部条目后写入显式 `[]`。
- **条目语法**：项目根相对路径，`/` 分隔；以 `/` 结尾表示该目录本身及其全部后代（完整段匹配），否则只匹配该单个文件；`*` 只能独占一个路径段，匹配恰好一个路径段，且被匹配的实际段须满足 `^[A-Za-z0-9][A-Za-z0-9._-]*$`。拒绝：绝对路径、含 `..` / `.` / 空段、含 `\`、空串、`/`、单独 `*`、以 `logos/.openlogos-runtime/` 开头、忽略规则来源（任意层级的 `.gitignore`、`.git/info/exclude`）、`.git` 本身或 `.git/` 下路径，以及 `logos/logos.config.json`——exempt 不能把保护范围来源与 git 元数据移出保护。手工写入配置的此类条目按非法条目跳过。
- **与原规则的等价性**：内置默认第一项与原 R-REF 命中集合相同（`logos/resources/reference` 本身及其后代，`reference-evil`、`references` 不命中）；第二项与原 R-STAGING 相同（第 5 段为单层 run_id 且满足标识符约束、第 6 段恰为 `staging`、其后 0 个或多个后代段；`staging-backup`、多层伪 run 路径不命中）。§资料目录与基线 staging 默认路径豁免（规范性）「仍受保护的相邻路径」表继续有效。
- **环境登记表（environment-registry，决策 C07）**：内置默认第三项 `logos/environments.yaml` 只匹配该单个文件（不以 `/` 结尾）。它是运维配置而非业务逻辑——环境定义、别名、健康检查与版本地址、密钥**变量名**——修改不需立案；真正执行部署的脚本仍在受保护的源码目录。同目录的 `logos/environments.yml`、`logos/environments.yaml.bak` 等不命中。已显式写出 `guard.exempt` 的项目不自动获得该项，需由用户经保护范围命令手动添加。**例外——已配置门禁的登记表**（来源变更 environment-promotion-approval，决策 C11）：该文件内容中出现 `promote_from` 或 `require_approval` 字段名时，它是部署门禁策略来源，不适用本项内置默认或显式 `guard.exempt` 中的同名条目，判定见「保护范围变更的宿主原生审批（C14）」中的「已配置门禁的环境登记表」。
- **字段缺省**（`guard` 或 `guard.exempt` 不存在）→ 使用内置默认。
- **配置损坏**（`logos.config.json` 无法解析，或 `guard` / `guard.exempt` 类型不符）→ exempt 视为 `[]`，不豁免任何路径，并在 stderr 输出警告；不回落内置默认（例如显式 `guard.exempt: []` 之后配置损坏，`logos/resources/reference/x.md` 仍受保护）。单个非法条目跳过并警告，其余条目照常生效。
- 两种模式（git 判据生效 / 非 git 回落）都从 `guard.exempt` 读取豁免；`is_whitelisted_path` 不再硬编码 R-REF / R-STAGING 两条规则。

### Edit / Write / MultiEdit / NotebookEdit 事前判定

- git 判据生效且无活跃提案：按「受保护判定」：受保护 → exit 2；不受保护 → exit 0。
- 阻断 reason 写明目标路径与命中原因（已跟踪 / 未被忽略的新文件 / 规格目录 / 忽略规则来源 / git 元数据），下一步为 `openlogos change <slug>` 立案；目标属于依赖或构建产物时，补充提示「如该目录不应入库，可执行 `openlogos ignore add <pattern>`；该命令会改变保护范围，须经宿主原生审批由用户批准」。
- 有活跃提案时的 proposal_step 收窄、plan 阶段原型 allowlist 不变。
- 每次 PreToolUse 同时对未关闭执行记录做补查（见「执行记录生命周期」），补查结果不影响当前工具调用的放行结论。

### Bash / PowerShell 判定顺序（事前轻判 + 事后检查）

适用于 Claude Code 的 `Bash` 与 `PowerShell` 工具输入（任何平台），以及 Cursor `beforeShellExecution`。git 判据生效时按以下顺序：

1. **补查**：对全部未关闭执行记录做一次对比，新发现写入待报告项；不阻断当前调用。
2. **保护范围变更受限命令**（任何 lifecycle、任何提案状态）：按「保护范围变更的宿主原生审批」处理，结论即最终结论。
3. **lifecycle 全部 initial** → exit 0。混合生命周期项目不在此短路，`initial_owned` 的目标在第 4、6 步与事后检查中处理。
4. **有活跃提案** → 沿用既有提案期判定，`initial_owned` 的目标不做收窄；放行时照常拍快照（只维护记录，不报告）。
5. **独立 git / openlogos 调用** → exit 0，按「独立 git / openlogos 调用豁免」处理基线。
6. **可确定写入目标的形态**：在引号外按 `&&`、`||`、`;`、`|` 切段（复用 PowerShell 侧既有切段与重定向提取），对每段提取能确定的写入目标——重定向目标（既有 `WRITE_TARGET` 提取，PowerShell 含无空格形态）、`rm` / `cp` / `mv` / `mkdir` / `touch` / `chmod` / `chown`（PowerShell 含对应写入 cmdlet 与别名）的路径实参。任一已确定目标受保护（含不可豁免项；`initial_owned` 的目标不计为受保护）→ exit 2，reason 只列受保护的目标。含变量、命令替换、通配符等无法确定的目标**不再导致阻断**，交给事后检查。
7. **其余** → exit 0，并在执行前调用引擎 `snapshot` 建立执行记录。只读优化：命令命中 `BASH_SAFE_PATTERNS` 中的只读模式（`ls`、`cat`、`grep`、`head`、`tail`、`pwd`、`git status` 等）且不含重定向、管道、复合形态、命令替换、后台符时，可跳过快照；命中与否不改变放行 / 阻断结论。

- `BASH_SAFE_PATTERNS` 在 git 判据生效时只承担上述「可跳过快照」的优化职责，不再作为放行依据；`BASH_WRITE_PATTERNS` 只作为第 6 步的目标提取入口，不再作为「命中即阻断」的依据。未知命令、`node -e`、脚本、`find -delete`、`curl -o` 等写法一律事前放行，由事后检查发现受保护变化。
- 「Windows shell 输入的判定顺序」中的写入信号识别继续用于第 6 步的目标提取；其「任一目标解析不出即阻断」在 git 判据生效时由事后检查取代。
- 非 git 回落时，第 2 步之后沿用既有判定顺序（安全白名单先判、写入模式、解析不出即阻断），并叠加「适用条件与非 git 回落」第 5 条的四处保守修改。
- 事后检查（引擎 `check` 及各检查点）不把 `initial_owned` 路径的变化写入待报告项；同一次调用中其余受保护变化照常报告（§按文件归属的模块生命周期判定（module-lifecycle-guard，规范性））。

### 执行记录与内容级快照（C09）

**存放位置**：项目运行时目录 `logos/.openlogos-runtime/`（由 `.gitignore` 托管区块固定忽略）：

| 路径 | 内容 |
|---|---|
| `guard-records/<record_id>.json` | 执行记录；`record_id` = 宿主调用标识（Claude Code 为 `tool_use_id`）；缺失时为 `anon-<时间戳>-<随机>` 且 `anonymous: true` |
| `pending-reports.jsonl` | 待报告项 |
| `reported.jsonl` | 已报告变化的去重表，每条含去重键 `(path, raw_digest, 事件签名)`、`record_id`、执行前状态与执行后状态（供 `restore` 校验） |
| `raw-baseline.json` | 项目级原始字节基线缓存：每个已跟踪文件 `{stat 签名 (size, mtime_ns, ino, ctime_ns), raw_oid}` |
| `state.lock` | 项目级状态锁，内容 `{pid, host, acquired_at}` |
| `pending-spill/<pid>-<时间戳>.json` | 拿不到锁时溢出写入的待报告项，下次持锁时合并 |
| `guard-records/<id>.closed` | 已关闭记录的墓碑，保留到下一次会话开始后清理 |
| `untrack-<时间戳>.lst` | `openlogos ignore add` 生成的待移出版本控制文件清单（NUL 分隔，CLI 写入） |

**执行记录字段**：`id`、`anonymous`、`host`、`session_id`、`command`、`background`（bool，来自工具输入的后台执行标志）、`background_task_id`（后台调用的 PostToolUse 返回后回填）、`created_at`、`head`（`HEAD` 提交，未出生分支为空）、`index_tree`（执行前索引对应的树对象）、`entries`（`{path: {exists, type, digest, raw_oid?, recoverable}}`，`type` ∈ `file` / `symlink` / `dir`）、`generation`（记录代际，见「共享状态的并发与中断」）、`closed`（bool）。

**快照覆盖范围**：

1. 执行前的脏已跟踪文件（工作区内容与索引或 `HEAD` 不同）；
2. 未跟踪且未被忽略的文件；
3. `logos/resources/` 下被忽略、且不被 `guard.exempt` 命中的文件（C07）；
4. 保护范围来源（各级 `.gitignore`、`info/exclude`、项目内的 `core.excludesFile`，以及作为特殊条目的 `logos/logos.config.json`），无论其是否已跟踪、是否干净、是否被忽略，每次快照都纳入；
5. git 元数据：git 目录（`git rev-parse --absolute-git-dir`，以及位于项目根内的 `--git-common-dir`）中的 `config`、`info/` 下全部文件、`hooks/` 下全部文件；`core.hooksPath` 指向项目根内且未跟踪的目录同样纳入。

git 元数据**不采集**（git 自身或引擎写入、变化频繁）：`objects/`、`refs/`、`logs/`、`index`、`HEAD`、`ORIG_HEAD`、`FETCH_HEAD`、`MERGE_*`、`packed-refs`、`*.lock`、`modules/` 下的对象库。引擎 `git hash-object -w` 只写 `objects/`，因此不会自报。独立 git 调用（如 `git config …`）造成的元数据变化按「独立 git / openlogos 调用豁免」只更新基线。

**已跟踪文件的原始字节基线**：引擎维护项目级缓存 `raw-baseline.json`，每个已跟踪文件对应 `{stat 签名, raw_oid}`。

- 首次建立时全量计算：`git hash-object -w --no-filters --stdin-paths`。没有内容转换的文件，其 raw_oid 与索引中的 blob 相同，不额外占用对象库。
- 之后只对 stat 签名变化的文件重算；mtime 不早于缓存记录时刻的条目一律重算（racy 规避）。
- 快照为每个已跟踪文件引用缓存中的 raw_oid，作为执行前基线（`head` / `index_tree` 仅作审计与「是否脏」的辅助信息）。
- 合法写入（提案期间、独立 git / openlogos 调用、提案边界）之后，按「执行记录生命周期」「独立 git / openlogos 调用豁免」「提案边界」更新缓存与基线。

**摘要与内容留存（原始字节）**：

- 快照条目摘要一律为原始字节的 git blob oid（`git hash-object --no-filters`，记为 `raw_oid`），不经 `core.autocrlf`、clean filter 等转换；符号链接以链接目标文本计算 blob；`dir` 仅用于记录空目录占位与「文件被目录取代」类变化。
- git 不能恢复的条目（脏文件、未跟踪文件、被忽略规格、保护范围来源与 git 元数据的未提交内容）在执行前用 `git hash-object -w --no-filters --stdin-paths` 批量写入对象库，`recoverable: true`；已跟踪干净文件的原始字节已由 `raw-baseline.json` 建立时写入对象库，同样 `recoverable: true`。
- 单文件超过 5 MiB 或无法读取时只记摘要（无法读取时摘要为读取失败标记），`recoverable: false`。
- 允许按 stat 签名（size、mtime_ns、ino、ctime_ns）复用上一份记录或基线缓存中的摘要；mtime 不早于该签名被记录时刻的条目必须重新计算，避免同一时间粒度内的改写被漏检。

**变化判定**：对每个路径比较「基线」与当前状态，以下任一计为变化：新增、删除、类型变化、原始摘要变化。一律以原始字节（`--no-filters`）为准：执行后对 stat 签名变化的文件（含已跟踪文件）重算原始摘要，与执行前基线比较；不依赖过滤后的 `git diff` / `git status` 决定是否检查（clean filter 下过滤后 diff 为空的改动同样被发现），过滤后的比较只作为「是否脏」的辅助信息。只比较受保护内容：变化路径须经「受保护判定」判为受保护才进入反馈。

### 共享状态的并发与中断

- **项目级锁**：`logos/.openlogos-runtime/state.lock`，以 `O_CREAT|O_EXCL` 创建，内容为 `{pid, host, acquired_at}`。执行记录、待报告项、去重表、原始字节基线缓存与基线更新等一切状态变更都在锁内进行。等锁最多 5 秒；持锁超过 30 秒且持有进程已不存在时视为过期锁，可以打破。
- **原子落盘**：每个状态文件先写同目录临时文件 `*.tmp-<pid>-<rand>`，再 `rename` 覆盖。读取时忽略 `*.tmp-*`；过期临时文件在下次持锁时清理。
- **记录代际与墓碑**：每个执行记录带 `generation`，更新时在锁内比对，代际落后的写入丢弃。关闭记录时写入墓碑 `guard-records/<id>.closed`（保留到下一次会话开始后清理）；之后对该 id 的迟到写入看到墓碑即丢弃，已关闭的记录不会被复活。
- **拿不到锁**：
  - PreToolUse 拍快照拿不到锁 → 本次调用按「整体状态采集失败」处理，即非 git 回落判定（更保守）。
  - PostToolUse / PostToolUseFailure / Stop 拿不到锁 → 把待报告项以 `O_EXCL` 写入 `pending-spill/<pid>-<时间戳>.json`；下次持锁时合并进 `pending-reports.jsonl` 后删除，报告不丢失。
- **中断的方向性保证**：多文件更新（如对多个记录做基线更新）中途中断，只会留下部分记录仍是旧基线，结果只会多报、不会漏报。

### 执行记录生命周期（C12）

- **建立**：PreToolUse（Cursor 为 `beforeShellExecution`）放行一次需要快照的调用前建立，记录持久化，不随会话结束清理。
- **关闭条件**（除条件 5 外只以宿主给出的执行结束证据为准，关闭前都做一次最终对比）：
  1. 收到同一 `record_id` 的 PostToolUse / PostToolUseFailure（Cursor 为 `afterShellExecution`），且该调用不是后台调用；
  2. 后台调用的 PostToolUse 返回了后台任务标识，之后宿主的工具结果确认该任务已结束：查询类工具（`BashOutput` / `TaskOutput`）输出显示已完成、失败或被终止，或终止类工具（`KillShell` / `TaskStop`）成功。工具名与 tool_response 中后台任务标识、结束状态字段以实施时 Claude Code 真实 hook 输入核实。
  3. **前台记录在 Stop 时关闭**：Stop 表明本回合的前台工具调用已全部结束（含被用户在权限确认中拒绝、被其他 hook 拦下、执行出错的调用）。Stop 时对全部**非后台**记录（`background:false`，含匿名的非后台记录）做最终对比后关闭；后台记录只按条件 4 处理。用户中断（宿主不触发 Stop）时，前台记录保留到下一次 Stop 再关闭，被中断的前台进程已由宿主终止。
  4. **后台记录在 Stop 时按宿主的后台任务现状关闭**（fix-guard-background-record-never-closed）：Claude Code 的后台任务结束后由宿主直接通知模型，不产生查询或终止类工具调用，条件 2 因此基本不触发。Stop 输入中的 `background_tasks` 是宿主给出的、仍在进行中的任务清单（每个条目带任务 `id`）。现状有效时，对同时满足以下三项的记录逐条判定：`background:true`；记录的 `session_id` 等于本次 Stop 输入的 `session_id`；已回填 `background_task_id`。该标识不等于清单中任何条目的 `id` → 做最终对比后关闭；标识仍在清单中 → 保留。
     - **只看成员关系**：不读取条目的 `status` 来决定关闭，也不沿用条件 2 的状态词表（那套词表针对工具结果）。条目状态为运行中、其他值、未知值或缺失，记录都保留。
     - **现状有效**：字段存在且是数组，且每个条目都是带非空字符串 `id` 的对象；空数组有效，表示没有进行中的任务。字段缺失（宿主只在任务登记表可达时提供）、不是数组、或任一条目形态不符时，整个现状视为无效，本条件不关闭任何记录。
     - **不适用的记录**：Stop 输入缺少 `session_id`、其他会话的记录、未回填 `background_task_id` 的记录、匿名记录。另一个会话的现状里本来就没有这些任务，缺席不构成结束证据。
     - 只有 Stop 事件适用本条件；其他事件的输入即使带同名字段也不据此关闭。
     - 字段名、条目形态，以及条目 `id` 与后台调用 PostToolUse 返回的后台任务标识是否同值，以实施时采集的 Claude Code 真实 Stop 输入核实并入库为夹具；核实不成立时不得实现本条件。
  5. **超期关闭**（fix-guard-background-record-never-closed）：记录的 `created_at` 距当前时间**超过** 7 天（168 小时；恰好 7 天不算），且不属于当前会话（记录的 `session_id` 与本次 hook 输入的 `session_id` 不同，或记录没有 `session_id`），在任一持锁检查点（PreToolUse 补查、PostToolUse、PostToolUseFailure、Stop、SessionStart）做最终对比后关闭。它不是结束证据，而是对「没有任何后续事件的残留记录」（会话退出或崩溃时任务仍在运行）的回收策略。
     - 适用于全部未关闭记录，含未回填标识的后台记录与匿名记录；rebase-only 记录不在此列（它在所属调用的结束事件中删除）。
     - **SessionStart 的会话标识**：SessionStart 检查由 phase launcher 调用引擎完成，launcher 必须把宿主交给它的 SessionStart 输入原样经 stdin 转交引擎（见「Claude Code hook 注册与引擎分发」），引擎从中取 `session_id`。
     - hook 输入缺少 `session_id` 时无法判断归属，本次检查点不做超期关闭；CLI 调用的 `boundary-start` / `boundary-end` 不做超期关闭。
     - 阈值是引擎内常量，不进 `logos/logos.config.json`；当前时间取引擎的可注入时钟。
     - **当前会话豁免**：属于当前会话的记录不被超期关闭，即使已超过 7 天。因此当前会话中拿不到可信结束证据的后台记录（现状一直无效，或未回填标识）不保证在 7 天内关闭，换到另一个会话后才适用本条件。
  - 条件 4、5 的关闭动作与条件 1～3 相同：持锁、最终对比、新发现按该检查点的既有渠道当场送达或写入待报告项、写墓碑后删除记录；有活跃提案时照常关闭，但不报告新变化。
- **不算结束证据**：SessionEnd、补查时暂未发现变化、会话结束（含 `/clear`、切换会话）；Stop 本身对后台记录不算结束证据，只有条件 4 所述的后台任务现状才算。不注册 SessionEnd；会话结束时记录保留，下一会话由 SessionStart 接管并继续对比；除符合条件 5（超期关闭）的记录外，SessionStart 不关闭记录。
- **未关闭记录持续对比**：之后每个 PreToolUse、PostToolUse、PostToolUseFailure、Stop、SessionStart 都对全部未关闭记录做对比，发现变化即进入反馈；不满足任何关闭条件的记录仍保持打开。
- **基线**：只要存在未关闭记录，判断某处改动是否「执行前已有」时，以最早一个未关闭记录为基线；之后建立的新记录不得把期间出现的受保护变化吸收为既有改动。基线只在两种情况下更新：独立 git / openlogos 调用（只更新它改动的路径）与提案边界（见「提案边界」）。
- **归因**：
  - 变化相对本次调用自身的快照出现，且没有其他未关闭记录 → 归因本次调用；
  - 其余情况（存在其他未关闭的后台或匿名记录、变化早于本次调用快照、结束事件缺少标识）→ 无法唯一归因，反馈标明「可能来自未结束的后台调用或用户手动修改，需向用户确认」，列出相关未关闭记录的命令；AI 不得自行回滚这类变化。
- **去重**：去重键为 `(path, raw_digest, 事件签名)`。事件签名取变化被观测时文件的 `(ino, ctime_ns)`；文件已删除时取 `"absent"` 加观测序号。同一事件只报一次，反复检查同一未变化状态不重复报告；结束事件迟到时照常做最终对比后关闭，已报过的不再重复。
- **去重条目清除**：以下情况清除该路径的去重条目，使同一内容再次出现时能重新报告：检查点观测到该路径回到基线（已恢复）；该路径基线被合法更新（独立 git / openlogos 调用的基线更新、提案边界）；该路径出现新的事件签名（再次被写入，即使内容相同，ctime 也会变）。例如「修改为 X → 报告 → 恢复 → 再次修改为 X」会再次报告，「修改为 X → 不恢复 → 多次检查」只报一次。
- **匿名记录**：缺少调用标识时不按「最近一次」猜测关联。匿名记录无法被任何结束事件关闭（非后台的匿名记录按条件 3 在 Stop 时关闭），其余只能由条件 5 的超期关闭收掉；没有标识的结束事件只触发对比，不关闭任何记录。
- **删除**：记录在按上述条件关闭并完成最终对比后删除。已写入对象库的内容不随记录删除，按 git 自身的对象回收规则过期。

### 提案边界（C12）

提案起止边界由 CLI 在写入和删除 guard 文件时固定，不推迟到之后的检查：

- `openlogos change` 写入 `logos/.openlogos-guard` 之前调用引擎 `boundary-start`：对全部未关闭记录做一次对比，把尚未报告的受保护变化写入 `pending-reports.jsonl`。这些待报告项在提案期间不丢弃，之后的检查照常送达；提案开始前的后台写入因此不会混进提案期，也不会被归档吸收。
- `openlogos archive` 删除 guard 文件之前调用引擎 `boundary-end`：把全部未关闭记录的基线整体更新为当时的内容，再删除 guard 文件。提案期间的写入不报告，也不会在归档后被误报。归档之后的检查只做对比、不再更新基线，归档后、首次检查前发生的后台写入照样会被发现。
- 引擎不存在（非 Claude / Cursor 项目或未部署）→ 跳过边界调用，不阻断 `change` / `archive`。
- **边界缺失**：guard 文件不经 CLI 被删除或创建（如手动删除）时，不补做基线更新，按原基线对比；提案期间的改动以「需向用户确认」各报告一次，宁可多报，不静默吸收。

### 反馈内容与送达渠道

**反馈内容**（exit 2，stderr 输出可读文本；Claude Code 宿主 stdout 同时输出 JSON `{"reason": "<同一文本>"}`，与 §阻断（exit 2）双通道合同一致）：

1. 变化文件列表，逐项标明变化类型（新增 / 删除 / 类型变化 / 内容变化）；
2. 归因：本次调用，或「可能来自未结束的后台调用或用户手动修改」并列出相关调用命令；
3. 可恢复条目的恢复命令（见「恢复合同」），不可恢复条目标明「不可自动恢复」；
4. 下一步：归因到本次调用时，要求回滚这些改动或先 `openlogos change <slug>` 立案；无法归因时写明「需向用户确认，请勿自行回滚」；
5. 改动由非独立的 git / openlogos 复合调用造成时，提示把 git / openlogos 操作拆成单独调用后重试。

**送达渠道**：

| 发现时机 | 送达方式 |
|---|---|
| 归因到本次调用 | 该调用的 PostToolUse / PostToolUseFailure 以 exit 2 反馈（命令先写后报错同样经 PostToolUseFailure 发现） |
| PreToolUse 补查 | 写入待报告项，不阻断当前工具调用；在下一次 Bash / PowerShell 的 PostToolUse / PostToolUseFailure 或 Stop 时以 exit 2 送达 |
| Stop 补查 | 以 exit 2 送达全部未送达项；送达后若无新的未送达项则 exit 0，`stop_hook_active` 不导致重复送达 |
| SessionStart 补查 | 把待报告项并入 SessionStart 注入的上下文 |
| `boundary-start` 存入的待报告项 | 同 PreToolUse 补查 |

送达成功即从 `pending-reports.jsonl` 移除并写入 `reported.jsonl`。

### 恢复合同（C09）

- **恢复命令**：反馈中的恢复命令统一为 `node "<引擎路径>" restore <record_id> -- <path>`，不给出 shell 重定向或 git 检出类写法。Claude 宿主下引擎路径为 `$CLAUDE_PROJECT_DIR/.claude/openlogos/bin/guard-post-check.cjs`，Cursor 下为 `.cursor/hooks/openlogos-guard-post.cjs`。
- **前置校验**：当前状态（是否存在、文件类型、原始摘要）必须与该报告记录的「执行后状态」完全一致；不一致（如已被后续修改）则拒绝恢复、只报告，退出码 1，避免冲掉之后的用户修改。
- **按执行前状态区分的恢复动作**（均按目录项原子替换）：
  - 执行前是普通文件（含已跟踪且干净的文件，使用 `raw-baseline.json` 中的 raw_oid）：在同一目录写临时文件 `.<name>.openlogos-restore-<pid>`，写入原始字节内容、设置原权限位、fsync，再以 `rename` 替换目录项。被替换的是目录项本身，即使当前是符号链接也不会沿链接写入、不改写链接目标。
  - 执行前是符号链接：用临时链接加 `rename` 重建。
  - 执行前不存在：当前是普通文件或符号链接则删除目录项；当前是目录则拒绝自动恢复，只报告。
  - 执行前是普通文件、当前是目录：拒绝自动恢复，只报告。
  - `recoverable: false` 的条目：拒绝自动恢复，只报告。
- 恢复本身不产生新报告：恢复后状态等于基线，按「去重条目清除」清除去重条目。`restore` 以 Bash 调用执行时，只有独立调用形态享受豁免：不报告，只把被恢复路径的基线改回被恢复记录中的执行前状态（见「独立 git / openlogos 调用豁免」中的「引擎 restore 调用」）；复合形态按普通 Bash 处理。
- guard 不自动执行恢复；无法归因的变化不给出「请回滚」指令。
- 对象库中由 `hash-object -w` 写入的内容不被任何引用持有，恢复在 git 对象回收（默认 `gc.pruneExpire` 两周）之前有效。

### 独立 git / openlogos 调用豁免（C05 / C10 / C13）

- **切段规则**：在引号外按 `&&`、`||`、`;` 切段；引号外任一处出现 `|`、`>`、`<`、`$(`、反引号、`(`、`)`、单独 `&`、`<<` → 不是独立调用。
- **独立调用判定**：每段首词为 `git`、`openlogos` 或 `cd`，且 `cd` 段之外至少有一段 git / openlogos；git 与 openlogos 混合也算独立调用。全部 git 子命令都适用，包括 `checkout`、`merge`、`rebase`、`stash pop`、`reset --hard`、`restore` 与 `push`（C05：防误删交给宿主自身权限系统）。
- **处理**：独立调用不报告变化。不存在未关闭记录时不拍快照；存在未关闭记录时，调用前 `snapshot --rebase-only`、调用后（PostToolUse / PostToolUseFailure）`check --rebase-only`，求出本次调用改动的路径，只把这些路径在全部未关闭记录中的基线更新为调用后的内容，其余路径的基线不动。后台服务运行期间的 `checkout` / `pull` 因此不会在之后的检查中被误报；后台随后再改这些路径时，内容与新基线不同，照样会被发现。
- **引擎 restore 调用（R9a，按 C13 同等对待）**：允许 `cd` 前缀段，`node "<引擎路径>" restore <record_id> -- <path>` 必须是唯一的非 `cd` 段，且引擎路径须等于已部署的托管路径（Claude 宿主 `$CLAUDE_PROJECT_DIR/.claude/openlogos/bin/guard-post-check.cjs`，Cursor 宿主 `.cursor/hooks/openlogos-guard-post.cjs`）。满足时不报告变化，只把被恢复路径的基线（各未关闭记录中的条目与 `raw-baseline.json`）改回被恢复记录中的执行前状态，并清除该路径的去重条目；其他路径的基线不受影响。这样这次调用拍下的快照不会把违规后的内容当作执行前状态，恢复动作也就不会被误报为新变化。与其他命令组成复合调用（如 `node "<引擎路径>" restore … && echo x > other`）时不享受此豁免，按普通 Bash 调用拍快照并对比。
- **不豁免**：任一段不满足（如 `git status && node modify-source.js`、`git diff > src/a.ts`、`git apply $(…)`、`openlogos sync && node modify-source.js`）→ 豁免不传播到整条调用，按普通调用拍快照并对比，反馈提示拆分调用。
- **受限命令优先**：`openlogos exempt add|remove`、`openlogos ignore add|remove`，以及部署审批类命令 `openlogos approve …` 与带 `--force-promote` 的 `openlogos deploy …`（来源变更 environment-promotion-approval）先过「保护范围变更的宿主原生审批」，用户批准并执行后再按本条处理基线。
- **残余风险（规范性声明）**：
  1. git 自身触发的钩子（如 pre-commit 改写文件）、git 别名中以 `!` 执行的 shell 命令、过滤器与外部 diff 驱动产生的写入，都归属该 git 调用，不报告；
  2. 独立 openlogos 调用内部执行的用户配置命令（如 `openlogos verify` 的 `pre_run_command`、`openlogos smoke` 的 `command`）产生的写入同样归属该调用，不报告；
  3. git / openlogos 调用执行期间，后台对同一路径的并发写入随基线更新一起被吸收。

### 保护范围变更的宿主原生审批（C14）

- **受限命令**：`openlogos exempt add|remove`、`openlogos ignore add|remove`（`list` 不受限）；部署审批类命令（来源变更 environment-promotion-approval，决策 C05）：`openlogos approve …`（任何参数形态，含 `--help`）与带 `--force-promote` 的 `openlogos deploy …`（不带 `--force-promote` 的 `openlogos deploy` 不受限）；人工验收记录命令（来源变更 smoke-manual-acceptance，功能规格 §2.107.10）：`openlogos accept …`（任何参数形态，含 `--help`），类别名 `accept`，识别方式与 `approve` 相同（`bash -c` / `eval` 字符串实参中的 `openlogos accept` 按复合形态处理）。在任何 lifecycle、任何提案状态下都受限（有活跃提案时也需确认），且在两种模式下都先于安全白名单与独立调用豁免识别。受限命令只接受独立调用形态（允许 `cd` 前缀段）；复合形态一律 exit 2。
- **确认来源**：确认必须来自宿主对**这一次实际工具调用**的原生审批。guard 不采信 AI 在对话中转述的「用户已同意」，也不使用任何可被普通工具调用伪造的本地凭据文件。
- **Claude Code**：PreToolUse 按 hook 输入的 `permission_mode` 处理：
  - `default` 或 `acceptEdits` → stdout 输出 `{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"该命令会改变 guard 的保护范围（<命令原文>），需要您确认后执行"}}`，exit 0。部署审批类命令的 reason 按类别改写：`approve` 为「该命令会写入部署审批（<命令原文>），需要您确认后执行」，`--force-promote` 为「该命令会越过晋级检查（<命令原文>），需要您确认后执行」，`accept` 为「该命令会记录人工验收结果（<命令原文>），人工验收结果只能由人记录，需要您确认后执行」。由宿主对这一次调用弹出审批：用户批准则执行（之后按独立 openlogos 调用更新基线），拒绝则不执行。
  - 其他值（`bypassPermissions`、`dontAsk`、`auto`、`plan`）、字段缺失或未知值、非交互运行 → exit 2 阻断，reason：「当前权限模式（<mode>）下宿主不会弹出确认，无法证明由用户批准。请让用户在终端用 `! <命令原文>` 自行执行，或切换到默认权限模式后重试；不要用对话中的口头同意替代。」（双通道输出）。
  - **依据**：Claude Code 官方 hooks 文档说明，`permissionDecision: "ask"` 在 `bypassPermissions` / `dontAsk` 模式下静默放行，在非交互模式下按 `defer` 处理，因此只有 `default` / `acceptEdits` 能保证弹出审批。实施时以真实宿主再次核实；若核实结果与此不同，以「不能证明会弹出审批即阻断」为不变量收紧。
- **Cursor**：`beforeShellExecution` 对受限命令返回 `{"permission": "ask", ...}`；宿主在自动运行等模式下是否仍弹出审批，以真实宿主实测为准；实测不能保证弹出时改为 deny，并在 `spec/cursor-plugin.md` 写明。
- **其他宿主**：不能保证人机审批 → 阻断受限命令（本案不改其适配层的，见「已知覆盖限制」）。
- **`--auto` / 无人值守**：`openlogos next --auto` 的 standing 授权不覆盖保护范围变更。无人值守运行通常处于 `bypassPermissions` / `auto` / 非交互模式，受限命令因此被阻断，不另设机制。**对宿主的合同要求**：任何驱动 AI 会话的宿主 driver（如 RunLogos 全自动模式）不得代替用户批准此类宿主审批，必须把审批交给真实用户，或让该调用保持阻断。
- **保护范围来源受保护**：各级 `.gitignore`、`info/exclude`、项目内 `core.excludesFile` 文件与 `logos/logos.config.json`（`guard.exempt` / `guard.unversioned` 所在的配置文件）属不可豁免项，纳入受保护判定与每次事后检查快照，即使被 git 忽略、位于白名单或 exempt 目录之下也受保护，Edit / Write / Bash 直接修改须立案；`logos.config.json` 中的保护范围只由经审批的受限子命令写入（之后按独立 openlogos 调用更新基线），`openlogos sync` 只按配置当前内容渲染托管区块、不改配置；`.gitignore` 托管区块只由经审批的 `openlogos ignore` 与 `openlogos sync`（按配置重渲染，适用独立 openlogos 调用豁免）写入。
- **已配置门禁的环境登记表**（来源变更 environment-promotion-approval，决策 C11，D14）：
  - **识别**：guard 读取 `logos/environments.yaml` 当前内容，出现 `promote_from`、`require_approval` 或 `manual_acceptance`（来源变更 smoke-manual-acceptance，人工验收开关，`spec/environments.md` §15.2）字段名，或出现反斜杠字符（YAML 双引号键可用 `\u`、`\x` 转义或续行写出字段名，guard 不解析 YAML、无法可靠证明无门禁），即视为已配置门禁；误判只会多拦。与之配套，登记表加载器要求门禁字段以普通键名书写，原文不含字段名字面量而解析出门禁字段时按 `ENV_FIELD_INVALID` 拒绝（`spec/environments.md` §12.1），因此 CLI 认定的门禁必然被本条识别（review delta-r1 F2）。文件不存在，或三个字段名都不出现、也无反斜杠字符时不适用本条。本条的识别字段同样适用于「guard.exempt 与内置默认」中环境登记表一项的例外（该处列举的两个字段名按本条扩展为三个）。
  - **保护**：已配置门禁时，该文件是部署门禁策略来源，与「保护范围来源受保护」同属不可豁免项——不适用内置默认豁免或 `guard.exempt`，不以活跃提案作为放行理由，有无活跃提案、任何 lifecycle 下结论相同。
  - **Edit / Write / MultiEdit / NotebookEdit**：Claude Code 在 `permission_mode` 为 `default` / `acceptEdits` 时返回 `permissionDecision: ask`，reason「该修改会改变部署门禁配置（logos/environments.yaml），需要您确认后执行」，由宿主对这一次修改弹出审批；其他模式、字段缺失、未知值、非交互运行 → exit 2，reason 提示由用户自行编辑该文件，或切换到默认权限模式后重试。不区分修改是否削弱门禁。
  - **Bash / PowerShell**：可确定写入目标为该文件的形态（重定向、`tee`、`sed -i`、`rm` / `mv` / `cp` 目标等）一律 exit 2（不返回 `ask`），提示同上；无法事前确定目标的写法属「已知覆盖限制」第 4、7 条。两道识别任一命中即阻断：
    - **① 文本识别**（来源变更 guard-readonly-registry-access，Team #30；判定步骤与示例权威见功能规格 §2.126）：
      - 先按宿主 shell 识别引号、转义与完整的重定向操作符，操作符整体不参与切段。Bash：`>`、`>>`、`>|`、`&>`、`&>>`、`N>`、`N>>`、`N>|`、`>&N`、`N>&M`、`<>`；PowerShell：`>`、`>>`、`N>`、`*>`、`N>&1`。
      - 再以引号外的顶层控制操作符切段，heredoc 正文不按命令切段。Bash：`;`、`&&`、`||`、`|`、`|&`、单独的 `&`、换行；PowerShell：`;`、`&&`、`||`、`|`、换行。
      - 段内的词按角色区分：命令词（跳过开头的变量赋值与 PowerShell 调用操作符 `&` 之后的第一个词）、重定向目标与普通参数。引号内的 `>` 不是重定向操作符。
      - 写入信号指两种：一是命令词去掉引号与路径前缀后属于写类命令名清单（既有清单），且该段去引号文本含登记表文件名（不区分源与目标）；二是输出重定向的目标去引号后以登记表文件名结尾。重定向目标为 `/dev/null`、`$null`、`NUL`、`&N` 等流合并或丢弃形态，或为其他文件时不算写入信号。只读命令的普通参数（如 `grep -F 'cp' …`、`grep -F 'x > logos/environments.yaml' …` 的搜索词）中出现写类命令名或 `>` 不算写入信号。
    - **保守回退**：出现以下任一情形时，按「命令含登记表文件名且原文任意位置含写入信号即命中」判定，只会多拦：
      - 引号不闭合或无法切段；
      - heredoc / here-string 正文中出现登记表文件名（不区分正文喂给解释器还是经管道间接执行）；
      - 命令替换或进程替换中出现登记表文件名；
      - 写入去向无法确定：先按词的角色找出写入候选，不要求已知目标是登记表。写入候选指任一输出重定向（看其目标），或命令词属于写类命令名清单的段（看其全部参数）。任一候选的去向含变量展开、命令替换、通配或 `~`（`$null` 除外）即回退，如 `F=logos/environments.yaml; echo x > $F`。只有去向都可确定时，才判断是否指向登记表；
      - 任一段的命令词会把参数或标准输入当作命令执行：shell 与解释器（`sh`、`bash`、`python`、`node`、`pwsh` 等）、执行包装（`eval`、`source`、`env`、`sudo`、`xargs`、`find` 等）、PowerShell 的 `Invoke-Expression`、`ForEach-Object` 等，清单见功能规格 §2.126.2；
      - 引号外的分组或复合结构（Bash `(`、`)`、`{`、`}` 与命令位置的 `if`、`while`、`for`、`case` 等关键字；PowerShell `(`、`)`、`{`、`}`）。
    - **② 引擎识别**：Bash 经事后检查引擎 classify 解析出的可确定写入目标为该文件，不变。② 只在 Claude Code `tool_name=Bash` 且引擎可用时调用；`tool_name=PowerShell` 与引擎不可用时只靠 ①，因此 ① 本身须拦住全部可确定写入形态。
    - 只读取登记表的命令不因同一命令中与登记表无关的重定向或命令名被阻断，如：带 `2>/dev/null` 的 `grep`、把登记表内容重定向到其他文件的 `cat`、另一段含 `2>&1` 的复合命令、以写类命令名或 `>` 为搜索词的 `grep`。
  - **Cursor 与其他宿主**：不能保证弹出审批的入口一律阻断；Cursor `beforeShellExecution` 对可确定写入或删除该文件的命令返回 deny，文件编辑为事后报告（同 Cursor 既有限制）。Cursor 的文本识别与上条 ① 同一判据：`platform` 为 win32 时按 PowerShell 记号，否则按 Bash 记号；引擎 `writeTargets` 识别只在非 win32 调用。Claude Code 与 Cursor 对同一命令、同一 shell 类型的结论相同（共用测试向量）。
  - **未识别为已配置门禁**（三个字段名都不出现、也无反斜杠字符）：按 `guard.exempt`（含内置默认）判定，行为与引入前一致；从无门到加门的那一次修改按此放行。
- **非 Claude / Cursor 宿主**（来源变更 smoke-manual-acceptance，评审 delta-r1 F3）：qoder / workbuddy / zcode 适配层对 `openlogos accept` 一律拒绝，判定先于生命周期与安全命令的提前放行，见「已知覆盖限制」第 5 条例外；其他不能保证人机审批的宿主同样阻断。
- **人工验收结果的提示**（来源变更 smoke-manual-acceptance）：`accept` 被阻断时的提示与部署审批类命令一致，并补充「请在终端以 `! <命令原文>` 记录，或在 RunLogos 界面逐条记录；不要由 AI 代记」。宿主 driver 不得代替用户批准。

### Claude Code hook 注册与引擎分发

- **事后检查引擎**：单一实现 `plugin/bin/guard-post-check.cjs`（Node，CommonJS），由 guard-check、Claude hooks、Cursor runtime、CLI 的 `change` / `archive` 共用。子命令：`snapshot`（PreToolUse 拍快照，含 `--rebase-only`）、`check`（PostToolUse / PostToolUseFailure / Stop / PreToolUse 补查 / SessionStart，含 `--stop`、`--session-start`、`--rebase-only`）、`restore`（按报告记录恢复单个路径）、`boundary-start`、`boundary-end`。
- **分发**：作为 asset-manifest 托管资产随 init / sync 部署到 `.claude/openlogos/bin/guard-post-check.cjs`（Claude 宿主）与 `.cursor/hooks/openlogos-guard-post.cjs`（Cursor 宿主，同一份字节）；缺失 / 漂移即刷新，重复 sync 零变化。
- **注册**（`.claude/settings.json`，幂等合并，旧托管条目原地升级，用户条目字节保真；三条事后检查命令使用 `${CLAUDE_PROJECT_DIR}` 占位符，PreToolUse 形态约束与托管识别封闭表见 §hook 注册形态（规范性））：

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell",
        "hooks": [
          { "type": "command", "command": "\"$CLAUDE_PROJECT_DIR\"/.claude/openlogos/bin/guard-check" }
        ]
      }
    ],
    "PostToolUse": [
      {
        "matcher": "Bash|PowerShell|BashOutput|TaskOutput|KillShell|TaskStop",
        "hooks": [
          { "type": "command", "command": "node \"${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-post-check.cjs\" check" }
        ]
      }
    ],
    "PostToolUseFailure": [
      {
        "matcher": "Bash|PowerShell",
        "hooks": [
          { "type": "command", "command": "node \"${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-post-check.cjs\" check" }
        ]
      }
    ],
    "Stop": [
      {
        "hooks": [
          { "type": "command", "command": "node \"${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-post-check.cjs\" check --stop" }
        ]
      }
    ]
  }
}
```

- `PreToolUse` 既有条目不变：guard-check 内部对 Bash / PowerShell 调用 `snapshot`，对命中 matcher 的任意工具调用做补查。
- `PostToolUse` 收到后台任务查询 / 终止类工具时只处理后台记录的关闭判定。matcher 中写入宿主当前不存在的工具名无副作用。
- SessionStart：既有 phase launcher 调用 `check --session-start`，把待报告项并入注入上下文。
  - **会话输入转发**（fix-guard-background-record-never-closed）：`plugin/bin/openlogos-phase` 在 hook（JSON）模式下，在启动任何子进程之前读取一次自身 stdin 并保存；调用引擎 `check --session-start` 时把保存的内容原样写入引擎 stdin。修改前该调用固定传入空输入，引擎拿不到 `session_id`，无法判断记录是否属于当前会话。
  - stdin 是终端、为空、读取失败或不是 JSON 对象时，照常调用引擎并传入空输入：接管、对比与待报告项注入不受影响，本次不做超期关闭（关闭条件 5），由之后第一个带 `session_id` 的检查点回收。launcher 的退出码与输出不因此改变。
  - `--plain` 模式不读取 stdin、不调用引擎，行为不变。Windows 下 `openlogos-phase-launcher.cjs` 自行渲染阶段信息、不调用引擎（既有行为），超期关闭同样落到之后的检查点；非 Windows 下它以继承的 stdin 启动 `openlogos-phase`，不需要改动。
  - launcher 不解析、不改写、不落盘该输入；引擎在 `--session-start` 下只使用其中的 `session_id`，事件类型仍由 `--session-start` 决定，不由输入中的 `hook_event_name` 决定。
- 不注册 SessionEnd。
- 引擎缺失或 node 不可执行时，PreToolUse 按「非 git 回落」判定；Post / Stop hook 自身无法运行属宿主非阻断错误，不构成放行依据（事前已回落）。

### 非 Claude 宿主

- **Cursor**：按 §Cursor hooks 部分强度门禁适配合同 与 `spec/cursor-plugin.md` 接入 `beforeShellExecution`（事前轻判 + 快照）、`afterShellExecution`（事后检查）与 `afterFileEdit`（事后检测），保护对象与 Claude Code 一致。
- **qoder / workbuddy / zcode**：沿用各自按 proposal_step 收窄的保守模型，本案不改；它们不使用 git 判据，也不实现保护范围变更的宿主原生审批。
- **codex / opencode**：无写入拦截，不涉及。

### 已知覆盖限制

1. 宿主始终不报告结束的后台任务（脱离会话的守护进程、缺少调用标识的调用），其记录若不属于当前会话，在建立超过 7 天后的下一个检查点关闭（「执行记录生命周期」关闭条件 5），期间的受保护变化以「需向用户确认」形式各报告一次，不会静默放过。超期关闭后，该进程之后的写入不再归到任何记录，只会在下一次调用建立快照时被当作执行前已有内容。属于当前会话、又拿不到可信结束证据的记录（Stop 输入没有有效的后台任务现状，或记录未回填后台任务标识）不保证在 7 天内关闭：只要该会话仍在使用或被恢复，它就一直保留，换到另一个会话后才适用超期关闭；不为这类记录另设关闭依据。
2. 事后检查发生在写入之后：受保护内容已被改动，依赖反馈与恢复合同回滚；超过 5 MiB 或无法读取的条目不可自动恢复；恢复命令在 git 对象回收前有效。
3. 独立 git / openlogos 调用的残余风险见「独立 git / openlogos 调用豁免」。
4. Bash 经无法事前确定目标的写法（如 `node -e`）写入 `logos/.openlogos-runtime/` 时，该目录被忽略且不在快照范围内，事后检查无法发现；运行时目录的保护以 Edit / Write 事前阻断与可确定目标的 Bash 事前阻断为限。
5. qoder / workbuddy / zcode 的现有 shell 判定若把 `openlogos *` 视为安全命令，会放行保护范围变更受限命令（含部署审批类命令 `openlogos approve` 与带 `--force-promote` 的 `openlogos deploy`）而不经宿主审批；这三个适配层也不实施「已配置门禁的环境登记表」保护；本案与 environment-promotion-approval 均不改这三个适配层，该差异如实保留。
   例外（来源变更 smoke-manual-acceptance，评审 delta-r1 F3）：人工验收记录命令 `openlogos accept` **不**属于本条限制。这三个适配层不能保证弹出可靠的原生审批，因此在 `decideGuard` 的任何提前放行（含「initial 生命周期不启用变更硬门禁」与安全命令判定）之前，凡 Bash / `execute_command` 命令文本中出现 `openlogos accept`（独立、复合、`bash -c` / `eval` 内嵌，任何参数形态含 `--help`），一律返回拒绝，提示用户在终端执行或经 RunLogos 界面记录；有无活跃提案、任何生命周期下结论相同。
7. **威胁模型**：guard 防的是 AI 无意或惯性越界，不防有意对抗的 agent（例如它可以修改白名单内 `.claude/` 下的 hook 注册，或以无法事前确定目标的写法篡改运行时目录）。C14 的保证范围是：在宿主会弹出审批的模式下，保护范围变更必须经用户在宿主界面批准。
6. 被 git 忽略、不在 `logos/resources/` 下、未被跟踪且不属不可豁免项的内容按设计不受保护，事后检查不覆盖。
8. OpenLogos 运行时目录 `logos/.runtime/` 下的普通文件不在事后检查的观察范围内（见「OpenLogos 运行时状态的事后筛选（guard-runtime-state-exempt）」）：AI 经无法事前确定目标的 Bash 写法改写其中的文件（如伪造 archive-watch 的请求或实例文件）时，事后检查不会发现；文件工具的直接写入与可确定目标的 Bash 写入仍由事前判定处理。该目录下属于保护范围来源或 git 元数据的文件不受本条影响。

### 取代声明

以下取代除特别注明「两种模式均取代」外，均限于「git 判据生效」时；非 git 回落时被取代的原结论仍然生效。两种模式均取代的是「适用条件与非 git 回落」第 5 条列出的四处保守修改：`.gitignore` 白名单行、不可豁免项先于白名单与 exempt、R-REF / R-STAGING 硬编码改读 `guard.exempt`、受限命令的宿主原生审批。既有用例中断言「`.gitignore` 白名单放行」「R-REF / R-STAGING 硬编码」的，在两种模式下结论都已改变，须改写断言，不再作为回落回归锚：

1. §判定逻辑 框图第 3 步「检查白名单 → 未命中即 exit 2」：取代为「受保护判定」（Edit / Write 类）与「Bash / PowerShell 判定顺序」（shell 类）；第 1、2 步不变，保护范围变更受限命令的确认先于第 1 步。
2. §白名单规则「Bash 命令白名单」与「Bash 写入操作检测模式」作为放行 / 阻断依据的结论：取代为只读快照优化与事前目标提取入口；其中「`git push` 始终放行」澄清的结论不变（全部独立 git 调用放行）。
3. §Bash 写命令路径提取与逐路径管辖判定「判定顺序（不变）」三条与「解析不出（fail-closed 边界）」的「维持现行无条件阻断」：取代为「Bash / PowerShell 判定顺序」第 5–7 步，解析不出事前放行、由事后检查兜底。
4. §资料目录与基线 staging 默认路径豁免（规范性）中「本节把两类路径纳入内置默认豁免，**不新增配置开关、白名单管理命令、审批标记或 run 状态解析**」：取代为两类路径由 `guard.exempt` 内置默认表达，并新增 `openlogos exempt` / `openlogos ignore` 与宿主原生审批（两种模式均取代）；该节「Bash 写入复用」中「维持现行无条件阻断」与「`BASH_SAFE_PATTERNS` 先判」两项结论按第 2、3 条取代；匹配约束与「仍受保护的相邻路径」不变。
5. §Claude Code guard 跨平台可移植性与输入 fail-closed（规范性）「工具覆盖」表中 `Bash` / `PowerShell` 行的判定路径「安全白名单 → 写入模式 → 路径提取与逐路径管辖判定」：取代为「Bash / PowerShell 判定顺序」；「Windows shell 输入的判定顺序」第 2 条「任一目标解析不出即阻断」取代为事后检查兜底，写入信号识别保留用于事前目标提取。
6. 各「不变量」小节（§管辖边界 第 5 条、§Bash 写命令路径提取与逐路径管辖判定、§资料目录与基线 staging 默认路径豁免（规范性）、§Claude Code guard 跨平台可移植性与输入 fail-closed（规范性））中「`WHITELIST_PREFIXES` 前缀表不变」「`BASH_SAFE_PATTERNS` / `BASH_WRITE_PATTERNS` 不变」「解析不出不放宽」的结论：按本节第 1–5 条取代；管辖边界、plan 阶段原型 allowlist、有活跃提案时的放行语义、拦截文案双通道与 exit 2 合同仍然不变。
7. §plan 阶段写入 allowlist（GUI 原型路径例外）「[code] 触点」第 3 条中「guard 的其余判定逻辑……均保持不变」：按本节第 1–3 条取代；plan 阶段原型 allowlist 本身不变。
8. §与现有机制的关系 表中 PreToolUse guard hook「硬性拦截（无法绕过）」：Edit / Write 类仍为事前硬拦；Bash / PowerShell 改为「事前轻判 + 事后检查」，最终判定在执行后给出。
9. §Cursor hooks 部分强度门禁适配合同 中 `preToolUse`（仅 Cursor IDE）「硬拦（宿主自身行为）」一行：已在该节「适用范围与强度声明」改为「未接入」，两种模式均适用。

### 不变量

- 管辖边界：项目根之外的写入不拦截、不告警。
- 路径归一化、符号链接防逃逸、`\` → `/` 统一与三运行时同判合同不变。
- 有活跃提案时的 proposal_step 收窄与 plan 阶段原型 allowlist 不变。
- 阻断输出的 stdout JSON + stderr 双通道合同与 exit 2 语义不变；任何阻断与事后反馈不得出现 exit 2 但 stderr 为空。
- 输入不可解析时 fail-closed 不变。
- 非 git 回落时，除「适用条件与非 git 回落」第 5 条的四处保守修改外，判定结论与修改前一致。

### [code] 触点（本 delta 只定契约）

- 分发源 `plugin/bin/guard-check`：受保护判定（不可豁免项先于白名单与 exempt）、`guard.exempt` 读取（缺省 / 损坏区分）（移除 R-REF / R-STAGING 硬编码与 `.gitignore` 白名单项）、Bash / PowerShell 事前轻判、补查、独立调用识别、受限命令按 `permission_mode` 返回 `ask` 或 exit 2、非 git 回落。
- 新增分发源 `plugin/bin/guard-post-check.cjs`：`snapshot` / `check` / `restore` / `boundary-start` / `boundary-end`，以及原始字节基线缓存、状态锁与原子落盘；快照含 git 元数据，留存与比较使用 `--no-filters` 原始字节。
- `plugin/bin/openlogos-phase`：SessionStart 调用 `check --session-start` 并注入待报告项；hook 模式下把宿主的 SessionStart 输入原样经 stdin 转交引擎（fix-guard-background-record-never-closed）。
- `cli/src/commands/init.ts` 与 sync 链路：PostToolUse / PostToolUseFailure / Stop hook 幂等注册、引擎资产分发与 asset-manifest 登记；`cli/src/commands/change.ts` / `archive.ts`：`boundary-start` / `boundary-end`。
- `plugin-cursor/hooks/runtime.cjs`、`plugin-cursor/hooks/hooks.json`、`cli/src/lib/cursor-adapter.ts`：见 `spec/cursor-plugin.md`。
- 托管副本经 sync 分发，不手改。

## Bash 非 git 回落的复合命令逐段判定（规范性）

> 来源变更：verify-smoke-guard-fixes-0-15-20（决策 C04，proposal r1 F1）。适用于 §版本控制内容保护与事后检查「适用条件与非 git 回落」第 5 条的 Bash 判定，以及引擎缺失 / node 不可用 / 整体状态采集失败导致的回落。git 判据生效时的事前轻判与事后检查**不受影响**。

### 缺陷形态

修改前回落路径 `bash_fallback_verdict` 拿**整条命令**匹配 `BASH_SAFE_PATTERNS`，命中即放行；写入模式也只锚定整条命令开头。于是 `ls && rm -rf src`、`cd <项目根> && sed -i … src/x`、`true; rm src/x` 在 launched 且无活跃提案时都被放行。PowerShell 一侧的 `ws_scan` 已按顶层分隔符拆段判定，Bash 一侧没有。

### 拆段

1. 先剥离单引号与双引号字面量（引号内的 `&&`、`;` 等不作分隔符；`echo "a && rm b"` 是一段）。
2. 再按顶层 `&&`、`||`、`;`、`|`、`&` 与换行拆段；空段忽略。
3. 命令含 `$( … )`、反引号、`<( … )` / `>( … )` 或 heredoc（`<<`）时，只要整条命令任意位置出现写入模式，即按解析不出阻断；不解析其内部命令。

### 逐段判定

1. **安全白名单**：只有**每一段**都命中 `BASH_SAFE_PATTERNS` 才凭白名单放行。
2. **写入模式**：任一段命中 `BASH_WRITE_PATTERNS`，即对**该段**做既有的路径提取（§Bash 写命令路径提取与逐路径管辖判定「路径提取规则」）与逐路径管辖判定；该段解析不出目标时阻断。
3. **整条结论**：任一段不放行，整条命令阻断（exit 2，`block()` 双通道保持）；全部段放行才放行。
4. 未命中任何模式的段按既有规则（未知命令默认放行）处理。

### 有效工作目录（路径基准合同）

逐段套用既有判据时，既有路径解析以 guard 进程自身的 cwd 为基准，而白名单放行 `cd`——若不规定基准，`cd src && rm ../src/a.ts` 中的 `../src/a.ts` 会按 guard cwd 解析为项目外而被误放行，实际写入的却是 `<项目根>/src/a.ts`。因此：

1. 各段按出现顺序维护「有效工作目录」，初值为 guard 自身 cwd。
2. 写入段的**相对**目标先按当时的有效工作目录解析为绝对路径，再对项目根做既有管辖判定；**绝对**目标按其本身判定，不受前序目录切换影响。
3. **可确定的推进及其作用域**：目录切换段是 `cd` 或 `pushd` 后跟**单个**字面量参数（不含 `$` 变量、通配符 `*` `?` `[`、波浪号 `~`、命令替换）时，有效工作目录推进为该参数解析出的目录（相对参数按当前有效目录解析）。该推进**只在从该段起以 `&&` 连续相连的条件链内有效**：链内后续段只有在目录切换成功时才会执行，因而必然使用新目录。目录参数形态合法并不证明切换会成功（如目标不是目录），所以不能把新目录带出这条链（delta r1 F2）。
4. **不确定**：以下任一情形使有效工作目录变为不确定，此后整条命令中**任一写入段**按解析不出阻断，**绝不**以 guard 原 cwd 或假定的新目录的解析结果作为项目外放行依据；不确定一经产生即持续到命令结束：
   1. 非字面量的目录切换——无参数 `cd`、`cd -`、`popd`、参数含变量或通配、位于子 shell 或条件分支内；
   2. 字面量目录切换所在的 `&&` 条件链被 `;`、换行、`||`、`|` 或 `&` 结束——无论这个边界紧跟在切换段之后（`cd src; rm ../src/a.ts`），还是链中又经过若干段之后才出现（`cd /dev/null && true; rm src/a.ts`：`cd` 失败时 `true` 被跳过，`;` 之后的 `rm` 仍在原目录执行）。边界之后的段可能在新目录、也可能在原目录执行，基准不唯一。
5. 只读段（命中安全白名单或未命中写入模式）不受有效工作目录影响。

### 验收矩阵（非 git、launched、无活跃提案）

| 命令 | 结论 |
|---|---|
| `ls && rm -rf src`、`true; rm src/x`、`cd <项目根> && sed -i 's/a/b/' src/x`、`echo $(rm src/x)` | 阻断（修改前放行） |
| `cd src && rm ../src/a.ts` | 阻断（有效目录推进后目标为受保护源码） |
| `cd src; rm ../src/a.ts`、`cd "$D" && rm a.ts`、`cd - && rm a.ts`、`cd a \|\| cd b && rm x` | 阻断（有效目录不确定） |
| `cd /dev/null && true; rm src/a.ts`、`cd /dev/null && true` 换行 `rm src/a.ts`、`cd src && true \|\| rm ../src/a.ts`、`cd src && ls & rm ../src/a.ts` | 阻断（条件链被结束后有效目录不确定；按假定新目录解析会把受保护源码误算到项目外） |
| `cd src && cat a.ts; cat b` | 放行（只读段不受有效目录影响） |
| `ls && cat x`、`git status \| head`、`echo "a && rm b"`、`cd src && cat a.ts` | 放行 |
| `cd src && rm /项目外绝对路径/x` | 按真实目标判定：项目外 → 放行 |
| 任意单条命令 | 判定结果与修改前逐字一致 |

### 不变量

- 单条命令（拆段后只有一段）的判定结果逐字不变；`WHITELIST_PREFIXES`、`BASH_SAFE_PATTERNS` / `BASH_WRITE_PATTERNS` 模式表、拦截文案、exit 2 合同与 plan 阶段原型 allowlist 不变。
- 收紧只影响复合命令；解析能力之外一律保守阻断，guard 不实现完整 shell 解释器。
- git 判据生效时的事前轻判、快照与事后检查不受影响。

### [code] 触点（本 delta 只定契约）

- `plugin/bin/guard-check` 的 `bash_fallback_verdict` 落实拆段、逐段判定与有效工作目录；sync 部署副本 `.claude/openlogos/bin/guard-check` 经 `openlogos sync` 分发（guard-check 为 asset-manifest 托管资产，随 0.15.20 发布刷新）。

## Bash 模式表的 ERE 解释与跨平台同判（规范性）

> 来源变更：fix-guard-tee-pattern-linux（决策 C01；由 release-0-16-0 部署门② Linux 干净克隆预演暴露）。适用于 `plugin/bin/guard-check` 中的 `BASH_SAFE_PATTERNS` 与 `BASH_WRITE_PATTERNS`，以及经 sync 分发的托管副本。

### 缺陷形态

guard 用 `grep -qE` 对模式表逐条匹配，条目因此按 POSIX 扩展正则（ERE）解释，而不是按字面串解释。修改前，`BASH_WRITE_PATTERNS` 含条目 `"| tee "`：开头的 `|` 在 ERE 里是交替符，该条目的实际含义是「空串，或 ` tee `」。不同 grep 对空分支的处理不同：

| 平台 | grep | `"| tee "` 的实际行为 | 后果 |
|---|---|---|---|
| Linux / CI | GNU grep | 空分支匹配任意输入 | 非 git 回落时，所有不在 `BASH_SAFE_PATTERNS` 里的命令都被判为写入：`make build`、`git status \| head` 被阻断；git 判据下的事前轻判也对任意命令进入目标提取 |
| macOS | BSD grep | 整条不匹配任何输入 | `… \| tee 文件` 不被识别为写入 |

Cursor 侧同一张表写作 `/\| tee /`（`plugin-cursor/hooks/runtime.cjs`），本意为字面量「管道接 tee」，只有 Bash 侧漏了转义。

### 规则

1. **按 ERE 书写**：模式表每一条都是 POSIX ERE，由 `grep -E` 解释。需要字面量含义的元字符必须转义：`|` 写作 `\|`（bash 双引号字符串内写作 `"\\| …"`），`[`、`(`、`.`、`*`、`+`、`?` 等同理。
2. **禁止空分支**：任一条目都不得产生空的交替选项。具体为：不得以未转义的 `|` 开头或结尾，不得出现相邻的未转义 `||`，也不得在分组内出现 `(|`、`|)`。有意的交替（如 `"^ls |^ls$"`，两侧都非空）合法。
3. **`| tee ` 的语义**：`BASH_WRITE_PATTERNS` 中该条目写作 `"\\| tee "`，语义为字面量「管道接 tee」，与 Cursor 侧 `/\| tee /` 一致。
4. **跨平台同判**：对同一输入，guard 在 GNU grep 与 BSD grep 下必须给出相同的退出码与阻断文案。模式表条目只能使用两者语义一致的 ERE 子集，不得依赖任一实现的扩展或未定义行为（空分支、`\d`、`\s`、反向引用等）。

### 修复后的判定

| 输入（非 git 回落、launched、无活跃提案） | Linux | macOS |
|---|---|---|
| `make build`、`npm run release:local`（未知单条命令） | exit 0（修改前 exit 2） | exit 0 |
| `git status \| head`、`ls \| head` | exit 0（修改前 exit 2） | exit 0 |
| `cat src/x \| tee src/a.ts` | exit 2 | exit 2 |

### 不变量

- 模式表的条目集合、判定顺序（`BASH_SAFE_PATTERNS` 先判）、逐段判定、有效工作目录、路径提取与逐路径管辖判定、拦截文案、exit 2 合同、git 判据下的事前轻判与事后检查均不变。本节只修正一条模式的写法，使其回到既有本意，并约束今后的写法。
- 各「不变量」小节中「`BASH_SAFE_PATTERNS` / `BASH_WRITE_PATTERNS` 模式表不变」的含义是**语义不变**；本节对 `| tee ` 的转义属于语义修正，不构成对这些不变量的违反。

### [code] 触点（本 delta 只定契约）

- `plugin/bin/guard-check`：`"| tee "` 改为 `"\\| tee "`；托管副本 `.claude/openlogos/bin/guard-check` 与源模板逐字节一致；`cli/asset-manifest.json` 由生成器重算。
- 测试：UT-S09-459（模式表无空分支的静态守卫）、UT-S09-460（非 git 回落的跨平台同判行为矩阵），见 `logos/resources/test/core-S09-test-cases.md`。

## 按文件归属的模块生命周期判定（module-lifecycle-guard，规范性）

来源变更 module-lifecycle-guard（决策 C01、C02；proposal r1 评审 F1）。`spec/logos-project.md` 把生命周期定义为模块级，guard 此前却按项目级判定：任一模块 launched，整个项目都按 launched 拦截。本节把判定改为按「被写入的文件归属哪个模块」：确定只归属 initial 模块的文件不需要活跃提案即可写入，其余文件的判定不变。本节约束分发源 `plugin/bin/guard-check`、事后检查引擎 `plugin/bin/guard-post-check.cjs`、`plugin-cursor/hooks/runtime.cjs`、`plugin-qoder/hooks/runtime.cjs`、`plugin-workbuddy/hooks/runtime.cjs`、`plugin-zcode/runtime/hook-runtime.js`，以及 SessionStart 源模板 `plugin/bin/openlogos-phase` 与 `plugin-codex/session-start.sh`；托管副本经既有 init / sync 与资产 manifest 分发获得。

### 术语

| 术语 | 含义 |
|---|---|
| 混合生命周期项目 | `modules[]` 中至少一个模块为 `lifecycle: launched`，且至少一个为 `lifecycle: initial` |
| 归属集合 `owners(rel_path)` | 按下文「归属判定」得到的模块 id 集合；对不参与归属的路径无定义（`not-applicable`） |
| initial 归属 `initial_owned(rel_path)` | `owners` 非空且其中每个模块都是显式 `lifecycle: initial` |

### 归属判定

判定对象为既有归一化产出的项目根相对路径 `rel_path`（见 §管辖边界 与 §Claude Code guard 跨平台可移植性与输入 fail-closed（规范性）「路径比较」）。按顺序判定，先命中先返回：

| 步骤 | 条件 | 结论 |
|---|---|---|
| 1 | 不可豁免项：§版本控制内容保护与事后检查「受保护判定」第 2–4 步（guard 自有状态、保护范围来源、git 元数据），以及已配置门禁的环境登记表 | `not-applicable`，沿用既有判定 |
| 2 | 既有流程产物与白名单：`WHITELIST_PREFIXES`、`guard.exempt`（含内置默认）、`logos/resources/verify/` | `not-applicable`，沿用既有判定 |
| 3 | 共享配置 `logos/logos.config.json` | `not-applicable`，按 launched 保护（它同时命中第 1 步） |
| 4 | 位于 `logos/resources/` 下，文件名以 `<id>-` 开头且 `<id>` 为已登记模块 id（多个时取最长） | `{<id>}` |
| 5 | 位于 `logos/resources/api/`，文件名匹配 `^S[0-9]+-.*\.ya?ml$`，且 `scenarios[]` 中有同 id 场景，其 `module`（缺省 `core`）为已登记模块 | `{该 module}` |
| 6 | 其余：逐模块用其合法 `paths` 条目做 glob 整串匹配 | 命中的模块 id 集合（可为空） |

- **glob 语义**与 `cli/src/lib/verify-scope.ts` 的 `globToRegExp` 相同：`**` 跨段（`a/**/b` 中可匹配零段）、`*` 段内任意字符、`?` 单个非 `/` 字符。**合法条目**与 `isValidModulePath` 相同：非空字符串、不以 `/` 开头、不含 `..` 段；非法条目不参与匹配，不影响同模块其他条目。
- **前缀匹配**与 `prefixModule` 相同：按 id 长度降序取第一个满足 `basename.startsWith(id + "-")` 的模块。
- **目录目标**（review delta-r1 F3）：按以下规则判定，任一不满足即不视为 `initial_owned`：
  1. 目录本身不命中第 1 步，其下也不存在第 1 步路径；
  2. **git 判据生效时**，枚举其下全部受 guard 保护的现存后代：复用事后检查引擎快照的候选采集（`guard-post-check.cjs` 中已跟踪文件、未跟踪未忽略文件、被忽略的 `logos/resources/` 文件、任意层级被忽略的 `.gitignore`、保护范围来源与 git 元数据），对位于该目录下的候选逐个做「受保护判定」，每个受保护的候选都 `initial_owned`。被 git 忽略且不受保护的后代（依赖、构建产物等）不影响结论；被忽略但受保护的规格（`logos/resources/` 下）计入枚举；
  3. **非 git 回落时**，以及不使用 git 判据的宿主（Qoder / WorkBuddy / ZCode），枚举其下全部现存文件，每个都 `initial_owned`；
  4. 枚举失败（git 查询非零退出或无法解析、遍历出错）时不视为 `initial_owned`，按既有规则判定。

  目录不存在或为空时按目录路径本身判定。
- **yaml 读取**：`logos/logos-project.yaml` 缺失、无法解析或 `modules` 不是数组时，不做按文件判定，`initial_owned` 恒为假，项目级判定与修改前一致。bash 运行时以纯 bash 解析所需子集（`modules[].id` / `lifecycle` / `paths`，`scenarios[].id` / `module`；支持引号、CRLF、`paths` 流式与块式写法），解析不出某字段时按该字段缺失处理，不得因此放宽。
- **lifecycle 取值**：只有值恰为 `initial` 的模块计入 initial；缺省或其他值的模块使 `initial_owned` 为假。

### 判定位置

`initial_owned` 只把结论从「受保护 / 收窄」改为「放行」，不新增阻断。各流程中的插入点：

1. **先于归属判定、结论不变**：保护范围变更受限命令与部署审批受限命令（C14、C05）、已配置门禁的环境登记表（C11）、guard 自有状态的写入检查。
2. **项目级短路不变**：所有模块均非 launched（修改前的「全部 initial」）→ exit 0。
3. **Edit / Write / MultiEdit / NotebookEdit**：在活跃提案检查之前，目标 `initial_owned` → exit 0。因此有无活跃提案、活跃提案处于哪个 `proposal_step`（含 plan 阶段未批准与原型 allowlist、delta-writing、ready-to-merge、coding）都放行。非 `initial_owned` 的目标沿用该宿主修改前的提案期规则，结论不变：Claude Code 有活跃提案时只在 plan 阶段收窄本提案的 delta、其余路径放行；Qoder / WorkBuddy / ZCode 按各自 `proposal_step` 表收窄。本节不为 launched 目标新增提案期收窄（review delta-r1 F2）。
4. **Bash / PowerShell，git 判据生效**：§版本控制内容保护与事后检查「Bash / PowerShell 判定顺序」第 6 步中，`initial_owned` 的已确定目标不计为受保护；事后检查（引擎 `check`、PostToolUse / PostToolUseFailure / Stop / 补查）不把 `initial_owned` 路径的变化写入待报告项。有活跃提案时，提案期判定对 `initial_owned` 目标不做收窄。
5. **Bash / PowerShell，非 git 回落**：逐段、逐路径管辖判定中，`initial_owned` 路径与白名单路径同样视为放行；解析不出写入目标仍按既有规则阻断。
6. 阻断与报告的 reason 只列出非 `initial_owned` 的目标或变化。

### 各宿主合同

- **Claude Code**：`plugin/bin/guard-check` 以 bash 实现归属判定，并在 `is_protected` 调用点与 Edit / Write 提案期分支前按「判定位置」接入；`guard-post-check.cjs` 导出同一归属函数供 `protectVerdict` 与 Cursor 复用。
- **Cursor**：`beforeShellExecution`、`afterShellExecution`、`afterFileEdit` 经引擎复用同一归属函数；部分强度声明不变。
- **Qoder / WorkBuddy / ZCode**：各自的共享 `proposal_step` 决策中，表内 `initial` 行改为「全部模块非 launched：沿用既有 initial 规则；混合生命周期项目中 `initial_owned` 的目标：放行，先于其余各行」。它们仍不使用 git 判据，也不实现保护范围变更的宿主原生审批。
- **codex / opencode**：无写入拦截，不涉及；Codex 只改 SessionStart 提示。

### SessionStart 提示

`plugin/bin/openlogos-phase` 与 `plugin-codex/session-start.sh` 在混合生命周期项目中，除既有项目级提示外追加按模块的一段：每个 initial 模块一行（模块 id、「按 Phase 推进，无需变更提案」、豁免范围：`<id>-` 前缀规格与 `paths` 列表，未声明 `paths` 时写明「代码仍需提案」），每个 launched 模块一行（模块 id、「变更须先立案」）。全部 initial、全部 launched 项目的注入文本不变。SessionStart 只提供指导，不是授权来源；授权以每次 PreToolUse 重读磁盘的结论为准。

### 共享测试向量

新增 `plugin/test-vectors/guard-module-lifecycle.json`：每条向量含 yaml 夹具标识、`rel_path`、期望结论（`initial` / `launched` / `unattributed` / `cross` / `not-applicable`）与命中步骤号。Claude bash 实现、引擎与四个非 Claude 宿主运行时以同一份向量校验，结论逐条相同。随包分发与 manifest 登记沿用 `guard-protected.json` 的既有机制。

### 不变量

- 只有 `initial_owned` 为真的路径会因本节放行；其余路径在任何宿主、任何模式下的结论与修改前相同。
- 全部 initial、没有 initial 模块的项目：判定结论、reason 与 SessionStart 文本与修改前逐字节一致。
- 不可豁免项、受限命令、门禁登记表先于归属判定；本节不改变它们。
- 不新增 hook、不新增判定阶段、不新增配置字段；只读 `modules[].lifecycle`、`modules[].paths` 与 `scenarios[].module`。
- 持久化指令中的变更管理条款与本节同口径，见 `spec/agents-md.md`「混合生命周期项目的变更管理条款生成（module-lifecycle-guard）」。

### [code] 触点（本 delta 只定契约）

- `plugin/bin/guard-check`、`plugin/bin/guard-post-check.cjs`、`plugin-cursor/hooks/runtime.cjs`、`plugin-qoder/hooks/runtime.cjs`、`plugin-workbuddy/hooks/runtime.cjs`、`plugin-zcode/runtime/hook-runtime.js`：实现归属判定并按「判定位置」接入。
- `plugin/bin/openlogos-phase`、`plugin-codex/session-start.sh`：按模块提示。
- `plugin/test-vectors/guard-module-lifecycle.json` 及其随包登记。
- 托管副本经 init / sync 分发，不手改。

## 企业知识目录的免立案录入（knowledge-direct-intake，规范性）

来源变更 knowledge-direct-intake（决策 C01、C02、C06；proposal-r1 F2、r2 F2）。本节说明 launched 项目在**无活跃提案**时录入企业知识（`logos/resources/knowledge/`）的 guard 边界。结论：**不新增引擎规则、不新增内置默认豁免**，复用既有「独立 git / openlogos 调用豁免」与「管辖边界」。规则权威：功能规格 §2.103.12。

### 保护范围不变

- `logos/resources/knowledge/` 不加入 `guard.exempt` 内置默认；在 launched、无活跃提案时是受保护内容。Edit / Write / MultiEdit / NotebookEdit 的事前判定、Bash / PowerShell 的事前轻判与事后检查，对该目录的结论与其他规格目录相同。
- **原因（规范性记录）**：Claude 托管的 PostToolUse / PostToolUseFailure 匹配器只覆盖 shell 类工具，不含 Write / Edit；Edit / Write 的事前判定命中豁免即放行、不建本次快照；事后引擎的 `restore` 依赖受保护路径的快照与报告；Cursor `afterFileEdit` 只能事后报告。若把知识目录加入豁免并让文件工具直写，「检查不通过即回滚」在多数宿主上拿不到回滚证据。录入因此集中到在写入前校验的 CLI 命令。
- 阻断文件工具写知识目录时，reason 在既有「下一步为 `openlogos change <slug>` 立案」之前增加一句：「录入企业知识请使用 `openlogos knowledge apply <候选目录>`（无需立案），见 `spec/directory-convention.md`」。只改提示文字，不改判定。

### 录入命令的写入归属

- `openlogos knowledge apply …` 与 `openlogos knowledge index` 以独立调用形态执行（允许 `cd` 前缀段，见「独立 git / openlogos 调用豁免」的切段规则）时，其对 `logos/resources/knowledge/` 与 `logos/resources/reference/knowledge/` 的写入归属该调用，不报告变化；存在未关闭执行记录时按既有 `--rebase-only` 规则更新被改动路径的基线。
- 与其他命令组成复合调用（如 `openlogos knowledge apply x && echo y > src/a.ts`）时不享受豁免，按普通调用拍快照并对比，反馈提示拆分调用。
- `openlogos knowledge check`、`list`、`refs` 只读，不产生写入。
- `knowledge` 子命令都不是受限命令，不触发「保护范围变更的宿主原生审批」；它们不修改 `logos/logos.config.json`、忽略规则来源或任何不可豁免项。

### 候选目录的位置

- Skill 把候选批次写到项目根之外的一次性临时目录。按「管辖边界（项目根之外路径放行，规范性）」，项目根之外的写入由宿主自身权限系统裁决，guard 不拦截、不告警；因此显式 `guard.exempt: []` 的项目同样能准备候选，无需修改保护配置。
- 候选目录位于项目内时按现行规则判定：在 `guard.exempt` 覆盖的路径（如内置默认的 `logos/resources/reference/`）下可写，否则受保护。apply 拒绝位于 `logos/resources/knowledge/` 之内的候选目录。

### 宿主一致性

- 拦截发生在 `knowledge apply` 写入之前（校验不通过即零写入），不依赖宿主的写后回滚能力；Claude Code、Cursor 与其他宿主的结论一致。
- 人工在编辑器中直接改知识目录（不经 AI 工具调用）不在 guard 覆盖范围内；由 `openlogos knowledge check` 诊断、change-lint L10 在引用处拦截（功能规格 §2.103.10、§2.103.11）。
- `openlogos next --auto` 的 standing 授权与本节无关：`knowledge apply` 不是人类确认点，也不越过任何硬红线。

### 实现落点

- `plugin/bin/guard-check`（及 Cursor / Qoder runtime 的同源阻断文案）：知识目录阻断 reason 增加上述提示。
- `plugin/bin/guard-post-check.cjs`：无改动（独立 openlogos 调用豁免已覆盖）。
- 托管副本经 init / sync 分发，不手改。

## 分层验收开关命令受限（layered-status-enable）

> 来源变更：layered-status-enable（决策 C01、C03；评审 proposal-r1 F3；功能规格 §2.113.8）。本节是「保护范围变更的宿主原生审批（C14）」受限命令清单的组成部分：凡本规范列举受限命令之处——「保护范围变更的宿主原生审批（C14）」的「受限命令」条、「独立 git / openlogos 调用豁免」的「受限命令优先」条、「Bash / PowerShell 判定顺序」中受限命令先行的各条——都包含本节的两条命令。确认来源、`--auto` 的处理、对宿主 driver 的合同要求等 C14 既有规定原样适用，本节只写新增的内容。

### 受限命令

- `openlogos layered enable` 与 `openlogos layered disable`，任何参数形态（含 `--help`、`--format json`）。类别名分别为 `layered-enable`、`layered-disable`。
- 受限的原因：它们写 `logos/logos.config.json`（「保护范围来源受保护」所列的不可豁免项），并改变提案级验收实际执行的用例范围。`logos.config.json` 只由经审批的受限子命令写入这一不变量不按写入方向区分，`disable` 同样受限。
- 在任何 lifecycle、任何提案状态下都受限（有活跃提案时也需确认），在 git 判据生效与非 git 回落两种模式下都先于安全白名单与独立调用豁免识别。
- 只接受独立调用形态（允许 `cd <目录> &&` 前缀段）；与其他命令组合、或以 `bash -c` / `eval` 字符串实参内嵌，按复合形态一律 exit 2。
- **不受限**：`openlogos layered status`（只读）、不带子命令的 `openlogos layered`、未知子命令。它们按独立 openlogos 调用的既有规则判定。
- 新增的识别分支不改变既有类别（`exempt`、`ignore`、`approve`、`--force-promote`、`accept`）的识别结果、类别名与提示。

### Claude Code

按 hook 输入的 `permission_mode` 处理，与 C14 既有受限命令相同：

- `default` 或 `acceptEdits` → stdout 输出 `permissionDecision: "ask"`，exit 0。`permissionDecisionReason` 按类别：
  - `layered-enable`：「该命令会开启分层验收（提案级验收将只执行本提案、受影响与主链路用例）（<命令原文>），需要您确认后执行」；
  - `layered-disable`：「该命令会关闭分层验收（提案级验收将恢复为项目原有的验收范围）（<命令原文>），需要您确认后执行」。关闭后 verify 按项目既有规则确定范围（配置了按模块限定范围的项目仍按模块执行），提示不得写成「回到全量」。
- 其他值（`bypassPermissions`、`dontAsk`、`auto`、`plan`）、字段缺失或未知值、非交互运行 → exit 2，reason 沿用 C14 的阻断提示：「当前权限模式（<mode>）下宿主不会弹出确认，无法证明由用户批准。请让用户在终端用 `! <命令原文>` 自行执行，或切换到默认权限模式后重试；不要用对话中的口头同意替代。」（双通道输出）。
- 用户批准并执行后，按独立 openlogos 调用更新基线：`logos/logos.config.json` 的这次变化不作为受保护内容被改动报告。

### Cursor

`beforeShellExecution` 对这两条命令返回 `{"permission": "ask", ...}`，`user_message` 含上述按类别的影响说明与完整命令原文；不支持 `ask`、或实测不能保证弹出审批的模式改为 deny；复合形态一律 deny。细节见 `spec/cursor-plugin.md` §8。

### qoder / workbuddy / zcode：「已知覆盖限制」第 5 条的例外

这三个适配层不能保证弹出可靠的原生审批。`openlogos layered enable` 与 `openlogos layered disable` **不**属于「已知覆盖限制」第 5 条的限制，处理方式与该条已有的 `openlogos accept` 例外相同：

- 在 `decideGuard` 的任何提前放行（含「initial 生命周期不启用变更硬门禁」、安全命令判定与 initial 模块归属）之前，凡 Bash / `execute_command` 命令文本中出现 `openlogos layered enable` 或 `openlogos layered disable`（独立、复合、`bash -c` / `eval` 内嵌，任何参数形态含 `--help`），一律返回拒绝。
- 拒绝提示：「分层验收开关须由用户确认后修改：本宿主无法保证原生审批，`openlogos layered enable` / `disable` 不能经 AI 执行。请在终端执行。」
- 有无活跃提案、任何生命周期下结论相同。
- `openlogos layered status` 不在拒绝之列，照各适配层既有规则判定。
- 这三个适配层对 `openlogos ignore` / `exempt` / `approve` 与带 `--force-promote` 的 `openlogos deploy` 的既有判定不改，第 5 条对它们的限制如实保留；对 `openlogos accept` 的拒绝不变。

### Codex / OpenCode

这两个宿主没有写入拦截（「非 Claude 宿主」），guard 无法在工具层拒绝这两条命令。约束只来自生成指令（`spec/agents-md.md`「分层验收开关的生成指令（layered-status-enable）」）：AI 不得执行，请用户在终端执行。因此这段指令必须在 `initial`、`launched`、`mixed` 三种生命周期视图中都生成，不能只挂在 launched / mixed 才有的条目上。AI 违反指令时命令会被执行，属已知覆盖限制，与「威胁模型」一条同口径：guard 防的是无意或惯性越界。

### 存量项目：新 CLI 配旧 guard

审批由项目内经 init / sync 部署的 guard 副本执行（「部署方式」）。全局 CLI 升级后、项目重新 sync 之前，项目内仍是旧副本：它不认识本节的两条命令，会按普通的独立 openlogos 调用放行。guard 自身无法补上这个缺口，由命令承担：

- `openlogos layered enable` / `disable` 在写入前确认本项目的托管资产是当前 CLI 的版本——同步戳（`logos/.openlogos-sync.json`）为 `current`，且本项目 `aiTool` 所含各宿主的全部 hook 运行文件（注册指向的入口，以及入口加载的、实际执行判定的脚本）与随包副本逐字节一致、托管的 hook 注册条目存在。任一不满足即以 `LAYERED_SYNC_REQUIRED` 拒绝，配置文件字节不变，提示在本项目执行 `openlogos sync`（功能规格 §2.113.8A）。
- 这项检查只确认安装状态，不是审批，不构成放行依据：sync 之后命令仍须经本节的宿主审批路径，或由用户在终端执行。
- `openlogos sync` 不是受限命令，AI 可以执行；它只刷新托管资产，不改 `logos/logos.config.json`。

### 不变量

- 在宿主会弹出审批的模式下，分层验收开关的改变必须经用户在宿主界面批准；不能证明会弹出审批即阻断。
- guard 不采信对话中转述的同意，不使用任何本地凭据文件或标记代替宿主审批。
- `openlogos next --auto` 的 standing 授权不覆盖这两条命令。

### [code] 触点（本 delta 只定契约）

- `plugin/bin/guard-check`：受限命令识别新增 `layered-enable`、`layered-disable` 两个类别及各自的 reason。
- `plugin-cursor/hooks/runtime.cjs`：同名判定新增两个类别与 `user_message`。
- `plugin-qoder/hooks/runtime.cjs`、`plugin-workbuddy/hooks/runtime.cjs`、`plugin-zcode/runtime/hook-runtime.js`：在人工验收记录命令的提前拒绝位置加入这两条命令。
- `cli/src/commands/layered.ts`：`enable` / `disable` 写入前的托管资产检查。
- 测试：`core-S09-test-cases.md`（UT-S09-507～UT-S09-517）；存量项目升级夹具见 `core-S13-test-cases.md`（UT-S13-368、ST-S13-73）。

## OpenLogos 运行时状态的事后筛选（guard-runtime-state-exempt）

> 来源变更：guard-runtime-state-exempt（Team 需求 openlogos #10；功能规格 §2.115）。本节补充「版本控制内容保护与事后检查（规范性）」中的事后检查；「受保护判定」表、事前判定与「按文件归属的模块生命周期判定」都不变。

**运行时状态**：项目根相对路径等于 `logos/.runtime` 或以 `logos/.runtime/` 开头（archive-watch 在 Windows 上把协议文件写在 `logos/.runtime/archive-watch/v1/`）。按字面路径判定，不按模式扩展。

**例外**：同时属于保护范围来源（任意层级的 `.gitignore`、git 目录下的 `info/exclude`、`core.excludesFile` 指向的项目内文件）或 git 元数据的路径，不按运行时状态处理，照「执行记录与内容级快照」「快照覆盖范围」第 4、5 条强制纳入并报告。

**事后检查对运行时状态的处理**：

| 环节 | 处理 |
|---|---|
| 新建执行记录时的快照 | 不写入运行时状态的内容级快照条目 |
| 执行记录比对（PostToolUse、补查、Stop、shell 结束） | 比对执行前基线与当前状态时筛去运行时状态，含升级前建立、仍未关闭的执行记录 |
| 待报告项入队 | 不写入待报告项与去重表；持锁保存 `reported.jsonl` 时清除其中已有的运行时状态条目（升级前旧引擎可能写下的），其余条目原样保留 |
| 待报告项送达（SessionStart、Stop、shell 结束） | 送达前筛去，含升级前已在 `pending-reports.jsonl` 中的项；不给 `restore` 建议；同批其他项照常送达 |
| 溢出项（`pending-spill/`）合并与送达 | 同样筛去 |

- 状态文件格式不变，不做迁移；被筛去的项从队列移除时不产生新的报告。
- 事后检查与 Stop 在没有未关闭执行记录、待报告项与溢出项时的快速返回之前，先以文本包含 `logos/.runtime` 预检 `reported.jsonl`；命中时取状态锁清除运行时状态条目后再返回（只清理，不比对、不报告），未命中时照旧直接返回。这次清理最长等待过期锁判定时限加常规等锁时限；存活进程持锁超过这一时限时状态锁合同优先——不在锁外改写去重表，以 0 结束并在 stderr 说明延期，清除延至之后的持锁保存。只读命令的免快照与免补查行为不变。
- 持锁操作的筛除只使用该操作开始时已解析的 git 上下文，不中途重查；取不到 git 上下文时不做筛除——去重条目原样保留，含运行时目录路径的溢出文件整批保留、不并入队列，待之后取得上下文时再判定。
- **候选采集不排除运行时状态**：引擎的候选采集同时服务于按文件归属的模块生命周期判定中的目录枚举，以及 Cursor `beforeShellExecution` 的事前判定；这两处的输入保持完整，结论与引入前相同。
- 同一次命令期间，运行时状态之外的受保护变化照常报告并给出 `restore` 建议。
- 适用宿主：Claude Code（PostToolUse / Stop / SessionStart）与 Cursor（`afterShellExecution`），二者共用事后检查引擎；各项目经 `openlogos sync` 更新托管的引擎副本后生效。qoder / workbuddy / zcode 没有事后检查。
- Edit / Write / MultiEdit / NotebookEdit 对 `logos/.runtime/` 的直接写入照旧按「受保护判定」处理；`logos/.openlogos-runtime/` 的处理不变。

## 门禁字段 require_release_pass 的识别（release-gate-and-shared-coverage）

> 来源变更：release-gate-and-shared-coverage（`spec/environments.md` §16.5）。本节扩展「保护范围变更的宿主原生审批（C14）」中「已配置门禁的环境登记表」的**识别**条款与「guard.exempt 与内置默认」中环境登记表一项的例外，其余条款不变。

- **识别字段扩展为四个**：guard 读取 `logos/environments.yaml` 当前内容，出现 `promote_from`、`require_approval`、`manual_acceptance` 或 `require_release_pass` 字段名，或出现反斜杠字符，即视为已配置门禁。四个字段名都不出现、也无反斜杠字符时不适用该条款。
- **保护不变**：已配置门禁时，该文件是部署门禁策略来源，不适用内置默认豁免或 `guard.exempt`，不以活跃提案放行；Edit / Write / MultiEdit / NotebookEdit 与可确定写入目标的 Bash / PowerShell 写入、删除、移动，按该条款既有规则交给宿主原生审批或阻断。
- **从无门到加门**：登记表原本没有任何门禁字段时，第一次写入 `require_release_pass` 的修改按 `guard.exempt`（含内置默认）判定，行为与引入前一致。
- **适配层**：Claude Code（`plugin/bin/guard-check`）与 Cursor（`plugin-cursor/hooks/runtime.cjs`）的识别同步扩展；qoder / workbuddy / zcode 不实施该条款的差异按「已知覆盖限制」第 5 条保留。

## 分层验收开关的档位参数（layered-lite-tier）

> 来源变更：layered-lite-tier（决策 C01、C02；功能规格 §2.118.10）。本节补充「分层验收开关命令受限（layered-status-enable）」：`openlogos layered enable` 新增 `--lite`、`--proposal-only` 两个参数后，受限类别与判定不变，只有审批提示按档位区分。该节其余内容——受限命令的识别范围、Claude Code 的权限模式处理、qoder / workbuddy / zcode 的提前拒绝、Codex / OpenCode 的限制、存量项目的托管资产检查、不变量——原样适用于带新参数的命令。

### 受限类别不变

- `openlogos layered enable` 的任何参数形态都属于既有类别 `layered-enable`，包括 `--lite` 以及它与 `--format json`、`--help` 的组合；带已删除的 `--proposal-only` 的形态同样属于该类别（CLI 会判为用法错误，guard 不替 CLI 判断用法，layered-two-tier-scope）。不新增类别。
- `openlogos layered disable` 仍为 `layered-disable`；`openlogos layered status` 仍不受限，其输出新增的集合预览与全量回归提醒都是只读内容。
- 独立调用、复合形态、`bash -c` / `eval` 内嵌的判定，以及先于安全白名单与独立调用豁免识别的顺序，都不变。

### 档位的识别

guard 只为选择提示文字读取命令中的档位参数：

- 在已识别为 `layered-enable` 的独立调用中，按空白切分后的参数里是否有**独立的** `--lite` 判断；与参数顺序无关，`--format json` 等其他参数不影响。
- 自 0.16.40（layered-two-tier-scope）起不再识别 `--proposal-only`：命令中出现它时只按有无 `--lite` 选择提示，由 CLI 报告用法错误。
- `--lite=…`、`--liter` 等不是这个参数的写法不算；这类命令仍是 `layered-enable`，按不带档位参数的提示处理，由 CLI 报告用法错误。
- 档位识别不改变放行、询问或阻断的结论，只改变提示文字。

### Claude Code 的审批提示

`permission_mode` 为 `default` 或 `acceptEdits` 时照旧输出 `permissionDecision: "ask"`，`permissionDecisionReason` 按下表（0.16.40 起，layered-two-tier-scope 改写简易档的说明并删除 `--proposal-only` 一行）：

| 命令中的档位参数 | `permissionDecisionReason` |
|---|---|
| 有 `--lite` | 「该命令会开启分层验收的简易档（提案级验收将只执行本提案用例与主链路用例，不评估受影响场景；全量回归须在发布前用 openlogos verify --release 完成）（<命令原文>），需要您确认后执行」 |
| 没有 `--lite` | 既有文字不变：「该命令会开启分层验收（提案级验收将只执行本提案、受影响与主链路用例）（<命令原文>），需要您确认后执行」 |

- `layered-disable` 的提示不变。
- 其他权限模式、字段缺失、未知值与非交互运行照旧 exit 2，阻断提示不变。
- 英文提示（`locale` 为 `en` 的项目）与上表逐条对应：
  - `--lite`：`This command turns on the lite tier of layered verification (proposal-level verification will run only this proposal's cases and the main-path cases, without evaluating affected scenarios; full regression must be done before release with openlogos verify --release) (<command>). It runs only after you confirm.`

### Cursor

`beforeShellExecution` 对带档位参数的命令照旧返回 `{"permission": "ask", ...}`，`user_message` 使用与 Claude Code 同文的按档位说明并含完整命令原文。不支持 `ask` 的模式与复合形态的处理不变。

### qoder / workbuddy / zcode

提前拒绝的识别条件是命令文本中出现 `openlogos layered enable` 或 `openlogos layered disable`，新参数出现在其后，不影响识别：带 `--lite`、`--proposal-only` 的命令同样被拒绝，拒绝提示不变。

### Codex / OpenCode

仍没有命令拦截，约束只来自生成指令（`spec/agents-md.md`「分层验收开关的生成指令：简易档（layered-lite-tier）」）。

### 不变量

- 用户批准时看到的提示与命令将写入的档位一致：提示由命令原文中的档位参数决定，不读取配置中的当前档位。
- 开启简易档与开启完整档同样必须经宿主审批或由用户在终端执行；`openlogos next --auto` 的 standing 授权不覆盖。
- 档位字段 `verify.layered.tier`、`verify.layered.proposal_only` 与 `enabled` 一样，只经受限的 `openlogos layered enable` 写入；AI 不得直接编辑配置文件修改它们（「保护范围来源受保护」不变）。

### [code] 触点（本 delta 只定契约）

- `plugin/bin/guard-check`：`layered-enable` 的 reason 按档位参数选择三种文字之一（中英文）。
- `plugin-cursor/hooks/runtime.cjs`：`user_message` 同样按档位选择。
- `plugin-qoder/hooks/runtime.cjs`、`plugin-workbuddy/hooks/runtime.cjs`、`plugin-zcode/runtime/hook-runtime.js`：识别条件不改，补带新参数的回归用例。
- 随 `openlogos init` / `sync` 部署到项目内的各宿主 guard 副本同步更新；项目须重新 sync 后才使用新提示（「存量项目：新 CLI 配旧 guard」的托管资产检查照常拦住未 sync 的项目）。
- 测试：`core-S09-test-cases.md`「S09 分层验收开关的档位参数测试（layered-lite-tier）」（UT-S09-529～541）。

## 合并目标判定（merged-target-protection，规范性）

> 来源变更：merged-target-protection（openlogos #26；决策 C02、C10）。功能规格 §2.123.8；场景 S09「合并目标漂移的拦截与自愈」。

提案合并之后，合并目标只能经增量合并（`openlogos merge <slug>`）改动。本规则在写入那一刻拦住或报告直接修改主文档的行为。

### 生效条件与目标清单

- 活跃提案（guard 的 `activeChange`）目录中存在 `SPEC_MERGED`，且提案未归档。
- 目标清单只取 `SPEC_MERGED` 的 `merge_baseline.targets[].path`（项目根相对路径）。`SPEC_MERGED` 不可解析、不是 JSON 对象或没有 `merge_baseline.targets` 数组时，本规则不生效（不因此拒绝）。
- 每次判定重读磁盘，不缓存。

### 判定

| 宿主 | 工具 | 行为 |
|---|---|---|
| Claude Code（`plugin/bin/guard-check`） | Edit / Write / MultiEdit / NotebookEdit | 目标路径（按既有路径归一化，含 `..`、符号链接与大小写规则）属于目标清单时拒绝（exit 2） |
| ZCode / Qoder / WorkBuddy（`decideGuard`） | 各宿主映射后的同类写入工具 | 与 Claude Code 相同的结论（共用测试向量） |
| Claude Code | Bash / PowerShell | 不在事前判定；事后检查（`guard-post-check.cjs`）在调用后比较合并目标的当前 sha256 与 `after_sha256`，有新漂移时报告 |
| Cursor | `afterFileEdit` / `afterShellExecution` | 在既有事后报告中提示漂移的合并目标（Cursor 没有 preToolUse，不承诺事前拦截） |

- 写本提案 `deltas/` 下的文件、写非合并目标时不因本规则拒绝。
- 本规则只增加拒绝，不放宽任何既有拒绝；与既有规则按「先拒绝者生效」组合。
- CLI 自身的 `merge` / `archive` 不经工具调用，不受影响。

### 拒绝原因中的 delta 路径

`<delta 路径>` 按 delta 类别表（`cli/src/lib/delta-classify.ts` 的 `DELTA_TO_RESOURCE`，与 merge 计划中目标与 delta 的对应关系同源）反向映射：取资源根为目标路径前缀的最长类别，把该前缀换成 `logos/changes/<slug>/deltas/<类别>`。例：

| 合并目标 | `<delta 路径>` |
|---|---|
| `logos/resources/test/core-S01-test-cases.md` | `logos/changes/<slug>/deltas/test/core-S01-test-cases.md` |
| `logos/resources/prd/2-product-design/1-feature-specs/core-01-feature-specs.md` | `logos/changes/<slug>/deltas/prd/2-product-design/1-feature-specs/core-01-feature-specs.md` |
| `spec/demo.md` | `logos/changes/<slug>/deltas/spec/demo.md` |

不得直接在目标路径前加 `deltas/`（`logos` 不是 delta 类别）。没有类别能映射的目标（理论上不出现在合并记录中）只提示「改本提案 `deltas/` 下对应的 delta」。bash 实现与三个 JS 宿主各自内置同一张表，由共享测试向量保证与 `DELTA_TO_RESOURCE` 一致。

### 拒绝原因与报告文案

- 拒绝原因（zh）：`该文件是本提案已合并的规格目标：<路径>。合并之后请改 <delta 路径>，由增量合并（openlogos merge <slug>）落盘；不要直接修改主文档。`
- 拒绝原因（en）：`This file is a merged spec target of the current proposal: <path>. After merge, edit <delta path> and let the incremental merge (openlogos merge <slug>) write it; do not edit the main document directly.`
- 事后报告（zh）：`合并目标已被直接修改：<路径列表>。请把改动搬进对应的 deltas/ 文件并还原主文档，或在增量合并时用 openlogos merge <slug> --restore-drift 先存补丁再按 delta 写回。`
- 事后报告（en）：`Merged spec targets were edited directly: <paths>. Move the change into the matching deltas/ file and restore the main document, or run openlogos merge <slug> --restore-drift to save a patch and rewrite from the delta.`
- 按项目 `locale` 选择语言（与既有 guard 文案同口径）。

### 一致性与验证

- 由 `core-S09-test-cases.md`「S09 合并目标漂移的拦截与自愈测试」（UT-S09-562～564）断言：Claude Code 与三个 JS 宿主对同一组测试向量结论相同，向量包含根目录目标与 `logos/resources/` 下的资源目标，两种语言的拒绝原因逐字核对 `<delta 路径>`；Bash 写入与 Cursor 的事后报告给出目标与处理办法。

## Antigravity CLI 与 Pi 的工具执行前检查

### 入口与协议

遵循 [Antigravity 项目 Hook 协议](https://antigravity.google/docs/hooks/?tab=cli)、[Pi 扩展事件协议](https://docs.pi.dev/latest/extensions)及 [Pi 项目信任边界](https://docs.pi.dev/latest/security)。版本能力按 D09 以实测为准。旧宿主退出码合同保持不变。

| 项目 | Antigravity CLI | Pi Coding Agent |
|---|---|---|
| 注册 | 在 .agents/hooks.json 合并名称为 openlogos 的对象。SessionStart 为命令处理器数组，PreToolUse 为覆盖全部工具的匹配组，处理器调用 .agents/openlogos/antigravity.cjs | 在 .pi/extensions/openlogos.ts 注册 session_start、before_agent_start、tool_call 和 session_shutdown 事件，各一次 |
| 阶段 | SessionStart 将项目状态经 injectSteps 的 systemMessage 注入 | session_start 建立会话关联，在 before_agent_start 追加上下文，保留现有提示词。重载、恢复、新建及分支会话重新绑定 |
| 输入 | 从标准输入只接收一个 JSON 对象。校验 hookEventName、cwd、工作区和 conversationId，PreToolUse 读取 toolCall.name、toolCall.args、toolCall.id | 从事件及宿主上下文读取 toolName、input、toolCallId、当前工作目录和会话身份。工具参数不能指定项目授信或改写会话身份 |
| 工具 | write_file、edit_file 对应文件目标，run_command 对应命令和实际执行目录，read_file 为已知读取 | write、edit 读取 input.path，bash 读取 input.command，read 为已知读取 |
| 允许 | 输出单一 `{"decision":"allow"}`，退出 0，继续宿主审批 | 不返回阻断，不替用户批准或篡改参数 |
| 拒绝 | 输出单一 `{"decision":"deny","reason":"当前阶段禁止该写入"}`，退出 0，按实际原因替换文案 | 返回 `{block:true,reason:"当前阶段禁止该写入"}`，不能只抛异常或显示通知 |

配置合并保留其他命名 Hook、同组第三方处理器及禁用值，不覆盖无法证明归属的同名键。处理器执行命令的路径必须正确引用并能在含空格的路径下工作。不拼接事件输入执行命令。入口相对位置与实测工作目录不匹配时报告不可用。不得在安装时执行用户定义的处理器或项目扩展。

### 工具归一化和判定顺序

1. 按宿主版本的内置工具表识别输入。Antigravity 文件目标覆盖 path、file_path、TargetFile，命令覆盖 CommandLine 和 command，工作目录按事件 cwd 及工具实际指定的 Cwd 或 cwd 解析。同义字段同时存在必须无歧义且一致。缺值、类型非法、冲突、未知潜在写工具或不支持的批量参数均拒绝。协议样本只验证适配，工具字段须经相应版本实测才可声明支持。
2. 按真实项目根及有效工作目录解析路径。解析最深已存在祖先，处理不存在的叶子文件、绝对路径、跨目录和链接。越出受管项目、根归属不唯一、目标无法确认的潜在写入拒绝。多目标必须全部允许。已知只读工具继续宿主原检查。
3. 复用既有命令分类，逐段考虑目录变化、引号、重定向、嵌套解释器和复合命令，不用命令前缀放行余下部分。优先拒绝人工专属操作、部署门禁规避及保护范围来源的直接修改。两端对 ignore/exempt add 或 remove、layered enable 或 disable 均拒绝 AI 代办，包括简易档。list、layered status 按普通只读路径处理。
4. 依现有模块生命周期、受保护内容、豁免和合并目标规则，每次重读活动提案及阶段。已上线而缺少提案时拒绝受保护写入。初始模块只享受原有例外，不能覆盖人工约束。状态不一致时禁止写入。立案后也不得写其他提案、越过授权阶段或直接改合并目标。
5. 按 S09 处理当前提案。写方案时限规划文件和已有原型例外，批准后才允许增量和相应任务勾选，待合并时停止。合并及切片批准后限当前实现范围。归档后立即恢复无提案判断。只读状态不得触发新的宿主钩子。
6. 手动模式的流程确认按原有机制逐次取得。用户拒绝、取消、无法交互或无法确认权限时，不得执行需要确认的调用。全自动授权不覆盖强制人工操作。禁止代执行 approve、accept 或通过强制晋级参数绕过门禁。

### 运行故障与证据

- Antigravity 入口应对依赖缺失、解析异常和内部超时设置可捕获的拒绝路径。内部截止时间早于宿主超时，标准输出只写协议结果。未启动、宿主超时、非零退出、非法输出可能被宿主忽略。此类项目 Hook 不能声明异常时仍可靠拦截，普通项目模式的无人值守判断恒为 false。
- Pi 在 tool_call 回调内捕获错误并返回阻断。项目扩展未执行时无法代宿主拒绝，须由独立查询发现证据缺失。其他扩展可能改变工具输入，无法保证最终参数一致的运行模式不得标为安全。
- 启动、工具判定、重载、终止和故障按 S11 维护最小化记录。预期的规则拒绝是正常运行证据，技术故障不能计为正常检查。真实客户端验收必须核对事件、理由、工具是否执行与目标内容，响应本身不足以证明拦截生效。
