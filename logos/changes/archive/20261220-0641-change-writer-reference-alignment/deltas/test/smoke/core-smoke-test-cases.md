## ADDED — change-writer 参照对齐提示安装态与 Codex 同步冒烟（0.17.1，change-writer-reference-alignment）

本组冒烟由 `scripts/run-smoke.js` 自动发现的新 runner `scripts/smoke-change-writer-reference-alignment-0-17-1.mjs` 执行（不修改 `scripts/run-smoke.js`）。仅使用已部署到 `test` 的全局 `@miniidealab/openlogos@0.17.1` 安装态入口，不得回退到工作区源码。

| 用例 ID | 用例名称 | 前置条件 | 操作步骤 | 预期结果 | 证据 |
|---|---|---|---|---|---|
| SMOKE-core-479 | 0.17.1 安装态 change-writer 参照对齐提示与 Codex 同步恢复 | 本机全局安装 `@miniidealab/openlogos` 版本为 `0.17.1`（与本次 `test` 部署回执一致）；在源码树外创建一次性临时目录，所有子进程显式将 `HOME`、`USERPROFILE` 指向临时目录，设置 `OPENLOGOS_DISABLE_CODEX_PERSONAL_SYNC=1` 与 `OPENLOGOS_SKIP_CODEX_PLUGIN_INSTALL=1`，并移除继承的 `OPENLOGOS_SMOKE_*`、`OPENLOGOS_DEPLOY_*` 环境变量 | 1. 执行全局 `openlogos --version` 并校验安装包 `package.json`、`asset-manifest.json` 版本均为 `0.17.1`，核对包内 `skills/change-writer/SKILL.md`、`skills/change-writer/SKILL.en.md` 与 `plugin/skills/change-writer/SKILL.md` 均含对应参照对齐原句；2. 在隔离临时项目执行 `openlogos init --ai-tool codex --locale zh`，读取 `.agents/plugins/openlogos/skills/change-writer/SKILL.md`，提取其「最小实现论证」段正文（避开 Codex 自动补入的 frontmatter 文件头），确认包含中文原句；3. 从临时项目的 `.agents/plugins/openlogos/skills/change-writer/SKILL.md` 中移除该原句并保存，确认已缺失后执行 `openlogos sync`；4. 重新读取该文件，确认「最小实现论证」段正文已恢复中文原句；5. 确认未在临时目录外触发个人插件写入，清理临时目录 | 全局安装版本、包内双语源文件与随包插件副本均含对应参照对齐原句；Codex 首次 `init` 正确写入 `.agents/plugins/openlogos/skills/change-writer/SKILL.md` 的「最小实现论证」段；移除该句后执行 `openlogos sync` 能准确恢复；全过程不触碰用户主目录 `~/plugins/openlogos` | 本次 `deploy_id`、安装版本号、入口 SHA-256、包内三文件与项目目标文件段落匹配结果、init/sync 退出码 |

### 执行窗口、隔离与证据要求

- **执行窗口**：仅在活跃提案为 `change-writer-reference-alignment` 且目标环境为 `test`（未设置 `OPENLOGOS_SMOKE_ENV` 或为 `test`）时执行；窗口外按既有 `recordSmokeNotApplicable` 写入显式 `skip`，不干扰其他提案。
- **环境隔离**：严格沿用 `scripts/smoke-project-hosts.mjs` 的进程隔离方式（`HOME`、`USERPROFILE` 指向临时目录，`OPENLOGOS_DISABLE_CODEX_PERSONAL_SYNC=1`，`OPENLOGOS_SKIP_CODEX_PLUGIN_INSTALL=1`，清理 `OPENLOGOS_SMOKE_*` 与 `OPENLOGOS_DEPLOY_*`），确保绝不修改宿主用户的 `~/plugins/openlogos` 与个人 marketplace。
- **reporter**：向 `OPENLOGOS_SMOKE_RESULT_PATH`（默认 `logos/resources/verify/smoke-results.jsonl`）写入 `SMOKE-core-479` 记录，包含 `id`、`status`、`timestamp`、`duration_ms`、`environment`、`target_environment`（正式 `test` 运行为 `test`）及脱敏证据；缺包、版本不符或任一断言失败均判 `fail` 并保留诊断信息。
