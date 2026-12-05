## ADDED — change-lint 正文标题重定位越界（L4，delta-heading-depth-guidance）

> 归属 `## 3.15 openlogos change-lint --format json`。本子节只扩充 `violations[].code` 闭合枚举，不改 §3.15 的信封、字段（violation 仍为 `code` / `path` / `message` / `fix_hint`）、排序与 exit code 三分流；新增码不带 `flow_reason`。采用 ADDED 子节而非 MODIFIED 既有枚举表，理由同「change-lint 企业知识检查（L10，S45 enterprise-knowledge-base）」。规则权威：功能规格 §2.129。

### 新增 violation code（进入 `ChangeLintViolationCode` 闭合枚举）

| 检查项 | code | 触发 | `path` | fix_hint 语义 |
|---|---|---|---|---|
| L4 | `delta_heading_too_deep` | 章节通道的 `.md` delta 在逐目标前态未冻结且可读、`RENAMED` 形态合法时，按重定位规则合成后有正文标题超过 H6（`ADDED` 与 `MODIFIED` 段均适用；每份 delta 至多一条，指向合成时第一个越界的段） | delta 路径；`message` 含段的 op、锚、越界标题文本、原级别与重定位后的级别 | 说明重定位规则与层级跨度上限（顶层 `ADDED` 段正文标题最多相差 3 级）；保留最浅标题只上提过深小节，或改为加粗段落标题；段标题为 H6 时正文标题改为普通段落或加粗文字；新建整篇文档可改用 Markdown 整文件封装 |

- **取代崩溃**：此前同一输入使 `change-lint` 以未捕获异常退出（exit 1、无信封）；现在以 exit 2 输出 success envelope，其余检查照常给出结论。
- **不双报**：同一份 delta 报出本码时，不再报 `delta_section_anchor_unresolvable`（ADDED 锚合成后唯一性），§2.85 的 test 目标后态不纳入集合。
- **消费点同判据**：`openlogos merge` 写入前执行的 change-lint 准入调用同一判据，本码出现即按既有路径拒绝合并（exit 1，`--format json` 时 stderr 错误信封码 `MERGE_ADMISSION_REJECTED`），不写合并目标与 `SPEC_MERGED`。
- **排序**：沿用 §3.15 的 path 字典序 → 源位置出现序 → code → message 全序。
- **零漂移**：没有越界 delta 的提案，同一输入、同一项目状态下 `change-lint --format json` 信封的 `command` 与 `data` 与本子节引入前一致；跨版本比较整个信封时，顶层 `version`（取自包清单，随升版变化）与 `timestamp` 一并归一化后比较。发布身份由安装态 smoke 的版本断言单独核对（delta-r1 F4）。
