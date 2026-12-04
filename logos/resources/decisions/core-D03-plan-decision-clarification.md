# D03：OpenLogos 独占决策澄清协议与 proposal 状态事实源，RunLogos 负责交互执行和行为验收

### 状态

accepted

### 背景

Issue #18 要求在 plan 阶段加入逐问逐答的高影响决策澄清能力。该能力同时涉及 proposal 持久化、CLI 完成判据、JSON 输出、Agent 行为和宿主交互。如果 OpenLogos 与 RunLogos 各自维护一套完成状态或分别解析 Markdown，同一提案可能在两个工具中得到不同结论，跨会话恢复也会出现双写和漂移。

### 决策

OpenLogos 是决策澄清协议、`proposal.md` 持久化状态、完成谓词和 CLI JSON 契约的唯一事实源；RunLogos 等宿主只消费 CLI JSON，负责暂停/恢复、一次展示一个决定、接收用户答案和真实 Agent 行为验收，不复制完成判据或维护第二份权威状态。

### 理由

1. OpenLogos 已经拥有 proposal 模板、flow 派生、`proposal_filled` 和 status/next 输出，最适合提供确定性完成语义。
2. 将 `decisions/unresolved/impacts` 嵌入 proposal，可让 Git、归档和跨进程重读天然保留审计链，不依赖易失聊天上下文。
3. RunLogos 擅长 Driver 编排、UI 呈现和真实模型行为评测；把“是否一次只问一个、是否先查事实”放在宿主测试，避免 CLI 单测伪造模型行为已经达标。
4. 宿主只消费 `plan_state.clarification` 和完整 `next_decision`，可以支持其他 Driver，而不绑定 RunLogos 私有存储或第三方 grilling Skill。
5. 单一事实源使未知 schema、非法结构和 `--auto` 越门都能在 OpenLogos 侧统一 fail-closed。

### 备选方案

- **独立 `clarification.yaml`**：拒绝。第一版增加新的持久化产物，并产生 proposal 与 clarification 文件双写一致性问题。
- **RunLogos 私有状态表**：拒绝。宿主重启、换宿主或 CLI 独立运行时会丢失/分叉，形成第二事实源。
- **RunLogos 自行解析 proposal Markdown**：拒绝。复制 schema 和完成谓词，版本演进时容易与 CLI 结论不一致。
- **只修改 change-writer 文案**：拒绝。无法提供机器可读状态，也无法保证 `next --auto` 在未决事项前 fail-closed。
- **OpenLogos CLI 直接调用模型完成逐问**：第一版拒绝。会把确定性 CLI 与模型/宿主强绑定，增加依赖与不可测试行为。

### 影响面

- `proposal.md` 的 `openlogos/clarification@1` 结构与 CXX 局部记录。
- `change-writer` 的事实扫描、逐问、持久化和预算耗尽规则。
- `proposal_filled`、flow 前沿、change-lint 及历史兼容。
- status/next 的 `plan_state.clarification`、JSON Schema 1.2.0 与稳定 reason。
- RunLogos Driver 的暂停/恢复、单决定 UI、fake Agent 集成测试和真实 Agent 行为评测。
- 未来其他宿主必须复用 CLI JSON，不建立同等权威的私有状态机。

### 来源

- 提案：`plan-decision-clarification`
- 议题：https://github.com/miniidealab/openlogos/issues/18
- 设计参考：`logos/resources/reference/runlogos/decision-clarification-v1-implementation-plan.md`
