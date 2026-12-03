/**
 * shared-path-declared-coverage 切片 1：共享路径的覆盖声明与命中判定。
 * 用例 ID 与 logos/resources/test/core-S13-test-cases.md「S13 共享路径的覆盖声明测试（shared-path-declared-coverage）」严格对齐：
 * UT-S13-370～381、386～388、390、391、393、394，ST-S13-75、76。
 * （随本变更修改的既有用例在原文件：s13-layered-verify.test.ts、s13-shared-config-fields.test.ts、s13-layered-switch-e2e.test.ts。）
 * 测试结果由全局 OpenLogos reporter（vitest.config.ts 注册）写入 logos/resources/verify/test-results.jsonl。
 *
 * 夹具 SC：夹具 LV 另加 core-S08（UT-S08-01、02，UT-S08-03 [manual]）与 core-S09（只有 UT-S09-01 [manual]），
 * 二者都不在缺省提案集合 P 中。shared_paths 写在建立提案之前提交的配置里；提案期间的共享文件改动经 changes 写入工作区。
 * 断言「入口收到的清单」「实际执行了哪些用例」一律读项目外的调用记录。
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { registerSchema, validate } from '@hyperjump/json-schema/draft-2020-12';
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTestChangeSet } from '../src/lib/test-change-set.js';
import { normalizeLayeredConfig, DEFAULT_LAYERED_SHARED_PATHS } from '../src/lib/verify-config.js';
import { planSlices } from '../src/commands/slice.js';
import { TEST_TIMEOUT_INJECT_ENV } from '../src/lib/git-readonly.js';
import {
  ALL_DEFAULT, P_DEFAULT, createLv, declarationYaml, destroyLv, git, lvEnv, put, runVerify, setDeclaration, setScript, table,
} from './golden/s13-layered-fixture.mjs';
import { createScopeProject, runVerify as runMsVerify } from './golden/s13-module-scope-fixture.mjs';
import { editConfig, msProposal } from './golden/s13-shared-config-fixture.mjs';
import { L, record, writeHistory } from './layered-switch-fixture.js';

vi.setConfig({ testTimeout: 180_000 });

const CLI_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(CLI_ROOT, 'dist', 'index.js');
const REPO = resolve(CLI_ROOT, '..');
const CONFIG = 'logos/logos.config.json';

const SC_DOCS = {
  'core-S08-test-cases.md': table(['UT-S08-01', 'UT-S08-02', 'UT-S08-03 [manual]']),
  'core-S09-test-cases.md': table(['UT-S09-01 [manual]']),
};
const S08 = ['UT-S08-01', 'UT-S08-02'];
const ALL_SC = [...ALL_DEFAULT, ...S08].sort();
const sorted = (ids: string[]) => [...ids].sort();

type Lv = ReturnType<typeof createLv>;
const made: Lv[] = [];
const msRoots: string[] = [];
afterEach(() => {
  while (made.length) destroyLv(made.pop()!);
  while (msRoots.length) rmSync(msRoots.pop()!, { recursive: true, force: true });
});
function sc(sharedPaths: unknown, opts: Record<string, unknown> = {}): Lv {
  const layered = sharedPaths === undefined ? { enabled: true } : { enabled: true, shared_paths: sharedPaths };
  const f = createLv({ buildTestChangeSet, layered, ...opts, docs: { ...SC_DOCS, ...((opts.docs as Record<string, string>) ?? {}) } });
  made.push(f);
  return f;
}
const verify = (f: Lv, o?: { args?: string[]; env?: Record<string, string | undefined> }) => runVerify(CLI, f, o);
const warningOf = (data: any, code: string) => (data.warnings ?? []).find((w: any) => w.code === code);
const warningCodes = (data: any): string[] => (data.warnings ?? []).map((w: any) => w.code);
const executedOf = (run: { calls: any[] }): string[] => Array.from(new Set(run.calls.flatMap(c => c.executed as string[]))).sort();
const sourcesOf = (data: any, id: string) => data.layers.affected.scenarios.find((s: any) => s.id === id)?.sources;
const NONE = { level: 'none', reasons: [] };

let schemaId = '';
beforeAll(() => {
  const schema = JSON.parse(readFileSync(join(REPO, 'spec/schema/verify.schema.json'), 'utf8'));
  schemaId = schema.$id;
  try { registerSchema(schema); } catch { /* 同一 worker 内已注册 */ }
});

describe('S13 共享路径的覆盖声明 — 条目形态与逐项校验', () => {
  it('UT-S13-370: 条目两种形态的读取', () => {
    const cfg = normalizeLayeredConfig({ shared_paths: [
      '**/package.json', { path: 'infra/**', covered_by: ['S08', 'S13'] }, { path: 'docs/**' }, { path: 'x/**', covered_by: ['S02'], note: '忽略' },
    ] });
    expect(cfg.sharedPaths).toEqual(['**/package.json', 'infra/**', 'docs/**', 'x/**']);
    expect(cfg.sharedPathEntries.map(e => e.coveredBy)).toEqual([[], ['S08', 'S13'], [], ['S02']]);
    expect(cfg.invalid).toEqual([]);
    const none = normalizeLayeredConfig({});
    expect(none.sharedPaths).toEqual([...DEFAULT_LAYERED_SHARED_PATHS]);
    expect(none.sharedPathEntries.every(e => e.coveredBy.length === 0)).toBe(true);
  });

  it('UT-S13-371: 逐项校验：不合法的条目单独处理', () => {
    const cfg = normalizeLayeredConfig({ shared_paths: [
      'ok/**', { path: 'a/**', covered_by: [] }, { path: 'b/**', covered_by: 'S01' }, { path: 'c/**', covered_by: ['S01', 'x'] },
      { path: 'd/**', covered_by: ['S01', 'S01'] }, { path: '/abs', covered_by: ['S01'] }, { covered_by: ['S01'] }, 42, '../up',
      { path: 'e/**', covered_by: ['S02'] },
    ] });
    expect(cfg.sharedPaths).toEqual(['ok/**', 'a/**', 'b/**', 'c/**', 'd/**', 'e/**']);
    expect(cfg.sharedPathEntries.map(e => e.coveredBy)).toEqual([[], [], [], [], [], ['S02']]);
    const p = (s: string) => `verify.layered.shared_paths${s}`;
    expect(cfg.invalid).toEqual([
      p('[1].covered_by'), p('[2].covered_by'), p('[3].covered_by'), p('[4].covered_by'), p('[5].path'), p('[6].path'), p('[7]'), p('[8]'),
    ]);
    const notArray = normalizeLayeredConfig({ shared_paths: 'x' });
    expect(notArray.sharedPaths).toEqual([...DEFAULT_LAYERED_SHARED_PATHS]);
    expect(notArray.invalid).toEqual(['verify.layered.shared_paths']);
    const allBad = normalizeLayeredConfig({ shared_paths: [42] });
    expect(allBad.sharedPaths).toEqual([]);
    expect(allBad.invalid).toEqual(['verify.layered.shared_paths[0]']);
  });

  it('UT-S13-377: 写错的条目与有效的自定义路径声明并存', () => {
    const paths = [{ path: 'other/**', covered_by: 'S01' }, { path: 'infra/router.toml', covered_by: ['S08'] }];
    const run = verify(sc(paths, { changes: { 'infra/router.toml': 'a = 1\n' } }));
    for (const id of S08) expect(executedOf(run), id).toContain(id);
    expect(run.data.layers.shared_paths.covered).toEqual([{ file: 'infra/router.toml', scenarios: ['S08'] }]);
    expect(warningOf(run.data, 'layered_config_invalid')?.fields).toEqual(['verify.layered.shared_paths[0].covered_by']);
    expect(run.data.layers.expansion).toEqual(NONE);
    // 写错条目的路径仍作为没有覆盖声明的共享路径保留
    const other = verify(sc(paths, { changes: { 'other/x.txt': 'x\n' } }));
    expect(other.data.layers.shared_paths.uncovered).toEqual([{ file: 'other/x.txt', kind: 'shared_path', detail: 'other/x.txt' }]);
  });
});

describe('S13 共享路径的覆盖声明 — 命中判定', () => {
  it('UT-S13-372: 没有覆盖声明的共享路径被改动：不扩大、不加用例、写明', () => {
    const f = sc(['**/package.json'], { changes: { 'package.json': '{}\n' }, script: { cases: { 'UT-S03-02': 'fail' } } });
    const run = verify(f);
    expect(run.data.layers.expansion).toEqual(NONE);
    expect(run.data.layers.total.ids).toEqual(P_DEFAULT);
    expect(executedOf(run)).toEqual(P_DEFAULT);
    expect(run.data.layers.shared_paths).toEqual({
      covered: [], uncovered: [{ file: 'package.json', kind: 'shared_path', detail: 'package.json' }], unusable_declarations: [],
    });
    expect(warningOf(run.data, 'layered_shared_change_unverified')).toEqual({ code: 'layered_shared_change_unverified', ids: [], files: ['package.json'] });
    expect(run.data.gate.result).toBe('PASS');
    expect(run.status).toBe(0);
    expect(run.report).toContain('共享路径改动');
    expect(run.report).toContain('`package.json`');
    expect(run.report).toContain('没有被针对性验证，由发布级验收覆盖');
  });

  it('UT-S13-373: 有覆盖声明：并入声明的场景并执行', () => {
    const run = verify(sc([{ path: 'infra/**', covered_by: ['S08'] }], { changes: { 'infra/router.toml': 'a = 1\n' } }));
    expect(run.data.layers.expansion).toEqual(NONE);
    expect(sourcesOf(run.data, 'S08')).toEqual(['shared_path']);
    expect(sourcesOf(run.data, 'S02')).toEqual(['declared']);
    expect(sourcesOf(run.data, 'S01')).toEqual(['delta']);
    const expected = sorted([...P_DEFAULT, ...S08]);
    expect(run.data.layers.total.ids).toEqual(expected);
    expect(run.data.layers.total.ids).not.toContain('UT-S08-03');
    expect(run.calls[0].eligible).toEqual(expected);
    expect(executedOf(run)).toEqual(expected);
    expect(run.data.layers.shared_paths.covered).toEqual([{ file: 'infra/router.toml', scenarios: ['S08'] }]);
    expect(run.data.layers.shared_paths.uncovered).toEqual([]);
    expect(warningCodes(run.data)).not.toContain('layered_shared_change_unverified');
  });

  it('UT-S13-374: 同一场景多种来源；同一文件匹配带声明与不带声明的条目', () => {
    const a = verify(sc(['infra/**', { path: 'infra/router.toml', covered_by: ['S08'] }], { changes: { 'infra/router.toml': 'a = 1\n' } }));
    expect(a.data.layers.shared_paths.covered).toEqual([{ file: 'infra/router.toml', scenarios: ['S08'] }]);
    expect(a.data.layers.shared_paths.uncovered).toEqual([]);
    expect(warningCodes(a.data)).not.toContain('layered_shared_change_unverified');
    const b = verify(sc([{ path: 'infra/**', covered_by: ['S02', 'S08'] }], { changes: { 'infra/a.toml': 'a = 1\n' } }));
    expect(sourcesOf(b.data, 'S02')).toEqual(['declared', 'shared_path']);
    expect(sourcesOf(b.data, 'S08')).toEqual(['shared_path']);
    expect(b.data.layers.shared_paths.covered[0].scenarios).toEqual(['S02', 'S08']);
  });

  it('UT-S13-375: 多个改动文件各自判断', () => {
    const run = verify(sc(['**/package.json', { path: 'infra/**', covered_by: ['S08'] }], {
      changes: { 'package.json': '{}\n', 'infra/router.toml': 'a = 1\n' },
    }));
    expect(run.data.layers.expansion).toEqual(NONE);
    expect(run.data.layers.shared_paths.covered).toEqual([{ file: 'infra/router.toml', scenarios: ['S08'] }]);
    expect(run.data.layers.shared_paths.uncovered.map((u: any) => u.file)).toEqual(['package.json']);
    for (const id of S08) expect(executedOf(run), id).toContain(id);
    expect(warningOf(run.data, 'layered_shared_change_unverified')?.files).toEqual(['package.json']);
  });

  it('UT-S13-376: 声明接不住：场景不存在、没有自动化用例', () => {
    const change = { changes: { 'infra/router.toml': 'a = 1\n' } };
    const arms: Array<[string, string, string]> = [['S99', 'scenario_not_found', '①'], ['S09', 'no_automated_cases', '②']];
    for (const [scenario, reason, name] of arms) {
      const run = verify(sc([{ path: 'infra/**', covered_by: [scenario] }], change));
      expect(run.data.layers.expansion, name).toEqual(NONE);
      const unusable = [{ path: 'infra/**', scenario, reason }];
      expect(run.data.layers.shared_paths.unusable_declarations, name).toEqual(unusable);
      expect(run.data.layers.shared_paths.covered, name).toEqual([]);
      expect(run.data.layers.shared_paths.uncovered.map((u: any) => u.file), name).toEqual(['infra/router.toml']);
      expect(warningOf(run.data, 'layered_coverage_declaration_unusable')?.declarations, name).toEqual(unusable);
      expect(warningCodes(run.data), name).toContain('layered_shared_change_unverified');
      expect(executedOf(run), name).toEqual(P_DEFAULT);
    }
    const mixed = verify(sc([{ path: 'infra/**', covered_by: ['S99', 'S08'] }], change));
    expect(mixed.data.layers.shared_paths.covered).toEqual([{ file: 'infra/router.toml', scenarios: ['S08'] }]);
    expect(mixed.data.layers.shared_paths.unusable_declarations).toEqual([{ path: 'infra/**', scenario: 'S99', reason: 'scenario_not_found' }]);
    for (const id of S08) expect(executedOf(mixed), id).toContain(id);
    expect(warningCodes(mixed.data)).toContain('layered_coverage_declaration_unusable');
    expect(warningCodes(mixed.data)).not.toContain('layered_shared_change_unverified');
  });

  it('UT-S13-378: 验收配置：相关变化警告、无关变化不记录、测试命令变化后按工作区配置执行', () => {
    const a = sc(undefined);
    editConfig(a.root, (cfg: any) => { cfg.description = 'changed'; });
    const runA = verify(a);
    expect(runA.data.layers.shared_paths).toBeUndefined();
    expect(warningCodes(runA.data)).not.toContain('layered_shared_change_unverified');

    // ② 测试命令指向一份等价入口的副本，调用记录写到另一个文件
    const b = sc(undefined);
    const runnerCopy = readFileSync(join(b.root, 'tools/lv-runner.mjs'), 'utf8');
    put(b.root, 'tools/lv-runner-copy.mjs', runnerCopy);
    git(b.root, ['add', '-A']);
    git(b.root, ['commit', '-qm', 'copy runner']);
    editConfig(b.root, (cfg: any) => { cfg.verify.pre_run_command = 'node tools/lv-runner-copy.mjs project'; });
    const copyLog = join(b.outside, 'copy-calls.jsonl');
    const runB = verify(b, { env: { LV_LOG: copyLog } });
    expect(runB.data.layers.expansion.level).toBe('none');
    expect(runB.data.layers.shared_paths.uncovered).toEqual([{ file: CONFIG, kind: 'verify_config', detail: `${CONFIG}（verify）` }]);
    expect(warningCodes(runB.data)).toContain('layered_shared_change_unverified');
    const copyCalls = readFileSync(copyLog, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
    expect(copyCalls.length).toBeGreaterThan(0);
    expect(runB.calls).toEqual([]);
    expect(Array.from(new Set(copyCalls.flatMap((c: any) => c.executed))).sort()).toEqual(P_DEFAULT);

    const c = sc(undefined);
    const yaml = join(c.root, 'logos/logos-project.yaml');
    writeFileSync(yaml, `${readFileSync(yaml, 'utf8')}resource_index:\n  - path: logos/resources/verify/a.md\n    desc: a\n`);
    const runC = verify(c);
    expect(runC.data.layers.shared_paths).toBeUndefined();
  });

  it('UT-S13-379: 起点不可用判失败、没有活跃提案仍然全量，都不输出覆盖明细', () => {
    const paths = [{ path: 'infra/**', covered_by: ['S08'] }];
    // ① 起点不可用：执行前判 FAIL（layered-decl-fail-and-flow-timeline，§2.120.2）
    const a = verify(sc(paths, { guard: 'no-base', changes: { 'infra/router.toml': 'a = 1\n' } }));
    expect(a.data.gate.reason).toBe('layered_base_ref_unavailable');
    expect(a.data.layers.base_ref.code).toBe('base_ref_missing');
    expect(a.calls).toHaveLength(0);
    expect(a.data.layers.shared_paths).toBeUndefined();
    const f = sc(paths);
    rmSync(join(f.root, 'logos/.openlogos-guard'));
    put(f.root, 'infra/router.toml', 'a = 1\n');
    const b = verify(f);
    expect(b.data.layers.expansion.level).toBe('full');
    expect(b.data.layers.expansion.reasons.map((r: any) => r.code)).toEqual(['no_active_change']);
    expect(executedOf(b)).toEqual(ALL_SC);
    expect(b.data.layers.shared_paths).toBeUndefined();
    for (const run of [a, b]) expect(warningCodes(run.data)).not.toContain('layered_shared_change_unverified');
  });

  it('UT-S13-380: 同一份覆盖配置下：常规填报执行声明的场景，要求全量时执行全部用例', () => {
    const paths = [{ path: '**/package.json', covered_by: ['S08'] }, '**/package-lock.json'];
    const changes = { 'package.json': '{}\n', 'package-lock.json': '{}\n' };
    const f = sc(paths, { changes });
    const normal = verify(f);
    expect(normal.data.layers.expansion).toEqual(NONE);
    expect(executedOf(normal)).toEqual(sorted([...P_DEFAULT, ...S08]));
    expect(normal.data.layers.shared_paths.uncovered.map((u: any) => u.file)).toEqual(['package-lock.json']);
    expect(warningCodes(normal.data)).toContain('layered_shared_change_unverified');
    setDeclaration(f, declarationYaml({ shared: 'true' }));
    const full = verify(f);
    expect(full.data.layers.expansion.level).toBe('full');
    expect(full.data.layers.expansion.reasons.map((r: any) => r.code)).toEqual(['shared_change_declared']);
    expect(executedOf(full)).toEqual(ALL_SC);
    expect(full.data.layers.shared_paths).toEqual({
      covered: [{ file: 'package.json', scenarios: ['S08'] }],
      uncovered: [{ file: 'package-lock.json', kind: 'shared_path', detail: 'package-lock.json' }],
      unusable_declarations: [],
    });
    expect(warningCodes(full.data)).not.toContain('layered_shared_change_unverified');
  });

  it('UT-S13-381: 提案没有改动共享路径与验收配置时输出不变', () => {
    const withObject = verify(sc([{ path: 'infra/**', covered_by: ['S08'] }]));
    expect(withObject.data.layers.shared_paths).toBeUndefined();
    for (const s of withObject.data.layers.affected.scenarios) for (const src of s.sources) expect(['declared', 'delta']).toContain(src);
    expect(warningCodes(withObject.data)).not.toContain('layered_shared_change_unverified');
    expect(warningCodes(withObject.data)).not.toContain('layered_coverage_declaration_unusable');
    expect(withObject.data.layers.expansion).toEqual(NONE);
    expect(withObject.data.layers.expansion.modules).toBeUndefined();
    expect(withObject.report).not.toContain('共享路径改动');
    // 改回缺省清单（字符串形态）后，分层、门禁、计数与警告逐字段相同
    const plain = verify(sc(undefined));
    // layered-lite-tier：两个夹具项目的提交号不同，全量回归提醒的 head 不参与比较
    const sameHead = (layers: any) => ({ ...layers, release_debt: { ...layers.release_debt, head: '<HEAD>' } });
    expect(sameHead(withObject.data.layers)).toEqual(sameHead(plain.data.layers));
    expect(withObject.data.gate).toEqual(plain.data.gate);
    expect(withObject.data.summary).toEqual(plain.data.summary);
    expect(withObject.data.warnings).toEqual(plain.data.warnings);
  });

  it('UT-S13-393: 警告不改变门禁结论（layered-two-tier-scope 修改）', () => {
    const paths = ['**/package.json', { path: 'infra/**', covered_by: ['S99'] }];
    const changes = { 'package.json': '{}\n', 'infra/router.toml': 'a = 1\n' };
    const ok = verify(sc(paths, { changes }));
    // P 内的 UT-S01-01 失败（S02 只来自声明，已不在 P 内）
    const bad = verify(sc(paths, { changes, script: { cases: { 'UT-S01-01': 'fail' } }, verify: { rerun_failed: { enabled: false } } }));
    for (const run of [ok, bad]) {
      expect(warningCodes(run.data)).toContain('layered_shared_change_unverified');
      expect(warningCodes(run.data)).toContain('layered_coverage_declaration_unusable');
    }
    expect(ok.data.gate).toEqual({ result: 'PASS', reason: null });
    expect(ok.status).toBe(0);
    expect(bad.data.gate).toEqual({ result: 'FAIL', reason: 'failed_cases' });
    expect(bad.status).toBe(1);
  });

  it('UT-S13-394: git 调用失败的位置决定结果：取不到改动清单时判起点不可用，只读不到配置旧内容时列入警告', () => {
    const describeOnly = (root: string) => editConfig(root, (cfg: any) => { cfg.description = 'changed after baseRef'; });
    const inject = (pattern: string) => ({ [TEST_TIMEOUT_INJECT_ENV]: JSON.stringify([pattern]) });
    // ① 收集改动文件的调用超时
    const a = sc(undefined);
    describeOnly(a.root);
    const runA = verify(a, { env: inject('diff --name-status') });
    expect(runA.data.gate.reason).toBe('layered_base_ref_unavailable');
    expect(runA.data.layers.base_ref.code).toBe('diff_failed');
    expect(runA.calls).toHaveLength(0);
    expect(runA.data.layers.shared_paths).toBeUndefined();
    // ② 只让读取 baseRef 中 logos.config.json 内容的调用超时
    const detail = `${CONFIG}（提案起点中的内容读取失败）`;
    const b = sc(undefined);
    describeOnly(b.root);
    const runB = verify(b, { env: inject(`:./${CONFIG}`) });
    expect(runB.data.layers.expansion).toEqual(NONE);
    expect(runB.data.layers.shared_paths.uncovered).toEqual([{ file: CONFIG, kind: 'verify_config', detail }]);
    expect(warningCodes(runB.data)).toContain('layered_shared_change_unverified');
    expect(executedOf(runB)).toEqual(P_DEFAULT);
    // ③ 夹具 MS（分层关闭）下同 ②：按模块限定范围照旧回落，detail 逐字相同
    const root = createScopeProject() as string;
    msRoots.push(root);
    msProposal(root);
    describeOnly(root);
    const runC = runMsVerify(CLI, root, { env: inject(`:./${CONFIG}`) }) as any;
    expect(runC.data.scope.mode).toBe('fallback-full');
    expect(runC.data.scope.fallback_reason).toEqual({ code: 'shared_config_changed', detail });
    expect(runC.data.layers).toBeUndefined();
  });
});

describe('S13 共享路径的覆盖声明 — 切片 checkpoint、发布级与未开启分层', () => {
  /** 切片变体：本提案新增 UT-S90-01～03，slice-a 拥有 01、02，slice-b 拥有 03（同 S32 夹具 LS）。 */
  function scSliced(sliceScope: 'baseline' | 'owned'): Lv {
    const a = ['UT-S90-01', 'UT-S90-02'];
    const b = ['UT-S90-03'];
    const tasks = ['# 实现任务', '', '## [delta] 规格变更', '- [x] 已合并', '', '## [code] 代码实现',
      `- [ ] 切片1：能力 a（覆盖 ${a.join('、')}）`, `- [ ] 切片2：能力 b（覆盖 ${b.join('、')}）`, ''].join('\n');
    const f = sc([{ path: 'infra/**', covered_by: ['S08'] }], {
      change: { target: 'core-S90-test-cases.md', added: [...a, ...b] }, tasks,
      verify: { slice_scope: sliceScope }, changes: { 'infra/router.toml': 'a = 1\n' },
    });
    writeFileSync(join(f.proposalDir!, 'SLICES_APPROVED'), '');
    const spec = 'logos/resources/test/core-S90-test-cases.md';
    const slicesFile = join(f.proposalDir!, 'slices.json');
    writeFileSync(slicesFile, JSON.stringify({ slices: [
      { slice_id: 'slice-a', task_text: `切片1：能力 a（覆盖 ${a.join('、')}）`, owned_test_ids: a, runner_selectors: a, spec_targets: [spec] },
      { slice_id: 'slice-b', task_text: `切片2：能力 b（覆盖 ${b.join('、')}）`, owned_test_ids: b, runner_selectors: b, spec_targets: [spec] },
    ] }, null, 2));
    planSlices(f.root, slicesFile);
    return f;
  }

  it('UT-S13-386: 切片 checkpoint：baseline 范围并入覆盖场景，owned 范围不变（layered-two-tier-scope 修改）', () => {
    const base = verify(scSliced('baseline'));
    expect(base.data.verify_mode).toBe('slice-checkpoint');
    const exec = base.data.layers.execution.ids;
    // 基线部分 = (A′ ∪ MP) 去掉 pending：主链路 + 覆盖场景 S08；S90 没有既有用例；只来自声明的 S02 不纳入
    expect([...exec].sort()).toEqual(['UT-S03-01', ...S08, 'UT-S90-01', 'UT-S90-02'].sort());
    expect(sourcesOf(base.data, 'S02')).toEqual(['declared']);
    for (const id of ['UT-S02-01', 'UT-S02-02', 'UT-S90-03']) expect(exec, id).not.toContain(id);
    expect(executedOf(base)).toEqual([...exec].sort());
    for (const id of ['UT-S02-01', 'UT-S02-02']) expect(executedOf(base), id).not.toContain(id);
    expect(base.data.layers.total.ids).toEqual(expect.arrayContaining(S08));
    for (const id of ['UT-S02-01', 'UT-S02-02']) expect(base.data.layers.total.ids, id).not.toContain(id);
    expect(base.data.layers.shared_paths.covered).toEqual([{ file: 'infra/router.toml', scenarios: ['S08'] }]);
    const owned = verify(scSliced('owned'));
    expect(owned.data.verify_mode).toBe('slice-checkpoint');
    expect(owned.data.layers.execution.ids).toEqual(['UT-S90-01', 'UT-S90-02']);
    for (const id of S08) expect(owned.data.layers.execution.ids, id).not.toContain(id);
  });

  it('UT-S13-387: 发布级验收不读取共享路径与覆盖声明', () => {
    const f = sc([{ path: 'infra/**', covered_by: ['S99'] }], { rel: true });
    const run = verify(f, { args: ['--release', '--format', 'json'] });
    expect(run.data.level).toBe('release');
    expect(run.data.layers).toBeUndefined();
    // LV-rel 没有活跃提案，也就没有提案新增的 UT-S01-04
    expect(executedOf(run)).toEqual(ALL_SC.filter(id => id !== 'UT-S01-04'));
    expect(warningCodes(run.data)).not.toContain('layered_coverage_declaration_unusable');
    expect(warningCodes(run.data)).not.toContain('layered_shared_change_unverified');
  });

  it('UT-S13-388: 未开启分层时按模块限定范围的回落不变', () => {
    const root = createScopeProject() as string;
    msRoots.push(root);
    // 配置中写有覆盖声明但分层未开启（不生效），在建立提案之前提交
    editConfig(root, (cfg: any) => { cfg.verify.layered = { shared_paths: [{ path: 'infra/**', covered_by: ['S01'] }] }; });
    git(root, ['add', '-A']);
    git(root, ['commit', '-qm', 'config']);
    msProposal(root);
    editConfig(root, (cfg: any) => { cfg.verify.modules.core.pre_run_command = 'node tools/rec.cjs core@x'; });
    const run = runMsVerify(CLI, root) as any;
    expect(run.data.scope.mode).toBe('fallback-full');
    expect(run.data.scope.fallback_reason.code).toBe('shared_config_changed');
    expect(run.data.layers).toBeUndefined();
    expect(run.calls.map((c: any) => c.label).sort()).toEqual(['core@x', 'portal-web']);
    for (const code of ['layered_shared_change_unverified', 'layered_coverage_declaration_unusable']) expect(warningCodes(run.data)).not.toContain(code);
  });
});

describe('S13 共享路径的覆盖声明 — 报告、历史与 schema', () => {
  it('UT-S13-390: 验收报告与文本输出展示覆盖明细', () => {
    const f = sc(['**/package.json', { path: 'infra/**', covered_by: ['S08'] }], {
      changes: { 'package.json': '{}\n', 'infra/router.toml': 'a = 1\n' },
    });
    const text = verify(f, { args: [] });
    // 终端文本：未验证警告列出文件（code-r1 F3）
    expect(text.stdout).toContain('layered_shared_change_unverified: package.json');
    const report = text.report!;
    expect(report).toContain('### 共享路径改动 / Shared Path Changes');
    expect(report).toContain('`infra/router.toml` → S08');
    expect(report).toContain('`package.json`');
    expect(report).toContain('没有被针对性验证，由发布级验收覆盖');
    expect(report).toContain('S08（shared_path）');
    expect(report).not.toContain('LV-RUNNER-OUTPUT');
    const g = sc([{ path: 'infra/**', covered_by: ['S99'] }], { changes: { 'infra/router.toml': 'a = 1\n' } });
    const unusableText = verify(g, { args: [] });
    // 终端文本：不可用声明警告列出 glob、场景与原因（code-r1 F3）
    expect(unusableText.stdout).toContain('layered_coverage_declaration_unusable: infra/** → S99 (scenario_not_found)');
    const unusable = unusableText.report!;
    expect(unusable).toContain('不可用的覆盖声明');
    expect(unusable).toContain('`infra/**` → S99（`scenario_not_found`）');
  });

  it('UT-S13-391: 旧记录中的 shared_path_changed 照常可读', async () => {
    const f = sc(undefined);
    writeHistory(f.root, [record(10, { layers: L('full', 9, 9, 0) })]);
    const env = lvEnv(f);
    const list = spawnSync(process.execPath, [CLI, 'history', 'list', '--format', 'json', '--limit', '50'], { cwd: f.root, encoding: 'utf8', env });
    const listData = JSON.parse((list.stdout ?? '').trim().split('\n').pop()!).data;
    expect(list.status).toBe(0);
    expect(JSON.stringify(listData)).toContain('20261128T1110');
    expect(JSON.stringify(listData.warnings ?? [])).not.toContain('verification_history_corrupt');
    const st = spawnSync(process.execPath, [CLI, 'layered', 'status', '--format', 'json'], { cwd: f.root, encoding: 'utf8', env });
    const stData = JSON.parse((st.stdout ?? '').trim().split('\n').pop()!).data;
    expect(stData.last_run).toMatchObject({ result: 'unknown', reason: 'expanded_to_full' });
    // 0.16.32 形态的 verify 输出（扩大原因含 shared_path_changed）仍通过 schema；本变更后的输出同样通过
    const now = verify(sc([{ path: 'infra/**', covered_by: ['S08'] }], { changes: { 'infra/router.toml': 'a = 1\n' } })).data;
    expect(sourcesOf(now, 'S08')).toEqual(['shared_path']);
    const ok = await validate(schemaId, now);
    expect(ok.valid, JSON.stringify(ok).slice(0, 400)).toBe(true);
    const old = JSON.parse(JSON.stringify(now));
    delete old.layers.shared_paths;
    old.layers.affected.scenarios = old.layers.affected.scenarios.filter((s: any) => !s.sources.includes('shared_path'));
    old.layers.expansion = { level: 'full', reasons: [{ code: 'shared_path_changed', detail: 'package.json' }] };
    const legacy = await validate(schemaId, old);
    expect(legacy.valid, JSON.stringify(legacy).slice(0, 400)).toBe(true);
  });
});

describe('S13 共享路径的覆盖声明 — 场景测试', () => {
  it('ST-S13-75: 端到端：改动没有声明的共享文件，不回到全量并被写明', () => {
    const f = sc(undefined, { changes: { 'package.json': '{}\n' }, script: { cases: { 'UT-S03-02': 'fail' } } });
    const run = verify(f);
    expect(run.status).toBe(0);
    expect(run.data.gate.result).toBe('PASS');
    expect(run.data.layers.expansion.level).toBe('none');
    expect(warningCodes(run.data)).toContain('layered_shared_change_unverified');
    expect(executedOf(run)).toEqual(P_DEFAULT);
    expect(run.report).toContain('`package.json`');
    expect(run.report).toContain('没有被针对性验证，由发布级验收覆盖');
    expect(run.report).toContain('提案级通过不等于可以发布');
    const list = spawnSync(process.execPath, [CLI, 'history', 'list', '--format', 'json', '--limit', '5'], { cwd: f.root, encoding: 'utf8', env: lvEnv(f) });
    const data = JSON.parse((list.stdout ?? '').trim().split('\n').pop()!).data;
    const mine = (data.runs ?? data.records ?? data.items ?? []).find((r: any) => r.run_id === run.data.history.run_id);
    expect(mine?.layers?.expansion_level).toBe('none');
  });

  it('ST-S13-76: 端到端：声明覆盖后，声明场景的用例被执行并能拦住回归', () => {
    const f = sc([{ path: '**/package.json', covered_by: ['S08'] }], {
      changes: { 'package.json': '{}\n' }, script: { cases: { 'UT-S08-02': 'fail' } }, verify: { rerun_failed: { enabled: false } },
    });
    const first = verify(f);
    expect(first.data.layers.expansion.level).toBe('none');
    for (const id of S08) expect(executedOf(first), id).toContain(id);
    expect(first.data.gate).toEqual({ result: 'FAIL', reason: 'failed_cases' });
    expect(first.data.failed_cases.map((c: any) => c.id)).toContain('UT-S08-02');
    expect(executedOf(first)).not.toContain('UT-S03-02');
    expect(executedOf(first)).not.toContain('UT-S04-02');
    setScript(f, { mode: 'narrow' });
    const second = verify(f);
    expect(second.data.gate.result).toBe('PASS');
    expect(warningCodes(second.data)).not.toContain('layered_shared_change_unverified');
  });
});
