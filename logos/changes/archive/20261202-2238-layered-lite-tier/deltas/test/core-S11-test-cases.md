## ADDED — S11 status 全量回归提醒测试（layered-lite-tier）

> 覆盖场景 `core-S11-status.md`「S11 status 的全量回归提醒（layered-lite-tier）」Step 1～7、EX-11.27～EX-11.31，功能规格 §2.118.8、§2.118.9，`spec/cli-json-output.md`「分层验收简易档与全量回归提醒（layered-lite-tier）」；需求 AC-LAYERED-LITE-12、13。计算规则本身的各分支由 `core-S13-test-cases.md`「S13 分层验收简易档测试（layered-lite-tier）」（UT-S13-432～UT-S13-438）覆盖；本节只验证 `openlogos status` 一侧：是否给出、取值是否与 `openlogos layered status` 相同、是否只读。测试实现必须写入 OpenLogos reporter（`logos/resources/verify/test-results.jsonl`），测试名包含对应 ID，`scenario_id="S11"`。
>
> **夹具 RD**：同 `core-S13-test-cases.md`「S13 分层验收简易档测试（layered-lite-tier）」——一次性 git 项目，按用例给出的提交图建立提交，并直接向验收历史中央索引写入记录；「P(slug, 提交)」为一条提案级通过记录，「REL(提交, 结论)」为一条当前平台上有结论的发布级记录。分层开关按用例设置。命令执行本仓构建后的 `cli/dist/index.js`。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S11-116 | 分层未开启时不给出提醒 | §2.118.9、Step 1～3、EX-11.27、AC-LAYERED-LITE-13 | 夹具 RD，`verify.layered.enabled` 为 `false`；提交 c1→c2；记录 P(a, c2) | ① `status --format json`；② `status`（文本） | ① `data` 没有 `release_debt`、`release_debt_reason` 两个键；其余字段与同一项目去掉验收历史后的输出相同；② 文本不含「全量回归」与 `verify --release` 的提醒；两次退出码 0 |
| UT-S11-117 | 分层开启、当前代码线在本平台没有发布级通过记录 | §2.118.8、Step 3～7、EX-11.28、AC-LAYERED-LITE-12、13 | 夹具 RD，`verify.layered` 为 `{"enabled":true,"tier":"lite"}`；提交 c1→c2（HEAD 为 c2）；记录 P(a, c1)、P(b, c2) | ① `status --format json`；② `status`（文本） | ① `release_debt.count=2`、`slugs=["a","b"]`、`release_commit=null`、`head` 为 c2、`platform` 为当前平台，`release_debt_reason=null`；② 文本有一行提醒，含提案数 2、`a`、`b`、「尚无发布级通过记录」与 `openlogos verify --release`；退出码 0 |
| UT-S11-118 | 分层开启、发布级通过覆盖了部分提案；全部覆盖时的文字 | §2.118.8、EX-11.30、AC-LAYERED-LITE-12、13 | 夹具 RD，完整档（`{"enabled":true}`）；分两臂：① 提交 c1→c2→c3，记录 P(a, c1)、REL(c2, PASS)、P(b, c3)；② 提交 c1→c2，记录 P(a, c1)、REL(c2, PASS) | 每臂 `status --format json` 与 `status`（文本） | ① `release_commit` 为 c2、`count=1`、`slugs=["b"]`；文本提醒含 `b` 与 c2 的短提交号；② `count=0`、`slugs=[]`；文本写明当前代码线上的提案都已被发布级验收覆盖 |
| UT-S11-119 | 不是 git 仓库时不给计数，status 其余内容不受影响 | §2.118.8、EX-11.29、AC-LAYERED-LITE-12 | 夹具 RD 的项目内容复制到没有 `.git` 的一次性目录，分层已开启 | ① `status --format json`；② `status`（文本） | ① `release_debt=null`、`release_debt_reason="not_git_repository"`；`phases` 等既有字段照常输出；② 文本写明无法计算及原因；两次退出码 0 |
| UT-S11-120 | 取值与 `layered status` 相同；命令只读 | §2.118.8、§2.118.9、EX-11.31、AC-LAYERED-LITE-13 | UT-S11-118 ① 的项目，另有一条不在当前代码线上的记录 P(x, 本地不存在的提交号)；记录项目内全部文件（含验收历史目录）的清单与摘要 | ① `status --format json`；② `layered status --format json`；③ 再次记录文件清单与摘要 | ①② 的 `release_debt` 对象逐字段相同（`unattributed=["x"]`、`slugs=["b"]`），`release_debt_reason` 都为 `null`；③ 与执行前逐项相同 |

### 场景测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| ST-S11-55 | 端到端：提案通过后 status 给出提醒，发布级通过后消除 | Step 1～7、EX-11.28、EX-11.30、AC-LAYERED-LITE-13 | 真实 CLI；同 `core-S13-test-cases.md` 夹具 LV-rel 的项目（可执行发布级验收），简易档已开启并提交；活跃提案新增一条用例并已 merge，测试入口按清单执行 | ① `openlogos status --format json`；② `openlogos verify --format json`；③ `openlogos status --format json` 与 `openlogos status`；④ 提交全部改动并归档提案；⑤ `openlogos verify --release --format json`；⑥ `openlogos status --format json` | ① `release_debt.count=0`、`release_commit=null`；② `gate.result="PASS"`；③ `release_debt.count=1`，`slugs` 恰为该提案，文本有一行提醒并含 `openlogos verify --release`；⑤ 发布级 PASS；⑥ `release_debt.count=0`，`release_commit` 为 ⑤ 的提交；各步退出码不受提醒影响 |

### 覆盖度校验

- 分层未开启时零变化：UT-S11-116。
- 提醒的取值与文字（没有依据记录、部分覆盖、全部覆盖）：UT-S11-117、UT-S11-118、ST-S11-55。
- 无法计算：UT-S11-119。
- 与 `layered status` 同一份计算、只读：UT-S11-120。
- EX-11.27：UT-S11-116；EX-11.28：UT-S11-117、ST-S11-55；EX-11.29：UT-S11-119；EX-11.30：UT-S11-118、ST-S11-55；EX-11.31：UT-S11-120。
- AC-LAYERED-LITE-12：UT-S11-117～UT-S11-119；AC-LAYERED-LITE-13：UT-S11-116～UT-S11-118、UT-S11-120、ST-S11-55。

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记；不限平台；只需要 node、git 与本仓已构建的 CLI。
- 单元测试的历史记录直接写入一次性项目的中央索引，提交图用真实的 git 提交建立；ST-S11-55 执行真实的 `openlogos verify`、`openlogos verify --release`、`openlogos archive` 与 `openlogos status`。
- 结论读 `--format json` 的字段；文本只核对用例写明的片段。
- 一次性目录在用例结束时删除；用例不读写本仓的配置文件、验收历史与活跃提案。
