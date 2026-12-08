#!/usr/bin/env node
/**
 * SMOKE-core-400～SMOKE-core-403：0.16.34 guard 事后检查排除运行时目录的**安装态**取证（提案 guard-runtime-state-exempt）。
 * 规格：logos/resources/test/smoke/core-smoke-test-cases.md「OpenLogos 0.16.34 guard 事后检查排除运行时目录安装态 smoke（SMOKE-core-400～403）」；
 * 部署：core-01-deployment-plan.md「OpenLogos 0.16.34 本机测试环境发布（guard-runtime-state-exempt）」。
 *
 *   - SMOKE-core-400：安装态版本、制品身份与托管引擎副本（项目内副本与全局包内随包引擎逐字节相同）。
 *   - SMOKE-core-401：只读命令期间的 watcher 写入不被报告。
 *   - SMOKE-core-402：同期受保护文件照常报告，restore 只针对它，且恢复后 watcher 文件不变。
 *   - SMOKE-core-403：运行时目录下的 git 排除文件（core.excludesFile）照常受检。
 *
 * **入口判断次序**（规格「四、自动化与证据要求」）：
 *   ① 宿主已指定 OPENLOGOS_SMOKE_ENV 且不是 test → 为全部 owned ID 写带原因的显式 skip（env-not-test），以 0 退出；
 *   ② 适用窗口：活跃变更为本提案，或 OPENLOGOS_GRSE_SMOKE=1；窗口外写 skip；
 *   ③ 部署前置：没有本提案在 test 的成功 deploy 写显式 skip；有记录时回执须同一 deploy_id、result=done、environment=test、
 *      candidate_version 等于源码候选版本与 APPROVED_VERSION、entry_realpath 为非空绝对路径，否则 fail。
 *
 * runner 以 hook 输入 JSON 直接调用一次性项目内经 sync 部署的 .claude/openlogos/bin/guard-check 与 guard-post-check.cjs，
 * 不经 AI 工具调用；「watcher 写入」以在两次 hook 调用之间改写实例文件模拟。子进程在独立进程组中运行并限时 120 秒。
 * 全部写入只在一次性目录内，结束即删除；对全局安装态只读。环境变量一律使用 OPENLOGOS_GRSE_ 前缀。
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as nodeFs from 'node:fs';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { exitNotApplicable, recordSmokeNotApplicable } from './lib/smoke-not-applicable.mjs';
import { assetManifestVerdict, candidateVersion, installedVersionProblem, receiptEntryProblem, writeAll } from './smoke-runner-discovery.js';
import { resolveGlobalEntry } from './smoke-verify-git-local-only.js';

export const SLUG = 'guard-runtime-state-exempt';
/** 本次批准的目标版本（需求 AC-GUARD-RT-08）：装入其他版本号时不算达成。 */
export const APPROVED_VERSION = '0.16.34';
export const OWNED = ['SMOKE-core-400', 'SMOKE-core-401', 'SMOKE-core-402', 'SMOKE-core-403'];
const ENVIRONMENT = 'local-global-temp-project';
const DEPLOY_LEDGER = 'logos/.openlogos-runtime/deployments.jsonl';
const DEPLOY_RECEIPT = 'logos/.openlogos-runtime/local-install/last-deploy.json';
const DEPLOY_ENV = 'test';
const INST = 'logos/.runtime/archive-watch/v1/instances';
const GUARD_REL = '.claude/openlogos/bin/guard-check';
const ENGINE_REL = '.claude/openlogos/bin/guard-post-check.cjs';
const PENDING_REL = 'logos/.openlogos-runtime/pending-reports.jsonl';
const CHILD_TIMEOUT_MS = (() => {
  const v = Number(process.env.OPENLOGOS_GRSE_SMOKE_CHILD_TIMEOUT_MS);
  return Number.isFinite(v) && v > 0 && v < 120_000 ? v : 120_000;
})();

const repoRoot = process.cwd();
const resultPath = resolve(repoRoot, process.env.OPENLOGOS_SMOKE_RESULT_PATH || 'logos/resources/verify/smoke-results.jsonl');
const TARGET_ENV = process.env.OPENLOGOS_SMOKE_ENV || null;

function activeChange() {
  try { return JSON.parse(readFileSync(join(repoRoot, 'logos', '.openlogos-guard'), 'utf8')).activeChange || null; } catch { return null; }
}

/** 部署前置：没有成功部署记录 → { missing }（显式 skip）；有记录但回执与候选不符 → { problem }（fail）；否则 { receipt }。 */
export function deployedCandidate(root = repoRoot, slug = SLUG, readVersion = () => candidateVersion(root)) {
  const ledgerPath = join(root, DEPLOY_LEDGER);
  const rows = existsSync(ledgerPath)
    ? readFileSync(ledgerPath, 'utf8').split('\n').filter(Boolean).flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } })
    : [];
  const deploys = rows.filter(r => r.kind === 'deploy' && r.slug === slug && r.environment === DEPLOY_ENV && r.result === 'done' && r.rollback !== true);
  const last = deploys[deploys.length - 1];
  if (!last) return { missing: `部署账本 ${DEPLOY_LEDGER} 中没有本提案 ${slug} 在 ${DEPLOY_ENV} 的成功部署记录` };
  let version = null;
  try { version = readVersion(); } catch (e) { return { problem: `源码候选版本不可读：${e instanceof Error ? e.message : String(e)}` }; }
  if (!version) return { problem: `已有 ${slug} 的成功部署记录（deploy_id ${last.deploy_id}），但源码候选版本不可读` };
  const receiptPath = join(root, DEPLOY_RECEIPT);
  if (!existsSync(receiptPath)) return { problem: `本提案已有成功部署记录（deploy_id ${last.deploy_id}），但缺少部署回执 ${DEPLOY_RECEIPT}` };
  let receipt;
  try { receipt = JSON.parse(readFileSync(receiptPath, 'utf8')); } catch (e) { return { problem: `部署回执无法解析：${e instanceof Error ? e.message : String(e)}` }; }
  const mismatch = [];
  if (receipt.deploy_id !== last.deploy_id) mismatch.push(`deploy_id 回执=${receipt.deploy_id} 账本=${last.deploy_id}`);
  if (receipt.result !== 'done') mismatch.push(`回执 result=${receipt.result}`);
  if (receipt.environment !== DEPLOY_ENV) mismatch.push(`回执 environment=${receipt.environment}`);
  if (receipt.candidate_version !== version) mismatch.push(`回执 candidate_version=${receipt.candidate_version}，源码候选版本=${version}`);
  if (typeof receipt.entry_realpath !== 'string' || receipt.entry_realpath === '' || !isAbsolute(receipt.entry_realpath)) {
    mismatch.push(`回执 entry_realpath 不是非空绝对路径：${JSON.stringify(receipt.entry_realpath ?? null)}`);
  }
  if (receipt.candidate_version !== APPROVED_VERSION) mismatch.push(`回执 candidate_version=${receipt.candidate_version}，本次批准的目标版本=${APPROVED_VERSION}`);
  if (mismatch.length > 0) return { problem: `本次成功部署回执与候选不符：${mismatch.join('；')}` };
  return { receipt };
}

const scopes = [];
const CASE_TRACE = [];
const CASE_FIXTURES = [];
const tempDir = tag => { const d = realpathSync(mkdtempSync(join(tmpdir(), `openlogos-smoke-grse-${tag}-`))); scopes.push(d); return d; };
function put(root, rel, content) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
}
const sha256 = buf => createHash('sha256').update(buf).digest('hex');
const GIT_LOCATION_ENV_KEYS = [
  'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_COMMON_DIR',
  'GIT_NAMESPACE', 'GIT_PREFIX', 'GIT_CEILING_DIRECTORIES', 'GIT_CONFIG', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_SYSTEM',
  'GIT_CONFIG_COUNT', 'GIT_CONFIG_PARAMETERS',
];
/** 子进程环境：不带入宿主的 smoke / verify / guard 测试变量与 git 定位变量。 */
export function cleanEnv(extra = {}) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key === 'OPENLOGOS_SMOKE_RESULT_PATH' || key === 'OPENLOGOS_SMOKE_ENV' || key === 'OPENLOGOS_SMOKE_MODULE' || key.startsWith('OPENLOGOS_GRSE_')) delete env[key];
    if (key.startsWith('OPENLOGOS_VERIFY_') || key.startsWith('OPENLOGOS_TEST_') || key.startsWith('OPENLOGOS_SELECTED_')) delete env[key];
    if (key === 'OPENLOGOS_STDIO_TRACE' || key.startsWith('OPENLOGOS_GUARD_') || key.startsWith('VITEST') || key === 'NODE_OPTIONS') delete env[key];
    if (GIT_LOCATION_ENV_KEYS.includes(key) || /^GIT_CONFIG_(KEY|VALUE)_\d+$/.test(key) || key === 'CLAUDE_PROJECT_DIR') delete env[key];
  }
  return { ...env, NO_COLOR: '1', ...extra };
}
function runChild(cmd, args, { cwd, env, input = '' }) {
  return new Promise(resolvePromise => {
    let stdout = ''; let stderr = ''; let settled = false;
    const finish = r => { if (!settled) { settled = true; clearTimeout(timer); resolvePromise({ stdout, stderr, ...r }); } };
    let child;
    try { child = spawn(cmd, args, { cwd, env, detached: true, stdio: ['pipe', 'pipe', 'pipe'] }); } catch (error) { finish({ status: null, signal: null, error }); return; }
    const timer = setTimeout(() => {
      try { process.kill(-child.pid, 'SIGKILL'); } catch { try { child.kill('SIGKILL'); } catch { /* 已退出 */ } }
      child.stdout?.destroy(); child.stderr?.destroy();
      finish({ status: null, signal: 'SIGKILL', timedOut: true });
    }, CHILD_TIMEOUT_MS);
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', d => { stdout += d; });
    child.stderr.on('data', d => { stderr += d; });
    child.on('error', error => finish({ status: null, signal: null, error }));
    child.on('close', (status, signal) => finish({ status, signal }));
    child.stdin.on('error', () => { /* 子进程先于读取 stdin 退出时写入会报 EPIPE；结果以 close 事件为准 */ });
    child.stdin.end(input);
  });
}
/** 执行子进程并按预期退出码判定（expectExit 为数组时取其中之一）；完整输入与输出记入本用例的命令轨迹。 */
async function expectRun(label, cmd, args, { cwd, env, input = '', expectExit = 0 }) {
  const r = await runChild(cmd, args, { cwd, env, input });
  CASE_TRACE.push({ label, args, input, status: r.status ?? null, signal: r.signal ?? null, timedOut: r.timedOut === true, stdout: r.stdout || '', stderr: r.stderr || '' });
  if (r.timedOut) throw new Error(`${label} 超过 ${CHILD_TIMEOUT_MS / 1000} 秒未返回，已强制终止其进程组，判失败、不重试`);
  if (r.error) throw new Error(`${label} 启动失败：${r.error.message}`);
  if (r.signal) throw new Error(`${label} 被信号 ${r.signal} 终止，判失败`);
  const okCodes = Array.isArray(expectExit) ? expectExit : [expectExit];
  if (!okCodes.includes(r.status)) throw new Error(`${label} 退出码 ${r.status}，预期 ${okCodes.join(' 或 ')}：${(r.stderr || r.stdout || '').slice(0, 300)}`);
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}
const cli = (entry, cwd, args) => expectRun(`全局 CLI ${args.join(' ')}`, process.execPath, [entry, ...args], {
  cwd, env: cleanEnv({ OPENLOGOS_CODEX_PERSONAL_HOME: join(cwd, '.codex-home') }),
});
const GIT_ID = { GIT_AUTHOR_NAME: 'grse', GIT_AUTHOR_EMAIL: 'grse@example.invalid', GIT_COMMITTER_NAME: 'grse', GIT_COMMITTER_EMAIL: 'grse@example.invalid' };
const git = (root, args, expectExit = 0) => expectRun(`git ${args.join(' ')}`, 'git', args, { cwd: root, env: cleanEnv(GIT_ID), expectExit });

const fail = (message, evidence = []) => Object.assign(new Error(message), { evidence });
const check = (ok, message, evidence) => { if (!ok) throw fail(message, evidence); };

/** hook 调用：输入为 Claude Code 真实字段的 JSON；cwd 与 CLAUDE_PROJECT_DIR 为一次性项目根。 */
function hookInput(root, extra) {
  return JSON.stringify({ session_id: 'grse-smoke', transcript_path: join(root, '.t.jsonl'), cwd: root, permission_mode: 'default', ...extra });
}
let idSeq = 0;
const nextId = () => { idSeq += 1; return `toolu_grse_${process.pid}_${idSeq}`; };
const preToolUse = (root, command, id) => expectRun(`PreToolUse Bash ${command}`, 'bash', [join(root, GUARD_REL)], {
  cwd: root, env: cleanEnv({ CLAUDE_PROJECT_DIR: root }),
  input: hookInput(root, { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, tool_use_id: id }),
});
const postToolUse = (root, command, id, expectExit) => expectRun(`PostToolUse Bash ${command}`, 'node', [join(root, ENGINE_REL), 'check'], {
  cwd: root, env: cleanEnv({ CLAUDE_PROJECT_DIR: root }), expectExit,
  input: hookInput(root, { hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command }, tool_use_id: id, tool_response: { stdout: '', stderr: '', interrupted: false } }),
});
const stopHook = (root, expectExit) => expectRun('Stop', 'node', [join(root, ENGINE_REL), 'check', '--stop'], {
  cwd: root, env: cleanEnv({ CLAUDE_PROJECT_DIR: root }), expectExit,
  input: hookInput(root, { hook_event_name: 'Stop', stop_hook_active: false }),
});
const hasRecord = (root, id) => existsSync(join(root, 'logos/.openlogos-runtime/guard-records', `${id}.json`));
const pendingPaths = root => (existsSync(join(root, PENDING_REL))
  ? readFileSync(join(root, PENDING_REL), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l).path) : []);
/** 事后检查的阻断反馈：stdout 为 { reason } JSON。 */
function reasonOf(r, label) {
  try { return String(JSON.parse(r.stdout).reason || ''); } catch { throw fail(`${label} 的 stdout 不是 { reason } JSON：${r.stdout.slice(0, 200)}`); }
}
const restoreLines = text => text.split('\n').map(l => l.trim()).filter(l => / restore \S+ -- /.test(l));

/**
 * 夹具 W：经被测 CLI 的 init（claude-code）建立项目，单模块 core launched，已跟踪源码 src/a.ts，git 提交后执行一次 sync
 * 部署托管的 guard 副本；之后建立 watcher 实例文件 w1.json（logos/.runtime/ 不被忽略）。
 */
export async function fixtureW(entry, tag) {
  const root = tempDir(tag);
  CASE_FIXTURES.push({ tag, root });
  await cli(entry, root, ['init', `grse-${tag}`, '--locale', 'zh', '--ai-tool', 'claude-code']);
  put(root, 'logos/logos-project.yaml', 'project:\n  name: "grse-smoke"\nmodules:\n  - id: core\n    name: Core\n    lifecycle: launched\nscenario_counter:\n  next_id: 40\nresource_index: []\n');
  put(root, 'src/a.ts', 'export const a = 1;\n');
  await git(root, ['init', '-q']);
  await git(root, ['add', '-A']);
  await git(root, ['commit', '-q', '-m', 'grse fixture']);
  await cli(entry, root, ['sync']);
  for (const rel of [GUARD_REL, ENGINE_REL]) check(existsSync(join(root, rel)), `sync 之后缺少托管副本 ${rel}`, []);
  check(!existsSync(join(root, 'logos/.openlogos-guard')), '夹具不应有活跃提案', []);
  put(root, `${INST}/w1.json`, '{"pid":1}\n');
  const ignored = await git(root, ['check-ignore', '-q', `${INST}/w1.json`], [0, 1]);
  check(ignored.status === 1, '夹具中 logos/.runtime/ 被 git 忽略，无法复现缺陷场景', []);
  return { tag, root };
}

/** 失败证据：本用例每次 hook 调用的输入与完整输出、待报告队列原文与相关文件的 SHA-256。 */
export function failureArtifacts(fixtures = CASE_FIXTURES, trace = CASE_TRACE) {
  const lines = [];
  for (const fx of fixtures) {
    const pend = join(fx.root, PENDING_REL);
    lines.push(`artifact.fixture[${fx.tag}].pending=${existsSync(pend) ? readFileSync(pend, 'utf8') : '（缺失：没有待报告队列）'}`);
    for (const rel of ['src/a.ts', `${INST}/w1.json`, 'logos/.runtime/excludes']) {
      const abs = join(fx.root, rel);
      lines.push(`artifact.fixture[${fx.tag}].sha256[${rel}]=${existsSync(abs) ? sha256(readFileSync(abs)) : '（不存在）'}`);
    }
  }
  trace.forEach((c, i) => {
    lines.push(`artifact.command[${i}]=${JSON.stringify({ label: c.label, args: c.args, input: c.input, status: c.status, signal: c.signal, timed_out: c.timedOut, stdout: c.stdout, stderr: c.stderr })}`);
  });
  return lines;
}
export function cleanupScopes() {
  while (scopes.length) rmSync(scopes.pop(), { recursive: true, force: true });
}
function packageRoot(entry) {
  let dir = dirname(entry);
  for (let i = 0; i < 8; i += 1) {
    if (existsSync(join(dir, 'package.json')) && existsSync(join(dir, 'asset-manifest.json'))) return dir;
    dir = dirname(dir);
  }
  return null;
}

let DEPLOYED = null;
export const IDENTITY_CASE = 'SMOKE-core-400';

/** 批准版本、全局版本、部署回执与源码候选版本四者必须相等。 */
export function approvedVersionProblem(installed, receipt, source, approved = APPROVED_VERSION) {
  const mismatch = [];
  if (installed !== approved) mismatch.push(`全局 --version=${installed}`);
  if (receipt?.candidate_version !== approved) mismatch.push(`部署回执 candidate_version=${receipt?.candidate_version ?? null}`);
  if (source !== approved) mismatch.push(`源码候选版本=${source}`);
  return mismatch.length > 0 ? `装入的版本不是本次批准的目标版本 ${approved}：${mismatch.join('；')}` : null;
}

export const CASES = {
  'SMOKE-core-400': async (entry) => {
    const evidence = [`entry_realpath=${entry}`];
    const problems = [];
    const version = (await cli(entry, tempDir('ver'), ['--version'])).stdout.trim();
    let source = null;
    try { source = candidateVersion(repoRoot); } catch { /* 下方判定 */ }
    evidence.push(`approved=${APPROVED_VERSION}`, `version=${version}`, `source_candidate=${source}`, `receipt_candidate=${DEPLOYED.candidate_version}`, `deploy_id=${DEPLOYED.deploy_id}`);
    const ap = approvedVersionProblem(version, DEPLOYED, source);
    if (ap) problems.push(ap);
    const vp = installedVersionProblem(version, DEPLOYED);
    if (vp) problems.push(vp);
    const ep = receiptEntryProblem(DEPLOYED, entry);
    if (ep) problems.push(ep);
    const pkg = packageRoot(entry);
    if (!pkg) throw new Error(`无法从 ${entry} 定位安装包根`);
    const manifest = JSON.parse(readFileSync(join(pkg, 'asset-manifest.json'), 'utf8'));
    const lib = await import(pathToFileURL(join(pkg, 'dist/lib/asset-manifest.js')).href);
    const verdict = assetManifestVerdict(lib.validateAssetManifest, manifest, pkg);
    evidence.push(...verdict.evidence);
    if (!verdict.ok) problems.push(verdict.problem);
    check(problems.length === 0, problems.join('；'), evidence);
    const fx = await fixtureW(entry, 'id');
    const bundled = join(pkg, 'claude-plugin-template', 'bin', 'guard-post-check.cjs');
    check(existsSync(bundled), `全局包内缺少随包引擎 ${bundled}`, evidence);
    const a = sha256(readFileSync(join(fx.root, ENGINE_REL)));
    const b = sha256(readFileSync(bundled));
    evidence.push(`managed_engine_sha256=${a}`, `bundled_engine_sha256=${b}`);
    check(a === b, '项目内托管的引擎副本与全局包内随包引擎不一致', evidence);
    return { detail: `安装态为批准版本 ${APPROVED_VERSION}，制品身份与回执一致，sync 部署的引擎副本与随包引擎逐字节相同`, evidence };
  },

  'SMOKE-core-401': async (entry) => {
    const { root } = await fixtureW(entry, 'quiet');
    const id = nextId();
    await preToolUse(root, 'node --version', id);
    check(hasRecord(root, id), 'PreToolUse 没有建立执行记录（node --version 应在只读快照豁免名单之外）', []);
    put(root, `${INST}/w1.json`, '{"pid":2}\n');
    put(root, `${INST}/w2.json`, '{"pid":3}\n');
    const post = await postToolUse(root, 'node --version', id, 0);
    const stop = await stopHook(root, 0);
    const evidence = [`post.stderr=${post.stderr}`, `stop.stderr=${stop.stderr}`, `pending=${JSON.stringify(pendingPaths(root))}`];
    for (const [label, r] of [['PostToolUse', post], ['Stop', stop]]) {
      check(!/restore/.test(r.stdout + r.stderr), `${label} 输出中出现了 restore 建议`, evidence);
      check(!(r.stdout + r.stderr).includes('logos/.runtime'), `${label} 输出中出现了运行时目录的路径`, evidence);
    }
    check(!pendingPaths(root).some(p => p.startsWith('logos/.runtime')), '待报告队列中有运行时目录的路径', evidence);
    return { detail: '只读命令期间 watcher 的写入没有被报告，也没有 restore 建议', evidence };
  },

  'SMOKE-core-402': async (entry) => {
    const { root } = await fixtureW(entry, 'report');
    const before = readFileSync(join(root, 'src/a.ts'));
    const id = nextId();
    await preToolUse(root, 'node build.js', id);
    check(hasRecord(root, id), 'PreToolUse 没有建立执行记录', []);
    put(root, `${INST}/w1.json`, '{"pid":4}\n');
    put(root, 'src/a.ts', 'export const a = 2;\n');
    const post = await postToolUse(root, 'node build.js', id, 2);
    const reason = reasonOf(post, 'PostToolUse');
    const lines = restoreLines(reason);
    const evidence = [`reason=${reason}`];
    check(reason.includes('src/a.ts'), '报告中没有 src/a.ts', evidence);
    check(!reason.includes('logos/.runtime'), '报告中出现了运行时目录的路径', evidence);
    check(lines.length === 1 && lines[0].endsWith(' -- src/a.ts'), `restore 命令应恰有一条且针对 src/a.ts，实际：${JSON.stringify(lines)}`, evidence);
    await expectRun('restore src/a.ts', 'bash', ['-c', lines[0]], { cwd: root, env: cleanEnv({ CLAUDE_PROJECT_DIR: root }) });
    check(readFileSync(join(root, 'src/a.ts')).equals(before), '执行 restore 后 src/a.ts 没有回到执行前字节', evidence);
    check(readFileSync(join(root, INST, 'w1.json'), 'utf8') === '{"pid":4}\n', 'restore 改动了 watcher 文件', evidence);
    return { detail: '同期受保护文件照常报告，restore 只针对它，恢复后 watcher 文件保持不变', evidence };
  },

  'SMOKE-core-403': async (entry) => {
    const { root } = await fixtureW(entry, 'excludes');
    put(root, 'logos/.runtime/excludes', '*.tmp\n');
    await git(root, ['config', 'core.excludesFile', 'logos/.runtime/excludes']);
    const id = nextId();
    await preToolUse(root, 'node build.js', id);
    check(hasRecord(root, id), 'PreToolUse 没有建立执行记录', []);
    put(root, `${INST}/w1.json`, '{"pid":5}\n');
    put(root, 'logos/.runtime/excludes', '*.tmp\n*.bak\n');
    const post = await postToolUse(root, 'node build.js', id, 2);
    const reason = reasonOf(post, 'PostToolUse');
    const lines = restoreLines(reason);
    const evidence = [`reason=${reason}`];
    check(reason.includes('logos/.runtime/excludes'), '报告中没有 logos/.runtime/excludes', evidence);
    check(!reason.includes(`${INST}/w1.json`), '报告中出现了 watcher 实例文件', evidence);
    check(lines.length === 1 && lines[0].endsWith(' -- logos/.runtime/excludes'), `restore 命令应恰有一条且针对 logos/.runtime/excludes，实际：${JSON.stringify(lines)}`, evidence);
    return { detail: '运行时目录下作为 core.excludesFile 的文件照常受检，watcher 实例文件不报告', evidence };
  },
};

/**
 * 逐例分派。身份用例（SMOKE-core-400）是其余用例的前置条件：它失败时其余用例不执行，各写一条失败记录。
 */
export async function dispatchCases(entry, deployed, cases = CASES) {
  DEPLOYED = deployed;
  const out = new Map();
  const runOne = async id => {
    const started = Date.now();
    CASE_TRACE.length = 0;
    CASE_FIXTURES.length = 0;
    try {
      const r = await cases[id](entry);
      out.set(id, { status: 'pass', detail: r.detail, evidence: [`entry=${entry}`, ...r.evidence], duration_ms: Date.now() - started });
    } catch (error) {
      let artifacts = [];
      try { artifacts = failureArtifacts(); } catch (e) { artifacts = [`artifact.error=${e instanceof Error ? e.message : String(e)}`]; }
      out.set(id, { status: 'fail', detail: error instanceof Error ? error.message : String(error), evidence: [`entry=${entry}`, ...(error?.evidence ?? []), ...artifacts], duration_ms: Date.now() - started });
    }
  };
  await runOne(IDENTITY_CASE);
  const identity = out.get(IDENTITY_CASE);
  for (const id of OWNED) {
    if (id === IDENTITY_CASE) continue;
    if (identity.status !== 'pass') {
      out.set(id, { status: 'fail', detail: `安装态身份校验（${IDENTITY_CASE}）失败，本用例未执行：${identity.detail}`, evidence: [`entry=${entry}`, `blocked_by=${IDENTITY_CASE}`], duration_ms: 0 });
      continue;
    }
    await runOne(id);
  }
  return out;
}

const results = new Map();
function flush() {
  mkdirSync(dirname(resultPath), { recursive: true });
  const fd = nodeFs.openSync(resultPath, 'a');
  const timestamp = new Date().toISOString();
  try {
    for (const id of OWNED) {
      const row = results.get(id) ?? { status: 'fail', detail: '用例未执行到', evidence: [], duration_ms: 0 };
      const record = { id, status: row.status, timestamp, duration_ms: row.duration_ms, environment: ENVIRONMENT };
      if (row.status !== 'skip') record.target_environment = TARGET_ENV ?? DEPLOY_ENV;
      record.detail = row.detail;
      record.evidence = row.evidence;
      writeAll(nodeFs, fd, `${JSON.stringify(record)}\n`);
    }
  } finally {
    nodeFs.closeSync(fd);
  }
}

async function main() {
  // ① 目标环境优先
  if (TARGET_ENV && TARGET_ENV !== DEPLOY_ENV) {
    recordSmokeNotApplicable(OWNED, { reason: 'env-not-test', missing: [`OPENLOGOS_SMOKE_ENV=${DEPLOY_ENV}`], environment: ENVIRONMENT, repoRoot });
    console.log(`guard 事后检查排除运行时目录安装态 smoke 不适用于环境 ${TARGET_ENV}，已写显式 skip`);
    process.exit(0);
  }
  // ② 适用窗口
  if (activeChange() !== SLUG && process.env.OPENLOGOS_GRSE_SMOKE !== '1') {
    exitNotApplicable(OWNED, {
      reason: `非本案安装态验收窗口：需活跃变更 ${SLUG} 或 OPENLOGOS_GRSE_SMOKE=1`,
      missing: ['active-change', 'OPENLOGOS_GRSE_SMOKE'], environment: ENVIRONMENT, repoRoot,
    });
  }
  // ③ 部署前置
  const deployed = deployedCandidate(repoRoot);
  if (deployed.missing) exitNotApplicable(OWNED, { reason: deployed.missing, missing: ['deployment-record'], environment: ENVIRONMENT, repoRoot });
  let entry = null;
  try {
    if (deployed.problem) {
      for (const id of OWNED) results.set(id, { status: 'fail', detail: deployed.problem, evidence: [], duration_ms: 0 });
    } else {
      DEPLOYED = deployed.receipt;
      const resolved = resolveGlobalEntry();
      if (resolved.problem) {
        for (const id of OWNED) results.set(id, { status: 'fail', detail: resolved.problem, evidence: [], duration_ms: 0 });
      } else {
        entry = resolved.entry;
      }
    }
    if (entry) {
      for (const [id, row] of await dispatchCases(entry, DEPLOYED)) results.set(id, row);
    }
  } finally {
    flush();
    cleanupScopes();
  }
  const failed = OWNED.filter(id => results.get(id)?.status === 'fail');
  if (failed.length > 0) {
    console.error(`smoke 失败：${failed.join(', ')}`);
    for (const id of failed) console.error(`  ${id}: ${results.get(id)?.detail ?? '未执行'}`);
    process.exit(1);
  }
  console.log(`smoke 通过：${OWNED.join(', ')}`);
  process.exit(0);
}

function invokedAsEntry() {
  if (!process.argv[1]) return false;
  try { return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; }
}

if (invokedAsEntry()) await main();
