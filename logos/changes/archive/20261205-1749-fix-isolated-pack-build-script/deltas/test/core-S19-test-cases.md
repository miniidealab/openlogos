## MODIFIED — S19 OpenLogos 0.14.1 本地全局 patch 候选测试用例 > 场景测试

| ID | 描述 | 覆盖 Steps / EX | 前置条件 | 操作序列 | 预期结果 |
|---|---|---|---|---|---|
| ST-S19-15 | 隔离 prefix 完成真实 0.14.1 pack、install、self-check、0.14.0 rollback 与 0.14.1 restore | Step 2→7、Step 11；EX-3.2、EX-5.1、EX-6.1 | CLI 全量测试/构建已通过；临时 npm prefix；固定 0.14.0 回滚 tarball；不使用真实全局 prefix；真实 pack 在隔离源码副本上执行（含 prepack），副本须含 prepack 与随包资产生成步骤（`npm run build` 调用的 `cli/scripts/build-bundled-assets.mjs`）读取的全部仓库根输入——`skills`、`spec` 与各插件目录之外，还有 `scripts/build-plugin-skills.sh`（fix-isolated-pack-build-script） | 执行真实 `npm pack --json` 并记录 SHA；从 tarball 安装到隔离 prefix；新 shell 校验入口/版本/package/plugin/asset/candidate facts；安装 0.14.0 并复核；重新安装同一 0.14.1 tarball 并复核；分别注入版本、路径、hash 和安装失败 | 正常链最终为同一 0.14.1 tarball，两个版本切换均有入口/版本/SHA 证据；每个失败注入均在错误阶段 fail-closed、恢复到明确版本且无混合资产；命令图无公开发布动作，临时目录清理范围受 realpath containment 保护 |
