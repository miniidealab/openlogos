---
title: "openlogos layered"
description: 分层验收——查看、开启或关闭只执行相关用例的提案级验收。
---

开启**分层验收**后，提案级 [`openlogos verify`](/zh/cli/verify) 不再执行全部用例，只执行本提案用例与主链路用例（完整档另加受影响场景的用例）；全量回归交给发布级验收 [`openlogos verify --release`](/zh/cli/verify#发布级验收)。缺省关闭（`logos/logos.config.json` 的 `verify.layered.enabled`）。

## 命令格式

```bash
openlogos layered status [--format json]
openlogos layered enable [--lite] [--format json]
openlogos layered disable [--format json]
```

在项目根目录下运行。

## 两个档位

| 档位 | 开启方式 | 提案级验收执行 |
|------|----------|----------------|
| 简易档 | `openlogos layered enable --lite` | 本提案用例与主链路用例，不评估受影响场景 |
| 完整档 | `openlogos layered enable` | 另加有 delta 的受影响场景（以及声明覆盖了改动共享路径的场景）的用例 |

- **主链路用例**写在测试用例文档的 `## 主链路用例`（英文 `## Main Path Cases`）小节：坏了就等于产品不可用的用例，上限为 `verify.layered.main_path_max`（缺省 50）。
- **受影响场景**写在提案的「受影响场景」段（见 [`change`](/zh/cli/change)）。完整档下该段缺失或无效、或提案起点不可用时，提案级验收在执行测试之前判 FAIL（`layered_declaration_unusable`、`layered_base_ref_unavailable`）；说不清波及范围时声明 `shared_change: true`。
- 没有活跃提案或声明 `shared_change: true` 时仍执行全量。验收集合为空判 FAIL（`layered_set_empty`）。
- 用例清单经 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 交给测试入口，入口按清单收窄才真正省时，见 [`select-tests`](/zh/cli/select-tests)。

## `layered status`

`openlogos layered status` 是**只读自检**：生效配置与档位、主链路小节、上一次提案级验收是否收窄，以及就绪问题清单（阻塞项与提示）。不执行测试，不写任何文件。

`--format json` 的 `data.plan` 预览此刻运行提案级 verify 将执行的用例（`plan.eligible_test_ids`；多切片提案只含当前切片）；`plan.gate_block` 给出 verify 会在执行前判 FAIL 的原因，没有时为 `null`。`data.release_debt` 列出当前代码线上、本平台尚未被发布级 PASS 覆盖的提案。

分层开启后，交付前自测只运行 `plan.eligible_test_ids` 对应的测试，不要自跑全量，也不要为取得清单运行 `openlogos verify`。

## `layered enable` / `layered disable`

两条命令只写 `verify.layered.enabled` 与档位，配置的其他内容不变。配置或主链路小节有阻塞问题时 `enable` 以 `LAYERED_NOT_READY` 拒绝；项目未用当前 CLI 执行过 `openlogos sync` 时两者都以 `LAYERED_SYNC_REQUIRED` 拒绝。`openlogos layered disable` 后提案级验收恢复为项目原有范围（配置了按模块限定范围的项目仍按模块执行）。

开关分层验收**需要宿主审批**：在 Claude Code 与 Cursor 中由宿主对这一次命令弹出原生审批；Qoder、WorkBuddy、ZCode、Codex、OpenCode 等宿主中会被拒绝，请在终端自行执行。对话中的口头同意不能代替审批。`layered status` 不受限。

## 相关

- [`verify`](/zh/cli/verify) —— 提案级与发布级验收
- [`select-tests`](/zh/cli/select-tests) —— 让测试入口只加载清单中的文件
- [`status`](/zh/cli/status) —— 分层开启时显示全量回归提醒
