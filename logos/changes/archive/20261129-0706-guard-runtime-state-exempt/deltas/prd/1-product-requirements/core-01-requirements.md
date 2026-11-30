## ADDED — S09 guard 事后检查排除 OpenLogos 运行时目录验收补充（guard-runtime-state-exempt）

> 来源：Team 需求池 openlogos #10「guard 事后检查把 logos/.runtime 写入误算到只读命令，并给出会破坏 watcher 的 restore 建议」（转自 RunLogos 需求 #21；Windows 机 2026-11-23 实测）。规则权威见功能规格 §2.115。

### 场景定义

- **触发条件**：launched 项目在 Claude Code 或 Cursor 中执行命令期间，OpenLogos 的 archive-watch（Windows）在后台写 `logos/.runtime/archive-watch/v1/` 下的协议文件。此前：
  - 这些文件在一般项目中未被忽略，受保护判定为「未被忽略的新文件」；
  - 事后检查把它们的变化归到当时的命令头上，只读命令也得到越界报告与 blocking error；
  - 报告附带 `restore` 建议，照做会把 watcher 的协议文件改回旧内容，破坏 archive 的握手。
- **用户价值**：只读命令不再被误报；不再收到会破坏 watcher 的恢复建议；真正的越界写入照常被发现。
- **优先级**：P1
- **主路径**：sync 到 0.16.34 → 命令执行期间 watcher 写入 `logos/.runtime/` → 事后检查不报告这些变化 → 同期其他受保护变化照常报告。

### 定义

| 概念 | 定义 |
|---|---|
| 运行时状态 | 项目根相对路径等于 `logos/.runtime` 或以 `logos/.runtime/` 开头 |
| 保护范围来源 | 任意层级的 `.gitignore`、git 目录下的 `info/exclude`、`core.excludesFile` 指向的项目内文件 |
| 升级前的状态 | 0.16.34 之前的引擎写下、sync 后仍存在的待报告项、溢出项与未关闭的执行记录 |

### 验收条件

#### AC-GUARD-RT-01：只读命令期间的运行时状态写入不报告
- **GIVEN** launched、无活跃提案的 git 项目，已 sync 到当前引擎
- **WHEN** 执行一条只读命令，期间 `logos/.runtime/archive-watch/v1/instances/` 下有文件被新建、修改或删除
- **THEN** 事后检查不产生报告、不返回 blocking error、不给出 `restore` 建议；待报告队列与去重表中没有这些路径

#### AC-GUARD-RT-02：同期其他受保护变化照常报告
- **GIVEN** 同 AC-GUARD-RT-01
- **WHEN** 同一次命令期间既有运行时状态的写入，又改动了一个已跟踪的源码文件
- **THEN** 只报告源码文件，并给出它的 `restore` 建议；报告与建议中不出现运行时状态的路径

#### AC-GUARD-RT-03：运行时目录下的保护范围来源照常报告
- **GIVEN** 项目把 `core.excludesFile` 配置为 `logos/.runtime/excludes`
- **WHEN** 同一次命令期间 watcher 改写其实例文件，命令本身改写 `logos/.runtime/excludes`
- **THEN** 前者不报告；后者照常报告并给出 `restore` 建议

#### AC-GUARD-RT-04：升级前已排队的运行时状态项不再送达
- **GIVEN** 待报告队列与溢出目录中各预置一条运行时状态项和一条普通受保护文件项（旧引擎写下的格式）
- **WHEN** 当前引擎在 SessionStart、Stop 或 shell 结束时送达
- **THEN** 只送达普通受保护文件项及其 `restore` 建议；运行时状态项不送达、从队列中移除，不产生新的报告。去重表中旧引擎写下的运行时状态条目在下一次持锁保存时被清除，普通条目原样保留并照旧去重；只剩旧去重条目时，任意命令（含免快照的只读命令）结束后即被清除——该命令结束前等待状态锁，最长为过期锁判定时限加常规等锁时限；仅当存活进程持锁超过这一时限时，状态锁合同优先：不在锁外改写去重表，本次以 0 结束并在 stderr 说明延期，清除延至持锁方释放后的下一次持锁保存。无法取得 git 上下文（git 查询失败）时不做筛除：待报告项、溢出项与去重条目原样保留，待之后取得上下文的持锁操作再判定，保护范围来源与 git 元数据（含项目内 `core.hooksPath`）不因此被误删

#### AC-GUARD-RT-05：未关闭的旧执行记录不报告运行时状态
- **GIVEN** 一条升级前建立、仍未关闭的执行记录，其基线含运行时状态与普通受保护文件
- **WHEN** 当前引擎补查或关闭这条记录，期间两者都有变化
- **THEN** 只报告普通受保护文件

#### AC-GUARD-RT-06：事前判定与目录归属结论不变
- **GIVEN** 混合生命周期项目，`logos/.runtime/` 所在目录归属 initial 模块，其中一个受保护文件归属 launched 模块
- **WHEN** 分别对该目录与该文件执行事前判定（Bash 可确定目标、文件工具写入）
- **THEN** 结论与引入前相同；文件工具对 `logos/.runtime/` 下文件的直接写入照旧按受保护判定处理

#### AC-GUARD-RT-07：Cursor 同样生效
- **GIVEN** Cursor 项目
- **WHEN** `afterShellExecution` 期间运行时状态与受保护源码文件都有变化
- **THEN** 只报告源码文件

#### AC-GUARD-RT-08：进入本机全局安装态
- **GIVEN** 本提案代码已验收通过
- **WHEN** 以 0.16.34 部署到本机测试环境
- **THEN** 全局 `openlogos --version` 为 0.16.34；一次性项目 sync 后，项目内托管的事后检查引擎表现出 AC-GUARD-RT-01、02、03 的行为

### 非目标

- 不把 `logos/.runtime/` 加进托管 `.gitignore` 区块。
- 不把 `logos/.runtime/` 升为不可豁免的 guard 自有状态。
- 不迁移 archive-watch 的协议路径。
- 不改受保护判定、事前判定与按模块生命周期的目录归属判定。

### 已知限制

- 事后检查不再观察 `logos/.runtime/` 下普通文件被 AI 经 Bash 改写的情形（如伪造 archive-watch 的请求或实例文件）；文件工具的直接写入与可确定目标的 Bash 写入仍由事前判定处理。
- 只覆盖 `logos/.runtime/`；其他工具或进程在项目内的后台写入仍按原规则归到当时的命令。
- 项目 sync 到新引擎之前，误报照旧。
