## ADDED — OpenLogos 0.16.50 外部环境定义安装态 smoke（SMOKE-core-464～465）

> 这组用例验证本提案 external-env-definition 已在本机全局安装态中以 0.16.50 的身份生效。完整行为由仓库内 UT-S41-40～52、ST-S41-09～10、UT-S08-111～114 覆盖；这里只在安装态重复用户最直接感知的路径：
> - 随包规范含 §17，全局 CLI 生成的 AI 指令含外部环境定义硬红线；
> - 全局 CLI 在一次性项目中按外部定义合并环境、不对外部覆盖的环境执行仓库门禁、外部定义损坏时拒绝执行。
>
> **版本**：runner 中把目标版本写成唯一的常量 `APPROVED_VERSION = '0.16.50'`。SMOKE-core-464 断言它与以下三者相等：全局 `--version`、部署回执的 `candidate_version`、源码候选版本（`cli/src/lib/local-release-candidate.ts`）。只有关系式相等而版本不是 `0.16.50` 判 fail。
>
> runner 对全局安装态**只读**，不做安装或卸载。全部写入只在 `mktemp -d` 一次性项目与项目外临时目录内进行，结束即删除。环境变量一律使用 `OPENLOGOS_EED_` 前缀；外部定义只经子进程环境传入，runner 自身进程与本仓不设置 `OPENLOGOS_EXTERNAL_ENVIRONMENTS`。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-464 | 安装态版本、制品身份、随包规范与生成指令 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id，回执 `ref` 等于账本 `ref_requested` | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 从入口 realpath 向上定位包根（含 `package.json` 且 `name` 为 `@miniidealab/openlogos`），读取包根 `asset-manifest.json` 并以包内校验器重算；③ 读取包内 `spec/environments.md`，与部署请求提交（账本 `ref_requested`）中的 `spec/environments.md` 比较；④ 在一次性目录以全局 `openlogos init eed --locale zh` 建立项目、把模块 `lifecycle` 设为 `launched` 后执行全局 `openlogos sync`，读取生成的 CLAUDE.md | ① `--version` 等于 `0.16.50`，并等于回执 `candidate_version` 与源码候选版本；回执 `entry_realpath` 等于入口 realpath；② 包名正确，校验器不报不一致；③ 两者逐字节一致，且含「## 17. 外部环境定义（external-env-definition）」一节；④ 两档授权语义的硬红线列表最后一条逐字等于 `spec/agents-md.md` 规定的 zh 外部环境定义硬红线 | 记录命令、输出与路径；判 fail 并停止其余用例 |
| SMOKE-core-465 | 全局 CLI 按外部定义合并、不执行仓库门禁、损坏时拒绝 | 一次性 git 项目：以全局 `openlogos init eedp --locale zh` 建立；模块置 `launched`；写仓库登记表：`prod`（`tier: prod`、`deploy.mode=script` 指向 `deploy/ok.sh`、`require_release_pass: true`）与可执行脚本 `deploy/ok.sh`，以可执行权限一起登记进初始提交（无活跃提案，部署命令走版本通道）；在项目外写外部定义 A（覆盖 `prod`，`health` 为 `https://prod.example.invalid/healthz`，另含 `staging`）与损坏文件 B（内容 `{`） | ① 不设外部定义：`openlogos deploy --env prod --channel version --ref HEAD --dry-run --format json`；② 以子进程环境设 `OPENLOGOS_EXTERNAL_ENVIRONMENTS=<A 的绝对路径>`：`openlogos env list --format json` 与 `openlogos env show prod --format json`；③ 同 ② 的环境：`openlogos deploy --env prod --channel version --ref HEAD --dry-run --format json`；④ 改指 B：`openlogos env list --format json`；⑤ 读取项目内登记表与 `git status --porcelain` | ① exit 1，错误码 `DEPLOY_RELEASE_UNVERIFIED`（不是 `DEPLOY_REF_REQUIRED`）；② `env list` exit 0，`prod.source=merged`、`staging.source=external`，data 顶层 `external.sha256` 等于 A 的文件摘要；`env show prod` 的 `data.environment.health` 为 A 中的值、`deploy` 为仓库配置（治理字段只在详情中核验，delta-r1 F4）；③ exit 0，预演通过；④ exit 1，错误信封 `error.code=ENV_EXTERNAL_INVALID`；⑤ 登记表字节与操作前相同，工作区无变化 | 同上，另保留一次性项目中的登记表、两份外部定义与六次命令的 stdout / stderr 与退出码 |

### 二、执行边界

- 全部读写只在一次性项目、项目外临时目录与受控临时目录内进行，结束即删除；失败时先把证据写入结果行，再清理。
- **不得**触碰：
  - 本仓活跃提案、本仓 guard 状态（`logos/.openlogos-runtime/`）、本仓配置、本仓登记表与 `logos/logos-project.yaml`；
  - 本仓 `logos/resources/`（结果账本除外）、本仓 `.claude/settings.json`；
  - 本仓 git 分支、tag 与工作区；
  - 本机全局 prefix 与用户级配置。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有实际执行的结果行才带 `target_environment="test"`；skip 行与被前置失败阻断的行不声明 `target_environment`。

### 三、追溯与覆盖

- Team 需求：openlogos #34（第 1 项）；功能规格：§2.130；需求：AC-ENV-EXT-10；场景：S41 EX-41.32、EX-41.34（`core-S41-environment-registry.md`），S08「生成指令中的外部环境定义硬红线」。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.50 本机测试环境发布（external-env-definition）」。
- 仓库内对应用例：SMOKE-core-464 对应 UT-S08-111；SMOKE-core-465 对应 UT-S41-40、UT-S41-41、UT-S41-43、ST-S41-10。

### 四、自动化与证据要求

- runner 为 `scripts/smoke-external-env-definition.js`，由既有 `scripts/run-smoke.js` 按 `smoke-*.js` 发现并执行，显式分派 SMOKE-core-464～465。以下沿用 0.16.49 runner（`scripts/smoke-delta-heading-depth.js`）：
  - 入口探测、包名核验与部署身份核验（回执 ref 与账本 `ref_requested` 一致）；
  - 子进程限时：120 秒，`OPENLOGOS_EED_SMOKE_CHILD_TIMEOUT_MS` 只能缩短；
  - 严格时间判定；
  - 失败证据：命令轨迹（含子进程环境中的外部定义路径），夹具文件副本在清理前写入。
- 子进程环境在 0.16.49 runner 的清理规则之外，另删除继承的 `OPENLOGOS_EXTERNAL_ENVIRONMENTS`，只在 SMOKE-core-465 的 ②～④ 中显式设置。
- 入口判断次序与此前各版安装态 runner 相同：
  1. 宿主指定的 `OPENLOGOS_SMOKE_ENV` 不是 `test` 时，写显式 skip；
  2. 适用窗口为：活跃变更是本提案，或 `OPENLOGOS_EED_SMOKE=1`；
  3. 没有本提案在 test 的成功部署记录时写显式 skip；有记录而回执与候选不符时判 fail。
- 身份用例 SMOKE-core-464 失败时，SMOKE-core-465 不执行，写一条失败记录（不声明目标环境）。
- 两条用例不限平台：只调用全局 CLI 与读取文件；`deploy/ok.sh` 只在 ③ 的预演中被检查、不被执行。
