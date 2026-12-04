# 测试结果格式规范

> 版本：0.1.0
>
> 本文档定义 OpenLogos 的标准化测试结果输出格式。AI 在生成测试代码时必须内嵌 reporter，按此格式输出每个用例的运行结果，供 `openlogos verify` 读取和验收。

## 概述

OpenLogos 不绑定任何测试框架。取而代之的做法是：**AI 在生成测试代码时内嵌一个小型 reporter**，测试运行后自动将每个用例的结果追加写入统一格式的文件。`openlogos verify` 命令只需读取该文件即可完成验收判定。

这套机制的核心优势：

- **零框架依赖**：vitest、jest、pytest、go test、cargo test 均可产出同一格式
- **零适配成本**：`openlogos verify` 只解析一种格式
- **AI 天然能做**：reporter 代码不超过 20 行，AI 在生成测试代码时顺手写入
- **用例 ID 是原生的**：不需要从测试名称里正则提取，ID 直接是数据字段

## 文件路径

测试结果文件的默认路径为：

```
logos/resources/verify/test-results.jsonl
```

可通过 `logos.config.json` 的 `verify.result_path` 字段自定义路径。

## 格式：JSONL

文件格式为 **JSONL**（JSON Lines）——每行一个独立的 JSON 对象，以换行符分隔。

选择 JSONL 而非完整 JSON 数组的理由：

| 特性 | JSONL | JSON 数组 |
|------|-------|----------|
| 追加写入 | 直接 append 一行 | 需维护数组闭合括号 |
| 流式读取 | 逐行解析 | 需读完整个文件 |
| 部分损坏 | 一行损坏不影响其他行 | 括号不匹配则整个文件不可解析 |
| 跨语言写入 | `JSON.stringify(obj) + "\n"` | 需手动管理逗号和括号 |

## 字段定义

每行是一个 JSON 对象，包含以下字段：

| 字段 | 类型 | 必需 | 说明 |
|------|------|------|------|
| `id` | string | 是 | 用例 ID，与 `test-cases.md` 中的 `UT-xx` / `ST-xx` 完全一致 |
| `status` | `"pass"` \| `"fail"` \| `"skip"` | 是 | 运行结果 |
| `duration_ms` | number | 否 | 执行耗时（毫秒） |
| `timestamp` | string (ISO 8601) | 否 | 执行时间，如 `2026-04-03T15:30:01Z` |
| `error` | string | `status=fail` 时必需 | 失败原因（断言错误信息） |
| `scenario` | string | 否 | 场景编号（如 `S01`），用于验证 ID 前缀一致性 |
| `reason_code` | string | 否 | 机器可读的跳过原因（verify-self-sufficient-cases）；平台跳过固定为 `"platform-unavailable"`，见「verify 跳过分类」 |
| `detail` | string | 否 | 跳过原因说明；平台跳过时必须为非空字符串，写明需要的平台或执行条件（如 `requires win32`） |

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
- `status` 仅允许三个值：`pass`、`fail`、`skip`
- `error` 在 `status=fail` 时必须提供，其他状态可省略
- `reason_code` / `detail` 可选，旧记录不写时原样有效；它们不改变 `status` 的语义，只供「verify 跳过分类」判定
- 同一个 `id` 如果出现多次（如重试），`openlogos verify` 按「同 ID timestamp 去重全序规则」取最新一次的结果（完整算法见「JSONL 结果账本一致性与 Gate 判据 → 归一化规则」；该 ID 存在任一缺失/非法 `timestamp` 时整组退回文件行序 last-wins，等价旧行为——旧 reporter 不写 `timestamp`，产物零行为变化）

### `[manual]` 标记用例

`[manual]` 表示**需要人参与**的 UT / ST / SMOKE 用例（verify-self-sufficient-cases，功能规格 §2.106.2；SMOKE 来源变更 smoke-manual-acceptance，功能规格 §2.107.2）。在 `test-cases.md` 中，于首格 ID 后追加标记：

```markdown
| ST-S01-05 [manual] | 需要人在真实终端里观察颜色与光标 | ... |
| UT-S01-77 [manual/windows] | 需要人在 Windows 上确认系统弹窗 | ... |
| SMOKE-core-12 [manual] | 需要人在实机上安装签名包并确认首启界面 | ... |
```

**判据**：保留预装的机器环境，换一个待验版本（新的提交或制品），移除上一版本的结果与人工证据后，verify 命令能自行产生适用于新版本的证据——不需要人参与，不标 `[manual]`；否则需要人参与，必须标 `[manual]`。

- 机器自动签发、采集或获取的证据可用于自动验收；每个版本都要人重新准备的证据（例如带制品摘要的外部证据索引、人工截图）归入需要人参与。
- 一次性准备机器（安装 Docker、JDK、编译器等）不算人参与，但必须在 `verify.requirements` 中声明，见「verify 环境要求声明、对账与预检」。
- 典型的需要人参与情形：人工观察真实 TTY/PTY 渲染或界面效果、点击系统确认框、插拔设备、在实机上安装签名包、输入验证码、每个版本提供新的凭据或证据文件。
- `[manual/<平台>]` 表示「需要人参与，且在该平台上执行」。
- 判据对 UT、ST、SMOKE 相同。人工用例在部署后的冒烟阶段按环境开关由人执行并记录（`openlogos accept`），待验收清单、记录与门禁规则见本文件「Smoke 人工用例与冒烟阶段人工验收」与 `spec/environments.md` §15。

`[manual]` 用例的行为规则：

- **不写入 JSONL**：`[manual]` 用例不由自动化测试执行，不产出 JSONL 记录；UT/ST 结果出现即 `manual_test_result_id`，SMOKE 结果出现即 `manual_smoke_result_id`
- **不计入 `defined_count`**：`openlogos verify` 扫描 test-cases.md 时跳过这类用例，不计入覆盖率分母
- **不出现在 `uncovered_cases`**：不会因为缺少运行结果而报告为未覆盖
- **单独计入 `manual_count`**：在 summary 中以独立字段展示，方便感知人工用例数量
- **AC trace 中标记为 `MANUAL_PENDING`**：若某个验收条件（AC）关联的用例全部为 `[manual]`，该 AC 标记为 `🔵 MANUAL`（人工待验），不触发 Gate 3.5 失败；人工结果在冒烟阶段记录，不回写 verify 的 AC trace

#### 人工用例不得被测试入口启动

verify 只在统计时排除人工 ID，预跑命令整条执行，reporter 在测试结束后才处理结果——这些都挡不住人工用例被启动。因此：

- 项目的 verify 预跑命令（`pre_run_command` / `regression_command` / `incremental_command`，含 `verify.modules.<id>` 命令组）必须在**调度前**排除 `[manual]` 用例的测试代码，沿用项目已有的测试分组、独立文件命名或独立入口（例如 vitest 的 `exclude` 匹配 `*.manual.test.ts`、pytest 以 marker 反选 `-m "not manual"`）。
- 人工用例的测试代码可以保留，供人工验收时用独立入口启动。
- 验收方式：已标人工的用例一旦被启动就写哨兵文件；普通最终 verify 完成后，自动用例有结果、哨兵文件不存在。

## 运行约定

### `verify.pre_run_command`（兼容配置）

`verify.pre_run_command` 保持兼容，用于单阶段全量测试。配置后，`openlogos verify` 在读取 `verify.result_path` 前执行该命令：

```json
{
  "verify": {
    "result_path": "logos/resources/verify/test-results.jsonl",
    "pre_run_command": "npx vitest run"
  }
}
```

此字段适用于只需要一条命令生成完整 `test-results.jsonl` 的项目。若同时配置两阶段字段，`openlogos verify` 优先执行两阶段模型，并在输出中标记 `pre_run_command` 作为兼容配置保留。

**为什么需要预跑配置**：reporter 每次运行测试时会清空 `test-results.jsonl`，若只跑部分场景的测试（如变更提案只涉及 S03），JSONL 将缺少其他场景（S01、S02）的结果，导致 `openlogos verify` 覆盖率不足而失败。配置预跑命令后，verify 会先跑完整测试再读取结果，覆盖率始终完整。

常见框架对应命令：

| 测试框架 | pre_run_command |
|---------|----------------|
| vitest | `npx vitest run` |
| jest | `npx jest` |
| pytest | `pytest` |
| go test | `go test ./...` |
| cargo test | `cargo test` |

> `code-implementor` Skill 在生成测试代码后会自动检查并写入此字段，无需手动配置。

### `verify.regression_command` 与 `verify.incremental_command`

两阶段模型用于先运行回归测试，再运行增量测试：

```json
{
  "verify": {
    "result_path": "logos/resources/verify/test-results.jsonl",
    "regression_command": "npm test",
    "incremental_command": "npm run test:changed",
    "regression_result_path": "logos/resources/verify/test-results.regression.jsonl",
    "incremental_result_path": "logos/resources/verify/test-results.incremental.jsonl",
    "merge_results": "last-write-wins"
  }
}
```

执行语义：
1. 若配置 `regression_command`，先执行回归测试。
2. 若配置 `incremental_command`，再执行增量测试。
3. CLI 合并阶段结果，写入 `result_path`。
4. 同一个用例 ID 多次出现时（含跨阶段重复），按**「同 ID timestamp 去重全序规则」**取一条生效记录（contract-self-description 统一算法，见「归一化规则」第 5 条）：该 ID 全部 `timestamp` 合法 → 绝对时刻最新优先、同刻按合并后文件行序后者优先；存在任一缺失/非法 → 该 ID 整组退回合并后文件行序 last-wins。**两阶段合并与单文件去重不得各自实现两套语义**。
5. 若未配置阶段结果路径，CLI 必须用临时快照或等价机制避免第二阶段 reporter 清空第一阶段结果。

**`merge_results: "last-write-wins"` 配置值语义升级（contract-self-description）**：枚举值名称保留（**兼容名称，不新增枚举、不要求迁移**），其规范语义即上述统一全序算法——对不写 `timestamp` 的旧 reporter 产物，算法必然命中「整组退回行序 last-wins」分支，行为与旧名字面含义逐字节一致（零行为变化）；写 `timestamp` 的新 reporter 则取真正最新的执行证据。该配置语义以 S13 测试用例为验收锚（两阶段合并路径的 timestamp 去重回归）。

### `verify.sandbox_mode` / `smoke.sandbox_mode`

OpenLogos 的 JSONL reporter 仍然负责写入测试结果，但当 `verify` 或 `smoke` 开启沙箱模式时，reporter 和命令执行器的职责必须分离：

- reporter 只写配置声明的结果文件；
- CLI 负责在沙箱中执行测试命令；
- CLI 负责回收结果文件并阻断仓库工作区的额外写入。

### 新增约束
- `verify.sandbox_mode="always"` 时，测试命令不得直接写入仓库根目录中的非白名单路径。
- `smoke.sandbox_mode="always"` 时，`smoke.command` 不得直接写入仓库根目录中的非白名单路径。
- 若测试脚本在沙箱内失败，CLI 必须保留失败输出，并在 JSON / 文本结果中暴露 `sandbox` 诊断。
- 阶段化结果路径（`regression_result_path` / `incremental_result_path`）与沙箱隔离可以同时存在，二者不冲突。

### 覆盖不足诊断

当项目没有配置 `pre_run_command`、`regression_command` 或 `incremental_command`，且 verify 发现覆盖不足时，CLI 必须诊断这可能是只运行了局部测试导致，并建议配置 verify 预跑命令。

该诊断不改变 Gate 判定：覆盖不足仍为 FAIL。

### 清空策略

每次完整测试运行前，reporter 应**清空**（truncate）对应阶段的结果文件，确保文件只包含最近一次运行的结果。推荐方式：

- 在测试套件的 `globalSetup` 或等效钩子中清空文件
- 或者 reporter 的初始化阶段写入空文件

两阶段模型下，回归阶段和增量阶段可以写入不同结果文件；如果两个阶段都写入默认 `result_path`，CLI 必须在阶段之间保留快照，确保最终合并结果不会丢失第一阶段覆盖。

### reporter 输出建议
```json
{"id":"UT-S13-01","status":"pass","duration_ms":12,"timestamp":"2026-04-10T10:00:00Z"}
```

当启用沙箱时，reporter 不需要知道沙箱实现细节，但可在错误消息中保留命令上下文，便于 CLI 汇总诊断。

### 兼容性
- 现有 reporter 仍然按原格式工作，不需要新增字段。
- CLI 新增的沙箱执行器不得改变 `test-results.jsonl` 的基本 schema。

### 目录创建

reporter 在写入前应确保 `logos/resources/verify/` 目录存在（`mkdir -p` 等效操作）。

### 分批闭环执行约定（大任务）

当 Phase 3 Step 5 采用“分批生成”时，reporter 仍按一次完整测试运行的口径输出结果，并遵循以下约束：

1. **用例 ID 对齐**：每一批开始前先声明本批覆盖的 `UT-xx` / `ST-xx`，测试代码中写入的 `id` 必须与 `logos/resources/test/*.md` 完全一致
2. **清空策略一致**：无论是否分批，执行“本批完整测试”前都必须先清空结果文件，避免混入旧批次数据
3. **重复 ID 判定**：同一 `id` 在同次运行中出现多条记录（如重试）时，`openlogos verify` 仍以最后一条为准
4. **批次可独立验收**：建议每一批产出后立即运行测试并校验 JSONL，可在批次内尽早发现“只写业务未写测试”或 ID 不匹配问题

## AI 生成 reporter 代码模板

以下是各语言的 reporter 参考实现。AI 在 Phase 3 Step 5（代码生成，由 `code-implementor` Skill 驱动）时，应根据项目的 `tech_stack` 选择对应语言的模板，嵌入到测试代码中。

### 推荐：共享 reporter 文件模式

**不要在每个测试文件里内联 reporter 代码**。多文件项目应创建一个共享工具文件，统一 import：

```
<test-root>/
└── helpers/
    └── reporter.ts    ← 所有测试文件从这里 import
```

这样做的好处：
- 路径配置只有一处，不会因为文件位置不同导致写入路径错误
- 新增测试文件时只需 import，不会遗漏 reporter
- 清空策略（truncate）只在一处维护

### TypeScript (vitest / jest)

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
    // 经测试入口启动时，结果文件已由入口清空一次，这里只追加（见「按清单选文件的测试入口」）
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

测试框架按文件隔离执行时（vitest、jest 的缺省行为），每个测试文件各有一份 reporter 模块，各自在首次上报时清空结果文件，后一个文件会抹掉前一个文件的结果。经「按清单选文件的测试入口」启动时，入口在框架运行之前清空一次并设置 `OPENLOGOS_TEST_RESULTS_RESET=1`，reporter 只追加，多个文件的结果都保留。不经入口直接运行多个测试文件的项目，应改在 `globalSetup` 中清空（见「清空策略」）。

### Python (pytest)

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

Python 测试函数命名约定——用下划线替代连字符：

````python
def test_UT_S01_01_detect_project_name():
    result = detect_project_name("/path/to/project")
    assert result["name"] == "my-project"
````

编号只从测试函数本名提取。文件名、目录名或类名里带编号时不影响结果：`tests/test_UT_S01_01.py::test_UT_S01_02_other` 的编号是 `UT-S01-02`。经「按清单选文件的测试入口」启动时，结果文件由入口清空，reporter 只追加。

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

## Smoke 结果与覆盖预检

部署后 smoke 用例使用同一类 JSONL 结果格式，但默认写入：

```text
logos/resources/verify/smoke-results.jsonl
```

可通过 `logos.config.json.smoke.result_path` 覆盖该路径。每行仍为一个 JSON 对象：

```json
{ "id": "SMOKE-core-01", "status": "pass", "timestamp": "2026-06-28T00:00:00.000Z", "scenario": "cli version" }
```

当提案新增或修改 `logos/resources/test/smoke/*.md`，code 阶段必须同步实现可执行 smoke 闭环：

- `scripts/smoke-*.sh`、`scripts/smoke-*.js` 或等效 smoke runner 必须覆盖新增或修改的 `SMOKE-*` ID。
- runner 必须写入 `smoke-results.jsonl` 或 `smoke.result_path` 指定路径。
- `smoke.command` 必须能执行新增 runner；推荐配置为 `node scripts/run-smoke.js` 统一 dispatcher，由 dispatcher 自动发现并运行 `scripts/smoke-*`。
- `openlogos verify` / code completion gate 可执行 smoke 覆盖预检：若本提案新增 smoke ID 但缺少 runner、reporter 或执行结果，应输出 `smoke_runner_missing`、`smoke_reporter_missing` 或 `smoke_cases_uncovered`，并阻断 code 完成。

推荐项目在根目录提供：

```json
{
  "smoke": {
    "command": "node scripts/run-smoke.js",
    "result_path": "logos/resources/verify/smoke-results.jsonl"
  }
}
```

`scripts/run-smoke.js` 负责发现并顺序运行 `scripts/smoke-*.sh` / `scripts/smoke-*.js`。runner 可通过 `OPENLOGOS_SMOKE_RESULT_PATH` 读取目标结果路径，避免硬编码。

### 目标环境注入与 `target_environment`（environment-registry）

- 项目存在 `logos/environments.yaml` 且执行 `openlogos smoke --env <id|alias>` 时，CLI 以环境变量 `OPENLOGOS_SMOKE_ENV=<解析后的 id>` 运行 `smoke.command`（含沙箱内执行）。登记表不存在时不注入。
- smoke 结果行新增**可选**字段 `target_environment`（string）：runner 写入其**实际验证的**环境 id，通常取自 `OPENLOGOS_SMOKE_ENV`，但必须是 runner 真正访问的目标，不得在访问了其他环境时照抄注入值。

```json
{ "id": "SMOKE-core-01", "status": "pass", "timestamp": "2026-10-14T08:00:00.000Z", "target_environment": "prod" }
```

- 既有字段 `environment`（若 runner 写入）是 runner 自定义的执行环境标签，语义不变，不参与环境证据判定。
- CLI 只就计入门禁的结果行判定环境证据：任一行声明与本次环境不一致 → 登记表存在时门禁 FAIL，原因 `SMOKE_ENV_EVIDENCE_MISMATCH`；全部声明一致 → 记为已声明；存在缺少声明的行 → 门禁按既有判据计算（兼容旧 runner），但本次结果不算「已在该环境验证」。判定细节与账本记录见 `spec/environments.md` §5、§6。
- 本字段不改变 `id` / `status` / `reason_code` / `detail` 的既有语义，也不改变覆盖预检与 skip 统计口径。

## JSONL 结果账本一致性与 Gate 判据

`openlogos verify` 读取 `test-results.jsonl` 时，必须把“结果格式合法”和“统计自洽”作为 Gate PASS 的前置条件。

### skip 结果的有效通过语义

`status:"skip"` 表示用例已被当前测试运行明确处理，但因本机环境、外部依赖、部署目标或平台能力限制未实际执行断言。它不同于未覆盖：

- skip 结果必须由 reporter 显式写入 JSONL；
- skip 计入 `executed_count`，并使对应定义用例计入 covered；
- skip 计入 `skipped_count`，并继续暴露在 `skipped_cases` / 报告的跳过列表中；
- skip 不计入 `failed_count`，也不作为 Gate 失败原因；
- 在计算通过率时，skip 视为有效通过，使用 `(passed_count + skipped_count) / executed_count`。

该语义只适用于合法、已定义、非 `[manual]` 的自动化结果。非法 JSON、未知 ID、manual ID、缺失 `fail.error` 等账本一致性错误仍必须使 Gate FAIL。

### 归一化规则

1. 每行必须是 JSON 对象。
2. 每条记录必须包含字符串 `id` 和 `status`。
3. `status` 只能为 `pass`、`fail` 或 `skip`。
4. `status="fail"` 时必须提供非空 `error`。
5. 同一 `id` 多次出现时，在**合法记录**之间按「同 ID timestamp 去重全序规则」取一条生效记录（contract-self-description，替代旧「最后一条合法记录生效」行序规则）：
   1. 先对该 ID 的每条记录严格解析 `timestamp`（ISO 8601，含时区偏移归一为绝对时刻）；非法格式一律按「缺失」处理；
   2. **该 ID 全部记录时间戳均合法** → 按绝对时刻比较取最新；同一时刻（含不同时区表示的同刻）→ 文件行序后者优先；
   3. **该 ID 存在任一缺失/非法时间戳** → 该 ID 整组退回文件行序 last-wins（等价旧行为——不对不完整证据做时间猜测，对齐宁慢勿错杀原则，也保证旧 reporter 产物零行为变化）。

   去重按 ID 分组独立进行；一个 ID 退回行序不影响其他 ID 按时间戳去重。旧 reporter（完全不写 `timestamp`）的账本对每个 ID 均命中第 3 条 → 与旧版结论逐字节一致，**零行为变化**。实现测试必须覆盖混合情况：乱序追加、缺失+合法混排、非法格式、异时区同刻。
6. 非法记录必须进入诊断集合，不得被静默丢弃后继续 PASS（去重只在合法记录之间进行，不吞非法行）。

### ID 对齐规则

1. 自动化结果 ID 必须与 `logos/resources/test/**/*.md` 中定义的非 `[manual]` `UT-*` / `ST-*` 用例完全一致。
2. 未定义 ID 必须被报告为 `unknown_test_result_id`。
3. `[manual]` 用例不得写入 JSONL；若出现，应报告为 `manual_test_result_id`。

### 统计不变量

去重（按上文「同 ID timestamp 去重全序规则」）并过滤为合法自动化结果后，verify 汇总必须满足：

```text
passed_count + failed_count + skipped_count == executed_count
executed_count <= defined_count
covered_count + uncovered_count == defined_count
```

通过率必须按有效通过数计算：

```text
effective_passed_count = passed_count + skipped_count
pass_rate_pct = executed_count > 0 ? round(effective_passed_count / executed_count * 100) : 0
```

若 `failed_count == 0`，还必须满足：

```text
passed_count + skipped_count == executed_count
pass_rate_pct == 100
```

任一不变量失败时，`gate.result` 必须为 `FAIL`，`gate.reason` 必须非空，推荐使用 `result_ledger_inconsistent` 或具体错误码。

**与去重规则的关系（contract-self-description）**：上述守恒不变量与「JSON 输出建议」的 `consistency` 契约均在**去重后**的结果集上计算；去重规则的变更只影响「同一 ID 多条记录取哪一条」，**不改变 `consistency` 既有契约**（字段形态、`ok` 判据、FAIL 语义均不变）。极端场景（乱序追加的 jsonl）下 verify 结论可能与旧版不同——这正是改造目的：取真正最新的执行证据，而非文件末尾的陈旧证据。

### JSON 输出建议

`openlogos verify --format json` 应输出可选 `consistency` 字段，供自动化消费方展示诊断：

```json
{
  "consistency": {
    "ok": false,
    "reasons": ["unknown_test_result_id", "result_count_mismatch"],
    "unknown_result_ids": ["UT-S13-GHOST"],
    "manual_result_ids": [],
    "invalid_results": [
      {"line": 3, "id": "UT-S13-X", "reason": "invalid_status"}
    ],
    "count_mismatches": ["passed_failed_skipped_ne_executed"]
  }
}
```

当 `consistency.ok === false` 时，任何客户端都必须把 verify 视为未通过；不得仅因 `failed_count == 0` 和 `uncovered_count == 0` 继续推进 archive、deploy 或 release。

## 与其他规范的关系

| 规范 | 关系 |
|------|------|
| `test-writer` Skill | 定义用例 ID（`UT-xx` / `ST-xx`），是 JSONL 中 `id` 字段的来源 |
| `test-orchestrator` Skill | API 编排测试也可产出同格式 JSONL |
| `directory-convention.md` | 定义 `logos/resources/verify/` 目录位置 |
| `logos.config.json` | `verify.result_path` 可覆盖默认路径 |
| `openlogos verify` 命令 | 读取此格式文件，生成验收报告 |

## 切片 checkpoint 的结果集合与 pending 语义

### 三个集合

切片感知 verify 必须在读取 reporter JSONL 前确定以下互斥/包含关系：

- `eligible_test_ids`：本轮必须有合法最终结果、参与覆盖率与 Gate 的测试。
- `pending_test_ids`：属于未来未确认切片，尚不要求结果且不进入分母。
- `defined_test_ids`：已合并测试规格中全部非 manual ID，满足 `eligible ∪ pending ⊆ defined`。

checkpoint 下 eligible 按 manifest 冻结的验收范围 `verify_scope`（`spec/test-slice-manifest.md` §3、§7）分支：

- `baseline`（含旧 manifest 缺该字段）：eligible 为基线回归、已确认切片与 attempted slice 的并集；
- `owned`：eligible 只为已确认切片与 attempted slice 的 owned tests 并集，基线回归不在 eligible，既不计入分母也不计 uncovered，由 final 统一回归。

两种范围下 pending 都为其余 owned tests。final 下 eligible 等于全部 defined，pending 为空，与范围无关。

checkpoint 执行预跑命令前，verify 除注入 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`（本轮 eligible）外，再注入 `OPENLOGOS_VERIFY_SLICE_SCOPE=baseline|owned`；final 不注入后者。runner 可据此只运行覆盖 eligible 的测试，测试 ID 到测试文件的映射由各项目 runner 自行决定。**runner 只能输出 eligible 内的结果**这条规则对两种范围相同：`owned` 范围下输出的基线 ID 与 pending ID 一样按 `result_outside_eligible_scope` 处置。

### reporter 处理

1. reporter 格式、合法 `status`、timestamp 去重与手工用例排除沿用既有规则。
2. 覆盖率只按 eligible 计算：

```text
covered = eligible ∩ latest_result_ids
uncovered = eligible − covered
coverage = |covered| / |eligible|
```

3. pending 没有结果是合法状态，不生成 pass/skip 行，不进入 uncovered。
4. reporter 若意外输出 pending ID，保留该行供诊断但不得使未来切片提前确认；严格模式以 `result_outside_eligible_scope` 失败。
5. 未在 defined 中的结果仍按既有 unknown ID 硬门失败。

### 基线回归集合

`baseline_test_ids = defined_test_ids − manifest_owned_test_ids`。验收范围为 `baseline` 时，它在每个 checkpoint 都属于 eligible，用于阻止当前切片破坏未触达能力；为 `owned` 时，它不属于任何 checkpoint 的 eligible，只在 final 中被验收——用例规模达到阈值的项目以此换取每片验收的提速，回归在 final 一次发现。manifest owned 集合必须只包含本提案新增或修改的测试 ID；不得把全项目测试都分配到切片以逃避基线定义。

### checkpoint/final 报告

验收报告新增 mode、attempted slice、验收范围（`baseline` / `owned`；`owned` 时注明「基线回归由 final 承担」）、eligible/pending 数量和 ID 清单、manifest fingerprint、confirmed slices。checkpoint PASS 明确标注“切片检查点通过，非最终验收”，不得产生最终 `VERIFY_PASS`。final 报告继续给出全量覆盖率与 Gate 结论。多模块项目中，验收范围为 `owned` 的 checkpoint 不写、不改各 initial 模块的模块验收报告（模块报告按完整用例子集统计，只验收 owned 时会把基线误报为未覆盖，见「多模块项目的模块验收报告与模块冒烟报告」）；`baseline` 范围的 checkpoint 与 final 照旧写。

### checkpoint 账本

`SLICE_CHECKPOINTS.jsonl` 每行至少包含：`schema`、`slice_id`、`manifest_sha256`、`result`、`eligible_test_ids_sha256`、`timestamp`。有效完成只采信当前 manifest 哈希的最新 PASS；相同 identity 的重复 PASS 幂等。FAIL 可留作审计，但 attempted identity 由“缺少有效 PASS 的首片”恢复。

### 安全边界

- pending 不是 reporter status，允许的结果状态枚举不新增 `pending`。
- checkpoint 不降低非法状态、unknown ID、重复结果和 100% eligible coverage 硬门。
- final 不允许 pending，不接受部分结果。
- manifest 恢复态不读取旧 JSONL 计算 Gate，不生成验收报告假失败。

## 沙箱复用配置

> 归属「`verify.sandbox_mode` / `smoke.sandbox_mode`」；来源变更 verify-sandbox-reuse-0-16-1（决策 C01、C02），功能规格 §2.91。本节为 `verify` / `smoke` 两个新增可选配置字段的权威定义；`spec/logos.config.schema.json` 的 `verify` / `smoke` 节点未限制额外属性，新字段不会被拒绝，schema 补录另案处理。

### 字段

| 字段 | 所在节点 | 类型 | 默认 | 说明 |
|---|---|---|---|---|
| `sandbox_reuse` | `verify`、`smoke` | boolean | `true` | 仅在 `sandbox_mode` 为 `auto` / `always` 时生效。`true`：每项目一份持久沙箱，跨运行留存并增量同步；`false`：一次性临时沙箱（引入复用前的行为） |
| `sandbox_cache_paths` | `verify`、`smoke` | string[] | `[]` | 工作区相对路径。命中的路径归沙箱所有：同步时不从工作区复制、不删除，跨运行留存（如 Rust 的 `target`、`src-tauri/target`） |

```json
{
  "verify": {
    "pre_run_command": "cargo test && node scripts/report.js",
    "sandbox_mode": "auto",
    "sandbox_root": "/Volumes/BuildWork/openlogos-sandbox",
    "sandbox_reuse": true,
    "sandbox_cache_paths": ["src-tauri/target"]
  }
}
```

### 约束

- 默认值在读取时补齐；`openlogos init` / `sync` 不向配置写入这两个字段。
- `sandbox_cache_paths` 的非法项（绝对路径、规范化后含 `..`、为空或项目根、与任一白名单结果路径相同 / 为其祖先 / 为其后代）被忽略并在 `sandbox.diagnostics` 中给出诊断，按普通镜像路径处理。**结果文件不得放在缓存路径内**——reporter 写入的结果文件必须随每次同步被工作区状态覆盖，才能保证回收的是本次结果。
- 缓存路径**不豁免**写入审计：`sandbox_deny_workspace_write=true` 时，命令对缓存路径的写入与其他非白名单写入同口径（`auto` 告警、`always` 失败）。需要在 `always` 下使用缓存路径的项目，应让构建产物写到工作区之外（如 cargo 的 `CARGO_TARGET_DIR`）。
- reporter 不需要感知复用：清空策略不变，每次完整测试运行前仍应清空对应阶段的结果文件。verify 在执行预跑命令前清空结果文件，清空后的状态经同步进入沙箱。
- 复用不改变 `test-results.jsonl` 的 schema 与门禁判据。

## 按模块限定 verify 范围的运行约定（module-scoped-verify）

本节约定多模块项目按模块限定 verify 范围时，CLI 执行哪些命令、怎样收集结果、核对哪些用例。范围 M 的计算与回落规则见功能规格 §2.96；`modules[].paths` 见 `spec/logos-project.md`「paths 模块字段」；`verify.modules.<模块 id>` 见 `spec/logos.config.schema.json`。

### 启用条件

按顺序取第一条成立的：

1. 传入 `openlogos verify --all` → `scope.mode = "all"`，按全部已登记模块执行与核对。
2. 项目只有一个模块，或没有任何模块声明非空 `modules[].paths` → **未启用**：本节以下规则全部不适用。verify 走前文「运行约定」的现有流程，命令只用项目级，不注入 `OPENLOGOS_VERIFY_MODULES`，不过滤用例与结果，与引入前逐字节一致。
3. 其余情况 → 计算范围 M，结果为 `scope.mode = "module"` 或 `"fallback-full"`。回落全量时按全部已登记模块执行与核对，仍适用本节的命令选择规则（与「未启用」不同）。

### 执行哪些命令

1. 按 `logos-project.yaml` 中的模块顺序遍历范围内的模块。某模块配置了 `verify.modules.<id>`，就用它的命令组；否则用项目级命令组（`verify.pre_run_command`，或 `verify.regression_command` / `verify.incremental_command`）。`verify.modules.<id>` 的三个字段都缺省，视为未配置模块级命令。
2. 三个字段取值完全相同的命令组视为同一组，服务多个模块时只执行一次，按首次出现的顺序执行。
3. 每个命令组内部沿用前文的两阶段优先规则（与项目级相同，review F4）：命令组中 `regression_command`、`incremental_command` 任一存在，就按 regression → incremental 执行已配置的阶段，同组的 `pre_run_command` 作为兼容配置保留、记为跳过（`pre_run.commands[]` 中 `stage:"pre_run"`、`status:"skipped"`，并给出兼容跳过诊断）；只有两阶段命令都不存在时才单阶段执行 `pre_run_command`。
4. 全部命令组都执行完才判定。任一命令非零退出 → 既有的 `pre_run_failed` 门禁原因；JSON 的 `pre_run.commands[]` 每条带 `modules`（该命令组服务的模块 id 数组），诊断点名失败命令所服务的模块。
5. `verify.modules` 中出现未在 `logos-project.yaml` 登记的模块 id 时，产生警告诊断 `verify_module_unknown`，忽略该项，不影响门禁。

### 注入的环境变量

- `OPENLOGOS_VERIFY_MODULES`：本条命令所属命令组服务的模块 id，以逗号分隔。runner 可据此只执行这些模块的测试。
- `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`：照旧注入（切片感知 verify），取值为与范围内用例求交后的集合。
- 未启用模块范围时不注入 `OPENLOGOS_VERIFY_MODULES`。

### 结果收集与合并

每个阶段执行前清空其结果文件，执行后收集内容。全部命令组、全部阶段收集到的内容，按「归一化规则」第 5 条的同 ID 去重全序规则合并，写入 `result_path`。这与两阶段模型使用同一套机制，不另立第二套合并语义。多个命令组都写默认 `result_path` 时，CLI 必须在命令组之间保留快照，与两阶段模型对默认路径的要求相同。

### 核对哪些用例

- **用例归属**：测试规格文件按文件名 `<module>-` 前缀归属模块，前缀按已登记模块 id 最长匹配。前缀属于范围 M 的文件计入；文件名不带已登记模块前缀的视为全局用例，始终计入。verify 的用例提取与切片 manifest 的用例提取使用同一口径。
- **范围外结果**：结果行的 `id` 属于范围外模块的用例时忽略：不判为未定义（unknown）、不判为 `outside_eligible`、不计入任何统计；被忽略的行数写入 `scope.out_of_scope_result_count`。
- **范围内**的定义、覆盖、失败与 skip 判据与「JSONL 结果账本一致性与 Gate 判据」完全相同，只是计算对象换成范围内用例集。
- `scope.mode` 为 `"all"` 或 `"fallback-full"` 时，范围内用例即全部用例，`out_of_scope_result_count` 为 0。

### 与 reporter 的关系

reporter 不需要感知模块范围：照常写全部执行过的用例结果，范围裁剪由 CLI 完成。reporter 写出了范围外模块的结果行也不会造成失败，只计入 `out_of_scope_result_count`。

## 按模块限定 smoke 范围的运行约定（module-scoped-env-smoke）

> 来源变更 module-scoped-env-smoke（决策 C01），功能规格 §2.98；启用条件、目标模块与部署上下文的权威定义见 `spec/environments.md` §14。本节约定 smoke runner 与结果文件在按模块区分启用时的行为，对未启用的项目（单模块；多模块但没有任何模块声明 `deployment_gates.<module>.environments` 且没有 `smoke.modules`）不产生任何变化。

### 应覆盖用例

- **独立 smoke 模块**（smoke-scope-isolated-modules，决策 C01；proposal-r1 F1）：已登记模块在 `smoke.modules.<m>` 中显式配置了有效的非空 `command`，即本次实际执行该模块自己的命令（`scope.command_source="module"`）。只写 `result_path` / `report_path`、空对象或缺省 `command` 的模块仍执行项目级 runner，不是独立模块。
- 目标模块为 m 时，规格文件按文件名前缀归属模块（已登记模块 id 最长匹配），最终应覆盖集合 S：
  - m 是独立 smoke 模块：S = `m-` 前缀规格中的 `SMOKE-*` ∪ C；
  - m 不是独立 smoke 模块：S = 全部 smoke 规格中的 `SMOKE-*` − 前缀属于其他独立 smoke 模块的规格中的 `SMOKE-*` ∪ C。
  - 不带任何已登记模块前缀的规格只计入非独立模块；独立模块自己的 smoke 规格必须带模块前缀。没有任何独立模块时，每个模块的 S 都是全部规格加 C。
  - C 为**提案上下文**下本提案新增或修改的 smoke 用例（可能属于其他模块前缀或不带前缀的规格）；**版本上下文**下 C 为空——不从无关的活跃提案读取变更用例，也不回退读取全局 guard。覆盖预检与门禁只用 S 这一个集合。
- 独立模块的 runner 只需产出本模块前缀用例与 C 的结果；非独立模块所用 runner（通常为项目级）须覆盖不带前缀的规格，其中用例的 fail 照常阻断门禁，不会被当作范围外结果忽略。
- 不限定模块（`scope.mode=project`）时用全部 smoke 规格（现状）。
- 覆盖预检（`smoke_runner_missing` / `smoke_reporter_missing` / `smoke_cases_uncovered`）只按本次实际所用命令与本次应覆盖用例判定。

### 执行哪条命令

- `logos.config.json` 的 `smoke.modules.<m>` 存在时用其 `command`、`result_path`、`report_path`，未写的字段回落项目级 `smoke.*`；不存在时用项目级配置。沙箱字段（`sandbox_mode` 等）一律沿用项目级。
- 同一次 `openlogos smoke` 只执行一条命令（目标模块的或项目级的），不跨模块串行执行。

### 注入的环境变量

- 目标模块确定时注入 `OPENLOGOS_SMOKE_MODULE=<m>`，不限定模块时不注入。runner 可据此只运行本模块的用例，但 CLI 的判定不依赖 runner 是否读取该变量。
- `OPENLOGOS_SMOKE_ENV`（目标环境注入，见上节）与 `OPENLOGOS_SMOKE_RESULT_PATH` 的规则不变；结果路径取本次所用配置。

### 结果收集

- 运行命令前清空本次所用的结果文件（既有行为），因此计入门禁的行都来自本次运行。
- 结果行的 ID 在 smoke 规格中已定义、但不在 S 中时忽略不计，计数进 `scope.out_of_scope_result_count`；在 S 中的结果（含属于其他模块前缀的变更用例）一律保留，参与覆盖与失败判定；未定义 ID 照旧按既有规则判定。
- 结果行格式、`target_environment` 与环境证据判定（`spec/environments.md` §6）不变。

## 多模块项目的模块验收报告与模块冒烟报告（module-scoped-phase-reports）

> 来源变更：module-scoped-phase-reports（决策 C01；proposal-r1 F3 处置）。功能规格 §2.99；完成判据的消费方见 `spec/flow-spec.md` §9；模块部署报告见 `spec/environments.md` §14.9。

### 适用范围

只在 `logos-project.yaml` 登记了两个及以上模块的项目中、只为 `lifecycle: initial` 的模块写入。单模块项目与 launched 模块不写；共用的 `acceptance-report.md`、`smoke-report.md` 照旧写入，内容与 Gate 判定不因模块报告而变化；共用报告的写入时机自 verification-history 起统一为最终门禁之后（见「验收历史留存（verification-history）」），模块报告仍在共用报告最后一次写入之后写出。

### 文件与格式

- 模块验收报告：`logos/resources/verify/<m>-acceptance-report.md`；模块冒烟报告：`logos/resources/verify/<m>-smoke-report.md`。每次写入整份覆盖。
- 格式与对应共用报告相同（标题、Summary 表、失败 / 跳过 / 未覆盖清单），统计只按该模块的用例子集。Summary 表新增一行「模块 / Module」（紧接表头分隔行，作为第一行数据），值为模块 id。
- Gate 行固定为 `| **Gate 3.5** | **PASS** |` / `| **Gate 3.8** | **FAIL** |` 形式，与语言无关。消费方只读「模块」行与 Gate 行判定完成：模块报告须是普通文件、「模块」行的值等于目标模块、Gate 行为 PASS；文件缺失或不是普通文件、无 Summary 表、缺「模块」行或值不匹配、缺 Gate 行、Gate 为 FAIL 均为未完成，不做全文匹配（delta-r1 F1）。
- **保留路径**（delta-r1 F1）：多模块项目中，`logos/resources/verify/<id>-acceptance-report.md`、`<id>-deployment-report.md`、`<id>-smoke-report.md`（`<id>` 为任一已登记模块）只由模块报告 writer 写入。共用冒烟报告的配置路径（`smoke.report_path`，或目标模块的 `smoke.modules.<id>.report_path` 覆盖 / 回落后的取值）解析为任一保留路径时，共用报告改写到默认路径 `logos/resources/verify/smoke-report.md`，`diagnostics` 给出警告 `smoke_report_path_reserved`，JSON `report_path` 为实际写入路径，门禁不受影响。单模块项目不设保留路径。
- **原子发布**（delta-r1 F2）：模块报告先在同目录写完整临时文件，再重命名替换正式路径；写入失败时正式路径保持写入前的状态。

### 模块验收报告

- **写入对象**：本次 verify 覆盖的 initial 模块——范围未启用、`--all`、`fallback-full` 时为全部已登记模块中的 initial 模块；`module` 模式时为范围 M 中的 initial 模块。未覆盖模块的已有报告保持不动。
- **用例子集 U(m)**：m 前缀测试规格中的用例 ∪ 不带已登记模块前缀的测试规格中的用例，文件判据与「按模块限定 verify 范围的运行约定」中范围 M={m} 时相同。本提案的变更用例只在属于这些规格时计入。U(m) 为空时不写。手工用例的排除规则与共用报告相同。
- **模块 Gate**：以下全部成立才为 PASS：
  1. U(m) 内零失败、零未覆盖；
  2. 带 `modules` 的预跑命令组非零退出时，只计入该组 `modules` 中的模块；不带 `modules` 的预跑命令（范围未启用时的项目级命令）非零退出，计入每个被覆盖模块；
  3. 无法按用例或命令组归属的拒绝——结果账本不自洽、未定义结果 ID、沙箱判定失败、切片核验失败——计入每个被覆盖模块；
  4. **verify 环境预检类原因**（verify-self-sufficient-cases，功能规格 §2.106.7A）——`verify_requirements_invalid`、`acceptance_requirement_undeclared`、`verify_env_not_ready` 任一命中时，本次没有执行测试，计入每个被覆盖模块；诊断中只属于某些模块的 check 失败，在这些模块的报告里点名，其余被覆盖模块的报告写明「本次未执行测试」；
  5. **用例分层错误**（verify-self-sufficient-cases）——`tier_mismatch_cases` 中属于 U(m) 的 ID 计入 m，不属于的模块不受影响；
  6. **测试变更集无效**（`test_change_set_invalid`，verify-self-sufficient-cases）——计入每个被覆盖模块。
- **预检失败时的写法**：不读取任何结果文件，不计算子集统计；每个被覆盖模块的报告整份覆盖为 FAIL：Summary 表「模块」行照常，计数显示「未执行」，Gate 行为 FAIL，正文写明原因与缺失项。旧的 PASS 报告因此被撤销。
- **写入时机**：全部门禁（含沙箱改判）裁决之后、verify 输出最终结果之前；预检类原因判 FAIL 属于已算出 Gate，照常写入；在算出 Gate 之前就中止时不写。切片 checkpoint 下的写入边界不变。
- runner 无需为模块报告做任何改动：子集统计与归属只使用既有结果行、`pre_run.commands[].modules` 与预检诊断中的归属模块。

### 模块冒烟报告

- **写入对象**：
  - 按模块区分未启用（`spec/environments.md` §14.1）：每个 initial 模块各写一份，用例子集即全部 smoke 规格（内容即项目级结果）；
  - 已启用且目标模块确定（`scope.mode=module`）为 initial 模块 t：写 t 的报告，用例子集为本次应覆盖集合 S(t)（「按模块限定 smoke 范围的运行约定」）；
  - 已启用但不限定模块（`scope.mode=project`），或目标模块为 launched 模块：不写。
- **Gate**：与本次 Gate 3.8 相同；PASS 与 FAIL 都写。smoke 在算出 Gate 之前就以错误退出时不写。
- **写入次序**：在共用报告的最后一次写入（含环境证据收尾按最终结论重写）之后写入，Gate 取最终结论。
- `SMOKE_PASS` / `SMOKE_FAIL`、账本 smoke 行与 smoke JSON 不变。

### 写入白名单

verify 与 smoke 的沙箱允许写入路径分别扩展到本次要写的 `<m>-acceptance-report.md`、`<m>-smoke-report.md`，其余规则不变。

## 验收历史留存（verification-history）

> 来源变更：verification-history（决策 C01～C04；proposal-r1 F1～F5、proposal-r2 F1/F2/F4、proposal-r3 F2 处置）。功能规格 §2.104；目录约定见 `spec/directory-convention.md`「验收历史目录（verification-history）」；JSON 契约见 `spec/cli-json-output.md`「`openlogos history` 命令组与 verify / smoke 的 history 字段（verification-history）」。

### 与最新结果文件的关系

- 最新结果文件（`verify.result_path`、两阶段的 `regression_result_path` / `incremental_result_path`、smoke 的有效 `result_path`）与共用报告照旧每次覆盖写入，供门禁判定、流程派生与宿主读取；本节不改变它们的路径、格式与 reporter 写法。
- 历史另行写入，每次运行一条、写入后不再改写；runner 与 reporter 不感知历史，也无权写历史目录。

### 一次运行的起止

- 起点：命令通过用法、配置与前置拒绝检查后，在执行第一个预跑 / 两阶段命令、运行 smoke 命令或开始读取结果文件之前。
- 终点：同一次调用的最终门禁处（verify 在 smoke 覆盖预检与沙箱裁决之后；smoke 在沙箱失败改判与环境证据改判之后），或进入执行后的既有错误早退处（`NO_TEST_RESULTS`、`NO_TEST_CASES`、`NO_SMOKE_RESULTS`、`NO_SMOKE_CASES`；`outcome: "aborted"`，沿用既有错误信封、错误码与退出码，报告字段缺省）。结果文件存在但为空不属于早退，照常判定。
- 进入执行前的拒绝（用法错误、配置缺失、guard 拒绝、结果路径运行锁冲突 `RESULT_PATH_BUSY`）不记录。
- 共用 `acceptance-report.md` 与共用 smoke 报告在最终门禁之后由同一份最终数据渲染一次，字节保留在进程内存中，分别写入共用报告路径与报告快照；不得从共用报告路径回读快照（该路径不在运行锁集合内，可能已被另一次运行覆盖）。

### 三层数据与字段边界

| 层 | 位置 | 内容 |
|---|---|---|
| 中央索引 | `logos/resources/verify/history/<run_id>.json` | 只含结构化白名单字段（功能规格 §2.104.3）：`schema`、`run_id`、`kind`、`started_at`、`finished_at`、`outcome`、`gate`、`error_code`、`proposal`、`module_scope`、`verify_mode`、`attempted_slice_id`、`environment`、`deploy_id`、`counts`、`failed_ids`、`skipped_ids`、`uncovered_ids`、`flaky_ids`（可选，verify-flaky-rerun）、`level`、`platform`（可选，layered-verification）、`result_source`、`commit`、`cli_version`、`raw_location`；不含任何自由文本 |
| 提案完整记录 | `logos/changes/<slug>/verify-runs/<run_id>/` | `record.json`、`results.jsonl`、`report.md`；只在有活跃提案时写。发布级验收（`level: "release"`）不写 |
| 本机原文 | `logos/.openlogos-runtime/verify-runs/<run_id>/` | `report.md`、`results-raw.jsonl`；只在有活跃提案且 `verify.history.raw_in_proposal: false` 时写。发布级验收不写 |

- 自由文本字段：结果行中 `id`、`status`、`scenario`、`timestamp`、`duration_ms`、`environment`、`target_environment` 以外的全部字段（典型为 `error`、`detail`、`evidence`、`not_applicable_reason`、`missing_requirements`），以及报告正文。
- `verify.history.raw_in_proposal` 缺省 `true`：提案完整记录的 `results.jsonl` 为本次实际采集的完整结果、`report.md` 为报告快照；为 `false` 时提案完整记录只保留结构化字段，自由文本字段（按用例 ID 对应）与报告快照写到本机原文层。
- 没有活跃提案时只写中央索引（`proposal: null`、`raw_location: "none"`）。发布级验收无论有没有活跃提案都只写中央索引。

### 结果来源

- `result_source: "executed"`：本次调用执行了预跑 / 两阶段命令或 smoke 命令。
- `result_source: "reused"`：本次调用只读取了既有结果文件。
- `result_source: "none"`（verify-self-sufficient-cases，功能规格 §2.104.3、§2.106.5）：verify 因环境预检类原因（`verify_requirements_invalid`、`acceptance_requirement_undeclared`、`verify_env_not_ready`）判 FAIL，本次既未执行任何命令，也未读取任何结果文件。此时记录为 `outcome: "completed"`、`gate.result: "FAIL"`、`gate.reason` 为该原因；`counts` 各项为 null；`failed_ids` / `skipped_ids` / `uncovered_ids` 为空数组。报告快照沿用「三层数据与字段边界」的留存策略：无活跃提案时只写中央索引；有活跃提案且 `verify.history.raw_in_proposal` 为 `true` 时，提案完整记录写 `record.json` 与 `report.md`；为 `false` 时，提案完整记录只写 `record.json`，`report.md` 写本机原文目录。任何情况下都不写本轮 `results.jsonl` / `results-raw.jsonl`，上次留下的结果文件不被复制或引用。
- 读取兼容：0.16.24 起的读取方接受三个取值；更早版本的读取方把含 `"none"` 的记录当作损坏记录跳过并提示，不影响其他记录。

### 结果路径运行锁

- 锁集合为一次运行实际会截断或读取的全部有效结果路径，统一解析为真实路径；首个截断或读取之前按路径排序一次性获取，全有或全无；任一路径被占用即以 `RESULT_PATH_BUSY`（退出码 2）拒绝，不截断任何结果文件。只读取既有结果的运行同样参加。锁文件位于 `logos/.openlogos-runtime/result-locks/`，持有进程不存在时视为过期并回收。

### 写入失败、入库与合并

- 历史任一层写入失败只在 history 元数据中置 `write_status: "failed"` 与 `write_error`（`verification_history_write_failed`），不改变门禁、退出码与标记。
- CLI 不执行 git 操作；按运行各写一个文件，不同分支的记录互不重名，普通合并即保留两边。历史路径被忽略规则命中时，由流程提交或用户以 `git add -f` 纳入。
- 本约定之前的运行不回填。

## verify 环境要求声明、对账与预检（verify-self-sufficient-cases）

不需要人参与的用例可以对机器提要求，但要求必须声明在 `logos/logos.config.json`，并在执行任何预跑命令前由 verify 检查（功能规格 §2.106.4、§2.106.5）。

### 声明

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

- `env`：变量名数组，要求变量存在且值非空。
- `commands`：命令名数组（不含路径与参数），要求能在 `PATH` 上解析到可执行文件。
- `checks`：`{name, command}` 数组，`name` 唯一且匹配 `^[A-Za-z0-9][A-Za-z0-9._-]*$`；以 shell 执行 `command`，限时 60 秒内退出码为 0。检查命令应跨平台可执行（推荐用 `node` 脚本）。
- 生效集合：
  - 未启用模块范围时，生效集合即项目级 `verify.requirements`。
  - 启用时，先沿用既有命令组选择得到本次实际执行的命令组，只对这些命令组服务的模块 m 求 E(m)（被选择器跳过、没有任何命令的模块不检查）：项目级加上 `verify.modules.<m>.requirements`，m 的同名 check 只替换 m 自己的那一项。
  - 再合并：`env`、`commands` 取并集；名称与命令都相同的 check 合并为一项；名称相同、命令不同的 check 分别执行，诊断带归属模块（功能规格 §2.106.4）。
- 「实际执行的命令组」只用于选择模块级要求：本次没有任何预跑命令执行时，模块级要求不检查，显式声明的项目级要求仍照常预检，缺项即在读取任何结果文件前判 `verify_env_not_ready`（结构校验与对账照常）。
- 不过滤未声明的环境变量：预跑命令照旧继承调用时的全部环境。
- 执行环境：
  - `env` 与 `commands` 按预跑命令将继承的环境与 `PATH` 判定。
  - `checks` 经与预跑命令同一个沙箱执行器执行：同一 `sandbox_mode` 与复用配置，工作目录为（沙箱工作副本中的）项目根，写回白名单为空，注入 `OPENLOGOS_VERIFY_MODULES` 为归属模块。
  - 隔离失败按既有沙箱模式规则处理（`always` 判 FAIL 且不执行预跑；`auto` 按既有规则降级）。
  - 无隔离（`sandbox_mode: off` 或 `auto` 降级）时，检查命令与预跑命令一样在源工作区的项目根执行，不承诺源工作区保护；因此**检查命令必须只读**，不创建、不修改文件。verify 以 `data.requirements.isolation`（`"sandboxed"` / `"unisolated"`）与验收报告标注本次检查是否隔离。
- 平台限定用例的前置工具写成 `checks`，触发条件必须与用例完整适用条件同源（同一判定）：适用条件任一不成立时直接退出 0，用例写平台跳过。

### 写入责任

proposal「验收标准」的「自动验收环境要求」以 `env:<名>` / `command:<名>` / `check:<名>` 条目记录预期配置差异；merge 后的 `[code]` 实现任务在活跃提案内把它们写入 `verify.requirements`。`.gitignore`、`.git/info/exclude` 与 `logos.config.json` 的 `guard` 字段不在此列，仍只能经 `openlogos ignore|exempt` 修改。

### 执行顺序

在任何预跑命令之前依次执行，前一步失败不再执行后一步：

1. 结构校验：类型不符、`name` 重复或非法 → `verify_requirements_invalid`。
2. 对账（仅当有活跃提案且「自动验收环境要求」列出条目）：每个条目都必须出现在生效集合对应字段 → 否则 `acceptance_requirement_undeclared`。
3. 预检：逐项检查生效集合 → 缺任一项 `verify_env_not_ready`，诊断逐项列出 `{kind, name, detail}`；**只写变量名，不写变量值**；check 的 `detail` 只写退出码或「超时」，不写命令输出。

任一步失败时：

- 门禁 FAIL，不执行任何预跑命令，不截断、也不读取任何结果文件，上次留下的账本不成为本轮证据；
- 本次覆盖的 initial 模块验收报告改写为 FAIL（见「多模块项目的模块验收报告与模块冒烟报告」→「模块验收报告」）；
- 验收历史记 `result_source: "none"`（见「验收历史留存」→「结果来源」）。

## verify 跳过分类（verify-self-sufficient-cases）

本节补充「skip 结果的有效通过语义」：对**严格判定集合**中的 UT/ST 收紧 skip，其余口径不变（功能规格 §2.106.6）。

严格判定集合取自活跃提案 `SPEC_MERGED.test_change_set.changed_test_ids`，必须经正式读取器校验（与 `spec/test-slice-manifest.md` §13.3 的同一读取器）。按读取状态分三种：

- 尚未 merge（无活跃提案或没有 `SPEC_MERGED`）：严格集合为空，只出警告；
- 读取器判有效：取其集合，读取器认可的合法空集即为空集；
- 已有 `SPEC_MERGED` 但读取器判无效：拒绝采信、不推导为空集，报 `test_change_set_invalid`，门禁 FAIL、不得产生最终 PASS。

切片 checkpoint 模式下与可计入集合求交，pending 用例没有结果仍合法。

| 情形 | 判定 | 输出 |
|---|---|---|
| 严格集合内，`reason_code === "platform-unavailable"` 且 `detail` 非空 | 平台跳过，放行 | `platform_skipped_cases: [{id, detail}]`，报告单独列出 |
| 严格集合内，其余 skip（无 `reason_code`、取其他值、`detail` 缺失或为空） | 用例分层错误，门禁 FAIL | `tier_mismatch_cases`，`gate.reason = "case_tier_mismatch"`（优先级见功能规格 §2.106.7） |
| 严格集合外（存量）或无活跃提案，非平台 skip | 口径不变（有效通过） | 警告 `unclassified_skipped_cases`，不改门禁与退出码 |

- 三个子集都是 `skipped_cases` 的子集；统计不变量不变。
- 用例分层错误的修复方式只有两种：准备好环境并声明到 `verify.requirements`，或把用例改标 `[manual]`。
- 本节不适用于 SMOKE；smoke 的跳过规则见功能规格 §2.48，不变。

## 平台跳过原因的 reporter 写法（verify-self-sufficient-cases）

reporter 写平台跳过时，按用例**实际的**不适用条件写 `reason_code` 与 `detail`，不能把环境缺失写成平台跳过：

- 用例声明自己的适用条件（平台、执行身份、平台能力），条件不成立时 reporter 写 `{"status":"skip","reason_code":"platform-unavailable","detail":"<需要的条件>"}`。
- 适用条件全部成立、但缺少前置工具时，不得跳过：该工具应在 `verify.requirements.checks` 中声明（触发条件与用例同源），由预检报 `verify_env_not_ready`。
- TypeScript（vitest / jest）：共享 reporter 提供登记平台跳过原因的入口（例如测试文件以 `platformSkip(id, detail)` 登记、reporter 在写 skip 行时读取），避免用框架的通用 `skipIf` 丢失原因；Python（pytest）可用 `pytest.mark.skipif(..., reason=...)` 并约定 `platform-unavailable:` 前缀映射为 `reason_code`；Go 在 `t.Skip` 消息中使用同一前缀。具体写法以各语言模板为准，判据以本节与「verify 跳过分类」为准。

## Smoke 人工用例与冒烟阶段人工验收（smoke-manual-acceptance）

> 来源变更：smoke-manual-acceptance（功能规格 §2.107）。环境开关、账本记录、待验收清单与门禁的权威定义见 `spec/environments.md` §15；本节只约束测试规格与 smoke 结果文件。

### 首格读法

- smoke 规格的首格读法与 UT/ST 同源：`| SMOKE-<…> |` 为自动用例，`| SMOKE-<…> [manual] |` 或 `| SMOKE-<…> [manual/<平台>] |` 为人工用例。
- 两种行都计为「表格用例行」；一份文件只要有任一表格用例行，就不退回全文扫描。
- 人工 SMOKE 不计入自动 defined 集合与覆盖率，不出现在 `uncovered_cases`，不要求 runner，不进入本提案变更用例的必要证据判定（「smoke skip 统计口径」）。

### 结果文件

- runner 不得为人工 SMOKE 写结果行；出现即门禁 FAIL，诊断 `manual_smoke_result_id`。
- 人工结果不写进 `smoke-results.jsonl`，由 `openlogos accept` 写进本机部署账本（`kind=manual`）。

### 全人工项目

- 自动 SMOKE 用例为零、存在人工用例（任意 UT / ST / SMOKE）时，smoke 的自动阶段视为空通过：不要求 runner 与结果文件，不报 `NO_SMOKE_RESULTS` / `NO_SMOKE_CASES`。
- 这类 smoke 没有结果行，`env_evidence=missing`、`verified=false`，不能作为晋级依据；需要晋级的项目须至少有一条自动 smoke 用例。

### runner 窗口

人工用例的测试代码（如有）不得被 `smoke.command` 的默认 dispatcher 启动，沿用「人工用例不得被测试入口启动」的做法：独立文件命名或独立入口。

## 失败用例复跑与偶发（verify-flaky-rerun）

> 规则权威见功能规格 §2.108。本节约定 verify 与项目测试入口（runner / reporter）之间的配合。

### verify 做什么

预跑命令执行完、结果里有失败的 UT/ST 时，verify 在同一个沙箱内把这些失败用例再跑一次。复跑通过的用例是**偶发用例**：最终计为通过，但在 JSON 输出、验收报告与验收历史中单独列出。复跑仍失败、被跳过或没有新结果的用例，维持失败。

复跑在首跑所用的同一个执行环境内进行：verify 把首跑的沙箱副本（含一次性副本）保留到复跑结束；副本确实无法继续使用时不复跑、不新建副本，相关用例维持失败。

每次 verify 最多复跑一次。失败用例数超过 `verify.rerun_failed.max_cases`（缺省 10）时不复跑。`verify.rerun_failed.enabled: false` 可关闭。

### 复跑时注入的变量

| 变量 | 取值 |
|---|---|
| `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` | 本次要复跑的用例 ID（JSON 数组）；已在切片或模块范围下求过交集 |
| `OPENLOGOS_VERIFY_RERUN` | `1`；首跑时不设置 |
| 首跑注入的其余变量 | 保持首跑取值 |

verify 执行的是同一条已配置的命令（`pre_run_command`，或对应阶段、对应模块的命令），不需要为复跑单独配置命令。每个失败用例只交给首跑中产生其生效记录的那一个命令（阶段），只复跑一次。

### 测试入口的义务

1. **按集合收窄**：收到 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 时，只执行、只输出集合内的用例。测试 ID 到测试文件的映射由各项目自行决定（与切片 checkpoint 的既有约定相同）。没有收窄时 verify 仍能得出正确结论——集合之外的记录不采信——但复跑会白跑一遍全量。
2. **失败时保留失败记录**：命令以非零状态退出时，结果文件中必须留有失败用例的 `status:"fail"` 记录。失败后把结果文件回滚成上一份完好结果、或清空结果文件的测试入口，verify 看不到失败用例，无从复跑，门禁只能给出 `pre_run_failed`。
3. **可以照常清空结果文件**：verify 在每次复跑前会清空该命令对应的结果路径、结束后立即读取（与首跑逐段读取相同）；测试入口启动时再按「清空策略」清空一次也无妨。verify 在复跑前保存了首跑结果的快照，集合之外的用例以快照为准。
4. **不要为复跑写 skip**：集合内的用例在复跑中写 skip，verify 按「未产生通过结果」处理，该用例维持失败。
5. **timestamp 不是复跑采信的前提**：复跑输出中出现的记录即视为本次复跑的新记录，不与首跑比较 timestamp；不写 timestamp 或只精确到秒的 reporter 同样适用。

### 结果怎么合并

- 集合之外的用例：取首跑结果，复跑期间写入的任何记录都不采信。
- 集合之内的用例：只看该用例生效记录来源（命令组与阶段）本次复跑的输出，其中出现的有效记录即为新记录（同一次输出内多条时按既有去重规则选一条）；没有新记录时维持首跑的失败。
- 首跑账本中的非法行：随快照保留到最终门禁，复跑清空结果文件不会抹掉它们；复跑输出中的非法行同样计入诊断。有非法行时即使全部失败用例都判为偶发，门禁仍 FAIL（命令组改判为通过时主原因为 `result_ledger_inconsistent`），不写 `VERIFY_PASS`。
- 合并后的有效记录写回 `result_path`（计入诊断的非法行按原文保留），是本次 verify 的最终结果。

### 偶发不等于没有问题

第一次运行改变了环境、使第二次恰好通过的缺陷，同样会被判为偶发（例如第一次运行创建了被测代码所需的目录）。所以：

- 偶发用例不并入普通通过，始终单独列出；
- 验收历史按运行记录 `flaky_ids`，同一条用例反复偶发时应排查，而不是继续依赖复跑；
- 是否把用例放进项目自带的剔除清单，仍由人决定；verify 不会自动剔除。

### 与项目自带剔除清单的关系

项目可以在自己的测试入口里维护一份「暂不执行」的清单（写出带原因的 skip）。它与复跑互不影响：剔除清单里的用例不执行，自然不会失败、不会复跑；复跑只针对执行了并且失败的用例。

## 分层验收（layered-verification）

> 规则权威见功能规格 §2.109。本节约定用例文档的主链路小节、两级验收，以及 verify 与项目测试入口（runner / reporter）之间的配合。

### 两级验收

| 级别 | 命令 | 验收集合 | 报告 |
|---|---|---|---|
| 提案级 | `openlogos verify` | 分层开启（`verify.layered.enabled: true`）：本提案用例 ∪ 受影响用例 ∪ 主链路用例；未开启：与原来相同 | `logos/resources/verify/acceptance-report.md` |
| 发布级 | `openlogos verify --release` | 全部不带 `[manual]` 的 UT/ST，恒为全量 | `logos/resources/verify/release/acceptance-report.md` |

提案级通过不等于可以发布。发布级结论与提交号绑定，提交变了即作废；用 `openlogos verify --release --check` 查询。

### 主链路小节

主链路用例是「坏了就等于产品不可用」的核心路径上的用例：少、快、绝对稳定。它写在测试用例文档里，是规格的一部分，随提案的 delta 评审。

写法：在测试用例文档中加一个二级或三级标题，标题文本为「主链路用例」（英文项目用 `Main Path Cases`），其下用列表列出本文档中属于主链路的用例 ID，ID 之后可以写说明：

```markdown
- UT-S01-01 — 用户能登录
- ST-S01-02
```

规则：

1. 只能列**本文档用例表中已定义**、且首格不带 `[manual]` 的 UT/ST。不能列 SMOKE，不能列人工用例。
2. 一个文档至多一个主链路小节；同一 ID 不重复。
3. **不在用例表首格加任何主链路标记**。首格语法不变，既有 reporter 与旧版 CLI 不需要任何修改。
4. 全项目主链路用例总数不超过 `verify.layered.main_path_max`（缺省 50）。
5. 主链路用例不得依赖复跑：分层开启时，主链路用例首跑失败、复跑通过不按偶发放行，verify 判 FAIL（`main_path_flaky`）。
6. 分层开启时，小节写错（`main_path_invalid`）或超过上限（`main_path_over_limit`）在执行任何预跑命令之前判 FAIL。分层未开启时，这些问题只由 `openlogos change-lint` 以警告给出。

### 三层集合与扩大

- **本提案用例**：已合并提案的测试变更集中的 UT/ST。
- **受影响用例**：受影响场景的测试用例文档（`<module>-SXX-test-cases.md`）中全部不带 `[manual]` 的 UT/ST。受影响场景 = 提案「受影响场景」段声明的场景 ∪ 提案 delta 触及的场景 ∪ 被改动的共享路径所声明的覆盖场景（见「共享路径的覆盖声明（shared-path-declared-coverage）」）。
- **主链路用例**：全部主链路小节所列用例。

提案 delta 触及的场景按文件类别判断：

- **场景文档**：提案 `deltas/` 下有 SXX 的场景文档，SXX 即被触及。
- **测试用例文档**：提案 `deltas/test/` 下有 `<module>-SXX-test-cases.md`，并且这份文档的用例有变化（新增、修改或删除）时，SXX 才被触及。只改「主链路用例」小节、覆盖说明、追溯表等不属于任何用例的内容不算触及。
  - 逐份文档判断：取 `SPEC_MERGED` 合并基线中这份文档的合并前内容，与当前内容比较，比较方式与构建测试变更集相同，每次只比一份文档。不使用整个提案汇总的 `changed_test_ids` / `removed_test_ids`，也不按用例编号归属——从一份文档删除用例（编号可以不含场景号）、或把用例移到另一份文档时，原文档所属场景都被触及。
  - 以下情形按文件名判断（有这份文档的 delta 即被触及）：提案尚未合并；测试变更集无效；没有合并基线，或这份文档的合并前内容读不回、当前内容与合并时写入的不一致。
  - 测试变更集无效时，命令的出口不变：普通提案以 `test_change_set_invalid` 判 FAIL；多切片提案仍由切片清单暂停出口先行返回（`test-slice-manifest-invalid`，需要人处理，不输出 `gate` 与 `layers`）。
- 新列入主链路小节的用例属于主链路层，不依赖所在场景是否被触及。
- 场景未被触及，只表示它不因 delta 进入受影响场景。它的用例仍可能因声明、本提案用例、主链路用例或下面的扩大规则进入验收集合——扩大到全量时，未被触及场景的全部自动化用例照常执行。

完整规则见功能规格 §2.109.5。

只扩大，不缩小，而且只有两种情形扩大，都到全量：

| 情形 | 扩大到 |
|---|---|
| 没有活跃提案；声明要求全量（`shared_change: true`） | 全量 |

0.16.39 起（layered-decl-fail-and-flow-timeline），提案自身的缺陷不再扩大范围，而是在执行任何测试之前判 FAIL，两个档位相同：

| 情形 | 门禁原因 |
|---|---|
| 提案起点不可用：不是 git 仓库、guard 缺 `baseRef`、`baseRef` 本地不可达、差异计算失败或超时 | `layered_base_ref_unavailable` |
| 提案没有「受影响场景」段、该段非法或未填写、写了无法评估（`unknown`）、声明了不存在的场景 | `layered_declaration_unusable` |

声明要求全量时这两种失败都不判。按模块一级已删除。详见「分层验收：声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）」。

0.16.33 起，改动命中 `verify.layered.shared_paths`、或 `logos/logos.config.json` / `logos/logos-project.yaml` 中与验收相关的字段有变化，都**不**扩大：有覆盖声明的并入声明的场景，其余给出警告（见「共享路径的覆盖声明（shared-path-declared-coverage）」）。

声明中的共享标志只要能读出且为真就扩大到全量，即使声明的其余部分不可用。扩大动作本身不直接置 FAIL，也不保证 PASS：门禁按扩大后的最终集合与既有的门禁规则、原因优先级判定；原因写在 JSON `layers.expansion` 与验收报告中。

验收不访问远端：verify 自己启动的 git 调用只读本地对象库、有时限（功能规格 §2.111）。项目是部分克隆且本地缺少提案起点的提交、或缺少计算改动文件所需的内容时，不从远端取回，按「提案起点不可用」判 FAIL（`layered_base_ref_unavailable`，0.16.39 起；此前为扩大到全量）；检查起点或收集改动文件的调用超过时限时同样处理。改动文件已经取得、只是读不到（或超时未读到）`logos/logos.config.json` / `logos/logos-project.yaml` 在提案起点的内容时，不属于提案起点不可用：分层验收不扩大，把该文件按「无法判断」列入未验证警告（0.16.33 起；未开启分层时，按模块限定范围照旧回落全量）。

### 测试入口的义务

1. **变量不变**：分层收窄时 verify 注入 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`（JSON 数组），格式与切片 checkpoint 相同；不新增变量。清单是**本次执行集合**：final 验收为三层合集；切片 checkpoint 为当前 eligible（三层合集的子集，不含尚未轮到的本提案用例）。提案级 final 验收**不**注入 `OPENLOGOS_VERIFY_SLICE_SCOPE`，checkpoint 照旧注入。
2. **收到清单就按清单选文件**：只要收到 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`，就只启动覆盖清单内用例的测试文件，不以 `OPENLOGOS_VERIFY_SLICE_SCOPE` 或其他条件为前提。只在切片 checkpoint 才选文件的测试入口，在分层开启后仍会执行全量：门禁正确，但不省时。项目开启分层之前应先完成这项适配。
   **通用做法**：测试入口调用只读命令 `openlogos select-tests`，把清单中的用例编号换成测试文件，只启动这些文件，并在运行之前筛掉其中清单外的用例；命令拿不准时不收窄，入口执行原测试命令。清单是合法的空数组时表示本轮执行零条，入口不启动测试框架并把结果文件清空为零行——不要把它当作没有清单。命令、入口模板与已知限制见「按清单选文件的测试入口」（功能规格 §2.112）。已经自行实现选文件的项目可以继续使用自己的实现。
3. **verify 只采信清单内的结果**：三层合集之外的已定义用例的结果行不采信、不计入统计，也不判账本不自洽。verify 统计这些行的数量（`layers.outside_result_count`），大于 0 时给出警告 `layered_runner_not_narrowed`。这个警告只能发现「执行并上报了集合外用例」的入口；执行了集合外的文件但过滤了上报的入口，verify 无从得知。切片 checkpoint 的既有规则不变：尚未轮到的本提案用例（pending）不应执行，被提前上报时仍判 `result_outside_eligible_scope`；`owned` 范围的 checkpoint 只应执行并上报清单内的用例，额外上报任何其他已定义用例（包括基线用例）都判 `result_outside_eligible_scope`，不降为警告。
   **退出状态照常计入**：忽略集合外的结果行不等于忽略命令失败。入口因集合外用例失败而非零退出时，门禁仍为 `pre_run_failed`——这也是入口应当按清单收窄的原因之一。
4. **发布级必须实际执行**：`openlogos verify --release` 要求配置了可执行的测试命令，不接受只读取已有结果；执行时不注入 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 与 `OPENLOGOS_VERIFY_SLICE_SCOPE`，测试入口应执行全部用例。发布级对全部自动化用例严格判定跳过：只有带平台原因的跳过（`reason_code: "platform-unavailable"` 加非空 `detail`）被接受，其余 skip 判 `case_tier_mismatch`——不能用无理由的 skip 得到发布级通过。
5. 失败时保留失败记录、可以照常清空结果文件等既有义务（「失败用例复跑与偶发」）不变。

### 发布级验收的运行约定

- 前置：git 仓库、工作区干净（验收报告、结果文件、提案目录等 lifecycle 路径不算）、配置了测试命令。不满足时拒绝，不执行、不留记录。
- 提交号在执行前固定。运行期间不要切换分支、提交或修改源码；收尾时提交或工作区变了，这次运行判 FAIL（`release_commit_changed`），不算该提交的通过。
- 发布级验收不写、不删任何提案标记，不改写提案级验收报告与模块验收报告；`result_path` 会被本次全量结果覆盖。
- 环境预检没通过的运行不是发布级结论：不推翻此前的结论，也不算通过。
- 同一提交、同一平台上，以最近一次有结论的运行为准。

## 共享验收配置按字段判断（verify-scope-fields-and-slice-module）

`logos/logos.config.json` 与 `logos/logos-project.yaml` 在提案期间有变化时，verify 不再一律回落（按模块限定范围）或扩大（分层验收）到全量，而是比较提案起点与工作区中两份内容的顶层字段。规则权威见功能规格 §2.96.3.1，这里只列对使用者可见的约定。0.16.33 起，下表的「变化即全量」只对未开启分层验收时的按模块限定范围成立；分层验收开启时字段判断的方法不变，但相关变化不再扩大到全量，只列入未验证警告（见「共享路径的覆盖声明（shared-path-declared-coverage）」）：

| 文件 | 变化即全量的字段 | 变化不影响范围的字段 |
|---|---|---|
| `logos/logos-project.yaml` | `modules` | `project`、`tech_stack`、`scenario_counter`、`feature_counter`、`decision_counter`、`features`、`scenarios`、`release_workflows`、`deployment_gates`、`resource_index`、`conventions`、`baseline_index` |
| `logos/logos.config.json` | `verify`、`smoke`、`sourceRoots`、`guard` | `name`、`description`、`locale`、`aiTool`、`agents`、`driver`、`branch_sync`、`maxOpenTabs`、`modules`、`fileModules` |

- 两列都没有列出的顶层字段按「变化即全量」处理。
- 比较的是解析后的取值：键顺序、空白、注释、引号写法不算变化，数组元素顺序算变化。
- 范围机制已启用并进入比较后，任一侧内容不存在、读取失败、有语法错误或顶层不是对象，按整文件变化处理。`logos-project.yaml` 有语法错误但仍能读出模块时同样如此。
- 按模块限定范围的原因代码不变（`shared_config_changed`），`detail` 写明文件与字段。分层验收不再给出 `shared_path_changed`，同样写法的说明出现在 `layers.shared_paths.uncovered[].detail` 中。
- 某个配置文件只在「该范围机制已取得改动文件集合，且集合包含这个文件」时才被比较，并只贡献它自己的原因或明细。条件不成立时它不贡献任何原因，其余照旧：
  - 工作区缺 `logos.config.json`：verify 以 `PROJECT_NOT_INITIALIZED` 退出；
  - 工作区 `logos.config.json` 无法解析：分层验收按未开启处理（没有 `layers`）；模块范围已启用且该文件在改动集合中时照常回落并点名它；
  - 工作区 `logos-project.yaml` 缺失或读不出模块：模块范围未启用（没有 `scope`）；分层验收已开启且该文件在改动集合中时照常点名它（列入未验证警告，不扩大）；
  - 没有活跃提案、提案起点不可用、差异计算失败等：按既有规则给出各自的原因，不比较这两个文件；
  - 文件两侧都没有或两侧相同：不比较；改动集合中其他文件的原因照常给出（例如只改了 `package-lock.json` 时，分层验收照常把该锁文件列入未验证警告）。

## 按清单选文件的测试入口（select-eligible-test-files）

> 规则权威见功能规格 §2.112。本节给出「分层验收 > 测试入口的义务」第 2 条的通用做法：一条只读命令 `openlogos select-tests` 加一个测试入口脚本。模板覆盖 vitest 与 pytest；jest 与 Java（JUnit，Maven / Gradle）的模板见「按清单选文件的测试入口：jest 与 JUnit（test-runners-jest-junit）」；其他测试框架可以直接调用命令，按「入口必须遵守的规则」自行编写入口。verify 不变。reporter 不按清单过滤结果；「AI 生成 reporter 代码模板」中 TypeScript 与 Python 两份模板只改两处：经入口启动时不再自行清空结果文件，Python 模板改为从测试函数本名提取编号。

### 做法概览

1. 把下面的入口脚本放进项目（如 `scripts/run-tests.mjs` 或 `scripts/run_tests.py`），只改开头的几个常量。
2. 把 verify 的测试命令指向它，例如 `"pre_run_command": "node scripts/run-tests.mjs"`；配置了 `regression_command` / `incremental_command` 或 `verify.modules.<id>` 命令组的项目，同样指向入口。
3. vitest 项目加入「vitest 配置函数」与「vitest runner」两个文件，并按「vitest 配置的接法」改 `vitest.config.ts`；pytest 项目把「pytest 收集阶段筛选」加进 `conftest.py`；jest 与 Java 项目按「按清单选文件的测试入口：jest 与 JUnit（test-runners-jest-junit）」接入。
4. reporter 使用本规范当前的模板：经入口启动时只追加、不清空。
5. 入口收到清单时调用 `openlogos select-tests`，只让测试框架加载选中的文件，并在运行之前筛掉这些文件里清单外的用例。拿不准时执行原测试命令。清单为空数组时不启动测试框架。

### 命令

```text
openlogos select-tests --include <glob> [--include <glob> …] [--exclude <glob> …] [--format json]
```

- 清单只从 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 读取，没有显式传入清单的参数。调试时给命令设置同一变量：

  ```text
  OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS='["UT-S01-01"]' openlogos select-tests --include '*.test.ts' --format json
  ```

- 在 `logos/logos.config.json` 的 `sourceRoots.test` 所列目录中查找；只看匹配 `--include`、不匹配 `--exclude` 的文件。快照、夹具与数据文件不匹配 `--include`，不会被选中。
- 对清单内的每个编号查找两种写法：连字符（`UT-S01-01`）与下划线（`UT_S01_01`，即下文 Python 命名约定 `test_UT_S01_01_detect_project_name` 中的形态）。
- 可以在项目的子目录中执行；输出的路径相对于执行命令时的当前目录。
- JSON 字段见 `spec/cli-json-output.md`「`openlogos select-tests --format json`」。

三种清单与入口应做的事：

| 清单 | 命令的结果 | 入口 |
|---|---|---|
| 没有清单（变量未设置、空串、非法 JSON、不是数组、含非字符串或空字符串元素） | `narrowed: false` | 不调用命令，执行原测试命令 |
| 空清单 `[]`（本轮执行零条） | `narrowed: true`，`files: []` | 不调用命令，不启动测试框架；把结果文件清空为零行；以 0 退出。命令不可用时同样如此 |
| 非空清单 | 找得全：`narrowed: true` 与文件列表；否则 `narrowed: false` 与原因 | 已收窄：只加载 `files`，并启用文件内筛选；不收窄或命令不可用：执行原测试命令 |

不收窄的原因：`no_eligible_list`、`project_not_found`、`include_missing`、`test_roots_unavailable`、`file_unreadable`、`ids_not_found`。这些情形下命令的退出码都是 0。清单最先判定：空清单一律是已收窄、文件为空，不落入后面的各项。

### 入口必须遵守的规则

- **空清单最先处理。** 入口自己解析 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`：是合法的空数组时，不调用选文件命令，直接把结果文件清空为零行并以 0 退出。执行零条不依赖命令是否可用——命令缺失或是旧版 CLI 时也不会启动任何用例。
- **只读取 JSON。** 文本输出每行一个路径，只供人查看。**不要**用未加引号的 `$(openlogos select-tests …)` 把它接到测试命令上：那样会拆开含空格的路径。
- **按完整路径限定文件，不经 shell 拼接。** 选中的路径以 JSON 数组或参数数组交给测试框架，含空格的路径保持为一项。
  - vitest：位置参数是**子串过滤**（只给 `tests/a.test.ts` 也会加载 `other/tests/a.test.ts`），不能用来限定文件。入口把路径数组放进环境变量 `OPENLOGOS_SELECTED_TEST_FILES`，项目的 vitest 配置经「vitest 配置函数」约束 vitest 的全部三条收集途径——普通测试（`include`）、源码内测试（`includeSource`）与类型测试（`typecheck.include`）：每一条都换成「原来会收集到的文件与选中文件的交集」，路径按 vitest 实际收集目录（`dir`，缺省为根目录）换算后以精确路径写回。「原来会收集到的文件」用 vitest 自己的文件发现方式求出，模式列表中的排除项（以 `!` 开头）与 `exclude` 的效果都与 vitest 一致。
  - pytest：路径作为位置参数。
- **结果文件由入口在每次框架运行之前清空一次。** 入口清空后给测试进程设置 `OPENLOGOS_TEST_RESULTS_RESET=1`，reporter 见到它就只追加、不再清空。测试框架按文件隔离执行时，每个文件各有一份 reporter 模块；由 reporter 各自在首次上报时清空，后一个文件会抹掉前一个文件的结果。
- **文件内筛选在运行之前完成，只在收窄时启用。** 清单外的用例不启动。
- **按叶用例自己的名称筛选。** 判断一条用例是否在清单内，只看它自己的名称，不看所在分组的名称，也不看文件路径：
  - vitest：用例名过滤参数 `-t` 作用在「各层分组名 + 用例名」拼成的完整名称上，分组名带编号时会连带选中组内的其他用例，所以不用它。模板的「vitest runner」在收集完成后、任何用例与钩子运行之前，取每条叶用例自己名称中的第一个编号（OpenLogos 的 UT/ST 编号语法，含 `ST-S27-EX-1` 这样的多段编号），不在清单内的、名称里没有编号的，一律标记为不运行。
  - pytest：收集阶段从测试函数本名提取编号，不看文件路径、类名与参数化后缀。
- **reporter 不按清单丢弃结果。** 已执行的用例上报什么就写什么：上报了测试规格里不存在的编号或人工用例的编号时，verify 照旧判 `unknown_test_result_id` / `manual_test_result_id`。在 reporter 里按清单过滤会掩盖这类错误。
- **命令不可用时执行原测试命令。** 清单非空，而命令不存在、非零退出或输出无法整体解析为 JSON 时如此。
- **人工用例的排除方式不变。** 原测试命令中用来排除 `[manual]` 用例的配置保持原样；人工用例按文件名区分的项目，把对应的 glob 写进 `EXCLUDE`。
- **过长时执行原测试命令。** 选中的路径与过滤表达式合计超过保守上限（Windows 为 30000 个字符，其余平台为 200000 个字符）时不收窄。

入口与测试框架之间的两个环境变量只在入口启动的测试进程中存在，verify 不读取也不设置它们：

| 变量 | 设置方 | 读取方 | 含义 |
|---|---|---|---|
| `OPENLOGOS_TEST_RESULTS_RESET` | 入口，每次启动测试框架时设为 `1` | reporter | 结果文件已由入口清空，reporter 只追加 |
| `OPENLOGOS_SELECTED_TEST_FILES` | Node 入口，仅收窄时 | vitest 配置函数与 vitest runner | 选中的文件，JSON 字符串数组，路径相对于入口的当前目录。它存在即表示本次已收窄 |

### Node 入口（vitest）

````javascript
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

// 项目配置：只改下面四个常量
const BASE_COMMAND = [process.execPath, 'node_modules/vitest/vitest.mjs', 'run']; // 原测试命令
const INCLUDE = ['*.test.ts'];
const EXCLUDE = [];
const RESULT_PATH = 'logos/resources/verify/test-results.jsonl';

const ELIGIBLE_ENV = 'OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS';
const SELECTED_ENV = 'OPENLOGOS_SELECTED_TEST_FILES';
const RESET_ENV = 'OPENLOGOS_TEST_RESULTS_RESET';
const WINDOWS = process.platform === 'win32';
const LENGTH_LIMIT = WINDOWS ? 30000 : 200000;

function resetResults() {
  mkdirSync(dirname(RESULT_PATH), { recursive: true });
  writeFileSync(RESULT_PATH, '');
}

function run(command, selectedFiles) {
  resetResults();
  const env = { ...process.env, [RESET_ENV]: '1' };
  delete env[SELECTED_ENV];
  if (selectedFiles) env[SELECTED_ENV] = JSON.stringify(selectedFiles);
  const result = spawnSync(command[0], command.slice(1), { stdio: 'inherit', env });
  if (result.error) {
    // 收窄的启动因参数或环境过大被系统拒绝（如 Linux 单个环境字符串的上限）：去掉选中文件变量，执行一次原测试命令
    if (selectedFiles && result.error.code === 'E2BIG') return run(BASE_COMMAND);
    console.error(String(result.error));
    return 1;
  }
  return result.status ?? 1;
}

// 返回值：undefined 为没有清单；数组为合法清单（可以为空）
function eligibleIds() {
  const raw = process.env[ELIGIBLE_ENV];
  if (raw === undefined) return undefined;
  try {
    const value = JSON.parse(raw);
    if (Array.isArray(value) && value.every(id => typeof id === 'string' && id !== '')) return [...new Set(value)];
  } catch {
    return undefined;
  }
  return undefined;
}

function select() {
  const args = ['select-tests', '--format', 'json'];
  for (const glob of INCLUDE) args.push('--include', glob);
  for (const glob of EXCLUDE) args.push('--exclude', glob);
  // Windows 上全局命令是 .cmd，需要经 shell 启动；这里的参数只有上面的常量，不含测试文件路径
  const result = spawnSync(WINDOWS ? 'openlogos.cmd' : 'openlogos', args, { encoding: 'utf8', shell: WINDOWS });
  if (result.error || result.status !== 0) return null;
  try {
    const data = JSON.parse(result.stdout).data;
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

function main() {
  const ids = eligibleIds();
  if (ids === undefined) return run(BASE_COMMAND);
  if (ids.length === 0) {
    resetResults();
    return 0;
  }
  const data = select();
  const files = data && data.narrowed === true && Array.isArray(data.files) ? data.files : [];
  if (files.length === 0 || !files.every(file => typeof file === 'string')) return run(BASE_COMMAND);
  // 选中的文件经环境变量交给 vitest 配置函数与 runner；清单本身已在环境中
  if (JSON.stringify(files).length > LENGTH_LIMIT) return run(BASE_COMMAND);
  return run(BASE_COMMAND, files);
}

process.exit(main());
````

- `BASE_COMMAND` 写成可以直接执行的程序加参数（如上例的 `node` 加框架入口文件）。不要写 `npx …`：Windows 上它是 `.cmd`，不经 shell 无法启动。
- `INCLUDE` / `EXCLUDE` 中的 glob 不要含空格。
- 入口的当前目录必须是 vitest 的根目录：命令输出的路径相对于当前目录。
- 入口不给 vitest 加任何参数：选中的文件与清单都经环境变量到达下面的配置函数与 runner。
- 长度上限按字符数估计，不等于各系统的真实限制（Linux 上单个环境字符串最多 128 KiB）。收窄的启动被系统以 `E2BIG` 拒绝时，入口去掉选中文件变量、执行一次原测试命令；其余启动错误以 1 退出，测试框架启动后的退出码原样返回（fix-hook-skill-vitest-e2big，与 jest、Maven / Gradle 入口相同）。

### vitest 配置函数（`scripts/openlogos-vitest-files.ts`）

这个文件由 `vitest.config.ts` 导入，不能导入 vitest 的运行时模块，所以与 runner 分成两个文件。

````typescript
import { createRequire } from 'node:module';
import { isAbsolute, relative, resolve } from 'node:path';

const SELECTED_ENV = 'OPENLOGOS_SELECTED_TEST_FILES';
// vitest 的类型测试缺省收集范围
const DEFAULT_TYPECHECK_INCLUDE = ['**/*.{test,spec}-d.?(c|m)[jt]s?(x)'];
// 没有给出 exclude 时，查找原范围只跳过依赖与版本库目录；项目真正的 exclude 仍由 vitest 照常应用
const DEFAULT_IGNORE = ['**/node_modules/**', '**/.git/**'];

function selectedFiles(): string[] | null {
  const raw = process.env[SELECTED_ENV];
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value) || value.length === 0) return null;
    return value.every(item => typeof item === 'string' && item !== '') ? (value as string[]) : null;
  } catch {
    return null;
  }
}

interface GlobOptions {
  cwd: string;
  ignore: string[];
  dot: boolean;
  expandDirectories: boolean;
}
type GlobSync = (patterns: string[], options: GlobOptions) => string[];

// vitest 发现测试文件所用的同一个实现（tinyglobby，vitest 的直接依赖）；取不到时返回 null
function vitestGlob(): GlobSync | null {
  try {
    const require = createRequire(import.meta.url);
    const fromVitest = createRequire(require.resolve('vitest/config'));
    const { globSync } = fromVitest('tinyglobby') as { globSync?: GlobSync };
    return typeof globSync === 'function' ? globSync : null;
  } catch {
    return null;
  }
}

interface CollectOptions {
  include: string[];
  exclude?: string[];
  includeSource?: string[];
  dir?: string;
  root?: string;
  typecheck?: { include?: string[]; exclude?: string[]; [key: string]: unknown };
}

// 入口选中了文件时，三条收集途径（include、includeSource、typecheck.include）各自换成
// 「原来会收集到的文件与选中文件的交集」，以精确路径写回。
// 原来会收集到的文件用 vitest 自己的方式求出：同一个实现、同一个收集目录、同样的选项，
// 所以模式列表中的排除项（以 ! 开头）与 exclude 的效果都与 vitest 一致。
export function openlogosTestFiles(original: CollectOptions) {
  const unchanged = {
    include: original.include,
    includeSource: original.includeSource ?? [],
    ...(original.exclude === undefined ? {} : { exclude: original.exclude }),
    ...(original.dir === undefined ? {} : { dir: original.dir }),
    ...(original.typecheck === undefined ? {} : { typecheck: original.typecheck }),
  };
  const files = selectedFiles();
  if (!files) return unchanged;
  const globSync = vitestGlob();
  if (!globSync) return unchanged;
  const base = resolve(original.root ?? process.cwd(), original.dir ?? '.');
  const selected = new Set(
    files
      .map(file => relative(base, resolve(file)).split('\\').join('/'))
      .filter(file => file !== '' && !file.startsWith('../') && !isAbsolute(file)),
  );
  const narrowed = (patterns: string[], ignore: string[]): string[] => {
    if (patterns.length === 0) return [];
    const pool = globSync(patterns, { cwd: base, ignore, dot: true, expandDirectories: false });
    return pool
      .map(file => file.split('\\').join('/'))
      .filter(file => selected.has(file))
      .sort()
      .map(file => file.replace(/[\\*?[\]{}()!+@|]/g, '\\$&'));
  };
  try {
    const ignore = original.exclude ?? DEFAULT_IGNORE;
    return {
      ...unchanged,
      include: narrowed(original.include, ignore),
      includeSource: narrowed(original.includeSource ?? [], ignore),
      typecheck: {
        ...original.typecheck,
        include: narrowed(
          original.typecheck?.include ?? DEFAULT_TYPECHECK_INCLUDE,
          original.typecheck?.exclude ?? DEFAULT_IGNORE,
        ),
      },
    };
  } catch {
    return unchanged;
  }
}
````

### vitest runner（`scripts/openlogos-vitest-runner.ts`）

````typescript
import { VitestTestRunner } from 'vitest/runners';

const ELIGIBLE_ENV = 'OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS';
const SELECTED_ENV = 'OPENLOGOS_SELECTED_TEST_FILES';
// 与 OpenLogos 的 UT/ST 编号语法一致
const TEST_ID = /\b(?:UT|ST)-[A-Za-z0-9]+(?:-[A-Za-z0-9.]+)*\b/;

function stringList(name: string, allowEmpty: boolean): string[] | null {
  const raw = process.env[name];
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value) || !value.every(item => typeof item === 'string' && item !== '')) return null;
    return value.length > 0 || allowEmpty ? (value as string[]) : null;
  } catch {
    return null;
  }
}

interface Task {
  type: string;
  name: string;
  mode: string;
  tasks?: Task[];
}

// 按叶用例自己的名称筛选：名称中的第一个编号不在清单内（或没有编号）的用例不启动
function keepEligible(task: Task, eligible: Set<string>): boolean {
  if (task.tasks) {
    let any = false;
    for (const child of task.tasks) any = keepEligible(child, eligible) || any;
    if (!any && task.mode === 'run') task.mode = 'skip';
    return any;
  }
  if (task.mode !== 'run') return false;
  const id = TEST_ID.exec(task.name)?.[0];
  if (id !== undefined && eligible.has(id)) return true;
  task.mode = 'skip';
  return false;
}

export default class OpenLogosRunner extends VitestTestRunner {
  onCollected(files: Task[]) {
    const ids = stringList(SELECTED_ENV, false) ? stringList(ELIGIBLE_ENV, true) : null;
    if (ids) for (const file of files) keepEligible(file, new Set(ids));
  }
}
````

### vitest 配置的接法

把项目原来的 `include`、`exclude`、`includeSource`、`dir`、`typecheck`（以及配置了的 `root`）交给配置函数，把返回值展开到 `test` 中，并登记 runner。没有配置的项不用写：

````typescript
import { defineConfig } from 'vitest/config';
import { openlogosTestFiles } from './scripts/openlogos-vitest-files';

export default defineConfig({
  test: {
    ...openlogosTestFiles({ include: ['**/*.test.ts'] }),
    runner: './scripts/openlogos-vitest-runner.ts',
  },
});
````

- 没有收窄时（环境中没有 `OPENLOGOS_SELECTED_TEST_FILES`）：配置函数原样返回项目的 `include`、`exclude`、`includeSource`、`dir` 与 `typecheck`，runner 不改动任何用例，行为与接入之前相同。
- 收窄时：
  - 三条收集途径各自取交集：每条途径收窄后的文件集合，都是它原来会收集到的文件集合的子集。选中的文件原来属于哪一条，就只留在哪一条里；原来哪一条都不收集的文件，收窄后也不出现在任何一条里。
  - 「原来会收集到的文件」由配置函数用 vitest 发现测试文件的同一个实现（tinyglobby，vitest 的直接依赖）、同一个收集目录、同样的选项实际枚举得到，不另写一套 glob 判断。因此：
    - 模式列表里以 `!` 开头的排除项照常起作用。`typecheck.include` 为 `['test/**/*.test-d.ts', '!**/legacy/**']` 时，被选中的普通测试 `test/asset-manifest.test.ts` 不属于类型测试，不会被写进类型测试的范围，也就不会启动类型检查。
    - 项目用 `include: ['test/**/*.test.ts', '!test/asset-manifest.test.ts']` 明确排除的文件，即使被选中也不会被写回。
    - 交给配置函数的 `exclude` 与 `typecheck.exclude` 在枚举时生效，并原样返回。没有交给它时，枚举只跳过 `node_modules` 与 `.git`，项目真正的 `exclude` 仍由 vitest 照常应用，结果相同。
  - 路径按收集目录换算，glob 特殊字符按字面量处理。项目配置了 `dir: 'tests'` 时，选中的 `tests/a.test.ts` 换算为 `a.test.ts`，不会落到 `tests/tests/a.test.ts` 上。
  - `includeSource`：没有被选中的源码内测试文件不再加载；被选中的照常加载并运行。
  - `typecheck.include`：项目开启了类型测试（配置中 `typecheck.enabled`，或命令行 `--typecheck`）时，没有被选中的类型测试文件不再被调度。项目没有配置 `typecheck.include` 时按 vitest 的缺省范围（`**/*.{test,spec}-d.?(c|m)[jt]s?(x)`）枚举。`typecheck` 的其他字段原样保留。
  - 选中的文件不在收集目录之内、或原来不属于任何一条收集途径时不会被收集；全部如此时 vitest 以「没有测试文件」非零退出，按既有规则计入退出状态，不会被当成通过。
  - 取不到 vitest 的文件发现实现、或枚举出错时，配置函数原样返回项目的收集配置：全部文件照常收集，只多跑。
- 用例名以自己的编号开头（如 `it('UT-S01-01: …')`）。runner 取叶用例名称中的第一个编号；分组名可以带编号，不影响判断。
- 整组用例都不运行时，该分组的 `beforeAll` / `afterAll` 也不运行。
- 类型测试不经过 runner：被选中的类型测试文件中的全部用例都会被检查，不按叶用例名称筛选。类型测试不执行测试体，不会上报结果。
- 两个模板文件可以纳入项目的类型检查：以 `strict` 对原文做类型检查没有诊断。runner 只定义自己的 `onCollected`，不调用父类的同名方法（`VitestTestRunner` 没有这个成员）。
- 项目的 `include`、`exclude`、`includeSource`、`dir`、`typecheck` 必须经配置函数给出；绕过它直接写在 `test` 里的收集配置不受约束。使用 workspace / `projects` 的多项目配置、或已有自定义 `runner` 的项目，不要接入这套模板，保留原测试命令或自己的实现。

### Python 入口（pytest）

````python
import json
import os
import subprocess
import sys

BASE_COMMAND = [sys.executable, "-m", "pytest"]
INCLUDE = ["test_*.py", "*_test.py"]
EXCLUDE = []
RESULT_PATH = "logos/resources/verify/test-results.jsonl"

ELIGIBLE_ENV = "OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS"
RESET_ENV = "OPENLOGOS_TEST_RESULTS_RESET"
WINDOWS = os.name == "nt"
LENGTH_LIMIT = 30000 if WINDOWS else 200000


def reset_results():
    os.makedirs(os.path.dirname(RESULT_PATH), exist_ok=True)
    open(RESULT_PATH, "w").close()


def run(command):
    reset_results()
    env = dict(os.environ)
    env[RESET_ENV] = "1"
    return subprocess.call(command, env=env)


def eligible_ids():
    """None 为没有清单；列表为合法清单（可以为空）。"""
    raw = os.environ.get(ELIGIBLE_ENV)
    if raw is None:
        return None
    try:
        value = json.loads(raw)
    except ValueError:
        return None
    if not isinstance(value, list) or not all(isinstance(v, str) and v for v in value):
        return None
    return value


def select():
    args = ["openlogos", "select-tests", "--format", "json"]
    for glob in INCLUDE:
        args += ["--include", glob]
    for glob in EXCLUDE:
        args += ["--exclude", glob]
    try:
        proc = subprocess.run(args, capture_output=True, text=True, shell=WINDOWS)
    except OSError:
        return None
    if proc.returncode != 0:
        return None
    try:
        data = json.loads(proc.stdout)["data"]
    except (ValueError, KeyError, TypeError):
        return None
    return data if isinstance(data, dict) else None


def main():
    ids = eligible_ids()
    if ids is None:
        return run(BASE_COMMAND)
    if not ids:
        reset_results()
        return 0
    data = select()
    files = data.get("files") if data and data.get("narrowed") is True else None
    if not isinstance(files, list) or not files or not all(isinstance(f, str) for f in files):
        return run(BASE_COMMAND)
    command = BASE_COMMAND + ["--openlogos-eligible-only"] + files
    if sum(len(arg) + 1 for arg in command) > LENGTH_LIMIT:
        return run(BASE_COMMAND)
    return run(command)


sys.exit(main())
````

### pytest 收集阶段筛选（conftest.py）

把下面的代码加到放置 Python reporter 模板的同一个 `conftest.py` 中。它使用 reporter 模板的 `_item_test_id`，与 reporter 写出的编号同源：两者都只从测试函数本名提取编号。

````python
def pytest_addoption(parser):
    parser.addoption("--openlogos-eligible-only", action="store_true", default=False)


def _eligible_ids():
    try:
        value = json.loads(os.environ.get("OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS"))
    except (TypeError, ValueError):
        return None
    if not isinstance(value, list) or not all(isinstance(v, str) and v for v in value):
        return None
    return set(value)


def pytest_collection_modifyitems(config, items):
    if not config.getoption("--openlogos-eligible-only"):
        return
    eligible = _eligible_ids()
    if eligible is None:
        return
    kept, dropped = [], []
    for item in items:
        (kept if _item_test_id(item) in eligible else dropped).append(item)
    if dropped:
        config.hook.pytest_deselected(items=dropped)
        items[:] = kept
````

- 不带 `--openlogos-eligible-only` 时不筛选：直接执行 `pytest` 的行为与加入这段代码之前相同。
- 测试函数名沿用既有约定 `test_UT_S01_01_…`。收窄时，函数名里提取不出编号的用例不会被启动。
- 文件名、目录名或类名里带编号（如 `tests/test_UT_S01_01.py`）不影响判断：`test_UT_S01_01.py::test_UT_S01_02_other` 的编号是 `UT-S01-02`。

### 已知限制

1. 用例编号在运行时拼出、源码里没有任一种写法的完整字面量时，命令以 `ids_not_found` 不收窄。
2. 某个编号的字面量只出现在不注册它的候选文件中（注释、共享清单）时，该用例不会被执行，verify 按未覆盖判 FAIL，不会误判通过。处理办法是在注册它的文件里写出完整编号。
3. 用例名（pytest 为函数名）里不带编号、在测试体内自行上报的用例，收窄时不会被启动；其编号在清单内时 verify 按未覆盖判 FAIL。选中的文件中没有任何用例留下时，测试框架可能以非零退出（如 pytest 的「没有收集到用例」），按既有规则计入退出状态。
4. 选中文件的模块级代码（导入、全局准备）仍会执行。
5. 经符号链接才能到达的测试文件不在查找范围内。
6. 本节的模板只覆盖 vitest 与 pytest；jest 与 Java（JUnit）的模板与已知限制见「按清单选文件的测试入口：jest 与 JUnit（test-runners-jest-junit）」。本节两份入口中的 Windows 分支同样没有在仓库内执行验证。
7. vitest 项目没有按「vitest 配置的接法」修改配置时，选中的文件与叶用例筛选都不生效：入口照常启动 vitest，全部测试文件被加载并执行。结论仍由 verify 按既有规则判定（`owned` 范围的 checkpoint 中清单外的结果会被判 `result_outside_eligible_scope`），不会误判通过。vitest 的 workspace / `projects` 多项目配置、已有自定义 `runner` 的项目不在模板范围内。
8. 不经入口直接运行测试框架、且按文件隔离执行多个测试文件时，reporter 仍会各自清空结果文件；这类项目应在 `globalSetup` 中清空。
9. 命令不理解测试框架的注册语法。需要处理运行时拼出的用例名的项目，可以保留自己的选文件实现。
10. 类型测试由 TypeScript 对整个工程做检查。选中的文件里有类型测试时，未选中文件中的类型错误仍会作为工程的源码错误使 vitest 非零退出；没有选中任何类型测试时不运行类型检查。只会多报失败，不会漏报。

## 分层验收的开启与自检（layered-status-enable）

> 来源变更：layered-status-enable（功能规格 §2.113）。本节补充「分层验收（layered-verification）」的开启、关闭与自检方式，以及「验收历史留存（verification-history）」中央索引的一个可选字段。分层验收的集合计算、门禁原因与测试入口的义务不变；命令的 JSON 输出见 `spec/cli-json-output.md`「`openlogos layered` 命令组」。

### 开启与关闭

分层验收的开关是 `logos/logos.config.json` 的 `verify.layered.enabled`，缺省为关闭。0.16.32 起用命令修改：

| 命令 | 作用 |
|---|---|
| `openlogos layered enable` | 把开关写为 `true`，档位为完整档（已有的 `tier` 键写为 `"full"`，没有该键则不创建；移除 `proposal_only`） |
| `openlogos layered enable --lite` | 把开关写为 `true`，档位写为简易档（`tier: "lite"`，移除 `proposal_only`）；0.16.37 起 |
| `openlogos layered enable --lite --proposal-only` | 同上，并写入 `proposal_only: true`（只跑本提案用例）；0.16.37 起 |
| `openlogos layered disable` | 把开关写为 `false`，保留 `tier` 与 `proposal_only` |

- `enable` 至多写 `enabled`、`tier`、`proposal_only` 三个字段，`disable` 只写 `enabled`；配置文件其他键的取值与顺序不变；配置已经是目标时不写文件。`--proposal-only` 不带 `--lite` 是用法错误。档位的含义见「分层验收简易档（layered-lite-tier）」。
- 两条命令都要求本项目已用当前 CLI 执行过 `openlogos sync`：审批由项目内的 guard 执行，全局 CLI 升级后项目内仍是旧 guard 时，命令拒绝写入并提示先 sync（`LAYERED_SYNC_REQUIRED`）。刚 `init`、还没有 sync 的项目同样如此。
- `disable` 之后，提案级验收恢复为项目原有的验收范围：配置了按模块限定范围的项目仍按模块执行，没有配置的项目执行全部用例。关闭不等于回到全量。
- `enable` 先做检查，有以下任一问题时拒绝、不写文件：配置文件无法解析为对象；`verify` 或 `verify.layered` 已存在但不是对象；主链路小节有结构问题；主链路用例超过 `main_path_max`。后两项开启后会让 verify 在执行任何测试之前判 FAIL（`main_path_invalid`、`main_path_over_limit`）；它们按**本次请求的目标档位**判断——目标为 `--lite --proposal-only` 时主链路不参与验收，这两项只作为提示给出、不拒绝，改回带主链路的档位时仍会拒绝。这些检查先于对开关当前取值的判断：开关已是 `true` 而主链路小节后来被改坏时，`enable` 同样拒绝，不报告已开启。
- 配置文件受 guard 保护。AI 代理执行这两条命令时，Claude Code 与 Cursor 由宿主对这一次调用弹出原生审批；其他宿主上 AI 不执行，由用户在终端执行（`spec/pretooluse-guard.md`「分层验收开关命令受限」）。不需要为开关立案。
- `verify.layered.shared_paths` 与 `verify.layered.main_path_max` 没有写入命令，仍经提案修改。
- 有活跃提案时**开启**：开关写入造成的配置差异本身不再使该提案的验收扩大到全量，命令不再给出这条提示（0.16.33 起）。开关的变化按普通的验收配置改动处理（见「共享路径的覆盖声明（shared-path-declared-coverage）」）：配置文件没有被 `shared_paths` 列出时列为没有覆盖，未扩大到全量时给出未验证警告；被带覆盖声明的条目列出时并入声明的场景，不给出该警告。提案声明要求全量等其他原因照常生效。有活跃提案时**关闭**：项目配置了按模块限定范围、且关闭后的验收配置与提案起点不同，该提案此后的验收按未分层的规则回落到全量（在提案内提交这次改动也不改变提案起点），命令给出这条提示；改回提案起点的内容后不再回落，也不再提示；没有配置按模块限定范围的项目关闭后本来就执行全部用例，不给这条提示。

### 自检

`openlogos layered status` 只读、不受 guard 限制，报告：

1. CLI 版本，以及本项目是否具备开关保护：同步戳为当前版本，且各宿主的 guard 文件与注册入口实际在位。这与开关命令写入前做的是同一个检查，不具备时开关命令会要求先 sync，`status` 给出同样的原因；
2. 生效的配置：是否开启、`main_path_max`、`shared_paths` 清单及其来源（缺省清单或项目配置）、取值非法已按缺省值处理的字段；
3. 主链路小节：全项目条数、上限、含小节的文档、结构问题；
4. 上一次验收的测试入口是否收窄；
5. 就绪问题清单：阻塞项（`enable` 会拒绝的问题）与提示。

`status` 与 `enable` 用同一个检查：`status` 列出的阻塞项就是 `enable` 拒绝时列出的项。

### 「入口是否收窄」怎么判定

测试入口有没有按清单收窄，verify 只能从结果文件观察：收到了集合之外的已定义用例的结果，就是没有收窄（「分层验收（layered-verification） > 测试入口的义务」，警告 `layered_runner_not_narrowed`）。`status` 把最近一次的观察读出来：

- **判读哪一次**：验收历史中最近一次提案级 verify。普通提案的验收与切片提案的最终验收都算；切片 checkpoint、发布级验收与 smoke 不算。只判读这一次，不向更早的记录回退。
- **什么时候能判读**：该次验收开启了分层并已完成、确实启动了测试命令（`result_source` 为 `executed`）、没有扩大到全量。
- **结论**：

  | 该次集合外结果行数 | 该次集合内收到结果的用例数 | 结论 |
  |---|---|---|
  | 大于 0 | 任意 | 未收窄 |
  | 0 | 大于 0 | 已收窄 |
  | 0 | 0 | 无法判断 |

- 不能判读时结论是无法判断，并给出原因：没有提案级验收记录、该次已中止、该次没有分层摘要、该次没有启动测试命令、该次只读取了已有结果、该次扩大到全量。
- 「已收窄」的准确含义是「该次验收没有收到集合外的结果」。执行了集合外的测试文件、但没有上报其结果的入口不会被发现。

### 验收历史的 `layers` 摘要

「验收历史留存（verification-history） > 三层数据与字段边界」的中央索引记录（`openlogos/verification-run@1`）新增一个可选字段：

| 字段 | 类型 | 说明 |
|---|---|---|
| `layers` | object，可选 | 分层验收的摘要，只供 `openlogos layered status` 判读入口是否收窄 |
| `layers.expansion_level` | `"none"` \| `"module"` \| `"full"` | 该次的扩大级别 |
| `layers.execution_count` | 非负整数 | 该次执行集合的条数 |
| `layers.inside_result_count` | 非负整数 | 执行集合内收到结果的用例数，按用例编号去重 |
| `layers.outside_result_count` | 非负整数 | 集合外结果行数，与 verify 输出的 `layers.outside_result_count` 相同 |

- **谁写**：0.16.32 起，分层开启、提案级、已完成（`outcome: "completed"`）的 verify 记录。普通提案、切片 checkpoint、最终验收都写。
- **谁不写**：未开启分层的 verify、发布级 verify、中止的运行（`outcome: "aborted"`）、smoke。
- 执行前判 FAIL 的记录（`result_source: "none"`）照常写入，两个结果计数为 0；它不能说明入口的行为，由读取方按 `result_source` 排除。
- **读取**：字段存在时四个子字段都必须存在且取值合法，否则该记录按损坏处理（`verification_history_corrupt`）。没有该字段的记录照常读取。
- `schema` 标识不变，旧记录不改写；0.16.32 之前的 CLI 读取时忽略该字段。
- 摘要不含用例编号清单，不改变历史记录的入库规则。verify 的 JSON 输出与验收报告不变。

### 接入顺序建议

1. 全局 CLI 升级后，先在本项目执行一次 `openlogos sync`，并重开 Agent 会话。这一步把项目内的 guard 更新为认识开关命令的版本。
2. `openlogos layered status`：确认项目具备开关保护、没有阻塞项。
3. 让测试入口按清单选文件（「按清单选文件的测试入口（select-eligible-test-files）」）。不做这一步，开启后验收照常进行，只是不省时。**简易档同样如此**：`enable --lite` 只写配置，不改项目的测试命令；测试命令直接是 `vitest run`、`pytest` 的存量项目，开启后每次验收仍会启动全部测试文件。
4. 执行 `openlogos layered enable`（完整档）或 `openlogos layered enable --lite`（简易档），并提交配置改动。有没有活跃提案都可以。
5. 做一次提案级验收，再执行 `openlogos layered status` 看入口是否收窄。要确认真的省了时间，看每个测试文件是否被启动（如各测试文件自己留下的执行记录），不要只看门禁 PASS 或报告里的用例数。在已有的活跃提案里开启时，开关的变化本身不会让该提案的验收扩大到全量（0.16.33 起）；该提案因其他原因全量时（如声明 `shared_change: true`），`status` 仍报告无法判断。
6. 不再需要分层收窄时 `openlogos layered disable`，验收恢复为项目原有的范围。

## 共享路径的覆盖声明（shared-path-declared-coverage）

> 来源变更：shared-path-declared-coverage（功能规格 §2.114）。0.16.33 起生效。本节修订「分层验收（layered-verification）」遇到共享文件与验收配置改动时的处理；JSON 字段见 `spec/cli-json-output.md`「verify 共享路径的覆盖声明（shared-path-declared-coverage）」。未开启分层验收的项目不受影响。

### 一句话

提案改了共享文件或验收配置，提案级验收**不再扩大到全量**。项目为共享路径声明了覆盖场景的，多跑这些场景；没有声明的，照常只跑本提案用例、受影响场景与主链路，并在输出与报告中写明这些改动没有被针对性验证。全量由发布级验收承担。

### 怎么写覆盖声明

`logos/logos.config.json` 的 `verify.layered.shared_paths`，每一项是一个 glob 字符串，或一个带覆盖声明的对象：

```jsonc
"verify": {
  "layered": {
    "enabled": true,
    "shared_paths": [
      "**/package-lock.json",
      { "path": "**/package.json",   "covered_by": ["S01", "S13"] },
      { "path": "infra/router.toml", "covered_by": ["S13"] }
    ]
  }
}
```

- `covered_by` 写场景编号。含义：这个路径下的文件被改动时，执行这些场景的全部自动化用例。
- 配置了 `shared_paths` 即替换缺省清单（既有规则）；要给缺省清单里的路径加声明，需要把要保留的缺省条目一并写出。
- 逐项校验：一个条目写错不影响其他条目。`covered_by` 写错的条目仍作为没有声明的共享路径保留；`path` 写错的条目被丢弃；`layered_config_invalid` 警告指出条目位置（如 `verify.layered.shared_paths[2].covered_by`）。
- 修改 `shared_paths` 仍经提案；`openlogos layered status` 显示生效清单与各条目的覆盖场景。

### 命中后验收集合怎么算

对提案的每个改动文件逐个判断：

| 改动文件 | 验收集合 | 输出 |
|---|---|---|
| 命中共享路径，匹配到的条目声明了接得住的场景 | 并入这些场景的全部自动化用例 | `layers.shared_paths.covered`；受影响场景的来源含 `shared_path` |
| 命中共享路径，没有任何接得住的声明 | 不并入额外用例 | `layers.shared_paths.uncovered`；警告 `layered_shared_change_unverified` |
| 验收配置（`logos/logos.config.json`、`logos/logos-project.yaml`）的相关字段有变化，且该文件没有被 `shared_paths` 列出 | 不并入额外用例 | 同上，种类为 `verify_config`，写明文件与字段 |
| 验收配置只有无关字段变化 | 不变 | 无 |

- **接得住**：场景在测试规格中有测试用例文档，且至少有一条不带 `[manual]` 的 UT/ST。声明的场景接不住时，这条声明不起作用，另给警告 `layered_coverage_declaration_unusable`；不因声明写错而扩大到全量。
- 同一文件同时匹配带声明与不带声明的条目时，按有声明处理。各文件互不影响。
- 验收配置文件被 `shared_paths` 列出时，与其他共享路径同样处理，不做字段比较。
- 两个警告都不改变门禁结论与退出码。
- 切片 checkpoint：`baseline` 范围的基线部分包含并入的场景用例；`owned` 范围不变。

### 什么时候仍然全量

- 没有活跃提案；
- 提案起点不可用（不是 git 仓库、缺少提案起点、差异计算失败等）；
- 提案「受影响场景」段写了 `shared_change: true`。

`shared_change: true` 的含义是**作者要求本次提案级验收执行全部用例**。依赖的新增、升级或移除，以及构建、运行、测试配置的改动，不必因此写 `true`——这些文件由 verify 按上表处理。改了被多个场景共用的基础代码而说不清波及哪些场景，或评估后认为这次改动风险高，写 `true`。

声明缺失、非法、无法评估或引用了不存在的场景时仍扩大到按模块；这一级不因验收配置变化或命中共享路径的文件回落到全量。其他归不到任何模块的文件、或项目没有配置按模块限定范围时，照旧为全量。此时 `data.scope` 仍是按模块限定范围自身的计算结果（可能显示回落全量），实际执行的范围以 `layers` 为准。

### 全量验收放在哪里

提案级通过不等于可以发布。共享文件与验收配置改动的全量验收由发布级验收承担：

```bash
openlogos verify --release                          # 对当前提交执行全部用例；要求工作区干净
openlogos verify --release --check --commit <sha>   # 查询某个提交是否已有发布级通过的结论
```

- 建议由 CI 或宿主（如 RunLogos）**按日**对主干执行一次 `openlogos verify --release`，并在发布前用 `--check` 确认目标提交有通过的结论。
- OpenLogos CLI 不提供调度，也不会在部署或环境晋级时自动要求发布级结论；这两件事由项目自己的流程保证。
- 两次发布级验收之间，没有覆盖的共享改动只由提案级的集合把关。经常被改、影响面清楚的共享路径，建议补上覆盖声明。

### 升级与兼容

- **默认行为改变**：已开启分层验收的项目升级到 0.16.33 后，不改配置，改动依赖清单、锁文件与验收配置也不再触发全量，只给出警告。
- **对象形态的条目要求 CLI 不低于 0.16.33**：0.16.32 及更早的版本读到任何对象条目都会丢弃整张自定义清单、回到缺省清单——缺省清单内的路径命中即全量，自定义路径不再被识别且没有提示。回滚 CLI 之前，先把对象条目改回字符串形态。
- 旧验收记录中的扩大原因 `shared_path_changed` 照常可读；0.16.33 起不再产生。

## 发布级运行的级别变量（release-gate-and-shared-coverage）

> 来源变更：release-gate-and-shared-coverage（功能规格 §2.116.7，决策 C05）。本节补充「分层验收（layered-verification）」下的「发布级验收的运行约定」，其余条目不变。

- `openlogos verify --release` 执行测试命令（`pre_run_command`，以及配置了的 `regression_command` / `incremental_command` 与 `verify.modules.<id>` 命令组）时，在命令环境中注入 `OPENLOGOS_VERIFY_LEVEL=release`。
- 提案级运行不注入该变量；命令环境与引入前逐字一致。宿主进程环境中已有的同名变量在提案级运行中原样传递，在发布级运行中被覆盖为 `release`。
- 用途：项目可据此在发布级运行中做提案级不做的准备，典型是按锁文件安装依赖（如 `npm ci`），使发布级 PASS 使用待发布提交锁定的依赖。准备步骤失败时测试命令应非零退出，本次发布级运行不能得到 PASS；结论照常写入验收历史，不推翻此前的结论（同「发布级验收的运行约定」）。
- 本仓的做法：`cli/package.json` 的 `pretest` 在该变量为 `release` 时先在 `cli/` 执行 `npm ci`。

## 分层验收简易档（layered-lite-tier）

> 来源变更：layered-lite-tier（功能规格 §2.118）。本节补充「分层验收（layered-verification）」的档位、空集合门禁、只读的集合预览与全量回归提醒，并修订「分层验收的开启与自检（layered-status-enable）」中的开关命令。测试入口的义务、结果文件格式、收窄通道与发布级验收都不变。JSON 字段见 `spec/cli-json-output.md`「分层验收简易档与全量回归提醒（layered-lite-tier）」。

### 一句话

简易档让提案验收只跑受影响的用例：声明没写好也不退回全量，需要时只跑本提案用例；全量回归移到发布前，用 `openlogos verify --release`。

### 档位

| 档位 | 命令 | 提案验收执行哪些用例 | 「受影响场景」声明缺失或没写好时 |
|---|---|---|---|
| 完整档（缺省） | `openlogos layered enable` | 本提案用例 ∪ 受影响场景的用例 ∪ 主链路用例 | 执行测试之前判 FAIL `layered_declaration_unusable`（0.16.39 起） |
| 简易档 | `openlogos layered enable --lite` | 同上 | 同上 |
| 简易档，只跑本提案用例 | `openlogos layered enable --lite --proposal-only` | 本提案用例 | 同上 |

- 配置字段：`verify.layered.tier`（`"full"` | `"lite"`，缺省 `"full"`）、`verify.layered.proposal_only`（布尔，缺省 `false`，只在 `tier` 为 `"lite"` 时生效）。取值非法时按缺省值处理并给出 `layered_config_invalid`。
- 0.16.39 起两个档位的集合规则相同，档位只决定「只跑本提案用例」是否生效与报告的级别标签。0.16.37～0.16.38 中简易档的「声明不可用不扩大、给出警告 `layered_declaration_not_expanded`」不再适用，该警告不再产生。
- 档位只影响提案级验收与切片 checkpoint；发布级验收恒为全量。
- 受影响场景的三种来源（提案声明中已识别的场景、delta 触及的场景、共享路径的覆盖声明）在三种档位下算法相同。只跑本提案用例时它们照常算出并写进输出，只是不执行。
- 主链路小节：有就带上，没有不判 FAIL；写错或超过上限仍在执行任何测试之前判 FAIL。只跑本提案用例时不做这两项判定。

### 什么时候仍然全量

三种档位都一样：

| 情形 | 原因代码 |
|---|---|
| 没有活跃提案 | `no_active_change` |
| 提案声明 `shared_change: true` | `shared_change_declared` |

提案起点不可用（不是 git 仓库、guard 缺 `baseRef`、`baseRef` 不可达、差异计算失败）在 0.16.37～0.16.38 中也扩大到全量；0.16.39 起改为在执行测试之前判 FAIL（`layered_base_ref_unavailable`），见「分层验收：声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）」。

### 集合为空不放行

分层开启（两个档位都适用）、没有扩大到全量，而算出的验收集合里一条用例都没有时，verify 判 FAIL，原因 `layered_set_empty`：

- 在执行任何预跑命令之前判定，不执行测试命令、不读取结果文件，验收历史 `result_source` 为 `none`。结果文件不存在（项目从未跑过测试）时结论相同，不以「没有测试结果」中止，也不创建结果文件。
- 报告提示补救办法：为本次改动补充或修改测试用例；或在提案「受影响场景」段声明受波及的场景；确实要跑全部用例时声明 `shared_change: true`。
- 完整档此前在这种情况下会照常执行并可能通过，0.16.37 起改判 FAIL。
- 活跃提案上按普通的 Gate FAIL 计入修复迭代。

### 交付前自测的清单：`openlogos layered status` 的 `plan`

agent 交付前自测只跑本次验收会执行的用例。清单从 `openlogos layered status --format json` 的 `plan` 读取：

- `plan.eligible_test_ids` 是此刻运行提案级 `openlogos verify` 将执行的用例；它与 verify 用同一份计算，配置、提案文件与工作区不变时两者相同。
- 多切片提案的清单只含当前切片可执行的用例；后续切片尚未实现的用例列在 `plan.pending_test_ids`，不在清单内。扩大级别为 `full` 时也是这样：扩大级别只是说明信息，不覆盖清单；全量回归由全部切片完成后的 final verify 承担。
- 命令只读：不执行测试命令、不做环境预检、不写验收历史与切片 checkpoint、不改任何文件。
- 不要为了取得清单运行 `openlogos verify`：那是正式验收，会写验收历史，并可能形成切片 checkpoint。
- `plan` 不是验收证据，不能代替 `openlogos verify`。
- 分层未开启或没有活跃提案时 `plan` 为 `null`；`plan.gate_block` 不为 `null` 时，表示此刻运行 verify 会在执行前以该原因判 FAIL。

把清单交给测试入口的方式与 verify 相同：设置环境变量 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 为清单的 JSON 数组后执行项目的测试入口（「按清单选文件的测试入口（select-eligible-test-files）」）。

### 全量回归提醒

分层开启后，提案级验收报告、`openlogos verify --format json`、`openlogos layered status` 与 `openlogos status` 都给出一条提醒：当前代码线、当前平台上，有几个提案有过提案级通过、但还没有被发布级通过覆盖。

- **依据**：验收历史中，当前平台、门禁 PASS、提交等于当前 HEAD 或是其祖先的发布级记录里最新的一条。
- **逐提案判断**：对每个提案先筛出当前代码线上的提案级通过记录，再取最近一次；它的提交等于依据记录的提交或是其祖先时算已覆盖。提交号与依据记录相同时，看那次提案级验收采集的业务工作区状态 `inputs_dirty`：干净算已覆盖，有业务改动算未覆盖，无法确认（0.16.37 之前的记录）算未覆盖并单独标出。`inputs_dirty` 与发布级验收用同一口径：未跟踪且未忽略的文件算改动，verify 自己更新的验收产物不算。
- 另一分支、另一平台的发布级通过不消除当前代码线上的未覆盖；另一分支上同一提案较晚的提案级通过也不消除。
- 一条当前代码线记录都没有的提案单独列出（`unattributed`），不计入未覆盖数。
- 切片 checkpoint 的通过不算提案通过。
- 不是 git 仓库、或祖先关系无法判断时不给计数，并写明原因。
- **只提醒**：不改变门禁结论与退出码。需要硬约束的项目使用部署前的发布级验收门禁（`require_release_pass`）。

消除未覆盖的办法只有一个：在包含这些提案的提交上执行 `openlogos verify --release` 并通过。

### 验收历史的 `layers` 摘要

「分层验收的开启与自检（layered-status-enable） > 验收历史的 `layers` 摘要」的字段增加一项：

| 字段 | 类型 | 说明 |
|---|---|---|
| `layers.tier` | `"full"` \| `"lite"` | 该次验收的档位。0.16.37 起写入 `layers` 摘要的记录恒带该字段；没有该字段的旧记录按 `"full"` 读取，存在但取值非法时该记录按损坏记录处理 |

中央索引记录另增加一个可选顶层字段：

| 字段 | 类型 | 说明 |
|---|---|---|
| `inputs_dirty` | boolean \| null，可选 | 该次验收时业务工作区是否有改动：已跟踪文件的改动或未跟踪且未忽略的文件，不含提案目录、验收产物与 guard 状态；与发布级验收的「工作区干净」同一判定。0.16.37 起提案级 verify 记录恒写入（不论是否开启分层），非 git 项目为 `null`；发布级与 smoke 记录不写。存在但不是布尔或 `null` 时该记录按损坏记录处理 |

它只用于全量回归提醒的覆盖判断；既有的 `commit.dirty` 含义不变。`schema` 标识不变，旧记录不改写。

### 存量项目怎么才能真的省时

`openlogos layered enable`（任一档位）只写配置，不改项目的测试命令。测试命令直接运行测试框架的项目，开启后的表现：

| 阶段 | 门禁结论 | 实际启动的测试文件 | `openlogos layered status` |
|---|---|---|---|
| 开启、未接入按清单选文件的入口 | 正确 | 全部 | 入口未收窄（收到了集合外的结果时） |
| 按入口模板接入之后 | 正确 | 只有被选中用例所在的文件 | 入口已收窄 |

- 接入方法见「按清单选文件的测试入口（select-eligible-test-files）」：vitest 用 Node 入口、vitest 配置函数、vitest runner 与配置接法；pytest 用 Python 入口与收集阶段筛选。jest 与 JUnit（Maven / Gradle）见「按清单选文件的测试入口：jest 与 JUnit（test-runners-jest-junit）」。
- 验证是否省时，看每个测试文件是否被启动——例如让每个测试文件在被执行时各自留下一条执行记录。门禁 PASS 与报告里的用例数不能证明没有多跑。
- JUnit 项目接入后，构建工具仍编译并发现全部测试类，省下的是清单外用例的执行时间（入口不向构建工具传类参数，以项目原有的测试发现与排除规则为上界）。

### 升级与兼容

- 未开启分层的项目：行为不变。
- 已开启、配置中没有 `tier` 的项目：按完整档；扩大规则不变，多出「集合为空不放行」与新增的输出字段、全量回归提醒。
- 全局 CLI 升级后，使用开关命令之前照旧先在项目执行一次 `openlogos sync`。

## 分层验收：声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）

> 来源变更：layered-decl-fail-and-flow-timeline（功能规格 §2.120）。本节修订「分层验收（layered-verification）」与「分层验收简易档（layered-lite-tier）」的扩大规则。JSON 字段见 `spec/cli-json-output.md`「分层验收：声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）」。测试入口的义务、结果文件格式、收窄通道与发布级验收都不变。

### 一句话

分层开启时，提案自己的缺陷要修好再验收：「受影响场景」声明不可用、或提案起点不可用，verify 在执行任何测试之前判 FAIL，并告诉你哪里有问题、怎么处理；不再多跑用例把问题盖住。

### 两个新的失败原因

| 原因 | 何时 | 怎么处理 |
|---|---|---|
| `layered_declaration_unusable` | 声明缺段、结构无效、`assessment: unknown`、引用了不存在的场景 | 按报告修正「受影响场景」段：补段；修正列出的问题；逐个评估后写 `assessed`；删除或更正不存在的场景编号。说不清波及范围时声明 `shared_change: true` |
| `layered_base_ref_unavailable` | 不是 git 仓库、guard 缺 `baseRef`、`baseRef` 本地不可达、差异计算失败或超时 | 差异计算失败：重新验收。`baseRef` 不可达：先取回该提交（verify 不从远端取回）。不是 git 仓库或缺 `baseRef`：关闭分层验收（`openlogos layered disable`，按宿主审批规则执行）或声明 `shared_change: true` |

- 两者都在环境预检通过之后、执行任何预跑命令之前判定：不执行测试命令、不读取结果文件，验收历史 `result_source` 为 `none`，不写 `VERIFY_PASS`。切片 checkpoint 同样判定。
- 提案声明 `shared_change: true` 时两者都不判，照常全量。
- 没有活跃提案时照常全量；发布级验收、分层未开启的项目不受影响。
- 优先级：环境预检类原因 → `test_change_set_invalid` → `layered_base_ref_unavailable` → `layered_declaration_unusable` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty`。
- 修复迭代：`layered_base_ref_unavailable` 不计次（与环境预检类原因相同）；`layered_declaration_unusable` 照常计次。
- `openlogos layered status --format json` 的 `plan.gate_block` 给出同一原因，agent 交付前就能发现。

### change-lint 的提示

`openlogos change-lint` 对缺段（`affected_scenarios_missing`）与 `unknown`（`affected_scenarios_unknown`）仍只给警告，不改退出码——它不读分层开关。提示文字说明分层开启时提案级验收将判 FAIL。

## 分层验收两档（layered-two-tier-scope）

> 来源变更：layered-two-tier-scope（功能规格 §2.121）。本节修订「分层验收（layered-verification）」「分层验收简易档（layered-lite-tier）」与「分层验收：声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）」中档位与受影响场景的规则，不一致之处以本节为准。JSON 字段见 `spec/cli-json-output.md`「分层验收两档（layered-two-tier-scope）」。测试入口的义务、结果文件格式、收窄通道与发布级验收都不变。

### 一句话

分层验收只有两个档位：简易档只跑本提案用例与主链路用例；完整档另跑有 delta 的受影响场景。只在提案里声明、却没有任何 delta 的场景不再拖长验收。

### 两个档位

| 档位 | 开启命令 | 提案级验收执行的用例 | 声明与提案起点 |
|---|---|---|---|
| 简易档 | `openlogos layered enable --lite` | 本提案用例 ∪ 主链路用例 | 不读取，不因它们判失败 |
| 完整档 | `openlogos layered enable` | 本提案用例 ∪ 有 delta 的受影响场景的全部自动化用例 ∪ 主链路用例 | 不可用时判失败；`shared_change: true` 时全量 |

- **有 delta 的场景**：本提案 delta 改到该场景的场景文档，或新增、修改、删除了该场景测试用例文档中的用例。另外，项目在 `verify.layered.shared_paths` 中为被改动的文件配置的覆盖场景，即使没有 delta 也整场纳入（唯一例外）。
- **只在声明里写了的场景**：完整档不额外纳入它的用例；其中属于本提案或主链路的用例照常执行。报告写「该声明未额外纳入用例」。
- **简易档**不评估受影响场景：输出中的受影响场景为空，声明状态为 `not_evaluated`；`shared_change: true` 也不使简易档全量。需要全量时用完整档声明 `shared_change: true`，或在发布前执行 `openlogos verify --release`。
- 没有活跃提案时两档都全量；集合为空、主链路结构错误与超限照常在执行前判 FAIL。

### 切片 checkpoint

`baseline` 范围的基线部分为本档位的提案集合去掉本提案用例与尚未轮到的本提案用例：简易档即主链路用例，完整档即有 delta 的受影响场景与主链路用例。`owned` 范围不受档位影响。

### `--proposal-only` 已删除

`openlogos layered enable --lite --proposal-only` 不再可用，以用法错误退出。配置中残留的 `verify.layered.proposal_only` 不生效，执行集合只由 `tier` 决定；verify 与 `openlogos layered status` 给出警告 `layered_proposal_only_ignored` 并写明实际档位。开启简易档时会删除这个键。

### 按模块限定范围

按模块限定范围（「按模块限定范围」一节）的规则不变：`--all` 直接取全部模块；多模块且有模块声明 `paths` 时读取提案起点、不可用时回落全量；它只决定命令组与 `data.scope`，不改变简易档执行的用例，也不使简易档判失败。

### 写提案时

「受影响场景」段只声明有 delta 的场景。`openlogos change-lint` 对声明了却没有 delta 的场景给出警告 `affected_scenarios_without_delta`（不计违规）。

## 按清单选文件的测试入口：jest 与 JUnit（test-runners-jest-junit）

> 规则权威见功能规格 §2.122。本节把「按清单选文件的测试入口（select-eligible-test-files）」扩展到 jest 与 Java（JUnit 5，以及经 Vintage 引擎跑在 JUnit Platform 上的 JUnit 4；Maven 与 Gradle）。「入口必须遵守的规则」与「命令」两节对这里的入口同样适用；本节只写不同之处。`openlogos select-tests` 不变。

### 做法概览（jest 与 JUnit）

| 框架 | 入口 | 文件内筛选 | reporter |
|---|---|---|---|
| jest | 「Node 入口（jest）」：收窄时把选中文件的真实路径以 `--runTestsByPath` 交给 jest | 「jest 测试环境」：收集完成后按叶用例自己的名称标记跳过 | 沿用「TypeScript (vitest / jest)」模板 |
| JUnit（Maven / Gradle） | 「Node 入口（Maven / Gradle）」：始终执行项目原测试命令，不传类或方法参数；收窄时只经环境变量启用过滤器 | 「Java 发现后过滤器」：按测试方法本名的编号筛选 | 「Java 结果监听器」 |

- 三个入口都是 Node 脚本：运行 `openlogos` 的机器必有 Node，Java 项目也用它。
- 空清单、没有清单、命令不可用、找不全、过长时的处理与 vitest、pytest 的入口相同。

### Node 入口（jest）

````javascript
import { spawnSync } from 'node:child_process';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

// 项目配置：只改下面四个常量
const BASE_COMMAND = [process.execPath, 'node_modules/jest/bin/jest.js']; // 原测试命令
const INCLUDE = ['*.test.js', '*.test.ts'];
const EXCLUDE = [];
const RESULT_PATH = 'logos/resources/verify/test-results.jsonl';

const ELIGIBLE_ENV = 'OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS';
const SELECTED_ENV = 'OPENLOGOS_SELECTED_TEST_FILES';
const RESET_ENV = 'OPENLOGOS_TEST_RESULTS_RESET';
const WINDOWS = process.platform === 'win32';
const LENGTH_LIMIT = WINDOWS ? 30000 : 200000;

function resetResults() {
  mkdirSync(dirname(RESULT_PATH), { recursive: true });
  writeFileSync(RESULT_PATH, '');
}

function run(command, selectedFiles) {
  resetResults();
  const env = { ...process.env, [RESET_ENV]: '1' };
  delete env[SELECTED_ENV];
  if (selectedFiles) env[SELECTED_ENV] = JSON.stringify(selectedFiles);
  const result = spawnSync(command[0], command.slice(1), { stdio: 'inherit', env });
  if (result.error) {
    // 收窄的启动因参数或环境过大被系统拒绝（如 Linux 单个字符串的上限）：去掉新增负载，执行一次原测试命令
    if (selectedFiles && result.error.code === 'E2BIG') return run(BASE_COMMAND);
    console.error(String(result.error));
    return 1;
  }
  return result.status ?? 1;
}

// 返回值：undefined 为没有清单；数组为合法清单（可以为空）
function eligibleIds() {
  const raw = process.env[ELIGIBLE_ENV];
  if (raw === undefined) return undefined;
  try {
    const value = JSON.parse(raw);
    if (Array.isArray(value) && value.every(id => typeof id === 'string' && id !== '')) return [...new Set(value)];
  } catch {
    return undefined;
  }
  return undefined;
}

function select() {
  const args = ['select-tests', '--format', 'json'];
  for (const glob of INCLUDE) args.push('--include', glob);
  for (const glob of EXCLUDE) args.push('--exclude', glob);
  // Windows 上全局命令是 .cmd，需要经 shell 启动；这里的参数只有上面的常量，不含测试文件路径
  const result = spawnSync(WINDOWS ? 'openlogos.cmd' : 'openlogos', args, { encoding: 'utf8', shell: WINDOWS });
  if (result.error || result.status !== 0) return null;
  try {
    const data = JSON.parse(result.stdout).data;
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

function main() {
  const ids = eligibleIds();
  if (ids === undefined) return run(BASE_COMMAND);
  if (ids.length === 0) {
    resetResults();
    return 0;
  }
  const data = select();
  const files = data && data.narrowed === true && Array.isArray(data.files) ? data.files : [];
  if (files.length === 0 || !files.every(file => typeof file === 'string')) return run(BASE_COMMAND);
  let paths;
  try {
    paths = files.map(file => realpathSync(resolve(file)));
  } catch {
    return run(BASE_COMMAND);
  }
  // 一次启动的完整负载：作为参数传入的路径，加上经环境变量传入的文件列表
  const payload = paths.reduce((sum, path) => sum + path.length + 1, 0) + JSON.stringify(files).length;
  if (payload > LENGTH_LIMIT) return run(BASE_COMMAND);
  // --runTestsByPath：按精确路径选文件，jest 仍以自己的发现规则（testMatch / testRegex、testPathIgnorePatterns）检查；
  // 选中的文件同时经环境变量交给 jest 测试环境，它的存在表示本次已收窄
  return run([...BASE_COMMAND, '--runTestsByPath', ...paths], files);
}

process.exit(main());
````

- `BASE_COMMAND` 写成可以直接执行的程序加参数（如上例的 `node` 加 jest 的命令行入口）。不要写 `npx …`，理由同 vitest 入口。原命令里不要带测试路径或 `-t` / `--testNamePattern`。
- `INCLUDE` 写成与项目 `testMatch` 相当的文件名 glob（不含空格）。
- 选中文件以真实路径（解析符号链接后）作为独立参数交给 `--runTestsByPath`：jest 只加载这些文件，并仍以自己的发现规则（`testMatch` / `testRegex`、`testPathIgnorePatterns`）检查，被项目忽略的文件不会被加载。不用位置参数的路径正则：jest 以忽略大小写的方式编译它，在区分大小写的文件系统上会连带加载仅大小写不同的文件。
- 超长判断按一次启动的完整负载：作为参数传入的路径长度加上经环境变量传入的文件列表长度，合计超过上限时执行原测试命令。
- 入口的当前目录必须是 jest 的根目录（`rootDir`）。

### jest 测试环境（`scripts/openlogos-jest-environment.cjs`）

````javascript
// 项目配置：项目原来的 jest 测试环境（缺省 node；jsdom 项目改为 'jest-environment-jsdom'）
const BASE_ENVIRONMENT = 'jest-environment-node';

// jest 28 起以 TestEnvironment（与 default）导出构造函数；jest 27 直接导出构造函数
const loaded = require(BASE_ENVIRONMENT);
const BaseEnvironment = [loaded && loaded.TestEnvironment, loaded && loaded.default, loaded].find(c => typeof c === 'function');
if (!BaseEnvironment) throw new Error(`${BASE_ENVIRONMENT} does not export a jest test environment constructor`);

const ELIGIBLE_ENV = 'OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS';
const SELECTED_ENV = 'OPENLOGOS_SELECTED_TEST_FILES';
// 与 OpenLogos 的 UT/ST 编号语法一致
const TEST_ID = /\b(?:UT|ST)-[A-Za-z0-9]+(?:-[A-Za-z0-9.]+)*\b/;

function stringList(name, allowEmpty) {
  const raw = process.env[name];
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (!Array.isArray(value) || !value.every(item => typeof item === 'string' && item !== '')) return null;
    return value.length > 0 || allowEmpty ? value : null;
  } catch {
    return null;
  }
}

// 只在本次已收窄（设置了 OPENLOGOS_SELECTED_TEST_FILES）时返回清单；否则为 null，不筛选
function narrowedIds() {
  return stringList(SELECTED_ENV, false) ? stringList(ELIGIBLE_ENV, true) : null;
}

function eligibleName(name, eligible) {
  const match = TEST_ID.exec(String(name));
  return Boolean(match && eligible.has(match[0]));
}

// jest 27 在登记 test.concurrent 时就把回调交给并发队列（早于 run_start）：收窄时，清单外的并发用例
// 改为以 test.skip 登记，回调不进入队列；清单内的照常并发。未收窄时不改动，保持原有的并发语义
function guardConcurrent(test, eligible) {
  const concurrent = test && test.concurrent;
  if (typeof concurrent !== 'function' || typeof test.skip !== 'function') return;
  const guard = start => function (name, ...rest) {
    return eligibleName(name, eligible) ? start.call(this, name, ...rest) : test.skip(name, ...rest);
  };
  const guarded = Object.assign(guard(concurrent), concurrent);
  if (typeof concurrent.only === 'function') guarded.only = Object.assign(guard(concurrent.only), concurrent.only);
  test.concurrent = guarded;
}

// 按叶用例自己的名称筛选：名称中的第一个编号不在清单内（或没有编号）的用例不启动；
// 其下已没有要运行的用例的分组整组跳过，钩子也不运行
function keepEligible(block, eligible) {
  let any = false;
  for (const child of block.children) {
    if (child.type === 'describeBlock') {
      if (keepEligible(child, eligible)) any = true;
      else if (child.mode !== 'todo') child.mode = 'skip';
      continue;
    }
    if (child.mode !== 'skip' && child.mode !== 'todo' && eligibleName(child.name, eligible)) any = true;
    else if (child.mode !== 'todo') child.mode = 'skip';
  }
  return any;
}

class OpenLogosEnvironment extends BaseEnvironment {
  async handleTestEvent(event, state) {
    if (typeof super.handleTestEvent === 'function') await super.handleTestEvent(event, state);
    // setup：测试文件加载之前，运行时的 test 已就位
    if (event.name === 'setup' && event.runtimeGlobals) {
      const ids = narrowedIds();
      if (ids) guardConcurrent(event.runtimeGlobals.test, new Set(ids));
      return;
    }
    if (event.name !== 'run_start') return;
    const ids = narrowedIds();
    if (ids) keepEligible(state.rootDescribeBlock, new Set(ids));
  }
}

module.exports = OpenLogosEnvironment;
````

### jest 的接法

- 在 jest 配置中把测试环境指向上面的文件，例如 `jest.config.cjs`：`module.exports = { testEnvironment: '<rootDir>/scripts/openlogos-jest-environment.cjs' };`。项目原来配置了 `testEnvironment` 时，把原值写进模板的 `BASE_ENVIRONMENT`（模块名，如 `jest-environment-jsdom`），再把配置改为指向模板文件。
- **文件级的环境声明会绕过筛选。** jest 优先使用测试文件头部 `@jest-environment` 指定的环境；指向原生环境（如 `@jest-environment node`）的文件不经过模板，收窄时其中清单外的用例照样执行。接入时逐个处理：与 `BASE_ENVIRONMENT` 相同的冗余声明删除；确实需要不同环境的，另复制一份模板、把 `BASE_ENVIRONMENT` 改为该环境，并把文件头改为指向它（如 `@jest-environment ./scripts/openlogos-jest-environment-jsdom.cjs`，相对于 jest 的 `rootDir`）。
- 模板兼容两种导出形态：jest 28 起测试环境模块以 `TestEnvironment`（与 `default`）导出构造函数，jest 27 直接导出构造函数；取不到构造函数时在加载时报错。
- 筛选发生在 jest-circus 的 `run_start` 事件：收集完成之后、任何用例与钩子运行之前。jest 27 的 `test.concurrent` 在登记时就把回调交给并发队列，早于 `run_start`，因此模板还在 `setup` 事件（测试文件加载之前）包装 `test.concurrent` 与 `test.concurrent.only`：收窄时清单外的并发用例改为以 `test.skip` 登记，回调不执行。只看叶用例自己的名称（`test` / `it` 的第一个参数，`test.each` 为格式化后的名称），不看 `describe` 分组名，因此不用 `-t`。`test.todo` 保持原样。
- 只在本次已收窄（环境中有 `OPENLOGOS_SELECTED_TEST_FILES`）时筛选；直接运行 jest 或执行原测试命令时与未加入模板时相同。
- reporter 使用「TypeScript (vitest / jest)」模板：经入口启动时只追加。jest 缺省按文件隔离执行，结果文件由入口清空一次。
- 需要 jest-circus（jest 27 起的缺省测试运行器）；`testRunner` 改为 jasmine2 的项目不在模板范围内。模板在 jest 27 与 jest 30 上执行验证过。

### Java 编号约定

- 编号写在测试方法的本名里，用下划线形态：`UT_S01_01_detectProjectName`、`test_UT_S01_01_detectProjectName`。编号前不能紧跟字母或数字：`testUT_S01_01` 不识别（与 `openlogos select-tests` 的下划线规则一致）。
- 编号形态与 Python 模板相同：`UT` 或 `ST`，后接 `_S` 加两位数字，再接 `_` 加两到三位数字（`UT_S01_01`、`ST_S13_101`）；取方法名中的第一个，下划线换回连字符（`UT-S01-01`）。
- 不看类名、`@DisplayName` 与参数化后的显示名。类名带编号（如 `UT_S01_01Test`）不影响判断。
- `openlogos select-tests` 的 `--include` 写成测试类的文件名 glob，如 `*Test.java`、`*Tests.java`；`logos/logos.config.json` 的 `sourceRoots.test` 应含测试源码根（如 `src/test/java`）。

### Java 结果监听器（`OpenLogosTestExecutionListener.java`）

放在测试源码中（如 `src/test/java/openlogos/`），经 ServiceLoader 注册（见「JUnit 的接法」）。

````java
package openlogos;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.platform.engine.TestExecutionResult;
import org.junit.platform.engine.support.descriptor.MethodSource;
import org.junit.platform.launcher.TestExecutionListener;
import org.junit.platform.launcher.TestIdentifier;
import org.junit.platform.launcher.TestPlan;

/** OpenLogos reporter：测试计划结束时，把每个编号的结果追加到 test-results.jsonl（同一编号的多次调用合并为一行）。 */
public class OpenLogosTestExecutionListener implements TestExecutionListener {
    // 项目配置：结果文件路径（相对于测试进程的工作目录，单模块项目即项目根）
    static final String RESULT_PATH = "logos/resources/verify/test-results.jsonl";

    // 与 OpenLogos 的 Python 模板一致：方法本名中的 UT_S01_01 形态
    static final Pattern TEST_ID = Pattern.compile("(?<![A-Za-z0-9])(UT|ST)_S(\\d{2})_(\\d{2,3})(?!\\d)");

    private final Map<String, Long> started = new ConcurrentHashMap<>();
    private final Map<String, Outcome> outcomes = new LinkedHashMap<>();
    private TestPlan plan;

    private static final class Outcome {
        String status;
        String text;
        long durationMs;
    }

    // 动态用例可以自带来源（例如 URI），这时它不是方法来源：沿测试计划的父链找到最近的方法来源节点——
    // 生成它的测试工厂方法——取该方法本名的编号
    String idOf(TestIdentifier identifier) {
        TestIdentifier current = identifier;
        while (current != null) {
            if (current.getSource().filter(source -> source instanceof MethodSource).isPresent()) {
                return idOfMethod(((MethodSource) current.getSource().get()).getMethodName());
            }
            current = plan == null ? null : plan.getParent(current).orElse(null);
        }
        return null;
    }

    static String idOfMethod(String methodName) {
        Matcher m = TEST_ID.matcher(methodName);
        return m.find() ? m.group(1) + "-S" + m.group(2) + "-" + m.group(3) : null;
    }

    @Override
    public void testPlanExecutionStarted(TestPlan testPlan) {
        plan = testPlan;
        // 经测试入口启动时结果文件已由入口清空，这里只追加
        if (!"1".equals(System.getenv("OPENLOGOS_TEST_RESULTS_RESET"))) write("", false);
    }

    @Override
    public void executionStarted(TestIdentifier identifier) {
        started.put(identifier.getUniqueId(), System.currentTimeMillis());
    }

    @Override
    public void executionSkipped(TestIdentifier identifier, String reason) {
        if (idOf(identifier) != null) {
            record(identifier, "skip", reason);
        } else if (plan != null) {
            for (TestIdentifier child : plan.getDescendants(identifier)) {
                if (idOf(child) != null && (child.isTest() || plan.getChildren(child).isEmpty())) record(child, "skip", reason);
            }
        }
    }

    @Override
    public void executionFinished(TestIdentifier identifier, TestExecutionResult result) {
        if (idOf(identifier) == null) return;
        // 测试模板方法（参数化、重复测试、测试工厂）是带方法编号的容器：它自身的失败与中止（例如工厂在生成
        // 动态用例时抛错）归入该编号；正常完成的容器不单独贡献结果，由它生成的各次调用上报
        if (!identifier.isTest() && result.getStatus() == TestExecutionResult.Status.SUCCESSFUL) return;
        String text = result.getThrowable().map(String::valueOf).orElse(null);
        switch (result.getStatus()) {
            case SUCCESSFUL: record(identifier, "pass", null); break;
            case ABORTED: record(identifier, "skip", text); break;
            default: record(identifier, "fail", text); break;
        }
    }

    @Override
    public void testPlanExecutionFinished(TestPlan testPlan) {
        StringBuilder lines = new StringBuilder();
        synchronized (outcomes) {
            for (Map.Entry<String, Outcome> entry : outcomes.entrySet()) {
                Outcome o = entry.getValue();
                lines.append("{\"id\":\"").append(entry.getKey())
                    .append("\",\"status\":\"").append(o.status)
                    .append("\",\"timestamp\":\"").append(Instant.now())
                    .append("\",\"duration_ms\":").append(o.durationMs);
                // 失败原因写 error，跳过原因写 detail（spec/test-results.md「字段定义」）
                if (o.text != null) lines.append(",\"").append("fail".equals(o.status) ? "error" : "detail").append("\":\"").append(escape(o.text)).append('"');
                lines.append("}\n");
            }
            outcomes.clear();
        }
        write(lines.toString(), true);
    }

    // 同一编号的多次调用（参数化、重复测试）合并：任一次失败即 fail；否则任一次通过即 pass；否则 skip
    private void record(TestIdentifier identifier, String status, String text) {
        Long start = started.remove(identifier.getUniqueId());
        long duration = start == null ? 0 : System.currentTimeMillis() - start;
        synchronized (outcomes) {
            Outcome o = outcomes.computeIfAbsent(idOf(identifier), key -> new Outcome());
            o.durationMs += duration;
            if (o.status == null || rank(status) > rank(o.status)) {
                o.status = status;
                o.text = text;
            }
        }
    }

    private static int rank(String status) {
        return "fail".equals(status) ? 2 : "pass".equals(status) ? 1 : 0;
    }

    private static String escape(String text) {
        StringBuilder out = new StringBuilder();
        for (char c : text.toCharArray()) {
            if (c == '"' || c == '\\') out.append('\\').append(c);
            else if (c < 0x20) out.append(String.format("\\u%04x", (int) c));
            else out.append(c);
        }
        return out.toString();
    }

    private static synchronized void write(String text, boolean append) {
        try {
            Path path = Paths.get(RESULT_PATH);
            if (path.getParent() != null) Files.createDirectories(path.getParent());
            if (append) {
                Files.write(path, text.getBytes(StandardCharsets.UTF_8), StandardOpenOption.CREATE, StandardOpenOption.APPEND);
            } else {
                Files.write(path, text.getBytes(StandardCharsets.UTF_8));
            }
        } catch (IOException e) {
            throw new java.io.UncheckedIOException(e);
        }
    }
}
````

- 成功记 `pass`，失败记 `fail`（异常文字写 `error`），假设不成立（`ABORTED`）与 `@Disabled` 记 `skip`（原因写 `detail`）。
- 编号取自最近的方法来源节点：普通测试方法与各次调用取自身；动态用例自带来源（如 `DynamicTest.dynamicTest(name, uri, executable)`）时沿测试计划的父链找到生成它的工厂方法，结果归入工厂方法的编号。
- 测试模板方法（参数化、重复测试、测试工厂）在 JUnit Platform 上是带方法编号的容器：它自身的失败与中止——例如 `@TestFactory` 在生成动态用例时抛错，此时可能一个调用都还没有——归入该编号，与各次调用一样参与合并；正常完成的容器不单独贡献结果。
- **同一编号在一次测试计划中的多次调用合并为一行**（参数化、重复测试，或同一编号的多个方法）：任一次失败即 `fail`；否则任一次通过即 `pass`；否则 `skip`；`duration_ms` 为各次之和。verify 对同一编号只取最新一行，逐次各写一行会让后一次的通过掩盖前一次的失败。结果在测试计划结束时写出；测试进程中途崩溃时不写，清单内的用例按未覆盖判 FAIL。
- 测试计划开始时清空结果文件；环境中有 `OPENLOGOS_TEST_RESULTS_RESET=1`（经入口启动）时只追加。Gradle 的 `maxParallelForks` 大于 1 时多个测试进程各自开始测试计划，只有经入口启动才能保留全部结果。
- 方法本名里提取不出编号的用例不上报，与 Python 模板相同。

### Java 发现后过滤器（`OpenLogosPostDiscoveryFilter.java`）

````java
package openlogos;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.platform.engine.FilterResult;
import org.junit.platform.engine.TestDescriptor;
import org.junit.platform.engine.support.descriptor.MethodSource;
import org.junit.platform.launcher.PostDiscoveryFilter;

/** 已收窄时按测试方法本名的编号筛选：清单外与没有编号的测试方法（含参数化、重复测试等模板方法）不启动。 */
public class OpenLogosPostDiscoveryFilter implements PostDiscoveryFilter {
    private static final Set<String> ELIGIBLE = eligible();

    // 只在入口已收窄（设置了 OPENLOGOS_SELECTED_TEST_FILES）时返回清单；否则为 null，不筛选
    private static Set<String> eligible() {
        String selected = System.getenv("OPENLOGOS_SELECTED_TEST_FILES");
        String raw = System.getenv("OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS");
        if (selected == null || selected.isEmpty() || raw == null) return null;
        List<String> ids = JsonStrings.parse(raw);
        return ids == null ? null : new HashSet<>(ids);
    }

    @Override
    public FilterResult apply(TestDescriptor descriptor) {
        if (ELIGIBLE == null) return FilterResult.included("not narrowed");
        if (!descriptor.getSource().filter(source -> source instanceof MethodSource).isPresent()) {
            return FilterResult.included("structural container");
        }
        String id = OpenLogosTestExecutionListener.idOfMethod(((MethodSource) descriptor.getSource().get()).getMethodName());
        return id != null && ELIGIBLE.contains(id)
            ? FilterResult.included("eligible " + id)
            : FilterResult.excluded("not in OpenLogos eligible list");
    }
}
````

- 按描述符的来源判断，不按「测试 / 容器」类型：来源为方法的描述符——普通测试方法，以及 `@ParameterizedTest`、`@RepeatedTest`、`@TestFactory` 这类在发现阶段表现为容器、执行阶段才生成调用的测试模板方法——一律按方法本名的编号筛选。模板方法被排除后，它的调用不会生成，方法体一次也不执行。
- 类、`@Nested` 嵌套类与引擎根这类结构容器放行；其下已没有测试时由 JUnit Platform 剪掉，类级的 `@BeforeAll` 不运行。
- 只在入口已收窄时生效；直接运行构建工具或执行原测试命令时不筛选。
- 编号提取与结果监听器同一个函数，筛选与上报同源。

### Java 清单解析（`JsonStrings.java`）

过滤器解析 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 用的最小 JSON 字符串数组解析，不引入第三方依赖；不是合法的非空字符串数组时返回 `null`（过滤器不筛选）。

````java
package openlogos;

import java.util.ArrayList;
import java.util.List;

/** 只解析「JSON 字符串数组」：合法时返回元素（非空字符串），否则返回 null。 */
final class JsonStrings {
    private JsonStrings() {}

    static List<String> parse(String text) {
        List<String> out = new ArrayList<>();
        int i = skip(text, 0);
        if (i >= text.length() || text.charAt(i) != '[') return null;
        i = skip(text, i + 1);
        if (i < text.length() && text.charAt(i) == ']') return skip(text, i + 1) == text.length() ? out : null;
        while (true) {
            if (i >= text.length() || text.charAt(i) != '"') return null;
            StringBuilder s = new StringBuilder();
            i++;
            while (true) {
                if (i >= text.length()) return null;
                char c = text.charAt(i++);
                if (c == '"') break;
                if (c == '\\') {
                    if (i >= text.length()) return null;
                    char e = text.charAt(i++);
                    switch (e) {
                        case '"': case '\\': case '/': s.append(e); break;
                        case 'b': s.append('\b'); break;
                        case 'f': s.append('\f'); break;
                        case 'n': s.append('\n'); break;
                        case 'r': s.append('\r'); break;
                        case 't': s.append('\t'); break;
                        case 'u':
                            if (i + 4 > text.length()) return null;
                            try { s.append((char) Integer.parseInt(text.substring(i, i + 4), 16)); } catch (NumberFormatException x) { return null; }
                            i += 4;
                            break;
                        default: return null;
                    }
                } else if (c < 0x20) {
                    return null;
                } else {
                    s.append(c);
                }
            }
            if (s.length() == 0) return null;
            out.add(s.toString());
            i = skip(text, i);
            if (i >= text.length()) return null;
            char c = text.charAt(i);
            if (c == ']') return skip(text, i + 1) == text.length() ? out : null;
            if (c != ',') return null;
            i = skip(text, i + 1);
        }
    }

    private static int skip(String text, int i) {
        while (i < text.length() && Character.isWhitespace(text.charAt(i))) i++;
        return i;
    }
}
````

### Node 入口（Maven / Gradle）

````javascript
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

// 项目配置：只改下面四个常量
// Maven：['mvn', 'test']；Gradle：['./gradlew', 'test', '--rerun'] 或 ['gradle', 'test', '--rerun']（Gradle 必须带 --rerun）
const BASE_COMMAND = ['mvn', 'test']; // 原测试命令，不带 -Dtest / --tests 等选择参数
const INCLUDE = ['*Test.java', '*Tests.java'];
const EXCLUDE = [];
const RESULT_PATH = 'logos/resources/verify/test-results.jsonl';

const ELIGIBLE_ENV = 'OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS';
const SELECTED_ENV = 'OPENLOGOS_SELECTED_TEST_FILES';
const RESET_ENV = 'OPENLOGOS_TEST_RESULTS_RESET';
const WINDOWS = process.platform === 'win32';
const LENGTH_LIMIT = WINDOWS ? 30000 : 200000;

function resetResults() {
  mkdirSync(dirname(RESULT_PATH), { recursive: true });
  writeFileSync(RESULT_PATH, '');
}

// 始终执行项目原测试命令，不追加任何参数；收窄时只经环境变量启用发现后过滤器
function run(selectedFiles) {
  resetResults();
  const env = { ...process.env, [RESET_ENV]: '1' };
  delete env[SELECTED_ENV];
  if (selectedFiles) env[SELECTED_ENV] = JSON.stringify(selectedFiles);
  // Windows 上 mvn / gradle 是 .cmd / .bat，需要经 shell 启动；这里的参数只有上面的常量，不含测试文件路径
  const result = spawnSync(BASE_COMMAND[0], BASE_COMMAND.slice(1), { stdio: 'inherit', env, shell: WINDOWS });
  if (result.error) {
    // 收窄的启动因环境过大被系统拒绝（如 Linux 单个环境字符串的上限）：去掉选中文件变量，执行一次原测试命令
    if (selectedFiles && result.error.code === 'E2BIG') return run();
    console.error(String(result.error));
    return 1;
  }
  return result.status ?? 1;
}

// 返回值：undefined 为没有清单；数组为合法清单（可以为空）
function eligibleIds() {
  const raw = process.env[ELIGIBLE_ENV];
  if (raw === undefined) return undefined;
  try {
    const value = JSON.parse(raw);
    if (Array.isArray(value) && value.every(id => typeof id === 'string' && id !== '')) return [...new Set(value)];
  } catch {
    return undefined;
  }
  return undefined;
}

function select() {
  const args = ['select-tests', '--format', 'json'];
  for (const glob of INCLUDE) args.push('--include', glob);
  for (const glob of EXCLUDE) args.push('--exclude', glob);
  const result = spawnSync(WINDOWS ? 'openlogos.cmd' : 'openlogos', args, { encoding: 'utf8', shell: WINDOWS });
  if (result.error || result.status !== 0) return null;
  try {
    const data = JSON.parse(result.stdout).data;
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

function main() {
  const ids = eligibleIds();
  if (ids === undefined) return run();
  if (ids.length === 0) {
    resetResults();
    return 0;
  }
  const data = select();
  const files = data && data.narrowed === true && Array.isArray(data.files) ? data.files : [];
  if (files.length === 0 || !files.every(file => typeof file === 'string')) return run();
  if (JSON.stringify(files).length > LENGTH_LIMIT) return run();
  return run(files);
}

process.exit(main());
````

- **不向构建工具传类或方法参数。** surefire 的 `-Dtest` 优先于项目自己的 `includes` / `excludes`，会启动 POM 中已排除的类；Gradle 的 `--tests` 同样改变测试选择。入口始终执行项目原测试命令，项目原有的测试发现与排除规则就是上界，收窄只发生在过滤器里、在这个上界之内。
- **Gradle 必须带 `--rerun`**（Gradle 7.6 起支持）。清单经环境变量传入、结果文件也不是测试任务的输出，Gradle 无从得知两次运行有区别；不带它时，Gradle 可能判定测试任务已是最新而跳过执行，留下入口刚清空的空结果。收窄与执行原测试命令两个分支都用同一个 `BASE_COMMAND`，因此都带 `--rerun`。Maven surefire 每次都执行，不需要额外参数。
- 选中的文件经 `OPENLOGOS_SELECTED_TEST_FILES` 交给测试进程：它的存在表示本次已收窄，过滤器据此启用；文件列表本身不用于选择类。
- 长度上限按字符数估计，不等于各系统的真实限制（Linux 上单个环境字符串最多 128 KiB）。收窄的启动被系统以 `E2BIG` 拒绝时，入口去掉选中文件变量、执行一次原测试命令；构建工具启动后的失败退出码原样返回。jest 入口同样如此。
- 入口的当前目录必须是 Maven / Gradle 的项目根（单模块项目即 OpenLogos 项目根）。

### JUnit 的接法

1. **测试任务使用 JUnit Platform。** Maven：surefire 2.22 及以上在测试类路径上有 Platform 引擎时自动使用。Gradle：测试任务配置 `useJUnitPlatform()`；从原生 JUnit 4 迁移的项目把 `useJUnit()` 改为 `useJUnitPlatform()`。
2. **补齐测试依赖。** 监听器与过滤器放在测试源码中，测试编译期就要引用 `org.junit.platform.launcher` 的类型，因此 `junit-platform-launcher` 必须在测试编译与运行类路径上都可见，版本经 `junit-bom` 与项目现有 JUnit 对齐：
   - Maven：`junit-platform-launcher` 以 `<scope>test</scope>` 声明；
   - Gradle：以 `testImplementation` 声明（不能只用 `testRuntimeOnly`），例如 `testImplementation platform('org.junit:junit-bom:5.10.1')`、`testImplementation 'org.junit.platform:junit-platform-launcher'`；
   - JUnit 4 项目另加 `junit-vintage-engine`（运行时即可：Maven `test` scope，Gradle `testRuntimeOnly`），JUnit 4 的用例经它在 Platform 上运行，监听器与过滤器对它同样生效。
3. **放入三个类与两个注册文件。** 「Java 结果监听器」「Java 发现后过滤器」「Java 清单解析」三个类放进测试源码（如 `src/test/java/openlogos/`）；在测试资源中加入两个注册文件，各写一行类全名：
   - `src/test/resources/META-INF/services/org.junit.platform.launcher.TestExecutionListener`：`openlogos.OpenLogosTestExecutionListener`
   - `src/test/resources/META-INF/services/org.junit.platform.launcher.PostDiscoveryFilter`：`openlogos.OpenLogosPostDiscoveryFilter`
4. **把 verify 的测试命令指向入口**，例如 `"pre_run_command": "node scripts/run-tests.mjs"`。
5. 测试的发现与排除配置（surefire 的 `includes` / `excludes`、Gradle 的 `filter`）保持原样，不改。

### 已知限制（jest 与 JUnit）

1. **Windows 分支**：三个入口的 Windows 分支没有在仓库内执行验证。Java 入口经 shell 启动 `mvn` / `gradle`，传入的只有项目配置中的常量。
2. **jest**：`projects` 多项目配置、`testRunner` 不是 jest-circus 的项目不在模板范围内；选中的文件不在 jest 自己的发现范围内时不会被加载，全部如此时 jest 以非零退出，按既有规则计入退出状态；文件头 `@jest-environment` 指向原生环境、未按「jest 的接法」处理的文件，收窄时不筛选。
3. **Java 编号形态**：只识别 `UT_S01_01` 这类形态（同 Python 模板）。`UT-JSON-3`、`ST-S27-EX-1` 这类编号无法写进方法名，这类用例的项目保留原测试命令，或自行编写过滤器。
4. **Java 收窄不减少编译与类加载**：入口不传类参数，构建工具照常编译并发现全部测试类；省下的是清单外用例的执行时间。
5. **Gradle 7.6 以下**不支持 `--rerun`，不在模板范围内。
6. **多模块 Maven / Gradle 项目**：测试进程的工作目录是各模块目录，监听器的 `RESULT_PATH` 须改为相对模块目录指向项目根的路径；各模块在同一构建中依次运行时，经入口启动（`OPENLOGOS_TEST_RESULTS_RESET=1`）才能保留全部结果。
7. TestNG、Kotlin 测试、不接 JUnit Platform 的原生 JUnit 4 运行方式不在模板范围内。
