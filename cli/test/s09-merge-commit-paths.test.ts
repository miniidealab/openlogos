/**
 * bundle-assets-and-decision-sync [code] 切片 1：合并后的规格提交清单与决策计数器对齐（Team #32）。
 *
 * 覆盖 UT-S09-585～UT-S09-591、ST-S09-228，与 logos/resources/test/core-S09-test-cases.md
 * 「S09 合并后的规格提交清单与决策计数器测试（bundle-assets-and-decision-sync）」严格对齐；
 * 功能规格 §2.127.2、§2.127.3；spec/cli-json-output.md「openlogos merge 规格提交清单」。
 * 夹具为 `mktemp -d` 下 git 仓库化的 frontier 夹具（.gitignore 排除 /logos/resources/*，既有规格以 git add -f 入库）；
 * CLI 用例执行本仓构建后的 cli/dist/index.js。结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl。
 */
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanupFixtureRoots, cli, frontierFixture, put } from './frontier-fixture.js';
import { mergeDirect } from '../src/lib/merge-direct.js';
import { buildPrototypeHooks, type PrototypeCommitOutcome } from '../src/commands/merge.js';

vi.setConfig({ testTimeout: 180_000 });
afterAll(() => cleanupFixtureRoots());

const FEATURE = 'logos/resources/prd/2-product-design/1-feature-specs/core-01-feature-specs.md';
const SCENARIO = 'logos/resources/prd/3-technical-plan/2-scenario-implementation/core-S01-flow.md';
const TEST = 'logos/resources/test/core-S01-test-cases.md';
const CREATED = 'logos/resources/prd/3-technical-plan/2-scenario-implementation/core-S02-new.md';
const NEW_C = 'logos/resources/prd/3-technical-plan/2-scenario-implementation/core-S03-more.md';
const YAML = 'logos/logos-project.yaml';
const PROTO = 'logos/resources/prd/2-product-design/2-page-design/core-01-home.html';

const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
type Fixture = ReturnType<typeof frontierFixture>;

const envSaved: Record<string, string | undefined> = {};
afterEach(() => {
  for (const [k, v] of Object.entries(envSaved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
});

function git(root: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}：${r.stderr}`);
  return r.stdout;
}
const deltaPathOf = (target: string) => target.replace(/^logos\/resources\//, 'deltas/');
function writeDelta(f: Fixture, target: string, content: string): void {
  put(f.root, `logos/changes/${f.slug}/${deltaPathOf(target)}`, content);
}
function removeDelta(f: Fixture, target: string): void {
  rmSync(join(f.proposalDir, ...deltaPathOf(target).split('/')));
}
const read = (f: Fixture, rel: string) => readFileSync(join(f.root, ...rel.split('/')));
const marker = (f: Fixture) => JSON.parse(readFileSync(join(f.proposalDir, 'SPEC_MERGED'), 'utf8')) as Record<string, any>;
const staged = (f: Fixture) => git(f.root, ['diff', '--cached', '--name-only']).split('\n').filter(Boolean).sort();

/**
 * 夹具 MC：frontier 夹具 + 被忽略的规格目录。`.gitignore` 含 `/logos/resources/*`，既有规格以 git add -f 入库后初始提交。
 * `yaml` 覆盖 logos-project.yaml；`decisions` 预置已落盘（已入库）的决策记录。
 */
function mcFixture(opts: { created?: boolean; yaml?: string; decisions?: string[] } = {}): Fixture {
  const f = frontierFixture();
  if (opts.yaml) put(f.root, YAML, opts.yaml);
  for (const d of opts.decisions ?? []) put(f.root, `logos/resources/decisions/${d}`, `# ${d}\n\n## 决策\n\n已落盘。\n`);
  if (opts.created !== false) writeDelta(f, CREATED, '## ADDED — 新场景\n\n第一版场景内容。\n');
  put(f.root, '.gitignore', '/logos/resources/*\n');
  git(f.root, ['init', '-q']);
  git(f.root, ['config', 'user.email', 'fixture@example.com']);
  git(f.root, ['config', 'user.name', 'fixture']);
  git(f.root, ['config', 'commit.gpgsign', 'false']);
  git(f.root, ['add', '-A']);
  git(f.root, ['add', '-f', 'logos/resources']);
  git(f.root, ['commit', '-q', '-m', 'init']);
  return f;
}

function mergeCli(f: Fixture, extra: string[] = [], json = true) {
  const r = spawnSync(process.execPath, [cli, 'merge', f.slug, ...extra, ...(json ? ['--format', 'json'] : [])], {
    cwd: f.root, encoding: 'utf8', timeout: 120_000,
    env: { ...process.env, OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY: '0' },
  });
  const data = json && r.status === 0 ? JSON.parse(r.stdout.trim().split('\n').pop()!).data : null;
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, data };
}

function stage(f: Fixture, paths: string[]): void {
  git(f.root, ['add', '-f', '--', ...paths]);
}

const yamlWith = (counter: number | null) => [
  'project:', '  name: Frontier Fixture', 'modules:', '  - id: core', '    name: Core', '    lifecycle: launched',
  'scenario_counter:', '  next_id: 40', ...(counter === null ? [] : ['decision_counter:', `  next_id: ${counter}`]), 'resource_index: []', '',
].join('\n');
const nextIdOf = (f: Fixture) => Number(/decision_counter:\s*\n\s+next_id:\s*(\d+)/.exec(read(f, YAML).toString('utf8'))?.[1]);

describe('S09 合并后的规格提交清单与决策计数器（bundle-assets-and-decision-sync）', () => {
  it('UT-S09-585: 首次合并的规格提交清单（含被忽略的新文件）', () => {
    const f = mcFixture();
    const r = mergeCli(f);
    expect(r.status, r.stderr).toBe(0);
    expect(r.data.result).toBe('merged');
    expect(r.data.targets).toContain(CREATED);
    expect(r.data.targets).not.toContain(YAML);
    const cp: string[] = r.data.commit_paths;
    expect(cp).toEqual([...cp].sort());
    expect(new Set(cp).size).toBe(cp.length);
    for (const p of [CREATED, TEST, YAML]) expect(cp, p).toContain(p);
    expect(r.data.commit_paths_edited).toEqual([]);
    const m = marker(f);
    expect(m.commit_paths).toEqual(cp);
    expect(m.commit_digests[YAML]).toBe(sha(read(f, YAML)));
    expect(m.commit_digests[CREATED]).toBe(sha(read(f, CREATED)));
    stage(f, cp);
    expect(staged(f)).toContain(CREATED);
    // 文本输出含一行 git add -f 提示（already-merged 重试取回）
    const text = mergeCli(f, [], false);
    expect(text.status, text.stderr).toBe(0);
    expect(text.stdout).toContain('git add -f -- ');
    expect(text.stdout).toContain(CREATED);
  });

  it('UT-S09-586: 增量修正的撤回写回、漂移目标与混合修正计入清单', () => {
    // 臂 ①：撤回 FEATURE；SCENARIO 存在可采用的漂移（主文档已等于新 delta 的合并结果）
    const f = mcFixture();
    expect(mergeCli(f).status).toBe(0);
    git(f.root, ['add', '-A']); git(f.root, ['add', '-f', 'logos/resources']); git(f.root, ['commit', '-q', '-m', 'merge']);
    removeDelta(f, FEATURE);
    writeDelta(f, SCENARIO, '## MODIFIED — 一、判据\n\n第三版正文。\n');
    put(f.root, SCENARIO, read(f, SCENARIO).toString('utf8').replace('新正文。', '第三版正文。'));
    const r1 = mergeCli(f);
    expect(r1.status, r1.stderr).toBe(0);
    expect(r1.data.result).toBe('amended');
    expect(r1.data.amend.targets_restored).toContain(FEATURE);
    expect(r1.data.commit_paths).toContain(FEATURE);
    expect(r1.data.drift.adopted).toContain(SCENARIO);
    expect(r1.data.commit_paths).toContain(SCENARIO);
    const last = marker(f).amendments.at(-1);
    expect(last.commit_paths).toEqual(r1.data.commit_paths);
    expect(last.commit_digests[FEATURE]).toBe(sha(read(f, FEATURE)));
    stage(f, r1.data.commit_paths);
    expect(staged(f)).toContain(FEATURE);

    // 臂 ②：A 有不可采用的漂移，同时新增被忽略的规格 C；--restore-drift 一次完成
    const g = mcFixture();
    expect(mergeCli(g).status).toBe(0);
    git(g.root, ['add', '-A']); git(g.root, ['add', '-f', 'logos/resources']); git(g.root, ['commit', '-q', '-m', 'merge']);
    put(g.root, FEATURE, `${read(g, FEATURE).toString('utf8')}\n人工直接改动。\n`);
    writeDelta(g, NEW_C, '## ADDED — 另一个场景\n\n内容。\n');
    const r2 = mergeCli(g, ['--restore-drift']);
    expect(r2.status, r2.stderr).toBe(0);
    expect(r2.data.result).toBe('drift-restored');
    expect(r2.data.amend).toBeNull();
    expect(r2.data.commit_paths).toEqual(expect.arrayContaining([FEATURE, NEW_C]));
    const retry = mergeCli(g);
    expect(retry.status, retry.stderr).toBe(0);
    expect(retry.data.result).toBe('already-merged');
    expect(retry.data.commit_paths).toContain(NEW_C);
    stage(g, retry.data.commit_paths);
    expect(staged(g)).toContain(NEW_C);
  });

  it('UT-S09-587: 原型产物计入清单', () => {
    // 原型落盘由阶段钩子完成：已落盘的原型路径计入清单并按落盘字节取摘要；未落盘时不计入
    const f = mcFixture();
    put(f.root, PROTO, '<html><body>home</body></html>\n');
    const res = mergeDirect(f.root, f.proposalDir, f.slug, { landedPrototypes: () => [PROTO] });
    expect(res.commit_paths).toContain(PROTO);
    expect(marker(f).commit_digests[PROTO]).toBe(sha(read(f, PROTO)));
    const g = mcFixture();
    const res2 = mergeDirect(g.root, g.proposalDir, g.slug, { landedPrototypes: () => [] });
    expect(res2.commit_paths).not.toContain(PROTO);
    // 命令层钩子：只有原型事务已提交（tier=committed）时才报告落盘路径
    const outcome: PrototypeCommitOutcome = { tier: 'committed', committed: ['core-01-home.html'] };
    expect(buildPrototypeHooks(f.proposalDir, f.root, f.slug, outcome).landedPrototypes!()).toEqual([PROTO]);
    const skipped: PrototypeCommitOutcome = { tier: 'skipped', committed: [] };
    expect(buildPrototypeHooks(f.proposalDir, f.root, f.slug, skipped).landedPrototypes!()).toEqual([]);
  });

  it('UT-S09-588: 决策计数器对齐', () => {
    const arm = (counter: number, landed: number, delta: number | null) => {
      const decisions = Array.from({ length: landed }, (_, i) => `core-D${String(i + 1).padStart(2, '0')}-d${i + 1}.md`);
      const f = mcFixture({ created: false, yaml: yamlWith(counter), decisions });
      if (delta !== null) {
        writeDelta(f, `logos/resources/decisions/core-D${String(delta).padStart(2, '0')}-x.md`, '## ADDED — 决策\n\n新的决策。\n');
      }
      const before = read(f, YAML);
      const r = mergeCli(f);
      expect(r.status, r.stderr).toBe(0);
      return { f, r, before };
    };
    // ① next_id=5，已落盘 D01～D04，新增 D05 → 6，清单含 yaml，与 SPEC_MERGED 中的摘要一致（同一份字节）
    const a = arm(5, 4, 5);
    expect(nextIdOf(a.f)).toBe(6);
    expect(a.r.data.commit_paths).toContain(YAML);
    expect(marker(a.f).commit_digests[YAML]).toBe(sha(read(a.f, YAML)));
    // ② next_id=3，已落盘 D01～D06，无决策 delta → 7
    const b = arm(3, 6, null);
    expect(nextIdOf(b.f)).toBe(7);
    expect(b.r.data.commit_paths).toContain(YAML);
    // ③ next_id=7，已落盘 D01～D06 → 不变，yaml 字节不变、不计入清单
    const c = arm(7, 6, null);
    expect(nextIdOf(c.f)).toBe(7);
    expect(read(c.f, YAML).equals(c.before)).toBe(true);
    expect(c.r.data.commit_paths).not.toContain(YAML);
    // ④ next_id=9，新增 D07 → 只升不降，仍为 9
    const d = arm(9, 6, 7);
    expect(nextIdOf(d.f)).toBe(9);
  });

  it('UT-S09-589: 批次失败时标记、决策文件、索引与计数器一致', () => {
    const decisionTarget = 'logos/resources/decisions/core-D05-x.md';
    const f = mcFixture({ created: false, yaml: yamlWith(5), decisions: ['core-D01-a.md', 'core-D02-b.md', 'core-D03-c.md', 'core-D04-d.md'] });
    writeDelta(f, decisionTarget, '## ADDED — 决策\n\n新的决策。\n');
    const yamlBefore = read(f, YAML);
    envSaved.OPENLOGOS_TEST_MERGE_FAIL_AFTER = process.env.OPENLOGOS_TEST_MERGE_FAIL_AFTER;
    process.env.OPENLOGOS_TEST_MERGE_FAIL_AFTER = decisionTarget;
    expect(() => mergeDirect(f.root, f.proposalDir, f.slug)).toThrow();
    expect(existsSync(join(f.proposalDir, 'SPEC_MERGED'))).toBe(false);
    expect(existsSync(join(f.root, ...decisionTarget.split('/')))).toBe(false);
    expect(read(f, YAML).equals(yamlBefore)).toBe(true);
    delete process.env.OPENLOGOS_TEST_MERGE_FAIL_AFTER;
    const res = mergeDirect(f.root, f.proposalDir, f.slug);
    expect(existsSync(join(f.proposalDir, 'SPEC_MERGED'))).toBe(true);
    expect(existsSync(join(f.root, ...decisionTarget.split('/')))).toBe(true);
    expect(nextIdOf(f)).toBe(6);
    expect(res.commit_paths).toEqual(expect.arrayContaining([decisionTarget, YAML]));
  });

  it('UT-S09-590: 中断后重试取回清单与编辑提示', () => {
    const merged = () => { const f = mcFixture(); const r = mergeCli(f); expect(r.status, r.stderr).toBe(0); return { f, r }; };
    // ① 不改任何文件
    const a = merged();
    const ra = mergeCli(a.f);
    expect(ra.data.result).toBe('already-merged');
    expect(ra.data.targets).toEqual([]);
    expect(ra.data.commit_paths).toEqual(a.r.data.commit_paths);
    expect(ra.data.commit_paths_edited).toEqual([]);
    stage(a.f, ra.data.commit_paths);
    expect(staged(a.f)).toContain(CREATED);
    // ② 编辑新场景文档
    const b = merged();
    put(b.f.root, CREATED, `${read(b.f, CREATED).toString('utf8')}\n编辑。\n`);
    const rb = mergeCli(b.f);
    expect(rb.data.commit_paths).toEqual(b.r.data.commit_paths);
    expect(rb.data.commit_paths_edited).toEqual([CREATED]);
    const tb = mergeCli(b.f, [], false);
    expect(tb.stdout).toContain('请核对合并版本');
    // ③ 编辑项目索引
    const c = merged();
    put(c.f.root, YAML, `${read(c.f, YAML).toString('utf8')}# 编辑\n`);
    expect(mergeCli(c.f).data.commit_paths_edited).toEqual([YAML]);
    // ④ 增量修正撤回 FEATURE 后编辑 FEATURE
    const d = merged();
    git(d.f.root, ['add', '-A']); git(d.f.root, ['add', '-f', 'logos/resources']); git(d.f.root, ['commit', '-q', '-m', 'merge']);
    removeDelta(d.f, FEATURE);
    const amend = mergeCli(d.f);
    expect(amend.data.result, amend.stderr).toBe('amended');
    put(d.f.root, FEATURE, `${read(d.f, FEATURE).toString('utf8')}\n编辑。\n`);
    const rd = mergeCli(d.f);
    expect(rd.data.result).toBe('already-merged');
    expect(rd.data.commit_paths_edited).toEqual([FEATURE]);
    // ⑤ 本版之前写出的 SPEC_MERGED（无 commit_paths）
    const e = merged();
    const m = marker(e.f);
    delete m.commit_paths; delete m.commit_digests;
    writeFileSync(join(e.f.proposalDir, 'SPEC_MERGED'), `${JSON.stringify(m, null, 2)}\n`);
    const re = mergeCli(e.f);
    expect(re.data.result).toBe('already-merged');
    expect(re.data.commit_paths).toEqual([]);
    expect(re.data.commit_paths_edited).toEqual([]);
  });

  it('UT-S09-591: 生成的指令文件第 5 步写明按清单入库', () => {
    for (const locale of ['zh', 'en'] as const) {
      const root = mkdtempSync(join(tmpdir(), `ol-s09-591-${locale}-`));
      try {
        spawnSync('git', ['init', '-q'], { cwd: root });
        const init = spawnSync(process.execPath, [cli, 'init', 'p', '--locale', locale, '--ai-tool', 'claude-code'], { cwd: root, encoding: 'utf8' });
        expect(init.status, init.stderr).toBe(0);
        const yamlPath = join(root, 'logos', 'logos-project.yaml');
        writeFileSync(yamlPath, readFileSync(yamlPath, 'utf8').replace(/lifecycle:\s*\S+/g, 'lifecycle: launched'));
        const sync = spawnSync(process.execPath, [cli, 'sync'], { cwd: root, encoding: 'utf8' });
        expect(sync.status, sync.stderr).toBe(0);
        for (const file of ['CLAUDE.md', 'AGENTS.md']) {
          const text = readFileSync(join(root, file), 'utf8');
          const step5 = text.split('\n').find(l => (locale === 'zh' ? l.startsWith('5. merge 完成后') : l.startsWith('5. After merge')));
          expect(step5, `${locale} ${file}`).toBeTruthy();
          if (locale === 'zh') {
            expect(step5).toContain('按 `openlogos merge` 给出的规格提交清单强制入库');
            expect(step5).toContain('不执行无路径参数的 `git add -u`');
          } else {
            expect(step5).toContain('force-stage exactly the spec commit list printed by `openlogos merge`');
            expect(step5).toContain('never run a bare `git add -u`');
          }
        }
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  });
});

describe('S09 合并后的规格提交清单 — 场景', () => {
  it('ST-S09-228: 端到端：被忽略的新决策记录与场景文档随规格提交入库，无关改动不夹带', () => {
    const f = mcFixture({ yaml: yamlWith(3), decisions: ['core-D01-a.md', 'core-D02-b.md'] });
    const decision = 'logos/resources/decisions/core-D03-x.md';
    writeDelta(f, decision, '## ADDED — 决策\n\n新的决策。\n');
    put(f.root, 'src/app.js', 'console.log(1);\n');
    put(f.root, 'docs/old.md', '# 旧文档\n');
    git(f.root, ['add', '-A']); git(f.root, ['commit', '-q', '-m', 'add tracked files']);
    put(f.root, 'src/app.js', 'console.log(2);\n');
    unlinkSync(join(f.root, 'docs', 'old.md'));
    // ① 合并后不暂存，模拟中断
    expect(mergeCli(f).status).toBe(0);
    // ② 重试取回清单，只按清单暂存并提交
    const r = mergeCli(f);
    expect(r.data.result).toBe('already-merged');
    const cp: string[] = r.data.commit_paths;
    expect(cp).toEqual(expect.arrayContaining([decision, CREATED, YAML]));
    stage(f, cp);
    git(f.root, ['commit', '-q', '-m', 'merge specs']);
    // ③ 提交的路径集合等于清单；新文件入库；计数器已提交；无关改动仍未暂存
    const committed = git(f.root, ['show', '--name-only', '--format=', 'HEAD']).split('\n').filter(Boolean).sort();
    expect(committed).toEqual([...cp].sort());
    const tracked = git(f.root, ['ls-files', 'logos/resources']);
    expect(tracked).toContain(decision);
    expect(tracked).toContain(CREATED);
    expect(git(f.root, ['show', `HEAD:${YAML}`])).toMatch(/decision_counter:\s*\n\s+next_id:\s*4/);
    const status = git(f.root, ['status', '--porcelain']);
    expect(status).toMatch(/^ M src\/app\.js$/m);
    expect(status).toMatch(/^ D docs\/old\.md$/m);
  });
});
