## ADDED — S35 合法 delta 的受理修正（fix-change-lint-delta-false-rejects）

> 来源变更：fix-change-lint-delta-false-rejects（Team 需求池 openlogos #19、#18；决策 C01～C04、C07）。规则权威见功能规格 §2.119；校验入口的时序见 `core-S39-baseline-on-touch.md`「S39 api JSON 与 SQL delta 的内容校验分流（fix-change-lint-delta-false-rejects）」，原型文件名见 `core-S09-change-lifecycle.md`「S09 页面原型文件名按已登记模块校验（fix-change-lint-delta-false-rejects）」。

### 场景目标

`openlogos change-lint` 不再因三类合法 delta 报违规：api 目录下不是 OpenAPI 的 JSON、SQL 增量迁移、其他已登记模块前缀的页面原型。lint 自己不新增判据，只消费两个共享判定的新结论。

### 参与者

| 参与者 | 职责 |
|---|---|
| 提案作者（用户或 AI） | 运行 `openlogos change-lint --slug <提案>` |
| change-lint L4 | 对整文件 delta 调用校验入口，把拒绝记为 `non_markdown_delta_invalid`，把留痕写入 `warnings` |
| change-lint L7 | 检查「UI/UX 变更声明」的结构与每个 `prototype` 的 basename |
| 校验入口、basename 判定函数 | 给出结论（S39、S09 的对应小节） |

### 前置条件

提案目录存在；项目已 launched。L0～L3 等其余层不受本次变更影响。

### 时序图

```mermaid
sequenceDiagram
    participant A as 提案作者
    participant L as change-lint
    participant V as 整文件校验入口
    participant U as 原型 basename 判定

    A->>L: Step 1: openlogos change-lint --slug <提案>
    loop 每个整文件 delta（L4）
        L->>V: Step 2: delta 内容、模式、canonical target、项目根、目标原文
        V-->>L: Step 3: 受理（层级、留痕）或拒绝（判词）
        alt 拒绝
            L->>L: Step 4a: 计入 violations（non_markdown_delta_invalid）
        else 受理且有留痕
            L->>L: Step 4b: 留痕投影为 warnings（code、message、fix_hint），不计入 violations
        end
    end
    opt GUI 模块且 ui_impact 为 true（L7）
        loop 声明的每个 prototype
            L->>U: Step 5: basename、项目已登记的模块清单
            U-->>L: Step 6: 合法或不合法
        end
        L->>L: Step 7: 不合法的计入 violations（prototype_basename_invalid），提示列出可用前缀
    end
    L-->>A: Step 8: PASS（exit 0）或 FAIL（exit 2），文本与 JSON 输出字段不变
```

### 步骤说明

1. 命令、参数与退出码不变。
2. L4 另把模式与目标原文传给校验入口，按目标逐个取（功能规格 §2.119.4「目标原文的取值」，复用 L4 已在用的合并基线前态读取）：基线里没有这条路径的记录时按磁盘判断，包括修正时才第一次触及的路径；有记录时取首次模式与首次合并之前的字节；记录在但字节读不出时，对该目标跳过依赖目标原文的两项判断（既有处理）。项目根使入口能读取方言与可选的版本。
3. 入口的新结论：api 目录下未声明 `openapi` 的 JSON 按普通 JSON 受理；SQL 增量迁移按新的结构层要求受理；SQLite 增量迁移与 MySQL 未声明版本的版本条件语句带留痕。
4. 留痕沿用 §2.52.7 的通道，进 `warnings`。公开格式不变：每项恰含 `code`、`message`、`fix_hint`，两种新原因沿用 `code: sql_dialect_precheck_skipped`，原因与已执行层级写在 `message` 里；入口返回的 `reason`、`tier` 不作为新字段输出。同一份 delta 可以有多条。
5. L7 把模块清单（`logos/logos-project.yaml` 的全部已登记模块）交给 basename 判定。`logos-project.yaml` 无法解析时命令到不了 L7：提案归属模块的解析先失败，以操作错误 `module_unresolved` 退出（EX-35D.6）。
6. basename 的其余规则不变（仅 basename、无 `..`、扩展名 `.html`）。
7. `prototype_basename_invalid` 的提示列出可用的模块前缀；路径穿越仍为 `prototype_path_traversal`。
8. 输出的字段与层号不变；本次不新增错误码、不新增层。

### 异常与边界

#### EX-35D.1：三类 delta 同时出现在一个提案里

各自独立判定：一类被拒不影响另两类的结论，违规逐条列出。

#### EX-35D.2：留痕不改变门禁结论

只有留痕、没有违规时 lint 为 PASS，exit 0；JSON 输出的 `warnings` 中有对应条目，`violations` 为空。

#### EX-35D.3：对照的不合规 delta 仍报原错误码

声明了 `openapi` 却不合规的 JSON、把已有 OpenAPI 文件替换成不声明 `openapi` 的 JSON、含建表语句却缺主键的 SQL、用增量迁移整份替换建表文件、未登记前缀的原型，仍以 `non_markdown_delta_invalid` 或 `prototype_basename_invalid` 计入违规。

#### EX-35D.4：原型在页面目录但没有声明

仍报 `prototype_extra`（原型对账，S09）。现在可以通过声明其他模块前缀的文件来消除它，两条规则不再互斥。

#### EX-35D.5：lint 与 merge 的结论

`merge` 调用同一个校验入口与同一个 basename 判定。lint 受理的 delta，merge 不因同一判据拒绝；lint 拒绝的，merge 也拒绝。

#### EX-35D.6：项目清单无法解析

`logos/logos-project.yaml` 无法解析、或提案归属模块不在其中时，`change-lint` 以操作错误 `module_unresolved` 退出（exit 1，stderr 错误信封），不完成检查，也不输出 L7 的结论。这是既有行为，本次不变。「拿不到模块清单时只接受 `core`」是 basename 判定函数一层的兜底，由 S09 的判定函数用例覆盖，不在完整命令上表现为 L7 违规。

#### EX-35D.7：对已合并的提案再次 lint

合并基线里有记录的目标，原文取首次合并之前的字节，不取上次合并写入的结果；结论与首次 lint 同一份最终 delta 时相同。修正时才第一次触及的目标在基线里没有记录，按磁盘判断：对已有迁移文件的整份修订受理，对已有 OpenAPI 文件删掉声明的替换仍报 `non_markdown_delta_invalid`。

### 追溯

- 需求：AC-LINT-DELTA-01～AC-LINT-DELTA-13、16。
- 功能规格：§2.119，§2.52.4、§2.52.7。
- 测试：`core-S35-test-cases.md`「S35 合法 delta 受理修正测试（fix-change-lint-delta-false-rejects）」。
