/**
 * release-0-16-52 切片 1：发布提案内经提案通道打 tag（决策 C12）。
 *
 * 覆盖 UT-S43-30（logos/resources/test/core-S43-test-cases.md「S43 发布提案内经提案通道打 tag 测试（release-0-16-52）」）。
 * 规范源：功能规格 §2.116.8「固定提交」；部署方案「本仓 prod 发布」发布步骤第 1、4、5、7 步；场景 S43 Step 12、EX-43.22。
 *
 * 夹具 RP 与 s43-release-entries.test.ts 的 S43 临时副本同一构造（复制 scripts/release-gate.mjs，副本内策略的发布平台为当前
 * 测试平台、测试命令为写一条最小结果的本地小程序，cli/dist 与 cli/node_modules 链接本仓构建产物），但不依赖 POSIX shell 替身，
 * 因此登记在 `npm run test:windows`，在原生 Windows 上执行完整正向路径（code-r1 F3）。
 * 被测 CLI 启动器按宿主生成（POSIX 无扩展名脚本、Windows openlogos.cmd），PATH 用 path.delimiter 拼接（delta-r2 F1）。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { makeTempRoot } from './helpers.js';
import { DEPLOY_LEDGER_REL, DEPLOY_PENDING_REL } from '../src/lib/environments.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../..');
const CLI = join(REPO, 'cli', 'dist', 'index.js');
const PLATFORM = `${process.platform}-${process.arch}`;
const CONFIG_REL = 'logos/logos.config.json';
const TIMEOUT = 480_000;
const POLICY = JSON.parse(readFileSync(join(REPO, 'scripts/repo-release-policy.json'), 'utf-8'));
const SLUG = 'release-p';
const GIT_ENV = { GIT_AUTHOR_NAME: 'rg', GIT_AUTHOR_EMAIL: 'rg@example.invalid', GIT_COMMITTER_NAME: 'rg', GIT_COMMITTER_EMAIL: 'rg@example.invalid' };

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

function put(root: string, rel: string, content: string, mode?: number): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
  if (mode !== undefined) chmodSync(join(root, rel), mode);
}

function git(root: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf-8', env: { ...process.env, ...GIT_ENV } });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

/** 目录链接：Windows 用 junction（无需管理员权限），其他平台用目录符号链接。 */
function linkDir(target: string, path: string): void {
  symlinkSync(target, path, process.platform === 'win32' ? 'junction' : 'dir');
}

interface Rp { root: string; X: string; Y: string }

/** 夹具 RP：已 apply 的副本 + 活跃发布提案；X（HEAD）与侧分支提交 Y 都由真实 verify --release 取得发布级 PASS。 */
function releaseProposalCopy(): Rp {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  mkdirSync(join(root, 'scripts'), { recursive: true });
  copyFileSync(join(REPO, 'scripts/release-gate.mjs'), join(root, 'scripts/release-gate.mjs'));
  put(root, 'scripts/repo-release-policy.json', `${JSON.stringify({ ...POLICY, release_platform: PLATFORM, verify: { ...POLICY.verify, pre_run_command: 'node run-tests.js' } }, null, 2)}\n`);
  mkdirSync(join(root, 'cli'), { recursive: true });
  copyFileSync(join(REPO, 'cli/package.json'), join(root, 'cli/package.json'));
  linkDir(join(REPO, 'cli/dist'), join(root, 'cli/dist'));
  linkDir(join(REPO, 'cli/node_modules'), join(root, 'cli/node_modules'));
  put(root, 'run-tests.js', "const fs=require('fs');fs.mkdirSync('logos/resources/verify',{recursive:true});fs.appendFileSync('logos/resources/verify/test-results.jsonl',JSON.stringify({id:'UT-S01-01',status:'pass',timestamp:new Date().toISOString()})+'\\n');\n");
  put(root, 'version.txt', '1.0.0\n');
  put(root, '.gitignore', '/logos/*\ncli/dist\ncli/node_modules\n');
  put(root, CONFIG_REL, `${JSON.stringify({
    name: 'rg', locale: 'en', description: '', documents: {},
    verify: { result_path: 'logos/resources/verify/test-results.jsonl', pre_run_command: 'node run-tests.js' },
  }, null, 2)}\n`);
  put(root, 'logos/logos-project.yaml', 'project:\n  name: "rg"\nmodules:\n  - id: core\n    name: Core\n    lifecycle: launched\n');
  put(root, 'logos/resources/test/core-S01-test-cases.md', '# core-S01\n\n| ID | 描述 |\n|---|---|\n| UT-S01-01 | demo |\n');
  git(root, ['init', '-q']);
  git(root, ['add', '-A']);
  git(root, ['commit', '-qm', 'v1']);
  const X = git(root, ['rev-parse', 'HEAD']);
  const apply = spawnSync(process.execPath, [join(root, 'scripts/release-gate.mjs'), 'apply'], { cwd: root, encoding: 'utf-8', env: { ...process.env, ...GIT_ENV } });
  expect(apply.status, apply.stderr).toBe(0);
  // 活跃发布提案（ready-to-deploy）与已存在的部署报告；logos/ 被副本忽略，不影响工作区干净
  put(root, 'logos/.openlogos-guard', JSON.stringify({ activeChange: SLUG }));
  put(root, `logos/changes/${SLUG}/proposal.md`, `# 变更提案：${SLUG}\n\n## 部署影响\n- 是否需要部署：是\n- 是否需要 smoke：否\n`);
  put(root, `logos/changes/${SLUG}/tasks.md`, '# 实现任务\n\n## [deploy] 发布\n- [ ] 公开发布\n');
  put(root, `logos/changes/${SLUG}/VERIFY_PASS`, '');
  put(root, 'logos/resources/verify/deployment-report.md', '# 部署报告\n');
  // 侧分支 Y 的发布级 PASS
  git(root, ['checkout', '-q', '-b', 'side']);
  put(root, 'version.txt', '9.0.1\n');
  git(root, ['add', '-A']);
  git(root, ['commit', '-qm', '9.0.1']);
  const Y = git(root, ['rev-parse', 'HEAD']);
  releaseVerify(root);
  git(root, ['checkout', '-q', '-']);
  expect(git(root, ['rev-parse', 'HEAD'])).toBe(X);
  releaseVerify(root);
  return { root, X, Y };
}

function ol(root: string, args: string[]): { status: number | null; data: any; error: any; stderr: string } {
  const r = spawnSync(process.execPath, [CLI, ...args, '--format', 'json'], { cwd: root, encoding: 'utf-8', timeout: 240_000, env: { ...process.env, ...GIT_ENV, NO_COLOR: '1' } });
  let data = null;
  let error = null;
  try { data = JSON.parse((r.stdout ?? '').trim().split('\n').pop()!).data; } catch { /* 失败路径 */ }
  try { error = JSON.parse((r.stderr ?? '').trim().split('\n').pop()!).error; } catch { /* 成功路径 */ }
  return { status: r.status, data, error, stderr: r.stderr ?? '' };
}

function releaseVerify(root: string): void {
  const v = ol(root, ['verify', '--release']);
  expect(v.status, v.stderr).toBe(0);
  expect(v.data.gate.result).toBe('PASS');
}

interface Launcher { dir: string; log: string }

/** 被测 CLI 启动器：release-gate.mjs 经系统 shell 从 PATH 查找 openlogos；启动前把本次全部参数追加到调用日志。 */
function launcher(): Launcher {
  const { root: dir, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  const log = join(dir, 'calls.log');
  if (process.platform === 'win32') {
    put(dir, 'openlogos.cmd', `@echo off\r\necho %*>> "${log}"\r\n"${process.execPath}" "${CLI}" %*\r\n`);
  } else {
    put(dir, 'openlogos', `#!/bin/sh\nprintf '%s\\n' "$*" >> "${log}"\nexec "${process.execPath}" "${CLI}" "$@"\n`, 0o755);
  }
  return { dir, log };
}
const launcherCalls = (l: Launcher): string[] => (existsSync(l.log) ? readFileSync(l.log, 'utf-8').split(/\r?\n/).map(x => x.trim()).filter(Boolean) : []);

/** 以启动器目录为 PATH 首位（path.delimiter 拼接）运行副本内的 release-gate.mjs。 */
function gateVia(root: string, l: Launcher, args: string[]): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync(process.execPath, [join(root, 'scripts/release-gate.mjs'), ...args], {
    cwd: root, encoding: 'utf-8', timeout: 120_000,
    env: { ...process.env, ...GIT_ENV, PATH: [l.dir, process.env.PATH ?? ''].join(delimiter), NO_COLOR: '1' },
  });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

const pendingFile = (root: string) => join(root, DEPLOY_PENDING_REL, 'prod.json');
const tagExists = (root: string, name: string) => spawnSync('git', ['rev-parse', '--verify', '--quiet', `refs/tags/${name}`], { cwd: root }).status === 0;
const sha256 = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
function prodDeploys(root: string): Array<Record<string, any>> {
  const p = join(root, DEPLOY_LEDGER_REL);
  const rows = existsSync(p) ? readFileSync(p, 'utf-8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
  return rows.filter(r => r.kind === 'deploy' && r.environment === 'prod');
}

/** ① 不带 --channel：提案处于 ready-to-deploy，默认提案通道。 */
function enter(rp: Rp) {
  const d = ol(rp.root, ['deploy', '--env', 'prod']);
  expect(d.status, d.stderr).toBe(0);
  expect(d.data).toMatchObject({ status: 'awaiting-agent', channel: 'proposal', ref_requested: rp.X });
  return d.data;
}

describe('S43 发布提案内经提案通道打 tag（release-0-16-52 切片 1）', () => {
  it('UT-S43-30: 发布提案内经提案通道过门、打 tag 与记账', async () => {
    // git 直接以参数数组执行，只有 openlogos 在 Windows 上经 shell 解析 .cmd（code-r1 F3）
    const gate = await import(pathToFileURL(join(REPO, 'scripts/release-gate.mjs')).href);
    expect(gate.needsShell('git', 'win32')).toBe(false);
    expect(gate.needsShell('openlogos', 'win32')).toBe(true);
    expect(gate.needsShell('openlogos', 'linux')).toBe(false);

    const lv = launcher();
    // 拒绝变体 ④～⑧：各用一份初始状态相同的副本，在 ① 之后、③ 之前改动
    const variants: Array<{ name: string; mutate: (rp: Rp) => void; commit: (rp: Rp) => string; expectText: (rp: Rp) => string[] }> = [
      { name: '④ guard 指向另一提案', mutate: rp => put(rp.root, 'logos/.openlogos-guard', JSON.stringify({ activeChange: 'other-q' })), commit: rp => rp.X, expectText: () => ['与 logos/.openlogos-guard 的活跃提案 other-q 不一致', '合法通道有两种'] },
      { name: '⑤ guard 缺失', mutate: rp => rmSync(join(rp.root, 'logos/.openlogos-guard')), commit: rp => rp.X, expectText: () => ['缺失或无法解析', '合法通道有两种'] },
      { name: '⑥ guard 无法解析', mutate: rp => put(rp.root, 'logos/.openlogos-guard', '{not json'), commit: rp => rp.X, expectText: () => ['缺失或无法解析', '合法通道有两种'] },
      {
        name: '⑦ 未决记录 mode 不是 agent',
        mutate: rp => put(rp.root, `${DEPLOY_PENDING_REL}/prod.json`, JSON.stringify({ ...JSON.parse(readFileSync(pendingFile(rp.root), 'utf-8')), mode: 'script' })),
        commit: rp => rp.X, expectText: () => ['mode=script'],
      },
      { name: '⑧ 对 Y 打 tag', mutate: () => {}, commit: rp => rp.Y, expectText: rp => [rp.X, rp.Y] },
    ];
    for (const v of variants) {
      const rp = releaseProposalCopy();
      enter(rp);
      v.mutate(rp);
      const before = sha256(pendingFile(rp.root));
      const r = gateVia(rp.root, lv, ['tag', '--commit', v.commit(rp), '--tag', 'vT']);
      expect(r.status, `${v.name}: ${r.stderr}`).toBe(1);
      for (const text of v.expectText(rp)) expect(r.stderr, v.name).toContain(text);
      expect(tagExists(rp.root, 'vT'), v.name).toBe(false);
      expect(sha256(pendingFile(rp.root)), `${v.name}：未决记录字节不变`).toBe(before);
    }

    // 主路径
    const rp = releaseProposalCopy();
    const data = enter(rp);
    // ② 未决记录
    const pending = JSON.parse(readFileSync(pendingFile(rp.root), 'utf-8'));
    expect(pending).toMatchObject({ environment: 'prod', channel: 'proposal', mode: 'agent', slug: SLUG, ref_requested: rp.X });
    expect(pending.ref_requested).toMatch(/^[0-9a-f]{40}$/);
    expect(typeof pending.release_run_id).toBe('string');
    // ③ 打 tag：经启动器查询本机发布级结论（Windows 上 git 的 <SHA>^{commit} 不经 cmd.exe）
    const callsBefore = launcherCalls(lv).length;
    const t = gateVia(rp.root, lv, ['tag', '--commit', rp.X, '--tag', 'vT']);
    expect(t.status, t.stderr).toBe(0);
    expect(git(rp.root, ['cat-file', '-t', 'refs/tags/vT'])).toBe('tag');
    expect(git(rp.root, ['rev-parse', 'vT^{commit}'])).toBe(rp.X);
    expect(git(rp.root, ['for-each-ref', '--format=%(contents)', 'refs/tags/vT'])).toContain(pending.release_run_id);
    const added = launcherCalls(lv).slice(callsBefore);
    expect(added.length, '③ 经本次构建产物的启动器查询').toBeGreaterThan(0);
    expect(added.some(l => l.includes(`verify --release --check --commit ${rp.X}`))).toBe(true);
    // ⑨ check-tag 直接导入副本内的构建产物，不经 PATH 上的 CLI：只断言退出 0
    const ct = gateVia(rp.root, lv, ['check-tag', '--tag', 'vT', '--commit', rp.X]);
    expect(ct.status, ct.stderr).toBe(0);
    // ⑩ 记账：同一 deploy_id，为提案写 DEPLOY_DONE
    const done = ol(rp.root, ['deploy', '--env', 'prod', '--complete', data.deploy_id, '--result', 'done']);
    expect(done.status, done.stderr).toBe(0);
    expect(prodDeploys(rp.root).at(-1)).toMatchObject({ deploy_id: data.deploy_id, result: 'done', channel: 'proposal', slug: SLUG, release_run_id: pending.release_run_id });
    expect(existsSync(join(rp.root, `logos/changes/${SLUG}/DEPLOY_DONE`))).toBe(true);
    expect(existsSync(pendingFile(rp.root))).toBe(false);
  }, TIMEOUT);
});
