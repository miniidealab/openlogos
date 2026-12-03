## MODIFIED — 受限类别不变

- `openlogos layered enable` 的任何参数形态都属于既有类别 `layered-enable`，包括 `--lite` 以及它与 `--format json`、`--help` 的组合；带已删除的 `--proposal-only` 的形态同样属于该类别（CLI 会判为用法错误，guard 不替 CLI 判断用法，layered-two-tier-scope）。不新增类别。
- `openlogos layered disable` 仍为 `layered-disable`；`openlogos layered status` 仍不受限，其输出新增的集合预览与全量回归提醒都是只读内容。
- 独立调用、复合形态、`bash -c` / `eval` 内嵌的判定，以及先于安全白名单与独立调用豁免识别的顺序，都不变。

## MODIFIED — 档位的识别

guard 只为选择提示文字读取命令中的档位参数：

- 在已识别为 `layered-enable` 的独立调用中，按空白切分后的参数里是否有**独立的** `--lite` 判断；与参数顺序无关，`--format json` 等其他参数不影响。
- 自 0.16.40（layered-two-tier-scope）起不再识别 `--proposal-only`：命令中出现它时只按有无 `--lite` 选择提示，由 CLI 报告用法错误。
- `--lite=…`、`--liter` 等不是这个参数的写法不算；这类命令仍是 `layered-enable`，按不带档位参数的提示处理，由 CLI 报告用法错误。
- 档位识别不改变放行、询问或阻断的结论，只改变提示文字。

## MODIFIED — Claude Code 的审批提示

`permission_mode` 为 `default` 或 `acceptEdits` 时照旧输出 `permissionDecision: "ask"`，`permissionDecisionReason` 按下表（0.16.40 起，layered-two-tier-scope 改写简易档的说明并删除 `--proposal-only` 一行）：

| 命令中的档位参数 | `permissionDecisionReason` |
|---|---|
| 有 `--lite` | 「该命令会开启分层验收的简易档（提案级验收将只执行本提案用例与主链路用例，不评估受影响场景；全量回归须在发布前用 openlogos verify --release 完成）（<命令原文>），需要您确认后执行」 |
| 没有 `--lite` | 既有文字不变：「该命令会开启分层验收（提案级验收将只执行本提案、受影响与主链路用例）（<命令原文>），需要您确认后执行」 |

- `layered-disable` 的提示不变。
- 其他权限模式、字段缺失、未知值与非交互运行照旧 exit 2，阻断提示不变。
- 英文提示（`locale` 为 `en` 的项目）与上表逐条对应：
  - `--lite`：`This command turns on the lite tier of layered verification (proposal-level verification will run only this proposal's cases and the main-path cases, without evaluating affected scenarios; full regression must be done before release with openlogos verify --release) (<command>). It runs only after you confirm.`
