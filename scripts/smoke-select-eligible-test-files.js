#!/usr/bin/env node
/**
 * SMOKE-core-380～SMOKE-core-384：0.16.31 按清单选测试文件的**安装态**取证（提案 select-eligible-test-files）。
 * 规格：logos/resources/test/smoke/core-smoke-test-cases.md「OpenLogos 0.16.31 按清单选测试文件安装态 smoke（SMOKE-core-380～384）」；
 * 部署：core-01-deployment-plan.md「OpenLogos 0.16.31 本机测试环境发布（select-eligible-test-files）」。
 *
 *   - SMOKE-core-380：安装态版本、制品身份与命令在位（批准版本、全局版本、部署回执、源码候选版本四者相等）。
 *   - SMOKE-core-381：有清单时输出恰好覆盖清单的测试文件（不含快照与夹具；子目录中执行；下划线写法）。
 *   - SMOKE-core-382：拿不准时不收窄（没有清单、找不到的编号、没有 --include、不在项目之内）。
 *   - SMOKE-core-383：空清单时入口不启动测试框架，选文件命令不可用时也一样。
 *   - SMOKE-core-384：分层收窄的 verify 经模板入口只加载选中的文件、只执行其中清单内的用例，多个文件的结果都保留。
 *
 * **入口判断次序**（规格「四、自动化与证据要求」）：
 *   ① 宿主已指定 OPENLOGOS_SMOKE_ENV 且不是 test → 为全部 owned ID 写带原因的显式 skip（env-not-test），以 0 退出；
 *   ② 适用窗口：活跃变更为本提案，或 OPENLOGOS_SETF_SMOKE=1；窗口外写 skip；
 *   ③ 部署前置：先读部署账本——没有本提案在 test 的成功 deploy 才写显式 skip；有记录时须与本机回执同一 deploy_id、
 *      result=done、environment=test，源码候选版本须可读且等于回执 candidate_version 与 APPROVED_VERSION、
 *      entry_realpath 为非空绝对路径，否则 fail。
 *
 * 测试入口、vitest 配置函数、vitest runner、vitest 配置与 TypeScript reporter 都取自一次性项目中由被测 CLI 的
 * `openlogos init` 部署的 logos/spec/test-results.md 的代码块原文；这里只替换入口开头的项目配置常量并给 reporter 的函数加上导出。
 * 测试框架用本仓 cli/node_modules 中已安装的 vitest（只是被入口启动的框架，不是被测对象），不在一次性项目里联网安装。
 * 入口经 PATH 最前的转发脚本找到被测 CLI 的入口文件。
 * 「用例有没有启动」读执行哨兵，「文件有没有被加载」读加载哨兵，「测试框架有没有被启动、收到了什么」读启动记录，
 * 都不从 CLI 或测试框架的输出推断。子进程在独立进程组中运行并限时 120 秒；每一步都显式设置或删除清单变量。
 * 全部写入只在一次性目录内，结束即删除；对全局安装态与本仓 cli/node_modules 只读。环境变量一律使用 OPENLOGOS_SETF_ 前缀。
 */
import { spawn } from 'node:child_process';
import * as nodeFs from 'node:fs';
import {
  chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { exitNotApplicable, recordSmokeNotApplicable } from './lib/smoke-not-applicable.mjs';
import { assetManifestVerdict, candidateVersion, installedVersionProblem, parseEnvelope, receiptEntryProblem, writeAll } from './smoke-runner-discovery.js';
import { resolveGlobalEntry } from './smoke-verify-git-local-only.js';

export const SLUG = 'select-eligible-test-files';
/** 本次批准的目标版本（需求 AC-SELECT-TESTS-13）：装入其他版本号时不算达成。 */
export const APPROVED_VERSION = '0.16.31';
export const OWNED = ['SMOKE-core-380', 'SMOKE-core-381', 'SMOKE-core-382', 'SMOKE-core-383', 'SMOKE-core-384'];
const ENVIRONMENT = 'local-global-temp-project';
const DEPLOY_LEDGER = 'logos/.openlogos-runtime/deployments.jsonl';
const DEPLOY_RECEIPT = 'logos/.openlogos-runtime/local-install/last-deploy.json';
const DEPLOY_ENV = 'test';
const ELIGIBLE_ENV = 'OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS';
const RESULTS = 'logos/resources/verify/test-results.jsonl';
const CHILD_TIMEOUT_MS = (() => {
  const v = Number(process.env.OPENLOGOS_SETF_SMOKE_CHILD_TIMEOUT_MS);
  return Number.isFinite(v) && v > 0 && v < 120_000 ? v : 120_000;
})();

const repoRoot = process.cwd();
const resultPath = resolve(repoRoot, process.env.OPENLOGOS_SMOKE_RESULT_PATH || 'logos/resources/verify/smoke-results.jsonl');
const TARGET_ENV = process.env.OPENLOGOS_SMOKE_ENV || null;
/** 本脚本所在的仓库根：定位本仓已安装的 vitest，不依赖执行时的当前目录。 */
const scriptRepoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** 本仓已安装的 vitest 入口文件：只读取，不修改。 */
export const vitestBin = (root = scriptRepoRoot) => join(root, 'cli', 'node_modules', 'vitest', 'vitest.mjs');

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
const tempDir = tag => { const d = realpathSync(mkdtempSync(join(tmpdir(), `openlogos-smoke-setf-${tag}-`))); scopes.push(d); return d; };
function put(root, rel, content) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
}
const GIT_LOCATION_ENV_KEYS = [
  'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_COMMON_DIR',
  'GIT_NAMESPACE', 'GIT_PREFIX', 'GIT_CEILING_DIRECTORIES', 'GIT_CONFIG', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_SYSTEM',
  'GIT_CONFIG_COUNT', 'GIT_CONFIG_PARAMETERS',
];
/**
 * 子进程环境：不带入宿主的 smoke / verify / 测试入口变量与 git 定位变量；清单变量一律显式设置或删除
 *（`eligible` 为 undefined 时删除），不继承 runner 自身环境中的值。
 */
export function cleanEnv({ eligible, path, extra = {} } = {}) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key === 'OPENLOGOS_SMOKE_RESULT_PATH' || key === 'OPENLOGOS_SMOKE_ENV' || key === 'OPENLOGOS_SMOKE_MODULE' || key.startsWith('OPENLOGOS_SETF_')) delete env[key];
    if (key.startsWith('OPENLOGOS_VERIFY_') || key.startsWith('OPENLOGOS_TEST_') || key.startsWith('OPENLOGOS_SELECTED_')) delete env[key];
    if (key === 'OPENLOGOS_STDIO_TRACE' || key.startsWith('OPENLOGOS_GUARD_') || key.startsWith('VITEST') || key === 'NODE_OPTIONS') delete env[key];
    if (GIT_LOCATION_ENV_KEYS.includes(key) || /^GIT_CONFIG_(KEY|VALUE)_\d+$/.test(key) || key === 'CLAUDE_PROJECT_DIR') delete env[key];
  }
  delete env[ELIGIBLE_ENV];
  if (eligible !== undefined) env[ELIGIBLE_ENV] = eligible;
  if (path !== undefined) env.PATH = path;
  return { ...env, OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY: '0', ...extra };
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
/** 被测 CLI；`json` 为 true 时对 stdout 整体解析信封并返回 data。 */
async function cli(entry, cwd, args, { eligible, expectExit = 0, json = false, path } = {}) {
  const label = `全局 CLI ${args.join(' ')}`;
  const r = await expectRun(label, process.execPath, [entry, ...args], {
    cwd, expectExit, env: cleanEnv({ eligible, path, extra: { OPENLOGOS_CODEX_PERSONAL_HOME: join(cwd, '.codex-home') } }),
  });
  if (!json) return r;
  return { ...r, data: parseEnvelope(r.stdout, args[0], label).data };
}

const fail = (message, evidence = []) => Object.assign(new Error(message), { evidence });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const table = ids => `${['| ID | 描述 |', '|---|---|', ...ids.map(id => `| ${id} | ${id} 夹具 |`)].join('\n')}\n`;
const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
const editConfig = (root, mutate) => { const path = join(root, 'logos/logos.config.json'); const cfg = readJson(path); mutate(cfg); writeFileSync(path, `${JSON.stringify(cfg, null, 2)}\n`); };
const readLines = path => (existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : []);

/** 规范副本中某个小节（标题行逐字匹配）下的第一个代码块原文；取不到即抛错（该用例 fail）。 */
export function specCodeBlock(specText, heading) {
  const lines = specText.split('\n');
  const starts = lines.flatMap((line, index) => (line === heading ? [index] : []));
  if (starts.length !== 1) throw new Error(`规范副本中标题「${heading}」出现 ${starts.length} 次，期望恰好 1 次：模板代码块取不到`);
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
  throw new Error(`规范副本的「${heading}」之下没有代码块：模板代码块取不到`);
}
function replaceOnce(text, pattern, replacement, what) {
  const count = (text.match(new RegExp(pattern.source, 'gm')) ?? []).length;
  if (count !== 1) throw new Error(`模板中「${what}」出现 ${count} 次，期望恰好 1 次`);
  return text.replace(pattern, () => replacement);
}

const RECORDER = `import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
const [logFile, resultPath, mode, ...forward] = process.argv.slice(2);
const split = forward.indexOf('--');
const command = split === -1 ? forward : forward.slice(0, split);
const args = split === -1 ? [] : forward.slice(split + 1);
let lines = null;
try { lines = fs.readFileSync(resultPath, 'utf8').split('\\n').filter(Boolean).length; } catch { lines = null; }
fs.appendFileSync(logFile, JSON.stringify({
  args,
  eligible: process.env.OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS ?? null,
  selected: process.env.OPENLOGOS_SELECTED_TEST_FILES ?? null,
  reset: process.env.OPENLOGOS_TEST_RESULTS_RESET ?? null,
  result_lines: lines,
}) + '\\n');
if (mode !== 'forward') process.exit(0);
const result = spawnSync(command[0], [...command.slice(1), ...args], { stdio: 'inherit' });
process.exit(result.status ?? 1);
`;

const SPACED = 'tests/order flow/s02.test.ts';

/** 一次性项目需要解析的已安装依赖（各自链接；它们自己的依赖从真实位置解析）。 */
export const LINKED_PACKAGES = ['vitest', 'typescript', '@types/node'];
/**
 * 在一次性项目内建立真实的 node_modules 目录，只按包链接需要的依赖。不整目录链接到本仓 cli/node_modules：
 * vitest 的缓存与配置临时文件写在 <项目>/node_modules 之下，整目录链接会把它们写回仓库的依赖目录，
 * 违反「本仓 cli/node_modules 只读取，不修改」（规格「二、执行边界」）。
 */
export function linkPackages(root, repo = scriptRepoRoot) {
  for (const name of LINKED_PACKAGES) {
    const target = join(root, 'node_modules', name);
    mkdirSync(dirname(target), { recursive: true });
    symlinkSync(join(repo, 'cli', 'node_modules', name), target, 'dir');
  }
}
/**
 * 「本仓 cli/node_modules 只读取，不修改」的判据：只看一次性项目自己。
 *   - <项目>/node_modules 是真实目录，不是指向仓库依赖目录的链接；其中除 vitest 自己写下的缓存目录外只有按包建立的链接；
 *   - 运行过 vitest 之后，缓存就在 <项目>/node_modules/.vite 里。
 * 不比较仓库 cli/node_modules/.vite 的前后快照：同一时刻在本仓运行的其他 vitest 进程也往那里写，快照变化不说明夹具写了它。
 */
export function fixtureDependencyProblems(root, { ranVitest }, repo = scriptRepoRoot) {
  const problems = [];
  const modules = join(root, 'node_modules');
  if (!existsSync(modules)) return [`${modules} 不存在`];
  if (lstatSync(modules).isSymbolicLink()) problems.push(`${modules} 是符号链接：vitest 的缓存会写到链接目标里`);
  const top = new Set(LINKED_PACKAGES.map(name => name.split('/')[0]));
  for (const entry of readdirSync(modules, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    if (!top.has(entry.name)) problems.push(`node_modules 下有预期之外的项：${entry.name}`);
  }
  for (const name of LINKED_PACKAGES) {
    const link = join(modules, name);
    if (!existsSync(link) || !lstatSync(link).isSymbolicLink()) problems.push(`${name} 不是按包建立的链接`);
    else if (realpathSync(link) !== realpathSync(join(repo, 'cli', 'node_modules', name))) problems.push(`${name} 没有指向本仓已安装的包`);
  }
  if (ranVitest && !existsSync(join(modules, '.vite'))) problems.push('运行过 vitest，但缓存不在一次性项目自己的 node_modules/.vite 里');
  return problems;
}

/**
 * 夹具 P：一次性项目，经被测 CLI 的 init 建立；`withEntry` 时另按模板原文接入 vitest 入口。
 * opts.forward 为 false 时原测试命令只记录、不转交 vitest。
 */
export async function fixtureP(entry, tag, opts = {}) {
  const root = tempDir(tag);
  // 目录名带空格：项目外的记录路径在每次运行中都被真实使用
  const outside = tempDir(`${tag} out`);
  const sentinels = join(outside, 'sentinels');
  mkdirSync(sentinels);
  const fx = {
    tag, root, outside, sentinels,
    launches: join(outside, 'launches.jsonl'),
    eligibleRaw: join(outside, 'eligible-raw.txt'),
    shimDir: join(outside, 'bin'),
  };
  CASE_FIXTURES.push(fx);
  await cli(entry, root, ['init', `setf-${tag}`, '--locale', 'zh', '--ai-tool', 'claude-code']);
  editConfig(root, cfg => { cfg.sourceRoots = { src: ['src'], test: ['tests'] }; });

  const sentinel = name => `writeFileSync(${JSON.stringify(join(sentinels, name))}, '');`;
  const testCase = (id, extra = '') => `it(${JSON.stringify(`${id}: 夹具`)}, () => { ${sentinel(id)} reportResult(${JSON.stringify(id)}, 'pass'); ${extra}});`;
  const header = reporter => [
    "import { describe, it } from 'vitest';", "import { writeFileSync } from 'node:fs';",
    `import { reportResult } from ${JSON.stringify(reporter)};`, 'void describe; void reportResult;',
  ].join('\n');
  put(root, 'tests/s01.test.ts', [
    header('./helpers/reporter'),
    "describe('UT-S01-01: 组合', () => {",
    `  ${testCase('UT-S01-01')}`,
    `  ${testCase('UT-S01-02')}`,
    `  it('名称里没有编号', () => { ${sentinel('S01-NOID')} });`,
    '});', '',
  ].join('\n'));
  put(root, SPACED, `${header('../helpers/reporter')}\n${testCase('UT-S02-01')}\n${testCase('UT-S02-02')}\n`);
  put(root, 'tests/s03.test.ts', `${header('./helpers/reporter')}\n${testCase('UT-S03-01')}\n`);
  // 路径以 tests/s01.test.ts 结尾、在 sourceRoots.test 之外，但符合 vitest 的发现规则：模块顶层写加载哨兵
  put(root, 'other/tests/s01.test.ts', `${header('../../tests/helpers/reporter')}\n${sentinel('LOAD-other')}\nit('名称里没有编号的其他用例', () => {});\n`);
  put(root, 'tests/__snapshots__/s01.test.ts.snap', 'exports[`UT-S01-01: 夹具 1`] = `"x"`;\nexports[`UT-S02-01: 夹具 1`] = `"y"`;\n');
  put(root, 'tests/fixtures/baseline.json', '{"ids":["UT-S01-01","UT-S02-01"]}\n');
  put(root, 'tests/test_py_a.py', 'def test_UT_S04_01_alpha():\n    assert True\n');
  put(root, 'tests/test_py_b.py', 'def test_UT_S04_02_beta():\n    assert True\n');

  if (opts.withEntry) {
    const bin = vitestBin();
    if (!existsSync(bin)) throw fail(`找不到本仓已安装的 vitest 入口文件：${bin}`, [`missing=${bin}`]);
    const specPath = join(root, 'logos/spec/test-results.md');
    if (!existsSync(specPath)) throw fail(`init 没有部署规范副本：${specPath}`, [`missing=${specPath}`]);
    const spec = readFileSync(specPath, 'utf8');
    const recorder = join(outside, 'recorder.mjs');
    writeFileSync(recorder, RECORDER);
    const baseCommand = [
      process.execPath, recorder, fx.launches, RESULTS, opts.forward === false ? 'stop' : 'forward',
      ...(opts.forward === false ? [] : [process.execPath, bin, 'run']), '--',
    ];
    let entryText = specCodeBlock(spec, '### Node 入口（vitest）');
    entryText = replaceOnce(entryText, /^const BASE_COMMAND = .*$/m, `const BASE_COMMAND = ${JSON.stringify(baseCommand)};`, 'BASE_COMMAND');
    put(root, 'scripts/run-tests.mjs', entryText);
    put(root, 'scripts/openlogos-vitest-files.ts', specCodeBlock(spec, '### vitest 配置函数（`scripts/openlogos-vitest-files.ts`）'));
    put(root, 'scripts/openlogos-vitest-runner.ts', specCodeBlock(spec, '### vitest runner（`scripts/openlogos-vitest-runner.ts`）'));
    put(root, 'vitest.config.ts', specCodeBlock(spec, '### vitest 配置的接法'));
    put(root, 'tests/helpers/reporter.ts',
      replaceOnce(specCodeBlock(spec, '### TypeScript (vitest / jest)'), /^function reportResult\(/m, 'export function reportResult(', 'function reportResult'));
    linkPackages(root);
    // 入口经 PATH 最前的转发脚本找到被测 CLI 的入口文件
    mkdirSync(fx.shimDir);
    writeFileSync(join(fx.shimDir, 'openlogos'), `#!/bin/sh\nexec "${process.execPath}" "${entry}" "$@"\n`);
    chmodSync(join(fx.shimDir, 'openlogos'), 0o755);
    writeFileSync(join(fx.shimDir, 'openlogos.cmd'), `@echo off\r\n"${process.execPath}" "${entry}" %*\r\n`);
  }
  return fx;
}
const shimPath = fx => `${fx.shimDir}${delimiter}${process.env.PATH ?? ''}`;
/** 一个不含 openlogos 的 PATH（入口与原测试命令都以绝对路径启动 node，不依赖 PATH）。 */
function pathWithoutOpenlogos(fx) {
  const empty = join(fx.outside, 'empty-bin');
  mkdirSync(empty, { recursive: true });
  return process.platform === 'win32' ? empty : [empty, '/usr/bin', '/bin'].join(delimiter);
}
const launches = fx => readLines(fx.launches).map(l => JSON.parse(l));
const allSentinels = fx => readdirSync(fx.sentinels).sort();
const resultRows = fx => (existsSync(join(fx.root, RESULTS)) ? readLines(join(fx.root, RESULTS)).map(l => JSON.parse(l)) : null);
function resetRecords(fx) {
  rmSync(fx.launches, { force: true });
  rmSync(fx.eligibleRaw, { force: true });
  for (const name of readdirSync(fx.sentinels)) rmSync(join(fx.sentinels, name), { force: true });
}
const seedOldResult = fx => put(fx.root, RESULTS, `${JSON.stringify({ id: 'UT-OLD-1', status: 'pass', timestamp: '2026-01-01T00:00:00.000Z' })}\n`);
const runEntry = (fx, { eligible, path }) => expectRun('测试入口 scripts/run-tests.mjs', process.execPath, ['scripts/run-tests.mjs'], {
  cwd: fx.root, env: cleanEnv({ eligible, path: path ?? shimPath(fx) }),
});

const GIT_ID = { GIT_AUTHOR_NAME: 'setf', GIT_AUTHOR_EMAIL: 'setf@example.invalid', GIT_COMMITTER_NAME: 'setf', GIT_COMMITTER_EMAIL: 'setf@example.invalid' };
async function git(root, args) {
  await expectRun(`git ${args.join(' ')}`, 'git', args, { cwd: root, env: cleanEnv({ extra: GIT_ID }) });
}
const PROPOSAL = 'setf-smoke';
const P_IDS = ['UT-S01-01', 'UT-S02-01', 'UT-S02-02'];

/**
 * S02 的场景文档 delta（fix-stale-regression-baselines）：让 S02 同时是本提案 delta 触及的场景（分层验收按文件名判定，
 * 功能规格 §2.109.5）。0.16.40 起完整档只纳入有 delta 或共享路径覆盖的场景（§2.121.3），只来自声明的场景不再并入；
 * 有了这份 delta，S02 在各历史版本与当前版本上都进入受影响场景，缺省提案集合不变。
 */
const S02_DELTA_REL = 'deltas/prd/3-technical-plan/2-scenario-implementation/core-S02-fixture.md';
const S02_DELTA = '## MODIFIED — S02 夹具场景\n\n夹具 delta：本提案改到 S02 的场景文档。\n';

/** 夹具 L：在 P 之上建立单模块 launched、分层开启的项目与活跃提案（声明 S02，并写入 S02 的场景文档 delta）；提案集合为 P_IDS。 */
export async function fixtureL(entry, tag) {
  const fx = await fixtureP(entry, tag, { withEntry: true });
  const { root } = fx;
  put(root, 'logos/logos-project.yaml', 'project:\n  name: "setf-smoke"\nmodules:\n  - id: core\n    name: Core\n    lifecycle: launched\nscenario_counter:\n  next_id: 40\nresource_index: []\n');
  put(root, 'logos/resources/test/core-S01-test-cases.md', `${table(['UT-S01-01', 'UT-S01-02'])}\n## 主链路用例\n\n- UT-S01-01\n`);
  put(root, 'logos/resources/test/core-S02-test-cases.md', table(['UT-S02-01', 'UT-S02-02']));
  put(root, 'logos/resources/test/core-S03-test-cases.md', table(['UT-S03-01']));
  put(root, 'src/core.ts', 'export const core = 1;\n');
  // 入口之前先把收到的清单变量原文记到项目外
  put(root, 'tools/capture-eligible.mjs',
    `import fs from 'node:fs';\nfs.writeFileSync(${JSON.stringify(fx.eligibleRaw)}, process.env.OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS ?? '<unset>');\n`);
  editConfig(root, cfg => {
    cfg.verify = {
      ...(cfg.verify ?? {}), result_path: RESULTS, sandbox_mode: 'off',
      pre_run_command: 'node tools/capture-eligible.mjs && node scripts/run-tests.mjs', layered: { enabled: true },
    };
  });
  const ignorePath = join(root, '.gitignore');
  writeFileSync(ignorePath, `${existsSync(ignorePath) ? readFileSync(ignorePath, 'utf8').replace(/\n*$/, '\n') : ''}node_modules\n`);
  await git(root, ['init', '-q']);
  await git(root, ['add', '-A']);
  await git(root, ['commit', '-q', '-m', 'setf fixture']);
  await cli(entry, root, ['change', PROPOSAL]);
  const proposalPath = join(root, 'logos/changes', PROPOSAL, 'proposal.md');
  const content = readFileSync(proposalPath, 'utf8');
  // 声明的写法：场景编号写成含 id 与非空 reason 的对象
  const yaml = 'schema: openlogos/affected-scenarios@1\nassessment: assessed\nshared_change: false\nscenarios:\n  - id: S02\n    reason: 夹具声明 S02 受波及\n';
  const next = content.replace(/(## 受影响场景\s*\n+```yaml\n)[\s\S]*?(```)/, (_m, open, close) => `${open}${yaml}${close}`);
  if (next === content) throw new Error('proposal.md 中找不到可改写的「受影响场景」段');
  writeFileSync(proposalPath, next);
  put(root, join('logos/changes', PROPOSAL, S02_DELTA_REL), S02_DELTA);
  put(root, 'src/core.ts', 'export const core = 2;\n');
  return fx;
}

/** 失败证据：本用例每条命令的完整输出，及各夹具的清单原文、启动记录、哨兵目录清单与结果文件原文；文件不存在时写明缺失。 */
export function failureArtifacts(fixtures = CASE_FIXTURES, trace = CASE_TRACE) {
  const lines = [];
  const raw = (path, missing) => (existsSync(path) ? readFileSync(path, 'utf8') : missing);
  for (const fx of fixtures) {
    lines.push(`artifact.fixture[${fx.tag}].eligible_raw=${raw(fx.eligibleRaw, '（缺失：入口没有经 verify 被调用，没有记下清单原文）')}`);
    lines.push(`artifact.fixture[${fx.tag}].launches=${raw(fx.launches, '（缺失：测试框架没有被启动，没有启动记录）')}`);
    lines.push(`artifact.fixture[${fx.tag}].sentinels=${existsSync(fx.sentinels) ? JSON.stringify(readdirSync(fx.sentinels).sort()) : '（缺失：哨兵目录不存在）'}`);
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
export const IDENTITY_CASE = 'SMOKE-core-380';

/** 批准版本、全局版本、部署回执与源码候选版本四者必须相等；只有关系式相等而版本不是批准版本时同样判不符。 */
export function approvedVersionProblem(installed, receipt, source, approved = APPROVED_VERSION) {
  const mismatch = [];
  if (installed !== approved) mismatch.push(`全局 --version=${installed}`);
  if (receipt?.candidate_version !== approved) mismatch.push(`部署回执 candidate_version=${receipt?.candidate_version ?? null}`);
  if (source !== approved) mismatch.push(`源码候选版本=${source}`);
  return mismatch.length > 0 ? `装入的版本不是本次批准的目标版本 ${approved}：${mismatch.join('；')}` : null;
}
/** 帮助文字中出现的选项（去重、升序）。 */
export const helpOptions = text => [...new Set(text.match(/--[a-z][a-z-]*/g) ?? [])].sort();

const check = (ok, message, evidence) => { if (!ok) throw fail(message, evidence); };
const selectJson = (entry, cwd, args, eligible) => cli(entry, cwd, ['select-tests', ...args, '--format', 'json'], { eligible, json: true });

export const CASES = {
  'SMOKE-core-380': async (entry) => {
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
    const help = await cli(entry, tempDir('help'), ['select-tests', '--help']);
    const options = helpOptions(help.stdout);
    evidence.push(`select_tests_help_options=${JSON.stringify(options)}`);
    if (!same(options, ['--exclude', '--format', '--include'])) problems.push(`select-tests --help 列出的选项为 ${JSON.stringify(options)}，预期恰为 --include、--exclude、--format`);
    if (problems.length > 0) throw fail(problems.join('；'), evidence);
    return { detail: `安装态版本等于批准的 ${APPROVED_VERSION}，并与回执、源码候选版本一致；入口与回执一致，payloadHash 与资源摘要自洽；select-tests 命令在位`, evidence };
  },

  'SMOKE-core-381': async (entry) => {
    const fx = await fixtureP(entry, 'select');
    const evidence = [];
    const ts = ['--include', '*.test.ts'];
    const list = JSON.stringify(['UT-S01-01', 'UT-S02-01']);
    const atRoot = (await selectJson(entry, fx.root, ts, list)).data;
    evidence.push(`root=${JSON.stringify(atRoot)}`);
    check(atRoot.narrowed === true && atRoot.reason === null, '项目根：预期已收窄且 reason 为 null', evidence);
    check(same(atRoot.files, [SPACED, 'tests/s01.test.ts']), `项目根：files 为 ${JSON.stringify(atRoot.files)}，预期恰为含空格目录下的 s02 与 s01 两个测试文件（不含快照与夹具）`, evidence);
    check(same(atRoot.missing_ids, []), '项目根：missing_ids 应为空', evidence);
    const inTests = (await selectJson(entry, join(fx.root, 'tests'), ts, list)).data;
    evidence.push(`tests_dir=${JSON.stringify(inTests)}`);
    check(same(inTests.files, ['order flow/s02.test.ts', 's01.test.ts']), `tests 目录中执行：files 为 ${JSON.stringify(inTests.files)}，预期相对于当前目录`, evidence);
    const py = (await selectJson(entry, fx.root, ['--include', 'test_*.py'], JSON.stringify(['UT-S04-01']))).data;
    evidence.push(`python=${JSON.stringify(py)}`);
    check(py.narrowed === true && same(py.files, ['tests/test_py_a.py']), `下划线写法：files 为 ${JSON.stringify(py.files)}，预期恰为 tests/test_py_a.py`, evidence);
    return { detail: '有清单时输出恰好覆盖清单的测试文件：不含快照与夹具，子目录中路径相对当前目录，下划线写法可被找到', evidence };
  },

  'SMOKE-core-382': async (entry) => {
    const fx = await fixtureP(entry, 'notnarrow');
    const outsideProject = tempDir('noproject');
    const evidence = [];
    const ts = ['--include', '*.test.ts'];
    const steps = [
      ['没有清单', fx.root, ts, undefined, 'no_eligible_list'],
      ['清单中有找不到的编号', fx.root, ts, JSON.stringify(['UT-S01-01', 'UT-S09-99']), 'ids_not_found'],
      ['没有 --include', fx.root, [], JSON.stringify(['UT-S01-01']), 'include_missing'],
      ['不在项目之内', outsideProject, ts, JSON.stringify(['UT-S01-01']), 'project_not_found'],
    ];
    for (const [name, cwd, args, eligible, reason] of steps) {
      const data = (await selectJson(entry, cwd, args, eligible)).data;
      evidence.push(`${reason}=${JSON.stringify(data)}`);
      check(data.narrowed === false && same(data.files, []), `${name}：预期不收窄且 files 为空`, evidence);
      check(data.reason === reason, `${name}：reason 为 ${data.reason}，预期 ${reason}`, evidence);
      if (reason === 'ids_not_found') check(same(data.missing_ids, ['UT-S09-99']), `${name}：missing_ids 为 ${JSON.stringify(data.missing_ids)}，预期恰为 UT-S09-99`, evidence);
    }
    return { detail: '没有清单、清单中有找不到的编号、没有 --include、不在项目之内时都不收窄，退出码 0', evidence };
  },

  'SMOKE-core-383': async (entry) => {
    const fx = await fixtureP(entry, 'empty', { withEntry: true, forward: false });
    const evidence = [];
    const command = (await selectJson(entry, fx.root, ['--include', '*.test.ts'], '[]')).data;
    evidence.push(`command=${JSON.stringify(command)}`);
    check(command.narrowed === true && command.reason === null && same(command.eligible_ids, []) && same(command.files, []),
      '命令：空清单预期为已收窄、reason 为 null、eligible_ids 与 files 都为空', evidence);
    for (const [name, path] of [['命令可用', undefined], ['PATH 中没有 openlogos', pathWithoutOpenlogos(fx)]]) {
      resetRecords(fx);
      seedOldResult(fx);
      await runEntry(fx, { eligible: '[]', path });
      const recorded = launches(fx);
      const rows = resultRows(fx);
      evidence.push(`${name}: launches=${JSON.stringify(recorded)} sentinels=${JSON.stringify(allSentinels(fx))} results=${JSON.stringify(rows)}`);
      check(recorded.length === 0, `${name}：测试框架被启动了 ${recorded.length} 次，预期不启动`, evidence);
      check(allSentinels(fx).length === 0, `${name}：有用例或文件被执行：${JSON.stringify(allSentinels(fx))}`, evidence);
      check(rows !== null && rows.length === 0, `${name}：结果文件预期存在且为零行，实际为 ${JSON.stringify(rows)}`, evidence);
    }
    return { detail: '空清单时命令返回已收窄且文件为空；入口不启动测试框架并把结果文件清空为零行，选文件命令不可用时相同', evidence };
  },

  'SMOKE-core-384': async (entry) => {
    const fx = await fixtureL(entry, 'layered');
    const evidence = [];
    // 对照：不设置清单执行一次入口，未被选中的文件应被 vitest 发现并加载，否则夹具无区分力
    await runEntry(fx, { eligible: undefined });
    evidence.push(`control.sentinels=${JSON.stringify(allSentinels(fx))}`);
    check(allSentinels(fx).includes('LOAD-other'), '对照步骤：不收窄时 other/tests/s01.test.ts 未被 vitest 发现，夹具无区分力', evidence);
    check(allSentinels(fx).includes('UT-S03-01') && allSentinels(fx).includes('UT-S01-02') && allSentinels(fx).includes('S01-NOID'),
      '对照步骤：不收窄时清单外的用例应当被执行', evidence);

    resetRecords(fx);
    seedOldResult(fx);
    const run = await cli(entry, fx.root, ['verify', '--format', 'json'], { json: true, path: shimPath(fx) });
    const data = run.data;
    const eligibleRaw = existsSync(fx.eligibleRaw) ? readFileSync(fx.eligibleRaw, 'utf8') : null;
    const recorded = launches(fx);
    const sentinelNames = allSentinels(fx);
    const rows = resultRows(fx);
    evidence.push(`gate=${JSON.stringify(data.gate)}`, `eligible_raw=${eligibleRaw}`, `launches=${JSON.stringify(recorded)}`,
      `sentinels=${JSON.stringify(sentinelNames)}`, `results=${JSON.stringify(rows)}`, `outside_result_count=${data.layers?.outside_result_count}`,
      `warnings=${JSON.stringify((data.warnings ?? []).map(w => w.code))}`);
    check(data.gate?.result === 'PASS', `gate.result 为 ${data.gate?.result}（${data.gate?.reason ?? ''}），预期 PASS`, evidence);
    let received = null;
    try { received = JSON.parse(eligibleRaw); } catch { /* 下方判定 */ }
    check(Array.isArray(received) && same([...received].sort(), P_IDS), `入口收到的清单为 ${eligibleRaw}，预期恰为 ${P_IDS.join('、')}`, evidence);
    check(recorded.length === 1, `测试框架被启动了 ${recorded.length} 次，预期恰好一次`, evidence);
    let selected = null;
    try { selected = JSON.parse(recorded[0].selected); } catch { /* 下方判定 */ }
    check(same(selected, [SPACED, 'tests/s01.test.ts']), `交付的选中文件为 ${recorded[0].selected}，预期恰为两个元素（含空格的路径是一个元素，tests/s03.test.ts 不在其中）`, evidence);
    check(recorded[0].reset === '1' && recorded[0].result_lines === 0, `启动时 OPENLOGOS_TEST_RESULTS_RESET=${recorded[0].reset}、结果文件 ${recorded[0].result_lines} 行，预期为 1 与 0`, evidence);
    check(same(sentinelNames, P_IDS), `执行与加载哨兵为 ${JSON.stringify(sentinelNames)}，预期恰为 ${P_IDS.join('、')}：同文件同分组的 UT-S01-02 与无编号用例、UT-S03-01 不应执行，other/tests/s01.test.ts 不应被加载`, evidence);
    check(rows !== null && same(rows.map(r => r.id).sort(), P_IDS), `结果文件中的编号为 ${JSON.stringify(rows?.map(r => r.id))}，预期恰为这三个编号各一条（两个文件的结果都在）`, evidence);
    check(data.layers?.outside_result_count === 0, `layers.outside_result_count 为 ${data.layers?.outside_result_count}，预期 0`, evidence);
    check(!(data.warnings ?? []).some(w => w.code === 'layered_runner_not_narrowed'), '出现了 layered_runner_not_narrowed 警告', evidence);
    // 本仓 cli/node_modules 只读取、不修改：vitest 的缓存留在一次性项目内
    const dependencyProblems = fixtureDependencyProblems(fx.root, { ranVitest: true });
    evidence.push(`fixture_dependency_problems=${JSON.stringify(dependencyProblems)}`);
    check(dependencyProblems.length === 0, `一次性项目的依赖接法不符合「本仓 cli/node_modules 只读」：${dependencyProblems.join('；')}`, evidence);
    return { detail: '分层收窄的 verify 经模板入口只加载选中的两个文件、只执行其中清单内的三条用例，结果都保留', evidence };
  },
};
export const SELECT_TESTS_SMOKE_IDS = Object.keys(CASES);

/**
 * 逐例分派。安装态身份用例（SMOKE-core-380）是其余用例的前置条件：它失败时保留身份校验明细，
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
    console.log(`按清单选测试文件安装态 smoke 不适用于环境 ${TARGET_ENV}，已写显式 skip`);
    process.exit(0);
  }
  // ② 适用窗口
  if (activeChange() !== SLUG && process.env.OPENLOGOS_SETF_SMOKE !== '1') {
    exitNotApplicable(OWNED, {
      reason: `非本案安装态验收窗口：需活跃变更 ${SLUG} 或 OPENLOGOS_SETF_SMOKE=1`,
      missing: ['active-change', 'OPENLOGOS_SETF_SMOKE'], environment: ENVIRONMENT, repoRoot,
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
