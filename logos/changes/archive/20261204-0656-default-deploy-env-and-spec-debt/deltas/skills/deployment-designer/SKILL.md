## MODIFIED — Step 5.1: 产出环境登记表 `logos/environments.yaml`（environment-registry）

部署方案涉及具体环境（测试、预发、生产等）时，按方案「一、部署目标」「三、环境变量与密钥」「四、构建与发布命令」产出或更新 `logos/environments.yaml`（格式权威：`spec/environments.md` §2、§11.2），并为可由 OpenLogos 执行部署的环境写出 `deploy` 条目与部署脚本（来源变更 environment-deploy）：

```yaml
schema_version: 1
environments:
  - id: staging
    name: 预发环境
    tier: staging
    aliases: [预发]
    health: https://staging.example.com/healthz
    version: https://staging.example.com/version
    secrets: [STAGING_DEPLOY_TOKEN]
    deploy:
      mode: script
      script: deploy/staging.sh
      args: ["{env}", "{ref}"]
      timeout_sec: 1800
  - id: prod
    name: 生产环境
    tier: prod
    aliases: [生产]
    deploy:
      mode: ci
      provider: github-actions
      workflow: deploy.yml
      inputs: { environment: "{env}" }
```

规则：

- `id` 用小写字母、数字与连字符；`tier` 取 `dev | test | staging | prod`；id 与 alias 不区分大小写全局唯一。
- `secrets` **只写环境变量名，不得写值**；方案中出现的真实密钥一律不进登记表。
- `deployment_gates.<module>.environments` 中的每一项必须能按 id 或别名解析到登记表中的环境。
- **多模块项目（module-scoped-env-smoke，`spec/environments.md` §14）**：`deployment_gates.<module>.environments` 同时是「环境归属哪个模块」的唯一来源。产出或更新登记表时，为每个要用登记环境的模块在该字段声明自己的环境（按 id 或别名）；一旦有模块声明，即启用按模块区分——未声明环境的模块按「没有登记表」处理（`deploy-done` / `smoke` 的 `--env` 只作标签，不写部署账本），声明了环境的模块只能部署与 smoke 到自己的环境，否则 `ENV_MODULE_MISMATCH`。须在部署方案中提示用户这一点；删除或改名环境、别名时同步修正声明，否则该模块的命令会报 `ENV_GATE_REFERENCE_UNKNOWN` 拒绝，不会降级。`proposal_default_env` 只对其环境属于的模块生效（change-writer 按提案模块判断）。模块有独立的 smoke 入口时，在 `logos.config.json` 的 `smoke.modules.<id>` 配置该模块的 `command`。
- 只登记部署方案确实涉及的环境，不臆造；部署方案没有环境划分时不产出登记表（登记表是 opt-in）。
- 登记表属于 `guard.exempt` 内置默认，修改不需立案；但只要任一环境配置了 `promote_from`、`require_approval` 或 `require_release_pass`，它就成为门禁策略来源，AI 对它的修改须经宿主弹窗由用户批准，无人值守模式下被阻断（来源变更 environment-promotion-approval，决策 C11）。

**选择执行方式**：

- 仓库已有可用的 GitHub Actions 部署工作流 → 优先 `mode: ci`、`provider: github-actions`；GitLab 等其他 CI → `mode: ci`、`provider: script`，编写仓库内的 `trigger_script` 与 `status_script`（JSON 协议见 `spec/environments.md` §11.3）。
- 没有流水线、部署步骤可脚本化 → `mode: script`，编写部署脚本。
- 部署步骤暂时无法脚本化（需要人工或 AI 判断的操作） → `mode: agent`，`plan_section` 写部署方案中对应章节标题；后续应尽量改为 script 或 ci。

**登记表不承载可执行命令**（决策 D13）：`deploy` 只写脚本路径、工作流名、参数、超时等配置，**不得**写 `run`、`command`、`shell` 等命令字段——登记表免立案可改，命令写在这里会让部署行为绕过 guard。改变部署行为必须改受保护的脚本或工作流。

**部署脚本编写要求**（script 方式）：

- 放在仓库内被 git 跟踪的路径（默认 `deploy/<env>.sh`），提交可执行位；CLI 以参数数组直接执行、不经 shell，参数用 `args` 的占位符 `{env}`、`{ref}`、`{ref_short}`、`{deploy_id}` 传入。
- 脚本在**目标版本的隔离工作树**中运行（`workdir: worktree` 默认）：工作树里没有 `node_modules`、构建产物等未跟踪文件，脚本必须自行安装依赖与构建，不得依赖当前工作区状态。
- 失败时以非零退出码退出；不打印密钥值（CLI 只能遮盖已声明的密钥）；幂等，可重复执行。
- 可读取 `OPENLOGOS_DEPLOY_ENV`、`OPENLOGOS_DEPLOY_REF`、`OPENLOGOS_DEPLOY_ID`、`OPENLOGOS_DEPLOY_CHANNEL`。

**CI 工作流要求**（ci 方式）：工作流部署的必须是自身检出的提交，并以固定名称上传 artifact `openlogos-deploy-result`，其中 `result.json` 为 `{"deployed_ref": "<40 位 commit>"}`，值取自部署所用 `actions/checkout` 步骤的 `commit` 输出（provider: script 由 `status_script` 在 `completed` 时输出 `deployed_ref`）。没有回报时 OpenLogos 记录部署版本为未知，该次部署不能作为回滚目标、smoke 不能得到已验证事实。

**晋级与审批门（可选，来源变更 environment-promotion-approval，见 `spec/environments.md` §12）**：

- `promote_from: <上游环境 id>`：部署某个 commit 到该环境前，要求上游环境已对该 commit 以 smoke 验证通过（`verified=true`）。只填登记表中已有环境的 `id`（不填别名），不得指向自身或成环；只在配置了 `deploy` 的环境上合法。
- `require_approval: true`：部署前必须有人执行 `openlogos approve --env <id> --ref <版本>`，一次审批只放行该版本的一次成功部署。
- `require_release_pass: true`（来源变更 release-gate-and-shared-coverage，见 `spec/environments.md` §16）：部署某个提交前，要求它在本机平台上已有 `openlogos verify --release` 的 PASS；没有时以 `DEPLOY_RELEASE_UNVERIFIED` 停下，没有越过参数。只在配置了 `deploy` 的环境上合法；分层验收把全量回归交给发布级验收的项目，适合为生产环境开启。确认实际执行部署的 CLI 能识别该字段（`openlogos env show <id> --format json` 输出 `require_release_pass`），旧版 CLI 上它不生效。
- 对 `tier: prod` 的环境，在部署方案的「九、门禁结论」中**提示**用户可选配置这几个字段，并说明其效果（`--auto` 全自动运行遇到它们会停下等人）；**不自动开启**，由用户决定是否写入登记表。门禁一旦写入，之后对登记表的修改须经用户确认，建议在用户确认方案后一次性写好。
- 设计阶段不得执行 `openlogos approve` 或带 `--force-promote` 的部署；这两类动作只能由人执行。

**提案默认部署环境（可选，来源变更 proposal-default-environment，见 `spec/environments.md` §13）**：

- 登记表顶层 `proposal_default_env: <环境 id>` 表示「新提案默认需要部署到这个环境」（D16，default-deploy-env-and-spec-debt 起；按模块区分启用时只对其环境属于的模块生效）。配置后，新提案（纯文档、纯规格类也一样）默认部署到该环境，`openlogos change` 的脚手架会预填「需要部署」与 `[deploy]` 段；用户在某次需求中明确说「这次不部署」时才不部署并写明理由。change-writer 写提案时不再逐案询问目标环境；部署方式、回滚与 smoke 证据仍按已合并部署方案与配置逐项核对，缺项照常询问。它不构成部署执行或发布授权。
- 值只填登记表中已有环境的 `id`（不填别名）。所指环境可以配置 `promote_from` / `require_approval`，部署时照常受门；为让默认环境的提案少问问题，建议在部署方案中为它写明部署步骤、回滚或首次部署失败处置，并配置 smoke 命令。
- **只在用户明确指定时写入**：产出或更新登记表时，向用户说明该字段的作用，由用户明确指定一个环境或选择不设（说明时须告知：设置后新提案默认部署到该环境，纯文档提案也一样）；用户未明确指定时不写。已存在的值不得自行修改或删除。该字段不受 guard 保护，修改不需立案——正因如此，是否设置、设为哪个环境必须由用户决定。

**自验证（设计阶段，不做真实部署）**：对每个配置了 `deploy` 的环境依次运行 `openlogos env check` 与 `openlogos deploy --env <id> --ref <当前提交> --dry-run`（只读；配置了门禁的环境 dry-run 会如实报告 `DEPLOY_PROMOTION_UNVERIFIED` / `DEPLOY_APPROVAL_REQUIRED`，这是预期结果，记入方案而不是去满足它；校验脚本在目标版本中存在且可执行、参数占位符合法、声明的密钥齐全、`gh` 可用且已登录），shell 脚本另做 `bash -n` 语法检查；任一失败先修正再交付。**设计阶段不得执行真实部署**。
