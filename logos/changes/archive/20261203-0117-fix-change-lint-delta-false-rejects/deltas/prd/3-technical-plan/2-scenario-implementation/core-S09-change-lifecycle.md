## ADDED — S09 页面原型文件名按已登记模块校验（fix-change-lint-delta-false-rejects）

> 来源变更：fix-change-lint-delta-false-rejects（Team 需求池 openlogos #18；决策 C04）。规则权威见功能规格 §2.119.7 与 §2.26.1、§2.26.2；需求 AC-LINT-DELTA-13。本节补充「GUI UI-first 前移的变更生命周期扩展」：原型文件名的前缀不再限于 `core`。

### 场景目标

跨模块的提案可以更新其他模块已有的页面原型。例如归属 `core` 模块的提案同时改了手机端界面，声明并产出 `mobile-01-app-prototype.html`，原型对账、批准记录与合并落盘都受理。

### 参与者与前置条件

| 参与者 | 职责 |
|---|---|
| change-writer（提案阶段的 producer） | 在「UI/UX 变更声明」里声明原型，并在页面目录产出同名文件 |
| basename 判定函数 `isValidPrototypeBasename` | 按已登记的模块清单判断文件名是否合法 |
| `check-ui-prototype`、`change-lint` L7、`verify-ui-provenance`、`commitVerifiedPrototypes()` | 各环节调用同一个判定 |
| `logos/logos-project.yaml` | 模块清单的来源 |

前置条件：GUI 模块的提案，`ui_impact` 为 `true`；其余流程（plan 阶段产原型、批准门、provenance、hash 校验）与既有扩展时序相同。

### 时序

```mermaid
sequenceDiagram
    participant W as change-writer
    participant K as check-ui-prototype
    participant B as basename 判定
    participant Y as logos-project.yaml
    participant M as merge（commitVerifiedPrototypes）

    W->>W: Step 1: 声明 prototype：mobile-01-app-prototype.html，并在页面目录产出同名文件
    K->>Y: Step 2: 读取已登记的模块 id
    Y-->>K: Step 3: 模块清单（读不到时为 core）
    loop 声明的每个 prototype
        K->>B: Step 4: basename、模块清单
        B-->>K: Step 5: 合法或不合法
    end
    K->>K: Step 6: 声明集合与页面目录文件集合对账（缺失、额外、重复）
    Note over K: Step 7: 通过后节点完成；批准时 PLAN_APPROVED 的 pages / hashes 以同一 basename 为键
    M->>B: Step 8: 落盘前对每个 basename 再判一次
    M->>M: Step 9: 校验 hash 后写入 logos/resources/prd/2-product-design/2-page-design/<basename>
```

### 步骤说明

1. 声明与产出的规则不变，只是 `<模块>` 可以是任何已登记的模块 id。新原型通常用提案所属模块的前缀；更新其他模块已有的原型时用该模块的前缀，文件名与目标文件相同。
2. 模块清单取 `logos/logos-project.yaml` 的全部已登记模块，不区分 `product_type` 与生命周期。
3. 文件缺失、解析失败或没有登记任何模块时，清单只有 `core`。
4. 判定函数接收模块清单；不传清单的调用按只有 `core` 处理。
5. 合法的条件：仅 basename、无路径分隔符与 `..`、前缀是清单中的模块 id、`NN` 为数字、slug 只含小写字母数字与连字符、扩展名 `.html`。
6. 对账规则不变：声明的 basename 集合必须等于页面目录中 `.html` 文件的 basename 集合。
7. `PLAN_APPROVED` 的结构不变。
8. 落盘入口与批准校验用同一个判定，不出现「声明受理、落盘拒绝」。
9. 目标目录是所有模块共用的页面设计目录；目标文件已存在时为更新，不存在时为新建。hash 校验与原子提交不变。

### 异常与边界

#### EX-9.66：未登记的模块前缀

`tablet-01-home.html` 在只登记了 `core`、`mobile` 的项目中不合法：`check-ui-prototype` 与 `change-lint` L7 以 `prototype_basename_invalid` 拒绝，提示为「期望 <模块>-NN-<slug>.html，可用模块前缀：core、mobile」。拼错的模块名不会被当成新文件落盘。

#### EX-9.67：判定函数拿不到模块清单

判定函数只接受 `core` 前缀，其他前缀判为不合法。这一兜底在判定函数与模块清单读取一层生效。`logos/logos-project.yaml` 无法解析时，完整的 `openlogos change-lint` 在解析提案归属模块时已以 `module_unresolved` 退出（既有行为），不会走到原型声明检查。

#### EX-9.68：路径穿越与子目录

含 `..` 的名称仍以 `prototype_path_traversal` 拒绝；含路径分隔符的仍以 `prototype_basename_invalid` 拒绝。前缀是否已登记不影响这两条。

#### EX-9.69：页面目录有其他模块前缀的文件但没有声明

仍报 `prototype_extra`。在声明里加上该文件后对账通过。

#### EX-9.70：模块 id 含连字符

模块 id 为 `admin-web` 时，`admin-web-01-dashboard.html` 合法。前缀按清单中的完整模块 id 匹配，不按第一个连字符切分；清单同时有 `admin` 与 `admin-web` 时，文件名与任一模块 id 加 `-NN-<slug>.html` 的形式吻合即合法。

#### EX-9.71：批准之后模块清单变化

批准时合法的 basename，在落盘前因模块被移除而不再合法的，落盘以既有的原型落盘失败出口拒绝，不写入任何文件；恢复模块登记或改名后重新批准。

### 追溯

- 需求：AC-LINT-DELTA-13。
- 功能规格：§2.119.7，§2.26.1、§2.26.2。
- 测试：`core-S09-test-cases.md`「S09 页面原型文件名按已登记模块校验测试（fix-change-lint-delta-false-rejects）」。
