## ADDED — S43 发布提案内经提案通道打 tag 测试（release-0-16-52）

> 覆盖场景 `core-S43-environment-promotion-approval.md`「S43 部署前要求发布级验收通过」Step 12（`release-gate.mjs tag` 在未决记录的同一 SHA 上创建注释 tag）、EX-43.22；功能规格 §2.116.8「固定提交」的提案通道（release-0-16-52 决策 C12）。版本通道的既有约束仍由 UT-S43-27 覆盖，本节不改它。
>
> **夹具 RP**：一次性仓库副本，构造方式与 `cli/test/s43-release-entries.test.ts` 既有的 S43 临时副本相同（复用其副本构造）：复制 `scripts/release-gate.mjs`，副本内的 `scripts/repo-release-policy.json` 只在副本中改写两项——`release_platform` 设为当前测试平台（`<process.platform>-<process.arch>`），`verify.pre_run_command` 设为只写一条最小测试结果的本地小程序（不启动本仓 Vitest 全套，避免递归执行本用例）；`cli/dist` 与 `cli/node_modules` 链接本仓构建产物。本仓入库的生产策略（`release_platform: darwin-arm64`）不改。随后执行 `release-gate.mjs apply`（prod 为 agent 方式、`require_release_pass: true`）。副本内有活跃提案 P：guard 的 `activeChange` 为 P，提案已合并、验收通过、`tasks.md` 有 `[deploy]` 段，处于 ready-to-deploy，`logos/resources/verify/deployment-report.md` 已存在。提交 X 在本机平台上有真实 `verify --release` 产生的发布级 PASS；另一提交 Y 也有 PASS。发布动作一律不执行：只创建本地 tag，不推送、不联网。
>
> **被测 CLI 启动器**（delta-r2 F1）：`release-gate.mjs` 通过系统 shell 从 PATH 查找 `openlogos`，夹具在一次性替身目录内按宿主生成指向本次构建产物（`process.execPath` + 本仓 `cli/dist/index.js`）的启动器：
> - POSIX：无扩展名的 `openlogos`，可执行位 0755；
> - Windows：`openlogos.cmd`（`@echo off` 后以绝对路径调用 node 与入口并透传 `%*`），写法同 `cli/test/s19-windows-public-upgrade.test.ts` 的 Windows 命令入口。
>
> 两种启动器都先向替身目录的调用日志追加一行（含本次的全部参数），再启动 CLI。子进程的 PATH 用 Node 的 `path.delimiter` 把替身目录拼在原 PATH 之前（不硬编码冒号）。本用例只需要这一个启动器，不需要 npm、npx 替身。

### 一、单元测试（UT）

| ID | 描述 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|---------|----------|---------|
| UT-S43-30 | 发布提案内经提案通道过门、打 tag 与记账 | 夹具 RP，HEAD 为 X；拒绝变体各用一份初始状态相同的副本，在 ① 之后、③ 之前按变体改动：④ 把 guard 的 `activeChange` 改为另一提案 Q；⑤ 删除 guard 文件；⑥ guard 写成无法解析的内容；⑦ 把未决记录的 `mode` 改写为 `script`；⑧ 改为对 Y 执行 ③ | ① `openlogos deploy --env prod --format json`（不带 `--channel`）；② 读取 `logos/.openlogos-runtime/deploy-pending/prod.json`；③ `node scripts/release-gate.mjs tag --commit X --tag vT`；④～⑧ 按变体执行 ③（⑧ 为 `--commit Y`）；⑨ 主路径在 ③ 成功后执行 `node scripts/release-gate.mjs check-tag --tag vT --commit X`；⑩ `openlogos deploy --env prod --complete <deploy_id> --result done --format json` | ① 进入 `awaiting-agent`，`data.channel` 为 `proposal`；② 未决记录 `channel=proposal`、`mode=agent`、`slug=P`、`ref_requested` 等于 X 的 40 位 commit、带 `release_run_id`；③ 退出 0，生成指向 X 的注释 tag `vT`，说明中嵌入 X 的发布级运行记录；④～⑧ 均非零退出、不创建 `vT`，未决记录字节不变，④～⑥ 的输出点名提案通道须与 guard 的活跃提案一致并写明两种合法通道，⑦ 点名 `mode`，⑧ 点名 `ref_requested` 与 Y 不一致；⑨ 退出 0；⑩ 成功，账本 done 记录与未决记录同一 `deploy_id` 且 `release_run_id` 相同，提案 P 目录写出 `DEPLOY_DONE`，`deploy-pending/prod.json` 不存在 |

### 二、测试数据与断言要求

- 仓库副本、验收历史与运行态目录都在一次性临时目录内，用例结束后删除；不读写本仓的配置、guard、验收历史、结果文件与活跃提案，不创建本仓 tag，不推送。
- 拒绝变体以「tag 是否存在」（`git rev-parse --verify --quiet refs/tags/vT`）与未决记录前后 SHA-256 比对取证；结论读退出码、`--format json` 字段、账本与提案目录文件，输出文案只核对关键片段。
- 发布级 PASS 以真实 `openlogos verify --release` 在副本中产生，不手写运行记录；副本的发布平台等于当前测试平台，所以 macOS、Linux 与 Windows 上的全量测试都能走通正向断言，生产平台的限定仍由 UT-S43-23 ④ 与入库策略约束。
- 被测 CLI 同源（delta-r3 F1）：只对 ③ 断言调用日志增长。③ 前后调用日志须有新增行，且新增行包含对 X 的发布级查询参数 `verify --release --check --commit <X 的 40 位 commit>`，证明打 tag 时查询本机 PASS 用的是本次构建产物的启动器，而不是 PATH 上其他位置的全局 CLI。⑨ 的 `check-tag` 不经 PATH 上的 CLI：它从 tag 说明取出运行记录，直接导入副本内的 `cli/dist/commands/verify-release.js` 调用 `evaluateReleaseCheck`，所以不对 ⑨ 断言调用日志，只断言同一注释 tag 对 X 校验退出 0。正向路径须能在没有全局 OpenLogos 的 Windows 上，从同一副本完成 ③ 与 ⑨。
- 每条用例经 OpenLogos reporter 写入 `logos/resources/verify/test-results.jsonl`，测试名包含对应 ID，`scenario_id="S43"`。

### 三、覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| Step 12（提案通道） | UT-S43-30 |
| EX-43.22（tag 门禁拒绝） | UT-S43-30 |
| 功能规格 §2.116.8「固定提交」提案通道（C12） | UT-S43-30 |
