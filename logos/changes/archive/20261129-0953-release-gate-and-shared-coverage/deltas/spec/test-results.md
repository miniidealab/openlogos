## ADDED — 发布级运行的级别变量（release-gate-and-shared-coverage）

> 来源变更：release-gate-and-shared-coverage（功能规格 §2.116.7，决策 C05）。本节补充「分层验收（layered-verification）」下的「发布级验收的运行约定」，其余条目不变。

- `openlogos verify --release` 执行测试命令（`pre_run_command`，以及配置了的 `regression_command` / `incremental_command` 与 `verify.modules.<id>` 命令组）时，在命令环境中注入 `OPENLOGOS_VERIFY_LEVEL=release`。
- 提案级运行不注入该变量；命令环境与引入前逐字一致。宿主进程环境中已有的同名变量在提案级运行中原样传递，在发布级运行中被覆盖为 `release`。
- 用途：项目可据此在发布级运行中做提案级不做的准备，典型是按锁文件安装依赖（如 `npm ci`），使发布级 PASS 使用待发布提交锁定的依赖。准备步骤失败时测试命令应非零退出，本次发布级运行不能得到 PASS；结论照常写入验收历史，不推翻此前的结论（同「发布级验收的运行约定」）。
- 本仓的做法：`cli/package.json` 的 `pretest` 在该变量为 `release` 时先在 `cli/` 执行 `npm ci`。
