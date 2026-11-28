/**
 * S13 按清单选测试文件（select-eligible-test-files，切片 1）：只读命令 `openlogos select-tests`。
 * 覆盖 UT-S13-327～UT-S13-342
 * （与 logos/resources/test/core-S13-test-cases.md「S13 按清单选测试文件测试（select-eligible-test-files）」对齐；
 * 功能规格 §2.112.1～§2.112.6，spec/cli-json-output.md「`openlogos select-tests --format json`」）。
 *
 * 全部用例执行构建后的 cli/dist/index.js；清单一律经子进程的 OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS 给出
 * （含非法、缺省与空数组）。夹具 SP 建在一次性目录中，用例结束即删除。
 * 原因代码、文件列表与编号列表为精确比较；`detail` 不作断言。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S13）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { itOnPlatform } from './platform-skip.js';

vi.setConfig({ testTimeout: 60_000 });

const CLI = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'dist', 'index.js');
const ELIGIBLE_ENV = 'OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS';
const TS = ['--include', '*.test.ts'];
const JSON_FMT = ['--format', 'json'];

interface Data {
  narrowed: boolean;
  reason: string | null;
  detail: string | null;
  eligible_ids: string[] | null;
  files: string[];
  missing_ids: string[];
}

interface Run {
  status: number | null;
  stdout: string;
  stderr: string;
}

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    try { chmodRecursive(dir); } catch { /* 尽力恢复权限 */ }
    rmSync(dir, { recursive: true, force: true });
  }
});

function chmodRecursive(dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) chmodRecursive(full);
    else chmodSync(full, 0o644);
  }
}

function tempDir(prefix: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  tempDirs.push(dir);
  return dir;
}

/** 夹具 SP：一次性 OpenLogos 项目；`files` 为相对项目根的路径 → 内容。`testRoots` 为 null 时配置中不写 sourceRoots。 */
function project(files: Record<string, string>, testRoots: string[] | null = ['tests']): string {
  const root = tempDir('ol-select-tests-');
  mkdirSync(join(root, 'logos'), { recursive: true });
  const config: Record<string, unknown> = { name: 'sp', locale: 'zh' };
  if (testRoots !== null) config.sourceRoots = { src: ['src'], test: testRoots };
  writeFileSync(join(root, 'logos', 'logos.config.json'), JSON.stringify(config, null, 2));
  for (const [rel, content] of Object.entries(files)) write(root, rel, content);
  return root;
}

function write(root: string, rel: string, content: string): void {
  const full = join(root, rel);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

/** 执行构建后的命令。`eligible` 为 undefined 时从子进程环境中删除清单变量。 */
function run(cwd: string, args: string[], eligible: string | undefined, extraEnv: Record<string, string> = {}): Run {
  const env: NodeJS.ProcessEnv = { ...process.env, ...extraEnv };
  delete env[ELIGIBLE_ENV];
  if (eligible !== undefined) env[ELIGIBLE_ENV] = eligible;
  const res = spawnSync(process.execPath, [CLI, 'select-tests', ...args], { cwd, env, encoding: 'utf-8' });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

/** 标准输出只有一行 JSON，可整体解析。 */
function dataOf(res: Run): Data {
  expect(res.status).toBe(0);
  const text = res.stdout.trim();
  expect(text.split('\n')).toHaveLength(1);
  const envelope = JSON.parse(text) as { command: string; version: string; timestamp: string; data: Data };
  expect(envelope.command).toBe('select-tests');
  expect(Object.keys(envelope.data).sort()).toEqual(['detail', 'eligible_ids', 'files', 'missing_ids', 'narrowed', 'reason']);
  return envelope.data;
}

const ids = (...list: string[]): string => JSON.stringify(list);

/** 整个目录树的快照：相对路径 → 内容摘要与修改时间。 */
function snapshot(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      const rel = full.slice(root.length + 1);
      if (entry.isDirectory()) {
        out[`${rel}/`] = `dir:${statSync(full).mtimeMs}`;
        walk(full);
      } else {
        out[rel] = `${createHash('sha256').update(readFileSync(full)).digest('hex')}:${statSync(full).mtimeMs}`;
      }
    }
  };
  walk(root);
  return out;
}

const NOT_ROOT = typeof process.getuid === 'function' && process.getuid() !== 0;
const CAN_DROP_READ = process.platform !== 'win32' && NOT_ROOT;
const CAN_SYMLINK = (() => {
  const dir = mkdtempSync(join(tmpdir(), 'ol-select-tests-probe-'));
  try {
    mkdirSync(join(dir, 'target'));
    symlinkSync(join(dir, 'target'), join(dir, 'link'), 'dir');
    return true;
  } catch {
    return false;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
})();

describe('S13 按清单选测试文件（select-eligible-test-files）', () => {
  it('UT-S13-327: 按完整字面量匹配，输出恰好覆盖清单的文件', () => {
    const root = project({
      'tests/a.test.ts': "it('UT-X01-1: a', () => {});\n",
      'tests/b.test.ts': "it('UT-X01-12: b', () => {});\n",
      'tests/c.test.ts': "it('UT-X01-2: c', () => {});\n",
      'tests/d.test.ts': "// xUT-X01-1 UT-X01-1-b UT-X01-1_c\nit('none', () => {});\n",
    });

    const one = dataOf(run(root, [...TS, ...JSON_FMT], ids('UT-X01-1')));
    expect(one.narrowed).toBe(true);
    expect(one.reason).toBeNull();
    expect(one.detail).toBeNull();
    expect(one.files).toEqual(['tests/a.test.ts']);
    expect(one.missing_ids).toEqual([]);

    const two = dataOf(run(root, [...TS, ...JSON_FMT], ids('UT-X01-1', 'UT-X01-2', 'UT-X01-1')));
    expect(two.narrowed).toBe(true);
    expect(two.files).toEqual(['tests/a.test.ts', 'tests/c.test.ts']);
    expect(two.eligible_ids).toEqual(['UT-X01-1', 'UT-X01-2']);
  });

  it('UT-S13-328: 识别 Python 命名约定的下划线写法及其边界', () => {
    const root = project({
      'tests/test_a.py': 'def test_UT_S01_01_detect_project_name():\n    assert True\n',
      'tests/test_b.py': 'def test_UT_S01_02_other():\n    assert True\n',
      'tests/test_c.py': 'xUT_S01_01 = 1\nUT_S01_012 = 2\n',
    });
    const py = ['--include', 'test_*.py', ...JSON_FMT];

    const found = dataOf(run(root, py, ids('UT-S01-01')));
    expect(found.narrowed).toBe(true);
    expect(found.files).toEqual(['tests/test_a.py']);

    const missing = dataOf(run(root, py, ids('UT-S01-03')));
    expect(missing.narrowed).toBe(false);
    expect(missing.reason).toBe('ids_not_found');
    expect(missing.missing_ids).toEqual(['UT-S01-03']);
  });

  it('UT-S13-329: 多个测试目录与 --include / --exclude', () => {
    const root = project({
      'tests/a.test.ts': "it('UT-X01-1: a', () => {});\n",
      'e2e/b.spec.ts': "it('UT-X01-1: b', () => {});\n",
      'tests/a.manual.test.ts': "it('UT-X01-1: manual', () => {});\n",
      'tests/sub/c.test.ts': "it('UT-X01-2: c', () => {});\n",
    }, ['tests', 'e2e']);

    const both = dataOf(run(root, [
      '--include', '*.test.ts', '--include', '*.spec.ts', '--exclude', '*.manual.test.ts', ...JSON_FMT,
    ], ids('UT-X01-1')));
    expect(both.files).toEqual(['e2e/b.spec.ts', 'tests/a.test.ts']);

    const noExclude = dataOf(run(root, [...TS, ...JSON_FMT], ids('UT-X01-1')));
    expect(noExclude.files).toEqual(['tests/a.manual.test.ts', 'tests/a.test.ts']);

    const byPath = dataOf(run(root, ['--include', 'tests/sub/**', ...JSON_FMT], ids('UT-X01-2')));
    expect(byPath.files).toEqual(['tests/sub/c.test.ts']);
  });

  it('UT-S13-330: 快照与夹具含同一编号时只输出测试文件', () => {
    const root = project({
      'tests/a.test.ts': "it('UT-X01-1: a', () => {});\n",
      'tests/__snapshots__/a.test.ts.snap': 'exports[`UT-X01-1: a 1`] = `"x"`;\n',
      'tests/fixtures/baseline.json': '{"id":"UT-X01-1"}\n',
    });
    const data = dataOf(run(root, [...TS, ...JSON_FMT], ids('UT-X01-1')));
    expect(data.narrowed).toBe(true);
    expect(data.files).toEqual(['tests/a.test.ts']);
  });

  it('UT-S13-331: 没有给 --include 时不收窄', () => {
    const root = project({ 'tests/a.test.ts': "it('UT-X01-1: a', () => {});\n" });
    const data = dataOf(run(root, [...JSON_FMT], ids('UT-X01-1')));
    expect(data.narrowed).toBe(false);
    expect(data.reason).toBe('include_missing');
    expect(data.files).toEqual([]);
    expect(data.eligible_ids).toEqual(['UT-X01-1']);
  });

  it('UT-S13-332: 没有清单的各种形态都不收窄', () => {
    const root = project({ 'tests/a.test.ts': "it('UT-X01-1: a', () => {});\n" });
    const forms: Array<string | undefined> = [
      undefined, '', 'not json', '{"a":1}', '"UT-X01-1"', '["UT-X01-1",1]', '["UT-X01-1",""]',
    ];
    for (const form of forms) {
      const data = dataOf(run(root, [...TS, ...JSON_FMT], form));
      expect(data, `清单形态 ${String(form)}`).toMatchObject({
        narrowed: false, reason: 'no_eligible_list', eligible_ids: null, files: [], missing_ids: [],
      });
    }
  });

  it('UT-S13-333: 空清单是已收窄且文件为空，不受其他情形影响', () => {
    const root = project({ 'tests/a.test.ts': "it('UT-X01-1: a', () => {});\n" });
    const outside = tempDir('ol-select-tests-outside-');
    const arms: Array<[string, string[]]> = [
      [root, [...TS, ...JSON_FMT]],
      [root, [...JSON_FMT]],
      [outside, [...TS, ...JSON_FMT]],
    ];
    for (const [cwd, args] of arms) {
      const data = dataOf(run(cwd, args, '[]'));
      expect(data).toEqual({
        narrowed: true, reason: null, detail: null, eligible_ids: [], files: [], missing_ids: [],
      });
    }
  });

  it('UT-S13-334: 清单中有找不到的编号时整体不收窄', () => {
    const root = project({ 'tests/a.test.ts': "it('UT-X01-1: a', () => {});\n" });
    const data = dataOf(run(root, [...TS, ...JSON_FMT], ids('UT-X01-1', 'UT-X01-9', 'UT-X01-8')));
    expect(data.narrowed).toBe(false);
    expect(data.reason).toBe('ids_not_found');
    expect(data.missing_ids).toEqual(['UT-X01-8', 'UT-X01-9']);
    expect(data.files).toEqual([]);
  });

  it('UT-S13-335: 测试目录不可用时不收窄；部分目录不存在时照常查找', () => {
    const file = { 'tests/a.test.ts': "it('UT-X01-1: a', () => {});\n" };
    const notConfigured = project(file, null);
    const allMissing = project(file, ['missing']);
    const partlyMissing = project(file, ['tests', 'missing']);

    for (const root of [notConfigured, allMissing]) {
      const data = dataOf(run(root, [...TS, ...JSON_FMT], ids('UT-X01-1')));
      expect(data.narrowed).toBe(false);
      expect(data.reason).toBe('test_roots_unavailable');
    }
    const data = dataOf(run(partlyMissing, [...TS, ...JSON_FMT], ids('UT-X01-1')));
    expect(data.narrowed).toBe(true);
    expect(data.files).toEqual(['tests/a.test.ts']);
  });

  itOnPlatform(
    CAN_DROP_READ,
    '需要非 root 的 POSIX 文件权限才能制造读不出的文件',
    'UT-S13-336: 候选文件读不出时不收窄',
    () => {
      const root = project({
        'tests/a.test.ts': "it('UT-X01-1: a', () => {});\n",
        'tests/b.test.ts': "it('UT-X01-2: b', () => {});\n",
      });
      chmodSync(join(root, 'tests', 'b.test.ts'), 0o000);
      const data = dataOf(run(root, [...TS, ...JSON_FMT], ids('UT-X01-1')));
      expect(data.narrowed).toBe(false);
      expect(data.reason).toBe('file_unreadable');
      expect(data.files).toEqual([]);

      // 无法检查的测试根不能当作不存在（code-r1 F2）：有效根已命中全部编号，第二个根因父目录不可穿越而拒绝访问
      const twoRoots = project({
        'real/a.test.ts': "it('UT-X01-1: a', () => {});\n",
        'closed/test/b.test.ts': "it('UT-X01-1: same id elsewhere', () => {});\n",
      }, ['real', 'closed/test']);
      chmodSync(join(twoRoots, 'closed'), 0o000);
      try {
        const blocked = dataOf(run(twoRoots, [...TS, ...JSON_FMT], ids('UT-X01-1')));
        expect(blocked.narrowed).toBe(false);
        expect(blocked.reason).toBe('file_unreadable');
        expect(blocked.files).toEqual([]);
        // 只配置这个不可访问的根时同样是读不出，不是「测试目录不可用」
        writeFileSync(join(twoRoots, 'logos', 'logos.config.json'),
          JSON.stringify({ name: 'sp', locale: 'zh', sourceRoots: { src: ['src'], test: ['closed/test'] } }));
        expect(dataOf(run(twoRoots, [...TS, ...JSON_FMT], ids('UT-X01-1'))).reason).toBe('file_unreadable');
      } finally {
        chmodSync(join(twoRoots, 'closed'), 0o755);
      }
    },
  );

  itOnPlatform(
    CAN_SYMLINK,
    '需要平台支持创建符号链接',
    'UT-S13-337: 跳过依赖目录，不跟随符号链接',
    () => {
      const root = project({
        'tests/a.test.ts': "it('UT-X01-1: a', () => {});\n",
        'tests/node_modules/pkg/x.test.ts': "it('UT-X01-1: dep', () => {});\n",
        'tests/.venv/y.test.ts': "it('UT-X01-1: venv', () => {});\n",
      });
      const external = tempDir('ol-select-tests-linked-');
      writeFileSync(join(external, 'z.test.ts'), "it('UT-X01-1: z', () => {});\nit('UT-X01-2: z2', () => {});\n");
      symlinkSync(external, join(root, 'tests', 'linked'), 'dir');

      const found = dataOf(run(root, [...TS, ...JSON_FMT], ids('UT-X01-1')));
      expect(found.files).toEqual(['tests/a.test.ts']);

      const onlyViaLink = dataOf(run(root, [...TS, ...JSON_FMT], ids('UT-X01-2')));
      expect(onlyViaLink.narrowed).toBe(false);
      expect(onlyViaLink.reason).toBe('ids_not_found');

      // 配置为测试根的符号链接同样不跟随（code-r1 F1）：链接本身、链接之下的子目录分别列为测试根
      const target = tempDir('ol-select-tests-root-target-');
      mkdirSync(join(target, 'sub'), { recursive: true });
      writeFileSync(join(target, 'via-link.test.ts'), "it('UT-X01-1: via link', () => {});\nit('UT-X01-3: only via link', () => {});\n");
      writeFileSync(join(target, 'sub', 'deep.test.ts'), "it('UT-X01-1: deep', () => {});\nit('UT-X01-4: only under link', () => {});\n");
      const linkedRoots = project({ 'real/a.test.ts': "it('UT-X01-1: a', () => {});\n" }, ['real', 'linked', 'linked/sub']);
      symlinkSync(target, join(linkedRoots, 'linked'), 'dir');
      const viaRoots = dataOf(run(linkedRoots, [...TS, ...JSON_FMT], ids('UT-X01-1')));
      expect(viaRoots.narrowed).toBe(true);
      expect(viaRoots.files).toEqual(['real/a.test.ts']);
      // 只有链接目标含请求编号时不会选中该文件
      for (const id of ['UT-X01-3', 'UT-X01-4']) {
        const only = dataOf(run(linkedRoots, [...TS, ...JSON_FMT], ids(id)));
        expect(only.narrowed, id).toBe(false);
        expect(only.reason, id).toBe('ids_not_found');
        expect(only.files, id).toEqual([]);
      }
      // 全部测试根都是链接时没有可用的测试目录
      writeFileSync(join(linkedRoots, 'logos', 'logos.config.json'),
        JSON.stringify({ name: 'sp', locale: 'zh', sourceRoots: { src: ['src'], test: ['linked', 'linked/sub'] } }));
      expect(dataOf(run(linkedRoots, [...TS, ...JSON_FMT], ids('UT-X01-1'))).reason).toBe('test_roots_unavailable');

      // 途中某一段是链接、末级是普通目录（code-r2 F1）：目录名以 `..` 开头的项目内路径，与父级相对路径
      const body = "it('UT-X01-1: behind link', () => {});\n";
      const cases: Array<{ name: string; testRoot: string; place: (base: string) => string }> = [
        // 项目内的合法目录名 `..fixtures` 不是父目录
        { name: '..fixtures/shared/tests', testRoot: '..fixtures/shared/tests', place: base => join(base, '..fixtures') },
        // 父级相对路径：上移一级之后往下的每一段都要检查
        { name: '../shared/pkg/tests', testRoot: '../shared/pkg/tests', place: base => base },
      ];
      for (const item of cases) {
        for (const linked of [true, false]) {
          const base = tempDir('ol-select-tests-mid-');
          const proj = join(base, 'proj');
          mkdirSync(join(proj, 'logos'), { recursive: true });
          writeFileSync(join(proj, 'logos', 'logos.config.json'),
            JSON.stringify({ name: 'sp', locale: 'zh', sourceRoots: { src: ['src'], test: [item.testRoot] } }));
          // `shared` 所在的目录：项目内的 `..fixtures`，或项目的上一级
          const holder = item.testRoot.startsWith('../') ? item.place(base) : item.place(proj);
          const tail = item.testRoot.startsWith('../') ? join('pkg', 'tests') : 'tests';
          mkdirSync(holder, { recursive: true });
          if (linked) {
            // `shared` 是目录链接，末级 tests 在链接目标里是普通目录
            const real = tempDir('ol-select-tests-mid-target-');
            mkdirSync(join(real, tail), { recursive: true });
            writeFileSync(join(real, tail, 'a.test.ts'), body);
            symlinkSync(real, join(holder, 'shared'), 'dir');
          } else {
            // 对照：同样的目录结构，没有链接
            mkdirSync(join(holder, 'shared', tail), { recursive: true });
            writeFileSync(join(holder, 'shared', tail, 'a.test.ts'), body);
          }
          const data = dataOf(run(proj, [...TS, ...JSON_FMT], ids('UT-X01-1')));
          const label = `${item.name} / ${linked ? '途中有链接' : '没有链接'}`;
          if (linked) {
            expect(data.narrowed, label).toBe(false);
            expect(data.reason, label).toBe('test_roots_unavailable');
            expect(data.files, label).toEqual([]);
          } else {
            expect(data.narrowed, label).toBe(true);
            expect(data.files, label).toEqual([`${item.testRoot}/a.test.ts`]);
          }
        }
      }
    },
  );

  it('UT-S13-338: 在子目录中执行：向上找到项目根，路径相对当前目录', () => {
    const root = project({ 'pkg/tests/a.test.ts': "it('UT-X01-1: a', () => {});\n" }, ['pkg/tests']);
    const args = [...TS, ...JSON_FMT];
    expect(dataOf(run(root, args, ids('UT-X01-1'))).files).toEqual(['pkg/tests/a.test.ts']);
    expect(dataOf(run(join(root, 'pkg'), args, ids('UT-X01-1'))).files).toEqual(['tests/a.test.ts']);
    expect(dataOf(run(join(root, 'pkg', 'tests'), args, ids('UT-X01-1'))).files).toEqual(['a.test.ts']);
  });

  it('UT-S13-339: 找不到项目根时不收窄', () => {
    const outside = tempDir('ol-select-tests-outside-');
    const broken = tempDir('ol-select-tests-broken-');
    mkdirSync(join(broken, 'logos'), { recursive: true });
    writeFileSync(join(broken, 'logos', 'logos.config.json'), '{ not json');
    for (const cwd of [outside, broken]) {
      const res = run(cwd, [...TS, ...JSON_FMT], ids('UT-X01-1'));
      const data = dataOf(res);
      expect(data.narrowed).toBe(false);
      expect(data.reason).toBe('project_not_found');
      expect(JSON.parse(res.stdout.trim())).not.toHaveProperty('error');
    }
  });

  it('UT-S13-340: 文本输出、原因的判定顺序与退出码', () => {
    const root = project({
      'tests/a.test.ts': "it('UT-X01-1: a', () => {});\n",
      'tests/b c.test.ts': "it('UT-X01-2: b', () => {});\n",
    });

    const narrowed = run(root, TS, ids('UT-X01-1', 'UT-X01-2'));
    expect(narrowed.status).toBe(0);
    expect(narrowed.stdout).toBe('tests/a.test.ts\ntests/b c.test.ts\n');

    const notFound = run(root, TS, ids('UT-X01-9'));
    expect(notFound.status).toBe(0);
    expect(notFound.stdout).toBe('');
    expect(notFound.stderr.trim()).not.toBe('');

    const empty = run(root, TS, '[]');
    expect(empty.status).toBe(0);
    expect(empty.stdout).toBe('');

    const noListNoInclude = dataOf(run(root, [...JSON_FMT], undefined));
    expect(noListNoInclude.reason).toBe('no_eligible_list');

    const badFormat = run(root, [...TS, '--format', 'xml'], ids('UT-X01-1'));
    expect(badFormat.status).toBe(2);
    expect(badFormat.stdout).toBe('');
  });

  it('UT-S13-341: 没有显式传入清单的参数', () => {
    const root = project({ 'tests/a.test.ts': "it('UT-X01-1: a', () => {});\n" });

    const rejected = run(root, [...TS, '--ids', ids('UT-X01-1'), ...JSON_FMT], undefined);
    expect(rejected.status).toBe(2);
    expect(rejected.stdout).toBe('');

    const help = run(root, ['--help'], undefined);
    expect(help.status).toBe(0);
    const options = [...new Set(help.stdout.match(/--[a-z][a-z-]*/g) ?? [])].sort();
    expect(options).toEqual(['--exclude', '--format', '--include']);
  });

  it('UT-S13-342: 命令只读', () => {
    const root = project({
      'tests/a.test.ts': "it('UT-X01-1: a', () => {});\n",
      'tests/sub/b.test.ts': "it('UT-X01-2: b', () => {});\n",
      'tests/fixtures/data.json': '{"id":"UT-X01-1"}\n',
      'src/index.ts': 'export const x = 1;\n',
    });
    // 子进程的临时目录指向一个空目录：命令若留下临时文件，会出现在这里
    const scratch = tempDir('ol-select-tests-scratch-');
    const env = { TMPDIR: scratch, TEMP: scratch, TMP: scratch };
    const before = snapshot(root);

    const lists: Array<string | undefined> = [ids('UT-X01-1', 'UT-X01-2'), '[]', 'not json', ids('UT-X01-9')];
    for (const list of lists) {
      for (const args of [TS, [...TS, ...JSON_FMT]]) {
        expect(run(root, args, list, env).status).toBe(0);
      }
    }

    expect(snapshot(root)).toEqual(before);
    expect(readdirSync(scratch)).toEqual([]);
  });
});
