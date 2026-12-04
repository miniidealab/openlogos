# D05：切片验收事实所有权与恢复编排边界

### 状态

accepted

### 日期

2026-08-15

### 背景

多切片提案会在规格合并时一次性定义全部测试 ID，但实现和 reporter 按切片交付。若 `verify` 把未来切片测试纳入当前覆盖率分母，合法的分步实现会被误判为失败；若宿主再自行解析 `tasks.md` 修正该结论，则 OpenLogos 与宿主会形成两套验收事实。

### 决策

OpenLogos 是测试—切片 manifest、checkpoint/final Gate、marker、迭代账本和恢复动作的唯一事实所有者；RunLogos 等宿主只消费 OpenLogos 输出的结构化动作，负责 Agent 调度、完成屏障与有界重试，不自行推导测试归属或验收结论。

### 理由

该边界让 CLI、Skill、报告和自动化宿主对同一磁盘状态得到相同结论。切片身份与测试归属由 `TEST_SLICE_MANIFEST.json` 固化，checkpoint 只验证当前可交付范围，final 仍验证全部已定义测试。缺少或可恢复失效的 manifest 属于规划恢复事件，不属于测试失败，因此不会污染 `VERIFY_FAIL` 或代码 repair budget。

### 备选方案

- **仅在 RunLogos 忽略 incomplete coverage**：否决。宿主会绕开 CLI Gate，其他消费者仍得到错误结论。
- **每个宿主解析 `tasks.md` 并维护私有 checkpoint**：否决。自然语言任务不是稳定协议，多宿主实现会漂移。
- **缺 manifest 时终止并等待人工处理**：否决。该状态可由 `slice-planner` 确定性重建，应走可恢复编排。

### 影响面

- `openlogos verify/status/next` 必须校验 manifest 并区分 `slice-checkpoint` 与 `final`。
- `slice-planner` 必须原子生成或重建 manifest，并保持既有切片身份。
- `LOOP_ITERS` 必须记录稳定 `attempted_slice_id`，未来切片 pending 不消耗 repair budget。
- RunLogos companion change 必须消费 `next_node.id=plan-slices`，派发 Agent 并以 OpenLogos 可重算的有效性作为完成屏障。

### 来源

- 提案：`make-verify-slice-aware`
- 问题证据：`logos/resources/reference/bug-report-slice.md`
- 用户决策：C01、C02
