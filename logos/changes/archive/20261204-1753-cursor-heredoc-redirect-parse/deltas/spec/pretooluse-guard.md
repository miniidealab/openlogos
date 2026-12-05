## MODIFIED — Cursor hooks 部分强度门禁适配合同 > 事件字段归一化

Cursor hook 经 stdin 传入 JSON（snake_case：`hook_event_name`、`workspace_roots`、`conversation_id`、`generation_id` 等）。适配层归一化为共享 GuardDecisionService 的统一输入：

- `beforeShellExecution`：取命令文本。launched、git 可用且无活跃提案时走 §版本控制内容保护与事后检查（规范性）「Bash / PowerShell 判定顺序」的事前轻判，并调用事后检查引擎 `snapshot`；非 git 回落时走既有 Bash 命令判定路径（含安全白名单，如 `openlogos *`、非 push 的 `git *`、`git push`）。保护范围变更受限命令在任何模式下先于其他判定识别。
- `beforeShellExecution` 有活跃提案时的重定向识别（来源变更 cursor-heredoc-redirect-parse，Team #33；细则见功能规格 §2.128）。适用于非 win32、未命中安全白名单、事后检查引擎可用的情形：
  - **识别方式**：「是否有输出重定向」与「重定向目标」取共享 Bash 解析器 `parseShell` 的结果，不再按 ` > ` / ` >> ` 文本匹配与 `/ >{1,2} *([^ ]+)/` 取目标。heredoc 正文与引号内文字不产生重定向。
  - **heredoc 正文的例外**：某个 heredoc 的正文出现下列情形时，按目标无法确定的写入信号处理：
    - 定界符未加引号，且该正文自身含 `$(` 或反引号；
    - 该正文可能由 shell 执行，且自身含 ` > ` / ` >> `。接收方为带它的命令及其后以 `|` 相连的同一管道各段；接收方中有 shell、`eval`、`source`、`.` 命令词，或接收方无法确定（命令词含变量、通配、缺失，为执行包装命令，或位于命令替换 / 子 shell 内），都算可能由 shell 执行。

    其他命令段与其他 heredoc 的正文不参与这两项判断。
  - **相对目标的基准**：执行目录只取输入的 `cwd`，并按 `writeTargets` 的规则随命令中的 `cd` 推进。`cwd` 缺失或 `cd` 参数无法确定时，相对目标无法确定；`workspace_roots` 只用于定位项目根。
  - **判定**：
    - 项目根之外的目标（含 `/dev/null`）按 §管辖边界 不判定；
    - 项目内目标逐个按 proposal_step 范围判定，任一不允许即 deny；
    - 存在无法确定的目标、或命中上一条 heredoc 正文的例外时，按既有阶段规则（plan 阶段、delta-writing、ready-to-merge 拒绝，其余放行）；
    - 项目内目标都允许时 allow；
    - 只命中其余写入模式（`sed -i`、`| tee`、`writeFileSync` 等，仍按整条命令文本匹配）时，按既有阶段规则。
  - **兼容回退**：引擎不可用或解析异常时，结论与拒绝原因都与修复前逐字相同（有活跃提案时不附 `openlogos sync` 补齐提示），保留修复前的已知缺口（只判第一个目标、不识别不带空格的重定向、不考虑执行目录、项目根之外的目标被拒、heredoc 正文中的比较符被当作重定向）。
  - 无活跃提案、initial 与 win32 下的判定不变。
- `afterShellExecution`：取命令文本与调用关联标识，调用事后检查引擎 `check`。
- `afterFileEdit`：取编辑目标路径。launched、git 可用时走「受保护判定」；非 git 回落时走既有文件路径判定路径。
- 调用关联标识：优先使用宿主输入中唯一标识单次 shell 调用的字段；宿主只提供 `generation_id` 时，以 `generation_id` + 命令文本 SHA-256 作为关联键，仅当真实宿主实测证明同一 generation 内不会并发执行字面相同的命令时才可采用；否则按匿名记录处理，不按「最近一次」猜测关联（匿名记录的生命周期见 §版本控制内容保护与事后检查（规范性）「执行记录生命周期」）。实测采用的字段名记录在 `spec/cursor-plugin.md` 与 smoke 报告中。
- 路径判定复用本规范既有白名单规则与 proposal_step 范围收敛逻辑，`.cursor/**` 白名单行同时覆盖 Skills 与 hooks 托管资产的 sync 写入。
