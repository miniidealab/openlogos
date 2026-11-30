## ADDED — 分层验收开关命令受限（layered-status-enable）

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
