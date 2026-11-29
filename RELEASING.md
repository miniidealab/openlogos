# 发布流程规范

> 版本：0.1.0

本文档定义 OpenLogos 的版本发布流程，包括版本号规则、tag 驱动发布链路、发布前检查清单和版本同步要求。

## 版本号规则

遵循语义化版本（Semantic Versioning）：

| 类型 | 格式 | 触发条件 |
|------|------|---------|
| Major | `x.0.0` | 破坏性变更，不向后兼容 |
| Minor | `x.y.0` | 新增功能，向后兼容 |
| Patch | `x.y.z` | Bug 修复，向后兼容 |

## 需要同步版本号的组件

| 组件 | 文件 | 说明 |
|------|------|------|
| CLI（npm 包） | `cli/package.json` | 主版本，用户通过 npm 安装 |
| Claude Code 插件 | `plugin/.claude-plugin/plugin.json` | 必须与 CLI 版本号保持一致 |
| CHANGELOG | `CHANGELOG.md` | 记录每个版本的变更内容，并作为 GitHub Release 说明来源 |
| Git tag | `vX.Y.Z` | 发布入口，推送后触发 npm publish 和 GitHub Release |

**版本同步规则：每次 CLI 发版时，`cli/package.json`、`plugin/.claude-plugin/plugin.json`、`CHANGELOG.md` 对应版本章节和 `git tag vX.Y.Z` 必须保持一致。**

原因：Claude Code 插件通过版本号判断是否需要更新。版本号不变，用户不会拉取到新的 Skill 文档、hook 脚本等插件内容。

## 发布前检查清单

AI 辅助发布时，必须按以下顺序执行（与部署方案「本仓 prod 发布（release-gate-and-shared-coverage）」一致；prod 写有 `require_release_pass: true`，部署前要求发布级验收通过）：

```
1. 发布准备：确认所有变更提案已归档（logos/.openlogos-guard 不存在）；
   执行 node scripts/release-gate.mjs apply 与 node scripts/release-gate.mjs preflight（preflight 失败时先升级全局 CLI，不继续）
2. 更新 cli/package.json、plugin/.claude-plugin/plugin.json 版本号与 CHANGELOG.md，提交；
   取得完整 SHA（git rev-parse HEAD），此后不再改动工作区
3. 发布级验收：在该 SHA、工作区干净时执行 openlogos verify --release，须 Gate PASS
   （pretest 据 OPENLOGOS_VERIFY_LEVEL=release 先按锁文件 npm ci）
4. 过门：openlogos deploy --env prod --channel version --ref <SHA>，得到 awaiting-agent 与 deploy_id，
   核对未决记录的 ref_requested 等于该 SHA（DEPLOY_RELEASE_UNVERIFIED 时回到第 3 步，不得改配置、换版本或改用 deploy-done）
5. 打 tag：node scripts/release-gate.mjs tag --commit <SHA> --tag vX.Y.Z（在同一 SHA 上创建注释 tag，嵌入发布级运行记录）
6. 推送 tag（人类确认点）：git push origin vX.Y.Z；GitHub Actions 在 npm publish 之前执行 release-gate.mjs check-tag，
   不合格时不发布
7. 记账：npm 发布、Windows 双源就绪检查、GitHub Release 与官网分发全部成功后，
   执行 openlogos deploy --env prod --complete <deploy_id> --result done
```

CI 失败时按 npm 的实际发布结果处理：

- **确认版本未发布**（含 check-tag 失败）：`openlogos deploy --env prod --complete <deploy_id> --result failed`；保留原 tag 与失败记录，不删除、不复用，以新 patch 版本从第 2 步重新开始。
- **确认已发布、只是下游失败**（Windows 验证、GitHub Release 或官网分发）：不结束本次部署；保留原 tag、SHA 与冻结制品，重试同一次工作流中失败的任务（不重新 npm publish），全部成功后以同一 deploy_id 记 done。
- **发布结果未知**：不结束部署、不开新 patch，先按 registry 与来源证明核验确认状态，再归入上面两种之一。

只改官网的发布：同样完成第 1～4 步（对该 SHA 取得发布级 PASS 并过门），再执行 `node scripts/release-gate.mjs deploy-website --commit <SHA>`（`website` 的 `npm run deploy` 调用同一命令，从该 SHA 的隔离检出构建上传），结束后按实际结果以 `--complete <deploy_id> --result done|failed` 关闭未决记录。

`git tag vX.Y.Z` 是发布入口；`npm publish` 和 GitHub Release 由 CI 自动执行。AI 不得手动跳过 tag 链路直接执行发布，也不得以轻量 tag 或手写的 tag 说明代替 `release-gate.mjs tag`。

## 官网同步说明

每次发布前，除了 CLI 包与插件版本号之外，还应同步检查并更新官网与文档入口中的过期表述，包括但不限于：

- `website/src/content/docs/cli/index.md` 中的版本示例与命令总数
- `website/src/content/docs/cli/init.md` 中的 AI 工具选择选项与安装说明
- `website/src/content/docs/cli/sync.md` / `launch.md` 中的行为说明
- `website/src/content/docs/getting-started/index.md` 与 `quick-start.mdx` 中的入门文案
- 根目录 `README.md` / `README.en.md` 中的安装与版本说明

## 发布说明来源

GitHub Release 的说明必须来自 `CHANGELOG.md` 中对应版本的章节正文，不得手工另写一套与变更记录不一致的内容。

## commit message 规范

| 场景 | 格式 |
|------|------|
| 版本升级 | `improve: 升级 CLI 版本到 x.y.z` |
| 规格文档合并 | `docs({slug}): merge spec deltas` |
| 代码实现 | `feat/fix({slug}): implement changes` |
| 提案归档 | `chore({slug}): archive change proposal` |
