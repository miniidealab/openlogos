#!/usr/bin/env node
/**
 * SMOKE-core-435～SMOKE-core-440：0.16.40 分层验收两档的**安装态**取证（提案 layered-two-tier-scope）。
 * 规格：logos/resources/test/smoke/core-smoke-test-cases.md「OpenLogos 0.16.40 分层验收两档安装态 smoke（SMOKE-core-435～440）」；
 * 部署：core-01-deployment-plan.md「OpenLogos 0.16.40 本机测试环境发布（layered-two-tier-scope）」。
 *
 *   - SMOKE-core-435：安装态版本与制品身份。
 *   - SMOKE-core-436：简易档只执行本提案用例与主链路用例，声明写坏、起点不可用照常通过。
 *   - SMOKE-core-437：完整档只纳入有 delta 的场景；共享路径覆盖的场景没有 delta 也整场执行。
 *   - SMOKE-core-438：`--proposal-only` 已删除；残留字段在三种档位配置下只给警告、不改执行集合。
 *   - SMOKE-core-439：change-lint 提示声明了却没有 delta 的场景。
 *   - SMOKE-core-440：没有活跃提案仍全量；分层未开启的项目不受影响。
 *
 * **入口判断次序**（与此前各版安装态 runner 相同）：
 *   ① 宿主已指定 OPENLOGOS_SMOKE_ENV 且不是 test → 为全部 owned ID 写带原因的显式 skip（env-not-test），以 0 退出；
 *   ② 适用窗口：活跃变更为本提案，或 OPENLOGOS_LTT_SMOKE=1；窗口外写 skip；
 *   ③ 部署前置：没有本提案在 test 的成功 deploy 写显式 skip；有记录时回执须同一 deploy_id、result=done、environment=test、
 *      candidate_version 等于源码候选版本与 APPROVED_VERSION、entry_realpath 为非空绝对路径，否则 fail。
 *
 * 全局 CLI 与 git 子进程在独立进程组中运行，每次限时 120 秒。全部写入只在一次性目录内，结束即删除；对全局安装态只读。
 * 开关命令只在一次性项目里由 runner 以子进程执行，**不在本仓执行任何开关命令**。环境变量一律使用 OPENLOGOS_LTT_ 前缀。
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as nodeFs from 'node:fs';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { exitNotApplicable, recordSmokeNotApplicable } from './lib/smoke-not-applicable.mjs';
import { assetManifestVerdict, candidateVersion, installedVersionProblem, receiptEntryProblem, writeAll } from './smoke-runner-discovery.js';
import { resolveGlobalEntry } from './smoke-verify-git-local-only.js';

export const SLUG = 'layered-two-tier-scope';
/** 本次批准的目标版本（需求 AC-LAYERED-TWO-TIER-12）：装入其他版本号时不算达成。 */
export const APPROVED_VERSION = '0.16.40';
export const OWNED = ['SMOKE-core-435', 'SMOKE-core-436', 'SMOKE-core-437', 'SMOKE-core-438', 'SMOKE-core-439', 'SMOKE-core-440'];
const ENVIRONMENT = 'local-global-temp-project';
const DEPLOY_LEDGER = 'logos/.openlogos-runtime/deployments.jsonl';
const DEPLOY_RECEIPT = 'logos/.openlogos-runtime/local-install/last-deploy.json';
const DEPLOY_ENV = 'test';
const CONFIG = 'logos/logos.config.json';
const RESULTS = 'logos/resources/verify/test-results.jsonl';
const REPORT = 'logos/resources/verify/acceptance-report.md';
const FIXTURE_SLUG = 'ltt-demo';
const SKILL_PHRASE = '只声明有 delta 的场景';
/** 夹具 L 的全部自动化用例（没有活跃提案时）。 */
const ALL_BASE = ['UT-S01-01', 'UT-S01-02', 'UT-S02-01', 'UT-S02-02', 'UT-S03-01', 'UT-S03-02'];
/** 简易档：本提案用例 UT-S01-03 与两条主链路用例。 */
const LITE_SET = ['UT-S01-03', 'UT-S02-01', 'UT-S03-01'];
/** 完整档（声明 [S02] 只来自声明）：S01 整场（有 delta）与两条主链路用例。 */
const FULL_SET = ['UT-S01-01', 'UT-S01-02', 'UT-S01-03', 'UT-S02-01', 'UT-S03-01'];
const BAD_BASE = '0123456789abcdef0123456789abcdef01234567';
const CHILD_TIMEOUT_MS = (() => {
  const v = Number(process.env.OPENLOGOS_LTT_SMOKE_CHILD_TIMEOUT_MS);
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
const tempDir = tag => { const d = realpathSync(mkdtempSync(join(tmpdir(), `openlogos-smoke-ltt-${tag}-`))); scopes.push(d); return d; };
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
    if (key === 'OPENLOGOS_SMOKE_RESULT_PATH' || key === 'OPENLOGOS_SMOKE_ENV' || key === 'OPENLOGOS_SMOKE_MODULE' || key.startsWith('OPENLOGOS_LTT_')) delete env[key];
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
const GIT_ID = { GIT_AUTHOR_NAME: 'ltt', GIT_AUTHOR_EMAIL: 'ltt@example.invalid', GIT_COMMITTER_NAME: 'ltt', GIT_COMMITTER_EMAIL: 'ltt@example.invalid' };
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
const reasonCodes = data => (data?.layers?.expansion?.reasons ?? []).map(r => r.code);

/** 项目内全部文件（不含 .git 与 Codex 个人目录）的路径与内容摘要。 */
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

/** 测试命令：按 OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS 只执行清单内的用例，并为每条执行过的用例追加一行调用记录（记录在项目外）。 */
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
for (const id of executed) fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ id }) + '\\n');
`;

/**
 * 夹具 L：经被测 CLI 的 init（claude-code）建立单模块 core launched 项目；core-S01、core-S02、core-S03 各含两条 UT，
 * S03 的主链路小节列出 UT-S03-01、S02 的主链路小节列出 UT-S02-01；测试命令指向记录型入口；
 * 经 sync 后按 `layered` 给出的方式执行开关命令（null 时不开启）；git 提交、工作区干净。
 * `opts.beforeCommit(root)` 在初始提交之前调用；`opts.layeredConfig` 不为空时不执行开关命令，直接写入 verify.layered 并提交。
 */
export async function fixtureL(entry, tag, layered, opts = {}) {
  const root = tempDir(tag);
  const log = join(tempDir(`${tag}-out`), 'calls.jsonl');
  await cli(entry, root, ['init', `ltt-${tag}`, '--locale', 'zh', '--ai-tool', 'claude-code']);
  put(root, 'logos/logos-project.yaml', 'project:\n  name: "ltt-smoke"\nmodules:\n  - id: core\n    name: Core\n    lifecycle: launched\nscenario_counter:\n  next_id: 40\nresource_index: []\n');
  const cfg = readJson(join(root, CONFIG));
  cfg.verify = { ...(cfg.verify ?? {}), result_path: RESULTS, pre_run_command: 'node tools/runner.cjs' };
  writeFileSync(join(root, CONFIG), `${JSON.stringify(cfg, null, 2)}\n`);
  put(root, 'logos/resources/test/core-S01-test-cases.md', `# core-S01\n\n${table(['UT-S01-01', 'UT-S01-02'])}`);
  put(root, 'logos/resources/test/core-S02-test-cases.md', `# core-S02\n\n${table(['UT-S02-01', 'UT-S02-02'])}${mainPathSection(['UT-S02-01'])}`);
  put(root, 'logos/resources/test/core-S03-test-cases.md', `# core-S03\n\n${table(['UT-S03-01', 'UT-S03-02'])}${mainPathSection(['UT-S03-01'])}`);
  put(root, 'logos/resources/prd/1-product-requirements/core-01-requirements.md', '# 需求\n\n## 既有需求\n\n内容。\n');
  put(root, 'tools/runner.cjs', recorderSource(log));
  put(root, 'src/core.ts', 'export const core = 1;\n');
  await cli(entry, root, ['sync']);
  const ignore = existsSync(join(root, '.gitignore')) ? readFileSync(join(root, '.gitignore'), 'utf8') : '';
  put(root, '.gitignore', `${ignore}\nlogos/.openlogos-runtime/\n.codex-home/\nnode_modules\n`);
  if (opts.beforeCommit) opts.beforeCommit(root);
  await git(root, ['init', '-q']);
  await commitAll(root, 'ltt fixture');
  const fx = { tag, root, log, dir: join(root, 'logos/changes', FIXTURE_SLUG) };
  CASE_FIXTURES.push(fx);
  if (opts.layeredConfig) {
    const c = readJson(join(root, CONFIG));
    c.verify = { ...(c.verify ?? {}), layered: opts.layeredConfig };
    writeFileSync(join(root, CONFIG), `${JSON.stringify(c, null, 2)}\n`);
    await commitAll(root, 'layered config');
  } else if (layered !== null) {
    const on = envelope((await cli(entry, root, ['layered', 'enable', ...layered, '--format', 'json'])).stdout, 'layered enable');
    fx.enabled = on.data;
    await commitAll(root, 'enable layered');
  }
  if (opts.afterLayered) {
    await opts.afterLayered(fx);
    await commitAll(root, 'before proposal');
  }
  return fx;
}

/** 「受影响场景」段的 YAML 正文。 */
const declarationYaml = ({ assessment = 'assessed', shared = 'false', scenarios = [] } = {}) => {
  const items = scenarios.length === 0 ? ' []' : `\n${scenarios.map(s => (typeof s === 'string' ? `  - id: ${s}\n    reason: 夹具声明 ${s} 受波及` : `  - id: ${s.id}`)).join('\n')}`;
  return `schema: openlogos/affected-scenarios@1\nassessment: ${assessment}\nshared_change: ${shared}\nscenarios:${items}`;
};
const declarationSection = body => `## 受影响场景\n\n\`\`\`yaml\n${body}\n\`\`\`\n\n`;
const DECL_RE = /## 受影响场景\n[\s\S]*?(?=## 变更概述)/;

/** 把 `openlogos change` 的脚手架填成可通过 change-lint 的提案，「受影响场景」段为 `declaration`（YAML 正文）。 */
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
  sub(DECL_RE, declarationSection(declaration));
  writeFileSync(path, p);
}
/** 改写提案的「受影响场景」段：`body` 为 null 时删去整段。 */
function setDeclaration(fx, body) {
  const path = join(fx.dir, 'proposal.md');
  const p = readFileSync(path, 'utf8');
  let next;
  if (DECL_RE.test(p)) next = p.replace(DECL_RE, body === null ? '' : declarationSection(body));
  else if (body !== null) next = p.replace('## 变更概述', `${declarationSection(body)}## 变更概述`);
  else next = p;
  if (body !== null && !next.includes('## 受影响场景')) throw fail('提案中找不到「变更概述」段，无法写入「受影响场景」段');
  writeFileSync(path, next);
}

/**
 * 夹具 L-prop：夹具 L 经全局 change 建立活跃提案，声明 assessed、shared_change: false、scenarios: [S02]（S02 没有 delta），
 * delta 在 core-S01 新增 UT-S01-03，经全局 merge（退出码 0 且生成 SPEC_MERGED）；提案期间另改一个源码文件。
 */
export async function fixtureLProp(entry, tag, layered, opts = {}) {
  const fx = await fixtureL(entry, tag, layered, opts);
  await cli(entry, fx.root, ['change', FIXTURE_SLUG]);
  fillProposal(fx.dir, { declaration: declarationYaml({ scenarios: ['S02'] }), summary: '为 S01 新增用例 UT-S01-03。' });
  put(fx.root, `logos/changes/${FIXTURE_SLUG}/tasks.md`, '# 实现任务\n\n## [delta] 规格变更\n- [x] 产出 `deltas/test/core-S01-test-cases.md` — 新增 UT-S01-03\n\n## [code] 代码实现\n');
  put(fx.root, `logos/changes/${FIXTURE_SLUG}/deltas/test/core-S01-test-cases.md`, `## ADDED — 新增用例（${FIXTURE_SLUG}）\n\n${table(['UT-S01-03'])}`);
  const merge = await cli(entry, fx.root, ['merge', FIXTURE_SLUG]);
  if (!existsSync(join(fx.dir, 'SPEC_MERGED'))) throw fail('merge 以 0 退出但没有生成 SPEC_MERGED：夹具到不了 verify', [`merge_stdout=${merge.stdout.slice(0, 400)}`]);
  put(fx.root, 'src/core.ts', 'export const core = 2;\n');
  return fx;
}

const executedOf = fx => [...new Set(readLines(fx.log).map(l => JSON.parse(l).id))].sort();
const resetCalls = fx => rmSync(fx.log, { force: true });
/**
 * 本 runner 的每次 verify 都应通过（评审 code-r1 F1）：要求退出码 0 且 `gate.result="PASS"`，否则判失败——
 * 调用记录与警告正确、门禁却失败的安装态不能被记为 pass。
 */
async function verifyJson(entry, fx) {
  resetCalls(fx);
  const r = await cli(entry, fx.root, ['verify', '--format', 'json'], { expectExit: [0, 1] });
  const data = envelope(r.stdout, 'verify').data;
  if (r.status !== 0 || data?.gate?.result !== 'PASS') {
    throw fail(`${fx.tag}：verify 应以退出码 0 通过，实际退出码 ${r.status}、gate=${JSON.stringify(data?.gate ?? null)}`,
      [`verify.exit=${r.status}`, `verify.gate=${JSON.stringify(data?.gate ?? null)}`, `verify.executed=${JSON.stringify(executedOf(fx))}`]);
  }
  return { status: r.status, data };
}
const layeredStatus = async (entry, fx) => envelope((await cli(entry, fx.root, ['layered', 'status', '--format', 'json'])).stdout, 'layered status').data;
const report = fx => (existsSync(join(fx.root, REPORT)) ? readFileSync(join(fx.root, REPORT), 'utf8') : '');
const view = data => JSON.stringify({ gate: data?.gate, tier: data?.layers?.tier, declaration: data?.layers?.declaration, base_ref: data?.layers?.base_ref, expansion: data?.layers?.expansion, affected: data?.layers?.affected });
const warningsOf = (data, code) => (data?.warnings ?? []).filter(w => w.code === code);

/** 失败证据：本用例每次 CLI 调用的参数与完整输出、调用记录、`proposal.md` 与 guard 内容。 */
export function failureArtifacts(fixtures = CASE_FIXTURES, trace = CASE_TRACE) {
  const lines = [];
  for (const fx of fixtures) {
    lines.push(`artifact.fixture[${fx.tag}].calls=${existsSync(fx.log) ? readFileSync(fx.log, 'utf8') : '（不存在）'}`);
    const proposal = join(fx.dir, 'proposal.md');
    lines.push(`artifact.fixture[${fx.tag}].proposal=${existsSync(proposal) ? readFileSync(proposal, 'utf8') : '（不存在）'}`);
    const guard = join(fx.root, 'logos/.openlogos-guard');
    lines.push(`artifact.fixture[${fx.tag}].guard=${existsSync(guard) ? readFileSync(guard, 'utf8') : '（不存在）'}`);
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
export const IDENTITY_CASE = 'SMOKE-core-435';

/** 批准版本、全局版本、部署回执与源码候选版本四者必须相等。 */
export function approvedVersionProblem(installed, receipt, source, approved = APPROVED_VERSION) {
  const mismatch = [];
  if (installed !== approved) mismatch.push(`全局 --version=${installed}`);
  if (receipt?.candidate_version !== approved) mismatch.push(`部署回执 candidate_version=${receipt?.candidate_version ?? null}`);
  if (source !== approved) mismatch.push(`源码候选版本=${source}`);
  return mismatch.length > 0 ? `装入的版本不是本次批准的目标版本 ${approved}：${mismatch.join('；')}` : null;
}

export const CASES = {
  'SMOKE-core-435': async (entry) => {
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
    const skillPath = join(pkg, 'skills', 'change-writer', 'SKILL.md');
    const skill = existsSync(skillPath) ? readFileSync(skillPath, 'utf8') : '';
    evidence.push(`skill=${skillPath}`, `skill_has_phrase=${skill.includes(SKILL_PHRASE)}`);
    if (!skill.includes(SKILL_PHRASE)) problems.push(`全局包内 change-writer 技能不含「${SKILL_PHRASE}」`);
    check(problems.length === 0, problems.join('；'), evidence);
    return { detail: `安装态为批准版本 ${APPROVED_VERSION}，制品身份与回执一致，change-writer 技能为新指引`, evidence };
  },

  'SMOKE-core-436': async (entry) => {
    const fx = await fixtureLProp(entry, 'lite', ['--lite']);
    const evidence = [];
    const expectLite = (label, data, { noBaseRef = false } = {}) => {
      evidence.push(`${label}=${view(data)}`, `${label}.executed=${JSON.stringify(executedOf(fx))}`);
      check(data?.gate?.result === 'PASS', `${label}：应 PASS，实际 ${view(data)}`, evidence);
      check(same(executedOf(fx), LITE_SET), `${label}：调用记录应恰为 ${LITE_SET.join('、')}，实际 ${JSON.stringify(executedOf(fx))}`, evidence);
      check(data?.layers?.declaration?.status === 'not_evaluated' && data?.layers?.affected?.count === 0,
        `${label}：应 declaration.status=not_evaluated、affected.count=0，实际 ${view(data)}`, evidence);
      if (noBaseRef) check(data?.layers?.base_ref === undefined, `${label}：不应有 layers.base_ref，实际 ${JSON.stringify(data?.layers?.base_ref)}`, evidence);
    };
    // ① 声明可用（S02 没有 delta）
    expectLite('declared', (await verifyJson(entry, fx)).data);
    // ② 删去「受影响场景」段
    setDeclaration(fx, null);
    expectLite('missing', (await verifyJson(entry, fx)).data);
    // ③ 恢复该段，guard 的 baseRef 改为本地不存在的提交号
    setDeclaration(fx, declarationYaml({ scenarios: ['S02'] }));
    const guardPath = join(fx.root, 'logos/.openlogos-guard');
    const guard = readJson(guardPath);
    check(typeof guard.baseRef === 'string' && guard.baseRef !== '', 'guard 没有 baseRef：夹具与预期不符', evidence);
    writeFileSync(guardPath, `${JSON.stringify({ ...guard, baseRef: BAD_BASE }, null, 2)}\n`);
    expectLite('bad_base', (await verifyJson(entry, fx)).data, { noBaseRef: true });
    return { detail: '简易档只执行本提案用例与两条主链路用例；声明缺段、起点不可用都照常通过，不评估受影响场景', evidence };
  },

  'SMOKE-core-437': async (entry) => {
    const fx = await fixtureLProp(entry, 'full', [], {
      beforeCommit: root => {
        put(root, 'logos/resources/test/core-S04-test-cases.md', `# core-S04\n\n${table(['UT-S04-01', 'UT-S04-02'])}`);
        put(root, 'infra/router.toml', 'a = 1\n');
      },
      afterLayered: async f => {
        const c = readJson(join(f.root, CONFIG));
        c.verify.layered = { ...(c.verify.layered ?? {}), shared_paths: [{ path: 'infra/**', covered_by: ['S04'] }] };
        writeFileSync(join(f.root, CONFIG), `${JSON.stringify(c, null, 2)}\n`);
      },
    });
    put(fx.root, 'infra/router.toml', 'a = 2\n');
    const v = await verifyJson(entry, fx);
    const expected = [...FULL_SET, 'UT-S04-01', 'UT-S04-02'].sort();
    const sources = id => (v.data?.layers?.affected?.scenarios ?? []).find(s => s.id === id)?.sources ?? null;
    const evidence = [`verify=${view(v.data)}`, `executed=${JSON.stringify(executedOf(fx))}`, `S02.sources=${JSON.stringify(sources('S02'))}`, `S04.sources=${JSON.stringify(sources('S04'))}`];
    check(v.data?.gate?.result === 'PASS' && v.data?.layers?.tier === 'full', `应完整档且 PASS，实际 ${view(v.data)}`, evidence);
    check(same(executedOf(fx), expected), `调用记录应恰为 ${expected.join('、')}，实际 ${JSON.stringify(executedOf(fx))}`, evidence);
    check(same(sources('S02'), ['declared']), `S02 的来源应恰为 ["declared"]，实际 ${JSON.stringify(sources('S02'))}`, evidence);
    check(Array.isArray(sources('S04')) && sources('S04').includes('shared_path'), `S04 的来源应含 shared_path，实际 ${JSON.stringify(sources('S04'))}`, evidence);
    check(report(fx).includes('该声明未额外纳入用例'), '验收报告没有「该声明未额外纳入用例」', evidence);
    return { detail: '完整档：S01 有 delta 整场执行、S04 由共享路径覆盖整场执行，只来自声明的 S02 不额外纳入用例', evidence };
  },

  'SMOKE-core-438': async (entry) => {
    const evidence = [];
    // ① --proposal-only 已删除：用法错误、配置字节不变
    const base = await fixtureL(entry, 'po-flag', ['--lite']);
    const configPath = join(base.root, CONFIG);
    const before = readFileSync(configPath);
    const r = await cli(entry, base.root, ['layered', 'enable', '--lite', '--proposal-only', '--format', 'json'], { expectExit: 1 });
    evidence.push(`flag.exit=${r.status}`, `flag.stdout=${JSON.stringify(r.stdout)}`, `flag.stderr=${JSON.stringify(r.stderr.slice(0, 400))}`);
    check(r.stdout === '', `标准输出应为空，实际 ${JSON.stringify(r.stdout.slice(0, 200))}`, evidence);
    check(r.stderr.includes('--proposal-only') && r.stderr.includes('已删除'), '标准错误应说明 --proposal-only 已删除', evidence);
    check(readFileSync(configPath).equals(before), '配置文件字节被改动', evidence);
    // ②～④ 残留字段在三种档位配置下只给警告、不改执行集合
    const arms = [
      ['lite', { enabled: true, tier: 'lite', proposal_only: true }, 'lite', LITE_SET],
      ['full', { enabled: true, tier: 'full', proposal_only: true }, 'full', FULL_SET],
      ['default', { enabled: true, proposal_only: true }, 'full', FULL_SET],
    ];
    for (const [name, layeredConfig, tier, expected] of arms) {
      const fx = await fixtureLProp(entry, `po-${name}`, null, { layeredConfig });
      const v = await verifyJson(entry, fx);
      const ignored = warningsOf(v.data, 'layered_proposal_only_ignored');
      evidence.push(`${name}=${view(v.data)}`, `${name}.executed=${JSON.stringify(executedOf(fx))}`, `${name}.ignored=${JSON.stringify(ignored)}`);
      check(same(executedOf(fx), expected), `${name}：调用记录应恰为 ${expected.join('、')}，实际 ${JSON.stringify(executedOf(fx))}`, evidence);
      check(ignored.length === 1 && ignored[0].tier === tier, `${name}：warnings 应含一项 layered_proposal_only_ignored（tier=${tier}），实际 ${JSON.stringify(ignored)}`, evidence);
      check(v.data?.layers?.proposal_only === false, `${name}：layers.proposal_only 应为 false`, evidence);
    }
    return { detail: '--proposal-only 报用法错误且不改配置；残留的 proposal_only 只给警告，执行集合只由 tier 决定', evidence };
  },

  'SMOKE-core-439': async (entry) => {
    const fx = await fixtureLProp(entry, 'lint', ['--lite']);
    const lint = await cli(entry, fx.root, ['change-lint', '--format', 'json']);
    const data = envelope(lint.stdout, 'change-lint').data;
    const hits = warningsOf(data, 'affected_scenarios_without_delta');
    const evidence = [`exit=${lint.status}`, `warnings=${JSON.stringify(data?.warnings ?? [])}`];
    check(hits.length === 1 && same(hits[0].scenarios, ['S02']), `warnings 应含一项 affected_scenarios_without_delta（scenarios=["S02"]），实际 ${JSON.stringify(hits)}`, evidence);
    return { detail: 'change-lint 对没有 delta 的声明场景 S02 给出警告，退出码 0', evidence };
  },

  'SMOKE-core-440': async (entry) => {
    const evidence = [];
    // ① 简易档、没有活跃提案
    const none = await fixtureL(entry, 'noprop', ['--lite']);
    const v1 = await verifyJson(entry, none);
    evidence.push(`no_proposal=${view(v1.data)}`, `no_proposal.executed=${JSON.stringify(executedOf(none))}`);
    check(v1.data?.layers?.expansion?.level === 'full' && same(reasonCodes(v1.data), ['no_active_change']),
      `没有活跃提案时应 level=full、原因 no_active_change，实际 ${view(v1.data)}`, evidence);
    check(same(executedOf(none), ALL_BASE), `没有活跃提案时应执行全部自动化用例，实际 ${JSON.stringify(executedOf(none))}`, evidence);
    // ② 关闭分层后建立提案（经 merge）
    const off = await fixtureLProp(entry, 'off', ['--lite'], {
      afterLayered: async f => { await cli(entry, f.root, ['layered', 'disable', '--format', 'json']); },
    });
    const v2 = await verifyJson(entry, off);
    evidence.push(`off.has_layers=${v2.data?.layers !== undefined}`, `off.gate=${JSON.stringify(v2.data?.gate)}`, `off.executed=${JSON.stringify(executedOf(off))}`);
    check(v2.data?.layers === undefined, '分层未开启时 verify 输出了 layers', evidence);
    check(executedOf(off).length > 0, '分层未开启时调用记录不应为空', evidence);
    check(v2.data?.gate?.result === 'PASS', `分层未开启时应 PASS，实际 ${JSON.stringify(v2.data?.gate)}`, evidence);
    return { detail: '没有活跃提案仍执行全部用例；关闭分层的项目照常执行并通过', evidence };
  },
};

export const LAYERED_TWO_TIER_SMOKE_IDS = Object.keys(CASES);

/** 逐例分派。身份用例（SMOKE-core-435）是其余用例的前置条件：它失败时其余用例不执行，各写一条失败记录；其余用例各自建立夹具、互不依赖。 */
export async function dispatchCases(entry, deployed, cases = CASES, ids = OWNED) {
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
  if (ids.includes(IDENTITY_CASE)) await runOne(IDENTITY_CASE);
  const identity = out.get(IDENTITY_CASE);
  for (const id of ids) {
    if (id === IDENTITY_CASE) continue;
    if (identity && identity.status !== 'pass') {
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
    console.log(`分层验收两档安装态 smoke 不适用于环境 ${TARGET_ENV}，已写显式 skip`);
    process.exit(0);
  }
  // ② 适用窗口
  if (activeChange() !== SLUG && process.env.OPENLOGOS_LTT_SMOKE !== '1') {
    exitNotApplicable(OWNED, {
      reason: `非本案安装态验收窗口：需活跃变更 ${SLUG} 或 OPENLOGOS_LTT_SMOKE=1`,
      missing: ['active-change', 'OPENLOGOS_LTT_SMOKE'], environment: ENVIRONMENT, repoRoot,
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
