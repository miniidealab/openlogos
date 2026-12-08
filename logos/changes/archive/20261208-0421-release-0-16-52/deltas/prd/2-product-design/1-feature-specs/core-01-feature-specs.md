## MODIFIED — 2.116.8 本仓的接入（C02）

本仓 prod 启用本门禁，并把核验装进两条不经过 CLI 的实际发布入口；细节见部署方案「本仓 prod 发布（release-gate-and-shared-coverage）」。

- **配置来源**：`logos/` 不入库，本仓门禁与共享路径清单写在入库的 `scripts/repo-release-policy.json`（prod 的 `deploy`（agent 方式）、`require_release_pass: true`、发布平台 `release_platform`、`verify.layered.shared_paths: []`）。`node scripts/release-gate.mjs apply` 把声明应用到本机 `logos/environments.yaml` 与 `logos/logos.config.json`：先核对两个文件，只有两者都可应用时才写入（任一冲突则两个文件都不改写）；缺失则补齐；已有值冲突时报错退出；从不删除或削弱门禁。唯一的例外是一次性迁移：`shared_paths` 与声明中记录的本仓旧清单（0.16.34 及之前本机使用的 11 项字符串清单）逐项完全相同时，替换为空清单；其他自定义清单仍按冲突报错（delta-r1 F1）。
- **发布准备**：`release-gate.mjs preflight` 核对实际调用的全局 CLI 能识别该字段（`env show prod --format json` 输出 `require_release_pass: true`），否则失败并提示先升级 CLI。
- **固定提交**：版本文件提交后取完整 SHA；在该 SHA、工作区干净时取得发布级 PASS；经 `openlogos deploy --env prod` 过门后进入 `awaiting-agent`。过门有两种合法通道（release-0-16-52 决策 C12）：
  - **版本通道**：没有活跃提案时，执行 `openlogos deploy --env prod --channel version --ref <SHA>`，未决记录的 `channel` 为 `version`、`slug` 为 null。
  - **提案通道**：发布在唯一活跃提案（发布提案）内进行、该提案处于 ready-to-deploy 时，执行 `openlogos deploy --env prod`（缺省即提案通道，HEAD 即该 SHA），未决记录的 `channel` 为 `proposal`、`slug` 为该提案。`--complete --result done` 时由 CLI 为该提案写 `DEPLOY_DONE`，提案随后在提案上下文中执行 smoke 与归档。

  `release-gate.mjs tag --commit <SHA> --tag vX.Y.Z` 读取 prod 未决记录，只受理下列两种：`channel` 为 `version`；或 `channel` 为 `proposal` 且 `slug` 非空、等于 `logos/.openlogos-guard` 的 `activeChange`。两种都要求 `mode` 为 `agent`、`ref_requested` 等于要打 tag 的 SHA、该 SHA 在发布平台上有发布级 PASS，三项核对与通道无关。未决记录缺失或无法解析、通道不是这两种、提案通道时 guard 缺失、无法解析或 `activeChange` 与 `slug` 不一致时，非零退出、不创建 tag，提示写明两种合法通道。通过时在同一 SHA 上创建注释 tag，说明中嵌入该 SHA 的发布级运行记录（`openlogos history show` 的 JSON）；`--complete` 记账时未决记录的 `ref_requested` 须等于 tag 指向的 SHA。

  CI 失败时按 npm 的实际发布结果处理（delta-r1 F4、delta-r2 F4）：
  - 确认版本未发布（含 `check-tag` 失败，以及 `npm publish` 命令本身失败而 registry 确认没有该版本）：以 `--result failed` 结束本次部署，保留原 tag 与失败记录，不删除、不复用；重试按新 patch 版本，从版本文件提交、发布级验收与过门重新开始。
  - 确认已发布但 publish job 未成功（registry 已接受包、客户端未收到成功响应，下游因依赖被跳过）：不结束本次部署，保留未决记录、原 tag 与冻结制品，不重跑 publish，交由人决定后续处置。
  - 确认已发布、只是下游的 Windows 验证或分发失败：不结束本次部署，保留原 tag、SHA 与制品，重试同一版本未完成的验证与分发，不重新发布 npm；全部成功后以同一 `deploy_id` 记账。
  - 发布结果未知：先按既有来源核验流程确认状态。
- **npm 入口**：`publish.yml` 在 `npm publish` 之前执行 `release-gate.mjs check-tag`：从 tag 说明取出运行记录，用本次构建产物中的 `evaluateReleaseCheck` 判定 `github.sha` 在 `release_platform` 上为 PASS；不满足时该步骤失败，后续发布步骤不执行。`check-tag` 只读 tag，与过门通道无关。
- **官网入口**：`website` 的部署脚本改为 `release-gate.mjs deploy-website --commit <SHA>`：先以 `openlogos verify --release --check --commit <SHA>` 核对本机发布级 PASS，再在该 SHA 的隔离检出（`git worktree add --detach`）中安装依赖、构建并上传，工作区中未提交的修改不会进入产物；没有 PASS 时不构建、不上传（delta-r1 F2）。只发布官网时一律经版本通道 `openlogos deploy --env prod --channel version --ref <SHA>` 过门（提案通道只用于 npm、Release 与官网一起发布的完整流程），上传结束后按实际结果以 `--complete <deploy_id> --result done|failed` 关闭未决记录（delta-r1 F3）。
- **证据的性质**：tag 说明中的运行记录用于发现漏跑或跳过发布级验收的发布，不防有意伪造（同 S43「不拦截 AI 直接运行部署脚本」的威胁模型）。提案通道的受理只多核对一项 guard 与未决记录的提案名一致，不改变这一威胁模型。
