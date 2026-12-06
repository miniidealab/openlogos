/**
 * 0.16.51 安装态 runner（scripts/smoke-branch-integrate.js）的失败证据（code-r1 F5）。
 *
 * 规格：core-smoke-test-cases.md「OpenLogos 0.16.51 分支合入安装态 smoke」SMOKE-core-467 的失败处置要求
 * 保留一次性仓库的 `git log --all --oneline` 与命令的 stdout / stderr。此处以一次受控断言失败驱动 runner 的逐例分派，
 * 核对结果行在清理之前同时带上一次性仓库的提交历史与已执行命令的输出。不执行安装态用例本身，不写结果账本。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeTempRoot } from './helpers.js';

const RUNNER = resolve(__dirname, '../../scripts/smoke-branch-integrate.js');
const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length > 0) cleanups.pop()!(); });

function gitRepo(): string {
  const tmp = makeTempRoot();
  cleanups.push(tmp.cleanup);
  const run = (args: string[]): void => {
    const r = spawnSync('git', args, {
      cwd: tmp.root, encoding: 'utf-8',
      env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' },
    });
    if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  };
  run(['init', '-q', '-b', 'main']);
  writeFileSync(join(tmp.root, 'shared.md'), 'base\n');
  run(['add', '-A']);
  run(['-c', 'commit.gpgsign=false', 'commit', '-qm', 'commit-O-marker']);
  run(['checkout', '-q', '-b', 'p/a']);
  writeFileSync(join(tmp.root, 'shared.md'), 'a\n');
  run(['-c', 'commit.gpgsign=false', 'commit', '-qam', 'commit-pa-marker']);
  return tmp.root;
}

describe('0.16.51 安装态 runner：失败证据（code-r1 F5）', () => {
  it('受控断言失败时，结果行在清理之前同时带上一次性仓库的提交历史与已执行命令的输出', async () => {
    const m = await import(pathToFileURL(RUNNER).href);
    const root = gitRepo();
    const cases = {
      'SMOKE-core-467': async () => {
        m.trackFixture({ tag: 'repo', root, files: ['shared.md'], gitLog: true });
        await m.runTracked('echo', process.execPath, ['-e', 'console.log("traced-output-marker")'], { cwd: root, env: process.env });
        throw new Error('controlled failure');
      },
    };
    const out = await m.dispatchCases('/nonexistent/entry', {}, cases, ['SMOKE-core-467']);
    const row = out.get('SMOKE-core-467');
    expect(row.status).toBe('fail');
    expect(row.detail).toBe('controlled failure');
    const logLine = row.evidence.find((e: string) => e.startsWith('artifact.fixture[repo].git_log='));
    expect(logLine).toBeDefined();
    expect(logLine).toContain('commit-O-marker');
    expect(logLine).toContain('commit-pa-marker');
    expect(row.evidence.some((e: string) => e.startsWith('artifact.fixture[repo].shared.md=') && e.includes('a\n'))).toBe(true);
    expect(row.evidence.some((e: string) => e.startsWith('artifact.command[0]=') && e.includes('traced-output-marker'))).toBe(true);
  });

  it('对照：仓库尚未初始化时记为未初始化，不掩盖原始失败原因', async () => {
    const m = await import(pathToFileURL(RUNNER).href);
    const tmp = makeTempRoot();
    cleanups.push(tmp.cleanup);
    const cases = {
      'SMOKE-core-467': async () => {
        m.trackFixture({ tag: 'repo', root: tmp.root, files: [], gitLog: true });
        throw new Error('failed before git init');
      },
    };
    const row = (await m.dispatchCases('/nonexistent/entry', {}, cases, ['SMOKE-core-467'])).get('SMOKE-core-467');
    expect(row.detail).toBe('failed before git init');
    expect(row.evidence).toContain('artifact.fixture[repo].git_log=（仓库尚未初始化）');
  });
});
