#!/usr/bin/env node
/**
 * SMOKE-core-393～SMOKE-core-399：0.16.33 共享路径覆盖声明的**安装态**取证（提案 shared-path-declared-coverage）。
 * 规格：logos/resources/test/smoke/core-smoke-test-cases.md「OpenLogos 0.16.33 共享路径覆盖声明安装态 smoke（SMOKE-core-393～399）」；
 * 部署：core-01-deployment-plan.md「OpenLogos 0.16.33 本机测试环境发布（shared-path-declared-coverage）」。
 *
 *   - SMOKE-core-393：安装态版本、制品身份（批准版本、全局版本、部署回执、源码候选版本四者相等）与 status 展示覆盖声明。
 *   - SMOKE-core-394：没有覆盖声明的共享文件被改动：不扩大到全量，警告指明文件。
 *   - SMOKE-core-395：有覆盖声明：声明场景的用例进入清单并被执行。
 *   - SMOKE-core-396：声明接不住与写错的条目：不扩大，指明声明与条目位置，其他条目照常生效。
 *   - SMOKE-core-397：验收配置的相关字段变化：不扩大到全量，警告写明文件与字段。
 *   - SMOKE-core-398：提案声明要求全量时仍执行全部用例。
 *   - SMOKE-core-399：脚手架对 shared_change 的注释为新口径。
 *
 * **入口判断次序**（规格「四、自动化与证据要求」）：
 *   ① 宿主已指定 OPENLOGOS_SMOKE_ENV 且不是 test → 为全部 owned ID 写带原因的显式 skip（env-not-test），以 0 退出；
 *   ② 适用窗口：活跃变更为本提案，或 OPENLOGOS_SPDC_SMOKE=1；窗口外写 skip；
 *   ③ 部署前置：先读部署账本——没有本提案在 test 的成功 deploy 才写显式 skip；有记录时须与本机回执同一 deploy_id、
 *      result=done、environment=test，源码候选版本须可读且等于回执 candidate_version 与 APPROVED_VERSION、
 *      entry_realpath 为非空绝对路径，否则 fail。
 *
 * runner 直接执行全局 CLI，不经 AI 工具调用，guard 不介入，也不执行分层开关命令（开关由直接写配置设定）。测试入口是 runner
 * 写入一次性项目的小程序，只决定上报哪些用例的结果，不是被测对象。「入口收到了什么清单」「为哪些用例写了结果」读入口记下的原文，
 * 不从 CLI 的文本输出推断。子进程在独立进程组中运行并限时 120 秒。全部写入只在一次性目录内，结束即删除；对全局安装态只读。
 * 环境变量一律使用 OPENLOGOS_SPDC_ 前缀。
 */
import { spawn } from 'node:child_process';
import * as nodeFs from 'node:fs';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { exitNotApplicable, recordSmokeNotApplicable } from './lib/smoke-not-applicable.mjs';
import { assetManifestVerdict, candidateVersion, installedVersionProblem, parseEnvelope, receiptEntryProblem, writeAll } from './smoke-runner-discovery.js';
import { resolveGlobalEntry } from './smoke-verify-git-local-only.js';

export const SLUG = 'shared-path-declared-coverage';
/** 本次批准的目标版本（需求 AC-SHARED-COV-18）：装入其他版本号时不算达成。 */
export const APPROVED_VERSION = '0.16.33';
export const OWNED = [
  'SMOKE-core-393', 'SMOKE-core-394', 'SMOKE-core-395', 'SMOKE-core-396',
  'SMOKE-core-397', 'SMOKE-core-398', 'SMOKE-core-399',
];
const ENVIRONMENT = 'local-global-temp-project';
const DEPLOY_LEDGER = 'logos/.openlogos-runtime/deployments.jsonl';
const DEPLOY_RECEIPT = 'logos/.openlogos-runtime/local-install/last-deploy.json';
const DEPLOY_ENV = 'test';
const ELIGIBLE_ENV = 'OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS';
const CONFIG = 'logos/logos.config.json';
const RESULTS = 'logos/resources/verify/test-results.jsonl';
const REPORT = 'logos/resources/verify/acceptance-report.md';
const PROPOSAL = 'spdc-smoke';
/** 缺省提案集合：主链路 UT-S01-01 与声明场景 S02 的两条；UT-S01-02、UT-S03-01、S08 的两条在集合之外。 */
export const P_IDS = ['UT-S01-01', 'UT-S02-01', 'UT-S02-02'];

/**
 * S02 的场景文档 delta（fix-stale-regression-baselines）：让 S02 同时是本提案 delta 触及的场景（分层验收按文件名判定，
 * 功能规格 §2.109.5）。0.16.40 起完整档只纳入有 delta 或共享路径覆盖的场景（§2.121.3），只来自声明的场景不再并入；
 * 有了这份 delta，S02 在各历史版本与当前版本上都进入受影响场景，缺省提案集合不变。
 */
const S02_DELTA_REL = 'deltas/prd/3-technical-plan/2-scenario-implementation/core-S02-fixture.md';
const S02_DELTA = '## MODIFIED — S02 夹具场景\n\n夹具 delta：本提案改到 S02 的场景文档。\n';
export const S08_IDS = ['UT-S08-01', 'UT-S08-02'];
export const ALL_IDS = ['UT-S01-01', 'UT-S01-02', 'UT-S02-01', 'UT-S02-02', 'UT-S03-01', 'UT-S08-01', 'UT-S08-02'];
const CHILD_TIMEOUT_MS = (() => {
  const v = Number(process.env.OPENLOGOS_SPDC_SMOKE_CHILD_TIMEOUT_MS);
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
const tempDir = tag => { const d = realpathSync(mkdtempSync(join(tmpdir(), `openlogos-smoke-spdc-${tag}-`))); scopes.push(d); return d; };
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
    if (key === 'OPENLOGOS_SMOKE_RESULT_PATH' || key === 'OPENLOGOS_SMOKE_ENV' || key === 'OPENLOGOS_SMOKE_MODULE' || key.startsWith('OPENLOGOS_SPDC_')) delete env[key];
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
async function cli(entry, cwd, args, { expectExit = 0, json = null } = {}) {
  const label = `全局 CLI ${args.join(' ')}`;
  const r = await expectRun(label, process.execPath, [entry, ...args], {
    cwd, expectExit, env: cleanEnv({ OPENLOGOS_CODEX_PERSONAL_HOME: join(cwd, '.codex-home') }),
  });
  if (!json) return r;
  return { ...r, data: parseEnvelope(r.stdout, json, label).data };
}
const GIT_ID = { GIT_AUTHOR_NAME: 'spdc', GIT_AUTHOR_EMAIL: 'spdc@example.invalid', GIT_COMMITTER_NAME: 'spdc', GIT_COMMITTER_EMAIL: 'spdc@example.invalid' };
async function git(root, args) {
  await expectRun(`git ${args.join(' ')}`, 'git', args, { cwd: root, env: cleanEnv(GIT_ID) });
}

const fail = (message, evidence = []) => Object.assign(new Error(message), { evidence });
const check = (ok, message, evidence) => { if (!ok) throw fail(message, evidence); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const table = ids => `${['| ID | 描述 |', '|---|---|', ...ids.map(id => `| ${id} | ${id} 夹具 |`)].join('\n')}\n`;
const mainPath = ids => `\n## 主链路用例\n\n${ids.map(id => `- ${id}`).join('\n')}\n`;
const readConfig = root => JSON.parse(readFileSync(join(root, CONFIG), 'utf8'));
const writeConfig = (root, cfg) => writeFileSync(join(root, CONFIG), `${JSON.stringify(cfg, null, 2)}\n`);
const warningOf = (data, code) => (data.warnings ?? []).find(w => w.code === code) ?? null;
const sortedIds = ids => [...ids].sort();

/** 测试入口：记下收到的清单原文；有清单时只为清单内的用例写通过结果，否则为全部已定义用例写；写出了哪些用例另记到项目外。 */
const ENTRY = `import fs from 'node:fs';
import path from 'node:path';
const [rawFile, executedFile, resultPath] = process.argv.slice(2);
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
const run = eligible ? all.filter(id => eligible.includes(id)) : all;
fs.writeFileSync(executedFile, JSON.stringify(run));
fs.mkdirSync(path.dirname(resultPath), { recursive: true });
fs.writeFileSync(resultPath, run.map(id => JSON.stringify({ id, status: 'pass', scenario: id.split('-')[1], timestamp: new Date().toISOString() })).join('\\n') + (run.length ? '\\n' : ''));
`;

/**
 * 夹具 G：一次性 git 项目，经被测 CLI 的 init 建立并 sync；单模块 core launched；已合并测试规格 S01（主链路 UT-S01-01）、
 * S02、S03、S08；仓库根有 package.json、infra/router.toml、other/x.txt、src/a.txt；verify.layered 由 runner 直接写为
 * { enabled: true, shared_paths: <各用例指定> }（sharedPaths 为 undefined 时不写 shared_paths）。
 * proposal 为 false 时不建立提案（只提交）；否则经被测 CLI 的 change 建立活跃提案（不合并、没有切片清单），声明
 * assessed / shared_change / scenarios: [S02]，在提案目录写入 S02 的场景文档 delta（S02_DELTA_REL），提案期间修改 src/a.txt。
 */
export async function fixtureG(entry, tag, { sharedPaths, proposal = true, sharedChange = false } = {}) {
  const root = tempDir(tag);
  const outside = tempDir(`${tag}-out`);
  const fx = { tag, root, outside, eligibleRaw: join(outside, 'eligible-raw.txt'), executed: join(outside, 'executed.json') };
  CASE_FIXTURES.push(fx);
  await cli(entry, root, ['init', `spdc-${tag}`, '--locale', 'zh', '--ai-tool', 'claude-code']);
  put(root, 'logos/logos-project.yaml', 'project:\n  name: "spdc-smoke"\nmodules:\n  - id: core\n    name: Core\n    lifecycle: launched\nscenario_counter:\n  next_id: 40\nresource_index: []\n');
  put(root, 'logos/resources/test/core-S01-test-cases.md', table(['UT-S01-01', 'UT-S01-02']) + mainPath(['UT-S01-01']));
  put(root, 'logos/resources/test/core-S02-test-cases.md', table(['UT-S02-01', 'UT-S02-02']));
  put(root, 'logos/resources/test/core-S03-test-cases.md', table(['UT-S03-01']));
  put(root, 'logos/resources/test/core-S08-test-cases.md', table(S08_IDS));
  put(root, 'package.json', '{ "name": "spdc-smoke" }\n');
  put(root, 'infra/router.toml', 'a = 0\n');
  put(root, 'other/x.txt', 'x\n');
  put(root, 'src/a.txt', 'a\n');
  put(root, 'tools/spdc-entry.mjs', ENTRY);
  await cli(entry, root, ['sync']);
  const cfg = readConfig(root);
  cfg.verify = {
    ...(cfg.verify ?? {}), result_path: RESULTS, sandbox_mode: 'off',
    pre_run_command: `node tools/spdc-entry.mjs ${JSON.stringify(fx.eligibleRaw)} ${JSON.stringify(fx.executed)} ${RESULTS}`,
    layered: sharedPaths === undefined ? { enabled: true } : { enabled: true, shared_paths: sharedPaths },
  };
  writeConfig(root, cfg);
  await git(root, ['init', '-q']);
  await git(root, ['add', '-A']);
  await git(root, ['commit', '-q', '-m', 'spdc fixture']);
  if (!proposal) return fx;
  await cli(entry, root, ['change', PROPOSAL]);
  setDeclaration(root, sharedChange);
  put(root, join('logos/changes', PROPOSAL, S02_DELTA_REL), S02_DELTA);
  put(root, 'src/a.txt', 'a2\n');
  return fx;
}
function setDeclaration(root, sharedChange) {
  const proposalPath = join(root, 'logos/changes', PROPOSAL, 'proposal.md');
  const content = readFileSync(proposalPath, 'utf8');
  const yaml = `schema: openlogos/affected-scenarios@1\nassessment: assessed\nshared_change: ${sharedChange ? 'true' : 'false'}\nscenarios:\n  - id: S02\n    reason: 夹具声明 S02 受波及\n`;
  const next = content.replace(/(## 受影响场景\s*\n+```yaml\n)[\s\S]*?(```)/, (_m, open, close) => `${open}${yaml}${close}`);
  if (next === content) throw new Error('proposal.md 中找不到可改写的「受影响场景」段');
  writeFileSync(proposalPath, next);
}
/**
 * 预期门禁 PASS 的提案级验收：非 0 退出码一律判失败（规格「判定方式」：非预期退出码判 fail），不读取信封里的字段来放行。
 */
export const verifyOf = async (entry, fx) => (await cli(entry, fx.root, ['verify', '--format', 'json'], { json: 'verify' })).data;
/** 测试入口记下的清单原文与实际写出结果的用例；两份记录缺一即判失败，不以空数组代替缺失的执行证据。 */
export function entryRecord(fx) {
  check(existsSync(fx.eligibleRaw), '测试入口没有经 verify 被调用，没有记下清单原文', []);
  check(existsSync(fx.executed), '测试入口没有留下执行记录（实际写出结果的用例），无法判定执行了哪些用例', []);
  const raw = readFileSync(fx.eligibleRaw, 'utf8');
  let eligible = null;
  try { const v = JSON.parse(raw); if (Array.isArray(v)) eligible = v; } catch { /* 没有清单 */ }
  let executed;
  try { executed = JSON.parse(readFileSync(fx.executed, 'utf8')); } catch (e) { throw fail(`测试入口的执行记录无法解析：${e instanceof Error ? e.message : String(e)}`); }
  check(Array.isArray(executed), '测试入口的执行记录不是数组', []);
  return { raw, eligible, executed };
}

/** 失败证据：本用例每条命令的完整输出，及各夹具的配置、提案「受影响场景」段、清单与结果文件原文；文件不存在时写明缺失。 */
export function failureArtifacts(fixtures = CASE_FIXTURES, trace = CASE_TRACE) {
  const lines = [];
  const raw = (path, missing) => (existsSync(path) ? readFileSync(path, 'utf8') : missing);
  for (const fx of fixtures) {
    lines.push(`artifact.fixture[${fx.tag}].config=${raw(join(fx.root, CONFIG), '（缺失：配置文件不存在）')}`);
    const proposal = raw(join(fx.root, 'logos/changes', PROPOSAL, 'proposal.md'), '');
    const section = /## 受影响场景[\s\S]*?```yaml\n([\s\S]*?)```/.exec(proposal);
    lines.push(`artifact.fixture[${fx.tag}].affected_scenarios=${section ? section[1] : '（缺失：没有提案或没有「受影响场景」段）'}`);
    lines.push(`artifact.fixture[${fx.tag}].eligible_raw=${raw(fx.eligibleRaw, '（缺失：入口没有经 verify 被调用，没有记下清单原文）')}`);
    lines.push(`artifact.fixture[${fx.tag}].results=${raw(join(fx.root, RESULTS), '（缺失：结果文件不存在）')}`);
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
export const IDENTITY_CASE = 'SMOKE-core-393';

/** 批准版本、全局版本、部署回执与源码候选版本四者必须相等；只有关系式相等而版本不是批准版本时同样判不符。 */
export function approvedVersionProblem(installed, receipt, source, approved = APPROVED_VERSION) {
  const mismatch = [];
  if (installed !== approved) mismatch.push(`全局 --version=${installed}`);
  if (receipt?.candidate_version !== approved) mismatch.push(`部署回执 candidate_version=${receipt?.candidate_version ?? null}`);
  if (source !== approved) mismatch.push(`源码候选版本=${source}`);
  return mismatch.length > 0 ? `装入的版本不是本次批准的目标版本 ${approved}：${mismatch.join('；')}` : null;
}

export const CASES = {
  'SMOKE-core-393': async (entry) => {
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
    check(problems.length === 0, problems.join('；'), evidence);
    // ③ status 展示覆盖声明
    const fx = await fixtureG(entry, 'id', { sharedPaths: ['**/package.json', { path: 'infra/**', covered_by: ['S08'] }], proposal: false });
    const st = (await cli(entry, fx.root, ['layered', 'status', '--format', 'json'], { json: 'layered status' })).data;
    evidence.push(`status.config=${JSON.stringify(st.config)}`);
    check(st.cli_version === APPROVED_VERSION, `status 的 cli_version=${st.cli_version}`, evidence);
    check(same(st.config.shared_paths, ['**/package.json', 'infra/**']), 'status 的 shared_paths 不符', evidence);
    check(st.config.shared_paths_source === 'config', 'status 的 shared_paths_source 不是 config', evidence);
    check(same(st.config.shared_path_coverage, [{ path: 'infra/**', covered_by: ['S08'] }]), 'status 的 shared_path_coverage 不符', evidence);
    check(same(st.config.invalid_fields, []), 'status 的 invalid_fields 不为空', evidence);
    return { detail: `安装态为批准版本 ${APPROVED_VERSION}，制品身份与回执一致，status 显示覆盖声明`, evidence };
  },

  'SMOKE-core-394': async (entry) => {
    const fx = await fixtureG(entry, 'uncovered');
    put(fx.root, 'package.json', '{ "name": "spdc-smoke", "version": "2.0.0" }\n');
    const data = await verifyOf(entry, fx);
    const rec = entryRecord(fx);
    const report = existsSync(join(fx.root, REPORT)) ? readFileSync(join(fx.root, REPORT), 'utf8') : '';
    const evidence = [`layers.expansion=${JSON.stringify(data.layers?.expansion)}`, `layers.shared_paths=${JSON.stringify(data.layers?.shared_paths)}`, `warnings=${JSON.stringify(data.warnings ?? [])}`, `eligible_raw=${rec.raw}`];
    check(data.gate?.result === 'PASS', `门禁不是 PASS：${JSON.stringify(data.gate)}`, evidence);
    check(data.layers?.expansion?.level === 'none', '扩大级别不是 none', evidence);
    check(!data.layers.expansion.reasons.some(r => r.code === 'shared_path_changed'), '仍出现 shared_path_changed', evidence);
    check(same(data.layers.shared_paths?.uncovered, [{ file: 'package.json', kind: 'shared_path', detail: 'package.json' }]), 'uncovered 不符', evidence);
    check(same(warningOf(data, 'layered_shared_change_unverified')?.files, ['package.json']), '未验证警告不符', evidence);
    check(same(sortedIds(rec.eligible ?? []), P_IDS), '入口收到的清单不是缺省提案集合', evidence);
    check(same(sortedIds(rec.executed), P_IDS), '入口为集合外用例写了结果', evidence);
    check(report.includes('共享路径改动') && report.includes('package.json'), '验收报告没有「共享路径改动」或没有列出 package.json', evidence);
    return { detail: '没有覆盖声明的共享文件被改动：不扩大到全量，警告与报告指明该文件', evidence };
  },

  'SMOKE-core-395': async (entry) => {
    const fx = await fixtureG(entry, 'covered', { sharedPaths: [{ path: 'infra/**', covered_by: ['S08'] }] });
    put(fx.root, 'infra/router.toml', 'a = 1\n');
    const data = await verifyOf(entry, fx);
    const rec = entryRecord(fx);
    const evidence = [`layers.expansion=${JSON.stringify(data.layers?.expansion)}`, `layers.affected.scenarios=${JSON.stringify(data.layers?.affected?.scenarios)}`, `layers.shared_paths=${JSON.stringify(data.layers?.shared_paths)}`, `eligible_raw=${rec.raw}`];
    check(data.gate?.result === 'PASS', `门禁不是 PASS：${JSON.stringify(data.gate)}`, evidence);
    check(data.layers?.expansion?.level === 'none', '扩大级别不是 none', evidence);
    const s08 = data.layers.affected.scenarios.find(s => s.id === 'S08');
    check(Boolean(s08?.sources?.includes('shared_path')), 'S08 的来源不含 shared_path', evidence);
    check(same(data.layers.shared_paths?.covered, [{ file: 'infra/router.toml', scenarios: ['S08'] }]), 'covered 不符', evidence);
    check(same(data.layers.shared_paths?.uncovered, []), 'uncovered 不为空', evidence);
    check(!warningOf(data, 'layered_shared_change_unverified'), '出现了未验证警告', evidence);
    const expected = sortedIds([...P_IDS, ...S08_IDS]);
    check(same(sortedIds(rec.eligible ?? []), expected), '入口收到的清单不是缺省集合加 S08', evidence);
    evidence.push(`executed=${JSON.stringify(rec.executed)}`);
    check(same(sortedIds(rec.executed), expected), '入口实际执行的用例不是缺省集合加 S08 的两条', evidence);
    return { detail: '有覆盖声明：S08 的用例进入清单并被执行', evidence };
  },

  'SMOKE-core-396': async (entry) => {
    const evidence = [];
    // ① 声明的场景不存在
    const a = await fixtureG(entry, 'unusable', { sharedPaths: [{ path: 'infra/**', covered_by: ['S99'] }] });
    put(a.root, 'infra/router.toml', 'a = 1\n');
    const da = await verifyOf(entry, a);
    const ra = entryRecord(a);
    evidence.push(`①.layers.shared_paths=${JSON.stringify(da.layers?.shared_paths)}`, `①.warnings=${JSON.stringify(da.warnings ?? [])}`, `①.eligible_raw=${ra.raw}`);
    check(da.layers?.expansion?.level === 'none', '①：扩大级别不是 none', evidence);
    check(same(da.layers.shared_paths?.unusable_declarations, [{ path: 'infra/**', scenario: 'S99', reason: 'scenario_not_found' }]), '①：unusable_declarations 不符', evidence);
    check(same((da.layers.shared_paths?.uncovered ?? []).map(u => u.file), ['infra/router.toml']), '①：uncovered 不符', evidence);
    check(Boolean(warningOf(da, 'layered_coverage_declaration_unusable')) && Boolean(warningOf(da, 'layered_shared_change_unverified')), '①：缺少警告', evidence);
    check(same(sortedIds(ra.eligible ?? []), P_IDS), '①：入口收到的清单不是缺省提案集合', evidence);
    check(same(sortedIds(ra.executed), P_IDS), '①：入口实际执行的用例不是缺省提案集合', evidence);
    // ② 一条写错的条目与另一条有效声明并存
    const b = await fixtureG(entry, 'invalid', { sharedPaths: [{ path: 'other/**', covered_by: 'S01' }, { path: 'infra/router.toml', covered_by: ['S08'] }] });
    put(b.root, 'infra/router.toml', 'a = 1\n');
    const db = await verifyOf(entry, b);
    const rb = entryRecord(b);
    evidence.push(`②.layers.shared_paths=${JSON.stringify(db.layers?.shared_paths)}`, `②.warnings=${JSON.stringify(db.warnings ?? [])}`, `②.eligible_raw=${rb.raw}`);
    check(db.layers?.expansion?.level === 'none', '②：扩大级别不是 none', evidence);
    check(same(warningOf(db, 'layered_config_invalid')?.fields, ['verify.layered.shared_paths[0].covered_by']), '②：layered_config_invalid 的 fields 不符', evidence);
    check(same(db.layers.shared_paths?.covered, [{ file: 'infra/router.toml', scenarios: ['S08'] }]), '②：covered 不符', evidence);
    check(same(sortedIds(rb.eligible ?? []), sortedIds([...P_IDS, ...S08_IDS])), '②：入口收到的清单不是缺省集合加 S08', evidence);
    check(same(sortedIds(rb.executed), sortedIds([...P_IDS, ...S08_IDS])), '②：入口实际执行的用例不是缺省集合加 S08', evidence);
    return { detail: '声明接不住时不扩大并指明声明；写错的条目不影响另一条声明生效', evidence };
  },

  'SMOKE-core-397': async (entry) => {
    const fx = await fixtureG(entry, 'config');
    const cfg = readConfig(fx.root);
    cfg.verify.layered = { ...cfg.verify.layered, main_path_max: 40 };
    writeConfig(fx.root, cfg);
    const data = await verifyOf(entry, fx);
    const rec = entryRecord(fx);
    const evidence = [`layers.expansion=${JSON.stringify(data.layers?.expansion)}`, `layers.shared_paths=${JSON.stringify(data.layers?.shared_paths)}`, `layers.main_path.limit=${data.layers?.main_path?.limit}`, `eligible_raw=${rec.raw}`];
    check(data.layers?.expansion?.level === 'none', '扩大级别不是 none', evidence);
    check(same(data.layers.shared_paths?.uncovered, [{ file: CONFIG, kind: 'verify_config', detail: `${CONFIG}（verify）` }]), 'uncovered 不符', evidence);
    check(Boolean(warningOf(data, 'layered_shared_change_unverified')), '缺少未验证警告', evidence);
    check(data.layers.main_path?.limit === 40, '没有按工作区当前配置执行（main_path.limit 不是 40）', evidence);
    check(same(sortedIds(rec.eligible ?? []), P_IDS), '入口收到的清单不是缺省提案集合', evidence);
    check(same(sortedIds(rec.executed), P_IDS), '入口实际执行的用例不是缺省提案集合', evidence);
    return { detail: '验收配置的相关字段变化：不扩大到全量，警告写明文件与字段', evidence };
  },

  'SMOKE-core-398': async (entry) => {
    const fx = await fixtureG(entry, 'full', { sharedPaths: [{ path: 'infra/**', covered_by: ['S08'] }], sharedChange: true });
    put(fx.root, 'infra/router.toml', 'a = 1\n');
    put(fx.root, 'package.json', '{ "name": "spdc-smoke", "version": "2.0.0" }\n');
    const data = await verifyOf(entry, fx);
    const rec = entryRecord(fx);
    const evidence = [`layers.expansion=${JSON.stringify(data.layers?.expansion)}`, `layers.execution.count=${data.layers?.execution?.count}`, `warnings=${JSON.stringify(data.warnings ?? [])}`, `executed=${JSON.stringify(rec.executed)}`];
    check(data.gate?.result === 'PASS', `门禁不是 PASS：${JSON.stringify(data.gate)}`, evidence);
    check(rec.eligible === null, `全量时入口不应收到清单，实际收到：${rec.raw}`, evidence);
    check(data.layers?.expansion?.level === 'full', '扩大级别不是 full', evidence);
    const codes = data.layers.expansion.reasons.map(r => r.code);
    check(codes.includes('shared_change_declared') && !codes.includes('shared_path_changed'), '扩大原因不符', evidence);
    check(!warningOf(data, 'layered_shared_change_unverified'), '全量时仍给出未验证警告', evidence);
    check(data.layers.execution?.count === ALL_IDS.length, `执行集合条数不是 ${ALL_IDS.length}`, evidence);
    check(same(sortedIds(rec.executed), ALL_IDS), '入口没有为全部已定义用例写结果', evidence);
    return { detail: '提案声明要求全量时仍执行全部用例', evidence };
  },

  'SMOKE-core-399': async (entry) => {
    const fx = await fixtureG(entry, 'scaffold', { proposal: false });
    await cli(entry, fx.root, ['change', 'sc-smoke']);
    const proposal = readFileSync(join(fx.root, 'logos/changes/sc-smoke/proposal.md'), 'utf8');
    const line = proposal.split('\n').find(l => l.startsWith('shared_change:')) ?? null;
    const evidence = [`shared_change_line=${line}`];
    check(line !== null && /^shared_change: false\b/.test(line), '「受影响场景」段没有 shared_change: false 一行', evidence);
    check(line.includes('要求本次提案级验收执行全部用例'), '注释不是新口径', evidence);
    check(!line.includes('是否涉及共享代码、配置或依赖'), '注释仍是旧口径', evidence);
    return { detail: '脚手架对 shared_change 的注释为「写 true 表示要求本次提案级验收执行全部用例」', evidence };
  },
};
export const SHARED_PATH_SMOKE_IDS = Object.keys(CASES);

/**
 * 逐例分派。安装态身份用例（SMOKE-core-393）是其余用例的前置条件：它失败时保留身份校验明细，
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
    console.log(`共享路径覆盖声明安装态 smoke 不适用于环境 ${TARGET_ENV}，已写显式 skip`);
    process.exit(0);
  }
  // ② 适用窗口
  if (activeChange() !== SLUG && process.env.OPENLOGOS_SPDC_SMOKE !== '1') {
    exitNotApplicable(OWNED, {
      reason: `非本案安装态验收窗口：需活跃变更 ${SLUG} 或 OPENLOGOS_SPDC_SMOKE=1`,
      missing: ['active-change', 'OPENLOGOS_SPDC_SMOKE'], environment: ENVIRONMENT, repoRoot,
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
