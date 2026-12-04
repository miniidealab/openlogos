## MODIFIED — 2.105.4 托管识别封闭表（规范性）

一个 hook 对象是 OpenLogos 托管条目，当且仅当它同时满足：

1. 所在事件与分组属于托管分组：
   - PreToolUse：分组 matcher 为现行 `Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell` 或历史 `Edit|Write|Bash`；
   - SessionStart、Stop：分组无 matcher；
   - PostToolUse、PostToolUseFailure：分组内含下表本事件的完整调用即为托管分组（这两个事件的完整调用由 `node` + 引擎路径 + `check` 子命令组成，用户不会以逐字相同的完整调用另作他用）。matcher 的处理见下文「matcher 校正与混合分组」。
2. hook 对象与下表本事件的某一行完全相同：只含 `type: "command"` 与 `command`（exec 行另含 `args`），不含其它字段；shell 字符串形式逐字比较 `command`；exec 形式逐个比较 `command` 与 `args` 元素，`args` 元素中的 `\` 视同 `/`。

| 事件 | 现行行 | 历史行 |
|---|---|---|
| PreToolUse | `"$CLAUDE_PROJECT_DIR"/.claude/openlogos/bin/guard-check` | `.claude/openlogos/bin/guard-check` |
| SessionStart | `"$CLAUDE_PROJECT_DIR"/.claude/openlogos/bin/openlogos-phase` | `.claude/openlogos/bin/openlogos-phase` |
| PostToolUse / PostToolUseFailure | `node "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-post-check.cjs" check` | `node "$CLAUDE_PROJECT_DIR/.claude/openlogos/bin/guard-post-check.cjs" check`；exec：`command` 为 `node`，`args` 为 `["${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-post-check.cjs", "check"]` |
| Stop | 现行行附 ` --stop` | 两条历史行各附 `--stop`（exec 行在 `args` 末尾追加 `"--stop"`） |

**宿主等价行**（fix-hook-skill-vitest-e2big，第三类条目，只有 SessionStart 有）：RunLogos 注册的 `node ".claude/openlogos/bin/openlogos-phase-launcher.cjs"`（RunLogos 在 `openlogos sync` 之后把 SessionStart 整段改写为它，launcher 文件由 RunLogos 复制进项目，OpenLogos 不部署它）。

- **识别**：位于 SessionStart 的无 matcher 分组，hook 对象只含 `type: "command"` 与 `command`，`command` 与上面的命令全文逐字相同；**并且** `<项目根>/.claude/openlogos/bin/openlogos-phase-launcher.cjs` 是一个存在的普通文件。四项缺一，该条目按用户条目处理（例如没有 RunLogos 的克隆：launcher 行随 `settings.json` 入库，而 launcher 文件被 `.gitignore` 忽略）。
- **不改写**：宿主等价行不参与「托管条目改写为现行行」，字节不变。
- **收敛时优先保留**：SessionStart 中存在宿主等价行时，它就是该事件保留的那一条托管条目（位于它所在的位置），其余托管条目（现行行、历史行）删除，因此变空的分组整组删除；不受「保留第一条的位置」约束。存在多条宿主等价行时保留第一条。
- 存在宿主等价行时，SessionStart 视为已注册，不追加标准分组。

迁移规则：

- 托管条目（宿主等价行除外）改写为现行行：整个 hook 对象替换为 `{ "type": "command", "command": <现行命令> }`，exec 形式的 `args` 一并移除。
- 同一事件的多条托管条目收敛为一条，保留第一条的位置（SessionStart 存在宿主等价行时保留宿主等价行，见上）；该事件的托管分组中没有托管条目时，追加标准分组。
- 不满足上述条件的条目一律是用户条目，字节与相对顺序不变。例如：只匹配 `Edit` 的分组里的 `node audit.cjs "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-check"`；只匹配 `Edit` 的分组里逐字相同的 guard-check 命令（不计入“已有门禁”，标准分组照常追加）；launcher 文件不存在时 RunLogos 注册的 `node ".claude/openlogos/bin/openlogos-phase-launcher.cjs"`；带 `timeout` 等附加字段的条目；未收录的手工写法。
- 封闭表只收录本仓已知写法与上面的宿主等价行。RunLogos 实机上 PreToolUse / SessionStart 的其它手工写法未取得原文，不收录，按用户条目保留。
- 重复执行零 diff；settings.json 不可解析或顶层不是对象时零写入（既有语义）。

matcher 校正与混合分组（评审 delta-r1 F1）：

- **纯托管分组**（分组内只有托管条目）的 matcher 不是现行值时，就地校正为现行值；PreToolUse 历史 `Edit|Write|Bash` 分组同理原地升级，不新增第二个分组。保持 UT-S01-145、UT-S08-75 的既有校正语义。
- **混合分组**（托管条目与用户条目同组）的 matcher 不是现行值时，不改动该分组的 matcher：原分组保留原 matcher 与全部用户条目，只把托管条目从中移出，并入该事件的标准分组（matcher 为现行值、只含托管条目的分组；不存在时紧接原分组之后新建）。原分组因此变空时整组删除。移动之后再执行“多条收敛为一条”。
- 混合分组的 matcher 已是现行值时，不移动，只就地改写其中的托管条目。
- 目的：用户条目的触发范围不因迁移而扩大或缩小。例如 PostToolUse 中只匹配 `Bash` 的分组依次含旧版事后检查命令与用户的 `node audit.cjs`：迁移后，`Bash` 调用仍会触发用户的 `audit.cjs`，PowerShell 调用不会触发；事后检查命令只在标准分组中出现一次，`Bash` 与 PowerShell 调用都会触发它。

写回方式（评审 delta-r1 F3）：

- 迁移以对原文的**最小文本编辑**写回：只替换托管 hook 对象所在的原文区间；删除被收敛或移出的托管 hook 对象、因此变空的分组及其必要的分隔逗号；改写需要校正的 matcher 字符串；插入新的标准分组或 hook 对象。托管片段之外的字节（含用户条目的 Unicode 转义写法、紧凑或展开格式、缩进、键顺序、换行风格）一律不变。
- 新插入片段的缩进与换行风格取自相邻元素；没有相邻元素时取文件既有的缩进单位，无法判定时用两个空格。
- 不得把 settings.json 解析后整文件重新序列化写回；没有任何改动时不写文件。settings.json 不存在、需要新建时，整文件生成不受此限。
- 本条约束 init / adopt / sync 对 `.claude/settings.json` 的**全部**写回：PreToolUse、SessionStart、PostToolUse、PostToolUseFailure、Stop 的 hook 合并，以及 §2.89.2 的回复语言设置合并（评审 delta-r2 F3 取消原先对语言合并的豁免）。同一次命令中多个步骤先后改写时，每一步都在上一步写回后的原文上做最小文本编辑；最终文件只在托管 hook 片段与 `language` 片段上与命令执行前不同。

## MODIFIED — 2.112.7 测试入口模板

模板原文见 `spec/test-results.md`「按清单选文件的测试入口」。入口是一个脚本，项目的 verify 测试命令（`verify.pre_run_command` 等）指向它。入口按下面的顺序决定做什么：

1. 入口自己解析 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`（§2.112.2）。没有清单：执行原测试命令，不调用选文件命令。
2. 空清单：不调用选文件命令，不启动测试框架；把结果文件清空为零行；以 0 退出。这一步在调用命令之前，所以不受命令是否可用的影响。
3. 非空清单：以参数数组执行 `openlogos select-tests … --format json`。命令不存在、非零退出、输出无法整体解析为 JSON，或 `narrowed` 不为 `true`、`files` 为空：执行原测试命令。
4. `narrowed` 为 `true` 且 `files` 非空：按完整路径把 `files` 交给测试框架，并启用文件内筛选。
5. 第 4 步交给测试框架的路径与过滤表达式合计超过保守上限（Windows 为 30000 个字符，其余平台为 200000 个字符）时：执行原测试命令。
6. 第 4 步的收窄启动被系统以 `E2BIG` 拒绝时（上限按字符数估计，不等于各系统的真实限制，例如 Linux 上单个环境字符串最多 128 KiB），Node 入口（vitest）去掉选中文件变量，执行一次原测试命令；其余启动错误以 1 退出（fix-hook-skill-vitest-e2big，与 jest、Maven / Gradle 入口相同）。

入口的退出码是测试框架的退出码。

**结果文件由入口清空。** 每次启动测试框架之前（原测试命令与收窄两种情形都一样），入口把结果文件清空为零行，并给测试进程设置 `OPENLOGOS_TEST_RESULTS_RESET=1`；reporter 模板见到它就只追加、不清空。原因：vitest 缺省按文件隔离执行，每个测试文件各有一份 reporter 模块，各自在首次上报时清空，后一个文件会抹掉前一个文件的结果。空清单时没有任何上报，同样由入口清空。

**按完整路径限定文件**，路径不经 shell 拼接，含空格的路径保持为一项：

| 框架 | 交付方式 |
|---|---|
| vitest | 位置参数是子串过滤——只给 `tests/a.test.ts` 也会加载 `other/tests/a.test.ts`——不能用来限定文件。入口把路径数组以 JSON 放进环境变量 `OPENLOGOS_SELECTED_TEST_FILES`；项目的 vitest 配置经模板的配置函数给出收集范围。项目原有的 `exclude` 照常生效 |
| pytest | 路径作为位置参数 |

vitest 有三条互相独立的收集途径，配置函数在收窄时对每一条都取「原来会收集到的文件与选中文件的交集」，以精确路径写回（glob 特殊字符按字面量处理）；只约束其中一条不够：

| 途径 | 配置 | 不约束的后果 |
|---|---|---|
| 普通测试 | `include` | —— |
| 源码内测试 | `includeSource` | 匹配的源码内测试文件被追加进来，清单外的文件被加载 |
| 类型测试 | `typecheck.include`（未配置时为 vitest 的缺省范围） | 开启类型测试时，清单外的类型测试文件照常被调度，其中的失败使只请求目标用例的运行非零退出 |

- 路径按 vitest 实际收集目录（`dir`，缺省为根目录）换算：`include` 等相对于 `dir` 解释。项目配置了 `dir: 'tests'` 时，原样写入 `tests/a.test.ts` 会收集到 `tests/tests/a.test.ts`，而漏掉目标文件。
- **不变量**：每条途径收窄后的文件集合，都是它原来会收集到的文件集合的子集。原来哪一条途径都不收集的文件，不会因为被选中而进入任何一条。
- 「原来会收集到的文件」由配置函数实际枚举得到：使用 vitest 发现测试文件的同一个实现（tinyglobby，vitest 的直接依赖）、同一个收集目录、同样的选项，不另写 glob 判断。只判断「路径是否匹配模式列表中的任一项」是不够的——vitest 把模式列表里以 `!` 开头的项当作排除，按「任一项匹配」判断会把被排除的文件、以及只因为匹配了排除项以外的写法而本不属于该途径的文件写回去。
  - `typecheck.include` 为 `['test/**/*.test-d.ts', '!**/legacy/**']` 时，被选中的普通测试文件不属于类型测试，不进入类型测试的范围，不启动类型检查；
  - `include` 为 `['test/**/*.test.ts', '!test/asset-manifest.test.ts']` 时，被排除的那个文件即使被选中也不写回。
- 交给配置函数的 `exclude` 与 `typecheck.exclude` 在枚举时生效并原样返回；没有交给它时枚举只跳过 `node_modules` 与 `.git`，项目真正的 `exclude` 仍由 vitest 应用，结果相同。
- 取不到该实现或枚举出错时，配置函数原样返回项目的收集配置，全部文件照常收集。
- 未收窄时三条途径都保持项目原来的配置。
- 选中的文件不在收集目录之内、或不属于任何一条途径时不会被收集；全部如此时 vitest 以非零退出，按 §2.109.8 既有规则计入退出状态。
- 类型测试不经过 runner，不做叶用例筛选；它不执行测试体，不上报结果。

**文件内筛选在运行之前完成**，清单外的用例不启动；判断只看叶用例自己的名称，不看分组名与文件路径：

| 框架 | 做法 |
|---|---|
| vitest | 不使用用例名过滤参数 `-t`：它作用在「各层分组名 + 用例名」拼成的完整名称上，分组名带清单内编号时，组内的其他用例——以别的编号命名的、多段编号的、没有编号的——都会被连带选中。模板提供一个 vitest runner，在收集完成之后、任何用例与钩子运行之前，取每条叶用例自己名称中的第一个编号，不在清单内的与名称里没有编号的一律标记为不运行；整组都不运行时该组的 `beforeAll` / `afterAll` 也不运行。runner 与配置函数的原文以 TypeScript `strict` 做类型检查没有诊断，可以纳入项目的类型检查。runner 只在本次已收窄（环境中有 `OPENLOGOS_SELECTED_TEST_FILES`）时筛选 |
| pytest | 模板的 `conftest.py` 注册选项 `--openlogos-eligible-only`，入口在第 4 步加上它。带这个选项时，收集阶段取出每个用例的编号，取消选择不在清单内的用例。编号只从测试函数本名提取，不看文件路径、类名与参数化后缀；reporter 模板用同一个函数取编号，筛选与上报同源 |

- vitest runner 识别编号使用 OpenLogos 既有的 UT/ST 编号语法（`cli/src/lib/test-id.ts` 的验收扫描读法）：`UT-` 或 `ST-` 之后是一段或多段以连字符相连的字母数字，如 `UT-S01-01`、`ST-S27-EX-1`、`UT-JSON-3`。
- 文件内筛选只在第 4 步启用。执行原测试命令时不筛选。
- **reporter 不按清单丢弃结果。** 已执行的用例上报什么，verify 就收到什么。已执行的用例上报了测试规格中不存在的编号、或人工用例的编号时，verify 照旧判 `unknown_test_result_id` / `manual_test_result_id`。
- **reporter 模板的两处修改**（`spec/test-results.md`「AI 生成 reporter 代码模板」）：
  - TypeScript 与 Python 模板：环境中有 `OPENLOGOS_TEST_RESULTS_RESET=1` 时不清空结果文件，只追加；没有时行为与原来相同。
  - Python 模板：编号从测试函数本名提取，原来从完整的 nodeid 提取。`tests/test_UT_S01_01.py::test_UT_S01_02_other` 原来被记成 `UT-S01-01`，现在是 `UT-S01-02`。
  - 这两处只影响此后按模板生成的 reporter；已有项目的 reporter 不会被改写。
- 模板开头有一段「项目配置」：原测试命令、`--include` 与 `--exclude`、结果文件路径。项目只改这一段。
- 入口与测试框架之间的两个环境变量（`OPENLOGOS_TEST_RESULTS_RESET`、`OPENLOGOS_SELECTED_TEST_FILES`）只在入口启动的测试进程中存在；verify 不读取也不设置它们，`OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 这条通道不变。
