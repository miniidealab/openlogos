## ADDED — S09 已配置门禁登记表的 shell 文本识别按段判定测试（guard-readonly-registry-access）

> 覆盖场景 `core-S09-change-management.md`「S09 已配置门禁登记表的 shell 文本识别按段判定（guard-readonly-registry-access）」Step 1～10、EX-9.83～EX-9.87；功能规格 §2.126、修改后的 §2.95.5；`spec/pretooluse-guard.md`「保护范围变更的宿主原生审批（C14）」中的「已配置门禁的环境登记表」；Team 需求 openlogos #30；提案决策 C03～C05。测试代码写入 OpenLogos reporter，`scenario_id="S09"`。
>
> **夹具 GR**：复用 UT-S09-465 的一次性项目夹具（`registryRepo`），登记表分三种：已配置门禁（`GATED_REGISTRY`）、合法 YAML 转义键（`ESCAPED_REGISTRY`）、未配置门禁（`UNGATED_REGISTRY`）。全部用例只做 hook 判定、不执行被判定的写命令（ST-S09-227 只执行放行的只读命令），用例结束后比对登记表 SHA-256 不变。
>
> **四种模式**：
> - **CB**：Claude Code `guard-check`，`tool_name=Bash`，引擎可用（夹具部署 `guard-post-check.cjs`）。
> - **CN**：Claude Code `guard-check`，`tool_name=Bash`，引擎不可用（夹具不放置引擎文件）。
> - **CP**：Claude Code `guard-check`，`tool_name=PowerShell`。
> - **CU**：Cursor `plugin-cursor/hooks/runtime.cjs` 的 `beforeShellExecution` 最终结论；`platform` 分 `darwin` 与 `win32` 两臂。
>
> **共用向量**：放行清单 V-READ 与拦截清单 V-WRITE、V-FALLBACK 写在一份测试夹具（如 `cli/test/fixtures/gated-registry-shell-vectors.ts`）中，Claude Code 与 Cursor 用例共同读取。每条向量标明适用的 shell 类型（Bash / PowerShell / 两者）。
>
> - **V-READ（放行）**：
>   - Bash：
>     - `grep -n proposal_default_env logos/environments.yaml 2>/dev/null`
>     - `cat logos/environments.yaml > /tmp/out`
>     - `openlogos env show test 2>&1 | head; grep -n x logos/environments.yaml`
>     - `cat logos/environments.yaml | grep x 2>&1`
>     - `grep -F 'cp' logos/environments.yaml`（搜索词为写类命令名，delta-r1 F2）
>     - `grep -F 'x > logos/environments.yaml' logos/environments.yaml`（搜索词含 `>` 与登记表路径，delta-r1 F2）
>   - PowerShell：
>     - `Get-Content logos/environments.yaml 2>$null`
>     - `Get-Content logos/environments.yaml | Select-String x`
> - **V-WRITE（拦截）**：
>   - UT-S09-465 的 `cmds` 与 `ABSOLUTE_PATH_CMDS` 全部形态（Bash）；
>   - Bash：
>     - `cat /tmp/x > logos/environments.yaml`
>     - `cat /tmp/x >> logos/environments.yaml`
>     - `printf x >| logos/environments.yaml`
>     - `cat /tmp/x &> logos/environments.yaml`
>     - `cp /tmp/x logos/environments.yaml && echo ok`
>     - `sed -n p logos/environments.yaml`（已知多拦）
>     - `cp logos/environments.yaml /tmp/x`（已知多拦：不区分源与目标）
>   - PowerShell：
>     - `Set-Content logos/environments.yaml x`
>     - `"x" > logos/environments.yaml`
>     - `"x" *> logos/environments.yaml`
>     - `Get-Content /tmp/x | Out-File logos/environments.yaml`
> - **V-FALLBACK（保守回退，拦截）**：
>   - `F=logos/environments.yaml; echo x > $F`
>   - `cp /tmp/x logos/*.yaml; grep -n x logos/environments.yaml`
>   - heredoc：`python3 - <<'EOF'` 正文一行读取 `logos/environments.yaml`、一行 `print(len(d) > 0)`，`EOF` 结束
>   - `cat <<EOF | bash`，正文为 `cp /tmp/x logos/environments.yaml`
>   - `echo $(cat logos/environments.yaml) > /tmp/x`
>   - 引号不闭合：`grep "x logos/environments.yaml > /tmp/y`
>   - 命令词会执行参数或标准输入：`echo "x > logos/environments.yaml" | sh`、`sh -c 'cp /tmp/x logos/environments.yaml'`、`find logos -name environments.yaml -exec rm {} +`
>   - 分组结构：`(cd logos && cp /tmp/x environments.yaml)`
>
> **「放行」的判定**（delta-r1 F3）：V-READ 的「放行」指宿主最终允许直接执行，不只是「不因登记表保护拒绝」：
> - Claude Code：退出码为 0，stdout 不含 `permissionDecision`（不要求审批、不拒绝），stderr 为空；
> - Cursor：`beforeShellExecution` 最终结果 `permission === 'allow'`。
>
> 这一判定在无活跃提案与有活跃提案两种状态下都须成立。拦截向量另行校验拒绝原因含「部署门禁配置受保护」。
>
> **旧版对照**（delta-r1 F4）：未配置门禁的兼容对照固定取 0.16.45 的实现。在提交 `1c8f653153a3ac52505070f34b7e8d9bac2cb551` 上以 `git show <提交>:plugin/bin/guard-check` 与 `git show <提交>:plugin/bin/guard-post-check.cjs` 取出整对文件，放在同一临时目录。Cursor 侧固定实际参与判定的完整旧版（delta-r2 F4），沿用 UT-S09-466 既有夹具（`cli/test/s09-guard-scope-approval.test.ts` 的旧版 runtime 对照）的做法：
>
> 1. 取该提交的 `plugin-cursor/hooks/runtime.cjs` 写入临时目录，与 UT-S09-466 夹具一样把源码布局判断 `path.basename(path.dirname(__dirname)) === 'plugin-cursor'` 替换为 `false`，使它不回落到当前仓库的 `plugin/bin`。
> 2. 把同一提交的 `plugin/bin/guard-post-check.cjs` 按 Cursor 运行时查找的文件名 `openlogos-guard-post.cjs` 放在旧 runtime 同目录。
> 3. 比较前核实两侧都进入「引擎可用」模式，且用的是各自的引擎：
>    - 夹具项目内不存在 `.cursor/hooks/openlogos-guard-post.cjs`，旧 runtime 只能命中同目录的固定提交引擎；
>    - 当前 runtime 按源码布局运行，其目录下不存在 `openlogos-guard-post.cjs`，命中本仓 `plugin/bin/guard-post-check.cjs`。
>
>    任一核实不成立时用例判失败。`platform=win32` 一臂同样按以上夹具执行，第 3 步的引擎来源核验照常进行（delta-r3 F4）。只有**登记表检查**在 win32 下跳过引擎的写目标解析；完整 hook 仍由各自版本的引擎执行既有快照逻辑，例如无活跃提案时的事前快照、有活跃提案且判定放行时的快照。因此 win32 一臂不约定引擎零调用，只按 UT-S09-584 比较两侧 `beforeShellExecution` 的最终决定。
>
> 不使用读取当前 `HEAD` 的 `legacyGuard()`。该提交在测试运行环境中不可得时用例判失败，不跳过；结果与测试运行时的 `HEAD` 无关。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S09-579 | CB：只读放行、写入拦截 | Step 3、6～9，EX-9.83、EX-9.84 | 夹具 GR（已配置门禁、合法 YAML 转义键两种登记表），模式 CB；分别在无活跃提案与有活跃提案下 | 对 V-READ 与 V-WRITE 中适用 Bash 的向量逐条调用 hook，`permission_mode` 取 `default` | V-READ 各条按上文「放行」的判定成立（exit 0、stdout 不含 `permissionDecision`、stderr 为空），无活跃提案与有活跃提案都如此；V-WRITE 各条 exit 2，stdout 不含 `permissionDecision`，stderr 含「部署门禁配置受保护」；登记表字节不变 |
| UT-S09-580 | CN：引擎不可用时只靠文本识别 | Step 6～7、§2.126.3，EX-9.83、EX-9.84 | 同 UT-S09-579，模式 CN；先断言夹具中引擎文件不存在 | 同 UT-S09-579 | 与 UT-S09-579 逐条相同；含 UT-S09-465 `ABSOLUTE_PATH_CMDS` 中引号拆开的目标路径 `logos/environments.y"a"ml` 也被拦截 |
| UT-S09-581 | CP：PowerShell 记号 | Step 1、6～7，EX-9.83、EX-9.84 | 夹具 GR（已配置门禁），模式 CP；分别在无活跃提案与有活跃提案下 | 对 V-READ 与 V-WRITE 中适用 PowerShell 的向量逐条调用 hook（`tool_name=PowerShell`，`tool_input.command` 为向量） | V-READ 的 PowerShell 各条按「放行」的判定成立（exit 0、stdout 不含 `permissionDecision`、stderr 为空）；V-WRITE 的 PowerShell 各条 exit 2，stderr 含「部署门禁配置受保护」 |
| UT-S09-582 | 保守回退：Claude Code Bash 两种模式 | Step 4～5，EX-9.85、EX-9.86 | 夹具 GR（已配置门禁），模式 CB、CN（V-FALLBACK 中 Bash 向量） | 逐条调用 hook；另在 CN 下对 V-READ 的两条字面量查询（`grep -F 'cp' …`、`grep -F 'x > logos/environments.yaml' …`）调用 hook | V-FALLBACK 各条 exit 2，stderr 含「部署门禁配置受保护」；CB 与 CN 结论相同，证明命中来自文本识别回退，而非引擎补判。其中 `F=logos/environments.yaml; echo x > $F` 在 CN 下拒绝：输出重定向目标 `$F` 无法确定而回退，见 §2.126.2 第 2 步「写入去向无法确定」（delta-r2 F2）。两条字面量查询在 CN 下按「放行」的判定成立 |
| UT-S09-583 | CU：Cursor darwin / win32 的最终结论 | §2.126.3、§2.126.4，EX-9.83～EX-9.87 | 夹具 GR（已配置门禁）；`platform` 分 `darwin`、`win32` 两臂；分别在无活跃提案与有活跃提案（`proposal_step` 为 `ready-to-delta`）下 | 以 `beforeShellExecution` 的完整判定入口对 V-READ、V-WRITE、V-FALLBACK 中适用该 shell 类型的向量逐条判定（darwin 用 Bash 向量，win32 用 PowerShell 向量） | V-READ 各条最终结果 `permission === 'allow'`（`ask` 与 `deny` 都判失败）；V-WRITE 与 V-FALLBACK 各条为 deny，reason 含「部署门禁配置受保护」 |
| UT-S09-584 | 两宿主同口径与未配置门禁不变 | §2.126.4、C05，Step 2 | 夹具 GR 三种登记表 | ① 已配置门禁：对共用向量全部条目，比较 Claude Code（Bash 向量用 CB，PowerShell 向量用 CP）与 Cursor（darwin / win32）的结论；② 未配置门禁：对全部向量分别以本版实现与上文「旧版对照」固定取出的 0.16.45 实现调用 hook（Claude Code 与 Cursor 各自对照） | ① 每条向量两宿主结论都落在同一类：放行向量两侧都满足「放行」的判定（Claude Code exit 0 且无 `permissionDecision`；Cursor `permission === 'allow'`），拦截向量两侧都拒绝且原因含「部署门禁配置受保护」；② 未配置门禁时每条向量的退出码与 stdout（Cursor 为判定结果）与 0.16.45 相同，且都不含「部署门禁配置受保护」 |

### 场景测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| ST-S09-227 | 端到端：#30 原始误拦命令放行，写入仍拦截 | Step 1～10，EX-9.83、EX-9.84，Team #30 | 一次性 git 项目：`openlogos init` 后部署本仓构建的 guard（`openlogos sync`），写入已配置门禁的登记表（`test` 环境含 `require_release_pass: true`，`proposal_default_env: test`），初始提交；有一个活跃提案 | ① 以 hook 判定 `grep -n proposal_default_env logos/environments.yaml 2>/dev/null`，放行后在项目根实际执行该命令；② 以 hook 判定 `openlogos env show test 2>&1 \| head -3; grep -n proposal_default_env logos/environments.yaml`；③ 以 hook 判定 `printf x >\| logos/environments.yaml` 与 `sed -i '' 's/true/false/' logos/environments.yaml` | ① 按上文「放行」的判定成立（exit 0、stdout 不含 `permissionDecision`、stderr 为空），实际执行输出含 `proposal_default_env: test`；② 同样按「放行」的判定成立；③ 两条均 exit 2，stderr 含「部署门禁配置受保护」；全程登记表 SHA-256 不变 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| EX-9.83（只读命令带无关重定向） | UT-S09-579、UT-S09-580、UT-S09-581、UT-S09-583、ST-S09-227 |
| EX-9.84（含竖线 / 流合并字符的写向登记表重定向） | UT-S09-579、UT-S09-580、UT-S09-581、UT-S09-583、ST-S09-227 |
| EX-9.85（heredoc 正文提到登记表） | UT-S09-582、UT-S09-583 |
| EX-9.86（写入目标无法确定） | UT-S09-582、UT-S09-583 |
| EX-9.87（参数或标准输入会被当作命令执行） | UT-S09-582、UT-S09-583 |
| §2.126.3 各模式 | CB：UT-S09-579；CN：UT-S09-580；CP：UT-S09-581；CU：UT-S09-583 |
| C05 两宿主同口径、未配置门禁不变 | UT-S09-584 |
| 既有拦截清单回归 | UT-S09-579、UT-S09-580（含 UT-S09-465 全部形态）；UT-S09-465、UT-S09-466 原样保留 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台：PowerShell 与 Cursor win32 以 hook 输入与 `platform` 参数在本机模拟，不需要 Windows 机器。测试名含对应 ID，写 OpenLogos reporter，`scenario_id="S09"`。
- UT-S09-465、UT-S09-466 的既有断言不改，其中只读放行断言（`cat logos/environments.yaml`）继续成立。
- 本节的 EX-9.83～EX-9.87 指 `core-S09-change-management.md`（S09 EX 编号跨两份场景文档唯一）。
