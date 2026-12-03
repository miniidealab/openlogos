## ADDED — S35 声明了却没有 delta 的受影响场景测试（layered-two-tier-scope）

> 覆盖场景 `core-S35-change-lint.md`「S35 声明了却没有 delta 的受影响场景（layered-two-tier-scope）」（Step 1～6、EX-35T.5～EX-35T.7），功能规格 §2.121.7，`spec/cli-json-output.md`「分层验收两档（layered-two-tier-scope）」中 change-lint 新警告一节；需求 AC-LAYERED-TWO-TIER-10。
>
> **夹具 LL**：同「S35 受影响场景声明与主链路小节检查测试（layered-verification）」。提案 `ll-demo` 的 delta 按用例设置；「受影响场景」段为 `assessment: assessed`、`shared_change: false`，`scenarios` 按用例设置（每项含 `id` 与非空 `reason`）。命令带 `--format json`，执行本仓构建后的 `cli/dist/index.js`。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S35-245 | 声明的场景没有 delta 时给出警告 | §2.121.7、Step 4～6、AC-LAYERED-TWO-TIER-10 | 夹具 LL；`deltas/test/core-S01-test-cases.md` 新增一条用例；声明 `scenarios: [S01, S02]` | `change-lint --format json` | 退出码 0、`pass=true`、不计违规；`warnings` 含一项 `code="affected_scenarios_without_delta"`，`scenarios` 恰为 `["S02"]`，`message` 说明完整档不会为它额外执行用例、简易档不评估受影响场景；不含 S01 |
| UT-S35-246 | 声明的场景都有 delta 时不给出警告 | §2.121.7、EX-35T.5 | 夹具 LL；`deltas/test/core-S01-test-cases.md` 新增一条用例，`deltas/prd/3-technical-plan/2-scenario-implementation/` 下改了 S02 的场景文档；声明 `scenarios: [S01, S02]` | `change-lint --format json` | `warnings` 不含 `affected_scenarios_without_delta`；退出码 0 |
| UT-S35-247 | 声明不可用时只按既有规则处理 | §2.121.7、EX-35T.6 | 夹具 LL；只有 S01 的测试 delta；声明分两臂：① `assessment: unknown`、`scenarios: [S02]`；② 删除「受影响场景」段 | 每臂 `change-lint --format json` | ① `warnings` 含 `affected_scenarios_unknown`、不含 `affected_scenarios_without_delta`；② `warnings` 含 `affected_scenarios_missing`、不含 `affected_scenarios_without_delta`；两臂退出码 0 |
| UT-S35-248 | 只改测试用例文档的非用例内容不算 delta 触及 | §2.121.7、EX-35T.7 | 夹具 LL；只有一份 `deltas/test/core-S02-test-cases.md`，只为 S02 新增「主链路用例」小节（不改用例表）；另有 S01 的测试 delta 新增一条用例；声明 `scenarios: [S01, S02]` | `change-lint --format json` | `warnings` 含 `affected_scenarios_without_delta`，`scenarios` 恰为 `["S02"]`；退出码 0 |
| UT-S35-249 | merge 之后按已合并的测试变更集判断 | §2.121.7、Step 4 | 夹具 LL；S01 的测试 delta 新增一条用例，声明 `scenarios: [S01, S02]`，经正常 merge 写入 `SPEC_MERGED` | merge 之后 `change-lint --format json` | 结论与 merge 前相同：`warnings` 含 `affected_scenarios_without_delta`，`scenarios` 恰为 `["S02"]` |
| UT-S35-250 | 同一份只改主链路小节的测试 delta：两个入口各自的结论 | §2.121.7、§2.109.5、EX-35T.7 | 同 UT-S35-248（未合并），项目已开启完整档分层验收 | ① `change-lint --format json`；② `verify --format json`（同 UT-S13-303 的入口） | ① `warnings` 含 `affected_scenarios_without_delta`，`scenarios` 恰为 `["S02"]`（change-lint 按合成前后的用例行判断，S02 未被触及）；② `data.layers.affected.scenarios` 中 S02 的 `sources` 含 `delta`（verify 侧未合并时按文件名并入的既有回退不变，同 UT-S13-303）；两条入口对同一份 delta 的结论按各自规则给出，互不改变 |
