## ADDED — 五、分支合入测试（branch-integrate）

> 场景：S44「把分支合入当前分支（branch-integrate）」｜决策：C02～C10｜来源变更：branch-integrate（Team openlogos #34 第 2 项）｜格式权威：`spec/branch-sync.md` §12、`spec/cli-json-output.md`「`openlogos branch integrate --format json`」
> 全部测试代码写入 OpenLogos reporter，测试名包含对应 ID，`scenario_id="S44"`。
>
> 夹具：除纯函数用例外，全部用例在 `mktemp -d` 一次性临时 git 仓库中构造，各分支如下：
> - `main`：先提交一个已初始化的 OpenLogos 项目，验收报告、测试结果账本与登记表均被 git 跟踪；
> - `release/1.0.0`：从 `main` 分出的版本分支，是执行命令时的目标分支；
> - `p/甲`、`p/乙`：从 `main` 分出的提案分支。
>
> 「归档」以提交 `logos/changes/archive/<YYYYMMDD-HHMM>-<slug>/` 下的 `proposal.md`、`tasks.md` 构造，归档正文在一次提交中入库。来源检查只读 git，用例不运行真实的 verify 与 archive。O / A / B 分别指共同起点、目标分支、来源分支三个提交。

### 单元测试（UT）

| ID | 描述 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|---------|----------|---------|
| UT-S44-29 | 来源分支参数与解析 | ① 不给 `<ref>`；② `<ref>` 为 `nosuch`；③ `<ref>` 为与 `release/1.0.0` 没有共同起点的孤儿分支；④ `--expect-proposal ""`；⑤ `--expect-proposal a/b`；⑥ 配置 `branch_sync.base_branch: p/乙`，`<ref>` 为 `p/甲` | `branch integrate … --format json` | ① 打印用法、退出码 1、stdout 无 JSON；② `BRANCH_BASE_UNRESOLVED`，message 指明来源分支；③ `BRANCH_NO_MERGE_BASE`；④⑤ 打印用法、退出码 1；⑥ `source.ref=p/甲`，不读配置；①～⑤ 零改动 |
| UT-S44-30 | 已归档提案目录与引入集合的计算 | 三个提交的树：A 含 `archive/20261201-0900-x/`；B 含 `archive/20261201-0900-x/`、`archive/20261202-1000-y/`、`archive/legacy-z/`，以及只含未跟踪文件的 `archive/20261203-1100-w/`；另一组（delta-r1 F1）：O 与 B 都含 `archive/20261101-0800-h/`，A 已删除它（清理过期归档），B 另新增 `archive/20261204-1200-b/`；第三组（delta-r2 F1）：A 停在 O，B 的历史中先提交 `archive/20261202-1000-h2/`（连同 h2 的业务文件），再删除该归档目录，最后提交 `archive/20261204-1300-乙/` | 调用引入集合计算函数（输入 A、B 两个提交，读取 `A..B` 的历史） | 第一组引入集合为 `["legacy-z", "y"]`，按升序；`x` 已在 A 中不计入；`w` 不计入；有时间前缀的目录取前缀后的提案名，没有前缀的取目录名；第二组引入集合只有 `["b"]`，`h` 的归档事件在共同起点之前、不计入；第三组引入集合为 `["h2", "乙"]`，B 末端已没有 h2 的归档目录也照样计入 |
| UT-S44-31 | 来源检查：未归档提案与没有引入已归档提案 | ① `p/甲` 提交了 `logos/changes/甲/proposal.md`（未归档），同时有已归档目录；② `p/乙` 只改了代码，没有新增归档目录 | `branch integrate p/甲` / `p/乙 --format json` | ① `BRANCH_SOURCE_NOT_INTEGRABLE`，`details.reason=active-proposal`、`proposals=["甲"]`；② `reason=no-archived-proposal`；两例退出码 1，未取锁（锁文件未创建），`MERGE_HEAD` 不存在，全部已跟踪文件、索引与分支指向的 SHA-256 与执行前一致 |
| UT-S44-32 | 名单核对（普通路径） | ① `p/乙` 历史中含 `p/甲` 的归档（乙曾同步过含甲的版本分支），目标不含甲，名单 `[乙]`；② 名单 `[乙, 乙-fix]`，来源与目标都没有 `乙-fix`；③ 名单同时缺少与多出；④ 目标已含 `乙` 的归档，来源只新引入 `乙-fix`，名单 `[乙, 乙-fix]`；⑤ 名单 `[乙, 乙]`；⑥ O 含历史提案 `h` 的归档，目标删除了该归档目录，来源保留它并新归档 `乙`，名单 `[乙]`（delta-r1 F1）；⑦ 目标历史中归档过 `乙` 后又清理了该目录，来源只新引入 `乙-fix`，名单 `[乙, 乙-fix]`；⑧ 目标停在共同起点；来源先合入已归档提案 `h2`（保留 h2 新增的业务文件 `src/h2.ts`），再删除 h2 的归档目录，最后归档 `乙`；名单 `[乙]`（delta-r2 F1）；⑨ 双亲合并对照（delta-r3 F1）：目标停在共同起点；侧支 `p/h3` 提交业务文件 `src/h3.ts` 与 h3 的归档，随后只删除该归档目录；`p/乙` 与 `p/h3` 分叉后以双亲合并（`git merge --no-ff p/h3`）接入 h3，合并提交中 `logos/changes/archive/` 与第一父提交相同，然后归档 `乙`；名单 `[乙]`；⑩ 归档首次写入合并提交（delta-r4 F1）：目标停在共同起点；`p/乙` 以 `git merge --no-ff --no-commit` 合入一条只有业务文件 `src/h4.ts` 的侧支，并在同一个合并提交中新增 h4 的归档目录（两个父提交中都没有该目录），随后普通提交归档 `乙`；名单 `[乙]` | `branch integrate p/乙 --expect-proposal … --format json` | ① `reason=unexpected-proposal`、`proposals=["甲"]`；② `reason=missing-expected-proposal`、`proposals=["乙-fix"]`；③ 报 `unexpected-proposal`（先判多出）；④ 通过名单核对，`expected_proposals=["乙","乙-fix"]`，`introduced_proposals=["乙-fix"]`；⑤ 名单去重为 `["乙"]`；⑥ 结果 `integrated`，`introduced_proposals=["乙"]`，合入后的目标树中仍没有 `h` 的归档目录；⑦ 通过名单核对（`乙` 计为目标已归档），结果 `integrated`；⑧ `reason=unexpected-proposal`、`proposals=["h2"]`，退出码 1，目标 HEAD 等于执行前、目标树中没有 `src/h2.ts`；⑨ `reason=unexpected-proposal`、`proposals=["h3"]`，退出码 1，目标 HEAD 等于执行前、目标树中没有 `src/h3.ts`（同一构造下不带 `--full-history` 的路径限定查询会漏掉 h3，本用例防止实现退化为该查询）；⑩ `reason=unexpected-proposal`、`proposals=["h4"]`，退出码 1，目标 HEAD 等于执行前、目标树中没有 `src/h4.ts`（同一构造下不带 `--diff-merges=combined` 会漏掉 h4）；①～③、⑧～⑩ 零改动 |
| UT-S44-33 | 归档点与 `unverified-tail` | ① 乙在 b0 归档，b1 改 `cli/src/x.ts`，b2 只改乙的归档 `proposal.md` 中一处文字；② 乙在 b0 归档后，同步了版本分支并解决冲突（合并提交 m1）；③ 乙在 b0 归档，修正提案在 r0 归档（r0 晚于 b0），r0 之后没有提交；④ 同 ③，r0 之后又改了一个文件 | `branch integrate p/乙 --expect-proposal … --format json` | ① `reason=unverified-tail`，`archive_point` 为 b0，`paths` 含 `cli/src/x.ts` 与乙的 `proposal.md`；② `unverified-tail`，`archive_point` 为 b0；③ 通过，归档点为 r0；④ `unverified-tail`，`archive_point` 为 r0；①②④ 零改动 |
| UT-S44-34 | 已是最新路径的名单核对 | 目标已合入 `p/乙` 的 b0；来源仍指向 b0。① 名单 `[乙, 乙-fix]`，目标没有 `乙-fix`；② 目标已含 `乙` 与 `乙-fix` 的归档；③ 不给名单 | `branch integrate p/乙 …--format json` | ① `missing-expected-proposal`、`proposals=["乙-fix"]`，退出码 1，零改动；② 结果 `up-to-date`、退出码 0；③ `up-to-date`；①～③ 未取锁、不产生提交、不清除标记 |
| UT-S44-35 | 处置清单的三方处置 | 非快进构造（目标另有一次提交）：① 两边都重写共用验收报告 R 与结果账本 T；② 只有来源新增 `team-acceptance-report.md`（多模块夹具）；③ 只有目标改了 R；④ 两边各自新增内容不同的 `team-acceptance-report.md`；⑤ 目标删除 R、来源修改 R；⑥ 两边把 R 改成相同内容 | `branch integrate p/甲 --format json` | ① R、T 与目标版本逐字节一致、无冲突标记，`kept` 含两者、`action=kept-target`；② 该报告存在且与来源版本一致，不在 `kept` 中；③ R 为目标版本，不在 `kept` 中；④ 取目标版本，`kept-target`；⑤ R 被删除，`action=deleted`；⑥ 不在 `kept` 中；`kept` 按 path 升序 |
| UT-S44-36 | 登记表合并方向与同号冲突 | ① O 的 `scenario_counter.next_id`=46，目标已合入甲（新增 S46，计数器 47），来源乙新增 S47、计数器 48；② 甲、乙都新增了 S46 而 `name` 不同 | `branch integrate p/乙 --format json` | ① `registry.status=merged`，以目标文档为底稿，S47 追加在 `scenarios` 末尾，计数器 `merged=48`；② `registry.status=conflict`，冲突 `{field: scenarios, key: S46, kind: both-added-different}`，登记表以 `registry-entry-conflict` 列入 `data.conflicts`，诊断含 `counter_both_advanced` |
| UT-S44-37 | 仍有冲突时保留现场 | 目标与来源改了同一份规格文档的同一处；目标上有未归档提案 `t`，带未跟踪的 `VERIFY_PASS` | `branch integrate p/甲 --format json`（不带 `--abort-on-conflict`） | 结果 `conflicts`、`aborted=false`、退出码 2；`data.conflicts` 含该文档（类别 `spec`、原因 `git-conflict`）；`MERGE_HEAD` 存在；`t` 的 `VERIFY_PASS` 已删除，`markers_cleared` 列出它 |
| UT-S44-38 | 按请求中止合并 | 同 UT-S44-37 的构造；另一夹具只有登记表同号冲突；第三个夹具以进程内注入点让 `git merge --abort` 失败 | `branch integrate p/甲 --abort-on-conflict --format json` | 前两例：结果 `conflicts`、`aborted=true`、退出码 2，`data.conflicts` 与不中止时相同；`MERGE_HEAD` 不存在，HEAD 等于 `target.head_before`，索引（`git ls-files -s`）与全部已跟踪文件的 SHA-256 等于执行前，`VERIFY_PASS` 的字节不变，`markers_cleared=[]`；第三例 `BRANCH_SYNC_FAILED`，`details.step=abort`、`restored=false`，message 含 `git merge --abort`，`VERIFY_PASS` 仍在；各例结束后模块锁已释放 |
| UT-S44-39 | 快进与合并方式 | ① 目标与 `main` 相同，来源 `p/甲` 从 `main` 分出；② 目标是来源的祖先；目标提交中有活跃提案 `甲` 的目录，带被 git 跟踪的 `VERIFY_PASS`；来源在其后归档了 `甲`，原活跃目录已移入 `archive/`（delta-r1 F2） | `branch integrate p/甲 --format json` | ① 结果 `integrated`、`fast_forward=true`，`commit` 等于 `source.commit` 与 HEAD，`kept=[]`，不产生合并提交；② 同样 `fast_forward=true`，`commit` 与 HEAD 都等于 `source.commit`，原 `logos/changes/甲/VERIFY_PASS` 路径已不存在，`git status --porcelain` 为空 |
| UT-S44-40 | 前置条件、锁、占用与中途失败沿用同步口径 | 分别构造：① 已跟踪文件有未提交改动；② 进行中的合并；③ `core` 有未终结的基线提交记录；④ 来源新增的路径在工作区被未跟踪文件占用；⑤ 以注入点让登记表写回前自检失败；⑥ 非快进且没有剩余冲突，目标上有未归档提案 `t` 带未跟踪的 `VERIFY_PASS`，以注入点让完成提交失败（delta-r1 F3） | `branch integrate p/甲 --format json` | ① `BRANCH_WORKTREE_DIRTY`；② `BRANCH_OPERATION_IN_PROGRESS`；③ `baseline_commit_in_progress`；④ `BRANCH_UNTRACKED_COLLISION`，`details.paths` 列出该路径；⑤⑥ `BRANCH_SYNC_FAILED`，`details.step` 为 `registry`、`commit`，`restored=true`；各例退出码 1，HEAD、索引与全部已跟踪文件的 SHA-256 等于执行前，`MERGE_HEAD` 不存在，模块锁已释放；①～⑤ 未入库文件字节不变；⑥ 的 `VERIFY_PASS` 已在提交前被清除、不随恢复回来（`restored` 只保证 git 状态），与 UT-S44-38 中止路径上标记逐字节保留形成对照 |
| UT-S44-41 | JSON 形态、退出码与文本输出 | 分别构造 `integrated`、`up-to-date`、`conflicts`（保留与中止各一）与一次来源检查拒绝；`locale` 为 `zh` 与 `en` 各一套 | `branch integrate … --format json` 与文本模式 | JSON：`command="branch integrate"`；字段集合与 `spec/cli-json-output.md` 一致。按提案决策 C08 的字段名断言（delta-r1 F4）：一次非快进成功中，`data.commit` 等于命令结束时的 HEAD，且不等于 `source.commit`；一次冲突中，从 `data.conflicts[]` 读到冲突路径、`category` 与 `reason`，`data.commit` 为 `null`；JSON 中不出现 `head_after`、`remaining_conflicts`。`result=conflicts` ⟺ `data.conflicts` 非空；`up-to-date` 时 `kept`、`introduced_proposals`、`markers_cleared`、`conflicts` 为 `[]`；拒绝时 stderr 为错误信封，`error.details.reason` 存在；文本模式中英文各输出结果、来源与目标、引入的提案、剩余冲突，`aborted` 时说明已回到合入前 |
| UT-S44-42 | 既有命令不变 | UT-S44-20、UT-S44-22、UT-S44-23 的夹具 | `branch sync --base main --format json`、`branch status --base main --format json`；`openlogos branch` 不带子命令 | 前两者的 JSON 字段与退出码与本提案之前一致（`command` 仍为 `branch sync` / `branch status`）；不带子命令时用法提示列出 `sync`、`status`、`integrate` |

### 场景测试（ST）

| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S44-06 | 版本组装全链路 | 合入 Step 1～12；EX-44.27 之外的正常路径 | 真实 CLI；`p/甲` 新增场景 S46 与一份新规格，重写验收报告与结果账本，计数器推进到 47，归档甲；`p/乙` 新增场景 S47、新增模块验收报告，重写验收报告与结果账本，计数器推进到 48，归档乙 | ① 在 `release/1.0.0` 执行 `branch integrate p/甲 --expect-proposal 甲 --abort-on-conflict --format json`；② 执行 `branch integrate p/乙 --expect-proposal 乙 --abort-on-conflict --format json`；③ 读取登记表、验收报告与模块报告；④ `git status --porcelain` | ① `integrated`、`fast_forward=true`、`introduced_proposals=["甲"]`；② `integrated`、`fast_forward=false`、`introduced_proposals=["乙"]`，`kept` 含验收报告与结果账本，计数器 `merged=48`；③ 登记表同时含 S46 与 S47，验收报告与结果账本为目标版本，乙的模块报告存在；④ 工作区干净 |
| ST-S44-07 | 冲突退回、返修与再次合入 | 合入 Step 10～12；EX-44.22、EX-44.23、EX-44.25 | 在 ST-S44-06 合入甲之后的版本分支上，`p/乙` 与甲改了同一份规格的同一处 | ① `branch integrate p/乙 --expect-proposal 乙 --abort-on-conflict --format json`；② 在 `p/乙` 上执行 `branch sync --base release/1.0.0`，解决冲突并提交（不建修正提案）；③ 以名单 `[乙, 乙-fix]` 再次合入；④ 在 `p/乙` 上提交修正提案 `乙-fix` 的归档；⑤ 保留目标，以相同名单再次合入；⑥ 第三次以相同名单合入 | ① `conflicts`、`aborted=true`，`data.conflicts` 只有该规格，版本分支 HEAD 未变；③ `BRANCH_SOURCE_NOT_INTEGRABLE`，先判名单外核对通过后报 `missing-expected-proposal`（`乙-fix` 缺失），零改动；⑤ `integrated`，`introduced_proposals=["乙","乙-fix"]`，目标中可见两者的归档；⑥ `up-to-date` |
| ST-S44-08 | 移出提案后夹带拒绝与归档后改动拒绝 | 来源检查；EX-44.19、EX-44.21、EX-44.23 | `p/乙` 曾同步过含甲的版本分支；甲随后被移出版本；从 `main` 重新拉出 `release/1.0.0`；另备分支 `p/丙`：归档后改了代码，再改了归档文档中的一处文字；分支 `p/丁`：含未归档提案目录 | ① `branch integrate p/乙 --expect-proposal 乙 --format json`；② `branch integrate p/丙 --expect-proposal 丙 --format json`；③ `branch integrate p/丁 --format json` | ① `unexpected-proposal`，列出甲；② `unverified-tail`，`archive_point` 为丙的归档提交；③ `active-proposal`；三次退出码 1，每次之后版本分支 HEAD、索引与已跟踪文件的 SHA-256 等于执行前 |
| ST-S44-09 | 目标已含原提案时，返修到达前后的同一请求（delta-r1 F5） | 来源检查 ③；已是最新路径；EX-44.22 | 真实 CLI，同一仓库：`release/1.0.0` 已合入 `p/乙` 的归档提交 b0（目标含 `乙` 的归档）；`p/乙` 在 b0 之后提交修正提案 `乙-fix` 的归档 r0，r0 之后没有提交；另建引用 `src` 先指向 b0 | 三次都执行同一条 `branch integrate src --expect-proposal 乙 --expect-proposal 乙-fix --format json`，中间只更新 `src`：① `src` 指向 b0 时执行；② 把 `src` 更新到 r0 后执行；③ 不做任何改动再执行 | ① `BRANCH_SOURCE_NOT_INTEGRABLE`，`reason=missing-expected-proposal`、`proposals=["乙-fix"]`，退出码 1，目标的 HEAD、索引与已跟踪文件的 SHA-256 不变；② `integrated`，`introduced_proposals=["乙-fix"]`，`data.commit` 等于 HEAD，目标树中可见 `乙` 与 `乙-fix` 两份归档；③ `up-to-date`，退出码 0，HEAD 与 ② 之后相同 |

### 测试数据与断言要求

- 沿用本文档「三、测试数据与断言要求」中的零改动取证、逐字节比对、进程内注入点与结构化断言的规定。
- 「回到合入前」以 HEAD、`git ls-files -s` 与全部已跟踪文件的 SHA-256 比对取证；未被跟踪的标记以字节比对取证，不能用 git 对象代替。
- 来源检查的用例同时断言「未取锁」：模块锁文件在执行后不存在，且未创建 `MERGE_HEAD`。
- 归档提交由测试在固定的提交顺序中构造，断言中的 `archive_point` 与构造时记录的提交号逐字相等。

### 覆盖度校验

- S44-AC-18（逐个合入已归档提案分支）：UT-S44-36、UT-S44-39、ST-S44-06。
- S44-AC-19（生成文件三方处置）：UT-S44-35、ST-S44-06。
- S44-AC-20（来源分支不可合入时拒绝）：UT-S44-30、UT-S44-31、ST-S44-08。
- S44-AC-21（名单不符时拒绝；已是最新与返修到达）：UT-S44-30、UT-S44-32、UT-S44-34、ST-S44-07、ST-S44-08、ST-S44-09（目标已含原提案、同一请求连续三次）。
- S44-AC-22（归档之后的未验收改动被拒绝）：UT-S44-33、ST-S44-07、ST-S44-08。
- S44-AC-23（冲突时保留现场或中止）：UT-S44-37、UT-S44-38、ST-S44-07。
- S44-AC-24（机器可读结果）：UT-S44-41。
- S44-AC-25（既有命令不变；沿用拒绝口径）：UT-S44-29、UT-S44-40、UT-S44-42。
- S44-AC-26（返修流程与合回主分支的约定）：规范条文，由 ST-S44-07 覆盖返修流程中 CLI 可观察的部分；合回主分支由调用方用 git 执行，无 CLI 用例。
- S44-AC-27（进入本机全局安装态）：安装态 smoke SMOKE-core-466～467。
