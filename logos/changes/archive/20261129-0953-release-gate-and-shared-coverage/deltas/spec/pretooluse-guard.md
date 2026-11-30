## ADDED — 门禁字段 require_release_pass 的识别（release-gate-and-shared-coverage）

> 来源变更：release-gate-and-shared-coverage（`spec/environments.md` §16.5）。本节扩展「保护范围变更的宿主原生审批（C14）」中「已配置门禁的环境登记表」的**识别**条款与「guard.exempt 与内置默认」中环境登记表一项的例外，其余条款不变。

- **识别字段扩展为四个**：guard 读取 `logos/environments.yaml` 当前内容，出现 `promote_from`、`require_approval`、`manual_acceptance` 或 `require_release_pass` 字段名，或出现反斜杠字符，即视为已配置门禁。四个字段名都不出现、也无反斜杠字符时不适用该条款。
- **保护不变**：已配置门禁时，该文件是部署门禁策略来源，不适用内置默认豁免或 `guard.exempt`，不以活跃提案放行；Edit / Write / MultiEdit / NotebookEdit 与可确定写入目标的 Bash / PowerShell 写入、删除、移动，按该条款既有规则交给宿主原生审批或阻断。
- **从无门到加门**：登记表原本没有任何门禁字段时，第一次写入 `require_release_pass` 的修改按 `guard.exempt`（含内置默认）判定，行为与引入前一致。
- **适配层**：Claude Code（`plugin/bin/guard-check`）与 Cursor（`plugin-cursor/hooks/runtime.cjs`）的识别同步扩展；qoder / workbuddy / zcode 不实施该条款的差异按「已知覆盖限制」第 5 条保留。
