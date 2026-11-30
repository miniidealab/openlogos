/**
 * verify-precheck-not-loop-iter：安装态 smoke runner（scripts/smoke-verify-precheck-not-loop-iter.js）的判据，不落真实全局环境。
 * 规格：core-smoke-test-cases.md「OpenLogos 0.16.36 环境与分层问题不计入修复迭代安装态 smoke（SMOKE-core-408～411）」。
 * 本文件的用例是 runner 自身的判据测试，不对应、也不写入任何 SMOKE 用例结果：行为用例以本仓构建的 cli/dist/index.js 为入口
 * 真实执行，身份用例以桩代替。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  APPROVED_VERSION, CASES, DEPENDENT_CASES, IDENTITY_CASE, OWNED, SLUG, approvedVersionProblem, cleanupScopes, deployedCandidate, dispatchCases,
  // @ts-expect-error smoke runner 为 ESM .js 脚本，无类型声明；以模块方式导入时不执行主流程
} from '../../scripts/smoke-verify-precheck-not-loop-iter.js';

vi.setConfig({ testTimeout: 600_000 });

const CLI = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'dist', 'index.js');
type Row = { status: string; detail: string; evidence: string[] };
type Case = (entry: string) => Promise<{ detail: string; evidence: string[] }>;
const dirs: string[] = [];
afterEach(() => { cleanupScopes(); while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true }); });

describe('安装态 smoke runner 判据：环境与分层问题不计入修复迭代（不落真实全局环境）', () => {
  it('internal-vpnl-smoke-01: owned 用例、批准版本、依赖关系与部署前置', () => {
    expect(SLUG).toBe('verify-precheck-not-loop-iter');
    expect(OWNED).toEqual(['SMOKE-core-408', 'SMOKE-core-409', 'SMOKE-core-410', 'SMOKE-core-411']);
    expect(Object.keys(CASES)).toEqual(OWNED);
    expect(IDENTITY_CASE).toBe('SMOKE-core-408');
    expect(DEPENDENT_CASES).toEqual({ 'SMOKE-core-410': 'SMOKE-core-409', 'SMOKE-core-411': 'SMOKE-core-410' });
    expect(APPROVED_VERSION).toBe('0.16.36');
    expect(approvedVersionProblem('0.16.36', { candidate_version: '0.16.36' }, '0.16.36')).toBeNull();
    expect(approvedVersionProblem('0.16.35', { candidate_version: '0.16.35' }, '0.16.35')).toContain('0.16.36');
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'vpnl-runner-ledger-')));
    dirs.push(root);
    expect(deployedCandidate(root, SLUG, () => APPROVED_VERSION).missing).toContain(SLUG);
  });

  it('internal-vpnl-smoke-02: 行为用例以构建产物为入口全部通过；身份失败时其余不执行；依赖链失败时后续不执行', async () => {
    const stub: Case = async () => ({ detail: '身份用例以桩代替', evidence: [] });
    const cases: Record<string, Case> = { ...CASES, [IDENTITY_CASE]: stub };
    const out: Map<string, Row> = await dispatchCases(CLI, { candidate_version: APPROVED_VERSION }, cases);
    for (const id of OWNED) expect(out.get(id)?.status, `${id} ${out.get(id)?.detail}`).toBe('pass');

    const blocked: Map<string, Row> = await dispatchCases(CLI, { candidate_version: APPROVED_VERSION }, {
      ...cases, [IDENTITY_CASE]: async () => { throw new Error('身份不符'); },
    });
    expect(blocked.get(IDENTITY_CASE)?.status).toBe('fail');
    for (const id of OWNED.filter((x: string) => x !== IDENTITY_CASE)) {
      expect(blocked.get(id)?.status).toBe('fail');
      expect(blocked.get(id)?.detail).toContain('本用例未执行');
    }

    const dependent: Map<string, Row> = await dispatchCases(CLI, { candidate_version: APPROVED_VERSION }, {
      ...cases, 'SMOKE-core-409': async () => { throw new Error('夹具未进入循环'); },
    });
    expect(dependent.get('SMOKE-core-409')?.status).toBe('fail');
    for (const id of ['SMOKE-core-410', 'SMOKE-core-411']) {
      expect(dependent.get(id)?.status).toBe('fail');
      expect(dependent.get(id)?.detail).toContain('本用例未执行');
    }
    expect(dependent.get('SMOKE-core-410')?.detail).toContain('SMOKE-core-409');
    expect(dependent.get('SMOKE-core-411')?.detail).toContain('SMOKE-core-410');
  });
});
