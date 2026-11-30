## ADDED — 发布级验收门禁的硬停点（release-gate-and-shared-coverage）

> 来源变更：release-gate-and-shared-coverage（功能规格 §2.116.6；`spec/environments.md` §16.5）。本节补充「变更工作流 → 核心原则（两档模式）→ 无人值守模型」第 3 类硬红线，其余条目不变。

- **硬停点**：目标环境要求发布级验收（`require_release_pass: true`），而请求提交在本机平台上没有有效的发布级 PASS。
  - 触发信号：`openlogos deploy` 以 `DEPLOY_RELEASE_UNVERIFIED` 零执行结束，部署停在「发布级验收未满足」。
  - 任何模式、含 `--auto`，都不越过：没有越过参数，`--force-promote` 不适用。
- **AI 在任何模式下都不得**：
  - 修改 `logos/environments.yaml` 的 `require_release_pass` 来关闭门禁（写了该字段的登记表受 guard 保护）；
  - 换环境或版本、改用手工部署、改用 `deploy-done`（对受门环境以 `DEPLOY_DONE_GATED_ENV` 拒绝）；
  - 伪造或手工编辑验收历史中的发布级运行记录。
- **恢复**：满足门禁只能靠请求提交上的发布级 PASS。执行 `openlogos verify --release` 属于既有第 2 类红线步骤（`verify`）：`--auto` 下由 standing 授权执行，半自动下仍需用户授权。PASS 后宿主重新驱动 `openlogos deploy` 即可继续；不新增恢复机制、flow 节点、门或提案标记。
- 发布级验收本身不是人工结论：与审批（`openlogos approve`）不同，它不要求人来产生，只要求测试在该提交上真实通过。
- 未写 `require_release_pass` 的环境不受本条影响。
