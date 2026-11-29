/**
 * S13 分层验收的开启与自检（layered-status-enable，切片 2）：开关命令的场景测试。
 * 覆盖 ST-S13-65～72、74
 * （与 logos/resources/test/core-S13-test-cases.md「S13 分层验收的开启与自检测试（layered-status-enable）」对齐；
 * 场景「S13 分层验收的开启与自检」Step 1～24、EX-13.106、109～112、116、117、123、124）。
 *
 * 全部用例执行真实的 `openlogos sync`、`openlogos layered` 与 `openlogos verify`（构建后的 cli/dist/index.js）。
 * 夹具在分层验收夹具 LV 之上搭建：先不建提案，真实执行一次 sync 并提交；需要「验收未扩大到全量」的用例
 * 一律先开启并提交、再建立提案（验收配置相对提案起点发生变化时该提案的验收会扩大到全量）。
 * 测试入口是夹具自带的记录型小程序，只决定上报哪些用例的结果；历史记录都由 verify 写出，不手工伪造。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S13）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildTestChangeSet } from '../src/lib/test-change-set.js';
import { planSlices } from '../src/commands/slice.js';
import {
  SLUG, commitAll, createLv, declarationYaml, destroyLv, git, lvEnv, mainPathSection, put, runVerify, setDeclaration, setScript, table,
} from './golden/s13-layered-fixture.mjs';
import { CLI, CONFIG, HISTORY_DIR } from './layered-switch-fixture.js';

vi.setConfig({ testTimeout: 300_000 });

type Lv = ReturnType<typeof createLv>;
const made: Lv[] = [];
afterEach(() => { while (made.length) destroyLv(made.pop()!); });

function run(f: Lv, args: string[]) {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: f.root, encoding: 'utf8', env: lvEnv(f), timeout: 120_000 });
  const last = (text: string) => {
    const line = (text ?? '').split('\n').reverse().find(l => l.trim().startsWith('{'));
    try { return line ? JSON.parse(line) : null; } catch { return null; }
  };
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', data: last(r.stdout ?? '')?.data ?? null, error: last(r.stderr ?? '')?.error ?? null };
}
const layered = (f: Lv, sub: string) => run(f, ['layered', sub, '--format', 'json']);
const status = (f: Lv) => {
  const r = layered(f, 'status');
  expect(r.status, r.stderr).toBe(0);
  return r.data;
};
const verify = (f: Lv) => runVerify(CLI, f);
const config = (f: Lv): Record<string, any> => JSON.parse(readFileSync(join(f.root, CONFIG), 'utf8'));
const warningCodes = (data: any): string[] => (data.warnings ?? []).map((w: any) => w.code);
const indexRecord = (f: Lv, runId: string): Record<string, any> => JSON.parse(readFileSync(join(f.root, HISTORY_DIR, `${runId}.json`), 'utf8'));

/**
 * 没有提案的已同步项目：在 LV 上真实执行 sync（使开关保护的安装检查通过）并提交。
 * `layered` 为 null 时配置中没有 `verify.layered`。
 */
function synced(opts: Record<string, unknown> = {}): Lv {
  const f = createLv({ buildTestChangeSet, guard: 'none', layered: null, ...opts, config: { aiTool: 'claude-code', ...((opts.config as object) ?? {}) } });
  made.push(f);
  const sync = run(f, ['sync']);
  expect(sync.status, `${sync.stdout}\n${sync.stderr}`).toBe(0);
  commitAll(f, 'synced');
  return f;
}

interface ProposalOptions { mod?: boolean; slices?: boolean; changes?: Record<string, string> }

/**
 * 以当前 HEAD 为起点建立活跃提案（与 LV 夹具建提案的形态相同）：提案正文与受影响场景声明、任务清单、
 * 测试规格 delta、已合并规格与 SPEC_MERGED、guard（baseRef 为当前 HEAD）。`slices` 为 true 时另写两片的切片清单。
 */
function openProposal(f: Lv, opts: ProposalOptions = {}): void {
  const head = git(f.root, ['rev-parse', 'HEAD']);
  const mod = opts.mod === true;
  const target = opts.slices ? 'core-S90-test-cases.md' : mod ? 'backend-S05-test-cases.md' : 'core-S01-test-cases.md';
  const owner = mod ? 'backend' : 'core';
  const a = ['UT-S90-01', 'UT-S90-02'];
  const b = ['UT-S90-03'];
  const added = opts.slices ? [...a, ...b] : [mod ? 'UT-S05-03' : 'UT-S01-04'];
  const proposalDir = join(f.root, 'logos/changes', SLUG);
  setDeclaration(f, declarationYaml(mod ? { scenarios: [] } : {}));
  put(f.root, `logos/changes/${SLUG}/tasks.md`, opts.slices
    ? ['# 实现任务', '', '## [delta] 规格变更', '- [x] 已合并', '', '## [code] 代码实现',
      `- [ ] 切片1：能力 a（覆盖 ${a.join('、')}）`, `- [ ] 切片2：能力 b（覆盖 ${b.join('、')}）`, ''].join('\n')
    : '# 实现任务\n\n## [code] 代码实现\n- [x] 实现\n');
  put(f.root, `logos/changes/${SLUG}/deltas/test/${target}`, `## ADDED — 新增用例\n\n${table(added)}`);
  const targetPath = join(f.root, 'logos/resources/test', target);
  const before = existsSync(targetPath) ? readFileSync(targetPath, 'utf8') : null;
  const after = before === null ? table(added) : `${before}\n${table(added)}`;
  put(f.root, `logos/resources/test/${target}`, after);
  put(f.root, `logos/changes/${SLUG}/SPEC_MERGED`, `${JSON.stringify({
    type: 'baseline_closure_spec_complete',
    test_change_set: buildTestChangeSet({
      change: SLUG, module: owner,
      targets: [{ targetPath: `logos/resources/test/${target}`, beforeBytes: before === null ? null : Buffer.from(before), afterBytes: Buffer.from(after) }],
    }),
  }, null, 2)}\n`);
  put(f.root, 'logos/.openlogos-guard', JSON.stringify({ activeChange: SLUG, module: owner, createdAt: '2026-11-28T00:00:00.000Z', baseRef: head }, null, 2));
  // 提案期间修改一个不匹配缺省 shared_paths 的源码文件
  const changes = opts.changes ?? (mod ? { 'backend/api.ts': 'export const api = 2;\n' } : { 'src/core.ts': 'export const core = 2;\n' });
  for (const [rel, content] of Object.entries(changes)) put(f.root, rel, content);
  f.proposalDir = proposalDir;
  if (opts.slices) {
    writeFileSync(join(proposalDir, 'SLICES_APPROVED'), '');
    const specTarget = `logos/resources/test/${target}`;
    const slicesFile = join(proposalDir, 'slices.json');
    writeFileSync(slicesFile, JSON.stringify({ slices: [
      { slice_id: 'slice-a', task_text: `切片1：能力 a（覆盖 ${a.join('、')}）`, owned_test_ids: a, runner_selectors: a, spec_targets: [specTarget] },
      { slice_id: 'slice-b', task_text: `切片2：能力 b（覆盖 ${b.join('、')}）`, owned_test_ids: b, runner_selectors: b, spec_targets: [specTarget] },
    ] }, null, 2));
    planSlices(f.root, slicesFile);
  }
}

/** 先用真实 CLI 开启并提交，再建立普通提案（ST-S13-65 的顺序）。 */
function enabledThenProposal(mode: 'narrow' | 'wide' = 'narrow', proposal: ProposalOptions = {}): Lv {
  const f = synced();
  const en = layered(f, 'enable');
  expect(en.status, en.stderr).toBe(0);
  commitAll(f, 'enable layered');
  openProposal(f, proposal);
  setScript(f, { mode });
  return f;
}

describe('S13 分层验收的开启与自检 — 开启后的普通提案', () => {
  it('ST-S13-65: 普通提案端到端：开启并提交 → 建立提案 → 验收 → 报告已收窄', () => {
    const f = synced();
    // ① 未开启，没有活跃提案
    const before = status(f);
    expect(before.config.enabled).toBe(false);
    expect(before.readiness.ready).toBe(true);
    expect(before.managed_assets.ok).toBe(true);
    expect(before.last_run.reason).toBe('no_proposal_run');
    // ② 开启
    const en = layered(f, 'enable');
    expect(en.status, en.stderr).toBe(0);
    expect(en.data).toMatchObject({ enabled: true, changed: true, active_change: null });
    expect(en.data.hints).not.toContain('active_change_next_verify_full');
    // ③ 提交配置改动；④ 建立活跃提案（没有切片清单）
    commitAll(f, 'enable layered');
    openProposal(f);
    setScript(f, { mode: 'narrow' });
    // ⑤ 验收
    const v = verify(f);
    expect(v.data.verify_mode ?? null).toBeNull();
    expect(v.data.layers.expansion.level).not.toBe('full');
    expect(v.data.layers.outside_result_count).toBe(0);
    expect(warningCodes(v.data)).not.toContain('layered_runner_not_narrowed');
    const h = v.data.history.run_id;
    // ⑥ 报告已收窄
    const after = status(f);
    expect(after.config.enabled).toBe(true);
    expect(after.last_run).toMatchObject({ result: 'narrowed', reason: null, run_id: h, proposal_slug: SLUG });
    expect(after.last_run.summary.outside_result_count).toBe(0);
    expect(after.last_run.summary.inside_result_count).toBeGreaterThan(0);
    expect(after.readiness.items.map((i: any) => i.code)).not.toContain('runner_not_narrowed');
  });

  it('ST-S13-66: 普通提案端到端：入口照旧执行全量 → 报告未收窄', () => {
    const f = enabledThenProposal('wide');
    const v = verify(f);
    expect(v.data.layers.expansion.level).not.toBe('full');
    expect(warningCodes(v.data)).toContain('layered_runner_not_narrowed');
    expect(v.data.layers.outside_result_count).toBeGreaterThan(0);
    const st = status(f);
    expect(st.last_run).toMatchObject({ result: 'not_narrowed', reason: null, run_id: v.data.history.run_id });
    expect(st.last_run.summary.outside_result_count).toBe(v.data.layers.outside_result_count);
    const notice = st.readiness.items.find((i: any) => i.code === 'runner_not_narrowed');
    expect(notice).toMatchObject({ severity: 'notice' });
    expect(st.readiness.ready).toBe(true);
  });

  it('ST-S13-67: 最近一次没有启动测试命令或只读了旧结果时无法判断', () => {
    const f = enabledThenProposal();
    const first = verify(f);
    expect(status(f).last_run).toMatchObject({ result: 'narrowed', run_id: first.data.history.run_id });

    // 甲：主链路小节列出未定义的编号，验收在执行前判 FAIL
    const s03 = 'logos/resources/test/core-S03-test-cases.md';
    const original = readFileSync(join(f.root, s03), 'utf8');
    put(f.root, s03, table(['UT-S03-01', 'UT-S03-02']) + mainPathSection(['UT-S03-01', 'UT-S03-99']));
    const jia = verify(f);
    expect(jia.data.gate).toEqual({ result: 'FAIL', reason: 'main_path_invalid' });
    const stJia = status(f);
    expect(stJia.last_run).toMatchObject({ result: 'unknown', reason: 'not_executed', run_id: jia.data.history.run_id });
    expect(stJia.readiness.items.filter((i: any) => i.severity === 'blocker').map((i: any) => i.code)).toEqual(['main_path_invalid']);

    // 乙：恢复主链路小节，移除预跑命令，保留上一轮的结果文件
    put(f.root, s03, original);
    const cfg = config(f);
    delete cfg.verify.pre_run_command;
    put(f.root, CONFIG, `${JSON.stringify(cfg, null, 2)}\n`);
    const yi = verify(f);
    expect(yi.calls).toHaveLength(0);
    const recYi = indexRecord(f, yi.data.history.run_id);
    expect(recYi.result_source).toBe('reused');
    const stYi = status(f);
    expect(stYi.last_run).toMatchObject({ result: 'unknown', reason: 'results_reused', run_id: yi.data.history.run_id });
    // 两次都不返回更早那次的已收窄
    expect(stYi.last_run.run_id).not.toBe(first.data.history.run_id);
  });

  it('ST-S13-68: 连续两次验收，先收窄、后全量', () => {
    const f = enabledThenProposal();
    const first = verify(f);
    expect(first.data.layers.expansion.level).not.toBe('full');
    expect(status(f).last_run).toMatchObject({ result: 'narrowed', run_id: first.data.history.run_id });
    // 改动共享路径自 shared-path-declared-coverage 起不再扩大到全量，改用声明要求全量来制造全量
    setDeclaration(f, declarationYaml({ shared: 'true' }));
    const second = verify(f);
    expect(second.data.layers.expansion.level).toBe('full');
    expect(second.data.layers.expansion.reasons.map((r: any) => r.code)).toEqual(['shared_change_declared']);
    const st = status(f);
    expect(st.last_run).toMatchObject({ result: 'unknown', reason: 'expanded_to_full', run_id: second.data.history.run_id });
    expect(st.last_run.summary.expansion_level).toBe('full');
  });

  it('ST-S13-69: 关闭：disable → status 报告未开启，其后的验收没有摘要', () => {
    const f = enabledThenProposal();
    verify(f);
    const before = config(f);
    // ① 关闭
    const dis = layered(f, 'disable');
    expect(dis.status, dis.stderr).toBe(0);
    expect(dis.data).toMatchObject({ enabled: false, changed: true, previous_enabled: true, active_change: SLUG });
    // 单模块项目没有按模块限定范围：关闭后本来就执行全部用例，不给「回落全量」的提示
    expect(dis.data.hints).toEqual(['layered_narrowing_off']);
    const expected = JSON.parse(JSON.stringify(before));
    expected.verify.layered.enabled = false;
    expect(config(f)).toEqual(expected);
    // ② 报告未开启
    expect(status(f).config.enabled).toBe(false);
    // ③ 其后的验收没有摘要
    const v = verify(f);
    expect(v.data.layers).toBeUndefined();
    expect('layers' in indexRecord(f, v.data.history.run_id)).toBe(false);
    // ④ 无法判断：该次没有分层摘要
    expect(status(f).last_run).toMatchObject({ result: 'unknown', reason: 'no_layers_summary', run_id: v.data.history.run_id });
    // ⑤ 再执行一次：零写入
    const raw = readFileSync(join(f.root, CONFIG), 'utf8');
    const again = layered(f, 'disable');
    expect(again.data).toMatchObject({ changed: false });
    expect(readFileSync(join(f.root, CONFIG), 'utf8')).toBe(raw);
  });

  it('ST-S13-70: 切片提案：checkpoint 不作依据，最终验收作依据', () => {
    const f = enabledThenProposal('narrow', { slices: true });
    // ① 首片的切片 checkpoint
    const c1 = verify(f);
    expect(c1.data.verify_mode).toBe('slice-checkpoint');
    expect(c1.data.gate.result).toBe('PASS');
    const recC = indexRecord(f, c1.data.history.run_id);
    expect(recC.layers).toBeDefined();
    const st1 = status(f);
    expect(st1.last_run.run_id).not.toBe(c1.data.history.run_id);
    expect(st1.last_run).toMatchObject({ result: 'unknown', reason: 'no_proposal_run', run_id: null });
    // ② 完成各片后的最终验收
    let last = c1;
    const tasks = join(f.proposalDir!, 'tasks.md');
    for (let i = 0; i < 4 && last.data.verify_mode !== 'final'; i += 1) {
      writeFileSync(tasks, readFileSync(tasks, 'utf8').replace(/^- \[ \] (切片)/m, '- [x] $1'));
      last = verify(f);
      expect(last.data.gate.result, JSON.stringify(last.data.gate)).toBe('PASS');
    }
    expect(last.data.verify_mode).toBe('final');
    expect(last.data.layers.expansion.level).not.toBe('full');
    expect(status(f).last_run).toMatchObject({ result: 'narrowed', reason: null, run_id: last.data.history.run_id });
  });
});

describe('S13 分层验收的开启与自检 — 在活跃提案中切换与关闭后的范围', () => {
  it('ST-S13-71: 在活跃提案中开启：开关的变化本身不使该提案的验收扩大到全量', () => {
    const arms: Array<[string, boolean, 'false' | 'true', Record<string, unknown> | null]> = [
      ['① 开启后不提交', false, 'false', null],
      ['② 开启后在提案内提交', true, 'false', null],
      ['③ 声明要求全量', false, 'true', null],
      ['④ 配置文件已有覆盖声明', false, 'false', { shared_paths: [{ path: CONFIG, covered_by: ['S03'] }] }],
    ];
    for (const [label, commitConfig, shared, layeredBase] of arms) {
      // 分层未开启时先建立活跃提案
      const f = synced(layeredBase ? { layered: layeredBase } : {});
      openProposal(f);
      if (shared === 'true') setDeclaration(f, declarationYaml({ shared: 'true' }));
      setScript(f, { mode: 'narrow' });
      const en = layered(f, 'enable');
      expect(en.status, `${label} ${en.stderr}`).toBe(0);
      expect(en.data, label).toMatchObject({ changed: true, active_change: SLUG });
      expect(en.data.hints, label).not.toContain('active_change_next_verify_full');
      if (commitConfig) commitAll(f, 'enable inside proposal');
      const v = verify(f);
      const st = status(f);
      if (shared === 'true') {
        expect(v.data.layers.expansion.level, label).toBe('full');
        expect(v.data.layers.expansion.reasons.map((r: any) => r.code), label).toEqual(['shared_change_declared']);
        expect(v.data.layers.shared_paths.uncovered, label).toEqual([{ file: CONFIG, kind: 'verify_config', detail: `${CONFIG}（verify）` }]);
        expect(warningCodes(v.data), label).not.toContain('layered_shared_change_unverified');
        expect(st.last_run, label).toMatchObject({ result: 'unknown', reason: 'expanded_to_full', run_id: v.data.history.run_id });
        continue;
      }
      expect(v.data.layers.expansion.level, label).not.toBe('full');
      expect(v.calls[0].eligible, label).toEqual(v.data.layers.total.ids);
      if (layeredBase) {
        expect(v.data.layers.shared_paths.covered, label).toEqual([{ file: CONFIG, scenarios: ['S03'] }]);
        expect(v.data.layers.shared_paths.uncovered, label).toEqual([]);
        expect(v.data.layers.affected.scenarios.find((s: any) => s.id === 'S03').sources, label).toContain('shared_path');
        const executed = v.calls.flatMap((c: any) => c.executed as string[]);
        for (const id of ['UT-S03-01', 'UT-S03-02']) expect(executed, `${label} ${id}`).toContain(id);
        expect(warningCodes(v.data), label).not.toContain('layered_shared_change_unverified');
      } else {
        expect(v.data.layers.shared_paths.uncovered, label).toEqual([{ file: CONFIG, kind: 'verify_config', detail: `${CONFIG}（verify）` }]);
        expect(warningCodes(v.data), label).toContain('layered_shared_change_unverified');
      }
      expect(st.last_run, label).toMatchObject({ result: 'narrowed', run_id: v.data.history.run_id });
    }
  });

  it('ST-S13-79: 端到端：在活跃提案中开启分层并提交，随后的共享改动仍不扩大', () => {
    const f = synced();
    openProposal(f);
    setScript(f, { mode: 'narrow' });
    const en = layered(f, 'enable');
    expect(en.status, en.stderr).toBe(0);
    expect(en.data.hints).not.toContain('active_change_next_verify_full');
    commitAll(f, 'enable inside proposal');
    put(f.root, 'package.json', '{}\n');
    const v = verify(f);
    expect(v.data.layers.expansion.level).not.toBe('full');
    expect(v.data.layers.shared_paths.uncovered.map((u: any) => [u.file, u.kind])).toEqual([
      [CONFIG, 'verify_config'], ['package.json', 'shared_path'],
    ]);
    expect(v.calls[0].eligible).toEqual(v.data.layers.total.ids);
    expect(status(f).last_run).toMatchObject({ result: 'narrowed', run_id: v.data.history.run_id });
  });

  it('ST-S13-80: 端到端：起点已开启、在活跃提案中关闭的多模块提案，提示与实际范围一致', () => {
    // 多模块项目（core / backend / web 各声明路径、各有命令组），分层已开启并提交；提案只改 backend
    const f = synced({ mod: true, layered: { enabled: true } });
    openProposal(f, { mod: true });
    setScript(f, { mode: 'narrow' });
    const runners = (r: any): string[] => Array.from(new Set(r.calls.map((c: any) => c.runner as string))).sort();
    // ① 分层验收：未扩大到全量，web 的命令组没有被启动
    const one = verify(f);
    expect(one.data.layers.expansion.level).not.toBe('full');
    expect(runners(one)).not.toContain('web');
    // ② 关闭：确会回落全量，给出提示
    const dis = layered(f, 'disable');
    expect(dis.data.changed).toBe(true);
    expect(dis.data.hints).toEqual(['layered_narrowing_off', 'active_change_next_verify_full']);
    // ③ 未分层的验收按模块限定范围回落全量，与 ② 的提示相符
    const three = verify(f);
    expect(three.data.layers).toBeUndefined();
    expect(three.data.scope.mode).toBe('fallback-full');
    expect(three.data.scope.fallback_reason.code).toBe('shared_config_changed');
    expect(runners(three)).toEqual(['backend', 'core', 'web']);
    // ④ 再开启：配置回到提案起点，不给提示
    const en = layered(f, 'enable');
    expect(en.data.hints).not.toContain('active_change_next_verify_full');
    // ⑤ 再次按分层收窄
    const five = verify(f);
    expect(five.data.layers.expansion.level).not.toBe('full');
    expect(runners(five)).not.toContain('web');
  });

  it('ST-S13-72: 关闭后按项目原有范围验收，不是全量', () => {
    // 多模块项目（core / backend / web 各声明路径、各有命令组），分层已开启并提交
    const f = synced({ mod: true, layered: { enabled: true } });
    // ① 关闭：回执不承诺全量；文本形态同样不出现「全量」
    const dis = layered(f, 'disable');
    expect(dis.status, dis.stderr).toBe(0);
    expect(dis.data.hints).toEqual(['layered_narrowing_off']);
    expect(layered(f, 'enable').status).toBe(0);
    const text = run(f, ['layered', 'disable']);
    expect(text.status, text.stderr).toBe(0);
    expect(text.stdout).toContain('恢复为项目原有的验收范围');
    expect(text.stdout).not.toContain('全量');
    expect(config(f).verify.layered.enabled).toBe(false);
    // ② 提交；③ 建立一个只修改 backend 模块文件的提案
    commitAll(f, 'disable layered');
    openProposal(f, { mod: true });
    setScript(f, { mode: 'narrow' });
    // ④ 验收只执行被改动模块
    const v = verify(f);
    expect(v.data.scope.mode).toBe('module');
    expect(v.data.scope.modules).toEqual(['backend']);
    const runners = v.calls.map((c: any) => c.runner);
    expect(runners).toEqual(['backend']);
    expect(runners).not.toContain('web');
    const executed = v.calls.flatMap((c: any) => c.executed as string[]);
    expect(executed.some((id: string) => id.startsWith('UT-S07-'))).toBe(false);
    expect(v.data.layers).toBeUndefined();
    expect('layers' in indexRecord(f, v.data.history.run_id)).toBe(false);
  });

  it('ST-S13-74: 活跃提案中先开启再关闭、配置回到提案起点：回执不报全量，验收仍按模块范围', () => {
    // 多模块项目，verify.layered 显式为 { enabled: false } 并提交
    const f = synced({ mod: true, layered: { enabled: false } });
    const base = config(f);
    openProposal(f, { mod: true });
    setScript(f, { mode: 'narrow' });
    // ① 开启：与提案起点有差异
    const en = layered(f, 'enable');
    expect(en.data).toMatchObject({ changed: true, active_change: SLUG });
    expect(en.data.hints).not.toContain('active_change_next_verify_full');
    // ② 关闭：写入之后的配置与提案起点相同
    const dis = layered(f, 'disable');
    expect(dis.data).toMatchObject({ changed: true, active_change: SLUG });
    expect(dis.data.hints).toEqual(['layered_narrowing_off']);
    expect(config(f)).toEqual(base);
    // ③ 验收没有因验收配置变化扩大：范围只含被改动的模块
    const v = verify(f);
    expect(v.data.scope.mode).toBe('module');
    expect(v.data.scope.modules).toEqual(['backend']);
    expect(v.calls.map((c: any) => c.runner)).toEqual(['backend']);
  });
});
