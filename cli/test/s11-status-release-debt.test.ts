/**
 * layered-lite-tier 切片 5：`openlogos status` 的全量回归提醒。
 * 用例 ID 与 logos/resources/test/core-S11-test-cases.md「S11 status 全量回归提醒测试（layered-lite-tier）」严格对齐：
 * UT-S11-116～UT-S11-120、ST-S11-55（场景「S11 status 的全量回归提醒」Step 1～7、EX-11.27～EX-11.31；功能规格 §2.118.8、§2.118.9）。
 *
 * 计算规则本身的各分支由 s13-layered-release-debt.test.ts 覆盖；这里只验证 status 一侧：是否给出、
 * 取值是否与 `openlogos layered status` 相同、是否只读。夹具 RD 见 release-debt-fixture.ts。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S11）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { buildTestChangeSet } from '../src/lib/test-change-set.js';
import { SLUG, commitAll, createLv, destroyLv, runVerify } from './golden/s13-layered-fixture.mjs';
import { CLI, HISTORY_DIR } from './layered-switch-fixture.js';
import {
  P, PLATFORM, REL, cliRun, commit, createRd, headOf, history, layeredStatus, projectStatus, snapshot, type Lv,
} from './release-debt-fixture.js';

vi.setConfig({ testTimeout: 300_000 });

const made: Lv[] = [];
afterEach(() => { while (made.length) destroyLv(made.pop()!); });
function rd(opts: Record<string, unknown> = {}): Lv {
  const f = createRd(opts);
  made.push(f);
  return f;
}
function statusText(f: Lv): string {
  const r = cliRun(f, ['status']);
  expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(0);
  return r.stdout;
}
const has = (data: any, key: string): boolean => Object.prototype.hasOwnProperty.call(data, key);

describe('S11 status 全量回归提醒', () => {
  it('UT-S11-116: 分层未开启时不给出提醒', () => {
    const f = rd({ layered: { enabled: false } });
    commit(f, 'c1');
    const c2 = commit(f, 'c2');
    history(f, [P('a', c2)]);
    // ① JSON 没有这两个键
    const withHistory = projectStatus(f);
    expect(has(withHistory, 'release_debt')).toBe(false);
    expect(has(withHistory, 'release_debt_reason')).toBe(false);
    // ② 文本没有提醒
    const text = statusText(f);
    expect(text).not.toContain('全量回归');
    expect(text).not.toContain('verify --release');
    // 其余字段与同一项目去掉验收历史后的输出相同
    rmSync(join(f.root, HISTORY_DIR), { recursive: true, force: true });
    expect(projectStatus(f)).toEqual(withHistory);
  });

  it('UT-S11-117: 分层开启、当前代码线在本平台没有发布级通过记录', () => {
    const f = rd();
    const c1 = commit(f, 'c1');
    const c2 = commit(f, 'c2');
    history(f, [P('a', c1), P('b', c2)]);
    const data = projectStatus(f);
    expect(data.release_debt).toEqual({
      platform: PLATFORM, head: c2, release_commit: null, release_run_id: null,
      count: 2, slugs: ['a', 'b'], unconfirmed: [], unattributed: [],
    });
    expect(data.release_debt_reason).toBeNull();
    const text = statusText(f);
    const line = text.split('\n').find(l => l.includes('全量回归提醒'));
    expect(line, text).toBeDefined();
    expect(line!).toContain('2 个提案');
    expect(line!).toContain('a、b');
    expect(line!).toContain('尚无发布级通过记录');
    expect(text).toContain('openlogos verify --release');
  });

  it('UT-S11-118: 分层开启、发布级通过覆盖了部分提案；全部覆盖时的文字', () => {
    // ① 部分覆盖（完整档）
    const f = rd({ layered: { enabled: true } });
    const c1 = commit(f, 'c1');
    const c2 = commit(f, 'c2');
    const c3 = commit(f, 'c3');
    history(f, [P('a', c1), REL(c2), P('b', c3)]);
    const partial = projectStatus(f);
    expect(partial.release_debt).toMatchObject({ release_commit: c2, count: 1, slugs: ['b'], head: c3 });
    const text1 = statusText(f);
    const line1 = text1.split('\n').find(l => l.includes('全量回归提醒'))!;
    expect(line1).toContain('b');
    expect(line1).toContain(c2.slice(0, 7));

    // ② 全部覆盖
    const g = rd({ layered: { enabled: true } });
    const d1 = commit(g, 'c1');
    const d2 = commit(g, 'c2');
    history(g, [P('a', d1), REL(d2)]);
    const all = projectStatus(g);
    expect(all.release_debt).toMatchObject({ count: 0, slugs: [], release_commit: d2 });
    expect(statusText(g)).toContain('都已被发布级验收覆盖');
  });

  it('UT-S11-119: 不是 git 仓库时不给计数，status 其余内容不受影响', () => {
    const f = rd({ git: false });
    const data = projectStatus(f);
    expect(data.release_debt).toBeNull();
    expect(data.release_debt_reason).toBe('not_git_repository');
    expect(Array.isArray(data.phases)).toBe(true);
    const text = statusText(f);
    expect(text).toContain('全量回归提醒');
    expect(text).toContain('无法计算');
    expect(text).toContain('不是 git 仓库');
  });

  it('UT-S11-120: 取值与 layered status 相同；命令只读', () => {
    const f = rd({ layered: { enabled: true } });
    const c1 = commit(f, 'c1');
    const c2 = commit(f, 'c2');
    const c3 = commit(f, 'c3');
    history(f, [P('a', c1), REL(c2), P('b', c3), P('x', '0123456789abcdef0123456789abcdef01234567')]);
    const before = snapshot(f.root);
    const fromStatus = projectStatus(f);
    const fromLayered = layeredStatus(f);
    expect(fromStatus.release_debt).toEqual(fromLayered.release_debt);
    expect(fromStatus.release_debt).toMatchObject({ slugs: ['b'], unattributed: ['x'], release_commit: c2 });
    expect(fromStatus.release_debt_reason).toBeNull();
    expect(fromLayered.release_debt_reason).toBeNull();
    expect(snapshot(f.root)).toEqual(before);
  });
});

describe('S11 status 全量回归提醒 — 场景测试', () => {
  it('ST-S11-55: 端到端：提案通过后 status 给出提醒，发布级通过后消除', () => {
    // 简易档已开启并提交；活跃提案新增一条用例并已合并，测试入口按清单执行
    const f = createLv({ buildTestChangeSet, layered: { enabled: true, tier: 'lite' } });
    made.push(f);
    // ① 还没有任何提案级通过记录
    const s1 = projectStatus(f);
    expect(s1.release_debt).toMatchObject({ count: 0, release_commit: null });
    // ② 提案级验收通过
    const v = runVerify(CLI, f);
    expect(v.data.gate, v.stderr).toEqual({ result: 'PASS', reason: null });
    // ③ status 给出提醒
    const s3 = projectStatus(f);
    expect(s3.release_debt).toMatchObject({ count: 1, slugs: [SLUG], release_commit: null });
    const text = statusText(f);
    expect(text.split('\n').find(l => l.includes('全量回归提醒'))).toContain(SLUG);
    expect(text).toContain('openlogos verify --release');
    // ④ 提交全部改动并归档提案（模拟 archive 的整目录移动与 guard 清除；archive 命令本身的门禁不在本用例范围）
    const archived = join(f.root, 'logos/changes/archive', `20261203-0000-${SLUG}`);
    mkdirSync(join(f.root, 'logos/changes/archive'), { recursive: true });
    renameSync(join(f.root, 'logos/changes', SLUG), archived);
    rmSync(join(f.root, 'logos/.openlogos-guard'));
    commitAll(f, 'archive');
    expect(existsSync(archived)).toBe(true);
    const released = headOf(f);
    // ⑤ 发布级验收
    const r = cliRun(f, ['verify', '--release', '--format', 'json']);
    expect(r.data?.gate, `${r.stdout}\n${r.stderr}`).toEqual({ result: 'PASS', reason: null });
    expect(r.data.release.commit).toBe(released);
    // ⑥ 提醒消除
    const s6 = projectStatus(f);
    expect(s6.release_debt).toMatchObject({ count: 0, slugs: [], release_commit: released });
    expect(s6.release_debt_reason).toBeNull();
  });
});
