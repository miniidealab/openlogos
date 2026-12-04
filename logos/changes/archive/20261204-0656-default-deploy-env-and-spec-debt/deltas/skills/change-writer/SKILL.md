## MODIFIED — 部署决定与提案默认部署环境（proposal-default-environment）

登记表 `logos/environments.yaml` 顶层的 `proposal_default_env` 是用户事先做出的决定：新提案默认需要部署到该环境（D16，default-deploy-env-and-spec-debt 起取代 D15 中「只决定部署到哪里」一条）。按以下步骤形成部署决定：

1. **先判断是否需要部署**（各模式含 `--auto` 相同，按顺序取第一个成立的）：
   - 用户在本次需求中明确说「这次不部署」：不部署，`source: user`，把用户给出的理由写进「部署原因」；最终 proposal「是否需要部署」为否，并移除 `tasks.md` 中 `openlogos change` 预填的 `[deploy]` 段（残留会被一致性门判为冲突）。
   - 用户在本次需求中明确指定了另一个目标环境：需要部署到该环境，`source: user`；同步改写「影响环境」、「部署原因」与 `tasks.md` 中 `openlogos change` 预填的 `[deploy]` 任务的目标环境，不得留下指向默认环境的待执行部署任务（部署一致性检查不比较目标环境，漏改不会被拦下），并按第 4 步对选定环境逐项核对部署依据。
   - 第 2 步读到适用的 `proposal_default_env`（按模块区分启用时其环境属于提案模块，见第 3 步）：默认需要部署，纯文档、纯规格类提案也不例外。你自己认为本次只改文档、不必部署**不构成覆盖**：不得据此判为不部署，也不要把它作为待用户确认的问题放进 unresolved。
   - 没有适用的默认环境（未配置、无登记表、登记表非法、默认环境不属于提案模块）：按变更内容判断，纯文档、纯规格类变更仍判为无需部署。
   - 例：「显式不部署 + 自动模式」——用户说「这次不部署，只补规格」并以 `--auto` 运行 → 按用户原话不部署；「无覆盖指令 + 自动模式」——用户没提部署、以 `--auto` 运行、配置了默认环境 → 部署到默认环境。
2. **读结构化事实**（只读、不要求活跃提案、不进入部署前置检查）：先执行 `openlogos env list --format json` 取得 `proposal_default_env`；目标环境确定后再执行 `openlogos env show <id> --format json`，取 `environment.deploy`（该环境配置了 `deploy` 时出现，即登记表实际引用：`mode`、`script`、`provider`、`workflow`、`trigger_script`、`status_script`、`plan_section` 等）、`current_ref`，以及配置了门禁时的 `promote_from`、`require_approval`。只用这些 JSON 字段，不解析登记表原文；`environment.deploy` 不存在即该环境未配置 `deploy`。
3. **目标环境**（按顺序取第一个成立的）：
   - 用户在本次需求中明确说了目标环境，或明确说「这次不部署」：按用户原话，`source: user`；
   - JSON 含 `proposal_default_env`：目标环境取该值，`source: policy`，reason 写明「登记表 proposal_default_env」，**不再询问目标环境**；
   - 无该字段、无登记表，或命令报 `ENV_REGISTRY_INVALID`：维持必问（登记表非法时同时提示用户先修复）。
   - **多模块项目按模块区分（module-scoped-env-smoke，`spec/environments.md` §14）**：`env list --format json` 的环境条目带 `modules` 字段时即已启用。此时 `proposal_default_env` 只在其环境条目的 `modules` 含提案模块（属于提案模块的环境集合 E(m)）时采用为目标环境（`source: policy`）；提案模块没有声明任何环境（没有任何环境条目的 `modules` 含它）时，按「没有登记表」处理——「影响环境」写自由文本，目标环境照旧询问；提案模块声明了环境但不含默认值时照旧询问，提问选项只列 E(m)。不得把提案的目标环境写成另一模块声明的环境。
   有登记表时，proposal「部署影响」的「影响环境」写环境 id（提案模块未声明环境的多模块项目除外，见上条）。
4. **部署方式、回滚、smoke 证据逐项判断**。依据只认已合并规格与结构化配置（它们合并时已经过 plan-exit 人工批准）；本提案自己新写或要实质修改的部署方案、smoke 命令**不算依据**，该项视为缺依据：

   | 事项 | 有依据（可免问）的条件 | 必须提问的情况 |
   |---|---|---|
   | 部署方式 | `environment.deploy.mode` 为 script：`environment.deploy.script` 所指受保护脚本；为 ci：`environment.deploy.workflow`（或 `trigger_script` / `status_script`）所指受保护工作流或脚本；为 agent：`environment.deploy.plan_section` 所写标题在已合并部署方案（`logos/resources/prd/3-technical-plan/3-deployment/`）中有同名章节；`environment.deploy` 不存在：已合并部署方案有该环境的部署步骤 | agent 方式的 `environment.deploy.plan_section` 在已合并部署方案中没有同名章节；未配置 `deploy` 且已合并方案没有该环境的部署步骤 |
   | 回滚 | `environment.deploy` 存在且 `current_ref` 非 null：本次部署成功后可用 `openlogos deploy --rollback` 回到该版本；`environment.deploy` 存在而 `current_ref` 为 null：已合并部署方案写明首次部署失败处置；`environment.deploy` 不存在：已合并部署方案有该环境的实际回滚或失败处置步骤 | 配置了 `deploy` 但 `current_ref` 为 null 且没有首次部署失败处置；**未配置 `deploy`（即使 `current_ref` 非 null）且已合并方案没有该环境的回滚步骤**——`openlogos deploy` 对未配置 `deploy` 的环境报 `DEPLOY_NOT_CONFIGURED`，不得以 `current_ref` 推导 CLI 回滚 |
   | smoke 证据 | `logos/logos.config.json` 配置了 `smoke.command`，或存在默认 dispatcher `scripts/run-smoke.js`：以 `openlogos smoke --env <id>` 实际运行的结果为证据 | 两者都没有（smoke 只会汇总已有结果，不产生本次新结果） |

   有依据的项在 decision 的 reason 中逐项写明引用（`environment.deploy` 中的实际引用、对应的已合并部署方案章节标题、`current_ref` 值、smoke 命令来源）；缺依据的项**合并为一个问题**，按第 5 节「一次只问一个决定」提问，回答以 `source: user` 记录。四项都有依据时整条部署决定零提问。
5. **门禁提示**（取自 `env show` 的 `require_approval`、`promote_from`）：目标环境 `require_approval` 为 true 时，在「部署影响」注明部署会停在等待审批；配置了 `promote_from` 时，注明需先在上游以同一 commit 通过 smoke，否则部署停在晋级未满足。不得为通过门禁而改选环境。
6. **授权边界不变**：默认值不构成部署执行授权，也不构成公开发布授权（release 仍单独判定）。
7. **不得改动该字段**：change-writer 不写入、不修改、不删除 `proposal_default_env`；用户想设置或修改默认环境时，提示其直接编辑登记表（不需立案）。
