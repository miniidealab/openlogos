## ADDED — S09 分层验收开关命令受限测试（layered-status-enable）

> 覆盖场景 `core-S09-change-management.md`「S09 分层验收开关命令受限」Step 1～10、EX-9.37～EX-9.45，功能规格 §2.113.8，`spec/pretooluse-guard.md`「分层验收开关命令受限（layered-status-enable）」，`spec/cursor-plugin.md` §8；需求 AC-LAYERED-CMD-15、16。用例以 hook 输入 JSON 调用 `plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs` 与 qoder / workbuddy / zcode 三个适配层（与既有 `approve`、`accept` 受限命令用例同一夹具形态），不执行真实的 `openlogos layered enable` / `disable`。测试代码写入 OpenLogos reporter，`scenario_id="S09"`。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| UT-S09-507 | 独立形态交宿主审批，提示按类别 | launched 项目；`permission_mode` 为 `default`，另一臂为 `acceptEdits` | Bash `openlogos layered enable`；`openlogos layered disable`；各另有一臂带 `cd /repo && ` 前缀 | 全部 stdout `permissionDecision: "ask"`、exit 0；`enable` 的 reason 含「该命令会开启分层验收（提案级验收将只执行本提案、受影响与主链路用例）」与命令原文；`disable` 的 reason 含「该命令会关闭分层验收（提案级验收将恢复为项目原有的验收范围）」与命令原文，不含「全量」 |
| UT-S09-508 | 其他权限模式阻断 | `permission_mode` 分别为 `bypassPermissions`、`dontAsk`、`auto`、`plan`、缺失、未知值 | `openlogos layered enable`；`openlogos layered disable` | 全部 exit 2；reason 说明当前权限模式下宿主不会弹出确认，提示用户在终端以 `! <命令原文>` 执行或切换到默认权限模式后重试，不要用口头同意替代 |
| UT-S09-509 | 复合与内嵌形态阻断 | `default` 模式 | `openlogos layered enable && openlogos verify`；`openlogos layered status; openlogos layered disable`；`bash -c "openlogos layered enable"`；`eval 'openlogos layered disable'` | 全部 exit 2，提示受限命令必须单独执行；不返回 `ask` |
| UT-S09-510 | 任何参数形态都受限 | `default` 模式 | `openlogos layered enable --help`；`openlogos layered enable --format json`；`openlogos layered disable --format json` | 与 UT-S09-507 相同，按受限命令交审批，reason 按类别 |
| UT-S09-511 | 生命周期与提案状态不影响结论 | `default` 模式，分四种项目：initial；launched 无活跃提案；launched 有活跃提案（guard 文件存在）；非 git 回落（项目不在 git 仓库中） | `openlogos layered enable` | 四种都返回 `ask`，reason 相同；活跃提案与安全白名单都不构成放行 |
| UT-S09-512 | `status` 与无子命令不受限 | `default` 与 `bypassPermissions` 两种模式；launched 无活跃提案 | `openlogos layered status`；`openlogos layered status --format json`；`openlogos layered`；`openlogos layered foo` | 都不返回 `ask`、不因受限命令阻断，按独立 openlogos 调用的既有规则放行；输出中没有分层开关的审批提示 |
| UT-S09-513 | 既有受限类别的结论与提示不变 | `default` 模式 | `openlogos ignore add dist/`；`openlogos exempt add docs/`；`openlogos ignore list`；`openlogos approve --env prod`；`openlogos deploy --env prod --force-promote`；`openlogos deploy --env test`；`openlogos accept --env prod --deploy d1 --case ST-S01-05 --result pass` | `ignore add`、`exempt add` 返回 `ask`，reason 为「该命令会改变 guard 的保护范围」；`ignore list` 不受限；`approve`、`--force-promote`、`accept` 返回 `ask`，reason 分别为各自既有文案；不带 `--force-promote` 的 `deploy` 不受限；以上 reason 都不含分层验收的文字 |
| UT-S09-514 | Cursor 同口径 | Cursor `beforeShellExecution` 输入 | `openlogos layered enable`；`openlogos layered disable`；`cd /repo && openlogos layered enable`；`openlogos layered enable && openlogos verify`；`bash -c "openlogos layered disable"`；`openlogos layered status`；`openlogos ignore add dist/` | 前三条返回 `permission: "ask"`，`user_message` 含按类别的影响说明与命令原文；复合与内嵌两条返回 deny；`status` 不返回 `ask`、不 deny；`ignore add` 仍返回 `ask`，文案为既有的保护范围说明 |
| UT-S09-515 | qoder 适配层在任何提前放行之前拒绝 | `plugin-qoder/hooks/runtime.cjs`；三种项目：launched 无活跃提案、launched 有活跃提案、initial | 每种项目各执行：`openlogos layered enable`；`openlogos layered disable --format json`；`openlogos layered status && openlogos layered enable`；`bash -c "openlogos layered disable"`；`openlogos layered status`；`openlogos accept --env prod --deploy d1 --case ST-S01-05 --result pass` | 前四条在三种项目中都返回拒绝，提示含「本宿主无法保证原生审批」与「请在终端执行」，initial 项目不因「initial 生命周期不启用变更硬门禁」放行；`layered status` 不被这条规则拒绝，结论与加入本规则之前相同（initial 项目放行）；`accept` 仍被拒绝，提示为既有的人工验收文案 |
| UT-S09-516 | workbuddy 适配层同口径 | `plugin-workbuddy/hooks/runtime.cjs`；同 UT-S09-515 的三种项目 | 同 UT-S09-515 的六条命令 | 同 UT-S09-515 |
| UT-S09-517 | zcode 适配层同口径 | `plugin-zcode/runtime/hook-runtime.js`；同 UT-S09-515 的三种项目 | 同 UT-S09-515 的六条命令（经 `execute_command` 形态的输入） | 同 UT-S09-515 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|------|---------|
| Step 1～2（识别受限类别） | UT-S09-507、UT-S09-510、UT-S09-511 |
| Step 3a～8（交宿主审批；批准后执行并更新基线） | UT-S09-507、UT-S09-514；批准后的基线更新沿用独立 openlogos 调用的既有用例，本提案不改该机制、不新增用例 |
| Step 3b（阻断） | UT-S09-508、UT-S09-509 |
| Step 3c（不能审批的宿主拒绝） | UT-S09-515、UT-S09-516、UT-S09-517 |
| Step 9～10（`status` 不受限） | UT-S09-512、UT-S09-514、UT-S09-515 |
| EX-9.37 | UT-S09-509、UT-S09-514 |
| EX-9.38 | UT-S09-509、UT-S09-514 |
| EX-9.39 | UT-S09-508 |
| EX-9.40 | UT-S09-511 |
| EX-9.41 | UT-S09-515、UT-S09-516、UT-S09-517 |
| EX-9.42 | 无工具层行为可测（Codex / OpenCode 没有拦截）；约束来自生成指令，由 `core-S08-test-cases.md`（UT-S08-97～UT-S08-99）断言文案在 initial、launched、mixed 三种视图中都生成 |
| EX-9.43 | UT-S09-512 |
| EX-9.45 | 命令自身的同步检查与 sync 之后的审批路径由 `core-S13-test-cases.md`（UT-S13-368、ST-S13-73）覆盖 |
| EX-9.44 | guard 不介入非 AI 调用的前提：只有 AI 工具调用经过 hook；命令自身的行为由 `core-S13-test-cases.md`（UT-S13-352、UT-S13-355）覆盖 |
| 既有受限类别不变（S40、S43、S46） | UT-S09-513、UT-S09-514、UT-S09-515～517 |
| AC-LAYERED-CMD-15、16 | 15：UT-S09-507～514；16：UT-S09-515～517 |

### 自动化与证据要求

- 用例只调用 guard 入口与适配层，不执行真实的开关命令，不读写本仓的 `logos/logos.config.json`。
- 夹具项目建在一次性目录中，用例结束时删除。
- 提示文字按 `spec/pretooluse-guard.md`「分层验收开关命令受限」中的文案比对关键片段；既有类别的文案以该规范既有文字为基准。
- 全部用例自动执行，不带 `[manual]` 标记，不限平台；写 OpenLogos reporter，测试名含对应 ID。
