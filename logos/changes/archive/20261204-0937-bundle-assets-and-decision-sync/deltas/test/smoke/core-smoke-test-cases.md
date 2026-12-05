## ADDED — OpenLogos 0.16.47 随包资产与合并产物入库安装态 smoke（SMOKE-core-458～459）

> 这组用例验证本提案 bundle-assets-and-decision-sync 已在本机全局安装态中以 0.16.47 的身份生效。完整行为由仓库内 UT-S08-102～108、ST-S08-46、UT-S09-585～591、ST-S09-228 覆盖；这里只在安装态重复用户最直接感知的路径：
> - 随包插件技能副本与源技能一致；
> - 全局 CLI 合并时给出规格提交清单并对齐决策计数器，中断后重试能取回清单。
>
> **版本**：runner 中把目标版本写成唯一的常量 `APPROVED_VERSION = '0.16.47'`。SMOKE-core-458 断言它与以下三者相等：全局 `--version`、部署回执的 `candidate_version`、源码候选版本（`cli/src/lib/local-release-candidate.ts`）。只有关系式相等而版本不是 `0.16.47` 判 fail。
>
> runner 对全局安装态**只读**，不做安装或卸载。全部写入只在 `mktemp -d` 一次性项目与项目外临时目录内进行，结束即删除。环境变量一律使用 `OPENLOGOS_BAD_` 前缀。

### 一、冒烟测试用例补充

| ID | 描述 | 前置条件 | 操作序列 | 预期结果 | 失败处置 |
|---|---|---|---|---|---|
| SMOKE-core-458 | 安装态版本、制品身份与随包内容 | 本机全局已安装本次候选；部署账本中有本提案在 test 的成功部署记录，本机回执与之同一 deploy_id | ① 读取 `command -v openlogos`、入口 realpath、`openlogos --version`；② 从入口 realpath 向上定位包根（含 `package.json` 且 `name` 为 `@miniidealab/openlogos`），读取包根 `asset-manifest.json` 并以包内校验器重算；③ 对包内 `skills/` 下每个技能，按生成脚本的规则确定对照源（功能规格 §2.127.4「插件副本的来源规则」：默认英文，有 `SKILL.en.md` 取它，否则取 `SKILL.md`；多文件技能整目录对照），与 `claude-plugin-template/skills/<技能>/SKILL.md` 比较；④ 读取包内 `spec/cli-json-output.md` | ① `--version` 等于 `0.16.47`，并等于回执 `candidate_version` 与源码候选版本；回执 `entry_realpath` 为非空绝对路径且等于入口 realpath；② 校验器不报不一致；③ 每个技能都有插件副本（含 brownfield-adopter、slice-planner）。对照源自带头部（首行为 `---`）时副本与对照源逐字节一致，否则副本 = 注入的 `name` / `description` 头部 + 空行 + 对照源全文；有 `SKILL.en.md` 的技能（如 change-writer）对照的是 `SKILL.en.md`；④ 含「openlogos merge 规格提交清单」一节与 `commit_paths` | 记录命令、输出与路径；判 fail 并停止其余用例 |
| SMOKE-core-459 | 全局 CLI 合并给出规格提交清单并对齐计数器 | 一次性 git 项目：以全局 `openlogos init bad --locale zh --ai-tool claude-code` 建立；直接把 `logos/logos-project.yaml` 的 `lifecycle` 设为 `launched`、`decision_counter.next_id` 设为 1；`.gitignore` 含 `/logos/resources/*`；写入已落盘的 `logos/resources/decisions/core-D01-a.md`、`core-D02-b.md` 并 `git add -f`；建测试规格登记 `UT-S01-01` 后初始提交 | ① `openlogos change bad-demo`，补齐提案（不部署），写一份决策记录 delta `deltas/decisions/core-D03-c.md`（ADDED）与对应 tasks 条目；② `openlogos merge bad-demo --format json`，不暂存；③ 再执行 `openlogos merge bad-demo --format json`；④ 按 ③ 的 `commit_paths` 执行 `git add -f`，读取暂存区；⑤ 读取 `logos/logos-project.yaml` 与 `SPEC_MERGED` | ② `result="merged"`，`commit_paths` 含 `logos/resources/decisions/core-D03-c.md` 与 `logos/logos-project.yaml`；③ `result="already-merged"`、`targets=[]`，`commit_paths` 与 ② 相同；④ 暂存区含 `core-D03-c.md`；⑤ `decision_counter.next_id` 为 4，`SPEC_MERGED` 顶层 `commit_paths` 与 ② 相同 | 同上，另保留一次性项目中的 `SPEC_MERGED`、`logos-project.yaml` 与两次 merge 输出副本 |

### 二、执行边界

- 全部读写只在一次性项目、项目外临时目录与受控临时目录内进行，结束即删除；失败时先把证据写入结果行，再清理。
- **不得**触碰：
  - 本仓活跃提案、本仓 guard 状态（`logos/.openlogos-runtime/`）、本仓配置、本仓登记表与 `logos/logos-project.yaml`；
  - 本仓 `logos/resources/`（结果账本除外）、本仓 `.claude/settings.json`；
  - 本仓 git 分支、tag 与工作区；
  - 本机全局 prefix 与用户级配置。
- 结果写入本仓 `logos/resources/verify/smoke-results.jsonl`。只有实际执行的结果行才带 `target_environment="test"`；skip 行与被前置失败阻断的行不声明 `target_environment`。

### 三、追溯与覆盖

- Team 需求：openlogos #31、#32；功能规格：§2.127；场景：S09 EX-9.89、EX-9.91（`core-S09-change-lifecycle.md`）。
- 部署：`core-01-deployment-plan.md`「OpenLogos 0.16.47 本机测试环境发布（bundle-assets-and-decision-sync）」。
- 仓库内对应用例：SMOKE-core-458 对应 UT-S08-105；SMOKE-core-459 对应 UT-S09-585、UT-S09-588、UT-S09-590、ST-S09-228。

### 四、自动化与证据要求

- runner 为 `scripts/smoke-bundle-assets-decision-sync.js`，由既有 `scripts/run-smoke.js` 按 `smoke-*.js` 发现并执行，显式分派 SMOKE-core-458～459。以下沿用 0.16.46 runner（`scripts/smoke-guard-readonly-registry.js`）：
  - 入口探测；
  - 子进程限时：120 秒，`OPENLOGOS_BAD_SMOKE_CHILD_TIMEOUT_MS` 只能缩短；
  - 严格时间判定；
  - 失败证据：命令轨迹含 stdin 输入，夹具文件副本在清理前写入。
- 入口判断次序与此前各版安装态 runner 相同：
  1. 宿主指定的 `OPENLOGOS_SMOKE_ENV` 不是 `test` 时，写显式 skip；
  2. 适用窗口为：活跃变更是本提案，或 `OPENLOGOS_BAD_SMOKE=1`；
  3. 没有本提案在 test 的成功部署记录时写显式 skip；有记录而回执与候选不符时判 fail。
- 身份用例 SMOKE-core-458 失败时，其余用例不执行，各写一条失败记录（不声明目标环境）。
