#!/usr/bin/env node
/**
 * SMOKE-core-412～SMOKE-core-421：0.16.37 分层验收简易档的**安装态**取证（提案 layered-lite-tier）。
 * 规格：logos/resources/test/smoke/core-smoke-test-cases.md「OpenLogos 0.16.37 分层验收简易档安装态 smoke（SMOKE-core-412～421）」；
 * 部署：core-01-deployment-plan.md「OpenLogos 0.16.37 本机测试环境发布（layered-lite-tier）」。
 *
 *   - SMOKE-core-412：安装态版本、制品身份与新参数在位。
 *   - SMOKE-core-413：未开启与完整档的验收范围与 0.16.36 一致。
 *   - SMOKE-core-414：简易档——声明不可用只执行选中的用例，起点不可用仍为全量。
 *   - SMOKE-core-415：只跑本提案用例。
 *   - SMOKE-core-416：集合为空判 FAIL，不执行预跑命令；结果文件存在与否结论相同。
 *   - SMOKE-core-417：集合预览与正式验收一致，读取不写文件。
 *   - SMOKE-core-418：主链路超限的项目按目标档位开启。
 *   - SMOKE-core-419：存量 vitest 项目接入前后，以各测试文件的执行记录为证。
 *   - SMOKE-core-420：报告与 status 给出档位与全量回归提醒。
 *   - SMOKE-core-421：部署到项目内的 guard 按档位给出审批提示。
 *
 * **入口判断次序**（规格「四、自动化与证据要求」）：
 *   ① 宿主已指定 OPENLOGOS_SMOKE_ENV 且不是 test → 为全部 owned ID 写带原因的显式 skip（env-not-test），以 0 退出；
 *   ② 适用窗口：活跃变更为本提案，或 OPENLOGOS_LLT_SMOKE=1；窗口外写 skip；
 *   ③ 部署前置：没有本提案在 test 的成功 deploy 写显式 skip；有记录时回执须同一 deploy_id、result=done、environment=test、
 *      candidate_version 等于源码候选版本与 APPROVED_VERSION、entry_realpath 为非空绝对路径，否则 fail。
 *
 * 全局 CLI、git 与 vitest 子进程在独立进程组中运行并限时（缺省 120 秒，SMOKE-core-419 的 verify 300 秒）。
 * 全部写入只在一次性目录内，结束即删除；对全局安装态只读。开关命令只在一次性项目里由 runner 以子进程执行，
 * **不在本仓执行任何开关命令**。环境变量一律使用 OPENLOGOS_LLT_ 前缀。
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as nodeFs from 'node:fs';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { exitNotApplicable, recordSmokeNotApplicable } from './lib/smoke-not-applicable.mjs';
import { assetManifestVerdict, candidateVersion, installedVersionProblem, receiptEntryProblem, writeAll } from './smoke-runner-discovery.js';
import { linkPackages, specCodeBlock, vitestBin } from './smoke-select-eligible-test-files.js';
import { resolveGlobalEntry } from './smoke-verify-git-local-only.js';

export const SLUG = 'layered-lite-tier';
/** 本次批准的目标版本（需求 AC-LAYERED-LITE-18）：装入其他版本号时不算达成。 */
export const APPROVED_VERSION = '0.16.37';
export const OWNED = [
  'SMOKE-core-412', 'SMOKE-core-413', 'SMOKE-core-414', 'SMOKE-core-415', 'SMOKE-core-416',
  'SMOKE-core-417', 'SMOKE-core-418', 'SMOKE-core-419', 'SMOKE-core-420', 'SMOKE-core-421',
];
const ENVIRONMENT = 'local-global-temp-project';
const DEPLOY_LEDGER = 'logos/.openlogos-runtime/deployments.jsonl';
const DEPLOY_RECEIPT = 'logos/.openlogos-runtime/local-install/last-deploy.json';
const DEPLOY_ENV = 'test';
const CONFIG = 'logos/logos.config.json';
const RESULTS = 'logos/resources/verify/test-results.jsonl';
const REPORT = 'logos/resources/verify/acceptance-report.md';
const HISTORY_REL = 'logos/resources/verify/history';
const S01 = 'logos/resources/test/core-S01-test-cases.md';
const GUARD_REL = '.claude/openlogos/bin/guard-check';
const FIXTURE_SLUG = 'lite-demo';
const ALL_FIVE = ['UT-S01-01', 'UT-S01-02', 'UT-S01-03', 'UT-S02-01', 'UT-S02-02'];
const S01_THREE = ['UT-S01-01', 'UT-S01-02', 'UT-S01-03'];
const CHILD_TIMEOUT_MS = (() => {
  const v = Number(process.env.OPENLOGOS_LLT_SMOKE_CHILD_TIMEOUT_MS);
  return Number.isFinite(v) && v > 0 && v < 120_000 ? v : 120_000;
})();
const VITEST_VERIFY_TIMEOUT_MS = 300_000;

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
const tempDir = tag => { const d = realpathSync(mkdtempSync(join(tmpdir(), `openlogos-smoke-llt-${tag}-`))); scopes.push(d); return d; };
function put(root, rel, content) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
}
const sha256 = buf => createHash('sha256').update(buf).digest('hex');
const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
const readLines = path => (existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : []);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const table = ids => `${['| ID | 描述 |', '|---|---|', ...ids.map(id => `| ${id} | ${id} 夹具 |`)].join('\n')}\n`;
const mainPathSection = ids => `\n## 主链路用例\n\n${ids.map(id => `- ${id}`).join('\n')}\n`;

const GIT_LOCATION_ENV_KEYS = [
  'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_COMMON_DIR',
  'GIT_NAMESPACE', 'GIT_PREFIX', 'GIT_CEILING_DIRECTORIES', 'GIT_CONFIG', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_SYSTEM',
  'GIT_CONFIG_COUNT', 'GIT_CONFIG_PARAMETERS',
];
/** 子进程环境：不带入宿主的 smoke / verify / guard 测试变量、git 定位变量与外层测试框架的变量。 */
export function cleanEnv(extra = {}) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key === 'OPENLOGOS_SMOKE_RESULT_PATH' || key === 'OPENLOGOS_SMOKE_ENV' || key === 'OPENLOGOS_SMOKE_MODULE' || key.startsWith('OPENLOGOS_LLT_')) delete env[key];
    if (key.startsWith('OPENLOGOS_VERIFY_') || key.startsWith('OPENLOGOS_TEST_') || key.startsWith('OPENLOGOS_SELECTED_') || key.startsWith('OPENLOGOS_INTERNAL_')) delete env[key];
    if (key === 'OPENLOGOS_STDIO_TRACE' || key.startsWith('OPENLOGOS_GUARD_') || key.startsWith('VITEST') || key === 'NODE_OPTIONS' || key === 'TEST') delete env[key];
    if (GIT_LOCATION_ENV_KEYS.includes(key) || /^GIT_CONFIG_(KEY|VALUE)_\d+$/.test(key) || key === 'CLAUDE_PROJECT_DIR') delete env[key];
  }
  const merged = { ...env, NO_COLOR: '1', ...extra };
  for (const [key, value] of Object.entries(merged)) if (value === undefined) delete merged[key];
  return merged;
}
function runChild(cmd, args, { cwd, env, input = '', timeoutMs = CHILD_TIMEOUT_MS }) {
  return new Promise(resolvePromise => {
    let stdout = ''; let stderr = ''; let settled = false;
    const finish = r => { if (!settled) { settled = true; clearTimeout(timer); resolvePromise({ stdout, stderr, ...r }); } };
    let child;
    try { child = spawn(cmd, args, { cwd, env, detached: true, stdio: ['pipe', 'pipe', 'pipe'] }); } catch (error) { finish({ status: null, signal: null, error }); return; }
    const timer = setTimeout(() => {
      try { process.kill(-child.pid, 'SIGKILL'); } catch { try { child.kill('SIGKILL'); } catch { /* 已退出 */ } }
      child.stdout?.destroy(); child.stderr?.destroy();
      finish({ status: null, signal: 'SIGKILL', timedOut: true });
    }, timeoutMs);
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', d => { stdout += d; });
    child.stderr.on('data', d => { stderr += d; });
    child.on('error', error => finish({ status: null, signal: null, error }));
    child.on('close', (status, signal) => finish({ status, signal }));
    child.stdin.on('error', () => { /* 子进程先于读取 stdin 退出时写入会报 EPIPE；结果以 close 事件为准 */ });
    child.stdin.end(input);
  });
}
/** 执行子进程并按预期退出码判定；完整参数与输出记入本用例的命令轨迹。超时、信号、启动错误与非预期退出码都判失败、不重试。 */
async function expectRun(label, cmd, args, { cwd, env, input = '', expectExit = 0, timeoutMs = CHILD_TIMEOUT_MS }) {
  const r = await runChild(cmd, args, { cwd, env, input, timeoutMs });
  CASE_TRACE.push({ label, args, status: r.status ?? null, signal: r.signal ?? null, timedOut: r.timedOut === true, stdout: r.stdout || '', stderr: r.stderr || '' });
  if (r.timedOut) throw new Error(`${label} 超过 ${timeoutMs / 1000} 秒未返回，已强制终止其进程组，判失败、不重试`);
  if (r.error) throw new Error(`${label} 启动失败：${r.error.message}`);
  if (r.signal) throw new Error(`${label} 被信号 ${r.signal} 终止，判失败`);
  const okCodes = Array.isArray(expectExit) ? expectExit : [expectExit];
  if (!okCodes.includes(r.status)) throw new Error(`${label} 退出码 ${r.status}，预期 ${okCodes.join(' 或 ')}：${(r.stderr || r.stdout || '').slice(0, 400)}`);
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}
const cli = (entry, cwd, args, opts = {}) => expectRun(`全局 CLI ${args.join(' ')}`, process.execPath, [entry, ...args], {
  cwd, env: cleanEnv({ OPENLOGOS_CODEX_PERSONAL_HOME: join(cwd, '.codex-home'), ...(opts.env ?? {}) }),
  expectExit: opts.expectExit ?? 0, timeoutMs: opts.timeoutMs ?? CHILD_TIMEOUT_MS,
});
const GIT_ID = { GIT_AUTHOR_NAME: 'llt', GIT_AUTHOR_EMAIL: 'llt@example.invalid', GIT_COMMITTER_NAME: 'llt', GIT_COMMITTER_EMAIL: 'llt@example.invalid' };
const git = (root, args, expectExit = 0) => expectRun(`git ${args.join(' ')}`, 'git', args, { cwd: root, env: cleanEnv(GIT_ID), expectExit });
async function commitAll(root, message) {
  await git(root, ['add', '-A']);
  await git(root, ['commit', '-q', '-m', message]);
}

const fail = (message, evidence = []) => Object.assign(new Error(message), { evidence });
const check = (ok, message, evidence) => { if (!ok) throw fail(message, evidence); };
/** --format json 输出中最后一行 JSON envelope。 */
function envelope(text, label) {
  const line = text.trim().split('\n').reverse().find(l => l.trim().startsWith('{'));
  try { return JSON.parse(line); } catch { throw fail(`${label} 的输出不是 JSON envelope：${text.slice(0, 200)}`); }
}
const warningCodes = data => (data?.warnings ?? []).map(w => w.code);
const reasonCodes = data => (data?.layers?.expansion?.reasons ?? []).map(r => r.code);

/** 项目内全部文件（不含 .git、node_modules 与 Codex 个人目录）的路径与内容摘要。 */
export function snapshot(root) {
  const out = {};
  const walk = dir => {
    for (const name of readdirSync(dir).sort()) {
      if (name === '.git' || name === 'node_modules' || name === '.codex-home') continue;
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else out[relative(root, full)] = sha256(readFileSync(full));
    }
  };
  walk(root);
  return out;
}

/** 记录型测试入口：记下收到的清单原文与实际执行的用例；收到清单时只执行、只上报清单内的用例，否则执行全部用例。 */
const recorderSource = log => `const fs = require('fs');
const path = require('path');
const dir = 'logos/resources/test';
const ids = [];
for (const name of fs.readdirSync(dir).sort()) {
  if (!name.endsWith('-test-cases.md')) continue;
  for (const line of fs.readFileSync(path.join(dir, name), 'utf8').split('\\n')) {
    const m = /^\\|\\s*((?:UT|ST)-[A-Za-z0-9-]+)\\s*\\|/.exec(line);
    if (m && !ids.includes(m[1])) ids.push(m[1]);
  }
}
const raw = process.env.OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS;
let list = null;
try { const parsed = JSON.parse(raw); if (Array.isArray(parsed)) list = parsed; } catch { list = null; }
const executed = list ? ids.filter(id => list.includes(id)) : ids;
fs.mkdirSync('logos/resources/verify', { recursive: true });
fs.writeFileSync('${RESULTS}', executed.map(id => JSON.stringify({ id, status: 'pass', timestamp: new Date().toISOString() })).join('\\n') + (executed.length ? '\\n' : ''));
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ eligible: raw === undefined ? null : raw, executed }) + '\\n');
`;

/**
 * 夹具 T（两场景项目）：经被测 CLI 的 init（claude-code）建立，单模块 core launched，执行一次 sync 部署托管的 guard 副本；
 * 已合并测试规格 core-S01（UT-S01-01、02）与 core-S02（UT-S02-01、02）；测试命令指向记录型入口（记录在项目外）；git 提交。
 */
export async function fixtureT(entry, tag, opts = {}) {
  const root = tempDir(tag);
  const log = join(tempDir(`${tag}-out`), 'calls.jsonl');
  await cli(entry, root, ['init', `llt-${tag}`, '--locale', 'zh', '--ai-tool', 'claude-code']);
  put(root, 'logos/logos-project.yaml', 'project:\n  name: "llt-smoke"\nmodules:\n  - id: core\n    name: Core\n    lifecycle: launched\nscenario_counter:\n  next_id: 40\nresource_index: []\n');
  const cfg = readJson(join(root, CONFIG));
  cfg.verify = { ...(cfg.verify ?? {}), result_path: RESULTS, pre_run_command: 'node tools/runner.cjs', ...(opts.layered ? { layered: opts.layered } : {}) };
  writeFileSync(join(root, CONFIG), `${JSON.stringify(cfg, null, 2)}\n`);
  put(root, S01, `# core-S01\n\n${table(['UT-S01-01', 'UT-S01-02'])}${opts.mainPath ? mainPathSection(opts.mainPath) : ''}`);
  put(root, 'logos/resources/test/core-S02-test-cases.md', `# core-S02\n\n${table(['UT-S02-01', 'UT-S02-02'])}`);
  put(root, 'logos/resources/prd/1-product-requirements/core-01-requirements.md', '# 需求\n\n## 既有需求\n\n内容。\n');
  put(root, 'tools/runner.cjs', recorderSource(log));
  put(root, 'src/core.ts', 'export const core = 1;\n');
  if (opts.beforeSync) await opts.beforeSync(root);
  await cli(entry, root, ['sync']);
  const ignore = existsSync(join(root, '.gitignore')) ? readFileSync(join(root, '.gitignore'), 'utf8') : '';
  put(root, '.gitignore', `${ignore}\nlogos/.openlogos-runtime/\n.codex-home/\nnode_modules\n`);
  await git(root, ['init', '-q']);
  await commitAll(root, 'llt fixture');
  const fx = { tag, root, log, dir: join(root, 'logos/changes', FIXTURE_SLUG) };
  CASE_FIXTURES.push(fx);
  return fx;
}

/** 把 `openlogos change` 的脚手架填成可通过 change-lint 的提案。`declaration` 为 'missing' 时删去「受影响场景」段，为 'assessed' 时改为已评估、没有其他受影响场景。 */
function fillProposal(dir, { declaration, summary, changeType = '代码级' }) {
  const path = join(dir, 'proposal.md');
  let p = readFileSync(path, 'utf8');
  const sub = (a, b) => {
    const next = p.replace(a, b);
    if (next === p) throw fail(`提案脚手架中找不到 ${String(a)}：脚手架格式与夹具不符`);
    p = next;
  };
  sub('[为什么要做这个变更？来源于哪个需求/反馈/Bug？]', `夹具：${summary}`);
  sub('[查了哪些既有能力/判据/通道？逐项写明为什么不够用，或如何复用]', '无。');
  sub('[能不能只做其中一半？能不能不新建机制？逐条说明为何不行]', '已是最小。');
  sub('[列出考虑过但决定不做的设计，各附一句理由]', '无。');
  sub('[需求级 / 设计级 / 接口级 / 代码级]', changeType);
  sub(/- 影响的需求文档：\[列表\][\s\S]*?- 影响的编排测试：\[列表\]/,
    '- 影响的需求文档：无\n- 影响的功能规格：无\n- 影响的业务场景：无\n- 影响的 API：无\n- 影响的 DB 表：无\n- 影响的编排测试：无');
  sub(/- 是否需要部署：是 \/ 否[\s\S]*?- 是否需要 smoke：是 \/ 否/,
    '- 是否需要部署：否\n- 部署原因：夹具，不部署\n- 影响环境：无\n- 是否涉及数据迁移：否\n- 是否需要回滚预案：否\n- 是否需要 smoke：否');
  sub('status: pending', 'status: complete');
  sub(/待 change-writer 按仓库事实确认本次无[^\n]*/g, '夹具，无此类影响');
  sub(/- 自动验收环境要求：[^\n]*/, '- 自动验收环境要求：无');
  sub(/- 平台限定用例：[^\n]*/, '- 平台限定用例：无');
  sub(/- 需要人参与的验收：[^\n]*/, '- 需要人参与的验收：无');
  sub('[用 1-3 段话概述具体改什么]', summary);
  // 缺段即声明不可用：merge 对缺段只警告，对未填写的脚手架占位（assessment: pending）会拒绝合并
  if (declaration === 'missing') sub(/## 受影响场景\n[\s\S]*?(?=## 变更概述)/, '');
  else sub(/assessment: pending[^\n]*/, 'assessment: assessed');
  writeFileSync(path, p);
}

/** 以给定参数执行开关命令并提交配置（`args` 为 null 时不开启分层）。只在一次性项目里执行。 */
async function enableLayered(entry, fx, args) {
  if (args === null) return null;
  const r = envelope((await cli(entry, fx.root, ['layered', 'enable', ...args, '--format', 'json'])).stdout, 'layered enable');
  await commitAll(fx.root, 'enable layered');
  return r.data;
}

/**
 * 在夹具上经真实的 change / merge 建立活跃提案。
 *   - kind 'case'：`deltas/test/core-S01-test-cases.md` 新增 UT-S01-03（本提案用例，delta 触及 S01），merge 之前删去「受影响场景」段；
 *   - kind 'docs'：只含一份非测试文档的 delta（纯规格提案，没有 [code] 段），声明 assessed、scenarios: []。
 * merge 须以 0 退出并生成 SPEC_MERGED，否则依赖本夹具的用例判 fail。
 */
async function openProposal(entry, fx, kind) {
  await cli(entry, fx.root, ['change', FIXTURE_SLUG]);
  if (kind === 'case') {
    fillProposal(fx.dir, { declaration: 'missing', summary: '为 S01 新增用例 UT-S01-03。' });
    put(fx.root, `logos/changes/${FIXTURE_SLUG}/tasks.md`, '# 实现任务\n\n## [delta] 规格变更\n- [x] 产出 `deltas/test/core-S01-test-cases.md` — 新增 UT-S01-03\n\n## [code] 代码实现\n');
    put(fx.root, `logos/changes/${FIXTURE_SLUG}/deltas/test/core-S01-test-cases.md`, `## ADDED — 新增用例（${FIXTURE_SLUG}）\n\n${table(['UT-S01-03'])}`);
  } else {
    // 纯规格提案（需求级、没有 [code] 段）：需要代码而没有任何测试 ID 的提案会被 merge 的准入检查拒绝，到不了 verify
    fillProposal(fx.dir, { declaration: 'assessed', summary: '在需求文档中新增一段说明。', changeType: '需求级' });
    put(fx.root, `logos/changes/${FIXTURE_SLUG}/tasks.md`, '# 实现任务\n\n## [delta] 规格变更\n- [x] 产出 `deltas/prd/1-product-requirements/core-01-requirements.md` — 新增一段说明\n');
    put(fx.root, `logos/changes/${FIXTURE_SLUG}/deltas/prd/1-product-requirements/core-01-requirements.md`, `## ADDED — 新增说明（${FIXTURE_SLUG}）\n\n只改文档，没有新增用例。\n`);
  }
  const merge = await cli(entry, fx.root, ['merge', FIXTURE_SLUG]);
  if (!existsSync(join(fx.dir, 'SPEC_MERGED'))) throw fail('merge 以 0 退出但没有生成 SPEC_MERGED：夹具到不了 verify', [`merge_stdout=${merge.stdout.slice(0, 400)}`]);
}

/** 夹具 T-prop：先按给出的方式开启分层并提交，再建立新增 UT-S01-03、声明缺段的活跃提案；提案期间另改一个源码文件。 */
export async function fixtureTProp(entry, tag, enableArgs, opts = {}) {
  const fx = await fixtureT(entry, tag, opts);
  fx.enabled = await enableLayered(entry, fx, enableArgs);
  await openProposal(entry, fx, 'case');
  put(fx.root, 'src/core.ts', 'export const core = 2;\n');
  return fx;
}

const calls = fx => readLines(fx.log).map(l => JSON.parse(l));
const executedOf = fx => [...new Set(calls(fx).flatMap(c => c.executed))].sort();
const eligibleOf = fx => { const last = calls(fx).at(-1); try { return last?.eligible ? JSON.parse(last.eligible) : null; } catch { return null; } };
const resetCalls = fx => rmSync(fx.log, { force: true });
const layeredConfig = fx => readJson(join(fx.root, CONFIG)).verify?.layered;
async function verifyJson(entry, fx, opts = {}) {
  resetCalls(fx);
  const r = await cli(entry, fx.root, ['verify', '--format', 'json'], opts);
  return { status: r.status, data: envelope(r.stdout, 'verify').data, envelope: envelope(r.stdout, 'verify') };
}
const layeredStatus = async (entry, fx, opts = {}) => envelope((await cli(entry, fx.root, ['layered', 'status', '--format', 'json'], opts)).stdout, 'layered status').data;
const historyRecord = (fx, runId) => {
  const path = join(fx.root, HISTORY_REL, `${runId}.json`);
  return existsSync(path) ? readJson(path) : null;
};

/** 失败证据：本用例每次 CLI 调用的参数与完整输出、入口记录、配置文件内容，以及夹具的文件清单与哈希。 */
export function failureArtifacts(fixtures = CASE_FIXTURES, trace = CASE_TRACE) {
  const lines = [];
  for (const fx of fixtures) {
    lines.push(`artifact.fixture[${fx.tag}].calls=${existsSync(fx.log) ? readFileSync(fx.log, 'utf8') : '（不存在）'}`);
    if (fx.record) lines.push(`artifact.fixture[${fx.tag}].loaded=${existsSync(fx.record) ? readFileSync(fx.record, 'utf8') : '（不存在）'}`);
    const cfg = join(fx.root, CONFIG);
    lines.push(`artifact.fixture[${fx.tag}].config=${existsSync(cfg) ? readFileSync(cfg, 'utf8') : '（不存在）'}`);
    try { lines.push(`artifact.fixture[${fx.tag}].files=${JSON.stringify(snapshot(fx.root))}`); } catch (e) { lines.push(`artifact.fixture[${fx.tag}].files_error=${e instanceof Error ? e.message : String(e)}`); }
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
export const IDENTITY_CASE = 'SMOKE-core-412';

/** 批准版本、全局版本、部署回执与源码候选版本四者必须相等。 */
export function approvedVersionProblem(installed, receipt, source, approved = APPROVED_VERSION) {
  const mismatch = [];
  if (installed !== approved) mismatch.push(`全局 --version=${installed}`);
  if (receipt?.candidate_version !== approved) mismatch.push(`部署回执 candidate_version=${receipt?.candidate_version ?? null}`);
  if (source !== approved) mismatch.push(`源码候选版本=${source}`);
  return mismatch.length > 0 ? `装入的版本不是本次批准的目标版本 ${approved}：${mismatch.join('；')}` : null;
}

/** 审批提示的关键片段（spec/pretooluse-guard.md「分层验收开关的档位参数（layered-lite-tier）」）。 */
export const PROMPT_LITE = '开启分层验收的简易档';
export const PROMPT_PROPOSAL_ONLY = '并只跑本提案用例';
export const PROMPT_FULL = '该命令会开启分层验收（提案级验收将只执行本提案、受影响与主链路用例）';

/** 以 hook 输入 JSON 调用项目内部署的 guard-check。 */
async function runGuard(fx, command, mode) {
  const input = JSON.stringify({
    session_id: 'llt-smoke', transcript_path: join(fx.root, 't.jsonl'), cwd: fx.root, hook_event_name: 'PreToolUse',
    tool_name: 'Bash', tool_input: { command }, tool_use_id: 'toolu_llt', permission_mode: mode,
  });
  return runChild('bash', [join(fx.root, GUARD_REL)], { cwd: fx.root, env: cleanEnv({ CLAUDE_PROJECT_DIR: fx.root }), input });
}

/** 对照组（接入前）的 vitest 配置：直接收集全部测试文件；globalSetup 每轮清空一次结果文件并让 reporter 只追加。 */
const CONTROL_VITEST_CONFIG = `import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    globalSetup: ['./tests/helpers/global-setup.ts'],
    fileParallelism: false,
  },
});
`;
const GLOBAL_SETUP = `import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const RESULT_PATH = '${RESULTS}';
export default function setup() {
  mkdirSync(dirname(RESULT_PATH), { recursive: true });
  writeFileSync(RESULT_PATH, '');
  process.env.OPENLOGOS_TEST_RESULTS_RESET = '1';
}
`;
function replaceOnce(text, pattern, replacement, what) {
  const count = (text.match(new RegExp(pattern.source, 'gm')) ?? []).length;
  if (count !== 1) throw fail(`模板中「${what}」出现 ${count} 次，期望恰好 1 次`);
  return text.replace(pattern, () => replacement);
}
const vitestTestFile = (record, name, ids) => [
  "import { it } from 'vitest';",
  "import { appendFileSync } from 'node:fs';",
  "import { reportResult } from './helpers/reporter';",
  `appendFileSync(${JSON.stringify(record)}, ${JSON.stringify(`${name}\n`)});`,
  ...ids.map(id => `it(${JSON.stringify(`${id}: 夹具`)}, () => { reportResult(${JSON.stringify(id)}, 'pass'); });`),
  '',
].join('\n');
const resultIds = fx => readLines(join(fx.root, RESULTS)).map(l => JSON.parse(l).id).sort();

export const CASES = {
  'SMOKE-core-412': async (entry) => {
    const evidence = [`entry_realpath=${entry}`];
    const problems = [];
    const scratch = tempDir('ver');
    const version = (await cli(entry, scratch, ['--version'])).stdout.trim();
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
    const help = await cli(entry, scratch, ['layered', '--help']);
    const helpText = `${help.stdout}\n${help.stderr}`;
    evidence.push(`help_has_lite=${helpText.includes('--lite')}`, `help_has_proposal_only=${helpText.includes('--proposal-only')}`);
    if (!helpText.includes('--lite') || !helpText.includes('--proposal-only')) problems.push('layered --help 没有列出 --lite 与 --proposal-only');
    check(problems.length === 0, problems.join('；'), evidence);
    return { detail: `安装态为批准版本 ${APPROVED_VERSION}，制品身份与回执一致，开关命令的档位参数在位`, evidence };
  },

  'SMOKE-core-413': async (entry) => {
    // ① 不开启分层
    const off = await fixtureTProp(entry, 'off', null);
    const v1 = await verifyJson(entry, off);
    const evidence = [`off.has_layers=${v1.data?.layers !== undefined}`, `off.executed=${JSON.stringify(executedOf(off))}`];
    check(v1.data?.layers === undefined, '未开启分层时 verify 输出了 layers', evidence);
    check(same(executedOf(off), ALL_FIVE), `未开启分层时入口应执行全部五条用例，实际 ${JSON.stringify(executedOf(off))}`, evidence);
    // ② 以不带参数的开关命令开启（完整档）
    const full = await fixtureTProp(entry, 'full', []);
    const v2 = await verifyJson(entry, full);
    evidence.push(`full.config=${JSON.stringify(layeredConfig(full))}`, `full.tier=${v2.data?.layers?.tier}`, `full.declaration=${v2.data?.layers?.declaration?.status}`,
      `full.expansion=${JSON.stringify(v2.data?.layers?.expansion)}`, `full.executed=${JSON.stringify(executedOf(full))}`);
    check(same(layeredConfig(full), { enabled: true }), `不带参数的开启应只写 enabled，实际 ${JSON.stringify(layeredConfig(full))}`, evidence);
    check(v2.data?.layers?.tier === 'full', `档位应为 full，实际 ${v2.data?.layers?.tier}`, evidence);
    check(v2.data.layers.declaration.status === 'missing', `声明状态应为 missing，实际 ${v2.data.layers.declaration.status}`, evidence);
    check(v2.data.layers.expansion.level === 'full' && reasonCodes(v2.data).includes('declaration_missing') && reasonCodes(v2.data).includes('module_scope_unavailable'),
      `完整档下声明缺失应扩大到全量（declaration_missing、module_scope_unavailable），实际 ${JSON.stringify(v2.data.layers.expansion)}`, evidence);
    check(same(executedOf(full), ALL_FIVE), `完整档下入口应执行全部五条用例，实际 ${JSON.stringify(executedOf(full))}`, evidence);
    return { detail: '未开启时没有 layers、执行全部用例；完整档下声明缺失仍扩大到全量，配置没有 tier 键', evidence };
  },

  'SMOKE-core-414': async (entry) => {
    const fx = await fixtureTProp(entry, 'lite', ['--lite']);
    const evidence = [`config=${JSON.stringify(layeredConfig(fx))}`];
    check(same(layeredConfig(fx), { enabled: true, tier: 'lite' }), `配置应为 enabled: true、tier: lite，实际 ${JSON.stringify(layeredConfig(fx))}`, evidence);
    const v = await verifyJson(entry, fx);
    evidence.push(`gate=${JSON.stringify(v.data?.gate)}`, `tier=${v.data?.layers?.tier}`, `declaration=${v.data?.layers?.declaration?.status}`,
      `expansion=${JSON.stringify(v.data?.layers?.expansion)}`, `eligible=${JSON.stringify(eligibleOf(fx))}`, `executed=${JSON.stringify(executedOf(fx))}`, `warnings=${JSON.stringify(warningCodes(v.data))}`);
    check(v.data?.gate?.result === 'PASS', `Gate 应为 PASS，实际 ${JSON.stringify(v.data?.gate)}`, evidence);
    check(v.data.layers.tier === 'lite' && v.data.layers.declaration.status === 'missing' && v.data.layers.expansion.level === 'none', '简易档下声明缺失应不扩大（tier lite、declaration missing、level none）', evidence);
    check(same(eligibleOf(fx), S01_THREE) && same(executedOf(fx), S01_THREE), `入口应只收到并执行 S01 的三条用例，实际清单 ${JSON.stringify(eligibleOf(fx))}、执行 ${JSON.stringify(executedOf(fx))}`, evidence);
    check(warningCodes(v.data).includes('layered_declaration_not_expanded'), '没有警告 layered_declaration_not_expanded', evidence);
    // 起点不可用：仍为全量
    const guardPath = join(fx.root, 'logos/.openlogos-guard');
    const guard = readJson(guardPath);
    check(typeof guard.baseRef === 'string' && guard.baseRef !== '', 'guard 没有 baseRef：夹具与预期不符', evidence);
    const { baseRef: _removed, ...withoutBase } = guard;
    writeFileSync(guardPath, `${JSON.stringify(withoutBase, null, 2)}\n`);
    const v2 = await verifyJson(entry, fx);
    evidence.push(`no_base.expansion=${JSON.stringify(v2.data?.layers?.expansion)}`, `no_base.executed=${JSON.stringify(executedOf(fx))}`);
    check(v2.data?.layers?.expansion?.level === 'full' && reasonCodes(v2.data).includes('base_ref_unavailable'), `起点不可用时应扩大到全量（base_ref_unavailable），实际 ${JSON.stringify(v2.data?.layers?.expansion)}`, evidence);
    check(same(executedOf(fx), ALL_FIVE), `起点不可用时入口应执行全部五条用例，实际 ${JSON.stringify(executedOf(fx))}`, evidence);
    return { detail: '简易档下声明缺失只执行 S01 的三条用例并给出警告；删去 baseRef 后扩大到全量', evidence };
  },

  'SMOKE-core-415': async (entry) => {
    const fx = await fixtureTProp(entry, 'po', ['--lite', '--proposal-only']);
    const evidence = [`config=${JSON.stringify(layeredConfig(fx))}`];
    check(same(layeredConfig(fx), { enabled: true, tier: 'lite', proposal_only: true }), `配置应另有 proposal_only: true，实际 ${JSON.stringify(layeredConfig(fx))}`, evidence);
    const v = await verifyJson(entry, fx);
    const scenarios = (v.data?.layers?.affected?.scenarios ?? []).map(s => s.id);
    evidence.push(`gate=${JSON.stringify(v.data?.gate)}`, `proposal_only=${v.data?.layers?.proposal_only}`, `eligible=${JSON.stringify(eligibleOf(fx))}`, `scenarios=${JSON.stringify(scenarios)}`);
    check(v.data?.gate?.result === 'PASS', `Gate 应为 PASS，实际 ${JSON.stringify(v.data?.gate)}`, evidence);
    check(v.data.layers.proposal_only === true, 'layers.proposal_only 应为 true', evidence);
    check(same(eligibleOf(fx), ['UT-S01-03']) && same(executedOf(fx), ['UT-S01-03']), `入口应只收到并执行 UT-S01-03，实际 ${JSON.stringify(eligibleOf(fx))}`, evidence);
    check(scenarios.includes('S01'), 'layers.affected.scenarios 应仍列出 S01', evidence);
    return { detail: '只跑本提案用例：入口只执行 UT-S01-03，受影响场景照常列出', evidence };
  },

  'SMOKE-core-416': async (entry) => {
    const evidence = [];
    const outcomes = [];
    for (const arm of ['absent', 'stale']) {
      const fx = await fixtureT(entry, `empty-${arm}`);
      await enableLayered(entry, fx, ['--lite']);
      await openProposal(entry, fx, 'docs');
      const results = join(fx.root, RESULTS);
      const stale = `${JSON.stringify({ id: 'UT-S01-01', status: 'pass', timestamp: '2026-01-01T00:00:00.000Z' })}\n`;
      if (arm === 'stale') put(fx.root, RESULTS, stale);
      else rmSync(results, { force: true });
      resetCalls(fx);
      const r = await cli(entry, fx.root, ['verify', '--format', 'json'], { expectExit: [1, 2] });
      const env = envelope(r.stdout, `verify（${arm}）`);
      const v = env.data;
      const rec = v?.history?.run_id ? historyRecord(fx, v.history.run_id) : null;
      const report = existsSync(join(fx.root, REPORT)) ? readFileSync(join(fx.root, REPORT), 'utf8') : '';
      evidence.push(`${arm}.exit=${r.status}`, `${arm}.gate=${JSON.stringify(v?.gate)}`, `${arm}.error=${JSON.stringify(env.error ?? null)}`,
        `${arm}.calls=${calls(fx).length}`, `${arm}.result_source=${rec?.result_source}`, `${arm}.results_exists=${existsSync(results)}`);
      check(env.error === undefined && v?.gate !== undefined, `应为带 gate 的完整响应，而不是错误信封（${arm}）`, evidence);
      check(v.gate.result === 'FAIL' && v.gate.reason === 'layered_set_empty', `Gate 应为 FAIL / layered_set_empty，实际 ${JSON.stringify(v.gate)}（${arm}）`, evidence);
      check(calls(fx).length === 0, `入口不应被启动（${arm}）`, evidence);
      check(!existsSync(join(fx.dir, 'VERIFY_PASS')), `提案目录不应有 VERIFY_PASS（${arm}）`, evidence);
      check(report.includes('layered_set_empty') && report.includes('补充或修改测试用例') && report.includes('受影响场景'), `报告应写明原因并含两处补救提示（${arm}）`, evidence);
      check(rec?.result_source === 'none', `历史记录 result_source 应为 none，实际 ${rec?.result_source}（${arm}）`, evidence);
      if (arm === 'absent') check(!existsSync(results), '结果文件原本不存在，验收后不应被创建', evidence);
      else check(readFileSync(results, 'utf8') === stale, '已有的结果文件字节应保持不变', evidence);
      outcomes.push({ exit: r.status, gate: v.gate });
    }
    check(same(outcomes[0], outcomes[1]), `两臂的退出码与门禁结论应相同，实际 ${JSON.stringify(outcomes)}`, evidence);
    return { detail: '集合为空时在执行前判 FAIL；结果文件不存在与已有旧结果两种情况下结论相同', evidence };
  },

  'SMOKE-core-417': async (entry) => {
    const fx = await fixtureTProp(entry, 'plan', ['--lite']);
    resetCalls(fx);
    const before = snapshot(fx.root);
    const st = await layeredStatus(entry, fx);
    const after = snapshot(fx.root);
    const evidence = [`plan=${JSON.stringify(st.plan)}`, `files_unchanged=${same(before, after)}`, `calls_after_status=${calls(fx).length}`];
    check(st.plan && st.plan.tier === 'lite' && st.plan.available === true && st.plan.gate_block === null, `plan 应为简易档、可用、没有执行前阻断，实际 ${JSON.stringify(st.plan)}`, evidence);
    check(same(st.plan.eligible_test_ids, S01_THREE), `plan.eligible_test_ids 应为 S01 的三条用例，实际 ${JSON.stringify(st.plan.eligible_test_ids)}`, evidence);
    check(same(before, after), '读取集合预览前后项目内的文件发生了变化', evidence);
    check(calls(fx).length === 0 && !existsSync(join(fx.root, HISTORY_REL)), '读取集合预览启动了入口或写了验收历史', evidence);
    const v = await verifyJson(entry, fx);
    evidence.push(`execution=${JSON.stringify(v.data?.layers?.execution?.ids)}`);
    check(same(v.data?.layers?.execution?.ids, st.plan.eligible_test_ids), '随后 verify 的执行集合与集合预览不一致', evidence);
    return { detail: '集合预览与正式验收的执行集合相同；读取预览没有写任何文件、没有启动入口', evidence };
  },

  'SMOKE-core-418': async (entry) => {
    const fx = await fixtureT(entry, 'mp', { layered: { main_path_max: 1 }, mainPath: ['UT-S01-01', 'UT-S01-02'] });
    const po = envelope((await cli(entry, fx.root, ['layered', 'enable', '--lite', '--proposal-only', '--format', 'json'])).stdout, 'layered enable --lite --proposal-only').data;
    const evidence = [`enable_po=${JSON.stringify({ changed: po.changed, notices: (po.notices ?? []).map(n => [n.code, n.severity]) })}`];
    check(po.changed === true && (po.notices ?? []).some(n => n.code === 'main_path_over_limit' && n.severity === 'notice'), '目标为只跑本提案用例时应开启成功，主链路超限列为提示', evidence);
    const st = await layeredStatus(entry, fx);
    const item = st.readiness.items.find(i => i.code === 'main_path_over_limit');
    evidence.push(`status_ready=${st.readiness.ready}`, `status_item=${JSON.stringify(item ? [item.code, item.severity] : null)}`);
    check(st.readiness.ready === true && item?.severity === 'notice', 'status 应按实际档位把主链路超限列为提示、ready 为 true', evidence);
    const before = sha256(readFileSync(join(fx.root, CONFIG)));
    const back = await cli(entry, fx.root, ['layered', 'enable', '--lite', '--format', 'json'], { expectExit: 1 });
    const error = envelope(back.stderr, 'layered enable --lite（拒绝）').error;
    evidence.push(`back_error=${JSON.stringify({ code: error?.code, blockers: (error?.details?.blockers ?? []).map(b => b.code) })}`, `config=${JSON.stringify(layeredConfig(fx))}`);
    check(error?.code === 'LAYERED_NOT_READY' && (error.details?.blockers ?? []).some(b => b.code === 'main_path_over_limit'), '改回带主链路的档位时应以 LAYERED_NOT_READY 拒绝并列出 main_path_over_limit', evidence);
    check(sha256(readFileSync(join(fx.root, CONFIG))) === before, '被拒绝的开关命令改动了配置文件', evidence);
    check(layeredConfig(fx).tier === 'lite' && layeredConfig(fx).proposal_only === true, '配置应仍为只跑本提案用例', evidence);
    return { detail: '主链路超限的项目可以开启只跑本提案用例；改回带主链路的档位被拒绝，配置不变', evidence };
  },

  'SMOKE-core-419': async (entry) => {
    const bin = vitestBin();
    if (!existsSync(bin)) throw fail(`找不到本仓已安装的 vitest 入口文件：${bin}`, [`missing=${bin}`]);
    // 夹具 T-vitest：已合并测试规格只定义 UT-S01-01 与 UT-S02-01；测试文件是真实的 vitest 测试
    const outside = tempDir('vitest-out');
    const record = join(outside, 'loaded.txt');
    const root = tempDir('vitest');
    const fx = { tag: 'vitest', root, log: join(outside, 'calls.jsonl'), record, dir: join(root, 'logos/changes', FIXTURE_SLUG) };
    CASE_FIXTURES.push(fx);
    await cli(entry, root, ['init', 'llt-vitest', '--locale', 'zh', '--ai-tool', 'claude-code']);
    put(root, 'logos/logos-project.yaml', 'project:\n  name: "llt-smoke"\nmodules:\n  - id: core\n    name: Core\n    lifecycle: launched\nscenario_counter:\n  next_id: 40\nresource_index: []\n');
    const specPath = join(root, 'logos/spec/test-results.md');
    if (!existsSync(specPath)) throw fail(`init 没有部署规范副本：${specPath}`, [`missing=${specPath}`]);
    const spec = readFileSync(specPath, 'utf8');
    const reporter = replaceOnce(specCodeBlock(spec, '### TypeScript (vitest / jest)'), /^function reportResult\(/m, 'export function reportResult(', 'function reportResult');
    const direct = [process.execPath, bin, 'run'].map(part => JSON.stringify(part)).join(' ');
    const cfg = readJson(join(root, CONFIG));
    cfg.sourceRoots = { src: ['src'], test: ['tests'] };
    cfg.verify = { ...(cfg.verify ?? {}), result_path: RESULTS, pre_run_command: direct, rerun_failed: { enabled: false } };
    writeFileSync(join(root, CONFIG), `${JSON.stringify(cfg, null, 2)}\n`);
    put(root, S01, `# core-S01\n\n${table(['UT-S01-01'])}`);
    put(root, 'logos/resources/test/core-S02-test-cases.md', `# core-S02\n\n${table(['UT-S02-01'])}`);
    put(root, 'vitest.config.ts', CONTROL_VITEST_CONFIG);
    put(root, 'tests/helpers/global-setup.ts', GLOBAL_SETUP);
    put(root, 'tests/helpers/reporter.ts', reporter);
    put(root, 'tests/a.test.ts', vitestTestFile(record, 'a.test.ts', ['UT-S01-01', 'UT-S01-03']));
    put(root, 'tests/b.test.ts', vitestTestFile(record, 'b.test.ts', ['UT-S02-01']));
    put(root, 'src/core.ts', 'export const core = 1;\n');
    linkPackages(root);
    await cli(entry, root, ['sync']);
    const ignore = existsSync(join(root, '.gitignore')) ? readFileSync(join(root, '.gitignore'), 'utf8') : '';
    put(root, '.gitignore', `${ignore}\nlogos/.openlogos-runtime/\n.codex-home/\nnode_modules\n`);
    await git(root, ['init', '-q']);
    await commitAll(root, 'llt vitest fixture');
    await enableLayered(entry, fx, ['--lite']);
    // 只触及 S01 的提案：新增 UT-S01-03（测试写在 tests/a.test.ts），声明 assessed、scenarios: []
    await cli(entry, root, ['change', FIXTURE_SLUG]);
    fillProposal(fx.dir, { declaration: 'assessed', summary: '为 S01 新增用例 UT-S01-03。' });
    put(root, `logos/changes/${FIXTURE_SLUG}/tasks.md`, '# 实现任务\n\n## [delta] 规格变更\n- [x] 产出 `deltas/test/core-S01-test-cases.md` — 新增 UT-S01-03\n\n## [code] 代码实现\n');
    put(root, `logos/changes/${FIXTURE_SLUG}/deltas/test/core-S01-test-cases.md`, `## ADDED — 新增用例（${FIXTURE_SLUG}）\n\n${table(['UT-S01-03'])}`);
    await cli(entry, root, ['merge', FIXTURE_SLUG]);
    check(existsSync(join(fx.dir, 'SPEC_MERGED')), 'merge 没有生成 SPEC_MERGED：夹具到不了 verify', []);

    // 入口经 PATH 最前的转发脚本找到被测 CLI 的入口文件
    const shimDir = join(outside, 'bin');
    mkdirSync(shimDir);
    writeFileSync(join(shimDir, 'openlogos'), `#!/bin/sh\nexec "${process.execPath}" "${entry}" "$@"\n`);
    nodeFs.chmodSync(join(shimDir, 'openlogos'), 0o755);
    writeFileSync(join(shimDir, 'openlogos.cmd'), `@echo off\r\n"${process.execPath}" "${entry}" %*\r\n`);
    const env = { PATH: `${shimDir}${delimiter}${process.env.PATH ?? ''}` };
    const inSet = ['UT-S01-01', 'UT-S01-03'];

    // ① 接入之前：门禁正确，但两个测试文件都被启动，两边的结果都保留
    const v1 = envelope((await cli(entry, root, ['verify', '--format', 'json'], { env, timeoutMs: VITEST_VERIFY_TIMEOUT_MS })).stdout, 'verify（接入前）').data;
    const loaded1 = readLines(record).sort();
    const evidence = [`before.gate=${JSON.stringify(v1?.gate)}`, `before.loaded=${JSON.stringify(loaded1)}`, `before.result_ids=${JSON.stringify(resultIds(fx))}`,
      `before.outside_result_count=${v1?.layers?.outside_result_count}`, `before.warnings=${JSON.stringify(warningCodes(v1))}`, `before.total=${JSON.stringify(v1?.layers?.total?.ids)}`];
    check(v1?.gate?.result === 'PASS', `接入前 Gate 应为 PASS，实际 ${JSON.stringify(v1?.gate)}`, evidence);
    check(same(loaded1, ['a.test.ts', 'b.test.ts']), `接入前两个测试文件都应被启动，实际 ${JSON.stringify(loaded1)}`, evidence);
    check(same(resultIds(fx), ['UT-S01-01', 'UT-S01-03', 'UT-S02-01']), `接入前结果文件应同时有集合内外三条用例的结果行，实际 ${JSON.stringify(resultIds(fx))}`, evidence);
    check(v1.layers.outside_result_count === 1 && warningCodes(v1).includes('layered_runner_not_narrowed'), '接入前应有一条集合外结果并给出 layered_runner_not_narrowed', evidence);
    // ② 入口未收窄
    const s1 = await layeredStatus(entry, fx, { env });
    evidence.push(`before.last_run=${s1.last_run.result}`);
    check(s1.last_run.result === 'not_narrowed', `接入前 last_run.result 应为 not_narrowed，实际 ${s1.last_run.result}`, evidence);

    // ③ 按部署到项目内的规范模板接入；去掉对照组的 globalSetup
    let entryText = specCodeBlock(spec, '### Node 入口（vitest）');
    entryText = replaceOnce(entryText, /^const BASE_COMMAND = .*$/m, `const BASE_COMMAND = ${JSON.stringify([process.execPath, bin, 'run'])};`, 'BASE_COMMAND');
    put(root, 'scripts/run-tests.mjs', entryText);
    put(root, 'scripts/openlogos-vitest-files.ts', specCodeBlock(spec, '### vitest 配置函数（`scripts/openlogos-vitest-files.ts`）'));
    put(root, 'scripts/openlogos-vitest-runner.ts', specCodeBlock(spec, '### vitest runner（`scripts/openlogos-vitest-runner.ts`）'));
    put(root, 'vitest.config.ts', specCodeBlock(spec, '### vitest 配置的接法'));
    rmSync(join(root, 'tests/helpers/global-setup.ts'));
    const cfg2 = readJson(join(root, CONFIG));
    cfg2.verify.pre_run_command = 'node scripts/run-tests.mjs';
    writeFileSync(join(root, CONFIG), `${JSON.stringify(cfg2, null, 2)}\n`);
    rmSync(record, { force: true });

    // ④ 接入之后：只有被选中用例所在的测试文件被启动
    const v2 = envelope((await cli(entry, root, ['verify', '--format', 'json'], { env, timeoutMs: VITEST_VERIFY_TIMEOUT_MS })).stdout, 'verify（接入后）').data;
    const loaded2 = readLines(record).sort();
    evidence.push(`after.gate=${JSON.stringify(v2?.gate)}`, `after.loaded=${JSON.stringify(loaded2)}`, `after.result_ids=${JSON.stringify(resultIds(fx))}`, `after.total=${JSON.stringify(v2?.layers?.total?.ids)}`);
    check(v2?.gate?.result === 'PASS', `接入后 Gate 应为 PASS，实际 ${JSON.stringify(v2?.gate)}`, evidence);
    check(same(loaded2, ['a.test.ts']), `接入后只应启动 a.test.ts，实际 ${JSON.stringify(loaded2)}`, evidence);
    check(same(resultIds(fx), inSet), `接入后结果文件只应有集合内两条用例的结果行，实际 ${JSON.stringify(resultIds(fx))}`, evidence);
    // ⑤ 入口已收窄
    const s2 = await layeredStatus(entry, fx, { env });
    evidence.push(`after.last_run=${s2.last_run.result}`, `after.summary_tier=${s2.last_run.summary?.tier}`);
    check(s2.last_run.result === 'narrowed' && s2.last_run.summary?.tier === 'lite', `接入后 last_run 应为 narrowed、摘要档位 lite，实际 ${JSON.stringify(s2.last_run)}`, evidence);
    check(same(v1.layers.total.ids, v2.layers.total.ids), '接入前后提案集合应相同', evidence);
    return { detail: '接入前两个测试文件都被启动且未收窄；按规范模板接入后只启动选中的文件并报告已收窄', evidence };
  },

  'SMOKE-core-420': async (entry) => {
    const fx = await fixtureTProp(entry, 'debt', ['--lite']);
    // 业务工作区干净：把提案内容与源码改动全部提交
    await commitAll(fx.root, 'proposal content');
    const v = await verifyJson(entry, fx);
    const debt = v.data?.layers?.release_debt;
    const rec = v.data?.history?.run_id ? historyRecord(fx, v.data.history.run_id) : null;
    const report = existsSync(join(fx.root, REPORT)) ? readFileSync(join(fx.root, REPORT), 'utf8') : '';
    const evidence = [`gate=${JSON.stringify(v.data?.gate)}`, `release_debt=${JSON.stringify(debt)}`, `release_debt_reason=${JSON.stringify(v.data?.layers?.release_debt_reason)}`, `inputs_dirty=${JSON.stringify(rec?.inputs_dirty)}`];
    check(v.data?.gate?.result === 'PASS', `Gate 应为 PASS，实际 ${JSON.stringify(v.data?.gate)}`, evidence);
    check(debt && debt.count === 1 && same(debt.slugs, [FIXTURE_SLUG]) && same(debt.unconfirmed, []) && debt.release_commit === null && v.data.layers.release_debt_reason === null,
      `release_debt 应为 count 1、slugs 恰为本提案、没有依据记录，实际 ${JSON.stringify(debt)}`, evidence);
    check(rec?.inputs_dirty === false, `历史记录 inputs_dirty 应为 false，实际 ${JSON.stringify(rec?.inputs_dirty)}`, evidence);
    check(report.includes('提案级（简易）') && report.includes('全量回归提醒') && report.includes('openlogos verify --release'), '报告应含「提案级（简易）」「全量回归提醒」与 openlogos verify --release', evidence);
    const sj = envelope((await cli(entry, fx.root, ['status', '--format', 'json'])).stdout, 'status').data;
    const st = (await cli(entry, fx.root, ['status'])).stdout;
    const ls = await layeredStatus(entry, fx);
    evidence.push(`status.release_debt=${JSON.stringify(sj.release_debt)}`, `status_text_has_reminder=${st.includes('全量回归提醒')}`, `layered.tier=${ls.config.tier}`);
    check(same(sj.release_debt, debt), 'status 的 release_debt 与 verify 的不一致', evidence);
    check(st.includes('全量回归提醒') && st.includes(FIXTURE_SLUG), 'status 的文本输出应有一行全量回归提醒并含本提案的 slug', evidence);
    check(ls.config.tier === 'lite' && same(ls.release_debt, debt), 'layered status 应给出档位 lite 与相同的 release_debt', evidence);
    return { detail: '报告、verify JSON、status 与 layered status 给出档位与一致的全量回归提醒', evidence };
  },

  'SMOKE-core-421': async (entry) => {
    const fx = await fixtureT(entry, 'guard');
    const pkg = packageRoot(entry);
    if (!pkg) throw new Error(`无法从 ${entry} 定位安装包根`);
    const deployed = join(fx.root, GUARD_REL);
    const bundled = join(pkg, 'claude-plugin-template', 'bin', 'guard-check');
    const evidence = [`deployed=${deployed}`, `bundled=${bundled}`];
    check(existsSync(deployed) && existsSync(bundled), '项目内的 guard-check 或全局包内的同名文件不存在', evidence);
    check(readFileSync(deployed).equals(readFileSync(bundled)), '项目内的 guard-check 与全局包内的同名文件不是逐字节一致', evidence);
    const before = sha256(readFileSync(join(fx.root, CONFIG)));
    const enable = 'openlogos layered enable';
    const arms = [
      [`${enable} --lite`, [PROMPT_LITE, 'openlogos verify --release'], [PROMPT_PROPOSAL_ONLY]],
      [`${enable} --lite --proposal-only`, [PROMPT_LITE, PROMPT_PROPOSAL_ONLY, 'openlogos verify --release'], []],
      [enable, [PROMPT_FULL], ['简易档']],
    ];
    for (const [command, must, mustNot] of arms) {
      const r = await runGuard(fx, command, 'default');
      CASE_TRACE.push({ label: `guard-check ${command}`, args: [command], status: r.status ?? null, signal: r.signal ?? null, timedOut: r.timedOut === true, stdout: r.stdout, stderr: r.stderr });
      let out = null;
      try { out = JSON.parse(r.stdout.trim()); } catch { out = null; }
      const reason = out?.hookSpecificOutput?.permissionDecisionReason ?? '';
      evidence.push(`${command} => exit ${r.status}, decision ${out?.hookSpecificOutput?.permissionDecision}`);
      check(r.status === 0 && out?.hookSpecificOutput?.permissionDecision === 'ask', `「${command}」应交宿主审批（ask、exit 0），实际 exit ${r.status}`, evidence);
      for (const text of [...must, command]) check(reason.includes(text), `「${command}」的审批提示缺少「${text}」`, evidence);
      for (const text of mustNot) check(!reason.includes(text), `「${command}」的审批提示不应含「${text}」`, evidence);
    }
    const blocked = await runGuard(fx, `${enable} --lite`, 'bypassPermissions');
    CASE_TRACE.push({ label: 'guard-check bypassPermissions', args: [`${enable} --lite`], status: blocked.status ?? null, signal: blocked.signal ?? null, timedOut: blocked.timedOut === true, stdout: blocked.stdout, stderr: blocked.stderr });
    evidence.push(`bypassPermissions => exit ${blocked.status}`);
    check(blocked.status === 2, `bypassPermissions 模式下应阻断（exit 2），实际 ${blocked.status}`, evidence);
    check(sha256(readFileSync(join(fx.root, CONFIG))) === before, '调用 guard 前后配置文件字节发生了变化', evidence);
    return { detail: '部署到项目内的 guard 与全局包内的一致，并按档位给出三种审批提示；不会弹出审批的模式照旧阻断', evidence };
  },
};

export const LAYERED_LITE_SMOKE_IDS = Object.keys(CASES);

/** 逐例分派。身份用例（SMOKE-core-412）是其余用例的前置条件：它失败时其余用例不执行，各写一条失败记录；其余用例各自建立夹具、互不依赖。 */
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
      // 失败证据在清理夹具之前采集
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
    console.log(`分层验收简易档安装态 smoke 不适用于环境 ${TARGET_ENV}，已写显式 skip`);
    process.exit(0);
  }
  // ② 适用窗口
  if (activeChange() !== SLUG && process.env.OPENLOGOS_LLT_SMOKE !== '1') {
    exitNotApplicable(OWNED, {
      reason: `非本案安装态验收窗口：需活跃变更 ${SLUG} 或 OPENLOGOS_LLT_SMOKE=1`,
      missing: ['active-change', 'OPENLOGOS_LLT_SMOKE'], environment: ENVIRONMENT, repoRoot,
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
