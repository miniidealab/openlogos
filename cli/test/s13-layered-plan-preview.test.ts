/**
 * layered-lite-tier 切片 4：只读的集合预览（`openlogos layered status` 的 `plan`）与交付前自测口径。
 * 用例 ID 与 logos/resources/test/core-S13-test-cases.md「S13 分层验收简易档测试（layered-lite-tier）」严格对齐：
 * UT-S13-424～UT-S13-429、ST-S13-85、ST-S13-86（场景 Step 1～7、EX-13.157～EX-13.159；功能规格 §2.118.7、§2.118.11）。
 *
 * 单元测试用 S13 夹具 LV / LS（记录型入口，调用记录在项目外）。
 * ST-S13-85 执行真实的 sync / layered / change / merge / verify；
 * ST-S13-86 用真实的 vitest 与规范模板的测试入口（Node 入口、配置函数、runner），每条用例在测试体内写自己的执行哨兵。
 * 「读取预览不写文件」比较读取前后项目内（不含 .git 内部文件）全部文件的清单与摘要。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S13）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { delimiter, join, relative } from 'node:path';
import { buildTestChangeSet } from '../src/lib/test-change-set.js';
import { planSlices } from '../src/commands/slice.js';
import {
  SLUG,
  commitAll, createLv, declarationSection, declarationYaml, destroyLv, lvEnv, mainPathSection, put, runVerify, table,
} from './golden/s13-layered-fixture.mjs';
import { HISTORY_DIR, JSON_FMT } from './layered-switch-fixture.js';
import {
  CLI, caseOf, cleanupTempDirs, createOutside, linkNodeModules, openlogosShim, recordingCommand, resetRecords,
  scaffoldVitestProject, sentinels, tempDir, vitestFile, type Outside,
} from './select-tests-entry-fixture.js';

vi.setConfig({ testTimeout: 600_000 });

const LITE = { enabled: true, tier: 'lite' };
const LITE_PO = { enabled: true, tier: 'lite', proposal_only: true };
/** 简易档的提案集合（layered-two-tier-scope，§2.121.2）：P = C ∪ MP。 */
const LT_SET = ['UT-S01-04', 'UT-S03-01'];
const S03_NO_MAIN = { 'core-S03-test-cases.md': table(['UT-S03-01', 'UT-S03-02']) };
const S03_BAD_MAIN = { 'core-S03-test-cases.md': table(['UT-S03-01', 'UT-S03-02']) + mainPathSection(['UT-S03-01', 'UT-S03-99']) };

type Lv = ReturnType<typeof createLv>;
const made: Lv[] = [];
afterEach(() => {
  while (made.length) destroyLv(made.pop()!);
  cleanupTempDirs();
});
function lv(opts: Record<string, unknown> = {}): Lv {
  const f = createLv({ buildTestChangeSet, ...opts });
  made.push(f);
  return f;
}

function cliRun(f: Lv, args: string[], env: Record<string, string | undefined> = {}) {
  // 测试进程带有「历史 MERGE_PROMPT 回归模式」的环境变量；真实 merge 须走直接合并
  const r = spawnSync(process.execPath, [CLI, ...args], {
    cwd: f.root, encoding: 'utf8', timeout: 240_000, env: lvEnv(f, { OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY: undefined, ...env }),
  });
  const last = (text: string) => {
    const line = (text ?? '').split('\n').reverse().find(l => l.trim().startsWith('{'));
    try { return line ? JSON.parse(line) : null; } catch { return null; }
  };
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', data: last(r.stdout ?? '')?.data ?? null };
}
function plan(f: Lv, env: Record<string, string | undefined> = {}): any {
  const r = cliRun(f, ['layered', 'status', ...JSON_FMT], env);
  expect(r.status, r.stderr).toBe(0);
  expect(Object.prototype.hasOwnProperty.call(r.data, 'plan')).toBe(true);
  return r.data.plan;
}
const verify = (f: Lv, env: Record<string, string | undefined> = {}) => runVerify(CLI, f, { env });
const executedOf = (run: { calls: any[] }): string[] => Array.from(new Set(run.calls.flatMap(c => c.executed as string[]))).sort();
const historyCount = (f: Lv): number => (existsSync(join(f.root, HISTORY_DIR)) ? readdirSync(join(f.root, HISTORY_DIR)).length : 0);
const checkpointsExist = (f: Lv): boolean => existsSync(join(f.proposalDir!, 'SLICE_CHECKPOINTS.jsonl'));

/** 项目内全部文件（不含 .git 内部文件与 node_modules）的路径与内容摘要。 */
function snapshot(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      if (name === '.git' || name === 'node_modules') continue;
      const full = join(dir, name);
      const st = statSync(full);
      if (st.isDirectory()) walk(full);
      else out[relative(root, full)] = createHash('sha256').update(readFileSync(full)).digest('hex');
    }
  };
  walk(root);
  return out;
}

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
/** 把下一条未勾选的切片任务勾上（与既有切片场景测试相同的推进方式）。 */
function tickNextSlice(f: Lv): void {
  const tasks = join(f.proposalDir!, 'tasks.md');
  writeFileSync(tasks, readFileSync(tasks, 'utf8').replace(/^- \[ \] (切片)/m, '- [x] $1'));
}

describe('S13 分层验收简易档 — 集合预览', () => {
  it('UT-S13-424: 集合预览与正式验收一致，读取不写任何文件（layered-two-tier-scope 修改）', () => {
    // 简易档：集合为本提案用例 ∪ 主链路
    const f = lv({ layered: LITE, declaration: declarationYaml({ scenarios: [] }) });
    const before = snapshot(f.root);
    const p = plan(f);
    expect(p).toMatchObject({
      active_change: SLUG, tier: 'lite', proposal_only: false, verify_mode: null, attempted_slice_id: null, verify_scope: null,
      available: true, reason: null, gate_block: null, pending_test_ids: [], total_count: 2,
    });
    expect(p.expansion.level).toBe('none');
    expect(p.eligible_test_ids).toEqual(LT_SET);
    expect(Object.keys(p).sort()).toEqual([
      'active_change', 'attempted_slice_id', 'available', 'eligible_test_ids', 'expansion', 'gate_block', 'pending_test_ids',
      'proposal_only', 'reason', 'tier', 'total_count', 'verify_mode', 'verify_scope',
    ]);
    // 读取前后逐项相同；入口没有被启动
    expect(snapshot(f.root)).toEqual(before);
    expect(existsSync(f.log)).toBe(false);
    expect(historyCount(f)).toBe(0);
    // 随后的正式验收执行同一份清单
    const v = verify(f);
    expect(v.data.layers.execution.ids).toEqual(p.eligible_test_ids);
    expect(executedOf(v)).toEqual(p.eligible_test_ids);
  });

  it('UT-S13-425: 多切片提案的集合预览：只含当前切片可执行的用例', () => {
    const f = ls('baseline', { layered: LITE });
    const before = snapshot(f.root);
    const p = plan(f);
    expect(p).toMatchObject({ verify_mode: 'slice-checkpoint', verify_scope: 'baseline', attempted_slice_id: 'slice-a', available: true });
    expect(p.eligible_test_ids).toContain('UT-S01-04');
    expect(p.eligible_test_ids).not.toContain('UT-S01-05');
    expect(p.pending_test_ids).toEqual(['UT-S01-05']);
    // 读取后没有新增验收历史与 checkpoint
    expect(snapshot(f.root)).toEqual(before);
    expect(historyCount(f)).toBe(0);
    expect(checkpointsExist(f)).toBe(false);
    const v = verify(f);
    expect(v.data.verify_mode).toBe('slice-checkpoint');
    expect(v.data.layers.execution.ids).toEqual(p.eligible_test_ids);
  });

  it('UT-S13-426: 声明要求全量：简易档不扩大，切片的清单只含当前切片（layered-two-tier-scope 修改）', () => {
    const f = ls('owned', { layered: LITE, declaration: declarationYaml({ shared: 'true' }) });
    const p = plan(f);
    expect(p.expansion).toEqual({ level: 'none', reasons: [] });
    expect(p.verify_scope).toBe('owned');
    expect(p.eligible_test_ids).toEqual(['UT-S01-04']);
    expect(p.pending_test_ids).toEqual(['UT-S01-05']);
    const v = verify(f);
    expect(v.calls[0].eligible).toEqual(['UT-S01-04']);
    expect(executedOf(v)).toEqual(['UT-S01-04']);
    expect(executedOf(v)).not.toContain('UT-S01-05');

    // 主链路超限使第一片的 checkpoint 在执行前被阻断（评审 code-r1 F2）：阻断响应的执行集合仍是当前切片的清单，
    // 不含后续切片的用例；layers.total 仍是整个提案集合；历史摘要的执行条数与之相同；入口没有被启动
    const blocked = ls('owned', {
      layered: { ...LITE, main_path_max: 1 },
      docs: { 'core-S03-test-cases.md': table(['UT-S03-01', 'UT-S03-02']) + mainPathSection(['UT-S03-01', 'UT-S03-02']) },
    });
    const bp = plan(blocked);
    expect(bp.gate_block).toBe('main_path_over_limit');
    expect(bp.eligible_test_ids).toEqual(['UT-S01-04']);
    expect(bp.pending_test_ids).toEqual(['UT-S01-05']);
    const bv = verify(blocked);
    expect(bv.data.gate).toEqual({ result: 'FAIL', reason: 'main_path_over_limit' });
    expect(bv.calls).toHaveLength(0);
    expect(bv.data.verify_mode).toBe('slice-checkpoint');
    expect(bv.data.eligible_test_ids).toEqual(['UT-S01-04']);
    expect(bv.data.pending_test_ids).toEqual(['UT-S01-05']);
    expect(bv.data.layers.execution).toEqual({ count: 1, ids: ['UT-S01-04'] });
    expect(bv.data.layers.execution.ids).toEqual(bp.eligible_test_ids);
    expect(bv.data.layers.total.ids).toEqual(expect.arrayContaining(['UT-S01-04', 'UT-S01-05']));
    const blockedRecord = JSON.parse(readFileSync(join(blocked.root, HISTORY_DIR, `${bv.data.history.run_id}.json`), 'utf8'));
    expect(blockedRecord.layers.execution_count).toBe(1);
    expect(blockedRecord.result_source).toBe('none');
  });

  it('UT-S13-427: 最终验收的集合预览：简易档为两片的本提案用例与主链路用例（layered-two-tier-scope 修改）', () => {
    const f = ls('owned', { layered: LITE, declaration: declarationYaml({ shared: 'true' }) });
    // 两片的 checkpoint 依次通过
    for (const slice of ['slice-a', 'slice-b']) {
      const c = verify(f);
      expect(c.data.verify_mode, slice).toBe('slice-checkpoint');
      expect(c.data.attempted_slice_id, slice).toBe(slice);
      expect(c.data.gate.result, slice).toBe('PASS');
      tickNextSlice(f);
    }
    // 声明 shared_change: true 不使简易档全量
    const all = ['UT-S01-04', 'UT-S01-05', 'UT-S03-01'];
    const p = plan(f);
    expect(p).toMatchObject({ verify_mode: 'final', pending_test_ids: [], available: true });
    expect(p.expansion.level).toBe('none');
    expect(p.eligible_test_ids).toEqual(all);
    const v = verify(f);
    expect(v.data.verify_mode).toBe('final');
    expect(executedOf(v)).toEqual(all);
    expect(v.data.layers.execution.ids).toEqual(p.eligible_test_ids);
    for (const id of ['UT-S01-01', 'UT-S01-02', 'UT-S01-03', 'UT-S02-01', 'UT-S02-02']) expect(executedOf(v), id).not.toContain(id);
  });

  it('UT-S13-428: 集合预览为 null 或不可用', () => {
    // ① 分层未开启
    expect(plan(lv({ layered: { enabled: false } }))).toBeNull();
    // ② 没有活跃提案
    const none = lv({ layered: LITE });
    rmSync(join(none.root, 'logos/.openlogos-guard'));
    expect(plan(none)).toBeNull();
    // ③ 切片清单文件不是合法 JSON
    const broken = ls('baseline', { layered: LITE });
    writeFileSync(join(broken.proposalDir!, 'TEST_SLICE_MANIFEST.json'), '{ not json');
    const p = plan(broken);
    expect(p.available).toBe(false);
    expect(p.reason).toBe('test-slice-manifest-invalid');
    expect(p.eligible_test_ids).toBeNull();
    expect(p.pending_test_ids).toBeNull();
    expect(p.total_count).toBeNull();
  });

  it('UT-S13-429: 集合预览给出执行前会判 FAIL 的原因（layered-two-tier-scope 修改）', () => {
    // ① 集合为空（夹具 LE：提案没有任何测试变更，没有主链路小节，声明 scenarios: []）
    const empty = lv({ layered: LITE, docs: S03_NO_MAIN, declaration: declarationYaml({ scenarios: [] }) });
    rmSync(join(empty.proposalDir!, 'deltas/test'), { recursive: true, force: true });
    put(empty.root, 'logos/resources/test/core-S01-test-cases.md', table(['UT-S01-01', 'UT-S01-02', 'UT-S01-03']));
    put(empty.root, `logos/changes/${SLUG}/SPEC_MERGED`, `${JSON.stringify({
      type: 'baseline_closure_spec_complete', test_change_set: buildTestChangeSet({ change: SLUG, module: 'core', targets: [] }),
    }, null, 2)}\n`);
    const p1 = plan(empty);
    expect(p1.gate_block).toBe('layered_set_empty');
    expect(p1.eligible_test_ids).toEqual([]);
    expect(verify(empty).data.gate.reason).toBe('layered_set_empty');

    // ② 主链路小节写错
    const bad = lv({ layered: LITE, docs: S03_BAD_MAIN });
    expect(plan(bad).gate_block).toBe('main_path_invalid');
    expect(verify(bad).data.gate.reason).toBe('main_path_invalid');

    // ③ 配置残留 proposal_only（layered-two-tier-scope：已不生效）：同 ② 照常因主链路判 FAIL
    const po = lv({ layered: LITE_PO, docs: S03_BAD_MAIN });
    expect(plan(po).gate_block).toBe('main_path_invalid');
    expect(verify(po).data.gate.reason).toBe('main_path_invalid');

    // 评审 code-r1 F1：预览只在 verify 确实会在执行前停止时给出 gate_block
    const breakChangeSet = (f: Lv) => {
      const markerPath = join(f.proposalDir!, 'SPEC_MERGED');
      const marker = JSON.parse(readFileSync(markerPath, 'utf8'));
      marker.test_change_set.sha256 = '0'.repeat(64);
      writeFileSync(markerPath, JSON.stringify(marker, null, 2));
    };
    // ④ 仅测试变更集无效（主链路合法、提案集合非空）：verify 照常执行预跑命令，收集结果时才判 FAIL——预览不报执行前阻断
    const onlyInvalid = lv({ layered: LITE });
    breakChangeSet(onlyInvalid);
    expect(plan(onlyInvalid).gate_block).toBeNull();
    const v4 = verify(onlyInvalid);
    expect(v4.calls.length).toBeGreaterThan(0);
    expect(v4.data.gate).toEqual({ result: 'FAIL', reason: 'test_change_set_invalid' });
    // ⑤ 同时命中主链路阻断：verify 在执行前停止，入口零调用，原因按优先级取 test_change_set_invalid
    const both = lv({ layered: LITE, docs: S03_BAD_MAIN });
    breakChangeSet(both);
    expect(plan(both).gate_block).toBe('test_change_set_invalid');
    const v5 = verify(both);
    expect(v5.calls).toHaveLength(0);
    expect(v5.data.gate).toEqual({ result: 'FAIL', reason: 'test_change_set_invalid' });
  });
});

// ───────────────────────────── ST-S13-85：真实 change / merge 后先取清单自测 ─────────────────────────────

const E2E_SLUG = 'lite-demo';
/** 把 `openlogos change` 的脚手架填成可通过 change-lint 的提案，并删去「受影响场景」段（缺段）。 */
function fillProposal(dir: string): void {
  const path = join(dir, 'proposal.md');
  let p = readFileSync(path, 'utf8');
  const sub = (a: string | RegExp, b: string) => {
    const next = p.replace(a, b);
    if (next === p) throw new Error(`夹具：提案脚手架中找不到 ${String(a)}`);
    p = next;
  };
  sub('[为什么要做这个变更？来源于哪个需求/反馈/Bug？]', '夹具：为 S01 新增一条用例。');
  sub('[查了哪些既有能力/判据/通道？逐项写明为什么不够用，或如何复用]', '无。');
  sub('[能不能只做其中一半？能不能不新建机制？逐条说明为何不行]', '已是最小。');
  sub('[列出考虑过但决定不做的设计，各附一句理由]', '无。');
  sub('[需求级 / 设计级 / 接口级 / 代码级]', '代码级');
  sub(/- 影响的需求文档：\[列表\][\s\S]*?- 影响的编排测试：\[列表\]/,
    '- 影响的需求文档：无\n- 影响的功能规格：无\n- 影响的业务场景：无\n- 影响的 API：无\n- 影响的 DB 表：无\n- 影响的编排测试：无\n- 影响的测试规格：`core-S01-test-cases.md`');
  sub(/- 是否需要部署：是 \/ 否[\s\S]*?- 是否需要 smoke：是 \/ 否/,
    '- 是否需要部署：否\n- 部署原因：夹具，不部署\n- 影响环境：无\n- 是否涉及数据迁移：否\n- 是否需要回滚预案：否\n- 是否需要 smoke：否');
  sub('status: pending', 'status: complete');
  sub(/待 change-writer 按仓库事实确认本次无[^\n]*/g, '夹具，无此类影响');
  sub(/- 自动验收环境要求：[^\n]*/, '- 自动验收环境要求：无');
  sub(/- 平台限定用例：[^\n]*/, '- 平台限定用例：无');
  sub(/- 需要人参与的验收：[^\n]*/, '- 需要人参与的验收：无');
  sub('[用 1-3 段话概述具体改什么]', '为 S01 新增用例 UT-S01-04。');
  sub(/## 受影响场景\n[\s\S]*?(?=## 变更概述)/, '');
  writeFileSync(path, p);
}

describe('S13 分层验收简易档 — 场景测试：交付前自测', () => {
  it('ST-S13-85: 端到端：交付前从集合预览取清单自测，再做正式验收（layered-two-tier-scope：简易档清单为本提案与主链路用例）', () => {
    // ST-S13-81 第 ② 步之后、补回「受影响场景」段的项目：经开关命令开启简易档并提交，经真实的 change / merge 建立提案
    const f = createLv({ buildTestChangeSet, guard: 'none', layered: null, config: { aiTool: 'claude-code' } });
    made.push(f);
    expect(cliRun(f, ['sync']).status).toBe(0);
    commitAll(f, 'synced');
    expect(cliRun(f, ['layered', 'enable', '--lite', ...JSON_FMT]).status).toBe(0);
    commitAll(f, 'enable lite');
    expect(cliRun(f, ['change', E2E_SLUG]).status).toBe(0);
    const dir = join(f.root, 'logos/changes', E2E_SLUG);
    fillProposal(dir);
    writeFileSync(join(dir, 'tasks.md'), '# 实现任务\n\n## [delta] 规格变更\n- [x] 产出 `deltas/test/core-S01-test-cases.md` — 新增 UT-S01-04\n\n## [code] 代码实现\n');
    put(f.root, `logos/changes/${E2E_SLUG}/deltas/test/core-S01-test-cases.md`, `## ADDED — 新增用例（${E2E_SLUG}）\n\n${table(['UT-S01-04'])}`);
    const merge = cliRun(f, ['merge', E2E_SLUG]);
    expect(merge.status, `merge 须成功\n${merge.stdout}\n${merge.stderr}`).toBe(0);
    expect(existsSync(join(dir, 'SPEC_MERGED')), `merge 须生成 SPEC_MERGED\n${merge.stdout}`).toBe(true);
    put(f.root, 'src/core.ts', 'export const core = 2;\n');
    f.proposalDir = dir;
    // 补回「受影响场景」段（assessed、scenarios: []）：缺段的提案验收判失败（layered-decl-fail-and-flow-timeline）
    const proposalPath = join(dir, 'proposal.md');
    writeFileSync(proposalPath, readFileSync(proposalPath, 'utf8').replace('## 变更概述', `${declarationSection(declarationYaml({ scenarios: [] }))}\n## 变更概述`));

    // ① 只读取得清单
    const p = plan(f);
    expect(p).toMatchObject({ active_change: E2E_SLUG, tier: 'lite', available: true, gate_block: null });
    expect(p.eligible_test_ids).toEqual(LT_SET);

    // ② 把清单放进环境变量，直接执行项目的测试入口（不经 verify）
    rmSync(f.log, { force: true });
    const entry = spawnSync(process.execPath, ['tools/lv-runner.mjs', 'project'], {
      cwd: f.root, encoding: 'utf8', timeout: 120_000,
      env: lvEnv(f, { OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS: JSON.stringify(p.eligible_test_ids) }),
    });
    expect(entry.status, entry.stderr).toBe(0);
    const calls = readFileSync(f.log, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
    expect(calls).toHaveLength(1);
    expect(calls[0].executed.slice().sort()).toEqual(p.eligible_test_ids);

    // ③ 自测没有留下任何验收记录
    expect(historyCount(f)).toBe(0);
    const list = cliRun(f, ['history', 'list', ...JSON_FMT]);
    expect(list.status, list.stderr).toBe(0);
    expect(list.data.runs).toEqual([]);

    // ④ 正式验收执行同一份清单
    const v = verify(f);
    expect(v.data.gate, v.stderr).toEqual({ result: 'PASS', reason: null });
    expect(v.data.layers.execution.ids).toEqual(p.eligible_test_ids);
    expect(historyCount(f)).toBeGreaterThan(0);
  });
});

// ───────────────────────────── ST-S13-86：两片的用例写在同一个测试文件（真实 vitest + 模板入口） ─────────────────────────────

const A = 'UT-S90-01';
const B = 'UT-S90-02';
const BASE = 'UT-S01-01';

/** 外层测试运行留下的 vitest 变量不传给被测项目里的 vitest；PATH 最前放转发到本仓构建的 CLI 的脚本。 */
function nestedEnv(outside: Outside): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { NODE_OPTIONS: undefined, TEST: undefined };
  for (const key of Object.keys(process.env)) if (key.startsWith('VITEST')) env[key] = undefined;
  env.PATH = `${openlogosShim(outside, 'real').dir}${delimiter}${process.env.PATH ?? ''}`;
  return env;
}

/**
 * 两片提案：第一片 owned A，第二片 owned B，`verify_scope` 为 owned，提案声明 shared_change: true；
 * A、B 写在同一个测试文件 tests/slice.test.ts，每条用例在测试体开头写自己的执行哨兵。
 * `runtimeNameForA` 为 true 时，A 的测试名在运行时由两段字符串拼出，源码里没有 A 的完整编号。
 */
function sliceProject(outside: Outside, runtimeNameForA: boolean): Lv {
  const sliceFile = runtimeNameForA
    ? vitestFile(outside, {
      reporterImport: './helpers/reporter',
      body: [
        // A 的编号拆成两段：选文件命令在源码里找不到完整字面量
        "const aId = ['UT-S90', '01'].join('-');",
        `it(\`\${aId}: 当前切片\`, () => { writeFileSync(${JSON.stringify(join(outside.sentinels, 'A'))}, ''); reportResult(aId, 'pass'); });`,
        `it(${JSON.stringify(`${B}: 后续切片`)}, () => { writeFileSync(${JSON.stringify(join(outside.sentinels, 'B'))}, ''); reportResult(${JSON.stringify(B)}, 'pass'); });`,
      ].join('\n'),
    })
    : vitestFile(outside, {
      reporterImport: './helpers/reporter',
      cases: [
        { name: `${A}: 当前切片`, sentinel: 'A', report: [A] },
        { name: `${B}: 后续切片`, sentinel: 'B', report: [B] },
      ],
    });
  const f = createLv({
    buildTestChangeSet,
    docsOnly: true,
    docs: { 'core-S01-test-cases.md': table([BASE]) },
    change: { target: 'core-S90-test-cases.md', added: [A, B] },
    // layered-two-tier-scope（ST-S13-86 修改）：简易档只执行本提案与主链路用例，本用例要验证的集合由完整档给出
    layered: { enabled: true, tier: 'full' },
    declaration: declarationYaml({ shared: 'true', scenarios: [] }),
    config: { sourceRoots: { src: ['src'], test: ['tests'] } },
    verify: { pre_run_command: 'node scripts/run-tests.mjs', rerun_failed: { enabled: false }, slice_scope: 'owned' },
    gitignore: ['node_modules'],
    tasks: [
      '# 实现任务', '', '## [delta] 规格变更', '- [x] 已合并', '', '## [code] 代码实现',
      `- [ ] 切片1：能力 a（覆盖 ${A}）`, `- [ ] 切片2：能力 b（覆盖 ${B}）`, '',
    ].join('\n'),
    beforeInit: (root: string) => {
      linkNodeModules(root);
      scaffoldVitestProject(root, { baseCommand: recordingCommand(outside, 'forward') });
      put(root, 'tests/slice.test.ts', sliceFile);
      put(root, 'tests/s01.test.ts', vitestFile(outside, { reporterImport: './helpers/reporter', cases: [caseOf(BASE)] }));
    },
  });
  made.push(f);
  writeFileSync(join(f.proposalDir!, 'SLICES_APPROVED'), '');
  const specTarget = 'logos/resources/test/core-S90-test-cases.md';
  const slicesFile = join(f.proposalDir!, 'slices.json');
  writeFileSync(slicesFile, JSON.stringify({ slices: [
    { slice_id: 'slice-a', task_text: `切片1：能力 a（覆盖 ${A}）`, owned_test_ids: [A], runner_selectors: [A], spec_targets: [specTarget] },
    { slice_id: 'slice-b', task_text: `切片2：能力 b（覆盖 ${B}）`, owned_test_ids: [B], runner_selectors: [B], spec_targets: [specTarget] },
  ] }, null, 2));
  planSlices(f.root, slicesFile);
  return f;
}

/** 技能规定的确认步骤：以清单与入口配置的同一组 --include 执行只读的 select-tests。 */
function selectTests(root: string, f: Lv, outside: Outside, ids: string[]): any {
  const r = spawnSync(process.execPath, [CLI, 'select-tests', '--include', '*.test.ts', '--format', 'json'], {
    cwd: root, encoding: 'utf8', timeout: 120_000,
    env: lvEnv(f, { ...nestedEnv(outside), OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS: JSON.stringify(ids) }),
  });
  expect(r.status, r.stderr).toBe(0);
  const line = (r.stdout ?? '').split('\n').reverse().find(l => l.trim().startsWith('{'));
  return JSON.parse(line!).data;
}
/** 带清单执行项目的测试入口。 */
function runEntry(root: string, f: Lv, outside: Outside, ids: string[]): number | null {
  const r = spawnSync(process.execPath, ['scripts/run-tests.mjs'], {
    cwd: root, encoding: 'utf8', timeout: 240_000,
    env: lvEnv(f, { ...nestedEnv(outside), OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS: JSON.stringify(ids) }),
  });
  return r.status;
}

describe('S13 分层验收简易档 — 场景测试：两片的用例在同一个测试文件', () => {
  it('ST-S13-86: 端到端：两片提案从没有历史开始，每片只执行当片应跑的用例；入口选不出文件时自测不启动后续切片的用例（layered-two-tier-scope 修改）', () => {
    // ───── 甲：A 的编号是完整字面量 ─────
    const outside = createOutside();
    const f = sliceProject(outside, false);
    const env = nestedEnv(outside);

    // ① 只读取得清单：只有 A，B 在 pending；扩大级别为 full 也不覆盖清单
    const p1 = plan(f, env);
    expect(p1).toMatchObject({ verify_mode: 'slice-checkpoint', verify_scope: 'owned', attempted_slice_id: 'slice-a', available: true });
    expect(p1.expansion.level).toBe('full');
    expect(p1.eligible_test_ids).toEqual([A]);
    expect(p1.pending_test_ids).toEqual([B]);

    // ② 交付前自测：先确认入口这一轮会收窄，再执行入口
    const sel = selectTests(f.root, f, outside, p1.eligible_test_ids);
    expect(sel.narrowed).toBe(true);
    expect(sel.files).toEqual(['tests/slice.test.ts']);
    resetRecords(outside);
    expect(runEntry(f.root, f, outside, p1.eligible_test_ids)).toBe(0);
    // 同文件内的 B 没有被执行
    expect(sentinels(outside)).toEqual(['A']);

    // ③ 自测没有留下验收记录与 checkpoint
    expect(historyCount(f)).toBe(0);
    expect(checkpointsExist(f)).toBe(false);

    // ④ 第一片的 checkpoint：仍只执行 A
    resetRecords(outside);
    const c1 = verify(f, env);
    expect(c1.data.verify_mode, `${c1.stdout}\n${c1.stderr}`).toBe('slice-checkpoint');
    expect(c1.data.attempted_slice_id).toBe('slice-a');
    expect(c1.data.gate.result, JSON.stringify(c1.data.gate)).toBe('PASS');
    expect(sentinels(outside)).toEqual(['A']);

    // ⑤ 第一片确认后：清单为两片的 owned 用例
    tickNextSlice(f);
    const p2 = plan(f, env);
    expect(p2.attempted_slice_id).toBe('slice-b');
    expect(p2.eligible_test_ids).toEqual([A, B]);
    expect(p2.pending_test_ids).toEqual([]);

    // ⑥ 第二片的 checkpoint
    resetRecords(outside);
    const c2 = verify(f, env);
    expect(c2.data.attempted_slice_id).toBe('slice-b');
    expect(c2.data.gate.result, JSON.stringify(c2.data.gate)).toBe('PASS');
    expect(sentinels(outside)).toEqual(['A', 'B']);

    // ⑦ 最终验收：扩大到全量，全部自动化用例被执行
    tickNextSlice(f);
    resetRecords(outside);
    const fin = verify(f, env);
    expect(fin.data.verify_mode).toBe('final');
    expect(fin.data.layers.expansion.level).toBe('full');
    expect(fin.data.gate.result, JSON.stringify(fin.data.gate)).toBe('PASS');
    expect(sentinels(outside)).toEqual(['A', 'B', BASE].sort());

    // ───── 乙：A 的测试名在运行时拼出（选例失败） ─────
    const outside2 = createOutside();
    const g = sliceProject(outside2, true);
    const env2 = nestedEnv(outside2);
    expect(readFileSync(join(g.root, 'tests/slice.test.ts'), 'utf8')).not.toContain(A);

    // ⑧ 清单仍只有 A
    const q = plan(g, env2);
    expect(q.eligible_test_ids).toEqual([A]);
    expect(q.pending_test_ids).toEqual([B]);

    // ⑨ 确认步骤：入口这一轮不会收窄
    const sel2 = selectTests(g.root, g, outside2, q.eligible_test_ids);
    expect(sel2.narrowed).toBe(false);
    expect(sel2.reason).toBe('ids_not_found');
    expect(sel2.missing_ids).toEqual([A]);

    // ⑩ 按技能规定不执行入口：A、B 的测试体都没有启动，没有验收记录与 checkpoint
    expect(sentinels(outside2)).toEqual([]);
    expect(historyCount(g)).toBe(0);
    expect(checkpointsExist(g)).toBe(false);

    // ⑪ 对照：在项目副本中省去确认、直接执行入口——入口回退为原测试命令，A、B 都被执行
    const copy = join(tempDir('ol-plan-copy-'), 'project');
    cpSync(g.root, copy, { recursive: true, verbatimSymlinks: true });
    expect(sentinels(outside2)).toEqual([]);
    runEntry(copy, g, outside2, q.eligible_test_ids);
    expect(sentinels(outside2)).toEqual(expect.arrayContaining(['A', 'B']));
  });
});
