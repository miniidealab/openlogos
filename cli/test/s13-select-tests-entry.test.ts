/**
 * S13 按清单选测试文件（select-eligible-test-files，切片 2）：按规范模板写的测试入口。
 * 覆盖 UT-S13-343、UT-S13-344、ST-S13-59、ST-S13-61、ST-S13-63
 * （与 logos/resources/test/core-S13-test-cases.md「S13 按清单选测试文件测试（select-eligible-test-files）」对齐；
 * 功能规格 §2.112.7；经 `openlogos verify` 的 ST-S13-60、62、64 在 s13-select-tests-verify.test.ts）。
 *
 * 入口、vitest 配置函数、runner、配置接法、conftest.py 筛选代码与两份 reporter 都取自 spec/test-results.md 的原文
 * （见 select-tests-entry-fixture.ts）。vitest 用 cli/node_modules 中已安装的版本，保持缺省的按文件隔离；
 * ST-S13-61 真实执行 pytest，解释器的定位方式与验收环境检查 scripts/check-pytest-available.mjs 相同。
 * 判定只读执行哨兵、加载哨兵与启动记录，不从输出文字推断。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S13）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  REPO_ROOT, SELECTED_ENV, TEMPLATES, TSC_BIN,
  bareProject, caseLine, caseOf, cleanupTempDirs, conftest, createOutside, entryEnv, fixtureDependencyProblems, launches, linkNodeModules, nodeEntry,
  openlogosShim, pathWithoutOpenlogos, put, pythonEntry, recordingCommand, resetRecords, results, scaffoldVitestProject,
  seedOldResult, sentinels, tempDir, vitestCommand, vitestConfig, vitestFile,
  type Outside, type ShimKind,
} from './select-tests-entry-fixture.js';

vi.setConfig({ testTimeout: 300_000 });

afterEach(() => cleanupTempDirs());

const ids = (...list: string[]): string => JSON.stringify(list);

interface EntryRun {
  status: number | null;
  stdout: string;
  stderr: string;
}

/** 在项目根执行 Node 入口。 */
function runNodeEntry(root: string, env: NodeJS.ProcessEnv): EntryRun {
  const res = spawnSync(process.execPath, ['scripts/run-tests.mjs'], { cwd: root, env, encoding: 'utf-8', timeout: 240_000 });
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

/** 与验收环境检查同一个函数定位 Python 解释器（要求 pytest 可用）。 */
async function pytestInterpreter(): Promise<string> {
  const mod = await import(pathToFileURL(join(REPO_ROOT, 'scripts', 'check-pytest-available.mjs')).href) as {
    findPytestInterpreter: () => string | null;
  };
  const python = mod.findPytestInterpreter();
  // pytest 不可用时本用例失败，不写跳过：验收环境要求由 verify 预检（check:pytest-available）
  if (python === null) throw new Error('pytest 不可用：python3 / python 都不能执行 -m pytest --version');
  return python;
}

/** 任一可用的 Python 解释器（只执行入口脚本，不需要 pytest）。 */
function anyPython(): string {
  for (const python of ['python3', 'python']) {
    const res = spawnSync(python, ['--version'], { stdio: 'ignore' });
    if (!res.error && res.status === 0) return python;
  }
  throw new Error('找不到 Python 解释器（python3 / python）');
}

describe('S13 按清单选文件的测试入口（select-eligible-test-files）', () => {
  it('UT-S13-343: Node 入口：没有清单、不收窄、命令不可用与内容过长时执行原测试命令', () => {
    const outside = createOutside();
    const root = bareProject();
    put(root, 'tests/a.test.ts', "it('UT-X01-1: a', () => {});\n");
    const baseTail = ['--marker-arg'];
    put(root, 'scripts/run-tests.mjs', nodeEntry({ baseCommand: [...recordingCommand(outside, 'stop'), ...baseTail] }));

    const real = openlogosShim(outside, 'real');
    const marker = openlogosShim(outside, 'marker');
    const nonJson = openlogosShim(outside, 'non-json');
    const exit2 = openlogosShim(outside, 'exit-2');

    // 内容过长：足够多的长路径文件，使要交付的路径数组超过上限
    const long = bareProject();
    put(long, 'scripts/run-tests.mjs', nodeEntry({ baseCommand: [...recordingCommand(outside, 'stop'), ...baseTail] }));
    const manyIds: string[] = [];
    for (let i = 1; i <= 1000; i += 1) {
      const id = `UT-L01-${i}`;
      manyIds.push(id);
      put(long, `tests/${'x'.repeat(200)}-${i}.test.ts`, `it('${id}: long', () => {});\n`);
    }

    const arms: Array<{ name: string; root: string; env: NodeJS.ProcessEnv; noCommand?: boolean }> = [
      { name: '① 变量未设置', root, env: entryEnv({ shimDir: marker.dir }), noCommand: true },
      { name: '② 非法清单', root, env: entryEnv({ eligible: 'not json', shimDir: marker.dir }), noCommand: true },
      { name: '③ PATH 中没有 openlogos', root, env: entryEnv({ eligible: ids('UT-X01-1'), path: pathWithoutOpenlogos(outside) }) },
      { name: '④ 清单中有找不到的编号', root, env: entryEnv({ eligible: ids('UT-X01-9'), shimDir: real.dir }) },
      { name: '⑤ 命令输出非 JSON', root, env: entryEnv({ eligible: ids('UT-X01-1'), shimDir: nonJson.dir }) },
      { name: '⑥ 命令以 2 退出', root, env: entryEnv({ eligible: ids('UT-X01-1'), shimDir: exit2.dir }) },
      { name: '⑦ 内容超过上限', root: long, env: entryEnv({ eligible: JSON.stringify(manyIds), shimDir: real.dir }) },
    ];
    for (const arm of arms) {
      resetRecords(outside);
      seedOldResult(arm.root);
      const run = runNodeEntry(arm.root, arm.env);
      expect(run.status, `${arm.name}: ${run.stderr}`).toBe(0);
      const recorded = launches(outside);
      expect(recorded, arm.name).toHaveLength(1);
      // 入口没有追加任何参数；没有交付选中的文件；结果文件已由入口清空并告知 reporter
      expect(recorded[0].args, arm.name).toEqual(baseTail);
      expect(recorded[0].selected, arm.name).toBeNull();
      expect(recorded[0].reset, arm.name).toBe('1');
      expect(recorded[0].result_lines, arm.name).toBe(0);
      if (arm.noCommand) expect(existsSync(marker.marker), arm.name).toBe(false);
    }
    // 对照：同一个长路径项目在上限之内的清单确实会被收窄（证明第 ⑦ 臂走的是「过长」分支而不是别的回落）
    resetRecords(outside);
    const narrowed = runNodeEntry(long, entryEnv({ eligible: ids('UT-L01-1', 'UT-L01-2'), shimDir: real.dir }));
    expect(narrowed.status).toBe(0);
    expect(JSON.parse(launches(outside)[0].selected ?? 'null')).toHaveLength(2);
  });

  it('UT-S13-344: Node 入口：空清单在调用命令之前处理，命令不可用时照样执行零条', () => {
    const outside = createOutside();
    const python = anyPython();
    const kinds: Array<ShimKind | 'missing'> = ['marker', 'missing', 'exit-2', 'not-narrowed'];

    const nodeRoot = bareProject();
    put(nodeRoot, 'scripts/run-tests.mjs', nodeEntry({ baseCommand: recordingCommand(outside, 'stop') }));
    const pyRoot = bareProject();
    put(pyRoot, 'scripts/run_tests.py', pythonEntry({ baseCommand: recordingCommand(outside, 'stop'), include: ['test_*.py'] }));

    const entries: Array<{ name: string; root: string; run: (env: NodeJS.ProcessEnv) => EntryRun }> = [
      { name: 'Node 入口', root: nodeRoot, run: env => runNodeEntry(nodeRoot, env) },
      {
        name: 'Python 入口',
        root: pyRoot,
        run: env => {
          const res = spawnSync(python, ['scripts/run_tests.py'], { cwd: pyRoot, env, encoding: 'utf-8', timeout: 120_000 });
          return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
        },
      },
    ];
    for (const entry of entries) {
      for (const kind of kinds) {
        const label = `${entry.name} / ${kind}`;
        resetRecords(outside);
        seedOldResult(entry.root);
        const shim = kind === 'missing' ? null : openlogosShim(outside, kind);
        const env = shim
          ? entryEnv({ eligible: '[]', shimDir: shim.dir })
          : entryEnv({ eligible: '[]', path: pathWithoutOpenlogos(outside) });
        // Python 入口要能找到解释器本身：PATH 被收紧时用绝对的系统路径启动即可（python 已在 /usr/bin 或由调用方解析）
        const run = entry.run(env);
        expect(run.status, `${label}: ${run.stderr}`).toBe(0);
        expect(launches(outside), label).toEqual([]);
        expect(results(entry.root), label).toEqual([]);
        if (kind === 'marker' && shim) expect(existsSync(shim.marker), label).toBe(false);
      }
    }
  });

  it('ST-S13-59: 选中文件里清单外的用例不启动：只看叶用例自己的名称（vitest）', () => {
    const outside = createOutside();
    const root = bareProject();
    linkNodeModules(root);
    scaffoldVitestProject(root, { baseCommand: vitestCommand() });
    const hook = (name: string): string => `writeFileSync(${JSON.stringify(join(outside.sentinels, name))}, '');`;
    put(root, 'tests/a.test.ts', vitestFile(outside, {
      reporterImport: './helpers/reporter',
      body: [
        "describe('UT-X01-1: 组合', () => {",
        `  beforeEach(() => { ${hook('HOOK-beforeEach')} });`,
        `  ${caseLine(outside, caseOf('UT-X01-1', '主用例'))}`,
        `  ${caseLine(outside, caseOf('UT-X01-2', '另一条'))}`,
        `  ${caseLine(outside, caseOf('ST-X27-EX-1', '异常路径'))}`,
        `  ${caseLine(outside, { name: '普通对照', sentinel: 'NOID', report: [] })}`,
        "  describe('子组', () => {",
        `    beforeAll(() => { ${hook('HOOK-sub-beforeAll')} });`,
        `    ${caseLine(outside, caseOf('UT-X01-5', '子组用例'))}`,
        '  });',
        '});',
        caseLine(outside, caseOf('UT-X01-4', '独立')),
      ].join('\n'),
    }));
    put(root, 'tests/b.test.ts', vitestFile(outside, { reporterImport: './helpers/reporter', cases: [caseOf('UT-X01-3')] }));
    const real = openlogosShim(outside, 'real');
    const caseSentinels = (): string[] => sentinels(outside).filter(name => !name.startsWith('HOOK-'));

    const arms: Array<[string, boolean]> = [['UT-X01-1', false], ['UT-X01-2', false], ['ST-X27-EX-1', false], ['UT-X01-5', true]];
    for (const [id, subBeforeAll] of arms) {
      resetRecords(outside);
      const run = runNodeEntry(root, entryEnv({ eligible: ids(id), shimDir: real.dir }));
      expect(run.status, `${id}: ${run.stdout}\n${run.stderr}`).toBe(0);
      // 同一分组下以别的编号命名的、多段编号的、没有编号的用例都没有启动；分组名带 UT-X01-1 不使它们被选中
      expect(caseSentinels(), id).toEqual([id]);
      expect(sentinels(outside).includes('HOOK-sub-beforeAll'), id).toBe(subBeforeAll);
      expect(results(root)?.map(r => [r.id, r.status]), id).toEqual([[id, 'pass']]);
    }

    // 夹具只按包链接依赖，vitest 的缓存留在夹具自己的 node_modules 里（code-r1 F4）
    expect(fixtureDependencyProblems(root, { ranVitest: true })).toEqual([]);

    // ⑤ 原样取出的配置函数、runner 与 vitest 配置：strict、不输出文件的类型检查没有诊断
    const typed = tempDir('ol-select-entry-tsc-');
    linkNodeModules(typed);
    put(typed, 'scripts/openlogos-vitest-files.ts', TEMPLATES.vitestFiles());
    put(typed, 'scripts/openlogos-vitest-runner.ts', TEMPLATES.vitestRunner());
    put(typed, 'vitest.config.ts', vitestConfig());
    put(typed, 'tsconfig.json', JSON.stringify({
      compilerOptions: {
        strict: true, noEmit: true, target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler', skipLibCheck: true, types: ['node'],
      },
      include: ['scripts/*.ts', 'vitest.config.ts'],
    }));
    const tsc = spawnSync(process.execPath, [TSC_BIN, '-p', 'tsconfig.json'], { cwd: typed, encoding: 'utf-8', timeout: 120_000 });
    expect(`${tsc.stdout}${tsc.stderr}`.trim()).toBe('');
    expect(tsc.status).toBe(0);
  });

  it('ST-S13-61: pytest 入口真实执行：编号取自测试函数本名，只启动被请求的用例', async () => {
    const python = await pytestInterpreter();
    const outside = createOutside();
    const root = bareProject();
    const real = openlogosShim(outside, 'real');
    const pyCase = (fn: string, sentinel: string): string =>
      `def ${fn}():\n    open(${JSON.stringify(join(outside.sentinels, sentinel))}, "w").close()\n    assert True\n`;
    put(root, 'tests/conftest.py', conftest());
    // 文件名本身带编号；文件中没有连字符写法的编号，也没有编号注释
    put(root, 'tests/test_UT_S01_01.py', `${pyCase('test_UT_S01_01_target', 'UT_S01_01_target')}\n\n${pyCase('test_UT_S01_02_other', 'UT_S01_02_other')}`);
    put(root, 'tests/test_b.py', pyCase('test_UT_S01_03_extra', 'UT_S01_03_extra'));
    put(root, 'scripts/run_tests.py', pythonEntry({ include: ['test_*.py'] }));

    const runEntry = (eligible: string | undefined): EntryRun => {
      resetRecords(outside);
      seedOldResult(root);
      const res = spawnSync(python, ['scripts/run_tests.py'], {
        cwd: root, encoding: 'utf-8', timeout: 240_000,
        env: entryEnv({ eligible, shimDir: real.dir, extra: { PYTEST_ADDOPTS: '-p no:cacheprovider' } }),
      });
      return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
    };

    const first = runEntry(ids('UT-S01-01'));
    expect(first.status, `${first.stdout}\n${first.stderr}`).toBe(0);
    expect(sentinels(outside)).toEqual(['UT_S01_01_target']);
    expect(results(root)?.map(r => r.id)).toEqual(['UT-S01-01']);

    const second = runEntry(ids('UT-S01-02'));
    expect(second.status, `${second.stdout}\n${second.stderr}`).toBe(0);
    expect(sentinels(outside)).toEqual(['UT_S01_02_other']);
    // 文件名里的 01 不是用例编号：结果是 UT-S01-02，不是 UT-S01-01
    expect(results(root)?.map(r => r.id)).toEqual(['UT-S01-02']);

    const full = runEntry(undefined);
    expect(full.status, `${full.stdout}\n${full.stderr}`).toBe(0);
    expect(sentinels(outside)).toEqual(['UT_S01_01_target', 'UT_S01_02_other', 'UT_S01_03_extra']);
    expect(results(root)?.map(r => r.id).sort()).toEqual(['UT-S01-01', 'UT-S01-02', 'UT-S01-03']);
  });

  it('ST-S13-63: 含空格的路径不被拆开，多个文件的结果都保留', () => {
    const outside: Outside = createOutside();
    const root = bareProject();
    linkNodeModules(root);
    scaffoldVitestProject(root, { baseCommand: recordingCommand(outside, 'forward') });
    const spaced = 'tests/order flow/checkout (v2).test.ts';
    put(root, spaced, vitestFile(outside, {
      reporterImport: '../helpers/reporter',
      cases: [{ name: 'UT-X01-1: 含空格与括号', sentinel: 'UT-X01-1', report: ['UT-X01-1', 'UT-X99-9'] }],
    }));
    put(root, 'tests/plain.test.ts', vitestFile(outside, { reporterImport: './helpers/reporter', cases: [caseOf('UT-X01-2')] }));
    seedOldResult(root);

    const run = runNodeEntry(root, entryEnv({ eligible: ids('UT-X01-1', 'UT-X01-2'), shimDir: openlogosShim(outside, 'real').dir }));
    expect(run.status, `${run.stdout}\n${run.stderr}`).toBe(0);

    const recorded = launches(outside);
    expect(recorded).toHaveLength(1);
    expect(recorded[0].args).toEqual([]);
    // 选中的文件恰为两项，含空格与括号的路径是一个元素
    expect(JSON.parse(recorded[0].selected ?? 'null')).toEqual([spaced, 'tests/plain.test.ts']);
    expect(recorded[0].reset).toBe('1');
    expect(recorded[0].result_lines).toBe(0);
    expect(sentinels(outside)).toEqual(['UT-X01-1', 'UT-X01-2']);
    // 按文件隔离执行的两个文件的结果都在；先执行文件上报的未知编号没有被后一个文件抹掉
    expect(results(root)?.map(r => r.id).sort()).toEqual(['UT-X01-1', 'UT-X01-2', 'UT-X99-9']);
    expect(SELECTED_ENV).toBe('OPENLOGOS_SELECTED_TEST_FILES');
    expect(fixtureDependencyProblems(root, { ranVitest: true })).toEqual([]);
  });
});
