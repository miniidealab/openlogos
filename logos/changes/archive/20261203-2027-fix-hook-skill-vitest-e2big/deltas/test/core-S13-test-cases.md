## ADDED — S13 vitest 入口收窄启动遇 E2BIG 时回退测试（fix-hook-skill-vitest-e2big）

> 覆盖功能规格 §2.112.7 第 6 步、`spec/test-results.md`「Node 入口（vitest）」；Team openlogos #25。入口取本仓 `spec/test-results.md` 对应代码块原文，只替换开头的项目配置常量；构造方式见用例行：vitest 入口只经环境变量传文件列表（jest 入口同时经参数与环境变量，总量翻倍），因此不能照搬 UT-S13-460 ⑧ 的规模；改为另加填充变量，使收窄启动明确超过系统上限，同时让假 `select-tests` 的输出低于入口读取输出的缓冲上限（评审 delta-r1 F2）。填充按多个变量给出，每个低于 Linux 单个环境字符串的上限（评审 delta-r2 F2）：单个超过 128 KiB 的填充变量在 Linux 上会让带着它的每一次启动都被拒。测试代码写入 OpenLogos reporter，`scenario_id="S13"`。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S13-470 | vitest 入口：收窄启动被系统以 E2BIG 拒绝时执行一次原测试命令 | §2.112.7、#25 | 取模板原文的 Node 入口（vitest），原测试命令配置为启动记录程序（记下参数与 `OPENLOGOS_SELECTED_TEST_FILES`、`OPENLOGOS_TEST_RESULTS_RESET` 后转交真实 vitest）；`LENGTH_LIMIT` 调大使其不先触发；夹具中两个测试文件 | 清单 `["UT-X01-1"]`；入口的环境中另有 6 个各 100,000 字符的填充变量（合计约 600,000 字符；每个低于 Linux 单个环境字符串 128 KiB 的上限，带着它们的入口、`select-tests` 与回退启动都能正常启动）；PATH 上的假 `select-tests` 返回 `narrowed=true` 与一份 JSON 长度约 600,000 字符的文件列表。输出低于入口读取 `select-tests` 输出的缓冲上限（`spawnSync` 缺省 1 MiB），入口能读到它并走到收窄启动；收窄启动的环境合计约 1.2 MB，超过 macOS 参数与环境总量的 1 MiB 上限；选中文件变量单个约 600,000 字符，超过 Linux 单个字符串 128 KiB 的上限。只有收窄启动携带这个超限的变量，因此两个平台上都只有收窄启动被拒，构造不依赖本机已有环境的大小。对照：去掉修复的入口在同一构造下以 1 退出（证明构造确实触发了 E2BIG） | 入口以 0 退出；启动记录恰有一条（被拒的那次没有运行记录程序），其中没有 `OPENLOGOS_SELECTED_TEST_FILES`、`OPENLOGOS_TEST_RESULTS_RESET` 为 `1`；两个测试文件的全部用例都执行。Windows 上不构造本用例（启动上限与报错码不同），平台跳过并写明原因 |

### 自动化与证据要求

- 写 OpenLogos reporter，测试名含对应 ID；平台跳过的结果写明原因，不得写 pass。
