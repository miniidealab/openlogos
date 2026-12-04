## MODIFIED — Windows Git Bash 前提与 PowerShell 宿主需求 > 托管识别要求

1. 只有位于托管分组、且 hook 对象与封闭表某一行完全相同的条目，才算 OpenLogos 托管条目。shell 字符串形式逐字比较 command；command/args 形式逐个比较 command 与 args 元素。
2. 封闭表之外的条目一律视为用户条目，字节与相对顺序不变。用户命令恰好引用托管脚本路径（如 `node audit.cjs "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-check"`），属于用户条目。RunLogos 注册的 SessionStart launcher `node ".claude/openlogos/bin/openlogos-phase-launcher.cjs"` 例外（fix-hook-skill-vitest-e2big）：项目中 `<项目根>/.claude/openlogos/bin/openlogos-phase-launcher.cjs` 是存在的普通文件时，它是与 OpenLogos 现行行等价的托管入口（宿主等价行），原样保留，不改写为现行行；同一事件中的其余托管条目收敛掉，不再追加标准分组。launcher 文件不存在时（例如没有 RunLogos 的克隆），它仍是用户条目，标准分组照常追加或保留。
3. 某事件的托管分组中没有托管条目时，追加标准分组；每个托管事件最终各有且只有一条托管条目。
4. 迁移不得改变用户条目的触发范围：托管条目与用户条目同组且 matcher 需要校正时，原分组保留原 matcher 与用户条目，只把托管条目移入标准分组。
5. 迁移以最小文本编辑写回 settings.json，托管片段之外的字节（含用户条目的转义写法与格式）不变，不得整文件重新序列化。同一次 init / sync 中的回复语言设置合并同样以最小文本编辑写回，只插入或替换 `language` 片段；命令结束时，文件只在托管 hook 片段与 `language` 片段上与原文不同。
