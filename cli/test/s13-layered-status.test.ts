/**
 * S13 分层验收的开启与自检（layered-status-enable，切片 1）：只读命令 `openlogos layered status` 与验收历史的分层摘要。
 * 覆盖 UT-S13-345、346、357～363
 * （与 logos/resources/test/core-S13-test-cases.md「S13 分层验收的开启与自检测试（layered-status-enable）」对齐；
 * 功能规格 §2.113.1～§2.113.5、§2.113.8A、§2.113.10，spec/cli-json-output.md「`openlogos layered` 命令组」）。
 *
 * 夹具 LP：一次性目录中经构建后的 CLI `init` 建立的项目，建立后用同一份构建产物执行一次 `sync`
 * （使开关保护的安装检查通过）。需要指定历史内容的用例直接向中央索引目录写入记录文件（历史夹具）。
 * 需要真实验收的用例（UT-S13-357、358）复用分层验收夹具 LV。
 * 本文件的用例只执行 status、verify 与 history，不执行 enable / disable。
 * 原因代码、字段路径、运行编号与数组内容为精确比较；`detail` 与提示文字不作断言。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S13）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTestChangeSet } from '../src/lib/test-change-set.js';
import { planSlices } from '../src/commands/slice.js';
import { DEFAULT_LAYERED_SHARED_PATHS } from '../src/lib/verify-config.js';
import { P_DEFAULT, createLv, destroyLv, lvEnv, mainPathSection, runVerify, table } from './golden/s13-layered-fixture.mjs';

vi.setConfig({ testTimeout: 240_000 });

const CLI_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(CLI_ROOT, 'dist', 'index.js');
const HISTORY_DIR = 'logos/resources/verify/history';
const CONFIG = 'logos/logos.config.json';
const S01 = 'logos/resources/test/core-S01-test-cases.md';

// ───────────────────────────── 夹具 LP ─────────────────────────────

const tempDirs: string[] = [];
type Lv = ReturnType<typeof createLv>;
const lvs: Lv[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  while (lvs.length) destroyLv(lvs.pop()!);
});

function cleanEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: '1' };
  for (const key of Object.keys(env)) {
    if (key.startsWith('OPENLOGOS_VERIFY_') || key.startsWith('OPENLOGOS_TEST_') || key.startsWith('LV_')) delete env[key];
  }
  return env;
}

interface Run { status: number | null; stdout: string; stderr: string; data: any; error: any }

function cli(root: string, args: string[], env: NodeJS.ProcessEnv = cleanEnv()): Run {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: root, encoding: 'utf8', env, timeout: 120_000 });
  const parse = (text: string) => {
    const line = (text ?? '').split('\n').reverse().find(l => l.trim().startsWith('{'));
    try { return line ? JSON.parse(line) : null; } catch { return null; }
  };
  return {
    status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '',
    data: parse(r.stdout ?? '')?.data ?? null, error: parse(r.stderr ?? '')?.error ?? null,
  };
}

const status = (root: string) => cli(root, ['layered', 'status', '--format', 'json']);

function put(root: string, rel: string, content: string): void {
  const path = join(root, ...rel.split('/'));
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function readConfig(root: string): Record<string, any> {
  return JSON.parse(readFileSync(join(root, CONFIG), 'utf8'));
}

/**
 * 夹具 LP：单模块项目，`core-S01-test-cases.md`（UT-S01-01、02，主链路列出 UT-S01-01）与
 * `core-S02-test-cases.md`（UT-S02-01）；配置另有 `verify.result_path` 与位于 `verify` 之后的 `zzz_marker`。
 * `layered` 给出时写入 `verify.layered`。建立后执行一次 sync。
 */
function lp(layered?: unknown, locale: 'zh' | 'en' = 'zh'): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'ol-layered-status-')));
  tempDirs.push(root);
  const init = cli(root, ['init', 'lp', '--locale', locale, '--ai-tool', 'claude-code']);
  expect(init.status, init.stderr).toBe(0);
  const config = readConfig(root);
  delete config.zzz_marker;
  config.verify = { ...(config.verify ?? {}), result_path: 'logos/resources/verify/test-results.jsonl' };
  if (layered !== undefined) config.verify.layered = layered;
  config.zzz_marker = 'keep';
  put(root, CONFIG, `${JSON.stringify(config, null, 2)}\n`);
  put(root, S01, table(['UT-S01-01', 'UT-S01-02']) + mainPathSection(['UT-S01-01']));
  put(root, 'logos/resources/test/core-S02-test-cases.md', table(['UT-S02-01']));
  const sync = cli(root, ['sync']);
  expect(sync.status, sync.stderr).toBe(0);
  return root;
}

/** 项目内全部文件（不含 .git）的相对路径 → SHA-256。 */
function snapshot(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (name === '.git') continue;
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else out[relative(root, path)] = createHash('sha256').update(readFileSync(path)).digest('hex');
    }
  };
  walk(root);
  return out;
}

// ───────────────────────────── 历史夹具 ─────────────────────────────

type Layers = { expansion_level: string; execution_count: number; inside_result_count: number; outside_result_count: number };
const L = (expansion_level: string, execution_count: number, inside_result_count: number, outside_result_count: number): Layers =>
  ({ expansion_level, execution_count, inside_result_count, outside_result_count });

let seq = 0;
/** 记录 R(…)：符合 openlogos/verification-run@1 的记录；`minute` 越大越新。未写出的字段取合法的缺省值。 */
function record(minute: number, over: Record<string, unknown> = {}): Record<string, any> {
  seq += 1;
  const stamp = `20261128T10${String(minute).padStart(2, '0')}00000Z`;
  const kind = (over.kind as string) ?? 'verify';
  const runId = `${stamp}-${kind}-${String(seq).padStart(6, '0')}`;
  const base: Record<string, any> = {
    schema: 'openlogos/verification-run@1',
    run_id: runId,
    kind,
    started_at: `2026-11-28T10:${String(minute).padStart(2, '0')}:00.000Z`,
    finished_at: `2026-11-28T10:${String(minute).padStart(2, '0')}:30.000Z`,
    outcome: 'completed',
    gate: { result: 'PASS', reason: null },
    error_code: null,
    proposal: { slug: 'demo-change', run_dir: `verify-runs/${runId}` },
    module_scope: null,
    verify_mode: null,
    attempted_slice_id: null,
    environment: null,
    deploy_id: null,
    counts: { defined: 3, executed: 3, passed: 3, failed: 0, skipped: 0, uncovered: 0 },
    failed_ids: [], skipped_ids: [], uncovered_ids: [],
    ...(kind === 'verify' ? { flaky_ids: [], level: 'proposal', platform: 'darwin-arm64' } : {}),
    result_source: 'executed',
    commit: { head: 'a'.repeat(40), dirty: false },
    cli_version: '0.16.32',
    raw_location: 'proposal',
  };
  const merged = { ...base, ...over };
  for (const key of Object.keys(merged)) if (merged[key] === undefined) delete merged[key];
  return merged;
}

/** 把记录写入中央索引；返回各记录的 run_id。 */
function writeHistory(root: string, records: Array<Record<string, any>>): string[] {
  for (const rec of records) put(root, `${HISTORY_DIR}/${rec.run_id}.json`, `${JSON.stringify(rec, null, 2)}\n`);
  return records.map(rec => rec.run_id);
}

/** 以给定历史建立 LP 并执行 status。 */
function statusWith(records: Array<Record<string, any>>): { root: string; data: any } {
  const root = lp();
  writeHistory(root, records);
  const run = status(root);
  expect(run.status, run.stderr).toBe(0);
  return { root, data: run.data };
}

// ───────────────────────────── 夹具 LV（真实验收） ─────────────────────────────

function lv(opts: Record<string, unknown> = {}): Lv {
  const f = createLv({ buildTestChangeSet, ...opts });
  lvs.push(f);
  return f;
}
function indexRecord(f: Lv, runId: string): Record<string, any> {
  return JSON.parse(readFileSync(join(f.root, HISTORY_DIR, `${runId}.json`), 'utf8'));
}
function newestRecord(f: Lv): Record<string, any> {
  const dir = join(f.root, HISTORY_DIR);
  const names = readdirSync(dir).filter(n => n.endsWith('.json')).sort();
  return JSON.parse(readFileSync(join(dir, names[names.length - 1]), 'utf8'));
}
function expectSummaryMatches(rec: Record<string, any>, data: any): void {
  // layered-lite-tier：0.16.37 起摘要恒带 tier
  expect(Object.keys(rec.layers).sort()).toEqual(['execution_count', 'expansion_level', 'inside_result_count', 'outside_result_count', 'tier']);
  expect(rec.layers.tier).toBe(data.layers.tier);
  expect(rec.layers.expansion_level).toBe(data.layers.expansion.level);
  expect(rec.layers.execution_count).toBe(data.layers.execution.count);
  expect(rec.layers.outside_result_count).toBe(data.layers.outside_result_count);
  // 执行集合内收到结果的用例数：通过 + 失败 + 跳过
  expect(rec.layers.inside_result_count).toBe(data.summary.passed_count + data.summary.failed_count + data.summary.skipped_count);
  expect(rec.schema).toBe('openlogos/verification-run@1');
}

/** 切片变体：活跃提案有两片的有效切片清单（slice-a 拥有 UT-S90-01、02，slice-b 拥有 UT-S90-03）。 */
function sliced(): Lv {
  const a = ['UT-S90-01', 'UT-S90-02'];
  const b = ['UT-S90-03'];
  const target = 'core-S90-test-cases.md';
  const f = lv({
    change: { target, added: [...a, ...b] },
    tasks: [
      '# 实现任务', '', '## [delta] 规格变更', '- [x] 已合并', '', '## [code] 代码实现',
      `- [ ] 切片1：能力 a（覆盖 ${a.join('、')}）`, `- [ ] 切片2：能力 b（覆盖 ${b.join('、')}）`, '',
    ].join('\n'),
    verify: { slice_scope: 'baseline' },
  });
  writeFileSync(join(f.proposalDir!, 'SLICES_APPROVED'), '');
  const specTarget = `logos/resources/test/${target}`;
  const slicesFile = join(f.proposalDir!, 'slices.json');
  writeFileSync(slicesFile, JSON.stringify({ slices: [
    { slice_id: 'slice-a', task_text: `切片1：能力 a（覆盖 ${a.join('、')}）`, owned_test_ids: a, runner_selectors: a, spec_targets: [specTarget] },
    { slice_id: 'slice-b', task_text: `切片2：能力 b（覆盖 ${b.join('、')}）`, owned_test_ids: b, runner_selectors: b, spec_targets: [specTarget] },
  ] }, null, 2));
  planSlices(f.root, slicesFile);
  return f;
}

// ───────────────────────────── status：配置与主链路 ─────────────────────────────

describe('S13 分层验收的开启与自检 — status 的配置、主链路与安装状态', () => {
  it('UT-S13-345: 未开启的项目：status 报告各部分与空清单', () => {
    const root = lp();
    const before = snapshot(root);
    const run = cli(root, ['layered', 'status', '--format', 'json']);
    expect(run.status, run.stderr).toBe(0);
    // 标准输出只有一行 JSON
    expect(run.stdout.trim().split('\n')).toHaveLength(1);
    const envelope = JSON.parse(run.stdout.trim());
    expect(envelope.command).toBe('layered status');
    const d = envelope.data;
    // layered-lite-tier：顶层另有 plan（本次验收集合预览；分层未开启时为 null）
    expect(Object.keys(d).sort()).toEqual([
      'cli_version', 'config', 'last_run', 'main_path', 'managed_assets', 'plan', 'readiness', 'release_debt', 'release_debt_reason', 'warnings',
    ]);
    expect(d.plan).toBeNull();
    // 分层未开启：没有全量回归提醒
    expect(d.release_debt).toBeNull();
    expect(d.release_debt_reason).toBe('layered_disabled');
    expect(d.cli_version).toBe(envelope.version);
    expect(d.managed_assets).toEqual({ ok: true, reason: null, paths: [], action: null, sync_stamp: 'current' });
    expect(d.config).toEqual({
      // layered-lite-tier：配置视图另有档位的生效值（缺省完整档）
      enabled: false, tier: 'full', proposal_only: false,
      main_path_max: 50, shared_paths: [...DEFAULT_LAYERED_SHARED_PATHS], shared_paths_source: 'default', shared_path_coverage: [], invalid_fields: [],
    });
    expect(d.main_path).toEqual({ count: 1, limit: 50, files: [S01], problems: [] });
    expect(d.last_run).toEqual({
      result: 'unknown', reason: 'no_proposal_run', run_id: null, started_at: null, proposal_slug: null, summary: null,
    });
    expect(d.readiness).toEqual({ ready: true, items: [] });
    expect(d.warnings).toEqual([]);

    // 文本输出：退出码 0，含各部分的标题
    const text = cli(root, ['layered', 'status']);
    expect(text.status, text.stderr).toBe(0);
    for (const title of ['CLI 版本', '开关保护的安装状态', '生效配置', '主链路小节', '上一次提案级验收', '就绪问题清单']) {
      expect(text.stdout, title).toContain(title);
    }
    // 只读：项目内没有任何文件被创建或修改
    expect(snapshot(root)).toEqual(before);
  });

  it('UT-S13-346: shared_paths 的来源与 main_path_max 的生效值', () => {
    const a = status(lp({ shared_paths: ['src/shared/**'], main_path_max: 3 })).data;
    expect(a.config.shared_paths_source).toBe('config');
    expect(a.config.shared_paths).toEqual(['src/shared/**']);
    expect(a.config.main_path_max).toBe(3);
    expect(a.main_path.limit).toBe(3);

    const b = status(lp({ shared_paths: [] })).data;
    expect(b.config.shared_paths_source).toBe('config');
    expect(b.config.shared_paths).toEqual([]);

    const c = status(lp({ enabled: true })).data;
    expect(c.config.enabled).toBe(true);
    expect(c.config.shared_paths_source).toBe('default');
    expect(c.config.shared_paths).toEqual([...DEFAULT_LAYERED_SHARED_PATHS]);
  });
});

// ───────────────────────────── 历史摘要的写入与读取 ─────────────────────────────

describe('S13 分层验收的开启与自检 — 验收历史的 layers 摘要', () => {
  it('UT-S13-357: 历史记录 layers 摘要的写入条件', () => {
    // ① 分层开启，没有切片清单的普通提案
    const plain = lv();
    const r1 = runVerify(CLI, plain);
    expect(r1.data.verify_mode ?? null).toBeNull();
    const rec1 = indexRecord(plain, r1.data.history.run_id);
    expect(rec1).toMatchObject({ outcome: 'completed', level: 'proposal', verify_mode: null, result_source: 'executed' });
    expectSummaryMatches(rec1, r1.data);
    // verify 的 JSON 输出没有新增字段：data.layers 仍是既有的集合对象，没有摘要的键
    expect(r1.data.layers.inside_result_count).toBeUndefined();
    expect(r1.data.layers.expansion_level).toBeUndefined();
    expect(Object.keys(r1.data.history).sort()).toEqual(['index_path', 'raw_location', 'run_dir', 'run_id', 'write_status']);

    // ② 切片提案的 checkpoint；③ 同一提案推进到最终验收
    const s = sliced();
    const c1 = runVerify(CLI, s);
    expect(c1.data.verify_mode).toBe('slice-checkpoint');
    expect(c1.data.gate.result).toBe('PASS');
    const recC = indexRecord(s, c1.data.history.run_id);
    expect(recC.verify_mode).toBe('slice-checkpoint');
    expectSummaryMatches(recC, c1.data);
    let last = c1;
    for (let i = 0; i < 4 && last.data.verify_mode !== 'final'; i += 1) {
      // 已通过的切片在任务清单中勾选后再验收，直至进入最终验收
      const tasksPath = join(s.proposalDir!, 'tasks.md');
      writeFileSync(tasksPath, readFileSync(tasksPath, 'utf8').replace(/^- \[ \] (切片)/m, '- [x] $1'));
      last = runVerify(CLI, s);
      expect(last.data.gate.result, JSON.stringify(last.data.gate)).toBe('PASS');
    }
    expect(last.data.verify_mode).toBe('final');
    const recF = indexRecord(s, last.data.history.run_id);
    expect(recF.verify_mode).toBe('final');
    expectSummaryMatches(recF, last.data);

    // ④ 分层未开启的普通提案
    const off = lv({ layered: { enabled: false } });
    const r4 = runVerify(CLI, off);
    expect(r4.data.layers).toBeUndefined();
    const rec4 = indexRecord(off, r4.data.history.run_id);
    expect(rec4.outcome).toBe('completed');
    expect('layers' in rec4).toBe(false);

    // ⑤ 分层开启的发布级验收
    const rel = lv({ rel: true });
    const r5 = runVerify(CLI, rel, { args: ['--release', '--format', 'json'] });
    expect(r5.data.level).toBe('release');
    const rec5 = indexRecord(rel, r5.data.history.run_id);
    expect(rec5.level).toBe('release');
    expect('layers' in rec5).toBe(false);

    // ⑥ 分层开启，但没有预跑命令也没有结果文件而中止
    const abort = lv({ verify: { pre_run_command: undefined } });
    rmSync(join(abort.root, 'logos/resources/verify/test-results.jsonl'), { force: true });
    const r6 = spawnSync(process.execPath, [CLI, 'verify', '--format', 'json'], {
      cwd: abort.root, encoding: 'utf8', env: lvEnv(abort), timeout: 120_000,
    });
    expect(r6.status).not.toBe(0);
    const rec6 = newestRecord(abort);
    expect(rec6).toMatchObject({ outcome: 'aborted', error_code: 'NO_TEST_RESULTS' });
    expect('layers' in rec6).toBe(false);

    // ⑦ 评审 code-r1 F4：只收到未知编号的结果时，集合内结果数不计入它。
    // 未扩大到全量的普通验收：入口对执行集合内的用例一条都不上报，只上报一个已从测试规格中删除的旧编号
    const f = lv({ script: { cases: Object.fromEntries(P_DEFAULT.map(id => [id, 'none'])), foreign: { project: ['UT-S99-99'] } } });
    const run = runVerify(CLI, f);
    expect(run.data.layers.expansion.level).not.toBe('full');
    expect(run.data.consistency.unknown_result_ids).toEqual(['UT-S99-99']);
    expect(run.data.gate.result).toBe('FAIL');
    // verify 原有的账本一致性指标保留：未知编号的结果行仍计入 executed_count
    expect(run.data.summary.executed_count).toBe(1);
    expect(run.data.layers.outside_result_count).toBe(0);
    const rec = indexRecord(f, run.data.history.run_id);
    expect(rec).toMatchObject({ outcome: 'completed', result_source: 'executed' });
    expect(rec.layers).toMatchObject({ inside_result_count: 0, outside_result_count: 0 });
    // 同一个运行编号：status 不报告已收窄
    const st = cli(f.root, ['layered', 'status', '--format', 'json'], lvEnv(f));
    expect(st.status, st.stderr).toBe(0);
    expect(st.data.last_run).toMatchObject({ result: 'unknown', reason: 'no_results', run_id: rec.run_id });
  });

  it('UT-S13-358: 执行前判 FAIL 的记录照常写入摘要', () => {
    const f = lv({ docs: { 'core-S03-test-cases.md': table(['UT-S03-01', 'UT-S03-02']) + mainPathSection(['UT-S03-01', 'UT-S03-99']) } });
    const run = runVerify(CLI, f);
    expect(run.data.gate).toEqual({ result: 'FAIL', reason: 'main_path_invalid' });
    expect(run.calls).toHaveLength(0);
    const rec = indexRecord(f, run.data.history.run_id);
    expect(rec).toMatchObject({ outcome: 'completed', result_source: 'none', level: 'proposal' });
    expect(rec.layers.inside_result_count).toBe(0);
    expect(rec.layers.outside_result_count).toBe(0);
    expect(rec.layers.expansion_level).toBe(run.data.layers.expansion.level);
    expect(rec.layers.execution_count).toBe(run.data.layers.execution.count);
    // 该记录不能说明入口的行为：status 按 result_source 排除
    const st = cli(f.root, ['layered', 'status', '--format', 'json'], lvEnv(f));
    expect(st.status, st.stderr).toBe(0);
    expect(st.data.last_run).toMatchObject({ result: 'unknown', reason: 'not_executed', run_id: rec.run_id });

    // 评审 code-r1 F5：主链路合法、已开启分层，环境预检失败——verify 的输出没有 layers，历史摘要取本次已算出的分层计划
    const env = lv({ verify: { requirements: { checks: [{ name: 'never-ready', command: 'node -e "process.exit(1)"' }] } } });
    const blocked = runVerify(CLI, env);
    expect(blocked.data.gate.result).toBe('FAIL');
    expect(blocked.data.gate.reason).toBe('verify_env_not_ready');
    expect(blocked.calls).toHaveLength(0);
    expect(blocked.data.layers).toBeUndefined();
    const recEnv = indexRecord(env, blocked.data.history.run_id);
    expect(recEnv).toMatchObject({ outcome: 'completed', result_source: 'none', level: 'proposal' });
    expect(recEnv.layers).toMatchObject({ inside_result_count: 0, outside_result_count: 0 });
    expect(['none', 'module', 'full']).toContain(recEnv.layers.expansion_level);
    expect(recEnv.layers.execution_count).toBe(P_DEFAULT.length);
    const stEnv = cli(env.root, ['layered', 'status', '--format', 'json'], lvEnv(env));
    expect(stEnv.status, stEnv.stderr).toBe(0);
    // 指向该次运行并给出 not_executed，而不是 no_layers_summary
    expect(stEnv.data.last_run).toMatchObject({ result: 'unknown', reason: 'not_executed', run_id: recEnv.run_id });
  });

  it('UT-S13-359: layers 的读取校验与旧记录兼容', () => {
    const root = lp();
    const r1 = record(50, { layers: 'narrow' });
    const r2 = record(49, { layers: L('all', 3, 3, 0) });
    const r3 = record(48, { layers: L('none', 3, 3, -1) });
    const r4 = record(47, { layers: { expansion_level: 'none', execution_count: 3, outside_result_count: 0 } });
    const r6 = record(45, { layers: L('none', 3, 3, 0) });
    writeHistory(root, [r1, r2, r3, r4, r6]);
    const r5Rel = `${HISTORY_DIR}/20261128T104600000Z-verify-broken.json`;
    put(root, r5Rel, '{ not json');
    const corrupt = [r1, r2, r3, r4].map(r => `${HISTORY_DIR}/${r.run_id}.json`).concat(r5Rel);
    const before = Object.fromEntries(corrupt.map(rel => [rel, readFileSync(join(root, rel), 'utf8')]));

    const st = status(root);
    expect(st.status, st.stderr).toBe(0);
    expect(st.data.last_run).toMatchObject({ result: 'narrowed', reason: null, run_id: r6.run_id });
    expect(st.data.warnings.map((w: any) => w.code)).toEqual(Array(5).fill('verification_history_corrupt'));
    expect(st.data.warnings.map((w: any) => w.path).sort()).toEqual([...corrupt].sort());
    // 不修复、不删除损坏的文件
    for (const rel of corrupt) expect(readFileSync(join(root, rel), 'utf8'), rel).toBe(before[rel]);

    // 没有 layers 的旧记录照常读取；带 layers 的记录由 history list 原样返回
    const old = record(44, { cli_version: '0.16.31' });
    writeHistory(root, [old]);
    const list = cli(root, ['history', 'list', '--format', 'json', '--limit', '50']);
    expect(list.status, list.stderr).toBe(0);
    const runs: any[] = list.data.runs;
    expect(runs.map(r => r.run_id)).toEqual([r6.run_id, old.run_id]);
    expect(runs[0].layers).toEqual(L('none', 3, 3, 0));
    expect('layers' in runs[1]).toBe(false);
  });
});

// ───────────────────────────── 入口是否收窄 ─────────────────────────────

describe('S13 分层验收的开启与自检 — 上一次验收的入口是否收窄', () => {
  it('UT-S13-360: 选取规则：普通提案与最终验收都算，checkpoint、发布级与 smoke 不算', () => {
    // 甲组（从新到旧）：smoke、发布级、checkpoint、普通提案 N（集合外 2）、更早的最终验收（集合外 0）
    const n = record(30, { verify_mode: null, proposal: { slug: 'plain-change', run_dir: 'verify-runs/n' }, layers: L('none', 3, 3, 2) });
    const jia = statusWith([
      record(34, { kind: 'smoke', environment: 'test', deploy_id: 'd1' }),
      record(33, { level: 'release', proposal: null, raw_location: 'none', layers: undefined }),
      record(32, { verify_mode: 'slice-checkpoint', attempted_slice_id: 'slice-a', layers: L('none', 2, 2, 0) }),
      n,
      record(29, { verify_mode: 'final', layers: L('none', 3, 3, 0) }),
    ]).data;
    expect(jia.last_run).toMatchObject({ result: 'not_narrowed', reason: null, run_id: n.run_id, proposal_slug: 'plain-change' });
    expect(jia.last_run.summary.outside_result_count).toBe(2);

    // 乙组：最新为最终验收 F（module 级扩大、集合外 0），更早一条普通提案（集合外 2）
    const f = record(31, { verify_mode: 'final', layers: L('module', 5, 5, 0) });
    const yi = statusWith([f, record(30, { layers: L('none', 3, 3, 2) })]).data;
    expect(yi.last_run).toMatchObject({ result: 'narrowed', reason: null, run_id: f.run_id });
    expect(yi.last_run.summary.expansion_level).toBe('module');
  });

  it('UT-S13-361: 判读：集合外有结果即未收窄，集合内外都为 0 时无法判断', () => {
    const arms: Array<[number, number, string, string | null]> = [
      [3, 0, 'narrowed', null],
      [3, 1, 'not_narrowed', null],
      [0, 1, 'not_narrowed', null],
      [0, 0, 'unknown', 'no_results'],
    ];
    for (const [inside, outside, result, reason] of arms) {
      const rec = record(20, { layers: L('none', 3, inside, outside) });
      const d = statusWith([rec]).data;
      const label = `集合内 ${inside} / 集合外 ${outside}`;
      expect(d.last_run.result, label).toBe(result);
      expect(d.last_run.reason, label).toBe(reason);
      expect(d.last_run.run_id, label).toBe(rec.run_id);
      const notices = d.readiness.items.filter((i: any) => i.code === 'runner_not_narrowed');
      if (result === 'not_narrowed') {
        expect(notices, label).toHaveLength(1);
        expect(notices[0], label).toMatchObject({ severity: 'notice', field: null, file: null, id: null, line: null, problem: null });
      } else {
        expect(notices, label).toHaveLength(0);
      }
      // 提示不影响是否可以开启
      expect(d.readiness.ready, label).toBe(true);
    }
  });

  it('UT-S13-362: 无法判断的各原因', () => {
    // ① 历史只有 smoke 与 checkpoint 记录
    const none = statusWith([
      record(21, { kind: 'smoke', environment: 'test' }),
      record(20, { verify_mode: 'slice-checkpoint', attempted_slice_id: 'slice-a', layers: L('none', 2, 2, 0) }),
    ]).data;
    expect(none.last_run).toEqual({
      result: 'unknown', reason: 'no_proposal_run', run_id: null, started_at: null, proposal_slug: null, summary: null,
    });

    // ②～⑦：最新一条无法判读，其前另有一条更早的、可判读为已收窄的记录
    const arms: Array<[string, Record<string, unknown>, string]> = [
      ['② 没有 layers（未开启分层）', {}, 'no_layers_summary'],
      ['③ 0.16.31 的记录', { cli_version: '0.16.31' }, 'no_layers_summary'],
      ['④ result_source none', { result_source: 'none', layers: L('none', 3, 0, 0) }, 'not_executed'],
      ['⑤ result_source reused', { result_source: 'reused', layers: L('none', 3, 3, 0) }, 'results_reused'],
      ['⑥ aborted、没有 layers', { outcome: 'aborted', gate: { result: null, reason: null }, error_code: 'NO_TEST_RESULTS' }, 'run_aborted'],
      ['⑦ aborted、result_source executed', {
        outcome: 'aborted', gate: { result: null, reason: null }, error_code: 'NO_TEST_CASES', result_source: 'executed',
      }, 'run_aborted'],
    ];
    for (const [label, over, reason] of arms) {
      const earlier = record(10, { layers: L('none', 3, 3, 0) });
      const latest = record(20, over);
      const d = statusWith([latest, earlier]).data;
      expect(d.last_run.result, label).toBe('unknown');
      expect(d.last_run.reason, label).toBe(reason);
      // 不回退到更早那条
      expect(d.last_run.run_id, label).toBe(latest.run_id);
      expect(d.last_run.run_id, label).not.toBe(earlier.run_id);
      // layered-lite-tier：旧记录的摘要没有 tier，status 按完整档给出
      expect(d.last_run.summary, label).toEqual(over.layers ? { tier: 'full', ...(over.layers as Layers) } : null);
    }
  });

  it('UT-S13-363: 先收窄、后全量：不回退到更早的记录', () => {
    for (const outside of [0, 4]) {
      const r1 = record(10, { layers: L('none', 3, 3, 0) });
      const r2 = record(20, { layers: L('full', 9, 9, outside) });
      const d = statusWith([r1, r2]).data;
      const label = `集合外 ${outside}`;
      expect(d.last_run, label).toMatchObject({ result: 'unknown', reason: 'expanded_to_full', run_id: r2.run_id });
      expect(d.last_run.summary.expansion_level, label).toBe('full');
      expect(d.readiness.items.filter((i: any) => i.code === 'runner_not_narrowed'), label).toHaveLength(0);
    }
  });
});
