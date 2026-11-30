## ADDED — 2.116 部署前要求发布级验收通过（release-gate-and-shared-coverage）

> 来源变更：release-gate-and-shared-coverage（Team 需求池 openlogos #12；决策 C01、C02、C05）。本节在 §2.95「环境晋级与部署审批」之外新增第三道部署门禁：进入受门环境的提交须先有发布级验收 PASS。格式与判据的权威定义见 `spec/environments.md` §16，发布级验收本身见 `spec/test-results.md`「发布级验收的运行约定」。

### 2.116.1 问题

0.16.33（共享路径的覆盖声明，§2.114）起，提案级验收遇到共享文件与验收配置的改动不再扩大到全量，全量回归由发布级验收承担。但发布级验收不在任何流程节点上：既不是部署前置，也没有调度，一个只跑了提案级验收的提交可以直接部署到生产。

### 2.116.2 字段

- 登记表环境条目新增布尔字段 `require_release_pass`，与 `promote_from`、`require_approval` 同属门禁字段：只在配置了 `deploy` 的环境上合法，须以普通键名书写（§2.95、`spec/environments.md` §12.1 的同一规则）。
- 写为 `true` 的环境是受门环境；`require_release_pass: false` 本身不使环境成为受门环境。
- 不合法时 `env check` 与 `deploy` 均按 `ENV_FIELD_INVALID` / `ENV_REGISTRY_INVALID` 处理。

### 2.116.3 判据

- 请求提交在**本机平台**上有有效的发布级结论且为 PASS。判据直接复用 `openlogos verify --release --check --commit <提交>` 的实现（`evaluateReleaseCheck`）：只看有结论的发布级运行；同一提交、同一平台以最近一次为准；平台标识与 `--check` 相同。
- 不满足时以 `DEPLOY_RELEASE_UNVERIFIED` 零执行、零写入结束，details 给出原因：
  - `no_conclusive_run`：没有任何有结论的发布级运行；
  - `latest_failed`：请求提交在本机平台上最近一次发布级结论为 FAIL；
  - `other_platform_only`：请求提交只有其他平台的发布级结论；
  - `other_commit_only`：只有其他提交的发布级结论。
- details 同时给出请求提交、平台、最近一次相关运行（没有时为 null）与需执行的命令 `openlogos verify --release`（须在请求提交上、工作区干净时执行）。

### 2.116.4 检查位置、顺序与并发

- 位置与 §2.95.3 相同：版本解析之后、密钥与脚本 / CI 检查之前做锁外检查，只用于提前报错；取得环境锁之后、执行 script / 触发 ci / 登记未决记录之前重新判定一次。
- 同一环境配置多道门时依次做：晋级检查 → 发布级验收检查 → 审批检查，任一失败即停。审批放在最后，避免为没有通过全量回归的提交请人审批。
- `--dry-run` 执行锁外检查，通过时 plan 给出将依据的 `release_run_id`；不取环境锁、不做锁内复核、不写任何文件。
- `--rollback` 不做本项检查：回滚目标是本环境曾成功部署过的版本。
- agent 方式在开始时完成本项检查，未决记录携带 `release_run_id`；`--complete` / `--abandon` / `--reconcile` 不重新检查。

### 2.116.5 留痕

- 受门环境的 deploy 记录新增可选字段 `release_run_id`：本次通过本项检查所依据的发布级运行；未写 `require_release_pass: true`、`--rollback` 时为 null。未写本字段的环境，记录与输出不出现该字段。
- EnvView 在环境条目写有 `require_release_pass` 时新增同名布尔字段。

### 2.116.6 不能越过与 `--auto`

- 不提供越过开关；`--force-promote` 只越过晋级检查，不越过本项。紧急情况下在该提交上补跑一次发布级验收即可满足门禁。
- `deploy-done --env` 对写有 `require_release_pass: true` 的环境以 `DEPLOY_DONE_GATED_ENV` 拒绝（受门环境的既有规则）。
- `--auto` 下本项未通过时部署停在「发布级验收未满足」：AI 在任何模式下都不得修改登记表关闭门禁、换环境或版本、改用手工部署或 `deploy-done`。满足本项的唯一方式是请求提交上的发布级验收 PASS；执行 `openlogos verify --release` 按 verify 既有的授权规则处理（半自动下经用户授权，`--auto` 下属于 standing 授权覆盖的 verify）。
- guard 把 `require_release_pass` 与 `promote_from`、`require_approval`、`manual_acceptance` 同等识别为门禁字段：出现该字段名的登记表是门禁策略来源，AI 对它的修改与删除须经宿主原生审批。

### 2.116.7 发布级运行的依赖（C05）

- `openlogos verify --release` 执行测试命令时，向其环境注入 `OPENLOGOS_VERIFY_LEVEL=release`；提案级运行不注入，命令环境与引入前逐字一致。
- 项目可据此在发布级运行中做提案级不做的准备。本仓 `cli/package.json` 的 `pretest` 在该变量为 `release` 时先在 `cli/` 执行 `npm ci`：锁文件变化后工作目录仍是旧依赖时，本次运行改用按锁文件安装的依赖；安装失败则 `pretest` 非零退出、测试命令失败，本次发布级运行不能得到 PASS。

### 2.116.8 本仓的接入（C02）

本仓 prod 启用本门禁，并把核验装进两条不经过 CLI 的实际发布入口；细节见部署方案「本仓 prod 发布（release-gate-and-shared-coverage）」。

- **配置来源**：`logos/` 不入库，本仓门禁与共享路径清单写在入库的 `scripts/repo-release-policy.json`（prod 的 `deploy`（agent 方式）、`require_release_pass: true`、发布平台 `release_platform`、`verify.layered.shared_paths: []`）。`node scripts/release-gate.mjs apply` 把声明应用到本机 `logos/environments.yaml` 与 `logos/logos.config.json`：先核对两个文件，只有两者都可应用时才写入（任一冲突则两个文件都不改写）；缺失则补齐；已有值冲突时报错退出；从不删除或削弱门禁。唯一的例外是一次性迁移：`shared_paths` 与声明中记录的本仓旧清单（0.16.34 及之前本机使用的 11 项字符串清单）逐项完全相同时，替换为空清单；其他自定义清单仍按冲突报错（delta-r1 F1）。
- **发布准备**：`release-gate.mjs preflight` 核对实际调用的全局 CLI 能识别该字段（`env show prod --format json` 输出 `require_release_pass: true`），否则失败并提示先升级 CLI。
- **固定提交**：版本文件提交后取完整 SHA；在该 SHA、工作区干净时取得发布级 PASS；`openlogos deploy --env prod --channel version --ref <SHA>` 过门后进入 `awaiting-agent`；`release-gate.mjs tag --commit <SHA> --tag vX.Y.Z` 在同一 SHA 上创建注释 tag，说明中嵌入该 SHA 的发布级运行记录（`openlogos history show` 的 JSON）；`--complete` 记账时未决记录的 `ref_requested` 须等于 tag 指向的 SHA。CI 失败时按 npm 的实际发布结果处理（delta-r1 F4、delta-r2 F4）：确认版本未发布（含 `check-tag` 失败）时以 `--result failed` 结束本次部署，保留原 tag 与失败记录，不删除、不复用，重试按新 patch 版本从版本文件提交、发布级验收与过门重新开始；确认已发布、只是下游的 Windows 验证或分发失败时，不结束本次部署，保留原 tag、SHA 与制品，重试同一版本未完成的验证与分发（不重新发布 npm），全部成功后以同一 `deploy_id` 记账；发布结果未知时先按既有来源核验流程确认状态。
- **npm 入口**：`publish.yml` 在 `npm publish` 之前执行 `release-gate.mjs check-tag`：从 tag 说明取出运行记录，用本次构建产物中的 `evaluateReleaseCheck` 判定 `github.sha` 在 `release_platform` 上为 PASS；不满足时该步骤失败，后续发布步骤不执行。
- **官网入口**：`website` 的部署脚本改为 `release-gate.mjs deploy-website --commit <SHA>`：先以 `openlogos verify --release --check --commit <SHA>` 核对本机发布级 PASS，再在该 SHA 的隔离检出（`git worktree add --detach`）中安装依赖、构建并上传，工作区中未提交的修改不会进入产物；没有 PASS 时不构建、不上传（delta-r1 F2）。只发布官网时同样先经 `openlogos deploy --env prod --channel version --ref <SHA>` 过门，上传结束后按实际结果以 `--complete <deploy_id> --result done|failed` 关闭未决记录（delta-r1 F3）。
- **证据的性质**：tag 说明中的运行记录用于发现漏跑或跳过发布级验收的发布，不防有意伪造（同 S43「不拦截 AI 直接运行部署脚本」的威胁模型）。

### 2.116.9 兼容性

- 未写 `require_release_pass` 的项目，所有命令的输出、写入与行为与引入前逐字一致。
- 账本只新增 deploy 记录的一个可选字段，旧记录原样有效。
- 已写了该字段的项目此前只得 `ENV_UNKNOWN_FIELD` 警告，升级后开始生效；在旧版 CLI 上该字段不生效，接入方须在发布准备中核对 CLI 版本（本仓见 §2.116.8）。

### 2.116.10 实现映射与追溯

| 能力 | 主要代码路径 | 主要测试路径 |
|---|---|---|
| 字段校验、EnvView 新字段 | `cli/src/lib/environments.ts`、`cli/src/commands/env.ts`、`cli/src/commands/status.ts` | `cli/test/s43-*.test.ts` |
| 发布级验收检查、锁内复核、deploy 记录与 JSON 新字段 | `cli/src/commands/deploy.ts`（复用 `cli/src/commands/verify-release.ts` 的 `evaluateReleaseCheck`） | `cli/test/s43-*.test.ts` |
| `deploy-done` 受门拒绝 | `cli/src/commands/deploy-done.ts` | `cli/test/s43-*.test.ts` |
| guard 门禁字段识别 | `plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs` | `cli/test/s43-*.test.ts` |
| 生成指令硬红线条目、部署技能说明 | `cli/src/commands/init.ts`、`skills/deployment-executor/SKILL.md`、`skills/deployment-designer/SKILL.md` | `cli/test/s43-*.test.ts` |
| 发布级运行注入 `OPENLOGOS_VERIFY_LEVEL`、本仓 pretest 按锁文件安装 | `cli/src/commands/verify.ts`、`cli/package.json` | `cli/test/s13-*.test.ts` |
| 本仓发布入口与配置声明 | `scripts/repo-release-policy.json`、`scripts/release-gate.mjs`、`.github/workflows/publish.yml`、`website/package.json`、`RELEASING.md` | `cli/test/s43-*.test.ts` |

- 场景：S43、S42、S41、S21、S13、S09；测试：`core-S43-test-cases.md` 中 release-gate-and-shared-coverage 新增用例；需求：AC-REL-GATE-01～11。另见 `core-S13-test-cases.md` 中 release-gate-and-shared-coverage 新增用例。
