## ADDED — delta 正文标题层级需求（delta-heading-depth-guidance）

> 来源：Team 需求池 openlogos #35「change-lint / merge 遇到新建文档 delta 标题过深时直接抛异常崩溃，应报违规」、#36「change-writer 新建文档模板正文重复 ADDED 标题导致锚点不唯一，且未说明标题会降两级」（决策 C01～C05）。规则权威见功能规格 §2.129。本补充让标题过深的 delta 得到可原地修复的违规，并改正 change-writer 的新建文档写法；标题重定位规则本身与未越界 delta 的合成结果不变。

### 场景定义

- **触发条件**：markdown6 的提案 download-only-desktop（openlogos CLI 0.16.48，2026-12-05）新建需求文档、S34 场景实现与 S34 测试用例，三份 delta 都踩中：
  - 需求文档 delta 只有一个 `## ADDED — <标题>` 段，正文照搬已有需求文档的写法，以 `#` 写文档标题、`#####` 写验收条件。`openlogos change-lint` 与 `openlogos merge` 以 exit 1 退出、没有 JSON 信封，错误为「Delta 正文标题重定位超出 H1-H6」。RunLogos 只能判为 lint 不可用或合并失败，看不到原因。
  - 场景实现与测试用例 delta 按 change-writer 的 S39 场景模板写：`## ADDED — <标题>` 下第一行又写同名的 `# <标题>`。合成后出现两个同名章节，change-lint 报 `delta_section_anchor_unresolvable`。
- **用户价值**：
  - 标题写得过深时，作者在 change-lint 里拿到一条普通违规：哪一段、哪个标题、原来几级、下沉后几级，以及照着改就能通过的改法。
  - 按 change-writer 的指引新建整篇文档，一次写对，不再撞上同名章节或标题越界。
- **不变的部分**：
  - 正文标题的重定位规则：正文最浅标题不深于段标题下一级时整体下沉到下一级，其余标题保持相对层级；已经更深的不动。
  - 未越界 delta 的合成结果、change-lint 与 merge 的结论。
  - 同名章节仍按 `delta_section_anchor_unresolvable` 拒绝；Markdown 整文件封装仍只在新建目标时受理。
- **主路径**：作者按 change-writer 指引写新建文档 delta → `openlogos change-lint` 受理，或对越界标题报 `delta_heading_too_deep` → 作者按 `fix_hint` 修改 → change-lint 受理 → `openlogos merge` 落盘。

### 验收条件

以下「报出」指 `openlogos change-lint --format json` 以 exit 2 输出 success envelope，`data.violations` 含所述违规码；「受理」指 change-lint 不因该 delta 报违规。

#### AC-LINT-HEAD-01：标题过深报违规而不崩溃

- **GIVEN** 新建需求文档的 delta 只有一个顶层 `## ADDED — 某需求文档` 段，正文含 `# 某需求文档` 与 `##### 正常：……`
- **WHEN** 运行 `openlogos change-lint --format json`
- **THEN** 报出 `delta_heading_too_deep`，`path` 为该 delta，`message` 写明段的 op 与锚、越界标题的文本、原级别与下沉后的级别，`fix_hint` 给出改法
- **AND** 同一份 delta 不再另报 `delta_section_anchor_unresolvable`，其余检查照常给出结论

#### AC-LINT-HEAD-02：照着修复提示改后受理

- **GIVEN** 顶层 `ADDED` 段正文为 H2、H6 两个标题（下沉后为 H3、H7）
- **WHEN** 把两个标题整体上提为 H1、H5 后运行 change-lint；再改为保留 H2、只把 H6 上提为 H5 后运行
- **THEN** 前者仍报出 `delta_heading_too_deep`（整体上提不改变层级跨度）；后者受理
- **AND** 段标题为 H6 的 `MODIFIED` 正文含任一标题时报出；把这些标题改为加粗文字后受理

#### AC-LINT-HEAD-03：修改已有章节同样检查

- **GIVEN** delta 只有一个 `MODIFIED` 段，目标是 H5 章节，正文同时含 H3 与 H4 标题
- **WHEN** 运行 change-lint 与 merge
- **THEN** change-lint 报出 `delta_heading_too_deep`；merge 以同一结论拒绝，不再出现「lint 通过、merge 才拒绝」

#### AC-LINT-HEAD-04：已合并提案的修正照常检查

- **GIVEN** 提案首次合并时把一个 H5 章节改了名；随后把该 delta 改成以原名为锚的 `MODIFIED`，正文含 H3 与 H4 标题（原名只存在于合并基线）
- **WHEN** 运行 change-lint
- **THEN** 以合并基线为原内容重新合成并报出 `delta_heading_too_deep`
- **AND** delta 与已合并内容相同时不重放检查、不报

#### AC-LINT-HEAD-05：合并拒绝时不改规格

- **GIVEN** 提案含 AC-LINT-HEAD-01 的越界 delta
- **WHEN** 运行 `openlogos merge`
- **THEN** merge 按「change-lint 未通过」拒绝；新建目标不存在、已有目标内容不变、不写 `SPEC_MERGED`

#### AC-LINT-HEAD-06：未越界的 delta 不受影响

- **GIVEN** 正文标题未越界的 `ADDED` / `MODIFIED` delta，含正文最浅标题已深于段标题下一级的写法
- **WHEN** 运行 change-lint 与 merge
- **THEN** 合成结果与结论与修复前相同

#### AC-LINT-HEAD-07：change-writer 的新建文档写法

- **GIVEN** 按 change-writer 技能新建整篇场景实现、需求文档或测试用例文档
- **WHEN** 技能指引作者写 delta
- **THEN** 技能给出两种写法：整文件封装（首行 `## ADDED — <目标路径>（新文件，整文件）`，正文标题原样保留），或章节 `ADDED`（段标题即文档标题，段内不再写同名标题，正文标题从最浅到最深最多相差 3 级）
- **AND** S39 场景模板的正文从 `## 场景目标` 写起；按模板写出的新建场景 delta 经 change-lint 受理
- **AND** 英文技能含同一条标题层级规则

#### AC-LINT-HEAD-08：进入本机全局安装态

- **WHEN** 本提案部署到本机 test 环境
- **THEN** 全局 `openlogos --version` 为 `0.16.49`，与部署回执、源码候选版本一致；包内 change-writer 技能含新写法；全局 CLI 在一次性项目中对 AC-LINT-HEAD-01 的 delta 报出 `delta_heading_too_deep`、merge 拒绝且目标文件不存在，改用整文件封装后 change-lint 以 exit 0、`pass=true` 受理

### 追溯

- 功能规格：§2.129。
- 场景：`core-S35-change-lint.md`「S35 正文标题重定位越界（delta-heading-depth-guidance）」。
- 规范：`spec/cli-json-output.md`「change-lint 正文标题重定位越界（L4，delta-heading-depth-guidance）」。
- 技能：`skills/change-writer/SKILL.md`、`skills/change-writer/SKILL.en.md`。
- 测试：`core-S35-test-cases.md`「S35 正文标题重定位越界测试（delta-heading-depth-guidance）」；安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.49 正文标题重定位越界安装态 smoke（SMOKE-core-462～463）」。
