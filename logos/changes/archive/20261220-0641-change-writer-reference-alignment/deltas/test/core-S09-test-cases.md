## ADDED — S09 change-writer 最小实现论证参照对齐提示（change-writer-reference-alignment）

针对需求 #42，在既有 `cli/test/s09-single-source-proposal.test.ts` 中新增单测，静态核对双语 `change-writer` 技能的 Step 4「最小实现论证 / Minimal Implementation Rationale」要点内容与落位（不新增独立单测文件、不重复搭建全链路项目初始化；随包插件副本 `plugin/skills/change-writer/SKILL.md` 与 `cli/asset-manifest.json` 一致性复用验收预跑 `test-with-assets-check`，未增设校验/模板复用既有 `UT-S09-360` / `UT-S09-361`）。

| 用例 ID | 用例名称 | 前置条件 | 操作步骤 | 预期结果 | 需求追溯 |
|---|---|---|---|---|---|
| UT-S09-605 | change-writer 双语「最小实现论证」参照对齐提示落位与原句核对 | 读取仓内权威源文件 `skills/change-writer/SKILL.md` 与 `skills/change-writer/SKILL.en.md` | 1. 提取中文 `### Step 4: 生成 proposal.md` 下的 `- **最小实现论证**` 列表项（截止至下一个列表项之前）；2. 提取英文 `### Step 4: Generate proposal.md` 下的 `- **Minimal Implementation Rationale**` 列表项（截止至下一个列表项之前），归一连续空白；3. 核对两处列表项各自包含对应参照对齐原句，且仍维持无新增检查约束的自律声明；4. 核对 `proposalTemplate('zh', ...)` 与 `proposalTemplate('en', ...)` 的「最小实现论证」脚手架未引入额外输出模板字段或检查项 | 中文列表项包含逐字原句「用户指定参照时，优先复用其实现，逐项对齐实际行为，只保留有明确需求或可验证技术依据的差异。」且保留「这一段不受任何检查约束，完全靠自律」；英文列表项包含等价原句「When the user specifies a reference, prefer reusing its implementation, align actual behavior item by item, and keep only differences backed by explicit requirements or verifiable technical grounds.」且保留「Nothing checks this section — it rests entirely on self-discipline.」；脚手架未增加新模板项；全平台自动运行 | openlogos #42、C02、C03 |

### 自动化与证据要求

- 用例自动执行，不带 `[manual]` 标记，不限平台；落在既有 `cli/test/s09-single-source-proposal.test.ts` 内，随现有测试集与 OpenLogos reporter 上报（测试名含 `UT-S09-605`，`scenario_id="S09"`）。
