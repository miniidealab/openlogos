/**
 * S13 按清单选测试文件（select-eligible-test-files，切片 2）：按规范模板写的测试入口在 `openlogos verify` 之下。
 * 覆盖 ST-S13-60、ST-S13-62、ST-S13-64
 * （与 logos/resources/test/core-S13-test-cases.md「S13 按清单选测试文件测试（select-eligible-test-files）」对齐；
 * 功能规格 §2.112.7、§2.112.8）。
 *
 * 项目沿用 S13 分层夹具 LV 的骨架（一次性 git 项目、单模块 core launched、分层开启、活跃提案已合并），
 * 但 `verify.pre_run_command` 指向按规范模板原文写的 Node 入口，测试框架是真实的 vitest（按文件隔离）。
 * 入口经 PATH 最前的转发脚本找到本仓构建的 CLI，不使用全局安装的 CLI。
 * 判定只读项目外的执行哨兵、加载哨兵、启动记录、入口收到的清单原文与 vitest 的 JSON 报告。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S13）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, join, relative } from 'node:path';
import { buildTestChangeSet } from '../src/lib/test-change-set.js';
import { planSlices } from '../src/commands/slice.js';
import {
  SLUG, createLv, declarationYaml, destroyLv, lvEnv, mainPathSection, runVerify, setDeclaration, table,
} from './golden/s13-layered-fixture.mjs';
import {
  CLI, caseLine, caseOf, cleanupTempDirs, createOutside, launches, linkNodeModules, openlogosShim, put, recordingCommand,
  fixtureDependencyProblems, resetRecords, results, scaffoldVitestProject, seedOldResult, sentinels, vitestFile,
  type Outside, type ShimKind, type VitestCase,
} from './select-tests-entry-fixture.js';

vi.setConfig({ testTimeout: 600_000 });

type Lv = ReturnType<typeof createLv>;
const made: Lv[] = [];
afterEach(() => {
  while (made.length) destroyLv(made.pop()!);
  cleanupTempDirs();
});

/** 外层测试运行留下的 vitest 变量不传给被测项目里的 vitest。 */
function nestedEnv(outside: Outside, shim: ShimKind): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { NODE_OPTIONS: undefined, TEST: undefined };
  for (const key of Object.keys(process.env)) if (key.startsWith('VITEST')) env[key] = undefined;
  env.PATH = `${openlogosShim(outside, shim).dir}${delimiter}${process.env.PATH ?? ''}`;
  return env;
}

interface ProjectSpec {
  outside: Outside;
  /** 已合并测试规格（不含本提案新增的那一份的新增用例）。 */
  docs: Record<string, string>;
  /** 本提案的测试变更。 */
  change: { target: string; added: string[] };
  testRoots?: string[];
  /** 交给配置函数的项目原有收集配置（对象字面量文本）。 */
  collectLiteral?: string;
  /** 写入测试文件等随初始提交入库的内容。 */
  files: (root: string) => void;
  /** 原测试命令附加给 vitest 的参数。 */
  vitestArgs?: string[];
  verify?: Record<string, unknown>;
  tasks?: string;
  /** pre_run_command；缺省为直接执行入口。 */
  preRun?: string;
}

function project(spec: ProjectSpec): Lv {
  const f = createLv({
    buildTestChangeSet,
    docsOnly: true,
    docs: spec.docs,
    change: spec.change,
    declaration: declarationYaml({ scenarios: [] }),
    config: { sourceRoots: { src: ['src'], test: spec.testRoots ?? ['tests'] } },
    verify: { pre_run_command: spec.preRun ?? 'node scripts/run-tests.mjs', rerun_failed: { enabled: false }, ...(spec.verify ?? {}) },
    gitignore: ['node_modules'],
    ...(spec.tasks ? { tasks: spec.tasks } : {}),
    beforeInit: (root: string) => {
      linkNodeModules(root);
      scaffoldVitestProject(root, {
        baseCommand: recordingCommand(spec.outside, 'forward', spec.vitestArgs ?? []),
        collectLiteral: spec.collectLiteral,
      });
      spec.files(root);
    },
  });
  made.push(f);
  return f;
}

const verify = (f: Lv, outside: Outside, shim: ShimKind = 'real') => runVerify(CLI, f, { env: nestedEnv(outside, shim) });

/** 不设置清单，直接执行入口（不收窄的对照）。 */
function runEntryUnnarrowed(f: Lv, outside: Outside): number | null {
  const res = spawnSync(process.execPath, ['scripts/run-tests.mjs'], {
    cwd: f.root, encoding: 'utf-8', timeout: 240_000, env: lvEnv(f, nestedEnv(outside, 'real')),
  });
  return res.status;
}

const caseSentinels = (outside: Outside): string[] => sentinels(outside).filter(name => !name.startsWith('LOAD-'));
const loaded = (outside: Outside, name: string): boolean => sentinels(outside).includes(`LOAD-${name}`);
const warningCodes = (data: any): string[] => (data.warnings ?? []).map((w: any) => w.code);
const testFile = (outside: Outside, cases: VitestCase[], reporterImport = './helpers/reporter', loadSentinel?: string): string =>
  vitestFile(outside, { reporterImport, cases, ...(loadSentinel ? { loadSentinel: `LOAD-${loadSentinel}` } : {}) });

describe('S13 按清单选文件的测试入口在 verify 之下（select-eligible-test-files）', () => {
  it('ST-S13-60: 已执行的用例额外上报未知编号时 verify 照旧阻断', () => {
    const outside = createOutside();
    const f = project({
      outside,
      docs: { 'core-S02-test-cases.md': table(['UT-S02-01']) },
      change: { target: 'core-S01-test-cases.md', added: ['UT-S01-01'] },
      files: root => {
        put(root, 'tests/s01.test.ts', testFile(outside, [
          { name: 'UT-S01-01: 通过并多报一个未知编号', sentinel: 'UT-S01-01', report: ['UT-S01-01', 'UT-S99-99'] },
        ]));
        put(root, 'tests/s02.test.ts', testFile(outside, [caseOf('UT-S02-01')]));
      },
    });

    const run = verify(f, outside);
    const recorded = launches(outside);
    expect(recorded, `${run.stdout}\n${run.stderr}`).toHaveLength(1);
    expect(JSON.parse(recorded[0].eligible ?? 'null')).toEqual(['UT-S01-01']);
    expect(caseSentinels(outside)).toEqual(['UT-S01-01']);
    // reporter 没有按清单丢弃：未知编号照常写出
    expect(results(f.root)?.map(r => r.id).sort()).toEqual(['UT-S01-01', 'UT-S99-99']);
    expect(run.data.gate.result).toBe('FAIL');
    expect(run.data.consistency.reasons).toContain('unknown_test_result_id');
  });

  it('ST-S13-62: 空清单：首片只拥有 SMOKE 用例时，owned 范围的 checkpoint 不启动任何用例', () => {
    for (const shim of ['real', 'select-tests-exit-2'] as const) {
      const outside = createOutside();
      const captured = join(outside.dir, 'eligible-raw.txt');
      const smokeId = 'SMOKE-core-01';
      const f = project({
        outside,
        docs: {
          'core-S01-test-cases.md': table(['UT-S01-01']),
          'smoke/core-smoke-test-cases.md': table([smokeId]),
        },
        change: { target: 'core-S90-test-cases.md', added: ['UT-S90-01'] },
        verify: { slice_scope: 'owned' },
        tasks: [
          '# 实现任务', '', '## [delta] 规格变更', '- [x] 已合并', '', '## [code] 代码实现',
          `- [ ] 切片1：安装态验收（覆盖 ${smokeId}）`, '- [ ] 切片2：能力 b（覆盖 UT-S90-01）', '',
        ].join('\n'),
        // 入口之前先把收到的清单变量原文记到项目外
        preRun: 'node tools/capture-eligible.mjs && node scripts/run-tests.mjs',
        files: root => {
          put(root, 'tools/capture-eligible.mjs',
            `import fs from 'node:fs';\nfs.writeFileSync(${JSON.stringify(captured)}, process.env.OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS ?? '<unset>');\n`);
          put(root, 'tests/s01.test.ts', testFile(outside, [caseOf('UT-S01-01')]));
          put(root, 'tests/s90.test.ts', testFile(outside, [caseOf('UT-S90-01')]));
        },
      });
      // 切片只能拥有本提案变更的用例：把 SMOKE 用例文档也记为本提案的测试变更
      writeFileSync(join(f.proposalDir!, 'SPEC_MERGED'), `${JSON.stringify({
        type: 'baseline_closure_spec_complete',
        test_change_set: buildTestChangeSet({
          change: SLUG, module: 'core',
          targets: [
            { targetPath: 'logos/resources/test/core-S90-test-cases.md', beforeBytes: null, afterBytes: Buffer.from(table(['UT-S90-01'])) },
            { targetPath: 'logos/resources/test/smoke/core-smoke-test-cases.md', beforeBytes: null, afterBytes: Buffer.from(table([smokeId])) },
          ],
        }),
      }, null, 2)}\n`);
      writeFileSync(join(f.proposalDir!, 'SLICES_APPROVED'), '');
      const slicesFile = join(f.proposalDir!, 'slices.json');
      writeFileSync(slicesFile, JSON.stringify({ slices: [
        {
          slice_id: 'slice-a', task_text: `切片1：安装态验收（覆盖 ${smokeId}）`, owned_test_ids: [smokeId], runner_selectors: [smokeId],
          spec_targets: ['logos/resources/test/smoke/core-smoke-test-cases.md'],
        },
        {
          slice_id: 'slice-b', task_text: '切片2：能力 b（覆盖 UT-S90-01）', owned_test_ids: ['UT-S90-01'], runner_selectors: ['UT-S90-01'],
          spec_targets: ['logos/resources/test/core-S90-test-cases.md'],
        },
      ] }, null, 2));
      planSlices(f.root, slicesFile);
      seedOldResult(f.root);

      const run = verify(f, outside, shim);
      const label = `选文件命令：${shim}\n${run.stdout}\n${run.stderr}`;
      expect(run.data?.verify_mode, label).toBe('slice-checkpoint');
      expect(run.data.attempted_slice_id, label).toBe('slice-a');
      expect(existsSync(captured), label).toBe(true);
      expect(readFileSync(captured, 'utf-8'), label).toBe('[]');
      // 测试框架没有被启动；基线用例没有执行；上一轮的结果已清除
      expect(launches(outside), label).toEqual([]);
      expect(sentinels(outside), label).toEqual([]);
      expect(results(f.root), label).toEqual([]);
      expect(run.data.consistency.reasons, label).not.toContain('result_outside_eligible_scope');
    }
  });

  it('ST-S13-64: 分层收窄的 verify 经模板入口只加载并执行被选中的文件，项目的其他收集配置不使文件集合偏离', () => {
    // 提案集合恰为 UT-S01-01（主链路）与 UT-S02-01（本提案用例）；UT-S01-02、UT-S03-01 在集合之外
    const docs = {
      'core-S01-test-cases.md': table(['UT-S01-01', 'UT-S01-02']) + mainPathSection(['UT-S01-01']),
      'core-S03-test-cases.md': table(['UT-S03-01']),
    };
    const change = { target: 'core-S02-test-cases.md', added: ['UT-S02-01'] };
    const reportFile = (outside: Outside): string => join(outside.dir, 'vitest-report.json');
    const jsonReport = (outside: Outside): string[] => ['--reporter=default', '--reporter=json', `--outputFile=${reportFile(outside)}`];
    /** vitest 实际运行的测试文件（相对项目根，升序）。 */
    const reportedFiles = (f: Lv, outside: Outside): string[] => {
      const report = JSON.parse(readFileSync(reportFile(outside), 'utf-8')) as { testResults: Array<{ name: string }> };
      return [...new Set(report.testResults.map(r => relative(f.root, r.name).split('\\').join('/')))].sort();
    };
    const baseFiles = (outside: Outside, root: string): void => {
      put(root, 'tests/s01.test.ts', testFile(outside, [caseOf('UT-S01-01'), caseOf('UT-S01-02')]));
      put(root, 'tests/s02.test.ts', testFile(outside, [caseOf('UT-S02-01')], './helpers/reporter', 's02'));
    };
    const typeTest = (assertion: string): string =>
      `import { expectTypeOf, test } from 'vitest';\ntest('type test', () => { ${assertion} });\n`;
    const tsconfig = JSON.stringify({
      compilerOptions: { strict: true, noEmit: true, target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler', skipLibCheck: true, types: ['node'] },
      include: ['tests/**/*.ts'],
    });

    interface Arm {
      name: string;
      testRoots?: string[];
      collectLiteral: string;
      files: (outside: Outside, root: string) => void;
      /** 不收窄的对照。 */
      control: (ctx: { outside: Outside; status: number | null; files: string[] }) => void;
      /** 收窄的 verify 之后。 */
      narrowed: (ctx: { outside: Outside; run: ReturnType<typeof verify>; files: string[] }) => void;
      gate?: 'PASS' | 'FAIL';
    }
    const expectBothRan = (outside: Outside): void => expect(caseSentinels(outside)).toEqual(['UT-S01-01', 'UT-S02-01']);

    const arms: Arm[] = [
      {
        name: '甲（缺省收集）',
        testRoots: ['tests', 'other'],
        collectLiteral: "{ include: ['**/*.test.ts'] }",
        files: (outside, root) => {
          baseFiles(outside, root);
          // 路径以 tests/s01.test.ts 结尾：vitest 的位置参数（子串过滤）会连带选中它
          put(root, 'other/tests/s01.test.ts', testFile(outside, [caseOf('UT-S03-01')], '../../tests/helpers/reporter', 'other'));
        },
        control: ({ outside }) => {
          expect(loaded(outside, 'other')).toBe(true);
          expect(caseSentinels(outside)).toContain('UT-S03-01');
        },
        narrowed: ({ outside }) => {
          expectBothRan(outside);
          expect(loaded(outside, 'other')).toBe(false);
        },
      },
      {
        name: '乙（includeSource）',
        collectLiteral: "{ include: ['tests/**/*.test.ts'], includeSource: ['other/**/*.ts'] }",
        files: (outside, root) => {
          baseFiles(outside, root);
          put(root, 'other/tests/s01.test.ts', [
            "import { writeFileSync } from 'node:fs';",
            "import { reportResult } from '../../tests/helpers/reporter';",
            `writeFileSync(${JSON.stringify(join(outside.sentinels, 'LOAD-other'))}, '');`,
            'export const value = 1;',
            'if (import.meta.vitest) {',
            '  const { it } = import.meta.vitest;',
            `  ${caseLine(outside, caseOf('UT-S03-01', '源码内测试'))}`,
            '}',
            '',
          ].join('\n'));
        },
        control: ({ outside }) => {
          expect(loaded(outside, 'other')).toBe(true);
          expect(caseSentinels(outside)).toContain('UT-S03-01');
        },
        narrowed: ({ outside }) => {
          expectBothRan(outside);
          expect(loaded(outside, 'other')).toBe(false);
        },
      },
      {
        name: '丙（dir）',
        collectLiteral: "{ include: ['**/*.test.ts'], dir: 'tests' }",
        files: (outside, root) => {
          baseFiles(outside, root);
          put(root, 'tests/tests/s01.test.ts', testFile(outside, [caseOf('UT-S03-01')], '../helpers/reporter', 'tests-tests'));
        },
        control: ({ outside }) => {
          expect(loaded(outside, 'tests-tests')).toBe(true);
          expect(caseSentinels(outside)).toContain('UT-S03-01');
        },
        narrowed: ({ outside, files }) => {
          // 目标文件确实被执行（没有因为 dir 而漏选），tests/tests/s01.test.ts 没有被加载
          expectBothRan(outside);
          expect(loaded(outside, 'tests-tests')).toBe(false);
          expect(files).toEqual(['tests/s01.test.ts', 'tests/s02.test.ts']);
        },
      },
      {
        name: '丁（类型测试）',
        collectLiteral: "{ include: ['tests/**/*.test.ts'], typecheck: { enabled: true } }",
        files: (outside, root) => {
          baseFiles(outside, root);
          put(root, 'tests/other.test-d.ts', typeTest('expectTypeOf<string>().toEqualTypeOf<number>();'));
          put(root, 'tsconfig.json', tsconfig);
        },
        control: ({ status, files }) => {
          // 全量时该类型测试被调度并检出失败
          expect(status).not.toBe(0);
          expect(files).toContain('tests/other.test-d.ts');
        },
        narrowed: ({ outside, files }) => {
          expectBothRan(outside);
          expect(files).not.toContain('tests/other.test-d.ts');
        },
      },
      {
        name: '戊（类型测试范围带排除项）',
        collectLiteral: "{ include: ['tests/**/*.test.ts'], typecheck: { enabled: true, include: ['tests/**/*.test-d.ts', '!**/legacy/**'] } }",
        files: (outside, root) => {
          baseFiles(outside, root);
          put(root, 'tests/ok.test-d.ts', typeTest('expectTypeOf<string>().toEqualTypeOf<string>();'));
          put(root, 'tsconfig.json', tsconfig);
        },
        control: ({ status, files }) => {
          expect(status).toBe(0);
          expect(files).toContain('tests/ok.test-d.ts');
        },
        narrowed: ({ outside, files }) => {
          expectBothRan(outside);
          // 被选中的两个普通测试文件没有被写进类型测试的范围：没有任何类型测试任务
          expect(files.filter(file => file.endsWith('.test-d.ts'))).toEqual([]);
          expect(files).toEqual(['tests/s01.test.ts', 'tests/s02.test.ts']);
        },
      },
      {
        name: '己（普通测试范围带排除项）',
        collectLiteral: "{ include: ['tests/**/*.test.ts', '!tests/s02.test.ts'] }",
        gate: 'FAIL',
        files: baseFiles,
        control: ({ outside }) => {
          // 项目本来就排除 tests/s02.test.ts
          expect(loaded(outside, 's02')).toBe(false);
        },
        narrowed: ({ outside, run, files }) => {
          // 项目排除的文件即使被选中也不写回；UT-S02-01 没有结果，verify 按未覆盖判 FAIL，不判通过
          expect(files).toEqual(['tests/s01.test.ts']);
          expect(loaded(outside, 's02')).toBe(false);
          expect(caseSentinels(outside)).toEqual(['UT-S01-01']);
          expect(run.data.uncovered_cases).toContain('UT-S02-01');
        },
      },
    ];

    for (const arm of arms) {
      const outside = createOutside();
      const f = project({
        outside, docs, change,
        testRoots: arm.testRoots,
        collectLiteral: arm.collectLiteral,
        vitestArgs: jsonReport(outside),
        files: root => arm.files(outside, root),
      });

      // ① 对照：不设置清单直接执行入口，证明夹具有区分力
      const status = runEntryUnnarrowed(f, outside);
      const controlFiles = reportedFiles(f, outside);
      expect(launches(outside)[0].selected, arm.name).toBeNull();
      arm.control({ outside, status, files: controlFiles });

      // ② 分层收窄的 verify
      resetRecords(outside);
      rmSync(reportFile(outside), { force: true });
      const run = verify(f, outside);
      const label = `${arm.name}\n${run.stdout}\n${run.stderr}`;
      const recorded = launches(outside);
      expect(recorded, label).toHaveLength(1);
      expect(JSON.parse(recorded[0].eligible ?? 'null'), label).toEqual(['UT-S01-01', 'UT-S02-01']);
      expect(JSON.parse(recorded[0].selected ?? 'null'), label).toEqual(['tests/s01.test.ts', 'tests/s02.test.ts']);
      const narrowedFiles = reportedFiles(f, outside);
      // 收窄后实际运行的文件集合是不收窄时的子集
      for (const file of narrowedFiles) expect(controlFiles, label).toContain(file);
      arm.narrowed({ outside, run, files: narrowedFiles });
      expect(run.data.gate.result, label).toBe(arm.gate ?? 'PASS');
      expect(run.data.layers.outside_result_count, label).toBe(0);
      expect(warningCodes(run.data), label).not.toContain('layered_runner_not_narrowed');
      // 夹具只按包链接依赖，vitest 的缓存留在夹具自己的 node_modules 里（code-r1 F4）
      expect(fixtureDependencyProblems(f.root, { ranVitest: true }), label).toEqual([]);

      if (arm.name.startsWith('甲')) {
        // ④ 声明涉及共享改动：扩大到全量，四条用例都执行
        resetRecords(outside);
        setDeclaration(f, declarationYaml({ shared: 'true', scenarios: [] }));
        const full = verify(f, outside);
        expect(caseSentinels(outside), `${full.stdout}\n${full.stderr}`).toEqual(['UT-S01-01', 'UT-S01-02', 'UT-S02-01', 'UT-S03-01']);
        expect(full.data.gate.result).toBe('PASS');
      }
    }

    // ③ 提案集合只含 UT-S01-01：只加载 tests/s01.test.ts
    const outside = createOutside();
    const single = project({
      outside,
      docs: { 'core-S02-test-cases.md': table(['UT-S02-01']), 'core-S03-test-cases.md': table(['UT-S03-01']) },
      change: { target: 'core-S01-test-cases.md', added: ['UT-S01-01'] },
      testRoots: ['tests', 'other'],
      collectLiteral: "{ include: ['**/*.test.ts'] }",
      files: root => {
        put(root, 'tests/s01.test.ts', testFile(outside, [caseOf('UT-S01-01')]));
        put(root, 'tests/s02.test.ts', testFile(outside, [caseOf('UT-S02-01')], './helpers/reporter', 's02'));
        put(root, 'other/tests/s01.test.ts', testFile(outside, [caseOf('UT-S03-01')], '../../tests/helpers/reporter', 'other'));
      },
    });
    const run = verify(single, outside);
    expect(caseSentinels(outside), `${run.stdout}\n${run.stderr}`).toEqual(['UT-S01-01']);
    expect(loaded(outside, 'other')).toBe(false);
    expect(loaded(outside, 's02')).toBe(false);
    expect(run.data.gate.result).toBe('PASS');
  });
});
