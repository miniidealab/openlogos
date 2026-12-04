## ADDED — S11 spec_amend 投影的合并目标漂移测试（merged-target-protection）

> 覆盖功能规格 §2.123.2、§2.123.7；`spec/cli-json-output.md`「modules[].active_change.spec_amend 增量修正只读投影 > Schema」；需求 AC-MERGED-TARGET-03。夹具同 `core-S09-test-cases.md` 的夹具 MT。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S11-121 | spec_amend 投影与 merge 同判漂移 | §2.123.7、AC-MERGED-TARGET-03 | 夹具 MT | ① 无漂移；② 改 delta 并把 `spec/demo.md` 直接改成新合成结果；③ 在 ② 之外让 `core-S01-test-cases.md` 含 delta 之外的改动；④ delta 未变、`spec/demo.md` 被直接改 | 每次读 `status --format json` 的 `spec_amend`：① `drift_adoptable: []`、`drift_blocked: []`；② `pending: true`、`blocked_reason: null`、`drift_adoptable: ["spec/demo.md"]`；③ `blocked_reason: "drift"`、`drift_blocked` 恰为 `["logos/resources/test/core-S01-test-cases.md"]`、`drift_adoptable` 仍含 `spec/demo.md`；④ `pending: false`、`blocked_reason: null`、`drift_blocked: ["spec/demo.md"]`；文本输出在 ②③④ 给出漂移提示行 |

### 自动化与证据要求

- 写 OpenLogos reporter，测试名含对应 ID，`scenario_id="S11"`。
