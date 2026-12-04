/**
 * S13 按清单选文件：jest（test-runners-jest-junit，切片 1）。
 *
 * 覆盖 UT-S13-458～UT-S13-462、ST-S13-94，对应场景「S13 按清单选文件：jest 与 JUnit」Step 1～10、
 * EX-13.186、EX-13.187、EX-13.192、EX-13.193，功能规格 §2.122.2～§2.122.4，需求 AC-TEST-RUNNERS-01～03、11。
 * 夹具 JP 见 select-tests-jest-fixture.ts：jest 入口、jest 测试环境与 TypeScript reporter 都取自本仓
 * spec/test-results.md 的代码块原文；jest 30 与 jest 27 都取自本仓 cli 的开发依赖。入口经 PATH 上的转发脚本
 * 调用本仓构建的 `openlogos select-tests`，不使用全局安装的 CLI。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S13）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { existsSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanupTempDirs, put, tempDir } from './select-tests-entry-fixture.js';
import {
  JP_FULL_CALLS, calls, caseSensitiveVolume, fakeSelectShim, caseSensitiveVolumeAvailable, createJestProject, jestEntry, jestLaunches,
  recordingJestCommand, resetJestRecords, resultIds, runJestDirect, runJestEntry, type JestProject,
} from './select-tests-jest-fixture.js';
import { itOnPlatform } from './platform-skip.js';

vi.setConfig({ testTimeout: 600_000 });

afterEach(() => cleanupTempDirs());

const sorted = (list: string[]) => [...list].sort();
/** 调用记录（排序后比较：jest 按文件并行执行，文件之间的顺序不定）。 */
const callsOf = (p: JestProject) => sorted(calls(p.out));

describe('S13 按清单选文件：jest — 单元测试', () => {
  it('UT-S13-458: jest 测试环境按叶用例本名筛选（jest 27 与 jest 30）', () => {
    const outcomes: Record<number, Record<string, string[]>> = {};
    for (const version of [30, 27] as const) {
      const p = createJestProject({ version });
      // 夹具确实使用所选版本的 jest（jest 27 的测试环境模块直接导出构造函数）
      const v = runJestDirect(p, { args: ['--version'] });
      expect(v.output.trim(), `jest ${version}`).toMatch(new RegExp(`^${version}\\.`));
      const run = (eligible: string | undefined, files: string[]) => {
        resetJestRecords(p.out);
        const r = runJestDirect(p, { eligible, selected: eligible === undefined ? undefined : JSON.stringify(files), args: ['--runTestsByPath', ...files] });
        expect(r.status, `jest ${version}\n${r.output}`).toBe(0);
        return callsOf(p);
      };
      outcomes[version] = {
        one: run('["UT-S01-02"]', ['tests/a.test.js']),
        groupName: run('["UT-S01-01"]', ['tests/a.test.js']),
        each: run('["UT-S01-04"]', ['tests/a.test.js']),
        wrapped: run('["UT-S07-01"]', ['tests/env-wrapped.test.js']),
        concurrent: run('["UT-S01-05"]', ['tests/a.test.js']),
        none: run(undefined, ['tests/a.test.js', 'tests/b.test.js', 'tests/env-wrapped.test.js']),
      };
      const o = outcomes[version];
      // ① 只执行 UT-S01-02；group2 的 beforeAll、UT-S01-01、UT-S01-03、无编号用例都未执行
      expect(o.one, `jest ${version}`).toEqual(sorted(['beforeAll-UT-S01-01 分组', 'UT-S01-02']));
      // ② 分组名带编号不连带 UT-S01-02
      expect(o.groupName, `jest ${version}`).toEqual(sorted(['beforeAll-UT-S01-01 分组', 'UT-S01-01']));
      // ③ test.each 的两行各执行一次；「UT-S01-01 分组」整组跳过，其 beforeAll 未执行
      expect(o.each, `jest ${version}`).toEqual(sorted(['beforeAll-group2', 'UT-S01-04', 'UT-S01-04']));
      // ④ 文件头 @jest-environment 指向模板环境：同样筛选，w2 与其 beforeAll 零次
      expect(o.wrapped, `jest ${version}`).toEqual(sorted(['beforeAll-w1', 'UT-S07-01']));
      // ⑤ 清单内的 test.concurrent 照常执行一次；①～③ 中它在清单外，回调一次也没有执行（jest 27 登记时即启动并发回调）
      expect(o.concurrent, `jest ${version}`).toEqual(['UT-S01-05']);
      for (const arm of ['one', 'groupName', 'each'] as const) expect(o[arm], `jest ${version} ${arm}`).not.toContain('UT-S01-05');
      // 不设置清单：全部用例执行
      expect(o.none, `jest ${version}`).toEqual(sorted(JP_FULL_CALLS));
    }
    // 两个 jest 版本的调用记录相同
    expect(outcomes[27]).toEqual(outcomes[30]);
  });

  it('UT-S13-459: jest 测试环境只在已收窄时筛选', () => {
    const p = createJestProject();
    const files = ['tests/a.test.js'];
    const expected = sorted(JP_FULL_CALLS.filter(c => !['load-b', 'UT-S02-01', 'beforeAll-w1', 'UT-S07-01', 'beforeAll-w2', 'UT-S07-02'].includes(c)));
    const arms: Array<[string, { eligible: string; selected?: string }]> = [
      ['① 不设置 OPENLOGOS_SELECTED_TEST_FILES', { eligible: '["UT-S01-02"]' }],
      ['② 清单为非法 JSON', { eligible: '[UT-S01-02', selected: JSON.stringify(files) }],
      ['③ 清单含空字符串元素', { eligible: '["UT-S01-02",""]', selected: JSON.stringify(files) }],
    ];
    for (const [name, env] of arms) {
      resetJestRecords(p.out);
      const r = runJestDirect(p, { ...env, args: ['--runTestsByPath', ...files] });
      expect(r.status, `${name}\n${r.output}`).toBe(0);
      expect(callsOf(p), name).toEqual(expected);
    }
  });

  it('UT-S13-460: jest 入口按三种清单行事', () => {
    const p = createJestProject();
    const narrowedCalls = sorted(['beforeAll-UT-S01-01 分组', 'UT-S01-02']);
    const full = (label: string, r: { status: number | null; output: string }) => {
      expect(r.status, `${label}\n${r.output}`).toBe(0);
      expect(callsOf(p), label).toEqual(sorted(JP_FULL_CALLS));
      const launches = jestLaunches(p.out);
      expect(launches, label).toHaveLength(1);
      expect(launches[0].args, label).not.toContain('--runTestsByPath');
      expect(launches[0].selected, label).toBeNull();
      expect(launches[0].reset, label).toBe('1');
    };
    // ① 不设置清单
    resetJestRecords(p.out);
    full('① 不设置清单', runJestEntry(p));
    // ② 空清单：jest 未启动，结果文件为零行，退出码 0
    resetJestRecords(p.out);
    put(p.root, 'logos/resources/verify/test-results.jsonl', '{"id":"UT-OLD-1","status":"pass"}\n');
    const empty = runJestEntry(p, { eligible: '[]' });
    expect(empty.status, empty.output).toBe(0);
    expect(jestLaunches(p.out)).toEqual([]);
    expect(resultIds(p.root)).toEqual([]);
    // ③ 找得全：只加载 tests/a.test.js（load-b 未出现），只执行 UT-S01-02
    resetJestRecords(p.out);
    const narrowed = runJestEntry(p, { eligible: '["UT-S01-02"]' });
    expect(narrowed.status, narrowed.output).toBe(0);
    expect(callsOf(p)).toEqual(narrowedCalls);
    const l3 = jestLaunches(p.out);
    expect(l3).toHaveLength(1);
    expect(l3[0].args).toEqual(['--runTestsByPath', realpathSync(join(p.root, 'tests/a.test.js'))]);
    expect(l3[0].selected).toBe(JSON.stringify(['tests/a.test.js']));
    expect(l3[0].reset).toBe('1');
    expect(resultIds(p.root)).toEqual(['UT-S01-02']);
    // ④ 找不到编号；⑤ openlogos 以非零退出：执行原测试命令
    resetJestRecords(p.out);
    full('④ 找不到编号', runJestEntry(p, { eligible: '["UT-S09-99"]' }));
    resetJestRecords(p.out);
    full('⑤ 命令非零退出', runJestEntry(p, { eligible: '["UT-S01-02"]', shim: 'exit-2' }));
    // ⑥⑦ 完整负载：参数中的路径（各加 1）+ 环境变量中的文件列表
    const pathPart = realpathSync(join(p.root, 'tests/a.test.js')).length + 1;
    const envPart = JSON.stringify(['tests/a.test.js']).length;
    const payload = pathPart + envPart;
    const over = payload - 1;
    expect(pathPart).toBeLessThan(over);
    expect(envPart).toBeLessThan(over);
    put(p.root, 'scripts/run-tests.mjs', jestEntry({ baseCommand: recordingJestCommand(p.out), lengthLimit: over }));
    resetJestRecords(p.out);
    full('⑥ 各自低于上限、合计超过上限', runJestEntry(p, { eligible: '["UT-S01-02"]' }));
    put(p.root, 'scripts/run-tests.mjs', jestEntry({ baseCommand: recordingJestCommand(p.out), lengthLimit: payload }));
    resetJestRecords(p.out);
    const atLimit = runJestEntry(p, { eligible: '["UT-S01-02"]' });
    expect(atLimit.status, atLimit.output).toBe(0);
    expect(callsOf(p), '⑦ 合计不超过上限').toEqual(narrowedCalls);
    // ⑧ 负载低于入口的字符上限、但收窄的启动被系统以 E2BIG 拒绝（macOS 总长 1 MiB、Linux 单个字符串 128 KiB）：
    //    去掉新增负载，执行一次原测试命令。被拒的那次启动从未运行记录型程序，因此启动记录只有回退的一次
    if (process.platform !== 'win32') {
      const bulk = Array.from({ length: 4000 }, (_, i) => `bulk/${String(i).padStart(5, '0')}-${'x'.repeat(150)}.txt`);
      for (const rel of bulk) put(p.root, rel, '');
      put(p.root, 'scripts/run-tests.mjs', jestEntry({ baseCommand: recordingJestCommand(p.out), lengthLimit: 100_000_000 }));
      resetJestRecords(p.out);
      const rejected = runJestEntry(p, { eligible: '["UT-S01-02"]', shimDir: fakeSelectShim(p.out.dir, bulk) });
      expect(rejected.status, `⑧ E2BIG 后回退\n${rejected.output}`).toBe(0);
      const fallback = jestLaunches(p.out);
      expect(fallback, '⑧').toHaveLength(1);
      expect(fallback[0].args, '⑧').not.toContain('--runTestsByPath');
      expect(fallback[0].selected, '⑧').toBeNull();
      expect(callsOf(p), '⑧').toEqual(sorted(JP_FULL_CALLS));
    }
  });

  it('UT-S13-461: jest 入口不越出 jest 的发现范围', () => {
    const p = createJestProject();
    const r = runJestEntry(p, { eligible: '["UT-S03-01"]' });
    const launches = jestLaunches(p.out);
    // select-tests 选中了被忽略目录中的文件，入口以 --runTestsByPath 交出它
    expect(launches).toHaveLength(1);
    expect(launches[0].args).toEqual(['--runTestsByPath', realpathSync(join(p.root, 'ignored/c.test.js'))]);
    // jest 按 testPathIgnorePatterns 不加载它：UT-S03-01 未执行，入口以 jest 的非零退出码退出
    expect(calls(p.out)).not.toContain('load-c');
    expect(calls(p.out)).not.toContain('UT-S03-01');
    expect(r.status, r.output).not.toBe(0);
  });

  itOnPlatform(caseSensitiveVolumeAvailable(), 'requires a case-sensitive volume (tmp case-sensitive, or macOS hdiutil)',
    'UT-S13-462: jest 入口以 --runTestsByPath 交付真实路径', () => {
      const extra = {
        'tests/a.test.js.bak.test.js': "const fs = require('node:fs');\nfs.appendFileSync(process.env.JP_CALLS, 'load-bak\\n');\ntest('UT-S01-09 bak', () => {});\n",
        'other/tests/a.test.js': "const fs = require('node:fs');\nfs.appendFileSync(process.env.JP_CALLS, 'load-other\\n');\ntest('UT-S01-08 other', () => {});\n",
      };
      // ① 项目目录经符号链接访问
      const p = createJestProject({ extraFiles: extra });
      const link = join(tempDir('ol-jest-link-'), 'project');
      symlinkSync(p.root, link, 'dir');
      const r = runJestEntry(p, { eligible: '["UT-S01-02"]', cwd: link });
      expect(r.status, r.output).toBe(0);
      expect(jestLaunches(p.out)[0].args).toEqual(['--runTestsByPath', realpathSync(join(p.root, 'tests/a.test.js'))]);
      expect(calls(p.out)).not.toContain('load-bak');
      expect(calls(p.out)).not.toContain('load-other');
      expect(callsOf(p)).toEqual(sorted(['beforeAll-UT-S01-01 分组', 'UT-S01-02']));
      // ② 区分大小写的卷上，同目录另有仅大小写不同的 tests/A.test.js
      const volume = caseSensitiveVolume();
      expect(volume, '无法建立区分大小写的卷').not.toBeNull();
      try {
        writeFileSync(join(volume!.dir, 'probe'), '');
        expect(existsSync(join(volume!.dir, 'PROBE')), '卷须区分大小写').toBe(false);
        const q = createJestProject({
          baseDir: volume!.dir,
          extraFiles: { 'tests/A.test.js': "const fs = require('node:fs');\nfs.appendFileSync(process.env.JP_CALLS, 'load-A\\n');\ntest('UT-S05-01 upper', () => {});\n" },
        });
        const rq = runJestEntry(q, { eligible: '["UT-S01-02"]' });
        expect(rq.status, rq.output).toBe(0);
        expect(jestLaunches(q.out)[0].args).toEqual(['--runTestsByPath', realpathSync(join(q.root, 'tests/a.test.js'))]);
        expect(calls(q.out)).not.toContain('load-A');
        expect(callsOf(q)).toEqual(sorted(['beforeAll-UT-S01-01 分组', 'UT-S01-02']));
      } finally {
        volume!.cleanup();
      }
    });
});

describe('S13 按清单选文件：jest — 场景测试', () => {
  it('ST-S13-94: 端到端：jest 项目按清单收窄', () => {
    const p = createJestProject();
    // ① 单选 UT-S01-02
    const one = runJestEntry(p, { eligible: '["UT-S01-02"]' });
    expect(one.status, one.output).toBe(0);
    expect(callsOf(p)).toEqual(sorted(['beforeAll-UT-S01-01 分组', 'UT-S01-02']));
    expect(resultIds(p.root)).toEqual(['UT-S01-02']);
    // ② 两个文件中的两个编号
    resetJestRecords(p.out);
    const two = runJestEntry(p, { eligible: '["UT-S01-04","UT-S02-01"]' });
    expect(two.status, two.output).toBe(0);
    expect(callsOf(p)).toEqual(sorted(['beforeAll-group2', 'UT-S01-04', 'UT-S01-04', 'load-b', 'UT-S02-01']));
    expect(sorted(resultIds(p.root) ?? [])).toEqual(sorted(['UT-S01-04', 'UT-S01-04', 'UT-S02-01']));
    // ③ 空清单
    resetJestRecords(p.out);
    const empty = runJestEntry(p, { eligible: '[]' });
    expect(empty.status, empty.output).toBe(0);
    expect(calls(p.out)).toEqual([]);
    expect(resultIds(p.root)).toEqual([]);
    writeFileSync(join(p.out.dir, 'done'), '');
  });
});
