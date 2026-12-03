## ADDED — 17. 原型文件名的模块前缀（fix-change-lint-delta-false-rejects）

> 来源变更：fix-change-lint-delta-false-rejects（Team 需求池 openlogos #18）。本节修订本规范中原型 basename 的格式；规则的实现映射见功能规格 §2.119.7。

**格式**：原型 basename 为 `<模块>-NN-<slug>.html`。

- `<模块>` 必须是 `logos/logos-project.yaml` 中已登记的模块 id。提案所属模块不是唯一合法前缀：归属 `core` 模块的提案可以声明并产出 `mobile-01-app-prototype.html`，用来更新 `mobile` 模块已有的原型。
- 模块清单取全部已登记模块，不区分模块的 `product_type` 与生命周期。读不到模块清单（文件缺失、解析失败或没有登记任何模块）时只接受 `core`。
- 前缀按完整的模块 id 匹配：模块 id 为 `admin-web` 时，`admin-web-01-dashboard.html` 合法。
- 其余规则不变：仅 basename，禁止路径分隔符与 `..`；`NN` 为数字；slug 只含小写字母、数字与连字符；扩展名必须为 `.html`；声明清单内唯一。

**适用范围**：本规范与 `spec/flow-spec.md`、`spec/pretooluse-guard.md`、`spec/change-management.md` 中写作 `core-NN-<slug>.html` 的路径与示例，都是提案所属模块为 `core` 时的写法；凡出现处，`core` 均可替换为任一已登记的模块 id。下列环节使用同一个判定：

| 环节 | 行为 |
|---|---|
| 声明段的 `prototype` 字段（第 3 节的结构化声明页清单） | 不合法的 basename 以 `prototype_basename_invalid` 拒绝；含 `..` 的以 `prototype_path_traversal` 拒绝 |
| 原型对账（`check-ui-prototype`） | 声明集合与页面目录文件集合按 basename 比较，规则不变 |
| 批准记录（第 8 节 `PLAN_APPROVED` 的 `pages` 与 `hashes` 键） | 键为同一 basename，可以是其他模块的前缀 |
| 合并落盘（第 12 节） | 按 basename 写入 `logos/resources/prd/2-product-design/2-page-design/`；目标已存在时为更新 |

**提示文字**：`prototype_basename_invalid` 的提示列出可用的模块前缀，形如「期望 <模块>-NN-<slug>.html，可用模块前缀：core、mobile」。错误码不变。

**不变的部分**：guard 的 plan 阶段写入白名单为 `deltas/prd/2-product-design/2-page-design/*.html`，本就不限前缀；声明清单与产出文件必须一致（重复、额外、缺失均失败）；hash 校验与事务落盘。

**更新其他模块的原型时**：文件名与目标文件相同，不改名另存。放进页面目录却不声明会报 `prototype_extra`；声明未登记的前缀会报 `prototype_basename_invalid`。
