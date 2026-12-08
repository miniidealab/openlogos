/**
 * release-gate-and-shared-coverage 切片 3：本仓 prod 发布入口（scripts/release-gate.mjs、publish.yml、website 部署脚本）。
 *
 * 覆盖 UT-S43-23～UT-S43-29、ST-S43-07（logos/resources/test/core-S43-test-cases.md
 * 「S43 部署前要求发布级验收通过测试（release-gate-and-shared-coverage）」）。UT-S43-30（release-0-16-52 决策 C12）见 s43-release-proposal-channel.test.ts。
 * 规范源：功能规格 §2.116.8；部署方案「本仓 prod 发布（release-gate-and-shared-coverage）」；场景 S43 Step 1、12、13，
 * EX-43.22～EX-43.24、EX-43.26。
 *
 * 全部用例在一次性仓库副本中执行：本仓的 scripts/release-gate.mjs 与 repo-release-policy.json（release_platform 改为本机平台，
 * 使用例与平台无关）、cli/package.json，cli/dist 与 cli/node_modules 以符号链接指向本仓构建产物；全局 CLI（PATH 上的 openlogos）
 * 是本仓 cli/dist 的包装；npm、npx 与发布动作以记录型替身代替，断言替身调用次数与上传内容。不创建本仓 tag、不推送、不联网。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { makeTempRoot } from './helpers.js';
import { DEPLOY_LEDGER_REL, DEPLOY_PENDING_REL, ENV_REGISTRY_REL } from '../src/lib/environments.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../..');
const CLI = join(REPO, 'cli', 'dist', 'index.js');
const PLATFORM = `${process.platform}-${process.arch}`;
const OTHER_PLATFORM = PLATFORM === 'linux-x64' ? 'darwin-arm64' : 'linux-x64';
const HISTORY_DIR = 'logos/resources/verify/history';
const CONFIG_REL = 'logos/logos.config.json';
const TIMEOUT = 240_000;
const REAL_NPM = (spawnSync('sh', ['-c', 'command -v npm'], { encoding: 'utf-8' }).stdout ?? '').trim();
const POLICY = JSON.parse(readFileSync(join(REPO, 'scripts/repo-release-policy.json'), 'utf-8'));
const LEGACY = POLICY.legacy_shared_paths as string[];

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

interface Copy {
  root: string;
  bin: string;
  log: string;
  X: string;
}

function put(root: string, rel: string, content: string, mode?: number): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
  if (mode !== undefined) chmodSync(join(root, rel), mode);
}

const GIT_ENV = { GIT_AUTHOR_NAME: 'rg', GIT_AUTHOR_EMAIL: 'rg@example.invalid', GIT_COMMITTER_NAME: 'rg', GIT_COMMITTER_EMAIL: 'rg@example.invalid' };
function git(root: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf-8', env: { ...process.env, ...GIT_ENV } });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

/**
 * 一次性仓库副本。config：logos.config.json 的初始内容（null 表示不写，模拟干净检出缺少本机配置）；
 * registry：logos/environments.yaml 的初始内容（null 表示不写）。
 */
function copy(opts: { config?: Record<string, unknown> | null; registry?: string | null } = {}): Copy {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  const stubs = join(root, '..', `stubs-${createHash('sha1').update(root).digest('hex').slice(0, 8)}`);
  cleanups.push(() => spawnSync('rm', ['-rf', stubs]));
  copyFileSync(join(REPO, 'scripts/release-gate.mjs'), join(mkdirP(root, 'scripts'), 'release-gate.mjs'));
  // 副本的测试入口改为记录型小程序（本仓真实入口 cd cli && npm test 会跑本仓全部测试）；发布平台改为本机平台
  put(root, 'scripts/repo-release-policy.json', `${JSON.stringify({ ...POLICY, release_platform: PLATFORM, verify: { ...POLICY.verify, pre_run_command: 'node run-tests.js' } }, null, 2)}\n`);
  copyFileSync(join(REPO, 'cli/package.json'), join(mkdirP(root, 'cli'), 'package.json'));
  symlinkSync(join(REPO, 'cli/dist'), join(root, 'cli/dist'));
  symlinkSync(join(REPO, 'cli/node_modules'), join(root, 'cli/node_modules'));
  put(root, 'website/package.json', `${JSON.stringify({ name: 'site', private: true, scripts: { build: 'node build.js', deploy: 'node ../scripts/release-gate.mjs deploy-website --commit HEAD' } }, null, 2)}\n`);
  put(root, 'website/build.js', "const fs=require('fs');fs.rmSync('dist',{recursive:true,force:true});fs.mkdirSync('dist');for(const f of fs.readdirSync('src'))fs.copyFileSync('src/'+f,'dist/'+f);\n");
  put(root, 'website/src/index.html', '<h1>v1</h1>\n');
  put(root, 'run-tests.js', "const fs=require('fs');fs.mkdirSync('logos/resources/verify',{recursive:true});fs.appendFileSync('logos/resources/verify/test-results.jsonl',JSON.stringify({id:'UT-S01-01',status:'pass',timestamp:new Date().toISOString()})+'\\n');\n");
  put(root, 'version.txt', '1.0.0\n');
  put(root, '.gitignore', '/logos/*\ncli/dist\ncli/node_modules\nwebsite/dist\n');
  if (opts.config !== null) {
    put(root, CONFIG_REL, `${JSON.stringify(opts.config ?? {
      name: 'rg', locale: 'en', description: '', documents: {},
      verify: { result_path: 'logos/resources/verify/test-results.jsonl', pre_run_command: 'node run-tests.js' },
    }, null, 2)}\n`);
  }
  if (opts.registry) put(root, ENV_REGISTRY_REL, opts.registry);
  put(root, 'logos/logos-project.yaml', 'project:\n  name: "rg"\nmodules:\n  - id: core\n    name: Core\n    lifecycle: launched\n');
  put(root, 'logos/resources/test/core-S01-test-cases.md', '# core-S01\n\n| ID | 描述 |\n|---|---|\n| UT-S01-01 | demo |\n');
  // 替身：全局 openlogos 为本仓构建产物；npm 的 ci 不安装、run build 执行站点构建，其余转交真实 npm；npx 记录上传内容
  const log = join(stubs, 'calls.log');
  put(stubs, 'bin/openlogos', `#!/bin/sh\nexec "${process.execPath}" "${CLI}" "$@"\n`, 0o755);
  put(stubs, 'bin/npm', `#!/bin/sh
echo "npm $*|$PWD" >> "${log}"
if [ "$1" = "ci" ]; then exit 0; fi
if [ "$1" = "run" ] && [ "$2" = "build" ]; then exec "${process.execPath}" build.js; fi
exec "${REAL_NPM}" "$@"
`, 0o755);
  put(stubs, 'bin/npx', `#!/usr/bin/env node
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const files = fs.readdirSync('dist').sort().map(f => f + ':' + crypto.createHash('sha256').update(fs.readFileSync(path.join('dist', f))).digest('hex'));
const args = process.argv.slice(2).join(' ');
// 上传替身同时校验目标项目与生产分支（code-r1 F3）：漏传 --branch 会发成 Preview，不能算上传成功
if (!/--project-name openlogos( |$)/.test(args) || !/--branch master( |$)/.test(args)) { fs.appendFileSync(${JSON.stringify(log)}, 'BAD-UPLOAD ' + args + '\\n'); process.exit(5); }
fs.appendFileSync(${JSON.stringify(log)}, 'UPLOAD ' + args + '|' + files.join(',') + '\\n');
if (fs.existsSync(${JSON.stringify(join(stubs, 'upload-fail'))})) process.exit(4);
`, 0o755);
  git(root, ['init', '-q']);
  git(root, ['add', '-A']);
  git(root, ['commit', '-qm', 'v1']);
  return { root, bin: join(stubs, 'bin'), log, X: git(root, ['rev-parse', 'HEAD']) };
}
function mkdirP(root: string, rel: string): string {
  mkdirSync(join(root, rel), { recursive: true });
  return join(root, rel);
}

const env = (c: Copy, extra: Record<string, string | undefined> = {}) => ({ ...process.env, ...GIT_ENV, PATH: `${c.bin}:${process.env.PATH ?? ''}`, NO_COLOR: '1', ...extra });

function gate(c: Copy, args: string[], cwd = c.root): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync(process.execPath, [join(c.root, 'scripts/release-gate.mjs'), ...args], { cwd, encoding: 'utf-8', timeout: 120_000, env: env(c) });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

function ol(c: Copy, args: string[]): { status: number | null; data: any; error: any; stderr: string } {
  const r = spawnSync(process.execPath, [CLI, ...args, '--format', 'json'], { cwd: c.root, encoding: 'utf-8', timeout: 180_000, env: env(c) });
  let data = null;
  let error = null;
  try { data = JSON.parse((r.stdout ?? '').trim().split('\n').pop()!).data; } catch { /* 失败路径 */ }
  try { error = JSON.parse((r.stderr ?? '').trim().split('\n').pop()!).error; } catch { /* 成功路径 */ }
  return { status: r.status, data, error, stderr: r.stderr ?? '' };
}

const calls = (c: Copy): string[] => (existsSync(c.log) ? readFileSync(c.log, 'utf-8').trim().split('\n').filter(Boolean) : []);
const uploads = (c: Copy): string[] => calls(c).filter(l => l.startsWith('UPLOAD '));
const bytes = (c: Copy, rel: string): string | null => (existsSync(join(c.root, rel)) ? readFileSync(join(c.root, rel), 'utf-8') : null);

let seq = 0;
/** 一条有结论的发布级运行记录。 */
function record(commit: string, over: { platform?: string; result?: 'PASS' | 'FAIL'; minute?: number } = {}): Record<string, any> {
  seq += 1;
  const minute = over.minute ?? 10;
  const result = over.result ?? 'PASS';
  const runId = `20261129T21${String(minute).padStart(2, '0')}00000Z-verify-${String(seq).padStart(6, '0')}`;
  return {
    schema: 'openlogos/verification-run@1', run_id: runId, kind: 'verify',
    started_at: `2026-11-29T21:${String(minute).padStart(2, '0')}:00.000Z`, finished_at: `2026-11-29T21:${String(minute).padStart(2, '0')}:30.000Z`,
    outcome: 'completed', gate: { result, reason: result === 'PASS' ? null : 'failed_cases' }, error_code: null,
    proposal: null, module_scope: null, verify_mode: null, attempted_slice_id: null, environment: null, deploy_id: null,
    counts: { defined: 1, executed: 1, passed: result === 'PASS' ? 1 : 0, failed: result === 'PASS' ? 0 : 1, skipped: 0, uncovered: 0 },
    failed_ids: result === 'PASS' ? [] : ['UT-S01-01'], skipped_ids: [], uncovered_ids: [], flaky_ids: [],
    level: 'release', platform: over.platform ?? PLATFORM, result_source: 'executed',
    commit: { head: commit, dirty: false }, cli_version: '0.16.35', raw_location: 'local',
  };
}
/** 把发布级运行记录写入副本的验收历史（本机结论）；返回 run_id。 */
function writeRun(c: Copy, commit: string, over: Parameters<typeof record>[1] = {}): string {
  const rec = record(commit, over);
  put(c.root, `${HISTORY_DIR}/${rec.run_id}.json`, `${JSON.stringify(rec, null, 2)}\n`);
  return rec.run_id;
}

function commitVersion(c: Copy, version: string): string {
  put(c.root, 'version.txt', `${version}\n`);
  git(c.root, ['add', '-A']);
  git(c.root, ['commit', '-qm', version]);
  return git(c.root, ['rev-parse', 'HEAD']);
}

/** 注释 tag，说明为给定文本（用于构造不合格证据）。 */
function annotatedTag(c: Copy, name: string, sha: string, message: string): void {
  const file = join(c.root, '..', `msg-${name}-${seq}.txt`);
  writeFileSync(file, message);
  cleanups.push(() => spawnSync('rm', ['-f', file]));
  git(c.root, ['tag', '-a', name, sha, '-F', file]);
}
const evidence = (rec: Record<string, any>) => `vT\n\n<!-- openlogos-release-evidence:begin -->\n${JSON.stringify(rec)}\n<!-- openlogos-release-evidence:end -->\n`;

/**
 * 按 publish.yml 的任务顺序模拟一次 tag 工作流：check-tag → npm 发布 → Windows 双源就绪 → 分发（GitHub Release 与官网）。
 * 发布动作是记录型替身（写入调用记录）；failWindows 时 Windows 任务失败、分发不执行。
 */
function workflow(c: Copy, tagName: string, sha: string, opts: { failWindows?: boolean } = {}): 'published' | 'blocked' | 'downstream-failed' {
  const check = gate(c, ['check-tag', '--tag', tagName, '--commit', sha]);
  if (check.status !== 0) return 'blocked';
  writeFileSync(c.log, `PUBLISH ${tagName}\n`, { flag: 'a' });
  if (opts.failWindows) { writeFileSync(c.log, `WINDOWS-FAIL ${tagName}\n`, { flag: 'a' }); return 'downstream-failed'; }
  writeFileSync(c.log, `WINDOWS ${tagName}\nDISTRIBUTE ${tagName}\n`, { flag: 'a' });
  return 'published';
}
/** 只重试同一次工作流中失败的任务（Windows 验证与分发），不重新 npm 发布。 */
function rerunFailed(c: Copy, tagName: string): void {
  writeFileSync(c.log, `WINDOWS ${tagName}\nDISTRIBUTE ${tagName}\n`, { flag: 'a' });
}
const count = (c: Copy, prefix: string) => calls(c).filter(l => l === prefix).length;

function ledger(c: Copy): Array<Record<string, any>> {
  const p = join(c.root, DEPLOY_LEDGER_REL);
  return existsSync(p) ? readFileSync(p, 'utf-8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
}
const prodDeploys = (c: Copy) => ledger(c).filter(r => r.kind === 'deploy' && r.environment === 'prod');
const pendingFile = (c: Copy) => join(c.root, DEPLOY_PENDING_REL, 'prod.json');

/** 副本已 apply 的状态（prod 为 agent 方式、写有门禁）。 */
function applied(): Copy {
  const c = copy();
  const r = gate(c, ['apply']);
  expect(r.status, r.stderr).toBe(0);
  return c;
}

describe('S43 部署前要求发布级验收通过 — 本仓发布入口（release-gate-and-shared-coverage 切片 3）', () => {
  it('UT-S43-23: npm 入口：check-tag 核验 tag 携带的证据', () => {
    const c = copy();
    const Y = commitVersion(c, '1.0.1');
    const X = c.X;
    const variants: Array<[string, () => void, boolean]> = [
      ['① 轻量 tag', () => git(c.root, ['tag', 'v1', X]), false],
      ['② 说明无运行记录', () => annotatedTag(c, 'v2', X, 'v2\n\nno evidence\n'), false],
      ['③ 运行记录属于另一提交', () => annotatedTag(c, 'v3', X, evidence(record(Y))), false],
      ['④ 平台不是发布平台', () => annotatedTag(c, 'v4', X, evidence(record(X, { platform: OTHER_PLATFORM }))), false],
      ['⑤ 结论 FAIL', () => annotatedTag(c, 'v5', X, evidence(record(X, { result: 'FAIL' }))), false],
      ['⑥ 合格', () => annotatedTag(c, 'v6', X, evidence(record(X))), true],
    ];
    variants.forEach(([label, make, ok], i) => {
      make();
      const tagName = `v${i + 1}`;
      const before = count(c, `PUBLISH ${tagName}`);
      const r = gate(c, ['check-tag', '--tag', tagName, '--commit', X]);
      expect(r.status, `${label} ${r.stderr}`).toBe(ok ? 0 : 1);
      if (!ok) expect(r.stderr.trim(), label).not.toBe('');
      // 「核验 → 发布」的顺序：核验失败时发布动作调用 0 次
      expect(workflow(c, tagName, X), label).toBe(ok ? 'published' : 'blocked');
      expect(count(c, `PUBLISH ${tagName}`) - before, label).toBe(ok ? 1 : 0);
    });
    // check-tag 读取的是本次构建产物中的判定实现
    expect(readFileSync(join(REPO, 'scripts/release-gate.mjs'), 'utf-8')).toContain("join(root, 'cli', 'dist', 'commands', 'verify-release.js')");
    // publish.yml：核验步骤位于构建之后、打包与 npm publish 之前
    const wf = readFileSync(join(REPO, '.github/workflows/publish.yml'), 'utf-8');
    const at = (s: string) => wf.indexOf(s);
    expect(at('release-gate.mjs check-tag')).toBeGreaterThan(at('run: npm run build'));
    expect(at('release-gate.mjs check-tag')).toBeLessThan(at('run: rm -f miniidealab-openlogos-*.tgz && npm pack'));
    expect(at('release-gate.mjs check-tag')).toBeLessThan(at('run: npm publish'));
  }, TIMEOUT);

  it('UT-S43-24: 官网入口：从已核验 SHA 的隔离检出构建', () => {
    const c = copy();
    // ① 没有发布级 PASS：不构建、不上传
    const r1 = gate(c, ['deploy-website', '--commit', c.X]);
    expect(r1.status).toBe(1);
    expect(r1.stderr).toContain('openlogos verify --release');
    expect(uploads(c)).toHaveLength(0);
    expect(calls(c).filter(l => l.startsWith('npm run build'))).toHaveLength(0);
    // ② 有 PASS：上传一次
    writeRun(c, c.X);
    const r2 = gate(c, ['deploy-website', '--commit', c.X]);
    expect(r2.status, r2.stderr).toBe(0);
    expect(uploads(c)).toHaveLength(1);
    const clean = uploads(c)[0].split('|')[1];
    expect(uploads(c)[0]).toContain('UPLOAD wrangler pages deploy dist --project-name openlogos --branch master');
    expect(calls(c).filter(l => l.startsWith('BAD-UPLOAD'))).toHaveLength(0);
    // ③ 编辑官网源文件且不提交：直接脚本与 npm run deploy 两种入口的上传内容都与 ② 逐字节相同
    put(c.root, 'website/src/index.html', '<h1>uncommitted edit</h1>\n');
    const r3 = gate(c, ['deploy-website', '--commit', c.X]);
    expect(r3.status, r3.stderr).toBe(0);
    const viaNpm = spawnSync('npm', ['run', 'deploy'], { cwd: join(c.root, 'website'), encoding: 'utf-8', timeout: 120_000, env: env(c) });
    expect(viaNpm.status, viaNpm.stderr).toBe(0);
    const ups = uploads(c);
    expect(ups).toHaveLength(3);
    for (const u of ups.slice(1)) expect(u.split('|')[1]).toBe(clean);
    // 隔离检出在结束后被移除
    expect(git(c.root, ['worktree', 'list', '--porcelain']).split('\n').filter(l => l.startsWith('worktree ')).length).toBe(1);
  }, TIMEOUT);

  it('UT-S43-25: 声明入库、apply 与旧清单迁移', async () => {
    // ① 干净检出：没有登记表，也没有本机配置（code-r1 F2：apply 须补齐本仓测试入口，否则发布级验收选不出命令）
    expect(POLICY.verify).toMatchObject({ pre_run_command: 'cd cli && node scripts/test-with-assets-check.mjs', result_path: 'logos/resources/verify/test-results.jsonl' });
    // bundle-assets-and-decision-sync（§2.127.4）：旧默认测试入口登记为 legacy_pre_run_command，apply 据此迁移
    expect(POLICY.legacy_pre_run_command).toBe('cd cli && npm test');
    expect(JSON.parse(readFileSync(join(REPO, 'cli/package.json'), 'utf-8')).scripts.test).toBeTruthy();
    const a = copy({ config: null });
    expect(existsSync(join(a.root, ENV_REGISTRY_REL))).toBe(false);
    expect(existsSync(join(a.root, CONFIG_REL))).toBe(false);
    expect(gate(a, ['apply']).status).toBe(0);
    expect(JSON.parse(bytes(a, CONFIG_REL)!).verify).toMatchObject({ pre_run_command: 'node run-tests.js', result_path: 'logos/resources/verify/test-results.jsonl' });
    const show = ol(a, ['env', 'show', 'prod']);
    expect(show.status, show.stderr).toBe(0);
    expect(show.data.require_release_pass).toBe(true);
    expect(show.data.environment.deploy).toMatchObject(POLICY.prod.deploy);
    const status = ol(a, ['layered', 'status']);
    expect(status.data.config.shared_paths).toEqual([]);
    expect(status.data.config.shared_paths_source).toBe('config');

    // ② 本仓旧清单、prod 未配置门禁：第一次迁移并补齐，第二次不写任何文件
    const legacyConfig = { name: 'rg', locale: 'en', description: '', documents: {}, verify: { pre_run_command: 'node run-tests.js', layered: { enabled: true, shared_paths: LEGACY } } };
    const plainRegistry = 'schema_version: 1\nenvironments:\n  - {id: test, name: Test, tier: test}\n  - {id: prod, name: Production, tier: prod}\n';
    const b = copy({ config: legacyConfig, registry: plainRegistry });
    const first = gate(b, ['apply']);
    expect(first.status, first.stderr).toBe(0);
    expect(JSON.parse(bytes(b, CONFIG_REL)!).verify.layered).toEqual({ enabled: true, shared_paths: [] });
    // 已有测试命令时不改写
    expect(JSON.parse(bytes(b, CONFIG_REL)!).verify.pre_run_command).toBe('node run-tests.js');
    expect(ol(b, ['env', 'show', 'prod']).data.require_release_pass).toBe(true);
    expect(ol(b, ['env', 'show', 'test']).status).toBe(0);
    const snap = [bytes(b, CONFIG_REL), bytes(b, ENV_REGISTRY_REL)];
    const mtimes = [CONFIG_REL, ENV_REGISTRY_REL].map(r => statSync(join(b.root, r)).mtimeMs);
    const second = gate(b, ['apply']);
    expect(second.status, second.stderr).toBe(0);
    expect(second.stdout).toContain('未写入任何文件');
    expect([bytes(b, CONFIG_REL), bytes(b, ENV_REGISTRY_REL)]).toEqual(snap);
    expect([CONFIG_REL, ENV_REGISTRY_REL].map(r => statSync(join(b.root, r)).mtimeMs)).toEqual(mtimes);

    // ③ 本仓旧清单、prod 已写 require_release_pass: false：报错，两个文件都不变（门禁冲突时旧清单也不迁移）
    const weak = 'schema_version: 1\nenvironments:\n  - {id: prod, name: Production, tier: prod, deploy: {mode: agent, plan_section: "本仓 prod 发布（release-gate-and-shared-coverage）"}, require_release_pass: false}\n';
    const c3 = copy({ config: legacyConfig, registry: weak });
    const before3 = [bytes(c3, CONFIG_REL), bytes(c3, ENV_REGISTRY_REL)];
    const r3 = gate(c3, ['apply']);
    expect(r3.status).toBe(1);
    expect(r3.stderr).toContain('require_release_pass');
    expect([bytes(c3, CONFIG_REL), bytes(c3, ENV_REGISTRY_REL)]).toEqual(before3);

    // ④ 另一份自定义清单：报错，两个文件都不变
    const c4 = copy({ config: { ...legacyConfig, verify: { pre_run_command: 'node run-tests.js', layered: { shared_paths: ['package-lock.json'] } } }, registry: plainRegistry });
    const before4 = [bytes(c4, CONFIG_REL), bytes(c4, ENV_REGISTRY_REL)];
    const r4 = gate(c4, ['apply']);
    expect(r4.status).toBe(1);
    expect(r4.stderr).toContain('shared_paths');
    expect([bytes(c4, CONFIG_REL), bytes(c4, ENV_REGISTRY_REL)]).toEqual(before4);

    // ⑥ 测试入口按 verify 自身的选择规则判断（code-r2 F2）：比较 apply 前后 verify 实际选中的命令
    const selected = async (c: Copy) => {
      const { releaseVerifyCommandGroups } = await import(join(REPO, 'cli/dist/commands/verify.js'));
      return JSON.stringify(releaseVerifyCommandGroups(c.root));
    };
    //   只有旧字段 test_command：已能选出命令，保留原有选择
    const legacyCmd = copy({ config: { name: 'rg', locale: 'en', description: '', documents: {}, verify: { test_command: 'node project-tests.js' } } });
    const beforeLegacy = await selected(legacyCmd);
    expect(beforeLegacy).toContain('node project-tests.js');
    expect(gate(legacyCmd, ['apply']).status).toBe(0);
    expect(await selected(legacyCmd)).toBe(beforeLegacy);
    expect(JSON.parse(bytes(legacyCmd, CONFIG_REL)!).verify.pre_run_command).toBeUndefined();
    //   只有空字符串的模块覆盖（共享路径清单已对齐）：verify 选不出命令，apply 必须补齐（不能因「字段存在」而跳过），
    //   补齐后 verify 按自身规则选出本仓入口（空的模块覆盖经归一化后回落到项目级命令）
    const emptyModule = copy({ config: { name: 'rg', locale: 'en', description: '', documents: {}, verify: { modules: { core: { pre_run_command: '' } }, layered: { shared_paths: [] } } } });
    expect(await selected(emptyModule)).toBe('[]');
    const rEmpty = gate(emptyModule, ['apply']);
    expect(rEmpty.status, rEmpty.stderr).toBe(0);
    expect(rEmpty.stdout).toContain('补齐本仓测试入口');
    expect(await selected(emptyModule)).toContain('node run-tests.js');
    //   一条命令都没有：补齐本仓入口，之后 verify 选出该入口
    const noCmd = copy({ config: { name: 'rg', locale: 'en', description: '', documents: {}, verify: { result_path: 'logos/resources/verify/test-results.jsonl' } } });
    expect(await selected(noCmd)).toBe('[]');
    expect(gate(noCmd, ['apply']).status).toBe(0);
    expect(await selected(noCmd)).toContain('node run-tests.js');

    // ⑤ 已一致：不写任何文件
    const c5 = applied();
    const before5 = [bytes(c5, CONFIG_REL), bytes(c5, ENV_REGISTRY_REL)];
    const r5 = gate(c5, ['apply']);
    expect(r5.status).toBe(0);
    expect(r5.stdout).toContain('未写入任何文件');
    expect([bytes(c5, CONFIG_REL), bytes(c5, ENV_REGISTRY_REL)]).toEqual(before5);
  }, TIMEOUT);

  it('UT-S43-26: preflight 识别旧版 CLI', () => {
    const c = applied();
    // 新版（本仓构建产物）：通过
    const ok = gate(c, ['preflight']);
    expect(ok.status, ok.stderr).toBe(0);
    // 旧版替身：env show prod 不输出 require_release_pass
    const old = join(c.root, '..', `old-cli-${seq += 1}`);
    put(old, 'openlogos', `#!/bin/sh\necho '{"command":"env show","version":"0.16.34","data":{"environment":{"id":"prod","deploy":{"mode":"agent"}},"current_ref":null}}'\n`, 0o755);
    cleanups.push(() => spawnSync('rm', ['-rf', old]));
    const r = spawnSync(process.execPath, [join(c.root, 'scripts/release-gate.mjs'), 'preflight'], {
      cwd: c.root, encoding: 'utf-8', env: { ...process.env, PATH: `${old}:${process.env.PATH ?? ''}` },
    });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('0.16.35');
  }, TIMEOUT);

  it('UT-S43-27: 固定 SHA：deploy 版本通道、tag 与未决记录同一提交', () => {
    // 副本 A：缺省通道
    const a = applied();
    const runA = writeRun(a, a.X);
    const pa = ol(a, ['deploy', '--env', 'prod', '--ref', a.X]);
    expect(pa.status, pa.stderr).toBe(0);
    expect(pa.data).toMatchObject({ status: 'awaiting-agent', channel: 'version', ref_requested: a.X, release_run_id: runA });
    expect(JSON.parse(readFileSync(pendingFile(a), 'utf-8')).ref_requested).toBe(a.X);
    // 副本 B：显式版本通道 + tag
    const b = applied();
    const runB = writeRun(b, b.X);
    const pb = ol(b, ['deploy', '--env', 'prod', '--channel', 'version', '--ref', b.X]);
    expect(pb.status, pb.stderr).toBe(0);
    expect(pb.data).toMatchObject({ status: 'awaiting-agent', channel: 'version', ref_requested: b.X, release_run_id: runB });
    const t = gate(b, ['tag', '--commit', b.X, '--tag', 'vT']);
    expect(t.status, t.stderr).toBe(0);
    expect(git(b.root, ['cat-file', '-t', 'refs/tags/vT'])).toBe('tag');
    expect(git(b.root, ['rev-parse', 'vT^{commit}'])).toBe(b.X);
    expect(gate(b, ['check-tag', '--tag', 'vT', '--commit', b.X]).status).toBe(0);
    // ④ 无 PASS 的提交 Z：拒绝、不创建 tag
    const Z = commitVersion(b, '9.9.9');
    const tz = gate(b, ['tag', '--commit', Z, '--tag', 'vZ']);
    expect(tz.status).toBe(1);
    expect(spawnSync('git', ['rev-parse', '--verify', '--quiet', 'refs/tags/vZ'], { cwd: b.root }).status).not.toBe(0);
    // ⑤ X、Y 都有 PASS，只有 X 过了 prod 门：拒绝给 Y 打 tag；没有未决记录时同样拒绝（code-r1 F4）
    const c = applied();
    writeRun(c, c.X, { minute: 10 });
    const Y = commitVersion(c, '1.0.1');
    writeRun(c, Y, { minute: 11 });
    const none = gate(c, ['tag', '--commit', Y, '--tag', 'vY0']);
    expect(none.status).toBe(1);
    expect(none.stderr).toContain('没有未决部署记录');
    expect(ol(c, ['deploy', '--env', 'prod', '--channel', 'version', '--ref', c.X]).status).toBe(0);
    const ty = gate(c, ['tag', '--commit', Y, '--tag', 'vY']);
    expect(ty.status).toBe(1);
    expect(ty.stderr).toContain(c.X);
    expect(spawnSync('git', ['rev-parse', '--verify', '--quiet', 'refs/tags/vY'], { cwd: c.root }).status).not.toBe(0);
    expect(gate(c, ['tag', '--commit', c.X, '--tag', 'vX']).status).toBe(0);
  }, TIMEOUT);

  it('UT-S43-28: 只发布官网后关闭未决记录', () => {
    for (const fail of [false, true]) {
      const c = applied();
      writeRun(c, c.X);
      if (fail) put(join(c.bin, '..'), 'upload-fail', '');
      const d = ol(c, ['deploy', '--env', 'prod', '--channel', 'version', '--ref', c.X]);
      expect(d.status, d.stderr).toBe(0);
      const site = gate(c, ['deploy-website', '--commit', c.X]);
      expect(site.status, site.stderr).toBe(fail ? 1 : 0);
      const result = site.status === 0 ? 'done' : 'failed';
      const done = ol(c, ['deploy', '--env', 'prod', '--complete', d.data.deploy_id, '--result', result]);
      expect(done.status === 0 || (result === 'failed' && done.error?.code === 'DEPLOY_FAILED'), `${result} ${done.stderr}`).toBe(true);
      expect(prodDeploys(c).at(-1)).toMatchObject({ deploy_id: d.data.deploy_id, result });
      expect(existsSync(pendingFile(c))).toBe(false);
      const again = ol(c, ['deploy', '--env', 'prod', '--channel', 'version', '--ref', c.X]);
      expect(again.status, again.stderr).toBe(0);
      expect(again.data.status).toBe('awaiting-agent');
    }
  }, TIMEOUT);

  it('UT-S43-29: CI 失败后按发布结果恢复', () => {
    const c = applied();
    // ① npm 发布之前失败（证据不合格），以新 patch 版本重来
    const X = commitVersion(c, '1.0.1');
    writeRun(c, X, { minute: 11 });
    const d1 = ol(c, ['deploy', '--env', 'prod', '--channel', 'version', '--ref', X]).data.deploy_id;
    annotatedTag(c, 'v1.0.1', X, 'v1.0.1\n\nno evidence\n');
    expect(workflow(c, 'v1.0.1', X)).toBe('blocked');
    const f1 = ol(c, ['deploy', '--env', 'prod', '--complete', d1, '--result', 'failed']);
    expect(f1.status === 0 || f1.error?.code === 'DEPLOY_FAILED', f1.stderr).toBe(true);
    const Y = commitVersion(c, '1.0.2');
    writeRun(c, Y, { minute: 12 });
    const d2 = ol(c, ['deploy', '--env', 'prod', '--channel', 'version', '--ref', Y]).data.deploy_id;
    expect(gate(c, ['tag', '--commit', Y, '--tag', 'v1.0.2']).status).toBe(0);
    expect(workflow(c, 'v1.0.2', Y)).toBe('published');
    expect(ol(c, ['deploy', '--env', 'prod', '--complete', d2, '--result', 'done']).status).toBe(0);
    expect(git(c.root, ['rev-parse', 'v1.0.1^{commit}'])).toBe(X);
    expect(git(c.root, ['rev-parse', 'v1.0.2^{commit}'])).toBe(Y);
    expect(d2).not.toBe(d1);
    expect(prodDeploys(c).filter(r => r.deploy_id === d1).map(r => r.result)).toEqual(['failed']);
    expect(prodDeploys(c).filter(r => r.deploy_id === d2).map(r => r.result)).toEqual(['done']);
    expect(ol(c, ['deploy', '--env', 'prod', '--complete', d1, '--result', 'done']).error.code).toBe('DEPLOY_PENDING_NOT_FOUND');
    expect(count(c, 'PUBLISH v1.0.1')).toBe(0);

    // ② npm 已发布、下游失败：不结束部署，只重试失败任务，以同一 deploy_id 记账
    const Z = commitVersion(c, '1.0.3');
    writeRun(c, Z, { minute: 13 });
    const d3 = ol(c, ['deploy', '--env', 'prod', '--channel', 'version', '--ref', Z]).data.deploy_id;
    expect(gate(c, ['tag', '--commit', Z, '--tag', 'v1.0.3']).status).toBe(0);
    expect(workflow(c, 'v1.0.3', Z, { failWindows: true })).toBe('downstream-failed');
    expect(JSON.parse(readFileSync(pendingFile(c), 'utf-8')).deploy_id).toBe(d3);
    expect(prodDeploys(c).filter(r => r.deploy_id === d3)).toHaveLength(0);
    rerunFailed(c, 'v1.0.3');
    expect(ol(c, ['deploy', '--env', 'prod', '--complete', d3, '--result', 'done']).status).toBe(0);
    expect(count(c, 'PUBLISH v1.0.3')).toBe(1);
    expect(count(c, 'DISTRIBUTE v1.0.3')).toBe(1);
    expect(git(c.root, ['rev-parse', 'v1.0.3^{commit}'])).toBe(Z);
    expect(prodDeploys(c).filter(r => r.deploy_id === d3).map(r => r.result)).toEqual(['done']);
    expect(git(c.root, ['tag', '-l', 'v1.0.4'])).toBe('');
  }, TIMEOUT);
});

describe('S43 部署前要求发布级验收通过 — 本仓发布流程（release-gate-and-shared-coverage 切片 3）', () => {
  it('ST-S43-07: 本仓发布流程（替身发布动作）', () => {
    // 从没有本机配置的干净检出开始（code-r1 F2）：测试入口由 apply 按声明补齐
    const c = copy({ config: null });
    // ① 发布准备
    expect(gate(c, ['apply']).status).toBe(0);
    const pre = gate(c, ['preflight']);
    expect(pre.status, pre.stderr).toBe(0);
    // ② 版本文件提交，取得 SHA
    const sha = commitVersion(c, '2.0.0');
    // ③ 真实发布级验收
    const v = ol(c, ['verify', '--release']);
    expect(v.status, v.stderr).toBe(0);
    expect(v.data.gate.result).toBe('PASS');
    // ④ 过门
    const d = ol(c, ['deploy', '--env', 'prod', '--channel', 'version', '--ref', sha]);
    expect(d.status, d.stderr).toBe(0);
    expect(d.data).toMatchObject({ status: 'awaiting-agent', ref_requested: sha });
    // ⑤ 打 tag
    const t = gate(c, ['tag', '--commit', sha, '--tag', 'v2.0.0']);
    expect(t.status, t.stderr).toBe(0);
    expect(git(c.root, ['rev-parse', 'v2.0.0^{commit}'])).toBe(sha);
    // ⑥ 按 publish.yml 顺序核验并发布
    expect(workflow(c, 'v2.0.0', sha)).toBe('published');
    expect(count(c, 'PUBLISH v2.0.0')).toBe(1);
    // ⑦ 记账
    expect(ol(c, ['deploy', '--env', 'prod', '--complete', d.data.deploy_id, '--result', 'done']).status).toBe(0);
    expect(prodDeploys(c).at(-1)).toMatchObject({ result: 'done', ref: sha, release_run_id: d.data.release_run_id });
    // ⑧ 新提交 W 不跑发布级验收直接部署官网：不上传
    commitVersion(c, '2.0.1');
    const site = spawnSync('npm', ['run', 'deploy'], { cwd: join(c.root, 'website'), encoding: 'utf-8', timeout: 120_000, env: env(c) });
    expect(site.status).not.toBe(0);
    expect(uploads(c)).toHaveLength(0);
  }, TIMEOUT);
});
