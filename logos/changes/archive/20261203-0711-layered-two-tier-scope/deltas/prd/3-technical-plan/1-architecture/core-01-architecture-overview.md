## ADDED — 60.10 分层验收两档（layered-two-tier-scope）

> 来源变更：layered-two-tier-scope（openlogos #22；决策 C01～C05）。功能规格见 §2.121；场景见 `core-S13-verify-results.md`「S13 分层验收两档（layered-two-tier-scope）」。60.8 档位表与 60.9 中「档位只剩 `proposal_only` 一个作用」以本节为准。

**档位决定三层集合计算取哪几层。** `computeLayeredPlan` 仍是唯一的集合计算，按 `tier` 分两条路径，不新增第二套计算：

| 档位 | 读取的输入 | P | 输出的受影响场景 |
|---|---|---|---|
| 简易档 | `SPEC_MERGED.test_change_set`（C）、测试规格的主链路小节（MP） | C ∪ MP | 空；`declaration.status` 为 `not_evaluated` |
| 完整档 | 另读「受影响场景」段、提案起点与改动文件、`shared_paths` | C ∪ A′ ∪ MP | 按来源列出；只来自声明的场景列出但不并入 A′ |

- 简易档不调用提案起点与改动文件计算，因此 60.9 的两个执行前原因（起点、声明）只在完整档产生；简易档的执行前原因只剩主链路结构、主链路超限与空集合（`test_change_set_invalid` 仍由 verify 排在最前）。
- 完整档的 A′ 由既有的场景来源标注（`declared` / `delta` / `shared_path`）过滤得到：只保留含 `delta` 或 `shared_path` 的场景，不新增判定。

**模块范围与分层选集分开。** 按模块限定范围（§2.96）只决定 `data.scope`、命令组与 `owned` checkpoint 的范围内用例，按 §2.96.2 的既有顺序计算：`--all` 直接取全部模块；多模块且有模块声明 `paths` 时读取起点并可能回落；否则未启用。简易档的「不读起点」只约束分层选集，不改变这条路径。

**集合预览的提案名取自 guard。** `layered status` 的 `plan` 以 guard 的 `activeChange` 判断有无活跃提案，不再为此调用提案起点计算；未启用模块范围的简易档项目，预览不发出起点差异的 git 调用。

| 组件 | 本节的改变 |
|---|---|
| 三层集合计算（`layered-verify`） | 按档位取 P；简易档跳过声明、起点与受影响场景；完整档 A′ 按来源过滤 |
| 配置读取（`verify-config`）与开关（`layered`、`layered-check`） | `proposal_only` 不再生效、残留时警告；`--proposal-only` 删除；`enable --lite` 清除残留键 |
| verify 报告与 JSON | 简易档写「不评估受影响场景」；完整档单列只来自声明的场景；`declaration.status` 新增 `not_evaluated` |
| change-lint | 新警告 `affected_scenarios_without_delta`；「delta 触及」与 verify 共用逐文档比较用例行的规则，合并前用 L4 的合成结果判断（verify 未合并时的按文件名回退不用于 lint） |
| guard、生成指令、change-writer 技能 | 两档的说明；删除 `--proposal-only` 分支 |

**失败与降级。**

| 情形 | 行为 |
|---|---|
| 配置残留 `proposal_only` | 档位只由 `tier` 决定，给出警告并写明实际档位，不改变门禁结论 |
| 简易档、声明写坏或起点不可用 | 不判失败，集合不变 |
| 完整档、声明写坏或起点不可用 | 照 60.9 判失败 |

追溯：需求 AC-LAYERED-TWO-TIER-01～12；功能规格 §2.121。
