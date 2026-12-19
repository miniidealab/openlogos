# core-01-architecture-overview

## 一、架构总览
OpenLogos 由 CLI、规范源码、Skills、插件模板、静态文档站和示例项目组成。

## 二、系统组件
- `cli/`：核心命令、阶段判断逻辑、AI 工具资产同步逻辑和插件模板部署逻辑。
- `spec/`：方法论规范源码。
- `skills/`：OpenLogos 方法论 Skills 源码。
- `plugin/`、`plugin-codex/`、`plugin-opencode/`：宿主工具插件模板；其中 OpenLogos 官方插件只承载 OpenLogos 方法论技能。
- `website/`：文档站。
- `logos/resources/`：项目内真相源。
- 用户项目中的 `.agents/plugins/`、`.claude/skills/`、项目独立插件目录：项目 / 产品 / 仓库专属 Skill 的归属位置，不属于 OpenLogos 官方方法论命名空间。

## 三、技术选型
- 语言：TypeScript。
- CLI 运行时：Node.js。
- 文档站：Astro。
- 输出策略：文本 + JSON envelope。

## 四、部署约束
- CLI 与文档站可独立发布。
- 不依赖业务数据库。
- 主要外部依赖是宿主 AI 工具、npm 发布和站点托管。

## 五、非功能性约束
- 阶段判断必须确定性。
- 索引同步必须幂等。
- 变更门禁必须可追溯。
- 测试命令执行必须可选沙箱化，且沙箱结果必须可诊断、可降级、可强制失败。

## 六、项目索引目标
`logos/logos-project.yaml` 应明确：
- `tech_stack`
- `modules`
- `scenario_counter`
- `scenarios`（可选 `feature` 归属字段，见「二十、feature 功能分组模型层」）
- `feature_counter`（可选，AI 维护，仿 `scenario_counter`）
- `features`（可选，feature 分组注册表）
- `deployment_gates`
- `resource_index`

## 七、实现映射
| 场景 | 主要代码路径 | 主要测试路径 |
|------|-------------|-------------|
| S01 | `cli/src/commands/init.ts` | `cli/test/s01-init.test.ts` |
| S05 | `cli/src/commands/next.ts`、`cli/src/lib/flow-derive.ts` | `cli/test/s05-next.test.ts`、`cli/test/s11-flow-derive.test.ts` |
| S08 | `cli/src/commands/sync.ts` | `cli/test/s08-sync.test.ts` |
| S09 | `cli/src/commands/change.ts`、`merge.ts`、`archive.ts`、`cli/src/lib/proposal-lifecycle.ts`、`cli/src/lib/flow-derive.ts` | `cli/test/s09-change.test.ts`、`cli/test/s09-flow-derive-launched.test.ts` |
| S11 | `cli/src/commands/status.ts`、`cli/src/lib/proposal-lifecycle.ts`、`cli/src/lib/flow-derive.ts` | `cli/test/s11-status.test.ts`、`cli/test/s11-flow-derive.test.ts`、`cli/test/s09-flow-derive-launched.test.ts` |
| S13 | `cli/src/commands/verify.ts` | `cli/test/s13-verify.test.ts` |
| S14 | `cli/src/commands/launch.ts` | `cli/test/s14-launch.test.ts` |
| S15 | `cli/src/lib/sql-comments.ts` | `cli/test/s15-sql-comments.test.ts` |
| S16 | `cli/src/lib/json-output.ts` | `cli/test/s16-json-output.test.ts` |
| S17 | `cli/src/commands/module.ts` | `cli/test/s17-module.test.ts` |
| S18 | `cli/src/lib/sync-resource-index.ts` | `cli/test/s18-sync-resource-index.test.ts` |
| S19 | `cli/src/commands/smoke.ts` | `cli/test/s19-smoke.test.ts` |
| S20 | `cli/src/commands/adopt.ts` | `cli/test/s20-adopt.test.ts` |
| S21 | `cli/src/commands/deploy-done.ts` | `cli/test/s21-deploy-done.test.ts` |
| S22 | `cli/src/lib/flow.ts`、`cli/src/commands/flow.ts` | `cli/test/s22-flow.test.ts` |
| S23 | `cli/src/commands/watch.ts`（轮询 `collectStatusData`） | `cli/test/s23-watch.test.ts` |
| S24 | `cli/src/commands/next.ts`、`cli/src/lib/flow-derive.ts`（gate 查询助手） | `cli/test/s24-auto-gate.test.ts` |
| S25 | `cli/src/lib/flow-derive.ts`（三入口接入 resolved）、`cli/src/lib/flow.ts`（applyOverlay 校验）、`cli/src/commands/{status,next,watch}.ts`（node 级视图 / 错误信封） | `cli/test/s25-overlay-derive.test.ts` |
| S26 | `cli/src/lib/flow-cmd.ts`（cmd 求值器）、`cli/src/lib/flow.ts`（cmd_timeout schema + FlowErrorCode）、`cli/src/lib/flow-overlay-derive.ts`（pending 态 + 校验）、`cli/src/commands/{next,status,watch}.ts` | `cli/test/s26-cmd-predicate.test.ts` |
| S27 | `cli/src/lib/flow.ts`（overlay `set-loop` + loop schema 校验）、`cli/src/lib/flow-loop-derive.ts`（读 `LOOP_ITERS` + resolved loop → `loop_state`）、`cli/src/lib/flow-overlay-derive.ts` / `flow-derive.ts`（未收敛不推进）、`cli/src/commands/verify.ts`（写 `LOOP_ITERS` 账本）、`cli/src/commands/{next,status,watch}.ts`、`cli/src/i18n.ts` | `cli/test/s27-loop-iterate.test.ts` |
| S28 | `cli/src/lib/flow-derive.ts`（新增 `PHASE_KEY_TO_NODE_ID` + `resolveNextNode`，复用 `flow-overlay-derive.ts` 导出的 `STEP_TO_CURRENT_BUILTIN`）、`cli/src/commands/next.ts`（输出 `next_node` + 文本展示）、`cli/src/i18n.ts` | `cli/test/s28-next-node.test.ts` |
| S29 | `cli/src/lib/flow.ts`（`set-loop` 的 `set` 白名单扩入 `exhausted_gate` + 子结构校验、node 解析 `coverage_threshold`）、`cli/src/lib/flow-loop-derive.ts`（`loop_state` 派生 `exhausted_skippable`）、`cli/src/lib/flow-derive.ts`（fan-out 覆盖 `coverage_threshold` 判 done）、`cli/src/commands/next.ts`（`--auto` 在 `escalated && exhausted_skippable` 放行退出 gate） | `cli/test/s29-gate-fanout-loop.test.ts` |
| S30 | `cli/src/lib/flow.ts`（overlay `modify` 的 `(节点,字段)` cmd: 精确白名单 + 决策 B 双 cmd: + 空命令 + F·loop 正交校验）、`cli/src/lib/flow-derive.ts`（`markerName` 容忍 cmd:、`extractLaunchedMarkers` per-field 标 cmd-gate、`detectProposalStepViaFlow` 改 cmd-aware）、`cli/src/lib/flow-overlay-derive.ts`（内部 `pending_cmd` 扩到 builtin gate、派生 JSON 字段 `cmd_gate`、budget=1 共享）、`cli/src/commands/next.ts`（builtin gate cmd 求值入 budget=1 + 回灌 detection + 瞬态 proposal_step + `next_node` R3）、`cli/src/commands/{status,watch}.ts`（输出 `cmd_gate`、停门前、observe 不执行）、`cli/src/lib/flow-cmd.ts`（S26 求值器复用，不改） | `cli/test/s30-cmd-builtin-gate.test.ts` |

## 八、提案级部署决策架构
部署门禁分为两层：
- **模块级默认值**：`logos-project.yaml` 中 `modules[].deployment_required`、`modules[].smoke_required` 和 `deployment_gates` 描述模块在 Initial / launch 阶段的默认部署要求。
- **提案级决策**：活跃提案的 `proposal.md` 与 `tasks.md` 描述本次变更是否真的需要部署与 smoke。

运行态优先级：
1. 存在活跃提案时，`status` / `next` / JSON 输出优先读取提案级部署决策。
2. 提案级声明无需部署且无 `[deploy]` section 时，verify PASS 后进入 `verify-passed`，下一步为 archive。
3. 提案级声明需要部署且存在 `[deploy]` section 时，verify PASS 后进入 `ready-to-deploy`。
4. 部署完成后，只有提案级 `smoke_required: true` 才进入 `ready-to-smoke`。
5. 历史提案缺少结构化部署决策时，CLI 可回退到 `[deploy]` section 和模块级默认值，但必须标注 `deployment_decision_source`。

实现映射补充：
| 能力 | 主要代码路径 | 主要测试路径 |
|------|-------------|-------------|
| 提案级部署决策解析 | `cli/src/commands/status.ts`、`cli/src/commands/next.ts` | `cli/test/s05-next.test.ts`、`cli/test/s11-status.test.ts` |
| 提案模板部署影响字段 | `cli/src/i18n.ts`、`cli/src/commands/change.ts` | `cli/test/s09-change.test.ts` |
| JSON 输出部署决策 | `cli/src/commands/status.ts`、`cli/src/lib/json-output.ts` | `cli/test/s16-json-output.test.ts` |

## 八.A AI Skill 命名空间边界架构

OpenLogos 的 AI 资产同步由“官方方法论插件”和“项目专属技能”两条边界组成。

### Codex repo marketplace

Codex 新版推荐部署结构：

```text
<user-project>/
├── .agents/
│   ├── plugins/
│   │   ├── marketplace.json
│   │   ├── openlogos/
│   │   │   ├── .codex-plugin/plugin.json
│   │   │   ├── hooks/session-start.sh
│   │   │   └── skills/<openlogos-skill>/SKILL.md
│   │   └── <project-plugin>/
│   │       └── skills/<project-skill>/SKILL.md
│   └── skills/
│       └── <legacy-or-local-project-skill>/SKILL.md
├── .codex/
│   └── config.toml
└── AGENTS.md
```

规则：
1. `openlogos` 插件命名空间只由 OpenLogos CLI 维护，只包含 OpenLogos 方法论技能、OpenLogos SessionStart hook 和 OpenLogos 上下文注入逻辑。
2. 项目专属技能必须保留在项目插件命名空间或 repo-scoped local skill 目录；未知 skill 默认按项目资产处理。
3. `.agents/plugins/marketplace.json` 是 repo marketplace 入口，用于声明 `openlogos` 插件与项目插件并存；`sync` 可刷新 OpenLogos 条目，不删除或改写项目插件条目。
4. 历史 `.codex-plugin/` 继续作为兼容路径；迁移时只迁移 OpenLogos 自有资产，不吸收未知 `.agents/skills/*`。

### Claude Code 边界

Claude Code 中 OpenLogos 官方插件只承载 OpenLogos 方法论技能、guard 和 hook。项目专属技能推荐位于：

```text
<user-project>/
├── .claude/
│   └── skills/<project-skill>/SKILL.md
└── plugin/
    └── <project-plugin>/skills/<project-skill>/SKILL.md
```

规则：
1. OpenLogos 官方 Claude 插件不得把 `.claude/skills/*` 项目技能复制到 OpenLogos 插件 `plugin/skills`。
2. 项目插件若需要分发，应使用项目自己的命名空间，例如 `/adcn:release-guard`，不得使用 `/openlogos:*`。
3. `CLAUDE.md` managed block 负责说明边界，不负责重排项目技能目录。

### 实现映射补充

| 能力 | 主要代码路径 | 主要测试路径 |
|------|-------------|-------------|
| Codex repo marketplace 生成与兼容迁移 | `cli/src/commands/init.ts`、`cli/src/commands/sync.ts`、`plugin-codex/`、`.codex-plugin/` | `cli/test/s01-init.test.ts`、`cli/test/s08-sync.test.ts` |
| OpenLogos / 项目 Skill 归属判定 | `cli/src/commands/init.ts`、`cli/src/commands/sync.ts` | `cli/test/s01-init.test.ts`、`cli/test/s08-sync.test.ts` |
| Claude Code 项目技能边界说明 | `cli/src/commands/init.ts`、`cli/src/commands/sync.ts`、`cli/src/commands/launch.ts`、`plugin/` | `cli/test/s01-init.test.ts`、`cli/test/s08-sync.test.ts`、`cli/test/s14-launch.test.ts` |
| 生成文档与官网同步 | `spec/agents-md.md`、`spec/codex-plugin.md`、`website/` | `cli/test/s01-init.test.ts`、`cli/test/s08-sync.test.ts`、发布 smoke |

### 不变量
- 无项目专属 skill 的项目，生成的 OpenLogos 方法论体验应保持兼容。
- 已有项目专属 skill 的项目，执行 `init --ai-tool`、`sync` 或 `launch` 后，项目 skill 的路径、命名空间和内容不得被 OpenLogos 托管逻辑重写。
- AI 工具运行时上下文必须能表达“OpenLogos 方法论规则”和“当前仓库规则”的区别；若两者同时存在，项目规则可补充具体工程约束，但不得删除或绕过 OpenLogos 变更管理门禁。

## 九、verify 预执行架构
verify 预执行由 CLI 统一编排，RunLogos 等客户端只调用 `openlogos verify --format json`，不复制测试编排逻辑。

配置优先级：
1. 若配置 `verify.regression_command` 或 `verify.incremental_command`，启用两阶段模型。
2. 若未配置两阶段命令但配置 `verify.pre_run_command`，执行旧的单阶段全量测试模型。
3. 若均未配置，verify 保持兼容，直接读取现有 `verify.result_path`；覆盖不足时输出诊断与修复建议。

结果路径：
- `verify.result_path`：最终验收读取的逻辑结果路径。
- `verify.regression_result_path`：回归阶段结果路径，可选。
- `verify.incremental_result_path`：增量阶段结果路径，可选。
- 未配置阶段路径时，CLI 需要通过临时快照或等价机制避免增量阶段 reporter 清空回归结果。

合并策略：
- 默认 `last-write-wins`，同一用例 ID 以最后一次阶段结果生效。
- 合并结果写入 `verify.result_path`，供现有 `collectVerifyData` / 报告生成逻辑复用。
- 预跑命令状态、合并来源和诊断进入 `VerifyData` 与 JSON 输出。

实现映射补充：
| 能力 | 主要代码路径 | 主要测试路径 |
|------|-------------|-------------|
| verify 预执行与结果合并 | `cli/src/commands/verify.ts` | `cli/test/s13-verify.test.ts` |
| 初始化预跑配置推断 | `cli/src/commands/init.ts` | `cli/test/s01-init.test.ts` |
| sync 预跑配置补齐 | `cli/src/commands/sync.ts` | `cli/test/s08-sync.test.ts` |
| adopt 预跑配置推断 | `cli/src/commands/adopt.ts` | `cli/test/s20-adopt.test.ts` |
| verify JSON 预跑状态 | `cli/src/commands/verify.ts`、`cli/src/lib/json-output.ts` | `cli/test/s16-json-output.test.ts` |

## 九.A verify 结果账本一致性架构

verify 结果汇总在 `cli/src/commands/verify.ts` 中增加一致性校验层，位于 JSONL 解析 / last-write-wins 归一化之后、Gate 判定与报告写入之前。

### 数据流

```mermaid
flowchart TB
    A["读取 test-results.jsonl"] --> B["解析 JSONL 行"]
    B --> C["按 id last-write-wins 归一化"]
    C --> D["校验 schema 与 defined test IDs"]
    D --> E["校验统计不变量"]
    E --> F["计算覆盖率 / 通过率 / AC trace"]
    F --> G["计算 verify Gate"]
```

### 一致性校验职责

1. `parseJsonl` 或其后置归一化逻辑必须区分“可用于统计的合法结果”和“需要诊断的非法结果”，不得把非法 `status` 结果作为已执行但既非 pass / fail / skip 的幽灵行放入 PASS 路径。
2. `collectVerifyData` 必须获得以下诊断输入：
   - `invalid_result_lines`：不可解析 JSON、缺少 `id` / `status`、非法 `status`、`fail` 缺少 `error`；
   - `unknown_result_ids`：结果 ID 不属于已定义自动化用例；
   - `manual_result_ids`：结果 ID 对应 `[manual]` 用例；
   - `count_mismatches`：`passed + failed + skipped != executed`、`executed > defined`、`pass_rate < 100` 但无失败 / 跳过解释等。
3. `VerifyData` JSON 输出应增加可选 `consistency` 字段：
   ```json
   {
     "ok": false,
     "reasons": ["invalid_test_result_status", "unknown_test_result_id"],
     "unknown_result_ids": ["UT-S13-GHOST"],
     "invalid_results": [{"line": 2, "id": "UT-S13-X", "reason": "invalid_status"}],
     "count_mismatches": ["passed_failed_skipped_ne_executed"]
   }
   ```
4. 当 `consistency.ok === false` 时，`gate.result` 必须为 `FAIL`，`gate.reason` 必须为 `result_ledger_inconsistent` 或更具体的首个一致性错误码。

### 实现映射补充

| 能力 | 主要代码路径 | 主要测试路径 |
|------|-------------|-------------|
| verify JSONL schema 与结果账本一致性 | `cli/src/commands/verify.ts` | `cli/test/s13-verify.test.ts` |
| verify JSON consistency 字段稳定输出 | `cli/src/commands/verify.ts`、`cli/src/lib/json-output.ts` | `cli/test/s16-json-output.test.ts` |

### 兼容性

- 合法结果的 last-write-wins 行为保持不变。
- 没有非法行、没有未定义 ID、全部自动化用例通过的项目输出仍保持 PASS。
- 新增 `consistency` 字段是向后兼容字段；旧客户端可继续读取 `gate`，新客户端可用 `consistency` 展示更精确诊断。

## 十、verify / smoke 沙箱执行架构
OpenLogos CLI 需要在运行时层面支持测试命令隔离，避免外部测试脚本误写工作区。

### 配置优先级
1. `logos.config.json.verify.sandbox_mode` / `logos.config.json.smoke.sandbox_mode`
2. `sandbox_root`
3. `sandbox_deny_workspace_write`
4. 既有预跑 / smoke 命令配置

### 执行边界
- `verify` 与 `smoke` 的沙箱执行是 CLI 责任，不由外部客户端复制。
- 沙箱执行器只能回收配置声明的结果文件和报告文件。
- `always` 模式下，任何非白名单写入都应视为安全违规并导致失败。
- `auto` 模式下，若当前平台无法提供有效隔离，CLI 必须输出告警并在 JSON 中标记降级。

### 实现映射补充
| 能力 | 主要代码路径 | 主要测试路径 |
|------|-------------|-------------|
| verify 沙箱执行与结果回收 | `cli/src/commands/verify.ts`、`cli/src/lib/sandbox.ts`（新增） | `cli/test/s13-verify.test.ts`、`cli/test/s16-json-output.test.ts` |
| smoke 沙箱执行与结果回收 | `cli/src/commands/smoke.ts`、`website/scripts/smoke-releases.mjs` | `cli/test/s19-smoke.test.ts` |
| verify / smoke 沙箱配置同步 | `cli/src/commands/init.ts`、`cli/src/commands/adopt.ts`、`cli/src/commands/sync.ts` | `cli/test/s01-init.test.ts`、`cli/test/s20-adopt.test.ts`、`cli/test/s08-sync.test.ts` |
| 沙箱 JSON 诊断 | `cli/src/lib/json-output.ts`、`cli/src/commands/verify.ts`、`cli/src/commands/smoke.ts` | `cli/test/s16-json-output.test.ts` |

## 十一、DEPLOY_DONE 受控落标架构

部署完成状态由三类事实共同决定：

1. `VERIFY_PASS`：由 `openlogos verify` 根据验收门禁自动写入。
2. `[deploy]` section：由当前提案 `tasks.md` 描述部署执行任务，并由 `openlogos deploy-done` 成功后统一勾选。
3. `DEPLOY_DONE`：由 `openlogos deploy-done` 在前置条件全部满足后写入。

CLI 不提供通用 `deploy` 命令，因为实际部署动作依赖项目部署方案，可能包含 npm 发布、GitHub Actions、Cloudflare Pages、SSH、容器发布或其他外部步骤。CLI 只负责部署动作完成后的状态确认。

实现映射补充：

| 能力 | 主要代码路径 | 主要测试路径 |
|------|-------------|-------------|
| 部署完成落标命令 | `cli/src/commands/deploy-done.ts`、`cli/src/index.ts` | `cli/test/s21-deploy-done.test.ts` |
| 部署状态与下一步建议 | `cli/src/commands/status.ts`、`cli/src/commands/next.ts` | `cli/test/s05-next.test.ts`、`cli/test/s11-status.test.ts` |
| deployment-executor 调用命令 | `logos/skills/deployment-executor/SKILL.md` | `cli/test/s21-deploy-done.test.ts` |

状态一致性要求：
- `DEPLOY_DONE` 不得绕过 `VERIFY_PASS`。
- `DEPLOY_DONE` 不得在部署决策冲突时写入。
- `DEPLOY_DONE` 与 `[deploy]` section 全勾必须同步满足，状态机才可离开 `ready-to-deploy`。
- 重新写入 `DEPLOY_DONE` 时必须清理旧的 `SMOKE_PASS` / `SMOKE_FAIL`，因为旧 smoke 结论只对应旧部署环境。

资源索引同步要求：
- `logos-project.yaml` 的 `scenario_counter.next_id` 应从 `21` 推进到 `22`。
- `logos-project.yaml` 的 `scenarios` 应新增 `S21 标记部署完成`，模块为 `core`。
- `logos-project.yaml` 的 `resource_index` 应补录 `core-S21-deploy-done-marker.md`、`core-S21-test-cases.md` 和新增命令实现路径。

## 十二、initial phase 派生引擎（flow-derive）

M1 切片 B1 引入 `cli/src/lib/flow-derive.ts`，把 **initial 模块**的 phase 派生从硬编码的
`PHASE_KEYS` / `PHASE_SUBPATHS` 数组改为**从内置（builtin）flow 模型派生**，让声明式 flow
真正成为 `status` / `next` 的事实来源。行为严格 1:1 不变，由 golden 快照 + 全量测试 +
测试期并跑断言三重锁定。

### 引擎定位

- **数据来源 = builtin initial flow**（`spec/flow/initial.yaml` 经 loader 加载的内置模型），
  **本切片不应用项目 overlay**。理由：overlay（skip/add/modify/reorder）会按设计改变流程，
  属于有意的行为变更，与 1:1 目标冲突；overlay 驱动 status/next 留作后续独立切片。
- **launched 的 `detectProposalStep` 状态机不在本切片范围**（高风险改造留切片 B2），
  `flow-derive` 只服务 initial 模块。

### 派生流程

1. 求值各 node 的 `when` 上下文标志（`bootstrap` / `api_enabled` / `db_enabled` /
   `scenario_enabled` / `deployment_required` / `smoke_required`），不满足者标 skipped。
   - `deployment_required = module.deployment_required !== false && !skip_phases.includes('deployment')`；
   - `smoke_required = deployment_required && module.smoke_required !== false`
     （`module.smoke_required` 未声明视为 `true`，仅显式 `false` 才关闭）。
2. 按 `done_when` 判定每个 node：`dir_nonempty` / `file:<path>` / fan-out 场景覆盖；
   fan-out 节点输出覆盖数据 `{ total, covered, missing }`。场景文件匹配**保留 legacy
   `includes()` 子串匹配**（不采用 flow-spec §141 的 glob 精确匹配——glob 是未来的有意修正）。
3. 经 **code 侧 node-id → phase-key 映射表**（维护在 `flow-derive.ts`，使 `spec/flow/*.yaml`
   保持纯净）把 node 结果翻译为 `phase_progress` / 顶层 `phases[]` / `current_phase`。
   13 个节点 1:1 映射：`prd→phase.1`、`product-design→phase.2`、`architecture→phase.3-0`、
   `scenario-modeling→phase.3-1`、`api-design→phase.3-2-api`、`db-design→phase.3-2-db`、
   `deployment-design→phase.3-3-deployment`、`test-cases→phase.3-4a`、
   `orchestration-test→phase.3-4b`、`code→phase.3-5`、`verify→phase.3-6`、
   `deploy→phase.3-7-deploy`、`smoke→phase.3-8-smoke`。

### done 规则由消费端分别保持（两套 legacy 语义）

引擎只产数据，**done 判定规则由消费端各自套用，二者均与现状 1:1**：

- **场景阶段**（`phase.3-1` / `phase.3-4a`）：顶层 `phases[]` = 目录有任意文件即 done
  （any-present）；per-module `phase_progress` = 场景全覆盖才 done（all-present，产
  covered/total/missing）。
- **非场景阶段**：顶层 `phases[]` = 扫整个目录有任意文件即 done；per-module（多模块时）
  = 仅按 `{module}-` 前缀过滤后有任意文件即 done。

### 消费方与约束

- `status` 的 `deriveModulePhaseProgress` 与顶层 `phases[]` 改用引擎数据，JSON 输出 shape
  不变；`next` 的 initial 路径消费引擎派生的 `current_phase`（launched 路径不动）。
- **并跑断言仅存在于测试期**：在测试套件里对同一 fixture 同时跑新引擎与旧
  `deriveModulePhaseProgress` / `phases[]` 并断言相等，**不进入生产 CLI 路径**——生产路径
  直接用新派生，运行时绝不因断言导致 status/next 崩溃。

## 十三、launched 变更生命周期派生引擎（flow-derive）

M1 切片 B2 把 **launched 模块**的变更生命周期判定 `detectProposalStep`（11+ 态 `ProposalStep`
状态机）改为从**内置（builtin）launched flow**（`spec/flow/launched.yaml`）派生，新增
`detectProposalStepViaFlow(proposalDir, moduleDefaults)`，让声明式 flow 也成为 launched 路径的
事实来源。行为严格 1:1 不变，由 golden 快照 + 全量测试 + 测试期并跑等价断言三重锁定。

### 先抽公共 lib 断循环依赖

为让 `flow-derive.ts` 能复用 launched 判定所依赖的纯函数，又不与 `status.ts` 形成运行时循环依赖，
先把这批 proposal-lifecycle 纯函数下沉到新的 `cli/src/lib/proposal-lifecycle.ts`：
`resolveProposalDeploymentDecision` / `parseTaskSections` / `getDeploySectionSummary` /
`hasSmokeCasesForProposal` / `isProposalTemplateFilled` / `isTasksTemplateFilled` /
`countMergeableDeltaFiles` / `allTasksChecked` / `getDeployTasks`，以及
`detectProposalStep` 本身。`status.ts` 改为从该 lib `import` 并 **re-export**（对外接口不变），
`flow-derive.ts` 依赖该 lib。该下沉与 B1 把 `listFiles` 下沉到 `cli/src/lib/list-files.ts` 同理。

### 引擎定位（诚实的范围边界）

launched flow 红利是**部分的**：`launched.yaml` 提供**节点序列 + 各节点 `done_when`/`fail_when`**，
但 `detectProposalStep` 的两类核心逻辑作为**引擎派生规则保留、不下沉到 flow**：

- **marker 优先级（非对称，须精确复刻）**：`VERIFY_FAIL` 是**全局最先**判定（在 template 检查、
  merge、deploy 之前）；而 `SMOKE_FAIL` / `SMOKE_PASS` **不是全局优先**——仅在 `VERIFY_PASS`
  成立、需要部署、`DEPLOY_DONE` 存在且 deploy 任务全勾之后的 deploy 子块内才评估，否则仍停在
  `ready-to-deploy`（对照 `status.ts` 旧 `detectProposalStep`：`VERIFY_FAIL` 在最前 vs
  `SMOKE_FAIL`/`SMOKE_PASS` 在 deploy 子块内）。
- **提案级部署决策**：`resolveProposalDeploymentDecision`（含冲突态、`deployment_required` /
  `smoke_required` 是否需要、deploy 任务勾选）继续复用——`launched flow` 的 `deployment_required` /
  `smoke_required` 取**提案级**决策（见 flow-spec §163），**不得**回退到模块默认。
- **section 完成语义按 legacy**：`done_when: section_complete:<tag>` 须按旧 `detectProposalStep`
  实现为 **`total > 0 && checked === total`**（present-but-empty 的 `[delta]`/`[code]`
  **不算完成**），**不**采用 flow-spec §184 字面的"全部勾选或不存在"（否则空 section 会让状态漂移）。

即 B2 = 「节点序列声明化 + 规则仍在引擎」，与 B1 中 fallback-skip / 多模块交集留在引擎同理。

### 派生流程

`detectProposalStepViaFlow` 按 `launched.yaml` 的节点顺序（propose → merge → implement →
deliver → close）求值各节点的 `done_when` / `fail_when`，叠加上述引擎规则映射为 `ProposalStep`：

1. **全局优先**：`fail_when: marker:VERIFY_FAIL` 命中 → `verify-failed`（最先判定，先于 template /
   merge / deploy）。
2. **propose 子流程**：`done_when: proposal_package_filled`（proposal.md + tasks.md 均脱模板）未满足
   → `writing`；`write-delta` 节点 `done_when: section_complete:delta` 未满足（`[delta]` 存在且未全勾）
   → `delta-writing`，全勾 → `ready-to-merge`；纯代码提案（无 `[delta]`，`when: delta_required` 为假）
   整段跳过 merge。
3. **merge 子流程**（`when: delta_required`）：`generate-merge-prompt` 的
   `done_when: any_present:[MERGE_PROMPT_GENERATED, MERGE_PROMPT.md]` 满足而 `apply-merge` 的
   `done_when: any_present:[SPEC_MERGED, MERGED]` 未满足 → `merge-generated`。
4. **implement 子流程**：`code` 节点 `done_when: section_complete:code` 未满足 → `coding`，满足
   （或纯代码提案无 `[delta]` 时直接评估 `[code]`、旧格式无 section 兜底）→ `ready-to-verify`；
   `verify` 节点 `done_when: marker:VERIFY_PASS` 满足后进入 deliver。
5. **deliver 子流程**：经 `resolveProposalDeploymentDecision` 取提案级决策——
   决策冲突或 `deployment_required !== true` → `verify-passed`；需部署但无 deploy 任务、或
   `DEPLOY_DONE` 缺失、或 deploy 任务未全勾 → `ready-to-deploy`；满足后在 deploy 子块内按
   `fail_when: marker:SMOKE_FAIL` → `smoke-failed`、`done_when: marker:SMOKE_PASS` → `smoke-passed`、
   `smoke_required=false` → `deploy-done`、`smoke_required=true`（或未声明但存在 smoke 用例）→ `ready-to-smoke`。

### 消费方与约束

- `status` 的 `detectProposalStep` 调用点切换到 `detectProposalStepViaFlow`；旧
  `detectProposalStep` 保留导出，供测试期并跑对照。`active_change.proposal_step` 的 JSON 契约
  （`cli-json-output` 的 `proposal_step` 枚举）保持不变——这正是 1:1 目标。
- `next` 经 `collectStatusData` 消费同一 `proposal_step` 映射到 `action` / `detail`，间接受益但行为不变。
- **并跑断言仅存在于测试期**：在测试套件对同一 fixture 同时跑 `detectProposalStepViaFlow` 与旧
  `detectProposalStep` 并断言相等，覆盖全部 `ProposalStep` 态与边角，**不进入生产 CLI 路径**——
  生产路径直接用新派生，运行时绝不因断言导致 status/next 崩溃。

## 十三点一、slice 子流程派生与 ready-to-implement 驻留态（split-slice-planner-stage）

把 `[code]` 切片划分从 plan 段（merge 前、`change-writer`）剥离为 spec-complete 之后的独立 `slice` 子流程（`spec/flow/launched.yaml` 节点 `plan-slices`，`skill: slice-planner`），并在 `detectProposalStepViaFlow` 的节点序列中于 **merge 子流程与 implement 子流程之间**插入前置门禁。

### spec-complete 统一信号

1. 含 `[delta]` 的提案：只有 `SPEC_MERGED` / `MERGED` 存在，才表示 delta 已合并进主规格。
2. 无 `[delta]` 的纯代码提案：不进入 `write-delta`，但必须通过 `openlogos merge <slug>` 执行 no-op merge 并写入 `SPEC_MERGED`，表示 no-delta spec-complete。
3. `SPEC_MERGED` 的新写入内容应为可解析审计对象，至少包含：

```json
{
  "type": "no_delta_spec_complete",
  "reason": "pure-code proposal has no spec delta",
  "completed_at": "..."
}
```

### 新增派生阻塞

- `spec-complete-required`：`code_required==true`，但提案未完成 spec-complete。该状态输出 `reason:"no_delta_spec_marker_missing"` 或等价诊断，`next_node` 不得指向 `plan-slices`。
- `test-id-required`：spec-complete 已完成，且 `code_required==true`，但相关真实 `UT-*` / `ST-*` / `SMOKE-*` ID 不可解析。该状态输出 `reason:"code_change_requires_real_test_ids"` 或等价诊断，`next_node` 不得指向 `plan-slices`。

### `ready-to-implement`

仅当 spec-complete 已完成、测试 ID 已稳定、`code_required==true` 且 `SLICES_APPROVED` 不存在时，才能派生 `ready-to-implement`。该驻留态内部仍按 `tasks_code_filled` 二分：

- `[code]` 未脱模板：前沿是 `plan-slices`，宿主派发 `slice-planner`。
- `[code]` 已脱模板：前沿是 `slice-exit` 门，宿主不得重派 `slice-planner`。

### driver 边界

RunLogos 等宿主不得自行用 `delta_required==false` 推断可以派发 `slice-planner`。宿主必须消费 OpenLogos `next/status` 的结构化前沿：只有 `next_node.id=="plan-slices"` 且无阻塞诊断时才派发 `slice-planner`。

## 十三点二、缺失 [code] section 的代码必需态兜底

S32 的 `slice` 子流程以 `when: code_required` 控制是否进入切片规划。该谓词不能只由 `tasks.md` 是否存在非空 `[code]` section 推导，否则会把“上游产物漏掉 `[code]` 标题”误判成“纯文档提案无需代码”，导致 merge 后直接进入 verify。

### `code_required` 的来源

`code_required` 是提案级语义谓词，来源包括：

- `tasks.md` 存在 `## [code]` section（空 section 也表示需要 merge 后规划切片）；
- `proposal.md` 声明代码级修复，或变更范围包含 CLI 派生、业务代码、测试代码、runner、reporter、面板展示等实现对象；
- delta 新增或修改实现相关 `UT-*` / `ST-*` / `SMOKE-*` 测试用例；
- delta 文字要求后续代码实现、测试 reporter 或 golden 更新。

### 缺失 `[code]` 的派生

当 `SPEC_MERGED` 在场且 `code_required==true` 时：

- `tasks.md` 缺失 `## [code]` section 是 `tasks-code-section-missing`，不是 `code_required=false`；
- 派生仍落 `ready-to-implement`，`next_node.id=="plan-slices"`；
- `slice-planner` 可以创建缺失的 `## [code]` section 并写入真实切片；
- `next --auto` 不得消费 `slice-exit`、不得写 `SLICES_APPROVED`、不得进入 `coding` / `verify`。

### implement loop 前置

S31 的 implement loop 只能在 `SLICES_APPROVED` 存在，或 `[code]` 切片确已规划并经 slice-exit 门确认后进入。缺失 `[code]` 的代码必需态不得输出会驱动宿主 `_loopRepair()` 或 canonical verify 的前沿。空 `[code]` 退化为 `tests_green` 仅适用于明确无需代码的纯文档提案。

## 十四、watch 与 next --auto（skip-gate）架构

M1 切片 C 在已就绪的派生层（A `flow show` + B1 initial 派生 + B2 launched 派生）之上补两个新能力，让 M1 的「声明式可编排 + 实时观测 + 基础自动化」闭环。

### watch（实时观测，只读）
- `cli/src/commands/watch.ts` 轮询 `collectStatusData`（与 `status` 同一派生数据源），**启动先输出一次初始快照**，之后**仅在派生 `data` 深比较变化时**输出，每条含 `seq` / `timestamp`。
- 继承 `--module` 过滤；`--interval` 默认 2s；`--format json` 输出行分隔 JSON 流；Ctrl-C / SIGINT 优雅退出。
- **只读、A 架构一致**：不写文件、不推进状态、不接入 status / next 写副作用。watch 的 `status` 与 `openlogos status` 的 `data` 严格同构。

### next --auto（skip-gate，最小 A 方案）
- `cli/src/commands/next.ts` 新增 `--auto`；gate 查询助手在 `cli/src/lib/flow-derive.ts`，从内置 launched flow 取某停顿步（`proposal_step`）对应 subflow gate 的 `skippable`。
- **gate 范围（精确锁定）**：
  - **propose 出口 gate（`skippable:true`）→ `ready-to-merge`**：auto 下放行。
  - **deliver 入口 gate（`skippable:false`）→ `ready-to-deploy`**：auto 下仍卡住。
  - `smoke` **无对应 gate**，`ready-to-smoke` 不在范围；initial 的 WHY/WHAT 建议门本轮不接入（仅 schema 预留）。
- **A 架构一致**：引擎只派生"此 gate 可跳 + 当前 auto → 视为通过"，是否进入 auto 由宿主（`--auto`）决定。

### GATE_AUTO_PASSED 纯审计语义
- 文件 = 活跃提案目录下 JSONL 审计日志（`logos/changes/<slug>/GATE_AUTO_PASSED`）。
- 每次 auto 放行**总是追加一行** `{gate_id, proposal_step, timestamp}`（**不去重、不覆盖**）。
- **纯审计、不改变派生**：默认 `next`（无 `--auto`）与 `status` **忽略**该文件、输出 1:1 不变——绝不因其存在而让默认 `next` 自动越过 gate。
- **幂等**仅指对默认 `next`/`status` 的派生结论无影响、可安全重跑，并非审计去重。

### 边界与零漂移约束
- **默认 `next`（无 `--auto`）与 `status` 严格 1:1 不变**，由 `golden-baseline.test.ts` 锁定零漂移；`--auto` 与 `watch` 均为纯 opt-in 新能力。
- 本切片**不做**（M2）：overlay 驱动派生、loop 真迭代、`cmd:` 谓词。
- 切片 C 完成后，M1 的「派生层（A/B1/B2）+ 实时观测 + launched skip-gate」闭环；initial 建议门的 gate 化属已知后续项。

## 十五、overlay 驱动派生架构（flow-overlay-derive）

M2 切片 1a 把派生引擎 `cli/src/lib/flow-derive.ts` 的三个入口（initial / launched / gate）从
`loadBuiltinFlow(lifecycle)` 改为读 **resolved flow**：

```
resolved = applyOverlay(loadBuiltinFlow(lifecycle), readOverlay(root, lifecycle))
```

复用 `cli/src/lib/flow.ts` 中 `flow show --resolved` 已有的同一套合并件，**不新造合并器**。

**1. node→维度映射**：`NODE_TO_PHASE_KEY` 仍只覆盖 13 个内置节点；overlay `op:add` 节点无 phase key /
proposal_step，经 node 级视图（`overlay_nodes` / `current_node`，见 `spec/cli-json-output.md`）承载，
参与 current 选取与 next 建议。

**2. 校验分层（与 flow show 解耦）**：
- `applyOverlay`（结构层）保持宽松，仅新增**拦截 `op:modify` 覆盖 `id`**（`FLOW_SCHEMA_INVALID`）——
  故 `flow show --resolved` 仍可展示结构合法节点，**现有 S22 测试不受影响**。
- **派生入口**（语义层）校验：overlay-add 节点须有可求值 `done_when`/`produces` 组合；
  launched 上对 builtin 节点的 `skip`/`reorder` 视为非法——均抛 `FlowError(FLOW_SCHEMA_INVALID)`。

**3. launched 的 marker 驱动约束**：`detectProposalStepViaFlow` 由各节点 marker/section 按固定优先级判定 step、
**不消费 flow 顺序**；故 launched builtin `skip`/`reorder` 本切片不生效并 fail loud；`add`/`modify` 生效。
其中 `modify` 对**经 flow 读取的 marker 名**（verify/deploy/smoke 节点的 `markerName`）生效；
`section_complete:*` 的 tag（`delta`/`code`）由 `parseTaskSections` 固定读取，**本切片不承诺经 modify 覆盖**。
launched current 落 overlay-added 节点时 `proposal_step` = 前序最近 builtin step（无前序则 `writing`）。

**4. 命令层错误信封**：`status`/`next`/`watch` 捕获派生 `FlowError`，JSON 模式输出
`makeErrorEnvelope(command, e.code, e.message)`（用 `e.code` 不硬编码）到 stderr、非零退出；`watch` 不进入/停止轮询。

**5. 安全红线**：无 overlay 文件时 `resolved == builtin`，`NODE_TO_PHASE_KEY` 全命中、无新增节点、node 级字段全省略 →
派生与机器输出逐字节不变 → `golden-baseline.test.ts` 零漂移。

**边界**：本切片不含 `cmd:` 谓词、loop 真迭代（属 S26 及之后）。

## 十六、cmd: 谓词求值架构（flow-cmd-predicate）

M2 切片 1b 点亮 `cmd:<command>` 谓词（**仅 overlay-add 节点**），让节点完成判定由命令退出码决定。

**1. 求值器 `cli/src/lib/flow-cmd.ts`**：`spawn(cmd, { shell: true, cwd: 项目根, detached: POSIX })`；两级超时（节点级 > 项目级 `flow.cmd_timeout_seconds` > 60s，均须整数 ≥1）；
stdout/stderr 持续 drain、每路尾部 ≤64KiB 截断、不写父进程 stdout；返回 `{ exitCode, timedOut }`；仅 child_process `'error'` 事件抛错（→ `FLOW_CMD_SPAWN_FAILED`），命令不存在按 exit 127/9009 非 0 返回；超时尽力杀进程树（POSIX 进程组 / Windows `taskkill /T`）。暴露仅测试用 `opts.shell?`。

**2. 双模式派生**：
- **观察派生（status/watch）**：`cli/src/lib/flow-overlay-derive.ts` 对 `cmd:` overlay-add 节点**不执行**、态 = `pending`（`OverlayNodeState` 枚举追加 `pending`），阻断后续推进。
- **求值派生（next）**：`cli/src/commands/next.ts` 对当前 cmd 节点执行一次（先 `fail_when:cmd` 后 `done_when:cmd`）；exit 0 瞬态续推、不落盘；**cmd budget = 1**（续推后遇下一个 cmd 节点停为 current/pending）。

**3. 校验**（`flow-overlay-derive.ts` 派生入口）：`cmd:` 仅 overlay-add（builtin modify-cmd → `FLOW_SCHEMA_INVALID`）；禁同节点双 cmd；`cmd_timeout_seconds` < 1 → `FLOW_SCHEMA_INVALID`。`FlowErrorCode` 扩展 `FLOW_CMD_SPAWN_FAILED`。

**4. 结果字段**：next success envelope 带 `cmd_node_id` / `cmd_predicate_field` / `cmd_exit_code` / `cmd_timed_out` / `cmd_satisfied`（仅本次执行 cmd 时出现）。

**5. 安全红线**：内置模板零 `cmd:`、无 cmd 节点的项目派生与机器输出逐字节不变 → `golden-baseline.test.ts` 零漂移。

**边界**：不含 loop 真迭代、测试绿收敛、modify-cmd-on-builtin（属 M2 后续）。

## 十七、loop 真迭代派生架构（flow-loop-iterate）

M2 切片 2 把 implement（code/verify）子流程的 `loop { until: tests_green, max_iters }` 从 M1 的退化环（仅解析、不驱动）点亮为**真迭代派生**。严格 **A 被动派生**：OpenLogos 只派生「第几轮 / 是否收敛 / 是否升级 gate」，**不自驱动跑测试**——迭代由 working_agent 修复后重跑 `openlogos verify` 推进，CLI 只读账本派生措辞与进度。

### 激活条件（仅 overlay，守 golden 零漂移）

- builtin `initial.yaml` / `launched.yaml` 的 implement subflow 保持 `loop: { until: tests_green, max_iters: 1 }`（**模板零变更**）。
- 仅当 resolved 的 implement subflow `max_iters > 1`（经 overlay `set-loop` 改写）才进入真迭代派生：verify 写账本 + status/next/watch 派生 `loop_state`。未激活时所有派生与机器输出逐字节不变。
- **initial 多模块不支持（不激活）**：verify 是项目级单次测试运行，无法把一次 run 归属到某模块的 loop——故 initial 多模块即便 overlay 写了 `max_iters>1` 也**不激活**（不写账本、不输出 `loop_state`、派生退化为旧行为）。
- initial 单模块 / launched（单提案）两条 implement 走**同一套 loop 派生引擎**，仅在激活处生效。

### overlay `set-loop`（subflow 级能力）

- `cli/src/lib/flow.ts` 的 `applyOverlay` 新增 op **`set-loop`**：按 `subflow:<id>` 定位子流程、把 `set` 合并到该 subflow 的 `loop`（节点级 skip/add/modify/reorder 不变）。

  ```yaml
  - op: set-loop
    subflow: implement
    set: { max_iters: 3 }      # until 缺省沿用 builtin 的 tests_green
  ```

- **`set` 字段白名单**：`set` 仅允许 `max_iters` / `until`；`max_iters` 须整数 ≥1、`until` 仅枚举 `tests_green`；出现任何未知 key（如 `exhausted_gate`）→ `FLOW_SCHEMA_INVALID`（**不静默保留、不进 resolved flow**）。非法 subflow / 缺 `set` 亦 → `FLOW_SCHEMA_INVALID`。

### `LOOP_ITERS` 迭代账本（verify 写、单向追加）

迭代计数来源 = `openlogos verify` 追加 `LOOP_ITERS`（append-only JSONL，与 `GATE_AUTO_PASSED` 同理念），由 **CLI 主进程在 workspace 追加**，**不交给 pre-run 命令写**（否则需处理 sandbox allowed-write 白名单）。

- **写入时机/责任**：仅 loop 激活时，在 verify **算出 gate 结果（PASS/FAIL）之后**——紧接 `collectVerifyData` + sandbox 降级、取最终 `data.gate.result`——的**一段不依赖 guard 的共享路径**写，**而非**只在 launched 的 marker（guard）块里。launched 额外写 marker（`VERIFY_PASS`/`VERIFY_FAIL`）+ 写账本；**initial 不进 guard 块、只写 `LOOP_ITERS`**。
- **行结构**：`{ iter, node: "verify", result: "pass" | "fail", module, timestamp }`。`result` 取 verify 是否测试绿（PASS=pass / FAIL=fail），与 verify 节点 `done_when: marker:VERIFY_PASS` / `fail_when: marker:VERIFY_FAIL`（launched）一致。
- **`iter` 计算**：追加前 `iter = 同 module 已有行数 + 1`（**按 module 过滤后计数**，与读取侧 `iteration` 对齐），**不取整文件总行数**（initial 账本含多 module 行时整文件行数会串号）。
- **配置类早退不写**：`NO_TEST_RESULTS` / `NO_TEST_CASES` / `PROJECT_NOT_INITIALIZED` 等早退（`process.exit(1)`）**不计为一次迭代**、不写账本——它们是环境/配置错误，不是一次"测试未绿"的轮次。
- **路径与隔离**：launched 写 `logos/changes/<slug>/LOOP_ITERS`（提案级 episode）；initial 写 `logos/resources/verify/LOOP_ITERS`（项目级，行带 `module` 字段，派生按当前 module 过滤）。**launch 后** initial 账本仅作历史产物，launched 派生**只读提案目录账本**，绝不读 initial 账本。
- **写入侧 module 来源**：launched = `guard.module`（活跃提案归属模块）；initial 单模块 = 该唯一模块；initial 多模块 = 无法归属 → 不写账本（loop 视为未激活）。

### loop 派生引擎（`flow-loop-derive.ts`）

新增/扩展 `cli/src/lib/flow-loop-derive.ts`（或并入 `flow-overlay-derive.ts`）：读 `LOOP_ITERS` 账本（**按当前 module 过滤**）+ resolved implement loop，产 `loop_state`，**仅 `max_iters>1` 激活时产出，否则返回 null**（golden 零漂移）。

派生语义（A 被动派生）：

- `iteration` = `LOOP_ITERS`（按当前 module 过滤后）行数（已完成的 verify 轮次）。
- `converged` = 最后一行 `result == "pass"`（tests_green）。
- `escalated` = `iteration >= max_iters && !converged`。

### 出环条件 = `converged`，覆盖内节点 `done_when`（R2/R8）

loop 激活时，implement subflow 的出环（done）以 `loop_state.converged` 为准，**覆盖其内节点（含 verify）各自的 `done_when`**。关键修正：initial 的 verify 节点 `done_when: file:logos/resources/verify/acceptance-report.md`，而 `openlogos verify` 无论 PASS/FAIL 都会写该报告——若不覆盖，initial 首次 FAIL 会被误判为 done、错误推进到 deploy/launch。

「未收敛不得推进」必须落到**每条**会判定 verify/implement 完成的派生入口，否则 `current_phase` / `proposal_step` 仍按旧 `done_when` 前进：

- `flow-overlay-derive.ts` 的 node 级走查（`current_node`）；
- `deriveModulePhaseProgressViaFlow`（`flow-derive.ts`）：initial per-module verify phase（原判 = 报告文件存在 → 改由 `converged` 把关）；
- 顶层 phases 扫描（`status.ts` `phase.done = listFiles(...)` 扫 `acceptance-report.md`）；
- `detectProposalStepViaFlow`（launched）：marker 已 FAIL-safe → **只保持既有 step 枚举、不在此函数引入文案职责**（loop 未收敛/escalated 的文案放在 next/status 消费 `loop_state` 的层）。

统一原则：loop 激活且 `!converged` 时，verify/implement 视为**未完成**，上述各路径一律不推进到 deliver/deploy/launch。

### 达上限升级 = loop 退出 human gate（本切片不可 overlay 覆盖）

`escalated` 时派生为 implement subflow 的退出 gate（human），`skippable` 本切片固定 `false`，`gate_id = gate:<subflow_id>:loop-exhausted`（如 `gate:implement:loop-exhausted`）。next `--auto` 在 escalated 时输出 `gate_id` + `skippable:false`、照常阻塞、**不 auto-pass、不写 `GATE_AUTO_PASSED`**（与现有 deploy gate `skippable:false` 在 auto 下行为一致）。

「继续迭代」= 人类把 `max_iters` 调大（overlay `set-loop`）→ `iteration >= max_iters` 不再成立 → `escalated` 自动解除；或直接修到测试绿（`converged`）出环。**gate 本身不重置计数**。`loop-exhausted` **不是新的 `proposal_step` 枚举值**——`proposal_step` 保持现有 13 值集合不变，「是否达上限」只由 `loop_state.escalated` + `next --auto` 的 `gate_id`/`skippable` 表达（复用既有字段，非新字段）。

### `loop_state` JSON 契约与挂载位置

仅激活时输出，否则省略（golden 零漂移）：

```json
"loop_state": {
  "subflow_id": "implement",
  "until": "tests_green",
  "max_iters": 3,
  "iteration": 2,
  "converged": false,
  "escalated": false
}
```

挂载与 `overlay_nodes` / `current_node` 同构：有 `modules[]` 的项目挂 `modules[].loop_state`（按模块）；legacy 无 `modules[]` 才回退顶层 `loop_state`；`next` 同步挂 `next.modules[].loop_state`、顶层仅 legacy fallback；`watch.data`（与 status 同构）继承同样规则。next 措辞：未收敛 & `iteration < max_iters` → 「第 N/M 轮未绿 → 修复后重跑 `openlogos verify`（继续迭代）」；`escalated` → 「已达迭代上限仍未绿 → 升级人类确认点」；收敛 → 出环续推。

### Episode 边界与状态回退

一个提案的 implement loop = 一个 episode，账本随提案目录走、`archive` 时随提案归档/清理；initial loop = 项目级 episode（账本按 module 过滤），launch 后仅历史产物。收敛后再改再 verify 时复用现有 verify 行为：再次 FAIL 会清除 `VERIFY_PASS` 及下游 `DEPLOY_DONE` / `SMOKE_PASS` / `SMOKE_FAIL` marker → verify 节点回到"未 done" → `converged` 转 false → implement loop 重新打开；账本续写，`iteration` 继续增长、`converged` 反映最后一次结果。该回退对 launched 与 initial 一致（initial 由 `converged` 出环规则保证不被 report 文件误判为已完成）。

### 安全红线（零漂移）

无 loop 激活的项目（含**所有** golden fixture）：verify 不写账本、`loop_state` 省略、出环判定回退到既有 `done_when` → status / next / watch 输出逐字节不变 → `golden-baseline.test.ts` 零漂移。

**边界**：本切片不做 `exhausted_gate.skippable` 的 overlay 覆盖、不做"无人值守放行非收敛代码进入交付"（auto bypass 非收敛，语义危险，留独立切片）；initial 多模块 loop 为已知不支持项（读取侧 module 过滤仍保留作防御）。

## 十八、next_node 编排提示派生架构（flow-next-node）

S28 让 `openlogos next` 输出 **`next_node`**——把「本次 `next` 响应**最终建议处理的真实 flow node**」的编排提示（`skill` / `working_agent` / `review_agent` / `pre_script` / `post_script`）以**机器可读字段**透出，让宿主据此照「乐谱」编排（派哪个 skill/agent、是否跑脚本），不再回去读 `CLAUDE.md` 的 Phase→skill 散文映射。严格 **A 被动派生**：OpenLogos 只**声明**节点的 hints，**不映射 agent、不执行 script**——如何映射真实 agent、是否执行 script 由宿主权限模式决定（与 §十一信任边界一致）。本切片**有意**为 `next` 新增输出字段，故 `golden-baseline.test.ts` 的 `next --json` 快照需**重新 baseline**（`status`/`watch`/`flow show` 快照不变）。

### 字段定义（全套编排提示）

`next_node` = 取自 **resolved flow（含 overlay）** 的目标节点的 hints：

```json
"next_node": {
  "id": "code",
  "name": "代码实现",
  "subflow_id": "implement",
  "skill": "code-implementor",
  "working_agent": null,
  "review_agent": null,
  "pre_script": null,
  "post_script": null
}
```

- `id` / `name` / `subflow_id` 为 `string`；`skill` / `working_agent` / `review_agent` / `pre_script` / `post_script` 为 **`string | null`**（这 5 个字段固定存在、用 `null` 表示无绑定，如 verify/deploy/smoke 的 `skill` 为 `null`）。消费方**不得**把 `skill` 当作必有 `string`。
- 五个编排字段均为**不透明标签**：OpenLogos 不解释、不校验、不驱动；overlay `modify code set:{review_agent: my-reviewer}` 会**如实反映**为 `next_node.review_agent = "my-reviewer"`（overlay 重绑 agent 是关键价值）。
- builtin 模板里 `working_agent` / `review_agent` / `pre_script` / `post_script` 多为 `null`（留用户 overlay 填），`skill` 多已填（prd→prd-writer、code→code-implementor…；verify/deploy/smoke 由 CLI 驱动、`skill` 为 null）。

### 派生引擎：`resolveNextNode`（默认前沿节点 → resolved flow 取 hints）

`resolveNextNode(...)` 解析「最终建议处理节点」，再从 **resolved flow** 按 id 取该节点的 `{id,name,subflow_id,skill,working_agent,review_agent,pre_script,post_script}`。**默认 = 当前前沿节点**，三路解析（A 被动，复用既有映射）：

1. **overlay-added 当前节点**：`current_node` 存在 → 直接取该节点；
2. **launched builtin**：`STEP_TO_CURRENT_BUILTIN[proposal_step]` → builtin 节点 id；
3. **initial builtin**：`current_phase` → builtin 节点 id——经**显式新增的 `PHASE_KEY_TO_NODE_ID` map/helper**（`flow-derive.ts`）映射。**【R6】严禁拿正向表 `NODE_TO_PHASE_KEY` 反查**（避免实现误用），phase key → node id 是单独维护的显式表。

**单一来源约束**：`STEP_TO_CURRENT_BUILTIN` 当前是 `flow-overlay-derive.ts` 的私有常量；`resolveNextNode` 须**复用这唯一一份**（将其 export 后复用），**禁止复制第二份 step→node mapping** 以防漂移。

**挂载位置**（与 `current_node` / `loop_state` 同构）：有 `modules[]` → `modules[].next_node`；legacy 无 `modules[]` → 顶层 `next_node`。无目标节点（见下省略规则）则整体省略 `next_node`。

### 默认前沿的例外（R3 / R4 / R5 / R7）

`next_node` **仅当当前建议指向一个真实 flow 节点时输出**；以下例外覆盖或省略默认前沿：

- **【R3】cmd 瞬态求值续推**：`next.ts` 先 `cmdEval` 当前 pending cmd 再 `collectStatusData(cmdEval)` 续推（flow-spec §12 cmd 双模式「exit 0 本次响应内视为 done 并续推」）。故 `next_node` 取 **cmdEval 回灌后的最终建议处理节点**：
  - cmd done（exit 0）续推 → 指向续推后落到的节点（**不**指向刚求值已 done 的 cmd 节点）；
  - cmd 失败 / 超时 → 节点未完成，指向该 cmd 节点（需重跑）；
  - budget=1 遇第二个 cmd → 指向第二个 pending cmd 节点。
- **【R4】`--auto` gate 自动放行**：`gate_auto_passed === true` → **省略 `next_node`**——避免「机器字段仍指放行前节点、action 却已 proceed」的不一致；放行落地后宿主重新 `next` 派生下一节点。非放行的 `--auto`（gate 不可跳、仍阻塞）与无 `--auto` 时按前沿正常输出。
- **【R7】loop 阻塞**：S27 loop 未收敛时前沿钉在 verify，但 next 的 action 实为「让 working_agent 修复后重跑 verify」（修代码，非跑 verify）。故：
  - **阻塞、未达上限（继续迭代）**：`next_node` = **loop subflow 的工作节点 code**（含 overlay 重绑的 skill/working_agent）；`verify` 是 CLI 驱动度量节点（skill 为 null）不作 next_node。工作节点取法：① 若有 overlay-added `current_node` 仍**优先**（按默认解析，不被本条覆盖）；② 否则取 resolved flow 中 **`id == "code"` 且未 `skipped`** 的节点（不依赖「第一个」，兼容 overlay `reorder`）；③ 若 `code` 缺失 / 被 overlay `skip` → **省略 `next_node`**（loop 仍有效，宿主读 `loop_state`）。该省略分支**仅适用于合法 resolved flow（如 initial）**——launched 对 builtin `code` 的 `skip`/`reorder` 在 **S25 派生入口已 `FLOW_SCHEMA_INVALID`（fail loud）**，根本走不到此省略逻辑。
  - **达上限（`escalated` → `gate:implement:loop-exhausted` human gate）**：**省略 `next_node`**（同 R4，人类确认点、无可派发节点；宿主读 `loop_state.escalated`）。
  - 非阻塞（`iteration=0` / 已收敛 / 无 loop）：按前沿正常输出（如 `verify`）。`next_node` 与 `loop_state` 并存互补——`loop_state` 给环状态，`next_node` 给「这一轮该派发哪个节点的 skill/agent」。
- **【R5】命令级建议一律省略**（非某 flow node，`resolveNextNode` 返回 null）：`all_done`（流程走完）、launched 或 adopted 无 active proposal（journal 恢复门通过后的 `required`、安全 `partial`、`seeded` 均建议 `openlogos change <slug>`）、`openlogos launch` 等其它命令级提示、`--auto` gate 已放行（R4）；三态共用 direct-change 分支，不存在 `add-baseline-docs` fixture。

### 范围边界与零漂移约束

- 本切片仅 `next` 暴露 `next_node`；`status` / `watch` **不动**（守其 golden，留后续切片决定是否镜像）。
- golden：`next` 对有当前节点的项目新增 `next_node`（builtin 节点恒有 skill 等），故**有意**重新 baseline `golden-baseline.test.ts`；**强约束**：必须在**干净基线**上重新 baseline 并**逐项复核 snapshot diff**，确认**唯一漂移就是新增 `next_node`**、无其它字段漂移（防止借 re-baseline 掩盖意外回归）。

## 十八点一、S31 切片子任务 checkbox 派生架构

S31 的切片派生需要从“逐行 checkbox 计数”升级为“顶层切片 + 缩进子任务”的两层模型，仍保持 A 被动派生：OpenLogos 只读取 `tasks.md`、派生机器状态，不代勾 checkbox，不运行测试，不解释宿主执行结果。

### 解析规则

- 只解析活跃提案 `tasks.md` 的 `## [code]` section。
- 顶层 checkbox 行表示父切片。顶层识别以 Markdown 列表缩进层级为准，`- [ ]` / `- [x]` 等价支持。
- 父切片下的缩进 checkbox 行表示该父切片的子任务。子任务归属最近的上一个顶层父切片。
- 缩进普通 bullet 仍是说明文字，不计入完成判定。
- 缩进 checkbox 不得增加 `slice_state.total`，不得作为 `slice_state.current` 的候选切片。

### 完成规则

```text
parent_slice_done =
  parent_checkbox_checked
  ∧ every(child_checkbox.checked == true)

code_slices_green =
  every(parent_slice_done)
  ∧ tests_green
```

空 `[code]` 或顶层切片数为 0 时，继续退化为 `tests_green`。父切片已勾但子任务未全勾时，父切片仍未完成；`slice_state.done` 不增加，`slice_state.current` 仍指向该父切片。

### 机器字段

`deriveSliceState` 在既有 `{total, done, current, remaining}` 基础上增加可选字段：

- `current_children: Array<{ text: string; checked: boolean }>`：当前父切片下所有缩进 checkbox 子任务。
- `current_unchecked_children: string[]`：当前父切片下未勾选子任务文本。

`next.ts` 在 loop 阻塞且 `next_node.id == "code"` 时，除既有 `next_node.slice = slice_state.current` 外，若存在 `slice_state.current_children`，同步挂载：

```json
{
  "next_node": {
    "id": "code",
    "slice": "切片1：...",
    "slice_children": [
      {"text": "扩展 AgentAdapter 状态入口。", "checked": false}
    ]
  }
}
```

### 兼容性约束

- 无子任务 checkbox 的既有 S31 fixture、golden 与用户项目语义保持不变。
- initial 多模块仍不激活切片循环，不输出 `slice_state`。
- `LOOP_ITERS.slice` 仍记录父切片标题，不记录子任务列表。
- `section_complete:code` 在 `code_slices_green` 语境下采用父切片完成规则；其它 section 的完成语义不受影响。

## 十九、M2 预留收尾派生架构（gate 可跳 / fan-out 阈值 / loop 整组收敛）

S29 一次收掉 `spec/flow-spec.md §13` 边界表 M2 列里**三个轻量预留项**，**复用既有 flow 派生引擎**、不新造组件：A·loop 达上限退出 gate 的 `skippable` 可经 overlay 覆盖（含 `--auto` 放行非收敛代码）；B·fan-out 聚合阈值 `coverage_threshold`；C·loop 内 fan-out 收敛语义定死为「整组收敛」。三项**全部 overlay/字段 opt-in，builtin 模板零变更 → `golden-baseline.test.ts` 零漂移**。严格 **A 被动派生**：OpenLogos 只**声明** gate/字段语义，是否放行、是否执行由 `--auto` + 用户 overlay 显式声明驱动，CLI 不自行决策。规格契约见 `spec/flow-spec.md`（§6/§7/§9/§10.4/§12.2/§13）与 `spec/cli-json-output.md`（§3.9/§9/§11.1）。

### A·loop 退出 gate `skippable` 可覆盖（含 auto 放行非收敛代码）

S27 把 loop 达上限的退出 human gate（`gate:<subflow>:loop-exhausted`）的 `skippable` 固定为 `false`。S29 让它可经 overlay 覆盖，**沿用 S27 的 `set-loop` + `loop_state` + `GATE_AUTO_PASSED` 既有路径**，不新增 marker、不新增 `proposal_step` 枚举值：

- **`set-loop` 白名单扩容**（`cli/src/lib/flow.ts`）：`applyOverlay` 的 `set-loop` 的 `set` 白名单由 `max_iters` / `until` 扩入 **`exhausted_gate`**。`exhausted_gate` **仅允许 `{ skippable: boolean }`**——`skippable` 非布尔、或出现其它 key、或 `exhausted_gate` 出现其它未知兄弟 key → `FLOW_SCHEMA_INVALID`（不静默保留、不进 resolved flow）。resolved loop 据此带出 `exhausted_gate`。
- **`loop_state` 派生新增 `exhausted_skippable`**（`cli/src/lib/flow-loop-derive.ts`）：取 resolved implement loop 的 `exhausted_gate.skippable`。**仅当 resolved loop 含 `exhausted_gate` 时才把该键加入 `loop_state`；不写则省略**（消费方按 `false` 处理）——这样既有 S27 激活-loop（仅 `max_iters>1`、无 `exhausted_gate`）的 `loop_state` JSON **不新增字段**（真零漂移）；builtin/未激活 loop 整个 `loop_state` 省略。挂载位置与 S27 `loop_state` 同构。
- **`next --auto` 放行逻辑**（`cli/src/commands/next.ts`）：仅当 **`escalated === true` 且 `exhausted_skippable === true`** 时放行 loop-exhausted gate——输出 `skippable: true`、`gate_auto_passed: true`、向 `GATE_AUTO_PASSED` 账本**追加审计行**、追加文案标记 `GATE_AUTO_PASSED`、action 转 **proceed**（放行未收敛代码进入后续 subflow，无人值守）。**复用既有 `GATE_AUTO_PASSED` 写入路径与 gate 字段助手**（与 S24 deploy gate / S27 退出 gate 同一套字段输出），不新造放行通道。`exhausted_skippable !== true`（默认）时仍固定 `skippable: false`、照常阻塞、不 auto-pass、不写账本（**S27 行为不变**）。
- **安全红线**：`skippable: true` 是高危 opt-in（自动放行未通过测试的代码），须用户在 overlay 显式写 `exhausted_gate.skippable: true`；默认关闭。A 角色边界严守——OpenLogos 只声明 gate 是否可跳，是否进入 `--auto`、是否真放行由宿主与用户 overlay 显式驱动，引擎不自行决策。

### B·fan-out 聚合阈值（`coverage_threshold`）

让 fan-out 节点可在 ≤100% 覆盖时即判 done，**复用既有 fan-out 覆盖度派生**（`{ total, covered, missing }` 计算），不改覆盖度对象结构：

- **node schema 解析**（`cli/src/lib/flow.ts`）：node 新增可选字段 **`coverage_threshold`**（float，`0 < x <= 1`）；非法值或类型 → `FLOW_SCHEMA_INVALID`。**仅对 `done_when: all_present` 的 fan-out 节点合法**；设在非 `all_present`（或无 `for_each`/非 fan-out）节点 → `FLOW_SCHEMA_INVALID`（fail loud，不静默忽略）。
- **覆盖判定**（fan-out 覆盖派生处——`cli/src/lib/flow-derive.ts` 或现有 `all_present` 覆盖计算）：判 done 规则由「全覆盖」放宽为 **`covered / total >= coverage_threshold`**。**缺省（不写）= 等价 `all_present`**（阈值 `1.0`、要求 100% 覆盖）；**`total == 0` 维持现状**（`all_present` 现状：0 场景视为未 done，不被阈值短路为 done）。
- **机器输出**：覆盖度对象 `{ total, covered, missing }` 不变；阈值仅作为声明出现在 **`flow show` 节点字段** `coverage_threshold`（仅设置时，见 `spec/cli-json-output.md §9`）；`status`/`watch`/`next` **不新增字段**，仅其 `done` 按阈值判定。
- **零漂移**：builtin 模板不写 `coverage_threshold` → 判定与 `all_present` 1:1，机器输出无新增字段 → golden 零漂移。

### C·loop 内 fan-out 收敛语义（定死=整组收敛，无新增代码字段）

把 loop（implement 子流程）内含 fan-out 节点时的「每实例 vs 整组」收敛语义**定死为「整组收敛」**，关闭该预留项。**本子能力无新增代码字段、无 schema 改动**——仅在架构文档与测试里把语义钉死：

- **收敛裁判仍是 loop 的测试绿**（`flow-loop-derive.ts` 的 `converged`，即 S27 `until: tests_green`）：loop 是否出环只看最后一轮 verify 是否绿，**不为单实例各自计 `iteration`、不新增 per-instance 字段、不留悬空 schema**。
- **fan-out 节点 done** 仍走各自的 `all_present` / `coverage_threshold`（B）独立判定。
- 现状 builtin loop 仅 `implement`（code/verify，无 fan-out）；fan-out-in-loop 只可能由用户 overlay 把 fan-out 节点加进 implement——此时同样整组收敛。语义写进 `spec/flow-spec.md §6`，并由 S29 测试断言「整组收敛、不做 per-instance」锁定。
- 无新增字段、无 builtin 变更 → golden 零漂移。

### 范围边界与零漂移约束

- 三项均**复用既有引擎**（`set-loop` / `loop_state` / `GATE_AUTO_PASSED` / fan-out 覆盖派生），不引入新组件、新 marker、新 `proposal_step` 枚举值。
- 三项全部 overlay/字段 opt-in，builtin `initial.yaml` / `launched.yaml` 不写 `exhausted_gate` / `coverage_threshold`，loop 仍 `max_iters: 1` 退化环 → 无 loop 激活、无新增字段 → status / next / watch / flow show 输出逐字节不变 → `golden-baseline.test.ts` **零漂移**。
- **A 被动派生不变**：A 项尤其严守——OpenLogos 只声明退出 gate 的 `skippable`，是否放行/执行由 `--auto` + 用户 overlay 显式声明驱动，引擎不自行越过 gate。
- 本切片**不做**：`modify-cmd-on-builtin`（§13 M2 列剩余的唯一重项，单独成切片）。

## 二十、modify-cmd-on-builtin 派生架构（cmd: 放开到 verify/deploy/smoke gate）

S30 收掉 `spec/flow-spec.md §13` 边界表 M2 列**最后一项** `modify-cmd-on-builtin`：把 S26 点亮的 `cmd:<command>` 谓词从「仅 overlay-add 节点」放开到 **overlay-`modify` 的 launched `verify`/`deploy`/`smoke` 三个 gate**，使这些门禁可接外部命令/CI（如 `gh pr checks`、自定义部署校验脚本）。**复用既有 flow 派生引擎与 S26 cmd 求值器**、不新造组件。语义采用 **per-field 独立求值**（cmd 字段 live 重评瞬态、非 cmd 字段照常，`fail_when` 优先 `done_when` 不变）+ **不写 marker**。严格 **A 被动派生**：`next` 对 cmd 字段求值**不写状态 marker**，cmd 字段每次重评、瞬态。**cmd-gate 仅经 overlay `modify` opt-in 激活；builtin 三模板仍 `marker:` → `golden-baseline.test.ts` 零漂移**。规格契约见 `spec/flow-spec.md`（§9.2 放开范围、§10.3 modify per-field 边界、§12 launched 检测 cmd-aware + loop 正交、§13 关闭最后一项）与 `spec/cli-json-output.md`（§3.8 cmd 结果字段复用、新增 `cmd_gate`、`next_node` R3），此处不重复全文。

### A·overlay `modify` 校验：`(节点,字段)` 精确白名单（`cli/src/lib/flow.ts`）

`applyOverlay` 的 `op:modify` 把 `done_when`/`fail_when` 改为 `cmd:` 时，按 **精确 `(节点, 字段)` 白名单**校验，越界即 `FLOW_SCHEMA_INVALID`（fail loud、不进 resolved flow）：

- **合法**：`verify.done_when` ✅ / `verify.fail_when` ✅ / `smoke.done_when` ✅ / `smoke.fail_when` ✅ / `deploy.done_when` ✅。
- **非法**：`deploy.fail_when:cmd` ❌（deploy builtin **无 `fail_when`**，见 `spec/flow/launched.yaml`；本切片不为 deploy 引入 `fail_when:cmd`）；其它任意 builtin 节点（initial 全部 + launched 的 `write-proposal`/`write-delta`/`generate-merge-prompt`/`apply-merge`/`code`/`archive`）的任意字段改 cmd: → `FLOW_SCHEMA_INVALID`（它们承载 OpenLogos 内部状态 proposal_package/section/marker，cmd: 无意义）。
- **决策 B（沿用 S26）**：同一节点 `done_when` 与 `fail_when` **不得均为 cmd:**（→ `FLOW_SCHEMA_INVALID`，仅 verify/smoke 适用）；混合（一 cmd 一 marker）按字段独立求值。
- **空命令** `cmd:`（命令体为空）→ `FLOW_SCHEMA_INVALID`。
- **F·loop 正交（fail loud 隔离）**：`implement` 子流程经 `set-loop` 激活 loop（`max_iters>1`）且 `verify` 的 `done_when` 或 `fail_when` **任一**为 cmd: → `FLOW_SCHEMA_INVALID`（两者同在 overlay、resolved 校验时静态可检）。**严格版**：不区分 done/fail 字段，verify 任一字段带 cmd 即与激活 loop 互斥（loop 出环靠 `LOOP_ITERS` 末轮 pass 账本、由 `openlogos verify` 写；cmd-gate 的 `next` 不写账本 → 激活 loop 时 cmd exit 0 也无法出环，故隔离）。`deploy`/`smoke` 在 `deliver` 子流程、无 loop → 无此冲突。本切片**不触碰 loop 收敛逻辑**。

### B·检测 cmd-aware（核心改造，`cli/src/lib/flow-derive.ts`）

把 launched proposal_step 状态机改为 cmd-aware，使其在 verify/deploy/smoke gate 接 cmd: 时不再因取不到 marker 名而崩，同时保持 marker: 路径 1:1 不变：

- **`markerName` 容忍 cmd:**：verify/deploy/smoke 的 `done_when`/`fail_when` 若为 cmd:，`markerName` **不再抛错**——不抽 marker 名，返回 cmd 描述符（标记为 cmd gate）。
- **`extractLaunchedMarkers` per-field 标 cmd-gate**：为 verify/deploy/smoke **逐字段**判定——cmd 字段标记为「cmd gate」（per-field），marker 字段照常抽 marker 名。
- **`detectProposalStepViaFlow` 改 cmd-aware（新增可选 cmd-eval 入参）**：
  - **非 cmd 字段照常**：marker: 等谓词仍按原规则求值，`fail_when` 优先 `done_when` 不变（如 `fail_when:marker:VERIFY_FAIL` 命中 → `verify-failed`）——status/watch/next 一致、与今天逐字节相同。
  - **无 cmd-eval 入参（`status`/`watch`）**：**仅对未被非 cmd 字段解析的前沿 cmd gate** 视为 unknown → 判 `pending`、proposal_step 停在门前（`verify`→`ready-to-verify`、`deploy`→`ready-to-deploy`、`smoke`→`ready-to-smoke`）；**非 cmd 字段已把节点解析为 done/failed 的，照常 done/failed、不停门前、不输出 pending**（frontier 模型，与 §12 cmd 观察语义一致——不为已解析节点跑命令）。
  - **有 cmd-eval 入参（`next`）**：仅对**前沿**节点按 cmd exit code 判 done/failed/未过（已 done/failed 的非前沿节点不求值其 cmd 字段）；前沿节点按 fail>done：`fail_when:cmd` 先（exit 0 → failed），未命中再 `done_when:cmd`（exit 0 → done）。
  - **marker: 路径 1:1 不变**：对纯 marker: 的 builtin（无 overlay 项目）detection 逐字节不变 → golden 锁定。
- **cmd 执行语义整体复用 S26**（`cli/src/lib/flow-cmd.ts`，本切片不改）：`spawn(shell)`、两级超时（节点 `cmd_timeout_seconds` > 项目 `flow.cmd_timeout_seconds` > 60s）、64KiB drain、`exit 0`=谓词命中（按字段：`done_when` 命中为 done、`fail_when` 命中为 failed）、命令输出不进契约、信任边界委托宿主。

### C·机器契约承载：`cmd_gate` + 内部 `pending_cmd` 扩展（`cli/src/lib/flow-overlay-derive.ts`）

现有契约 `current_node` 仅承载 overlay-added 节点（builtin 节点不输出 `current_node`），故 builtin cmd gate 需新字段机器可读地表达「这是 cmd pending」：

- **内部 `pending_cmd` 载荷扩到 builtin gate**：S26 的内部 `pending_cmd` 载荷（**不在 JSON 契约**、仅供 next 执行器取命令）扩展为可指向 builtin verify/deploy/smoke gate（含 field/command/timeout）。
- **派生 JSON 字段 `cmd_gate`**（observe-pending 时输出）：当当前前沿是 verify/deploy/smoke 且其 cmd 字段仍 pending（status/watch 恒未求值；next 中 cmd 非 0/超时/未命中，**或因 budget=1 被前序 cmd 耗尽而未求值**）时输出 `cmd_gate = { node_id: "verify"|"deploy"|"smoke", field: "done_when"|"fail_when", command, timeout_seconds }`。**挂载与 `loop_state`（§十七）同构**：有 `modules[]` → `modules[].cmd_gate`（**与 `active_change` 平级、不挂其下**——因 `next` 的 module item 里 `active_change` 是字符串而非 status 的对象）；legacy 无 `modules[]` → 顶层 `cmd_gate`；`next` base data 同步挂 `next.modules[].cmd_gate`。消费方先读 `modules[].*`、缺则读顶层（与 `loop_state`/`current_node` 一致）。
- `current_node` **维持只给 overlay-add**（不破坏现有契约约束）；builtin cmd gate 由 **`cmd_gate` + `proposal_step`（停门前）**共同表达。
- **budget=1 与 overlay-add cmd 共享**：builtin gate cmd 求值与 S26 overlay-add cmd 共用同一 budget=1，按 flow 顺序先到先求值（前有 overlay-add cmd + 后有 builtin cmd gate → 先执行前者、后者保持 pending）。

### D·next 求值与瞬态态（`cli/src/commands/next.ts`）

- **求值入 budget=1 + 回灌 detection**：对 builtin gate（verify/deploy/smoke）的 cmd 求值纳入 budget=1，结果回灌 `detectProposalStepViaFlow` 的 cmd-eval 入参；**复用现有 §3.8(c) cmd 结果字段**（`cmd_node_id`/`cmd_predicate_field`/`cmd_exit_code`/`cmd_timed_out`/`cmd_satisfied`，`cmd_node_id` 天然支持 builtin id 如 `"verify"`），无需新增字段。
- **瞬态 proposal_step（落契约）**：`done_when:cmd` exit 0 → 本次 envelope 的 `proposal_step` 显示推进过门（如 `ready-to-deploy`），但**不写 marker** → **下一次 `status` 回到 `ready-to-verify`**——这是**有意的 next/status 不一致**（`next` 门后态据本次 cmd 求值合成、`status`/`watch` 反映持久化前沿停门前）。`fail_when:cmd` exit 0 → 瞬态失败态 `verify-failed`/`smoke-failed`（非推进；deploy 无 `fail_when:cmd`）；非 0/超时 → 未命中、停门前。
- **`next_node` R3 扩到 builtin cmd gate**：cmd 命中续推 → `next_node` 指向续推后节点；cmd 失败/超时 → 指向该 builtin gate 节点（明确 `cmd_gate.node_id`/`cmd_satisfied`/`next_node`/`proposal_step` 的瞬态关系）。
- **不写任何状态 marker**：cmd 字段不持久化、每次 `next` 重评；`next` 不写 `VERIFY_PASS`/`DEPLOY_DONE`/`SMOKE_PASS`/`*_FAIL`（A 被动派生）。**现有 `openlogos verify`/`deploy-done`/`smoke` 命令的 marker 写入行为完全不变**（照常可跑、照常写各自 marker），这些 marker 只在仍为 marker: 谓词的字段上参与判定。

### E·status / watch 输出（`cli/src/commands/{status,watch}.ts`）

cmd-gate 时输出 `cmd_gate` 字段、`proposal_step` 停门前；**observe 不执行 cmd**（无新写入）。**仅有 cmd gate（overlay modify）时 `cmd_gate` 出现、否则整字段省略**。

### 范围边界与零漂移约束

- **复用既有引擎**：S26 cmd 求值器（`flow-cmd.ts`）、`detectProposalStepViaFlow` / `extractLaunchedMarkers` 检测层、overlay `modify` 路径——不引入新组件、新 marker、新 `proposal_step` 枚举值。
- **cmd-gate 仅经 overlay `modify` opt-in 激活**；`markerName` / `detectProposalStepViaFlow` 对 marker: 路径行为不变；JSON 字段 `cmd_gate` 仅 cmd gate 时出现。builtin 三模板 verify/deploy/smoke 仍 `marker:` → 无 overlay 项目 detection/status/next/watch **逐字节不变** → `golden-baseline.test.ts` 零漂移。
- **A 被动派生严守**：`next` 不写状态 marker、cmd 字段每次重评；OpenLogos 只声明 gate 接 cmd:，是否求值/推进由宿主 + 用户 overlay 显式驱动，引擎不自行越门。
- 本切片**收掉** `spec/flow-spec.md §13` M2 列最后一项 `modify-cmd-on-builtin`（M2 列清空）；**不触碰 loop 收敛逻辑**（与 verify cmd gate 经 fail-loud 隔离）。

## 二十、feature 功能分组模型层（add-feature-model）

在 module 与 scenario 之间引入**可选的 feature（功能）分组层**，形成三层模型 `module → feature → scenario`。feature 是轻量组织/导航维度，不承担部署/生命周期语义。

### 数据模型（logos-project.yaml）

```yaml
feature_counter:          # 可选，AI 维护，仿 scenario_counter
  next_id: 4
features:                 # 可选，feature 注册表
  - id: F01               # F0X 项目全局唯一（>99 进位三位）
    name: 项目生命周期与初始化
    module: core          # 归属单一 module（子分组、不跨 module）
    spec: core-01         # 可选：feature-specs 文档序号，缺失视为未链接
scenarios:
  - id: S01
    module: core
    feature: F01          # 可选
```

- **单一事实源读取侧**：`cli/src/lib/project-yaml.ts` 的 `ProjectYamlData` 补 `features[]` / `feature_counter`，`ProjectYamlScenario` 补可选 `feature`，`normalizeProjectYaml` / `normalizeScenario` 解析新字段。status/next/feature 命令统一从此读取。

### AI 维护范式（与 scenario 同构）

CLI 从不读写 `scenario_counter.next_id`（取号是 AI 职责）。feature 沿用同一范式：`feature_counter` / `features[]` / `scenario.feature` 由 AI 维护（Skill 指导），CLI **不新建取号机制**，只做只读消费与 prompt 生成。

- **取号**：读 `next_id` → 用作 `F0X` → `+1` 写回。
- **冲突恢复（两步式）**：`allocated = max(configured_next_id, max(existing)+1)`，用 `allocated` 创建，持久化 `feature_counter.next_id = allocated + 1`（防 off-by-one 重号）。

### 五条不变量

1. **feature 完全可选**：纯 pre-feature 项目**逐字节完全等同今天（含 `contract.version` 保持 `1.0.0`，条件版本见不变量 5）**；`normalizeScenario` 只读已知字段，旧 CLI 天然忽略新字段，新 CLI 读旧 yaml 视为无 feature（双向 CLI 兼容）。
2. **混合态一等合法**：同 module 下部分场景有 feature、部分没有 → "未分组"（`__ungrouped__`）桶收纳。
3. **feature 不承担 lifecycle/deployment**：纯组织维度。
4. **归属降级（独立规范）**：`scenario.feature` 缺失/指向未知 feature/跨 module 三态一律入所属 module 的"未分组"桶，不报错、不阻断。本层**不**类比 `scenario.module`（后者仅对缺失兜底 core，显式未知不回退），且不改动 `scenario.module` 现状。
5. **契约条件版本 minor（回应 delta-F1=B）**：新增可选 `modules[].features` 字段属 minor；采**条件版本发射**——`contract.version` = `1.1.0` **当且仅当**本次响应含 ≥1 个 `modules[].features`，否则**保持 `1.0.0`**。故纯 pre-feature 响应逐字节完全不变（含版本）、无 golden 重拍；仅带 feature 响应升 `1.1.0`。两版契约并存（1.0.0 无 features / 1.1.0 可含 features），`features`⟺`1.1.0`；两份 schema 的 `contract.version` 由 const 放宽为 `enum ["1.0.0","1.1.0"]` + 根级 allOf 约束（`version==1.0.0 ⟹ 无 features`），CI 校验"响应 version ∈ 支持集 + features⟹1.1.0"。**版本发射唯一改点 = `cli/src/lib/step-registry.ts`**：由单常量 `CONTRACT_VERSION` 改为导出两版本常量（`1.0.0`/`1.1.0`）或选择器；status/next import 后**按本次响应是否含 features 条件选择**发射版本（不各自硬编码——回应 delta-F6）。

### 派生与命令架构

- **契约版本发射（唯一改点，条件版本）**：`cli/src/lib/step-registry.ts` 由单常量 `CONTRACT_VERSION` 改为导出 `1.0.0`/`1.1.0` 两版本常量（或选择器 helper）；`status.ts:1227` / `next.ts:999` import 后**按本次响应是否含 `features` 条件选择**发射版本（含 features → 1.1.0，否则 1.0.0），不各自硬编码——保证两命令、两版 schema 与条件版本约束一致（回应 delta-F1=B / F6）。
- **status 分组桶**：`cli/src/commands/status.ts` 的 `collectStatusData` 在按 module 分组（`s.module ?? 'core'`）之下再按 `features[]` 声明顺序建 feature 桶（含成员为空的注册 feature，`scenarios:[]`）；`ModuleStatusItem` 补可选 `features`（元素含 `id`/`name`/`spec`/`scenarios:[{id,name}]` 稳定成员列表——与 phase 无关，**不复用**依附 phase 的 `ScenarioCoverage`）；overlay 路径 `cli/src/lib/flow-overlay-derive.ts` 同款分组处同步。
- **省略/降级派生规则（How 层，回应 delta-F10）**：`collectStatusData`（及 overlay 派生）**省略 `features` 当且仅当**该 module 既无注册 feature（`features[]` 中 `module==本 module`）**且**其下无任何场景带 `feature` 键（纯 pre-feature 项目）。**只要**有 ≥1 注册 feature，**或**有 ≥1 场景带 `feature` 键（含未知/跨 module 悬空引用），即**输出** `features` 并在末位补 `__ungrouped__` 降级桶——因此未知/跨 module 引用一定进入 `__ungrouped__`，不因"无注册 feature"被省略（与 UT-S34-12/13、产品规格、CLI 契约、schema `$comment` 一致）。`feature list` 为专用分组视图（无零漂移约束）：module 有场景但无注册 feature 时仍返回 `[{__ungrouped__}]`，`[]` 仅用于真正空 module。
- **next**：透传 status 的 feature 结构（`NextModuleItem` 增同形 `features?`），不在 feature 层改变"下一步"选择逻辑。
- **feature list**：`cli/src/commands/feature.ts` 只读视图，复用 `makeEnvelope`/`makeErrorEnvelope`（未注册 module → `MODULE_NOT_FOUND`）。
- **feature-backfill**：以 `cli/src/commands/index-cmd.ts` 为范式样板，生成 `logos/feature-backfill-prompt.md`，不改 yaml、幂等。
- **命令注册**：`cli/src/index.ts` 挂 `feature` / `feature-backfill` 命令 + HELP + `--format` 清单。

### 实现映射补充（S34）

| 场景 | 主要代码路径 | 主要测试路径 |
|------|-------------|-------------|
| S34 | `cli/src/lib/step-registry.ts`（版本发射唯一改点：单常量→1.0.0/1.1.0 双常量或选择器，条件发射）、`cli/src/lib/project-yaml.ts`（features[]/feature_counter/scenario.feature 解析）、`cli/src/commands/status.ts`（feature 分组桶，消费 CONTRACT_VERSION）、`cli/src/lib/flow-overlay-derive.ts`（overlay 分组同步）、`cli/src/commands/feature.ts`（feature list）、`cli/src/commands/feature-backfill.ts`（生成 prompt）、`cli/src/index.ts`（命令注册） | `cli/test/s34-feature.test.ts` |

## 二十.A feature-backfill 纳入逆向候选架构（feature-backfill-brownfield）

补上「二十、feature 功能分组模型层」与「brownfield-adopter（S33，`core-06-provenance-data-model`）」之间的读侧桥接。

### 问题结构

- feature 侧（`feature list` / `feature-backfill` / status 分组）以顶层 `scenarios[]` 为唯一输入。
- S33 逆向候选活在文档 `## 逆向基线来源` 章节的 `candidates[]` + yaml 派生 `baseline_index`，**不进** `scenarios[]`。
- ⇒ 逆向接入的存量项目其候选在 feature 侧不可见、无从聚类。

### 场景候选唯一查询协议（回应 F1：候选无 `kind` 字段，须显式筛类）

**约束**：`BaselineCandidate`（`cli/src/lib/baseline-provenance.ts`）**不含 `kind`**；`scanModuleCandidates()` 会同时返回 `scenario-candidates` 与 `system-map` 两类产物的候选，`baseline_index[module]` 也只有聚合 hash/覆盖率/时间、无 `kind→target_path`。直接复用会把 system-map 候选（模块图/入口/依赖）误纳入 feature 聚类并多计 `baseline_candidates_total`。

**协议(权威、可持久重建)**：
- **权威来源 = 已提交 run manifest 的 `expected[{kind, target_path, candidate_keys[]}]`**（S33 §run 记录：`begin` 必含 `kind: system-map` + `kind: scenario-candidates`）。取该 module **最新 committed（非 `superseded`）run** 的 `expected[]` 中 `kind == "scenario-candidates"` 的 `target_path` 集合 → **只取这些文档** `## 逆向基线来源` 章节的候选,即"逆向场景候选"。
- **去重与顺序**：候选按 `key` 去重、按目标文档 + 文档内 `key` 升序（确定性、幂等，与 `scanModuleCandidates` 同序）。
- **筛选谓词（回应 delta-r2-F1，固定布尔）**：`state == "active" && verified == false`。`tombstone`/`retired` 不纳入;**`verified:true` 候选排除**——不纳入、不计数。⇒ 纳入项**全部**是 `verified:false`,prompt 统一标注 `verified:false` 即**如实**（不虚假标注）,`baseline_candidates_total` 口径= active 且未验证的场景候选数。
- **回退(run 历史缺失/迁移项目)**：无 committed run manifest 时,回退按 S33 既有 scenario-candidates 文档的**目标类型/命名约定**识别（与 `baseline-seed` 的 `target_path` 允许目录一致）;仍无法确定类别 → 该 module 记为**候选不可信**,走 F6 降级（不静默计 0）。

### 提交恢复门与同锁读取(回应 F2：feature-backfill 是新机器消费者)

`feature-backfill` 作为**新的基线机器消费者**,必须接入 S33 §4.4 的崩溃一致性读取门:
- **同锁临界区**：候选筛选（含上节 kind/module/state 过滤）、计数、prompt 内容构造**全部在 `withRecoveredReadLocks(root, at, moduleIds, cb)`（`cli/src/lib/baseline-seed-txn.ts`)的同一临界区内完成**（与 `openlogos index` 同范式);读前检测并恢复 `prepared`/`committing` journal。
- **无法取锁/恢复**：返回 `baseline_commit_in_progress`——**不写、不覆盖** `logos/feature-backfill-prompt.md`;`--format json` 走错误 envelope（错误码 `BASELINE_COMMIT_IN_PROGRESS`)、非零退出;文本模式打印同义错误。**绝不**把半新多文档集合当权威、绝不生成缺项/重复项 prompt。
- **多 module 锁顺序（无 `--module`)**：按 `modules[]` 声明顺序取锁（稳定顺序,防死锁与跨 module 混合快照);`listProjectModuleIds` 提供 module 集合。

### 降级语义(回应 F6：解析失败 / 索引 stale)

- **无 `baseline_index` 且无逆向产物**（真·非存量）→ `baseline_candidates_total=0`、prompt 无候选段、命中"非存量零改动"。
- **有权威章节但索引 stale / hash 不符** → 在读锁内**从权威文档 `## 逆向基线来源` 重算**（不信 stale 索引);重算成功即照常纳入。
- **权威章节解析失败（坏 fenced YAML 等)（回应 delta-r2-F6，唯一行为)** → **走错误 envelope、稳定错误码 `BASELINE_PROVENANCE_INVALID`、非零退出、不写/不覆盖 prompt**（不静默降为 0 冒充非存量、不走"warning 成功"以免与必填计数无法闭合)。与"真·零候选"（成功、`baseline_candidates_total=0`)明确区分。

### 五条不变量（How 层）

1. **导航 ≠ 可信度**：`scenarios[]` 登记是导航注册；provenance `verified` 权威源仍是 `## 逆向基线来源` 章节，覆盖率派生（`human_verified / 分母`）单独重算、不受 `scenarios[]` 影响,本命令**不触发索引重写或任何覆盖率副作用**。
2. **status/next 仍只读 `scenarios[]`**：不接入 `baseline_index` 候选到 status/next 输出；adopted 项目在 AI 回写前逐字节零漂移、条件版本沿用（无 features → `1.0.0`）。
3. **CLI 只读 + 生成 prompt**：`feature-backfill` 不取号、不写 yaml、不启动 AI；scenario/feature 取号由 AI 按 prompt 回写（见二十.B）。
4. **非存量零改动**：无逆向场景候选时 `baseline_candidates_total=0`、prompt 与今天一致。
5. **不改 merge / provenance 协议**：不扩展 provenance schema、不引入双有序 delta / 嵌套 change;不改 `candidates[]` 结构（不新增 `kind` 字段——类别经 run manifest 派生）。

### 实现映射补充（feature-backfill-brownfield）

| 场景 | 主要代码路径 | 主要测试路径 |
|------|-------------|-------------|
| S34（feature-backfill-brownfield） | `cli/src/commands/feature-backfill.ts`（读锁临界区内:场景候选唯一查询 + 计数 + prompt 标注/取号指令 + `baseline_candidates_total` + `BASELINE_COMMIT_IN_PROGRESS`/降级)、`cli/src/lib/baseline-provenance.ts` + `baseline-seed-txn.ts`（复用 `scanModuleCandidates` / `withRecoveredReadLocks` / run manifest 只读)、（可选）`cli/src/commands/{next,status}.ts`（adopted 路径引导） | `cli/test/s34-feature-backfill.test.ts`（扩展） |

## 二十.A' 扫描侧 canonical 采信 + 错误 envelope 富化（provenance-scan-canonical-recompute）

补 §二十.A：修复 provenance 扫描侧采信强度低于写侧导致的「文档示例毒化基线」——既堵 `feature-backfill` 硬报错，也堵覆盖率分母/新鲜度静默污染。

### 扫描侧 canonical 重算采信（读写强度对齐）

- **问题**：`cli/src/lib/baseline-provenance.ts` 的 `scanModuleCandidates` / `listModuleProvenanceDocs`（经 `listResourceMarkdown` 递归全扫 `logos/resources/**`）采信候选仅 `key.startsWith("<module>::")` 前缀匹配，**不校验 hash**；而写侧 `baseline-seed`（`validateSeedCandidate`）是 `key === candidateKey(module, anchor)` 重算比对。示例/教学编造 key（格式合法、hash 失配）被读侧误采信。
- **改法**：读侧采信判据收紧为 `key === candidateKey(module, anchor) ∨ ∃ a∈aliases[] : key === candidateKey(module, a)`（**alias-aware**，见 core-06 §一.A / §三 身份继承）。`candidateKey` 已存在（`baseline-provenance.ts`），零新约定；判据加在 `listModuleProvenanceDocs` 的文档持有判定与 `scanModuleCandidates` 的候选聚合两处，读侧全链一致（`buildBaselineCoverage`、`feature-backfill` 同源受益）。
- **不变量**：合法基线项目（含改名继承 / tombstone / superseded 候选）覆盖率数值、`aggregate_hash`、freshness 逐字节不变；仅排除不可重算的幽灵候选。

### `BASELINE_PROVENANCE_INVALID` envelope 富化（可诊断性）

- §二十.A「降级语义」的 `BASELINE_PROVENANCE_INVALID` 失败路径，错误 envelope 补两字段（向后兼容、错误码/退出码/「不写不覆盖 prompt」红线不变）：
  - `paths[]`：判定为 provenance 迹象、导致失败的文件相对项目根路径清单（确定性排序）。
  - `reason`：`unparseable`（坏 fenced YAML）| `unclassifiable-evidence`（有迹象但无 manifest 且无约定命名文件、不可定类）。
- 与 canonical 采信配合：编造/示例 key 在采信阶段即排除、不再进入本错误路径；进入者必为真实坏结构或真不可定类，`paths[]` 直指问题文件。

### 实现映射补充（provenance-scan-canonical-recompute）

| 关注点 | 主要代码路径 | 主要测试路径 |
|------|-------------|-------------|
| 扫描侧 alias-aware canonical 采信 | `cli/src/lib/baseline-provenance.ts`（`listModuleProvenanceDocs` / `scanModuleCandidates` 加 `key===candidateKey(module, anchor∪aliases)` 过滤，复用 `candidateKey`） | `cli/test/s33-*.test.ts`（UT-S33-37…40） |
| 错误 envelope `paths[]`+`reason` | `cli/src/commands/feature-backfill.ts`（`BASELINE_PROVENANCE_INVALID` envelope 补触发文件路径 + 分类） | `cli/test/s34-feature-backfill.test.ts`（UT-S34-23/24） |

## 二十.A'' legacy 缺省语义统一派生架构（baseline-seed-legacy-default-unify）

补 §二十.A / core-06 §4.1：legacy adopted 项目（YAML 无 `baseline_seed_state`）在 `next`、`status`、`baseline-seed` 三入口共享同一缺省派生 helper，但该 helper 只属于 **journal 恢复门通过后的正常成功路径**。不可恢复 journal 是更高优先级的操作错误，不能为满足正常字段 shape 而跨门扫描或猜测状态。

### 共享派生 helper（单一事实源）

- **唯一权威**：`cli/src/lib/baseline-jit.ts` 导出 `effectiveBaselineSeedState(root, moduleId, explicit?): { state: BaselineSeedState; legacy: boolean }`。恢复门通过后按以下规则派生：explicit 优先；缺省时有候选且有安全 open run → `partial`，有候选且无 open run → `seeded`，无候选 → `required`；正常成功 envelope 废除 `unknown` 第三态。“有候选”来自 `scanModuleCandidates`；“有安全 open run”仅指不存在 `prepared|committing` journal 时，该模块 `status:'open'` 的 run record。
- **恢复门与读锁纪律（先门、后 helper）**：调用方先取得模块锁并检查未终结 journal；可安全前滚/回滚时先恢复为全旧或全新，再在同一锁区间调用 helper。helper 可提供 `{ assumeLocked }` 一类入参复用外层锁，禁止门检查后锁外扫描造成 TOCTOU。若 journal 无法恢复，立即非零返回 `baseline_commit_in_progress` 通用 error envelope；错误只携最小安全 module/run/journal 诊断与恢复提示，**不调用 helper、不扫描 candidate/run/index/coverage、不输出正常 `modules[]`、`baseline_seed_state`、coverage、action 或 suggestion，也不猜测枚举**。
- **全量清点（一次收编，禁止残留）**：恢复成功后的 `next.ts`、`baseline-seed.ts`、`status.ts` 全部经共享 helper 取 legacy 有效状态；删除 status 私有 `effectiveAdoptedState` 与本地 `?? 'required'` 一类第二规则。验收同时清零任何“`!derived.ok` 后仍调用 helper/扫描候选/兜底枚举”的分支。
- **status 输出边界**：恢复门通过后的正常成功 envelope 中，adopted 模块 `modules[].baseline_seed_state` 恒输出 explicit 或派生值；不可恢复 journal 只返回上述错误 envelope，正常恒输出契约不适用，也不得退回“原始字段缺失 → 猜值/省略后继续成功”。

### sync 迁移落盘（migrate-lifecycle 扩展）

- `cli/src/lib/migrate-lifecycle.ts` 在既有“布尔→枚举”迁移之后，仅当模块 journal 恢复门通过，才对 `bootstrap: adopted`（含历史 `skipped` 兼容读取）且仍无 `baseline_seed_state` 的模块调用共享 helper，写入显式枚举，并在 changes 记录派生依据（如 `core: baseline_seed_state 缺省 → required（派生：无逆向候选）`）。已有显式值不覆盖；历史布尔迁移行为不回归；幂等、写前备份。
- journal 无法恢复时 sync 同样返回 `baseline_commit_in_progress`，不得扫描半新资源、不得运行 helper、不得写 YAML 或 changes。恢复成功后 legacy 缺省态才可物理消亡；运行时派生仅作迁移尚未执行时的过渡兜底。

### 实现映射补充（baseline-seed-legacy-default-unify）

| 关注点 | 主要代码路径 | 主要测试路径 |
|------|-------------|-------------|
| journal 恢复硬门 + 共享派生 helper | `cli/src/lib/baseline-seed-txn.ts` / `baseline-jit.ts`（先锁内恢复，成功后 `effectiveBaselineSeedState` 复用 `scanModuleCandidates` / run 读取） | `cli/test/s33-*.test.ts`（正常三入口一致性 + UT-S33-47 不可恢复零读取） |
| 三入口收编（删私有缺省规则） | `cli/src/commands/next.ts`、`cli/src/commands/baseline-seed.ts`、`cli/src/commands/status.ts`（恢复失败直接 error envelope；正常路径删除私有 `effectiveAdoptedState`） | `cli/test/s05-next.test.ts`、`cli/test/s11-status.test.ts`、`cli/test/s33-*.test.ts` |
| sync 迁移落盘 | `cli/src/lib/migrate-lifecycle.ts`（恢复成功后无字段 adopted 派生回填；失败零写入） | `cli/test/s33-*.test.ts`（迁移 UT + 不可恢复 journal） |
| status JSON 正常/错误边界 | `cli/src/commands/status.ts`（正常 adopted 恒输出 seed state；错误不输出正常 modules/seed/coverage/suggestion） | `cli/test/s11-status.test.ts`、`cli/test/s16-json-output.test.ts`、golden |

## 二十一、步骤注册表架构（step-registry 唯一铸造点，contract-self-description）

### 现状问题

`proposal_step` 字面量铸造点分散、无统一铸造点：`cli/src/lib/proposal-lifecycle.ts` 的 `detectProposalStep` 与 `cli/src/lib/flow-derive.ts` 的 `detectProposalStepViaFlow` 是**两套镜像实现**，另有 `cli/src/commands/status.ts`、`cli/src/commands/next.ts` 直接产字面量或覆盖派生结果。driver 侧被迫用本地枚举集反推步骤语义，已多次漂移。

### 改造：唯一铸造点

- 新增 `cli/src/lib/step-registry.ts` 作为 `proposal_step` 的**唯一铸造点**：任何代码路径产生 `proposal_step` 必须经注册表——收敛 `detectProposalStep` 与 `detectProposalStepViaFlow` 双镜像为一，`status.ts` / `next.ts` 的直接字面量与覆盖点一并改走注册表。
- 注册表为每个步骤铸造 `step_meta: {phase, kind}`（`phase ∈ pre-implement|implement|post-implement`、`kind ∈ produce|gate|command-required|residency`），由 `status` / `next` 的 `modules[].active_change.step_meta` 随步骤携带输出。全量注册表（**不新增 `proposal_step` 枚举值**）以功能规格 2.28 为唯一事实源。
- `step_meta` 不构成第二枚举——phase/kind 为小闭合枚举，且契约明文规定消费方遇未知值必须走保守分支。

### CI lint（注册表旁路防回归）

配套 lint 进 CLI 的 CI：全仓扫描「字面量赋给 `proposal_step` 却不在注册表」→ 挂测试失败。注册表成为步骤语义漂移的结构性闸门，而非约定。

### 实现映射补充

| 关注点 | 主要代码路径 | 主要测试路径 |
|------|-------------|-------------|
| 步骤注册表 + step_meta | `cli/src/lib/step-registry.ts`（新增）、`cli/src/lib/proposal-lifecycle.ts`、`cli/src/lib/flow-derive.ts`、`cli/src/commands/{status,next}.ts` | `cli/test/s11-status.test.ts`、`cli/test/s05-next.test.ts`、注册表 lint 测试 |

## 二十二、机器契约层架构（contract.version 与 spec/schema/ 版本化 JSON Schema，contract-self-description）

### 契约版本握手

- `status` / `next` 的 `data` 顶层新增 `"contract": {"version": "1.0.0"}`（语义化契约版本，独立于 CLI 版本；与既有 envelope `version`（CLI 版本串）、flow 文件整数 schema `version` 是三个不同的版本维度，互不混用）。
- SemVer 规则：**major** = 必填字段删除/改义、闭合枚举语义变化（含移除值）、既有字段挂出判据变更；**minor** = 向后兼容扩展（新增可选字段、闭合枚举新增值）；**patch** = 不改形态与语义的澄清。
- 消费方约定（规范性引用，验收归 runlogos R5）：未知 major / 缺 `contract` 字段 → 保守模式（仅 next 驱动普通推进 + 看门狗，启发式判定降级为仅观察）；契约内任何枚举遇未知值 → 保守分支。

### 版本化 JSON Schema（spec/schema/）

- CLI 仓发布 status/next 的 JSON Schema：`spec/schema/status.schema.json`、`spec/schema/next.schema.json`（内嵌契约版本号，随 npm prepack 打包，附包内容验证测试）。
- **版本-schema 一一映射**：响应 `contract.version` 必须与打包 schema 版本一致，CI 加校验；契约演进时 schema 与版本号同步推进。

### 权威事实与派发契约的数据流（单一事实源）

- **facts**：`modules[].active_change.facts` 由 CLI 权威计算输出（复用既有权威判定 `hasSpecCompleteMarker` / `isTasksCodeFilled` 等，导出为单一实现）；`loop_state` 激活判据与 facts **同源**（同一份计算，不允许两处实现）。
- **dispatch**：权威数据源 = flow 节点定义——内置模板 `spec/flow/initial.yaml`、`spec/flow/launched.yaml` 逐节点补齐 `dispatch` 声明（flow 文件 schema 与加载层同步扩展，涉及 S22 加载/解析、S25 overlay 派生）；`defaults.dispatch.timeout_seconds` 为唯一默认值源（fallback），resolved 时物化进每个节点，输出层不再有第二处默认；**不从 produces/done_when 推导**（推导算法本身会成为新的隐式世界模型）。

### CI 一致性证伪（生产者契约）

- 每个注册步骤/节点必须通过 schema 校验（含 step_meta/dispatch 必填，overlay-add 未声明 dispatch 走保守默认后同样过校验）。
- **生产者一致性漂移注入测试**：在 CLI 注册全新步骤（如 `x-future-step`, `phase=pre-implement`）→ 断言 (a) 注册表/step_meta/schema 三方同步、schema 校验通过；(b) 该 pre-implement 步骤下 `loop_state` 不输出（激活判据的反面锚——`pre-implement + loop_state` 是非法组合，生产者测试断言其不存在，而非将其固化为合法夹具）。
- **验收边界**：本架构只承诺**生产者契约**（contract 版本字段在场、注册表/schema/输出三方同步、dispatch/facts 字段来源正确、包内 schema 完整）；消费方保守模式 / 零误杀 / suspect 可逆态验收归 runlogos R5 提案，双向契约测试是跨仓总方案完成定义。

### golden 影响（主动破例）

`data` 顶层新增 `contract` 打破「data 顶层逐字节不变（golden 零漂移）」——全部 9 个 golden 基线快照重拍（`cli/test/golden-baseline.test.ts`），破坏性集中在此、随大版本发布；`active_change` 新增 `step_meta` / `facts` 走既有可控扩展口径（仅有活跃提案的 golden 重拍）。

### 实现映射补充

| 关注点 | 主要代码路径 | 主要测试路径 |
|------|-------------|-------------|
| contract 版本握手 + schema 打包 | `cli/src/lib/json-output.ts`、`spec/schema/status.schema.json`、`spec/schema/next.schema.json`、npm prepack | `cli/test/s16-json-output.test.ts`、包内容验证测试 |
| facts 权威事实块 | `cli/src/lib/proposal-lifecycle.ts`（权威判定导出）、`cli/src/commands/{status,next}.ts` | `cli/test/s11-status.test.ts`、`cli/test/s05-next.test.ts` |
| dispatch 节点元数据 | `spec/flow/{initial,launched}.yaml`、`cli/src/lib/flow.ts`（schema + 加载）、`cli/src/lib/flow-overlay-derive.ts`（透传/保守默认） | `cli/test/s22-flow.test.ts`、`cli/test/s25-overlay-derive.test.ts`、`cli/test/s28-next-node.test.ts` |
| loop_state 激活收紧 | `cli/src/lib/flow-loop-derive.ts`（四事实合取判据）、SLICES_APPROVED 结构化 marker 写入点 | `cli/test/s27-loop-iterate.test.ts`、`cli/test/golden-baseline.test.ts` |
| 生产者漂移注入 | `cli/src/lib/step-registry.ts` + schema 校验测试 | 漂移注入（`x-future-step`）一致性测试 |

## 二十三、change-lint 打包调用层架构（change-lint-shift-left S35）

### 定位与不变量

`openlogos change-lint` 是**既有共享判据函数的打包调用层**。不变量（与 step-registry 唯一铸造点同级强度）：

- **严禁第二份判据**：lint 的每一项检查必须调用与 flow-derive / merge 相同的共享函数；判据改一处，消费点（惰性）与检查点（主动）同时生效。禁止在 lint 内复制正则、映射表或判定逻辑（教训参照 baseline-seed 三入口分歧事故）。
- **只读**：不写任何项目文件 / marker / 哈希清单；不改变任何 step/gate 派生语义。

### 实现映射

| 检查 | 共享函数（`cli/src/lib/`） | 说明 |
|------|--------------------------|------|
| L1 | `parseTaskSections`（proposal-lifecycle.ts） | 既有，直接复用 |
| L2 | `isCodeRequiredForProposal` × section 在场判定（proposal-lifecycle.ts） | 既有，直接复用 |
| L3 | 新共享结构化 test-id evaluator（含权威 parser `parseTestCaseIds` 与阶段分类函数） | 前置重构①：ID 闭合文法（锚定正则 + token 边界 + 整串匹配，见功能规格 §2.30）与阶段分类（marker × `[delta]` 勾选度 → plan / spec-complete / slice 三级证据；勾选度计数基**仅含任务文字带 `deltas/` 目标路径的 delta 产出条目**，非 delta / merge-time checkbox 不参与计数）单点实现；复用声明按固定语法逐项解析并校验已合并规格存在性；`hasRealTestIdsForProposal` / flow-derive 改为其打包调用（显式语义收紧之一） |
| L4 | 新共享 `validateMarkdownDelta` | 前置重构②：自 merge.ts 私有 `SECTION_MARKER_RE` 演进，结构化返回 `missing_section_marker` / `template_skeleton_present`。**模板骨架为结构规则而非全文词表**：先解析 marker block 并剔除行内代码、代码围栏内容，然后 (a) marker 标题本身等于占位标题即命中；(b) 块正文中**只要仍存在任一独占一行的权威模板占位符行**（未替换占位行）即命中——**不要求正文全部由占位构成**，真实标题/真实内容与残留占位行混合的部分脱模板产物同样报 `delta_template_skeleton`（否则该文件会被 merge 写入未替换占位内容）；行内代码、代码围栏中的引用与正常说明文字**不得命中**。占位字面量以**唯一常量表**承载，覆盖两个权威模板（`spec/change-management.md` `[新增内容标题]` 系 + 根 Skill `[新增章节标题]` 系）× ADDED/MODIFIED/REMOVED 全部标题与正文占位变体；merge 改为其打包调用（显式语义收紧之二），回归含「真实骨架全拒 + 真实内容混合残留占位行拒 + 合法引用不拒 + 本提案 delta 自检通过」 |
| L5 | `resolveProposalDeploymentDecision`（proposal-lifecycle.ts:740） | 既有，读 `deployment_decision_conflict` 布尔字段 |
| L6 | 新共享 delta 分类器（正交双结论） | 前置重构③：自 merge.ts 私有 `DELTA_TO_RESOURCE` + `scanDeltas` 演进；`mergeDisposition`（merge 消费，行为逐字节零改动）⊥ `lintValidity`（lint 报 `delta_path_invalid`）；原型资产通道（`commitVerifiedPrototypes`）语义不变 |
| L7 | `evaluateUiPrototype` 纯 evaluator + 共享 proposal-context resolver | 前置重构④：拆纯 evaluator（只读）与产物写入 wrapper（`UI_PROTOTYPE_HASHES.json` 归 wrapper，`check-ui-prototype` 命令行为不变）；激活判据 = 模块 `product_type ∈ GUI`，坏声明（缺段/坏 YAML/非布尔）报独立新码不被 false 吞。**前置重构⑤（模块归属单一事实源）**：把 merge.ts 私有 `readProposalModule` 提取为共享 proposal-context resolver——`proposal.md > module:` 头优先（持久事实源）；头缺失且 guard.activeChange==slug 才回退 guard.module；冲突以头为准；无法解析或模块不在 yaml → 操作错误 `module_unresolved`（fail-closed）。L7 及一切 module-aware 判据统一消费其结果，`--slug` 指向的提案按其自身模块判定、与 guard 指向无关 |

### violation code 注册表归属

`ChangeLintViolationCode` 为**23 码闭合注册表**（L1–L6 共 7 码 + L7 既有 13 码 + L7 新增 3 结构码），以导出的 TypeScript union/常量表承载，禁开放字符串；`spec/cli-json-output.md` §3.15 为契约唯一枚举源。仅 L2/L3/L5 三处语义真实重合携带可选 `flow_reason` 映射（L2 → `CodePlanningDiagnostic.reason` 枚举成员 `tasks-code-section-missing`；L3 → `ProposalBlockReason` 枚举成员 `code_change_requires_real_test_ids`；L5 → `resolveProposalDeploymentDecision` 返回值的 `deployment_decision_conflict` 布尔字段名）。

### 同源回归锚（守护测试架构）

不做「violation 集合 == flow 停因」判等（非同构：lint 多违规并发，flow 单停因）；改为对同一夹具断言**共享 evaluator 在 lint 与 flow-derive / merge 两侧 pass/fail 与结构化细节一致**。兼容回归锚定：占位串提案不再绕过 `test-id-required`；模板骨架 delta 被 merge 拒绝；unknown/reference 忽略语义（UT-S09-02/10）与已知 category 任意扩展名文件、文件 symlink 的 merge 消费行为逐字节零漂移。

## 二十四、delta 条目守恒判据架构（merge-conservation-archive-audit S37）

> 位于「二十三、change-lint 打包调用层架构（S35）」之后。

### 判据落点与共享（严禁第二份判据）

- 守恒判据以**纯函数**落 `cli/src/lib/change-lint.ts` **单点实现**（与 L4 `validateMarkdownDelta` 同文件同纪律）：输入（delta 内容, 目标主文档内容），输出结构化违规列表（`delta_implicit_id_removal` / `delta_removed_unknown_id` / `delta_section_anchor_unresolvable`，含缺失 ID、所属章节锚、fix_hint）。
- 两个消费点**打包调用同一函数**：`change-lint.ts` 作为 L8 检查项（产出点，exit 2 报违规）；`merge.ts` 在生成 MERGE_PROMPT 前调用（消费点，违规即拒绝、与模板骨架拒绝同级）。延续 S35 确立的「lint 与 merge / flow-derive 共享同一批判据函数（单一事实源，严禁第二份判据）」不变量。
- 同源回归锚：同一夹具断言 lint 与 merge 两侧 pass/fail 及结构化细节一致（对齐 §二十三「同源回归锚」模式）。

### 章节锚解析器（fail-closed，禁止猜测）

- 段标记标题即章节锚，支持**单段锚**（标题在目标文档中唯一时）与**标题路径锚**（`父级标题 > 目标标题`，` > ` 分隔，覆盖标题重复语料——`core-smoke-test-cases.md` 中 `### 二、冒烟测试用例补充` 重复 7 次、分属不同父章节）。
- 解析器按 heading 层级树匹配路径；结果为 **0 个或 ≥2 个**章节 → 返回 `delta_section_anchor_unresolvable`（诊断含 not-found / ambiguous 区分与候选位置列表）。**实现红线：不得取第一个命中、不得合并同名章节、不得用 delta 内容反猜目标。**
- L8 / merge 消费点 / merge-executor（人工定位，歧义暂停询问）三方共用同一定位规则。

### ID 模式注册表与结构化抽取（防散文绕过）

- 新增导出常量注册表（形如 `ID_PATTERN_REGISTRY`），每类含**token 文法**与**结构化抽取位置**双要素——ID 的「存在 / 保留 / 点名」只认结构位置，散文提及、非 ID 列单元格、fence 内引用一律不计：
  1. **测试 ID**（`UT-*` / `ST-*` / `SMOKE-*`）——结构位置：测试用例表 **ID 首列单元格**（结构识别对齐既有 `extractStructuredTestIds` 模式）；token 判形**复用既有 `parseTestCaseIds` 权威 parser**（锚定整串兼容基线 + 减法拒绝），不新建第二 parser。
  2. **场景 ID**（`SXX`）——结构位置：`## SXX:` / `### SXX` 形态章节标题；场景总览 / 场景地图表**行首列**。
  3. **节号**——**完整编号 token 文法**：`N(.N)*` 多级数字 + 可选**直接单字母后缀**或**末级点分单字母**（等价 `N(?:\.N)*(?:[A-Za-z]|\.[A-Za-z])?`），覆盖既有全部形态（`2.33`、`2.29.1`、`2.29.2`、`2.2b`、`2.2c`、`2.5a`、`2.7A`、`2.13.1`、`2.19.A`–`2.19.C`、`2.20.A`–`2.20.D`）；**完整 token 即 ID**（`2.29.1` ≠ `2.29.2` ≠ `2.29`；`2.2b` ≠ `2.2c`；`2.19.A` ≠ `2.19.B` ≠ `2.19`）；结构位置：仅**标题行**——版本号（`0.13.21`）与散文小数天然排除。
- **兼容语料回归（强制）**：从当前全部受管规格标题生成 corpus，闭合文法必须全量识别；逐个删除任一标题必须产生守恒违规（防文法漏形态）。
- 逐章节归属对账：保留 / 点名必须发生在 ID 原所在章节锚定的块内，跨章节引用不背书。
- 注册表是守恒判据的唯一 ID 事实源；未来扩类（如决策记录 `DXX`）只改注册表，判据函数零改动。**严禁在注册表外散落第二份 ID 正则。**

### 判定流程（两消费点同流程）

1. 解析 delta 的 `ADDED / MODIFIED / REMOVED / REMOVED-ITEMS` 块（段标记解析扩展承认 REMOVED-ITEMS；仅含 REMOVED-ITEMS 无物质变更块 → 非法）；
2. 目标主文档不存在 → 跳过（新文件无守恒义务）；
3. 逐锚解析章节（0 / ≥2 命中 → `delta_section_anchor_unresolvable`，该锚不再进入后续对账）；
4. 对每个被 MODIFIED / REMOVED / REMOVED-ITEMS 触及的章节，从目标切片的真实根标题到章节末尾按注册表**结构化抽取**既有 ID 集合；
5. 对唯一命中的 MODIFIED 块构造真实最终章节视图：`effectiveLines = ["#".repeat(hit.level) + " " + hit.text, ...block.lines]`，再以 `chunkRootIsFirstHeading=true` 调用现有 `extractRegistryIds` 抽取 retained。禁止从 anchor 字符串提取 ID；标题路径中的父标题或散文 token 不得成为保留伪证；
6. 逐章节集合对账：既有 ID −（最终章节视图的结构 ID ∪ 同锚 REMOVED-ITEMS 点名 ID ∪ 整节 REMOVED 的全节 ID）≠ ∅ → 逐 ID 产 `delta_implicit_id_removal`；点名 ID ∉ 锚定章节既有集合 → `delta_removed_unknown_id`；REMOVED-ITEMS 无同锚 MODIFIED 配对 → 按 `delta_implicit_id_removal` 对偶缺陷报出；
7. 违规稳定排序（L8 位于 L7 之后，同 path 按源位置出现序）。

### 事后点数（职责在 Skill 层，非 CLI）

- merge-executor（AI）合并落盘后、写 `SPEC_MERGED` 前，按同一注册表**结构化口径**清点：合并后主文档实际 ID 集合 == 合并前 − REMOVED 整节 ID − REMOVED-ITEMS 点名 + 新增；不符即报告并暂停。该步骤是 AI 行为规范（`skills/merge-executor/SKILL.md`），不新增 CLI 面；CLI 侧事前门已确定性拦截 delta 缺陷，事后点数只兜底「执行出错」。REMOVED-ITEMS 为纯声明性标记，merge-executor 不据其执行编辑。

### 实现映射

| 面 | 位置 | 内容 |
|----|------|------|
| 判据纯函数 + 锚解析器 + ID 模式注册表 | `cli/src/lib/change-lint.ts` | 守恒对账函数、heading-path 锚解析、`ID_PATTERN_REGISTRY`（文法 + 结构位置双要素）、violation code 定义 |
| 根标题最终态重建 | `cli/src/lib/change-lint.ts` 的 `evaluateDeltaConservation` | 锚唯一命中后复用 `hit.level` / `hit.text` 重建根标题，与 MODIFIED 正文共同形成 retained 抽取输入；不得解析 anchor token |
| L8 检查项接线 | `cli/src/commands/change-lint.ts`（经 lib 打包） | L8 汇入 violations 聚合与稳定排序 |
| merge 消费点拒绝 | `cli/src/commands/merge.ts` | 生成 MERGE_PROMPT 前打包调用，违规非零退出 |
| 违规文案 | `cli/src/i18n.ts` | L8 违规与 merge 拒绝文案 key（zh/en）；本修复不改变文案与错误码 |
| 契约登记 | `spec/cli-json-output.md` §3.15 | `ChangeLintViolationCode` 闭合枚举维持不变 |
| 回归测试 | `cli/test/s37-delta-conservation.test.ts` | 根标题 SXX/DXX/数字节号正例、内嵌 ID 删除反例、标题路径与 lint/merge CLI 闭环 |
| 映射一致性回归 | `cli/test/`（S37 测试） | `DELTA_TO_RESOURCE` 与 `spec/change-management.md`、change-writer 目录映射表三方一致（含 `spec → 根 spec/`、`skills → 根 skills/`） |

### 架构不变量

1. 守恒判据纯函数、无副作用、不读写文件系统之外的状态（输入即字符串）。
2. lint 与 merge 共享同一判据、同一锚解析器、同一注册表，严禁第二份。
3. 锚解析 fail-closed：0 / 多命中一律拒绝，禁止任何猜测式回退；只有唯一命中后才能构造最终章节视图。
4. 根标题身份来自目标命中的真实 `level/text`，不来自控制锚字符串；控制锚可能是标题路径，父级 ID 不得进入 retained。
5. 结构化归属：根标题重建只证明该根标题仍在最终文档中；内嵌标题、测试表和带身份场景表行仍按原结构位置逐项守恒，任何正文 token 扫描式实现均不合规。
6. 零回归：L1–L7 判据、合法 delta 的 merge 消费行为、违规码、JSON envelope、稳定排序与 `ADDED / MODIFIED / REMOVED / REMOVED-ITEMS` 操作语义不变；L8 只消除根标题假阳性。
7. archive audit-only 契约（见功能规格 §2.33.6）不引入任何读 archive 的代码路径——resources 自足性在代码面的体现是「archive 只写不读」维持现状并固化为红线。



## 二十五、决策记录沉淀能力实现映射（S38，decision-record-capability）

> 来源变更：decision-record-capability（社区 RFC issue #12 补充观察）。位于 §二十四（S37 守恒判据实现映射）之后。delta-r1 复审后补齐自举路径、落盘所有权、索引扫描器与编号唯一性。

### 25.1 delta 类别注册（delta-r1 F1，解自举死锁）

- 现行 `cli/src/lib/delta-classify.ts` 的 `DELTA_TO_RESOURCE` 与合法类别校验（`invalidReason` 白名单）仅含 `prd/api/database/scenario/test/spec/skills`（+ `reference`），对 `deltas/decisions/` 判 `delta_path_invalid`。`cli/src/lib/flow-derive.ts` 的 `MERGE_SUPPORTED_DELTA_DIRS_FOR_UI` 与 `cli/src/lib/proposal-lifecycle.ts` 的 `MERGE_SUPPORTED_DELTA_DIRS` 同为该白名单的第二、三处副本。
- **`[code]` 注册 `decisions` 类别**：三处白名单 + `DELTA_TO_RESOURCE` 新增 `decisions → logos/resources/decisions/`（同源维护，一致性由回归测试锚定）。注册上线后 `deltas/decisions/` 才成为合法可 merge 类别——**首条 dogfood `core-D01` 由后续变更产出**（本案不含 `deltas/decisions/` 记录，见 §2.34.0）。

### 25.2 目录、编号与落盘所有权（delta-r1 F2/F5）

- **决策记录目录**：顶层 `logos/resources/decisions/`，文件 `<module>-DXX-<slug>.md`。
- **`decision_counter` 是「AI 维护、CLI 不取号、仅读取侧解析」**（比照 `project-yaml.ts` 现状：`scenario_counter` / `feature_counter` 由 AI 维护、CLI 不取号、只 read-side parse——**当前该模块无计数器写 helper**，delta-r1 F5 已核实）。故 `cli/src/lib/project-yaml.ts` 仅新增 `decision_counter` 的**读取侧解析**（缺失时 read-side 视为未配置，取号时按公式回落），**不新增 CLI 取号 / 写 helper**（不引入第二套计数逻辑）。
- **取号 / 落盘所有者 = merge-executor（AI），不是 `openlogos merge`（delta-r1 F2）**：`openlogos merge` 只校验 delta + 生成 `MERGE_PROMPT` / `MERGE_PROMPT_GENERATED`（`merge.ts` 不写资源、不改计数器）。merge-executor 在 apply 时于**同一提交**内：① 应用 delta 写决策记录主文档；② 按分配公式定号；③ 持久化 `decision_counter.next_id`；④ 更新 `resource_index`；⑤ 写 `SPEC_MERGED`。失败回滚（不提前消耗编号）、重试幂等。
- **分配公式（全局唯一，闭合；delta-r2 F5：基准只含已落盘、不含本批）**：`base = max(configured_next_id ?? 1, max(resources/decisions/ 中【已落盘】DXX，空集按 0) + 1)`——**基准只从已落盘记录取 max，绝不纳入本批 `deltas/decisions/` 待落盘 DXX**。本提案候选按不依赖待分配 DXX 的稳定顺序（文件名 slug 声明序）排列，第 `i` 条（0 基）`expected_i = base + i`；校验「文件名 DXX == 标题 DXX == `expected_i`」，与既有资源 / 本提案内重复即拒绝；全部 apply 成功后持久化 `next_id = base + 候选数`。**先扫已落盘最大 DXX** 消解「counter 缺失 / stale 但决策文件已存在 → 重复分配」；**排除本批** 消解「首条拟号 D01 被 `max(1,1+1)` 算成 D02 后自拒」（delta-r2 F5）。

### 25.3 resource_index 扫描器扩展（delta-r1 F3，需代码）

- 现行 `cli/src/lib/sync-resource-index.ts` 的 `scanCandidateFiles()` 逐项扫描 `prd/api/database/test/scenario/verify/implementation`，**无 `decisions`**；`inferResourceDesc()` 无决策记录规则。
- **`[code]` 扩展统一扫描器**：`scanCandidateFiles()` 纳入 `logos/resources/decisions/`；`inferResourceDesc()` 增 `logos/resources/decisions/(?:[a-z][a-z0-9-]*-)?D\d+-.+\.md$` 的内容化 desc 规则。扩展后 `openlogos index` / `sync` 才能发现新决策记录、生成内容化描述并进入 `resource_index`（AC7 / ST-S38-06 的机器保障）。`sync-resource-index.ts` 及其测试列入实现面；端到端用例从「索引无该项」的真实 YAML 起、落盘后跑权威 index/sync、断言路径 + desc 补入且重复运行幂等。

### 25.4 判据与守恒门联动 + change-lint warning（delta-r1 F4）

- **`DXX` 扩册进 `ID_PATTERN_REGISTRY`**（`cli/src/lib/change-lint.ts`，S37 §2.33.3 已预留「注册表扩展只改一处、判据函数零改动」）：token 文法 `D\d+`、结构化抽取位置 = 决策记录文档标题 / 决策表首列。扩册后决策记录条目**自动获得** S37 守恒门保护（`delta_implicit_id_removal`），无需第二份判据。superseded 用 `MODIFIED` 携整条剩余全量、仅改状态字段——`DXX` 在场、守恒通过。
- **change-lint 决策 warning（独立 warnings 通道）**：`change-lint.ts` 检测「proposal 含『已确定的设计决策』章节 且 `[delta]` 无 `deltas/decisions/` 任务」→ 产 warning（code `decision_record_section_without_delta`）。**warning 走独立 `warnings[]` 输出通道**，`pass` / exit code 不受影响、**不进** `ChangeLintViolationCode` 闭合枚举。其 JSON 契约（出现 / 省略 / 排序 / envelope）以 `spec/cli-json-output.md` §3.15 为唯一事实源；**仅非空时出现、否则省略**（零漂移）。文本经 `cli/src/commands/change-lint.ts` 追加 `⚠` 行、`cli/src/i18n.ts` 承载文案。复用 S35 change-lint 既有 proposal / tasks 解析，纯结构判定、无第二份 proposal 解析。

### 25.5 不变量

1. **判据单一事实源**：`DXX` 守恒复用 S37 `change-lint.ts` 判据函数，严禁第二份 ID 正则 / 判据（承 §二十四）。
2. **计数逻辑不重复**：`decision_counter` 复用 `scenario_counter` / `feature_counter` 的「AI 维护、CLI 只读」范式，取号由 merge-executor 按闭合公式执行，CLI 不新增取号逻辑。
3. **零回归**：无「已确定的设计决策」章节的提案，change-lint / merge / merge-executor / archive 行为逐字节不变；`warnings` 空时省略、DXX 类别注册不影响既有类别校验。

## 自动流程证据边界与责任分工

### 证据源

OpenLogos 自动流程涉及四类证据：

1. `tasks.md`：声明切片与任务完成状态，但不单独证明测试已通过。
2. `logos/resources/verify/test-results.jsonl`：OpenLogos reporter 写入的测试 ID 执行证据。
3. `logos/resources/verify/acceptance-report.md`：`openlogos verify` 汇总的全量验收结论。
4. driver audit / progress：RunLogos 或其它宿主记录的 agent dispatch、artifact 声明与调度结果。

架构上必须避免把四类证据压缩成单一布尔值。尤其是“本片 reporter 通过”和“全量验收失败”可以同时为真，二者应驱动 repair，而不是驱动 hard block。

### OpenLogos 主责

OpenLogos CLI 负责提供权威、结构化、可机器消费的状态：

- 当前 `proposal_step` / `next_node`；
- 当前 loop / slice 是否收敛；
- verify 的失败测试与覆盖诊断；
- artifacts / reporter / focused tests 的校验结果；
- 建议下一节点与是否需要人类介入。

### 外部 driver 主责

RunLogos / 外部 driver 负责执行调度：

- 根据 OpenLogos 输出派发 agent；
- 收集 agent 完成回报与 artifacts；
- 将 artifacts 与 OpenLogos 证据对齐；
- 在可恢复失败时重派 repair / code；
- 仅在 OpenLogos 明确输出硬阻塞或需要人类判断时停止。

### 设计约束

- `retry-exhausted` 不得作为所有校验失败的兜底出口。
- audit / progress 中的失败事件必须保留可恢复原因，不能只保留最终抽象原因。
- 当 driver 自身无法验证 artifacts 时，应输出 `driver-cannot-validate-artifacts`，而不是推断 agent 虚报。

## 二十七、切片验收事实、Gate 与恢复架构

### 27.1 组件与单一事实源

```text
MERGE_APPLY_MANIFEST + before/final test bytes
                    │
                    ▼
        TestDefinitionDiff（纯函数）
                    │
                    ▼
resources + metadata + SPEC_MERGED.test_change_set
              （同一原子事务）
                    │
                    ▼
        TestChangeSetReader（先验来源门）
                    │
                    ▼
slice-planner ──原子写──► TEST_SLICE_MANIFEST.json
                              │
                 ┌────────────┴────────────┐
                 ▼                         ▼
       SliceVerificationService      status/next/change-lint
                 │                         │
        ┌────────┴────────┐                └──► recovery 或 human block
        ▼                 ▼
 verify collector   SLICE_CHECKPOINTS.jsonl
        │
        ├──► VERIFY_PASS / VERIFY_FAIL
        └──► LOOP_ITERS(attempted_slice_id)
```

`TestDefinitionDiff` 是测试表解析、规范化、before/after 差异与 canonical hash 的唯一实现；`TestChangeSetReader` 是 marker/schema/hash/target identity 校验的唯一实现；`SliceVerificationService` 是 manifest、fingerprint、attempted slice、eligible/pending 与模式选择的唯一计算点。命令层只能消费这些不可变结果，禁止各自扫描 Delta、Git 历史或 checkbox 建立第二套算法。

### 27.2 文件职责

| 文件/事实 | 写入者 | 语义 |
|---|---|---|
| `MERGE_APPLY_MANIFEST.json` | merge-executor Agent | 严格 `baseline-merge-apply@1` prepared/metadata 最终字节；合同键不扩展 |
| `SPEC_MERGED.test_change_set` | `openlogos merge-apply` | `openlogos/test-change-set@1`；C/R、测试 target before/after identity 与 payload hash |
| `TEST_SLICE_MANIFEST.json` | `slice-planner` | 稳定切片身份、C 的唯一归属、runner selector、task/spec fingerprint |
| `SLICE_CHECKPOINTS.jsonl` | `openlogos verify` | append-only checkpoint；PASS 绑定 `slice_id + slice_manifest_sha256` |
| `LOOP_ITERS` | `openlogos verify` | 真实 Gate 尝试；checkpoint 行携 verify mode 与 attempted identity |
| `VERIFY_PASS` | `openlogos verify` | 仅 final 全量 Gate PASS |
| `VERIFY_FAIL` | `openlogos verify` | eligible/final 的真实失败；来源或 manifest 恢复态不写 |

change set 不含时间戳，输入相同则字节稳定；`SPEC_MERGED.completed_at` 继续是 marker 审计字段，不进入 change-set hash。checkpoint 读取先按 slice manifest 哈希过滤，过期行只保留审计。

### 27.3 TestChangeSet v1 数据模型

```ts
interface TestChangeSetV1 {
  schema: 'openlogos/test-change-set@1';
  change: string;
  module: string;
  source: 'semantic-before-after-diff';
  changed_test_ids: string[];
  removed_test_ids: string[];
  targets: Array<{
    target_path: string;
    before_sha256: string | null;
    after_sha256: string;
  }>;
  sha256: `sha256:${string}`;
}
```

顶层与 target 项均严格键；ID 与 target 按 ASCII 排序、去重；C/R 不相交。`sha256` 对排除自身字段的固定键序 canonical JSON 计算。change/module 与 guard 匹配；targets 与 baseline plan 中 category=test 的 prepared targets 一一相等；MODIFY before 非空，CREATE before 为 null。

### 27.4 结构化解析与差异算法

1. 使用 Markdown authority scanner 排除围栏代码与 HTML 注释。
2. 只识别具有表头、分隔行且首逻辑单元格精确匹配 canonical UT/ST/SMOKE ID 的行；逻辑 cell parser 支持 escaped pipe 与 inline-code pipe。
3. 为每个 ID 构造 `{target_path, column_identity[], cell_semantics[]}`；统一 LF、外围空白与表格对齐，不折叠内部语义文本。
4. 前态或后态的全局 ID 重复、非法 UTF-8、无法唯一确定表结构均 fail-closed。
5. 后态新增或同 ID 记录变化进入 C；前后相同留 baseline；前有后无进入 R；target_path 变化视为修改。
6. 行顺序、CRLF/LF、对齐与外围空白不触发修改；列身份/顺序或有意义 cell 变化触发修改。

### 27.5 merge-apply 原子提交

`merge-apply` 在任何写入前完成 L1～L9、guard、严格 manifest、P=T=D、source/before/final hashes、CREATE/MODIFY 与 metadata 预检。随后对全部 test targets 计算 change set，构造完整 marker，并把 resources、metadata、`SPEC_MERGED` 作为同一 `applyBaselineClosureBatch()` inputs；marker 最后写。

事务返回成功前必须重读测试 targets 与 marker，复核 after hashes、change-set hash、schema、change/module 和 manifest 绑定。任一预检、写入、fault injection 或事后复核失败，都恢复 MODIFY/metadata、删除本批 CREATE 和 marker，不留下半完成 spec-complete。

### 27.6 状态推导与恢复分层

1. 已有合法 final `VERIFY_PASS` 的 legacy 提案保持完成。
2. no-delta marker 且确无 mergeable delta时可信派生空 C/R。
3. 其余多切片提案先加载 change set；缺失、unsupported、hash/target 漂移时返回 `test-slice-manifest-invalid` + `test-slice-change-set-*` violation + human action，不派 `plan-slices`。
4. change set 有效后加载 slice manifest；missing/invalid/stale 才返回既有 `plan-slices` recovery。
5. 两层均有效时，从 PASS checkpoints 恢复 confirmed，选择首个未确认 slice 为 attempted；存在 attempted 进入 checkpoint，无 attempted 且 code 完成进入 final。

### 27.7 失败域隔离

- change set 来源失败：规格来源域；无 runner/Gate/loop/checkpoint 副作用，不能由 slice-planner 修复。
- slice manifest 缺失/已知 schema 非法/fingerprint 漂移：切片规划恢复域，不消耗代码 repair budget。
- slice 归属重复、未知 ID或 selector 不闭合：保守切片阻塞域。
- eligible 测试失败：当前 slice repair 域，写 attempted identity。
- final 失败：最终回归 repair 域，pending 必须为空。

### 27.8 OpenLogos 与 RunLogos 边界

OpenLogos 提供 C/R、violation、manifest state、next node 与 Gate 结论；RunLogos 只消费结构化动作。OpenLogos change-set 不可信时不得伪造可恢复动作；RunLogos 的 `manifest_data` 可空解析、`classifyManifest()` 生产接线、WorkUnit 与 allowlist 修复属于 companion change，不在本仓修改。

### 27.9 实现映射

- `cli/src/commands/merge-apply.ts`：before/final 输入接线、marker 构造与事务后置复核。
- 新共享纯函数模块：authority table parser、规范化 diff、canonical hash、strict reader。
- `cli/src/lib/test-slice-manifest.ts`：生产路径移除 `extractChangedTestIds()`，改从 reader 获取 C/R。
- status/next/change-lint/verify：继续消费共享 slice state，不直接解析 marker。
- `cli/test/`：S32/S39 UT/ST、fault injection、无 Git/重启与事故 fixture。

### 27.10 架构不变量

1. `MERGE_APPLY_MANIFEST` 严格合同不扩展；change set 随 marker 原子持久化。
2. `O = C` 与唯一归属继续 fail-closed；R 不进入 O。
3. C 只来自 before/after 结构化语义差异，不来自 Delta 出现集合或 Git。
4. change set 无效不得误派 slice-planner；slice manifest 无效且 change set 有效才可恢复。
5. attempted slice 从 manifest + checkpoint 恢复，不从 checkbox 反推。
6. pending 不是结果；checkpoint PASS 不等于 final PASS。
7. final 始终覆盖全部已定义非 manual 测试。

## 二十八、AI Tool Adapter Registry 与 ZCode 薄适配架构

### 28.1 组件与所有权

```text
init / adopt / sync / launch
            │
            ▼
     AiToolAdapterRegistry
       │ parse / expand / get
       │
       ├────────► Claude/OpenCode/Codex/Cursor Adapters
       │
       └────────► ZCodeAdapter
                     │ planAssets
                     ▼
              ManagedAssetTransaction
                     │
          ┌──────────┼──────────┐
          ▼          ▼          ▼
     AGENTS.md   ZCode plugin   package manifest
                         │
                         ▼
                  Hook thin wrapper
                         │ normalized event
                         ▼
                 OpenLogos Hook Runtime
                  ├─ SessionContextService
                  └─ GuardDecisionService
```

- `AiToolAdapterRegistry` 是规范值、别名、`all` 展开和能力查询的唯一事实源。
- 生命周期命令拥有流程编排与事务边界，不拥有任何宿主名称分支。
- Adapter 只拥有协议翻译、目标布局和资产清单，不复制 OpenLogos 状态派生或 guard 判据。
- `SessionContextService` 与 `GuardDecisionService` 是宿主无关领域层；Claude Code、Codex 与 ZCode 包装器只做 stdin/stdout 和字段映射。
- `ManagedAssetTransaction` 只管理 OpenLogos 标记或清单声明的资产，禁止扫描后删除未知文件。

### 28.2 Registry 数据模型

Registry 初始化时对以下不变量 fail fast：

1. 规范 `id` 与所有 `aliases` 归一化后全局唯一。
2. 每个可部署 Adapter 有非空资产规划器和稳定排序键。
3. 声明 `sessionStart` / `preToolUse` 能力时必须同时提供 Hook 映射器和共享 runtime 入口。
4. `all` 只展开 `deployable=true` 的 Adapter，输出按注册顺序稳定并去重。
5. 配置序列化只写规范 ID，不持久化别名、displayName 或运行时 capability。

Registry 返回不可变 Adapter；测试可注入 fixture Registry，但生产入口不得动态加载项目代码作为 Adapter，避免配置文件成为任意代码执行入口。

### 28.3 资产规划与原子部署

`planAssets(context)` 返回目标相对路径、资产类型、owner、内容哈希、冲突策略与文件权限。部署采用两阶段事务：

```text
plan → validate all targets → stage temp siblings → verify bytes/mode
     → atomic rename in deterministic order → report
```

- 托管文本资产按完整 marker 合并；marker 不完整立即阻断。
- 独占插件资产必须有 OpenLogos manifest identity；同路径为非 OpenLogos owner 时阻断而非覆盖。
- 事务提交失败时，恢复已替换目标的备份；若恢复失败，返回明确残留清单并使整个入口失败。
- `sync` 的 `.openlogos-sync.json` 位于所有 Adapter 事务成功之后，不能成为单个 Adapter 的副作用。

### 28.4 ZCode Adapter

ZCode Adapter 使用独立 `zcode-plugin-template/` 随 npm 包发布，模板根至少包含：

| 路径 | 所有权 | 作用 |
|---|---|---|
| `.zcode-plugin/plugin.json` | ZCode Adapter | 插件身份、版本与组件元数据 |
| `skills/*/SKILL.md` | OpenLogos | 方法论 Skills |
| `commands/*.md` | OpenLogos | `/` 命令入口 |
| `agents/*.md` | OpenLogos | 必要的专业子智能体定义 |
| `hooks/hooks.json` | ZCode Adapter | SessionStart / PreToolUse 注册 |
| `hooks/runtime.mjs` | 共享 runtime 构建产物 | stdin/stdout 协议与领域服务入口 |

`hooks/hooks.json` 采用 ZCode 标准自动发现路径，不在 manifest 重复声明。当前 ZCode 不执行项目级 Hook 配置，因此 `.zcode/config.json` 只作为用户配置事实保留，团队 guard 必须随启用的插件运行。

### 28.5 Hook 输入归一化与输出映射

输入归一化顺序：

1. 限长读取 stdin，并要求一个 JSON 对象。
2. 对公共字段同时读取 camelCase 与 snake_case；两种字段同时出现且值冲突时 fail closed。
3. 校验 `hookEventName/hook_event_name` 与当前入口相符。
4. 将 `toolName/tool_name`、`toolInput/tool_input`、`toolUseId/tool_use_id` 规范化为内部事件。
5. 把 `cwd` 解析为真实项目根内路径；不可解析、越界或符号链接逃逸时拒绝。

SessionStart 输出：

```json
{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"<阶段上下文>"}}
```

PreToolUse 阻断输出：

```json
{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"<非空原因>"}}
```

阻断同时使用 exit 2；允许使用 exit 0 和 `permissionDecision:"allow"`。未知异常不得仅返回其它非零码，因为 ZCode 会把其它非零视为可恢复 Hook 失败而继续处理后续 Hook；安全路径必须显式 deny。

### 28.6 状态读取与缓存边界

- 每次 Hook 调用重新读取当前项目状态，不跨调用缓存 active guard 或 proposal step。
- 单次 SessionStart 可把派生结果格式化为上下文；PreToolUse 必须重新求值，不能信任会话启动时快照。
- ZCode 会在新 session 捕获 Hook 配置快照，因此同步或 launch 后的验证必须创建新 session；领域状态仍在每次进程调用读取。
- transcript 临时路径不作为 OpenLogos 状态源，不写入长期数据。

### 28.7 打包与兼容边界

1. `cli/package.json.files` 或等价随包清单必须包含 `zcode-plugin-template/` 和共享 runtime 构建产物。
2. 构建期校验模板清单、Hooks JSON、Skills frontmatter、Commands frontmatter 和路径大小写；tarball 内容检查是 staging 部署前置。
3. 现有 Adapter 迁入 Registry 时先用 golden/快照锁定解析、路径、配置合并和输出，再移除旧分支；迁移不得改变用户可观察行为。
4. Qoder、TraeCode CLI 与 WorkBuddy 只能以后续 Adapter 加入，不在本提案注册占位实现。

### 28.8 实现映射

- 新增 Registry、Adapter 类型、资产事务和共享 Hook runtime 到 `cli/src/lib/` 的独立模块。
- `cli/src/commands/init.ts` 仅保留通用流程，并让 `adopt.ts`、`sync.ts`、`launch.ts` 复用同一部署入口。
- 新增 `plugin-zcode/` 或等价模板源，并在 CLI 构建/打包配置中注册。
- 现有 Claude/Codex Hook 包装器逐步调用共享 runtime；宿主特有字段映射保留在各 Adapter。

### 28.9 架构不变量

1. 新增宿主只新增 Adapter 与模板，不修改四个生命周期命令的宿主分支。
2. guard 决策只有一份；任何宿主包装器不得自行实现 allowlist。
3. 用户资产默认保留，OpenLogos 只更新可证明由自己拥有的目标。
4. 失败时不写成功版本戳、不输出全局成功、不以可恢复 Hook 错误代替 deny。
5. 部署验证仅限已确认的 staging tarball + 真实 ZCode，不隐式扩大为公开发布。

## 二十九、Qoder 薄 Adapter、插件边界与 Hook 映射架构

### 29.1 组件与所有权

```text
init / adopt / sync / launch
            │
            ▼
     AiToolAdapterRegistry
            │ qoder capability
            ▼
        QoderAdapter ──planAssets──► ManagedAssetTransaction
            │                              │
            │                              ├─ AGENTS managed block
            │                              └─ qoder-plugin-template
            ▼
     Qoder Hook Wrapper
            │ normalized event
            ▼
   OpenLogos Shared Hook Runtime
      ├─ SessionContextService
      └─ GuardDecisionService
```

- Registry 拥有 `qoder` 身份、别名、capability、`all` 展开和稳定顺序。
- 生命周期命令拥有总事务、版本戳/lifecycle 提交时机与结果汇总。
- Qoder Adapter 拥有目录布局、manifest、Qoder 环境变量、事件字段与输出/退出码映射。
- 共享 runtime 独占 lifecycle、active change、`proposal_step`、路径规范化与 allow/deny 方法论事实。
- 用户拥有 Qoder settings、不同 identity 插件、未知文件和 AGENTS marker 外内容。

### 29.2 Qoder 资产模型

| 路径 | owner | 作用 |
|---|---|---|
| `.qoder-plugin/plugin.json` | Qoder Adapter | 稳定插件 identity、版本与元数据 |
| `skills/*/SKILL.md` | OpenLogos template | 方法论 Skills |
| `commands/**/*.md` | OpenLogos template | Qoder CLI Commands |
| `agents/*.md` | OpenLogos template | 必要专业 Agents |
| `hooks/hooks.json` | Qoder Adapter | SessionStart / PreToolUse 注册 |
| `hooks/runtime.mjs` | Shared runtime build | stdin/stdout 入口与领域服务桥接 |

Qoder 可从约定目录自动发现组件；若 manifest 显式声明组件，资产规划器必须保证同一路径不被重复注册。`plugin.json` 至少校验必需 `name`、合法 JSON、稳定 identity 和 CLI 同源版本。

### 29.3 Hook 启动与环境边界

- `hooks/hooks.json` 的 command 使用双引号包裹的 `${QODER_PLUGIN_ROOT}` 或 argv 形式定位 runtime，兼容含空格/元字符的安装路径。
- 不依赖 `cwd` 等于项目根或插件根；`QODER_PROJECT_DIR`/事件 `cwd` 只作为定位输入，最终项目根由共享服务按配置事实验证。
- stdin 限长读取一个 JSON 对象；stdout 仅一条协议 JSON；日志与内部错误写 stderr。
- Qoder CLI 是本案协议验收权威。IDE 差异由未来独立入口适配，不得把产品特有字段推入共享服务。

### 29.4 事件归一化与映射

Qoder 公共输入字段为 `session_id`、`transcript_path`、`cwd`、`hook_event_name`；PreToolUse 另含 `tool_name`、`tool_input`。Adapter 先校验事件名、类型与必需字段，再构造宿主无关事件。

SessionStart exit 0 输出：

```json
{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"<阶段上下文>"}}
```

PreToolUse allow exit 0 输出：

```json
{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow"}}
```

PreToolUse deny 输出非空 reason，并 exit 2：

```json
{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"<可操作原因>"}}
```

Qoder 将其它非零退出视为非阻断错误，因此安全异常必须生成协议 deny 并采用 exit 2；不得仅抛异常或退出 1。

### 29.5 状态读取与路径安全

1. 每次 Hook 调用重新读取 guard、active slug、tasks、`proposal_step` 与必要规格，不跨调用缓存授权。
2. 文件工具目标和命令工具潜在写目标经绝对化、realpath、symlink 与工作区边界校验后再决策。
3. 未知潜在写工具、间接写盘无法可靠分类、状态矛盾或服务异常默认 deny。
4. SessionStart 可格式化当前上下文，但 PreToolUse 不信任会话快照；旧 session 也必须立即遵循最新磁盘事实。

### 29.6 资产事务与提交顺序

`planAssets` 返回目标路径、owner、内容哈希、冲突策略与权限。总流程为：

```text
plan all adapters → validate → stage → verify bytes/mode
→ atomic commit → read back → commit sync stamp/lifecycle → report
```

任一 Qoder 模板缺失、manifest/hooks/frontmatter 非法、owner 冲突、rename/读回失败都回滚本次总事务；版本戳/lifecycle 保持旧值。不得用目录镜像删除未知用户资产。

### 29.7 打包、实现与兼容边界

- npm 随包清单包含 `qoder-plugin-template/`、共享 runtime 和被声明的全部 Skills/Commands/Agents；tarball 清单是 staging 前置证据。
- 新增 Qoder Adapter 与宿主 wrapper；不修改共享 guard 判据，不在四个生命周期命令添加 Qoder 条件树。
- 现有五个宿主通过解析、资产计划、输出与 golden 回归证明零漂移。
- TRAE/TraeCode、WorkBuddy 与 Qoder IDE 特有合同不在本案实现范围。

### 29.8 架构不变量

1. Qoder Adapter 不决定阶段或权限，共享核心不解析 Qoder 专有协议。
2. 用户资产默认 preserved；只有可证明 owner 的目标可更新。
3. 所有已选 Adapter 成功后才提交 lifecycle/版本戳和全局成功。
4. hard guard 必须同时具备可观察 deny、非空原因、exit 2 与目标未变化证据。
5. 真实 tarball + 真实 Qoder CLI smoke 不得被源码合同测试替代。

## 三十、WorkBuddy 薄 Adapter、记忆隔离与真实宿主架构

### 30.1 组件边界

```mermaid
flowchart LR
  C[init/adopt/sync/launch] --> R[AiToolAdapterRegistry]
  R --> W[WorkBuddyAdapter]
  W --> P[ManagedAssetTransaction]
  P --> F[WorkBuddy 原生插件资产]
  H[hooks/runtime.mjs] --> N[WorkBuddyHookNormalizer]
  N --> S[SessionContextService]
  N --> G[GuardDecisionService]
  M[WorkBuddy 原生记忆]:::external
  W -. 不读取/不写入 .-> M
  classDef external fill:#eee,stroke:#777,stroke-dasharray: 4 4
```

- Registry 仍是规范 id、稳定顺序、alias 冲突和 capability 的唯一来源；新增 `workbuddy` 不允许四个生命周期命令出现新的宿主名称分支。
- WorkBuddyAdapter 只规划插件布局和宿主协议映射；共享事务、状态派生和 guard 判定不复制到 Adapter。
- 原生记忆是明确的外部边界，不进入 OpenLogos asset inventory、状态输入、备份、同步或回滚集合。

### 30.2 资产模型与 owner

| 资产 | OpenLogos owner | 策略 |
|---|---:|---|
| `.workbuddy-plugin/plugin.json` | 是 | identity 匹配后原子更新 |
| `skills/`、`commands/`、`agents/` 托管文件 | 是 | 清单级更新，不做目录镜像删除 |
| `hooks/hooks.json`、`hooks/runtime.mjs` | 是 | 协议校验、暂存、读回 |
| WorkBuddy settings、其它插件、未知文件 | 否 | preserve；冲突时 block |
| WorkBuddy 原生记忆 | 否 | 禁止读写、迁移、清空和授权依赖 |

模板使用 `.workbuddy-plugin/plugin.json`，Hook 命令通过 `${CODEBUDDY_PLUGIN_ROOT}` 定位 runtime。manifest 版本与 npm 包版本同源，`0.13.28` 制品清单必须覆盖所有声明组件。

### 30.3 Hook 归一化与决策流水线

```text
stdin JSON
  → 限长/类型/事件校验
  → WorkBuddy CLI/桌面工具名与字段归一化
  → cwd + 目标 realpath/symlink 边界校验
  → 每次从磁盘读取 guard、slug、tasks、proposal_step
  → SessionContextService 或 GuardDecisionService
  → WorkBuddy 协议 JSON（stdout）+ 诊断（stderr）+ exit code
```

- SessionStart 仅提供说明性上下文，不能缓存为授权；它不读取宿主记忆。
- PreToolUse 将 `Write`/`Edit`/`Bash` 和 `write_to_file`/`replace_in_file`/`execute_command` 等映射到共享动作，未知潜在写工具 fail-closed。
- allow 为 `permissionDecision=allow` + exit 0；deny 为 `permissionDecision=deny` + 非空 reason + exit 2。解析或决策异常必须被包装为同一 deny 合同。

### 30.4 生命周期与事务顺序

1. `init`/`adopt`/`sync`/`launch` 先由 Registry 选择 Adapter，再收集所有资产计划。
2. 全量预检 owner、marker、manifest、hooks、tarball 清单和目标可写性。
3. 在隔离暂存区生成并校验内容，按稳定顺序原子替换，再从磁盘读回。
4. 任一步失败回滚所有已选 Adapter 的本次变更；同步版本戳和 lifecycle 最后提交。
5. 成功后要求新 WorkBuddy session 装载插件；同一旧 session 的 PreToolUse 仍每次重读磁盘事实。

### 30.5 capability probe 与兼容边界

- 仓库 UT/ST 验证合同和事务；隔离 staging 使用 `0.13.28` 真实 npm tarball 与 WorkBuddy 5.3.5+ 验证版本、插件发现、组件和扩展 Hook capability。
- “文件已复制”不等于宿主已支持；真实 capability 缺失时部署和 smoke 保持未完成。
- 既有 Adapter 的规范值、目标、资产哈希语义和输出结构保持回归锁定；历史配置未选择 WorkBuddy 时不自动部署。
- 本架构不授权公开 npm 发布、Git tag、GitHub Release、官网部署或 push。

### 30.6 失败模型

- manifest/Hook 非法、制品缺资产、owner 冲突或读回失败：写入前阻断或全事务回滚。
- 版本低于 5.3.5、插件未发现或 Hook capability 不可用：隔离 staging 失败，不用 mock 冒充。
- 非法事件、路径逃逸、状态矛盾、未知潜在写工具或 runtime 异常：显式 deny + exit 2。
- 原生记忆前后证据发生变化：部署/smoke 失败并回滚 OpenLogos 托管资产，不尝试改写记忆“修复”。

## 三十一、TRAE capability BLOCKED 与架构排除边界

### 31.1 结论与组件边界

```mermaid
flowchart LR
  C[init / adopt / sync / launch] --> R[AiToolAdapterRegistry]
  R --> E[既有七个 deployable Adapter]
  T[TRAE 国际版 3.5.91 / CN 3.3.93]:::blocked
  T -. capability BLOCKED，不注册 .-> R
  U[Rules / Skills / Agent / MCP / 记忆]:::external
  T --> U
  U -. 不进入授权与托管边界 .-> R
  classDef blocked fill:#fee,stroke:#b00,stroke-width:2px
  classDef external fill:#eee,stroke:#777,stroke-dasharray:4 4
```

- 不创建 `TraeAdapter`、`TraeHookNormalizer`、插件/资产模板或宿主 wrapper；共享核心也不增加 TRAE 名称判断。
- Registry 继续独占规范 id、别名、capability、稳定顺序与 `all` 展开；不登记 non-deployable 占位。
- `ManagedAssetTransaction` 不接收 `.trae/**` 计划；`SessionContextService` 与 `GuardDecisionService` 不接受 TRAE 专有事件。

### 31.2 证据链与失败模型

两个真实客户端的内置 `Write` 均执行了目标改写，而项目 `.trae/hooks.json` 的拒绝脚本未生成 stdin 证据或拒绝理由。架构判定以“目标变化发生在 guard 之前或 guard 未执行”为硬失败，不因以下信号降级：

1. 客户端存在 Hooks UI、`PreToolUse` 字符串或 deny/block 处理代码；
2. Rules、Skills、自定义 Agent 或 MCP 能表达禁止写入；
3. 用户可手工将工作区加入 `enabled_folders`；
4. wrapper 可被直接调用并返回拒绝。

项目资产存在但需要每个工作区的用户信任开关，说明 Adapter 无法在不改变用户安全状态的前提下可靠部署。解析、运行、超时或状态异常若继续执行，则同样不满足 fail-closed。

### 31.3 所有权矩阵

| 对象 | OpenLogos owner | 架构策略 |
|---|---:|---|
| TRAE Rules、Skills、Agents、Commands、MCP | 否 | preserve；不扫描、不生成、不删除 |
| TRAE settings、账号与工作区信任状态 | 否 | 禁止静默改写 |
| TRAE 原生记忆 | 否 | 不读正文、不写入、不迁移、不用于授权 |
| TRAE Hook/normalizer/template | 不存在 | 不创建伪实现或占位 |
| 既有七宿主 Adapter 与托管资产 | 是/沿既有合同 | 顺序、路径、哈希与事务语义不变 |

### 31.4 重新开启架构门

未来独立提案只有在国际版与 CN 均可由项目可部署资产激活、且真实内置写/编辑/命令工具共同通过完整矩阵后，才能设计薄 Adapter。矩阵须覆盖路径边界、symlink、未知潜在写工具、非法输入、runtime 缺失、状态矛盾和超时；deny 必须先于工具执行，返回非空原因并保持目标哈希不变。任一客户端或异常路径 fail-open 即维持排除。

### 31.5 版本与部署影响

本架构决策面向 `0.13.29`，但没有源码、模板、package 或运行时变更。原定真实 `0.13.29` tarball 双客户端 staging 仅在 capability PASS 后成立；当前 BLOCKED，因此不构建、不安装、不回滚、不 smoke，也不公开发布。

## 三十二、TRAE 本地负向制品验证架构

### 32.1 架构边界

本节新增的是 OpenLogos CLI 候选制品验证链，不是 TRAE Adapter 架构。`AiToolAdapterRegistry`、`ManagedAssetTransaction`、`SessionContextService` 与 `GuardDecisionService` 的 TRAE 排除边界保持不变；新 runner 只能从公开 CLI 行为和隔离 fixture 观察 non-deployable 不变量，不接收 TRAE 专有事件。

```mermaid
flowchart LR
  B["CLI build / test / npm pack"] --> C["0.13.29 候选 tarball"]
  R["0.13.28 回滚 tarball"] --> I["一次性 local-isolated prefix"]
  C --> I
  I --> E["tarball 内 openlogos 入口"]
  E --> D["TRAE negative smoke dispatcher"]
  D --> S1["S01 init 排除 runner"]
  D --> S8["S08 sync 排除 runner"]
  D --> RB["回滚 / 恢复 runner"]
  S1 --> J["OpenLogos JSONL reporter"]
  S8 --> J
  RB --> J
  U["真实用户 HOME / 全局 npm / TRAE 用户资产"]:::external
  I -. "禁止触达" .-> U
  classDef external fill:#eee,stroke:#777,stroke-dasharray:4 4
```

### 32.2 组件职责

| 组件 | 职责 | 禁止行为 |
|---|---|---|
| Tarball Inspector | 校验包名、版本、清单、大小、SHA-256 和必要 runtime | 从网络下载未固定制品、接受版本漂移 |
| Isolation Allocator | 创建并验证 prefix、HOME、cache、workspace、evidence root | 复用真实 HOME、全局 prefix 或用户项目 |
| Installed CLI Resolver | 解析 tarball 内 `openlogos` 绝对路径并核验 realpath | 回退到 PATH 中全局 CLI、workspace link 或源码入口 |
| TRAE Negative Runner | 执行显式拒绝、`all`/sync 排除和合成用户边界哈希检查 | 启动真实 TRAE、读取记忆正文、构造 Adapter/模板 |
| Rollback Runner | 在同一 prefix 完成 `0.13.29 → 0.13.28 → 0.13.29` | 修改真实全局安装或把“可重新安装”当成已回滚 |
| Smoke Dispatcher / Reporter | 发现 SMOKE-core-124～129，执行真实断言并写 JSONL | 伪造 pass、把缺失或 skip 计为成功 |

### 32.3 隔离与所有权不变量

1. 所有可写路径必须位于一次性根目录的 realpath 下；环境变量、symlink 和命令解析不得逃逸。
2. fixture 可以包含合成 `.trae/**`、settings、账号占位、`enabled_folders` 与不透明记忆样本；runner 只比较文件清单、大小和 SHA-256。
3. 真实 TRAE 国际版/CN 的应用路径与版本只作为不变背景证据；不启动客户端，不重跑 hard guard 探测。
4. `trae` 不进入 Registry、`all`、帮助、交互、资产规划、版本戳或 reporter 的“支持宿主”字段。
5. 公共发布端点、Git 远端、Cloudflare 与用户全局 npm 均在架构边界外，runner 不提供调用路径。

### 32.4 执行与失败顺序

```mermaid
sequenceDiagram
    participant X as LocalDeployExecutor
    participant T as TarballInspector
    participant I as IsolatedPrefix
    participant C as InstalledOpenLogos
    participant R as NegativeSmokeRunner
    participant P as Reporter
    X->>T: 校验 0.13.29 与 0.13.28 tarball
    T-->>X: 版本 / 清单 / SHA-256
    X->>I: 创建一次性 HOME / prefix / cache / workspace
    X->>I: 安装 0.13.29
    I->>C: resolve realpath + --version
    C-->>X: 0.13.29 且入口位于 prefix
    X->>R: 执行 S01 / S08 负向检查
    R->>P: 写入真实断言结果
    X->>I: 安装并核验 0.13.28
    X->>I: 恢复并核验 0.13.29
    X->>R: 重跑最小排除检查
    R->>P: 写入回滚恢复证据
```

任何步骤失败都停止后续成功标记；失败清理不得改写被测证据。保留失败现场时只允许保留一次性根内的脱敏数据，并由显式开关控制。

### 32.5 版本与兼容边界

- `cli/package.json`、lockfile 和随包插件 manifest 统一为 `0.13.29`，版本读取以打包后内容为准。
- `0.13.28` 仅作明确提供且哈希固定的回滚输入，不从公共 registry 动态解析。
- 既有七宿主 Adapter、`all` 稳定顺序和用户资产所有权不变；新代码位于部署/smoke runner 与 reporter 边界，不向共享 Adapter 核心添加 TRAE 特例。
- 本架构不包含 npm publish、tag、Release、官网部署或 push。

### 33.1 架构边界

```mermaid
flowchart TB
    Registry["Locale Section Registry"]
    Template["Proposal / Tasks Templates"]
    Eval["PlanPackageEvaluator"]
    Lint["change-lint L0"]
    Status["status"]
    Next["next"]
    Flow["flow derive"]
    Manifest["Asset Manifest Builder"]
    Sync["sync stamp"]
    Host["RunLogos completion consumer"]

    Registry --> Template
    Registry --> Eval
    Eval --> Lint
    Eval --> Status
    Eval --> Next
    Eval --> Flow
    Template --> Manifest
    Registry --> Manifest
    Manifest --> Sync
    Next --> Host
```

OpenLogos 拥有 Markdown 语义、完成判断、issue、CLI JSON 和制品资产合同；宿主只拥有 WorkUnit 生命周期与展示。宿主不得反向实现 proposal/tasks parser。

### 33.2 模块与类型

- `cli/src/lib/plan-package-contract.ts`：schema、locale registry、issue code、严格类型与 canonical 序列化。
- `cli/src/lib/plan-package.ts`：纯读取 evaluator；输入为 proposal/tasks、阶段事实与现有共享 evaluator 结果。
- `cli/src/lib/proposal-lifecycle.ts`：旧导出降为 wrapper，内部委托 PlanPackageEvaluator。
- `cli/src/lib/change-lint.ts`：L0 调用 evaluator，将 issues 投影为 violations，保持 exit 0/2/1 分层。
- status/next/flow：消费同一 evaluation，不解析章节或模板字符串。
- asset manifest builder：对权威 Skill、模板和生成插件做 canonical SHA-256。

### 33.3 核心数据合同

```ts
interface CompletionIssue {
  code: string;
  path: string;
  section_id?: string;
  line?: number;
  actual?: string;
  expected?: string;
  message: string;
  fix_hint: string;
}

interface PlanPackageEvaluation {
  schema: 'openlogos/plan-package-evaluation@1';
  contract_version: string;
  ready: boolean;
  proposal: { filled: boolean; issues: CompletionIssue[] };
  tasks: {
    plan_filled: boolean;
    code_required: boolean;
    code_slices_filled: boolean;
    issues: CompletionIssue[];
  };
  issues: CompletionIssue[];
}
```

issue 集合先按 contract-defined severity/check order，再按 path、line、section_id、code 排序；同一输入必须逐字节稳定。

### 33.4 控制流与只读性

1. 命令层解析项目根、guard、slug 与阶段事实。
2. evaluator 读取 proposal/tasks 并调用既有 clarification、deployment、baseline closure、UI 声明 evaluator。
3. locale registry 完成 authority scan，识别 missing/duplicate/empty/placeholder/invalid。
4. tasks parser 分别计算 plan/code-required/code-slices 三态。
5. 聚合 issues 后计算 ready；消费者只能投影，不能覆盖。
6. change-lint/status/next/flow 运行前后不得写内容、marker、cache 或审批。

### 33.5 Plan 前沿等价与历史旁路

等价只在“尚无 Delta、无 `PLAN_APPROVED`、无更高优先级 marker/error”的 plan 前沿成立。存在 `PLAN_APPROVED|SPEC_MERGED|MERGED|VERIFY_PASS` 时先按历史阶段继续，模板新规则最多生成非阻塞 warning，不改变前沿。

### 33.6 Asset manifest 与 sync

`openlogos/asset-manifest@1` 顶层包含 `version`、`planContractVersion`、`skills`、`templates` 与 canonical payload hash。构建从根权威生成插件副本后校验无 diff；缓存键至少含 semver + payload hash。同 semver/hash 不匹配必须 fail loud。

项目 sync stamp 增加合同版本与 `managedAssetsHash`。CLI 期望 hash 与 stamp 不同时，status/next 输出过期诊断；只读仍可执行，但 producer dispatch 不得静默声称可用旧 Skill。

### 33.7 失败模型

| 失败 | 处理 | 副作用 |
|---|---|---|
| proposal 章节缺失/重复/空 | 精确 issue，ready=false | 无 |
| plan 阶段 code checkbox | `tasks_code_entry_before_spec_complete` | 无 |
| evaluator 内部读取/解析错误 | 操作错误 exit 1，禁止成功 envelope | 无 |
| 四方结论不一致 | 一致性 ST 失败，阻止制品 | 无发布 |
| 生成插件与权威 hash 不同 | 构建失败 | 不产候选包 |
| 项目 Skill 过期 | 提示 sync + 重开 session | 不覆盖用户资产 |

### 33.7.1 TestChangeSet 历史重复收敛

`TestDefinitionDiff` 将 before 表示为 `Map<TestId, TestDefinitionRecord[]>`，after 表示为严格唯一的 `Map<TestId, TestDefinitionRecord>`。before 扫描允许同 ID 多候选，并跳过列数不一致的历史歧义行；after 扫描继续复用严格 duplicate/ambiguous/UTF-8 门。差异规则固定为：after 定义与 before 任一候选 canonical bytes 相等则 unchanged；否则 changed；before ID 在 after 不存在则 removed。

该兼容层只改变内存中的 before 归并，不改变 `openlogos/test-change-set@1` marker shape、target before/after SHA-256、原子事务或后置读取校验。merge-apply 必须先证明 after 唯一，再允许历史 before 重复参与收敛，确保系统只从坏基线走向唯一最终态。

### 33.8 实现映射与不变量

- S05：next、dispatch completion、JSON Schema。
- S08：sync stamp、asset manifest、缓存诊断。
- S09：i18n scaffold、proposal lifecycle wrapper、历史兼容。
- S11：status plan_state/completion issues。
- S35：L0、问题码、四方一致性、只读测试。
- 不变量：单一 evaluator、A 被动派生、只读零写、历史不回退、宿主不复制规则、公开发布零授权。

## 三十四、合并事务单一权威架构

### 34.1 组件与所有权

```text
MergePlanBuilder (OpenLogos)
  ├─ canonical target/mode/source/before identity
  ├─ deterministic OpenLogos-produced metadata targets
  └─ canonical plan_hash / transaction_id / target_ref
            ↓
MergeTransactionStore
  ├─ MERGE_TRANSACTION.json（OpenLogos 原子写）
  ├─ merge-content/<transaction-id>/<target-id>.content（Agent 唯一写区）
  └─ private journal/staging/backup（OpenLogos 唯一写区）
            ↓ seal
MergeTransactionValidator
  ├─ slot/path/symlink/size/encoding/hash
  ├─ Markdown conservation + API/DB/schema validators
  └─ plan/target/source/before drift
            ↓ apply
BaselineClosureBatchApplier
  ├─ resources + metadata + prototype/dogfood
  ├─ test change set + completed receipt
  └─ SPEC_MERGED（最后写）
```

OpenLogos 是 plan、transaction、phase、error、正式字节、receipt 和 marker 的唯一 writer。Agent 对 transaction、正式目标和 marker 只读，只能原子替换声明的 content slot；RunLogos 只消费 CLI JSON 和 `allowed_actions/next_action`，不解析磁盘私有状态来重建权威。

### 34.2 身份与确定性

`plan_hash` 必须由稳定排序的 canonical change/module/targets/modes/source hashes/before hashes/producer/validator/contract version 经过唯一 canonical JSON 编码后计算；禁止纳入绝对路径、时间戳、进程 ID 或主机信息。`transaction_id` 与 opaque `target_ref/slot_id` 必须由冻结算法从 plan identity 派生，并用 golden fixture 锚定源码态与 tarball 安装态一致性。

相同输入重试得到相同计划身份；计划内容变化必须得到不同 `plan_hash`，不能在旧 transaction 上静默换目标。

### 34.3 状态机与动作权威

```mermaid
stateDiagram-v2
    [*] --> collecting
    collecting --> collecting: waiting / retryable content replacement
    collecting --> sealed: seal validates all inputs
    sealed --> applying: apply
    applying --> completed: atomic commit + post-read
    applying --> applying: crash recovery resumes journal
    collecting --> failed: fatal plan/identity/path invariant
    sealed --> failed: fatal sealed drift
    applying --> failed: unrecoverable journal
```

任何状态响应都携带 `allowed_actions` 和至多一个 `next_action`。内容缺失或 validator 失败不得进入 failed；fatal 不得被通用 deadline 覆盖。failed 与 completed 都是终态，重复读取必须返回同一身份和结果。

### 34.4 原子 slot 与 seal 边界

Agent 写 slot 时必须使用 transaction 声明的同目录临时路径与 rename 规则；OpenLogos 不读取半写文件。seal 在单一锁内检查缺失/多余/空/超限/symlink/逃逸/临时残留/编码/validator/hash，并冻结每个 slot 的 sealed hash。validator 失败保持 collecting，允许 Agent 替换目标 slot；seal 成功后 slot 不可变。

API/DB 等专用 validator 目标及 decision/counter/index/resource index、根 spec/skill dogfood、UI receipt 绑定、test change set、marker 由 OpenLogos 确定性生成，不经 Agent slot。

### 34.5 Apply、journal 与崩溃恢复

`applyBaselineClosureBatch()` 继续作为内部原子原语，但不再暴露外部 manifest owner。apply 先完成全批预演，再原子写 journal，随后 staging、backup 和 rename；正式提交顺序以 marker 最后写为硬约束。journal 至少冻结 transaction identity、目标 before/final hash、备份位置、提交进度和恢复策略。

启动 status/seal/apply 时先恢复未终结 journal：要么前滚到全部 final + completed receipt，要么回滚到全部 before；不得返回半新成功态。response lost 后重复 apply 必须通过 completed receipt 幂等返回，不得重新提交或产生第二个 marker。

### 34.6 no-delta、UI 与 metadata

- no-delta 创建零 Agent slot transaction，OpenLogos 直接 seal/apply并写同形 receipt；
- UI prototype 作为同批 OpenLogos target，或以不可变 UI commit receipt 绑定 `plan_hash`；
- scenario/decision counter、resource index、dogfood 与 test change set 均在同一批次计算并提交；
- `SPEC_MERGED` 只引用 completed transaction/receipt identity，不能独立 touch。

### 34.7 公共边界与实现映射

- 新增 `cli/src/lib/merge-transaction.ts`、`cli/src/commands/merge-transaction.ts` 与 receipt/contract-hash 唯一构造模块；
- `merge.ts` 只创建或读取 transaction，不直接形成第二条 no-delta/UI 成功链；
- `status.ts`、`next.ts`、flow derive/overlay/lifecycle 只投影公共状态；
- `i18n.ts` 生成的提示不再要求 Agent 写 manifest、正式目标或执行 Git；
- `merge-apply.ts` 的外部成功路径删除或固定非零退出，内部 batch applier 继续复用；
- package/prepack/postpack 必须把 schema、双语 Skill 与 golden 一起打入 `0.14.0` tarball。

### 34.8 架构不变量

1. 同一 merge change 只有一个 canonical plan、一个 transaction、一个最终 receipt。
2. 普通 Agent 对正式 target、metadata、transaction control、journal 和 marker 零写入。
3. status 只读，next/flow 不猜动作，RunLogos 不维护影子错误分类或 deadline 成功判定。
4. resources、metadata、dogfood、test change set 与 marker 全有或全无。
5. Plan Package completion 与 merge transaction 的 schema、identity、journal 和 dispatch 命名空间完全分离。
6. 本机全局 `0.14.0` tarball 与 RunLogos 真实 E2E 是架构交付门，不以源码 fixture 代替。

## Merge transaction 消费者合同完成架构


### 边界与所有权

- MergeTransactionPlanner：生成 target/slot identity 和唯一 staging 写域。
- ContentSlotGateway：验证声明路径、原子文件、编码、大小与 hash，提交为内部不可变 content。
- MergeTransactionService：唯一维护 phase、classification、allowed actions、abort 与 recover。
- ReceiptBuilder：生产无自引用 payload receipt。
- ArtifactProjector：在 receipt 外层计算 receipt/marker 文件 hash。
- RunLogos/Agent：只消费公共投影；不得读取内部 content、backup、journal 或正式 target 推导状态。

### 数据流与控制流

Agent 写声明 staging path → RunLogos 等待 WorkUnit quiescent → CLI submit-content 校验并接收 → seal 冻结输入 → apply 原子提交 payload/receipt/marker → ArtifactProjector 计算外层 hashes → completed projection 返回精确 commit_paths。

abort 只在 apply 前进入 failed/aborted，并清理全部私有制品；apply 已开始只能 recover，不能 abort。

### 不变量

1. 一个 slot 只有一个声明 staging path，file 参数必须与之相同。
2. `final_hashes` 仅覆盖 payload；`artifact_hashes` 仅覆盖 receipt/marker；并集精确等于 commit_paths。
3. receipt_sha256 不包含自身字段，任何层都不把自身文件 hash 写入自身。
4. public action 集中的每个 action 都有唯一 CLI 子命令。
5. status/next 不产生写入，不从 Git 或正式目标反推新的完成事实。

### 失败与回滚

路径、symlink、字节、schema、hash 或集合不变量失败时零正式副作用。abort 清理私有制品；apply 故障按 journal 前滚/回滚。无法证明全旧或全新时保持 recovery_required，绝不降级为 completed。

### 实现映射

主要落点为 `cli/src/lib/merge-transaction.ts`、`cli/src/commands/merge-transaction.ts`、公共 schema、status/next projector、安装态 smoke runner 与 reporter。

## 三十八、项目 YAML 单一 AST 写者与内置版本单一权威架构

本节冻结两条不变量。两者是同一类缺陷的两个投影：**写者自带一份对权威事实的猜测**——一处猜 YAML 的当前形态，一处猜内置模板的当前版本——猜测与权威失同步即产出错误，且都不会在写入时报错。

### 三十八.1 不变量 A：`logos-project.yaml` 只有 AST 写者

`logos-project.yaml` 是项目资源索引与模块元数据的正式文档，其权威状态是磁盘字节及其 YAML 文档树。所有程序化写者统一走同一形态：

```
读取字节 → parseDocument() 得文档树 → 操作目标节点 → toString() 写回
```

约束：

1. **禁止新增按正则或行锚猜测目标键当前形态的写者。** 资源索引补录、合并事务的元数据写入、决策计数器写入是同一权威的三个写入口，必须消费同一套结构化读写入口。合并事务的元数据写入已是该形态，作为范式。
2. **写者不得对目标键的形态做假设。** 同一份文件在真实项目中同时存在空 flow sequence（`init` 模板产出）、空 block 与键缺失三种形态；任何只覆盖其中一种的写者都会在其余形态上产出错误结果，且不自我暴露。
3. **后置判据是可解析性，不是字符串包含。** 每次写回后产物必须能被 CLI 捆绑的解析器无异常解析。以「产物包含某段文本」为断言的测试无法拦截本类缺陷——这正是既有回归测试放过它的原因：其 fixture 与 `init` 真实模板形态不一致，追加走了另一条分支。
4. **写回原子：** 失败不留半成品，目标文件字节保持原样。

### 三十八.2 不变量 B：内置模板内容版本只有一个来源

内置模板内容版本的唯一权威是 flow loader 维护的版本映射。它有三类投影：项目实例 overlay 的 `extends` 字段、`flow show` 输出的 `builtin_version`、版本不匹配告警的判定。约束：

1. **写入端与判定端读同一映射。** overlay 写入端组装 `builtin:<lifecycle>@<映射值>`，判定端比对同一映射值，两者结构上不可能失同步。
2. **禁止影子来源。** 写入端字面量、方法论规格文档中的版本枚举、测试 fixture 与期望值中的具体版本号，都是该权威的复制品；任一存在即会随 bump 腐化。规格文档只描述「唯一来源是 loader 映射」，测试断言引用映射本身。
3. **自检判据：** CLI 新写出的 overlay 经 overlay 解析后 `warnings` 不含版本不匹配告警。写者产出立即触发本进程告警，即为不变量被破坏。

### 三十八.3 降级可见性架构

`logos-project.yaml` 解析失败时进入恢复分支，恢复器只抢救 `modules` / `scenarios` / `deployment_gates`；未列入恢复范围的字段（含 `resource_index`）被丢弃。恢复的目的是让 CLI 在部分损坏下仍可用，不是让损坏不可见。因此：

- 降级状态必须在**人类可读通道**与机器通道同时可见，两通道对同一状态的判断一致；
- 人类可读告警至少说出解析状态与未被恢复的字段名，并指向重建入口；
- 健康项目零新增输出（golden 零漂移）；
- **恢复不等于修复**：CLI 不代用户改写正式文档，处置权归人。自动重建会用规则推断的 desc 覆盖人工撰写的条目且不可回滚。

### 三十八.4 存量 overlay 迁移的判据边界

版本不匹配告警的语义是「请复核 overlay 是否仍引用有效 node id」。它对两类对象同时触发：CLI 刚生成的新文件（无需复核）与真正引用了已删除节点的老 overlay（需要复核）。修好写入端只解决前者的增量，存量仍在。

迁移判据取「该 overlay 引用的全部 node id 在新版本内置模板中是否仍可解析」：全部可解析 → 自动提升并提示；任一失效 → 保持原值并继续告警。该判据恰好等价于告警文案所问的问题本身，因此迁移之后残留的告警一律是真告警。迁移幂等，对已是当前版本的 overlay 为 no-op，且不触碰用户自定义的 overlay 操作。

### 三十八.5 追溯

- 需求：AC-YAMLW-01～08；功能规格：§2.47。
- 场景：S08（补录时序与后置判据）、S09（overlay 注入与迁移）、S11（降级告警出口）。
- 测试：UT-S08-43～46、ST-S08-30～31、UT-S09-275～278、ST-S09-108、UT-S11-75～77、ST-S11-44；安装态 SMOKE-core-169。

## 三十九、事务可寻址性与 smoke 账本可审计架构

本节冻结两条不变量。两者是同一个失败模式的两次出现：**一个真实存在的事实失去了出口**——一次是已终结事务不可读，一次是环境不具备被静默吞掉。都不报错，都表现为「看起来正常」或「无法归因的红」。

### 三十九.1 不变量 A：事务身份的可寻址性不随生命周期消失

merge transaction 的权威状态是提案目录下的 `MERGE_TRANSACTION.json` 与 `MERGE_RECEIPT.json` 字节。`archive` 只**移动**这些字节的位置，不销毁它们——因此可寻址性也不应随之消失。

约束：

1. **解析按固定顺序、单点实现**：`logos/changes/<slug>` → `logos/changes/archive/<时间戳>-<slug>`，命中即止。该查找只有一个实现；runner、跨仓工具与其它消费方一律调用它。任何第二套目录拼接规则都是影子源，会随归档命名规则演进而腐化。
2. **可读性 ≠ 可写性**：归档提案只放行只读动作，写动作 fail-closed 并给出稳定 classification。归档的语义是「该变更已终结」；恢复可读是为了审计与重放判据，不是为了让终结的东西重新可改写。这条边界一旦放开，「归档」就不再是一个状态，而只是一次目录搬迁。
3. **禁止绕行**：不得通过把 guard 指回已归档提案来获得可读性。那会把另一个正在进行的变更挤出活跃位，用破坏当前状态的方式换取读取历史状态。
4. **多命中即歧义**：同一 slug 命中多个归档目录时 fail-closed 要求显式消歧，不取第一个——与本仓章节锚解析的既有 fail-closed 原则一致。

### 三十九.2 不变量 B：smoke 账本必须能区分 not-applicable 与 not-run

门禁判据是 `failed == 0 && uncovered == 0 && diagnostics == 0`，其中 `uncovered` = 已定义但**没有任何结果记录**的用例。因此「记录的有无」本身就是一个判据输入——runner 静默零记录退出，等于把「我不适用」和「我没跑」压成同一个信号。

约束：

1. **不适用必须留痕**：runner 判定环境不具备时，为其全部 owned 用例写 `skip` 记录并携带不适用原因，成功退出。skip 的统计口径沿用 S19 已合并规则（计入 executed、不计入 uncovered、不计入 failed），本节不新增语义。
2. **判据不为容忍缺口而放宽**：出路是补全账本，不是接受 uncovered。放宽 `isPass` 会让门禁永久失去对「该跑没跑」的检测能力。
3. **不适用不是通过**：禁止以伪造 `pass` 填补覆盖；同样禁止把真实失败降级为 skip。三种状态各自承载不同事实，混用即毁掉账本的可审计性。
4. **一次性用例以终态为判据**：迁移 / 恢复类用例的被测对象是会被消费的外部事务，其判据必须是「终态可重放」而非「处于某中间相位」。以中间相位为必要条件的用例，会在被测能力**正常工作之后**反而永久失败——这正是 `SMOKE-core-168` 的失效机理。

### 三十九.3 与既有单一权威原则的关系

不变量 A 是 §三十八 两条不变量的同族推论：写者不得自带对权威事实的猜测（§三十八），消费者也不得自带对权威**位置**的猜测（本节）。两者合起来才构成完整的单点：权威的内容与权威的寻址方式都只有一个来源。

不变量 B 与 §三十八.3 的降级可见性同构：恢复机制（YAML 恢复 / smoke skip）存在的意义是让系统在部分不可用时仍能工作，**不是**让不可用变得不可见。恢复必须留痕，痕迹必须可审计。

### 三十九.4 追溯

- 需求：AC-TXADDR-01～05、AC-SMOKE-NA-01～04；功能规格：§2.48。
- 场景：S09（归档事务只读寻址与写动作 fail-closed）、S19（不适用显式 skip 与门禁判定）。
- 测试：UT-S09-279～282、ST-S09-109、UT-S19-29～32、ST-S19-18；安装态 SMOKE-core-170。

## 四十、AI 资源视图的输入边界与路径判据锚定架构

本节冻结两条不变量。它们与 §三十八、§三十九同族：那两节管的是**权威的内容**与**权威的位置**不得被猜测，本节管的是**喂给 AI 的输入集合**不得被污染，以及**路径判据**不得比它该覆盖的范围更宽。

### 四十.1 不变量 A：事务内部工作区不进入 AI 资源视图

`resource_index` 是 CLI 生成的 `CLAUDE.md` / `AGENTS.md` 指示 AI 首先读取的资源视图。它的输入集合必须只含权威规格文档。

约束：

1. **产物与报告分层**：`logos/resources/verify/` 顶层是验收/冒烟报告（属规格产出，收录）；其子目录是事务工作区、证据包与部署制品（属运行产物，排除）。判据按这条**结构**划线，不按目录名枚举——枚举会在每次新增证据目录时腐化。
2. **与 baseline-closure 规范一致**：`logos/spec/baseline-closure.md` 已明文禁止 baseline-seed staging/partial 未提交集合进入 effective view。`resource_index` 就是一种 effective view，因此该禁令天然适用。本不变量不是新增约束，而是消除实现与既有规范之间的漂移。
3. **副本不得与权威并列**：事务工作区中的 `staging/`、`resolved/` 存放主文档的完整副本。它们与权威文档同名、常常内容更旧。一旦并列进索引，AI 就在两个同名条目之间无从选择——这比缺条目更糟，因为它看起来是正常的。
4. **禁止为放行内部目录而在描述层开特例**：若某个内部目录确有收录必要，应在候选范围层显式表达，而不是让它借描述规则蒙混进来。

### 四十.2 不变量 B：路径判据必须从项目根锚定

路径 → 文档语义的推断规则，其判据必须锚定到项目根，禁止子串命中。

约束：

1. **嵌套路径不得冒充权威**：任何把权威路径整体内嵌其中的路径（事务工作区、归档、备份、临时拷贝），都不得命中权威规则。未锚定的判据会让副本获得与权威**逐字相同**的描述。
2. **独立于输入边界**：本不变量不依赖不变量 A 的取舍。即便某天某个内部目录被有意放行，嵌套路径仍不得冒充权威文档的描述——两条判据各自成立，不互为前提。
3. **无匹配即无描述**：推断不出描述的路径走 skipped，不被收录。这条既有语义保持不变；但它意味着**描述规则的覆盖面等于索引的收录面**，所以规则漏了什么，索引就永久缺什么（见不变量 C）。

### 四十.3 不变量 C：跨模块的 kind 集合与描述规则必须有机器锚

baseline-seed 的 kind 集合与资源索引的描述规则分处两个模块：前者定义「棕地 seed 必须产出什么」，后者定义「什么路径能被索引识别」。两者之间此前只有人的记忆维系，于是发生了失配——CLI 要求产出的必需 kind，CLI 自己的索引认不出来，该文档因此永远缺席。

约束：

1. 每个 kind 的规范产出路径都必须能推断出非空描述；该对齐由测试锚定，不靠约定。
2. 兜底规则按**目录**补，不按文件名开洞——同一目录下的其它合法 kind 必须一并覆盖，否则下一个 kind 会重犯同样的错。
3. 这是「两个模块各自持有同一事实的一部分」的典型形态：与 §三十八.2 的版本号、§三十九.1 的目录位置同类，差别只在于这次分裂的是**集合的覆盖面**而非某个值。

### 四十.4 追溯

- 需求：AC-RIDX-01～07；功能规格：§2.49。
- 场景：S08 同步 AI 工具资产与资源索引。
- 测试：UT-S08-47～50、ST-S08-32～33；安装态 SMOKE-core-171。

## 四十一、门禁前置可满足性与阶段宽严一致架构

本节冻结两条不变量。它们治的是一类此前没有被命名的缺陷：**门禁自身构成的环**——通过条件依赖了通过之后才被允许的产物，于是门永远打不开，且失败原因看起来像是用户没填完。

### 四十一.1 不变量 A：门禁的前置条件必须在该门所处状态下可满足

每个门都定义了它所处的状态；该状态同时规定了此刻**允许存在**哪些产物。门的通过条件不得依赖该状态下不允许存在的产物。

约束：

1. **判据必须与状态定义相容**。`flow-spec` §12.4 把 plan 门所处状态定义为「`proposal.md` 与 `tasks.md` 均已脱模板、但尚未产出任何 delta」。任何要求「某个 delta 已存在」的通过条件都与该定义直接矛盾——两个条件不可能同时成立，环因此闭合。
2. **不可满足的前置条件必须被识别为缺陷，而非用户错误**。本缺陷的诊断文案是「proposal/tasks 尚未完成脱模板」，而 proposal 已完全脱模板；缺的是一个此刻不可能满足的条件。**误导性归因是这类环的典型伴生症状**：它把系统性死锁伪装成填写不全，使用户在正确的方向上反复徒劳。
3. **解法是分阶段，不是放行**。把「此刻可判的」与「此刻不可判的」分开：前者在当前阶段判，后者推迟到产物本该存在的阶段判。最终强度不降——只是拦截点移到它能真正生效的位置。
4. **禁止以手工 marker 绕过门禁派生**。绕过会丢失 gate 的审计轨迹与 provenance 输入，把一个可诊断的缺陷转成不可见的状态漂移。

### 四十一.2 不变量 B：同一校验器对同类产物的阶段宽严必须一致

同一校验器中，若两个字段引用的是同类产物（都是「本提案计划产出、此刻可能尚不存在」的引用），它们在每个阶段必须适用同等宽严。

约束：

1. **不对称即缺陷信号**。`authority_ref` 已建模「plan 阶段产物尚不存在」（接受闭包计划中声明 CREATE 的目标），`tests` 却要求此刻已在 effective view——两条判据对「当前处于哪个阶段」持有不同假设，而阶段是同一个事实。谁对谁错不需要争论：**同一事实不能有两种读法**。
2. **已有的建模应被复用而非各写一份**。plan 阶段的「产物尚不存在」这一概念在本模块中已经存在实现；新增判据应消费它，不得另起炉灶。
3. 阶段对称性由测试锚定，不靠约定——两个字段在同一提案下的判定结论必须可成对断言。

### 四十一.3 与既有不变量的关系

本节与 §四十.3（跨模块集合覆盖面必须有机器锚）同属「同一事实被两处各自持有」的族谱，差别在于分裂的维度：

| 节 | 分裂的是 | 表现 |
|---|---|---|
| §三十八.2 | 某个**值**（内置模板版本号） | 写入端与判定端失同步，产物一出生就触发自身告警 |
| §三十九.1 | 权威的**位置**（提案目录布局） | 归档后事务不可寻址 |
| §四十.3 | 集合的**覆盖面**（kind 集合 ↔ 描述规则） | CLI 要求产出的 kind，CLI 自己认不出 |
| §四十一.2 | 事实的**读法**（当前处于哪个阶段） | 同一校验器两个字段对阶段假设不一致，其一构成死锁 |
| §四十一.4 | **判据实现本身**（同一问题的多份答案） | 权威判据存在却被绕过，其中一份读法还不同 |

四者的修法一致：认定唯一权威，让所有消费方读同一处，并用机器判据锚住。

### 四十一.4 不变量 C：一个判据只能有一个实现

前四条不变量管的是「事实的值 / 位置 / 覆盖面 / 读法」不得分裂。第五条管的是更前一层：**判据的实现本身不得分裂**。

> 对同一个问题，代码库中只能有一个能被指名的权威实现。消费方一律调用它，不得内联复制一份等价逻辑，也不得各自维护一份等价常量。

判定分裂的提问顺序：

1. 这个事实有没有一个能被指出来的唯一所有者？
2. 若两处答案不同，谁说了算？

第 2 问答不出，即为分裂。**等价复制同样是分裂**——它今天不出错，只是因为两份恰好还一致；它把「保持一致」从编译期保障降级成人工纪律，而这种降级从不留下失败信号。

三种典型形态与本次的实例：

| 形态 | 危害 | 本次实例 |
|---|---|---|
| 权威 helper 存在但被绕过 | 绕过者可以悄悄漂移出不同语义 | `hasSpecCompleteMarker` 存在，`change-lint` 却只认 `SPEC_MERGED` |
| 同一常量集合各列一份 | 新增成员时只改一处，另一处静默落后 | `HISTORICAL_MARKERS` 在两个文件各列一份 |
| 投影只有冻结、没有一致性锚 | sha256 只证明「没被改」，不证明「与源一致」 | `next.schema.json` 的 `proposalStep` 枚举 |

第三种形态需要单独点明：**冻结不是锚**。哈希冻结保证文件未被意外改动，但源头前进时，冻结的副本会安静地落在后面，而校验依然全绿。要证明一致，必须有一条直接比对源与投影的断言；投影有几份，锚就得有几条。

### 四十一.5 追溯

- 需求：AC-PLANGATE-01～11；功能规格：§2.50。
- 场景：S05 查看下一步建议（`proposal_step` 派生）、S35 提案计划产物左移硬检查。
- 测试：UT-S05-47～50、ST-S05-22、UT-S35-121～126、ST-S35-22～23；安装态 SMOKE-core-172。

## 四十一.6、判据分裂的第四形态与门禁可满足性的可执行保障

本节补充 §四十一.1 与 §四十一.4 两条既有不变量的落地缺口：前者至今只是文字，没有失败信号；后者的形态清单还缺一种最隐蔽的。

### 四十一.6.1 第四种分裂形态：消费方自建缩水副本

§四十一.4 已列出三种形态：权威 helper 被绕过、同一常量各列一份、投影只有冻结没有锚。本次发现第四种：

> **权威判据存在、也确实被调用了，但消费方只采信它的一部分结论。**

| 形态 | 调用链看起来 | 分裂藏在哪 |
|---|---|---|
| 权威 helper 被绕过 | 错的（没调用） | 调用与否 |
| 同一常量各列一份 | 无调用 | 定义处 |
| 投影只有冻结没有锚 | 正确 | 缺一致性断言 |
| **消费方自建缩水副本** | **正确（确实调用了）** | **结果被怎样使用** |

第四种最难发现：`runChangeLint` 确实跑了，返回值也确实被读了，日志里能看到它的结论。分裂发生在下一行——消费方用一份自己维护的白名单过滤掉了大部分结论。任何只看「有没有调用权威」的检查都会放过它。

**判定问法要相应扩展**。§四十一.4 的两问是「这个事实有没有唯一所有者」「两处答案不同时谁说了算」。补第三问：

> **消费方是否完整采信了权威的结论？还是只挑了其中一部分？**

挑选本身就是在自建判据。「只关心这几类违规」等价于「我有一套自己的合规定义」。

### 四十一.6.2 不变量 D：门禁可满足性必须由可执行断言保障

§四十一.1 冻结了「门禁的前置条件必须在该门所处状态下可满足」。但它至今只是架构文字——违反它不会让任何测试变红。plan 门死锁能长期潜伏，根因正是**没有任何自动手段能发现一道门在它自己的阶段不可能过**。

> **每一道门都必须有一条可执行断言：为该门所处阶段构造合法最小提案，断言其通过。**

「合法最小提案」＝ 只包含该阶段按流程定义应当存在的产物，不多不少。plan 阶段的最小提案不含任何 delta；merge 阶段的含完整 proposal/tasks 与全部 delta、不含 `[code]` 切片。

这条断言的价值不在验证当前门集（它们都已核对可满足），而在**新增门禁时立刻给出失败信号**。

一般原则：

> **写在架构里的不变量，如果没有对应的可执行断言，就只是一句愿望。** 冻结一条不变量的同时必须冻结它的失败信号——否则它只在有人记得时成立。

这与 §四十一.4 第三形态「冻结不是锚」是同一件事在不同层面的表现：那里说的是数据副本需要比对断言，这里说的是架构约束需要执行断言。**没有失败信号的约束不是约束。**

### 四十一.6.3 收紧判据时的误伤边界

准入判据收紧会拒绝更多提案。「误伤」特指提案合规却被拒，只有两个来源，且都可逐门核对：

| 来源 | 核对方法 |
|---|---|
| 门在其阶段不可满足 | 该阶段应有的产物是否足以满足其前置——由 §四十一.6.2 的断言持续保障 |
| 门依赖作者控制不了的外部状态 | 该门的读取范围是否超出提案目录；超出时须核对并发模型能否使其变化 |

**收紧前必须完成这两项核对，并把结论写进提案。** 只做收紧不做核对，等于把误伤风险留给用户在生产中发现——这正是 plan 门死锁的产生方式。

同样禁止以「先告警后阻断」的灰度过渡替代核对：灰度会让同一判据在同一时刻有两种强度，本身即 §四十一.4 要消除的形态。

### 四十一.6.4 与既有不变量的关系

| 条目 | 分裂的对象 | 典型症状 |
|---|---|---|
| §三十八.2 | 某个**值**（内置模板版本号） | 写入端与判定端失同步 |
| §三十九.1 | 权威的**位置**（提案目录布局） | 归档后事务不可寻址 |
| §四十.3 | 集合的**覆盖面**（kind 集合 ↔ 描述规则） | CLI 要求产出的 kind，CLI 自己认不出 |
| §四十一.2 | 事实的**读法**（当前处于哪个阶段） | 同一校验器两字段对阶段假设不一致 |
| §四十一.4 | **判据的实现**（同一问题的多份答案） | 权威判据存在却被绕过 |
| §四十一.6.1 | **结论的采信范围**（调用了但只信一半） | 两条准入路径对同一提案给出不同结果 |
| §四十一.6.2 | **约束与其失败信号**（有约束无断言） | 违反不变量不会让任何测试变红 |

### 四十一.6.5 追溯

- 需求：AC-MERGEGATE-01～11；功能规格：§2.51。
- 场景：S05、S09、S13、S19、S32、S35。
- 测试：UT-S09-283～286、UT-S35-127～131、ST-S09-110、ST-S35-24；安装态 SMOKE-core-173。

## 四十二、环境能力缺失不得成为交付阻断

§四十一.1 冻结了「门禁的前置条件必须在该门所处状态下可满足」，处理的是**阶段**维度：门要求的产物在它自己的阶段不可能存在。本节补上同一原则在**环境**维度的表现，并给出分层校验的自述义务。

### 四十二.1 不变量 E：能力缺失只能降级，不能阻断

> **环境能力的缺失不得成为交付阻断。**校验器发现所需适配器不可用时，只能降级为可留痕的较弱层级，不得把「我做不到」表述为「你不合格」。

判定一件事属于「能力缺失」还是「提案缺陷」，看**责任归属**：

| 情形 | 归属 | 正确处置 |
|---|---|---|
| payload 缺 `CREATE TABLE` | 提案缺陷 | 拒绝 |
| payload 语法错误 | 提案缺陷 | 拒绝 |
| 本机没装 `sqlite3` | 环境能力 | 降级 + 留痕 |
| 该方言的适配器尚未实现 | **产品能力** | 降级 + 留痕 |

第四行最容易被误判——它看上去像「校验没通过」，实际是**产品尚未提供该能力**。把它表述为失败，等于让用户为工具的未完成买单。

这类缺陷比 §四十一.1 的阶段死锁更硬：阶段死锁至少还有绕法（补齐产物、换个顺序），而能力缺失对用户**没有任何合法出路**——除了谎报环境。而谎报正是闭包机制要防的事，于是门禁反过来诱导了它本要防止的行为。

**识别信号**：当一条错误信息里出现「不可用」「不支持」「未实现」，而它导致的是**拒绝**而非**降级**时，几乎一定违反本不变量。

### 四十二.2 不变量 F：分层校验必须如实自述层级

> **任何分层校验都必须如实报告其实际执行到的层级；不得以层级不足冒充已通过该层级。**

降级之后若只回一个「通过」，用户会以为得到了完整校验。因此降级必须携带三项可归因信息：**原因、缺失项、实际执行到的层级**。

这与 §四十一.4 第三形态「冻结不是锚」是同一件事在不同层面的表现：

| 条目 | 弱证据 | 被误当成 |
|---|---|---|
| §四十一.4 | sha256 冻结（文件没被改） | 一致性锚（与源一致） |
| §四十二.2 | 结构检查（形状完整） | 方言校验（语法/执行真实） |

两处都是**证明力弱的东西声称成了强的**。防法相同：让证据自述其强度，而不是让消费方假定。

### 四十二.3 降级留痕与既有契约的同构

S19 已冻结的 smoke「不适用留痕」处理的是同一形状：环境不具备时写显式 `skip` + 原因 + 缺失项，而非静默零记录或伪造通过。本节把该契约推广为**跨维度的通用要求**：

| 维度 | 能力缺失的表现 | 留痕形态 |
|---|---|---|
| smoke（S19） | 历史制品不在本机 | `skip` + reason + missing_requirements |
| SQL 校验（S39） | 方言适配器未实现/未安装 | 通过 + 降级原因 + 缺失项 + 已执行层级 |

**共同判据**：能力不具备时，「不适用」与「没跑」不得在结果里同形。

### 四十二.4 与既有不变量的关系

| 条目 | 分裂/缺口的对象 | 典型症状 |
|---|---|---|
| §四十一.1 | 门禁前置的**可满足性（阶段）** | 通过条件依赖该门之后才允许产出的产物 |
| §四十一.4 | **判据的实现** | 权威判据存在却被绕过 |
| §四十一.6.1 | 结论的**采信范围** | 调用了权威却只信一半 |
| §四十一.6.2 | 约束与其**失败信号** | 违反不变量不会让任何测试变红 |
| §四十二.1 | 门禁前置的**可满足性（环境）** | 产品未实现的能力被表述为用户不合格 |
| §四十二.2 | 证据的**强度自述** | 弱层级冒充强层级 |

### 四十二.5 追溯

- 需求：AC-SQLGATE-01～09；功能规格：§2.52。
- 场景：S35、S39。
- 测试：UT-S39-59～UT-S39-64、ST-S39-28、UT-S35-132～UT-S35-133、ST-S35-25；安装态 SMOKE-core-174。

## 四十三、产物写入权必须与判定权同源

§四十一.4 管的是**判据的实现**不得分裂，§四十一.6.1 管的是**结论的采信范围**，§四十二.1 管的是**能力缺失的责任归属**。本节补上一个此前未被冻结的维度：**产物的写入权**。

### 四十三.1 不变量 G：写入权与判定权同源

> **规格声明由谁判定某个产物是否合法，该产物就必须由谁写出。**判定权与写入权分离时，判定方只能在事后发现问题，无法在事前防止问题。

典型症状是「规格写着 X 是唯一生产者，实际生产者却是别人」。识别方法是问一个具体问题：

> **这个产物的字节，最后一次是被谁写进磁盘的？**

答案与规格声明的生产者不一致，即为分离。

本次的实例：`spec/test-slice-manifest.md` 声明「slice-planner 是 manifest 唯一生产者」，OpenLogos 也确实导出了 `writeTestSliceManifestAtomic()`——但 `cli/src/` 中该函数**调用方为 0**。真正写出字节的是 Agent，以 `node -e` 手工调用该导出函数。

**判定方拥有全部业务原语却不拥有写入权，是最隐蔽的一种分离**：它看上去很完备（原语齐全、判定正确、诊断可归因），唯独在最后一步把笔交给了别人。

### 四十三.2 不变量 H：原子一致性必须由构造保证


> **多个产物之间存在硬性一致性约束时，该一致性必须由构造保证——同一次事务、同一个写入者、同一个时刻——不得由纪律、约定或自查维持。**

判断一条约束是「构造保证」还是「纪律维持」，看它被违反时会发生什么：

| | 违反时 |
|---|---|
| 构造保证 | 不可能发生，或立刻失败并回滚 |
| 纪律维持 | 悄悄发生，事后才被发现 |

本次的实例：manifest 的 `task_fingerprint` 是对 `tasks.md` 的 `[code]` 段求得的指纹。二者由同一 Agent 分两次写出，中间存在漂移窗口。现行规格用文字要求「必须在同一轮规划中共同收敛」，并设了一道 `change-lint` 硬门——但该门**由被检查者自己运行**。

**自查不是门。** 生产者兼任检查者时，检查是否发生、发生在哪个时刻，都取决于生产者自己。这与 §四十一.6.2「没有失败信号的约束不是约束」是同一族问题的两种形态：那里是缺少断言，这里是断言的执行权在被断言者手里。

#### 四十三.2.1 原子写入不等于合法产出：终态必须经自身判定器复核

把两个产物收进同一次事务，只保证了它们**同生共死**，没有保证它们**合法**。事务可以原子地写出一对互相一致、但业务上非法的产物，然后宣告成功。

> **事务在提交终态之前，必须用自身的判定器复核它刚写出的产物；判为非法即整体回滚，不得进入成功终态。**

判断一次「原子写入」是否真的兑现了不变量 H，问两个问题，缺一不可：

| 问题 | 只答对第一个的后果 |
|---|---|
| 写盘失败时会不会留下半写态？ | —— |
| 写盘成功但产出非法时，事务会不会照样宣告成功？ | 非法产物获得成功终态，一致性只是「一致地错」 |

只验证成功路径与写盘异常路径，无法区分这两者：**产出非法在顺利路径上同样表现为「原子写入成功」**。

##### 复核的适用性是前置条件：不适用不是负面结论

复核判据存在**适用范围**时（本实例：`shouldUseSliceVerification()` 对单切片计划按设计恒为假——`owned_test_ids` 的确定性恢复在单切片下没有意义），守门必须先判适用性、再消费复核结论：

> **判定器按设计不适用（返回 `null`）时跳过复核、照常放行终态；只有判定器实际给出的负面结论（`invalid` / `stale` / `unsupported`）才触发整体回滚。**

把「不适用」与「负面结论」合并成同一失败分支（如以 `status !== 'valid'` 作唯一判据），会把复核范围之外的**合法形态**整类误拒——0.14.12～0.14.13 的实例：所有单切片提案的 apply 必然回滚，错误信息「判为 unknown，已整体回滚：0 条违规」。**0 条违规正是判定器根本没运行的特征**：若产物真的非法，违规数必然非零。识别方法同样可机械执行：

> **失败终态是否伴随非零的失败证据？** 失败而证据为零，说明失败结论不是判定器给出的，而是守门把「没有结论」读成了结论。

`null` 也不得被无差别当作 `valid`：放行分支必须显式区分「按设计不适用」与「判为合法」两种来源，否则未来新增的 `null` 来源会被静默放行，失去失败信号（§四十一.6.2 的反向形态）。

##### 复核器零调用方是本条最隐蔽的违反形态

本次实例：`cli/src/lib/test-slice-transaction.ts` 中确实存在

```ts
/** 复核：apply 后 manifest 被既有判定器判为何种状态。不新建第二套 validator。 */
export function verifyAppliedManifest(root, proposalDir) { … }
```

而全仓 `grep` 的结果只有它自己的定义行——**调用方为 0**。复核器被写了出来、注释也写明了意图，却从未接进 `apply` 主路径。于是 `apply` 写盘成功即置 `completed`，同一进程内的判定器随即把这份刚写出的产物判为 `invalid`。

这是 §四十一.6.2「没有失败信号的约束不是约束」的一个具体且极易漏检的形态：**代码里存在一个看起来在守卫这条约束的函数，但没有任何执行路径经过它。** 代码审查看到函数在场就以为约束成立；测试不覆盖它是因为它根本不在主路径上。识别方法是一个可机械执行的检查：

> **这条约束被违反时，具体哪一行会失败？** 答不出来，或答案是一个零调用方的函数，则该约束不存在。

##### 与写入权的关系

判定权与写入权同源（§四十三.1）是复核成为可能的**前提**，不是复核本身。写入方拥有全部判定原语却在提交终态前不调用，属于「拥有能力而不行使」——比权限分离更隐蔽，因为它在架构图上看不出任何缺口。

### 四十三.3 两条不变量的关系

不变量 G 是因，H 是果：

- 写入权分散到多方（G 被违反）→ 多产物无法在同一次写入中收敛（H 只能靠纪律）
- 写入权收归单一方（G 成立）→ 原子性可由构造直接提供（H 自然成立）

因此修复顺序只能是先 G 后 H。反过来先给分散的写入者加约束（「请更小心地保持一致」），是在给症状加纪律。

### 四十三.4 迁移形态：不双跑、不回退

写入权转移是**唯一权威的切换**，不是能力的叠加。因此：

- 不保留「旧写入者仍可写」的兼容分支；
- 消费方缺事务投影时结构化 fail closed，**不得**回落到旧链；
- 不为「执行期间替换 CLI」设计兼容——该情形只出现在自举开发，由人工处理。

保留回退分支会让两个写入者并存，等于把 G 的违反固化为设计。

### 四十三.5 与既有不变量的关系


| 条目 | 分裂/缺口的对象 | 典型症状 |
|---|---|---|
| §三十八.2 | 某个**值** | 写入端与判定端失同步 |
| §三十九.1 | 权威的**位置** | 归档后事务不可寻址 |
| §四十.3 | 集合的**覆盖面** | CLI 要求产出的 kind，CLI 自己认不出 |
| §四十一.2 | 事实的**读法** | 同一校验器两字段对阶段假设不一致 |
| §四十一.4 | **判据的实现** | 权威判据存在却被绕过 |
| §四十一.6.1 | 结论的**采信范围** | 调用了权威却只信一半 |
| §四十一.6.2 | 约束与其**失败信号** | 违反不变量不会让任何测试变红 |
| §四十二.1 | 能力缺失的**责任归属** | 产品未实现的能力被表述为用户不合格 |
| §四十二.2 | 证据的**强度自述** | 弱层级冒充强层级 |
| §四十三.1 | 产物的**写入权** | 规格声明的生产者不是实际写入者 |
| §四十三.2 | 一致性的**保证方式** | 硬约束由纪律而非构造维持 |
| §四十三.2.1 | 终态的**准入条件** | 事务原子地写出非法产物后宣告成功；复核器存在但零调用方 |

### 四十三.6 追溯

- 需求：AC-SLICETX-01～12；功能规格：§2.53。
- 场景：S09、S13、S19、S28、S32。
- 测试：UT-S32-52～58、ST-S32-18～19、UT-S28-45～46、UT-S09-287～288、UT-S13-67、UT-S19-34；安装态 SMOKE-core-175。

## 四十五、合并事务的终态出路（spec-mutability）

> 来源变更：fix-merge-transaction-abort-recover-reopen。对齐 §四十四（切片事务 plan-mutability 回边）：终态不是永久冻结，出路必须受控、留痕、单一权威。

### 45.1 缺陷形态

`createMergeTransaction()` 对既有事务文件无条件幂等返回、不区分终态；叠加终态动作域为空（fatal `failed` → `[]`、`completed` → `[]`），任何终态都只能靠人工删除 `MERGE_TRANSACTION.json` 脱困——与 §三十四（合并事务单一权威）、§四十三（写入权与判定权同源）直接冲突。

### 45.2 架构决策

1. **活跃名额只含非终态**（对齐切片侧 §2.53.6.1）：创建入口遇 `failed`（含 aborted/fatal）先归档（`merge-transactions/<id>.json`）再重新规划；`completed` 受保护，仅经显式 `reopen` 让位，禁止静默重建。
2. **动作域闭合**：fatal `failed` 扩充 `abort` 出边；`completed` 扩充 `reopen` 出边（`--reason` 必填；`SPEC_MERGED` 在场须 `--confirm-spec-merged`）。任何终态从此都有受控出路，`MergeTransactionService` 仍是 phase / classification / allowed actions 的唯一维护者（§三十四不变）。
3. **作废靠指纹自然传导**：reopen 只作废 `SPEC_MERGED` + 留痕，不级联删除下游产物；重合并后 `spec_fingerprint` 变化使既有 manifest 判 stale，走切片侧既有恢复 / 重划回边收敛——两侧回边正交、不互相顶替，不新建第二套级联清理。
4. **与 0.14.2 preflight-reopen 的边界**：preflight-reopen 是 sealed 内、事务身份不变的退回；本节 reopen 是 completed 终态、旧事务归档 + 新事务重建的回边。判据、留痕与归档互不复用。

### 45.3 强制点

- 留痕 `MERGE_REOPENS.jsonl` append-only；归档事务只供审计、不作 fallback 真相源（承 S37 archive audit-only 契约）。
- 人工删除事务文件 / 手工改写 `SPEC_MERGED` 的旁路显式禁止（Registry forbidden shadow sources）。
- 投影与拒绝文案由真实 phase / classification / marker 状态推出（承 §2.53.6.2 同族约束）。
- 追溯：需求 AC-MTXOUT-01～07；功能规格 §2.58；测试 UT-S09-289～292、ST-S09-111、SMOKE-core-181。

## 四十六、Cursor 薄 Adapter、hooks 合并写入与部分强度门禁架构

### 46.1 组件边界

Cursor 三件套补齐完全复用 D06 底座：`AiToolAdapterRegistry` 拥有能力声明，共享 SessionContextService / GuardDecisionService 拥有阶段上下文与 guard 决策事实，Cursor Adapter 是薄层——只负责：

1. Cursor 原生 Agent Skills 布局映射（`.cursor/skills/<name>/SKILL.md`，commands 以 `disable-model-invocation: true` Skills 表达）；
2. `.cursor/hooks.json` 协议字段转换（事件名、stdin/stdout JSON 契约、`permission` 字段、退出码）；
3. 安装布局与托管 `.mdc` 迁移清单派生。

Adapter 不复制任何决策逻辑；`preToolUse: false` 的能力声明由 Registry 单点持有（capability honesty，D09），所有消费方从声明读取，不得按宿主名推断。

### 46.2 资产模型与 owner

```text
.cursor/
├── skills/<openlogos-skill>/SKILL.md     # OpenLogos 托管（含 commands 形式）
├── agents/change-reviewer.md             # OpenLogos 托管 subagent
├── hooks.json                            # 共享文件：仅 OpenLogos 托管条目归 OpenLogos
└── rules/                                # 历史托管 .mdc 待清理；用户自有 rules 永不触碰
```

- Skills 与 subagent 目录级归 OpenLogos，走既有 `ManagedAssetTransaction` 原子替换。
- `hooks.json` 是用户共享文件，**不适用**整文件事务替换，采用 46.3 的合并写入。
- 托管 `.mdc` 清理清单由 OpenLogos Skill 名单静态派生（`<skill-name>.mdc` + `openlogos-policy.mdc`），严禁通配删除。

### 46.3 hooks.json 合并写入

1. 读取 → 解析失败即 fail loud（报告路径，零写入）；不存在则以 `{"version": 1, "hooks": {}}` 起底。
2. 以托管 command 路径为身份识别 OpenLogos 条目；增改仅限托管条目，其余条目与未知字段原样保留（字节级不变由测试锚定）。
3. 临时文件写入同目录后 rename 原子落盘；写回后读回校验用户条目未漂移。
4. 幂等：重复执行零 diff；回滚/卸载仅移除托管条目。

### 46.4 Hook 归一化与部分强度决策流水线

```text
cursor event                共享服务                     cursor 输出
sessionStart          →  SessionContextService  →  stdout JSON 上下文注入
beforeShellExecution  →  GuardDecisionService   →  permission allow/deny + 非空原因（deny 硬阻断）
afterFileEdit         →  GuardDecisionService   →  越界事后检测报告（不可阻断，固定如实提示）
```

- 每次事件调用重新读取 guard 与提案状态，无缓存。
- fail-closed 分横竖两路：shell 路径任何异常一律 deny；编辑路径任何异常一律产出「无法安全判断」报告。
- IDE 侧 `preToolUse` 完整硬拦由 Cursor 自身按同一 `hooks.json` 生效，OpenLogos 不维护第二份配置、不探测 IDE 存在性。

### 46.5 生命周期与事务顺序

`init` / `adopt` / `sync` / `launch` 统一顺序：

1. Skills + subagent 走 `ManagedAssetTransaction`（staging → 校验 → 原子替换）；
2. hooks.json 合并写入；
3. 托管 `.mdc` 清理（迁移完成点）；
4. 全部 Adapter 成功后才刷新 `.openlogos-sync.json` / 提交 lifecycle。

任一步失败：已替换目录由事务回滚，hooks.json 未写入或已按托管条目回退，`.mdc` 不提前删除——不留半套资产。

### 46.6 capability 实测与兼容边界

- staging 验收以真实 cursor-agent 实测 hook 事件覆盖面为准（sessionStart / beforeShellExecution / afterShellExecution / afterFileEdit / postToolUse / stop 为 2026-04 官方口径，属输入假设而非承诺）；实测结果写入部署报告。
- 若实测发现 CLI 已支持 `preToolUse`，capability 更新走后续独立提案，本架构的合并写入与流水线无需变更。
- 其余六宿主的资产计划与输出结构由既有 golden 回归锁定。

### 46.7 失败模型

| 失败面 | 行为 |
|---|---|
| 模板缺失 / SKILL.md frontmatter 非法 | 部署前校验失败，报告精确路径 |
| hooks.json 不可解析 | fail loud，零写入 |
| 用户条目将被覆盖 | 拒绝写入并报告冲突条目 |
| 事务中途失败 | 目录回滚 + hooks 回退 + `.mdc` 保留，版本戳不变 |
| guard 状态不可读 | shell deny / 编辑报告「无法安全判断」 |

## 四十七、merge 前沿推进判据与事务事实同源（marker 影子判据退休）

<a id="merge-frontier-transaction-fact"></a>

### 47.1 问题与边界

0.14.x 生产路径的 `openlogos merge` 唯一副作用是创建 / 推进合并事务（`MERGE_TRANSACTION.json`），但 flow 前沿的 done 裁决仍指向 0.13.x 的 `MERGE_PROMPT_GENERATED` / `MERGE_PROMPT.md`——生产路径永不产生的影子事实。这违反「判据只能有一个实现、且必须是真实产生的事实」（§四十一.4 同族），制造结构性死区。本节确立 merge 前沿事实的 authority cutover。

### 47.2 权威事实（fact: merge-frontier.generate-node-done）

| 要素 | 内容 |
|---|---|
| canonical_state | 「generate-merge-prompt 节点已完成」：活跃提案目录存在 `MERGE_TRANSACTION.json`（事务已创建 / 幂等在场 / 重建）；legacy 测试模式兼容既有 marker |
| sole_writer | `openlogos merge` 的 `createMergeTransaction()`（事务文件唯一写者，含终态归档让位重建） |
| mutation_entry | `openlogos merge <slug>` |
| decision_api | `launched.yaml` `done_when` 与 `flow-derive` step 推导——同一判据的两处声明，回归钉一致；单改任一处即缺陷 |
| projections | `proposal_step: merge-generated`、`next_node: apply-merge`、`status/next.data.merge_transaction`（活跃事务在场必挂） |
| freshness | status/next 每次调用重读事务文件与 marker，无缓存 |
| retired shadow sources | 生产语义下的 `MERGE_PROMPT_GENERATED` / `MERGE_PROMPT.md`（仅 legacy 测试模式保留，作为 done_when 兼容或项） |
| forbidden fallbacks | 宿主自行 stat 事务文件推导 step；把「exit 0 + 前沿暂不动」判为失败；生产路径写 MERGE_PROMPT marker；存量失配事务就地迁移 |

### 47.3 后置条件二分与宿主合同

`openlogos merge` 成功后置条件按情形二分（详见功能规格 §2.60.3）：no-delta 当场 `SPEC_MERGED` 前沿即进；有 delta 开事务、前沿推进 `merge-generated` 并停在 apply 前——该中间态合法，宿主以「exit 0 + 事务在盘且 phase 合法」判本跳成功。存量事务 contract/schema 失配一律 fail-closed + 稳定错误码 + abort 重开，不迁移（D10）。

### 47.4 cutover 与回退边界

- old_writer_stop：影子判据只存在于 flow 规格与 flow-derive 的死引用（生产本就无写者）；legacy 测试模式保留 marker 仅供 0.13.x 合同回归。
- new_writer_start：`done_when` 与 flow-derive 同步改认事务存在性；投影升格必挂。
- rollback_boundary：纯判据与规格文本变更、无数据迁移；回退须同时还原 `done_when`、flow-derive 与规格文本三处。
- exit_evidence：安装态 smoke 全链「merge 开事务 → submit → seal → apply → `SPEC_MERGED` → status/next step 前进」通过，且固定 0.14.18 对照复现 ready-to-merge 死区（防断言空转）。

## 四十八、test change set 提案级权威与 reopen 前滚合并

<a id="test-change-set-proposal-scope"></a>

### 组件职责

- **TestChangeSetBuilder（`buildTestChangeSet`）**：保持纯函数——对给定 targets 快照对计算语义 diff。不感知 reopen。
- **前滚合并器（buildMergePreflight 内）**：唯一新增职责点。构建当前快照 diff 后，读取 `MERGE_REOPENS.jsonl` 与其点名的归档 receipt，按重开时序前滚合并 changed/removed（changed 前滚并集、removed 后写胜出），targets/hash 保持当前快照、sha256 重算。seal 与 apply 共用此构建点，保证 preflight 摘要与最终 marker 同源。
- **MergeTransactionService（apply）**：唯一 writer 不变；前滚后的 change set 随 receipt 与 `SPEC_MERGED` 经 `applyBaselineClosureBatch` 原子落盘。
- **消费者（TestChangeSetReader / validateTestSliceManifest / slice-aware verify / slice-planner）**：零变化——仍只读当前 `SPEC_MERGED.test_change_set`。

### 数据流

```mermaid
flowchart LR
    R[MERGE_REOPENS.jsonl] -->|时序 lineage| F[前滚合并器<br/>buildMergePreflight]
    A["merge-transactions/&lt;old&gt;.receipt.json<br/>（audit-only for consumers）"] -->|核心受控读取| F
    D[当前事务快照 diff] --> F
    F -->|前滚后 change set| W[apply 原子落盘]
    W --> M[SPEC_MERGED.test_change_set]
    M --> C[切片校验 / verify / slice-planner]
```

### Authority Registry 追加行

```yaml
- fact_id: test-change-set.proposal-scope
  semantic_scope: 某提案引入/修改/删除了哪些测试 ID（提案级累计事实，非「最近一次事务的快照 diff」）
  authority_owner: merge apply 的 test change set 构建器（buildMergePreflight 唯一构建点，seal/apply 同源）
  canonical_state: 当前 SPEC_MERGED.test_change_set（schema openlogos/test-change-set@1；存在 reopen 留痕时为前滚合并结果）
  sole_writer: merge 事务 apply（applyBaselineClosureBatch 原子落盘；前滚只发生在该 writer 内部）
  mutation_entry: openlogos merge transaction apply（含 reopen 重建后的二次 apply）
  decision_api: readTestChangeSet / validateTestChangeSet（接口与 schema 不变）
  projections:
    - id: slice-manifest-owned-subset-check
      consumer: validateTestSliceManifest 的 owned⊆changed 校验
      freshness_proof: 每次校验重读当前 marker 并验 payload hash 与 target after hash
      rebuild_rule: marker 随 apply 重算重写；不可信时 fail-closed 阻断，不回退推导
      writable: false
    - id: slice-aware-verify-exemption
      consumer: slice-aware verify 的按切片归属豁免
      freshness_proof: 与 owned⊆changed 同一 reader 同源
      rebuild_rule: 同上
      writable: false
    - id: slice-planner-cr-source
      consumer: slice-planner 的 C/R 唯一来源
      freshness_proof: 规划时读取当前 marker，无缓存
      rebuild_rule: 同上
      writable: false
  recovery_source: 提案目录 SPEC_MERGED、MERGE_REOPENS.jsonl 与 merge-transactions/ 归档 receipt（后者仅供核心前滚与审计）
  retired_shadow_sources:
    - transaction-local-diff-as-proposal-change-set
  forbidden_shadow_sources:
    - consumer-union-archived-receipts-to-adjudicate
    - derive-change-set-from-deltas-or-git
    - hand-edit-spec-merged-test-change-set
    - runner-selectors-as-authoritative-ownership
  cutover_exit: reopen 后部分幂等重合并的 changed_test_ids 保持提案级完整、多切片 owned 校验通过（UT-S09-309～312、ST-S09-118～119、UT-S32-69～70、ST-S32-23、SMOKE-core-191），固定 0.14.19 对照复现空 change set；无留痕提案与 0.14.19 逐字节一致
```

### 不变量

1. 前滚只在核心 apply 路径内发生；任何消费者读取归档 receipt 裁决均属 forbidden fallback。
2. preflight `test_change_set_sha256` 与 `SPEC_MERGED.test_change_set.sha256` 恒同源（同一构建点产物）。
3. changed/removed 前滚后仍满足 v1 schema 全部校验（排序、去重、不相交、targets 与 baseline plan 一致）。

## 四十九、环境事实不入 verify 期断言

### 49.1 缺陷形态：不是谁忘了改快照，是流程结构保证它过期

launched flow 的门序恒为 `verify → deploy → smoke`，而升版是 `[deploy]` 的规定动作（部署方案「版本号：`cli/package.json` `version` patch +1」）。两者叠加得到一条可推导的结论：

```text
verify 恒早于 deploy  ∧  版本号在 deploy 期才改变
  ⟹ 任何在 verify 期求值、且把包版本号写成字面量的断言，
     其期望值必然是**上一个**版本 ⟹ 下一次发布后必红
```

这不是「谁忘了更新快照」的操作失误，而是**结构性必然**。实证：`a16bf6a` 在 S19 修过一次同形态缺陷（发布 tripwire 钉死版本/机器状态），S34 的 golden 快照漏网，0.15.3 发布后 `npm test` 即红——同一形态两次发生，说明单点修补不收敛。

### 49.2 原则

> **环境事实不得进入 verify 期断言的期望值。**

「环境事实」指**不由被测代码决定、而由运行环境或发布动作决定**的值：包版本号、绝对路径、主机名与用户名、墙上时钟、临时目录名、本机全局安装现值。

需要校验这类值时，唯一合规形态是**运行时读取 + 关系断言**：

| 反例（禁止） | 正例（要求） |
|---|---|
| `expect(snapshot).toContain('"version":"0.15.2"')` | `expect(tarballVersion).toBe(readPkgVersion())`——两侧都在运行时读取，断言其**关系**相等 |
| `expect(out).toBe('/tmp/xyz123/logos/...')` | 先按 `<ROOT>` 规范化再比对（`UT-S34-09` 既有手法） |
| `expect(globalVersion).toBe('0.15.3')` | 断言执行前后**逐字一致**（`ST-S19-22` 步骤⑤），不断言它等于某具体值 |

**边界（同样重要）**：契约字段不是环境事实。`data.contract.version = "1.0.0"` 由被测代码决定、是本项目对外承诺的一部分，**必须**继续逐字节钉死；把它一并「规范化」等于把被测性质当噪声抹掉。判别式是一句话：**这个值变化时，是代码变了还是环境变了？**

### 49.3 守卫：把约定变成会红的门

原则若只写进文档，第三次仍会复发（前两次分别写在 code review 结论与提案概述里，都没拦住）。故立一道**元测试**。

**它的判据必须按「字段语义」分类，不能按「是否等于当前版本」匹配**——这是本节最容易写错、也已经写错过一次的地方（delta-r1 F1）。推导：升版发生在 verify 之后，因此故障快照里钉着的恰恰是**上一个**版本；以「等于当前包版本」为判据的守卫，在真实故障输入上命中数为零。实测佐证：`cli/package.json` 为 `0.15.3` 时，故障快照 `s34-feature.test.ts.snap` 的 envelope 版本是 `0.15.2`，按「等于当前值」扫描全仓，命中集合为空。

判据因此分三类位置：

| 位置类别 | 处置 |
|---|---|
| **包版本承载位**（envelope 顶层 `version`、`--version` 输出、tarball/安装包版本） | 出现**任意** `x.y.z` 形态字面量即失败——与它是否等于当前版本无关；该位置的合法形态只有规范化占位符 |
| **契约版本位**（`data.contract.version`、`spec/schema/*.json` 内嵌契约版本） | 必须是固定字面量断言；守卫不得报错，反过来该位置被规范化成占位符**也判失败** |
| **叙述文本**（注释、用例标题、文档字符串中的历史版本） | 不是断言期望值，不参与判定 |

守卫本身不含任何版本字面量（判据是「该位置是否允许出现版本」，而非某个具体值），因此不随发布过期。守卫与原则的关系同 §四十一.6.2：**约束必须有失败信号，只被写下、没有检查者的约束等于不存在**；而**判据选错的守卫等于没有守卫**——它会在唯一该拦的那次输入上放行。

### 49.4 与 flow 时序的关系（明示不改）

本节**不主张**调整 `verify → deploy → smoke` 的门序。该时序是正确的（验收先于发布）；缺陷在于让 verify 期断言依赖部署期事实。若未来出现其他「部署期才产生的事实」需要验收，一律沿用 §49.2 的形态（运行时读取 + 关系断言），或把该断言下沉到 smoke（部署后求值），而不是移动门的位置。

## 五十、delta RENAMED op 与章节标题权威

### 50.1 缺陷形态：四个 op 都改不了文档标题

`composeOpenLogosMarkdown` 的实现事实决定了现有四个 op 的能力边界：

| op | 对标题行的作用 | 依据 |
|---|---|---|
| `ADDED` | 顶层块**恒发 level 2**（`let level = 2`），层级由锚的父段决定，无法产出 H1 | 合成器 ADDED 分支 |
| `MODIFIED` | 替换段落正文，**标题行取 `resolution.hit.rawHeading`**——原样保留，改不了标题文本 | 合成器 MODIFY 分支 |
| `REMOVED` | 整节删除 | — |
| `REMOVED-ITEMS` | 纯声明，merge 不据其编辑 | — |

于是「把文档 H1 从已删机制名改成现名」这一整类变更，在方法论内**无路可走**：`MODIFIED` 改不了标题，`REMOVED` + `ADDED` 会把整节降级为 H2 并搬到文末。此前的处置一律是「越出 delta 的授权手工改」，代价是该次变更不可追溯、且限制会反复复发。

### 50.2 职责边界

新增第五个 op **`RENAMED`**，职责**恰好一件事**：改写被锚定章节的**标题文本**。

- **不动正文**：段落 body 逐字节保留，`RENAMED` 块自身不携带正文；
- **不动层级**：新标题沿用原标题行的 `#` 数量，H1 改名后仍是 H1；
- **不动位置**：章节在文档中的偏移不变（区别于 `REMOVED` + `ADDED` 的「删了再追加到文末」）；
- **定位语义与既有 op 同源**：走同一个 `resolveSectionAnchor`，支持标题路径锚（`父 > 子`）与序数锚（`<标题> [n]`），命中 0 或多个一律 fail-closed。

由此，`RENAMED` 是四 op 之外**唯一**能作用于标题行的 op，也是**唯一**能作用于 H1 的 op。

### 50.3 与既有 op 的组合与冲突

- 同一 delta 内 `RENAMED` 与其它 op 可共存，按块顺序依次作用于演进中的文档；
- `RENAMED` 之后若还要改该节正文，用**新标题**作为 `MODIFIED` 的锚（顺序敏感，与既有多块语义一致）；
- 对同一章节先 `REMOVED` 再 `RENAMED`（或反序）是冲突，第二个块必然锚解析失败——由既有 fail-closed 路径拒绝，不需新增冲突规则；
- **守恒（L8）不受影响**：`RENAMED` 不增删任何结构化条目，故不产生 `delta_implicit_id_removal` 一类判定；但若新标题与文档中既有标题**重复**，会破坏后续章节可寻址性，须由 `lint-specs` 的 `duplicate_heading` 检查项在人读侧暴露。

### 50.4 为什么不是「放宽 ADDED」

备选方案是让 `ADDED` 支持显式层级（如 `## ADDED — # 新标题`）。否决理由：`ADDED` 的语义是「新增一节内容」，而更名的语义是「同一节换个名字」——把两者塞进一个 op，会让「这节是新的还是旧的」在 delta 文本里不可判别，破坏 `verifyAgentMaterialOutcome` 的物质结果复验（它按 op 分别核对新增/替换/删除的结果形态）。**op 的粒度应与语义对齐**，这与「判据只能有一份」是同一条设计纪律的两面。

## 五十一、规范化形式不得充当产出内容

### 51.1 缺陷形态：定位用的规范化形式被拿去当落盘内容

合并引擎对章节锚做**规范化**以支持等价匹配——`parseDeltaBlocks` 把锚存成 `stripInlineCode(rawAnchor)`，`resolveSectionAnchor` 对候选标题做同样处理，于是 `` `X` `` 与 `X` 在定位上等价。这是正确的：锚是**寻址坐标**，坐标不该因排版标记而失配。

错的是把同一份规范化结果拿去当**产出内容**。`composeOpenLogosMarkdown` 的 `ADDED` 分支曾这样发射新章节标题：

```ts
const segments = block.anchor.split(' > ').map(item => stripInlineCode(item).trim());
const title = segments[segments.length - 1];   // ← 用的是剥离版
```

而 `stripInlineCode` 是**整段删除**行内代码而非脱掉反引号。于是凡标题含 `` `x` `` 的 `ADDED` 块，合并后该段内容**从标题里消失**：

| delta 里写下的标题 | 落盘的标题 |
|---|---|
| ``Delta `RENAMED` op：章节标题更名`` | `Delta  op：章节标题更名` |
| ``3.17 `state_inconsistency` 对账投影字段`` | `3.17  对账投影字段` |

两处都是已合并规格中的真实损坏，分别发生于 2026-09-11 与 2026-09-07——**两次都无人发觉**。

### 51.2 为什么没有检查者

`verifyAgentMaterialOutcome` 对 `ADDED` 的后置条件是「锚在 final 中唯一命中」。而锚本身就是剥离版，落盘标题也被同样剥离——**两边用同一把尺子量，永远相等**。复验对这类损坏天然盲：它验证了「章节存在」，从未验证「章节叫对了名字」。

这是「判据选错的守卫等于没有守卫」（§49.3）的第三次出现，也是本节要立成原则的理由：

> **规范化形式只用于比较与定位，不得充当落盘内容。**
> 产出内容一律取**原始形式**；产出后必须有一道检查者对账「写下的 == 落盘的」，且该对账**不得使用与产出同一条规范化管道**——否则它只是把同一个错误算了两遍。

### 51.3 边界：哪些是「规范化形式」

| 形式 | 用途 | 可否作为产出 |
|---|---|---|
| `stripInlineCode` 后的锚 | 章节定位、等价匹配 | **否**——落盘标题取 `rawAnchor` |
| `normalizeText` 后的 `task_text` | manifest 与 `[code]` 条目比对 | 否——落盘取原文 |
| `<ROOT>` / `<PKG_VERSION>` 等规范化占位 | golden 比对时抹平环境事实（§四十九） | 否——它们本就只存在于比对侧，不落盘 |

三者是同一条原则的不同面：**比较可以宽松，写入必须精确**。

### 51.4 与既有原则的关系

- §四十九「环境事实不入 verify 期断言」管的是**比对侧不该收紧什么**；本节管的是**产出侧不该放宽什么**。两者互补：前者防假红，后者防静默损坏。
- §四十一.6.2「约束必须有失败信号」是本节 51.2 的上位原则——本节给出该原则的一个具体失效模式：**检查者与被检查者共用同一条规范化管道时，检查恒真**。

## 五十二、Windows 平台兼容约束

来源变更 fix-windows-platform-compat。起因是 Windows 用户报告 `openlogos merge` 在事务 staging 阶段报 `EPERM: operation not permitted, fsync`（`logos/resources/reference/openlogos-windows-merge-fsync-bug-report.md`）；随后的专项排查确认同类问题分布在事务落盘、路径处理、钩子脚本、换行与环境默认值五个面上。它们有同一个结构性成因：**开发机为 macOS、CI 只跑 ubuntu，POSIX 与 Windows 行为不同的地方在本仓没有任何可观测信号**。本节把各面的约束立为规范，使后续代码有可对照的判据、测试有可证伪的目标。

### 52.1 路径分隔符边界

1. **OS 路径与项目相对路径是两种类型，不得混用字符串操作**。由 `path.join` / `resolve` / `relative` / `dirname` / `readdirSync` 得到的是 OS 路径（Windows 为 `\`）；写入 JSON / marker / manifest、与 `logos/...` 形态常量比较、作为 Map key 的是项目相对 posix 路径（`/`）。
2. OS 路径只经 `node:path` API 取目录、文件名、扩展名，**禁止** `split('/')`、`lastIndexOf('/')`、`startsWith(x + '/')` 等按 `/` 的字符串拆解。
3. `listFiles`（`cli/src/lib/list-files.ts`）的返回值定义为「相对传入目录、`/` 分隔」的 posix 相对路径——它的全部消费方都把结果当 posix 相对路径使用，统一出口一次消除该类缺陷，消费方不各自 `replace`。
4. 判定「是否绝对路径」必须同时识别 posix 与 win32 形态（`path.isAbsolute` 或 `path.win32.isAbsolute`），不得以 `startsWith('/')` 代替。
5. 在 win32 上比较两个来自不同调用的绝对路径（如 journal 中记录的路径与本次运行计算的路径）时，比较前统一大小写（`toLocaleLowerCase('en-US')`，与 `canonical-target.ts` / `baseline-apply.ts` 既有口径同源）；非 win32 保持区分大小写。
6. 钩子脚本（bash）在比较白名单前缀与 plan 收窄前缀之前，先把相对路径中的 `\` 统一为 `/`；跨盘符无法求相对路径时按「项目根之外」处理（管辖边界既有语义），不得回退为绝对路径再与相对前缀比较。

### 52.2 持久化句柄

1. 对文件执行 fsync 必须经**可写、不截断、不创建**的句柄（`openSync(path, 'r+')`）或写入时的原句柄。Windows 以 `FlushFileBuffers` 实现 fsync，只读句柄返回 `EPERM`；POSIX 两者等价，故本约束对 POSIX 零行为变化。
2. 事务落盘原语 `fsyncFile`（`cli/src/lib/baseline-apply.ts`）是 staging、backup、journal、目标 rename 后、回滚恢复五条路径的唯一刷新入口；约束落在该单点。
3. 禁止以捕获 `EPERM` 后跳过、或按平台跳过 fsync 的方式「修复」——那会丢失持久化保证。fsync 的真实失败（如 `EIO`）照常抛出并触发既有整批回滚。

### 52.3 瞬时错误重试分工

Windows 上杀毒软件、搜索索引器、IDE 文件监听会短暂持有文件或目录句柄，使 rename / 删除偶发 `EPERM` / `EACCES` / `EBUSY`。

| 操作 | 机制 | 边界 |
|---|---|---|
| 递归删除（`rmSync(..., { recursive: true })`） | **直接使用 Node 内置** `maxRetries` / `retryDelay`（对 `EBUSY` / `EMFILE` / `ENFILE` / `ENOTEMPTY` / `EPERM` 线性退避，耗尽后抛出），经只设默认参数的薄封装统一取值 | 不自建删除重试循环；内置能力不覆盖 `EACCES`——删除时的 `EACCES` 多为真实权限问题，不重试是正确行为 |
| 文件 / 目录 rename | 共享 helper：仅 `process.platform === 'win32'` 且错误码属于 archive-watch 既有判据（`EPERM` / `EACCES` / `EBUSY`）时有界重试，总等待上限约 1 秒 | Node 无 rename 重试选项，自建范围仅此一处；判据复用 `archive-watch.ts` 既有实现，不另写一份；用尽后原样抛出，调用方既有回滚路径不变 |

跨卷 rename 不是瞬时错误：备份目录必须建在目标**同级目录**（同卷），不得建在 `os.tmpdir()` 下再 rename 过去（项目不在系统盘时 `EXDEV`）。

### 52.4 换行保真

哈希绑定的规格、原型与托管钩子脚本依赖**原始字节**跨机一致（`test-change-set.ts` 的 `after_sha256`、`ui-provenance.ts` 的原型哈希、`baseline-provenance.ts` 的章节 `source_hash`、bash 钩子的 shebang 行）。Git 在 `core.autocrlf=true` 下签出会把 LF 改成 CRLF，使这些对账误报漂移、钩子报 `bash\r`。

1. **预防**：`init` / `sync` 向项目根 `.gitattributes` 写入幂等的 OpenLogos 托管块，对 `logos/**` 与托管钩子 / 运行时目录设 `-text`（关闭换行转换、字节原样；不影响 diff）。托管块以起止标记识别，块外用户内容字节保真；重复执行零 diff。`-text` 只作用于之后的签出。
2. **存量恢复**（已被转换的工作区）——不依赖 `git add --renormalize`（对 `-text` 路径不会把 CRLF 改回 LF，反而可能把 CRLF 原样纳入索引并扩散到其它机器）：
   - 托管钩子与运行时脚本本就由 `sync` 以随包可信字节重写，覆盖即恢复。
   - 哈希绑定的规格与原型：读取 Git index 中该路径的权威 blob；**仅当**工作区字节与「该 blob 的 LF→CRLF 转换结果」逐字节相等（即除换行外无任何本地修改）时，才把工作区写回 blob 原始字节，并用既有哈希复验。
   - 工作区含换行以外的本地修改、index 不可读、非 Git 仓库、或写回后哈希复验失败：一律不动，逐路径报告需人工处理。
3. **禁止**：改变哈希算法（如哈希前归一化 `\r\n`，会与存量哈希形成两套口径）、对工作区批量改换行、重签哈希。

### 52.5 外部命令与钩子可移植性

1. **Python 探测**：候选依次 `python3` → `python` → `py -3`，以**实际执行成功**（如 `-c "import sys"` 退出 0）为准，不以 `command -v` 为准——Windows 上 `python3` 可能是可被发现但运行即失败的微软商店占位别名。CLI（`init` 的 Python 提示）、钩子脚本与 `ui-ux-pro-max` Skill 同一口径。
2. **钩子读 stdin**：node 分支以 `readFileSync(0)` 读取，不得读 `/dev/stdin`（Windows 版 Node 解析为 `<盘>:\dev\stdin`）。node 是 OpenLogos 运行前提，因此 node 分支是钩子输入解析的主路径，Python 仅在真实可执行时使用。
3. **钩子输入不可解析时 fail-closed**：写入门禁无法得知工具名即已失明，放行等于关闭门禁；Claude Code guard 与 ZCode / Qoder / Cursor 既有 fail-closed 契约对齐（规范见 `spec/pretooluse-guard.md`）。
4. **调用 npm 全局命令**：Windows 全局入口为 `.cmd` 包装，Node ≥ 18.20 / 20.12 不带 shell 时无法 `spawn`。在 win32 上以 shell 方式调用并逐个引用参数；POSIX 维持直接 `spawn`。
5. **bash 脚本型 hook**：不依赖文件关联或可执行位，按宿主分别落实：
   - **Codex**：宿主 hook 配置中以显式 `bash <脚本路径>` 调用（现行合同不变）。
   - **Claude Code**：以 Git Bash 为运行前提（Windows 上 Claude Code 用 Git Bash 执行 hook，找不到时改用 PowerShell）。注册命令在 bash 下直接执行脚本、不经 node 中转，使门禁入口不依赖 node（node 不可执行时由脚本内 Python 回退解析输入）；在 PowerShell 下必须无法成功求值（不得是整体加引号的单个字符串——那会被当作字符串表达式求值并以 0 退出），从而由宿主按失败阻断 PreToolUse（Windows 无 Git Bash 时宿主把 PreToolUse 失败当作阻断）。Windows 上 `init` / `adopt` / `sync` 检查 Git Bash 是否可被找到，找不到时给出前提警告。规则权威见功能规格 §2.105 与 `spec/pretooluse-guard.md`「hook 注册形态（规范性）」（fix-claude-hook-windows-powershell-fallback）。
6. POSIX 专有路径不得作为跨平台默认值（如 `/private/tmp`），默认值在**读取时**按平台解析，不在生成配置时固化为某台机器的绝对路径（见 52.6）。
7. **node 类 hook 命令与 shell 方言无关**：Claude Code 的 hook 命令可能由 Git Bash 执行，也可能由 PowerShell 执行。以 node 运行的 hook（事后检查引擎）只能用 Claude Code 自行处理的 `${CLAUDE_PROJECT_DIR}` / `${CLAUDE_PLUGIN_ROOT}` 占位符定位文件，不得使用依赖 shell 展开的裸 `$VAR`（PowerShell 下 `$CLAUDE_PROJECT_DIR` 展开为空，路径退化为盘符根）；命令中只出现 `node`、双引号包裹的脚本路径与纯文本参数（fix-claude-hook-windows-powershell-fallback）。

### 52.6 沙箱默认根

沙箱根目录默认值有三个入口，必须同时闭合：

| 入口 | 位置 | 约束 |
|---|---|---|
| init 生成配置 | `cli/src/commands/init.ts`（verify / smoke 配置持久化处） | 不写入绝对 `sandbox_root` |
| sync 补默认值 | `cli/src/lib/verify-config.ts` `backfillSandboxDefaults` | 不补入 `sandbox_root`（`sandbox_mode` / `sandbox_deny_workspace_write` 照常补） |
| 读取 | `cli/src/lib/sandbox.ts` `normalizeSandboxConfig` | 未配置时按平台解析：darwin 为 `/private/tmp`，其余为 `os.tmpdir()`；历史生成的默认值 `/private/tmp` 在非 darwin 视为「未显式配置」同样按平台解析；其它用户显式配置值原样尊重 |

沙箱收尾清理使用 52.3 的删除机制；清理最终失败降级为告警，不覆盖已得出的测试结果。

### 52.7 Windows CI 证据

1. CI 设 `windows-latest` **阻断** job，只运行标注为 Windows 回归集的测试文件（全量套件含大量依赖 POSIX 路径 / shell 的既有用例，不纳入）。
2. 保留真实 Windows Node、真实 Git Bash、真实文件系统；不以 mock `fsync` / mock 文件系统作为 Windows 兼容证据。
3. 依赖 Python 探测的钩子用例由测试**自身构造并先断言**三种 PATH 条件：(a) `python3` / `python` / `py` 均不可发现；(b) PATH 最前放一个可被发现但执行即非零退出的 `python3` 桩（复现商店占位别名）；(c) 正常 Python 可用。故障注入只作用于 Python 探测的 PATH，不替换被测钩子、node 或文件系统。不依赖 runner 镜像恰好缺少某个命令。

### 52.8 不在本约束范围

- 硬链接锁（`baseline-seed-txn.ts`）在 FAT / exFAT / 部分网络盘不可用：需要新的锁机制，另案。
- Windows 上沙箱 OS 级写保护：无受支持机制，按既有能力分层降级（`auto` 降级执行、`always` 明确失败），不变。
- MAX_PATH：staging 为扁平路径、Node fs 支持长路径，不设约束。

## 五十三、环境登记表与部署账本

> 来源变更：environment-registry（决策 C01～C08）。格式权威：`spec/environments.md`；功能规格：§2.93；场景：S41、S21、S19、S11。

### 53.1 目标与边界

把「环境」从回显的字符串标签变成可定义、可校验、可查询的实体，并给出跨提案、按环境的「当前部署版本 / 最近 smoke 是否已验证」本机事实，作为 RunLogos 环境面板的唯一数据源以及后续提案 B（部署执行、版本通道、回滚）与 C（晋级、审批）的基础。本提案不执行部署、不做团队共享状态（决策 C02）。

### 53.2 组件

| 组件 | 职责 | 读 / 写 |
|---|---|---|
| `cli/src/lib/environments.ts`（新增） | 登记表加载与校验、`--env` 解析、`DEPLOY_DONE` 内容编解码与三类分类、账本追加与流式读取、环境视图投影、`verified` 判定 | 读 `logos/environments.yaml`、`logos/logos-project.yaml`；写 `logos/.openlogos-runtime/deployments.jsonl` |
| `cli/src/commands/env.ts`（新增） | `env list / show / check [--probe]`，只读 | 只读；`--probe` 发 HTTP GET |
| `cli/src/commands/deploy-done.ts` | `--env` 解析、`--ref` 解析、写 JSON `DEPLOY_DONE`、追加 deploy 记录 | 写 marker、tasks、账本 |
| `cli/src/lib/lifecycle-gate.ts` | smoke 前置：在既有 fail-closed 判定之后，按 `DEPLOY_DONE` 三类分类与环境一致性拒绝 | 只读 |
| `cli/src/commands/smoke.ts` | 环境解析、注入 `OPENLOGOS_SMOKE_ENV`、按结果行 `target_environment` 判定环境证据、追加 smoke 记录 | 写 smoke marker、账本 |
| `cli/src/lib/sandbox.ts` | 运行 `smoke.command` 时把调用方提供的附加环境变量传入子进程（含沙箱内执行） | — |
| `cli/src/commands/status.ts` | 有登记表时投影 `environments` / `environment_ledger` / `environment_registry_error`，不联网 | 只读 |
| `cli/src/lib/guard-scope-config.ts` 与 guard hook 运行时 | 内置默认豁免追加 `logos/environments.yaml`（决策 C07） | — |

### 53.3 数据与事实来源

```mermaid
flowchart LR
    REG["logos/environments.yaml（进仓库，可编辑）"] --> RES["环境解析"]
    RES --> DD["deploy-done --env --ref"]
    DD --> MK["DEPLOY_DONE（提案内，单行 JSON）"]
    DD --> LED["deployments.jsonl（本机，只追加）"]
    MK --> SM["smoke --env"]
    RES --> SM
    SM --> RUN["smoke.command（注入 OPENLOGOS_SMOKE_ENV）"]
    RUN --> RS["smoke 结果行（target_environment）"]
    RS --> SM
    SM --> LED
    LED --> VIEW["环境视图（env list/show、status）"]
    REG --> VIEW
```

- **定义与状态分离**：环境定义进仓库，状态只在本机运行态目录；后续团队版只替换状态层。
- **版本事实只来自显式声明**：`deploy-done --ref` 解析的 commit 是唯一部署版本来源；调用时 HEAD 只作 `observed_head` 观察；smoke 记录继承所依据部署记录的 `ref`，不再读 HEAD。
- **环境事实需要两端证据**：参数与 marker 一致（`deploy_env_confirmed`）只证明「标的环境一致」，runner 在结果行声明 `target_environment` 才证明「实际验证了该环境」，本次实际运行 smoke 命令（`fresh_results`）才证明结果属于这次部署而不是上一代残留；`verified` 同时要求三者、结果通过与版本已知。
- **活跃提案是 smoke 的可选上下文**：既有 smoke 允许无活跃提案运行；此时不读 marker、不写账本、不产生已验证事实。
- **账本只由 CLI 写**：位于 `logos/.openlogos-runtime/`，对 AI 编辑工具恒阻断；不进 git。

### 53.4 读取算法

- 顺序流式逐行扫描完整账本，按环境维护三个槽位：最近 deploy、最近 smoke、最近 20 条历史（环形缓冲）；时间复杂度 O(行数)，内存 O(环境数 × 20)。
- 不设全局行数窗口：低频环境的记录即使被其他环境的大量记录隔开也不会丢失。
- 每行按 kind 校验必需字段、类型、枚举与 `verified` 一致性；不合格行整行跳过并计数，不更新最近槽位与历史，之前的有效记录仍是最近状态；未知额外字段保留兼容；账本缺失视为空。`env list`、`env show`、`status` 共用同一实现，结论逐字段一致。
- 需要性能优化时再引入可从账本完整重建的投影，投影不是事实来源。

### 53.5 门禁与兼容不变量

1. 无 `logos/environments.yaml` 时，`deploy-done`、`smoke`、`status` 的输出与退出码不变；唯一例外是非空损坏的 `DEPLOY_DONE` 拒绝 smoke（`SMOKE_ENV_MISMATCH` 只在登记表存在时产生）。
2. 登记表存在但非法时 fail-closed，不回落为「未启用」。
3. 所有拒绝路径在任何写入之前完成判定：不勾选 `[deploy]`、不写 marker、不写账本、不运行 `smoke.command`。
4. `DEPLOY_DONE` 的存在性语义不变，flow `done_when: marker:DEPLOY_DONE` 与 RunLogos completion-judge 不改；`DEPLOY_DONE` 的唯一 writer 仍是 `deploy-done`（§2.11.1）。
5. `SMOKE_PASS` / `SMOKE_FAIL` 仍为空文件，环境信息只进账本。
6. `status` 与 `env list / show` 不发起网络请求；只有 `env check --probe` 联网。
7. 密钥只登记变量名；`env check` 只报告变量名与是否存在，任何输出不含密钥值。

### 53.6 与后续提案的接口

- B：`openlogos deploy` 执行成功后经 `deploy-done --env --ref` 写入同一账本；回滚即重新部署某环境最近一条 `verified` 的 ref。
- C：晋级判断读取「同一 ref 在上一环境存在 `verified=true` 的 smoke 记录」；登记表的未知字段宽容策略允许 C 新增 `promote_from`、`require_approval` 而无需迁移。
- RunLogos：只消费 `env list / show / check` 与 `status` 的 JSON，不解析 YAML 或 JSONL。

### 53.7 追溯

- 规范：`spec/environments.md`、`spec/cli-json-output.md`、`spec/test-results.md`、`spec/pretooluse-guard.md`、`spec/logos-project.md`。
- 功能规格：§2.93、§2.11。
- 场景：`core-S41-environment-registry.md`、`core-S21-deploy-done-marker.md`、`core-S19-smoke-gate.md`、`core-S11-status-progress.md`。

## 五十四、环境部署执行器

> 来源变更：environment-deploy（决策 C01～C13、C15，D13）。格式权威：`spec/environments.md` §11；功能规格：§2.94；场景：S42、S41、S21、S19。

### 54.1 目标与边界

让 OpenLogos 真正执行部署，并让「发的是哪个版本、结果如何」成为 CLI 自己记录的事实，而不是 AI 自报。三种执行方式（script / ci / agent）、两条通道（提案 / 版本）、回滚都落在「五十三」的登记表与账本之上，不另建事实来源。晋级顺序与审批门禁归提案 C；`next --auto` 仍只放 deliver 门，由 deployment-executor 调用 `openlogos deploy`，flow 与宿主不改。

### 54.2 组件

| 组件 | 职责 | 读 / 写 |
|---|---|---|
| `cli/src/commands/deploy.ts`（新增） | 参数解析与互斥、前置检查、通道判定与 ref 解析、dry-run、环境占用、调用执行函数、写账本与部署报告、提案通道调用 deploy-done 写入函数、`--complete` / `--abandon` / `--reconcile` | 读登记表、账本、提案；写账本、运行态目录、部署报告、提案标记 |
| `cli/src/lib/deploy-runner.ts`（新增） | 共用执行函数：进程组启动、超时杀整个进程树、流式输出到终端与日志、尾部截断（80 行 / 8 KiB）、环境变量注入、已声明密钥值遮盖 | 写 `deploy-logs/<deploy_id>.log` |
| `cli/src/lib/deploy-ci.ts`（新增） | github-actions 预设（`gh auth status`、工作流存在性、`gh api` dispatch 带 `return_run_details=true`、`gh run view` 轮询、`gh run download` 读回报）与 provider: script 适配（触发 / 状态脚本 JSON 协议） | 只调用 `gh` 与仓库内脚本 |
| `cli/src/lib/environments.ts` | `deploy` 字段校验（拒绝命令字符串字段）、deploy 记录扩展字段校验、同一 `deploy_id` 取最后一条、`current_ref` 只认成功且已确认、`previous_ref` 流式维护、环境占用状态读取 | 读登记表、账本、运行态目录 |
| `cli/src/lib/deployment-ledger.ts` | 复用：锁、末行换行检查、临时文件原子追加、按整行撤销 | 写账本 |
| `cli/src/commands/deploy-done.ts` | 导出既有前置检查与写入函数（快照、勾选、清理旧 smoke 标记、追加账本、写 `DEPLOY_DONE`、失败恢复），行为不变 | 写提案标记与账本 |
| `cli/src/commands/smoke.ts` | 部署身份核对：有登记表且传 `--env` 时比对 marker 与账本最新 deploy 记录（`SMOKE_DEPLOY_SUPERSEDED`）；无活跃提案时以账本记录为身份并写 `slug` 为 null 的 smoke 记录 | 读账本；写账本 |
| `cli/src/commands/env.ts`、`cli/src/commands/status.ts` | 视图新增 `previous_ref`、`deploy_mode`、`deploy_in_progress` 与 `last_deploy` 扩展字段；`env check` 报告 `deploy` 字段问题 | 只读 |
| `skills/deployment-designer`、`skills/deployment-executor` 与插件分发链 | designer 产出脚本与 `deploy` 条目并自验证；executor 调用 `openlogos deploy`；构建脚本重新生成插件副本，asset-manifest 登记两个 skill | — |

### 54.3 执行流程

```mermaid
flowchart TD
    A["deploy --env --ref"] --> B["前置：登记表 / 解析 / deploy 配置 / git / 占用 / 密钥 / 脚本或 CI"]
    B -->|失败| X["错误 envelope，零执行零写入"]
    B --> C{"通道"}
    C -->|提案| P["可执行性检查（不要求部署报告）"]
    C -->|版本| V["--ref 或 --rollback（previous_ref）"]
    P --> R["占用环境：本地锁；ci 触发前写未决记录"]
    V --> R
    R --> M{"执行方式"}
    M -->|script| S["隔离工作树 + deploy-runner"]
    M -->|ci| CI["deploy-ci：dispatch 取 run_id → 轮询 → 读 openlogos-deploy-result"]
    M -->|agent| AG["登记未决记录，返回 awaiting-agent"]
    S --> E["确定 result 与已确认 ref"]
    CI --> E
    E --> L["追加账本（版本通道）/ 写部署报告后调用 deploy-done 写入函数（提案通道）"]
    L --> Z["释放占用、移除工作树、输出结论"]
```

### 54.4 关键不变量

- **事实来源唯一**：部署结果只进 `deployments.jsonl`；提案通道成功时由 deploy-done 写入函数同时写 `DEPLOY_DONE`，二者使用同一 `deploy_id`，账本只写一条。
- **版本真实性**：`ref` 只写有证据的实际部署版本（script 在请求 commit 中执行；ci 只认运行回报的 `deployed_ref`）；无证据时为 null，`current_ref` 随之为 null，不进入回滚与 smoke 证据。
- **先查后执行**：所有前置与可执行性检查完成后才执行；执行之后不再有能阻止记录的前置检查。提案通道的部署报告在执行之后由 CLI 生成，不作为执行前置。
- **占用不靠本地进程判断远程**：ci 方式触发前写未决记录，只有观察到终态、`--reconcile` 查到终态或 `--abandon` 才解除。
- **只执行受保护内容**（D13）：脚本与工作流来自被 git 跟踪的仓库文件，参数数组直接执行、不经 shell；登记表不承载命令。
- **部署执行未启用时零回归**（`spec/environments.md` §1）：没有登记表，或登记表中没有任何 `deploy` 且账本中没有 `openlogos deploy` 写出的记录时，既有命令的输出、写入与行为逐字不变——smoke 不做部署身份核对、无活跃提案时不写账本，环境视图不出现部署执行字段。
- **未决记录操作先分流**：`--complete` / `--abandon` / `--reconcile` 在部署前置之前分流，不受「环境未被占用」检查拦截，通道、版本与运行身份取自未决记录，不触发新部署。

### 54.5 与后续提案的接口

提案 C 在本节之上增加 `promote_from` 与 `require_approval`：晋级判断读取账本中上游环境的 `verified=true` smoke 记录与 `current_ref`；审批门在 `deploy` 前置检查中插入，`--auto` 下的生产停点由 C 定义。是否由 `next --auto` 直接产出 `openlogos deploy` 命令也留给 C。

### 54.6 追溯

- 规范：`spec/environments.md` §11；`spec/cli-json-output.md`「`openlogos deploy --format json`」。
- 需求：「S42: 按环境执行部署与回滚」；功能规格：§2.94；决策：D13。
- 场景：`core-S42-environment-deploy.md`；测试：`core-S42-test-cases.md`。

## 五十五、环境晋级与审批门

> 来源变更：environment-promotion-approval（决策 C01～C11，D14）。格式权威：`spec/environments.md` §12；功能规格：§2.95；场景：S43、S42、S41、S21、S09。

### 55.1 目标与边界

让登记表中预留的 `promote_from` 与 `require_approval` 真正生效：前者要求部署的版本已在上游环境以 smoke 验证过，后者要求有人对「这个环境 + 这个 commit」批准过。两道门都落在「五十三」的登记表与账本、「五十四」的部署前置链与环境锁之上，不新建审批服务、凭据文件或第二本账本；「人批过」的证明完全复用 guard 的宿主原生审批（C14）。不做多人会签、审批人白名单、审批撤销与过期、多级晋级传递校验、`next --auto` 直接产出部署命令，以及对 AI 直接运行部署脚本的拦截（威胁模型同 `spec/pretooluse-guard.md`「已知覆盖限制」）。

### 55.2 组件

| 组件 | 职责 | 读 / 写 |
|---|---|---|
| `cli/src/commands/approve.ts`（新增） | 解析 `--env` / `--ref` / `--note`，只接受配置了 `require_approval: true` 的环境；在账本锁内重扫账本查重，已有未使用审批时幂等返回，否则追加 `kind=approval` 记录 | 读登记表、账本；写账本 |
| `cli/src/lib/environments.ts` | 两个字段的校验（只在配置了 `deploy` 的环境上合法、`promote_from` 只接受已登记 id、不得指向自身、不得成环）；`approval` 记录校验；在同一次流式扫描中推导每个环境的未使用审批、上游已验证 commit 集合与 `promotion.candidate_ref`；EnvView 新字段（只在配置了任一门的环境上输出） | 只读 |
| `cli/src/commands/deploy.ts` | 前置链插入晋级与审批两项检查（版本解析之后、密钥检查之前）；`--force-promote` 参数与互斥；取得环境锁后重读账本复核；deploy 记录与 agent 未决记录携带 `approval_id`、`promoted_from`、`promotion_override_reason` | 读账本；写账本、运行态目录 |
| `cli/src/commands/deploy-done.ts` | `--env` 指向配置了任一门的环境时以 `DEPLOY_DONE_GATED_ENV` 零写入拒绝 | 只读（拒绝路径） |
| `cli/src/commands/env.ts`、`cli/src/commands/status.ts` | 视图新增 `promote_from`、`require_approval`、`open_approvals`、`promotion`；`env check` 报告字段与成环问题 | 只读 |
| `plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs` | 受限命令清单新增 `openlogos approve` 与带 `--force-promote` 的 `openlogos deploy`；已配置门禁的登记表不适用豁免，其直接修改与删除走宿主原生审批 | 读登记表文本 |
| `cli/src/commands/init.ts`、`skills/deployment-executor`、`skills/deployment-designer` | 生成的 AGENTS.md / CLAUDE.md 硬红线条目新增审批与晋级；executor 遇两个错误码停止报告；designer 说明两个字段的配置 | — |

### 55.3 部署前置链中的位置与两段式判定

```mermaid
flowchart TD
    A["配置 / 占用 / 通道 / 版本解析（既有）"] --> P{"晋级检查<br/>promote_from 已配置且非 --rollback？"}
    P -->|上游无 verified=true 的该 commit| PE["DEPLOY_PROMOTION_UNVERIFIED<br/>零执行零写入"]
    P -->|通过 / 未配置 / --force-promote 留痕| Q{"审批检查<br/>require_approval: true？"}
    Q -->|无未使用审批| QE["DEPLOY_APPROVAL_REQUIRED<br/>给出 approve 命令原文"]
    Q -->|有 / 未配置| S["密钥与脚本 / CI 检查（既有）"]
    S --> DR{"--dry-run？"}
    DR -->|是| PL["plan 给出 approval_id 与晋级依据，不取锁不写文件"]
    DR -->|否| L["取得环境锁"]
    L --> R{"锁内重读账本复核<br/>晋级仍成立且审批仍未使用？"}
    R -->|否| RE["释放锁，以同样错误码零执行"]
    R -->|是| X["执行 / 触发 / 登记未决记录"]
    X --> W["deploy 记录写入 approval_id 等字段<br/>result=done 即视为使用该审批"]
```

- 锁外检查只用于提前报错；最终授权在环境锁内判定，与随后的执行、成功记录或未决占用处在同一环境互斥边界内（复用「五十四」的环境锁与「持锁后复核未决记录」做法），部署期间不持有全局账本锁。
- `approve` 的查重与追加在同一个账本锁临界区内完成（复用 `deployment-ledger.ts` 的锁内回调），并发执行只写一条。
- 审批的「已使用」不写独立记录，由账本中该环境 `ref_requested` 等于审批 commit、`result=done` 的 deploy 记录推导；使用是单向事实：曾出现过使用该审批的成功记录即永久已使用，同一 `deploy_id` 之后的 `--abandon` 或重复补记不撤销；ci 结果未知后经 `--reconcile` 补记成功时才使用审批（review delta-r1 F1）。
- agent 方式在开始阶段的锁内完成复核并把审批身份写入未决记录；`--complete --result done` 写出的记录带上该 `approval_id`，从而使用审批。

### 55.4 「人批过」的证明与策略来源保护

- 审批与晋级越过只能由人经宿主原生审批产生（D14）：两条命令进入 guard 受限命令清单，Claude Code 在 `default` / `acceptEdits` 下返回 `permissionDecision: ask`，其他模式、字段缺失、非交互与复合形态一律阻断；Cursor 与其他宿主不能保证弹出审批的入口阻断。审批写入运行态目录下的账本，该目录对 AI 编辑工具恒阻断。
- 已配置门禁的登记表是门禁策略来源：guard 按文本保守识别（出现 `promote_from` 或 `require_approval` 字段名，或出现反斜杠字符即视为已配置；登记表加载器要求门禁字段以普通键名书写，CLI 认定的门禁因此必被识别，review delta-r1 F2），不再对它适用内置默认豁免或 `guard.exempt`、不以活跃提案放行，直接修改与删除同样走宿主原生审批。guard 不解析 YAML、不区分修改是否削弱门禁；从无门到加门的那一次修改仍按既有豁免放行。
- `deploy-done --env` 对配置了门的环境拒绝，封堵「部署被拒后手工部署再落标」的绕道。

### 55.5 `--auto` 与授权语义

- `--auto` 的 standing 授权不覆盖审批、晋级越过与门禁配置修改：无人值守运行通常处于 `bypassPermissions` / `auto` / 非交互模式，相关调用被 guard 阻断，部署停在「等待审批」或「晋级未满足」，人批准后宿主重新驱动即可继续。这是继 `loop-exhausted` 之后第二条任何模式都不自动放行的硬停点，写入 `spec/change-management.md`、deployment-executor 与生成的 AGENTS.md / CLAUDE.md。
- 不新增 flow 节点、门或 marker；宿主 driver 不得代替用户批准宿主审批。

### 55.6 兼容性与不变量

- 未配置两个字段的项目（含没有登记表、有登记表但无门、已启用部署执行但无门）所有命令的输出、写入与行为逐字不变；EnvView 新字段只在配置了任一门的环境上输出。
- 账本只新增 `approval` 记录类型与 deploy 记录的三个可选字段，旧记录原样有效；0.16.4 及更早的读取方会把审批记录计为坏行并跳过。
- 一次审批只放行一次成功发布；failed / unknown 不使用审批；对其他 commit 的审批不能放行。

## 五十六、提案分支同步：同步处置清单与登记表合并

> 来源变更：branch-sync-generated-files（决策 C01；proposal-r1 F1～F4 处置）。格式权威：`spec/branch-sync.md`；功能规格：§2.100；场景：S44，相关 S13、S18、S33、S09。

### 56.1 目标与边界

多个提案在各自分支上并行推进时，合并回主分支前要先把最新的主分支同步进提案分支。历史回放显示这一步的冲突绝大部分落在工具自己写出的验收产物与登记表上。本节让 CLI 在同步时直接处置这两类文件，把规格与代码的冲突如实留给调用方。

边界：

- 只做一条分支同步另一条分支时的文件处置，不做规格重新合成、统一发号、代码冲突处理，不创建分支与合并请求，不推送、不拉取。
- 不引入 git 库，不使用自定义合并驱动（合并驱动要求每个克隆各自写 git 配置，不能随仓库分发）；全部通过调用本机 `git` 完成，调用方式沿用 `commands/deploy.ts` 既有的封装。
- 不新增锁、账本、标记或 flow 节点。

### 56.2 组件

| 组件 | 职责 | 读 / 写 |
|---|---|---|
| `cli/src/commands/branch.ts`（新增） | `branch sync` / `branch status` 的参数解析、前置检查、步骤编排、文本与 JSON 输出 | 调用下列各组件 |
| `cli/src/lib/branch-sync.ts`（新增） | 主分支确定；同步处置清单的计算与 `branch_sync` 配置校验；清单内文件的处置；剩余冲突的收集与分类；中途失败时的中止与恢复 | 读配置、登记表、git 对象；写工作区与索引 |
| `cli/src/lib/registry-merge.ts`（新增） | 登记表的三方条目合并：纯函数，输入三个版本的解析结果，输出合并结果或冲突清单；另含以本分支文档为底稿的写回 | 只读输入；写回由调用方触发 |
| `cli/src/lib/verify-config.ts`、`cli/src/lib/module-phase-report.ts`（既有，不改） | 提供规范化后的测试结果路径与模块验收报告路径，供清单的内置项只读使用 | 只读 |
| `cli/src/lib/baseline-seed-txn.ts`（既有，不改） | 提供模块级事务锁（`acquireLock` / `releaseLock`）与未终结提交记录的检测（`findUnfinalizedJournal`） | 读运行目录；写锁文件 |
| `cli/src/lib/sync-resource-index.ts`（既有，不改） | 条目合并写回之后的资源索引补录（`syncResourceIndex`） | 读磁盘与登记表；写登记表 |
| `cli/src/lib/merge-baseline.ts`（既有，不改） | 提供验收与交付标记的失效清单（`AMEND_INVALIDATED_MARKERS`） | 只读 |
| `cli/src/index.ts`、`cli/src/i18n.ts` | 注册命令组、中英文案 | — |
| `spec/logos.config.schema.json` | 增加 `branch_sync` 定义。JSON 文件不能经章节合成做结构化插入（delta-r1 F1），所以它不以 delta 交付，随实现一并修改，契约以 `spec/branch-sync.md` §4.8 为准 | 写 |

verify 及其沙箱（`commands/verify.ts`、`lib/sandbox.ts`）不改。

### 56.3 同步处置清单：唯一消费者是同步

```mermaid
flowchart LR
    VC["verify-config：规范化的结果路径"] -->|只读| LIST["同步处置清单"]
    MPR["module-phase-report：模块验收报告路径"] -->|只读| LIST
    CFG["branch_sync.replace_paths（校验后）"] --> LIST
    LIST --> SYNC["branch sync：取主分支版本 / 删除"]
    VC --> ALLOW["verifyReportAllowPaths（不变）"]
    ALLOW --> SBX["verify 沙箱写入白名单（不变）"]
```

- 清单由内置项与项目追加项组成。内置项不另写路径，直接取 verify 侧已有的解析结果；这是单向的只读依赖，清单不反过来成为 verify 的输入。
- 「同步时可以整份替换」与「测试进程可以写入」是两种许可。沙箱对声明的目录放行其全部后代路径，把清单交给沙箱会让项目追加的目录变成测试进程可写，因此清单与沙箱白名单保持两份、各自独立（proposal-r1 F4）。
- 准入标准只有一条：重新验收就会整份重写。基线运行目录、基线事件账本与部署报告记录的是已经发生的事实或承载事务恢复，属于保护路径（proposal-r1 F1）。
- 保护路径校验作用于**合成后的整份清单**，不区分来源：verify 对结果路径的取值几乎不设限制，`verify.result_path` 等完全可以指向部署报告或基线运行目录里的文件；只校验追加项会留下另一个入口（delta-r1 F3）。命中时同步在发起合并前拒绝并点名来源配置项；verify 对这些配置的处理不变。
- 清单在发起合并之前按本分支的配置与登记表计算一次。
- 处置只针对被 git 跟踪的文件，逐路径比较主分支提交与本分支提交：主分支有则取其内容，主分支没有而本分支有则删除；与 git 是否对该路径报告冲突无关。

### 56.4 登记表的三方条目合并

输入三个版本：共同起点（O）、本分支（A）、主分支（B），都取自 git 对象而不是工作区，在发起合并之前读出。

```mermaid
flowchart TD
    R["读取 O / A / B 三个版本"] --> C{"三个版本都存在且可解析<br/>且 A、B 相对 O 都有改动？"}
    C -->|只有一边改动或都没改| N["not-needed：沿用 git 的结果"]
    C -->|缺失 / 不可解析 / 形态不符| S["skipped：沿用 git 的结果<br/>git 报冲突时列入剩余冲突"]
    C -->|是| M["逐字段合并"]
    M --> K["键控列表：modules / features / scenarios 按 id<br/>resource_index 按 path"]
    M --> T["计数器：next_id 取较大者"]
    M --> F["其余顶层字段：整值三方比较"]
    K --> X{"有冲突？"}
    T --> X
    F --> X
    X -->|有| CF["conflict：不写回，列入剩余冲突"]
    X -->|无| W["以 A 的文档为底稿写回<br/>自检可解析 → 索引补录 → 加入索引"]
```

- 条目合并以共同起点为基准，而不是对两边取并集：取并集无法表达删除，会把一边已经删除的条目从另一边拿回来（proposal-r1 F3）。单侧的新增、修改、删除都保留；删除与修改并发、两边改成不同内容、两边新增同键而内容不同才是冲突。
- 资源索引不走「丢弃后重新生成」：`syncResourceIndex` 是补录器，只追加磁盘上有而索引中没有的条目，不能恢复人工写的描述，也不能恢复自动扫描范围之外的登记项（proposal-r1 F2）。因此先按 `path` 做条目合并保住既有内容，再调用它补充遗漏。
- 比较按解析后的值进行，不比较文本。写回沿用既有的 YAML 文档接口，在本分支文档上做结构化修改以保留注释与排版，写盘前自检可解析（同「三十八」的写入判据）。
- 全有或全无：出现任何冲突都不写回。此时文件保持 git 合并后的内容，在 git 索引中可能已是「已合并」状态，所以结果中的剩余冲突清单是唯一判据，CLI 不提交。
- 即使 git 没有对登记表报告冲突也要做条目合并：两边各自把计数器加一时，文本合并可能悄悄得到其中一边的值。

### 56.5 与基线事务的关系

基线事务（「提交记录 + 模块锁 + 恢复门」）与同步都写登记表。同步不另设互斥，直接使用基线事务的锁与检测：

1. 发起合并之前，按模块 id 升序对本分支登记表中的每个模块（没有登记或读不出时按 `core`）`acquireLock`；任一把拿不到则释放已取得的锁，以 `baseline_commit_in_progress` 拒绝。
2. **持有全部锁之后**再对每个模块调用 `findUnfinalizedJournal`；发现未终结的提交记录，或检测本身因记录损坏而报错，都释放锁并以 `baseline_commit_in_progress` 拒绝。同步不调用恢复——恢复由 `baseline-seed` 的入口负责。
3. 仍在持锁期间重新确认取锁前做过的仓库检查：HEAD 与主分支的提交未变、没有进行中的操作、已跟踪文件干净。
4. 锁在发起合并之前取得、命令结束时释放，覆盖登记表被 git 合并改写与被条目合并写回的整个区间。

顺序必须是先取锁后检查（delta-r1 F2）：`acquireLock` 只发布或回收锁，不看提交记录；检查若在取锁之前，基线进程可以在两者之间取得锁、写下未终结的提交记录、出错并释放锁，同步随后取锁成功，却带着一次已经过期的检查发起合并，之后的恢复会按提交记录里的内容覆盖已同步的文档。`baseline-seed` 自身也是先取锁再检查。

基线运行目录下的文件按普通文件合并：两条分支各自独有的运行位于不同的 `<run-id>` 目录，天然都保留。对同一次运行的同一个被跟踪文件，CLI 在合并后比较三个提交中的内容，两边改动不同（含一边修改一边删除）时把它列为剩余冲突，即使 git 已自动合并——提交记录与恢复材料被文本合并后不再可信。

### 56.6 步骤顺序与失败恢复

```mermaid
sequenceDiagram
    participant CLI as branch sync
    participant GIT as git
    participant LK as 模块事务锁
    participant FS as 工作区

    CLI->>GIT: 前置检查（仓库、进行中的操作、已跟踪文件是否干净）
    CLI->>GIT: 解析主分支与共同起点
    alt 本分支已包含主分支
        CLI-->>CLI: up-to-date，结束（不取锁）
    end
    CLI->>FS: 读配置，计算同步处置清单
    CLI->>LK: 取得各模块锁，持锁检查未终结的提交记录
    CLI->>GIT: 持锁重新确认 HEAD、主分支提交与工作区状态
    CLI->>GIT: 读取登记表的 O / A / B 三个版本
    CLI->>FS: 未入库文件的占用检查（命中即拒绝）
    CLI->>GIT: 发起合并（不提交；满足纯快进条件时快进）
    CLI->>GIT: 清单内文件取主分支版本 / 删除
    CLI->>FS: 登记表条目合并、写回、索引补录
    CLI->>FS: 清除未归档提案的验收与交付标记
    CLI->>GIT: 查询剩余未合并路径
    alt 没有剩余冲突
        CLI->>GIT: 完成合并提交
    else 仍有冲突
        CLI-->>CLI: 保留合并现场
    end
    CLI->>LK: 释放锁
```

- 发起合并之前的任何拒绝都不产生改动：前置检查、主分支解析、清单校验、取锁与持锁检查、未入库文件的占用检查全部排在合并之前。
- **未入库文件的占用检查由 CLI 自己做，不依赖 git 的选项**（delta-r1 F5）：git 在真正的合并中会直接覆盖被忽略的本地文件，`--no-overwrite-ignore` 只在快进时生效（实测 git 2.48.1），而未入库的内容被覆盖后中止合并也找不回来。CLI 在发起合并前取「主分支有、本分支没有」的路径，逐个确认工作区里该位置没有被文件、目录或链接占用；命中即 `BRANCH_UNTRACKED_COLLISION`。合并命令仍附带 `--no-overwrite-ignore` 作为快进路径上的第二道保险。
- **合并方式**（delta-r1 F4）：纯快进只用于「本分支是主分支的祖先，且主分支提交中未归档提案目录下没有被跟踪的验收与交付标记」。只要有被跟踪的标记需要删除，就走不快进的合并，让删除进入合并提交——快进之后再删被跟踪的文件，要么工作区不干净，要么得另起一个提交使 HEAD 不再是主分支的提交。
- 发起合并之后、输出结果之前的任何一步失败，执行 `git merge --abort` 回到同步前，再以 `BRANCH_SYNC_FAILED` 报告失败的步骤与是否已恢复。纯快进路径上的失败以回到同步前的提交恢复；占用检查已保证这两条恢复路径都不涉及未入库的文件。
- 标记清除排在提交之前，使被跟踪标记的删除进入同一个合并提交；纯快进路径上只可能有未被跟踪的标记。中止合并会恢复被跟踪的标记；未被跟踪的标记一旦清除不再恢复，后果只是多验收一次。
- 结果为「仍有冲突」不是失败：不中止合并，退出码 2，由调用方解决后自行提交或放弃。

### 56.7 剩余冲突的收集与分类

剩余冲突来自三处，合并去重后按路径排序：git 索引中仍未合并的路径；登记表条目冲突；基线运行目录中两边改动不同的文件。类别只按路径前缀划分（登记表、配置、`logos/resources/` 下的规格、验收目录下不在清单内的记录、`logos/changes/` 下的提案文件、其他），不读取文件内容，也不依赖 `sourceRoots`。清单内的路径已被处置，不会出现在剩余冲突中。

### 56.8 兼容性与不变量

- 不执行 `openlogos branch` 的项目，所有既有命令的输出、写入范围与退出码不变；verify 沙箱的写入白名单在引入本节前后逐项相同。
- 同步对清单之外的文件不做任何取舍：要么是 git 的合并结果，要么是登记表条目合并的结果。
- 同步不会让过期的验收或交付结论继续有效：只要引入了主分支的提交就清除标记。
- 同步不删除、不改写任何基线运行材料与部署记录。

## 五十七、企业知识资源：类别注册、有效知识视图与引用校验

> 来源变更：enterprise-knowledge-base（决策 C01～C06；proposal-r1 F1～F5、r2 F1/F4、r3 F4 处置）；knowledge-direct-intake（决策 C01～C06；proposal-r1 F1～F5、r2 F2/F3、r3 F3 处置，见 57.6）。功能规格见 §2.102、§2.103；场景见 `core-S45-enterprise-knowledge.md`。

### 57.1 目标与边界

- 新增一类规格资源 `logos/resources/knowledge/`（企业知识条目），让场景能按 `KXX` / `KXX-Rn` 引用企业规则，并由 change-lint 校验引用、重号、禁止删除与退役 ID 冻结。
- **复用现行原子合并**：知识条目只作为新的 delta / 规范目标类别接入 `openlogos merge` 的 `mergeDirect`，与场景、`resource_index` CREATE 登记、`SPEC_MERGED` 同批一次原子提交。不复用 S38 `applyDecisionRecords` 的独立落盘事务（它没有现行命令调用点，且自行写 `SPEC_MERGED`），不新增第二套写入与恢复边界。
- 不设编号计数器：编号在编写 delta 时确定，由准入在完整有效知识集合上校验唯一性。计数器在分支并行时只取较大值，防不了重号。
- 提案通道不改 merge-executor 的职责。首版「不新增 CLI 命令」已由 knowledge-direct-intake 修订：新增 `openlogos knowledge` 命令组承担不经提案的录入与检索辅助（57.6）。

### 57.2 组件

| 组件 | 变化 |
|---|---|
| `cli/src/lib/delta-classify.ts` | `DELTA_TO_RESOURCE` 新增 `knowledge → logos/resources/knowledge` |
| `cli/src/lib/proposal-lifecycle.ts` 的 `MERGE_SUPPORTED_DELTA_DIRS`、`cli/src/lib/flow-derive.ts` 的 `MERGE_SUPPORTED_DELTA_DIRS_FOR_UI` | 新增 `knowledge`（与 `DELTA_TO_RESOURCE` 同源维护，一致性由回归测试锚定） |
| `cli/src/lib/canonical-target.ts` 的 `classifyCanonicalTargetCategory` | `logos/resources/knowledge/` 归类为 `knowledge`；`mergeDirect` 对 CREATE 的知识条目照常登记 `resource_index` |
| `cli/src/lib/knowledge-view.ts`（新增） | 有效知识视图：按 change-lint 既有阶段判定选取合成前态（磁盘 / 合并基线 / 已落盘），复用合并期同一合成器得到候选后态，解析条目结构有效性、元数据、条目 ID 与规则 ID，输出结构、重号、退役与前后态比对所需的数据 |
| `cli/src/lib/change-lint.ts` | 新增 5 个 violation（`knowledge_reference_unknown`、`knowledge_id_duplicate`、`knowledge_removal_forbidden`、`knowledge_retired_id_mutated`、`knowledge_entry_invalid`）与 1 个 warning（`knowledge_reference_deprecated`）；S37 ID 注册表新增 `KXX` / `KXX-Rn`，作用范围限 `logos/resources/knowledge/` |
| `cli/src/lib/sync-resource-index.ts` | 扫描范围新增 `logos/resources/knowledge/`，补录 initial 阶段直接写入的条目 |
| `cli/src/commands/init.ts` | 脚手架新增 `logos/resources/knowledge/` 与 `logos/resources/reference/knowledge/` |
| `cli/src/commands/knowledge.ts`（新增，knowledge-direct-intake） | `openlogos knowledge apply / index / check / list / refs` 命令组，见 57.6 |

### 57.3 有效知识视图

```text
phase     = priorStateOf 的既有阶段判定（change-lint.ts，与依赖前态的其他检查、merge 准入同判）
live      = parse(当前磁盘 logos/resources/knowledge/*.md)                     # 已生效版本
before    = 未合并 → 当前磁盘；待应用修正 → 合并基线 amendCtx.beforeOf(target)；已合并且无修正 → 不合成
candidate = 未合并 / 待应用修正 → synthesize(before, deltas/knowledge/*)       # 与 mergeDirect / merge-amend 同一合成器与目标集合
            已合并且无修正 → live（delta 已应用，不重放）
entries   = { KXX → [path…], valid, meta, rules: { KXX-Rn → [row…] } }
```

- 「待应用修正」的目标集合与 `merge-amend` 的重组 / 新增 / 恢复三类一致：撤回的 MODIFY 目标以合并基线内容作为候选后态。
- 已合并且无修正时直接读落盘文档，首次合并的整文件 ADDED 不会被当成对已存在目标的 CREATE 而判 `invalid-envelope`。

- 同一 KXX 对应多个路径、同一 KXX-Rn 对应多行 → 记为重号，解析时返回「歧义」而非某一条。
- 结构无效的条目（缺 H1 / 元数据 / 必填字段，或 `type=rule` 无规则表）`valid=false`：保留路径与 KXX 参与重号判定，解析时返回「无效」，不作为引用目标。
- 有效场景视图按同一阶段规则计算，只从「适用业务约束」章节表格首列提取引用。
- Skill 设计时加载与 change-lint 引用解析共用这一视图；merge 写入前执行的 change-lint 准入因此能接受同批新增条目被新场景引用。

### 57.4 校验与前后态比对

0. **结构**：本提案新增或修改的条目在 candidate 中结构无效 → `knowledge_entry_invalid`（点名缺失项）。判据为功能规格 §2.102.3 的穷尽清单，含 `tags`、`source` 的 `path`（仓库相对、规范化并解析 symlink 后落在 `logos/resources/reference/knowledge/` 内且文件存在，归属判定复用 `canonical-target.ts` 的 `existingPathContained` / `contained`）与 `version`，以及规则表逐行 ID 与状态格式；`knowledge-view.ts` 对设计加载与准入输出同一份有效性结论。
1. **删除拦截**（未合并 / 待应用修正阶段）：扫描 `deltas/knowledge/` 中针对 live 已有目标的 `REMOVED` / `REMOVED-ITEMS`；并比较 live 与 candidate，live 中的 KXX 在 candidate 中路径改变或消失、live 中的 KXX-Rn 在 candidate 中消失（含 `MODIFIED` 漏抄规则行的隐式删除）→ `knowledge_removal_forbidden`。本提案 ADDED、尚未生效的目标不受限。
2. **退役冻结**（未合并 / 待应用修正阶段）：对 live 中 `status=deprecated` 的条目，比较 live 与 candidate 中该条目的 H1、「元数据」、「规则」表全部行与「说明」节正文；对 live 中「状态」为 `deprecated` 的规则行，比较「规则」「状态」「例外」三列。任一不逐字相等 → `knowledge_retired_id_mutated`。比较对象是 live（当前已生效），不退回合并基线，故撤回首次合并已生效的退役同样被拦。不新增历史登记表。
3. **重号**：本提案触及知识时，对 candidate 全集检查；本提案场景引用到的 ID 若在 candidate 中重号，同样报出 → `knowledge_id_duplicate`（`path` 为本提案涉及的来源，`message` 列出两个来源路径）。
4. **引用解析**：本提案触及的场景目标中的每个引用，在 candidate 中解析：不存在或目标结构无效 → `knowledge_reference_unknown`；歧义 → 只报 `knowledge_id_duplicate`；已退役 → `knowledge_reference_deprecated`。本提案退役的条目 / 规则若仍被有效场景视图引用，同样告警。

### 57.5 兼容性与不变量

- L10 启用条件：有 `deltas/knowledge/`，或场景 delta 含「适用业务约束」章节，或待应用修正的目标集合（含恢复集合）含 `logos/resources/knowledge/` 下的目标。三者都不满足时 `knowledge-view.ts` 不被调用，change-lint 与 merge 的输出与升级前逐字节一致。撤回最后一个知识 delta 并删除空目录后，恢复集合中的知识目标仍触发 L10，诊断 `path` 用实际恢复的规范目标路径。
- `DELTA_TO_RESOURCE`、两处合并白名单与 `classifyCanonicalTargetCategory` 必须同时含 `knowledge`；缺任一处由回归测试失败暴露。
- 原始资料目录 `logos/resources/reference/knowledge/` 沿用 `reference/` 的 guard 默认豁免，不进 delta 类别（`deltas/reference/` 仍为显式忽略）。
- 计数器与 `logos-project.yaml` 结构不变；S45 的 `scenarios[]` 登记与 `scenario_counter.next_id=46` 随规格合并提交写入。
- 有效知识视图只读入规范命名的条目文件；`TAGS.md`、`INDEX.md`、`.tags-enabled` 不进入视图、不登记 `resource_index`（knowledge-direct-intake）。

### 57.6 直接录入与强拦截（knowledge-direct-intake）

**目标**：只录入资料时不立案；拦截发生在写入之前、各宿主一致；条目增多后可按标签筛选、按规则反查。功能规格 §2.103。

**为什么不用「知识目录豁免 + 文件工具直写 + 事后回滚」**：Claude 托管的 PostToolUse 匹配器只覆盖 shell 类工具，不含 Write / Edit；guard-check 的文件工具分支命中豁免即放行、不建本次快照；事后引擎的 `restore` 依赖受保护路径的快照与报告；Cursor 等宿主只能事后报告。文件工具直写因此拿不到回滚证据（review r1 F2）。改为把录入集中到一个 CLI 命令，在落盘前校验整批。

**组件**：

| 组件 | 变化 |
|---|---|
| `cli/src/commands/knowledge.ts`（新增） | 子命令 `apply`（含 `--init-tags`、`--recover`）、`index`、`check`、`list`、`show`、`refs` 的参数解析、文本 / JSON 输出与退出码；在 `cli/src/index.ts` 注册 |
| `cli/src/lib/knowledge-view.ts` | 新增：标签表解析与规范化（`parseTagTable`）、三态判定（`resolveTagState`，读 `TAGS.md`、`.tags-enabled` 与 git HEAD）、含标签判据的条目有效性（`entryValidity`，apply / check / list / index / L10 共用）、候选批次的前后态构建与判据（`planKnowledgeApply`）、索引生成（`renderKnowledgeIndex`，确定性）、有效元数据列表（`listKnowledge`）、合成后全文（`showKnowledgeEntry`，复用 change-lint 的 `candidateMarkdownAfter`）、反查（`findKnowledgeRefs`）、全库诊断（`checkKnowledge`，含 HEAD 辅助比较）；`readKnowledgeDir` 只读规范命名的条目 |
| `cli/src/lib/baseline-apply.ts` | 批次提交与恢复原语（`applyBaselineClosureBatch` / `recoverBaselineClosureApply`：恢复先行、私有 staging 与 backup、`prepared → committing → committed` 事务日志、提交前旧哈希核对、失败整批回滚并区分回滚成功 / 失败）改为接受事务存储目录参数；baseline-on-touch 仍传提案目录，知识录入传 `logos/.openlogos-runtime/knowledge-apply/`（review delta-r1 F1，不另造第二套回滚协议） |
| `cli/src/lib/baseline-seed-txn.ts` | 提交锁原语（`acquireLock` / `releaseLock`：link 原子发布持有者身份、存活持有者不抢占、死进程经 marker 仲裁回收）与读锁区间（`withBaselineReadLock` 模式、`acquireReadLockWithRetry` 有界退避）改为接受锁路径参数；baseline-seed 仍用 `<module>.commit.lock`，知识录入用 `logos/.openlogos-runtime/knowledge-apply.lock`（review delta-r2 F1） |
| `cli/src/lib/knowledge-apply.ts`（新增） | 只做知识录入的输入适配：在排他锁内依次执行恢复、读取前态、校验与提交；把校验通过的写入集合（原文、条目、`TAGS.md`、`.tags-enabled`、`INDEX.md`）交给上述原语；提供「是否存在未完成事务」的只读查询，供 check / list / show / refs / L10 / status 拒绝在半写入状态上工作 |
| `cli/src/lib/change-lint.ts` | L10 改用 `entryValidity` 与 `resolveTagState`；新增 violation `knowledge_tag_unknown`、`knowledge_tags_missing`；`deltas/knowledge/` 下的 `TAGS.md` / `INDEX.md` / `.tags-enabled` 报 `knowledge_entry_invalid` |
| `cli/src/lib/sync-resource-index.ts` | 扫描 `knowledge/` 时只收录规范命名的条目文件 |
| `cli/src/commands/status.ts`、`cli/src/commands/next.ts` | 文本输出追加知识检查提示行（不含 HEAD 辅助比较）；JSON 不变 |
| `cli/src/commands/change.ts` | 提案骨架的 `deltaDirs` 新增 `deltas/knowledge` |
| guard（`plugin/bin/guard-check`、`guard-post-check.cjs`、Cursor runtime） | **不改引擎规则**：`openlogos knowledge apply / index` 以独立 openlogos 调用写入，适用既有「独立 git / openlogos 调用豁免」；知识目录保持受保护。只在文件工具写知识目录被拦截时，阻断提示增加「录入企业知识请使用 `openlogos knowledge apply`」 |

**apply 的数据流**：

```text
lock      = 取得 knowledge-apply.lock（存活持有者 → 等待至多 30 秒，仍忙 → knowledge_apply_busy 退出）；持有到本次结束
recover   = 回滚上一次未完成的事务（持有者已死才可能遗留）
input     = 读候选目录（条目 *.md、TAGS.md、sources/*），校验输入形态与活跃提案冲突
before    = readKnowledgeDir(磁盘) + TAGS.md + .tags-enabled        # 已接受内容（当前生效版本）
state     = resolveTagState(before, git HEAD)
after     = before ⊕ input（条目按文件名新增 / 整文件替换；TAGS.md 整表替换或按三态生成初始表）
issues    = 判据 1～9（§2.103.4），全部对 before / after 计算，不读 HEAD
issues 非空 → 输出 issues，退出码 1，零写入
否则      → 复用批次提交原语写入：sources → 条目 → TAGS.md → .tags-enabled → INDEX.md（恢复先行；中断后由下一次 apply / index / --recover 整批回滚）
```

- 退役冻结与禁止删除比较 `before` 与 `after`（review r1 F4）；`INDEX.md` 由 `after` 生成，与条目同批写入，过期只在 check 中提示（review r1 F1）。
- `knowledge list` / `show` 与 L10 复用 57.3 的有效知识视图（含活跃提案知识 delta，review r1 F5）；`show` 输出合成后全文，Skill 不直接读 delta 文件（review delta-r1 F3）；`knowledge check` 只看磁盘，另以 HEAD 为辅助基准。
- 判据 6 同时在 apply 后的磁盘条目与「apply 后磁盘 + 活跃提案知识 delta」上检查重号，后者报 `knowledge_apply_conflict`（review delta-r1 F2）。
- `missing` 状态的恢复：`--init-tags` 由磁盘条目与活跃提案知识视图中的条目生成词表，或候选 `TAGS.md` 必须覆盖两者中全部结构有效条目的标签；判据 9 按配对视图检查磁盘场景与提案场景的引用，通过才回到 `enabled`（review delta-r1 F5、delta-r2 F5）。
- 并发：apply / index / `--recover` 共用一把项目级排他锁，恢复只在持有者进程已退出后发生（review delta-r2 F1）。读取方（check / list / show / refs / L10 / merge 准入 / status / next 的知识提示）在同一把锁的读锁区间内完成全部知识读取，复用 baseline-seed 的 `withBaselineReadLock` 区间模式与有界退避重试；区间内遇未完成事务或取不到锁即以 `knowledge_apply_incomplete` 拒绝、不恢复，从而不会读到跨越提交的混合视图（review delta-r3 F1）。merge 写入知识目标时同样持锁。
- 标签表三态由 `TAGS.md`、非派生的启用标记与 HEAD 三个信号确定，不读派生的 `INDEX.md`；`index` 在 `missing` 状态下拒绝，派生索引的刷新不能改变状态（review r3 F3）。

**不变量**：

- 没有知识条目、从未启用标签表的项目：change-lint、merge、status、next、sync 输出与 0.16.17 一致（提案骨架多一个空的 `deltas/knowledge/` 除外）。
- apply 不通过时项目文件逐字节不变；写入中途失败时整批回滚为执行前字节，回滚失败时如实报告并保留事务日志；进程中断后，任何读取方在回滚完成前都不把半写入状态当作已接受内容。
- apply / index 只写 `logos/resources/knowledge/`、`logos/resources/reference/knowledge/` 与事务存储目录 `logos/.openlogos-runtime/knowledge-apply/`，不写 `SPEC_MERGED`、guard 文件、`logos-project.yaml` 或 `resource_index`。

## 五十八、验收历史留存与查询

> 来源变更：verification-history（决策 C01～C04；proposal-r1 F1～F5、proposal-r2 F1/F2/F4、proposal-r3 F2 处置）。功能规格见 §2.104；场景见 `core-S13-verify-results.md`「验收历史留存与查询时序（verification-history）」、`core-S19-smoke-gate.md`「smoke 验收历史留存（verification-history）」；留存约定见 `spec/test-results.md`「验收历史留存（verification-history）」。

### 58.1 目标与边界

- 让每一次进入执行的 verify / smoke 都留下不会被覆盖的历史：中央轻量索引（结构化、进 git）、提案完整记录（随提案归档）、本机原文（可选）三层。
- 不改最新报告与结果文件的路径与格式，不改 PASS / FAIL 标记、切片 checkpoint、部署账本与 status / next 派生；不回填；CLI 不执行 git 操作。
- 两处既有行为一并修正：共用 `acceptance-report.md` 与共用 smoke 报告改在最终门禁之后写出；同一结果路径的并发运行由静默互相截断改为后到者拒绝。

### 58.2 组件

| 组件 | 变化 |
|---|---|
| `cli/src/lib/verification-history.ts`（新增） | run_id 生成；三层写入（中央索引 `logos/resources/verify/history/<run_id>.json`、提案运行目录 `logos/changes/<slug>/verify-runs/<run_id>/`、本机原文 `logos/.openlogos-runtime/verify-runs/<run_id>/`）；按 `verify.history.raw_in_proposal` 剥除自由文本字段；中央索引字段白名单的构造（只从结构化数据取值，不接收任意对象透传）；读取与按 run_id 跨活动 / 归档目录解析 |
| `cli/src/lib/result-path-lock.ts`（新增） | 结果路径运行锁：真实路径解析、排序后全有或全无获取、过期锁回收、释放；锁文件位于 `logos/.openlogos-runtime/result-locks/` |
| `cli/src/commands/verify.ts` | 进入执行前（首个预跑 / 两阶段命令或结果读取之前）开启运行并获取锁集合（`result_path`、`regression_result_path`、`incremental_result_path` 的有效值）；共用 `acceptance-report.md` 的写入移到 `applySmokePrecheck` 与沙箱裁决之后；最终门禁处与各早退出口经同一个收尾函数写历史；JSON 输出新增 `data.history` |
| `cli/src/commands/smoke.ts` | 进入执行前开启运行并获取有效 `result_path` 的锁；`collectSmokeData` 不再写共用报告，改在沙箱失败改判与环境证据改判之后由同一份最终数据经 `generateSmokeReport` 写出一次；最终门禁与各早退出口写历史；JSON 输出新增 `data.history` |
| `cli/src/commands/history.ts`（新增） | `openlogos history list` / `openlogos history show <run_id>`，文本与 `--format json` |
| `cli/src/index.ts` | 注册 `history` 命令与帮助 |
| `cli/src/lib/plan-package.ts` 等指纹 / 派生计算 | 确认 `verify-runs/` 不进入计划、任务与规格指纹及 proposal_step 派生（以回归测试锚定） |
| `spec/logos.config.schema.json` | `verify` 节新增 `history.raw_in_proposal`（JSON 根规范不经 delta 合并，由代码切片写入提案目录 `code-targets/` 下的目标字节） |

### 58.3 运行生命周期

```text
用法 / 配置 / 前置检查 ──拒绝──▶ 退出（不记录）
        │通过
        ▼
开启运行：生成 run_id → 解析锁集合（真实路径、排序）→ 全有或全无获取
        │冲突 → RESULT_PATH_BUSY（退出 2，不截断，不记录）
        ▼
执行 / 采集（预跑、两阶段、smoke 命令；或只读既有结果 → result_source=reused）
        │早退（NO_TEST_RESULTS / NO_TEST_CASES / NO_SMOKE_RESULTS / NO_SMOKE_CASES）──▶ 收尾：outcome=aborted → 写历史 → 既有错误信封附 error.details.history → 释放锁
        ▼
最终门禁（verify：覆盖与账本 → smoke 覆盖预检 → 沙箱；smoke：用例 → 沙箱改判 → 环境证据改判）
        ▼
由最终数据渲染报告字节（一次，保留在内存）→ 写共用报告 → 写标记（既有规则）→ 收尾：outcome=completed，以同一份内存字节写报告快照与历史（三层）→ data.history → 释放锁
```

- 收尾函数是唯一的历史写入点，正常与早退出口都调用它；报告快照使用渲染时保留在内存中的同一份字节，不从共用报告路径回读（共用报告路径不在运行锁集合内，可能已被另一次运行覆盖）。
- 历史写入失败只在 history 元数据中置 `write_status: "failed"` 与 `write_error`，不改变门禁、退出码与标记。
- 早退出口沿用既有错误信封与退出码，history 元数据经 `makeErrorEnvelope` 的扩展字段放在 `error.details.history`。

### 58.4 读取路径

- `history list` 只读中央索引目录，逐文件解析，损坏文件跳过并给出 `verification_history_corrupt`。
- `history show <run_id>` 读中央索引后，按 `proposal.slug` 与 run_id 依次查 `logos/changes/<slug>/verify-runs/<run_id>/`、`logos/changes/archive/*-<slug>/verify-runs/<run_id>/`，再查本机原文目录；以 run_id 目录名精确匹配，缺失时返回中央字段并标明不可用。

### 58.5 兼容性与不变量

- 历史由 CLI 主进程在采集之后写入，不在沙箱白名单内，runner 无法伪造历史。
- 中央索引只含结构化白名单字段，不含 runner detail、断言错误、命令输出或报告正文。
- 一次运行恰好一条记录；run_id 全局唯一；历史文件写入后不再改写。
- 未开启运行（进入执行前被拒）的命令与修改前行为一致。

## 五十九、冒烟阶段人工验收：账本 manual 记录与待验收清单

> 来源变更：smoke-manual-acceptance（决策 C01～C03；proposal-r1 F1～F6、proposal-r2 F3/F6 处置）。功能规格见 §2.107；场景见 `core-S46-smoke-manual-acceptance.md`、`core-S19-smoke-gate.md`「S19 SMOKE 人工标记读取与人工判定接入」、`core-S41-environment-registry.md`「人工验收字段（smoke-manual-acceptance）」、`core-S05-next-guidance.md`「等待人工验收的 next 建议」、`core-S09-change-management.md`「S09 人工验收记录命令受限与开关字段保护」；权威格式见 `spec/environments.md` §15。

### 59.1 目标与边界

- 让需要人参与的用例（`[manual]` 的 UT / ST / SMOKE）在部署后的冒烟验收中，按环境开关被执行、由人记录、以部署为单位留证，并能跨提案累积。
- **复用而非新建**：
  - 人工结果写进既有本机部署账本，成为第四类记录 `kind=manual`，复用账本锁、原子追加、失败补偿与流式读取；
  - 等待状态写成 smoke 记录的 `result=pending`；
  - 「只能由人产生」沿用部署审批（五十五）的受限命令与宿主原生审批（D14）；
  - 开关字段并入「已配置门禁的登记表」保护。
- **不新增**：提案标记、flow 节点、门、恢复机制，以及证据文件的存储与校验。RunLogos 的展示与记录界面属 RunLogos #34。

### 59.2 组件

| 组件 | 变化 |
|---|---|
| `cli/src/lib/smoke-coverage.ts` | 首格读法容忍 `[manual]` / `[manual/<平台>]`；人工行计入「文件存在表格用例行」，不触发全文回退；输出自动集合与人工集合两份 |
| `cli/src/lib/manual-acceptance.ts`（新增） | 在给定 commit 上枚举测试规格中的人工用例行（`git ls-tree` + `git show`）；计算 P(E, D)：基线增量、首次全量、回归用例解析；目标版本不可读时返回 `scope_unresolved`；基线不可读时降级为全量并给出警告；关闭环境计算 `unexecuted`（相对 `previous_ref`） |
| `cli/src/lib/environments.ts` | 登记表 `manual_acceptance` 字段校验与字段名字面量检查；账本 `kind=manual` 行与 smoke `result=pending` 行的写入与逐行校验；流式扫描中按环境推导当前部署、未过期的人工通过记录（基线）、晋级候选（只认未过期的 `verified` 记录）、等待状态与剩余清单；EnvView 的 `manual_acceptance` |
| `cli/src/commands/accept.ts`（新增） | 参数与前置检查；账本锁内重读、核对 `--deploy` 与清单成员、追加 manual 行；提案通道删除 `SMOKE_PASS`，失败时撤销本次账本行 |
| `cli/src/commands/smoke.ts` | 自动用例为零时走空自动阶段；人工阶段判定；账本锁内复核后落账；`PENDING` 写 pending 行并清除旧标记（版本通道只写账本）；报告与 JSON |
| `cli/src/lib/lifecycle-gate.ts`、`cli/src/commands/archive.ts` | `DEPLOY_DONE` 的环境已开启人工验收（即使本部署没有任何人工记录），或本部署已有人工记录时，在 `SMOKE_PASS` 之外按账本核对本部署 D 自己的最近有效结论：D 最近一条 smoke 记录为 pass（开启时还须 `manual_passed=true`），且其后没有 D 的 manual 记录；其他部署的记录与标记不算，否则 `smoke_pass_expired`（评审 delta-r1 F1、delta-r2 F1） |
| `cli/src/commands/deploy.ts` | 晋级判定读取的已验证集合排除过期记录（由 `environments.ts` 推导提供，判定代码只换数据来源） |
| `cli/src/lib/flow-derive.ts`、`cli/src/commands/next.ts`、`cli/src/commands/status.ts` | 新增驻留态 `awaiting-manual-acceptance`；剩余为空时给出重跑 smoke 的建议 |
| `plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs` | 受限命令类别新增 `accept`；「已配置门禁的登记表」识别字段新增 `manual_acceptance` |
| `plugin-qoder/hooks/runtime.cjs`、`plugin-workbuddy/hooks/runtime.cjs`、`plugin-zcode/runtime/hook-runtime.js` | `decideGuard` 在 initial 生命周期与安全命令的提前放行之前，对含 `openlogos accept` 的命令一律拒绝（这些宿主不能保证可靠的原生审批；评审 delta-r1 F3） |
| `cli/src/commands/init.ts` | 生成指令硬红线新增「等待人工验收」，中英各一份 |
| `cli/src/index.ts` | 注册 `accept` 与帮助文本 |

### 59.3 数据流

```text
登记表 manual_acceptance ─┐
                          ▼
deploy（D, ref=R）──▶ 账本 deploy 行
                          │
openlogos smoke --env E ──┤ 自动阶段（既有规则 / 自动用例为零时空通过）
                          │ PASS
                          ▼
manual-acceptance.ts：git ls-tree/show @R  vs  @B（账本中未过期的 manual_passed 记录）
                          │  → P(E, D) = 增量 ∪ regression；R 不可读 → scope_unresolved
                          ▼
取账本锁 → 重读 D 的 manual 行 → 人工阶段判定（锁内复核）
   ├─ FAIL（scope / regression / cases）→ smoke 行 result=fail → SMOKE_FAIL
   ├─ PASS → smoke 行 result=pass, manual_passed=true → SMOKE_PASS
   └─ PENDING → smoke 行 result=pending, manual_pending=P−已记录 → 清除旧标记（版本通道只写账本）

openlogos accept --env E --deploy D --case … ──▶ 取账本锁 → 核对 D 为当前部署、case∈P → 追加 manual 行
                                                  └─ 活跃提案 DEPLOY_DONE.deploy_id==D → 删除 SMOKE_PASS

next / status / env show ──▶ 只读账本：最近 smoke 行 pending → manual_pending − 其后 manual 行 = 剩余清单
archive ──▶ 环境已开启人工验收（D 零条 manual 行也核对），或 D 已有 manual 行时：
             D 自己的最近 smoke 行为 pass（开启时 manual_passed=true）且其后无 D 的 manual 行，否则 smoke_pass_expired
```

### 59.4 单一写入者与顺序

- **账本**仍是唯一事实源，写入方新增 `accept`（manual 行）；smoke 新增 pending 行。所有追加都在同一把账本锁的短临界区内完成。
- **smoke**：锁外计算 P（读 git，可能较慢），锁内只重读账本中 D 的 manual 行并重新判定人工阶段，判定与追加处在同一临界区。之后沿用 §5.1 的「先账本、后标记」与快照恢复。
- **accept**：锁内核对并追加；提案通道在追加之后删除 `SMOKE_PASS`，删除失败时按整行原文撤销本次追加。
- **过期以账本行序判定**：manual 行晚于某条通过记录，即使它过期。锁内复核保证晚于 manual 行写入的通过记录已采纳该 manual 行。标记是投影，可能被并发重跑写回，archive 以账本为准再核对一次。

### 59.5 与部署审批门（五十五）的异同

| 方面 | 部署审批 | 人工验收 |
|---|---|---|
| 「人批过」的产生 | `openlogos approve`，受限命令、宿主原生审批 | `openlogos accept`，同一机制 |
| 账本记录 | `kind=approval` | `kind=manual`，以及 smoke `result=pending` |
| 绑定对象 | 环境 + commit（一次部署使用） | 环境 + `deploy_id`（重新部署即作废） |
| 停在何处 | deploy 前置检查报错（`DEPLOY_APPROVAL_REQUIRED`） | smoke 结论 `PENDING`，驻留态 `awaiting-manual-acceptance` |
| 恢复 | 审批后重新驱动 deploy | 记录后重新驱动 smoke |
| 门禁策略来源 | `promote_from` / `require_approval`，受门环境 | `manual_acceptance`，**不**构成受门环境，只纳入登记表保护 |
| 提案标记 | 不新增 | 不新增；PENDING 时清除旧的 `SMOKE_PASS` / `SMOKE_FAIL` |

### 59.6 性能与降级

- P 的计算按 commit 读取规格文件，一次 smoke 最多读两个 commit 的测试规格目录；只在存在人工用例且需要判定时执行。next / status / env show 不读 git。
- 浅克隆、ref 为 null 等目标版本不可读的情况，开启环境 fail-closed（`manual_scope_unresolved`），关闭环境只警告；基线不可读降级为全量。任何情况都不退回工作区。

## 六十、分层验收：验收集合的三层构成与两级证据

> 来源变更：layered-verification（决策 C01～C06）。功能规格见 §2.109；场景见 `core-S13-verify-results.md`「S13 分层验收：提案级三层集合」「S13 发布级全量验收」、`core-S09-change-management.md`「S09 提案脚手架的『受影响场景』段」、`core-S35-change-lint.md`「S35 受影响场景声明与主链路小节的结构检查」、`core-S32-slice-planning.md`「S32 分层开启时切片 checkpoint 的基线部分」。

### 60.1 目标与边界

- 让提案级验收只对「本提案用例 ∪ 受影响用例 ∪ 主链路用例」给出结论，让发布级验收在确定的提交上对全量给出结论，两种结论分开留证。
- **复用而非新建**：
  - 集合交给测试入口：既有的 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`；
  - 本提案用例：既有的测试变更集读取（§2.106.6）；
  - 评估不可用时的上一级范围、提案起点与改动文件集合：既有的按模块限定范围（§2.96，`verify-scope`）；
  - 发布级留证：既有的验收历史中央索引，只加 `level`、`platform` 两个字段；
  - 偶发判定：既有的失败复跑（§2.108）。
- **不新增**：flow 节点、门、提案标记、代码文件到场景的索引、全量调度。执行机、每晚触发、发布门属 Team 与 RunLogos。

### 60.2 组件

| 组件 | 职责 | 读取 | 写入 |
|---|---|---|---|
| 主链路读取 | 从测试用例文档的主链路小节得到集合 MP 与结构错误 | `logos/resources/test/**/*-test-cases.md` | 无 |
| 受影响场景声明读取 | 解析提案「受影响场景」段，给出可用性状态 | 活跃提案 `proposal.md`、已合并场景与测试文档、提案 `deltas/` | 无 |
| 三层集合计算 | 由 C、声明、delta 触及场景、MP 与扩大规则得到 P 及其来源说明 | 上两项的结果、测试变更集、`verify-scope` 的结果 | 无 |
| `verify-scope`（既有） | 提案起点、改动文件集合、范围内模块；作为第 2 级扩大的取值 | guard、git、`logos-project.yaml` | 无 |
| 切片状态派生（既有） | checkpoint 的 eligible；baseline 的基线部分取三层集合计算的结果 | 切片清单、三层集合 | 无 |
| verify（既有） | 提案级：注入 P、核对、门禁、报告；发布级：前置检查、固定提交号、全量、收尾复核 | 以上全部 | 结果文件、提案级报告或发布级报告、验收历史、（仅提案级）提案标记 |
| 验收历史（既有） | 记录每次运行的 `level`、`platform`、提交号；供发布级查询 | — | 中央索引 |
| change-lint（既有） | 写规格时检查声明结构与主链路小节 | 主链路读取、声明读取 | 无 |

### 60.3 数据流

```mermaid
flowchart LR
    P1[proposal.md 受影响场景段] --> D[声明读取]
    P2[提案 deltas/ 中的场景与测试文件] --> AS[受影响场景集合]
    D --> AS
    T[测试用例文档] --> MPR[主链路读取]
    T --> A[受影响用例 A]
    AS --> A
    CS[SPEC_MERGED 测试变更集] --> C[本提案用例 C]
    G[baseRef 到工作区的改动文件] --> X[扩大规则]
    D --> X
    VS[verify-scope 按模块范围] --> X
    C --> L[三层集合 P]
    A --> L
    MPR --> L
    X --> L
    L --> E[OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS]
    L --> SL[切片 checkpoint 基线部分]
    E --> R[测试入口]
    R --> V[verify 核对与门禁]
    L --> V
```

### 60.4 单一事实源

- **三层集合只在一处计算**。verify 的提案级验收与切片状态派生共用同一个结果；不得各自实现一份集合或扩大判定。计算结果同时给出提案集合 P、本次执行集合 E（final 时等于 P，checkpoint 时为当前 eligible）与本次要执行的命令组。
- **命令组先于环境预检确定**。三层集合与命令组都是只读计算，发生在环境预检之前；预检与执行使用同一组命令组。
- **声明的可用性只有一个判定**。verify 与 change-lint 调用同一个读取函数：lint 报告为违规或警告的状态，verify 一律按扩大处理，不会出现「lint 通过但 verify 读不懂」。
- **主链路小节只有一个读取函数**，供 verify 的门禁与 change-lint 的警告共用。
- 用例首格语法（`test-id`）不变；主链路读取只消费它给出的「本文档已定义的用例及其是否人工」。

### 60.5 两级证据

| 证据 | 写入者 | 何时写 | 读取者 |
|---|---|---|---|
| 提案级验收报告 `acceptance-report.md` | 提案级 verify | 每次提案级验收的最终门禁之后 | 人、宿主 |
| `VERIFY_PASS` / `VERIFY_FAIL` 等提案标记 | 提案级 verify | 同上 | flow 派生 |
| 发布级验收报告 `release/acceptance-report.md` | 发布级 verify | 每次发布级验收的最终门禁之后 | 人、宿主 |
| 验收历史中央索引（`level`、`platform`、`commit.head`） | 两级 verify | 每次运行结束 | `verify --release --check`、`history`、Team |

- 发布级 verify 不写任何提案级证据；提案级 verify 不写发布级报告。两者只共用结果文件与运行锁。
- 发布级结论的有效性不落盘为标记：`--check` 每次从中央索引现算（目标提交 + 平台下最近一次有结论的运行）。没有可以过期的派生状态。
- 发布级提交号在执行前固定并贯穿报告与历史；收尾时只做复核，不用收尾时的 HEAD 改写身份。

### 60.6 失败与降级

| 情形 | 行为 |
|---|---|
| 声明缺失、非法、无法评估、场景不存在（声明的共享标志不为真） | 执行前判 FAIL `layered_declaration_unusable`，不执行命令；两个档位相同（60.9） |
| 提案起点不可用（声明的共享标志不为真） | 执行前判 FAIL `layered_base_ref_unavailable`，不执行命令，不计入修复迭代（60.9） |
| 未扩大到全量且提案集合为空（分层开启，两个档位） | 执行前判 FAIL `layered_set_empty`，不执行命令（60.8） |
| 声明的共享标志为真（不论声明其余部分与提案起点是否可用） | 扩大到全量，不失败 |
| 没有活跃提案 | 扩大到全量，不失败 |
| 共享改动 | 不扩大；按覆盖声明并入场景或给出未验证警告 |
| 主链路小节结构错误、超限（分层开启） | 执行前判 FAIL，不执行命令 |
| 主链路用例偶发（分层开启） | 执行后判 FAIL |
| 测试入口未按清单收窄 | 门禁仍只采信执行集合；上报了集合外结果时告警；命令退出状态照常计入（因集合外失败而非零退出仍是 `pre_run_failed`） |
| 切片 checkpoint 中 pending 用例被提前上报 | 既有越界判定不变 |
| 发布级运行中出现没有平台原因的跳过 | FAIL `case_tier_mismatch`，不构成有效结论中的通过 |
| 发布级前置条件不满足 | 拒绝，不产生结论 |
| 发布级运行期间提交或工作区变化 | FAIL `release_commit_changed`，记录归执行前固定的提交 |

### 60.7 追溯

需求 AC-VERIFY-TIER-01～22；功能规格 §2.109、§2.104.3。简易档：需求 AC-LAYERED-LITE-01～18；功能规格 §2.118。

### 60.8 简易档（layered-lite-tier）

> 来源变更：layered-lite-tier（openlogos #15；决策 C01～C06）。功能规格见 §2.118；场景见 `core-S13-verify-results.md`「S13 分层验收简易档：提案级集合、空集合与全量回归提醒（layered-lite-tier）」、`core-S09-change-management.md`「S09 分层验收开关的档位参数（layered-lite-tier）」、`core-S11-status.md`「S11 status 的全量回归提醒（layered-lite-tier）」。

**档位只是三层集合计算的两个输入。** `verify.layered.tier` 与 `proposal_only` 由 `normalizeLayeredConfig` 读出生效值，传给既有的三层集合计算；不新增第二套集合计算，60.4 的单一事实源不变。

| 输入 | 改变什么 | 不改变什么 |
|---|---|---|
| `tier: "lite"` | 第 2 级扩大（声明不可用 → 按模块）不生效，改为警告 | 第 1 级全量（没有活跃提案、提案起点不可用、声明要求全量）；C、AS、A、MP 各自的算法；收窄通道与集合外结果的处理 |
| `proposal_only` 生效 | P 只取 C；不做主链路门禁判定 | AS、A、MP 照常算出并输出，供人了解未回归的范围 |

**空集合出口。** 「未扩大到全量且 P 为空」与主链路结构类原因共用同一个执行前出口：环境预检之后、预跑命令之前；不执行命令、不读结果文件、历史 `result_source` 为 `none`。判定基于 P，不基于 checkpoint 的执行集合 E。它对完整档同样生效。

**集合预览是同一份计算的只读出口。** `openlogos layered status` 的 `plan` 调用同一个三层集合计算与同一个切片状态派生，输出本次执行集合 E 与 pending；不执行命令、不做环境预检、不写任何文件。组件关系：

| 组件 | 调用方 | 是否写文件 |
|---|---|---|
| 三层集合计算（既有） | verify、切片状态派生、`layered status` 的 `plan`（新增调用方） | 否 |
| 切片状态派生（既有） | verify、status / next、`layered status` 的 `plan`（新增调用方） | 否 |
| 开启前自检（既有，`layered-check`） | `layered status`（按配置中的实际档位）、`layered enable`（按本次请求的目标档位） | 否 |
| 全量回归提醒计算（新增） | 提案级 verify、`layered status`、`status` | 否 |

**全量回归提醒的数据来源。** 只读取既有的验收历史中央索引（`level`、`platform`、`commit.head`、新增的 `inputs_dirty`、`proposal`、`verify_mode`、门禁结论）与本地 git 的祖先关系，不建新账本、不落盘派生状态——与 60.5「发布级结论不落盘为标记」同一原则，每次现算。

- 输入：中央索引的全部记录、当前 HEAD、当前平台；verify 调用时另加本次运行尚未落盘的结论。
- 祖先关系经只读本地的 git 调用判断，同一提交只判断一次；提交对象在本地不存在按「不在当前代码线上」处理。
- 输出只用于展示（verify JSON 与报告、`layered status`、`status`），不进入任何门禁判定；硬约束仍由部署前的发布级验收门禁承担。

**验收历史。** `layers` 摘要增加 `tier`；缺失按 `full` 读取。提案级 verify 记录增加可选顶层字段 `inputs_dirty`：业务工作区是否有改动，与发布级验收的「工作区干净」同一判定函数（未跟踪文件算、lifecycle 路径不算）。覆盖判断只用它，不用既有的 `commit.dirty`——后者不含未跟踪文件、却包含 verify 自己更新的验收产物，两级验收对同一提交会得出不一致的结论。`schema` 标识不变。

**失败与降级。**

| 情形 | 行为 |
|---|---|
| `tier`、`proposal_only` 取值非法 | 按缺省值处理并告警，不改变门禁结论 |
| 不是 git 仓库、祖先关系判断失败 | 全量回归提醒整项为 null 并给出原因；verify 的门禁结论不受影响 |
| 切片清单无效等使执行集合算不出 | `plan` 标记不可用并给出原因，不输出清单 |
| 测试入口未按清单选文件 | 与 60.6 相同：门禁正确但不省时；由「上一次验收的入口是否收窄」事后报告 |

## 60.9 声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）

> 来源变更：layered-decl-fail-and-flow-timeline（openlogos #20、#14；决策 C01～C05）。功能规格见 §2.120；场景见 `core-S13-verify-results.md`「S13 分层验收：声明不可用与提案起点不可用判失败（layered-decl-fail-and-flow-timeline）」。60.8 表中「`tier: "lite"` 改变第 2 级扩大」一行与「不改变第 1 级全量中的提案起点不可用」，以本节为准。

**扩大只剩两种来源，按模块一级删除。** 三层集合计算中，提案起点不可用与声明不可用不再进入扩大规则，改为两个执行前门禁原因；扩大只来自「没有活跃提案」与「声明要求全量」，都直接到全量。原第 2 级（按模块）及其对分层口径模块范围（§2.114.6）的依赖一并删除，三层集合计算不再需要模块范围输入来决定扩大级别。档位（60.8）因此只剩 `proposal_only` 一个作用。

**复用同一个执行前出口。** 两个新原因与主链路结构类原因、空集合共用 60.8 所述出口：环境预检之后、预跑命令之前；不执行命令、不读结果文件、历史 `result_source` 为 `none`。三层集合计算返回的执行前原因按「起点 → 声明 → 主链路结构 → 主链路超限 → 空集合」取第一个；verify 的既有判定仍让 `test_change_set_invalid` 排在其前。`layered status` 的 `plan.gate_block` 读取同一返回值，与 verify 一致。

| 组件 | 本节的改变 |
|---|---|
| 三层集合计算（`layered-verify`） | 起点与声明不可用由「扩大」改为「执行前原因」；删除按模块一级；输出起点原因 `layers.base_ref` |
| verify | 报告新增两个原因小节；免计次集合加入 `layered_base_ref_unavailable`；删除简易档的「声明不可用不扩大」警告 |
| change-lint | 两条警告的文字，级别不变（不读分层开关） |
| `next --auto` 的 plan-exit 放行 | `PLAN_APPROVED` 由空文件改为带 `approved_at` 的 JSON；已存在不改写 |

**批准时间是写入方的事，读取方不变。** `PLAN_APPROVED` 仍是「存在即已批准」的状态源，UI provenance 的严宽判定只看 `ui_prototype_rendered` 等字段，新 body 判 `legacy`。Team 从远端提交读取 `approved_at` 还原「写规格」阶段的开始时间；本仓归档时把五个流程标记随提案正文强制入库（仓库做法，不属 CLI 行为）。

追溯：需求 AC-LAYERED-STRICT-01～12、AC-PLAN-APPROVED-AT-01～03；功能规格 §2.120。

## 60.10 分层验收两档（layered-two-tier-scope）

> 来源变更：layered-two-tier-scope（openlogos #22；决策 C01～C05）。功能规格见 §2.121；场景见 `core-S13-verify-results.md`「S13 分层验收两档（layered-two-tier-scope）」。60.8 档位表与 60.9 中「档位只剩 `proposal_only` 一个作用」以本节为准。

**档位决定三层集合计算取哪几层。** `computeLayeredPlan` 仍是唯一的集合计算，按 `tier` 分两条路径，不新增第二套计算：

| 档位 | 读取的输入 | P | 输出的受影响场景 |
|---|---|---|---|
| 简易档 | `SPEC_MERGED.test_change_set`（C）、测试规格的主链路小节（MP） | C ∪ MP | 空；`declaration.status` 为 `not_evaluated` |
| 完整档 | 另读「受影响场景」段、提案起点与改动文件、`shared_paths` | C ∪ A′ ∪ MP | 按来源列出；只来自声明的场景列出但不并入 A′ |

- 简易档不调用提案起点与改动文件计算，因此 60.9 的两个执行前原因（起点、声明）只在完整档产生；简易档的执行前原因只剩主链路结构、主链路超限与空集合（`test_change_set_invalid` 仍由 verify 排在最前）。
- 完整档的 A′ 由既有的场景来源标注（`declared` / `delta` / `shared_path`）过滤得到：只保留含 `delta` 或 `shared_path` 的场景，不新增判定。

**模块范围与分层选集分开。** 按模块限定范围（§2.96）只决定 `data.scope`、命令组与 `owned` checkpoint 的范围内用例，按 §2.96.2 的既有顺序计算：`--all` 直接取全部模块；多模块且有模块声明 `paths` 时读取起点并可能回落；否则未启用。简易档的「不读起点」只约束分层选集，不改变这条路径。

**集合预览的提案名取自 guard。** `layered status` 的 `plan` 以 guard 的 `activeChange` 判断有无活跃提案，不再为此调用提案起点计算；未启用模块范围的简易档项目，预览不发出起点差异的 git 调用。

| 组件 | 本节的改变 |
|---|---|
| 三层集合计算（`layered-verify`） | 按档位取 P；简易档跳过声明、起点与受影响场景；完整档 A′ 按来源过滤 |
| 配置读取（`verify-config`）与开关（`layered`、`layered-check`） | `proposal_only` 不再生效、残留时警告；`--proposal-only` 删除；`enable --lite` 清除残留键 |
| verify 报告与 JSON | 简易档写「不评估受影响场景」；完整档单列只来自声明的场景；`declaration.status` 新增 `not_evaluated` |
| change-lint | 新警告 `affected_scenarios_without_delta`；「delta 触及」与 verify 共用逐文档比较用例行的规则，合并前用 L4 的合成结果判断（verify 未合并时的按文件名回退不用于 lint） |
| guard、生成指令、change-writer 技能 | 两档的说明；删除 `--proposal-only` 分支 |

**失败与降级。**

| 情形 | 行为 |
|---|---|
| 配置残留 `proposal_only` | 档位只由 `tier` 决定，给出警告并写明实际档位，不改变门禁结论 |
| 简易档、声明写坏或起点不可用 | 不判失败，集合不变 |
| 完整档、声明写坏或起点不可用 | 照 60.9 判失败 |

追溯：需求 AC-LAYERED-TWO-TIER-01～12；功能规格 §2.121。

## Antigravity 与 Pi 共用的项目资产和守卫运行边界

### 分工与制品

依 D06 与 D09，注册表提供稳定标识、顺序、选择与能力。适配器负责宿主目录、事件解码和协议响应。生命周期命令共用同一份资产计划。公共判定只接收规范化的项目根、工作目录、工具类别、目标及调用信息，按现有生命周期、提案与范围规则求值，不按宿主名放宽策略。

1. 在构建及 prepack 中把入口、公共运行文件和技能随包分发，纳入仓库源与打包源的资产清单生成和校验。包内清单相对路径、内容摘要与实际制品对齐。缺少文件或技能依赖时中止，安装态不得回退到开发机仓库。
2. 将目标归一到真实项目根。相同目标同字节合并，内容冲突、同名异主、越界、链接重定向及大小写碰撞在写入前拒绝。项目记录保存已托管路径和对应内容摘要，含 Hook 条目身份。归属同时校验固定目标范围和原托管内容，不能凭清单接管任意文件。
3. 按现有事务机制，同卷暂存并保存前态，提交前核对前态未被并发改写，再替换和读回。配置及生命周期与同步戳最后提交。异常按逆序恢复本次写入，遇到后续用户改动则保留并明确报告，不能覆盖或继续报成功。临时目录不得参与技能或扩展发现。
4. 安装态通过静态检查读取清单、托管文件和注册状态，分层开关自检共享此检查。宿主运行时从随项目部署的本地入口定位公共判定。子目录启动时校验项目真实根、入口归属和工作目录，无法确定时拒绝潜在写入。不得从终端当前目录猜测另一个项目。

### 运行证据与查询

```mermaid
sequenceDiagram
    participant R as 调用方
    participant H as CLI 宿主
    participant A as 项目入口
    participant G as 公共判定
    participant D as 本机诊断目录
    R->>H: 关联本次启动实例
    H->>A: 项目加载、恢复或重载
    A->>G: 读取当前项目与提案
    A->>D: 建立新会话记录，旧证据失效
    H->>A: 工具执行前回调
    A->>G: 以当次磁盘状态求值
    G-->>A: 决定与原因
    A->>D: 记录本次检查结果或故障
    A-->>H: 以宿主协议应答
    R->>D: 经 status 只读核对实例、版本与时效
```

会话记录置于 `logos/.openlogos-runtime/host-guards/`，入口是写入方，status 只读，禁止 status 启动宿主或再次触发自身。以项目根身份、宿主、启动标识和宿主会话标识分隔记录。路径使用固定长度摘要，不拼接原始输入。采用临时文件加原子替换，同会话按序更新，旧回调不得覆盖新会话或冲掉故障。禁止跟随目录或记录链接。只保存 S11 需要的身份摘要、时间、代次、资产版本、能力和结果码。

仅记录写前事件被处理的事实。宿主是否落实拒绝由独立真机实测判断。故障在本次加载期间持续有效，恢复要重新加载并获得新证据。写入异常要在宿主侧提示并拒绝潜在写入，无法写回的旧记录最多保留至有效期。读取错误降级，诊断不能成为工具授权文件。输入、互斥和内部判定均须限时，预留宿主应答时间。具体字段与失效顺序见 S11、S16 及根规范。
