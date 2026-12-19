
# S01: 初始化 OpenLogos 项目 — 时序图

```mermaid
sequenceDiagram
    participant U as User
    participant C as OpenLogos CLI

    U->>C: Step 1: openlogos init my-project
    C->>C: Step 2: 检查项目是否已初始化
    C->>C: Step 3: 读取项目名、locale 与 aiTool
    C->>C: Step 4: 创建 logos/ 标准目录与 Reference 子目录
    C->>C: Step 5: 检测测试栈与测试命令
    C->>C: Step 6: 写入 logos.config.json 与 logos-project.yaml
    C->>C: Step 7: 查找 AGENTS.md / CLAUDE.md 及大小写变体
    C->>C: Step 8: 发现既有项目专属 Skill 与插件资产
    C->>C: Step 9: 通过 managed block 合并写入 AI 指令文件
    C->>C: Step 10: 为目标 AI 工具生成 OpenLogos 官方插件与命名空间边界
    C-->>U: Step 11: 输出创建清单、verify 预跑配置结果、AI 资产边界与下一步建议
```

> 主时序图与下方「步骤说明」逐步对齐（均为 11 步）；其中 Step 8 / Step 10 承载 AI 工具专属 Skill 发现与 OpenLogos 官方插件命名空间边界。

## 步骤说明
1. **用户**执行 `openlogos init`。
2. **CLI** 校验当前目录是否已初始化。
3. **CLI** 解析项目名、语言与 AI 工具配置。
4. **CLI** 创建标准目录结构；其中 `logos/resources/reference/` 下必须同时创建 `requirement/`、`todolist/`、`code/`、`image/`、`temp/`、`note/` 子目录，并写入 `.gitkeep`。
5. **CLI** 检测常见测试栈与测试脚本。若可推断测试命令，准备写入 `verify.pre_run_command`；若无法推断，准备输出 TODO。
6. **CLI** 写入配置和项目索引。不得覆盖用户显式传入或后续已有的 verify 预跑配置。
7. **CLI** 写入 AI 指令文件前，按大小写不敏感方式查找当前目录已有 `AGENTS.md` / `CLAUDE.md` 及常见大小写变体，优先复用既有真实路径。
8. **CLI** 扫描目标宿主相关的既有项目专属 Skill 和插件资产，例如 `.agents/skills/*`、`.agents/plugins/*`、`.claude/skills/*`、项目独立 Claude 插件；未知归属的 skill 默认视为项目资产。
9. **CLI** 通过 `OPENLOGOS:BEGIN` / `OPENLOGOS:END` managed block 合并写入 OpenLogos 指令：已有完整 marker 时只替换托管片段；无 marker 且包含用户内容时保留原文并追加托管片段；历史纯 OpenLogos 旧模板可迁移为带 marker 文件；marker 不完整时 fail loud，不猜测边界覆盖。
10. **CLI** 为目标 AI 工具生成 OpenLogos 官方插件资产：Codex 使用 repo marketplace / `openlogos` 插件命名空间承载方法论技能；Claude Code 使用 OpenLogos 官方插件承载方法论技能，同时保留 `.claude/skills/` 或项目独立插件中的项目专属技能。
11. **CLI** 输出下一步建议，并说明 verify 预跑配置是否已补齐；当发现项目专属 Skill 时，输出其保留位置和不属于 OpenLogos 官方命名空间的提示。

## 异常用例
### EX-2.1: 项目已初始化
- **触发条件**：`logos/logos.config.json` 已存在。
- **期望响应**：输出错误并退出。
- **副作用**：不覆盖现有文件。

### EX-2.2: logos/ 目录已存在（应改用 adopt）
- **触发条件**：`logos/logos.config.json` 已存在。
- **期望响应**：输出错误并退出；若检测到是已有项目（存在 `package.json` 等项目清单文件），额外提示用户改用 `openlogos adopt`。
- **副作用**：不覆盖现有文件。

### EX-5.1: 无法推断测试命令
- **触发条件**：当前目录没有可识别的测试脚本或测试框架配置。
- **期望响应**：`init` 仍然成功，但输出 TODO，提示用户补充 `verify.pre_run_command` 或 `verify.regression_command`。
- **副作用**：不写入伪造测试命令。

### EX-8.1: AI 指令文件 marker 不完整
- **触发条件**：已有 `AGENTS.md` / `CLAUDE.md` 中只存在 `OPENLOGOS:BEGIN` 或只存在 `OPENLOGOS:END`。
- **期望响应**：输出明确错误，提示用户修复或备份指令文件后重试。
- **副作用**：不得写入或覆盖该文件。

### EX-10.1: Codex 项目专属 Skill 与 OpenLogos 插件命名空间冲突
- **触发条件**：初始化前存在 `.agents/skills/release-guard/SKILL.md`，且目标工具包含 Codex。
- **期望响应**：初始化成功；OpenLogos 方法论技能部署到 `openlogos` 插件命名空间；`release-guard` 保持项目专属归属，不生成 `openlogos:release-guard`；输出项目技能命名空间提示。
- **副作用**：不得复制、删除或改写项目专属 Skill。

### EX-10.2: Claude Code 项目 Skill 被误放入 OpenLogos 插件目录
- **触发条件**：初始化前检测到用户准备把项目专属 skill 放进 OpenLogos Claude 插件目录，或历史目录中存在非 OpenLogos 官方 skill。
- **期望响应**：CLI 保守跳过该 skill 的 OpenLogos 托管刷新，并提示应迁移到 `.claude/skills/<skill>/SKILL.md` 或项目独立 Claude 插件。
- **副作用**：不得把该 skill 暴露为 `/openlogos:*`。

## S01 ZCode 初始化与 Adapter Registry 扩展时序

### 场景目标

用户通过 `openlogos init --ai-tool zcode` 或 `--ai-tool all` 初始化项目时，由统一 Registry 解析宿主并原子部署完整 ZCode 插件、根指令和 Hook runtime，同时保护既有用户资产。

### 参与者

- **用户**：选择 ZCode 或 all 并接收逐资产结果。
- **OpenLogos CLI**：编排初始化、配置写入和部署事务。
- **Adapter Registry**：解析工具、展开 all 并返回 ZCode Adapter。
- **ZCode Adapter**：规划插件、指令和 Hook 资产。
- **Managed Asset Transaction**：预检冲突、暂存、原子提交或回滚。

### 前置条件

- 当前目录尚未存在 `logos/logos.config.json`。
- ZCode 模板、共享 Hook runtime 与所有方法论 Skills/Commands 已随 CLI 包可读。
- 不存在无法恢复的 baseline seed commit journal。

### 成功后置条件

- 配置持久化规范工具值 `zcode`，或 `all` 展开结果包含 ZCode。
- 根 `AGENTS.md` OpenLogos 托管片段和完整 ZCode 插件资产落盘，用户内容保持不变。
- 所有目标通过读回校验，CLI 输出可审计的 created/updated/unchanged/preserved 清单。

### 时序图

```mermaid
sequenceDiagram
    actor U as 用户
    participant C as OpenLogos CLI
    participant R as Adapter Registry
    participant Z as ZCode Adapter
    participant T as Managed Asset Transaction

    U->>C: Step 1: init --ai-tool zcode|all
    C->>C: Step 2: 校验未初始化并读取 locale/项目名
    C->>R: Step 3: parse + expand(aiTool)
    R-->>C: Step 4: 稳定 Adapter 列表（含 zcode）
    C->>C: Step 5: 生成配置、项目索引和通用目录
    C->>Z: Step 6: planAssets(initial context)
    Z-->>T: Step 7: 指令、manifest、Skills、Commands、Agents、Hooks 计划
    T->>T: Step 8: 校验 owner/marker/模板完整性并暂存
    alt 全部目标合法
        T->>T: Step 9: 原子提交并读回校验
        T-->>C: Step 10: 逐资产 DeployResult
        C-->>U: Step 11: 成功清单与“新 session 生效”提示
    else 任一目标冲突或模板缺失
        T->>T: Step 9E: 回滚已暂存/已替换目标
        T-->>C: Step 10E: blocked + 冲突路径
        C-->>U: Step 11E: 非零退出，不宣称初始化完成
    end
```

### 步骤说明

1. 用户选择单独 ZCode 或 all。
2. CLI 在任何写入前完成既有初始化前置校验。
3. CLI 把原始配置交给 Registry，不手写宿主枚举。
4. Registry 返回稳定去重的 Adapter；all 包含所有可部署宿主但不包含 other。
5. CLI 准备通用 OpenLogos 配置，其中只持久化规范工具 ID。
6. ZCode Adapter 按 initial lifecycle 生成资产计划。
7. 计划包含 `.zcode-plugin/plugin.json`、Skills、Commands、Agents、`hooks/hooks.json`、共享 runtime 和根 `AGENTS.md` 托管片段。
8. 事务层先校验全部目标的所有权、marker 完整性、内容与随包模板。
9. 所有校验通过后才按稳定顺序原子写入，并从磁盘读回哈希和权限。
10. CLI 汇总真实结果；all 中其它 Adapter 复用同一事务合同。
11. 用户获得明确路径、保留项和新 ZCode session 才加载 Hook 的提示。

### 异常与边界

#### EX-ZC-1：ZCode 模板未随包

- **触发条件**：`.zcode-plugin/plugin.json`、Hooks 或共享 runtime 任一缺失。
- **期望响应**：在写用户项目文件前失败，指出缺失的包内相对路径。
- **副作用**：不留下半初始化目录或伪造的 ZCode 成功行。

#### EX-ZC-2：同名插件不属于 OpenLogos

- **触发条件**：目标插件目录已有不同 manifest identity 或未知 owner。
- **期望响应**：标记 `blocked`，建议用户改名或备份；不得合并未知插件内容。
- **副作用**：既有插件逐字节不变。

#### EX-ZC-3：根指令 marker 残缺

- **触发条件**：根 `AGENTS.md` 只有一个 OpenLogos marker。
- **期望响应**：在事务预检阶段 fail loud。
- **副作用**：配置、插件和根指令均不提交。

### 追溯

- 需求：S01 ZCode 初始化验收、公共能力要求、ZCode 资产与协议要求。
- 架构：二十八、AI Tool Adapter Registry 与 ZCode 薄适配架构。
- 测试：UT-S01-100～UT-S01-107、ST-S01-15～ST-S01-17。

## S01 Qoder 初始化与原生插件原子部署时序

### 场景目标

用户以 `--ai-tool qoder` 或 `all` 初始化时，由 Registry 解析 Qoder，并在保护用户资产的前提下原子部署根指令、原生插件、Skills、Commands、Agents 与 Hooks。

### 参与者

- **用户**：选择宿主并接收逐资产结果。
- **OpenLogos CLI**：编排初始化和总事务。
- **Adapter Registry**：解析/展开宿主集合。
- **Qoder Adapter**：规划 Qoder 资产与 owner。
- **Managed Asset Transaction**：预检、暂存、提交/回滚与读回。

### 前置条件

- 项目尚未初始化，seed journal 已恢复或不存在。
- Qoder 模板与共享 runtime 均存在于当前 CLI 安装包。

### 成功后置条件

- 配置持久化 `qoder`，或 `all` 结果包含 Qoder。
- 根 AGENTS 托管片段与完整 Qoder 插件落盘，用户资产不变。
- 逐资产结果与磁盘读回一致。

### 时序图

```mermaid
sequenceDiagram
    actor U as 用户
    participant C as OpenLogos CLI
    participant R as Adapter Registry
    participant Q as Qoder Adapter
    participant T as Managed Asset Transaction
    U->>C: Step 1: init --ai-tool qoder|all
    C->>R: Step 2: parse + expand
    R-->>C: Step 3: 稳定 Adapter 列表（含 qoder）
    C->>Q: Step 4: planAssets(initial)
    Q-->>T: Step 5: AGENTS、manifest、Skills、Commands、Agents、Hooks
    T->>T: Step 6: 校验 owner/marker/模板并暂存
    alt 全部合法
        T->>T: Step 7: 原子提交并读回
        T-->>C: Step 8: DeployResult
        C-->>U: Step 9: 成功清单与新 session 提示
    else 冲突或模板缺失
        T->>T: Step 7E: 回滚
        T-->>C: Step 8E: blocked + 精确路径
        C-->>U: Step 9E: 非零退出
    end
```

### 步骤说明

1. CLI 在写入前完成未初始化、locale、项目名与 seed journal 校验。
2. 原始宿主选择交给 Registry，`all` 按稳定顺序展开且排除 `other`。
3. Registry 返回规范 id，CLI 不维护 Qoder 名称分支。
4. Qoder Adapter 按 initial lifecycle 生成完整资产计划。
5. 计划至少包含 `.qoder-plugin/plugin.json`、约定组件目录、`hooks/hooks.json`、runtime 与 AGENTS managed block。
6. 事务层校验 manifest/hooks/frontmatter、owner、marker 和所有目标可写性。
7. 全部预检通过后按稳定顺序提交，任何失败恢复备份。
8. 结果按 created/updated/unchanged/preserved/blocked 汇总。
9. 成功提示新 Qoder CLI session 才装载插件/Hook 快照。

### 异常与边界

#### EX-QD-S01-1：随包模板缺失
- **触发条件**：manifest、声明组件或 runtime 任一未进入 tarball。
- **期望响应**：首个项目写入前失败并点名包内路径。
- **副作用**：无半初始化目录或伪造成功行。

#### EX-QD-S01-2：插件 owner 冲突
- **触发条件**：目标已有不同 identity 或未知 owner。
- **期望响应**：blocked，禁止覆盖/吸收未知插件。
- **副作用**：用户插件字节不变。

#### EX-QD-S01-3：AGENTS marker 残缺
- **触发条件**：只有 BEGIN 或 END。
- **期望响应**：总事务预检失败并给出修复位置。
- **副作用**：配置、logos 与插件均不提交。

### 追溯

- 需求：S01 Qoder 初始化验收。
- 架构：29.2 Qoder 资产模型、29.6 资产事务与提交顺序。
- 测试：UT-S01-108～UT-S01-115、ST-S01-18～ST-S01-20。

## S01 WorkBuddy 原生插件原子初始化时序

### 场景目标

通过 `init --ai-tool workbuddy|all` 部署完整 WorkBuddy 原生插件，同时保护用户 settings、插件、项目资产和原生记忆。

### 前置与后置条件

- 前置：项目未初始化；选择值可由 Registry 解析；随包模板完整。
- 成功后置：配置持久化规范 id，托管指令和插件全部读回成功，用户资产与记忆不变。
- 失败后置：不留下半初始化目录或部分插件，不打印总成功。

### 主时序

```mermaid
sequenceDiagram
    actor U as 用户
    participant C as OpenLogos CLI
    participant R as Adapter Registry
    participant W as WorkBuddy Adapter
    participant T as Managed Asset Transaction
    U->>C: init --ai-tool workbuddy|all
    C->>R: parse + expand
    R-->>C: 稳定列表（含 workbuddy）
    C->>W: planAssets(initial)
    W-->>T: 指令、manifest、Skills、Commands、Agents、Hooks
    T->>T: 校验 owner/marker/模板/制品并暂存
    alt 全部合法
        T->>T: 原子提交并读回
        T-->>C: DeployResult
        C-->>U: 逐资产结果、记忆未触碰、新 session 提示
    else 冲突或缺失
        T->>T: 回滚
        T-->>C: blocked + 精确路径
        C-->>U: 非零退出
    end
```

### 步骤与不变量

1. Registry 负责 `workbuddy` 和 `all`，CLI 不维护 WorkBuddy 分支。
2. Adapter 规划 `.workbuddy-plugin/plugin.json`、约定组件、`hooks/hooks.json` 与 runtime；命令使用 `${CODEBUDDY_PLUGIN_ROOT}`。
3. 事务层在首个写入前验证模板、manifest、Hook、marker、owner 和所有目标可写性。
4. WorkBuddy settings、其它插件、项目未知文件和原生记忆只做边界证明，不进入写计划。
5. 全部资产提交并读回后才写配置和打印成功；重复初始化规划必须幂等。

### 异常

- `EX-WB-S01-1`：`0.13.28` tarball 缺任一声明资产时，首个项目写入前失败。
- `EX-WB-S01-2`：目标属于不同插件 identity 时 blocked，用户插件字节不变。
- `EX-WB-S01-3`：托管 marker 残缺或 Hook 配置非法时总事务不提交。

### 追溯

- 需求：S01 WorkBuddy 初始化验收。
- 架构：30.2 资产模型、30.4 生命周期与事务顺序。
- 测试：UT-S01-116～UT-S01-123、ST-S01-21～ST-S01-23。

## TRAE non-deployable 初始化负向时序

### 目标

S01 在 Registry 选择阶段即排除 TRAE：`all` 只选择既有七个 deployable Adapter；显式 `trae` 在任何资产规划、暂存或写入之前 fail loud。客户端已安装、已登录或存在 `.trae/**` 不改变该结论。

### `all` 初始化时序

```mermaid
sequenceDiagram
    actor U as 用户
    participant C as InitCommand
    participant R as AiToolAdapterRegistry
    participant P as ManagedAssetTransaction
    U->>C: init --ai-tool all
    C->>R: resolve(all)
    R-->>C: 现有七个 deployable Adapter（无 trae）
    C->>P: plan/commit 七宿主资产
    P-->>C: committed / unchanged
    C-->>U: 成功；未创建 TRAE 托管资产
```

### 显式 `trae` 失败时序

```mermaid
sequenceDiagram
    actor U as 用户
    participant C as InitCommand
    participant R as AiToolAdapterRegistry
    participant F as 文件系统
    U->>C: init --ai-tool trae
    C->>R: resolve(trae)
    R-->>C: UnsupportedAiTool（支持列表不含 TRAE）
    C-->>U: fail loud + 原始输入 + 无写入
    Note over C,F: 不调用资产规划器；配置与既有 .trae/** SHA-256 不变
```

### 不变量

- 不把 `trae` 映射为 `other`，不创建 placeholder Adapter/capability。
- 帮助、交互列表和结构化支持值全部由 Registry 派生，保持七宿主稳定顺序。
- TRAE Rules、Skills、Agents、Hooks、MCP、settings、账号和记忆均为用户/宿主资产，初始化不扫描或修改。

## TRAE 候选 tarball 安装态初始化负向时序

### 目标与前置条件

在一次性 `local-isolated` 环境中，从 `OPENLOGOS_TRAE_LOCAL_TARBALL` 安装并解析真实 OpenLogos `0.13.29` CLI，复用 S01 的 Registry/初始化链证明：显式 `trae` 首写前失败，`all` 仍只部署既有七宿主，且合成 TRAE 用户资产保持不变。该入口不启动真实 TRAE 客户端。

前置条件包括：候选 tarball 包名、版本和 SHA-256 已校验；CLI realpath 位于隔离 prefix；HOME/workspace 均位于一次性根目录；fixture 仅含合成 `.trae/**` 和不透明边界数据。

### 显式 TRAE 首写前拒绝

```mermaid
sequenceDiagram
    actor X as LocalNegativeRunner
    participant C as InstalledInitCommand
    participant R as AiToolAdapterRegistry
    participant A as WriteAudit
    participant F as IsolatedWorkspace
    X->>A: 记录配置、workspace、TRAE fixture 清单与 SHA-256
    X->>C: init --ai-tool trae
    C->>R: resolve(trae)
    R-->>C: UnsupportedAiTool + 七宿主支持列表
    C-->>X: 非零退出；无资产计划
    X->>A: 校验没有首次写入事件
    A->>F: 比较前后清单与 SHA-256
    F-->>X: 全部不变
```

runner 必须同时断言：错误保留原始输入；不映射为 `other`；配置文件、`logos/` 和 `.trae/**` 均未新增或变化；stderr 不宣称 TRAE 可部署或 hard guard PASS。

### `all` 七宿主安装态回归

```mermaid
sequenceDiagram
    actor X as LocalNegativeRunner
    participant C as InstalledInitCommand
    participant R as AiToolAdapterRegistry
    participant P as ManagedAssetTransaction
    participant F as IsolatedWorkspace
    X->>C: init --ai-tool all
    C->>R: resolve(all)
    R-->>C: Claude Code / OpenCode / Codex / Cursor / ZCode / Qoder / WorkBuddy
    C->>P: 原子提交七宿主资产
    P-->>C: committed 或 unchanged
    C-->>X: 成功及逐宿主结果
    X->>F: 检查目标树与预置 TRAE fixture
    F-->>X: 无 TRAE 托管资产；用户边界哈希不变
```

### 异常与证据

- tarball 版本不是 `0.13.29`、入口 realpath 逃逸、发现 workspace link/源码入口或 fixture 指向真实 HOME 时，runner 在调用 init 前失败。
- 显式 TRAE 返回零退出、产生任何写入或支持列表含 TRAE 时，UT/ST 与对应 smoke 均失败。
- `all` 的集合、顺序或资产计划与既有七宿主 golden 不一致，或出现任何 `.trae/**` 新增/变化时失败。
- reporter 记录 tarball SHA-256、CLI realpath 类别、退出码、写入审计摘要和前后哈希；不得记录凭据、真实用户路径内容或记忆正文。

### 追溯

- 单元测试：UT-S01-128。
- 场景测试：ST-S01-26。
- Smoke：SMOKE-core-124、SMOKE-core-125、SMOKE-core-126。

## S01 Cursor 三件套原子初始化时序

### 场景目标

通过 `init --ai-tool cursor|all` 部署 Cursor 原生 Agent Skills（含 commands 形式）、change-reviewer subagent、`.cursor/hooks.json` 托管 hook 条目与 guard 事后检查引擎副本，同时保护用户自有 rules、skills、hooks 条目与项目资产。

### 前置与后置条件

- 前置：项目未初始化；选择值可由 Registry 解析；随包 cursor-plugin-template 与 `plugin/bin/guard-post-check.cjs` 完整。
- 成功后置：配置持久化规范 id，托管指令、Skills、subagent、hooks 托管条目（`sessionStart` / `beforeShellExecution` / `afterShellExecution` / `afterFileEdit` 四个事件）与 `.cursor/hooks/openlogos-guard-post.cjs` 全部读回成功，用户资产不变。
- 失败后置：不留下半初始化目录、部分 Skills、残缺 hooks 条目或孤立的引擎副本，不打印总成功。

### 主时序

```mermaid
sequenceDiagram
    actor U as 用户
    participant C as OpenLogos CLI
    participant R as Adapter Registry
    participant A as Cursor Adapter
    participant T as Managed Asset Transaction
    participant H as hooks.json 合并写入器
    U->>C: init --ai-tool cursor|all
    C->>R: parse + expand
    R-->>C: 稳定列表（含 cursor，capability preToolUse=false）
    C->>A: planAssets(initial)
    A-->>T: 指令、Skills、commands 形式 Skills、subagent、openlogos-runtime.cjs、openlogos-guard-post.cjs
    A-->>H: CURSOR_HOOK_EVENTS 派生的托管条目（sessionStart / beforeShellExecution / afterShellExecution / afterFileEdit）
    T->>T: 校验模板 / frontmatter / owner 并暂存
    alt 全部合法
        T->>T: 原子提交并读回
        H->>H: 解析既有 hooks.json，仅合并托管条目，读回校验用户条目不变
        T-->>C: DeployResult（hookEvents 含 afterShellExecution）
        C-->>U: 逐资产结果、guard 能力声明提示、新 session 提示
    else 冲突或缺失
        T->>T: 回滚（hooks.json 零写入、引擎副本不落盘）
        T-->>C: blocked + 精确路径
        C-->>U: 非零退出
    end
```

### 步骤与不变量

1. Registry 负责 `cursor` 能力声明与 `all` 展开，CLI 不维护 cursor 专属分支；生命周期入口只消费 capability。
2. Adapter 规划 `.cursor/skills/<name>/SKILL.md`（frontmatter `name` 与目录一致，commands 形式携带 `disable-model-invocation: true`）、change-reviewer subagent、`.cursor/hooks/openlogos-runtime.cjs`、`.cursor/hooks/openlogos-guard-post.cjs`（与 `plugin/bin/guard-post-check.cjs` 同一份随包字节）与 hooks 托管条目。托管条目的事件集合**只**由 `cli/src/lib/cursor-adapter.ts` 的 `CURSOR_HOOK_EVENTS` 派生，模板 `plugin-cursor/hooks/hooks.json` 与之同步；新增的 `afterShellExecution` 条目为 `{ "type": "command", "command": "node .cursor/hooks/openlogos-runtime.cjs shell-after" }`。只改模板而不改 `CURSOR_HOOK_EVENTS` 不会部署该事件。
3. 事务层在首个写入前验证模板、SKILL.md frontmatter、owner 和所有目标可写性；hooks.json 不可解析即 fail loud、零写入。
4. 用户自有 `.cursor/rules/`、`.cursor/skills/` 非托管目录、hooks 非托管条目（含用户自己注册的 `afterShellExecution` 条目）和项目未知文件只做边界证明，不进入写计划。
5. 全部资产提交并读回后才写配置和打印成功；重复初始化规划必须幂等。
6. 成功输出含固定的 guard 能力声明提示行，按 C11 分层表述：保护对象与 Claude Code 一致；shell 写入为 `beforeShellExecution` 事前轻判 + `afterShellExecution` 事后检查；文件编辑（IDE 与 cursor-agent CLI）均为 `afterFileEdit` 事后报告，不承诺事前阻断。提示行与 `cursor-adapter.ts` 写入的托管指令文案都不得再出现「Cursor IDE 经同一 hooks.json 获得完整 preToolUse 硬拦」一类说法。

### 异常

- `EX-CU-S01-1`：tarball 缺任一声明资产（含 `guard-post-check.cjs`）时，首个项目写入前失败。
- `EX-CU-S01-2`：`.cursor/hooks.json` 不可解析或托管条目将覆盖用户条目时 blocked，文件字节不变。
- `EX-CU-S01-3`：SKILL.md frontmatter 非法（缺 name/description 或 name 与目录不一致）时总事务不提交。

### 追溯

- 需求：S01 Cursor 初始化验收（P02 Cursor 增补）；guard-versioned-content-scope 验收 9「多端一致（按 C11 分层）」。
- 架构：46.2 资产模型、46.3 hooks.json 合并写入、46.5 生命周期与事务顺序。
- 测试：UT-S01-129～UT-S01-136、ST-S01-27～ST-S01-29；UT-S01-146、ST-S01-33。

## S01 Claude hook 项目根形态注册与幂等迁移时序

### 场景目标

`openlogos init`/`adopt` 为 Claude Code 写入的 PreToolUse 与 SessionStart hook 以 `$CLAUDE_PROJECT_DIR` 项目根形态注册，任意会话 cwd 下可被 Claude Code 正确解析；重复执行幂等，旧相对路径条目升级迁移。

### 参与者

- **用户**：运行 `openlogos init` / `openlogos adopt`。
- **OpenLogos CLI（init/adopt）**：部署 guard bin 与合并 settings.json。
- **`.claude/settings.json`**：hook 注册载体（用户自有条目必须字节保真）。

### 前置条件

项目选择 Claude Code 适配（ai-tool 含 claude-code）。

### 成功后置条件

`settings.json` 的 PreToolUse command 为 `"$CLAUDE_PROJECT_DIR"/.claude/openlogos/bin/guard-check`，SessionStart command 为含 `$CLAUDE_PROJECT_DIR` 的等价形态；无重复条目、无旧相对路径残留；用户自有 hooks 字节不变。

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户
    participant C as OpenLogos CLI
    participant S as .claude/settings.json
    U->>C: Step 1: openlogos init / adopt
    C->>C: Step 2: 拷贝 guard-check → .claude/openlogos/bin/
    C->>S: Step 3: 读取既有 hooks（缺失则创建骨架）
    C->>C: Step 4: 幂等判据——新旧两种 command 写法都命中视为已注册
    C->>S: Step 5: 旧相对路径条目→就地升级新形态；皆无→追加；已是新形态→不动
    C-->>U: Step 6: 注册完成，任意 cwd 会话 hook 可解析
```

### 步骤说明

1. **用户** 运行 init 或 adopt（两者共用同一部署函数族）。
2. **CLI** 落盘 guard-check bin（既有行为不变）。
3. **CLI** 读取 settings.json；SessionStart 合并先行创建骨架的既有顺序保持。
4. **CLI** 以「新形态 `"$CLAUDE_PROJECT_DIR"/...` 或旧相对形态」双写法匹配判定已注册，杜绝升级后重复注册或漏迁移。
5. **CLI** 按匹配结果迁移/追加/跳过；PreToolUse 与 SessionStart 同规则。
6. 非项目根 cwd 的会话由 Claude Code 用 `$CLAUDE_PROJECT_DIR` 解析到脚本（消除 `No such file or directory`）。

### 异常与边界

#### EX-50.1：settings.json 含用户自有 hooks
- **触发条件**：用户已注册自己的 PreToolUse/SessionStart 条目。
- **期望响应**：只迁移/追加 OpenLogos 自有条目，用户条目字节不变（既有合并保真语义）。
- **副作用**：无。

#### EX-50.2：重复 init / adopt
- **触发条件**：对已注册新形态的项目重复执行。
- **期望响应**：零重复条目、settings.json 语义不变。
- **副作用**：无。

#### EX-50.3：新旧条目同时在场（历史异常态）
- **触发条件**：settings.json 同时含旧相对与新形态条目。
- **期望响应**：去重收敛为唯一新形态条目。
- **副作用**：无。

### 追溯

- 需求：Claude guard hook 项目根定位与 sync 补齐需求「hook 注册形态要求」。
- 测试：UT-S01-137～138、ST-S01-30。

## S01 技术栈建议忽略与 .gitignore 托管区块时序

### 场景目标

`openlogos init` 在写入配置前探测项目技术栈，只列出**尚未被 git 忽略**的建议条目，经用户确认后写入 `logos.config.json` 的 `guard.unversioned` 并渲染进 `.gitignore` 托管区块；用户拒绝则不写任何建议条目。OpenLogos 自身的运行时目录 `logos/.openlogos-runtime/` 不询问，直接写入托管区块并在输出中告知（决策 C04）。

### 参与者

- **用户**：在终端回答建议忽略问题。
- **OpenLogos CLI（init）**：探测技术栈、计算建议条目、写配置、渲染托管区块。
- **git**：以 `git check-ignore` 判定条目是否已被忽略（含各级 `.gitignore`、`.git/info/exclude`、`core.excludesFile`）。
- **`.gitignore`**：用户文件；CLI 只改写托管区块内部。

### 前置条件

- 未触发 EX-2.1 / EX-2.2（项目未初始化）。
- 已确定 locale 与 aiTool（S01 主时序 Step 3）。

### 成功后置条件

- 接受：`logos.config.json` 含 `guard.unversioned`（按建议顺序，即被接受的全部条目）；`.gitignore` 托管区块依次含 `logos/.openlogos-runtime/` 与这些条目。
- 拒绝或无建议：`logos.config.json` 不写 `guard.unversioned` 字段；托管区块只含 `logos/.openlogos-runtime/`。
- 任何情况下，托管区块外的 `.gitignore` 内容逐字节不变。

### 时序图

```mermaid
sequenceDiagram
    actor U as 用户
    participant C as OpenLogos CLI (init)
    participant G as git
    participant F as .gitignore
    C->>C: Step 5a: 探测技术栈（package.json → Node；pyproject.toml / requirements.txt → Python；Cargo.toml → Rust）
    C->>C: Step 5b: 合并各栈候选条目（按 Node → Python → Rust 顺序去重）
    C->>F: Step 5c: 预检托管区块标记（多个起始标记 / 有起无止 → EX-GV-S01-1）
    alt 项目根在 git 工作树内
        C->>G: Step 5d: git check-ignore -q --no-index -- <探测路径>（逐条）
        G-->>C: 已忽略 / 未忽略
    else 非 git 仓库
        C->>F: Step 5d': 按根 .gitignore 文本逐行比对
    end
    C->>C: Step 5e: 过滤已忽略条目，得到建议清单
    alt 建议清单非空且处于交互终端
        C->>U: Step 5f: 列出建议条目，询问是否写入
        U-->>C: 接受 / 拒绝
    else 建议清单非空且为非交互环境
        C->>C: Step 5f': 不写建议条目，记录提示命令 openlogos ignore add <条目...>
    end
    C->>C: Step 6: 写入 logos.config.json（接受时含 guard.unversioned）
    C->>F: Step 6a: 渲染托管区块（logos/.openlogos-runtime/ + guard.unversioned）
    C-->>U: Step 11: 输出已写入的托管区块条目、运行时目录告知、（非交互时）提示命令
```

### 步骤说明

1. **Step 5a 技术栈探测**：与 `readConfigName` 同源的项目清单探测，只看项目根：`package.json` → Node；`pyproject.toml` 或 `requirements.txt` → Python；`Cargo.toml` → Rust。可同时命中多个栈；一个都未命中时不提问（新建空目录即属此类）。
2. **Step 5b 候选条目**：Node → `node_modules/`、`dist/`、`build/`、`coverage/`；Python → `__pycache__/`、`.venv/`、`*.pyc`；Rust → `target/`。多栈按 Node → Python → Rust 顺序合并并去重。
3. **Step 5c 区块预检**：在首个项目写入之前检查根 `.gitignore` 的托管区块标记（`# >>> openlogos managed >>>` / `# <<< openlogos managed <<<`）。区块损坏即 EX-GV-S01-1，与指令文件 marker 不完整（EX-8.1）同为首写前失败。
4. **Step 5d 已忽略判定（git 仓库）**：每个候选条目取一个探测路径：目录条目用条目本身（如 `node_modules/`），通配条目用代表性样例路径（`*.pyc` → `openlogos-probe.pyc`）。执行 `git check-ignore -q --no-index -- <探测路径>`：退出码 0 表示已被任一忽略来源命中，该条目不再建议；退出码 1 表示未被忽略，保留为建议；其他退出码视为无法判定，按「未被忽略」保留并继续（宁可多问，不漏问）。`--no-index` 保证判定只看忽略规则，不受该路径是否已被跟踪影响。
5. **Step 5d' 已忽略判定（非 git 仓库）**：git 不可用或项目根不在 git 工作树内时，读取根 `.gitignore` 文本，去掉首尾空白后逐行比对；目录条目与去掉末尾 `/` 的同名行视为等价（`node_modules` 与 `node_modules/` 互认）。注释行、`!` 取反行不参与比对。此路径只是近似判定，输出会附一行提示「当前目录不在 git 仓库中，guard 新判据不生效」。
6. **Step 5e 过滤**：建议清单 = 候选条目 − 已忽略条目，保持顺序。清单为空时跳过提问。
7. **Step 5f 交互确认**：交互终端下输出建议条目（每行一个）并询问一次，接受或拒绝针对整份清单；直接回车视为接受。想只忽略其中一部分的用户选择拒绝，之后用 `openlogos ignore add <条目>` 逐个添加。用 `--locale`、`--ai-tool`、项目名参数跳过的只是对应问题，**不**跳过本问题。
8. **Step 5f' 非交互默认**：标准输入不是 TTY（包括 AI 在 Bash 中执行 `openlogos init --locale zh`）时，不写任何建议条目，也不写 `guard.unversioned`；init 照常成功，在 Step 11 输出建议清单与一条可直接复制的命令 `openlogos ignore add <条目...>`（条目按建议顺序，含通配的条目加引号）。由 AI 代为执行该命令时，适用保护范围变更的人类确认（C14）：Claude Code 在 `default` / `acceptEdits` 权限模式下由宿主对这次实际调用弹出原生审批，用户批准才执行；其他权限模式下 guard 阻断该命令，由用户在终端用 `! <命令>` 自行执行。
9. **Step 6 写配置**：接受时把建议清单原样写入 `guard.unversioned`；拒绝、无建议或非交互时不写该字段。`guard.exempt` 不写（缺省即使用内置默认）。
10. **Step 6a 渲染托管区块**：区块固定内容为说明注释行 + `logos/.openlogos-runtime/`，其后按配置顺序写 `guard.unversioned` 条目。根 `.gitignore` 不存在时新建只含区块的文件；存在且无区块时在文件末尾追加（前面补一个空行）；行尾风格沿用文件现有风格。运行时目录条目不经询问写入，因为它只承载 guard 执行记录、待报告项等 guard 自有状态，从不需要入库。`logos/.openlogos-guard` 是否入库保持项目现状，不进入托管区块。
11. **Step 11 输出**：列出写入托管区块的条目，并单独一行告知「已在 .gitignore 托管区块写入 OpenLogos 运行时目录 logos/.openlogos-runtime/」；拒绝时说明「未写入建议条目，可稍后用 openlogos ignore add 添加」；非交互时输出 Step 5f' 的提示命令。

### 异常与边界

#### EX-GV-S01-1：.gitignore 托管区块损坏
- **触发条件**：根 `.gitignore` 含多个起始标记，或只有起始标记没有结束标记。
- **期望响应**：init 失败（exit 1），提示用户手工修复或删除损坏的标记后重试，并点名 `.gitignore` 路径。
- **副作用**：首个项目写入之前失败，不创建 `logos/`、不写配置、不改 `.gitignore`。

#### EX-GV-S01-2：建议目录下已有被跟踪的文件
- **触发条件**：git 仓库中某建议条目未被忽略，但其下已有被跟踪的文件（如曾提交过 `dist/`）。
- **期望响应**：建议清单中该条目附注「含 N 个已跟踪文件」；用户接受后，Step 11 输出数量、至多 5 个示例与按实际匹配文件生成的移出命令（用 `git ls-files -z -ci --exclude=<条目>` 列举实际匹配的已跟踪文件；不超过 20 个时为 `git --literal-pathspecs rm --cached -- <逐个 POSIX 单引号转义的路径>`，超过 20 个时 CLI 把 NUL 分隔的列表写入 `logos/.openlogos-runtime/untrack-<时间戳>.lst` 并提示 `git --literal-pathspecs rm --cached --pathspec-file-nul --pathspec-from-file=logos/.openlogos-runtime/untrack-<时间戳>.lst`），CLI 不代为执行。
- **副作用**：这些已跟踪文件仍按受保护内容对待，直到用户自行移出版本控制。

#### EX-GV-S01-3：所有候选条目都已被忽略
- **触发条件**：探测到技术栈，但全部候选条目已被忽略（如既有 `.gitignore` 已含 `node_modules/`、`dist/`、`build/`、`coverage/`）。
- **期望响应**：不提问，不写 `guard.unversioned`；托管区块只写运行时目录条目并告知。
- **副作用**：区块外内容不变。

### 追溯

- 决策：C04（方式 A：确认后写入，运行时文件直接写入）；defaults「技术栈建议首批覆盖」「托管区块标记」「执行记录运行时目录写入托管区块」。
- 关联场景：S40「ignore / exempt 子命令与托管区块」（区块渲染规则同源）；S20「adopt 技术栈建议忽略确认时序」。
- 测试：UT-S01-139～UT-S01-144、ST-S01-31、ST-S01-32。

## S01 guard 事后检查 hook 注册与引擎部署时序

### 场景目标

`openlogos init` 为 Claude Code 部署 guard 事后检查引擎并注册 PostToolUse / PostToolUseFailure / Stop hook，使 Bash / PowerShell 调用（含后台调用的结束确认）在结束后按受保护内容对比（C06、C12）。保护范围变更命令的确认走宿主原生审批，由 PreToolUse 的 guard-check 处理，不经本节注册的 hook。Cursor 侧的对应接线见本文档「S01 Cursor 三件套原子初始化时序」。

### 参与者

- **OpenLogos CLI（init / adopt）**：部署 guard bin 与引擎、合并 `settings.json`（与「S01 Claude hook 项目根形态注册与幂等迁移时序」共用同一部署函数族）。
- **`.claude/settings.json`**：hook 注册载体，用户自有条目必须字节保真。

### 前置条件

项目选择 Claude Code 适配（ai-tool 含 claude-code）。

### 成功后置条件

- `.claude/openlogos/bin/guard-post-check.cjs` 在盘，字节与随包 `plugin/bin/guard-post-check.cjs` 一致，并登记在 asset-manifest。
- `settings.json` 含以下 OpenLogos 托管条目，各一条、无重复：

| 事件 | matcher | command |
|------|---------|---------|
| PostToolUse | `Bash\|PowerShell\|BashOutput\|TaskOutput\|KillShell\|TaskStop` | `node "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-post-check.cjs" check` |
| PostToolUseFailure | `Bash\|PowerShell` | `node "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-post-check.cjs" check` |
| Stop | （无 matcher） | `node "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-post-check.cjs" check --stop` |

- 既有 PreToolUse（guard-check）与 SessionStart（phase launcher）条目形态不变（托管识别口径见「S01 Claude hook 托管识别封闭表与 Git Bash 前提提示时序」）；SessionStart 由 phase launcher 内部调用引擎 `check --session-start` 接管执行记录，不另注册条目。不注册 SessionEnd。

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户
    participant C as OpenLogos CLI
    participant B as .claude/openlogos/bin/
    participant S as .claude/settings.json
    U->>C: Step 1: openlogos init（ai-tool 含 claude-code）
    C->>B: Step 2: 落盘 guard-check、openlogos-phase、guard-post-check.cjs（随包字节）
    C->>S: Step 3: 读取既有 hooks（缺失则创建骨架）
    C->>C: Step 4: 按功能规格 §2.105.4 封闭表与托管分组识别托管条目
    C->>S: Step 5: PostToolUse / PostToolUseFailure / Stop——无则追加标准分组；有则改写为现行行并按纯托管 / 混合分组规则处理 matcher；已一致则不动；以最小文本编辑写回
    C-->>U: Step 6: 注册完成
```

### 步骤说明

1. **Step 2**：引擎与 guard-check、openlogos-phase 一起作为托管资产落盘；随包缺少 `guard-post-check.cjs` 时在首个项目写入前失败。
2. **Step 4 身份识别**：托管条目身份按功能规格 §2.105.4 的封闭表与托管分组判定——hook 对象须与封闭表某一行完全相同（逐字比较 command，exec 形式逐个比较 args），不再以“command 包含 `.claude/openlogos/bin/guard-post-check.cjs`”认领（fix-claude-hook-windows-powershell-fallback）。旧版本留下的条目属于封闭表历史行，仍能被识别并改写；`node audit.cjs ".claude/openlogos/bin/guard-post-check.cjs"` 这类引用引擎路径的用户命令不是托管条目，原样保留。
3. **Step 5 幂等合并**：PostToolUse、PostToolUseFailure、Stop 三个事件各自独立合并；同一事件下多于一条托管条目时收敛为唯一一条。matcher 需要校正时，只含托管条目的分组就地校正；托管条目与用户条目同组时，原分组保留原 matcher 与用户条目，只把托管条目移入标准分组。用户自有条目（含用户自己在这三个事件上注册的 hook）字节不变、相对顺序不变、触发范围不变；写回以对原文的最小文本编辑完成，不整文件重新序列化。
4. matcher 中列出的后台任务工具名（`BashOutput` / `TaskOutput` / `KillShell` / `TaskStop`）以实施时 Claude Code 真实 hook 输入核实；写入宿主不存在的工具名无副作用。

### 异常与边界

#### EX-GV-S01-4：settings.json 不可解析
- **触发条件**：既有 `.claude/settings.json` 不是合法 JSON。
- **期望响应**：沿用既有 hook 注册的处理（fail loud、点名路径），不猜测修复。
- **副作用**：settings.json 字节不变。

#### EX-GV-S01-5：重复 init / adopt
- **触发条件**：已注册三个托管条目的项目再次执行。
- **期望响应**：settings.json 零变化。
- **副作用**：无。

### 追溯

- 决策：C06（PostToolUse / PostToolUseFailure 共用检查）、C12（Stop 与 SessionStart 检查点、不注册 SessionEnd）。
- 关联场景：S08「sync 事后检查 hook 注册与 guard 引擎分发时序」（存量项目补齐走同一合并函数）。
- 测试：UT-S01-145、ST-S01-33。

## S01 Claude hook 托管识别封闭表与 Git Bash 前提提示时序

> 来源变更：fix-claude-hook-windows-powershell-fallback（决策 C01～C05）。规则权威见功能规格 §2.105.2～§2.105.5。

### 场景目标

`openlogos init` / `adopt` 为 Claude Code 写入 hook 时：三条事后检查命令使用 `${CLAUDE_PROJECT_DIR}` 占位符，在 Git Bash 与 PowerShell 宿主下都能定位引擎；PreToolUse / SessionStart 命令保持现行形态；托管条目按封闭表与托管分组识别，用户命令与其它宿主的条目原样保留；Windows 上 Claude Code 可能找不到 Git Bash 时，给出含 winget 命令的前提警告。

### 参与者

- **用户**：运行 `openlogos init` / `openlogos adopt`。
- **OpenLogos CLI（init/adopt）**：部署托管 bin、合并 settings.json、执行 Git Bash 前提检查。
- **`.claude/settings.json`**：hook 注册载体（用户自有条目必须字节保真）。
- **git**（可选，仅 Windows）：提供 `git --exec-path`，供前提检查反推安装根。

### 前置条件

项目选择 Claude Code 适配（ai-tool 含 claude-code）；随包资产完整。

### 成功后置条件

- 五个托管事件各有且只有一条托管条目，命令为功能规格 §2.105.2 的现行形态。
- 封闭表之外的条目（含引用托管脚本路径的用户命令、launcher 文件不存在时 RunLogos 的 `openlogos-phase-launcher.cjs` 条目）字节与相对顺序不变；launcher 文件存在时，该条目是 SessionStart 的宿主等价行，原样保留，作为该事件唯一的托管条目（功能规格 §2.105.4）。
- Windows 上前提检查未命中时，stderr 有前提警告；stdout 的既有输出与命令退出码不受影响。

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户
    participant C as OpenLogos CLI（init/adopt）
    participant S as .claude/settings.json
    participant G as git（仅 Windows）
    U->>C: Step 1: openlogos init / adopt
    C->>C: Step 2: 部署托管 bin（既有行为）
    C->>S: Step 3: 读取 hooks
    alt settings.json 不可解析或顶层非对象
        C->>C: Step 3a: 按既有规则跳过 hook 合并，零写入
    else 可解析
        C->>C: Step 4: 逐事件在托管分组内按封闭表识别托管条目
        C->>S: Step 5: 托管条目改写为现行行；多条收敛为一条；托管分组无托管条目则追加标准分组
    end
    opt 平台为 win32
        C->>C: Step 6: CLAUDE_CODE_GIT_BASH_PATH 指向的文件是否存在
        C->>G: Step 7: git --exec-path（shell 方式，5 秒超时）
        G-->>C: 安装根（规范化分隔符）或失败
        C->>C: Step 8: 检查 安装根\bin\bash.exe 与 %ProgramFiles%\Git\bin\bash.exe
        C-->>U: Step 9: 三项都未命中 → stderr 输出前提警告（含 winget 命令；有安装根时点明可能是 MinGit）
    end
    C-->>U: Step 10: 完成（退出码不受警告影响）
```

### 步骤说明

1. **用户** 运行 init 或 adopt（两者共用同一部署函数族）。
2. **CLI** 部署 guard-check、openlogos-phase、guard-post-check.cjs（既有行为，不新增托管资产）。
3. **CLI** 读取 settings.json；不可解析或顶层不是对象时按既有规则不做 hook 合并。
4. **CLI** 按功能规格 §2.105.4 识别托管条目：只在托管分组内、只认与封闭表某一行完全相同的 hook 对象；用户分组里逐字相同的命令不计入“已有门禁”。
5. **CLI** 把托管条目替换为 `{ "type": "command", "command": <现行命令> }`（移除 exec 形式的 `args`）；托管条目与用户条目同组且 matcher 需要校正时，把托管条目移入标准分组、原分组保留原 matcher；同一事件多条托管条目只保留第一条的位置；托管分组中没有托管条目时追加标准分组。写回以对原文的最小文本编辑完成（功能规格 §2.105.4「写回方式」）。
6. **CLI**（仅 win32）检查 `CLAUDE_CODE_GIT_BASH_PATH`。
7. **CLI** 以 shell 方式调用 `git --exec-path`（PATH 上的 git 可能是 `.cmd` 包装）；失败、超时或输出不可识别都只视为本项未命中。
8. **CLI** 检查 `<安装根>\bin\bash.exe` 与 `%ProgramFiles%\Git\bin\bash.exe`；安装根存在但无 `bin\bash.exe` 时记下安装根。
9. **CLI** 三项都未命中时，按功能规格 §2.105.5 的文案向 stderr 输出警告。
10. **CLI** 照常完成；警告只写 stderr，不改变 stdout 的既有输出与退出码（init 不支持 `--format json`）。

### 异常与边界

#### EX-HB-S01-1：用户分组里出现托管命令
- **触发条件**：PreToolUse 里有只匹配 `Edit` 的用户分组，含 `node audit.cjs "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-check"`，或含与现行行逐字相同的 guard-check 命令。
- **期望响应**：该分组与其中条目原样保留；标准 PreToolUse 分组（完整 matcher）照常存在且唯一。
- **副作用**：无。

#### EX-HB-S01-2：settings.json 含 RunLogos 的 SessionStart launcher

- **触发条件**：SessionStart 中有 `node ".claude/openlogos/bin/openlogos-phase-launcher.cjs"`。
- **期望响应**（fix-hook-skill-vitest-e2big）：该条目字节不变。
  - `.claude/openlogos/bin/openlogos-phase-launcher.cjs` 是存在的普通文件：它是宿主等价行，SessionStart 只保留它这一条托管条目，不追加 OpenLogos 自己的标准分组；已有的现行行、历史行被收敛删除。
  - launcher 文件不存在：它是用户条目，OpenLogos 自己的 SessionStart 托管条目照常存在且唯一。
- **副作用**：无。

#### EX-HB-S01-3：只有 MinGit 的 Windows 机器
- **触发条件**：`git --exec-path` 返回 `C:/Users/<用户>/Documents/Codex/Git/mingw64/libexec/git-core`，安装根下没有 `bin\bash.exe`，其它两项也未命中。
- **期望响应**：stderr 输出前提警告，写明该安装根、提示可能是 MinGit 类发行版，并给出 winget 命令；init 照常完成。
- **副作用**：无。

#### EX-HB-S01-4：git 调用失败或挂起
- **触发条件**：git 不存在、返回非 0、5 秒内未返回，或输出不以已知 `libexec\git-core` 后缀结尾。
- **期望响应**：该项视为未命中，继续检查下一项；不因 git 问题使 init 失败。
- **副作用**：无。

#### EX-HB-S01-5：重复 init / adopt
- **触发条件**：对已是现行形态的项目重复执行。
- **期望响应**：settings.json 零变化。
- **副作用**：无。

### 追溯

- 需求：「Windows Git Bash 前提与 PowerShell 宿主需求」Git Bash 前提要求、托管识别要求、S01 验收条件。
- 功能规格：§2.105.2、§2.105.4、§2.105.5。
- 测试：UT-S01-147～149、ST-S01-34。

## S01 初始化并追加 Antigravity 和 Pi

### 场景目标

让新项目和已初始化项目通过同一路径选用两端，避免重复写入公用技能。

### 参与者

用户、init、工具注册表、资产事务、项目文件系统。

### 前置条件

项目根可定位。用户选择一个工具或 all，既有项目可有其他工具配置。

### 成功后置条件

选择结果持久化，公共说明和技能只有一份。只安装被选宿主的入口。输出安装结论和信任提示。

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户
    participant I as init
    participant R as 注册表
    participant T as 资产事务
    U->>I: 选择工具或追加选择
    I->>R: 校验原配置，展开并去重
    R-->>I: 有序工具及能力
    I->>T: 规划共享目标与各端入口
    alt 全量预检通过
        T->>T: 提交文件并读回，最后更新配置和同步戳
        T-->>I: 按宿主返回结果
        I-->>U: 提示首次信任和独立查询方法
    else 归属冲突或制品不全
        T-->>U: 报告冲突路径，保持原样
    end
```

### 步骤说明

1. 既有编号 1～9 不变，10 对应 antigravity，11 对应 pi。没有参数时沿用原默认逻辑。
2. 对单值、数组和 all 走同一注册表。保持已有显式选择顺序，追加缺失项。不能将未知值降级为其他工具。
3. 按规范路径合并共同文件。单选 Pi 不写 Antigravity Hook，单选 Antigravity 不建 Pi 扩展。保留 Codex 插件路径。
4. 返回已安装、已更新或未变化，首次会话需再确认守卫加载。

### 异常与边界

#### EX-1.401：输入无效

未知工具、非法菜单项走原错误处理，未通过校验前不提交文件。

#### EX-1.402：重复选择

相同工具和同名同源资源仅规划一次，命令重跑不重复区块或 Hook。

#### EX-1.403：后置提交失败

恢复已写内容并清理本轮创建且仍为空的目录，不留下成功戳。

### 追溯

AC-AP-01、AC-AP-02，UT-S01-151、UT-S01-152、ST-S01-151。对应功能规格 §2.132 与 `core-S01-test-cases.md`。
