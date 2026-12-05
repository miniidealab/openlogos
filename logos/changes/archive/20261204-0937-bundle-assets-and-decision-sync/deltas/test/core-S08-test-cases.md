## ADDED — 随包资产生成步骤测试用例（bundle-assets-and-decision-sync）

> 覆盖功能规格 §2.127.4、§2.127.5；Team openlogos #31；提案决策 C01、C04、C07、C08。测试代码写入 OpenLogos reporter，`scenario_id="S08"`。
>
> **夹具 BA**：在 `mktemp -d` 一次性目录中复制本仓构建所需的最小布局，包括：
> - `cli/`：`package.json`、`scripts/`、`dist/`，`node_modules` 以链接复用；
> - `plugin/`、`skills/`、`scripts/build-plugin-skills.sh`，以及随包清单登记的其余源文件。
>
> 全部写入只在夹具目录内进行，不改本仓文件。「写入模式」指 `OPENLOGOS_BUNDLED_ASSETS_MODE`、`CI`、`OPENLOGOS_SANDBOX_RUN`、`OPENLOGOS_VERIFY_LEVEL` 都不存在；「校验模式」指 `OPENLOGOS_BUNDLED_ASSETS_MODE=check`，或后三者之一存在。子进程环境显式删除或设置这四个变量，不继承宿主值；`OPENLOGOS_SANDBOX_RUN` 的变量名从 `cli/src/lib/sandbox-reuse.ts` 导出的 `RUN_TAG_ENV` 读取，不在测试中手写。
>
> **插件副本的对照源**按生成脚本的规则确定（功能规格 §2.127.4「插件副本的来源规则」）：默认英文，有 `SKILL.en.md` 取它，否则取 `SKILL.md`。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| UT-S08-102 | 常用自测入口自动重建派生文件（写入模式） | 夹具 BA，写入模式；先修改 deployment-designer 实际参与生成的源文件（按对照源规则确定）正文与 `plugin/bin/guard-check` 一行注释，派生文件保持旧内容 | 以 `cli/test/global-setup.ts` 的编译步骤（`tsc` 后调用 `cli/scripts/build-bundled-assets.mjs`）执行一次，不手工运行任何生成器 | `plugin/skills/deployment-designer/SKILL.md` 等于生成脚本输出；`cli/asset-manifest.json` 中 `skills/deployment-designer/SKILL.md`、`claude-plugin-template/skills/deployment-designer/SKILL.md`、`claude-plugin-template/bin/guard-check` 的 `sha256` 等于各自当前文件，`payloadHash` 已重算；再执行一次时派生文件字节不变（幂等） |
| UT-S08-103 | 校验模式只比对、不一致即失败 | 夹具 BA，同 UT-S08-102 的「源已改、派生仍旧」状态；分四臂：① `CI=1`；② 只设 `RUN_TAG_ENV`（值为任意运行标识）；③ `OPENLOGOS_VERIFY_LEVEL=release`；④ **按入库声明生成的验收预跑入口**（delta-r3 F1、delta-r4 F1）：夹具 BA 复制入库的 `scripts/repo-release-policy.json` 与 `scripts/release-gate.mjs`，不带本机 `logos/logos.config.json`，在夹具中执行 `node scripts/release-gate.mjs apply` 生成本机配置；读取生成的 `verify.pre_run_command`，断言它在 `npm test` 之前显式设置 `OPENLOGOS_BUNDLED_ASSETS_MODE=check`；再清除 `CI`、`RUN_TAG_ENV`、`OPENLOGOS_VERIFY_LEVEL`、`OPENLOGOS_BUNDLED_ASSETS_MODE` 四个变量，模拟一次性沙箱（不注入运行标识）中的执行环境，**从夹具仓库根**以宿主默认 shell（`spawn` 的 `shell: true`，与 verify 文本执行分支相同；Windows 为 `cmd.exe`）原样执行该命令，只在末尾追加夹具内一个总是通过的探针测试文件路径作为附加参数（vitest 的全局准备步骤——编译与资产步骤——照常先运行） | ① ② ③ 执行 `node cli/scripts/build-bundled-assets.mjs`；④ 见前置条件，分「派生文件一致」与「派生文件过期」两次执行 | 四臂在派生文件过期时都以非零退出；输出列出不一致的派生文件（含 `plugin/skills/deployment-designer/SKILL.md` 与 `cli/asset-manifest.json`）与修复命令 `cd cli && npm run build`；派生文件字节不变。派生文件一致时四臂都以 0 退出。臂 ④ 两次执行都核对派生文件字节不变：一致时退出 0，过期时非零退出并点名过期文件——证明干净检出按声明生成的入口在一次性沙箱、三个标识都缺失时，仍因预跑命令的显式选择进入校验模式 |
| UT-S08-110 | 跨 shell 的验收预跑入口（delta-r5 F1） | 读取入库声明 `scripts/repo-release-policy.json` 与 `cli/scripts/test-with-assets-check.mjs` | ① 检查声明的 `verify.pre_run_command`；② 以 `cmd.exe /d /s /c` 解析规则与 POSIX `sh -c` 规则各做一次词法检查；③ 在夹具中执行包装脚本并传入 `-- <探针测试文件>`，同时以环境变量记录子进程实际收到的 `OPENLOGOS_BUNDLED_ASSETS_MODE` | ① 命令等于 `cd cli && node scripts/test-with-assets-check.mjs`，不含任何 `NAME=value` 形式的环境赋值前缀，也不含 `bash` / `sh` 调用；② 两种规则下首段都是 `cd cli`、第二段的命令词都是 `node`；③ 子进程收到 `check`，开头的 `--` 被略去，探针文件作为 vitest 参数传入，退出码等于子进程退出码。该用例同时登记进 `test:windows`，在 Windows 回归 job 中以真实 `cmd.exe` 执行 ③ |
| UT-S08-109 | 发布策略声明的测试入口与已有检出的迁移 | 夹具 BA 复制入库的 `scripts/repo-release-policy.json` 与 `scripts/release-gate.mjs`；分四臂：① 无本机 `logos/logos.config.json`；② 本机 `verify.pre_run_command` 为旧默认 `cd cli && npm test`；③ 本机为自定义命令 `cd cli && npm run test:fast`；④ 本机配置没有任何测试命令 | 各臂执行 `node scripts/release-gate.mjs apply`，读取本机配置与输出 | 声明的 `verify.pre_run_command` 为 `cd cli && node scripts/test-with-assets-check.mjs`，`legacy_pre_run_command` 为 `cd cli && npm test`；① ④ 本机配置写入新命令；② 迁移为新命令，输出含「把本仓旧测试入口迁移为显式资产校验入口」；③ 不改写，输出提示手工加入 `OPENLOGOS_BUNDLED_ASSETS_MODE=check`；四臂其余配置字段与本版之前相同 |
| UT-S08-104 | 清单生成器的来源必须显式指定 | 夹具 BA；在 `cli/claude-plugin-template/bin/guard-check` 放一份与 `plugin/bin/guard-check` 内容不同的残留副本 | ① 无参数执行 `build-asset-manifest.mjs`；② `--source repo`；③ `--source package` | ① 非零退出，提示必须指定 `--source`，`asset-manifest.json` 不变；② 成功，`claude-plugin-template/bin/guard-check` 的哈希等于仓库 `plugin/bin/guard-check` 的字节；③ 成功或校验失败，绑定的是残留副本的字节，与 ② 的哈希不同 |
| UT-S08-105 | 全部插件技能副本与生成脚本输出一致 | 本仓当前状态（本提案已一次性重建） | 在临时目录以 `scripts/build-plugin-skills.sh` 重新生成全部副本，与 `plugin/skills/` 逐个比较；另按对照源规则对每个单文件技能核对副本正文；读取 `cli/asset-manifest.json` | `skills/` 下每个技能（含 brownfield-adopter、slice-planner）在 `plugin/skills/` 都有副本，且与生成结果逐字节一致；有 `SKILL.en.md` 的技能（如 change-writer），副本正文等于 `SKILL.en.md` 而不是 `SKILL.md`；清单中登记的插件技能副本 `sha256` 等于当前文件 |
| UT-S08-106 | 生成步骤脚本不使用 Node.js 18 不支持的写法（静态检查） | 读取 `cli/scripts/build-bundled-assets.mjs`、`cli/scripts/build-asset-manifest.mjs`、`cli/scripts/bump-version.mjs` | 检查源码文本 | 三个脚本都不含 `import.meta.dirname` / `import.meta.filename`；脚本目录以 `dirname(fileURLToPath(import.meta.url))` 定位；`cli/package.json` 的 `engines.node` 仍声明 `>=18` |
| UT-S08-107 | Node.js 18 上的普通构建（平台限定） | 环境变量 `OPENLOGOS_NODE18_BIN` 指向可执行的 Node.js 18（`--version` 以 `v18.` 开头）；不满足时写平台跳过（`reason_code: "platform-unavailable"`，`detail` 说明缺少 Node.js 18） | 夹具 BA，写入模式，以该 Node 执行 `cli/scripts/build-bundled-assets.mjs` | 退出码 0；派生文件与 UT-S08-102 的预期一致 |
| UT-S08-108 | 升版入口按仓库字节重算清单，同版本重试幂等 | 夹具 BA；留有与仓库内容不同的 `cli/claude-plugin-template/bin/guard-check` 残留副本；记录当前版本 `X.Y.Z` | ① `node cli/scripts/bump-version.mjs <X.Y.(Z+1)>`；② 手工把 `cli/asset-manifest.json` 中 `claude-plugin-template/bin/guard-check` 的 `sha256` 改成旧值，模拟「版本已写、摘要未重算」的中断；③ 以同一目标版本再执行一次 | ① 成功；清单中 guard-check 的哈希等于仓库 `plugin/bin/guard-check` 的字节（不是残留副本）；② 之后 ③ 成功；版本载体零改写；清单中 guard-check 的哈希被纠正为仓库字节；再执行一次时全部文件字节不变 |

### 场景测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| ST-S08-46 | 端到端：改随包源后照常构建即可通过资产校验 | 夹具 BA，写入模式；修改 change-writer 实际参与默认生成的 `skills/change-writer/SKILL.en.md` 与 `cli/src/i18n.ts` 一处文案；记下 `plugin/skills/change-writer/SKILL.md` 的修改前字节 | ① `cd cli && npm run build`；② 以校验模式再执行 `node cli/scripts/build-bundled-assets.mjs`；③ 把 `plugin/skills/change-writer/SKILL.md` 恢复为修改前的字节，再以校验模式执行 | ① 成功，`dist/i18n.js` 已更新；先核实 `plugin/skills/change-writer/SKILL.md` 的字节**已经变化**且正文含修改后的文案，清单已同步；② 退出码 0（无不一致）；③ 非零退出并点名 `plugin/skills/change-writer/SKILL.md` |

### 自动化与证据要求

- 除 UT-S08-107 外，全部用例自动执行、不限平台。依赖 bash 执行 `scripts/build-plugin-skills.sh`，与既有 UT-S42-17 相同。
- UT-S08-110 在默认 job 中执行全部检查，并登记进 `cli/package.json` 的 `test:windows`，在 Windows 回归 job 中以真实 `cmd.exe` 再执行一次（delta-r5 F1）。
- UT-S08-107 为平台限定用例：适用条件（`OPENLOGOS_NODE18_BIN` 指向 Node.js 18）不成立时写平台跳过，不判失败。
- 写 OpenLogos reporter，测试名含对应 ID。
- 既有 UT-S42-17 保留，校验范围随 UT-S08-105 扩展到全部插件技能副本。
