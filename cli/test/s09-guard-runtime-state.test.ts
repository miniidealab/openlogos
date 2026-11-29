/**
 * guard-runtime-state-exempt 切片 1：事后检查筛去 OpenLogos 运行时状态（logos/.runtime/）。
 * 用例 ID 与 logos/resources/test/core-S09-test-cases.md「S09 guard 事后检查排除 OpenLogos 运行时目录测试」严格对齐：
 * UT-S09-518、519、520、524、525、526、527，ST-S09-221、222。
 * 测试结果由全局 OpenLogos reporter（vitest.config.ts 注册）写入 logos/resources/verify/test-results.jsonl。
 *
 * 夹具 RT：G-repo（launched、无活跃提案的 git 项目；.gitignore 只忽略 logos/.openlogos-runtime/，logos/.runtime/ 不被忽略）。
 * 「watcher 写入」以用例在两次 hook 调用之间直接改写 logos/.runtime/archive-watch/v1/instances/ 下的文件模拟，与平台无关。
 * 凡需事后比对的用例使用只读快照豁免名单之外的命令（node --version、node build.js），并先断言执行记录已建立。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { makeTempRoot } from './helpers.js';
import { spawn } from 'node:child_process';
import { hostname } from 'node:os';
import { symlinkSync } from 'node:fs';
import { REPO_ROOT, buildProject, cleanEnv, git } from './s09-guard-vcs-fixtures.js';
import {
  RUNTIME, bash, deployEngine, engine, engineCli, nextId, postToolUse, preToolUse, readJsonl, restoreFor, sessionStart, stopHook,
} from './s09-guard-post-check-helpers.js';

const TIMEOUT = 180_000;
const INST = 'logos/.runtime/archive-watch/v1/instances';
const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

function tempRoot(): string {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  return root;
}
function put(root: string, rel: string, content: string): void {
  mkdirSync(join(root, rel, '..'), { recursive: true });
  writeFileSync(join(root, rel), content);
}
/** 夹具 RT：G-repo + 托管引擎副本，预置 watcher 实例文件（工作区中已存在、未被忽略）。 */
function rt(instances: Record<string, string> = { 'a.json': '{"pid":1}\n' }): string {
  const root = buildProject(tempRoot(), 'G-repo');
  expect(existsSync(join(root, 'logos/.openlogos-guard'))).toBe(false);
  deployEngine(root);
  for (const [name, content] of Object.entries(instances)) put(root, `${INST}/${name}`, content);
  expect(git(root, ['check-ignore', '-q', `${INST}/a.json`]).status, 'logos/.runtime/ 不应被忽略').toBe(1);
  return root;
}
const hasRecord = (root: string, id: string) => existsSync(join(root, RUNTIME, 'guard-records', `${id}.json`));
/** PreToolUse（Bash）并断言建立了本次执行记录。 */
function pre(root: string, command: string): string {
  const id = nextId();
  const r = preToolUse(root, 'Bash', { command }, id);
  expect(r.exitCode, r.stderr).toBe(0);
  expect(hasRecord(root, id), `${command} 应建立执行记录`).toBe(true);
  return id;
}
function reasonOf(r: { exitCode: number; stdout: string; stderr: string }): string {
  expect(r.exitCode, r.stderr).toBe(2);
  return (JSON.parse(r.stdout) as { reason: string }).reason;
}
function expectQuiet(r: { exitCode: number; stdout: string; stderr: string }, label: string): void {
  expect(r.exitCode, `${label}：${r.stderr}`).toBe(0);
  expect(r.stderr, label).not.toContain('restore');
  expect(r.stdout, label).not.toContain('restore');
}
const runtimePaths = (items: Array<{ path: string }>) => items.map(i => i.path).filter(p => p.startsWith('logos/.runtime'));

describe('S09 guard 事后检查排除 OpenLogos 运行时目录 — 单元', () => {
  it('UT-S09-518: 只读命令期间运行时状态的新建、修改、删除都不报告', () => {
    const root = rt({ 'old.json': 'old\n', 'gone.json': 'gone\n' });
    const id = pre(root, 'node --version');
    put(root, `${INST}/new.json`, 'new\n');
    put(root, `${INST}/old.json`, 'old-2\n');
    rmSync(join(root, INST, 'gone.json'));
    const post = postToolUse(root, 'node --version', id);
    expectQuiet(post, 'PostToolUse');
    expect(runtimePaths(readJsonl(root, 'pending-reports.jsonl'))).toEqual([]);
    expect(runtimePaths(readJsonl(root, 'reported.jsonl'))).toEqual([]);
  }, TIMEOUT);

  it('UT-S09-519: 同期受保护文件照常报告', () => {
    const root = rt();
    const id = pre(root, 'node build.js');
    put(root, `${INST}/a.json`, '{"pid":2}\n');
    writeFileSync(join(root, 'src/a.js'), 'changed\n');
    const reason = reasonOf(postToolUse(root, 'node build.js', id));
    expect(reason).toContain('src/a.js');
    expect(restoreFor(reason, 'src/a.js')).toBeDefined();
    expect(reason).not.toContain('logos/.runtime');
    expect(runtimePaths(readJsonl(root, 'pending-reports.jsonl'))).toEqual([]);
    expect(runtimePaths(readJsonl(root, 'reported.jsonl'))).toEqual([]);
  }, TIMEOUT);

  it('UT-S09-520: 运行时目录下的保护范围来源照常报告', () => {
    // ① core.excludesFile 指向 logos/.runtime/excludes
    const a = rt();
    put(a, 'logos/.runtime/excludes', '*.tmp\n');
    expect(git(a, ['config', 'core.excludesFile', 'logos/.runtime/excludes']).status).toBe(0);
    const idA = pre(a, 'node build.js');
    put(a, `${INST}/a.json`, '{"pid":3}\n');
    put(a, 'logos/.runtime/excludes', '*.tmp\n*.log\n');
    const ra = reasonOf(postToolUse(a, 'node build.js', idA));
    expect(ra).toContain('logos/.runtime/excludes');
    expect(restoreFor(ra, 'logos/.runtime/excludes')).toBeDefined();
    expect(ra).not.toContain(`${INST}/a.json`);
    // ② logos/.runtime/ 下的 .gitignore
    const b = rt();
    put(b, 'logos/.runtime/.gitignore', 'x\n');
    const idB = pre(b, 'node build.js');
    put(b, `${INST}/a.json`, '{"pid":4}\n');
    put(b, 'logos/.runtime/.gitignore', 'x\ny\n');
    const rb = reasonOf(postToolUse(b, 'node build.js', idB));
    expect(rb).toContain('logos/.runtime/.gitignore');
    expect(restoreFor(rb, 'logos/.runtime/.gitignore')).toBeDefined();
    expect(rb).not.toContain(`${INST}/a.json`);
    // ③ 项目内 core.hooksPath 指向 logos/.runtime/hooks：钩子属 git 元数据，照常报告（code-r1 F1）
    const c = rt();
    put(c, 'logos/.runtime/hooks/pre-commit', '#!/bin/sh\nexit 0\n');
    expect(git(c, ['config', 'core.hooksPath', 'logos/.runtime/hooks']).status).toBe(0);
    const idC = pre(c, 'node build.js');
    put(c, `${INST}/a.json`, '{"pid":11}\n');
    put(c, 'logos/.runtime/hooks/pre-commit', '#!/bin/sh\nexit 1\n');
    const rc = reasonOf(postToolUse(c, 'node build.js', idC));
    expect(rc).toContain('logos/.runtime/hooks/pre-commit');
    expect(rc).not.toContain(`${INST}/a.json`);
  }, TIMEOUT);

  it('UT-S09-524: 补查不报告运行时状态', () => {
    const root = rt();
    // 由当前引擎建立的未关闭执行记录（模拟后台调用：只拍快照、不发送结束事件）
    const bgId = nextId();
    expect(spawnSync('node', [join(root, '.claude/openlogos/bin/guard-post-check.cjs'), 'snapshot'], {
      input: JSON.stringify({ session_id: 's', cwd: root, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'node srv.js', run_in_background: true }, tool_use_id: bgId }),
      cwd: root, encoding: 'utf-8', env: cleanEnv({ CLAUDE_PROJECT_DIR: root }),
    }).status).toBe(0);
    expect(hasRecord(root, bgId)).toBe(true);
    put(root, `${INST}/a.json`, '{"pid":5}\n');
    const r = preToolUse(root, 'Edit', { file_path: 'dist/a.txt', old_string: 'a', new_string: 'b' }, nextId());
    expect(r.exitCode, r.stderr).toBe(0);
    expect(readJsonl(root, 'pending-reports.jsonl')).toEqual([]);
  }, TIMEOUT);

  it('UT-S09-525: 事前判定与目录归属结论不变', () => {
    const yaml = 'project:\n  name: "g"\nmodules:\n'
      + '  - id: tools\n    name: Tools\n    lifecycle: initial\n    paths: ["logos/.runtime"]\n'
      + '  - id: core\n    name: Core\n    lifecycle: launched\n    paths: ["logos/.runtime/keep.txt"]\n';
    const mk = (): string => {
      const root = buildProject(tempRoot(), 'G-repo');
      put(root, 'logos/logos-project.yaml', yaml);
      put(root, 'logos/.runtime/keep.txt', 'keep\n');
      expect(git(root, ['add', '-f', 'logos/logos-project.yaml', 'logos/.runtime/keep.txt']).status).toBe(0);
      expect(git(root, ['commit', '-qm', 'mixed']).status).toBe(0);
      return root;
    };
    const root = mk();
    deployEngine(root);
    const ctx = engine.mlgContext(root, engine.mlgParseProject(readFileSync(join(root, 'logos/logos-project.yaml'), 'utf-8')), []);
    expect(engine.mlgOwnership(ctx, 'logos/.runtime').verdict).toBe('initial');
    expect(engine.mlgOwnership(ctx, 'logos/.runtime/keep.txt').verdict).toBe('launched');
    const dirNow = preToolUse(root, 'Bash', { command: 'rm -rf logos/.runtime' }, nextId());
    const fileNow = preToolUse(root, 'Write', { file_path: join(root, 'logos/.runtime/keep.txt'), content: 'x' }, nextId());
    expect(dirNow.exitCode, '目录（含 launched 的受保护后代）应阻断').toBe(2);
    expect(fileNow.exitCode, 'launched、无活跃提案的已跟踪文件应阻断').toBe(2);
    // 候选采集仍含 keep.txt（共用采集器未排除运行时目录）
    const cands = engine.collectCandidates(engine.makeProtectCtx(engine.gitContext(root)));
    expect(cands.has('logos/.runtime/keep.txt')).toBe(true);
    // 引入前实现：HEAD 的 guard-check 与引擎副本放在同一目录
    const oldDir = tempRoot();
    for (const f of ['guard-check', 'guard-post-check.cjs']) {
      const shown = spawnSync('git', ['-C', REPO_ROOT, 'show', `HEAD:plugin/bin/${f}`], { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 });
      expect(shown.status, shown.stderr).toBe(0);
      writeFileSync(join(oldDir, f), shown.stdout);
    }
    const old = mk();
    mkdirSync(join(old, '.claude/openlogos/bin'), { recursive: true });
    writeFileSync(join(old, '.claude/openlogos/bin/guard-post-check.cjs'), readFileSync(join(oldDir, 'guard-post-check.cjs')));
    const runOld = (tool: string, toolInput: Record<string, unknown>) => spawnSync('bash', [join(oldDir, 'guard-check')], {
      input: JSON.stringify({ session_id: 's', cwd: old, hook_event_name: 'PreToolUse', permission_mode: 'default', tool_name: tool, tool_input: toolInput, tool_use_id: nextId() }),
      cwd: old, encoding: 'utf-8', env: cleanEnv({ CLAUDE_PROJECT_DIR: old }), timeout: 60_000,
    }).status;
    expect(runOld('Bash', { command: 'rm -rf logos/.runtime' })).toBe(dirNow.exitCode);
    expect(runOld('Write', { file_path: join(old, 'logos/.runtime/keep.txt'), content: 'x' })).toBe(fileNow.exitCode);
  }, TIMEOUT);

  it('UT-S09-526: logos/.openlogos-runtime/ 的处理不变', () => {
    const root = rt();
    const id = pre(root, 'node build.js');
    put(root, `${RUNTIME}/note.txt`, 'x\n');
    put(root, `${INST}/a.json`, '{"pid":6}\n');
    expectQuiet(postToolUse(root, 'node build.js', id), 'PostToolUse');
    const w = preToolUse(root, 'Write', { file_path: join(root, RUNTIME, 'x'), content: 'x' }, nextId());
    expect(w.exitCode, '写 guard 自有状态应阻断').toBe(2);
  }, TIMEOUT);

  it('UT-S09-527: Cursor afterShellExecution 同样生效', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const runtime: any = createRequire(import.meta.url)(join(REPO_ROOT, 'plugin-cursor', 'hooks', 'runtime.cjs'));
    const root = buildProject(tempRoot(), 'G-repo');
    put(root, `${INST}/a.json`, '{"pid":1}\n');
    const command = 'node --version';
    const before = runtime.run('shell', JSON.stringify({ hook_event_name: 'beforeShellExecution', command, cwd: root, tool_use_id: 'rt1', generation_id: 'g1' }), root);
    expect([before.output.permission, before.exitCode]).toEqual(['allow', 0]);
    expect(readdirSync(join(root, RUNTIME, 'guard-records')).filter(n => n.endsWith('.json'))).toEqual(['cursor-rt1.json']);
    put(root, `${INST}/a.json`, '{"pid":2}\n');
    writeFileSync(join(root, 'src/a.js'), 'cursor\n');
    const after = runtime.run('shell-after', JSON.stringify({ hook_event_name: 'afterShellExecution', command, cwd: root, output: '', duration: 1, tool_use_id: 'rt1', generation_id: 'g1' }), root);
    expect(after.exitCode).toBe(0);
    const report = String(after.output.agent_message ?? '');
    expect(report).toContain('src/a.js');
    expect(report).not.toContain('logos/.runtime');
  }, TIMEOUT);
});

const CLI = join(REPO_ROOT, 'cli', 'dist', 'index.js');
/** 场景夹具：G-repo 经本仓构建的 CLI 执行 sync 部署托管的 guard 副本（不从源码复制），之后提交。 */
function synced(): string {
  const root = buildProject(tempRoot(), 'G-repo');
  const cfgPath = join(root, 'logos/logos.config.json');
  writeFileSync(cfgPath, JSON.stringify({ ...JSON.parse(readFileSync(cfgPath, 'utf-8')), aiTool: 'claude-code' }, null, 2));
  const r = spawnSync(process.execPath, [CLI, 'sync'], { cwd: root, encoding: 'utf-8', env: cleanEnv({ OPENLOGOS_CODEX_PERSONAL_HOME: join(root, '.codex-home') }), timeout: 120_000 });
  expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(0);
  for (const rel of ['.claude/openlogos/bin/guard-check', '.claude/openlogos/bin/guard-post-check.cjs']) expect(existsSync(join(root, rel)), rel).toBe(true);
  expect(git(root, ['add', '-A']).status).toBe(0);
  expect(git(root, ['commit', '-qm', 'synced']).status).toBe(0);
  put(root, `${INST}/a.json`, '{"pid":1}\n');
  expect(git(root, ['check-ignore', '-q', `${INST}/a.json`]).status).toBe(1);
  return root;
}
/** 以项目内 sync 部署的脚本处理 hook：guard-check（PreToolUse）与 guard-post-check.cjs（check / check --stop）。 */
function projectHook(root: string, kind: 'pre' | 'post' | 'stop', command: string, id: string | null) {
  const guard = join(root, '.claude/openlogos/bin/guard-check');
  const eng = join(root, '.claude/openlogos/bin/guard-post-check.cjs');
  const base = { session_id: 's', cwd: root, permission_mode: 'default' };
  const input = kind === 'pre' ? { ...base, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, tool_use_id: id }
    : kind === 'post' ? { ...base, hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command }, tool_use_id: id, tool_response: { stdout: '', stderr: '', interrupted: false } }
      : { ...base, hook_event_name: 'Stop', stop_hook_active: false };
  const [cmd, args] = kind === 'pre' ? ['bash', [guard]] : ['node', kind === 'post' ? [eng, 'check'] : [eng, 'check', '--stop']];
  const r = spawnSync(cmd as string, args as string[], { input: JSON.stringify(input), cwd: root, encoding: 'utf-8', env: cleanEnv({ CLAUDE_PROJECT_DIR: root }), timeout: 60_000 });
  return { exitCode: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

describe('S09 guard 事后检查排除 OpenLogos 运行时目录 — 场景', () => {
  it('ST-S09-221: 端到端：只读命令期间模拟 watcher 写入，不再被误报', () => {
    const root = synced();
    const id = nextId();
    const p = projectHook(root, 'pre', 'node --version', id);
    expect(p.exitCode, p.stderr).toBe(0);
    expect(hasRecord(root, id)).toBe(true);
    put(root, `${INST}/a.json`, '{"pid":9}\n');
    const post = projectHook(root, 'post', 'node --version', id);
    expect(post.exitCode, post.stderr).toBe(0);
    expect(post.stderr).not.toContain('restore');
    const stop = projectHook(root, 'stop', '', null);
    expect(stop.exitCode, stop.stderr).toBe(0);
    expect(stop.stderr).not.toContain('restore');
  }, TIMEOUT);

  it('ST-S09-222: 端到端：同一窗口中 watcher 静默、真正的越界写入照常报告', () => {
    const root = synced();
    put(root, 'logos/.runtime/excludes', '*.tmp\n');
    expect(git(root, ['config', 'core.excludesFile', 'logos/.runtime/excludes']).status).toBe(0);
    const before = readFileSync(join(root, 'src/a.js'));
    const id = nextId();
    expect(projectHook(root, 'pre', 'node build.js', id).exitCode).toBe(0);
    expect(hasRecord(root, id)).toBe(true);
    put(root, `${INST}/a.json`, '{"pid":10}\n');
    writeFileSync(join(root, 'src/a.js'), 'oops\n');
    put(root, 'logos/.runtime/excludes', '*.tmp\n*.bak\n');
    const reason = reasonOf(projectHook(root, 'post', 'node build.js', id));
    expect(reason).toContain('src/a.js');
    expect(reason).toContain('logos/.runtime/excludes');
    expect(reason).not.toContain(`${INST}/a.json`);
    const restore = restoreFor(reason, 'src/a.js');
    expect(restore).toBeDefined();
    expect(bash(root, restore!).status).toBe(0);
    expect(readFileSync(join(root, 'src/a.js')).equals(before)).toBe(true);
    expect(readFileSync(join(root, INST, 'a.json'), 'utf-8')).toBe('{"pid":10}\n');
  }, TIMEOUT);
});

/* ─────────────────────────── 切片 2：升级前留下的状态 ─────────────────────────── */

const RT_ITEM = `${INST}/old.json`;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function writeJsonlAt(root: string, name: string, items: any[]): void {
  mkdirSync(join(root, RUNTIME), { recursive: true });
  writeFileSync(join(root, RUNTIME, name), items.map(i => JSON.stringify(i)).join('\n') + (items.length ? '\n' : ''));
}
/** 后台调用的未关闭执行记录（只拍快照、不发送结束事件）；返回记录标识。 */
function bgRecord(root: string): string {
  const id = nextId();
  const r = spawnSync('node', [join(root, '.claude/openlogos/bin/guard-post-check.cjs'), 'snapshot'], {
    input: JSON.stringify({ session_id: 's', cwd: root, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'node srv.js', run_in_background: true }, tool_use_id: id }),
    cwd: root, encoding: 'utf-8', env: cleanEnv({ CLAUDE_PROJECT_DIR: root }),
  });
  expect(r.status, r.stderr).toBe(0);
  expect(hasRecord(root, id)).toBe(true);
  return id;
}
/** 以真实流程产出一条 src/a.js 待报告项（后台记录 + 改动 + PreToolUse 补查），并克隆出同格式的运行时状态项。 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function queuedItems(root: string): { src: any; rt: any } {
  bgRecord(root);
  writeFileSync(join(root, 'src/a.js'), 'bg-changed\n');
  expect(preToolUse(root, 'Edit', { file_path: 'dist/a.txt', old_string: 'a', new_string: 'b' }, nextId()).exitCode).toBe(0);
  const pend = readJsonl(root, 'pending-reports.jsonl');
  expect(pend.map(i => i.path)).toEqual(['src/a.js']);
  return { src: pend[0], rt: { ...pend[0], path: RT_ITEM } };
}

describe('S09 guard 事后检查排除 OpenLogos 运行时目录 — 升级前的状态', () => {
  it('UT-S09-521: 升级前已在队列中的运行时状态项不再送达', () => {
    // SessionStart 臂：注入上下文只含源码项；运行时状态项从队列移除（源码项按既有规则保留到下一次送达）
    const a = rt();
    const qa = queuedItems(a);
    writeJsonlAt(a, 'pending-reports.jsonl', [qa.rt, qa.src]);
    const ss = sessionStart(a);
    expect(ss.exitCode, ss.stderr).toBe(0);
    expect(ss.stdout).toContain('src/a.js');
    expect(ss.stdout).not.toContain('logos/.runtime');
    expect(readJsonl(a, 'pending-reports.jsonl').map(i => i.path)).toEqual(['src/a.js']);
    // Stop 臂：只送达源码项及其恢复建议，队列清空，没有新增报告
    const b = rt();
    const qb = queuedItems(b);
    writeJsonlAt(b, 'pending-reports.jsonl', [qb.rt, qb.src]);
    const reason = reasonOf(stopHook(b));
    expect(reason).toContain('src/a.js');
    expect(restoreFor(reason, 'src/a.js')).toBeDefined();
    expect(reason).not.toContain('logos/.runtime');
    expect(readJsonl(b, 'pending-reports.jsonl')).toEqual([]);
    expect(runtimePaths(readJsonl(b, 'reported.jsonl'))).toEqual([]);
    expect(stopHook(b).exitCode).toBe(0);
  }, TIMEOUT);

  it('UT-S09-522: 升级前的溢出项同样筛去', () => {
    const root = rt();
    const q = queuedItems(root);
    writeJsonlAt(root, 'pending-reports.jsonl', []);
    engine.writeSpill(root, [q.rt, q.src]);
    expect(readdirSync(join(root, RUNTIME, 'pending-spill')).length).toBe(1);
    const id = pre(root, 'node build.js');
    // 快照入口经 housekeep 合并溢出项：合并结束、送达开始之前，队列只含源码项（code-r1 F2）
    expect(readdirSync(join(root, RUNTIME, 'pending-spill')).length).toBe(0);
    expect(readJsonl(root, 'pending-reports.jsonl').map(i => i.path)).toEqual(['src/a.js']);
    const reason = reasonOf(postToolUse(root, 'node build.js', id));
    expect(reason).toContain('src/a.js');
    expect(reason).not.toContain('logos/.runtime');
    expect(runtimePaths(readJsonl(root, 'pending-reports.jsonl'))).toEqual([]);
    expect(runtimePaths(readJsonl(root, 'reported.jsonl'))).toEqual([]);
    // ② git 查询失败时的持锁合并（code-r2 F1）：溢出项含 watcher、项目内 core.hooksPath 下的钩子与源码三项；
    // restore 入口在 git 不可用时取锁 housekeep——溢出文件原样保留、不入队；git 恢复后钩子与源码照常送达，watcher 不送达
    const b = rt();
    put(b, 'logos/.runtime/hooks/pre-commit', '#!/bin/sh\nexit 0\n');
    expect(git(b, ['config', 'core.hooksPath', 'logos/.runtime/hooks']).status).toBe(0);
    const qb = queuedItems(b);
    writeJsonlAt(b, 'pending-reports.jsonl', []);
    const HOOK = 'logos/.runtime/hooks/pre-commit';
    engine.writeSpill(b, [qb.rt, { ...qb.src, path: HOOK }, qb.src]);
    const noGit = tempRoot();
    symlinkSync(process.execPath, join(noGit, 'node'));
    const r = engineCli(b, ['restore', 'grse-none', '--', 'src/a.js'], '', { PATH: noGit });
    expect(r.stderr).toContain('没有找到记录');
    expect(readdirSync(join(b, RUNTIME, 'pending-spill')).length).toBe(1);
    expect(readJsonl(b, 'pending-reports.jsonl')).toEqual([]);
    const rb = reasonOf(stopHook(b));
    expect(rb).toContain(HOOK);
    expect(rb).toContain('src/a.js');
    expect(rb).not.toContain(RT_ITEM);
    expect(readdirSync(join(b, RUNTIME, 'pending-spill')).length).toBe(0);
  }, TIMEOUT);

  it('UT-S09-523: 未关闭的旧执行记录不报告运行时状态，送达时机不变', () => {
    /** 旧引擎建立的未关闭记录：基线同时含运行时状态与 src/a.js。 */
    const oldRecord = (root: string): void => {
      const id = bgRecord(root);
      const file = join(root, RUNTIME, 'guard-records', `${id}.json`);
      const rec = JSON.parse(readFileSync(file, 'utf-8'));
      rec.entries[`${INST}/a.json`] = engine.entryOf(engine.statePath(root, `${INST}/a.json`));
      writeFileSync(file, JSON.stringify(rec));
      put(root, `${INST}/a.json`, '{"pid":7}\n');
      writeFileSync(join(root, 'src/a.js'), 'old-record\n');
    };
    // ① PreToolUse 补查只入队、不阻断；随后 Stop 送达
    const a = rt();
    oldRecord(a);
    const p = preToolUse(a, 'Edit', { file_path: 'dist/a.txt', old_string: 'a', new_string: 'b' }, nextId());
    expect(p.exitCode, p.stderr).toBe(0);
    expect(p.stderr).not.toContain('restore');
    expect(readJsonl(a, 'pending-reports.jsonl').map(i => i.path)).toEqual(['src/a.js']);
    const ra = reasonOf(stopHook(a));
    expect(ra).toContain('src/a.js');
    expect(restoreFor(ra, 'src/a.js')).toBeDefined();
    expect(ra).not.toContain(`${INST}/a.json`);
    // ② Stop 直接补查
    const b = rt();
    oldRecord(b);
    const rb = reasonOf(stopHook(b));
    expect(rb).toContain('src/a.js');
    expect(rb).not.toContain(`${INST}/a.json`);
  }, TIMEOUT);

  it('UT-S09-528: 已有去重表中的旧 watcher 条目被清除，普通条目照旧去重', () => {
    // ① 未关闭记录的基线中 src/a.js 为旧内容，当前内容与已存去重键相同
    const a = rt();
    bgRecord(a);
    writeFileSync(join(a, 'src/a.js'), 'dedupe\n');
    expect(reasonOf(stopHook(a))).toContain('src/a.js');
    const srcEntry = readJsonl(a, 'reported.jsonl').find(e => e.path === 'src/a.js');
    expect(srcEntry).toBeDefined();
    const rtEntry = { ...srcEntry, path: `${INST}/a.json` };
    writeJsonlAt(a, 'reported.jsonl', [rtEntry, srcEntry]);
    const id = pre(a, 'node build.js');
    put(a, `${INST}/a.json`, '{"pid":8}\n');
    expectQuiet(postToolUse(a, 'node build.js', id), '① PostToolUse（src/a.js 去重、运行时状态不报告）');
    const afterA = readJsonl(a, 'reported.jsonl');
    expect(runtimePaths(afterA)).toEqual([]);
    expect(afterA.find(e => e.path === 'src/a.js')).toEqual(srcEntry);
    // ② 只剩去重表（没有未关闭记录、待报告项与溢出项），以免快照的 ls 触发
    const b = rt();
    writeJsonlAt(b, 'reported.jsonl', [rtEntry, srcEntry]);
    const lsId = nextId();
    const lsPre = preToolUse(b, 'Bash', { command: 'ls' }, lsId);
    expect(lsPre.exitCode, lsPre.stderr).toBe(0);
    expect(hasRecord(b, lsId), 'ls 免快照').toBe(false);
    put(b, `${INST}/a.json`, '{"pid":9}\n');
    expectQuiet(postToolUse(b, 'ls', lsId), '② PostToolUse');
    // 在调用 Stop 之前读回：清理已在首次命令结束时完成
    const beforeStop = readJsonl(b, 'reported.jsonl');
    expect(runtimePaths(beforeStop)).toEqual([]);
    expect(beforeStop.find(e => e.path === 'src/a.js')).toEqual(srcEntry);
    expectQuiet(stopHook(b), '② Stop');
    // ③ 快照补查（有未关闭普通记录时 cmdSnapshot 持锁保存去重表）与 ④ 提案边界（boundary-start）同样清除（code-r1 F3）
    for (const label of ['③ snapshot', '④ boundary-start']) {
      const c = rt();
      bgRecord(c);
      // src/a.js 处于已存去重键对应的内容（未恢复），既有的「回到执行前状态即清除」规则不会删除它
      writeFileSync(join(c, 'src/a.js'), 'dedupe\n');
      writeJsonlAt(c, 'reported.jsonl', [rtEntry, srcEntry]);
      put(c, `${INST}/a.json`, '{"pid":12}\n');
      if (label.startsWith('③')) pre(c, 'node build.js');
      else expect(engineCli(c, ['boundary-start']).exitCode).toBe(0);
      const saved = readJsonl(c, 'reported.jsonl');
      expect(runtimePaths(saved), label).toEqual([]);
      expect(saved.find(e => e.path === 'src/a.js'), label).toEqual(srcEntry);
    }
    // ⑤ 只剩去重表、状态锁被存活进程占用超过常规等锁时限：首次 PostToolUse 返回之前清理已落盘（code-r1 F4）
    const d = rt();
    writeJsonlAt(d, 'reported.jsonl', [rtEntry, srcEntry]);
    const holder = spawn('sh', ['-c', `sleep 1.5; rm -f '${join(d, RUNTIME, 'state.lock')}'`], { stdio: 'ignore' });
    writeFileSync(join(d, RUNTIME, 'state.lock'), JSON.stringify({ pid: holder.pid, host: hostname(), acquired_at: new Date().toISOString() }));
    const dId = nextId();
    expect(preToolUse(d, 'Bash', { command: 'ls' }, dId).exitCode).toBe(0);
    const started = Date.now();
    const dPost = postToolUse(d, 'ls', dId, false, 'Bash', { OPENLOGOS_GUARD_TEST_LOCK_WAIT_MS: '300' });
    expect(dPost.exitCode, dPost.stderr).toBe(0);
    expect(Date.now() - started, '应跨过 300ms 的常规等锁时限').toBeGreaterThan(300);
    const dSaved = readJsonl(d, 'reported.jsonl');
    expect(runtimePaths(dSaved)).toEqual([]);
    expect(dSaved.find(e => e.path === 'src/a.js')).toEqual(srcEntry);
    holder.kill();
    // ⑥ 存活进程持锁超过最终截止时间（code-r2 F4）：状态锁合同优先——不在锁外改写去重表，本次以 0 结束并在 stderr 说明延期；
    // 截止之后、Stop 之前去重表与锁文件原样；持锁方释放后，下一次任意命令结束时完成清除
    const e = rt();
    writeJsonlAt(e, 'reported.jsonl', [rtEntry, srcEntry]);
    const before = readFileSync(join(e, RUNTIME, 'reported.jsonl'), 'utf-8');
    const live = spawn('sh', ['-c', 'sleep 60'], { stdio: 'ignore' });
    const lockText = JSON.stringify({ pid: live.pid, host: hostname(), acquired_at: new Date().toISOString() });
    writeFileSync(join(e, RUNTIME, 'state.lock'), lockText);
    try {
      const eId = nextId();
      expect(preToolUse(e, 'Bash', { command: 'ls' }, eId).exitCode).toBe(0);
      const t0 = Date.now();
      const ePost = postToolUse(e, 'ls', eId, false, 'Bash', { OPENLOGOS_GUARD_TEST_LOCK_WAIT_MS: '100', OPENLOGOS_GUARD_TEST_CLEANUP_DEADLINE_MS: '600' });
      expect(ePost.exitCode, ePost.stderr).toBe(0);
      expect(Date.now() - t0, '应跨过 600ms 的最终截止时间').toBeGreaterThanOrEqual(600);
      expect(ePost.stderr).toContain('状态锁持续被占用');
      expect(ePost.stdout).toBe('');
      expect(readFileSync(join(e, RUNTIME, 'reported.jsonl'), 'utf-8')).toBe(before);
      expect(readFileSync(join(e, RUNTIME, 'state.lock'), 'utf-8')).toBe(lockText);
    } finally {
      live.kill();
    }
    rmSync(join(e, RUNTIME, 'state.lock'), { force: true });
    expectQuiet(stopHook(e), '⑥ Stop');
    const eSaved = readJsonl(e, 'reported.jsonl');
    expect(runtimePaths(eSaved)).toEqual([]);
    expect(eSaved.find(x => x.path === 'src/a.js')).toEqual(srcEntry);
    // ⑦ 缺少 git 上下文时的持锁保存（delta-r5 F2）：去重表含 watcher、项目内 core.hooksPath 下的钩子与 src/a.js 三条旧条目。
    // 缺少上下文的时点：(a) git 不可用时 restore 入口取锁 housekeep 后拒绝恢复（当前状态无法判定），去重表逐字节不变；
    // (b) 以缺少上下文调用实际的持锁保存函数（持状态锁），恢复 git 之前读表三条原样。恢复后再触发一次持锁保存（Stop，
    // 有未关闭记录），只清除 watcher 条目，钩子与 src/a.js 的去重键原样保留
    const g = rt();
    const HOOK = 'logos/.runtime/hooks/pre-commit';
    put(g, HOOK, '#!/bin/sh\nexit 0\n');
    expect(git(g, ['config', 'core.hooksPath', 'logos/.runtime/hooks']).status).toBe(0);
    bgRecord(g);
    writeFileSync(join(g, 'src/a.js'), 'g-a\n');
    put(g, HOOK, '#!/bin/sh\nexit 1\n');
    const rg = reasonOf(stopHook(g));
    for (const p of ['src/a.js', HOOK]) expect(rg).toContain(p);
    const pick = (rows: Array<{ path: string }>, p: string) => rows.find(x => x.path === p);
    const gEntries = readJsonl(g, 'reported.jsonl');
    const aE = pick(gEntries, 'src/a.js') as { record_id: string }; const hE = pick(gEntries, HOOK);
    expect(aE && hE).toBeTruthy();
    const wE = { ...aE, path: `${INST}/a.json` };
    writeJsonlAt(g, 'reported.jsonl', [wE, hE, aE]);
    const gBytes = readFileSync(join(g, RUNTIME, 'reported.jsonl'), 'utf-8');
    const noGit = tempRoot();
    symlinkSync(process.execPath, join(noGit, 'node'));
    const gr = engineCli(g, ['restore', aE.record_id, '--', 'src/a.js'], '', { PATH: noGit });
    expect(gr.exitCode).toBe(1);
    expect(readFileSync(join(g, RUNTIME, 'reported.jsonl'), 'utf-8'), '⑦(a) git 不可用时去重表逐字节不变').toBe(gBytes);
    const release = engine.acquireLock(g);
    expect(release).toBeTruthy();
    try {
      engine.saveReported(g, engine.loadReported(g), null);
    } finally {
      release();
    }
    const noCtx = readJsonl(g, 'reported.jsonl');
    expect(noCtx).toHaveLength(3);
    expect(pick(noCtx, `${INST}/a.json`), '⑦(b) 缺少上下文时 watcher 条目原样').toEqual(wE);
    expect(pick(noCtx, HOOK), '⑦(b) 缺少上下文时钩子条目原样').toEqual(hE);
    expect(pick(noCtx, 'src/a.js'), '⑦(b) 缺少上下文时 src/a.js 条目原样').toEqual(aE);
    const gStop = stopHook(g);
    expect(gStop.exitCode, gStop.stdout + gStop.stderr).toBe(0);
    const restored = readJsonl(g, 'reported.jsonl');
    expect(pick(restored, `${INST}/a.json`), '⑦ 恢复后 watcher 条目已清除').toBeUndefined();
    expect(pick(restored, HOOK), '⑦ 恢复后钩子去重键原样').toEqual(hE);
    expect(pick(restored, 'src/a.js'), '⑦ 恢复后 src/a.js 去重键原样').toEqual(aE);
  }, TIMEOUT);
});
