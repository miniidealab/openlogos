## MODIFIED — 已知覆盖限制

1. 宿主始终不报告结束的后台任务（脱离会话的守护进程、缺少调用标识的调用），其记录若不属于当前会话，在建立超过 7 天后的下一个检查点关闭（「执行记录生命周期」关闭条件 5），期间的受保护变化以「需向用户确认」形式各报告一次，不会静默放过。超期关闭后，该进程之后的写入不再归到任何记录，只会在下一次调用建立快照时被当作执行前已有内容。属于当前会话、又拿不到可信结束证据的记录（Stop 输入没有有效的后台任务现状，或记录未回填后台任务标识）不保证在 7 天内关闭：只要该会话仍在使用或被恢复，它就一直保留，换到另一个会话后才适用超期关闭；不为这类记录另设关闭依据。
2. 事后检查发生在写入之后：受保护内容已被改动，依赖反馈与恢复合同回滚；超过 5 MiB 或无法读取的条目不可自动恢复；恢复命令在 git 对象回收前有效。
3. 独立 git / openlogos 调用的残余风险见「独立 git / openlogos 调用豁免」。
4. Bash 经无法事前确定目标的写法（如 `node -e`）写入 `logos/.openlogos-runtime/` 时，该目录被忽略且不在快照范围内，事后检查无法发现；运行时目录的保护以 Edit / Write 事前阻断与可确定目标的 Bash 事前阻断为限。
5. qoder / workbuddy / zcode 的现有 shell 判定若把 `openlogos *` 视为安全命令，会放行保护范围变更受限命令（含部署审批类命令 `openlogos approve` 与带 `--force-promote` 的 `openlogos deploy`）而不经宿主审批；这三个适配层也不实施「已配置门禁的环境登记表」保护；本案与 environment-promotion-approval 均不改这三个适配层，该差异如实保留。
   例外（来源变更 smoke-manual-acceptance，评审 delta-r1 F3）：人工验收记录命令 `openlogos accept` **不**属于本条限制。这三个适配层不能保证弹出可靠的原生审批，因此在 `decideGuard` 的任何提前放行（含「initial 生命周期不启用变更硬门禁」与安全命令判定）之前，凡 Bash / `execute_command` 命令文本中出现 `openlogos accept`（独立、复合、`bash -c` / `eval` 内嵌，任何参数形态含 `--help`），一律返回拒绝，提示用户在终端执行或经 RunLogos 界面记录；有无活跃提案、任何生命周期下结论相同。
7. **威胁模型**：guard 防的是 AI 无意或惯性越界，不防有意对抗的 agent（例如它可以修改白名单内 `.claude/` 下的 hook 注册，或以无法事前确定目标的写法篡改运行时目录）。C14 的保证范围是：在宿主会弹出审批的模式下，保护范围变更必须经用户在宿主界面批准。
6. 被 git 忽略、不在 `logos/resources/` 下、未被跟踪且不属不可豁免项的内容按设计不受保护，事后检查不覆盖。
8. OpenLogos 运行时目录 `logos/.runtime/` 下的普通文件不在事后检查的观察范围内（见「OpenLogos 运行时状态的事后筛选（guard-runtime-state-exempt）」）：AI 经无法事前确定目标的 Bash 写法改写其中的文件（如伪造 archive-watch 的请求或实例文件）时，事后检查不会发现；文件工具的直接写入与可确定目标的 Bash 写入仍由事前判定处理。该目录下属于保护范围来源或 git 元数据的文件不受本条影响。

## ADDED — OpenLogos 运行时状态的事后筛选（guard-runtime-state-exempt）

> 来源变更：guard-runtime-state-exempt（Team 需求 openlogos #10；功能规格 §2.115）。本节补充「版本控制内容保护与事后检查（规范性）」中的事后检查；「受保护判定」表、事前判定与「按文件归属的模块生命周期判定」都不变。

**运行时状态**：项目根相对路径等于 `logos/.runtime` 或以 `logos/.runtime/` 开头（archive-watch 在 Windows 上把协议文件写在 `logos/.runtime/archive-watch/v1/`）。按字面路径判定，不按模式扩展。

**例外**：同时属于保护范围来源（任意层级的 `.gitignore`、git 目录下的 `info/exclude`、`core.excludesFile` 指向的项目内文件）或 git 元数据的路径，不按运行时状态处理，照「执行记录与内容级快照」「快照覆盖范围」第 4、5 条强制纳入并报告。

**事后检查对运行时状态的处理**：

| 环节 | 处理 |
|---|---|
| 新建执行记录时的快照 | 不写入运行时状态的内容级快照条目 |
| 执行记录比对（PostToolUse、补查、Stop、shell 结束） | 比对执行前基线与当前状态时筛去运行时状态，含升级前建立、仍未关闭的执行记录 |
| 待报告项入队 | 不写入待报告项与去重表；持锁保存 `reported.jsonl` 时清除其中已有的运行时状态条目（升级前旧引擎可能写下的），其余条目原样保留 |
| 待报告项送达（SessionStart、Stop、shell 结束） | 送达前筛去，含升级前已在 `pending-reports.jsonl` 中的项；不给 `restore` 建议；同批其他项照常送达 |
| 溢出项（`pending-spill/`）合并与送达 | 同样筛去 |

- 状态文件格式不变，不做迁移；被筛去的项从队列移除时不产生新的报告。
- 事后检查与 Stop 在没有未关闭执行记录、待报告项与溢出项时的快速返回之前，先以文本包含 `logos/.runtime` 预检 `reported.jsonl`；命中时取状态锁清除运行时状态条目后再返回（只清理，不比对、不报告），未命中时照旧直接返回。这次清理最长等待过期锁判定时限加常规等锁时限；存活进程持锁超过这一时限时状态锁合同优先——不在锁外改写去重表，以 0 结束并在 stderr 说明延期，清除延至之后的持锁保存。只读命令的免快照与免补查行为不变。
- 持锁操作的筛除只使用该操作开始时已解析的 git 上下文，不中途重查；取不到 git 上下文时不做筛除——去重条目原样保留，含运行时目录路径的溢出文件整批保留、不并入队列，待之后取得上下文时再判定。
- **候选采集不排除运行时状态**：引擎的候选采集同时服务于按文件归属的模块生命周期判定中的目录枚举，以及 Cursor `beforeShellExecution` 的事前判定；这两处的输入保持完整，结论与引入前相同。
- 同一次命令期间，运行时状态之外的受保护变化照常报告并给出 `restore` 建议。
- 适用宿主：Claude Code（PostToolUse / Stop / SessionStart）与 Cursor（`afterShellExecution`），二者共用事后检查引擎；各项目经 `openlogos sync` 更新托管的引擎副本后生效。qoder / workbuddy / zcode 没有事后检查。
- Edit / Write / MultiEdit / NotebookEdit 对 `logos/.runtime/` 的直接写入照旧按「受保护判定」处理；`logos/.openlogos-runtime/` 的处理不变。
