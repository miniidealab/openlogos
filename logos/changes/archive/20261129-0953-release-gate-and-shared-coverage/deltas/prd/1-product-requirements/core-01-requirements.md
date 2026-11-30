## ADDED — S43 部署前要求发布级验收通过验收补充（release-gate-and-shared-coverage）

> 来源：Team 需求池 openlogos #12「环境晋级前要求该提交有发布级验收通过的结论」，为提案 shared-path-declared-coverage（0.16.33）有意留下的后续工作。规则权威见功能规格 §2.116 与 `spec/environments.md` §16；本仓发布入口见部署方案「本仓 prod 发布（release-gate-and-shared-coverage）」。

### 场景定义

- **触发条件**：0.16.33 起，分层验收中共享文件与验收配置的改动在提案级不再扩大到全量，全量回归只由发布级验收（`openlogos verify --release`）承担。但发布级验收既不是部署前置，也没有调度，提案级漏掉的回归可以一路进入生产。用户为某个环境（通常是生产）在登记表中写入 `require_release_pass: true` 后，有人或 AI 要把某个提交部署到该环境时。
- **用户价值**：进入该环境的每个提交都先在本机跑过一次全量回归并 PASS；`--auto` 全自动运行遇到这道门会停下，而不是绕过；不需要人手记着「发布前先跑全量」。
- **优先级**：P1
- **主路径**：用户在登记表中为 prod 写入 `require_release_pass: true`；AI 或用户执行 `openlogos deploy --env prod`；请求提交没有发布级 PASS 时，CLI 以结构化错误给出原因与要执行的命令；在该提交上执行 `openlogos verify --release` 并 PASS 后，再次部署通过检查，部署记录写明所依据的发布级运行。

### 验收条件

#### AC-REL-GATE-01：登记表配置与校验
- **GIVEN** 登记表中 prod 配置了 `deploy` 与 `require_release_pass: true`
- **WHEN** 执行 `openlogos env check`
- **THEN** 通过；`require_release_pass` 不是布尔值、写在未配置 `deploy` 的环境上，或以 YAML 转义等非普通键名写法书写时，`env check` 与 `deploy` 均以 `ENV_FIELD_INVALID` / `ENV_REGISTRY_INVALID` 拒绝；写为 `true` 的环境是受门环境，`require_release_pass: false` 本身不使环境成为受门环境

#### AC-REL-GATE-02：没有发布级 PASS 时零执行停下
- **GIVEN** prod 写有 `require_release_pass: true`，请求提交 X 在本机平台上没有有效的发布级 PASS（没有任何发布级结论、X 最近一次发布级结论为 FAIL、X 只有其他平台的结论，或只有其他提交的结论）
- **WHEN** 执行 `openlogos deploy --env prod --ref X`
- **THEN** 以 `DEPLOY_RELEASE_UNVERIFIED` 结束，退出码 1，零执行、零写入；details 给出原因（`no_conclusive_run` / `latest_failed` / `other_platform_only` / `other_commit_only`）、请求提交、平台、最近一次相关运行（没有时为 null）与需执行的命令 `openlogos verify --release`；判据与 `openlogos verify --release --check --commit X` 相同，两者对同一提交的结论一致

#### AC-REL-GATE-03：有发布级 PASS 时照常部署并留痕
- **GIVEN** X 在本机平台上最近一次有结论的发布级运行为 PASS
- **WHEN** 执行 `openlogos deploy --env prod --ref X`
- **THEN** 通过本项检查，按既有流程部署；本次 deploy 记录与 JSON 输出带 `release_run_id`，等于所依据的发布级运行；未写本字段的环境，deploy 记录与输出不出现 `release_run_id`

#### AC-REL-GATE-04：锁外提前报错、锁内复核
- **WHEN** 部署通过锁外检查后、取得环境锁之前，X 在本机平台上出现一次更新的、结论为 FAIL 的发布级运行
- **THEN** 取得环境锁后、执行脚本 / 触发 CI / 登记未决记录之前重新判定，以 `DEPLOY_RELEASE_UNVERIFIED`（原因 `latest_failed`）零执行结束

#### AC-REL-GATE-05：与晋级、审批的先后与 dry-run、回滚、agent 方式
- **THEN** 同一环境同时配置多道门时，依次做晋级检查、发布级验收检查、审批检查，任一失败即停；`--dry-run` 执行锁外检查，通过时 plan 给出将依据的 `release_run_id`，不取环境锁、不写任何文件；`--rollback` 不做本项检查；agent 方式在开始时完成检查，未决记录携带 `release_run_id`，`--complete` / `--abandon` / `--reconcile` 不重新检查

#### AC-REL-GATE-06：不提供越过开关，`--auto` 下为硬停点
- **THEN** `openlogos deploy` 没有越过本项检查的参数；`--force-promote` 只越过晋级检查，不越过本项；`deploy-done --env` 对写有 `require_release_pass: true` 的环境以 `DEPLOY_DONE_GATED_ENV` 拒绝；`--auto` 下本项未通过时部署停在「发布级验收未满足」，AI 不得以修改登记表、换环境或版本、改用手工部署或 `deploy-done` 绕过；执行 `openlogos verify --release` 以满足本项，按 verify 既有的授权规则处理

#### AC-REL-GATE-07：门禁配置受 guard 保护
- **GIVEN** `logos/environments.yaml` 中出现 `require_release_pass` 字段名
- **WHEN** AI 以 Edit / Write 或可确定写入目标的 Bash 修改或删除该文件
- **THEN** 按「已配置门禁的环境登记表」处理：Claude Code 在 `default` / `acceptEdits` 下由宿主弹出审批，其他模式阻断；与 `promote_from`、`require_approval`、`manual_acceptance` 相同

#### AC-REL-GATE-08：未写本字段零回归
- **GIVEN** 没有登记表，或登记表中没有任何环境写 `require_release_pass`
- **WHEN** 执行 `env list`、`env show`、`env check`、`status`、`deploy`、`deploy-done`、`smoke` 的 `--format json`
- **THEN** 输出、退出码与账本字节与引入前逐字一致；不出现 `require_release_pass`、`release_run_id`、`DEPLOY_RELEASE_UNVERIFIED`

#### AC-REL-GATE-09：发布级运行使用锁文件选出的依赖
- **GIVEN** `openlogos verify --release` 执行测试命令
- **THEN** 测试命令的环境中有 `OPENLOGOS_VERIFY_LEVEL=release`；提案级运行不注入该变量，行为逐字不变。本仓测试命令的前置步骤在该变量为 `release` 时先在 `cli/` 按锁文件执行 `npm ci`：锁文件已变而工作目录仍是旧依赖时，本次运行使用新安装的依赖；安装失败时本次发布级运行不能得到 PASS

#### AC-REL-GATE-10：本仓实际发布入口核验同一提交的证据
- **GIVEN** 本仓 prod 按入库声明 `scripts/repo-release-policy.json` 配置了 `require_release_pass: true`
- **WHEN** 经推送 tag 触发 npm 发布，或执行官网部署脚本
- **THEN** npm 发布工作流在 `npm publish` 之前从注释 tag 说明取出发布级运行记录，判定 tag 指向的提交在声明的发布平台上为 PASS，否则失败且不发布；官网部署从已核验 SHA 的隔离检出构建并上传，工作区中未提交的修改不进入产物，该 SHA 没有本机发布级 PASS 时不构建、不上传；只发布官网时同样经 prod 过门，上传结束后按实际结果关闭未决记录，下一次部署可以取得 prod。CI 失败时按 npm 的实际发布结果恢复：确认未发布（含 `check-tag` 失败）时不删除、不复用原 tag，重试以新 patch 版本取得新的 SHA、`deploy_id` 与 tag；确认已发布、只是下游验证或分发失败时，保留原 tag、SHA 与制品续跑同一版本未完成的任务，npm 不重复发布，完成后以同一 `deploy_id` 记账。发布按固定提交进行：`openlogos deploy --env prod --channel version --ref <SHA>` 的未决记录、发布级运行与 tag 指向同一 SHA。干净检出中经 `node scripts/release-gate.mjs apply` 应用声明后，`env show prod` 显示该门禁已启用、`verify.layered.shared_paths` 为空清单；本机清单与本仓旧清单逐项相同时，`apply` 把它迁移为空清单，再次运行不写文件；任一文件冲突时两个文件都保持原值；全局 CLI 不能识别该字段时，发布准备（`release-gate.mjs preflight`）失败并提示先升级

#### AC-REL-GATE-11：0.16.35 安装态
- **THEN** 本机全局安装的 OpenLogos 为 0.16.35（本次批准的目标版本），在一次性项目中对写有 `require_release_pass: true` 的环境，`env show` 显示该门禁，没有发布级 PASS 时拒绝部署且零写入，执行一次发布级验收 PASS 后同一提交可以部署
