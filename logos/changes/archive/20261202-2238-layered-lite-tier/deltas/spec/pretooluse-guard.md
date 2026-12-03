## ADDED — 分层验收开关的档位参数（layered-lite-tier）

> 来源变更：layered-lite-tier（决策 C01、C02；功能规格 §2.118.10）。本节补充「分层验收开关命令受限（layered-status-enable）」：`openlogos layered enable` 新增 `--lite`、`--proposal-only` 两个参数后，受限类别与判定不变，只有审批提示按档位区分。该节其余内容——受限命令的识别范围、Claude Code 的权限模式处理、qoder / workbuddy / zcode 的提前拒绝、Codex / OpenCode 的限制、存量项目的托管资产检查、不变量——原样适用于带新参数的命令。

### 受限类别不变

- `openlogos layered enable` 的任何参数形态都属于既有类别 `layered-enable`，包括 `--lite`、`--lite --proposal-only`、只带 `--proposal-only`（CLI 会判为用法错误，guard 不替 CLI 判断用法）以及它们与 `--format json`、`--help` 的组合。不新增类别。
- `openlogos layered disable` 仍为 `layered-disable`；`openlogos layered status` 仍不受限，其输出新增的集合预览与全量回归提醒都是只读内容。
- 独立调用、复合形态、`bash -c` / `eval` 内嵌的判定，以及先于安全白名单与独立调用豁免识别的顺序，都不变。

### 档位的识别

guard 只为选择提示文字读取命令中的档位参数：

- 在已识别为 `layered-enable` 的独立调用中，按空白切分后的参数里是否有**独立的** `--lite`、`--proposal-only` 判断；与参数顺序无关，`--format json` 等其他参数不影响。
- `--lite=…`、`--liter` 等不是这两个参数的写法不算；这类命令仍是 `layered-enable`，按不带档位参数的提示处理，由 CLI 报告用法错误。
- 档位识别不改变放行、询问或阻断的结论，只改变提示文字。

### Claude Code 的审批提示

`permission_mode` 为 `default` 或 `acceptEdits` 时照旧输出 `permissionDecision: "ask"`，`permissionDecisionReason` 按下表：

| 命令中的档位参数 | `permissionDecisionReason` |
|---|---|
| 有 `--lite`、没有 `--proposal-only` | 「该命令会开启分层验收的简易档（提案级验收将只执行本提案、已识别受影响场景与主链路用例；受影响场景声明缺失或无效时不再扩大范围，全量回归须在发布前用 openlogos verify --release 完成）（<命令原文>），需要您确认后执行」 |
| 同时有 `--lite` 与 `--proposal-only` | 「该命令会开启分层验收的简易档并只跑本提案用例（提案级验收将只执行本提案用例，不含受影响场景与主链路用例，全量回归须在发布前用 openlogos verify --release 完成）（<命令原文>），需要您确认后执行」 |
| 没有 `--lite`（含只带 `--proposal-only`） | 既有文字不变：「该命令会开启分层验收（提案级验收将只执行本提案、受影响与主链路用例）（<命令原文>），需要您确认后执行」 |

- `layered-disable` 的提示不变。
- 其他权限模式、字段缺失、未知值与非交互运行照旧 exit 2，阻断提示不变。
- 英文提示（`locale` 为 `en` 的项目）与上表逐条对应：
  - `--lite`：`This command turns on the lite tier of layered verification (proposal-level verification will run only this proposal's cases, the cases of recognized affected scenarios and the main-path cases; a missing or invalid affected-scenarios declaration no longer widens the scope, and full regression must be done before release with openlogos verify --release) (<command>). It runs only after you confirm.`
  - `--lite --proposal-only`：`This command turns on the lite tier of layered verification and runs only this proposal's cases (proposal-level verification will run only this proposal's cases, without affected-scenario or main-path cases; full regression must be done before release with openlogos verify --release) (<command>). It runs only after you confirm.`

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
