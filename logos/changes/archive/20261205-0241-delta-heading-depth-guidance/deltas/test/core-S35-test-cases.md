## ADDED — S35 正文标题重定位越界测试（delta-heading-depth-guidance）

> 覆盖场景 `core-S35-change-lint.md`「S35 正文标题重定位越界（delta-heading-depth-guidance）」（Step 1～10、EX-35H.1～EX-35H.8），功能规格 §2.129，`spec/cli-json-output.md`「change-lint 正文标题重定位越界（L4，delta-heading-depth-guidance）」；需求 AC-LINT-HEAD-01～07；Team openlogos #35、#36；提案决策 C02～C04。测试代码写入 OpenLogos reporter，`scenario_id="S35"`。
>
> **夹具 HD**：`mktemp -d` 一次性 launched 项目（`logos/logos.config.json`、`logos/logos-project.yaml` 齐全，模块 `core`），主文档含：
> - `logos/resources/prd/2-product-design/1-feature-specs/core-01-feature-specs.md`：`## 1 总览` 下有 `### 1.1 分组`，其下 `#### 1.1.1 细项`，其下 `##### 1.1.1.1 条目`，其下 `###### 1.1.1.1.1 末级`（H2～H6 各一节，正文各一行）；
> - 活跃提案 `hd-demo`（`logos/.openlogos-guard` 指向它），`proposal.md` 与 `tasks.md` 为 change-lint 可通过的最小形态，`tasks.md` 的 `[delta]` 与实际 delta 一致；夹具自检：放入用例 delta 之前 change-lint exit 0、`data.pass=true`。
>
> 命令带 `--format json`，执行本仓构建后的 `cli/dist/index.js`；合成函数用例直接调用 `cli/src/lib/markdown-section-authority.ts` 的导出。「报出」指 change-lint exit 2、stdout 为 success envelope 且 `data.violations` 含所述码；「受理」指该 delta 不产生违规。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S35-251 | 新建文档的正文标题过深报违规（#35 原例） | EX-35H.1、§2.129.4、AC-LINT-HEAD-01 | 夹具 HD；`deltas/prd/1-product-requirements/core-02-new.md`（目标不存在），首行 `## ADDED — 某需求文档`，正文 `# 某需求文档`、一段文字、`##### 正常：登录成功`、一段文字 | `change-lint --format json` | exit 2；`data.violations` 恰含一条 `delta_heading_too_deep`，`path` 为该 delta，`message` 含 `ADDED`、锚「某需求文档」、标题「正常：登录成功」、原级别 H5 与重定位后 H7；`fix_hint` 含「最多相差 3 级」与「整文件」；不含 `delta_section_anchor_unresolvable`；进程未输出未捕获异常堆栈 |
| UT-S35-252 | 整体上提不能修复，缩小跨度后受理 | EX-35H.2、§2.129.2、AC-LINT-HEAD-02 | 夹具 HD；新建目标 `core-02-new.md` 的顶层 `ADDED` 段，正文三臂：① H2、H6；② H1、H5；③ H2、H5 | 每臂 `change-lint --format json` | ① ② 报出，`message` 中重定位后级别为 H7；③ 受理 |
| UT-S35-253 | 段标题为 H6 时正文不能有标题；H6 章节下不能新增子章节 | EX-35H.3、§2.129.2、AC-LINT-HEAD-02 | 夹具 HD；五臂：① `## MODIFIED — 1.1.1.1.1 末级`（H6），正文含 `### 说明`；② 同 ① 但把 `### 说明` 改为 `**说明**`；③ `## ADDED — 1.1.1.1.1 末级 > 新增`（父章节 H6，新增标题封顶为 H6），正文含 `### 说明`；④ 同 ③ 但把 `### 说明` 改为 `**说明**`；⑤ `## ADDED — 1.1.1.1 条目 > 新增`（父章节 H5，新增标题为 H6），正文只有普通文字 | 每臂 `change-lint --format json` | ① 报出 `delta_heading_too_deep`，`fix_hint` 含「普通段落或加粗」；② 受理；③ 报出 `delta_heading_too_deep`；④ 不再含 `delta_heading_too_deep`，仍报既有的 `delta_section_anchor_unresolvable`（新增标题与父章节同级，路径锚的父子关系不成立，delta-r1 F1）；⑤ 受理 |
| UT-S35-254 | 只含 MODIFIED 的越界：lint 与 merge 同一结论 | EX-35H.4、Step 7～10、AC-LINT-HEAD-03 | 夹具 HD；delta 只有 `## MODIFIED — 1.1.1.1 条目`（H5），正文含 `### 甲` 与 `#### 乙` | ① `change-lint --format json`；② `merge --format json` | ① 报出，`message` 含 `MODIFIED`、标题「乙」、原级别 H4、重定位后 H7；② exit 1，stderr 含 `[delta_heading_too_deep]` 与修复提示，错误信封码 `MERGE_ADMISSION_REJECTED`；`core-01-feature-specs.md` 字节不变，未写 `SPEC_MERGED` |
| UT-S35-255 | 已合并提案的修正按合并基线判定 | EX-35H.5、§2.129.4、AC-LINT-HEAD-04 | 夹具 HD；首次 delta 为 `## RENAMED — 1.1.1.1 条目`、正文一行 `1.1.1.1 条目（改名）`，经正常 merge 写入 `SPEC_MERGED` 与合并基线；此后工作树中只有「1.1.1.1 条目（改名）」，原名「1.1.1.1 条目」只存在于合并基线（delta-r1 F5） | ① 不改 delta，`change-lint --format json`；② 把 delta 改为 `## MODIFIED — 1.1.1.1 条目`（原名），正文含 `### 甲` 与 `#### 乙`，再 `change-lint --format json` | ① 不含 `delta_heading_too_deep`（摘要相同、冻结）；② 报出 `delta_heading_too_deep`，`message` 含 `MODIFIED`、锚「1.1.1.1 条目」、标题「乙」、原级别 H4、重定位后 H7——只有以合并基线为前态才能定位原名章节；若错误地读取工作树，原名不存在，得不到这条违规 |
| UT-S35-256 | 与其他违规并存 | EX-35H.6、§2.129.4 | 夹具 HD；UT-S35-251 的越界 delta，另加一份没有任何段标记的 `deltas/prd/2-product-design/1-feature-specs/core-01-feature-specs.md` | `change-lint --format json` | exit 2；`violations` 同时含 `delta_heading_too_deep`（越界 delta）与 `delta_missing_section_marker`（另一份 delta），各一条；两者都归 L4，`checks` 中 L4 的计数为 2 |
| UT-S35-257 | 合成函数：越界返回结构化失败，未越界结果不变 | EX-35H.7、§2.129.3、AC-LINT-HEAD-06 | 合成函数直接调用 | ① `composeSections` 等价入口（经 `evaluateAddedAnchorUniqueness` 与 `composeOpenLogosMarkdown`）对 UT-S35-251 的 delta；② `composeOpenLogosMarkdown` 对同一 delta；③ 对未越界的 delta 三臂：顶层 `ADDED` 正文 H2、H5；顶层 `ADDED` 正文最浅为 H4（已深于 H3，不下沉）；`MODIFIED — 1.1 分组` 正文 H4 | ① 不抛出；`evaluateAddedAnchorUniqueness` 返回 ok（越界不由它认领）；② 抛出，消息以「Delta 正文标题重定位超出 H1-H6：」开头；③ 三臂合成结果与修复前同输入的结果逐字节相同（以测试内固定的期望文本断言：H3、H6；H4 保持；H4 保持） |
| UT-S35-258 | 整文件封装不进入本判定 | EX-35H.8、§2.129.5 | 夹具 HD；新建目标 `core-02-new.md` 的 delta 首行 `## ADDED — logos/resources/prd/1-product-requirements/core-02-new.md（新文件，整文件）`，正文同 UT-S35-251 | ① `change-lint --format json`；② `merge --format json` | ① 受理；② 成功，目标文件字节等于控制行之后的正文，`#####` 标题原样保留 |
| UT-S35-259 | change-writer 技能文本 | §2.129.5、AC-LINT-HEAD-07 | 读取 `skills/change-writer/SKILL.md` 与 `skills/change-writer/SKILL.en.md` | ① 取中文技能「S39 场景 CREATE canonical 模板与结构 lint 收据 > canonical 输出模板」一节的模板围栏；② 取中文技能 Step 6 下「正文标题层级与新建整篇文档」一节；③ 取英文技能 Step 6 下「Body heading levels and new whole documents」一节 | ① 模板围栏内第一个标题为 `## 场景目标`，围栏内没有 H1 标题；② 含「最多相差 3 级」「整体上提无效」「（新文件，整文件）」与「不要再写与段标题同名的标题」；③ 含 `delta_heading_too_deep`、「at most 3 levels」与「（新文件，整文件）」 |

### 场景测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| ST-S35-41 | 真实 CLI：复现 #35，按修复提示改后合并 | Step 1～10、EX-35H.1、EX-35H.8、AC-LINT-HEAD-01、05 | 夹具 HD；提案只含 UT-S35-251 的越界 delta | ① `change-lint --format json`；② `merge --format json`；③ 把 delta 改为整文件封装（同 UT-S35-258）后依次 `change-lint --format json`、`merge` | ① exit 2，stdout 可解析为 success envelope，含 `delta_heading_too_deep`；② exit 1，`MERGE_ADMISSION_REJECTED`，`logos/resources/prd/1-product-requirements/core-02-new.md` 不存在，未写 `SPEC_MERGED`；③ change-lint exit 0，merge 成功，目标文件字节等于控制行之后的正文 |
| ST-S35-42 | 真实 CLI：按修正后的 S39 模板以两种写法新建场景文档 | §2.129.5、AC-LINT-HEAD-07 | 夹具 HD；场景正文取 UT-S35-259 ① 的模板围栏内容并填入真实文字（尖括号替换为非空内容，示例 ID 替换为 `EX-50.1`、`UT-S50-01`、`ST-S50-01`）。两臂各用一个全新夹具，提案新建 `deltas/prd/3-technical-plan/2-scenario-implementation/core-S50-demo.md`（目标不存在）：① 章节写法：首行 `## ADDED — S50：示例场景`，其后为场景正文；② 整文件写法：首行 `## ADDED — logos/resources/prd/3-technical-plan/2-scenario-implementation/core-S50-demo.md（新文件，整文件）`，其后第一行 `# S50：示例场景`，再接场景正文（delta-r1 F2） | 每臂 `change-lint --format json`，再 `merge` | 两臂 change-lint 均 exit 0、`data.pass=true`；merge 均成功。① 目标文件中「S50：示例场景」只作为一个 H2 标题出现，`场景目标` 为 H3，`EX-50.1：…` 为 H4；② 目标文件字节等于控制行之后的正文，`# S50：示例场景` 为 H1，`场景目标` 为 H2，`EX-50.1：…` 为 H3 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| EX-35H.1 | UT-S35-251、ST-S35-41 |
| EX-35H.2 | UT-S35-252 |
| EX-35H.3 | UT-S35-253 |
| EX-35H.4 | UT-S35-254 |
| EX-35H.5 | UT-S35-255 |
| EX-35H.6 | UT-S35-256 |
| EX-35H.7 | UT-S35-257 |
| EX-35H.8 | UT-S35-258、ST-S35-41 |
| Step 7～10（merge 准入） | UT-S35-254、ST-S35-41 |
| §2.129.5 技能写法 | UT-S35-259、ST-S35-42 |
| AC-LINT-HEAD-01～07 | UT-S35-251～259、ST-S35-41～42 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台；只在一次性临时目录中读写，不触碰本仓活跃提案与 `logos/resources/`。写 OpenLogos reporter，测试名含对应 ID，`scenario_id="S35"`。
- UT-S35-257 ③ 的期望文本写在测试内，不依赖旧版代码；UT-S35-259 直接读取仓库根 `skills/` 下的权威技能文件。
