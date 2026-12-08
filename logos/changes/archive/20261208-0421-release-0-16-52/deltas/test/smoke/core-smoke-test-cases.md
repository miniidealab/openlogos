## ADDED — OpenLogos 0.16.52 公开发布 smoke（SMOKE-core-468～474）

本组核验 npm registry、`v0.16.52` 注释 tag、GitHub Release 与 Cloudflare Pages 官网是否同源，并用 registry 安装的 CLI 验证 0.16.23～0.16.51 并入的公开能力。判据沿用 SMOKE-core-328～333；版本与发布提交从 `logos/resources/verify/deployment-report.md` 标题含 `release-0-16-52` 的发布记录节读取 `public_release_version` 与 `public_release_commit`，并与 `v<V>` 核对。V 规划为 0.16.52；改用其他版本须经用户决定并修订提案（release-0-16-52 决策 C10），本组不自行前滚。来源：部署方案「OpenLogos 0.16.52 公开发布（release-0-16-52）」，提案决策 C02、C07、C12。

### 一、冒烟测试用例

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-468 | Registry 身份与 provenance | 发布记录有 V 和完整提交号；对应 tag 的 publish.yml run 中 publish job 为 success | 查询 `npm view @miniidealab/openlogos dist-tags --json` 与 `@<V>` 的 `version`、`gitHead`、`dist.integrity`、`dist.attestations`；读取 provenance；下载并解包 registry tarball；逐个查询 0.16.23～0.16.51 | `latest=V`，`old` 与部署前冻结值一致；provenance 的源码引用为本仓 `refs/tags/v<V>`、提交等于发布记录，有 `gitHead` 时一致；tarball 符合 registry integrity，包版本与 asset manifest 为 V 且自洽，包含 `dist/commands/layered.js`、`dist/commands/select-tests.js`、`dist/commands/accept.js`、`dist/commands/verify-release.js` 与 `dist/lib/branch-integrate.js`，并按 SMOKE-core-04 的原断言包含插件模板；0.16.23～0.16.51 均为 E404；留存 SHA-256 供 SMOKE-core-472 核对 | 身份、散列或制品不符记 fail，停止放行，按部署方案处理；网络错误时记录缺失项 |
| SMOKE-core-469 | 注释 tag 携带发布级证据，同一 run 的三个 job 均成功 | 本仓检出可读到 `v<V>`；`gh` 已认证 | 读取 `git cat-file -t refs/tags/v<V>` 与 tag 说明；以本仓 `node scripts/release-gate.mjs check-tag --tag v<V> --commit <发布提交>` 复核；查询该 tag 触发的 publish.yml run 及其 job 结论 | tag 类型为注释 tag，指向发布记录的提交；说明中嵌入的运行记录 `commit.head` 等于该提交、平台为 `scripts/repo-release-policy.json` 的 `release_platform`、结论为 PASS，`check-tag` 退出 0；同一 run 中 publish、windows-latest 与分发 job 均为 success（允许经同一 run 内重试达成），没有本机补做官网的记录被当作成功证据 | 轻量 tag、证据缺失或不属于该提交记 fail；job 未全部 success 记 fail，按部署方案「发布监视与失败处置」处理 |
| SMOKE-core-470 | macOS registry 隔离安装态功能验收 | SMOKE-core-468 已取得 registry 版本与制品身份；宿主机具备 node、npm 与 git | 在一次性 prefix 从 registry 安装 `@miniidealab/openlogos@<V>`，核对入口 realpath 与 `--version`；从该入口执行下文第二节的六个夹具（含按 SMOKE-core-02 原断言执行的 `init --ai-tool all`） | 入口位于隔离安装包内，`--version` 等于 V（SMOKE-core-01 原断言）；六个夹具的断言全部成立 | 任一能力断言失败记 fail，留存该夹具的退出码与 JSON 摘要 |
| SMOKE-core-471 | Linux registry 隔离安装态功能验收 | SMOKE-core-468 已取得 registry 版本与制品身份；docker 可启动 `node:20` | 在一次性 Linux 容器内以非 root 用户从 registry 把同一 V 装到临时 prefix，按 SMOKE-core-470 执行六个夹具 | uid 非 0；入口与版本同 SMOKE-core-470，各夹具行为一致；留存镜像摘要、uid 与各子步骤退出码 | Docker 或镜像不可用记显式 skip；可执行但安装或功能断言失败记 fail |
| SMOKE-core-472 | GitHub Release 与 registry 同源 | SMOKE-core-468 已取得 tarball SHA-256；`gh` 已认证 | 读取 `v<V>` Release、仓库 latest Release 与 tag 指向；下载 Release 的 CLI tarball；按 publish.yml 规则从该 tag 提取 V 的 CHANGELOG 节 | Release 为公开正式版，最新 tag 为 `v<V>`；tag 提交等于发布记录，唯一 CLI tarball 的 SHA-256 等于 registry；正文去掉首尾空白后与同一 CHANGELOG 节相同，含从 0.16.22 升级的指引，没有「未发布到 npm」 | 缺 Release 或附件时按部署方案在原 run 中重试分发；同源性不符记 fail，停止放行 |
| SMOKE-core-473 | 官网 latest 与英文摘要 | 原 publish.yml run 的分发 job 已 success | 对生产站点 `https://openlogos.ai`（不使用本地构建或本地预览）HTTP GET 首页、英文 `/releases` 与中文 `/zh/releases`，并按 SMOKE-core-07、08、15 的原断言检查双语摘要、首页最近发布入口可跳转 `/releases` 且非 404、latest 与 tag 版本一致；与 tag 内 `website/src/data/release-summaries-en.mjs` 的 V 条目及 Release 链接核对 | HTTP 200；首页最近发布与中英文发布页的最新版本均为 V；英文页呈现 V 的英文摘要并指向 `v<V>` Release；0.16.23～0.16.51 的本机发布号没有被列为公开发布 | 保留 HTTP 结果与摘录；错版、缺摘要或错链记 fail，按部署方案处理 |
| SMOKE-core-474 | 官网中英文新页、修订页与侧边栏 | 同 SMOKE-core-473；tag 内含提案指定的官网文档 | 对生产站点 `https://openlogos.ai` 以 HTTP GET 读取第三节列出的双语路由，并按 SMOKE-core-21 的原断言检查 `/zh`、`/zh/getting-started`、`/zh/cli` 与语言切换器；核对各语言侧边栏链接，以及发布 tag 中对应页面的关键内容 | 中英文路由均返回 200；侧边栏指向同语言、同主题页面；关键命令、配置键与错误码与 V 的 tag 文档一致 | 404、错链、缺关键内容或语言错配记 fail；只涉及文档时按部署方案「回滚（档 D）」的官网修正路径处理 |

### 二、隔离安装态夹具（SMOKE-core-470、471）

- 每组夹具使用独立临时项目，所有 CLI 调用都指向隔离 prefix 的绝对入口。
- 指定 JSON 输出的步骤，先核对退出码与输出通道，再解析信封。
- Git 夹具只使用本地提交，不联网。
- 夹具不执行人工专用命令 `openlogos accept` 与 `openlogos approve`。

1. **分层验收只读自检**：在一次性目录执行 `init <名称> --locale zh --ai-tool other`，进入项目后执行 `layered status --format json`。断言：
   - 退出 0；
   - `data.config.enabled=false`，`data.config.shared_paths_source` 为 `default` 或 `config`；
   - `data.managed_assets` 含 `ok` 与 `sync_stamp`；
   - 项目全部文件前后 SHA-256 一致（只读）。
2. **按清单选测试文件**：在夹具 1 的项目中，把 `sourceRoots.test` 设为 `tests`，写入 `tests/a.test.ts`（含 `UT-S01-01`）与 `tests/b.test.ts`（含 `UT-S01-02`）。设置 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS='["UT-S01-01"]'`，执行 `select-tests --include 'tests/**/*.test.ts' --format json`。断言：
   - 退出 0，stdout 只有一行 JSON；
   - `data.narrowed=true`、`data.eligible_ids=["UT-S01-01"]`、`data.files=["tests/a.test.ts"]`、`data.missing_ids=[]`；
   - 不设置该变量再执行一次，`data.narrowed=false`、`data.reason=no_eligible_list`。
3. **发布级结论查询与部署门禁**：在单独的已 `init` 且已提交的 Git 夹具中写入登记表：test 为 `deploy.mode: script`；prod 为 `deploy.mode: script`，脚本只在夹具内写一个标记文件，且写有 `require_release_pass: true`。依次执行：
   - `verify --release --check --format json`：`data.valid=false`、`data.reason=no_conclusive_run`、`data.commit` 等于 HEAD 的 40 位提交、`data.platform` 为 `<process.platform>-<process.arch>`；
   - `env show prod --format json`：`data.require_release_pass=true`；
   - `deploy --env prod --ref HEAD --format json`：以 `DEPLOY_RELEASE_UNVERIFIED` 拒绝，`error.details.reason=no_conclusive_run`；标记文件不存在，账本没有新增 deploy 记录。
4. **分支合入的来源检查**：在单独的已 `init` 的 Git 夹具中，从 `main` 分出 `p/x` 并提交一个不含归档提案的改动，回到 `main` 执行 `branch integrate p/x --format json`。断言：
   - 以 `BRANCH_SOURCE_NOT_INTEGRABLE` 拒绝，`error.details.reason=no-archived-proposal`；
   - `main` 的 HEAD 不变，不存在 `MERGE_HEAD`，工作区干净。
5. **命令清单**：执行 `--help`，输出列出 `accept`、`layered`、`select-tests`，以及 `verify` 的 `--release` 与 `--release --check`。执行 `branch` 的用法提示（不带子命令），输出含 `integrate`。只核对文本片段，不以退出码判定。
6. **初始化全部工具资产**（SMOKE-core-02 原断言）：在一次性目录用隔离入口执行 `init smoke --locale zh --ai-tool all`。断言退出 0，生成 `logos/` 与各工具资产，`logos/resources/reference/` 下存在 `requirement/`、`todolist/`、`code/`、`image/`、`temp/`、`note/` 六个子目录。做法同 `scripts/smoke-public-release-0-16-7.js` 的「SMOKE-core-02 口径」，但入口为 registry 安装态。

### 三、官网路由与复用用例

下表列出的英文路由及其 `/zh/` 对应路径都要覆盖。检查正文与侧边栏的实际链接；关键内容以发布 tag 中该语言的页面为比对基准，允许 HTML 转义。

| 路由 | 内容证据 |
|---|---|
| `/cli/accept/` | `openlogos accept`、`--deploy`、`--case`、仅限人工执行 |
| `/cli/layered/` | `layered status`、`layered enable --lite`、`layered disable` |
| `/cli/select-tests/` | `select-tests`、`--include`、`OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` |
| `/cli/verify/` | `verify --release`、`--release --check` |
| `/cli/deploy/` | `require_release_pass`、`DEPLOY_RELEASE_UNVERIFIED` |
| `/cli/branch/` | `branch integrate`、`--expect-proposal`、`--abort-on-conflict` |
| `/specs/environments/` | `require_release_pass`、`manual_acceptance`、`OPENLOGOS_EXTERNAL_ENVIRONMENTS` |

复用既有通用用例的**断言**，在本轮必过的新 ID 内逐项执行（delta-r1 F2）：

- SMOKE-core-01、02：在 SMOKE-core-470、471 内，以 registry 安装入口执行 `--version` 与夹具 6 的 `init --ai-tool all`。
- SMOKE-core-04：在 SMOKE-core-468 内，检查解包的 registry 制品。
- SMOKE-core-07、08、15：在 SMOKE-core-473 内，检查生产站点的双语发布页与首页。
- SMOKE-core-21：在 SMOKE-core-474 内，检查生产站点的中文路由与语言切换器。

这些复用 ID 沿用原定义与原有结果归属，由其原 runner 记账：原 runner 安装的是从本地 `cli/` 重新打的包、检查的是本地构建的站点，所以它们的 PASS 不作为本次公网发布的验收依据。本次公网验收只认 SMOKE-core-468～474。

### 四、执行边界与自动化证据

- **runner 与窗口**：新 runner 为 `scripts/smoke-public-release-0-16-52.js`，由既有 `scripts/run-smoke.js` 发现，显式分派 SMOKE-core-468～474。窗口为活跃提案 `release-0-16-52` 或 `OPENLOGOS_PR1652_SMOKE=1`，本 runner 自有的环境变量统一用 `OPENLOGOS_PR1652_` 前缀。窗口外按既有留痕机制为本组用例写 skip。
- **只读与隔离**：
  - 公网只读：查询 registry、下载临时 tarball、查询与下载 GitHub Release、HTTP GET；本仓 tag 只读，不创建、不推送 tag。
  - 宿主安装只用一次性 prefix，容器用 `--rm`；夹具、临时发布目录与账本随用例清理。
  - 本机 npm 全局切换、prod 账本记账与所有公网写入均属于部署方案。
  - 子进程隔离继承的 `OPENLOGOS_DEPLOY_*`、`OPENLOGOS_SMOKE_ENV`、`OPENLOGOS_SMOKE_RESULT_PATH` 与 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`，各夹具只用自己的运行路径。
- **缺口与 skip**：Docker 不可用、网络不可达、缺少 `gh` 认证或缺发布记录时，相关用例写显式 skip 并记录缺失项。这类缺口可以补齐，不标记 `platform-unavailable`。本组任一用例未通过，不得作为 `SMOKE_PASS` 的放行证据。窗口外的其他提案 runner 仍按各自契约记账。
- **reporter**：每个 owned ID 向 smoke reporter 写一条结果，含 `id`、`status`、`timestamp`、`duration_ms`、`environment`，以及证据或缺失项。正式运行的 pass / fail 带 `target_environment=prod`（取自 `OPENLOGOS_SMOKE_ENV`），skip 行省略该字段。
- **证据**：按用例记录 V、tag 提交号、tag 说明中运行记录的 `run_id`、publish.yml run ID 与各 job 结论、tarball 散列、子进程退出码与信封摘要、容器身份，或 HTTP 状态与页面摘录。
- **覆盖与自测**：覆盖预检确认 SMOKE-core-468～474 均有 runner。runner 的隔离自测不访问网络、docker 或 gh，用替身与本地夹具验证通过、失败与显式 skip 三种行为。自测须包含反例：本地包正常、registry 安装态缺少工具资产或 Reference 子目录时，SMOKE-core-470 判 fail；站点替身只在本地预览地址返回正确页面、生产地址返回旧版本时，SMOKE-core-473 判 fail（delta-r1 F2）。
- **追溯**：部署方案「OpenLogos 0.16.52 公开发布（release-0-16-52）」，提案 C02、C07、C10、C12。安装态夹具对应 S13（发布级结论查询、按清单选测试文件、分层验收自检）、S43（发布级门禁）、S44（分支合入来源检查）；tag 证据对应 S43 Step 12 与 `core-S43-test-cases.md` UT-S43-30。
