/**
 * OpenLogos 0.16.52 公开发布安装态夹具（SMOKE-core-470、471，core-smoke-test-cases.md
 * 「OpenLogos 0.16.52 公开发布 smoke」第二节）。
 *
 * 宿主与 Linux 容器走同一组断言：从 registry 装到一次性 prefix，再用该入口执行六个夹具。
 * 夹具只在一次性目录内运行，不执行人工专用命令 accept / approve，不联网（安装除外）。
 * runFixtures 接受任意 CLI 入口，供 runner 的隔离自测用本地构建的 CLI 验证断言本身。
 */
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { entryCommand, entryIdentityProblems, installedLayout, isIso8601 } from './public-release-checks.mjs';
import {
  checked, execute, InstallUnavailable, isolatedEnv, networkError, npmBin, readJson, requireExit,
} from './public-release-1621-install.mjs';

export const INIT_ALL_ASSETS = ['.claude/settings.json', '.opencode/plugins/openlogos.js', '.agents/plugins/openlogos/.codex-plugin/plugin.json'];
export const REFERENCE_DIRS = ['requirement', 'todolist', 'code', 'image', 'temp', 'note'];
const LEDGER = 'logos/.openlogos-runtime/deployments.jsonl';
const REGISTRY = ['logos', 'environments.yaml'].join('/');

const outputError = r => String(r.stderr || r.stdout || '').trim().slice(-500);

function put(root, file, content) {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

/**
 * 项目工作树快照（code-r1 F4）：按相对路径记录每个文件内容的 SHA-256（含被 Git 忽略的文件，符号链接记目标），
 * 排除 .git 内部元数据。Git 状态相同不能证明文件内容相同，只读断言比较这份快照。
 */
export function treeSnapshot(root) {
  const entries = [];
  const walk = rel => {
    for (const entry of readdirSync(join(root, rel), { withFileTypes: true })) {
      const child = rel ? rel + '/' + entry.name : entry.name;
      if (child === '.git') continue;
      const stat = lstatSync(join(root, child));
      if (stat.isSymbolicLink()) entries.push(child + ' -> ' + readlinkSync(join(root, child)));
      else if (stat.isDirectory()) walk(child);
      else entries.push(child + ' ' + createHash('sha256').update(readFileSync(join(root, child))).digest('hex'));
    }
  };
  walk('');
  return entries.sort().join('\n');
}

function lastJson(text) {
  const line = String(text ?? '').trim().split('\n').reverse().find(l => l.trim().startsWith('{'));
  return line ? JSON.parse(line) : null;
}

/**
 * 用给定入口执行六个夹具，返回证据；任一断言失败抛错（error.evidence 带已收集的证据）。
 * entryFor(args) 返回 { command, args }；work 为一次性工作目录；env 为隔离后的环境。
 */
export function runFixtures(entryFor, version, work, env) {
  const evidence = [];
  try {
    function run(cwd, args, extraEnv = {}) {
      const entry = entryFor(args);
      const result = execute(entry.command, entry.args, { cwd, env: { ...env, ...extraEnv } });
      evidence.push(args.slice(0, 2).join(' ') + ':exit=' + result.status);
      return result;
    }
    function cli(cwd, args, expected = 0, extraEnv = {}) {
      return requireExit(run(cwd, args, extraEnv), expected, args.slice(0, 2).join(' '));
    }
    function envelope(stdout, command) {
      const data = JSON.parse(stdout);
      checked(data.command === command && data.version === version && isIso8601(data.timestamp)
        && data.data && typeof data.data === 'object' && !Array.isArray(data.data), command + ' 返回了不匹配的 JSON 信封');
      return data.data;
    }
    function json(cwd, command, args = [], extraEnv = {}) {
      return envelope(cli(cwd, [...command.split(' '), ...args, '--format', 'json'], 0, extraEnv), command);
    }
    function git(root, ...args) {
      return requireExit(execute('git', args, { cwd: root, env }), 0, 'git ' + args[0]);
    }
    function openProject(name, tool = 'other') {
      const root = join(work, name);
      mkdirSync(root);
      cli(root, ['init', name, '--locale', 'zh', '--ai-tool', tool]);
      git(root, 'init', '-q', '-b', 'main');
      git(root, 'config', 'user.name', 'OpenLogos smoke');
      git(root, 'config', 'user.email', 'fixture@example.invalid');
      git(root, 'config', 'commit.gpgsign', 'false');
      git(root, 'config', 'core.hooksPath', join(work, 'empty-hooks'));
      return root;
    }
    function commit(root, label) {
      git(root, 'add', '-A');
      git(root, 'commit', '-qm', label);
      return git(root, 'rev-parse', 'HEAD');
    }

    checked(cli(work, ['--version']) === version, '隔离入口版本不等于 ' + version);

    // 1. 分层验收只读自检
    const layered = openProject('layered-fixture');
    // 一个已被 Git 忽略的既有文件：其内容被改写时 git 状态不变，快照比较须能发现
    put(layered, '.gitignore', (existsSync(join(layered, '.gitignore')) ? readFileSync(join(layered, '.gitignore'), 'utf8') : '') + '\nlocal-notes/\n');
    put(layered, 'local-notes/readonly.txt', 'fixture\n');
    commit(layered, '基线');
    const before = treeSnapshot(layered);
    const status = json(layered, 'layered status');
    checked(status.config?.enabled === false && ['default', 'config'].includes(status.config?.shared_paths_source),
      'layered status 的 config 不符：' + JSON.stringify(status.config));
    checked(status.managed_assets && 'ok' in status.managed_assets && 'sync_stamp' in status.managed_assets, 'layered status 缺 managed_assets');
    checked(treeSnapshot(layered) === before, 'layered status 改动了项目文件（含被忽略的文件）');
    evidence.push('layered=' + JSON.stringify({ enabled: false, source: status.config.shared_paths_source }));

    // 2. 按清单选测试文件
    const configPath = join(layered, 'logos/logos.config.json');
    const config = readJson(configPath);
    writeFileSync(configPath, JSON.stringify({ ...config, sourceRoots: { ...config.sourceRoots, test: ['tests'] } }, null, 2) + '\n');
    put(layered, 'tests/a.test.ts', "it('UT-S01-01 a', () => {});\n");
    put(layered, 'tests/b.test.ts', "it('UT-S01-02 b', () => {});\n");
    const selected = json(layered, 'select-tests', ['--include', 'tests/**/*.test.ts'], { OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS: '["UT-S01-01"]' });
    checked(selected.narrowed === true && JSON.stringify(selected.eligible_ids) === '["UT-S01-01"]'
      && JSON.stringify(selected.files) === '["tests/a.test.ts"]' && selected.missing_ids?.length === 0,
    'select-tests 收窄结果不符：' + JSON.stringify(selected));
    const unlisted = json(layered, 'select-tests', ['--include', 'tests/**/*.test.ts']);
    checked(unlisted.narrowed === false && unlisted.reason === 'no_eligible_list', 'select-tests 无清单时应不收窄');
    evidence.push('select_tests=' + JSON.stringify(selected.files));

    // 3. 发布级结论查询与部署门禁
    const gated = openProject('release-gate-fixture');
    put(gated, 'tools/deploy.cjs', "require('node:fs').writeFileSync('deployed.marker', 'x');\n");
    put(gated, REGISTRY, [
      'schema_version: 1', 'environments:',
      '  - id: test', '    name: Test', '    tier: test', '    deploy:', '      mode: script', '      script: tools/deploy.cjs',
      '  - id: prod', '    name: Prod', '    tier: prod', '    deploy:', '      mode: script', '      script: tools/deploy.cjs',
      '    require_release_pass: true', '',
    ].join('\n'));
    const head = commit(gated, '登记表');
    const check = run(gated, ['verify', '--release', '--check', '--format', 'json']);
    checked(check.status === 1, 'verify --release --check 应退出 1，实际 ' + check.status + ' ' + outputError(check));
    const checkData = envelope(check.stdout.trim(), 'verify');
    const platform = process.platform + '-' + process.arch;
    checked(checkData.valid === false && checkData.reason === 'no_conclusive_run' && checkData.commit === head && checkData.platform === platform,
      'verify --release --check 结论不符：' + JSON.stringify(checkData));
    checked(json(gated, 'env show', ['prod']).require_release_pass === true, 'env show prod 未输出 require_release_pass: true');
    const ledgerBefore = existsSync(join(gated, LEDGER)) ? readFileSync(join(gated, LEDGER), 'utf8') : '';
    const deploy = run(gated, ['deploy', '--env', 'prod', '--ref', 'HEAD', '--format', 'json']);
    const deployError = lastJson(deploy.stderr)?.error;
    checked(deploy.status === 1 && deployError?.code === 'DEPLOY_RELEASE_UNVERIFIED' && deployError?.details?.reason === 'no_conclusive_run',
      'deploy 未以 DEPLOY_RELEASE_UNVERIFIED 拒绝：' + outputError(deploy));
    const ledgerAfter = existsSync(join(gated, LEDGER)) ? readFileSync(join(gated, LEDGER), 'utf8') : '';
    checked(!existsSync(join(gated, 'deployed.marker')) && ledgerAfter === ledgerBefore, '门禁拒绝后仍执行了部署或写了账本');
    evidence.push('release_gate=' + JSON.stringify({ check: checkData.reason, deploy: deployError.code }));

    // 4. 分支合入的来源检查
    const branch = openProject('branch-fixture');
    const main = commit(branch, '主分支');
    git(branch, 'checkout', '-q', '-b', 'p/x');
    put(branch, 'x.txt', 'x\n');
    commit(branch, '未归档提案分支');
    git(branch, 'checkout', '-q', 'main');
    const integrate = run(branch, ['branch', 'integrate', 'p/x', '--format', 'json']);
    const integrateError = lastJson(integrate.stderr)?.error;
    checked(integrate.status === 1 && integrateError?.code === 'BRANCH_SOURCE_NOT_INTEGRABLE' && integrateError?.details?.reason === 'no-archived-proposal',
      'branch integrate 未按来源检查拒绝：' + outputError(integrate));
    checked(git(branch, 'rev-parse', 'HEAD') === main && !existsSync(join(branch, '.git/MERGE_HEAD'))
      && git(branch, 'status', '--porcelain') === '', 'branch integrate 拒绝后目标分支有改动');
    evidence.push('branch_integrate=' + integrateError.details.reason);

    // 5. 命令清单（不执行人工专用命令）
    const help = run(work, ['--help']);
    const helpText = help.stdout + help.stderr;
    for (const marker of ['  accept ', '  layered ', '  select-tests ', '--release --check']) checked(helpText.includes(marker), '--help 缺少 ' + marker.trim());
    const usage = run(work, ['branch']);
    checked((usage.stdout + usage.stderr).includes('integrate'), 'branch 用法提示缺少 integrate');
    evidence.push('help=accept,layered,select-tests,--release --check,branch integrate');

    // 6. 初始化全部工具资产（SMOKE-core-02 原断言）
    const initRoot = openProject('init-all-fixture', 'all');
    for (const path of INIT_ALL_ASSETS) checked(existsSync(join(initRoot, path)), 'init all 缺少托管资产 ' + path);
    for (const dir of REFERENCE_DIRS) checked(existsSync(join(initRoot, 'logos/resources/reference', dir)), 'init 缺少 reference/' + dir);
    checked(!cli(initRoot, ['sync']).includes('asset hash 不匹配'), 'sync 后资产散列不匹配');
    json(initRoot, 'status');
    evidence.push('init_all=' + INIT_ALL_ASSETS.length + ' assets,' + REFERENCE_DIRS.length + ' reference dirs');
    return evidence;
  } catch (error) {
    error.evidence = [...evidence, ...(error.evidence ?? [])];
    throw error;
  }
}

/** 从 registry（或给定 tarball）装到一次性 prefix，用安装入口执行六个夹具。 */
export function checkInstalledVersion(spec, version) {
  const work = realpathSync(mkdtempSync(join(tmpdir(), 'openlogos-pr1652-')));
  const env = isolatedEnv(work);
  try {
    const prefix = join(work, 'prefix');
    const installation = execute(npmBin, ['install', '-g', '--prefix', prefix, '--no-audit', '--no-fund', spec], { cwd: work, env, timeout: 180_000 });
    if (networkError(outputError(installation))) throw new InstallUnavailable('安装 registry 制品时网络不可达', ['network:npm']);
    requireExit(installation, 0, '隔离安装');
    const layout = installedLayout(prefix);
    const problems = entryIdentityProblems(layout);
    checked(problems.length === 0, problems.join('；'));
    const fixtures = join(work, 'fixtures');
    mkdirSync(fixtures);
    return ['install_exit=0', 'entry=' + realpathSync(layout.entry), ...runFixtures(args => entryCommand(layout, args), version, fixtures, env)];
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const [spec, version] = process.argv.slice(2);
  try {
    checked(typeof process.getuid === 'function' && process.getuid() !== 0, 'Linux 夹具必须由非 root 用户执行');
    const evidence = checkInstalledVersion(spec, version);
    console.log(JSON.stringify({ uid: process.getuid(), evidence }));
  } catch (error) {
    console.error(JSON.stringify({ error: error.message, missing: error.missing, evidence: error.evidence }));
    process.exitCode = error instanceof InstallUnavailable ? 3 : 1;
  }
}
