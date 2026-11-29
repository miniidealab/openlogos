/**
 * S09 分层验收开关命令受限（layered-status-enable，切片 3）。
 *
 * 覆盖 UT-S09-507～UT-S09-517 与 ST-S13-73，对应场景「S09 分层验收开关命令受限」Step 1～10、EX-9.37～EX-9.45，
 * 功能规格 §2.113.8、§2.113.8A，spec/pretooluse-guard.md「分层验收开关命令受限（layered-status-enable）」，spec/cursor-plugin.md §8。
 * guard 判定以真实 plugin/bin/guard-check 与构造的 PreToolUse 输入执行；Cursor、qoder、workbuddy、zcode 以分发源 runtime 的函数层调用判定
 * （与既有 approve、accept 受限命令用例同一夹具形态）。UT-S09 用例只调用 guard 入口与适配层，不执行真实的开关命令。
 * ST-S13-73 执行真实的 sync、layered 与项目内部署的 guard：旧版 guard 替身只用来复现升级前的状态。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTempRoot, scaffoldProject } from './helpers.js';
import { CONFIG, SYNC_STAMP, createLp, layered, mark, put, read, readConfig, syncProject } from './layered-switch-fixture.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const GUARD = resolve(HERE, '../../plugin/bin/guard-check');
const require = createRequire(import.meta.url);
const cursor = require(resolve(HERE, '../../plugin-cursor/hooks/runtime.cjs')) as {
  decideShell(root: string, command: string, platform?: string, opts?: Record<string, unknown>): { decision: string; reason?: string; userMessage?: string };
};
type Decide = { decideGuard(root: string, event: Record<string, unknown>): { decision: string; reason: string } };
const hosts: Record<string, Decide> = {
  qoder: require(resolve(HERE, '../../plugin-qoder/hooks/runtime.cjs')),
  workbuddy: require(resolve(HERE, '../../plugin-workbuddy/hooks/runtime.cjs')),
  zcode: require(resolve(HERE, '../../plugin-zcode/runtime/hook-runtime.js')),
};
const ENABLE = 'openlogos layered enable';
const DISABLE = 'openlogos layered disable';
const ENABLE_TEXT = '该命令会开启分层验收（提案级验收将只执行本提案、受影响与主链路用例）';
const DISABLE_TEXT = '该命令会关闭分层验收（提案级验收将恢复为项目原有的验收范围）';
const ACCEPT = 'openlogos accept --env prod --deploy d1 --case ST-S01-05 --result pass';
const TIMEOUT = 120_000;

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

function cleanEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('OPENLOGOS_') || k === 'CLAUDE_PROJECT_DIR') delete env[k];
  return { ...env, ...extra };
}

/** 项目（缺省 launched、git 仓库）；proposal 为 true 时带活跃提案；git 为 false 时不建仓库（非 git 回落）。 */
function project(opts: { lifecycle?: 'launched' | 'initial'; proposal?: boolean; git?: boolean } = {}): string {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  scaffoldProject(root, { locale: 'zh' });
  writeFileSync(join(root, 'logos/logos-project.yaml'), `project:\n  name: g\nmodules:\n  - id: core\n    name: Core\n    lifecycle: ${opts.lifecycle ?? 'launched'}\n`);
  if (opts.proposal) {
    mkdirSync(join(root, 'logos/changes/ship-it'), { recursive: true });
    writeFileSync(join(root, 'logos/changes/ship-it/proposal.md'), '# 变更提案：ship-it\n');
    writeFileSync(join(root, 'logos/.openlogos-guard'), JSON.stringify({ activeChange: 'ship-it', module: 'core' }));
  }
  if (opts.git !== false) {
    const git = (args: string[]) => spawnSync('git', args, { cwd: root, encoding: 'utf-8' });
    git(['init', '-q']); git(['config', 'user.name', 't']); git(['config', 'user.email', 't@example.invalid']);
    git(['add', '-A']); git(['commit', '-qm', 'init']);
  }
  return root;
}

function runGuard(guard: string, root: string, command: string, mode?: string) {
  const input: Record<string, unknown> = {
    session_id: 's09-layered', transcript_path: join(root, 't.jsonl'), cwd: root, hook_event_name: 'PreToolUse',
    tool_name: 'Bash', tool_input: { command }, tool_use_id: 'toolu_layered',
  };
  if (mode !== undefined) input.permission_mode = mode;
  const r = spawnSync('bash', [guard], { input: JSON.stringify(input), cwd: root, encoding: 'utf-8', timeout: 30_000, env: cleanEnv({ CLAUDE_PROJECT_DIR: root }) });
  return { exitCode: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}
const bash = (root: string, command: string, mode?: string) => runGuard(GUARD, root, command, mode);

function askReason(r: ReturnType<typeof bash>, label: string): string {
  expect(r.exitCode, label).toBe(0);
  const out = JSON.parse(r.stdout.trim());
  expect(out.hookSpecificOutput.permissionDecision, label).toBe('ask');
  return out.hookSpecificOutput.permissionDecisionReason as string;
}
function expectAsk(r: ReturnType<typeof bash>, cmd: string, needle: string): void {
  const reason = askReason(r, cmd);
  expect(reason, cmd).toContain(needle);
  expect(reason, cmd).toContain(cmd);
}
function expectNotRestricted(r: ReturnType<typeof bash>, label: string): void {
  expect(r.exitCode, label).toBe(0);
  expect(r.stdout, label).not.toContain('permissionDecision');
  expect(r.stdout + r.stderr, label).not.toContain('分层验收');
}

describe('S09 分层验收开关命令受限 — Claude Code', () => {
  it('UT-S09-507: 独立形态交宿主审批，提示按类别', () => {
    const root = project();
    for (const mode of ['default', 'acceptEdits']) {
      for (const [cmd, text] of [[ENABLE, ENABLE_TEXT], [DISABLE, DISABLE_TEXT]] as const) {
        for (const full of [cmd, `cd ${root} && ${cmd}`]) expectAsk(bash(root, full, mode), full, text);
      }
    }
    // 关闭的提示不承诺全量
    expect(askReason(bash(root, DISABLE, 'default'), DISABLE)).not.toContain('全量');
  }, TIMEOUT);

  it('UT-S09-508: 其他权限模式阻断', () => {
    const root = project();
    for (const mode of ['bypassPermissions', 'dontAsk', 'auto', 'plan', undefined, 'weird-mode']) {
      for (const cmd of [ENABLE, DISABLE]) {
        const r = bash(root, cmd, mode);
        const label = `${String(mode)} ${cmd}`;
        expect(r.exitCode, label).toBe(2);
        expect(r.stdout, label).not.toContain('permissionDecision');
        expect(r.stderr, label).toContain('宿主不会弹出确认');
        expect(r.stderr, label).toContain(`! ${cmd}`);
        expect(r.stderr, label).toContain('切换到默认权限模式后重试');
        expect(r.stderr, label).toContain('不要用对话中的口头同意替代');
      }
    }
  }, TIMEOUT);

  it('UT-S09-509: 复合与内嵌形态阻断', () => {
    const root = project();
    for (const cmd of [`${ENABLE} && openlogos verify`, `openlogos layered status; ${DISABLE}`, `bash -c "${ENABLE}"`, `eval '${DISABLE}'`]) {
      const r = bash(root, cmd, 'default');
      expect(r.exitCode, cmd).toBe(2);
      expect(r.stdout, cmd).not.toContain('permissionDecision');
      expect(r.stderr, cmd).toContain('分层验收开关命令必须单独执行');
      expect(r.stderr, cmd).toContain('请拆成单独的调用后重试');
    }
  }, TIMEOUT);

  it('UT-S09-510: 任何参数形态都受限', () => {
    const root = project();
    for (const [cmd, text] of [
      [`${ENABLE} --help`, ENABLE_TEXT], [`${ENABLE} --format json`, ENABLE_TEXT], [`${DISABLE} --format json`, DISABLE_TEXT],
    ] as const) {
      expectAsk(bash(root, cmd, 'default'), cmd, text);
      expect(bash(root, cmd, 'bypassPermissions').exitCode, cmd).toBe(2);
    }
  }, TIMEOUT);

  it('UT-S09-511: 生命周期与提案状态不影响结论', () => {
    const arms: Array<[string, string]> = [
      ['initial', project({ lifecycle: 'initial' })],
      ['launched 无活跃提案', project()],
      ['launched 有活跃提案', project({ proposal: true })],
      ['非 git 回落', project({ git: false })],
    ];
    const reasons = arms.map(([label, root]) => askReason(bash(root, ENABLE, 'default'), label));
    for (const reason of reasons) {
      expect(reason).toContain(ENABLE_TEXT);
      expect(reason).toBe(reasons[0]);
    }
  }, TIMEOUT);

  it('UT-S09-512: status 与无子命令不受限', () => {
    const root = project();
    for (const mode of ['default', 'bypassPermissions']) {
      for (const cmd of ['openlogos layered status', 'openlogos layered status --format json', 'openlogos layered', 'openlogos layered foo']) {
        expectNotRestricted(bash(root, cmd, mode), `${mode} ${cmd}`);
      }
    }
  }, TIMEOUT);

  it('UT-S09-513: 既有受限类别的结论与提示不变', () => {
    const root = project();
    const asks: Array<[string, string]> = [
      ['openlogos ignore add dist/', '该命令会改变 guard 的保护范围'],
      ['openlogos exempt add docs/', '该命令会改变 guard 的保护范围'],
      ['openlogos approve --env prod', '该命令会写入部署审批'],
      ['openlogos deploy --env prod --force-promote', '该命令会越过晋级检查'],
      [ACCEPT, '该命令会记录人工验收结果'],
    ];
    for (const [cmd, text] of asks) {
      const reason = askReason(bash(root, cmd, 'default'), cmd);
      expect(reason, cmd).toContain(text);
      expect(reason, cmd).not.toContain('分层验收');
    }
    for (const cmd of ['openlogos ignore list', 'openlogos deploy --env test']) {
      const r = bash(root, cmd, 'default');
      expect(r.stdout, cmd).not.toContain('permissionDecision');
      expect(r.stdout + r.stderr, cmd).not.toContain('分层验收');
    }
  }, TIMEOUT);
});

describe('S09 分层验收开关命令受限 — Cursor 与不能审批的宿主', () => {
  it('UT-S09-514: Cursor 同口径', () => {
    const root = project();
    for (const [cmd, text] of [[ENABLE, ENABLE_TEXT], [DISABLE, DISABLE_TEXT], [`cd ${root} && ${ENABLE}`, ENABLE_TEXT]] as const) {
      const d = cursor.decideShell(root, cmd, 'darwin');
      expect(d.decision, cmd).toBe('ask');
      expect(d.userMessage, cmd).toContain(text);
      expect(d.userMessage, cmd).toContain(cmd);
      // 实测不能保证弹出审批的模式收紧为 deny
      expect(cursor.decideShell(root, cmd, 'darwin', { askPolicy: 'deny' }).decision, cmd).toBe('deny');
    }
    for (const cmd of [`${ENABLE} && openlogos verify`, `bash -c "${DISABLE}"`]) {
      const d = cursor.decideShell(root, cmd, 'darwin');
      expect(d.decision, cmd).toBe('deny');
      expect(d.reason, cmd).toContain('分层验收开关命令必须单独执行');
    }
    const st = cursor.decideShell(root, 'openlogos layered status', 'darwin');
    expect(st.decision).not.toBe('ask');
    expect(st.decision).not.toBe('deny');
    const ignore = cursor.decideShell(root, 'openlogos ignore add dist/', 'darwin');
    expect(ignore.decision).toBe('ask');
    expect(ignore.userMessage).toContain('保护范围');
    expect(ignore.userMessage).not.toContain('分层验收');
  }, TIMEOUT);

  for (const [id, host] of [['UT-S09-515', 'qoder'], ['UT-S09-516', 'workbuddy'], ['UT-S09-517', 'zcode']] as const) {
    it(`${id}: ${host} 适配层在任何提前放行之前拒绝`, () => {
      const decide = (root: string, toolName: string, command: string) => {
        const toolInput = toolName === 'execute_command' ? { cmd: command } : { command };
        return hosts[host].decideGuard(root, { hookEventName: 'PreToolUse', toolName, toolInput, cwd: root });
      };
      const tools = host === 'qoder' ? ['Bash'] : ['Bash', 'execute_command'];
      const arms: Array<[string, string]> = [
        ['launched 无活跃提案', project()],
        ['launched 有活跃提案', project({ proposal: true })],
        ['initial', project({ lifecycle: 'initial' })],
      ];
      for (const [label, root] of arms) {
        const configBefore = readFileSync(join(root, 'logos/logos.config.json'), 'utf8');
        for (const toolName of tools) {
          // 评审 code-r1 F1：受限调用在组合的首、尾，分隔符两侧有无空白，都须在提前放行之前被识别
          const commands = [
            ENABLE, `${DISABLE} --format json`, `openlogos layered status && ${ENABLE}`, `bash -c "${DISABLE}"`,
            `${ENABLE}; ls`, `${ENABLE};ls`, `${ENABLE} && ls`, `${ENABLE}&&ls`, `${DISABLE} || true`, `${DISABLE}|cat`,
            `ls;${DISABLE}`, `ls&&${ENABLE}`, `(${ENABLE})`, `${DISABLE}>out.txt`, 'openlogos layered --format json enable',
          ];
          for (const command of commands) {
            const d = decide(root, toolName, command);
            const where = `${host} ${label} ${toolName} ${command}`;
            expect(d.decision, where).toBe('deny');
            expect(d.reason, where).toContain('本宿主无法保证原生审批');
            expect(d.reason, where).toContain('请在终端执行');
            expect(d.reason, where).not.toContain('initial 生命周期不启用变更硬门禁');
          }
          // layered status 不被这条规则拒绝（单独调用，或与其他只读命令组合）
          for (const readOnly of ['openlogos layered status', 'openlogos layered status; ls', 'ls&&openlogos layered status --format json', 'openlogos layered']) {
            const st = decide(root, toolName, readOnly);
            expect(st.reason, `${host} ${label} ${toolName} ${readOnly}`).not.toContain('分层验收开关');
            if (label === 'initial') expect(st.decision, `${host} initial ${readOnly}`).toBe('allow');
          }
          // 人工验收记录命令的拒绝不变
          const acc = decide(root, toolName, ACCEPT);
          expect(acc.decision, `${host} ${label} accept`).toBe('deny');
          expect(acc.reason, `${host} ${label} accept`).toContain('人工验收结果只能由人记录');
        }
        expect(readFileSync(join(root, 'logos/logos.config.json'), 'utf8'), label).toBe(configBefore);
      }
    }, TIMEOUT);
  }
});

describe('S13 分层验收的开启与自检 — 存量项目升级', () => {
  it('ST-S13-73: 存量项目升级：sync 之前拒绝写入，sync 之后经审批路径执行', () => {
    const root = createLp();
    cleanups.push(() => rmSync(root, { recursive: true, force: true }));
    const deployed = join(root, '.claude/openlogos/bin/guard-check');
    // 夹具「旧项目」：项目内的 guard 换成不认识 layered 命令的旧版替身（对任何 Bash 调用都放行），同步戳改为旧值
    writeFileSync(deployed, '#!/usr/bin/env bash\n# 升级前版本的替身：不认识 openlogos layered 命令\ncat >/dev/null\nexit 0\n');
    chmodSync(deployed, 0o755);
    const stamp = JSON.parse(read(root, SYNC_STAMP));
    stamp.managedAssetsHash = '0'.repeat(64);
    put(root, SYNC_STAMP, `${JSON.stringify(stamp, null, 2)}\n`);

    // ① 旧替身放行，没有 ask（复现缺口的前提）
    const old = runGuard(deployed, root, ENABLE, 'default');
    expect(old.exitCode).toBe(0);
    expect(old.stdout).not.toContain('permissionDecision');
    // ② status 报告不具备开关保护
    const st = layered(root, 'status');
    expect(st.status, st.stderr).toBe(0);
    expect(st.data.managed_assets).toMatchObject({ ok: false, reason: 'stamp_stale', sync_stamp: 'stale' });
    // ③ enable 拒绝写入
    const before = mark(root);
    const refused = layered(root, 'enable');
    expect(refused.status).toBe(1);
    expect(refused.error.code).toBe('LAYERED_SYNC_REQUIRED');
    expect(refused.error.details.reason).toBe('stamp_stale');
    expect(refused.error.details.paths).toEqual(st.data.managed_assets.paths);
    const after = mark(root);
    expect(after.sha).toBe(before.sha);
    expect(after.mtimeMs).toBe(before.mtimeMs);
    // ④ sync 之后项目内的 guard 与随包副本逐字节一致
    syncProject(root);
    expect(readFileSync(deployed).equals(readFileSync(GUARD))).toBe(true);
    // ⑤ 同一 hook 输入经随包部署的真实 guard 返回 ask
    expectAsk(runGuard(deployed, root, ENABLE, 'default'), ENABLE, ENABLE_TEXT);
    // ⑥ enable 成功，只有 verify.layered.enabled 变为 true
    const configBefore = readConfig(root);
    const en = layered(root, 'enable');
    expect(en.status, en.stderr).toBe(0);
    expect(en.data.changed).toBe(true);
    const expected = JSON.parse(JSON.stringify(configBefore));
    expected.verify.layered = { ...(expected.verify.layered ?? {}), enabled: true };
    expect(readConfig(root)).toEqual(expected);
    expect(read(root, CONFIG)).toContain('"enabled": true');
  }, 240_000);
});
