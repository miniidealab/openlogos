## ADDED — 分层验收两档（layered-two-tier-scope）

> 来源变更：layered-two-tier-scope（功能规格 §2.121）。本节修订「分层验收（layered-verification）」「分层验收简易档（layered-lite-tier）」与「分层验收：声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）」中档位与受影响场景的规则，不一致之处以本节为准。JSON 字段见 `spec/cli-json-output.md`「分层验收两档（layered-two-tier-scope）」。测试入口的义务、结果文件格式、收窄通道与发布级验收都不变。

### 一句话

分层验收只有两个档位：简易档只跑本提案用例与主链路用例；完整档另跑有 delta 的受影响场景。只在提案里声明、却没有任何 delta 的场景不再拖长验收。

### 两个档位

| 档位 | 开启命令 | 提案级验收执行的用例 | 声明与提案起点 |
|---|---|---|---|
| 简易档 | `openlogos layered enable --lite` | 本提案用例 ∪ 主链路用例 | 不读取，不因它们判失败 |
| 完整档 | `openlogos layered enable` | 本提案用例 ∪ 有 delta 的受影响场景的全部自动化用例 ∪ 主链路用例 | 不可用时判失败；`shared_change: true` 时全量 |

- **有 delta 的场景**：本提案 delta 改到该场景的场景文档，或新增、修改、删除了该场景测试用例文档中的用例。另外，项目在 `verify.layered.shared_paths` 中为被改动的文件配置的覆盖场景，即使没有 delta 也整场纳入（唯一例外）。
- **只在声明里写了的场景**：完整档不额外纳入它的用例；其中属于本提案或主链路的用例照常执行。报告写「该声明未额外纳入用例」。
- **简易档**不评估受影响场景：输出中的受影响场景为空，声明状态为 `not_evaluated`；`shared_change: true` 也不使简易档全量。需要全量时用完整档声明 `shared_change: true`，或在发布前执行 `openlogos verify --release`。
- 没有活跃提案时两档都全量；集合为空、主链路结构错误与超限照常在执行前判 FAIL。

### 切片 checkpoint

`baseline` 范围的基线部分为本档位的提案集合去掉本提案用例与尚未轮到的本提案用例：简易档即主链路用例，完整档即有 delta 的受影响场景与主链路用例。`owned` 范围不受档位影响。

### `--proposal-only` 已删除

`openlogos layered enable --lite --proposal-only` 不再可用，以用法错误退出。配置中残留的 `verify.layered.proposal_only` 不生效，执行集合只由 `tier` 决定；verify 与 `openlogos layered status` 给出警告 `layered_proposal_only_ignored` 并写明实际档位。开启简易档时会删除这个键。

### 按模块限定范围

按模块限定范围（「按模块限定范围」一节）的规则不变：`--all` 直接取全部模块；多模块且有模块声明 `paths` 时读取提案起点、不可用时回落全量；它只决定命令组与 `data.scope`，不改变简易档执行的用例，也不使简易档判失败。

### 写提案时

「受影响场景」段只声明有 delta 的场景。`openlogos change-lint` 对声明了却没有 delta 的场景给出警告 `affected_scenarios_without_delta`（不计违规）。
