# S18: 同步 resource_index — 测试用例

## 一、单元测试用例
| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S18-01 | 推断架构文档 desc | inferResourceDesc | 架构文件路径 | path | 返回中文描述 |
| UT-S18-02 | 推断测试用例 desc | inferResourceDesc | test 文件路径 | path | 返回中文描述 |

## 二、场景测试用例
### 2.1 主路径
| ID | 描述 | 覆盖 Steps | 前置条件 | 操作序列 | 预期结果 |
|----|------|-----------|---------|---------|---------|
| ST-S18-01 | 补录 resource_index | Step 1→5 | 存在未索引文件 | sync/index | 更新 YAML 索引 |

## 本仓 logos-project.yaml 场景计数器与资源索引完整性校验（fix-project-yaml-counters-and-index）

针对 Team 需求 #37 与 #41，在既有 `cli/test/s18-sync-resource-index.test.ts` 中新增静态仓库不变量单测，校验本仓 `logos/logos-project.yaml` 不再出现场景计数器落后、磁盘场景漏登记或失效索引路径。

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S18-13 | 校验本仓 logos-project.yaml 场景计数器、场景列表与资源索引全部与工作树一致 | Team #37、#41、C02、C03 | 读取本仓 `logos/logos-project.yaml` 及 `logos/resources/prd/3-technical-plan/2-scenario-implementation/`、`logos/resources/test/` | 解析 YAML 顶层 `scenario_counter.next_id`、`scenarios[]`、`resource_index[]`、`release_workflows.*.references`，并与磁盘实际文件逐项比对 | 1. `scenario_counter.next_id` 严格大于 `scenarios[]` 与磁盘 `core-S*.md` / `core-S*-test-cases.md` 中的最大场景编号；2. 磁盘上每个 `SXX` 编号均已在 `scenarios[]` 中登记且 `scenarios[]` 无重复 ID；3. `resource_index[]` 中每条 `path` 在本仓均真实存在且无重复 `path`；4. `release_workflows.*.references` 中每条路径均真实存在；全平台自动运行并通过 OpenLogos reporter 上报 |
