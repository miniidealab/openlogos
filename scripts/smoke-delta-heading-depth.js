#!/usr/bin/env node
/**
 * SMOKE-core-462～SMOKE-core-463：0.16.49 正文标题重定位越界的**安装态**取证（提案 delta-heading-depth-guidance，Team #35、#36）。
 * 规格：logos/resources/test/smoke/core-smoke-test-cases.md「OpenLogos 0.16.49 正文标题重定位越界安装态 smoke（SMOKE-core-462～463）」；
 * 部署：core-01-deployment-plan.md「OpenLogos 0.16.49 本机测试环境发布（delta-heading-depth-guidance）」。
 *
 *   - SMOKE-core-462：安装态版本、制品身份与随包 change-writer 技能（随包清单校验；包内 skills/change-writer/SKILL.md 与 SKILL.en.md
 *     与部署 ref 的同名文件逐字节一致；新小节在场；canonical 输出模板围栏首个标题为 `## 场景目标` 且无 H1）。
 *   - SMOKE-core-463：全局 CLI 对 #35 原例报 delta_heading_too_deep 而不崩溃，merge 拒绝且不写规格与 SPEC_MERGED，
 *     改用整文件封装后 change-lint 以 exit 0、pass=true 受理。
 *
 * 入口判断次序、部署身份核验（回执 ref 与账本 ref_requested 一致）、受限执行器（独立进程组、每次限时、超时 SIGKILL 判失败、
 * 命令轨迹入证据）、全局入口受限探测、失败证据在清理前写入，以及「只有实际执行的结果行声明 target_environment」
 * 沿用 0.16.48 runner（scripts/smoke-cursor-heredoc-redirect.js）。
 * 全部写入只在一次性目录内，结束即删除；对全局安装态只读。环境变量一律使用 OPENLOGOS_DHD_ 前缀。
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as nodeFs from 'node:fs';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { exitNotApplicable, recordSmokeNotApplicable } from './lib/smoke-not-applicable.mjs';
import { assetManifestVerdict, candidateVersion, installedVersionProblem, receiptEntryProblem, writeAll } from './smoke-runner-discovery.js';
import { resolveGlobalEntry } from './smoke-verify-git-local-only.js';
import { entryCommand } from './lib/public-release-checks.mjs';

export const SLUG = 'delta-heading-depth-guidance';
/** 本次批准的目标版本：装入其他版本号时不算达成。 */
export const APPROVED_VERSION = '0.16.49';
export const OWNED = ['SMOKE-core-462', 'SMOKE-core-463'];
const ENVIRONMENT = 'local-global-temp-project';
const DEPLOY_LEDGER = 'logos/.openlogos-runtime/deployments.jsonl';
const DEPLOY_RECEIPT = 'logos/.openlogos-runtime/local-install/last-deploy.json';
const DEPLOY_ENV = 'test';
const CHILD_TIMEOUT_MS = (() => {
  const v = Number(process.env.OPENLOGOS_DHD_SMOKE_CHILD_TIMEOUT_MS);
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
  // 部署请求提交以账本为准（code-r1 F5）：回执的提交身份必须与账本记录的 ref_requested 相同，SMOKE-core-462 用账本值比对字节
  const requested = typeof last.ref_requested === 'string' && last.ref_requested !== '' ? last.ref_requested : null;
  if (requested === null) mismatch.push(`账本记录（deploy_id ${last.deploy_id}）缺少 ref_requested`);
  else if (receipt.ref !== requested) mismatch.push(`回执 ref=${receipt.ref ?? null}，账本 ref_requested=${requested}`);
  if (mismatch.length > 0) return { problem: `本次成功部署回执与候选不符：${mismatch.join('；')}` };
  return { receipt: { ...receipt, ledger_ref_requested: requested } };
}

const scopes = [];
const CASE_TRACE = [];
const CASE_FIXTURES = [];
const tempDir = tag => { const d = realpathSync(mkdtempSync(join(tmpdir(), `openlogos-smoke-dhd-${tag}-`))); scopes.push(d); return d; };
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
    if (key === 'OPENLOGOS_SMOKE_RESULT_PATH' || key === 'OPENLOGOS_SMOKE_ENV' || key === 'OPENLOGOS_SMOKE_MODULE' || key.startsWith('OPENLOGOS_DHD_')) delete env[key];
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
  CASE_TRACE.push({ label, args, input: input || null, status: r.status ?? null, signal: r.signal ?? null, timedOut: r.timedOut === true, stdout: r.stdout || '', stderr: r.stderr || '' });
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

export const PACKAGE_NAME = '@miniidealab/openlogos';

/** 包根：自入口向上第一个同时含 package.json 与 asset-manifest.json 的目录（不校验包名，由 packageAssets 校验）。 */
function packageRoot(entry) {
  let dir = dirname(entry);
  for (let i = 0; i < 8; i += 1) {
    if (existsSync(join(dir, 'package.json')) && existsSync(join(dir, 'asset-manifest.json'))) return dir;
    dir = dirname(dir);
  }
  return null;
}

/** 包元数据的名字必须是 @miniidealab/openlogos（code-r1 F2）；不符或不可读时返回问题描述。 */
export function packageNameProblem(pkg) {
  let name = null;
  try { name = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8')).name ?? null; } catch (e) {
    return `包根 ${pkg} 的 package.json 无法解析：${e instanceof Error ? e.message : String(e)}`;
  }
  return name === PACKAGE_NAME ? null : `包根 ${pkg} 的 package.json name=${JSON.stringify(name)}，应为 ${PACKAGE_NAME}`;
}
/**
 * 随包技能所在的根：一律为安装包根（SMOKE-core-462 第③步只认包内取证，code-r1 F2）。
 * 以源码树构建的入口试跑时，包根（cli/）内没有技能副本，由试跑入口经 setTrialAssetRoot 单独注入仓库根；正式 smoke 不注入。
 */
let TRIAL_ASSET_ROOT = null;
export function setTrialAssetRoot(dir) { TRIAL_ASSET_ROOT = dir; }
function packageAssets(entry) {
  const pkg = packageRoot(entry);
  if (!pkg) throw new Error(`无法从 ${entry} 定位安装包根（含 package.json 与 asset-manifest.json 的目录）`);
  const nameProblem = packageNameProblem(pkg);
  if (nameProblem) throw new Error(nameProblem);
  return { pkg, assets: TRIAL_ASSET_ROOT ?? pkg };
}

/**
 * 失败证据（在清理一次性夹具之前生成）：夹具登记的文件副本（如一次性提案的 proposal.md、tasks.md 与 delta），以及本用例每次子进程调用的
 * 参数、stdin 输入与完整输出。
 */
export function failureArtifacts(fixtures = CASE_FIXTURES, trace = CASE_TRACE) {
  const lines = [];
  for (const fx of fixtures) {
    for (const rel of fx.files ?? []) {
      const p = join(fx.root, rel);
      lines.push(`artifact.fixture[${fx.tag}].${rel}=${existsSync(p) ? readFileSync(p, 'utf8') : '（不存在）'}`);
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

let DEPLOYED = null;
export const IDENTITY_CASE = 'SMOKE-core-462';

/** 批准版本、全局版本、部署回执与源码候选版本四者必须相等。 */
export function approvedVersionProblem(installed, receipt, source, approved = APPROVED_VERSION) {
  const mismatch = [];
  if (installed !== approved) mismatch.push(`全局 --version=${installed}`);
  if (receipt?.candidate_version !== approved) mismatch.push(`部署回执 candidate_version=${receipt?.candidate_version ?? null}`);
  if (source !== approved) mismatch.push(`源码候选版本=${source}`);
  return mismatch.length > 0 ? `装入的版本不是本次批准的目标版本 ${approved}：${mismatch.join('；')}` : null;
}


const SHA = buf => createHash('sha256').update(buf).digest('hex');
const git = (root, args) => expectRun(`git ${args.join(' ')}`, 'git', ['-c', 'user.email=smoke@example.invalid', '-c', 'user.name=smoke', '-c', 'commit.gpgsign=false', ...args], { cwd: root, env: cleanEnv() });

const CHANGE = 'dhd-demo';
const CODE = 'delta_heading_too_deep';
const NEW_TARGET = 'logos/resources/prd/1-product-requirements/core-02-new.md';
const NEW_DELTA = 'deltas/prd/1-product-requirements/core-02-new.md';
/** #35 原例：新建文档只有一个顶层 ADDED 段，正文 `#` 加 `#####`。 */
const ISSUE35_BODY = '# 某需求文档\n\n需求概述。\n\n##### 正常：登录成功\n\n用户输入正确密码后进入首页。\n';
export const ISSUE35_DELTA = `## ADDED — 某需求文档\n\n${ISSUE35_BODY}`;
export const WHOLE_FILE_DELTA = `## ADDED — ${NEW_TARGET}（新文件，整文件）\n${ISSUE35_BODY}`;
const SKILL_ZH = 'skills/change-writer/SKILL.md';
const SKILL_EN = 'skills/change-writer/SKILL.en.md';
const ZH_SECTION = '#### 正文标题层级与新建整篇文档（delta-heading-depth-guidance）';
const EN_SECTION = '#### Body heading levels and new whole documents (delta-heading-depth-guidance)';
const TEMPLATE_SECTION = '### canonical 输出模板';

/** canonical 输出模板一节的模板围栏内的 ATX 标题行；找不到围栏返回 null。 */
export function templateFenceHeadings(skillText) {
  const section = sectionOf(skillText, TEMPLATE_SECTION);
  if (section === null) return null;
  const fence = /````markdown\n([\s\S]*?)\n````/.exec(section);
  if (!fence) return null;
  return fence[1].split('\n').filter(line => /^#{1,6} /.test(line));
}

/** 一次性提案的最小可通过形态（change-lint exit 0、pass=true）。 */
export const MIN_PROPOSAL = [
  '# 变更提案：dhd-demo', '', '> module: core', '',
  '## 变更原因', '安装态 smoke 夹具。', '',
  '## 变更类型', '需求级（只新建一份需求文档，不涉及代码）', '',
  '## 变更范围', '- 新建需求文档 core-02-new.md', '',
  '## 部署影响',
  '- 是否需要部署：否', '- 部署原因：安装态 smoke 夹具不部署', '- 影响环境：无',
  '- 是否涉及数据迁移：否', '- 是否需要回滚预案：否', '- 是否需要 smoke：否', '',
  '## 决策澄清', '', '```yaml',
  'schema: openlogos/clarification@1', 'mode: adaptive', 'status: complete', 'impacts:',
  '  data:', '    status: none', '    reason: 夹具不涉及数据影响',
  '  compatibility:', '    status: none', '    reason: 夹具不涉及兼容性影响',
  '  security_privacy:', '    status: none', '    reason: 夹具不涉及安全或隐私影响',
  '  public_release:', '    status: none', '    reason: 夹具不涉及公开发布',
  '  external_commitment:', '    status: none', '    reason: 夹具不涉及外部承诺',
  'decisions: []', 'unresolved: []', 'defaults: []', '```', '',
  '## 验收标准', '- 自动验收环境要求：无', '- 平台限定用例：无', '- 需要人参与的验收：无', '',
  '## 受影响场景', '', '```yaml', 'schema: openlogos/affected-scenarios@1', 'assessment: assessed',
  'shared_change: false', 'scenarios: []', '```', '',
  '## 变更概述', '安装态 smoke 夹具：新建一份需求文档。', '',
].join('\n');
const tasksWith = items => ['# 实现任务', '', '## [delta] 规格变更', '', ...items, ''].join('\n');

/** stderr 是否含未捕获异常堆栈（`    at fn (file:line)` 行）。 */
const hasStack = text => /^\s+at .+\(.+:\d+:\d+\)$/m.test(text) || /^\s+at .+:\d+:\d+$/m.test(text);

export const CASES = {
  'SMOKE-core-462': async (entry) => {
    const evidence = [`entry_realpath=${entry}`];
    const problems = [];
    const scratch = tempDir('ver');
    const version = (await cli(entry, scratch, ['--version'])).stdout.trim();
    let source = null;
    try { source = candidateVersion(repoRoot); } catch { /* 下方判定 */ }
    evidence.push(`approved=${APPROVED_VERSION}`, `version=${version}`, `source_candidate=${source}`, `receipt_candidate=${DEPLOYED.candidate_version}`, `deploy_id=${DEPLOYED.deploy_id}`, `receipt_ref=${DEPLOYED.ref}`, `ledger_ref_requested=${DEPLOYED.ledger_ref_requested}`);
    const ap = approvedVersionProblem(version, DEPLOYED, source);
    if (ap) problems.push(ap);
    const vp = installedVersionProblem(version, DEPLOYED);
    if (vp) problems.push(vp);
    const ep = receiptEntryProblem(DEPLOYED, entry);
    if (ep) problems.push(ep);
    // ② 包根须为 @miniidealab/openlogos（code-r1 F2）；不符即判失败，不再读取该目录下的清单与技能
    let located;
    try { located = packageAssets(entry); } catch (e) {
      problems.push(e instanceof Error ? e.message : String(e));
      check(false, problems.join('；'), evidence);
    }
    const { pkg, assets } = located;
    evidence.push(`package_root=${pkg}`, `package_name=${PACKAGE_NAME}`, `asset_root=${assets}`);
    const manifest = JSON.parse(readFileSync(join(pkg, 'asset-manifest.json'), 'utf8'));
    const lib = await import(pathToFileURL(join(pkg, 'dist/lib/asset-manifest.js')).href);
    const verdict = assetManifestVerdict(lib.validateAssetManifest, manifest, pkg);
    evidence.push(...verdict.evidence);
    if (!verdict.ok) problems.push(verdict.problem);
    // ③ 随包技能与部署账本记录的请求提交（ref_requested）同名文件逐字节一致
    const requested = DEPLOYED.ledger_ref_requested;
    const texts = {};
    if (typeof requested !== 'string' || requested === '' || DEPLOYED.ref !== requested) {
      problems.push(`部署账本的请求提交与回执不一致或缺失（账本 ref_requested=${requested ?? null}，回执 ref=${DEPLOYED.ref ?? null}），无法确认制品来自获验的请求提交`);
    } else {
      for (const rel of [SKILL_ZH, SKILL_EN]) {
        const packagedPath = join(assets, rel);
        if (!existsSync(packagedPath)) { problems.push(`全局包内缺少 ${rel}`); continue; }
        const atRef = await expectRun(`git show ${requested}:${rel}`, 'git', ['show', `${requested}:${rel}`], { cwd: repoRoot, env: cleanEnv() });
        const packagedBytes = readFileSync(packagedPath);
        const refBytes = Buffer.from(atRef.stdout, 'utf8');
        evidence.push(`${rel}.packaged.sha256=${SHA(packagedBytes)}`, `${rel}.ref.sha256=${SHA(refBytes)}`);
        if (!packagedBytes.equals(refBytes)) problems.push(`全局包内 ${rel} 与部署请求提交 ${requested} 的同名文件不一致`);
        texts[rel] = packagedBytes.toString('utf8');
      }
    }
    if (texts[SKILL_ZH] !== undefined) {
      const zhOk = texts[SKILL_ZH].split('\n').includes(ZH_SECTION);
      evidence.push(`zh.section_found=${zhOk}`);
      if (!zhOk) problems.push(`包内中文技能缺「${ZH_SECTION.slice(5)}」一节`);
      // ④ canonical 输出模板围栏首个标题为 `## 场景目标`，围栏内没有 H1
      const headings = templateFenceHeadings(texts[SKILL_ZH]);
      evidence.push(`template.headings=${JSON.stringify(headings)}`);
      if (headings === null) problems.push('包内中文技能缺「canonical 输出模板」一节的模板围栏');
      else if (headings[0] !== '## 场景目标' || headings.some(h => /^# /.test(h))) {
        problems.push(`模板围栏首个标题应为「## 场景目标」且没有 H1，实际首个为「${headings[0] ?? '（无）'}」`);
      }
    }
    if (texts[SKILL_EN] !== undefined) {
      const enOk = texts[SKILL_EN].split('\n').includes(EN_SECTION);
      evidence.push(`en.section_found=${enOk}`);
      if (!enOk) problems.push(`包内英文技能缺「${EN_SECTION.slice(5)}」一节`);
    }
    check(problems.length === 0, problems.join('；'), evidence);
    return { detail: `安装态版本 ${version} 与回执、源码候选一致；随包清单校验通过；随包 change-writer 中英文技能与部署提交一致，含新小节，S39 模板不再重复 ADDED 标题`, evidence };
  },

  'SMOKE-core-463': async (entry) => {
    const evidence = [];
    const root = tempDir('proj');
    const proposalDir = join(root, 'logos', 'changes', CHANGE);
    CASE_FIXTURES.push({ tag: 'proj', root, files: [`logos/changes/${CHANGE}/proposal.md`, `logos/changes/${CHANGE}/tasks.md`, `logos/changes/${CHANGE}/${NEW_DELTA}`] });
    await cli(entry, root, ['init', 'dhd', '--locale', 'zh']);
    const yamlPath = join(root, 'logos', 'logos-project.yaml');
    writeFileSync(yamlPath, readFileSync(yamlPath, 'utf8').replace(/lifecycle:\s*["']?initial["']?/g, 'lifecycle: launched'));
    await git(root, ['init', '-q']);
    await git(root, ['add', '-A']);
    await git(root, ['commit', '-qm', 'init']);
    await cli(entry, root, ['change', CHANGE]);
    // 夹具：最小可通过形态并先自检（delta-r1 F3）
    writeFileSync(join(proposalDir, 'proposal.md'), MIN_PROPOSAL);
    writeFileSync(join(proposalDir, 'tasks.md'), tasksWith(['- [ ] 夹具不产出 delta。']));
    const lintArgs = ['change-lint', '--slug', CHANGE, '--format', 'json'];
    const pre = await expectRun('夹具自检 change-lint', process.execPath, [entry, ...lintArgs], { cwd: root, env: cleanEnv(), expectExit: [0, 2] });
    let preEnv = null;
    try { preEnv = JSON.parse(pre.stdout); } catch { /* 下方判定 */ }
    evidence.push(`selfcheck.status=${pre.status}`, `selfcheck.pass=${preEnv?.data?.pass}`);
    check(pre.status === 0 && preEnv?.data?.pass === true, `夹具问题：写入越界 delta 之前 change-lint 应 exit 0、pass=true，实际 exit ${pre.status}：${pre.stdout.slice(-400)}`, evidence);
    // 写入 #35 原例
    put(proposalDir, NEW_DELTA, ISSUE35_DELTA);
    writeFileSync(join(proposalDir, 'tasks.md'), tasksWith([`- [ ] 产出 delta 到 \`${NEW_DELTA}\`。`]));
    // ① change-lint：exit 2、success envelope、含 delta_heading_too_deep、无未捕获异常堆栈
    const l1 = await expectRun('change-lint（越界）', process.execPath, [entry, ...lintArgs], { cwd: root, env: cleanEnv(), expectExit: [0, 1, 2] });
    let env1 = null;
    try { env1 = JSON.parse(l1.stdout); } catch { /* 下方判定 */ }
    const hits = (env1?.data?.violations ?? []).filter(v => v.code === CODE);
    evidence.push(`lint1.status=${l1.status}`, `lint1.hits=${JSON.stringify(hits)}`, `lint1.stack=${hasStack(l1.stderr)}`);
    check(l1.status === 2, `① change-lint 应 exit 2（检查完成有违规），实际 ${l1.status}：${l1.stderr.slice(-400)}`, evidence);
    check(env1 !== null && env1.command === 'change-lint' && Array.isArray(env1.data?.violations), '① stdout 应可解析为 change-lint 的 success envelope', evidence);
    check(hits.length === 1 && hits[0].path === `logos/changes/${CHANGE}/${NEW_DELTA}`, `① violations 应含一条指向该 delta 的 ${CODE}`, evidence);
    check(!hasStack(l1.stderr), '① stderr 不应含未捕获异常堆栈', evidence);
    // ② merge：exit 1、MERGE_ADMISSION_REJECTED，目标不存在、无 SPEC_MERGED
    const m = await expectRun('merge（越界）', process.execPath, [entry, 'merge', CHANGE, '--format', 'json'], { cwd: root, env: cleanEnv(), expectExit: [0, 1, 2] });
    const targetExists = existsSync(join(root, ...NEW_TARGET.split('/')));
    const merged = existsSync(join(proposalDir, 'SPEC_MERGED'));
    evidence.push(`merge.status=${m.status}`, `merge.target_exists=${targetExists}`, `merge.spec_merged=${merged}`);
    check(m.status === 1, `② merge 应 exit 1，实际 ${m.status}`, evidence);
    check(m.stderr.includes(`[${CODE}]`) && m.stderr.includes('MERGE_ADMISSION_REJECTED'), `② merge 的 stderr 应含 [${CODE}] 与 MERGE_ADMISSION_REJECTED`, evidence);
    check(!targetExists && !merged, '② merge 拒绝后目标文件不应存在、不应写 SPEC_MERGED', evidence);
    // ③ 改为整文件封装：exit 0、pass=true、violations 为空
    put(proposalDir, NEW_DELTA, WHOLE_FILE_DELTA);
    const l2 = await expectRun('change-lint（整文件封装）', process.execPath, [entry, ...lintArgs], { cwd: root, env: cleanEnv(), expectExit: [0, 1, 2] });
    let env2 = null;
    try { env2 = JSON.parse(l2.stdout); } catch { /* 下方判定 */ }
    evidence.push(`lint2.status=${l2.status}`, `lint2.pass=${env2?.data?.pass}`, `lint2.violations=${JSON.stringify(env2?.data?.violations ?? null)}`);
    check(l2.status === 0 && env2?.data?.pass === true && Array.isArray(env2.data.violations) && env2.data.violations.length === 0,
      '③ 改用整文件封装后 change-lint 应 exit 0、pass=true、violations 为空', evidence);
    return { detail: '全局 CLI：#35 原例 change-lint 报 delta_heading_too_deep（exit 2、无异常堆栈）；merge 以 MERGE_ADMISSION_REJECTED 拒绝且不写规格与 SPEC_MERGED；改用整文件封装后 change-lint 以 exit 0、pass=true 受理', evidence };
  },
};

export const DHD_SMOKE_IDS = Object.keys(CASES);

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

/** 逐例分派。身份用例（SMOKE-core-462）是其余用例的前置条件：它失败时其余用例不执行，各写一条失败记录。 */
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
    console.log(`0.16.49 安装态 smoke 不适用于环境 ${TARGET_ENV}，已写显式 skip`);
    process.exit(0);
  }
  // ② 适用窗口
  if (activeChange() !== SLUG && process.env.OPENLOGOS_DHD_SMOKE !== '1') {
    exitNotApplicable(OWNED, {
      reason: `非本案安装态验收窗口：需活跃变更 ${SLUG} 或 OPENLOGOS_DHD_SMOKE=1`,
      missing: ['active-change', 'OPENLOGOS_DHD_SMOKE'], environment: ENVIRONMENT, repoRoot,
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
