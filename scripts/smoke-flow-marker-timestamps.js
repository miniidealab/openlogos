#!/usr/bin/env node
/**
 * SMOKE-core-452～SMOKE-core-453：0.16.44 流程标记时间字段的**安装态**取证（提案 flow-marker-timestamps，Team #24）。
 * 规格：logos/resources/test/smoke/core-smoke-test-cases.md「OpenLogos 0.16.44 流程标记时间字段安装态 smoke（SMOKE-core-452～453）」；
 * 部署：core-01-deployment-plan.md「OpenLogos 0.16.44 本机测试环境发布（flow-marker-timestamps）」。
 *
 *   - SMOKE-core-452：安装态版本、制品身份与随包内容（flow-spec 的写入方内容约定、cli-json-output 的 started_at）。
 *   - SMOKE-core-453：全局 CLI 的 next --auto 首次批准写 approved_at；merge 首次合并（有 delta 与无 delta）写 started_at，重跑不改写。
 *
 * **入口判断次序**（与此前各版安装态 runner 相同）：
 *   ① 宿主已指定 OPENLOGOS_SMOKE_ENV 且不是 test → 为全部 owned ID 写带原因的显式 skip（env-not-test），以 0 退出；
 *   ② 适用窗口：活跃变更为本提案，或 OPENLOGOS_FMT_SMOKE=1；窗口外写 skip；
 *   ③ 部署前置：没有本提案在 test 的成功 deploy 写显式 skip；有记录时回执须同一 deploy_id、result=done、environment=test、
 *      candidate_version 等于源码候选版本与 APPROVED_VERSION、entry_realpath 为非空绝对路径，否则 fail。
 *
 * 子进程在独立进程组中运行，每次限时 120 秒（OPENLOGOS_FMT_SMOKE_CHILD_TIMEOUT_MS 只能缩短），到时对整个进程组 SIGKILL 并判 fail、
 * 不重试。全部写入只在一次性目录内，结束即删除；对全局安装态只读。环境变量一律使用 OPENLOGOS_FMT_ 前缀。
 */
import { spawn, spawnSync } from 'node:child_process';
import * as nodeFs from 'node:fs';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { exitNotApplicable, recordSmokeNotApplicable } from './lib/smoke-not-applicable.mjs';
import { assetManifestVerdict, candidateVersion, installedVersionProblem, receiptEntryProblem, writeAll } from './smoke-runner-discovery.js';
import { resolveGlobalEntry } from './smoke-verify-git-local-only.js';
import { entryCommand } from './lib/public-release-checks.mjs';

export const SLUG = 'flow-marker-timestamps';
/** 本次批准的目标版本：装入其他版本号时不算达成。 */
export const APPROVED_VERSION = '0.16.44';
export const OWNED = ['SMOKE-core-452', 'SMOKE-core-453'];
const ENVIRONMENT = 'local-global-temp-project';
const DEPLOY_LEDGER = 'logos/.openlogos-runtime/deployments.jsonl';
const DEPLOY_RECEIPT = 'logos/.openlogos-runtime/local-install/last-deploy.json';
const DEPLOY_ENV = 'test';
const CHILD_TIMEOUT_MS = (() => {
  const v = Number(process.env.OPENLOGOS_FMT_SMOKE_CHILD_TIMEOUT_MS);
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
const tempDir = tag => { const d = realpathSync(mkdtempSync(join(tmpdir(), `openlogos-smoke-fmt-${tag}-`))); scopes.push(d); return d; };
function put(root, rel, content) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
}
const readLines = path => (existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : []);

const GIT_LOCATION_ENV_KEYS = [
  'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_COMMON_DIR',
  'GIT_NAMESPACE', 'GIT_PREFIX', 'GIT_CEILING_DIRECTORIES', 'GIT_CONFIG', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_SYSTEM',
  'GIT_CONFIG_COUNT', 'GIT_CONFIG_PARAMETERS',
];
/** 子进程环境：不带入宿主的 smoke / verify / guard 测试变量、git 定位变量与外层测试框架的变量。 */
export function cleanEnv(extra = {}) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key === 'OPENLOGOS_SMOKE_RESULT_PATH' || key === 'OPENLOGOS_SMOKE_ENV' || key === 'OPENLOGOS_SMOKE_MODULE' || key.startsWith('OPENLOGOS_FMT_')) delete env[key];
    if (key.startsWith('OPENLOGOS_VERIFY_') || key.startsWith('OPENLOGOS_TEST_') || key.startsWith('OPENLOGOS_SELECTED_') || key.startsWith('OPENLOGOS_INTERNAL_')) delete env[key];
    if (key === 'OPENLOGOS_STDIO_TRACE' || key.startsWith('OPENLOGOS_GUARD_') || key.startsWith('VITEST') || key.startsWith('JEST_') || key === 'NODE_OPTIONS' || key === 'TEST') delete env[key];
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
  if (!okCodes.includes(r.status)) throw new Error(`${label} 退出码 ${r.status}，预期 ${okCodes.join(' 或 ')}：${(r.stderr || r.stdout || '').slice(-600)}`);
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}
const cli = (entry, cwd, args) => expectRun(`全局 CLI ${args.join(' ')}`, process.execPath, [entry, ...args], {
  cwd, env: cleanEnv({ OPENLOGOS_CODEX_PERSONAL_HOME: join(cwd, '.codex-home') }),
});

const fail = (message, evidence = []) => Object.assign(new Error(message), { evidence });
const check = (ok, message, evidence) => { if (!ok) throw fail(message, evidence); };

/** 从标题行起，到下一个同级或更高级标题之前（跳过代码块内的行）。 */
export function sectionOf(text, heading) {
  const lines = text.split('\n');
  const start = lines.indexOf(heading);
  if (start < 0) return null;
  const level = heading.match(/^#+/)[0].length;
  let fence = null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    const m = /^(`{3,})/.exec(lines[i]);
    if (m) { fence = fence === null ? m[1] : (lines[i].trim() === fence ? null : fence); continue; }
    if (fence === null && new RegExp(`^#{1,${level}} `).test(lines[i])) { end = i; break; }
  }
  return lines.slice(start, end).join('\n');
}

function packageRoot(entry) {
  let dir = dirname(entry);
  for (let i = 0; i < 8; i += 1) {
    if (existsSync(join(dir, 'package.json')) && existsSync(join(dir, 'asset-manifest.json'))) return dir;
    dir = dirname(dir);
  }
  return null;
}
/**
 * 随包规范与技能所在的根：安装包内为包根；以源码树构建的入口（cli/dist/index.js，只用于试跑分派函数）
 * 没有包内副本，取 cli 的上一级（仓库根）。
 */
export function assetRoot(pkg) {
  if (existsSync(join(pkg, 'spec', 'test-results.md'))) return pkg;
  const parent = dirname(pkg);
  if (existsSync(join(pkg, 'src')) && existsSync(join(parent, 'spec', 'test-results.md'))) return parent;
  return pkg;
}
function packageAssets(entry) {
  const pkg = packageRoot(entry);
  if (!pkg) throw new Error(`无法从 ${entry} 定位安装包根`);
  return { pkg, assets: assetRoot(pkg) };
}

/** 失败证据：每个夹具提案的 PLAN_APPROVED 与 SPEC_MERGED，以及本用例每次子进程调用的参数与完整输出。 */
export function failureArtifacts(fixtures = CASE_FIXTURES, trace = CASE_TRACE) {
  const lines = [];
  for (const fx of fixtures) {
    for (const name of ['PLAN_APPROVED', 'SPEC_MERGED']) {
      const p = join(fx.root, 'logos', 'changes', fx.slug, name);
      lines.push(`artifact.fixture[${fx.tag}].${name}=${existsSync(p) ? readFileSync(p, 'utf8') : '（不存在）'}`);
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

let DEPLOYED = null;
export const IDENTITY_CASE = 'SMOKE-core-452';

/** 批准版本、全局版本、部署回执与源码候选版本四者必须相等。 */
export function approvedVersionProblem(installed, receipt, source, approved = APPROVED_VERSION) {
  const mismatch = [];
  if (installed !== approved) mismatch.push(`全局 --version=${installed}`);
  if (receipt?.candidate_version !== approved) mismatch.push(`部署回执 candidate_version=${receipt?.candidate_version ?? null}`);
  if (source !== approved) mismatch.push(`源码候选版本=${source}`);
  return mismatch.length > 0 ? `装入的版本不是本次批准的目标版本 ${approved}：${mismatch.join('；')}` : null;
}


const REQ_DELTA = 'deltas/prd/1-product-requirements/core-01-requirements.md';
const proposalText = slug => `# 变更提案：${slug}

## 变更原因
安装态 smoke 夹具。

## 变更类型
需求级

## 变更范围
- 影响的需求文档：core-01-requirements

## 部署影响
- 是否需要部署：否
- 部署原因：无
- 影响环境：无
- 是否涉及数据迁移：否
- 是否需要回滚预案：否
- 是否需要 smoke：否

## 变更概述
概述。

## 复用测试 ID

- UT-S01-01 — 回归覆盖

## 决策澄清

\`\`\`yaml
schema: openlogos/clarification@1
mode: adaptive
status: complete
impacts:
  data: {status: none, reason: fixture}
  compatibility: {status: none, reason: fixture}
  security_privacy: {status: none, reason: fixture}
  public_release: {status: none, reason: fixture}
  external_commitment: {status: none, reason: fixture}
decisions: []
unresolved: []
defaults: []
\`\`\`
`;

const git = (root, args) => expectRun(`git ${args.join(' ')}`, 'git', ['-c', 'user.email=smoke@example.invalid', '-c', 'user.name=smoke', '-c', 'commit.gpgsign=false', ...args], { cwd: root, env: cleanEnv() });
const cliJson = async (entry, cwd, args, expectExit = 0) => {
  const r = await expectRun(`全局 CLI ${args.join(' ')}`, process.execPath, [entry, ...args, '--format', 'json'], {
    cwd, env: cleanEnv({ OPENLOGOS_CODEX_PERSONAL_HOME: join(cwd, '.codex-home') }), expectExit,
  });
  const lastJson = text => { const line = text.split('\n').reverse().find(l => l.trim().startsWith('{')); try { return line ? JSON.parse(line) : null; } catch { return null; } };
  return { ...r, data: lastJson(r.stdout)?.data ?? null, error: lastJson(r.stderr)?.error ?? null };
};
const markerOf = (root, slug, name) => join(root, 'logos', 'changes', slug, name);
/** 时间判定复用被测安装包自身的严格解析与全精度比较（dist/lib/timestamp.js），不另写一份宽松解析。 */
async function timestampLib(entry) {
  const { pkg } = packageAssets(entry);
  return import(pathToFileURL(join(pkg, 'dist/lib/timestamp.js')).href);
}
/**
 * 时间线判定：values 逐个须为合法时间（日历字段、时区都校验），可选 floorMs 为第一个值的毫秒下限（外部起点 t0 / t1），
 * 相邻两值按全精度（含亚毫秒）不得逆序；相等合法。返回问题描述或 null。
 */
export function timelineProblem(lib, labels, values, floorMs = null) {
  const parts = [];
  for (let i = 0; i < values.length; i += 1) {
    const p = typeof values[i] === 'string' ? lib.parseStrictTimestampParts(values[i]) : null;
    if (!p) return `${labels[i]} 不是合法的带时区 ISO 8601 时间：${JSON.stringify(values[i] ?? null)}`;
    parts.push(p);
  }
  if (floorMs !== null && parts[0].ms < floorMs) return `${labels[0]}=${values[0]} 早于外部起点 ${new Date(floorMs).toISOString()}`;
  for (let i = 0; i + 1 < parts.length; i += 1) {
    if (lib.compareStrictTimestamps(parts[i], parts[i + 1]) > 0) return `${labels[i]}=${values[i]} 晚于 ${labels[i + 1]}=${values[i + 1]}`;
  }
  return null;
}

/**
 * 一次性 git 项目（夹具准备第 1～7 步）：全局 init → 直接把 lifecycle 设为 launched（不执行 launch）→ 建测试规格登记 UT-S01-01
 * → 初始提交 → 全局 change 建提案（proposal 含「## 复用测试 ID」）。kind=delta 为甲（fmt-a，停在 ready-to-delta），
 * kind=nodelta 为乙（fmt-b，只有空 [code]，预置 PLAN_APPROVED 为 {}）。
 */
async function fixtureProject(entry, kind) {
  const slug = kind === 'delta' ? 'fmt-a' : 'fmt-b';
  const tag = kind === 'delta' ? 'a' : 'b';
  const root = tempDir(tag);
  CASE_FIXTURES.push({ tag, root, slug });
  await cli(entry, root, ['init', `fmt-${tag}`, '--locale', 'zh', '--ai-tool', 'claude-code']);
  const yamlPath = join(root, 'logos', 'logos-project.yaml');
  writeFileSync(yamlPath, readFileSync(yamlPath, 'utf8').replace(/lifecycle:\s*\S+/, 'lifecycle: launched'));
  put(root, 'logos/resources/test/core-S01-test-cases.md',
    '# S01 测试用例\n\n## 一、判据\n\n| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |\n|---|---|---|---|---|---|\n| UT-S01-01 | demo | demo | 无 | 无 | 通过 |\n');
  await git(root, ['init', '-q']);
  await git(root, ['add', '-A']);
  await git(root, ['commit', '-qm', 'init']);
  await cli(entry, root, ['change', slug]);
  const dir = `logos/changes/${slug}`;
  put(root, `${dir}/proposal.md`, proposalText(slug));
  if (kind === 'delta') {
    put(root, `${dir}/tasks.md`, `# 任务\n\n## [delta] 规格变更\n- [ ] 产出 \`${REQ_DELTA}\` — 新增需求\n\n## [code] 代码实现\n`);
  } else {
    put(root, `${dir}/tasks.md`, '# 任务\n\n## [code] 代码实现\n');
    put(root, `${dir}/PLAN_APPROVED`, '{}\n');
  }
  return { root, slug, dir };
}

export const CASES = {
  'SMOKE-core-452': async (entry) => {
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
    const { pkg, assets } = packageAssets(entry);
    const manifest = JSON.parse(readFileSync(join(pkg, 'asset-manifest.json'), 'utf8'));
    const lib = await import(pathToFileURL(join(pkg, 'dist/lib/asset-manifest.js')).href);
    const verdict = assetManifestVerdict(lib.validateAssetManifest, manifest, pkg);
    evidence.push(...verdict.evidence);
    if (!verdict.ok) problems.push(verdict.problem);
    const required = [
      ['spec/flow-spec.md', '## plan 门放行写入的 `PLAN_APPROVED` 内容（layered-decl-fail-and-flow-timeline）', '写入方内容约定'],
      ['spec/cli-json-output.md', '### SPEC_MERGED 结构（结构化事实源）', 'started_at'],
    ];
    for (const [rel, heading, needle] of required) {
      const p = join(assets, rel);
      const section = existsSync(p) ? sectionOf(readFileSync(p, 'utf8'), heading) : null;
      const present = section !== null && section.includes(needle);
      evidence.push(`${rel}.section_has_${needle}=${present}`);
      if (!present) problems.push(`全局包内 ${rel} 的「${heading.replace(/^#+ /, '')}」一节缺「${needle}」`);
    }
    check(problems.length === 0, problems.join('；'), evidence);
    return { detail: `安装态版本 ${version} 与回执、源码候选一致；随包规范含 PLAN_APPROVED 写入方内容约定与 SPEC_MERGED.started_at`, evidence };
  },

  'SMOKE-core-453': async (entry) => {
    const evidence = [];
    const ts = await timestampLib(entry);
    // 甲：next --auto 写 approved_at → 产出 delta → merge 写 started_at → 重跑 already-merged
    const a = await fixtureProject(entry, 'delta');
    const t0 = Date.now();
    const n1 = await cliJson(entry, a.root, ['next', '--auto']);
    evidence.push(`a.step1.proposal_step=${n1.data?.proposal_step ?? null}`);
    check(n1.data?.proposal_step === 'delta-writing', `next --auto 后应派生 delta-writing，实际 ${JSON.stringify(n1.data?.proposal_step ?? null)}`, evidence);
    const planText = readFileSync(markerOf(a.root, a.slug, 'PLAN_APPROVED'), 'utf8');
    evidence.push(`a.PLAN_APPROVED=${planText.trim()}`);
    let plan = null;
    try { plan = JSON.parse(planText); } catch { /* 下方判定 */ }
    const planProblem = timelineProblem(ts, ['PLAN_APPROVED.approved_at'], [plan?.approved_at], t0);
    check(planText.trim().split('\n').length === 1 && plan?.schema === 'openlogos/plan-approved@1' && planProblem === null,
      `PLAN_APPROVED 应为一行 JSON，schema 为 openlogos/plan-approved@1，approved_at 为带时区的 ISO 8601 且不早于 t0${planProblem ? `：${planProblem}` : ''}`, evidence);
    put(a.root, `${a.dir}/${REQ_DELTA}`, '## ADDED — 二、新增需求\n\n新增内容。\n');
    const tasksPath = join(a.root, a.dir, 'tasks.md');
    writeFileSync(tasksPath, readFileSync(tasksPath, 'utf8').replace('- [ ]', '- [x]'));
    const m2 = await cliJson(entry, a.root, ['merge', a.slug]);
    check(m2.data?.result === 'merged', `甲首次合并应为 merged，实际 ${JSON.stringify(m2.data?.result ?? m2.error)}`, evidence);
    const recA = JSON.parse(readFileSync(markerOf(a.root, a.slug, 'SPEC_MERGED'), 'utf8'));
    evidence.push(`a.SPEC_MERGED.type=${recA.type}`, `a.started_at=${recA.started_at}`, `a.completed_at=${recA.completed_at}`);
    const aProblem = timelineProblem(ts, ['approved_at', 'started_at', 'completed_at'], [plan?.approved_at, recA.started_at, recA.completed_at]);
    check(recA.type === 'merge_complete' && aProblem === null,
      `甲的 SPEC_MERGED 应为 merge_complete，且 approved_at ≤ started_at ≤ completed_at${aProblem ? `：${aProblem}` : ''}`, evidence);
    const bytes = readFileSync(markerOf(a.root, a.slug, 'SPEC_MERGED'));
    const m3 = await cliJson(entry, a.root, ['merge', a.slug]);
    check(m3.data?.result === 'already-merged', `甲重跑应为 already-merged，实际 ${JSON.stringify(m3.data?.result ?? m3.error)}`, evidence);
    check(readFileSync(markerOf(a.root, a.slug, 'SPEC_MERGED')).equals(bytes), '甲重跑后 SPEC_MERGED 字节应不变', evidence);
    // 乙：无 delta 首次合并写 started_at
    const b = await fixtureProject(entry, 'nodelta');
    const t1 = Date.now();
    const m4 = await cliJson(entry, b.root, ['merge', b.slug]);
    check(m4.data?.result === 'merged', `乙首次合并应为 merged，实际 ${JSON.stringify(m4.data?.result ?? m4.error)}`, evidence);
    const recB = JSON.parse(readFileSync(markerOf(b.root, b.slug, 'SPEC_MERGED'), 'utf8'));
    evidence.push(`b.SPEC_MERGED.type=${recB.type}`, `b.targets=${JSON.stringify(recB.merge_baseline?.targets ?? null)}`, `b.started_at=${recB.started_at}`, `b.completed_at=${recB.completed_at}`);
    const bProblem = timelineProblem(ts, ['started_at', 'completed_at'], [recB.started_at, recB.completed_at], t1);
    check(recB.type === 'merge_complete' && Array.isArray(recB.merge_baseline?.targets) && recB.merge_baseline.targets.length === 0
      && bProblem === null,
    `乙的 SPEC_MERGED 应为 merge_complete、merge_baseline.targets 为 []，且 t1 ≤ started_at ≤ completed_at${bProblem ? `：${bProblem}` : ''}`, evidence);
    return { detail: '全局 CLI：next --auto 首次批准写 approved_at；有 delta 与无 delta 的首次合并都写 started_at（不早于批准时间、不晚于完成时间），重跑 already-merged 不改写', evidence };
  },
};

export const FMT_SMOKE_IDS = Object.keys(CASES);

/**
 * 全局入口解析（F3）：npm prefix -g 与入口查找经本 runner 的受限执行器（独立进程组、每次 CHILD_TIMEOUT_MS、超时 SIGKILL 判失败、
 * 命令轨迹入证据）执行，再把结果交给既有 resolveGlobalEntry 做同一套身份检查（包目录、链接、入口位置）。
 * Windows 上启动脚本与入口 --version 的比对在 resolveGlobalEntry 内同步执行，同样限 timeoutMs、超时 SIGKILL 并记入命令轨迹。
 * commands 仅测试注入：{ prefix: [cmd, args], which: [cmd, args] }。
 */
export async function resolveEntryBounded({ commands = {}, timeoutMs = CHILD_TIMEOUT_MS } = {}) {
  const trace = [];
  const probe = async (label, [cmd, args]) => {
    const r = await runChild(cmd, args, { cwd: repoRoot, env: cleanEnv(), timeoutMs });
    trace.push({ label, args: [cmd, ...args], status: r.status ?? null, signal: r.signal ?? null, timedOut: r.timedOut === true, stdout: r.stdout || '', stderr: r.stderr || '' });
    if (r.timedOut) throw new Error(`${label} 超过 ${timeoutMs / 1000} 秒未返回，已强制终止其进程组，判失败、不重试`);
    if (r.error) throw new Error(`${label} 启动失败：${r.error.message}`);
    if (r.signal) throw new Error(`${label} 被信号 ${r.signal} 终止`);
    return r;
  };
  const evidence = () => trace.map((c, i) => `artifact.entry_probe[${i}]=${JSON.stringify(c)}`);
  const prefixCmd = commands.prefix ?? (process.platform === 'win32'
    ? [process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm', 'prefix', '-g']] : ['npm', ['prefix', '-g']]);
  const whichCmd = commands.which ?? ['/bin/sh', ['-c', 'command -v openlogos']];
  let prefix; let which = null;
  try {
    const p = await probe('npm prefix -g', prefixCmd);
    if (p.status !== 0 || !p.stdout.trim()) throw new Error(`npm prefix -g 退出码 ${p.status}：${(p.stderr || '').slice(0, 200)}`);
    prefix = p.stdout.trim();
    if (process.platform !== 'win32' || commands.which) {
      const w = await probe('command -v openlogos', whichCmd);
      which = w.status === 0 ? (w.stdout.split(/\r?\n/).find(line => line.trim()) ?? '').trim() || null : null;
    }
  } catch (e) {
    return { problem: `全局入口探测失败：${e instanceof Error ? e.message : String(e)}`, evidence: evidence() };
  }
  const boundedSync = (cmd, args) => {
    const r = spawnSync(cmd, args, { cwd: repoRoot, env: cleanEnv(), encoding: 'utf8', timeout: timeoutMs, killSignal: 'SIGKILL' });
    trace.push({ label: `${cmd} ${args.join(' ')}`, args: [cmd, ...args], status: r.status ?? null, signal: r.signal ?? null, timedOut: r.error?.code === 'ETIMEDOUT', stdout: r.stdout || '', stderr: r.stderr || '' });
    if (r.error || r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} 失败：${r.error?.message ?? `退出码 ${r.status}`}`);
    return r.stdout.trim();
  };
  const resolved = resolveGlobalEntry({
    prefix: () => prefix,
    which: () => which,
    entryVersion: entry => boundedSync(process.execPath, [entry, '--version']),
    shimVersion: layout => { const { command, args } = entryCommand(layout, ['--version']); return boundedSync(command, args); },
  });
  return resolved.problem ? { ...resolved, evidence: evidence() } : resolved;
}

/** 逐例分派。身份用例（SMOKE-core-452）是其余用例的前置条件：它失败时其余用例不执行，各写一条失败记录。 */
export async function dispatchCases(entry, deployed, cases = CASES, ids = OWNED) {
  DEPLOYED = deployed;
  const out = new Map();
  const runOne = async id => {
    const started = Date.now();
    CASE_TRACE.length = 0;
    CASE_FIXTURES.length = 0;
    try {
      const r = await cases[id](entry);
      out.set(id, { status: r.skip ? 'skip' : 'pass', executed: true, detail: r.detail, evidence: [`entry=${entry}`, ...r.evidence], duration_ms: Date.now() - started });
    } catch (error) {
      let artifacts = [];
      try { artifacts = failureArtifacts(); } catch (e) { artifacts = [`artifact.error=${e instanceof Error ? e.message : String(e)}`]; }
      out.set(id, { status: 'fail', executed: true, detail: error instanceof Error ? error.message : String(error), evidence: [`entry=${entry}`, ...(error?.evidence ?? []), ...artifacts], duration_ms: Date.now() - started });
    } finally {
      cleanupScopes();
    }
  };
  if (ids.includes(IDENTITY_CASE)) await runOne(IDENTITY_CASE);
  const identity = out.get(IDENTITY_CASE);
  for (const id of ids) {
    if (id === IDENTITY_CASE) continue;
    if (identity && identity.status !== 'pass') {
      out.set(id, { status: 'fail', executed: false, detail: `安装态身份校验（${IDENTITY_CASE}）失败，本用例未执行：${identity.detail}`, evidence: [`entry=${entry}`, `blocked_by=${IDENTITY_CASE}`], duration_ms: 0 });
      continue;
    }
    await runOne(id);
  }
  return out;
}

/**
 * 结果行：只有实际进入用例执行的行（row.executed === true，且不是 skip）才声明 target_environment；
 * 被身份用例阻断、部署回执不符、入口无法定位等前置失败的行记 fail 但不声明（规格「执行边界」）。
 */
export function ledgerRecord(id, row, timestamp, targetEnv = TARGET_ENV ?? DEPLOY_ENV) {
  const record = { id, status: row.status, timestamp, duration_ms: row.duration_ms, environment: ENVIRONMENT };
  if (row.status !== 'skip' && row.executed === true) record.target_environment = targetEnv;
  record.detail = row.detail;
  record.evidence = row.evidence;
  return record;
}

const results = new Map();
function flush() {
  mkdirSync(dirname(resultPath), { recursive: true });
  const fd = nodeFs.openSync(resultPath, 'a');
  const timestamp = new Date().toISOString();
  try {
    for (const id of OWNED) {
      const row = results.get(id) ?? { status: 'fail', executed: false, detail: '用例未执行到', evidence: [], duration_ms: 0 };
      writeAll(nodeFs, fd, `${JSON.stringify(ledgerRecord(id, row, timestamp))}\n`);
    }
  } finally {
    nodeFs.closeSync(fd);
  }
}

async function main() {
  // ① 目标环境优先
  if (TARGET_ENV && TARGET_ENV !== DEPLOY_ENV) {
    recordSmokeNotApplicable(OWNED, { reason: 'env-not-test', missing: [`OPENLOGOS_SMOKE_ENV=${DEPLOY_ENV}`], environment: ENVIRONMENT, repoRoot });
    console.log(`0.16.44 安装态 smoke 不适用于环境 ${TARGET_ENV}，已写显式 skip`);
    process.exit(0);
  }
  // ② 适用窗口
  if (activeChange() !== SLUG && process.env.OPENLOGOS_FMT_SMOKE !== '1') {
    exitNotApplicable(OWNED, {
      reason: `非本案安装态验收窗口：需活跃变更 ${SLUG} 或 OPENLOGOS_FMT_SMOKE=1`,
      missing: ['active-change', 'OPENLOGOS_FMT_SMOKE'], environment: ENVIRONMENT, repoRoot,
    });
  }
  // ③ 部署前置
  const deployed = deployedCandidate(repoRoot);
  if (deployed.missing) exitNotApplicable(OWNED, { reason: deployed.missing, missing: ['deployment-record'], environment: ENVIRONMENT, repoRoot });
  let entry = null;
  try {
    if (deployed.problem) {
      for (const id of OWNED) results.set(id, { status: 'fail', executed: false, detail: deployed.problem, evidence: [], duration_ms: 0 });
    } else {
      DEPLOYED = deployed.receipt;
      const resolved = await resolveEntryBounded();
      if (resolved.problem) {
        for (const id of OWNED) results.set(id, { status: 'fail', executed: false, detail: resolved.problem, evidence: resolved.evidence ?? [], duration_ms: 0 });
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
