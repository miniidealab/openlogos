## ADDED — sync 遇到 RunLogos SessionStart launcher 测试用例（fix-hook-skill-vitest-e2big）

> 覆盖功能规格 §2.105.4「宿主等价行」；场景 S08 EX-HB-S08-5；Team openlogos #23。用例在 `mktemp -d` 一次性项目中执行 `openlogos init` 后模拟 RunLogos 的改写，再执行本仓构建的 `openlogos sync`；测试代码写入 OpenLogos reporter，`scenario_id="S08"`。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| UT-S08-101 | sync 遇到 RunLogos SessionStart launcher：不重复追加，已重复时收敛，没有 launcher 文件时照常追加 | 一次性 Claude 适配项目，init 后按 RunLogos 的做法把 SessionStart 整段改写为 `[{"hooks":[{"type":"command","command":"node \".claude/openlogos/bin/openlogos-phase-launcher.cjs\""}]}]` | ① 写入 launcher 文件后 sync 两次；② 写入 launcher 文件，SessionStart 末尾另有一个只含 OpenLogos 现行行的分组（0.16.40 起本仓出现过的重复状态），sync 两次；③ 不写 launcher 文件，sync 两次 | ① 第一次 sync 后 SessionStart 逐字等于改写后的内容，没有第二条；第二次零变化。② 第一次 sync 后只剩 launcher 一条，那个现行行分组整组删除；第二次零变化。③ launcher 行字节不变，OpenLogos 标准分组被追加且唯一；第二次零变化。三臂中 `.claude/settings.json` 的其余事件与 `language` 片段都与 sync 前相同 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台；写 OpenLogos reporter，测试名含对应 ID。
