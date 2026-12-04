/**
 * flow-marker-timestamps 切片 3：合并写入开始时间（功能规格 §2.124.3、§2.69.2；需求 AC-SPEC-MERGED-START-01～03）。
 * 用例 ID 与 logos/resources/test/core-S09-test-cases.md「S09 合并写入开始时间测试（flow-marker-timestamps）」严格对齐：
 * UT-S09-568～UT-S09-572、ST-S09-225。
 * 夹具 SM：一次性 git 项目（单模块 core launched，已合并测试规格 core-S01）；甲——delta 修改 core-S01 测试规格；
 * 乙——没有 [delta]、只有空 [code] 的纯代码提案（以「## 复用测试 ID」引用 UT-S01-01）。
 * 命令执行本仓构建后的 cli/dist/index.js；除 UT-S09-571 / 572 的测试注入外，均在默认环境（不设 NODE_ENV=test 与内部测试开关）运行。
 * 测试结果由全局 OpenLogos reporter（vitest.config.ts 注册）写入 logos/resources/verify/test-results.jsonl。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stringify as stringifyYaml } from 'yaml';
import { makeTempRoot, scaffoldProject, withCompleteClarification } from './helpers.js';
import { parseStrictTimestampMs } from '../src/lib/timestamp.js';

vi.setConfig({ testTimeout: 180_000 });

const CLI = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'dist', 'index.js');
const SPEC_REL = 'logos/resources/test/core-S01-test-cases.md';
const SPEC_DELTA = 'deltas/test/core-S01-test-cases.md';
const BASE_TABLE = '| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |\n|---|---|---|---|---|---|\n| UT-S01-01 | 既有 | 既有 | 无 | 无 | 通过 |\n';

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

type Kind = 'delta' | 'nodelta';
interface Sm { root: string; slug: string; dir: string }

const GIT_LOCATION_ENV_KEYS = [
  'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_COMMON_DIR',
  'GIT_NAMESPACE', 'GIT_PREFIX', 'GIT_CEILING_DIRECTORIES', 'GIT_CONFIG', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_SYSTEM',
  'GIT_CONFIG_COUNT', 'GIT_CONFIG_PARAMETERS',
];
/** 夹具子进程环境：清除外层 Git 定位变量（与 smoke runner 的 cleanEnv 同一集合），夹具的 git 与 CLI 只作用于一次性仓库。 */
function isolatedEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  for (const k of Object.keys(env)) {
    if (GIT_LOCATION_ENV_KEYS.includes(k) || /^GIT_CONFIG_(KEY|VALUE)_\d+$/.test(k)) delete env[k];
  }
  return env;
}
function sh(cwd: string, cmd: string, args: string[]) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', env: isolatedEnv() });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} 失败：${r.stderr}`);
}
/** 默认环境：去掉 NODE_ENV 与内部测试开关；extra 只用于测试注入（UT-S09-571 / 572）。 */
function cli(root: string, args: string[], extra: Record<string, string> = {}) {
  const env: NodeJS.ProcessEnv = isolatedEnv();
  for (const k of Object.keys(env)) if (k === 'NODE_ENV' || k.startsWith('OPENLOGOS_TEST_') || k === 'OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY') delete env[k];
  Object.assign(env, extra);
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: root, encoding: 'utf8', timeout: 120_000, env });
  const last = (text: string) => text.split('\n').reverse().find(l => l.trim().startsWith('{'));
  let data: any = null;
  try { const l = last(r.stdout ?? ''); data = l ? JSON.parse(l).data : null; } catch { data = null; }
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', data };
}
const merge = (f: Sm, extra: Record<string, string> = {}) => cli(f.root, ['merge', f.slug, '--format', 'json'], extra);
const specMergedPath = (f: Sm) => join(f.dir, 'SPEC_MERGED');
const specMerged = (f: Sm) => JSON.parse(readFileSync(specMergedPath(f), 'utf8'));
const deltaV = (n: string) => `## MODIFIED — 一、既有用例\n\n${BASE_TABLE}| UT-S01-02 | 新增 ${n} | 新增 | 无 | 无 | 通过 |\n`;

/** 夹具 SM：kind=delta 为甲（delta 已产出并勾选），nodelta 为乙；ready=true 时甲停在 ready-to-delta（无 delta、未勾、无 PLAN_APPROVED）。 */
function sm(kind: Kind, opts: { ready?: boolean } = {}): Sm {
  const slug = kind === 'delta' ? 'sm-a' : 'sm-b';
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  scaffoldProject(root, { locale: 'zh' });
  writeFileSync(join(root, 'logos', 'logos-project.yaml'), stringifyYaml({
    modules: [{ id: 'core', name: 'Core', lifecycle: 'launched', product_type: 'cli' }],
    deployment_gates: { core: { deployment_required: false, smoke_required: false } },
  }, { lineWidth: 0 }));
  mkdirSync(dirname(join(root, SPEC_REL)), { recursive: true });
  writeFileSync(join(root, SPEC_REL), `# core-S01 测试用例\n\n## 一、既有用例\n\n${BASE_TABLE}`);
  writeFileSync(join(root, 'logos', '.openlogos-guard'),
    JSON.stringify({ activeChange: slug, module: 'core', createdAt: '2026-12-04T00:00:00.000Z' }));
  const dir = join(root, 'logos', 'changes', slug);
  mkdirSync(dir, { recursive: true });
  const scope = kind === 'delta' ? '- 影响的测试规格：core-S01' : '- 影响的代码：cli';
  writeFileSync(join(dir, 'proposal.md'), withCompleteClarification([
    `# 变更提案：${slug}`, '', '> module: core', '', '## 变更原因', '夹具。', '', '## 变更类型', kind === 'delta' ? '需求级' : '代码级', '',
    '## 变更范围', scope, '', '## 部署影响', '- 是否需要部署：否', '- 部署原因：夹具', '- 影响环境：无',
    '- 是否涉及数据迁移：否', '- 是否需要回滚预案：否', '- 是否需要 smoke：否', '',
    '## 变更概述', '需要 CLI 代码、测试和 reporter 实现。', '', '## 复用测试 ID', '', '- UT-S01-01 — 回归覆盖',
  ].join('\n')));
  if (kind === 'delta') {
    const done = opts.ready ? ' ' : 'x';
    writeFileSync(join(dir, 'tasks.md'), `# 实现任务\n\n## [delta] 规格变更\n- [${done}] 产出 \`${SPEC_DELTA}\` — 新增用例\n\n## [code] 代码实现\n`);
    if (!opts.ready) {
      mkdirSync(join(dir, 'deltas', 'test'), { recursive: true });
      writeFileSync(join(dir, SPEC_DELTA), deltaV('v1'));
      writeFileSync(join(dir, 'PLAN_APPROVED'), '{}\n');
    }
  } else {
    writeFileSync(join(dir, 'tasks.md'), '# 实现任务\n\n## [code] 代码实现\n');
    writeFileSync(join(dir, 'PLAN_APPROVED'), '{}\n');
  }
  sh(root, 'git', ['init', '-q']);
  sh(root, 'git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', 'add', '-A']);
  sh(root, 'git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-qm', 'init']);
  return { root, slug, dir };
}
function ms(v: unknown): number {
  const n = parseStrictTimestampMs(v);
  expect(n, `合法时间：${String(v)}`).not.toBeNull();
  return n!;
}

describe('S09 合并写入开始时间 — 单元测试', () => {
  it('UT-S09-568: 首次合并写入开始时间：有 delta 与无 delta', () => {
    // 外层环境带 Git 定位变量（指向另一个一次性仓库）：夹具与 CLI 不得把暂存或提交写进该仓库
    const outer = makeTempRoot();
    cleanups.push(outer.cleanup);
    writeFileSync(join(outer.root, 'host.txt'), 'host\n');
    sh(outer.root, 'git', ['init', '-q']);
    sh(outer.root, 'git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', 'add', '-A']);
    sh(outer.root, 'git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-qm', 'host']);
    writeFileSync(join(outer.root, 'host.txt'), 'host 未提交改动\n');
    const outerState = () => ({
      head: spawnSync('git', ['rev-parse', 'HEAD'], { cwd: outer.root, encoding: 'utf8', env: isolatedEnv() }).stdout.trim(),
      index: readFileSync(join(outer.root, '.git', 'index')).toString('base64'),
    });
    const before = outerState();
    const saved = { GIT_DIR: process.env.GIT_DIR, GIT_WORK_TREE: process.env.GIT_WORK_TREE, GIT_INDEX_FILE: process.env.GIT_INDEX_FILE };
    process.env.GIT_DIR = join(outer.root, '.git');
    process.env.GIT_WORK_TREE = outer.root;
    process.env.GIT_INDEX_FILE = join(outer.root, '.git', 'index');
    cleanups.push(() => {
      for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    });
    for (const kind of ['delta', 'nodelta'] as const) {
      const f = sm(kind);
      const t0 = Date.now();
      const r = merge(f);
      expect(r.status, `${kind}: ${r.stderr}`).toBe(0);
      expect(r.data?.result).toBe('merged');
      const rec = specMerged(f);
      expect(rec.type).toBe('merge_complete');
      const started = ms(rec.started_at);
      const completed = ms(rec.completed_at);
      expect(started).toBeGreaterThanOrEqual(t0);
      expect(started).toBeLessThanOrEqual(completed);
      expect(rec.test_change_set).toBeTruthy();
      expect(rec.merge_baseline).toBeTruthy();
      if (kind === 'nodelta') expect(rec.merge_baseline.targets).toEqual([]);
      // 键顺序：started_at 紧挨 completed_at 之前
      expect(Object.keys(rec).slice(0, 3)).toEqual(['type', 'started_at', 'completed_at']);
      // 夹具仓库自己有提交（不是写进了外层仓库）
      const own = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: f.root, encoding: 'utf8', env: isolatedEnv() }).stdout.trim();
      expect(realpathSync(own)).toBe(realpathSync(f.root));
    }
    expect(outerState()).toEqual(before);
  });

  it('UT-S09-569: 已合并后的再次调用不改写开始时间', () => {
    const f = sm('delta');
    expect(merge(f).status).toBe(0);
    const first = specMerged(f);
    const bytes = readFileSync(specMergedPath(f));
    sh(f.root, 'git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', 'add', '-A']);
    sh(f.root, 'git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-qm', 'merge']);
    // ① delta 不变：already-merged，字节不变
    const again = merge(f);
    expect(again.status, again.stderr).toBe(0);
    expect(again.data?.result).toBe('already-merged');
    expect(readFileSync(specMergedPath(f)).equals(bytes)).toBe(true);
    // ② 修改 delta：增量修正沿用首次的两个时间
    writeFileSync(join(f.dir, SPEC_DELTA), deltaV('v2'));
    const amended = merge(f);
    expect(amended.status, amended.stderr).toBe(0);
    expect(amended.data?.result).toBe('amended');
    expect(specMerged(f).started_at).toBe(first.started_at);
    expect(specMerged(f).completed_at).toBe(first.completed_at);
    // ③ 直接改主文档后 --restore-drift：沿用
    writeFileSync(join(f.root, SPEC_REL), `${readFileSync(join(f.root, SPEC_REL), 'utf8')}\n直接改动。\n`);
    const restored = cli(f.root, ['merge', f.slug, '--restore-drift', '--format', 'json']);
    expect(restored.status, restored.stderr).toBe(0);
    expect(restored.data?.result).toBe('drift-restored');
    expect(specMerged(f).started_at).toBe(first.started_at);
    expect(specMerged(f).completed_at).toBe(first.completed_at);
    // ④ 旧记录（无 started_at）修正后仍没有该字段
    const g = sm('delta');
    expect(merge(g).status).toBe(0);
    const rec = specMerged(g);
    delete rec.started_at;
    writeFileSync(specMergedPath(g), `${JSON.stringify(rec, null, 2)}\n`);
    writeFileSync(join(g.dir, SPEC_DELTA), deltaV('v2'));
    const old = merge(g);
    expect(old.status, old.stderr).toBe(0);
    expect(old.data?.result).toBe('amended');
    expect(specMerged(g)).not.toHaveProperty('started_at');
  });

  it('UT-S09-570: 准入拒绝后重跑取成功那次的开始时刻', () => {
    const f = sm('delta');
    writeFileSync(join(f.dir, SPEC_DELTA), `${BASE_TABLE}| UT-S01-02 | 缺段标记 | 新增 | 无 | 无 | 通过 |\n`);
    const bad = merge(f);
    expect(bad.status).not.toBe(0);
    expect(existsSync(specMergedPath(f))).toBe(false);
    writeFileSync(join(f.dir, SPEC_DELTA), deltaV('v1'));
    const t2 = Date.now();
    const ok = merge(f);
    expect(ok.status, ok.stderr).toBe(0);
    expect(ok.data?.result).toBe('merged');
    const rec = specMerged(f);
    expect(ms(rec.started_at)).toBeGreaterThanOrEqual(t2);
    expect(ms(rec.started_at)).toBeLessThanOrEqual(ms(rec.completed_at));
  });

  it('UT-S09-571: 记录已落盘后命令非零退出：重跑不改写', () => {
    const f = sm('delta');
    const t0 = Date.now();
    const failed = merge(f, { NODE_ENV: 'test', OPENLOGOS_TEST_APPLY_CLEANUP_FAIL: '1' });
    expect(failed.status).not.toBe(0);
    expect(existsSync(specMergedPath(f)), failed.stderr).toBe(true);
    const rec = specMerged(f);
    expect(ms(rec.started_at)).toBeGreaterThanOrEqual(t0);
    const bytes = readFileSync(specMergedPath(f));
    const rerun = merge(f);
    expect(rerun.status, rerun.stderr).toBe(0);
    expect(rerun.data?.result).toBe('already-merged');
    expect(readFileSync(specMergedPath(f)).equals(bytes)).toBe(true);
  });

  it('UT-S09-572: 开始时间取自命令入口、完成时间另行采样', () => {
    const A = '2026-12-04T00:00:00.000Z';
    const B = '2026-12-04T00:00:05.000Z';
    for (const kind of ['delta', 'nodelta'] as const) {
      const f = sm(kind);
      const r = merge(f, { NODE_ENV: 'test', OPENLOGOS_TEST_MERGE_CLOCK: `${A},${B}` });
      expect(r.status, `${kind}: ${r.stderr}`).toBe(0);
      const rec = specMerged(f);
      expect(rec.started_at, kind).toBe(A);
      expect(rec.completed_at, kind).toBe(B);
    }
    // 两次采样相等（快速合并）合法
    const same = sm('delta');
    expect(merge(same, { NODE_ENV: 'test', OPENLOGOS_TEST_MERGE_CLOCK: `${A},${A}` }).status).toBe(0);
    expect(specMerged(same).started_at).toBe(A);
    expect(specMerged(same).completed_at).toBe(A);
    // 时钟回拨（完成早于开始）：准备阶段拒绝、零写入、可重试；正常时钟重跑成功
    for (const kind of ['delta', 'nodelta'] as const) {
      const f = sm(kind);
      const specBefore = readFileSync(join(f.root, SPEC_REL));
      const back = merge(f, { NODE_ENV: 'test', OPENLOGOS_TEST_MERGE_CLOCK: `${B},${A}` });
      expect(back.status, kind).not.toBe(0);
      expect(back.stderr, kind).toContain('MERGE_CLOCK_REGRESSED');
      expect(existsSync(specMergedPath(f)), kind).toBe(false);
      expect(readFileSync(join(f.root, SPEC_REL)).equals(specBefore), kind).toBe(true);
      const retry = merge(f);
      expect(retry.status, `${kind}: ${retry.stderr}`).toBe(0);
      expect(retry.data?.result).toBe('merged');
      expect(ms(specMerged(f).started_at)).toBeLessThanOrEqual(ms(specMerged(f).completed_at));
    }
  });
});

describe('S09 合并写入开始时间 — 场景测试', () => {
  it('ST-S09-225: 端到端：批准、合并到修正，三个时间的先后', () => {
    const f = sm('delta', { ready: true });
    // ① next --auto 放行 plan-exit
    const auto = cli(f.root, ['next', '--auto', '--format', 'json']);
    expect(auto.status, auto.stderr).toBe(0);
    const planPath = join(f.dir, 'PLAN_APPROVED');
    const approved = readFileSync(planPath);
    const approvedAt = ms(JSON.parse(approved.toString('utf8')).approved_at);
    // ② 产出 delta 并勾选
    mkdirSync(join(f.dir, 'deltas', 'test'), { recursive: true });
    writeFileSync(join(f.dir, SPEC_DELTA), deltaV('v1'));
    const tasks = join(f.dir, 'tasks.md');
    writeFileSync(tasks, readFileSync(tasks, 'utf8').replace('- [ ]', '- [x]'));
    // ③ 首次合并
    const merged = merge(f);
    expect(merged.status, merged.stderr).toBe(0);
    const rec = specMerged(f);
    expect(approvedAt).toBeLessThanOrEqual(ms(rec.started_at));
    expect(ms(rec.started_at)).toBeLessThanOrEqual(ms(rec.completed_at));
    sh(f.root, 'git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', 'add', '-A']);
    sh(f.root, 'git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-qm', 'merge']);
    // ④ 修改 delta 后再次合并
    writeFileSync(join(f.dir, SPEC_DELTA), deltaV('v2'));
    const amended = merge(f);
    expect(amended.status, amended.stderr).toBe(0);
    expect(amended.data?.result).toBe('amended');
    expect(readFileSync(planPath).equals(approved)).toBe(true);
    expect(specMerged(f).started_at).toBe(rec.started_at);
    expect(specMerged(f).completed_at).toBe(rec.completed_at);
  });
});
