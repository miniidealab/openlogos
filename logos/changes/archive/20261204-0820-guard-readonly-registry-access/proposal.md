# 变更提案：guard-readonly-registry-access

> module: core | created: 2026-12-04
> 来源需求：openlogos #30 v0

## 变更原因
来源：Team 需求池 openlogos #30（guard 把只读命令误判为写入部署门禁配置）。

环境登记表配置了门禁字段（`promote_from` / `require_approval` / `manual_acceptance` / `require_release_pass`）后，它是部署门禁策略来源，guard 对 Bash / PowerShell 用两道识别拦截写入：① 文本识别——命令中出现登记表文件名**且**整条命令任意位置含「写入信号」；② 引擎识别——事后检查引擎解析出的可确定写入目标为该文件。

问题在 ①：写入信号与登记表文件名不要求出现在同一段命令里，且重定向 `>` 不区分目标。因此只读命令只要带有与登记表无关的重定向或命令名就被拒，例如：
- `grep -n proposal_default_env logos/environments.yaml 2>/dev/null`（`2>` 被当作写入信号）；
- `openlogos env show test 2>&1 | head; grep -n x logos/environments.yaml`（另一段的 `2>&1`）；
- python heredoc 脚本中的字符串提到登记表路径、同一命令别处有 `>`。

2026-12-04 default-deploy-env-and-spec-debt 与本次立案过程中共遇到 4 次，只能改用编辑工具或拆分路径字符串绕开。Claude Code 的 `plugin/bin/guard-check`（`gated_registry_check`，第 1731～1789 行）与 Cursor 的 `plugin-cursor/hooks/runtime.cjs`（`gatedRegistryShellVerdict`，第 1097～1130 行）各有一份相同的文本规则。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - 规范已有「写入信号」的精确定义：`spec/pretooluse-guard.md` 第 811～823 行（Windows shell 输入的判定顺序）规定重定向 `>` / `>>` 的目标为 `$null`、`NUL` 或 `2>&1` 等流合并形态时**不算**写入信号。本提案让登记表文本识别沿用同一口径，不另立定义。
  - 引擎识别 ②（事后检查引擎 classify / writeTargets）已能解析可确定的写入目标，保持不变；它覆盖引号拆开路径等文本识别看不到的形态。
  - 既有用例 UT-S09-465 / UT-S09-466 已列出必须继续拦截的写入形态（`sed -i`、`echo x > 登记表`、`rm`、`mv`、`cp`、绝对路径与带引号的可执行路径、引号拆开的目标路径），作为回归基线原样保留。
- 为什么不能更小：只改 Claude Code 不改 Cursor，两个宿主对同一命令结论不同（规范要求同口径）；只排除 `2>&1` / `/dev/null` 而不按段判定，另一段的 `> /tmp/out` 仍会误拦与登记表无关的读取。
- 本提案主动砍掉的：
  - 不去掉文本识别 ①：引擎在 Windows 与引擎缺失时不可用，文本识别是兜底；只收窄它的命中条件。
  - 不放行「heredoc 喂给解释器且正文提到登记表」：解释器脚本可能写入登记表，无法从外层证明只读，按 C03 ⑷ 保守拦截（已知限制）。只读查询请用 C05 放行清单中已验收的查询方式（如 `grep` / `cat` 直接读取登记表，或 `openlogos env show`）；需要修改登记表时沿用既有的编辑审批流程（Edit / Write 经宿主原生审批）。
  - 不区分 `sed` / `awk` / `perl` 是否带就地写选项：这些命令与登记表出现在同一段时仍按写入拦截（如 `sed -n p` 读取也会被拦），保持「误判只会多拦」的取向，留作已知限制。
  - 不改 Edit / Write 的审批判定、不改门禁识别（字段名与反斜杠）、不改其他宿主（qoder / workbuddy / zcode 对登记表无文本写入判定）。

## 变更类型
设计级（收窄 guard 对已配置门禁登记表的 shell 文本识别条件；Claude Code 与 Cursor 同口径；不改需求与命令接口）

## 变更范围
- 影响的需求文档：无（AC 层的保护对象与结论不变；新增的放行形态在功能规格与测试中体现）
- 影响的功能规格：`core-01-feature-specs.md` — 新增一节「已配置门禁登记表的 shell 文本识别收窄（guard-readonly-registry-access）」，修订 §2.95.5 中「可识别写目标的 shell 写入」的识别口径
- 影响的业务场景：`core-S09-change-management.md` — 在环境登记表门禁保护相关小节补充「只读命令不因无关重定向被拦」的异常分支（编号自 EX-9.83 起，按 S09 跨文档唯一规则）
- 影响的 API：无
- 影响的 DB 表：无
- 影响的编排测试：无
- 影响的方法论规范：`spec/pretooluse-guard.md`「已配置门禁的环境登记表」Bash / PowerShell 一条（文本识别改为按命令段判定、重定向只认目标为登记表；Cursor 一条同口径）。`spec/cursor-plugin.md` 未列登记表清单，不改
- 影响的测试规格：`core-S09-test-cases.md` — 新增只读与无关写入放行用例（Claude Code 与 Cursor 同一清单），UT-S09-465 / UT-S09-466 的拦截清单保持不变；安装态 smoke
- 影响的部署方案：`core-01-deployment-plan.md` — 新增 0.16.46 本机测试环境发布
- 影响的代码：`plugin/bin/guard-check`（`gated_registry_check` 文本识别）、`plugin-cursor/hooks/runtime.cjs`（`gatedRegistryShellVerdict`）；托管 guard 副本与 asset-manifest 随包更新；升版与 CHANGELOG；安装态 smoke runner

## 部署影响
- 是否需要部署：是
- 部署原因：guard 随全局包分发，经 `openlogos sync` 部署到项目内 `.claude/openlogos/bin/guard-check`；只有升版安装并 sync 后，本仓与其他项目的误拦才消除。本仓登记表配置了提案默认环境 test，按 D16 默认部署
- 影响环境：test
- 是否涉及数据迁移：否
- 是否需要回滚预案：是（`openlogos deploy --env test --rollback` 回到部署前 `previous_ref`）
- 是否需要 smoke：是

## UI/UX 变更声明

```yaml
ui_impact: false            # 本次是否触及界面（GUI 项目才有意义）
design_system_mode: generated   # generated | fallback（fallback 时须填 design_system_fallback_reason）
design_system_fallback_reason: ""
pages: []                   # 每项 {id, prototype: core-NN-<slug>.html, description}
```

## 决策澄清

```yaml
schema: openlogos/clarification@1
mode: adaptive
status: complete
impacts:
  data:
    status: none
    reason: "不改登记表、账本或任何结果文件，只改 guard 对 shell 命令的识别"
  compatibility:
    status: none
    reason: "只放行此前被误拦的只读与无关写入命令；既有拦截清单（UT-S09-465 / UT-S09-466）全部保持拦截"
  security_privacy:
    status: required
    reason: "收窄的是部署门禁策略来源的写入防护（D14）：必须保证所有可确定写入、移动、删除登记表的形态仍被拦截，否则 AI 可绕过人工审批改门禁。由文本识别按段判定 + 引擎识别 ② 不变共同保证，并以既有拦截清单回归"
  public_release:
    status: none
    reason: "只部署到本机 test 环境，不 npm publish、不打 tag"
  external_commitment:
    status: none
    reason: "不改命令输出与错误码，拒绝文案不变"
decisions:
  - id: C01
    category: compatibility
    source: user
    choice: "立案修复 #30：只读命令不因与登记表无关的重定向或命令名被拦"
    reason: "用户 2026-12-04 要求为 #30 立案"
  - id: C02
    category: deployment
    source: policy
    choice: "部署到 test（登记表 proposal_default_env），按通用方案 scripts/deploy-local.mjs 本机全局安装 0.16.46；回滚以部署后 data.previous_ref 执行 openlogos deploy --env test --rollback；smoke 以 openlogos smoke --env test 经 scripts/run-smoke.js 取证"
    reason: "env show test：当前版本 1c8f6531（0.16.45）非 null，deploy.mode=script；smoke 有默认 dispatcher；四项均有已合并依据"
unresolved: []
defaults:
  - id: C03
    category: security
    choice: "文本识别 ① 改为「先识别、再切段、按段判定」（proposal-r1 F2）：⑴ 按宿主 shell（Bash 或 PowerShell）先识别引号（单 / 双引号，Bash 的反斜杠转义、PowerShell 的反引号转义）与完整的重定向操作符——Bash：`>`、`>>`、`>|`、`&>`、`&>>`、`N>`、`N>>`、`N>|`、`>&N`、`N>&M`；PowerShell：`>`、`>>`、`N>`、`*>`、`N>&1`——重定向操作符整体作为一个记号，不参与切段；⑵ 再以引号外的顶层控制操作符切段（Bash：`;`、`&&`、`||`、`|`、`|&`、`&`、换行；PowerShell：`;`、`&&`、`||`、`|`、换行）；heredoc（`<<` / `<<-` 及 here-string）的正文不按 shell 命令切段；⑶ 某段同时含登记表文件名与写入信号才命中。写入信号：写类命令名（现有清单，可带路径前缀与引号）；或重定向的目标为登记表文件——目标为 `/dev/null`、`$null`、`NUL`、`&N` 等流合并或丢弃，或为其他文件时不算。⑷ 保守结论：引号不闭合、命令替换（`$(…)`、反引号、PowerShell `$(…)`）或进程替换中出现登记表文件名、heredoc 正文中出现登记表文件名且该 heredoc 喂给解释器（python、node、ruby、perl、bash、sh、pwsh 等），或切段 / 目标无法可靠确定时，只要整条命令含登记表文件名与任一写入信号即命中（即沿用现行规则，只会多拦）。Bash 且引擎可用时，切段与重定向目标优先取共享 Bash 解析器（plugin/bin/guard-post-check.cjs，已把 `>|` 识别为单个操作符并区分 heredoc 正文）的结果；引擎不可用、PowerShell 与 Cursor win32 走 guard 自带的同口径记号化"
    reason: "#30 的误拦全部来自「写入信号与文件名不在同一段」和「不看重定向目标」；先识别完整操作符再切段，`>|` 指向登记表时不会被竖线切开而漏判；解释器正文可能产生任意副作用，不能凭外层没有写入目标认定只读，保留保守结论"
  - id: C04
    category: security
    choice: "引擎识别 ②（事后检查引擎解析出的可确定写入目标为登记表即拦截）保持不变，与文本识别任一命中即拦截；Edit / Write 的审批判定、门禁识别（字段名与反斜杠）不变。注意 ② 只在 Claude Code 的 Bash 且引擎可用、Cursor 非 win32 时调用：Claude Code 的 PowerShell 事件、引擎不可用的 Bash、Cursor win32 只靠文本识别 ①，因此 ① 本身必须独立满足全部拦截清单（proposal-r1 F2、F3）"
    reason: "引擎覆盖文本识别看不到的形态（引号拆开路径、变量展开前可确定的目标）；两道任一命中即拦截保证「只会多拦」"
  - id: C05
    category: compatibility
    choice: "Claude Code guard-check（bash）与 Cursor runtime.cjs（JS）同一判据，共用一组测试向量，在四种模式下分别以登记表为受保护目标做 hook 判定（只判定、不执行写操作；proposal-r1 F3）：Claude Code Bash（引擎可用）、Claude Code Bash（引擎不可用，测试夹具不放置引擎文件）、Claude Code PowerShell 事件（tool_name=PowerShell）、Cursor beforeShellExecution（platform 分别为 darwin 与 win32）。拦截清单：既有 UT-S09-465 / UT-S09-466 全部形态，另加 `cat /tmp/x > 登记表`、`cat /tmp/x >> 登记表`、`printf x >| 登记表`、`cp /tmp/x 登记表 && echo ok`、同段 `sed -n p 登记表`（已知多拦）、PowerShell `Set-Content 登记表 x`、`\"x\" > 登记表`、`\"x\" *> 登记表`；每个模式断言拒绝理由来自登记表保护（含「部署门禁配置受保护」）。放行清单（最终结论为放行，Cursor 以 beforeShellExecution 的最终结论验收）：`grep -n x 登记表 2>/dev/null`、`cat 登记表 > /tmp/out`、`openlogos env show test 2>&1 | head; grep -n x 登记表`、`cat 登记表 | grep x 2>&1`；PowerShell `Get-Content 登记表 2>$null`、`Get-Content 登记表 | Select-String x`。不列入放行清单：heredoc 喂给解释器且正文提到登记表（按 C03 ⑷ 保守拦截，已知限制）"
    reason: "规范要求 Claude Code 与 Cursor 同口径；分模式验收才能判明是文本识别生效还是引擎补漏；原 C05 中「heredoc 脚本字符串提到登记表路径」一项与「解释器正文副作用须保留保护」冲突，且 Cursor 另有活跃提案下的通用 shell 判定把解释器正文中的比较符当作重定向（与登记表无关的既有问题，已另录 Team 需求 openlogos #33），故移出放行清单"
```

## 验收标准
- 自动验收环境要求：无
- 平台限定用例：无（四种模式都在本机以 hook 判定验收：PowerShell 用 tool_name=PowerShell 事件、Cursor win32 用 platform 参数、引擎不可用用不放引擎文件的夹具，不需要 Windows 机器）
- 需要人参与的验收：无

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未评估）| assessed（已逐个评估）| unknown（无法评估）
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios:
  - id: S09
    reason: "guard 对已配置门禁登记表的 shell 文本识别收窄；S09 测试用例新增只读放行与重定向目标判定用例"
```

## 变更概述
收窄 guard 对「已配置门禁的环境登记表」的 shell 文本识别：从「命令里出现登记表文件名、且整条命令任意位置有写入信号」改为「同一段命令里同时出现登记表文件名与写入信号，且重定向只在目标为登记表时才算写入」（C03）。`2>&1`、`2>/dev/null`、写到其他文件的重定向不再导致误拦；先按宿主 shell 识别引号与完整重定向操作符再切段，无法可靠切段或喂给解释器的 heredoc 提到登记表时保守拦截。引擎识别与审批判定不变（C04），所有既有拦截形态保持拦截；Claude Code 与 Cursor 同口径、共用测试向量，并分别在引擎可用 / 不可用的 Bash、PowerShell、Cursor darwin / win32 下验收（C05）。

升版 0.16.46 并部署到本机 test，经 sync 更新本仓托管 guard 副本。
