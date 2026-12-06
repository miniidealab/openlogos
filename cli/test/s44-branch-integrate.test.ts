/**
 * branch-integrate 切片 1：branch integrate 合入主路径（S44，Team openlogos #34 第 2 项）。
 *
 * 覆盖 UT-S44-29、UT-S44-30、UT-S44-35、UT-S44-36、UT-S44-37、UT-S44-38、UT-S44-39、UT-S44-40、UT-S44-42
 * （logos/resources/test/core-S44-test-cases.md「五、分支合入测试（branch-integrate）」）。
 * 规范源：spec/branch-sync.md §12；spec/cli-json-output.md「`openlogos branch integrate --format json`」。
 *
 * 夹具：main 上提交已初始化的项目作为共同起点 O；release/1.0.0 为目标分支，p/* 为提案分支。
 * 来源分支一律是合规的已归档提案分支：改动之后以一次提交入库归档正文（归档提交是来源末端），不含未归档提案目录。
 * 中途失败与 git 拒绝使用进程内注入点；其余经真实 CLI 进程执行。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl。
 */
import { describe, it, expect, afterEach } from 'vitest';
import { existsSync, realpathSync } from 'node:fs';
import { stringify as stringifyYaml, parse as parseYaml } from 'yaml';
import { captureConsole, mockCwd, mockProcessExit, takeExitCode } from './helpers.js';
import { branchCommand } from '../src/commands/branch.js';
import { computeIntroducedProposals, proposalNameOfArchiveDir, type BranchIntegrateHooks } from '../src/lib/branch-integrate.js';
import { lockPath } from '../src/lib/baseline-seed-txn.js';
import { cleanupFixtures, Fixture, LEDGER, REGISTRY, REPORT, VERIFY, type SyncResult } from './s44-helpers.js';

afterEach(cleanupFixtures);

const RELEASE = 'release/1.0.0';
const ARCHIVE = 'logos/changes/archive';
const SPEC_DOC = 'logos/resources/prd/1-product-requirements/core-01-requirements.md';
const MARKER_T = 'logos/changes/t/VERIFY_PASS';
const MULTI_REGISTRY = stringifyYaml({
  project: { name: 'x' },
  modules: [{ id: 'core', name: 'Core', lifecycle: 'launched' }, { id: 'team', name: 'Team', lifecycle: 'initial' }],
  resource_index: [],
});
const INTEGRATE_FIELDS = ['result', 'aborted', 'source', 'target', 'merge_base', 'commit', 'fast_forward', 'expected_proposals',
  'introduced_proposals', 'kept', 'registry', 'conflicts', 'markers_cleared', 'diagnostics'].sort();

/** 提交一个已归档提案的归档正文（一次提交入库）。 */
function archive(fx: Fixture, dir: string): string {
  fx.put(`${ARCHIVE}/${dir}/proposal.md`, `# ${dir}\n`);
  fx.put(`${ARCHIVE}/${dir}/tasks.md`, '# tasks\n');
  return fx.commit(`archive ${dir}`);
}

/** 从 from 分出 name 并检出。 */
function branchFrom(fx: Fixture, name: string, from: string): void {
  fx.git(['checkout', '-q', '-b', name, from]);
}

/** 提案分支：从 main 分出，做改动、提交，再提交归档；结束时检出 back。 */
function proposalBranch(fx: Fixture, name: string, dir: string, change: (f: Fixture) => void, back = RELEASE): string {
  branchFrom(fx, name, 'main');
  change(fx);
  fx.commit(`change ${name}`);
  const tip = archive(fx, dir);
  fx.git(['checkout', '-q', back]);
  return tip;
}

/** `branch integrate <ref> … --format json`，解析 stdout 的 success envelope 或 stderr 的 error envelope。 */
function integrate(fx: Fixture, args: string[]): SyncResult {
  const r = fx.cli(['branch', 'integrate', ...args, '--format', 'json']);
  if (r.status === 0 || r.status === 2) {
    const envelope = JSON.parse(r.stdout) as Record<string, any>;
    return { ...r, envelope, data: envelope.data };
  }
  let error: Record<string, any> | undefined;
  try { error = (JSON.parse(r.stderr) as Record<string, any>).error; } catch { /* 用法错误不是 envelope */ }
  return { ...r, error };
}

interface InProcessResult { exit: number | null | undefined; data?: Record<string, any>; error?: Record<string, any> }

/** 进程内执行 `branch integrate <ref> --format json`，可带注入点。 */
async function integrateInProcess(fx: Fixture, ref: string, abortOnConflict: boolean, hooks: BranchIntegrateHooks): Promise<InProcessResult> {
  const restoreCwd = mockCwd(realpathSync(fx.root));
  const con = captureConsole();
  const exitSpy = mockProcessExit();
  try {
    let exit: number | null | undefined;
    try {
      await branchCommand('integrate', 'json', { ref, expectProposals: [], abortOnConflict }, hooks);
      exit = takeExitCode() ?? 0;
    } catch (error) {
      const m = /process\.exit\((\d+)\)/.exec(String((error as Error).message));
      if (!m) throw error;
      exit = Number(m[1]);
    }
    if (con.errors.length > 0) return { exit, error: (JSON.parse(con.errors[0]) as Record<string, any>).error };
    return { exit, data: (JSON.parse(con.logs[0]) as Record<string, any>).data };
  } finally {
    con.restore();
    exitSpy.mockRestore();
    restoreCwd();
  }
}

const lockFree = (fx: Fixture): boolean => !existsSync(lockPath(fx.root, 'core'));
const parentCount = (fx: Fixture, rev = 'HEAD'): number => fx.git(['rev-list', '--parents', '-n', '1', rev]).split(' ').length - 1;

/** 目标分支带一次自己的提交（非快进构造）。 */
function releaseWithOwnCommit(fx: Fixture, change: (f: Fixture) => void): string {
  branchFrom(fx, RELEASE, 'main');
  change(fx);
  return fx.commit('release own change');
}

describe('S44 branch integrate：参数与来源分支解析', () => {
  it('UT-S44-29: 来源分支参数与解析——用法错误、解析失败、无共同起点，且不读 branch_sync.base_branch', () => {
    const fx = new Fixture({ config: { branch_sync: { base_branch: 'p/b' } } });
    fx.commit('config');
    branchFrom(fx, RELEASE, 'main');
    proposalBranch(fx, 'p/a', '20261206-0900-a', f => f.put('docs/a.md', 'a\n'));
    // 孤儿分支：与 release 没有共同起点
    fx.git(['checkout', '-q', '--orphan', 'orphan']);
    fx.git(['rm', '-rq', '--cached', '.']);
    fx.put('orphan.txt', 'x\n');
    fx.git(['add', 'orphan.txt']);
    fx.git(['commit', '-q', '-m', 'orphan']);
    fx.git(['checkout', '-q', '-f', RELEASE]);
    fx.git(['clean', '-qfd']);
    const before = fx.state();

    // ① 不给 <ref>：打印用法、退出码 1、stdout 无 JSON
    const r1 = fx.cli(['branch', 'integrate', '--format', 'json']);
    expect(r1.status).toBe(1);
    expect(r1.stdout).toBe('');
    expect(r1.stderr).toContain('Usage: openlogos branch');
    expect(r1.stderr).toContain('integrate <ref>');
    // ② 解析不到提交
    const r2 = integrate(fx, ['nosuch']);
    expect(r2.status).toBe(1);
    expect(r2.error!.code).toBe('BRANCH_BASE_UNRESOLVED');
    expect(r2.error!.message).toContain('nosuch');
    // ③ 没有共同起点
    const r3 = integrate(fx, ['orphan']);
    expect(r3.status).toBe(1);
    expect(r3.error!.code).toBe('BRANCH_NO_MERGE_BASE');
    // ④⑤ --expect-proposal 值非法
    for (const value of ['', 'a/b']) {
      const r = fx.cli(['branch', 'integrate', 'p/a', '--expect-proposal', value, '--format', 'json']);
      expect(r.status, value).toBe(1);
      expect(r.stdout).toBe('');
      expect(r.stderr).toContain('Usage: openlogos branch');
    }
    // ①～⑤ 零改动
    expect(fx.state()).toEqual(before);

    // ⑥ 配置了 branch_sync.base_branch，来源仍取参数原文
    const r6 = integrate(fx, ['p/a']);
    expect(r6.status).toBe(0);
    expect(r6.data!.source).toEqual({ ref: 'p/a', commit: fx.git(['rev-parse', 'p/a']) });
    expect(r6.data!.target.branch).toBe(RELEASE);
  }, 60_000);
});

describe('S44 branch integrate：引入的已归档提案', () => {
  it('UT-S44-30: 引入集合按来源独有历史中的归档事件计算', () => {
    expect(proposalNameOfArchiveDir('20261202-1000-y')).toBe('y');
    expect(proposalNameOfArchiveDir('legacy-z')).toBe('legacy-z');

    // 第一组：A 已归档 x；B 引入 x（A 已有，不计）、y、legacy-z；w 只有未跟踪文件
    const g1 = new Fixture();
    branchFrom(g1, 'A', 'main');
    const A1 = archive(g1, '20261201-0900-x');
    branchFrom(g1, 'B', 'main');
    archive(g1, '20261201-0900-x');
    archive(g1, '20261202-1000-y');
    const B1 = archive(g1, 'legacy-z');
    g1.put(`${ARCHIVE}/20261203-1100-w/proposal.md`, 'untracked\n');
    expect(computeIntroducedProposals(g1.root, A1, B1)).toEqual(['legacy-z', 'y']);

    // 第二组：O 含 h；A 清理了 h 的归档，B 保留并新归档 b——h 不计入
    const g2 = new Fixture();
    archive(g2, '20261101-0800-h');
    branchFrom(g2, 'A', 'main');
    g2.remove(`${ARCHIVE}/20261101-0800-h`);
    const A2 = g2.commit('clean h');
    branchFrom(g2, 'B', 'main');
    const B2 = archive(g2, '20261204-1200-b');
    expect(computeIntroducedProposals(g2.root, A2, B2)).toEqual(['b']);

    // 第三组：A 停在 O；B 先归档 h2（连同业务文件），再删掉 h2 的归档目录，最后归档 yi——h2 照样计入
    const g3 = new Fixture();
    const A3 = g3.head();
    branchFrom(g3, 'B', 'main');
    g3.put('src/h2.ts', 'h2\n');
    archive(g3, '20261202-1000-h2');
    g3.remove(`${ARCHIVE}/20261202-1000-h2`);
    g3.commit('clean h2');
    const B3 = archive(g3, '20261204-1300-yi');
    expect(computeIntroducedProposals(g3.root, A3, B3)).toEqual(['h2', 'yi']);

    // 第四组：侧支归档 h3 后清理归档目录，乙分支以双亲合并接入后再归档——h3 照样计入（--full-history）
    const g4 = new Fixture();
    const A4 = g4.head();
    branchFrom(g4, 'side', 'main');
    g4.put('src/h3.ts', 'h3\n');
    archive(g4, '20261201-0900-h3');
    g4.remove(`${ARCHIVE}/20261201-0900-h3`);
    g4.commit('clean h3');
    branchFrom(g4, 'B', 'main');
    g4.put('y.txt', 'y\n');
    g4.commit('y');
    g4.git(['merge', '-q', '--no-ff', '-m', 'merge side', 'side']);
    const B4 = archive(g4, '20261202-0900-yi');
    expect(computeIntroducedProposals(g4.root, A4, B4)).toEqual(['h3', 'yi']);

    // 第五组：h4 的归档文件首次写入合并提交（两个父提交都没有）——h4 照样计入（--diff-merges=combined）
    const g5 = new Fixture();
    const A5 = g5.head();
    branchFrom(g5, 'side', 'main');
    g5.put('src/h4.ts', 'h4\n');
    g5.commit('h4 code');
    branchFrom(g5, 'B', 'main');
    g5.put('y.txt', 'y\n');
    g5.commit('y');
    g5.git(['merge', '-q', '--no-ff', '--no-commit', 'side']);
    g5.put(`${ARCHIVE}/20261201-1000-h4/proposal.md`, '# h4\n');
    g5.commit('merge side with h4 archive');
    const B5 = archive(g5, '20261202-0900-yi');
    expect(computeIntroducedProposals(g5.root, A5, B5)).toEqual(['h4', 'yi']);
  }, 60_000);
});

describe('S44 branch integrate：生成文件与登记表', () => {
  it('UT-S44-35: 处置清单的三方处置——两边都改取目标，只有来源改的照常合入', () => {
    const fx = new Fixture({ registry: MULTI_REGISTRY });
    const team = `${VERIFY}/team-acceptance-report.md`;
    const core = `${VERIFY}/core-acceptance-report.md`;
    releaseWithOwnCommit(fx, f => {
      f.put(REPORT, '# Acceptance Report\n\nREL\n');
      f.put(LEDGER, '{"id":"UT-REL-01","status":"pass"}\n');
      f.put(team, '# team\n\nREL\n');
    });
    proposalBranch(fx, 'p/a', '20261206-0900-a', f => {
      f.put(REPORT, '# Acceptance Report\n\nSRC\n');
      f.put(LEDGER, '{"id":"UT-SRC-01","status":"pass"}\n');
      f.put(core, '# core\n\nSRC\n');
      f.put(team, '# team\n\nSRC\n');
    });
    const r = integrate(fx, ['p/a']);
    expect(r.status).toBe(0);
    expect(r.data!.result).toBe('integrated');
    expect(r.data!.fast_forward).toBe(false);
    // ①④ 两边都改且不同：取目标版本，逐字节一致、无冲突标记
    expect(parentCount(fx)).toBe(2); // 非快进：HEAD 是合并提交
    expect(fx.read(REPORT)).toBe('# Acceptance Report\n\nREL\n');
    expect(fx.read(LEDGER)).toBe('{"id":"UT-REL-01","status":"pass"}\n');
    expect(fx.read(team)).toBe('# team\n\nREL\n');
    // ② 只有来源新增的模块报告照常带入
    expect(fx.read(core)).toBe('# core\n\nSRC\n');
    expect(r.data!.kept).toEqual([
      { path: REPORT, action: 'kept-target' },
      { path: team, action: 'kept-target' },
      { path: LEDGER, action: 'kept-target' },
    ].sort((x, y) => (x.path < y.path ? -1 : 1)));
    expect(fx.git(['status', '--porcelain'])).toBe('');

    // ③ 只有目标改了 R；⑥ 两边把 T 改成相同内容：都不计入 kept
    const f3 = new Fixture();
    releaseWithOwnCommit(f3, f => { f.put(REPORT, '# Acceptance Report\n\nREL\n'); f.put(LEDGER, '{"same":1}\n'); });
    proposalBranch(f3, 'p/a', '20261206-0900-a', f => { f.put('docs/a.md', 'a\n'); f.put(LEDGER, '{"same":1}\n'); });
    const r3 = integrate(f3, ['p/a']);
    expect(r3.data!.result).toBe('integrated');
    expect(f3.read(REPORT)).toBe('# Acceptance Report\n\nREL\n');
    expect(r3.data!.kept).toEqual([]);

    // ⑤ 目标删除 R、来源修改 R：删除
    const f5 = new Fixture();
    releaseWithOwnCommit(f5, f => f.remove(REPORT));
    proposalBranch(f5, 'p/a', '20261206-0900-a', f => f.put(REPORT, '# Acceptance Report\n\nSRC\n'));
    const r5 = integrate(f5, ['p/a']);
    expect(r5.data!.result).toBe('integrated');
    expect(f5.exists(REPORT)).toBe(false);
    expect(r5.data!.kept).toEqual([{ path: REPORT, action: 'deleted' }]);
    expect(f5.git(['status', '--porcelain'])).toBe('');
  }, 60_000);

  it('UT-S44-36: 登记表合并方向与同号冲突', () => {
    const reg = (counter: number, scenarios: Array<{ id: string; name: string }>): string => stringifyYaml({
      project: { name: 'x' }, scenario_counter: { next_id: counter }, scenarios, resource_index: [],
    });
    const S01 = { id: 'S01', name: 'init' };
    // ① 目标已合入甲（S46，计数器 47），来源乙新增 S47（计数器 48）
    const fx = new Fixture({ registry: reg(46, [S01]) });
    fx.commit('registry');
    releaseWithOwnCommit(fx, f => f.put(REGISTRY, reg(47, [S01, { id: 'S46', name: 'jia' }])));
    proposalBranch(fx, 'p/b', '20261206-0910-b', f => f.put(REGISTRY, reg(48, [S01, { id: 'S47', name: 'yi' }])));
    const r = integrate(fx, ['p/b']);
    expect(r.status).toBe(0);
    expect(r.data!.registry.status).toBe('merged');
    const merged = parseYaml(fx.read(REGISTRY)) as Record<string, any>;
    expect(merged.scenarios.map((s: { id: string }) => s.id)).toEqual(['S01', 'S46', 'S47']);
    expect(merged.scenario_counter.next_id).toBe(48);
    expect(r.data!.registry.counters).toEqual([expect.objectContaining({ name: 'scenario_counter', ours: 47, theirs: 48, merged: 48, both_advanced: true })]);

    // ② 甲、乙都新增了 S46 而名称不同
    const f2 = new Fixture({ registry: reg(46, [S01]) });
    f2.commit('registry');
    releaseWithOwnCommit(f2, f => f.put(REGISTRY, reg(47, [S01, { id: 'S46', name: 'jia' }])));
    proposalBranch(f2, 'p/b', '20261206-0910-b', f => f.put(REGISTRY, reg(47, [S01, { id: 'S46', name: 'yi' }])));
    const r2 = integrate(f2, ['p/b']);
    expect(r2.status).toBe(2);
    expect(r2.data!.result).toBe('conflicts');
    expect(r2.data!.registry.status).toBe('conflict');
    expect(r2.data!.registry.conflicts).toEqual([{ field: 'scenarios', key: 'S46', kind: 'both-added-different' }]);
    expect(r2.data!.conflicts).toContainEqual({ path: REGISTRY, category: 'registry', reason: 'registry-entry-conflict' });
    expect(r2.data!.diagnostics.map((d: { code: string }) => d.code)).toContain('counter_both_advanced');
    expect(r2.data!.commit).toBeNull();
  }, 60_000);
});

/** 目标与来源改了同一份规格的同一处；目标有未归档提案 t，带未跟踪的 VERIFY_PASS。 */
function conflictFixture(): Fixture {
  const fx = new Fixture();
  fx.put(SPEC_DOC, 'shared\n');
  fx.commit('spec');
  releaseWithOwnCommit(fx, f => { f.put(SPEC_DOC, 'REL\n'); f.put('logos/changes/t/proposal.md', '# t\n'); });
  proposalBranch(fx, 'p/a', '20261206-0900-a', f => f.put(SPEC_DOC, 'SRC\n'));
  fx.put(MARKER_T, 'pass\n');
  return fx;
}

describe('S44 branch integrate：冲突、中止与快进', () => {
  it('UT-S44-37: 仍有冲突时保留现场并清除标记', () => {
    const fx = conflictFixture();
    const r = integrate(fx, ['p/a']);
    expect(r.status).toBe(2);
    expect(r.data!.result).toBe('conflicts');
    expect(r.data!.aborted).toBe(false);
    expect(r.data!.commit).toBeNull();
    expect(r.data!.conflicts).toEqual([{ path: SPEC_DOC, category: 'spec', reason: 'git-conflict' }]);
    expect(fx.merging()).toBe(true);
    expect(fx.exists(MARKER_T)).toBe(false);
    expect(r.data!.markers_cleared).toEqual([{ slug: 't', markers: ['VERIFY_PASS'] }]);
    expect(lockFree(fx)).toBe(true);
  }, 60_000);

  it('UT-S44-38: 按请求中止合并——回到合入前、标记逐字节保留；中止失败报 step=abort', async () => {
    // 规格冲突
    const fx = conflictFixture();
    const before = fx.state();
    const plain = integrate(conflictFixture(), ['p/a']);
    const r = integrate(fx, ['p/a', '--abort-on-conflict']);
    expect(r.status).toBe(2);
    expect(r.data!.result).toBe('conflicts');
    expect(r.data!.aborted).toBe(true);
    expect(r.data!.conflicts).toEqual(plain.data!.conflicts);
    expect(r.data!.markers_cleared).toEqual([]);
    expect(fx.merging()).toBe(false);
    expect(fx.head()).toBe(r.data!.target.head_before);
    expect(fx.state()).toEqual(before); // 含未跟踪 VERIFY_PASS 的字节
    expect(lockFree(fx)).toBe(true);

    // 只有登记表同号冲突
    const reg = (name: string): string => stringifyYaml({ project: { name: 'x' }, scenarios: [{ id: 'S46', name }], resource_index: [] });
    const f2 = new Fixture({ registry: stringifyYaml({ project: { name: 'x' }, scenarios: [], resource_index: [] }) });
    releaseWithOwnCommit(f2, f => f.put(REGISTRY, reg('jia')));
    proposalBranch(f2, 'p/b', '20261206-0910-b', f => f.put(REGISTRY, reg('yi')));
    const before2 = f2.state();
    const r2 = integrate(f2, ['p/b', '--abort-on-conflict']);
    expect(r2.status).toBe(2);
    expect(r2.data!.aborted).toBe(true);
    expect(r2.data!.conflicts).toEqual([{ path: REGISTRY, category: 'registry', reason: 'registry-entry-conflict' }]);
    expect(f2.state()).toEqual(before2);

    // 中止失败
    const f3 = conflictFixture();
    const r3 = await integrateInProcess(f3, 'p/a', true, {
      git: args => (args.includes('--abort') ? { ok: false, stdout: '', stderr: 'fatal: injected abort failure' } : undefined),
    });
    expect(r3.exit).toBe(1);
    expect(r3.error!.code).toBe('BRANCH_SYNC_FAILED');
    expect(r3.error!.details).toEqual({ step: 'abort', restored: false });
    expect(r3.error!.message).toContain('git merge --abort');
    expect(f3.exists(MARKER_T)).toBe(true);
    expect(lockFree(f3)).toBe(true);
  }, 60_000);

  it('UT-S44-39: 目标是来源的祖先即快进，包括目标带被跟踪的旧标记、来源已归档该提案', () => {
    // ① 目标与 main 相同
    const fx = new Fixture();
    branchFrom(fx, RELEASE, 'main');
    const tip = proposalBranch(fx, 'p/a', '20261206-0900-a', f => f.put('docs/a.md', 'a\n'));
    const r = integrate(fx, ['p/a']);
    expect(r.status).toBe(0);
    expect(r.data!.result).toBe('integrated');
    expect(r.data!.fast_forward).toBe(true);
    expect(r.data!.commit).toBe(tip);
    expect(fx.head()).toBe(tip);
    expect(r.data!.kept).toEqual([]);
    expect(r.data!.introduced_proposals).toEqual(['a']);
    expect(parentCount(fx)).toBe(1);

    // ② 目标有活跃提案甲与被跟踪的 VERIFY_PASS；来源在其后归档了甲（原活跃目录移入 archive/）
    const f2 = new Fixture();
    f2.put('logos/changes/jia/proposal.md', '# jia\n');
    f2.put('logos/changes/jia/VERIFY_PASS', 'pass\n');
    f2.commit('active jia');
    branchFrom(f2, RELEASE, 'main');
    branchFrom(f2, 'p/jia', 'main');
    f2.git(['mv', 'logos/changes/jia', `${ARCHIVE}/20261206-0900-jia`]);
    const tip2 = f2.commit('archive jia');
    f2.git(['checkout', '-q', RELEASE]);
    const r2 = integrate(f2, ['p/jia']);
    expect(r2.status).toBe(0);
    expect(r2.data!.fast_forward).toBe(true);
    expect(r2.data!.commit).toBe(tip2);
    expect(f2.head()).toBe(tip2);
    expect(f2.exists('logos/changes/jia/VERIFY_PASS')).toBe(false);
    expect(f2.git(['status', '--porcelain'])).toBe('');

    // ③ 快进时不处置清单：带换行属性的验收报告保持 git 正常签出的字节（code-r1 F4）
    const f3 = new Fixture();
    f3.put('.gitattributes', `${REPORT} text eol=crlf\n`);
    f3.commit('attributes');
    branchFrom(f3, RELEASE, 'main');
    const report = '# Acceptance Report\n\nSRC\n';
    const tip3 = proposalBranch(f3, 'p/a', '20261206-0900-a', f => f.put(REPORT, report));
    const r3 = integrate(f3, ['p/a']);
    expect(r3.status).toBe(0);
    expect(r3.data!.fast_forward).toBe(true);
    expect(f3.head()).toBe(tip3);
    expect(f3.blob('HEAD', REPORT).toString('utf8')).toBe(report); // 提交中为规范化的 LF
    expect(f3.bytes(REPORT).toString('utf8')).toBe(report.replace(/\n/g, '\r\n')); // 工作区为正常签出的 CRLF
    expect(f3.git(['status', '--porcelain'])).toBe('');
  }, 60_000);

  it('UT-S44-40: 前置条件、锁、占用与中途失败沿用同步口径', async () => {
    const base = (): Fixture => {
      const fx = new Fixture();
      releaseWithOwnCommit(fx, f => f.put('docs/rel.md', 'rel\n'));
      proposalBranch(fx, 'p/a', '20261206-0900-a', f => f.put('docs/new.md', 'new\n'));
      return fx;
    };
    const refused = (fx: Fixture, r: SyncResult | InProcessResult, code: string, before: ReturnType<Fixture['state']>): void => {
      expect((r as SyncResult).status ?? (r as InProcessResult).exit).toBe(1);
      expect(r.error!.code).toBe(code);
      expect(fx.merging()).toBe(false);
      expect(fx.state()).toEqual(before);
      expect(lockFree(fx)).toBe(true);
    };

    // ① 已跟踪文件有未提交改动
    const f1 = base();
    f1.put('docs/rel.md', 'dirty\n');
    refused(f1, integrate(f1, ['p/a']), 'BRANCH_WORKTREE_DIRTY', f1.state());

    // ② 进行中的合并
    const f2 = base();
    f2.put('docs/rel.md', 'x\n');
    f2.commit('x');
    branchFrom(f2, 'other', 'main');
    f2.put('docs/rel.md', 'y\n');
    f2.commit('y');
    f2.git(['checkout', '-q', RELEASE]);
    f2.tryGit(['merge', 'other']);
    const before2 = f2.state();
    const r2 = integrate(f2, ['p/a']);
    expect(r2.status).toBe(1);
    expect(r2.error!.code).toBe('BRANCH_OPERATION_IN_PROGRESS');
    expect(f2.state()).toEqual(before2);

    // ③ core 的基线提交记录损坏（持锁检查无法判定）
    const f3 = base();
    f3.put(`${VERIFY}/baseline-seed-runs/seed-core-0001/commit-journal.json`, '{"phase":"committing","run_id":"seed-core-0');
    refused(f3, integrate(f3, ['p/a']), 'baseline_commit_in_progress', f3.state());

    // ④ 来源新增的路径在工作区被未跟踪文件占用
    const f4 = base();
    f4.put('docs/new.md', 'local\n');
    const before4 = f4.state();
    const r4 = integrate(f4, ['p/a']);
    refused(f4, r4, 'BRANCH_UNTRACKED_COLLISION', before4);
    expect(r4.error!.details.paths).toEqual(['docs/new.md']);

    // ⑤ 登记表写回前自检失败
    const reg = (id: string): string => stringifyYaml({ project: { name: 'x' }, scenarios: [{ id: 'S01', name: 'init' }, { id, name: id }], resource_index: [] });
    const f5 = new Fixture({ registry: stringifyYaml({ project: { name: 'x' }, scenarios: [{ id: 'S01', name: 'init' }], resource_index: [] }) });
    releaseWithOwnCommit(f5, f => f.put(REGISTRY, reg('S50')));
    proposalBranch(f5, 'p/a', '20261206-0900-a', f => f.put(REGISTRY, reg('S51')));
    const before5 = f5.state();
    const r5 = await integrateInProcess(f5, 'p/a', false, { tamperRegistryText: () => 'project: [unclosed\n  - : :\n' });
    refused(f5, r5, 'BRANCH_SYNC_FAILED', before5);
    expect(r5.error!.details).toEqual({ step: 'registry', restored: true });

    // ⑥ 非快进、没有冲突，目标的未归档提案 t 带未跟踪 VERIFY_PASS，完成提交失败
    const f6 = base();
    f6.put('logos/changes/t/proposal.md', '# t\n');
    f6.commit('t');
    f6.put(MARKER_T, 'pass\n');
    const before6 = f6.state();
    const r6 = await integrateInProcess(f6, 'p/a', false, { beforeStep: step => { if (step === 'commit') throw new Error('injected commit failure'); } });
    expect(r6.exit).toBe(1);
    expect(r6.error!.code).toBe('BRANCH_SYNC_FAILED');
    expect(r6.error!.details).toEqual({ step: 'commit', restored: true });
    // restored 只保证 git 状态：HEAD、索引与已跟踪文件回到执行前；提交前已清除的未跟踪标记不恢复
    expect(f6.merging()).toBe(false);
    const after6 = f6.state();
    expect(after6.head).toBe(before6.head);
    expect(after6.index).toBe(before6.index);
    expect(after6.refs).toBe(before6.refs);
    const { [MARKER_T]: markerHash, ...trackedBefore } = before6.files;
    expect(markerHash).toBeDefined();
    expect(after6.files).toEqual(trackedBefore);
    expect(f6.exists(MARKER_T)).toBe(false);
    expect(lockFree(f6)).toBe(true);

    // ⑦ 取锁期间切换到同提交的另一分支（code-r1 F1）：目标身份变了，拒绝，两个分支都不前移
    const f7 = new Fixture();
    branchFrom(f7, RELEASE, 'main');
    proposalBranch(f7, 'p/a', '20261206-0900-a', f => f.put('docs/a.md', 'a\n'));
    const mainBefore = f7.git(['rev-parse', 'main']);
    const releaseBefore = f7.git(['rev-parse', RELEASE]);
    expect(mainBefore).toBe(releaseBefore);
    const r7 = await integrateInProcess(f7, 'p/a', false, { afterAcquireLocks: () => { f7.git(['checkout', '-q', 'main']); } });
    expect(r7.exit).toBe(1);
    expect(r7.error!.code).toBe('BRANCH_OPERATION_IN_PROGRESS');
    expect(f7.git(['rev-parse', 'main'])).toBe(mainBefore);
    expect(f7.git(['rev-parse', RELEASE])).toBe(releaseBefore);
    expect(f7.merging()).toBe(false);
    expect(lockFree(f7)).toBe(true);

    // ⑧ 合并（快进）启动后的读取失败（code-r1 F2）：走恢复路径，报 BRANCH_SYNC_FAILED，目标回到合入前
    const f8 = new Fixture();
    branchFrom(f8, RELEASE, 'main');
    proposalBranch(f8, 'p/a', '20261206-0900-a', f => f.put('docs/a.md', 'a\n'));
    const before8 = f8.state();
    const r8 = await integrateInProcess(f8, 'p/a', false, { afterMergeStarted: () => { throw new Error('injected read failure'); } });
    expect(r8.exit).toBe(1);
    expect(r8.error!.code).toBe('BRANCH_SYNC_FAILED');
    expect(r8.error!.details).toEqual({ step: 'replace', restored: true });
    expect(f8.merging()).toBe(false);
    expect(f8.state()).toEqual(before8);
    expect(lockFree(f8)).toBe(true);
    // 非快进同样恢复
    const f9 = base();
    const before9 = f9.state();
    const r9 = await integrateInProcess(f9, 'p/a', false, { afterMergeStarted: () => { throw new Error('injected read failure'); } });
    expect(r9.error!.code).toBe('BRANCH_SYNC_FAILED');
    expect(r9.error!.details).toEqual({ step: 'replace', restored: true });
    expect(f9.merging()).toBe(false);
    expect(f9.state()).toEqual(before9);

    // ⑩ 非快进合并已启动（冲突，git 返回非零）后，第一次状态探测读取失败（code-r2 F2）：按已启动处理，恢复并如实报告
    const probeFailsOnce = (): BranchIntegrateHooks => {
      let failed = false;
      return { git: args => {
        if (!failed && args.includes('--git-path')) { failed = true; return { ok: false, stdout: '', stderr: 'fatal: injected probe failure' }; }
        return undefined;
      } };
    };
    const f10 = conflictFixture();
    const before10 = f10.state();
    const r10 = await integrateInProcess(f10, 'p/a', false, probeFailsOnce());
    expect(r10.exit).toBe(1);
    expect(r10.error!.code).toBe('BRANCH_SYNC_FAILED');
    expect(r10.error!.details).toEqual({ step: 'replace', restored: true });
    expect(f10.merging()).toBe(false);
    expect(f10.state()).toEqual(before10); // 含未跟踪 VERIFY_PASS：失败发生在清除标记之前
    expect(lockFree(f10)).toBe(true);

    // ⑪ 状态始终读不到：恢复动作照常执行，但无法确认，restored 如实为 false
    const f11 = conflictFixture();
    const r11 = await integrateInProcess(f11, 'p/a', false, {
      git: args => (args.includes('--git-path') ? { ok: false, stdout: '', stderr: 'fatal: injected probe failure' } : undefined),
    });
    expect(r11.error!.code).toBe('BRANCH_SYNC_FAILED');
    expect(r11.error!.details).toEqual({ step: 'replace', restored: false });
    expect(f11.merging()).toBe(false); // 实际已由 merge --abort 恢复
    expect(lockFree(f11)).toBe(true);

    // ⑫ 非快进合并确实未启动（git 拒绝且没有合并现场）：BRANCH_SYNC_MERGE_FAILED，零改动
    const f12 = base();
    const before12 = f12.state();
    const r12 = await integrateInProcess(f12, 'p/a', false, {
      git: args => (args.includes('--no-commit') ? { ok: false, stdout: '', stderr: 'fatal: injected merge refusal' } : undefined),
    });
    expect(r12.exit).toBe(1);
    expect(r12.error!.code).toBe('BRANCH_SYNC_MERGE_FAILED');
    expect(r12.error!.message).toContain('injected merge refusal');
    expect(f12.state()).toEqual(before12);
    expect(lockFree(f12)).toBe(true);
  }, 150_000);
});

describe('S44 branch integrate：既有命令不变', () => {
  it('UT-S44-42: branch sync / status 的 JSON 字段不变；用法提示列出 integrate', () => {
    const SYNC_FIELDS = ['result', 'branch', 'base', 'merge_base', 'head_before', 'head_after', 'fast_forward', 'replaced', 'registry',
      'remaining_conflicts', 'invalidated_markers', 'diagnostics'].sort();
    const fx = new Fixture();
    fx.diverge(f => f.put(REPORT, '# Acceptance Report\n\nA\n'), f => f.put(REPORT, '# Acceptance Report\n\nB\n'));
    const synced = fx.sync();
    expect(synced.status).toBe(0);
    expect(synced.envelope!.command).toBe('branch sync');
    expect(Object.keys(synced.data!).sort()).toEqual(SYNC_FIELDS);
    const status = fx.cli(['branch', 'status', '--base', 'main', '--format', 'json']);
    expect(status.status).toBe(0);
    const env = JSON.parse(status.stdout) as Record<string, any>;
    expect(env.command).toBe('branch status');
    expect(Object.keys(env.data).sort()).toEqual(['ahead', 'base', 'behind', 'branch', 'head', 'merge_base', 'up_to_date']);

    const noAction = fx.cli(['branch']);
    expect(noAction.status).toBe(1);
    expect(noAction.stderr).toContain('Usage: openlogos branch <sync|status|integrate>');

    // integrate 的信封字段集合（本片可观察的部分）
    const fi = new Fixture();
    branchFrom(fi, RELEASE, 'main');
    proposalBranch(fi, 'p/a', '20261206-0900-a', f => f.put('docs/a.md', 'a\n'));
    const ri = integrate(fi, ['p/a', '--expect-proposal', 'a', '--expect-proposal', 'a']);
    expect(ri.envelope!.command).toBe('branch integrate');
    expect(Object.keys(ri.data!).sort()).toEqual(INTEGRATE_FIELDS);
    expect(ri.data!.expected_proposals).toEqual(['a']);
    expect(JSON.stringify(ri.data)).not.toContain('head_after');
    expect(JSON.stringify(ri.data)).not.toContain('remaining_conflicts');
  }, 60_000);
});

/* ───────────── 切片 2：来源检查与名单核对（UT-S44-31～34、41，ST-S44-06～09） ───────────── */

const REL_FILES = (fx: Fixture): { head: string; index: string; files: Record<string, string> } => {
  const st = fx.state();
  return { head: st.head, index: st.index, files: st.files };
};

/** 来源检查拒绝：退出码 1、错误码与原因，零改动、未取锁、未发起合并。 */
function expectNotIntegrable(fx: Fixture, r: SyncResult, reason: string, before: ReturnType<Fixture['state']>): Record<string, any> {
  expect(r.status, JSON.stringify(r.error)).toBe(1);
  expect(r.error!.code).toBe('BRANCH_SOURCE_NOT_INTEGRABLE');
  expect(r.error!.details.reason).toBe(reason);
  expect(fx.merging()).toBe(false);
  expect(fx.state()).toEqual(before);
  expect(lockFree(fx)).toBe(true);
  expect(fx.exists(`${VERIFY}/baseline-seed-runs`)).toBe(false);
  return r.error!.details;
}

/** 乙曾同步过含甲的旧版本分支：p/yi 的历史中含甲的归档。结束时检出 release（从 main 新拉出，不含甲）。 */
function yiCarryingJia(fx: Fixture): void {
  proposalBranch(fx, 'p/jia', '20261206-0900-甲', f => f.put('docs/jia.md', 'jia\n'), 'main');
  branchFrom(fx, 'old-release', 'main');
  fx.git(['merge', '-q', '--ff-only', 'p/jia']);
  branchFrom(fx, 'p/yi', 'main');
  fx.put('docs/yi.md', 'yi\n');
  fx.commit('yi change');
  fx.git(['merge', '-q', '--no-ff', '-m', 'sync old release', 'old-release']);
  archive(fx, '20261206-0910-乙');
  branchFrom(fx, RELEASE, 'main');
}

describe('S44 branch integrate：来源检查', () => {
  it('UT-S44-31: 来源含未归档提案、或没有引入已归档提案时拒绝', () => {
    const fx = new Fixture();
    branchFrom(fx, RELEASE, 'main');
    proposalBranch(fx, 'p/jia', '20261206-0900-x', f => { f.put('logos/changes/甲/proposal.md', '# 甲\n'); f.put('docs/a.md', 'a\n'); });
    branchFrom(fx, 'p/yi', 'main');
    fx.put('cli/src/x.ts', 'x\n');
    fx.commit('code only');
    fx.git(['checkout', '-q', RELEASE]);
    const before = fx.state();
    expect(expectNotIntegrable(fx, integrate(fx, ['p/jia']), 'active-proposal', before).proposals).toEqual(['甲']);
    expectNotIntegrable(fx, integrate(fx, ['p/yi']), 'no-archived-proposal', before);
  }, 60_000);

  it('UT-S44-32: 名单核对——多出、缺少、目标已归档计为已满足，引入集合按归档事件计算', () => {
    // ① 夹带甲；③ 同时多出与缺少时先报多出
    const f1 = new Fixture();
    yiCarryingJia(f1);
    let before = f1.state();
    expect(expectNotIntegrable(f1, integrate(f1, ['p/yi', '--expect-proposal', '乙']), 'unexpected-proposal', before).proposals).toEqual(['甲']);
    expect(expectNotIntegrable(f1, integrate(f1, ['p/yi', '--expect-proposal', '乙', '--expect-proposal', '乙-fix']), 'unexpected-proposal', before).proposals).toEqual(['甲']);

    // ② 缺少修正提案；⑤ 名单去重
    const f2 = new Fixture();
    branchFrom(f2, RELEASE, 'main');
    proposalBranch(f2, 'p/yi', '20261206-0910-乙', f => f.put('docs/yi.md', 'yi\n'));
    before = f2.state();
    expect(expectNotIntegrable(f2, integrate(f2, ['p/yi', '--expect-proposal', '乙', '--expect-proposal', '乙-fix']), 'missing-expected-proposal', before).proposals).toEqual(['乙-fix']);
    const r5 = integrate(f2, ['p/yi', '--expect-proposal', '乙', '--expect-proposal', '乙']);
    expect(r5.status).toBe(0);
    expect(r5.data!.expected_proposals).toEqual(['乙']);
    expect(r5.data!.introduced_proposals).toEqual(['乙']);

    // ④ 目标已含乙的归档，来源只新引入乙-fix
    const f4 = new Fixture();
    branchFrom(f4, RELEASE, 'main');
    proposalBranch(f4, 'p/yi', '20261206-0910-乙', f => f.put('docs/yi.md', 'yi\n'));
    f4.git(['merge', '-q', '--ff-only', 'p/yi']);
    f4.put('docs/rel.md', 'rel\n');
    f4.commit('release own');
    f4.git(['checkout', '-q', 'p/yi']);
    archive(f4, '20261206-1000-乙-fix');
    f4.git(['checkout', '-q', RELEASE]);
    const r4 = integrate(f4, ['p/yi', '--expect-proposal', '乙', '--expect-proposal', '乙-fix']);
    expect(r4.status).toBe(0);
    expect(r4.data!.result).toBe('integrated');
    expect(r4.data!.expected_proposals).toEqual(['乙', '乙-fix']);
    expect(r4.data!.introduced_proposals).toEqual(['乙-fix']);

    // ⑥ O 含 h 的归档；目标清理了它，来源保留并新归档乙
    const f6 = new Fixture();
    archive(f6, '20261101-0800-h');
    branchFrom(f6, RELEASE, 'main');
    f6.remove(`${ARCHIVE}/20261101-0800-h`);
    f6.commit('clean h');
    proposalBranch(f6, 'p/yi', '20261206-0910-乙', f => f.put('docs/yi.md', 'yi\n'));
    const r6 = integrate(f6, ['p/yi', '--expect-proposal', '乙']);
    expect(r6.status).toBe(0);
    expect(r6.data!.introduced_proposals).toEqual(['乙']);
    expect(f6.exists(`${ARCHIVE}/20261101-0800-h`)).toBe(false);

    // ⑦ 目标历史中归档过乙后又清理；来源只新引入乙-fix
    const f7 = new Fixture();
    branchFrom(f7, RELEASE, 'main');
    proposalBranch(f7, 'p/yi', '20261206-0910-乙', f => f.put('docs/yi.md', 'yi\n'));
    f7.git(['merge', '-q', '--ff-only', 'p/yi']);
    f7.remove(`${ARCHIVE}/20261206-0910-乙`);
    f7.commit('clean yi archive');
    f7.git(['checkout', '-q', 'p/yi']);
    archive(f7, '20261206-1000-乙-fix');
    f7.git(['checkout', '-q', RELEASE]);
    const r7 = integrate(f7, ['p/yi', '--expect-proposal', '乙', '--expect-proposal', '乙-fix']);
    expect(r7.status).toBe(0);
    expect(r7.data!.result).toBe('integrated');
    expect(r7.data!.introduced_proposals).toEqual(['乙-fix']);

    // ⑧ 来源合入已归档的 h2 后清理其归档，再归档乙
    const f8 = new Fixture();
    branchFrom(f8, RELEASE, 'main');
    branchFrom(f8, 'p/yi', 'main');
    f8.put('src/h2.ts', 'h2\n');
    archive(f8, '20261202-1000-h2');
    f8.remove(`${ARCHIVE}/20261202-1000-h2`);
    f8.commit('clean h2');
    archive(f8, '20261206-0910-乙');
    f8.git(['checkout', '-q', RELEASE]);
    before = f8.state();
    expect(expectNotIntegrable(f8, integrate(f8, ['p/yi', '--expect-proposal', '乙']), 'unexpected-proposal', before).proposals).toEqual(['h2']);
    expect(f8.exists('src/h2.ts')).toBe(false);

    // ⑨ 侧支归档 h3 后清理，乙以双亲合并接入
    const f9 = new Fixture();
    branchFrom(f9, RELEASE, 'main');
    branchFrom(f9, 'p/h3', 'main');
    f9.put('src/h3.ts', 'h3\n');
    archive(f9, '20261201-0900-h3');
    f9.remove(`${ARCHIVE}/20261201-0900-h3`);
    f9.commit('clean h3');
    branchFrom(f9, 'p/yi', 'main');
    f9.put('docs/yi.md', 'yi\n');
    f9.commit('yi');
    f9.git(['merge', '-q', '--no-ff', '-m', 'merge h3', 'p/h3']);
    archive(f9, '20261206-0910-乙');
    f9.git(['checkout', '-q', RELEASE]);
    before = f9.state();
    expect(expectNotIntegrable(f9, integrate(f9, ['p/yi', '--expect-proposal', '乙']), 'unexpected-proposal', before).proposals).toEqual(['h3']);
    expect(f9.exists('src/h3.ts')).toBe(false);

    // ⑩ h4 的归档首次写入合并提交
    const f10 = new Fixture();
    branchFrom(f10, RELEASE, 'main');
    branchFrom(f10, 'p/h4', 'main');
    f10.put('src/h4.ts', 'h4\n');
    f10.commit('h4 code');
    branchFrom(f10, 'p/yi', 'main');
    f10.put('docs/yi.md', 'yi\n');
    f10.commit('yi');
    f10.git(['merge', '-q', '--no-ff', '--no-commit', 'p/h4']);
    f10.put(`${ARCHIVE}/20261201-1000-h4/proposal.md`, '# h4\n');
    f10.commit('merge h4 with archive');
    archive(f10, '20261206-0910-乙');
    f10.git(['checkout', '-q', RELEASE]);
    before = f10.state();
    expect(expectNotIntegrable(f10, integrate(f10, ['p/yi', '--expect-proposal', '乙']), 'unexpected-proposal', before).proposals).toEqual(['h4']);
    expect(f10.exists('src/h4.ts')).toBe(false);

    // ⑪ 合法提案名含双引号：git 默认会对这类路径加引号转义，解析须用 NUL 分隔的原始路径（code-r1 F3）
    const f11 = new Fixture();
    branchFrom(f11, RELEASE, 'main');
    branchFrom(f11, 'p/yi', 'main');
    f11.put('src/q.ts', 'q\n');
    archive(f11, '20261205-0900-q"x');
    archive(f11, '20261206-0910-乙');
    f11.git(['checkout', '-q', RELEASE]);
    before = f11.state();
    expect(expectNotIntegrable(f11, integrate(f11, ['p/yi', '--expect-proposal', '乙']), 'unexpected-proposal', before).proposals).toEqual(['q"x']);
    expect(f11.exists('src/q.ts')).toBe(false);
  }, 120_000);

  it('UT-S44-33: 归档点固定在归档提交，之后的任何差异都拒绝', () => {
    const yiArchived = (): { fx: Fixture; b0: string } => {
      const fx = new Fixture();
      branchFrom(fx, RELEASE, 'main');
      fx.put('docs/rel.md', 'rel\n');
      fx.commit('release own');
      branchFrom(fx, 'p/yi', 'main');
      fx.put('docs/yi.md', 'yi\n');
      fx.commit('yi');
      const b0 = archive(fx, '20261206-0910-乙');
      return { fx, b0 };
    };
    // ① b1 改代码，b2 只改乙的归档文档
    const { fx: f1, b0: b01 } = yiArchived();
    f1.put('cli/src/x.ts', 'x\n');
    f1.commit('b1');
    f1.put(`${ARCHIVE}/20261206-0910-乙/proposal.md`, '# 乙（更正）\n');
    f1.commit('b2');
    f1.git(['checkout', '-q', RELEASE]);
    let before = f1.state();
    let d = expectNotIntegrable(f1, integrate(f1, ['p/yi', '--expect-proposal', '乙']), 'unverified-tail', before);
    expect(d.archive_point).toBe(b01);
    expect(d.paths).toEqual(expect.arrayContaining(['cli/src/x.ts', `${ARCHIVE}/20261206-0910-乙/proposal.md`]));

    // ② 归档后同步了版本分支（合并提交 m1）
    const { fx: f2, b0: b02 } = yiArchived();
    f2.git(['merge', '-q', '--no-ff', '-m', 'm1 sync release', RELEASE]);
    f2.git(['checkout', '-q', RELEASE]);
    before = f2.state();
    d = expectNotIntegrable(f2, integrate(f2, ['p/yi', '--expect-proposal', '乙']), 'unverified-tail', before);
    expect(d.archive_point).toBe(b02);

    // ③ 修正提案在 r0 归档，之后没有提交：受理；④ r0 之后又改了文件：归档点为 r0
    const { fx: f3 } = yiArchived();
    f3.put('cli/src/x.ts', 'fix\n');
    f3.commit('fix');
    const r0 = archive(f3, '20261206-1000-乙-fix');
    branchFrom(f3, 'p/yi-tail', 'p/yi');
    f3.put('docs/late.md', 'late\n');
    f3.commit('late');
    f3.git(['checkout', '-q', RELEASE]);
    before = f3.state();
    d = expectNotIntegrable(f3, integrate(f3, ['p/yi-tail', '--expect-proposal', '乙', '--expect-proposal', '乙-fix']), 'unverified-tail', before);
    expect(d.archive_point).toBe(r0);
    expect(d.paths).toEqual(['docs/late.md']);
    const ok = integrate(f3, ['p/yi', '--expect-proposal', '乙', '--expect-proposal', '乙-fix']);
    expect(ok.status).toBe(0);
    expect(ok.data!.result).toBe('integrated');
  }, 90_000);

  it('UT-S44-34: 已是最新路径的名单核对', () => {
    const merged = (): Fixture => {
      const fx = new Fixture();
      branchFrom(fx, RELEASE, 'main');
      proposalBranch(fx, 'p/yi', '20261206-0910-乙', f => f.put('docs/yi.md', 'yi\n'));
      fx.git(['merge', '-q', '--ff-only', 'p/yi']);
      return fx;
    };
    // ① 名单含目标没有的乙-fix；③ 不给名单
    const f1 = merged();
    const before = f1.state();
    const r1 = integrate(f1, ['p/yi', '--expect-proposal', '乙', '--expect-proposal', '乙-fix']);
    expect(expectNotIntegrable(f1, r1, 'missing-expected-proposal', before).proposals).toEqual(['乙-fix']);
    const r3 = integrate(f1, ['p/yi']);
    expect(r3.status).toBe(0);
    expect(r3.data!.result).toBe('up-to-date');
    expect(f1.state()).toEqual(before);
    expect(lockFree(f1)).toBe(true);

    // ② 目标已含乙与乙-fix 的归档
    const f2 = merged();
    archive(f2, '20261206-1000-乙-fix');
    const before2 = f2.state();
    const r2 = integrate(f2, ['p/yi', '--expect-proposal', '乙', '--expect-proposal', '乙-fix']);
    expect(r2.status).toBe(0);
    expect(r2.data!.result).toBe('up-to-date');
    expect(r2.data!.commit).toBeNull();
    expect(f2.state()).toEqual(before2);
  }, 60_000);

  it('UT-S44-41: JSON 形态（C08 字段名）、退出码与中英文文本输出', () => {
    const fields = (data: Record<string, any>): void => {
      expect(Object.keys(data).sort()).toEqual(INTEGRATE_FIELDS);
      expect(JSON.stringify(data)).not.toMatch(/head_after|remaining_conflicts/);
      expect(data.result === 'conflicts').toBe(data.conflicts.length > 0);
    };
    // 非快进成功：commit 等于 HEAD 且不等于来源提交
    const fx = new Fixture();
    releaseWithOwnCommit(fx, f => f.put('docs/rel.md', 'rel\n'));
    proposalBranch(fx, 'p/a', '20261206-0900-a', f => f.put('docs/a.md', 'a\n'));
    const ok = integrate(fx, ['p/a']);
    expect(ok.status).toBe(0);
    expect(ok.envelope!.command).toBe('branch integrate');
    fields(ok.data!);
    expect(ok.data!.commit).toBe(fx.head());
    expect(ok.data!.commit).not.toBe(ok.data!.source.commit);
    // 已是最新
    const up = integrate(fx, ['p/a']);
    expect(up.status).toBe(0);
    fields(up.data!);
    expect(up.data!.result).toBe('up-to-date');
    for (const key of ['kept', 'introduced_proposals', 'markers_cleared', 'conflicts']) expect(up.data![key]).toEqual([]);
    expect(up.data!.commit).toBeNull();
    // 冲突（保留与中止）
    const kept = integrate(conflictFixture(), ['p/a']);
    expect(kept.status).toBe(2);
    fields(kept.data!);
    expect(kept.data!.commit).toBeNull();
    expect(kept.data!.conflicts[0]).toEqual({ path: SPEC_DOC, category: 'spec', reason: 'git-conflict' });
    const aborted = integrate(conflictFixture(), ['p/a', '--abort-on-conflict']);
    expect(aborted.status).toBe(2);
    fields(aborted.data!);
    expect(aborted.data!.aborted).toBe(true);
    // 来源检查拒绝：stderr 错误信封带 details.reason
    const bad = new Fixture();
    branchFrom(bad, RELEASE, 'main');
    branchFrom(bad, 'p/x', 'main');
    bad.put('cli/src/x.ts', 'x\n');
    bad.commit('code only');
    bad.git(['checkout', '-q', RELEASE]);
    const rej = integrate(bad, ['p/x']);
    expect(rej.status).toBe(1);
    expect(rej.stdout).toBe('');
    expect(rej.error!.details.reason).toBe('no-archived-proposal');

    // 文本模式：中英文各输出结果、来源与目标、引入的提案、剩余冲突，aborted 时说明已回到合入前
    const texts: Record<'zh' | 'en', string[]> = {
      zh: ['合入 p/a', '目标分支：release/1.0.0', '带进来的已归档提案：a', '已合入', '已按 --abort-on-conflict 中止合并', SPEC_DOC, '来源分支没有带进任何已归档提案'],
      en: ['Integrating p/a', 'Target branch: release/1.0.0', 'Archived proposals brought in: a', 'Integrated', 'the merge was aborted', SPEC_DOC, 'brings in no archived proposal'],
    };
    for (const locale of ['zh', 'en'] as const) {
      const t1 = new Fixture({ locale });
      releaseWithOwnCommit(t1, f => f.put('docs/rel.md', 'rel\n'));
      proposalBranch(t1, 'p/a', '20261206-0900-a', f => f.put('docs/a.md', 'a\n'));
      const okText = t1.cli(['branch', 'integrate', 'p/a']);
      expect(okText.status).toBe(0);
      const t2 = new Fixture({ locale });
      t2.put(SPEC_DOC, 'shared\n');
      t2.commit('spec');
      releaseWithOwnCommit(t2, f => f.put(SPEC_DOC, 'REL\n'));
      proposalBranch(t2, 'p/a', '20261206-0900-a', f => f.put(SPEC_DOC, 'SRC\n'));
      const abortText = t2.cli(['branch', 'integrate', 'p/a', '--abort-on-conflict']);
      expect(abortText.status).toBe(2);
      const t3 = new Fixture({ locale });
      branchFrom(t3, RELEASE, 'main');
      branchFrom(t3, 'p/x', 'main');
      t3.put('cli/src/x.ts', 'x\n');
      t3.commit('code only');
      t3.git(['checkout', '-q', RELEASE]);
      const rejText = t3.cli(['branch', 'integrate', 'p/x']);
      expect(rejText.status).toBe(1);
      expect(rejText.stderr).toContain('Error: [BRANCH_SOURCE_NOT_INTEGRABLE]');
      const all = okText.stdout + abortText.stdout + rejText.stderr;
      for (const phrase of texts[locale]) expect(all, `${locale}: ${phrase}`).toContain(phrase);
    }
  }, 120_000);
});

describe('S44 branch integrate：版本组装场景', () => {
  const reg = (counter: number, scenarios: Array<{ id: string; name: string }>): string => stringifyYaml({
    project: { name: 'x' },
    modules: [{ id: 'core', name: 'Core', lifecycle: 'launched' }, { id: 'team', name: 'Team', lifecycle: 'initial' }],
    scenario_counter: { next_id: counter }, scenarios, resource_index: [],
  });
  const S01 = { id: 'S01', name: 'init' };

  it('ST-S44-06: 版本组装全链路——逐个合入已归档的提案分支', () => {
    const fx = new Fixture({ registry: reg(46, [S01]) });
    fx.commit('registry');
    branchFrom(fx, RELEASE, 'main');
    proposalBranch(fx, 'p/jia', '20261206-0900-甲', f => {
      f.put(REGISTRY, reg(47, [S01, { id: 'S46', name: 'jia' }]));
      f.put('logos/resources/prd/core-jia.md', '# jia\n');
      f.put(REPORT, '# Acceptance Report\n\nJIA\n');
      f.put(LEDGER, '{"id":"UT-JIA-01","status":"pass"}\n');
    });
    proposalBranch(fx, 'p/yi', '20261206-0910-乙', f => {
      f.put(REGISTRY, reg(48, [S01, { id: 'S47', name: 'yi' }]));
      f.put(`${VERIFY}/core-acceptance-report.md`, '# core\n\nYI\n');
      f.put(REPORT, '# Acceptance Report\n\nYI\n');
      f.put(LEDGER, '{"id":"UT-YI-01","status":"pass"}\n');
    });
    const r1 = integrate(fx, ['p/jia', '--expect-proposal', '甲', '--abort-on-conflict']);
    expect(r1.status).toBe(0);
    expect(r1.data!).toMatchObject({ result: 'integrated', fast_forward: true, introduced_proposals: ['甲'] });
    const r2 = integrate(fx, ['p/yi', '--expect-proposal', '乙', '--abort-on-conflict']);
    expect(r2.status).toBe(0);
    expect(r2.data!).toMatchObject({ result: 'integrated', fast_forward: false, introduced_proposals: ['乙'] });
    expect(r2.data!.kept.map((k: { path: string }) => k.path)).toEqual(expect.arrayContaining([REPORT, LEDGER]));
    expect(r2.data!.registry.counters).toEqual([expect.objectContaining({ name: 'scenario_counter', merged: 48 })]);
    const merged = parseYaml(fx.read(REGISTRY)) as Record<string, any>;
    expect(merged.scenarios.map((s: { id: string }) => s.id)).toEqual(['S01', 'S46', 'S47']);
    expect(fx.read(REPORT)).toBe('# Acceptance Report\n\nJIA\n');
    expect(fx.read(LEDGER)).toBe('{"id":"UT-JIA-01","status":"pass"}\n');
    expect(fx.read(`${VERIFY}/core-acceptance-report.md`)).toBe('# core\n\nYI\n');
    expect(fx.git(['status', '--porcelain'])).toBe('');
  }, 90_000);

  it('ST-S44-07: 冲突退回、返修与再次合入', () => {
    const fx = new Fixture();
    fx.put(SPEC_DOC, 'shared\n');
    fx.commit('spec');
    branchFrom(fx, RELEASE, 'main');
    proposalBranch(fx, 'p/jia', '20261206-0900-甲', f => f.put(SPEC_DOC, 'JIA\n'));
    proposalBranch(fx, 'p/yi', '20261206-0910-乙', f => f.put(SPEC_DOC, 'YI\n'));
    expect(integrate(fx, ['p/jia', '--expect-proposal', '甲']).data!.result).toBe('integrated');
    const releaseHead = fx.head();

    // ① 冲突中止
    const r1 = integrate(fx, ['p/yi', '--expect-proposal', '乙', '--abort-on-conflict']);
    expect(r1.status).toBe(2);
    expect(r1.data!.aborted).toBe(true);
    expect(r1.data!.conflicts).toEqual([{ path: SPEC_DOC, category: 'spec', reason: 'git-conflict' }]);
    expect(fx.head()).toBe(releaseHead);

    // ② 在 p/yi 上同步版本分支、解决冲突并提交（不建修正提案）
    fx.git(['checkout', '-q', 'p/yi']);
    const sync = fx.sync(['--base', RELEASE]);
    expect(sync.status).toBe(2);
    fx.put(SPEC_DOC, 'JIA+YI\n');
    fx.git(['add', '-A']);
    fx.git(['-c', 'core.editor=true', 'commit', '-q', '--no-edit']);
    fx.git(['checkout', '-q', RELEASE]);

    // ③ 名单含乙-fix：缺少，零改动
    const before3 = fx.state();
    expect(expectNotIntegrable(fx, integrate(fx, ['p/yi', '--expect-proposal', '乙', '--expect-proposal', '乙-fix']), 'missing-expected-proposal', before3).proposals).toEqual(['乙-fix']);

    // ④ 提交修正提案的归档；⑤ 再次合入；⑥ 第三次为已是最新
    fx.git(['checkout', '-q', 'p/yi']);
    archive(fx, '20261206-1000-乙-fix');
    fx.git(['checkout', '-q', RELEASE]);
    const r5 = integrate(fx, ['p/yi', '--expect-proposal', '乙', '--expect-proposal', '乙-fix']);
    expect(r5.status).toBe(0);
    expect(r5.data!.result).toBe('integrated');
    expect(r5.data!.introduced_proposals).toEqual(['乙', '乙-fix']);
    expect(fx.exists(`${ARCHIVE}/20261206-0910-乙/proposal.md`)).toBe(true);
    expect(fx.exists(`${ARCHIVE}/20261206-1000-乙-fix/proposal.md`)).toBe(true);
    expect(fx.read(SPEC_DOC)).toBe('JIA+YI\n');
    const r6 = integrate(fx, ['p/yi', '--expect-proposal', '乙', '--expect-proposal', '乙-fix']);
    expect(r6.status).toBe(0);
    expect(r6.data!.result).toBe('up-to-date');
  }, 90_000);

  it('ST-S44-08: 移出提案后夹带拒绝、归档后改动拒绝、未归档提案拒绝', () => {
    const fx = new Fixture();
    yiCarryingJia(fx);
    // p/bing：归档后改代码，再改归档文档
    branchFrom(fx, 'p/bing', 'main');
    fx.put('docs/bing.md', 'bing\n');
    fx.commit('bing');
    const bing0 = archive(fx, '20261206-0920-丙');
    fx.put('cli/src/bing.ts', 'late\n');
    fx.commit('late code');
    fx.put(`${ARCHIVE}/20261206-0920-丙/proposal.md`, '# 丙（更正）\n');
    fx.commit('edit archive');
    // p/ding：含未归档提案目录
    proposalBranch(fx, 'p/ding', '20261206-0930-丁', f => f.put('logos/changes/戊/proposal.md', '# 戊\n'));
    fx.git(['checkout', '-q', RELEASE]);
    const before = fx.state();
    expect(expectNotIntegrable(fx, integrate(fx, ['p/yi', '--expect-proposal', '乙']), 'unexpected-proposal', before).proposals).toEqual(['甲']);
    expect(expectNotIntegrable(fx, integrate(fx, ['p/bing', '--expect-proposal', '丙']), 'unverified-tail', before).archive_point).toBe(bing0);
    expect(expectNotIntegrable(fx, integrate(fx, ['p/ding']), 'active-proposal', before).proposals).toEqual(['戊']);
    expect(REL_FILES(fx)).toEqual({ head: before.head, index: before.index, files: before.files });
  }, 90_000);

  it('ST-S44-09: 目标已含原提案时，返修到达前后的同一请求连续三次', () => {
    const fx = new Fixture();
    branchFrom(fx, RELEASE, 'main');
    const b0 = proposalBranch(fx, 'p/yi', '20261206-0910-乙', f => f.put('docs/yi.md', 'yi\n'));
    fx.git(['merge', '-q', '--ff-only', 'p/yi']);
    fx.git(['checkout', '-q', 'p/yi']);
    const r0 = archive(fx, '20261206-1000-乙-fix');
    fx.git(['checkout', '-q', RELEASE]);
    fx.git(['branch', 'src', b0]);
    const args = ['src', '--expect-proposal', '乙', '--expect-proposal', '乙-fix'];

    // ① src 指向 b0
    const before = fx.state();
    expect(expectNotIntegrable(fx, integrate(fx, args), 'missing-expected-proposal', before).proposals).toEqual(['乙-fix']);
    // ② 只更新 src 到 r0
    fx.git(['branch', '-f', 'src', r0]);
    const r2 = integrate(fx, args);
    expect(r2.status).toBe(0);
    expect(r2.data!.result).toBe('integrated');
    expect(r2.data!.introduced_proposals).toEqual(['乙-fix']);
    expect(r2.data!.commit).toBe(fx.head());
    expect(fx.exists(`${ARCHIVE}/20261206-0910-乙/proposal.md`)).toBe(true);
    expect(fx.exists(`${ARCHIVE}/20261206-1000-乙-fix/proposal.md`)).toBe(true);
    const headAfter2 = fx.head();
    // ③ 不做任何改动再执行
    const r3 = integrate(fx, args);
    expect(r3.status).toBe(0);
    expect(r3.data!.result).toBe('up-to-date');
    expect(fx.head()).toBe(headAfter2);
  }, 90_000);
});
