---
title: test-writer
description: 在代码生成前设计单元测试与场景测试用例。
---

基于时序图、API 规格与 DB 约束，为每个业务场景设计单元测试用例与场景测试用例。适用于所有项目类型（API 服务、CLI 工具、前端应用、库），这是代码生成前的**强制前置步骤**。

## Phase 与触发条件

- **Phase**：Phase 3 — HOW（实现），Step 3a
- **触发条件**：
  - 用户请求测试用例或测试计划设计
  - 用户提到「Phase 3 Step 3」「Step 3a」「测试先行」
  - 时序图已存在且需要在编写代码前先有测试

## 前置条件

- 时序图位于 `logos/resources/prd/3-technical-plan/2-scenario-implementation/`（必需）
- API 规格位于 `logos/resources/api/`（如有）
- DB DDL 位于 `logos/resources/database/`（如有）
- 需求文档位于 `logos/resources/prd/1-product-requirements/`（用于 AC 溯源）

无论项目类型如何，**都不可跳过**。

## 它做了什么

1. 从 API 字段约束（类型、格式、长度、枚举）提取单元测试用例
2. 从 DB 约束（UNIQUE、CHECK、NOT NULL、FK）提取单元测试用例
3. 从业务规则与 EX 异常情况提取单元测试用例
4. 从时序图 Step 序列提取场景测试用例（正常路径）
5. 从 EX 异常情况提取场景测试用例（异常路径）
6. 对照 Phase 1/2 验收标准反向验证覆盖度
7. 构建验收条件到测试用例的追溯表
8. 把需要人参与的用例标为 `[manual]`，列出自动用例的机器环境要求，并提出主链路用例建议

## 测试用例 ID 约定

| 类型 | 格式 | 示例 |
|------|--------|---------|
| 单元测试 | `UT-{scenario}-{seq}` | `UT-S01-01` |
| 场景测试 | `ST-{scenario}-{seq}` | `ST-S01-01` |
| 验收标准 | `{scenario}-AC-{seq}` | `S01-AC-01` |

这些 ID 是设计文档与运行时之间的**绑定契约** —— 它们从 test-cases.md → 测试代码 → test-results.jsonl → acceptance-report.md 一路贯穿。

## 单元测试来源

### API 字段约束
- `type` → 类型错误用例
- `format`（email、uuid） → 格式校验用例
- `minLength` / `maxLength` → 边界值用例
- `required` → 必填字段缺失用例
- `enum` → 有效值 + 无效值用例

### DB 约束
- `UNIQUE` → 重复插入用例
- `NOT NULL` → 空值用例
- `CHECK` → 约束违反用例
- `FOREIGN KEY` → 不存在引用用例

### 业务规则
- 权限检查、状态机转换、限流、计算逻辑

## 场景测试来源

### 正常路径
将时序图中完整的 Step 1 → Step N 序列作为端到端调用链，验证最终状态（DB 记录、返回值）。

### 异常路径
将每个 EX 异常情况展开为一个场景测试：哪一步触发异常、之后发生什么、其他数据完整性是否得到保持。

## 覆盖验证清单

- [ ] Phase 1 的每个正常 AC → 至少 1 个 ST 用例
- [ ] Phase 1 的每个异常 AC → 至少 1 个 ST 或 UT 用例
- [ ] 每个 EX 情况 → 至少 1 个 ST 用例
- [ ] 每个 `required` API 字段 → 至少 1 个 UT 用例
- [ ] 每个 `UNIQUE`/`CHECK` DB 约束 → 至少 1 个 UT 用例

这份清单是测试设计者的自查工具。`openlogos verify` 不解析它，它也不影响 Gate 3.6。

## 验收条件追溯

```markdown
| AC ID | Acceptance Criterion | Covered By |
|-------|----------------------|------------|
| S01-AC-01 | Normal: Fresh project init — create directory structure | ST-S01-01 |
| S01-AC-02 | Exception: Already initialized — display error | ST-S01-03, UT-S01-05 |
```

这张表是写作实践，用来说明每条验收条件至少有一个测试用例覆盖。`openlogos verify` 不解析它。Gate 3.6 的判定只取决于测试表格首列的用例 ID 及其运行结果：结果账本一致、零失败、零未覆盖（见 [`verify`](/zh/cli/verify)）。

## `[manual]` 用例：需要人参与

首格 ID 之后的 `[manual]` 表示该 UT / ST / SMOKE 用例**需要人参与**（0.16.24 起）；只在某个平台上由人执行的写 `[manual/<平台>]`。`openlogos verify` 把 UT/ST 人工用例排除在覆盖率之外，`openlogos smoke` 把人工 SMOKE 排除在自动集合之外；它们在开启了人工验收的环境的冒烟阶段由人执行，并以 `openlogos accept` 记录（见[环境登记表](/zh/specs/environments)）。

**逐条用例都要过一遍的判断方法**：保留预装的机器环境，换一个待验版本，移除上一版本的结果与人工证据后，verify 命令能否自行产生适用于新版本的证据？

- **能** → 不需要人参与，不标 `[manual]`。由机器自动签发、采集或获取的证据（测试内启动的容器、自动生成的临时证书）可以用。
- **不能** → 标 `[manual]`。典型情形：人工观察真实 TTY/PTY 或界面渲染，点击系统确认框或钥匙环授权，插拔设备或外部硬件，在实机上安装签名包，在真实账号上登录，输入验证码，每个版本都要人提供新的凭据或证据。

一次性把机器准备好（安装 Docker、JDK、编译器，起本地服务）**不算**人参与，但要满足两点：

1. **列出环境要求**：写成条目交给 [`change-writer`](/zh/skills/change-writer) 填进提案「验收标准」，由 `[code]` 任务写入 `verify.requirements`：`env:<变量名>`、`command:<命令名>`，或带**只读**检查命令的 `check:<检查名>`（推荐跨平台的 `node` 脚本）。
2. **平台限定用例只按实际条件跳过**：平台、执行身份或平台能力不适用时，reporter 写 `reason_code: "platform-unavailable"` 与说明条件的 `detail`。条件成立、只是缺工具时不得跳过——把该工具写成 `check:` 条目，由 verify 预检报 `verify_env_not_ready`。

人工用例的辅助测试代码不得进入默认 verify 入口（独立的文件命名、分组或入口）——只在结果里过滤不够，测试一旦启动就可能卡在等待输入或系统弹窗上。

**人工 SMOKE**（0.16.25 起）：每次发布都要人亲手做的部署后检查写成 `| SMOKE-<module>-<序号> [manual] | … |`；不写 runner、不写结果行（写了会以 `manual_smoke_result_id` 判 FAIL），在描述与操作列写清人要做什么、看到什么算通过。首格必须是「裸 ID + 标记」。不论本次是否改动、每次发布都要重跑的人工用例，由人在登记表 `manual_acceptance.regression` 中指定；test-writer 只在交付说明中**建议**。

## 部署后冒烟用例

部署方案声明需要部署时，据此设计 `SMOKE-{模块}-{序号}` 用例（健康检查、核心入口、数据库迁移、静态资源、配置与密钥、最小关键链路、日志）。每个新增或修改的自动 `SMOKE-*` 用例，都要求 `[code]` 任务中有 smoke runner 把结果写入 `smoke-results.jsonl`。

## 主链路用例

主链路用例（0.16.27 起）是「坏了就等于产品不可用」的用例。开启分层验收后，每次提案级验收都会执行它们，所以必须**少、快、绝对稳定**。在测试用例文档中用 `## 主链路用例`（英文项目 `## Main Path Cases`）小节列出——不要在用例表里加标记：

```markdown
- UT-S01-01 — 用户能登录
- ST-S01-02
```

- 三条都满足才列入：失效就等于无法完成核心任务；执行快；绝对稳定。**曾经偶发失败的用例不得列入**——主链路用例靠复跑才通过时 verify 判 FAIL（`main_path_flaky`）。
- 不得列入 `[manual]` 与 SMOKE 用例、本文档未定义的 ID 或重复 ID；一个文档只有一个主链路小节。
- 全项目总数上限为 `verify.layered.main_path_max`（缺省 50），超过时 verify 判 FAIL。
- 主链路由产品负责人与研发共同决定。Skill 只在提案中提出新增、移出或替换的建议，由用户批准。
- `openlogos change-lint` 对 `main_path_invalid` / `main_path_over_limit` 给出警告；分层验收开启时，verify 会在执行任何测试之前据此判 FAIL。

## 产出

| 文件 | 位置 |
|------|----------|
| 测试用例文档 | `logos/resources/test/` |
| 命名规范 | `{scenario-number}-test-cases.md` |

## 最佳实践

- **测试用例是设计文档，不是代码** —— 实际测试代码在 Step 4 编写
- **先单元，后场景** —— 先确保积木正确，再验证它们能拼合
- **不要忽视 DB 约束** —— 许多 bug 源于数据库层面的违反
- **场景测试关注 Step 之间的数据传递** —— 这是最常出错的地方
- **边界值优先** —— 优先选边界值而非随机值
- **用例 ID 是跨阶段契约** —— 任何不一致都会导致 `openlogos verify` 报告结果不完整

## 相关 Skill

- 上一步：[`api-designer`](/zh/skills/api-designer) / [`db-designer`](/zh/skills/db-designer) —— 设计规格
- 下一步（API 项目）：[`test-orchestrator`](/zh/skills/test-orchestrator) —— 设计 API 编排测试
- 下一步（所有项目）：[`code-implementor`](/zh/skills/code-implementor) —— 忠于规格生成代码（Phase 3 Step 4）

## 按规则追溯测试

读取场景的适用业务约束，按引用的规则设计正例与反例。在测试描述或证据中保留规则 ID，便于规则变更时定位用例。
