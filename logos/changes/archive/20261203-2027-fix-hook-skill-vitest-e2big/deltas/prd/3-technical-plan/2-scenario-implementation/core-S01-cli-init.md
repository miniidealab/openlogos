## MODIFIED — S01 Claude hook 托管识别封闭表与 Git Bash 前提提示时序 > 成功后置条件

- 五个托管事件各有且只有一条托管条目，命令为功能规格 §2.105.2 的现行形态。
- 封闭表之外的条目（含引用托管脚本路径的用户命令、launcher 文件不存在时 RunLogos 的 `openlogos-phase-launcher.cjs` 条目）字节与相对顺序不变；launcher 文件存在时，该条目是 SessionStart 的宿主等价行，原样保留，作为该事件唯一的托管条目（功能规格 §2.105.4）。
- Windows 上前提检查未命中时，stderr 有前提警告；stdout 的既有输出与命令退出码不受影响。

## MODIFIED — EX-HB-S01-2：settings.json 含 RunLogos 的 SessionStart launcher

- **触发条件**：SessionStart 中有 `node ".claude/openlogos/bin/openlogos-phase-launcher.cjs"`。
- **期望响应**（fix-hook-skill-vitest-e2big）：该条目字节不变。
  - `.claude/openlogos/bin/openlogos-phase-launcher.cjs` 是存在的普通文件：它是宿主等价行，SessionStart 只保留它这一条托管条目，不追加 OpenLogos 自己的标准分组；已有的现行行、历史行被收敛删除。
  - launcher 文件不存在：它是用户条目，OpenLogos 自己的 SessionStart 托管条目照常存在且唯一。
- **副作用**：无。
