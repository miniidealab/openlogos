## MODIFIED — 2.95 环境晋级与部署审批 > 2.95.5 AI 不能自批、不能越过、不能改门（D14）

- `openlogos approve` 与带 `--force-promote` 的 `openlogos deploy` 加入 guard 的受限命令清单，与 `openlogos ignore|exempt add|remove` 走同一套宿主原生审批：Claude Code 在 `default` / `acceptEdits` 下由宿主对这一次调用弹出审批；其他模式、字段缺失、非交互运行与复合命令形态一律阻断，提示用户在终端以 `! <命令原文>` 自行执行或经 RunLogos 界面执行。不使用任何本地凭据文件证明「人批过」。
- 已配置门禁的登记表是门禁策略来源（guard 以字段名或反斜杠字符保守识别）：不再适用默认豁免或 `guard.exempt`、不以活跃提案放行；AI 对它的直接修改（Edit / Write、可识别写目标的 shell 写入）与删除 / 移动同样须经宿主原生审批，否则阻断，因此未经人批准无法「先关掉门再部署」。未配置门禁的登记表保持现有豁免。shell 命令「是否写入登记表」的文本识别按命令段判定、重定向只认目标为登记表（§2.126，guard-readonly-registry-access 起）：只读取登记表的命令不因同一命令中与登记表无关的重定向或命令名被拒；无法可靠判定时沿用整条命令的保守识别。
- 宿主 driver（如 RunLogos 全自动模式）不得代替用户批准上述宿主审批。

## ADDED — 2.126 已配置门禁登记表的 shell 文本识别收窄（guard-readonly-registry-access）

> 来源：Team 需求池 openlogos #30（提案决策 C01～C05）。修订 §2.95.5 中「可识别写目标的 shell 写入」的识别口径；规范权威见 `spec/pretooluse-guard.md`「保护范围变更的宿主原生审批（C14）」中的「已配置门禁的环境登记表」。

### 2.126.1 背景与适用范围

- 环境登记表 `logos/environments.yaml` 出现门禁字段（`promote_from` / `require_approval` / `manual_acceptance` / `require_release_pass`）或反斜杠字符时视为已配置门禁（识别方法不变）。此时 guard 对 Bash / PowerShell 命令用两道识别拦截写入，任一命中即拒绝：
  - **① 文本识别**：本节修订对象。
  - **② 引擎识别**：事后检查引擎解析出的可确定写入目标为登记表。本节不改。
- 本版之前的文本识别 ① 为「命令原文含登记表文件名，且整条命令任意位置含写入信号（写类命令名或任一 `>`）」。因此 `grep -n x logos/environments.yaml 2>/dev/null`、`openlogos env show test 2>&1 | head; grep -n x logos/environments.yaml`、`cat logos/environments.yaml > /tmp/out` 这类只读取登记表的命令也被拒绝。
- 适用实现：Claude Code `plugin/bin/guard-check`（`gated_registry_check` 的 Bash / PowerShell 分支）与 Cursor `plugin-cursor/hooks/runtime.cjs`（`gatedRegistryShellVerdict`），两者同一判据。qoder / workbuddy / zcode 对登记表没有 shell 文本写入判定，不在范围内。
- 不变的部分：门禁识别（字段名与反斜杠）、Edit / Write / MultiEdit / NotebookEdit 的审批判定、引擎识别 ②、拒绝文案（含「部署门禁配置受保护」）与退出码、未配置门禁时的判定。

### 2.126.2 文本识别的判定步骤

命令原文记为 C；「登记表文件名」沿用既有匹配：`environments.yaml` 后接行尾或非 `.`、字母、数字、`_`、`-` 的字符。「去引号文本」指去掉单 / 双引号字符与转义符（Bash 反斜杠、PowerShell 反引号）后的文本，用于防止 `environments.y"a"ml` 这类引号拆开的写法逃过匹配。

本节按词的角色判定，不把普通参数当作命令或重定向（delta-r1 F2）：一段命令由**命令词**、**普通参数**与**重定向**（操作符加目标）组成。只读命令的搜索词、模式串等普通参数里即使出现写类命令名或 `>`，也不算写入信号，例如 `grep -F 'cp' 登记表`、`grep -F 'x > logos/environments.yaml' 登记表`。凡是参数会被当作命令再执行、或无法确定词的角色的情形，都归入第 2 步的保守回退。

1. **不涉及登记表**：C 的原文与去引号文本都不含登记表文件名 → 文本识别不命中。
2. **保守回退**：出现以下任一情形时，按本版之前的整条命令规则判定（C 含登记表文件名且原文任意位置含写入信号即命中），只会多拦：
   - 引号不闭合，或按下述规则无法完成切段；
   - 命令含 heredoc 或 here-string（Bash `<<`、`<<-`、`<<<`；PowerShell `@'…'@`、`@"…"@`），且登记表文件名出现在其正文中。不区分正文喂给谁：喂给解释器（python、node、ruby、perl、bash、sh、pwsh 等）的脚本可能写入登记表，`cat <<EOF | bash` 这类间接执行也一样，外层无法证明只读；
   - 登记表文件名出现在命令替换（Bash `$(…)`、反引号；PowerShell `$(…)`）或进程替换（`<(…)`、`>(…)`）中；
   - **写入去向无法确定**（delta-r2 F2）：先按第 3～5 步的词角色找出写入候选，不要求已知目标是登记表；任一写入候选的去向含变量展开（`$`）、命令替换、通配（`*`、`?`、`[`）或 `~`，就无法确定写到哪里。写入候选有两种：
     - 输出重定向：任一输出重定向操作符记号（第 3 步，含 `<>`），无论其目标是什么，看该目标；
     - 写类命令：命令词属于第 5 步写类命令名清单的段，看该段的全部参数。

     重定向目标为 `$null` 时不算。例如 `F=logos/environments.yaml; echo x > $F`：第 1 步已判定命令含登记表文件名，第二段的输出重定向目标为 `$F`、无法确定，进入回退并命中。第 5 步只对去向可确定的写入候选判断是否指向登记表；
   - **会把参数当作命令执行的命令**：任一段的命令词属于下列清单。这时参数或标准输入可能是另一条命令，按词的角色判定会漏判，例如 `sh -c 'cp /tmp/x 登记表'`、`echo "x > 登记表" | sh`、`find … -exec rm {} +`：
     - shell 与解释器：`sh`、`bash`、`zsh`、`dash`、`ksh`、`fish`、`python`、`python3`、`node`、`ruby`、`php`、`osascript`、`pwsh`、`powershell`、`cmd`；
     - 执行包装：`eval`、`source`、`.`、`exec`、`command`、`builtin`、`env`、`sudo`、`doas`、`nohup`、`time`、`timeout`、`nice`、`xargs`、`find`、`parallel`、`watch`；
     - PowerShell：`Invoke-Expression`、`iex`、`Invoke-Command`、`icm`、`Start-Process`、`ForEach-Object`、`%`、`Where-Object`、`?`；
   - **引号外的分组或复合结构**：Bash 的 `(`、`)`、`{`、`}`，或位于命令位置的 `if`、`then`、`else`、`elif`、`while`、`until`、`for`、`do`、`case`、`function`；PowerShell 的 `(`、`)`、`{`、`}`。这些结构里命令词的位置无法按第 5 步可靠确定。
3. **识别记号**：按宿主 shell（Claude Code 的 `tool_name` 为 Bash 或 PowerShell；Cursor 按 `platform`，win32 为 PowerShell，其他为 Bash）识别引号、转义与完整的重定向操作符。重定向操作符整体作为一个记号，不参与切段：
   - Bash：`>`、`>>`、`>|`、`&>`、`&>>`、`N>`、`N>>`、`N>|`、`>&N`、`N>&M`、`<>`；
   - PowerShell：`>`、`>>`、`N>`、`*>`、`N>&1`。

   引号内的 `>` 不是重定向操作符。
4. **切段**：以引号外的顶层控制操作符切段：
   - Bash：`;`、`&&`、`||`、`|`、`|&`、单独的 `&`、换行；
   - PowerShell：`;`、`&&`、`||`、`|`、换行。

   heredoc 正文（到结束标记为止）不按命令切段。
5. **按段判定**：段内的词按角色区分：
   - **命令词**：跳过开头的变量赋值（`NAME=value`）与 PowerShell 调用操作符 `&` 之后的第一个词。
   - **重定向目标**：紧跟在重定向操作符之后的词。
   - **普通参数**：其余的词。

   到这一步，所有写入候选的去向都已可确定（否则已在第 2 步回退）。有以下任一写入信号即命中：
   - **写类命令名**：命令词去掉引号与路径前缀后（大小写不敏感）属于既有清单，且该段的去引号文本含登记表文件名。登记表文件名可以出现在任一参数中，不区分源与目标。既有清单：`rm`、`mv`、`cp`、`install`、`ln`、`rsync`、`touch`、`truncate`、`tee`、`sed`、`perl`、`awk`、`gawk`、`ed`、`ex`、`dd`、`chmod`、`chown`、`unlink`，以及 PowerShell 的 `Remove-Item`、`Set-Content`、`Add-Content`、`Out-File`、`New-Item`、`Copy-Item`、`Move-Item`、`Rename-Item`、`Clear-Content` 与别名 `ri`、`del`、`erase`、`sc`、`ac`、`ni`、`rni`、`clc`。
   - **写向登记表的重定向**：某个输出重定向操作符（第 3 步的记号，含 `<>`）的目标去引号后以登记表文件名结尾。目标为 `/dev/null`、`$null`、`NUL`、`&N` 等流合并或丢弃形态，或为其他文件时不算。
6. 各段都不命中 → 文本识别不命中，结论交由引擎识别 ② 与其余既有检查。

**Bash 且引擎可用时**：切段、词与重定向记号可以取共享 Bash 解析器的结果（`plugin/bin/guard-post-check.cjs` 的 `parseShell`，它已区分词与重定向、把 `>|` 识别为单个操作符并跳过 heredoc 正文）。但结论必须与 guard 自带的同口径记号化一致，以 §2.126.4 的共用测试向量验收。解析失败时按第 2 步保守回退。

### 2.126.3 各模式下生效的识别

| 模式 | 文本识别 ① | 引擎识别 ② |
|---|---|---|
| Claude Code Bash，引擎可用 | 本节规则 | 照旧 |
| Claude Code Bash，引擎不可用 | 本节规则 | 不调用 |
| Claude Code PowerShell（`tool_name=PowerShell`） | 本节规则（PowerShell 记号） | 不调用 |
| Cursor `beforeShellExecution`，非 win32 | 本节规则 | 照旧（`writeTargets`） |
| Cursor `beforeShellExecution`，win32 | 本节规则（PowerShell 记号） | 不调用 |

引擎识别 ② 不总是可用，因此文本识别 ① 自身必须拦住全部既有拦截形态（UT-S09-465、UT-S09-466）以及 §2.126.4 新增的拦截形态。

### 2.126.4 判定示例（共用测试向量）

下表中「登记表」指 `logos/environments.yaml`，且登记表已配置门禁。

| 命令 | 结论 | 依据 |
|---|---|---|
| `grep -n proposal_default_env 登记表 2>/dev/null` | 放行 | `2>` 目标为 `/dev/null` |
| `cat 登记表 > /tmp/out` | 放行 | 重定向目标不是登记表 |
| `openlogos env show test 2>&1 \| head; grep -n x 登记表` | 放行 | 写入信号与登记表不在同一段 |
| `cat 登记表 \| grep x 2>&1` | 放行 | 流合并不算写入 |
| `Get-Content 登记表 2>$null`（PowerShell） | 放行 | `$null` 为丢弃 |
| `Get-Content 登记表 \| Select-String x`（PowerShell） | 放行 | 无写入信号 |
| `grep -F 'cp' 登记表` | 放行 | `cp` 是普通参数，命令词是 `grep` |
| `grep -F 'x > logos/environments.yaml' 登记表` | 放行 | 引号内的 `>` 不是重定向操作符 |
| `cat /tmp/x > 登记表`、`cat /tmp/x >> 登记表`、`printf x >\| 登记表` | 拒绝 | 重定向目标为登记表；`>\|` 不被竖线切开 |
| `cp /tmp/x 登记表 && echo ok` | 拒绝 | 命令词为写类命令名，同段含登记表 |
| `sed -n p 登记表` | 拒绝（已知多拦） | 命令词为写类命令名，不区分是否带就地写选项 |
| `cp 登记表 /tmp/x` | 拒绝（已知多拦） | 命令词为写类命令名，不区分登记表是源还是目标 |
| `sh -c 'cp /tmp/x 登记表'`、`find logos -name environments.yaml -exec rm {} +` | 拒绝 | 保守回退：命令词会把参数当作命令执行 |
| `Set-Content 登记表 x`、`"x" > 登记表`、`"x" *> 登记表`（PowerShell） | 拒绝 | 写类命令名或重定向目标为登记表 |
| UT-S09-465 / UT-S09-466 既有形态（`sed -i`、`echo x > 登记表`、`rm`、`mv`、绝对路径与带引号的可执行路径、`cp … logos/environments.y"a"ml`） | 拒绝 | 去引号文本命中 |
| `F=logos/environments.yaml; echo x > $F` | 拒绝 | 保守回退：输出重定向的目标 `$F` 无法确定，命令含登记表文件名（引擎可用与不可用结论相同） |
| heredoc 正文提到登记表（如 `python3 - <<'EOF'` 正文读取登记表，或 `cat <<EOF \| bash` 正文写登记表），且命令含任一写入信号 | 拒绝（已知限制） | 保守回退：heredoc 正文 |
| `echo $(cat 登记表) > /tmp/x` | 拒绝（已知多拦） | 保守回退：命令替换中出现登记表 |
| `echo "x > 登记表" \| sh` | 拒绝 | 保守回退：另一段命令词 `sh` 会把标准输入当作命令执行 |
| `(Get-Content 登记表) -replace 'a','b' \| Set-Content 登记表`（PowerShell） | 拒绝 | 命令词为写类命令名（另含分组，回退结论相同） |

Claude Code 与 Cursor 对同一命令、同一 shell 类型的结论必须相同。Cursor 的结论以 `beforeShellExecution` 的最终结果为准，包括活跃提案下的其他既有检查。

### 2.126.5 已知限制

- heredoc / here-string 正文提到登记表时按整条命令保守判定：只读的解释器脚本也可能被拒。只读查询请用 §2.126.4 中判为放行的方式，或 `openlogos env show`；修改登记表走 Edit / Write 的宿主原生审批。
- 命令词为 `sed` / `awk` / `perl` 且同段含登记表时，即使不带就地写选项也按写入拒绝；命令词为 `cp` / `rsync` / `install` 且同段含登记表时，登记表作为复制源也按写入拒绝。
- 命令中有会把参数当作命令执行的命令（shell、解释器、`xargs`、`find` 等）或分组结构且提到登记表时，按整条命令保守判定，只读用法也可能被拒。
- Cursor 在活跃提案下的通用 shell 判定会把解释器正文中的比较符当作重定向（与登记表无关），另由 Team 需求 openlogos #33 跟踪。
- 写入目标在命令文本中完全不出现登记表文件名的写法（如变量拼接文件名、解释器内部构造路径），仍属 `spec/pretooluse-guard.md`「已知覆盖限制」第 4、7 条。

### 2.126.6 实现与测试位置

| 内容 | 实现 | 测试 |
|---|---|---|
| Claude Code 文本识别（Bash / PowerShell，引擎可用与不可用） | `plugin/bin/guard-check` 的 `gated_registry_check` | `cli/test/s09-*.test.ts`（UT-S09-579～582、ST-S09-227） |
| Cursor 文本识别（darwin / win32） | `plugin-cursor/hooks/runtime.cjs` 的 `gatedRegistryShellVerdict` | 同上（UT-S09-583） |
| 共用测试向量 | 测试夹具中的一份向量清单，两宿主共用 | UT-S09-584 |

托管副本（`.claude/openlogos/bin/guard-check`、Cursor 插件副本）随 `openlogos sync` 部署，asset-manifest 随包重算。
