import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync,
  symlinkSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { parse, stringify } from 'yaml';
import { mergeInstructionFileContent, SKILL_DESCRIPTIONS, writeProjectInstructions } from '../src/commands/init.js';
import { planProjectHosts } from '../src/lib/project-hosts.js';
import { readLifecycleView } from '../src/lib/lifecycle-view.js';
import { readBundledAssetManifest } from '../src/lib/asset-manifest.js';

// 每个顶层 it 只对应一个 ID，沿用 vitest.config.ts 的 OpenLogos reporter。
const cli = fileURLToPath(new URL('../dist/index.js', import.meta.url));
const injector = fileURLToPath(new URL('./fixtures/project-host-transaction.cjs', import.meta.url));
const load = createRequire(import.meta.url);
const a = '.agents/openlogos/antigravity.cjs';
const pi = '.pi/extensions/openlogos.ts';
const guard = '.agents/openlogos/guard.cjs';
const hooks = '.agents/hooks.json';
const owner = '.agents/openlogos/manifest.json';
const stamp = 'logos/.openlogos-sync.json';
const config = 'logos/logos.config.json';
const index = 'logos/logos-project.yaml';
const skill = '.agents/skills/code-implementor/SKILL.md';
const market = '.agents/plugins/marketplace.json';
const begin = '<!-- OPENLOGOS:BEGIN -->';
const end = '<!-- OPENLOGOS:END -->';
const team = '<!-- RUNLOGOS:TEAM-REQ:BEGIN -->\r\n用户的 Team 说明\r\n<!-- RUNLOGOS:TEAM-REQ:END -->\r\n';
const run = 'abcd'.repeat(8);
const sha = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
let base: string;
let root: string;
const file = (rel: string) => join(root, rel);
const read = (rel: string) => readFileSync(file(rel), 'utf8');
const json = (rel: string) => JSON.parse(read(rel));
const put = (rel: string, value: object | string) => {
  mkdirSync(dirname(file(rel)), { recursive: true });
  writeFileSync(file(rel), typeof value === 'string' ? value : JSON.stringify(value));
};
function sample(name: string) {
  root = join(base, name);
  mkdirSync(root);
  put('src/main.js', '原有代码\r\n');
}
beforeEach(() => {
  vi.stubEnv('OPENLOGOS_GUARD_RUN_ID', run);
  base = realpathSync(mkdtempSync(join(tmpdir(), 'OpenLogos 存量 ')));
  sample('项目 A');
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(base, { recursive: true, force: true });
});

function exec(args: string[], target?: string, phase = 'replace') {
  return spawnSync(process.execPath, [...(target ? ['--require', injector] : []), cli, ...args], {
    cwd: root, encoding: 'utf8', timeout: 25_000,
    env: { ...process.env, HOME: base, USERPROFILE: base, OPENLOGOS_GUARD_RUN_ID: run,
      OPENLOGOS_CODEX_PERSONAL_HOME: join(base, '个人目录'), OPENLOGOS_DISABLE_CODEX_PERSONAL_SYNC: '0',
      OPENLOGOS_SKIP_CODEX_PLUGIN_INSTALL: '1',
      TEST_FAIL_HOST_PATH: target, TEST_FAIL_HOST_PHASE: phase },
  });
}
function ok(...args: string[]) {
  const r = exec(args);
  expect(r.status, r.stderr).toBe(0);
  return r.stdout;
}
const start = (type: 'adopt' | 'init', tool: string) => ok(type, '存量工程', '--locale', 'zh', '--ai-tool', tool);
const both = (type: 'adopt' | 'init' = 'adopt') => {
  start(type, 'antigravity');
  ok('init', '--ai-tool', 'pi');
};
const status = () => JSON.parse(ok('status', '--format', 'json')).data.host_guards;
const plan = (...tools: Array<'antigravity' | 'pi'>) => planProjectHosts(root, tools, 'zh', SKILL_DESCRIPTIONS);
function snapshot() {
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).sort();
  return files.flatMap(rel => {
    const stat = lstatSync(file(rel));
    return stat.isFile() ? [[rel, stat.mode, sha(readFileSync(file(rel)))]] : [];
  });
}
function rollback(args: string[], target: string, phase = 'replace') {
  const before = snapshot();
  const result = exec(args, target, phase);
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain('模拟提交故障');
  expect(result.stderr).toContain(target);
  expect(result.stdout).not.toMatch(/Sync complete|已 launch|接入完成|AI tool target update complete/);
  if (args[0] !== 'adopt') expect(result.stdout).not.toContain('✓');
  expect(snapshot()).toEqual(before);
  expect(readdirSync(root).filter(p => p.startsWith('.openlogos-init-'))).toEqual([]);
}
function older() {
  const manifest = json(owner);
  manifest.version = '0.16.52';
  for (const rel of [a, pi, guard, skill]) {
    put(rel, read(rel) + '\n// 旧版托管内容\n');
    manifest.files[rel] = sha(read(rel));
  }
  put(owner, manifest);
  put(stamp, { ...json(stamp), cliVersion: manifest.version, managedAssetsHash: '0'.repeat(64) });
}
function unique() {
  const doc = read('AGENTS.md');
  expect(doc.split(begin)).toHaveLength(2);
  expect(doc.split(end)).toHaveLength(2);
  const entry = json(hooks).openlogos;
  expect(entry.SessionStart).toHaveLength(1);
  expect(entry.PreToolUse).toHaveLength(1);
  expect(entry.PreToolUse[0].hooks).toHaveLength(1);
  expect(read(skill)).toContain('code-implementor');
  expect(read(pi)).toContain('session_start');
}

it('UT-S20-52 托管段增改保留 Team 区块、用户原文及混合换行，拒绝标记损坏', () => {
  for (const eol of ['\n', '\r\n']) {
    const prefix = team.replaceAll('\r\n', eol) + '用户内容  ' + eol;
    const suffix = '\r\n用户结尾  \n';
    const existing = prefix + begin + '\n旧正文\n' + end + suffix;
    const merged = mergeInstructionFileContent(existing, '更新');
    expect(merged).toBe(prefix + begin + '\r\n更新\r\n' + end + suffix);
    const appended = mergeInstructionFileContent(prefix, '新增');
    expect(appended.startsWith(prefix)).toBe(true);
    expect(mergeInstructionFileContent(appended, '新增')).toBe(appended);
    for (const bad of [prefix + begin, end + begin, existing + begin + end, prefix + end]) {
      expect(() => mergeInstructionFileContent(bad, '更新')).toThrow(/markers/);
    }
  }
});

it('UT-S20-53 资产预检不接管用户技能、扩展、第三方 Hook 或 Codex 商店', () => {
  put(market, '{"plugins":[{"name":"用户"}]}');
  put('.pi/extensions/user.ts', '用户扩展');
  put(hooks, { team: { enabled: false } });
  const before = snapshot();
  const files = plan('pi', 'antigravity').files;
  expect(files.has(market) || files.has('.pi/extensions/user.ts')).toBe(false);
  expect(JSON.parse(files.get(hooks)!.toString()).team.enabled).toBe(false);
  expect(snapshot()).toEqual(before);
  put(pi, '用户自有');
  expect(() => plan('pi')).toThrow(pi);
  unlinkSync(file(pi));
  put(skill, '同名用户技能');
  expect(() => plan('pi')).toThrow('.agents/skills/code-implementor');
  expect(read(skill)).toBe('同名用户技能');
  rmSync(file('.agents/skills'), { recursive: true });
  symlinkSync(base, file('.agents/skills'), 'dir');
  expect(() => plan('antigravity')).toThrow(/链接/);
  expect(read('.pi/extensions/user.ts')).toBe('用户扩展');
});

it('ST-S20-52 存量单端和全部工具接入，保留用户资产，冲突及中途失败不留半接入项目', () => {
  put('AGENTS.md', team);
  put('.pi/extensions/user.ts', '用户');
  put(market, '{"plugins":[]}');
  const text = start('adopt', 'pi');
  expect(text).toContain('openlogos change <slug>');
  expect(text).not.toContain('已授信');
  expect(parse(read(index)).modules[0]).toMatchObject({ bootstrap: 'adopted', lifecycle: 'launched', baseline_seed_state: 'required' });
  expect(read('src/main.js')).toBe('原有代码\r\n');
  expect(read('AGENTS.md').startsWith(team)).toBe(true);
  expect(read(market)).toBe('{"plugins":[]}');
  expect(read('.pi/extensions/user.ts')).toBe('用户');
  expect(existsSync(file('.pi/settings.json'))).toBe(false);
  expect(existsSync(file(hooks))).toBe(false);
  expect(status().pi.reason).toBe('not_observed');
  const repeat = exec(['adopt', '--ai-tool', 'pi']);
  expect(repeat.status).toBe(1);
  expect(repeat.stderr).toContain('openlogos init --ai-tool');
  sample('全部工具');
  const personal = join(base, '个人目录/plugins/openlogos');
  rollback(['adopt', '已有工程', '--ai-tool', 'all', '--locale', 'zh'], pi);
  expect(existsSync(personal)).toBe(false);
  start('adopt', 'all');
  expect(existsSync(join(personal, '.codex-plugin/plugin.json'))).toBe(true);
  unique();
  ok('sync');
  const synced = snapshot();
  ok('sync');
  expect(snapshot()).toEqual(synced);
  expect(read('src/main.js')).toBe('原有代码\r\n');
  expect(existsSync(file('.agents/plugins/openlogos/.codex-plugin/plugin.json'))).toBe(true);
  sample('冲突');
  put('AGENTS.md', team);
  const args = ['adopt', '已有工程', '--ai-tool', 'pi', '--locale', 'zh'];
  rollback(args, pi);
  expect(readdirSync(root).sort()).toEqual(['AGENTS.md', 'src']);
  for (const [target, content] of [['AGENTS.md', begin], [pi, '独立扩展']]) {
    put(target, content);
    const before = snapshot();
    const result = exec(args);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(target);
    expect(snapshot()).toEqual(before);
    put('AGENTS.md', team);
  }
}, 60_000);

it('UT-S08-115 按清单更新两处托管处理器，保留额外字段、第三方顺序和禁用值', () => {
  start('adopt', 'antigravity');
  const doc = json(hooks);
  const target = doc.openlogos.SessionStart[0];
  target.timeout = 6;
  const previous = sha(JSON.stringify(target));
  const old = json(owner);
  put(owner, { ...old, hook: previous });
  const third = { type: 'command', command: '用户命令', timeout: 15 };
  doc.openlogos.enabled = false;
  doc.openlogos.memo = '说明';
  doc.openlogos.SessionStart = [third, { ...target, enabled: false, note: '备注' }];
  doc.openlogos.PreToolUse[0].hooks = [third, { ...target }, { command: '后置' }];
  doc.team = { enabled: true };
  const raw = JSON.stringify(doc, null, 4).replaceAll('\n', '\r\n');
  put(hooks, raw);
  const first = plan('antigravity');
  expect(first.files.get(hooks)!.toString()).toBe(raw.replaceAll('"timeout": 6', '"timeout": 10'));
  put(hooks, first.files.get(hooks)!.toString());
  put(owner, first.files.get(owner)!.toString());
  expect(plan('antigravity').files.get(hooks)).toEqual(first.files.get(hooks));
  doc.openlogos.SessionStart = [{ ...target, command: '不属于 OpenLogos' }];
  for (const bad of ['{', '{"openlogos":{},"openlogos":{}}',
    '{"team":{"x":1,"x":2}}', JSON.stringify(doc)]) {
    put(hooks, bad);
    expect(() => plan('antigravity')).toThrow(hooks);
    expect(read(hooks)).toBe(bad);
  }
});

it('UT-S08-116 只升级有归属的原版和缺件，拒绝用户改动及越界归属清单', () => {
  both();
  const original = read(a);
  older();
  unlinkSync(file(pi));
  const before = snapshot();
  const planned = plan('antigravity', 'pi').files;
  expect(planned.get(a)!.toString()).toBe(original);
  expect(planned.get(pi)!.toString()).toContain('session_start');
  expect(snapshot()).toEqual(before);
  put(a, '本地修改');
  expect(() => plan('antigravity', 'pi')).toThrow(a);
  expect(read(a)).toBe('本地修改');
  put(a, original);
  expect(plan('antigravity', 'pi').files.get(a)!.toString()).toBe(original);
  const saved = json(owner);
  for (const key of ['../src/main.js', '.agents/skills/a/../../src/main.js', 'src/main.js', '/tmp/外部']) {
    put(owner, { ...saved, files: { ...saved.files, [key]: sha(read('src/main.js')) } });
    expect(() => plan('antigravity', 'pi')).toThrow(owner);
    expect(read('src/main.js')).toBe('原有代码\r\n');
  }
});

it('ST-S08-115 旧版双端连续同步幂等，用户文件及真实项目索引保留，旧会话不再有效', () => {
  put('AGENTS.md', team);
  both();
  older();
  const paths = ['.agents/skills/private/SKILL.md', '.agents/skills/code-implementor/用户.txt',
    '.pi/extensions/user.ts', '.agents/plugins/openlogos/用户说明', market, '.pi/settings.json'];
  for (const path of paths) put(path, path.endsWith('.json') ? '{"user":true}\r\n' : '用户内容\r\n');
  const bytes = paths.map(read);
  put('logos/resources/prd/1-product-requirements/core-88-requirements.md', '# 项目文档');
  const store = load(file('.agents/openlogos/evidence.cjs'));
  for (const host of ['pi', 'antigravity']) {
    const ticket = store.begin(host, '历史会话', 'tui');
    store.finish(ticket, 'check');
    expect(store.observe(root, host, run).kind).toBe('checked');
  }
  const tools = json(config).aiTool;
  ok('sync');
  const first = snapshot();
  ok('sync');
  expect(snapshot()).toEqual(first);
  expect(paths.map(read)).toEqual(bytes);
  expect(json(config).aiTool).toEqual(tools);
  expect(read('AGENTS.md').startsWith(team)).toBe(true);
  expect(read(index)).toContain('core-88-requirements.md');
  expect(json(stamp).managedAssetsHash).toBe(readBundledAssetManifest().payloadHash);
  for (const [rel, bytes] of plan('antigravity', 'pi').files) expect(readFileSync(file(rel)).equals(bytes), rel).toBe(true);
  unique();
  const result = status();
  for (const key of ['antigravity', 'pi']) {
    expect(result[key]).toMatchObject({ installation: 'current', reason: 'session_mismatch', unattended_ready: false });
  }
  // 未选两端的旧项目不因已有目录自动接入。
  put(config, { ...json(config), aiTool: ['other'] });
  put(hooks, '用户资产');
  ok('sync');
  expect(read(hooks)).toBe('用户资产');
  expect(status()).toBeUndefined();
}, 60_000);

it('ST-S08-116 后一端替换和同步戳读回失败都还原前态，解除故障后可重试', () => {
  both();
  older();
  put('AGENTS.md', team + begin + '\n旧说明\n' + end);
  const raw = json(config);
  delete raw.sourceRoots;
  put(config, raw);
  rollback(['sync'], pi);
  rollback(['sync'], stamp, 'readback');
  ok('sync');
  unique();
  expect(json(config).sourceRoots).toBeDefined();
  expect(status().pi.installation).toBe('current');
}, 60_000);

it('UT-S14-29 拟上线视图包含剩余 initial 模块的范围，计划不提交原生命周期', () => {
  for (const mixed of [false, true]) {
    const tools: Array<'antigravity' | 'pi'> = mixed ? ['antigravity', 'pi'] : ['pi'];
    const modules = [{ id: 'core', lifecycle: 'initial', paths: ['src/core'] }];
    if (mixed) modules.push({ id: 'mobile', lifecycle: 'initial', paths: ['app/mobile'] });
    put(index, stringify({ modules }));
    put(config, { aiTool: tools });
    const original = snapshot();
    const view = readLifecycleView(root, { launched: ['core'] });
    expect(view.kind).toBe(mixed ? 'mixed' : 'launched');
    const stage = join(base, mixed ? '混合视图' : '单模块视图');
    mkdirSync(stage);
    writeProjectInstructions(stage, 'zh', tools, view);
    const text = readFileSync(join(stage, 'AGENTS.md'), 'utf8');
    expect(text).toContain('openlogos change');
    expect(text.includes('app/mobile')).toBe(mixed);
    expect(text.split('.agents/skills/').length).toBeGreaterThan(1);
    const files = plan(...tools).files;
    expect([...files.keys()].filter(p => p === skill)).toEqual([skill]);
    expect(files.has(a)).toBe(mixed);
    expect(files.has(pi)).toBe(true);
    expect(snapshot()).toEqual(original);
  }
});

it('ST-S14-29 adopted 项目连续上线，保留用户说明和禁用 Hook，重新查询新会话', () => {
  put('AGENTS.md', team);
  both();
  const doc = json(hooks);
  doc.openlogos.enabled = false;
  put(hooks, doc);
  const before = read(hooks);
  expect(ok('launch')).toContain('禁用');
  const first = snapshot();
  expect(ok('launch')).toContain('变更管理已激活');
  expect(snapshot()).toEqual(first);
  expect(read(hooks)).toBe(before);
  expect(read('AGENTS.md').startsWith(team)).toBe(true);
  expect(read('AGENTS.md')).toContain('禁止修改任何源代码');
  unique();
  const store = load(file('.agents/openlogos/evidence.cjs'));
  store.begin('pi', '新的会话', 'tui');
  const guards = status();
  expect(guards.antigravity).toMatchObject({ reason: 'host_disabled', unattended_ready: false });
  expect(guards.pi).toMatchObject({ reason: 'awaiting_check', unattended_ready: false });
}, 60_000);

it('ST-S14-30 首次上线门禁有效，后端入口或生命周期提交失败均逆序回滚', () => {
  both('init');
  older();
  const before = snapshot();
  expect(exec(['launch']).status).toBe(1);
  expect(snapshot()).toEqual(before);
  put('logos/resources/verify/acceptance-report.md', 'PASS');
  put('logos/resources/verify/deployment-report.md', '已部署');
  put('logos/resources/verify/smoke-report.md', 'PASS');
  for (const rel of [pi, index]) {
    rollback(['launch'], rel);
    expect(parse(read(index)).modules[0].lifecycle).toBe('initial');
  }
  ok('launch');
  expect(parse(read(index)).modules[0].lifecycle).toBe('launched');
  expect(json(stamp).managedAssetsHash).toBe(readBundledAssetManifest().payloadHash);
  expect(status().pi.installation).toBe('current');
}, 60_000);
