## ADDED — S13 分层验收：声明不可用与提案起点不可用判失败（layered-decl-fail-and-flow-timeline）

> 来源变更：layered-decl-fail-and-flow-timeline（openlogos #20；决策 C01、C02）。规则权威见功能规格 §2.120。
>
> **与既有小节的关系**：「S13 分层验收：提案级三层集合」「S13 共享路径的覆盖声明（shared-path-declared-coverage）」「S13 分层验收简易档」中「声明缺失、非法、无法评估、场景不存在 → 扩大到按模块 / 不扩大并给出警告」「提案起点不可用 → 扩大到全量」「按模块限定范围不可用 → 扩大到全量」的结论自 0.16.39 起不再成立，以本节为准；简易档小节的 EX-13.146～EX-13.148 由本节 EX-13.169～EX-13.172 取代。没有活跃提案、声明 `shared_change: true`、共享路径覆盖声明、集合为空、主链路、收窄通道、发布级验收都不变。

### 场景目标

分层开启时，提案自身的缺陷（声明不可用、提案起点不可用）在验收时被指出并要求修正，而不是用多跑的用例把它盖住；验收范围只由提案的声明决定。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| User | 用户、CI 或 AI 代理 | 发起 `openlogos verify`、`openlogos layered status`，修正提案 |
| Verify | `openlogos verify` | 提案级验收（final 与切片 checkpoint） |
| Decl | 声明可用性判定 | 读取提案「受影响场景」段，给出状态与具体问题（与 change-lint 同源） |
| Git | 本地 git | 提案起点与改动文件（只读本地） |
| Plan | 三层集合计算 | 算出 P、扩大级别与执行前原因（verify、切片状态派生与集合预览共用） |
| Loop | 修复迭代账本 `LOOP_ITERS` | 决定本次是否计次 |
| Runner | 项目的测试入口 | 只在没有执行前原因时被调用 |
| Report | 验收报告与 JSON 输出 | 原因、具体问题与处理办法 |

### 前置条件

- 项目已初始化，分层验收已开启（完整档或简易档），有活跃提案，命令在项目根执行。

### 成功后置条件

- 声明不可用或提案起点不可用、且未声明 `shared_change: true` 的提案没有通过验收，也没有执行任何预跑命令；报告写明了具体问题与处理办法。
- 修正后的提案按声明的范围验收，没有扩大到按模块或全量。

### 时序图

```mermaid
sequenceDiagram
    participant User
    participant Verify
    participant Plan
    participant Git
    participant Decl
    participant Loop
    participant Runner
    participant Report

    User->>Verify: Step 1 openlogos verify
    Verify->>Plan: Step 2 计算三层集合
    Plan->>Git: Step 3 提案起点到工作区的改动文件
    Plan->>Decl: Step 4 读取「受影响场景」声明
    alt 没有活跃提案 / 共享标志为真
        Plan-->>Verify: 扩大到全量
    else 起点不可用
        Plan-->>Verify: 执行前原因 layered_base_ref_unavailable（带起点原因）
    else 声明不可用
        Plan-->>Verify: 执行前原因 layered_declaration_unusable（带声明状态与问题）
    else 都可用
        Plan-->>Verify: P、扩大级别 none
    end
    Verify->>Verify: Step 5 环境预检
    alt 有执行前原因
        Verify->>Report: Step 6 FAIL（不执行预跑命令、不读结果文件）
        Verify->>Loop: Step 7 起点不可用不计次；声明不可用计次
    else 没有
        Verify->>Runner: Step 8 注入清单并执行
        Runner-->>Verify: 结果
        Verify->>Report: Step 9 门禁判定与报告
    end
    User->>User: Step 10 按报告修正声明或处理起点后重新验收
```

### 步骤说明

1. 用户、宿主或 CI 在分层开启的项目中发起 `openlogos verify`（或切片 checkpoint）。
2. verify 调用三层集合计算；`layered status` 的 `plan` 调用同一份计算，结论一致。
3. 集合计算读取提案起点到工作区的改动文件：不是 git 仓库、guard 缺 `baseRef`、`baseRef` 本地不可达、差异计算失败或超时，都记为起点不可用，不从远端取回对象。
4. 集合计算读取声明：`missing`、`invalid`、`unknown`、`scenario_unknown` 记为声明不可用；共享标志能读出为 `true` 时不论其余部分。
5. 没有活跃提案或共享标志为真时扩大到全量，不判下面两种失败；否则起点不可用、声明不可用依次成为执行前原因；都可用时扩大级别为 `none`，按本提案用例、受影响场景与主链路计算 P。
6. 环境预检照旧。之后有执行前原因时门禁 FAIL：起点在前、声明在后、主链路与空集合再后（`test_change_set_invalid` 仍排在最前）；不执行预跑命令、不读取结果文件，历史 `result_source` 为 `none`；报告写明原因、起点原因或声明状态与具体问题、处理办法。
7. 原因为 `layered_base_ref_unavailable` 时不向 `LOOP_ITERS` 追加行；为 `layered_declaration_unusable` 时照常追加。
8. 没有执行前原因时注入清单并执行预跑命令。
9. 核对结果并判定门禁，规则不变。
10. 用户按报告修正「受影响场景」段（或取回起点提交、关闭分层、声明 `shared_change: true`）后重新验收。

### 异常与边界

#### EX-13.169：声明缺段
- 门禁 FAIL `layered_declaration_unusable`；`layers.declaration.status` 为 `missing`；报告提示补「受影响场景」段。两个档位相同。

#### EX-13.170：声明结构无效或引用不存在的场景
- `invalid`：`layers.declaration.detail` 列出每个问题（如 `assessment` 为 `pending`、`reason` 为空、编号重复）。
- `scenario_unknown`：`detail` 列出不存在的场景编号。
- 两种情形都判 `layered_declaration_unusable`；声明中结构合法且存在的场景照常列在 `layers.affected.scenarios`，但不执行。

#### EX-13.171：声明 `assessment: unknown`
- 判 `layered_declaration_unusable`；报告提示逐个评估后改为 `assessed`，说不清波及范围时声明 `shared_change: true`。

#### EX-13.172：提案起点不可用
- 判 `layered_base_ref_unavailable`；`layers.base_ref.code` 为 `not_git_repository`、`base_ref_missing`、`base_ref_unreachable` 或 `diff_failed`，`detail` 带超时、本地缺对象等证据。
- 处理办法按原因给出：`diff_failed` 重新验收；`base_ref_unreachable` 先取回该提交；`base_ref_missing`、`not_git_repository` 关闭分层验收或声明 `shared_change: true`。
- 不连接远端、不改写 guard；不计入修复迭代。`layers.shared_paths` 不出现。

#### EX-13.173：声明 `shared_change: true`
- 不论声明其余部分与提案起点是否可用，扩大到全量（`shared_change_declared`），执行全部自动化用例，不判这两种失败。

#### EX-13.174：起点与声明同时不可用
- `gate.reason` 为 `layered_base_ref_unavailable`；`layers.declaration` 仍给出声明状态，报告同时列出两类问题。

#### EX-13.175：与其他执行前原因同时成立
- 优先级：环境预检类原因 → `test_change_set_invalid` → `layered_base_ref_unavailable` → `layered_declaration_unusable` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty`。

#### EX-13.176：切片 checkpoint
- 与 final 相同地在执行前判 FAIL，不写本片的 PASS checkpoint；`layered status` 的 `plan.gate_block` 给出同一原因。

#### EX-13.177：不变的情形
- 没有活跃提案：扩大到全量（`no_active_change`）。
- `openlogos verify --release`：全量发布级验收，不判这两种失败。
- 分层未开启：不输出 `layers`，范围与此前相同。

#### EX-13.178：修正后重新验收
- 声明改为合法的 `assessed` 后，扩大级别为 `none`，P 按声明计算；不出现按模块扩大，`layers.expansion.level` 只取 `none` 或 `full`；不再给出 `layered_declaration_not_expanded`。

### 追溯

- 需求：AC-LAYERED-STRICT-01～11。
- 功能规格：§2.120.1～§2.120.4、§2.120.6；修改 §2.109.7、§2.109.10、§2.117.3、§2.118.2、§2.118.7。
- 规范：`spec/test-results.md`「分层验收：声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）」、`spec/cli-json-output.md`「分层验收：声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）」。
- 测试：`core-S13-test-cases.md`「S13 分层验收声明与起点不可用判失败测试（layered-decl-fail-and-flow-timeline）」。
