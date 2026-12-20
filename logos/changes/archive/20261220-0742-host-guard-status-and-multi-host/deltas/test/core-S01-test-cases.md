## ADDED — S01 多宿主 --ai-tool 一次性配置与 sync 幂等（host-guard-status-and-multi-host）

针对 Team 需求 #43 目标 2，新增 `cli/test/s01-multi-host-cli.test.ts`（写 OpenLogos reporter，测试名含对应 ID，`scenario_id="S01"`）。

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S01-153 | `parseAiToolList` 支持逗号分隔、重复传参、去重保序与非法值 fail-closed | Team #43、C03 | 直接调用 `parseAiToolList` | 传入单值 `'antigravity'`、逗号串 `'claude-code,antigravity,pi'`、数组 `['claude-code', 'antigravity,pi', 'antigravity']`、含非法值 `'antigravity,unknown-tool'` 与空串 | 合法输入返回去重保序的 `AiTool[]`；含任一非法项或空输入返回 `null`（绝不静默丢弃） |
| ST-S01-152 | 真实 CLI `init` / `adopt` 一次性配置多宿主并执行 `openlogos sync` 保持守卫资产完整幂等 | Team #43、C03 | 分别准备空目录与存量项目目录，隔离 `HOME`/`USERPROFILE` 与 Codex 个人同步 | 1. 空目录执行 `openlogos init demo --locale zh --ai-tool claude-code,antigravity,pi` 并重复执行两次 `openlogos sync`；2. 存量目录执行 `openlogos adopt --locale zh --ai-tool antigravity --ai-tool pi` 并执行 `openlogos sync`；3. 传入 `--ai-tool antigravity,bad-tool` 验证拒绝 | `logos/logos.config.json` 持久化 `aiTool` 数组；`.agents/hooks.json`、`.agents/openlogos/antigravity.cjs`、`.pi/extensions/openlogos.ts`、`AGENTS.md`（及多宿主含 `claude-code` 时的 `CLAUDE.md`）均完整落盘且两次 `sync` 字节一致；非法工具非零退出且不写配置 |
