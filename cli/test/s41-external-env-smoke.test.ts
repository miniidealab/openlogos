/**
 * external-env-definition code-r1 修复回归：smoke 侧的外部环境定义（S41 / S19）。
 *
 * - code-r1 F1：提案标记所指部署属于同名环境的另一目标定义时，smoke 在运行前拒绝，不为旧部署追加证据。
 * - code-r1 F3：一次 smoke 运行只读取一次环境定义；运行期间外部定义变化，锁内复核仍按入口时的定义选取账本记录。
 *
 * 规范源：spec/environments.md §17.2、§17.8。夹具沿用 smoke-manual-acceptance 的 S1 夹具（s46-manual-fixture）。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { captureConsole, mockCwd, mockProcessExit, takeExitCode } from './helpers.js';
import { smoke } from '../src/commands/smoke.js';
import { EXTERNAL_ENVIRONMENTS_VAR } from '../src/lib/environments.js';
import { CLI_DIST } from './s19-module-env-fixtures.js';
import { deployDone, head, ledgerDeploy, ledgerManual, ledgerRows, manualProject } from './s46-manual-fixture.js';

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
  delete process.env[EXTERNAL_ENVIRONMENTS_VAR];
});

function extFile(environments: Array<Record<string, unknown>>): string {
  const dir = mkdtempSync(join(tmpdir(), 'ol-eed-ext-'));
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'external.json');
  writeExt(path, environments);
  return path;
}
function writeExt(path: string, environments: Array<Record<string, unknown>>): void {
  writeFileSync(path, JSON.stringify({ schema: 'openlogos/external-environments@1', source: 'test', environments }, null, 2));
}

const smokeRows = (root: string) => ledgerRows(root).filter((r: any) => r.kind === 'smoke');

async function inProcess(root: string, fn: () => unknown | Promise<unknown>): Promise<{ out: any; err: any }> {
  const restore = mockCwd(root);
  const con = captureConsole();
  const exitSpy = mockProcessExit();
  try { await fn(); } catch { /* process.exit 桩抛出 */ } finally {
    con.restore(); exitSpy.mockRestore(); restore();
  }
  takeExitCode();
  const last = (lines: string[]) => { for (let i = lines.length - 1; i >= 0; i--) { try { return JSON.parse(lines[i]); } catch { /* skip */ } } return null; };
  return { out: last(con.logs), err: last(con.errors ?? []) };
}

describe('S41 外部环境定义：smoke 侧的 code-r1 修复回归（external-env-definition）', () => {
  it('code-r1 F1：提案标记的旧目标部署不为新目标签发冒烟证据', () => {
    const root = manualProject(cleanups, { prodManual: null, manualRows: [], manualSmoke: [] });
    deployDone(root); // 仓库定义下登记 prod 的部署（DEPLOY_DONE + 账本）
    const before = smokeRows(root).length;
    const path = extFile([{ id: 'prod', name: 'Team Production', tier: 'prod', health: 'https://new.example.invalid/healthz' }]);
    const env = { ...process.env, [EXTERNAL_ENVIRONMENTS_VAR]: path, OPENLOGOS_SMOKE_ENV: '' };
    const r = spawnSync(process.execPath, [CLI_DIST, 'smoke', '--env', 'prod', '--format', 'json'], { cwd: root, encoding: 'utf-8', env });
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(1);
    const error = JSON.parse(r.stderr.trim().split('\n').pop()!).error;
    expect(error.code).toBe('SMOKE_DEPLOY_SUPERSEDED');
    expect(error.details?.reason).toBe('environment-target-changed');
    expect(smokeRows(root).length).toBe(before);
    // 对照：不设外部定义时同一提案照常冒烟（不因本检查被拒）
    const ok = spawnSync(process.execPath, [CLI_DIST, 'smoke', '--env', 'prod', '--format', 'json'], {
      cwd: root, encoding: 'utf-8', env: { ...process.env, OPENLOGOS_SMOKE_ENV: '' },
    });
    expect(ok.stderr).not.toContain('environment-target-changed');
  }, 180_000);

  it('code-r1 F3：运行期间外部定义变化时，锁内复核沿用入口时的定义', async () => {
    const root = manualProject(cleanups, { proposal: false });
    ledgerDeploy(root, 'prod', 'd1', head(root));
    ledgerManual(root, 'prod', 'd1', 'ST-S01-05');
    // 入口时的外部定义只覆盖仓库没有的 staging，prod 仍是仓库定义（开启人工验收）
    const path = extFile([{ id: 'staging', name: 'Team Staging', tier: 'staging' }]);
    process.env[EXTERNAL_ENVIRONMENTS_VAR] = path;
    const r = await inProcess(root, () => smoke('json', 'prod', {
      // 人工阶段取锁之前改写外部定义，使 prod 也被外部覆盖（若锁内重读定义，会改选外部来源的空账本聚合）
      beforeLedgerLock: () => writeExt(path, [
        { id: 'staging', name: 'Team Staging', tier: 'staging' },
        { id: 'prod', name: 'Team Production', tier: 'prod' },
      ]),
    }));
    expect(r.out?.data?.gate, JSON.stringify(r)).toEqual({ result: 'PENDING', reason: 'manual_acceptance_pending' });
    expect(smokeRows(root).pop()).toMatchObject({ result: 'pending', deploy_id: 'd1', manual_pending: ['SMOKE-core-901'] });
  }, 180_000);
});
