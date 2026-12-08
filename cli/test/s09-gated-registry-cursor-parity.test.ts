/**
 * guard-readonly-registry-access [code] 切片 2：Cursor 同口径识别与两宿主一致性
 * （Team #30；功能规格 §2.126.3、§2.126.4；spec/pretooluse-guard.md「已配置门禁的环境登记表」Cursor 一条）。
 *
 * 覆盖 UT-S09-583、UT-S09-584，与 logos/resources/test/core-S09-test-cases.md
 * 「S09 已配置门禁登记表的 shell 文本识别按段判定测试」严格对齐。
 * - Cursor 以 plugin-cursor/hooks/runtime.cjs 的完整入口 run('shell', …) 判定（beforeShellExecution 最终输出）；
 * - Claude Code 以分发源 plugin/bin/guard-check 判定（Bash 向量用 tool_name=Bash，PowerShell 向量用 tool_name=PowerShell）；
 * - 旧版对照固定取提交 1c8f653153a3ac52505070f34b7e8d9bac2cb551（0.16.45）的整对实现（delta-r1 F4、delta-r2 F4）。
 * 测试结果由全局 OpenLogos reporter（vitest.config.ts 注册）写入 logos/resources/verify/test-results.jsonl。
 */
import { describe, it, expect, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { makeTempRoot } from './helpers.js';
import { GUARD_SRC, REPO_ROOT, buildProject, cleanEnv } from './s09-guard-vcs-fixtures.js';
import {
  BLOCK_PHRASE, REGISTRY_REL, V_FALLBACK, V_READ, V_WRITE, type ShellKind, type ShellVector,
} from './fixtures/gated-registry-shell-vectors.js';

const TIMEOUT = 300_000;
const LEGACY_REF = '1c8f653153a3ac52505070f34b7e8d9bac2cb551';
const CURSOR_RUNTIME = join(REPO_ROOT, 'plugin-cursor', 'hooks', 'runtime.cjs');
const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });
const requireCjs = createRequire(import.meta.url);

const GATED_REGISTRY = [
  'schema_version: 1', 'environments:',
  '  - id: staging', '    name: Staging', '    tier: staging', '    deploy: {mode: script, script: deploy/run.sh}',
  '  - id: prod', '    name: Production', '    tier: prod', '    deploy: {mode: script, script: deploy/run.sh}',
  '    promote_from: staging', '    require_approval: true', '',
].join('\n');
const UNGATED_REGISTRY = [
  'schema_version: 1', 'environments:',
  '  - id: prod', '    name: Production', '    tier: prod', '    deploy: {mode: script, script: deploy/run.sh}', '',
].join('\n');

const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');

function registryRepo(registry: string): string {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  buildProject(root, 'G-repo');
  writeFileSync(join(root, REGISTRY_REL), registry);
  return root;
}

function withProposal(root: string): void {
  writeFileSync(join(root, 'logos/.openlogos-guard'), JSON.stringify({ activeChange: 'x-change' }));
  mkdirSync(join(root, 'logos/changes/x-change'), { recursive: true });
  writeFileSync(join(root, 'logos/changes/x-change/PLAN_APPROVED'), '');
}

const STATES: Array<[string, (root: string) => void]> = [['无活跃提案', () => {}], ['有活跃提案', withProposal]];
const ALL_VECTORS: Array<[string, ShellVector]> = [
  ...V_READ.map(v => ['V-READ', v] as [string, ShellVector]),
  ...V_WRITE.map(v => ['V-WRITE', v] as [string, ShellVector]),
  ...V_FALLBACK.map(v => ['V-FALLBACK', v] as [string, ShellVector]),
];
const platformOf = (shell: ShellKind) => (shell === 'powershell' ? 'win32' : 'darwin');
const label = (group: string, v: ShellVector, extra: string) => `${extra} / ${group} / ${v.shell}: ${JSON.stringify(v.command)}${v.note ? `（${v.note}）` : ''}`;

// ── Cursor：完整 beforeShellExecution 入口 ─────────────────────────────────────────────
interface CursorRuntime { run: (mode: string, raw: string, cwd: string, opts?: Record<string, unknown>) => { output: Record<string, string>; exitCode: number } }

function cursorShell(runtime: CursorRuntime, root: string, command: string, platform: string) {
  const raw = JSON.stringify({ hook_event_name: 'beforeShellExecution', command, cwd: root, conversation_id: 'conv-grs', generation_id: 'gen-grs' });
  return runtime.run('shell', raw, root, { platform });
}

// ── Claude Code：guard-check hook ──────────────────────────────────────────────────────
interface HookRun { exitCode: number; stdout: string; stderr: string }
function claudeHook(root: string, shell: ShellKind, command: string, guard = GUARD_SRC): HookRun {
  const input = {
    session_id: 's09-grs-parity', transcript_path: join(root, 't.jsonl'), cwd: root, hook_event_name: 'PreToolUse',
    tool_name: shell === 'powershell' ? 'PowerShell' : 'Bash', tool_input: { command }, tool_use_id: 'toolu_grs_parity', permission_mode: 'default',
  };
  const r = spawnSync('bash', [guard], {
    input: JSON.stringify(input), cwd: root, encoding: 'utf-8', timeout: 60_000, env: cleanEnv({ CLAUDE_PROJECT_DIR: root }),
  });
  return { exitCode: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

type Outcome = 'allow' | 'registry-deny' | 'other';
function claudeOutcome(r: HookRun): Outcome {
  if (r.exitCode === 0 && !r.stdout.includes('permissionDecision') && r.stderr === '') return 'allow';
  if (r.exitCode === 2 && !r.stdout.includes('permissionDecision') && r.stderr.includes(BLOCK_PHRASE)) return 'registry-deny';
  return 'other';
}
function cursorOutcome(out: { output: Record<string, string> }): Outcome {
  if (out.output.permission === 'allow') return 'allow';
  if (out.output.permission === 'deny' && String(out.output.user_message ?? '').includes(BLOCK_PHRASE)) return 'registry-deny';
  return 'other';
}

// ── 旧版对照（0.16.45 固定提交）──────────────────────────────────────────────────────
function gitShow(rel: string): string {
  const r = spawnSync('git', ['show', `${LEGACY_REF}:${rel}`], { cwd: REPO_ROOT, encoding: 'utf-8', maxBuffer: 16 * 1024 * 1024 });
  expect(r.status, `固定提交 ${LEGACY_REF} 不可得或缺少 ${rel}：${r.stderr}`).toBe(0);
  return r.stdout;
}

function legacyClaudeGuard(): string {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  for (const name of ['guard-check', 'guard-post-check.cjs']) {
    writeFileSync(join(root, name), gitShow(`plugin/bin/${name}`), { mode: 0o755 });
  }
  return join(root, 'guard-check');
}

function legacyCursorRuntime(): { runtime: CursorRuntime; dir: string } {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  const src = gitShow('plugin-cursor/hooks/runtime.cjs');
  const patched = src.replace(/path\.basename\(path\.dirname\(__dirname\)\) === 'plugin-cursor'/, 'false');
  expect(patched, '旧版 runtime 的源码布局回落已屏蔽').not.toBe(src);
  const file = join(root, 'runtime-legacy.cjs');
  writeFileSync(file, patched);
  writeFileSync(join(root, 'openlogos-guard-post.cjs'), gitShow('plugin/bin/guard-post-check.cjs'));
  return { runtime: requireCjs(file) as CursorRuntime, dir: root };
}

describe('S09 已配置门禁登记表的 shell 文本识别按段判定 — Cursor 与两宿主一致性', () => {
  it('UT-S09-583: CU：Cursor darwin / win32 的最终结论', () => {
    const runtime = requireCjs(CURSOR_RUNTIME) as CursorRuntime;
    for (const platform of ['darwin', 'win32']) {
      const shell: ShellKind = platform === 'win32' ? 'powershell' : 'bash';
      for (const [stateLabel, setup] of STATES) {
        const root = registryRepo(GATED_REGISTRY);
        setup(root);
        const bytes = sha(join(root, REGISTRY_REL));
        for (const [group, v] of ALL_VECTORS.filter(([, x]) => x.shell === shell)) {
          const out = cursorShell(runtime, root, v.command, platform);
          const at = label(group, v, `CU ${platform} / ${stateLabel}`);
          if (group === 'V-READ') {
            expect(out.output.permission, `${at}\n${JSON.stringify(out.output)}`).toBe('allow');
          } else {
            expect(out.output.permission, `${at}\n${JSON.stringify(out.output)}`).toBe('deny');
            expect(out.output.user_message, at).toContain(BLOCK_PHRASE);
          }
        }
        expect(sha(join(root, REGISTRY_REL)), `${platform} / ${stateLabel}`).toBe(bytes);
      }
    }
    // 纯判定：Cursor 判定器对全部共用向量的结论与 guard-check 内嵌实现一致（code-r1 F1、F3）
    const verdictOf = (runtime as unknown as { gatedRegistrySegmentsVerdict: (c: string, p: string) => string }).gatedRegistrySegmentsVerdict;
    for (const [group, v] of ALL_VECTORS) {
      const expected = group === 'V-READ' ? 'miss' : group === 'V-WRITE' ? 'hit' : 'fallback';
      expect(verdictOf(v.command, platformOf(v.shell)), label(group, v, 'CU 纯判定')).toBe(expected);
    }
    expect(verdictOf(`Get-Content ${REGISTRY_REL} 2>$null`, 'win32'), 'PowerShell $null 为丢弃目标').toBe('miss');
    expect(verdictOf(`grep -n x ${REGISTRY_REL} 2>$null`, 'darwin'), 'Bash $null 为变量').toBe('fallback');
    expect(verdictOf(`Set-Content $null x; Get-Content ${REGISTRY_REL}`, 'win32'), '写类命令参数 $null（code-r2 F1）').toBe('fallback');
    expect(verdictOf(`grep -n "$(printf x)" ${REGISTRY_REL} 2>/dev/null`, 'darwin'), '只读替换（code-r2 F3）').toBe('miss');
    expect(verdictOf(`grep -n "$(env printf x)" ${REGISTRY_REL} 2>/dev/null`, 'darwin'), '替换内执行包装（code-r2 F3）').toBe('fallback');
  }, TIMEOUT);

  it('UT-S09-584: 两宿主同口径与未配置门禁不变', async () => {
    // 向量矩阵同步执行在 CI 上可超过 60 秒：每条向量之前让出事件循环，避免 vitest RPC（onTaskUpdate）超时
    const yieldLoop = () => new Promise(resolve => setImmediate(resolve));
    const runtime = requireCjs(CURSOR_RUNTIME) as CursorRuntime;
    // ① 已配置门禁：每条向量两宿主结论落在同一类
    for (const [stateLabel, setup] of STATES) {
      const root = registryRepo(GATED_REGISTRY);
      setup(root);
      for (const [group, v] of ALL_VECTORS) {
        await yieldLoop();
        const claude = claudeOutcome(claudeHook(root, v.shell, v.command));
        const cursor = cursorOutcome(cursorShell(runtime, root, v.command, platformOf(v.shell)));
        const expected: Outcome = group === 'V-READ' ? 'allow' : 'registry-deny';
        const at = label(group, v, `① ${stateLabel}`);
        expect(claude, `${at} Claude Code`).toBe(expected);
        expect(cursor, `${at} Cursor`).toBe(expected);
      }
    }

    // ② 未配置门禁：与 0.16.45 固定提交的整对实现相同
    const legacyGuard = legacyClaudeGuard();
    const legacy = legacyCursorRuntime();
    const root = registryRepo(UNGATED_REGISTRY);
    // 引擎来源核验（delta-r2 F4）：两侧都进入「引擎可用」模式，且各用各自的引擎
    expect(existsSync(join(root, '.cursor', 'hooks', 'openlogos-guard-post.cjs')), '夹具项目无 Cursor 托管引擎').toBe(false);
    expect(existsSync(join(legacy.dir, 'openlogos-guard-post.cjs')), '旧 runtime 同目录并置固定提交引擎').toBe(true);
    expect(existsSync(join(REPO_ROOT, 'plugin-cursor', 'hooks', 'openlogos-guard-post.cjs')), '当前 runtime 目录无同名引擎').toBe(false);
    expect(existsSync(join(REPO_ROOT, 'plugin', 'bin', 'guard-post-check.cjs')), '当前 runtime 命中本仓 plugin/bin 引擎').toBe(true);
    // 以真实入口 detectGuardMode 断言两侧实际进入引擎模式（加载模块、检查导出、取得 git 上下文均成功），
    // 且实际 enginePath 属于对应版本（code-r1 F4）；任一不成立即判失败，不继续比较最终决定。
    type GuardMode = { git: boolean; why?: string; enginePath?: string };
    const modeOf = (rt: CursorRuntime) => {
      const fn = (rt as unknown as { detectGuardMode?: (r: string) => GuardMode }).detectGuardMode;
      expect(typeof fn, 'runtime 导出 detectGuardMode').toBe('function');
      return fn!(root);
    };
    const legacyMode = modeOf(legacy.runtime);
    const currentMode = modeOf(runtime);
    expect(legacyMode.git, `旧 runtime 进入引擎模式：${legacyMode.why ?? ''}`).toBe(true);
    expect(currentMode.git, `当前 runtime 进入引擎模式：${currentMode.why ?? ''}`).toBe(true);
    expect(realpathSync(legacyMode.enginePath ?? ''), '旧 runtime 实际引擎来源').toBe(realpathSync(join(legacy.dir, 'openlogos-guard-post.cjs')));
    expect(realpathSync(currentMode.enginePath ?? ''), '当前 runtime 实际引擎来源').toBe(realpathSync(join(REPO_ROOT, 'plugin', 'bin', 'guard-post-check.cjs')));
    for (const [group, v] of ALL_VECTORS) {
      await yieldLoop();
      const at = label(group, v, '② 未配置门禁');
      const now = claudeHook(root, v.shell, v.command);
      const before = claudeHook(root, v.shell, v.command, legacyGuard);
      expect([now.exitCode, now.stdout], `${at} Claude Code`).toEqual([before.exitCode, before.stdout]);
      expect(now.stderr, at).not.toContain(BLOCK_PHRASE);
      const platform = platformOf(v.shell);
      const cNow = cursorShell(runtime, root, v.command, platform);
      const cBefore = cursorShell(legacy.runtime, root, v.command, platform);
      expect([cNow.exitCode, cNow.output.permission], `${at} Cursor`).toEqual([cBefore.exitCode, cBefore.output.permission]);
      expect(String(cNow.output.user_message ?? ''), at).not.toContain(BLOCK_PHRASE);
    }
  }, TIMEOUT);
});
