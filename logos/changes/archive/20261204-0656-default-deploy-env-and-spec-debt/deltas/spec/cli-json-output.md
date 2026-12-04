## ADDED — verify 错误码 `VERIFY_PROPOSAL_BUSY`（default-deploy-env-and-spec-debt）

> 来源：Team 需求池 openlogos #29（决策 C08）。行为自 0.16.36（verify-precheck-not-loop-iter，Team #11）起已存在，本节只补登记；功能规格 §2.125.4。错误 envelope 形态见 §6，错误码表 §6.1 以本节补充。

| 错误码 | 命令 | 触发条件与处置 |
|---|---|---|
| `VERIFY_PROPOSAL_BUSY` | `verify` | 免计次运行（环境预检失败、用例分层错误等 gate.reason 判为不计入修复迭代的运行）须持有模块事务锁（与 branch sync、`merge --amend` 同一把）；在有界等待内拿不到锁时退出。`--format json` 下 stderr 最后一行为通用错误 envelope：`error.code = "VERIFY_PROPOSAL_BUSY"`，`error.details.retryable = true`，`error.details.history` 为本次验收历史记录的元数据；非零退出 |

- **保证**：不写本次的 `VERIFY_PASS` / `VERIFY_FAIL`，不计入活跃提案的修复迭代（`LOOP_ITERS`）。
- **不保证报告原样**：取锁发生在本次预检失败报告写入之后——verify 先为这次失败注册报告渲染器并写入共用的 `logos/resources/verify/acceptance-report.md`，再尝试取得模块事务锁，等锁超时返回 BUSY 时不恢复该文件。因此 BUSY 之后共用验收报告可能已是本次预检的报告，不能当作上一次验收的证据；上一次验收以验收历史与 `VERIFY_PASS` / `VERIFY_FAIL` 标记为准。
- **验收历史**：记一条 `outcome: "aborted"`、`error_code: "VERIFY_PROPOSAL_BUSY"` 的记录（`openlogos history` 可查），不附报告快照；它说明本次运行未形成验收结论，与共用报告文件的内容无关。
- **宿主处置**：按 `retryable: true` 稍后重跑 `openlogos verify`；不得把它当作验收失败或环境预检失败处理。
