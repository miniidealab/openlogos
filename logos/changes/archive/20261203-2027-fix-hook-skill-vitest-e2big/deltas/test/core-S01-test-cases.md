## MODIFIED — Claude hook 托管识别封闭表与 Git Bash 前提提示测试用例（fix-claude-hook-windows-powershell-fallback） > 单元测试

| ID | 测试点 | 关键断言 |
|---|---|---|
| UT-S01-147 | init 写入的注册形态 | init 后 settings.json：PostToolUse / PostToolUseFailure 为 `node "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-post-check.cjs" check`、Stop 附 `--stop`，三条均不含裸 `$CLAUDE_PROJECT_DIR`；PreToolUse 为 `"$CLAUDE_PROJECT_DIR"/.claude/openlogos/bin/guard-check`、SessionStart 为 `"$CLAUDE_PROJECT_DIR"/.claude/openlogos/bin/openlogos-phase`，与本变更前逐字相同；PreToolUse / SessionStart 命令不以 `node` 开头、不是以 `"` 开头并以 `"` 结尾的单个字符串；五条托管条目都只含 `type` 与 `command` 两个字段 |
| UT-S01-148 | 封闭表识别与分组判定 | 预置 settings.json：① PreToolUse 用户分组（matcher `Edit`）含 `node audit.cjs "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-check"` 与逐字相同的现行 guard-check 命令；② SessionStart 含 `node ".claude/openlogos/bin/openlogos-phase-launcher.cjs"`（项目中没有 launcher 文件）；③ PostToolUse 含历史 `"$CLAUDE_PROJECT_DIR/…"` 形态与历史 exec 形态（`args` 中路径用 `\`）各一条；④ 带 `timeout` 字段的托管命令；⑤ PostToolUse 用户分组含 `node audit.cjs ".claude/openlogos/bin/guard-post-check.cjs"`。init 后：①②④⑤ 字节与相对顺序不变（EX-HB-S01-1、EX-HB-S01-2）；标准 PreToolUse 分组（完整 matcher）与 OpenLogos SessionStart 托管条目各存在且唯一；③ 收敛为一条现行形态、`args` 被移除、位置为第一条所在位置；再次 init 零变化（EX-HB-S01-5） |
| UT-S01-149 | Git Bash 前提检查（纯函数） | 注入 `platform`、`env`、`exists`、`runGit`：`platform='darwin'` → 不检查、无警告；win32 下 `CLAUDE_CODE_GIT_BASH_PATH` 指向存在的 `bash.exe`（或 `BASH.EXE`、`sh.exe`）→ 命中；`CLAUDE_CODE_GIT_BASH_PATH` 指向现存的 `git.exe`、`runGit` 返回 MinGit 安装根且 `bin\bash.exe` 不存在、`%ProgramFiles%\Git\bin\bash.exe` 不存在 → 该项不命中、继续探测，最终输出含 MinGit 安装根与 winget 命令的警告；`runGit` 返回 `C:/Users/admin/Documents/Codex/Git/mingw64/libexec/git-core\n` 且 `bin\bash.exe` 不存在 → 未命中并记下安装根 `C:\Users\admin\Documents\Codex\Git`；`mingw32`、`clangarm64` 后缀同理；`%ProgramFiles%\Git\bin\bash.exe` 存在 → 命中；`runGit` 抛错、超时、返回非 0 或输出无已知后缀 → 该项未命中并继续（EX-HB-S01-4）；win32 下 git 以 shell 方式调用（断言调用选项）。三项都未命中时，警告文本含「依赖 Git Bash」、`winget install --id Git.Git -e`、`https://git-scm.com/download/win`、`CLAUDE_CODE_GIT_BASH_PATH` 与开新会话提示；有安装根时另含该路径与 MinGit 提示（EX-HB-S01-3）；英文 locale 输出等价英文 |

## ADDED — Claude hook 宿主等价行测试用例（fix-hook-skill-vitest-e2big）

> 覆盖功能规格 §2.105.4「宿主等价行」、`spec/pretooluse-guard.md`「hook 注册形态（规范性）」；场景 S01 EX-HB-S01-2。用例在 `mktemp -d` 一次性项目中执行，测试代码写入 OpenLogos reporter，`scenario_id="S01"`。

### 单元测试

| ID | 测试点 | 关键断言 |
|---|---|---|
| UT-S01-150 | 封闭表识别宿主等价行 | 预置 settings.json 的 SessionStart，分六臂执行 init：① 只有 launcher 行，且 `.claude/openlogos/bin/openlogos-phase-launcher.cjs` 是存在的普通文件 → SessionStart 字节不变，没有追加 OpenLogos 标准分组；② launcher 行与文件都在，另有一个只含 OpenLogos 现行行的无 matcher 分组（排在 launcher 之前）与一条历史相对路径行 → 收敛为只剩 launcher 一条托管条目，launcher 字节与位置不变，现行行与历史行被删除，因此变空的分组整组删除；③ 只有 launcher 行，launcher 文件不存在 → launcher 行字节不变，OpenLogos 标准分组被追加且唯一；④ launcher 路径是目录而不是普通文件 → 同 ③；⑤ launcher 行带 `timeout` 字段（文件存在）→ 按用户条目处理，同 ③；⑥ launcher 行位于带 matcher 的分组（文件存在）→ 按用户条目处理，同 ③。每臂再次 init 零变化；PreToolUse、PostToolUse、PostToolUseFailure、Stop 的结果与各臂无关 |

### 自动化与证据要求

- 每个用例通过 OpenLogos reporter 追加 `logos/resources/verify/test-results.jsonl`，`scenario_id="S01"`；失败不得写 pass。
- launcher 文件只需在场（内容任意），不执行。
