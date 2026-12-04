/**
 * 夹具 JP（jest 项目，test-runners-jest-junit 切片 1）。
 *
 * jest 入口、jest 测试环境与 TypeScript reporter 都从本仓 spec/test-results.md 对应小节的代码块取**原文**；
 * 这里只替换入口开头的项目配置常量（必要时连同长度上限）。不另写等价实现。
 *
 * 记录都在项目外：
 *   - 调用记录：每条用例在执行时追加自己的编号，分组的 beforeAll 追加 `beforeAll-<分组名>`，模块加载时追加 `load-<文件>`；
 *   - 启动记录：原测试命令配置为记录型程序，每次被启动追加一条（参数、选中文件变量、RESET 变量），再转交真实 jest。
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import { CLI_ROOT, RESULTS, entryEnv, openlogosShim, put, specCodeBlock, tempDir, tsReporter, type Outside, type ShimKind } from './select-tests-entry-fixture.js';

export const JEST_TEMPLATES = {
  entry: () => specCodeBlock('### Node 入口（jest）'),
  environment: () => specCodeBlock('### jest 测试环境（`scripts/openlogos-jest-environment.cjs`）'),
};

export type JestVersion = 30 | 27;
const JEST_PACKAGES: Record<JestVersion, { jest: string; environment: string }> = {
  30: { jest: 'jest', environment: 'jest-environment-node' },
  27: { jest: 'jest-27', environment: 'jest-environment-node-27' },
};

function replaceOnce(text: string, pattern: RegExp, replacement: string, what: string): string {
  const count = (text.match(new RegExp(pattern.source, `${pattern.flags.replace('g', '')}g`)) ?? []).length;
  if (count !== 1) throw new Error(`模板中「${what}」出现 ${count} 次，期望恰好 1 次`);
  return text.replace(pattern, () => replacement);
}

/** jest 入口原文，只替换开头的项目配置常量；`lengthLimit` 给出时同时替换长度上限（用于构造超限）。 */
export function jestEntry(config: { baseCommand: string[]; include?: string[]; lengthLimit?: number }): string {
  let text = JEST_TEMPLATES.entry();
  text = replaceOnce(text, /^const BASE_COMMAND = .*$/m, `const BASE_COMMAND = ${JSON.stringify(config.baseCommand)};`, 'BASE_COMMAND');
  text = replaceOnce(text, /^const INCLUDE = .*$/m, `const INCLUDE = ${JSON.stringify(config.include ?? ['*.test.js'])};`, 'INCLUDE');
  if (config.lengthLimit !== undefined) {
    text = replaceOnce(text, /^const LENGTH_LIMIT = .*$/m, `const LENGTH_LIMIT = ${config.lengthLimit};`, 'LENGTH_LIMIT');
  }
  return text;
}

/** TypeScript reporter 原文转成 CommonJS（夹具的测试文件是 .js，jest 不经编译加载）。 */
export function jsReporter(): string {
  return ts.transpileModule(tsReporter(), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
}

/** 项目外的记录区：调用记录、启动记录与记录型启动程序。 */
export interface JestOutside { dir: string; calls: string; launches: string; recorder: string; outside: Outside }

const RECORDER = `const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const [logFile, jestBin, ...args] = process.argv.slice(2);
fs.appendFileSync(logFile, JSON.stringify({
  args,
  selected: process.env.OPENLOGOS_SELECTED_TEST_FILES ?? null,
  reset: process.env.OPENLOGOS_TEST_RESULTS_RESET ?? null,
}) + '\\n');
const result = spawnSync(process.execPath, [jestBin, ...args], { stdio: 'inherit' });
process.exit(result.status ?? 1);
`;

export function createJestOutside(): JestOutside {
  const dir = tempDir('ol-jest-out-');
  const recorder = join(dir, 'recorder.cjs');
  writeFileSync(recorder, RECORDER);
  const outside: Outside = { dir, sentinels: join(dir, 'sentinels'), launches: join(dir, 'unused.jsonl'), recorder };
  mkdirSync(outside.sentinels);
  return { dir, calls: join(dir, 'calls.log'), launches: join(dir, 'launches.jsonl'), recorder, outside };
}

/** 记录型原测试命令：记下参数与两个环境变量，再以相同参数转交项目里的 jest。 */
export function recordingJestCommand(o: JestOutside): string[] {
  return [process.execPath, o.recorder, o.launches, 'node_modules/jest/bin/jest.js'];
}

export interface JestLaunch { args: string[]; selected: string | null; reset: string | null }
export function jestLaunches(o: JestOutside): JestLaunch[] {
  if (!existsSync(o.launches)) return [];
  return readFileSync(o.launches, 'utf-8').split('\n').filter(Boolean).map(line => JSON.parse(line) as JestLaunch);
}
export function calls(o: JestOutside): string[] {
  return existsSync(o.calls) ? readFileSync(o.calls, 'utf-8').split('\n').filter(Boolean) : [];
}
export function resetJestRecords(o: JestOutside): void {
  rmSync(o.calls, { force: true });
  rmSync(o.launches, { force: true });
}

const testBody = (id: string) => `() => { rec(${JSON.stringify(id)}); reportResult(${JSON.stringify(id)}, 'pass'); }`;
const HEADER = `const fs = require('node:fs');
const { reportResult } = require('./helpers/reporter.js');
const rec = s => fs.appendFileSync(process.env.JP_CALLS, s + '\\n');
`;

/** 夹具 JP 的测试文件（UT-S13-458 起的约定）。 */
export const JP_FILES: Record<string, string> = {
  'tests/a.test.js': `${HEADER}
describe('UT-S01-01 分组', () => {
  beforeAll(() => rec('beforeAll-UT-S01-01 分组'));
  test('UT-S01-01 first', ${testBody('UT-S01-01')});
  test('UT-S01-02 second', ${testBody('UT-S01-02')});
});
describe('group2', () => {
  beforeAll(() => rec('beforeAll-group2'));
  test('UT-S01-03 third', ${testBody('UT-S01-03')});
  test.each([1, 2])('UT-S01-04 each %s', ${testBody('UT-S01-04')});
});
test('no id test', () => rec('noid'));
test.concurrent('UT-S01-05 concurrent', async () => { rec('UT-S01-05'); reportResult('UT-S01-05', 'pass'); });
`,
  'tests/b.test.js': `${HEADER}
rec('load-b');
test('UT-S02-01 b', ${testBody('UT-S02-01')});
`,
  'ignored/c.test.js': `${HEADER}
rec('load-c');
test('UT-S03-01 c', ${testBody('UT-S03-01')});
`,
  'tests/env-wrapped.test.js': `/**
 * @jest-environment ./scripts/openlogos-jest-environment.cjs
 */
${HEADER}
describe('w1', () => {
  beforeAll(() => rec('beforeAll-w1'));
  test('UT-S07-01 wrapped one', ${testBody('UT-S07-01')});
});
describe('w2', () => {
  beforeAll(() => rec('beforeAll-w2'));
  test('UT-S07-02 wrapped two', ${testBody('UT-S07-02')});
});
`,
};

/** 不带额外文件时，全量执行会出现在调用记录里的全部用例编号（含 test.each 的两行、无编号用例与模块加载记录）。 */
export const JP_FULL_CALLS = [
  'beforeAll-UT-S01-01 分组', 'UT-S01-01', 'UT-S01-02', 'beforeAll-group2', 'UT-S01-03', 'UT-S01-04', 'UT-S01-04', 'noid',
  'UT-S01-05', 'load-b', 'UT-S02-01', 'beforeAll-w1', 'UT-S07-01', 'beforeAll-w2', 'UT-S07-02',
];

export interface JestProject { root: string; out: JestOutside }

/**
 * 建立夹具 JP：`sourceRoots.test` 为 tests 与 ignored；jest 配置的测试环境指向模板环境，`testPathIgnorePatterns` 含 /ignored/；
 * node_modules 只按包链接所选版本的 jest 与 jest-environment-node（jest 自己的依赖从真实位置解析）。
 */
export function createJestProject(options: { version?: JestVersion; baseDir?: string; extraFiles?: Record<string, string>; entry?: Partial<Parameters<typeof jestEntry>[0]> } = {}): JestProject {
  const version = options.version ?? 30;
  const out = createJestOutside();
  const root = options.baseDir
    ? realpathSync(execFileSync('mktemp', ['-d', join(options.baseDir, 'jp-XXXXXX')], { encoding: 'utf8' }).trim())
    : tempDir('ol-jest-proj-');
  put(root, 'logos/logos.config.json', `${JSON.stringify({ name: 'jp', sourceRoots: { test: ['tests', 'ignored'] } }, null, 2)}\n`);
  put(root, 'jest.config.cjs', `module.exports = {
  testEnvironment: '<rootDir>/scripts/openlogos-jest-environment.cjs',
  testPathIgnorePatterns: ['/node_modules/', '/ignored/'],
  cacheDirectory: ${JSON.stringify(join(out.dir, 'jest-cache'))},
};
`);
  put(root, 'scripts/openlogos-jest-environment.cjs', JEST_TEMPLATES.environment());
  put(root, 'scripts/run-tests.mjs', jestEntry({ baseCommand: recordingJestCommand(out), ...options.entry }));
  put(root, 'tests/helpers/reporter.js', jsReporter());
  for (const [rel, content] of Object.entries({ ...JP_FILES, ...(options.extraFiles ?? {}) })) put(root, rel, content);
  const packages = JEST_PACKAGES[version];
  for (const [name, source] of [['jest', packages.jest], ['jest-environment-node', packages.environment]] as const) {
    const target = join(root, 'node_modules', name);
    mkdirSync(join(root, 'node_modules'), { recursive: true });
    symlinkSync(join(CLI_ROOT, 'node_modules', source), target, 'dir');
  }
  return { root, out };
}

/** 直接以 jest 运行（不经入口）。 */
export function runJestDirect(p: JestProject, env: { eligible?: string; selected?: string; args?: string[] }): { status: number | null; output: string } {
  const extra: Record<string, string> = { JP_CALLS: p.out.calls };
  if (env.selected !== undefined) extra.OPENLOGOS_SELECTED_TEST_FILES = env.selected;
  const r = spawnSync(process.execPath, [join(p.root, 'node_modules', 'jest', 'bin', 'jest.js'), ...(env.args ?? [])], {
    cwd: p.root, encoding: 'utf8', env: entryEnv({ eligible: env.eligible, extra }), timeout: 180_000,
  });
  return { status: r.status, output: `${r.stdout}${r.stderr}` };
}

/**
 * PATH 上的假 openlogos：`select-tests` 一律报告已收窄并给出 `files`（不读项目）。
 * 用于构造超过系统启动上限（E2BIG）的收窄负载。
 */
export function fakeSelectShim(dir: string, files: string[]): string {
  const shim = join(dir, 'fake-select-shim');
  mkdirSync(shim, { recursive: true });
  const payload = join(dir, 'fake-select-files.json');
  writeFileSync(payload, JSON.stringify(files));
  const script = join(shim, 'fake-select.cjs');
  writeFileSync(script, `const fs = require('node:fs');\nconst files = JSON.parse(fs.readFileSync(${JSON.stringify(payload)}, 'utf8'));\nprocess.stdout.write(JSON.stringify({ data: { narrowed: true, files } }) + '\\n');\n`);
  writeFileSync(join(shim, 'openlogos'), `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(script)} "$@"\n`, { mode: 0o755 });
  return shim;
}

/** 经入口运行；`shim` 决定 PATH 上的 openlogos（缺省为转发到本仓构建产物的 real），`shimDir` 直接给出 PATH 最前的目录。 */
export function runJestEntry(p: JestProject, options: { eligible?: string; shim?: ShimKind; shimDir?: string; cwd?: string } = {}): { status: number | null; output: string } {
  const shimDir = options.shimDir ?? openlogosShim(p.out.outside, options.shim ?? 'real').dir;
  const r = spawnSync(process.execPath, ['scripts/run-tests.mjs'], {
    cwd: options.cwd ?? p.root, encoding: 'utf8', timeout: 240_000,
    env: entryEnv({ eligible: options.eligible, shimDir, extra: { JP_CALLS: p.out.calls } }),
  });
  return { status: r.status, output: `${r.stdout}${r.stderr}` };
}

/** 结果文件中的编号（按写入顺序）；文件不存在返回 null。 */
export function resultIds(root: string): string[] | null {
  const path = join(root, RESULTS);
  if (!existsSync(path)) return null;
  return readFileSync(path, 'utf-8').split('\n').filter(Boolean).map(line => (JSON.parse(line) as { id: string }).id);
}

/** 临时目录所在文件系统是否区分大小写。 */
export function tmpIsCaseSensitive(): boolean {
  const dir = tempDir('ol-case-');
  writeFileSync(join(dir, 'a'), '');
  return !existsSync(join(dir, 'A'));
}

/**
 * 区分大小写的一次性卷：临时目录本身区分大小写时直接用它；否则在 macOS 上用 hdiutil 建立并挂载一个
 * 区分大小写的 APFS 映像。返回挂载点与清理函数；都不可用时返回 null。
 */
export function caseSensitiveVolume(): { dir: string; cleanup: () => void } | null {
  if (tmpIsCaseSensitive()) {
    const dir = tempDir('ol-cs-');
    return { dir, cleanup: () => {} };
  }
  if (process.platform !== 'darwin') return null;
  const base = tempDir('ol-cs-img-');
  const image = join(base, 'cs.dmg');
  const mount = join(base, 'mnt');
  mkdirSync(mount);
  const created = spawnSync('hdiutil', ['create', '-size', '40m', '-fs', 'Case-sensitive APFS', '-volname', 'olcs', image], { encoding: 'utf8' });
  if (created.status !== 0) return null;
  const attached = spawnSync('hdiutil', ['attach', image, '-mountpoint', mount, '-nobrowse'], { encoding: 'utf8' });
  if (attached.status !== 0) return null;
  return { dir: mount, cleanup: () => { spawnSync('hdiutil', ['detach', mount, '-force'], { encoding: 'utf8' }); } };
}

/** 本机能否建立区分大小写的卷（模块加载时判定，供平台限定用例使用）。 */
export function caseSensitiveVolumeAvailable(): boolean {
  if (process.platform !== 'darwin') {
    const dir = join(tmpdir(), `ol-case-probe-${process.pid}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'a'), '');
    const sensitive = !existsSync(join(dir, 'A'));
    rmSync(dir, { recursive: true, force: true });
    return sensitive;
  }
  return spawnSync('hdiutil', ['help'], { encoding: 'utf8' }).status === 0 || existsSync('/usr/bin/hdiutil');
}
