## MODIFIED — sync 托管区块重渲染与事后检查接线测试用例 > 场景测试

| ID | 场景 | 关键断言 |
|---|---|---|
| ST-S08-40 | 真实 sync 重渲染托管区块 | 真实 git 存量夹具（含用户规则的 `.gitignore`、配置 `guard.unversioned=["dist/"]`）执行真实 `openlogos sync`：`git check-ignore` 对 `dist/x` 与 `logos/.openlogos-runtime/x` 返回已忽略；区块外字节不变；再跑一次 sync `.gitignore` 零变化；随后人为破坏区块再 sync，退出码 1、`.gitignore` 字节不变、其他托管资产仍为新版本 |
| ST-S08-41 | 存量项目升级 sync 补齐事后检查接线 | 候选 CLI 来自隔离源码副本上真实 `npm pack`（含 prepack）得到的 tarball：副本须含 prepack 与随包资产生成步骤（`npm run build` 调用的 `cli/scripts/build-bundled-assets.mjs`）读取的全部仓库根输入——`skills`、`spec` 与各插件目录之外，还有 `scripts/build-plugin-skills.sh`；打包在副本内完成、不写本仓工作区（fix-isolated-pack-build-script）。以 0.15.17 形态夹具（Claude + Cursor，含用户自有 hooks 条目）执行真实候选 CLI 的 `openlogos sync`：两份引擎副本在盘且哈希与 manifest 一致；settings.json 三条托管 hook 与 `.cursor/hooks.json` 四个托管事件齐备；Cursor 托管文案已更正；用户条目前后哈希一致；再次 sync 两份配置文件、引擎与 guard-check 字节零变化 |
