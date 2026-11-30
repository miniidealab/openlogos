/**
 * verify-precheck-not-loop-iter 切片 1：环境与分层问题不计入活跃提案的修复迭代。
 * 用例 ID 与 logos/resources/test/core-S27-test-cases.md「八、环境与分层问题不计入修复迭代」严格对齐：
 * 切片 1：UT-S27-41～50、UT-S27-57、UT-S27-58、ST-S27-14、ST-S27-15；
 * 切片 2：UT-S27-51～56、UT-S27-59～61、ST-S27-16。
 * 测试结果由全局 OpenLogos reporter（vitest.config.ts 注册）写入 logos/resources/verify/test-results.jsonl。
 *
 * 夹具：
 * - vsMerged（真实 merge 的活跃提案，经 dist CLI 执行）：四种原因与真实失败的账本追加判定；
 * - 循环夹具（in-process）：需要代码、无 delta 完成回执、切片已批准，implement loop 真实进入，按账本末行判绿；
 * - 切片夹具（in-process）：有效 manifest 的切片 checkpoint。
 */
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { cleanupVsMerged, runCli, vsMerged, VS_NEW_ID } from './vs-merged-fixture.js';
import { captureConsole, makeTempRoot, mockCwd, mockProcessExit, scaffoldProject, takeExitCode, withCompleteClarification } from './helpers.js';
import { status } from '../src/commands/status.js';
import { next } from '../src/commands/next.js';
import { verify, acquireExemptLock } from '../src/commands/verify.js';
import {
  appendSliceCheckpoint, computeSpecFingerprint, computeTaskFingerprint, deriveSliceVerificationState,
  writeTestSliceManifestAtomic, type TestSliceManifestV1,
} from '../src/lib/test-slice-manifest.js';
import { buildTestChangeSet } from '../src/lib/test-change-set.js';
import { runBranchSync } from '../src/lib/branch-sync.js';
import { formalFinalResult } from '../src/lib/flow-loop-derive.js';
import { acquireReadLockWithRetry, releaseLock } from '../src/lib/baseline-seed-txn.js';

vi.setConfig({ testTimeout: 120_000 });
afterAll(() => cleanupVsMerged());
const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

const ENV = 'VPNL_TOKEN';

// ── 通用 ──
type Row = { iter: number; node: string; result: 'pass' | 'fail'; module: string; timestamp: string };
const row = (iter: number, result: 'pass' | 'fail'): Row => ({ iter, node: 'verify', result, module: 'core', timestamp: '2026-11-30T00:00:00Z' });
function writeLedger(path: string, rows: Row[]) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, rows.map(r => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''));
}
const read = (p: string) => (existsSync(p) ? readFileSync(p, 'utf8') : null);
const ledgerRows = (p: string) => (read(p) ?? '').split('\n').filter(Boolean).map(l => JSON.parse(l));
function historyFiles(root: string): string[] {
  const d = join(root, 'logos', 'resources', 'verify', 'history');
  return existsSync(d) ? readdirSync(d).filter(n => n.endsWith('.json')).sort() : [];
}
function lastHistory(root: string): any {
  const files = historyFiles(root);
  return JSON.parse(readFileSync(join(root, 'logos', 'resources', 'verify', 'history', files[files.length - 1]), 'utf8'));
}

// ── vsMerged（dist CLI）──
type Vs = ReturnType<typeof vsMerged>;
function cliVerify(f: Vs, env: Record<string, string | undefined> = {}, args: string[] = []) {
  const r = runCli(f.root, ['verify', '--format', 'json', ...args], { VS_RAN: f.ran, ...env });
  const line = (r.stdout ?? '').trim().split('\n').pop() ?? '';
  return { status: r.status, data: line.startsWith('{') ? JSON.parse(line).data : null, stderr: r.stderr ?? '' };
}
function withProposalAcceptance(f: Vs, decl: string) {
  const p = join(f.proposalDir, 'proposal.md');
  writeFileSync(p, readFileSync(p, 'utf8').replace('- 自动验收环境要求：无', `- 自动验收环境要求：${decl}`));
}

// ── 循环夹具（in-process）──
const LOOP_SLUG = 'vpnl-loop';
const LOOP_ID = 'UT-S99-01';
const LOOP_ID_2 = 'UT-S99-02';
const RUNNER = `const fs = require('fs');
fs.mkdirSync('logos/resources/verify', { recursive: true });
const st = process.env.VPNL_RESULT || 'pass';
const rows = [['${LOOP_ID}', st === 'mixed' ? 'pass' : st], ['${LOOP_ID_2}', st === 'mixed' ? 'fail' : st]];
fs.writeFileSync('logos/resources/verify/test-results.jsonl', rows.map(([id, s]) => JSON.stringify({ id, status: s, ...(s === 'fail' ? { error: 'x' } : {}) })).join('\\n') + '\\n');
if (process.env.VPNL_EXIT) process.exit(Number(process.env.VPNL_EXIT));
`;
interface LoopFx { root: string; dir: string; ledger: string }
function patchConfig(root: string, patch: (cfg: any) => void) {
  const p = join(root, 'logos', 'logos.config.json');
  const cfg = JSON.parse(readFileSync(p, 'utf8'));
  patch(cfg);
  writeFileSync(p, JSON.stringify(cfg, null, 2));
}
function loopFixture(opts: { maxIters: number; until?: 'tests_green'; rows?: Array<'pass' | 'fail'>; lifecycle?: 'launched' | 'initial' }): LoopFx {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  scaffoldProject(root, { locale: 'zh' });
  const lifecycle = opts.lifecycle ?? 'launched';
  writeFileSync(join(root, 'logos', 'logos-project.yaml'),
    `project:\n  name: t\nmodules:\n  - id: core\n    name: core\n    lifecycle: ${lifecycle}\n`);
  writeFileSync(join(root, 'logos', 'resources', 'test', 'core-S99-test-cases.md'), `# S99\n\n| ID | 描述 |\n|----|----|\n| ${LOOP_ID} | demo |\n| ${LOOP_ID_2} | demo |\n`);
  writeFileSync(join(root, 'tools-run.cjs'), RUNNER);
  patchConfig(root, cfg => {
    cfg.verify = { ...(cfg.verify ?? {}), result_path: 'logos/resources/verify/test-results.jsonl', pre_run_command: 'node tools-run.cjs', sandbox_mode: 'off', requirements: { env: [ENV] } };
  });
  mkdirSync(join(root, 'logos', 'flow'), { recursive: true });
  writeFileSync(join(root, 'logos', 'flow', `${lifecycle}.yaml`), [`extends: builtin:${lifecycle}@v1`, 'overlay:', '  - op: set-loop', '    subflow: implement',
    `    set: { max_iters: ${opts.maxIters}${opts.until ? `, until: ${opts.until}` : ''} }`].join('\n'));
  let dir = '';
  let ledger = join(root, 'logos', 'resources', 'verify', 'LOOP_ITERS');
  if (lifecycle === 'launched') {
    dir = join(root, 'logos', 'changes', LOOP_SLUG);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(root, 'logos', '.openlogos-guard'), JSON.stringify({ activeChange: LOOP_SLUG, module: 'core' }));
    writeFileSync(join(dir, 'proposal.md'), withCompleteClarification(['# 变更提案：loop', '', '## 变更原因', 'x。', '', '## 变更类型', '代码级', '',
      '## 变更范围', '- 影响：core', '', '## 部署影响', '- 是否需要部署：否', '- 部署原因：纯代码', '- 影响环境：无',
      '- 是否涉及数据迁移：否', '- 是否需要回滚预案：否', '- 是否需要 smoke：否', '', '## 变更概述', '概述。'].join('\n')));
    writeFileSync(join(dir, 'tasks.md'), '# 实现任务\n\n## [code] 代码实现\n- [x] 实现 x\n');
    writeFileSync(join(dir, 'PLAN_APPROVED'), '{}');
    writeFileSync(join(dir, 'SPEC_MERGED'), '{"type":"no_delta_spec_complete"}\n');
    writeFileSync(join(dir, 'SLICES_APPROVED'), '');
    ledger = join(dir, 'LOOP_ITERS');
  }
  if (opts.rows?.length) writeLedger(ledger, opts.rows.map((r, i) => row(i + 1, r)));
  return { root, dir, ledger };
}
function withEnv<T>(env: Record<string, string | undefined>, fn: () => T): T {
  const saved: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(env)) { saved[k] = process.env[k]; if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  try { return fn(); } finally {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
}
function runVerify(root: string, env: Record<string, string | undefined> = {}): any {
  return runVerifyEnvelope(root, env)?.data;
}
function runVerifyEnvelope(root: string, env: Record<string, string | undefined> = {}): any {
  return withEnv(env, () => {
    const restore = mockCwd(root); const cap = captureConsole(); const ex = mockProcessExit();
    try { verify('json'); } catch { /* exit */ } finally { ex.mockRestore(); cap.restore(); restore(); takeExitCode(); }
    return [...cap.logs, ...cap.errors].map(l => { try { return JSON.parse(l); } catch { return null; } }).find(x => x?.command === 'verify');
  });
}
function runStatus(root: string): any {
  const restore = mockCwd(root); const cap = captureConsole(); const ex = mockProcessExit();
  try { status('json'); } finally { ex.mockRestore(); cap.restore(); restore(); }
  return JSON.parse(cap.logs.at(-1)!).data;
}
async function runNext(root: string, auto = false): Promise<any> {
  const restore = mockCwd(root); const cap = captureConsole(); const ex = mockProcessExit();
  try { await next('json', undefined, auto); } finally { ex.mockRestore(); cap.restore(); restore(); }
  return JSON.parse(cap.logs.at(-1)!).data;
}
const loopState = (root: string) => runStatus(root).modules[0].loop_state;
const EXHAUSTED = 'gate:implement:loop-exhausted';
const ESCALATE_TEXT = '升级人类确认';

// ── 一、四种原因不追加且其余产物不变 ──
describe('S27 环境与分层问题不计入修复迭代：账本追加', () => {
  it('UT-S27-41: 环境未就绪不追加且其余产物不变', () => {
    const f = vsMerged({ verify: { requirements: { env: [ENV] } } });
    const ledger = join(f.proposalDir, 'LOOP_ITERS');
    writeLedger(ledger, [row(1, 'fail')]);
    writeFileSync(join(f.proposalDir, 'VERIFY_PASS'), '');
    writeFileSync(join(f.proposalDir, 'DEPLOY_DONE'), '');
    const before = read(ledger);
    const historyBefore = historyFiles(f.root).length;
    const r = cliVerify(f, { [ENV]: undefined });
    expect(r.status).toBe(1);
    expect(r.data.gate).toEqual({ result: 'FAIL', reason: 'verify_env_not_ready' });
    expect(read(ledger)).toBe(before);
    expect(existsSync(join(f.proposalDir, 'VERIFY_FAIL'))).toBe(true);
    expect(existsSync(join(f.proposalDir, 'VERIFY_PASS'))).toBe(false);
    expect(existsSync(join(f.proposalDir, 'DEPLOY_DONE'))).toBe(false);
    expect(existsSync(join(f.root, 'logos', 'resources', 'verify', 'acceptance-report.md'))).toBe(true);
    expect(historyFiles(f.root).length).toBe(historyBefore + 1);
    expect(lastHistory(f.root)).toMatchObject({ kind: 'verify', gate: { result: 'FAIL', reason: 'verify_env_not_ready' } });
  });

  it('UT-S27-42: 验收标准未声明不追加', () => {
    const f = vsMerged();
    withProposalAcceptance(f, '`check:db-ready`');
    const ledger = join(f.proposalDir, 'LOOP_ITERS');
    writeLedger(ledger, [row(1, 'fail')]);
    writeFileSync(join(f.proposalDir, 'VERIFY_PASS'), '');
    const before = read(ledger);
    const r = cliVerify(f);
    expect(r.data.gate).toEqual({ result: 'FAIL', reason: 'acceptance_requirement_undeclared' });
    expect(read(ledger)).toBe(before);
    expect(existsSync(join(f.proposalDir, 'VERIFY_FAIL'))).toBe(true);
    expect(existsSync(join(f.proposalDir, 'VERIFY_PASS'))).toBe(false);
  });

  it('UT-S27-43: 要求配置非法不追加', () => {
    const f = vsMerged({ verify: { requirements: { env: 'X' } } });
    const ledger = join(f.proposalDir, 'LOOP_ITERS');
    writeLedger(ledger, [row(1, 'fail')]);
    writeFileSync(join(f.proposalDir, 'VERIFY_PASS'), '');
    const before = read(ledger);
    const r = cliVerify(f);
    expect(r.data.gate).toEqual({ result: 'FAIL', reason: 'verify_requirements_invalid' });
    expect(read(ledger)).toBe(before);
    expect(existsSync(join(f.proposalDir, 'VERIFY_FAIL'))).toBe(true);
    expect(existsSync(join(f.proposalDir, 'VERIFY_PASS'))).toBe(false);
  });

  it('UT-S27-44: 用例分层错误不追加；同时有失败按真实失败计次', () => {
    const f = vsMerged();
    const ledger = join(f.proposalDir, 'LOOP_ITERS');
    writeLedger(ledger, [row(1, 'fail')]);
    const before = read(ledger);
    const r1 = cliVerify(f, { VS_SKIP: VS_NEW_ID });
    expect(r1.data.gate).toEqual({ result: 'FAIL', reason: 'case_tier_mismatch' });
    expect(r1.data.tier_mismatch_cases.map((c: any) => c.id)).toEqual([VS_NEW_ID]);
    expect(read(ledger)).toBe(before);
    const r2 = cliVerify(f, { VS_SKIP: VS_NEW_ID, VS_FAIL: 'UT-S01-01' });
    expect(r2.data.gate.reason).toBe('failed_cases');
    expect(r2.data.tier_mismatch_cases.map((c: any) => c.id)).toEqual([VS_NEW_ID]);
    const rows = ledgerRows(ledger);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ iter: 2, result: 'fail' });
  });

  it('UT-S27-45: 真实失败与 PASS 照常计次', () => {
    const f = loopFixture({ maxIters: 10, until: 'tests_green' });
    const a = runVerify(f.root, { [ENV]: 'set', VPNL_RESULT: 'fail' });
    expect(a.gate.reason).toBe('failed_cases');
    const b = runVerify(f.root, { [ENV]: 'set', VPNL_RESULT: 'pass', VPNL_EXIT: '3' });
    expect(b.gate.reason).toBe('pre_run_failed');
    const c = runVerify(f.root, { [ENV]: 'set', VPNL_RESULT: 'pass' });
    expect(c.gate.result).toBe('PASS');
    expect(ledgerRows(f.ledger).map(r => [r.iter, r.result])).toEqual([[1, 'fail'], [2, 'fail'], [3, 'pass']]);
  });
});

// ── 二、预算与收敛 ──
describe('S27 环境与分层问题不计入修复迭代：预算与收敛', () => {
  it('UT-S27-46: 只剩一次预算时环境停点不耗尽', async () => {
    const f = loopFixture({ maxIters: 3, rows: ['fail', 'fail'] });
    runVerify(f.root, { [ENV]: undefined });
    const n1 = await runNext(f.root);
    expect(n1.modules[0].loop_state).toMatchObject({ iteration: 2, escalated: false });
    expect(n1.action).not.toContain(ESCALATE_TEXT);
    expect((await runNext(f.root, true)).gate_id).not.toBe(EXHAUSTED);
    runVerify(f.root, { [ENV]: 'set', VPNL_RESULT: 'fail' });
    const n2 = await runNext(f.root);
    expect(n2.modules[0].loop_state).toMatchObject({ iteration: 3, escalated: true });
    expect(n2.action).toContain(ESCALATE_TEXT);
    expect((await runNext(f.root, true)).gate_id).toBe(EXHAUSTED);
    // code-r1 F1：补齐环境后一过一败（同轮有局部通过结果）——已耗尽的循环仍走耗尽门，不被 repair 诊断覆盖
    const g = loopFixture({ maxIters: 3, rows: ['fail', 'fail'] });
    runVerify(g.root, { [ENV]: undefined });
    expect(loopState(g.root)).toMatchObject({ iteration: 2, escalated: false });
    const mixed = runVerify(g.root, { [ENV]: 'set', VPNL_RESULT: 'mixed' });
    expect(mixed.gate.reason).toBe('failed_cases');
    const gn = await runNext(g.root, true);
    expect(gn.modules[0].loop_state).toMatchObject({ iteration: 3, escalated: true });
    expect(gn.gate_id).toBe(EXHAUSTED);
    expect(gn.skippable).toBe(false);
    expect(gn.action).toContain(ESCALATE_TEXT);
  });

  it('UT-S27-47: 先 PASS、再预检 FAIL、修复环境后重新验收', () => {
    const f = loopFixture({ maxIters: 5, until: 'tests_green', rows: ['pass'] });
    expect(loopState(f.root)).toMatchObject({ iteration: 1, converged: true });
    const before = read(f.ledger);
    const r1 = runVerify(f.root, { [ENV]: undefined });
    expect(r1.gate.reason).toBe('verify_env_not_ready');
    expect(read(f.ledger)).toBe(before);
    expect(existsSync(join(f.dir, 'VERIFY_FAIL'))).toBe(true);
    expect(loopState(f.root)).toMatchObject({ iteration: 1, converged: false, escalated: false });
    runVerify(f.root, { [ENV]: 'set', VPNL_RESULT: 'pass' });
    expect(ledgerRows(f.ledger).map(r => r.result)).toEqual(['pass', 'pass']);
    expect(existsSync(join(f.dir, 'VERIFY_FAIL'))).toBe(false);
    expect(loopState(f.root)).toMatchObject({ iteration: 2, converged: true, escalated: false });
  });

  it('UT-S27-48: 上限情形一：正式已收敛时暂停在可重验', async () => {
    const f = loopFixture({ maxIters: 2, until: 'tests_green', rows: ['fail', 'pass'] });
    runVerify(f.root, { [ENV]: undefined });
    const n1 = await runNext(f.root);
    expect(n1.modules[0].loop_state).toMatchObject({ iteration: 2, converged: false, escalated: false });
    expect(n1.action).not.toContain(ESCALATE_TEXT);
    expect((await runNext(f.root, true)).gate_id).not.toBe(EXHAUSTED);
    runVerify(f.root, { [ENV]: 'set', VPNL_RESULT: 'pass' });
    const n2 = await runNext(f.root);
    expect(n2.modules[0].loop_state).toMatchObject({ converged: true, escalated: false });
  });

  it('UT-S27-49: 上限情形二：正式失败已耗尽时保持耗尽', async () => {
    const f = loopFixture({ maxIters: 2, rows: ['fail', 'fail'] });
    const before = read(f.ledger);
    const autoBefore = read(join(f.dir, 'GATE_AUTO_PASSED'));
    runVerify(f.root, { [ENV]: undefined });
    expect(read(f.ledger)).toBe(before);
    const n = await runNext(f.root, true);
    expect(n.modules[0].loop_state).toMatchObject({ iteration: 2, escalated: true });
    expect(n.gate_id).toBe(EXHAUSTED);
    expect(n.skippable).toBe(false);
    expect(read(join(f.dir, 'GATE_AUTO_PASSED'))).toBe(autoBefore);
  });

  it('ST-S27-14: 只剩一次预算的环境停点到出环', async () => {
    const f = loopFixture({ maxIters: 2, until: 'tests_green' });
    runVerify(f.root, { [ENV]: 'set', VPNL_RESULT: 'fail' });
    runVerify(f.root, { [ENV]: undefined });
    const n1 = await runNext(f.root);
    expect(n1.action).not.toContain(ESCALATE_TEXT);
    expect(n1.modules[0].loop_state).toMatchObject({ iteration: 1, escalated: false });
    runVerify(f.root, { [ENV]: 'set', VPNL_RESULT: 'pass' });
    const n2 = await runNext(f.root);
    expect(n2.action).not.toContain(ESCALATE_TEXT);
    expect(ledgerRows(f.ledger).map(r => r.result)).toEqual(['fail', 'pass']);
    expect(n2.modules[0].loop_state).toMatchObject({ converged: true, escalated: false });
  });
});

// ── 三、切片 checkpoint ──
const SLICE_CHANGE = 'vpnl-slices';
const SPEC_TARGET = 'logos/resources/test/core-S98-test-cases.md';
const SLICE_IDS = [['UT-S98-01'], ['UT-S98-02']];
const sliceTask = (i: number) => `切片 ${i + 1}：能力 ${i + 1}（覆盖 ${SLICE_IDS[i].join('、')}）`;
const sliceTasks = (checked: boolean[]) => ['# 实现任务', '', '## [delta] 规格变更', '- [x] 已合并', '', '## [code] 代码实现',
  ...SLICE_IDS.map((_, i) => `- [${checked[i] ? 'x' : ' '}] ${sliceTask(i)}`), ''].join('\n');
function sliceFixture() {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  scaffoldProject(root, { locale: 'zh' });
  writeFileSync(join(root, 'logos', 'logos-project.yaml'), 'project:\n  name: t\nmodules:\n  - id: core\n    name: Core\n    lifecycle: launched\n');
  writeFileSync(join(root, 'logos', '.openlogos-guard'), JSON.stringify({ activeChange: SLICE_CHANGE, module: 'core' }));
  patchConfig(root, cfg => { cfg.verify = { ...(cfg.verify ?? {}), requirements: { env: [ENV] } }; });
  const dir = join(root, 'logos', 'changes', SLICE_CHANGE);
  mkdirSync(join(dir, 'deltas', 'test'), { recursive: true });
  const table = ['| ID | 用例 |', '|---|---|', ...SLICE_IDS.flat().map(id => `| ${id} | ${id} fixture |`)].join('\n');
  writeFileSync(join(root, SPEC_TARGET), table);
  writeFileSync(join(dir, 'deltas', 'test', 'core-S98-test-cases.md'), table);
  writeFileSync(join(dir, 'proposal.md'), withCompleteClarification(['# 变更提案：slices', '', '## 变更原因', 'x。', '', '## 变更类型', '代码级', '',
    '## 变更范围', '- CLI', '', '## 部署影响', '- 是否需要部署：否', '- 部署原因：夹具', '- 影响环境：无',
    '- 是否涉及数据迁移：否', '- 是否需要回滚预案：否', '- 是否需要 smoke：否', '', '## 变更概述', '概述。'].join('\n')));
  const tasksPath = join(dir, 'tasks.md');
  writeFileSync(tasksPath, sliceTasks([false, false]));
  const testChangeSet = buildTestChangeSet({ change: SLICE_CHANGE, module: 'core', targets: [{ targetPath: SPEC_TARGET, beforeBytes: null, afterBytes: Buffer.from(table) }] });
  writeFileSync(join(dir, 'SPEC_MERGED'), `${JSON.stringify({ type: 'baseline_closure_spec_complete', test_change_set: testChangeSet }, null, 2)}\n`);
  writeFileSync(join(dir, 'SLICES_APPROVED'), '');
  const manifest: TestSliceManifestV1 = {
    schema: 'openlogos/test-slice-manifest@1', change: SLICE_CHANGE, module: 'core',
    task_fingerprint: computeTaskFingerprint(readFileSync(tasksPath, 'utf8')),
    spec_fingerprint: computeSpecFingerprint(root, [SPEC_TARGET]),
    generated_at: '2026-11-30T00:00:00.000Z',
    slices: SLICE_IDS.map((owned, i) => ({ slice_id: `slice-0${i + 1}`, task_text: sliceTask(i), owned_test_ids: owned, runner_selectors: owned, spec_targets: [SPEC_TARGET] })),
  };
  writeTestSliceManifestAtomic(join(dir, 'TEST_SLICE_MANIFEST.json'), manifest);
  return { root, dir, tasksPath };
}
const sliceState = (f: { root: string; dir: string }) => deriveSliceVerificationState(f.root, f.dir, { change: SLICE_CHANGE, module: 'core' })!;
function writeResults(root: string, rows: Array<{ id: string; status: 'pass' | 'fail' }>) {
  writeFileSync(join(root, 'logos', 'resources', 'verify', 'test-results.jsonl'),
    `${rows.map(r => JSON.stringify({ ...r, ...(r.status === 'fail' ? { error: 'x' } : {}) })).join('\n')}\n`);
}
const checkpointRows = (dir: string) => ledgerRows(join(dir, 'SLICE_CHECKPOINTS.jsonl'));

describe('S27 环境与分层问题不计入修复迭代：切片 checkpoint', () => {
  it('UT-S27-50: 切片 checkpoint 保留尝试记录', () => {
    const f = sliceFixture();
    expect(appendSliceCheckpoint(f.dir, sliceState(f), 'PASS')).toBe(true);
    writeFileSync(f.tasksPath, sliceTasks([true, false]));
    expect(sliceState(f)).toMatchObject({ confirmed_slice_ids: ['slice-01'], attempted_slice_id: 'slice-02' });
    writeResults(f.root, [{ id: 'UT-S98-01', status: 'pass' }, { id: 'UT-S98-02', status: 'pass' }]);
    const r1 = runVerify(f.root, { [ENV]: undefined });
    expect(r1.gate.reason).toBe('verify_env_not_ready');
    const cps = checkpointRows(f.dir);
    expect(cps.at(-1)).toMatchObject({ slice_id: 'slice-02', result: 'FAIL' });
    expect(existsSync(join(f.dir, 'LOOP_ITERS'))).toBe(false);
    expect(sliceState(f)).toMatchObject({ confirmed_slice_ids: ['slice-01'], attempted_slice_id: 'slice-02' });
    writeResults(f.root, [{ id: 'UT-S98-01', status: 'pass' }, { id: 'UT-S98-02', status: 'fail' }]);
    const r2 = runVerify(f.root, { [ENV]: 'set' });
    expect(r2.gate.reason).toBe('failed_cases');
    const rows = ledgerRows(join(f.dir, 'LOOP_ITERS'));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ verify_mode: 'slice-checkpoint', attempted_slice_id: 'slice-02', result: 'fail' });
  });

  it('ST-S27-15: 切片 checkpoint 环境停点不污染预算', () => {
    const f = sliceFixture();
    writeResults(f.root, [{ id: 'UT-S98-01', status: 'pass' }]);
    expect(runVerify(f.root, { [ENV]: 'set' }).gate.result).toBe('PASS');
    writeFileSync(f.tasksPath, sliceTasks([true, false]));
    expect(sliceState(f).attempted_slice_id).toBe('slice-02');
    writeResults(f.root, [{ id: 'UT-S98-01', status: 'pass' }, { id: 'UT-S98-02', status: 'pass' }]);
    expect(runVerify(f.root, { [ENV]: undefined }).gate.reason).toBe('verify_env_not_ready');
    expect(runVerify(f.root, { [ENV]: 'set' }).gate.result).toBe('PASS');
    writeFileSync(f.tasksPath, sliceTasks([true, true]));
    expect(sliceState(f).verify_mode).toBe('final');
    const fin = runVerify(f.root, { [ENV]: 'set' });
    expect(fin.gate.result).toBe('PASS');
    expect(existsSync(join(f.dir, 'LOOP_ITERS'))).toBe(false);
    const s2 = checkpointRows(f.dir).filter(r => r.slice_id === 'slice-02').map(r => r.result);
    expect(s2).toEqual(['FAIL', 'PASS']);
    expect(loopState(f.root)).toMatchObject({ converged: true, escalated: false });
  });
});

// ── 四、initial、发布级与无活跃提案 ──
describe('S27 环境与分层问题不计入修复迭代：不适用范围', () => {
  it('UT-S27-57: initial 项目计次与收敛不变', () => {
    const f = loopFixture({ maxIters: 3, lifecycle: 'initial', rows: ['pass'] });
    expect(loopState(f.root)).toMatchObject({ iteration: 1, converged: true });
    const r = runVerify(f.root, { [ENV]: undefined });
    expect(r.gate.reason).toBe('verify_env_not_ready');
    expect(ledgerRows(f.ledger).map(x => x.result)).toEqual(['pass', 'fail']);
    expect(loopState(f.root)).toMatchObject({ iteration: 2, converged: false });
    expect(lastHistory(f.root)).not.toHaveProperty('formal_final_before');
  });

  it('UT-S27-58: 发布级运行与无活跃提案不受影响', () => {
    // ① 发布级：干净 git 仓库中缺环境执行 verify --release
    const f = vsMerged({ verify: { requirements: { env: [ENV] } } });
    const git = (args: string[]) => spawnSync('git', args, { cwd: f.root, encoding: 'utf8' });
    git(['init', '-q']); git(['config', 'user.email', 't@example.invalid']); git(['config', 'user.name', 't']);
    git(['add', '-A']); git(['commit', '-q', '-m', 'init']);
    const ledger = join(f.proposalDir, 'LOOP_ITERS');
    const before = read(ledger);
    const r1 = cliVerify(f, { [ENV]: undefined }, ['--release']);
    expect(r1.data.gate).toEqual({ result: 'FAIL', reason: 'verify_env_not_ready' });
    expect(r1.data.level).toBe('release');
    expect(read(ledger)).toBe(before);
    expect(lastHistory(f.root)).toMatchObject({ level: 'release' });
    expect(lastHistory(f.root)).not.toHaveProperty('formal_final_before');
    // ② 无活跃提案
    const g = vsMerged({ verify: { requirements: { env: [ENV] } } });
    rmSync(join(g.root, 'logos', '.openlogos-guard'));
    const r2 = cliVerify(g, { [ENV]: undefined });
    expect(r2.data.gate).toEqual({ result: 'FAIL', reason: 'verify_env_not_ready' });
    expect(existsSync(join(g.proposalDir, 'LOOP_ITERS'))).toBe(false);
    expect(existsSync(join(g.root, 'logos', 'resources', 'verify', 'LOOP_ITERS'))).toBe(false);
    expect(lastHistory(g.root)).not.toHaveProperty('formal_final_before');
  });
});

// ── 五、切片 final 路径的取证（切片 2）──
interface FinalFx { root: string; dir: string; tasksPath: string; ledger: string }
/** 有效 manifest、全部切片已确认并勾选、max_iters:2、账本 2 行 fail（最后一行为 final）、结果全部 pass。 */
function finalFixture(): FinalFx {
  const f = sliceFixture();
  for (let i = 0; i < SLICE_IDS.length; i += 1) expect(appendSliceCheckpoint(f.dir, sliceState(f), 'PASS')).toBe(true);
  writeFileSync(f.tasksPath, sliceTasks([true, true]));
  expect(sliceState(f).verify_mode).toBe('final');
  mkdirSync(join(f.root, 'logos', 'flow'), { recursive: true });
  writeFileSync(join(f.root, 'logos', 'flow', 'launched.yaml'),
    ['extends: builtin:launched@v1', 'overlay:', '  - op: set-loop', '    subflow: implement', '    set: { max_iters: 2 }'].join('\n'));
  const ledger = join(f.dir, 'LOOP_ITERS');
  writeFileSync(ledger, [
    { iter: 1, node: 'verify', result: 'fail', module: 'core', timestamp: '2026-11-30T00:00:00Z', verify_mode: 'slice-checkpoint', attempted_slice_id: 'slice-01' },
    { iter: 2, node: 'verify', result: 'fail', module: 'core', timestamp: '2026-11-30T00:00:01Z', verify_mode: 'final', attempted_slice_id: null },
  ].map(r => JSON.stringify(r)).join('\n') + '\n');
  writeResults(f.root, SLICE_IDS.flat().map(id => ({ id, status: 'pass' as const })));
  return { ...f, ledger };
}
const historyDir = (root: string) => join(root, 'logos', 'resources', 'verify', 'history');
const runRecord = (f: { root: string }, runId: string) => JSON.parse(readFileSync(join(historyDir(f.root), `${runId}.json`), 'utf8'));
const proposalRecordPath = (f: { dir: string }, runId: string) => join(f.dir, 'verify-runs', runId, 'record.json');
const failMarker = (f: { dir: string }) => read(join(f.dir, 'VERIFY_FAIL'));
const has = (f: { dir: string }, m: string) => existsSync(join(f.dir, m));
/** code-r1 F5：以测试注入点让本次新运行在指定层的历史写入确定失败（不依赖目录权限与进程身份）。 */
const FAIL_LAYERS = 'OPENLOGOS_TEST_HISTORY_FAIL_LAYERS';
const STOP = 'OPENLOGOS_TEST_VERIFY_STOP_BEFORE_MARKERS';

describe('S27 环境与分层问题不计入修复迭代：切片 final 取证', () => {
  it('UT-S27-51: 切片 final 上限：final PASS 后预检 FAIL 可重验', () => {
    const f = finalFixture();
    const pass = runVerify(f.root, { [ENV]: 'set' });
    expect(pass.gate.result).toBe('PASS');
    expect(ledgerRows(f.ledger)).toHaveLength(2);
    expect(runRecord(f, pass.history.run_id)).toMatchObject({ verify_mode: 'final', gate: { result: 'PASS' } });
    expect(loopState(f.root)).toMatchObject({ iteration: 2, converged: true, escalated: false });
    const stop = runVerify(f.root, { [ENV]: undefined });
    expect(stop.gate.reason).toBe('verify_env_not_ready');
    expect(has(f, 'VERIFY_PASS')).toBe(false);
    expect(failMarker(f)).toBe(`${stop.history.run_id}\n`);
    expect(runRecord(f, stop.history.run_id).formal_final_before).toBe('pass');
    expect(loopState(f.root)).toMatchObject({ iteration: 2, converged: false, escalated: false });
    expect(runVerify(f.root, { [ENV]: 'set' }).gate.result).toBe('PASS');
    expect(loopState(f.root)).toMatchObject({ converged: true, escalated: false });
  });

  it('UT-S27-52: 切片 final 对照：正式 final 失败已耗尽', () => {
    const f = finalFixture();
    writeResults(f.root, [{ id: 'UT-S98-01', status: 'pass' }, { id: 'UT-S98-02', status: 'fail' }]);
    expect(runVerify(f.root, { [ENV]: 'set' }).gate.reason).toBe('failed_cases');
    expect(failMarker(f)).toBe('');
    const stop = runVerify(f.root, { [ENV]: undefined });
    expect(runRecord(f, stop.history.run_id).formal_final_before).toBe('fail');
    expect(loopState(f.root)).toMatchObject({ escalated: true, converged: false });
  });

  it('UT-S27-53: 中央索引漏写更新的 FAIL 时由提案运行目录识别', () => {
    const f = finalFixture();
    expect(runVerify(f.root, { [ENV]: 'set' }).gate.result).toBe('PASS');
    writeResults(f.root, [{ id: 'UT-S98-01', status: 'pass' }, { id: 'UT-S98-02', status: 'fail' }]);
    const fail = runVerify(f.root, { [ENV]: 'set', [FAIL_LAYERS]: 'index' });
    expect(fail.gate.reason).toBe('failed_cases');
    expect(fail.history.write_status).toBe('failed');
    expect(existsSync(join(historyDir(f.root), `${fail.history.run_id}.json`))).toBe(false);
    expect(existsSync(proposalRecordPath(f, fail.history.run_id))).toBe(true);
    expect(loopState(f.root)).toMatchObject({ escalated: true, converged: false });
  });

  it('UT-S27-54: 无历史时 formal_final_before 保留撤销前的结果', () => {
    const f = finalFixture();
    writeFileSync(join(f.dir, 'VERIFY_PASS'), '');
    expect(historyFiles(f.root)).toEqual([]);
    const stop = runVerify(f.root, { [ENV]: undefined });
    expect(runRecord(f, stop.history.run_id).formal_final_before).toBe('pass');
    expect(has(f, 'VERIFY_PASS')).toBe(false);
    expect(loopState(f.root)).toMatchObject({ converged: false, escalated: false });
  });

  it('UT-S27-55: 没有免计次记录时只看 VERIFY_PASS', () => {
    const f = finalFixture();
    writeFileSync(join(f.dir, 'VERIFY_PASS'), '');
    expect(loopState(f.root)).toMatchObject({ converged: true, escalated: false });
    rmSync(join(f.dir, 'VERIFY_PASS'));
    writeFileSync(join(f.dir, 'VERIFY_FAIL'), '');
    expect(loopState(f.root)).toMatchObject({ converged: false, escalated: true });
    // code-r1 F4：失败标记不可读（目录，读取抛 EISDIR）或读取时已消失（悬空链接，读取抛 ENOENT）——status 仍有完整输出
    rmSync(join(f.dir, 'VERIFY_FAIL'));
    mkdirSync(join(f.dir, 'VERIFY_FAIL'));
    expect(loopState(f.root)).toMatchObject({ converged: false, escalated: true });
    rmSync(join(f.dir, 'VERIFY_FAIL'), { recursive: true });
    symlinkSync(join(f.dir, 'gone'), join(f.dir, 'VERIFY_FAIL'));
    const st = runStatus(f.root);
    expect(st.modules[0].loop_state).toMatchObject({ converged: false, escalated: true });
    expect(formalFinalResult(f.root, f.dir)).toBe('fail');
  });

  it('UT-S27-56: formal_final_before 的写入范围与校验', () => {
    const f = vsMerged({ verify: { requirements: { env: [ENV] } } });
    const git = (args: string[]) => spawnSync('git', args, { cwd: f.root, encoding: 'utf8' });
    git(['init', '-q']); git(['config', 'user.email', 't@example.invalid']); git(['config', 'user.name', 't']);
    const realFail = cliVerify(f, { [ENV]: 'set', VS_FAIL: 'UT-S01-01' });
    expect(realFail.data.gate.reason).toBe('failed_cases');
    expect(read(join(f.proposalDir, 'VERIFY_FAIL'))).toBe('');
    const pass = cliVerify(f, { [ENV]: 'set' });
    expect(pass.data.gate.result).toBe('PASS');
    git(['add', '-A']); git(['commit', '-q', '-m', 'snapshot']);
    const rel = cliVerify(f, { [ENV]: 'set' }, ['--release']);
    expect(rel.data.level).toBe('release');
    for (const r of [realFail, pass, rel]) expect(runRecord(f, r.data.history.run_id)).not.toHaveProperty('formal_final_before');
    const stop = cliVerify(f, { [ENV]: undefined });
    expect(stop.data.gate.reason).toBe('verify_env_not_ready');
    const central = runRecord(f, stop.data.history.run_id);
    expect(['pass', 'fail', null]).toContain(central.formal_final_before);
    expect(JSON.parse(readFileSync(join(f.proposalDir, 'verify-runs', stop.data.history.run_id, 'record.json'), 'utf8'))).toEqual(central);
    expect(read(join(f.proposalDir, 'VERIFY_FAIL'))).toBe(`${stop.data.history.run_id}\n`);
    // ③ 非法取值按损坏跳过；没有该字段的旧记录照常读取
    const badId = '20991231T000000000Z-verify-abcdef';
    writeFileSync(join(historyDir(f.root), `${badId}.json`), JSON.stringify({ ...central, run_id: badId, formal_final_before: 'maybe' }));
    const list = runCli(f.root, ['history', 'list', '--limit', '100', '--format', 'json']);
    const data = JSON.parse(list.stdout.trim().split('\n').pop()!).data;
    expect(data.warnings).toContainEqual(expect.objectContaining({ code: 'verification_history_corrupt', path: `logos/resources/verify/history/${badId}.json` }));
    expect(data.runs.map((r: any) => r.run_id)).toEqual(expect.arrayContaining([realFail.data.history.run_id, pass.data.history.run_id]));
    expect(data.runs.map((r: any) => r.run_id)).not.toContain(badId);
  });

  it('UT-S27-59: 分支同步使历史证据失效', () => {
    const build = () => {
      const f = finalFixture();
      const root = realpathSync(f.root);
      const git = (args: string[]) => {
        const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
        if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
      };
      git(['init', '-q', '-b', 'main']); git(['config', 'user.email', 't@example.invalid']); git(['config', 'user.name', 't']);
      git(['config', 'commit.gpgsign', 'false']);
      expect(runVerify(root, { [ENV]: 'set' }).gate.result).toBe('PASS');
      expect(has(f, 'VERIFY_PASS')).toBe(true);
      return { f: { ...f, root }, git };
    };
    // A：免计次预检
    const a = build();
    a.git(['add', '-A']); a.git(['commit', '-q', '-m', 'O']);
    runVerify(a.f.root, { [ENV]: undefined });
    expect(loopState(a.f.root)).toMatchObject({ converged: false, escalated: false });
    // B：确实引入新提交的分支同步
    const b = build();
    b.git(['add', '-A']); b.git(['commit', '-q', '-m', 'O']);
    b.git(['checkout', '-q', '-b', 'proposal/a']);
    b.git(['checkout', '-q', 'main']);
    writeFileSync(join(b.f.root, 'unrelated.txt'), 'main change\n');
    b.git(['add', '-A']); b.git(['commit', '-q', '-m', 'B']);
    b.git(['checkout', '-q', 'proposal/a']);
    const sync = runCli(b.f.root, ['branch', 'sync', '--base', 'main', '--format', 'json']);
    expect(sync.status).toBe(0);
    expect(has(b.f, 'VERIFY_PASS')).toBe(false);
    expect(has(b.f, 'VERIFY_FAIL')).toBe(false);
    expect(loopState(b.f.root)).toMatchObject({ converged: false, escalated: true });
    // 同步后再遇免计次 FAIL、两处历史均写入失败：同步前的记录不重新生效
    const oldRecords = historyFiles(b.f.root);
    const stop = runVerify(b.f.root, { [ENV]: undefined, [FAIL_LAYERS]: 'index,proposal' });
    expect(stop.history.write_status).toBe('failed');
    expect(existsSync(join(historyDir(b.f.root), `${stop.history.run_id}.json`))).toBe(false);
    expect(existsSync(proposalRecordPath(b.f, stop.history.run_id))).toBe(false);
    expect(historyFiles(b.f.root)).toEqual(oldRecords);
    for (const name of oldRecords) expect(() => JSON.parse(readFileSync(join(historyDir(b.f.root), name), 'utf8'))).not.toThrow();
    expect(failMarker(b.f)).toBe(`${stop.history.run_id}\n`);
    expect(loopState(b.f.root)).toMatchObject({ converged: false, escalated: true });
    // code-r1 F3：同步持有模块事务锁、清除标记之前，并发的免计次 verify 取不到锁——不读旧 VERIFY_PASS 取证，
    // 按 null 记录；同步随后清除标记，同步前的通过资格无法在新基线上重新生效
    const c = build();
    c.git(['add', '-A']); c.git(['commit', '-q', '-m', 'O']);
    c.git(['checkout', '-q', '-b', 'proposal/a']);
    c.git(['checkout', '-q', 'main']);
    writeFileSync(join(c.f.root, 'unrelated.txt'), 'main change\n');
    c.git(['add', '-A']); c.git(['commit', '-q', '-m', 'B']);
    c.git(['checkout', '-q', 'proposal/a']);
    let inner: any = null;
    let innerMarkers: any = null;
    runBranchSync(c.f.root, 'main', 'zh', {
      beforeStep: step => {
        if (step !== 'markers') return;
        expect(has(c.f, 'VERIFY_PASS')).toBe(true);
        inner = runVerifyEnvelope(c.f.root, { [ENV]: undefined, OPENLOGOS_TEST_VERIFY_LOCK_WAIT_MS: '0' });
        innerMarkers = { pass: has(c.f, 'VERIFY_PASS'), fail: has(c.f, 'VERIFY_FAIL') };
      },
    });
    // code-r2 F3：锁超时为可重试的忙状态，不取证、不改标记、不写 completed 历史
    expect(inner?.error?.code).toBe('VERIFY_PROPOSAL_BUSY');
    expect(inner.error.details.retryable).toBe(true);
    expect(innerMarkers).toEqual({ pass: true, fail: false });
    expect(lastHistory(c.f.root)).toMatchObject({ outcome: 'aborted', error_code: 'VERIFY_PROPOSAL_BUSY' });
    expect(lastHistory(c.f.root)).not.toHaveProperty('formal_final_before');
    expect(has(c.f, 'VERIFY_PASS')).toBe(false);
    expect(has(c.f, 'VERIFY_FAIL')).toBe(false);
    expect(loopState(c.f.root)).toMatchObject({ converged: false, escalated: true });

    // code-r2 F3：只读基线操作持锁超时——verify 返回忙状态，原有 final PASS 保留，循环仍为已收敛（不被锁竞争改成耗尽）
    const d = finalFixture();
    expect(runVerify(d.root, { [ENV]: 'set' }).gate.result).toBe('PASS');
    expect(acquireReadLockWithRetry(d.root, 'core')).toBe(true);
    let busy: any;
    try { busy = runVerifyEnvelope(d.root, { [ENV]: undefined, OPENLOGOS_TEST_VERIFY_LOCK_WAIT_MS: '0' }); } finally { releaseLock(d.root, 'core'); }
    expect(busy?.error?.code).toBe('VERIFY_PROPOSAL_BUSY');
    expect(has(d, 'VERIFY_PASS')).toBe(true);
    expect(has(d, 'VERIFY_FAIL')).toBe(false);
    expect(loopState(d.root)).toMatchObject({ converged: true, escalated: false });

    // code-r2 F3：释放锁后回收共享目录只删空目录——其他进程刚取得锁并写入时，目录与对方的锁保留
    const e = finalFixture();
    const runs = join(e.root, 'logos', 'resources', 'verify', 'baseline-seed-runs');
    expect(existsSync(runs)).toBe(false);
    const lock0 = acquireExemptLock(e.root);
    expect(lock0.held).toBe(true);
    lock0.release();
    expect(existsSync(runs)).toBe(false); // 原本不存在、释放时为空 → 回收
    const lock = acquireExemptLock(e.root);
    expect(lock.held).toBe(true);
    writeFileSync(join(runs, 'other.commit.lock'), '{"pid":1}'); // 模拟其他进程刚取得锁并写入
    lock.release();
    expect(readFileSync(join(runs, 'other.commit.lock'), 'utf8')).toBe('{"pid":1}');

    // code-r2 F3：增量修正持同一把模块锁——锁被占用时 merge --amend 零写入失败，免计次 verify 返回忙状态；释放后修正照常清除标记
    const m = vsMerged({ verify: { requirements: { env: [ENV] } }, skipMerge: true });
    const mgit = (args: string[]) => spawnSync('git', args, { cwd: m.root, encoding: 'utf8' });
    mgit(['init', '-q']); mgit(['config', 'user.email', 't@example.invalid']); mgit(['config', 'user.name', 't']);
    mgit(['add', '-A']); mgit(['commit', '-q', '-m', 'base']);
    expect(runCli(m.root, ['merge', 'vs-demo']).status).toBe(0);
    writeFileSync(join(m.proposalDir, 'VERIFY_PASS'), '');
    const specMerged = read(join(m.proposalDir, 'SPEC_MERGED'));
    const deltaPath = join(m.proposalDir, 'deltas', 'test', 'core-S01-test-cases.md');
    writeFileSync(deltaPath, `${readFileSync(deltaPath, 'utf8').trimEnd()}\n| UT-S01-91 | UT-S01-91 夹具 |\n`);
    expect(acquireReadLockWithRetry(m.root, 'core')).toBe(true);
    try {
      const amend = runCli(m.root, ['merge', 'vs-demo', '--format', 'json']);
      expect(amend.status).not.toBe(0);
      expect(amend.stderr + amend.stdout).toContain('事务锁');
      expect(read(join(m.proposalDir, 'SPEC_MERGED'))).toBe(specMerged);
      expect(existsSync(join(m.proposalDir, 'VERIFY_PASS'))).toBe(true);
      const v = runCli(m.root, ['verify', '--format', 'json'], { VS_RAN: m.ran, [ENV]: undefined, OPENLOGOS_TEST_VERIFY_LOCK_WAIT_MS: '0' });
      expect(JSON.parse(v.stderr.trim().split('\n').pop()!).error.code).toBe('VERIFY_PROPOSAL_BUSY');
      expect(existsSync(join(m.proposalDir, 'VERIFY_PASS'))).toBe(true);
    } finally { releaseLock(m.root, 'core'); }
    const amended = runCli(m.root, ['merge', 'vs-demo', '--format', 'json']);
    expect(amended.status, `${amended.stdout}\n${amended.stderr}`).toBe(0);
    expect(existsSync(join(m.proposalDir, 'VERIFY_PASS'))).toBe(false);
  });

  it('UT-S27-60: 写入顺序：写完历史、改标记之前中断后重试', () => {
    // code-r2 F2：提案目录里不属于本函数的同名模式条目（普通文件、匹配自身命名模式的目录）不被清理，也不妨碍发布与撤销
    const g = finalFixture();
    writeFileSync(join(g.dir, 'VERIFY_PASS'), '');
    writeFileSync(join(g.dir, '.VERIFY_FAIL.notes.tmp'), 'keep me');
    mkdirSync(join(g.dir, '.VERIFY_FAIL.123-456.tmp'));
    const gs = runVerify(g.root, { [ENV]: undefined });
    expect(readFileSync(join(g.dir, '.VERIFY_FAIL.notes.tmp'), 'utf8')).toBe('keep me');
    expect(existsSync(join(g.dir, '.VERIFY_FAIL.123-456.tmp'))).toBe(true);
    expect(has(g, 'VERIFY_PASS')).toBe(false);
    expect(failMarker(g)).toBe(`${gs.history.run_id}\n`);
    expect(loopState(g.root)).toMatchObject({ converged: false, escalated: false });

    const f = finalFixture();
    writeFileSync(join(f.dir, 'VERIFY_PASS'), '');
    runVerify(f.root, { [ENV]: undefined, [STOP]: '1' });
    const files = historyFiles(f.root);
    expect(files).toHaveLength(1);
    const firstId = files[0].slice(0, -'.json'.length);
    expect(runRecord(f, firstId).formal_final_before).toBe('pass');
    expect(existsSync(proposalRecordPath(f, firstId))).toBe(true);
    expect(has(f, 'VERIFY_PASS')).toBe(true);
    expect(has(f, 'VERIFY_FAIL')).toBe(false);
    const retry = runVerify(f.root, { [ENV]: undefined });
    expect(runRecord(f, retry.history.run_id).formal_final_before).toBe('pass');
    expect(has(f, 'VERIFY_PASS')).toBe(false);
    expect(failMarker(f)).toBe(`${retry.history.run_id}\n`);
    expect(loopState(f.root)).toMatchObject({ converged: false, escalated: false });
    // code-r1 F2：从 R1 已完成、VERIFY_PASS 已删除的状态出发，第二次免计次 R2 在替换 VERIFY_FAIL 之前中断——
    // 旧标识 R1 保持完整，重试前后都是 converged=false、escalated=false
    const r1 = retry.history.run_id;
    const r2 = runVerify(f.root, { [ENV]: undefined, OPENLOGOS_TEST_VERIFY_STOP_BEFORE_FAIL_REPLACE: '1' });
    expect(r2 === undefined || r2 === null || typeof r2 === 'object').toBe(true);
    expect(failMarker(f)).toBe(`${r1}\n`);
    expect(loopState(f.root)).toMatchObject({ converged: false, escalated: false });
    const again = runVerify(f.root, { [ENV]: undefined });
    expect(failMarker(f)).toBe(`${again.history.run_id}\n`);
    expect(runRecord(f, again.history.run_id).formal_final_before).toBe('pass');
    expect(readdirSync(f.dir).filter(n => /^\.VERIFY_FAIL\.\d+-\d+\.tmp$/.test(n))).toEqual([]);
    expect(loopState(f.root)).toMatchObject({ converged: false, escalated: false });
  });

  it('UT-S27-61: 双标记中断：重试前读取状态', () => {
    const f = finalFixture();
    writeFileSync(join(f.dir, 'VERIFY_PASS'), '');
    runVerify(f.root, { [ENV]: undefined, [STOP]: '1' });
    const r = historyFiles(f.root)[0].slice(0, -'.json'.length);
    writeFileSync(join(f.dir, 'VERIFY_FAIL'), `${r}\n`); // 模拟写完 VERIFY_FAIL、撤销 VERIFY_PASS 之前中断
    expect(has(f, 'VERIFY_PASS')).toBe(true);
    expect(loopState(f.root)).toMatchObject({ converged: false, escalated: false });
    const retry = runVerify(f.root, { [ENV]: undefined });
    expect(has(f, 'VERIFY_PASS')).toBe(false);
    expect(failMarker(f)).toBe(`${retry.history.run_id}\n`);
    expect(runRecord(f, retry.history.run_id).formal_final_before).toBe('pass');
    expect(loopState(f.root)).toMatchObject({ converged: false, escalated: false });
  });

  it('ST-S27-16: 切片 final 上限下的环境停点与历史写入失败', () => {
    const f = finalFixture();
    expect(runVerify(f.root, { [ENV]: 'set' }).gate.result).toBe('PASS');
    runVerify(f.root, { [ENV]: undefined });
    expect(loopState(f.root)).toMatchObject({ converged: false, escalated: false });
    expect(runVerify(f.root, { [ENV]: 'set' }).gate.result).toBe('PASS');
    expect(loopState(f.root)).toMatchObject({ converged: true, escalated: false });
    writeResults(f.root, [{ id: 'UT-S98-01', status: 'pass' }, { id: 'UT-S98-02', status: 'fail' }]);
    const fail = runVerify(f.root, { [ENV]: 'set', [FAIL_LAYERS]: 'index' });
    expect(fail.history.write_status).toBe('failed');
    expect(existsSync(join(historyDir(f.root), `${fail.history.run_id}.json`))).toBe(false);
    expect(existsSync(proposalRecordPath(f, fail.history.run_id))).toBe(true);
    expect(loopState(f.root)).toMatchObject({ converged: false, escalated: true });
  });
});
