## ADDED — `openlogos branch integrate --format json`（branch-integrate）

> 来源变更：branch-integrate（Team openlogos #34 第 2 项；决策 C02～C08）。行为与判据的权威定义见 `spec/branch-sync.md` §12；本节只定义 JSON 形态。信封沿用 §1.2，`command` 为 `"branch integrate"`；错误沿用 §6 通用错误 envelope。本节不改「`openlogos branch sync|status --format json`」一节的任何字段。

### branch integrate 用法

```bash
openlogos branch integrate <ref> [--expect-proposal <slug>]... [--abort-on-conflict] --format json
```

缺少 `<ref>`、`--expect-proposal` 的值非法时，打印用法到 stderr，退出码 1，不输出 JSON 信封（与 `branch` 缺少子命令时相同）。

### branch integrate 输出（stdout，退出码 0 或 2）

结果为 `integrated`、`up-to-date` 时退出码 0。结果为 `conflicts` 时仍是 stdout 上的 success envelope，退出码 2：命令本身执行成功，只是还有冲突，调用方需要读取 `data` 决定保留现场、放弃还是退回。

```jsonc
{
  "command": "branch integrate",
  "version": "<cli-version>",
  "timestamp": "<ISO-8601>",
  "data": {
    "result": "conflicts",                 // "integrated" | "up-to-date" | "conflicts"
    "aborted": true,                       // 仅 result=conflicts 且带 --abort-on-conflict 时为 true；其余为 false
    "source": {
      "ref": "proposal/add-export",        // <ref> 参数原文
      "commit": "<40 位 commit>"
    },
    "target": {
      "branch": "release/1.3.0",           // HEAD 分离时为 null
      "head_before": "<40 位 commit>"
    },
    "merge_base": "<40 位 commit>",
    "commit": null,                        // integrated：合入后的新 HEAD（纯快进时等于 source.commit，否则为合并提交）；up-to-date 与 conflicts：null
    "fast_forward": false,
    "expected_proposals": ["add-export", "add-export-fix"],   // --expect-proposal 去重后按升序；未给出时为 []
    "introduced_proposals": ["add-export-fix"],               // 引入的已归档提案名，按升序；up-to-date 时为 []
    "kept": [                              // 清单内两边都改且不同的路径（§12.4 第三种情形），按 path 升序
      { "path": "logos/resources/verify/acceptance-report.md", "action": "kept-target" },
      { "path": "logos/resources/verify/test-results.jsonl", "action": "kept-target" }
    ],
    "registry": {                          // 形态与 branch sync 的 data.registry 相同
      "path": "logos/logos-project.yaml",
      "status": "merged",
      "reason": null,
      "counters": [
        { "name": "scenario_counter", "base": 46, "ours": 47, "theirs": 47, "merged": 47, "both_advanced": true }
      ],
      "index_backfilled": 0,
      "conflicts": []
    },
    "conflicts": [                         // 剩余冲突；每项的形态、类别与原因同 branch sync 的 remaining_conflicts[]；按 path 升序
      { "path": "spec/branch-sync.md", "category": "other", "reason": "git-conflict" }
    ],
    "markers_cleared": [],                 // 形态同 branch sync 的 invalidated_markers；aborted=true 与 up-to-date 时恒为 []
    "diagnostics": [
      { "code": "counter_both_advanced", "message": "…", "counter": "scenario_counter" }
    ]
  }
}
```

字段说明：

- `kept[].action`：`kept-target` 表示取目标分支的内容；`deleted` 表示目标分支没有该路径、已删除。只有一边改动的清单路径按 git 的正常结果处理，不出现在 `kept` 中。
- `aborted=true` 时，工作区、索引与分支指向已回到 `target.head_before`。`kept`、`registry` 描述中止前的处置，仅供诊断，不代表仓库现状。`conflicts` 是中止前收集到的剩余冲突。
- `result` 与其他字段的关系：
  - `result=conflicts` ⟺ `conflicts` 非空；
  - `up-to-date` 时 `kept`、`introduced_proposals`、`markers_cleared`、`conflicts` 均为 `[]`，`commit` 为 `null`，`registry.status` 为 `not-needed`，`fast_forward` 为 `false`；
  - `integrated` 时 `commit` 等于命令结束时的 HEAD，工作区干净；其余结果 `commit` 为 `null`。
- `diagnostics[].code` 目前只有 `counter_both_advanced`。消费方遇到未知 code 应忽略该条。

消费方约定：
- 字段名按提案决策 C08：合入后的提交取 `data.commit`，剩余冲突取 `data.conflicts[]`（delta-r1 F4）。实现可复用 `branch sync` 的内部结果，但输出时映射为本节字段名；`branch sync` 的 `head_after`、`remaining_conflicts` 不变。
- 是否还有冲突以 `result` 与 `conflicts` 为准，不以 git 索引为准。
- 执行机据 `result` 决定继续下一个提案（`integrated`、`up-to-date`）或把当前提案退回（`conflicts`）。
- 执行机据 `introduced_proposals` 核对本次带进来的提案。

### branch integrate 失败输出（stderr，退出码 1）

通用错误 envelope。沿用 `branch sync` 的错误码，含义相同，只是「主分支」换为「来源分支」：`PROJECT_NOT_INITIALIZED`、`BRANCH_NOT_GIT_REPO`、`BRANCH_BASE_UNRESOLVED`、`BRANCH_NO_MERGE_BASE`、`BRANCH_OPERATION_IN_PROGRESS`、`BRANCH_WORKTREE_DIRTY`、`BRANCH_SYNC_CONFIG_INVALID`、`baseline_commit_in_progress`、`BRANCH_UNTRACKED_COLLISION`、`BRANCH_SYNC_MERGE_FAILED`、`BRANCH_SYNC_FAILED`。另有：

| 错误码 | 说明 |
|---|---|
| `BRANCH_SOURCE_NOT_INTEGRABLE` | 来源检查不通过（`spec/branch-sync.md` §12.3），合并未发起，零改动。`error.details` = `{ "reason": "<原因>", ... }`，`reason` 及其附带字段见下表 |

| `reason` | 附带字段 |
|---|---|
| `active-proposal` | `proposals`：来源中未归档提案目录名，升序 |
| `no-archived-proposal` | 无 |
| `unexpected-proposal` | `proposals`：名单外的引入提案名，升序 |
| `missing-expected-proposal` | `proposals`：缺少的预期提案名，升序 |
| `unverified-tail` | `archive_point`：归档点提交（40 位）；`paths`：归档点之后有差异的路径，升序 |

`BRANCH_SYNC_FAILED` 的 `details.step` 在 `branch sync` 的取值之外增加 `abort`：带 `--abort-on-conflict` 中止合并失败，此时 `restored` 为 `false`。

以上错误中，除 `BRANCH_SYNC_FAILED` 外都发生在发起合并之前：工作区、索引、分支指向与提案标记均与执行前一致。

`BRANCH_SYNC_FAILED` 的 `details.restored` 只描述 git 状态（delta-r1 F3，`spec/branch-sync.md` §12.6）：
- `true`：HEAD 与分支指向、索引、全部被跟踪的文件已回到执行前，没有进行中的合并；
- 未被 git 跟踪的标记若在失败前已按 §12.7 清除，不随恢复回来；
- `false`：中止合并也失败，仓库可能仍处于合并进行中。

文本模式：成功时逐行打印结果、来源与目标、共同起点、引入的提案、被处置的文件、登记表状态、剩余冲突与被清除的标记；`aborted` 时说明已回到合入前。错误打印 `Error: [<code>] <message>`。
