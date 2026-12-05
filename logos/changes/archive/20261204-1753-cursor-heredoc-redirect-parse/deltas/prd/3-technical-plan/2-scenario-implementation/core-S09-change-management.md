## ADDED — S09 Cursor 活跃提案下的 shell 重定向识别（cursor-heredoc-redirect-parse）

> 来源变更：cursor-heredoc-redirect-parse（Team 需求池 openlogos #33；提案决策 C02～C06）。规则权威见功能规格 §2.128 与 `spec/pretooluse-guard.md`「Cursor hooks 部分强度门禁适配合同 > 事件字段归一化」。本节细化 Cursor `beforeShellExecution` 在有活跃提案时的写入判定；受限命令、已配置门禁的环境登记表（§2.126，本文档「S09 已配置门禁登记表的 shell 文本识别按段判定」）与 guard 自有状态检查先于本节，不变。S09 的 EX 编号跨 `core-S09-change-management.md` 与 `core-S09-change-lifecycle.md` 两份场景文档唯一，本节自 EX-9.95 起。

### 场景目标

Cursor 中有活跃提案时，AI 用 heredoc 把只读脚本交给解释器执行（脚本中含 `>` 比较符），不再因比较符被当作重定向而在 plan / delta 阶段被拒。真正写向提案范围外项目文件的重定向仍被拒绝。写入去向无法确定，或 heredoc 正文可能被 shell 执行时，按既有阶段规则保守判定。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| AI | AI 代理 | 在 Cursor 中发出 shell 命令 |
| Host | Cursor 宿主 | 触发 `beforeShellExecution`，传入命令文本、`cwd` 与 `workspace_roots`；按结论执行或拒绝 |
| G | Cursor 运行时（`.cursor/hooks/openlogos-runtime.cjs`） | `decideShell` → `decideShellLegacy`，提案范围判定 `decidePathScope` |
| E | 事后检查引擎（`.cursor/hooks/openlogos-guard-post.cjs`） | 共享 Bash 解析器 `parseShell`、写入目标解析 `writeTargets` |

### 前置条件

- 项目为 launched 生命周期，`logos/.openlogos-guard` 指向活跃提案 `<slug>`。
- 平台非 win32（win32 走 PowerShell 分支，本节不适用）。
- 受限命令、门禁登记表与 guard 自有状态检查均未给出结论（它们先于本节）。

### 时序图

```mermaid
sequenceDiagram
    participant AI
    participant Host as Cursor 宿主
    participant G as Cursor 运行时
    participant E as 事后检查引擎

    AI->>Host: Step 1: 发出 shell 命令 C
    Host->>G: Step 2: beforeShellExecution（command、cwd、workspace_roots）
    G->>G: Step 3: 定位项目根，读取活跃提案与 proposal_step
    G->>G: Step 4: 命中安全白名单或 initial？
    alt 命中
        G-->>Host: 放行（不变）
    else 未命中
        G->>E: Step 5: 加载引擎，parseShell(C)
        alt 引擎不可用或解析异常
            G->>G: Step 6: 按修复前的文本规则判定（兼容回退）
        else 解析成功
            G->>G: Step 7: 识别写入信号 (a) 输出重定向、(b) 不能按字面忽略的 heredoc 正文、(c) 其余写入模式
            G->>E: Step 8: 以 cwd 为执行目录，按 writeTargets 的 cd 规则得到重定向目标
            E-->>G: 可确定目标的绝对路径
            G->>G: Step 9: 目标归类为项目内、项目根之外、无法确定
            G->>G: Step 10: 按判定顺序 ②～⑥ 得出结论
        end
        G-->>Host: Step 11: permission allow / deny（deny 含 active change、proposal_step、允许范围、目标路径与下一步动作）
    end
    Host-->>AI: Step 12: 执行命令或返回拒绝原因
```

### 步骤说明

1. **AI** 在 Cursor 中发出 shell 命令。
2. **Cursor 宿主** 触发 `beforeShellExecution`，传入命令文本、`cwd` 与 `workspace_roots`。
3. **Cursor 运行时** 由 `cwd`（否则 `workspace_roots` 第一项、否则进程目录）向上定位项目根，读取活跃提案与 `proposal_step`。
4. **Cursor 运行时** 先判安全白名单与 initial 生命周期，命中即放行（不变）。
5. **Cursor 运行时** 加载事后检查引擎并以 `parseShell` 解析命令。
6. **Cursor 运行时** 在引擎找不到、加载失败或解析异常时，按修复前的文本规则判定（功能规格 §2.128.6），结论与修复前逐字相同。
7. **Cursor 运行时** 识别三类写入信号（功能规格 §2.128.3）：
   - (a) `parseShell` 全部段中的输出重定向，heredoc 正文与引号内文字不产生重定向；
   - (b) 逐个 heredoc 判定其正文能否按字面忽略：正文按 heredoc 跳过规则界定，接收方为带该 heredoc 的段及其管道下游；定界符未加引号且自身正文含 `$(` 或反引号，或正文可能由 shell 执行且自身正文含 ` > ` / ` >> ` 时成立；
   - (c) 去掉 ` > `、` >> ` 后的其余写入模式，按整条命令文本匹配。
8. **Cursor 运行时** 只以 hook 输入的 `cwd` 作为执行目录，按 `writeTargets` 的规则随命令中的 `cd` 推进，得到每个可确定目标的绝对路径。
9. **Cursor 运行时** 把目标归类为项目内、项目根之外（含 `/dev/null`）或无法确定（含变量、通配、`~`，或相对目标而执行目录无法确定）。
10. **Cursor 运行时** 按功能规格 §2.128.5 判定：
    - 项目内目标任一超出提案范围即拒绝；
    - 存在无法确定的目标或 (b) 成立时，走既有阶段规则（`writing` / `ready-to-delta` / `delta-writing` / `ready-to-merge` 拒绝，其他阶段放行）；
    - 项目内目标都允许时放行；
    - 只有 (c) 时走既有阶段规则；
    - 没有写入信号或只有项目根之外的目标时放行。
11. **Cursor 运行时** 输出 `permission`。拒绝原因的字段与修复前相同，目标路径为实际判定的目标；放行且 git 判据生效、命令非只读时照常调用引擎 `snapshot`。
12. **Cursor 宿主** 按结论执行命令或把拒绝原因返回 AI。

### 异常分支

| 编号 | 情形 | 处理 |
|---|---|---|
| EX-9.95 | 只读脚本经引号定界符 heredoc 交给非 shell 解释器，正文含比较符：#33 原例（`python3 - <<'EOF'`，正文 `print(len(label) > 0)`）；原例后另起一行 `bash --version`；Python heredoc（正文 `print(2 > 1)`）后接 `bash <<'SH'`（正文 `:`）；引号内含 `>` 的参数（`python3 gen.py "a > b"`） | Step 7 无输出重定向，(b) 不成立（另起一行的 `bash` 不是接收方；交给 bash 的正文自身不含 ` > `），(c) 不命中 → Step 10 放行，plan / delta 各阶段都放行 |
| EX-9.96 | 输出重定向写向提案范围外的项目文件：不带空格（`python3 gen.py >src/x`）、第二个目标（`python3 gen.py > logos/changes/<slug>/tasks.md 2> src/x`）、heredoc 外层（`python3 - <<'EOF' > src/x.txt`）、命令替换内部（`python3 gen.py "$(cat a > src/y)"`） | Step 9 归为项目内目标，`decidePathScope` 不允许 → 拒绝，原因中的目标路径为 `src/…`；同一命令中写向允许范围的目标不影响拒绝 |
| EX-9.97 | heredoc 正文可能被宿主 shell 展开或交给 shell 执行：未引号定界符且正文含 `$(`（`python3 - <<EOF`，正文 `$(date > src/z)`）；正文交给 shell 且含 ` > `（`python3 - <<'EOF' \| bash`，正文 `print("echo x > src/a")`；`bash <<'EOF'`，正文 `echo x > src/a`）；接收方为包装命令（`sudo python3 - <<'EOF'`，正文含 ` > `） | (b) 成立 → 既有阶段规则：plan / delta / `ready-to-merge` 阶段拒绝，`coding` 等阶段放行 |
| EX-9.98 | 写入去向无法确定：目标含变量（`python3 gen.py > $OUT`）；`cd` 的参数无法确定（`python3 prep.py && cd $D && python3 gen.py > tasks.md`）；hook 输入没有 `cwd`、只有 `workspace_roots`，目标为相对路径（`python3 gen.py > tasks.md`） | Step 9 归为无法确定 → 既有阶段规则。对照：`cwd` 为 `logos/changes/<slug>` 时同一命令的目标为当前提案 `tasks.md`，plan 阶段放行；`cwd` 为项目根时目标为根目录 `tasks.md`，拒绝 |
| EX-9.99 | 只写向项目根之外：`python3 gen.py > /tmp/out 2>/dev/null` | Step 9 归为项目根之外，不判定（`spec/pretooluse-guard.md`「管辖边界」）→ 无其他写入信号时放行 |
| EX-9.100 | 引擎不可用：`.cursor/hooks/openlogos-guard-post.cjs` 缺失或加载失败，或 `parseShell` 抛出异常 | Step 6 兼容回退：结论与修复前逐字相同，#33 原例在 plan / delta 阶段仍被拒绝。有活跃提案时拒绝原因按修复前取值，不附 `openlogos sync` 补齐提示；该提示只在无活跃提案的非 git 回落中追加（不变） |

### 后置条件

- 被拒绝的命令未执行，项目文件不变。
- 放行的命令由宿主执行；有活跃提案时事后检查只维护执行记录、不报告新变化（不变）。
- 无活跃提案、initial、win32 下的判定与修复前相同。
- 命中安全白名单的命令（如以 `cat `、`cd ` 开头的 `cat <<'EOF' | bash`、`cd $D && …`）在 Step 4 直接放行，不进入本节的解析器判定（不变）。
