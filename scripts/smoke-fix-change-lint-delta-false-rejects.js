#!/usr/bin/env node
/**
 * SMOKE-core-422～SMOKE-core-428：0.16.38 准入检查受理修正的**安装态**取证（提案 fix-change-lint-delta-false-rejects）。
 * 规格：logos/resources/test/smoke/core-smoke-test-cases.md「OpenLogos 0.16.38 准入检查受理修正安装态 smoke（SMOKE-core-422～428）」；
 * 部署：core-01-deployment-plan.md「OpenLogos 0.16.38 本机测试环境发布（fix-change-lint-delta-false-rejects）」。
 *
 *   - SMOKE-core-422：安装态版本与制品身份（版本、入口、制品清单、随包分发的技能文件）。
 *   - SMOKE-core-423：api 目录下的普通 JSON 被受理并按原始字节落盘。
 *   - SMOKE-core-424：声明了 openapi 的文档照旧校验，已有 OpenAPI 文件不能靠删掉声明逃过。
 *   - SMOKE-core-425：增量迁移作为新文件被受理，原建表文件不动。
 *   - SMOKE-core-426：建表缺主键仍被拒；增量迁移不能整份替换建表文件。
 *   - SMOKE-core-427：SQLite 项目的增量迁移降级留痕。
 *   - SMOKE-core-428：其他已登记模块前缀的原型被受理，未登记前缀仍被拒。
 *
 * **入口判断次序**（规格「四、自动化与证据要求」）：
 *   ① 宿主已指定 OPENLOGOS_SMOKE_ENV 且不是 test → 为全部 owned ID 写带原因的显式 skip（env-not-test），以 0 退出；
 *   ② 适用窗口：活跃变更为本提案，或 OPENLOGOS_FCL_SMOKE=1；窗口外写 skip；
 *   ③ 部署前置：没有本提案在 test 的成功 deploy 写显式 skip；有记录时回执须同一 deploy_id、result=done、environment=test、
 *      candidate_version 等于源码候选版本与 APPROVED_VERSION、entry_realpath 为非空绝对路径，否则 fail。
 *
 * 身份用例只断言安装态确实具备的事实，不以命令的帮助文本作为新行为在位的证据——本提案不新增命令与参数。
 * 全局 CLI 与 git 子进程在独立进程组中运行并限时 120 秒。全部写入只在一次性目录内，结束即删除；对全局安装态只读；
 * 不联网、不连接任何数据库。环境变量一律使用 OPENLOGOS_FCL_ 前缀。
 *
 * `dispatchCases(entry, deployed, cases, ids)` 可在部署前以本仓构建后的 CLI 入口试跑 SMOKE-core-423～428（不写结果文件）；
 * SMOKE-core-422 依赖真实的全局安装包，部署后才可执行。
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

export const SLUG = 'fix-change-lint-delta-false-rejects';
/** 本次批准的目标版本（需求 AC-LINT-DELTA-15）：装入其他版本号时不算达成。 */
export const APPROVED_VERSION = '0.16.38';
export const OWNED = [
  'SMOKE-core-422', 'SMOKE-core-423', 'SMOKE-core-424', 'SMOKE-core-425',
  'SMOKE-core-426', 'SMOKE-core-427', 'SMOKE-core-428',
];
export const IDENTITY_CASE = 'SMOKE-core-422';
const ENVIRONMENT = 'local-global-temp-project';
const DEPLOY_LEDGER = 'logos/.openlogos-runtime/deployments.jsonl';
const DEPLOY_RECEIPT = 'logos/.openlogos-runtime/local-install/last-deploy.json';
const DEPLOY_ENV = 'test';
const FIXTURE_SLUG = 'delta-demo';
const CHILD_TIMEOUT_MS = (() => {
  const v = Number(process.env.OPENLOGOS_FCL_SMOKE_CHILD_TIMEOUT_MS);
  return Number.isFinite(v) && v > 0 && v < 120_000 ? v : 120_000;
})();

const CONTRACTS = 'logos/resources/api/core-07-local-contracts.json';
const TRACE = 'logos/resources/api/core-08-traceability.json';
const PATHS = 'logos/resources/api/core-09-paths.json';
const API = 'logos/resources/api/core-api.json';
const SCHEMA = 'logos/resources/database/schema.sql';
const MIGRATION = 'logos/resources/database/migration-001-add-active.sql';
const NEW_TABLES = 'logos/resources/database/new-tables.sql';
const PAGE_DIR = 'logos/resources/prd/2-product-design/2-page-design';
const MOBILE_PROTO = 'mobile-01-app-prototype.html';
const S01 = 'logos/resources/test/core-S01-test-cases.md';
const SQL_SKIPPED = 'sql_dialect_precheck_skipped';

/** 「加列脚本」：注释里写有 CREATE TABLE 字样，可执行语句只有一条 ALTER TABLE。 */
export const ADD_COLUMN = [
  '-- migration: change a column; no CREATE TABLE needed',
  '-- rollback: remove the added column',
  'ALTER TABLE devices ADD COLUMN active INTEGER;',
  '',
].join('\n');
/** 能通过五项结构检查的建表文件。 */
export const SCHEMA_SQL = [
  '-- migration: create devices',
  '-- rollback: drop table devices',
  'CREATE TABLE devices (',
  '  id INTEGER PRIMARY KEY,',
  '  name TEXT NOT NULL,',
  '  CONSTRAINT devices_name_unique UNIQUE (name)',
  ');',
  'CREATE INDEX idx_devices_name ON devices(name);',
  '',
].join('\n');
/** 「缺主键的建表脚本」：有建表语句、约束、索引与迁移回滚说明，没有主键。 */
export const NO_PK_SCHEMA_SQL = [
  '-- migration: create device_log',
  '-- rollback: drop table device_log',
  'CREATE TABLE device_log (',
  '  id INTEGER,',
  '  device_id INTEGER NOT NULL,',
  '  CONSTRAINT device_log_unique UNIQUE (id)',
  ');',
  'CREATE INDEX idx_device_log_device ON device_log(device_id);',
  '',
].join('\n');
const openApi = version => `${JSON.stringify({
  openapi: version, info: { title: 'Fixture API', version: '1.0.0' },
  paths: { '/items': { get: {
    operationId: 'listItems', security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'ok' }, 400: { description: 'error' } },
  } } },
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } },
    schemas: { Item: { type: 'object', deprecated: false } },
  },
}, null, 2)}\n`;
const modifyMarker = target => `## MODIFIED — ${target}（整文件替换）\n`;
const createMarker = target => `## ADDED — ${target}（新文件，整文件）\n`;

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
const tempDir = tag => { const d = realpathSync(mkdtempSync(join(tmpdir(), `openlogos-smoke-fcl-${tag}-`))); scopes.push(d); return d; };
function put(root, rel, content) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
}
const sha256 = buf => createHash('sha256').update(buf).digest('hex');
const fileSha = path => (existsSync(path) ? sha256(readFileSync(path)) : null);
const table = ids => `${['| ID | 描述 |', '|---|---|', ...ids.map(id => `| ${id} | ${id} 夹具 |`)].join('\n')}\n`;

const GIT_LOCATION_ENV_KEYS = [
  'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_COMMON_DIR',
  'GIT_NAMESPACE', 'GIT_PREFIX', 'GIT_CEILING_DIRECTORIES', 'GIT_CONFIG', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_SYSTEM',
  'GIT_CONFIG_COUNT', 'GIT_CONFIG_PARAMETERS',
];
/** 子进程环境：不带入宿主的 smoke / verify / guard 测试变量、git 定位变量与外层测试框架的变量。 */
export function cleanEnv(extra = {}) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key === 'OPENLOGOS_SMOKE_RESULT_PATH' || key === 'OPENLOGOS_SMOKE_ENV' || key === 'OPENLOGOS_SMOKE_MODULE' || key.startsWith('OPENLOGOS_FCL_')) delete env[key];
    if (key.startsWith('OPENLOGOS_VERIFY_') || key.startsWith('OPENLOGOS_TEST_') || key.startsWith('OPENLOGOS_SELECTED_') || key.startsWith('OPENLOGOS_INTERNAL_')) delete env[key];
    if (key === 'OPENLOGOS_STDIO_TRACE' || key.startsWith('OPENLOGOS_GUARD_') || key.startsWith('VITEST') || key === 'NODE_OPTIONS' || key === 'TEST' || key === 'NODE_ENV') delete env[key];
    if (GIT_LOCATION_ENV_KEYS.includes(key) || /^GIT_CONFIG_(KEY|VALUE)_\d+$/.test(key) || key === 'CLAUDE_PROJECT_DIR') delete env[key];
  }
  const merged = { ...env, NO_COLOR: '1', ...extra };
  for (const [key, value] of Object.entries(merged)) if (value === undefined) delete merged[key];
  return merged;
}
function runChild(cmd, args, { cwd, env, timeoutMs = CHILD_TIMEOUT_MS }) {
  return new Promise(resolvePromise => {
    let stdout = ''; let stderr = ''; let settled = false;
    const finish = r => { if (!settled) { settled = true; clearTimeout(timer); resolvePromise({ stdout, stderr, ...r }); } };
    let child;
    try { child = spawn(cmd, args, { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (error) { finish({ status: null, signal: null, error }); return; }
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
  });
}
/**
 * 执行子进程，完整参数与输出记入本用例的命令轨迹。超时、被信号终止、启动错误一律判失败、不重试；
 * `expectExit` 给出时退出码不在其中也判失败，省略时把退出码交给调用方断言。
 */
async function run(label, cmd, args, { cwd, env, expectExit }) {
  const r = await runChild(cmd, args, { cwd, env });
  CASE_TRACE.push({ label, args, status: r.status ?? null, signal: r.signal ?? null, timedOut: r.timedOut === true, stdout: r.stdout || '', stderr: r.stderr || '' });
  if (r.timedOut) throw new Error(`${label} 超过 ${CHILD_TIMEOUT_MS / 1000} 秒未返回，已强制终止其进程组，判失败、不重试`);
  if (r.error) throw new Error(`${label} 启动失败：${r.error.message}`);
  if (r.signal) throw new Error(`${label} 被信号 ${r.signal} 终止，判失败`);
  if (expectExit !== undefined) {
    const okCodes = Array.isArray(expectExit) ? expectExit : [expectExit];
    if (!okCodes.includes(r.status)) throw new Error(`${label} 退出码 ${r.status}，预期 ${okCodes.join(' 或 ')}：${(r.stderr || r.stdout || '').slice(0, 600)}`);
  }
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}
/** 全局 CLI。`expectExit` 省略时不判退出码（由用例断言）。 */
const cli = (entry, cwd, args, expectExit) => run(`全局 CLI ${args.join(' ')}`, process.execPath, [entry, ...args], {
  cwd, env: cleanEnv({ OPENLOGOS_CODEX_PERSONAL_HOME: join(cwd, '.codex-home') }), expectExit,
});
const GIT_ID = { GIT_AUTHOR_NAME: 'fcl', GIT_AUTHOR_EMAIL: 'fcl@example.invalid', GIT_COMMITTER_NAME: 'fcl', GIT_COMMITTER_EMAIL: 'fcl@example.invalid' };
const git = (root, args) => run(`git ${args.join(' ')}`, 'git', args, { cwd: root, env: cleanEnv(GIT_ID), expectExit: 0 });

const fail = (message, evidence = []) => Object.assign(new Error(message), { evidence });
const check = (ok, message, evidence) => { if (!ok) throw fail(message, evidence); };
/** --format json 输出中最后一行 JSON envelope；没有时返回 null。 */
function lastJson(text) {
  const line = text.trim().split('\n').reverse().find(l => l.trim().startsWith('{'));
  try { return JSON.parse(line); } catch { return null; }
}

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

const projectYaml = database => [
  'project:', '  name: "fcl-smoke"',
  'tech_stack:', `  database: ${database}`,
  'modules:',
  '  - id: core', '    name: Core', '    lifecycle: launched', '    product_type: desktop',
  '  - id: mobile', '    name: Mobile', '    lifecycle: launched', '    product_type: mobile',
  'scenario_counter:', '  next_id: 40',
  'resource_index: []', '',
].join('\n');

/**
 * 夹具 D（两模块项目）：经被测 CLI 的 init（claude-code）建立，登记 core（desktop）与 mobile（mobile）两个 launched 模块，
 * 写入已合并规格（三份没有 openapi 的 api JSON、一份合规的 OpenAPI 文档、建表文件、mobile 模块已有的原型），
 * 执行一次 sync，git 提交、工作区干净。
 */
export async function fixtureD(entry, tag, database = 'postgresql') {
  const root = tempDir(tag);
  await cli(entry, root, ['init', `fcl-${tag}`, '--locale', 'zh', '--ai-tool', 'claude-code'], 0);
  put(root, 'logos/logos-project.yaml', projectYaml(database));
  put(root, CONTRACTS, '{}\n');
  put(root, TRACE, '[\n  { "id": "cmd-1" }\n]\n');
  put(root, PATHS, '{"paths":["docs/login"]}\n');
  put(root, API, openApi('3.0.3'));
  put(root, SCHEMA, SCHEMA_SQL);
  put(root, `${PAGE_DIR}/${MOBILE_PROTO}`, '<h1>mobile old</h1>\n');
  put(root, S01, `# core-S01\n\n${table(['UT-S01-01', 'UT-S01-02'])}`);
  put(root, 'logos/resources/prd/1-product-requirements/core-01-requirements.md', '# 需求\n\n## 既有需求\n\n内容。\n');
  put(root, 'src/core.ts', 'export const core = 1;\n');
  await cli(entry, root, ['sync'], 0);
  const ignore = existsSync(join(root, '.gitignore')) ? readFileSync(join(root, '.gitignore'), 'utf8') : '';
  put(root, '.gitignore', `${ignore}\nlogos/.openlogos-runtime/\n.codex-home/\nnode_modules\n`);
  await git(root, ['init', '-q']);
  await git(root, ['add', '-A']);
  await git(root, ['commit', '-q', '-m', 'fcl fixture']);
  const fx = { tag, root, dir: join(root, 'logos/changes', FIXTURE_SLUG) };
  CASE_FIXTURES.push(fx);
  return fx;
}

/** 把 `openlogos change` 的脚手架填成除本用例关注点之外都能通过 change-lint 的提案。`ui` 给出时改写「UI/UX 变更声明」。 */
function fillProposal(dir, { summary, ui }) {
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
  sub('[需求级 / 设计级 / 接口级 / 代码级]', '接口级');
  sub(/- 影响的需求文档：\[列表\][\s\S]*?- 影响的编排测试：\[列表\]/,
    '- 影响的需求文档：无\n- 影响的功能规格：无\n- 影响的业务场景：无\n- 影响的 API：夹具\n- 影响的 DB 表：夹具\n- 影响的编排测试：无');
  sub(/- 是否需要部署：是 \/ 否[\s\S]*?- 是否需要 smoke：是 \/ 否/,
    '- 是否需要部署：否\n- 部署原因：夹具，不部署\n- 影响环境：无\n- 是否涉及数据迁移：否\n- 是否需要回滚预案：否\n- 是否需要 smoke：否');
  sub('status: pending', 'status: complete');
  sub(/待 change-writer 按仓库事实确认本次无[^\n]*/g, '夹具，无此类影响');
  sub(/- 自动验收环境要求：[^\n]*/, '- 自动验收环境要求：无');
  sub(/- 平台限定用例：[^\n]*/, '- 平台限定用例：无');
  sub(/- 需要人参与的验收：[^\n]*/, '- 需要人参与的验收：无');
  sub('[用 1-3 段话概述具体改什么]', summary);
  sub(/assessment: pending[^\n]*/, 'assessment: assessed');
  if (ui) {
    const pages = ui.map((name, i) => `  - id: page-${i}\n    prototype: ${name}\n    description: 夹具页面 ${i}`).join('\n');
    sub(/(## UI\/UX 变更声明\n\n```yaml\n)[\s\S]*?(\n```)/,
      `$1ui_impact: true\ndesign_system_mode: fallback\ndesign_system_fallback_reason: "夹具：不使用设计系统"\npages:\n${pages}$2`);
  }
  writeFileSync(path, p);
}

/**
 * 夹具 D-prop：在夹具 D 上经真实的 `openlogos change` 建立归属 core 的活跃提案。
 *   - `deltas`：键为 `deltas/` 之下的相对路径，值为含控制行的整文件 delta；
 *   - 另带一份新增 UT-S01-03 的测试规格 delta（需要代码的提案必须有可采信的测试 ID，否则 merge 的准入检查会拒绝）；
 *   - `prototypes`：页面目录产出的原型（basename → 内容），同时写入「UI/UX 变更声明」。
 */
export async function fixtureDProp(entry, tag, { database, deltas = {}, prototypes } = {}) {
  const fx = await fixtureD(entry, tag, database);
  await cli(entry, fx.root, ['change', FIXTURE_SLUG], 0);
  fillProposal(fx.dir, { summary: '整文件 delta 的受理取证。', ui: prototypes ? Object.keys(prototypes) : undefined });
  const rels = ['test/core-S01-test-cases.md', ...Object.keys(deltas)];
  put(fx.root, `logos/changes/${FIXTURE_SLUG}/tasks.md`,
    `# 实现任务\n\n## [delta] 规格变更\n${rels.map(rel => `- [x] 产出 \`deltas/${rel}\` — 夹具`).join('\n')}\n\n## [code] 代码实现\n`);
  put(fx.root, `logos/changes/${FIXTURE_SLUG}/deltas/test/core-S01-test-cases.md`, `## ADDED — 新增用例（${FIXTURE_SLUG}）\n\n${table(['UT-S01-03'])}`);
  for (const [rel, content] of Object.entries(deltas)) put(fx.root, `logos/changes/${FIXTURE_SLUG}/deltas/${rel}`, content);
  for (const [name, content] of Object.entries(prototypes ?? {})) {
    put(fx.root, `logos/changes/${FIXTURE_SLUG}/deltas/prd/2-product-design/2-page-design/${name}`, content);
  }
  return fx;
}

/** 运行 change-lint（JSON），返回退出码、违规与警告。输出无法解析时判 fail。 */
async function lint(entry, fx) {
  const r = await cli(entry, fx.root, ['change-lint', '--slug', FIXTURE_SLUG, '--format', 'json']);
  const data = lastJson(r.stdout)?.data;
  if (!data || !Array.isArray(data.violations)) throw fail(`change-lint 的输出无法解析（退出码 ${r.status}）：${(r.stdout || r.stderr).slice(0, 300)}`);
  return { status: r.status, violations: data.violations, warnings: data.warnings ?? [] };
}
const invalidDeltas = run => run.violations.filter(v => v.code === 'non_markdown_delta_invalid');
const merge = (entry, fx) => cli(entry, fx.root, ['merge', FIXTURE_SLUG]);
const specMerged = fx => existsSync(join(fx.dir, 'SPEC_MERGED'));
/** 目标文件的字节是否等于 delta 控制行之后的字节。 */
function landedEqualsDelta(fx, deltaRel, target) {
  const deltaBytes = readFileSync(join(fx.dir, 'deltas', deltaRel));
  const body = deltaBytes.subarray(deltaBytes.indexOf(0x0a) + 1);
  const targetPath = join(fx.root, target);
  return existsSync(targetPath) && readFileSync(targetPath).equals(body);
}

/** 失败证据：本用例每次 CLI 调用的参数与完整输出、提案目录下的 delta 与 proposal.md、项目清单，以及夹具的文件清单与哈希。 */
export function failureArtifacts(fixtures = CASE_FIXTURES, trace = CASE_TRACE) {
  const lines = [];
  const readOr = path => (existsSync(path) ? readFileSync(path, 'utf8') : '（不存在）');
  for (const fx of fixtures) {
    lines.push(`artifact.fixture[${fx.tag}].project_yaml=${readOr(join(fx.root, 'logos/logos-project.yaml'))}`);
    lines.push(`artifact.fixture[${fx.tag}].proposal=${readOr(join(fx.dir, 'proposal.md'))}`);
    lines.push(`artifact.fixture[${fx.tag}].tasks=${readOr(join(fx.dir, 'tasks.md'))}`);
    const deltaRoot = join(fx.dir, 'deltas');
    if (existsSync(deltaRoot)) {
      const walk = dir => {
        for (const name of readdirSync(dir).sort()) {
          const full = join(dir, name);
          if (statSync(full).isDirectory()) walk(full);
          else lines.push(`artifact.fixture[${fx.tag}].delta[${relative(deltaRoot, full)}]=${readFileSync(full, 'utf8')}`);
        }
      };
      try { walk(deltaRoot); } catch (e) { lines.push(`artifact.fixture[${fx.tag}].delta_error=${e instanceof Error ? e.message : String(e)}`); }
    }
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

/** 批准版本、全局版本、部署回执与源码候选版本四者必须相等。 */
export function approvedVersionProblem(installed, receipt, source, approved = APPROVED_VERSION) {
  const mismatch = [];
  if (installed !== approved) mismatch.push(`全局 --version=${installed}`);
  if (receipt?.candidate_version !== approved) mismatch.push(`部署回执 candidate_version=${receipt?.candidate_version ?? null}`);
  if (source !== approved) mismatch.push(`源码候选版本=${source}`);
  return mismatch.length > 0 ? `装入的版本不是本次批准的目标版本 ${approved}：${mismatch.join('；')}` : null;
}

/** 随包分发的技能文件应含的小节标题（SMOKE-core-422 ③）。 */
export const PACKAGED_SKILL_HEADINGS = {
  'skills/api-designer/SKILL.md': 'S39 delta 模式补充：api 目录下的普通 JSON',
  'skills/db-designer/SKILL.md': 'S39 delta 模式补充：独立迁移文件',
};

export const CASES = {
  'SMOKE-core-422': async (entry) => {
    const evidence = [`entry_realpath=${entry}`];
    const problems = [];
    const scratch = tempDir('ver');
    const version = (await cli(entry, scratch, ['--version'], 0)).stdout.trim();
    let source = null;
    try { source = candidateVersion(repoRoot); } catch { /* 下方判定 */ }
    evidence.push(`approved=${APPROVED_VERSION}`, `version=${version}`, `source_candidate=${source}`, `receipt_candidate=${DEPLOYED?.candidate_version}`, `deploy_id=${DEPLOYED?.deploy_id}`);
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
    for (const [rel, heading] of Object.entries(PACKAGED_SKILL_HEADINGS)) {
      const path = join(pkg, rel);
      const present = existsSync(path) && readFileSync(path, 'utf8').includes(heading);
      evidence.push(`${rel} 含「${heading}」=${present}`);
      if (!present) problems.push(`全局包内的 ${rel} 没有「${heading}」小节`);
    }
    check(problems.length === 0, problems.join('；'), evidence);
    return { detail: `安装态为批准版本 ${APPROVED_VERSION}，制品身份与回执一致，随包分发的技能已更新`, evidence };
  },

  'SMOKE-core-423': async (entry) => {
    const bodies = {
      'api/core-07-local-contracts.json': [CONTRACTS, 'false\n'],
      'api/core-08-traceability.json': [TRACE, '[\n  { "id": "cmd-1" },\n  { "id": "cmd-2" }\n]\n'],
      'api/core-09-paths.json': [PATHS, '{"paths":["docs/login","docs/logout"]}\n'],
    };
    const fx = await fixtureDProp(entry, 'json', {
      deltas: Object.fromEntries(Object.entries(bodies).map(([rel, [target, body]]) => [rel, `${modifyMarker(target)}${body}`])),
    });
    const l = await lint(entry, fx);
    const evidence = [`lint.exit=${l.status}`, `lint.violations=${JSON.stringify(l.violations.map(v => v.code))}`];
    check(l.status === 0 && invalidDeltas(l).length === 0, `change-lint 应以 0 退出且没有 non_markdown_delta_invalid，实际退出码 ${l.status}`, evidence);
    const m = await merge(entry, fx);
    evidence.push(`merge.exit=${m.status}`, `spec_merged=${specMerged(fx)}`);
    check(m.status === 0 && specMerged(fx), `merge 应以 0 退出并写出 SPEC_MERGED，实际退出码 ${m.status}`, evidence);
    for (const [rel, [target]] of Object.entries(bodies)) {
      const equal = landedEqualsDelta(fx, rel, target);
      evidence.push(`${target} 字节等于 delta 正文=${equal}`);
      check(equal, `${target} 的字节不等于 delta 控制行之后的字节`, evidence);
    }
    return { detail: '布尔 schema、数组根与含 paths 字段的三份普通 JSON 都被受理，并按原始字节落盘', evidence };
  },

  'SMOKE-core-424': async (entry) => {
    const arms = [
      ['不受支持的 openapi 版本', openApi('2.0'), '3.0.x 或 3.1.x'],
      ['替换内容没有 openapi 声明', '{"commands":[]}\n', '替换内容必须保留 openapi 声明'],
    ];
    const evidence = [];
    for (const [i, [label, body, verdict]] of arms.entries()) {
      const fx = await fixtureDProp(entry, `openapi-${i}`, { deltas: { 'api/core-api.json': `${modifyMarker(API)}${body}` } });
      const before = fileSha(join(fx.root, API));
      const l = await lint(entry, fx);
      const invalid = invalidDeltas(l);
      evidence.push(`${label}：lint.exit=${l.status}`, `${label}：判词=${JSON.stringify(invalid.map(v => v.message))}`);
      check(l.status === 2 && invalid.length === 1 && invalid[0].message.includes(verdict), `${label}：应以退出码 2 报 non_markdown_delta_invalid，判词含「${verdict}」`, evidence);
      const m = await merge(entry, fx);
      evidence.push(`${label}：merge.exit=${m.status}`, `${label}：spec_merged=${specMerged(fx)}`);
      check(m.status !== 0 && !specMerged(fx), `${label}：merge 应非零退出且不写 SPEC_MERGED`, evidence);
      check(fileSha(join(fx.root, API)) === before, `${label}：core-api.json 的字节发生了变化`, evidence);
    }
    return { detail: '声明了 openapi 的不合规文档仍被拒；把已有 OpenAPI 文件替换成不声明 openapi 的 JSON 仍被拒；目标字节不变', evidence };
  },

  'SMOKE-core-425': async (entry) => {
    const rel = 'database/migration-001-add-active.sql';
    const fx = await fixtureDProp(entry, 'migration', { deltas: { [rel]: `${createMarker(MIGRATION)}${ADD_COLUMN}` } });
    const schemaBefore = fileSha(join(fx.root, SCHEMA));
    const l = await lint(entry, fx);
    const evidence = [`lint.exit=${l.status}`, `lint.violations=${JSON.stringify(l.violations.map(v => v.code))}`];
    check(l.status === 0 && l.violations.length === 0, `change-lint 应以 0 退出且没有违规（注释里的 CREATE TABLE 字样不应触发建表检查），实际退出码 ${l.status}`, evidence);
    const m = await merge(entry, fx);
    evidence.push(`merge.exit=${m.status}`, `spec_merged=${specMerged(fx)}`);
    check(m.status === 0 && specMerged(fx), `merge 应以 0 退出并写出 SPEC_MERGED，实际退出码 ${m.status}`, evidence);
    check(landedEqualsDelta(fx, rel, MIGRATION), '迁移文件的字节不等于加列脚本', evidence);
    check(fileSha(join(fx.root, SCHEMA)) === schemaBefore, 'schema.sql 的字节发生了变化', evidence);
    return { detail: '加列脚本作为新迁移文件被受理并落盘，原建表文件字节不变', evidence };
  },

  'SMOKE-core-426': async (entry) => {
    const arms = [
      ['建表缺主键', { 'database/new-tables.sql': `${createMarker(NEW_TABLES)}${NO_PK_SCHEMA_SQL}` }, '缺主键'],
      ['增量迁移整份替换建表文件', { 'database/schema.sql': `${modifyMarker(SCHEMA)}${ADD_COLUMN}` }, '新建独立的迁移文件'],
    ];
    const evidence = [];
    for (const [i, [label, deltas, verdict]] of arms.entries()) {
      const fx = await fixtureDProp(entry, `sql-reject-${i}`, { deltas });
      const schemaBefore = fileSha(join(fx.root, SCHEMA));
      const l = await lint(entry, fx);
      const invalid = invalidDeltas(l);
      evidence.push(`${label}：lint.exit=${l.status}`, `${label}：判词=${JSON.stringify(invalid.map(v => v.message))}`);
      check(l.status === 2 && invalid.length === 1 && invalid[0].message.includes(verdict), `${label}：应以退出码 2 报 non_markdown_delta_invalid，判词含「${verdict}」`, evidence);
      const m = await merge(entry, fx);
      evidence.push(`${label}：merge.exit=${m.status}`, `${label}：spec_merged=${specMerged(fx)}`);
      check(m.status !== 0 && !specMerged(fx), `${label}：merge 应非零退出且不写 SPEC_MERGED`, evidence);
      check(fileSha(join(fx.root, SCHEMA)) === schemaBefore, `${label}：schema.sql 的字节发生了变化`, evidence);
      check(!existsSync(join(fx.root, NEW_TABLES)), `${label}：new-tables.sql 不应落盘`, evidence);
    }
    return { detail: '建表缺主键仍被拒；用加列脚本整份替换建表文件被拒；建表文件字节不变', evidence };
  },

  'SMOKE-core-427': async (entry) => {
    const rel = 'database/migration-001-add-active.sql';
    const fx = await fixtureDProp(entry, 'sqlite', { database: 'sqlite', deltas: { [rel]: `${createMarker(MIGRATION)}${ADD_COLUMN}` } });
    const l = await lint(entry, fx);
    const skipped = l.warnings.filter(w => w.code === SQL_SKIPPED);
    const evidence = [`lint.exit=${l.status}`, `lint.violations=${JSON.stringify(l.violations.map(v => v.code))}`, `warnings=${JSON.stringify(skipped)}`];
    check(l.status === 0 && l.violations.length === 0, `change-lint 应以 0 退出且没有违规，实际退出码 ${l.status}`, evidence);
    check(skipped.length === 1, `应恰有一条 ${SQL_SKIPPED} 提示，实际 ${skipped.length} 条`, evidence);
    const [warning] = skipped;
    for (const text of [`deltas/${rel}`, '未执行 sqlite 隔离执行预检', '已执行层级：structure']) {
      check(String(warning.message).includes(text), `降级提示的 message 缺少「${text}」`, evidence);
    }
    check(JSON.stringify(Object.keys(warning).sort()) === JSON.stringify(['code', 'fix_hint', 'message']), `降级提示应只有 code、message、fix_hint 三个字段，实际 ${Object.keys(warning).join(',')}`, evidence);
    return { detail: 'SQLite 项目的增量迁移被受理，不在空库执行，给出一条只有三个字段的降级提示', evidence };
  },

  'SMOKE-core-428': async (entry) => {
    const evidence = [];
    // ① 其他已登记模块前缀
    const ok = await fixtureDProp(entry, 'proto-ok', { prototypes: { [MOBILE_PROTO]: '<h1>mobile new</h1>\n' } });
    const checkOk = await cli(entry, ok.root, ['check-ui-prototype', '--slug', FIXTURE_SLUG]);
    evidence.push(`mobile：check-ui-prototype.exit=${checkOk.status}`);
    check(checkOk.status === 0, `声明并产出 ${MOBILE_PROTO} 时原型对账应以 0 退出，实际 ${checkOk.status}：${(checkOk.stderr || checkOk.stdout).slice(0, 300)}`, evidence);
    const lintOk = await lint(entry, ok);
    const codesOk = lintOk.violations.map(v => v.code);
    evidence.push(`mobile：lint.violations=${JSON.stringify(codesOk)}`);
    check(!codesOk.includes('prototype_basename_invalid') && !codesOk.includes('prototype_extra'), 'change-lint 不应报 prototype_basename_invalid 或 prototype_extra', evidence);
    // ② 未登记的前缀
    const bad = await fixtureDProp(entry, 'proto-bad', { prototypes: { 'tablet-01-home.html': '<h1>tablet</h1>\n' } });
    const checkBad = await cli(entry, bad.root, ['check-ui-prototype', '--slug', FIXTURE_SLUG, '--format', 'json']);
    const checkBadText = `${checkBad.stdout}\n${checkBad.stderr}`;
    evidence.push(`tablet：check-ui-prototype.exit=${checkBad.status}`, `tablet：check 输出含错误码=${checkBadText.includes('prototype_basename_invalid')}`);
    check(checkBad.status !== 0 && checkBadText.includes('prototype_basename_invalid'), '未登记前缀时原型对账应非零退出并给出 prototype_basename_invalid', evidence);
    for (const text of ['可用模块前缀', 'core', 'mobile']) check(checkBadText.includes(text), `原型对账的提示缺少「${text}」`, evidence);
    const lintBad = await lint(entry, bad);
    const invalid = lintBad.violations.filter(v => v.code === 'prototype_basename_invalid');
    evidence.push(`tablet：lint.exit=${lintBad.status}`, `tablet：lint 判词=${JSON.stringify(invalid.map(v => v.message))}`);
    check(lintBad.status === 2 && invalid.length === 1, 'change-lint 应以退出码 2 报 prototype_basename_invalid', evidence);
    return { detail: 'mobile 前缀的原型在对账与 change-lint 中被受理；未登记的 tablet 前缀被拒，提示列出可用前缀', evidence };
  },
};

export const FCL_SMOKE_IDS = Object.keys(CASES);

/**
 * 逐例分派。身份用例（SMOKE-core-422）是其余用例的前置条件：它失败时其余用例不执行，各写一条失败记录；
 * 其余用例各自建立夹具、互不依赖。`ids` 给出时只分派其中的用例且不做身份前置——供部署前以本仓构建后的
 * CLI 入口试跑 SMOKE-core-423～428（调用方不写结果文件）。
 */
export async function dispatchCases(entry, deployed, cases = CASES, ids = null) {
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
  if (ids !== null) {
    for (const id of ids) await runOne(id);
    return out;
  }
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
    console.log(`准入检查受理修正安装态 smoke 不适用于环境 ${TARGET_ENV}，已写显式 skip`);
    process.exit(0);
  }
  // ② 适用窗口
  if (activeChange() !== SLUG && process.env.OPENLOGOS_FCL_SMOKE !== '1') {
    exitNotApplicable(OWNED, {
      reason: `非本案安装态验收窗口：需活跃变更 ${SLUG} 或 OPENLOGOS_FCL_SMOKE=1`,
      missing: ['active-change', 'OPENLOGOS_FCL_SMOKE'], environment: ENVIRONMENT, repoRoot,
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
      const resolved = resolveGlobalEntry();
      if (resolved.problem) {
        for (const id of OWNED) results.set(id, { status: 'fail', detail: resolved.problem, evidence: [], duration_ms: 0 });
      } else {
        entry = resolved.entry;
      }
    }
    if (entry) {
      for (const [id, row] of await dispatchCases(entry, deployed.receipt)) results.set(id, row);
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
