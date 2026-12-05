# 变更提案：cursor-heredoc-redirect-parse

> module: core | created: 2026-12-05
> 来源需求：openlogos #33 v0

## 变更原因
来源：Team 需求池 openlogos #33，由 guard-readonly-registry-access（Team #30）提案评审 proposal-r1 F1 发现，当时不在该提案范围内，功能规格 §2.126.5「已知限制」已登记由 #33 跟踪。

**现象**：Cursor 的 `beforeShellExecution` 在有活跃提案时，把 heredoc 喂给解释器的脚本正文里的比较符当作 shell 重定向。以本仓 `ready-to-delta` 阶段复现：

```
python3 - <<'EOF'
label = "x"
print(len(label) > 0)
EOF
```

脚本没有任何文件操作，共享 Bash 解析器（`plugin/bin/guard-post-check.cjs` 的 `parseShell` / `writeTargets`）对它解析出的写入目标为空列表；Cursor 却返回 `deny`，拒绝理由中的「目标路径」以 `0)` 开头。

**病灶**（`plugin-cursor/hooks/runtime.cjs`）：
- `decideShell` 在有活跃提案时必经 `decideShellLegacy`（第 1625～1631 行）。
- `decideShellLegacy` 先以文本模式 `SHELL_WRITE_PATTERNS`（第 389 行，含 `/ > /`、`/ >> /`）判断是否写入，再用正则 `/ >{1,2} *([^ ]+)/`（第 897 行）从整段命令文本里取「重定向目标」。这两步都不区分 heredoc 正文、引号内文字与真正的 shell 重定向，于是 `0)` 被当成目标路径交给提案范围判定，plan / delta 阶段必然拒绝。
- 同一正则只取第一个匹配：`python3 gen.py > deltas/ok.md 2> src/x` 这类命令的第二个目标不被判定；而 `python3 gen.py >src/x`（不带空格）又完全不进入重定向判定。以上都只针对未命中安全白名单的命令：`echo`、`cat` 等白名单命令在 `decideShellLegacy` 第 888～889 行先行放行，不进入写入判定，本提案不改变这一优先级（见 C04 ①）。
- 判定以项目根为基准解析相对目标（`resolveCandidate` 第 611 行），而 hook 输入带有命令的执行目录 `cwd`（`run` 第 1902 行只用它定位项目根），命令中 `cd` 切换目录也不被考虑。

Claude Code 一侧在有活跃提案时对 Bash 照常放行（`plugin/bin/guard-check` 第 3048～3056 行），不受此问题影响；只有 Cursor 会误拦。

## 最小实现论证

> S35/S09：本段**不进 canonical 必填章节**——缺段、未填、占位残留三者均不触发任何检查。
> 它是自律提示，作用在设计发生**之前**；事后的规模信号由 change-lint 的观测 warning 承担。

- 先检索既有机制：
  - 共享 Bash 解析器 `parseShell` 已区分词、重定向与 heredoc 正文，输出每段的 `redirects`（含命令替换内部段），并标出目标是否含变量等无法确定的成分。Cursor 已经通过 `findEnginePath` 加载同一引擎（git 判据、登记表识别都在用），本次直接复用，不新写记号化。实测：上例解析出的输出重定向为空；`python3 - <<'EOF' > out.txt` 只解析出外层 `out.txt`；`echo "a > b"` 无重定向；`echo $(cat x > y)` 解析出命令替换内的 `y`。
  - 共享引擎的 `writeTargets` 已有有效工作目录处理：`cd` 段推进基准，基准无法确定时其后的相对目标不给出（proposal-r1 F4）。本次以命令执行目录为起点复用它，不另写目录推进逻辑。
  - 解析器为 heredoc 定界符的词标出是否带引号（`quoted`）：`<<'EOF'`、`<<"EOF"` 为真，`<<EOF`、`<<\EOF` 为假（proposal-r1 F2）。据此区分正文是否可能被宿主 shell 展开。
  - 提案范围判定 `decidePathScope` 与各阶段规则不变，只换「重定向信号与目标从哪里来」；同一命令中其他写入模式与重定向并存时的既有处理也不变（proposal-r1 F1）。
  - 项目根之外的写入不归 guard 管辖：根规范 §管辖边界（项目根之外路径放行，规范性）已有此规定，本次让 Cursor 的重定向判定遵守它，不另立规则。
- 为什么不能更小：
  - 只把正则改成「跳过 heredoc 正文」：正文里的 ` > ` 仍会命中 `SHELL_WRITE_PATTERNS`，没有重定向目标时落到阶段规则，`ready-to-delta` 照样拒绝，F1 的原例仍被拦。所以「是否有重定向」这个写入信号本身也要改由解析器给出。
  - 改由解析器给出重定向后，`2>/dev/null` 这类原来不命中 ` > ` 的写法会成为重定向；不同时处理项目根之外的目标，就会在 plan / delta 阶段新增误拦。所以管辖边界必须一并处理。
  - 目标改为区分项目内外后，相对目标必须有正确的执行目录基准，否则从子目录启动的命令会把项目内外判反（proposal-r1 F4）。
- 本提案主动砍掉的：
  - 不改同一命令中「有重定向」与其他写入模式并存时的处理（proposal-r1 F1）：修复前，可确定的重定向目标都被允许时即放行、不再看其他写入模式；本次保持。这是与 #33 无关的独立策略问题。
  - 不改安全白名单优先（proposal-r1 F3）：`spec/pretooluse-guard.md`「Windows shell 输入的判定顺序」明确非 win32 的 Cursor 输入维持白名单先判；`echo x > src/a` 这类白名单命令在 plan 阶段放行是既有行为，不在本次范围。
  - 不改无活跃提案时的非 git 回落判定：那里 Claude Code 对「heredoc 中出现写入模式」本就按解析不出阻断（`_bash_write_anywhere`），两宿主一致，改了反而不一致。
  - 不改 Windows（PowerShell）分支 `decideWindowsShell`：它有自己的记号规则，#33 不涉及。
  - 不把解释器正文当作只读：`writeFileSync`、`mkdirSync`、`sed -i`、`| tee` 等写入模式出现在 heredoc 正文中，仍按既有文本规则视为写入，不尝试分析脚本语义。正文交给 shell 执行、或可能被宿主 shell 展开时，正文里的 ` > ` 仍算写入信号（C03）。非 shell 解释器在脚本内部构造的写入（如 Python 的 `os.system("… > f")`）不再因正文偶然含 ` > ` 而被拦：这类写入与解释器执行脚本文件（`python3 gen.py`）时脚本内部的写入一样，修复前也只在正文碰巧含 ` > ` 时被拦（`open(f, 'w')` 本就放行），并非事前轻判的有效覆盖。§2.128 将其如实列为已知限制。
  - 不让 Cursor 在活跃提案下像 Claude Code 那样整体放行 Bash：提案期按阶段收窄写入范围是 Cursor 既有设计，不在本次讨论范围。
  - 不改 Qoder、WorkBuddy、ZCode 运行时：它们的 shell 判定结构不同，没有这条正则。

## 变更类型
设计级 + 代码级（Cursor `beforeShellExecution` 在活跃提案下的写入判定规则写入功能规格、S09 场景与根规范；修复 `plugin-cursor/hooks/runtime.cjs`）

## 变更范围
- 影响的需求文档：无
- 影响的功能规格：`core-01-feature-specs.md` — 新增一节「Cursor 活跃提案下的 shell 重定向识别（cursor-heredoc-redirect-parse）」（§2.128）；修订 §2.126.5「已知限制」中由 #33 跟踪的一条，改为指向新节
- 影响的业务场景：`core-S09-change-management.md` — 新增一节「S09 Cursor 活跃提案下的 shell 重定向识别」，异常分支编号自 EX-9.95 起
- 影响的 API：无
- 影响的 DB 表：无
- 影响的编排测试：无
- 影响的方法论规范：`spec/pretooluse-guard.md`「Cursor hooks 部分强度门禁适配合同 > 事件字段归一化」— `beforeShellExecution` 一条补写有活跃提案时的判定：安全白名单仍先判；重定向由共享 Bash 解析器识别、以命令执行目录为基准解析、项目根之外的目标不判定；可能被展开或交给 shell 的 heredoc 正文仍算写入信号；其余写入模式与阶段规则不变；引擎不可用时保持修复前结论
- 影响的测试规格：`core-S09-test-cases.md`（UT-S09-592 起、ST-S09-229 起）、安装态 smoke（SMOKE-core-460 起）
- 影响的部署方案：`core-01-deployment-plan.md` — 新增 0.16.48 本机测试环境发布
- 影响的代码：`plugin-cursor/hooks/runtime.cjs`（`decideShellLegacy` 增加活跃提案下的解析器路径，`decideShell` 活跃提案分支启用它并传入 hook 输入的执行目录）；Cursor 运行时测试（`cli/test/` 下新增 S09 测试文件，含引擎可用与缺失两种夹具）；随包副本与 `cli/asset-manifest.json`（经随包资产生成步骤重建）；升版 0.16.48 与 CHANGELOG；安装态 smoke runner。共享引擎 `plugin/bin/guard-post-check.cjs` 只调用、不修改

## 部署影响
- 是否需要部署：是
- 部署原因：Cursor 运行时随全局包分发，各项目 `openlogos sync` 后才换上新的 `.cursor/hooks/openlogos-runtime.cjs`；本仓登记表配置了提案默认环境 test，按 D16 默认部署
- 影响环境：test
- 是否涉及数据迁移：否
- 是否需要回滚预案：是（`openlogos deploy --env test --rollback` 回到部署前的 `previous_ref`）
- 是否需要 smoke：是

## UI/UX 变更声明

```yaml
ui_impact: false            # 本次是否触及界面（GUI 项目才有意义）
design_system_mode: generated   # generated | fallback（fallback 时须填 design_system_fallback_reason）
design_system_fallback_reason: ""
pages: []                   # 每项 {id, prototype: core-NN-<slug>.html, description}
```

## 决策澄清

```yaml
schema: openlogos/clarification@1
mode: adaptive
status: complete
impacts:
  data:
    status: none
    reason: "只改 Cursor 运行时的事前判定，不读写任何项目数据"
  compatibility:
    status: none
    reason: "只影响 Cursor、有活跃提案、非 win32、未命中安全白名单、事后检查引擎可用的 beforeShellExecution。放行变化限于原本误拦的形态：引号定界符 heredoc 交给非 shell 解释器的正文、引号内的 >、项目根之外的目标；新增拦截的只有 plan / delta 阶段写向提案范围外项目文件的重定向（不带空格的 >file、第二个目标、相对执行目录解析后落在范围外的目标），它们按既有阶段规则本就不允许写入。同一命令中重定向与其他写入模式并存时的处理、实现阶段结论、无活跃提案的回落判定、Windows 分支、引擎不可用时的结论都不变"
  security_privacy:
    status: none
    reason: "项目内的提案范围收窄与 guard 自有状态保护不变；项目根之外不归 guard 管辖是根规范 §管辖边界 的既有规定；可能被宿主 shell 展开或交给 shell 执行的 heredoc 正文仍按写入信号处理（C03）；目标或执行目录无法确定时按既有阶段规则判定（C04）。唯一放宽的是非 shell 解释器正文中偶然出现的 > 不再作为写入信号，该覆盖本就不成立（同类的 open(f, 'w') 修复前即放行），在 §2.128 列为已知限制"
  public_release:
    status: none
    reason: "只部署到本机 test，不 npm publish、不打 tag、不发 GitHub Release"
  external_commitment:
    status: none
    reason: "不改命令参数、hook 输出格式与退出码"
decisions:
  - id: C01
    category: deployment
    source: policy
    choice: "部署到 test（登记表 proposal_default_env），按通用方案 scripts/deploy-local.mjs 本机全局安装 0.16.48；回滚以部署后 data.previous_ref 执行 openlogos deploy --env test --rollback；smoke 以 openlogos smoke --env test 经 scripts/run-smoke.js 取证"
    reason: "env show test：deploy.mode=script、deploy.script=scripts/deploy-local.mjs；当前版本 b011bfd7（0.16.47）非 null，可回滚；未配置 require_approval / promote_from / require_release_pass；smoke 有默认 dispatcher scripts/run-smoke.js。四项均有已合并依据"
unresolved: []
defaults:
  - id: C02
    category: architecture
    choice: "只在 decideShell 的「有活跃提案」分支、平台非 win32 时启用解析器路径：decideShellLegacy 增加选项，由该分支传入。无活跃提案的非 git 回落、initial 生命周期与 win32 仍走原逻辑"
    reason: "#33 只发生在活跃提案下；无提案回落与 Claude Code 的保守口径一致，不应借此放宽"
  - id: C03
    category: architecture
    choice: "解析器路径下的写入信号分三类（proposal-r1 F2 后修订）：(a) 输出重定向——共享 Bash 解析器 parseShell 的全部段（含命令替换内部段）中 out 为真的重定向；heredoc 正文与引号内文字不产生输出重定向。(b) 不能按字面忽略的 heredoc 正文——逐个 heredoc 判定，接收方与可疑文本绑定到同一份正文（proposal-r3 F2 后修订）。每个 heredoc 的正文按 Bash 与 parseShell 的 skipHeredocs 同一规则界定：同一行的多个 heredoc 按出现顺序排队，从该行之后逐行读取，到与定界符相同的行为止（<<- 先去掉行首制表符再比较）；实现可复用 Cursor 运行时 grsTokenize 已有的正文读取。某个 heredoc 满足任一条件即 (b) 成立：其定界符未加引号（parseShell 标 quoted 为假，含 <<EOF 与 <<\\EOF）且它自己的正文含 $( 或反引号（正文可能被宿主 shell 执行命令替换）；或它的正文可能由 shell 执行，且它自己的正文命中修复前的 / > / 或 / >> / 文本模式（proposal-r2 F2：按该 heredoc 的实际接收方判断，不看无关命令段）。其他 heredoc 的正文与正文之外的命令文本不参与这两项匹配。接收方按 parseShell 的段结构确定：带该 heredoc 的段（接收正文的命令）及其后以 | 相连的同一管道各段（经管道接收正文的命令；段的 sep 为 | 表示与前一段相连）。其中任一段的命令词为 sh、bash、zsh、dash、ksh、fish、eval、source、.，即正文可能由 shell 执行。接收方无法确定时同样按可能由 shell 执行处理：上述任一段的命令词含变量或通配、缺失，或为会把参数当命令执行的包装命令（env、sudo、doas、exec、command、builtin、nohup、time、timeout、nice、xargs）；带该 heredoc 的段位于命令替换或子 shell 内部（nested）。以换行、;、&&、|| 等与该管道分隔的其他段（如结束标记之后另起一行的 bash --version）不是接收方。(b) 成立时视为目标无法确定的写入信号。(c) 其余写入模式——SHELL_WRITE_PATTERNS 去掉 / > /、/ >> / 两项后，照旧按整条命令文本匹配（含 heredoc 正文）。不满足 (b) 的 heredoc 正文按字面数据处理，正文中的比较符不贡献信号：如引号定界符且交给非 shell 命令的正文、未引号定界符但自身不含 $( 与反引号且交给非 shell 命令的正文、交给 shell 但自身既不含 / > / 与 / >> / 文本、也不属于「未引号定界符且含 $( 或反引号」的正文"
    reason: "proposal-r3 F2：可疑文本若在整条命令中匹配，python3 - <<'PY' 正文的 2 > 1 会被归到后一段 bash <<'SH' 的空操作正文，两段分别判定都没有写入信号却整条被拒；故两项条件都只看该 heredoc 自己的正文。proposal-r2 F2：以「任一段为 shell 命令词」判断会让结束标记后另起一行的 bash --version 把交给 Python 的引号定界符正文判成写入，接收方须按带 heredoc 的段及其管道确定。proposal-r1 F2：parseShell 的 skipHeredocs 对所有 heredoc 正文同样跳过，解析结果为空不能证明未引号正文中没有宿主侧命令替换；正文交给 shell 时其中的 > 就是真重定向。只换目标来源而保留 / > / 文本信号，#33 原例在 ready-to-delta 仍会被阶段规则拒绝"
  - id: C04
    category: architecture
    choice: "解析器路径的判定顺序（proposal-r1 F1、F3 后修订）：① 安全白名单与 initial 判定照旧在前，命中白名单的命令不进入以下判定（与根规范「非 win32 维持白名单先判」一致）；② 项目内可确定的输出重定向目标逐个按 decidePathScope 判定，任一不允许即 deny；项目根之外的目标（含 /dev/null）不判定（根规范 §管辖边界）；③ 存在目标无法确定的输出重定向（目标含变量、通配或 ~，或相对目标的执行目录无法确定，见 C06），或 (b) 成立，进入既有阶段规则：writing / ready-to-delta / delta-writing / ready-to-merge 拒绝，其他阶段放行；④ 存在项目内可确定的输出重定向目标（此时都已允许）→ allow，与修复前「有重定向目标时只判重定向」相同，不因同一命令中的 (c) 改变结论；⑤ 只有 (c) → 既有阶段规则；⑥ 没有任何写入信号，或只有项目根之外的重定向 → allow"
    reason: "proposal-r1 F1：保留其他写入信号及其既有阶段规则，只替换重定向信号与目标的来源，混合写命令策略不在本次修改。旧正则只取第一个匹配，换成解析器来源后逐个判定全部目标是来源替换的自然结果。proposal-r1 F3：白名单优先保持不变，逐目标判定只对进入写入判定的命令成立"
  - id: C05
    category: compatibility
    choice: "兼容回退合同（proposal-r1 F5 后修订）：引擎找不到、加载失败或 parseShell / writeTargets 抛出异常时，decideShellLegacy 的结论与修复前逐字相同（/ > /、/ >> / 文本信号，/ >{1,2} *([^ ]+)/ 取第一个目标并以项目根为基准解析）。该分支保留修复前的全部已知缺口：#33 原例仍被误拦；只判第一个重定向目标；不识别不带空格的重定向；不考虑执行目录与 cd；项目根之外的目标被拒。它的覆盖面可能小于解析器路径，不作「只会多拦」的承诺。拒绝原因同样按修复前取值：有活跃提案时不附「运行 openlogos sync 补齐事后检查引擎」提示，该提示只在无活跃提案的非 git 回落中追加，不变（delta-r1 F4）"
    reason: "proposal-r1 F5：旧规则存在漏判第二个目标等缺口，回退分支不能被描述为更保守；如实写成兼容合同，以引擎可用、缺失两种夹具对照最终 hook 输出验收"
  - id: C06
    category: architecture
    choice: "相对目标的基准（proposal-r1 F4）：命令执行目录只取 hook 输入的 cwd（非空字符串）；cwd 缺失时执行目录无法确定，workspace_roots 只用于既有的项目根定位，不作为执行目录（proposal-r2 F4：同一工作区可以从项目根或提案子目录启动命令，只给工作区根的事件无法区分二者）。执行目录无法确定时，相对目标归入无法确定、按 C04 第③步走既有阶段规则；绝对路径目标照常判定。从执行目录出发，按共享引擎 writeTargets 的有效工作目录规则（cd 段推进基准；基准无法确定后，其后的相对目标无法确定）得到每个输出重定向目标的绝对路径，再与项目根（realpath）比较，归入项目内、项目根之外或无法确定三类；绝对路径目标不受执行目录影响。项目根仍按既有方式定位（cwd，否则 workspace_roots 第一项，否则进程目录，向上查找 logos/logos.config.json），不变"
    reason: "proposal-r1 F4：parseShell 只给词，resolveCandidate 默认以项目根解析相对值；从提案目录启动的命令写相对 tasks.md 时，实际目标是提案 tasks.md，以项目根解析会判成根目录文件。writeTargets 已实现 cd 推进与无法确定状态，复用即可"
```

## 验收标准
- 自动验收环境要求：无
- 平台限定用例：无（用例以 `platform` 参数直接调用 Cursor 运行时判定函数与 hook 入口，在任何宿主平台上都执行；win32 分支不变由既有用例覆盖）。用例按评审 proposal-r1 要求覆盖：纯正文比较、正文比较加外层重定向、仅有其他写入信号（F1）；#33 原例、普通未引号正文、含命令替换的未引号正文、交给 shell 的正文（F2）；#33 原例后另起一行 `bash --version`（放行）、只读 Python heredoc（正文 `print(2 > 1)`）后接 `bash <<'SH'` 空操作正文（放行，proposal-r3 F2）与 `cat <<'EOF' | bash`、`bash <<'EOF'` 正文含重定向（阶段规则）对照（proposal-r2 F2）；命中与未命中白名单的最终 hook 结论（F3）；从提案子目录启动、命令内 cd、执行目录无法确定（F4）；「有工作区根、无 cwd」与「cwd 为提案子目录」两组输入写相对 `tasks.md` 的对照（proposal-r2 F4）；引擎可用与缺失两种夹具对照（F5）。只断言 hook 决策，不执行脚本内容
- 需要人参与的验收：无（真实 Cursor 宿主中的复现不作为本次验收条件；安装态 smoke 以全局 sync 部署的 `.cursor/hooks/openlogos-runtime.cjs` 按 hook 输入调用取证）

## 受影响场景

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending（未评估）| assessed（已逐个评估）| unknown（无法评估）
shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例
scenarios:
  - id: S09
    reason: "Cursor beforeShellExecution 在活跃提案下的写入判定改由共享 Bash 解析器识别重定向；S09 场景文档与测试规格新增该判定的异常分支与用例"
```

## 变更概述
Cursor 在有活跃提案时（非 Windows、事后检查引擎可用），未命中安全白名单的 shell 命令里的重定向改由共享 Bash 解析器识别（C02、C03）：引号定界符 heredoc 交给非 shell 解释器的正文、引号里的 `>` 不再被当作重定向，#33 的只读解释器脚本在 plan / delta 阶段放行。正文可能被宿主 shell 展开（未引号定界符且含 `$(` 或反引号）或由该 heredoc 的接收方（带它的命令及其管道下游）交给 shell 执行时，仍按写入信号走阶段规则；这两项都只看该 heredoc 自己的正文，与它无关的其他命令段和其他 heredoc 正文不影响判定。输出重定向目标以 hook 输入的 `cwd` 为基准、按 `cd` 推进后逐个判定（只给工作区根、不给 `cwd` 时相对目标视为无法确定），项目根之外的目标按根规范不判定；目标或执行目录无法确定时走阶段规则（C04、C06）。同一命令中重定向与其他写入模式并存时的处理、`writeFileSync`、`sed -i` 等其他写入模式的判定都不变；引擎不可用时结论与修复前相同，包括其已知缺口（C05）。

无活跃提案的回落判定、Windows 分支、安全白名单优先、Claude Code 及其他宿主都不变。功能规格新增 §2.128，S09 场景、根规范 `spec/pretooluse-guard.md` 的 Cursor 适配合同同步写明；§2.126.5 中由 #33 跟踪的已知限制改为指向新节。

升版 0.16.48 并部署到本机 test，安装态 smoke 用全局 sync 部署的 Cursor 运行时验证 #33 原例放行、写向提案范围外的重定向仍被拒绝。
