## MODIFIED — 决策

当 proposal 声明需要部署时，部署方案必须作为 `category: deployment` 的高影响决定获得 `source: user` 的明确确认；决定至少覆盖目标环境、部署方式、回滚方案和成功/smoke 证据。未确认时 clarification 不得完成，`proposal_filled` 必须为 false，人工与 `--auto` 均停在 `write-proposal`。

部署方案确认与部署执行授权是两个不同层次：前者回答“采用什么方案”，后者回答“现在是否执行”。公开发布另用 `category: release` 表达，不能由本地/生产部署决定自然推出。

**例外：提案默认部署环境**（来源变更 proposal-default-environment，见 D15）：环境登记表配置了 `proposal_default_env` 时，该字段是用户事先做出的目标环境决定，需要部署的提案未另行指定目标环境时以它为准（`source: policy`），不再逐案确认目标环境。部署方式、回滚方案和成功/smoke 证据仍须有用户确认：已合并的部署方案、登记表 `deploy` 配置与 smoke 命令配置在合并时已经过人工批准，可以作为这三项的依据被引用，但必须覆盖实际情况——agent 方式的方案章节缺失、配置了 `deploy` 而首次部署没有回滚目标且无失败处置、未配置 `deploy` 而已合并方案没有该环境的回滚步骤、没有可运行的 smoke 命令，或本提案要实质修改其中某项时，仍须询问用户。是否需要部署自 default-deploy-env-and-spec-debt 起按 D16：配置了适用的提案默认环境时，新提案默认需要部署到该环境，用户本次明确说「这次不部署」或指定其他环境时按用户原话。默认值不构成部署执行或发布授权。本决定状态保持 accepted。
