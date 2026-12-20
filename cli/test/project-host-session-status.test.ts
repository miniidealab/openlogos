import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import {
  existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync,
  symlinkSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { collectHostGuards, evaluateHostGuard, hostGuardLines, MEASURED_HOST_CAPABILITIES } from '../src/lib/host-guard-status.js';

// 每个顶层用例对应一条规格，由项目的 OpenLogos reporter 逐项写入 test-results.jsonl。
const cli = fileURLToPath(new URL('../dist/index.js', import.meta.url));
const load = createRequire(import.meta.url);
const hosts = ['antigravity', 'pi'] as const;
type Host = typeof hosts[number];
const entry = { antigravity: '.agents/openlogos/antigravity.cjs', pi: '.pi/extensions/openlogos.ts' };
const run = 'a123456789abcdef'.repeat(2);
const other = 'b'.repeat(32);
const launch = (id: string) => vi.stubEnv('OPENLOGOS_GUARD_RUN_ID', id);
const conversation = '会话-私密标识-2468';
const toolId = '私有调用-测试标识';
const hooks = '.agents/hooks.json';
const settings = '.pi/settings.json';
const config = 'logos/logos.config.json';
const runtime = 'logos/.openlogos-runtime/host-guards';
let base: string;
let root: string;
const read = (name: string) => readFileSync(name, 'utf8');
const json = (name: string) => JSON.parse(read(name));
const put = (name: string, value: object | string) => writeFileSync(name, typeof value === 'string' ? value : JSON.stringify(value));
const ledger = (dir = root) => load(join(dir, '.agents/openlogos/evidence.cjs'));
const fileOf = (key: { launch: string; session: string }, dir = root) => join(dir, runtime, key.launch, key.session + '.json');
const view = (dir = root) => collectHostGuards(dir, [...hosts])!;
const status = (dir = root, format = 'json') => spawnSync(process.execPath, [cli, 'status', '--format', format], {
  cwd: dir, encoding: 'utf8', timeout: 15_000,
});
function envelope(dir = root) {
  const result = status(dir);
  expect(result.status, result.stderr).toBe(0);
  return JSON.parse(result.stdout);
}
function install(dir = root) {
  mkdirSync(dir, { recursive: true });
  for (const host of hosts) {
    const result = spawnSync(process.execPath, [cli, 'init', '示例', '--locale', 'zh', '--ai-tool', host],
      { cwd: dir, encoding: 'utf8', timeout: 20_000 });
    expect(result.status, result.stderr).toBe(0);
  }
}
beforeEach(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), 'OpenLogos 会话 ')));
  root = join(base, '项目一');
  vi.stubEnv('OPENLOGOS_DISABLE_CODEX_PERSONAL_SYNC', '1');
  vi.stubEnv('OPENLOGOS_SKIP_CODEX_PLUGIN_INSTALL', '1');
  launch(run);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(base, { recursive: true, force: true });
});

function input(name?: string, args: object = { path: 'README.md' }) {
  return JSON.stringify({
    cwd: root, workspacePaths: [root], conversationId: conversation,
    hookEventName: name ? 'PreToolUse' : 'SessionStart',
    toolCall: name ? { name, args, id: toolId } : undefined,
  });
}
function agy(name?: string, args?: object) {
  const child = spawnSync(process.execPath, [join(root, entry.antigravity)], {
    cwd: root, input: input(name, args), encoding: 'utf8', timeout: 9000,
  });
  expect(child.status, child.stderr).toBe(0);
  return JSON.parse(child.stdout);
}
function concurrent(raw: string) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(process.execPath, [join(root, entry.antigravity)], { cwd: root, timeout: 9000 });
    let out = '';
    child.stdout.on('data', chunk => { out += chunk; });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve(out) : reject(new Error('入口退出异常')));
    child.stdin.end(raw);
  });
}
async function piSession() {
  const mod = await import(/* @vite-ignore */ pathToFileURL(join(root, entry.pi)).href);
  const callbacks = new Map<string, (...args: any[]) => any>();
  mod.default({ on: (name: string, cb: (...args: any[]) => any) => callbacks.set(name, cb) });
  const ctx = { cwd: root, mode: 'tui', sessionManager: { getSessionId: () => conversation }, hasUI: false };
  const fire = (name: string, event = {}, context = ctx) => callbacks.get(name)!(event, context);
  const tool = (toolName: string, input: object) => fire('tool_call', { toolName, input, toolCallId: toolId });
  await fire('session_start');
  return { fire, tool, ctx };
}

it('UT-S11-122 分离静态安装、授信和加载，安装异常优先于会话证据', () => {
  install();
  const original = json(join(root, hooks));
  for (const host of hosts) {
    const assert = (installation: string, session: string, reason: string) =>
      expect(view()[host]).toEqual({ installation, session, reason, unattended_ready: false });
    assert('current', 'unknown', 'not_observed');
    ledger().begin(host, conversation, 'tui');
    assert('current', 'loaded', 'awaiting_check');
    for (const bad of ['', run.toUpperCase(), run.slice(1), run + 'a']) {
      launch(bad);
      assert('current', 'unknown', 'not_observed');
    }
    launch(run);
    const script = join(root, entry[host]);
    const saved = read(script);
    put(script, saved + '\nthrow new Error("不应由查询加载");\n');
    assert('drift', 'unknown', 'asset_drift');
    const cfg = join(root, host === 'pi' ? settings : hooks);
    if (host === 'antigravity') {
      const changed = structuredClone(original);
      changed.openlogos.PreToolUse[0].enabled = false;
      changed.openlogos.PreToolUse[0].hooks[0].timeout++;
      put(cfg, changed);
      assert('disabled', 'unknown', 'host_disabled');
      put(cfg, '{"openlogos":{},"openlogos":' + JSON.stringify(original.openlogos) + '}');
      assert('invalid', 'unknown', 'install_invalid');
    } else {
      put(cfg, { enableProjectExtensions: 'false' });
      assert('invalid', 'unknown', 'install_invalid');
    }
    put(cfg, host === 'pi' ? { noExtensions: true } : { openlogos: { ...original.openlogos, enabled: false } });
    assert('disabled', 'unknown', 'host_disabled');
    unlinkSync(script);
    assert('missing', 'unknown', 'asset_missing');
    put(cfg, '{');
    assert('invalid', 'unknown', 'install_invalid');
    put(script, saved);
    if (host === 'pi') unlinkSync(cfg);
    else put(cfg, original);
    assert('current', 'loaded', 'awaiting_check');
  }
}, 30_000);

it('UT-S11-123 失效边界、重载、迟到回调和故障恢复', () => {
  install();
  const store = ledger();
  for (const host of hosts) {
    const first = store.begin(host, conversation, 'tui', '版本一');
    const r = store.finish(first, 'check');
    const inspect = (now?: number) => evaluateHostGuard(host, 'current', store.observe(root, host, run, now));
    expect(inspect(r.checked + 59_000).session).toBe('checked');
    expect(inspect(r.checked + 60_000)).toMatchObject({ session: 'expired', reason: 'evidence_expired', unattended_ready: false });
    expect(inspect(r.loaded - 1).reason).toBe('evidence_invalid');
    const next = store.begin(host, conversation, 'tui', '版本二');
    expect(next.generation).not.toBe(first.generation);
    for (const event of ['check', 'fault', 'close']) expect(store.finish(first, event)).toBeUndefined();
    expect(inspect().reason).toBe('awaiting_check');
    store.finish(next, 'fault');
    store.finish(next, 'check');
    expect(inspect()).toMatchObject({ session: 'error', reason: 'guard_error', unattended_ready: false });
    const restarted = store.begin(host, conversation, 'tui');
    expect(inspect().session).toBe('loaded');
    store.finish(restarted, 'check');
    expect(inspect().session).toBe('checked');
    store.finish(restarted, 'close');
    expect(store.finish(restarted, 'check')).toBeUndefined();
    expect(inspect().reason).toBe('not_observed');
  }
}, 30_000);

it('UT-S11-124 只有受控夹具中版本和模式均通过实测的守卫可以就绪', () => {
  const measured = { host: 'pi' as const, version: 'v1', mode: 'tui', failClosed: true, finalInput: true };
  const checked = { kind: 'checked' as const, version: 'v1', mode: 'tui' };
  const probe = (profile = measured, event = checked) => evaluateHostGuard('pi', 'current', event, [profile]);
  for (const flag of ['failClosed', 'finalInput']) {
    expect(probe({ ...measured, [flag]: false })).toMatchObject({ reason: 'partial_guard', unattended_ready: false });
  }
  expect(evaluateHostGuard('antigravity', 'current', { ...checked, mode: 'project-hook' },
    [{ ...measured, host: 'antigravity', mode: 'project-hook', failClosed: false }]).reason).toBe('partial_guard');
  expect(evaluateHostGuard('antigravity', 'current', { ...checked, mode: 'project-hook' },
    [{ ...measured, host: 'antigravity', mode: 'project-hook' }])).toEqual({
    installation: 'current', session: 'checked', reason: 'ready', unattended_ready: true,
  });
  for (const event of [{ ...checked, version: 'v2' }, { ...checked, mode: 'rpc' }, { ...checked, mode: 'unknown' }]) {
    expect(probe(measured, event)).toMatchObject({ reason: 'capability_unverified', unattended_ready: false });
  }
  expect(probe()).toEqual({ installation: 'current', session: 'checked', reason: 'ready', unattended_ready: true });
  expect(evaluateHostGuard('pi', 'current', checked).reason).toBe('capability_unverified');
});

it('UT-S11-125 实测白名单命中 antigravity@1.6.1 与 pi@1.10.0 返回 ready 且故障态仍硬阻断', () => {
  const sha = (v: string) => createHash('sha256').update(v).digest('hex');
  expect(MEASURED_HOST_CAPABILITIES.length).toBeGreaterThanOrEqual(5);

  for (const version of ['1.6.1', sha('1.6.1')]) {
    expect(evaluateHostGuard('antigravity', 'current', { kind: 'checked', version, mode: 'project-hook' })).toEqual({
      installation: 'current', session: 'checked', reason: 'ready', unattended_ready: true,
    });
  }
  for (const mode of ['tui', 'rpc', 'print', 'json'] as const) {
    for (const version of ['1.10.0', sha('1.10.0')]) {
      expect(evaluateHostGuard('pi', 'current', { kind: 'checked', version, mode })).toEqual({
        installation: 'current', session: 'checked', reason: 'ready', unattended_ready: true,
      });
    }
  }
  expect(evaluateHostGuard('antigravity', 'current', { kind: 'checked', version: '0.0.1', mode: 'project-hook' }))
    .toMatchObject({ reason: 'capability_unverified', unattended_ready: false });
  expect(evaluateHostGuard('pi', 'current', { kind: 'checked', version: '1.10.0', mode: 'unknown' }))
    .toMatchObject({ reason: 'capability_unverified', unattended_ready: false });
  for (const inst of ['invalid', 'missing', 'disabled', 'drift'] as const) {
    expect(evaluateHostGuard('antigravity', inst, { kind: 'checked', version: '1.6.1', mode: 'project-hook' }).unattended_ready).toBe(false);
  }
  for (const kind of ['fault', 'expired', 'mismatch', 'invalid'] as const) {
    expect(evaluateHostGuard('pi', 'current', { kind }).unattended_ready).toBe(false);
  }
});

it('UT-S11-126 文本输出清晰区分「故障阻断」「运行观测中」与「已就绪」', () => {
  const faultLinesZh = hostGuardLines({
    antigravity: { installation: 'drift', session: 'unknown', reason: 'asset_drift', unattended_ready: false },
    pi: { installation: 'current', session: 'error', reason: 'guard_error', unattended_ready: false },
  }, 'zh').join('\n');
  expect(faultLinesZh).toContain('故障阻断');
  expect(faultLinesZh).toContain('不可无人值守');

  const obsLinesZh = hostGuardLines({
    antigravity: { installation: 'current', session: 'checked', reason: 'capability_unverified', unattended_ready: false },
    pi: { installation: 'current', session: 'loaded', reason: 'awaiting_check', unattended_ready: false },
  }, 'zh').join('\n');
  expect(obsLinesZh).toContain('运行观测中');
  expect(obsLinesZh).not.toContain('故障阻断');

  const readyLinesZh = hostGuardLines({
    antigravity: { installation: 'current', session: 'checked', reason: 'ready', unattended_ready: true },
    pi: { installation: 'current', session: 'checked', reason: 'ready', unattended_ready: true },
  }, 'zh').join('\n');
  expect(readyLinesZh).toContain('已就绪，可无人值守（ready）');

  const faultLinesEn = hostGuardLines({
    pi: { installation: 'missing', session: 'unknown', reason: 'asset_missing', unattended_ready: false },
  }, 'en').join('\n');
  expect(faultLinesEn).toContain('blocked, unattended=false');
  const obsLinesEn = hostGuardLines({
    pi: { installation: 'current', session: 'checked', reason: 'partial_guard', unattended_ready: false },
  }, 'en').join('\n');
  expect(obsLinesEn).toContain('observing, unattended=false');
  const readyLinesEn = hostGuardLines({
    pi: { installation: 'current', session: 'checked', reason: 'ready', unattended_ready: true },
  }, 'en').join('\n');
  expect(readyLinesEn).toContain('ready, unattended=true');
});

it('ST-S11-123 真实入口采集客户端版本并在观测到工具检查后进入 ready', async () => {
  install();
  const startRaw = JSON.stringify({
    cwd: root, workspacePaths: [root], conversationId: conversation,
    hookEventName: 'SessionStart', clientVersion: '1.6.1',
  });
  const startRes = spawnSync(process.execPath, [join(root, entry.antigravity)], {
    cwd: root, input: startRaw, encoding: 'utf8', timeout: 9000,
  });
  expect(startRes.status, startRes.stderr).toBe(0);
  expect(agy('read_file').decision).toBe('allow');

  const mod = await import(/* @vite-ignore */ pathToFileURL(join(root, entry.pi)).href);
  const callbacks = new Map<string, (...args: any[]) => any>();
  mod.default({ on: (name: string, cb: (...args: any[]) => any) => callbacks.set(name, cb) });
  const piCtx = { cwd: root, mode: 'tui', version: '1.10.0', sessionManager: { getSessionId: () => conversation }, hasUI: false };
  await callbacks.get('session_start')!({}, piCtx);
  expect(await callbacks.get('tool_call')!({ toolName: 'read', input: { path: 'README.md' }, toolCallId: toolId }, piCtx)).toBeUndefined();

  const jsonRes = envelope();
  expect(jsonRes.data.host_guards).toEqual({
    antigravity: { installation: 'current', session: 'checked', reason: 'ready', unattended_ready: true },
    pi: { installation: 'current', session: 'checked', reason: 'ready', unattended_ready: true },
  });
  const txtRes = status(root, 'text');
  expect(txtRes.status).toBe(0);
  expect(txtRes.stdout).toContain('已就绪，可无人值守（ready）');
  expect(txtRes.stdout).not.toContain('1.6.1');
  expect(txtRes.stdout).not.toContain('1.10.0');
  expect(txtRes.stdout).not.toContain(run);
}, 30_000);

// 同一启动号用于模拟碰撞，验证宿主和项目这两层隔离。正常启动另取独立标识。
it('ST-S09-602 真实入口区分规则拒绝和技术故障，关闭、回调丢失、重载和重启均可诊断', async () => {
  install();
  expect(agy().injectSteps).toHaveLength(1);
  const pi = await piSession();
  const both = (session: string, expectReady?: boolean) => {
    const result = view();
    for (const host of hosts) {
      expect(result[host]).toMatchObject(
        expectReady === undefined ? { session } : { session, unattended_ready: expectReady },
      );
    }
  };
  both('loaded', false);
  expect(agy('write_file', { path: 'logos/logos.config.json' }).decision).toBe('deny');
  expect((await pi.tool('write', { path: 'logos/logos.config.json' })).block).toBe(true);
  both('checked');
  expect(agy('read_file').decision).toBe('allow');
  expect(await pi.tool('read', { path: 'README.md' })).toBeUndefined();
  expect(['ready', 'capability_unverified']).toContain(view().antigravity?.reason);
  expect(['ready', 'capability_unverified']).toContain(view().pi?.reason);
  const original = json(join(root, hooks));
  put(join(root, hooks), { openlogos: { ...original.openlogos, enabled: false } });
  put(join(root, settings), { enableProjectExtensions: false });
  for (const host of hosts) expect(view()[host]?.reason).toBe('host_disabled');
  put(join(root, hooks), original);
  unlinkSync(join(root, settings));
  const now = Date.now();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 60_000);
  try { both('expired'); } finally { clock.mockRestore(); }
  expect(agy('write_file', {}).decision).toBe('deny');
  expect((await pi.tool('write', {})).block).toBe(true);
  for (const host of hosts) expect(view()[host]?.reason).toBe('guard_error');
  agy('read_file');
  await pi.tool('read', { path: 'README.md' });
  both('error');
  agy();
  await pi.fire('session_start', { reason: 'reload' });
  both('loaded');
  agy('read_file');
  await pi.tool('read', { path: 'README.md' });
  both('checked');
  const damaged = fileOf(ledger().capture('pi', conversation));
  put(damaged, '{');
  expect(view().pi?.reason).toBe('evidence_invalid');
  await pi.fire('session_start', { reason: 'reload' });
  expect(view().pi?.reason).toBe('awaiting_check');
  const previous = { ...pi.ctx };
  pi.ctx.sessionManager = { getSessionId: () => '重新绑定的会话' };
  await pi.fire('session_start', { reason: 'switch' });
  await pi.tool('read', { path: 'README.md' });
  expect((await pi.fire('tool_call', { toolName: 'write', input: {} }, previous)).block).toBe(true);
  await pi.fire('session_shutdown', {}, previous);
  both('checked');
  await pi.fire('session_shutdown');
  expect(view().pi?.reason).toBe('not_observed');
  expect(view().antigravity?.session).toBe('checked');
  launch(other);
  both('unknown');
  agy('read_file');
  both('unknown');
  agy();
  await pi.fire('session_start', { reason: 'resume' });
  both('loaded');
}, 40_000);

function snapshot(dir: string) {
  const tree = join(dir, runtime);
  if (!existsSync(tree)) return [];
  return readdirSync(tree, { recursive: true, encoding: 'utf8' }).sort().map(rel => {
    const name = join(tree, rel);
    const st = lstatSync(name);
    return [rel, st.mtimeMs, st.ino, st.isFile() ? read(name) : null];
  });
}

it('ST-S11-122 并发启动、不同项目及宿主严格隔离，外部查询不写入或续期', async () => {
  install();
  const second = join(base, '项目二');
  install(second);
  const query = (dir = root) => {
    const before = snapshot(dir);
    const result = envelope(dir).data;
    expect(snapshot(dir)).toEqual(before);
    return result.host_guards;
  };
  agy();
  const results = await Promise.all([concurrent(input('read_file')), concurrent(input('write_file', {}))]);
  expect(results.map(r => JSON.parse(r).decision)).toEqual(['allow', 'deny']);
  const s = ledger();
  const pi = s.begin('pi', conversation, 'tui');
  s.finish(pi, 'check');
  const original = query();
  expect(original.antigravity.reason).toBe('guard_error');
  expect(original.pi.reason).toBe('capability_unverified');
  expect(query(second).pi.reason).toBe('not_observed');
  const b = ledger(second).begin('pi', conversation, 'tui');
  expect(query(second).pi.reason).toBe('awaiting_check');
  put(fileOf(b, second), read(fileOf(pi)));
  expect(query(second).pi.reason).toBe('session_mismatch');
  launch(other);
  expect(query().pi.reason).toBe('not_observed');
  agy();
  const t = s.begin('pi', conversation, 'tui');
  expect(query().antigravity.reason).toBe('awaiting_check');
  put(fileOf(t), read(fileOf(pi)));
  expect(query().pi.reason).toBe('session_mismatch');
  launch(run);
  expect(query()).toEqual(original);
  const duplicate = s.begin('pi', '另一会话', 'tui');
  expect(query().pi.reason).toBe('session_mismatch');
  s.finish(duplicate, 'close');
  expect(query()).toEqual(original);
  const saved = json(fileOf(pi));
  for (const key of ['session', 'assets', 'project', 'launch', 'checkGeneration', 'generation', 'version', 'mode', 'host']) {
    const value = key === 'mode' ? 'rpc' : key === 'host' ? 'antigravity' : '0'.repeat(saved[key]?.length ?? 64);
    put(fileOf(pi), { ...saved, [key]: value });
    expect(view().pi?.reason, key).toBe('session_mismatch');
  }
  put(fileOf(pi), '{');
  expect(query()).toEqual({ antigravity: original.antigravity,
    pi: { installation: 'current', session: 'error', reason: 'evidence_invalid', unattended_ready: false } });
  const outside = join(base, '外部文件');
  put(outside, saved);
  unlinkSync(fileOf(pi));
  symlinkSync(outside, fileOf(pi));
  expect(query().pi.reason).toBe('evidence_invalid');
  expect(() => s.begin('pi', conversation, 'tui')).toThrow();
  expect(json(outside)).toEqual(saved);
  const linked = join(base, '外部目录');
  mkdirSync(linked);
  const folder = dirname(fileOf(pi));
  rmSync(folder, { recursive: true });
  symlinkSync(linked, folder, 'dir');
  expect(view().pi?.reason).toBe('evidence_invalid');
  expect(() => s.begin('pi', conversation, 'tui')).toThrow();
  expect(readdirSync(linked)).toEqual([]);
  launch('');
  expect(query().antigravity.reason).toBe('not_observed');
  expect(query().pi.reason).toBe('not_observed');
}, 60_000);

it('UT-S16-56 按已选工具投影，保留历史字段、恢复和错误分支', () => {
  install();
  const path = join(root, config);
  const raw = json(path);
  const select = (aiTool: unknown) => {
    put(path, { ...raw, aiTool });
    return envelope();
  };
  const baseline = select('claude-code');
  expect(baseline.data).not.toHaveProperty('host_guards');
  expect(status(root, 'text').stdout).not.toContain('宿主守卫');
  for (const [aiTool, keys] of [
    [undefined, []], [['cursor', 'codex'], []], ['pi', ['pi']], ['antigravity', ['antigravity']],
    [['pi', 'antigravity', 'pi', 'cursor'], hosts], ['all', hosts],
  ] as const) {
    const result = select(aiTool);
    expect(Object.keys(result.data.host_guards ?? {})).toEqual(keys);
    if (!keys.length) expect(result.data).not.toHaveProperty('host_guards');
    for (const key of keys) expect(result.data.host_guards[key]).toEqual({
      installation: 'current', session: 'unknown', reason: 'not_observed', unattended_ready: false,
    });
    delete result.data.host_guards;
    expect({ ...result, timestamp: baseline.timestamp }).toEqual(baseline);
  }
  put(join(root, 'logos/logos-project.yaml'), [
    'project:', '  name: demo', 'modules:', '  - id: core', '    name: Core', '    lifecycle: initial',
    'infrastructure:', '  production: x', '  - path: dangling.md', '',
  ].join('\n'));
  const recovered = envelope().data;
  expect(recovered.yaml_diagnostics?.parse_status).toBe('recovered');
  expect(recovered).not.toHaveProperty('host_guards');
  const error = status(base);
  expect(error.status).toBe(1);
  expect(error.stdout).toBe('');
  expect(JSON.parse(error.stderr)).toMatchObject({ command: 'status', error: { code: 'PROJECT_NOT_INITIALIZED' } });
  expect(error.stderr).not.toContain('host_guards');
}, 40_000);

// 对应契约中的消费示例。限定本次调用时间窗，只检查调用方指定的那一端。
function accepts(result: any, host: Host, from: number, now: number) {
  const time = typeof result?.timestamp === 'string' ? Date.parse(result.timestamp) : NaN;
  const value = result?.data?.host_guards?.[host];
  return result?.command === 'status' && typeof result.version === 'string' && result.version.length > 0
    && !('error' in result) && time >= from && time <= now && !result.data?.yaml_diagnostics
    && value?.installation === 'current' && value.session === 'checked'
    && value.reason === 'ready' && value.unattended_ready === true;
}

it('UT-S16-57 原因码优先级和严格消费，拒绝矛盾、缺失、过期及错误宿主', () => {
  const now = Date.now();
  const checked = { kind: 'checked', version: 'v1', mode: 'rpc' } as const;
  const profile = { host: 'pi', version: 'v1', mode: 'rpc', failClosed: true, finalInput: true } as const;
  const ready = evaluateHostGuard('pi', 'current', checked, [profile]);
  const sample = (pi: unknown) => ({ command: 'status', timestamp: new Date(now).toISOString(),
    version: '1.0', data: { host_guards: { pi } } });
  const ok = (response: unknown) => accepts(response, 'pi', now - 100, now);
  const valid = sample(ready);
  expect(ok(valid)).toBe(true);
  expect(accepts(valid, 'antigravity', now - 100, now)).toBe(false);
  for (const [state, reason] of [
    ['invalid', 'install_invalid'], ['missing', 'asset_missing'], ['disabled', 'host_disabled'], ['drift', 'asset_drift'],
  ] as const) {
    for (const evidence of [checked, { kind: 'invalid' }, { kind: 'fault' }] as const) {
      expect(evaluateHostGuard('pi', state, evidence, [profile])).toEqual({
        installation: state, session: 'unknown', reason, unattended_ready: false,
      });
    }
    expect(ok(sample({ ...ready, installation: state }))).toBe(false);
  }
  for (const [kind, session, reason] of [
    ['missing', 'unknown', 'not_observed'], ['invalid', 'error', 'evidence_invalid'],
    ['mismatch', 'unknown', 'session_mismatch'], ['fault', 'error', 'guard_error'],
    ['loaded', 'loaded', 'awaiting_check'], ['expired', 'expired', 'evidence_expired'],
  ] as const) {
    const actual = evaluateHostGuard('pi', 'current', { kind }, [profile]);
    expect(actual).toEqual({ installation: 'current', session, reason, unattended_ready: false });
    expect(ok(sample({ ...actual, unattended_ready: true }))).toBe(false);
  }
  for (const key of Object.keys(ready)) {
    const missing: Record<string, unknown> = { ...ready };
    delete missing[key];
    expect(ok(sample(missing))).toBe(false);
    expect(ok(sample({ ...ready, [key]: '未知枚举' }))).toBe(false);
  }
  for (const invalid of [{ unattended_ready: 'true' }, { unattended_ready: false }, { session: 'loaded' },
    { reason: 'partial_guard' }, { reason: 'capability_unverified' }, { installation: 'CURRENT' }]) {
    expect(ok(sample({ ...ready, ...invalid }))).toBe(false);
  }
  for (const invalid of [{ error: {} }, { command: 'next' }, { data: {} }, { timestamp: null },
    { timestamp: new Date(now - 101).toISOString() }, { timestamp: new Date(now + 1).toISOString() }]) {
    expect(ok({ ...valid, ...invalid })).toBe(false);
  }
  expect(ok(null)).toBe(false);
});

it('ST-S16-56 状态命令只输出一个 JSON，文本与双流和记录都不泄露关联、对话或凭据', async () => {
  install();
  const secret = '模拟密钥-GUARD-978';
  const dialogue = '客户私密对话-1357';
  agy();
  expect(agy('write_file', { content: dialogue, password: secret }).decision).toBe('deny');
  const pi = await piSession();
  await pi.fire('before_agent_start', { systemPrompt: dialogue });
  const before = snapshot(root);
  const result = status();
  expect(result.status, result.stderr).toBe(0);
  const data = JSON.parse(result.stdout).data;
  expect(data.host_guards).toEqual({
    antigravity: { installation: 'current', session: 'error', reason: 'guard_error', unattended_ready: false },
    pi: { installation: 'current', session: 'loaded', reason: 'awaiting_check', unattended_ready: false },
  });
  const text = status(root, 'text');
  expect(text.status).toBe(0);
  for (const word of ['Antigravity CLI', 'Pi', 'guard_error', 'awaiting_check', '授信', '不可无人值守']) {
    expect(text.stdout).toContain(word);
  }
  expect(snapshot(root)).toEqual(before);
  for (const stream of [result.stdout, result.stderr, text.stdout, text.stderr, JSON.stringify(before), read(join(root, config))]) {
    for (const word of [conversation, toolId, run, secret, dialogue, 'write_file', 'password']) {
      expect(stream).not.toContain(word);
    }
  }
}, 30_000);
