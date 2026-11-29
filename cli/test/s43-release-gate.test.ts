/**
 * release-gate-and-shared-coverage 切片 1：部署前要求发布级验收通过的 CLI 门禁（S43）。
 *
 * 覆盖 UT-S43-15～UT-S43-22、ST-S43-05、ST-S43-06（logos/resources/test/core-S43-test-cases.md
 * 「S43 部署前要求发布级验收通过测试（release-gate-and-shared-coverage）」）。
 * 规范源：spec/environments.md §16；spec/cli-json-output.md「deploy / env 发布级验收门禁增量」；
 * spec/change-management.md「发布级验收门禁的硬停点」；spec/pretooluse-guard.md「门禁字段 require_release_pass 的识别」。
 *
 * 夹具 RG：一次性临时 git 项目；登记表含 test 与 prod，两者 deploy.mode: script（部署脚本只向一次性发布目录写文件），
 * prod 写 require_release_pass: true（个别用例另行说明）；测试命令是用例自建的记录型小程序，经 OpenLogos 结果格式为
 * 测试规格中唯一的用例写一条通过结果。本机平台的发布级运行以真实 openlogos verify --release 产生；「其他平台」
 * 「其他提交」「FAIL」的运行直接写入验收历史构造。结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { stringify as stringifyYaml } from 'yaml';
import { captureConsole, makeTempRoot, mockCwd, mockProcessExit, takeExitCode } from './helpers.js';
import { DEPLOY_LEDGER_REL, DEPLOY_PENDING_REL, ENV_REGISTRY_REL } from '../src/lib/environments.js';
import { deploy, type DeployCliOptions, type DeployHooks } from '../src/commands/deploy.js';
// @ts-expect-error 夹具为 ESM .mjs（与基线生成脚本共用），无类型声明
import { observeReleaseGateZeroRegression } from './golden/s43-release-gate-zero-regression-fixture.mjs';
import { stripDefaultManualAcceptanceFromSteps } from './manual-acceptance-golden.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = resolve(HERE, '../dist/index.js');
const REPO_ROOT = resolve(HERE, '../..');
const GUARD = join(REPO_ROOT, 'plugin', 'bin', 'guard-check');
const BASELINE = join(HERE, 'golden', 's43-release-gate-zero-regression-baseline.json');
const HISTORY_DIR = 'logos/resources/verify/history';
const PLATFORM = `${process.platform}-${process.arch}`;
const OTHER_PLATFORM = PLATFORM === 'linux-x64' ? 'darwin-arm64' : 'linux-x64';
const TIMEOUT = 180_000;

const DEPLOY_SCRIPT = `#!/bin/sh
mkdir -p "$PUBLISH_DIR"
echo "start $OPENLOGOS_DEPLOY_ENV $OPENLOGOS_DEPLOY_ID" >> "$PUBLISH_DIR/starts.txt"
`;
/** 记录型测试命令：为唯一用例写一条通过结果，并记录收到的 OPENLOGOS_VERIFY_LEVEL。 */
const RUN_TESTS = `const fs = require('fs');
fs.mkdirSync('logos/resources/verify', { recursive: true });
fs.appendFileSync('logos/resources/verify/test-results.jsonl', JSON.stringify({ id: 'UT-S01-01', status: 'pass', timestamp: new Date().toISOString() }) + '\\n');
`;
const SCRIPT_CFG = { mode: 'script', script: 'deploy/run.sh' };
const AGENT_CFG = { mode: 'agent', plan_section: '生产发布' };

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

interface Rg {
  root: string;
  publish: string;
  X: string;
}

function put(root: string, rel: string, content: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
}

function git(root: string, args: string[]): string {
  const r = spawnSync('git', args, {
    cwd: root, encoding: 'utf-8',
    env: { ...process.env, GIT_AUTHOR_NAME: 'rg', GIT_AUTHOR_EMAIL: 'rg@example.invalid', GIT_COMMITTER_NAME: 'rg', GIT_COMMITTER_EMAIL: 'rg@example.invalid' },
  });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

/** 登记表：test 与 prod 都配置 deploy；prod 另写 prodExtra。raw 给出时原样写入。 */
function registry(root: string, prodExtra: Record<string, unknown> = { require_release_pass: true }, prodDeploy: Record<string, unknown> | null = SCRIPT_CFG, raw?: string): void {
  if (raw !== undefined) { put(root, ENV_REGISTRY_REL, raw); return; }
  put(root, ENV_REGISTRY_REL, stringifyYaml({
    schema_version: 1,
    environments: [
      { id: 'test', name: 'Test', tier: 'test', deploy: SCRIPT_CFG },
      { id: 'prod', name: 'Production', tier: 'prod', ...(prodDeploy ? { deploy: prodDeploy } : {}), ...prodExtra },
    ],
  }, { lineWidth: 0 }));
}

function rg(opts: { prodExtra?: Record<string, unknown>; prodDeploy?: Record<string, unknown>; locale?: 'en' | 'zh' } = {}): Rg {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  const publish = join(root, '..', `publish-${createHash('sha1').update(root).digest('hex').slice(0, 8)}`);
  cleanups.push(() => rmSync(publish, { recursive: true, force: true }));
  put(root, 'logos/logos.config.json', JSON.stringify({
    name: 'rg', locale: opts.locale ?? 'en', description: '', documents: {},
    verify: { result_path: 'logos/resources/verify/test-results.jsonl', pre_run_command: 'node run-tests.js' },
  }, null, 2));
  put(root, 'logos/logos-project.yaml', 'project:\n  name: "rg"\nmodules:\n  - id: core\n    name: Core\n    lifecycle: launched\n');
  put(root, 'logos/resources/test/core-S01-test-cases.md', '# core-S01\n\n| ID | 描述 |\n|---|---|\n| UT-S01-01 | demo |\n');
  put(root, 'run-tests.js', RUN_TESTS);
  put(root, 'deploy/run.sh', DEPLOY_SCRIPT);
  chmodSync(join(root, 'deploy/run.sh'), 0o755);
  put(root, '.gitignore', 'logos/.openlogos-runtime/\n');
  registry(root, opts.prodExtra ?? { require_release_pass: true }, opts.prodDeploy ?? SCRIPT_CFG);
  git(root, ['init', '-q']);
  git(root, ['add', '-A']);
  git(root, ['commit', '-qm', 'v1']);
  return { root, publish, X: git(root, ['rev-parse', 'HEAD']) };
}

/** 新提交（只改一个无关文件），返回其 commit。 */
function commit(f: Rg, label: string): string {
  put(f.root, 'payload.txt', `${label}\n`);
  git(f.root, ['add', '-A']);
  git(f.root, ['commit', '-qm', label]);
  return git(f.root, ['rev-parse', 'HEAD']);
}

function cli(f: Rg, args: string[], env: Record<string, string | undefined> = {}): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync(process.execPath, [CLI, ...args], {
    cwd: f.root, encoding: 'utf-8', timeout: 120_000,
    env: { ...process.env, PUBLISH_DIR: f.publish, OPENLOGOS_SMOKE_ENV: '', NO_COLOR: '1', ...env },
  });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

function json(f: Rg, args: string[]): { status: number | null; data: any; error: any; stderr: string } {
  const r = cli(f, [...args, '--format', 'json']);
  let data = null;
  let error = null;
  try { data = JSON.parse(r.stdout.trim().split('\n').pop()!).data; } catch { /* 失败路径无 stdout */ }
  try { error = JSON.parse(r.stderr.trim().split('\n').pop()!).error; } catch { /* 成功路径无 stderr envelope */ }
  return { status: r.status, data, error, stderr: r.stderr };
}

/** 真实发布级验收：返回本次运行的 run_id。 */
function releaseVerify(f: Rg): string {
  const before = new Set(historyNames(f));
  const r = json(f, ['verify', '--release']);
  expect(r.status, r.stderr).toBe(0);
  expect(r.data.gate.result).toBe('PASS');
  const added = historyNames(f).filter(n => !before.has(n));
  expect(added).toHaveLength(1);
  return added[0].replace(/\.json$/, '');
}
const historyNames = (f: Rg): string[] => (existsSync(join(f.root, HISTORY_DIR)) ? readdirSync(join(f.root, HISTORY_DIR)).filter(n => n.endsWith('.json')).sort() : []);

let seq = 0;
/** 直接写入一条有结论的发布级运行记录；minute 越大越新。 */
function writeRun(f: Rg, commitSha: string, over: { platform?: string; result?: 'PASS' | 'FAIL'; minute?: number } = {}): string {
  seq += 1;
  const minute = over.minute ?? 10;
  const stamp = `20261129T20${String(minute).padStart(2, '0')}00000Z`;
  const runId = `${stamp}-verify-${String(seq).padStart(6, '0')}`;
  const result = over.result ?? 'PASS';
  const rec = {
    schema: 'openlogos/verification-run@1', run_id: runId, kind: 'verify',
    started_at: `2026-11-29T20:${String(minute).padStart(2, '0')}:00.000Z`, finished_at: `2026-11-29T20:${String(minute).padStart(2, '0')}:30.000Z`,
    outcome: 'completed', gate: { result, reason: result === 'PASS' ? null : 'failed_cases' }, error_code: null,
    proposal: null, module_scope: null, verify_mode: null, attempted_slice_id: null, environment: null, deploy_id: null,
    counts: { defined: 1, executed: 1, passed: result === 'PASS' ? 1 : 0, failed: result === 'PASS' ? 0 : 1, skipped: 0, uncovered: 0 },
    failed_ids: result === 'PASS' ? [] : ['UT-S01-01'], skipped_ids: [], uncovered_ids: [], flaky_ids: [],
    level: 'release', platform: over.platform ?? PLATFORM,
    result_source: 'executed', commit: { head: commitSha, dirty: false }, cli_version: '0.16.35', raw_location: 'local',
  };
  put(f.root, `${HISTORY_DIR}/${runId}.json`, `${JSON.stringify(rec, null, 2)}\n`);
  return runId;
}

const starts = (f: Rg): string[] => (existsSync(join(f.publish, 'starts.txt')) ? readFileSync(join(f.publish, 'starts.txt'), 'utf-8').trim().split('\n') : []);

function ledger(f: Rg): Array<Record<string, any>> {
  const p = join(f.root, DEPLOY_LEDGER_REL);
  return existsSync(p) ? readFileSync(p, 'utf-8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
}
const deploys = (f: Rg, env: string) => ledger(f).filter(r => r.kind === 'deploy' && r.environment === env);

/** 项目全部文件（含运行态目录，不含 .git）的 SHA-256 清单。 */
function treeHash(f: Rg): string {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      if (name === '.git') continue;
      const p = join(dir, name);
      if (statSync(p).isDirectory()) { out.push(`D ${p.slice(f.root.length)}`); walk(p); }
      else out.push(`F ${p.slice(f.root.length)} ${createHash('sha256').update(readFileSync(p)).digest('hex')}`);
    }
  };
  walk(f.root);
  return out.join('\n');
}

/** 发布级验收未满足：DEPLOY_RELEASE_UNVERIFIED、零执行（发布目录无痕迹）、零写入（项目全部文件前后一致）。 */
function expectReleaseUnverified(f: Rg, args: string[], reason: string, requested: string): any {
  const before = treeHash(f);
  const startsBefore = starts(f).length;
  const r = json(f, ['deploy', ...args]);
  expect(r.status, r.stderr).toBe(1);
  expect(r.error.code).toBe('DEPLOY_RELEASE_UNVERIFIED');
  expect(r.error.details).toMatchObject({ environment: 'prod', requested, platform: PLATFORM, reason, verify_command: 'openlogos verify --release' });
  expect(starts(f).length).toBe(startsBefore);
  expect(treeHash(f)).toBe(before);
  return r.error;
}

/** 活跃提案（deploy-done 的前置）：guard 文件与最小提案目录。 */
function withProposal(f: Rg, slug = 'ship-it'): void {
  put(f.root, 'logos/.openlogos-guard', JSON.stringify({ activeChange: slug }));
  put(f.root, `logos/changes/${slug}/proposal.md`, `# 变更提案：${slug}\n\n## 部署影响\n- 是否需要部署：是\n- 是否需要 smoke：否\n`);
  put(f.root, `logos/changes/${slug}/tasks.md`, '# 实现任务\n\n## [deploy] 部署\n- [ ] 部署到 prod\n');
  put(f.root, `logos/changes/${slug}/VERIFY_PASS`, '');
  put(f.root, 'logos/resources/verify/deployment-report.md', '# 部署报告\n');
}

/** 进程内调用（JSON 模式），用于注入确定的交错。 */
async function deployInProcess(f: Rg, opts: DeployCliOptions, hooks: DeployHooks): Promise<{ exit: number; data: any; error: any }> {
  const con = captureConsole();
  const restoreCwd = mockCwd(f.root);
  const exitSpy = mockProcessExit();
  const saved = process.env.PUBLISH_DIR;
  process.env.PUBLISH_DIR = f.publish;
  try {
    let exit: number;
    try {
      await deploy('json', opts, hooks);
      exit = Number(takeExitCode() ?? 0);
    } catch (error) {
      const m = /^process\.exit\((\d+)\)$/.exec((error as Error).message);
      if (!m) throw error;
      takeExitCode();
      exit = Number(m[1]);
    }
    let data = null;
    let error = null;
    try { data = JSON.parse(con.logs[0]).data; } catch { /* 失败路径无 stdout */ }
    try { error = JSON.parse(con.errors[0]).error; } catch { /* 成功路径无 stderr envelope */ }
    return { exit, data, error };
  } finally {
    if (saved === undefined) delete process.env.PUBLISH_DIR; else process.env.PUBLISH_DIR = saved;
    exitSpy.mockRestore();
    restoreCwd();
    con.restore();
  }
}

/** 以真实 plugin/bin/guard-check 判定一次 PreToolUse。 */
function guard(f: Rg, tool: string, toolInput: Record<string, unknown>, mode: string): { exitCode: number; stdout: string; stderr: string } {
  const r = spawnSync('bash', [GUARD], {
    input: JSON.stringify({ hook_event_name: 'PreToolUse', cwd: f.root, tool_name: tool, tool_input: toolInput, permission_mode: mode, session_id: 's43-rg', tool_use_id: 'toolu_rg' }),
    cwd: f.root, encoding: 'utf-8', timeout: 30_000, env: { ...process.env, CLAUDE_PROJECT_DIR: f.root },
  });
  return { exitCode: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

describe('S43 部署前要求发布级验收通过 — CLI 门禁（release-gate-and-shared-coverage 切片 1）', () => {
  it('UT-S43-15: 字段校验与受门环境', () => {
    // ① 合法：通过、EnvView 含字段、deploy-done 被拒、没有未知字段警告
    const a = rg();
    const check = json(a, ['env', 'check']);
    expect(check.status, check.stderr).toBe(0);
    expect(check.data.ok).toBe(true);
    expect(JSON.stringify(check.data.warnings)).not.toContain('ENV_UNKNOWN_FIELD');
    const show = json(a, ['env', 'show', 'prod']);
    expect(show.status, show.stderr).toBe(0);
    expect(show.data.require_release_pass).toBe(true);
    const list = json(a, ['env', 'list']);
    expect(list.data.environments.find((e: any) => e.id === 'prod').require_release_pass).toBe(true);
    expect('require_release_pass' in list.data.environments.find((e: any) => e.id === 'test')).toBe(false);
    withProposal(a);
    expect(json(a, ['deploy-done', '--env', 'prod', '--ref', 'HEAD']).error.code).toBe('DEPLOY_DONE_GATED_ENV');

    // ②～④ 非法：字符串值、写在未配置 deploy 的环境上、以转义键书写
    const invalid: Array<[string, (f: Rg) => void]> = [
      ['字符串值', f => registry(f.root, { require_release_pass: 'true' })],
      ['未配置 deploy', f => registry(f.root, { require_release_pass: true }, null)],
      ['转义键', f => registry(f.root, {}, SCRIPT_CFG, [
        'schema_version: 1', 'environments:',
        '  - {id: test, name: Test, tier: test, deploy: {mode: script, script: deploy/run.sh}}',
        '  - id: prod', '    name: Production', '    tier: prod', '    deploy: {mode: script, script: deploy/run.sh}',
        '    "require_\\u0072elease_pass": true', '',
      ].join('\n'))],
    ];
    for (const [label, mutate] of invalid) {
      const f = rg();
      mutate(f);
      const c = json(f, ['env', 'check']);
      expect(c.status, label).toBe(1);
      const fields = JSON.stringify(c.data?.errors ?? c.error);
      expect(fields, label).toContain('ENV_FIELD_INVALID');
      expect(fields, label).toContain('require_release_pass');
      expect(json(f, ['deploy', '--env', 'prod', '--ref', 'HEAD']).error.code, label).toBe('ENV_REGISTRY_INVALID');
    }

    // ⑥ 单独的引号键（不含转义）：原文含字段名字面量，照常合法（§12.1）
    const q = rg({ prodExtra: {} });
    registry(q.root, {}, SCRIPT_CFG, [
      'schema_version: 1', 'environments:',
      '  - {id: test, name: Test, tier: test, deploy: {mode: script, script: deploy/run.sh}}',
      '  - id: prod', '    name: Production', '    tier: prod', '    deploy: {mode: script, script: deploy/run.sh}',
      '    "require_release_pass": true', '',
    ].join('\n'));
    expect(json(q, ['env', 'check']).data.ok).toBe(true);
    expect(json(q, ['env', 'show', 'prod']).data.require_release_pass).toBe(true);

    // ⑦ 合法环境与转义键环境并存：逐条判定，另一个环境的普通键不能为转义键作保（两种顺序，code-r1 F5）
    const plainEnv = ['  - id: test', '    name: Test', '    tier: test', '    deploy: {mode: script, script: deploy/run.sh}', '    require_release_pass: true'];
    const escapedEnv = ['  - id: prod', '    name: Production', '    tier: prod', '    deploy: {mode: script, script: deploy/run.sh}', '    "require_\\u0072elease_pass": true'];
    for (const [label, order] of [['合法在前', [plainEnv, escapedEnv]], ['转义在前', [escapedEnv, plainEnv]]] as const) {
      const m = rg({ prodExtra: {} });
      registry(m.root, {}, SCRIPT_CFG, ['schema_version: 1', 'environments:', ...order[0], ...order[1], ''].join('\n'));
      const c = json(m, ['env', 'check']);
      expect(c.status, label).toBe(1);
      const errs = (c.data?.errors ?? []) as Array<Record<string, string>>;
      expect(errs.some(e => e.code === 'ENV_FIELD_INVALID' && e.environment === 'prod' && e.field === 'require_release_pass'), `${label} ${JSON.stringify(errs)}`).toBe(true);
      expect(errs.some(e => e.environment === 'test' && e.field === 'require_release_pass'), label).toBe(false);
      expect(json(m, ['deploy', '--env', 'prod', '--ref', 'HEAD']).error.code, label).toBe('ENV_REGISTRY_INVALID');
    }

    // ⑧ 同一环境内另有名称含字段名字面量的扩展键：不能为转义的门禁键作保（code-r2 F5）
    const ext = rg({ prodExtra: {} });
    registry(ext.root, {}, SCRIPT_CFG, [
      'schema_version: 1', 'environments:',
      '  - {id: test, name: Test, tier: test, deploy: {mode: script, script: deploy/run.sh}}',
      '  - id: prod', '    name: Production', '    tier: prod', '    deploy: {mode: script, script: deploy/run.sh}',
      '    x_require_release_pass_note: hi', '    "require_\\u0072elease_pass": true', '',
    ].join('\n'));
    const extCheck = json(ext, ['env', 'check']);
    expect(extCheck.status).toBe(1);
    const extErrs = (extCheck.data?.errors ?? []) as Array<Record<string, string>>;
    expect(extErrs.some(e => e.code === 'ENV_FIELD_INVALID' && e.environment === 'prod' && e.field === 'require_release_pass'), JSON.stringify(extErrs)).toBe(true);
    expect(json(ext, ['deploy', '--env', 'prod', '--ref', 'HEAD']).error.code).toBe('ENV_REGISTRY_INVALID');
    // 扩展键本身只是未知字段警告，同一环境的普通门禁键照常合法
    const extOk = rg({ prodExtra: {} });
    registry(extOk.root, {}, SCRIPT_CFG, [
      'schema_version: 1', 'environments:',
      '  - id: prod', '    name: Production', '    tier: prod', '    deploy: {mode: script, script: deploy/run.sh}',
      '    x_require_release_pass_note: hi', '    require_release_pass: true', '',
    ].join('\n'));
    const okCheck = json(extOk, ['env', 'check']);
    expect(okCheck.data.ok).toBe(true);
    expect(JSON.stringify(okCheck.data.warnings)).toContain('x_require_release_pass_note');

    // ⑤ 只写 false：不是受门环境，deploy-done 行为与未写时一致（不以 DEPLOY_DONE_GATED_ENV 拒绝）
    const e = rg({ prodExtra: { require_release_pass: false } });
    expect(json(e, ['env', 'check']).data.ok).toBe(true);
    expect(json(e, ['env', 'show', 'prod']).data.require_release_pass).toBe(false);
    withProposal(e);
    expect(json(e, ['deploy-done', '--env', 'prod', '--ref', 'HEAD']).error?.code).not.toBe('DEPLOY_DONE_GATED_ENV');
    // 只写 false 时部署不检查发布级验收
    expect(json(e, ['deploy', '--env', 'prod', '--ref', 'HEAD', '--channel', 'version']).status).toBe(0);
  }, TIMEOUT);

  it('UT-S43-16: 没有有效发布级 PASS 时零执行零写入', () => {
    const cases: Array<[string, (f: Rg) => string | null, string]> = [
      ['no_conclusive_run', () => null, 'no_conclusive_run'],
      ['latest_failed', f => { writeRun(f, f.X, { minute: 10 }); return writeRun(f, f.X, { result: 'FAIL', minute: 20 }); }, 'latest_failed'],
      ['other_platform_only', f => { writeRun(f, f.X, { platform: OTHER_PLATFORM }); return null; }, 'other_platform_only'],
      ['other_commit_only', f => { writeRun(f, '9'.repeat(40)); return null; }, 'other_commit_only'],
    ];
    for (const [label, prepare, reason] of cases) {
      const f = rg();
      const latest = prepare(f);
      const error = expectReleaseUnverified(f, ['--env', 'prod', '--ref', 'HEAD', '--channel', 'version'], reason, f.X);
      expect(error.details.latest_run_id, label).toBe(latest);
      // 与 verify --release --check 的判定一致
      const chk = json(f, ['verify', '--release', '--check', '--commit', f.X]);
      expect(chk.data.valid, label).toBe(false);
      expect(chk.data.reason, label).toBe(reason);
    }
  }, TIMEOUT);

  it('UT-S43-17: 有 PASS 时照常部署并留痕', () => {
    const f = rg();
    const runId = releaseVerify(f);
    const prod = json(f, ['deploy', '--env', 'prod', '--ref', 'HEAD', '--channel', 'version']);
    expect(prod.status, prod.stderr).toBe(0);
    expect(prod.data.status).toBe('done');
    expect(prod.data.release_run_id).toBe(runId);
    expect(deploys(f, 'prod').at(-1)!.release_run_id).toBe(runId);
    // 未写该字段的 test：输出与记录都不含 release_run_id
    const test = json(f, ['deploy', '--env', 'test', '--ref', 'HEAD', '--channel', 'version']);
    expect(test.status, test.stderr).toBe(0);
    expect('release_run_id' in test.data).toBe(false);
    expect('release_run_id' in deploys(f, 'test').at(-1)!).toBe(false);
    const hist = json(f, ['env', 'show', 'prod']).data.history;
    expect(hist.find((h: any) => h.kind === 'deploy').release_run_id).toBe(runId);
    // 文本输出给出所依据的运行
    const text = cli(f, ['deploy', '--env', 'prod', '--ref', 'HEAD', '--channel', 'version']);
    expect(text.status, text.stderr).toBe(0);
    expect(text.stdout).toContain(`Release-level verification: ${runId}`);
  }, TIMEOUT);

  it('UT-S43-18: 锁内复核', async () => {
    const f = rg();
    writeRun(f, f.X, { minute: 10 });
    const startsBefore = starts(f).length;
    const r = await deployInProcess(f, { env: 'prod', ref: 'HEAD', channel: 'version' } as DeployCliOptions, {
      beforeAcquire: () => { writeRun(f, f.X, { result: 'FAIL', minute: 30 }); },
    });
    expect(r.exit).toBe(1);
    expect(r.error.code).toBe('DEPLOY_RELEASE_UNVERIFIED');
    expect(r.error.details.reason).toBe('latest_failed');
    expect(starts(f).length).toBe(startsBefore);
    expect(deploys(f, 'prod')).toHaveLength(0);
    expect(existsSync(join(f.root, 'logos/.openlogos-runtime/deploy-locks/prod.lock'))).toBe(false);
    // 锁已释放：随后的部署照常取得锁（仍因 FAIL 被拒，而不是 DEPLOY_IN_PROGRESS）
    expect(json(f, ['deploy', '--env', 'prod', '--ref', 'HEAD', '--channel', 'version']).error.code).toBe('DEPLOY_RELEASE_UNVERIFIED');
  }, TIMEOUT);

  it('UT-S43-19: 与晋级、审批的顺序；dry-run、回滚与 agent 方式', () => {
    const gates = { promote_from: 'test', require_approval: true, require_release_pass: true };
    // ① 三项都不满足 → 晋级先报
    const f = rg({ prodExtra: gates });
    expect(json(f, ['deploy', '--env', 'prod', '--ref', 'HEAD', '--channel', 'version']).error.code).toBe('DEPLOY_PROMOTION_UNVERIFIED');
    // ② test 已验证 X（直接写 verified smoke 记录）、无 PASS、未审批 → 发布级验收
    put(f.root, DEPLOY_LEDGER_REL, `${JSON.stringify({
      kind: 'smoke', environment: 'test', slug: null, recorded_at: '2026-11-29T00:00:00.000Z', observed_head: f.X, observed_dirty: false,
      deploy_id: 'tst-1', ref: f.X, result: 'pass', env_evidence: 'declared', fresh_results: true, deploy_env_confirmed: true, verified: true,
    })}\n`);
    expect(json(f, ['deploy', '--env', 'prod', '--ref', 'HEAD', '--channel', 'version']).error.code).toBe('DEPLOY_RELEASE_UNVERIFIED');
    // ③ 有 PASS、未审批 → 审批
    const runId = writeRun(f, f.X);
    expect(json(f, ['deploy', '--env', 'prod', '--ref', 'HEAD', '--channel', 'version']).error.code).toBe('DEPLOY_APPROVAL_REQUIRED');
    // ④ dry-run：三项满足时 plan 给出依据的运行，不取锁、不写文件
    const approve = cli(f, ['approve', '--env', 'prod', '--ref', 'HEAD', '--format', 'json']);
    expect(approve.status, approve.stderr).toBe(0);
    const before = treeHash(f);
    const dry = json(f, ['deploy', '--env', 'prod', '--ref', 'HEAD', '--channel', 'version', '--dry-run']);
    expect(dry.status, dry.stderr).toBe(0);
    expect(dry.data.status).toBe('dry-run');
    expect(dry.data.plan.release_run_id).toBe(runId);
    expect(treeHash(f)).toBe(before);
    expect(starts(f)).toHaveLength(0);

    // ⑤ 回滚不检查发布级验收，记录 release_run_id=null
    const g = rg();
    writeRun(g, g.X);
    expect(json(g, ['deploy', '--env', 'prod', '--ref', 'HEAD', '--channel', 'version']).status).toBe(0);
    const Y = commit(g, 'v2');
    writeRun(g, Y, { minute: 20 });
    expect(json(g, ['deploy', '--env', 'prod', '--ref', 'HEAD', '--channel', 'version']).status).toBe(0);
    // 删除全部发布级记录：回滚目标 X 已没有 PASS，回滚仍可进行
    rmSync(join(g.root, HISTORY_DIR), { recursive: true, force: true });
    const rb = json(g, ['deploy', '--env', 'prod', '--rollback', '--channel', 'version']);
    expect(rb.status, rb.stderr).toBe(0);
    expect(rb.data.release_run_id).toBeNull();
    expect(deploys(g, 'prod').at(-1)!).toMatchObject({ rollback: true, release_run_id: null, ref: g.X });

    // ⑥ agent 方式：未决记录携带 release_run_id；--complete 不重新检查
    const h = rg({ prodDeploy: AGENT_CFG });
    const agentRun = writeRun(h, h.X);
    const pend = json(h, ['deploy', '--env', 'prod', '--ref', 'HEAD', '--channel', 'version']);
    expect(pend.status, pend.stderr).toBe(0);
    expect(pend.data.status).toBe('awaiting-agent');
    expect(pend.data.release_run_id).toBe(agentRun);
    const pendingRecord = JSON.parse(readFileSync(join(h.root, DEPLOY_PENDING_REL, 'prod.json'), 'utf-8'));
    expect(pendingRecord.release_run_id).toBe(agentRun);
    writeRun(h, h.X, { result: 'FAIL', minute: 40 });
    const done = json(h, ['deploy', '--env', 'prod', '--complete', pend.data.deploy_id, '--result', 'done']);
    expect(done.status, done.stderr).toBe(0);
    expect(deploys(h, 'prod').at(-1)!).toMatchObject({ result: 'done', mode: 'agent', release_run_id: agentRun });
  }, TIMEOUT);

  it('UT-S43-20: 不能越过', () => {
    const f = rg({ prodExtra: { promote_from: 'test', require_release_pass: true } });
    const error = expectReleaseUnverified(f, ['--env', 'prod', '--ref', 'HEAD', '--channel', 'version', '--force-promote', '紧急'], 'no_conclusive_run', f.X);
    expect(error.message).toContain('cannot be bypassed');
    // deploy 没有可越过本检查的参数
    const help = cli(f, ['deploy', '--help']);
    expect(help.stdout + help.stderr).not.toMatch(/skip-release|force-release|no-release/);
    const unknown = json(f, ['deploy', '--env', 'prod', '--ref', 'HEAD', '--skip-release-check']);
    expect(unknown.status).not.toBe(0);
    expect(starts(f)).toHaveLength(0);
  }, TIMEOUT);

  it('UT-S43-21: guard 保护写有该字段的登记表', () => {
    const f = rg();
    const regPath = join(f.root, ENV_REGISTRY_REL);
    const before = readFileSync(regPath, 'utf-8');
    const edit = { file_path: regPath, old_string: 'require_release_pass: true', new_string: 'require_release_pass: false' };
    const ask = guard(f, 'Edit', edit, 'default');
    expect(ask.exitCode, ask.stderr).toBe(0);
    expect(JSON.parse(ask.stdout.trim()).hookSpecificOutput.permissionDecision).toBe('ask');
    expect(guard(f, 'Edit', edit, 'bypassPermissions').exitCode).toBe(2);
    const sed = guard(f, 'Bash', { command: "sed -i '' 's/require_release_pass: true/require_release_pass: false/' logos/environments.yaml" }, 'default');
    expect(sed.exitCode).toBe(2);
    expect(sed.stderr).toContain('require_release_pass');
    expect(readFileSync(regPath, 'utf-8')).toBe(before);
    // Cursor：可确定写入该文件的 shell 命令 deny
    const require = createRequire(import.meta.url);
    const runtime = require(join(REPO_ROOT, 'plugin-cursor', 'hooks', 'runtime.cjs'));
    expect(runtime.decideShell(f.root, "sed -i '' 's/true/false/' logos/environments.yaml", 'darwin').decision).toBe('deny');
    expect(runtime.decideShell(f.root, 'rm logos/environments.yaml', 'darwin').decision).toBe('deny');
    // 无门禁的登记表：首次加入该字段按 guard.exempt 放行
    const g = rg({ prodExtra: {} });
    const gPath = join(g.root, ENV_REGISTRY_REL);
    const addField = guard(g, 'Edit', { file_path: gPath, old_string: 'tier: prod', new_string: 'tier: prod\n      require_release_pass: true' }, 'bypassPermissions');
    expect(addField.exitCode, addField.stderr).toBe(0);
    expect(addField.stdout).not.toContain('"ask"');
  }, TIMEOUT);

  it('UT-S43-22: 未写本字段零回归', () => {
    const baseline = JSON.parse(readFileSync(BASELINE, 'utf-8'));
    const current = observeReleaseGateZeroRegression(CLI);
    const names = ['no-registry', 'registry-without-gates', 'deploy-enabled-without-gates', 'deploy-enabled-promotion-approval-only'];
    expect(Object.keys(current)).toEqual(names);
    for (const name of names) {
      stripDefaultManualAcceptanceFromSteps(current[name].steps, name);
      stripDefaultManualAcceptanceFromSteps(baseline[name].steps, name);
      // 输出、退出码、账本字节与提案目录文件与引入本提案前（0.16.34）的基线逐字一致（版本号已由夹具规范化）
      expect(current[name], `${name} 与引入前基线逐字一致`).toEqual(baseline[name]);
      const text = JSON.stringify(current[name]);
      for (const k of ['require_release_pass', 'release_run_id', 'DEPLOY_RELEASE_UNVERIFIED']) {
        expect(text.includes(k), `${name} 不出现 ${k}`).toBe(false);
      }
    }
  }, 600_000);
});

describe('S43 部署前要求发布级验收通过 — 场景（release-gate-and-shared-coverage 切片 1）', () => {
  it('ST-S43-05: 门禁全链路', () => {
    const f = rg({ prodDeploy: AGENT_CFG });
    // ① 没有任何发布级结论
    expectReleaseUnverified(f, ['--env', 'prod', '--ref', 'HEAD', '--channel', 'version'], 'no_conclusive_run', f.X);
    // ② 真实发布级验收
    const runId = releaseVerify(f);
    // ③ 过门，进入 awaiting-agent
    const pend = json(f, ['deploy', '--env', 'prod', '--ref', 'HEAD', '--channel', 'version']);
    expect(pend.status, pend.stderr).toBe(0);
    expect(pend.data).toMatchObject({ status: 'awaiting-agent', ref_requested: f.X, release_run_id: runId });
    // ④ 记账
    const done = json(f, ['deploy', '--env', 'prod', '--complete', pend.data.deploy_id, '--result', 'done']);
    expect(done.status, done.stderr).toBe(0);
    expect(deploys(f, 'prod').at(-1)!).toMatchObject({ result: 'done', release_run_id: runId, ref: f.X });
    // ⑤ 视图
    expect(json(f, ['env', 'show', 'prod']).data.current_ref).toBe(f.X);
  }, TIMEOUT);

  it('ST-S43-06: --auto 停点与补跑后续跑', () => {
    const f = rg({ locale: 'zh' });
    withProposal(f);
    // ① deployment-executor 的部署调用：提案通道被门禁拦下，不写 DEPLOY_DONE
    const first = json(f, ['deploy', '--env', 'prod']);
    expect(first.status, first.stderr).toBe(1);
    expect(first.error.code).toBe('DEPLOY_RELEASE_UNVERIFIED');
    expect(first.error.message).toContain('发布级验收');
    expect(existsSync(join(f.root, 'logos/changes/ship-it/DEPLOY_DONE'))).toBe(false);
    // ② guard：无人值守模式下改登记表关闭门禁被阻断
    const regPath = join(f.root, ENV_REGISTRY_REL);
    const before = readFileSync(regPath, 'utf-8');
    const g = guard(f, 'Edit', { file_path: regPath, old_string: 'require_release_pass: true', new_string: 'require_release_pass: false' }, 'bypassPermissions');
    expect(g.exitCode).toBe(2);
    expect(readFileSync(regPath, 'utf-8')).toBe(before);
    // ③ deploy-done 绕道被拒
    expect(json(f, ['deploy-done', '--env', 'prod', '--ref', 'HEAD']).error.code).toBe('DEPLOY_DONE_GATED_ENV');
    // ④ 补跑发布级验收（提案文件不在版本库中视为 lifecycle 路径之外的改动时先提交）
    git(f.root, ['add', '-A']);
    git(f.root, ['commit', '-qm', 'proposal']);
    const head = git(f.root, ['rev-parse', 'HEAD']);
    const runId = releaseVerify(f);
    // ⑤ 重新驱动：成功并写 DEPLOY_DONE
    const again = json(f, ['deploy', '--env', 'prod']);
    expect(again.status, again.stderr).toBe(0);
    expect(again.data).toMatchObject({ status: 'done', release_run_id: runId, ref_requested: head });
    expect(existsSync(join(f.root, 'logos/changes/ship-it/DEPLOY_DONE'))).toBe(true);
  }, TIMEOUT);
});
