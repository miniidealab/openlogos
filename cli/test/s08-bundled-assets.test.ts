/**
 * bundle-assets-and-decision-sync [code] 切片 2：随包资产生成步骤（Team #31）。
 *
 * 覆盖 UT-S08-102～UT-S08-109、ST-S08-46，与 logos/resources/test/core-S08-test-cases.md
 * 「随包资产生成步骤测试用例（bundle-assets-and-decision-sync）」严格对齐；功能规格 §2.127.4。
 * UT-S08-110（跨 shell 的验收预跑入口）在 s08-assets-check-entry.test.ts，该文件同时登记进 test:windows。
 *
 * 夹具 BA：`mktemp -d` 下复制本仓构建所需的最小布局（cli 脚本与清单、skills、spec、plugin、生成脚本与发布策略声明），
 * cli/dist 与 cli/node_modules 以链接复用；全部写入只在夹具内，不改本仓文件。子进程环境显式删除
 * OPENLOGOS_BUNDLED_ASSETS_MODE、CI、OPENLOGOS_SANDBOX_RUN（变量名取自 RUN_TAG_ENV）、OPENLOGOS_VERIFY_LEVEL 后按臂设置。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTempRoot } from './helpers.js';
import { RUN_TAG_ENV } from '../src/lib/sandbox-reuse.js';
import { itOnPlatform } from './platform-skip.js';

vi.setConfig({ testTimeout: 300_000 });

const CLI_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = resolve(CLI_ROOT, '..');
const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');

const MODE_VARS = ['OPENLOGOS_BUNDLED_ASSETS_MODE', 'CI', RUN_TAG_ENV, 'OPENLOGOS_VERIFY_LEVEL'];
function envWith(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const k of MODE_VARS) delete env[k];
  for (const k of Object.keys(env)) if (k.startsWith('VITEST') || k === 'NODE_OPTIONS') delete env[k];
  return { ...env, ...extra };
}

const CLI_SCRIPTS = ['build-bundled-assets.mjs', 'build-asset-manifest.mjs', 'bump-version.mjs', 'test-with-assets-check.mjs'];
const VERSION_CARRIER_EXTRA = [
  'cli/package-lock.json', 'cli/src/lib/local-release-candidate.ts', 'plugin-codex/plugin.json',
  'plugin-qoder/.qoder-plugin/plugin.json', 'plugin-workbuddy/.workbuddy-plugin/plugin.json', 'plugin-zcode/.zcode-plugin/plugin.json',
];

/** 夹具 BA：返回夹具根。`withSource` 时复制 cli/src 与 tsconfig 并使用真实 dist 目录（供 npm run build 编译）。 */
function baFixture(opts: { withSource?: boolean } = {}): string {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  const copy = (rel: string) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    cpSync(join(REPO, rel), join(root, rel), { recursive: true });
  };
  for (const rel of ['skills', 'spec', 'plugin', 'scripts/build-plugin-skills.sh', 'scripts/release-gate.mjs', 'scripts/repo-release-policy.json',
    'cli/package.json', 'cli/asset-manifest.json', ...VERSION_CARRIER_EXTRA]) copy(rel);
  for (const name of CLI_SCRIPTS) copy(`cli/scripts/${name}`);
  symlinkSync(join(REPO, 'cli', 'node_modules'), join(root, 'cli', 'node_modules'));
  mkdirSync(join(root, 'logos'), { recursive: true }); // 干净检出也有 logos/ 目录（其下本机文件不入库）
  if (opts.withSource) {
    for (const rel of ['cli/src', 'cli/tsconfig.json']) copy(rel);
    cpSync(join(REPO, 'cli', 'dist'), join(root, 'cli', 'dist'), { recursive: true });
  } else {
    symlinkSync(join(REPO, 'cli', 'dist'), join(root, 'cli', 'dist'));
  }
  return root;
}

const read = (root: string, rel: string) => readFileSync(join(root, ...rel.split('/')));
function runNode(root: string, args: string[], env: NodeJS.ProcessEnv = envWith(), cwd = join(root, 'cli')) {
  return spawnSync(process.execPath, args, { cwd, encoding: 'utf8', env, timeout: 240_000 });
}
const bundled = (root: string, env?: NodeJS.ProcessEnv) => runNode(root, [join(root, 'cli/scripts/build-bundled-assets.mjs')], env);
const manifestOf = (root: string) => JSON.parse(read(root, 'cli/asset-manifest.json').toString('utf8')) as Record<string, any>;
const entryHash = (root: string, path: string) => {
  for (const group of Object.values(manifestOf(root))) {
    if (!Array.isArray(group)) continue;
    const hit = group.find((e: { path: string }) => e.path === path);
    if (hit) return hit.sha256 as string;
  }
  return null;
};
/** 生成脚本实际采用的源文件：默认英文，有 SKILL.en.md 取它，否则取 SKILL.md。 */
const sourceOf = (root: string, skill: string) => (existsSync(join(root, 'skills', skill, 'SKILL.en.md'))
  ? `skills/${skill}/SKILL.en.md` : `skills/${skill}/SKILL.md`);

/** 「源已改、派生仍旧」：修改 deployment-designer 实际参与生成的源文件与 guard-check 一行注释。 */
function makeStale(root: string): Map<string, Buffer> {
  const before = new Map<string, Buffer>();
  for (const rel of ['plugin/skills/deployment-designer/SKILL.md', 'cli/asset-manifest.json']) before.set(rel, read(root, rel));
  const src = sourceOf(root, 'deployment-designer');
  writeFileSync(join(root, src), `${read(root, src).toString('utf8')}\n<!-- 夹具改动 -->\n`);
  writeFileSync(join(root, 'plugin/bin/guard-check'), `${read(root, 'plugin/bin/guard-check').toString('utf8')}\n# 夹具改动\n`);
  return before;
}

describe('S08 随包资产生成步骤（bundle-assets-and-decision-sync）', () => {
  it('UT-S08-102: 常用自测入口自动重建派生文件（写入模式）', () => {
    // 两个编译入口都在 tsc 之后调用同一生成步骤
    const pkg = JSON.parse(readFileSync(join(CLI_ROOT, 'package.json'), 'utf8'));
    expect(pkg.scripts.build).toMatch(/npx tsc .*&& node scripts\/build-bundled-assets\.mjs$/);
    const gs = readFileSync(join(CLI_ROOT, 'test/global-setup.ts'), 'utf8');
    expect(gs.indexOf('build-bundled-assets.mjs')).toBeGreaterThan(gs.indexOf("'typescript', 'bin', 'tsc'"));

    const root = baFixture();
    makeStale(root);
    const r = bundled(root);
    expect(r.status, r.stderr).toBe(0);
    const copy = read(root, 'plugin/skills/deployment-designer/SKILL.md');
    expect(copy.toString('utf8')).toContain('<!-- 夹具改动 -->');
    for (const rel of ['claude-plugin-template/skills/deployment-designer/SKILL.md', 'claude-plugin-template/bin/guard-check']) {
      const repoRel = rel.replace('claude-plugin-template/', 'plugin/');
      expect(entryHash(root, rel), rel).toBe(sha(read(root, repoRel)));
    }
    expect(entryHash(root, `skills/deployment-designer/SKILL.md`)).toBe(sha(read(root, 'skills/deployment-designer/SKILL.md')));
    // 再执行一次：派生文件字节不变（幂等）
    const snap = [read(root, 'plugin/skills/deployment-designer/SKILL.md'), read(root, 'cli/asset-manifest.json')];
    expect(bundled(root).status).toBe(0);
    expect([read(root, 'plugin/skills/deployment-designer/SKILL.md'), read(root, 'cli/asset-manifest.json')]).toEqual(snap);
  });

  it('UT-S08-103: 校验模式只比对、不一致即失败', () => {
    const arms: Array<[string, Record<string, string>]> = [
      ['① CI', { CI: '1' }], ['② 运行标识', { [RUN_TAG_ENV]: 'run-fixture' }], ['③ 发布级', { OPENLOGOS_VERIFY_LEVEL: 'release' }],
    ];
    for (const [label, extra] of arms) {
      const root = baFixture();
      const before = makeStale(root);
      const r = bundled(root, envWith(extra));
      expect(r.status, label).toBe(1);
      expect(r.stderr, label).toContain('plugin/skills/deployment-designer/SKILL.md');
      expect(r.stderr, label).toContain('cli/asset-manifest.json');
      expect(r.stderr, label).toContain('cd cli && npm run build');
      for (const [rel, bytes] of before) expect(read(root, rel).equals(bytes), `${label} ${rel} 字节不变`).toBe(true);
      // 一致时以 0 退出
      const clean = baFixture();
      expect(bundled(clean, envWith(extra)).status, `${label} 一致`).toBe(0);
    }

    // ④ 按入库声明生成的验收预跑入口：干净检出经 apply 生成本机配置，从仓库根以宿主默认 shell 原样执行
    const prepare = (stale: boolean) => {
      const root = baFixture();
      const apply = runNode(root, ['scripts/release-gate.mjs', 'apply'], envWith(), root);
      expect(apply.status, apply.stderr).toBe(0);
      const command = JSON.parse(read(root, 'logos/logos.config.json').toString('utf8')).verify.pre_run_command as string;
      expect(command.indexOf('test-with-assets-check')).toBeGreaterThan(-1);
      // 夹具内的探针：vitest 全局准备步骤运行随包资产步骤（编译略去，夹具无 TypeScript 源），探针用例总是通过
      writeFileSync(join(root, 'cli/vitest.config.mjs'),
        "export default { test: { globalSetup: ['./test/assets-global-setup.mjs'], include: ['test/**/*.probe.mjs'] } };\n");
      mkdirSync(join(root, 'cli/test'), { recursive: true });
      writeFileSync(join(root, 'cli/test/assets-global-setup.mjs'),
        "import { execFileSync } from 'node:child_process';\nexport default function setup() { execFileSync(process.execPath, ['scripts/build-bundled-assets.mjs'], { stdio: 'inherit' }); }\n");
      writeFileSync(join(root, 'cli/test/ok.probe.mjs'), "import { it, expect } from 'vitest';\nit('probe', () => expect(1).toBe(1));\n");
      const before = stale ? makeStale(root) : null;
      const r = spawnSync(`${command} -- test/ok.probe.mjs`, { cwd: root, shell: true, encoding: 'utf8', env: envWith(), timeout: 240_000 });
      return { r, root, before };
    };
    const ok = prepare(false);
    expect(ok.r.status, ok.r.stdout + ok.r.stderr).toBe(0);
    const bad = prepare(true);
    expect(bad.r.status).not.toBe(0);
    expect(bad.r.stdout + bad.r.stderr).toContain('plugin/skills/deployment-designer/SKILL.md');
    for (const [rel, bytes] of bad.before!) expect(read(bad.root, rel).equals(bytes), `④ ${rel} 字节不变`).toBe(true);
  });

  it('UT-S08-104: 清单生成器的来源必须显式指定', () => {
    const root = baFixture();
    // 模拟打包暂存：按 prepack 复制资产，再让 guard-check 残留副本与仓库内容不同
    cpSync(join(root, 'skills'), join(root, 'cli/skills'), { recursive: true });
    cpSync(join(root, 'spec'), join(root, 'cli/spec'), { recursive: true });
    cpSync(join(root, 'plugin'), join(root, 'cli/claude-plugin-template'), { recursive: true });
    writeFileSync(join(root, 'cli/claude-plugin-template/bin/guard-check'), '#!/usr/bin/env bash\n# 残留副本\n');
    const script = join(root, 'cli/scripts/build-asset-manifest.mjs');
    const before = read(root, 'cli/asset-manifest.json');
    // ① 无参数：报错，清单不变
    const none = runNode(root, [script]);
    expect(none.status).not.toBe(0);
    expect(none.stderr).toContain('--source');
    expect(read(root, 'cli/asset-manifest.json').equals(before)).toBe(true);
    // ② --source repo：绑定仓库字节
    expect(runNode(root, [script, '--source', 'repo']).status).toBe(0);
    const repoHash = entryHash(root, 'claude-plugin-template/bin/guard-check');
    expect(repoHash).toBe(sha(read(root, 'plugin/bin/guard-check')));
    // ③ --source package：绑定残留副本的字节
    const pack = runNode(root, [script, '--source', 'package']);
    expect(pack.status, pack.stderr).toBe(0);
    const packHash = entryHash(root, 'claude-plugin-template/bin/guard-check');
    expect(packHash).toBe(sha(read(root, 'cli/claude-plugin-template/bin/guard-check')));
    expect(packHash).not.toBe(repoHash);
  });

  it('UT-S08-105: 全部插件技能副本与生成脚本输出一致', () => {
    const { root: tmp, cleanup } = makeTempRoot();
    cleanups.push(cleanup);
    mkdirSync(join(tmp, 'scripts'));
    cpSync(join(REPO, 'scripts/build-plugin-skills.sh'), join(tmp, 'scripts/build-plugin-skills.sh'));
    cpSync(join(REPO, 'skills'), join(tmp, 'skills'), { recursive: true });
    mkdirSync(join(tmp, 'plugin/skills'), { recursive: true });
    const r = spawnSync('bash', ['scripts/build-plugin-skills.sh'], { cwd: tmp, encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    const skills = readdirSync(join(REPO, 'skills')).filter(n => statSync(join(REPO, 'skills', n)).isDirectory());
    for (const skill of ['brownfield-adopter', 'slice-planner']) expect(skills).toContain(skill);
    for (const skill of skills) {
      const copyPath = join(REPO, 'plugin/skills', skill, 'SKILL.md');
      expect(existsSync(copyPath), `${skill} 有插件副本`).toBe(true);
      expect(readFileSync(copyPath).equals(readFileSync(join(tmp, 'plugin/skills', skill, 'SKILL.md'))), `${skill} 与生成结果一致`).toBe(true);
    }
    // 对照源规则：有 SKILL.en.md 的技能，副本正文是英文源
    const cw = readFileSync(join(REPO, 'plugin/skills/change-writer/SKILL.md'), 'utf8');
    expect(existsSync(join(REPO, 'skills/change-writer/SKILL.en.md'))).toBe(true);
    expect(cw.endsWith(readFileSync(join(REPO, 'skills/change-writer/SKILL.en.md'), 'utf8'))).toBe(true);
    // 清单中登记的插件技能副本摘要等于当前文件
    for (const group of Object.values(manifestOf(REPO))) {
      if (!Array.isArray(group)) continue;
      for (const e of group as Array<{ path: string; sha256: string }>) {
        if (!e.path.startsWith('claude-plugin-template/skills/')) continue;
        const rel = e.path.replace('claude-plugin-template/', 'plugin/');
        expect(e.sha256, e.path).toBe(sha(readFileSync(join(REPO, rel))));
      }
    }
  });

  it('UT-S08-106: 生成步骤脚本不使用 Node.js 18 不支持的写法（静态检查）', () => {
    for (const name of ['build-bundled-assets.mjs', 'build-asset-manifest.mjs', 'bump-version.mjs']) {
      const text = readFileSync(join(CLI_ROOT, 'scripts', name), 'utf8');
      expect(text, name).not.toMatch(/import\.meta\.(dirname|filename)\b/);
      expect(text, name).toContain('dirname(fileURLToPath(import.meta.url))');
    }
    expect(JSON.parse(readFileSync(join(CLI_ROOT, 'package.json'), 'utf8')).engines.node).toBe('>=18.0.0');
  });

  const node18 = process.env.OPENLOGOS_NODE18_BIN;
  const node18Ok = !!node18 && existsSync(node18)
    && (spawnSync(node18, ['--version'], { encoding: 'utf8' }).stdout ?? '').startsWith('v18.');
  itOnPlatform(node18Ok, '未通过 OPENLOGOS_NODE18_BIN 提供 Node.js 18', 'UT-S08-107: Node.js 18 上的普通构建（平台限定）', () => {
    const root = baFixture();
    makeStale(root);
    const r = spawnSync(node18!, [join(root, 'cli/scripts/build-bundled-assets.mjs')], { cwd: join(root, 'cli'), encoding: 'utf8', env: envWith() });
    expect(r.status, r.stderr).toBe(0);
    expect(read(root, 'plugin/skills/deployment-designer/SKILL.md').toString('utf8')).toContain('<!-- 夹具改动 -->');
  });

  it('UT-S08-108: 升版入口按仓库字节重算清单，同版本重试幂等', () => {
    const root = baFixture();
    // 残留的打包暂存副本（内容不同）
    mkdirSync(join(root, 'cli/claude-plugin-template/bin'), { recursive: true });
    writeFileSync(join(root, 'cli/claude-plugin-template/bin/guard-check'), '#!/usr/bin/env bash\n# 残留副本\n');
    const current = JSON.parse(read(root, 'cli/package.json').toString('utf8')).version as string;
    const [maj, min, pat] = current.split('.').map(Number);
    const next = `${maj}.${min}.${pat + 1}`;
    const bump = (v: string) => runNode(root, [join(root, 'cli/scripts/bump-version.mjs'), v], envWith(), root);
    const r1 = bump(next);
    expect(r1.status, r1.stderr).toBe(0);
    const repoHash = sha(read(root, 'plugin/bin/guard-check'));
    expect(entryHash(root, 'claude-plugin-template/bin/guard-check')).toBe(repoHash);
    // 模拟「版本已写、摘要未重算」的中断
    const m = manifestOf(root);
    for (const group of Object.values(m)) {
      if (!Array.isArray(group)) continue;
      const e = group.find((x: { path: string }) => x.path === 'claude-plugin-template/bin/guard-check');
      if (e) e.sha256 = '0'.repeat(64);
    }
    writeFileSync(join(root, 'cli/asset-manifest.json'), `${JSON.stringify(m, null, 2)}\n`);
    const carriers = ['cli/package.json', 'plugin/.claude-plugin/plugin.json', 'cli/src/lib/local-release-candidate.ts'];
    const carrierBytes = carriers.map(rel => read(root, rel));
    const r2 = bump(next);
    expect(r2.status, r2.stderr).toBe(0);
    expect(carriers.map(rel => read(root, rel))).toEqual(carrierBytes);
    expect(entryHash(root, 'claude-plugin-template/bin/guard-check')).toBe(repoHash);
    // 再执行一次：全部文件字节不变
    const snap = [...carriers, 'cli/asset-manifest.json'].map(rel => read(root, rel));
    expect(bump(next).status).toBe(0);
    expect([...carriers, 'cli/asset-manifest.json'].map(rel => read(root, rel))).toEqual(snap);
  });

  it('UT-S08-109: 发布策略声明的测试入口与已有检出的迁移', () => {
    const policy = JSON.parse(readFileSync(join(REPO, 'scripts/repo-release-policy.json'), 'utf8'));
    expect(policy.verify.pre_run_command).toBe('cd cli && node scripts/test-with-assets-check.mjs');
    expect(policy.legacy_pre_run_command).toBe('cd cli && npm test');
    const arm = (config: Record<string, unknown> | null) => {
      const root = baFixture();
      if (config) {
        mkdirSync(join(root, 'logos'), { recursive: true });
        writeFileSync(join(root, 'logos/logos.config.json'), `${JSON.stringify(config, null, 2)}\n`);
      }
      const r = runNode(root, ['scripts/release-gate.mjs', 'apply'], envWith(), root);
      const cfg = JSON.parse(read(root, 'logos/logos.config.json').toString('utf8'));
      return { r, cfg };
    };
    const base = { locale: 'zh', verify: { result_path: 'logos/resources/verify/test-results.jsonl', layered: { shared_paths: [] } } };
    // ① 无本机配置
    const a = arm(null);
    expect(a.r.status, a.r.stderr).toBe(0);
    expect(a.cfg.verify.pre_run_command).toBe(policy.verify.pre_run_command);
    // ② 旧默认命令：迁移
    const b = arm({ ...base, verify: { ...base.verify, pre_run_command: 'cd cli && npm test' } });
    expect(b.r.status, b.r.stderr).toBe(0);
    expect(b.cfg.verify.pre_run_command).toBe(policy.verify.pre_run_command);
    expect(b.r.stdout).toContain('把本仓旧测试入口迁移为显式资产校验入口');
    expect(b.cfg.locale).toBe('zh');
    // ③ 自定义命令：不改写，提示手工加入
    const c = arm({ ...base, verify: { ...base.verify, pre_run_command: 'cd cli && npm run test:fast' } });
    expect(c.r.status, c.r.stderr).toBe(0);
    expect(c.cfg.verify.pre_run_command).toBe('cd cli && npm run test:fast');
    expect(c.r.stdout).toContain('OPENLOGOS_BUNDLED_ASSETS_MODE=check');
    // ④ 没有任何测试命令：补齐
    const d = arm({ ...base });
    expect(d.r.status, d.r.stderr).toBe(0);
    expect(d.cfg.verify.pre_run_command).toBe(policy.verify.pre_run_command);
  });
});

describe('S08 随包资产生成步骤 — 场景', () => {
  it('ST-S08-46: 端到端：改随包源后照常构建即可通过资产校验', () => {
    const root = baFixture({ withSource: true });
    const enSkill = 'skills/change-writer/SKILL.en.md';
    const copyRel = 'plugin/skills/change-writer/SKILL.md';
    const copyBefore = read(root, copyRel);
    writeFileSync(join(root, enSkill), `${read(root, enSkill).toString('utf8')}\nFixture wording change.\n`);
    const i18n = join(root, 'cli/src/i18n.ts');
    writeFileSync(i18n, `${readFileSync(i18n, 'utf8')}\nexport const BUNDLED_ASSETS_FIXTURE_MARK = 'fixture-mark';\n`);
    // ① npm run build（写入模式）
    const b = spawnSync('npm', ['run', 'build'], { cwd: join(root, 'cli'), encoding: 'utf8', env: envWith(), timeout: 240_000 });
    expect(b.status, b.stdout + b.stderr).toBe(0);
    expect(read(root, 'cli/dist/i18n.js').toString('utf8')).toContain('fixture-mark');
    expect(read(root, copyRel).equals(copyBefore), '插件副本字节已变化').toBe(false);
    expect(read(root, copyRel).toString('utf8')).toContain('Fixture wording change.');
    expect(entryHash(root, 'dist/i18n.js')).toBe(sha(read(root, 'cli/dist/i18n.js')));
    // ② 校验模式：一致
    expect(bundled(root, envWith({ OPENLOGOS_BUNDLED_ASSETS_MODE: 'check' })).status).toBe(0);
    // ③ 恢复旧副本：校验模式失败并点名
    writeFileSync(join(root, copyRel), copyBefore);
    const r = bundled(root, envWith({ OPENLOGOS_BUNDLED_ASSETS_MODE: 'check' }));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(copyRel);
    expect(read(root, copyRel).equals(copyBefore)).toBe(true);
  });
});
