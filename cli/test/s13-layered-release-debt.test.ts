/**
 * layered-lite-tier 切片 5：全量回归提醒（`release_debt`）与业务工作区状态（验收历史 `inputs_dirty`）。
 * 用例 ID 与 logos/resources/test/core-S13-test-cases.md「S13 分层验收简易档测试（layered-lite-tier）」严格对齐：
 * UT-S13-406、UT-S13-430、UT-S13-432～UT-S13-438、ST-S13-88～ST-S13-90
 * （场景 Step 15～19、EX-13.161～EX-13.168；功能规格 §2.118.8、§2.118.9）。
 *
 * 单元测试的历史记录直接写入一次性项目的中央索引，提交图用真实的 git 提交建立（夹具 RD）。
 * ST-S13-88、89 不手写历史记录：`inputs_dirty` 由真实的 `openlogos verify` 在真实的 git 工作树上采集，
 * 发布级通过由真实的 `openlogos verify --release` 产生。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S13）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildTestChangeSet } from '../src/lib/test-change-set.js';
import { captureRunIdentity, computeReleaseDebt } from '../src/lib/release-debt.js';
import { readCommitSnapshotReadonly } from '../src/lib/git-readonly.js';
import { readDirtyPaths } from '../src/commands/verify-release.js';
import {
  ALL_DEFAULT, P_DEFAULT, SLUG,
  createLv, destroyLv, git, lvEnv, put, runVerify,
} from './golden/s13-layered-fixture.mjs';
import { CLI, HISTORY_DIR, JSON_FMT, cli, createLp, record, writeHistory } from './layered-switch-fixture.js';
import {
  OTHER_PLATFORM, P, PLATFORM, REL, cliRun, commit, createRd, headOf, history, layeredStatus, projectStatus, type Lv,
} from './release-debt-fixture.js';

vi.setConfig({ testTimeout: 300_000 });

const LITE = { enabled: true, tier: 'lite' };
const LITE_PO = { enabled: true, tier: 'lite', proposal_only: true };
const REPORT = 'logos/resources/verify/acceptance-report.md';

const made: Lv[] = [];
const roots: string[] = [];
afterEach(() => {
  while (made.length) destroyLv(made.pop()!);
  while (roots.length) rmSync(roots.pop()!, { recursive: true, force: true });
});
function rd(opts: Record<string, unknown> = {}): Lv {
  const f = createRd(opts);
  made.push(f);
  return f;
}
function lv(opts: Record<string, unknown> = {}): Lv {
  const f = createLv({ buildTestChangeSet, ...opts });
  made.push(f);
  return f;
}
const verify = (f: Lv) => runVerify(CLI, f);
const executedOf = (run: { calls: any[] }): string[] => Array.from(new Set(run.calls.flatMap(c => c.executed as string[]))).sort();
const indexRecord = (f: Lv, runId: string): Record<string, any> => JSON.parse(readFileSync(join(f.root, HISTORY_DIR, `${runId}.json`), 'utf8'));
async function waitForFile(path: string, timeoutMs = 60_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!existsSync(path)) {
    if (Date.now() > deadline) throw new Error(`等待 ${path} 超时`);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
}
const debtOf = (f: Lv): any => {
  const data = layeredStatus(f);
  expect(data.release_debt_reason).toBeNull();
  return data.release_debt;
};

describe('S13 全量回归提醒 — 档位与非 git 项目', () => {
  it('UT-S13-406: 简易档、不是 git 仓库：不判失败（layered-two-tier-scope 修改）', () => {
    const f = lv({ layered: LITE_PO, git: false });
    const run = verify(f);
    const l = run.data.layers;
    expect(l.tier).toBe('lite');
    expect(l.proposal_only).toBe(false);
    expect((run.data.warnings ?? []).map((w: any) => w.code)).toContain('layered_proposal_only_ignored');
    // 简易档不读提案起点（§2.121.2）：照常执行本提案用例与主链路用例
    expect(run.data.gate).toEqual({ result: 'PASS', reason: null });
    expect(l).not.toHaveProperty('base_ref');
    expect(Array.from(new Set(run.calls.flatMap((c: any) => c.executed))).sort()).toEqual(['UT-S01-04', 'UT-S03-01']);
    expect(l.release_debt).toBeNull();
    expect(l.release_debt_reason).toBe('not_git_repository');
  });

  it('UT-S13-430: status 的档位字段与上一次验收的档位（layered-two-tier-scope 修改）', () => {
    const summary = { expansion_level: 'none', execution_count: 3, inside_result_count: 3, outside_result_count: 0 };
    // ① 只跑本提案用例；历史中有一条摘要带 tier: lite 的提案级记录
    const a = createLp({ layered: { enabled: true, tier: 'lite', proposal_only: true } });
    roots.push(a);
    writeHistory(a, [record(1, { layers: { tier: 'lite', ...summary } })]);
    const sa = cli(a, ['layered', 'status', ...JSON_FMT]);
    expect(sa.status, sa.stderr).toBe(0);
    // layered-two-tier-scope：残留的 proposal_only 不生效，config 中恒为 false 并给出警告
    expect(sa.data.config).toMatchObject({ enabled: true, tier: 'lite', proposal_only: false });
    expect(sa.data.last_run.summary.tier).toBe('lite');
    expect(sa.data.warnings.map((w: any) => w.code)).toContain('layered_proposal_only_ignored');

    // ② 未开启、保留简易档
    const b = createLp({ layered: { enabled: false, tier: 'lite' } });
    roots.push(b);
    const sb = cli(b, ['layered', 'status', ...JSON_FMT]);
    expect(sb.status, sb.stderr).toBe(0);
    expect(sb.data.config).toMatchObject({ enabled: false, tier: 'lite', proposal_only: false });
    expect(sb.data.plan).toBeNull();
    expect(sb.data.release_debt).toBeNull();
    expect(sb.data.release_debt_reason).toBe('layered_disabled');

    // ③ 档位字段取值非法
    const c = createLp({ layered: { enabled: true, tier: 'x', proposal_only: 1 } });
    roots.push(c);
    const sc = cli(c, ['layered', 'status', ...JSON_FMT]);
    expect(sc.status, sc.stderr).toBe(0);
    expect(sc.data.config).toMatchObject({ tier: 'full', proposal_only: false });
    expect(sc.data.config.invalid_fields).toEqual(['verify.layered.tier']);
    const invalidFields = sc.data.readiness.items.filter((i: any) => i.code === 'layered_field_invalid').map((i: any) => i.field);
    expect(invalidFields).toEqual(['verify.layered.tier']);
    expect(sc.data.warnings).toContainEqual({ code: 'layered_proposal_only_ignored', ids: [], tier: 'full' });
    // 顶层字段：十个
    expect(Object.keys(sc.data).sort()).toEqual([
      'cli_version', 'config', 'last_run', 'main_path', 'managed_assets', 'plan', 'readiness', 'release_debt', 'release_debt_reason', 'warnings',
    ]);
  });
});

describe('S13 全量回归提醒 — 按提交覆盖关系计数', () => {
  it('UT-S13-432: 全量回归提醒：当前代码线在本平台没有发布级通过记录', () => {
    const f = rd();
    const c1 = commit(f, 'c1');
    const c2 = commit(f, 'c2');
    history(f, [P('a', c1), P('b', c2)]);
    expect(debtOf(f)).toEqual({
      platform: PLATFORM, head: c2, release_commit: null, release_run_id: null,
      count: 2, slugs: ['a', 'b'], unconfirmed: [], unattributed: [],
    });
  });

  it('UT-S13-433: 全量回归提醒：按提交覆盖关系区分已覆盖与未覆盖', () => {
    const f = rd();
    const c1 = commit(f, 'c1');
    const c2 = commit(f, 'c2');
    const c3 = commit(f, 'c3');
    const release = REL(c2);
    history(f, [P('a', c1), release, P('b', c3)]);
    const debt = debtOf(f);
    expect(debt.head).toBe(c3);
    expect(debt.release_commit).toBe(c2);
    expect(debt.release_run_id).toBe(release.run_id);
    expect(debt.count).toBe(1);
    expect(debt.slugs).toEqual(['b']);
    expect(debt.unattributed).toEqual([]);
  });

  it('UT-S13-434: 全量回归提醒：提交号与依据记录相同时按业务工作区状态判断', () => {
    const f = rd();
    const c1 = commit(f, 'c1');
    const c2 = commit(f, 'c2');
    const corrupt = P('f', c2, { over: { inputs_dirty: 'yes' } });
    history(f, [
      P('a', c2, { inputsDirty: false, commitDirty: true }),
      P('b', c2, { inputsDirty: true, commitDirty: false }),
      P('c', c2, { noInputsDirty: true }),
      P('d', c2, { inputsDirty: null }),
      P('e', c1, { inputsDirty: true }),
      REL(c2),
      corrupt,
    ]);
    const data = layeredStatus(f);
    const debt = data.release_debt;
    expect(debt.release_commit).toBe(c2);
    // a：业务工作区干净（commit.dirty 不参与判断）→ 已覆盖；e：提交是依据记录的严格祖先 → 已覆盖
    expect(debt.slugs).toEqual(['b', 'c', 'd']);
    expect(debt.count).toBe(3);
    expect(debt.unconfirmed).toEqual(['c', 'd']);
    expect(debt.unattributed).toEqual([]);
    // f 的记录按损坏记录跳过
    expect(data.warnings.map((w: any) => w.code)).toContain('verification_history_corrupt');
    expect(JSON.stringify(debt)).not.toContain('"f"');
  });

  it('UT-S13-435: 全量回归提醒：另一分支与另一平台的发布级通过不计入', () => {
    const f = rd();
    const c1 = commit(f, 'c1');
    // maint：从 c1 分出，提交 m1（不在 main 上）
    git(f.root, ['checkout', '-q', '-b', 'maint']);
    const m1 = commit(f, 'm1');
    git(f.root, ['checkout', '-q', '-']);
    expect(headOf(f)).toBe(c1);
    const c2 = commit(f, 'c2');
    history(f, [P('a', c2), REL(m1), REL(c2, 'PASS', OTHER_PLATFORM)]);
    const debt = debtOf(f);
    expect(debt.head).toBe(c2);
    expect(debt.release_commit).toBeNull();
    expect(debt.count).toBe(1);
    expect(debt.slugs).toEqual(['a']);
  });

  it('UT-S13-436: 全量回归提醒：先筛当前代码线、再取最近一次；没有当前代码线记录的提案单列', () => {
    const f = rd();
    const c1 = commit(f, 'c1');
    const c2 = commit(f, 'c2');
    // f1：从 c2 分出，不在 main 上
    git(f.root, ['checkout', '-q', '-b', 'feature']);
    const f1 = commit(f, 'f1');
    git(f.root, ['checkout', '-q', '-']);
    expect(headOf(f)).toBe(c2);
    history(f, [REL(c1), P('a', c2), P('a', f1), P('x', f1), P('y', null)]);
    const debt = debtOf(f);
    expect(debt.release_commit).toBe(c1);
    // a 取 c2 上的记录（未被 c1 覆盖）；f1 上较晚的记录不参与选择
    expect(debt.slugs).toEqual(['a']);
    expect(debt.count).toBe(1);
    expect(debt.unattributed).toEqual(['x', 'y']);
  });

  it('UT-S13-437: 全量回归提醒：哪些记录不算', () => {
    const f = rd();
    const c1 = commit(f, 'c1');
    const c2 = commit(f, 'c2');
    const c3 = commit(f, 'c3');
    history(f, [
      REL(c1),
      REL(c2, 'PASS'),
      REL(c2, 'FAIL'),
      // a 只有切片 checkpoint 的通过记录；b 只有门禁 FAIL 的记录
      P('a', c3, { over: { verify_mode: 'slice-checkpoint', attempted_slice_id: 'slice-a' } }),
      P('b', c3, { over: { gate: { result: 'FAIL', reason: 'failed_cases' } } }),
      P('c', c3),
    ]);
    const debt = debtOf(f);
    // c2 上最近一条有结论的发布级记录为 FAIL，不是有效通过
    expect(debt.release_commit).toBe(c1);
    expect(debt.slugs).toEqual(['c']);
    expect(debt.unattributed).toEqual([]);
    for (const slug of ['a', 'b']) {
      expect(debt.slugs).not.toContain(slug);
      expect(debt.unattributed).not.toContain(slug);
    }
  });

  it('UT-S13-438: 全量回归提醒无法计算；verify 的取值含本次运行并写入 inputs_dirty；报告与文本（layered-two-tier-scope 修改）', () => {
    // ① 祖先关系判断失败
    const g = rd();
    commit(g, 'c1');
    const failing = computeReleaseDebt(g.root, {
      runs: [],
      git: (_root, args) => (args[0] === 'rev-list' ? { status: 128, stdout: '' } : args[0] === 'rev-parse' && args[1] === '--is-inside-work-tree'
        ? { status: 0, stdout: 'true\n' } : { status: 0, stdout: `${headOf(g)}\n` }),
    });
    expect(failing).toEqual({ release_debt: null, release_debt_reason: 'ancestry_unavailable' });

    // ② 简易档、验收历史为空、业务工作区干净（提案内容已全部提交）
    const f = lv({ layered: LITE, commitAll: true });
    const run = verify(f);
    expect(run.data.gate).toEqual({ result: 'PASS', reason: null });
    expect(run.status).toBe(0);
    const debt = run.data.layers.release_debt;
    expect(debt).toMatchObject({ count: 1, slugs: [SLUG], unconfirmed: [], unattributed: [], release_commit: null, platform: PLATFORM, head: headOf(f) });
    expect(run.data.layers.release_debt_reason).toBeNull();
    expect(indexRecord(f, run.data.history.run_id).inputs_dirty).toBe(false);
    // 报告
    expect(run.report).toContain('提案级（简易）');
    expect(run.report).toContain('档位 / Tier：简易档');
    expect(run.report).toContain('简易档不评估受影响场景');
    expect(run.report).not.toContain('只跑本提案用例');
    expect(run.report).toContain('全量回归提醒');
    expect(run.report).toContain('openlogos verify --release');
    expect(run.report).toContain(SLUG);
    // 文本模式
    const text = runVerify(CLI, f, { args: [] });
    expect(text.status).toBe(0);
    expect(text.stdout).toContain('提案级（简易）');
    expect(text.stdout).toContain('尚未被发布级验收覆盖');
    expect(text.stdout).toContain('openlogos verify --release');
  });
});

describe('S13 全量回归提醒 — 场景测试', () => {
  it('ST-S13-88: 端到端：全量回归提醒随提案通过与发布级通过变化；同一提交上按真实的业务工作区状态判断', async () => {
    // ───── 臂 A：只有已跟踪的验收产物变化 ─────
    // 共用验收报告受版本控制；提案的业务改动已全部提交（业务工作区干净）
    const a = lv({ layered: LITE, commitAll: true, beforeInit: (root: string) => put(root, REPORT, '# placeholder\n') });
    const headA = headOf(a);
    // ① 提案级验收：verify 更新了受版本控制的验收报告
    const v1 = verify(a);
    expect(v1.data.gate, v1.stderr).toEqual({ result: 'PASS', reason: null });
    expect(git(a.root, ['status', '--porcelain', '--untracked-files=no'])).toContain('acceptance-report.md');
    const rec1 = indexRecord(a, v1.data.history.run_id);
    expect(rec1.inputs_dirty).toBe(false);
    expect(rec1.commit).toEqual({ head: headA, dirty: true });
    expect(v1.data.layers.release_debt).toMatchObject({ count: 1, slugs: [SLUG], release_commit: null });
    // ② 不新增提交，直接做发布级验收（同一提交）
    const r1 = cliRun(a, ['verify', '--release', ...JSON_FMT]);
    expect(r1.data?.gate, `${r1.stdout}\n${r1.stderr}`).toEqual({ result: 'PASS', reason: null });
    expect(r1.data.release.commit).toBe(headA);
    expect(headOf(a)).toBe(headA);
    // ③ 同一提交上的发布级通过覆盖了 A
    for (const debt of [projectStatus(a).release_debt, layeredStatus(a).release_debt]) {
      expect(debt).toMatchObject({ count: 0, slugs: [], unconfirmed: [], release_commit: headA });
    }

    // ───── 臂 B：只有一份未跟踪的源码 ─────
    // 提案、测试规格、入口与用例在取得发布级通过之前全部提交，工作区干净，记此提交为 H
    const b = lv({ layered: LITE, commitAll: true });
    const H = headOf(b);
    // ④ 在 H 上取得发布级通过
    const r2 = cliRun(b, ['verify', '--release', ...JSON_FMT]);
    expect(r2.data?.gate, `${r2.stdout}\n${r2.stderr}`).toEqual({ result: 'PASS', reason: null });
    expect(r2.data.release.commit).toBe(H);
    // ⑤ B 还没有提案级通过记录
    expect(projectStatus(b).release_debt).toMatchObject({ count: 0, release_commit: H });
    // ⑥ 只新增一份未跟踪的源码文件
    put(b.root, 'src/b-new.ts', 'export const bNew = 1;\n');
    // ⑦ 调用 verify 之前的前置断言
    expect(headOf(b)).toBe(H);
    expect(git(b.root, ['status', '--porcelain', '--untracked-files=no'])).toBe('');
    const untracked = git(b.root, ['status', '--porcelain', '--untracked-files=all']).split('\n').map(l => l.slice(3)).filter(Boolean);
    const nonLifecycle = untracked.filter(p => !p.startsWith('logos/resources/verify/') && !p.startsWith('logos/changes/') && !p.startsWith('logos/.'));
    expect(nonLifecycle).toEqual(['src/b-new.ts']);
    // ⑧ 提案级验收
    const v2 = verify(b);
    expect(v2.data.gate, v2.stderr).toEqual({ result: 'PASS', reason: null });
    const rec2 = indexRecord(b, v2.data.history.run_id);
    expect(rec2.commit.head).toBe(H);
    expect(rec2.inputs_dirty).toBe(true);
    expect(v2.data.layers.release_debt).toMatchObject({ count: 1, slugs: [SLUG], release_commit: H });
    // ⑨ 同一提交 H 上此前的发布级通过不覆盖尚未进入提交的源码
    for (const debt of [projectStatus(b).release_debt, layeredStatus(b).release_debt]) {
      expect(debt).toMatchObject({ count: 1, slugs: [SLUG], unconfirmed: [], release_commit: H });
    }
    // ⑩ 对照：删去该文件后再次验收
    rmSync(join(b.root, 'src/b-new.ts'));
    const v3 = verify(b);
    expect(v3.data.gate.result).toBe('PASS');
    expect(indexRecord(b, v3.data.history.run_id).inputs_dirty).toBe(false);
    expect(v3.data.layers.release_debt.count).toBe(0);
    expect(projectStatus(b).release_debt).toMatchObject({ count: 0, slugs: [], release_commit: H });

    // ───── 臂 C（评审 code-r1 F4）：报告写完之后、历史写入之前 HEAD 被推进 ─────
    // 同一次提案通过的提醒与历史记录必须归属同一个提交：不能把在 H 上完成的验收记到新提交 H2 上
    const c = lv({ layered: LITE, commitAll: true });
    const HC = headOf(c);
    const r3 = cliRun(c, ['verify', '--release', ...JSON_FMT]);
    expect(r3.data?.gate, `${r3.stdout}\n${r3.stderr}`).toEqual({ result: 'PASS', reason: null });
    const flag = join(c.outside, 'pause.flag');
    const child = spawn(process.execPath, [CLI, 'verify', '--format', 'json'], {
      cwd: c.root, env: lvEnv(c, { OPENLOGOS_TEST_HISTORY_PAUSE_AFTER_REPORT: flag }),
    });
    const out: string[] = [];
    child.stdout.on('data', d => out.push(String(d)));
    await waitForFile(`${flag}.paused`);
    // 报告已写出（依据 H）；此时另一个进程提交了新改动
    put(c.root, 'src/later.ts', 'export const later = 1;\n');
    git(c.root, ['add', 'src/later.ts']);
    git(c.root, ['commit', '-qm', 'later']);
    const H2 = headOf(c);
    expect(H2).not.toBe(HC);
    writeFileSync(flag, '');
    const exitCode: number = await new Promise(resolve => child.on('close', code => resolve(code ?? -1)));
    expect(exitCode).toBe(0);
    const line = out.join('').split('\n').reverse().find(l => l.trim().startsWith('{'));
    const paused = JSON.parse(line!).data;
    expect(paused.gate).toEqual({ result: 'PASS', reason: null });
    // 报告里的提醒：本次通过归属 H，被 H 上的发布级通过覆盖
    expect(paused.layers.release_debt).toMatchObject({ head: HC, release_commit: HC, count: 0 });
    // 历史记录归属同一个提交 H，业务工作区状态也是在 H 上采集的
    const pausedRecord = indexRecord(c, paused.history.run_id);
    expect(pausedRecord.commit.head).toBe(HC);
    expect(pausedRecord.inputs_dirty).toBe(false);
    // 随后的 status（代码线末端已是 H2）：同一条通过记录仍被 H 上的发布级通过覆盖，与报告一致
    expect(projectStatus(c).release_debt).toMatchObject({ head: H2, release_commit: HC, count: 0, slugs: [] });

    // ───── 臂 D（评审 code-r2 F4）：读取提交号与读取业务改动之间发生提交 ─────
    // H 上已有发布级 PASS；提案验收覆盖了一项尚未提交的业务改动。采集身份时先读到 H，随后别的进程把这项改动提交为 H2，
    // 再读业务工作区已是干净的。H 的旧发布记录没有运行过这项改动，不能消除本提案的欠账
    const d = lv({ layered: LITE, commitAll: true });
    const HD = headOf(d);
    const r4 = cliRun(d, ['verify', '--release', ...JSON_FMT]);
    expect(r4.data?.gate, `${r4.stdout}\n${r4.stderr}`).toEqual({ result: 'PASS', reason: null });
    put(d.root, 'src/uncommitted.ts', 'export const uncommitted = 1;\n');
    const readHead = () => readCommitSnapshotReadonly(d.root).head;
    const readDirty = () => { const paths = readDirtyPaths(d.root); return paths === null ? null : paths.length > 0; };
    expect(readDirty()).toBe(true);
    const identity = captureRunIdentity(readHead, () => {
      // 提交切换恰好发生在两次读取之间
      git(d.root, ['add', '-A']);
      git(d.root, ['commit', '-qm', 'raced']);
      return readDirty();
    });
    expect(headOf(d)).not.toBe(HD);
    // 保留原提交号；业务状态记为无法确认，而不是采集到的「干净」
    expect(identity).toEqual({ head: HD, inputsDirty: null });
    const raced = computeReleaseDebt(d.root, { head: identity.head, current: { slug: SLUG, inputsDirty: identity.inputsDirty } }).release_debt!;
    expect(raced).toMatchObject({ head: HD, release_commit: HD, count: 1, slugs: [SLUG], unconfirmed: [SLUG] });
    // 对照：采集期间提交号不变时照实记录业务状态
    expect(captureRunIdentity(readHead, readDirty)).toEqual({ head: headOf(d), inputsDirty: false });
    expect(captureRunIdentity(() => null, () => false)).toEqual({ head: null, inputsDirty: null });
  });

  it('ST-S13-89: 端到端：两条分支用同一个 slug，另一分支的记录不消除当前分支的未覆盖', () => {
    // main：提案 A 的内容已提交为 M，在 M 上完成提案级通过
    const f = lv({ layered: LITE, commitAll: true });
    const base = git(f.root, ['rev-parse', 'HEAD~1']);
    const M = headOf(f);
    const mainBranch = git(f.root, ['rev-parse', '--abbrev-ref', 'HEAD']);
    expect(verify(f).data.gate.result).toBe('PASS');

    // side：从 M 分出，再提交一次，对同一 slug 再做一次提案级通过（记录留在工作区的历史目录里）
    git(f.root, ['checkout', '-q', '-b', 'side']);
    put(f.root, 'src/side.ts', 'export const side = 1;\n');
    git(f.root, ['add', 'src/side.ts']);
    git(f.root, ['commit', '-qm', 'side']);
    const B = headOf(f);
    const onSide = verify(f);
    expect(onSide.data.gate.result).toBe('PASS');
    expect(indexRecord(f, onSide.data.history.run_id).commit.head).toBe(B);

    // maint：从 M 之前的提交分出，另有自己的提交 m1，在 m1 上完成发布级验收
    git(f.root, ['checkout', '-q', '-b', 'maint', base]);
    put(f.root, 'src/maint.ts', 'export const maint = 1;\n');
    git(f.root, ['add', 'src/maint.ts']);
    git(f.root, ['commit', '-qm', 'maint']);
    const m1 = headOf(f);
    const release = cliRun(f, ['verify', '--release', ...JSON_FMT]);
    expect(release.data?.gate, `${release.stdout}\n${release.stderr}`).toEqual({ result: 'PASS', reason: null });
    expect(release.data.release.commit).toBe(m1);

    // 回到 main：三处的验收历史都在工作区里，代码提交没有合并
    git(f.root, ['checkout', '-q', '-f', mainBranch]);
    expect(headOf(f)).toBe(M);
    const debt = layeredStatus(f).release_debt;
    expect(debt.head).toBe(M);
    // maint 上的发布级提交不是 main 的 HEAD 的祖先
    expect(debt.release_commit).toBeNull();
    // A 在 main 上有记录；side 上较晚的记录不参与选择
    expect(debt.slugs).toContain(SLUG);
    expect(debt.count).toBe(1);
    expect(debt.unattributed).toEqual([]);
  });

  it('ST-S13-90: 端到端：升级后未开启与完整档项目的输出', () => {
    // ① 分层未开启
    const off = lv({ layered: { enabled: false } });
    const v1 = verify(off);
    expect(v1.data.layers).toBeUndefined();
    expect(executedOf(v1)).toEqual(ALL_DEFAULT);
    const st = projectStatus(off);
    expect(Object.prototype.hasOwnProperty.call(st, 'release_debt')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(st, 'release_debt_reason')).toBe(false);
    // 分层未开启时提案级验收照常写入业务工作区状态
    expect(typeof indexRecord(off, v1.data.history.run_id).inputs_dirty).toBe('boolean');

    // ② 已开启、配置没有 tier：完整档
    const full = lv();
    const v2 = verify(full);
    expect(v2.data.layers.tier).toBe('full');
    expect(v2.data.layers.proposal_only).toBe(false);
    expect(v2.data.layers.total.ids).toEqual(P_DEFAULT);
    expect(executedOf(v2)).toEqual(P_DEFAULT);
    expect(v2.data.layers.release_debt).not.toBeNull();
    expect(typeof v2.data.layers.release_debt).toBe('object');
    expect(v2.data.layers.release_debt_reason).toBeNull();
    // 完整档的级别标签不变
    expect(v2.report).toContain('提案级（分层）');
    expect(existsSync(join(full.proposalDir!, 'VERIFY_PASS'))).toBe(true);
  });
});
