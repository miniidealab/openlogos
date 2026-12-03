## MODIFIED — 2.109.2 配置

`logos/logos.config.json`：

```jsonc
"verify": {
  "layered": {
    "enabled": false,        // 缺省 false
    "tier": "full",          // 缺省 "full"；"full"（完整档）| "lite"（简易档，§2.118）
    "proposal_only": false,  // 缺省 false；只在 tier 为 "lite" 时生效（§2.118.3）
    "main_path_max": 50,     // 缺省 50，正整数
    "shared_paths": [        // 缺省如下；glob，语法同 modules[].paths（§2.96.1）；条目也可以是带覆盖声明的对象（§2.114.1）
      "**/package.json", "**/package-lock.json", "**/pnpm-lock.yaml", "**/yarn.lock",
      "**/Cargo.toml", "**/Cargo.lock", "**/go.mod", "**/go.sum",
      "**/pyproject.toml", "**/requirements*.txt"
    ]
  }
}
```

- 整个对象可省略，省略等价于缺省值。配置了 `shared_paths` 时以配置值**替换**缺省清单（可以写空数组）。
- `shared_paths` 标出共享文件。提案的改动命中它时**不扩大到全量**：条目带覆盖声明时并入声明的场景，否则给出警告（§2.114.2）。
- `logos/logos.config.json` 与 `logos/logos-project.yaml` 是共享验收配置，按字段判断（§2.96.3.1）：相关字段或未列出的字段有变化、或无法判断时给出警告，不扩大到全量；只有无关字段变化时不警告。这一判断不依赖 `shared_paths`（写空数组时照常生效）；项目在 `shared_paths` 中列出这两个文件之一时，该文件与其他共享路径同样处理（§2.114.4）。
- `tier` 决定提案级验收的档位（layered-lite-tier）：`full` 即本节及 §2.109.3～§2.109.10 的现行规则；`lite` 按 §2.118 改变扩大规则。`proposal_only` 为 `true` 且 `tier` 为 `lite` 时，提案集合只含本提案用例（§2.118.3）；`tier` 不是 `lite` 时该字段不生效，也不给出警告。两个字段经 `openlogos layered enable` 的参数写入（§2.113.6）。
- `layered` 不是对象、`enabled` 不是布尔、`tier` 不是 `"full"` / `"lite"`、`proposal_only` 不是布尔、`main_path_max` 不是正整数、`shared_paths` 不是数组时：非法项按缺省值处理，`warnings` 增加 `layered_config_invalid` 并指出字段；不因此改变门禁结论。`shared_paths` 是数组时逐项校验：不合法的条目单独处理并指出条目位置，不影响其他条目（§2.114.1）。
- 只有项目级配置。发布级验收不读取 `enabled`、`tier` 与 `proposal_only`。

## MODIFIED — 2.109.7 扩大规则

只扩大，不缩小。按下表从上到下判断，取**范围最大**的一级；命中的原因全部记录。扩大不是失败，不改变门禁结论。

| 级 | 扩大到 | 条件 | 原因代码 |
|---|---|---|---|
| 1 | 全量 | 没有活跃提案 | `no_active_change` |
| 1 | 全量 | 提案起点不可用：不是 git 仓库、guard 缺 `baseRef`、`baseRef` 不可达、差异计算失败（§2.96.6 的同一判定） | `base_ref_unavailable` |
| 1 | 全量 | 声明的共享标志为真（§2.109.4；不要求声明 `usable`） | `shared_change_declared` |
| 2 | 按模块 | 声明为 `missing` | `declaration_missing` |
| 2 | 按模块 | 声明为 `invalid` | `declaration_invalid` |
| 2 | 按模块 | 声明为 `unknown` | `assessment_unknown` |
| 2 | 按模块 | 声明为 `scenario_unknown` | `scenario_unknown` |

- **档位**（layered-lite-tier）：上表第 1 级在完整档与简易档下都生效；第 2 级只在完整档（`verify.layered.tier` 为 `full`）生效。简易档下声明为 `missing`、`invalid`、`unknown`、`scenario_unknown` 时不扩大，`level` 为 `"none"`，不记录这四个原因代码，改以警告 `layered_declaration_not_expanded` 说明（§2.118.2）。
- **不再扩大的情形**（shared-path-declared-coverage）：改动文件命中 `shared_paths`、两份共享验收配置文件的相关字段变化，都不扩大；按 §2.114.2、§2.114.4 并入覆盖场景或给出警告。原因代码 `shared_path_changed` 不再产生。
- **第 1 级（全量）**：验收集合为全部不带 `[manual]` 的 UT/ST，与分层未开启时相同。`layers.expansion.level` 为 `"full"`。
- **第 2 级（按模块）**：A 改为「§2.96 的范围内用例集（范围 M 内各模块的全部用例）∪ AS 中各场景的用例」——已识别的场景与 delta 触及的场景即使在范围 M 之外也保留，保证结果是未扩大时集合的超集；P = C ∪ A ∪ MP。这里的范围 M 取分层口径的模块范围（§2.114.6：两份共享验收配置文件不参与，命中 `shared_paths` 的文件不计入未归属文件）。§2.96 未启用（单模块或没有模块声明 `paths`），或分层口径的模块范围因其他原因回落到全量时，结果即全量，`level` 为 `"full"`，并追加原因 `module_scope_unavailable`；否则 `level` 为 `"module"`。
- 都未命中时 `level` 为 `"none"`，P 按 §2.109.6。

## MODIFIED — 2.109.10 主链路约束与门禁原因

只在分层开启的提案级验收中进入门禁；分层未开启时只由 change-lint 以警告给出。

1. **结构与规模（执行预跑命令之前）**：主链路小节在环境预检之前读取（§2.109.8）；环境预检（§2.106.5）通过之后、执行任何预跑命令之前判定：
   - 主链路小节有结构错误 → `main_path_invalid`；
   - MP 的大小超过 `main_path_max` → `main_path_over_limit`；
   - 未扩大到全量，且提案集合 P 为空 → `layered_set_empty`（layered-lite-tier，§2.118.4；完整档与简易档都适用）。

   命中任一即判 FAIL：不执行预跑命令、不读取结果文件，验收历史 `result_source` 为 `"none"`，验收报告写明原因、逐条列出结构错误或上限与实际数量；集合为空时写明三层各自为空的情况与补救办法。多项同时命中时按 `main_path_invalid` → `main_path_over_limit` → `layered_set_empty` 取第一个。简易档且只跑本提案用例（§2.118.3）时不判定前两项。此时若已合并提案的测试变更集无效，`gate.reason` 取 `test_change_set_invalid`，主链路问题仍在 `layers.main_path` 中列出。
2. **不得偶发（执行之后）**：MP 中的用例被 §2.108 判为偶发（首跑失败、复跑通过）时，不按偶发放行：门禁 FAIL，原因 `main_path_flaky`。该用例仍列在 `flaky_cases` 中，并列入 `layers.main_path.flaky_ids`；不写 `VERIFY_PASS`。报告提示：修复该用例，或把它移出主链路。
3. **原因优先级**（分层开启的提案级验收；其余取值的相对顺序不变）：

   环境预检类原因 → `test_change_set_invalid` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty` → `main_path_flaky` → 预跑失败一支（`failed_cases` / `case_tier_mismatch` / `pre_run_failed`）→ `result_ledger_inconsistent` → `failed_cases` → `case_tier_mismatch` → `incomplete_coverage`。

发布级验收不检查主链路约束。

## MODIFIED — 2.113.1 命令与参数

| 命令 | 作用 | 是否写文件 | guard |
|---|---|---|---|
| `openlogos layered status [--format json]` | 报告分层验收的配置与档位、主链路小节、上一次验收的入口是否收窄、就绪问题清单、本次验收集合预览、全量回归提醒 | 否 | 不受限 |
| `openlogos layered enable [--lite [--proposal-only]] [--format json]` | 把 `logos/logos.config.json` 的 `verify.layered.enabled` 写为 `true`，并按参数写入档位（§2.113.6） | 至多写 `enabled`、`tier`、`proposal_only` 三个字段 | 受限（§2.113.8） |
| `openlogos layered disable [--format json]` | 把 `verify.layered.enabled` 写为 `false` | 只写这一个字段，保留 `tier` 与 `proposal_only` | 受限（§2.113.8） |

- 三个子命令都在项目根执行（当前目录下有 `logos/logos.config.json`），与 `openlogos ignore` / `exempt` 相同；有无活跃提案都可执行。
- `openlogos layered` 不带子命令、带未知子命令、带未知选项或 `--format` 取值非法时，把用法写到标准错误并以 1 退出，不写任何文件。
- `--lite` 与 `--proposal-only` 只是 `enable` 的参数（layered-lite-tier）：`--proposal-only` 不带 `--lite`、或这两个参数出现在 `status` / `disable` 上，都按用法错误处理（写到标准错误、以 1 退出、不写任何文件）。
- 命令不提供写 `verify.layered.shared_paths`、`verify.layered.main_path_max` 的途径；这两项仍经提案修改。

## MODIFIED — 2.113.2 `status` 报告的内容

`status` 只读，报告七部分与一份就绪问题清单：

1. **CLI 版本**：当前执行的 `openlogos` 版本。
2. **配置**（生效值，由 `normalizeLayeredConfig` 计算，与 verify 使用的值相同）：
   - 是否开启；
   - 档位 `tier` 的生效值，以及 `proposal_only` 的生效值（`tier` 不是 `lite` 时恒为 `false`）；
   - `main_path_max` 的生效值；
   - `shared_paths` 的生效清单及来源：`default`（配置中没有该字段或取值非法，使用缺省清单）或 `config`（取项目配置，包括空数组）；
   - 取值非法、已按缺省值处理的字段路径。
3. **主链路小节**（`readMainPathSet`，与 verify、change-lint 同一读取）：全项目主链路用例条数、上限、含小节的测试用例文档、结构问题（每项含文档、用例编号、问题代码、行号）。
4. **上一次验收的入口是否收窄**：结论、原因与该次验收的运行编号（§2.113.4）。
5. **开关保护的安装状态**：本项目是否具备开关保护——同步戳为当前版本，且各宿主的 guard 文件与注册入口实际在位（§2.113.8A 的同一检查，`status` 与写命令共用）。不具备时 `enable` / `disable` 会拒绝并要求先 sync；这一项不进就绪问题清单，单独给出结论、原因与涉及的路径。
6. **本次验收集合预览**（`plan`，layered-lite-tier）：分层开启且有活跃提案时，给出此刻运行提案级 verify 将执行的用例清单、档位、扩大级别及原因（§2.118.7）。只读：不执行预跑命令，不写验收历史与切片 checkpoint。
7. **全量回归提醒**（`release_debt`，layered-lite-tier）：分层开启时，给出当前代码线、当前平台上还没有被发布级通过覆盖的提案（§2.118.8）。

`verify` 或 `verify.layered` 已存在但不是对象时，配置一栏照常给出按缺省值计算的生效值，并在就绪问题清单中把该字段列为阻塞项（§2.113.3）。

## MODIFIED — 2.113.6 `enable`

**目标档位**（layered-lite-tier）：由参数决定——不带参数为完整档（`tier: "full"`，不只跑本提案用例）；`--lite` 为简易档；`--lite --proposal-only` 为简易档且只跑本提案用例。`--proposal-only` 不带 `--lite` 是用法错误（§2.113.1）。

**前置检查**（按顺序，任一不满足即以 1 退出，配置文件字节与修改时间不变）：

1. 配置文件存在、是合法 JSON、根是对象；否则 `LAYERED_CONFIG_UNREADABLE`。
2. 本项目的托管资产是当前 CLI 的版本（§2.113.8A）；否则 `LAYERED_SYNC_REQUIRED`，提示先在本项目执行 `openlogos sync`。
3. §2.113.3 的检查按**目标档位**没有阻塞项；否则 `LAYERED_NOT_READY`，输出全部阻塞项，并提示先修正。目标为简易档且只跑本提案用例时，`main_path_invalid` 与 `main_path_over_limit` 不是阻塞项，改作提示列在输出的 `notices` 中（§2.118.6）；其他目标档位下它们仍是阻塞项。

**阻塞项优先于「已开启」**：三项检查都在判断开关当前取值之前进行。开关已经是 `true`、但主链路小节后来被改坏（或配置结构有误）时，`enable` 仍以 1 退出并列出阻塞项（`LAYERED_NOT_READY`），不报告「已开启」；文件不写。只有三项检查都通过，才进入下面的写入规则。已是简易档且只跑本提案用例的项目改回带主链路的档位（`enable` 或 `enable --lite`）时，同样先按目标档位过这三项检查。

主链路用例为 0 条时允许开启，输出提示 `main_path_empty`：提案级验收集合只含本提案用例与受影响用例。目标为只跑本提案用例时不给这条提示。

**写入规则**：

- 至多写三个字段：`verify.layered.enabled` 写为 `true`；目标为简易档时 `tier` 写为 `"lite"`，目标为完整档时配置中已有 `tier` 键则写为 `"full"`、没有该键则不创建（缺省即完整档）；目标为只跑本提案用例时 `proposal_only` 写为 `true`，否则移除 `proposal_only` 键（本来没有则不动）。因此此前没有档位字段的项目执行不带参数的 `enable`，写入结果与 0.16.36 相同，只有 `enabled` 变化。
- `verify` 或 `verify.layered` 不存在时创建，新键追加在所属对象的末尾。`enabled` 原值不是布尔时直接改为 `true`；`tier`、`proposal_only` 原值非法时同样直接改为目标值。
- `verify.layered` 的其他字段、配置文件的其他键及其顺序与取值不变。文件按两空格缩进重新序列化，以原子替换写入（`atomicWriteFile`），与 `ignore` / `exempt` 相同。
- 前置检查通过、且配置已是目标（`enabled` 为 `true`，`tier` 的生效值等于目标档位，`proposal_only` 的生效值等于目标）时不写文件，以 0 退出并说明已开启（`changed: false`）。已开启、没有 `tier` 字段的项目执行不带参数的 `enable` 属于这一情形（缺省即完整档）。
- 写入失败时以 1 退出（`LAYERED_WRITE_FAILED`），原文件字节不变。

**成功后的提示**（`hints`）：

| 代码 | 何时给出 | 内容 |
|---|---|---|
| `runner_must_select_files` | 每次写入成功（含只改档位） | 测试入口要按清单选文件才省时：见 `openlogos select-tests` 与 `spec/test-results.md`「按清单选文件的测试入口」；开启后第一次提案级验收会给出入口是否收窄，用 `openlogos layered status` 查看 |
| `main_path_empty` | 主链路用例为 0 条 | 见上 |

`enable` 不给出 `active_change_next_verify_full`（shared-path-declared-coverage 起取消）：验收配置变化不再使分层验收扩大到全量（§2.114.4），在活跃提案中开启时，开关写入造成的配置差异本身不会使该提案的验收扩大到全量；其他全量原因（如提案声明 `shared_change: true`）照常生效。

`enable` 不检查测试入口是否已经适配：未开启时 verify 不注入清单，无从观察入口的行为。

## ADDED — 2.118 分层验收简易档与全量回归提醒（layered-lite-tier）

> 来源变更：layered-lite-tier（Team 需求池 openlogos #15；决策 C01～C06）。需求见 `core-01-requirements.md`「verify 分层验收简易档需求（layered-lite-tier）」。本节在分层验收（§2.109）上增加档位，并新增空集合门禁、只读的集合预览与全量回归提醒。§2.109.2、§2.109.7、§2.109.10、§2.113.1、§2.113.2、§2.113.6 已随本变更修改；§2.109.6、§2.109.9、§2.109.13、§2.109.14、§2.113.3、§2.113.5、§2.113.8、§2.113.9、§2.113.11 中与本节不一致之处以本节为准。分层未开启时的行为不变。

用户的取舍：小改动的提案验收以省 token、省时间为先，只跑受影响的用例；全量回归移到发布前，由发布级验收（§2.109.11）承担。

### 2.118.1 档位

| 档位 | 配置 | 提案集合 P | 声明不可用时 |
|---|---|---|---|
| 完整档 | `tier: "full"`（缺省） | C ∪ A ∪ MP（§2.109.6） | 扩大到按模块（§2.109.7 第 2 级） |
| 简易档 | `tier: "lite"` | C ∪ A ∪ MP | 不扩大 |
| 简易档，只跑本提案用例 | `tier: "lite"` 且 `proposal_only: true` | C | 不扩大 |

- 档位只在 `verify.layered.enabled` 为 `true` 时起作用，只影响提案级验收（含切片 checkpoint）。发布级验收恒为全量，不读取档位。
- `proposal_only` 的**生效值**：`tier` 为 `lite` 且 `proposal_only` 为 `true` 时为 `true`，否则为 `false`。下文「只跑本提案用例」都指生效值为 `true`。
- 三层集合仍在 `computeLayeredPlan` 一处计算；档位只改变第 2 级扩大是否生效、以及 P 取哪几层。verify、切片状态派生与集合预览（§2.118.7）共用同一份计算。

### 2.118.2 简易档的集合与扩大规则

- **第 1 级全量保留**：没有活跃提案（`no_active_change`）、提案起点不可用（`base_ref_unavailable`）、声明 `shared_change: true`（`shared_change_declared`）时，简易档与完整档一样扩大到全量，只跑本提案用例时也不例外。
  - 起点不可用仍为全量的理由：算不出改动文件，共享路径改动无从识别；而不是 git 仓库的项目无法执行 `openlogos verify --release`（`RELEASE_VERIFY_NOT_GIT`），没有补跑全量回归的途径。
- **第 2 级不生效**：声明为 `missing`、`invalid`、`unknown`、`scenario_unknown` 时不扩大，`layers.expansion.level` 为 `"none"`，`reasons` 中不出现 `declaration_missing`、`declaration_invalid`、`assessment_unknown`、`scenario_unknown`、`module_scope_unavailable`。
  - `layers.declaration` 照常给出状态与 `detail`。
  - `warnings` 增加 `layered_declaration_not_expanded`，带声明状态，文字说明「声明不可用，本次只按本提案用例、已识别场景与 delta 触及场景验收」。
  - 声明中结构合法且存在的场景（已识别场景，§2.109.4）照常计入 AS；`shared_change` 为 `true` 时照常按第 1 级处理。「只扩大不缩小」的读取规则不变。
- **A 的取值**：恒按 §2.109.5 计算，AS 的三种来源（`declared`、`delta`、`shared_path`）都计入。命中 `shared_paths` 而没有覆盖声明的改动文件照常给出警告（§2.114.2）。
- **主链路**：有主链路小节时 MP 并入 P；没有小节时 MP 为空，不判 FAIL。小节写错或超过上限仍按 §2.109.10 在执行预跑命令之前判 FAIL（写了就要写对）。
- 声明可用、起点可用、未要求全量时，简易档与完整档的 P 相同。
- 收窄通道、集合外结果的处理、命令组的选取与环境预检（§2.109.8）不变。

### 2.118.3 只跑本提案用例

- 未扩大到全量时 **P = C**。A 与 MP 不并入 P，也不进入执行集合。
- `layers.affected` 与 `layers.main_path` 照常输出计算结果（场景及来源、用例 ID、条数），供人了解本次没有回归的范围；`layers.total` 与 `layers.execution` 只含 C。
- **不做主链路判定**：`main_path_invalid`、`main_path_over_limit` 不判 FAIL，`layers.main_path.problems` 照常列出；`main_path_flaky` 不适用（主链路用例不在执行集合内，本提案用例同时列在主链路小节时也不按主链路判偶发）。
- 扩大到全量时与其他档位相同：验收集合为全部自动化用例；主链路判定同样不做。
- C 的来源不变：经校验的 `SPEC_MERGED.test_change_set`。提案尚未合并时 C 为空，按 §2.118.4 判 FAIL。

### 2.118.4 集合为空

- **判据**：分层开启（完整档或简易档）的提案级验收，扩大级别不是 `full`，且提案集合 P 为空。扩大到全量与分层未开启时不适用。
- **结论**：门禁 FAIL，`gate.reason` 为 `layered_set_empty`。与主链路结构类原因走同一出口（§2.109.10 第 1 条）：环境预检通过之后、执行任何预跑命令之前判定；不执行预跑命令、不读取结果文件；验收历史 `result_source` 为 `"none"`；不写 `VERIFY_PASS`。
- **优先级**：环境预检类原因 → `test_change_set_invalid` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty` → 其余既有顺序。
- **报告**：写明原因，列出三层各自的条数（都为 0，或只跑本提案用例时 C 为 0），并提示补救办法：为本次改动补充或修改测试用例；或在提案「受影响场景」段声明受波及的场景；确实要跑全部用例时声明 `shared_change: true`。
- **切片 checkpoint** 同样按 P 判定，不按本次执行集合 E 判定。
- **计次**：`layered_set_empty` 不属于免计次原因（§2.117.3），活跃提案上照常追加 `LOOP_ITERS`——它要靠补用例或补声明解决，是修复迭代的一部分。
- **不依赖结果账本**（评审 delta-r1 F2）：空集合属于执行前阻断，与主链路结构类原因、环境预检类原因走同一分支——本轮不读取结果文件，因此「没有结果账本」（`NO_TEST_RESULTS`）与「没有用例定义」（`NO_TEST_CASES`）两个早退出口都不适用；这两个出口只在需要读取结果时生效。从未生成过结果文件的项目第一次验收，与已有旧结果文件的项目，得到相同的门禁结论（`layered_set_empty`）、相同的验收报告与相同的历史来源（`result_source: "none"`）；已有的结果文件字节不变，不存在的结果文件不被创建。
- **对完整档的影响**（C06）：此前完整档下 P 为空时照常执行并可能通过；0.16.37 起改判 FAIL。

### 2.118.5 切片 checkpoint

- `verify_scope` 为 `owned`：不受档位影响。
- `verify_scope` 为 `baseline`：基线部分仍是「(A ∪ MP) 去掉 pending」（§2.109.9），A 按 §2.118.2 取值——简易档下声明不可用时不扩大到按模块。只跑本提案用例时基线部分为空，eligible = 已确认切片的 owned ∪ 本片的 owned。扩大到全量时基线部分与分层未开启时相同。
- final verify 的执行集合 E 等于 P。
- 冻结在切片清单中的 `verify_scope` 及其判定规则（§2.101）不变。档位不冻结进切片清单：每次 verify 读取当时的配置。

### 2.118.6 `enable` 的档位参数与开启前自检

- 参数与写入规则见 §2.113.6。`disable` 只写 `enabled: false`，保留 `tier` 与 `proposal_only`；之后不带参数的 `enable` 把保留的 `tier` 写回 `"full"` 并移除 `proposal_only`，要恢复简易档须重新带 `--lite`。
- **主链路两项的级别随档位变化**。§2.113.3 的清单中 `main_path_invalid` 与 `main_path_over_limit`：

  | 判断方 | 依据的档位 | 只跑本提案用例 | 其他 |
  |---|---|---|---|
  | `enable` 的前置检查 | 本次请求的目标档位 | `notice` | `blocker` |
  | `status` 的就绪问题清单 | 配置中的实际档位（生效值；未开启时同样读取保留的 `tier` 与 `proposal_only`） | `notice` | `blocker` |

  - 级别降为 `notice` 时，该项的 `code`、定位字段与说明不变，排在提示一组、按 §2.113.3 的既有顺序位于 `layered_field_invalid` 之前。
  - `status` 的 `readiness.ready` 按实际档位的阻塞项计算。
  - 配置结构类阻塞项（`verify_not_object`、`layered_not_object`）与开关保护检查（§2.113.8A）不随档位变化。
- **`layered_field_invalid`** 的适用字段增加 `verify.layered.tier` 与 `verify.layered.proposal_only`。
- **输出**：`enable` 的 `data` 增加 `tier`、`proposal_only`（写入后的生效值）与 `previous_tier`、`previous_proposal_only`（写入前配置中的原值；字段不存在或取值非法时为 `null`）。`disable` 的 `data` 增加 `tier`、`proposal_only`（保留在配置中的生效值）。
- **提示**：`runner_must_select_files` 在每次写入成功时给出，三种目标档位都一样——开启只写配置，不改项目的测试命令，测试入口没有按清单选文件时不省时（§2.118.11）。

### 2.118.7 本次验收集合预览（`plan`）

`openlogos layered status` 新增只读的 `plan`，回答「此刻运行提案级 `openlogos verify` 会执行哪些用例」。

- **何时给出**：分层开启且有活跃提案时为对象；分层未开启、或没有活跃提案时为 `null`（没有活跃提案时 verify 为全量，没有提案集合可预览）。
- **内容**：

  | 字段 | 含义 |
  |---|---|
  | `active_change` | 活跃提案的 slug |
  | `tier`、`proposal_only` | 生效的档位 |
  | `verify_mode` | `null`（没有切片清单）、`"slice-checkpoint"` 或 `"final"`，与此刻运行 verify 的取值相同 |
  | `attempted_slice_id`、`verify_scope` | 当前切片与切片清单冻结的范围；没有切片清单时为 `null` |
  | `expansion` | 扩大级别与原因，同 `layers.expansion` |
  | `total_count` | 提案集合 P 的条数 |
  | `eligible_test_ids` | 本次执行集合 E（字典序）：没有切片清单或 final 时即 P；checkpoint 时为当前 eligible |
  | `pending_test_ids` | 后续切片尚未轮到的本提案用例；没有切片清单或 final 时为空数组 |
  | `gate_block` | 此刻运行 verify 会在执行预跑命令之前判 FAIL 的原因：`test_change_set_invalid`、`main_path_invalid`、`main_path_over_limit`、`layered_set_empty` 之一，按 §2.118.4 的优先级取第一个；没有时为 `null` |
  | `available`、`reason` | 清单能否算出。切片清单无效等使 verify 提前返回、算不出执行集合时 `available` 为 `false`，`reason` 给出原因代码（如 `test-slice-manifest-invalid`），两个 ID 数组为 `null` |

- **与 verify 一致**：`plan` 调用 verify 使用的同一份集合计算（`computeLayeredPlan`）与同一份切片状态派生（`deriveSliceVerificationState`）；在配置、提案文件与工作区都没有变化的前提下，随后执行的 `openlogos verify` 的 `layers.execution.ids` 与 `plan.eligible_test_ids` 相同。
- **扩大级别不覆盖清单**：
  - 没有切片清单的提案扩大到全量时，`eligible_test_ids` 就是全部自动化用例。
  - 有切片清单的提案即使扩大级别为 `full`（如声明 `shared_change: true`），checkpoint 的 `eligible_test_ids` 仍只含当前切片可执行的集合：`owned` 范围下是已确认切片与本片的 owned 用例；`baseline` 范围下另加基线部分。后续切片的用例留在 `pending_test_ids`。全量回归由全部切片完成后的 final verify 承担。
- **只读**：不执行预跑命令与任何测试；不做环境预检（`gate_block` 不含环境预检类原因）；不写验收历史、`SLICE_CHECKPOINTS.jsonl`、`VERIFY_PASS` / `VERIFY_FAIL`、`LOOP_ITERS` 与任何其他文件；git 调用只读本地（§2.111）。
- **用途**：agent 交付前自测的清单来源（§2.118.11）。它不是验收证据，不能代替 `openlogos verify`。

### 2.118.8 全量回归提醒（`release_debt`）

提案验收变窄后，提醒「当前代码线上还有几个提案没有被发布级通过覆盖」。只提醒，不改变任何门禁结论与退出码。

**针对的范围**：当前 HEAD 所在代码线（HEAD 提交及其全部祖先）与当前平台（`<process.platform>-<process.arch>`）。按提交的覆盖关系计算，不按全仓时间。

**数据来源**：验收历史中央索引（`readAllRuns`，§2.104），不另建账本。

**计算**：

1. **依据记录 R**：发布级记录中，同时满足「有效的发布级结论为 PASS（与 §2.109.12 同一判定：该提交在该平台上最近一条有结论的发布级记录为 PASS）」「平台等于当前平台」「提交等于当前 HEAD 或是其祖先」的记录里，开始时间最新的一条。没有时 R 不存在。
2. **提案级通过记录**：`kind` 为 `verify`、`level` 为 `proposal`、`outcome` 为 `completed`、门禁 PASS、`proposal` 不为 null、`verify_mode` 不是 `slice-checkpoint` 的记录。切片 checkpoint 的通过不算提案通过。
3. **先筛后选**：对每个提案 slug，先筛出当前代码线上的提案级通过记录（`commit.head` 等于当前 HEAD 或是其祖先），再从中取开始时间最新的一条记为 r。另一分支上同一 slug 的记录即使更晚，也不参与选择。
4. **归类**：
   - 一条当前代码线上的记录都没有（各记录的 `commit.head` 为 null、本地没有该提交对象，或都不是 HEAD 的祖先）→ 该提案计入 `unattributed`，不计入未覆盖数。
   - R 存在，且 r 的提交是 R 的提交的严格祖先 → 已覆盖。
   - R 存在，且 r 的提交号与 R 相同 → 看 r 的 `inputs_dirty`（见下「业务工作区状态」）：为 `false` 时已覆盖；为 `true` 时未覆盖（那次验收的业务改动没有进入该提交，发布级验收没有执行到它）；为 `null` 或记录没有该字段（0.16.37 之前的记录）时无法确认，按未覆盖处理，并把该提案列入 `unconfirmed`。
   - 其余 → 未覆盖。R 不存在时，当前代码线上的提案全部未覆盖。
5. **结果**：`count`（未覆盖的提案数）、`slugs`（未覆盖的提案，字典序）、`unconfirmed`（`slugs` 中因业务工作区状态无法确认而计入的提案，字典序）、`unattributed`（字典序）、`release_commit`（R 的提交；R 不存在时为 null）、`release_run_id`（R 的运行编号或 null）、`platform`、`head`。

**业务工作区状态 `inputs_dirty`**（评审 delta-r1 F4）。覆盖判断不使用验收历史既有的 `commit.dirty`：它由 `git status --untracked-files=no` 得出，不含未跟踪的新文件，却把本次 verify 自己更新的受版本控制的验收产物算作改动，与发布级验收对「工作区干净」的定义不同。改为采集与发布级验收**同一口径**的状态：

- **定义**：工作区中存在不属于 lifecycle 路径的改动——已跟踪文件的改动（含暂存）或未跟踪且未忽略的文件——即为 `true`；否则为 `false`。lifecycle 路径（提案目录、验收产物、guard 状态）不计。与发布级验收前置检查用的是同一个判定函数（`readDirtyPaths`，§2.109.11），不另写一份。
- **采集**：0.16.37 起，每次提案级 verify（不论是否开启分层）在采集提交快照的同一时刻采集一次，写入验收历史记录的可选顶层字段 `inputs_dirty`（`true` | `false` | `null`；不是 git 仓库或 git 调用失败时为 `null`）。发布级记录与 smoke 记录不写。
- **同一份证据**：verify 计算本次提醒时，本次运行的 `inputs_dirty` 就是即将写入历史的这个值；此后 `layered status` 与 `status` 从历史读到的是同一个值。
- **读取校验**：字段存在时必须是布尔或 `null`，否则该记录按损坏记录处理。没有该字段的旧记录照常读取，在提交号与 R 相同时按「无法确认」处理（见上）。旧记录不改写。
- 两个方向的例子：业务工作区干净、只有受版本控制的验收报告被本次 verify 更新 → `inputs_dirty` 为 `false`，同一提交上的发布级通过覆盖它；唯一的业务改动是一个未跟踪的新源码文件 → `inputs_dirty` 为 `true`，同一提交上此前的发布级通过不覆盖它。

**无法计算**：整项为 `null`，另以 `release_debt_reason` 写明原因：

| `release_debt_reason` | 情形 |
|---|---|
| `not_git_repository` | 项目不是 git 仓库，或 HEAD 不能解析为提交 |
| `ancestry_unavailable` | 判断祖先关系的 git 调用失败或超时 |
| `layered_disabled` | 分层未开启（只在 `openlogos layered status` 中出现；其余三处此时不输出该字段） |

可以计算时 `release_debt_reason` 为 `null`。

**祖先关系的判断**：只读本地的 git 调用（§2.111 的约束）；提交对象在本地不存在时，按「不在当前代码线上」处理，不算调用失败。同一提交只判断一次。

**在哪里给出**（都要求分层开启，任一档位）：

| 位置 | 形式 |
|---|---|
| `openlogos verify`（提案级）JSON | `data.layers.release_debt`、`data.layers.release_debt_reason` |
| 提案级验收报告 | 小节「全量回归提醒 / Full Regression Reminder」 |
| `openlogos layered status` | `data.release_debt`、`data.release_debt_reason`；文本输出一段 |
| `openlogos status` | `data.release_debt`、`data.release_debt_reason`；文本输出一行 |

- **verify 中的取值包含本次运行**：本次运行的结论先于验收历史写入算出，计算时把本次运行按同一规则计入（本次为提案级、非 checkpoint 且门禁 PASS 时，本提案有一条提交为当前 HEAD、`inputs_dirty` 为本次采集值的记录）。
- **文字**：`count` 大于 0 时写「当前代码线（<平台>）有 N 个提案尚未被发布级验收覆盖：<slugs>；依据的发布级提交 <短提交号>。发布前请执行 `openlogos verify --release`。」R 不存在时把依据一句换成「当前代码线在本平台尚无发布级通过记录」。`count` 为 0 时写「当前代码线上的提案都已被发布级验收覆盖」。`unconfirmed` 非空时另起一句列出，并说明这些提案的验收记录无法确认当时的业务工作区是否干净，重新做一次提案级验收或在更新的提交上做发布级验收即可消除。`unattributed` 非空时另起一句列出，并说明这些提案的验收提交不在当前代码线上。无法计算时写明原因。
- 读取验收历史遇到损坏的记录时沿用既有告警 `verification_history_corrupt`，损坏的记录不参与计算。
- 需要硬约束的项目沿用部署前的发布级验收门禁（`require_release_pass`，§2.116）；本提醒不替代它。

### 2.118.9 报告、JSON 与验收历史

字段定义见 `spec/cli-json-output.md`「分层验收简易档与全量回归提醒（layered-lite-tier）」。

- **验收报告**（提案级，分层开启）：
  - 「级别 / Level」：完整档仍为「提案级（分层）/ proposal (layered)」；简易档为「提案级（简易）/ proposal (lite)」。
  - 「验收范围 / Verification Scope」增加「档位」与「只跑本提案用例：是 / 否」；简易档下声明不可用时写明本次没有按声明扩大范围；只跑本提案用例时，受影响场景与主链路的条数标注「未执行」。
  - 新增小节「全量回归提醒 / Full Regression Reminder」（§2.118.8）。
  - `layered_set_empty` 时按 §2.118.4 写明原因与补救办法，计数显示「未执行」。
- **verify JSON**：`data.layers` 增加 `tier`、`proposal_only`、`release_debt`、`release_debt_reason`；`gate.reason` 新增 `layered_set_empty`；`warnings` 新增 `layered_declaration_not_expanded`。完整档下新增字段同样输出（`tier: "full"`、`proposal_only: false`）。
- **验收历史**：`layers` 摘要（§2.113.5）增加 `tier`（`"full"` | `"lite"`）。0.16.37 起写入 `layers` 摘要的记录恒带 `tier`；读取时没有 `tier` 的记录按 `"full"` 处理，存在但取值非法时该记录按既有规则视为损坏。`schema` 标识不变，旧记录不改写。另新增可选顶层字段 `inputs_dirty`（§2.118.8「业务工作区状态」），0.16.37 起提案级 verify 记录恒写入。
- **`openlogos layered status`**：`config` 增加 `tier`、`proposal_only`；`last_run.summary` 增加 `tier`；顶层增加 `plan`、`release_debt`、`release_debt_reason`。
- **`openlogos status`**：分层开启时 `data` 增加 `release_debt`、`release_debt_reason`，文本输出增加一行提醒；分层未开启时字段与文字都不出现，输出与引入前相同。
- **文本模式的 verify**：门禁结论行的级别按档位显示；提案级通过时在「提案级通过不等于可以发布」之后追加全量回归提醒的一句。

### 2.118.10 guard 提示与生成指令

- **受限范围不变**：`openlogos layered enable` 的任何参数形态（含 `--lite`、`--proposal-only`）都属于既有类别 `layered-enable`（§2.113.8）；各宿主的处理、`next --auto` 不覆盖的规则都不变。不新增受限类别。
- **审批提示按档位区分**（Claude Code 的 `permissionDecisionReason`，Cursor 同文；权威文案见 `spec/pretooluse-guard.md`「分层验收开关的档位参数（layered-lite-tier）」）：
  - `enable --lite`：「该命令会开启分层验收的简易档（提案级验收将只执行本提案、已识别受影响场景与主链路用例；受影响场景声明缺失或无效时不再扩大范围，全量回归须在发布前用 openlogos verify --release 完成）（<命令原文>），需要您确认后执行」；
  - `enable --lite --proposal-only`：「该命令会开启分层验收的简易档并只跑本提案用例（提案级验收将只执行本提案用例，不含受影响场景与主链路用例，全量回归须在发布前用 openlogos verify --release 完成）（<命令原文>），需要您确认后执行」；
  - 不带 `--lite` 的 `enable`（含只带 `--proposal-only` 的用法错误形态）与 `disable`：既有文字不变。
- 档位按命令文本中是否出现独立的 `--lite`、`--proposal-only` 参数判断，与参数顺序无关。
- 不能保证审批的宿主的拒绝提示不变。
- **生成指令**：「分层验收开关」一段补充简易档的两条命令，权威文案见 `spec/agents-md.md`「分层验收开关的生成指令」；三种生命周期视图都生成，只出现一次。

### 2.118.11 交付前自测与存量项目接入

- **交付前自测**（`skills/code-implementor/SKILL.md`）：分层开启（任一档位）时，agent 交付前只运行 `plan.eligible_test_ids` 对应的测试，不自跑全量。
  - 清单从 `openlogos layered status --format json` 读取。不得为取得清单运行 `openlogos verify`：那是正式验收，会写验收历史，并可能形成切片 checkpoint。
  - 自测始终以 `plan.eligible_test_ids` 为准，扩大级别只是说明信息（§2.118.7）。
  - 范围以用例为单位，不以测试文件为单位（评审 delta-r1 F3）：清单内外的用例可以同在一个测试文件。技能要求优先经已按清单选文件的测试入口执行（入口在选中文件后还会筛掉清单外的用例，§2.109.8「测试入口的义务」）；手动执行时用框架能精确定位单条用例的选择器（如 pytest 的完整 node ID）；框架没有可靠的单条用例选择器时（如 vitest），只有文件内全部用例都在清单内才可整文件执行，否则先接入入口。
  - **已接入的入口也要先确认本轮会收窄**（评审 delta-r2 F3）：入口模板在选不出文件时执行原测试命令（`openlogos select-tests` 返回 `narrowed: false`，如 `ids_not_found`；命令不可用；选中文件的路径总长超过上限），此时全部文件与用例都会启动，文件内筛选不生效。这一回退对正式 verify 是可接受的（门禁仍正确，只是不省时，§2.109.8），规则不变；对交付前自测不可接受。技能要求在执行入口之前，以同一份清单与入口配置的同一组 `--include` / `--exclude` 执行只读的 `openlogos select-tests --format json`：`narrowed` 为 `true` 且 `files` 非空才执行入口；否则不执行入口，改用单条用例选择器，或报告原因代码与找不到的编号并停止这次自测。本变更不修改入口模板与 `select-tests` 的行为。
  - `plan.available` 为 `false` 或 `gate_block` 不为 `null` 时，先解决所指的问题，不改用全量自测绕过。
  - 分层未开启（`plan` 为 `null`）时，技能的既有自测规则不变。
- **存量项目接入**：`enable`（任一档位）只写配置。测试命令直接运行测试框架、没有接入按清单选文件入口的项目，开启后门禁结论正确，但测试仍全部执行、不省时。
  - 接入沿用既有机制：`openlogos select-tests` 与 `spec/test-results.md`「按清单选文件的测试入口」的入口模板；`openlogos layered status` 的「上一次验收的入口是否收窄」（§2.113.4）指出入口是否已收窄。本变更不新增接入机制，也不让 `enable` 改写项目的测试命令。
  - 验收与 smoke 的路径：直接运行框架的存量项目 → 开启 → 观测到全部测试文件被启动、`status` 报告未收窄 → 按入口模板接入 → 以每个测试文件各自留下的执行记录证明只启动了被选中的用例。门禁 PASS 与报告中的用例数不作为节省的证据。

### 2.118.12 兼容性与已知限制

- 未开启分层的项目：verify、status 的输出与引入前相同。
- 完整档的项目：扩大规则不变；多出「集合为空判 FAIL」（§2.118.4）与新增的输出字段、全量回归提醒。
- 配置只新增可选字段，旧配置原样有效；验收历史与 JSON 只新增可选字段，旧记录与旧读取方不受影响。
- `tier`、`proposal_only` 属于 `logos/logos.config.json` 中影响验收的字段：在活跃提案中改动它们，按共享验收配置的既有规则给出警告，不扩大到全量（§2.114.4）。
- 已知限制：
  1. **节省取决于测试入口**：见 §2.118.11。jest 与 JUnit（Maven / Gradle）项目没有入口模板（openlogos #16、#17），门禁结论正确但测试仍全量执行。
  2. **起点不可用的项目仍为全量**：非 git 项目、guard 缺 `baseRef` 的旧提案开启简易档后不省时。
  3. **简易档漏掉的回归要到发布级才发现**：声明不可用时未被识别的受影响场景不回归；只跑本提案用例时同场景的既有用例也不回归。
  4. **全量回归提醒的近似**：提案级通过记录的提交号是 R 的提交的严格祖先时按已覆盖处理，即使那次验收的 `inputs_dirty` 为 `true`，也不核对那些改动最终是否进入了 R。提交号与 R 相同的情形不做这种近似，按 `inputs_dirty` 判断；0.16.37 之前的记录没有该字段，在这一情形下按未覆盖并列入 `unconfirmed`。提醒只依据本机可读的验收历史与本地 git 对象。
  5. **`plan` 不含环境预检**：环境未就绪时 verify 会以环境预检类原因判 FAIL，`plan` 不反映。
  6. Codex / OpenCode 没有命令拦截（§2.113.11 既有限制）。

### 2.118.13 实现映射与追溯

| 能力 | 主要代码路径 |
|---|---|
| `tier`、`proposal_only` 的读取与校验 | `cli/src/lib/verify-config.ts`（`normalizeLayeredConfig`）、`spec/logos.config.schema.json` |
| 按档位的扩大规则与 P 的构成、空集合判定 | `cli/src/lib/layered-verify.ts`（`computeLayeredPlan`） |
| `layered_set_empty` 出口、`layers` 新字段、报告 | `cli/src/commands/verify.ts` |
| 切片 checkpoint 的基线部分 | `cli/src/lib/test-slice-manifest.ts`（取值来自同一份集合计算，不另算） |
| `layers` 摘要的 `tier`、历史字段 `inputs_dirty` 的读写校验、全量回归提醒的计算 | `cli/src/lib/verification-history.ts`；`inputs_dirty` 的采集复用 `cli/src/commands/verify-release.ts` 的 `readDirtyPaths`，由 `cli/src/commands/verify.ts` 写入 |
| `enable --lite [--proposal-only]`、按档位的自检、`plan`、`status` 的档位与提醒 | `cli/src/commands/layered.ts`、`cli/src/lib/layered-check.ts` |
| `openlogos status` 的全量回归提醒 | `cli/src/commands/status.ts` |
| 审批提示按档位区分 | `plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs` 及各宿主 guard 副本 |
| 生成指令、帮助与提示文字 | `cli/src/commands/init.ts`、`cli/src/i18n.ts` |
| 交付前自测口径 | `skills/code-implementor/SKILL.md` 及技能插件副本 |

- 需求：AC-LAYERED-LITE-01～18。
- 场景：`core-S13-verify-results.md`「S13 分层验收简易档：提案级集合、空集合与全量回归提醒（layered-lite-tier）」、`core-S09-change-management.md`「S09 分层验收开关的档位参数（layered-lite-tier）」、`core-S11-status.md`「S11 status 的全量回归提醒（layered-lite-tier）」。
- 规范：`spec/test-results.md`「分层验收简易档（layered-lite-tier）」、`spec/cli-json-output.md`「分层验收简易档与全量回归提醒（layered-lite-tier）」、`spec/pretooluse-guard.md`「分层验收开关的档位参数（layered-lite-tier）」、`spec/agents-md.md`「分层验收开关的生成指令」。
- 测试：`core-S13-test-cases.md`「S13 分层验收简易档测试（layered-lite-tier）」（UT-S13-399～438、ST-S13-81～90）、`core-S09-test-cases.md`「S09 分层验收开关的档位参数测试（layered-lite-tier）」（UT-S09-529～541）、`core-S11-test-cases.md`「S11 status 全量回归提醒测试（layered-lite-tier）」（UT-S11-116～120、ST-S11-55）；安装态 smoke：`core-smoke-test-cases.md`（SMOKE-core-412～421）。
