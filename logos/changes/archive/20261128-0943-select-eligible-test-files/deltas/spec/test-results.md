## MODIFIED — 分层验收（layered-verification） > 测试入口的义务

1. **变量不变**：分层收窄时 verify 注入 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`（JSON 数组），格式与切片 checkpoint 相同；不新增变量。清单是**本次执行集合**：final 验收为三层合集；切片 checkpoint 为当前 eligible（三层合集的子集，不含尚未轮到的本提案用例）。提案级 final 验收**不**注入 `OPENLOGOS_VERIFY_SLICE_SCOPE`，checkpoint 照旧注入。
2. **收到清单就按清单选文件**：只要收到 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`，就只启动覆盖清单内用例的测试文件，不以 `OPENLOGOS_VERIFY_SLICE_SCOPE` 或其他条件为前提。只在切片 checkpoint 才选文件的测试入口，在分层开启后仍会执行全量：门禁正确，但不省时。项目开启分层之前应先完成这项适配。
   **通用做法**：测试入口调用只读命令 `openlogos select-tests`，把清单中的用例编号换成测试文件，只启动这些文件，并在运行之前筛掉其中清单外的用例；命令拿不准时不收窄，入口执行原测试命令。清单是合法的空数组时表示本轮执行零条，入口不启动测试框架并把结果文件清空为零行——不要把它当作没有清单。命令、入口模板与已知限制见「按清单选文件的测试入口」（功能规格 §2.112）。已经自行实现选文件的项目可以继续使用自己的实现。
3. **verify 只采信清单内的结果**：三层合集之外的已定义用例的结果行不采信、不计入统计，也不判账本不自洽。verify 统计这些行的数量（`layers.outside_result_count`），大于 0 时给出警告 `layered_runner_not_narrowed`。这个警告只能发现「执行并上报了集合外用例」的入口；执行了集合外的文件但过滤了上报的入口，verify 无从得知。切片 checkpoint 的既有规则不变：尚未轮到的本提案用例（pending）不应执行，被提前上报时仍判 `result_outside_eligible_scope`；`owned` 范围的 checkpoint 只应执行并上报清单内的用例，额外上报任何其他已定义用例（包括基线用例）都判 `result_outside_eligible_scope`，不降为警告。
   **退出状态照常计入**：忽略集合外的结果行不等于忽略命令失败。入口因集合外用例失败而非零退出时，门禁仍为 `pre_run_failed`——这也是入口应当按清单收窄的原因之一。
4. **发布级必须实际执行**：`openlogos verify --release` 要求配置了可执行的测试命令，不接受只读取已有结果；执行时不注入 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 与 `OPENLOGOS_VERIFY_SLICE_SCOPE`，测试入口应执行全部用例。发布级对全部自动化用例严格判定跳过：只有带平台原因的跳过（`reason_code: "platform-unavailable"` 加非空 `detail`）被接受，其余 skip 判 `case_tier_mismatch`——不能用无理由的 skip 得到发布级通过。
5. 失败时保留失败记录、可以照常清空结果文件等既有义务（「失败用例复跑与偶发」）不变。

## MODIFIED — AI 生成 reporter 代码模板 > TypeScript (vitest / jest)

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

## MODIFIED — AI 生成 reporter 代码模板 > Python (pytest)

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

## ADDED — 按清单选文件的测试入口（select-eligible-test-files）

> 规则权威见功能规格 §2.112。本节给出「分层验收 > 测试入口的义务」第 2 条的通用做法：一条只读命令 `openlogos select-tests` 加一个测试入口脚本。模板覆盖 vitest 与 pytest；其他测试框架可以直接调用命令，按「入口必须遵守的规则」自行编写入口。verify 不变。reporter 不按清单过滤结果；「AI 生成 reporter 代码模板」中 TypeScript 与 Python 两份模板只改两处：经入口启动时不再自行清空结果文件，Python 模板改为从测试函数本名提取编号。

### 做法概览

1. 把下面的入口脚本放进项目（如 `scripts/run-tests.mjs` 或 `scripts/run_tests.py`），只改开头的几个常量。
2. 把 verify 的测试命令指向它，例如 `"pre_run_command": "node scripts/run-tests.mjs"`；配置了 `regression_command` / `incremental_command` 或 `verify.modules.<id>` 命令组的项目，同样指向入口。
3. vitest 项目加入「vitest 配置函数」与「vitest runner」两个文件，并按「vitest 配置的接法」改 `vitest.config.ts`；pytest 项目把「pytest 收集阶段筛选」加进 `conftest.py`。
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
6. 模板不覆盖 jest：它的用例名过滤同样作用在含分组名的完整名称上，按叶用例筛选需要另一套接法，且没有在 OpenLogos 仓库内执行验证的条件。jest 项目保留原测试命令，或直接调用 `openlogos select-tests` 自行编写入口。两份入口中的 Windows 分支同样没有在仓库内执行验证。
7. vitest 项目没有按「vitest 配置的接法」修改配置时，选中的文件与叶用例筛选都不生效：入口照常启动 vitest，全部测试文件被加载并执行。结论仍由 verify 按既有规则判定（`owned` 范围的 checkpoint 中清单外的结果会被判 `result_outside_eligible_scope`），不会误判通过。vitest 的 workspace / `projects` 多项目配置、已有自定义 `runner` 的项目不在模板范围内。
8. 不经入口直接运行测试框架、且按文件隔离执行多个测试文件时，reporter 仍会各自清空结果文件；这类项目应在 `globalSetup` 中清空。
9. 命令不理解测试框架的注册语法。需要处理运行时拼出的用例名的项目，可以保留自己的选文件实现。
10. 类型测试由 TypeScript 对整个工程做检查。选中的文件里有类型测试时，未选中文件中的类型错误仍会作为工程的源码错误使 vitest 非零退出；没有选中任何类型测试时不运行类型检查。只会多报失败，不会漏报。
