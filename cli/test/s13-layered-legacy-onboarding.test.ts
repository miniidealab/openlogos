/**
 * layered-lite-tier 切片 6：存量 vitest 项目接入前后的对照。
 * 用例 ID 与 logos/resources/test/core-S13-test-cases.md「S13 分层验收简易档测试（layered-lite-tier）」严格对齐：ST-S13-87
 * （场景 EX-13.160；功能规格 §2.118.11；需求 AC-LAYERED-LITE-16）。
 *
 * 真实的 CLI 与本仓 cli/node_modules 中的 vitest。对照组的测试命令直接是 `vitest run`（没有接入按清单选文件的入口，
 * 全部测试文件都被加载）；vitest 按文件隔离执行，规范模板的 reporter 会各自清空结果文件，所以对照组按规范「清空策略」
 * 配置 globalSetup——每轮开始时清空一次并设置 OPENLOGOS_TEST_RESULTS_RESET=1，两个文件的 reporter 都只追加。
 * 每个测试文件在模块加载时向项目外的记录文件追加一行自己的文件名：「省了多少」只由这份记录证明。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S13）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { buildTestChangeSet } from '../src/lib/test-change-set.js';
import { createLv, declarationYaml, destroyLv, lvEnv, runVerify, table } from './golden/s13-layered-fixture.mjs';
import {
  CLI, VITEST_BIN, cleanupTempDirs, createOutside, linkNodeModules, openlogosShim, put, results, scaffoldVitestProject,
  tsReporter, vitestCommand, type Outside,
} from './select-tests-entry-fixture.js';

vi.setConfig({ testTimeout: 900_000 });

type Lv = ReturnType<typeof createLv>;
const made: Lv[] = [];
afterEach(() => {
  while (made.length) destroyLv(made.pop()!);
  cleanupTempDirs();
});

const IN_SET = ['UT-S01-01', 'UT-S01-03'];
const OUTSIDE = 'UT-S02-01';

/** 外层测试运行留下的 vitest 变量不传给被测项目里的 vitest；PATH 最前放转发到本仓构建的 CLI 的脚本。 */
function nestedEnv(outside: Outside, extra: Record<string, string | undefined> = {}): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { NODE_OPTIONS: undefined, TEST: undefined };
  for (const key of Object.keys(process.env)) if (key.startsWith('VITEST')) env[key] = undefined;
  env.PATH = `${openlogosShim(outside, 'real').dir}${delimiter}${process.env.PATH ?? ''}`;
  return { ...env, ...extra };
}

/** 一个测试文件：模块加载时向记录文件追加一行自己的文件名；用例经规范模板的 reporter 上报。 */
function testFile(record: string, name: string, ids: string[]): string {
  return [
    "import { it } from 'vitest';",
    "import { appendFileSync } from 'node:fs';",
    "import { reportResult } from './helpers/reporter';",
    `appendFileSync(${JSON.stringify(record)}, ${JSON.stringify(`${name}\n`)});`,
    ...ids.map(id => `it(${JSON.stringify(`${id}: case`)}, () => { reportResult(${JSON.stringify(id)}, 'pass'); });`),
    '',
  ].join('\n');
}

/** 对照组的 vitest 配置：直接收集全部测试文件；globalSetup 清空一次；按文件名顺序（可倒序）串行执行。 */
const CONTROL_CONFIG = `import { defineConfig } from 'vitest/config';
import { BaseSequencer } from 'vitest/node';

const idOf = (spec: any): string => (Array.isArray(spec) ? spec[1] : spec.moduleId);
class ByName extends BaseSequencer {
  async sort(files: any[]) {
    const sorted = [...files].sort((x, y) => (idOf(x) < idOf(y) ? -1 : 1));
    return process.env.LLT_FILE_ORDER === 'desc' ? sorted.reverse() : sorted;
  }
}

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    globalSetup: ['./tests/helpers/global-setup.ts'],
    fileParallelism: false,
    sequence: { sequencer: ByName },
  },
});
`;
/** 规范「清空策略」：不经入口直接运行多个测试文件时，在 globalSetup 中清空一次，reporter 只追加。 */
const GLOBAL_SETUP = `import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const RESULT_PATH = 'logos/resources/verify/test-results.jsonl';
export default function setup() {
  mkdirSync(dirname(RESULT_PATH), { recursive: true });
  writeFileSync(RESULT_PATH, '');
  process.env.OPENLOGOS_TEST_RESULTS_RESET = '1';
}
`;

function legacyProject(outside: Outside, record: string): Lv {
  const f = createLv({
    buildTestChangeSet,
    docsOnly: true,
    // 已合并测试规格只定义 UT-S01-01（S01）与 UT-S02-01（S02）；本提案在 S01 新增 UT-S01-03
    docs: { 'core-S01-test-cases.md': table(['UT-S01-01']), 'core-S02-test-cases.md': table([OUTSIDE]) },
    change: { target: 'core-S01-test-cases.md', added: ['UT-S01-03'] },
    // layered-two-tier-scope（ST-S13-87 修改）：简易档只执行本提案与主链路用例，本用例要验证的集合由完整档给出
    layered: { enabled: true, tier: 'full' },
    declaration: declarationYaml({ scenarios: [] }),
    config: { sourceRoots: { src: ['src'], test: ['tests'] } },
    // 存量项目：测试命令直接运行测试框架
    verify: { pre_run_command: vitestCommand().map(part => JSON.stringify(part)).join(' '), rerun_failed: { enabled: false } },
    gitignore: ['node_modules'],
    beforeInit: (root: string) => {
      linkNodeModules(root);
      put(root, 'vitest.config.ts', CONTROL_CONFIG);
      put(root, 'tests/helpers/global-setup.ts', GLOBAL_SETUP);
      put(root, 'tests/helpers/reporter.ts', tsReporter());
      put(root, 'tests/a.test.ts', testFile(record, 'a.test.ts', IN_SET));
      put(root, 'tests/b.test.ts', testFile(record, 'b.test.ts', [OUTSIDE]));
    },
  });
  made.push(f);
  return f;
}

const recordLines = (record: string): string[] => (existsSync(record) ? readFileSync(record, 'utf8').split('\n').filter(Boolean) : []);
const resultIds = (f: Lv): string[] => (results(f.root) ?? []).map(r => r.id).sort();
const warningCodes = (data: any): string[] => (data.warnings ?? []).map((w: any) => w.code);
function lastRun(f: Lv, outside: Outside): any {
  const r = spawnSync(process.execPath, [CLI, 'layered', 'status', '--format', 'json'], {
    cwd: f.root, encoding: 'utf8', timeout: 120_000, env: lvEnv(f, nestedEnv(outside)),
  });
  expect(r.status, r.stderr).toBe(0);
  const line = (r.stdout ?? '').split('\n').reverse().find(l => l.trim().startsWith('{'));
  return JSON.parse(line!).data.last_run;
}

describe('S13 分层验收简易档 — 场景测试：存量项目接入', () => {
  it('ST-S13-87: 端到端：存量 vitest 项目接入前后，以各测试文件的执行记录与两边的结果行为证（layered-two-tier-scope 修改）', () => {
    expect(existsSync(VITEST_BIN), `缺少 vitest 入口文件：${VITEST_BIN}`).toBe(true);
    const totals: string[][] = [];

    // ───── 接入之前（对照组）：两种文件执行顺序下结论相同 ─────
    for (const order of ['asc', 'desc'] as const) {
      const outside = createOutside();
      const record = join(outside.dir, 'loaded.txt');
      const f = legacyProject(outside, record);

      // ① 提案级验收：门禁正确，但两个测试文件都被启动
      const v1 = runVerify(CLI, f, { env: nestedEnv(outside, { LLT_FILE_ORDER: order }) });
      const label = `接入前（${order}）\n${v1.stdout}\n${v1.stderr}`;
      expect(v1.data?.gate, label).toEqual({ result: 'PASS', reason: null });
      expect(v1.data.layers.tier, label).toBe('full');
      expect(v1.data.layers.expansion.level, label).toBe('none');
      expect(v1.data.layers.total.ids, label).toEqual(IN_SET);
      // 文件确实按指定顺序执行；两个文件都留下了执行记录
      expect(recordLines(record), label).toEqual(order === 'asc' ? ['a.test.ts', 'b.test.ts'] : ['b.test.ts', 'a.test.ts']);
      // 结果文件同时有集合内与集合外的结果行——后执行的文件没有抹掉先执行的文件的结果
      expect(resultIds(f), label).toEqual([...IN_SET, OUTSIDE].sort());
      expect(v1.data.layers.outside_result_count, label).toBe(1);
      expect(warningCodes(v1.data), label).toContain('layered_runner_not_narrowed');
      // ② 上一次验收的入口未收窄
      expect(lastRun(f, outside), label).toMatchObject({ result: 'not_narrowed', run_id: v1.data.history.run_id });
      totals.push(v1.data.layers.total.ids);

      if (order !== 'asc') continue;

      // ───── ③ 按规范模板接入：Node 入口、配置函数、runner、vitest 配置的接法；去掉对照组的 globalSetup ─────
      scaffoldVitestProject(f.root, { baseCommand: vitestCommand() });
      rmSync(join(f.root, 'tests/helpers/global-setup.ts'));
      const configPath = join(f.root, 'logos/logos.config.json');
      const config = JSON.parse(readFileSync(configPath, 'utf8'));
      config.verify.pre_run_command = 'node scripts/run-tests.mjs';
      writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
      rmSync(record, { force: true });

      // ④ 同一次验收：只有被选中用例所在的测试文件被启动
      const v2 = runVerify(CLI, f, { env: nestedEnv(outside) });
      const after = `接入后\n${v2.stdout}\n${v2.stderr}`;
      expect(v2.data?.gate, after).toEqual({ result: 'PASS', reason: null });
      expect(recordLines(record), after).toEqual(['a.test.ts']);
      expect(resultIds(f), after).toEqual(IN_SET);
      expect(v2.data.layers.outside_result_count, after).toBe(0);
      expect(warningCodes(v2.data), after).not.toContain('layered_runner_not_narrowed');
      // ⑤ 上一次验收的入口已收窄
      expect(lastRun(f, outside), after).toMatchObject({ result: 'narrowed', run_id: v2.data.history.run_id });
      // ①④ 的提案集合相同——节省与否只由记录文件区分
      expect(v2.data.layers.total.ids).toEqual(v1.data.layers.total.ids);
    }
    expect(totals[0]).toEqual(totals[1]);
  });
});
