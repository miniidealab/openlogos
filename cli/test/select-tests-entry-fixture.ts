/**
 * 「按清单选文件的测试入口」夹具（select-eligible-test-files，切片 2）。
 *
 * 入口脚本、vitest 配置函数、vitest runner、vitest 配置的接法、conftest.py 筛选代码与两份 reporter，
 * 都从本仓 spec/test-results.md 对应小节的代码块取出**原文**；这里只替换入口开头的项目配置常量与
 * 交给配置函数的项目原有收集配置，并给 reporter 的函数加上导出。不另写等价实现。
 *
 * 判定用的三类记录都在项目外：
 *   - 执行哨兵：每条用例在测试体第一行写一个以自己名字命名的文件；
 *   - 加载哨兵：测试文件在模块顶层写一个文件；
 *   - 启动记录：入口的原测试命令配置为记录型程序，每次被启动追加一条记录。
 */
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CLI_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const REPO_ROOT = resolve(CLI_ROOT, '..');
export const CLI = join(CLI_ROOT, 'dist', 'index.js');
export const VITEST_BIN = join(CLI_ROOT, 'node_modules', 'vitest', 'vitest.mjs');
export const TSC_BIN = join(CLI_ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
export const ELIGIBLE_ENV = 'OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS';
export const SELECTED_ENV = 'OPENLOGOS_SELECTED_TEST_FILES';
export const RESET_ENV = 'OPENLOGOS_TEST_RESULTS_RESET';
export const RESULTS = 'logos/resources/verify/test-results.jsonl';

const SPEC = readFileSync(join(REPO_ROOT, 'spec', 'test-results.md'), 'utf-8');

/** 规范中某个小节（标题行逐字匹配）下的第一个代码块原文。取不到即抛错：模板与规格不符时不在测试里绕过。 */
export function specCodeBlock(heading: string): string {
  const lines = SPEC.split('\n');
  const starts = lines.flatMap((line, index) => (line === heading ? [index] : []));
  if (starts.length !== 1) throw new Error(`spec/test-results.md 中标题「${heading}」出现 ${starts.length} 次，期望恰好 1 次`);
  let fence: string | null = null;
  const body: string[] = [];
  for (let i = starts[0] + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (fence === null) {
      if (/^#{1,6} /.test(line)) break;
      const open = /^(`{3,})\w*$/.exec(line);
      if (open) fence = open[1];
      continue;
    }
    if (line === fence) return `${body.join('\n')}\n`;
    body.push(line);
  }
  throw new Error(`spec/test-results.md 的「${heading}」之下没有代码块`);
}

export const TEMPLATES = {
  nodeEntry: () => specCodeBlock('### Node 入口（vitest）'),
  vitestFiles: () => specCodeBlock('### vitest 配置函数（`scripts/openlogos-vitest-files.ts`）'),
  vitestRunner: () => specCodeBlock('### vitest runner（`scripts/openlogos-vitest-runner.ts`）'),
  vitestConfig: () => specCodeBlock('### vitest 配置的接法'),
  pythonEntry: () => specCodeBlock('### Python 入口（pytest）'),
  pytestFilter: () => specCodeBlock('### pytest 收集阶段筛选（conftest.py）'),
  tsReporter: () => specCodeBlock('### TypeScript (vitest / jest)'),
  pythonReporter: () => specCodeBlock('### Python (pytest)'),
};

function replaceOnce(text: string, pattern: RegExp, replacement: string, what: string): string {
  const matches = text.match(new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`)) ?? [];
  if (matches.length !== 1) throw new Error(`模板中「${what}」出现 ${matches.length} 次，期望恰好 1 次`);
  return text.replace(pattern, () => replacement);
}

/** Node 入口原文，只替换开头的项目配置常量。 */
export function nodeEntry(config: { baseCommand: string[]; include?: string[]; exclude?: string[] }): string {
  let text = TEMPLATES.nodeEntry();
  text = replaceOnce(text, /^const BASE_COMMAND = .*$/m, `const BASE_COMMAND = ${JSON.stringify(config.baseCommand)};`, 'BASE_COMMAND');
  text = replaceOnce(text, /^const INCLUDE = .*$/m, `const INCLUDE = ${JSON.stringify(config.include ?? ['*.test.ts'])};`, 'INCLUDE');
  text = replaceOnce(text, /^const EXCLUDE = .*$/m, `const EXCLUDE = ${JSON.stringify(config.exclude ?? [])};`, 'EXCLUDE');
  return text;
}

/** Python 入口原文，只替换开头的项目配置常量。 */
export function pythonEntry(config: { baseCommand?: string[]; include?: string[] }): string {
  let text = TEMPLATES.pythonEntry();
  if (config.baseCommand) {
    text = replaceOnce(text, /^BASE_COMMAND = .*$/m, `BASE_COMMAND = ${JSON.stringify(config.baseCommand)}`, 'BASE_COMMAND');
  }
  if (config.include) text = replaceOnce(text, /^INCLUDE = .*$/m, `INCLUDE = ${JSON.stringify(config.include)}`, 'INCLUDE');
  return text;
}

/** vitest 配置原文，只替换交给配置函数的项目原有收集配置（TypeScript 对象字面量文本）。 */
export function vitestConfig(collectLiteral = "{ include: ['**/*.test.ts'] }", extraTestOptions = ''): string {
  let text = TEMPLATES.vitestConfig();
  text = replaceOnce(text, /openlogosTestFiles\(\{[^\n]*\}\)/, `openlogosTestFiles(${collectLiteral})`, 'openlogosTestFiles(...)');
  if (extraTestOptions) {
    text = replaceOnce(text, /^ {4}runner: /m, `    ${extraTestOptions}\n    runner: `, 'runner 选项');
  }
  return text;
}

/** TypeScript reporter 原文，只给函数加上导出。 */
export function tsReporter(): string {
  return replaceOnce(TEMPLATES.tsReporter(), /^function reportResult\(/m, 'export function reportResult(', 'function reportResult');
}

/** conftest.py：Python reporter 模板原文 + 收集阶段筛选代码原文。 */
export function conftest(): string {
  return `${TEMPLATES.pythonReporter()}\n\n${TEMPLATES.pytestFilter()}`;
}

export function put(root: string, rel: string, content: string): void {
  const full = join(root, rel);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

const tempDirs: string[] = [];
export function tempDir(prefix: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  tempDirs.push(dir);
  return dir;
}
export function cleanupTempDirs(): void {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
}

/** 项目外的记录区：哨兵目录、启动记录、清单原文、shim 目录。 */
export interface Outside {
  dir: string;
  sentinels: string;
  launches: string;
  recorder: string;
}

const RECORDER = `import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
const [logFile, resultPath, mode, ...forward] = process.argv.slice(2);
const split = forward.indexOf('--');
const command = split === -1 ? forward : forward.slice(0, split);
const args = split === -1 ? [] : forward.slice(split + 1);
let lines = null;
try { lines = fs.readFileSync(resultPath, 'utf8').split('\\n').filter(Boolean).length; } catch { lines = null; }
fs.appendFileSync(logFile, JSON.stringify({
  args,
  eligible: process.env.OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS ?? null,
  selected: process.env.OPENLOGOS_SELECTED_TEST_FILES ?? null,
  reset: process.env.OPENLOGOS_TEST_RESULTS_RESET ?? null,
  result_lines: lines,
}) + '\\n');
if (mode !== 'forward') process.exit(0);
const result = spawnSync(command[0], [...command.slice(1), ...args], { stdio: 'inherit' });
process.exit(result.status ?? 1);
`;

export function createOutside(): Outside {
  const dir = tempDir('ol-select-entry-out-');
  const sentinels = join(dir, 'sentinels');
  mkdirSync(sentinels);
  const recorder = join(dir, 'recorder.mjs');
  writeFileSync(recorder, RECORDER);
  return { dir, sentinels, launches: join(dir, 'launches.jsonl'), recorder };
}

export interface Launch {
  args: string[];
  eligible: string | null;
  selected: string | null;
  reset: string | null;
  result_lines: number | null;
}
export function launches(outside: Outside): Launch[] {
  if (!existsSync(outside.launches)) return [];
  return readFileSync(outside.launches, 'utf-8').split('\n').filter(Boolean).map(line => JSON.parse(line) as Launch);
}
export function sentinels(outside: Outside): string[] {
  return readdirSync(outside.sentinels).sort();
}
export function resetRecords(outside: Outside): void {
  rmSync(outside.launches, { force: true });
  for (const name of readdirSync(outside.sentinels)) rmSync(join(outside.sentinels, name), { force: true });
}

/**
 * 记录型原测试命令：记录后直接以 0 退出（stop），或以相同参数与环境转交真实 vitest（forward）。
 * 入口追加的参数出现在 `--` 之后，记入启动记录的 `args`。
 */
export function recordingCommand(outside: Outside, mode: 'stop' | 'forward', vitestArgs: string[] = []): string[] {
  return [
    process.execPath, outside.recorder, outside.launches, RESULTS, mode,
    ...(mode === 'forward' ? [process.execPath, VITEST_BIN, 'run', ...vitestArgs] : []),
    '--',
  ];
}

/** 直接启动真实 vitest 的原测试命令。 */
export const vitestCommand = (): string[] => [process.execPath, VITEST_BIN, 'run'];

/** 结果文件中的记录（按写入顺序）；文件不存在返回 null。 */
export function results(root: string): Array<{ id: string; status: string }> | null {
  const path = join(root, RESULTS);
  if (!existsSync(path)) return null;
  return readFileSync(path, 'utf-8').split('\n').filter(Boolean).map(line => JSON.parse(line) as { id: string; status: string });
}
export function seedOldResult(root: string): void {
  put(root, RESULTS, `${JSON.stringify({ id: 'UT-OLD-1', status: 'pass', timestamp: '2026-01-01T00:00:00.000Z' })}\n`);
}

export type ShimKind = 'real' | 'marker' | 'non-json' | 'exit-2' | 'not-narrowed' | 'select-tests-exit-2';

/**
 * 在一个目录里放名为 `openlogos` 的转发脚本并返回该目录。
 *   real                指向本仓构建的 cli/dist/index.js（不使用全局安装的 CLI）
 *   marker              一旦被调用就写标记文件，然后以 2 退出
 *   non-json            输出非 JSON 文字并以 0 退出
 *   exit-2              以 2 退出（模拟不认识该命令的旧版 CLI）
 *   not-narrowed        输出 narrowed=false 的结果
 *   select-tests-exit-2 对 select-tests 以 2 退出，其余子命令转交真实 CLI
 */
export function openlogosShim(outside: Outside, kind: ShimKind): { dir: string; marker: string } {
  const dir = join(outside.dir, `shim-${kind}`);
  mkdirSync(dir, { recursive: true });
  const marker = join(outside.dir, `shim-${kind}.called`);
  const script = join(dir, 'openlogos.mjs');
  const real = `const r = spawnSync(process.execPath, [${JSON.stringify(CLI)}, ...process.argv.slice(2)], { stdio: 'inherit' }); process.exit(r.status ?? 1);`;
  const bodies: Record<ShimKind, string> = {
    real,
    marker: `fs.writeFileSync(${JSON.stringify(marker)}, ''); process.exit(2);`,
    'non-json': "console.log('this is not json'); process.exit(0);",
    'exit-2': "console.error('unknown command: select-tests'); process.exit(2);",
    'not-narrowed': "console.log(JSON.stringify({ command: 'select-tests', data: { narrowed: false, reason: 'ids_not_found', detail: 'x', eligible_ids: [], files: [], missing_ids: [] } })); process.exit(0);",
    'select-tests-exit-2': `if (process.argv[2] === 'select-tests') { console.error('unknown command: select-tests'); process.exit(2); }\n${real}`,
  };
  writeFileSync(script, `import fs from 'node:fs';\nimport { spawnSync } from 'node:child_process';\n${bodies[kind]}\n`);
  writeFileSync(join(dir, 'openlogos'), `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`);
  chmodSync(join(dir, 'openlogos'), 0o755);
  writeFileSync(join(dir, 'openlogos.cmd'), `@echo off\r\n"${process.execPath}" "${script}" %*\r\n`);
  return { dir, marker };
}

/** 一个不含 openlogos 的 PATH：只保留系统目录。 */
export function pathWithoutOpenlogos(outside: Outside): string {
  const empty = join(outside.dir, 'empty-bin');
  mkdirSync(empty, { recursive: true });
  return process.platform === 'win32' ? empty : [empty, '/usr/bin', '/bin'].join(delimiter);
}

/**
 * 子进程环境：去掉外层测试运行留下的 vitest / OpenLogos 变量，清单显式设置或删除。
 * `eligible` 为 undefined 时不带清单变量。
 */
export function entryEnv(options: { eligible?: string; path?: string; shimDir?: string; extra?: Record<string, string> } = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(VITEST|OPENLOGOS_VERIFY_|OPENLOGOS_TEST_|OPENLOGOS_SELECTED_)/.test(key) || key === 'NODE_OPTIONS' || key === 'TEST') delete env[key];
  }
  if (options.eligible !== undefined) env[ELIGIBLE_ENV] = options.eligible;
  if (options.path !== undefined) env.PATH = options.path;
  else if (options.shimDir) env.PATH = `${options.shimDir}${delimiter}${process.env.PATH ?? ''}`;
  env.PYTHONDONTWRITEBYTECODE = '1';
  Object.assign(env, options.extra ?? {});
  return env;
}

/** 一次性项目需要解析的已安装依赖（各自链接；它们自己的依赖从真实位置解析）。 */
export const LINKED_PACKAGES = ['vitest', 'typescript', '@types/node'];

/**
 * 让一次性项目能解析 vitest / typescript：在项目内建立**真实的** node_modules 目录，只按包链接需要的依赖。
 * 不把整个 node_modules 链接到本仓 cli/node_modules——vitest 的缓存与配置临时文件写在 `<项目>/node_modules/.vite` 等处，
 * 整目录链接会把它们写回仓库的依赖目录（code-r1 F4）。
 */
export function linkNodeModules(root: string): void {
  for (const name of LINKED_PACKAGES) {
    const target = join(root, 'node_modules', name);
    mkdirSync(dirname(target), { recursive: true });
    symlinkSync(join(CLI_ROOT, 'node_modules', name), target, 'dir');
  }
}

/**
 * 夹具不向本仓依赖目录写缓存的判据（code-r1 F4）：只看夹具自己。
 *   - `<项目>/node_modules` 是真实目录，不是指向仓库依赖目录的链接；其中只有按包建立的链接（及 vitest 自己写下的缓存目录）；
 *   - 运行过 vitest 之后，缓存就在 `<项目>/node_modules/.vite` 里。
 * 不比较仓库 `cli/node_modules/.vite` 的前后快照：全量运行时外层 vitest 进程与其他测试文件启动的 vitest
 * 都往那个目录写（结果缓存、配置临时文件），快照在本文件运行期间必然变化，与夹具无关。
 */
export function fixtureDependencyProblems(root: string, options: { ranVitest: boolean }): string[] {
  const problems: string[] = [];
  const modules = join(root, 'node_modules');
  if (!existsSync(modules)) return [`${modules} 不存在`];
  if (lstatSync(modules).isSymbolicLink()) problems.push(`${modules} 是符号链接：vitest 的缓存会写到链接目标里`);
  const top = new Set(LINKED_PACKAGES.map(name => name.split('/')[0]));
  for (const entry of readdirSync(modules, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    if (!top.has(entry.name)) problems.push(`node_modules 下有预期之外的项：${entry.name}`);
  }
  for (const name of LINKED_PACKAGES) {
    const link = join(modules, name);
    if (!existsSync(link) || !lstatSync(link).isSymbolicLink()) problems.push(`${name} 不是按包建立的链接`);
    else if (realpathSync(link) !== realpathSync(join(CLI_ROOT, 'node_modules', name))) problems.push(`${name} 没有指向本仓已安装的包`);
  }
  if (options.ranVitest && !existsSync(join(modules, '.vite'))) problems.push('运行过 vitest，但缓存不在夹具自己的 node_modules/.vite 里');
  return problems;
}

export interface VitestCase {
  /** 用例名；以自己的编号开头，或没有编号。 */
  name: string;
  /** 执行哨兵的文件名。 */
  sentinel: string;
  /** 经 reporter 上报的编号（可多个；空数组表示不上报）。 */
  report: string[];
}

const caseCode = (outside: Outside, c: VitestCase): string =>
  `it(${JSON.stringify(c.name)}, () => { writeFileSync(${JSON.stringify(join(outside.sentinels, c.sentinel))}, ''); ${c.report.map(id => `reportResult(${JSON.stringify(id)}, 'pass');`).join(' ')} });`;

/** 简写：名称为 `<编号>: …`，哨兵与上报都是该编号。 */
export const caseOf = (id: string, title = 'case'): VitestCase => ({ name: `${id}: ${title}`, sentinel: id, report: [id] });

/**
 * 生成一个 vitest 测试文件。`reporterImport` 为从该文件到 reporter 的相对导入路径；
 * `loadSentinel` 给出时在模块顶层写加载哨兵；`body` 可给出完整的自定义主体（覆盖 cases）。
 */
export function vitestFile(outside: Outside, options: {
  reporterImport: string;
  cases?: VitestCase[];
  loadSentinel?: string;
  body?: string;
}): string {
  return [
    "import { beforeAll, beforeEach, describe, it } from 'vitest';",
    "import { writeFileSync } from 'node:fs';",
    `import { reportResult } from ${JSON.stringify(options.reporterImport)};`,
    'void beforeAll; void beforeEach; void describe; void reportResult;',
    ...(options.loadSentinel ? [`writeFileSync(${JSON.stringify(join(outside.sentinels, options.loadSentinel))}, '');`] : []),
    options.body ?? (options.cases ?? []).map(c => caseCode(outside, c)).join('\n'),
    '',
  ].join('\n');
}
export const caseLine = caseCode;

/** 写入 vitest 接入所需的固定文件：入口、配置函数、runner、vitest 配置、reporter。 */
export function scaffoldVitestProject(root: string, options: {
  baseCommand: string[];
  include?: string[];
  exclude?: string[];
  collectLiteral?: string;
  extraTestOptions?: string;
}): void {
  put(root, 'scripts/run-tests.mjs', nodeEntry(options));
  put(root, 'scripts/openlogos-vitest-files.ts', TEMPLATES.vitestFiles());
  put(root, 'scripts/openlogos-vitest-runner.ts', TEMPLATES.vitestRunner());
  put(root, 'vitest.config.ts', vitestConfig(options.collectLiteral, options.extraTestOptions));
  put(root, 'tests/helpers/reporter.ts', tsReporter());
}

/** 一次性 OpenLogos 项目（只有配置），用于不经 verify、直接执行入口的用例。 */
export function bareProject(testRoots: string[] = ['tests']): string {
  const root = tempDir('ol-select-entry-');
  put(root, 'logos/logos.config.json', JSON.stringify({ name: 'sp', locale: 'zh', sourceRoots: { src: ['src'], test: testRoots } }, null, 2));
  return root;
}
