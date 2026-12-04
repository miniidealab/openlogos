## ADDED — S13 按清单选文件：jest 与 JUnit（test-runners-jest-junit）

> 来源变更：test-runners-jest-junit（Team 需求池 openlogos #16、#17）。规则权威见功能规格 §2.122。本节在「S13 按清单选测试文件（select-eligible-test-files）」之上，补充 jest 与 Java（JUnit，Maven / Gradle）项目的测试入口如何收窄；verify 与 `openlogos select-tests` 的步骤不变。

### 场景目标

verify 把本次执行集合交给 jest 或 Java 项目的测试命令之后，测试入口只启动清单内的用例：jest 只加载选中的测试文件并跳过其中清单外的叶用例；Java 在项目原有的测试发现与排除规则之内，由过滤器排除清单外的测试方法。拿不准时执行原测试命令。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| Verify | `openlogos verify` | 注入清单、执行预跑命令、读取结果并判定门禁；本场景不改它 |
| Entry | 测试入口 | jest 或 Maven / Gradle 的 Node 入口，按 `spec/test-results.md`「按清单选文件的测试入口：jest 与 JUnit」模板编写 |
| Select | `openlogos select-tests` | 只读命令：读清单、找文件、输出结果 |
| Runner | jest / Maven / Gradle | 测试框架或构建工具 |
| Filter | jest 测试环境 / JUnit Platform 发现后过滤器 | 已收窄时按叶用例或测试方法本名的编号筛选 |
| Reporter | TypeScript reporter / JUnit Platform 结果监听器 | 把已执行用例的结果写入结果文件 |

### 时序图

```mermaid
sequenceDiagram
    participant Verify
    participant Entry
    participant Select
    participant Runner
    participant Filter
    participant Reporter

    Verify->>Entry: Step 1 执行预跑命令，注入 OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS
    Entry->>Entry: Step 2 解析清单：没有清单执行原测试命令；空清单清空结果并以 0 退出
    Entry->>Select: Step 3 select-tests --include … --format json
    Select-->>Entry: Step 4 narrowed 与 files
    Entry->>Entry: Step 5 清空结果文件，设置 OPENLOGOS_TEST_RESULTS_RESET=1 与 OPENLOGOS_SELECTED_TEST_FILES
    Entry->>Runner: Step 6 jest：原命令加 --runTestsByPath 与选中文件的真实路径；Java：项目原测试命令（Gradle 带 --rerun）
    Runner->>Filter: Step 7 收集完成后、运行之前筛选
    Filter-->>Runner: Step 8 清单外与没有编号的叶用例 / 测试方法不启动
    Runner->>Reporter: Step 9 已执行用例的结果
    Reporter-->>Verify: Step 10 结果文件（只追加）
```

### 步骤说明

1. verify 执行项目的预跑命令（指向测试入口），环境中带本次执行集合。
2. 入口自己解析清单：没有清单时执行原测试命令；空清单时不调用命令、不启动测试框架或构建工具，把结果文件清空为零行，以 0 退出。
3. 非空清单：入口以参数数组调用 `openlogos select-tests`，`--include` 为项目的测试文件名 glob（jest 如 `*.test.ts`；Java 如 `*Test.java`）。
4. 命令返回 `narrowed` 与 `files`；命令不可用、不收窄或文件为空时，入口执行原测试命令。
5. 入口清空结果文件一次，设置 `OPENLOGOS_TEST_RESULTS_RESET=1`；已收窄时另设置 `OPENLOGOS_SELECTED_TEST_FILES`（选中文件的 JSON 数组）。
6. jest：原命令加 `--runTestsByPath` 与每个选中文件的真实路径（解析符号链接后，各为一个参数），jest 只加载这些文件并仍按自己的发现规则检查。Java：执行项目原测试命令，不传类或方法参数；Gradle 的原命令带 `--rerun`。一次启动的完整负载（参数中的路径加环境变量中的文件列表）超过上限时执行原测试命令。
7. 收集完成之后、任何用例运行之前，筛选启用（只在已收窄时）：jest 测试环境在 `run_start` 事件中遍历用例树；JUnit Platform 在发现后调用过滤器。
8. jest：叶用例自己名称中的第一个编号不在清单内或没有编号的，标记跳过；整组跳过的分组不运行钩子。Java：来源为方法的描述符（含测试模板方法）按方法本名的编号筛选，结构容器放行，空容器被剪掉。
9. 已执行的用例照常上报；reporter 不按清单丢弃结果。
10. 结果文件只追加；verify 按既有规则核对与判定。

### 异常与边界

#### EX-13.186：jest 分组名带清单内编号
- 组内以别的编号命名与没有编号的用例不被连带执行；只看叶用例自己的名称。

#### EX-13.187：jest 选中文件不在 jest 的发现范围内
- 例如被 `testPathIgnorePatterns` 排除：该文件不被加载。全部选中文件都如此时 jest 以「没有找到测试」非零退出，按 §2.109.8 既有规则计入退出状态；清单内用例没有结果时 verify 按未覆盖判 FAIL。

#### EX-13.192：jest 文件头声明了原生测试环境
- `@jest-environment node` 这类声明优先于配置，文件不经过模板环境，收窄时其中清单外的用例照样执行。接入时把冗余声明删除，或改为指向包装相应基类的模板环境（§2.122.4）。

#### EX-13.193：jest 选中文件旁有仅大小写不同的文件
- 区分大小写的文件系统上，`--runTestsByPath` 按精确路径加载，仅大小写不同的文件不被加载。

#### EX-13.194：@TestFactory 生成动态用例时抛错
- 包括第一个动态用例之前：工厂方法容器自身的失败归入该编号，结果为一行 `fail` 附 `error`。

#### EX-13.188：Java 清单外的测试模板方法
- `@RepeatedTest`、`@ParameterizedTest`、`@TestFactory` 方法不在清单内时整体排除，调用不生成，方法体不执行；在清单内时每次调用都执行，结果合并为一行上报（任一次失败即 `fail`）。

#### EX-13.189：Java 被项目排除的类含清单编号
- 入口不传 `-Dtest` / `--tests`，项目原有的 `excludes` 与 `filter` 照常生效，被排除的类不执行；清单内该编号没有结果，verify 按未覆盖判 FAIL，不会误判通过。

#### EX-13.190：Gradle 连续两次相同或不同的清单
- 原命令带 `--rerun`，每次都执行测试任务，结果文件是本次的结果。

#### EX-13.191：Java 方法名里没有可识别的编号
- 已收窄时该方法被排除；未收窄时照常执行但不上报。

### 追溯

- 需求：AC-TEST-RUNNERS-01～11；功能规格：§2.122。
- 规范：`spec/test-results.md`「按清单选文件的测试入口：jest 与 JUnit（test-runners-jest-junit）」。
