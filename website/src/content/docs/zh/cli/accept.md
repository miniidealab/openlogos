---
title: "openlogos accept"
description: 在冒烟阶段为当前部署记录人工验收结果。只能由人执行。
---

`openlogos accept` 为环境当前运行的部署记录**人工**用例（`[manual]`）的验收结果。环境在 `logos/environments.yaml` 中开启冒烟阶段人工验收（`manual_acceptance.enabled: true`）、[`openlogos smoke`](/zh/cli/smoke) 停在等待人工验收时使用。

## 命令格式

```bash
openlogos accept --env <id|alias> --deploy <deploy_id> --case <ID>[,<ID>…] --result pass|fail [--note <文字>] [--evidence <路径>]… [--format json]
```

在项目根目录下运行，不要求活跃提案。

## 选项

| 选项 | 说明 |
|------|------|
| `--env <id\|alias>` | 目标环境（必填），必须开启 `manual_acceptance.enabled: true`。 |
| `--deploy <deploy_id>` | 待验收清单所对应的部署（必填），必须仍是该环境的当前部署。 |
| `--case <ID>[,<ID>…]` | 人工用例 ID（`UT-` / `ST-` / `SMOKE-`），可逗号分隔、可重复；每个 ID 都必须在待验收清单中。 |
| `--result pass\|fail` | 为所给用例统一记录的结果（必填）。 |
| `--note <文字>` | 随结果保存的说明；`--result fail` 时必填。 |
| `--evidence <路径>` | 证据路径，按原文记录（可重复）。路径不存在只给警告 `accept_evidence_missing`。 |
| `--format json` | 输出结构化 JSON 信封。 |

## 功能说明

- 依次核对：部署身份（`--deploy` 是该环境最近一次部署）、部署已确认（`result=done`）、待验收清单可以确定、每个 `--case` 都在清单中。取得账本锁后按同一顺序复核，再为每个用例向本机部署账本追加一行 `kind=manual` 记录——**整批写入或零写入**。
- 待验收清单 = 相对上一次人工验收通过的部署新增或改动的人工用例（首次开启时为全部人工用例），加上该环境 `manual_acceptance.regression` 中的回归用例。
- 该部署此前已通过冒烟时，原通过结论过期：提案通道会删除 `SMOKE_PASS`，需要重跑 `openlogos smoke --env <id>`。
- 清单中的用例全部记录后重跑 `openlogos smoke`，全部为通过时才判 PASS。

## 只能由人执行

`openlogos accept` 是 **guard 受限命令**：人工验收结果只能由人产生，AI 助手与自动化不得执行它（任何参数形态，含 `--help`）。在 Claude Code 与 Cursor 中由宿主弹出原生审批；Qoder、WorkBuddy、ZCode 一律拒绝。请自己在终端执行——例如在 Claude Code 中输入 `! openlogos accept …`——或在 RunLogos 界面中记录。环境处于 `awaiting-manual-acceptance` 时，`openlogos next` / `status` 会给出命令原文，`--auto` 运行停在这里。

## 示例

```bash
openlogos accept --env staging --deploy 6f1c… --case SMOKE-core-12,SMOKE-core-13 --result pass
openlogos accept --env staging --deploy 6f1c… --case SMOKE-core-14 --result fail --note "缺少导出按钮" --evidence shots/export.png
```

## 错误码

| 错误码 | 原因 |
|--------|------|
| `ENV_REGISTRY_NOT_FOUND` / `ENV_REGISTRY_INVALID` / `ENV_REQUIRED` / `ENV_UNKNOWN` | 登记表或 `--env` 问题 |
| `ACCEPT_ARGS_INVALID` | `--deploy`、`--case` 或 `--result` 缺失或取值非法 |
| `ACCEPT_NOTE_REQUIRED` | `--result fail` 未带非空 `--note` |
| `ACCEPT_NOT_ENABLED` | 目标环境未开启人工验收 |
| `ACCEPT_NO_DEPLOYMENT` | 目标环境没有任何部署记录 |
| `ACCEPT_DEPLOY_CHANGED` | `--deploy` 已不是当前部署 |
| `ACCEPT_DEPLOYMENT_UNCONFIRMED` | 当前部署的结果为 `unknown` / `failed` |
| `ACCEPT_CASE_NOT_PENDING` | 有用例不在待验收清单中，或清单无法确定 |
| `ACCEPT_LEDGER_WRITE_FAILED` | 账本写入（或删除 `SMOKE_PASS`）失败，本次未记录任何结果 |

## 相关命令

- [`smoke`](/zh/cli/smoke) —— 含人工验收的冒烟阶段
- [`env`](/zh/cli/env) —— 环境视图中的 `manual_acceptance.waiting`
- [环境登记表](/zh/specs/environments) —— `manual_acceptance` 与部署账本
