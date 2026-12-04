/**
 * default-deploy-env-and-spec-debt 切片 1：部署决定解析支持英文「Deployment Impact」（功能规格 §2.125.3；需求 AC-DEFAULT-DEPLOY-04、05）。
 * 用例 ID 与 logos/resources/test/core-S09-test-cases.md「S09 提案默认环境即默认部署测试（default-deploy-env-and-spec-debt）」
 * 严格对齐：UT-S09-575、UT-S09-576、UT-S09-577。
 * 解析与派生在进程内调用（resolveProposalDeploymentDecision、detectProposalStepViaFlow、runChangeLint），夹具为一次性目录。
 * 测试结果由全局 OpenLogos reporter（vitest.config.ts 注册）写入 logos/resources/verify/test-results.jsonl。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeTempRoot, registerCoreModule, scaffoldProject, withCompleteClarification } from './helpers.js';
import { parseProposalDeploymentDecision, resolveProposalDeploymentDecision } from '../src/lib/proposal-lifecycle.js';
import { detectProposalStepViaFlow } from '../src/lib/flow-derive.js';
import { runChangeLint } from '../src/lib/change-lint.js';
import { evaluateProposalStructure } from '../src/lib/plan-package-contract.js';

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

const SLUG = 'feat';
const DEPLOY_TASK = '## [deploy] 部署任务\n- [ ] 按已合并部署方案部署到 test\n';

function zhDeployment(required: string, smoke = '否', reason = '说明'): string {
  return ['## 部署影响', `- 是否需要部署：${required}`, `- 部署原因：${reason}`, '- 影响环境：test',
    '- 是否涉及数据迁移：否', '- 是否需要回滚预案：否', `- 是否需要 smoke：${smoke}`].join('\n');
}
function enDeployment(required: string, smoke = 'no', reason = 'explained'): string {
  return ['## Deployment Impact', `- Deployment required: ${required}`, `- Deployment reason: ${reason}`, '- Affected environments: test',
    '- Data migration involved: no', '- Rollback plan required: no', `- Smoke required: ${smoke}`].join('\n');
}
function zhProposal(deployment: string): string {
  return withCompleteClarification([
    `# 变更提案：${SLUG}`, '', '## 变更原因', '需要新能力。', '', '## 变更类型', '设计级', '',
    '## 变更范围', '- 影响的功能规格：core-01-feature-specs', '', deployment, '',
    '## 变更概述', '概述。', '', '## 复用测试 ID', '', '- UT-S09-28 — 回归覆盖',
  ].join('\n'));
}
function enProposal(deployment: string): string {
  return [
    `# Change Proposal: ${SLUG}`, '', '## Reason', 'Needs a new capability.', '', '## Change Type', 'Design', '',
    '## Scope', '- Affected feature specs: core-01-feature-specs', '', deployment, '',
    '## Summary', 'Summary.', '', '## Reused Test IDs', '', '- UT-S09-28 — regression',
  ].join('\n');
}

/** 一次性项目 + 提案目录；markers 为空文件标记。 */
function proposalDir(opts: { proposal: string; tasks: string; markers?: string[] }): { root: string; dir: string } {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  scaffoldProject(root, { locale: 'zh' });
  registerCoreModule(root, 'launched');
  const dir = join(root, 'logos', 'changes', SLUG);
  mkdirSync(join(dir, 'deltas'), { recursive: true });
  writeFileSync(join(root, 'logos', '.openlogos-guard'),
    JSON.stringify({ activeChange: SLUG, module: 'core', createdAt: '2026-12-04T00:00:00.000Z' }));
  writeFileSync(join(dir, 'proposal.md'), opts.proposal);
  writeFileSync(join(dir, 'tasks.md'), opts.tasks);
  for (const mk of opts.markers ?? []) writeFileSync(join(dir, mk), '');
  const mergedTestDir = join(root, 'logos', 'resources', 'test');
  mkdirSync(mergedTestDir, { recursive: true });
  writeFileSync(join(mergedTestDir, 'core-S09-test-cases.md'), '| ID | 用例 |\n|---|---|\n| UT-S09-28 | 回归 |\n');
  return { root, dir };
}
const tasksWith = (deploy: boolean) => `# 任务\n\n## [delta] 规格变更\n- [x] d\n\n## [code] 代码实现\n${deploy ? `\n${DEPLOY_TASK}` : ''}`;

describe('S09 英文部署决定 — 单元测试', () => {
  it('UT-S09-575: 部署决定解析：中英文三种结果', () => {
    const arms = [
      { lang: 'zh', yes: zhProposal(zhDeployment('是', '是')), no: zhProposal(zhDeployment('否')) },
      { lang: 'en', yes: enProposal(enDeployment('yes', 'yes')), no: enProposal(enDeployment('no')) },
    ];
    for (const arm of arms) {
      // ① 是 / yes + [deploy]
      const a = proposalDir({ proposal: arm.yes, tasks: tasksWith(true) });
      const ra = resolveProposalDeploymentDecision(a.dir);
      expect(ra.deployment_required, arm.lang).toBe(true);
      expect(ra.deployment_decision_source, arm.lang).toBe('proposal');
      expect(ra.deployment_decision_conflict, arm.lang).toBe(false);
      expect(ra.smoke_required, `${arm.lang} Smoke required: yes`).toBe(true);
      // ② 否 / no + 无 [deploy]
      const b = proposalDir({ proposal: arm.no, tasks: tasksWith(false) });
      const rb = resolveProposalDeploymentDecision(b.dir);
      expect(rb.deployment_required, arm.lang).toBe(false);
      expect(rb.deployment_decision_conflict, arm.lang).toBe(false);
      // ③ 否 / no + 残留 [deploy]：冲突，由 change-lint L5 阻断
      const c = proposalDir({ proposal: arm.no, tasks: tasksWith(true) });
      const rc = resolveProposalDeploymentDecision(c.dir);
      expect(rc.deployment_required, arm.lang).toBe(false);
      expect(rc.deployment_decision_conflict, arm.lang).toBe(true);
      const lint = runChangeLint(c.root, c.dir, SLUG);
      expect(lint.ok, `${arm.lang}: ${JSON.stringify(lint).slice(0, 300)}`).toBe(true);
      if (lint.ok) expect(lint.violations.map(v => v.code), arm.lang).toContain('deployment_decision_conflict');
    }
    // 英文取值带分号说明（plan 完成合同同样接受）：按 yes / no 取值，与完成校验同一判据（code-r1 F1）
    const semi = enProposal(enDeployment('no; documentation only', 'no; nothing to verify', 'spec-only change'));
    expect(evaluateProposalStructure(semi, 'proposal.md', 'en').map(i => i.code)).not.toContain('proposal_deployment_fields_invalid');
    const d = proposalDir({ proposal: semi, tasks: tasksWith(true) });
    const rd = resolveProposalDeploymentDecision(d.dir);
    expect(rd).toMatchObject({ deployment_required: false, smoke_required: false, deployment_decision_source: 'proposal', deployment_decision_conflict: true });
    const lintD = runChangeLint(d.root, d.dir, SLUG);
    expect(lintD.ok).toBe(true);
    if (lintD.ok) expect(lintD.violations.map(v => v.code)).toContain('deployment_decision_conflict');
    expect(parseProposalDeploymentDecision(enProposal(enDeployment('yes; after review', 'yes; after release')))).toMatchObject({ deployment_required: true, smoke_required: true });
  });

  it('UT-S09-576: 中文解析逐字不变', () => {
    // 字段重复 → 不可解析
    const dup = zhProposal(`${zhDeployment('是')}\n- 是否需要部署：否`);
    expect(parseProposalDeploymentDecision(dup)).toBeNull();
    // 括注取值按「是」
    expect(parseProposalDeploymentDecision(zhProposal(zhDeployment('是（发布后验证）')))?.deployment_required).toBe(true);
    // 模板占位「是 / 否」与「部署原因」占位 → 全部为 null 时不可解析
    const placeholder = zhProposal(['## 部署影响', '- 是否需要部署：是 / 否', '- 部署原因：[说明为什么需要或不需要部署]',
      '- 是否需要 smoke：是 / 否'].join('\n'));
    expect(parseProposalDeploymentDecision(placeholder)).toBeNull();
    // 缺「部署影响」章节（也无英文章节）→ null，有 [deploy] 任务时回退 tasks 源
    const missing = ['# 变更提案：feat', '', '## 变更原因', '原因。', '', '## 变更概述', '概述。'].join('\n');
    expect(parseProposalDeploymentDecision(missing)).toBeNull();
    const fb = proposalDir({ proposal: missing, tasks: tasksWith(true) });
    expect(resolveProposalDeploymentDecision(fb.dir, { smoke_required: true })).toMatchObject({
      deployment_required: true, deployment_decision_source: 'tasks', smoke_required: true,
    });
    // 中文章节与英文章节并存时以中文为准（英文只在中文缺失时生效）
    const both = zhProposal(`${zhDeployment('否')}\n\n${enDeployment('yes')}`);
    expect(parseProposalDeploymentDecision(both)?.deployment_required).toBe(false);
    // 英文：模板占位与非法取值不可解析，字段名大小写不敏感
    expect(parseProposalDeploymentDecision(enProposal(enDeployment('yes / no', 'yes / no', '[Explain why deployment is or is not required]')))).toBeNull();
    expect(parseProposalDeploymentDecision(enProposal(enDeployment('maybe', 'maybe', '[Explain why deployment is or is not required]')))).toBeNull();
    expect(parseProposalDeploymentDecision(enProposal(enDeployment('YES (after release)', 'No')))).toMatchObject({ deployment_required: true, smoke_required: false });
    expect(parseProposalDeploymentDecision(enProposal(`${enDeployment('yes')}\n- deployment required: no`))).toBeNull();
  });

  it('UT-S09-577: 升级前已存在的英文提案按提案字段派生', () => {
    const DEP = { deployment_required: true, smoke_required: true };
    const tasks = '# 任务\n\n## [delta] 规格变更\n- [x] d\n\n## [deploy] 部署\n- [x] 按已合并部署方案部署到 test\n';
    const f = proposalDir({ proposal: enProposal(enDeployment('yes', 'no')), tasks, markers: ['VERIFY_PASS'] });
    const decision = resolveProposalDeploymentDecision(f.dir, DEP);
    expect(decision.deployment_decision_source).toBe('proposal');
    expect(decision.smoke_required).toBe(false);
    writeFileSync(join(f.dir, 'DEPLOY_DONE'), '');
    expect(detectProposalStepViaFlow(f.dir, DEP)).toBe('deploy-done');
    // 对照：同一夹具去掉英文声明（等价于本版之前读不到）→ 回退 tasks、取模块默认冒烟 → ready-to-smoke
    const legacy = proposalDir({ proposal: enProposal('## Notes\n- none'), tasks, markers: ['VERIFY_PASS', 'DEPLOY_DONE'] });
    expect(resolveProposalDeploymentDecision(legacy.dir, DEP).deployment_decision_source).toBe('tasks');
    expect(detectProposalStepViaFlow(legacy.dir, DEP)).toBe('ready-to-smoke');
  });
});
