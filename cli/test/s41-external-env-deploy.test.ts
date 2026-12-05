/**
 * external-env-definition 切片 2：按外部定义部署的来源留痕、脱敏与账本互认（S41，Team #34 第 1 项）。
 *
 * 覆盖 UT-S41-46～UT-S41-51、ST-S41-10（logos/resources/test/core-S41-test-cases.md「外部环境定义测试（external-env-definition）」）。
 * 规范源：spec/environments.md §17.4 ⑦、§17.7、§17.8。
 *
 * 夹具 XE：一次性 launched git 项目，登记表与可执行脚本在同一次初始提交中，无 ready-to-deploy 提案，部署类命令显式
 * --channel version --ref <提交>。夹具 XP：在 XE 基础上加已通过验收、有 [deploy] 任务、ready-to-deploy 的活跃提案，
 * 走 --channel proposal。外部定义写在项目之外的临时目录，只经子进程环境传入；密钥均为固定占位值（不敏感）。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S41）。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { stringify as stringifyYaml } from 'yaml';
import { makeTempRoot, writeLoopPass } from './helpers.js';
import { DEPLOY_LEDGER_REL, DEPLOY_PENDING_REL, ENV_REGISTRY_REL, EXTERNAL_ENVIRONMENTS_VAR } from '../src/lib/environments.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = resolve(HERE, '../dist/index.js');
const TIMEOUT = 180_000;
const SLUG = 'ship-it';
const REPORT_REL = 'logos/resources/verify/deployment-report.md';
const PLAN_REL = 'logos/resources/prd/3-technical-plan/3-deployment/core-01-deployment-plan.md';
const EXT_PLACEHOLDER = 'xe-ext-placeholder-0001';
const REPO_PLACEHOLDER = 'xe-repo-placeholder-0001';
const EXT_ONLY_PLACEHOLDER = 'xe-ext-only-placeholder-0001';

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

const OK_SCRIPT = '#!/bin/sh\necho "deploy $OPENLOGOS_DEPLOY_ENV repo=$REPO_ONLY_TOKEN ext=$EXT_TOKEN"\n';
const SCRIPT_CFG = { mode: 'script', script: 'deploy/ok.sh' };

function put(root: string, rel: string, content: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
}

function git(root: string, args: string[]): string {
  const r = spawnSync('git', args, {
    cwd: root, encoding: 'utf-8',
    env: { ...process.env, GIT_AUTHOR_NAME: 'xe', GIT_AUTHOR_EMAIL: 'xe@example.invalid', GIT_COMMITTER_NAME: 'xe', GIT_COMMITTER_EMAIL: 'xe@example.invalid' },
  });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

interface Fx { root: string; extDir: string }

interface FxOpts {
  environments: Array<Record<string, unknown>>;
  /** 夹具 XP：ready-to-deploy 的活跃提案与部署报告。 */
  proposal?: boolean;
  locale?: 'en' | 'zh';
  files?: Record<string, { content: string; exec?: boolean }>;
}

function fixture(opts: FxOpts): Fx {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  const ext = makeTempRoot();
  cleanups.push(ext.cleanup);
  put(root, 'logos/logos.config.json', JSON.stringify({ name: 'xe', locale: opts.locale ?? 'en', description: '', documents: {} }, null, 2));
  put(root, 'logos/logos-project.yaml', stringifyYaml({
    project: { name: 'xe' },
    modules: [{ id: 'core', name: 'Core', lifecycle: 'launched' }],
    deployment_gates: { core: { deployment_required: true, smoke_required: false } },
  }, { lineWidth: 0 }));
  put(root, 'deploy/ok.sh', OK_SCRIPT);
  chmodSync(join(root, 'deploy/ok.sh'), 0o755);
  for (const [rel, f] of Object.entries(opts.files ?? {})) {
    put(root, rel, f.content);
    if (f.exec) chmodSync(join(root, rel), 0o755);
  }
  put(root, '.gitignore', 'logos/.openlogos-runtime/\n');
  put(root, ENV_REGISTRY_REL, stringifyYaml({ schema_version: 1, environments: opts.environments }, { lineWidth: 0 }));
  if (opts.proposal) {
    const dir = join(root, 'logos/changes', SLUG);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'proposal.md'), [
      '# 变更提案：ship-it', '', '## 部署影响', '- 是否需要部署：是', '- 部署原因：发布', '- 影响环境：生产',
      '- 是否涉及数据迁移：否', '- 是否需要回滚预案：是', '- 是否需要 smoke：否', '', '## 变更概述', '发布。',
    ].join('\n'));
    writeFileSync(join(dir, 'tasks.md'), ['# 实现任务', '', '## [code] 代码实现', '- [x] 改代码', '', '## [deploy] 部署任务', '- [ ] 发布'].join('\n'));
    writeFileSync(join(dir, 'VERIFY_PASS'), '');
    writeLoopPass(dir);
    put(root, 'logos/.openlogos-guard', JSON.stringify({ activeChange: SLUG, module: 'core', createdAt: new Date().toISOString() }));
    put(root, REPORT_REL, '# Deployment Report\n\nhistory\n');
  }
  git(root, ['init', '-q']);
  git(root, ['add', '-A']);
  git(root, ['commit', '-qm', 'v1']);
  return { root, extDir: ext.root };
}

function external(f: Fx, doc: unknown, name = 'external.json'): string {
  const path = join(f.extDir, name);
  writeFileSync(path, JSON.stringify(doc, null, 2));
  return path;
}

const extDoc = (environments: Array<Record<string, unknown>>) => ({ schema: 'openlogos/external-environments@1', source: 'runlogos-team', environments });

function cli(f: Fx, args: string[], externalPath?: string, extra: Record<string, string> = {}): { status: number | null; stdout: string; stderr: string } {
  const env: NodeJS.ProcessEnv = {
    ...process.env, NO_COLOR: '1', OPENLOGOS_SMOKE_ENV: '',
    EXT_TOKEN: EXT_PLACEHOLDER, REPO_ONLY_TOKEN: REPO_PLACEHOLDER, EXT_ONLY_TOKEN: EXT_ONLY_PLACEHOLDER, ...extra,
  };
  delete env[EXTERNAL_ENVIRONMENTS_VAR];
  if (externalPath !== undefined) env[EXTERNAL_ENVIRONMENTS_VAR] = externalPath;
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: f.root, encoding: 'utf-8', timeout: 120_000, env });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

function json(f: Fx, args: string[], externalPath?: string, extra: Record<string, string> = {}) {
  const r = cli(f, [...args, '--format', 'json'], externalPath, extra);
  let data: any = null;
  let error: any = null;
  try { data = JSON.parse(r.stdout.trim().split('\n').pop()!).data; } catch { /* 失败路径无 stdout */ }
  try { error = JSON.parse(r.stderr.trim().split('\n').pop()!).error; } catch { /* 成功路径无 stderr envelope */ }
  return { ...r, data, error };
}

function ledger(f: Fx): Array<Record<string, any>> {
  const p = join(f.root, DEPLOY_LEDGER_REL);
  return existsSync(p) ? readFileSync(p, 'utf-8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
}

const fileSha = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const pendingOf = (f: Fx, env: string) => JSON.parse(readFileSync(join(f.root, DEPLOY_PENDING_REL, `${env}.json`), 'utf-8'));

function commit(f: Fx, label: string): string {
  put(f.root, 'payload.txt', `${label}\n`);
  git(f.root, ['add', '-A']);
  git(f.root, ['commit', '-qm', label]);
  return git(f.root, ['rev-parse', 'HEAD']);
}

describe('S41 外部环境定义：部署来源留痕、脱敏与账本互认（external-env-definition）', () => {
  it('UT-S41-46: 脱敏取两份密钥名的并集', () => {
    const f = fixture({ environments: [
      { id: 'prod', name: 'Production', tier: 'prod', secrets: ['REPO_ONLY_TOKEN'], deploy: SCRIPT_CFG },
    ] });
    const path = external(f, extDoc([{ id: 'prod', name: 'Team Production', tier: 'prod', secrets: ['EXT_TOKEN'] }]));
    const r = json(f, ['deploy', '--env', 'prod', '--channel', 'version', '--ref', 'HEAD'], path);
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
    const log = readFileSync(join(f.root, r.data.log_path), 'utf-8');
    for (const placeholder of [REPO_PLACEHOLDER, EXT_PLACEHOLDER]) {
      expect(log).not.toContain(placeholder);
      expect(r.stdout).not.toContain(placeholder);
      expect(r.stderr).not.toContain(placeholder);
      expect(String(r.data.output_tail)).not.toContain(placeholder);
    }
    expect(log).toContain('repo=*** ext=***');
    expect(String(r.data.output_tail)).toContain('repo=*** ext=***');
  }, TIMEOUT);

  it('UT-S41-47: agent 部署来源以首次受理为准', () => {
    const f = fixture({
      environments: [{ id: 'prod', name: 'Production', tier: 'prod', deploy: { mode: 'agent', plan_section: '生产发布' } }],
      files: { [PLAN_REL]: { content: '# 部署方案\n\n## 生产发布\n\n按步骤发布。\n' } },
    });
    const path = external(f, extDoc([{ id: 'prod', name: 'Team Production', tier: 'prod', health: 'https://a.example.invalid/healthz' }]));
    const first = json(f, ['deploy', '--env', 'prod', '--channel', 'version', '--ref', 'HEAD'], path);
    expect(first.status, `${first.stdout}${first.stderr}`).toBe(0);
    const deployId = first.data.deploy_id as string;
    const shaAtAcceptance = fileSha(path);
    const pending = pendingOf(f, 'prod');
    expect(pending.deploy_id).toBe(deployId);
    expect(pending.environment_source).toBe('external');
    expect(pending.external_sha256).toBe(shaAtAcceptance);
    const targetAtAcceptance = pending.external_target_sha256;
    expect(targetAtAcceptance).toMatch(/^[0-9a-f]{64}$/);
    // ② 改写外部文件（改 health）
    external(f, extDoc([{ id: 'prod', name: 'Team Production', tier: 'prod', health: 'https://b.example.invalid/healthz' }]));
    expect(fileSha(path)).not.toBe(shaAtAcceptance);
    // ③ 以 ① 的 deploy_id 完成
    const done = json(f, ['deploy', '--env', 'prod', '--complete', deployId, '--result', 'done'], path);
    expect(done.status, `${done.stdout}${done.stderr}`).toBe(0);
    const rec = ledger(f).filter(r => r.kind === 'deploy' && r.deploy_id === deployId).pop()!;
    expect(rec.result).toBe('done');
    expect(rec.environment_source).toBe('external');
    expect(rec.external_sha256).toBe(shaAtAcceptance);
    expect(rec.external_target_sha256).toBe(targetAtAcceptance);
  }, TIMEOUT);

  it('UT-S41-48: CI 补记时未设外部定义（来源与遮盖）', () => {
    const f = fixture({
      environments: [{
        id: 'prod', name: 'Production', tier: 'prod',
        deploy: { mode: 'ci', provider: 'script', trigger_script: 'deploy/trigger.sh', status_script: 'deploy/status.sh', timeout_sec: 2, poll_interval_sec: 1 },
      }],
      files: {
        'deploy/trigger.sh': { content: '#!/bin/sh\necho \'{"run_id":"run-1"}\'\n', exec: true },
        'deploy/status.sh': {
          exec: true,
          content: [
            '#!/bin/sh',
            'if [ -f "$EED_SWITCH" ]; then',
            '  echo "EED-MASK-PROBE=$EXT_ONLY_TOKEN"',
            '  echo "{\\"status\\":\\"completed\\",\\"conclusion\\":\\"success\\",\\"deployed_ref\\":\\"$OPENLOGOS_DEPLOY_REF\\"}"',
            'else',
            '  echo \'{"status":"in_progress"}\'',
            'fi',
            '',
          ].join('\n'),
        },
      },
    });
    const sw = join(f.extDir, 'switch');
    const path = external(f, extDoc([{ id: 'prod', name: 'Team Production', tier: 'prod', secrets: ['EXT_ONLY_TOKEN'] }]));
    // ① 开关不存在：一直运行中直到观察超时
    const first = json(f, ['deploy', '--env', 'prod', '--channel', 'version', '--ref', 'HEAD'], path, { EED_SWITCH: sw });
    const unknown = ledger(f).filter(r => r.kind === 'deploy').pop()!;
    expect(unknown.result, `${first.stdout}${first.stderr}`).toBe('unknown');
    expect(unknown.failure_reason).toBe('ci-observe-timeout');
    const deployId = unknown.deploy_id as string;
    const pending = pendingOf(f, 'prod');
    expect(pending.deploy_id).toBe(deployId);
    expect(pending.mask_secret_names).toContain('EXT_ONLY_TOKEN');
    expect(JSON.stringify(pending)).not.toContain(EXT_ONLY_PLACEHOLDER);
    expect(pending.environment_source).toBe('external');
    // ② 第二个进程前才创建开关；③ 不设外部定义补记
    writeFileSync(sw, 'on');
    const logPath = join(f.root, pending.log_path);
    const before = readFileSync(logPath, 'utf-8').length;
    const rec = json(f, ['deploy', '--env', 'prod', '--reconcile'], undefined, { EED_SWITCH: sw });
    expect(rec.status, `${rec.stdout}${rec.stderr}`).toBe(0);
    const done = ledger(f).filter(r => r.kind === 'deploy' && r.deploy_id === deployId).pop()!;
    expect(done.result).toBe('done');
    expect(done.environment_source).toBe('external');
    expect(done.external_sha256).toBe(pending.external_sha256);
    expect(done.external_target_sha256).toBe(pending.external_target_sha256);
    const appended = readFileSync(logPath, 'utf-8').slice(before);
    expect(appended).toContain('EED-MASK-PROBE=***');
    expect(appended).not.toContain(EXT_ONLY_PLACEHOLDER);
    // 成功补记不实时回显、output_tail 为空属正常：只查原文缺失
    expect(rec.stdout).not.toContain(EXT_ONLY_PLACEHOLDER);
    expect(rec.stderr).not.toContain(EXT_ONLY_PLACEHOLDER);
    expect(String(rec.data?.output_tail ?? '')).not.toContain(EXT_ONLY_PLACEHOLDER);
  }, TIMEOUT);

  it('UT-S41-49: deploy-done 直接登记外部环境', () => {
    const extEnv = [{ id: 'staging', name: 'Team Staging', tier: 'staging' }];
    const a = fixture({ environments: [{ id: 'test', name: 'Test', tier: 'test' }], proposal: true });
    const path = external(a, extDoc(extEnv));
    const r = json(a, ['deploy-done', '--env', 'staging'], path);
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
    const rec = ledger(a).filter(x => x.kind === 'deploy').pop()!;
    expect(rec.environment).toBe('staging');
    expect(rec.environment_source).toBe('external');
    expect(rec.external_sha256).toBe(fileSha(path));
    expect(rec.external_target_sha256).toMatch(/^[0-9a-f]{64}$/);
    // 成功响应的部署对象携带同一组来源字段（code-r1 F5）
    expect(r.data.deployment).toMatchObject({
      environment_source: 'external', external_sha256: rec.external_sha256, external_target_sha256: rec.external_target_sha256,
    });
    // 对照：不设外部定义登记仓库环境时三个字段都不出现
    const b = fixture({ environments: [{ id: 'test', name: 'Test', tier: 'test' }], proposal: true });
    const r2 = json(b, ['deploy-done', '--env', 'test']);
    expect(r2.status, `${r2.stdout}${r2.stderr}`).toBe(0);
    const rec2 = ledger(b).filter(x => x.kind === 'deploy').pop()!;
    for (const k of ['environment_source', 'external_sha256', 'external_target_sha256']) {
      expect(rec2[k]).toBeUndefined();
      expect(r2.data.deployment, k).not.toHaveProperty(k);
    }
  }, TIMEOUT);

  it('UT-S41-50: 同一 id 改指另一目标', () => {
    const f = fixture({ environments: [{ id: 'staging', name: 'Staging', tier: 'staging', deploy: SCRIPT_CFG }] });
    const docA = external(f, extDoc([{ id: 'staging', name: 'Team Staging', tier: 'staging', health: 'https://a.example.invalid/healthz' }]), 'a.json');
    const a1 = commit(f, 'A1');
    expect(json(f, ['deploy', '--env', 'staging', '--channel', 'version', '--ref', a1], docA).status).toBe(0);
    const docB = external(f, extDoc([{ id: 'staging', name: 'Team Staging', tier: 'staging', health: 'https://b.example.invalid/healthz' }]), 'b.json');
    const b1 = commit(f, 'B1');
    expect(json(f, ['deploy', '--env', 'staging', '--channel', 'version', '--ref', b1], docB).status).toBe(0);
    const show1 = json(f, ['env', 'show', 'staging'], docB);
    expect(show1.data.current_ref).toBe(b1);
    expect(show1.data.previous_ref).toBeNull();
    const rb1 = json(f, ['deploy', '--env', 'staging', '--rollback', '--dry-run'], docB);
    expect(rb1.error?.code).toBe('DEPLOY_ROLLBACK_TARGET_MISSING');
    const b2 = commit(f, 'B2');
    expect(json(f, ['deploy', '--env', 'staging', '--channel', 'version', '--ref', b2], docB).status).toBe(0);
    const show2 = json(f, ['env', 'show', 'staging'], docB);
    expect(show2.data.current_ref).toBe(b2);
    expect(show2.data.previous_ref).toBe(b1);
    const rb2 = json(f, ['deploy', '--env', 'staging', '--rollback', '--dry-run'], docB);
    expect(rb2.status, `${rb2.stdout}${rb2.stderr}`).toBe(0);
    expect(rb2.data.ref_requested).toBe(b1);
    // ④ 只改 name / description：目标指纹不变，结论同 ③
    const docB2 = external(f, extDoc([{ id: 'staging', name: 'Renamed', description: 'changed', tier: 'staging', health: 'https://b.example.invalid/healthz' }]), 'b2.json');
    const show3 = json(f, ['env', 'show', 'staging'], docB2);
    expect(show3.data.previous_ref).toBe(b1);
    // 历史展示全部记录并带来源
    const deploys = show3.data.history.filter((h: any) => h.kind === 'deploy');
    expect(deploys).toHaveLength(3);
    for (const h of deploys) expect(h.environment_source).toBe('external');
    expect(new Set(deploys.map((h: any) => h.external_target_sha256)).size).toBe(2);
  }, TIMEOUT);

  it('UT-S41-51: 仓库定义与外部定义交替使用', () => {
    const f = fixture({ environments: [
      { id: 'staging', name: 'Staging', tier: 'staging', deploy: SCRIPT_CFG },
      { id: 'prod', name: 'Production', tier: 'prod', deploy: SCRIPT_CFG, promote_from: 'staging', require_approval: true },
    ] });
    const path = external(f, extDoc([
      { id: 'staging', name: 'Team Staging', tier: 'staging' },
      { id: 'prod', name: 'Team Production', tier: 'prod' },
    ]));
    const p = git(f.root, ['rev-parse', 'HEAD']);
    // 仓库定义下对 prod 提交 P 的审批（账本夹具）
    put(f.root, DEPLOY_LEDGER_REL, `${JSON.stringify({
      kind: 'approval', environment: 'prod', slug: null, recorded_at: new Date().toISOString(), observed_head: null, observed_dirty: null,
      approval_id: 'appr-1', ref: p, ref_input: p, approver: 'human', note: null,
    })}\n`);
    // 外部定义下部署 prod 的 P 与 staging 的 Q
    expect(json(f, ['deploy', '--env', 'prod', '--channel', 'version', '--ref', p], path).status).toBe(0);
    const q = commit(f, 'Q');
    const sq = json(f, ['deploy', '--env', 'staging', '--channel', 'version', '--ref', q], path);
    expect(sq.status, `${sq.stdout}${sq.stderr}`).toBe(0);
    // staging 外部部署 Q 的已验证 smoke（按 deploy_id 关联）
    const lines = readFileSync(join(f.root, DEPLOY_LEDGER_REL), 'utf-8');
    writeFileSync(join(f.root, DEPLOY_LEDGER_REL), `${lines}${JSON.stringify({
      kind: 'smoke', environment: 'staging', slug: null, recorded_at: new Date().toISOString(), observed_head: null, observed_dirty: null,
      deploy_id: sq.data.deploy_id, ref: q, result: 'pass', env_evidence: 'declared', fresh_results: true, deploy_env_confirmed: true, verified: true,
    })}\n`);
    // ② 不设外部定义：审批未被外部部署消耗；外部的 staging 冒烟不作为仓库定义下 prod 的晋级证据
    const show = json(f, ['env', 'show', 'prod']);
    expect(show.data.open_approvals.map((a: any) => a.approval_id)).toEqual(['appr-1']);
    const dry = json(f, ['deploy', '--env', 'prod', '--channel', 'version', '--ref', q, '--dry-run']);
    expect(dry.error?.code, `${dry.stdout}${dry.stderr}`).toBe('DEPLOY_PROMOTION_UNVERIFIED');
  }, TIMEOUT);

  it('ST-S41-10: 真实 CLI：按外部定义部署并留痕（提案通道）', () => {
    const f = fixture({
      locale: 'zh', proposal: true,
      environments: [{ id: 'prod', name: 'Production', tier: 'prod', deploy: SCRIPT_CFG, require_release_pass: true }],
    });
    const path = external(f, extDoc([{ id: 'prod', name: 'Team Production', tier: 'prod', secrets: ['EXT_TOKEN'] }]));
    const registryBefore = readFileSync(join(f.root, ENV_REGISTRY_REL), 'utf-8');
    const list = json(f, ['env', 'list'], path);
    expect(list.data.environments[0].source).toBe('merged');
    expect(list.data.environments[0].target_sha256).toMatch(/^[0-9a-f]{64}$/);
    const dep = json(f, ['deploy', '--env', 'prod', '--channel', 'proposal'], path);
    expect(dep.status, `${dep.stdout}${dep.stderr}`).toBe(0);
    const head = git(f.root, ['rev-parse', 'HEAD']);
    const show = json(f, ['env', 'show', 'prod'], path);
    expect(show.data.current_ref).toBe(head);
    const rec = ledger(f).filter(r => r.kind === 'deploy').pop()!;
    expect(rec.environment_source).toBe('external');
    expect(rec.external_sha256).toBe(fileSha(path));
    expect(rec.external_target_sha256).toBe(list.data.environments[0].target_sha256);
    expect(show.data.history.find((h: any) => h.deploy_id === rec.deploy_id).environment_source).toBe('external');
    const report = readFileSync(join(f.root, REPORT_REL), 'utf-8');
    expect(report).toContain(`环境来源: external（sha256 ${fileSha(path)}，目标指纹 ${rec.external_target_sha256}）`);
    const tasks = readFileSync(join(f.root, 'logos/changes', SLUG, 'tasks.md'), 'utf-8');
    expect(tasks).toContain('- [x] 发布');
    const marker = JSON.parse(readFileSync(join(f.root, 'logos/changes', SLUG, 'DEPLOY_DONE'), 'utf-8'));
    expect(marker.deploy_id).toBe(rec.deploy_id);
    expect(readFileSync(join(f.root, ENV_REGISTRY_REL), 'utf-8')).toBe(registryBefore);
    const changed = git(f.root, ['status', '--porcelain', '--untracked-files=all']).split('\n').filter(Boolean).map(l => l.replace(/^\s*\S+\s+/, '')).sort();
    expect(changed).toEqual([REPORT_REL, `logos/changes/${SLUG}/DEPLOY_DONE`, `logos/changes/${SLUG}/tasks.md`].sort());
  }, TIMEOUT);
});

describe('S41 外部环境定义：code-r1 修复回归（external-env-definition）', () => {
  const CI_ENV = {
    id: 'prod', name: 'Production', tier: 'prod',
    deploy: { mode: 'ci', provider: 'script', trigger_script: 'deploy/trigger.sh', status_script: 'deploy/status.sh', timeout_sec: 2, poll_interval_sec: 1 },
  };
  const CI_FILES = {
    'deploy/trigger.sh': { content: '#!/bin/sh\necho \'{"run_id":"run-1"}\'\n', exec: true },
    'deploy/status.sh': { content: '#!/bin/sh\necho \'{"status":"in_progress"}\'\n', exec: true },
  };

  it('code-r1 F2：外部定义内部同 id 两条且覆盖仓库环境时判非法', () => {
    const f = fixture({ environments: [{ id: 'test', name: 'Test', tier: 'test', deploy: SCRIPT_CFG }] });
    const path = external(f, extDoc([
      { id: 'test', name: 'First', tier: 'test', health: 'https://first.example.invalid/healthz' },
      { id: 'test', name: 'Second', tier: 'test', health: 'https://second.example.invalid/healthz' },
    ]));
    const check = json(f, ['env', 'check'], path);
    expect(check.status).toBe(1);
    const dup = (check.data?.errors ?? []).filter((e: any) => e.code === 'ENV_DUPLICATE_ID_OR_ALIAS');
    expect(dup.length, check.stdout).toBeGreaterThan(0);
    for (const e of dup) expect(e.source).toBe('external');
    const dep = json(f, ['deploy', '--env', 'test', '--channel', 'version', '--ref', 'HEAD', '--dry-run'], path);
    expect(dep.status).toBe(1);
    expect(dep.error?.code).toBe('ENV_REGISTRY_INVALID');
  }, TIMEOUT);

  it('code-r1 F4：受理后外部文件被移走，补记进程仍继承原路径时照常收尾', () => {
    const f = fixture({
      environments: [{ id: 'prod', name: 'Production', tier: 'prod', deploy: { mode: 'agent', plan_section: '生产发布' } }],
      files: { [PLAN_REL]: { content: '# 部署方案\n\n## 生产发布\n\n按步骤发布。\n' } },
    });
    const path = external(f, extDoc([{ id: 'prod', name: 'Team Production', tier: 'prod', health: 'https://a.example.invalid/healthz' }]));
    const first = json(f, ['deploy', '--env', 'prod', '--channel', 'version', '--ref', 'HEAD'], path);
    expect(first.status, `${first.stdout}${first.stderr}`).toBe(0);
    const pending = pendingOf(f, 'prod');
    rmSync(path);
    const done = json(f, ['deploy', '--env', 'prod', '--complete', first.data.deploy_id, '--result', 'done'], path);
    expect(done.status, `${done.stdout}${done.stderr}`).toBe(0);
    const rec = ledger(f).filter(r => r.kind === 'deploy' && r.deploy_id === first.data.deploy_id).pop()!;
    expect(rec.result).toBe('done');
    expect(rec.external_sha256).toBe(pending.external_sha256);
    expect(rec.external_target_sha256).toBe(pending.external_target_sha256);
    expect(done.data).toMatchObject({ environment_source: 'external', external_sha256: pending.external_sha256 });
    // 放弃路径同样不依赖外部文件：再受理一次后移走文件再 --abandon
    writeFileSync(path, JSON.stringify(extDoc([{ id: 'prod', name: 'Team Production', tier: 'prod' }])));
    const second = json(f, ['deploy', '--env', 'prod', '--channel', 'version', '--ref', 'HEAD'], path);
    expect(second.status, `${second.stdout}${second.stderr}`).toBe(0);
    rmSync(path);
    const abandoned = json(f, ['deploy', '--env', 'prod', '--abandon', second.data.deploy_id], path);
    expect(abandoned.status, `${abandoned.stdout}${abandoned.stderr}`).toBe(0);
    expect(ledger(f).filter(r => r.deploy_id === second.data.deploy_id).pop()!.failure_reason).toBe('abandoned');
  }, TIMEOUT);

  it('code-r2 F4：规范环境 id 的补记不读取外部定义文件（文件已损坏仍收尾），新部署照常拒绝无效文件', () => {
    const f = fixture({
      environments: [{ id: 'prod', name: 'Production', tier: 'prod', deploy: { mode: 'agent', plan_section: '生产发布' } }],
      files: { [PLAN_REL]: { content: '# 部署方案\n\n## 生产发布\n\n按步骤发布。\n' } },
    });
    const path = external(f, extDoc([{ id: 'prod', name: 'Team Production', tier: 'prod', health: 'https://a.example.invalid/healthz' }]));
    const first = json(f, ['deploy', '--env', 'prod', '--channel', 'version', '--ref', 'HEAD'], path);
    expect(first.status, `${first.stdout}${first.stderr}`).toBe(0);
    const pending = pendingOf(f, 'prod');
    // 受理后文件改为无法解析的内容：补记入口若读取它会以 ENV_EXTERNAL_INVALID 退出，成功收尾即证明读取次数为零
    writeFileSync(path, '{');
    const done = json(f, ['deploy', '--env', 'prod', '--complete', first.data.deploy_id, '--result', 'done'], path);
    expect(done.status, `${done.stdout}${done.stderr}`).toBe(0);
    const rec = ledger(f).filter(r => r.kind === 'deploy' && r.deploy_id === first.data.deploy_id).pop()!;
    expect(rec).toMatchObject({ result: 'done', environment_source: 'external', external_sha256: pending.external_sha256, external_target_sha256: pending.external_target_sha256 });
    // 对照：新部署遇到同一无效文件拒绝受理，不产生未决记录
    const fresh = json(f, ['deploy', '--env', 'prod', '--channel', 'version', '--ref', 'HEAD'], path);
    expect(fresh.status).toBe(1);
    expect(fresh.error?.code).toBe('ENV_EXTERNAL_INVALID');
    expect(existsSync(join(f.root, DEPLOY_PENDING_REL, 'prod.json'))).toBe(false);
  }, TIMEOUT);

  it('code-r1 F5：CI 补记仍在运行时的成功响应携带来源', () => {
    const f = fixture({ environments: [CI_ENV], files: CI_FILES });
    const path = external(f, extDoc([{ id: 'prod', name: 'Team Production', tier: 'prod' }]));
    json(f, ['deploy', '--env', 'prod', '--channel', 'version', '--ref', 'HEAD'], path);
    const pending = pendingOf(f, 'prod');
    const still = json(f, ['deploy', '--env', 'prod', '--reconcile'], path);
    expect(still.status, `${still.stdout}${still.stderr}`).toBe(0);
    expect(still.data.status).toBe('still-running');
    expect(still.data).toMatchObject({
      environment_source: 'external', external_sha256: pending.external_sha256, external_target_sha256: pending.external_target_sha256,
    });
    // 对照：仓库来源的仍在运行响应不带这三个键
    const g = fixture({ environments: [CI_ENV], files: CI_FILES });
    json(g, ['deploy', '--env', 'prod', '--channel', 'version', '--ref', 'HEAD']);
    const repoStill = json(g, ['deploy', '--env', 'prod', '--reconcile']);
    expect(repoStill.data.status).toBe('still-running');
    for (const k of ['environment_source', 'external_sha256', 'external_target_sha256']) expect(repoStill.data, k).not.toHaveProperty(k);
  }, TIMEOUT);
});
