# 实现任务

## [delta] 规格变更
- [x] 产出 `deltas/prd/2-product-design/1-feature-specs/core-01-feature-specs.md` — MODIFIED §2.116.8「本仓的接入（C02）」：「固定提交」条写明过门可用版本通道（无活跃提案），或唯一活跃提案的提案通道（channel 为 proposal、mode 为 agent、slug 等于 guard 的 activeChange）；`release-gate.mjs tag` 对两种未决记录同样核对环境、`ref_requested` 与发布级 PASS（C12）。
- [x] 产出 `deltas/test/core-S43-test-cases.md` — 新增 UT-S43-30：一次性副本已 apply，活跃提案 P 处于 ready-to-deploy，提交 X 有发布级 PASS；`openlogos deploy --env prod` 得提案通道未决记录后 `release-gate.mjs tag --commit X` 生成可被 `check-tag` 判 PASS 的注释 tag；拒绝情形——未决记录 slug 与 guard 不一致、guard 缺失或无法解析、mode 不是 agent、`ref_requested` 不是 X，均非零退出、不创建 tag。UT-S43-27 不改。
- [x] 产出 `deltas/prd/3-technical-plan/3-deployment/core-01-deployment-plan.md` — 追加「OpenLogos 0.16.52 公开发布（release-0-16-52）」，在「本仓 prod 发布（release-gate-and-shared-coverage）」七步之内写本次差异，包括：
  - MODIFIED「本仓 prod 发布（release-gate-and-shared-coverage）> 发布步骤」第 1、4 步：第 1 步「没有活跃提案，或唯一活跃提案即本次发布提案且处于 ready-to-deploy」；第 4 步「版本通道（无活跃提案）或提案通道（发布提案内）过门」，其余步骤原样保留（C12）；
  - 部署目标与授权边界（C01～C04、C10）；
  - 目标版本固定 0.16.52、回滚目标 0.16.22，0.16.23～0.16.51 只在本机全局发布的说明；
  - 发布前冻结事实；
  - 提案通道代替「无活跃提案 + 版本通道」（C05）；
  - 顺序与 master 快进（C06）；
  - 推 tag 前门 ①～④，其中门 ② 为 Linux 干净克隆全量 npm test，并核对包内含 `dist/commands/layered.js`、`select-tests.js`、`accept.js` 与 `dist/lib/branch-integrate.js`；
  - `verify --release` 与 `deploy --env prod` 过门、`release-gate.mjs tag` 与推送 tag、监视 publish.yml；
  - 失败处置按通用节「失败处置」三分支（C06）：0.16.52 确认未发布时 `--result failed` 结束、保留 tag 与证据、停下等用户选定新版本号；已发布只是下游失败时在原 run 中重试失败的 Windows 或分发 job、不在本机补做官网；成功判据为同一 run 的 publish、windows-latest 与分发 job 全部 success；档 D 为 dist-tag 与 deprecate、须用户确认；
  - 发布后同步 releases.json、部署报告、`--complete`、本机全局切换（C11）；
  - 验收历史只按具体文件 `git add -f` 纳入本提案自己的记录（提案级 verify、verify --release、smoke 各自的 run_id），不整目录暂存；部署记录要求。
- [x] 产出 `deltas/test/smoke/core-smoke-test-cases.md` — 追加「OpenLogos 0.16.52 公开发布 smoke」一节，自 SMOKE-core-468 起连续编号，覆盖：
  - registry 发布身份与 provenance；
  - v0.16.52 注释 tag 指向发布 SHA 且携带发布级运行记录；
  - GitHub Release 与 registry 同源；
  - macOS registry 隔离安装态下本次公开能力可用：`layered status`、`select-tests`、`verify --release --check`、`branch integrate` 的拒绝路径、命令清单列出 `accept`（不执行人工专用命令）、`env show` 的 `require_release_pass` 与部署门禁；
  - Linux 容器内 registry 安装态；
  - 官网 latest 与 0.16.52 英文摘要；
  - 官网中英文新页可达且内容与发布版本一致；
  - 复用通用安装态用例；
  - 执行边界：窗口、`OPENLOGOS_PR1652_` 前缀，docker、网络或 gh 认证缺失时显式 skip；
  - 追溯与自动化证据要求。

- [x] 产出 `deltas/test/core-S08-test-cases.md`（门③ 修订，用户 2026-12-08 选择「本提案内修完再发布」）— MODIFIED「sync 按封闭表迁移 Claude hook 与 Git Bash 前提提示测试用例 > 场景测试」：ST-S08-45 ① 的 `ProgramFiles` 改由 node 预加载脚本在 CLI 进程启动后设为空临时目录（Windows 在进程启动时按位数重设该变量，父进程传入不生效），并先断言隐去条件成立；ST-S08-44 与 ② 不变。

## [code] 代码实现

- [x] 切片1：发布提案内经提案通道打 tag（C12）——scripts/release-gate.mjs 的 tag 在现有版本通道之外，受理 prod 未决记录 channel=proposal、mode=agent、slug 非空且等于 logos/.openlogos-guard 的 activeChange 的情形；环境、ref_requested 等于要打 tag 的 SHA、发布平台上的发布级 PASS 三项核对不变；未决记录缺失或无法解析、通道不是这两种、guard 缺失或无法解析或 activeChange 不一致、mode 不是 agent、ref_requested 不一致时，非零退出、不创建 tag，提示写明两种合法通道（功能规格 §2.116.8「固定提交」、部署方案「本仓 prod 发布」发布步骤第 1、4、5、7 步）；RELEASING.md 发布前检查清单的第 1、4、5、7 步同步；cli/test/s43-release-entries.test.ts 新增 UT-S43-30 + reporter（scenario_id=S43）：复用既有副本构造，副本内发布平台为当前测试平台、测试命令为最小结果写入程序；按宿主生成指向本次构建产物的启动器（POSIX 为无扩展名 openlogos，Windows 为 openlogos.cmd），调用日志记录全部参数，PATH 用 path.delimiter 拼接；只对 ③ 断言日志新增行含 verify --release --check --commit <X>，⑨ 的 check-tag 只断言退出 0。UT-S43-27 等版本通道用例保持通过。删后续自检：不依赖切片2；只做本片时提案通道的过门、打 tag、check-tag 与 --complete 写 DEPLOY_DONE 端到端可观察，UT-S43-30 可独立过本片 checkpoint（覆盖 UT-S43-30）
- [x] 切片2：0.16.52 公开发布制品、官网双语文档与公开发布 smoke runner——升版：node cli/scripts/bump-version.mjs 0.16.52，一次更新 cli/package.json、lockfile 根包、插件 manifest、asset-manifest 与候选/回滚常量，禁止手改；断言具体版本号的既有用例随升版更新期望值；CHANGELOG 新增 ## [0.16.52] 公开发布条目：面向从 0.16.22 升级的用户，汇总 0.16.23～0.16.51 的 Added / Changed / Fixed 与升级提示，含「从 0.16.22 升级」指引；## [0.16.23]～## [0.16.51] 只在首行补「内容并入 0.16.52」；website/src/data/release-summaries-en.mjs 新增 '0.16.52'；官网中英文文档：新增 cli 页 accept、layered、select-tests；修订提案「变更范围」所列命令页、规范页（environments 写 require_release_pass、manual_acceptance、OPENLOGOS_EXTERNAL_ENVIRONMENTS）、Skill 页与侧边栏；最终清单按 openlogos --help 与 CHANGELOG 逐节复核，事实来源按决策 C09；公开发布 smoke runner scripts/smoke-public-release-0-16-52.js，实现 SMOKE-core-468～474：由既有 scripts/run-smoke.js 发现；窗口为活跃提案 release-0-16-52 或 OPENLOGOS_PR1652_SMOKE=1，环境变量统一 OPENLOGOS_PR1652_ 前缀；向 smoke-results.jsonl 写 reporter 记录；470/471 在 registry 安装入口内执行六个夹具（含 init --ai-tool all），不执行 accept/approve；473/474 只访问生产站点 https://openlogos.ai；docker、网络、gh 缺失时显式 skip；runner 隔离自测（不联网、不用 docker 与 gh），覆盖通过、失败、显式 skip，以及两个反例：本地包正常但 registry 安装态缺资产时 470 判 fail；生产地址返回旧版本时 473 判 fail；完成后跑 smoke 覆盖预检、cli 的 lint / tsc / build 与官网构建；正式公网 smoke 在部署后取证；六维评分 9（影响 2、复杂度 1、契约 1、测试矩阵 2、风险 2、不确定性 1）；删后续自检：本片是最后一片，不依赖切片1，切片1也不依赖本片。升版、CHANGELOG 与官网文档没有自己的测试 ID，不能单独成片；runner 的 SMOKE-core-472～474 又要核对同一 tag 里的 CHANGELOG 节、英文摘要与官网新页，所以与 runner 合为一片。本地构建、runner 隔离自测与覆盖预检不依赖公网发布，本片可独立过 checkpoint（覆盖 SMOKE-core-468、SMOKE-core-469、SMOKE-core-470、SMOKE-core-471、SMOKE-core-472、SMOKE-core-473、SMOKE-core-474）
- [x] 切片3：门③ Windows 回归修订（用户 2026-12-08 选择「本提案内修完再发布」）——cli/test/git-bash-prerequisite.test.ts 的 ST-S08-45 按修订后的规格以 node --require 预加载脚本在 CLI 进程启动后把 ProgramFiles 设为空临时目录（Windows 在进程启动时按位数重设该变量，父进程传入无效），先断言隐去条件成立，再运行真实 openlogos sync，② 不变；cli/test/s19-windows-public-upgrade.test.ts 的 ST-S19-35/36 稀疏检出加入 scripts、各步之间让出事件循环、超时放宽；test:windows 加 --no-file-parallelism；随同修复门③ 暴露的既有用例在 CI 上的环境依赖（S13 夹具隔离外层 OPENLOGOS_VERIFY_*、UT-S13-311 改由 git 记录器模拟失败、CI 与 publish.yml 测试检出取完整历史、慢用例分段让出事件循环），断言不变。删后续自检：本片只改测试与 CI 配置，不依赖切片1、2，切片1、2 也不依赖本片；ST-S08-45 只在 windows-latest 执行，非 Windows 平台显式跳过、不写 pass（覆盖 ST-S08-45）

## [deploy] 公开发布、官网文档上线与本机全局切换
- [x] 冻结发布前事实，并补齐发布提交：
  - 记录 npm `dist-tags`（预期 latest=0.16.22）、`@0.16.52` 为 E404、`origin/master` 与本地 HEAD 及超前提交数、远端 `v0.16.*` tag；
  - 记录本机全局入口 realpath 与 `--version`（预期本地构建的 0.16.51）、`openlogos env show prod --format json`；
  - 把当前全局 0.16.51 打包为回滚制品并记录 SHA-256；
  - 确认规格、代码与验收报告均已提交、工作区干净，取得发布 SHA，此后不再改动工作区。
- [x] 门 ① 本地全绿：
  - `cd cli && npm run lint && npx tsc --noEmit && npm run build`；
  - 官网在满足构建前提的环境中 `cd website && npm ci && npm run build` 可构建；
  - `node scripts/release-gate.mjs apply` 与 `preflight` 通过。
- [x] 门 ② Linux 干净克隆预演：
  - 环境为 docker `node:20`、非 root，具备 sqlite3、cc、可执行的 python3 与 pytest；先在容器内以该非 root 用户克隆并检出发布 SHA，再在仓库根运行 `node scripts/check-pytest-available.mjs` 确认（proposal-r2 F4）；
  - 按 publish.yml 同序执行 `npm ci` → 全量 `npm test` → `npm run build` → 版本 / plugin / CHANGELOG 一致性校验 → `npm pack`，核对包内新命令产物与 asset-manifest 自洽；
  - 另跑 `npm run lint` 与 `npx tsc --noEmit`；docker `node:22.12.0` 中官网可构建；
  - 任一失败不推送。
  - 首次预演（发布 SHA 88f47bee）失败后的修复（用户 2026-12-07 授权在本提案内修）：过期基线 UT-S35-21（违规码 60 → 61，#35）、UT-S39-85（`delta_heading_too_deep` 修复提示改为从 `whole-file-marker` 取协议后缀，不复述字面量）、ST-S11-49（#30 改 guard-check 后以采集开关重建基线，只有 `guard_check_sha256` 变化）；UT-S13-311 第 ④ 步的 git 配置错误只注入 `cat-file` 调用（git 2.39 的 `rev-parse` 也校验该配置）；30 个 smoke runner 给子进程 stdin 加错误处理（子进程先退出时 `EPIPE` 成为未处理错误，使 vitest 非零退出并挂住）；预演镜像补 JDK 17、Maven 与 Gradle 8.14.3（对齐 `verify.requirements` 与 CI）。修复后取新的发布 SHA，门 ①、门 ② 与发布级验收在新 SHA 上重跑。
- [x] 门 ③ 推送 master 并等 CI：
  - 把本地 master 快进到发布 SHA 并推送 master；
  - 等待 GitHub CI 的 Lint & Test 与 Windows regression 均 success，任一失败不推 tag。
  - 首次推送（afdb889e，CI run 48014600758）后的修复（用户 2026-12-07 授权一镜到底）：Windows regression 失败三处——ST-S19-35/36 升级夹具稀疏检出缺 `scripts`（#31 起 build 需仓库根 `scripts/build-plugin-skills.sh`），UT-S09-598 等整组同步执行超过 vitest 60 秒 RPC 超时（改为每条输入前让出事件循环），ST-S08-45 Git Bash 检查在 windows-latest 上未输出警告（先附诊断取证）；本机 `verify --release` 失败两条 UT-S13-104、ST-S13-30——S13 夹具把外层 verify 注入的 `OPENLOGOS_VERIFY_MODULES=core` 传给嵌套 CLI（改为隔离时去掉 `OPENLOGOS_VERIFY_*`）。修复提交 5800fa91，门 ①、门 ② 与发布级验收在最终发布 SHA 上重跑。
  - 第二轮（5800fa91 / a78490f9）：Linux CI 失败 UT-S09-584（浅克隆取不到固定提交 1c8f6531，CI 与 publish.yml 检出改 fetch-depth: 0）、UT-S13-311（git 2.56 的 cat-file 不再校验该配置，改由记录器模拟 128 退出）与 onTaskUpdate 超时（UT-S13-369 等慢用例分段让出事件循环），修复提交 a78490f9；a78490f9 门② 全绿。Windows 仍失败：ST-S08-45 诊断表明 Windows 在子进程启动时按位数重设 `ProgramFiles`，规格要求的「`ProgramFiles` 指向空临时目录」在真实 Windows 上不可实现（子进程读到 `C:\Program Files`，命中 runner 预装的 Git）；ST-S19-36 在 12 个文件并发下同步执行 188 秒，超过 180 秒上限并触发 onTaskUpdate 超时（0.16.22 时 7 个文件、93 秒）。待用户决定处置。
- [x] 门 ④ 以 miniidealab 账号 `gh secret list` 确认 `NPM_TOKEN`、`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 已配置（只查存在性）。
- [x] 发布级验收与过门：
  - 在发布 SHA、工作区干净时执行 `openlogos verify --release`，须 Gate PASS；
  - 执行 `openlogos deploy --env prod`（提案通道，HEAD 即发布 SHA），得到 `awaiting-agent` 与 `deploy_id`，核对未决记录 `ref_requested` 等于发布 SHA；
  - `DEPLOY_RELEASE_UNVERIFIED` 时回到 `verify --release`，不得改配置、换版本、改用 `deploy-done` 或 `--force-promote`。
- [x] 打 tag、推送并监视发布：
  - `node scripts/release-gate.mjs tag --commit <SHA> --tag v0.16.52` 创建注释 tag，推送 `git push origin v0.16.52`（不可逆）；
  - 监视 publish.yml：check-tag → npm publish → Windows 双源就绪 → GitHub Release → 官网；
  - 失败按部署方案的三个分支处置：0.16.52 确认未发布时以 `--result failed` 结束并停下等用户定新版本；已发布只是下游失败时在原 run 中重试失败的 job，不在本机执行 `deploy-website` 或 wrangler；成功判据为同一 run 的 publish、windows-latest 与分发 job 全部 success。
- [x] 发布后同步与落账：
  - 本地 `cd website && npm run generate:releases -- --strict` 更新 `website/src/data/releases.json` 并提交；
  - 以 `git add -f -- <具体文件>` 提交本提案自己的验收历史记录（verify --release 的 run_id 取自其 JSON 输出，逐个核对 slug 或 commit.head），不整目录暂存；
  - 写部署记录 `logos/resources/verify/deployment-report.md` 新一节，标题含 `release-0-16-52`，开头为 `public_release_version` / `public_release_commit` 两行；
  - 执行 `openlogos deploy --env prod --complete <deploy_id> --result done`。
- [x] 本机全局切换：
  - 从 registry 安装 `@miniidealab/openlogos@0.16.52`；
  - 新 shell 复核入口 realpath、`--version` 与包内 asset-manifest 同源 0.16.52，复核随包 guard 模板与本仓托管副本 SHA-256；
  - 失败时以绝对路径回装 0.16.51 回滚制品。
