/**
 * select-eligible-test-files：安装态 smoke runner（scripts/smoke-select-eligible-test-files.js）的判据，不落真实全局环境。
 * 规格：core-smoke-test-cases.md「OpenLogos 0.16.31 按清单选测试文件安装态 smoke（SMOKE-core-380～384）」「四、自动化与证据要求」。
 * 本文件的用例是 runner 自身的判据测试，不对应、也不写入任何 SMOKE 用例结果：
 * 行为用例（SMOKE-core-381～384）以本仓构建的 cli/dist/index.js 为入口真实执行一遍，身份用例以桩代替。
 */
import { describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  APPROVED_VERSION, CASES, IDENTITY_CASE, OWNED, SLUG, approvedVersionProblem, cleanEnv, cleanupScopes, deployedCandidate, dispatchCases,
  LINKED_PACKAGES, fixtureDependencyProblems, fixtureP, helpOptions, specCodeBlock,
  // @ts-expect-error smoke runner 为 ESM .js 脚本，无类型声明；以模块方式导入时不执行主流程
} from '../../scripts/smoke-select-eligible-test-files.js';

vi.setConfig({ testTimeout: 300_000 });

const CLI = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'dist', 'index.js');
type Row = { status: string; detail: string; evidence: string[] };
type Case = (entry: string) => Promise<{ detail: string; evidence: string[] }>;
const pass: Case = async () => ({ detail: '通过', evidence: [] });
const receipt = { deploy_id: 'test-deploy', result: 'done', environment: 'test', candidate_version: APPROVED_VERSION, entry_realpath: CLI };

describe('安装态 smoke runner 判据：按清单选测试文件（不落真实全局环境）', () => {
  it('owned 用例与批准版本：四者必须相等', () => {
    expect(SLUG).toBe('select-eligible-test-files');
    expect(OWNED).toEqual(['SMOKE-core-380', 'SMOKE-core-381', 'SMOKE-core-382', 'SMOKE-core-383', 'SMOKE-core-384']);
    expect(Object.keys(CASES)).toEqual(OWNED);
    expect(APPROVED_VERSION).toBe('0.16.31');
    expect(approvedVersionProblem(APPROVED_VERSION, { candidate_version: APPROVED_VERSION }, APPROVED_VERSION)).toBeNull();
    const other = '0.16.32';
    const problem = approvedVersionProblem(other, { candidate_version: other }, other);
    expect(problem).toContain(APPROVED_VERSION);
    expect(problem).toContain(other);
    expect(approvedVersionProblem(APPROVED_VERSION, { candidate_version: other }, APPROVED_VERSION)).toContain('candidate_version');
    expect(approvedVersionProblem(APPROVED_VERSION, { candidate_version: APPROVED_VERSION }, null)).toContain('源码候选版本');
  });

  it('部署前置：没有本提案在 test 的成功部署记录时返回 missing（显式 skip），不判 fail', () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'openlogos-setf-ledger-')));
    try {
      const verdict = deployedCandidate(root, SLUG, () => APPROVED_VERSION);
      expect(verdict.missing).toContain(SLUG);
      expect(verdict.problem).toBeUndefined();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('子进程环境：清单变量一律显式设置或删除，不继承 runner 自身环境', () => {
    const saved = process.env.OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS;
    process.env.OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS = '["UT-INHERITED-1"]';
    try {
      expect(cleanEnv().OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS).toBeUndefined();
      expect(cleanEnv({ eligible: '[]' }).OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS).toBe('[]');
    } finally {
      if (saved === undefined) delete process.env.OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS;
      else process.env.OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS = saved;
    }
  });

  it('模板代码块取不到时抛错；帮助文字中的选项被完整识别', () => {
    expect(() => specCodeBlock('# 规范\n\n没有这个小节\n', '### Node 入口（vitest）')).toThrow('模板代码块取不到');
    expect(specCodeBlock('### A\n\n````js\nconst x = 1;\n````\n', '### A')).toBe('const x = 1;\n');
    const help = spawnSync(process.execPath, [CLI, 'select-tests', '--help'], { encoding: 'utf-8', env: cleanEnv() });
    expect(help.status).toBe(0);
    expect(helpOptions(help.stdout)).toEqual(['--exclude', '--format', '--include']);
  });

  it('行为用例 SMOKE-core-381～384 以构建产物为入口全部通过', async () => {
    const cases: Record<string, Case> = { ...(CASES as Record<string, Case>), [IDENTITY_CASE as string]: pass };
    // 夹具只按包链接依赖，不整目录链接（code-r1 F4）；SMOKE-core-384 自身断言缓存留在一次性项目内
    expect(LINKED_PACKAGES).toEqual(['vitest', 'typescript', '@types/node']);
    try {
      const rows = await dispatchCases(CLI, receipt, cases) as Map<string, Row>;
      expect(rows.get('SMOKE-core-384')!.evidence).toContain('fixture_dependency_problems=[]');
      for (const id of OWNED as string[]) {
        const row = rows.get(id)!;
        expect(row.status, `${id}: ${row.detail}\n${row.evidence.join('\n').slice(0, 4000)}`).toBe('pass');
      }
    } finally {
      cleanupScopes();
    }
  });

  it('依赖接法的判据：整目录链接到仓库依赖目录会被识别出来', () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'openlogos-setf-deps-')));
    try {
      // 反例：把整个 node_modules 链接到本仓 cli/node_modules（修复前的接法）
      symlinkSync(join(dirname(CLI), '..', 'node_modules'), join(root, 'node_modules'), 'dir');
      const problems = fixtureDependencyProblems(root, { ranVitest: false }) as string[];
      expect(problems.some(p => p.includes('是符号链接'))).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('身份用例失败时其余用例不执行；行为用例失败时保留清理前的失败证据', async () => {
    const stub: Record<string, Case> = Object.fromEntries((OWNED as string[]).map(id => [id, pass]));
    const blocked = await dispatchCases(CLI, receipt, {
      ...stub,
      [IDENTITY_CASE as string]: async () => { throw new Error('装入的版本不是本次批准的目标版本'); },
    }) as Map<string, Row>;
    expect(blocked.get(IDENTITY_CASE)!.status).toBe('fail');
    for (const id of (OWNED as string[]).filter(id => id !== IDENTITY_CASE)) {
      expect(blocked.get(id)!.status).toBe('fail');
      expect(blocked.get(id)!.detail).toContain('本用例未执行');
      expect(blocked.get(id)!.evidence).toContain(`blocked_by=${IDENTITY_CASE}`);
    }

    const roots: string[] = [];
    try {
      const rows = await dispatchCases(CLI, receipt, {
        ...stub,
        'SMOKE-core-381': async entry => {
          const fx = await fixtureP(entry, 'evidence');
          roots.push(fx.root);
          throw Object.assign(new Error('故意失败：核对失败证据'), { evidence: ['probe=evidence'] });
        },
      }) as Map<string, Row>;
      cleanupScopes();
      expect(roots).toHaveLength(1);
      expect(existsSync(roots[0])).toBe(false);
      const row = rows.get('SMOKE-core-381')!;
      expect(row.status).toBe('fail');
      expect(row.evidence).toContain('probe=evidence');
      // 夹具清理之后仍能从失败记录读到：完整命令输出（含 init），及各项记录的缺失说明
      expect(row.evidence.some(line => line.startsWith('artifact.command[0]=') && line.includes('"init"'))).toBe(true);
      expect(row.evidence.some(line => line.includes('.launches=') && line.includes('缺失'))).toBe(true);
      expect(row.evidence.some(line => line.includes('.eligible_raw=') && line.includes('缺失'))).toBe(true);
      expect(row.evidence.some(line => line.includes('.results=') && line.includes('缺失'))).toBe(true);
      expect(row.evidence.some(line => line.includes('.sentinels=[]'))).toBe(true);
    } finally {
      cleanupScopes();
    }
  });
});
