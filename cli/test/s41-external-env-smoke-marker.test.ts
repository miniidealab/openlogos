/**
 * external-env-definition code-r2 F1 回归：smoke 对提案 DEPLOY_DONE 只读取并分类一次。
 *
 * 用模块替身让第二次及以后的标记读取返回另一部署编号（模拟两次读取之间有新的部署标记落盘）：
 * 修复后整次 smoke 只读一次标记，已写入的冒烟证据 deploy_id 必然是核对过来源的那个编号。
 * 规范源：spec/environments.md §17.8。夹具沿用 smoke-manual-acceptance 的 S1 夹具（s46-manual-fixture）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { captureConsole, mockCwd, mockProcessExit, takeExitCode } from './helpers.js';
import { EXTERNAL_ENVIRONMENTS_VAR } from '../src/lib/environments.js';
import { deployDone, ledgerDeploy, head, ledgerRows, manualProject } from './s46-manual-fixture.js';

const reads = vi.hoisted(() => ({ count: 0, swapTo: null as string | null }));
vi.mock('../src/lib/lifecycle-gate.js', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../src/lib/lifecycle-gate.js')>();
  return {
    ...mod,
    readDeployDoneMarker: (...args: Parameters<typeof mod.readDeployDoneMarker>) => {
      reads.count += 1;
      const r = mod.readDeployDoneMarker(...args);
      if (reads.count >= 2 && reads.swapTo !== null && r.kind === 'valid') {
        return { ...r, marker: { ...r.marker, deploy_id: reads.swapTo } };
      }
      return r;
    },
  };
});
const { smoke } = await import('../src/commands/smoke.js');

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
  delete process.env[EXTERNAL_ENVIRONMENTS_VAR];
  reads.count = 0; reads.swapTo = null;
});

describe('S41 外部环境定义：smoke 标记单次读取（code-r2 F1）', () => {
  it('code-r2 F1：冒烟证据的 deploy_id 等于核对过来源的标记编号', async () => {
    const root = manualProject(cleanups, { prodManual: null, manualRows: [], manualSmoke: [] });
    const dir = mkdtempSync(join(tmpdir(), 'ol-eed-ext-'));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
    const path = join(dir, 'external.json');
    writeFileSync(path, JSON.stringify({ schema: 'openlogos/external-environments@1', source: 'test', environments: [{ id: 'prod', name: 'Team Production', tier: 'prod' }] }));
    process.env[EXTERNAL_ENVIRONMENTS_VAR] = path;
    const checked = deployDone(root); // 外部定义下登记的部署：与当前目标相容
    delete process.env[EXTERNAL_ENVIRONMENTS_VAR];
    ledgerDeploy(root, 'prod', 'd-repo-other', head(root)); // 同一环境 id 的仓库目标部署（与外部目标不相容）
    process.env[EXTERNAL_ENVIRONMENTS_VAR] = path;
    reads.count = 0; reads.swapTo = 'd-repo-other';
    const restore = mockCwd(root);
    const con = captureConsole();
    const exitSpy = mockProcessExit();
    try { await smoke('json', 'prod'); } catch { /* process.exit 桩抛出 */ } finally { con.restore(); exitSpy.mockRestore(); restore(); }
    takeExitCode();
    expect(reads.count, '一次 smoke 只读取一次 DEPLOY_DONE').toBe(1);
    const rows = ledgerRows(root).filter((r: any) => r.kind === 'smoke');
    expect(rows.length, JSON.stringify(con.errors)).toBeGreaterThan(0);
    for (const r of rows) expect(r.deploy_id).toBe(checked);
  }, 180_000);
});
