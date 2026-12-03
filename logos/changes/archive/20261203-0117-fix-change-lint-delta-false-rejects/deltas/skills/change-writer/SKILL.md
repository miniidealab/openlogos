## MODIFIED — ⑤ 原型作为 page-design delta 产出 + 填写声明段

- **原型路径**：直接作为 page-design delta 写入 `logos/changes/<slug>/deltas/prd/2-product-design/2-page-design/<模块>-NN-<slug>.html`（裸 HTML，可直接 iframe 渲染）。`<模块>` 必须是 `logos/logos-project.yaml` 中已登记的模块 id：
  - 新原型用提案所属模块的前缀（单模块项目即 `core-NN-<slug>.html`）；
  - **更新其他模块已有的原型**时用该模块的前缀，文件名与 `logos/resources/prd/2-product-design/2-page-design/` 下的目标文件相同（如归属 `core` 的提案改了手机端界面，就声明并产出 `mobile-01-app-prototype.html`）。不要为了凑前缀改名另存，也不要放进页面目录却不声明——前者会让旧原型留在原处，后者会报 `prototype_extra`；
  - 未登记的前缀会被 `prototype_basename_invalid` 拒绝；读不到模块清单的项目只能用 `core`（功能规格 §2.119.7）。
- **不新增 `ui/` 目录、复用现有 delta 路径映射**（`deltas/prd/** → resources/prd/**`）：面板已用 `readDir(deltas/**/*)` 列出可直接渲染。但原型资产的落盘**不复用 `scanDeltas`/merge-executor 的整份拷贝路径**——所有 `ui_impact` 原型一律由 `openlogos merge` 内专用事务落盘入口 `commitVerifiedPrototypes()` 统一提交（严格模式对 staged 字节做 hash 校验 + 原子提交；advisory 模式同一入口、不做严格 hash 校验），**merge-executor 绝不触碰原型资产**、无第二条绕过路径。「复用路径映射」仅指无额外人工步骤，**非**「无新代码路径」。
- **填写声明段**：在 `proposal.md` 的「UI/UX 变更声明」段写入：
  - `ui_impact`：布尔（本次是否触及界面，权威意图源 / 单一事实源）。
  - `design_system_mode`：`generated | fallback`（是否走了设计系统的单一权威事实源）。`generated` 时同时产出 `design-system.json`；`fallback` 时须填 `design_system_fallback_reason` 且不产 / 不要求 `design-system.json`（见 ⑥）。
  - **结构化声明页清单**：本次原型应覆盖的每个页面 / 屏幕作为一条**结构化记录**填写——每页一个唯一 `id`、精确的 `prototype` basename（仅文件名，禁 `..` / 子目录，扩展名必须 `.html`，全清单唯一）、一句话 `description`：
    ```
    - id: <unique-page-id>
      prototype: <模块>-NN-<slug>.html
      description: <一句话>
    ```
    以 `prototype` basename 集合保证「声明清单 == 产出文件」可机器判定（排序无关；重复 / 额外 / 缺失均失败）。
- `proposal.md` 保持 markdown 结构不变，避免打断 CLI / runlogos 对 proposal 的解析。声明段是下游 `flow-derive` / guard / 面板 / checker 的**唯一意图事实源**，不引入第二处判定。

## ADDED — Step 6 补充四：api 目录下的普通 JSON 与 SQL 增量迁移的 delta 写法（fix-change-lint-delta-false-rejects）

> 规则权威见功能规格 §2.119.1～§2.119.5。api-designer、db-designer、merge-executor 引用同一套规则；本节只说 change-writer 落笔时要注意什么。

**api 目录下的 `.json`**

- 是不是 OpenAPI 只看根对象有没有 `openapi` 字段。声明了的按 OpenAPI 校验，写法不变。
- 没有声明的（本机命令的 JSON Schema、追溯表等）是普通 JSON：只查重复键与 JSON 语法，根可以是对象、数组或标量。**不要为了过检查给它补 `openapi`、`info`、`paths`。**
- 整文件替换时，目标文件原本声明了 `openapi` 的，替换内容必须保留声明；把一份 OpenAPI 文档改成普通 JSON 不走整文件替换。
- 控制行之后的字节原样落盘，不会被重排；按你希望的最终格式书写。
- `.yaml` / `.yml` 目标仍一律是 OpenAPI。

**database 目录下的 `.sql`**

- 可执行语句里有 `CREATE TABLE` 的是建表 delta：建表、主键、约束、索引、迁移与回滚说明五项照旧，修改已有建表文件时交付完整后态。
- 只给已有表加列、加约束、加索引时，写成**独立的迁移文件**（新建，`## ADDED — logos/resources/database/<迁移文件>.sql（新文件，整文件）`）：至少一条 `ALTER TABLE` 或 `CREATE [UNIQUE] INDEX` 语句，并在注释里写明迁移与回滚。**不要为了过检查加一张用不到的表。**
- **不要用增量迁移整份替换已有的建表文件**：整文件协议会把建表语句整个覆盖掉，这种 delta 会被拒绝。已有的迁移文件写错了，可以用另一份增量迁移整份修订。
- 种类按可执行语句判断，注释和字符串里的字样不算；注释按项目方言识别。
- MySQL 项目里只写在带版本号的可执行注释（`/*!80400 … */`）里的语句，在项目没有声明 `tech_stack.database.version` 时不算数。需要它算数就声明版本，或改成无条件语句。
- SQLite 项目的增量迁移不会在空库里执行，`change-lint` 会给一条降级警告，这是预期行为，不是违规。

**自查**：写完后运行 `openlogos change-lint`；`warnings` 里的降级留痕不需要处理，`violations` 里的 `non_markdown_delta_invalid` 按判词修改。
