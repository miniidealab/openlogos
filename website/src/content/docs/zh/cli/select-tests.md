---
title: "openlogos select-tests"
description: 输出包含 verify 所要用例的测试文件，供测试入口只加载这些文件。
---

`openlogos select-tests` 是供项目测试入口调用的**只读**命令。verify 只执行部分用例时（例如[分层验收](/zh/cli/layered)或失败用例复跑），会把清单放进 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`；本命令找出包含这些用例 ID 的测试文件，入口据此只启动这些文件，而不是整套测试。

## 命令格式

```bash
openlogos select-tests --include <glob> [--include <glob> …] [--exclude <glob> …] [--format json]
```

## 选项

| 选项 | 说明 |
|------|------|
| `--include <glob>` | 候选测试文件（可重复；要收窄就必须给出） |
| `--exclude <glob>` | 排除的文件（可重复；优先于 `--include`） |
| `--format json` | 以 JSON 输出（测试入口应读取这一形式） |

## 功能说明

- 清单只从 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 读取，没有传清单的参数。手工调试：`OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS='["UT-S01-01"]' openlogos select-tests --include '*.test.ts' --format json`。
- 在 `sourceRoots.test` 下匹配 `--include`、不匹配 `--exclude` 的文件中，按连字符（`UT-S01-01`）与下划线（`UT_S01_01`）两种写法查找每个 ID。输出路径相对于执行命令时的当前目录。
- 拿不准就不收窄：返回 `narrowed: false` 与 `reason`（`no_eligible_list`、`project_not_found`、`include_missing`、`test_roots_unavailable`、`file_unreadable`、`ids_not_found`），入口执行原测试命令。空清单（`[]`）表示本轮执行零条：`narrowed: true`、`files: []`。
- 收窄与否退出码都是 0；只有用法错误为 2。

```json
{ "command": "select-tests", "data": { "narrowed": true, "reason": null, "detail": null, "eligible_ids": ["UT-S01-01"], "files": ["tests/test_init.py"], "missing_ids": [] } }
```

## 测试入口

[测试结果规范](/zh/specs/test-results)给出 **vitest**、**pytest**、**jest**（`--runTestsByPath`）与 **JUnit** 5（以及经 Vintage 运行的 JUnit 4，Maven / Gradle）的入口模板。入口读取 JSON（不要把文本输出拼进 shell 命令），把选中路径交给测试框架，并筛掉这些文件里清单外的用例。code-implementor Skill 负责生成入口，并把 verify 的测试命令指向它。

## 相关

- [`layered`](/zh/cli/layered) —— 分层验收与 `plan.eligible_test_ids`
- [`verify`](/zh/cli/verify) —— 设置 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`
