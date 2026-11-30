# 变更提案：release-gate-and-shared-coverage

> module: core | created: 2026-11-29

## 变更原因
来源：Team #12、#13，都是提案 shared-path-declared-coverage（0.16.33）有意留下的后续工作。

- **#12 发布级验收没有守门**：0.16.33 起，分层验收中共享文件与验收配置的改动在提案级不再扩大到全量，全量回归只由发布级验收（`openlogos verify --release`）承担。但发布级验收既不是部署前置，也没有调度：本仓至今没有任何一次发布级运行（`logos/resources/verify/history/` 中没有 release 级记录），而生产已部署过 5 次（账本 `kind=deploy`、`environment=prod`）。提案级漏掉的回归可以一路进入生产。
- **#13 本仓的共享路径清单名不副实**：本仓 `verify.layered.shared_paths` 是一份自定义字符串清单（根 `package-lock.json` 与 `website/**`、`examples/**` 下的依赖清单与锁文件），没有覆盖声明，0.16.33 之后改这些文件只给 `layered_shared_change_unverified` 警告。核对后：本仓 verify 只执行 `cd cli && npm test`，没有任何用例读取这些文件；根 `package-lock.json` 是早期遗留（记录 `cli` 0.6.6 为 extraneous，仓库根没有 `package.json`）。而真正影响全部 CLI 用例的 `cli/package.json`、`cli/package-lock.json` 不在清单中。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - 发布级结论的判定：`cli/src/commands/verify-release.ts` 的 `evaluateReleaseCheck(runs, commit, platform)` 已实现「某提交在某平台上有无有效的发布级结论」，`openlogos verify --release --check --commit` 即调用它。直接复用，不另写判据。
  - 部署前的门禁：`spec/environments.md` §12（晋级检查、审批检查、锁外检查加锁内复核、`deploy-done` 对受门环境拒绝、`--auto` 硬停点、guard 对已配置门禁的登记表的保护）。新检查作为第三种门禁挂在同一位置、沿用同一套规则，不新建通道。
  - 覆盖声明：0.16.33 已提供 `{path, covered_by}`。本仓的问题不在机制，而在清单内容，所以 #13 只改配置。
- 为什么不能更小：
  - 只在文档里要求「部署前先跑发布级验收」——没有执行点，0.16.33 之后的现状就是这样，无人执行。
  - 只做 CLI 能力、不给本仓 prod 配置——本仓 prod 没有 `deploy` 字段，门禁字段在其上不合法，#12 要堵的口子仍然开着。
  - 只在 `openlogos deploy` 上加门——本仓 npm 发布由推送 tag 触发 `publish.yml`，官网另有 `website` 的 `npm run deploy`，两条实际入口都不经过 CLI；门必须装进这两条入口（proposal-r1 F1）。
  - 只依赖 `publish.yml` 已有的 `npm ci` + `npm test`——它不核对规格中每条用例都有结果（规格在被忽略的 `logos/` 下，CI 读不到），也不在 macOS 上运行；用户比较两者差异后选择启用（U01 选 B）。
  - #13 只补覆盖声明——这些路径没有任何场景能覆盖，写出的声明不会验证到它们，只会多跑无关用例。
- 本提案主动砍掉的：
  - 越过开关（类似 `--force-promote`）：先不提供；紧急情况下补跑一次发布级验收即可满足门禁，需要时另行立案。
  - 发布级验收的定时调度、CI 中执行发布级验收：只解决「跑没跑」，不解决「部署前有没有」；本提案只做部署前置。
  - 跨平台的结论互认：沿用 `--check` 的口径，只认部署所在平台的结论。
  - 按字段判断 `package.json` 改动（只改 `version` 不算）：属于共享路径机制的扩展，与本仓配置无关。
  - 删除根目录遗留的 `package-lock.json`：与验收范围无关，可随手另做。

## 变更类型
需求级（#12 新增一项部署门禁，改变受门环境的部署行为与 `--auto` 的硬停点；#13 是本仓验收配置调整，随实现切片直接修改）

## 变更范围
- 影响的需求文档：`core-01-requirements.md` 新增「S43 部署前要求发布级验收通过」验收补充（新前缀 AC-REL-GATE）
- 影响的功能规格：`core-01-feature-specs.md` 新增 §2.116「部署前要求发布级验收通过（release-gate-and-shared-coverage）」；规范 `spec/environments.md`（新增 §16：字段、检查、错误码、`deploy-done` 与 guard 保护范围、`--auto` 硬停点）、`spec/cli-json-output.md`（`deploy` 新错误码的 `details`，`env list` / `env show` 的门禁字段）、`spec/change-management.md`（硬红线）、`spec/pretooluse-guard.md`（门禁字段识别）、`spec/test-results.md`（发布级运行向测试命令注入 `OPENLOGOS_VERIFY_LEVEL=release`，C05）
- 影响的业务场景：S43 环境晋级与审批门（新增时序与 EX-43.15 起，含本仓两条实际发布入口的核验）；S13 验收（发布级运行的环境变量注入）；S41 环境登记表（新字段的合法性校验）、S42 部署（检查位置）、S09 guard（已配置门禁的登记表受保护）在 S43 场景中说明，不另立场景
- 影响的 API：无（CLI 命令行为与 JSON 输出见功能规格与 `spec/cli-json-output.md`）
- 影响的 DB 表：无
- 影响的编排测试：无（非 API 项目）；单元与场景测试 `core-S43-test-cases.md` 新增 UT-S43-15 起、ST-S43-05 起，`core-S13-test-cases.md` 新增 UT-S13-395 起；部署方案新增 0.16.35 节并修订本仓 prod 发布步骤，安装态 smoke 新增本次用例
- 本仓发布入口与配置（实现切片修改，规格见部署方案 delta）：`.github/workflows/publish.yml`（npm 发布前核验 tag 携带的发布级证据）、`website/package.json`（官网部署前核验）、`RELEASING.md`（发布清单）、`cli/package.json` 的 `pretest`（发布级运行先按锁文件 `npm ci`）；新增入库的 `scripts/repo-release-policy.json`（本仓 prod 门禁与共享路径的可共享声明）与 `scripts/release-gate.mjs`（应用声明、发布准备核对、生成与核验发布证据）；本机 `logos/environments.yaml` 与 `logos/logos.config.json` 由该脚本按声明应用，不直接手改

## 部署影响
- 是否需要部署：是
- 部署原因：新门禁在 CLI 中实现，需装进本机全局后，本仓与其他项目的 `openlogos deploy` 才会执行它
- 影响环境：测试（本机全局，登记表 `proposal_default_env: test`）
- 是否涉及数据迁移：否
- 是否需要回滚预案：是
- 是否需要 smoke：是

## UI/UX 变更声明

```yaml
ui_impact: false            # 本次是否触及界面（GUI 项目才有意义）
design_system_mode: generated   # generated | fallback（fallback 时须填 design_system_fallback_reason）
design_system_fallback_reason: ""
pages: []                   # 每项 {id, prototype: core-NN-<slug>.html, description}
```

## 决策澄清

```yaml
schema: openlogos/clarification@1
mode: adaptive
status: complete
impacts:
  data:
    status: none
    reason: 账本只新增 deploy 记录的一个可选字段，旧记录原样有效；不迁移
  compatibility:
    status: required
    reason: 未写新字段的项目行为逐字不变；写了新字段的环境成为受门环境，deploy-done 对其拒绝；本仓 prod 改为经 openlogos deploy（版本通道、agent 方式）发布，tag 改为附带发布级证据的注释 tag，发布步骤随之改变（C02）
  security_privacy:
    status: required
    reason: 新门禁属于 --auto 不得越过的硬停点；guard 对已配置门禁的登记表的保护须覆盖新字段，否则 AI 可经改写登记表移除门禁
  public_release:
    status: required
    reason: 本仓 prod（npm 公开发布与官网）此后要求请求提交先有本机 macOS 上的发布级验收 PASS，publish.yml 与官网部署脚本在首次外部写入前核验，含只改官网的部署（C02）；本提案自身只部署到本机 test，不发布
  external_commitment:
    status: none
    reason: 新增字段与错误码属于登记表与 deploy 的既有扩展方式，不改变已有字段与输出的含义
decisions:
  - id: C01
    category: compatibility
    source: policy
    question: 部署前要求发布级验收通过，以什么形式、在哪里检查、能否越过
    choice: "登记表环境条目新增布尔字段 require_release_pass，与 promote_from、require_approval 同属门禁字段（只在配置了 deploy 的环境上合法，写为 true 即成为受门环境）。openlogos deploy 在 §12.5 的同一位置（锁外提前报错、锁内复核）检查：请求提交在本机平台上有有效的发布级结论且为 PASS，判据与 openlogos verify --release --check --commit 相同（evaluateReleaseCheck）。不满足时以 DEPLOY_RELEASE_UNVERIFIED 零执行、零写入结束，details 给出原因（no_conclusive_run / latest_failed / other_platform_only / other_commit_only）与需执行的命令。--rollback 不检查（回滚目标是本环境曾成功部署过的版本）。不提供越过开关；--auto 下为硬停点，AI 不得以修改登记表、换环境或改用手工部署绕过。"
    reason: "复用既有判据与门禁位置，行为与晋级检查一致；硬停点保证「全量回归由发布级验收承担」在进入受门环境前兑现"
    scope: "spec/environments.md §12、功能规格 §2.116、S43、spec/cli-json-output.md、spec/change-management.md 的硬红线；CLI 的 environments、deploy、env、guard 对门禁字段的识别与 sync 生成的指令文件"
    rejected: "检查放在 deploy-done——事后补记，部署已发生；只给警告不阻断——与 0.16.33 之后无人执行的现状相同；提供越过开关——先不做，需要时另行立案"
  - id: C02
    category: public_release
    source: policy
    question: 本仓 prod 是否启用该门禁，怎么接入，门装在哪里
    choice: "启用，并装进本仓的全部实际发布入口（proposal-r1 F1～F3、F5）。① 登记表：prod 增加 deploy（mode agent，plan_section 指向部署方案中的本仓 prod 发布节）与 require_release_pass: true。② 可共享声明入库：logos/ 不入库，因此新增入库的 scripts/repo-release-policy.json 记录 prod 门禁与共享路径清单，scripts/release-gate.mjs apply 把它应用到本机 logos/environments.yaml 与 logos/logos.config.json（两个文件都可应用时才写入；缺失则补齐，已有冲突值报错退出、不改写，从不削弱门禁；本仓旧的 11 项共享路径清单逐项相同时一次性迁移为空清单，delta-r1 F1）。③ 发布步骤（版本通道，固定 SHA）：版本文件提交后取完整 SHA；在该 SHA、工作区干净时执行 openlogos verify --release 并 PASS；执行 openlogos deploy --env prod --channel version --ref <SHA>，门禁通过后进入 awaiting-agent；node scripts/release-gate.mjs tag --commit <SHA> --tag vX.Y.Z 读取该 SHA 的发布级运行记录（openlogos verify --release --check 与 history show），在同一 SHA 上创建注释 tag，tag 说明中嵌入该运行记录；推送 tag（git push 为人类确认点）；CI 成功后以 openlogos deploy --env prod --complete <deploy_id> --result done 记账，未决记录的 ref_requested 须等于 tag 指向的 SHA。④ npm 入口：publish.yml 在 npm publish 之前新增一步，以 node scripts/release-gate.mjs check-tag 从 tag 说明取出运行记录，用构建产物中的 evaluateReleaseCheck 判定 github.sha 在声明的发布平台上为 PASS，否则失败、不发布。⑤ 官网入口：website 的 deploy 脚本改为 release-gate.mjs deploy-website --commit <SHA>：核对该 SHA 的本机发布级 PASS 后，在该 SHA 的隔离检出中构建并上传，未提交的修改不进入产物；只发布官网时同样先经 prod 过门，上传结束后以 --complete 按结果关闭未决记录（delta-r1 F2、F3）。CI 失败时按 npm 的实际发布结果恢复：未发布（含 check-tag 失败）则保留原 tag 与失败记录，以新 patch 版本取得新的 SHA、deploy_id 与 tag；已发布而下游 Windows 验证或分发失败则保留原 tag、SHA 与制品续跑同一版本未完成的任务，完成后以同一 deploy_id 记账；结果未知先核验（delta-r1 F4、delta-r2 F4）。⑥ 发布准备：node scripts/release-gate.mjs preflight 核对实际调用的全局 CLI 能识别该字段（env show prod 输出 require_release_pass: true），否则提示先升级 CLI，不开放新流程。"
    reason: "用户比较 GitHub 发布前测试与本机发布级验收后选择启用（2026-11-29，U01 选 B）：本机发布级验收另外核对规格中每条用例都有结果、并在 macOS 上运行，这两项 CI 做不到。门必须装在实际发布入口上才有效。"
    scope: "logos/environments.yaml 的 prod 条目与 logos/logos.config.json 的 shared_paths（经 scripts/release-gate.mjs apply 应用）；scripts/repo-release-policy.json、scripts/release-gate.mjs、.github/workflows/publish.yml、website/package.json、RELEASING.md；部署方案中本仓 prod 发布节"
    rejected: "只做 CLI 能力、本仓不启用（U01 选项 A）——用户选择启用；给 prod 配 mode ci——CLI 没有推送 tag 的触发与观察方式；把发布级运行记录入库供 CI 读取——证据关于提交 X，无法包含在提交 X 本身中，tag 说明是与该 SHA 绑定的最小载体"
  - id: C03
    category: compatibility
    source: policy
    question: 本仓 verify.layered.shared_paths 怎么改
    choice: "改为显式空清单 []：移除根 package-lock.json 与 website/**、examples/** 下的全部条目，不加入 cli/package.json、cli/package-lock.json。依据：本仓 verify 只执行 cd cli && npm test，没有用例读取这些文件，任何覆盖声明都验证不到它们；根 package-lock.json 是遗留文件。cli/package*.json 每次升版都会改，若加入并声明覆盖场景，每个发布提案都要多跑这些场景；依赖变化的全量回归在发布前由两处兑现：publish.yml 在 tag SHA 上按锁文件 npm ci 后执行全量 npm test，以及本机发布级运行先按锁文件 npm ci（C05）。写成空数组而不删除该键，是因为删除后会回到缺省清单（含 **/package.json），每次升版又会出现警告。"
    reason: "让清单反映真实的共享关系，消除无意义的警告；与用户「尽量少在提案里跑全量」一致。用户 2026-11-29 确认：按此建议"
    scope: "logos/logos.config.json 的 verify.layered.shared_paths（经 scripts/release-gate.mjs apply 按入库声明应用，proposal-r1 F2）；verify.layered.enabled 不变，不执行分层开关命令"
    rejected: "为这些路径填写覆盖声明——没有能覆盖它们的场景；加入 cli/package*.json 并声明 S01、S08 等——每次升版都扩大验收集合"
  - id: C04
    category: deployment
    source: policy
    question: 本提案是否部署、部署到哪个环境、怎么部署、怎么回滚、以什么为 smoke 证据
    choice: 部署到 test（登记表 proposal_default_env）；部署方式为登记表 test.deploy（mode script，scripts/deploy-local.mjs），提案通道执行 openlogos deploy --env test；回滚按已合并部署方案「本机测试环境脚本部署（scripts/deploy-local.mjs）」——脚本失败时以本次回执记录的部署前安装态为准，成功落账后显式回滚以执行时 env show test 的 previous_ref 为准（规划时观测到 test 的 current_ref 为 85b9494，即 0.16.34，仅为观测值）；smoke 证据为 logos.config.json 的 smoke.command（node scripts/run-smoke.js）经 openlogos smoke --env test 的实际运行结果
    reason: env list 的 proposal_default_env 为 test；门禁在全局 CLI 中实现
    scope: "[deploy] 段、部署方案与 smoke 用例 delta、升版 0.16.35；不含 npm publish / tag；本仓 prod 的配置改动随代码提交生效，但本提案不部署 prod"
    rejected: 不部署——本仓与其他项目用不到新门禁
  - id: C05
    category: compatibility
    source: policy
    question: 本机发布级 PASS 如何保证使用待发布提交锁文件选出的依赖（proposal-r1 F4）
    choice: "openlogos verify 在发布级运行（--release）时向测试命令注入环境变量 OPENLOGOS_VERIFY_LEVEL=release（提案级运行不注入，行为逐字不变）。本仓 cli/package.json 的 pretest 在该变量为 release 时先在 cli/ 执行 npm ci；安装失败则 pretest 非零退出，npm test 失败，本次发布级运行不能得到 PASS。"
    reason: "把「按锁文件安装」绑定在发布级运行本身上，而不是写在清单里靠人记得；提案级运行保持轻量"
    scope: "spec/test-results.md「发布级验收的运行约定」、功能规格 §2.116、S13 用例；cli/src/commands/verify.ts 的命令环境；cli/package.json 的 pretest"
    rejected: "只在发布清单中写「先 npm ci」——不能保证；只依赖 CI 的 npm ci——本机 macOS 上的 PASS 仍可能用旧依赖生成"
unresolved: []
defaults:
  - "平台口径：只认部署命令所在平台的发布级结论（与 verify --release --check 相同）；本仓发布在 macOS 本机执行。"
  - "dry-run 执行锁外检查；agent 方式的 --complete / --abandon / --reconcile 不重新检查（与 §12.5 相同）。"
  - "检查顺序：同一环境配置多道门时依次做晋级检查 → 发布级验收检查 → 审批检查，任一失败即停；审批放最后，避免为没过全量回归的提交请人审批。"
  - "满足门禁的方式：门禁本身不能越过，但发布级 PASS 由测试产生而非由人批准，所以执行 openlogos verify --release 按 verify 既有的授权规则处理——半自动下经用户授权，--auto 下属于 standing 授权覆盖的 verify。AI 不得以修改登记表、换环境或版本、手工部署或 deploy-done 绕过。"
  - "deploy 记录在受门环境上新增可选字段 release_run_id（所依据的发布级运行），未配置该门禁的环境不出现。"
  - "env check 对写在未配置 deploy 的环境上的 require_release_pass 报 ENV_FIELD_INVALID；字段须以普通键名书写（同 §12.1）。"
  - "guard 把 require_release_pass 与 promote_from、require_approval 同等识别为门禁字段：已配置门禁的登记表的修改须经宿主原生审批。"
  - "sync 生成的 CLAUDE.md / AGENTS.md 硬红线增加 DEPLOY_RELEASE_UNVERIFIED。"
  - "本仓发布平台：scripts/repo-release-policy.json 声明 release_platform（本机为 darwin-arm64，即 currentPlatform 的取值）；check-tag 与 deploy-website 都按该平台判定。"
  - "tag 说明中的证据是发布流程留下的绑定记录，用于发现漏跑或跳过发布级验收的发布；不防有意伪造（威胁模型同 S43 非目标「不拦截 AI 直接运行部署脚本」）。"
  - "验收用替代的发布动作取证：无证据时发布动作调用次数为零，同一 SHA 有合格证据后才调用；不做真实发布、不新增定时调度。"
  - "新增编号：功能规格 §2.116、EX-43.15、UT-S43-15、ST-S43-05 起，需求验收条件新前缀 AC-REL-GATE；smoke 编号在 delta 中取下一个可用值；目标版本 0.16.35（升版前 cli/package.json 应为 0.16.34 且 registry 中不存在 0.16.35）。"
```

## 验收标准
- 自动验收环境要求：无
- 平台限定用例：无
- 需要人参与的验收：无（本仓 prod 的首次带门禁发布不在本提案范围内）

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未评估）| assessed（已逐个评估）| unknown（无法评估）
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios:                   # 每项 { id: "S13", reason: "<为什么受波及>" }
  - id: S43
    reason: 新门禁与晋级、审批同属环境门禁，检查位置、锁内复核、deploy-done 拒绝与 --auto 硬停点都在 S43
  - id: S41
    reason: 登记表新增门禁字段的合法性校验与 env list / env show 的展示
  - id: S42
    reason: openlogos deploy 的前置检查顺序增加一项，须回归既有部署用例
  - id: S13
    reason: 复用发布级结论的判定（evaluateReleaseCheck），须回归 verify --release --check；发布级运行向测试命令注入 OPENLOGOS_VERIFY_LEVEL=release（C05）
  - id: S09
    reason: guard 对已配置门禁的登记表的保护须识别新字段
```

## 变更概述
**部署前要求发布级验收通过（#12）**：环境登记表新增门禁字段 `require_release_pass`。写为 `true` 的环境，`openlogos deploy` 在部署前检查请求提交在本机平台上是否有发布级验收 PASS（与 `openlogos verify --release --check --commit` 同一判据）；没有就以 `DEPLOY_RELEASE_UNVERIFIED` 停下，提示先在该提交上执行 `openlogos verify --release`。检查位置、锁内复核、`deploy-done` 拒绝、guard 保护与 `--auto` 硬停点都沿用晋级与审批门的既有规则，不提供越过开关。

**本仓接入（C02，用户选择启用）**：prod 增加 `deploy`（agent 方式）并启用该门禁；门同时装进本仓两条实际发布入口——`publish.yml` 在 `npm publish` 之前核验 tag 说明中嵌入的发布级运行记录，官网部署从已核验 SHA 的隔离检出构建。发布改为固定 SHA：在该 SHA 上跑发布级验收，经 `openlogos deploy --env prod --channel version --ref <SHA>` 过门，再在同一 SHA 上创建附带证据的注释 tag。本仓配置不入库，所以门禁与共享路径清单改为入库的声明文件，由 `scripts/release-gate.mjs` 应用到本机并在发布准备时核对 CLI 能识别新字段。发布级运行由 verify 注入 `OPENLOGOS_VERIFY_LEVEL=release`，本仓据此先按锁文件 `npm ci`（C05）。

**本仓共享路径清单（#13）**：`verify.layered.shared_paths` 改为显式空清单。原清单中的文件不被任何验收用例读取，覆盖声明无从写起；`cli/package*.json` 不加入，依赖变化的全量回归由上面的发布级门禁在进入 prod 前兑现（C03）。随本提案升版 0.16.35 并部署到本机 test。
