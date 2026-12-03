## MODIFIED — 2.118.1 档位

| 档位 | 配置 | 提案集合 P | 受影响场景 |
|---|---|---|---|
| 完整档 | `tier: "full"`（缺省） | C ∪ A′ ∪ MP | 只纳入有 delta 的场景与共享路径覆盖的场景（§2.121.3） |
| 简易档 | `tier: "lite"` | C ∪ MP | 不评估（§2.121.2） |

- 档位只在 `verify.layered.enabled` 为 `true` 时起作用，只影响提案级验收（含切片 checkpoint）。发布级验收恒为全量，不读取档位。
- 自 0.16.40（layered-two-tier-scope）起只有这两个档位：`proposal_only` 不再生效，执行集合只由 `tier` 决定（§2.121.5）。0.16.37～0.16.39 的第三种组合「简易档，只跑本提案用例（P = C）」已删除。
- 三层集合仍在 `computeLayeredPlan` 一处计算；档位决定 P 取哪几层、是否评估受影响场景。verify、切片状态派生与集合预览（§2.118.7）共用同一份计算。

## MODIFIED — 2.120.6 档位

0.16.39 起两个档位的扩大规则与门禁原因曾一度相同。自 0.16.40（layered-two-tier-scope，§2.121）起：§2.120.1～§2.120.4 的两种判失败只适用于完整档；简易档不评估受影响场景，不读声明与提案起点，不判这两种失败，提案集合为 C ∪ MP。`openlogos layered enable --lite`、配置字段 `tier` 与 `layered status` 的输出结构不变；`--proposal-only` 删除。

## ADDED — 2.121 分层验收两档：简易档只跑本提案与主链路，完整档只执行有 delta 的场景（layered-two-tier-scope）

> 来源变更：layered-two-tier-scope（Team 需求池 openlogos #22；决策 C01～C05）。需求见 `core-01-requirements.md`「分层验收两档语义纠正需求（layered-two-tier-scope）」。§2.118.1、§2.120.6 已随本变更修改；§2.109.5、§2.109.6、§2.109.9、§2.113.1、§2.113.3、§2.113.6、§2.114.2、§2.118.2～§2.118.7、§2.118.9、§2.118.10、§2.120.1～§2.120.4 中与本节不一致之处以本节为准。分层未开启时的行为、发布级验收不变。

用户的取舍（2026-12-03）：「分层验收就两个模式：简易版和完整版。简易版就是只跑『本提案 + 主链路』，完整版会把相关场景用例跑一遍」；「写提案时就应该只声明真正受影响的场景，不应该把没有相关 delta 的场景也算进来」。

### 2.121.1 两个档位

| 档位 | 提案集合 P | 受影响场景 | 声明与提案起点 |
|---|---|---|---|
| 简易档（`tier: "lite"`） | C ∪ MP | 不评估 | 不读取；不判 §2.120.1、§2.120.2 的失败 |
| 完整档（`tier: "full"`，缺省） | C ∪ A′ ∪ MP | A′ 只取有 delta 的场景与共享路径覆盖的场景 | 照 §2.120：不可用时判失败，`shared_change: true` 时全量 |

- C、MP 的定义与来源不变：C 为经校验的 `SPEC_MERGED.test_change_set`；MP 为测试规格「主链路用例」小节的用例（§2.109.3），独立收集。
- 没有活跃提案时两档都扩大到全量（`no_active_change`），同 0.16.39。
- 集合为空（§2.118.4）、主链路结构错误与超限（§2.109.10）、`test_change_set_invalid` 的执行前判定两档都照常适用。

### 2.121.2 简易档

- **集合**：有活跃提案时 P = C ∪ MP。`layers.expansion` 为 `{level: "none", reasons: []}`；声明（包括 `shared_change: true`）不影响简易档的集合。需要全量时改用完整档并声明 `shared_change: true`，或执行 `openlogos verify --release`。
- **不评估受影响场景**：有活跃提案时 `layers.affected` 为 `{count: 0, ids: [], scenarios: []}`；`layers.declaration` 为 `{status: "not_evaluated", detail: null}`（`not_evaluated` 为新增取值）。验收报告「验收范围」写明「简易档不评估受影响场景，相关场景由完整档或发布级验收覆盖」。
- **不读声明与提案起点**：简易档的分层选集不读取 `proposal.md` 的「受影响场景」段，不调用 `resolveProposalChangedFiles`（§2.96.6），不计算改动文件。因此：
  - 不判 `layered_declaration_unusable` 与 `layered_base_ref_unavailable`；
  - `layers.base_ref`、`layers.shared_paths` 不出现；
  - 不给出 `layered_shared_change_unverified`、`layered_coverage_declaration_unusable` 两条警告。
- **执行前原因**：只剩 `test_change_set_invalid` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty`（P 为空：本提案没有用例且没有主链路用例）。主链路问题恒为阻塞，原「只跑本提案用例」下降为提示的规则（§2.118.3、§2.118.6）随之删除。
- **集合预览与提案名**：`openlogos layered status` 的 `plan` 以 guard 的 `activeChange` 取活跃提案名（提案目录存在时），不再为取名调用 `resolveProposalChangedFiles`。未启用按模块限定范围时，简易档的预览与正式验收都不发出提案起点差异的 git 调用。

### 2.121.3 完整档

- **A′ 的取值**：AS 中 `sources` 含 `delta` 或 `shared_path` 的场景的全部自动化用例。
  - `delta`：本提案 delta 改到该场景的场景文档，或新增、修改、删除了该场景测试用例文档中的用例（§2.109.5 的既有判定不变）。
  - `shared_path`：项目在 `verify.layered.shared_paths` 中为被本提案改动的文件配置的覆盖场景（§2.114.3）。改动命中该路径时，即使本提案没有该场景的 delta 也整场纳入——这是用户确认的唯一例外（C03）：覆盖声明由项目在提案之前配置，不是提案作者的声明。
- **只来自声明的场景**（`sources` 恰为 `["declared"]`）：在 `layers.affected.scenarios` 中照常列出，用例不并入 `layers.affected.ids`，不额外纳入 P。同一场景中属于本提案（C）或主链路（MP）的用例照常经 C、MP 入选执行。报告在「验收范围」中单列这些场景，写「该声明未额外纳入用例」，不写「本次未执行」。
- **其余规则不变**：§2.120 的两种判失败、`shared_change: true` 与没有活跃提案时的全量、共享路径没有覆盖时的警告（§2.114.2）、改动文件与起点的读取。

### 2.121.4 切片 checkpoint

- `verify_scope` 为 `baseline`：基线部分为「本档位的 P 去掉本提案用例，再去掉 pending」——简易档即 MP 去掉 pending；完整档即 A′ ∪ MP 去掉 pending。扩大到全量时基线部分与分层未开启时相同。
- `verify_scope` 为 `owned`：不受档位影响。
- final verify 的执行集合 E 等于 P。

### 2.121.5 删除 `--proposal-only` 与旧字段的兼容

- **参数**：`openlogos layered enable` 不再接受 `--proposal-only`。该参数出现在任何 `openlogos layered` 子命令上都是用法错误（退出码与既有用法错误相同，不写文件），错误信息说明该参数已删除。
- **写入**：`openlogos layered enable --lite` 写入 `enabled: true`、`tier: "lite"`，并删除残留的 `proposal_only` 键；不带参数的 `enable` 写回 `tier: "full"` 并删除该键（同既有规则）；`disable` 只写 `enabled: false`，不动其他键。
- **读取**：`proposal_only` 在任何档位都不生效，执行集合只由 `tier` 决定。字段为 `true` 时，verify 与 `layered status` 给出警告 `layered_proposal_only_ignored`（`{code, ids: [], tier}`，`tier` 为实际档位），文本写明「旧字段 proposal_only 已忽略，本次按<实际档位>执行」。旧配置中该字段只在 `tier: "lite"` 时生效，因此用过它的项目都按简易档执行；`tier: "full"` 或缺省时照旧是完整档。字段取值非法时只给这条警告，不再给 `layered_config_invalid`。
- **输出兼容**：`layers.proposal_only`、`layered status` 的 `config.proposal_only` 与 `plan.proposal_only` 保留、恒为 `false`；验收历史的 `layers` 摘要不变。`layered_field_invalid`（§2.118.6）不再检查 `verify.layered.proposal_only`。

### 2.121.6 与按模块限定范围并存

简易档对声明与起点的免读只针对分层选集。按模块限定范围（§2.96）按 §2.96.2 的既有顺序照旧计算：

1. 传入 `--all`：直接取全部已登记模块（`data.scope.mode` 为 `"all"`），不读提案起点、不回落；
2. 未传 `--all`、且项目登记了多于一个模块且至少一个模块声明了非空 `modules[].paths`（与是否配置 `verify.modules` 的模块命令无关）：读取提案起点，起点不可用时按既有规则回落（`data.scope.mode` 为 `"fallback-full"`）；
3. 其余情况（单模块，即使配置了 `verify.modules.core`；或没有任何模块声明 `paths`）：未启用，不计算模块范围、不读提案起点、没有 `data.scope`。

模块范围只决定 `data.scope`、命令组与 `owned` checkpoint 的范围内用例，不改变简易档的集合，不判失败。命令组：未传 `--all` 时简易档取 P 中用例所属模块的命令组；传入 `--all` 时为全部已登记模块，沿用既有规则。`plan.eligible_test_ids` 与正式验收的执行集合一致。

### 2.121.7 change-lint 的提示

- 新增警告 `affected_scenarios_without_delta`：「受影响场景」段可用（`assessment: assessed`），且 `scenarios` 中有场景不在本提案 delta 触及的场景之内时给出，`scenarios` 列出这些编号。不计违规、不改退出码、不挡 merge。
- 「delta 触及」与 verify 共用同一条规则（§2.109.5）：改了该场景的场景文档；或逐份测试用例文档比较前后的用例行，有用例被新增、修改或删除。只改主链路小节、覆盖说明、追溯表、导言的测试用例文档不算触及。共用的是这条逐文档比较规则，不是某个函数的回退行为：
  - change-lint 在三个阶段都按用例行比较：首次合并前，用 L4 已有的合成后态测试文档与合成前字节（与 L4 测试 ID 检查同一次合成）；`SPEC_MERGED` 之后，用已合并的测试变更集；修正待应用时，用合并基线叠加修正后 delta 的有效视图。
  - verify 侧的 `layeredDeltaTouchedScenarioIds` 保留既有的回退：提案尚未合并、测试变更集无效或无法逐份文档判断时，有这份文档的 delta 即并入（§2.109.5，UT-S13-303 不变）。
  - 因此同一份「只新增主链路小节」的测试 delta，在合并前 change-lint 判为未触及并给出警告（UT-S35-248），verify 在未合并时仍按文件名并入（UT-S13-303）；合并之后两侧一致。
- 提示文字：「受影响场景声明中的 <编号> 没有本提案的 delta：完整档不会为它额外执行用例，简易档不评估受影响场景。只声明有 delta 的场景；确实受波及而没有改动规格或测试时，补对应的 delta，或声明 `shared_change: true`」。

### 2.121.8 指引、提示与报告

- **生成指令**（`spec/agents-md.md`「分层验收开关的生成指令：简易档」）：简易档只执行本提案用例与主链路用例；完整档另执行有 delta 的受影响场景；不再出现 `--proposal-only`。layered-status-enable 规定的那一段逐字不变。
- **guard 审批提示**（`spec/pretooluse-guard.md`「分层验收开关的档位参数」）：`enable --lite` 的提示写明简易档的范围；删除 `--proposal-only` 的提示分支——命令中出现该参数时按带不带 `--lite` 选择提示，由 CLI 报告用法错误。受限类别 `layered-enable` 不变。
- **change-writer 技能**：「受影响场景」段只声明有 delta 的场景；说明简易档不使用该段决定集合，完整档只执行有 delta 的场景。
- **报告**：级别标签不变（完整档「提案级（分层）」、简易档「提案级（简易）」）；「只跑本提案用例」一行删除；简易档写「简易档不评估受影响场景」；完整档单列只来自声明的场景。

### 2.121.9 兼容性与已知限制

- 已开启简易档的项目（含本仓）：提案级验收不再执行受影响场景的用例，回归更多依赖主链路与发布级验收。
- 已开启完整档的项目：只来自声明的场景不再整场执行；需要回归它们时补对应 delta，或声明 `shared_change: true`。
- 简易档的提案在声明写坏、起点不可用时不再判失败；完整档仍判失败。
- 验收历史中旧记录的 `layers` 摘要原样有效。

### 2.121.10 实现映射与追溯

| 规则 | 位置 |
|---|---|
| 2.121.1～2.121.4 | `cli/src/lib/layered-verify.ts` `computeLayeredPlan`：按档位取 P；简易档跳过声明、起点与受影响场景；完整档 A′ 按来源过滤 |
| 2.121.2 集合预览 | `cli/src/commands/verify.ts` `previewLayeredPlan`：以 guard 的 `activeChange` 取名 |
| 2.121.5 | `cli/src/lib/verify-config.ts`（`normalizeLayeredConfig`）、`cli/src/lib/layered-check.ts`、`cli/src/commands/layered.ts`、`cli/src/index.ts`；`spec/logos.config.schema.json` |
| 2.121.2、2.121.3 报告与 JSON | `cli/src/commands/verify.ts`；`spec/schema/verify.schema.json`（`declaration.status` 新增 `not_evaluated`） |
| 2.121.7 | `cli/src/lib/change-lint.ts` |
| 2.121.8 | `cli/src/commands/init.ts`、`plugin/bin/guard-check` 及各宿主 guard 副本、`skills/change-writer/SKILL.md` |

- 需求：AC-LAYERED-TWO-TIER-01～12；修改 AC-LAYERED-LITE-03、06。
- 场景：`core-S13-verify-results.md`「S13 分层验收两档（layered-two-tier-scope）」；`core-S09-change-management.md`、`core-S35-change-lint.md`、`core-S32-slice-planning.md` 的对应各节。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.40 本机测试环境发布（layered-two-tier-scope）」。
