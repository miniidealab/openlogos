## ADDED — S09 已配置门禁登记表的 shell 文本识别按段判定（guard-readonly-registry-access）

> 来源变更：guard-readonly-registry-access（Team 需求池 openlogos #30；提案决策 C01～C05）。规则权威见功能规格 §2.126 与修改后的 §2.95.5，`spec/pretooluse-guard.md`「保护范围变更的宿主原生审批（C14）」中的「已配置门禁的环境登记表」。本节细化本文档「时序图三：保护范围变更的宿主原生审批（C14）」Step 50d 中「Bash 写入 / 删除 / 移动」的识别，Step 50b、50c、50e 不变。S09 的 EX 编号跨 `core-S09-change-management.md` 与 `core-S09-change-lifecycle.md` 两份场景文档唯一，本节自 EX-9.83 起。

### 场景目标

登记表配置了部署门禁后，AI 只读取它的 shell 命令（查字段、复制到临时文件、与带 `2>&1` 的其他命令连写）不再被当作写入拒绝。所有可确定写入、移动、删除登记表的命令仍然被拒绝。无法可靠判定的写法按整条命令保守拒绝。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| AI | AI 代理 | 发出 Bash / PowerShell 命令 |
| G | guard（Claude Code `guard-check`；Cursor `beforeShellExecution`） | 门禁登记表检查：文本识别 ① 与引擎识别 ② |
| E | 事后检查引擎（`guard-post-check.cjs`） | 解析可确定的写入目标；共享 Bash 解析器 `parseShell` |
| Host | 宿主 | 按 guard 结论执行或拒绝命令 |

### 前置条件

- 项目根存在 `logos/environments.yaml`，内容含门禁字段名或反斜杠字符（Step 50b 判定为已配置门禁）。
- 有无活跃提案、任何 lifecycle 下结论相同。

### 时序图

```mermaid
sequenceDiagram
    participant AI
    participant G as guard
    participant E as 事后检查引擎
    participant Host as 宿主

    AI->>G: Step 1: 提交 Bash / PowerShell 命令 C
    G->>G: Step 2: 登记表已配置门禁？（Step 50b，不变）
    G->>G: Step 3: C 的原文或去引号文本含登记表文件名？
    alt 不含
        G-->>Host: 文本识别不命中
    else 含
        G->>G: Step 4: 保守回退条件成立？（引号不闭合、heredoc / here-string 正文或命令替换中出现文件名、写入目标含变量或通配、命令词会执行参数、分组结构）
        alt 成立
            G->>G: Step 5: 按整条命令判定（含文件名且原文任意位置含写入信号即命中）
        else 不成立
            G->>G: Step 6: 按宿主 shell 识别引号、转义与完整重定向操作符，再按顶层控制操作符切段
            G->>G: Step 7: 某段有写入信号（命令词为写类命令名且同段含文件名，或输出重定向目标为登记表）？
        end
    end
    opt Claude Code Bash 且引擎可用；Cursor 非 win32
        G->>E: Step 8: 解析可确定写入目标（引擎识别 ②，不变）
        E-->>G: 写入目标列表
    end
    alt 文本识别 ① 或引擎识别 ② 命中
        G-->>Host: Step 9: 拒绝（exit 2 / deny），文案「部署门禁配置受保护」
    else 均不命中
        G-->>Host: Step 10: 交由其余既有检查
    end
```

### 步骤说明

1. **AI** 提交 shell 命令。Claude Code 以 `tool_name` 区分 Bash 与 PowerShell；Cursor 以 `platform` 区分（win32 为 PowerShell 记号）。
2. **guard** 按 Step 50b 判定登记表是否已配置门禁；未配置时本节不适用，按 Step 50e 判定。
3. **guard** 检查命令原文与去引号文本是否含登记表文件名；去引号用于识别 `environments.y"a"ml` 这类拆开的写法。不含即文本识别不命中。
4. **guard** 检查保守回退条件（功能规格 §2.126.2 第 2 步）：
   - 引号不闭合或无法切段；
   - heredoc / here-string 正文中出现登记表文件名，不区分正文喂给解释器还是经管道间接执行；
   - 命令替换或进程替换中出现登记表文件名；
   - 写入去向无法确定：任一输出重定向的目标，或命令词为写类命令名的段的参数，含变量展开、命令替换、通配或 `~`（不要求已知目标是登记表；`$null` 除外）；
   - 任一段的命令词会把参数或标准输入当作命令执行（shell、解释器、`eval`、`env`、`sudo`、`xargs`、`find`、PowerShell `Invoke-Expression` 等，清单见 §2.126.2）；
   - 引号外的分组或复合结构（`(`、`{` 与命令位置的 shell 关键字）。
5. **guard**（回退）按本版之前的整条命令规则判定：命令含登记表文件名且原文任意位置含写入信号即命中，只会多拦。
6. **guard** 按宿主 shell 识别记号，重定向操作符（含 `>|`、`&>`、`N>&M`、PowerShell `*>`）整体不参与切段；再按引号外的顶层控制操作符切段，heredoc 正文不按命令切段。Claude Code Bash 引擎可用时可取共享解析器 `parseShell` 的结果，结论须与 guard 自带记号化一致。
7. **guard** 逐段按词的角色判定（命令词、普通参数、重定向目标）。以下任一成立即命中：
   - 命令词去掉引号与路径前缀后属于写类命令名清单，且同段去引号文本含登记表文件名；
   - 输出重定向的目标去引号后以登记表文件名结尾。

   普通参数中的写类命令名或 `>`（如 `grep -F 'cp' …` 的搜索词）不算写入信号。重定向目标为 `/dev/null`、`$null`、`NUL`、`&N` 或其他文件也不算。
8. **事后检查引擎**（仅 Claude Code Bash 且引擎可用、Cursor 非 win32）解析可确定的写入目标，为登记表即命中。本步不变。
9. **guard** 任一识别命中即拒绝：Claude Code exit 2、不返回 `ask`，Cursor 返回 deny。拒绝文案与本版之前相同。
10. **guard** 两道识别都不命中时，交由其余既有检查（活跃提案范围、受限命令等）给出最终结论。

### 异常分支

| 编号 | 情形 | 处理 |
|---|---|---|
| EX-9.83 | 只读命令带与登记表无关的重定向：`grep -n x logos/environments.yaml 2>/dev/null`、`cat logos/environments.yaml > /tmp/out`，或另一段含 `2>&1`（`openlogos env show test 2>&1 \| head; grep -n x logos/environments.yaml`） | Step 7 各段都不命中，Step 8 无登记表写入目标 → 不因登记表保护拒绝；PowerShell 的 `Get-Content … 2>$null` 同理。搜索词含写类命令名或 `>` 的直接查询（`grep -F 'cp' logos/environments.yaml`、`grep -F 'x > logos/environments.yaml' logos/environments.yaml`）同样放行 |
| EX-9.84 | 重定向目标为登记表且操作符含竖线或流合并字符：`printf x >\| logos/environments.yaml`、`cat /tmp/x &> logos/environments.yaml`、PowerShell `"x" *> logos/environments.yaml` | Step 6 把操作符整体识别为一个记号，不被竖线切开；Step 7 命中 → 拒绝。引擎不可用、PowerShell 与 Cursor win32 下同样拒绝 |
| EX-9.85 | heredoc 正文提到登记表（如 `python3 - <<'EOF'` 正文读取登记表，或 `cat <<EOF \| bash` 正文写登记表），且命令含任一写入信号 | Step 4 回退成立，Step 5 命中 → 拒绝（已知限制：只读的解释器脚本也被拒）。只读查询改用 EX-9.83 的方式或 `openlogos env show`，修改登记表走 Edit / Write 的宿主原生审批 |
| EX-9.86 | 写入目标无法确定：`F=logos/environments.yaml; echo x > $F`、`cp /tmp/x logos/*.yaml; grep -n x logos/environments.yaml`（含通配的写入段与提到登记表的读取段连写） | Step 4 回退成立，Step 5 命中 → 拒绝 |
| EX-9.87 | 参数或标准输入会被当作命令执行：`echo "x > logos/environments.yaml" \| sh`、`sh -c 'cp /tmp/x logos/environments.yaml'`、`find logos -name environments.yaml -exec rm {} +` | Step 4 回退成立（命令词为 shell 或执行包装），Step 5 命中 → 拒绝 |

### 后置条件

- 被拒绝的命令未执行，登记表字节不变。
- 放行的命令只是不再被登记表保护拒绝，其余既有检查照常生效。
