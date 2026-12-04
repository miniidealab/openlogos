/**
 * flow-marker-timestamps 切片 2：带原型确认信息的批准记录写入时间（功能规格 §2.124.1～§2.124.2；需求 AC-PLAN-APPROVED-AT-04）。
 * 用例 ID 与 logos/resources/test/core-S24-test-cases.md「十六、S24 带原型确认信息的批准记录时间测试（flow-marker-timestamps）」
 * 严格对齐：UT-S24-42～UT-S24-47。`next --auto` 放行路径的既有用例 UT-S24-37～41 在 s24-plan-approved-at.test.ts，不改。
 * 夹具 PV：一次性目录，直接调用 writePlanApprovedMarker(dir, provenance)，调用前后记录 t0、t1。
 * 测试结果由全局 OpenLogos reporter（vitest.config.ts 注册）写入 logos/resources/verify/test-results.jsonl。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeTempRoot } from './helpers.js';
import {
  PlanApprovedReadError, classifyProvenance, readPlanApproved, writePlanApprovedMarker,
} from '../src/lib/ui-provenance.js';
import { parseStrictTimestampMs } from '../src/lib/timestamp.js';

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

const HASH = 'ab'.repeat(32);
const PROVENANCE = { ui_prototype_rendered: true, pages: ['core-01-home.html'], hashes: { 'core-01-home.html': HASH } };

interface Pv { dir: string; path: string }
function pv(existing?: string): Pv {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  const path = join(root, 'PLAN_APPROVED');
  if (existing !== undefined) writeFileSync(path, existing);
  return { dir: root, path };
}
/** 调用写入函数并返回写后的 JSON 与调用前后时刻。 */
function writeAndRead(f: Pv): { body: Record<string, unknown>; t0: number; t1: number } {
  const t0 = Date.now();
  writePlanApprovedMarker(f.dir, PROVENANCE);
  const t1 = Date.now();
  return { body: JSON.parse(readFileSync(f.path, 'utf8')), t0, t1 };
}
function expectFreshTime(v: unknown, t0: number, t1: number) {
  const ms = parseStrictTimestampMs(v);
  expect(ms, `approved_at 为合法时间：${String(v)}`).not.toBeNull();
  expect(ms!).toBeGreaterThanOrEqual(t0);
  expect(ms!).toBeLessThanOrEqual(t1);
}
function expectUiFields(body: Record<string, unknown>) {
  expect(body.ui_prototype_rendered).toBe(true);
  expect(body.pages).toEqual(PROVENANCE.pages);
  expect(body.hashes).toEqual(PROVENANCE.hashes);
  expect(body).not.toHaveProperty('schema');
}

describe('S24 带原型确认信息的批准记录时间 — 单元测试', () => {
  it('UT-S24-42: 无已有标记时写入批准时间', () => {
    for (const existing of [undefined, '', 'not json']) {
      const f = pv(existing);
      const { body, t0, t1 } = writeAndRead(f);
      expect(Object.keys(body).sort(), `已有内容：${JSON.stringify(existing)}`)
        .toEqual(['approved_at', 'hashes', 'pages', 'ui_prototype_rendered']);
      expectUiFields(body);
      expectFreshTime(body.approved_at, t0, t1);
      expect(body).not.toHaveProperty('requested_at');
    }
  });

  it('UT-S24-43: 沿用已有的批准时间与配对的等待时间', () => {
    const f = pv(JSON.stringify({
      schema: 'openlogos/plan-approved@1', requested_at: '2026-12-01T00:00:00.000Z', approved_at: '2026-12-01T01:00:00.000Z',
    }));
    const { body } = writeAndRead(f);
    expect(body.approved_at).toBe('2026-12-01T01:00:00.000Z');
    expect(body.requested_at).toBe('2026-12-01T00:00:00.000Z');
    expectUiFields(body);
  });

  it('UT-S24-44: 等待时间晚于批准时间时不保留', () => {
    const f = pv(JSON.stringify({ requested_at: '2026-12-02T00:00:00.000Z', approved_at: '2026-12-01T00:00:00.000Z' }));
    const { body } = writeAndRead(f);
    expect(body.approved_at).toBe('2026-12-01T00:00:00.000Z');
    expect(body).not.toHaveProperty('requested_at');
  });

  it('UT-S24-45: 已有批准时间不合法时取写入时刻', () => {
    // ① 坏批准时间 + 合法且早于新批准时间的等待时间：本仓保留等待时间（跨仓差异见功能规格 §2.124.2）
    const a = pv(JSON.stringify({ approved_at: 'not-a-date', requested_at: '2026-12-01T00:00:00.000Z' }));
    const ra = writeAndRead(a);
    expectFreshTime(ra.body.approved_at, ra.t0, ra.t1);
    expect(ra.body.requested_at).toBe('2026-12-01T00:00:00.000Z');
    // ② 无时区的批准时间
    const b = pv(JSON.stringify({ approved_at: '2026-12-01T00:00:00' }));
    const rb = writeAndRead(b);
    expectFreshTime(rb.body.approved_at, rb.t0, rb.t1);
    expect(rb.body).not.toHaveProperty('requested_at');
    // ③ 只有坏的等待时间
    const c = pv(JSON.stringify({ requested_at: 'not-a-date' }));
    const rc = writeAndRead(c);
    expectFreshTime(rc.body.approved_at, rc.t0, rc.t1);
    expect(rc.body).not.toHaveProperty('requested_at');
  });

  it('UT-S24-46: 时间字段不改变读取方判定', () => {
    const fresh = pv();
    writePlanApprovedMarker(fresh.dir, PROVENANCE);
    const kept = pv(JSON.stringify({ requested_at: '2026-12-01T00:00:00.000Z', approved_at: '2026-12-01T01:00:00.000Z' }));
    writePlanApprovedMarker(kept.dir, PROVENANCE);
    for (const f of [fresh, kept]) {
      const prov = readPlanApproved(f.dir);
      expect(prov.present).toBe(true);
      expect(prov.empty).toBe(false);
      expect(prov.ui_prototype_rendered).toBe(true);
      expect(prov.malformed).not.toBe(true);
      expect(classifyProvenance(prov)).toBe('full');
    }
    // 去掉 hashes：与不带时间字段的同一 body 判定相同（partial）
    const body = JSON.parse(readFileSync(fresh.path, 'utf8'));
    delete body.hashes;
    const partial = pv(JSON.stringify(body));
    const noTime = pv(JSON.stringify({ ui_prototype_rendered: true, pages: PROVENANCE.pages }));
    expect(classifyProvenance(readPlanApproved(partial.dir))).toBe('partial');
    expect(classifyProvenance(readPlanApproved(noTime.dir))).toBe('partial');
  });

  it('UT-S24-47: 已有标记读取失败时不写入', () => {
    const original = JSON.stringify({ requested_at: '2026-12-01T00:00:00.000Z', approved_at: '2026-12-01T01:00:00.000Z' });
    const f = pv(original);
    const before = readFileSync(f.path);
    let writes = 0;
    const eacces = Object.assign(new Error('EACCES: permission denied, open PLAN_APPROVED'), { code: 'EACCES' });
    let caught: unknown = null;
    try {
      writePlanApprovedMarker(f.dir, PROVENANCE, {
        read: () => { throw eacces; },
        write: (path, data) => { writes += 1; writeFileSync(path, data); },
      });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(PlanApprovedReadError);
    expect((caught as Error).message).toContain('EACCES');
    expect(writes).toBe(0);
    expect(existsSync(f.path)).toBe(true);
    expect(readFileSync(f.path).equals(before)).toBe(true);
  });
});
