## MODIFIED — MODIFY

- 读取主 API + 当前同目标 delta 的 effective view；
- 对已有 endpoint/schema 做兼容修改，对新 endpoint/schema 在同一文件增加；
- 保留未变更 endpoint/schema/operationId 与稳定 ID，遵守守恒/兼容策略；
- 多场景共享一个 OpenAPI 文件时聚合为一份最终态 delta。
- 对 `.yaml|.yml|.json` 目标，输出必须是**整文件最终态**而非片段，首行为 `## MODIFIED — <canonical target>（整文件替换）`；其后 payload 是完整的最终文件。`.yaml` / `.yml` 目标与声明了 `openapi` 的 `.json` 目标，payload 是完整 OpenAPI；没有声明 `openapi` 的 `.json` 目标是普通 JSON，见本文档「S39 delta 模式补充：api 目录下的普通 JSON」。change-writer 不得再包一层 Markdown marker。

## ADDED — S39 delta 模式补充：api 目录下的普通 JSON（fix-change-lint-delta-false-rejects）

> 规则权威见功能规格 §2.119.1。本节修订上文 MODIFY / CREATE 中「payload 必须是 OpenAPI」的条款：该要求只适用于 YAML 目标与声明了 `openapi` 的 JSON 目标。上文与本节不一致处以本节为准。

`logos/resources/api/` 下并不都是 OpenAPI 文档。本机命令（IPC）的 JSON Schema、追溯表这类文件也放在这里。

**怎么区分**

| 目标 | 判定 | 交付内容 |
|---|---|---|
| `.yaml` / `.yml` | 一律 OpenAPI | 完整 OpenAPI，上文 MODIFY / CREATE 的要求全部适用 |
| `.json`，根对象有 `openapi` 字段 | OpenAPI | 同上 |
| `.json`，其余 | 普通 JSON | 完整的最终文件；只需是合法 JSON 且没有重复键 |

只看 `openapi` 字段。不因文件里有 `paths`、`info`、`components` 等字段就按 OpenAPI 处理，也**不要给普通 JSON 补这些字段**。

**普通 JSON 的要求**

- 根可以是对象、数组或标量（布尔 JSON Schema `true` / `false` 也合法）。
- 任意层级没有重复键，包括数组元素内的对象。
- 输出仍是整文件最终态：首行为 `## MODIFIED — <canonical target>（整文件替换）` 或 `## ADDED — <canonical target>（新文件，整文件）`，其后是完整文件，不是片段。控制行之后的字节原样落盘。
- 上文 CREATE 列出的 operationId、鉴权、错误码、兼容策略等完整度要求不适用于普通 JSON；文件自身的内容约定（例如它遵循的 JSON Schema 方言）由设计负责，CLI 不校验。

**不允许的做法**

- 目标文件原本声明了 `openapi` 的，整文件替换的内容必须保留声明——不能用整文件替换把 OpenAPI 文档改成普通 JSON。
- 禁止占位内容与模板骨架（与上文相同）。

**完成检查补充**：交付前确认每个 `.json` 目标属于上表哪一行；普通 JSON 的 delta 不应出现为过检查而加的 `openapi`、`info`、`paths`。
