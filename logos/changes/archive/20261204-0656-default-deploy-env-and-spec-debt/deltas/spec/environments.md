## MODIFIED — 13.1 语义

- 登记表顶层 `proposal_default_env: <环境 id>` 表示「新提案默认需要部署到这个环境」（D16，default-deploy-env-and-spec-debt 起取代 D15 中「只决定部署到哪里」一条）：
  - 决定新提案默认需要部署：按模块区分（§14）启用时只对其环境属于的模块生效；纯文档、纯规格类提案也不例外。用户在本次需求中明确说「这次不部署」或指定其他目标环境时按用户原话，change-writer 自己的判断不构成覆盖（§13.4）；`openlogos change` 写脚手架时据此预填「需要部署」与 `[deploy]` 段；
  - 不决定部署方式、回滚与 smoke 证据——这三项仍须有用户确认的依据（§13.4）；
  - 不构成部署执行授权或公开发布授权——执行授权仍按半自动 / `--auto` 的既有规则，发布另以 `category: release` 判定；
  - 不改变晋级与审批：所指环境配置了 `promote_from` / `require_approval` 时，部署照常经过 §12.3、§12.4 的检查。
- 未配置该字段的项目，`openlogos change` 写出的 `proposal.md` 与 `tasks.md` 两份脚手架与引入前逐字一致（AC-DEFAULT-DEPLOY-02）；`env show --format json` 对配置了 `deploy` 的环境在 `environment` 中输出 `deploy`（§13.3），与是否配置本字段无关。另有一项与本字段无关的变化：自 0.16.45 起英文提案的「Deployment Impact」被流程派生与 change-lint 读取（功能规格 §2.125.3），升级前已存在的英文提案中明确填写的部署与冒烟决定开始生效，`status` 中这类提案的 `deployment_decision_source`、`smoke_required` 可能随之变化。

## MODIFIED — 13.4 与 change-writer 的关系

- change-writer 先执行只读命令 `openlogos env list --format json` 取得 `proposal_default_env`，目标环境确定后再执行 `openlogos env show <id> --format json` 取得 `environment.deploy`、`current_ref`、`promote_from`、`require_approval`；两者都只读、不要求活跃提案、不进入部署前置检查。以结构化输出为准，不解析登记表原文。
- 是否部署与目标环境（D16，各模式含 `--auto` 相同）：用户在本次需求中明确指定目标环境或「这次不部署」时按用户原话（`source: user`；不部署时理由写入「部署原因」，最终提案为不部署、`tasks.md` 不含 `[deploy]` 段）；否则配置了适用的 `proposal_default_env` 时默认需要部署到该环境（`source: policy`），不再询问，change-writer 认为不需要部署不构成覆盖、不生成待确认问题；未配置、无登记表或登记表非法时，是否部署按变更内容判断，目标环境维持既有必问。有登记表时提案「影响环境」写环境 id。
- 部署方式、回滚与 smoke 证据逐项判断，只认已合并规格与结构化配置（合并时已经过人工批准），本提案自己新写的部署方案不算；只有依据覆盖实际情况时才免问，缺项合并为一次提问。判据（权威写在 `skills/change-writer/SKILL.md` 澄清协议）：
  - 部署方式：`environment.deploy.mode` 为 script / ci 时以 `environment.deploy` 中的 `script`、`workflow`、`trigger_script`、`status_script` 所指受保护脚本或工作流为依据；为 agent 时 `environment.deploy.plan_section` 所写标题须在已合并部署方案中有同名章节；`environment.deploy` 不存在（未配置 `deploy`）时已合并部署方案须有该环境的部署步骤。
  - 回滚：`environment.deploy` 存在且 `current_ref` 非 null 时以 `openlogos deploy --rollback` 回到该版本为依据；`environment.deploy` 存在而 `current_ref` 为 null 时须有已合并的首次部署失败处置；`environment.deploy` 不存在时 `openlogos deploy` 不适用（`DEPLOY_NOT_CONFIGURED`），无论 `current_ref` 如何，都须引用已合并部署方案中该环境的回滚或失败处置步骤。
  - smoke 证据：配置了 `smoke.command` 或存在默认 dispatcher `scripts/run-smoke.js` 时，以 `openlogos smoke --env <id>` 实际运行的结果为依据。
  - 本提案要实质修改其中某项时，该项视为缺依据。
- 所指环境 `require_approval` 为 true 时，提案「部署影响」注明部署会停在等待审批；配置了 `promote_from` 时注明需先在上游以同一 commit 通过 smoke。
