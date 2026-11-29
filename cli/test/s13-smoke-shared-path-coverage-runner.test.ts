/**
 * shared-path-declared-coverage：安装态 smoke runner（scripts/smoke-shared-path-coverage.js）的判据，不落真实全局环境。
 * 规格：core-smoke-test-cases.md「OpenLogos 0.16.33 共享路径覆盖声明安装态 smoke（SMOKE-core-393～399）」「四、自动化与证据要求」。
 * 本文件的用例是 runner 自身的判据测试，不对应、也不写入任何 SMOKE 用例结果：
 * 行为用例以本仓构建的 cli/dist/index.js 为入口真实执行，身份用例以桩代替；反例以包装入口制造「字段正确但 verify 退出 1」
 * 与「清单正确但测试入口没有留下执行记录」，核对 runner 判 fail（code-r1 F2）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  APPROVED_VERSION, CASES, IDENTITY_CASE, OWNED, SLUG, cleanupScopes, deployedCandidate, dispatchCases,
  // @ts-expect-error smoke runner 为 ESM .js 脚本，无类型声明；以模块方式导入时不执行主流程
} from '../../scripts/smoke-shared-path-coverage.js';

vi.setConfig({ testTimeout: 600_000 });

const CLI = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'dist', 'index.js');
type Row = { status: string; detail: string; evidence: string[] };
type Case = (entry: string) => Promise<{ detail: string; evidence: string[] }>;
const identityStub: Case = async () => ({ detail: '身份用例以桩代替', evidence: [] });
const receipt = { deploy_id: 'test-deploy', result: 'done', environment: 'test', candidate_version: APPROVED_VERSION, entry_realpath: CLI };
const dirs: string[] = [];
afterEach(() => { cleanupScopes(); while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true }); });

/** 包装入口：除 verify 外原样转交构建后的 CLI；verify 按 mode 制造反例。 */
function wrapper(mode: 'exit1' | 'no-executed'): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'spdc-runner-wrap-')));
  dirs.push(dir);
  const path = join(dir, 'wrap.mjs');
  writeFileSync(path, `import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
const args = process.argv.slice(2);
if (args[0] === 'verify' && ${JSON.stringify(mode)} === 'no-executed') {
  // 测试入口照常收清单、写结果，但不再留下执行记录
  const p = 'tools/spdc-entry.mjs';
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('fs.writeFileSync(executedFile, JSON.stringify(run));', ''));
}
const r = spawnSync(process.execPath, [${JSON.stringify(CLI)}, ...args], { stdio: 'inherit' });
process.exit(args[0] === 'verify' && ${JSON.stringify(mode)} === 'exit1' ? 1 : (r.status ?? 1));
`);
  return path;
}
async function runCase(entry: string, id: string): Promise<Row> {
  const out: Map<string, Row> = await dispatchCases(entry, receipt, { [IDENTITY_CASE]: identityStub, [id]: CASES[id] as Case });
  return out.get(id)!;
}

describe('安装态 smoke runner 判据：共享路径的覆盖声明（不落真实全局环境）', () => {
  it('internal-spdc-smoke-01: owned 用例、批准版本与部署前置', () => {
    expect(SLUG).toBe('shared-path-declared-coverage');
    expect(OWNED).toEqual(['SMOKE-core-393', 'SMOKE-core-394', 'SMOKE-core-395', 'SMOKE-core-396', 'SMOKE-core-397', 'SMOKE-core-398', 'SMOKE-core-399']);
    expect(Object.keys(CASES)).toEqual(OWNED);
    expect(APPROVED_VERSION).toBe('0.16.33');
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'spdc-runner-ledger-')));
    dirs.push(root);
    expect(deployedCandidate(root, SLUG, () => APPROVED_VERSION).missing).toContain(SLUG);
  });

  it('internal-spdc-smoke-02: 行为用例 SMOKE-core-394～399 以构建产物为入口全部通过', async () => {
    const cases: Record<string, Case> = { [IDENTITY_CASE]: identityStub };
    for (const id of OWNED.filter((x: string) => x !== IDENTITY_CASE)) cases[id] = CASES[id];
    const out: Map<string, Row> = await dispatchCases(CLI, receipt, cases);
    for (const id of OWNED) expect(out.get(id)?.status, `${id} ${out.get(id)?.detail}`).toBe('pass');
  });

  it('internal-spdc-smoke-03: 反例：字段正确但 verify 退出 1 时判 fail', async () => {
    const row = await runCase(wrapper('exit1'), 'SMOKE-core-395');
    expect(row.status).toBe('fail');
    expect(row.detail).toContain('退出码 1');
  });

  it('internal-spdc-smoke-04: 反例：清单正确但测试入口没有留下执行记录时判 fail', async () => {
    const row = await runCase(wrapper('no-executed'), 'SMOKE-core-395');
    expect(row.status).toBe('fail');
    expect(row.detail).toContain('执行记录');
  });
});
