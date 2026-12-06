# 实现任务

## [delta] 规格变更
- [x] 产出 delta 文件到 `deltas/test/core-S08-test-cases.md` — 修改「sync 托管区块重渲染与事后检查接线测试用例」中 ST-S08-41 行：补写候选 tarball 由隔离副本真实 `npm pack` 生成，副本含 prepack 与随包资产生成步骤读取的仓库根输入（含 `scripts/build-plugin-skills.sh`），其余断言不变
- [x] 产出 delta 文件到 `deltas/test/core-S19-test-cases.md` — 修改「S19 OpenLogos 0.14.1 本地全局 patch 候选测试用例」中 ST-S19-15 行的前置条件：补写同一条隔离副本构建输入要求，其余不变

## [code] 代码实现

- [x] 单切片：隔离打包副本补齐构建输入，两条原失败用例转绿——在 cli/test/ 下新增共用的隔离候选源码副本搭建函数（不 import vitest）：复制 cli/（排除 node_modules、skills、spec 与各插件模板等生成目录及 .tgz）、仓库根 skills、spec、plugin-opencode、plugin-codex、plugin、plugin-zcode、plugin-qoder、plugin-workbuddy、plugin-cursor，并按已合并规格加入 prepack / 随包资产生成步骤（cli/scripts/build-bundled-assets.mjs）读取的 scripts/build-plugin-skills.sh，cli/node_modules 以符号链接接入；cli/test/s08-gitignore-sync.test.ts（ST-S08-41）与 cli/test/s19-release-0-14-1.test.ts 的 createCandidateTarball（ST-S19-15）改为调用该函数，两条用例的断言、evidence 与既有 reporter 写入 test-results.jsonl 不变；不改 build-bundled-assets.mjs、prepack、随包清单，不升版。实际执行两个测试文件，ST-S08-41、ST-S19-15 及文件内其余用例全部通过。删后续自检：六维评分 1（2～5 个文件、单一路径、无契约变化、2 条用例、易回滚、原因明确），不是大任务，单片；本片无后续片，删后续即本身，可独立过 checkpoint，做完即可观察到两条原失败用例通过（覆盖 ST-S08-41、ST-S19-15）