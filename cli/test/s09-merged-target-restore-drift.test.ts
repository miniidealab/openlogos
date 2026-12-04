/**
 * merge --restore-drift 与写回前态安全（merged-target-protection，切片 slice-02-restore-drift-safe-apply）。
 *
 * 覆盖 UT-S09-557～UT-S09-561、UT-S09-566、UT-S09-567，对应功能规格 §2.123.3～§2.123.6、修改后的 §2.69.4.3
 * 第 6a～9a 步与 §2.69.4.5，场景 S09「合并目标漂移的拦截与自愈」EX-9.71～EX-9.74，`spec/cli-json-output.md`
 * 的 `drift-restored` 与 `MERGE_AMEND_DRIFT_CHANGED`。
 *
 * 夹具 MT：`mktemp -d` 下 `git init` 的隔离 launched 项目——frontier 夹具的四个首次 MODIFY 目标、一份根
 * `spec/demo.md`（MODIFY）与一份新建场景文档（CREATE）。CLI 用例以本仓构建的 CLI 真实子进程执行；需要时序接缝的
 * 用例在进程内调用 `checkMergedProposal` + `executeAmend`，接缝只经测试专用的 `AmendDeps` 注入。
 * 结果由 OpenLogos reporter 依 it 标题中的 ID 写入 logos/resources/verify/test-results.jsonl。
 */
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanupFixtureRoots, frontierFixture, invoke, put } from './frontier-fixture.js';
import { computeDeltaDigest } from '../src/lib/merge-baseline.js';
import { checkMergedProposal, executeAmend, readDriftChangedData, type AmendDeps } from '../src/lib/merge-amend.js';

// 每条用例驱动多次真实子进程（git、CLI merge / status），与 s09-merge-amend 同例只放宽本文件超时，断言不变。
vi.setConfig({ testTimeout: 60_000 });

afterAll(cleanupFixtureRoots);

const DEMO = 'spec/demo.md';
const TEST = 'logos/resources/test/core-S01-test-cases.md';
const CREATED = 'logos/resources/prd/3-technical-plan/2-scenario-implementation/core-S02-new.md';
const MARKERS = ['DEPLOY_DONE', 'SMOKE_FAIL', 'SMOKE_PASS', 'VERIFY_FAIL', 'VERIFY_PASS'];
const DEMO_BEFORE = '# Demo\n\n## 一、规则\n\n旧规则。\n';
const demoAfter = (version: string) => `# Demo\n\n## 一、规则\n\n${version}\n`;

type Fixture = ReturnType<typeof frontierFixture>;

const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');

function git(root: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}：${r.stderr}`);
  return r.stdout;
}

function commitAll(root: string, message: string): void {
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '--allow-empty', '-m', message]);
}

function deltaRel(f: Fixture, target: string): string {
  const rel = target.startsWith('logos/resources/') ? target.replace(/^logos\/resources\//, 'deltas/') : `deltas/${target}`;
  return `logos/changes/${f.slug}/${rel}`;
}

function writeDemoDelta(f: Fixture, version: string): void {
  put(f.root, deltaRel(f, DEMO), `## MODIFIED — 一、规则\n\n${version}\n`);
}

function writeTestDelta(f: Fixture, definition: string): void {
  put(f.root, deltaRel(f, TEST), `## MODIFIED — 一、判据\n\n| 用例ID | 验证目标 |\n|---|---|\n| UT-S01-01 | ${definition} |\n`);
}

function abs(f: Fixture, rel: string): string {
  return join(f.root, ...rel.split('/'));
}

function readRel(f: Fixture, rel: string): Buffer {
  return readFileSync(abs(f, rel));
}

function mergeJson(f: Fixture, extra: string[] = []) {
  const r = invoke(['merge', f.slug, ...extra, '--format', 'json'], f.root);
  const data = r.status === 0 ? JSON.parse(r.stdout).data : null;
  let error: { code: string; message: string; data?: Record<string, unknown> } | null = null;
  if (r.status !== 0) { try { error = JSON.parse(r.stderr.trim().split('\n').pop() ?? '').error; } catch { error = null; } }
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, data, error };
}

/** 合并后的夹具 MT；`commitAfterMerge: false` 时合并结果不进入暂存区与 HEAD。提案目录放入 VERIFY_PASS。 */
function mergedMt(opts: { commitAfterMerge?: boolean } = {}): Fixture {
  const f = frontierFixture();
  put(f.root, DEMO, DEMO_BEFORE);
  writeDemoDelta(f, '规则 v1。');
  put(f.root, deltaRel(f, CREATED), '## ADDED — 新场景\n\n第一版场景内容。\n');
  git(f.root, ['init', '-q']);
  git(f.root, ['config', 'user.email', 'fixture@example.com']);
  git(f.root, ['config', 'user.name', 'fixture']);
  git(f.root, ['config', 'commit.gpgsign', 'false']);
  // 场景文档（CREATE）不进入初始提交，使「未暂存、未提交」的夹具在暂存区与 HEAD 中都没有它
  commitAll(f.root, 'init');
  const r = mergeJson(f);
  expect(r.status, r.stderr).toBe(0);
  expect(r.data.result).toBe('merged');
  if (opts.commitAfterMerge !== false) commitAll(f.root, 'merge');
  writeFileSync(join(f.proposalDir, 'VERIFY_PASS'), 'VERIFY_PASS fixture\n');
  return f;
}

function specMerged(f: Fixture): Record<string, any> {
  return JSON.parse(readFileSync(join(f.proposalDir, 'SPEC_MERGED'), 'utf8'));
}

function rewriteSpecMerged(f: Fixture, mutate: (record: Record<string, any>) => void): void {
  const record = specMerged(f);
  mutate(record);
  writeFileSync(join(f.proposalDir, 'SPEC_MERGED'), `${JSON.stringify(record, null, 2)}\n`);
}

function snapshot(f: Fixture): Map<string, string> {
  const snap = new Map<string, string>();
  const walk = (dir: string, rel: string) => {
    for (const name of readdirSync(dir)) {
      const childAbs = join(dir, name);
      const childRel = rel ? `${rel}/${name}` : name;
      if (statSync(childAbs).isDirectory()) walk(childAbs, childRel);
      else snap.set(childRel, sha(readFileSync(childAbs)));
    }
  };
  walk(join(f.root, 'logos'), 'logos');
  walk(join(f.root, 'spec'), 'spec');
  return snap;
}

function expectSnapshotEqual(before: Map<string, string>, after: Map<string, string>, label: string): void {
  expect([...after.keys()].sort(), `${label}：文件集合`).toEqual([...before.keys()].sort());
  for (const [k, v] of before) expect(after.get(k), `${label}：${k}`).toBe(v);
}

/** 进程内执行一次增量修正，返回抛出的错误（期望失败）。 */
function amendExpectingError(
  f: Fixture, deps: AmendDeps, restoreDrift = false, afterClassify?: () => void,
): Error & { code?: string } {
  const check = checkMergedProposal(f.root, f.proposalDir, { restoreDrift, ...(afterClassify ? { afterClassify } : {}) });
  expect(check.kind).toBe('amend');
  if (check.kind !== 'amend') throw new Error('unreachable');
  try {
    executeAmend(f.root, f.proposalDir, f.slug, check.plan, deps);
  } catch (error) {
    return error as Error & { code?: string };
  }
  throw new Error('executeAmend 预期失败却成功');
}

/** 记录标记删除 / 恢复调用的接缝（行为与生产相同，另可让恢复对指定标记抛错）。 */
function markerSeams(failRestore: string[] = []) {
  const calls: string[] = [];
  return {
    calls,
    removeMarker: (p: string) => { calls.push(`remove:${p.split(/[\\/]/).pop()}`); unlinkSync(p); },
    restoreMarker: (p: string, bytes: Buffer) => {
      const name = p.split(/[\\/]/).pop()!;
      calls.push(`restore:${name}`);
      if (failRestore.includes(name)) throw new Error(`test fault: restore ${name}`);
      writeFileSync(p, bytes);
    },
  };
}

describe('S09 merge --restore-drift（merged-target-protection）', () => {
  it('UT-S09-557：--restore-drift 的三种结果', () => {
    const f = mergedMt();
    const v1 = Buffer.from(demoAfter('规则 v1。'));
    // ① 无漂移、摘要未变：already-merged，零写入
    const r1 = mergeJson(f, ['--restore-drift']);
    expect(r1.status, r1.stderr).toBe(0);
    expect(r1.data.result).toBe('already-merged');
    expect(r1.data.target_count).toBe(0);

    // ② 直接改 spec/demo.md：drift-restored
    const amendCount = specMerged(f).amendments?.length ?? 0;
    writeFileSync(abs(f, DEMO), demoAfter('规则 手工改动。'));
    const r2 = mergeJson(f, ['--restore-drift']);
    expect(r2.status, r2.stderr).toBe(0);
    expect(r2.data.result).toBe('drift-restored');
    expect(r2.data.amend).toBeNull();
    expect(r2.data.drift.restored).toEqual([DEMO]);
    expect(r2.data.targets).toEqual([DEMO]);
    expect(readRel(f, DEMO).equals(v1)).toBe(true);
    expect(r2.data.drift.patches).toHaveLength(1);
    const patch = readFileSync(abs(f, r2.data.drift.patches[0]), 'utf8');
    expect(patch).toContain('手工改动');
    expect(r2.data.drift.patches[0]).toMatch(new RegExp(`^logos/changes/${f.slug}/reviews/drift/${amendCount + 1}/spec/demo\\.md\\.[0-9a-f]{12}\\.patch$`));
    expect(existsSync(join(f.proposalDir, 'VERIFY_PASS'))).toBe(false);
    expect(r2.data.invalidated_markers).toEqual(['VERIFY_PASS']);
    expect(specMerged(f).amendments).toHaveLength(amendCount + 1);
    expect(specMerged(f).amendments.at(-1).drift).toEqual({ adopted: [], restored: [DEMO], patches: r2.data.drift.patches });

    // ③ 再带一次：already-merged，零写入
    const before3 = snapshot(f);
    const r3 = mergeJson(f, ['--restore-drift']);
    expect(r3.status, r3.stderr).toBe(0);
    expect(r3.data.result).toBe('already-merged');
    expectSnapshotEqual(before3, snapshot(f), '再次还原零写入');

    // ④ 另一夹具：只改 delta、主文档等于上次合并结果——与不带选项相同，amended
    const g = mergedMt();
    writeDemoDelta(g, '规则 v2。');
    const r4 = mergeJson(g, ['--restore-drift']);
    expect(r4.status, r4.stderr).toBe(0);
    expect(r4.data.result).toBe('amended');
    expect(r4.data.drift.restored).toEqual([]);
    expect(readRel(g, DEMO).toString()).toBe(demoAfter('规则 v2。'));
    expect(specMerged(g).merge_baseline.delta_digest).toBe(computeDeltaDigest(g.proposalDir));
  });

  it('UT-S09-558：同一目标两次还原各自保存补丁', () => {
    const f = mergedMt();
    writeFileSync(abs(f, DEMO), demoAfter('规则 改动A。'));
    // 第一次以文本模式执行：输出点名写回目标与补丁路径
    const a = invoke(['merge', f.slug, '--restore-drift'], f.root);
    expect(a.status, a.stderr).toBe(0);
    expect(a.stdout).toContain('按 delta 写回漂移目标');
    const [pa] = specMerged(f).amendments.at(-1).drift.patches as string[];
    expect(a.stdout).toContain(`直接改动已存为补丁：${pa}`);
    writeFileSync(abs(f, DEMO), demoAfter('规则 改动B。'));
    const b = mergeJson(f, ['--restore-drift']);
    expect(b.status, b.stderr).toBe(0);
    const [pb] = b.data.drift.patches;
    expect(pa).not.toBe(pb);
    expect(pa.split('/reviews/drift/')[1].split('/')[0]).not.toBe(pb.split('/reviews/drift/')[1].split('/')[0]);
    expect(pa.split('.').at(-2)).not.toBe(pb.split('.').at(-2));
    expect(readFileSync(abs(f, pa), 'utf8')).toContain('改动A');
    expect(readFileSync(abs(f, pb), 'utf8')).toContain('改动B');
    const amendments = specMerged(f).amendments;
    expect(amendments.at(-2).drift.patches).toEqual([pa]);
    expect(amendments.at(-1).drift.patches).toEqual([pb]);

    // 评审 code-r1 F3：从补丁取回的内容与还原前直接编辑的 SHA-256 一致——UTF-8 文本差异与 UTF-16LE 原字节快照
    const merged = Buffer.from(demoAfter('规则 v1。'));
    const roundTrip = (direct: Buffer) => {
      writeFileSync(abs(f, DEMO), direct);
      const r = mergeJson(f, ['--restore-drift']);
      expect(r.status, r.stderr).toBe(0);
      expect(readRel(f, DEMO).equals(merged)).toBe(true);
      return readFileSync(abs(f, r.data.drift.patches[0]));
    };
    const utf8Edit = Buffer.from(demoAfter('规则 UTF-8 直接编辑：中文与 emoji 😀。'));
    const textPatch = roundTrip(utf8Edit);
    expect(textPatch.toString('utf8').startsWith('diff --git a/spec/demo.md b/spec/demo.md')).toBe(true);
    const work = mkdtempSync(join(tmpdir(), 'mtp-apply-'));
    try {
      put(work, DEMO, merged.toString('utf8'));
      writeFileSync(join(work, 'p.patch'), textPatch);
      const applied = spawnSync('git', ['apply', 'p.patch'], { cwd: work, encoding: 'utf8' });
      expect(applied.status, applied.stderr).toBe(0);
      expect(sha(readFileSync(join(work, DEMO)))).toBe(sha(utf8Edit));
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
    const utf16Edit = Buffer.from(`\ufeff${demoAfter('规则 UTF-16 直接编辑。')}`, 'utf16le');
    const binPatch = roundTrip(utf16Edit);
    const newline = binPatch.indexOf(0x0a);
    expect(binPatch.subarray(0, newline).toString('utf8').startsWith('# openlogos drift snapshot (not representable as a text diff)')).toBe(true);
    expect(sha(binPatch.subarray(newline + 1))).toBe(sha(utf16Edit));
  });

  it('UT-S09-559：补丁之后又被保存——清标记前预检拒绝，零副作用', () => {
    const f = mergedMt();
    writeFileSync(abs(f, DEMO), demoAfter('规则 手工改动。'));
    const before = snapshot(f);
    const seams = markerSeams();
    const err = amendExpectingError(f, {
      ...seams,
      beforePrecheck: () => writeFileSync(abs(f, DEMO), demoAfter('规则 内容C。')),
    }, true);
    expect(err.code).toBe('MERGE_AMEND_DRIFT_CHANGED');
    const data = readDriftChangedData(err)!;
    expect(data.stage).toBe('before-write');
    expect(data.markers_touched).toBe(false);
    expect(data.changed_targets).toContain(DEMO);
    expect(data.invalidated_markers).toEqual([]);
    expect(seams.calls).toEqual([]);
    expect(readRel(f, DEMO).toString()).toBe(demoAfter('规则 内容C。'));
    // 除被接缝改写的 spec/demo.md 外全部字节不变（含 SPEC_MERGED、VERIFY_PASS，且补丁未写出）
    const after = snapshot(f);
    before.set(DEMO, after.get(DEMO)!);
    expectSnapshotEqual(before, after, '预检拒绝零副作用');
    expect(existsSync(join(f.proposalDir, 'reviews'))).toBe(false);

    // 评审 code-r1 F1：普通合并（摘要已变、A 未漂移），分类之后、读取基线期间保存 A——不覆盖 A
    const g = mergedMt();
    writeDemoDelta(g, '规则 v2。');
    const gSpecMerged = readFileSync(join(g.proposalDir, 'SPEC_MERGED'));
    const gErr = amendExpectingError(g, markerSeams(), false, () => writeFileSync(abs(g, DEMO), demoAfter('规则 分类后保存。')));
    expect(gErr.code).toBe('MERGE_AMEND_DRIFT_CHANGED');
    expect(readDriftChangedData(gErr)).toMatchObject({ stage: 'before-write', markers_touched: false, changed_targets: [DEMO] });
    expect(readRel(g, DEMO).toString()).toBe(demoAfter('规则 分类后保存。'));
    expect(readFileSync(join(g.proposalDir, 'SPEC_MERGED')).equals(gSpecMerged)).toBe(true);

    // 评审 code-r1 F5：通过预检之后、落盘原语准备期间目标被删除 / 出现 / 在备份时重新保存——同一结构化漂移结果
    const prepArm = (label: string, setup: (h: Fixture) => void, mutate: (h: Fixture) => void, when: 'marker' | 'stage') => {
      const h = mergedMt();
      setup(h);
      const verifyBefore = readFileSync(join(h.proposalDir, 'VERIFY_PASS'));
      const specMergedBefore = readFileSync(join(h.proposalDir, 'SPEC_MERGED'));
      const seams = markerSeams();
      let fired = false;
      const once = () => { if (!fired) { fired = true; mutate(h); } };
      const deps: AmendDeps = when === 'marker'
        ? { ...seams, removeMarker: (p: string) => { seams.removeMarker(p); once(); } }
        : { ...seams, beforeStage: (path: string) => { if (path === DEMO) once(); } };
      const err = amendExpectingError(h, deps, true);
      expect(err.code, label).toBe('MERGE_AMEND_DRIFT_CHANGED');
      const data = readDriftChangedData(err)!;
      expect(data.stage, label).toBe('before-write');
      expect(data.changed_targets, label).toEqual([DEMO]);
      expect(data.markers_touched, label).toBe(true);
      expect(data.invalidated_markers, label).toEqual([]);
      expect(readFileSync(join(h.proposalDir, 'VERIFY_PASS')).equals(verifyBefore), label).toBe(true);
      expect(readFileSync(join(h.proposalDir, 'SPEC_MERGED')).equals(specMergedBefore), label).toBe(true);
      expect(existsSync(join(h.proposalDir, 'reviews')), `${label}：补丁未写出`).toBe(false);
      return h;
    };
    const deleted = prepArm('准备期间删除', h => writeFileSync(abs(h, DEMO), demoAfter('规则 手工改动。')), h => rmSync(abs(h, DEMO)), 'marker');
    expect(existsSync(abs(deleted, DEMO))).toBe(false);
    const created = prepArm('准备期间出现', h => rmSync(abs(h, DEMO)), h => writeFileSync(abs(h, DEMO), '外部新建\n'), 'marker');
    expect(readRel(created, DEMO).toString()).toBe('外部新建\n');
    const staged = prepArm('备份期间保存', h => writeFileSync(abs(h, DEMO), demoAfter('规则 手工改动。')), h => writeFileSync(abs(h, DEMO), '备份时保存\n'), 'stage');
    expect(readRel(staged, DEMO).toString()).toBe('备份时保存\n');
  });

  it('UT-S09-560：部分提交时的恢复与验收标记', () => {
    /** 两个目标都要写回：再次修改 spec/demo.md 与测试用例文档的 delta；首个真实写入的目标为 A，另一个为 B。 */
    const arm = (opts: { externalA?: boolean; failRestore?: string[]; noMarkers?: boolean }) => {
      const f = mergedMt();
      if (opts.noMarkers) for (const m of MARKERS) rmSync(join(f.proposalDir, m), { force: true });
      writeDemoDelta(f, '规则 v2。');
      writeTestDelta(f, '第二版定义');
      const beforeBytes = new Map([DEMO, TEST].map(p => [p, readRel(f, p)]));
      const specMergedBefore = readFileSync(join(f.proposalDir, 'SPEC_MERGED'));
      const verifyBefore = existsSync(join(f.proposalDir, 'VERIFY_PASS')) ? readFileSync(join(f.proposalDir, 'VERIFY_PASS')) : null;
      const seams = markerSeams(opts.failRestore);
      let a: string | null = null;
      let b: string | null = null;
      const err = amendExpectingError(f, {
        ...seams,
        afterWrite: (path) => {
          if (a !== null || (path !== DEMO && path !== TEST)) return;
          a = path;
          b = path === DEMO ? TEST : DEMO;
          if (opts.externalA) writeFileSync(abs(f, a), '外部第三种内容\n');
          writeFileSync(abs(f, b), '外部内容\n');
        },
      });
      expect(a).not.toBeNull();
      return { f, err, data: readDriftChangedData(err)!, a: a!, b: b!, beforeBytes, specMergedBefore, verifyBefore, seams };
    };

    // ① 只把 B 改为外部内容：A 回滚、标记恢复
    const one = arm({});
    expect(one.err.code).toBe('MERGE_AMEND_DRIFT_CHANGED');
    expect(one.data.stage).toBe('partial-commit');
    expect(one.data.markers_touched).toBe(true);
    expect(one.data.rolled_back).toContain(one.a);
    expect(one.data.unchanged_external).toContain(one.b);
    expect(one.data.invalidated_markers).toEqual([]);
    expect(readRel(one.f, one.a).equals(one.beforeBytes.get(one.a)!)).toBe(true);
    expect(readRel(one.f, one.b).toString()).toBe('外部内容\n');
    expect(readFileSync(join(one.f.proposalDir, 'SPEC_MERGED')).equals(one.specMergedBefore)).toBe(true);
    expect(readFileSync(join(one.f.proposalDir, 'VERIFY_PASS')).equals(one.verifyBefore!)).toBe(true);

    // ② A 写入后再被改成第三种内容、B 改为外部内容：两者保留外部内容，A 无法确认，标记失效
    const two = arm({ externalA: true });
    expect(two.data.stage).toBe('partial-commit');
    expect(two.data.markers_touched).toBe(true);
    expect(two.data.unconfirmed).toContain(two.a);
    expect(two.data.invalidated_markers).toEqual(['VERIFY_PASS']);
    expect(readRel(two.f, two.a).toString()).toBe('外部第三种内容\n');
    expect(readRel(two.f, two.b).toString()).toBe('外部内容\n');
    expect(readFileSync(join(two.f.proposalDir, 'SPEC_MERGED')).equals(two.specMergedBefore)).toBe(true);
    expect(existsSync(join(two.f.proposalDir, 'VERIFY_PASS'))).toBe(false);

    // ③ 同 ①，标记恢复失败：全部回滚但清单不为空
    const three = arm({ failRestore: ['VERIFY_PASS'] });
    expect(three.data.stage).toBe('partial-commit');
    expect(three.data.rolled_back).toContain(three.a);
    expect(readRel(three.f, three.a).equals(three.beforeBytes.get(three.a)!)).toBe(true);
    expect(readRel(three.f, three.b).toString()).toBe('外部内容\n');
    expect(readFileSync(join(three.f.proposalDir, 'SPEC_MERGED')).equals(three.specMergedBefore)).toBe(true);
    expect(existsSync(join(three.f.proposalDir, 'VERIFY_PASS'))).toBe(false);
    expect(three.data.invalidated_markers).toEqual(['VERIFY_PASS']);

    // ④ 同 ②，调用前没有任何标记：空标记清单不表示已回滚
    const four = arm({ externalA: true, noMarkers: true });
    expect(four.data.stage).toBe('partial-commit');
    expect(four.data.markers_touched).toBe(false);
    expect(four.data.invalidated_markers).toEqual([]);
    expect(four.data.unconfirmed).toContain(four.a);
    expect(four.data.rolled_back).toEqual([]);
    expect(four.seams.calls).toEqual([]);
    expect(readRel(four.f, four.a).toString()).toBe('外部第三种内容\n');
    expect(readRel(four.f, four.b).toString()).toBe('外部内容\n');
    expect(readFileSync(join(four.f.proposalDir, 'SPEC_MERGED')).equals(four.specMergedBefore)).toBe(true);

    // 评审 code-r1 F2：A、B 都有调用前的直接编辑，--restore-drift 写回 A 后 A 又被保存为第三种内容、B 也变化——
    // A 的直接编辑另存、两次编辑都可取回，合并记录未发布
    const five = mergedMt();
    writeFileSync(abs(five, DEMO), demoAfter('规则 A 的直接编辑。'));
    const testDirect = `${readRel(five, TEST).toString()}\n直接追加的一行。\n`;
    writeFileSync(abs(five, TEST), testDirect);
    const specMergedFive = readFileSync(join(five.proposalDir, 'SPEC_MERGED'));
    let first: string | null = null;
    const errFive = amendExpectingError(five, {
      ...markerSeams(),
      afterWrite: (path) => {
        if (first !== null || (path !== DEMO && path !== TEST)) return;
        first = path;
        writeFileSync(abs(five, path), '第三种内容\n');
        writeFileSync(abs(five, path === DEMO ? TEST : DEMO), '外部内容\n');
      },
    }, true);
    const dataFive = readDriftChangedData(errFive)!;
    const directOf = (p: string) => (p === DEMO ? demoAfter('规则 A 的直接编辑。') : testDirect);
    expect(dataFive.stage).toBe('partial-commit');
    expect(dataFive.unconfirmed).toEqual([first]);
    expect(dataFive.rescued).toHaveLength(1);
    expect(dataFive.rescued![0].target).toBe(first);
    expect(readFileSync(abs(five, dataFive.rescued![0].path), 'utf8')).toBe(directOf(first!));
    expect(readRel(five, first!).toString()).toBe('第三种内容\n');
    expect(readFileSync(join(five.proposalDir, 'SPEC_MERGED')).equals(specMergedFive)).toBe(true);
    expect(errFive.message).toContain(dataFive.rescued![0].path);
  });

  it('UT-S09-561：按摘要是否变化选择必须读取的字节', () => {
    const v1 = demoAfter('规则 v1。');
    // ① 摘要未变、删 after 字段，两份文件未暂存未提交：以未变 delta 重建后写回
    const one = mergedMt({ commitAfterMerge: false });
    rewriteSpecMerged(one, r => { for (const t of r.merge_baseline.targets) delete t.after; });
    const createdMerged = readRel(one, CREATED);
    writeFileSync(abs(one, DEMO), demoAfter('规则 手工改动。'));
    writeFileSync(abs(one, CREATED), '# 被直接改写的场景\n');
    const r1 = mergeJson(one, ['--restore-drift']);
    expect(r1.status, r1.stderr).toBe(0);
    expect(r1.data.result).toBe('drift-restored');
    expect(r1.data.drift.restored).toEqual([CREATED, DEMO].sort());
    expect(readRel(one, DEMO).toString()).toBe(v1);
    expect(readRel(one, CREATED).equals(createdMerged)).toBe(true);

    // ② 摘要已变、合并后内容不可得：补丁存当前全文，写回新合成结果
    const two = mergedMt({ commitAfterMerge: false });
    rewriteSpecMerged(two, r => { for (const t of r.merge_baseline.targets) delete t.after; });
    writeDemoDelta(two, '规则 v2。');
    writeFileSync(abs(two, DEMO), demoAfter('规则 手工改动。'));
    const r2 = mergeJson(two, ['--restore-drift']);
    expect(r2.status, r2.stderr).toBe(0);
    expect(r2.data.result).toBe('drift-restored');
    expect(readRel(two, DEMO).toString()).toBe(demoAfter('规则 v2。'));
    const snapshotPatch = readFileSync(abs(two, r2.data.drift.patches[0]), 'utf8');
    expect(snapshotPatch.startsWith('# openlogos drift snapshot')).toBe(true);
    expect(snapshotPatch).toContain(demoAfter('规则 手工改动。'));

    // ③ 摘要未变、基线 before 不可读但 after.git_blob 可用：status 不报 baseline-unreadable，照常还原
    const three = mergedMt();
    rewriteSpecMerged(three, r => {
      const t = r.merge_baseline.targets.find((x: { path: string }) => x.path === DEMO);
      t.before.git_blob = null;
    });
    writeFileSync(abs(three, DEMO), demoAfter('规则 手工改动。'));
    const st = invoke(['status', '--format', 'json'], three.root);
    const sa = JSON.parse(st.stdout).data.modules[0].active_change.spec_amend;
    expect(sa.blocked_reason).toBeNull();
    expect(sa.drift_blocked).toContain(DEMO);
    const r3 = mergeJson(three, ['--restore-drift']);
    expect(r3.status, r3.stderr).toBe(0);
    expect(r3.data.result).toBe('drift-restored');
    expect(readRel(three, DEMO).toString()).toBe(v1);

    // ④ 摘要未变、删 after 字段与基线 before：由暂存区中哈希相符的版本写回
    const four = mergedMt({ commitAfterMerge: false });
    rewriteSpecMerged(four, r => {
      const t = r.merge_baseline.targets.find((x: { path: string }) => x.path === DEMO);
      delete t.after;
      t.before.git_blob = null;
    });
    git(four.root, ['add', DEMO]);
    writeFileSync(abs(four, DEMO), demoAfter('规则 手工改动。'));
    const r4 = mergeJson(four, ['--restore-drift']);
    expect(r4.status, r4.stderr).toBe(0);
    expect(r4.data.result).toBe('drift-restored');
    expect(readRel(four, DEMO).toString()).toBe(v1);

    // ⑤ 同 ④ 但不暂存、HEAD 也无相符版本：四种来源都不可用，零副作用拒绝
    const five = mergedMt({ commitAfterMerge: false });
    rewriteSpecMerged(five, r => {
      const t = r.merge_baseline.targets.find((x: { path: string }) => x.path === DEMO);
      delete t.after;
      t.before.git_blob = null;
    });
    writeFileSync(abs(five, DEMO), demoAfter('规则 手工改动。'));
    const before5 = snapshot(five);
    const r5 = mergeJson(five, ['--restore-drift']);
    expect(r5.status).not.toBe(0);
    expect(r5.error?.code).toBe('MERGE_AMEND_BASELINE_UNREADABLE');
    expect(r5.error?.message).toContain('合并后内容不可得');
    expectSnapshotEqual(before5, snapshot(five), '合并后内容不可得时零副作用');
  });

  it('UT-S09-566：自动采用的目标在提交前被再次保存', () => {
    const f = mergedMt();
    writeDemoDelta(f, '规则 v2。');
    writeTestDelta(f, '第二版定义');
    writeFileSync(abs(f, DEMO), demoAfter('规则 v2。'));
    const testBefore = readRel(f, TEST);
    const specMergedBefore = readFileSync(join(f.proposalDir, 'SPEC_MERGED'));
    const verifyBefore = readFileSync(join(f.proposalDir, 'VERIFY_PASS'));
    const err = amendExpectingError(f, {
      beforePublish: () => writeFileSync(abs(f, DEMO), demoAfter('规则 内容D。')),
    });
    expect(err.code).toBe('MERGE_AMEND_DRIFT_CHANGED');
    const data = readDriftChangedData(err)!;
    expect(data.stage).toBe('partial-commit');
    expect(data.markers_touched).toBe(true);
    expect(data.changed_targets).toEqual([DEMO]);
    expect(data.rolled_back).toContain(TEST);
    expect(data.invalidated_markers).toEqual([]);
    expect(readRel(f, DEMO).toString()).toBe(demoAfter('规则 内容D。'));
    expect(readRel(f, TEST).equals(testBefore)).toBe(true);
    expect(readFileSync(join(f.proposalDir, 'SPEC_MERGED')).equals(specMergedBefore)).toBe(true);
    expect(readFileSync(join(f.proposalDir, 'VERIFY_PASS')).equals(verifyBefore)).toBe(true);
  });

  it('UT-S09-567：只有自动采用目标时，发布记录前再次保存——标记已清除后的拒绝如实报告', () => {
    const arm = (opts: { failRestore?: string[]; early?: boolean }) => {
      const f = mergedMt();
      writeDemoDelta(f, '规则 v2。');
      writeFileSync(abs(f, DEMO), demoAfter('规则 v2。'));
      const before = snapshot(f);
      const verifyBefore = readFileSync(join(f.proposalDir, 'VERIFY_PASS'));
      const seams = markerSeams(opts.failRestore);
      const touch = () => writeFileSync(abs(f, DEMO), demoAfter('规则 内容E。'));
      const err = amendExpectingError(f, { ...seams, ...(opts.early ? { beforePrecheck: touch } : { beforePublish: touch }) });
      return { f, err, data: readDriftChangedData(err)!, before, verifyBefore, seams };
    };

    // ① 标记清除之后、发布 SPEC_MERGED 之前再次保存：before-write，标记先删后恢复
    const one = arm({});
    expect(one.err.code).toBe('MERGE_AMEND_DRIFT_CHANGED');
    expect(one.data.stage).toBe('before-write');
    expect(one.data.markers_touched).toBe(true);
    expect(one.data.changed_targets).toEqual([DEMO]);
    expect(one.data.invalidated_markers).toEqual([]);
    expect(one.seams.calls).toEqual(['remove:VERIFY_PASS', 'restore:VERIFY_PASS']);
    expect(readFileSync(join(one.f.proposalDir, 'VERIFY_PASS')).equals(one.verifyBefore)).toBe(true);
    expect(readRel(one.f, DEMO).toString()).toBe(demoAfter('规则 内容E。'));
    const after1 = snapshot(one.f);
    one.before.set(DEMO, after1.get(DEMO)!);
    expectSnapshotEqual(one.before, after1, '只有采用目标时 SPEC_MERGED 与其余文件不变');

    // ② 同 ①，标记恢复失败：VERIFY_PASS 缺失并被点名
    const two = arm({ failRestore: ['VERIFY_PASS'] });
    expect(two.data.stage).toBe('before-write');
    expect(two.data.markers_touched).toBe(true);
    expect(two.data.invalidated_markers).toEqual(['VERIFY_PASS']);
    expect(existsSync(join(two.f.proposalDir, 'VERIFY_PASS'))).toBe(false);

    // ③ 改在预检之前（标记清除之前）：markers_touched false，删除接缝未被调用
    const three = arm({ early: true });
    expect(three.data.stage).toBe('before-write');
    expect(three.data.markers_touched).toBe(false);
    expect(three.seams.calls).toEqual([]);
    const after3 = snapshot(three.f);
    three.before.set(DEMO, after3.get(DEMO)!);
    expectSnapshotEqual(three.before, after3, '预检拒绝零副作用');
  });
});
