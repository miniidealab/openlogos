#!/usr/bin/env node
/**
 * SMOKE-core-404～SMOKE-core-407：0.16.35 部署前要求发布级验收通过的**安装态**取证（提案 release-gate-and-shared-coverage）。
 * 规格：logos/resources/test/smoke/core-smoke-test-cases.md「OpenLogos 0.16.35 部署前要求发布级验收通过安装态 smoke（SMOKE-core-404～407）」；
 * 部署：core-01-deployment-plan.md「OpenLogos 0.16.35 本机测试环境发布（release-gate-and-shared-coverage）」。
 *
 *   - SMOKE-core-404：安装态版本与制品身份。
 *   - SMOKE-core-405：门禁已识别（env check 无 ENV_UNKNOWN_FIELD，env show prod 含 require_release_pass: true）。
 *   - SMOKE-core-406：没有发布级 PASS 时拒绝部署且零写入（DEPLOY_RELEASE_UNVERIFIED）。
 *   - SMOKE-core-407：发布级验收 PASS 后同一提交可以部署（依赖 SMOKE-core-406 的同一项目）。
 *
 * **入口判断次序**（规格「四、自动化与证据要求」）：
 *   ① 宿主已指定 OPENLOGOS_SMOKE_ENV 且不是 test → 为全部 owned ID 写带原因的显式 skip（env-not-test），以 0 退出；
 *   ② 适用窗口：活跃变更为本提案，或 OPENLOGOS_RGSC_SMOKE=1；窗口外写 skip；
 *   ③ 部署前置：没有本提案在 test 的成功 deploy 写显式 skip；有记录时回执须同一 deploy_id、result=done、environment=test、
 *      candidate_version 等于源码候选版本与 APPROVED_VERSION、entry_realpath 为非空绝对路径，否则 fail。
 *
 * 全局 CLI 子进程在独立进程组中运行并限时 120 秒。全部写入只在一次性目录内，结束即删除；对全局安装态只读。
 * 环境变量一律使用 OPENLOGOS_RGSC_ 前缀。
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as nodeFs from 'node:fs';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { exitNotApplicable, recordSmokeNotApplicable } from './lib/smoke-not-applicable.mjs';
import { assetManifestVerdict, candidateVersion, installedVersionProblem, receiptEntryProblem, writeAll } from './smoke-runner-discovery.js';
import { resolveGlobalEntry } from './smoke-verify-git-local-only.js';

export const SLUG = 'release-gate-and-shared-coverage';
/** 本次批准的目标版本（需求 AC-REL-GATE-11）：装入其他版本号时不算达成。 */
export const APPROVED_VERSION = '0.16.35';
export const OWNED = ['SMOKE-core-404', 'SMOKE-core-405', 'SMOKE-core-406', 'SMOKE-core-407'];
const ENVIRONMENT = 'local-global-temp-project';
const DEPLOY_LEDGER = 'logos/.openlogos-runtime/deployments.jsonl';
const DEPLOY_RECEIPT = 'logos/.openlogos-runtime/local-install/last-deploy.json';
const DEPLOY_ENV = 'test';
const HISTORY_REL = 'logos/resources/verify/history';
const PLATFORM = `${process.platform}-${process.arch}`;
const CHILD_TIMEOUT_MS = (() => {
  const v = Number(process.env.OPENLOGOS_RGSC_SMOKE_CHILD_TIMEOUT_MS);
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
const tempDir = tag => { const d = realpathSync(mkdtempSync(join(tmpdir(), `openlogos-smoke-rgsc-${tag}-`))); scopes.push(d); return d; };
function put(root, rel, content, mode) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
  if (mode !== undefined) chmodSync(join(root, rel), mode);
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
    if (key === 'OPENLOGOS_SMOKE_RESULT_PATH' || key === 'OPENLOGOS_SMOKE_ENV' || key === 'OPENLOGOS_SMOKE_MODULE' || key.startsWith('OPENLOGOS_RGSC_')) delete env[key];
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
/** 执行子进程并按预期退出码判定（expectExit 为数组时取其中之一）；完整参数与输出记入本用例的命令轨迹。 */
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
const GIT_ID = { GIT_AUTHOR_NAME: 'rgsc', GIT_AUTHOR_EMAIL: 'rgsc@example.invalid', GIT_COMMITTER_NAME: 'rgsc', GIT_COMMITTER_EMAIL: 'rgsc@example.invalid' };
const git = (root, args, expectExit = 0) => expectRun(`git ${args.join(' ')}`, 'git', args, { cwd: root, env: cleanEnv(GIT_ID), expectExit });

const fail = (message, evidence = []) => Object.assign(new Error(message), { evidence });
const check = (ok, message, evidence) => { if (!ok) throw fail(message, evidence); };
/** --format json 输出中最后一行 JSON envelope。 */
function envelope(text, label) {
  const line = text.trim().split('\n').reverse().find(l => l.trim().startsWith('{'));
  try { return JSON.parse(line); } catch { throw fail(`${label} 的输出不是 JSON envelope：${text.slice(0, 200)}`); }
}

/**
 * 夹具 RG：经被测 CLI 的 init（claude-code）建立项目，单模块 core launched；登记表 prod 为 script 方式（部署脚本只向一次性
 * 发布目录写标记文件）并写 require_release_pass: true；测试命令为记录型小程序（记录收到的 OPENLOGOS_VERIFY_LEVEL，
 * 为测试规格中唯一的用例写一条通过结果）；git 提交，工作区干净。
 */
export async function fixtureRG(entry, tag) {
  const root = tempDir(tag);
  const publish = tempDir(`${tag}-publish`);
  const levelLog = join(tempDir(`${tag}-level`), 'level.log');
  CASE_FIXTURES.push({ tag, root, publish, levelLog });
  await cli(entry, root, ['init', `rgsc-${tag}`, '--locale', 'zh', '--ai-tool', 'claude-code']);
  put(root, 'logos/logos-project.yaml', 'project:\n  name: "rgsc-smoke"\nmodules:\n  - id: core\n    name: Core\n    lifecycle: launched\nscenario_counter:\n  next_id: 40\nresource_index: []\n');
  const cfgPath = join(root, 'logos/logos.config.json');
  const cfg = JSON.parse(readFileSync(cfgPath, 'utf8'));
  cfg.verify = { ...(cfg.verify ?? {}), result_path: 'logos/resources/verify/test-results.jsonl', pre_run_command: 'node record.js' };
  writeFileSync(cfgPath, `${JSON.stringify(cfg, null, 2)}\n`);
  put(root, 'logos/resources/test/core-S01-test-cases.md', '# core-S01\n\n| ID | 描述 |\n|---|---|\n| UT-S01-01 | demo |\n');
  put(root, 'record.js', `const fs = require('fs');
fs.mkdirSync('logos/resources/verify', { recursive: true });
fs.appendFileSync('logos/resources/verify/test-results.jsonl', JSON.stringify({ id: 'UT-S01-01', status: 'pass', timestamp: new Date().toISOString() }) + '\\n');
fs.appendFileSync(${JSON.stringify(levelLog)}, (process.env.OPENLOGOS_VERIFY_LEVEL ?? 'null') + '\\n');
`);
  put(root, 'deploy/run.sh', `#!/bin/sh\nmkdir -p "${publish}"\necho "$OPENLOGOS_DEPLOY_ID $OPENLOGOS_DEPLOY_REF" >> "${publish}/marker.txt"\n`, 0o755);
  put(root, 'logos/environments.yaml', 'schema_version: 1\nenvironments:\n  - id: prod\n    name: Production\n    tier: prod\n    deploy: {mode: script, script: deploy/run.sh}\n    require_release_pass: true\n');
  const ignore = existsSync(join(root, '.gitignore')) ? readFileSync(join(root, '.gitignore'), 'utf8') : '';
  put(root, '.gitignore', `${ignore}\nlogos/.openlogos-runtime/\n.codex-home/\n`);
  await git(root, ['init', '-q']);
  await git(root, ['add', '-A']);
  await git(root, ['commit', '-q', '-m', 'rgsc fixture']);
  const head = (await git(root, ['rev-parse', 'HEAD'])).stdout.trim();
  return { tag, root, publish, levelLog, head };
}

/** 项目全部文件（不含 .git）的 SHA-256 清单。 */
function treeHash(root) {
  const out = [];
  const walk = dir => {
    for (const name of readdirSync(dir).sort()) {
      if (name === '.git') continue;
      const p = join(dir, name);
      if (statSync(p).isDirectory()) { out.push(`D ${p.slice(root.length)}`); walk(p); } else out.push(`F ${p.slice(root.length)} ${sha256(readFileSync(p))}`);
    }
  };
  walk(root);
  return sha256(out.join('\n'));
}

/** 失败证据：本用例每次 CLI 调用的参数与完整输出、记录型测试命令的记录与相关文件的 SHA-256。 */
export function failureArtifacts(fixtures = CASE_FIXTURES, trace = CASE_TRACE) {
  const lines = [];
  for (const fx of fixtures) {
    lines.push(`artifact.fixture[${fx.tag}].level_log=${existsSync(fx.levelLog) ? readFileSync(fx.levelLog, 'utf8') : '（不存在）'}`);
    lines.push(`artifact.fixture[${fx.tag}].publish_marker=${existsSync(join(fx.publish, 'marker.txt')) ? readFileSync(join(fx.publish, 'marker.txt'), 'utf8') : '（不存在）'}`);
    for (const rel of ['logos/environments.yaml', DEPLOY_LEDGER]) {
      const abs = join(fx.root, rel);
      lines.push(`artifact.fixture[${fx.tag}].sha256[${rel}]=${existsSync(abs) ? sha256(readFileSync(abs)) : '（不存在）'}`);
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
/** SMOKE-core-406 建立、SMOKE-core-407 继续使用的同一项目。 */
let GATE_FIXTURE = null;
export const IDENTITY_CASE = 'SMOKE-core-404';
export const DEPENDENT_CASES = { 'SMOKE-core-407': 'SMOKE-core-406' };

/** 批准版本、全局版本、部署回执与源码候选版本四者必须相等。 */
export function approvedVersionProblem(installed, receipt, source, approved = APPROVED_VERSION) {
  const mismatch = [];
  if (installed !== approved) mismatch.push(`全局 --version=${installed}`);
  if (receipt?.candidate_version !== approved) mismatch.push(`部署回执 candidate_version=${receipt?.candidate_version ?? null}`);
  if (source !== approved) mismatch.push(`源码候选版本=${source}`);
  return mismatch.length > 0 ? `装入的版本不是本次批准的目标版本 ${approved}：${mismatch.join('；')}` : null;
}

export const CASES = {
  'SMOKE-core-404': async (entry) => {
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

  'SMOKE-core-405': async (entry) => {
    const fx = await fixtureRG(entry, 'recognize');
    const chk = envelope((await cli(entry, fx.root, ['env', 'check', '--format', 'json'])).stdout, 'env check');
    const show = envelope((await cli(entry, fx.root, ['env', 'show', 'prod', '--format', 'json'])).stdout, 'env show prod');
    const evidence = [`env_check=${JSON.stringify(chk.data)}`, `require_release_pass=${JSON.stringify(show.data?.require_release_pass)}`];
    check(chk.data?.ok === true, 'env check 未通过', evidence);
    check(!JSON.stringify(chk.data?.warnings ?? []).includes('ENV_UNKNOWN_FIELD'), 'env check 把 require_release_pass 当作未知字段', evidence);
    check(show.data?.require_release_pass === true, 'env show prod 没有输出 require_release_pass: true', evidence);
    return { detail: '安装态 CLI 识别 require_release_pass：env check 通过且无未知字段警告，env show prod 显示门禁已启用', evidence };
  },

  'SMOKE-core-406': async (entry) => {
    const fx = await fixtureRG(entry, 'gate');
    GATE_FIXTURE = fx;
    const before = treeHash(fx.root);
    const r = await cli(entry, fx.root, ['deploy', '--env', 'prod', '--ref', 'HEAD', '--channel', 'version', '--format', 'json'], { expectExit: 1, env: {} });
    const error = envelope(r.stderr, 'deploy（预期被拒）').error;
    const evidence = [`error=${JSON.stringify(error)}`];
    check(error?.code === 'DEPLOY_RELEASE_UNVERIFIED', `错误码应为 DEPLOY_RELEASE_UNVERIFIED，实际 ${error?.code}`, evidence);
    check(error?.details?.reason === 'no_conclusive_run', `details.reason 应为 no_conclusive_run，实际 ${error?.details?.reason}`, evidence);
    check(error?.details?.platform === PLATFORM, `details.platform 应为本机平台 ${PLATFORM}，实际 ${error?.details?.platform}`, evidence);
    check(!existsSync(join(fx.publish, 'marker.txt')), '部署脚本被执行了（发布目录出现标记文件）', evidence);
    check(treeHash(fx.root) === before, '被拒的部署改动了项目文件（应零写入）', evidence);
    return { detail: '没有发布级 PASS 时 deploy 以 DEPLOY_RELEASE_UNVERIFIED 拒绝，零执行、零写入', evidence };
  },

  'SMOKE-core-407': async (entry) => {
    const fx = GATE_FIXTURE;
    if (!fx) throw new Error('缺少 SMOKE-core-406 建立的项目');
    const v = envelope((await cli(entry, fx.root, ['verify', '--release', '--format', 'json'])).stdout, 'verify --release');
    const levels = existsSync(fx.levelLog) ? readFileSync(fx.levelLog, 'utf8').trim().split('\n') : [];
    const runs = existsSync(join(fx.root, HISTORY_REL)) ? readdirSync(join(fx.root, HISTORY_REL)).filter(n => n.endsWith('.json')).map(n => n.slice(0, -5)) : [];
    const evidence = [`gate=${JSON.stringify(v.data?.gate)}`, `levels=${JSON.stringify(levels)}`, `runs=${JSON.stringify(runs)}`];
    check(v.data?.gate?.result === 'PASS', 'verify --release 未得到 PASS', evidence);
    check(levels.length > 0 && levels.every(l => l === 'release'), '测试命令没有收到 OPENLOGOS_VERIFY_LEVEL=release', evidence);
    check(runs.length === 1, `应恰有一次发布级运行记录，实际 ${runs.length}`, evidence);
    const d = envelope((await cli(entry, fx.root, ['deploy', '--env', 'prod', '--ref', 'HEAD', '--channel', 'version', '--format', 'json'])).stdout, 'deploy');
    evidence.push(`deploy=${JSON.stringify({ status: d.data?.status, release_run_id: d.data?.release_run_id, ref: d.data?.ref })}`);
    check(d.data?.status === 'done', `deploy 状态应为 done，实际 ${d.data?.status}`, evidence);
    check(d.data?.release_run_id === runs[0], `release_run_id 应为 ${runs[0]}，实际 ${d.data?.release_run_id}`, evidence);
    check(existsSync(join(fx.publish, 'marker.txt')), '部署脚本没有执行（发布目录没有标记文件）', evidence);
    const ledger = readFileSync(join(fx.root, DEPLOY_LEDGER), 'utf8').trim().split('\n').map(l => JSON.parse(l)).filter(r => r.kind === 'deploy');
    check(ledger.at(-1)?.release_run_id === runs[0], '账本 deploy 记录没有携带同一 release_run_id', evidence);
    return { detail: '发布级验收 PASS（测试命令收到 release 级别）后同一提交部署成功，记录携带 release_run_id', evidence };
  },
};

/**
 * 逐例分派。身份用例（SMOKE-core-404）是其余用例的前置条件：它失败时其余用例不执行，各写一条失败记录；
 * SMOKE-core-407 依赖 SMOKE-core-406 的项目：406 失败时 407 判 fail 并注明未执行。
 */
export async function dispatchCases(entry, deployed, cases = CASES) {
  DEPLOYED = deployed;
  GATE_FIXTURE = null;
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
    console.log(`部署前要求发布级验收通过安装态 smoke 不适用于环境 ${TARGET_ENV}，已写显式 skip`);
    process.exit(0);
  }
  // ② 适用窗口
  if (activeChange() !== SLUG && process.env.OPENLOGOS_RGSC_SMOKE !== '1') {
    exitNotApplicable(OWNED, {
      reason: `非本案安装态验收窗口：需活跃变更 ${SLUG} 或 OPENLOGOS_RGSC_SMOKE=1`,
      missing: ['active-change', 'OPENLOGOS_RGSC_SMOKE'], environment: ENVIRONMENT, repoRoot,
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
