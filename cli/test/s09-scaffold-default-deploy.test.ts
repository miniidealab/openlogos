/**
 * default-deploy-env-and-spec-debt 切片 2：脚手架按提案默认环境预填部署（功能规格 §2.125.1；需求 AC-DEFAULT-DEPLOY-01～03）。
 * 用例 ID 与 logos/resources/test/core-S09-test-cases.md「S09 提案默认环境即默认部署测试（default-deploy-env-and-spec-debt）」
 * 严格对齐：UT-S09-573、UT-S09-574、ST-S09-226。
 * 夹具 DD：一次性 launched 项目，环境登记表按用例设置 proposal_default_env；执行本仓构建后的 cli/dist/index.js。
 * 测试结果由全局 OpenLogos reporter（vitest.config.ts 注册）写入 logos/resources/verify/test-results.jsonl。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stringify as stringifyYaml } from 'yaml';
import { makeTempRoot, scaffoldProject } from './helpers.js';
import { proposalTemplate, tasksTemplate } from '../src/i18n.js';
import { resolveProposalDeploymentDecision } from '../src/lib/proposal-lifecycle.js';
import { evaluateProposalStructure } from '../src/lib/plan-package-contract.js';

vi.setConfig({ testTimeout: 180_000 });

const CLI = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'dist', 'index.js');
const REGISTRY = ['logos', 'environments.yaml'];
const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

type Locale = 'zh' | 'en';
interface DdOpts {
  locale?: Locale;
  registry?: Record<string, unknown> | string | null;
  modules?: Array<{ id: string }>;
  gates?: Record<string, unknown>;
}
const ENVS = [
  { id: 'test', name: '测试', tier: 'test' },
  { id: 'staging', name: '预发', tier: 'staging' },
];

/** 夹具 DD：launched 项目；registry=null 不写登记表，字符串原样写入（用于非法登记表）。 */
function dd(opts: DdOpts = {}): string {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  scaffoldProject(root, { locale: opts.locale ?? 'zh' });
  const modules = (opts.modules ?? [{ id: 'core' }]).map(m => ({ ...m, name: m.id, lifecycle: 'launched' }));
  writeFileSync(join(root, 'logos', 'logos-project.yaml'), stringifyYaml({
    modules, ...(opts.gates ? { deployment_gates: opts.gates } : {}),
  }, { lineWidth: 0 }));
  if (opts.registry !== null && opts.registry !== undefined) {
    const text = typeof opts.registry === 'string' ? opts.registry : stringifyYaml(opts.registry, { lineWidth: 0 });
    writeFileSync(join(root, ...REGISTRY), text);
  }
  return root;
}
function cli(root: string, args: string[]) {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.NODE_ENV;
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: root, encoding: 'utf8', timeout: 120_000, env });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}
const read = (root: string, slug: string, file: string) => readFileSync(join(root, 'logos', 'changes', slug, file), 'utf8');
const registryWithDefault = { schema_version: 1, proposal_default_env: 'test', environments: ENVS };

describe('S09 脚手架按提案默认环境预填 — 单元测试', () => {
  it('UT-S09-573: 有适用默认环境时脚手架预填（中英文）', () => {
    for (const locale of ['zh', 'en'] as const) {
      const root = dd({ locale, registry: registryWithDefault });
      const r = cli(root, ['change', 'dd-demo']);
      expect(r.status, `${locale}: ${r.stderr}`).toBe(0);
      const proposal = read(root, 'dd-demo', 'proposal.md');
      const tasks = read(root, 'dd-demo', 'tasks.md');
      if (locale === 'zh') {
        expect(proposal).toContain('- 是否需要部署：是\n');
        expect(proposal).toContain('- 影响环境：test\n');
        expect(proposal).toMatch(/- 部署原因：\[已配置提案默认环境 test：.*「否」.*理由.*\]/);
        expect(tasks).toContain('## [deploy] 部署任务\n- [ ] 按已合并部署方案部署到 test');
      } else {
        expect(proposal).toContain('- Deployment required: yes\n');
        expect(proposal).toContain('- Affected environments: test\n');
        expect(proposal).toMatch(/- Deployment reason: \[Proposal default environment test is configured: .*\]/);
        expect(tasks).toContain('## [deploy] Deployment Tasks\n- [ ] Deploy to test');
      }
      // [delta]、[code] 段与既有模板相同
      expect(tasks.startsWith(tasksTemplate(locale, true))).toBe(true);
      // 部署任务只写目标环境与「按已合并部署方案」，不写死执行命令（test 未配置 deploy，openlogos deploy 会报 DEPLOY_NOT_CONFIGURED；code-r1 F2）
      const deploySection = tasks.slice(tasks.indexOf('## [deploy]'));
      expect(deploySection).toContain('test');
      expect(deploySection).not.toContain('openlogos deploy');
      // 部署原因保留脚手架占位时不是有效理由；替换为实际理由后通过（code-r1 F3）
      const reasonLabel = locale === 'zh' ? '- 部署原因：' : '- Deployment reason: ';
      const deploymentBody = (text: string) => text.slice(text.indexOf(locale === 'zh' ? '## 部署影响' : '## Deployment Impact'));
      const filled = proposal
        .replace(locale === 'zh' ? '- 是否涉及数据迁移：是 / 否' : '- Data migration involved: yes / no', locale === 'zh' ? '- 是否涉及数据迁移：否' : '- Data migration involved: no')
        .replace(locale === 'zh' ? '- 是否需要回滚预案：是 / 否' : '- Rollback plan required: yes / no', locale === 'zh' ? '- 是否需要回滚预案：否' : '- Rollback plan required: no')
        .replace(locale === 'zh' ? '- 是否需要 smoke：是 / 否' : '- Smoke required: yes / no', locale === 'zh' ? '- 是否需要 smoke：是' : '- Smoke required: yes');
      const codes = (text: string) => evaluateProposalStructure(text, 'proposal.md', locale).map(i => i.code);
      expect(deploymentBody(filled)).toContain(reasonLabel + '[');
      expect(codes(filled), `${locale} 占位理由`).toContain('proposal_deployment_fields_invalid');
      const withReason = filled.replace(new RegExp(`${reasonLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\[[^\n]*`), `${reasonLabel}${locale === 'zh' ? '发布脚手架改动' : 'ship the scaffold change'}`);
      expect(codes(withReason), `${locale} 实际理由`).not.toContain('proposal_deployment_fields_invalid');
      // 部署决定：需要部署、无冲突；占位的部署原因不当作已填写
      const decision = resolveProposalDeploymentDecision(join(root, 'logos', 'changes', 'dd-demo'));
      expect(decision.deployment_required, locale).toBe(true);
      expect(decision.deployment_decision_conflict, locale).toBe(false);
      expect(decision.deployment_reason, locale).toBeNull();
    }
  });

  it('UT-S09-574: 无适用默认环境时脚手架逐字不变', () => {
    const same = (root: string, slug: string, module: string, locale: Locale = 'zh') => {
      expect(read(root, slug, 'proposal.md')).toBe(proposalTemplate(locale, slug, module));
      expect(read(root, slug, 'tasks.md')).toBe(tasksTemplate(locale, true));
    };
    // ① 无登记表
    const a = dd({ registry: null });
    expect(cli(a, ['change', 'dd-demo']).status).toBe(0);
    same(a, 'dd-demo', 'core');
    // ② 登记表非法（默认环境指向未登记的 id）
    const b = dd({ registry: { schema_version: 1, proposal_default_env: 'nope', environments: ENVS } });
    const rb = cli(b, ['change', 'dd-demo']);
    expect(rb.status, rb.stderr).toBe(0);
    same(b, 'dd-demo', 'core');
    // ③ 合法但未配置 proposal_default_env
    const c = dd({ registry: { schema_version: 1, environments: ENVS } });
    expect(cli(c, ['change', 'dd-demo']).status).toBe(0);
    same(c, 'dd-demo', 'core');
    // ④ 两模块，test 只属于 web，为 core 建提案
    const d = dd({
      registry: registryWithDefault,
      modules: [{ id: 'core' }, { id: 'web' }],
      gates: { web: { environments: ['test'] } },
    });
    const list = cli(d, ['env', 'list', '--format', 'json']);
    expect(list.status, list.stderr).toBe(0);
    const data = JSON.parse(list.stdout.trim().split('\n').pop()!).data;
    const testEnv = (data.environments as Array<{ id: string; modules?: string[] }>).find(e => e.id === 'test');
    expect(testEnv?.modules).toEqual(['web']);
    const rd = cli(d, ['change', 'dd-demo', '--module', 'core']);
    expect(rd.status, rd.stderr).toBe(0);
    same(d, 'dd-demo', 'core');
  });
});

describe('S09 脚手架按提案默认环境预填 — 场景测试', () => {
  it('ST-S09-226: 端到端：默认部署与明确不部署', () => {
    // 先确认收到本次 change-lint 的有效 JSON 且 data.violations 为数组，再读违规码（code-r1 F4）
    const lintCodes = (root: string, slug: string): string[] => {
      const r = cli(root, ['change-lint', '--slug', slug, '--format', 'json']);
      expect([0, 2], r.stderr).toContain(r.status);
      const line = r.stdout.trim().split('\n').reverse().find(l => l.startsWith('{'));
      expect(line, `change-lint 输出 JSON：${r.stdout.slice(-300)}${r.stderr.slice(-300)}`).toBeTruthy();
      const env = JSON.parse(line!);
      expect(env.command).toBe('change-lint');
      expect(Array.isArray(env.data?.violations)).toBe(true);
      return env.data.violations.map((v: { code: string }) => v.code);
    };
    // ① 接受默认：部署一致性无违规、需要部署
    const a = dd({ registry: registryWithDefault });
    expect(cli(a, ['change', 'a-demo']).status).toBe(0);
    expect(lintCodes(a, 'a-demo')).not.toContain('deployment_decision_conflict');
    expect(resolveProposalDeploymentDecision(join(a, 'logos', 'changes', 'a-demo')).deployment_required).toBe(true);
    // ② 改为不部署、写明理由，但残留 [deploy] 段 → 冲突
    const b = dd({ registry: registryWithDefault });
    expect(cli(b, ['change', 'b-demo']).status).toBe(0);
    const bDir = join(b, 'logos', 'changes', 'b-demo');
    const bProposal = readFileSync(join(bDir, 'proposal.md'), 'utf8')
      .replace('- 是否需要部署：是\n', '- 是否需要部署：否\n')
      .replace(/- 部署原因：\[已配置提案默认环境[^\n]*\n/, '- 部署原因：本次只补规格文字，用户要求不部署\n');
    writeFileSync(join(bDir, 'proposal.md'), bProposal);
    expect(lintCodes(b, 'b-demo')).toContain('deployment_decision_conflict');
    expect(cli(b, ['change-lint', '--slug', 'b-demo', '--format', 'json']).status).toBe(2);
    // ③ 删除 [deploy] 段 → 无冲突、不需要部署
    const bTasks = readFileSync(join(bDir, 'tasks.md'), 'utf8').replace(/\n## \[deploy\][\s\S]*$/, '\n');
    writeFileSync(join(bDir, 'tasks.md'), bTasks);
    expect(lintCodes(b, 'b-demo')).not.toContain('deployment_decision_conflict');
    expect(resolveProposalDeploymentDecision(bDir).deployment_required).toBe(false);
    // ④ 用户指定 staging：影响环境、部署原因与 [deploy] 任务目标同步改写，不留指向 test 的待执行任务
    const c = dd({ registry: registryWithDefault });
    expect(cli(c, ['change', 'c-demo']).status).toBe(0);
    const cDir = join(c, 'logos', 'changes', 'c-demo');
    writeFileSync(join(cDir, 'proposal.md'), readFileSync(join(cDir, 'proposal.md'), 'utf8')
      .replace('- 影响环境：test\n', '- 影响环境：staging\n')
      .replace(/- 部署原因：\[已配置提案默认环境[^\n]*\n/, '- 部署原因：用户本次指定部署到 staging\n'));
    writeFileSync(join(cDir, 'tasks.md'), readFileSync(join(cDir, 'tasks.md'), 'utf8')
      .replace(/部署到 test$/m, '部署到 staging'));
    const proposal = readFileSync(join(cDir, 'proposal.md'), 'utf8');
    const tasks = readFileSync(join(cDir, 'tasks.md'), 'utf8');
    expect(proposal).toContain('- 影响环境：staging\n');
    const deployTasks = tasks.slice(tasks.indexOf('## [deploy]')).split('\n').filter(l => l.startsWith('- [ ]'));
    expect(deployTasks.length).toBeGreaterThan(0);
    expect(deployTasks.every(l => l.includes('staging') && !/\btest\b/.test(l))).toBe(true);
    expect(lintCodes(c, 'c-demo')).not.toContain('deployment_decision_conflict');
  });
});
