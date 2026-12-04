## MODIFIED — 按清单选文件的测试入口（select-eligible-test-files）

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
6. 本节的模板只覆盖 vitest 与 pytest；jest 与 Java（JUnit）的模板与已知限制见「按清单选文件的测试入口：jest 与 JUnit（test-runners-jest-junit）」。本节两份入口中的 Windows 分支同样没有在仓库内执行验证。
7. vitest 项目没有按「vitest 配置的接法」修改配置时，选中的文件与叶用例筛选都不生效：入口照常启动 vitest，全部测试文件被加载并执行。结论仍由 verify 按既有规则判定（`owned` 范围的 checkpoint 中清单外的结果会被判 `result_outside_eligible_scope`），不会误判通过。vitest 的 workspace / `projects` 多项目配置、已有自定义 `runner` 的项目不在模板范围内。
8. 不经入口直接运行测试框架、且按文件隔离执行多个测试文件时，reporter 仍会各自清空结果文件；这类项目应在 `globalSetup` 中清空。
9. 命令不理解测试框架的注册语法。需要处理运行时拼出的用例名的项目，可以保留自己的选文件实现。
10. 类型测试由 TypeScript 对整个工程做检查。选中的文件里有类型测试时，未选中文件中的类型错误仍会作为工程的源码错误使 vitest 非零退出；没有选中任何类型测试时不运行类型检查。只会多报失败，不会漏报。

## MODIFIED — 分层验收简易档（layered-lite-tier） > 存量项目怎么才能真的省时

`openlogos layered enable`（任一档位）只写配置，不改项目的测试命令。测试命令直接运行测试框架的项目，开启后的表现：

| 阶段 | 门禁结论 | 实际启动的测试文件 | `openlogos layered status` |
|---|---|---|---|
| 开启、未接入按清单选文件的入口 | 正确 | 全部 | 入口未收窄（收到了集合外的结果时） |
| 按入口模板接入之后 | 正确 | 只有被选中用例所在的文件 | 入口已收窄 |

- 接入方法见「按清单选文件的测试入口（select-eligible-test-files）」：vitest 用 Node 入口、vitest 配置函数、vitest runner 与配置接法；pytest 用 Python 入口与收集阶段筛选。jest 与 JUnit（Maven / Gradle）见「按清单选文件的测试入口：jest 与 JUnit（test-runners-jest-junit）」。
- 验证是否省时，看每个测试文件是否被启动——例如让每个测试文件在被执行时各自留下一条执行记录。门禁 PASS 与报告里的用例数不能证明没有多跑。
- JUnit 项目接入后，构建工具仍编译并发现全部测试类，省下的是清单外用例的执行时间（入口不向构建工具传类参数，以项目原有的测试发现与排除规则为上界）。

## ADDED — 按清单选文件的测试入口：jest 与 JUnit（test-runners-jest-junit）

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
