/**
 * layered-lite-tier 切片 3：集合为空不放行（`layered_set_empty`）。
 * 用例 ID 与 logos/resources/test/core-S13-test-cases.md「S13 分层验收简易档测试（layered-lite-tier）」严格对齐：
 * UT-S13-416～UT-S13-421、ST-S13-84（场景 Step 12、EX-13.153～EX-13.155；功能规格 §2.109.10、§2.118.4）。
 * layered-two-tier-scope（§2.121.2）：简易档 P = C ∪ MP，UT-S13-418、419 与 ST-S13-84 随之修改。
 *
 * 夹具 LE：S13 夹具 LV 去掉主链路小节；活跃提案只有一份非测试文档的 delta，SPEC_MERGED 的测试变更集为空（C 为空），
 * 声明为 assessed、scenarios: []。断言「入口没有被启动」读项目外的调用记录。
 * ST-S13-84 执行真实的 change / merge / merge --amend / verify。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S13）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildTestChangeSet } from '../src/lib/test-change-set.js';
import {
  RESULTS, SLUG,
  commitAll, createLv, declarationYaml, destroyLv, lvEnv, mainPathSection, put, runVerify, table,
} from './golden/s13-layered-fixture.mjs';
import { CLI, HISTORY_DIR } from './layered-switch-fixture.js';

vi.setConfig({ testTimeout: 300_000 });

const LITE = { enabled: true, tier: 'lite' };
const LITE_PO = { enabled: true, tier: 'lite', proposal_only: true };
const S01_BASE = table(['UT-S01-01', 'UT-S01-02', 'UT-S01-03']);
const S03_NO_MAIN = { 'core-S03-test-cases.md': table(['UT-S03-01', 'UT-S03-02']) };
/** 夹具 LE 的全部自动化用例（本提案没有新增用例）。 */
const ALL_LE = ['UT-S01-01', 'UT-S01-02', 'UT-S01-03', 'UT-S02-01', 'UT-S02-02', 'UT-S03-01', 'UT-S03-02', 'UT-S04-02'];
const STALE_LINE = `${JSON.stringify({ id: 'UT-S01-01', status: 'pass', timestamp: '2026-01-01T00:00:00.000Z' })}\n`;

type Lv = ReturnType<typeof createLv>;
const made: Lv[] = [];
afterEach(() => { while (made.length) destroyLv(made.pop()!); });

/**
 * 夹具 LE：提案只有一份非测试文档的 delta，测试变更集为空。`keepMainPath` 为 true 时保留 S03 的主链路小节。
 */
function le(layered: unknown, opts: Record<string, unknown> & { keepMainPath?: boolean } = {}): Lv {
  const { keepMainPath, ...rest } = opts;
  const f = createLv({
    buildTestChangeSet, layered,
    declaration: declarationYaml({ scenarios: [] }),
    ...rest,
    docs: { ...(keepMainPath ? {} : S03_NO_MAIN), ...((rest.docs as object) ?? {}) },
  });
  made.push(f);
  rmSync(join(f.proposalDir!, 'deltas/test'), { recursive: true, force: true });
  put(f.root, `logos/changes/${SLUG}/deltas/prd/1-product-requirements/core-01-requirements.md`, '## ADDED — 夹具说明\n\n只改文档，没有新增用例。\n');
  // 已合并规格回到提案起点的内容：本提案没有改动任何测试用例文档
  put(f.root, 'logos/resources/test/core-S01-test-cases.md', S01_BASE);
  put(f.root, `logos/changes/${SLUG}/SPEC_MERGED`, `${JSON.stringify({
    type: 'baseline_closure_spec_complete',
    test_change_set: buildTestChangeSet({ change: SLUG, module: 'core', targets: [] }),
  }, null, 2)}\n`);
  return f;
}
const verify = (f: Lv, env: Record<string, string | undefined> = {}) => runVerify(CLI, f, { env });
const executedOf = (run: { calls: any[] }): string[] => Array.from(new Set(run.calls.flatMap(c => c.executed as string[]))).sort();
const reasonCodes = (data: any): string[] => data.layers.expansion.reasons.map((r: any) => r.code);
const indexRecord = (f: Lv, runId: string): Record<string, any> => JSON.parse(readFileSync(join(f.root, HISTORY_DIR, `${runId}.json`), 'utf8'));
const resultsPath = (f: Lv) => join(f.root, RESULTS);

/** 集合为空判 FAIL 的共同断言：完整的门禁响应、入口没有被启动、不写 VERIFY_PASS、历史来源为 none。 */
function expectSetEmpty(f: Lv, run: ReturnType<typeof verify>, label: string): void {
  expect(run.data, `${label}\n${run.stderr}`).not.toBeNull();
  expect(run.envelope.error, label).toBeUndefined();
  expect(run.status, label).toBe(1);
  expect(run.data.gate, label).toEqual({ result: 'FAIL', reason: 'layered_set_empty' });
  expect(run.data.layers.total.count, label).toBe(0);
  expect(run.data.layers.execution.count, label).toBe(0);
  expect(run.calls, label).toHaveLength(0);
  expect(run.data.pre_run.commands, label).toEqual([]);
  for (const key of ['defined_count', 'executed_count', 'passed_count', 'failed_count', 'skipped_count', 'uncovered_count']) {
    expect(run.data.summary[key], `${label} summary.${key}`).toBe(0);
  }
  expect(existsSync(join(f.proposalDir!, 'VERIFY_PASS')), label).toBe(false);
  const rec = indexRecord(f, run.data.history.run_id);
  expect(rec, label).toMatchObject({ outcome: 'completed', result_source: 'none', gate: { result: 'FAIL', reason: 'layered_set_empty' } });
}

describe('S13 分层验收简易档 — 集合为空', () => {
  it('UT-S13-416: 集合为空判 FAIL：简易档；结果文件存在与否结论相同', () => {
    // ① 项目从未生成过结果文件
    const a = le(LITE);
    rmSync(resultsPath(a), { force: true });
    expect(existsSync(resultsPath(a))).toBe(false);
    const ra = verify(a);
    expectSetEmpty(a, ra, '① 结果文件不存在');
    expect(existsSync(resultsPath(a)), '① 结果文件仍不存在').toBe(false);

    // ② 结果文件中有一行上一轮留下的记录
    const b = le(LITE);
    put(b.root, RESULTS, STALE_LINE);
    const rb = verify(b);
    expectSetEmpty(b, rb, '② 已有旧结果');
    expect(readFileSync(resultsPath(b), 'utf8'), '② 结果文件字节不变').toBe(STALE_LINE);

    // 两臂的门禁结论、复跑跳过原因与层信息相同
    expect(ra.status).toBe(rb.status);
    expect(ra.data.gate).toEqual(rb.data.gate);
    expect(ra.data.rerun.skipped_reason).toBe(rb.data.rerun.skipped_reason);
    // 没有执行任何命令：复跑跳过原因按 spec/cli-json-output.md 的约定为 precheck_failed（评审 code-r1 F3），两臂分别断言
    expect(ra.data.rerun.skipped_reason).toBe('precheck_failed');
    expect(rb.data.rerun.skipped_reason).toBe('precheck_failed');
    expect(ra.data.rerun.requested_ids ?? []).toEqual([]);
    expect(rb.data.rerun.requested_ids ?? []).toEqual([]);
    expect(ra.data.layers.total).toEqual(rb.data.layers.total);
    expect(ra.data.layers.tier).toBe('lite');

    // 报告写明原因与两处补救提示
    for (const run of [ra, rb]) {
      expect(run.report).toContain('layered_set_empty');
      expect(run.report).toContain('补充或修改测试用例');
      expect(run.report).toContain('受影响场景');
      // 评审 code-r1 F3：简易档不读声明——不给「在声明中补场景」的办法；要全量须改用完整档再声明共享变更，或发布级验收
      expect(run.report).toContain('主链路用例');
      expect(run.report).not.toContain('声明受波及的场景');
      expect(run.report).toContain('改用完整档');
      expect(run.report).toContain('openlogos verify --release');
    }
  });

  it('UT-S13-417: 集合为空判 FAIL：完整档', () => {
    const f = le({ enabled: true });
    const run = verify(f);
    expect(run.data.layers.tier).toBe('full');
    expectSetEmpty(f, run, '完整档');
    // 评审 code-r1 F3：完整档只纳入有 delta 的场景——不给「只在声明中补场景编号」的办法；全量的办法为声明 shared_change: true
    expect(run.report).toContain('补充或修改测试用例');
    expect(run.report).toContain('主链路用例');
    expect(run.report).not.toContain('声明受波及的场景');
    expect(run.report).not.toContain('改用完整档');
    expect(run.report).toContain('`shared_change: true`');
  });

  it('UT-S13-418: 简易档、本提案没有用例而有主链路用例：不判集合为空（layered-two-tier-scope 修改）', () => {
    // 配置残留 proposal_only（已不生效）；保留 S03 的主链路小节，声明受影响场景 S02（简易档不读声明）
    const f = le(LITE_PO, { keepMainPath: true, declaration: declarationYaml({ scenarios: ['S02'] }) });
    const run = verify(f);
    expect(run.data.layers.affected.count).toBe(0);
    expect(run.data.layers.main_path.count).toBe(1);
    expect(run.data.layers.total.ids).toEqual(['UT-S03-01']);
    expect(run.data.gate.reason).not.toBe('layered_set_empty');
    expect(executedOf(run)).toEqual(['UT-S03-01']);
  });

  it('UT-S13-419: 集合为空的判定不适用于全量与未开启（layered-two-tier-scope 修改）', () => {
    // ① 完整档、声明 shared_change: true（简易档不读声明，全量只在完整档下发生）
    const shared = verify(le({ enabled: true, tier: 'full' }, { declaration: declarationYaml({ shared: 'true', scenarios: [] }) }));
    expect(shared.data.gate.reason).not.toBe('layered_set_empty');
    expect(shared.data.layers.expansion.level).toBe('full');
    expect(reasonCodes(shared.data)).toContain('shared_change_declared');
    expect(executedOf(shared)).toEqual(ALL_LE);
    // ② 分层未开启
    const off = verify(le({ enabled: false }));
    expect(off.data.gate.reason).not.toBe('layered_set_empty');
    expect(off.data.layers).toBeUndefined();
    expect(executedOf(off)).toEqual(ALL_LE);
    // ③ 简易档、没有活跃提案
    const none = le(LITE);
    rmSync(join(none.root, 'logos/.openlogos-guard'));
    const noProposal = verify(none);
    expect(noProposal.data.gate.reason).not.toBe('layered_set_empty');
    expect(noProposal.data.layers.expansion.level).toBe('full');
    expect(reasonCodes(noProposal.data)).toContain('no_active_change');
    expect(executedOf(noProposal)).toEqual(ALL_LE);
  });

  it('UT-S13-420: 集合为空与其他执行前原因的优先级', () => {
    const FULL = { enabled: true, tier: 'full' };
    // ① 另声明一个未就绪的验收环境要求：环境预检类原因在前
    const env = verify(le(FULL, { verify: { requirements: { env: ['OPENLOGOS_LE_MISSING_ENV'] } } }), { OPENLOGOS_LE_MISSING_ENV: undefined });
    expect(env.data.gate).toEqual({ result: 'FAIL', reason: 'verify_env_not_ready' });
    expect(env.calls).toHaveLength(0);
    // ② 测试变更集无效
    const broken = le(FULL);
    const markerPath = join(broken.proposalDir!, 'SPEC_MERGED');
    const marker = JSON.parse(readFileSync(markerPath, 'utf8'));
    marker.test_change_set.sha256 = '0'.repeat(64);
    writeFileSync(markerPath, JSON.stringify(marker, null, 2));
    const invalidSet = verify(broken);
    expect(invalidSet.data.gate).toEqual({ result: 'FAIL', reason: 'test_change_set_invalid' });
    expect(invalidSet.calls).toHaveLength(0);
    // ③ 主链路小节列出未定义的编号（主链路集合仍为空）：main_path_invalid 在前
    const mainPath = verify(le(FULL, { docs: { 'core-S03-test-cases.md': table(['UT-S03-01', 'UT-S03-02']) + mainPathSection(['UT-S03-99']) } }));
    expect(mainPath.data.gate).toEqual({ result: 'FAIL', reason: 'main_path_invalid' });
    expect(mainPath.data.layers.main_path.count).toBe(0);
    expect(mainPath.calls).toHaveLength(0);
  });

  it('UT-S13-421: 集合为空照常计入修复迭代', () => {
    const f = le(LITE);
    const ledger = join(f.proposalDir!, 'LOOP_ITERS');
    expect(existsSync(ledger)).toBe(false);
    const run = verify(f);
    expect(run.data.gate).toEqual({ result: 'FAIL', reason: 'layered_set_empty' });
    expect(existsSync(ledger)).toBe(true);
    const rows = readFileSync(ledger, 'utf8').split('\n').filter(Boolean);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain('fail');
  });
});

// ───────────────────────────── 场景测试：真实 change / merge ─────────────────────────────

const E2E_SLUG = 'empty-demo';
function run(f: Lv, args: string[]) {
  // 测试进程带有「历史 MERGE_PROMPT 回归模式」的环境变量；这里要的是真实的直接合并
  const r = spawnSync(process.execPath, [CLI, ...args], {
    cwd: f.root, encoding: 'utf8', timeout: 120_000, env: lvEnv(f, { OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY: undefined }),
  });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

/** 把 `openlogos change` 的脚手架填成可通过 change-lint 的提案；声明为 assessed、scenarios: []。 */
function fillProposal(dir: string): void {
  const path = join(dir, 'proposal.md');
  let p = readFileSync(path, 'utf8');
  const sub = (a: string | RegExp, b: string) => {
    const next = p.replace(a, b);
    if (next === p) throw new Error(`夹具：提案脚手架中找不到 ${String(a)}`);
    p = next;
  };
  sub('[为什么要做这个变更？来源于哪个需求/反馈/Bug？]', '夹具：只改一份需求文档。');
  sub('[查了哪些既有能力/判据/通道？逐项写明为什么不够用，或如何复用]', '无。');
  sub('[能不能只做其中一半？能不能不新建机制？逐条说明为何不行]', '已是最小。');
  sub('[列出考虑过但决定不做的设计，各附一句理由]', '无。');
  sub('[需求级 / 设计级 / 接口级 / 代码级]', '需求级');
  sub(/- 影响的需求文档：\[列表\][\s\S]*?- 影响的编排测试：\[列表\]/,
    '- 影响的需求文档：`core-01-requirements.md`\n- 影响的功能规格：无\n- 影响的业务场景：无\n- 影响的 API：无\n- 影响的 DB 表：无\n- 影响的编排测试：无');
  sub(/- 是否需要部署：是 \/ 否[\s\S]*?- 是否需要 smoke：是 \/ 否/,
    '- 是否需要部署：否\n- 部署原因：夹具，不部署\n- 影响环境：无\n- 是否涉及数据迁移：否\n- 是否需要回滚预案：否\n- 是否需要 smoke：否');
  sub('status: pending', 'status: complete');
  sub(/待 change-writer 按仓库事实确认本次无[^\n]*/g, '夹具，无此类影响');
  sub(/- 自动验收环境要求：[^\n]*/, '- 自动验收环境要求：无');
  sub(/- 平台限定用例：[^\n]*/, '- 平台限定用例：无');
  sub(/- 需要人参与的验收：[^\n]*/, '- 需要人参与的验收：无');
  sub('[用 1-3 段话概述具体改什么]', '在需求文档中新增一段说明。');
  sub(/assessment: pending[^\n]*/, 'assessment: assessed');
  writeFileSync(path, p);
}

describe('S13 分层验收简易档 — 场景测试', () => {
  it('ST-S13-84: 端到端：没有用例的提案不放行，补上用例后通过（layered-two-tier-scope 修改）', () => {
    const REQ = 'logos/resources/prd/1-product-requirements/core-01-requirements.md';
    // 去掉主链路小节；简易档在建立提案之前提交
    const f = createLv({
      buildTestChangeSet, guard: 'none', layered: LITE, docs: S03_NO_MAIN, config: { aiTool: 'claude-code' },
      beforeInit: (root: string) => put(root, REQ, '# 需求\n\n## 既有需求\n\n内容。\n'),
    });
    made.push(f);
    const sync = run(f, ['sync']);
    expect(sync.status, `${sync.stdout}\n${sync.stderr}`).toBe(0);
    commitAll(f, 'synced');

    const change = run(f, ['change', E2E_SLUG]);
    expect(change.status, `${change.stdout}\n${change.stderr}`).toBe(0);
    const dir = join(f.root, 'logos/changes', E2E_SLUG);
    fillProposal(dir);
    // 纯规格提案（没有 [code] 段）：需要代码而没有任何测试 ID 的提案会被 merge 的准入检查拒绝，到不了 verify
    writeFileSync(join(dir, 'tasks.md'), '# 实现任务\n\n## [delta] 规格变更\n- [x] 产出 `deltas/prd/1-product-requirements/core-01-requirements.md` — 新增一段说明\n');
    put(f.root, `logos/changes/${E2E_SLUG}/deltas/prd/1-product-requirements/core-01-requirements.md`, '## ADDED — 新增说明（empty-demo）\n\n只改文档，没有新增用例。\n');
    const merge = run(f, ['merge', E2E_SLUG]);
    expect(merge.status, `merge 须成功\n${merge.stdout}\n${merge.stderr}`).toBe(0);
    expect(existsSync(join(dir, 'SPEC_MERGED')), `merge 须生成 SPEC_MERGED\n${merge.stdout}\n${merge.stderr}`).toBe(true);
    f.proposalDir = dir;

    // ① 没有任何用例：执行前判 FAIL，入口没有被启动
    const empty = verify(f);
    expect(empty.status).not.toBe(0);
    expect(empty.data.gate, empty.stderr).toEqual({ result: 'FAIL', reason: 'layered_set_empty' });
    expect(empty.data.layers.tier).toBe('lite');
    expect(empty.calls).toHaveLength(0);
    expect(existsSync(join(dir, 'VERIFY_PASS'))).toBe(false);

    // ② 在提案中新增一份测试用例 delta，经 merge --amend 合并
    writeFileSync(join(dir, 'tasks.md'), '# 实现任务\n\n## [delta] 规格变更\n- [x] 产出 `deltas/prd/1-product-requirements/core-01-requirements.md` — 新增一段说明\n- [x] 产出 `deltas/test/core-S01-test-cases.md` — 新增 UT-S01-04\n\n## [code] 代码实现\n');
    put(f.root, `logos/changes/${E2E_SLUG}/deltas/test/core-S01-test-cases.md`, `## ADDED — 新增用例（${E2E_SLUG}）\n\n${table(['UT-S01-04'])}`);
    const amend = run(f, ['merge', E2E_SLUG, '--amend']);
    expect(amend.status, `merge --amend 须成功\n${amend.stdout}\n${amend.stderr}`).toBe(0);
    expect(readFileSync(join(f.root, 'logos/resources/test/core-S01-test-cases.md'), 'utf8')).toContain('UT-S01-04');

    // ③ 补上用例后通过：简易档只执行新增的那条用例（项目没有主链路小节；S01 的既有用例不执行）
    const ok = verify(f);
    expect(ok.data.gate, ok.stderr).toEqual({ result: 'PASS', reason: null });
    expect(ok.data.layers.changed.ids).toEqual(['UT-S01-04']);
    expect(executedOf(ok)).toEqual(['UT-S01-04']);
    expect(existsSync(join(dir, 'VERIFY_PASS'))).toBe(true);
  });
});
