# D04：需要部署的项目必须由用户确认部署方案

### 状态

accepted

### 背景

部署会改变真实运行环境，通常同时决定目标环境、切换方式、失败影响、回滚路径和成功证据。过去 proposal 只要写出“需要部署”和一份部署文档，就可能被当成方案已经确定；但“Agent 写了一套推荐部署方案”不等于用户接受了该风险。`next --auto` 的执行授权也不能倒推用户已经同意某个尚未明确的部署选择。

本提案自身还需要把 OpenLogos 0.13.25 构建为本地 tarball 并安装到开发机 npm 全局环境，因此必须明确本地部署与 npm/GitHub 等公开发布的边界。

### 决策

当 proposal 声明需要部署时，部署方案必须作为 `category: deployment` 的高影响决定获得 `source: user` 的明确确认；决定至少覆盖目标环境、部署方式、回滚方案和成功/smoke 证据。未确认时 clarification 不得完成，`proposal_filled` 必须为 false，人工与 `--auto` 均停在 `write-proposal`。

部署方案确认与部署执行授权是两个不同层次：前者回答“采用什么方案”，后者回答“现在是否执行”。公开发布另用 `category: release` 表达，不能由本地/生产部署决定自然推出。

**例外：提案默认部署环境**（来源变更 proposal-default-environment，见 D15）：环境登记表配置了 `proposal_default_env` 时，该字段是用户事先做出的目标环境决定，需要部署的提案未另行指定目标环境时以它为准（`source: policy`），不再逐案确认目标环境。部署方式、回滚方案和成功/smoke 证据仍须有用户确认：已合并的部署方案、登记表 `deploy` 配置与 smoke 命令配置在合并时已经过人工批准，可以作为这三项的依据被引用，但必须覆盖实际情况——agent 方式的方案章节缺失、配置了 `deploy` 而首次部署没有回滚目标且无失败处置、未配置 `deploy` 而已合并方案没有该环境的回滚步骤、没有可运行的 smoke 命令，或本提案要实质修改其中某项时，仍须询问用户。是否需要部署自 default-deploy-env-and-spec-debt 起按 D16：配置了适用的提案默认环境时，新提案默认需要部署到该环境，用户本次明确说「这次不部署」或指定其他环境时按用户原话。默认值不构成部署执行或发布授权。本决定状态保持 accepted。

### 理由

1. 部署可能造成服务不可用、版本错装、数据不可逆变化或回滚失败，属于必须由风险承担者拍板的高影响事项。
2. proposal 现有“是否需要部署”字段提供确定性触发器，OpenLogos 能机器校验 deployment/user 决定是否存在，无需 CLI 理解全部自然语言。
3. 把目标、方式、回滚和成功证据同时纳入决定，可以防止只确认“要部署”却没有可执行、可验收、可恢复方案。
4. 将方案决定留在 write-proposal 内，复用 plan-exit，不需要新增部署澄清 gate 或生命周期状态。
5. 分离 deployment 与 release，能避免“安装本地 tarball”被误扩大为 npm publish、tag、GitHub Release、官网开放或 push。

### 备选方案

- **Agent 自动采用推荐部署方案**：拒绝。推荐不等于授权，且风险边界无法由 Agent 单方承担。
- **只要求部署文档存在**：拒绝。文档可以由 Agent 自动生成，不能证明用户确认了目标、回滚和成功标准。
- **到部署执行前才第一次询问方案**：拒绝。此时规格、实现和测试已经按假设完成，发现分歧会造成高成本返工。
- **新增独立 deployment-clarification gate**：拒绝。会改变第一版 flow 拓扑，并与 write-proposal 澄清和 plan-exit 重复。
- **部署决定同时代表公开发布**：拒绝。本地/生产环境变更与对外分发的影响对象、撤回方式和权限不同。

### 影响面

- proposal 部署声明与 `openlogos/clarification@1` 完成谓词。
- `change-writer` 的部署必问触发和逐问内容。
- CLI 的 `deployment-clarification-required`、`required_categories` 和 auto fail-closed。
- status/next JSON Schema、change-lint、S09 UT/ST。
- 部署方案、deploy 执行任务、smoke 用例和回滚记录。
- 所有未来声明 `deployment_required=true` 的 OpenLogos 项目提案。

### 来源

- 提案：`plan-decision-clarification`
- 议题：https://github.com/miniidealab/openlogos/issues/18
- 用户决定：需要部署时，部署方案必须成为用户确认的决策点；本提案完成后生成 0.13.25，仅部署到本机 npm 全局环境，并保留 0.13.24 回滚能力。
