#!/usr/bin/env node
/**
 * SMOKE-core-446～SMOKE-core-448：0.16.42 三处修复的**安装态**取证（提案 fix-hook-skill-vitest-e2big，Team #21、#23、#25）。
 * 规格：logos/resources/test/smoke/core-smoke-test-cases.md「OpenLogos 0.16.42 hook 宿主等价行、技能与 vitest 入口安装态 smoke（SMOKE-core-446～448）」；
 * 部署：core-01-deployment-plan.md「OpenLogos 0.16.42 本机测试环境发布（fix-hook-skill-vitest-e2big）」。
 *
 *   - SMOKE-core-446：安装态版本、制品身份与随包内容（技能不再要求规格闭包；变更管理规范的条件；vitest 入口代码块与本仓逐字相同且含 E2BIG 回退）。
 *   - SMOKE-core-447：全局 CLI 的 sync 遇到 RunLogos launcher 不再重复追加（三臂：有文件、有文件且已重复、没有文件）。
 *   - SMOKE-core-448：按全局包内模板写的 vitest 入口遇到 E2BIG 时执行一次原测试命令。
 *
 * **入口判断次序**（与此前各版安装态 runner 相同）：
 *   ① 宿主已指定 OPENLOGOS_SMOKE_ENV 且不是 test → 为全部 owned ID 写带原因的显式 skip（env-not-test），以 0 退出；
 *   ② 适用窗口：活跃变更为本提案，或 OPENLOGOS_FHSV_SMOKE=1；窗口外写 skip；
 *   ③ 部署前置：没有本提案在 test 的成功 deploy 写显式 skip；有记录时回执须同一 deploy_id、result=done、environment=test、
 *      candidate_version 等于源码候选版本与 APPROVED_VERSION、entry_realpath 为非空绝对路径，否则 fail。
 *
 * 子进程在独立进程组中运行，每次限时 120 秒（OPENLOGOS_FHSV_SMOKE_CHILD_TIMEOUT_MS 只能缩短），到时对整个进程组 SIGKILL 并判 fail、
 * 不重试。全部写入只在一次性目录内，结束即删除；对全局安装态只读。环境变量一律使用 OPENLOGOS_FHSV_ 前缀。
 */
import { spawn } from 'node:child_process';
import * as nodeFs from 'node:fs';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { exitNotApplicable, recordSmokeNotApplicable } from './lib/smoke-not-applicable.mjs';
import { assetManifestVerdict, candidateVersion, installedVersionProblem, receiptEntryProblem, writeAll } from './smoke-runner-discovery.js';
import { resolveGlobalEntry } from './smoke-verify-git-local-only.js';

export const SLUG = 'fix-hook-skill-vitest-e2big';
/** 本次批准的目标版本：装入其他版本号时不算达成。 */
export const APPROVED_VERSION = '0.16.42';
export const OWNED = ['SMOKE-core-446', 'SMOKE-core-447', 'SMOKE-core-448'];
const ENVIRONMENT = 'local-global-temp-project';
const DEPLOY_LEDGER = 'logos/.openlogos-runtime/deployments.jsonl';
const DEPLOY_RECEIPT = 'logos/.openlogos-runtime/local-install/last-deploy.json';
const DEPLOY_ENV = 'test';
const LAUNCHER_COMMAND = 'node ".claude/openlogos/bin/openlogos-phase-launcher.cjs"';
const LAUNCHER_REL = '.claude/openlogos/bin/openlogos-phase-launcher.cjs';
const PHASE_CURRENT = '"$CLAUDE_PROJECT_DIR"/.claude/openlogos/bin/openlogos-phase';
const VITEST_ENTRY_HEADING = '### Node 入口（vitest）';
const E2BIG_LINE = "result.error.code === 'E2BIG'";
const CHILD_TIMEOUT_MS = (() => {
  const v = Number(process.env.OPENLOGOS_FHSV_SMOKE_CHILD_TIMEOUT_MS);
  return Number.isFinite(v) && v > 0 && v < 120_000 ? v : 120_000;
})();

const repoRoot = process.cwd();
const resultPath = resolve(repoRoot, process.env.OPENLOGOS_SMOKE_RESULT_PATH || 'logos/resources/verify/smoke-results.jsonl');
const TARGET_ENV = process.env.OPENLOGOS_SMOKE_ENV || null;
/** vitest 取自本仓 cli 的开发依赖（只读链接，不在项目里安装）。 */
const CLI_MODULES = join(repoRoot, 'cli', 'node_modules');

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
const tempDir = tag => { const d = realpathSync(mkdtempSync(join(tmpdir(), `openlogos-smoke-fhsv-${tag}-`))); scopes.push(d); return d; };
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
    if (key === 'OPENLOGOS_SMOKE_RESULT_PATH' || key === 'OPENLOGOS_SMOKE_ENV' || key === 'OPENLOGOS_SMOKE_MODULE' || key.startsWith('OPENLOGOS_FHSV_')) delete env[key];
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

/** 规范文本中标题恰好出现一次，取其后第一个代码块的正文。 */
export function codeBlock(spec, heading) {
  const lines = spec.split('\n');
  const starts = lines.flatMap((line, i) => (line === heading ? [i] : []));
  if (starts.length !== 1) throw new Error(`规范中标题「${heading}」出现 ${starts.length} 次，期望恰好 1 次`);
  let fence = null;
  const body = [];
  for (let i = starts[0] + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (fence === null) {
      if (/^#{1,6} /.test(line)) break;
      const open = /^(`{3,})\w*$/.exec(line);
      if (open) fence = open[1];
      continue;
    }
    if (line === fence) return `${body.join('\n')}\n`;
    body.push(line);
  }
  throw new Error(`规范中标题「${heading}」之后没有完整的代码块`);
}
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
function replaceOnce(text, pattern, replacement, what) {
  const count = (text.match(new RegExp(pattern.source, `${pattern.flags.replace('g', '')}g`)) ?? []).length;
  if (count !== 1) throw new Error(`模板中「${what}」出现 ${count} 次，期望恰好 1 次`);
  return text.replace(pattern, () => replacement);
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

/** 失败证据：每个夹具的 settings.json / 启动记录，以及本用例每次子进程调用的参数与完整输出。 */
export function failureArtifacts(fixtures = CASE_FIXTURES, trace = CASE_TRACE) {
  const lines = [];
  for (const fx of fixtures) {
    const settings = join(fx.root, '.claude', 'settings.json');
    lines.push(`artifact.fixture[${fx.tag}].settings=${existsSync(settings) ? readFileSync(settings, 'utf8') : '（不存在）'}`);
    if (fx.launches) lines.push(`artifact.fixture[${fx.tag}].launches=${existsSync(fx.launches) ? readFileSync(fx.launches, 'utf8') : '（不存在）'}`);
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
export const IDENTITY_CASE = 'SMOKE-core-446';

/** 批准版本、全局版本、部署回执与源码候选版本四者必须相等。 */
export function approvedVersionProblem(installed, receipt, source, approved = APPROVED_VERSION) {
  const mismatch = [];
  if (installed !== approved) mismatch.push(`全局 --version=${installed}`);
  if (receipt?.candidate_version !== approved) mismatch.push(`部署回执 candidate_version=${receipt?.candidate_version ?? null}`);
  if (source !== approved) mismatch.push(`源码候选版本=${source}`);
  return mismatch.length > 0 ? `装入的版本不是本次批准的目标版本 ${approved}：${mismatch.join('；')}` : null;
}

const sessionOf = root => (JSON.parse(readFileSync(join(root, '.claude', 'settings.json'), 'utf8')).hooks ?? {}).SessionStart ?? [];
const commandsOf = groups => groups.flatMap(g => (g.hooks ?? []).map(h => h.command));
function setSession(root, groups) {
  const path = join(root, '.claude', 'settings.json');
  const settings = JSON.parse(readFileSync(path, 'utf8'));
  settings.hooks = { ...(settings.hooks ?? {}), SessionStart: groups };
  writeFileSync(path, JSON.stringify(settings, null, 2));
}

export const CASES = {
  'SMOKE-core-446': async (entry) => {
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
    // 技能：没有废止节、不含 baseline_closure:；场景 CREATE 模板的「强制适用」以「delta 新建场景文档」为条件
    const skill = readFileSync(join(assets, 'skills', 'change-writer', 'SKILL.md'), 'utf8');
    const hasRemoved = skill.split('\n').includes('## S39：按触达目标形成规格闭包（baseline-on-touch）');
    const createSection = sectionOf(skill, '## S39 场景 CREATE canonical 模板与结构 lint 收据');
    const trigger = createSection ? sectionOf(createSection, '### 强制适用') : null;
    evidence.push(`skill.removed_section_present=${hasRemoved}`, `skill.has_closure_block=${skill.includes('baseline_closure:')}`, `skill.trigger=${JSON.stringify(trigger)}`);
    if (hasRemoved) problems.push('全局包内 change-writer 技能仍有「S39：按触达目标形成规格闭包」一节');
    if (skill.includes('baseline_closure:')) problems.push('全局包内 change-writer 技能仍含 baseline_closure:');
    if (!trigger || !trigger.includes('delta 新建场景文档') || trigger.includes('baseline_closure')) problems.push('全局包内 change-writer 技能「强制适用」不是以「delta 新建场景文档」为条件');
    // 变更管理规范：生产端完成条件不含 baseline_closure
    const production = sectionOf(readFileSync(join(assets, 'spec', 'change-management.md'), 'utf8'), '### 生产端完成条件');
    evidence.push(`change_management.production=${JSON.stringify(production?.slice(0, 400) ?? null)}`);
    if (!production || production.includes('baseline_closure')) problems.push('全局包内 spec/change-management.md「生产端完成条件」仍含 baseline_closure');
    // vitest 入口：与本仓同名小节逐字相同，含 E2BIG 回退
    let installedBlock = null; let repoBlock = null;
    try { installedBlock = codeBlock(readFileSync(join(assets, 'spec', 'test-results.md'), 'utf8'), VITEST_ENTRY_HEADING); } catch (e) { problems.push(`全局包内规范：${e.message}`); }
    try { repoBlock = codeBlock(readFileSync(join(repoRoot, 'spec', 'test-results.md'), 'utf8'), VITEST_ENTRY_HEADING); } catch (e) { problems.push(`本仓规范：${e.message}`); }
    evidence.push(`vitest_entry.identical=${installedBlock !== null && installedBlock === repoBlock}`, `vitest_entry.has_e2big=${installedBlock?.includes(E2BIG_LINE) ?? false}`);
    if (installedBlock !== null && repoBlock !== null && installedBlock !== repoBlock) problems.push('全局包内「Node 入口（vitest）」代码块与本仓不同');
    if (installedBlock !== null && !installedBlock.includes(E2BIG_LINE)) problems.push('全局包内「Node 入口（vitest）」代码块没有 E2BIG 回退');
    check(problems.length === 0, problems.join('；'), evidence);
    return { detail: `安装态为批准版本 ${APPROVED_VERSION}，制品身份与回执一致；随包技能不再要求规格闭包，vitest 入口含 E2BIG 回退且与本仓逐字相同`, evidence };
  },

  'SMOKE-core-447': async (entry) => {
    const evidence = [];
    const LAUNCHER = { type: 'command', command: LAUNCHER_COMMAND };
    const arm = async (tag, extraGroups, withFile, verify) => {
      const root = tempDir(`hook-${tag}`);
      CASE_FIXTURES.push({ tag, root });
      await cli(entry, root, ['init', `fhsv-${tag}`, '--locale', 'zh', '--ai-tool', 'claude-code']);
      setSession(root, [{ hooks: [LAUNCHER] }, ...extraGroups]);
      if (withFile) put(root, LAUNCHER_REL, '// launcher\n');
      await cli(entry, root, ['sync']);
      const first = readFileSync(join(root, '.claude', 'settings.json'), 'utf8');
      evidence.push(`${tag}.session_after_first_sync=${JSON.stringify(sessionOf(root))}`);
      verify(sessionOf(root), tag);
      await cli(entry, root, ['sync']);
      check(readFileSync(join(root, '.claude', 'settings.json'), 'utf8') === first, `${tag}：第二次 sync 后 settings.json 应零变化`, evidence);
    };
    // ① 有 launcher 文件：只有 launcher 一条
    await arm('with-file', [], true, (s, tag) => check(JSON.stringify(s) === JSON.stringify([{ hooks: [LAUNCHER] }]), `${tag}：SessionStart 应只有 launcher 一条，实际 ${JSON.stringify(s)}`, evidence));
    // ② 有 launcher 文件、末尾另有一个现行行分组：收敛为只剩 launcher
    await arm('deduplicate', [{ hooks: [{ type: 'command', command: PHASE_CURRENT }] }], true, (s, tag) => check(JSON.stringify(s) === JSON.stringify([{ hooks: [LAUNCHER] }]), `${tag}：应收敛为只剩 launcher，实际 ${JSON.stringify(s)}`, evidence));
    // ③ 没有 launcher 文件：launcher 保留，标准分组被追加且唯一
    await arm('no-file', [], false, (s, tag) => {
      const cmds = commandsOf(s);
      check(cmds.filter(c => c === LAUNCHER_COMMAND).length === 1 && cmds.filter(c => c === PHASE_CURRENT).length === 1,
        `${tag}：launcher 应保留且 OpenLogos 标准条目恰有一条，实际 ${JSON.stringify(s)}`, evidence);
    });
    return { detail: '全局 CLI 的 sync：launcher 文件在场时不再追加第二条、已重复时收敛为只剩 launcher；没有 launcher 文件时照常追加标准条目；两次 sync 零变化', evidence };
  },

  'SMOKE-core-448': async (entry) => {
    const evidence = [];
    if (process.platform === 'win32') return { skip: true, detail: 'Windows 的启动上限与报错码不同，不构造 E2BIG', evidence };
    const { assets } = packageAssets(entry);
    const template = codeBlock(readFileSync(join(assets, 'spec', 'test-results.md'), 'utf8'), VITEST_ENTRY_HEADING);
    const vitestSource = join(CLI_MODULES, 'vitest');
    if (!existsSync(vitestSource)) throw new Error(`本仓 cli 开发依赖中缺少 vitest（${vitestSource}）`);
    const root = tempDir('vitest');
    const outside = tempDir('vitest-out');
    const launches = join(outside, 'launches.jsonl');
    const sentinels = join(outside, 'sentinels');
    mkdirSync(sentinels);
    CASE_FIXTURES.push({ tag: 'vitest', root, launches });
    mkdirSync(join(root, 'node_modules'));
    symlinkSync(vitestSource, join(root, 'node_modules', 'vitest'), 'dir');
    put(root, 'package.json', '{ "name": "fhsv-vitest", "type": "module" }\n');
    put(root, 'logos/logos.config.json', `${JSON.stringify({ name: 'fhsv-vitest', sourceRoots: { test: ['tests'] } }, null, 2)}\n`);
    // 启动记录程序：记下选中文件变量与 RESET 变量后转交真实 vitest
    put(root, 'scripts/launch-recorder.mjs', `import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
fs.appendFileSync(${JSON.stringify(launches)}, JSON.stringify({ selected: process.env.OPENLOGOS_SELECTED_TEST_FILES ?? null, reset: process.env.OPENLOGOS_TEST_RESULTS_RESET ?? null }) + '\\n');
const r = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run'], { stdio: 'inherit' });
process.exit(r.status ?? 1);
`);
    let entryText = replaceOnce(template, /^const BASE_COMMAND = .*$/m, `const BASE_COMMAND = ${JSON.stringify([process.execPath, 'scripts/launch-recorder.mjs'])};`, 'BASE_COMMAND');
    entryText = replaceOnce(entryText, /^const LENGTH_LIMIT = .*$/m, 'const LENGTH_LIMIT = 100000000;', 'LENGTH_LIMIT');
    put(root, 'scripts/run-tests.mjs', entryText);
    for (const id of ['UT-X01-1', 'UT-X01-2']) {
      put(root, `tests/${id}.test.mjs`, `import { it } from 'vitest';\nimport { writeFileSync } from 'node:fs';\nit(${JSON.stringify(`${id}: case`)}, () => { writeFileSync(${JSON.stringify(join(sentinels, id))}, ''); });\n`);
    }
    // 假 select-tests：返回 narrowed=true 与约 600,000 字符的文件列表（低于入口读取输出的 1 MiB 缓冲）
    const files = [];
    let length = 2;
    for (let i = 0; length < 600_000; i += 1) { const name = `tests/bulk/${String(i).padStart(6, '0')}-${'x'.repeat(180)}.test.mjs`; files.push(name); length += name.length + 3; }
    const payload = join(outside, 'files.json');
    writeFileSync(payload, JSON.stringify(files));
    const shim = join(outside, 'bin');
    mkdirSync(shim);
    const fake = join(shim, 'fake-select.cjs');
    writeFileSync(fake, `const fs = require('node:fs');\nprocess.stdout.write(JSON.stringify({ data: { narrowed: true, files: JSON.parse(fs.readFileSync(${JSON.stringify(payload)}, 'utf8')) } }) + '\\n');\n`);
    writeFileSync(join(shim, 'openlogos'), `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(fake)} "$@"\n`);
    chmodSync(join(shim, 'openlogos'), 0o755);
    // 6 个各 100,000 字符的填充变量：每个低于 Linux 单串 128 KiB
    const padding = {};
    for (let i = 0; i < 6; i += 1) padding[`OPENLOGOS_FHSV_PAD_${i}`] = 'p'.repeat(100_000);
    const env = cleanEnv({ ...padding, PATH: `${shim}${delimiter}${process.env.PATH ?? ''}`, OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS: '["UT-X01-1"]' });
    const r = await expectRun('vitest 入口（E2BIG 构造）', process.execPath, ['scripts/run-tests.mjs'], { cwd: root, env });
    const rows = readLines(launches).map(l => JSON.parse(l));
    const ran = nodeFs.readdirSync(sentinels).sort();
    evidence.push(`file_list_json_length=${JSON.stringify(files).length}`, `launches=${JSON.stringify(rows)}`, `executed=${JSON.stringify(ran)}`, `entry.exit=${r.status}`);
    check(rows.length === 1, `启动记录应恰有一条（被拒的收窄启动没有运行记录程序），实际 ${rows.length} 条`, evidence);
    check(rows[0].selected === null, '回退启动中不应有 OPENLOGOS_SELECTED_TEST_FILES', evidence);
    check(JSON.stringify(ran) === JSON.stringify(['UT-X01-1', 'UT-X01-2']), `原测试命令应执行全部用例，实际 ${JSON.stringify(ran)}`, evidence);
    return { detail: '按全局包内模板写的 vitest 入口：收窄启动被系统以 E2BIG 拒绝后，去掉选中文件变量执行一次原测试命令，全部用例执行、以 0 退出', evidence };
  },
};

export const FHSV_SMOKE_IDS = Object.keys(CASES);

/** 逐例分派。身份用例（SMOKE-core-446）是其余用例的前置条件：它失败时其余用例不执行，各写一条失败记录。 */
export async function dispatchCases(entry, deployed, cases = CASES, ids = OWNED) {
  DEPLOYED = deployed;
  const out = new Map();
  const runOne = async id => {
    const started = Date.now();
    CASE_TRACE.length = 0;
    CASE_FIXTURES.length = 0;
    try {
      const r = await cases[id](entry);
      out.set(id, { status: r.skip ? 'skip' : 'pass', detail: r.detail, evidence: [`entry=${entry}`, ...r.evidence], duration_ms: Date.now() - started });
    } catch (error) {
      let artifacts = [];
      try { artifacts = failureArtifacts(); } catch (e) { artifacts = [`artifact.error=${e instanceof Error ? e.message : String(e)}`]; }
      out.set(id, { status: 'fail', detail: error instanceof Error ? error.message : String(error), evidence: [`entry=${entry}`, ...(error?.evidence ?? []), ...artifacts], duration_ms: Date.now() - started });
    } finally {
      cleanupScopes();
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
    console.log(`0.16.42 安装态 smoke 不适用于环境 ${TARGET_ENV}，已写显式 skip`);
    process.exit(0);
  }
  // ② 适用窗口
  if (activeChange() !== SLUG && process.env.OPENLOGOS_FHSV_SMOKE !== '1') {
    exitNotApplicable(OWNED, {
      reason: `非本案安装态验收窗口：需活跃变更 ${SLUG} 或 OPENLOGOS_FHSV_SMOKE=1`,
      missing: ['active-change', 'OPENLOGOS_FHSV_SMOKE'], environment: ENVIRONMENT, repoRoot,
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
