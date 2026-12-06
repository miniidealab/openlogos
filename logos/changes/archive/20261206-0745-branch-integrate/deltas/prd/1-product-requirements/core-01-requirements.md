## MODIFIED — ② 变更管理生命周期与状态引导
以受控 Delta 流程组织每一次迭代，并随时回答“现在到哪了、下一步做什么”（回应 P01/P03/P04）。

| 编号 | 场景名称 | 触发条件 | 关联痛点 | 优先级 |
|------|---------|---------|---------|--------|
| S09 | 创建、合并、归档变更提案 | 开始一次受控迭代时 | P01/P03 | P0 |
| S14 | 切换到 launched 生命周期 | 首轮交付完成并进入活跃迭代 | P01/P03 | P0 |
| S05 | 查看下一步建议 | 需要快速知道当前该做什么 | P01/P03 | P0 |
| S11 | 查看阶段进度与活跃变更 | 需要确认当前状态 | P03 | P0 |
| S35 | 提案计划产物左移硬检查（change-lint） | 提案产物（proposal/tasks/deltas）产出后交付前 | P01/P06/P07 | P1 |
| S36 | 生命周期变更影响分类（impact） | 下游 CI 需判定一次 push 区间是否仅含生命周期文件变更时 | P07/P03 | P1 |
| S37 | delta 条目守恒门（条目级隐式删除拦截） | 提案 delta 触及带稳定 ID 条目的规格时（lint 产出点 / merge 消费点） | P01/P06/P07 | P1 |
| S38 | 决策记录沉淀能力（决策理由入 resources） | 提案含「已确定的设计决策」章节、需把拍板理由沉淀为可检索活文档时 | P01/P03/P07 | P1 |
| S39 | 提案规划时按触达目标形成规格闭包 | launched change 触达某个功能/场景、需规划 delta 目标时 | P04/P01/P03 | P0 |
| S40 | 版本管理范围配置（ignore / exempt 与 .gitignore 托管区块） | launched 项目需调整「哪些路径不入库 / 入库但不需立案」，或 init / adopt 检测到技术栈需引导忽略依赖与产物目录时 | P01/P03 | P1 |
| S44 | 分支同步与合入：生成文件与登记表 | 提案在自己的分支上推进、主分支已合入别的提案，合并回主分支前需要先同步主分支时；或团队按版本发布，执行机在版本分支上逐个合入已归档的提案分支时（branch-integrate） | P03/P06/P07 | P1 |
| S45 | 企业知识沉淀与场景引用 | 企业有既定的业务规则、术语、外部系统约束或合规要求会影响功能设计，需要把它们沉淀为有编号的知识并在场景设计时引用、遵守时 | P01/P03 | P1 |

## ADDED — S44: 提案分支同步主分支：生成文件与登记表 > 分支合入验收条件（branch-integrate）

> 来源：Team 需求池 openlogos #34 第 2 项（提案 branch-integrate，决策 C02～C10）。场景名称在场景总览中改为「分支同步与合入：生成文件与登记表」；本节标题与既有锚点保持不变。规则权威见 `spec/branch-sync.md` §12；JSON 形态见 `spec/cli-json-output.md`「`openlogos branch integrate --format json`」；功能规格 §2.131。

- **触发条件**：团队按版本发布，执行机从主分支拉出版本分支 `release/<版本号>`，按归档时间从早到晚，逐个合入研发勾选的已归档提案分支。
- **用户价值**：
  - 生成文件与登记表的冲突由 CLI 按规则处理；
  - 夹带的提案与未验收的提交在合并前被拒绝；
  - 真正的冲突以结构化结果给出，执行机可以据此把提案退回负责研发。
- **主路径**：在版本分支执行 `openlogos branch integrate <提案分支> --expect-proposal <提案名> --abort-on-conflict --format json`。CLI 先做来源检查，再发起合并、处置生成文件、合并登记表；没有剩余冲突时完成提交，有冲突时中止并列出冲突。

#### S44-AC-18 正常：逐个合入已归档提案分支
- **GIVEN** 版本分支从主分支拉出；提案分支甲、乙都已归档，各自新增了场景并推进了 `scenario_counter.next_id`
- **WHEN** 在版本分支上依次执行 `openlogos branch integrate <甲>`、`openlogos branch integrate <乙>`，各自带上对应的 `--expect-proposal`
- **THEN** 两次结果均为「已合入」，退出码 0；登记表同时含两个提案新增的场景，计数器取较大者；结果列出各自引入的已归档提案；工作区干净。版本分支是来源分支的祖先时为快进，结果的 HEAD 等于来源分支的提交

#### S44-AC-19 正常：生成文件按三方处置
- **GIVEN** 版本分支与提案分支各自重写了共用验收报告与测试结果账本；提案分支另外新增了一份模块验收报告
- **WHEN** 执行 `openlogos branch integrate`
- **THEN** 共用验收报告与测试结果账本取版本分支的内容、不出现冲突标记，并在结果中列为 `kept-target`；新增的模块验收报告照常合入，不被删除

#### S44-AC-20 异常：来源分支不可合入时拒绝
- **GIVEN** 以下任一情形：来源分支有未归档的提案目录；来源分支没有引入任何已归档提案
- **WHEN** 执行 `openlogos branch integrate`
- **THEN** 以 `BRANCH_SOURCE_NOT_INTEGRABLE` 拒绝，原因依次为 `active-proposal`、`no-archived-proposal`；退出码 1；工作区、索引、分支指向与标记都不变

#### S44-AC-21 异常：提案名单不符时拒绝
- **GIVEN** 以下任一情形：
  - 提案 A 被移出版本后，用历史中夹带了 A 的提案分支 B 合入，名单只给 B；
  - 名单给出原提案 B 与修正提案 R，来源分支没有 R 的归档、版本分支也没有
- **WHEN** 执行 `openlogos branch integrate`
- **THEN** 前者以原因 `unexpected-proposal` 拒绝并列出 A；后者以 `missing-expected-proposal` 拒绝并列出 R；退出码 1，零改动。版本分支已含 B、来源分支只新引入 R 时照常合入；版本分支已包含来源分支时，名单中的提案都已在版本分支归档才返回「已是最新」，否则以 `missing-expected-proposal` 拒绝

#### S44-AC-22 异常：归档之后的未验收改动被拒绝
- **GIVEN** 以下任一情形：提案归档之后，又同步了版本分支、解决冲突并提交；或返修了业务代码后，只改了旧归档文档中的文字
- **WHEN** 执行 `openlogos branch integrate`
- **THEN** 以原因 `unverified-tail` 拒绝，结果给出归档点与之后有差异的路径；退出码 1，零改动。按返修流程新建修正提案、验收、归档并提交后，同一分支被受理

#### S44-AC-23 正常：冲突时保留现场或中止
- **GIVEN** 版本分支与提案分支改了同一份规格文档的同一处；版本分支上有未归档提案，带未被 git 跟踪的验收标记
- **WHEN** 分别不带与带 `--abort-on-conflict` 执行 `openlogos branch integrate`
- **THEN** 两次结果都为「仍有冲突」，退出码 2，冲突以路径、类别与原因列出。不带时保留合并现场，标记被清除；带时合并已中止，`aborted` 为 true，HEAD 与索引回到合入前，标记逐字节不变

#### S44-AC-24 正常：机器可读结果
- **THEN** `branch integrate` 支持 `--format json`。结果给出结果状态、是否中止、来源与目标、共同起点、引入的已归档提案、被处置的生成文件、登记表的合并情况、剩余冲突与被清除的标记。执行机不需要解析人类可读文案，即可决定继续组装还是退回提案

#### S44-AC-25 正常：既有命令不变
- **THEN** `branch sync` 与 `branch status` 的行为、JSON 输出与退出码不变；前置条件、模块事务锁、未入库文件占用与中途失败回退在 `branch integrate` 中按同样的错误码执行

#### S44-AC-26 正常：返修流程与合回主分支的约定
- **THEN** `spec/branch-sync.md` §12 写明两项约定：
  - 退回后的返修：修正提案 → 用 `branch sync --base release/<版本号>` 同步并解决冲突 → 提案级验收 → 归档、提交、推送 → 报告修正提案名。
  - 版本分支合回主分支：只把主分支快进到已部署且生产冒烟通过的提交，并在打标签前核对 HEAD。

  CLI 不提供合回主分支的命令。

#### S44-AC-27 正常：进入本机全局安装态
- **WHEN** 本提案部署到本机 test 环境
- **THEN** 全局 `openlogos --version` 为 `0.16.51`，与部署回执、源码候选版本一致；全局 CLI 在一次性仓库中完成一次合入、一次冲突中止与一次来源检查拒绝

#### 追溯（branch-integrate）
- 规范：`spec/branch-sync.md` §12；`spec/cli-json-output.md`「`openlogos branch integrate --format json`」。
- 功能规格：§2.131。场景：`core-S44-branch-sync-generated-files.md`「把分支合入当前分支（branch-integrate）」。
- 测试：`core-S44-test-cases.md`「五、分支合入测试（branch-integrate）」；安装态 smoke：`core-smoke-test-cases.md`「OpenLogos 0.16.51 分支合入安装态 smoke（SMOKE-core-466～467）」。
