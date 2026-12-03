/**
 * layered-lite-tier 切片 1：简易档的提案级验收集合——档位字段的读取与校验、按档位的扩大规则、
 * 只跑本提案用例、切片 checkpoint baseline 范围的基线部分。
 * 用例 ID 与 logos/resources/test/core-S13-test-cases.md「S13 分层验收简易档测试（layered-lite-tier）」严格对齐：
 * UT-S13-399～405、UT-S13-407～415、UT-S13-422、UT-S13-423。
 * 测试结果由全局 OpenLogos reporter（vitest.config.ts 注册）写入 logos/resources/verify/test-results.jsonl。
 *
 * 夹具 LT / LT-po：S13 夹具 LV，建立提案之前提交 verify.layered 为简易档（LT-po 另有 proposal_only: true）。
 * 声明为 lint 违规状态（pending、引用不存在的场景）的用例直接写入 proposal.md——夹具不经 openlogos merge，
 * SPEC_MERGED 由测试变更集构造器写出，verify 读取的是当时的 proposal.md。
 * 断言「入口被调用几次」「收到的清单」「实际执行了哪些用例」一律读项目外的调用记录。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTestChangeSet } from '../src/lib/test-change-set.js';
import { planSlices } from '../src/commands/slice.js';
import { normalizeLayeredConfig } from '../src/lib/verify-config.js';
import {
  ALL_DEFAULT, P_DEFAULT,
  createLv, declarationYaml, destroyLv, mainPathSection, runVerify, table,
} from './golden/s13-layered-fixture.mjs';

vi.setConfig({ testTimeout: 180_000 });

const CLI = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'dist', 'index.js');
const LITE = { enabled: true, tier: 'lite' };
const LITE_PO = { enabled: true, tier: 'lite', proposal_only: true };
/** 简易档、声明不可用且未扩大时的集合：本提案用例 ∪ delta 触及的 S01 ∪ 主链路。 */
const LITE_NO_DECL = ['UT-S01-01', 'UT-S01-02', 'UT-S01-03', 'UT-S01-04', 'UT-S03-01'];
const S03_BAD_MAIN = { 'core-S03-test-cases.md': table(['UT-S03-01', 'UT-S03-02']) + mainPathSection(['UT-S03-01', 'UT-S03-99']) };
const S03_TWO_MAIN = { 'core-S03-test-cases.md': table(['UT-S03-01', 'UT-S03-02']) + mainPathSection(['UT-S03-01', 'UT-S03-02']) };
const S03_NO_MAIN = { 'core-S03-test-cases.md': table(['UT-S03-01', 'UT-S03-02']) };
const NOT_EXPANDED_CODES = ['declaration_missing', 'declaration_invalid', 'assessment_unknown', 'scenario_unknown', 'module_scope_unavailable'];

type Lv = ReturnType<typeof createLv>;
const made: Lv[] = [];
afterEach(() => { while (made.length) destroyLv(made.pop()!); });
function lv(opts: Record<string, unknown> = {}): Lv {
  const f = createLv({ buildTestChangeSet, ...opts });
  made.push(f);
  return f;
}
const verify = (f: Lv) => runVerify(CLI, f);
const reasonCodes = (data: any): string[] => data.layers.expansion.reasons.map((r: any) => r.code);
const warningCodes = (data: any): string[] => (data.warnings ?? []).map((w: any) => w.code);
const warningOf = (data: any, code: string): any => (data.warnings ?? []).find((w: any) => w.code === code);
const executedOf = (run: { calls: any[] }): string[] => Array.from(new Set(run.calls.flatMap(c => c.executed as string[]))).sort();
const scenariosOf = (data: any): Record<string, string[]> =>
  Object.fromEntries(data.layers.affected.scenarios.map((s: any) => [s.id, s.sources]));

/** 夹具 LS：本提案新增 UT-S01-04、UT-S01-05，两片各 owned 一条；verify_scope 由配置冻结进切片清单。 */
function ls(sliceScope: 'baseline' | 'owned', opts: Record<string, any> = {}): Lv {
  const a = ['UT-S01-04'];
  const b = ['UT-S01-05'];
  const f = createLv({
    buildTestChangeSet,
    change: { target: 'core-S01-test-cases.md', added: [...a, ...b] },
    tasks: [
      '# 实现任务', '', '## [delta] 规格变更', '- [x] 已合并', '', '## [code] 代码实现',
      `- [ ] 切片1：能力 a（覆盖 ${a.join('、')}）`, `- [ ] 切片2：能力 b（覆盖 ${b.join('、')}）`, '',
    ].join('\n'),
    ...opts,
    verify: { slice_scope: sliceScope, ...(opts.verify ?? {}) },
  });
  made.push(f);
  writeFileSync(join(f.proposalDir!, 'SLICES_APPROVED'), '');
  const specTarget = 'logos/resources/test/core-S01-test-cases.md';
  const slicesFile = join(f.proposalDir!, 'slices.json');
  writeFileSync(slicesFile, JSON.stringify({ slices: [
    { slice_id: 'slice-a', task_text: `切片1：能力 a（覆盖 ${a.join('、')}）`, owned_test_ids: a, runner_selectors: a, spec_targets: [specTarget] },
    { slice_id: 'slice-b', task_text: `切片2：能力 b（覆盖 ${b.join('、')}）`, owned_test_ids: b, runner_selectors: b, spec_targets: [specTarget] },
  ] }, null, 2));
  planSlices(f.root, slicesFile);
  return f;
}

describe('S13 分层验收简易档 — 档位字段', () => {
  it('UT-S13-399: 档位字段的读取与生效值', () => {
    const arms: Array<[Record<string, unknown>, 'full' | 'lite', boolean]> = [
      [{}, 'full', false],
      [{ enabled: true }, 'full', false],
      [{ enabled: true, tier: 'lite' }, 'lite', false],
      [{ enabled: true, tier: 'lite', proposal_only: true }, 'lite', true],
      [{ enabled: true, tier: 'full', proposal_only: true }, 'full', false],
    ];
    for (const [raw, tier, proposalOnly] of arms) {
      const cfg = normalizeLayeredConfig(raw);
      expect(cfg.tier, JSON.stringify(raw)).toBe(tier);
      expect(cfg.proposalOnly, JSON.stringify(raw)).toBe(proposalOnly);
      expect(cfg.invalid, JSON.stringify(raw)).toEqual([]);
    }
    // 整个对象省略时同样是缺省值
    expect(normalizeLayeredConfig(undefined)).toMatchObject({ tier: 'full', proposalOnly: false, invalid: [] });
  });

  it('UT-S13-400: 档位字段取值非法按缺省处理并告警', () => {
    const a = verify(lv({ layered: { enabled: true, tier: 'simple' } }));
    expect(a.data.layers.tier).toBe('full');
    expect(warningOf(a.data, 'layered_config_invalid').fields).toEqual(['verify.layered.tier']);
    expect(a.data.gate).toEqual({ result: 'PASS', reason: null });
    expect(a.status).toBe(0);

    const b = verify(lv({ layered: { enabled: true, tier: 'lite', proposal_only: 'yes' } }));
    expect(b.data.layers.tier).toBe('lite');
    expect(b.data.layers.proposal_only).toBe(false);
    expect(warningOf(b.data, 'layered_config_invalid').fields).toEqual(['verify.layered.proposal_only']);
    expect(b.data.gate).toEqual({ result: 'PASS', reason: null });
    expect(b.status).toBe(0);
    // 非法的 proposal_only 按缺省 false：集合仍是三层合集
    expect(b.data.layers.total.ids).toEqual(P_DEFAULT);
  });

  it('UT-S13-415: proposal_only 在完整档下不生效', () => {
    const run = verify(lv({ layered: { enabled: true, tier: 'full', proposal_only: true } }));
    expect(run.data.layers.tier).toBe('full');
    expect(run.data.layers.proposal_only).toBe(false);
    expect(run.data.layers.total.ids).toEqual(P_DEFAULT);
    expect(executedOf(run)).toEqual(P_DEFAULT);
    expect(warningCodes(run.data)).not.toContain('layered_config_invalid');
  });
});

describe('S13 分层验收简易档 — 扩大规则', () => {
  it('UT-S13-401: 完整档行为不变：声明不可用仍扩大', () => {
    for (const layered of [{ enabled: true }, { enabled: true, tier: 'full' }]) {
      const run = verify(lv({ layered, declaration: null }));
      const name = JSON.stringify(layered);
      expect(run.data.layers.tier, name).toBe('full');
      expect(run.data.layers.proposal_only, name).toBe(false);
      expect(run.data.layers.expansion.level, name).toBe('full');
      expect(reasonCodes(run.data), name).toEqual(expect.arrayContaining(['declaration_missing', 'module_scope_unavailable']));
      expect(executedOf(run), name).toEqual(ALL_DEFAULT);
      expect(warningCodes(run.data), name).not.toContain('layered_declaration_not_expanded');
    }
  });

  it('UT-S13-402: 简易档、声明可用：集合与完整档相同', () => {
    const run = verify(lv({ layered: LITE }));
    const l = run.data.layers;
    expect(l.tier).toBe('lite');
    expect(l.proposal_only).toBe(false);
    expect(l.expansion).toEqual({ level: 'none', reasons: [] });
    expect(l.total.ids).toEqual(P_DEFAULT);
    expect(run.calls).toHaveLength(1);
    expect(run.calls[0].eligible).toEqual(P_DEFAULT);
    expect(executedOf(run)).toEqual(P_DEFAULT);
    const scenarios = scenariosOf(run.data);
    expect(scenarios.S01).toEqual(['delta']);
    expect(scenarios.S02).toEqual(['declared']);
    expect(warningCodes(run.data)).not.toContain('layered_declaration_not_expanded');
    // 与完整档在同一条件下的集合相同
    const full = verify(lv());
    expect(full.data.layers.total.ids).toEqual(l.total.ids);
  });

  it('UT-S13-403: 简易档、声明缺失：不扩大并给出警告', () => {
    // P 之外的 UT-S02-01 实际会失败：未被执行，门禁仍 PASS
    const run = verify(lv({ layered: LITE, declaration: null, script: { cases: { 'UT-S02-01': 'fail' } } }));
    const l = run.data.layers;
    expect(l.declaration.status).toBe('missing');
    expect(l.expansion).toEqual({ level: 'none', reasons: [] });
    expect(l.total.ids).toEqual(LITE_NO_DECL);
    expect(run.calls).toHaveLength(1);
    expect(run.calls[0].eligible).toEqual(LITE_NO_DECL);
    expect(executedOf(run)).toEqual(LITE_NO_DECL);
    for (const id of ['UT-S02-01', 'UT-S02-02', 'UT-S03-02', 'UT-S04-02']) expect(executedOf(run)).not.toContain(id);
    const warning = warningOf(run.data, 'layered_declaration_not_expanded');
    expect(warning).toBeDefined();
    expect(warning.declaration_status).toBe('missing');
    expect(run.data.gate).toEqual({ result: 'PASS', reason: null });
    expect(run.status).toBe(0);
  });

  it('UT-S13-404: 简易档、声明未填写、无法评估、引用不存在的场景：都不扩大，已识别场景照常计入', () => {
    const arms: Array<[string, string, string, string[]]> = [
      ['未填写', declarationYaml({ assessment: 'pending', scenarios: [] }), 'invalid', LITE_NO_DECL],
      ['无法评估', declarationYaml({ assessment: 'unknown', scenarios: ['S02'] }), 'unknown', P_DEFAULT],
      ['不存在的场景', declarationYaml({ scenarios: ['S02', 'S99'] }), 'scenario_unknown', P_DEFAULT],
    ];
    for (const [name, declaration, status, total] of arms) {
      const run = verify(lv({ layered: LITE, declaration }));
      const l = run.data.layers;
      expect(l.expansion.level, name).toBe('none');
      for (const code of NOT_EXPANDED_CODES) expect(reasonCodes(run.data), name).not.toContain(code);
      expect(l.declaration.status, name).toBe(status);
      expect(warningOf(run.data, 'layered_declaration_not_expanded')?.declaration_status, name).toBe(status);
      expect(l.total.ids, name).toEqual(total);
      expect(executedOf(run), name).toEqual(total);
      if (total === P_DEFAULT) expect(scenariosOf(run.data).S02, name).toContain('declared');
    }
  });

  it('UT-S13-405: 简易档、提案起点不可用：仍为全量', () => {
    // ① 对照：起点可读且缺声明时只执行选中的用例
    const ok = verify(lv({ layered: LITE, declaration: null }));
    expect(executedOf(ok)).toEqual(LITE_NO_DECL);
    // ②③ 同一项目：缺 baseRef、baseRef 本地不存在
    for (const guard of ['no-base', 'bad-base']) {
      const run = verify(lv({ layered: LITE, declaration: null, guard }));
      expect(run.data.layers.tier, guard).toBe('lite');
      expect(run.data.layers.expansion.level, guard).toBe('full');
      expect(reasonCodes(run.data), guard).toContain('base_ref_unavailable');
      expect(executedOf(run), guard).toEqual(ALL_DEFAULT);
      expect(warningCodes(run.data), guard).not.toContain('layered_declaration_not_expanded');
    }
  });

  it('UT-S13-407: 简易档、没有活跃提案或声明要求全量', () => {
    // ① 没有活跃提案
    const none = lv({ layered: LITE });
    rmSync(join(none.root, 'logos/.openlogos-guard'));
    const a = verify(none);
    expect(a.data.layers.expansion.level).toBe('full');
    expect(reasonCodes(a.data)).toContain('no_active_change');
    expect(a.data.layers.declaration.status).toBe('none');
    expect(executedOf(a)).toEqual(ALL_DEFAULT);
    // ② 声明 shared_change: true；③ 未填写但 shared_change: true
    for (const declaration of [declarationYaml({ shared: 'true' }), declarationYaml({ assessment: 'pending', shared: 'true' })]) {
      const run = verify(lv({ layered: LITE, declaration }));
      expect(run.data.layers.expansion.level, declaration).toBe('full');
      expect(reasonCodes(run.data), declaration).toContain('shared_change_declared');
      expect(executedOf(run), declaration).toEqual(ALL_DEFAULT);
      expect(warningCodes(run.data), declaration).not.toContain('layered_declaration_not_expanded');
    }
  });

  it('UT-S13-408: 简易档：共享路径的覆盖声明照常并入，没有覆盖照常警告', () => {
    const run = verify(lv({
      layered: { ...LITE, shared_paths: [{ path: 'infra/**', covered_by: ['S08'] }, '**/package.json'] },
      docs: { 'core-S08-test-cases.md': table(['UT-S08-01', 'UT-S08-02']) },
      changes: { 'infra/router.toml': 'a = 1\n', 'package.json': '{}\n' },
    }));
    expect(run.data.layers.tier).toBe('lite');
    expect(run.data.layers.expansion.level).toBe('none');
    expect(scenariosOf(run.data).S08).toEqual(['shared_path']);
    expect(executedOf(run)).toEqual(expect.arrayContaining(['UT-S08-01', 'UT-S08-02']));
    expect(run.data.layers.total.ids).toEqual([...P_DEFAULT, 'UT-S08-01', 'UT-S08-02'].sort());
    expect(warningOf(run.data, 'layered_shared_change_unverified').files).toEqual(['package.json']);
  });
});

describe('S13 分层验收简易档 — 主链路', () => {
  it('UT-S13-409: 简易档、没有主链路小节：不判 FAIL', () => {
    const run = verify(lv({ layered: LITE, docs: S03_NO_MAIN }));
    expect(run.data.layers.main_path.count).toBe(0);
    expect(run.data.layers.main_path.ids).toEqual([]);
    expect(run.data.layers.total.ids).toEqual(['UT-S01-01', 'UT-S01-02', 'UT-S01-03', 'UT-S01-04', 'UT-S02-01', 'UT-S02-02']);
    expect(run.data.gate).toEqual({ result: 'PASS', reason: null });
  });

  it('UT-S13-410: 简易档、主链路小节写错或超限：执行前判 FAIL', () => {
    const invalid = verify(lv({ layered: LITE, docs: S03_BAD_MAIN }));
    expect(invalid.data.gate).toEqual({ result: 'FAIL', reason: 'main_path_invalid' });
    expect(invalid.calls).toHaveLength(0);
    expect(invalid.data.pre_run.commands).toEqual([]);

    const over = verify(lv({ layered: { ...LITE, main_path_max: 1 }, docs: S03_TWO_MAIN }));
    expect(over.data.gate).toEqual({ result: 'FAIL', reason: 'main_path_over_limit' });
    expect(over.calls).toHaveLength(0);
    expect(over.data.pre_run.commands).toEqual([]);
  });
});

describe('S13 分层验收简易档 — 只跑本提案用例', () => {
  it('UT-S13-411: 只跑本提案用例：集合只含本提案用例', () => {
    // P 之外的 UT-S01-01 与 UT-S03-01 实际会失败：未被执行
    const run = verify(lv({ layered: LITE_PO, script: { cases: { 'UT-S01-01': 'fail', 'UT-S03-01': 'fail' } } }));
    const l = run.data.layers;
    expect(l.tier).toBe('lite');
    expect(l.proposal_only).toBe(true);
    expect(l.expansion.level).toBe('none');
    expect(l.total.ids).toEqual(['UT-S01-04']);
    expect(l.execution.ids).toEqual(['UT-S01-04']);
    expect(run.calls).toHaveLength(1);
    expect(run.calls[0].eligible).toEqual(['UT-S01-04']);
    expect(executedOf(run)).toEqual(['UT-S01-04']);
    const scenarios = scenariosOf(run.data);
    expect(scenarios.S01).toEqual(['delta']);
    expect(scenarios.S02).toEqual(['declared']);
    expect(l.affected.count).toBeGreaterThan(0);
    expect(l.main_path.count).toBeGreaterThan(0);
    expect(run.data.gate).toEqual({ result: 'PASS', reason: null });
    expect(run.status).toBe(0);
  });

  it('UT-S13-412: 只跑本提案用例时不做主链路判定', () => {
    const invalid = verify(lv({ layered: LITE_PO, docs: S03_BAD_MAIN }));
    expect(invalid.data.gate).toEqual({ result: 'PASS', reason: null });
    expect(invalid.data.layers.main_path.problems.map((p: any) => p.code)).toContain('undefined_id');
    expect(executedOf(invalid)).toEqual(['UT-S01-04']);

    const over = verify(lv({ layered: { ...LITE_PO, main_path_max: 1 }, docs: S03_TWO_MAIN }));
    expect(over.data.gate).toEqual({ result: 'PASS', reason: null });
    expect(over.data.layers.main_path).toMatchObject({ limit: 1, count: 2 });
    expect(executedOf(over)).toEqual(['UT-S01-04']);
  });

  it('UT-S13-413: 只跑本提案用例：本提案用例列在主链路小节且偶发时按普通偶发处理', () => {
    const run = verify(lv({
      layered: LITE_PO,
      docs: { 'core-S01-test-cases.md': table(['UT-S01-01', 'UT-S01-02', 'UT-S01-03']) + mainPathSection(['UT-S01-04']) },
      script: { cases: { 'UT-S01-04': ['fail', 'pass'] } },
    }));
    expect(run.calls).toHaveLength(2);
    expect(run.data.layers.main_path.ids).toContain('UT-S01-04');
    expect(run.data.gate).toEqual({ result: 'PASS', reason: null });
    expect(run.data.flaky_cases.map((c: any) => c.id)).toEqual(['UT-S01-04']);
    expect(run.data.layers.main_path.flaky_ids).toEqual([]);
    expect(warningCodes(run.data)).toContain('flaky_cases_present');
  });

  it('UT-S13-414: 只跑本提案用例时扩大到全量：执行全部用例', () => {
    const run = verify(lv({ layered: LITE_PO, declaration: declarationYaml({ shared: 'true' }), docs: S03_BAD_MAIN }));
    expect(run.data.layers.proposal_only).toBe(true);
    expect(run.data.layers.expansion.level).toBe('full');
    expect(executedOf(run)).toEqual(ALL_DEFAULT);
    expect(run.data.gate.reason).not.toBe('main_path_invalid');
    expect(run.data.gate).toEqual({ result: 'PASS', reason: null });
    // 报告按本次实际覆盖范围描述（评审 code-r1 F5）：配置值照实写出，但不再称受影响用例与主链路用例未执行
    expect(run.data.layers.execution.ids).toEqual(ALL_DEFAULT);
    expect(run.report).toContain('只跑本提案用例 / Proposal cases only：是');
    expect(run.report).toContain('本次已扩大到全量，全部用例都已执行');
    expect(run.report).not.toContain('受影响用例与主链路用例未执行');
    // 评审 code-r2 F5：两片、owned 范围的提案，第一片的 checkpoint——提案集合扩大到全量，入口仍只收到当前切片的清单；
    // 报告与入口记录都只把当前切片的用例列入本次执行范围，不称全部用例都已执行
    const cp = verify(ls('owned', { layered: LITE_PO, declaration: declarationYaml({ shared: 'true' }) }));
    expect(cp.data.verify_mode).toBe('slice-checkpoint');
    expect(cp.data.layers.proposal_only).toBe(true);
    expect(cp.data.layers.expansion.level).toBe('full');
    expect(cp.data.pending_test_ids).toEqual(['UT-S01-05']);
    expect(cp.data.layers.execution.ids).toEqual(['UT-S01-04']);
    expect(cp.data.layers.total.count).toBeGreaterThan(1);
    expect(cp.calls[0].eligible).toEqual(['UT-S01-04']);
    expect(executedOf(cp)).toEqual(['UT-S01-04']);
    expect(cp.report).toContain('只跑本提案用例 / Proposal cases only：是');
    expect(cp.report).toContain('提案集合已扩大到全量；本次只执行其中 1 条：UT-S01-04，其余用例本次未执行');
    expect(cp.report).not.toContain('全部用例都已执行');
    expect(cp.report).not.toContain('UT-S01-04、UT-S01-05');
    // 对照：未扩大时报告写明这两层未执行
    const narrowed = verify(lv({ layered: LITE_PO }));
    expect(narrowed.report).toContain('受影响用例与主链路用例未执行');
    expect(narrowed.report).not.toContain('本次已扩大到全量');
  });
});

describe('S13 分层验收简易档 — 切片 checkpoint', () => {
  it('UT-S13-422: 切片 checkpoint 的基线部分按简易档计算', () => {
    const lite = verify(ls('baseline', { layered: LITE, declaration: null }));
    expect(lite.data.verify_mode).toBe('slice-checkpoint');
    expect(lite.data.attempted_slice_id).toBe('slice-a');
    expect(lite.data.layers.expansion.level).toBe('none');
    // 基线部分为 S01 的既有用例与主链路用例，不含 pending 的 UT-S01-05
    expect(lite.data.layers.execution.ids).toEqual(LITE_NO_DECL);
    expect(lite.data.pending_test_ids).toEqual(['UT-S01-05']);
    expect(lite.calls[0].eligible).toEqual(LITE_NO_DECL);
    expect(executedOf(lite)).toEqual(LITE_NO_DECL);
    for (const id of ['UT-S02-01', 'UT-S02-02']) expect(executedOf(lite)).not.toContain(id);
    expect(warningCodes(lite.data)).toContain('layered_declaration_not_expanded');

    // 同一夹具改用完整档：扩大到全量，基线部分为全部非本提案用例
    const full = verify(ls('baseline', { layered: { enabled: true }, declaration: null }));
    expect(full.data.layers.expansion.level).toBe('full');
    expect(full.data.layers.execution.ids).toEqual([...ALL_DEFAULT].sort());
    expect(full.data.pending_test_ids).toEqual(['UT-S01-05']);
  });

  it('UT-S13-423: 切片 checkpoint：只跑本提案用例时基线部分为空；owned 范围不受档位影响', () => {
    // ① baseline 范围 + 只跑本提案用例：基线部分为空
    const po = verify(ls('baseline', { layered: LITE_PO }));
    expect(po.data.verify_mode).toBe('slice-checkpoint');
    expect(po.data.layers.execution.ids).toEqual(['UT-S01-04']);
    expect(po.data.pending_test_ids).toEqual(['UT-S01-05']);
    expect(executedOf(po)).toEqual(['UT-S01-04']);
    // ② owned 范围：简易档与完整档相同
    const lite = verify(ls('owned', { layered: LITE }));
    const full = verify(ls('owned', { layered: { enabled: true } }));
    expect(lite.data.layers.execution.ids).toEqual(['UT-S01-04']);
    expect(lite.data.pending_test_ids).toEqual(['UT-S01-05']);
    expect(lite.data.layers.execution.ids).toEqual(full.data.layers.execution.ids);
    expect(lite.calls[0].eligible).toEqual(full.calls[0].eligible);
  });
});
