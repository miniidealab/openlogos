## ADDED — S09 合并后的规格提交清单与决策计数器测试（bundle-assets-and-decision-sync）

> 覆盖场景 `core-S09-change-lifecycle.md`「S09 合并后的规格提交清单与决策计数器对齐（bundle-assets-and-decision-sync）」Step 1～8、EX-9.88～EX-9.94；功能规格 §2.127.2、§2.127.3；`spec/cli-json-output.md`「openlogos merge 规格提交清单」；`spec/change-management.md`「合并后的规格提交：按规格提交清单入库」；Team openlogos #32；提案决策 C02、C05、C06。测试代码写入 OpenLogos reporter，`scenario_id="S09"`。
>
> **夹具 MC**：`mktemp -d` 一次性 launched 项目（单模块 core），是 git 仓库；`.gitignore` 含 `/logos/resources/*`（与本仓相同），已有规格以 `git add -f` 入库后初始提交；`logos/logos-project.yaml` 含 `decision_counter.next_id` 与资源索引。CLI 用例执行本仓构建后的 `cli/dist/index.js`。「暂存区核对」指以 `git diff --cached --name-only` 读取暂存的路径。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-585 | 首次合并的规格提交清单（含被忽略的新文件） | Step 1～6、EX-9.89 | 夹具 MC；提案 delta 新建一份场景文档（CREATE，被 `.gitignore` 排除）并修改一份已跟踪的测试用例文档 | `openlogos merge <slug> --format json`；按 `commit_paths` 执行 `git add -f`；暂存区核对 | `result="merged"`；`targets` 与本版之前相同；`commit_paths` 含新场景文档、测试用例文档与资源索引变化的 `logos/logos-project.yaml`，升序去重；文本输出含一行 `git add -f -- …`；暂存区含新场景文档；`SPEC_MERGED` 顶层 `commit_paths` 与输出一致 |
| UT-S09-586 | 增量修正的撤回写回、漂移目标与混合修正计入清单 | Step 3、EX-9.88、EX-9.93 | 夹具 MC。臂 ①：首次合并修改已跟踪文档 A 并提交；再修改 delta，使其不再涉及 A；另一目标 B 存在可采用的漂移。臂 ②：已合并提案的目标 A 存在不可采用的漂移，同时修改 delta 新增一份被忽略的规格 C | 臂 ①：再次 `openlogos merge <slug> --format json`；臂 ②：`openlogos merge <slug> --restore-drift --format json`，不暂存，再执行一次 `openlogos merge <slug> --format json`，按清单 `git add -f` 后做暂存区核对 | 臂 ①：`result="amended"`；A 在 `amend.targets_restored` 与 `commit_paths` 中；B 在 `drift.adopted` 与 `commit_paths` 中；该次 `amendments` 记录含同一份 `commit_paths` 与 `commit_digests`；按清单暂存后 A 的撤回进入暂存区。臂 ②：`result="drift-restored"`、`amend` 为 null，首次输出的 `commit_paths` 同时含 A 与 C；重试的 `commit_paths` 同样含 C；暂存区含 C |
| UT-S09-587 | 原型产物计入清单 | Step 3 | 夹具 MC；GUI 提案（`ui_impact: true`），delta 含页面原型 | `openlogos merge <slug> --format json` | `commit_paths` 含本次已落盘的原型产物路径；原型落盘被跳过时不计入 |
| UT-S09-588 | 决策计数器对齐 | Step 2、§2.127.3 | 夹具 MC，分四臂：① `next_id=5`，已落盘 D01～D04，delta 新增 `core-D05-x.md`；② `next_id=3`，已落盘 D01～D06，无决策 delta；③ `next_id=7`，已落盘 D01～D06，无决策 delta；④ `next_id=9`，已落盘 D01～D06，delta 新增 `core-D07-x.md` | 各臂 `openlogos merge <slug> --format json`，读取 `logos/logos-project.yaml` | ① `next_id=6`，`commit_paths` 含 `logos/logos-project.yaml`；② `next_id=7`；③ `next_id` 仍为 7，YAML 不因计数器变化；④ `next_id` 仍为 9（只升不降）。各臂计数器与资源索引在同一次写入中落盘（同一批次、同一份字节） |
| UT-S09-589 | 批次失败时标记、决策文件、索引与计数器一致 | EX-9.90 | 夹具 MC，臂 ① 的输入；注入使合并原子批次在落盘中途失败（沿用既有 `MERGE_APPLY_FAILED` 档 A 夹具的注入方式） | `openlogos merge <slug>`；随后移除注入并重试 | 失败时 `SPEC_MERGED` 不存在，`logos/resources/decisions/core-D05-x.md` 不存在，`logos/logos-project.yaml`（资源索引与 `next_id`）与合并前字节相同；重试成功后四者同时成立（`next_id=6`） |
| UT-S09-590 | 中断后重试取回清单与编辑提示 | Step 8、EX-9.91、EX-9.92 | 夹具 MC；合并成功但不暂存；分五臂：① 不改任何文件；② 编辑清单中的新场景文档；③ 编辑 `logos/logos-project.yaml`（项目索引）；④ 增量修正撤回文档 A 后，编辑 A；⑤ 改用本版之前写出的 `SPEC_MERGED`（无 `commit_paths`） | 再次 `openlogos merge <slug> --format json` | 五臂 `result="already-merged"`、`targets=[]`；① `commit_paths` 等于持久化的清单，`commit_paths_edited=[]`，按清单 `git add -f` 后新场景文档进入暂存区；② ③ ④ `commit_paths` 不变，`commit_paths_edited` 分别**精确**等于 `[新场景文档]`、`[logos/logos-project.yaml]`、`[A]`，文本输出提示核对合并版本；⑤ `commit_paths=[]`、`commit_paths_edited=[]`，其余输出与本版之前相同 |
| UT-S09-591 | 生成的指令文件第 5 步写明按清单入库 | §2.127.2「入库约定」 | 在一次性 `zh` 与 `en` 项目分别执行 `openlogos init` | 读取生成的 CLAUDE.md / AGENTS.md 变更流程第 5 步 | `zh` 含「按 `openlogos merge` 给出的规格提交清单强制入库」字样；`en` 含对应英文措辞；其余步骤与本版之前相同 |

### 场景测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| ST-S09-228 | 端到端：被忽略的新决策记录与场景文档随规格提交入库，无关改动不夹带 | Step 1～8、EX-9.94 | 夹具 MC，`next_id=3`，已落盘 D01、D02（已入库）；提案 delta 新增 `core-D03-x.md` 与一份新场景文档；工作区另有一项无关的已跟踪源文件修改与一份已跟踪文档的删除（均未暂存） | ① `openlogos merge <slug>`，不暂存，模拟中断；② 再执行 `openlogos merge <slug> --format json`，只按 `commit_paths` 执行 `git add -f -- <清单>` 并提交；③ `git show --name-only HEAD`、`git ls-files logos/resources`、`git status --porcelain` | ① 成功；② `already-merged`，`commit_paths` 含两份新文件与 `logos/logos-project.yaml`；提交成功；③ 提交的路径集合**等于** `commit_paths`；列表含 `core-D03-x.md` 与新场景文档；`next_id=4` 已提交；无关的修改与删除仍是未暂存的工作区改动 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| EX-9.88 | UT-S09-586 |
| EX-9.89 | UT-S09-585、ST-S09-228 |
| EX-9.90 | UT-S09-589 |
| EX-9.91 | UT-S09-590、ST-S09-228 |
| EX-9.92 | UT-S09-590 |
| EX-9.93 | UT-S09-586 |
| EX-9.94 | ST-S09-228 |
| §2.127.3 计数器 | UT-S09-588、UT-S09-589 |
| 指令文件第 5 步 | UT-S09-591 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台；写 OpenLogos reporter，测试名含对应 ID，`scenario_id="S09"`。
- 本节的 EX-9.88～EX-9.94 指 `core-S09-change-lifecycle.md`（S09 EX 编号跨两份场景文档唯一）。
