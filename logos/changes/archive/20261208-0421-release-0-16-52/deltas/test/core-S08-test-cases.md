## MODIFIED — sync 按封闭表迁移 Claude hook 与 Git Bash 前提提示测试用例（fix-claude-hook-windows-powershell-fallback） > 场景测试

| ID | 场景 | 关键断言 |
|---|---|---|
| ST-S08-44 | 真实 CLI sync 端到端迁移 | 真实 `openlogos sync` 分别驱动 HM-0.16.22 与 HM-exec：迁移结果同 UT-S08-84、UT-S08-85；在 bash 下执行迁移后的三条事后检查命令（`CLAUDE_PROJECT_DIR` 指向项目根），引擎正常运行；再跑一次 sync，settings.json 零变化 |
| ST-S08-45 | windows-latest 真实 CLI 的前提警告 | 属 Windows 回归集（架构 52.7）。① 隐去 Git Bash：子进程环境的 PATH 只含 node 目录与 `%SystemRoot%\System32`，不设 `CLAUDE_CODE_GIT_BASH_PATH`；`ProgramFiles` 由 node 预加载脚本在 CLI 进程启动后改为空临时目录（Windows 在进程启动时按进程位数重设 `ProgramFiles`，经父进程环境传入的值不生效；预加载脚本只改这一个变量，被测入口仍为构建产物 `dist/index.js`）。先以同一环境与预加载脚本启动一个只输出 `process.env.ProgramFiles` 的 node 进程，断言其值为该空临时目录（隐去条件确实成立）；再运行真实 `openlogos sync`，分别捕获 stdout、stderr 与退出码：stderr 含前提警告与 `winget install --id Git.Git -e`，退出码为 0；② 对同一项目保留 runner 预装的 Git for Windows（不带预加载脚本、原环境）再运行：stderr 不含前提警告，stdout 与 ① 的 stdout 相同，退出码相同 |
