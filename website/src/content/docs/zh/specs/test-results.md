---
title: 测试结果格式
description: openlogos verify 使用的跨框架测试结果上报 JSONL 格式规格。
---

OpenLogos 定义了一种标准的 JSONL（JSON Lines）测试结果格式，适用于任何编程语言和测试框架。AI 在生成的测试代码中嵌入一个小型 reporter；`openlogos verify` 读取其输出来执行自动化验收。

## 设计理念

OpenLogos 不绑定任何测试框架。相反，**AI 在生成的测试代码中嵌入一个轻量级 reporter（约 20 行）**，将每个用例结果写入统一格式的文件。`openlogos verify` 只需解析这一种格式。

主要优势：

| 特性 | 收益 |
|----------|---------|
| 零框架依赖 | vitest、jest、pytest、go test、cargo test 都产出相同格式 |
| 零适配成本 | `openlogos verify` 只解析一种格式 |
| AI 原生 | reporter 代码不到 20 行——AI 在写测试代码时顺手写出 |
| 原生用例 ID | 无需从测试名正则提取——ID 是一等的数据字段 |

## 文件路径

默认路径：

```
logos/resources/verify/test-results.jsonl
```

可通过 `logos.config.json` → `verify.result_path` 自定义。

## 格式：JSONL

文件采用 **JSONL**（JSON Lines）——每行一个独立的 JSON 对象，以换行符分隔。

为何选择 JSONL 而非 JSON 数组：

| 特性 | JSONL | JSON 数组 |
|----------|-------|------------|
| 追加写入 | 直接追加一行 | 必须维护闭合括号 |
| 流式读取 | 逐行解析 | 必须读取整个文件 |
| 局部损坏 | 一行损坏不影响其他行 | 括号不匹配会破坏整个文件 |
| 跨语言写入 | `JSON.stringify(obj) + "\n"` | 必须手动管理逗号和括号 |

## 字段定义

每行是一个包含以下字段的 JSON 对象：

| 字段 | 类型 | 必填 | 描述 |
|-------|------|----------|-------------|
| `id` | string | 是 | 用例 ID，须与 `test-cases.md` 中的 `UT-xx` / `ST-xx` 完全一致 |
| `status` | `"pass"` \| `"fail"` \| `"skip"` | 是 | 执行结果 |
| `duration_ms` | number | 否 | 执行时间（毫秒） |
| `timestamp` | string (ISO 8601) | 否 | 执行时间，如 `2026-04-03T15:30:01Z` |
| `error` | string | `status=fail` 时必填 | 失败原因（断言错误信息） |
| `scenario` | string | 否 | 场景 ID（如 `S01`），用于 ID 前缀一致性校验 |
| `reason_code` | string | 否 | 机器可读的跳过原因；平台跳过固定为 `"platform-unavailable"`（见下文「跳过分类与平台跳过」） |
| `detail` | string | 否 | 跳过原因说明；平台跳过时必须非空，写明用例需要的平台或执行条件，如 `requires win32` |

### 示例

```jsonl
{"id":"UT-S01-01","status":"pass","duration_ms":12,"timestamp":"2026-04-03T15:30:01Z"}
{"id":"UT-S01-02","status":"fail","duration_ms":45,"timestamp":"2026-04-03T15:30:01Z","error":"Expected exit code 0, got 1"}
{"id":"UT-S01-03","status":"skip","timestamp":"2026-04-03T15:30:01Z"}
{"id":"ST-S01-01","status":"pass","duration_ms":230,"timestamp":"2026-04-03T15:30:02Z","scenario":"S01"}
{"id":"ST-S01-30","status":"skip","timestamp":"2026-04-03T15:30:02Z","reason_code":"platform-unavailable","detail":"requires win32"}
```

### 字段约束

- `id` 必须匹配正则 `^(UT|ST)-S\d{2}-\d{2,3}$`
- `status` 只允许三种取值：`pass`、`fail`、`skip`
- `error` 在 `status=fail` 时必填，其他情况可选
- `reason_code` / `detail` 可选，不写的旧记录照样有效；它们不改变 `status` 的含义，只供跳过分类判定
- 如果同一个 `id` 出现多次（如重试），`openlogos verify` 取**最后一次出现**

## 运行时约定

### 截断策略

每次完整测试运行之前，reporter 应当**截断**结果文件，以确保它只包含最近一次运行的结果。推荐做法：

- 在测试套件的 `globalSetup` 或等效钩子中截断
- 或在 reporter 初始化阶段截断
- 经下文「按清单选文件的测试入口」启动时，入口在每次框架运行之前清空一次并设置 `OPENLOGOS_TEST_RESULTS_RESET=1`，reporter 只追加。否则，按文件隔离执行的框架（vitest、jest 的缺省行为）中每个测试文件各有一份 reporter，后一个文件会抹掉前一个文件的结果

### 目录创建

reporter 在写入之前必须确保 `logos/resources/verify/` 存在（等效于 `mkdir -p`）。

### 分批执行约定（大任务）

当 Phase 3 Step 4 采用「分批生成」时，reporter 仍按每次运行为单位输出结果，遵循以下约束：

1. **用例 ID 对齐**——每批之前，声明本批覆盖的 `UT-xx` / `ST-xx` ID；写入测试代码的 ID 必须与 `logos/resources/test/*.md` 完全一致
2. **一致截断**——无论是否分批，运行本批完整测试套件前都要截断结果文件，避免陈旧数据
3. **重复 ID 处理**——若同一 `id` 在一次运行中出现多次（重试），`openlogos verify` 取最后一条记录
4. **逐批验证**——每批运行测试并校验 JSONL，以尽早发现「只有业务代码、没有测试」或 ID 不匹配

## Reporter 代码模板

以下是各语言的参考实现。AI 在 Phase 3 Step 4（[`code-implementor`](/zh/skills/code-implementor) Skill）期间根据项目的 `tech_stack` 选择合适的模板并嵌入测试代码。

### 推荐：共享 Reporter 文件模式

**不要在每个测试文件中内联 reporter 代码。** 多文件项目应创建一个共享工具文件，到处从中导入：

```
<test-root>/
└── helpers/
    └── reporter.ts    ← all test files import from here
```

收益：
- 路径配置集中一处——避免嵌套测试文件中相对路径出错
- 新测试文件只需 `import`——reporter 绝不会被意外遗漏
- 截断逻辑集中维护一处

### TypeScript（vitest / jest）

````typescript
import { appendFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const RESULT_PATH = 'logos/resources/verify/test-results.jsonl';
let initialized = false;

function reportResult(
  id: string,
  status: 'pass' | 'fail' | 'skip',
  error?: string,
  durationMs?: number,
) {
  if (!initialized) {
    mkdirSync(dirname(RESULT_PATH), { recursive: true });
    // 经测试入口启动时，结果文件已由入口清空一次，这里只追加
    if (process.env.OPENLOGOS_TEST_RESULTS_RESET !== '1') writeFileSync(RESULT_PATH, '');
    initialized = true;
  }
  const record: Record<string, unknown> = {
    id,
    status,
    timestamp: new Date().toISOString(),
  };
  if (durationMs !== undefined) record.duration_ms = durationMs;
  if (error) record.error = error;
  appendFileSync(RESULT_PATH, JSON.stringify(record) + '\n');
}
````

在测试用例中使用：

````typescript
import { describe, it, expect } from 'vitest';

describe('S01: CLI Init', () => {
  it('UT-S01-01: should detect project name from package.json', () => {
    const start = Date.now();
    try {
      const result = detectProjectName('/path/to/project');
      expect(result.name).toBe('my-project');
      reportResult('UT-S01-01', 'pass', undefined, Date.now() - start);
    } catch (e) {
      reportResult('UT-S01-01', 'fail', String(e), Date.now() - start);
      throw e;
    }
  });
});
````

### Python（pytest）

````python
# conftest.py
import json
import os
import time
import re
import pytest

RESULT_PATH = "logos/resources/verify/test-results.jsonl"
_initialized = False


def _ensure_file():
    global _initialized
    if not _initialized:
        os.makedirs(os.path.dirname(RESULT_PATH), exist_ok=True)
        if os.environ.get("OPENLOGOS_TEST_RESULTS_RESET") != "1":
            open(RESULT_PATH, "w").close()
        _initialized = True


def _extract_test_id(name: str) -> str | None:
    """Extract UT-S01-01 or ST-S01-01 from test function name."""
    match = re.search(r"(UT|ST)_S\d{2}_\d{2,3}", name)
    if match:
        return match.group().replace("_", "-")
    return None


def _item_test_id(item) -> str | None:
    """只看测试函数本名：不看文件路径、类名与参数化后缀。"""
    return _extract_test_id(getattr(item, "originalname", None) or item.name)


@pytest.hookimpl(tryfirst=True, hookwrapper=True)
def pytest_runtest_makereport(item, call):
    outcome = yield
    report = outcome.get_result()
    if report.when == "call":
        _ensure_file()
        test_id = _item_test_id(item)
        if not test_id:
            return
        record = {
            "id": test_id,
            "status": "pass" if report.passed else "fail",
            "duration_ms": round(report.duration * 1000),
            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        }
        if report.failed:
            record["error"] = str(report.longrepr)[:500]
        with open(RESULT_PATH, "a") as f:
            f.write(json.dumps(record) + "\n")
````

Python 测试函数命名约定——用下划线代替连字符：

````python
def test_UT_S01_01_detect_project_name():
    result = detect_project_name("/path/to/project")
    assert result["name"] == "my-project"
````

编号只从测试函数本名提取，文件名、目录名或类名里的编号不算：`tests/test_UT_S01_01.py::test_UT_S01_02_other` 的编号是 `UT-S01-02`。

### Go

````go
package testutil

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"
)

const ResultPath = "logos/resources/verify/test-results.jsonl"

var (
	once sync.Once
	mu   sync.Mutex
)

type TestResult struct {
	ID         string `json:"id"`
	Status     string `json:"status"`
	DurationMs int64  `json:"duration_ms,omitempty"`
	Timestamp  string `json:"timestamp"`
	Error      string `json:"error,omitempty"`
}

func ReportResult(id, status string, durationMs int64, err string) {
	once.Do(func() {
		os.MkdirAll(filepath.Dir(ResultPath), 0o755)
		os.WriteFile(ResultPath, nil, 0o644)
	})
	r := TestResult{
		ID:         id,
		Status:     status,
		DurationMs: durationMs,
		Timestamp:  time.Now().UTC().Format(time.RFC3339),
		Error:      err,
	}
	b, _ := json.Marshal(r)
	mu.Lock()
	defer mu.Unlock()
	f, _ := os.OpenFile(ResultPath, os.O_APPEND|os.O_WRONLY|os.O_CREATE, 0o644)
	defer f.Close()
	fmt.Fprintf(f, "%s\n", b)
}
````

## 相关规格

| 规格 | 关系 |
|---------------|-------------|
| [`test-writer`](/zh/skills/test-writer) Skill | 定义用例 ID（`UT-xx` / `ST-xx`）——JSONL 中 `id` 字段的来源 |
| [`code-implementor`](/zh/skills/code-implementor) Skill | 在 Step 4 代码生成期间驱动 reporter 嵌入 |
| [`test-orchestrator`](/zh/skills/test-orchestrator) Skill | API 编排测试也可产出此格式的 JSONL |
| [项目结构](/zh/specs/project-structure) | 定义 `logos/resources/verify/` 目录位置 |
| `logos.config.json` | `verify.result_path` 可覆盖默认路径 |
| [`openlogos verify`](/zh/cli/verify) | 读取此格式并生成验收报告 |

## 运行历史与并发

`logos/resources/verify/history/<run_id>.json` 是单次运行的结构化索引。有活跃提案时，`verify-runs/<run_id>/` 保留结果与最终报告快照，随提案归档。`verify.history.raw_in_proposal: false` 将自由文本和报告快照留在 `logos/.openlogos-runtime/verify-runs/`。最近结果仍独立保留，verify 和 smoke 在访问结果文件前取得路径锁。

## `[manual]` 用例

在用例表首格的 ID 后追加 `[manual]`，表示该用例**需要人参与**（UT、ST、SMOKE 均可）：

```markdown
| ST-S01-05 [manual] | 需要人在真实终端里观察颜色与光标 | ... |
| UT-S01-77 [manual/windows] | 需要人在 Windows 上确认系统弹窗 | ... |
| SMOKE-core-12 [manual] | 需要人在实机上安装签名包并确认首启界面 | ... |
```

- **判据**：保留预装好的机器，换一个待验版本，移除上一版本的结果与人工证据后，verify 命令能自行产生适用于新版本的证据——不需要人参与；否则必须标 `[manual]`。UT、ST、SMOKE 判据相同。
- 一次性准备机器（安装 Docker、JDK、编译器等）不算人参与，但必须在下文的 `verify.requirements` 中声明；每个版本都要人重新准备的证据（截图、每版新的凭据）算人参与。
- `[manual/<平台>]` 表示「需要人参与，且在该平台上执行」。
- 人工用例不写 JSONL：结果文件出现其结果行即门禁 FAIL（`manual_test_result_id`，SMOKE 为 `manual_smoke_result_id`）。它们不计入 `defined_count`、不出现在 `uncovered_cases`，单独计入 `manual_count`；只由人工用例覆盖的验收条件标为人工待验，不判失败。
- **测试入口不得启动人工用例。** verify 只在统计时排除它们，项目配置的测试命令必须在调度前排除人工用例的测试代码（如 vitest 的 `exclude` 匹配 `*.manual.test.ts`、pytest 的 `-m "not manual"`）；smoke runner 同理。
- 人工用例在部署后的冒烟阶段由人执行；环境开启 `manual_acceptance` 时，由人用 [`openlogos accept`](/zh/cli/accept) 记录结果（见[环境登记表](/zh/specs/environments)）。结果写进本机部署账本，不写进 `smoke-results.jsonl`。smoke 用例全是人工用例的项目，自动阶段视为空通过（不报 `NO_SMOKE_RESULTS` / `NO_SMOKE_CASES`），但这样的 smoke 不是 `verified`，不能作为晋级依据。

## verify 环境要求（`verify.requirements`）

自动用例可以对机器提要求，但要求必须声明在 `logos/logos.config.json` 中，由 verify 在**执行任何测试命令之前**检查：

```json
{
  "verify": {
    "requirements": {
      "env": ["DB_URL"],
      "commands": ["docker"],
      "checks": [{ "name": "db-ready", "command": "node scripts/check-db.mjs" }]
    },
    "modules": {
      "backend": { "requirements": { "commands": ["mvn"] } }
    }
  }
}
```

- `env`：要求存在且非空的变量名；`commands`：要求能在 `PATH` 上找到的命令名；`checks`：只读的检查命令，60 秒内以 0 退出，与测试命令经同一个沙箱执行器运行。
- 启用按模块限定范围时，项目级要求与本次实际执行的命令组所服务模块的 `verify.modules.<id>.requirements` 合并。
- 顺序：结构校验（`verify_requirements_invalid`）→ 与活跃提案「验收标准」段对账，段中列出的每个 `env:` / `command:` / `check:` 条目都必须已声明（`acceptance_requirement_undeclared`）→ 预检（`verify_env_not_ready`）。
- 任一步失败即门禁 FAIL，不执行测试命令、不读取任何结果文件；诊断只写变量名，不写变量值，检查命令只写退出码或「超时」。这类失败不计入修复迭代。
- 声明这些条目属于提案的 `[code]` 实现任务。用例适用条件成立、只是缺少工具时不得跳过，应把工具写成检查命令。

## 跳过分类与平台跳过

对活跃提案新增或修改的用例（`SPEC_MERGED.test_change_set`），verify 严格判定 `skip`：

| 情形 | 结论 |
|------|------|
| `reason_code: "platform-unavailable"` 且 `detail` 非空 | 平台跳过，放行，列入 `platform_skipped_cases` |
| 本提案用例的其余 skip | 用例分层错误，门禁以 `case_tier_mismatch` 判 FAIL |
| 提案之外的存量用例，或没有活跃提案 | 口径不变，给出警告 `unclassified_skipped_cases` |

- 用例分层错误只有两种修法：准备好环境并声明到 `verify.requirements`，或把用例改标 `[manual]`。
- 已合并提案的测试变更集读不出时判 `test_change_set_invalid`。
- `openlogos verify --release` 对**全部**自动用例执行这条严格规则。
- reporter 只在用例自身的适用条件（平台、执行身份、平台能力）不成立时写平台跳过，如 `{"status":"skip","reason_code":"platform-unavailable","detail":"requires win32"}`；缺工具不是平台跳过。

## 失败用例复跑与偶发

结果中有失败的 UT/ST 时，verify 在首跑所用的同一个执行环境（同一个沙箱副本）内把这些用例**复跑一次**：

- 执行同一条已配置的命令，注入 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`（失败用例 ID 的 JSON 数组）与 `OPENLOGOS_VERIFY_RERUN=1`；每个失败用例只交给产生其结果的命令组与阶段。
- 复跑通过的用例是**偶发用例**：计为通过，但单独列出（JSON 的 `flaky_cases`、验收报告「偶发用例」小节、验收历史的 `flaky_ids`），门禁通过时带警告 `flaky_cases_present`。复跑仍失败、被跳过或没有新结果的用例维持失败。
- 配置：`verify.rerun_failed: { "enabled": true, "max_cases": 10 }`（缺省）。失败数超过 `max_cases` 时不复跑；`enabled: false` 恢复旧行为。
- 测试入口的义务：收到 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 就按清单收窄（不收窄结论仍正确，只是复跑会白跑一遍全量）；非零退出时保留失败记录（失败后回滚或清空结果文件的入口无从复跑）；复跑中不为清单内用例写 `skip`。复跑不依赖 timestamp。
- 偶发不等于没有问题：首跑改变了环境、使第二次恰好通过的缺陷同样会被判为偶发。反复偶发的用例应排查，而不是一直依赖复跑。

## 分层验收与发布级验收

开启分层验收（`verify.layered.enabled`）后，提案级 `openlogos verify` 只执行本提案用例、受影响用例（完整档）与**主链路用例**，并经 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`（与切片 checkpoint 同一变量）把清单交给测试入口。

- 测试用例文档可以用 `## 主链路用例`（英文项目为 `Main Path Cases`）小节列出「坏了就等于产品不可用」的用例，每个列表项以用例 ID 开头。只能列本文档中已定义的自动 UT/ST，全项目总数受 `verify.layered.main_path_max`（缺省 50）限制；主链路用例靠复跑才通过时判 FAIL（`main_path_flaky`）。
- 测试入口只要收到清单，就只启动覆盖清单内用例的文件。清单外已定义用例的结果不采信，只计数并给出警告 `layered_runner_not_narrowed`；因它们导致的非零退出照常使门禁失败。
- `openlogos verify --release` 必须实际执行测试：不注入 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`，在干净、固定的提交上执行全部自动用例，并向测试命令注入 `OPENLOGOS_VERIFY_LEVEL=release`（提案级不注入）。项目可据此只在发布级运行中做准备，例如按锁文件安装依赖（`npm ci`）；准备失败时测试命令应非零退出。

## 按清单选文件的测试入口

落实 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 的通用做法是：一个小的**测试入口脚本**，加一条只读命令 `openlogos select-tests`：

```text
openlogos select-tests --include <glob> [--include <glob> …] [--exclude <glob> …] [--format json]
```

命令只从 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 读取清单，在 `sourceRoots.test` 所列目录中匹配 `--include`、不匹配 `--exclude` 的文件里，按连字符写法（`UT-S01-01`）与下划线写法（`UT_S01_01`）查找每个编号。它不会让运行失败：拿不准时不收窄（`narrowed: false`，`reason` 如 `no_eligible_list`、`ids_not_found`）并以 0 退出。JSON 字段见 [CLI JSON 输出](/zh/specs/cli-json-output#select-tests)。

| 清单 | 入口应做的事 |
|------|--------------|
| 没有清单（未设置、空串、非法） | 执行原测试命令 |
| 空数组 `[]` | 执行零条：不启动测试框架，把结果文件清空为零行，以 0 退出——命令不可用时也如此 |
| 非空 | `narrowed: true` 时只加载 `files`，并在运行之前筛掉其中清单外的用例；否则执行原测试命令 |

入口必须遵守的规则：

- 只读取 JSON 输出，路径以数组传递；不要把未加引号的 `$(openlogos select-tests …)` 拼进 shell 命令。
- 每次框架运行之前清空一次结果文件，并设置 `OPENLOGOS_TEST_RESULTS_RESET=1`，让 reporter 只追加。
- 按叶用例**自己的名称**筛选，不看分组名与文件路径；reporter 不按清单丢弃结果。
- 命令缺失、非零退出或输出无法解析时，以及选中路径过长（Windows 30000 个字符，其余平台 200000 个字符）时，执行原测试命令；收窄的启动仍被系统以 `E2BIG` 拒绝时，入口执行一次原测试命令。
- 排除 `[manual]` 用例的配置保持不变。

`spec/test-results.md`（由 `init` / `sync` 部署到 `logos/spec/`）提供现成模板：

| 框架 | 入口 | 文件内筛选 |
|------|------|------------|
| vitest | Node 入口；选中文件经 `OPENLOGOS_SELECTED_TEST_FILES` 交给 vitest 配置函数，收窄 `include`、`includeSource` 与 `typecheck.include` | 自定义 vitest runner 把清单外的叶用例标为不运行 |
| pytest | Python 入口；选中文件作为位置参数 | `conftest.py` 收集阶段按测试函数本名筛选 |
| jest | Node 入口；选中文件经 `--runTestsByPath` 交付 | jest 测试环境跳过清单外的叶用例（jest 27 与 30 一致） |
| JUnit 5 / 经 Vintage 的 JUnit 4（Maven、Gradle） | Node 入口，始终执行项目原测试命令，不传 `-Dtest` / `--tests` | JUnit Platform 发现后过滤器按方法本名筛选；结果监听器写 JSONL |

Java 项目须让 `junit-platform-launcher` 在测试编译期可见，Gradle 的原测试命令须带 `--rerun`（Gradle 7.6 起）。已经自行实现选文件的项目可以继续使用自己的实现。[`code-implementor`](/zh/skills/code-implementor) Skill 会在创建共享 reporter 的同一批中生成入口。
