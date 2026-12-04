# S43：环境晋级与部署审批

> 模块：core｜来源：需求「S43: 环境晋级与部署审批」、提案 `environment-promotion-approval`（决策 C01～C11，D14）｜格式权威：`spec/environments.md` §12

## 场景目标

让登记表中的两道门真正生效：配置了 `promote_from` 的环境只接收已在上游环境以 smoke 验证过（`verified=true`）的版本；配置了 `require_approval: true` 的环境必须有人对「这个环境 + 这个 commit」执行过 `openlogos approve` 才能部署，一次审批只放行一次成功发布。审批与越过晋级只能由人经宿主原生审批产生，`--auto` 全自动运行遇到这两道门会停下等人；门禁配置本身也受同一保护，不能先改配置关掉门再部署。

## 参与者

- **用户 / RunLogos**：配置两道门；执行 `openlogos approve`（或在宿主弹窗中批准 AI 发起的审批调用）；必要时以 `--force-promote` 留痕越过晋级。
- **deployment-designer Skill**：说明两个字段并按部署方案为生产环境提示可选配置，不自动开启。
- **deployment-executor Skill**：调用 `openlogos deploy`；遇 `DEPLOY_APPROVAL_REQUIRED` / `DEPLOY_PROMOTION_UNVERIFIED` 停止并报告，任何模式下不自批、不越过、不绕道。
- **OpenLogos CLI**：校验两个字段，执行晋级与审批检查（锁外提前报错、锁内最终授权），写入审批与部署记录。
- **guard（PreToolUse hook）**：把 `openlogos approve`、带 `--force-promote` 的 `openlogos deploy` 与对已配置门禁的登记表的直接修改 / 删除交给宿主原生审批，无人值守时阻断。
- **宿主（Claude Code / Cursor / RunLogos driver）**：弹出原生审批；driver 不得代替用户批准。

## 前置条件

- 当前目录为 OpenLogos 项目根，且是 git 仓库；`logos/environments.yaml` 存在且合法。
- 目标环境配置了 `deploy`，并配置了 `promote_from` 或 `require_approval` 中的至少一个。
- 晋级依据：上游环境的 smoke 记录由 S19 写入账本，`verified=true` 的规则见 `spec/environments.md` §5.3。

## 成功后置条件

- 审批：账本新增一条 `kind=approval` 记录（或幂等返回既有未使用审批），绑定该环境与解析后的 40 位 commit。
- 部署：通过两项检查后按 S42 执行；成功的 deploy 记录携带 `approval_id`、`promoted_from`、`promotion_override_reason`，该审批随之视为已使用，`open_approvals` 不再列出它。
- 被门拦下时零执行、零写入，错误中给出原因与可直接执行的审批命令。

## 时序图

```mermaid
sequenceDiagram
    participant U as 用户 / RunLogos
    participant AI as AI（deployment-executor）
    participant G as guard（PreToolUse）
    participant H as 宿主原生审批
    participant CLI as openlogos
    participant REG as 登记表
    participant LED as 部署账本
    participant LK as 环境锁

    AI->>CLI: deploy --env prod --ref X
    CLI->>REG: 加载并校验（promote_from / require_approval）
    CLI->>LED: 读取账本（上游 verified 集合、未使用审批）
    alt 晋级未验证
        CLI-->>AI: DEPLOY_PROMOTION_UNVERIFIED（上游当前版本、候选版本）
        AI-->>U: 停止并报告「晋级未满足」（--auto 同样停止）
    else 未获审批
        CLI-->>AI: DEPLOY_APPROVAL_REQUIRED（approve 命令原文）
        AI-->>U: 停止并报告「等待审批」
        alt 用户自行执行
            U->>CLI: ! openlogos approve --env prod --ref X
        else AI 发起调用
            AI->>G: Bash: openlogos approve --env prod --ref X
            G->>H: permissionDecision: ask（default / acceptEdits）
            H->>U: 弹窗请求批准
            U-->>H: 批准
            H->>CLI: 执行 approve
        end
        CLI->>LED: 账本锁内重扫查重，追加 approval 记录（或幂等返回）
        U->>AI: 重新驱动部署
        AI->>CLI: deploy --env prod --ref X
    end
    CLI->>CLI: 锁外两项检查通过，继续密钥与脚本 / CI 检查
    CLI->>LK: 取得环境锁（持锁后复核未决记录）
    CLI->>LED: 锁内重读账本，复核晋级与审批仍未使用
    alt 审批已被其他部署使用
        CLI->>LK: 释放锁
        CLI-->>AI: DEPLOY_APPROVAL_REQUIRED（零执行）
    else 复核通过
        CLI->>CLI: 按 S42 执行（script / ci / agent）
        CLI->>LED: 追加 deploy 记录（approval_id / promoted_from / promotion_override_reason）
        CLI->>LK: 释放锁
        CLI-->>AI: done
    end
```

## 步骤说明

1. **用户 / deployment-designer** 在登记表中为环境配置 `promote_from: <上游 id>` 和 / 或 `require_approval: true`（只在配置了 `deploy` 的环境上合法）。这一次「从无门到加门」的修改按既有豁免放行；此后该登记表即为门禁策略来源（Step 14）。
2. **CLI**（`env check` / `deploy` / `approve` 等加载登记表时）校验两个字段：`promote_from` 只接受已登记的其他环境 id、不得指向自身、不得成环，`require_approval` 为布尔；非法时 `ENV_FIELD_INVALID` / `ENV_REGISTRY_INVALID`。
3. **CLI**（`deploy`）解析参数：`--force-promote "<理由>"` 理由非空、只用于配置了 `promote_from` 的环境、不与 `--rollback` 或未决记录操作同用，否则 `DEPLOY_ARGS_CONFLICT`。
4. **CLI** 按 S42 Step 2～5 完成配置、占用、通道与版本解析，得到请求 commit X。
5. **CLI** 晋级检查（配置了 `promote_from`、非 `--rollback`、未给 `--force-promote`）：在账本中查找上游环境 `verified=true` 且 `ref=X` 的 smoke 记录；不存在则 `DEPLOY_PROMOTION_UNVERIFIED`，零执行、零写入，details 给出上游当前版本与最近一条已验证版本（候选）。不要求 X 是上游当前版本。
6. **CLI** 审批检查（配置了 `require_approval: true`，含 `--rollback`）：查找绑定该环境、`ref=X` 且尚未被使用的审批；不存在则 `DEPLOY_APPROVAL_REQUIRED`，零执行、零写入，details 含 `openlogos approve --env <id> --ref <X>`。
7. **deployment-executor** 收到上述错误码时停止并报告「晋级未满足」或「等待审批」，任何模式下不得自行执行 `openlogos approve`、不得加 `--force-promote`、不得换环境或版本、不得改用手工部署或 `deploy-done`；`--auto` 下同样停止。
8. **用户** 执行 `openlogos approve --env prod --ref X [--note <文字>]`（终端 `!` 前缀、RunLogos 界面，或批准 AI 发起的调用）；AI 发起时 guard 在 `default` / `acceptEdits` 返回 `ask` 由宿主弹窗，其他模式、字段缺失、非交互与复合形态阻断。
9. **CLI**（`approve`）只接受配置了 `require_approval: true` 的环境；把版本解析为 40 位 commit，在账本锁内重扫账本：已有该环境该 commit 的未使用审批时幂等返回其 `approval_id`，否则追加 `kind=approval` 记录（`approval_id`、`ref`、`ref_input`、`approver`、`note`）。
10. **CLI**（`deploy` 再次执行）锁外两项检查通过后，继续 S42 Step 6～8 的脚本 / CI、密钥与提案检查；`--dry-run` 到此输出 plan（含将使用的 `approval_id` 与晋级依据），不取锁、不写文件。
11. **CLI** 取得环境锁（S42 Step 10，持锁后复核未决记录），在执行 / 触发 / 登记未决记录之前重读账本，重新判定晋级与审批：原审批已被其他部署使用时改选该 commit 另一份未使用审批，没有则释放锁并以 `DEPLOY_APPROVAL_REQUIRED` 零执行结束。
12. **CLI** 按 S42 执行；deploy 记录写入 `approval_id`、`promoted_from`、`promotion_override_reason`。`result=done` 即使用该审批，使用单向、不可撤销（同一部署之后的 `--abandon` 或补记不让它重新有效）；从未成功时 failed / unknown 不使用，审批仍可用于下一次部署。agent 方式把三个字段写入未决记录，`--complete --result done` 时写入结果记录并使用审批。
13. **CLI**（`deploy-done --env`）目标环境配置了任一门时以 `DEPLOY_DONE_GATED_ENV` 零写入拒绝，提示改用 `openlogos deploy`。
14. **guard** 对已配置门禁的登记表：不适用 `guard.exempt` 豁免、不以活跃提案放行；AI 的 Edit / Write / MultiEdit、可识别写目标的 shell 写入与删除 / 移动，在 `default` / `acceptEdits` 下返回 `ask`，其他模式阻断。

## 异常与边界

### EX-43.1：晋级未验证
- **触发条件**：上游账本中没有请求 commit 的 `verified=true` smoke 记录（含只有未验证或失败的 smoke）。
- **期望响应**：`DEPLOY_PROMOTION_UNVERIFIED`，details 含 `upstream_current_ref` 与 `upstream_candidate_ref`。
- **副作用**：零执行、零写入。

### EX-43.2：上游已部署更新版本时补发已验证版本
- **触发条件**：staging 曾验证 X，当前已部署并验证 Y；请求把 X 发到 prod。
- **期望响应**：晋级检查通过（只要求上游曾验证过 X）。
- **副作用**：按审批与执行结果写入。

### EX-43.3：审批缺失或审批属于其他 commit
- **触发条件**：没有审批，或只有对 Y 的审批。
- **期望响应**：`DEPLOY_APPROVAL_REQUIRED`，details 含针对 X 的 approve 命令原文。
- **副作用**：零执行、零写入。

### EX-43.4：审批幂等与并发 approve
- **触发条件**：同一环境同一 commit 已有未使用审批时再次 approve，或两个 approve 并发执行。
- **期望响应**：返回同一 `approval_id`（`created=false`），账本只有一条该审批。
- **副作用**：无新增行。

### EX-43.5：部署失败或结果未知
- **触发条件**：使用审批的部署以 failed / unknown 结束。
- **期望响应**：审批不被使用，`open_approvals` 仍列出；ci 结果未知后经 `--reconcile` 补记成功时才使用。曾成功使用的审批不因之后的 `--abandon` 或补记重新有效（EX-43.13）。
- **副作用**：账本按 S42 写入失败 / 未知记录。

### EX-43.6：并发部署共用同一审批
- **触发条件**：部署 A 通过锁外检查后、取锁之前，部署 B 取锁并成功部署 X、使用了唯一的审批 P。
- **期望响应**：A 取锁后锁内复核失败，以 `DEPLOY_APPROVAL_REQUIRED` 零执行结束；agent 开始阶段同样交错时 A 不登记未决记录。
- **副作用**：账本只有 B 的一次使用。

### EX-43.7：参数冲突
- **触发条件**：`--force-promote` 理由为空、目标环境未配置 `promote_from`、与 `--rollback` 或未决记录操作同用。
- **期望响应**：`DEPLOY_ARGS_CONFLICT`。
- **副作用**：零执行、零写入。

### EX-43.8：回滚
- **触发条件**：`deploy --env prod --rollback`。
- **期望响应**：不做晋级检查；仍做审批检查（审批绑定回滚目标 commit）。
- **副作用**：按执行结果写入。

### EX-43.9：受限命令被 guard 阻断
- **触发条件**：AI 在 `bypassPermissions` / `dontAsk` / `auto` / `plan`、字段缺失、非交互或复合形态下调用 `openlogos approve` 或带 `--force-promote` 的 `openlogos deploy`。
- **期望响应**：exit 2 阻断，提示用户在终端以 `! <命令原文>` 自行执行或在默认权限模式下重试；`--auto` 运行由此停在等待审批。
- **副作用**：命令未执行。

### EX-43.10：AI 修改或删除已配置门禁的登记表
- **触发条件**：登记表任一环境配置了门禁，AI 以 Edit / Write、`sed -i`、重定向写入、`rm`、`mv` 修改或删除它（即使存在活跃提案）。
- **期望响应**：`default` / `acceptEdits` 下 Edit / Write 返回 `ask` 由用户批准；其他模式与 shell 写入 / 删除阻断。
- **副作用**：被阻断时文件不变；无法先关掉门再部署。

### EX-43.11：`deploy-done` 对受门环境
- **触发条件**：`deploy-done --env prod`，prod 配置了任一门。
- **期望响应**：`DEPLOY_DONE_GATED_ENV`，提示改用 `openlogos deploy`。
- **副作用**：零写入（不勾选、不写 `DEPLOY_DONE`、不写账本）。

### EX-43.12：`approve` 目标环境未要求审批
- **触发条件**：对未配置 `require_approval: true` 的环境执行 `approve`。
- **期望响应**：`APPROVAL_NOT_REQUIRED`。
- **副作用**：零写入。

### EX-43.13：成功使用后放弃同一部署
- **触发条件**：使用审批 P 的部署已写入 `result=done`，未决记录删除失败或进程中断，用户随后 `--abandon <deploy_id>` 解除遗留占用。
- **期望响应**：账本追加该部署的 `unknown` / `abandoned` 记录、占用解除；P 仍为已使用，再次部署同一版本以 `DEPLOY_APPROVAL_REQUIRED` 要求新审批。
- **副作用**：账本多一条放弃记录。

### EX-43.14：门禁字段以转义键写出
- **触发条件**：登记表以合法 YAML 转义键写门禁（如 `"require_\u0061pproval": true`），原文不含字段名字面量。
- **期望响应**：`env check` 报 `ENV_FIELD_INVALID`，`deploy` 等按登记表非法拒绝；guard 因原文含反斜杠字符按已配置门禁保护该文件，AI 的直接修改与删除须经宿主原生审批或被阻断。
- **副作用**：无部署发生。

## 非目标与安全边界

- 不做多人会签、审批人白名单与身份认证；`approver` 只作展示，审批的可信度来自宿主原生审批。
- 不做审批撤销与过期时间；审批绑定精确 commit，成功部署一次即使用。
- 不做多级晋级传递校验；不要求请求版本等于上游当前版本。
- `next --auto` 不直接产出 `openlogos deploy` 命令；目标环境仍由 deployment-executor 按部署方案选择。
- 不拦截 AI 直接运行部署脚本或以动态脚本改写运行态目录（威胁模型同 `spec/pretooluse-guard.md`「已知覆盖限制」）；该路径由 deployment-executor 的「不得手工部署兜底」约束。
- 不做团队共享审批与远程审批服务。

## 追溯

- 需求：「S43: 环境晋级与部署审批」；功能规格：§2.95；架构：「五十五、环境晋级与审批门」；决策：D14。
- 规范：`spec/environments.md` §2.2、§5、§7.1、§8、§9、§11.1、§12；`spec/cli-json-output.md`「`openlogos approve --format json`」；`spec/pretooluse-guard.md`「保护范围变更的宿主原生审批（C14）」；`spec/change-management.md` 两档授权与硬红线。
- 相关场景：S41（登记表与账本）、S42（前置链与环境锁）、S19（smoke verified 记录）、S21（deploy-done 受门拒绝）、S09（guard 宿主原生审批）。
- 测试：`core-S43-test-cases.md`；`core-S41-test-cases.md` UT-S41-16～UT-S41-19、ST-S41-05；`core-S09-test-cases.md` UT-S09-461～UT-S09-466、ST-S09-205。

## S43 部署前要求发布级验收通过（release-gate-and-shared-coverage）

> 来源：需求「S43 部署前要求发布级验收通过验收补充（release-gate-and-shared-coverage）」（AC-REL-GATE-01～11）、提案 `release-gate-and-shared-coverage`（决策 C01、C02、C05）｜格式权威：`spec/environments.md` §16

### 场景目标

在晋级与审批之外加第三道门：写有 `require_release_pass: true` 的环境，只接收在本机平台上已有发布级验收 PASS 的提交。门的判据复用 `openlogos verify --release --check`；`--auto` 遇到这道门会停下，AI 不能以改配置、换环境或手工部署绕过。本仓另把同一判据装进两条不经过 CLI 的实际发布入口（推送 tag 触发的 npm 发布、官网部署脚本）。

### 参与者

- **用户 / RunLogos**：在登记表中开启门禁；授权或执行发布级验收；推送 tag（人类确认点）。
- **deployment-executor Skill**：调用 `openlogos deploy`；遇 `DEPLOY_RELEASE_UNVERIFIED` 停止并报告「发布级验收未满足」，按 verify 的授权规则执行或请求执行 `openlogos verify --release`，不绕道。
- **OpenLogos CLI**：校验字段；`deploy` 做锁外检查与锁内复核；`verify --release` 写发布级运行记录并向测试命令注入 `OPENLOGOS_VERIFY_LEVEL=release`。
- **guard（PreToolUse hook）**：把写有 `require_release_pass` 的登记表当作门禁策略来源保护。
- **本仓发布入口**：`scripts/release-gate.mjs`（apply / preflight / tag / check-tag / deploy-website）、`.github/workflows/publish.yml`、`website` 的部署脚本。

### 前置条件

- 当前目录为 OpenLogos 项目根，且是 git 仓库；`logos/environments.yaml` 存在且合法；目标环境配置了 `deploy` 与 `require_release_pass: true`。
- 发布级运行记录由 S13 的 `openlogos verify --release` 写入验收历史（`spec/test-results.md`「发布级验收的运行约定」）。

### 成功后置条件

- 通过检查的部署按 S42 执行；deploy 记录与 JSON 输出带 `release_run_id`；agent 方式的未决记录携带同一字段。
- 被门拦下时零执行、零写入，错误中给出原因、平台、最近一次相关运行与需执行的命令。
- 本仓：npm 发布与官网部署只在同一提交有合格证据时发生副作用。

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户 / RunLogos
    participant AI as AI（deployment-executor）
    participant CLI as openlogos
    participant HIS as 验收历史
    participant REG as 登记表
    participant LK as 环境锁
    participant TAG as 注释 tag
    participant CI as publish.yml

    U->>CLI: verify --release（在 SHA 上、工作区干净）
    CLI->>CLI: 测试命令环境注入 OPENLOGOS_VERIFY_LEVEL=release
    CLI->>HIS: 写发布级运行记录（commit、platform、gate）
    AI->>CLI: deploy --env prod --channel version --ref SHA
    CLI->>REG: 加载并校验（require_release_pass）
    CLI->>HIS: evaluateReleaseCheck(SHA, 本机平台)
    alt 没有有效 PASS
        CLI-->>AI: DEPLOY_RELEASE_UNVERIFIED（reason、platform、latest_run_id、verify_command）
        AI-->>U: 停止并报告「发布级验收未满足」（--auto 同样停止）
    else 有 PASS
        CLI->>LK: 取得环境锁
        CLI->>HIS: 锁内重新判定
        CLI-->>AI: awaiting-agent（未决记录含 ref_requested=SHA、release_run_id）
        AI->>TAG: release-gate.mjs tag：在 SHA 上建注释 tag，嵌入运行记录
        U->>CI: 推送 tag（人类确认点）
        CI->>CI: check-tag：evaluateReleaseCheck(github.sha, release_platform)
        alt 证据不合格（npm 未发布）
            CI-->>U: 该步骤失败，不执行 npm publish
            AI->>CLI: deploy --env prod --complete <deploy_id> --result failed
            Note over AI,CLI: 保留原 tag，以新 patch 从版本文件提交重来
        else 合格
            CI->>CI: npm publish
            CI->>CI: Windows 双源验证 → GitHub Release 与官网分发
            alt Windows 双源验证与全部分发成功
                AI->>CLI: deploy --env prod --complete <deploy_id> --result done
            else npm 已发布、下游失败
                Note over AI,CI: 不调用 --complete，未决记录保持占用 prod
                AI->>CI: 重试同一次工作流中失败的任务（不重新 npm publish）
                CI-->>AI: 全部成功
                AI->>CLI: deploy --env prod --complete <deploy_id> --result done（同一 deploy_id）
            end
        end
    end
```

### 步骤说明

1. **用户 / deployment-designer** 在登记表中为环境写入 `require_release_pass: true`（只在配置了 `deploy` 的环境上合法）。本仓经 `node scripts/release-gate.mjs apply` 按入库声明 `scripts/repo-release-policy.json` 应用（两个本机配置文件都可应用时才写入；本仓旧共享路径清单一次性迁移为空清单），并以 `release-gate.mjs preflight` 核对全局 CLI 能识别该字段。
2. **CLI**（`env check` / `deploy` 等加载登记表时）校验字段：须为布尔、须以普通键名书写、只在配置了 `deploy` 的环境上合法；非法时 `ENV_FIELD_INVALID` / `ENV_REGISTRY_INVALID`。
3. **用户或 AI**（按 verify 的授权规则）在请求提交上、工作区干净时执行 `openlogos verify --release`；CLI 向测试命令注入 `OPENLOGOS_VERIFY_LEVEL=release`，本仓测试命令据此先按锁文件 `npm ci`；运行结束写发布级运行记录。
4. **CLI**（`deploy`）按 S42 Step 2～5 完成配置、占用、通道与版本解析，得到请求 commit X。
5. **CLI** 依次做晋级检查（S43 Step 5）、**发布级验收检查**、审批检查（S43 Step 6）。发布级验收检查（写有 `require_release_pass: true`、非 `--rollback`）：以 `evaluateReleaseCheck` 判定 X 在本机平台上最近一次有结论的发布级运行为 PASS；否则 `DEPLOY_RELEASE_UNVERIFIED`，零执行、零写入。
6. **deployment-executor** 收到该错误码时停止并报告「发布级验收未满足」；不得修改登记表、换环境或版本、改用手工部署或 `deploy-done`；`--auto` 下同样停止，不新增恢复机制。
7. **CLI** 锁外检查全部通过后继续 S42 Step 6～8；`--dry-run` 到此输出 plan（含将依据的 `release_run_id`），不取锁、不写文件。
8. **CLI** 取得环境锁后、执行 / 触发 / 登记未决记录之前重新判定发布级验收检查；失败则释放锁并以 `DEPLOY_RELEASE_UNVERIFIED` 零执行结束。
9. **CLI** 按 S42 执行；deploy 记录写入 `release_run_id`。agent 方式把它写入未决记录，`--complete` / `--abandon` / `--reconcile` 不重新检查。
10. **CLI**（`deploy-done --env`）目标环境写有 `require_release_pass: true` 时以 `DEPLOY_DONE_GATED_ENV` 零写入拒绝。
11. **guard** 把写有 `require_release_pass` 的登记表视为门禁策略来源（同 S43 Step 14）。
12. **本仓 npm 入口**：`release-gate.mjs tag` 在未决记录的同一 SHA 上创建注释 tag 并嵌入运行记录；推送后 `publish.yml` 在 `npm publish` 之前执行 `check-tag`，不合格则失败、不发布。全部发布任务成功后以 `--complete --result done` 记账；CI 失败时按 npm 的实际发布结果处理：未发布则 `--result failed` 并以新 patch 版本从版本文件提交重新开始，已发布而下游失败则保留原 tag、SHA 与制品续跑同一版本未完成的任务后再记账，结果未知则先核验。
13. **本仓官网入口**：只发布官网时同样经 Step 4～9 过门；`release-gate.mjs deploy-website --commit <SHA>`（`website` 的 `npm run deploy` 调用同一命令）先核对该 SHA 的本机发布级 PASS，再在该 SHA 的隔离检出中构建并上传；结束后以 `--complete <deploy_id> --result done|failed` 关闭未决记录。

### 异常与边界

#### EX-43.15：没有任何发布级结论
- **触发条件**：验收历史中没有有结论的发布级运行。
- **期望响应**：`DEPLOY_RELEASE_UNVERIFIED`，`details.reason=no_conclusive_run`，`latest_run_id` 为 null。
- **副作用**：零执行、零写入。

#### EX-43.16：请求提交最近一次发布级结论为 FAIL
- **触发条件**：X 在本机平台上有过 PASS，之后又有一次结论为 FAIL 的发布级运行。
- **期望响应**：`DEPLOY_RELEASE_UNVERIFIED`，`reason=latest_failed`，`latest_run_id` 为该次 FAIL 运行。
- **副作用**：零执行、零写入。

#### EX-43.17：只有其他平台或其他提交的结论
- **触发条件**：X 只有其他平台的发布级结论；或历史中只有其他提交的结论。
- **期望响应**：`DEPLOY_RELEASE_UNVERIFIED`，`reason` 分别为 `other_platform_only`、`other_commit_only`。
- **副作用**：零执行、零写入。

#### EX-43.18：锁外通过、锁内发现结论已变为 FAIL
- **触发条件**：锁外检查通过后、取得环境锁之前，X 在本机平台上出现更新的 FAIL 运行。
- **期望响应**：锁内复核以 `DEPLOY_RELEASE_UNVERIFIED`（`latest_failed`）结束。
- **副作用**：释放环境锁，零执行、零写入。

#### EX-43.19：字段写在未配置 `deploy` 的环境或以非普通键名书写
- **期望响应**：`env check` 报 `ENV_FIELD_INVALID`；`deploy` 以 `ENV_REGISTRY_INVALID` 拒绝。
- **副作用**：零执行、零写入。

#### EX-43.20：`deploy-done` 对写有该门禁的环境
- **期望响应**：`DEPLOY_DONE_GATED_ENV`，提示改用 `openlogos deploy`。
- **副作用**：零写入。

#### EX-43.21：`--auto` 遇到发布级验收未满足
- **期望响应**：部署停在「发布级验收未满足」，不写 `DEPLOY_DONE`；AI 不修改登记表、不换环境或版本、不手工部署。执行 `openlogos verify --release` 按 verify 的授权规则处理，PASS 后宿主重新驱动即可继续。
- **副作用**：无。

#### EX-43.22：tag 未携带证据、证据不属于该 SHA 或不在发布平台上
- **触发条件**：本仓 tag 为轻量 tag 或说明中没有运行记录；运行记录的提交不等于 tag 指向的 SHA；平台不等于 `release_platform`；结论为 FAIL。
- **期望响应**：`publish.yml` 的 `check-tag` 步骤失败，输出原因。
- **副作用**：`npm publish` 及之后的发布步骤不执行。

#### EX-43.23：官网部署缺少本机发布级结论，或工作区有未提交修改
- **期望响应**：该 SHA 没有本机发布级 PASS 时，`release-gate.mjs deploy-website` 非零退出并输出原因与需执行的命令；有 PASS 而工作区有未提交的官网修改时，照常从该 SHA 的隔离检出构建，未提交的修改不进入产物。
- **副作用**：无 PASS 时不构建、不上传。

#### EX-43.26：本仓发布后续的收尾与重试
- **触发条件**：只发布官网时上传成功或失败；tag 发布的 CI 在 npm 发布之前失败（含 `check-tag` 失败）；npm 已发布而下游的 Windows 验证或分发失败。
- **期望响应**：只发布官网时以 `--complete <deploy_id> --result done|failed` 关闭 prod 的未决记录，下一次部署不因 `DEPLOY_IN_PROGRESS` 被拒。npm 未发布时以 `--result failed` 结束，原 tag 与失败记录保留，重试以新 patch 版本取得新的 SHA、`deploy_id` 与 tag。npm 已发布时不结束部署，保留原 tag、SHA 与制品续跑同一版本未完成的任务，npm 不重复发布，完成后以同一 `deploy_id` 记 done；发布结果未知时先核验再归类。
- **副作用**：账本按实际结果记录。

#### EX-43.24：全局 CLI 不能识别该字段
- **触发条件**：本仓已应用声明，但实际调用的全局 CLI 早于 0.16.35，`env show prod` 不输出 `require_release_pass`。
- **期望响应**：`release-gate.mjs preflight` 失败并提示先升级 CLI，不开放新发布流程。
- **副作用**：无。

#### EX-43.25：发布级运行的锁定依赖安装失败
- **期望响应**：本仓 `pretest` 的 `npm ci` 失败，测试命令非零退出，本次发布级运行不能得到 PASS。
- **副作用**：照常写发布级运行记录（结论不是 PASS），不推翻此前的结论。

### 非目标与安全边界

- 不提供越过本门禁的参数；紧急情况下补跑发布级验收。
- 不做跨平台结论互认；不做发布级验收的定时调度或在 CI 中执行发布级验收。
- tag 说明中的运行记录不防有意伪造；用于发现漏跑或跳过发布级验收的发布。
- 不拦截 AI 直接运行部署脚本或推送 tag（同 S43 既有非目标）；该路径由 deployment-executor 的「不得手工部署兜底」约束，且 npm 发布仍由 `check-tag` 核验。

### 追溯

- 需求：AC-REL-GATE-01～11；功能规格：§2.116；决策：C01、C02、C05。异常编号 EX-43.15～EX-43.26。
- 规范：`spec/environments.md` §16；`spec/cli-json-output.md`「deploy / env 发布级验收门禁增量（release-gate-and-shared-coverage）」；`spec/test-results.md`「发布级运行的级别变量（release-gate-and-shared-coverage）」；`spec/change-management.md`「发布级验收门禁的硬停点（release-gate-and-shared-coverage）」；`spec/pretooluse-guard.md`「门禁字段 require_release_pass 的识别（release-gate-and-shared-coverage）」。
- 相关场景：S13（发布级运行）、S41、S42、S21、S09。
- 测试：`core-S43-test-cases.md`「S43 部署前要求发布级验收通过测试（release-gate-and-shared-coverage）」；`core-S13-test-cases.md`「S13 发布级运行的级别变量测试（release-gate-and-shared-coverage）」。
