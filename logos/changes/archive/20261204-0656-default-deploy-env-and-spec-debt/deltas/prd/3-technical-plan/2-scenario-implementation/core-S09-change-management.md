## MODIFIED — 参与方

> **S09 EX 编号规则**（default-deploy-env-and-spec-debt，功能规格 §2.125.5）：S09 的异常编号 EX-9.N 在 `core-S09-change-lifecycle.md` 与 `core-S09-change-management.md` 之间唯一，新编号取两份文档合计最大值 + 1（自 EX-9.80 起）。既有的 EX-9.37～9.50、EX-9.66～9.74 在两份文档中各有一组、不重新编号；引用它们时须写明所在场景文档。

| 别名 | 组件 | 说明 |
|------|------|------|
| U | 用户终端 | 执行 CLI 命令的终端 |
| CLI | openlogos CLI | `cli/src/commands/{change,merge,archive}.ts` |
| FS | 本地文件系统 | 变更提案目录 |
| AI | AI 编程工具 | Cursor / Claude Code（执行 merge-executor Skill） |

---
