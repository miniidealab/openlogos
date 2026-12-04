## MODIFIED — EX-HB-S08-5：RunLogos 的 SessionStart launcher

- **触发条件**：SessionStart 含 `node ".claude/openlogos/bin/openlogos-phase-launcher.cjs"`。
- **期望响应**（fix-hook-skill-vitest-e2big）：该条目字节不变。
  - `.claude/openlogos/bin/openlogos-phase-launcher.cjs` 是存在的普通文件：它是宿主等价行，sync 不追加 OpenLogos 自己的标准分组；此前重复追加的现行行、历史行被收敛删除，SessionStart 只剩它这一条托管条目；再次 sync 零变化。
  - launcher 文件不存在：它是用户条目，OpenLogos 自己的 SessionStart 托管条目存在且唯一。
- **副作用**：无。
