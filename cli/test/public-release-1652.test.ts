/**
 * OpenLogos 0.16.52 公开发布 smoke runner（scripts/smoke-public-release-0-16-52.js）的隔离自测。
 *
 * 规格：core-smoke-test-cases.md「OpenLogos 0.16.52 公开发布 smoke（SMOKE-core-468～474）」第四节「覆盖与自测」：
 * 不联网、不用 docker 与 gh，用注入的读取端与本地夹具验证通过、失败与显式 skip，以及两个反例——
 * 本地包正常但 registry 安装态缺资产时 470 判 fail；生产地址返回旧版本时 473 判 fail。
 * 安装态夹具（scripts/lib/public-release-1652-install.mjs）以本仓构建的 CLI 为入口真实执行，验证断言本身。
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { InstallUnavailable, isolatedEnv } from '../../scripts/lib/public-release-1621-install.mjs';
import { runFixtures } from '../../scripts/lib/public-release-1652-install.mjs';
import {
  DOCS, EXPECTED_VERSION, JOBS, LOCAL_ONLY_VERSIONS, PUBLIC_RELEASE_01652_SMOKE_IDS, SITE, readIdentity, runReleaseCases, writeReleaseRows,
} from '../../scripts/smoke-public-release-0-16-52.js';
import { RELEASE_SUMMARIES_EN } from '../../website/src/data/release-summaries-en.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const CLI = join(root, 'cli/dist/index.js');
const VERSION = JSON.parse(readFileSync(join(root, 'cli/package.json'), 'utf8')).version as string;
const identity = { version: '0.16.52', commit: 'a'.repeat(40), old: '0.9.8' };
const tag = 'v' + identity.version;
const repo = 'miniidealab/openlogos';
const temporary: string[] = [];

afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

function tempDir(prefix = 'openlogos-pr1652-test-') {
  const path = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  temporary.push(path);
  return path;
}

/** 官网实际渲染的 Starlight 语言切换器（option 的 value 为同主题目标路径）。 */
const langSelect = (en: string, zh: string) => '<starlight-lang-select><label><span class="sr-only">Select language</span><select>'
  + '<option value="' + en + '">English</option><option value="' + zh + '" selected>简体中文</option></select></label></starlight-lang-select>';

const evidenceRecord = (over: Record<string, unknown> = {}) => ({
  run_id: '20261208T010000000Z-verify-abc123', level: 'release', platform: 'darwin-arm64',
  gate: { result: 'PASS' }, commit: { head: identity.commit, dirty: false }, ...over,
});
const tagContents = (record: unknown) => tag + '\n\n<!-- openlogos-release-evidence:begin -->\n' + JSON.stringify(record) + '\n<!-- openlogos-release-evidence:end -->\n';

function fixture() {
  const dir = tempDir();
  const bytes = Buffer.from('registry 与 GitHub 共用的夹具制品');
  const tarball = join(dir, 'fixture.tgz');
  writeFileSync(tarball, bytes);
  const source = (file: string) => readFileSync(join(root, file), 'utf8');
  const notes = source('CHANGELOG.md').split('## [' + identity.version + ']')[1].split('\n## [')[0].trimEnd();
  const registry = {
    tags: { latest: identity.version, old: identity.old },
    source: { version: identity.version, 'dist.integrity': 'sha512-' + createHash('sha512').update(bytes).digest('base64') },
    attestations: {
      attestations: [{
        predicateType: 'https://slsa.dev/provenance/v1',
        bundle: {
          dsseEnvelope: {
            payload: Buffer.from(JSON.stringify({
              predicate: {
                buildDefinition: {
                  resolvedDependencies: [{ uri: 'git+https://github.com/' + repo + '@refs/tags/' + tag, digest: { gitCommit: identity.commit } }],
                },
              },
            })).toString('base64'),
          },
        },
      }],
    },
    tarball,
    absentVersions: LOCAL_ONLY_VERSIONS,
  };
  const tagEvidence = {
    type: 'tag', target: identity.commit, contents: tagContents(evidenceRecord()), checkTagExit: 0, checkTagOutput: '', releasePlatform: 'darwin-arm64',
  };
  const run = {
    id: 4321,
    jobs: [
      { name: 'Build and publish npm package', conclusion: 'success' },
      { name: 'Windows latest readiness (official)', conclusion: 'success' },
      { name: 'Windows latest readiness (npmmirror)', conclusion: 'success' },
      { name: 'Publish GitHub Release and website', conclusion: 'success' },
    ],
  };
  const release = {
    info: { tagName: tag, isDraft: false, isPrerelease: false, body: '## [' + identity.version + ']' + notes },
    latest: tag, commit: identity.commit, bytes,
  };
  const link = 'https://github.com/' + repo + '/releases/tag/' + tag;
  const summary = RELEASE_SUMMARIES_EN[identity.version];
  const releasesPage = (version: string) => '<div class="latest-version">v' + version + '</div><a href="https://github.com/' + repo + '/releases/tag/v' + version + '">GitHub Release</a>'
    + '<article><h3>v' + version + '</h3><div aria-label="Release summary for v' + version + '">'
    + [...summary.valueSummaryEn.slice(0, 3), ...summary.fixSummaryEn.slice(0, 3)].map((s: string) => '<p>' + s + '</p>').join('')
    + '</div><details class="summary-original"><summary>中文原文</summary></details></article>';
  const pages: Record<string, string> = {
    '/': '<div class="summary-card summary-latest"><strong>' + tag + '</strong></div><a href="/releases">发布</a>',
    '/releases': releasesPage(identity.version),
    '/zh/releases': releasesPage(identity.version),
    '/zh': '<html lang="zh"><div id="langMenu"><a href="/" data-locale="en" class="lang-option">English</a>'
      + '<a href="/zh" data-locale="zh" class="lang-option active">简体中文</a></div>',
    '/zh/getting-started': '<html lang="zh-CN">' + langSelect('/getting-started/', '/zh/getting-started/'),
    '/zh/cli': '<html lang="zh-CN">' + langSelect('/cli/', '/zh/cli/') + langSelect('/cli/', '/zh/cli/'),
  };
  expect(link).toContain(tag);
  for (const locale of ['', 'zh/']) {
    const nav = '<nav class="sidebar">' + DOCS.map(([route]) => '<a href="/' + locale + route + '/">导航</a>').join('') + '</nav>';
    for (const [route] of DOCS) {
      const path = locale + route;
      const body = source('website/src/content/docs/' + path + '.md').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
      pages['/' + path + '/'] = '<html lang="' + (locale ? 'zh-CN' : 'en') + '">' + langSelect('/' + route + '/', '/zh/' + route + '/')
        + nav + '<main>' + body + '</main></html>';
    }
  }
  const pageCalls: string[] = [];
  const ops = {
    registry: () => registry,
    archive: () => ({
      packageJson: { name: '@miniidealab/openlogos', version: identity.version },
      manifest: { version: identity.version },
      files: [
        'dist/commands/layered.js', 'dist/commands/select-tests.js', 'dist/commands/accept.js', 'dist/commands/verify-release.js',
        'dist/lib/branch-integrate.js', 'claude-plugin-template/plugin.json', 'opencode-plugin-template/index.js', 'codex-plugin-template/plugin.json',
      ],
    }),
    tagEvidence: () => tagEvidence,
    publishedRun: () => run,
    host: (): string[] => ['init_all=3 assets,6 reference dirs', 'branch_integrate=no-archived-proposal'],
    linux: (): string[] => ['image=sha256:fixture', 'uid=1000', 'init_all=3 assets,6 reference dirs'],
    release: () => release,
    source,
    page: (path: string) => {
      pageCalls.push(path);
      return { status: path in pages ? 200 : 404, body: pages[path] ?? '' };
    },
  };
  return { dir, ops, registry, tagEvidence, run, release, pages, pageCalls, releasesPage };
}

const readRows = (path: string) => readFileSync(path, 'utf8').trim().split('\n').map(line => JSON.parse(line));

/** 以本仓构建的 CLI 为入口；broken 时模拟「registry 安装态缺资产」：init 之后删掉一个托管资产。 */
function localEntry(broken = false) {
  if (!broken) return (args: string[]) => ({ command: process.execPath, args: [CLI, ...args] });
  const dir = tempDir('openlogos-pr1652-broken-');
  const wrapper = join(dir, 'broken-cli.cjs');
  writeFileSync(wrapper, [
    "const { spawnSync } = require('node:child_process'); const fs = require('node:fs'); const path = require('node:path');",
    'const args = process.argv.slice(2);',
    'const r = spawnSync(process.execPath, [' + JSON.stringify(CLI) + ', ...args], { stdio: "inherit" });',
    "if (args[0] === 'init') fs.rmSync(path.join(process.cwd(), '.opencode/plugins/openlogos.js'), { force: true });",
    'process.exit(r.status ?? 1);',
  ].join('\n'));
  return (args: string[]) => ({ command: process.execPath, args: [wrapper, ...args] });
}

function fixtures(entry: (args: string[]) => { command: string; args: string[] }) {
  const work = tempDir('openlogos-pr1652-fixtures-');
  return runFixtures(entry, VERSION, work, isolatedEnv(work));
}

describe('公开发布 0.16.52 runner', () => {
  it('SMOKE-core-468～474 同源、tag 证据、两平台与生产站点双语页面通过，正式环境 reporter 每条只写一次', async () => {
    const { dir, ops, pageCalls } = fixture();
    const rows = await runReleaseCases(identity, ops);
    expect(rows.filter(row => row.status !== 'pass')).toEqual([]);
    const file = join(dir, 'verify', 'smoke-results.jsonl');
    writeReleaseRows(file, rows, 'prod');
    const recorded = readRows(file);
    expect(recorded.map(row => row.id)).toEqual(PUBLIC_RELEASE_01652_SMOKE_IDS);
    for (const row of recorded) {
      expect(row).toMatchObject({ status: 'pass', target_environment: 'prod', duration_ms: expect.any(Number) });
      expect(row.evidence).toEqual(expect.arrayContaining(['V=' + identity.version, 'commit=' + identity.commit]));
    }
    expect(recorded[0].evidence.find((line: string) => line.startsWith('tarball_sha256='))?.split('=')[1])
      .toBe(recorded[4].evidence.find((line: string) => line.startsWith('asset_sha256='))?.split('=')[1]);
    // 473、474 只经生产站点读取：读取端收到的都是站内路径，由 formalOps 拼上生产地址
    expect(SITE).toBe('https://openlogos.ai');
    expect(pageCalls.length).toBeGreaterThan(0);
    expect(pageCalls.every(path => path.startsWith('/'))).toBe(true);
    expect(recorded[5].evidence).toContain('site=' + SITE);
  });

  it('SMOKE-core-469 拒绝轻量 tag、不属于发布提交的证据与未全部成功的 job', async () => {
    const { ops, tagEvidence, run } = fixture();
    tagEvidence.type = 'commit';
    let rows = await runReleaseCases(identity, ops);
    expect(rows[1]).toMatchObject({ status: 'fail', detail: expect.stringContaining('注释 tag') });
    tagEvidence.type = 'tag';
    tagEvidence.contents = tagContents(evidenceRecord({ commit: { head: 'b'.repeat(40) } }));
    rows = await runReleaseCases(identity, ops);
    expect(rows[1]).toMatchObject({ status: 'fail', detail: expect.stringContaining('运行记录') });
    tagEvidence.contents = tagContents(evidenceRecord());
    run.jobs[2].conclusion = 'failure';
    rows = await runReleaseCases(identity, ops);
    expect(rows[1]).toMatchObject({ status: 'fail', detail: expect.stringContaining('Windows latest readiness (npmmirror) 不是 success') });
    run.jobs[2].conclusion = 'success';
  });

  it('SMOKE-core-469 缺少任一 Windows 来源（official 或 npmmirror）时判 fail', async () => {
    expect(JOBS).toEqual(expect.arrayContaining(['Windows latest readiness (official)', 'Windows latest readiness (npmmirror)']));
    for (const source of ['official', 'npmmirror']) {
      const { ops, run } = fixture();
      run.jobs = run.jobs.filter(job => job.name !== 'Windows latest readiness (' + source + ')');
      const rows = await runReleaseCases(identity, ops);
      expect(rows[1]).toMatchObject({ status: 'fail', detail: expect.stringContaining('缺少 job：Windows latest readiness (' + source + ')') });
    }
  });

  it('SMOKE-core-468～474 拒绝版本属于另一次发布的记录（记录与 tag 彼此吻合也不放行）', () => {
    expect(EXPECTED_VERSION).toBe('0.16.52');
    const repoDir = tempDir();
    const g = (...args: string[]) => spawnSync('git', args, { cwd: repoDir, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' } });
    g('init', '-q');
    writeFileSync(join(repoDir, 'a.txt'), 'a\n');
    g('add', '-A');
    g('-c', 'commit.gpgsign=false', 'commit', '-qm', 'a');
    const head = g('rev-parse', 'HEAD').stdout.trim();
    const report = (version: string) => {
      mkdirSync(join(repoDir, 'logos/resources/verify'), { recursive: true });
      writeFileSync(join(repoDir, 'logos/resources/verify/deployment-report.md'),
        '## 公开发布记录（release-0-16-52）\n\npublic_release_version: ' + version + '\npublic_release_commit: ' + head + '\n\n冻结 dist-tags：{"old": "0.9.8", "latest": "0.16.22"}\n');
      g('tag', 'v' + version, head);
    };
    report('0.16.53');
    let error: unknown;
    try { readIdentity(repoDir); } catch (e) { error = e; }
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(InstallUnavailable);
    expect((error as Error).message).toContain('不是本提案固定的 0.16.52');
    report('0.16.52');
    expect(readIdentity(repoDir)).toEqual({ version: '0.16.52', commit: head, old: '0.9.8' });
  });

  it('SMOKE-core-470 反例：本地包正常，registry 安装态缺资产时判 fail', async () => {
    // 本地构建的 CLI（「本地包正常」）：六个夹具全部通过
    const good = fixtures(localEntry());
    expect(good).toEqual(expect.arrayContaining(['init_all=3 assets,6 reference dirs', 'branch_integrate=no-archived-proposal']));
    // 安装态缺托管资产：470 判 fail 并留下夹具证据，不因本地包正常而通过
    const { ops } = fixture();
    ops.host = () => fixtures(localEntry(true));
    const rows = await runReleaseCases(identity, ops);
    expect(rows[2]).toMatchObject({ id: 'SMOKE-core-470', status: 'fail', detail: expect.stringContaining('缺少托管资产 .opencode/plugins/openlogos.js') });
    expect(rows[2].evidence).toEqual(expect.arrayContaining(['init init-all-fixture:exit=0']));
  }, 180_000);

  it('SMOKE-core-470 只读断言发现被 Git 忽略的既有文件内容被改写', () => {
    const dir = tempDir('openlogos-pr1652-rewrite-');
    const wrapper = join(dir, 'rewrite-cli.cjs');
    writeFileSync(wrapper, [
      "const { spawnSync } = require('node:child_process'); const fs = require('node:fs'); const path = require('node:path');",
      'const args = process.argv.slice(2);',
      'const r = spawnSync(process.execPath, [' + JSON.stringify(CLI) + ', ...args], { stdio: "inherit" });',
      "if (args[0] === 'layered' && args[1] === 'status') fs.writeFileSync(path.join(process.cwd(), 'local-notes/readonly.txt'), 'rewritten\\n');",
      'process.exit(r.status ?? 1);',
    ].join('\n'));
    let error: unknown;
    try { fixtures(args => ({ command: process.execPath, args: [wrapper, ...args] })); } catch (e) { error = e; }
    expect((error as Error)?.message).toContain('layered status 改动了项目文件');
  }, 180_000);

  it('SMOKE-core-474 语言切换器退化为纯文字或指向错误目标时判 fail', async () => {
    for (const mutate of [
      (html: string) => html.replace(/<starlight-lang-select>[\s\S]*?<\/starlight-lang-select>/, '<span>简体中文</span>'),
      (html: string) => html.replace('<option value="/zh/cli/accept/"', '<option value="/zh/"'),
    ]) {
      const { ops, pages } = fixture();
      pages['/zh/cli/accept/'] = mutate(pages['/zh/cli/accept/']);
      const rows = await runReleaseCases(identity, ops);
      expect(rows[6]).toMatchObject({ status: 'fail', detail: expect.stringContaining('/zh/cli/accept/') });
      expect(rows[6].detail).toMatch(/语言切换/);
    }
    const { ops, pages } = fixture();
    pages['/zh'] = '<html lang="zh"><span>简体中文</span>';
    const rows = await runReleaseCases(identity, ops);
    expect(rows[6]).toMatchObject({ status: 'fail', detail: expect.stringContaining('/zh 缺少可操作的语言切换器') });
  });

  it('SMOKE-core-474 文档页两个语言选择框全部禁用时判 fail，仅禁用其一仍可切换', async () => {
    const disableSelects = (html: string, count: number) => {
      let n = 0;
      return html.replace(/<select>/g, tag => (n++ < count ? '<select disabled>' : tag));
    };
    let { ops, pages } = fixture();
    pages['/zh/cli'] = disableSelects(pages['/zh/cli'], 2);
    let rows = await runReleaseCases(identity, ops);
    expect(rows[6]).toMatchObject({ status: 'fail', detail: expect.stringContaining('/zh/cli 语言切换器不可用') });
    ({ ops, pages } = fixture());
    pages['/zh/cli'] = disableSelects(pages['/zh/cli'], 1);
    rows = await runReleaseCases(identity, ops);
    expect(rows[6].status).toBe('pass');
    ({ ops, pages } = fixture());
    pages['/zh/cli'] = pages['/zh/cli'].replaceAll('<option value="/zh/cli/"', '<option disabled value="/zh/cli/"');
    rows = await runReleaseCases(identity, ops);
    expect(rows[6]).toMatchObject({ status: 'fail', detail: expect.stringContaining('/zh/cli 语言切换器不可用') });
  });

  it('SMOKE-core-473 反例：生产地址返回旧版本时判 fail', async () => {
    const { ops, pages, releasesPage } = fixture();
    // 本地构建或预览的页面是新版本，但 runner 只读生产地址：生产地址仍是 0.16.22
    pages['/releases'] = releasesPage('0.16.22');
    pages['/'] = pages['/'].replace(tag, 'v0.16.22');
    const rows = await runReleaseCases(identity, ops);
    expect(rows[5]).toMatchObject({ id: 'SMOKE-core-473', status: 'fail' });
    expect(rows[5].detail).toMatch(/首页最近发布|latest/);
  });

  it('SMOKE-core-474 拒绝缺「仅限人工」表述的中文 accept 页与 404', async () => {
    const { ops, pages } = fixture();
    const url = '/zh/cli/accept/';
    const original = pages[url];
    pages[url] = original.replaceAll('人工', '用户');
    let rows = await runReleaseCases(identity, ops);
    expect(rows[6]).toMatchObject({ status: 'fail', detail: expect.stringContaining(url) });
    pages[url] = original;
    delete pages['/zh/cli/layered/'];
    rows = await runReleaseCases(identity, ops);
    expect(rows[6]).toMatchObject({ status: 'fail', detail: expect.stringContaining('HTTP 404') });
  });

  it('SMOKE-core-471 Docker 缺口、SMOKE-core-469 gh 缺口只写 skip，468 失败时 470～472 不放行', async () => {
    const { dir, ops, registry } = fixture();
    ops.linux = () => { throw new InstallUnavailable('Docker 服务不可用', ['docker']); };
    ops.publishedRun = () => { throw new InstallUnavailable('缺少可用的 gh 认证', ['gh:auth']); };
    let rows = await runReleaseCases(identity, ops);
    const file = join(dir, 'rows.jsonl');
    writeReleaseRows(file, rows, 'prod');
    const recorded = readRows(file);
    expect(recorded[1]).toMatchObject({ status: 'skip', missing_requirements: ['gh:auth'] });
    expect(recorded[3]).toMatchObject({ status: 'skip', missing_requirements: ['docker'] });
    expect(recorded[3]).not.toHaveProperty('target_environment');
    expect(recorded[2].status).toBe('pass');
    registry.source['dist.integrity'] = 'sha512-wrong';
    rows = await runReleaseCases(identity, ops);
    expect(rows[0]).toMatchObject({ status: 'fail', detail: expect.stringContaining('integrity') });
    expect(rows.slice(2, 5).map(row => row.status)).toEqual(['fail', 'fail', 'fail']);
  });

  it('SMOKE-core-468～474 窗口外跳过，窗口内缺发布记录时报告缺口并退出失败', () => {
    const dir = tempDir();
    const script = join(dir, 'scripts/run-smoke.js');
    mkdirSync(join(dir, 'scripts/lib'), { recursive: true });
    writeFileSync(join(dir, 'package.json'), '{"type":"module"}\n');
    for (const file of [
      'run-smoke.js', 'smoke-public-release-0-16-52.js', 'lib/public-release-checks.mjs',
      'lib/public-release-1621-install.mjs', 'lib/public-release-1652-install.mjs', 'lib/smoke-not-applicable.mjs',
    ]) copyFileSync(join(root, 'scripts', file), join(dir, 'scripts', file));
    const run = (filename: string) => spawnSync(process.execPath, [script], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, OPENLOGOS_PR1652_SMOKE: '0', OPENLOGOS_SMOKE_ENV: 'prod', OPENLOGOS_SMOKE_RESULT_PATH: join(dir, filename) },
    });
    expect(run('outside.jsonl').status).toBe(0);
    const skipped = readRows(join(dir, 'outside.jsonl'));
    expect(skipped.map(row => row.id)).toEqual(PUBLIC_RELEASE_01652_SMOKE_IDS);
    expect(skipped.every(row => row.status === 'skip' && !('target_environment' in row))).toBe(true);
    mkdirSync(join(dir, 'logos'));
    writeFileSync(join(dir, 'logos/.openlogos-guard'), JSON.stringify({ activeChange: 'release-0-16-52' }));
    expect(run('inside.jsonl').status).toBe(1);
    const records = readRows(join(dir, 'inside.jsonl'));
    expect(records.map(row => row.id)).toEqual(PUBLIC_RELEASE_01652_SMOKE_IDS);
    for (const row of records) {
      expect(row).toMatchObject({ status: 'skip', missing_requirements: ['deployment-report:release-0-16-52'] });
      expect(row).not.toHaveProperty('target_environment');
    }
  });
});
