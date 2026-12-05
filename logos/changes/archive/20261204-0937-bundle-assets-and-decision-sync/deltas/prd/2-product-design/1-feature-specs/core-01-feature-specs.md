## ADDED — 2.127 随包资产自动重建与合并产物入库（bundle-assets-and-decision-sync）

> 来源：Team 需求池 openlogos #31、#32（提案决策 C01～C08）。本节不改变 `openlogos merge` 的合并语义与既有 JSON 字段，只新增规格提交清单、决策计数器对齐与 OpenLogos 自身仓库的随包资产生成步骤。

### 2.127.1 背景

- **随包资产过期（#31）**：
  - 随包清单 `cli/asset-manifest.json` 只在升版脚本中重算；升版后再改随包文件（如 `cli/src/i18n.ts` 编译出的 `dist/i18n.js`、`plugin/bin/guard-check`），清单哈希过期，要到验收时才以「asset hash 不匹配」失败。
  - 插件技能副本 `plugin/skills/*/SKILL.md` 由 `scripts/build-plugin-skills.sh` 手工生成。8 个副本早已与源技能不一致，brownfield-adopter、slice-planner 没有副本；既有用例 UT-S42-17 只校验 deployment-designer、deployment-executor。
- **合并产物未入库（#32）**：
  - `.gitignore` 的 `/logos/resources/*` 排除整个规格目录，合并新写出的文件不会随规格提交入库。D03、D05、D13、D14 四份决策记录与 S41～S46 六份场景文档从未进入版本库。
  - `openlogos merge` 把 `deltas/decisions/` 当普通类别直写，不更新 `logos/logos-project.yaml` 的 `decision_counter.next_id`；本仓计数器停在 13，已落盘到 D16。

### 2.127.2 规格提交清单（`openlogos merge`）

合并成功时，文本输出与 `--format json` 都给出本次的**规格提交清单**（JSON 字段 `commit_paths`，项目根相对路径、升序去重），并给出一条可直接执行的 `git add -f -- <清单>` 提示。

- **清单来源**（只取本次合并实际落盘的结果，不扫描工作区；delta-r2 F2）：
  1. 既有 `targets`：`merged`、`amended`、`drift-restored` 三种写盘结果一律从本次实际写入的 `targets` 开始。`amended` 的 `targets` 已是重修、新增、撤回三类之并集；`drift-restored` 的 `targets` 含按 delta 写回的漂移目标，以及同一次合并新写出的目标；
  2. 本次自动采用的漂移目标（`drift.adopted`，不写入、不在 `targets` 中）；
  3. 内容实际变化的 `logos/logos-project.yaml`（资源索引或决策计数器任一变化）；
  4. 本次已成功落盘的原型产物。
- **既有字段不变**：`targets`、`amend`、`drift` 的语义与取值不变。
- **持久化**：清单与合并结果在同一原子批次落盘——首次合并写入 `SPEC_MERGED` 顶层 `commit_paths`；增量修正与 `--restore-drift` 写入该次 `amendments` 记录的 `commit_paths`。同时持久化逐路径摘要 `commit_digests`（`{ path: sha256 }`，delta-r2 F3）：清单中的合并目标复用合并基线的 `after_sha256`；没有基线摘要的路径（`logos/logos-project.yaml`、增量修正撤回写回的目标、原型产物）按本次落盘的字节计算。
- **重试取回**：`already-merged` 时 `targets` 仍为 `[]`，`commit_paths` 取最近一次成功合并持久化的清单（最后一条带 `commit_paths` 的 `amendments` 记录，没有则取顶层）。旧的 `SPEC_MERGED`（本版之前写出，没有 `commit_paths`）返回 `[]`，不回推。
- **合并后被编辑的提示**：重试取回时，清单中**每个路径**（含项目索引、撤回文件与原型产物）若当前内容的 SHA-256 与持久化的 `commit_digests` 不同（文件已不存在也算），逐项输出「该文件在合并后已被编辑，请核对合并版本」（JSON：`commit_paths_edited`，升序），清单本身不变。没有 `commit_digests` 的路径不判定、不列入。
- **入库约定**：合并完成后的规格提交只按 `commit_paths` 以 `git add -f -- <清单>` 暂存（被 `.gitignore` 排除的新规格文件也入库），再提交规格文档；不执行无路径参数的 `git add -u` / `git add .`，避免把清单外的无关修改或删除带入规格提交（delta-r2 F4）。确需一并提交的其他已跟踪文件（如提案目录内的记录），逐一以 `git add -u -- <path>` 指定。不改 `.gitignore`。`spec/change-management.md` 与 `openlogos init` / `sync` 生成的 AI 指令文件第 5 步同口径。

### 2.127.3 决策计数器对齐

- **计算时机**：合并准备阶段生成 `logos/logos-project.yaml` 新字节（资源索引）时一并计算，不在合并批次提交后另写 YAML。
- **算法**：`next_id = max(当前值, 合并后将落盘的最大 DXX + 1)`。「合并后将落盘」= 已落盘的 `logos/resources/decisions/<module>-DXX-*.md` 加上本次 `deltas/decisions/` 写出的记录。只升不降；当前值缺失时按 1 计。
- **原子性**：计数器与资源索引合成同一份 YAML 字节，随 `SPEC_MERGED` 同批原子落盘；批次失败时三者同时不变，重试时一并重算。
- **无决策 delta 时**：计数器落后于已落盘最大编号时随该次合并一并前移；不落后时 YAML 不因计数器变化。
- **写法**：复用 `cli/src/lib/decision-record.ts` 的计数器原地更新逻辑（块存在则原地替换、缺字段则插入），不接入 `applyDecisionRecords` 的 journal 事务，决策编号仍由 delta 文件名给出。
- 增量修正路径同样对齐。

### 2.127.4 随包资产生成步骤（OpenLogos 自身仓库）

- **唯一生成步骤**：新增 `cli/scripts/build-bundled-assets.mjs`，依次执行：
  1. `scripts/build-plugin-skills.sh`，重建全部插件技能副本；
  2. `cli/scripts/build-asset-manifest.mjs --source repo`，重算随包清单。
- **调用入口**：开发构建 `npm run build` 与测试编译（`cli/test/global-setup.ts`，`npm test` 与 `openlogos verify` 的 `pre_run_command` 都经过它）在 `tsc` 之后都调用该步骤。
- **两种模式**：
  - **写入模式**（本地开发默认）：直接覆盖与生成结果不同的派生文件。
  - **校验模式**：只比对、不写入。触发条件，任一成立即进入：
    - 环境变量 `OPENLOGOS_BUNDLED_ASSETS_MODE=check`。这是验收入口的**显式选择**（delta-r3 F1）：本仓验收的预跑命令改为 `cd cli && node scripts/test-with-assets-check.mjs`，由命令本身携带，不依赖验收走的是持久沙箱、一次性沙箱（含 busy-fallback 与关闭复用）还是不隔离运行，也不依赖宿主是否设置其他变量。
      - **跨 shell 的启动方式**（delta-r5 F1）：verify 以宿主默认 shell 执行预跑命令（Windows 为 `cmd.exe`），`VAR=value 命令` 这类 POSIX 环境赋值前缀在 `cmd.exe` 中无法执行。因此入库命令只用各 shell 都支持的 `cd cli && node <脚本>` 形式；由新增的包装脚本 `cli/scripts/test-with-assets-check.mjs` 在 Node 内设置 `OPENLOGOS_BUNDLED_ASSETS_MODE=check`，再以 `process.execPath` 启动 `cli/node_modules/vitest/vitest.mjs run`（与 `npm test` 的 `vitest run` 等价），透传附加参数（开头的 `--` 略去），以子进程的退出码退出。外层命令不依赖 Bash，也不依赖 npm 在 Windows 上的 `.cmd` 解析；
      - **入库来源**（delta-r4 F1）：本机 `logos/logos.config.json` 受 `.gitignore` 排除，不入库；已入库的来源是发布策略声明 `scripts/repo-release-policy.json` 的 `verify.pre_run_command`，干净检出由 `node scripts/release-gate.mjs apply` 按它生成本机配置。新命令写进该声明，契约用例 UT-S43-25 的期望随之更新。
      - **已有检出的迁移**：声明新增 `legacy_pre_run_command: "cd cli && npm test"`（沿用声明中 `legacy_shared_paths` 的做法）。`release-gate.mjs apply` 发现本机 `verify.pre_run_command` 恰好等于旧默认值时，迁移为新命令并报告「把本仓旧测试入口迁移为显式资产校验入口」；本机配置为其他自定义命令时不改写，报告提示手工加入 `OPENLOGOS_BUNDLED_ASSETS_MODE=check`；本机配置没有测试命令时按声明补齐新命令。CHANGELOG 接入提示写明已有检出执行一次 `node scripts/release-gate.mjs apply`；
    - 环境变量 `CI` 存在（CI 的 `npm test`）；
    - 附加信号：持久验收沙箱注入的 `OPENLOGOS_SANDBOX_RUN`（`cli/src/lib/sandbox-reuse.ts` 的 `RUN_TAG_ENV`），或发布级验收注入的 `OPENLOGOS_VERIFY_LEVEL`。这两个只是兜底，验收的校验模式以显式选择为准，不能单靠它们。

    `OPENLOGOS_BUNDLED_ASSETS_MODE=write` 显式选择写入模式，仅在以上条件都不成立时生效；其他取值报错退出。派生文件与生成结果不一致时以非零退出，列出不一致的文件，并给出修复命令 `cd cli && npm run build`，避免自动改好后掩盖漏提交。
- **清单生成器的输入来源**：`build-asset-manifest.mjs` 必须显式指定来源，未传参数时报错退出。
  - `--source repo`：只读仓库源文件与本次编译结果，忽略 `cli/claude-plugin-template/` 等打包暂存目录。
  - `--source package`：只读包内暂存副本并校验；在 prepack 复制资产之后使用。
- **调用方迁移**：
  - 生成步骤与 `cli/scripts/bump-version.mjs` 都传 `--source repo`，prepack 传 `--source package`。
  - 升版脚本的同版本重试保持版本载体零改写，但仍以 `--source repo` 重算一次清单，纠正上次在「版本已写、摘要未重算」处中断留下的旧摘要。
- **Node.js 版本**：生成步骤涉及的脚本以 `dirname(fileURLToPath(import.meta.url))` 定位脚本目录，不使用 Node.js 20.11 起才有的 `import.meta.dirname` / `import.meta.filename`；普通构建在 `package.json` 声明的最低版本 Node.js 18 上可运行。
- **一次性补齐**：本提案按生成脚本重建全部插件技能副本（刷新 8 个过期副本、补齐 brownfield-adopter 与 slice-planner），UT-S42-17 的校验范围扩展到全部副本。
- **插件副本的来源规则**（以生成脚本为准，delta-r2 F5）：默认语言为英文，技能目录有 `SKILL.en.md` 时取它，否则取 `SKILL.md`；源文件首行为 `---`（自带头部）时原样复制，否则注入 `name` 与 `description` 头部再接源文件全文；多文件技能（ui-ux-pro-max）整目录复制。所有比对插件副本的校验（UT-S42-17、UT-S08-105、SMOKE-core-458）都按此规则确定应对照的源文件。

### 2.127.5 本仓一次性补齐

- 把 `decision_counter.next_id` 写回 17（D16 + 1），随代码提交。
- 以 `git add -f` 把 D03、D05、D13、D14 四份决策记录与 S41～S46 六份场景文档入库，随代码提交。

### 2.127.6 不做的

- 不改 `.gitignore`：参考资料与验收产物不应入库。
- 不给通用的 `openlogos verify` 加随包资产预检：随包清单只存在于 OpenLogos 自身仓库。
- 不把 `applyDecisionRecords` 的 journal 与取号重排接入 CLI merge。

### 2.127.7 实现与测试位置

| 内容 | 实现 | 测试 |
|---|---|---|
| 规格提交清单与持久化、重试取回 | `cli/src/commands/merge.ts`、`cli/src/lib/merge-direct.ts`、`cli/src/lib/merge-amend.ts` | UT-S09-585～587、UT-S09-590、ST-S09-228 |
| 决策计数器对齐 | `cli/src/lib/merge-direct.ts`（项目元数据字节）、`cli/src/lib/decision-record.ts`（复用） | UT-S09-588、UT-S09-589 |
| 指令文件第 5 步 | `cli/src/commands/init.ts` | UT-S09-591 |
| 随包资产生成步骤 | `cli/scripts/build-bundled-assets.mjs`、`cli/scripts/build-asset-manifest.mjs`、`cli/scripts/bump-version.mjs`、`cli/package.json`、`cli/test/global-setup.ts`、`scripts/repo-release-policy.json`、`scripts/release-gate.mjs`（旧默认测试入口迁移）、`cli/scripts/test-with-assets-check.mjs`（跨 shell 的验收预跑入口） | UT-S08-102～110、ST-S08-46 |
