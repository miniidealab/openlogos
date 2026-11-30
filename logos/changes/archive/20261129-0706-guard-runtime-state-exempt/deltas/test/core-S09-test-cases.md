## ADDED — S09 guard 事后检查排除 OpenLogos 运行时目录测试（guard-runtime-state-exempt）

> 覆盖场景 `core-S09-change-management.md`「S09 guard 事后检查排除 OpenLogos 运行时目录」Step 1～9、EX-9.46～EX-9.56，功能规格 §2.115，`spec/pretooluse-guard.md`「OpenLogos 运行时状态的事后筛选（guard-runtime-state-exempt）」与修改后的「已知覆盖限制」；需求 AC-GUARD-RT-01～07。
>
> **夹具 RT**：一次性 launched、无活跃提案的 git 项目（单模块 core），含已跟踪源码文件 `src/a.ts`；`logos/.runtime/` 未被忽略（不写 `/logos/*` 之类的整体忽略）。用例以 hook 输入 JSON 调用本仓 `plugin/bin/guard-check`（事前）与 `plugin/bin/guard-post-check.cjs`（snapshot / PostToolUse / Stop / SessionStart），「watcher 写入」以用例在两次调用之间直接改写 `logos/.runtime/archive-watch/v1/instances/<id>.json` 模拟，与平台无关。
>
> **旧状态夹具**：需要「升级前的状态」的用例，按现行状态文件格式直接写入 `logos/.openlogos-runtime/` 下的 `pending-reports.jsonl`、`pending-spill/<pid>-<时间戳>.json`、`reported.jsonl` 与未关闭的 `guard-records/<id>.json`（基线含运行时状态路径），模拟旧引擎留下的内容。
>
> **建立执行记录**：命中只读快照豁免名单的命令（如 `ls`）可跳过快照，此时「没有报告」不能证明筛选生效。凡需要事后比对的用例都使用名单之外的命令（如 `node --version`、`node build.js`），并先断言已建立本次执行记录。
>
> 断言读引擎输出（hook JSON / stderr 文本）与状态文件；「没有 restore 建议」指输出中不出现该路径的 `restore` 命令。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| UT-S09-518 | 只读命令期间运行时状态的新建、修改、删除都不报告 | 夹具 RT；`instances/` 下预置 `old.json` 与 `gone.json` | 以 PreToolUse 输入（Bash `node --version`，不在只读快照豁免名单内）调用 guard，**先断言**已建立本次执行记录 → 新建 `instances/new.json`、修改 `old.json`、删除 `gone.json` → PostToolUse | 没有报告、没有 blocking error、没有 `restore` 建议；`pending-reports.jsonl` 与 `reported.jsonl` 中没有 `logos/.runtime/` 下的路径 |
| UT-S09-519 | 同期受保护文件照常报告 | 夹具 RT | snapshot（命令 `node build.js`）→ 改写 `instances/a.json` 与 `src/a.ts` → PostToolUse | 只报告 `src/a.ts` 并给出它的 `restore` 建议；输出与待报告项中不出现 `logos/.runtime/` 下的路径 |
| UT-S09-520 | 运行时目录下的保护范围来源照常报告 | 夹具 RT；`git config core.excludesFile logos/.runtime/excludes`，该文件存在；另一臂在 `logos/.runtime/` 下放一个 `.gitignore`；第三臂 `git config core.hooksPath logos/.runtime/hooks`，其下有 `pre-commit` | snapshot → 改写 `instances/a.json` 与 `logos/.runtime/excludes`（另一臂改写 `logos/.runtime/.gitignore`，第三臂改写 `logos/.runtime/hooks/pre-commit`）→ PostToolUse | 三臂都只报告保护范围来源或钩子文件并给出 `restore` 建议；`instances/a.json` 不报告 |
| UT-S09-521 | 升级前已在队列中的运行时状态项不再送达 | 夹具 RT；旧状态夹具：`pending-reports.jsonl` 含一条 `logos/.runtime/archive-watch/v1/instances/x.json` 项与一条 `src/a.ts` 项 | 依次以 SessionStart、Stop 输入调用引擎（各一臂） | 两臂都只送达 `src/a.ts` 项及其 `restore` 建议；运行时状态项不送达、从 `pending-reports.jsonl` 中移除；没有新增报告 |
| UT-S09-522 | 升级前的溢出项同样筛去 | 夹具 RT；旧状态夹具：`pending-spill/` 下一份溢出文件含一条运行时状态项与一条 `src/a.ts` 项 | ① snapshot（经 housekeep 合并溢出项）→ 送达之前读回 `pending-reports.jsonl` → PostToolUse 送达；② 另配 `core.hooksPath logos/.runtime/hooks`，溢出文件含运行时状态项、钩子项与 `src/a.ts` 项：在 git 不可用（PATH 中没有 git）时调用 restore 入口（取锁 housekeep），读回溢出目录与队列，随后在 git 可用时以 Stop 输入调用 | ① 合并结束、送达之前队列只含 `src/a.ts` 项；只送达 `src/a.ts` 项；运行时状态项不进入 `pending-reports.jsonl`、不送达；② git 不可用时溢出文件原样保留、队列为空；git 恢复后钩子项与 `src/a.ts` 项照常送达，运行时状态项不送达，溢出目录清空 |
| UT-S09-523 | 未关闭的旧执行记录不报告运行时状态，送达时机不变 | 夹具 RT；旧状态夹具：一条未关闭执行记录，基线含 `instances/a.json` 与 `src/a.ts` 的条目 | 改写两者 → ① 以 PreToolUse 补查调用引擎，再以 Stop 输入调用；② 另一份同样的夹具直接以 Stop 输入补查 | ① PreToolUse：退出码 0、没有阻断反馈，`pending-reports.jsonl` 新增的路径恰为 `src/a.ts`；随后 Stop：退出码 2，只送达 `src/a.ts` 及其 `restore` 建议；② Stop：退出码 2，只送达 `src/a.ts`；两臂都不出现 `instances/a.json` |
| UT-S09-524 | 补查不报告运行时状态 | 夹具 RT；一条由当前引擎建立的未关闭执行记录 | 改写 `instances/a.json` → 以 PreToolUse 补查调用引擎 | 不产生待报告项；当前工具调用的放行结论不受影响 |
| UT-S09-525 | 事前判定与目录归属结论不变 | 混合生命周期项目：模块 `tools`（initial，`paths: ["logos/.runtime"]`）与 `core`（launched，`paths: ["logos/.runtime/keep.txt"]`），`logos/.runtime/keep.txt` 已跟踪 | 先以模块归属判定断言 `logos/.runtime` 归属 initial、`logos/.runtime/keep.txt` 归属 launched；① 对目录做可确定目标的 Bash 事前判定（`rm -rf logos/.runtime`）；② 对 `logos/.runtime/keep.txt` 做 Write 事前判定；③ 同样两项输入在引入前实现上的结论 | ① 阻断（目录含归属 launched 的受保护后代），② 阻断（launched、无活跃提案的已跟踪文件）；①② 与 ③ 逐项相同；候选采集仍含 `logos/.runtime/keep.txt` |
| UT-S09-526 | `logos/.openlogos-runtime/` 的处理不变 | 夹具 RT | snapshot → 改写 `logos/.openlogos-runtime/` 下一个非状态文件与 `instances/a.json` → PostToolUse；另以 Write 工具写 `logos/.openlogos-runtime/x` 的事前判定 | 事后都不报告；Write 事前判定照旧阻断（不可豁免的 guard 自有状态） |
| UT-S09-527 | Cursor `afterShellExecution` 同样生效 | 夹具 RT 的 Cursor 变体；经 `plugin-cursor/hooks/runtime.cjs` | `beforeShellExecution`（命令 `node --version`，不在只读快照豁免名单内），**先断言**已建立本次执行记录 → 在同一窗口改写 `instances/a.json` 与 `src/a.ts` → `afterShellExecution` | 只报告 `src/a.ts`；报告中不出现 `instances/a.json`；`afterFileEdit` 对 `src/a.ts` 的报告行为与引入前相同 |
| UT-S09-528 | 已有去重表中的旧 watcher 条目被清除，普通条目照旧去重 | 夹具 RT；旧状态夹具（两臂）：① `reported.jsonl` 含一条 `instances/a.json` 条目与一条 `src/a.ts` 条目，另有一条未关闭执行记录，其基线中 `src/a.ts` 为旧内容、当前内容恰与已存去重键对应的执行后状态相同；② 只有 `reported.jsonl`（同样两条条目），没有未关闭执行记录、待报告项与溢出项 | ① 改写 `instances/a.json` → 以 PostToolUse 输入调用引擎，读回 `reported.jsonl`；② 以 PreToolUse 输入（Bash `ls`，免快照）调用 guard，期间改写 `instances/a.json`，以 PostToolUse 输入调用引擎，**在调用 Stop 之前**读回 `reported.jsonl`；随后以 Stop 输入调用；③ 有未关闭普通记录时以 PreToolUse 输入（快照补查）调用、④ 调用 boundary-start，各自之后立即读回 `reported.jsonl`；⑤ 只有 `reported.jsonl`，存活进程持状态锁 1.5 秒、常规等锁时限设为 300 毫秒，Bash `ls` 的 PostToolUse 返回后（Stop 之前）读回；⑥ 同⑤但存活进程持锁超过最终截止时间（测试接缝设为 600 毫秒），PostToolUse 返回后读回 `reported.jsonl` 与锁文件，再移除锁文件以 Stop 输入调用；⑦ 配 `core.hooksPath logos/.runtime/hooks`，`reported.jsonl` 含 watcher、钩子 `logos/.runtime/hooks/pre-commit` 与 `src/a.ts` 三条旧条目，另有一条未关闭执行记录：(a) 在 git 不可用（PATH 中没有 git）时调用 restore 入口，(b) 持状态锁、以缺少 git 上下文调用持锁保存，恢复 git 之前读回 `reported.jsonl`；随后在 git 可用时以 Stop 输入调用（持锁保存），再读回 | ① `src/a.ts` 产生与已存去重键相同的候选变化而不被重复报告；`instances/a.json` 不报告；读回的 `reported.jsonl` 不再有 `logos/.runtime/` 下的条目，`src/a.ts` 条目原样保留；② PostToolUse 退出码 0、没有报告，且此时（Stop 之前）读回的 `reported.jsonl` 已不再有 `logos/.runtime/` 下的条目、`src/a.ts` 条目原样保留；随后 Stop 退出码 0、没有报告；③④ 读回的 `reported.jsonl` 不再有 `logos/.runtime/` 下的条目、`src/a.ts` 条目原样保留；⑤ PostToolUse 退出码 0、耗时跨过 300 毫秒，返回时运行时状态条目已清除、`src/a.ts` 条目保留；⑥ PostToolUse 退出码 0、耗时不短于 600 毫秒、stderr 说明延期，此时 `reported.jsonl` 与锁文件逐字节不变；移除锁后 Stop 退出码 0、没有报告，运行时状态条目已清除、`src/a.ts` 条目保留；⑦ (a) restore 拒绝恢复、`reported.jsonl` 逐字节不变；(b) 三条条目内容原样保留；git 恢复后 Stop 退出码 0，只清除 watcher 条目，钩子与 `src/a.ts` 的去重键原样保留；各臂文件格式与引入前相同 |

### 场景测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| ST-S09-221 | 端到端：只读命令期间模拟 watcher 写入，不再被误报 | 一次性 launched 项目，经本仓构建的 CLI `openlogos sync` 部署托管的引擎副本；`logos/.runtime/archive-watch/v1/instances/` 下有一个实例文件 | 以项目内的 `.claude/openlogos/bin/guard-check` 与 `guard-post-check.cjs` 依次处理：PreToolUse（Bash `node --version`）→ 改写实例文件 → PostToolUse → Stop | 全程没有 blocking error、没有报告、没有 `restore` 建议；退出码均为 0 |
| ST-S09-222 | 端到端：同一窗口中 watcher 静默、真正的越界写入照常报告 | 同 ST-S09-221，另把 `core.excludesFile` 配置为 `logos/.runtime/excludes` | PreToolUse（Bash `node build.js`）→ 改写实例文件、已跟踪的 `src/a.ts` 与 `logos/.runtime/excludes` → PostToolUse → 按报告中的 `restore` 命令恢复 `src/a.ts` | 报告恰含 `src/a.ts` 与 `logos/.runtime/excludes` 两项及各自的 `restore` 命令，不含实例文件；执行 `restore` 后 `src/a.ts` 回到执行前字节，实例文件内容不变 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|------|---------|
| Step 1～3（建立执行记录、快照筛选） | UT-S09-518、UT-S09-525、ST-S09-221 |
| Step 4～7（比对与入队） | UT-S09-518、UT-S09-519、UT-S09-523 |
| Step 8～9（送达） | UT-S09-521、UT-S09-522、ST-S09-222 |
| EX-9.46 | UT-S09-518、ST-S09-221 |
| EX-9.47 | UT-S09-519、ST-S09-222 |
| EX-9.48 | UT-S09-525（文件工具与可确定目标的事前判定照旧） |
| EX-9.49 | UT-S09-520、ST-S09-222 |
| EX-9.50 | UT-S09-518（删除臂）；符号链接指向项目内其他路径时按该路径判定沿用既有符号链接用例 |
| EX-9.51 | UT-S09-524 |
| EX-9.52 | UT-S09-521、UT-S09-522、UT-S09-528 |
| EX-9.53 | UT-S09-523 |
| EX-9.54 | UT-S09-525 |
| EX-9.55 | UT-S09-527 |
| EX-9.56 | 旧托管副本的行为不由本提案改变，不新增用例；sync 后的行为由 ST-S09-221 覆盖 |
| AC-GUARD-RT-01～07 | 01：UT-S09-518、UT-S09-528、ST-S09-221；02：UT-S09-519、ST-S09-222；03：UT-S09-520、ST-S09-222；04：UT-S09-521、UT-S09-522、UT-S09-528；05：UT-S09-523；06：UT-S09-525、UT-S09-526；07：UT-S09-527 |

AC-GUARD-RT-08（进入本机全局安装态）由安装态 smoke 覆盖：`core-smoke-test-cases.md`（SMOKE-core-400～403）。

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记；不限平台（以直接改写文件模拟 Windows 上的 watcher）。
- **验收环境**：不新增环境要求；只需要 node、git 与本仓的 guard 脚本、已构建的 CLI。
- **不模拟被测对象**：引擎与 guard 入口都执行真实脚本；旧状态夹具只用来复现升级前留下的状态文件，不替代引擎。
- **判定依据**：读引擎输出与状态文件原文，不从提示文字推断结论。
- 一次性目录在用例结束时删除；用例不读写本仓的 guard 状态与配置。
- 每条用例经 OpenLogos reporter 写入 `logos/resources/verify/test-results.jsonl`。
