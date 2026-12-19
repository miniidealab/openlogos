#!/usr/bin/env node
// 仅验证安装包内的协议和项目资产。真机的信任、工具执行和审批保留给人工验收。
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { recordSmokeNotApplicable, smokeResultPath } from './lib/smoke-not-applicable.mjs';
import { resolveGlobalEntry } from './smoke-verify-git-local-only.js';

const slug = 'antigravity-pi-adapters';
const version = '0.17.0';
const agy = '.agents/openlogos/antigravity.cjs';
const pi = '.pi/extensions/openlogos.ts';
const hooks = '.agents/hooks.json';
const owner = '.agents/openlogos/manifest.json';
const target = 'src/main.js';
const tests = new Map([['SMOKE-core-475', checkAntigravity], ['SMOKE-core-476', checkPi]]);
const text = name => readFileSync(name, 'utf8');
const json = name => JSON.parse(text(name));
const digest = name => createHash('sha256').update(readFileSync(name)).digest('hex');
function check(ok, message) {
  if (!ok) throw new Error(message);
}
function put(path, bytes) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes);
}

function project(tmp, name, entry) {
  const root = join(tmp, name);
  mkdirSync(root);
  const path = rel => join(root, rel);
  const env = { ...process.env, HOME: tmp, USERPROFILE: tmp, OPENLOGOS_DISABLE_CODEX_PERSONAL_SYNC: '1',
    OPENLOGOS_SKIP_CODEX_PLUGIN_INSTALL: '1', OPENLOGOS_GUARD_RUN_ID: randomBytes(16).toString('hex') };
  for (const key of Object.keys(env)) {
    if (key.startsWith('OPENLOGOS_SMOKE_') || key.startsWith('OPENLOGOS_DEPLOY_')) delete env[key];
  }
  const invoke = (script, args, input) => {
    const result = spawnSync(process.execPath, [script, ...args], {
      cwd: root, env, input, encoding: 'utf8', timeout: 30_000, windowsHide: true,
    });
    check(result.status === 0, (args[0] ?? 'Hook') + ' 退出异常，退出码 ' + result.status);
    return result.stdout;
  };
  const cli = (...args) => invoke(entry, args);
  check(cli('--version').trim() === version, '安装版本不符');
  const status = host => {
    const response = JSON.parse(cli('status', '--format', 'json'));
    const guard = response.data?.host_guards?.[host];
    check(response.command === 'status' && response.version === version && !response.error
      && guard?.unattended_ready === false, '状态信封缺失或错误声明无人值守');
    return guard;
  };
  function verifyFiles() {
    const doc = text(path('AGENTS.md'));
    check(doc.split('<!-- OPENLOGOS:BEGIN -->').length === 2 && doc.split('<!-- OPENLOGOS:END -->').length === 2
      && doc.includes('.agents/skills/'), '根说明缺失或重复');
    const manifest = json(path(owner));
    check(manifest.version === version, '归属版本不符');
    for (const rel of ['.agents/skills/code-implementor/SKILL.md', '.agents/skills/ui-ux-pro-max/scripts/search.py',
      '.agents/openlogos/guard.cjs', '.agents/openlogos/evidence.cjs', '.agents/openlogos/guard-post-check.cjs']) {
      check(manifest.files[rel] === digest(path(rel)), '运行依赖缺失或变动：' + rel);
    }
    return ['AGENTS.md', owner, hooks, ...Object.keys(manifest.files)].map(rel => digest(path(rel))).join(',');
  }
  function syncTwice() {
    cli('sync');
    const first = verifyFiles();
    cli('sync');
    check(first === verifyFiles(), '重复同步不幂等');
  }
  return { root, path, cli, invoke, env, status, syncTwice };
}

function checkAntigravity(tmp, entry, evidence) {
  for (const mode of ['init', 'adopt']) {
    const { root, path, invoke, cli, status, syncTwice } = project(tmp, mode + ' 空格', entry);
    const third = '"team": {"enabled": false, "SessionStart": [{"command": "保留"}]}';
    if (mode === 'adopt') {
      put(path(target), '原代码\n');
      put(path(hooks), '{' + third + '}\n');
    }
    cli(mode, '示例', '--locale', 'zh', '--ai-tool', 'antigravity');
    syncTwice();
    const registration = json(path(hooks)).openlogos;
    const starts = registration.SessionStart;
    const groups = registration.PreToolUse;
    check(starts.length === 1 && groups.length === 1 && groups[0].matcher === '*' && groups[0].hooks.length === 1,
      '启动或工具事件未唯一注册');
    const command = starts[0].command;
    check(command === groups[0].hooks[0].command && command.includes(path(agy)) && command.startsWith('node '), 'Hook 命令目标不符');
    const event = (name, tool) => JSON.parse(invoke(path(agy), [], JSON.stringify({
      hookEventName: name, cwd: root, workspacePaths: [root], conversationId: '临时协议会话',
      toolCall: tool && { id: '示例调用', name: tool, args: { path: target, content: '写入' } },
    })));
    const context = event('SessionStart').injectSteps?.[0]?.systemMessage?.systemMessage;
    check(context?.includes(mode === 'adopt' ? 'launched' : 'initial'), '启动阶段错误');
    check(event('PreToolUse', 'read_file').decision === 'allow', '读取被拒绝');
    const observed = status('antigravity');
    check(observed.installation === 'current' && observed.session === 'checked' && observed.reason === 'partial_guard',
      '没有报告项目 Hook 的能力限制');
    evidence.push(mode + ':SessionStart=0,PreToolUse.read=0,' + observed.reason);
    if (mode === 'init') continue;
    check(text(path(hooks)).includes(third), '第三方 Hook 被改写');
    const before = digest(path(target));
    const denied = event('PreToolUse', 'write_file');
    if (denied.decision === 'allow') put(path(target), '写入');
    const after = digest(path(target));
    evidence.push('entry=' + agy, 'PreToolUse.write=0', 'before=' + before, 'after=' + after);
    check(denied.decision === 'deny' && typeof denied.reason === 'string' && denied.reason.trim() && before === after,
      '已上线无提案写入未被明确拒绝');
    const cfg = json(path(hooks));
    cfg.openlogos.enabled = false;
    put(path(hooks), JSON.stringify(cfg));
    cli('sync');
    const disabled = status('antigravity');
    check(json(path(hooks)).openlogos.enabled === false && disabled.reason === 'host_disabled', '禁用设置未保留');
    evidence.push('disabled=' + disabled.reason);
  }
}

// 使用真实安装的扩展源文件。仅转译类型，模块相对路径仍以样本项目的扩展目录为基准。
async function loadExtension(source) {
  const ts = createRequire(new URL('../cli/package.json', import.meta.url))('typescript');
  const module = ts.transpileModule(text(source), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const compiled = source + '.fixture.mjs';
  put(compiled, module.outputText);
  try { return (await import(pathToFileURL(compiled).href)).default; }
  finally { unlinkSync(compiled); }
}

async function checkPi(tmp, entry, evidence) {
  const { path, cli, env, root, status, syncTwice } = project(tmp, '扩展共存', entry);
  const existing = [target, '.pi/extensions/local.ts', '.agents/skills/user/SKILL.md',
    '.agents/plugins/openlogos/local.txt', '.agents/plugins/marketplace.json', '.pi/settings.json'];
  for (const file of existing) put(path(file), file.endsWith('.json') ? '{}\r\n' : '用户内容\r\n');
  const original = existing.map(rel => digest(path(rel)));
  cli('adopt', '示例', '--locale', 'zh', '--ai-tool', 'pi');
  check(!existsSync(path(hooks)) && status('pi').reason === 'not_observed', '单端接入错误声明已观测');
  cli('init', '--ai-tool', 'antigravity');
  syncTwice();
  check(existing.every((rel, i) => digest(path(rel)) === original[i]), '用户文件被改写');
  check(status('antigravity').installation === 'current', '追加宿主未正确安装');
  const register = await loadExtension(path(pi));
  const callbacks = new Map();
  const calls = {};
  const api = { on(name, callback) {
    check(!callbacks.has(name), '重复注册扩展事件');
    callbacks.set(name, callback);
  } };
  register(api);
  register(api);
  const events = ['session_start', 'before_agent_start', 'tool_call', 'session_shutdown'];
  check(callbacks.size === events.length && events.every(name => callbacks.has(name)), '扩展事件注册不完整');
  let confirmations = 0;
  const ctx = { cwd: root, mode: 'tui', sessionManager: { getSessionId: () => '临时扩展会话' },
    hasUI: true, ui: { confirm: async () => { confirmations++; return false; } } };
  const fire = (name, event = {}) => {
    calls[name] = (calls[name] ?? 0) + 1;
    return callbacks.get(name)(event, ctx);
  };
  const tool = (toolName, input) => fire('tool_call', { toolName, input, toolCallId: '工具调用' });
  const saved = process.env.OPENLOGOS_GUARD_RUN_ID;
  try {
    process.env.OPENLOGOS_GUARD_RUN_ID = env.OPENLOGOS_GUARD_RUN_ID;
    await fire('session_start');
    const prompt = (await fire('before_agent_start', { systemPrompt: '用户提示' })).systemPrompt;
    check(prompt.startsWith('用户提示') && prompt.includes('launched'), '原提示或当前阶段丢失');
    check(await tool('read', { path: target }) === undefined, '读取未交给宿主');
    const denied = await tool('write', { path: target, content: '写入' });
    if (!denied?.block) put(path(target), '写入');
    check(denied?.block === true && typeof denied.reason === 'string' && denied.reason.trim(), '未明确阻断写入');
    // 只传递事件，不执行被询问的命令。
    const cancelled = await tool('bash', { command: 'openlogos verify' });
    check(confirmations === 1 && cancelled?.block === true && cancelled.reason, '取消未生效');
    const after = digest(path(target));
    evidence.push('entry=' + pi, 'before=' + original[0], 'after=' + after, 'cancel=' + confirmations);
    check(after === original[0], '工具调用改变了目标');
    const observed = status('pi');
    check(observed.session === 'checked' && observed.reason === 'capability_unverified', '未实测的宿主模式判定错误');
    await fire('session_start', { reason: 'reload' });
    const reloaded = status('pi');
    check(reloaded.session === 'loaded' && reloaded.reason === 'awaiting_check', '重载复用了旧检查');
    await fire('session_shutdown');
    unlinkSync(path(pi));
    const missing = status('pi');
    check(missing.installation === 'missing' && missing.reason === 'asset_missing', '未识别扩展缺失');
    evidence.push('events=' + JSON.stringify(calls), observed.reason, reloaded.reason, missing.reason);
  } finally {
    if (saved === undefined) delete process.env.OPENLOGOS_GUARD_RUN_ID;
    else process.env.OPENLOGOS_GUARD_RUN_ID = saved;
  }
}

function deployment(root) {
  const ledger = join(root, 'logos/.openlogos-runtime/deployments.jsonl');
  const receipt = json(join(root, 'logos/.openlogos-runtime/local-install/last-deploy.json'));
  const rows = text(ledger).split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
  const last = rows.filter(row => row.kind === 'deploy' && row.environment === 'test' && row.result === 'done').at(-1);
  check(last?.slug === slug && last.rollback !== true && last.deploy_id && last.deploy_id === receipt.deploy_id
    && last.ref && last.ref === receipt.ref && receipt.result === 'done' && receipt.environment === 'test',
    '部署账本与本次 test 回执不匹配');
  const { entry } = resolveGlobalEntry();
  check(entry && entry === receipt.entry_realpath && digest(entry) === receipt.candidate_entry_sha256
    && receipt.candidate_version === version && json(join(root, 'cli/package.json')).version === version,
    '全局入口、制品摘要或候选版本不符');
  return { entry, deployId: last.deploy_id };
}

async function execute(resolveInstall, output, environment) {
  let failed = false;
  mkdirSync(dirname(output), { recursive: true });
  for (const [id, test] of tests) {
    const start = Date.now();
    const evidence = [];
    let tmp;
    let error;
    try {
      const { entry, deployId } = resolveInstall();
      if (deployId) evidence.push('deploy_id=' + deployId);
      const pkg = dirname(dirname(entry));
      check(json(join(pkg, 'package.json')).name === '@miniidealab/openlogos'
        && json(join(pkg, 'package.json')).version === version
        && json(join(pkg, 'asset-manifest.json')).version === version, '安装包版本不一致');
      evidence.push('version=' + version, 'entry_sha256=' + digest(entry));
      tmp = realpathSync(mkdtempSync(join(tmpdir(), 'openlogos-host-smoke-')));
      await test(tmp, entry, evidence);
    } catch (e) {
      error = e?.code || e?.message || '安装态检查异常';
    } finally {
      try { if (tmp) rmSync(tmp, { recursive: true, force: true }); }
      catch { error = error || '清理临时项目失败'; }
    }
    const row = { id, status: error ? 'fail' : 'pass', timestamp: new Date().toISOString(),
      duration_ms: Date.now() - start, environment, detail: error || '安装态项目检查通过', evidence };
    if (environment === 'test-local-global') row.target_environment = 'test';
    appendFileSync(output, JSON.stringify(row) + '\n');
    if (error) {
      failed = true;
      console.error(id + ' 检查未通过：' + error);
    }
  }
  return !failed;
}

// 预检用隔离安装包和独立结果文件，不写正式部署的验收结果。
export async function preflight(entry, output) {
  const outside = name => {
    const rel = relative(realpathSync(process.cwd()), realpathSync(name));
    return rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel);
  };
  check(outside(entry) && outside(dirname(output)) && !existsSync(output), '预检须使用项目外的安装包和新结果文件');
  return execute(() => ({ entry: realpathSync(entry) }), output, 'isolated-package-preflight');
}

async function main() {
  const root = process.cwd();
  const guard = join(root, 'logos/.openlogos-guard');
  if ((process.env.OPENLOGOS_SMOKE_ENV && process.env.OPENLOGOS_SMOKE_ENV !== 'test')
      || !existsSync(guard) || json(guard).activeChange !== slug) {
    recordSmokeNotApplicable([...tests.keys()], { reason: '非本提案的本机安装态验收', missing: ['active-change-or-test'] });
    return;
  }
  if (!await execute(() => deployment(root), smokeResultPath(root), 'test-local-global')) process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) await main();
