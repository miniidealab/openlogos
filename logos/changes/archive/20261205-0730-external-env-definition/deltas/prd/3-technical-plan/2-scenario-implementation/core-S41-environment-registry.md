## ADDED — 外部环境定义（external-env-definition）

> 来源变更：external-env-definition（Team 需求 openlogos #34 第 1 项；决策 C00、C02～C08）。权威定义见 `spec/environments.md` §17；功能规格 §2.130。本节为登记表加载增加外部定义输入，其余步骤与异常不变。

### 场景目标

执行机（如 RunLogos Team 的部署执行机）提供一份外部环境定义，CLI 把它与仓库登记表按环境 id 合并后，供全部读环境的命令使用：环境的身份、地址与密钥名按外部定义，部署配置、模块归属与本地自用环境按仓库；外部定义非法时拒绝执行，每次使用都留痕。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| X | 执行机 | 设置 `OPENLOGOS_EXTERNAL_ENVIRONMENTS` 并运行 CLI 命令 |
| C | `openlogos env` / `deploy` / `deploy-done` / `smoke` 等 | 读环境的命令 |
| R | 登记表加载（`loadEnvironmentRegistry`） | 唯一入口：读仓库登记表与外部定义，校验并合并 |
| M | 模块归属解析 | 模块声明先按仓库登记表解析 |
| L | 部署账本 | 记录部署来源；按来源与目标指纹互认 |

### 前置条件

- 执行机进程环境中设置了 `OPENLOGOS_EXTERNAL_ENVIRONMENTS`，值为外部定义文件的绝对路径。
- 仓库登记表可以存在，也可以不存在。

### 成功后置条件

- 命令按合并后的环境工作；`env list` / `env show` 标出每个环境的来源与外部文件摘要。
- 来自外部定义的部署，其账本记录带来源、文件摘要与目标指纹（首次受理时确定）。
- 工作区内的登记表与其他文件不被写入。

### 时序图

```mermaid
sequenceDiagram
    participant X as 执行机
    participant C as CLI 命令
    participant R as 登记表加载
    participant M as 模块归属解析
    participant L as 部署账本

    X->>C: Step 1: 设置 OPENLOGOS_EXTERNAL_ENVIRONMENTS 后运行命令
    C->>R: Step 2: 加载环境
    R->>R: Step 3: 读取并校验仓库登记表
    R->>R: Step 4: 读取并校验外部定义
    R->>R: Step 5: 按环境 id 合并，计算来源与目标指纹
    R->>M: Step 6: 模块声明先按仓库登记表解析为规范 id
    M-->>R: Step 7: 模块归属
    R-->>C: Step 8: 合并后的环境，或 ENV_EXTERNAL_INVALID / ENV_REGISTRY_INVALID
    C->>L: Step 9: 部署时在首次受理时写入来源、文件摘要与目标指纹
    L-->>C: Step 10: 按来源与目标指纹相容的记录给出当前版本与回滚候选
    C-->>X: Step 11: 输出结果（含来源留痕）
```

### 步骤说明

1. **执行机** 在进程环境中设置 `OPENLOGOS_EXTERNAL_ENVIRONMENTS`，运行 `env`、`deploy`、`deploy-done`、`smoke`、`approve`、`accept`、`status` 等命令。
2. **命令** 经唯一的登记表加载入口取环境，不改调用方式。
3. **登记表加载** 按 §2 读取并校验仓库登记表；非法时照旧非法，外部定义不能修补。
4. 读取外部定义：变量值须为绝对路径；按 §17.3 校验 schema、顶层键与每个环境的八个允许字段。无法加载走 EX-41.32，字段非法走 EX-41.33。
5. 按 §17.4 合并：两边都有的环境治理字段取外部、部署配置取仓库、仓库门禁对它不生效；只在外部的环境加入、不带部署配置；只在仓库的环境原样保留；合并后 id 与 alias 须唯一。来源为 external / merged 的环境按 §17.5 计算目标指纹。
6. 模块声明 `deployment_gates.<module>.environments` 的每一项先只按仓库登记表解析为仓库规范 id；仓库解析不到的再按外部环境规范 id 精确匹配。
7. 得到模块归属；外部定义增删或转移别名不影响它。
8. 返回合并后的环境与来源信息；失败时按 §17.6 返回对应错误。
9. **部署** 在首次受理时把 `environment_source`、`external_sha256`、`external_target_sha256` 与 `deploy_id` 一起写入未决记录；`--complete`、`--reconcile`、`--abandon` 与部署报告沿用它；`deploy-done` 直接登记时按该次解析结果写入。脱敏集合取两份密钥名的并集；来源为 external 时并集的**名称**同时写入未决记录的 `mask_secret_names`，补记时按这些名称从当前进程取值遮盖。
10. **账本** 按 §17.8 只采信相容记录计算当前版本、回滚候选、晋级证据与审批消耗。
11. **命令** 输出结果；`env list` / `env show` 带 `source`、`target_sha256` 与顶层 `external`。

### 异常与边界

#### EX-41.31：未提供外部定义
- **触发条件**：`OPENLOGOS_EXTERNAL_ENVIRONMENTS` 未设置或为空字符串。
- **期望响应**：全部命令的行为与输出与引入前逐字一致。
- **副作用**：无。

#### EX-41.32：外部定义无法加载
- **触发条件**：变量值是相对路径；文件不存在或不可读；不是合法 JSON；顶层不是对象；`schema` 不是 `openlogos/external-environments@1`；`environments` 不是数组。
- **期望响应**：所有读环境的命令（含 `env check`）输出错误信封 `ENV_EXTERNAL_INVALID`，退出码 1，message 含变量名与路径；`status` 不崩溃，`environment_registry_error.code=ENV_EXTERNAL_INVALID`。
- **副作用**：零（不写 marker、账本，不执行部署，不运行 `smoke.command`）。

#### EX-41.33：外部定义字段非法或合并冲突
- **触发条件**：外部环境缺必填字段或取值非法；写了 `deploy`、门禁字段或其他未允许的字段；顶层写了 `proposal_default_env`；外部内部或合并后 id / alias 冲突。
- **期望响应**：`env check` 输出数据信封，`data.errors[]` 逐条报 `ENV_FIELD_INVALID` / `ENV_DUPLICATE_ID_OR_ALIAS` 并带 `source=external`，退出码 1；其余命令输出错误信封 `ENV_REGISTRY_INVALID`，message 标明来自外部定义。
- **副作用**：零。

#### EX-41.34：外部定义覆盖了配置门禁的仓库环境
- **触发条件**：仓库 `prod` 配置了 `require_release_pass` / `require_approval` / `promote_from` / `manual_acceptance`，外部定义覆盖 `prod`。
- **期望响应**：`prod` 不构成受门环境，`deploy --env prod`（含 `--dry-run`）不做晋级、审批与发布级验收检查，smoke 不开启人工验收；不设外部定义时照旧执行这些门禁。
- **副作用**：无。

#### EX-41.35：只在外部的环境
- **触发条件**：外部定义有仓库没有的 `staging`。
- **期望响应**：`env list` 中来源为 external；`deploy --env staging` 按 §11.1 报未配置部署。
- **副作用**：零执行。

#### EX-41.36：外部别名删除或转移
- **触发条件**：模块声明用仓库别名 `preview` 指向 `staging`；外部定义删去该别名，或把它转给 `prod`。
- **期望响应**：模块仍归属 `staging`，模块归属视图与部署的目标模块不变，原声明不失效。
- **副作用**：无。

#### EX-41.37：外部定义省略仓库密钥名
- **触发条件**：仓库条目声明 `A`，外部条目只写 `B`，部署脚本输出两者的值。
- **期望响应**：部署日志、终端回显与 JSON 尾部都遮盖 `A` 与 `B` 的值。
- **副作用**：无。

#### EX-41.38：跨进程补记时外部定义已变化
- **触发条件**：按外部定义发起 agent 方式部署后改动外部文件再 `--complete`；CI 方式发起后不设外部定义再 `--reconcile`。
- **期望响应**：终态记录的来源、文件摘要与目标指纹等于首次受理时的值；补记写入的日志与回显仍遮盖首次外部定义声明的变量（按未决记录的 `mask_secret_names`）。
- **副作用**：无。

#### EX-41.39：同一 id 改指另一目标
- **触发条件**：外部定义把 `staging` 指向目标 A 并部署 A1，之后改指目标 B（目标指纹不同）。
- **期望响应**：B 首次部署后没有回滚候选（`--rollback` 报 `DEPLOY_ROLLBACK_TARGET_MISSING`）；B 第二次部署后回滚候选只能是 B1；只改 `name` / `description` 时不开启新历史。
- **副作用**：无。

#### EX-41.40：仓库定义与外部定义交替使用
- **触发条件**：同一账本中，`prod` 先按仓库定义（有审批门禁）获批但未部署，再按外部定义部署同一提交；`staging` 按外部定义部署并冒烟通过。
- **期望响应**：外部部署不消耗本地审批；`staging` 的外部部署与冒烟不作为仓库定义下 `prod` 的晋级证据。
- **副作用**：无。

### 追溯

- 需求：AC-ENV-EXT-01～08、AC-ENV-EXT-10。
- 功能规格：§2.130；规范：`spec/environments.md` §17。
- 测试：`core-S41-test-cases.md`「外部环境定义测试（external-env-definition）」。
