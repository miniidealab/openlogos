## MODIFIED — 2.126 已配置门禁登记表的 shell 文本识别收窄（guard-readonly-registry-access） > 2.126.5 已知限制

- heredoc / here-string 正文提到登记表时按整条命令保守判定：只读的解释器脚本也可能被拒。只读查询请用 §2.126.4 中判为放行的方式，或 `openlogos env show`；修改登记表走 Edit / Write 的宿主原生审批。
- 命令词为 `sed` / `awk` / `perl` 且同段含登记表时，即使不带就地写选项也按写入拒绝；命令词为 `cp` / `rsync` / `install` 且同段含登记表时，登记表作为复制源也按写入拒绝。
- 命令中有会把参数当作命令执行的命令（shell、解释器、`xargs`、`find` 等）或分组结构且提到登记表时，按整条命令保守判定，只读用法也可能被拒。
- Cursor 在活跃提案下的通用 shell 判定曾把解释器正文中的比较符当作重定向（与登记表无关，Team 需求 openlogos #33），已由 §2.128 修复；本节的登记表文本识别不受其影响。
- 写入目标在命令文本中完全不出现登记表文件名的写法（如变量拼接文件名、解释器内部构造路径），仍属 `spec/pretooluse-guard.md`「已知覆盖限制」第 4、7 条。

## ADDED — 2.128 Cursor 活跃提案下的 shell 重定向识别（cursor-heredoc-redirect-parse）

> 来源：Team 需求池 openlogos #33（提案决策 C02～C06）；由 guard-readonly-registry-access（Team #30）提案评审 proposal-r1 F1 发现。规范权威见 `spec/pretooluse-guard.md`「Cursor hooks 部分强度门禁适配合同 > 事件字段归一化」中 `beforeShellExecution` 一条。本节只改 Cursor 在有活跃提案时对 shell 命令「是否有重定向、重定向写向哪里」的识别；提案范围判定、各阶段规则、安全白名单与拒绝文案不变。

### 2.128.1 背景

- Cursor 的 `beforeShellExecution` 在有活跃提案时必经 `decideShellLegacy`（`plugin-cursor/hooks/runtime.cjs`）。它以文本模式 `SHELL_WRITE_PATTERNS`（含 ` > `、` >> `）判断是否写入，再以正则 `/ >{1,2} *([^ ]+)/` 从整段命令文本中取第一个「重定向目标」，并以项目根为基准解析。
- 这两步不区分 heredoc 正文、引号内文字与真正的 shell 重定向。本仓 `ready-to-delta` 阶段执行下面的只读脚本时，`0)` 被当作目标路径交给提案范围判定而被拒绝：

  ```
  python3 - <<'EOF'
  label = "x"
  print(len(label) > 0)
  EOF
  ```

- 同一正则还只判第一个目标（`python3 gen.py > deltas/ok.md 2> src/x` 的第二个目标不判定），不识别不带空格的重定向（`python3 gen.py >src/x`），也不考虑命令的执行目录与命令中的 `cd`。
- Claude Code 在有活跃提案时对 Bash 照常放行（`plugin/bin/guard-check` 的活跃提案分支），不受此问题影响。

### 2.128.2 适用范围

- **适用**：Cursor `beforeShellExecution`，launched 项目、有活跃提案（`logos/.openlogos-guard` 存在）、平台非 win32、命令未命中安全白名单、事后检查引擎可用（下称「解析器路径」）。
- **不适用、逐条不变**：
  - 无活跃提案时的判定（git 判据下的事前轻判、非 git 回落的既有 shell 判定）；
  - initial 生命周期的放行；
  - win32 下的 PowerShell 分支 `decideWindowsShell`；
  - 先于本判定的受限命令（C14）、已配置门禁的环境登记表（§2.126）与 guard 自有状态检查；
  - Claude Code、qoder、workbuddy、zcode 的判定。
- **安全白名单优先**：命中 `SHELL_SAFE_PATTERNS`（如 `^echo `、`^cat `、`^python3 -c`）的命令照旧直接放行，不进入以下判定（与 `spec/pretooluse-guard.md`「Windows shell 输入的判定顺序」中「非 win32 维持白名单先判」一致）。`echo x > src/a` 在 plan 阶段放行是既有行为，本节不改。

### 2.128.3 写入信号

解析器路径以共享 Bash 解析器（事后检查引擎 `guard-post-check.cjs` 导出的 `parseShell` / `writeTargets`，Cursor 部署副本为 `.cursor/hooks/openlogos-guard-post.cjs`）识别三类写入信号：

**(a) 输出重定向**：`parseShell` 全部段（含命令替换与子 shell 内部段）中输出类的重定向。heredoc 正文与引号内文字不产生输出重定向。`SHELL_WRITE_PATTERNS` 中的 ` > `、` >> ` 两项在解析器路径下不再按文本匹配。

**(b) 不能按字面忽略的 heredoc 正文**：逐个 heredoc 判定，接收方与可疑文本绑定到同一份正文。

1. **正文的界定**：与 Bash 及 `parseShell` 的 heredoc 跳过规则相同——同一行的多个 heredoc 按出现顺序排队，从该行之后逐行读取，到与定界符相同的行为止；`<<-` 先去掉行首制表符再比较。实现可复用 Cursor 运行时 `grsTokenize` 已有的正文读取。
2. **接收方**：带该 heredoc 的段（接收正文的命令），以及其后以 `|` 相连的同一管道各段（`parseShell` 段的 `sep` 为 `|` 表示与前一段相连）。以换行、`;`、`&&`、`||`、`&` 与该管道分隔的其他段不是接收方。
3. **正文可能由 shell 执行**：接收方中任一段的命令词为 `sh`、`bash`、`zsh`、`dash`、`ksh`、`fish`、`eval`、`source`、`.`。接收方无法确定时同样按可能由 shell 执行处理：
   - 接收方中任一段的命令词含变量或通配、缺失，或为会把参数当命令执行的包装命令（`env`、`sudo`、`doas`、`exec`、`command`、`builtin`、`nohup`、`time`、`timeout`、`nice`、`xargs`）；
   - 带该 heredoc 的段位于命令替换或子 shell 内部。
4. 某个 heredoc 满足下列任一条件即 (b) 成立：
   - 定界符未加引号（`parseShell` 标定界符词 `quoted` 为假，含 `<<EOF` 与 `<<\EOF`），且它自己的正文含 `$(` 或反引号——正文可能被宿主 shell 执行命令替换；
   - 它的正文可能由 shell 执行（第 3 项），且它自己的正文命中修复前的 ` > ` 或 ` >> ` 文本模式。

   两项都只看该 heredoc 自己的正文；其他 heredoc 的正文与正文之外的命令文本不参与匹配。
5. 不满足 (b) 的正文按字面数据处理，其中的比较符不贡献信号，例如：引号定界符且交给非 shell 命令的正文；未引号定界符但自身不含 `$(` 与反引号、且交给非 shell 命令的正文；交给 shell、但自身既不含 ` > ` / ` >> ` 文本、也不属于第 4 项第一种情形的正文。

**(c) 其余写入模式**：`SHELL_WRITE_PATTERNS` 去掉 ` > `、` >> ` 两项后，照旧按整条命令文本匹配，含 heredoc 正文（如 `writeFileSync`、`mkdirSync`、`sed -i`、`| tee`）。

### 2.128.4 目标的解析基准

- **命令执行目录**只取 hook 输入的 `cwd`（非空字符串）。`cwd` 缺失时执行目录无法确定；`workspace_roots` 只用于既有的项目根定位，不作为执行目录——同一工作区可以从项目根或提案子目录启动命令，只给工作区根的事件无法区分二者。
- **有效工作目录**：从执行目录出发，按 `writeTargets` 的规则推进——命令中的 `cd` 段改变其后相对目标的基准；`cd` 的参数无法确定（含变量、`-` 等）后，其后的相对目标无法确定。
- **归类**：每个输出重定向目标归入三类之一：
  - **项目内**：可确定、解析为绝对路径后（与项目根同按 realpath 比较）位于项目根之内；
  - **项目根之外**：可确定且位于项目根之外，含 `/dev/null`；
  - **无法确定**：目标含变量、命令替换、通配或 `~`；或目标为相对路径而执行目录、有效工作目录无法确定。
- 绝对路径目标不受执行目录影响。
- 项目根定位不变：`cwd`，否则 `workspace_roots` 第一项，否则进程目录，向上查找 `logos/logos.config.json`。

### 2.128.5 判定顺序

| 步骤 | 条件 | 结论 |
|---|---|---|
| ① | 命中安全白名单；或项目为 initial 生命周期 | 放行（不变） |
| ② | 存在项目内目标，且其中任一按提案范围判定（`decidePathScope`）不允许 | 拒绝，原因中的目标路径为该目标（相对项目根） |
| ③ | 存在无法确定的输出重定向目标，或 (b) 成立 | 既有阶段规则：`writing` / `ready-to-delta` / `delta-writing` / `ready-to-merge` 拒绝，其他阶段放行 |
| ④ | 存在项目内目标（此时都已允许） | 放行；与修复前「有重定向目标时只判重定向」相同，不因同一命令中的 (c) 改变结论 |
| ⑤ | 只有 (c) | 既有阶段规则 |
| ⑥ | 没有任何写入信号，或只有项目根之外的目标 | 放行 |

- 项目根之外的目标不判定，依据 `spec/pretooluse-guard.md`「管辖边界（项目根之外路径放行，规范性）」。
- 拒绝时输出格式、退出码与原因字段（active change、proposal_step、允许范围、目标路径、下一步动作）不变。
- 放行时，git 判据生效且命令非只读时照常调用引擎 `snapshot`（不变）。

示例（本仓、活跃提案 `<slug>` 处于 `ready-to-delta`，`cwd` 为项目根，未特别说明时）：

| 命令 | 结论 | 依据 |
|---|---|---|
| 上文 #33 原例 | 放行 | 无输出重定向；引号定界符正文交给 `python3`，(b) 不成立；(c) 不命中 |
| 原例后另起一行 `bash --version` | 放行 | `bash --version` 不是该 heredoc 的接收方 |
| `python3 - <<'PY'`（正文 `print(2 > 1)`）后接 `bash <<'SH'`（正文 `:`） | 放行 | 交给 bash 的正文自身不含 ` > `；Python 正文不参与 |
| `python3 gen.py "a > b"` | 放行 | 引号内的 `>` 不是重定向 |
| 原例的定界符行改为 `python3 - <<'EOF' > logos/changes/<slug>/tasks.md` | 放行 | 项目内目标为当前提案 `tasks.md`，plan 阶段允许 |
| 同上，`cwd` 为 `logos/changes/<slug>`，目标写作相对的 `tasks.md` | 放行 | 以执行目录解析为当前提案 `tasks.md` |
| 同上，`cwd` 缺失、只有 `workspace_roots` | 拒绝 | 相对目标无法确定，③ 阶段规则 |
| `python3 gen.py >src/x`、`python3 gen.py > logos/changes/<slug>/tasks.md 2> src/x` | 拒绝 | `src/x` 为项目内目标且不在 plan 阶段范围 |
| `python3 gen.py > /tmp/out 2>/dev/null` | 放行 | 只有项目根之外的目标 |
| `python3 - <<'EOF' \| bash`（正文 `print("echo x > src/a")`）、`bash <<'EOF'`（正文 `echo x > src/a`） | 拒绝 | 正文交给 shell 且含 ` > `，③ |
| `python3 - <<EOF`（正文含 `$(date > src/z)`） | 拒绝 | 未引号定界符且正文含 `$(`，③ |
| `node - <<'EOF'`（正文 `require('fs').writeFileSync('a', 'b')`） | 拒绝 | (c) 命中 `writeFileSync`，⑤ |
| `echo x > src/a`、`cat <<'EOF' \| bash`（正文 `echo x > src/a`）、`cd $D && python3 gen.py > tasks.md` | 放行 | 以 `echo `、`cat `、`cd ` 开头，命中安全白名单直接返回，不进入 ②～⑥（① 不变） |

同样的命令在 `coding` 等实现阶段：② 仍按提案范围判定项目内目标（实现阶段范围宽，通常允许），③、⑤ 放行。

### 2.128.6 引擎不可用时的兼容回退

- **适用**：引擎找不到、加载失败，或 `parseShell` / `writeTargets` 抛出异常。
- **结论**：`decideShellLegacy` 与修复前逐字相同——` > ` / ` >> ` 文本信号；`/ >{1,2} *([^ ]+)/` 取第一个目标，并以项目根为基准解析。
- **该分支保留修复前的全部已知缺口**：
  - #33 原例仍被误拦；
  - 只判第一个重定向目标；
  - 不识别不带空格的重定向；
  - 不考虑执行目录与 `cd`；
  - 项目根之外的目标被拒。
- 它的覆盖面可能小于解析器路径，**不承诺「只会多拦」**。
- 拒绝原因同样按修复前取值：有活跃提案时不附 `openlogos sync` 补齐提示；该提示只在无活跃提案的非 git 回落中追加，不变。

### 2.128.7 已知限制

- 非 shell 解释器在脚本内部构造的写入，不再因正文偶然含 ` > ` 而被拦，如 Python 的 `os.system("echo x > f")`。这与解释器执行脚本文件（`python3 gen.py`）时脚本内部的写入一样，修复前也只在正文碰巧含 ` > ` 时被拦（`open(f, 'w')` 本就放行），并非事前轻判的有效覆盖。
- (b) 对「正文可能由 shell 执行」按命令词判断：`python3 -c 'import os; os.system(...)'` 这类经解释器再调用 shell 的写法不在识别范围内。
- 同一命令中可确定的重定向目标都被允许时放行，不再看其他写入模式（④，修复前即如此）；混合写命令的阶段策略另行讨论，不在本节范围。
- 安全白名单命令（以 `echo `、`cat `、`cd ` 等开头）不经本节判定（①，修复前即如此）：`cat <<'EOF' | bash` 的正文、`cd … && … > 目标` 的重定向都不会被识别。

### 2.128.8 实现与测试位置

| 内容 | 实现 | 测试 |
|---|---|---|
| 解析器路径与写入信号 (a)(b)(c) | `plugin-cursor/hooks/runtime.cjs` 的 `decideShellLegacy`（新增解析器路径选项）、`decideShell` 活跃提案分支（传入 hook 输入的 `cwd`） | UT-S09-592～596 |
| 执行目录与目标归类 | 同上；复用共享引擎 `parseShell` / `writeTargets`（只调用、不修改） | UT-S09-597 |
| 引擎不可用的兼容回退 | 同上；旧版（0.16.47）输出固化为基线夹具 `cli/test/fixtures/cursor-redirect-baseline-0.16.47.json`，由 `cli/test/fixtures/gen-cursor-redirect-baseline.mjs` 在具备该提交的检出中生成 | UT-S09-598 |
| 不适用范围逐条不变 | 同上；对照同一基线夹具 | UT-S09-599 |
| 端到端 hook 入口 | 同上 | ST-S09-229 |
| 安装态 | 随包 `cursor-plugin-template/hooks/runtime.cjs`，经 `openlogos sync` 部署为 `.cursor/hooks/openlogos-runtime.cjs` | SMOKE-core-460～461 |
