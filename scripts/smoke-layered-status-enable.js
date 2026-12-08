#!/usr/bin/env node
/**
 * SMOKE-core-385～SMOKE-core-392：0.16.32 分层验收开启与自检的**安装态**取证（提案 layered-status-enable）。
 * 规格：logos/resources/test/smoke/core-smoke-test-cases.md「OpenLogos 0.16.32 分层验收开启与自检安装态 smoke（SMOKE-core-385～392）」；
 * 部署：core-01-deployment-plan.md「OpenLogos 0.16.32 本机测试环境发布（layered-status-enable）」。
 *
 *   - SMOKE-core-385：安装态版本、制品身份与命令在位（批准版本、全局版本、部署回执、源码候选版本四者相等）。
 *   - SMOKE-core-386：未开启的项目，status 报告配置、主链路与空清单，且不写任何文件。
 *   - SMOKE-core-387：有阻塞项时 status 列出问题，enable 以相同的项拒绝且不写文件（主链路写错、verify 为字符串）。
 *   - SMOKE-core-388：enable 只写一个字段，重复执行零变化。
 *   - SMOKE-core-389：disable 只写回 false，重复执行零变化；文字不承诺全量。
 *   - SMOKE-core-390：普通提案的提案级验收后报告已收窄。
 *   - SMOKE-core-391：普通提案的提案级验收后报告未收窄。
 *   - SMOKE-core-392：存量项目未同步或注册缺失时开关命令拒绝、status 报告同一原因，同步后可用；已开启而主链路失效时以阻塞项为准。
 *
 * **入口判断次序**（规格「四、自动化与证据要求」）：
 *   ① 宿主已指定 OPENLOGOS_SMOKE_ENV 且不是 test → 为全部 owned ID 写带原因的显式 skip（env-not-test），以 0 退出；
 *   ② 适用窗口：活跃变更为本提案，或 OPENLOGOS_LSE_SMOKE=1；窗口外写 skip；
 *   ③ 部署前置：先读部署账本——没有本提案在 test 的成功 deploy 才写显式 skip；有记录时须与本机回执同一 deploy_id、
 *      result=done、environment=test，源码候选版本须可读且等于回执 candidate_version 与 APPROVED_VERSION、
 *      entry_realpath 为非空绝对路径，否则 fail。
 *
 * runner 直接执行全局 CLI，不经 AI 工具调用，guard 不介入。测试入口是 runner 写入一次性项目的小程序，只决定上报哪些用例的结果，
 * 不是被测对象；历史记录都由全局 `openlogos verify` 写出。「有没有写文件」读配置文件的 SHA-256 与修改时间，
 * 「入口收到了什么清单」读入口记下的原文，都不从 CLI 的文本输出推断。子进程在独立进程组中运行并限时 120 秒。
 * 全部写入只在一次性目录内，结束即删除；对全局安装态只读，不在本仓执行开关命令。环境变量一律使用 OPENLOGOS_LSE_ 前缀。
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as nodeFs from 'node:fs';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { exitNotApplicable, recordSmokeNotApplicable } from './lib/smoke-not-applicable.mjs';
import { assetManifestVerdict, candidateVersion, installedVersionProblem, parseEnvelope, receiptEntryProblem, writeAll } from './smoke-runner-discovery.js';
import { resolveGlobalEntry } from './smoke-verify-git-local-only.js';

export const SLUG = 'layered-status-enable';
/** 本次批准的目标版本（需求 AC-LAYERED-CMD-18）：装入其他版本号时不算达成。 */
export const APPROVED_VERSION = '0.16.32';
export const OWNED = [
  'SMOKE-core-385', 'SMOKE-core-386', 'SMOKE-core-387', 'SMOKE-core-388',
  'SMOKE-core-389', 'SMOKE-core-390', 'SMOKE-core-391', 'SMOKE-core-392',
];
const ENVIRONMENT = 'local-global-temp-project';
const DEPLOY_LEDGER = 'logos/.openlogos-runtime/deployments.jsonl';
const DEPLOY_RECEIPT = 'logos/.openlogos-runtime/local-install/last-deploy.json';
const DEPLOY_ENV = 'test';
const ELIGIBLE_ENV = 'OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS';
const CONFIG = 'logos/logos.config.json';
const RESULTS = 'logos/resources/verify/test-results.jsonl';
const HISTORY_DIR = 'logos/resources/verify/history';
const SYNC_STAMP = 'logos/.openlogos-sync.json';
const S01 = 'logos/resources/test/core-S01-test-cases.md';
const GUARD_REL = '.claude/openlogos/bin/guard-check';
const SETTINGS_REL = '.claude/settings.json';
const CHILD_TIMEOUT_MS = (() => {
  const v = Number(process.env.OPENLOGOS_LSE_SMOKE_CHILD_TIMEOUT_MS);
  return Number.isFinite(v) && v > 0 && v < 120_000 ? v : 120_000;
})();

const repoRoot = process.cwd();
const resultPath = resolve(repoRoot, process.env.OPENLOGOS_SMOKE_RESULT_PATH || 'logos/resources/verify/smoke-results.jsonl');
const TARGET_ENV = process.env.OPENLOGOS_SMOKE_ENV || null;

function activeChange() {
  try { return JSON.parse(readFileSync(join(repoRoot, 'logos', '.openlogos-guard'), 'utf8')).activeChange || null; } catch { return null; }
}

/**
 * 部署前置：先读账本——没有本提案在 test 的成功 deploy → { missing }（显式 skip）；有记录时源码候选版本须可读，
 * 且本机回执同一 deploy_id、result=done、environment=test、candidate_version 等于源码候选版本与 APPROVED_VERSION、
 * entry_realpath 为非空绝对路径，否则 { problem }（fail）。
 */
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
/** 当前用例的命令轨迹与夹具（每条用例开始时清空）：失败时在清理夹具之前转成失败证据。 */
const CASE_TRACE = [];
const CASE_FIXTURES = [];
const tempDir = tag => { const d = realpathSync(mkdtempSync(join(tmpdir(), `openlogos-smoke-lse-${tag}-`))); scopes.push(d); return d; };
function put(root, rel, content) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
}
const GIT_LOCATION_ENV_KEYS = [
  'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_COMMON_DIR',
  'GIT_NAMESPACE', 'GIT_PREFIX', 'GIT_CEILING_DIRECTORIES', 'GIT_CONFIG', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_SYSTEM',
  'GIT_CONFIG_COUNT', 'GIT_CONFIG_PARAMETERS',
];
/** 子进程环境：不带入宿主的 smoke / verify / 测试入口变量与 git 定位变量；不继承 runner 自身的清单变量。 */
export function cleanEnv(extra = {}) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key === 'OPENLOGOS_SMOKE_RESULT_PATH' || key === 'OPENLOGOS_SMOKE_ENV' || key === 'OPENLOGOS_SMOKE_MODULE' || key.startsWith('OPENLOGOS_LSE_')) delete env[key];
    if (key.startsWith('OPENLOGOS_VERIFY_') || key.startsWith('OPENLOGOS_TEST_') || key.startsWith('OPENLOGOS_SELECTED_')) delete env[key];
    if (key === 'OPENLOGOS_STDIO_TRACE' || key.startsWith('OPENLOGOS_GUARD_') || key.startsWith('VITEST') || key === 'NODE_OPTIONS') delete env[key];
    if (GIT_LOCATION_ENV_KEYS.includes(key) || /^GIT_CONFIG_(KEY|VALUE)_\d+$/.test(key) || key === 'CLAUDE_PROJECT_DIR') delete env[key];
  }
  delete env[ELIGIBLE_ENV];
  return { ...env, OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY: '0', NO_COLOR: '1', ...extra };
}
function runChild(cmd, args, { cwd, env }) {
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
    child.stdin.end('');
  });
}
/** 执行一个子进程并按预期退出码判定；完整输出记入本用例的命令轨迹。 */
async function expectRun(label, cmd, args, { cwd, env, expectExit = 0 }) {
  const r = await runChild(cmd, args, { cwd, env });
  CASE_TRACE.push({ label, args, status: r.status ?? null, signal: r.signal ?? null, timedOut: r.timedOut === true, stdout: r.stdout || '', stderr: r.stderr || '' });
  if (r.timedOut) throw new Error(`${label} 超过 ${CHILD_TIMEOUT_MS / 1000} 秒未返回，已强制终止其进程组，判失败、不重试`);
  if (r.error) throw new Error(`${label} 启动失败：${r.error.message}`);
  if (r.signal) throw new Error(`${label} 被信号 ${r.signal} 终止，判失败`);
  if (expectExit !== null && r.status !== expectExit) throw new Error(`${label} 退出码 ${r.status}，预期 ${expectExit}：${(r.stderr || r.stdout || '').slice(0, 300)}`);
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}
/** 被测 CLI；`json` 给出信封的 command 时，对 stdout 整体解析信封并返回 data。 */
async function cli(entry, cwd, args, { expectExit = 0, json = null, extra = {} } = {}) {
  const label = `全局 CLI ${args.join(' ')}`;
  const r = await expectRun(label, process.execPath, [entry, ...args], {
    cwd, expectExit, env: cleanEnv({ OPENLOGOS_CODEX_PERSONAL_HOME: join(cwd, '.codex-home'), ...extra }),
  });
  if (!json) return r;
  return { ...r, data: parseEnvelope(r.stdout, json, label).data };
}
/** 被拒绝的开关命令：退出码 1，stdout 为空，对 stderr 整体解析错误信封。 */
export function parseErrorEnvelope(stderr, expectedCommand, label = 'stderr') {
  const text = (stderr ?? '').trim();
  const failWith = why => new Error(`${label} 的 stderr 不是完整的 ${expectedCommand} 错误信封：${why}；stderr 开头：${text.slice(0, 200)}`);
  if (!text) throw failWith('stderr 为空');
  let envelope;
  try { envelope = JSON.parse(text); } catch (e) { throw failWith(`整段无法解析为 JSON（${e instanceof Error ? e.message : String(e)}）`); }
  if (!envelope || typeof envelope !== 'object' || envelope.command !== expectedCommand) throw failWith(`command=${JSON.stringify(envelope?.command)}`);
  if (!envelope.error || typeof envelope.error.code !== 'string') throw failWith('缺 error.code');
  return envelope.error;
}
async function refused(entry, cwd, sub) {
  const r = await cli(entry, cwd, ['layered', sub, '--format', 'json'], { expectExit: 1 });
  if (r.stdout.trim() !== '') throw new Error(`layered ${sub} 被拒绝时 stdout 不为空：${r.stdout.slice(0, 200)}`);
  return parseErrorEnvelope(r.stderr, `layered ${sub}`, `全局 CLI layered ${sub}`);
}
const statusOf = async (entry, cwd) => (await cli(entry, cwd, ['layered', 'status', '--format', 'json'], { json: 'layered status' })).data;
const switchOk = async (entry, cwd, sub) => (await cli(entry, cwd, ['layered', sub, '--format', 'json'], { json: `layered ${sub}` })).data;

const fail = (message, evidence = []) => Object.assign(new Error(message), { evidence });
const check = (ok, message, evidence) => { if (!ok) throw fail(message, evidence); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const table = ids => `${['| ID | 描述 |', '|---|---|', ...ids.map(id => `| ${id} | ${id} 夹具 |`)].join('\n')}\n`;
const mainPath = ids => `\n## 主链路用例\n\n${ids.map(id => `- ${id}`).join('\n')}\n`;
const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
const readConfig = root => readJson(join(root, CONFIG));
const writeConfig = (root, cfg) => writeFileSync(join(root, CONFIG), `${JSON.stringify(cfg, null, 2)}\n`);
/** 配置文件的 SHA-256 与修改时间。 */
export function mark(root, rel = CONFIG) {
  const path = join(root, rel);
  return { sha: createHash('sha256').update(readFileSync(path)).digest('hex'), mtimeMs: statSync(path).mtimeMs };
}
const unchanged = (a, b) => a.sha === b.sha && a.mtimeMs === b.mtimeMs;
/** 项目内全部文件（不含 .git 与 Codex 个人目录）的相对路径 → SHA-256。 */
export function snapshot(root) {
  const out = {};
  const walk = dir => {
    for (const name of readdirSync(dir)) {
      if (name === '.git' || name === '.codex-home') continue;
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else out[relative(root, path)] = createHash('sha256').update(readFileSync(path)).digest('hex');
    }
  };
  walk(root);
  return out;
}
/** 就绪问题项中参与一致性比较的七个字段。 */
export const sevenFields = items => items.map(({ severity, code, field, file, id, line, problem }) => ({ severity, code, field, file, id, line, problem }));
const blockersOf = data => data.readiness.items.filter(i => i.severity === 'blocker');
const tempFiles = root => [root, join(root, 'logos')].flatMap(dir => readdirSync(dir).filter(name => name.includes('openlogos-tmp')));

/**
 * 夹具 Q：一次性项目，经被测 CLI 的 init 建立并执行一次 sync（开关命令的前置）。单模块 core launched；
 * 配置中没有 verify.layered，另有 verify.result_path 与位于 verify 之后的 zzz_marker；已合并测试规格 S01～S03。
 */
export async function fixtureQ(entry, tag) {
  const root = tempDir(tag);
  const outside = tempDir(`${tag}-out`);
  const fx = { tag, root, outside, eligibleRaw: join(outside, 'eligible-raw.txt') };
  CASE_FIXTURES.push(fx);
  await cli(entry, root, ['init', `lse-${tag}`, '--locale', 'zh', '--ai-tool', 'claude-code']);
  put(root, 'logos/logos-project.yaml', 'project:\n  name: "lse-smoke"\nmodules:\n  - id: core\n    name: Core\n    lifecycle: launched\nscenario_counter:\n  next_id: 40\nresource_index: []\n');
  put(root, S01, table(['UT-S01-01', 'UT-S01-02']) + mainPath(['UT-S01-01']));
  put(root, 'logos/resources/test/core-S02-test-cases.md', table(['UT-S02-01', 'UT-S02-02']));
  put(root, 'logos/resources/test/core-S03-test-cases.md', table(['UT-S03-01']));
  put(root, 'src/core.ts', 'export const core = 1;\n');
  await cli(entry, root, ['sync']);
  // sync 之后整理配置：verify.result_path，zzz_marker 位于 verify 之后；没有 verify.layered
  const cfg = readConfig(root);
  delete cfg.zzz_marker;
  cfg.verify = { ...(cfg.verify ?? {}), result_path: RESULTS };
  delete cfg.verify.layered;
  const { verify, ...rest } = cfg;
  writeConfig(root, { ...rest, verify, zzz_marker: 'keep' });
  return fx;
}

const ENTRY = `import fs from 'node:fs';
import path from 'node:path';
const [mode, rawFile, resultPath] = process.argv.slice(2);
const raw = process.env.OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS;
fs.writeFileSync(rawFile, raw ?? '<unset>');
const dir = 'logos/resources/test';
const all = [];
for (const file of fs.readdirSync(dir).filter(f => f.endsWith('-test-cases.md')).sort()) {
  for (const line of fs.readFileSync(path.join(dir, file), 'utf8').split('\\n')) {
    const m = /^\\|\\s*((?:UT|ST)-[A-Za-z0-9]+-[0-9]+)\\s*\\|/.exec(line);
    if (m && !all.includes(m[1])) all.push(m[1]);
  }
}
let eligible = null;
try { const v = JSON.parse(raw ?? ''); if (Array.isArray(v)) eligible = v; } catch { /* 没有清单 */ }
const run = mode === 'narrow' && eligible ? all.filter(id => eligible.includes(id)) : all;
fs.mkdirSync(path.dirname(resultPath), { recursive: true });
fs.writeFileSync(resultPath, run.map(id => JSON.stringify({ id, status: 'pass', scenario: id.split('-')[1], timestamp: new Date().toISOString() })).join('\\n') + (run.length ? '\\n' : ''));
`;
const GIT_ID = { GIT_AUTHOR_NAME: 'lse', GIT_AUTHOR_EMAIL: 'lse@example.invalid', GIT_COMMITTER_NAME: 'lse', GIT_COMMITTER_EMAIL: 'lse@example.invalid' };
async function git(root, args) {
  await expectRun(`git ${args.join(' ')}`, 'git', args, { cwd: root, env: cleanEnv(GIT_ID) });
}
const PROPOSAL = 'lse-smoke';
const P_IDS = ['UT-S01-01', 'UT-S02-01', 'UT-S02-02'];

/**
 * 夹具 V：在 Q 之上接入测试入口（mode 为 narrow 或 wide），直接写配置把分层开启并与其余内容一起提交，
 * 之后才建立没有切片清单的普通提案（验收配置相对提案起点不变，验收不因此扩大到全量）。提案集合为 P_IDS。
 */
export async function fixtureV(entry, tag, mode) {
  const fx = await fixtureQ(entry, tag);
  const { root } = fx;
  put(root, 'tools/lse-entry.mjs', ENTRY);
  const cfg = readConfig(root);
  cfg.verify = {
    ...cfg.verify, sandbox_mode: 'off',
    pre_run_command: `node tools/lse-entry.mjs ${mode} ${JSON.stringify(fx.eligibleRaw)} ${RESULTS}`,
    layered: { enabled: true },
  };
  writeConfig(root, cfg);
  await git(root, ['init', '-q']);
  await git(root, ['add', '-A']);
  await git(root, ['commit', '-q', '-m', 'lse fixture']);
  await cli(entry, root, ['change', PROPOSAL]);
  const proposalPath = join(root, 'logos/changes', PROPOSAL, 'proposal.md');
  const content = readFileSync(proposalPath, 'utf8');
  const yaml = 'schema: openlogos/affected-scenarios@1\nassessment: assessed\nshared_change: false\nscenarios:\n  - id: S02\n    reason: 夹具声明 S02 受波及\n';
  const next = content.replace(/(## 受影响场景\s*\n+```yaml\n)[\s\S]*?(```)/, (_m, open, close) => `${open}${yaml}${close}`);
  if (next === content) throw new Error('proposal.md 中找不到可改写的「受影响场景」段');
  writeFileSync(proposalPath, next);
  // 提案期间修改一个不匹配缺省 shared_paths 的源码文件
  put(root, 'src/core.ts', 'export const core = 2;\n');
  return fx;
}
/** 夹具 V 的验收若扩大到了全量，无法区分收窄与未收窄：属夹具失效。 */
function requireNotFull(data, evidence) {
  check(data.layers && data.layers.expansion?.level !== 'full',
    `夹具失效：这次验收扩大到了全量（${JSON.stringify(data.layers?.expansion ?? null)}），无法区分收窄与未收窄`, evidence);
}

/** 失败证据：本用例每条命令的完整输出，及各夹具的配置原文、清单原文、结果文件与历史记录原文；文件不存在时写明缺失。 */
export function failureArtifacts(fixtures = CASE_FIXTURES, trace = CASE_TRACE) {
  const lines = [];
  const raw = (path, missing) => (existsSync(path) ? readFileSync(path, 'utf8') : missing);
  for (const fx of fixtures) {
    lines.push(`artifact.fixture[${fx.tag}].config=${raw(join(fx.root, CONFIG), '（缺失：配置文件不存在）')}`);
    if (fx.configBefore !== undefined) lines.push(`artifact.fixture[${fx.tag}].config_before=${fx.configBefore}`);
    lines.push(`artifact.fixture[${fx.tag}].eligible_raw=${raw(fx.eligibleRaw, '（缺失：入口没有经 verify 被调用，没有记下清单原文）')}`);
    lines.push(`artifact.fixture[${fx.tag}].results=${raw(join(fx.root, RESULTS), '（缺失：结果文件不存在）')}`);
    const historyDir = join(fx.root, HISTORY_DIR);
    if (!existsSync(historyDir)) lines.push(`artifact.fixture[${fx.tag}].history=（缺失：没有验收历史目录）`);
    else for (const name of readdirSync(historyDir).sort()) lines.push(`artifact.fixture[${fx.tag}].history[${name}]=${raw(join(historyDir, name), '')}`);
  }
  trace.forEach((c, i) => {
    lines.push(`artifact.command[${i}]=${JSON.stringify({ label: c.label, args: c.args, status: c.status, signal: c.signal, timed_out: c.timedOut, stdout: c.stdout, stderr: c.stderr })}`);
  });
  return lines;
}
/** 删除本进程建立的全部一次性目录。 */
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
export const IDENTITY_CASE = 'SMOKE-core-385';

/** 批准版本、全局版本、部署回执与源码候选版本四者必须相等；只有关系式相等而版本不是批准版本时同样判不符。 */
export function approvedVersionProblem(installed, receipt, source, approved = APPROVED_VERSION) {
  const mismatch = [];
  if (installed !== approved) mismatch.push(`全局 --version=${installed}`);
  if (receipt?.candidate_version !== approved) mismatch.push(`部署回执 candidate_version=${receipt?.candidate_version ?? null}`);
  if (source !== approved) mismatch.push(`源码候选版本=${source}`);
  return mismatch.length > 0 ? `装入的版本不是本次批准的目标版本 ${approved}：${mismatch.join('；')}` : null;
}
/** 帮助文字中 layered 一行（及其续行）列出的子命令。 */
export function layeredHelpSubcommands(text) {
  const at = text.search(/^\s*layered\b/m);
  if (at === -1) return [];
  const block = text.slice(at, at + 600).split(/\n(?=\s{2}\S)/)[0];
  return ['status', 'enable', 'disable'].filter(sub => new RegExp(`\\b${sub}\\b`).test(block));
}

export const CASES = {
  'SMOKE-core-385': async (entry) => {
    const evidence = [`entry_realpath=${entry}`];
    const problems = [];
    const version = (await cli(entry, tempDir('ver'), ['--version'])).stdout.trim();
    let source = null;
    try { source = candidateVersion(repoRoot); } catch { /* 下方判定 */ }
    evidence.push(`approved=${APPROVED_VERSION}`, `version=${version}`, `source_candidate=${source}`, `receipt_candidate=${DEPLOYED.candidate_version}`, `deploy_id=${DEPLOYED.deploy_id}`, `receipt_entry_realpath=${DEPLOYED.entry_realpath}`);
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
    const help = await cli(entry, tempDir('help'), ['layered', '--help']);
    const subs = layeredHelpSubcommands(help.stdout);
    evidence.push(`layered_help_subcommands=${JSON.stringify(subs)}`);
    if (!same(subs, ['status', 'enable', 'disable'])) problems.push(`layered --help 列出的子命令为 ${JSON.stringify(subs)}，预期含 status、enable、disable`);
    if (problems.length > 0) throw fail(problems.join('；'), evidence);
    return { detail: `安装态版本等于批准的 ${APPROVED_VERSION}，并与回执、源码候选版本一致；入口与回执一致，payloadHash 与资源摘要自洽；layered 命令在位`, evidence };
  },

  'SMOKE-core-386': async (entry) => {
    const fx = await fixtureQ(entry, 'status');
    const before = snapshot(fx.root);
    const d = await statusOf(entry, fx.root);
    const evidence = [`status=${JSON.stringify(d)}`];
    check(d.cli_version === APPROVED_VERSION, `cli_version 为 ${d.cli_version}，预期 ${APPROVED_VERSION}`, evidence);
    check(d.managed_assets?.ok === true && d.managed_assets.sync_stamp === 'current', `managed_assets 为 ${JSON.stringify(d.managed_assets)}，预期 ok 且同步戳为 current`, evidence);
    check(d.config.enabled === false && d.config.main_path_max === 50 && d.config.shared_paths_source === 'default' && same(d.config.invalid_fields, []),
      `config 为 ${JSON.stringify(d.config)}，预期未开启、上限 50、缺省清单、没有非法字段`, evidence);
    check(d.main_path.count === 1 && d.main_path.limit === 50 && same(d.main_path.files, [S01]) && same(d.main_path.problems, []),
      `main_path 为 ${JSON.stringify(d.main_path)}，预期 1 条、上限 50、只有 S01 文档、没有问题`, evidence);
    check(d.last_run.result === 'unknown' && d.last_run.reason === 'no_proposal_run' && d.last_run.run_id === null,
      `last_run 为 ${JSON.stringify(d.last_run)}，预期 unknown / no_proposal_run / run_id 为 null`, evidence);
    check(d.readiness.ready === true && same(d.readiness.items, []), `readiness 为 ${JSON.stringify(d.readiness)}，预期 ready 且清单为空`, evidence);
    const after = snapshot(fx.root);
    const diff = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(k => before[k] !== after[k]).sort();
    evidence.push(`changed_files=${JSON.stringify(diff)}`);
    check(diff.length === 0, `status 只读，但项目内有文件被创建或修改：${JSON.stringify(diff)}`, evidence);
    return { detail: '未开启的项目：status 报告开关保护在位、生效配置、主链路 1 条与空清单，项目内没有文件被创建或修改', evidence };
  },

  'SMOKE-core-387': async (entry) => {
    const evidence = [];
    const arms = [
      ['① 主链路小节写错', fx => put(fx.root, S01, table(['UT-S01-01', 'UT-S01-02']) + mainPath(['UT-S01-01', 'UT-S01-99'])),
        b => b.length === 1 && b[0].code === 'main_path_invalid' && b[0].file === S01 && b[0].problem === 'undefined_id' && b[0].id === 'UT-S01-99' && Number.isInteger(b[0].line) && b[0].line > 0],
      ['② verify 为字符串', fx => { const cfg = readConfig(fx.root); cfg.verify = 'npm test'; writeConfig(fx.root, cfg); },
        b => b.length === 1 && b[0].code === 'verify_not_object' && b[0].field === 'verify'],
    ];
    for (const [label, mutate, expected] of arms) {
      const fx = await fixtureQ(entry, `blocked${arms.findIndex(a => a[0] === label)}`);
      mutate(fx);
      fx.configBefore = readFileSync(join(fx.root, CONFIG), 'utf8');
      const before = mark(fx.root);
      const st = await statusOf(entry, fx.root);
      const blockers = blockersOf(st);
      evidence.push(`${label}: blockers=${JSON.stringify(blockers)}`);
      check(st.readiness.ready === false, `${label}：readiness.ready 应为 false`, evidence);
      check(expected(blockers), `${label}：阻塞项为 ${JSON.stringify(sevenFields(blockers))}，与预期不符`, evidence);
      const error = await refused(entry, fx.root, 'enable');
      evidence.push(`${label}: enable_error=${JSON.stringify(error)}`);
      check(error.code === 'LAYERED_NOT_READY', `${label}：enable 的错误码为 ${error.code}，预期 LAYERED_NOT_READY`, evidence);
      check(same(sevenFields(error.details?.blockers ?? []), sevenFields(blockers)), `${label}：enable 列出的阻塞项与 status 的阻塞项不同`, evidence);
      check(unchanged(before, mark(fx.root)), `${label}：配置文件的字节或修改时间变了`, evidence);
    }
    return { detail: '主链路小节写错、verify 为字符串时 status 列出阻塞项，enable 以相同的项拒绝，配置文件字节不变', evidence };
  },

  'SMOKE-core-388': async (entry) => {
    const fx = await fixtureQ(entry, 'enable');
    fx.configBefore = readFileSync(join(fx.root, CONFIG), 'utf8');
    const before = readConfig(fx.root);
    const first = await switchOk(entry, fx.root, 'enable');
    const after = readConfig(fx.root);
    const evidence = [`first=${JSON.stringify(first)}`, `config_after=${JSON.stringify(after)}`];
    check(first.enabled === true && first.changed === true && first.previous_enabled === null && first.hints.includes('runner_must_select_files'),
      '第一次 enable：预期 enabled、changed 为 true，previous_enabled 为 null，hints 含 runner_must_select_files', evidence);
    const expected = JSON.parse(JSON.stringify(before));
    expected.verify.layered = { enabled: true };
    check(same(after, expected), '解析后与写入前相比应只多出 verify.layered = { enabled: true }（其他键的取值与顺序不变）', evidence);
    check(same(Object.keys(after), Object.keys(before)), '顶层键顺序变了', evidence);
    const verifyKeys = Object.keys(after.verify);
    check(verifyKeys[verifyKeys.length - 1] === 'layered', `layered 不在 verify 内的末尾：${JSON.stringify(verifyKeys)}`, evidence);
    check(after.zzz_marker === 'keep' && after.verify.result_path === RESULTS, 'zzz_marker 或 verify.result_path 的取值变了', evidence);
    check(tempFiles(fx.root).length === 0, `项目内有残留临时文件：${JSON.stringify(tempFiles(fx.root))}`, evidence);
    const marked = mark(fx.root);
    const second = await switchOk(entry, fx.root, 'enable');
    evidence.push(`second=${JSON.stringify(second)}`);
    check(second.changed === false, '第二次 enable：预期 changed 为 false', evidence);
    check(unchanged(marked, mark(fx.root)), '第二次 enable：配置文件的字节或修改时间变了', evidence);
    const st = await statusOf(entry, fx.root);
    check(st.config.enabled === true, 'status：config.enabled 应为 true', evidence);
    return { detail: 'enable 只写 verify.layered.enabled，其他键的取值与顺序不变；重复执行零写入', evidence };
  },

  'SMOKE-core-389': async (entry) => {
    const fx = await fixtureQ(entry, 'disable');
    await switchOk(entry, fx.root, 'enable');
    fx.configBefore = readFileSync(join(fx.root, CONFIG), 'utf8');
    const before = readConfig(fx.root);
    const first = await switchOk(entry, fx.root, 'disable');
    const after = readConfig(fx.root);
    const evidence = [`first=${JSON.stringify(first)}`, `config_after=${JSON.stringify(after)}`];
    check(first.enabled === false && first.changed === true && first.previous_enabled === true && first.hints.includes('layered_narrowing_off'),
      '第一次 disable：预期 enabled 为 false、changed 为 true、previous_enabled 为 true，hints 含 layered_narrowing_off', evidence);
    const expected = JSON.parse(JSON.stringify(before));
    expected.verify.layered.enabled = false;
    check(same(after, expected), '解析后应只有 verify.layered.enabled 变为 false（其他键的取值与顺序不变）', evidence);
    const marked = mark(fx.root);
    const second = await switchOk(entry, fx.root, 'disable');
    evidence.push(`second=${JSON.stringify(second)}`);
    check(second.changed === false, '第二次 disable：预期 changed 为 false', evidence);
    check(unchanged(marked, mark(fx.root)), '第二次 disable：配置文件的字节或修改时间变了', evidence);
    const st = await statusOf(entry, fx.root);
    check(st.config.enabled === false, 'status：config.enabled 应为 false', evidence);
    // 文本形态：另一份同样的项目，文字写「恢复为项目原有的验收范围」、不出现「全量」
    const other = await fixtureQ(entry, 'disable-text');
    await switchOk(entry, other.root, 'enable');
    const text = await cli(entry, other.root, ['layered', 'disable']);
    evidence.push(`text=${JSON.stringify(text.stdout)}`);
    check(text.stdout.includes('恢复为项目原有的验收范围') && !text.stdout.includes('全量'), '文本输出应含「恢复为项目原有的验收范围」且不含「全量」', evidence);
    return { detail: 'disable 只把 verify.layered.enabled 写回 false；重复执行零写入；文字不承诺全量', evidence };
  },

  'SMOKE-core-390': async (entry) => {
    const fx = await fixtureV(entry, 'narrowed', 'narrow');
    const run = await cli(entry, fx.root, ['verify', '--format', 'json'], { expectExit: null, json: 'verify' });
    const data = run.data;
    const eligibleRaw = existsSync(fx.eligibleRaw) ? readFileSync(fx.eligibleRaw, 'utf8') : null;
    const evidence = [`gate=${JSON.stringify(data.gate)}`, `expansion=${JSON.stringify(data.layers?.expansion ?? null)}`, `outside_result_count=${data.layers?.outside_result_count}`,
      `warnings=${JSON.stringify((data.warnings ?? []).map(w => w.code))}`, `eligible_raw=${eligibleRaw}`];
    requireNotFull(data, evidence);
    check(data.layers.outside_result_count === 0, `layers.outside_result_count 为 ${data.layers.outside_result_count}，预期 0`, evidence);
    check(!(data.warnings ?? []).some(w => w.code === 'layered_runner_not_narrowed'), '出现了 layered_runner_not_narrowed 警告', evidence);
    let received = null;
    try { received = JSON.parse(eligibleRaw); } catch { /* 下方判定 */ }
    check(Array.isArray(received) && same([...received].sort(), P_IDS), `入口收到的清单为 ${eligibleRaw}，预期恰为 ${P_IDS.join('、')}`, evidence);
    const h = data.history?.run_id;
    const st = await statusOf(entry, fx.root);
    evidence.push(`last_run=${JSON.stringify(st.last_run)}`);
    check(st.last_run.result === 'narrowed' && st.last_run.reason === null && st.last_run.run_id === h, `last_run 应为 narrowed 且 run_id 等于 ${h}`, evidence);
    const s = st.last_run.summary;
    check(s && s.expansion_level === data.layers.expansion.level && s.execution_count === 3 && s.inside_result_count === 3 && s.outside_result_count === 0,
      `summary 为 ${JSON.stringify(s)}，预期扩大级别与验收一致、执行集合 3 条、集合内 3、集合外 0`, evidence);
    check(!st.readiness.items.some(i => i.code === 'runner_not_narrowed'), '清单不应含 runner_not_narrowed', evidence);
    const list = (await cli(entry, fx.root, ['history', 'list', '--kind', 'verify', '--format', 'json'], { json: 'history list' })).data;
    const rec = (list.runs ?? []).find(r => r.run_id === h);
    evidence.push(`history_record=${JSON.stringify(rec ?? null)}`);
    check(rec && rec.verify_mode === null && rec.level === 'proposal' && rec.result_source === 'executed', '历史记录应为普通提案（verify_mode 为 null）、提案级、executed', evidence);
    check(same(rec.layers, s), `历史记录的 layers 为 ${JSON.stringify(rec.layers)}，应与 status 的 summary 相同`, evidence);
    return { detail: '没有切片清单的普通提案做提案级验收后，status 报告已收窄并带该次验收的运行编号', evidence };
  },

  'SMOKE-core-391': async (entry) => {
    const fx = await fixtureV(entry, 'wide', 'wide');
    const run = await cli(entry, fx.root, ['verify', '--format', 'json'], { expectExit: null, json: 'verify' });
    const data = run.data;
    const evidence = [`gate=${JSON.stringify(data.gate)}`, `expansion=${JSON.stringify(data.layers?.expansion ?? null)}`, `outside_result_count=${data.layers?.outside_result_count}`,
      `warnings=${JSON.stringify((data.warnings ?? []).map(w => w.code))}`];
    requireNotFull(data, evidence);
    check((data.warnings ?? []).some(w => w.code === 'layered_runner_not_narrowed'), 'verify 的 warnings 应含 layered_runner_not_narrowed', evidence);
    check(data.layers.outside_result_count === 2, `layers.outside_result_count 为 ${data.layers.outside_result_count}，预期 2（UT-S01-02、UT-S03-01）`, evidence);
    const h = data.history?.run_id;
    const st = await statusOf(entry, fx.root);
    evidence.push(`last_run=${JSON.stringify(st.last_run)}`, `readiness=${JSON.stringify(st.readiness)}`);
    check(st.last_run.result === 'not_narrowed' && st.last_run.reason === null && st.last_run.run_id === h, `last_run 应为 not_narrowed 且 run_id 等于 ${h}`, evidence);
    check(st.last_run.summary?.outside_result_count === 2, 'summary.outside_result_count 应为 2', evidence);
    check(st.readiness.items.some(i => i.severity === 'notice' && i.code === 'runner_not_narrowed'), '清单应含一项 notice / runner_not_narrowed', evidence);
    check(st.readiness.ready === true, '提示不影响 readiness.ready', evidence);
    return { detail: '入口照旧执行全量时，提案级验收后 status 报告未收窄并在清单中给出提示', evidence };
  },

  'SMOKE-core-392': async (entry) => {
    const evidence = [];
    // ① 存量项目：同步戳为旧值，项目内的 guard 是不认识 layered 命令的替身
    const old = await fixtureQ(entry, 'stale');
    const stamp = readJson(join(old.root, SYNC_STAMP));
    stamp.managedAssetsHash = '0'.repeat(64);
    writeFileSync(join(old.root, SYNC_STAMP), `${JSON.stringify(stamp, null, 2)}\n`);
    writeFileSync(join(old.root, GUARD_REL), '#!/usr/bin/env bash\n# 升级前版本的替身：不认识 openlogos layered 命令\ncat >/dev/null\nexit 0\n');
    chmodSync(join(old.root, GUARD_REL), 0o755);
    old.configBefore = readFileSync(join(old.root, CONFIG), 'utf8');
    const before = mark(old.root);
    const st1 = await statusOf(entry, old.root);
    evidence.push(`①: managed_assets=${JSON.stringify(st1.managed_assets)}`);
    check(st1.managed_assets.ok === false && st1.managed_assets.reason === 'stamp_stale' && st1.managed_assets.sync_stamp === 'stale',
      '① status：预期 managed_assets 为 ok=false、reason=stamp_stale、sync_stamp=stale', evidence);
    for (const sub of ['enable', 'disable']) {
      const error = await refused(entry, old.root, sub);
      evidence.push(`①: ${sub}_error=${JSON.stringify(error)}`);
      check(error.code === 'LAYERED_SYNC_REQUIRED' && error.details?.reason === 'stamp_stale', `① ${sub}：预期 LAYERED_SYNC_REQUIRED / stamp_stale`, evidence);
      check(same(error.details.paths, st1.managed_assets.paths), `① ${sub}：details.paths 应与 status 的 managed_assets.paths 相同`, evidence);
    }
    check(unchanged(before, mark(old.root)), '①：配置文件的字节或修改时间变了', evidence);
    await cli(entry, old.root, ['sync']);
    const guardText = readFileSync(join(old.root, GUARD_REL), 'utf8');
    check(guardText.includes('layered-enable'), '①：sync 之后项目内的 guard-check 仍是替身（不含 layered-enable 的识别）', evidence);
    const st2 = await statusOf(entry, old.root);
    check(st2.managed_assets.ok === true, `①：sync 之后 managed_assets 为 ${JSON.stringify(st2.managed_assets)}，预期 ok`, evidence);
    const enabled = await switchOk(entry, old.root, 'enable');
    check(enabled.changed === true, '①：sync 之后 enable 应写入成功', evidence);

    // ② 已同步、已开启，主链路小节后来被改坏：enable 以阻塞项为准
    const broken = await fixtureQ(entry, 'broken');
    await switchOk(entry, broken.root, 'enable');
    put(broken.root, S01, table(['UT-S01-01', 'UT-S01-02']) + mainPath(['UT-S01-01', 'UT-S01-99']));
    broken.configBefore = readFileSync(join(broken.root, CONFIG), 'utf8');
    const beforeBroken = mark(broken.root);
    const st3 = await statusOf(entry, broken.root);
    const blockers = blockersOf(st3);
    evidence.push(`②: blockers=${JSON.stringify(blockers)}`);
    check(st3.config.enabled === true && st3.readiness.ready === false && blockers.length === 1 && blockers[0].code === 'main_path_invalid',
      '② status：预期已开启、ready 为 false、阻塞项为一项 main_path_invalid', evidence);
    const notReady = await refused(entry, broken.root, 'enable');
    check(notReady.code === 'LAYERED_NOT_READY' && same(sevenFields(notReady.details?.blockers ?? []), sevenFields(blockers)),
      '② enable：预期 LAYERED_NOT_READY，阻塞项与 status 的逐项相同', evidence);
    check(unchanged(beforeBroken, mark(broken.root)), '②：配置文件的字节或修改时间变了', evidence);

    // ③ 同步戳有效、已开启，Claude 的 PreToolUse 托管条目被删
    const unreg = await fixtureQ(entry, 'unregistered');
    await switchOk(entry, unreg.root, 'enable');
    const settings = readJson(join(unreg.root, SETTINGS_REL));
    settings.hooks.PreToolUse = [];
    writeFileSync(join(unreg.root, SETTINGS_REL), `${JSON.stringify(settings, null, 2)}\n`);
    unreg.configBefore = readFileSync(join(unreg.root, CONFIG), 'utf8');
    const beforeUnreg = mark(unreg.root);
    const st4 = await statusOf(entry, unreg.root);
    evidence.push(`③: managed_assets=${JSON.stringify(st4.managed_assets)}`);
    check(st4.managed_assets.ok === false && st4.managed_assets.reason === 'hook_not_registered' && st4.managed_assets.sync_stamp === 'current',
      '③ status：预期 managed_assets 为 ok=false、reason=hook_not_registered、sync_stamp=current', evidence);
    const unregError = await refused(entry, unreg.root, 'enable');
    check(unregError.code === 'LAYERED_SYNC_REQUIRED' && unregError.details?.reason === 'hook_not_registered',
      '③ enable：预期 LAYERED_SYNC_REQUIRED / hook_not_registered（已开启时不返回 changed 为 false 的成功信封）', evidence);
    check(unchanged(beforeUnreg, mark(unreg.root)), '③：配置文件的字节或修改时间变了', evidence);
    return { detail: '未同步或注册缺失时开关命令拒绝且 status 报告同一原因，同步后可用；已开启而主链路失效时 enable 以阻塞项为准', evidence };
  },
};
export const LAYERED_SMOKE_IDS = Object.keys(CASES);

/**
 * 逐例分派。安装态身份用例（SMOKE-core-385）是其余用例的前置条件：它失败时保留身份校验明细，
 * 其余用例一律不执行，各写一条「身份校验失败、用例未执行」的失败记录。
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
      // 失败时在夹具被清理之前收集原始材料；收集本身出错不得掩盖用例的失败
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
      out.set(id, {
        status: 'fail',
        detail: `安装态身份校验（${IDENTITY_CASE}）失败，本用例未执行：${identity.detail}`,
        evidence: [`entry=${entry}`, `blocked_by=${IDENTITY_CASE}`],
        duration_ms: 0,
      });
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
    console.log(`分层验收开启与自检安装态 smoke 不适用于环境 ${TARGET_ENV}，已写显式 skip`);
    process.exit(0);
  }
  // ② 适用窗口
  if (activeChange() !== SLUG && process.env.OPENLOGOS_LSE_SMOKE !== '1') {
    exitNotApplicable(OWNED, {
      reason: `非本案安装态验收窗口：需活跃变更 ${SLUG} 或 OPENLOGOS_LSE_SMOKE=1`,
      missing: ['active-change', 'OPENLOGOS_LSE_SMOKE'], environment: ENVIRONMENT, repoRoot,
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

/** 作为入口执行时才运行主流程；以模块方式导入时只暴露判定函数。 */
function invokedAsEntry() {
  if (!process.argv[1]) return false;
  try { return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; }
}

if (invokedAsEntry()) await main();
