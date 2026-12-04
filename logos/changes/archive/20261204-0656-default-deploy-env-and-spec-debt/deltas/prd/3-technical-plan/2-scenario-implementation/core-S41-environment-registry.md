## MODIFIED — 提案默认部署环境（proposal-default-environment） > change-writer 读取默认环境的时序

```mermaid
sequenceDiagram
    participant U as 用户
    participant W as change-writer
    participant C as OpenLogos CLI
    participant F as 登记表 environments.yaml
    participant D as 已合并部署方案与配置
    participant P as proposal.md

    U->>W: Step D1: 描述变更（未指定目标环境，也未说「这次不部署」）
    W->>C: Step D2: openlogos env list --format json
    C->>F: Step D3: 加载并校验登记表（含 proposal_default_env）
    C-->>W: Step D4: proposal_default_env；随后 env show <id> --format json 返回 environment.deploy、current_ref、门禁字段
    W->>D: Step D5: 逐项核对部署方式、回滚、smoke 证据的已批准依据
    W->>P: Step D6: 写部署决定（目标环境 source: policy，影响环境写环境 id）
    W->>U: Step D7: 仅就缺依据的项合并提问一次（依据齐全时不提问）
    U-->>W: Step D8: 回答缺项
    W->>P: Step D9: 以 source: user 记录回答，澄清完成
```

1. **用户** 描述变更；需求中明确指定目标环境或「这次不部署」时，按用户原话记录（`source: user`；不部署时把理由写入「部署原因」，最终提案为不部署、`tasks.md` 不含 `[deploy]` 段），不进入后续默认环境步骤。各模式（含 `--auto`）相同。
2. **change-writer** 执行 `openlogos env list --format json`（只读，不要求活跃提案）。自 default-deploy-env-and-spec-debt 起（D16）：取得适用的 `proposal_default_env`（按模块区分启用时须属于提案模块）时，本提案默认需要部署到该环境，纯文档、纯规格类提案也不例外；change-writer 自己认为不需要部署不构成覆盖，不生成待确认问题。无适用默认环境时，是否需要部署仍按变更内容判断。
3. **CLI** 加载并校验登记表；登记表非法时 change-writer 不采用默认值，按既有规则向用户询问目标环境，并提示先修复登记表。
4. **CLI** 返回 `proposal_default_env`；无该字段或无登记表时 change-writer 维持既有必问。目标环境确定后，change-writer 再执行 `openlogos env show <id> --format json`，取得 `environment.deploy`（实际部署引用，不存在即未配置 `deploy`）、`current_ref`、`promote_from`、`require_approval`。
5. **change-writer** 以默认环境为目标，逐项核对其余三项的依据，只认已合并规格与结构化配置（合并时已经过人工批准），本提案自己新写的部署方案不算：
   - 部署方式：`environment.deploy.mode` 为 script / ci 时以 `environment.deploy` 中的 `script`、`workflow`、`trigger_script`、`status_script` 所指受保护脚本或工作流为依据；为 agent 时 `environment.deploy.plan_section` 所写标题须在已合并部署方案中有同名章节；`environment.deploy` 不存在时已合并部署方案须有该环境的部署步骤。
   - 回滚：`environment.deploy` 存在且 `current_ref` 非 null 时以 `openlogos deploy --rollback` 回到该版本为依据；`environment.deploy` 存在而 `current_ref` 为 null 时须有已合并的首次部署失败处置；`environment.deploy` 不存在时 `openlogos deploy` 不适用（`DEPLOY_NOT_CONFIGURED`），无论 `current_ref` 是否为 null，都须引用已合并部署方案中该环境的回滚或失败处置步骤。
   - smoke 证据：`logos/logos.config.json` 配置了 `smoke.command`，或存在默认 dispatcher `scripts/run-smoke.js` 时，以 `openlogos smoke --env <id>` 实际运行的结果为依据。
   - 本提案要实质修改其中某项时，该项视为缺依据。
6. **change-writer** 在 proposal 的决策澄清中写部署决定：目标环境 `source: policy`，reason 引用 `proposal_default_env`；「影响环境」写环境 id；所指环境 `require_approval` 为 true 时在「部署影响」注明部署会停在等待审批，配置了 `promote_from` 时注明需先在上游以同一 commit 通过 smoke。
7. **change-writer** 只就缺依据的项合并为一个问题向用户提问；全部有依据时不提问。
8. **用户** 回答缺项。
9. **change-writer** 以 `source: user` 记录回答，澄清完成。默认部署不构成部署执行授权，也不构成发布授权；change-writer 全程不写入、不修改 `proposal_default_env`。
