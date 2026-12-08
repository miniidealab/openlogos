#!/usr/bin/env node
/**
 * SMOKE-core-441～SMOKE-core-445：0.16.41 按清单选文件扩展到 jest 与 JUnit 的**安装态**取证（提案 test-runners-jest-junit）。
 * 规格：logos/resources/test/smoke/core-smoke-test-cases.md「OpenLogos 0.16.41 jest 与 JUnit 入口安装态 smoke（SMOKE-core-441～445）」；
 * 部署：core-01-deployment-plan.md「OpenLogos 0.16.41 本机测试环境发布（test-runners-jest-junit）」。
 *
 *   - SMOKE-core-441：安装态版本、制品身份与随包模板（六个代码块与本仓逐字相同，技能第四步含 jest 与 Maven / Gradle 指引）。
 *   - SMOKE-core-442：jest 项目经全局 CLI 按清单收窄；空清单不启动 jest。
 *   - SMOKE-core-443：Maven 项目按清单收窄，以 POM 的排除规则为上界。
 *   - SMOKE-core-444：Gradle 项目同一工作区连续四轮（含 JUnit 4 经 Vintage）。
 *   - SMOKE-core-445：拿不准时（清单编号在源码里找不到）两个项目都执行原测试命令。
 *
 * **模板来源**：全部行为用例都从**全局包内**的 spec/test-results.md 各小节代码块逐字取出模板，只替换入口开头的项目配置常量。
 * 入口经 PATH 调用 `openlogos select-tests`：runner 在 PATH 最前放一个转发脚本，把 `openlogos` 指向被测入口（真实运行时即全局入口），
 * 保证选文件命令与被测安装态是同一份。
 *
 * **入口判断次序**（与此前各版安装态 runner 相同）：
 *   ① 宿主已指定 OPENLOGOS_SMOKE_ENV 且不是 test → 为全部 owned ID 写带原因的显式 skip（env-not-test），以 0 退出；
 *   ② 适用窗口：活跃变更为本提案，或 OPENLOGOS_TRJ_SMOKE=1；窗口外写 skip；
 *   ③ 部署前置：没有本提案在 test 的成功 deploy 写显式 skip；有记录时回执须同一 deploy_id、result=done、environment=test、
 *      candidate_version 等于源码候选版本与 APPROVED_VERSION、entry_realpath 为非空绝对路径，否则 fail。
 *
 * 子进程（全局 CLI、入口、jest、mvn、gradle）在独立进程组中运行，每次限时 120 秒（OPENLOGOS_TRJ_SMOKE_CHILD_TIMEOUT_MS 只能缩短），
 * 到时对整个进程组 SIGKILL 并判 fail、不重试。缺少 java、mvn 或 gradle 时对应用例判 fail 并写明缺少的命令。
 * 全部写入只在一次性目录内，结束即删除；Maven / Gradle 离线优先，缺依赖时联网下载到本机仓库与缓存；对全局安装态只读。
 * 环境变量一律使用 OPENLOGOS_TRJ_ 前缀。
 */
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import * as nodeFs from 'node:fs';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { exitNotApplicable, recordSmokeNotApplicable } from './lib/smoke-not-applicable.mjs';
import { assetManifestVerdict, candidateVersion, installedVersionProblem, receiptEntryProblem, writeAll } from './smoke-runner-discovery.js';
import { resolveGlobalEntry } from './smoke-verify-git-local-only.js';

export const SLUG = 'test-runners-jest-junit';
/** 本次批准的目标版本（需求 AC-TEST-RUNNERS-13）：装入其他版本号时不算达成。 */
export const APPROVED_VERSION = '0.16.41';
export const OWNED = ['SMOKE-core-441', 'SMOKE-core-442', 'SMOKE-core-443', 'SMOKE-core-444', 'SMOKE-core-445'];
const ENVIRONMENT = 'local-global-temp-project';
const DEPLOY_LEDGER = 'logos/.openlogos-runtime/deployments.jsonl';
const DEPLOY_RECEIPT = 'logos/.openlogos-runtime/local-install/last-deploy.json';
const DEPLOY_ENV = 'test';
const RESULTS = 'logos/resources/verify/test-results.jsonl';
const SECTION = '## 按清单选文件的测试入口：jest 与 JUnit（test-runners-jest-junit）';
export const HEADINGS = {
  jestEntry: '### Node 入口（jest）',
  jestEnvironment: '### jest 测试环境（`scripts/openlogos-jest-environment.cjs`）',
  listener: '### Java 结果监听器（`OpenLogosTestExecutionListener.java`）',
  filter: '### Java 发现后过滤器（`OpenLogosPostDiscoveryFilter.java`）',
  jsonStrings: '### Java 清单解析（`JsonStrings.java`）',
  javaEntry: '### Node 入口（Maven / Gradle）',
};
const TS_REPORTER_HEADING = '### TypeScript (vitest / jest)';
const CHILD_TIMEOUT_MS = (() => {
  const v = Number(process.env.OPENLOGOS_TRJ_SMOKE_CHILD_TIMEOUT_MS);
  return Number.isFinite(v) && v > 0 && v < 120_000 ? v : 120_000;
})();

const repoRoot = process.cwd();
const resultPath = resolve(repoRoot, process.env.OPENLOGOS_SMOKE_RESULT_PATH || 'logos/resources/verify/smoke-results.jsonl');
const TARGET_ENV = process.env.OPENLOGOS_SMOKE_ENV || null;
/** jest 与 TypeScript 编译器取自本仓 cli 的开发依赖（只读链接，不在项目里安装）。 */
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
const tempDir = tag => { const d = realpathSync(mkdtempSync(join(tmpdir(), `openlogos-smoke-trj-${tag}-`))); scopes.push(d); return d; };
function put(root, rel, content) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
}
const readLines = path => (existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : []);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sorted = list => [...list].sort();

const GIT_LOCATION_ENV_KEYS = [
  'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_COMMON_DIR',
  'GIT_NAMESPACE', 'GIT_PREFIX', 'GIT_CEILING_DIRECTORIES', 'GIT_CONFIG', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_SYSTEM',
  'GIT_CONFIG_COUNT', 'GIT_CONFIG_PARAMETERS',
];
/** 子进程环境：不带入宿主的 smoke / verify / guard 测试变量、git 定位变量与外层测试框架的变量。 */
export function cleanEnv(extra = {}) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key === 'OPENLOGOS_SMOKE_RESULT_PATH' || key === 'OPENLOGOS_SMOKE_ENV' || key === 'OPENLOGOS_SMOKE_MODULE' || key.startsWith('OPENLOGOS_TRJ_')) delete env[key];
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
const cli = (entry, cwd, args) => expectRun(`全局 CLI ${args.join(' ')}`, process.execPath, [entry, ...args], { cwd, env: cleanEnv() });

const fail = (message, evidence = []) => Object.assign(new Error(message), { evidence });
const check = (ok, message, evidence) => { if (!ok) throw fail(message, evidence); };

/** 规范文本中标题恰好出现一次，取其后第一个代码块的正文（遇到下一个标题仍未见代码块则报错）。 */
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
function replaceOnce(text, pattern, replacement, what) {
  const count = (text.match(new RegExp(pattern.source, `${pattern.flags.replace('g', '')}g`)) ?? []).length;
  if (count !== 1) throw new Error(`模板中「${what}」出现 ${count} 次，期望恰好 1 次`);
  return text.replace(pattern, () => replacement);
}
/** 入口原文，只替换开头的原测试命令常量。 */
const entryWith = (template, baseCommand) =>
  replaceOnce(template, /^const BASE_COMMAND = .*$/m, `const BASE_COMMAND = ${JSON.stringify(baseCommand)};`, 'BASE_COMMAND');

function packageRoot(entry) {
  let dir = dirname(entry);
  for (let i = 0; i < 8; i += 1) {
    if (existsSync(join(dir, 'package.json')) && existsSync(join(dir, 'asset-manifest.json'))) return dir;
    dir = dirname(dir);
  }
  return null;
}
/**
 * 随包规范与技能所在的根：安装包内为包根（打包时把 spec/、skills/ 放在包根）；
 * 以源码树构建的入口（cli/dist/index.js，只用于试跑分派函数）没有包内副本，取 cli 的上一级（仓库根）。
 */
export function assetRoot(pkg) {
  if (existsSync(join(pkg, 'spec', 'test-results.md'))) return pkg;
  const parent = dirname(pkg);
  if (existsSync(join(pkg, 'src')) && existsSync(join(parent, 'spec', 'test-results.md'))) return parent;
  return pkg;
}
/** 被测入口所在安装包内的规范全文。 */
function packageSpec(entry) {
  const pkg = packageRoot(entry);
  if (!pkg) throw new Error(`无法从 ${entry} 定位安装包根`);
  const path = join(assetRoot(pkg), 'spec', 'test-results.md');
  if (!existsSync(path)) throw new Error(`安装包内缺少 ${path}`);
  return { pkg, path, text: readFileSync(path, 'utf8') };
}

/** 缺少的构建命令（java、mvn、gradle）。 */
function missingCommands(names) {
  return names.filter(name => spawnSync('sh', ['-c', `command -v ${name}`], { encoding: 'utf8', env: cleanEnv() }).status !== 0);
}
const requireCommands = names => {
  const missing = missingCommands(names);
  if (missing.length > 0) throw new Error(`缺少命令：${missing.join('、')}（本机测试环境须具备 java、mvn、gradle）`);
};

/** 项目外记录区：调用记录、转发脚本目录（PATH 最前的 openlogos 指向被测入口）。 */
function outsideOf(entry, tag) {
  const dir = tempDir(`${tag}-out`);
  const shim = join(dir, 'bin');
  mkdirSync(shim);
  const script = join(shim, 'openlogos');
  writeFileSync(script, `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(entry)} "$@"\n`);
  chmodSync(script, 0o755);
  return { dir, shim, calls: join(dir, 'calls.log'), launches: join(dir, 'launches.log') };
}
const callsOf = out => readLines(out.calls);
const resultIds = root => readLines(join(root, RESULTS)).map(l => JSON.parse(l).id);
const resultRows = root => readLines(join(root, RESULTS)).map(l => JSON.parse(l));
function resetRecords(fx) {
  rmSync(fx.out.calls, { force: true });
  rmSync(fx.out.launches, { force: true });
}
/** 经入口运行一轮。 */
const runEntry = (fx, eligible, label) => expectRun(`${fx.tag} 入口 ${label ?? eligible}`, process.execPath, ['scripts/run-tests.mjs'], {
  cwd: fx.root,
  env: cleanEnv({ PATH: `${fx.out.shim}${delimiter}${process.env.PATH ?? ''}`, OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS: eligible, TRJ_CALLS: fx.out.calls }),
});

/** 启动记录程序：记下一次启动后原样转交 `command`。 */
const LAUNCH_RECORDER = `const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const [logFile, ...command] = process.argv.slice(2);
fs.appendFileSync(logFile, 'launch\\n');
const r = spawnSync(command[0], command.slice(1), { stdio: 'inherit' });
process.exit(r.status ?? 1);
`;

/** 夹具 JP（jest）：jest 与 jest-environment-node 只读链接到本仓 cli 的开发依赖；reporter 为 TypeScript 模板转成 CommonJS。 */
export function fixtureJP(entry, spec) {
  const out = outsideOf(entry, 'jp');
  const root = tempDir('jp');
  const fx = { tag: 'JP', root, out };
  CASE_FIXTURES.push(fx);
  for (const name of ['jest', 'jest-environment-node']) {
    const source = join(CLI_MODULES, name);
    if (!existsSync(source)) throw new Error(`本仓 cli 开发依赖中缺少 ${name}（${source}）`);
    mkdirSync(join(root, 'node_modules'), { recursive: true });
    symlinkSync(source, join(root, 'node_modules', name), 'dir');
  }
  const ts = createRequire(join(CLI_MODULES, 'typescript', 'package.json'))('typescript');
  const reporter = replaceOnce(codeBlock(spec, TS_REPORTER_HEADING), /^function reportResult\(/m, 'export function reportResult(', 'function reportResult');
  put(root, 'logos/logos.config.json', `${JSON.stringify({ name: 'jp', sourceRoots: { test: ['tests'] } }, null, 2)}\n`);
  put(root, 'jest.config.cjs', `module.exports = {\n  testEnvironment: '<rootDir>/scripts/openlogos-jest-environment.cjs',\n  cacheDirectory: ${JSON.stringify(join(out.dir, 'jest-cache'))},\n};\n`);
  put(root, 'scripts/openlogos-jest-environment.cjs', codeBlock(spec, HEADINGS.jestEnvironment));
  put(root, 'scripts/launch-recorder.cjs', LAUNCH_RECORDER);
  put(root, 'scripts/run-tests.mjs', entryWith(codeBlock(spec, HEADINGS.jestEntry),
    [process.execPath, 'scripts/launch-recorder.cjs', out.launches, process.execPath, 'node_modules/jest/bin/jest.js']));
  put(root, 'tests/helpers/reporter.js', ts.transpileModule(reporter, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText);
  const header = "const fs = require('node:fs');\nconst { reportResult } = require('./helpers/reporter.js');\nconst rec = s => fs.appendFileSync(process.env.TRJ_CALLS, s + '\\n');\n";
  const body = id => `() => { rec('${id}'); reportResult('${id}', 'pass'); }`;
  put(root, 'tests/a.test.js', `${header}describe('UT-S01-01 分组', () => {\n  test('UT-S01-01 first', ${body('UT-S01-01')});\n  test('UT-S01-02 second', ${body('UT-S01-02')});\n});\ntest('no id test', () => rec('noid'));\n`);
  put(root, 'tests/b.test.js', `${header}rec('load-b');\ntest('UT-S02-01 b', ${body('UT-S02-01')});\n`);
  return fx;
}

const JAVA_LOG = 'static void log(String s) { try { java.nio.file.Files.write(java.nio.file.Paths.get(System.getenv("TRJ_CALLS")), (s + "\\n").getBytes(java.nio.charset.StandardCharsets.UTF_8), java.nio.file.StandardOpenOption.CREATE, java.nio.file.StandardOpenOption.APPEND); } catch (java.io.IOException e) { throw new java.io.UncheckedIOException(e); } }';
const A_TEST = `package demo;

import org.junit.jupiter.api.*;

class ATest {
    ${JAVA_LOG}

    @BeforeAll static void beforeAll() { log("beforeAll-ATest"); }

    @Test void UT_S01_01_plain() { log("UT-S01-01"); }

    @RepeatedTest(2) void UT_S01_02_repeated() { log("UT-S01-02"); }

    @Test void noIdTest() { log("noid"); }
}
`;
const REMOTE_TEST = `package demo;

import org.junit.jupiter.api.*;

class RemoteServiceTest {
    ${JAVA_LOG}

    @Test void UT_S01_03_remote() { log("UT-S01-03"); }
}
`;
const LEGACY_TEST = `package demo;

import org.junit.Test;

public class LegacyTest {
    ${JAVA_LOG}

    @Test public void UT_S02_01_legacy() { log("UT-S02-01"); }
}
`;
const POM = `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <groupId>demo</groupId>
  <artifactId>jm</artifactId>
  <version>1</version>
  <properties>
    <maven.compiler.release>17</maven.compiler.release>
    <project.build.sourceEncoding>UTF-8</project.build.sourceEncoding>
  </properties>
  <dependencyManagement>
    <dependencies>
      <dependency><groupId>org.junit</groupId><artifactId>junit-bom</artifactId><version>5.10.1</version><type>pom</type><scope>import</scope></dependency>
    </dependencies>
  </dependencyManagement>
  <dependencies>
    <dependency><groupId>org.junit.jupiter</groupId><artifactId>junit-jupiter</artifactId><scope>test</scope></dependency>
    <dependency><groupId>org.junit.platform</groupId><artifactId>junit-platform-launcher</artifactId><scope>test</scope></dependency>
  </dependencies>
  <build>
    <plugins>
      <plugin>
        <groupId>org.apache.maven.plugins</groupId>
        <artifactId>maven-surefire-plugin</artifactId>
        <version>3.5.6</version>
        <configuration><excludes><exclude>**/RemoteServiceTest.java</exclude></excludes></configuration>
      </plugin>
    </plugins>
  </build>
</project>
`;
const BUILD_GRADLE = `plugins { id 'java' }
repositories { mavenCentral() }
dependencies {
    testImplementation platform('org.junit:junit-bom:5.10.1')
    testImplementation 'org.junit.jupiter:junit-jupiter'
    testImplementation 'org.junit.platform:junit-platform-launcher'
    testImplementation 'junit:junit:4.13.2'
    testRuntimeOnly 'org.junit.vintage:junit-vintage-engine'
}
test { useJUnitPlatform() }
`;

/** 「JUnit 的接法」第 3 步：三个类与两个注册文件。 */
function putJavaTemplates(root, spec) {
  put(root, 'src/test/java/openlogos/OpenLogosTestExecutionListener.java', codeBlock(spec, HEADINGS.listener));
  put(root, 'src/test/java/openlogos/OpenLogosPostDiscoveryFilter.java', codeBlock(spec, HEADINGS.filter));
  put(root, 'src/test/java/openlogos/JsonStrings.java', codeBlock(spec, HEADINGS.jsonStrings));
  put(root, 'src/test/resources/META-INF/services/org.junit.platform.launcher.TestExecutionListener', 'openlogos.OpenLogosTestExecutionListener\n');
  put(root, 'src/test/resources/META-INF/services/org.junit.platform.launcher.PostDiscoveryFilter', 'openlogos.OpenLogosPostDiscoveryFilter\n');
}
/**
 * 预热：解析正式测试命令需要的全部依赖（不只是编译依赖）。离线优先；离线失败（本机仓库 / 缓存缺依赖）时联网补齐一次。
 *   - Maven：以「清单为空的收窄」执行一次 test（过滤器排除全部方法，不运行任何测试方法），surefire 与它选用的
 *     JUnit Platform provider、测试运行期依赖都在这一步解析；
 *   - Gradle：以项目外的初始化脚本编译测试并解析 testRuntimeClasspath（含 testRuntimeOnly 的 Vintage）。
 *     不以空清单执行 test：Gradle 9 在有测试源码却没有发现任何测试时令测试任务失败（failOnNoDiscoveredTests）。
 */
const WARM_ENV = { OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS: '[]', OPENLOGOS_SELECTED_TEST_FILES: '["openlogos-warm"]' };
const GRADLE_WARM_INIT = `allprojects { p ->
    p.plugins.withId('java') {
        p.tasks.register('openlogosResolveTestRuntime') {
            dependsOn 'testClasses'
            def classpath = p.configurations.named('testRuntimeClasspath')
            doLast { println("openlogos-warm: \${classpath.get().files.size()} files") }
        }
    }
}
`;
async function warm(fx, offline, online) {
  const env = cleanEnv({ TRJ_CALLS: fx.out.calls, ...WARM_ENV });
  const first = await runChild(offline[0], offline.slice(1), { cwd: fx.root, env });
  CASE_TRACE.push({ label: `${fx.tag} 离线预热`, args: offline, status: first.status ?? null, signal: first.signal ?? null, timedOut: first.timedOut === true, stdout: first.stdout || '', stderr: first.stderr || '' });
  if (first.status === 0) return;
  await expectRun(`${fx.tag} 联网补齐依赖`, online[0], online.slice(1), { cwd: fx.root, env });
}

/** 夹具 JM（Maven + JUnit 5，surefire 排除 RemoteServiceTest），离线优先。 */
export async function fixtureJM(entry, spec) {
  requireCommands(['java', 'mvn']);
  const out = outsideOf(entry, 'jm');
  const root = tempDir('jm');
  const fx = { tag: 'JM', root, out };
  CASE_FIXTURES.push(fx);
  put(root, 'logos/logos.config.json', `${JSON.stringify({ name: 'jm', sourceRoots: { test: ['src/test/java'] } }, null, 2)}\n`);
  put(root, 'pom.xml', POM);
  putJavaTemplates(root, spec);
  put(root, 'src/test/java/demo/ATest.java', A_TEST);
  put(root, 'src/test/java/demo/RemoteServiceTest.java', REMOTE_TEST);
  put(root, 'scripts/run-tests.mjs', entryWith(codeBlock(spec, HEADINGS.javaEntry), ['mvn', '-o', '-q', 'test']));
  await warm(fx, ['mvn', '-o', '-q', 'test'], ['mvn', '-q', 'test']);
  rmSync(join(root, RESULTS), { force: true });
  return fx;
}

/** 夹具 JG（Gradle + JUnit 5 + JUnit 4 经 Vintage），原测试命令为 gradle test --rerun（离线优先）。 */
export async function fixtureJG(entry, spec) {
  requireCommands(['java', 'gradle']);
  const out = outsideOf(entry, 'jg');
  const root = tempDir('jg');
  const fx = { tag: 'JG', root, out };
  CASE_FIXTURES.push(fx);
  put(root, 'logos/logos.config.json', `${JSON.stringify({ name: 'jg', sourceRoots: { test: ['src/test/java'] } }, null, 2)}\n`);
  put(root, 'settings.gradle', "rootProject.name = 'jg'\n");
  put(root, 'build.gradle', BUILD_GRADLE);
  putJavaTemplates(root, spec);
  put(root, 'src/test/java/demo/ATest.java', A_TEST);
  put(root, 'src/test/java/demo/LegacyTest.java', LEGACY_TEST);
  put(root, 'scripts/run-tests.mjs', entryWith(codeBlock(spec, HEADINGS.javaEntry), ['gradle', '--offline', '-q', 'test', '--rerun']));
  const init = join(out.dir, 'warm.init.gradle');
  writeFileSync(init, GRADLE_WARM_INIT);
  const task = ['-q', '--init-script', init, 'openlogosResolveTestRuntime'];
  await warm(fx, ['gradle', '--offline', ...task], ['gradle', ...task]);
  return fx;
}

/** 失败证据：每个夹具的调用记录、结果文件与入口原文，以及本用例每次子进程调用的参数与完整输出。 */
export function failureArtifacts(fixtures = CASE_FIXTURES, trace = CASE_TRACE) {
  const lines = [];
  for (const fx of fixtures) {
    lines.push(`artifact.fixture[${fx.tag}].calls=${existsSync(fx.out.calls) ? readFileSync(fx.out.calls, 'utf8') : '（不存在）'}`);
    const results = join(fx.root, RESULTS);
    lines.push(`artifact.fixture[${fx.tag}].results=${existsSync(results) ? readFileSync(results, 'utf8') : '（不存在）'}`);
    const entryScript = join(fx.root, 'scripts/run-tests.mjs');
    lines.push(`artifact.fixture[${fx.tag}].entry_head=${existsSync(entryScript) ? readFileSync(entryScript, 'utf8').split('\n').slice(0, 8).join('\n') : '（不存在）'}`);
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
export const IDENTITY_CASE = 'SMOKE-core-441';

/** 批准版本、全局版本、部署回执与源码候选版本四者必须相等。 */
export function approvedVersionProblem(installed, receipt, source, approved = APPROVED_VERSION) {
  const mismatch = [];
  if (installed !== approved) mismatch.push(`全局 --version=${installed}`);
  if (receipt?.candidate_version !== approved) mismatch.push(`部署回执 candidate_version=${receipt?.candidate_version ?? null}`);
  if (source !== approved) mismatch.push(`源码候选版本=${source}`);
  return mismatch.length > 0 ? `装入的版本不是本次批准的目标版本 ${approved}：${mismatch.join('；')}` : null;
}

/** 一轮的判定：调用记录（排序后）与结果文件编号（排序后）都等于预期。 */
function expectRound(fx, label, { calls, results }, evidence) {
  const actualCalls = sorted(callsOf(fx.out));
  const actualResults = sorted(resultIds(fx.root));
  evidence.push(`${fx.tag}.${label}.calls=${JSON.stringify(actualCalls)}`, `${fx.tag}.${label}.results=${JSON.stringify(actualResults)}`);
  check(same(actualCalls, sorted(calls)), `${fx.tag} ${label}：调用记录应为 ${JSON.stringify(sorted(calls))}，实际 ${JSON.stringify(actualCalls)}`, evidence);
  if (results) check(same(actualResults, sorted(results)), `${fx.tag} ${label}：结果文件编号应为 ${JSON.stringify(sorted(results))}，实际 ${JSON.stringify(actualResults)}`, evidence);
}

export const CASES = {
  'SMOKE-core-441': async (entry) => {
    const evidence = [`entry_realpath=${entry}`];
    const problems = [];
    const onPath = spawnSync('sh', ['-c', 'command -v openlogos'], { encoding: 'utf8', env: cleanEnv() }).stdout.trim();
    evidence.push(`command_v=${onPath}`);
    let onPathReal = null;
    try { onPathReal = onPath ? realpathSync(onPath) : null; } catch { /* 下方判定 */ }
    evidence.push(`command_v_realpath=${onPathReal}`);
    if (onPathReal !== entry) problems.push(`PATH 上的 openlogos（${onPath || '无'}）不指向被测入口 ${entry}`);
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
    const { pkg, path, text } = packageSpec(entry);
    const manifest = JSON.parse(readFileSync(join(pkg, 'asset-manifest.json'), 'utf8'));
    const lib = await import(pathToFileURL(join(pkg, 'dist/lib/asset-manifest.js')).href);
    const verdict = assetManifestVerdict(lib.validateAssetManifest, manifest, pkg);
    evidence.push(...verdict.evidence);
    if (!verdict.ok) problems.push(verdict.problem);
    // 随包规范：新一节在，六个代码块与本仓同名小节逐字相同
    evidence.push(`package_spec=${path}`, `has_section=${text.split('\n').includes(SECTION)}`);
    if (!text.split('\n').includes(SECTION)) problems.push(`全局包内规范缺少「${SECTION}」一节`);
    const repoSpec = readFileSync(join(repoRoot, 'spec', 'test-results.md'), 'utf8');
    for (const [key, heading] of Object.entries(HEADINGS)) {
      let installed = null; let repo = null;
      try { installed = codeBlock(text, heading); } catch (e) { problems.push(`全局包内规范：${e instanceof Error ? e.message : String(e)}`); }
      try { repo = codeBlock(repoSpec, heading); } catch (e) { problems.push(`本仓规范：${e instanceof Error ? e.message : String(e)}`); }
      const equal = installed !== null && installed === repo;
      evidence.push(`block.${key}.identical=${equal}`);
      if (installed !== null && repo !== null && !equal) problems.push(`全局包内「${heading}」代码块与本仓不同`);
    }
    // 技能第四步含 jest 与 Maven / Gradle 的入口指引
    const skillPath = join(assetRoot(pkg), 'skills', 'code-implementor', 'SKILL.md');
    const skill = existsSync(skillPath) ? readFileSync(skillPath, 'utf8') : '';
    const start = skill.indexOf('**第四步：生成按清单选文件的测试入口**');
    const step = start >= 0 ? skill.slice(start, skill.indexOf('\n#### ', start) > 0 ? skill.indexOf('\n#### ', start) : undefined) : '';
    const words = ['jest 项目', 'Maven / Gradle', '--runTestsByPath', 'junit-platform-launcher', '--rerun'];
    const missingWords = words.filter(w => !step.includes(w));
    evidence.push(`skill=${skillPath}`, `skill_step4_found=${start >= 0}`, `skill_step4_missing=${JSON.stringify(missingWords)}`);
    if (start < 0) problems.push('全局包内 code-implementor 技能缺少第四步「生成按清单选文件的测试入口」');
    else if (missingWords.length > 0) problems.push(`全局包内 code-implementor 技能第四步缺少 ${missingWords.join('、')}`);
    check(problems.length === 0, problems.join('；'), evidence);
    return { detail: `安装态为批准版本 ${APPROVED_VERSION}，制品身份与回执一致；随包规范的六个 jest / JUnit 模板与本仓逐字相同，技能第四步含 jest 与 Maven / Gradle 指引`, evidence };
  },

  'SMOKE-core-442': async (entry) => {
    const { text } = packageSpec(entry);
    const fx = fixtureJP(entry, text);
    const evidence = [];
    // ① 只选 UT-S01-02
    await runEntry(fx, '["UT-S01-02"]');
    expectRound(fx, '①', { calls: ['UT-S01-02'], results: ['UT-S01-02'] }, evidence);
    check(readLines(fx.out.launches).length === 1, `JP ①：jest 应启动一次，实际 ${readLines(fx.out.launches).length} 次`, evidence);
    // ② 空清单：jest 未启动，结果文件为零行，入口以 0 退出
    resetRecords(fx);
    await runEntry(fx, '[]');
    evidence.push(`JP.②.launches=${readLines(fx.out.launches).length}`, `JP.②.results_exists=${existsSync(join(fx.root, RESULTS))}`);
    check(readLines(fx.out.launches).length === 0, 'JP ②：空清单时 jest 不应启动', evidence);
    check(existsSync(join(fx.root, RESULTS)) && resultIds(fx.root).length === 0, 'JP ②：空清单时结果文件应存在且为零行', evidence);
    check(callsOf(fx.out).length === 0, `JP ②：调用记录应为空，实际 ${JSON.stringify(callsOf(fx.out))}`, evidence);
    return { detail: 'jest 项目经全局 CLI 只执行 UT-S01-02（分组名带编号的 UT-S01-01 与 b.test.js 未加载）；空清单不启动 jest、结果文件为零行', evidence };
  },

  'SMOKE-core-443': async (entry) => {
    const { text } = packageSpec(entry);
    const fx = await fixtureJM(entry, text);
    const evidence = [];
    resetRecords(fx);
    await runEntry(fx, '["UT-S01-01"]');
    expectRound(fx, '①', { calls: ['beforeAll-ATest', 'UT-S01-01'], results: ['UT-S01-01'] }, evidence);
    resetRecords(fx);
    await runEntry(fx, '["UT-S01-02"]');
    expectRound(fx, '②', { calls: ['beforeAll-ATest', 'UT-S01-02', 'UT-S01-02'], results: ['UT-S01-02'] }, evidence);
    const row = resultRows(fx.root)[0];
    check(row?.status === 'pass', `JM ②：UT-S01-02 应为 pass，实际 ${JSON.stringify(row ?? null)}`, evidence);
    resetRecords(fx);
    await runEntry(fx, '["UT-S01-03"]');
    expectRound(fx, '③', { calls: [], results: [] }, evidence);
    return { detail: 'Maven 项目经全局 CLI 按清单收窄：UT-S01-01 一次、重复测试 UT-S01-02 两次合为一行 pass；POM 排除的 RemoteServiceTest 从未执行', evidence };
  },

  'SMOKE-core-444': async (entry) => {
    const { text } = packageSpec(entry);
    const fx = await fixtureJG(entry, text);
    const evidence = [];
    const rounds = [
      ['["UT-S01-01"]', ['beforeAll-ATest', 'UT-S01-01'], ['UT-S01-01']],
      ['["UT-S01-02"]', ['beforeAll-ATest', 'UT-S01-02', 'UT-S01-02'], ['UT-S01-02']],
      ['["UT-S01-02"]', ['beforeAll-ATest', 'UT-S01-02', 'UT-S01-02'], ['UT-S01-02']],
      ['["UT-S02-01"]', ['UT-S02-01'], ['UT-S02-01']],
    ];
    for (const [i, [eligible, calls, results]] of rounds.entries()) {
      resetRecords(fx);
      await runEntry(fx, eligible, `第 ${i + 1} 轮 ${eligible}`);
      expectRound(fx, `第${i + 1}轮`, { calls, results }, evidence);
    }
    return { detail: 'Gradle 项目同一工作区连续四轮，每轮只执行本轮清单（含 JUnit 4 的 UT-S02-01 经 Vintage），结果文件都是本轮的', evidence };
  },

  'SMOKE-core-445': async (entry) => {
    const { text } = packageSpec(entry);
    const jp = fixtureJP(entry, text);
    const jm = await fixtureJM(entry, text);
    const evidence = [];
    await runEntry(jp, '["UT-S09-99"]');
    const jpCalls = callsOf(jp.out);
    evidence.push(`JP.calls=${JSON.stringify(jpCalls)}`);
    for (const id of ['UT-S01-01', 'UT-S01-02', 'UT-S02-01', 'noid']) check(jpCalls.includes(id), `JP：找不到编号时应执行全部用例，调用记录缺少 ${id}`, evidence);
    resetRecords(jm);
    await runEntry(jm, '["UT-S09-99"]');
    const jmCalls = callsOf(jm.out);
    evidence.push(`JM.calls=${JSON.stringify(jmCalls)}`);
    for (const id of ['UT-S01-01', 'noid']) check(jmCalls.includes(id), `JM：找不到编号时应执行全部方法，调用记录缺少 ${id}`, evidence);
    check(jmCalls.filter(c => c === 'UT-S01-02').length === 2, `JM：UT-S01-02 应执行两次，实际 ${jmCalls.filter(c => c === 'UT-S01-02').length} 次`, evidence);
    return { detail: '清单编号在源码里找不到时，jest 与 Maven 项目都执行原测试命令、全部用例照常执行', evidence };
  },
};

export const TEST_RUNNERS_SMOKE_IDS = Object.keys(CASES);

/** 逐例分派。身份用例（SMOKE-core-441）是其余用例的前置条件：它失败时其余用例不执行，各写一条失败记录；其余用例各自建立夹具、互不依赖。 */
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
    console.log(`jest 与 JUnit 入口安装态 smoke 不适用于环境 ${TARGET_ENV}，已写显式 skip`);
    process.exit(0);
  }
  // ② 适用窗口
  if (activeChange() !== SLUG && process.env.OPENLOGOS_TRJ_SMOKE !== '1') {
    exitNotApplicable(OWNED, {
      reason: `非本案安装态验收窗口：需活跃变更 ${SLUG} 或 OPENLOGOS_TRJ_SMOKE=1`,
      missing: ['active-change', 'OPENLOGOS_TRJ_SMOKE'], environment: ENVIRONMENT, repoRoot,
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
