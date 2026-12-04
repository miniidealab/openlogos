## ADDED — OpenLogos 0.16.41 jest 与 JUnit 入口安装态 smoke（SMOKE-core-441～445）

> 这组用例验证本提案 test-runners-jest-junit 已在本机全局安装态中以 0.16.41 的身份生效（功能规格 §2.122；需求 AC-TEST-RUNNERS-13）。完整行为已由仓库内 S13「按清单选文件：jest 与 JUnit 测试」（UT-S13-458～469、ST-S13-94～98）覆盖；这里只在安装态重复用户最直接感知的路径：全局包内的规范与技能带上新模板；按这些模板接入的 jest、Maven、Gradle 项目经全局 CLI 的 `openlogos select-tests` 按清单收窄。
>
> **模板来源**：每条行为用例都从**全局包内**的 `spec/test-results.md`「按清单选文件的测试入口：jest 与 JUnit（test-runners-jest-junit）」各小节的代码块中逐字取出模板，只替换入口开头的项目配置常量；入口经 `PATH` 上的全局 `openlogos` 调用 `select-tests`。
>
> **夹具 `JP`**（jest 项目）：每条用例在各自的 `mktemp -d` 一次性项目内执行；jest 取自本仓 `cli/node_modules`（只读链接，不在项目里安装）；`logos/logos.config.json` 的 `sourceRoots.test` 为 `["tests"]`；`tests/a.test.js` 含分组 `UT-S01-01 分组`（用例 `UT-S01-01 …`、`UT-S01-02 …`）与无编号用例，`tests/b.test.js` 在模块加载时记录 `load-b` 并含 `UT-S02-01 …`；每条用例执行时向项目外的记录文件追加自己的编号；reporter 为 TypeScript 模板。
>
> **夹具 `JM`**（Maven）与 **`JG`**（Gradle）：一次性项目，`sourceRoots.test` 为 `["src/test/java"]`，按「JUnit 的接法」放入三个类、两个注册文件并补齐依赖（JUnit 版本经 `junit-bom` 固定，Maven 离线优先）；`demo.ATest` 含 `@BeforeAll`、`UT_S01_01_plain`、`@RepeatedTest(2) UT_S01_02_repeated` 与无编号方法；`JM` 另有被 surefire `excludes` 排除的 `demo.RemoteServiceTest`（`UT_S01_03_remote`）；`JG` 另有 JUnit 4 的 `demo.LegacyTest`（`UT_S02_01_legacy`）与 `junit-vintage-engine`，原测试命令为 `gradle test --rerun`。每个方法执行时向项目外的记录文件追加自己的编号。
>
> **版本**：runner 中把目标版本写成唯一的常量 `APPROVED_VERSION = '0.16.41'`，SMOKE-core-441 同时断言它与全局 `--version`、部署回执的 `candidate_version`、源码候选版本（`cli/src/lib/local-release-candidate.ts`）四者相等。只有关系式相等而版本不是 `0.16.41` 判 fail。
>
> runner 对全局安装态**只读**，不做安装或卸载。缺少 `java`、`mvn` 或 `gradle` 时，对应用例判 fail 并写明缺少的命令（本机测试环境已具备）。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-441 | 安装态版本、制品身份与随包模板 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 读取全局包内 `asset-manifest.json` 并以包内校验器重算；③ 读取全局包内 `spec/test-results.md` 与 `skills/code-implementor/SKILL.md` | ① `--version` 等于 `0.16.41`，并等于回执 `candidate_version` 与源码候选版本；回执 `entry_realpath` 为非空绝对路径且等于入口 realpath；② 校验器不报不一致；③ 规范含「按清单选文件的测试入口：jest 与 JUnit（test-runners-jest-junit）」一节，其中 jest 入口、jest 测试环境、Java 结果监听器、Java 发现后过滤器、Java 清单解析、Maven / Gradle 入口六个代码块与本仓同名小节逐字相同；技能第四步含 jest 与 Maven / Gradle 的入口指引 | 停止后续完成流程，保留证据，按部署方案回退或回流修复 |
| SMOKE-core-442 | jest 项目经全局 CLI 按清单收窄 | 夹具 `JP` | 经入口依次以清单 `["UT-S01-02"]`、`[]` 运行 | ① 调用记录只有 UT-S01-02（分组名带编号的 UT-S01-01 未执行，`load-b` 未出现），结果文件恰为一行 UT-S01-02；② jest 未启动，结果文件为零行，入口以 0 退出 | 同上 |
| SMOKE-core-443 | Maven 项目经全局 CLI 按清单收窄，以 POM 的排除规则为上界 | 夹具 `JM` | 经入口依次以清单 `["UT-S01-01"]`、`["UT-S01-02"]`、`["UT-S01-03"]` 运行 | ① UT-S01-01 执行一次，UT-S01-02 方法体未执行，结果恰为一行 UT-S01-01；② UT-S01-02 方法体执行两次，结果恰为一行 UT-S01-02 `pass`；③ `RemoteServiceTest` 的方法体从未执行，结果文件为零行 | 同上 |
| SMOKE-core-444 | Gradle 项目同一工作区连续三轮，JUnit 4 经 Vintage | 夹具 `JG` | 同一工作区、不清理构建目录，经入口依次以清单 `["UT-S01-01"]`、`["UT-S01-02"]`、`["UT-S01-02"]`、`["UT-S02-01"]` 运行 | 每一轮的调用记录与结果文件都是本轮的：UT-S01-01 一次；UT-S01-02 两次（两轮相同）；UT-S02-01（JUnit 4）一次；每轮结果文件恰为对应编号一行 | 同上 |
| SMOKE-core-445 | 拿不准时执行原测试命令 | 夹具 `JP` 与 `JM` | 两个项目各以清单 `["UT-S09-99"]`（源码里找不到）经入口运行 | 两个项目都执行全部用例：`JP` 的调用记录含 UT-S01-01、UT-S01-02、UT-S02-01 与无编号用例；`JM` 的调用记录含 UT-S01-01、两次 UT-S01-02 与无编号方法 | 同上 |

### 二、执行边界

- 全部读写只在一次性项目、项目外临时目录与受控临时目录内进行，结束即删除；Maven 优先离线解析依赖，缺失时可联网下载到本机 Maven 本地仓库，不写本仓。
- **不得**触碰以下对象：本仓活跃提案、本仓 guard 状态（`logos/.openlogos-runtime/`）、本仓配置与 `logos/logos-project.yaml`；本仓 `logos/resources/`（结果账本除外）、本仓 git 分支、tag 与工作区；本机全局 prefix 与用户级配置。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有目标为 `test`（或未指定）且实际执行的结果行，才带 `target_environment="test"`；skip 行不声明 `target_environment`。

### 三、追溯与覆盖

- 需求：AC-TEST-RUNNERS-01～03、06～09、11、13；功能规格：§2.122。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.41 本机测试环境发布（test-runners-jest-junit）」。
- 仓库内对应用例：
  - SMOKE-core-442：ST-S13-94、UT-S13-458、UT-S13-460；
  - SMOKE-core-443：ST-S13-95、UT-S13-466、UT-S13-467；
  - SMOKE-core-444：ST-S13-96、ST-S13-97；
  - SMOKE-core-445：UT-S13-460、UT-S13-467。
