## MODIFIED — 分层验收（layered-verification） > 三层集合与扩大

- **本提案用例**：已合并提案的测试变更集中的 UT/ST。
- **受影响用例**：受影响场景的测试用例文档（`<module>-SXX-test-cases.md`）中全部不带 `[manual]` 的 UT/ST。受影响场景 = 提案「受影响场景」段声明的场景 ∪ 提案 delta 触及的场景 ∪ 被改动的共享路径所声明的覆盖场景（见「共享路径的覆盖声明（shared-path-declared-coverage）」）。
- **主链路用例**：全部主链路小节所列用例。

提案 delta 触及的场景按文件类别判断：

- **场景文档**：提案 `deltas/` 下有 SXX 的场景文档，SXX 即被触及。
- **测试用例文档**：提案 `deltas/test/` 下有 `<module>-SXX-test-cases.md`，并且这份文档的用例有变化（新增、修改或删除）时，SXX 才被触及。只改「主链路用例」小节、覆盖说明、追溯表等不属于任何用例的内容不算触及。
  - 逐份文档判断：取 `SPEC_MERGED` 合并基线中这份文档的合并前内容，与当前内容比较，比较方式与构建测试变更集相同，每次只比一份文档。不使用整个提案汇总的 `changed_test_ids` / `removed_test_ids`，也不按用例编号归属——从一份文档删除用例（编号可以不含场景号）、或把用例移到另一份文档时，原文档所属场景都被触及。
  - 以下情形按文件名判断（有这份文档的 delta 即被触及）：提案尚未合并；测试变更集无效；没有合并基线，或这份文档的合并前内容读不回、当前内容与合并时写入的不一致。
  - 测试变更集无效时，命令的出口不变：普通提案以 `test_change_set_invalid` 判 FAIL；多切片提案仍由切片清单暂停出口先行返回（`test-slice-manifest-invalid`，需要人处理，不输出 `gate` 与 `layers`）。
- 新列入主链路小节的用例属于主链路层，不依赖所在场景是否被触及。
- 场景未被触及，只表示它不因 delta 进入受影响场景。它的用例仍可能因声明、本提案用例、主链路用例或下面的扩大规则进入验收集合——扩大到全量时，未被触及场景的全部自动化用例照常执行。

完整规则见功能规格 §2.109.5。

只扩大，不缩小，而且只有两种情形扩大，都到全量：

| 情形 | 扩大到 |
|---|---|
| 没有活跃提案；声明要求全量（`shared_change: true`） | 全量 |

0.16.39 起（layered-decl-fail-and-flow-timeline），提案自身的缺陷不再扩大范围，而是在执行任何测试之前判 FAIL，两个档位相同：

| 情形 | 门禁原因 |
|---|---|
| 提案起点不可用：不是 git 仓库、guard 缺 `baseRef`、`baseRef` 本地不可达、差异计算失败或超时 | `layered_base_ref_unavailable` |
| 提案没有「受影响场景」段、该段非法或未填写、写了无法评估（`unknown`）、声明了不存在的场景 | `layered_declaration_unusable` |

声明要求全量时这两种失败都不判。按模块一级已删除。详见「分层验收：声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）」。

0.16.33 起，改动命中 `verify.layered.shared_paths`、或 `logos/logos.config.json` / `logos/logos-project.yaml` 中与验收相关的字段有变化，都**不**扩大：有覆盖声明的并入声明的场景，其余给出警告（见「共享路径的覆盖声明（shared-path-declared-coverage）」）。

声明中的共享标志只要能读出且为真就扩大到全量，即使声明的其余部分不可用。扩大动作本身不直接置 FAIL，也不保证 PASS：门禁按扩大后的最终集合与既有的门禁规则、原因优先级判定；原因写在 JSON `layers.expansion` 与验收报告中。

验收不访问远端：verify 自己启动的 git 调用只读本地对象库、有时限（功能规格 §2.111）。项目是部分克隆且本地缺少提案起点的提交、或缺少计算改动文件所需的内容时，不从远端取回，按「提案起点不可用」判 FAIL（`layered_base_ref_unavailable`，0.16.39 起；此前为扩大到全量）；检查起点或收集改动文件的调用超过时限时同样处理。改动文件已经取得、只是读不到（或超时未读到）`logos/logos.config.json` / `logos/logos-project.yaml` 在提案起点的内容时，不属于提案起点不可用：分层验收不扩大，把该文件按「无法判断」列入未验证警告（0.16.33 起；未开启分层时，按模块限定范围照旧回落全量）。

## MODIFIED — 档位

| 档位 | 命令 | 提案验收执行哪些用例 | 「受影响场景」声明缺失或没写好时 |
|---|---|---|---|
| 完整档（缺省） | `openlogos layered enable` | 本提案用例 ∪ 受影响场景的用例 ∪ 主链路用例 | 执行测试之前判 FAIL `layered_declaration_unusable`（0.16.39 起） |
| 简易档 | `openlogos layered enable --lite` | 同上 | 同上 |
| 简易档，只跑本提案用例 | `openlogos layered enable --lite --proposal-only` | 本提案用例 | 同上 |

- 配置字段：`verify.layered.tier`（`"full"` | `"lite"`，缺省 `"full"`）、`verify.layered.proposal_only`（布尔，缺省 `false`，只在 `tier` 为 `"lite"` 时生效）。取值非法时按缺省值处理并给出 `layered_config_invalid`。
- 0.16.39 起两个档位的集合规则相同，档位只决定「只跑本提案用例」是否生效与报告的级别标签。0.16.37～0.16.38 中简易档的「声明不可用不扩大、给出警告 `layered_declaration_not_expanded`」不再适用，该警告不再产生。
- 档位只影响提案级验收与切片 checkpoint；发布级验收恒为全量。
- 受影响场景的三种来源（提案声明中已识别的场景、delta 触及的场景、共享路径的覆盖声明）在三种档位下算法相同。只跑本提案用例时它们照常算出并写进输出，只是不执行。
- 主链路小节：有就带上，没有不判 FAIL；写错或超过上限仍在执行任何测试之前判 FAIL。只跑本提案用例时不做这两项判定。

## MODIFIED — 分层验收简易档（layered-lite-tier） > 什么时候仍然全量

三种档位都一样：

| 情形 | 原因代码 |
|---|---|
| 没有活跃提案 | `no_active_change` |
| 提案声明 `shared_change: true` | `shared_change_declared` |

提案起点不可用（不是 git 仓库、guard 缺 `baseRef`、`baseRef` 不可达、差异计算失败）在 0.16.37～0.16.38 中也扩大到全量；0.16.39 起改为在执行测试之前判 FAIL（`layered_base_ref_unavailable`），见「分层验收：声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）」。

## ADDED — 分层验收：声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）

> 来源变更：layered-decl-fail-and-flow-timeline（功能规格 §2.120）。本节修订「分层验收（layered-verification）」与「分层验收简易档（layered-lite-tier）」的扩大规则。JSON 字段见 `spec/cli-json-output.md`「分层验收：声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）」。测试入口的义务、结果文件格式、收窄通道与发布级验收都不变。

### 一句话

分层开启时，提案自己的缺陷要修好再验收：「受影响场景」声明不可用、或提案起点不可用，verify 在执行任何测试之前判 FAIL，并告诉你哪里有问题、怎么处理；不再多跑用例把问题盖住。

### 两个新的失败原因

| 原因 | 何时 | 怎么处理 |
|---|---|---|
| `layered_declaration_unusable` | 声明缺段、结构无效、`assessment: unknown`、引用了不存在的场景 | 按报告修正「受影响场景」段：补段；修正列出的问题；逐个评估后写 `assessed`；删除或更正不存在的场景编号。说不清波及范围时声明 `shared_change: true` |
| `layered_base_ref_unavailable` | 不是 git 仓库、guard 缺 `baseRef`、`baseRef` 本地不可达、差异计算失败或超时 | 差异计算失败：重新验收。`baseRef` 不可达：先取回该提交（verify 不从远端取回）。不是 git 仓库或缺 `baseRef`：关闭分层验收（`openlogos layered disable`，按宿主审批规则执行）或声明 `shared_change: true` |

- 两者都在环境预检通过之后、执行任何预跑命令之前判定：不执行测试命令、不读取结果文件，验收历史 `result_source` 为 `none`，不写 `VERIFY_PASS`。切片 checkpoint 同样判定。
- 提案声明 `shared_change: true` 时两者都不判，照常全量。
- 没有活跃提案时照常全量；发布级验收、分层未开启的项目不受影响。
- 优先级：环境预检类原因 → `test_change_set_invalid` → `layered_base_ref_unavailable` → `layered_declaration_unusable` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty`。
- 修复迭代：`layered_base_ref_unavailable` 不计次（与环境预检类原因相同）；`layered_declaration_unusable` 照常计次。
- `openlogos layered status --format json` 的 `plan.gate_block` 给出同一原因，agent 交付前就能发现。

### change-lint 的提示

`openlogos change-lint` 对缺段（`affected_scenarios_missing`）与 `unknown`（`affected_scenarios_unknown`）仍只给警告，不改退出码——它不读分层开关。提示文字说明分层开启时提案级验收将判 FAIL。
