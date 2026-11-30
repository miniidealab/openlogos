# 测试—切片 Manifest 协议

## 1. 目的与适用范围

本规范定义多切片 launched 代码提案的测试归属、稳定切片身份、checkpoint/final 验收和缺清单恢复。它适用于 `[code]` 含两个及以上顶层切片的活跃提案；单切片、docs-only 与已越过 final 的 legacy 提案可沿用既有全量 verify。

OpenLogos 是协议判定和状态持久化的唯一事实源。slice-planner 是 manifest 唯一生产者；verify 是 checkpoint/marker/loop 账本唯一写入者；RunLogos 等宿主只消费结构化动作并调度 Agent。

## 2. 文件与写入者

| 文件 | 位置 | 唯一写入者 | 更新方式 |
|---|---|---|---|
| `SPEC_MERGED.test_change_set` | `logos/changes/<slug>/SPEC_MERGED` | `openlogos merge` | 与 resources、metadata 同一次原子落盘批次；marker 最后写 |
| `TEST_SLICE_MANIFEST.json` | `logos/changes/<slug>/` | `openlogos slice plan` | 与 `tasks.md` 的 `[code]` 段在**同一次命令内**顺序写出；临时文件校验后原子 rename |
| `tasks.md` 的 `## [code]` 段 | 同上 | `openlogos slice plan` | 整节替换（checkbox 按 §2.3 判据逐条目保留）；`[delta]` / `[deploy]` 段与其 checkbox 状态字节恒等 |
| `SLICE_CHECKPOINTS.jsonl` | 同上 | `openlogos verify` | append-only；等价 PASS 幂等；行 schema 与身份绑定见 §6 |
| `LOOP_ITERS` | 同上 | `openlogos verify` | 仅真实 Gate 尝试 append |
| `VERIFY_PASS` / `VERIFY_FAIL` | 同上 | `openlogos verify` | 既有 marker 规则；PASS 仅 final |

`openlogos merge` 必须在掌握 category=`test` canonical targets 的 before/final 字节时生成 change set；slice-planner、verify、status、next、change-lint、宿主和 code-implementor 均只读。verify、status、next、宿主和 code-implementor 禁止写 manifest；宿主禁止写 checkpoint/marker 或从 `tasks.md`、Delta、Git 建立影子 changed-ID 清单。

### 2.1 写入权与判定权同源

`TEST_SLICE_MANIFEST.json` 与 `tasks.md` 的 `## [code]` 段是 OpenLogos 判定切片验收前沿的两个 canonical 产物，因此**必须由 OpenLogos 自己写出**（架构 §四十三.1）。

slice-planner 是这两个产物内容的**生产者**，不是**写入者**：它产出结构化 `slices.json`（每项含 `slice_id`、`task_text`、`owned_test_ids`、`runner_selectors`、`spec_targets`）并交 `openlogos slice plan --file <slices.json>` 落盘，正式产物一律由 OpenLogos 写入。此前规格把 slice-planner 记为 manifest 的唯一生产者，而 OpenLogos 虽已导出 `writeTestSliceManifestAtomic()` 却零调用方——实际写出字节的是 Agent，判定权与写入权分离；本条把写入权收回 CLI 的结论不因外壳形态改变而放宽。

结构化输入是这条边界的形态，不是可选风格：`owned_test_ids` 是 verify 计算 eligible 的输入，属流程判断数据，只能来自本命令写入的 manifest，**禁止**从 `[code]` 段散文反解析（`spec/cli-json-output.md`「结构化事实源不变量」）。

### 2.2 两产物的原子一致性

manifest 的 `task_fingerprint` 是对 `tasks.md` 的 `[code]` 段求得的指纹，二者存在硬性一致性约束。该一致性**由构造保证**（架构 §四十三.2）：

- 两个产物在同一次 `slice plan` 调用内顺序写出，全部校验前置于任一产物**正式落盘之前**（机制见 §2.2.1：两产物先写同目录临时文件，校验全过才逐一原子 rename）——校验不通过时两产物字节均不变（零副作用），不存在「先写了一个再发现不合法」的半写态；
- `task_fingerprint` 由 OpenLogos 依其**刚写出**的 `tasks.md` 计算，不接受外部提供——写入者与指纹计算者同一方、同一时刻，漂移窗口从构造上消失。

禁止以纪律、约定或生产者自查替代该保证。特别地，禁止由被检查者自己运行的「交付前自查」充当硬门。

**校验判据必须与读取侧同一单点。** 写入侧不得自建判据副本：产物是否合法一律由读取侧的 `deriveSliceVerificationState()` 判定（含其全部违规产出点与 `fix_hint`，诊断码见 §8），写入口只保留连构造 effective view 都无法进行的**纯输入形状检查**——输入 JSON 可解析、`slices` 为非空数组之类。凡在写入口另抄一份「结构 + 归属 + ID 真实性」检查的实现均属违规，**无论其当下是否与读取侧等价**。

理由是这类副本的生长方式：它按事故增量长出来——有人踩过幽灵 `owned_test_ids`，就补上那一条；没人踩过 `spec_targets` 的 `logos/resources/test/` 前缀，就一直不补。于是 fail-open 的真实形态不是「写入口忘了校验」，而是「写入口校验用的是一份过时的副本」，且副本与正本的漂移无人检查。这与「围栏提取单点」「测试 ID 语法单点」是同一条结论的再次应用：**判据只能有一份，第二份的存在本身就是缺陷**。

本节的不变量与保证它的机制是两件事：机制由「同一 `apply` 事务、失败整体回滚」改为「单命令内校验前置 + 顺序写入 + 指纹即时自算」，**不变量本身逐字不变**。

#### 2.2.1 「不适用」不是负面结论

`slice plan` 的合法性判定发生在任一产物**正式落盘之前**，判据取读取侧同一单点（§2.2）：

1. `tasks.md`（含新 `[code]` 段）与 `TEST_SLICE_MANIFEST.json` 先各自写入同目录临时文件并 fsync/关闭；
2. 以 `deriveSliceVerificationState()` 对**即将生效的这一对产物**整体判定——判定输入是临时文件的内容，不是在盘旧字节；
3. 结论为 `valid`（或判定器按本节下表设计上不适用，即 `null`）才把两个临时文件逐一原子 rename 为正式产物；
4. 结论为 `invalid` / `unsupported` 时删除临时文件、以非零退出结束：`tasks.md` 与 `TEST_SLICE_MANIFEST.json` 字节均不变（零副作用），旧有效文件不被覆盖。

因此不存在「先写了一个再发现不合法」的半写态，也不需要写盘后的补偿回滚——回滚窗口从构造上不存在。**特别地，禁止先以普通写入提交 `tasks.md`、再去写 manifest**：那条路径下 manifest 非法时 `tasks.md` 已被改写且无从恢复，直接违反 §2.2 的两产物原子一致性。

拒绝时必须把 validator 的 violations **原样输出**（逐条保留 `code` / `path` / `message` / `fix_hint`，顺序稳定），不得折叠为一句摘要错误。这些明细已经足够让生产者在**当轮**改正 `slices.json` 并重跑，折叠即等于把一个可自愈的失败升级为停点——同一份明细在读取侧被要求原样带出（见本节下文），写入侧不得例外。

但「判定器不适用」与「判定器给出负面结论」的区分不随外壳删除而消失，它转移到**消费侧**（`verify` / `status` / `next` / 宿主）：

| `deriveSliceVerificationState()` 结论 | 含义 | 消费方行为 |
|---|---|---|
| `null`（判定器按设计不适用） | `shouldUseSliceVerification()` 为假（当前唯一形态：`tasks.length < 2` 的单切片计划——单切片下 `owned_test_ids` 的确定性恢复没有意义，切片验证按设计不启用） | 走既有全量 verify；manifest 为**惰性产物**，其在盘与否不改变行为 |
| `valid` | 切片验证适用且当前产物合法 | 进入 `slice-checkpoint` 增量验收 |
| `invalid` / `unsupported` | 负面结论 | 走 §9 恢复动作合同 |
| `stale` | 指纹漂移（审计观察） | **告警而非阻塞**——审计产物不得出现在流程分支的条件里 |

消费方必须**显式区分** `null` 与 `valid` 两种来源，不得无差别合并——未来新增的 `null` 来源不得被静默放行。禁止把「不适用」读成失败（0.14.12～0.14.13 的缺陷形态：`status !== 'valid'` 使所有单切片提案永久无法写出 `[code]`），也禁止以「把单切片拆成两片满足判定器」作为替代。

负面结论必须把 validator 的 violations **原样带出**（保留 `code`、`path`、`message`、`fix_hint`），不得压缩为单条摘要：消费方要靠它定位到底是哪个 `spec_targets` 或哪个 `task_text` 不合格。**负面结论必伴随非零 violations**；诊断文案不得渲染 `unknown`——「负面结论 + 0 条违规」的组合意味着守门把「没有结论」读成了结论，属违规实现。

不得为此新建第二套宽松 validator。判定权与写入权在同一进程内（§2.1），若在写盘前不互相对账，判定方就只能事后发现问题、无法事前阻止——这正是「约束没有失败信号」（架构 §四十一.6.2）的形态。**一个只被定义、没有调用方的复核函数，等于没有这条约束。**

### 2.3 恢复重跑与 checkbox 保留

manifest 失效（missing / invalid / stale）时，OpenLogos 依 `deriveSliceVerificationState()` 自身结论输出 `next_node.id=plan-slices`。**恢复动作就是以相同 `slices.json` 重跑 `openlogos slice plan --file <slices.json>`**——不存在恢复事务、恢复相位或 `--recover` 开关，恢复与初次规划是同一个动作。

恢复重跑必须保住已完成切片的实现进度。该保证**由写入者构造性完成**：

- `slice plan` 逐 `slice_id` 判定 checkbox——新输入中某 `slice_id` 的 `task_text` 与其旧值**逐字相等**时，该条目沿用旧 `[code]` 段中的勾选状态；不相等（或该 `slice_id` 是新增）时写为未勾选。
- 旧值取自在盘旧 manifest 的 `slice_id → task_text` 映射；旧 manifest 缺失或不可解析（manifest missing 的恢复正是此形态）时退化为直接在旧 `[code]` 段中查找同文本条目——判据仍是同一条「文本逐字相等才保留」。
- 初次规划没有旧 `[code]` 条目与旧 manifest，该规则天然无副作用；因此**不需要**区分「初次」与「恢复」两种调用形态。

判据取 `task_text` 逐字相等，理由是它可构造判定：内容没变则既有进度仍然可信；内容变了则进度不再可信，重置为未勾选是安全侧。**禁止**新增开关把「是否保留进度」的判定权外移给调用方——调用方传错即静默丢进度，正是本规范 §2.2 所禁止的「以纪律替代构造保证」；**同样禁止**在文档或 Skill 中写「Agent 记得手工恢复勾选」作为兜底。

`slice plan` **不触碰** `SLICES_APPROVED` 与 `SLICE_CHECKPOINTS.jsonl`：前者是 slice-exit 门的产物、后者是 verify 的账本（§2 写入者表）。

**恢复重跑保住的不只是 checkbox，还有 checkpoint 账本。** 恢复以逐字相同的 `slices.json` 重建 manifest，其**判定实质**（`slices`、`task_fingerprint`、`spec_fingerprint`）与重建前完全一致，故按 §6.1 算出的身份不变，已确认切片继续被采信、前沿停在首个未确认切片。这条保证同样**由构造完成**——身份只由判定实质决定，不含 `generated_at` 这类写盘时刻的审计字段（§6.1）。§9「恢复仅重建 manifest、保留 checkpoint」由此从名义变为实质。

**恢复重跑同样保住冻结的验收范围。** manifest 的 `verify_scope`（§3）属于判定实质，`owned` 时计入身份（§6.1）。若恢复重跑按当前配置重新判定它，配置或用例数一变，身份就随之变化，已确认切片被作废——恢复反而触发重跑。因此 `slice plan` 只在形成新划分时判定范围，同一划分的重跑沿用冻结值，规则见 §2.3.2。

#### 2.3.1 恢复入口的可达性与产物所有权

恢复入口的可达性是本规范的一部分：**只要判定为可自动恢复（§8 表中「可自动恢复=是」且 `human_action_required=false`），恢复动作就必须真实可执行**。`slice plan` 无前置相位、无活跃名额、无终态短路，任何时刻都接受一次合法输入——这正是删除事务外壳后恢复入口不再可能被永久短路的原因（旧形态下 `completed` 的 `allowed_actions` 为空、恢复事务又创建不出来，提案被永久锁死在 `plan-slices`）。

由此派生两条硬性要求：

- **禁止要求消费方删除或改名 OpenLogos 拥有的产物**（`TEST_SLICE_MANIFEST.json` 等）来「腾位」或「触发恢复」。让消费方去改它与「canonical 产物只由 OpenLogos 写」（§2.1）直接冲突。任何把「人工删除产物文件」写进恢复步骤的文档、Skill 或测试夹具都是违规的——**测试夹具尤其**：在夹具里预先删除该文件，等于把人工绕过写进前提，会使本条约束在测试中天然不可见。
- **文档与投影必须与实际命令面一致。** 恢复指引不得提示已删除的命令面（`slice transaction submit-content / seal / apply / recover / abort / reopen`）；拒绝文案不得断言未发生的前提（例如在写入成功的现场声称「已整体回滚」）。指引不可执行时 Agent 无路可走，会退而写出无人消费的死文件——这是本条被列为硬性要求的实证来由。

#### 2.3.2 验收范围的沿用与恢复（slice-verify-efficient-mode）

`slice plan` 写 manifest 时按下表决定 `verify_scope`，取第一条成立的。判定权与写入权仍在同一进程内（§2.1），不新增恢复相位、开关或状态文件，冻结值只取自既有可信产物：

| 情形 | 写入值 | `verify_scope_source` |
|---|---|---|
| 在盘旧 manifest 可解析、schema 主版本为 1、`verify_scope` 合法或缺省，且即将写出的 `slices` 与旧 `slices` 逐项相等 | 旧值；缺省时显式写 `baseline` | `retained` |
| 旧 manifest 可用，但 `slices` 不相等 | 按 §2.4 重新判定 | `decided` |
| 旧 manifest 缺失、不可解析或 `verify_scope` 非法 | 从账本恢复：以即将写出的判定实质分别按 `baseline` 与 `owned` 计算 §6.1 身份，与 `SLICE_CHECKPOINTS.jsonl` 中 `openlogos/slice-checkpoint@2` 且 `result=PASS` 的行比对；恰好一个候选命中即采用 | `recovered` |
| 同上，两个候选都命中 | 拒绝：`SLICE_PLAN_VERIFY_SCOPE_AMBIGUOUS`，两产物零改写；不得按当前配置择一 | — |
| 同上，都不命中 | 当前划分没有已确认切片、无进度可保，按 §2.4 判定 | `decided` |

- 「逐项相等」比较即将写出的 `slices` 与旧 manifest 的 `slices`（逐字段、保序），与 §2.4 的重划判据同源；不比较 `generated_at`，也不比较指纹——指纹漂移（stale）的恢复正是需要沿用范围的情形。
- 读账本是只读：`slice plan` 不写 `SLICE_CHECKPOINTS.jsonl`（§2 写入者表不变）。`@1` 行按 manifest 文件字节绑定，重建的 manifest 不可能命中，不参与比对。
- 沿用与账本恢复两条路径不读 `verify` 配置；配置非法只在需要判定时拒绝（`SLICE_PLAN_VERIFY_SCOPE_CONFIG_INVALID`），不得使 §2.3.1 的恢复入口不可达。

### 2.4 已完成规划的重划

切片划分本身被证实有误时（manifest 可完全有效，§2.3 的失效恢复不触发），**重划与初次规划是同一个动作**：修改 `slices.json` 后重跑 `openlogos slice plan --file <slices.json>`。不存在 `reopen` 动作、重开留痕文件与终态事务归档。

**不得**以手工编辑 `[code]` 段或手工写 manifest 替代——那是 §2.1 写入权合同下的违规路径。

**产物处置**：重跑整体替换 `[code]` 段与 manifest，两者在同一次调用内先后写出（§2.2），任何时刻不得半新半旧。checkbox 按 §2.3 判据**逐条目独立处置**：`task_text` 被改写的切片重置为未勾选，未改写的保留原状态——「划分错了」与「这一片已经做完了」是两件事，不因同批重跑而互相牵连。

重划改变了 `slices`，manifest 的**判定实质身份**随之变化，**verify 只采信身份与当前 manifest 一致的 checkpoint 行**（§6.1）——旧划分的 PASS checkpoint 不得冒充新划分的收敛证据。

**重划重新判定验收范围。** 新划分按当前 `verify.slice_scope` 与 `verify.slice_scope_threshold` 判定 `verify_scope`：`baseline` / `owned` 直接采用；`auto` 时，落盘那一刻已合并测试规格中已定义的非 manual UT/ST 用例数（集合 D 的大小，不与模块范围求交）大于等于阈值（缺省 1000）取 `owned`，否则取 `baseline`。配置取值非法时以 `SLICE_PLAN_VERIFY_SCOPE_CONFIG_INVALID` 拒绝且零副作用。此后提案内用例数或配置的变化都不改变已冻结的范围，直到下一次重划。

该判据必须锚在判定实质上，不能锚在文件字节上：后者对**输入完全没变的空转重跑**也会变化（`generated_at` 每次不同），于是「作废」在两种本该区分的情形里一律发生，这条不变量便失去判别力，同时把 §2.3 的恢复承诺一并推翻。

`SLICES_APPROVED` 在场时重跑不自动作废该 marker（`slice plan` 不触碰它，§2.3）；批准与当前划分是否仍匹配，由 slice-exit 门依重跑后的 `[code]` 重新确认。

## 3. Manifest Schema v1

顶层对象：

| 字段 | 类型 | 必填 | 约束 |
|---|---|---|---|
| `schema` | string | 是 | 精确为 `openlogos/test-slice-manifest@1` |
| `change` | string | 是 | 等于活跃 guard slug |
| `module` | string | 是 | 等于活跃 guard module |
| `task_fingerprint` | string | 是 | `sha256:` 加 64 位小写十六进制 |
| `spec_fingerprint` | string | 是 | 同上 |
| `generated_at` | ISO 8601 string | 是 | 审计字段，不参与 fingerprint |
| `slices` | array | 是 | 非空、有序、slice ID 唯一 |
| `verify_scope` | string | 否 | `baseline` 或 `owned`；checkpoint 验收范围（§7），由 `slice plan` 按 §2.3.2 / §2.4 写入；缺省按 `baseline` 读取 |

每个 `slices[]` 项：

| 字段 | 类型 | 必填 | 约束 |
|---|---|---|---|
| `slice_id` | string | 是 | `^[a-z0-9][a-z0-9-]{2,63}$`；同 manifest 唯一且重建稳定 |
| `task_text` | string | 是 | 对应 `[code]` 顶层 task 的非空规范化文本 |
| `owned_test_ids` | string[] | 是 | 非空、去重、稳定排序；每个 ID 存在于已合并规格 |
| `runner_selectors` | string[] | 是 | 非空、去重；可执行 owned tests |
| `spec_targets` | string[] | 是 | 非空、项目根相对测试规格文件路径；无绝对路径或 `..` |

v1 对未知顶层/切片字段允许读取并保留，以支持 1.x 增量；未知 `schema` 主版本不得覆盖，状态为 `unsupported`。

`verify_scope` 是 1.x 增量字段：缺省的旧 manifest 按 `baseline` 读取，行为与引入前相同；在场但取值不是 `baseline` / `owned` 时判 `test-slice-manifest-invalid`（violation `path` 为 `verify_scope`），按 §9 自动恢复。新写出的 manifest 一律显式写出该字段。

示例：

```json
{
  "schema": "openlogos/test-slice-manifest@1",
  "change": "make-verify-slice-aware",
  "module": "core",
  "task_fingerprint": "sha256:5f2f8f536ab387bd9b2738e70c4e5416c328e4c91e8f4bb90ff0d99688c5c9bb",
  "spec_fingerprint": "sha256:c2fda0fb20b808d3eb0953c71b37b1fefdbbb5b7c2e5bb2a1ed086e3a101bf29",
  "generated_at": "2026-08-15T00:00:00.000Z",
  "verify_scope": "owned",
  "slices": [
    {
      "slice_id": "slice-01-manifest-validation",
      "task_text": "实现 manifest schema、校验与恢复诊断闭环",
      "owned_test_ids": ["ST-S32-10", "UT-S32-32"],
      "runner_selectors": ["ST-S32-10", "UT-S32-32"],
      "spec_targets": ["logos/resources/test/core-S32-test-cases.md"]
    }
  ]
}
```

## 4. Fingerprint 规范

### 4.1 task_fingerprint

输入为 `[code]` section 的结构化模型：按顶层顺序保留规范化 `task_text` 与父子关系，子任务按文档顺序保留；checked 状态、列表标记、行尾空白和无语义空行不参与。序列化为 UTF-8 canonical JSON 后计算 SHA-256。

### 4.2 spec_fingerprint

输入为所有 `spec_targets` 的有序集合。路径按字典序排序，每项由项目根相对 POSIX 路径、NUL 分隔符和文件规范化 UTF-8 字节组成；行尾统一 LF，保留其余内容。结果整体计算 SHA-256。测试 ID 定义增删改必然改变该值，test-results JSONL 不参与。

## 5. 归属与集合不变量

设 `D` 为当前已合并测试规格中定义的全部真实 UT/ST/SMOKE ID；`C` 和 `R` 必须来自有效 `openlogos/test-change-set@1`：

- `C`：before/final 结构化记录对账后，新增或记录语义实际修改的 ID；
- `R`：before 存在而 final 不存在的 ID；
- `B = D − C`：未被本提案修改、在 final 中仍存在的 baseline 回归；
- `O`：所有 `owned_test_ids` 的并集。

```text
O = C
∀i≠j: owned(slice_i) ∩ owned(slice_j) = ∅
∀id∈O: id exists in exactly one spec_target
C ∩ R = ∅
R ∩ D = ∅
```

原样携带到 final 的测试记录即使出现在本提案触及的整份测试 Delta 中，也属于 B，不得进入 C。删除项只进入 R，不进入 owned、eligible、pending 或 uncovered；规范化记录包含正式 target 路径，因此同一 ID 跨 target 移动必须进入 C。一个测试跨能力线时仍须选择一个唯一 owning slice；无法唯一选择则 `test-slice-assignment-ambiguous`，不得猜测。

## 6. Checkpoint Ledger v1

每行是独立 JSON 对象：

```json
{"schema":"openlogos/slice-checkpoint@2","slice_id":"slice-01-manifest-validation","manifest_sha256":"sha256:3b2f6dd12f46176766b38f21a55d58265f0c6f9f4f221f5c49c88b91b618daef","result":"PASS","eligible_test_ids_sha256":"sha256:ae3fca61d0d812c565ed97c82ff9e779df3fdd879faccc623733425983af5c95","timestamp":"2026-08-15T00:10:00.000Z"}
```

字段均必填；`result` 为 `PASS|FAIL`。

### 6.1 身份绑定：判定实质，不是文件字节

`manifest_sha256` 承载的语义是「这条 PASS 属于**哪一份切片划分**」。自 `openlogos/slice-checkpoint@2` 起，该值为 manifest **判定实质的规范化哈希**：对 `schema`、`change`、`module`、`slices`（逐字段、保序）、`task_fingerprint`、`spec_fingerprint` 求规范化 JSON 的 SHA-256，**排除 `generated_at`**。

**`verify_scope` 只在取值为 `owned` 时计入身份**：此时规范化 JSON 额外含 `"verify_scope": "owned"`；取值 `baseline` 或字段缺省时，哈希输入与上句逐字节相同。这样升级不改变任何既有 manifest 的身份，旧 manifest 被补写 `verify_scope: "baseline"` 后身份也不变；而同一划分的 `baseline` 与 `owned` 两份 manifest 身份不同，PASS checkpoint 不会跨验收范围冒充。验收范围计入身份的理由与指纹相同：它决定了这条 PASS 验收过哪些用例。

排除 `generated_at` 是规范性要求，不是实现口味：它是**无判定价值的写盘时刻**——两次调用相差毫秒即不同，而这种不同不携带任何关于「切片划分或其依赖是否改变」的信息，故不得进入任何流程分支的条件（`spec/cli-json-output.md`「指纹语义（降级为观察）」）。此前该值取 manifest **整份文件字节**的 SHA-256，于是一个只差毫秒的时间戳即可让整本账本失效——§2.3 的恢复重跑以逐字相同的输入重建 manifest 时 `generated_at` 必然不同，§9 承诺的「保留 checkpoint」随之名存实亡。

**这与两个 fingerprint 计入身份并不矛盾。** 指纹有两种角色，被禁止的只是其中一种：把指纹的 stale **漂移诊断**升格为独立阻塞门（功能规格 §2.68.4）——那回答的是「产物写出后依据有没有被改过」。身份回答的是另一个问题：「某条已落盘的 PASS 属不属于**当前这份**划分」，而 `task_fingerprint` / `spec_fingerprint` 恰好是这个问题的答案所在，故必须计入。角色区分见 `spec/cli-json-output.md`「指纹语义（降级为观察）」。反过来说，若以「指纹是观察面」为由把它们排除出身份，「划分或其依赖的规格已经变了」这件事在归属判定中就不可见，旧绿得以冒充新证据。

两侧都由构造保证：

| 情形 | 身份 | 账本 |
|---|---|---|
| 恢复重跑（§2.3，输入逐字未变） | 不变 | 已确认切片继续被采信，前沿停在首个未确认切片 |
| 重划（§2.4，`slices` 变更） | 变化 | 旧划分的 PASS 全部落空，不得冒充新划分的收敛证据 |
| 规格重合并（`spec_fingerprint` 变化） | 变化 | 旧绿不再是对当前规格的证据，账本作废 |
| 同一划分重跑，配置或用例数已变化（§2.3.2，范围沿用） | 不变 | 已确认切片继续被采信 |
| 旧 manifest 缺 `verify_scope`，同一划分重跑补写 `baseline` | 不变 | 已确认切片继续被采信 |

`spec_fingerprint` 计入身份是有意的：切片所依赖的已合并规格变了，此前的通过就不再是对当前规格的证据。

### 6.2 混合账本与按行兼容读

账本 append-only，历史行不得改写、重写或清空（§10）。因此升级期 `@1` 与 `@2` 行共存是**正常形态**，读取必须按**行自身的 `schema`** 分派：

| 行 schema | `manifest_sha256` 的比对对象 |
|---|---|
| `openlogos/slice-checkpoint@2` | §6.1 的判定实质身份 |
| `openlogos/slice-checkpoint@1` | manifest 整份文件字节的 SHA-256（旧规则，语义逐字不变） |
| 未知主版本 | 保守不采信：该行不进入确认集合，也不构成 violation、不中断（§11） |

新写入一律 `@2`。**禁止**原地改写 `@1` 行的含义，也禁止把两套规则合并成一套——同一字段名在同一账本内含义可变而无法分辨，消费方将无从判断某一行该按哪套读。不做按行兼容读的后果是确定的：升级瞬间全部在途提案的已确认切片一次性作废，用一轮全量重跑换一个本不需要代价的修复。

### 6.3 采信与幂等

完成判定只采信**身份匹配当前 manifest** 且 `result === "PASS"` 的行。相同 `slice_id + manifest_sha256 + eligible_test_ids_sha256 + PASS` 重试不得重复追加。身份不匹配的行保留审计，但不参与确认集合。

## 7. verify 模式与集合

有效 PASS checkpoint 对应的切片集合为 `P`；按 manifest 顺序第一个不在 P 的切片为 A：

```text
A exists:
  mode = slice-checkpoint
  eligible = B ∪ owned(P) ∪ owned(A)      # verify_scope = baseline（含缺省）
  eligible = owned(P) ∪ owned(A)          # verify_scope = owned
  pending = C − owned(P) − owned(A)

A absent and code section complete:
  mode = final
  eligible = D
  pending = ∅
```

`verify_scope` 取 manifest 冻结值（§3），缺省为 `baseline`。`owned` 范围下基线 B 不在 eligible：不计入分母、不计 uncovered；基线回归由 final 承担，final 的集合与硬门不随范围变化。checkpoint 执行预跑命令前注入 `OPENLOGOS_VERIFY_SLICE_SCOPE=<verify_scope>`（与 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 一起）；final 不注入该变量。

checkpoint 对 eligible 执行既有 100% 覆盖、合法状态、去重和通过率 Gate。PASS 追加 checkpoint、不写 `VERIFY_PASS`；FAIL 写 `VERIFY_FAIL` 与 `LOOP_ITERS{verify_mode:"slice-checkpoint",attempted_slice_id:A}`。final 保持全量硬门，只有 PASS 写 `VERIFY_PASS`。

**环境与分层停因例外（verify-precheck-not-loop-iter）**：活跃提案的 checkpoint 或 final 以 `gate.reason` 为 `verify_env_not_ready`、`acceptance_requirement_undeclared`、`verify_requirements_invalid` 或 `case_tier_mismatch` 判 FAIL 时，照常写 `VERIFY_FAIL`；checkpoint 照常向 `SLICE_CHECKPOINTS.jsonl` 追加 A 的 FAIL 尝试记录（审计），但**不写** `LOOP_ITERS`。FAIL 尝试记录不进入 P，确认集合与下一次 A 不变；之后 A 的真实测试失败照常写 `LOOP_ITERS{verify_mode:"slice-checkpoint",attempted_slice_id:A}`。final 以这些原因 FAIL 时同样不写 `LOOP_ITERS`，本次验收历史记录带 `formal_final_before`（功能规格 §2.117.7）。

pending 不是 reporter status，不生成结果、不进入 uncovered。runner 输出 pending ID 时返回 `result_outside_eligible_scope`；`owned` 范围下输出基线 ID 同样返回 `result_outside_eligible_scope`。

### 7.1 与模块范围求交（module-scoped-verify）

多模块项目启用按模块限定 verify 范围时（启用条件与范围 M 的计算见功能规格 §2.96），上述集合先与**范围内用例集** `S` 求交，再进入 checkpoint / final 判定：

```text
D_M = D 中定义在「文件名前缀 ∈ M 的测试规格」或「不带已登记模块前缀的全局测试规格」里的 ID
S   = D_M ∪ C
B_S = B ∩ S

A exists:
  mode = slice-checkpoint
  eligible = B_S ∪ owned(P) ∪ owned(A)    # verify_scope = baseline（含缺省）
  eligible = owned(P) ∪ owned(A)          # verify_scope = owned（C ⊆ S，求交不改变结果）
  pending = C − owned(P) − owned(A)

A absent and code section complete:
  mode = final
  eligible = D ∩ S
  pending = ∅
```

- **变更测试始终在范围内**：本提案修改的测试 `C` 无条件并入 `S`。测试 delta 的文件名前缀本就会把其模块计入 M，这一条用来保证即使出现前缀与 M 不一致的情况，`owned`、`confirmed`、`attempted` 与 `pending` 也不会被范围裁掉；`O = C` 等 §5 不变量不变。
- **范围外结果**：结果行 `id ∈ D − S` 时既不进入 eligible 判定，也不返回 `result_outside_eligible_scope`，而是按 `spec/test-results.md`「按模块限定 verify 范围的运行约定」忽略，计入 verify JSON 的 `scope.out_of_scope_result_count`。`result_outside_eligible_scope` 只用于范围内、但不在本次 eligible 中的 ID（如 pending）。
- **注入**：`OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 注入求交后的 eligible。
- **未启用或 `scope.mode` 为 `all` / `fallback-full`**：`S = D`，上式退化为本节开头的原始公式，行为与引入前一致。
- manifest、checkpoint ledger 与 fingerprint 的格式不因模块范围改变（`verify_scope` 是验收范围，不是模块范围）。范围 M 不写入 manifest，每次 verify 按当时的改动重新计算。因此同一 manifest 下，前后两次 checkpoint 的范围可以不同；已采信的 checkpoint 不因后续范围变化而重新判定。

## 8. Validator 与诊断码

validator 必须先通过 TestChangeSetReader 验证 change set，再验证 slice manifest，且全部发生在 runner 启动前：

| code | 条件 | 可自动恢复 |
|---|---|---|
| `test-change-set-missing` | `SPEC_MERGED` 类型要求 change set，但字段缺失 | 否；回到 merge/人工边界 |
| `test-change-set-invalid` | schema、精确字段、排序、集合、target identity 或 payload hash 非法 | 否 |
| `test-change-set-unsupported` | 未知 change-set 主版本 | 否 |
| `test-change-set-tampered` | target 当前字节与记录的 after hash 不一致 | 否 |
| `test-slice-manifest-missing` | 多切片 implement 缺文件 | 是，前提是 change set 有效 |
| `test-slice-manifest-invalid` | v1 schema/字段/路径/selector 非法 | 是，前提是 change set 有效且归属无歧义 |
| `test-slice-manifest-stale` | task/spec fingerprint 不匹配 | 是，前提是 change set 有效 |
| `test-slice-manifest-unsupported` | 未知主版本 | 否 |
| `test-slice-id-duplicate` | slice ID 重复 | 是 |
| `test-slice-test-id-missing` | C 中 ID 未归属 | 是 |
| `test-slice-test-id-duplicate` | 一个 ID 多重归属 | 否，需消歧 |
| `test-slice-test-id-unknown` | owned ID 不在 D 或不在 C | 是 |
| `test-slice-assignment-ambiguous` | 无唯一 owning slice | 否 |
| `slice-task-state-inconsistent` | checkpoint 全过但 task 未完成等 | 否，修复任务事实 |

只有 change set 有效时，slice-manifest 的可恢复状态才可输出 `plan-slices`。任何 change-set violation 都不得写 `VERIFY_FAIL`、checkpoint、`LOOP_ITERS`、tasks 或 manifest，不得启动 runner，也不得派 slice-planner。validator 输出全部 violation、精确字段路径和修复提示，结果排序稳定。

**checkpoint 行的未知主版本不是 violation。** 账本 append-only 且允许多版本共存（§6.2），故读到未知 `schema` 主版本的行时保守处置：该行不进入确认集合，不产生诊断码、不中断 validator、不阻断 runner。这与 manifest 自身的 `test-slice-manifest-unsupported`（整份产物不可解释，必须阻断）是两回事——前者是账本里的一行，跳过它不影响其余行的可解释性。

## 9. 恢复动作合同

有效 change set + slice manifest missing/invalid/stale 时，OpenLogos 输出 `next_node.id=plan-slices`、`skill=slice-planner`、`dispatch.idempotent=true` 和 artifacts。slice-planner 恢复模式必须从同一 TestChangeSetReader 返回的 C/R 规划，并**以相同 `slices.json` 重跑 `openlogos slice plan --file <slices.json>`**：`[code]` 文本、顺序与 checkbox 的保留由该命令按 §2.3 的 `task_text` 逐字判据构造性完成，`SLICES_APPROVED` 与 checkpoint 不被触碰，实际重建的只有 manifest。完全缺失时从规范化 tasks 确定性恢复 slice ID；无法保持身份则阻塞。

**恢复的保留义务落在写入者身上，不落在 Agent 的纪律上**：Skill 与宿主不得以「恢复时记得把勾选补回来」作为保留手段（§2.2「禁止以纪律替代构造保证」），也不得在恢复步骤中要求人工编辑 `[code]` 段或删除 OpenLogos 拥有的产物（§2.3.1）。

恢复入口的可达性是本合同的一部分：**只要判定为可自动恢复（§8 表中「可自动恢复=是」且 `human_action_required=false`），恢复动作就必须真实可执行**（§2.3.1）。若因任何原因不可执行，OpenLogos 必须给出结构化诊断说明原因，而不是给出一条指向已删除命令面的指引充数——后者会让消费方按错误指引反复撞墙，或退而写出无人消费的死文件。

change set missing/invalid/unsupported/tampered 时，OpenLogos 必须保持人类可操作的 merge/spec-complete 阻塞前沿，返回对应结构化诊断，禁止伪装成 slice manifest 问题或派 `plan-slices`。RunLogos 只消费该 canonical 动作；宿主不得扫描 Delta、解析 Markdown 表格、调用 Git 或自行推导 C/R。

RunLogos 负责有界派发、重投和完成屏障；屏障必须再次调用 OpenLogos validator。成功后重新调用 canonical `next/verify`。宿主不得自行扫描缺失、解析 tasks 归属、写状态或把恢复次数计入 code repair budget。

## 10. 崩溃一致性与安全

- `tasks.md` 与 manifest 均先写同目录临时文件，fsync/关闭后以读取侧同一 validator 校验，全过才逐一原子 rename；失败不覆盖旧有效文件。校验判据不得是写入口自建的副本（§2.2）。
- **写盘失败**与**产出非法**两种情形走同一条处置路径（§2.2.1）：临时文件被删除、正式产物一律未被触碰，`tasks.md` 与 manifest 保持本次调用前的字节。事务外壳删除后不再有「写完再补偿回滚」的语义——两产物的一致性由「校验前置于 rename」构造保证。
- checkpoint 使用单行 append；截断/非法尾行不采信并返回诊断，不从半行恢复 PASS。
- checkbox 先勾但 checkpoint 未写：A 不变；checkpoint 已写但响应丢失：重试幂等并前移。
- 路径必须位于当前提案或声明的测试规格内，拒绝绝对路径、`..` 与符号链接逃逸。
- 文件不包含凭证、个人数据或测试输出正文，只存 ID、哈希与状态。

## 11. 兼容与版本演进

- v1 新增字段遵循只增不改；unknown field 保留，unknown enum 保守。
- unknown major 不覆盖、不降级解析。
- 单切片和已完成 legacy 提案维持旧 final 行为。
- 正在实现的 legacy 多切片提案必须走恢复动作，禁止以全量 uncovered 误失败。
- checkpoint 账本允许多版本行共存：`openlogos/slice-checkpoint@1` 与 `@2` 混合是升级期正常形态，按行 `schema` 分派比对（§6.2）；新写入一律 `@2`，历史行不改写。
- checkpoint 行的未知主版本保守不采信、不阻断（§8）；manifest 自身的未知主版本仍按上条阻断。

## 12. 验收要求

实现必须覆盖：schema 正反例、稳定 fingerprint、唯一归属/漏配/重复/未知 ID、selector、checkpoint 幂等、checkbox 前移、跨进程重启、eligible/pending 集合、final 全量硬门、missing/invalid/stale 恢复、unknown major 阻塞、RunLogos 消费边界及 OpenLogos reporter。

## 13. Canonical Test Change Set v1

### 13.1 位置、来源与严格字段

`SPEC_MERGED` 的 `test_change_set` 字段是唯一持久化测试变化事实，schema 精确为 `openlogos/test-change-set@1`。顶层必须恰含：

| 字段 | 类型 | 约束 |
|---|---|---|
| `schema` | string | 精确为 `openlogos/test-change-set@1` |
| `change` | string | 等于 guard slug 与 marker change |
| `module` | string | 等于 guard module 与 marker module |
| `source` | string | 必须逐字为 `semantic-before-after-diff` |
| `changed_test_ids` | string[] | C，去重 ASCII 升序 |
| `removed_test_ids` | string[] | R，去重 ASCII 升序 |
| `targets` | object[] | category=`test` 的 canonical target 身份，按 `target_path` ASCII 升序 |
| `sha256` | string | 下述 canonical payload 的 `sha256:` 小写十六进制 |

每个 `targets[]` 必须恰含 `target_path`、`before_sha256`、`after_sha256`。路径必须是项目根相对 POSIX canonical test target；哈希均为对应原始 UTF-8 文件字节 SHA-256，其中只有 CREATE 的 `before_sha256` 必须为 `null`。禁止时间戳、Git identity、Delta 路径或未声明字段。

`sha256` 的输入是移除顶层 `sha256` 后、按上述固定键顺序及 targets 固定键顺序序列化的无空白 UTF-8 JSON。数组顺序已经规范化；实现不得依赖对象运行时枚举顺序。

### 13.2 测试记录 authority 与语义差异

TestDefinitionDiff 必须使用共享 Markdown authority scanner，只读取普通 Markdown 表格中首列匹配 `UT-*`、`ST-*` 或 `SMOKE-*` 的数据行。scanner 必须正确处理 escaped pipe、inline code、CRLF/LF 与 Unicode；忽略 fence、HTML comment、标题、散文和示例。记录 identity 为规范化 ID，记录语义由正式 target 路径、规范化列身份与该行有序单元格 canonical tuple 组成；不得只比较 ID 集合或整文件哈希。

在全部 test targets 上建立 before/final 全局映射：

```text
id ∉ before ∧ id ∈ final                 => C
id ∈ before ∧ id ∈ final ∧ row changed   => C
id ∈ before ∧ id ∈ final ∧ row unchanged => B
id ∈ before ∧ id ∉ final                 => R
```

任一侧出现重复 ID、非法 UTF-8、无法确定表格边界或歧义记录时，merge-apply 必须在首个正式写入前失败。正式 target 路径是记录语义的一部分，跨 target 移动必须进入 C。

### 13.3 读取、历史与完整性边界

TestChangeSetReader 必须验证 marker 类型、schema/精确字段、change/module/source、排序/去重/集合相交、payload hash、targets 与 baseline plan identity，以及当前正式 target 字节的 after hash。任一失败均 fail-closed，所有消费者得到同一个 invalid 结果；不得从 Delta、tasks、test-results 或 Git 回退重建。

新 apply marker 缺 change set 属损坏；未知 schema 主版本属 unsupported。`type=no_delta_spec_complete` 且磁盘确无 mergeable Delta 的旧 marker 可可信派生空 C/R，但不得改写旧 marker；合法 final `VERIFY_PASS` 的历史已完成提案不得因升级回退。其它历史 marker，尤其含测试 Delta 的旧 marker，不得推导为空集合。删除 ID 只供诊断与审计，不要求切片归属。

### 13.4 跨消费者一致性

`status`、`next`、`change-lint`、slice manifest validator 与 `verify` 必须调用同一 TestChangeSetReader。对同一磁盘快照，它们输出的 C/R、有效性和诊断必须一致；只有合法 change set + 非法 slice manifest 才能进入 `plan-slices` 恢复。

## completed receipt 驱动的切片规划

### 激活门

`TEST_SLICE_MANIFEST` 只能在对应 merge transaction 为 `completed` 且 completed receipt 通过 schema、seal、target set、after hash 与 metadata closure 复核后创建或刷新。`SPEC_MERGED`、外部 manifest、Agent done 或 Delta checkbox 不得单独开启切片规划。

### 输入权威

slice-planner 的规格输入是 receipt 指向的正式 canonical targets；测试输入是这些正式目标中真实存在的 UT/ST ID。规划器必须：

1. 从 receipt 读取 transaction id、seal hash、target set hash 与 receipt hash；
2. 在同一正式快照中扫描测试规格并验证每个引用 ID 唯一存在；
3. 将上述四个事务指纹写入 manifest provenance；
4. 拒绝仅存在于未合并 Delta、历史 checkout 或自然语言计划中的测试 ID。

### 自闭环切片

每个 `[code]` 切片继续同时包含业务代码、对应 UT/ST 测试代码和 OpenLogos reporter。切片必须显式列出真实 ID、覆盖的正式规格 target，以及对事务行为的可观察断言；跨切片依赖必须有序，不能把事务核心、原子 writer 或恢复测试全部推迟到最后一片。

### 漂移与恢复

若 receipt hash、正式 target hash、tasks `[code]` 或真实测试 ID 集合发生漂移，既有 manifest 立即失效并返回稳定诊断。只有新的 completed receipt 或在同一 receipt 下重新生成完全一致的 manifest 才可恢复；不得通过编辑 fingerprint 绕过。

### no-delta 与历史兼容

no-delta 若后续确实需要代码，仍以其 completed receipt 为规划输入。旧 manifest 缺少 transaction provenance 时只能用于历史只读展示，不能驱动 0.14.0 的实现、verify 或 archive。本节覆盖本文档中把 `SPEC_MERGED` 单独视为切片激活门的旧规则。

## test change set 的提案级语义与 reopen 前滚（0.14.20）

### 语义升格

`SPEC_MERGED.test_change_set` 的 `changed_test_ids` / `removed_test_ids` 语义为**提案级累计事实**：本提案（含全部 reopen 重合并轮次）引入/修改/删除了哪些测试 ID。schema 精确保持 `openlogos/test-change-set@1`，顶层键、排序、去重、不相交与 targets/hash 校验规则全部不变。

### 前滚规则（生产者侧）

提案存在 `MERGE_REOPENS.jsonl` 留痕时，merge 事务的 seal/apply 共用构建点按重开时序从最早归档 receipt 前滚到当前事务快照 diff：

```text
changed = (prev_changed ∖ cur_removed) ∪ cur_changed
removed = (prev_removed ∖ cur_changed) ∪ cur_removed
```

targets 与 before/after hash 保持当前事务快照；sha256 按前滚后 payload 重算。祖先 receipt 身份失配或留痕/receipt 损坏时 fail-closed 拒绝；abort 祖先（无 receipt）与 null change set 祖先按不参与/空集处理。无留痕提案与 0.14.19 逐字节一致。

### 消费者义务（不变，显式重申）

- `owned_test_ids ⊆ changed_test_ids` 校验、slice-aware verify 豁免与 slice-planner 的 C/R 来源全部只读当前 marker；前滚结果对消费者透明。
- 消费者在任何情形下不得读取 `merge-transactions/` 归档补齐或裁决（audit-only 契约）；change set 不可信时按既有 `test-slice-change-set-*` violation 分层阻断，不回退推导。
- `removed` 后写胜出：被后续轮次删除的 ID 不在 changed；own 该 ID 触发 `test-slice-test-id-unknown`。

## initial-plan 事务创建时机（next 问即建）

### 创建时机合同

initial-plan 切片事务的创建时机为 **`openlogos next` 问即建**：模块前沿派生为 `plan-slices`（`proposal_step == ready-to-implement`、需要代码——`[code]` 标题在场且切片未填、提案未归档）时，`next` 必须 ensure 事务——无事务则 `createTestSliceTransaction(origin: initial-plan)` 创建并输出 canonical 投影；已有事务（任意 phase，含 `completed` / `failed` 终态）则只读投影输出，不重建、不归档、不推进 phase（终态归档让位仍只发生在新一轮 `createTestSliceTransaction` 内）。

动机：消费方（driver）契约要求派发 slice-planner **之前**由 `next` 输出的投影派生写域（投影缺失 fail-closed）；懒创建（首次 `submit-content` 用即建）下投影只有提交内容后才存在，构成鸡生蛋死锁。恢复路径已有同构先例（manifest-recovery 由 `next` ensure），本节把 initial-plan 正常路径对齐。

### 行为约束

1. **幂等**：同一状态重复 `next` 不重复创建，投影 `transaction_id` 稳定；除事务文件外 `next` 不产生任何其它写副作用。
2. **失败如实**：创建失败反映为「无投影」并携错误信息，不降级为仅建议节点。
3. **`submit-content` 用即建降为幂等兜底**：其「无事务才创建」判定保留——`next` 已建时条件不成立、直接续用同一事务；无 `next` 前置的手动路径仍按需创建（懒创建零回归）。**不新增 `slice transaction open` 子命令**。
4. **与 manifest-recovery 互斥**：`deriveSliceVerificationState()` 判定失效态时走既有 recovery ensure（`origin=manifest-recovery`、required 收窄），本合同的 initial-plan ensure 不介入。
5. 事务 schema、slot 契约、seal/apply 判定、manifest 语义与 §2 写入者归属零变化。

### 消费方口径

消费方在派发 slice-planner 前以 `next` 输出的 `slice_transaction` 投影为唯一写域来源（字段口径见 `spec/cli-json-output.md`）；投影缺失一律结构化 fail-closed，不得本地推导写域、不得自行创建事务。

## 写入前置条件：目标提案与模块（verify-scope-fields-and-slice-module）

本节约束 §2 的写入者 `openlogos slice plan`，补充 §3 中 `change`「等于活跃 guard slug」、`module`「等于活跃 guard module」两条约束在写入侧的落实方式。规则权威见功能规格 §2.110。

### 目标提案必须是活跃提案

写入者在读取输入、暂存 `tasks.md` 与 manifest **之前**确认目标提案：

- 不传 `--slug`：目标为 guard 的 `activeChange`；没有时拒绝（`SLICE_PLAN_NO_ACTIVE_CHANGE`）。
- 传 `--slug X`：要求 guard 的 `activeChange` 等于 `X`。不相等、没有 guard 或 guard 无法解析时拒绝（`SLICE_PLAN_NO_ACTIVE_CHANGE`）。

拒绝属于操作错误（exit 1）：两产物零改写，不留临时文件。写入者不得为非活跃提案生成 manifest，也不得从 `proposal.md` 等其他来源推断其模块。

### 模块解析一次，三处共用

**提案模块取值规则**（全文唯一，写入 §13 Canonical Test Change Set 的 `module` 时已在使用，实现为 `moduleFromGuard`，`cli/src/lib/merge-direct.ts`）：guard 指向该提案且 `module` 去掉首尾空白后非空时，取去掉首尾空白后的值；guard 指向该提案但没有 `module` 字段或其值为空白时，取 `core`。

目标确认后，写入者按该规则解析一次模块。

这一个值同时用于：

1. 读取 §13 的测试变更集时期望的 `module`；
2. §8 Validator 校验暂存产物时期望的 `module`；
3. 写出的 manifest 的 `module` 字段。

三处不得使用不同的值，也不得使用字面量。

### 读取侧使用同一取值规则

§3「`module` 等于活跃 guard module」与 §13「`module` 等于 guard module」中的「guard module」，对写入者与读取者都指按上述规则取值后的结果，不是 guard 文件中的原始字符串。读取者包括：

- verify 的切片状态派生：比对 manifest `module` 的期望值；
- verify 的范围计算读取本提案变更用例：比对测试变更集 `module` 的期望值；
- verify 的门禁读取「严格跳过」所依据的本提案变更用例：比对测试变更集 `module` 的期望值。

`openlogos verify` 一次运行中，凡是以活跃提案的模块作为期望值读取 manifest 或测试变更集的位置都适用，不以上面三处为限；它们必须经同一个取值函数得到该值。任何一处仍使用原始字符串，都会让同一个 guard 在一次运行中对同一份产物给出相反结论（manifest 通过而门禁判 `test_change_set_invalid`）。

三处此前直接使用 guard 的原始 `module` 字符串。guard 的 `module` 带首尾空白时，写入者写出去掉空白的值，读取者以原值严格比较会判 `test-slice-manifest-invalid`（`$.module`）。改用同一规则后两侧一致；guard 的 `module` 不带空白时读取侧的行为不变。

### 验收要求

- 提案登记在非 `core` 模块时，写出的 manifest `module` 等于该模块，读取侧不报 `test-slice-manifest-invalid`。
- `--slug` 指向非活跃提案时命令失败，目标提案的 `tasks.md` 与 manifest 逐字节不变。
- 提案登记在 `core`、或 guard 缺 `module` 字段时，产物与引入前相同（`generated_at` 除外）。
- guard 的 `module` 带首尾空白时，写出的 manifest `module` 为去掉空白后的值，读取侧接受该 manifest 与测试变更集，进入第一个切片的 checkpoint 且该 checkpoint 可以 PASS（门禁不出现 `test_change_set_invalid`）。
