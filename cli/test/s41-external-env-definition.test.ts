/**
 * external-env-definition 切片 1：外部环境定义的读取、校验、合并与环境视图（S41，Team #34 第 1 项）。
 *
 * 覆盖 UT-S41-40～UT-S41-45、UT-S41-52、ST-S41-09（logos/resources/test/core-S41-test-cases.md
 * 「外部环境定义测试（external-env-definition）」）。规范源：spec/environments.md §17；
 * spec/cli-json-output.md「外部环境定义（external-env-definition）」。
 *
 * 夹具 XE：一次性 launched git 项目；登记表 test（deploy/ok.sh）与 prod（同一脚本、require_release_pass、
 * secrets: [REPO_ONLY_TOKEN]），登记表与可执行脚本在同一次初始提交中；无 ready-to-deploy 提案，部署类命令显式
 * --channel version --ref HEAD。外部定义写在项目之外的临时目录，只经子进程环境传入。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S41）。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { stringify as stringifyYaml } from 'yaml';
import { makeTempRoot } from './helpers.js';
import {
  ENV_REGISTRY_REL, EXTERNAL_ENVIRONMENTS_VAR, environmentTargetSha256, loadEnvironmentRegistry,
} from '../src/lib/environments.js';
import { resolveModuleEnvironments } from '../src/lib/module-env-scope.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = resolve(HERE, '../dist/index.js');
const TIMEOUT = 180_000;

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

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

interface Xe { root: string; extDir: string }

/** 夹具 XE（可传入多模块的 logos-project.yaml 与自定义登记表条目）。 */
function xe(opts: { environments?: Array<Record<string, unknown>>; projectYaml?: string } = {}): Xe {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  const ext = makeTempRoot();
  cleanups.push(ext.cleanup);
  put(root, 'logos/logos.config.json', JSON.stringify({ name: 'xe', locale: 'en', description: '', documents: {} }, null, 2));
  put(root, 'logos/logos-project.yaml', opts.projectYaml ?? 'project:\n  name: "xe"\nmodules:\n  - id: core\n    name: Core\n    lifecycle: launched\n');
  put(root, 'deploy/ok.sh', '#!/bin/sh\necho ok\n');
  chmodSync(join(root, 'deploy/ok.sh'), 0o755);
  put(root, '.gitignore', 'logos/.openlogos-runtime/\n');
  put(root, ENV_REGISTRY_REL, stringifyYaml({
    schema_version: 1,
    environments: opts.environments ?? [
      { id: 'test', name: 'Test', tier: 'test', deploy: SCRIPT_CFG },
      { id: 'prod', name: 'Production', tier: 'prod', secrets: ['REPO_ONLY_TOKEN'], deploy: SCRIPT_CFG, require_release_pass: true },
    ],
  }, { lineWidth: 0 }));
  git(root, ['init', '-q']);
  git(root, ['add', '-A']);
  git(root, ['commit', '-qm', 'v1']);
  return { root, extDir: ext.root };
}

/** 写一份外部定义文件，返回绝对路径。 */
function external(f: Xe, doc: unknown, name = 'external.json'): string {
  const path = join(f.extDir, name);
  writeFileSync(path, typeof doc === 'string' ? doc : JSON.stringify(doc, null, 2));
  return path;
}

const DOC_A = {
  schema: 'openlogos/external-environments@1',
  source: 'runlogos-team',
  environments: [
    { id: 'prod', name: 'Team Production', tier: 'prod', aliases: ['生产'], health: 'https://prod.example.invalid/healthz', version: 'https://prod.example.invalid/version', secrets: ['EXT_TOKEN'] },
    { id: 'staging', name: 'Team Staging', tier: 'staging', health: 'https://staging.example.invalid/healthz' },
  ],
};

function cli(f: Xe, args: string[], externalPath?: string): { status: number | null; stdout: string; stderr: string } {
  // 夹具密钥：固定占位值（不敏感），让部署前的密钥存在性检查通过
  const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: '1', OPENLOGOS_SMOKE_ENV: '', EXT_TOKEN: 'xe-ext-placeholder-0001', REPO_ONLY_TOKEN: 'xe-repo-placeholder-0001' };
  delete env[EXTERNAL_ENVIRONMENTS_VAR];
  if (externalPath !== undefined) env[EXTERNAL_ENVIRONMENTS_VAR] = externalPath;
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: f.root, encoding: 'utf-8', timeout: 120_000, env });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

function json(f: Xe, args: string[], externalPath?: string): { status: number | null; data: any; error: any; stdout: string; stderr: string } {
  const r = cli(f, [...args, '--format', 'json'], externalPath);
  let data = null;
  let error = null;
  try { data = JSON.parse(r.stdout.trim().split('\n').pop()!).data; } catch { /* 失败路径无 stdout */ }
  try { error = JSON.parse(r.stderr.trim().split('\n').pop()!).error; } catch { /* 成功路径无 stderr envelope */ }
  return { status: r.status, data, error, stdout: r.stdout, stderr: r.stderr };
}

const sha256 = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const DRY = ['deploy', '--env', 'prod', '--channel', 'version', '--ref', 'HEAD', '--dry-run'];

/** 项目内全部受控文件与 git 状态的快照（零副作用断言）。 */
function snapshot(f: Xe): string {
  return git(f.root, ['status', '--porcelain', '--untracked-files=all']) + '\n' + readFileSync(join(f.root, ENV_REGISTRY_REL), 'utf-8');
}

describe('S41 外部环境定义：读取、校验、合并与环境视图（external-env-definition）', () => {
  it('UT-S41-40: 按环境 id 合并与来源', () => {
    const f = xe();
    const path = external(f, DOC_A);
    const list = json(f, ['env', 'list'], path);
    expect(list.status, list.stderr).toBe(0);
    const byId = Object.fromEntries(list.data.environments.map((e: any) => [e.id, e]));
    expect(byId.test.source).toBe('repo');
    expect(byId.test.target_sha256).toBeUndefined();
    expect(byId.prod.source).toBe('merged');
    expect(byId.prod.aliases).toEqual(['生产']);
    expect(byId.staging.source).toBe('external');
    expect(byId.prod.target_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(byId.staging.target_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(list.data.external).toEqual({ path, sha256: sha256(path), source: 'runlogos-team' });
    expect(list.data.registry_present).toBe(true);

    const prod = json(f, ['env', 'show', 'prod'], path);
    expect(prod.status, prod.stderr).toBe(0);
    expect(prod.data.environment.health).toBe('https://prod.example.invalid/healthz');
    expect(prod.data.environment.version).toBe('https://prod.example.invalid/version');
    expect(prod.data.environment.secrets).toEqual(['EXT_TOKEN']);
    expect(prod.data.environment.deploy).toMatchObject(SCRIPT_CFG);
    expect(prod.data.environment.source).toBe('merged');
    expect(prod.data.external.sha256).toBe(sha256(path));
    // 外部覆盖后仓库门禁不生效：详情不出现 require_release_pass
    expect(prod.data.require_release_pass).toBeUndefined();

    const staging = json(f, ['env', 'show', 'staging'], path);
    expect(staging.status, staging.stderr).toBe(0);
    expect(staging.data.environment.deploy).toBeUndefined();
    expect(staging.data.environment.source).toBe('external');
  }, TIMEOUT);

  it('UT-S41-41: 外部定义无法加载时按 ENV_EXTERNAL_INVALID 拒绝', () => {
    const f = xe();
    const arms: Array<[string, string]> = [
      ['relative', 'relative/external.json'],
      ['missing', join(f.extDir, 'missing.json')],
      ['broken-json', external(f, '{', 'broken.json')],
      ['array-top', external(f, '[]', 'array.json')],
      ['bad-schema', external(f, { schema: 'other@1', source: 'x', environments: [] }, 'schema.json')],
      ['env-object', external(f, { schema: 'openlogos/external-environments@1', source: 'x', environments: {} }, 'object.json')],
    ];
    for (const [arm, path] of arms) {
      const before = snapshot(f);
      for (const args of [['env', 'list'], ['env', 'check'], DRY, ['approve', '--env', 'prod']]) {
        const r = json(f, args, path);
        expect(r.status, `${arm} ${args.join(' ')}: ${r.stdout}${r.stderr}`).toBe(1);
        expect(r.error?.code, `${arm} ${args.join(' ')}`).toBe('ENV_EXTERNAL_INVALID');
        expect(r.error?.message, arm).toContain(EXTERNAL_ENVIRONMENTS_VAR);
        expect(r.error?.message, arm).toContain(path);
      }
      const status = json(f, ['status'], path);
      expect(status.status, `${arm} status: ${status.stderr}`).toBe(0);
      expect(status.data.environments).toEqual([]);
      expect(status.data.environment_registry_error.code).toBe('ENV_EXTERNAL_INVALID');
      expect(snapshot(f), arm).toBe(before);
    }
  }, TIMEOUT);

  it('UT-S41-42: 外部定义字段非法或合并冲突', () => {
    const f = xe();
    const prodExt = DOC_A.environments[0];
    const base = (environments: unknown[], extra: Record<string, unknown> = {}) => ({ ...DOC_A, ...extra, environments });
    const arms: Array<[string, unknown, string]> = [
      ['deploy', base([{ ...prodExt, deploy: SCRIPT_CFG }]), 'ENV_FIELD_INVALID'],
      ['release-gate', base([{ ...prodExt, require_release_pass: false }]), 'ENV_FIELD_INVALID'],
      ['manual', base([{ ...prodExt, manual_acceptance: { enabled: true } }]), 'ENV_FIELD_INVALID'],
      ['unknown-field', base([{ ...prodExt, owner: 'qa' }]), 'ENV_FIELD_INVALID'],
      ['top-default-env', base([prodExt], { proposal_default_env: 'prod' }), 'ENV_FIELD_INVALID'],
      ['alias-conflict', base([{ id: 'staging', name: 'S', tier: 'staging', aliases: ['test'] }]), 'ENV_DUPLICATE_ID_OR_ALIAS'],
      ['tier', base([{ ...prodExt, tier: 'qa' }]), 'ENV_FIELD_INVALID'],
    ];
    for (const [arm, doc, code] of arms) {
      const path = external(f, doc, `${arm}.json`);
      const check = json(f, ['env', 'check'], path);
      expect(check.status, arm).toBe(1);
      const hit = (check.data?.errors ?? []).filter((e: any) => e.code === code);
      expect(hit.length, `${arm}: ${check.stdout}${check.stderr}`).toBeGreaterThan(0);
      for (const e of hit) expect(e.source, arm).toBe('external');
      const deploy = json(f, DRY, path);
      expect(deploy.status, arm).toBe(1);
      expect(deploy.error?.code, arm).toBe('ENV_REGISTRY_INVALID');
      expect(deploy.error?.message, arm).toContain(EXTERNAL_ENVIRONMENTS_VAR);
    }
  }, TIMEOUT);

  it('UT-S41-43: 外部定义覆盖的环境不执行仓库门禁', () => {
    const f = xe();
    const path = external(f, DOC_A);
    // ① 不设外部定义：发布级验收门禁照旧
    const without = json(f, DRY);
    expect(without.status, without.stdout).toBe(1);
    expect(without.error?.code).toBe('DEPLOY_RELEASE_UNVERIFIED');
    // ② 设外部定义：预演通过
    const withExt = json(f, DRY, path);
    expect(withExt.status, `${withExt.stdout}${withExt.stderr}`).toBe(0);
    expect(withExt.data.plan?.release_run_id).toBeUndefined();
    expect(withExt.data.plan?.approval_id).toBeUndefined();
    // ③ 仓库 prod 改为审批 + 人工验收并提交后，外部覆盖下同样不执行
    put(f.root, ENV_REGISTRY_REL, stringifyYaml({
      schema_version: 1,
      environments: [
        { id: 'test', name: 'Test', tier: 'test', deploy: SCRIPT_CFG },
        { id: 'prod', name: 'Production', tier: 'prod', deploy: SCRIPT_CFG, require_approval: true, manual_acceptance: { enabled: true } },
      ],
    }, { lineWidth: 0 }));
    git(f.root, ['add', '-A']);
    git(f.root, ['commit', '-qm', 'v2']);
    const gated = json(f, DRY, path);
    expect(gated.status, `${gated.stdout}${gated.stderr}`).toBe(0);
    const show = json(f, ['env', 'show', 'prod'], path);
    expect(show.data.manual_acceptance).toBeUndefined();
    expect(show.data.require_approval).toBeUndefined();
    const gatedWithout = json(f, DRY);
    expect(gatedWithout.error?.code).toBe('DEPLOY_APPROVAL_REQUIRED');
  }, TIMEOUT);

  it('UT-S41-44: 只在外部的环境没有部署配置', () => {
    const f = xe();
    const path = external(f, DOC_A);
    const before = snapshot(f);
    const r = json(f, ['deploy', '--env', 'staging', '--channel', 'version', '--ref', 'HEAD', '--dry-run'], path);
    expect(r.status).toBe(1);
    expect(r.error?.code).toBe('DEPLOY_NOT_CONFIGURED');
    expect(snapshot(f)).toBe(before);
  }, TIMEOUT);

  it('UT-S41-45: 模块归属先按仓库解析，外部别名改不动', () => {
    const projectYaml = [
      'project:', '  name: "xe"', 'modules:',
      '  - id: core', '    name: Core', '    lifecycle: launched',
      '  - id: web', '    name: Web', '    lifecycle: launched',
      'deployment_gates:', '  web:', '    environments: [preview]', '  core:', '    environments: [prod]', '',
    ].join('\n');
    const f = xe({
      projectYaml,
      environments: [
        { id: 'staging', name: 'Staging', tier: 'staging', aliases: ['preview'], deploy: SCRIPT_CFG },
        { id: 'prod', name: 'Production', tier: 'prod', deploy: SCRIPT_CFG },
      ],
    });
    const arms: Array<[string, unknown]> = [
      ['alias-removed', { schema: 'openlogos/external-environments@1', source: 't', environments: [{ id: 'staging', name: 'S', tier: 'staging' }] }],
      ['alias-transferred', { schema: 'openlogos/external-environments@1', source: 't', environments: [
        { id: 'staging', name: 'S', tier: 'staging' }, { id: 'prod', name: 'P', tier: 'prod', aliases: ['preview'] },
      ] }],
    ];
    for (const [arm, doc] of arms) {
      const path = external(f, doc, `${arm}.json`);
      const list = json(f, ['env', 'list'], path);
      expect(list.status, `${arm}: ${list.stderr}`).toBe(0);
      const byId = Object.fromEntries(list.data.environments.map((e: any) => [e.id, e]));
      expect(byId.staging.modules, arm).toEqual(['web']);
      expect(byId.prod.modules, arm).not.toContain('web');
      const reg = loadEnvironmentRegistry(f.root, { [EXTERNAL_ENVIRONMENTS_VAR]: path });
      expect(reg.state).toBe('loaded');
      const map = resolveModuleEnvironments(f.root, reg.state === 'loaded' ? reg.environments : null);
      expect(map.decls.get('web')).toMatchObject({ state: 'declared', environments: ['staging'] });
      const check = json(f, ['env', 'check'], path);
      expect((check.data?.errors ?? []).map((e: any) => e.code), arm).not.toContain('ENV_GATE_REFERENCE_UNKNOWN');
      const dry = json(f, ['deploy', '--env', 'staging', '--channel', 'version', '--ref', 'HEAD', '--dry-run'], path);
      expect(dry.status, `${arm}: ${dry.stdout}${dry.stderr}`).toBe(0);
    }
    // 仓库没有、外部有的 canary：按外部规范 id 精确匹配；写外部别名则报引用失效
    put(f.root, 'logos/logos-project.yaml', projectYaml.replace('environments: [prod]', 'environments: [canary]'));
    const canaryDoc = { schema: 'openlogos/external-environments@1', source: 't', environments: [{ id: 'canary', name: 'C', tier: 'staging', aliases: ['金丝雀'] }] };
    const ok = json(f, ['env', 'check'], external(f, canaryDoc, 'canary.json'));
    expect((ok.data?.errors ?? []).map((e: any) => e.code)).not.toContain('ENV_GATE_REFERENCE_UNKNOWN');
    put(f.root, 'logos/logos-project.yaml', projectYaml.replace('environments: [prod]', 'environments: [金丝雀]'));
    const byAlias = json(f, ['env', 'check'], external(f, canaryDoc, 'canary2.json'));
    expect((byAlias.data?.errors ?? []).map((e: any) => e.code)).toContain('ENV_GATE_REFERENCE_UNKNOWN');
  }, TIMEOUT);

  it('UT-S41-52: 目标指纹的计算', () => {
    const base = { tier: 'prod' as const, health: 'https://h.example.invalid', version: null, secrets: ['B', 'A'] };
    const fp = environmentTargetSha256(base);
    expect(fp).toBe(createHash('sha256').update('{"tier":"prod","health":"https://h.example.invalid","version":null,"secrets":["A","B"]}').digest('hex'));
    // ② name / aliases / description 不参与（函数入参不含它们，合并结果中改它们指纹不变）
    const f = xe();
    const doc = (envOver: Record<string, unknown>) => ({ ...DOC_A, environments: [{ ...DOC_A.environments[0], ...envOver }] });
    const fpOf = (over: Record<string, unknown>, name: string) => {
      const reg = loadEnvironmentRegistry(f.root, { [EXTERNAL_ENVIRONMENTS_VAR]: external(f, doc(over), name) });
      if (reg.state !== 'loaded') throw new Error('not loaded');
      return reg.environments.find(e => e.id === 'prod')!.targetSha256;
    };
    const p1 = fpOf({}, 'p1.json');
    expect(fpOf({ name: 'Renamed', aliases: ['x-prod'], description: 'changed' }, 'p2.json')).toBe(p1);
    // ③ secrets 换顺序并重复一项
    expect(fpOf({ secrets: ['EXT_TOKEN', 'EXT_TOKEN'] }, 'p3.json')).toBe(p1);
    // ④ 改 health；⑤ 改 tier
    expect(fpOf({ health: 'https://other.example.invalid/healthz' }, 'p4.json')).not.toBe(p1);
    expect(fpOf({ tier: 'staging' }, 'p5.json')).not.toBe(p1);
  }, TIMEOUT);

  it('ST-S41-09: 未提供外部定义时零变化', () => {
    const f = xe();
    const strip = (s: string) => s.replace(/"timestamp":"[^"]*"/g, '"timestamp":"<t>"');
    for (const args of [['env', 'list'], ['env', 'show', 'prod'], ['env', 'check'], ['status']]) {
      const unset = cli(f, [...args, '--format', 'json']);
      const empty = cli(f, [...args, '--format', 'json'], '');
      expect(strip(empty.stdout), args.join(' ')).toBe(strip(unset.stdout));
      expect(empty.status, args.join(' ')).toBe(unset.status);
      for (const key of ['"external"', '"source"', '"target_sha256"']) expect(unset.stdout, `${args.join(' ')} ${key}`).not.toContain(key);
    }
    // 加载器：未设置与空字符串都与只读仓库登记表逐字一致
    const a = loadEnvironmentRegistry(f.root, {});
    const b = loadEnvironmentRegistry(f.root, { [EXTERNAL_ENVIRONMENTS_VAR]: '' });
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    expect(JSON.stringify(a)).not.toContain('"source"');
  }, TIMEOUT);
});
