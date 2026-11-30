## ADDED — 2.115 guard 事后检查排除 OpenLogos 运行时目录（guard-runtime-state-exempt）

> 来源变更：guard-runtime-state-exempt（Team 需求池 openlogos #10，转自 RunLogos 需求 #21；决策 C01）。本节补充 §2.87「guard 以版本控制内容为保护对象」的事后检查：OpenLogos 自己的运行时目录 `logos/.runtime/` 下的普通文件不再被报告为越界写入。受保护判定（§2.87.2）、事前判定（§2.87.3、§2.87.4）与按模块生命周期的目录归属判定（§2.97）都不变。

### 2.115.1 问题

archive-watch 在 Windows 上把协议文件写在 `logos/.runtime/archive-watch/v1/`（`cli/src/lib/archive-watch.ts`；`spec/workflow.md` 中 archive-watch 一节）。这个目录不在托管 `.gitignore` 区块里，一般项目也不会忽略它，于是其中的文件在受保护判定中落到第 10 步「未被忽略的新文件」而受保护。

事后检查把命令执行期间受保护内容的变化都归到这一次命令头上。后台 watcher 恰好在只读命令执行期间写入时，用户得到越界报告与 `restore` 建议；照做会把 watcher 的协议文件改回旧内容，破坏 archive 的跨进程握手。`logos/.openlogos-runtime/` 没有这个问题：它被托管区块固定忽略，事后检查也不采集它。

### 2.115.2 筛选对象

**OpenLogos 运行时状态**：项目根相对路径等于 `logos/.runtime`，或以 `logos/.runtime/` 开头。判定方式与 `logos/.openlogos-runtime` 的既有排除相同，只按字面路径，不按「以 `.runtime` 结尾」等模式扩展。

**例外（优先于筛选）**：同时属于下列任一类的路径不被筛去，按 §2.87 原规则采集与报告：

- 保护范围来源：任意层级名为 `.gitignore` 的文件、git 目录下的 `info/exclude`、`git config core.excludesFile` 指向且位于项目根之内的文件（受保护判定第 3 步的同一识别，不含 `logos/logos.config.json`，它不在该目录下）；
- git 元数据（受保护判定第 4 步的同一识别）。

例：项目把 `core.excludesFile` 配置为 `logos/.runtime/excludes`。同一次命令期间 watcher 改写 `logos/.runtime/archive-watch/v1/instances/a.json`、命令本身改写 `logos/.runtime/excludes`：前者不报告，后者照常报告并给出 `restore` 建议。

### 2.115.3 作用的环节

筛选作用于事后检查**消费**候选与比对结果的各处，不作用于候选的采集：

| 环节 | 处理 |
|---|---|
| 新建执行记录时的快照（扫描当前受保护状态） | 从扫描得到的受保护状态中筛去运行时状态；不为它们写入内容级快照条目 |
| 执行记录比对（PostToolUse、补查、Stop、shell 结束） | 比对取「执行前基线与当前状态」的路径并集时筛去运行时状态。升级前建立、仍未关闭的执行记录，其基线可能含这些路径，同样筛去 |
| 待报告项入队 | 筛去运行时状态，不写入待报告项与去重表；保存去重表时清除其中已有的运行时状态条目 |
| 待报告项送达（SessionStart 渲染已有队列、Stop、shell 结束时的送达） | 送达前筛去；升级前已在队列中的运行时状态项不再送达，也不给 `restore` 建议；同批的其他项照常送达 |
| 溢出项（拿不到状态锁时写入 `pending-spill/` 的项）的合并与送达 | 合并与送达时同样筛去 |

- 被筛去的项从队列中移除时不产生新的报告。
- **去重表**（`reported.jsonl`）：持锁读取并保存去重表时，一并清除运行时状态的条目（升级前旧引擎可能写下的）；保护范围来源与 git 元数据的条目不受影响，其余条目原样保留并照旧参与去重。文件格式不变（delta-r1 F2）。
- **快速返回之前的清理**（delta-r2 F2）：事后检查（PostToolUse、shell 结束）与 Stop 在「没有未关闭执行记录、没有待报告项与溢出项」时会在取状态锁之前直接返回。在这条快速返回之前，先以文本包含 `logos/.runtime` 预检 `reported.jsonl`：命中时取状态锁、解析并清除运行时状态条目后再返回（只清理，不比对、不报告、不改变退出码）；未命中时照旧直接返回。取锁时反复短等待，直到本进程取锁完成清除或观察到持锁方已清除，最长为过期锁判定时限加常规等锁时限（期间持锁方死亡则过期锁被回收）。**竞争时的优先级**（code-r2 F4）：状态锁合同优先于「本次命令结束时完成清理」——存活进程持锁超过最长等待时，不在锁外改写去重表，本次以 0 结束、不阻断，并在 stderr 说明清理延至之后的检查点；持锁方释放后的下一次持锁保存（含下一次快速返回之前的清理）完成清除。Bash 只读命令免快照、无未关闭记录时免补查的行为不变——升级后只剩旧去重条目的项目，第一次任意命令结束时即完成清理。
- **只用已解析的 git 上下文**（code-r2 F1）：持锁操作中的筛除（溢出项合并、去重表保存、送达前筛选）只使用该操作开始时已成功解析的 git 上下文，不在操作中途重新查询。取不到 git 上下文时不做任何筛除：去重条目原样保留；溢出项含运行时目录路径时整批溢出文件原样保留、不并入待报告队列。之后取得上下文的持锁操作再按例外规则判定，保护范围来源与 git 元数据（含项目内 `core.hooksPath`）不因 git 查询暂时失败而被删除。
- 状态文件（执行记录、待报告项、去重表、原始字节基线缓存、溢出项）的格式不变，不做一次性迁移；筛选与清除只在持锁读取与写入时生效。
- **不作用的环节**：共用候选采集器（`collectCandidates`）不排除运行时状态，因为它同时服务于混合生命周期项目的事前目录归属判定（§2.97.4，`mlgGitOpts.enumerate`）与 Cursor 的事前 shell 判定。这两处的输入保持完整，结论与引入前相同。

### 2.115.4 不改变的部分

- 受保护判定（§2.87.2）的十步顺序与结论：`logos/.runtime/` 下的文件仍按原步骤判定（通常为第 10 步受保护）。
- Edit / Write / MultiEdit / NotebookEdit 的事前判定：文件工具对 `logos/.runtime/` 的直接写入照旧按受保护判定处理。
- Bash / PowerShell 事前轻判中「可确定写入目标」的判定（§2.87.4 第 6 步）。
- 按模块生命周期的目录归属判定（§2.97）：模块归属判定段（module-ownership v1）在引擎、Cursor、Qoder、WorkBuddy、ZCode 运行时与 `plugin/bin/guard-check` 中逐字节相同，本节不改它。
- Cursor `afterFileEdit` 的事后检测（单文件编辑报告，不经执行记录）。
- `logos/.openlogos-runtime/` 的既有处理、托管 `.gitignore` 区块、`restore` 子命令本身、反馈格式与退出码。

同一次命令期间，运行时状态之外的受保护变化照常报告并给出 `restore` 建议；筛选不掩盖其他路径。

### 2.115.5 宿主覆盖

- Claude Code：PostToolUse、Stop、SessionStart 经事后检查引擎（`plugin/bin/guard-post-check.cjs`，项目内托管副本 `.claude/openlogos/bin/guard-post-check.cjs`），sync 后生效。
- Cursor：`afterShellExecution` 调用同一引擎，同样生效。
- qoder / workbuddy / zcode 没有事后检查，不受影响。

### 2.115.6 兼容性与已知限制

- 只少报告一类误报；不新增输出字段、错误码或退出码。
- 项目在 sync 之前仍使用旧的托管副本，误报照旧；sync 之后，连同升级前已排队的项一起不再送达。
- 已知限制：
  1. 事后检查不再观察 `logos/.runtime/` 下普通文件被 AI 经 Bash 改写的情形（如伪造 archive-watch 的请求或实例文件）。文件工具的直接写入与可确定目标的 Bash 写入仍由事前判定处理。
  2. 筛选只覆盖 `logos/.runtime/`。其他工具或进程在项目内的后台写入仍会按原规则被归到当时的命令头上。

### 2.115.7 实现映射与追溯

- 引擎：`plugin/bin/guard-post-check.cjs`——新增运行时状态判定（复用受保护判定第 3、4 步的既有识别作为例外），作用于扫描结果（`scanProject` 产出的受保护状态）、执行记录比对（含旧基线的路径并集）、待报告项的入队与送达、溢出项合并（`mergeSpills`）。`collectCandidates` 与模块归属判定段不改。
- 需求：AC-GUARD-RT-01～08。场景：`core-S09-change-management.md`「S09 guard 事后检查排除 OpenLogos 运行时目录（guard-runtime-state-exempt）」（EX-9.46～56）。规范：`spec/pretooluse-guard.md`「OpenLogos 运行时状态的事后筛选（guard-runtime-state-exempt）」与修改后的「已知覆盖限制」。测试：`core-S09-test-cases.md`（UT-S09-518～528、ST-S09-221～222）；安装态 smoke：`core-smoke-test-cases.md`（SMOKE-core-400～403）。
