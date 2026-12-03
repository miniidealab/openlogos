## MODIFIED — AC-LAYERED-LITE-03：简易档的提案集合
- **GIVEN** 简易档已开启，有活跃提案（layered-two-tier-scope 修改）
- **WHEN** 执行 `openlogos verify`
- **THEN** 提案集合为「本提案用例 ∪ 主链路用例」；受影响场景的用例不执行，`layers.affected` 为空，`layers.declaration.status` 为 `not_evaluated`
- **AND** 没有主链路小节时集合只含本提案用例，不因此判 FAIL；主链路小节写错或超过上限时仍在执行预跑命令之前判 FAIL
- **AND** 完整档在同一条件下另执行受影响场景的用例（见「分层验收两档语义纠正需求（layered-two-tier-scope）」）

## MODIFIED — AC-LAYERED-LITE-06：只跑本提案用例
- **GIVEN** 任一项目（layered-two-tier-scope 修改：`--proposal-only` 已删除）
- **WHEN** 执行 `openlogos layered enable --lite --proposal-only`；或配置中残留 `proposal_only: true` 时执行 `openlogos verify`
- **THEN** 前者按用法错误以 1 退出、不写文件，错误信息说明该参数已删除；后者的执行集合只由 `tier` 决定，`proposal_only` 不生效，并给出警告 `layered_proposal_only_ignored`（见 AC-LAYERED-TWO-TIER-05、06）

## ADDED — 分层验收两档语义纠正需求（layered-two-tier-scope）

> 来源：Team 需求池 openlogos #22「分层验收两档语义纠正：简易版只跑『本提案 + 主链路』，完整版只把有 delta 的场景计为受影响场景」（决策 C01～C05）。规则权威见功能规格 §2.121。本补充改变已开启分层验收的项目在提案级验收时执行哪些用例：简易档只执行本提案用例与主链路用例；完整档的受影响场景只计入有 delta 的场景（另含项目共享路径覆盖声明的场景）；删除 `--proposal-only`。分层验收未开启的项目、发布级验收的结论不变。

### 场景定义

- **触发条件**：
  - 现行规则下，简易档与完整档的提案集合相同，都是「本提案用例 ∪ 受影响场景用例 ∪ 主链路用例」；`--proposal-only` 又连主链路都不跑。没有一个档位能只跑「本提案 + 主链路」。用户 2026-12-03 指出：「分层验收就两个模式：简易版和完整版。简易版就是只跑『本提案 + 主链路』，完整版会把相关场景用例跑一遍」。
  - 受影响场景包括提案「受影响场景」段声明、却没有任何 delta 的场景，其全部用例也被执行。实测 layered-decl-fail-and-flow-timeline 的提案级验收执行了 1712 条（全项目 3323 条），其中 S08、S27 两个场景只来自声明。用户要求：「写提案时就应该只声明真正受影响的场景，不应该把没有相关 delta 的场景也算进来」。
- **用户价值**：
  - 简易档的提案级验收只跑本提案用例与主链路用例，验收时间与提案规模相称。
  - 完整档只回归真正改动过规格或测试的场景；声明写多了不会拖长验收。
  - 档位只有两个，生成指令、审批提示与报告的说明都只有两种。
- **主路径**：开启分层验收（简易档 `openlogos layered enable --lite`，或完整档 `openlogos layered enable`）→ 提案进入验收 → 简易档执行本提案用例与主链路用例；完整档另执行有 delta 的受影响场景 → 报告写明本档的范围 → 发布前 `openlogos verify --release` 做全量回归。

### 定义

| 概念 | 定义 |
|---|---|
| 简易档 | `verify.layered.tier` 为 `"lite"`：提案集合 P = C ∪ MP |
| 完整档 | `verify.layered.tier` 为 `"full"` 或缺省：提案集合 P = C ∪ A′ ∪ MP |
| 有 delta 的场景 | 本提案 delta 改到该场景的场景文档，或新增、修改、删除了该场景测试用例文档中的用例（`layers.affected.scenarios[].sources` 含 `delta`） |
| 共享路径覆盖的场景 | 项目在 `verify.layered.shared_paths` 中为被本提案改动的文件配置的覆盖场景（`sources` 含 `shared_path`）；完整档按用户确认的唯一例外整场纳入 |
| A′ | 有 delta 的场景与共享路径覆盖的场景的全部自动化用例 |
| 只来自声明的场景 | 在「受影响场景」段声明、`sources` 恰为 `["declared"]` 的场景 |
| 旧字段 `proposal_only` | 0.16.37～0.16.39 的 `verify.layered.proposal_only`；本版起不生效 |

### 验收条件

#### AC-LAYERED-TWO-TIER-01：简易档只执行本提案用例与主链路用例
- **GIVEN** 简易档已开启，有活跃提案；提案在 S01 新增一条用例，声明 `scenarios: [S02]`；S01 另有既有用例；S03 的主链路小节列出 UT-S03-01
- **WHEN** 执行 `openlogos verify`
- **THEN** 按实际执行的用例 ID 核对，恰为本提案用例与主链路用例；S01 的既有用例、S02 的用例都不执行
- **AND** `layers.affected` 的 `count` 为 0、`ids` 与 `scenarios` 为空；`layers.declaration.status` 为 `not_evaluated`、`detail` 为 `null`；`layers.expansion.level` 为 `"none"`
- **AND** 验收报告写明「简易档不评估受影响场景，相关场景由完整档或发布级验收覆盖」

#### AC-LAYERED-TWO-TIER-02：简易档不读声明与提案起点
- **GIVEN** 简易档已开启，有活跃提案
- **WHEN** 提案「受影响场景」段缺失、写成 `unknown`、引用不存在的场景，或声明 `shared_change: true`；或 guard 缺 `baseRef`、`baseRef` 本地不可达、项目不是 git 仓库；执行 `openlogos verify`
- **THEN** 都不判 `layered_declaration_unusable` 与 `layered_base_ref_unavailable`，执行集合与声明可用、起点可用时相同；`shared_change: true` 不使简易档扩大到全量
- **AND** 输出没有 `layers.base_ref` 与 `layers.shared_paths`，不给出 `layered_shared_change_unverified`、`layered_coverage_declaration_unusable`
- **AND** 没有活跃提案时照常全量（`no_active_change`）

#### AC-LAYERED-TWO-TIER-03：完整档只纳入有 delta 的场景
- **GIVEN** 完整档已开启；提案 delta 改到 S01 的测试用例文档，声明 `scenarios: [S02]`；S02 中 UT-S02-01 列在主链路小节，UT-S02-02 不在
- **WHEN** 执行 `openlogos verify`
- **THEN** S01 的全部自动化用例与主链路用例执行；S02 只来自声明，不额外纳入用例：UT-S02-01 经主链路照常执行，UT-S02-02 不执行（按实际执行 ID 核对）
- **AND** `layers.affected.scenarios` 列出 S02、`sources` 为 `["declared"]`，其用例不在 `layers.affected.ids` 中；报告把 S02 列为「该声明未额外纳入用例」，不写「本次未执行」
- **AND** 项目在 `verify.layered.shared_paths` 中为某路径配置了覆盖场景 S08、本提案改动该路径而没有 S08 的 delta 时，S08 整场执行（`sources` 含 `shared_path`）

#### AC-LAYERED-TWO-TIER-04：完整档其余规则不变
- **GIVEN** 完整档已开启
- **WHEN** 声明不可用、提案起点不可用、声明 `shared_change: true`，或没有活跃提案
- **THEN** 与 0.16.39 相同：前两种在执行预跑命令之前分别判 `layered_declaration_unusable`、`layered_base_ref_unavailable`；后两种扩大到全量

#### AC-LAYERED-TWO-TIER-05：删除 `--proposal-only`
- **GIVEN** 任一项目
- **WHEN** 执行 `openlogos layered enable --lite --proposal-only`，或 `--proposal-only` 出现在任何 `openlogos layered` 子命令上
- **THEN** 按用法错误以 1 退出，不写文件，错误信息说明该参数已删除
- **AND** 执行 `openlogos layered enable --lite` 时，配置中残留的 `proposal_only` 键被删除，其他键及其顺序与取值不变

#### AC-LAYERED-TWO-TIER-06：残留的 `proposal_only` 只给警告
- **GIVEN** 配置中有 `proposal_only: true`，提案 delta 触及的场景中有一条既不属于本提案、也不在主链路的既有用例
- **WHEN** 分别在 `tier: "lite"`、`tier: "full"` 与 `tier` 缺省时执行 `openlogos verify` 与 `openlogos layered status`
- **THEN** 执行集合只由 `tier` 决定：`tier: "lite"` 不执行该用例，`tier: "full"` 与缺省执行该用例
- **AND** 三种情形都给出警告 `layered_proposal_only_ignored`，写明旧字段已忽略与实际档位
- **AND** JSON 中 `layers.proposal_only`、`config.proposal_only`、`plan.proposal_only` 保留、恒为 `false`

#### AC-LAYERED-TWO-TIER-07：切片 checkpoint 的基线部分
- **GIVEN** 分层已开启的多切片提案，切片清单的范围为 `baseline`
- **WHEN** 执行某一片的 checkpoint
- **THEN** 基线部分为「本档位的提案集合去掉本提案用例，再去掉尚未轮到的本提案用例」：简易档即主链路用例，完整档即 A′ ∪ MP
- **AND** 范围为 `owned` 的清单不受档位影响

#### AC-LAYERED-TWO-TIER-08：与按模块限定范围并存
- **GIVEN** 简易档已开启
- **WHEN** 分别为：① 项目登记两个模块、都声明了 `paths`、没有配置 `verify.modules`，guard 缺 `baseRef`；② 单模块项目配置了 `verify.modules.core`；③ 同 ①，执行 `openlogos verify --all`
- **THEN** ① 照常计算模块范围并回落 `fallback-full`，简易档集合不变、不判失败；② 不读提案起点，输出没有 `data.scope`；③ 没有起点差异调用，`data.scope.mode` 为 `"all"`、模块清单为全部已登记模块，简易档集合不变
- **AND** 三种情形下 `openlogos layered status` 的 `plan.eligible_test_ids` 与随后正式验收的执行集合相同

#### AC-LAYERED-TWO-TIER-09：集合预览
- **GIVEN** 分层已开启，有活跃提案
- **WHEN** 执行 `openlogos layered status --format json`
- **THEN** `plan.active_change` 取自 guard 的活跃提案；简易档且未启用按模块限定范围时，命令不发出提案起点差异的 git 调用；`plan.eligible_test_ids` 与随后 `openlogos verify` 的执行集合相同

#### AC-LAYERED-TWO-TIER-10：change-lint 提示只来自声明的场景
- **GIVEN** 提案「受影响场景」段为 `assessed`，`scenarios` 中有场景没有任何 delta
- **WHEN** 执行 `openlogos change-lint`
- **THEN** 给出警告 `affected_scenarios_without_delta`，列出这些场景编号；不计违规、不改退出码
- **AND** 声明的场景都有 delta 时不给出该警告

#### AC-LAYERED-TWO-TIER-11：指引与提示同步
- **GIVEN** `openlogos init` / `sync` 生成的 AGENTS.md / CLAUDE.md、guard 的审批提示、change-writer 技能
- **THEN** 生成指令的简易档一段写明简易档只执行本提案用例与主链路用例、完整档另执行有 delta 的受影响场景，不再出现 `--proposal-only`；`openlogos layered enable --lite` 的审批提示写明同一范围，不再有 `--proposal-only` 的提示分支；change-writer 技能要求只声明有 delta 的场景
- **AND** 「分层验收开关的生成指令（layered-status-enable）」规定的那一段逐字不变；重复 `sync` 零变化

#### AC-LAYERED-TWO-TIER-12：进入本机全局安装态
- **GIVEN** 本提案部署到 test 环境（本机全局 CLI）
- **WHEN** 在一次性项目中用全局 CLI 执行
- **THEN** 安装态版本为 0.16.40；AC-LAYERED-TWO-TIER-01、02、03、05、06、10 的行为在安装态成立

### 取代说明

以下既有验收条件中与本节不一致的部分，自 0.16.40 起以本节为准：
- AC-LAYERED-LITE-01（完整档与简易档的集合相同）、02（`--proposal-only` 的写入）、04、05（简易档下的判失败与 `shared_change: true`）、08（`proposal_only` 时基线部分为空）、09（以 `--proposal-only` 开启）、10（`plan` 给出「是否只跑本提案用例」）、14（`--proposal-only` 的提示）、15（生成指令中的第二条命令）；AC-LAYERED-LITE-03、06 已随本变更修改。
- AC-LAYERED-STRICT-01（「两个档位的结论相同」改为只适用于完整档）、02（修正后集合中的受影响场景按 A′ 计）、03、04、07、10（只适用于完整档）、06（简易档的 `layers.expansion` 同样只取 `none` / `full`）。
- AC-VERIFY-TIER 与 AC-SHARED-COV 中「声明的场景并入受影响场景」「简易档给出共享路径明细与警告」的部分：完整档只纳入有 delta 与共享路径覆盖的场景，简易档不评估受影响场景。

### 非目标

- 不删除「受影响场景」段，也不改它的格式；完整档仍用它的 `shared_change` 要求全量、仍对不可用的声明判失败。
- 不把「声明了却没有 delta」判为 change-lint 违规。
- 不改主链路的规则（上限、结构检查、偶发不放行）与共享路径覆盖声明本身。
- 不新增配置字段；档位仍用 `verify.layered.tier`。
- 不改发布级验收与分层未开启时的行为。

### 追溯

- 功能规格：§2.121；修改 §2.118.1、§2.120.6。
- 规范：`spec/test-results.md`「分层验收两档（layered-two-tier-scope）」、`spec/cli-json-output.md` 同名小节、`spec/change-management.md`、`spec/agents-md.md`、`spec/pretooluse-guard.md`。
- 场景：`core-S13-verify-results.md`、`core-S09-change-management.md`、`core-S35-change-lint.md`、`core-S32-slice-planning.md` 中的「（layered-two-tier-scope）」各节。
