/**
 * 合并目标漂移的自动采用与 status 同判（merged-target-protection，切片 slice-01-drift-adopt-status）。
 *
 * 覆盖 UT-S09-554、UT-S09-555、UT-S09-556、UT-S11-121，对应功能规格 §2.123.1～§2.123.3、§2.123.7、
 * 修改后的 §2.69.2 与 §2.69.4.6 ③，场景 S09「合并目标漂移的拦截与自愈」EX-9.69～EX-9.71，
 * `spec/cli-json-output.md` merge 合同与 spec_amend 投影。
 *
 * 夹具 MT：`mktemp -d` 下 `git init` 的隔离 launched 项目——frontier 夹具的四个首次 MODIFY 目标、一份根
 * `spec/demo.md`（MODIFY）与一份新建场景文档（CREATE）；以本仓构建的 CLI（真实子进程）执行 merge / status。
 * 结果由 OpenLogos reporter 依 it 标题中的 ID 写入 logos/resources/verify/test-results.jsonl。
 */
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanupFixtureRoots, frontierFixture, invoke, put } from './frontier-fixture.js';
import { readSpecMergedRecord } from '../src/lib/merge-baseline.js';

// 每条用例驱动多次真实子进程（git、CLI merge / status），与 s09-merge-amend 同例只放宽本文件超时，断言不变。
vi.setConfig({ testTimeout: 60_000 });

afterAll(cleanupFixtureRoots);

const DEMO = 'spec/demo.md';
const TEST = 'logos/resources/test/core-S01-test-cases.md';
const CREATED = 'logos/resources/prd/3-technical-plan/2-scenario-implementation/core-S02-new.md';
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

function readRel(f: Fixture, rel: string): Buffer {
  return readFileSync(join(f.root, ...rel.split('/')));
}

/** 夹具 MT（合并前）：可选不建 git 仓库。 */
function mtFixture(opts: { git?: boolean } = {}): Fixture {
  const f = frontierFixture();
  put(f.root, DEMO, DEMO_BEFORE);
  writeDemoDelta(f, '规则 v1。');
  put(f.root, deltaRel(f, CREATED), '## ADDED — 新场景\n\n第一版场景内容。\n');
  if (opts.git !== false) {
    git(f.root, ['init', '-q']);
    git(f.root, ['config', 'user.email', 'fixture@example.com']);
    git(f.root, ['config', 'user.name', 'fixture']);
    git(f.root, ['config', 'commit.gpgsign', 'false']);
    commitAll(f.root, 'init');
  }
  return f;
}

function mergeJson(f: Fixture) {
  const r = invoke(['merge', f.slug, '--format', 'json'], f.root);
  const data = r.status === 0 ? JSON.parse(r.stdout).data : null;
  let error: { code: string; message: string } | null = null;
  if (r.status !== 0) { try { error = JSON.parse(r.stderr.trim().split('\n').pop() ?? '').error; } catch { error = null; } }
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, data, error };
}

/** 合并后的夹具 MT：首次合并成功并提交，提案目录放入 VERIFY_PASS。 */
function mergedMt(): Fixture {
  const f = mtFixture();
  const r = mergeJson(f);
  expect(r.status, r.stderr).toBe(0);
  expect(r.data.result).toBe('merged');
  commitAll(f.root, 'merge');
  writeFileSync(join(f.proposalDir, 'VERIFY_PASS'), 'VERIFY_PASS fixture\n');
  return f;
}

function specMerged(f: Fixture): Record<string, any> {
  return JSON.parse(readFileSync(join(f.proposalDir, 'SPEC_MERGED'), 'utf8'));
}

function targetOf(f: Fixture, path: string): Record<string, any> {
  const t = specMerged(f).merge_baseline.targets.find((x: { path: string }) => x.path === path);
  expect(t, `SPEC_MERGED 中缺目标 ${path}`).toBeTruthy();
  return t;
}

function catBlob(f: Fixture, id: string): Buffer {
  const r = spawnSync('git', ['cat-file', '-p', id], { cwd: f.root, encoding: 'buffer' });
  expect(r.status, r.stderr?.toString()).toBe(0);
  return r.stdout;
}

/** 每个目标的 after.git_blob 都可读回，且字节 sha256 等于 after_sha256。 */
function expectAfterBlobsReadable(f: Fixture, label: string): void {
  const targets = specMerged(f).merge_baseline.targets as Array<Record<string, any>>;
  expect(targets.length, label).toBeGreaterThan(0);
  for (const t of targets) {
    expect(typeof t.after?.git_blob, `${label}：${t.path} 缺 after.git_blob`).toBe('string');
    expect(sha(catBlob(f, t.after.git_blob)), `${label}：${t.path}`).toBe(t.after_sha256);
  }
}

function statusAc(f: Fixture) {
  const r = invoke(['status', '--format', 'json'], f.root);
  expect(r.status, r.stderr).toBe(0);
  return JSON.parse(r.stdout).data.modules[0].active_change;
}

function statusText(f: Fixture): string {
  const r = invoke(['status'], f.root);
  expect(r.status, r.stderr).toBe(0);
  return r.stdout;
}

function snapshot(f: Fixture): Map<string, string> {
  const snap = new Map<string, string>();
  const walk = (abs: string, rel: string) => {
    for (const name of readdirSync(abs)) {
      const childAbs = join(abs, name);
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

describe('S09 合并目标漂移的自动采用（merged-target-protection）', () => {
  it('UT-S09-554：合并基线存合并后内容（git / 非 git / 旧记录）', () => {
    // git 夹具：首次合并后每个目标都有可读回、哈希相符的 after.git_blob
    const f = mergedMt();
    expectAfterBlobsReadable(f, '首次合并');
    expect(targetOf(f, DEMO).mode).toBe('MODIFY');
    expect(targetOf(f, CREATED).mode).toBe('CREATE');
    expect(readRel(f, DEMO).toString()).toBe(demoAfter('规则 v1。'));

    // 改 delta 后增量修正：after 字段随本次写入字节更新
    writeDemoDelta(f, '规则 v2。');
    const amended = mergeJson(f);
    expect(amended.status, amended.stderr).toBe(0);
    expect(amended.data.result).toBe('amended');
    expect(amended.data.drift).toEqual({ adopted: [], restored: [], patches: [] });
    expectAfterBlobsReadable(f, '增量修正');
    expect(catBlob(f, targetOf(f, DEMO).after.git_blob).toString()).toBe(demoAfter('规则 v2。'));

    // 非 git 夹具：after.git_blob 为 null，merge 照常成功
    const plain = mtFixture({ git: false });
    const r = mergeJson(plain);
    expect(r.status, r.stderr).toBe(0);
    expect(r.data.result).toBe('merged');
    expect(r.data.drift).toBeNull();
    for (const t of specMerged(plain).merge_baseline.targets) {
      expect(t.after, t.path).toEqual({ git_blob: null });
    }

    // 旧记录：删除 after 字段后照常可读，幂等调用照常返回 already-merged
    const legacy = mergedMt();
    const record = specMerged(legacy);
    for (const t of record.merge_baseline.targets) delete t.after;
    writeFileSync(join(legacy.proposalDir, 'SPEC_MERGED'), `${JSON.stringify(record, null, 2)}\n`);
    const parsed = readSpecMergedRecord(legacy.proposalDir);
    expect(parsed.baseline).not.toBeNull();
    expect(parsed.baseline!.targets.every(t => t.after === undefined)).toBe(true);
    const again = mergeJson(legacy);
    expect(again.status, again.stderr).toBe(0);
    expect(again.data.result).toBe('already-merged');
    expect(again.data.drift).toBeNull();
  });

  it('UT-S09-555：可采用的漂移自动采用，不写入、计入 drift.adopted', () => {
    const f = mergedMt();
    writeDemoDelta(f, '规则 v2。');
    const adoptedBytes = Buffer.from(demoAfter('规则 v2。'));
    writeFileSync(join(f.root, DEMO), adoptedBytes);
    // 把 mtime 拨回过去：若 merge 重写了该文件，mtime 会前移
    const past = new Date('2020-01-01T00:00:00Z');
    utimesSync(join(f.root, DEMO), past, past);

    const r = mergeJson(f);
    expect(r.status, r.stderr).toBe(0);
    expect(r.data.result).toBe('amended');
    expect(r.data.drift).toEqual({ adopted: [DEMO], restored: [], patches: [] });
    expect(r.data.targets).not.toContain(DEMO);
    expect(r.data.amend.targets_recomposed).not.toContain(DEMO);
    expect(r.data.targets).toContain(TEST);
    expect(r.data.target_count).toBe(r.data.targets.length);
    expect(r.data.invalidated_markers).toEqual(['VERIFY_PASS']);
    expect(existsSync(join(f.proposalDir, 'VERIFY_PASS'))).toBe(false);

    // 采用目标未被写入，字节与采用时相同
    expect(readRel(f, DEMO).equals(adoptedBytes)).toBe(true);
    expect(statSync(join(f.root, DEMO)).mtimeMs).toBe(past.getTime());

    // 合并记录按当前字节登记，after.git_blob 可读回；修正记录 drift.adopted 恰为该目标
    const t = targetOf(f, DEMO);
    expect(t.after_sha256).toBe(sha(adoptedBytes));
    expect(catBlob(f, t.after.git_blob).equals(adoptedBytes)).toBe(true);
    const amendments = specMerged(f).amendments;
    expect(amendments.at(-1).drift).toEqual({ adopted: [DEMO], restored: [], patches: [] });
    expect(amendments.at(-1).targets_recomposed).not.toContain(DEMO);

    // 采用之后再次调用：无漂移、摘要相同 → already-merged
    const again = mergeJson(f);
    expect(again.status, again.stderr).toBe(0);
    expect(again.data.result).toBe('already-merged');
  });

  it('UT-S09-556：不带选项时，摘要已变则拒绝、摘要未变则零写入', () => {
    // ① 再次修改 delta，主文档含 delta 之外的改动
    const a = mergedMt();
    writeDemoDelta(a, '规则 v2。');
    writeFileSync(join(a.root, DEMO), demoAfter('规则 手工改动。'));
    const beforeA = snapshot(a);
    const acA = statusAc(a);
    expect(acA.spec_amend.pending).toBe(true);
    expect(acA.spec_amend.blocked_reason).toBe('drift');
    expect(acA.spec_amend.drift_blocked).toContain(DEMO);
    const rA = mergeJson(a);
    expect(rA.status).not.toBe(0);
    expect(rA.error?.code).toBe('MERGE_AMEND_DRIFT');
    expect(rA.error?.message).toContain(DEMO);
    expect(rA.error?.message).toContain('--restore-drift');
    expectSnapshotEqual(beforeA, snapshot(a), '摘要已变的拒绝零副作用');

    // ② delta 不改，只直接改主文档
    const b = mergedMt();
    writeFileSync(join(b.root, DEMO), demoAfter('规则 手工改动。'));
    const beforeB = snapshot(b);
    const acB = statusAc(b);
    expect(acB.spec_amend.pending).toBe(false);
    expect(acB.spec_amend.blocked_reason).toBeNull();
    expect(acB.spec_amend.drift_blocked).toEqual([DEMO]);
    expect(acB.spec_amend.drift_adoptable).toEqual([]);
    const rB = mergeJson(b);
    expect(rB.status, rB.stderr).toBe(0);
    expect(rB.data.result).toBe('already-merged');
    expect(rB.data.target_count).toBe(0);
    expectSnapshotEqual(beforeB, snapshot(b), '摘要未变的幂等零写入');
  });
});

describe('S11 spec_amend 投影的合并目标漂移（merged-target-protection）', () => {
  it('UT-S11-121：spec_amend 投影与 merge 同判漂移，文本输出给出提示行', () => {
    const f = mergedMt();
    // ① 无漂移
    const ac1 = statusAc(f);
    expect(ac1.spec_amend.drift_adoptable).toEqual([]);
    expect(ac1.spec_amend.drift_blocked).toEqual([]);
    expect(statusText(f)).not.toContain('合并目标被直接修改');

    // ② 改 delta，并把 spec/demo.md 直接改成新合成结果
    writeDemoDelta(f, '规则 v2。');
    writeFileSync(join(f.root, DEMO), demoAfter('规则 v2。'));
    const ac2 = statusAc(f);
    expect(ac2.spec_amend.pending).toBe(true);
    expect(ac2.spec_amend.blocked_reason).toBeNull();
    expect(ac2.spec_amend.drift_adoptable).toEqual([DEMO]);
    expect(ac2.spec_amend.drift_blocked).toEqual([]);
    const text2 = statusText(f);
    expect(text2).toContain('合并目标被直接修改');
    expect(text2).toContain(DEMO);

    // ③ 在 ② 之外让测试用例文档含 delta 之外的改动
    writeFileSync(join(f.root, TEST), `${readRel(f, TEST).toString()}\n手工追加的一行。\n`);
    const ac3 = statusAc(f);
    expect(ac3.spec_amend.blocked_reason).toBe('drift');
    expect(ac3.spec_amend.drift_blocked).toEqual([TEST]);
    expect(ac3.spec_amend.drift_adoptable).toEqual([DEMO]);
    const text3 = statusText(f);
    expect(text3).toContain(TEST);
    expect(text3).toContain('--restore-drift');
    // merge 与投影同判：拒绝只点名不可采用的目标
    const r3 = mergeJson(f);
    expect(r3.error?.code).toBe('MERGE_AMEND_DRIFT');
    expect(r3.error?.message).toContain(TEST);
    expect(r3.error?.message).not.toContain(DEMO);

    // ④ 另一夹具：delta 未变，spec/demo.md 被直接改
    const g = mergedMt();
    writeFileSync(join(g.root, DEMO), demoAfter('规则 手工改动。'));
    const ac4 = statusAc(g);
    expect(ac4.spec_amend.pending).toBe(false);
    expect(ac4.spec_amend.blocked_reason).toBeNull();
    expect(ac4.spec_amend.drift_blocked).toEqual([DEMO]);
    expect(ac4.spec_amend.drift_adoptable).toEqual([]);
    expect(statusText(g)).toContain('合并目标被直接修改');
    rmSync(join(g.root, DEMO));
    expect(statusAc(g).spec_amend.drift_blocked).toEqual([DEMO]);
  });
});
