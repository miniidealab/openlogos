/**
 * 0.16.49 安装态 runner（scripts/smoke-delta-heading-depth.js）的身份核验回归（code-r1 F2）：
 * SMOKE-core-462 必须核验包根 package.json 的 name 为 @miniidealab/openlogos；不符时 462 判失败，463 不执行。
 * 本文件不对应测试规格中的 UT/ST ID（安装态用例本身由 openlogos smoke 执行并写 smoke-results.jsonl）。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeTempRoot } from './helpers.js';

const RUNNER = resolve(__dirname, '..', '..', 'scripts', 'smoke-delta-heading-depth.js');
const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

/** 伪安装包：入口打印批准版本；包名可设。其余字段与真实包同形到「定位包根」这一步为止。 */
function fakePackage(name: string): string {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  const pkg = join(root, 'lib', 'node_modules', '@miniidealab', 'openlogos');
  mkdirSync(join(pkg, 'dist'), { recursive: true });
  writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name, version: '0.16.49' }));
  writeFileSync(join(pkg, 'asset-manifest.json'), JSON.stringify({ version: '0.16.49' }));
  writeFileSync(join(pkg, 'dist', 'index.js'), "process.stdout.write('0.16.49\\n');\n");
  return join(pkg, 'dist', 'index.js');
}

async function dispatch(entry: string) {
  const m = await import(pathToFileURL(RUNNER).href);
  const deployed = { candidate_version: '0.16.49', deploy_id: 'fixture', ref: 'abc', ledger_ref_requested: 'abc', entry_realpath: entry, result: 'done', environment: 'test' };
  return m.dispatchCases(entry, deployed, m.CASES, m.OWNED) as Promise<Map<string, { status: string; executed: boolean; detail: string; evidence: string[] }>>;
}

describe('0.16.49 安装态 runner：SMOKE-core-462 核验包名（code-r1 F2）', () => {
  it('包名不符时 SMOKE-core-462 失败并点名包名，SMOKE-core-463 未执行', async () => {
    const out = await dispatch(fakePackage('@someone-else/openlogos'));
    const identity = out.get('SMOKE-core-462')!;
    expect(identity.status).toBe('fail');
    expect(identity.detail).toContain('name="@someone-else/openlogos"');
    expect(identity.detail).toContain('应为 @miniidealab/openlogos');
    const blocked = out.get('SMOKE-core-463')!;
    expect(blocked.status).toBe('fail');
    expect(blocked.executed).toBe(false);
    expect(blocked.evidence).toContain('blocked_by=SMOKE-core-462');
  });

  it('对照：包名正确时不报包名问题（其余字段缺失按各自检查失败）', async () => {
    const out = await dispatch(fakePackage('@miniidealab/openlogos'));
    const identity = out.get('SMOKE-core-462')!;
    expect(identity.detail).not.toContain('应为 @miniidealab/openlogos');
  });
});
