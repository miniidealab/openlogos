/**
 * layered-lite-tier 切片 1：简易档的提案级验收集合——档位字段的读取与校验、按档位的扩大规则、
 * 只跑本提案用例、切片 checkpoint baseline 范围的基线部分。
 * 用例 ID 与 logos/resources/test/core-S13-test-cases.md「S13 分层验收简易档测试（layered-lite-tier）」严格对齐：
 * UT-S13-399～405、UT-S13-407～415、UT-S13-422、UT-S13-423。
 * layered-two-tier-scope（§2.121.1、§2.121.2、§2.121.4）：简易档 P = C ∪ MP，不读声明与提案起点、不评估受影响场景；
 * 残留的 proposal_only 不生效（切片 1、3 修改上列多条）。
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
/** 完整档在声明 `scenarios: []` 时的集合：本提案用例 ∪ delta 触及的 S01 ∪ 主链路。 */
const FULL_NO_DECL = ['UT-S01-01', 'UT-S01-02', 'UT-S01-03', 'UT-S01-04', 'UT-S03-01'];
/** 简易档的提案集合（layered-two-tier-scope，§2.121.2）：P = C ∪ MP。 */
const LT_SET = ['UT-S01-04', 'UT-S03-01'];
const NOT_EVALUATED = { status: 'not_evaluated', detail: null };
const EMPTY_AFFECTED = { count: 0, ids: [], scenarios: [] };
const S03_BAD_MAIN = { 'core-S03-test-cases.md': table(['UT-S03-01', 'UT-S03-02']) + mainPathSection(['UT-S03-01', 'UT-S03-99']) };
const S03_TWO_MAIN = { 'core-S03-test-cases.md': table(['UT-S03-01', 'UT-S03-02']) + mainPathSection(['UT-S03-01', 'UT-S03-02']) };
const S03_NO_MAIN = { 'core-S03-test-cases.md': table(['UT-S03-01', 'UT-S03-02']) };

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
  it('UT-S13-399: 档位字段的读取与生效值（layered-two-tier-scope 修改：proposal_only 不再生效）', () => {
    const arms: Array<[Record<string, unknown>, 'full' | 'lite', boolean]> = [
      [{}, 'full', false],
      [{ enabled: true }, 'full', false],
      [{ enabled: true, tier: 'lite' }, 'lite', false],
      [{ enabled: true, tier: 'lite', proposal_only: true }, 'lite', true],
      [{ enabled: true, tier: 'full', proposal_only: true }, 'full', true],
    ];
    for (const [raw, tier, ignored] of arms) {
      const cfg = normalizeLayeredConfig(raw);
      expect(cfg.tier, JSON.stringify(raw)).toBe(tier);
      // 只跑本提案用例的生效值五臂都为 false；④⑤ 带「旧字段已忽略」标记（由 verify 与 layered status 给出警告）
      expect(cfg.proposalOnly, JSON.stringify(raw)).toBe(false);
      expect(cfg.proposalOnlyIgnored, JSON.stringify(raw)).toBe(ignored);
      expect(cfg.invalid, JSON.stringify(raw)).toEqual([]);
    }
    // 整个对象省略时同样是缺省值
    expect(normalizeLayeredConfig(undefined)).toMatchObject({ tier: 'full', proposalOnly: false, proposalOnlyIgnored: false, invalid: [] });
  });

  it('UT-S13-400: 档位字段取值非法按缺省处理并告警（layered-two-tier-scope 修改）', () => {
    const a = verify(lv({ layered: { enabled: true, tier: 'simple' } }));
    expect(a.data.layers.tier).toBe('full');
    expect(warningOf(a.data, 'layered_config_invalid').fields).toEqual(['verify.layered.tier']);
    expect(a.data.gate).toEqual({ result: 'PASS', reason: null });
    expect(a.status).toBe(0);

    // ② 非法的 proposal_only：layered-two-tier-scope 起只给「旧字段已忽略」，不再给 layered_config_invalid
    const b = verify(lv({ layered: { enabled: true, tier: 'lite', proposal_only: 'yes' } }));
    expect(b.data.layers.tier).toBe('lite');
    expect(b.data.layers.proposal_only).toBe(false);
    expect(warningOf(b.data, 'layered_proposal_only_ignored')).toEqual({ code: 'layered_proposal_only_ignored', ids: [], tier: 'lite' });
    expect(warningCodes(b.data)).not.toContain('layered_config_invalid');
    expect(b.data.gate).toEqual({ result: 'PASS', reason: null });
    expect(b.status).toBe(0);
  });

  it('UT-S13-415: proposal_only 在完整档下不生效并给出警告（layered-two-tier-scope 修改）', () => {
    const run = verify(lv({ layered: { enabled: true, tier: 'full', proposal_only: true } }));
    expect(run.data.layers.tier).toBe('full');
    expect(run.data.layers.proposal_only).toBe(false);
    expect(run.data.layers.total.ids).toEqual(P_DEFAULT);
    expect(executedOf(run)).toEqual(P_DEFAULT);
    expect(warningCodes(run.data)).not.toContain('layered_config_invalid');
    expect(run.data.warnings).toContainEqual({ code: 'layered_proposal_only_ignored', ids: [], tier: 'full' });
  });
});

describe('S13 分层验收简易档 — 扩大规则', () => {
  it('UT-S13-401: 完整档对声明不可用判失败，简易档不判（layered-two-tier-scope 修改）', () => {
    const arms: Array<[Record<string, unknown>, 'full' | 'lite']> = [[{ enabled: true }, 'full'], [{ enabled: true, tier: 'full' }, 'full'], [LITE, 'lite']];
    for (const [layered, tier] of arms) {
      const run = verify(lv({ layered, declaration: null }));
      const name = JSON.stringify(layered);
      expect(run.data.layers.tier, name).toBe(tier);
      expect(run.data.layers.proposal_only, name).toBe(false);
      expect(run.data.layers.expansion.reasons, name).toEqual([]);
      expect(warningCodes(run.data), name).not.toContain('layered_declaration_not_expanded');
      if (tier === 'full') {
        expect(run.data.gate.reason, name).toBe('layered_declaration_unusable');
        expect(run.calls, name).toHaveLength(0);
      } else {
        expect(run.data.gate.result, name).toBe('PASS');
        expect(run.data.layers.declaration, name).toEqual(NOT_EVALUATED);
        expect(executedOf(run), name).toEqual(LT_SET);
      }
    }
  });

  it('UT-S13-402: 简易档、声明可用：只执行本提案用例与主链路用例（layered-two-tier-scope 修改）', () => {
    const run = verify(lv({ layered: LITE }));
    const l = run.data.layers;
    expect(l.tier).toBe('lite');
    expect(l.proposal_only).toBe(false);
    expect(l.expansion).toEqual({ level: 'none', reasons: [] });
    expect(l.total.ids).toEqual(LT_SET);
    expect(run.calls).toHaveLength(1);
    expect(run.calls[0].eligible).toEqual(LT_SET);
    expect(executedOf(run)).toEqual(LT_SET);
    // S01 的既有用例与 S02 的用例都不执行
    for (const id of ['UT-S01-01', 'UT-S01-02', 'UT-S01-03', 'UT-S02-01', 'UT-S02-02']) expect(executedOf(run), id).not.toContain(id);
    expect(l.affected).toEqual(EMPTY_AFFECTED);
    expect(l.declaration).toEqual(NOT_EVALUATED);
  });

  it('UT-S13-403: 简易档、声明缺失：不判失败（layered-two-tier-scope 修改）', () => {
    // P 之外的 UT-S02-01 实际会失败：未被执行
    const run = verify(lv({ layered: LITE, declaration: null, script: { cases: { 'UT-S02-01': 'fail' } } }));
    const l = run.data.layers;
    expect(l.declaration.status).toBe('not_evaluated');
    expect(run.data.gate).toEqual({ result: 'PASS', reason: null });
    expect(l.expansion).toEqual({ level: 'none', reasons: [] });
    expect(l.total.ids).toEqual(LT_SET);
    expect(executedOf(run)).toEqual(LT_SET);
    expect(executedOf(run)).not.toContain('UT-S02-01');
    expect(warningCodes(run.data)).not.toContain('layered_declaration_not_expanded');
    expect(run.status).toBe(0);
  });

  it('UT-S13-404: 简易档、声明未填写、无法评估、引用不存在的场景：都不判失败（layered-two-tier-scope 修改）', () => {
    const arms: Array<[string, string]> = [
      ['未填写', declarationYaml({ assessment: 'pending', scenarios: [] })],
      ['无法评估', declarationYaml({ assessment: 'unknown', scenarios: ['S02'] })],
      ['不存在的场景', declarationYaml({ scenarios: ['S02', 'S99'] })],
    ];
    for (const [name, declaration] of arms) {
      const run = verify(lv({ layered: LITE, declaration }));
      const l = run.data.layers;
      expect(run.data.gate.result, name).toBe('PASS');
      expect(run.data.gate.reason, name).not.toBe('layered_declaration_unusable');
      expect(l.expansion, name).toEqual({ level: 'none', reasons: [] });
      expect(l.declaration.status, name).toBe('not_evaluated');
      expect(executedOf(run), name).toEqual(LT_SET);
      expect(l.affected.scenarios, name).toEqual([]);
    }
  });

  it('UT-S13-405: 简易档、提案起点不可用：不判失败（layered-two-tier-scope 修改）', () => {
    const usable = declarationYaml({ scenarios: [] });
    for (const guard of ['ok', 'no-base', 'bad-base']) {
      const run = verify(lv({ layered: LITE, declaration: usable, guard }));
      expect(run.data.layers.tier, guard).toBe('lite');
      expect(executedOf(run), guard).toEqual(LT_SET);
      expect(run.data.gate, guard).toEqual({ result: 'PASS', reason: null });
      expect(run.data.gate.reason, guard).not.toBe('layered_base_ref_unavailable');
      expect(run.data.layers, guard).not.toHaveProperty('base_ref');
    }
  });

  it('UT-S13-407: 简易档、没有活跃提案时全量；声明要求全量不改变简易档的集合（layered-two-tier-scope 修改）', () => {
    // ① 没有活跃提案
    const none = lv({ layered: LITE });
    rmSync(join(none.root, 'logos/.openlogos-guard'));
    const a = verify(none);
    expect(a.data.layers.expansion.level).toBe('full');
    expect(reasonCodes(a.data)).toContain('no_active_change');
    expect(a.data.layers.declaration.status).toBe('none');
    expect(executedOf(a)).toEqual(ALL_DEFAULT);
    // ② 声明 shared_change: true；③ 未填写但 shared_change: true：都不改变简易档的集合
    for (const declaration of [declarationYaml({ shared: 'true' }), declarationYaml({ assessment: 'pending', shared: 'true' })]) {
      const run = verify(lv({ layered: LITE, declaration }));
      expect(run.data.layers.expansion, declaration).toEqual({ level: 'none', reasons: [] });
      expect(run.data.layers.declaration.status, declaration).toBe('not_evaluated');
      expect(executedOf(run), declaration).toEqual(LT_SET);
    }
  });

  it('UT-S13-408: 简易档不读改动文件：共享路径覆盖声明不并入，不给出共享路径明细与警告（layered-two-tier-scope 修改）', () => {
    const run = verify(lv({
      layered: { ...LITE, shared_paths: [{ path: 'infra/**', covered_by: ['S08'] }, '**/package.json'] },
      docs: { 'core-S08-test-cases.md': table(['UT-S08-01', 'UT-S08-02']) },
      changes: { 'infra/router.toml': 'a = 1\n', 'package.json': '{}\n' },
    }));
    expect(run.data.layers.tier).toBe('lite');
    expect(run.data.layers.expansion.level).toBe('none');
    expect(run.data.layers.affected.scenarios).toEqual([]);
    for (const id of ['UT-S08-01', 'UT-S08-02']) expect(executedOf(run), id).not.toContain(id);
    expect(executedOf(run)).toEqual(LT_SET);
    expect(run.data.layers).not.toHaveProperty('shared_paths');
    expect(warningCodes(run.data)).not.toContain('layered_shared_change_unverified');
    expect(warningCodes(run.data)).not.toContain('layered_coverage_declaration_unusable');
  });
});

describe('S13 分层验收简易档 — 主链路', () => {
  it('UT-S13-409: 简易档、没有主链路小节：不判 FAIL（layered-two-tier-scope 修改）', () => {
    const run = verify(lv({ layered: LITE, docs: S03_NO_MAIN }));
    expect(run.data.layers.main_path.count).toBe(0);
    expect(run.data.layers.main_path.ids).toEqual([]);
    expect(run.data.layers.total.ids).toEqual(['UT-S01-04']);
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

describe('S13 分层验收简易档 — 配置残留 proposal_only', () => {
  it('UT-S13-411: 配置残留 proposal_only: true 的简易档：集合仍为本提案用例与主链路用例（layered-two-tier-scope 修改）', () => {
    // P 之外的 UT-S01-01 不执行；主链路的 UT-S03-01 照常执行并失败
    const run = verify(lv({ layered: LITE_PO, script: { cases: { 'UT-S01-01': 'fail', 'UT-S03-01': 'fail' } } }));
    const l = run.data.layers;
    expect(l.proposal_only).toBe(false);
    expect(l.expansion.level).toBe('none');
    expect(l.total.ids).toEqual(LT_SET);
    expect(run.calls[0].eligible).toEqual(LT_SET);
    expect(executedOf(run)).toEqual(LT_SET);
    expect(run.data.failed_cases.map((c: any) => c.id)).toEqual(['UT-S03-01']);
    expect(run.data.gate).toEqual({ result: 'FAIL', reason: 'failed_cases' });
    expect(run.data.warnings).toContainEqual({ code: 'layered_proposal_only_ignored', ids: [], tier: 'lite' });
  });

  it('UT-S13-412: 配置残留 proposal_only: true 时照常做主链路判定（layered-two-tier-scope 修改）', () => {
    const invalid = verify(lv({ layered: LITE_PO, docs: S03_BAD_MAIN }));
    expect(invalid.data.gate).toEqual({ result: 'FAIL', reason: 'main_path_invalid' });
    expect(invalid.calls).toHaveLength(0);
    expect(warningCodes(invalid.data)).toContain('layered_proposal_only_ignored');

    const over = verify(lv({ layered: { ...LITE_PO, main_path_max: 1 }, docs: S03_TWO_MAIN }));
    expect(over.data.gate).toEqual({ result: 'FAIL', reason: 'main_path_over_limit' });
    expect(over.calls).toHaveLength(0);
    expect(warningCodes(over.data)).toContain('layered_proposal_only_ignored');
  });

  it('UT-S13-413: 配置残留 proposal_only: true：主链路用例偶发按主链路判定（layered-two-tier-scope 修改）', () => {
    const run = verify(lv({
      layered: LITE_PO,
      docs: { 'core-S01-test-cases.md': table(['UT-S01-01', 'UT-S01-02', 'UT-S01-03']) + mainPathSection(['UT-S01-04']) },
      script: { cases: { 'UT-S01-04': ['fail', 'pass'] } },
    }));
    expect(run.data.layers.main_path.ids).toContain('UT-S01-04');
    expect(run.data.gate).toEqual({ result: 'FAIL', reason: 'main_path_flaky' });
    expect(run.data.layers.main_path.flaky_ids).toEqual(['UT-S01-04']);
  });

  it('UT-S13-414: 简易档、声明要求全量且主链路写错：不全量，照常判主链路（layered-two-tier-scope 修改）', () => {
    const run = verify(lv({ layered: LITE_PO, declaration: declarationYaml({ shared: 'true' }), docs: S03_BAD_MAIN }));
    expect(run.data.layers.expansion.level).toBe('none');
    expect(run.calls).toHaveLength(0);
    expect(run.data.gate.reason).toBe('main_path_invalid');
    expect(warningCodes(run.data)).toContain('layered_proposal_only_ignored');
    // 报告不再有「只跑本提案用例」一行（§2.121.8）
    expect(run.report).not.toContain('只跑本提案用例');
  });
});

describe('S13 分层验收简易档 — 切片 checkpoint', () => {
  it('UT-S13-422: 切片 checkpoint 的基线部分按简易档计算（layered-two-tier-scope 修改）', () => {
    const usable = declarationYaml({ scenarios: [] });
    const lite = verify(ls('baseline', { layered: LITE, declaration: usable }));
    expect(lite.data.verify_mode).toBe('slice-checkpoint');
    expect(lite.data.attempted_slice_id).toBe('slice-a');
    expect(lite.data.layers.expansion.level).toBe('none');
    // 基线部分只有主链路用例：不含 pending 的 UT-S01-05 与 S01 的既有用例
    expect(lite.data.layers.execution.ids).toEqual(LT_SET);
    expect(lite.data.pending_test_ids).toEqual(['UT-S01-05']);
    expect(lite.calls[0].eligible).toEqual(LT_SET);
    expect(executedOf(lite)).toEqual(LT_SET);
    for (const id of ['UT-S01-01', 'UT-S01-02', 'UT-S01-03', 'UT-S02-01', 'UT-S02-02']) expect(executedOf(lite), id).not.toContain(id);

    // 同一夹具改用完整档：基线部分为 delta 触及的 S01 的既有用例与主链路用例
    const full = verify(ls('baseline', { layered: { enabled: true }, declaration: usable }));
    expect(full.data.layers.expansion.level).toBe('none');
    expect(full.data.layers.execution.ids).toEqual(FULL_NO_DECL);
    expect(full.data.pending_test_ids).toEqual(['UT-S01-05']);
  });

  it('UT-S13-423: 切片 checkpoint：配置残留 proposal_only 不改变基线部分；owned 范围不受档位影响（layered-two-tier-scope 修改）', () => {
    // ① baseline 范围 + 残留 proposal_only：与简易档相同，基线部分为主链路用例
    const po = verify(ls('baseline', { layered: LITE_PO }));
    expect(po.data.verify_mode).toBe('slice-checkpoint');
    expect(po.data.layers.execution.ids).toEqual(LT_SET);
    expect(po.data.pending_test_ids).toEqual(['UT-S01-05']);
    expect(executedOf(po)).toEqual(LT_SET);
    // ② owned 范围：简易档与完整档相同
    const lite = verify(ls('owned', { layered: LITE }));
    const full = verify(ls('owned', { layered: { enabled: true } }));
    expect(lite.data.layers.execution.ids).toEqual(['UT-S01-04']);
    expect(lite.data.pending_test_ids).toEqual(['UT-S01-05']);
    expect(full.data.pending_test_ids).toEqual(['UT-S01-05']);
    expect(lite.data.layers.execution.ids).toEqual(full.data.layers.execution.ids);
    expect(lite.calls[0].eligible).toEqual(full.calls[0].eligible);
  });
});
