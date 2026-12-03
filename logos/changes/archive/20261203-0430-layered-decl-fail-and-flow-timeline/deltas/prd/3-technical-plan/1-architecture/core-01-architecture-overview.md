## MODIFIED — 60.6 失败与降级

| 情形 | 行为 |
|---|---|
| 声明缺失、非法、无法评估、场景不存在（声明的共享标志不为真） | 执行前判 FAIL `layered_declaration_unusable`，不执行命令；两个档位相同（60.9） |
| 提案起点不可用（声明的共享标志不为真） | 执行前判 FAIL `layered_base_ref_unavailable`，不执行命令，不计入修复迭代（60.9） |
| 未扩大到全量且提案集合为空（分层开启，两个档位） | 执行前判 FAIL `layered_set_empty`，不执行命令（60.8） |
| 声明的共享标志为真（不论声明其余部分与提案起点是否可用） | 扩大到全量，不失败 |
| 没有活跃提案 | 扩大到全量，不失败 |
| 共享改动 | 不扩大；按覆盖声明并入场景或给出未验证警告 |
| 主链路小节结构错误、超限（分层开启） | 执行前判 FAIL，不执行命令 |
| 主链路用例偶发（分层开启） | 执行后判 FAIL |
| 测试入口未按清单收窄 | 门禁仍只采信执行集合；上报了集合外结果时告警；命令退出状态照常计入（因集合外失败而非零退出仍是 `pre_run_failed`） |
| 切片 checkpoint 中 pending 用例被提前上报 | 既有越界判定不变 |
| 发布级运行中出现没有平台原因的跳过 | FAIL `case_tier_mismatch`，不构成有效结论中的通过 |
| 发布级前置条件不满足 | 拒绝，不产生结论 |
| 发布级运行期间提交或工作区变化 | FAIL `release_commit_changed`，记录归执行前固定的提交 |

## ADDED — 60.9 声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）

> 来源变更：layered-decl-fail-and-flow-timeline（openlogos #20、#14；决策 C01～C05）。功能规格见 §2.120；场景见 `core-S13-verify-results.md`「S13 分层验收：声明不可用与提案起点不可用判失败（layered-decl-fail-and-flow-timeline）」。60.8 表中「`tier: "lite"` 改变第 2 级扩大」一行与「不改变第 1 级全量中的提案起点不可用」，以本节为准。

**扩大只剩两种来源，按模块一级删除。** 三层集合计算中，提案起点不可用与声明不可用不再进入扩大规则，改为两个执行前门禁原因；扩大只来自「没有活跃提案」与「声明要求全量」，都直接到全量。原第 2 级（按模块）及其对分层口径模块范围（§2.114.6）的依赖一并删除，三层集合计算不再需要模块范围输入来决定扩大级别。档位（60.8）因此只剩 `proposal_only` 一个作用。

**复用同一个执行前出口。** 两个新原因与主链路结构类原因、空集合共用 60.8 所述出口：环境预检之后、预跑命令之前；不执行命令、不读结果文件、历史 `result_source` 为 `none`。三层集合计算返回的执行前原因按「起点 → 声明 → 主链路结构 → 主链路超限 → 空集合」取第一个；verify 的既有判定仍让 `test_change_set_invalid` 排在其前。`layered status` 的 `plan.gate_block` 读取同一返回值，与 verify 一致。

| 组件 | 本节的改变 |
|---|---|
| 三层集合计算（`layered-verify`） | 起点与声明不可用由「扩大」改为「执行前原因」；删除按模块一级；输出起点原因 `layers.base_ref` |
| verify | 报告新增两个原因小节；免计次集合加入 `layered_base_ref_unavailable`；删除简易档的「声明不可用不扩大」警告 |
| change-lint | 两条警告的文字，级别不变（不读分层开关） |
| `next --auto` 的 plan-exit 放行 | `PLAN_APPROVED` 由空文件改为带 `approved_at` 的 JSON；已存在不改写 |

**批准时间是写入方的事，读取方不变。** `PLAN_APPROVED` 仍是「存在即已批准」的状态源，UI provenance 的严宽判定只看 `ui_prototype_rendered` 等字段，新 body 判 `legacy`。Team 从远端提交读取 `approved_at` 还原「写规格」阶段的开始时间；本仓归档时把五个流程标记随提案正文强制入库（仓库做法，不属 CLI 行为）。

追溯：需求 AC-LAYERED-STRICT-01～12、AC-PLAN-APPROVED-AT-01～03；功能规格 §2.120。
