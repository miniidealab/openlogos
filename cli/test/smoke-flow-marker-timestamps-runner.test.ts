/**
 * scripts/smoke-flow-marker-timestamps.js 的 runner 自测（flow-marker-timestamps code-r1 F3/F4/F5）。
 * 不覆盖任何规格用例 ID（SMOKE-core-452～453 的结论只由安装态执行写入 smoke-results.jsonl），只校验 runner 自身的判定路径：
 *   - 时间线判定拒绝非法日历日期、识别相差一纳秒的逆序（复用 CLI 的严格解析与全精度比较）；
 *   - 全局入口探测经受限执行器：缩短超时后及时失败，证据保留该命令；
 *   - 只有实际执行的结果行声明 target_environment，被身份用例阻断的行记 fail 但不声明。
 */
import { describe, expect, it } from 'vitest';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ts from '../src/lib/timestamp.js';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const runner = await import(join(REPO, 'scripts', 'smoke-flow-marker-timestamps.js'));

describe('flow-marker-timestamps smoke runner 自测', () => {
  it('时间线判定：非法日历日期被拒绝，亚毫秒逆序被识别，相等合法', () => {
    expect(runner.timelineProblem(ts, ['approved_at'], ['2028-02-30T12:00:00Z'])).toMatch(/不是合法/);
    expect(runner.timelineProblem(ts, ['started_at', 'completed_at'],
      ['2026-12-04T00:00:00.000100001Z', '2026-12-04T00:00:00.000100000Z'])).toMatch(/晚于/);
    expect(runner.timelineProblem(ts, ['started_at', 'completed_at'],
      ['2026-12-04T00:00:00.000100000Z', '2026-12-04T00:00:00.000100001Z'])).toBeNull();
    expect(runner.timelineProblem(ts, ['a', 'b'], ['2026-12-04T00:00:00.000Z', '2026-12-04T00:00:00.000Z'])).toBeNull();
    expect(runner.timelineProblem(ts, ['a'], ['2026-12-04T00:00:00.000Z'], Date.parse('2026-12-04T00:00:00.001Z'))).toMatch(/早于外部起点/);
    expect(runner.timelineProblem(ts, ['a'], ['2026-12-04T00:00:00'])).toMatch(/不是合法/);
  });

  it('全局入口探测：延迟返回的 npm 探测在缩短的超时内失败，证据保留命令', async () => {
    const started = Date.now();
    const r = await runner.resolveEntryBounded({
      commands: { prefix: [process.execPath, ['-e', 'setTimeout(() => {}, 20000)']], which: ['/bin/sh', ['-c', 'true']] },
      timeoutMs: 500,
    });
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(r.problem).toMatch(/npm prefix -g 超过 0.5 秒未返回/);
    expect(r.evidence.join('\n')).toContain('setTimeout(() => {}, 20000)');
    expect(r.evidence.join('\n')).toContain('"timedOut":true');
  }, 30_000);

  it('身份用例失败：452 实际执行并声明目标环境，被阻断的 453 记 fail 不声明', async () => {
    const cases = {
      'SMOKE-core-452': async () => { throw new Error('身份不符'); },
      'SMOKE-core-453': async () => ({ detail: '不应执行', evidence: [] }),
    };
    const out = await runner.dispatchCases('/nonexistent/entry.js', { candidate_version: '0.16.44' }, cases, ['SMOKE-core-452', 'SMOKE-core-453']);
    const r452 = out.get('SMOKE-core-452');
    const r453 = out.get('SMOKE-core-453');
    expect(r452.status).toBe('fail');
    expect(r453.status).toBe('fail');
    expect(r453.detail).toContain('本用例未执行');
    const ts0 = '2026-12-04T00:00:00.000Z';
    expect(runner.ledgerRecord('SMOKE-core-452', r452, ts0, 'test').target_environment).toBe('test');
    expect(runner.ledgerRecord('SMOKE-core-453', r453, ts0, 'test')).not.toHaveProperty('target_environment');
    // 前置失败（部署回执不符、入口无法定位）的行同样不声明
    expect(runner.ledgerRecord('SMOKE-core-452', { status: 'fail', executed: false, detail: 'x', evidence: [], duration_ms: 0 }, ts0, 'test'))
      .not.toHaveProperty('target_environment');
  });
});
