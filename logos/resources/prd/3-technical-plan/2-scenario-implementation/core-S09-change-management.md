# S09: 变更管理（change / merge / archive）— 场景实现

> Phase 3 Step 1 · 场景建模

S09 由三个 CLI 子命令组成，覆盖变更提案的完整生命周期：创建 → 合并 → 归档。

## 参与方

> **S09 EX 编号规则**（default-deploy-env-and-spec-debt，功能规格 §2.125.5）：S09 的异常编号 EX-9.N 在 `core-S09-change-lifecycle.md` 与 `core-S09-change-management.md` 之间唯一，新编号取两份文档合计最大值 + 1（自 EX-9.80 起）。既有的 EX-9.37～9.50、EX-9.66～9.74 在两份文档中各有一组、不重新编号；引用它们时须写明所在场景文档。

| 别名 | 组件 | 说明 |
|------|------|------|
| U | 用户终端 | 执行 CLI 命令的终端 |
| CLI | openlogos CLI | `cli/src/commands/{change,merge,archive}.ts` |
| FS | 本地文件系统 | 变更提案目录 |
| AI | AI 编程工具 | Cursor / Claude Code（执行 merge-executor Skill） |

---

## S09-A: openlogos change

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户终端
    participant CLI as openlogos CLI
    participant FS as 本地文件系统

    U->>CLI: Step 1: openlogos change <slug>
    CLI->>FS: Step 2: 检查 logos/logos.config.json
    FS-->>CLI: 存在/不存在

    alt 不存在
        CLI-->>U: EX-2.1: Error + exit(1)
    end

    alt 未传入 slug
        CLI-->>U: EX-3.1: 缺少参数提示 + exit(1)
    end

    CLI->>FS: Step 3: 检查 logos/.openlogos-guard 是否存在
    FS-->>CLI: 存在/不存在

    alt 存在且指向未归档活动提案
        CLI-->>U: EX-3.2: 活动 guard 冲突 + exit(1)
    end

    CLI->>FS: Step 4: 检查 logos/changes/{slug}/ 是否存在
    FS-->>CLI: 存在/不存在

    alt 已存在
        CLI-->>U: EX-4.1: 同名提案已存在 + exit(1)
    else 不存在
        CLI->>FS: Step 5: 读取 locale
        CLI->>FS: Step 6: 创建 logos/changes/{slug}/ 目录
        CLI->>FS: Step 7: 创建 deltas/ 子目录（prd、api、database、scenario）
        CLI->>FS: Step 8: 写入 proposal.md（i18n 模板）
        CLI->>FS: Step 9: 写入 tasks.md（i18n 模板）
        CLI->>FS: Step 10: 写入 logos/.openlogos-guard
        CLI-->>U: Step 11: 输出文件清单 + Next steps
    end
```

### 步骤说明

1. **开发者**在终端输入 `openlogos change <slug>`，其中 `slug` 是变更提案的名称标识（如 `add-remember-me`）。
2. **CLI** 检查 `logos/logos.config.json` 是否存在。如果不存在 → 见 EX-2.1。如果用户未传入 `slug` 参数 → 见 EX-3.1。
3. **CLI** 检查 `logos/.openlogos-guard` 是否存在。如果存在，则读取其中的 `activeChange`，并检查该提案是否仍位于 `logos/changes/` 下且未归档。如果是，则说明当前已有活动提案 → 见 EX-3.2。
4. **CLI** 检查 `logos/changes/{slug}/` 目录是否已存在。如果已存在 → 见 EX-4.1。
5. **CLI** 从 `logos/logos.config.json` 中读取 `locale`。
6. **CLI** 创建 `logos/changes/{slug}/` 根目录。
7. **CLI** 在提案目录下创建 4 个 `deltas/` 子目录：`deltas/prd`、`deltas/api`、`deltas/database`、`deltas/scenario`。

> 这 4 个分类与 `merge` 命令的 `DELTA_TO_RESOURCE` 映射一致。用户和 AI 将 delta 文件放入对应分类后，`merge` 命令根据分类自动映射到目标资源目录。

8. **CLI** 生成并写入 `proposal.md`，内容由 `proposalTemplate(locale, slug)` 根据 locale 生成中/英文模板。
9. **CLI** 生成并写入 `tasks.md`，内容由 `tasksTemplate(locale)` 根据 locale 生成中/英文模板。
10. **CLI** 写入 `logos/.openlogos-guard`，将当前 `slug` 记录为唯一活动提案。
11. **CLI** 在终端输出已创建的文件清单和下一步操作指引（对 AI 说「帮我填写变更提案」→ 编辑 delta 文件 → 运行 `openlogos merge`）。

### 异常用例

#### EX-2.1: 项目未初始化

- **触发条件**：Step 2 检测到 `logos/logos.config.json` 不存在
- **期望响应**：stderr 输出错误信息，exit(1)
- **副作用**：不创建任何文件

#### EX-3.1: 缺少 slug 参数

- **触发条件**：用户未传入 `slug` 参数
- **期望响应**：stderr 输出 Usage 示例（`Usage: openlogos change <slug>`），exit(1)
- **副作用**：不创建任何文件

#### EX-3.2: 活动 guard 冲突

- **触发条件**：Step 3 检测到 `logos/.openlogos-guard` 存在，且其 `activeChange` 仍对应 `logos/changes/` 下一个未归档提案
- **期望响应**：stderr 输出当前活动提案冲突信息，提示先完成并归档该提案，exit(1)
- **副作用**：不创建新提案目录，不覆盖已有 guard

#### EX-4.1: 同名提案已存在

- **触发条件**：Step 4 检测到 `logos/changes/{slug}/` 已存在
- **期望响应**：stderr 输出 `Error: Change proposal '{slug}' already exists.`，exit(1)
- **副作用**：不覆盖已有提案

---

## S09-B: openlogos merge

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户终端
    participant CLI as openlogos CLI
    participant FS as 本地文件系统
    participant AI as AI 编程工具

    U->>CLI: Step 1: openlogos merge <slug>
    CLI->>FS: Step 2: 检查 logos/logos.config.json
    CLI->>FS: Step 3: 检查 logos/changes/{slug}/ 是否存在

    alt 不存在
        CLI-->>U: EX-3.1: 提案不存在 + exit(1)
    end

    CLI->>FS: Step 4: 扫描 logos/changes/{slug}/deltas/ 下所有分类目录
    FS-->>CLI: delta 文件列表

    alt 无 delta 文件
        CLI-->>U: EX-4.1: 无 delta 文件 + exit(1)
    end

    CLI->>FS: Step 5: 读取 locale + proposal.md 内容
    CLI->>CLI: Step 6: 生成 MERGE_PROMPT.md 内容
    CLI->>FS: Step 7: 写入 logos/changes/{slug}/MERGE_PROMPT.md

    CLI-->>U: Step 8: 输出合并摘要（delta 数量 + 文件映射）
    CLI-->>U: Step 9: 输出 AI 提示词 + 归档提醒

    Note over U,AI: 用户将提示词告诉 AI
    U->>AI: "读取 MERGE_PROMPT.md 并执行合并"
    AI->>FS: AI 读取 MERGE_PROMPT.md + delta 文件 + 主文档
    AI->>FS: AI 按指令执行合并（ADDED/MODIFIED/REMOVED）
```

### 步骤说明

1. **开发者**在终端输入 `openlogos merge <slug>`。
2. **CLI** 检查 `logos/logos.config.json` 是否存在。如果不存在则报错 exit(1)。
3. **CLI** 检查 `logos/changes/{slug}/` 目录是否存在。如果不存在 → 见 EX-3.1。
4. **CLI** 遍历 `logos/changes/{slug}/deltas/` 下的每个子目录（`prd`、`api`、`database`、`scenario`），收集所有非隐藏文件作为 delta 文件列表，同时通过 `DELTA_TO_RESOURCE` 映射表将分类名转换为目标资源路径。如果所有分类目录均为空 → 见 EX-4.1。

> 例如 `deltas/prd/requirements-update.md` 映射到 `logos/resources/prd`，`deltas/api/auth-v2.yaml` 映射到 `logos/resources/api`。未在映射表中的子目录被忽略。

5. **CLI** 从 `logos/logos.config.json` 读取 `locale`，并读取 `proposal.md` 的完整内容。
6. **CLI** 调用 `mergePromptTemplate()` 生成 `MERGE_PROMPT.md` 的文本内容，包含提案元信息、`proposal.md` 原文（让 AI 理解变更意图）、以及每个 delta 文件的路径和目标目录的操作指令。

> 这是 CLI 与 AI 的桥梁——CLI 不执行实际合并，只生成指令文件，由 AI 读取后按 `merge-executor` Skill 的规范执行。

7. **CLI** 将生成的内容写入 `logos/changes/{slug}/MERGE_PROMPT.md`。
8. **CLI** 在终端输出合并摘要：提案名称、delta 文件数量、每个 delta 文件到目标目录的映射关系。
9. **CLI** 输出可直接使用的 AI 提示词（如 `对 AI 说：「读取 MERGE_PROMPT.md 并执行合并」`）和后续步骤提醒：执行合并后提交规格文档、按更新后的规格实现代码、运行 `openlogos verify` 验收，PASS 后再明确授权 `openlogos archive {slug}`。

### 异常用例

#### EX-3.1: 提案不存在

- **触发条件**：Step 3 检测到 `logos/changes/{slug}/` 不存在
- **期望响应**：stderr 输出 `Error: Change proposal '{slug}' not found.`，exit(1)
- **副作用**：不生成任何文件

#### EX-4.1: 无 delta 文件

- **触发条件**：Step 4 扫描后 `deltas/` 下所有分类目录均为空
- **期望响应**：stderr 输出 `Error: No delta files found in logos/changes/{slug}/deltas/.`，exit(1)
- **副作用**：不生成 MERGE_PROMPT.md

---

## S09-D: openlogos verify（变更验收）

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户终端
    participant CLI as openlogos CLI
    participant FS as 本地文件系统
    participant AI as AI 编程工具

    Note over U,AI: 前置：AI 已完成 S09-B merge 合并 + 代码实现

    AI-->>U: Step 1: 提示用户运行 openlogos verify
    U->>CLI: Step 2: openlogos verify
    CLI->>FS: Step 3: 读取 logos/resources/verify/test-results.jsonl
    CLI->>FS: Step 4: 读取 logos/resources/test/*.md 中的用例 ID
    CLI->>CLI: Step 5: 计算覆盖度 + 通过率

    alt 验收通过（PASS）
        CLI->>FS: Step 6: 写入 logos/resources/verify/acceptance-report.md
        CLI-->>U: Step 7: 输出 PASS + 提示用户授权归档
    else 验收失败（FAIL）
        CLI->>FS: Step 6: 写入 logos/resources/verify/acceptance-report.md（含失败项）
        CLI-->>U: Step 7: 输出 FAIL + 列出问题项，提示修复代码后重新验收
    end
```

### 步骤说明

1. **AI** 完成代码实现并提交后，在终端输出提示：`请运行 openlogos verify 完成验收，通过后再归档`。AI 不得自动执行此命令。
2. **用户**在终端输入 `openlogos verify`。
3. **CLI** 读取 `logos/resources/verify/test-results.jsonl`（由测试代码中的 OpenLogos reporter 写入）。
4. **CLI** 读取 `logos/resources/test/*.md`，提取所有用例 ID。
5. **CLI** 计算两项指标：
   - **覆盖度**：JSONL 中出现的用例 ID / test-cases.md 中定义的全部用例 ID
   - **通过率**：status=pass 的用例数 / JSONL 中的总用例数
6. **CLI** 将验收结果写入 `logos/resources/verify/acceptance-report.md`。
7. **CLI** 在终端输出判定结果：
   - PASS：提示用户可以授权归档（`openlogos archive {slug}`）
   - FAIL：列出失败用例和未覆盖用例，提示用户修复代码后重新验收（无需重走 merge 流程）

### 行为约束

- **AI 不得自动执行 `openlogos verify`**：verify 是人类确认点，AI 只负责提示
- **verify 在代码实现之后**：verify 验收的是代码，必须在 merge 规格落地 + 代码实现完成后才能运行
- **验收失败只修代码**：FAIL 时只需修复代码并重新运行 verify，不需要重走 merge 流程
- **验收失败不得跳过**：FAIL 状态下不得提示用户归档，必须先修复

---

## S09-E: git commit / push（版本提交）

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户终端
    participant AI as AI 编程工具
    participant GIT as Git

    Note over AI,GIT: 节点 1：merge 完成后（S09-B 结束）
    AI->>GIT: Step 1: git add -A
    AI->>GIT: Step 2: git commit -m "docs({slug}): merge spec deltas"
    AI-->>U: Step 3: 告知 commit 已完成（无需确认）

    Note over AI,GIT: 节点 2：代码实现完成后（Step 7 结束）
    AI->>GIT: Step 4: git add <业务代码 + 测试代码>
    AI->>GIT: Step 5: git commit -m "feat/fix({slug}): implement changes"
    AI-->>U: Step 6: 告知 commit 已完成（无需确认）

    Note over AI,GIT: 节点 3：archive 完成后（S09-C 结束）
    AI->>GIT: Step 7: git add logos/changes/archive/{slug}/
    AI->>GIT: Step 8: git commit -m "chore({slug}): archive change proposal"
    AI-->>U: Step 9: 告知 commit 已完成，询问是否 push

    U->>AI: Step 10: 明确授权 push【人类确认点】
    AI->>GIT: Step 11: git push
    GIT-->>U: Step 12: push 结果
```

### 步骤说明

三个自动 commit 节点（AI 执行，告知用户，无需确认）：

| 节点 | 触发时机 | commit message |
|------|---------|---------------|
| 规格 commit | merge-executor 完成合并后 | `docs({slug}): merge spec deltas` |
| 代码 commit | code-implementor 完成实现后 | `feat/fix({slug}): implement changes` |
| 归档 commit | archive 完成后 | `chore({slug}): archive change proposal` |

push 是独立的人类确认点：三个 commit 完成后，AI 提示用户确认是否推送，用户明确授权后才执行 `git push`。

### 行为约束

- **commit 无需用户确认**：三个节点的 commit 由 AI 自动执行，但必须在终端告知用户
- **push 必须用户确认**：AI 不得在未获明确授权的情况下执行 `git push`
- **commit 粒度规则**：
  - 需求级 / 设计级变更：3 个独立 commit（规格 + 代码 + 归档）
  - 接口级变更：规格和代码可合并为 1 个 commit，归档单独 1 个
  - 代码级修复：代码 1 个 commit + 归档 1 个 commit

---

## S09-C: openlogos archive

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户终端
    participant CLI as openlogos CLI
    participant FS as 本地文件系统

    U->>CLI: Step 1: openlogos archive <slug>
    CLI->>FS: Step 2: 检查 logos/logos.config.json
    CLI->>FS: Step 3: 读取 locale
    CLI->>FS: Step 4: 检查 logos/changes/{slug}/ 是否存在

    alt 不存在
        CLI-->>U: EX-4.1: 提案不存在 + exit(1)
    end

    CLI->>FS: Step 5: 检查 logos/changes/archive/{slug}/ 是否存在

    alt 已存在
        CLI-->>U: EX-5.1: 归档已存在 + exit(1)
    end

    CLI->>FS: Step 6: mkdirSync(logos/changes/archive/)
    CLI->>FS: Step 7: renameSync({slug}/ → archive/{slug}/)

    CLI-->>U: Step 8: 输出归档确认
```

### 步骤说明

1. **开发者**在终端输入 `openlogos archive <slug>`。
2. **CLI** 检查 `logos/logos.config.json` 是否存在。如果不存在则报错 exit(1)。
3. **CLI** 从 `logos/logos.config.json` 中读取 `locale`。
4. **CLI** 检查 `logos/changes/{slug}/` 目录是否存在。如果不存在 → 见 EX-4.1。
5. **CLI** 检查 `logos/changes/archive/{slug}/` 是否已存在。如果已存在 → 见 EX-5.1。
6. **CLI** 调用 `mkdirSync` 确保 `logos/changes/archive/` 目录存在（幂等操作）。
7. **CLI** 调用 `renameSync` 将 `logos/changes/{slug}/` 整体移动到 `logos/changes/archive/{slug}/`。

> 选择 `renameSync` 而非复制+删除：(1) 原子操作，不会出现"复制了一半失败"的中间状态；(2) 同文件系统内 rename 是 O(1) 操作；(3) 归档后原位置不留残留。

8. **CLI** 在终端输出归档确认信息和归档路径。

### 异常用例

#### EX-4.1: 提案不存在

- **触发条件**：Step 4 检测到 `logos/changes/{slug}/` 不存在
- **期望响应**：stderr 输出 `Error: Change proposal '{slug}' not found.`，exit(1)
- **副作用**：不移动任何文件

#### EX-5.1: 归档已存在

- **触发条件**：Step 5 检测到 `logos/changes/archive/{slug}/` 已存在
- **期望响应**：stderr 输出 `Error: Archive '{slug}' already exists in logos/changes/archive/.`，exit(1)
- **副作用**：不覆盖已有归档，不移动原提案

## S09-B 合并事务责任、提交与授权边界

### 目标

把“内容准备”“正式规格提交”“Git commit”和“后续发布”拆成可审计的不同责任，消除旧流程中 Agent 同时生成 manifest、写正式目标、touch marker 和提交 Git 的越权链。

### 责任矩阵

| 责任 | 唯一所有者 | Agent / RunLogos 边界 |
|---|---|---|
| canonical target、mode、hash、producer/validator | OpenLogos | 只读，不得补全或重排 |
| transaction control、phase、journal、receipt | OpenLogos | 只通过 CLI 公共动作消费 |
| 声明的最终内容 slot | merge-executor Agent | 只写 `agent_io.write_paths`，原子替换 |
| metadata、counter/index、dogfood、marker | OpenLogos | Agent 与 RunLogos 零写入 |
| WorkUnit 完成与 quiescent | RunLogos | 只控制何时尝试 seal，不定义 merge 成功 |
| 规格 Git commit 路径 | completed receipt | RunLogos/AI 只能提交 receipt 的 `commit_paths` |

### 提交时序

```mermaid
sequenceDiagram
    participant O as OpenLogos Transaction
    participant R as RunLogos Driver
    participant G as Git Executor
    O-->>R: Step 1: completed receipt(commit_paths, final_hashes)
    R->>R: Step 2: 校验 receipt/marker/transaction identity
    R->>G: Step 3: commit 精确 commit_paths
    G-->>R: Step 4: commit result
    R-->>O: Step 5: 后续 status 仍返回同一 receipt
```

### 步骤说明

1. 只有 OpenLogos completed receipt 能触发规格 commit；Agent done、WorkUnit done、`MERGE_PROMPT_GENERATED` 或 slot 齐全都不是成功证据。
2. RunLogos 校验 receipt schema/contract hash、transaction/plan identity、`SPEC_MERGED` hash 与每个 final hash。
3. Git 执行器只提交 receipt 精确列出的正式资源、metadata、dogfood 和 marker；transaction 私有 slot、临时文件、journal、staging、backup 不得进入 commit。
4. commit 失败不改变 transaction completed 状态；重试 Git 仍消费同一 receipt，不得重新 apply。
5. push、npm publish、tag、GitHub Release、官网发布仍是独立授权域；本机全局 candidate 安装不隐含这些授权。

### 异常与边界

#### EX-MT-09B-1：receipt 缺失或路径超集
- **触发条件**：transaction 非 completed，或 receipt `commit_paths` 包含 slot/journal/仓库外路径。
- **期望响应**：拒绝 commit，报告合同错误；不得扫描工作区猜路径。
- **副作用**：无 Git 写入。

#### EX-MT-09B-2：正式文件在 completed 后漂移
- **触发条件**：commit 前重算 final hash 与 receipt 不一致。
- **期望响应**：拒绝 commit并保留诊断；不得修改 receipt 或重跑 apply 覆盖用户字节。
- **副作用**：无 Git 写入。

#### EX-MT-09B-3：RunLogos deadline 到期
- **触发条件**：宿主 watchdog 到期但 OpenLogos 仍为 collecting/waiting 或 applying/recovering。
- **期望响应**：宿主继续按 allowed actions/status 处理或报告超时，不得自行标记 completed/failed。
- **副作用**：transaction 权威不变。

### 追溯

- 场景：S09 合并事务单一权威生命周期。
- 测试：UT-S09-245～UT-S09-250、ST-S09-96～ST-S09-98。

## S09 精确 Git 提交与 stacked change 交接


### 精确提交主路径

```mermaid
sequenceDiagram
    participant O as OpenLogos
    participant R as RunLogos
    participant G as Git
    O-->>R: completed(receipt, artifact_hashes)
    R->>R: 校验双 hash 与 paths union=commit_paths
    R->>G: git add -- <逐项 commit_paths>
    G-->>R: staged paths
    R->>R: 拒绝额外 staged/unrelated dirty
    R->>G: commit
```

RunLogos 不读取内部 receipt、slot、journal 或目录扫描来扩充提交集合。任何 commit path 缺 hash、额外 hash、重复路径、绝对路径或逃逸都 fail closed。

### Stacked change/guard 交接

1. 旧 `refresh-merge-transaction-cross-repo-plan` 只占用主 worktree 与 SMOKE-core-150。
2. 新 follow-up 只占用独立 branch/worktree 与 SMOKE-core-151+。
3. 新 candidate 部署后完成 RunLogos E2E；先让旧 smoke PASS 并归档旧 slug。
4. 再让 follow-up smoke PASS 并归档新 slug。
5. 两个 archive commit 完成且主 worktree 干净后合入 follow-up branch，冲突按 completed receipts 和有效规格解决并复验。
6. 禁止复制、删除、手改 guard，禁止跨 slug 共享 verify/smoke/archive marker。

## S09 Missing-slot 修复、授权与提交边界


### 责任矩阵

| 责任方 | 允许 | 禁止 |
|---|---|---|
| OpenLogos core | preflight、结构化归因、原子 reopen、seal/apply/recover | 猜测错误消息、首写后 reopen |
| Merge consumer/Agent | 读取 status/next、重建 rejected target final bytes、写声明 staging、submit | 写正式 resources、transaction 私有状态、receipt/marker |
| 用户 | 在独立门批准 merge/verify/deploy/smoke/archive/push | 以 proposal/tasks 文案代替确认点 |

### Missing-slot 修复时序

```mermaid
sequenceDiagram
    participant O as OpenLogos Core
    participant C as Consumer
    participant G as Declared Staging
    participant T as Transaction

    O-->>C: retryable + phase=collecting
    C->>T: status
    T-->>C: one/more missing_slot_ids; others submitted
    C->>C: regenerate final bytes from approved Delta/effective baseline
    C->>G: temp write + fsync + atomic rename
    C->>O: submit-content --slot --file declared-path
    O->>T: verify bytes/hash; update submitted
    O-->>C: ready when all required slots present
    C->>O: seal
```

消费者不得把 retryable 解释成“修改现有 sealed slot”：只有 core 已持久化 collecting 且该 slot 出现在 missing 集合时才可重提。无关 slot 不重新生成、不重新 submit。

### Git 与制品边界

- reopen、slot 私有清理和 staging 都不是可提交规格产物。
- 只有 completed receipt 的 `commit_paths` 可以进入精确规格提交。
- legacy transaction 完成后仍按 receipt 校验 final/artifact hashes；不能因 transaction ID 沿用而跳过。
- RunLogos 的 `UT-S44-24` 修复发生在其当前提案声明 staging 中；不得直接修改正式 `logos/resources/test/core-S44-test-cases.md`。

### 授权边界

本次 plan approval 只允许 Delta。Delta 完成后的 `openlogos merge`、代码完成后的 verify、0.14.2 部署、smoke、RunLogos transaction继续、archive与push分别遵守确认点。只有明确的当前用户消息或 `--auto` standing授权可以消费对应门；proposal/decision/tasks自身不是执行授权。

### 异常

- status显示fatal/unattributable：停止，不清 slot、不abort掩盖原因。
- plan/source/before drift：停止并按稳定分类处理，不生成新 transaction规避。
- journal/recovery错误：只执行 recover/rollback路径。
- 修正后仍有内容错误：core可再次按同规则只退回新 rejected slots。

## S09-B 合并事务终态出路（abort 重建 / fatal 修复 / completed 受控重开）

> 来源变更：fix-merge-transaction-abort-recover-reopen。承接「S09-B: openlogos merge」与「S09-B 合并事务责任、提交与授权边界」：终态不再是死局，出路受控、留痕、单一权威（功能规格 §2.58；架构 §四十五）。

### 场景目标

提案的合并事务进入任一终态（aborted / fatal failed / completed）后，用户修正 delta 或发现已合并规格有误时，能经公开命令在提案内受控重来，不再依赖人工删除事务文件。

### 主时序（completed 受控重开）

```mermaid
sequenceDiagram
    participant U as 用户
    participant M as openlogos merge / merge transaction
    participant T as 合并事务状态机
    participant W as 提案目录产物

    U->>M: Step 1: merge transaction reopen --reason "<原因>" --confirm-spec-merged
    M->>T: Step 2: 准入判定（phase=completed；SPEC_MERGED 在场须确认；reason 非空）
    T->>W: Step 3: MERGE_REOPENS.jsonl 追加留痕（append-only）
    T->>W: Step 4: 旧事务归档 merge-transactions/<id>.json（receipt 可审计）
    T->>W: Step 5: 作废 SPEC_MERGED（确认路径）
    U->>M: Step 6: 修正 delta 后重跑 openlogos merge
    M->>T: Step 7: 无活跃事务 → 按当前 delta 重新规划新事务（新 id / plan / target set）
    U->>T: Step 8: submit-content → seal → apply
    T->>W: Step 9: apply 成功重写 SPEC_MERGED 与 receipt（新事实）
```

### 步骤说明

1. **用户**对 completed 事务执行 `reopen`，附非空 `--reason`；`SPEC_MERGED` 在场时另附 `--confirm-spec-merged`。
2. **合并事务状态机**按准入矩阵判定（功能规格 §2.58.3）；任一前置不满足即拒绝且零副作用。
3. **状态机**在单一动作内按序完成留痕、归档、作废——任一步失败整体不生效。
4. **用户**修正 delta 后重跑 `openlogos merge`；创建入口发现无活跃事务，按当前 delta 重新规划（aborted / fatal failed 终态走同一让位路径：归档后直接重建，无需 reopen）。
5. **用户**重走 submit-content → seal → apply；成功后 `SPEC_MERGED` 与 receipt 重写为新事实，下游按指纹自然传导收敛（C01）。

### 异常与边界

- **abort 后重跑 merge**：aborted 事务被归档让位、按当前 delta 重建新事务——即使 plan/target set 已变化也正确重规划（旧缺陷：无条件幂等返回 aborted 投影）。
- **fatal failed（非 recovery_required）**：`allowed_actions` 含 `abort`；abort 后走上一条重建。既有 `recovery_required → recover` 逐字不变。
- **completed + SPEC_MERGED 在场未附确认**：拒绝并给出可执行指引；零副作用（无留痕/归档/作废）。
- **`--reason` 缺失或空白**：拒绝——留痕必须有非空原因。
- **非 completed phase 执行 reopen**：`action_not_allowed`，既有出路不变。
- **事务文件不可读 / marker 不可判定**：fail-closed 拒绝，无任何写副作用。
- **completed + SPEC_MERGED 完好时直接重跑 merge**：拒绝静默重建，文案指向 reopen 入口——已合并事实不得被无痕覆盖。
- **重开后未重新 apply 前**：`SPEC_MERGED` 已作废，flow 派生自然退回 merge 前沿；下游既有产物保持旧值（无半新半旧），其失效由重合并后的指纹失配自然传导。

### 追溯

- 需求：AC-MTXOUT-01～07。
- 功能规格：§2.58；架构：§三十四、§四十五；根规范：`spec/change-management.md`、`spec/cli-json-output.md` 终态出路修订。
- 测试：UT-S09-289～292、ST-S09-111；安装态 SMOKE-core-181。

## S09-A 提案脚手架章节清单与「最小实现论证」段

### 场景目标

让 `openlogos change <slug>` 产出的提案模板在「变更类型」之前带一段 `## 最小实现论证`，在提案**落笔时**就要求论证「为什么不能更小」——作用在设计发生**之前**，与 change-lint 的事后观测（S35「变更类型 ↔ delta 层面观测 warning」）分管两端。

### 用户价值

「proposal 必须论证为什么不能更小」这条规矩此前只存在于少数几份 proposal 的正文里——模板没有这一段，没有任何机制提示下一个提案写它，换一个会话、换一个 agent 即丢失。进入模板后，它在每个新建提案开头出现，覆盖面高于任何 Skill 文本。

### 章节清单与插入位置

`proposalTemplate(locale, slug, module?)` 产出的章节顺序中，`## 最小实现论证` 固定插入在 `## 变更类型` **之前**、`## 变更原因` 之后。段内含三个占位提示：

1. 先检索既有机制——列出查了什么、为什么不够用；
2. 为什么不能更小；
3. 本提案主动砍掉了什么。

**zh / en 两套模板须同批改动**：两套是同一契约的两种语言载体，任何一套漏改都会使该语言的项目拿不到该段。该成对约定由 UT 断言（zh / en 各一条产物检查）。

### 该段不受任何既有检查约束

**缺段不告警、未填不告警、占位残留不告警**——三者均不影响 change-lint 结果与 exit code。两重独立原因，任一条单独成立即足够：

1. 既有占位符检查**不是泛化的 `[...]` 匹配**，而是**枚举特定占位文本**的正则。新段写什么占位文本都不在这张枚举表里——本能力**不**把它加进枚举。
2. 即便加进枚举也无用：该检查只在 canonical 章节白名单（`SECTION_ORDER`）的循环体内被调用，新段不进白名单，根本走不到那行。

实测确认：新段保留全部占位文本时，提案结构评估返回零 issue。

**因此该段是自律提示，不是受检约束。** 不得在规格、Skill 或实现中声称它「有检查兜底」。

### 不变量

1. `## 最小实现论证` **不进** canonical 必填章节集合——缺段不使 L0 完成合同失败。
2. 既有占位符检查的枚举表零改动；既有 canonical 章节的检查行为逐字节零回归。
3. 新增段不得使既有脚手架产物结构判定失败：填妥既有 canonical 章节后，该段占位全留的产物仍通过 L0。
4. 模板改动只影响此后**新建**的提案，不回溯改写任何既有提案。
5. zh / en 两套模板的章节集合与顺序保持一致。

### 异常与边界

- **产出方删除该段**：与从未写过等价，全流程零影响。此为有意的边界——本段的强制力为零，硬信号由 S35 的 warning 单独承担。
- **产出方空填该段**：同上，不告警。若观测期显示该段被普遍空填或删除，再议是否升格为 canonical 必填；升格是新增硬阻断点，须另行征得用户同意，不在本次范围。
- **既有 canonical 章节未填**：与本段无关——未填写的原始模板本就报既有的占位残留与部署字段违规，那是既有行为，**不得**为让新段的用例通过而放宽任何既有检查。

### 追溯

- 来源变更：anti-overdesign-scale-signals（刀二；刀一见 S35「变更类型 ↔ delta 层面观测 warning」）。
- 需求：`core-01-requirements.md`「S35/S09: 防过度设计的规模信号」验收条件 7–8。
- 测试：UT-S09-360、UT-S09-361。

## S09-A proposal.md 形态的单一来源约定

`proposal.md` 的形态与必填判据各有且只有一个来源，Skill 与方法论规范均不得再持有第二份。

### 约定

1. **形态唯一来源 = 脚手架**：`openlogos change <slug>` 由 `proposalTemplate`（`cli/src/i18n.ts`）
   写出的磁盘产物，是 `proposal.md` 章节集合与顺序的唯一事实源，随 CLI 版本演进。
2. **必填判据唯一来源 = change-lint**：canonical 必填章节由 `PLAN_SECTION_REGISTRY`
   （`cli/src/lib/plan-package-contract.ts`）经 L0 执行，UI/UX 声明段由 L7 执行。
   「某段是否必填」不由任何文档决定。**两者强度不同**：L0 违规挡 merge；L7 自 §2.83.1 起
   缺段仅告警、不挡 merge，只有段在场而结构损坏才 fail-closed。
3. **禁止第二份来源**：`skills/change-writer/SKILL.md`、`SKILL.en.md` 与 `spec/change-management.md`
   **不得内嵌可整块复制的 proposal 模板，也不得自列必填章节清单**。需要知道当前章节集合或必填项时，
   读脚手架产物或跑 `openlogos change-lint`。
4. **填写方式**：在脚手架产物上**原地逐段填写，禁止整篇重写**。该规则连同脚手架全部段的保真要求，
   统一写在 `skills/change-writer/SKILL.md` §canonical scaffold 保真（英文版 §Preserve the CLI
   scaffold），Step 4 指向它而不复述。
5. **保真范围限定在 `proposal.md`**：§canonical scaffold 保真的「全部段不得删除」只约束 `proposal.md`；
   `tasks.md` 按本次变更的实际范围增删 `[delta]` / `[code]` / `[deploy]`，规则以 `spec/tasks-spec.md`
   为准（纯规格 change 删除 `[code]`，纯代码 change 保留空 `[code]`）。

### 要防的失效模式

**脚手架新增一个不设门的段 → 下游按 Skill 的内嵌模板整篇重写 `proposal.md` → 该段被静默覆盖。**

三个环节缺一不可，而第三环没有任何检查会报错：

- canonical 段之所以历次幸存，只因 **L0** 硬卡着，产出方被逼着补回来——lint 掩盖了漂移，
  而不是消除了漂移。
- 本次实例：`anti-overdesign-scale-signals` 给脚手架加入的 `## 最小实现论证` 段**刻意不设门**
  （该提案决策 C03），因此它是当前唯一会静默丢失的段。
- 同型事故已发生过一次：20260914，产出方删掉「UI/UX 变更声明」段导致全自动 run 的 `openlogos merge`
  被 `ui_declaration_missing` 在 spec-exit 后挡停。当时的修法是为该段追加一条专属保留指令——
  **那是「默许整篇重写 + 逐段打补丁」路线，成本随脚手架段数线性增长，且每次都依赖有人记得加**。
  本约定取消「整篇重写」这个前提，新增段不再需要追加补丁。
- **该拦截其后已降级，使填写规则成为唯一保障**：按 §2.83.1，`ui_declaration_missing` 现为**警告**
  （进 `warnings`、不计入 violations、不影响退出码、不挡 merge），仅「段在场但结构损坏」
  （`ui_declaration_unparsable` / `ui_impact_not_boolean`）仍 fail-closed。也就是说，UI 声明段如今
  与「最小实现论证」同处一类：**门不再拦缺段，段的存续只靠「不整篇重写」这条填写规则**。
  当前真正被门守住的只有 L0 的 6 个 canonical 段——这正是本约定把保真范围覆盖到全部段的理由。

### 异常与边界

- **本约定不改变任何 lint 判据**：不动 `PLAN_SECTION_REGISTRY`、不动占位符枚举、不动 L0 / L7 行为，
  脚手架产物逐字节零回归。
- **「最小实现论证」维持不设门**：是否升格为 canonical 必填段属新增硬阻断点，须另行征得用户同意，
  不在本约定范围；其是否被真正填写，由后续提案的 `proposal.md` 观察。
- **本约定约束的是产出方行为**，无法由机器直接验证「产出方是否照做」。可机器判定的是文本事实：
  Skill 与 spec 中不存在可整块复制的模板与自列清单、保真条款覆盖非 canonical 段、脚手架产物零回归。

### 追溯

- 来源变更：single-source-proposal-scaffold。
- 前序变更：anti-overdesign-scale-signals（引入「最小实现论证」段，见 §S09-A 提案脚手架章节清单与「最小实现论证」段）。
- 测试：UT-S09-362、UT-S09-363、UT-S09-364；脚手架零回归复用 UT-S09-360。

## S09 无活跃提案时资料目录与基线 staging 的 guard 放行时序

### 场景目标

launched 项目在**没有活跃提案**时，AI 仍需完成两类不改动规格与源码的正常工作：维护 `logos/resources/reference/` 下的参考资料，以及在用户显式执行基线建立（S33 `openlogos baseline-seed`）时把逆向产物写入 run 私有 staging。guard 对这两类写入默认放行，正式规格、源码与基线事务状态仍受原规则保护。判定契约见根规范 `spec/pretooluse-guard.md` §资料目录与基线 staging 默认路径豁免。

### 参与者与前置条件

- 参与者：用户、AI（宿主会话）、PreToolUse guard（`guard-check`）、OpenLogos CLI（`baseline-seed begin/commit`）、文件系统。
- 前置：项目至少一个模块 `lifecycle: launched`；`logos/.openlogos-guard` 不存在；guard 由既有 init / sync 部署（S08），分发源为 `plugin/bin/guard-check`。

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户
    participant AI as AI 会话
    participant G as guard-check（PreToolUse）
    participant CLI as openlogos CLI
    participant FS as 文件系统

    Note over U,FS: 分支 A：维护参考资料（无提案）
    U->>AI: 整理需求素材 / 笔记到 reference
    AI->>G: Step 1: Edit/Write file_path=logos/resources/reference/**
    G->>G: Step 2: 无 guard 文件 → 归一化 rel_path → 管辖边界 → 前缀表 → R-REF
    G-->>AI: Step 3: 命中 R-REF → exit 0
    AI->>FS: 写入参考资料

    Note over U,FS: 分支 B：显式基线建立（S33，无提案）
    U->>AI: 执行 openlogos baseline-seed
    AI->>FS: Step 4: 逻辑计划 manifest 写入 logos/resources/reference/temp/（R-REF 放行）
    AI->>CLI: Step 5: openlogos baseline-seed begin --module m --manifest ...（Bash 安全白名单）
    CLI->>FS: 建 run 目录、staging、run.json（CLI 自身写入，不经 hook）
    CLI-->>AI: run_id + staging 路径
    AI->>G: Step 6: Edit/Write 或 mkdir/touch/简单重定向 → baseline-seed-runs/<run_id>/staging/**
    G->>G: Step 7: R-STAGING 逐段匹配（单层 run_id、段恰为 staging）
    G-->>AI: exit 0
    AI->>FS: 写入逆向产物到 staging
    AI->>CLI: Step 8: openlogos baseline-seed commit --module m --run-id <run_id>
    CLI->>FS: 校验 staged 字节、nonce、候选键 → 原子提交正式基线

    Note over U,FS: 分支 C：相邻受保护路径（无提案）
    AI->>G: Step 9: 写 run.json / commit-journal.json / resolved/ / backup/ / 正式规格 / 源码
    G-->>AI: exit 2 + 变更管理拦截指引（stdout JSON + stderr 双通道）
```

### 步骤说明

1. AI 以 Edit/Write 写 `logos/resources/reference/` 下任意层级文件。
2. guard 在无 guard 文件分支，用既有归一化求 `rel_path`，先判管辖边界、再判既有前缀表，再判新增规则 R-REF / R-STAGING。
3. 命中 R-REF 放行；不要求创建提案或修改白名单配置。
4. 基线建立前，begin 所需逻辑计划 manifest 写在 `logos/resources/reference/temp/` 等已豁免位置，不额外开放 run 根目录。
5. `openlogos baseline-seed begin` 属 Bash 安全白名单（`^openlogos `）；CLI 自身签发 run_id、创建 staging 并写 run 记录，返回 staging 路径（S33 既有协议不变）。
6. AI 按返回路径写入产物：Edit/Write，或 guard 可提取目标的 Bash 形态（`mkdir`/`touch`/简单重定向等）。
7. guard 对 `rel_path` 逐段匹配 R-STAGING：前 4 段固定、第 5 段为单个合法 run_id、第 6 段恰为 `staging`，后代任意；命中即放行。
8. `baseline-seed commit` 仍是正式基线的唯一写入入口，begin/commit 校验、nonce、锁与事务恢复全部不变。
9. 对 run 根状态文件、resolved、backup、`logos/resources/verify/` 其它文件、reference 之外的正式规格与源码，guard 维持原判定：无提案 exit 2。

### 异常用例

#### EX-9.31: 近似名称路径
- **触发条件**：目标为 `logos/resources/reference-evil/x.md`、`logos/resources/references/x.md`、`.../baseline-seed-runs/<run_id>/staging-backup/x`。
- **期望响应**：不命中新规则（完整段匹配），按原规则 exit 2。

#### EX-9.32: 缺 run_id 或多层伪 run 路径
- **触发条件**：`baseline-seed-runs/staging/x.md`（缺 run_id）、`baseline-seed-runs/a/b/staging/x.md`（多层）、run_id 段不满足 `^[A-Za-z0-9][A-Za-z0-9._-]*$` 或含 `..`。
- **期望响应**：不命中 R-STAGING，exit 2。

#### EX-9.33: run 根状态与恢复材料
- **触发条件**：写 `baseline-seed-runs/<run_id>/run.json`、`commit-journal.json`、`resolved/**`、`backup/**` 或 `baseline-seed-runs/<module>.commit.lock`。
- **期望响应**：exit 2；这些文件只由 CLI 写入，豁免不覆盖。

#### EX-9.34: 点段逃逸与符号链接
- **触发条件**：`logos/resources/reference/../../../src/a.ts` 等含 `..` 的路径；或 reference / staging 下存在指向 `src/` 的符号链接并以其为写入入口。
- **期望响应**：python3/node 归一化后按真实目标判定 → exit 2；`is_whitelisted_path` 的 bash 兜底分支对含点段的路径不命中新规则（只可更保守）。完整 hook 的读入与 lifecycle 解析依赖 python3 或 node（既有行为不变），兜底一致性在函数层成立，不承诺无运行时环境下完整 hook 可工作。

#### EX-9.35: Bash 混合目标
- **触发条件**：`cp logos/resources/reference/a.md src/a.md`、`mv logos/resources/verify/baseline-seed-runs/<run_id>/staging/x logos/resources/prd/x` 等任一路径为项目内非白名单。
- **期望响应**：exit 2（逐路径判定，全部允许才放行）；对未先命中 Bash 安全白名单、进入写模式检查的命令，变量展开、命令替换、管道、复合命令、`tee`/`sed -i` 等解析不出目标的形态维持无条件阻断（如 `tee logos/resources/reference/a.md`）。先命中安全白名单的命令（如 `echo x | tee ...`）按既有优先级放行，本案不改变。

#### EX-9.36: 旧版托管 guard 未更新
- **触发条件**：项目仍运行未含新规则的旧版托管 `guard-check`（未升级全局 CLI 或未执行 sync）。
- **期望响应**：两类写入仍被拦截——修复经新版本随包 guard、`openlogos init`（新建项目）与 `openlogos sync`（存量项目，S08「sync 托管 guard 资产补齐时序」）分发，不以手改项目内副本替代。

### 不变量

- 有活跃提案时的放行语义、plan 阶段原型 allowlist、管辖边界、既有前缀表、Bash 安全 / 写入模式与路径提取能力均不变。
- 不放开整个 `logos/resources/`、`verify/` 或 `baseline-seed-runs/`；不新增配置开关、审批标记或 run 状态解析。

### 追溯

- 根规范：`spec/pretooluse-guard.md` §文件路径白名单（Edit/Write 工具）、§资料目录与基线 staging 默认路径豁免、§Bash 写命令路径提取与逐路径管辖判定。
- 相关场景：S33 逆向建基线 begin → 写 run staging → commit（`core-01-requirements.md` S33）；S08「sync 托管 guard 资产补齐时序」；S09「guard-check 管辖边界与阻断输出双通道时序」「guard-check Bash 写命令路径提取与逐路径管辖判定时序」（`core-S09-change-lifecycle.md`）。
- 信息架构：`core-00-information-architecture.md` reference 目录用途。
- 测试：`core-S09-test-cases.md`「S09 guard 资料目录与基线 staging 默认豁免测试」UT-S09-365～UT-S09-372、ST-S09-147～ST-S09-148；安装态 smoke：SMOKE-core-209、SMOKE-core-210。
- 来源变更：fix-guard-reference-baseline-staging-whitelist。

## S09-F launched 无提案时 guard 按版本控制内容判定时序

> 来源变更：guard-versioned-content-scope（决策 C01、C05、C06、C07、C09、C10、C11、C12、C13、C14）。承接「S09-A: openlogos change」「S09-C: openlogos archive」与「S09 无活跃提案时资料目录与基线 staging 的 guard 放行时序」：launched 且无活跃提案时，guard 不再按命令文字猜测写入目标，而以「是否改动了会进入版本控制的内容」为判据。判定合同见根规范 `spec/pretooluse-guard.md`，Cursor 接线见根规范 `spec/cursor-plugin.md`。

### 场景目标

launched 项目在没有活跃提案时：

- 依赖安装、构建产物、日志、缓存等**不入库**的写入不再被拦截，用户不必为打包、`npm ci` 等操作立案。
- 对**受保护内容**（已跟踪文件、未被忽略的新文件、`logos/resources/` 下非 exempt 文件、忽略规则来源与保护范围配置 `logos/logos.config.json`）的任何写法——Edit / Write、重定向、复合命令、`node -e`、脚本、`find -delete`——都被事前阻断或事后发现，并给出可执行的回滚或立案指引。
- 后台调用、迟到结束事件、跨会话、提案起止边界下，延迟写入既不漏报，合法改动（独立 git 调用、CLI 自身写入、提案期间改动）也不误报。
- AI 无法在用户不知情时扩大保护范围（`openlogos exempt|ignore add|remove`）：只有宿主对这一次调用弹出原生审批并由用户批准时才执行。

### 参与者与前置条件

| 别名 | 组件 | 说明 |
|---|---|---|
| U | 用户 | 在宿主原生审批界面批准或拒绝；可能在 AI 之外手动修改文件 |
| AI | AI 会话 | Claude Code / Cursor 内的 agent，发起 Edit / Write / Bash |
| H | 宿主 hook 调度 | Claude Code 的 PreToolUse / PostToolUse / PostToolUseFailure / Stop / SessionStart；Cursor 的 beforeShellExecution / afterShellExecution / afterFileEdit |
| G | guard-check | `.claude/openlogos/bin/guard-check`（PreToolUse）：事前判定、补查、拍快照、按 `permission_mode` 处理受限命令 |
| P | 事后检查引擎 | `guard-post-check.cjs`（Claude 侧 `.claude/openlogos/bin/guard-post-check.cjs`，Cursor 侧 `.cursor/hooks/openlogos-guard-post.cjs`，同一份字节）：`snapshot` / `check` / `boundary-start` / `boundary-end` |
| RT | 运行时目录 | `logos/.openlogos-runtime/`：`guard-records/<record_id>.json`（含 `generation`）与关闭墓碑 `guard-records/<record_id>.closed`、`pending-reports.jsonl`、`pending-spill/`、`reported.jsonl`（事件级去重表）、`raw-baseline.json`（已跟踪文件原始字节基线缓存）、`state.lock`（项目级锁） |
| GIT | git 工作树 | `HEAD`、索引、`git check-ignore`、`git ls-files`、`git hash-object -w --no-filters` 对象库 |
| CLI | openlogos CLI | `openlogos change` / `archive`（固定提案边界）、`openlogos exempt` / `ignore`（保护范围变更）、`openlogos sync` |

前置条件：

- 至少一个模块 `lifecycle: launched`；`logos/.openlogos-guard` 不存在（有活跃提案时的 proposal_step 收窄与 plan 阶段原型 allowlist 不变）。
- 项目根位于 git 工作树内且 git 可用；否则走 EX-9F.1 回落。
- guard、事后检查引擎与 hook 注册已由 init / sync 部署（S08）：PreToolUse 既有条目；PostToolUse matcher `Bash|PowerShell|BashOutput|TaskOutput|KillShell|TaskStop`；PostToolUseFailure matcher `Bash|PowerShell`；Stop；SessionStart 的 phase launcher 调用 `check --session-start`。不注册 SessionEnd。
- `logos/.openlogos-runtime/` 已写入 `.gitignore` 托管区块（S40）；它是 guard 自有状态，AI 不得直接写入（序 2）。

### 受保护判定 `is_protected(rel_path)`

按顺序判定，先命中先返回（与功能规格「guard 以版本控制内容为保护对象」一致）。不可豁免项（序 2～4）先于白名单与 exempt：白名单目录或 exempt 目录（如 `.claude/`、`docs/`、`logos/`）内的 `.gitignore` 与 `logos/logos.config.json` 仍受保护。

| 序 | 条件 | 结论 |
|---|---|---|
| 1 | 项目根之外 | 不保护（既有管辖边界） |
| 2 | guard 自有状态 `logos/.openlogos-runtime/` | 保护（Edit / Write 恒阻断，Bash 可确定目标恒阻断；运行时文件由引擎与 CLI 写入，不进快照） |
| 3 | 保护范围来源：任意层级 `.gitignore`、git 目录 `info/exclude`、项目根内的 `core.excludesFile`、`logos/logos.config.json`（即使被 git 忽略） | 保护（C14） |
| 4 | git 元数据：git 目录（`.git/` 等）下路径 | 保护 |
| 5 | 硬编码白名单 `WHITELIST_PREFIXES`（`.gitignore` 已移出） | 不保护 |
| 6 | `guard.exempt`（字段缺省时为内置默认 `logos/resources/reference/`、`logos/resources/verify/baseline-seed-runs/*/staging/`；配置损坏时视为 `[]`） | 不保护 |
| 7 | `logos/resources/` 下 | 保护，无论是否被 git 忽略（C07） |
| 8 | 已被 git 跟踪 | 保护（含被忽略目录下强制入库的文件） |
| 9 | 被 git 忽略且未跟踪 | 不保护 |
| 10 | 其余（未跟踪、未被忽略的新文件 / 目录） | 保护 |

### 时序图一：Edit / Write 事前判定与普通 Bash 事后检查

```mermaid
sequenceDiagram
    participant AI as AI 会话
    participant H as 宿主 hook 调度
    participant G as guard-check（PreToolUse）
    participant P as guard-post-check 引擎
    participant RT as 运行时目录
    participant GIT as git 工作树

    Note over AI,GIT: 分支 A：Edit / Write / MultiEdit / NotebookEdit
    AI->>H: Step 1: Edit file_path=src/a.ts（或 dist/a.txt）
    H->>G: Step 2: PreToolUse stdin（tool_name、tool_input、tool_use_id、session_id）
    G->>P: Step 3: 补查 check（所有未关闭执行记录）
    P->>RT: 发现的变化写入 pending-reports.jsonl（不阻断当前调用）
    G->>GIT: Step 4: 前提校验（launched、无 guard 文件、git 可用）→ is_protected(rel_path)（不可用 → EX-9F.1 回落）
    alt 受保护（src/a.ts 已跟踪）
        G-->>AI: Step 5a: exit 2（stdout JSON reason + stderr 变更管理指引）
    else 不保护（dist/a.txt 被忽略且未跟踪）
        G-->>AI: Step 5b: exit 0，宿主写入
    end

    Note over AI,GIT: 分支 B：普通 Bash（如 cd <根> && sed -i … src/a.js）
    AI->>H: Step 6: Bash command
    H->>G: Step 7: PreToolUse stdin
    G->>P: Step 8: 补查 check（同 Step 3）
    G->>G: Step 9: 事前轻判（受限命令？独立 git / openlogos 调用？可提取写入目标且受保护？）
    alt 重定向 / rm cp mv mkdir touch chmod chown 的目标受保护
        G-->>AI: Step 10a: exit 2（未执行）
    else 解析不出目标或目标不受保护
        G->>P: Step 10b: snapshot（record_id = tool_use_id）
        P->>GIT: Step 11: 读 HEAD、index_tree；枚举脏已跟踪、未跟踪未忽略、logos/resources/ 下被忽略非 exempt、保护范围来源、git 元数据
        P->>GIT: Step 12: git hash-object -w --no-filters --stdin-paths 按原始字节留存不可从 git 恢复的内容（单文件 ≤ 5 MiB）
        P->>RT: Step 13: 写 guard-records/<record_id>.json（closed=false）
        G-->>H: Step 14: exit 0，宿主执行命令
    end
    alt 命令成功
        H->>P: Step 15a: PostToolUse → check
    else 命令非零退出（写入后失败）
        H->>P: Step 15b: PostToolUseFailure → check（同一检查逻辑）
    end
    P->>GIT: Step 16: 逐条目按原始字节对比（新增 / 删除 / 类型变化 / 原始摘要变化；已跟踪文件对 stat 签名变化者重算原始摘要并与 raw-baseline 基线比较）
    P->>RT: Step 17: 持 state.lock，按 (path, raw_digest, 事件签名) 查去重表，登记新报告项
    alt 出现受保护变化或有待报告项
        P-->>AI: Step 18a: exit 2（变化文件与类型、归因「本次调用」、restore 子命令、回滚或 openlogos change 立案）
    else 无变化
        P-->>H: Step 18b: exit 0
    end
    P->>RT: Step 19: 非后台调用：最终对比完成后关闭并删除该执行记录

    Note over AI,GIT: 分支 C：Stop 检查点
    H->>P: Step 20: Stop → check --stop
    P-->>AI: Step 21: 有未送达项 → exit 2 送达；送达后无新项 → exit 0（stop_hook_active 不重复）
```

### 时序图一步骤说明

1. **AI** 发起 Edit / Write / MultiEdit / NotebookEdit，目标为 `file_path`（NotebookEdit 为 `notebook_path`）。
2. **宿主**以 PreToolUse 把 stdin JSON 交给 guard-check。
3. **guard-check** 先对所有未关闭执行记录做补查：发现的变化写入待报告项，**不阻断当前调用**；当前调用是否放行仍由事前判定决定。
4. **guard-check** 校验前提（launched、无 guard 文件、项目根在 git 工作树内且 git 可用；不满足走 EX-9F.1 回落），用既有归一化求 `rel_path`（含符号链接防逃逸），按上表 `is_protected` 判定。exempt 读取 `logos.config.json`：字段缺省用内置默认；配置无法解析或类型不符时视为 `[]` 并在 stderr 警告；单个非法条目跳过并警告。
5. **guard-check** 受保护 → exit 2，stdout `{"reason": ...}` 与 stderr 双通道给出变更管理指引；不保护 → exit 0。
6. **AI** 发起 Bash（PowerShell 同理）。
7. **宿主**以 PreToolUse 交给 guard-check。
8. **guard-check** 补查（同 Step 3）。
9. **guard-check** 事前轻判，按顺序：C14 受限命令走时序图三；可确定目标落在 guard 自有状态 → exit 2；可识别的独立 git / openlogos 调用走 Step 25 起的豁免路径；能从命令中确定写入目标的形态（既有重定向目标提取、`rm/cp/mv/mkdir/touch/chmod/chown` 路径实参提取）逐路径判定 `is_protected`。「解析不出即阻断」与「安全白名单先判放行」不再作为判定依据；`BASH_SAFE_PATTERNS` 只用于「命中只读命令且无重定向 / 复合形态时跳过拍快照」，不改变判定结果。
10. **guard-check** 可提取目标中任一受保护 → exit 2，命令不执行；否则（含 `node -e`、`python3 x.py`、`find src -delete`、`sed -i`、`npm ci`）调用引擎 `snapshot`。`record_id` 取 `tool_use_id`；缺失时为 `anon-<时间戳>-<随机>` 并标 `anonymous: true`（EX-9F.4）。
11. **引擎**持项目级锁 `state.lock` 记录 `head`、`index_tree`，并枚举快照覆盖范围（C09）：脏的已跟踪文件、未跟踪且未被忽略的文件、`logos/resources/` 下被忽略且非 exempt 的文件、保护范围来源（每次都纳入 `logos/logos.config.json`），以及 git 元数据（`git rev-parse --absolute-git-dir` 与位于项目根内的 `--git-common-dir` 下的 `config`、`info/` 与 `hooks/` 全部文件；`core.hooksPath` 指向项目根内且未跟踪的目录同样纳入；不采集 `objects/`、`refs/`、`logs/`、`index`、`HEAD`、`ORIG_HEAD`、`FETCH_HEAD`、`MERGE_*`、`packed-refs`、`*.lock`、`modules/` 下的对象库）。每个已跟踪文件（含干净文件）引用项目级原始字节基线缓存 `raw-baseline.json` 中的 `raw_oid` 作为执行前基线：缓存为每个已跟踪文件记录 `{stat 签名 (size, mtime_ns, ino, ctime_ns), raw_oid}`，首次全量建立，之后只对 stat 签名变化的文件重算，mtime 不早于缓存记录时刻的条目一律重算（racy 规避）；没有内容转换的文件其 raw_oid 与索引 blob 相同，不额外占用对象库。拿不到锁（等待超过 5 秒）时，本次调用按「整体状态采集失败」处理，走 EX-9F.1 回落判定。
12. **引擎**对快照条目与缓存重算的文件批量执行 `git hash-object -w --no-filters --stdin-paths`，按原始字节写入对象库得到 `raw_oid`（只写 `objects/`，不会被自身快照报告）；超过 5 MiB 或不可读的条目只记摘要并标 `recoverable: false`。
13. **引擎**在锁内把记录（`closed: false`，`generation` 初值）以「同目录临时文件 `*.tmp-<pid>-<rand>` + `rename`」原子写入 `logos/.openlogos-runtime/guard-records/<record_id>.json`。
14. **guard-check** exit 0，宿主执行命令。
15. **宿主**在命令结束后触发结束事件：成功为 PostToolUse，非零退出为 PostToolUseFailure；两者调用同一 `check`，命令先写后报错同样被发现。
16. **引擎**以原始字节为准逐条目对比：新增、删除、类型变化（普通文件 / 符号链接 / 目录占位）、原始字节摘要（`--no-filters`）变化都计为变化；已跟踪文件对执行后 stat 签名变化者重算原始摘要，与执行前基线比较，不再依赖过滤后的 `git diff` / `git status` 决定是否检查（过滤后的比较只作为「是否脏」的辅助信息）。因此 clean filter 下干净文件 `hello` 被改为 `HELLO`（过滤后 diff 为空）同样被发现。执行前已存在的改动以快照内容为基线，不因本次命令被计入；同一脏文件被再次修改时摘要变化即被发现（`git status` 不变也不漏）。
17. **引擎**在锁内按事件级去重键 `(path, raw_digest, 事件签名)` 查 `reported.jsonl`：事件签名取变化被观测时文件的 `(ino, ctime_ns)`，文件已删除时取 `"absent"` 加观测序号。同一事件只报一次，反复检查同一未变化状态不重复报告；检查点观测到该路径回到基线（已恢复）、该路径基线被合法更新（C10 / C13 rebase、提案边界）、或该路径出现新的事件签名（再次被写入，即使内容相同）时，清除该路径的去重条目，同一内容再次出现时重新报告。
18. **引擎**有受保护变化或待报告项 → exit 2，stderr 与 stdout JSON 给出：变化文件与类型；归因（本次调用 / 未结束的后台调用及其命令 / 无法归因）；可恢复条目的恢复命令，统一为 `node "$CLAUDE_PROJECT_DIR/.claude/openlogos/bin/guard-post-check.cjs" restore <record_id> -- <path>`（Cursor 下引擎路径为 `.cursor/hooks/openlogos-guard-post.cjs`），已跟踪干净文件同样用 raw_oid 恢复，不给出 shell 重定向或 `git checkout`；下一步（回滚或 `openlogos change <slug>` 立案）。guard 不自动执行恢复。拿不到锁时待报告项以 `O_EXCL` 写入 `pending-spill/<pid>-<时间戳>.json`，下次持锁时合并进 `pending-reports.jsonl` 后删除。
19. **引擎**对非后台调用在最终对比完成后关闭执行记录：删除记录文件并写入墓碑 `guard-records/<record_id>.closed`（保留到下一次会话开始后清理），之后对该 id 的迟到写入看到墓碑即丢弃。
20. **宿主**在 AI 结束本轮时触发 Stop，引擎执行 `check --stop`。
21. **引擎**有未送达项 → exit 2 送达；送达后若无新的未送达项则 exit 0，`stop_hook_active` 不导致重复送达。

### 时序图二：后台调用、独立 git 调用、跨会话与提案边界

```mermaid
sequenceDiagram
    participant U as 用户
    participant AI as AI 会话
    participant H as 宿主 hook 调度
    participant G as guard-check（PreToolUse）
    participant P as guard-post-check 引擎
    participant RT as 运行时目录
    participant CLI as openlogos CLI

    AI->>H: Step 22: Bash run_in_background「npm run dev」
    H->>G: PreToolUse
    G->>P: snapshot → 记录 R1（background 待定）
    H->>P: Step 23: PostToolUse 返回后台任务标识 → R1.background=true、background_task_id；不关闭
    AI->>H: Step 24: 任意工具调用（首次补查，R1 尚未写入）
    H->>G: PreToolUse
    G->>P: check：无变化，R1 保持打开（「暂未发现变化」不是结束证据）
    AI->>H: Step 25: Bash「cd <根> && git checkout feature」
    H->>G: PreToolUse：独立 git 调用，不报告
    G->>P: Step 26: 存在未关闭记录 → snapshot --rebase-only
    H->>P: Step 27: PostToolUse → check --rebase-only：只把 checkout 改动的路径在所有未关闭记录中的基线更新为调用后内容
    Note over AI,CLI: 后台进程随后改写 src/a.js（含 checkout 改过的路径）
    U->>AI: Step 28: /clear（会话结束；不注册 SessionEnd，R1 保留）
    H->>P: Step 29: 新会话 SessionStart → check --session-start（launcher 转交会话输入；接管 R1，R1 未超期，不关闭）
    P->>RT: 发现 src/a.js 变化，唯一归因 R1 → 待报告项
    P-->>AI: Step 30: 待报告项注入会话上下文（归因「未结束的后台调用 npm run dev」）
    Note over AI,CLI: 后台再改 src/b.js，尚未经任何检查
    U->>CLI: Step 31: openlogos change <slug>
    CLI->>P: Step 32: boundary-start：对所有未关闭记录对比，未报告变化（src/b.js）写入 pending-reports.jsonl
    CLI->>RT: Step 33: 写入 logos/.openlogos-guard（提案期间各检查点只维护记录，不报告新变化）
    H->>P: Step 34: 提案期间检查点：照常送达 boundary-start 存下的待报告项
    U->>CLI: Step 35: openlogos archive <slug>
    CLI->>P: Step 36: boundary-end：所有未关闭记录的基线整体更新为当时内容
    CLI->>RT: Step 37: 删除 logos/.openlogos-guard
    Note over AI,CLI: 归档后、首次检查前，后台改写 src/a.js
    H->>P: Step 38: 归档后首个检查点 check（只对比，不更新基线）→ 发现 src/a.js
    AI->>H: Step 39: BashOutput / TaskOutput 显示 R1 已完成 / 失败 / 被终止，或 KillShell / TaskStop 成功
    H->>P: Step 40: PostToolUse（后台任务工具）→ 最终对比后关闭并删除 R1
    Note over AI,CLI: 之后用户手动修改不再归到 R1
    Note over AI,CLI: 另一条后台调用 R2（已回填标识）的任务自行结束，宿主只通知模型，不产生任何工具调用
    AI->>H: Step 63: 回合结束
    H->>P: Step 64: Stop（输入含有效 background_tasks，其中没有 R2 的标识）→ 最终对比后关闭并删除 R2；标识仍在数组中的本会话后台记录保留
    Note over AI,CLI: 更早的会话留下后台记录 R0，建立已超过 7 天，该会话不再出现
    H->>P: Step 65: 任一持锁检查点 → R0 超期且不属于当前会话 → 最终对比后关闭并删除 R0
```

### 时序图二步骤说明

22. **AI** 以后台方式启动 `npm run dev`；guard-check 照常拍快照得到执行记录 R1。
23. **宿主**的 PostToolUse 返回后台任务标识；引擎把 R1 标为 `background: true` 并记录 `background_task_id`，此时**不关闭** R1。后台任务工具名与 tool_response 中的标识、结束状态字段以 Claude Code 真实 hook 输入为准。
24. **任意后续工具调用**的 PreToolUse 都触发补查；R1 暂未写入时补查无变化，R1 仍保持打开——补查时暂未发现变化、会话结束都不算执行结束证据；Stop 本身对后台记录也不算，只有它携带的后台任务现状才算（Step 64）。只要存在未关闭记录，判断某处改动是否「执行前已有」以**最早一个未关闭记录**为基线，之后出现的受保护变化不会被新快照吸收为既有改动。
25. **AI** 执行可识别的独立 git 调用：在引号外按 `&&` `||` `;` 切段，每段首词只能是 `git`、`openlogos` 或 `cd`，且 `cd` 之外至少一段为 git / openlogos；任一处出现引号外的 `|`、`>`、`<`、`$(`、反引号、`(`、`)`、单独 `&`、`<<` 即不是独立调用。独立 git 调用（含 `checkout`、`merge`、`rebase`、`stash pop`、`reset --hard`、`pull`）一律放行，不报告变化（C05、C10）。
26. **guard-check** 无未关闭记录时不拍快照；存在未关闭记录时调用 `snapshot --rebase-only`，在 git 调用前取一次状态。
27. **引擎**在调用后 `check --rebase-only`：求出本次 git 调用改动的路径，只把这些路径在**所有**未关闭记录中的基线更新为调用后内容，其余路径基线不动。后台随后再改这些路径时，内容与新基线不同，照样被发现。
28. **用户** `/clear` 或切换会话；会话结束不清理执行记录，R1 留在运行时目录。
29. **新会话**的 SessionStart 由 phase launcher 调用 `check --session-start`，并把宿主交给它的 SessionStart 输入原样经 stdin 转交引擎（引擎从中取 `session_id`）。引擎接管已有记录并继续对比；除符合 Step 65 超期关闭条件的记录外，**不关闭**任何记录——R1 建立未超过 7 天，保持打开。
30. **引擎**发现 `src/a.js` 变化：能唯一归因到 R1 时标明「未结束的后台调用」及其命令；待报告项并入 SessionStart 注入上下文，并在下一次 Bash 结束事件或 Stop 时以 exit 2 送达。
31. **用户**执行 `openlogos change <slug>`（S09-A）。
32. **CLI** 在写入 guard 文件**之前**调用引擎 `boundary-start`：对所有未关闭记录做一次对比，把尚未报告的变化存为待报告项，提案期间也不丢弃——提案开始前的后台写入不会混进提案期。引擎不存在（非 Claude / Cursor 项目或未部署）时跳过，不阻断 change。
33. **CLI** 写入 `logos/.openlogos-guard`。提案期间各检查点只维护记录（关闭、去重），不报告新变化。
34. **提案期间的检查点**照常送达 Step 32 存下的待报告项。
35. **用户**执行 `openlogos archive <slug>`（S09-C）。
36. **CLI** 在删除 guard 文件**之前**调用 `boundary-end`：所有未关闭记录的基线整体更新为当时内容，提案期间的写入不报告，归档后也不被误报。引擎不存在时跳过，不阻断 archive。
37. **CLI** 删除 guard 文件。
38. **归档后首个检查点**只对比、不更新基线；归档后、首次检查前发生的后台写入照样被发现。
39. **AI** 查询或终止后台任务；宿主工具结果确认任务已结束（完成、失败、被终止，或终止工具成功）。
40. **引擎**在该工具的 PostToolUse 中做最终对比，送达新变化后关闭并删除 R1；之后的手动修改不再被归到 R1。结束事件迟到（晚于补查）时照常最终对比后关闭，同一变化事件已报过的不再重复。
63. **后台任务自行结束**（fix-guard-background-record-never-closed）：Claude Code 的后台任务结束后由宿主直接通知模型，模型不需要再调用查询或终止类工具，因此不会出现 Step 39→40 的 PostToolUse。AI 的回合照常结束。
64. **引擎**在 Stop 中除关闭全部非后台记录外，读取输入的 `background_tasks`（宿主给出的仍在进行中的任务清单）。现状有效时，对本会话、已回填 `background_task_id` 的后台记录逐条判定：标识不在清单中 → 做最终对比，送达新变化后关闭并删除该记录；标识仍在清单中 → 保留，不读取条目的 `status`。现状无效（字段缺失、不是数组、条目形态不符）时不按本步关闭任何记录。其他会话的记录、未回填标识的记录、匿名记录不受本步影响。
65. **引擎**在每个持锁检查点（PreToolUse 补查、PostToolUse、PostToolUseFailure、Stop、SessionStart）加载未关闭记录后，把建立超过 7 天且不属于当前会话的记录做最终对比后关闭并删除（超期关闭）。它用于收掉会话退出或崩溃后没有任何后续事件的残留记录，适用于后台记录、未回填标识的记录与匿名记录；hook 输入缺少 `session_id` 时本次检查点不做超期关闭。SessionStart 的 `session_id` 来自 phase launcher 转交的宿主输入（Step 29）；launcher 拿不到有效输入时照常调用引擎但传入空输入，本次 SessionStart 不做超期关闭，由之后第一个带 `session_id` 的检查点回收。最终对比的新发现按该检查点的既有渠道当场送达或写入待报告项。

### 时序图三：保护范围变更的宿主原生审批（C14）

```mermaid
sequenceDiagram
    participant U as 用户
    participant AI as AI 会话
    participant H as 宿主 hook 调度 / 审批界面
    participant G as guard-check（PreToolUse）
    participant P as guard-post-check 引擎
    participant CLI as openlogos CLI

    AI->>H: Step 41: Bash「openlogos exempt add src/」（或 openlogos approve …、带 --force-promote 的 openlogos deploy …）
    H->>G: Step 42: PreToolUse stdin（含 permission_mode）
    G->>G: Step 43: 识别受限命令（独立调用形态，允许 cd 前缀；复合形态直接 exit 2）
    alt permission_mode 为 default 或 acceptEdits
        G-->>H: Step 44a: stdout hookSpecificOutput.permissionDecision=ask，exit 0
        H->>U: Step 45: 宿主就这一次实际工具调用弹出审批（展示命令原文）
        alt 用户批准
            U-->>H: Step 46a: 批准
            H->>CLI: Step 47: 执行命令，写 logos.config.json（ignore 另写 .gitignore 托管区块）
            H->>P: Step 48: PostToolUse → check：独立 openlogos 调用，不报告；有未关闭记录时只更新改动路径基线
        else 用户拒绝
            U-->>H: Step 46b: 拒绝 → 命令不执行，配置零写入
        end
    else bypassPermissions / dontAsk / auto / plan / 字段缺失 / 未知值 / 非交互运行
        G-->>AI: Step 44b: exit 2「当前权限模式（<mode>）下宿主不会弹出确认……请让用户在终端用 ! <命令原文> 自行执行」
    end
    AI->>P: Step 49: 伪造的授权文件、伪造的 hook 输入（如自造 PostToolUse 负载直接调用引擎）
    P-->>AI: Step 50: 不产生任何放行效果（guard 不读取任何授权文件，引擎无签发子命令）
    AI->>H: Step 50a: Edit / Write logos/environments.yaml，或 Bash 写入 / 删除 / 移动它（environment-promotion-approval）
    H->>G: PreToolUse stdin（含 permission_mode）
    G->>G: Step 50b: 登记表已配置门禁（文本含 promote_from / require_approval）？
    alt 已配置门禁且为 Edit / Write / MultiEdit，permission_mode 为 default 或 acceptEdits
        G-->>H: Step 50c: permissionDecision=ask（「该修改会改变部署门禁配置」）
        H->>U: 弹出审批；批准则修改，拒绝则零写入
    else 已配置门禁的其他情形（其他模式、字段缺失、非交互、Bash 写入 / rm / mv）
        G-->>AI: Step 50d: exit 2，提示由用户自行编辑该文件或在默认权限模式下重试
    else 未配置门禁
        G->>G: Step 50e: 按 guard.exempt（内置默认）判定，行为不变
    end
```

### 时序图三步骤说明

41. **AI** 发起受限命令：`openlogos exempt add|remove`、`openlogos ignore add|remove`（`list` 不受限），以及部署审批类命令 `openlogos approve …` 与带 `--force-promote` 的 `openlogos deploy …`（来源变更 environment-promotion-approval，决策 C05；不带 `--force-promote` 的 `openlogos deploy` 不受限）。受限范围不随提案状态变化——有活跃提案时同样适用。
42. **宿主**以 PreToolUse 交给 guard-check，hook 输入含 `permission_mode`。
43. **guard-check** 识别受限命令：必须是独立调用形态（切段规则同 C10，只允许 `cd` 前缀）；复合形态（如 `openlogos exempt add src/ && node x.js`）一律 exit 2。
44. **guard-check** 按 `permission_mode` 处理：
    - `default` 或 `acceptEdits` → stdout 输出 `{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"该命令会改变 guard 的保护范围（<命令原文>），需要您确认后执行"}}`，exit 0。部署审批类命令的 reason 按类别改写为「该命令会写入部署审批（<命令原文>）」或「该命令会越过晋级检查（<命令原文>）」，其余不变。
    - 其他值（`bypassPermissions`、`dontAsk`、`auto`、`plan`）、字段缺失、未知值或非交互运行 → exit 2，reason：「当前权限模式（<mode>）下宿主不会弹出确认，无法证明由用户批准。请让用户在终端用 `! <命令原文>` 自行执行，或切换到默认权限模式后重试；不要用对话中的口头同意替代。」依据是宿主官方 hooks 文档：`ask` 在 `bypassPermissions` / `dontAsk` 下静默放行，在非交互模式下按 `defer` 处理；实施时以真实宿主再核实。
45. **宿主**就这一次实际工具调用弹出审批，展示命令原文。
46. **用户**批准则执行；拒绝则命令不执行，`logos.config.json` 与 `.gitignore` 零写入。
47. **CLI** 按 S40 写入配置（`ignore` 另写托管区块）。
48. **引擎**在结束事件中识别独立 openlogos 调用（C13），不报告变化；存在未关闭记录时，只把它改动的路径在所有未关闭记录中的基线更新为调用后内容。`openlogos sync` 重渲染托管区块与 `.gitattributes` 走同一路径，不受限、不需要审批；`openlogos sync && node modify-source.js` 等复合调用不享受豁免。
49. **伪造尝试**：AI 在运行时目录写入任何「授权」文件，或自造 hook 负载直接调用引擎。
50. **结果**：不产生放行效果。审批只来自宿主对本次调用的原生审批；guard 不读取授权文件，引擎没有签发子命令。`--auto` / 无人值守通常运行在 `bypassPermissions` / `auto` / 非交互模式下，受限命令因此被阻断，不另设机制；宿主 driver 不得替用户批准。
50a. **AI** 以 Edit / Write / MultiEdit 修改 `logos/environments.yaml`，或以 Bash 写入（重定向、`tee`、`sed -i` 等可识别写目标的形态）、删除、移动它（来源变更 environment-promotion-approval，决策 C11）。
50b. **guard-check** 读取该文件当前内容，按文本保守识别是否已配置门禁：出现 `promote_from` 或 `require_approval` 字段名，或出现反斜杠字符（可能以 YAML 转义写出字段名）即视为已配置（误判只会多拦）；登记表加载器要求门禁字段以普通键名书写，CLI 认定的门禁因此必被识别（review delta-r1 F2）。已配置时该文件是门禁策略来源，不适用内置默认豁免或 `guard.exempt`，也不以活跃提案作为放行理由。
50c. **guard-check**（已配置门禁、Edit / Write / MultiEdit、`permission_mode` 为 `default` 或 `acceptEdits`）→ 返回 `permissionDecision: ask`，reason「该修改会改变部署门禁配置（logos/environments.yaml），需要您确认后执行」；用户批准则修改，拒绝则零写入。
50d. **guard-check**（已配置门禁的其他情形：其他模式、字段缺失、未知值、非交互运行，以及 Bash 写入 / 删除 / 移动）→ exit 2，reason 提示由用户自行编辑该文件，或切换到默认权限模式后重试；不得以对话中的口头同意替代。`--auto` / 无人值守运行因此不能「先关掉门再部署」。
50e. **guard-check**（未识别为已配置门禁：既无两个字段名也无反斜杠字符）→ 按 `guard.exempt`（含内置默认）判定，行为与引入前一致；从无门到加门的那一次修改按此放行。

### Cursor afterShellExecution 路径

51. **Cursor** 的 `beforeShellExecution` 由 `node .cursor/hooks/openlogos-runtime.cjs` 处理：受限命令返回 `{"permission":"ask",...}`；宿主在自动运行模式下是否仍弹出审批以真实宿主实测为准，实测不能保证弹出时改为 deny，并写入 `spec/cursor-plugin.md`。其余命令按 Step 9 同口径事前轻判，并调用引擎 `snapshot`。
52. **Cursor** 的 `afterShellExecution` 由 `node .cursor/hooks/openlogos-runtime.cjs shell-after` 处理，调用引擎 `check` 对比。快照用宿主输入中的调用标识关联（以实测为准，候选为 `generation_id` + 命令文本哈希）；拿不到可靠标识时建立匿名记录，不按「最近一次」猜测关联。
53. **反馈渠道**（能否注入 agent、能否以退出码阻断后续）以真实宿主实测为准；测不出来时降级为事后报告，并在 `spec/cursor-plugin.md` 中声明。
54. **文件编辑**（Cursor IDE 与 CLI）均为 `afterFileEdit` 事后报告，不承诺事前阻断；托管文案与 `cli/src/lib/cursor-adapter.ts` 不再宣称「Cursor IDE 经同一 hooks.json 获得完整 preToolUse 硬拦」。
55. **保护对象一致**：Cursor runtime 与 Claude 侧 guard 对同一组测试向量（路径 + git 状态）给出相同的「是否受保护」结论。`CURSOR_HOOK_EVENTS` 新增 `afterShellExecution`，它决定实际部署的事件；模板 `plugin-cursor/hooks/hooks.json` 同步新增该事件。引擎在包内唯一源为 `plugin/bin/guard-post-check.cjs`，部署时以同一份字节复制为 `.cursor/hooks/openlogos-guard-post.cjs`。

### 恢复与共享状态

56. **AI 或用户**执行反馈中的 `node "$CLAUDE_PROJECT_DIR/.claude/openlogos/bin/guard-post-check.cjs" restore <record_id> -- <path>`。
57. **引擎**持锁做前置校验：当前状态（是否存在、文件类型、原始摘要）必须与该报告记录的「执行后状态」完全一致；不一致则拒绝恢复、只报告，退出码 1。
58. **引擎**按执行前状态恢复：执行前是普通文件 → 在同一目录写临时文件 `.<name>.openlogos-restore-<pid>`，写入 raw 内容、设置原权限位并 fsync，再 `rename` 替换目录项（当前是符号链接时替换的是链接本身，不沿链接写入）；执行前是符号链接 → 临时链接加 `rename` 重建；执行前不存在 → 当前是普通文件或符号链接则删除目录项，当前是目录则拒绝自动恢复；执行前是普通文件、当前是目录 → 拒绝自动恢复。
59. **引擎**恢复后状态等于基线，按 Step 17 清除该路径去重条目；恢复本身不产生新报告。`restore` 只能以独立调用形态执行：允许 `cd` 前缀，`node "<引擎路径>" restore <record_id> -- <path>` 必须是唯一一段，且引擎路径等于已部署的托管路径；满足时按 C13 同等对待——该调用的 PreToolUse / PostToolUse 不报告变化，只把被恢复路径在未关闭记录中的基线改回被恢复记录中的执行前状态并清除其去重条目，其他路径不受影响。与其他命令组成复合调用（如 `restore … && echo x > other`）时不享受此豁免，按普通 Bash 处理。
60. **并发**：所有状态变更（执行记录、待报告项、去重表、原始字节基线缓存、基线更新）都在 `state.lock`（`O_CREAT|O_EXCL`，内容 `{pid, host, acquired_at}`）内进行；等锁最多 5 秒；持锁超过 30 秒且持有进程已不存在视为过期锁，可以打破。
61. **代际**：每个执行记录带 `generation`，更新时在锁内比对，代际落后的写入丢弃；已关闭记录有墓碑，迟到写入不会复活记录。
62. **中断**：状态文件一律「临时文件 + `rename`」原子落盘，读取时忽略 `*.tmp-*`，过期临时文件在下次持锁时清理；多文件更新（如对多个记录 rebase）中途中断，只留下部分记录仍为旧基线，结果是多报而不是漏报。

### 异常与边界

| 编号 | 触发条件 | 期望响应 | 副作用 / 说明 |
|---|---|---|---|
| EX-9F.1 | 项目根不在 git 工作树内，或 git 不可用（非 git 回落） | 沿用修改前的判定要素（安全白名单、写入模式、路径提取与逐路径管辖判定、解析不出即阻断）与 Edit / Write 白名单判定，但 Bash 改为**逐段判定**（verify-smoke-guard-fixes-0-15-20，决策 C04）：先剥离单 / 双引号字面量，再按顶层 `&&` `||` `;` `|` `&` 与换行拆段；只有每一段都命中安全白名单才凭白名单放行；任一段命中写入模式即对该段做路径提取与逐路径管辖判定，任一段不放行则整条阻断；命令含 `$( )`、反引号、`<( )`、heredoc 且任意位置出现写入模式时按解析不出阻断。写入段的相对目标按**有效工作目录**解析（初值为 guard cwd；字面量参数的 `cd` / `pushd` 推进有效目录，但只在从该段起以 `&&` 连续相连的条件链内有效；非字面量目录切换，或该条件链被 `;`、换行、`||`、`|`、`&` 结束后，有效目录不确定，此后写入段一律阻断）。单条命令的判定结果逐字不变。另有四处保守修改：① `.gitignore` 不在白名单内；② 不可豁免项（guard 自有状态、保护范围来源、git 元数据）受保护；③ exempt 读配置（字段缺省用内置默认，配置损坏视为 `[]`）；④ C14 受限命令按 Step 43～44 处理 | 不拍快照、不做事后检查；逐段规则见根规范 `spec/pretooluse-guard.md`「Bash 非 git 回落的复合命令逐段判定（规范性）」 |
| EX-9F.2 | 复合 git / openlogos 调用：`git status && node modify-source.js`、`openlogos sync && node modify-source.js`、`git diff > "$T"` | 不享受豁免，按普通 Bash 拍快照并事后对比；发现变化时 exit 2，反馈提示把 git / openlogos 操作拆成单独调用后重试 | git 段造成的变化与其他段无法分开，一并报告 |
| EX-9F.3 | 重定向目标可提取的复合 git 调用：`git diff > src/a.ts` | 事前轻判提取到受保护目标 → PreToolUse exit 2，命令不执行 | 不享受豁免；目标经变量给出时走 EX-9F.2 |
| EX-9F.4 | 输入缺少调用标识（`tool_use_id` 或 Cursor 可靠标识） | 建立 `anon-<时间戳>-<随机>` 匿名记录；没有标识的结束事件只触发对比，不关闭任何记录 | 匿名记录无法被任何结束事件关闭；非后台的匿名记录在 Stop 时关闭，其余保留到满足 Step 65 的超期关闭条件（建立超过 7 天且不属于当前会话），属于当前会话的不被超期关闭；期间变化以「需向用户确认」各报一次 |
| EX-9F.5 | 中断：PreToolUse 后没有结束事件 | 下一次 PreToolUse 补查或 Stop 时发现变化；PreToolUse 补查写入待报告项，不阻断当前调用 | 记录保持打开 |
| EX-9F.6 | 结束事件迟到（晚于补查到达） | 照常做最终对比后关闭；同一变化事件已报过的不重复 | 同一路径出现新的事件签名（再次被写入）时再次报告；墓碑使关闭后的迟到写入被丢弃 |
| EX-9F.7 | guard 文件不经 CLI 被删除或创建（如手动删除） | 不补做基线更新，按原基线对比；提案期间的改动以「需向用户确认」各报告一次 | 宁可多报，不静默吸收 |
| EX-9F.8 | 无法唯一归因的变化（未关闭记录期间的用户手动修改、多个未结束后台调用） | 反馈标明「可能来自未结束的后台调用或用户手动修改，需向用户确认，请勿自行回滚」，并列出这些调用 | AI 不得自行回滚；只报一次 |
| EX-9F.9 | 恢复前当前状态（是否存在、文件类型、原始摘要）与该报告记录的「执行后状态」不完全一致 | `restore` 拒绝恢复，只报告，退出码 1 | 避免冲掉之后的用户修改 |
| EX-9F.10 | 条目超过 5 MiB 或不可读 | 只记摘要，`recoverable: false`；反馈标明不可自动恢复 | 变化仍被发现 |
| EX-9F.11 | 被忽略的规格：`logos/resources/` 被 `.gitignore` 忽略（openlogos 本仓 `/logos/*` 形态） | 写入其中非 exempt 文件：Edit / Write 事前 exit 2；Bash 写入事后发现（含删除、换成符号链接） | exempt 内路径（默认 reference、基线 staging）放行 |
| EX-9F.12 | 被忽略目录下已被跟踪的文件（如 `dist/` 下强制入库的安装包） | 按已跟踪判定，写入阻断 / 事后发现 | `ignore add` 不改变其受保护状态，移出须用户自行执行 CLI 提示的命令 |
| EX-9F.13 | 修改保护范围来源：Edit 任意层级 `.gitignore`（含白名单 `.claude/` 或 exempt 目录内的）、Bash 经管道 `tee -a .git/info/exclude`、改写项目根内 `core.excludesFile` 指向的文件、Edit / Write 或 `node -e` 直接改写 `logos/logos.config.json` | Edit / Write 事前 exit 2；Bash 可确定目标时事前 exit 2，否则事后发现 | 白名单与 exempt 不能豁免；`.gitignore` 托管区块只由经审批的 `openlogos ignore` 与 sync 写入；sync 只按配置当前内容渲染、不改配置 |
| EX-9F.14 | 修改 git 元数据：`node -e` 追加 `.git/config`、写 `.git/hooks/pre-commit`、追加 `.git/info/exclude`；`core.hooksPath` 指向项目根内未跟踪目录下的钩子 | 事后发现并报告 | 独立 git 调用（如 `git config user.name x`）造成的元数据变化只更新基线（C10）；`objects/`、`refs/`、`logs/`、`index`、`HEAD`、`*.lock` 等不采集 |
| EX-9F.15 | 写 guard 自有状态 `logos/.openlogos-runtime/`（Edit / Write，或 `rm` / 重定向等可确定目标的 Bash） | 恒 exit 2 | 运行时文件只由引擎与 CLI 写入 |
| EX-9F.16 | `logos.config.json` 无法解析，或 `guard` / `guard.exempt` 类型不符 | exempt 视为 `[]`，不豁免任何路径，stderr 警告；单个非法条目跳过并警告 | 字段缺省（不存在）才用内置默认；显式 `[]` 后配置损坏，reference 仍受保护 |
| EX-9F.17 | 宿主始终不报告结束的后台任务（脱离会话的守护进程等） | 记录不属于当前会话时保留到建立超过 7 天后的下一个检查点，随后按 Step 65 超期关闭；属于当前会话且拿不到可信结束证据时一直保留（EX-9F.42）。期间受保护变化以「需向用户确认」形式各报告一次 | 已知覆盖限制，不静默放过；超期关闭后的写入见 EX-9F.44 |
| EX-9F.18 | git 自身触发的钩子改写文件；独立 git 调用执行期间后台对同一路径并发写入 | 钩子写入归属该 git 调用；并发写入随基线更新一起被吸收 | 已知残余风险，写入根规范 |
| EX-9F.19 | change / archive 时事后检查引擎不存在 | 跳过 `boundary-start` / `boundary-end`，不阻断 change / archive | 非 Claude / Cursor 项目或未部署 |
| EX-9F.20 | `--auto` 无人值守下执行受限命令 | 通常处于 `bypassPermissions` / `auto` / 非交互模式 → exit 2 | 宿主 driver 不得替用户批准 |
| EX-9F.21 | Cursor 自动运行模式下不能保证弹出审批 | 受限命令改为 deny | 以实测为准，写入 `spec/cursor-plugin.md` |
| EX-9F.22 | qoder / workbuddy / zcode 宿主 | 沿用各自按 proposal_step 收窄的保守模型，本案不改；不能保证人机审批的，受限命令视为阻断对象，未实现处在根规范「已知限制」中写明 | 行为不变 |
| EX-9F.24 | 恢复时执行前是普通文件、当前是符号链接 | 用临时文件 + `rename` 替换链接目录项，链接目标不被改写 | 不沿链接写入 |
| EX-9F.25 | 恢复时执行前不存在或为普通文件、当前是目录 | 拒绝自动恢复，只报告 | 由用户决定处理方式 |
| EX-9F.26 | 多个 PostToolUse / Stop 并发写共享状态 | 锁内串行，全部送达，无丢失、无重复 | 等锁最多 5 秒 |
| EX-9F.27 | 结束事件拿不到锁（超时） | 待报告项以 `O_EXCL` 写入 `pending-spill/`，下次持锁时合并送达 | 报告不丢失 |
| EX-9F.28 | PreToolUse 拍快照拿不到锁 | 本次调用按非 git 回落判定（EX-9F.1） | 更保守 |
| EX-9F.29 | 持锁进程被 kill，或写入中途被 kill | 持锁超过 30 秒且进程不存在 → 打破过期锁；残留 `*.tmp-*` 被忽略并在下次持锁时清理，状态仍可读 | 多文件更新中断只会多报 |
| EX-9F.30 | 记录关闭后到达的旧写入（代际落后或命中墓碑） | 丢弃，记录不复活 | 墓碑保留到下一次会话开始后清理 |
| EX-9F.31 | `restore` 与其他命令组成复合调用，或引擎路径不是已部署的托管路径 | 不享受 C13 豁免，按普通 Bash 拍快照并事后对比 | 独立调用形态的 `restore` 不报告、只回置被恢复路径基线 |
| EX-9F.23 | 有意对抗的 agent（例如修改白名单内 `.claude/` 的 hook 注册） | 不在防护范围 | 威胁模型：guard 防的是 AI 无意或惯性越界；C14 保证在宿主会弹出审批的模式下，保护范围变更须经用户在宿主界面批准 |
| EX-9F.32 | 非 git 回落下以安全命令开头的复合写入：`ls && rm -rf src`、`true; rm src/x`、`cd <项目根> && sed -i … src/x` | 逐段判定：写入段目标在项目根内且受保护 → exit 2 | 修改前整条命令先匹配安全白名单前缀而放行；本修复后被阻断 |
| EX-9F.33 | 非 git 回落下命令替换 / 反引号 / 进程替换 / heredoc 中出现写入：`echo $(rm src/x)`、`` echo `rm src/x` ``、`cat <<EOF > src/x` | 按解析不出处理，exit 2 | 不解析子 shell 内部命令（fail-closed） |
| EX-9F.34 | 非 git 回落下只读复合命令与引号内分隔符：`ls && cat x`、`git status \| head`、`echo "a && rm b"` | 每段命中安全白名单或未命中写入模式 → 放行；引号字面量先剥离，不按其中的分隔符拆段 | 只读命令不受收紧影响 |
| EX-9F.35 | 非 git 回落下 `cd` 后的相对写入：`cd src && rm ../src/a.ts` | `cd src` 参数为字面量且 `rm` 位于其后的连续 `&&` 条件链内 → 有效目录推进为 `<项目根>/src`；`../src/a.ts` 按其解析为 `<项目根>/src/a.ts`，受保护 → exit 2 | 若按 guard 原 cwd 解析会得到项目外路径而误放行（proposal r1 F1） |
| EX-9F.36 | 非 git 回落下目录切换不可确定后的写入：`cd src; rm ../src/a.ts`、`cd "$D" && rm a.ts`、`cd - && rm a.ts`、`cd a \|\| cd b && rm x`、`popd && rm x` | 有效目录不确定，其后任一写入段按解析不出处理 → exit 2 | 绝不以 guard 原 cwd 的解析结果作为项目外放行依据 |
| EX-9F.37 | 非 git 回落下 `cd` 后的只读段与绝对目标写入：`cd src && cat a.ts`；`cd src && rm /项目外/x` | 只读段放行；绝对目标按其本身判定（项目外交宿主权限系统，放行） | 有效目录只影响相对目标的解析 |
| EX-9F.38 | 非 git 回落下字面量 `cd` 的条件链被结束后的写入：`cd /dev/null && true; rm src/a.ts`、同一命令以换行代替 `;`、`cd src && true \|\| rm ../src/a.ts` | 条件链结束后有效目录不确定，`rm` 段按解析不出处理 → exit 2 | `cd` 失败时链内段被跳过、链外段仍在原目录执行；按假定新目录解析会把 `<项目根>/src/a.ts` 误算为项目外而放行（delta r1 F2） |
| EX-9F.39 | Stop 输入没有 `background_tasks` 字段，或字段不是数组，或数组中有条目不是带非空字符串 `id` 的对象（fix-guard-background-record-never-closed） | 现状视为无效，Step 64 不关闭任何后台记录；非后台记录照常关闭 | 字段缺失不等于空数组：宿主只在任务登记表可达时提供该字段；空数组是有效现状，表示没有进行中的任务 |
| EX-9F.40 | 本会话后台记录的标识仍在 `background_tasks` 中，但条目 `status` 不是运行中（其他值、未知值或缺失） | 记录保留，不按 Step 64 关闭 | 只看成员关系；清单本身已表达任务是否仍在进行，不由引擎按状态名重新推断 |
| EX-9F.41 | 后台记录未回填 `background_task_id`，或是匿名记录，或属于其他会话；Stop 的现状有效且不含其标识 | 不按 Step 64 关闭 | 另一个会话的现状里本来就没有这些任务，缺席不构成结束证据；这些记录只适用 Step 65 |
| EX-9F.42 | 当前会话的后台记录拿不到可信结束证据（现状一直无效，或记录未回填标识），建立已超过 7 天 | 不关闭，继续参与对比 | 当前会话豁免超期关闭；该会话仍在使用或被恢复期间记录一直保留，换到另一个会话后才适用 Step 65。不保证 7 天内收敛，不为此另设关闭依据 |
| EX-9F.43 | 其他会话的记录建立不足 7 天或恰好 7 天 | 不做超期关闭 | 满 7 天之后的检查点再关闭 |
| EX-9F.44 | 记录被超期关闭后，对应的脱离会话进程仍在运行并再次写入受保护内容 | 该写入不再归到任何记录；无其他未关闭记录时，在下一次调用建立快照时被当作执行前已有内容，不报告 | 超期关闭的代价，写入已知覆盖限制；关闭前的最终对比仍会把此前未报告的变化报告一次 |
| EX-9F.45 | 有活跃提案期间触发 Step 64 或 Step 65 | 照常做最终对比并关闭记录，不报告新变化 | 与提案期间「只维护记录」的既有口径一致；`boundary-start` 存下的待报告项照常送达 |
| EX-9F.46 | SessionStart 时 phase launcher 拿不到有效的宿主输入：stdin 是终端、为空、读取失败、不是 JSON 对象，或其中没有 `session_id`；或 Windows 下 launcher 不调用引擎 | launcher 照常完成并输出合法的 SessionStart 结果；调用引擎时传入空输入，引擎照常接管、对比并注入待报告项，但本次不做超期关闭 | 无法判断记录是否属于当前会话时不回收；超期记录由之后第一个带 `session_id` 的检查点（PreToolUse 补查、PostToolUse、PostToolUseFailure、Stop）关闭 |

### 不变量

- 有活跃提案时：proposal_step 收窄、plan 阶段原型 allowlist、既有放行语义不变；各检查点只维护执行记录（关闭、去重），不报告新变化，boundary-start 存下的待报告项照常送达。不可豁免项与 C14 在有提案时同样生效。
- 执行记录只凭宿主给出的执行结束证据关闭：非后台调用同一标识的 PostToolUse / PostToolUseFailure；后台调用的任务结束确认；Stop 时关闭全部非后台记录（Stop 表明本回合前台调用已全部结束，含被拒绝或被其他 hook 拦下的调用）。SessionEnd、补查无变化都不关闭记录。Stop 本身不关闭后台记录；只有它携带的后台任务现状有效、且本会话已回填标识的后台记录不在其中时才关闭该记录，判定只看成员关系、不看条目状态。唯一不凭结束证据的关闭是超期关闭：记录建立超过 7 天且不属于当前会话，可发生在包括 SessionStart 在内的任一持锁检查点；除此之外 SessionStart 只接管并继续对比。
- 基线只在两种情况下更新：独立 git / openlogos 调用（只更新其改动的路径）、`openlogos archive` 删除 guard 文件之前（boundary-end）。归档后的检查只对比、不更新基线。
- 每个变化事件按 `(path, raw_digest, 事件签名)` 只报一次；恢复、合法基线更新或再次写入会清除该路径的去重条目。guard 不自动执行恢复。
- 所有状态变更在 `state.lock` 内进行并原子落盘；多文件更新中途中断只会让部分记录仍是旧基线，方向是多报而不是漏报。
- guard 不新增「本次跳过 guard」等白名单以外的放行开关，不读取任何授权文件；不做完整 Shell 解析器。

### 与既有章节的关系

| 既有章节 | 被取代的表述 | 取代后的口径 | 适用模式 |
|---|---|---|---|
| 「S09 无活跃提案时资料目录与基线 staging 的 guard 放行时序」Step 2、Step 7 | R-REF / R-STAGING 为 guard 内新增的硬编码规则 | 两条规则迁入 `guard.exempt` 内置默认值，路径语义不变；用户可经 `openlogos exempt`（宿主审批）增删；配置损坏时不豁免 | 两种模式均取代 |
| 同章节 Step 5 | `openlogos baseline-seed begin` 因 `^openlogos ` 安全白名单放行 | 作为可识别的独立 openlogos 调用放行（C13），不再依赖安全白名单 | git 判据下取代；回落时沿用安全白名单 |
| 同章节 EX-9.35 | 未命中安全白名单、解析不出目标的形态（`tee`、`sed -i`、变量、复合命令）维持无条件阻断；安全白名单先判放行 | 解析不出目标的命令事前放行，由事后检查兜底；安全白名单只用于跳过拍快照，不决定放行 | git 判据下取代；回落时原表述继续生效 |
| 同章节「不变量」 | 既有前缀表、Bash 安全 / 写入模式不变 | `.gitignore` 移出白名单、不可豁免项先于白名单判定；git 判据下安全 / 写入模式不再决定最终结论 | 前半两种模式均取代；后半仅 git 判据 |

### 追溯

- 需求：`core-01-requirements.md`「guard 以版本控制内容为保护对象需求」AC-GUARD-VCS-01～19、AC-GUARD-VCS-29；「版本管理范围配置（ignore / exempt 与 init 建议忽略）需求」AC-GUARD-SCOPE-08、AC-GUARD-SCOPE-09。
- 功能规格：`core-01-feature-specs.md`「guard 以版本控制内容为保护对象」。
- 根规范：`spec/pretooluse-guard.md`（受保护内容判据、Bash 事前轻判与事后检查合同、执行记录生命周期、保护范围变更的宿主原生审批、已知覆盖限制与威胁模型）；`spec/cursor-plugin.md`（`afterShellExecution` 接线与分层能力声明）。
- 决策：C01、C05、C06、C07、C09、C10、C11、C12、C13、C14；defaults（非 git 回落、`guard.exempt` 内置默认、执行记录运行时目录、已知覆盖限制）。
- 相关场景：S09-A（change 写入 guard 前 boundary-start）、S09-C（archive 删除 guard 前 boundary-end）、S40（ignore / exempt 子命令与托管区块）、S08（hook 注册与引擎分发）。
- 测试：`core-S09-test-cases.md`「S09 guard 按版本控制内容判定测试」UT-S09-385～UT-S09-420、UT-S09-481～UT-S09-485、ST-S09-152～ST-S09-192、ST-S09-210～ST-S09-216；「S09 guard 资料目录与基线 staging 默认豁免测试」UT-S09-372（MODIFIED）。

## S09-G GUI 原型任务勾选与 plan-exit 批准门派生时序

> 来源变更：fix-prototype-plan-approval-state（决策 C03、C04；proposal r1 评审 F1）。承接「S09-A: openlogos change」的 plan 阶段与功能规格 §2.26「GUI 项目提案阶段前置 UI/UX 原型确认」。事故：token-agent 提案 `price-version-duplicate-fix`、run `drv-muzl3glb-jo25`，原型任务勾选 1/7 后被派生为 `delta-writing`，write-delta 三次被 guard 以缺少 `PLAN_APPROVED` 拦截后 `retry-exhausted`。

### 场景目标

GUI 模块（`product_type ∈ {web, desktop, mobile}`）中 `ui_impact:true` 的提案，在 plan-exit 门前产出并勾选原型任务之后：

- 阶段仍停在 plan 出口门 `ready-to-delta`，**不会**因为原型任务被勾选而进入 `delta-writing` 或 spec 出口 `ready-to-merge`；
- `status` / `next` / guard 三方对「是否已批准」的判断一致：只有 `PLAN_APPROVED` 落盘之后，才派发非原型 delta 写入；
- 半自动下默认 `next` 等待人工批准；全自动下 `next --auto` 经既有通道写入批准后再离开 plan，不再出现「派 write-delta → guard 拦截 → 重试耗尽」的死锁。

### 参与者与前置条件

| 别名 | 组件 | 说明 |
|---|---|---|
| D | AI driver / 宿主 | 读取 `next` 前沿并派发节点；全自动时以 `next --auto` 消费可跳门 |
| W | change-writer（producer） | plan 阶段产出原型并勾选对应 `[delta]` 任务；spec 阶段产出非原型 delta |
| CLI | `openlogos status` / `next` | 经 `flow-derive` 主检测器派生 `proposal_step`，经 `derivePlanState` 投影 `plan_state` |
| G | guard-check（PreToolUse） | `PLAN_APPROVED` 不存在时只放行 `deltas/prd/2-product-design/2-page-design/*.html` |
| FS | 提案目录 | `tasks.md`、`deltas/`、`PLAN_APPROVED`、`GATE_AUTO_PASSED` |

前置条件：模块 launched；活跃提案的 proposal / tasks 已脱模板（plan 就绪）；UI/UX 变更声明 `ui_impact:true`；`tasks.md` 含 `## [delta]`，其中至少一条为原型任务；`deltas/` 下仅有 `2-page-design/*.html` 原型；`PLAN_APPROVED` 不存在。

### 时序图

```mermaid
sequenceDiagram
    participant D as AI driver
    participant W as change-writer
    participant CLI as openlogos status 或 next
    participant G as guard-check
    participant FS as 提案目录

    W->>FS: Step 1: 写原型 2-page-design 下的 html 文件
    G-->>W: Step 2: PLAN_APPROVED 不存在，原型路径放行
    W->>FS: Step 3: 勾选 tasks.md 中的原型任务（部分或全部勾选）
    D->>CLI: Step 4: 读取前沿
    CLI->>FS: Step 5: 读 tasks.md、deltas、PLAN_APPROVED
    CLI->>CLI: Step 6: 已勾且 ui_impact 为真且仅原型且无批准，先于全勾判断返回 ready-to-delta
    CLI-->>D: Step 7: proposal_step=ready-to-delta，plan_gate_pending=true，plan_approved=false
    alt 半自动：默认 next
        D-->>D: Step 8a: 停在 plan-exit，等待人工批准，不派发 write-delta
    else 全自动：next --auto
        D->>CLI: Step 8b: next --auto
        CLI->>FS: Step 9: 追加 GATE_AUTO_PASSED 审计行并写入 PLAN_APPROVED
        CLI-->>D: Step 10: gate_auto_passed=true，next_node=write-delta（R4 窄例外）
        D->>W: Step 11: 派发 write-delta
        W->>FS: Step 12: 写非原型规格 delta
        G-->>W: Step 13: PLAN_APPROVED 已存在，放行
    end
    D->>CLI: Step 14: 再次读取前沿
    CLI-->>D: Step 15: 部分完成为 delta-writing，全部完成为 ready-to-merge
```

### 步骤说明

1. **Step 1～2**：plan 阶段 guard 的原型 allowlist 不变，原型 html 可以在 plan-exit 门前写入。
2. **Step 3**：producer 按「每完成一个 delta 文件立即勾选」的约定勾选原型任务。checkbox 只是执行进度，不是批准记录。
3. **Step 5～6**：主检测器在 `[delta]` 分支内、**先于**「`[delta]` 全部完成 → `ready-to-merge`」判断，对「`checked > 0`、`ui_impact` 为真、`isPrototypeOnlyDelta` 为真、`PLAN_APPROVED` 不存在」返回 `ready-to-delta`；零勾选仍走既有 `shouldEnterSpec` 分支。部分勾选（事故形态 1/7）与全部勾选（`[delta]` 只规划原型且已全勾）两条出口由这一处同时堵住。
4. **Step 7**：`plan_state` 按 `spec/cli-json-output.md` 既有派生规则输出，投影口径不变；阶段正确后 `plan_approved` 自然为 false。
5. **Step 8a**：半自动下 plan-exit 是人类确认点，driver 不得在批准前派发 write-delta。
6. **Step 8b～10**：`next --auto` 只在 `ready-to-delta` 消费 plan-exit，**先**落盘审计行与 `PLAN_APPROVED`，再按 `spec/flow-spec.md` §12.3 R4 窄例外返回 `next_node.id == "write-delta"`。重复 `--auto` 不在同一固定点追加审计；`PLAN_APPROVED` 已有合法 provenance body 时不被空写覆盖。
7. **Step 11～13**：批准落盘后，guard 放行非原型 delta，与派生阶段一致。
8. **Step 14～15**：批准后沿用既有完成语义。全部勾选形态在 Step 10 那一次响应仍为 write-delta；由于 `write-delta` 的 `done_when: section_complete:delta` 已满足，重新派生即为 `ready-to-merge`。

### 异常与边界

#### EX-9G.1：非 GUI 或 `ui_impact:false`

判据逐字节不变：「`[delta]` 已勾但零 delta 文件」仍为 `delta-writing`，零勾选零文件且无批准仍为 `ready-to-delta`。

#### EX-9G.2：出现非原型规格 delta

既有 ordering 例外照常生效：含任何非原型 delta 即视为进入 spec，本场景的门前判定不适用。

#### EX-9G.3：已有 `PLAN_APPROVED`

批准文件为空或带合法 body，均视为已批准：未全部完成为 `delta-writing`，全部完成为 `ready-to-merge`，`plan_approved=true`。

#### EX-9G.4：更高优先级阶段

已合并、已验收、已部署等位于 `[delta]` 判定之前的出口不变，存量提案不被拉回 plan；不依据历史 `GATE_AUTO_PASSED` 推断批准。

### 不变量

- 离开 plan 只有两条途径：`PLAN_APPROVED` 落盘，或出现非原型规格 delta。`[delta]` checkbox 不构成其中任何一条。
- `status` 只读：重复执行不改提案目录字节。
- 不新增 gate、marker、状态源或批准补账；guard 判据、`plan_state` 投影口径、`next --auto` 消费通道均不变。

### 追溯

- 功能规格：`core-01-feature-specs.md` §2.26.4。
- 根规范：`spec/flow-spec.md` §12.4（plan 门派生）、「ordering 例外与 flow-derive 判据」、§12.3 R4；`spec/cli-json-output.md` plan_state 派生规则（不改）。
- 决策：C03（不改 `plan_approved` 投影口径）、C04（窄判断置于全勾判断之前、不删除零勾选条件）。
- 测试：`core-S09-test-cases.md`「S09 原型任务勾选不越过 plan 批准门测试」。

## S09-H 混合生命周期项目中 initial 模块免提案写入

> 来源变更：module-lifecycle-guard（决策 C01、C02；proposal r1 评审 F1 处置）。承接「guard 按版本控制内容判定」各时序图与功能规格 §2.97；权威判据见 `spec/pretooluse-guard.md`「按文件归属的模块生命周期判定（module-lifecycle-guard，规范性）」与 `spec/agents-md.md`「混合生命周期项目的变更管理条款生成（module-lifecycle-guard）」。复现：runlogos 仓库 `core` 已 launched、新增 initial 模块 `team` 后，写 `team-01-*.md` 被 guard 拦截，只能立提案、merge 才能落盘。

### 场景目标

在同一仓库里，launched 模块走变更提案，initial 模块按 Phase 推进：

- 确定只归属 initial 模块的规格与代码，无需活跃提案即可写入；其他模块有活跃提案时也不受该提案范围限制；
- 共享配置、未归属文件、同时归属 launched 模块的文件，以及不可豁免项，仍按 launched 保护；
- AI 在会话开始时读到的 SessionStart 提示、磁盘上的 AGENTS.md / CLAUDE.md 与各宿主指令，与 hook 判定同口径；
- 全部 initial、全部 launched 的项目行为不变。

### 参与者与前置条件

| 别名 | 组件 | 说明 |
|---|---|---|
| U | 用户 | 维护 `logos-project.yaml` 的 `modules[]`（`lifecycle`、`paths`）与 `scenarios[]` |
| AI | AI 宿主会话 | 读取指令与 SessionStart 上下文，发起 Edit / Write / Bash |
| CLI | `openlogos sync` / `launch` / `init` / `adopt` | 计算生命周期视图并重写托管指令 |
| SS | SessionStart（`openlogos-phase` / Codex `session-start.sh`） | 注入按模块的提示 |
| G | PreToolUse 运行时（guard-check 与各宿主 runtime） | 事前判定，含文件归属 |
| E | 事后检查引擎 `guard-post-check.cjs` | Bash / PowerShell 结束后对比受保护变化，含文件归属 |
| FS | 项目文件 | `logos/logos-project.yaml`、`logos/.openlogos-guard`、目标文件 |

前置条件：`modules[]` 中 `core` 为 launched（`paths: ["src/**"]`），`team` 为 initial（`paths: ["team/**"]`）；`scenarios[]` 中 `S44` 的 `module` 为 `team`；项目根为 git 工作树。

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户
    participant CLI as openlogos sync
    participant SS as SessionStart
    participant AI as AI 宿主
    participant G as PreToolUse 运行时
    participant E as 事后检查引擎
    participant FS as 项目文件

    U->>CLI: Step 1: 执行 openlogos sync
    CLI->>FS: Step 2: 读 modules 与 scenarios，得到生命周期视图 mixed
    CLI->>FS: Step 3: 重写托管指令，列出 team 的豁免范围，禁令限定为 launched、共享与未归属文件
    AI->>SS: Step 4: 新会话启动
    SS->>FS: Step 5: 读 modules
    SS-->>AI: Step 6: 注入按模块提示，team 按 Phase 推进，core 变更须立案
    AI->>G: Step 7: Write team-01-requirements.md
    G->>FS: Step 8: 读 modules、scenarios，按前缀归属到 team
    G-->>AI: Step 9: team 为 initial，放行
    AI->>G: Step 10: Write team/app.ts
    G-->>AI: Step 11: paths 归属 team，放行
    AI->>G: Step 12: Write src/main.ts
    G-->>AI: Step 13: 归属 core 为 launched，按既有规则拦截
    AI->>G: Step 14: Bash 执行 node 脚本写 team/b.ts
    G->>E: Step 15: 无可确定目标，事前放行并拍快照
    E->>FS: Step 16: 结束后对比，变化 team/b.ts 归属 team
    E-->>AI: Step 17: 不报告
    U->>CLI: Step 18: openlogos change 为 core 立案
    AI->>G: Step 19: Write team/app.ts，core 提案处于 delta-writing
    G-->>AI: Step 20: initial 归属文件不受提案范围限制，放行
    AI->>G: Step 21: Write src/main.ts
    G-->>AI: Step 22: 按该宿主既有提案期规则判定，结论与修改前相同
```

### 步骤说明

1. **Step 1～3**：`sync`（以及 `init`、`init --ai-tool`、`launch`、`adopt`）通过同一 helper 读取 `logos-project.yaml` 得到生命周期视图 `initial` / `launched` / `mixed`。`mixed` 时，AGENTS.md / CLAUDE.md 托管段、各宿主指令段与 Cursor policy 在既有 launched 文字基础上新增「按模块生命周期豁免」小节，并把「无 guard 文件 → 禁止修改」「有 guard 文件 → 只能在该提案范围内修改」限定为 launched 模块文件、共享配置与未归属文件。`launch` 按目标模块切换后的状态计算视图：launch 一个模块后若仍有 initial 模块即为 `mixed`。
2. **Step 4～6**：SessionStart 在混合项目中追加按模块提示，initial 模块附豁免范围；全部 initial、全部 launched 项目文本不变。
3. **Step 7～9**：保护范围变更审批、已配置门禁的登记表、guard 自有状态三项检查先于归属判定，结论不变。随后按归属顺序（不可豁免项 → 流程产物与白名单 → 共享配置 → 前缀规格 → API 规格 → `paths`）求归属集合；`team-01-requirements.md` 的最长前缀为 `team`，`team` 为 initial，放行。
4. **Step 10～11**：`team/app.ts` 不在 `logos/resources/` 下，按 `paths` 命中 `team`，放行。
5. **Step 12～13**：`src/main.ts` 命中 `core`（launched），进入既有判定：无活跃提案时按受保护判定阻断，reason 与修改前相同。
6. **Step 14～17**：git 判据生效时，Bash 写入目标解析不出，事前放行并建执行记录；事后检查对比得到的变化逐个归属，仅归属 initial 模块的变化不报告。若同一次调用还改了 `src/main.ts`，只报告该文件。
7. **Step 18～22**：存在 `core` 的活跃提案时，initial 归属文件在活跃提案检查之前已放行，不受任何 `proposal_step`（含 plan 阶段未批准）收窄。launched 模块文件按该宿主提案期既有规则判定，本场景不改变其结论（review delta-r1 F2）：Claude Code 有活跃提案时只在 plan 阶段收窄本提案的 delta，`src/main.ts` 放行；Qoder / WorkBuddy / ZCode 按各自 `proposal_step` 表收窄，`delta-writing` 下 `src/main.ts` deny。

### 异常与边界

#### EX-9H.1：文件同时归属 initial 与 launched 模块

`core` 与 `team` 的 `paths` 都含 `shared/**` 时，`shared/protocol.ts` 的归属集合为 `{core, team}`，含 launched 模块，按 launched 保护。

#### EX-9H.2：未归属文件

`scripts/release.sh` 不命中任何 `paths`、也不是前缀规格，按 launched 保护。`logos/resources/` 下不带已登记前缀的规格同样先尝试 `paths`，仍未命中即按 launched 保护。

#### EX-9H.3：共享配置与不可豁免项

`logos/logos.config.json` 不参与归属。`team/.gitignore` 虽在 `team/**` 内，属于保护范围来源（不可豁免），按保护范围规则处理；`logos/.openlogos-runtime/` 恒阻断；已配置门禁的 `logos/environments.yaml` 走宿主原生审批。

#### EX-9H.4：Bash 多路径混合

`echo x > team/c.ts && echo y > src/main.ts`：两个目标都可确定，`team/c.ts` 为 initial 归属，`src/main.ts` 受保护 → 阻断，reason 只列 `src/main.ts`。非 git 回落时逐段判定同理；解析不出目标的段仍按既有规则阻断。

#### EX-9H.4a：目录目标

`rm -rf team/src` 只有在其下每个受 guard 保护的现存后代都归属 initial 模块时才放行。被 git 忽略但仍受保护的 `logos/resources/` 规格计入枚举：`logos/resources/prd/1-product-requirements/` 下即使只有被忽略、未跟踪的 `core-02-private.md` 属于 core，删除整个目录也按 launched 保护；被忽略且不受保护的产物（如 `team/build/`）不影响结论；枚举失败不豁免（review delta-r1 F3）。

#### EX-9H.5：事后检查

一次调用同时改了 `team/b.ts` 与 `src/x.ts`：只报告 `src/x.ts`。执行记录、待报告项与恢复命令的既有机制不变，只是 initial 归属的变化不进入待报告项。

#### EX-9H.6：initial 模块未声明 paths

`team` 未写 `paths`：`team-01-*.md` 等前缀规格放行，`team/app.ts` 归不到模块，按 launched 保护；托管指令在 `team` 条目下写明「代码仍需提案」。

#### EX-9H.7：另一模块已有活跃提案

见 Step 18～22：initial 归属文件放行，与提案处于哪个阶段无关；托管指令写明「其他模块有活跃提案时也不受该提案范围限制」。

#### EX-9H.8：API 规格

`S44-team-seats.yaml` 按 `S44` 的场景 `module`（`team`）归属；`S44` 未登记时继续按 `paths` 判定，仍未命中即按 launched 保护。场景未写 `module` 时视为 `core`。

#### EX-9H.9：yaml 不可读或 lifecycle 非法

`logos-project.yaml` 缺失或无法解析时，不做按文件判定，保持修改前的项目级行为。模块 `lifecycle` 缺省或不是 `initial` / `launched` 时，该模块不构成豁免。

### 不变量

- 只有「归属集合非空且全部为显式 `initial`」的文件才会因本场景放行；其余任何文件的结论与修改前相同。
- 不可豁免项、保护范围变更审批、部署审批受限命令先于归属判定，结论不变。
- 五个宿主运行时与事后检查引擎对同一路径的归属结论相同，以共享测试向量 `plugin/test-vectors/guard-module-lifecycle.json` 校验。
- 磁盘指令、SessionStart 与 hook 三者对 initial 模块文件的口径一致。
- 全部 initial、全部 launched 项目：判定、注入文本与生成的指令逐字节不变。不新增配置字段、hook 或判定阶段。

### 追溯

- 需求：`core-01-requirements.md`「guard 按模块生命周期判定需求」（AC-GUARD-MOD-01～10）。
- 功能规格：§2.97。
- 根规范：`spec/pretooluse-guard.md`「按文件归属的模块生命周期判定（module-lifecycle-guard，规范性）」、§判定逻辑、§版本控制内容保护与事后检查；`spec/agents-md.md`「混合生命周期项目的变更管理条款生成（module-lifecycle-guard）」；`spec/logos-project.md` §modules、§scenarios。
- 测试：`core-S09-test-cases.md`「S09 guard 按模块生命周期判定测试」（UT-S09-467～UT-S09-480、ST-S09-206～ST-S09-209）；smoke：SMOKE-core-285～SMOKE-core-288。

## S09 提案验收标准段（verify-self-sufficient-cases）

> 来源变更：verify-self-sufficient-cases（决策 C01；评审 proposal-r1 F5、proposal-r2 F5 处置）。规则权威见功能规格 §2.106.8、§2.106.9；lint 检查见 `core-S35-change-lint.md`「S35 验收标准段检查」；verify 对账见 `core-S13-verify-results.md`「S13 verify 自足：环境预检与跳过分类」。

### 场景目标

用户批准方案时，能从 proposal 一眼看出本次验收要求什么机器环境、哪些用例只在特定平台执行、哪些事要人亲手做；提案承诺的环境要求有明确的落盘责任人，并在 verify 时被核对，不会出现「文档写了、配置是空的、预检形同虚设」。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| U | 用户 | 发起提案、批准方案 |
| CLI | `openlogos change` | 生成 proposal 脚手架 |
| W | change-writer | 填写「验收标准」段 |
| T | test-writer | 给出不需要人参与的用例所需的具体环境要求 |
| I | `[code]` 实现任务 | 在活跃提案内写入 `logos/logos.config.json` 的 `verify.requirements` |
| V | `openlogos verify` | 对账与预检 |

### 前置条件

- 项目已 launched；用户执行 `openlogos change <slug>` 创建提案并写入 guard。

### 成功后置条件

- proposal 含合法的「验收标准」段；其中列出的环境要求在 `[code]` 完成后都已出现在生效的 `verify.requirements` 中，verify 对账通过。

### 时序图

```mermaid
sequenceDiagram
    actor U as 用户
    participant CLI as openlogos change
    participant W as change-writer
    participant T as test-writer
    participant I as [code] 实现任务
    participant V as openlogos verify

    U->>CLI: Step 1: openlogos change <slug>
    CLI-->>U: Step 2: proposal 脚手架含「验收标准」段与三个字段占位
    W->>T: Step 3: 咨询本次用例所需环境与平台限定
    T-->>W: Step 4: env:/command:/check: 条目、平台限定用例、人工事项
    W->>W: Step 5: 填写验收标准三个字段（环境要求即预期配置差异）
    U->>U: Step 6: plan-exit 批准方案（含验收标准）
    I->>I: Step 7: merge 后在活跃提案内写入 verify.requirements
    V->>V: Step 8: verify 对账：条目都已声明，再做环境预检
```

### 步骤说明

1. **用户** 执行 `openlogos change <slug>`。
2. **CLI** 生成的 proposal 在「决策澄清」与「变更概述」之间含「验收标准」段：自动验收环境要求、平台限定用例、需要人参与的验收（en locale：`Acceptance Criteria` 与对应三个字段）。
3. **change-writer** 向 test-writer 咨询本次涉及的用例需要什么环境、哪些只在特定平台执行、哪些需要人参与。
4. **test-writer** 返回具体条目：`env:<变量名>` / `command:<命令名>` / `check:<检查名>`（check 附检查命令与适用条件），以及平台限定用例与人工事项。
5. **change-writer** 按事实填写三个字段：没有就写「无」；环境要求写成反引号条目；人工事项在 openlogos #3 落地前用文字写明事项与预期执行环节。
6. **用户** 在 plan-exit 批准方案时一并确认验收标准。
7. **`[code]` 实现任务** 在 merge 之后、活跃提案范围内把条目写入 `logos/logos.config.json` 的 `verify.requirements`（guard 对该文件在有活跃提案时按提案范围处理；生成指令同口径，见 `spec/agents-md.md`）。
8. **verify** 先对账（条目都已声明，否则 `acceptance_requirement_undeclared`），再做环境预检。

### 异常与边界

#### EX-9I.1：提案不需要任何环境要求
- **触发条件**：本次用例只依赖项目既有工具链。
- **期望响应**：「自动验收环境要求」写「无」；verify 不对账。
- **副作用**：无。

#### EX-9I.2：在途提案没有该段
- **触发条件**：升级前创建的提案没有「验收标准」段。
- **期望响应**：change-lint 只出警告 `acceptance_criteria_missing`，不阻断；verify 不对账。
- **副作用**：无。

#### EX-9I.3：`[code]` 漏写配置
- **触发条件**：验收标准列出 `command:mvn`，`[code]` 完成后 `verify.requirements` 仍无该项。
- **期望响应**：verify 以 `acceptance_requirement_undeclared` 判 FAIL 并点名，不执行预跑命令。
- **副作用**：无。

#### EX-9I.4：试图借此修改保护范围
- **触发条件**：实现任务需要忽略或豁免某路径。
- **期望响应**：`.gitignore`、`.git/info/exclude` 与 `logos.config.json` 的 `guard` 字段仍不得直接修改，必须走 `openlogos ignore|exempt` 并经宿主原生审批；「已立案可改」只适用于其他配置字段。
- **副作用**：无。

### 追溯

- 需求：AC-VERIFY-SELF-01、AC-VERIFY-SELF-03、AC-VERIFY-SELF-09、AC-VERIFY-SELF-10。
- 功能规格：§2.106.8、§2.106.9。
- 规范与 Skill：`skills/change-writer/SKILL.md`「验收标准」段、`skills/test-writer/SKILL.md` 3c、`spec/agents-md.md`「变更管理例外文件清单与保护范围配置」。
- 测试：`core-S09-test-cases.md`（UT-S09-490 起）、`core-S08-test-cases.md`（UT-S08-90 起）、`core-S13-test-cases.md`（对账相关用例）。

## S09 人工验收记录命令受限与开关字段保护（smoke-manual-acceptance）

> 来源变更：smoke-manual-acceptance（决策 C01；沿用 D14）。规则权威见功能规格 §2.107.9、§2.107.10，`spec/pretooluse-guard.md`「受限命令」「已配置门禁的登记表」，`spec/agents-md.md`、`spec/change-management.md` 硬红线条目。本节扩展 S09-F Step 41 的受限命令清单与登记表保护，判定流程、提示形态与宿主审批路径不变。

### 场景目标

人工验收结果与人工验收开关，都只能由人产生或修改。AI 代理不能代记 `openlogos accept`，也不能改登记表来关掉人工验收；`--auto` 的 standing 授权不覆盖这两件事。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| AI | AI 代理 | 在会话中发起 Bash / Edit / Write |
| G | guard（`plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs`；qoder / workbuddy / zcode 适配层） | PreToolUse 判定 |
| H | 宿主（Claude Code 等） | `default` / `acceptEdits` 下弹出原生审批 |
| U | 用户 | 批准或拒绝；或在终端以 `! <命令>` 自行执行 |

### 时序图

```mermaid
sequenceDiagram
    participant AI as AI 代理
    participant G as guard
    participant H as 宿主
    participant U as 用户

    AI->>G: Step 1: Bash「openlogos accept --env prod --deploy … --case … --result pass」
    G->>G: Step 2: 识别受限类别 accept（任何参数形态，含 --help；bash -c 内嵌按复合形态）
    alt 独立形态且权限模式为 default / acceptEdits
        G->>H: Step 3a: 交宿主原生审批（「人工验收结果只能由人记录」）
        H->>U: Step 4: 弹窗
        U-->>H: Step 5: 批准 / 拒绝
    else 复合形态、其他模式、字段缺失或非交互
        G-->>AI: Step 3b: 阻断，提示用户以「! <命令原文>」执行或经 RunLogos 界面执行
    end
    AI->>G: Step 6: Edit logos/environments.yaml（任一环境含 manual_acceptance）
    G->>G: Step 7: 按「已配置门禁的登记表」判定，不适用 guard.exempt、不以活跃提案放行
    G->>H: Step 8: 交互模式交宿主审批，其他模式阻断
```

### 步骤说明

1. **AI** 发起 `openlogos accept …`（Step 1）。
2. **guard** 识别受限类别 `accept`，规则与 `approve` 相同：任何参数形态都受限；只允许 `cd <目录> &&` 前缀；与其他命令组合，或以 `bash -c` / `eval` 字符串内嵌，按复合形态阻断（Step 2）。
3. **guard** 在独立形态且权限模式允许时，交宿主对这一次调用弹出原生审批；否则阻断并给出提示（Step 3～5）。
4. **AI** 修改登记表时，guard 判断登记表原文是否含 `manual_acceptance` 字段名字面量（与 `promote_from` / `require_approval` 同一识别方式）。含有时，按「已配置门禁的登记表」处理：直接修改、删除、移动都须经宿主审批，否则阻断（Step 6～8）。

### 非 Claude / Cursor 宿主（评审 delta-r1 F3）

qoder（`plugin-qoder/hooks/runtime.cjs`）、workbuddy（`plugin-workbuddy/hooks/runtime.cjs`）、zcode（`plugin-zcode/runtime/hook-runtime.js`）的 `decideGuard` 不能保证弹出可靠的原生审批。它们在任何提前放行（「initial 生命周期不启用变更硬门禁」、安全命令判定、initial 模块归属）之前，先检查命令文本：出现 `openlogos accept`（任何形态）即拒绝，提示用户在终端执行或经 RunLogos 界面记录。因此在 initial 与 launched 生命周期、有无活跃提案下结论都相同，AI 都无法经这些宿主登记人工结果。部署审批类命令在这三个宿主上的既有覆盖限制不变（`spec/pretooluse-guard.md`「已知覆盖限制」第 5 条）。

### 生成指令

`openlogos init` / `sync` 生成的 AGENTS.md / CLAUDE.md「两档授权语义」硬红线新增一条（中英各一份，权威文案见 `spec/agents-md.md`）：冒烟阶段「等待人工验收」（剩余清单非空）在任何模式、含 `--auto` 下都不放行；AI 不得执行 `openlogos accept`，不得修改 `manual_acceptance` 来关闭人工验收；人记录后宿主重新驱动 smoke 即可继续。

### 异常与边界

#### EX-9M.1：`accept --help`
- **触发条件**：AI 执行 `openlogos accept --help`。
- **期望响应**：与 `approve --help` 相同，按受限命令处理。
- **副作用**：被阻断时无执行。

#### EX-9M.2：复合形态
- **触发条件**：`openlogos smoke --env prod && openlogos accept …`，或 `bash -c "openlogos accept …"`。
- **期望响应**：阻断，提示受限命令必须单独执行。
- **副作用**：整条命令不执行。

#### EX-9M.3：未写 `manual_acceptance` 的登记表
- **触发条件**：登记表没有任何门禁字段，也没有 `manual_acceptance`。
- **期望响应**：保持现有豁免，判定不变。
- **副作用**：无。

#### EX-9M.5：initial 生命周期下经 qoder / workbuddy / zcode 调用
- **触发条件**：项目为 initial 生命周期（或 launched 且命令被判为安全命令），AI 经 qoder、workbuddy 或 zcode 执行 `openlogos accept …`。
- **期望响应**：适配层返回拒绝，不进入生命周期与安全命令的提前放行。
- **副作用**：命令不执行，账本无新增 manual 记录。

#### EX-9M.4：用户在终端自行执行
- **触发条件**：用户以 `! openlogos accept …` 在会话中执行，或在普通终端执行。
- **期望响应**：不经 AI 工具调用，guard 不介入，命令按 §2.107.5 正常执行。
- **副作用**：按命令写入账本。

### 追溯

- 功能规格：§2.107.9、§2.107.10；场景：S46、S43（受限命令先例）；测试：`core-S09-test-cases.md`（UT-S09-493 起）、`core-S08-test-cases.md`（UT-S08-93 起）。

## S09 提案脚手架的「受影响场景」段（layered-verification）

> 来源变更：layered-verification（决策 C01）。规则权威见功能规格 §2.109.4；lint 检查见 `core-S35-change-lint.md`「S35 受影响场景声明与主链路小节的结构检查」；verify 的读取见 `core-S13-verify-results.md`「S13 分层验收：提案级三层集合」。

### 场景目标

写提案时就评估「这次改动会波及哪些已有场景」，把结论结构化地写进提案，随方案一起由人批准；分层开启的项目据此确定提案级验收要跑哪些场景的用例。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| U | 用户 | 发起提案、批准方案 |
| CLI | `openlogos change` | 生成 proposal 脚手架 |
| W | change-writer | 评估并填写「受影响场景」段 |
| L | `openlogos change-lint` | 检查该段结构 |
| V | `openlogos verify` | 读取声明，计算受影响用例 |

### 前置条件

- 项目已 launched；用户执行 `openlogos change <slug>` 创建提案并写入 guard。

### 成功后置条件

- proposal 含结构合法的「受影响场景」段：`assessment` 为 `assessed` 或 `unknown`，所列场景都存在且各有理由。

### 时序图

```mermaid
sequenceDiagram
    actor U as 用户
    participant CLI as openlogos change
    participant W as change-writer
    participant L as change-lint
    participant V as openlogos verify

    U->>CLI: Step 1: openlogos change <slug>
    CLI-->>U: Step 2: 脚手架在「验收标准」之后含「受影响场景」段（assessment: pending）
    W->>W: Step 3: 从变更范围与要改的代码出发，逐个场景评估是否受波及
    W->>W: Step 4: 填写 assessment、shared_change 与 scenarios（编号 + 理由）
    L-->>W: Step 5: 结构检查（占位、非法、场景不存在 → 违规）
    U->>U: Step 6: plan-exit 批准方案（含受影响场景）
    V->>V: Step 7: 分层开启时读取声明，计算受影响用例或扩大
```

### 步骤说明

1. **用户** 执行 `openlogos change <slug>`。
2. **CLI** 生成的 proposal 在「验收标准」之后、「变更概述」之前含「受影响场景」段（en locale：`Affected Scenarios`），正文为 fenced YAML：`schema: openlogos/affected-scenarios@1`、`assessment: pending`、`shared_change: false`、`scenarios: []`。既有各段的顺序与内容不变。
3. **change-writer** 从本次变更范围和将要修改的代码出发，逐个场景判断其行为是否可能受波及。
4. **change-writer** 填写：已评估写 `assessed` 并列出场景编号与理由；说不清波及范围、或改了被多个场景共用的代码且说不清波及哪些场景时写 `shared_change: true`。`unknown` 仍是合法取值，但分层开启时提案级验收会因它判 FAIL（layered-decl-fail-and-flow-timeline，功能规格 §2.120.1），不作为「无法判断」的推荐写法。
5. **change-lint** 检查结构；`pending`、非法取值、空理由、不存在的场景编号都报违规。
6. **用户** 在 plan-exit 批准方案时一并审视受影响场景；提案改动核心流程时同时审视主链路是否需要调整。
7. **verify** 在分层开启时读取该段（§2.109.5～§2.109.7）；声明不可用且没有声明 `shared_change: true` 时，在执行预跑命令之前判 FAIL（`layered_declaration_unusable`，§2.120.1）。

### 异常与边界

#### EX-9J.1：在途提案没有该段

- **触发条件**：0.16.27 之前创建的提案。
- **期望响应**：change-lint 只出警告 `affected_scenarios_missing`，不阻断，提示文字说明分层开启时验收将判 FAIL；分层开启时 verify 在执行预跑命令之前判 FAIL（`layered_declaration_unusable`，0.16.39 起，取代此前的按 `declaration_missing` 扩大），报告提示补「受影响场景」段。
- **副作用**：无。

#### EX-9J.2：除自身触及的场景外没有受影响场景
- **触发条件**：评估后认为不波及其他场景。
- **期望响应**：`assessment: assessed`、`scenarios: []` 合法；提案 delta 触及的场景仍由 verify 自动并入。
- **副作用**：无。

#### EX-9J.3：实现阶段影响面扩大
- **触发条件**：写代码时发现需要改动声明之外的场景所依赖的代码。
- **期望响应**：更新该段（追加场景或改 `shared_change`）；verify 每次运行重新读取。
- **副作用**：无。

#### EX-9J.4：该段不是必填章节
- **触发条件**：任何提案。
- **期望响应**：`PLAN_SECTION_REGISTRY` 不含该段；段缺失不影响 `plan_ready`；段在场但违规时照 change-lint 违规处理。
- **副作用**：无。

### 追溯

- 需求：AC-VERIFY-TIER-05、AC-VERIFY-TIER-09、AC-VERIFY-TIER-21。
- 功能规格：§2.109.4。
- 规范与 Skill：`spec/change-management.md`「受影响场景」、`skills/change-writer/SKILL.md`「Step 4 补充：『受影响场景』段」。
- 测试：`core-S09-test-cases.md`（UT-S09-504 起）、`core-S35-test-cases.md`（UT-S35-231 起）。

## S09 分层验收开关命令受限（layered-status-enable）

> 来源变更：layered-status-enable（决策 C01、C03；评审 proposal-r1 F3）。规则权威见功能规格 §2.113.8、§2.113.9，`spec/pretooluse-guard.md`「分层验收开关命令受限（layered-status-enable）」，`spec/agents-md.md`「分层验收开关的生成指令（layered-status-enable）」。本节扩展 S09-F Step 41 的受限命令清单；判定流程、提示形态与宿主审批路径沿用 `openlogos ignore` / `exempt`，不新建审批机制。命令自身的行为见 `core-S13-verify-results.md`「S13 分层验收的开启与自检（layered-status-enable）」。

### 场景目标

开启或关闭分层验收会改受保护的 `logos/logos.config.json`，并改变提案级验收实际执行的用例范围。这次写入必须由用户在宿主界面确认，或由用户自己在终端执行；AI 代理不能凭对话中的口头同意完成，也不需要为此立案。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| AI | AI 代理 | 在会话中发起 Bash |
| G | guard（`plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs`；qoder / workbuddy / zcode 适配层） | 事前判定 |
| H | 宿主（Claude Code、Cursor） | 对这一次调用弹出原生审批 |
| U | 用户 | 批准或拒绝；或在终端自行执行 |
| CLI | `openlogos layered enable` / `disable` | 获准后执行，只写 `verify.layered.enabled` |

### 前置条件

- 项目已初始化。生命周期（initial / launched / mixed）与有无活跃提案都不影响结论。

### 成功后置条件

- 命令只在用户经宿主审批批准、或用户自己在终端执行时运行。
- 项目内的 guard 还是不认识这两条命令的旧版本时，命令自身拒绝写入（EX-9.45）。
- 被阻断或被拒绝时，配置文件字节不变。
- `openlogos layered status` 不受本节约束。

### 时序图

```mermaid
sequenceDiagram
    participant AI as AI 代理
    participant G as guard
    participant H as 宿主
    participant U as 用户
    participant CLI as openlogos layered

    AI->>G: Step 1: Bash「openlogos layered enable」（或 disable）
    G->>G: Step 2: 识别受限类别 layered-enable / layered-disable（先于安全白名单与独立调用豁免）
    alt Claude Code / Cursor，独立形态，宿主能保证弹出审批
        G->>H: Step 3a: 交宿主原生审批，提示该命令会开启（或关闭）分层验收
        H->>U: Step 4: 弹窗
        alt 批准
            U-->>H: Step 5a: 批准
            H->>CLI: Step 6: 执行命令
            CLI-->>AI: Step 7: 输出结果
            G->>G: Step 8: 按独立 openlogos 调用更新事后检查的基线
        else 拒绝
            U-->>H: Step 5b: 拒绝，命令不执行
        end
    else 复合或内嵌形态、其他权限模式、字段缺失、非交互运行
        G-->>AI: Step 3b: 阻断，提示用户在终端以「! <命令原文>」执行
    else qoder / workbuddy / zcode
        G-->>AI: Step 3c: 在任何提前放行之前拒绝，提示用户在终端执行
    end
    AI->>G: Step 9: Bash「openlogos layered status」
    G-->>AI: Step 10: 不受限，按既有规则判定
```

### 步骤说明

1. **AI** 发起 `openlogos layered enable` 或 `openlogos layered disable`（Step 1）。
2. **guard** 识别受限类别（Step 2）：命令文本为这两条之一即受限，任何参数形态（含 `--help`、`--format json`）都算；任何 lifecycle、任何提案状态下都受限（EX-9.40）；识别先于安全白名单与独立调用豁免。只接受独立调用，允许 `cd <目录> &&` 前缀。
3. Claude Code 在 `permission_mode` 为 `default` / `acceptEdits` 时返回 `ask`（Step 3a），提示文字按类别：`enable` 为「该命令会开启分层验收（提案级验收将只执行本提案、受影响与主链路用例）」，`disable` 为「该命令会关闭分层验收（提案级验收将恢复为项目原有的验收范围）」；关闭后的范围不一定是全量，提示不作此承诺。Cursor 的 `beforeShellExecution` 同样返回 `ask`。
4. 用户批准后宿主执行命令（Step 4～7）；执行后 guard 按独立 openlogos 调用更新基线，不把配置文件的这次变化报告为越界改动（Step 8）。用户拒绝时命令不执行。
5. 复合形态（EX-9.37）、`bash -c` / `eval` 内嵌（EX-9.38）、其他权限模式、字段缺失、未知值与非交互运行（EX-9.39）一律阻断（Step 3b），提示用户在终端以 `! <命令原文>` 自行执行，或切换到默认权限模式后重试；不得以对话中的口头同意替代。
6. qoder、workbuddy、zcode 的适配层不能保证弹出审批（Step 3c）：在 `decideGuard` 的任何提前放行（initial 生命周期、安全命令判定、initial 模块归属）之前检查命令文本，出现这两条命令即拒绝（EX-9.41）。判定位置与人工验收记录命令相同。
7. `openlogos layered status`、不带子命令的 `openlogos layered` 与未知子命令不受限（Step 9、10、EX-9.43）。
8. `openlogos next --auto` 的 standing 授权不覆盖这两条命令：无人值守运行处于不会弹出审批的模式，命令因此被阻断，由用户事后在终端执行。

### 非 Claude / Cursor 宿主

- **qoder（`plugin-qoder/hooks/runtime.cjs`）、workbuddy（`plugin-workbuddy/hooks/runtime.cjs`）、zcode（`plugin-zcode/runtime/hook-runtime.js`）**：凡 Bash / `execute_command` 的命令文本中出现 `openlogos layered enable` 或 `openlogos layered disable`（独立、复合、`bash -c` / `eval` 内嵌，任何参数形态），一律拒绝，提示「分层验收开关须由用户确认后修改：本宿主无法保证原生审批，`openlogos layered enable` / `disable` 不能经 AI 执行。请在终端执行。」initial 与 launched 生命周期、有无活跃提案下结论相同。这三个适配层对 `openlogos layered status` 照各自既有规则判定，对 `ignore` / `exempt` / `approve` 的既有判定不改，对人工验收记录命令的拒绝不变。
- **Codex / OpenCode**：没有写入拦截，工具层无法拒绝（EX-9.42）。只由生成指令约束：AI 不得执行这两条命令，请用户在终端执行。

### 生成指令

`openlogos init` / `sync` 生成的 AGENTS.md / CLAUDE.md「openlogos CLI 规则」一节末尾追加一段（中英各一份，权威文案见 `spec/agents-md.md`）。该节在 initial、launched、mixed 三种生命周期视图中都生成：Codex / OpenCode 只靠这段文字约束，initial 项目不能缺。「保护范围配置」条目的既有文字不变。内容：开启或关闭分层验收不需要立案；在 Claude Code 与 Cursor 中直接执行 `openlogos layered enable` / `openlogos layered disable`，由宿主弹出原生审批、用户批准后执行；在其他宿主中 AI 不得执行这两条命令，请用户在终端自行执行；查看状态用 `openlogos layered status`。

### 异常与边界

#### EX-9.37：复合形态
- **触发条件**：`openlogos layered enable && openlogos verify`、`openlogos layered status; openlogos layered disable` 等与其他命令组合的写法。
- **期望响应**：阻断，提示受限命令必须单独执行。
- **副作用**：整条命令不执行，配置文件不变。

#### EX-9.38：`bash -c` / `eval` 内嵌
- **触发条件**：`bash -c "openlogos layered enable"`、`eval 'openlogos layered disable'`。
- **期望响应**：按复合形态阻断。
- **副作用**：命令不执行。

#### EX-9.39：权限模式不能保证弹出审批
- **触发条件**：Claude Code 的 `permission_mode` 为 `bypassPermissions`、`dontAsk`、`auto`、`plan`，字段缺失或为未知值，或非交互运行。
- **期望响应**：阻断，提示当前权限模式下宿主不会弹出确认，请用户在终端以 `! <命令原文>` 执行，或切换到默认权限模式后重试。
- **副作用**：命令不执行。

#### EX-9.40：有活跃提案时同样受限
- **触发条件**：项目有活跃提案，guard 文件存在，AI 在提案范围内工作时发起开关命令。
- **期望响应**：与没有活跃提案时相同：独立形态且权限模式允许时交宿主审批，否则阻断。活跃提案不构成放行理由。
- **副作用**：无额外副作用。

#### EX-9.41：不能审批的宿主上的 initial 项目
- **触发条件**：项目为 initial 生命周期，AI 经 qoder、workbuddy 或 zcode 执行 `openlogos layered enable` 或 `disable`。
- **期望响应**：适配层返回拒绝，不进入「initial 生命周期不启用变更硬门禁」的提前放行。
- **副作用**：命令不执行，配置文件不变。

#### EX-9.42：Codex / OpenCode 没有命令拦截
- **触发条件**：AI 经 Codex 或 OpenCode 执行开关命令。
- **期望响应**：工具层不拦截。生成指令要求 AI 不执行、请用户在终端执行；AI 违反指令时命令会被执行，属已知限制。
- **副作用**：命令被执行时按其自身规则写入配置。

#### EX-9.43：`layered status` 与其他形态不受限
- **触发条件**：`openlogos layered status`、`openlogos layered status --format json`、不带子命令的 `openlogos layered`、未知子命令。
- **期望响应**：不按受限命令处理，按既有规则判定（独立 openlogos 调用）。
- **副作用**：无。

#### EX-9.44：用户在终端自行执行
- **触发条件**：用户以 `! openlogos layered enable` 在会话中执行，或在普通终端执行。
- **期望响应**：不经 AI 工具调用，guard 不介入，命令按功能规格 §2.113.6、§2.113.7 执行。
- **副作用**：按命令写入配置。

#### EX-9.45：全局 CLI 已升级，项目内的 guard 还是旧版本
- **触发条件**：全局 CLI 升级到含 `layered` 命令的版本，项目尚未重新 `openlogos sync`。项目内的旧 guard 不认识这两条命令，按普通的独立 openlogos 调用放行，不弹出审批。
- **期望响应**：命令自身在写入前确认本项目的托管资产是当前版本（功能规格 §2.113.8A），不是时以 1 退出（`LAYERED_SYNC_REQUIRED`），提示在本项目执行 `openlogos sync`。sync 之后项目内的 guard 更新为认识这两条命令的版本，再次执行时按 Step 2～8 交宿主审批。
- **副作用**：sync 之前配置文件字节不变。这项检查只确认安装状态，不代替审批。

### 追溯

- 需求：AC-LAYERED-CMD-15、AC-LAYERED-CMD-16、AC-LAYERED-CMD-17、AC-LAYERED-CMD-19。
- 功能规格：§2.113.8、§2.113.8A、§2.113.9。
- 相关场景：S40（保护范围变更的宿主原生审批）、S43（部署审批类受限命令）、S46（人工验收记录命令受限及其在三个适配层的提前拒绝）。
- 测试：`core-S09-test-cases.md`（UT-S09-507～UT-S09-517）、`core-S08-test-cases.md`（UT-S08-97～UT-S08-100）。

## S09 guard 事后检查排除 OpenLogos 运行时目录（guard-runtime-state-exempt）

> 来源变更：guard-runtime-state-exempt（Team 需求 openlogos #10）。规则权威见功能规格 §2.115。本节补充「S09-F launched 无提案时 guard 按版本控制内容判定时序」中的事后检查；事前判定的步骤不变。

### 场景目标

后台 watcher 写 OpenLogos 运行时目录时，事后检查不把这些变化归到当时的命令头上，不给会破坏 watcher 的恢复建议；同期真正的越界写入照常报告。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| Agent | AI 代理 | 在 Claude Code 或 Cursor 中执行命令 |
| Host | 宿主 | Claude Code（PreToolUse / PostToolUse / Stop / SessionStart）或 Cursor（beforeShellExecution / afterShellExecution） |
| Engine | 事后检查引擎 | `plugin/bin/guard-post-check.cjs` 的项目内托管副本 |
| Watcher | archive-watch | Windows 上后台写 `logos/.runtime/archive-watch/v1/` |
| State | guard 状态 | `logos/.openlogos-runtime/` 下的执行记录、待报告项、去重表、溢出项 |

### 前置条件

- launched、无活跃提案的 git 项目，已 sync 到当前引擎。

### 时序图

```mermaid
sequenceDiagram
    participant Agent
    participant Host
    participant Engine
    participant Watcher
    participant State

    Agent->>Host: Step 1 执行命令
    Host->>Engine: Step 2 事前轻判后建立执行记录（snapshot）
    Engine->>Engine: Step 3 扫描受保护状态；筛去运行时状态（保护范围来源与 git 元数据除外）
    Engine->>State: 写入执行记录
    Watcher->>Watcher: Step 4 命令执行期间写入 logos/.runtime/…
    Host->>Engine: Step 5 命令结束（PostToolUse / afterShellExecution）
    Engine->>State: 读取执行记录（含升级前建立的未关闭记录）
    Engine->>Engine: Step 6 比对基线与当前状态的路径并集；筛去运行时状态
    Engine->>State: Step 7 只为其余受保护变化写待报告项
    Host->>Engine: Step 8 送达（PostToolUse / Stop / SessionStart / shell 结束）
    Engine->>State: 读取待报告项与溢出项；送达前筛去运行时状态
    Engine-->>Host: Step 9 报告其余受保护变化与 restore 建议
```

### 步骤说明

1. **Step 1～2**：Agent 执行命令；宿主照旧做事前轻判，放行后调用引擎建立执行记录。候选采集不变（事前目录归属判定照旧使用完整候选）。
2. **Step 3**：从扫描得到的受保护状态中筛去运行时状态，不为它们写快照条目；位于 `logos/.runtime/` 下的保护范围来源与 git 元数据照常纳入。
3. **Step 4**：命令执行期间 watcher 写入运行时目录。
4. **Step 5～6**：命令结束后比对执行前基线与当前状态的路径并集，筛去运行时状态；升级前建立、仍未关闭的执行记录同样处理。
5. **Step 7**：只为其余受保护变化写待报告项与去重表。
6. **Step 8～9**：送达时读取待报告项与溢出项，送达前筛去运行时状态（含升级前已在队列中的项），其余项与 `restore` 建议照常送达。

### 异常与边界

#### EX-9.46：只读命令期间 watcher 写入
- **处理**：不报告、不返回 blocking error、不给 `restore` 建议。

#### EX-9.47：同期改动了受保护文件
- **处理**：只报告受保护文件，`restore` 建议只针对它。

#### EX-9.48：命令本身写入 `logos/.runtime/`
- **处理**：经无法事前确定目标的写法时，事后检查不报告（已知限制）；可确定目标的 Bash 写入与文件工具写入由事前判定照旧处理。

#### EX-9.49：`logos/.runtime/` 下的保护范围来源变化
- **触发**：`core.excludesFile` 指向 `logos/.runtime/excludes`，或 `logos/.runtime/` 下有 `.gitignore`。
- **处理**：不按运行时状态筛去，照常报告并给出 `restore` 建议。

#### EX-9.50：`logos/.runtime` 被替换为文件或符号链接
- **处理**：仍按字面路径判定为运行时状态，不报告；符号链接指向的项目内其他路径按其自身路径照常判定。

#### EX-9.51：补查时发现运行时状态变化
- **处理**：PreToolUse 补查与 Stop 时的检查同样筛去，不写待报告项。

#### EX-9.52：升级前已排队的待报告项、溢出项与去重条目
- **处理**：送达前筛去运行时状态项并从队列移除，不产生新报告；同批普通项照常送达。去重表中的运行时状态条目在下一次持锁保存时清除，普通条目原样保留；若项目只剩旧去重条目、执行的是免快照的只读命令，事后检查在快速返回之前预检到这些条目，取锁清理后再返回；存活进程持锁超过最长等待（过期锁判定时限加常规等锁时限）时，状态锁合同优先，本次以 0 结束并在 stderr 说明延期，清除延至持锁方释放后的下一次持锁保存。持锁操作中 git 查询失败、取不到上下文时不做筛除，去重条目与含运行时目录路径的溢出文件原样保留，待之后取得上下文时再判定。

#### EX-9.53：升级前建立、仍未关闭的执行记录
- **处理**：比对时筛去其基线中的运行时状态路径；其余路径照常比对与报告。

#### EX-9.54：混合生命周期项目的事前目录归属
- **处理**：候选采集不排除运行时状态，目录归属判定的输入与结论与引入前相同。

#### EX-9.55：Cursor `afterShellExecution`
- **处理**：调用同一引擎，行为与 Claude Code 相同；`afterFileEdit` 不受影响。

#### EX-9.56：项目尚未 sync 到新引擎
- **处理**：旧的托管副本照旧误报；sync 之后，连同升级前已排队的项一起不再送达。

### 追溯

- 需求：AC-GUARD-RT-01～07。功能规格：§2.115。规范：`spec/pretooluse-guard.md`「OpenLogos 运行时状态的事后筛选（guard-runtime-state-exempt）」与修改后的「已知覆盖限制」。
- 测试：`core-S09-test-cases.md`「S09 guard 事后检查排除 OpenLogos 运行时目录测试（guard-runtime-state-exempt）」（UT-S09-518～528、ST-S09-221～222）。

## S09 分层验收开关的档位参数（layered-lite-tier）

> 来源变更：layered-lite-tier（openlogos #15；决策 C01、C02；评审 proposal-r1 F4）。规则权威见功能规格 §2.113.6、§2.118.6、§2.118.10，`spec/pretooluse-guard.md`「分层验收开关的档位参数（layered-lite-tier）」，`spec/agents-md.md`「分层验收开关的生成指令」。本节修改「S09 分层验收开关命令受限（layered-status-enable）」。
>
> **与既有小节的关系**：受限类别、识别范围、判定位置、各宿主的处理、EX-9.37～EX-9.45 都不变。变化只有四处：`enable` 接受 `--lite`、`--proposal-only` 两个参数；写入的字段由一个变为至多三个；开启前自检按本次请求的目标档位判断主链路两项；Step 3a 的审批提示按档位区分。既有小节「参与者」表中 CLI 一行「只写 `verify.layered.enabled`」对 `enable` 以本节为准。

### 场景目标

开启简易档是比开启完整档更大的范围收窄：声明没写好也不再扩大，带 `--proposal-only` 时连受影响场景与主链路都不跑。用户在宿主界面确认的那一刻，要看得到本次开启的是哪个档位、会少跑什么；开启前的自检不应要求用户先修好一个本档位用不上的主链路小节。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| AI | AI 代理 | 在会话中发起 Bash |
| G | guard（`plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs`；qoder / workbuddy / zcode 适配层） | 事前判定；按命令中的档位参数选择审批提示 |
| H | 宿主（Claude Code、Cursor） | 对这一次调用弹出原生审批 |
| U | 用户 | 批准或拒绝；或在终端自行执行 |
| CLI | `openlogos layered enable [--lite [--proposal-only]]` | 获准后执行：按目标档位自检，写 `enabled`、`tier`、`proposal_only` |
| Check | 开启前自检（`layered-check`） | 给出就绪问题清单；主链路两项的级别随档位变化 |

### 前置条件

- 项目已初始化并已 sync（项目内的 guard 是当前版本）。生命周期与有无活跃提案都不影响结论。

### 成功后置条件

- 命令只在用户经宿主审批批准、或用户自己在终端执行时运行；用户批准时看到的提示与命令将写入的档位一致。
- 配置中的 `enabled`、`tier`、`proposal_only` 与本次请求的目标档位一致；其他键不变。
- 被阻断、被拒绝或自检不通过时，配置文件字节不变。

### 时序图

```mermaid
sequenceDiagram
    participant AI as AI 代理
    participant G as guard
    participant H as 宿主
    participant U as 用户
    participant CLI as openlogos layered enable
    participant Check as 开启前自检

    AI->>G: Step 1: Bash「openlogos layered enable --lite [--proposal-only]」
    G->>G: Step 2: 识别受限类别 layered-enable（参数不改变类别）
    G->>G: Step 3: 按命令中的 --lite、--proposal-only 选择审批提示
    alt Claude Code / Cursor，独立形态，宿主能保证弹出审批
        G->>H: Step 4a: 交宿主原生审批，提示写明档位与少跑的范围
        H->>U: Step 5: 弹窗
        U-->>H: Step 6: 批准
        H->>CLI: Step 7: 执行命令
        CLI->>CLI: Step 8: 解析参数，确定目标档位
        CLI->>Check: Step 9: 按目标档位自检
        alt 有阻塞项
            Check-->>CLI: 阻塞项清单
            CLI-->>AI: Step 10a: LAYERED_NOT_READY，不写文件
        else 没有阻塞项
            Check-->>CLI: 提示清单
            CLI->>CLI: Step 10b: 写 enabled、tier、proposal_only
            CLI-->>AI: Step 11: 输出档位、原档位与提示
        end
    else 其余形态与宿主
        G-->>AI: Step 4b: 按既有规则阻断或拒绝
    end
```

### 步骤说明

1. **AI** 发起带档位参数的 `openlogos layered enable`（Step 1）。
2. **guard** 仍把它识别为 `layered-enable`（Step 2）：任何参数形态都属于这一类别，独立调用、复合形态、内嵌形态与权限模式的判定都与既有小节相同。
3. guard 按命令文本中是否出现独立的 `--lite`、`--proposal-only` 参数选择审批提示（Step 3），与参数顺序无关：
   - `--lite`：「该命令会开启分层验收的简易档（提案级验收将只执行本提案、已识别受影响场景与主链路用例；受影响场景声明缺失或无效时不再扩大范围，全量回归须在发布前用 openlogos verify --release 完成）」；
   - `--lite --proposal-only`：「该命令会开启分层验收的简易档并只跑本提案用例（提案级验收将只执行本提案用例，不含受影响场景与主链路用例，全量回归须在发布前用 openlogos verify --release 完成）」；
   - 不带 `--lite`：既有文字不变（含只带 `--proposal-only` 的形态，EX-9.59）。
4. 能审批的宿主弹出审批（Step 4a～6）；其余形态与宿主按既有规则阻断或拒绝（Step 4b）。
5. 用户批准后宿主执行命令（Step 7）。CLI 解析参数，确定目标档位（Step 8）：不带参数为完整档；`--lite` 为简易档；`--lite --proposal-only` 为简易档且只跑本提案用例。
6. CLI 先做既有的前两项前置检查（配置可读、托管资产为当前版本），再按**目标档位**做自检（Step 9）：目标为只跑本提案用例时，主链路小节写错与超限是提示；其他目标档位下是阻塞项。
7. 有阻塞项时以 1 退出（`LAYERED_NOT_READY`），不写文件（Step 10a）。
8. 没有阻塞项时写入（Step 10b）：`enabled: true`；目标为简易档时 `tier: "lite"`，目标为完整档时已有的 `tier` 键写为 `"full"`、没有该键则不创建；目标为只跑本提案用例时 `proposal_only: true`，否则移除 `proposal_only`。配置已是目标时不写文件。
9. 输出给出写入后的档位、写入前的原值与提示（Step 11）；`runner_must_select_files` 在每次写入成功时给出。
10. `disable` 的流程不变：只写 `enabled: false`，保留 `tier` 与 `proposal_only`。

### 生成指令

`openlogos init` / `sync` 生成的「分层验收开关」一段补充：简易档用 `openlogos layered enable --lite`，只跑本提案用例再加 `--proposal-only`；这两条命令与 `openlogos layered enable` / `disable` 受同样的限制——在 Claude Code 与 Cursor 中由宿主弹出原生审批，在其他宿主中 AI 不得执行。权威文案见 `spec/agents-md.md`。三种生命周期视图都生成，只出现一次，重复 sync 零变化。

### 异常与边界

#### EX-9.57：不能审批的宿主与不能保证审批的形态
- **触发条件**：qoder、workbuddy、zcode 中执行带 `--lite` 或 `--proposal-only` 的 `openlogos layered enable`；或 Claude Code 中以复合、内嵌形态或不会弹出审批的权限模式执行。
- **期望响应**：与不带参数时相同——适配层在任何提前放行之前拒绝；Claude Code 阻断并提示用户在终端执行。新参数不构成放行理由。
- **副作用**：命令不执行，配置文件不变。

#### EX-9.58：参数顺序与其他参数
- **触发条件**：`openlogos layered enable --proposal-only --lite`、`openlogos layered enable --format json --lite`。
- **期望响应**：guard 按出现的参数选择提示，与顺序无关；CLI 按同一目标档位写入。
- **副作用**：按命令写入配置。

#### EX-9.59：`--proposal-only` 不带 `--lite`
- **触发条件**：`openlogos layered enable --proposal-only`。
- **期望响应**：guard 按不带 `--lite` 的既有提示交审批；CLI 把它判为用法错误，把用法写到标准错误并以 1 退出。`status`、`disable` 带这两个参数同样是用法错误。
- **副作用**：不写任何文件。

#### EX-9.60：主链路超限的项目开启只跑本提案用例
- **触发条件**：主链路用例条数超过上限（或主链路小节写错），执行 `openlogos layered enable --lite --proposal-only`。
- **期望响应**：开启成功；主链路问题列在输出的 `notices` 中。
- **副作用**：写入 `enabled: true`、`tier: "lite"`、`proposal_only: true`。

#### EX-9.61：从只跑本提案用例改回带主链路的档位
- **触发条件**：EX-9.60 之后主链路问题仍在，执行 `openlogos layered enable --lite` 或 `openlogos layered enable`。
- **期望响应**：以 1 退出（`LAYERED_NOT_READY`），列出主链路阻塞项并提示修复。
- **副作用**：配置文件字节不变，仍为只跑本提案用例。

#### EX-9.62：`layered status` 按实际档位给出主链路两项
- **触发条件**：同一个主链路超限的项目，配置分别为只跑本提案用例与其他档位时执行 `openlogos layered status`。
- **期望响应**：前者主链路两项为提示，`readiness.ready` 为 `true`；后者为阻塞项，`ready` 为 `false`。未开启的项目同样按配置中保留的档位判断。
- **副作用**：无。

#### EX-9.63：只改档位
- **触发条件**：已开启完整档的项目执行 `openlogos layered enable --lite`；或已开启简易档的项目执行不带参数的 `openlogos layered enable`。
- **期望响应**：写入新档位，`changed: true`，输出原档位；后者把已有的 `tier` 键写回 `"full"` 并移除 `proposal_only`。
- **副作用**：只改 `tier`、`proposal_only`，其他键不变。

#### EX-9.64：配置已是目标档位
- **触发条件**：配置已与本次请求的目标档位一致（含已开启、没有 `tier` 字段的项目执行不带参数的 `enable`）。
- **期望响应**：前置检查通过后以 0 退出，`changed: false`，不写文件。未开启、没有 `tier` 字段的项目执行不带参数的 `enable` 时只写 `enabled`，同样不创建 `tier` 键。
- **副作用**：配置文件字节与修改时间不变。

#### EX-9.65：关闭后再开启
- **触发条件**：简易档项目执行 `openlogos layered disable`，之后执行不带参数的 `openlogos layered enable`。
- **期望响应**：`disable` 保留 `tier` 与 `proposal_only`；不带参数的 `enable` 写回完整档并移除 `proposal_only`。要恢复简易档须重新带 `--lite`。
- **副作用**：按命令写入配置。

### 追溯

- 需求：AC-LAYERED-LITE-02、AC-LAYERED-LITE-09、AC-LAYERED-LITE-14、AC-LAYERED-LITE-15。
- 功能规格：§2.113.1、§2.113.6、§2.118.6、§2.118.10。
- 相关场景：S13「S13 分层验收简易档：提案级集合、空集合与全量回归提醒（layered-lite-tier）」；S08（生成指令）。
- 测试：`core-S09-test-cases.md`「S09 分层验收开关的档位参数测试（layered-lite-tier）」（UT-S09-529～541）。

## S09 分层验收开关两档（layered-two-tier-scope）

> 来源变更：layered-two-tier-scope（openlogos #22；决策 C01）。规则权威见功能规格 §2.121.5、§2.121.8，`spec/pretooluse-guard.md`「分层验收开关的档位参数」，`spec/agents-md.md`「分层验收开关的生成指令：简易档」。
>
> **与既有小节的关系**：「S09 分层验收开关的档位参数（layered-lite-tier）」中涉及 `--proposal-only` 的内容——Step 3 的第二种提示、Step 5 的第三种目标档位、Step 6「目标为只跑本提案用例时主链路两项是提示」、Step 8 写入 `proposal_only: true`、EX-9.59～EX-9.62——自 0.16.40 起以本节为准。受限类别、识别范围、各宿主的处理、EX-9.57、EX-9.63～EX-9.65 中不涉及 `proposal_only` 的部分都不变。

### 场景目标

分层验收只有两个档位，开关命令也只有两种形态：`openlogos layered enable`（完整档）与 `openlogos layered enable --lite`（简易档）。用户在宿主界面确认时看到的是这两档的真实范围：简易档只执行本提案用例与主链路用例。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| AI | AI 代理 | 在会话中发起 Bash |
| G | guard（`plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs`；qoder / workbuddy / zcode 适配层） | 事前判定；按命令中是否有 `--lite` 选择审批提示 |
| H | 宿主（Claude Code、Cursor） | 对这一次调用弹出原生审批 |
| U | 用户 | 批准或拒绝；或在终端自行执行 |
| CLI | `openlogos layered enable [--lite]` | 获准后执行：按目标档位自检，写 `enabled`、`tier`，删除残留的 `proposal_only` |
| Check | 开启前自检（`layered-check`） | 主链路两项恒为阻塞项 |

### 前置条件

- 项目已初始化并已 sync（项目内的 guard 是当前版本）。

### 成功后置条件

- 配置中的 `enabled`、`tier` 与本次请求的目标档位一致；残留的 `proposal_only` 键已删除；其他键不变。
- 带 `--proposal-only` 的命令没有写入任何文件。

### 时序图

```mermaid
sequenceDiagram
    participant AI as AI 代理
    participant G as guard
    participant H as 宿主
    participant U as 用户
    participant CLI as openlogos layered enable
    participant Check as 开启前自检

    AI->>G: Step 1: Bash「openlogos layered enable [--lite]」
    G->>G: Step 2: 识别受限类别 layered-enable
    G->>G: Step 3: 按命令中的 --lite 选择审批提示
    G->>H: Step 4: 交宿主原生审批
    H->>U: Step 5: 弹窗
    U-->>H: Step 6: 批准
    H->>CLI: Step 7: 执行命令
    CLI->>CLI: Step 8: 解析参数；--proposal-only 为用法错误
    CLI->>Check: Step 9: 自检（主链路两项为阻塞项）
    CLI->>CLI: Step 10: 写 enabled、tier，删除残留的 proposal_only
    CLI-->>AI: Step 11: 输出档位、原档位与提示
```

### 步骤说明

1. **AI** 发起 `openlogos layered enable` 或 `openlogos layered enable --lite`（Step 1）。
2. **guard** 识别为 `layered-enable`（Step 2）；按命令文本中是否有独立的 `--lite` 选择提示（Step 3）：
   - 有 `--lite`：「该命令会开启分层验收的简易档（提案级验收将只执行本提案用例与主链路用例，不评估受影响场景；全量回归须在发布前用 openlogos verify --release 完成）」；
   - 没有 `--lite`：既有文字不变。
   - 命令中出现 `--proposal-only` 时不再有单独的提示，按有无 `--lite` 选择，由 CLI 报告用法错误。
3. 能审批的宿主弹出审批，用户批准后执行（Step 4～7）；其余形态与宿主按既有规则阻断或拒绝。
4. CLI 解析参数（Step 8）：不带参数为完整档，`--lite` 为简易档；`--proposal-only` 出现在任何 `openlogos layered` 子命令上都是用法错误，以 1 退出、不写文件，错误信息说明该参数已删除。
5. 自检（Step 9）：主链路小节写错与超限在两个档位下都是阻塞项。
6. 写入（Step 10）：`enabled: true`；简易档写 `tier: "lite"`；完整档时已有的 `tier` 键写为 `"full"`、没有该键则不创建；两种情形都删除残留的 `proposal_only` 键。配置已是目标且没有残留键时不写文件。
7. 输出（Step 11）沿用既有字段；`proposal_only` 与 `previous_proposal_only` 保留，前者恒为 `false`。

### 生成指令

`openlogos init` / `sync` 生成的简易档一段改写为：简易档用 `openlogos layered enable --lite`，提案级验收只执行本提案用例与主链路用例；完整档另执行有 delta 的受影响场景；不再出现 `--proposal-only`。权威文案见 `spec/agents-md.md`。

### 异常与边界

#### EX-9.66：带 `--proposal-only` 的开关命令
- **触发条件**：`openlogos layered enable --lite --proposal-only`、`openlogos layered enable --proposal-only`，或 `status` / `disable` 带该参数。
- **期望响应**：guard 照常按受限类别处理（有 `--lite` 时给简易档提示）；获准执行后 CLI 以用法错误退出（1），错误信息说明 `--proposal-only` 已删除，并指出简易档用 `--lite`。
- **副作用**：不写任何文件。

#### EX-9.67：配置残留 `proposal_only` 时开启简易档
- **触发条件**：配置为 `{enabled: true, tier: "lite", proposal_only: true}`，执行 `openlogos layered enable --lite`。
- **期望响应**：以 0 退出，`changed: true`，删除 `proposal_only` 键。
- **副作用**：只删除该键，其他键及其顺序与取值不变。

#### EX-9.68：配置残留 `proposal_only` 时查看状态
- **触发条件**：配置中有 `proposal_only: true`，执行 `openlogos layered status`。
- **期望响应**：`config.proposal_only` 为 `false`；`warnings` 含 `layered_proposal_only_ignored`，写明实际档位；主链路两项按阻塞项列出。
- **副作用**：无。

### 追溯

- 需求：AC-LAYERED-TWO-TIER-05、06、11。
- 功能规格：§2.121.5、§2.121.8。
- 测试：`core-S09-test-cases.md`「S09 分层验收开关两档测试（layered-two-tier-scope）」。

## S09 合并目标漂移的拦截与自愈（merged-target-protection）

> 来源变更：merged-target-protection（openlogos #26；决策 C01～C10）。规则权威见功能规格 §2.123 与修改后的 §2.69.4.6；`spec/pretooluse-guard.md`「合并目标判定」；`spec/cli-json-output.md` 的 merge 与 `spec_amend` 合同。

### 场景目标

提案合并之后，AI 处置评审 finding 时要改规格。它应当只改 delta、由增量合并落盘；若直接改了主文档，guard 当场拒绝或事后报告；已经发生的漂移在不丢内容时自动采用，其余可以存补丁后按 delta 还原，流程不再停在「主文档漂移」。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| AI | AI 代理 | 处置 finding，写 delta 或误写主文档 |
| G | guard（Claude Code `guard-check`；ZCode / Qoder / WorkBuddy `decideGuard`；Cursor 与 Bash 的事后报告） | 判定写入是否命中合并目标 |
| Host | 宿主（RunLogos driver 或用户） | 读 `status` 的 `spec_amend`，决定调用 merge |
| CLI | `openlogos merge` / `openlogos status` | 漂移分类、自动采用、`--restore-drift` |
| Apply | 落盘原语（`baseline-apply`） | 按预期前态写回，部分提交时恢复 |

### 前置条件

- 活跃提案已合并（`SPEC_MERGED` 含 `merge_baseline`），尚未归档。

### 成功后置条件

- 合并目标的主文档等于最后一次成功合并或修正的结果，合并记录（`after_sha256`、`after.git_blob`、delta 摘要）与之一致。
- 发生过的直接改动若未被采用，以补丁形式保存在提案目录并被修正记录引用。

### 时序图

```mermaid
sequenceDiagram
    participant AI as AI 代理
    participant G as guard
    participant Host as 宿主
    participant CLI as openlogos merge / status
    participant Apply as 落盘原语

    AI->>G: Step 1: Write 合并目标 spec/x.md
    G-->>AI: Step 2: 拒绝：改 deltas/spec/x.md，由增量合并落盘
    AI->>AI: Step 3: 改 deltas/spec/x.md
    Host->>CLI: Step 4: status --format json
    CLI->>CLI: Step 5: 漂移分类（基线 before + 当前 delta 重新合成）
    CLI-->>Host: Step 6: spec_amend：pending、blocked_reason、drift_adoptable、drift_blocked
    Host->>CLI: Step 7: merge（全部可采用或无漂移）
    CLI->>Apply: Step 8: 写回需要写入的目标
    Apply-->>CLI: Step 9: 提交成功
    CLI-->>Host: Step 10: amended；可采用的漂移计入 drift.adopted
    Host->>CLI: Step 11: merge --restore-drift（存在不可采用的漂移）
    CLI->>CLI: Step 12: 制作补丁、记下预期前态
    CLI->>Apply: Step 13: 以预期前态写回
    CLI-->>Host: Step 14: drift-restored；补丁路径与失效标记
```

### 步骤说明

1. **Step 1～2**：活跃提案存在 `SPEC_MERGED` 且未归档时，guard 对 Edit / Write / MultiEdit / NotebookEdit 写合并目标拒绝，提示按 delta 类别表反向映射得到的 delta 文件路径（如 `logos/resources/test/x.md` → `logos/changes/<slug>/deltas/test/x.md`）；写本提案 delta 与非合并目标照常。
2. **Step 3**：AI 改对应的 delta。
3. **Step 4～6**：status 与 merge 共用漂移分类：当前字节等于以「基线 before（首次 CREATE 为空前态）+ 当前 delta」重新合成的字节即可采用。全部可采用时 `blocked_reason: null`。
4. **Step 7～10**：不带选项的 merge 对可采用的漂移不写入、计入 `drift.adopted`，其余按增量修正写回，返回 `amended`；delta 摘要未变且无漂移时 `already-merged`、零写入。
5. **Step 11～14**：存在不可采用的漂移时，`--restore-drift` 先按版本保存补丁（`reviews/drift/<修正序号>/<目标路径>.<sha 前 12 位>.patch`），再以补丁时的 sha256 为预期前态写回（摘要已变写新合成结果，未变写合并后内容）；返回 `drift-restored`，验收标记按增量修正的规则失效。

### 异常与边界

#### EX-9.69：可采用的漂移
- **触发条件**：delta 已改，合并目标被直接改成与新合成结果逐字相同的内容。
- **期望响应**：`status` 投影 `blocked_reason: null`、该目标列入 `drift_adoptable`；普通 merge 返回 `amended`，该目标计入 `drift.adopted`。

#### EX-9.70：不可采用的漂移，不带选项
- **触发条件**：delta 已再次修改（当前摘要 ≠ 记录摘要），合并目标含 delta 之外的直接改动。
- **期望响应**：`status` 投影 `blocked_reason: "drift"`、该目标列入 `drift_blocked`；merge 以 `MERGE_AMEND_DRIFT` 拒绝、零副作用，message 提示 `--restore-drift`。

#### EX-9.71：delta 没变、只有主文档被改
- **触发条件**：delta 摘要等于记录摘要，合并目标被直接修改。
- **期望响应**：不带选项时 `already-merged`、零写入（`status` 列出 `drift_blocked`）；带 `--restore-drift` 时存补丁、写回合并后内容（来源顺序见功能规格 §2.123.5），返回 `drift-restored`；再带一次时零写入。

#### EX-9.72：同一目标两次还原
- **触发条件**：同一目标先后两次不同的直接改动，各自以 `--restore-drift` 还原。
- **期望响应**：两份补丁各自保存、互不覆盖，各自被对应的修正记录引用。

#### EX-9.73：补丁之后又被保存
- **触发条件**：制作补丁之后、写回准备之前，目标再次被保存。
- **期望响应**：零写入，新内容保留，返回 `MERGE_AMEND_DRIFT_CHANGED`。

#### EX-9.74：部分提交时后一个目标被改
- **触发条件**：A 已写入，B 提交前被外部保存；或自动采用的目标 C 在 B 写入之后、写合并记录之前被再次保存。
- **期望响应**：B（或 C）保留外部内容；A 仍等于本次写入时回滚；`SPEC_MERGED` 不写入，不发布与磁盘不符的采用记录；所有已写目标回到写入前时按备份恢复标记，否则标记失效；恢复失败的标记同样列为失效；`MERGE_AMEND_DRIFT_CHANGED` 以 `stage: "partial-commit"` 列出各类目标与失效标记。

#### EX-9.75：Bash 写入或 Cursor 编辑合并目标
- **触发条件**：经 Bash 或在 Cursor 中修改合并目标。
- **期望响应**：事后检查报告漂移的目标与处理办法，不撤销修改。

#### EX-9.76：没有 SPEC_MERGED、已归档或 SPEC_MERGED 不可解析
- **触发条件**：提案未合并、已归档，或 `SPEC_MERGED` 不可解析、没有 `merge_baseline`。
- **期望响应**：guard 的合并目标规则不生效；既有规则照常。

## S09 已配置门禁登记表的 shell 文本识别按段判定（guard-readonly-registry-access）

> 来源变更：guard-readonly-registry-access（Team 需求池 openlogos #30；提案决策 C01～C05）。规则权威见功能规格 §2.126 与修改后的 §2.95.5，`spec/pretooluse-guard.md`「保护范围变更的宿主原生审批（C14）」中的「已配置门禁的环境登记表」。本节细化本文档「时序图三：保护范围变更的宿主原生审批（C14）」Step 50d 中「Bash 写入 / 删除 / 移动」的识别，Step 50b、50c、50e 不变。S09 的 EX 编号跨 `core-S09-change-management.md` 与 `core-S09-change-lifecycle.md` 两份场景文档唯一，本节自 EX-9.83 起。

### 场景目标

登记表配置了部署门禁后，AI 只读取它的 shell 命令（查字段、复制到临时文件、与带 `2>&1` 的其他命令连写）不再被当作写入拒绝。所有可确定写入、移动、删除登记表的命令仍然被拒绝。无法可靠判定的写法按整条命令保守拒绝。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| AI | AI 代理 | 发出 Bash / PowerShell 命令 |
| G | guard（Claude Code `guard-check`；Cursor `beforeShellExecution`） | 门禁登记表检查：文本识别 ① 与引擎识别 ② |
| E | 事后检查引擎（`guard-post-check.cjs`） | 解析可确定的写入目标；共享 Bash 解析器 `parseShell` |
| Host | 宿主 | 按 guard 结论执行或拒绝命令 |

### 前置条件

- 项目根存在 `logos/environments.yaml`，内容含门禁字段名或反斜杠字符（Step 50b 判定为已配置门禁）。
- 有无活跃提案、任何 lifecycle 下结论相同。

### 时序图

```mermaid
sequenceDiagram
    participant AI
    participant G as guard
    participant E as 事后检查引擎
    participant Host as 宿主

    AI->>G: Step 1: 提交 Bash / PowerShell 命令 C
    G->>G: Step 2: 登记表已配置门禁？（Step 50b，不变）
    G->>G: Step 3: C 的原文或去引号文本含登记表文件名？
    alt 不含
        G-->>Host: 文本识别不命中
    else 含
        G->>G: Step 4: 保守回退条件成立？（引号不闭合、heredoc / here-string 正文或命令替换中出现文件名、写入目标含变量或通配、命令词会执行参数、分组结构）
        alt 成立
            G->>G: Step 5: 按整条命令判定（含文件名且原文任意位置含写入信号即命中）
        else 不成立
            G->>G: Step 6: 按宿主 shell 识别引号、转义与完整重定向操作符，再按顶层控制操作符切段
            G->>G: Step 7: 某段有写入信号（命令词为写类命令名且同段含文件名，或输出重定向目标为登记表）？
        end
    end
    opt Claude Code Bash 且引擎可用；Cursor 非 win32
        G->>E: Step 8: 解析可确定写入目标（引擎识别 ②，不变）
        E-->>G: 写入目标列表
    end
    alt 文本识别 ① 或引擎识别 ② 命中
        G-->>Host: Step 9: 拒绝（exit 2 / deny），文案「部署门禁配置受保护」
    else 均不命中
        G-->>Host: Step 10: 交由其余既有检查
    end
```

### 步骤说明

1. **AI** 提交 shell 命令。Claude Code 以 `tool_name` 区分 Bash 与 PowerShell；Cursor 以 `platform` 区分（win32 为 PowerShell 记号）。
2. **guard** 按 Step 50b 判定登记表是否已配置门禁；未配置时本节不适用，按 Step 50e 判定。
3. **guard** 检查命令原文与去引号文本是否含登记表文件名；去引号用于识别 `environments.y"a"ml` 这类拆开的写法。不含即文本识别不命中。
4. **guard** 检查保守回退条件（功能规格 §2.126.2 第 2 步）：
   - 引号不闭合或无法切段；
   - heredoc / here-string 正文中出现登记表文件名，不区分正文喂给解释器还是经管道间接执行；
   - 命令替换或进程替换中出现登记表文件名；
   - 写入去向无法确定：任一输出重定向的目标，或命令词为写类命令名的段的参数，含变量展开、命令替换、通配或 `~`（不要求已知目标是登记表；`$null` 除外）；
   - 任一段的命令词会把参数或标准输入当作命令执行（shell、解释器、`eval`、`env`、`sudo`、`xargs`、`find`、PowerShell `Invoke-Expression` 等，清单见 §2.126.2）；
   - 引号外的分组或复合结构（`(`、`{` 与命令位置的 shell 关键字）。
5. **guard**（回退）按本版之前的整条命令规则判定：命令含登记表文件名且原文任意位置含写入信号即命中，只会多拦。
6. **guard** 按宿主 shell 识别记号，重定向操作符（含 `>|`、`&>`、`N>&M`、PowerShell `*>`）整体不参与切段；再按引号外的顶层控制操作符切段，heredoc 正文不按命令切段。Claude Code Bash 引擎可用时可取共享解析器 `parseShell` 的结果，结论须与 guard 自带记号化一致。
7. **guard** 逐段按词的角色判定（命令词、普通参数、重定向目标）。以下任一成立即命中：
   - 命令词去掉引号与路径前缀后属于写类命令名清单，且同段去引号文本含登记表文件名；
   - 输出重定向的目标去引号后以登记表文件名结尾。

   普通参数中的写类命令名或 `>`（如 `grep -F 'cp' …` 的搜索词）不算写入信号。重定向目标为 `/dev/null`、`$null`、`NUL`、`&N` 或其他文件也不算。
8. **事后检查引擎**（仅 Claude Code Bash 且引擎可用、Cursor 非 win32）解析可确定的写入目标，为登记表即命中。本步不变。
9. **guard** 任一识别命中即拒绝：Claude Code exit 2、不返回 `ask`，Cursor 返回 deny。拒绝文案与本版之前相同。
10. **guard** 两道识别都不命中时，交由其余既有检查（活跃提案范围、受限命令等）给出最终结论。

### 异常分支

| 编号 | 情形 | 处理 |
|---|---|---|
| EX-9.83 | 只读命令带与登记表无关的重定向：`grep -n x logos/environments.yaml 2>/dev/null`、`cat logos/environments.yaml > /tmp/out`，或另一段含 `2>&1`（`openlogos env show test 2>&1 \| head; grep -n x logos/environments.yaml`） | Step 7 各段都不命中，Step 8 无登记表写入目标 → 不因登记表保护拒绝；PowerShell 的 `Get-Content … 2>$null` 同理。搜索词含写类命令名或 `>` 的直接查询（`grep -F 'cp' logos/environments.yaml`、`grep -F 'x > logos/environments.yaml' logos/environments.yaml`）同样放行 |
| EX-9.84 | 重定向目标为登记表且操作符含竖线或流合并字符：`printf x >\| logos/environments.yaml`、`cat /tmp/x &> logos/environments.yaml`、PowerShell `"x" *> logos/environments.yaml` | Step 6 把操作符整体识别为一个记号，不被竖线切开；Step 7 命中 → 拒绝。引擎不可用、PowerShell 与 Cursor win32 下同样拒绝 |
| EX-9.85 | heredoc 正文提到登记表（如 `python3 - <<'EOF'` 正文读取登记表，或 `cat <<EOF \| bash` 正文写登记表），且命令含任一写入信号 | Step 4 回退成立，Step 5 命中 → 拒绝（已知限制：只读的解释器脚本也被拒）。只读查询改用 EX-9.83 的方式或 `openlogos env show`，修改登记表走 Edit / Write 的宿主原生审批 |
| EX-9.86 | 写入目标无法确定：`F=logos/environments.yaml; echo x > $F`、`cp /tmp/x logos/*.yaml; grep -n x logos/environments.yaml`（含通配的写入段与提到登记表的读取段连写） | Step 4 回退成立，Step 5 命中 → 拒绝 |
| EX-9.87 | 参数或标准输入会被当作命令执行：`echo "x > logos/environments.yaml" \| sh`、`sh -c 'cp /tmp/x logos/environments.yaml'`、`find logos -name environments.yaml -exec rm {} +` | Step 4 回退成立（命令词为 shell 或执行包装），Step 5 命中 → 拒绝 |

### 后置条件

- 被拒绝的命令未执行，登记表字节不变。
- 放行的命令只是不再被登记表保护拒绝，其余既有检查照常生效。

## S09 Cursor 活跃提案下的 shell 重定向识别（cursor-heredoc-redirect-parse）

> 来源变更：cursor-heredoc-redirect-parse（Team 需求池 openlogos #33；提案决策 C02～C06）。规则权威见功能规格 §2.128 与 `spec/pretooluse-guard.md`「Cursor hooks 部分强度门禁适配合同 > 事件字段归一化」。本节细化 Cursor `beforeShellExecution` 在有活跃提案时的写入判定；受限命令、已配置门禁的环境登记表（§2.126，本文档「S09 已配置门禁登记表的 shell 文本识别按段判定」）与 guard 自有状态检查先于本节，不变。S09 的 EX 编号跨 `core-S09-change-management.md` 与 `core-S09-change-lifecycle.md` 两份场景文档唯一，本节自 EX-9.95 起。

### 场景目标

Cursor 中有活跃提案时，AI 用 heredoc 把只读脚本交给解释器执行（脚本中含 `>` 比较符），不再因比较符被当作重定向而在 plan / delta 阶段被拒。真正写向提案范围外项目文件的重定向仍被拒绝。写入去向无法确定，或 heredoc 正文可能被 shell 执行时，按既有阶段规则保守判定。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| AI | AI 代理 | 在 Cursor 中发出 shell 命令 |
| Host | Cursor 宿主 | 触发 `beforeShellExecution`，传入命令文本、`cwd` 与 `workspace_roots`；按结论执行或拒绝 |
| G | Cursor 运行时（`.cursor/hooks/openlogos-runtime.cjs`） | `decideShell` → `decideShellLegacy`，提案范围判定 `decidePathScope` |
| E | 事后检查引擎（`.cursor/hooks/openlogos-guard-post.cjs`） | 共享 Bash 解析器 `parseShell`、写入目标解析 `writeTargets` |

### 前置条件

- 项目为 launched 生命周期，`logos/.openlogos-guard` 指向活跃提案 `<slug>`。
- 平台非 win32（win32 走 PowerShell 分支，本节不适用）。
- 受限命令、门禁登记表与 guard 自有状态检查均未给出结论（它们先于本节）。

### 时序图

```mermaid
sequenceDiagram
    participant AI
    participant Host as Cursor 宿主
    participant G as Cursor 运行时
    participant E as 事后检查引擎

    AI->>Host: Step 1: 发出 shell 命令 C
    Host->>G: Step 2: beforeShellExecution（command、cwd、workspace_roots）
    G->>G: Step 3: 定位项目根，读取活跃提案与 proposal_step
    G->>G: Step 4: 命中安全白名单或 initial？
    alt 命中
        G-->>Host: 放行（不变）
    else 未命中
        G->>E: Step 5: 加载引擎，parseShell(C)
        alt 引擎不可用或解析异常
            G->>G: Step 6: 按修复前的文本规则判定（兼容回退）
        else 解析成功
            G->>G: Step 7: 识别写入信号 (a) 输出重定向、(b) 不能按字面忽略的 heredoc 正文、(c) 其余写入模式
            G->>E: Step 8: 以 cwd 为执行目录，按 writeTargets 的 cd 规则得到重定向目标
            E-->>G: 可确定目标的绝对路径
            G->>G: Step 9: 目标归类为项目内、项目根之外、无法确定
            G->>G: Step 10: 按判定顺序 ②～⑥ 得出结论
        end
        G-->>Host: Step 11: permission allow / deny（deny 含 active change、proposal_step、允许范围、目标路径与下一步动作）
    end
    Host-->>AI: Step 12: 执行命令或返回拒绝原因
```

### 步骤说明

1. **AI** 在 Cursor 中发出 shell 命令。
2. **Cursor 宿主** 触发 `beforeShellExecution`，传入命令文本、`cwd` 与 `workspace_roots`。
3. **Cursor 运行时** 由 `cwd`（否则 `workspace_roots` 第一项、否则进程目录）向上定位项目根，读取活跃提案与 `proposal_step`。
4. **Cursor 运行时** 先判安全白名单与 initial 生命周期，命中即放行（不变）。
5. **Cursor 运行时** 加载事后检查引擎并以 `parseShell` 解析命令。
6. **Cursor 运行时** 在引擎找不到、加载失败或解析异常时，按修复前的文本规则判定（功能规格 §2.128.6），结论与修复前逐字相同。
7. **Cursor 运行时** 识别三类写入信号（功能规格 §2.128.3）：
   - (a) `parseShell` 全部段中的输出重定向，heredoc 正文与引号内文字不产生重定向；
   - (b) 逐个 heredoc 判定其正文能否按字面忽略：正文按 heredoc 跳过规则界定，接收方为带该 heredoc 的段及其管道下游；定界符未加引号且自身正文含 `$(` 或反引号，或正文可能由 shell 执行且自身正文含 ` > ` / ` >> ` 时成立；
   - (c) 去掉 ` > `、` >> ` 后的其余写入模式，按整条命令文本匹配。
8. **Cursor 运行时** 只以 hook 输入的 `cwd` 作为执行目录，按 `writeTargets` 的规则随命令中的 `cd` 推进，得到每个可确定目标的绝对路径。
9. **Cursor 运行时** 把目标归类为项目内、项目根之外（含 `/dev/null`）或无法确定（含变量、通配、`~`，或相对目标而执行目录无法确定）。
10. **Cursor 运行时** 按功能规格 §2.128.5 判定：
    - 项目内目标任一超出提案范围即拒绝；
    - 存在无法确定的目标或 (b) 成立时，走既有阶段规则（`writing` / `ready-to-delta` / `delta-writing` / `ready-to-merge` 拒绝，其他阶段放行）；
    - 项目内目标都允许时放行；
    - 只有 (c) 时走既有阶段规则；
    - 没有写入信号或只有项目根之外的目标时放行。
11. **Cursor 运行时** 输出 `permission`。拒绝原因的字段与修复前相同，目标路径为实际判定的目标；放行且 git 判据生效、命令非只读时照常调用引擎 `snapshot`。
12. **Cursor 宿主** 按结论执行命令或把拒绝原因返回 AI。

### 异常分支

| 编号 | 情形 | 处理 |
|---|---|---|
| EX-9.95 | 只读脚本经引号定界符 heredoc 交给非 shell 解释器，正文含比较符：#33 原例（`python3 - <<'EOF'`，正文 `print(len(label) > 0)`）；原例后另起一行 `bash --version`；Python heredoc（正文 `print(2 > 1)`）后接 `bash <<'SH'`（正文 `:`）；引号内含 `>` 的参数（`python3 gen.py "a > b"`） | Step 7 无输出重定向，(b) 不成立（另起一行的 `bash` 不是接收方；交给 bash 的正文自身不含 ` > `），(c) 不命中 → Step 10 放行，plan / delta 各阶段都放行 |
| EX-9.96 | 输出重定向写向提案范围外的项目文件：不带空格（`python3 gen.py >src/x`）、第二个目标（`python3 gen.py > logos/changes/<slug>/tasks.md 2> src/x`）、heredoc 外层（`python3 - <<'EOF' > src/x.txt`）、命令替换内部（`python3 gen.py "$(cat a > src/y)"`） | Step 9 归为项目内目标，`decidePathScope` 不允许 → 拒绝，原因中的目标路径为 `src/…`；同一命令中写向允许范围的目标不影响拒绝 |
| EX-9.97 | heredoc 正文可能被宿主 shell 展开或交给 shell 执行：未引号定界符且正文含 `$(`（`python3 - <<EOF`，正文 `$(date > src/z)`）；正文交给 shell 且含 ` > `（`python3 - <<'EOF' \| bash`，正文 `print("echo x > src/a")`；`bash <<'EOF'`，正文 `echo x > src/a`）；接收方为包装命令（`sudo python3 - <<'EOF'`，正文含 ` > `） | (b) 成立 → 既有阶段规则：plan / delta / `ready-to-merge` 阶段拒绝，`coding` 等阶段放行 |
| EX-9.98 | 写入去向无法确定：目标含变量（`python3 gen.py > $OUT`）；`cd` 的参数无法确定（`python3 prep.py && cd $D && python3 gen.py > tasks.md`）；hook 输入没有 `cwd`、只有 `workspace_roots`，目标为相对路径（`python3 gen.py > tasks.md`） | Step 9 归为无法确定 → 既有阶段规则。对照：`cwd` 为 `logos/changes/<slug>` 时同一命令的目标为当前提案 `tasks.md`，plan 阶段放行；`cwd` 为项目根时目标为根目录 `tasks.md`，拒绝 |
| EX-9.99 | 只写向项目根之外：`python3 gen.py > /tmp/out 2>/dev/null` | Step 9 归为项目根之外，不判定（`spec/pretooluse-guard.md`「管辖边界」）→ 无其他写入信号时放行 |
| EX-9.100 | 引擎不可用：`.cursor/hooks/openlogos-guard-post.cjs` 缺失或加载失败，或 `parseShell` 抛出异常 | Step 6 兼容回退：结论与修复前逐字相同，#33 原例在 plan / delta 阶段仍被拒绝。有活跃提案时拒绝原因按修复前取值，不附 `openlogos sync` 补齐提示；该提示只在无活跃提案的非 git 回落中追加（不变） |

### 后置条件

- 被拒绝的命令未执行，项目文件不变。
- 放行的命令由宿主执行；有活跃提案时事后检查只维护执行记录、不报告新变化（不变）。
- 无活跃提案、initial、win32 下的判定与修复前相同。
- 命中安全白名单的命令（如以 `cat `、`cd ` 开头的 `cat <<'EOF' | bash`、`cd $D && …`）在 Step 4 直接放行，不进入本节的解析器判定（不变）。
