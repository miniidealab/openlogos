## ADDED — S13 发布级运行的级别变量测试（release-gate-and-shared-coverage）

> 覆盖 `spec/test-results.md`「发布级运行的级别变量（release-gate-and-shared-coverage）」、`spec/environments.md` §16.7、功能规格 §2.116.7（决策 C05）；需求 AC-REL-GATE-09；场景 `core-S43-environment-promotion-approval.md`「S43 部署前要求发布级验收通过」Step 3 与 EX-43.25。
>
> **夹具 LV**：`mktemp -d` 一次性临时 git 项目，工作区干净；`logos.config.json` 的 `pre_run_command` 是用例自建的记录型小程序：把收到的 `OPENLOGOS_VERIFY_LEVEL`（缺失记为 null）写入一次性目录中的记录文件，并经 OpenLogos reporter 写一条通过的结果。
>
> **夹具 PT**：从本仓干净检出复制出的一次性副本（只含 `cli/package.json`、`cli/package-lock.json`、`scripts/` 与 `pretest` 所需文件）；`npm` 以 PATH 上的记录型替身代替，按用例返回 0 或 1，并记录参数与工作目录。UT-S13-397 另用一个只含本地 `file:` 依赖的小项目，不联网。

### 一、单元测试（UT）

| ID | 描述 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|---------|----------|---------|
| UT-S13-395 | 发布级运行注入级别变量，提案级不注入 | 夹具 LV；另配置 `regression_command` 与一个 `verify.modules.<id>` 命令组，同样记录变量；一个变体在宿主环境中预置 `OPENLOGOS_VERIFY_LEVEL=custom` | ① `openlogos verify --release --format json`；② 建立提案后执行提案级 `openlogos verify --format json` | ① 每个被执行的测试命令收到 `release`（含预置 `custom` 的变体，被覆盖为 `release`）；② 未预置时记录为 null，预置变体收到 `custom`（原样传递）；② 的命令环境与引入前的基线一致 |
| UT-S13-396 | 本仓 pretest 只在发布级运行时按锁文件安装 | 夹具 PT；替身 `npm` 返回 0 | 在 `cli/` 下执行 `npm test` 的前置步骤：① 环境含 `OPENLOGOS_VERIFY_LEVEL=release`；② 不含该变量；③ 值为 `proposal` | ① 替身记录一次 `npm ci`，工作目录为 `cli/`，之后照常执行既有的验收配置补齐；② ③ 不调用 `npm ci`，行为与引入前一致 |
| UT-S13-397 | 锁文件已变而工作目录仍是旧依赖 | 一次性小项目：依赖为本地 `file:` 包，先按锁文件 A 安装，再把锁文件换成指向新版本的 B，`node_modules` 保持旧版本 | 以 `OPENLOGOS_VERIFY_LEVEL=release` 执行本仓 pretest 的同一安装逻辑，随后读取 `node_modules` 中该包的版本 | 安装后为锁文件 B 指定的版本；不带该变量时保持旧版本 |
| UT-S13-398 | 锁定依赖安装失败时不能得到 PASS | 夹具 PT 嵌入夹具 LV 的项目：`pre_run_command` 为 `cd cli && npm test`，替身 `npm ci` 返回 1 | `openlogos verify --release --format json`，再执行 `openlogos verify --release --check --format json` | 测试命令非零退出，本次 Gate 不是 PASS；`--check` 不给出有效 PASS（`valid=false`）；验收历史照常写入本次运行，此前的结论不被推翻 |

### 二、覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| `spec/test-results.md`「发布级运行的级别变量」第 1～2 条 | UT-S13-395 |
| 同上第 3～4 条（本仓做法） | UT-S13-396、UT-S13-397、UT-S13-398 |
| EX-43.25 | UT-S13-398 |
| AC-REL-GATE-09 | UT-S13-395～398 |

### 三、自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记；不限平台；不联网。
- 结论读 `--format json` 的字段、记录文件与替身调用记录，不从文本输出推断。
- 一次性目录在用例结束时删除；用例不读写本仓的配置文件、验收历史、结果文件、`cli/node_modules` 与活跃提案。
- 每条用例经 OpenLogos reporter 写入 `logos/resources/verify/test-results.jsonl`，测试名包含对应 ID，`scenario_id="S13"`。
