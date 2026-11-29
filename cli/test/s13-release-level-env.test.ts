/**
 * release-gate-and-shared-coverage 切片 2：发布级运行的级别变量与本仓 pretest 的锁定依赖安装（S13）。
 *
 * 覆盖 UT-S13-395～UT-S13-398（logos/resources/test/core-S13-test-cases.md
 * 「S13 发布级运行的级别变量测试（release-gate-and-shared-coverage）」）。
 * 规范源：spec/test-results.md「发布级运行的级别变量」；spec/environments.md §16.7；功能规格 §2.116.7（决策 C05）。
 *
 * 夹具 LV：一次性临时 git 项目，工作区干净；测试命令是用例自建的记录型小程序，把收到的 OPENLOGOS_VERIFY_LEVEL 写入项目外的
 * 记录文件，并为测试规格中唯一的用例写一条通过结果。夹具 PT：从本仓复制 scripts/cli-pretest.mjs 与其依赖的一次性副本；
 * npm 以 PATH 上的记录型替身代替（UT-S13-397 用真实 npm 安装只含本地 file: 依赖的小项目，离线）。
 * 用例不读写本仓的配置、验收历史、结果文件、cli/node_modules 与活跃提案。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { makeTempRoot } from './helpers.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = resolve(HERE, '../dist/index.js');
const REPO = resolve(HERE, '../..');
const HISTORY_DIR = 'logos/resources/verify/history';
const TIMEOUT = 240_000;
const REAL_NPM = (spawnSync('sh', ['-c', 'command -v npm'], { encoding: 'utf-8' }).stdout ?? '').trim();

/** 记录型测试命令：记录阶段名与收到的级别变量，并为 UT-S01-01 写一条通过结果。 */
const RECORD = `const fs = require('fs');
fs.mkdirSync('logos/resources/verify', { recursive: true });
fs.appendFileSync('logos/resources/verify/test-results.jsonl', JSON.stringify({ id: 'UT-S01-01', status: 'pass', timestamp: new Date().toISOString() }) + '\\n');
fs.appendFileSync(process.env.LEVEL_LOG, (process.argv[2] || 'pre_run') + ' ' + (process.env.OPENLOGOS_VERIFY_LEVEL ?? 'null') + '\\n');
`;

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

function tmp(): string {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  return root;
}

function put(root: string, rel: string, content: string, mode?: number): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
  if (mode !== undefined) chmodSync(join(root, rel), mode);
}

function git(root: string, args: string[]): string {
  const r = spawnSync('git', args, {
    cwd: root, encoding: 'utf-8',
    env: { ...process.env, GIT_AUTHOR_NAME: 'lv', GIT_AUTHOR_EMAIL: 'lv@example.invalid', GIT_COMMITTER_NAME: 'lv', GIT_COMMITTER_EMAIL: 'lv@example.invalid' },
  });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

/** 夹具 LV：verify 配置由调用方给出；全部内容提交、工作区干净。 */
function lv(verify: Record<string, unknown>, extra: Record<string, string> = {}): string {
  const root = tmp();
  put(root, 'logos/logos.config.json', JSON.stringify({
    name: 'lv', locale: 'en', description: '', documents: {},
    verify: { result_path: 'logos/resources/verify/test-results.jsonl', ...verify },
  }, null, 2));
  put(root, 'logos/logos-project.yaml', 'project:\n  name: "lv"\nmodules:\n  - id: core\n    name: Core\n    lifecycle: launched\n');
  put(root, 'logos/resources/test/core-S01-test-cases.md', '# core-S01\n\n| ID | 描述 |\n|---|---|\n| UT-S01-01 | demo |\n');
  put(root, 'record.js', RECORD);
  for (const [rel, content] of Object.entries(extra)) put(root, rel, content);
  put(root, '.gitignore', 'logos/.openlogos-runtime/\n');
  git(root, ['init', '-q']);
  git(root, ['add', '-A']);
  git(root, ['commit', '-qm', 'lv']);
  return root;
}

function verify(root: string, args: string[], env: Record<string, string | undefined>): { status: number | null; data: any; stderr: string } {
  const r = spawnSync(process.execPath, [CLI, 'verify', ...args, '--format', 'json'], {
    cwd: root, encoding: 'utf-8', timeout: 180_000, env: { ...process.env, NO_COLOR: '1', ...env },
  });
  let data = null;
  try { data = JSON.parse((r.stdout ?? '').trim().split('\n').pop()!).data; } catch { /* 失败路径 */ }
  return { status: r.status, data, stderr: r.stderr ?? '' };
}

function levelLog(): { path: string; read: () => string[] } {
  const dir = tmp();
  const path = join(dir, 'level.log');
  return { path, read: () => (existsSync(path) ? readFileSync(path, 'utf-8').trim().split('\n').filter(Boolean) : []) };
}

/** 记录型 npm 替身：记录参数与工作目录；`ci` 按 exitCi 退出，其余调用转交真实 npm。 */
function npmStub(exitCi: number): { bin: string; calls: () => string[] } {
  const dir = tmp();
  const log = join(dir, 'npm-calls.log');
  put(dir, 'bin/npm', `#!/bin/sh
echo "$PWD|$*" >> "${log}"
if [ "$1" = "ci" ]; then exit ${exitCi}; fi
exec "${REAL_NPM}" "$@"
`, 0o755);
  return { bin: join(dir, 'bin'), calls: () => (existsSync(log) ? readFileSync(log, 'utf-8').trim().split('\n').filter(Boolean) : []) };
}

/** 夹具 PT：本仓 pretest 脚本与其依赖的一次性副本；可共享验收要求声明为空，避免把本仓检查带入夹具。 */
function pt(root = tmp()): string {
  for (const rel of ['scripts/cli-pretest.mjs', 'scripts/apply-repo-verify-requirements.mjs']) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    copyFileSync(join(REPO, rel), join(root, rel));
  }
  put(root, 'scripts/repo-verify-requirements.json', '{ "checks": [] }\n');
  if (!existsSync(join(root, 'logos/logos.config.json'))) put(root, 'logos/logos.config.json', '{}\n');
  mkdirSync(join(root, 'cli'), { recursive: true });
  return root;
}

describe('S13 发布级运行的级别变量（release-gate-and-shared-coverage 切片 2）', () => {
  it('UT-S13-395: 发布级运行注入级别变量，提案级不注入', () => {
    for (const [label, cfg] of [
      ['pre_run_command', { pre_run_command: 'node record.js pre_run' }],
      ['regression + incremental', { regression_command: 'node record.js regression', incremental_command: 'node record.js incremental' }],
    ] as const) {
      const stages = label === 'pre_run_command' ? ['pre_run'] : ['regression', 'incremental'];
      for (const preset of [undefined, 'custom']) {
        const root = lv(cfg);
        const rel = levelLog();
        const r1 = verify(root, ['--release'], { LEVEL_LOG: rel.path, OPENLOGOS_VERIFY_LEVEL: preset });
        expect(r1.status, `${label} ${preset} ${r1.stderr}`).toBe(0);
        expect(r1.data.gate.result).toBe('PASS');
        // 每个被执行的测试命令都收到 release（宿主预置的 custom 被覆盖）
        expect(rel.read(), `${label} ${preset}`).toEqual(stages.map(s => `${s} release`));

        const prop = levelLog();
        const r2 = verify(root, [], { LEVEL_LOG: prop.path, OPENLOGOS_VERIFY_LEVEL: preset });
        expect(r2.status, `${label} ${preset} ${r2.stderr}`).toBe(0);
        // 提案级：未预置时没有该变量；预置时原样传递
        expect(prop.read(), `${label} ${preset}`).toEqual(stages.map(s => `${s} ${preset ?? 'null'}`));
      }
    }
  }, TIMEOUT);

  it('UT-S13-396: 本仓 pretest 只在发布级运行时按锁文件安装', () => {
    expect(JSON.parse(readFileSync(join(REPO, 'cli/package.json'), 'utf-8')).scripts.pretest).toBe('node ../scripts/cli-pretest.mjs');
    for (const [level, expectCi] of [['release', true], [undefined, false], ['proposal', false]] as const) {
      const root = pt();
      const stub = npmStub(0);
      const r = spawnSync(process.execPath, [join(root, 'scripts/cli-pretest.mjs'), root], {
        cwd: join(root, 'cli'), encoding: 'utf-8', timeout: 60_000,
        env: { ...process.env, PATH: `${stub.bin}:${process.env.PATH ?? ''}`, OPENLOGOS_VERIFY_LEVEL: level },
      });
      expect(r.status, `${level} ${r.stderr}`).toBe(0);
      const ci = stub.calls().filter(c => c.endsWith('|ci'));
      if (expectCi) {
        expect(ci, String(level)).toHaveLength(1);
        expect(realpathSync(ci[0].split('|')[0])).toBe(realpathSync(join(root, 'cli')));
      } else {
        expect(ci, String(level)).toHaveLength(0);
      }
      // 之后照常执行既有的验收配置补齐（可共享声明为空，配置保持可解析）
      expect(() => JSON.parse(readFileSync(join(root, 'logos/logos.config.json'), 'utf-8'))).not.toThrow();
    }
  }, TIMEOUT);

  it('UT-S13-397: 锁文件已变而工作目录仍是旧依赖', async () => {
    const { installLockedDepsIfRelease } = await import('../../scripts/cli-pretest.mjs');
    const root = tmp();
    const app = join(root, 'app');
    for (const v of ['1.0.0', '2.0.0']) put(root, `pkgs/dep-${v}/package.json`, JSON.stringify({ name: 'lv-dep', version: v }));
    // 负对照不得继承外层的级别变量：本仓发布级运行中，测试进程本身就带 OPENLOGOS_VERIFY_LEVEL=release（code-r1 F1）
    const { OPENLOGOS_VERIFY_LEVEL: _outerLevel, ...outerEnv } = process.env;
    void _outerLevel;
    const npmEnv = { ...outerEnv, npm_config_audit: 'false', npm_config_fund: 'false', npm_config_offline: 'true', npm_config_install_links: 'true', npm_config_update_notifier: 'false' };
    const writePkg = (v: string) => put(app, 'package.json', JSON.stringify({ name: 'lv-app', version: '0.0.0', private: true, dependencies: { 'lv-dep': `file:../pkgs/dep-${v}` } }, null, 2));
    const install = () => {
      const r = spawnSync('npm', ['install'], { cwd: app, encoding: 'utf-8', env: npmEnv, timeout: 120_000 });
      expect(r.status, r.stderr).toBe(0);
    };
    const installed = () => JSON.parse(readFileSync(join(app, 'node_modules/lv-dep/package.json'), 'utf-8')).version;
    // 锁文件 B：先按 2.0.0 生成并留存
    writePkg('2.0.0');
    install();
    const lockB = readFileSync(join(app, 'package-lock.json'), 'utf-8');
    // 工作目录回到旧依赖：清掉安装结果后按 1.0.0 安装，再把 package.json 与锁文件换成 B（node_modules 保持 1.0.0）
    rmSync(join(app, 'node_modules'), { recursive: true, force: true });
    rmSync(join(app, 'package-lock.json'), { force: true });
    writePkg('1.0.0');
    install();
    writePkg('2.0.0');
    writeFileSync(join(app, 'package-lock.json'), lockB);
    expect(installed()).toBe('1.0.0');
    // 不带级别变量：不安装，保持旧版本
    expect(installLockedDepsIfRelease(app, npmEnv)).toEqual({ action: 'skipped' });
    expect(installed()).toBe('1.0.0');
    // 发布级：按锁文件安装，得到锁文件 B 指定的版本
    expect(installLockedDepsIfRelease(app, { ...npmEnv, OPENLOGOS_VERIFY_LEVEL: 'release' })).toEqual({ action: 'installed' });
    expect(installed()).toBe('2.0.0');
  }, TIMEOUT);

  it('UT-S13-398: 锁定依赖安装失败时不能得到 PASS', () => {
    const root = pt(lv({ pre_run_command: 'cd cli && npm test' }, {
      'cli/package.json': `${JSON.stringify({ name: 'lv-cli', version: '0.0.0', private: true, scripts: { pretest: 'node ../scripts/cli-pretest.mjs', test: 'cd .. && node record.js pre_run' } }, null, 2)}\n`,
    }));
    git(root, ['add', '-A']);
    git(root, ['commit', '-qm', 'pt']);
    const head = git(root, ['rev-parse', 'HEAD']);
    const stub = npmStub(1);
    const rel = levelLog();
    const env = { PATH: `${stub.bin}:${process.env.PATH ?? ''}`, LEVEL_LOG: rel.path };
    const r = verify(root, ['--release'], env);
    expect(r.data?.gate?.result, r.stderr).not.toBe('PASS');
    expect(stub.calls().filter(c => c.endsWith('|ci'))).toHaveLength(1);
    // 测试命令因 pretest 失败而未执行
    expect(rel.read()).toEqual([]);
    const check = spawnSync(process.execPath, [CLI, 'verify', '--release', '--check', '--commit', head, '--format', 'json'], { cwd: root, encoding: 'utf-8', env: { ...process.env, ...env } });
    expect(JSON.parse(check.stdout.trim().split('\n').pop()!).data.valid).toBe(false);
    // 验收历史照常写入本次运行
    const runs = readdirSync(join(root, HISTORY_DIR)).filter(n => n.endsWith('.json')).map(n => JSON.parse(readFileSync(join(root, HISTORY_DIR, n), 'utf-8')));
    expect(runs.some(run => run.level === 'release' && run.commit?.head === head && run.gate.result !== 'PASS')).toBe(true);
    // 对照：替身 npm ci 成功时同一项目得到 PASS
    const ok = npmStub(0);
    const okRun = verify(root, ['--release'], { PATH: `${ok.bin}:${process.env.PATH ?? ''}`, LEVEL_LOG: rel.path });
    expect(okRun.data?.gate?.result, okRun.stderr).toBe('PASS');
    expect(rel.read()).toEqual(['pre_run release']);
  }, TIMEOUT);
});
