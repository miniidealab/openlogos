import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync,
  rmSync, statSync, symlinkSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { execFileSync, execSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse } from 'yaml';
import {
  SKILL_DESCRIPTIONS, SKILL_NAMES, expandAiTools, init, mergeAiToolConfig, parseAiTool, parseAiToolChoice,
} from '../src/commands/init.js';
import { assetSourcePath, bundledManifestPath, readBundledAssetManifest } from '../src/lib/asset-manifest.js';
import { planProjectHosts } from '../src/lib/project-hosts.js';
import { commitInit } from '../src/lib/init-transaction.js';
import * as retry from '../src/lib/fs-retry.js';
import { checkSwitchProtection } from '../src/lib/layered-check.js';
import { buildLayeredStatus, HOST_TEMPLATE_SOURCES, switchLayered } from '../src/commands/layered.js';
import { captureConsole, mockCwd } from './helpers.js';

// 每个 it 名称只登记一项规格，统一由 vitest.config.ts 中的 OpenLogos reporter 上报。
const hooks = '.agents/hooks.json';
const entry = '.agents/openlogos/antigravity.cjs';
const guard = '.agents/openlogos/guard.cjs';
const extension = '.pi/extensions/openlogos.ts';
const config = 'logos/logos.config.json';
const stamp = 'logos/.openlogos-sync.json';
const testDir = dirname(fileURLToPath(import.meta.url));
const both = ['antigravity', 'pi'] as const;
let base: string;
let root: string;
let output: ReturnType<typeof captureConsole>;
const file = (rel: string) => join(root, rel);
const read = (rel: string) => readFileSync(file(rel), 'utf8');
const json = (rel: string) => JSON.parse(read(rel));
function put(rel: string, value: string | object) {
  mkdirSync(dirname(file(rel)), { recursive: true });
  writeFileSync(file(rel), typeof value === 'string' ? value : JSON.stringify(value));
}
beforeEach(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), 'openlogos 宿主 ')));
  root = join(base, '项目 A');
  mkdirSync(root);
  output = captureConsole();
  vi.stubEnv('OPENLOGOS_DISABLE_CODEX_PERSONAL_SYNC', '1');
  vi.stubEnv('OPENLOGOS_SKIP_CODEX_PLUGIN_INSTALL', '1');
});
afterEach(() => {
  vi.unstubAllEnvs();
  output.restore();
  rmSync(base, { recursive: true, force: true });
});

async function install(...tools: string[]) {
  const restore = mockCwd(root);
  try {
    for (const aiTool of tools) await init('样本', { locale: 'zh', aiTool });
  } finally { restore(); }
}
const installCheck = (aiTool = json(config).aiTool) => checkSwitchProtection(root, { aiTool }, HOST_TEMPLATE_SOURCES);
function launch() {
  const rel = 'logos/logos-project.yaml';
  put(rel, read(rel).replace('lifecycle: initial', 'lifecycle: launched'));
}

it('UT-S01-151 工具解析、旧菜单及首现顺序', () => {
  const old = ['claude-code', 'opencode', 'codex', 'cursor', 'zcode', 'qoder', 'workbuddy'];
  const all = [...old, ...both];
  expect(Array.from({ length: 11 }, (_, i) => parseAiToolChoice(String(i + 1))))
    .toEqual([...old.slice(0, 4), 'other', 'all', ...old.slice(4), ...both]);
  expect(parseAiToolChoice('')).toBe('claude-code');
  expect(() => parseAiToolChoice('12')).toThrow();
  expect(expandAiTools('all')).toEqual(all);
  expect(expandAiTools(['pi', 'pi', 'all', 'other'])).toEqual(['pi', ...old, 'antigravity', 'other']);
  expect(mergeAiToolConfig(['pi', 'codex', 'pi'], 'antigravity')).toEqual(['pi', 'codex', 'antigravity']);
  for (const id of [...both, 'other', 'all']) expect(parseAiTool(id)).toBe(id);
  for (const invalid of ['agy', 'pi-cli', 'unknown']) {
    expect(parseAiTool(invalid)).toBeUndefined();
    expect(() => mergeAiToolConfig([invalid], 'pi')).toThrow();
  }
});

it('UT-S01-152 共享资产逐路径去重、包完整性、冲突预检与失败回滚', () => {
  const pkg = join(base, '包');
  const source = dirname(bundledManifestPath());
  const manifest = readBundledAssetManifest();
  for (const row of [...manifest.skills, ...manifest.plugins, ...manifest.schemas, ...manifest.templates]) {
    const dest = join(pkg, row.path);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(assetSourcePath(source, row.path), dest);
  }
  copyFileSync(bundledManifestPath(), join(pkg, 'asset-manifest.json'));
  const plan = (...ids: Array<'antigravity'|'pi'|'codex'>) => planProjectHosts(root, ids, 'zh', SKILL_DESCRIPTIONS, pkg);
  for (const id of both) {
    const files = plan(id).files;
    expect(files.has(entry)).toBe(id === 'antigravity');
    expect(files.has(extension)).toBe(id === 'pi');
  }
  const dual = plan(...both).files;
  expect([...plan('codex', ...both).files.keys()]).toEqual([...dual.keys()]);
  expect([...dual.keys()].filter(k => k.endsWith('/SKILL.md'))).toHaveLength(SKILL_NAMES.length);
  expect(dual.has('.agents/skills/ui-ux-pro-max/scripts/search.py')).toBe(true);
  for (const rel of ['skills/ui-ux-pro-max/scripts/search.py', 'host-templates/antigravity.cjs']) {
    const target = join(pkg, rel);
    const bytes = readFileSync(target);
    if (rel.endsWith('.py')) unlinkSync(target);
    else writeFileSync(target, '错误摘要');
    expect(() => plan(...both)).toThrow(rel);
    expect(readdirSync(root)).toEqual([]);
    writeFileSync(target, bytes);
  }
  put('.agents/skills/code-implementor/mine', '用户');
  expect(() => plan('pi')).toThrow('用户技能');
  expect(read('.agents/skills/code-implementor/mine')).toBe('用户');
  rmSync(file('.agents/skills/code-implementor'), { recursive: true });
  put(hooks, { openlogos: { SessionStart: [] } });
  expect(() => plan('antigravity')).toThrow(hooks);
  // 在暂存后注入另一写入者，前态核对不得覆盖它。
  put('old', '旧内容');
  expect(() => commitInit(root, ['old'], new Map(), stage => {
    writeFileSync(join(stage, 'old'), '新内容');
    put('old', '并发改动');
  })).toThrow('文件已变化');
  expect(read('old')).toBe('并发改动');
  put(config, '原配置');
  const rename = retry.renameWithRetry;
  const fault = vi.spyOn(retry, 'renameWithRetry').mockImplementation((from, to) => {
    if (to === file(config)) throw new Error('模拟配置提交失败');
    rename(from, to);
  });
  try {
    expect(() => commitInit(root, ['old', config], new Map(), stage => {
      mkdirSync(join(stage, 'new'));
      writeFileSync(join(stage, 'new/entry'), '入口');
      writeFileSync(join(stage, 'old'), '更新');
      writeFileSync(join(stage, config), '新配置');
      writeFileSync(join(stage, stamp), '新戳');
    })).toThrow('模拟配置提交失败');
  } finally { fault.mockRestore(); }
  expect(read('old')).toBe('并发改动');
  expect(read(config)).toBe('原配置');
  expect(existsSync(file(stamp)) || existsSync(file('new'))).toBe(false);
  expect(readdirSync(root).some(p => p.startsWith('.openlogos-init-'))).toBe(false);
});

it('ST-S01-151 单选、双向追加、重复追加和 all 只部署各自入口', async () => {
  for (const first of both) {
    root = join(base, first + ' 空格');
    mkdirSync(root);
    put('Agents.md', '<!-- RUNLOGOS:TEAM-REQ:BEGIN -->\r\n团队指令\r\n<!-- RUNLOGOS:TEAM-REQ:END -->\r\n');
    if (first === 'antigravity') put(hooks, { custom: { enabled: false } });
    await install(first);
    expect(existsSync(file(entry))).toBe(first === 'antigravity');
    expect(existsSync(file(extension))).toBe(first === 'pi');
    expect(existsSync(file('CLAUDE.md'))).toBe(false);
    const second = first === 'pi' ? 'antigravity' : 'pi';
    await install(second);
    expect(json(config).aiTool).toEqual([first, second]);
    const doc = read('Agents.md');
    expect(doc.match(/<!-- OPENLOGOS:BEGIN -->/g)).toHaveLength(1);
    expect(doc).toContain('团队指令\r\n');
    expect(doc).toContain('.agents/skills/');
    expect(doc).toContain('.pi/extensions/openlogos.ts');
    expect(doc).toContain('.agents/hooks.json');
    const cfg = json(hooks);
    if (first === 'antigravity') expect(cfg.custom.enabled).toBe(false);
    cfg.openlogos.PreToolUse[0].hooks.push({ command: '用户钩子，不得执行' });
    cfg.openlogos.enabled = false;
    put(hooks, cfg);
    await install(second);
    expect(json(hooks)).toEqual(cfg);
    expect(read('Agents.md')).toBe(doc);
    for (const name of SKILL_NAMES) {
      const skill = read('.agents/skills/' + name + '/SKILL.md');
      const meta = parse(skill.split('---')[1]);
      expect(meta.name).toBe(name);
      expect(meta.description).toBeTruthy();
    }
  }
  root = join(base, '历史项目');
  mkdirSync(root);
  await install('other');
  expect(existsSync(file(entry)) || existsSync(file(extension))).toBe(false);
  await install('pi');
  expect(json(config).aiTool).toEqual(['other', 'pi']);
  root = join(base, '全部');
  mkdirSync(root);
  await install('all');
  expect(json(config).aiTool).toEqual(expandAiTools('all'));
  expect(existsSync(file('.agents/plugins/openlogos/.codex-plugin/plugin.json'))).toBe(true);
  expect(existsSync(file(entry)) && existsSync(file(extension))).toBe(true);
  expect(installCheck('all').ok).toBe(true);
  expect(output.logs.join('\n')).toMatch(/首次.*信任/);
  expect(output.logs.join('\n')).not.toContain('守卫已生效');
}, 60_000);

type Args = Record<string, unknown>;
function agy(raw: string | Args, cwd = root) {
  const input = typeof raw === 'string' ? raw : JSON.stringify({
    conversationId: '同一会话', workspacePaths: [root], cwd, hookEventName: 'PreToolUse', ...raw,
  });
  const result = spawnSync(process.execPath, [file(entry)], { cwd, input, encoding: 'utf8', timeout: 9500 });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout.trim().split('\n')).toHaveLength(1);
  return JSON.parse(result.stdout);
}
function agyTool(name: string, args: Args, cwd = root) {
  return agy({ toolCall: { id: '调用', name, args } }, cwd);
}
async function piSession(cwd = root) {
  const callbacks = new Map<string, (...args: any[]) => any>();
  const api = { on: vi.fn((name, cb) => callbacks.set(name, cb)) };
  const ctx = { cwd, sessionManager: { getSessionId: () => '同一会话' }, hasUI: true,
    ui: { confirm: vi.fn(async () => false) } };
  const mod = await import(/* @vite-ignore */ pathToFileURL(file(extension)).href);
  mod.default(api);
  mod.default(api);
  const fire = (name: string, args: Args = {}) => callbacks.get(name)!(args, ctx);
  await fire('session_start');
  const tool = (toolName: string, input: Args) => fire('tool_call', { toolName, input, toolCallId: '调用' });
  return { api, fire, tool, ctx };
}
async function pair(cwd = root) {
  const pi = await piSession(cwd);
  const ask = async (kind: 'read' | 'write' | 'edit' | 'bash', value: string, extra: Args = {}) => {
    const command = kind === 'bash';
    const input = command ? { command: value, ...extra } : { path: value, ...extra };
    const ag = agyTool(command ? 'run_command' : kind + '_file', input, cwd);
    const result = await pi.tool(kind, input);
    return {
      allowed() {
        expect(ag, value).toEqual({ decision: 'allow' });
        expect(result, value).toBeUndefined();
      },
      denied(pattern = /./) {
        expect(ag, value).toEqual({ decision: 'deny', reason: expect.stringMatching(pattern) });
        expect(result, value).toEqual({ block: true, reason: expect.stringMatching(pattern) });
      },
      executed: Number(ag.decision === 'allow') + Number(!result?.block),
    };
  };
  return { pi, ask };
}

// 阶段切换只读夹具，仅传给临时项目的子进程。项目内不落任何 canonical 标记。
function phase(step: 'plan' | 'delta' | 'merge' | 'slices' | 'code' | 'archived') {
  const prefix = 'logos/changes/example/';
  mkdirSync(file(prefix), { recursive: true });
  const view: Record<string, string> = {};
  if (step !== 'archived') {
    view['logos/.openlogos-guard'] = JSON.stringify({ activeChange: 'example', module: 'core' });
    view[prefix + 'proposal.md'] = '# 本次提案';
    view[prefix + 'tasks.md'] = '## [delta] 增量\n- [' + (['plan', 'delta'].includes(step) ? ' ' : 'x')
      + '] 增量\n## [code] 实现\n- [ ] 本片';
    const approval = (kind: string) => JSON.stringify({ schema: 'openlogos/' + kind + '-approved@1', approved_at: '2026-10-01T00:00:00Z' });
    if (step !== 'plan') view[prefix + 'PLAN_APPROVED'] = approval('plan');
    if (step === 'slices' || step === 'code') {
      view[prefix + 'SPEC_MERGED'] = JSON.stringify({ type: 'merge_complete', merge_baseline: { targets: [{ path: 'src/merged.md' }] } });
    }
    if (step === 'code') view[prefix + 'SLICES_APPROVED'] = approval('slices');
  }
  vi.stubEnv('TEST_PROJECT_HOST_ROOT', root);
  vi.stubEnv('TEST_PROJECT_HOST_VIEW', JSON.stringify(view));
  vi.stubEnv('NODE_OPTIONS', '--require ' + JSON.stringify(join(testDir, 'fixtures/project-host-phases.cjs')));
}

it('UT-S09-600 Antigravity 实际命令、上下文、原生字段和单 JSON 协议', async () => {
  await install('antigravity');
  const cwd = file('src');
  mkdirSync(cwd);
  const installed = json(hooks).openlogos;
  expect(installed.PreToolUse[0].matcher).toBe('*');
  const input = JSON.stringify({ hookEventName: 'SessionStart', cwd, workspacePaths: [root], conversationId: '会话' });
  const { injectSteps } = JSON.parse(execSync(installed.SessionStart[0].command, { cwd, input, encoding: 'utf8' }));
  expect(injectSteps[0].systemMessage.systemMessage).toMatch(/core.*initial/);
  for (const [name, args] of [
    ['write_file', { Path: 'a' }], ['edit_file', { file_path: 'a' }], ['run_command', { CommandLine: 'cat a', Cwd: cwd }],
    ['read_file', { TargetFile: 'a' }],
  ] as const) expect(agyTool(name, args, cwd)).toEqual({ decision: 'allow' });
  launch();
  expect(agyTool('edit_file', { path: 'a' }, cwd)).toEqual({ decision: 'deny', reason: expect.stringContaining('立案') });
  expect(agy({ hookEventName: 'SessionStart', workspacePaths: [base] }).decision).toBe('deny');
});

it('UT-S09-601 Pi 事件只绑定一次，保留提示并区分信任、确认和取消', async () => {
  await install('pi');
  const { api, fire, tool, ctx } = await piSession();
  expect(api.on.mock.calls.map(([event]) => event)).toEqual(['session_start', 'before_agent_start', 'tool_call', 'session_shutdown']);
  expect((await fire('before_agent_start', { systemPrompt: '原始指令' })).systemPrompt).toMatch(/^原始指令[\s\S]*initial/);
  for (const name of ['read', 'write', 'edit']) expect(await tool(name, { path: 'src/a' })).toBeUndefined();
  expect(await tool('bash', { command: 'pwd' })).toBeUndefined();
  const request = { command: 'openlogos verify', trusted: true, approved: true };
  expect(await tool('bash', request)).toMatchObject({ block: true, reason: expect.stringMatching(/确认/) });
  ctx.hasUI = false;
  expect(await tool('bash', request)).toMatchObject({ block: true });
  expect(ctx.ui.confirm).toHaveBeenCalledTimes(1);
  ctx.hasUI = true;
  ctx.ui.confirm.mockResolvedValueOnce(true);
  expect(await tool('bash', request)).toBeUndefined();
  expect(await tool('bash', request)).toMatchObject({ block: true });
  await fire('session_shutdown');
  expect(await tool('write', { path: 'src/a' })).toMatchObject({ block: true });
});

it('UT-S09-602 真实祖先、同义字段、多目标与逐段命令', async () => {
  await install(...both);
  mkdirSync(file('目录 A'));
  symlinkSync(base, file('转向'), 'junction');
  const { ask, pi } = await pair();
  for (const p of ['目录 A/a', file('目录 A/a'), '目录 A/../a']) (await ask('write', p)).allowed();
  for (const p of ['../越界', '转向/新文件', '转向/../a']) (await ask('write', p)).denied();
  (await ask('write', 'a', { TargetFile: 'b' })).denied(/冲突/);
  (await ask('write', 'a', { paths: ['a', '../b'] })).denied();
  expect(agyTool('run_command', { command: 'ls', CommandLine: 'touch x' }).decision).toBe('deny');
  expect(agyTool('run_command', { command: 'ls', cwd: '.', Cwd: '目录 A' }).decision).toBe('deny');
  expect(agyTool('arbitrary_write', { path: 'a' }).decision).toBe('deny');
  expect(await pi.tool('arbitrary_write', { path: 'a' })).toMatchObject({ block: true });
  (await ask('bash', 'cd "目录 A" && echo x > ok')).allowed();
  for (const cmd of ['cat a && echo x >../越界', 'cd "目录 A" && echo a >ok 2>../../b',
    'touch a ../b', 'cat a | tee a ../b', 'echo x > "$DEST"', 'cat a; echo x >转向/b']) (await ask('bash', cmd)).denied();
});

it('UT-S09-603 非法事件、配置损坏、缺失依赖、异常和超时均显式阻断且不回显秘密', async () => {
  await install(...both);
  const { ask, pi } = await pair();
  expect(agy('{')).toMatchObject({ decision: 'deny', reason: expect.stringMatching(/故障/) });
  expect(agy({ toolCall: { name: 'write_file' } }).decision).toBe('deny');
  expect(await pi.fire('tool_call', { toolName: 'write', input: {} })).toMatchObject({ block: true });
  const original = read(config);
  put(config, '{非常敏感');
  (await ask('write', '非常敏感')).denied(/^(?!.*非常敏感).*故障/);
  put(config, original);
  unlinkSync(file(guard));
  (await ask('write', '非常敏感')).denied(/故障/);
  put(guard, 'throw Error("非常敏感")');
  (await ask('write', '非常敏感')).denied(/^(?!.*非常敏感).*故障/);
  put(guard, 'setInterval(() => {}, 1000)');
  (await ask('write', '超时')).denied(/超时/);
}, 30_000);

it('UT-S09-604 流程逐次确认，自动模式也不能代办人工专属操作', async () => {
  await install(...both);
  launch();
  phase('code');
  const { ask, pi } = await pair();
  for (const cmd of ['openlogos merge example', 'openlogos verify', 'openlogos deploy', 'openlogos smoke',
    'openlogos archive example', 'git push']) (await ask('bash', cmd)).denied();
  expect(pi.ctx.ui.confirm).toHaveBeenCalledTimes(6);
  pi.ctx.ui.confirm.mockResolvedValue(true);
  for (const cmd of ['openlogos approve demo', 'openlogos accept id', 'openlogos deploy --force-promote',
    'openlogos deploy-done', 'openlogos layered enable', 'openlogos layered enable --lite', 'openlogos layered disable',
    'openlogos ignore add foo', 'openlogos exempt remove foo']) {
    (await ask('bash', cmd, { auto: true, trusted: true, approved: true })).denied(/本人/);
  }
  expect(pi.ctx.ui.confirm).toHaveBeenCalledTimes(6);
});

it('ST-S09-600 子目录启动、无提案的受保护文件读写与新文件实测', async () => {
  await install(...both);
  launch();
  put('src/tracked', '原始字节');
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['add', '--', 'src/tracked'], { cwd: root });
  const cwd = file('src');
  const { ask, pi } = await pair(cwd);
  expect(agy({ hookEventName: 'SessionStart' }, cwd).injectSteps[0].systemMessage.systemMessage).toContain('立案');
  expect((await pi.fire('before_agent_start', { systemPrompt: '' })).systemPrompt).toContain('立案');
  const ok = await ask('read', 'tracked');
  ok.allowed();
  expect(ok.executed).toBe(2);
  for (const [kind, value] of [['edit', 'tracked'], ['write', 'new'], ['bash', 'cat tracked; echo x >>tracked']] as const) {
    const call = await ask(kind, value);
    if (call.executed) put('src/' + (value === 'new' ? 'new' : 'tracked'), '误执行');
    call.denied(/立案/);
    expect(call.executed).toBe(0);
  }
  expect(read('src/tracked')).toBe('原始字节');
  expect(existsSync(file('src/new'))).toBe(false);
});

it('ST-S09-601 同一会话逐次按阶段收敛到本提案实现范围，归档后失效', async () => {
  await install(...both);
  launch();
  const { ask, pi } = await pair();
  const local = 'logos/changes/example/';
  const check = async (path: string, allowed: boolean) => {
    const request = await ask('write', path);
    if (request.executed === 2) put(path, '实测写入');
    if (allowed) {
      request.allowed();
      expect(read(path)).toBe('实测写入');
    } else request.denied();
  };
  phase('plan');
  await check(local + 'proposal.md', true);
  await check(local + 'deltas/prd/2-product-design/2-page-design/page.html', true);
  await check('src/a', false);
  await check(local + 'deltas/one.md', false);
  phase('delta');
  await check(local + 'deltas/one.md', true);
  await check('logos/changes/other/deltas/a.md', false);
  await check('src/a', false);
  phase('merge');
  await check(local + 'deltas/later.md', false);
  await check('src/a', false);
  phase('slices');
  await check('src/a', false);
  phase('code');
  expect((await pi.fire('before_agent_start', { systemPrompt: '' })).systemPrompt).toContain('coding');
  await check('src/a', true);
  await check('test/a', true);
  await check('outside/a', false);
  await check('src/merged.md', false);
  (await ask('bash', 'cd src && echo x >a 2>merged.md')).denied(/合并/);
  phase('archived');
  await check('src/a', false);
  expect(read('src/a')).toBe('实测写入');
  expect(existsSync(file('src/merged.md'))).toBe(false);
}, 60_000);

it('UT-S13-471 显式启用状态、事件覆盖和公共文件去重', async () => {
  await install(...both);
  expect(installCheck().ok).toBe(true);
  const doc = read(hooks);
  for (const edit of [
    (h: any) => { delete h.SessionStart; },
    (h: any) => { h.enabled = false; },
    (h: any) => { h.PreToolUse[0].matcher = 'write_file'; },
    (h: any) => { h.PreToolUse[0].hooks[0].enabled = false; },
    (h: any) => { h.SessionStart[0].command = '用户自定义命令'; },
  ]) {
    const modified = JSON.parse(doc);
    edit(modified.openlogos);
    put(hooks, modified);
    expect(installCheck()).toMatchObject({ reason: 'hook_not_registered', paths: [hooks] });
  }
  unlinkSync(file(hooks));
  expect(installCheck().reason).toBe('hook_not_registered');
  put(hooks, doc);
  put('.pi/settings.json', { extensions: false });
  expect(installCheck().reason).toBe('hook_not_registered');
  unlinkSync(file('.pi/settings.json'));
  put(guard, '漂移');
  expect(installCheck()).toMatchObject({ reason: 'guard_asset_drift', paths: [guard] });
  unlinkSync(file(extension));
  expect(installCheck().paths).toEqual([guard, extension]);
});

it('UT-S13-472 同步戳优先，文件漂移先于未注册，拒绝未知工具', async () => {
  await install('all');
  const original = json(stamp);
  unlinkSync(file(hooks));
  put(guard, '漂移');
  unlinkSync(file(stamp));
  expect(installCheck('all').reason).toBe('stamp_missing');
  put(stamp, { ...original, managedAssetsHash: '0'.repeat(64) });
  expect(installCheck().reason).toBe('stamp_stale');
  put(stamp, '{');
  expect(installCheck().reason).toBe('stamp_invalid');
  put(stamp, original);
  expect(installCheck('all')).toMatchObject({ reason: 'guard_asset_drift', paths: [guard] });
  expect(installCheck(['unknown', 'pi']).paths).toContain(config);
  expect(installCheck('codex').ok).toBe(true);
});

it('ST-S13-471 查询和开关的安装判据相同，失败时不写配置', async () => {
  await install(...both);
  const before = [read(config), statSync(file(config)).mtimeMs];
  const write = vi.fn();
  expect(buildLayeredStatus(root, 'zh')!.managed_assets.ok).toBe(true);
  expect(switchLayered(root, true, 'zh', HOST_TEMPLATE_SOURCES, write).ok).toBe(true);
  expect(write).toHaveBeenCalledTimes(1);
  for (const rel of [hooks, guard]) {
    unlinkSync(file(rel));
    const result = buildLayeredStatus(root, 'zh')!.managed_assets;
    expect(result.ok).toBe(false);
    expect(switchLayered(root, false, 'zh', HOST_TEMPLATE_SOURCES, write)).toMatchObject({
      ok: false, code: 'LAYERED_SYNC_REQUIRED', details: { reason: result.reason, paths: result.paths },
    });
  }
  expect(write).toHaveBeenCalledTimes(1);
  expect([read(config), statSync(file(config)).mtimeMs]).toEqual(before);
});

it('UT-S40-30 初始、上线、活动提案及自动请求的受限命令矩阵', async () => {
  await install(...both);
  const { ask } = await pair();
  for (const mode of ['initial', 'launched', 'active', 'auto']) {
    if (mode === 'launched') launch();
    if (mode === 'active') phase('code');
    for (const action of ['ignore add', 'ignore remove', 'exempt add', 'exempt remove']) {
      const cmd = 'openlogos ' + action + ' data';
      for (const value of [cmd, 'cd . && ' + cmd, 'cat AGENTS.md; ' + cmd, 'bash -c "' + cmd + '"']) {
        (await ask('bash', value, { approved: true, auto: mode === 'auto' })).denied(/本人/);
      }
    }
    for (const cmd of ['openlogos ignore list', 'openlogos exempt list', 'openlogos layered status', 'openlogos status']) {
      (await ask('bash', cmd)).allowed();
    }
  }
}, 90_000);

it('UT-S40-31 原生写入、重定向和只读路径文字', async () => {
  await install(...both);
  const { ask } = await pair();
  for (const path of ['.gitignore', '.git/info/exclude', config]) {
    (await ask('edit', path)).denied(/本人/);
    (await ask('bash', 'echo x >>' + path)).denied(/本人/);
    (await ask('bash', 'cat ' + path)).allowed();
    (await ask('read', path)).allowed();
  }
  (await ask('bash', 'echo "openlogos ignore add foo"')).allowed();
});

it('ST-S40-30 拒绝后目标字节不变，正常只读不等同批准', async () => {
  await install(...both);
  put('.git/info/exclude', '原始内容');
  const inputs = ['.gitignore', '.git/info/exclude', config];
  const before = inputs.map(read);
  const { ask, pi } = await pair();
  let executions = 0;
  for (const path of inputs) {
    for (const [kind, value] of [['write', path], ['bash', 'echo bad >' + path]] as const) {
      const result = await ask(kind, value);
      executions += result.executed;
      if (result.executed) put(path, '不应执行');
      result.denied(/本人.*终端/);
    }
    (await ask('read', path)).allowed();
  }
  (await ask('bash', 'openlogos ignore remove data')).denied(/本人/);
  (await ask('bash', 'openlogos verify')).denied();
  expect(executions).toBe(0);
  expect(pi.ctx.ui.confirm).toHaveBeenCalledTimes(1);
  expect(inputs.map(read)).toEqual(before);
});
