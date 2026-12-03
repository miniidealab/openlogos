/**
 * S13 分层验收完整档的受影响场景只认有 delta 的场景（layered-two-tier-scope，切片 2）。
 *
 * 覆盖 UT-S13-452、UT-S13-453，对应功能规格 §2.121.3，场景 S13 EX-13.181、EX-13.182，需求 AC-LAYERED-TWO-TIER-03。
 * 以夹具 LV / SC（cli/test/golden/s13-layered-fixture.mjs）与真实 CLI 执行 verify，读入口调用记录与验收报告。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S13）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTestChangeSet } from '../src/lib/test-change-set.js';
import {
  P_DEFAULT, createLv, declarationYaml, destroyLv, mainPathSection, runVerify, table,
} from './golden/s13-layered-fixture.mjs';

vi.setConfig({ testTimeout: 180_000 });

const CLI = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'dist', 'index.js');

type Lv = ReturnType<typeof createLv>;
const made: Lv[] = [];
afterEach(() => { while (made.length) destroyLv(made.pop()!); });
function lv(opts: Record<string, unknown> = {}): Lv {
  const f = createLv({ buildTestChangeSet, ...opts });
  made.push(f);
  return f;
}
const verify = (f: Lv) => runVerify(CLI, f);
const executedOf = (run: { calls: any[] }): string[] => Array.from(new Set(run.calls.flatMap(c => c.executed as string[]))).sort();
const sourcesOf = (data: any, id: string) => data.layers.affected.scenarios.find((s: any) => s.id === id)?.sources;

const SC_DOCS = {
  'core-S08-test-cases.md': table(['UT-S08-01', 'UT-S08-02', 'UT-S08-03 [manual]']),
  'core-S09-test-cases.md': table(['UT-S09-01 [manual]']),
};
const S08 = ['UT-S08-01', 'UT-S08-02'];

describe('S13 分层验收完整档 — 受影响场景只认有 delta 的场景', () => {
  it('UT-S13-452: 完整档：只来自声明的场景不额外纳入用例，其中的主链路用例照常执行', () => {
    const f = lv({ docs: { 'core-S02-test-cases.md': table(['UT-S02-01', 'UT-S02-02']) + mainPathSection(['UT-S02-01']) } });
    const run = verify(f);
    expect(run.status, run.stderr).toBe(0);
    expect(run.data.layers.tier).toBe('full');
    expect(executedOf(run)).toEqual(['UT-S01-01', 'UT-S01-02', 'UT-S01-03', 'UT-S01-04', 'UT-S02-01', 'UT-S03-01']);
    expect(executedOf(run)).not.toContain('UT-S02-02');
    expect(sourcesOf(run.data, 'S02')).toEqual(['declared']);
    for (const id of ['UT-S02-01', 'UT-S02-02']) expect(run.data.layers.affected.ids, id).not.toContain(id);
    expect(run.data.layers.main_path.ids).toContain('UT-S02-01');
    expect(run.report).toMatch(/只来自声明的场景 \/ Declared only：S02（该声明未额外纳入用例/);
    expect(run.report).not.toContain('本次未执行');
  });

  it('UT-S13-453: 完整档：共享路径覆盖的场景没有 delta 时整场执行，只声明时不执行', () => {
    const declaration = declarationYaml({ scenarios: ['S08'] });
    // ① 共享路径覆盖 S08，提案期间修改 infra/router.toml
    const covered = lv({
      layered: { enabled: true, shared_paths: [{ path: 'infra/**', covered_by: ['S08'] }] },
      docs: SC_DOCS, declaration, changes: { 'infra/router.toml': 'a = 1\n' },
    });
    const a = verify(covered);
    expect(a.status, a.stderr).toBe(0);
    expect(sourcesOf(a.data, 'S08')).toContain('shared_path');
    for (const id of S08) expect(executedOf(a), id).toContain(id);
    for (const id of P_DEFAULT) expect(executedOf(a), id).toContain(id);

    // ② 不配置 shared_paths、不改 infra/：S08 只来自声明，不执行
    const declared = lv({ docs: SC_DOCS, declaration });
    const b = verify(declared);
    expect(b.status, b.stderr).toBe(0);
    expect(sourcesOf(b.data, 'S08')).toEqual(['declared']);
    for (const id of S08) expect(executedOf(b), id).not.toContain(id);
    expect(executedOf(b)).toEqual([...P_DEFAULT].sort());
  });
});
