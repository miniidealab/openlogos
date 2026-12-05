## ADDED — S09 Cursor 活跃提案下的 shell 重定向识别测试（cursor-heredoc-redirect-parse）

> 覆盖场景 `core-S09-change-management.md`「S09 Cursor 活跃提案下的 shell 重定向识别（cursor-heredoc-redirect-parse）」Step 1～12、EX-9.95～EX-9.100；功能规格 §2.128；`spec/pretooluse-guard.md`「Cursor hooks 部分强度门禁适配合同 > 事件字段归一化」；Team openlogos #33；提案决策 C02～C06。测试代码写入 OpenLogos reporter，`scenario_id="S09"`。
>
> **夹具 CR**：`mktemp -d` 一次性 launched git 项目，沿用 `cli/test/s09-guard-vcs-fixtures.ts` 的 `G-repo`（含 `src/`）；活跃提案 `x-change`（`logos/.openlogos-guard` 指向它），按用例构造 `proposal_step` 为 `writing`、`ready-to-delta`、`delta-writing`、`ready-to-merge`、`coding` 之一，并以运行时 `readSessionState` 读回核对。引擎用仓库内 `plugin/bin/guard-post-check.cjs`（运行时的源码布局回落）。
>
> **判定入口**：除特别说明外，以 `plugin-cursor/hooks/runtime.cjs` 导出的完整入口 `run('shell', <hook JSON>, …, { platform: 'darwin' })` 取 `beforeShellExecution` 的最终输出。hook JSON 含 `hook_event_name: "beforeShellExecution"`、`command`、`workspace_roots: [<项目根>]`；`cwd` 默认等于项目根，F4 类用例按需改写或省略。「放行」指 `permission === 'allow'`、退出码 0；「拒绝」指 `permission === 'deny'`、退出码 2，原因含 active change、proposal_step 与目标路径。
>
> **阶段规则**指：`writing` / `ready-to-delta` / `delta-writing` / `ready-to-merge` 拒绝，`coding` 放行。**plan 阶段**指 `writing` 与 `ready-to-delta`。
>
> **基线夹具（旧版对照）**：受版本控制的 `cli/test/fixtures/cursor-redirect-baseline-0.16.47.json`，记录提交 `b011bfd7f6b27f7adfabdca83a9421f83dfb0a3f`（0.16.47）的 Cursor 运行时对本节固定输入集的最终输出（delta-r1 F5）。
> - 每条记录的键为「用例臂标识」（如 `UT-S09-592/ready-to-delta/①`），值为 `permission`、退出码与原因文本；原因文本中的项目根绝对路径替换为 `<ROOT>`。
> - 文件顶层带 `baseline_commit`（上述完整提交号）与 `inputs_sha256`（固定输入集的摘要）。
> - 由随代码提交的生成脚本 `cli/test/fixtures/gen-cursor-redirect-baseline.mjs` 写出。该脚本只在具备该提交的本地检出中手工运行：以 `git show` 取出该提交的 `plugin-cursor/hooks/runtime.cjs` 与 `plugin/bin/guard-post-check.cjs`，并置于夹具外的临时目录（屏蔽源码布局回落），按同一入口调用。
> - 日常回归（含 CI 与 Windows 回归的浅检出）只读取夹具，不执行 `git show`、不需要历史对象。测试先断言夹具的 `baseline_commit` 等于上述提交号，`inputs_sha256` 等于测试中固定输入集的摘要；不一致即判失败，并提示重新生成夹具。下文「旧版对照」均指此夹具中的对应记录。
>
> **白名单**：除 UT-S09-596 外，各用例的输入都不命中 `SHELL_SAFE_PATTERNS`（不以 `cat `、`cd `、`echo ` 等开头），确保进入解析器路径（delta-r1 F1）；白名单直接放行的输入只在 UT-S09-596 中断言。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-592 | 只读 heredoc 与引号内 `>` 放行（#33 原例） | EX-9.95、§2.128.3、§2.128.5 ⑥ | 夹具 CR，依次取 `writing`、`ready-to-delta`、`delta-writing`、`ready-to-merge` | 命令：① #33 原例 `python3 - <<'EOF'` / `label = "x"` / `print(len(label) > 0)` / `EOF`；② `python3 gen.py "a > b"`；③ 同 ① 但定界符为 `<<"EOF"` | 每个阶段三条均放行；对照：旧版对照在 `ready-to-delta` 对 ① 拒绝且原因中的目标以 `0)` 开头 |
| UT-S09-593 | 输出重定向目标逐个判定 | EX-9.96、EX-9.99、§2.128.5 ②④⑥ | 夹具 CR，`ready-to-delta` | ① `python3 - <<'EOF' > logos/changes/x-change/tasks.md`（正文同原例）；② `python3 gen.py >src/x`；③ `python3 gen.py > logos/changes/x-change/tasks.md 2> src/x`；④ `python3 - <<'EOF' > src/x.txt`（正文同原例）；⑤ `python3 gen.py "$(cat a > src/y)"`；⑥ `python3 gen.py > /tmp/out 2>/dev/null` | ① 放行；② ③ ④ ⑤ 拒绝，原因中的目标路径分别为 `src/x`、`src/x`、`src/x.txt`、`src/y`；⑥ 放行 |
| UT-S09-594 | 写入信号组合：只替换重定向来源，混合写命令处理不变 | §2.128.5 ④⑤、提案决策 C04（proposal-r1 F1） | 夹具 CR，`ready-to-delta`、`delta-writing`、`coding` | ① 纯正文比较（#33 原例）；② 正文比较加外层重定向：原例定界符行加 `> logos/changes/x-change/tasks.md`；③ 仅有其他写入信号：`node - <<'EOF'` / `require('fs').writeFileSync('a', 'b')` / `EOF`；④ 混合：`sed -i s/a/b/ src/a.js > logos/changes/x-change/deltas/n.md` | ① 三个阶段放行；② 三个阶段放行（提案 `tasks.md` 在三个阶段都在允许范围内）；③ `ready-to-delta`、`delta-writing` 拒绝，`coding` 放行；④ `delta-writing` 放行，结论与旧版对照相同 |
| UT-S09-595 | heredoc 正文能否按字面忽略（接收方与可疑文本绑定同一正文） | EX-9.95、EX-9.97、§2.128.3 (b) | 夹具 CR，`ready-to-delta` 与 `coding` | ① `python3 - <<EOF`，正文 `print(1 > 0)`（未引号定界符、无 `$(`）；② `python3 - <<EOF`，正文 `` x = "`date`" `` 与 `$(date > src/z)` 两臂；③ `python3 - <<\EOF`，正文 `$(date)`；④ `python3 - <<'EOF' \| bash`，正文 `print("echo x > src/a")`（经管道交给 bash）；⑤ `bash <<'EOF'`，正文 `echo x > src/a`；⑥ #33 原例后另起一行 `bash --version`；⑦ `python3 - <<'PY'`（正文 `print(2 > 1)`）后另起一行 `bash <<'SH'`（正文 `:`）；⑧ `sudo python3 - <<'EOF'`，正文同原例；⑨ 命令替换内的 heredoc：`python3 run.py "$(python3 - <<'EOF'`、正文 `print(1 > 0)`、`EOF`、`)"` 四行（带 heredoc 的段在命令替换内部，接收方无法确定）；⑩ `python3 - <<'EOF' \| bash`，正文 `print("ls")` | `ready-to-delta`：① ⑥ ⑦ ⑩ 放行；② 两臂 ③ ④ ⑤ ⑧ ⑨ 拒绝。`coding`：全部放行。各条只断言最终 hook 决策，不执行脚本内容 |
| UT-S09-596 | 安全白名单优先不变 | §2.128.2、提案决策 C04 ①（proposal-r1 F3） | 夹具 CR，`ready-to-delta` | ① `echo x > src/a`；② `cat <<'EOF' > src/a`（正文 `x`）；③ `cat <<'EOF' \| bash`（正文 `echo x > src/a`）；④ `cd $D && python3 gen.py > tasks.md`；⑤ `python3 gen.py > src/a` | ① ～ ④ 放行（命中白名单直接返回，不进入解析器路径；与旧版对照相同）；⑤ 拒绝，目标 `src/a` |
| UT-S09-597 | 执行目录与 `cd` 决定相对目标 | EX-9.98、§2.128.4 | 夹具 CR，`ready-to-delta` | 命令 `python3 gen.py > tasks.md`：① `cwd` 为 `<根>/logos/changes/x-change`；② `cwd` 为项目根；③ 省略 `cwd`，只有 `workspace_roots`；另 ④ `cwd` 为项目根，命令 `python3 prep.py && cd logos/changes/x-change && python3 gen.py > tasks.md`（与 ② 对照：同一执行目录，`cd` 使相对目标改为提案 `tasks.md`）；⑤ `python3 prep.py && cd $D && python3 gen.py > tasks.md`；⑥ 省略 `cwd`，命令 `python3 gen.py > <根的绝对路径>/src/x`；⑦ 目标含变量 `python3 gen.py > $OUT` | ① 放行；② 拒绝，目标 `tasks.md`（根目录）；③ 拒绝（相对目标无法确定，阶段规则）；④ 放行；⑤ 拒绝（阶段规则）；⑥ 拒绝，目标 `src/x`；⑦ 拒绝（阶段规则）。①～⑦ 在 `coding` 下全部放行 |
| UT-S09-598 | 引擎不可用时与修复前逐字相同 | EX-9.100、§2.128.6、提案决策 C05（proposal-r1 F5） | 夹具 CR，`ready-to-delta`；两种夹具：引擎可用；引擎缺失（运行时副本与引擎分离放置，项目内无 `.cursor/hooks/openlogos-guard-post.cjs`，屏蔽源码布局回落）；另以注入使 `parseShell` 抛出异常 | 对 UT-S09-592～597 的全部命令，分别取本版（引擎缺失、解析异常）与旧版对照（引擎缺失）的 `run('shell', …)` 输出 | 本版引擎缺失与解析异常两种情形，每条命令的 `permission`、退出码与原因文本都与旧版对照（基线夹具中引擎缺失的记录）相同：#33 原例拒绝，原因中的目标以 `0)` 开头；有活跃提案时原因不附 `openlogos sync` 提示（delta-r1 F4）；引擎可用时的结论与 UT-S09-592～597 一致；两种夹具对同一输入的结论差异如实记录在测试输出中 |
| UT-S09-599 | 不适用范围逐条不变 | §2.128.2、提案决策 C02 | 夹具 CR 与本版之前的既有夹具：① 无活跃提案、git 判据生效；② 无活跃提案、非 git 回落；③ initial 生命周期；④ `platform: 'win32'`、有活跃提案 | 对 UT-S09-592～597 的全部命令（④ 另用其既有 PowerShell 向量），比较本版与旧版对照的 `run('shell', …)` 输出 | 四种情形下每条命令的 `permission`、退出码与原因文本都与旧版对照相同 |

### 场景测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| ST-S09-229 | 端到端：经 hook 子进程判定 #33 原例、越界重定向与提案子目录写入 | Step 1～12、EX-9.95、EX-9.96、EX-9.98 | 夹具 CR，`ready-to-delta`；把 `plugin-cursor/hooks/runtime.cjs` 与 `plugin/bin/guard-post-check.cjs` 按 `openlogos sync` 的部署布局复制为项目内 `.cursor/hooks/openlogos-runtime.cjs`、`.cursor/hooks/openlogos-guard-post.cjs` | 主臂（各平台执行，delta-r1 F3）：起一个 Node 子进程，加载该部署副本，调用其导出的 `run('shell', <stdin 原文>, <项目根>, { platform: 'darwin' })`，把返回的 `output` 以 JSON 写到 stdout，并以返回的 `exitCode` 退出；stdin 传 hook JSON。宿主入口对照臂：非 win32 宿主另以 `node .cursor/hooks/openlogos-runtime.cjs shell` 直接启动同一副本、传同样输入；win32 宿主上该臂写显式 skip（原因：直接入口取宿主平台，进入 PowerShell 分支，不在本用例范围）。两臂依次：① #33 原例（`cwd` 为项目根）；② `python3 - <<'EOF' > src/x.txt`（正文同原例）；③ `python3 - <<'EOF' > tasks.md`（正文同原例，`cwd` 为 `<根>/logos/changes/x-change`）；④ ③ 去掉 `cwd`；最后读取项目内 `src/`、`logos/changes/x-change/` 的文件列表 | 两臂结果相同：① stdout `{"permission":"allow"}`、退出码 0；② `permission` 为 deny、退出码 2，`user_message` 与 `agent_message` 含 `x-change`、`ready-to-delta` 与 `src/x.txt`；③ 放行；④ 拒绝；hook 只给结论，不执行命令，项目文件不变 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| EX-9.95 | UT-S09-592、UT-S09-595、ST-S09-229 |
| EX-9.96 | UT-S09-593、ST-S09-229 |
| EX-9.97 | UT-S09-595 |
| EX-9.98 | UT-S09-597、ST-S09-229 |
| EX-9.99 | UT-S09-593 |
| EX-9.100 | UT-S09-598 |
| §2.128.2 白名单优先与不适用范围 | UT-S09-596、UT-S09-599 |
| §2.128.5 混合写命令不变 | UT-S09-594 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台：以 `platform` 参数调用运行时，与宿主平台无关；ST-S09-229 主臂的子进程同样显式传 `platform: 'darwin'`，只有宿主入口对照臂在 win32 上写显式 skip。旧版对照只读基线夹具，浅检出可运行。写 OpenLogos reporter，测试名含对应 ID，`scenario_id="S09"`。
- 测试文件登记进 `cli/package.json` 的 `test:windows`，使 Windows 回归 job 同样执行。
- 本节的 EX-9.95～EX-9.100 指 `core-S09-change-management.md`（S09 EX 编号跨两份场景文档唯一）。
