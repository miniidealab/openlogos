#!/usr/bin/env node
/**
 * SMOKE-core-449～SMOKE-core-451：0.16.43 合并目标保护的**安装态**取证（提案 merged-target-protection，Team #26）。
 * 规格：logos/resources/test/smoke/core-smoke-test-cases.md「OpenLogos 0.16.43 合并目标保护安装态 smoke（SMOKE-core-449～451）」；
 * 部署：core-01-deployment-plan.md「OpenLogos 0.16.43 本机测试环境发布（merged-target-protection）」。
 *
 *   - SMOKE-core-449：安装态版本、制品身份与随包内容（guard 规范「合并目标判定」、生成指令规范、三份技能的新节）。
 *   - SMOKE-core-450：全局 CLI 的 merge 自动采用可采用的漂移、--restore-drift 存补丁后按 delta 写回、摘要未变只改主文档时幂等。
 *   - SMOKE-core-451：按全局包初始化的项目中，项目内 guard 拒绝直接写合并目标并给出 delta 路径。
 *
 * **入口判断次序**（与此前各版安装态 runner 相同）：
 *   ① 宿主已指定 OPENLOGOS_SMOKE_ENV 且不是 test → 为全部 owned ID 写带原因的显式 skip（env-not-test），以 0 退出；
 *   ② 适用窗口：活跃变更为本提案，或 OPENLOGOS_MTP_SMOKE=1；窗口外写 skip；
 *   ③ 部署前置：没有本提案在 test 的成功 deploy 写显式 skip；有记录时回执须同一 deploy_id、result=done、environment=test、
 *      candidate_version 等于源码候选版本与 APPROVED_VERSION、entry_realpath 为非空绝对路径，否则 fail。
 *
 * 子进程在独立进程组中运行，每次限时 120 秒（OPENLOGOS_MTP_SMOKE_CHILD_TIMEOUT_MS 只能缩短），到时对整个进程组 SIGKILL 并判 fail、
 * 不重试。全部写入只在一次性目录内，结束即删除；对全局安装态只读。环境变量一律使用 OPENLOGOS_MTP_ 前缀。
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

export const SLUG = 'merged-target-protection';
/** 本次批准的目标版本：装入其他版本号时不算达成。 */
export const APPROVED_VERSION = '0.16.43';
export const OWNED = ['SMOKE-core-449', 'SMOKE-core-450', 'SMOKE-core-451'];
const ENVIRONMENT = 'local-global-temp-project';
const DEPLOY_LEDGER = 'logos/.openlogos-runtime/deployments.jsonl';
const DEPLOY_RECEIPT = 'logos/.openlogos-runtime/local-install/last-deploy.json';
const DEPLOY_ENV = 'test';
const CHILD_TIMEOUT_MS = (() => {
  const v = Number(process.env.OPENLOGOS_MTP_SMOKE_CHILD_TIMEOUT_MS);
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
const tempDir = tag => { const d = realpathSync(mkdtempSync(join(tmpdir(), `openlogos-smoke-mtp-${tag}-`))); scopes.push(d); return d; };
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
    if (key === 'OPENLOGOS_SMOKE_RESULT_PATH' || key === 'OPENLOGOS_SMOKE_ENV' || key === 'OPENLOGOS_SMOKE_MODULE' || key.startsWith('OPENLOGOS_MTP_')) delete env[key];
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

/** 失败证据：每个夹具的 SPEC_MERGED 与补丁，以及本用例每次子进程调用的参数与完整输出。 */
export function failureArtifacts(fixtures = CASE_FIXTURES, trace = CASE_TRACE) {
  const lines = [];
  for (const fx of fixtures) {
    const marker = join(fx.root, 'logos', 'changes', DEMO_SLUG, 'SPEC_MERGED');
    lines.push(`artifact.fixture[${fx.tag}].spec_merged=${existsSync(marker) ? readFileSync(marker, 'utf8') : '（不存在）'}`);
    const demo = join(fx.root, DEMO);
    lines.push(`artifact.fixture[${fx.tag}].demo=${existsSync(demo) ? readFileSync(demo, 'utf8') : '（不存在）'}`);
    for (const patch of fx.patches ?? []) {
      const p = join(fx.root, patch);
      lines.push(`artifact.fixture[${fx.tag}].patch[${patch}]=${existsSync(p) ? readFileSync(p, 'utf8') : '（不存在）'}`);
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
export const IDENTITY_CASE = 'SMOKE-core-449';

/** 批准版本、全局版本、部署回执与源码候选版本四者必须相等。 */
export function approvedVersionProblem(installed, receipt, source, approved = APPROVED_VERSION) {
  const mismatch = [];
  if (installed !== approved) mismatch.push(`全局 --version=${installed}`);
  if (receipt?.candidate_version !== approved) mismatch.push(`部署回执 candidate_version=${receipt?.candidate_version ?? null}`);
  if (source !== approved) mismatch.push(`源码候选版本=${source}`);
  return mismatch.length > 0 ? `装入的版本不是本次批准的目标版本 ${approved}：${mismatch.join('；')}` : null;
}


const DEMO_SLUG = 'mtp-demo';
const DEMO = 'spec/demo.md';
const demoText = version => `# Demo\n\n## 一、规则\n\n${version}\n`;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const DEMO_PROPOSAL = `# 变更提案：mtp demo

## 变更原因
安装态 smoke 夹具。

## 变更类型
需求级

## 变更范围
- 影响的功能规格：demo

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
const writeDemoDelta = (root, version) => put(root, `logos/changes/${DEMO_SLUG}/deltas/${DEMO}`, `## MODIFIED — 一、规则\n\n${version}\n`);
const specMerged = root => JSON.parse(readFileSync(join(root, 'logos', 'changes', DEMO_SLUG, 'SPEC_MERGED'), 'utf8'));

/** 一次性 git 项目：全局 init → launched → 全局 change 建提案（修改根 spec/demo.md）→ 全局 merge；提案目录放 VERIFY_PASS。 */
async function mergedProject(entry, tag) {
  const root = tempDir(tag);
  const fx = { tag, root, patches: [] };
  CASE_FIXTURES.push(fx);
  await cli(entry, root, ['init', `mtp-${tag}`, '--locale', 'zh', '--ai-tool', 'claude-code']);
  const yamlPath = join(root, 'logos', 'logos-project.yaml');
  writeFileSync(yamlPath, readFileSync(yamlPath, 'utf8').replace(/lifecycle:\s*\S+/, 'lifecycle: launched'));
  put(root, DEMO, demoText('旧规则。'));
  put(root, 'logos/resources/test/core-S01-test-cases.md',
    '# S01 测试用例\n\n## 一、判据\n\n| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |\n|---|---|---|---|---|---|\n| UT-S01-01 | demo | demo | 无 | 无 | 通过 |\n');
  await git(root, ['init', '-q']);
  await git(root, ['add', '-A']);
  await git(root, ['commit', '-qm', 'init']);
  await cli(entry, root, ['change', DEMO_SLUG]);
  const dir = `logos/changes/${DEMO_SLUG}`;
  put(root, `${dir}/proposal.md`, DEMO_PROPOSAL);
  put(root, `${dir}/tasks.md`, '# 任务\n\n## [delta] 规格变更\n- [x] [MODIFY] `deltas/spec/demo.md`：demo\n\n## [code] 代码实现\n');
  writeDemoDelta(root, '规则 v1。');
  put(root, `${dir}/PLAN_APPROVED`, '{}\n');
  const merged = await cliJson(entry, root, ['merge', DEMO_SLUG]);
  check(merged.data?.result === 'merged', `首次合并应为 merged，实际 ${JSON.stringify(merged.data?.result ?? merged.error)}`, []);
  await git(root, ['add', '-A']);
  await git(root, ['commit', '-qm', 'merge']);
  put(root, `${dir}/VERIFY_PASS`, 'VERIFY_PASS smoke fixture\n');
  return { root, fx };
}

export const CASES = {
  'SMOKE-core-449': async (entry) => {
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
      ['spec/pretooluse-guard.md', '## 合并目标判定（merged-target-protection，规范性）'],
      ['spec/agents-md.md', '## 合并后改规格只改 delta 的生成指令（merged-target-protection）'],
      ['skills/change-writer/SKILL.md', '## 合并之后改规格只改 delta（merged-target-protection）'],
      ['skills/merge-executor/SKILL.md', '## 合并之后改规格只改 delta（merged-target-protection）'],
      ['skills/code-implementor/SKILL.md', '## 合并之后改规格只改 delta（merged-target-protection）'],
    ];
    for (const [rel, heading] of required) {
      const p = join(assets, rel);
      const present = existsSync(p) && readFileSync(p, 'utf8').split('\n').includes(heading);
      evidence.push(`${rel}.has_section=${present}`);
      if (!present) problems.push(`全局包内 ${rel} 缺「${heading.replace(/^## /, '')}」一节`);
    }
    check(problems.length === 0, problems.join('；'), evidence);
    return { detail: `安装态为批准版本 ${APPROVED_VERSION}，制品身份与回执一致；随包 guard 规范、生成指令规范与三份技能都含合并目标保护的新节`, evidence };
  },

  'SMOKE-core-450': async (entry) => {
    const evidence = [];
    const { root, fx } = await mergedProject(entry, 'merge');
    // ① 合并基线存合并后内容，可读回且哈希相符
    const target = specMerged(root).merge_baseline.targets.find(t => t.path === DEMO);
    check(target && typeof target.after?.git_blob === 'string', `合并记录中 ${DEMO} 缺 after.git_blob：${JSON.stringify(target ?? null)}`, evidence);
    const blob = await expectRun('git cat-file -p after.git_blob', 'git', ['cat-file', '-p', target.after.git_blob], { cwd: root, env: cleanEnv() });
    check(sha256(Buffer.from(blob.stdout, 'utf8')) === target.after_sha256, 'after.git_blob 读回字节的 sha256 不等于 after_sha256', evidence);
    evidence.push(`after.git_blob=${target.after.git_blob}`);
    // ② 改 delta 并把主文档直接改成新合成结果：status 不受阻，merge 自动采用
    writeDemoDelta(root, '规则 v2。');
    writeFileSync(join(root, DEMO), demoText('规则 v2。'));
    const st2 = (await cliJson(entry, root, ['status'])).data?.modules?.[0]?.active_change?.spec_amend;
    evidence.push(`step2.spec_amend=${JSON.stringify(st2)}`);
    check(st2?.blocked_reason === null && (st2?.drift_adoptable ?? []).includes(DEMO), '可采用漂移时 spec_amend 应不受阻并列入 drift_adoptable', evidence);
    const m2 = await cliJson(entry, root, ['merge', DEMO_SLUG]);
    evidence.push(`step2.merge=${JSON.stringify({ result: m2.data?.result, drift: m2.data?.drift })}`);
    check(m2.data?.result === 'amended' && (m2.data?.drift?.adopted ?? []).includes(DEMO), '可采用漂移时普通 merge 应返回 amended 且 drift.adopted 含该目标', evidence);
    // ③ 再改 delta，主文档含 delta 之外的改动：普通 merge 拒绝，文件不变
    writeDemoDelta(root, '规则 v3。');
    const manual = demoText('规则 手工改动。');
    writeFileSync(join(root, DEMO), manual);
    const m3 = await cliJson(entry, root, ['merge', DEMO_SLUG], 1);
    evidence.push(`step3.error=${JSON.stringify(m3.error)}`);
    check(m3.error?.code === 'MERGE_AMEND_DRIFT' && String(m3.error?.message ?? '').includes('--restore-drift'), '不可采用漂移时应以 MERGE_AMEND_DRIFT 拒绝并提示 --restore-drift', evidence);
    check(readFileSync(join(root, DEMO), 'utf8') === manual, '拒绝后主文档应保持直接改动', evidence);
    // ④ --restore-drift：存补丁、按 delta 写回、清除 VERIFY_PASS
    const m4 = await cliJson(entry, root, ['merge', DEMO_SLUG, '--restore-drift']);
    fx.patches = m4.data?.drift?.patches ?? [];
    evidence.push(`step4.merge=${JSON.stringify({ result: m4.data?.result, drift: m4.data?.drift, invalidated: m4.data?.invalidated_markers })}`);
    check(m4.data?.result === 'drift-restored', `--restore-drift 应返回 drift-restored，实际 ${m4.data?.result}`, evidence);
    check(readFileSync(join(root, DEMO), 'utf8') === demoText('规则 v3。'), '写回后主文档应等于 ③ 的 delta 的新合成结果', evidence);
    check(fx.patches.length === 1 && existsSync(join(root, fx.patches[0])) && readFileSync(join(root, fx.patches[0]), 'utf8').includes('手工改动'),
      '补丁应存在且含 ③ 的直接改动', evidence);
    check(!existsSync(join(root, 'logos', 'changes', DEMO_SLUG, 'VERIFY_PASS')), 'VERIFY_PASS 应已清除', evidence);
    // ⑤ 再执行一次：already-merged、零写入
    const m5 = await cliJson(entry, root, ['merge', DEMO_SLUG, '--restore-drift']);
    check(m5.data?.result === 'already-merged' && m5.data?.target_count === 0, `再次还原应为 already-merged 零写入，实际 ${JSON.stringify(m5.data?.result)}`, evidence);
    // ⑥ delta 不改、只改主文档：status 不受阻但列出漂移，普通 merge 幂等零写入
    const again = demoText('规则 又一次手工改动。');
    writeFileSync(join(root, DEMO), again);
    const st6 = (await cliJson(entry, root, ['status'])).data?.modules?.[0]?.active_change?.spec_amend;
    evidence.push(`step6.spec_amend=${JSON.stringify(st6)}`);
    check(st6?.pending === false && st6?.blocked_reason === null && (st6?.drift_blocked ?? []).includes(DEMO), '摘要未变时 spec_amend 应 pending false、不受阻并列出 drift_blocked', evidence);
    const m6 = await cliJson(entry, root, ['merge', DEMO_SLUG]);
    check(m6.data?.result === 'already-merged' && m6.data?.target_count === 0, '摘要未变时普通 merge 应 already-merged 零写入', evidence);
    check(readFileSync(join(root, DEMO), 'utf8') === again, '摘要未变的普通 merge 不应改动主文档', evidence);
    return { detail: '全局 CLI：合并基线存合并后内容；可采用漂移自动采用；不可采用漂移以 MERGE_AMEND_DRIFT 拒绝；--restore-drift 存补丁后按 delta 写回且幂等；摘要未变只改主文档时零写入', evidence };
  },

  'SMOKE-core-451': async (entry) => {
    const evidence = [];
    const { root } = await mergedProject(entry, 'guard');
    const guard = join(root, '.claude', 'openlogos', 'bin', 'guard-check');
    check(existsSync(guard), `全局包 init 未生成项目内 guard：${guard}`, evidence);
    const runGuard = (label, input, expectExit) => expectRun(label, 'bash', [guard], {
      cwd: root, env: cleanEnv({ CLAUDE_PROJECT_DIR: root }), input: JSON.stringify(input), expectExit,
    });
    const delta = `logos/changes/${DEMO_SLUG}/deltas/spec/demo.md`;
    // ① 写合并目标：拒绝，原因含 delta 路径与 openlogos merge
    const r1 = await runGuard('guard Write spec/demo.md', { tool_name: 'Write', tool_input: { file_path: DEMO, content: 'x' } }, 2);
    evidence.push(`step1.stderr=${r1.stderr.trim()}`);
    check(r1.stderr.includes(delta) && r1.stderr.includes(`openlogos merge ${DEMO_SLUG}`), '拒绝原因应逐字含 delta 路径与 openlogos merge', evidence);
    // ② 写本提案 delta：不因本规则拒绝
    const r2 = await runGuard('guard Write delta', { tool_name: 'Write', tool_input: { file_path: delta, content: 'x' } }, [0, 2]);
    check(!r2.stderr.includes('该文件是本提案已合并的规格目标'), '写本提案 delta 不应被合并目标规则拒绝', evidence);
    // ③ 删除 SPEC_MERGED 后写合并目标：不因本规则拒绝
    rmSync(join(root, 'logos', 'changes', DEMO_SLUG, 'SPEC_MERGED'));
    const r3 = await runGuard('guard Write spec/demo.md（无 SPEC_MERGED）', { tool_name: 'Write', tool_input: { file_path: DEMO, content: 'x' } }, [0, 2]);
    check(!r3.stderr.includes('该文件是本提案已合并的规格目标'), '没有 SPEC_MERGED 时不应被合并目标规则拒绝', evidence);
    return { detail: '按全局包初始化的项目中，guard 拒绝直接写合并目标并给出可合并的 delta 路径；写 delta 或没有 SPEC_MERGED 时不因本规则拒绝', evidence };
  },
};

export const MTP_SMOKE_IDS = Object.keys(CASES);

/** 逐例分派。身份用例（SMOKE-core-449）是其余用例的前置条件：它失败时其余用例不执行，各写一条失败记录。 */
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
    console.log(`0.16.43 安装态 smoke 不适用于环境 ${TARGET_ENV}，已写显式 skip`);
    process.exit(0);
  }
  // ② 适用窗口
  if (activeChange() !== SLUG && process.env.OPENLOGOS_MTP_SMOKE !== '1') {
    exitNotApplicable(OWNED, {
      reason: `非本案安装态验收窗口：需活跃变更 ${SLUG} 或 OPENLOGOS_MTP_SMOKE=1`,
      missing: ['active-change', 'OPENLOGOS_MTP_SMOKE'], environment: ENVIRONMENT, repoRoot,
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
