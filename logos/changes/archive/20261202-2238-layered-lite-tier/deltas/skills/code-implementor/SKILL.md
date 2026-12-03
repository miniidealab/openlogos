## MODIFIED — Step 2 补充：切片循环驱动模型（change-flow-redesign）

> 自 change-flow-redesign 起，launched `implement` 默认以**切片循环**推进（场景 S31）。`tasks.md` 的 `[code]` section 每个未勾行 = 一个切片，由宿主（如 RunLogos driver）逐片驱动；Step 2 的"分批策略"在 launched 下即对齐这些切片。

> 🚦 **激活前提（最高优先级，必读）**：下列「每轮只实现一片」的纪律，**仅当 `openlogos next` 实际返回了 `next_node.slice`（即宿主 / driver 正逐片注入「只做这一片」的上下文）时才适用**。
>
> **若你并未被逐片注入**——例如手动执行、没有 driver 驱动循环、或所用 `openlogos` CLI 不支持切片循环（< 0.11，`next` 不输出 `next_node.slice` / `slice_state`）——则**必须在本次实现里把整个 `[code]` section 的所有未勾切片一次性全部实现完**（每片仍各自闭环：业务代码 + 该片 UT/ST + reporter），全部完成后再交 `verify`。
>
> **严禁**在没有逐片注入的情况下，自行把单个 `[code]` 行当作「第一个切片」、实现完就停下等下一轮。**为什么**：切片只 scope `code` 的上下文注入；verify 的推进由宿主逐片驱动，最终必须经过**永远全量回归**的 final verify（见下文第 3 条）。没有逐片注入时只做完一片就停下，其余切片的测试尚不存在 / 不过，final 全量必然飘红，循环无法出环，会直接死锁在 `verify-failed`。

切片循环下的实现纪律（**仅在上述激活前提满足、即宿主正逐片注入时适用**）：

1. **每轮只实现一片**：宿主读 `openlogos next` 的 `next_node.slice` / `slice_state.current` 注入"只做这一片 + 该片相关 spec/测试"的上下文。**逐片注入正是为规避"一次塞太多导致 AI 失败"**。
2. **每片自闭环**：该片的业务代码 + 该片 UT/ST 测试 + reporter 同批交付（与既有 Step 2「闭环要求」一致），切片 ID 来自 `[code]` 行标注的 `UT-Sxx-..`/`ST-Sxx-..`。
3. **checkpoint 的验收范围看 manifest 冻结的 `verify_scope`，final 永远全量回归**：从 `openlogos status` / `next --format json` 的 `slice_verification_state.verify_scope` 读取本提案的范围（slice-verify-efficient-mode）。
   - `baseline`（升级前规划、manifest 缺该字段的提案同此）：每片 checkpoint 回归基线用例 + 已确认切片 + 本片。
   - `null`：manifest 尚未就绪或失效，先按 `next` 的恢复指引处理，不自行假定范围。
   - `owned`（用例数达到 `verify.slice_scope_threshold` 的项目）：每片 checkpoint 只验收已确认切片与本片的 owned 用例（即 `eligible_test_ids`），基线回归由所有切片完成后的 final verify 统一承担。
   - 两种范围下前序切片的 owned 用例都在每片 checkpoint 中重验，后做切片若打断先做切片仍会飘红、loop 不出环；final 以全部已定义用例跑一次全量并要求 100% 覆盖，从模型层杜绝"局部绿全局红"。
4. **交付前自测按范围收窄，绿后才勾该片**：`owned` 范围下交付前只运行覆盖本片 `eligible_test_ids` 的测试，**不再自跑全量回归**——全量回归由 final verify 承担，交付前再跑一遍只会让每片付出两次全量成本；`baseline` 范围下照旧包含基线回归。**分层验收开启时**（`verify.layered.enabled: true`，任一档位）两种范围都以 `openlogos layered status --format json` 的 `plan.eligible_test_ids` 为自测清单，见「Step 2 补充二：分层验收开启时的交付前自测」。该片 checkpoint 所需测试满足后，由宿主把 `tasks.md` `[code]` 该行勾上——OpenLogos 只派生、不代勾。
5. **收敛 = 全部切片勾选 ∧ 末轮全量测试绿**（`code_slices_green`）；达 `max_iters`（默认 30）仍未达成升级 `gate:implement:loop-exhausted`（`skippable:false`，默认不放行未完成大功能）。
6. **修哪片由 verify 失败输出决定**：`next_node.slice` 提示的是"下一个**未建**切片"，不是"该修哪片"；回归飘红（checkpoint 或 final）时具体修复目标由 verify 失败信息判断，归宿主/实现者，引擎不代判。

> 非 launched（initial 单模块默认 / initial 多模块）不默认激活切片循环，沿用既有"按场景/子模块分批"策略。

## ADDED — Step 2 补充二：分层验收开启时的交付前自测（layered-lite-tier）

> 适用条件：项目开启了分层验收（`logos/logos.config.json` 的 `verify.layered.enabled` 为 `true`），不论档位是完整档还是简易档，也不论提案有没有切片清单。未开启时本节不适用，沿用上文的既有规则。

提案级验收只执行「本次验收集合」里的用例；交付前自测如果仍然自跑全量，verify 省下的时间与 token 会被自测原样花掉。分层开启时，自测与验收用同一份清单。

**怎么取清单**

1. 在项目根执行 `openlogos layered status --format json`，读取 `data.plan`。这条命令只读、不受 guard 限制：不执行测试、不写验收历史、不形成切片 checkpoint。
2. `plan.eligible_test_ids` 就是此刻运行 `openlogos verify` 将执行的用例，也是本次自测的范围。
3. **不得为取得清单运行 `openlogos verify`**。那是正式验收：会写验收历史，切片提案还会形成 checkpoint；它是人类确认点，由用户或宿主发起。

**怎么自测**

- 只运行 `plan.eligible_test_ids` 里的**用例**，不自跑全量回归。范围以用例为单位，不以测试文件为单位：同一个测试文件里可以同时有清单内的用例与清单外的用例（例如本片的用例与后续切片的用例写在同一个文件），整文件执行会把清单外的用例一起跑掉。
  - **优先经已接入的测试入口，但先确认它这一轮会收窄**：入口在选中文件之后还会筛掉文件内清单外的用例（`logos/spec/test-results.md`「按清单选文件的测试入口」），可是它**选不出文件时会改为执行原测试命令**——全部测试文件、全部用例都会启动，文件内筛选也不生效。正式的 `openlogos verify` 可以接受这种回退（门禁仍然正确），交付前自测不可以：后续切片的用例会被执行。因此执行入口之前先做一次只读的确认：
    1. 把清单作为 JSON 数组放进环境变量 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`，以入口脚本开头配置的同一组 `--include` / `--exclude` 执行 `openlogos select-tests --format json`（只读，不启动测试）。
    2. `data.narrowed` 为 `true` 且 `data.files` 非空：入口这一轮会走收窄分支，带着同一个环境变量执行测试入口。
    3. `data.narrowed` 为 `false`（原因见 `data.reason`，如 `ids_not_found`——用例编号在运行时拼出、源码里没有完整字面量，`data.missing_ids` 给出是哪几条），或命令不可用、`data.files` 为空：**不要执行测试入口**。改用下一条的单条用例选择器；框架没有可靠的选择器时，停止这次自测并向用户报告具体原因（原因代码、找不到的编号）与修正办法（在注册该用例的测试文件里写出完整编号后重试），不以整文件或全量执行代替。
    4. 选中的文件很多、入口会因路径总长超过上限而回退时（入口模板的长度上限），同样按第 3 步处理。
  - **入口没有接入、手动执行时**：用测试框架能精确定位单条用例的选择器，逐条指定清单内的用例——例如 pytest 的完整 node ID（`tests/test_x.py::test_ut_s01_04`）。不要只给文件路径。
  - **框架没有可靠的单条用例选择器时**（如 vitest：位置参数是子串过滤，`-t` 作用在含分组名的完整名称上，都不能可靠收窄）：只有在该文件内的全部用例都在清单内时才可以整文件执行；否则先按模板接入测试入口，不要以整文件执行代替。
  - 自测结束后核对实际执行的用例，作为第二道检查：有清单外的用例被执行（尤其是 `plan.pending_test_ids` 里的）说明选择方式不对，它们的失败不代表本片有问题，不要为了让它们通过而提前实现后续切片。事后核对不能代替执行前的确认——用例一旦启动，这次自测的范围就已经越界。
- **始终以清单为准**。`plan.expansion.level` 只是说明信息，不覆盖清单：
  - 没有切片的提案扩大到全量时，清单本身就是全部用例，照清单执行；
  - 有切片的提案即使扩大级别为 `full`（例如提案声明 `shared_change: true`），清单仍只含当前切片可执行的用例。`plan.pending_test_ids` 里是后续切片尚未实现的用例，**不要执行它们**——它们现在必然失败。全量回归由全部切片完成后的 final verify 承担。
- 清单里有用例失败时修到通过再交付；清单之外的用例不在本次自测范围内，不因它们没跑而补跑。

**清单拿不到或提示会失败时**

| `plan` 的状态 | 做法 |
|---|---|
| `null` | 分层未开启或没有活跃提案：本节不适用，按既有规则自测 |
| `available` 为 `false` | 按 `reason` 处理（如切片清单无效，按 `openlogos next` 的恢复指引）；不改用全量自测绕过 |
| `gate_block` 为 `layered_set_empty` | 本次改动没有任何用例会被验收，verify 会直接判 FAIL：为这次改动补充或修改测试用例（经规格 delta），或在提案「受影响场景」段声明受波及的场景 |
| `gate_block` 为 `main_path_invalid` / `main_path_over_limit` | 主链路小节写错或超限，verify 会在执行前判 FAIL：报告给用户，由用户决定修正小节 |
| `gate_block` 为 `test_change_set_invalid` | 已合并提案的测试变更集无效：按 verify 的既有恢复指引处理 |

**不要做的事**

- 不要因为「保险起见」在交付前再跑一遍全量。全量回归在发布前由 `openlogos verify --release` 完成；`openlogos status` 会提示当前代码线上还有几个提案没有被发布级验收覆盖。
- 不要自行执行 `openlogos layered enable` / `disable` 来改变档位；开关由用户决定。
- 不要把 `plan` 当作验收证据：自测通过不等于验收通过，仍须经正式的 `openlogos verify`。
