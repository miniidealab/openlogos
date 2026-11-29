/**
 * guard-runtime-state-exempt：安装态 smoke runner（scripts/smoke-guard-runtime-state-exempt.js）的判据，不落真实全局环境。
 * 规格：core-smoke-test-cases.md「OpenLogos 0.16.34 guard 事后检查排除运行时目录安装态 smoke（SMOKE-core-400～403）」。
 * 本文件的用例是 runner 自身的判据测试，不对应、也不写入任何 SMOKE 用例结果：行为用例以本仓构建的 cli/dist/index.js 为入口
 * 真实执行（sync 部署的引擎副本取自本仓分发源），身份用例以桩代替。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  APPROVED_VERSION, CASES, IDENTITY_CASE, OWNED, SLUG, approvedVersionProblem, cleanupScopes, deployedCandidate, dispatchCases,
  // @ts-expect-error smoke runner 为 ESM .js 脚本，无类型声明；以模块方式导入时不执行主流程
} from '../../scripts/smoke-guard-runtime-state-exempt.js';

vi.setConfig({ testTimeout: 600_000 });

const CLI = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'dist', 'index.js');
type Row = { status: string; detail: string; evidence: string[] };
type Case = (entry: string) => Promise<{ detail: string; evidence: string[] }>;
const dirs: string[] = [];
afterEach(() => { cleanupScopes(); while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true }); });

describe('安装态 smoke runner 判据：guard 事后检查排除运行时目录（不落真实全局环境）', () => {
  it('internal-grse-smoke-01: owned 用例、批准版本与部署前置', () => {
    expect(SLUG).toBe('guard-runtime-state-exempt');
    expect(OWNED).toEqual(['SMOKE-core-400', 'SMOKE-core-401', 'SMOKE-core-402', 'SMOKE-core-403']);
    expect(Object.keys(CASES)).toEqual(OWNED);
    expect(APPROVED_VERSION).toBe('0.16.34');
    expect(approvedVersionProblem('0.16.34', { candidate_version: '0.16.34' }, '0.16.34')).toBeNull();
    expect(approvedVersionProblem('0.16.33', { candidate_version: '0.16.33' }, '0.16.33')).toContain('0.16.34');
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'grse-runner-ledger-')));
    dirs.push(root);
    expect(deployedCandidate(root, SLUG, () => APPROVED_VERSION).missing).toContain(SLUG);
  });

  it('internal-grse-smoke-02: 行为用例 SMOKE-core-401～403 以构建产物为入口全部通过；身份失败时其余用例不执行', async () => {
    const cases: Record<string, Case> = { [IDENTITY_CASE]: async () => ({ detail: '身份用例以桩代替', evidence: [] }) };
    for (const id of OWNED.filter((x: string) => x !== IDENTITY_CASE)) cases[id] = CASES[id];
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
  });
});
