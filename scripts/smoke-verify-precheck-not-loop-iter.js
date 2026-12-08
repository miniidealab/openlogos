#!/usr/bin/env node
/**
 * SMOKE-core-408～SMOKE-core-411：0.16.36 环境与分层问题不计入修复迭代的**安装态**取证（提案 verify-precheck-not-loop-iter）。
 * 规格：logos/resources/test/smoke/core-smoke-test-cases.md「OpenLogos 0.16.36 环境与分层问题不计入修复迭代安装态 smoke（SMOKE-core-408～411）」；
 * 部署：core-01-deployment-plan.md「OpenLogos 0.16.36 本机测试环境发布（verify-precheck-not-loop-iter）」。
 *
 *   - SMOKE-core-408：安装态版本与制品身份。
 *   - SMOKE-core-409：循环已激活（loop_state 存在、iteration=1），环境未就绪时 verify 不追加 LOOP_ITERS，历史记录带 formal_final_before。
 *   - SMOKE-core-410：真实用例失败照常追加（依赖 409 的同一项目）。
 *   - SMOKE-core-411：补齐环境后 PASS 照常追加并实际出环（依赖 410 的同一项目）。
 *
 * **入口判断次序**（规格「四、自动化与证据要求」）：
 *   ① 宿主已指定 OPENLOGOS_SMOKE_ENV 且不是 test → 为全部 owned ID 写带原因的显式 skip（env-not-test），以 0 退出；
 *   ② 适用窗口：活跃变更为本提案，或 OPENLOGOS_VPNL_SMOKE=1；窗口外写 skip；
 *   ③ 部署前置：没有本提案在 test 的成功 deploy 写显式 skip；有记录时回执须同一 deploy_id、result=done、environment=test、
 *      candidate_version 等于源码候选版本与 APPROVED_VERSION、entry_realpath 为非空绝对路径，否则 fail。
 *
 * 全局 CLI 子进程在独立进程组中运行并限时 120 秒。全部写入只在一次性目录内，结束即删除；对全局安装态只读。
 * 环境变量一律使用 OPENLOGOS_VPNL_ 前缀（夹具内声明的 OPENLOGOS_LP_ENV 除外）。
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

export const SLUG = 'verify-precheck-not-loop-iter';
/** 本次批准的目标版本（需求 AC-LOOP-PRECHECK-10）：装入其他版本号时不算达成。 */
export const APPROVED_VERSION = '0.16.36';
export const OWNED = ['SMOKE-core-408', 'SMOKE-core-409', 'SMOKE-core-410', 'SMOKE-core-411'];
const ENVIRONMENT = 'local-global-temp-project';
const DEPLOY_LEDGER = 'logos/.openlogos-runtime/deployments.jsonl';
const DEPLOY_RECEIPT = 'logos/.openlogos-runtime/local-install/last-deploy.json';
const DEPLOY_ENV = 'test';
const FIXTURE_SLUG = 'lp-fixture';
const LP_ENV = 'OPENLOGOS_LP_ENV';
const CASE_ID = 'UT-S01-01';
const HISTORY_REL = 'logos/resources/verify/history';
const CHILD_TIMEOUT_MS = (() => {
  const v = Number(process.env.OPENLOGOS_VPNL_SMOKE_CHILD_TIMEOUT_MS);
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
const tempDir = tag => { const d = realpathSync(mkdtempSync(join(tmpdir(), `openlogos-smoke-vpnl-${tag}-`))); scopes.push(d); return d; };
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
/** 子进程环境：不带入宿主的 smoke / verify / guard 测试变量、git 定位变量与夹具环境变量。 */
export function cleanEnv(extra = {}) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key === 'OPENLOGOS_SMOKE_RESULT_PATH' || key === 'OPENLOGOS_SMOKE_ENV' || key === 'OPENLOGOS_SMOKE_MODULE' || key.startsWith('OPENLOGOS_VPNL_') || key === LP_ENV) delete env[key];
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
/** 执行子进程并按预期退出码判定；完整参数与输出记入本用例的命令轨迹。 */
async function expectRun(label, cmd, args, { cwd, env, input = '', expectExit = 0 }) {
  const r = await runChild(cmd, args, { cwd, env, input });
  CASE_TRACE.push({ label, args, status: r.status ?? null, signal: r.signal ?? null, timedOut: r.timedOut === true, stdout: r.stdout || '', stderr: r.stderr || '' });
  if (r.timedOut) throw new Error(`${label} 超过 ${CHILD_TIMEOUT_MS / 1000} 秒未返回，已强制终止其进程组，判失败、不重试`);
  if (r.error) throw new Error(`${label} 启动失败：${r.error.message}`);
  if (r.signal) throw new Error(`${label} 被信号 ${r.signal} 终止，判失败`);
  const okCodes = Array.isArray(expectExit) ? expectExit : [expectExit];
  if (!okCodes.includes(r.status)) throw new Error(`${label} 退出码 ${r.status}，预期 ${okCodes.join(' 或 ')}：${(r.stderr || r.stdout || '').slice(0, 300)}`);
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}
const cli = (entry, cwd, args, opts = {}) => expectRun(`全局 CLI ${args.join(' ')}`, process.execPath, [entry, ...args], {
  cwd, env: cleanEnv({ OPENLOGOS_CODEX_PERSONAL_HOME: join(cwd, '.codex-home'), ...(opts.env ?? {}) }), expectExit: opts.expectExit ?? 0,
});
const GIT_ID = { GIT_AUTHOR_NAME: 'vpnl', GIT_AUTHOR_EMAIL: 'vpnl@example.invalid', GIT_COMMITTER_NAME: 'vpnl', GIT_COMMITTER_EMAIL: 'vpnl@example.invalid' };
const git = (root, args, expectExit = 0) => expectRun(`git ${args.join(' ')}`, 'git', args, { cwd: root, env: cleanEnv(GIT_ID), expectExit });

const fail = (message, evidence = []) => Object.assign(new Error(message), { evidence });
const check = (ok, message, evidence) => { if (!ok) throw fail(message, evidence); };
/** --format json 输出中最后一行 JSON envelope。 */
function envelope(text, label) {
  const line = text.trim().split('\n').reverse().find(l => l.trim().startsWith('{'));
  try { return JSON.parse(line); } catch { throw fail(`${label} 的输出不是 JSON envelope：${text.slice(0, 200)}`); }
}

/**
 * 夹具 LP：经被测 CLI 的 init（claude-code）建立项目，单模块 core launched；活跃提案需要代码（一条已勾选的 [code] 切片）、
 * PLAN_APPROVED、内容为 {"type":"no_delta_spec_complete"} 的 SPEC_MERGED 且无 deltas/ 目录、SLICES_APPROVED，
 * LOOP_ITERS 预写一行 fail；verify.requirements 声明 OPENLOGOS_LP_ENV，测试命令读取一次性目录中的控制文件写 pass / fail；git 提交。
 */
export async function fixtureLP(entry, tag) {
  const root = tempDir(tag);
  const control = join(tempDir(`${tag}-control`), 'result.txt');
  writeFileSync(control, 'pass\n');
  await cli(entry, root, ['init', `vpnl-${tag}`, '--locale', 'zh', '--ai-tool', 'claude-code']);
  put(root, 'logos/logos-project.yaml', 'project:\n  name: "vpnl-smoke"\nmodules:\n  - id: core\n    name: Core\n    lifecycle: launched\nscenario_counter:\n  next_id: 40\nresource_index: []\n');
  const cfgPath = join(root, 'logos/logos.config.json');
  const cfg = JSON.parse(readFileSync(cfgPath, 'utf8'));
  cfg.verify = { ...(cfg.verify ?? {}), result_path: 'logos/resources/verify/test-results.jsonl', pre_run_command: 'node record.js', requirements: { env: [LP_ENV] } };
  writeFileSync(cfgPath, `${JSON.stringify(cfg, null, 2)}\n`);
  put(root, 'logos/resources/test/core-S01-test-cases.md', `# core-S01\n\n| ID | 描述 |\n|---|---|\n| ${CASE_ID} | demo |\n`);
  put(root, 'record.js', `const fs = require('fs');
const status = fs.readFileSync(${JSON.stringify(control)}, 'utf8').trim() === 'fail' ? 'fail' : 'pass';
fs.mkdirSync('logos/resources/verify', { recursive: true });
fs.writeFileSync('logos/resources/verify/test-results.jsonl', JSON.stringify({ id: '${CASE_ID}', status, timestamp: new Date().toISOString(), ...(status === 'fail' ? { error: 'fixture fail' } : {}) }) + '\\n');
`);
  const dir = `logos/changes/${FIXTURE_SLUG}`;
  put(root, `${dir}/proposal.md`, ['# 变更提案：lp fixture', '', '## 变更原因', '夹具。', '', '## 变更类型', '代码级', '',
    '## 变更范围', '- 影响：core', '', '## 部署影响', '- 是否需要部署：否', '- 部署原因：夹具', '- 影响环境：无',
    '- 是否涉及数据迁移：否', '- 是否需要回滚预案：否', '- 是否需要 smoke：否', '', '## 验收标准', '- 自动验收环境要求：无',
    '- 平台限定用例：无', '- 需要人参与的验收：无', '', '## 变更概述', '概述。', '', '## 决策澄清', '', '```yaml',
    'schema: openlogos/clarification@1', 'mode: adaptive', 'status: complete', 'impacts:',
    '  data: {status: none, reason: fixture}', '  compatibility: {status: none, reason: fixture}',
    '  security_privacy: {status: none, reason: fixture}', '  public_release: {status: none, reason: fixture}',
    '  external_commitment: {status: none, reason: fixture}', 'decisions: []', 'unresolved: []', 'defaults: []', '```', ''].join('\n'));
  put(root, `${dir}/tasks.md`, '# 实现任务\n\n## [code] 代码实现\n- [x] 切片1：夹具能力\n');
  put(root, `${dir}/PLAN_APPROVED`, '{}');
  put(root, `${dir}/SPEC_MERGED`, '{"type":"no_delta_spec_complete"}\n');
  put(root, `${dir}/SLICES_APPROVED`, '');
  put(root, `${dir}/LOOP_ITERS`, `${JSON.stringify({ iter: 1, node: 'verify', result: 'fail', module: 'core', timestamp: new Date().toISOString() })}\n`);
  put(root, 'logos/.openlogos-guard', `${JSON.stringify({ activeChange: FIXTURE_SLUG, module: 'core' })}\n`);
  const ignore = existsSync(join(root, '.gitignore')) ? readFileSync(join(root, '.gitignore'), 'utf8') : '';
  put(root, '.gitignore', `${ignore}\nlogos/.openlogos-runtime/\n.codex-home/\n`);
  await git(root, ['init', '-q']);
  await git(root, ['add', '-A']);
  await git(root, ['commit', '-q', '-m', 'vpnl fixture']);
  const fx = { tag, root, control, dir: join(root, dir), ledger: join(root, dir, 'LOOP_ITERS') };
  CASE_FIXTURES.push(fx);
  return fx;
}

const ledgerRows = fx => (existsSync(fx.ledger) ? readFileSync(fx.ledger, 'utf8') : '').split('\n').filter(Boolean).map(l => JSON.parse(l));
const ledgerHash = fx => (existsSync(fx.ledger) ? sha256(readFileSync(fx.ledger)) : '（不存在）');
async function loopState(entry, fx) {
  const s = envelope((await cli(entry, fx.root, ['status', '--format', 'json'])).stdout, 'status');
  const mod = (s.data?.modules ?? []).find(m => m.id === 'core') ?? s.data?.modules?.[0];
  return { loop: mod?.loop_state ?? null, step: mod?.active_change?.proposal_step ?? s.data?.proposal_step ?? null };
}
function readRecord(fx, runId) {
  const central = join(fx.root, HISTORY_REL, `${runId}.json`);
  const proposal = join(fx.dir, 'verify-runs', runId, 'record.json');
  return {
    central: existsSync(central) ? JSON.parse(readFileSync(central, 'utf8')) : null,
    proposal: existsSync(proposal) ? JSON.parse(readFileSync(proposal, 'utf8')) : null,
  };
}

/** 失败证据：本用例每次 CLI 调用的参数与完整输出、LOOP_ITERS 与验收历史记录的内容及 SHA-256。 */
export function failureArtifacts(fixtures = CASE_FIXTURES, trace = CASE_TRACE) {
  const lines = [];
  for (const fx of fixtures) {
    lines.push(`artifact.fixture[${fx.tag}].loop_iters=${existsSync(fx.ledger) ? readFileSync(fx.ledger, 'utf8') : '（不存在）'}`);
    lines.push(`artifact.fixture[${fx.tag}].sha256[LOOP_ITERS]=${ledgerHash(fx)}`);
    const hist = join(fx.root, HISTORY_REL);
    if (existsSync(hist)) {
      for (const name of nodeFs.readdirSync(hist).sort()) lines.push(`artifact.fixture[${fx.tag}].history[${name}]=${readFileSync(join(hist, name), 'utf8')}`);
    }
  }
  trace.forEach((c, i) => {
    lines.push(`artifact.command[${i}]=${JSON.stringify({ label: c.label, args: c.args, status: c.status, signal: c.signal, timed_out: c.timedOut, stdout: c.stdout, stderr: c.stderr })}`);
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
/** SMOKE-core-409 建立、410 与 411 依次继续使用的同一项目。 */
let LOOP_FIXTURE = null;
export const IDENTITY_CASE = 'SMOKE-core-408';
export const DEPENDENT_CASES = { 'SMOKE-core-410': 'SMOKE-core-409', 'SMOKE-core-411': 'SMOKE-core-410' };

/** 批准版本、全局版本、部署回执与源码候选版本四者必须相等。 */
export function approvedVersionProblem(installed, receipt, source, approved = APPROVED_VERSION) {
  const mismatch = [];
  if (installed !== approved) mismatch.push(`全局 --version=${installed}`);
  if (receipt?.candidate_version !== approved) mismatch.push(`部署回执 candidate_version=${receipt?.candidate_version ?? null}`);
  if (source !== approved) mismatch.push(`源码候选版本=${source}`);
  return mismatch.length > 0 ? `装入的版本不是本次批准的目标版本 ${approved}：${mismatch.join('；')}` : null;
}

export const CASES = {
  'SMOKE-core-408': async (entry) => {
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
    return { detail: `安装态为批准版本 ${APPROVED_VERSION}，制品身份与回执一致`, evidence };
  },

  'SMOKE-core-409': async (entry) => {
    const fx = await fixtureLP(entry, 'loop');
    LOOP_FIXTURE = fx;
    const s0 = await loopState(entry, fx);
    const evidence = [`loop_state_before=${JSON.stringify(s0.loop)}`];
    check(s0.loop !== null, '夹具没有进入修复循环（status 中没有 loop_state）', evidence);
    check(s0.loop.iteration === 1 && s0.loop.converged === false, `初始 loop_state 应为 iteration=1、converged=false，实际 ${JSON.stringify(s0.loop)}`, evidence);
    const before = ledgerHash(fx);
    const v = envelope((await cli(entry, fx.root, ['verify', '--format', 'json'], { expectExit: 1 })).stdout, 'verify（环境未就绪）');
    const runId = v.data?.history?.run_id;
    const rec = runId ? readRecord(fx, runId) : { central: null, proposal: null };
    const s1 = await loopState(entry, fx);
    evidence.push(`gate=${JSON.stringify(v.data?.gate)}`, `ledger_sha256_before=${before}`, `ledger_sha256_after=${ledgerHash(fx)}`,
      `ledger_rows=${ledgerRows(fx).length}`, `formal_final_before=${JSON.stringify(rec.central?.formal_final_before)}`, `loop_state_after=${JSON.stringify(s1.loop)}`);
    check(v.data?.gate?.result === 'FAIL' && v.data?.gate?.reason === 'verify_env_not_ready', `Gate 应为 FAIL / verify_env_not_ready，实际 ${JSON.stringify(v.data?.gate)}`, evidence);
    check(ledgerHash(fx) === before && ledgerRows(fx).length === 1, '环境未就绪的 verify 改动了 LOOP_ITERS', evidence);
    check(s1.loop?.iteration === 1, `loop_state.iteration 应仍为 1，实际 ${s1.loop?.iteration}`, evidence);
    check(existsSync(join(fx.dir, 'VERIFY_FAIL')), '提案目录没有 VERIFY_FAIL', evidence);
    check(rec.central !== null && 'formal_final_before' in rec.central, '本次中央索引记录没有 formal_final_before', evidence);
    check(['pass', 'fail', null].includes(rec.central.formal_final_before), `formal_final_before 取值非法：${JSON.stringify(rec.central.formal_final_before)}`, evidence);
    check(JSON.stringify(rec.proposal) === JSON.stringify(rec.central), '提案运行目录 record.json 与中央索引记录不一致', evidence);
    return { detail: '循环已激活；环境未就绪时 verify 判 FAIL、写 VERIFY_FAIL，LOOP_ITERS 不变，历史记录带 formal_final_before', evidence };
  },

  'SMOKE-core-410': async (entry) => {
    const fx = LOOP_FIXTURE;
    if (!fx) throw new Error('缺少 SMOKE-core-409 建立的项目');
    writeFileSync(fx.control, 'fail\n');
    const v = envelope((await cli(entry, fx.root, ['verify', '--format', 'json'], { expectExit: 1, env: { [LP_ENV]: 'set' } })).stdout, 'verify（真实失败）');
    const rows = ledgerRows(fx);
    const rec = readRecord(fx, v.data?.history?.run_id ?? '');
    const s = await loopState(entry, fx);
    const evidence = [`gate=${JSON.stringify(v.data?.gate)}`, `ledger=${JSON.stringify(rows)}`, `loop_state=${JSON.stringify(s.loop)}`];
    check(v.data?.gate?.result === 'FAIL' && v.data?.gate?.reason === 'failed_cases', `Gate 应为 FAIL / failed_cases，实际 ${JSON.stringify(v.data?.gate)}`, evidence);
    check(rows.length === 2 && rows[1].result === 'fail' && rows[1].iter === 2, '真实失败没有照常追加第 2 行 fail', evidence);
    check(rec.central !== null && !('formal_final_before' in rec.central), '真实失败的历史记录不应带 formal_final_before', evidence);
    check(s.loop?.iteration === 2, `loop_state.iteration 应为 2，实际 ${s.loop?.iteration}`, evidence);
    return { detail: '真实用例失败照常追加 LOOP_ITERS（iter 2），历史记录不带 formal_final_before', evidence };
  },

  'SMOKE-core-411': async (entry) => {
    const fx = LOOP_FIXTURE;
    if (!fx) throw new Error('缺少 SMOKE-core-409 建立的项目');
    writeFileSync(fx.control, 'pass\n');
    const v = envelope((await cli(entry, fx.root, ['verify', '--format', 'json'], { env: { [LP_ENV]: 'set' } })).stdout, 'verify（补齐环境后 PASS）');
    const rows = ledgerRows(fx);
    const s = await loopState(entry, fx);
    const evidence = [`gate=${JSON.stringify(v.data?.gate)}`, `ledger=${JSON.stringify(rows)}`, `loop_state=${JSON.stringify(s.loop)}`, `proposal_step=${s.step}`];
    check(v.data?.gate?.result === 'PASS', `Gate 应为 PASS，实际 ${JSON.stringify(v.data?.gate)}`, evidence);
    check(rows.length === 3 && rows[2].result === 'pass' && rows[2].iter === 3, 'PASS 没有照常追加第 3 行 pass', evidence);
    check(!existsSync(join(fx.dir, 'VERIFY_FAIL')) && existsSync(join(fx.dir, 'VERIFY_PASS')), 'VERIFY_FAIL 未清除或 VERIFY_PASS 未写入', evidence);
    check(s.loop !== null && s.loop.iteration === 3 && s.loop.converged === true && s.loop.escalated === false,
      `loop_state 应为 iteration=3、converged=true、escalated=false，实际 ${JSON.stringify(s.loop)}`, evidence);
    check(typeof s.step === 'string' && !/implement|ready-to-verify|verify-failed/.test(s.step), `提案前沿应离开 implement，实际 proposal_step=${s.step}`, evidence);
    return { detail: `补齐环境后 PASS 照常追加（iter 3），VERIFY_PASS 写入、循环收敛，提案前沿为 ${s.step}`, evidence };
  },
};

/**
 * 逐例分派。身份用例（SMOKE-core-408）是其余用例的前置条件：它失败时其余用例不执行，各写一条失败记录；
 * SMOKE-core-410 依赖 409、411 依赖 410 的同一项目：前一条失败时后续判 fail 并注明未执行。
 */
export async function dispatchCases(entry, deployed, cases = CASES) {
  DEPLOYED = deployed;
  LOOP_FIXTURE = null;
  const out = new Map();
  const runOne = async id => {
    const started = Date.now();
    CASE_TRACE.length = 0;
    CASE_FIXTURES.length = 0;
    if (LOOP_FIXTURE) CASE_FIXTURES.push(LOOP_FIXTURE);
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
    const dependsOn = DEPENDENT_CASES[id];
    if (dependsOn && out.get(dependsOn)?.status !== 'pass') {
      out.set(id, { status: 'fail', detail: `前置用例 ${dependsOn} 失败，本用例未执行：${out.get(dependsOn)?.detail ?? '未执行'}`, evidence: [`entry=${entry}`, `blocked_by=${dependsOn}`], duration_ms: 0 });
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
    console.log(`环境与分层问题不计入修复迭代安装态 smoke 不适用于环境 ${TARGET_ENV}，已写显式 skip`);
    process.exit(0);
  }
  // ② 适用窗口
  if (activeChange() !== SLUG && process.env.OPENLOGOS_VPNL_SMOKE !== '1') {
    exitNotApplicable(OWNED, {
      reason: `非本案安装态验收窗口：需活跃变更 ${SLUG} 或 OPENLOGOS_VPNL_SMOKE=1`,
      missing: ['active-change', 'OPENLOGOS_VPNL_SMOKE'], environment: ENVIRONMENT, repoRoot,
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
