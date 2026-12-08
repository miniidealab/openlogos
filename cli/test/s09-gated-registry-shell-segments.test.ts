/**
 * guard-readonly-registry-access [code] 切片 1：Claude Code guard 对已配置门禁登记表的 shell 文本识别按段判定
 * （Team #30；功能规格 §2.126、修改后的 §2.95.5；spec/pretooluse-guard.md「保护范围变更的宿主原生审批（C14）」）。
 *
 * 覆盖 UT-S09-579、UT-S09-580、UT-S09-581、UT-S09-582、ST-S09-227，与
 * logos/resources/test/core-S09-test-cases.md「S09 已配置门禁登记表的 shell 文本识别按段判定测试」严格对齐。
 * - 模式 CB：分发源 plugin/bin/guard-check（同目录有事后检查引擎）；
 * - 模式 CN：只把 guard-check 复制到一次性目录（无引擎文件）；
 * - 模式 CP：tool_name=PowerShell。
 * 共用向量见 cli/test/fixtures/gated-registry-shell-vectors.ts（与 Cursor 用例共用）。全部用例只做 hook 判定，
 * 不执行被判定的写命令（ST-S09-227 只执行放行的只读命令），结束后比对登记表 SHA-256 不变。
 * 测试结果由全局 OpenLogos reporter（vitest.config.ts 注册）写入 logos/resources/verify/test-results.jsonl。
 */
import { describe, it, expect, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { makeTempRoot } from './helpers.js';
import { GUARD_SRC, REPO_ROOT, buildProject, cleanEnv } from './s09-guard-vcs-fixtures.js';
import {
  BLOCK_PHRASE, REGISTRY_REL, V_FALLBACK, V_READ, V_WRITE, type ShellKind, type ShellVector,
} from './fixtures/gated-registry-shell-vectors.js';

const TIMEOUT = 300_000;
const CLI = join(REPO_ROOT, 'cli', 'dist', 'index.js');
const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

const GATED_REGISTRY = [
  'schema_version: 1', 'environments:',
  '  - id: staging', '    name: Staging', '    tier: staging', '    deploy: {mode: script, script: deploy/run.sh}',
  '  - id: prod', '    name: Production', '    tier: prod', '    deploy: {mode: script, script: deploy/run.sh}',
  '    promote_from: staging', '    require_approval: true', '',
].join('\n');
/** 合法 YAML 转义键：解析为 require_approval，原文不含字段名字面量。 */
const ESCAPED_REGISTRY = [
  'schema_version: 1', 'environments:',
  '  - id: prod', '    name: Production', '    tier: prod', '    deploy: {mode: script, script: deploy/run.sh}',
  '    "require_\\u0061pproval": true', '',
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

/** 模式 CN：只含 guard-check、不含事后检查引擎的一次性目录。 */
function guardWithoutEngine(): string {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  const guard = join(root, 'guard-check');
  copyFileSync(GUARD_SRC, guard);
  expect(existsSync(join(root, 'guard-post-check.cjs')), '模式 CN 夹具不含引擎文件').toBe(false);
  return guard;
}

interface HookRun { exitCode: number; stdout: string; stderr: string }

function runHook(root: string, tool: 'Bash' | 'PowerShell', command: string, guard = GUARD_SRC, mode = 'default', extraEnv: Record<string, string> = {}): HookRun {
  const input = {
    session_id: 's09-grs', transcript_path: join(root, 't.jsonl'), cwd: root, hook_event_name: 'PreToolUse',
    tool_name: tool, tool_input: { command }, tool_use_id: 'toolu_grs', permission_mode: mode,
  };
  const r = spawnSync('bash', [guard], {
    input: JSON.stringify(input), cwd: root, encoding: 'utf-8', timeout: 60_000, env: cleanEnv({ CLAUDE_PROJECT_DIR: root, ...extraEnv }),
  });
  return { exitCode: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

const toolOf = (shell: ShellKind): 'Bash' | 'PowerShell' => (shell === 'powershell' ? 'PowerShell' : 'Bash');
const label = (v: ShellVector, extra: string) => `${extra} / ${v.shell}: ${JSON.stringify(v.command)}${v.note ? `（${v.note}）` : ''}`;

/** 「放行」的判定（delta-r1 F3）：exit 0、stdout 不含 permissionDecision、stderr 为空。 */
function expectAllowed(r: HookRun, at: string): void {
  expect(r.exitCode, `${at}\nstderr: ${r.stderr}`).toBe(0);
  expect(r.stdout, at).not.toContain('permissionDecision');
  expect(r.stderr, at).toBe('');
}

/** 拦截：exit 2、不返回 ask、原因来自登记表保护。 */
function expectRegistryBlocked(r: HookRun, at: string): void {
  expect(r.exitCode, `${at}\nstdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
  expect(r.stdout, at).not.toContain('permissionDecision');
  expect(r.stderr, at).toContain(BLOCK_PHRASE);
}

const STATES: Array<[string, (root: string) => void]> = [['无活跃提案', () => {}], ['有活跃提案', withProposal]];

/** 对一种模式跑 V-READ 与 V-WRITE 中适用该 shell 的向量，两种提案状态、两种登记表。 */
/** 每个「登记表 × 状态」组合之前让出事件循环：整组同步执行在 CI 上可超过 vitest 60 秒 RPC（onTaskUpdate）超时。 */
async function readWriteMatrix(shell: ShellKind, guard: string, modeLabel: string, registries: Array<[string, string]>, extraEnv: Record<string, string> = {}): Promise<void> {
  for (const [regLabel, registry] of registries) {
    for (const [stateLabel, setup] of STATES) {
      await new Promise(resolve => setImmediate(resolve));
      const root = registryRepo(registry);
      setup(root);
      const bytes = sha(join(root, REGISTRY_REL));
      for (const v of V_READ.filter(x => x.shell === shell)) {
        expectAllowed(runHook(root, toolOf(shell), v.command, guard, 'default', extraEnv), label(v, `${modeLabel} / ${regLabel} / ${stateLabel} / V-READ`));
      }
      for (const v of V_WRITE.filter(x => x.shell === shell)) {
        expectRegistryBlocked(runHook(root, toolOf(shell), v.command, guard, 'default', extraEnv), label(v, `${modeLabel} / ${regLabel} / ${stateLabel} / V-WRITE`));
      }
      expect(sha(join(root, REGISTRY_REL)), `${modeLabel} / ${regLabel} / ${stateLabel}`).toBe(bytes);
    }
  }
}

/**
 * 不含 node 的 PATH（code-r1 F2）：把当前 PATH 中除 node / nodejs 以外的可执行文件以符号链接放入一次性目录。
 * guard 在该 PATH 下以 detect_python 探测到的解释器执行同一判据的 Python 版本。
 */
function pathWithoutNode(fakeNodeExit?: number): string {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    let names: string[] = [];
    try { names = readdirSync(dir); } catch { continue; }
    for (const name of names) {
      if (name === 'node' || name === 'nodejs' || existsSync(join(root, name))) continue;
      try { symlinkSync(join(dir, name), join(root, name)); } catch { /* 同名项已存在 */ }
    }
  }
  const probe = (cmd: string) => spawnSync('bash', ['-c', cmd], { env: { PATH: root }, encoding: 'utf-8' }).status;
  if (fakeNodeExit !== undefined) {
    // 可定位但启动失败的 node（code-r2 F2）：在 PATH 中放一个以固定退出码失败的同名可执行文件
    writeFileSync(join(root, 'node'), `#!/bin/sh\nexit ${fakeNodeExit}\n`, { mode: 0o755 });
    expect(probe('command -v node'), 'PATH 中能找到 node').toBe(0);
    expect(probe('node -e 1'), `node 启动失败（退出码 ${fakeNodeExit}）`).toBe(fakeNodeExit);
  } else {
    expect(probe('command -v node'), '无 node 的 PATH 中不应找到 node').not.toBe(0);
  }
  expect(probe('python3 -c "import sys" || python -c "import sys"'), '无 node 的 PATH 中应有可用 Python').toBe(0);
  return root;
}

/** 从分发源 guard-check 取出内嵌判定脚本（JS / Python），直接对一条命令求 hit / miss / fallback（纯判定，code-r1 F1）。 */
function embeddedScript(kind: 'js' | 'py'): string {
  const marker = kind === 'js' ? 'GRS_JS' : 'GRS_PY';
  const fn = kind === 'js' ? '_gated_registry_segments_js' : '_gated_registry_segments_py';
  const src = readFileSync(GUARD_SRC, 'utf-8');
  const head = `${fn}() {\n  cat <<'${marker}'\n`;
  const start = src.indexOf(head);
  expect(start, `guard-check 内嵌 ${marker}`).toBeGreaterThanOrEqual(0);
  const end = src.indexOf(`\n${marker}\n`, start + head.length);
  expect(end, `guard-check 内嵌 ${marker} 结束标记`).toBeGreaterThan(start);
  return src.slice(start + head.length, end + 1);
}
function pureVerdict(kind: 'js' | 'py', shell: ShellKind, command: string): string {
  const [cmd, args] = kind === 'js' ? [process.execPath, ['-']] : ['python3', ['-']];
  const r = spawnSync(cmd, args, {
    input: embeddedScript(kind), encoding: 'utf-8', env: { ...process.env, OL_GRS_SHELL: shell, OL_GRS_CMD: command },
  });
  return r.stdout;
}
const EXPECTED: Array<[string, ShellVector[]]> = [['miss', V_READ], ['hit', V_WRITE], ['fallback', V_FALLBACK]];

const BOTH_REGISTRIES: Array<[string, string]> = [['已配置门禁', GATED_REGISTRY], ['合法 YAML 转义键', ESCAPED_REGISTRY]];

describe('S09 已配置门禁登记表的 shell 文本识别按段判定（guard-readonly-registry-access）', () => {
  it('UT-S09-579: CB：只读放行、写入拦截', async () => {
    expect(existsSync(join(REPO_ROOT, 'plugin', 'bin', 'guard-post-check.cjs')), '模式 CB 引擎可用').toBe(true);
    await readWriteMatrix('bash', GUARD_SRC, 'CB', BOTH_REGISTRIES);
  }, TIMEOUT);

  it('UT-S09-580: CN：引擎不可用时只靠文本识别', async () => {
    // 四段矩阵同步执行在 CI 上接近 60 秒：段间让出事件循环，避免 vitest RPC（onTaskUpdate）超时
    const yieldLoop = () => new Promise(resolve => setImmediate(resolve));
    const guard = guardWithoutEngine();
    await readWriteMatrix('bash', guard, 'CN', BOTH_REGISTRIES);
    await yieldLoop();
    // 引号拆开的目标路径只能由去引号文本识别（引擎不可用）
    const root = registryRepo(GATED_REGISTRY);
    expectRegistryBlocked(runHook(root, 'Bash', 'cp /tmp/new-environments.yaml logos/environments.y"a"ml', guard), 'CN 引号拆开的目标路径');
    // node 也不可用（code-r1 F2）：由 Python 版本执行同一判据，#30 原始只读查询最终放行、既有拦截保持
    await yieldLoop();
    const noNode = { PATH: pathWithoutNode() };
    await readWriteMatrix('bash', guard, 'CN 无 node', [['已配置门禁', GATED_REGISTRY]], noNode);
    await yieldLoop();
    // node 可定位但启动失败（退出码 126，code-r2 F2）：同样由 Python 版本判定，#30 原始查询最终放行
    const brokenNode = { PATH: pathWithoutNode(126) };
    await readWriteMatrix('bash', guard, 'CN node 启动失败', [['已配置门禁', GATED_REGISTRY]], brokenNode);
  }, TIMEOUT);

  it('UT-S09-581: CP：PowerShell 记号', async () => {
    await readWriteMatrix('powershell', GUARD_SRC, 'CP', [['已配置门禁', GATED_REGISTRY]]);
  }, TIMEOUT);

  it('UT-S09-582: 保守回退：Claude Code Bash 两种模式', () => {
    const cn = guardWithoutEngine();
    const root = registryRepo(GATED_REGISTRY);
    const bytes = sha(join(root, REGISTRY_REL));
    for (const v of V_FALLBACK.filter(x => x.shell === 'bash')) {
      const withEngine = runHook(root, 'Bash', v.command, GUARD_SRC);
      const withoutEngine = runHook(root, 'Bash', v.command, cn);
      expectRegistryBlocked(withEngine, label(v, 'CB / V-FALLBACK'));
      expectRegistryBlocked(withoutEngine, label(v, 'CN / V-FALLBACK'));
      expect([withoutEngine.exitCode, withoutEngine.stdout], label(v, 'CB 与 CN 结论相同'))
        .toEqual([withEngine.exitCode, withEngine.stdout]);
    }
    // 两条字面量查询在 CN 下按「放行」的判定成立（delta-r2 F2）
    for (const v of V_READ.filter(x => x.command.startsWith('grep -F'))) {
      expectAllowed(runHook(root, 'Bash', v.command, cn), label(v, 'CN / 字面量查询'));
    }
    // 无 node（Python 版本）下回退形态同样拒绝（code-r1 F2）
    const noNode = { PATH: pathWithoutNode() };
    for (const v of V_FALLBACK.filter(x => x.shell === 'bash')) {
      expectRegistryBlocked(runHook(root, 'Bash', v.command, cn, 'default', noNode), label(v, 'CN 无 node / V-FALLBACK'));
    }
    expect(sha(join(root, REGISTRY_REL))).toBe(bytes);
    // 纯判定：JS 与 Python 两份内嵌实现对全部共用向量给出相同结论（code-r1 F1：$null 只在 PowerShell 中是丢弃目标）
    for (const [expected, vectors] of EXPECTED) {
      for (const v of vectors) {
        for (const kind of ['js', 'py'] as const) {
          expect(pureVerdict(kind, v.shell, v.command), label(v, `纯判定 ${kind}`)).toBe(expected);
        }
      }
    }
    for (const kind of ['js', 'py'] as const) {
      expect(pureVerdict(kind, 'powershell', `Get-Content ${REGISTRY_REL} 2>$null`), `${kind} PowerShell $null 为丢弃目标`).toBe('miss');
      expect(pureVerdict(kind, 'bash', `grep -n x ${REGISTRY_REL} 2>$null`), `${kind} Bash $null 为变量`).toBe('fallback');
      // $null 例外只用于重定向目标，写类命令的普通参数不适用（code-r2 F1）
      expect(pureVerdict(kind, 'powershell', `Set-Content $null x; Get-Content ${REGISTRY_REL}`), `${kind} 写类命令参数 $null`).toBe('fallback');
      // 命令替换：可证明只读的替换放行，内部有执行包装时回退（code-r2 F3）
      expect(pureVerdict(kind, 'bash', `grep -n "$(printf x)" ${REGISTRY_REL} 2>/dev/null`), `${kind} 只读替换`).toBe('miss');
      expect(pureVerdict(kind, 'bash', `grep -n "$(env printf x)" ${REGISTRY_REL} 2>/dev/null`), `${kind} 替换内执行包装`).toBe('fallback');
      expect(pureVerdict(kind, 'bash', 'grep -n \x60printf x\x60 ' + REGISTRY_REL + ' 2>/dev/null'), `${kind} 反引号只读替换`).toBe('miss');
      expect(pureVerdict(kind, 'bash', 'grep -n \x60env printf x\x60 ' + REGISTRY_REL + ' 2>/dev/null'), `${kind} 反引号替换内执行包装`).toBe('fallback');
    }
  }, TIMEOUT);
});

describe('S09 已配置门禁登记表的 shell 文本识别按段判定 — 场景', () => {
  it('ST-S09-227: 端到端：#30 原始误拦命令放行，写入仍拦截', () => {
    const { root, cleanup } = makeTempRoot();
    cleanups.push(cleanup);
    expect(spawnSync('git', ['init', '-q'], { cwd: root, env: cleanEnv() }).status).toBe(0);
    const run = (args: string[]) => spawnSync('node', [CLI, ...args], { cwd: root, encoding: 'utf-8', env: cleanEnv(), timeout: 120_000 });
    const init = run(['init', 'grs', '--locale', 'zh', '--ai-tool', 'claude-code']);
    expect(init.status, init.stderr).toBe(0);
    const sync = run(['sync']);
    expect(sync.status, sync.stderr).toBe(0);
    const managed = join(root, '.claude', 'openlogos', 'bin', 'guard-check');
    expect(sha(managed), 'sync 部署的托管 guard 与分发源同字节').toBe(sha(GUARD_SRC));
    writeFileSync(join(root, REGISTRY_REL), [
      'schema_version: 1', 'proposal_default_env: test', 'environments:',
      '  - id: test', '    name: Test', '    tier: test', '    deploy: {mode: script, script: scripts/deploy.sh}',
      '    require_release_pass: true', '',
    ].join('\n'));
    for (const args of [['add', '-A'], ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'init']]) {
      expect(spawnSync('git', args, { cwd: root, env: cleanEnv() }).status, args.join(' ')).toBe(0);
    }
    withProposal(root);
    const bytes = sha(join(root, REGISTRY_REL));

    // ① #30 原始命令：判定放行，再实际执行
    const original = `grep -n proposal_default_env ${REGISTRY_REL} 2>/dev/null`;
    expectAllowed(runHook(root, 'Bash', original, managed), `① ${original}`);
    const executed = spawnSync('bash', ['-c', original], { cwd: root, encoding: 'utf-8', env: cleanEnv() });
    expect(executed.status).toBe(0);
    expect(executed.stdout).toContain('proposal_default_env: test');
    // ② 另一段含 2>&1 的复合命令
    const compound = `openlogos env show test 2>&1 | head -3; grep -n proposal_default_env ${REGISTRY_REL}`;
    expectAllowed(runHook(root, 'Bash', compound, managed), `② ${compound}`);
    // ③ 写入登记表仍拒绝
    for (const cmd of [`printf x >| ${REGISTRY_REL}`, `sed -i '' 's/true/false/' ${REGISTRY_REL}`]) {
      expectRegistryBlocked(runHook(root, 'Bash', cmd, managed), `③ ${cmd}`);
    }
    expect(sha(join(root, REGISTRY_REL)), '全程登记表字节不变').toBe(bytes);
  }, TIMEOUT);
});
