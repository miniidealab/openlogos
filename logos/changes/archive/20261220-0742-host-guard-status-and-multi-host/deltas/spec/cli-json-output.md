## MODIFIED — status 的 Antigravity CLI 与 Pi 会话诊断（S11、S16） > 字段及判定

| 每个宿主的字段 | 类型 | 取值 |
|---|---|---|
| installation | 字符串 | current 表示静态检查通过，missing 表示缺失，disabled 表示明确禁用，drift 表示内容或注册漂移，invalid 表示配置或读取错误 |
| session | 字符串 | unknown 无可用关联，loaded 已观察到本次加载，checked 有有效的写前判定，expired 证据超时，error 运行故障或记录损坏 |
| reason | 字符串 | 下表第一个匹配分支的稳定原因码 |
| unattended_ready | 布尔 | 仅当 reason 为 ready 且 installation 为 current、session 为 checked 时为真 |

所有字段必有，枚举区分大小写。主机未履行确认前置时只用稳定原因码，不拼入错误原文。

| 优先顺序 | 条件 | session | reason |
|---|---|---|---|
| 1 | 安装异常，多个问题按 invalid、missing、disabled、drift 的顺序取首个 | unknown | install_invalid、asset_missing、host_disabled、asset_drift 之一 |
| 2 | 未给出合法启动标识或没有对应记录 | unknown | not_observed |
| 3 | 记录损坏、时间超前或不可安全读取 | error | evidence_invalid |
| 4 | 项目、启动、宿主、会话、代次、版本或摘要不符，或存在歧义 | unknown | session_mismatch |
| 5 | 入口报告执行错误 | error | guard_error |
| 6 | 会话已关闭或未启动 | unknown | not_observed |
| 7 | 只有本次启动记录 | loaded | awaiting_check |
| 8 | 上次工具检查距今至少 60 秒 | expired | evidence_expired |
| 9 | 未命中实测白名单（版本缺失、模式为 unknown 或无该版本及模式的真机记录） | checked | capability_unverified |
| 10 | 命中实测白名单，但记录表明无法保证异常拒绝或最终输入核对（failClosed 或 finalInput 为 false） | checked | partial_guard |
| 11 | 命中实测白名单且 failClosed 与 finalInput 均为 true | checked | ready |

实测白名单由 CLI 静态维护（支持与记录中的明文版本或 SHA-256 版本摘要比对），不再对 `antigravity` 的 `project-hook` 模式做硬编码拦截。当前登记的真机实测条目：`antigravity@1.6.1`（`project-hook`）与 `pi@1.10.0`（`tui`、`rpc`、`print`、`json`）。文本模式输出明确区分「故障阻断」「运行观测中」与「已就绪」。
