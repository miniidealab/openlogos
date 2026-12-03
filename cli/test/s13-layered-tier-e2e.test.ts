/**
 * layered-lite-tier 切片 2：用开关命令开启简易档后的端到端验收，以及验收历史 `layers` 摘要的档位。
 * 覆盖 UT-S13-431、ST-S13-81～ST-S13-83；layered-two-tier-scope 修改 ST-S13-81～83 并新增 ST-S13-93
 * （与 logos/resources/test/core-S13-test-cases.md「S13 分层验收简易档测试（layered-lite-tier）」对齐；
 * 场景「S13 分层验收简易档」Step 1～19、EX-13.146、EX-13.148、EX-13.150、EX-13.167）。
 *
 * 场景测试执行真实的 `openlogos sync`、`openlogos layered`、`openlogos change`、`openlogos merge` 与 `openlogos verify`
 * （构建后的 cli/dist/index.js）。提案经真实的 change 建立、填写后删去「受影响场景」段（缺段，change-lint 只警告），
 * 再经真实的 merge 写出 SPEC_MERGED——夹具到不了 verify 即判用例失败。缺段时验收判失败（layered-decl-fail-and-flow-timeline），
 * 需要正常验收的步骤先补回该段。测试入口是夹具自带的记录型小程序。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S13）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildTestChangeSet } from '../src/lib/test-change-set.js';
import { commitAll, createLv, declarationSection, declarationYaml, destroyLv, lvEnv, put, runVerify, table } from './golden/s13-layered-fixture.mjs';
import { CLI, CONFIG, JSON_FMT, cli, createLp, record, writeHistory } from './layered-switch-fixture.js';

vi.setConfig({ testTimeout: 300_000 });

const SLUG = 'lite-demo';
const S01_ALL = ['UT-S01-01', 'UT-S01-02', 'UT-S01-03', 'UT-S01-04'];
/** 完整档的执行集合：S01 的全部用例与主链路用例。 */
const SELECTED = [...S01_ALL, 'UT-S03-01'];
/** 简易档的执行集合（layered-two-tier-scope，§2.121.2）：新增的那条用例与主链路用例。 */
const LITE_SELECTED = ['UT-S01-04', 'UT-S03-01'];

type Lv = ReturnType<typeof createLv>;
const made: Lv[] = [];
const roots: string[] = [];
afterEach(() => {
  while (made.length) destroyLv(made.pop()!);
  while (roots.length) rmSync(roots.pop()!, { recursive: true, force: true });
});

function run(f: Lv, args: string[]) {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: f.root, encoding: 'utf8', env: lvEnv(f), timeout: 120_000 });
  const last = (text: string) => {
    const line = (text ?? '').split('\n').reverse().find(l => l.trim().startsWith('{'));
    try { return line ? JSON.parse(line) : null; } catch { return null; }
  };
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', data: last(r.stdout ?? '')?.data ?? null, error: last(r.stderr ?? '')?.error ?? null };
}
const verify = (f: Lv) => runVerify(CLI, f);
const config = (f: Lv): Record<string, any> => JSON.parse(readFileSync(join(f.root, CONFIG), 'utf8'));
const executedOf = (r: { calls: any[] }): string[] => Array.from(new Set(r.calls.flatMap(c => c.executed as string[]))).sort();

/** 把 `openlogos change` 的脚手架填成可通过 change-lint 的提案，并删去「受影响场景」段（缺段）。 */
function fillProposal(dir: string): void {
  const path = join(dir, 'proposal.md');
  let p = readFileSync(path, 'utf8');
  const sub = (a: string | RegExp, b: string) => {
    const next = p.replace(a, b);
    if (next === p) throw new Error(`夹具：提案脚手架中找不到 ${String(a)}`);
    p = next;
  };
  sub('[为什么要做这个变更？来源于哪个需求/反馈/Bug？]', '夹具：为 S01 新增一条用例。');
  sub('[查了哪些既有能力/判据/通道？逐项写明为什么不够用，或如何复用]', '无。');
  sub('[能不能只做其中一半？能不能不新建机制？逐条说明为何不行]', '已是最小。');
  sub('[列出考虑过但决定不做的设计，各附一句理由]', '无。');
  sub('[需求级 / 设计级 / 接口级 / 代码级]', '代码级');
  sub(/- 影响的需求文档：\[列表\][\s\S]*?- 影响的编排测试：\[列表\]/,
    '- 影响的需求文档：无\n- 影响的功能规格：无\n- 影响的业务场景：无\n- 影响的 API：无\n- 影响的 DB 表：无\n- 影响的编排测试：无\n- 影响的测试规格：`core-S01-test-cases.md`');
  sub(/- 是否需要部署：是 \/ 否[\s\S]*?- 是否需要 smoke：是 \/ 否/,
    '- 是否需要部署：否\n- 部署原因：夹具，不部署\n- 影响环境：无\n- 是否涉及数据迁移：否\n- 是否需要回滚预案：否\n- 是否需要 smoke：否');
  sub('status: pending', 'status: complete');
  sub(/待 change-writer 按仓库事实确认本次无[^\n]*/g, '夹具，无此类影响');
  sub(/- 自动验收环境要求：[^\n]*/, '- 自动验收环境要求：无');
  sub(/- 平台限定用例：[^\n]*/, '- 平台限定用例：无');
  sub(/- 需要人参与的验收：[^\n]*/, '- 需要人参与的验收：无');
  sub('[用 1-3 段话概述具体改什么]', '为 S01 新增用例 UT-S01-04。');
  // 缺段即声明不可用；merge 对缺段只警告，对未填写的脚手架占位（assessment: pending）会拒绝
  sub(/## 受影响场景\n[\s\S]*?(?=## 变更概述)/, '');
  writeFileSync(path, p);
}

/**
 * ST-S13-81 的前两步：已同步、没有提案、分层未开启的项目 → 经开关命令开启简易档并提交 →
 * 经真实的 change / merge 建立声明缺段的活跃提案（新增 UT-S01-04），提案期间修改一个源码文件。
 */
/** 在 proposal.md 的「变更概述」之前补回「受影响场景」段（layered-decl-fail-and-flow-timeline：缺段的提案验收判失败）。 */
function restoreDeclaration(f: Lv, scenarios: string[] = []): void {
  const path = join(f.proposalDir!, 'proposal.md');
  const p = readFileSync(path, 'utf8');
  if (!p.includes('## 变更概述') || p.includes('## 受影响场景')) throw new Error('夹具：提案不是缺段状态');
  writeFileSync(path, p.replace('## 变更概述', `${declarationSection(declarationYaml({ scenarios }))}\n## 变更概述`));
}

function liteProject(): Lv {
  const f = createLv({ buildTestChangeSet, guard: 'none', layered: null, config: { aiTool: 'claude-code' } });
  made.push(f);
  const sync = run(f, ['sync']);
  expect(sync.status, `${sync.stdout}\n${sync.stderr}`).toBe(0);
  commitAll(f, 'synced');

  const on = run(f, ['layered', 'enable', '--lite', ...JSON_FMT]);
  expect(on.status, on.stderr).toBe(0);
  expect(on.data).toMatchObject({ enabled: true, tier: 'lite', proposal_only: false, changed: true });
  expect(config(f).verify.layered).toEqual({ enabled: true, tier: 'lite' });
  commitAll(f, 'enable lite');

  const change = run(f, ['change', SLUG]);
  expect(change.status, `${change.stdout}\n${change.stderr}`).toBe(0);
  const dir = join(f.root, 'logos/changes', SLUG);
  fillProposal(dir);
  writeFileSync(join(dir, 'tasks.md'), '# 实现任务\n\n## [delta] 规格变更\n- [x] 产出 `deltas/test/core-S01-test-cases.md` — 新增 UT-S01-04\n\n## [code] 代码实现\n');
  put(f.root, `logos/changes/${SLUG}/deltas/test/core-S01-test-cases.md`, `## ADDED — 新增用例（${SLUG}）\n\n${table(['UT-S01-04'])}`);
  // 测试进程带有「历史 MERGE_PROMPT 回归模式」的环境变量（只供 0.13.x 的回归用例）；这里要的是真实的直接合并
  const merged = spawnSync(process.execPath, [CLI, 'merge', SLUG], {
    cwd: f.root, encoding: 'utf8', timeout: 120_000, env: lvEnv(f, { OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY: undefined }),
  });
  const merge = { status: merged.status, stdout: merged.stdout ?? '', stderr: merged.stderr ?? '' };
  expect(merge.status, `merge 须成功\n${merge.stdout}\n${merge.stderr}`).toBe(0);
  expect(existsSync(join(dir, 'SPEC_MERGED')), `merge 须生成 SPEC_MERGED\n${merge.stdout}\n${merge.stderr}`).toBe(true);
  put(f.root, 'src/core.ts', 'export const core = 2;\n');
  f.proposalDir = dir;
  return f;
}

describe('S13 分层验收简易档 — 验收历史的档位', () => {
  it('UT-S13-431: 验收历史 layers 摘要记录档位；旧记录按完整档读取', () => {
    // ① 简易档下的一次验收：历史记录的 layers.tier 为 lite
    const f = createLv({ buildTestChangeSet, layered: { enabled: true, tier: 'lite' } });
    made.push(f);
    const v = verify(f);
    expect(v.data.gate.result).toBe('PASS');
    const list = run(f, ['history', 'list', '--limit', '5', ...JSON_FMT]);
    expect(list.status, list.stderr).toBe(0);
    const runId = v.data.history.run_id;
    const indexed = JSON.parse(readFileSync(join(f.root, 'logos/resources/verify/history', `${runId}.json`), 'utf8'));
    expect(indexed.layers.tier).toBe('lite');
    expect(list.data.runs.map((r: any) => r.run_id)).toContain(runId);

    // ② 摘要没有 tier 的旧记录：按完整档读取，没有告警
    const old = createLp();
    roots.push(old);
    const legacy = record(1, { layers: { expansion_level: 'none', execution_count: 3, inside_result_count: 3, outside_result_count: 0 } });
    writeHistory(old, [legacy]);
    const s2 = cli(old, ['layered', 'status', ...JSON_FMT]);
    expect(s2.status, s2.stderr).toBe(0);
    expect(s2.data.last_run.run_id).toBe(legacy.run_id);
    expect(s2.data.last_run.summary.tier).toBe('full');
    expect(s2.data.last_run.result).toBe('narrowed');
    expect(s2.data.warnings).toEqual([]);

    // ③ tier 取值非法：该记录按损坏记录处理，不参与选取
    const bad = createLp();
    roots.push(bad);
    writeHistory(bad, [record(1, { layers: { tier: 'x', expansion_level: 'none', execution_count: 3, inside_result_count: 3, outside_result_count: 0 } })]);
    const s3 = cli(bad, ['layered', 'status', ...JSON_FMT]);
    expect(s3.status, s3.stderr).toBe(0);
    expect(s3.data.last_run.run_id).toBeNull();
    expect(s3.data.last_run.reason).toBe('no_proposal_run');
    expect(s3.data.warnings.map((w: any) => w.code)).toContain('verification_history_corrupt');
  });
});

describe('S13 分层验收简易档 — 场景测试', () => {
  it('ST-S13-81: 端到端：开启简易档 → 声明缺失的提案照常验收，只执行本提案用例与主链路用例（layered-two-tier-scope 修改）', () => {
    const f = liteProject();
    // ③ 声明缺段：简易档不读声明，照常验收
    const v = verify(f);
    expect(v.data.gate, v.stderr).toEqual({ result: 'PASS', reason: null });
    expect(v.status).toBe(0);
    expect(v.data.layers.tier).toBe('lite');
    expect(v.data.layers.declaration.status).toBe('not_evaluated');
    expect(v.data.layers.expansion.level).toBe('none');
    expect(v.data.layers.changed.ids).toEqual(['UT-S01-04']);
    expect(v.calls[0].eligible).toEqual(LITE_SELECTED);
    expect(executedOf(v)).toEqual(LITE_SELECTED);
    for (const id of ['UT-S01-01', 'UT-S01-02', 'UT-S01-03', 'UT-S02-01', 'UT-S02-02']) expect(executedOf(v), id).not.toContain(id);
    expect(v.report).toContain('简易档不评估受影响场景');

    // ④ 自检
    const st = run(f, ['layered', 'status', ...JSON_FMT]);
    expect(st.status, st.stderr).toBe(0);
    expect(st.data.config).toMatchObject({ enabled: true, tier: 'lite', proposal_only: false });
    expect(st.data.last_run.result).toBe('narrowed');
    expect(st.data.last_run.run_id).toBe(v.data.history.run_id);
    expect(st.data.last_run.summary.tier).toBe('lite');
  });

  it('ST-S13-82: 端到端：同一项目，起点不可用时简易档照常验收（layered-two-tier-scope 修改）', () => {
    // ST-S13-81 第 ③ 步之后的项目
    const f = liteProject();
    const guardPath = join(f.root, 'logos/.openlogos-guard');
    const guard = JSON.parse(readFileSync(guardPath, 'utf8'));
    expect(typeof guard.baseRef).toBe('string');
    // ① 删除 baseRef：照常验收，没有 layers.base_ref
    const { baseRef, ...withoutBase } = guard;
    writeFileSync(guardPath, JSON.stringify(withoutBase, null, 2));
    const a = verify(f);
    expect(a.data.layers.tier).toBe('lite');
    expect(a.data.gate, a.stderr).toEqual({ result: 'PASS', reason: null });
    expect(a.data.layers.expansion.level).toBe('none');
    expect(a.data.layers).not.toHaveProperty('base_ref');
    expect(executedOf(a)).toEqual(LITE_SELECTED);
    // ② 恢复起点：结论与执行集合相同
    writeFileSync(guardPath, JSON.stringify({ ...withoutBase, baseRef }, null, 2));
    const b = verify(f);
    expect(b.data.gate).toEqual({ result: 'PASS', reason: null });
    expect(b.data.layers.expansion.level).toBe('none');
    expect(executedOf(b)).toEqual(executedOf(a));
  });

  it('ST-S13-83: 端到端：--proposal-only 已删除（layered-two-tier-scope 修改）', () => {
    // ST-S13-81 第 ③ 步之后的项目
    const f = liteProject();
    const first = verify(f);
    expect(first.data.gate.result).toBe('PASS');
    const configPath = join(f.root, CONFIG);
    const before = readFileSync(configPath);
    // ① 用法错误：退出码 1，说明已删除
    const on = run(f, ['layered', 'enable', '--lite', '--proposal-only', ...JSON_FMT]);
    expect(on.status).toBe(1);
    expect(on.stdout).toBe('');
    expect(on.stderr).toContain('--proposal-only');
    expect(on.stderr).toContain('已删除');
    // ② 配置字节不变
    expect(readFileSync(configPath).equals(before)).toBe(true);
    expect(config(f).verify.layered).toEqual({ enabled: true, tier: 'lite' });
    // ③ 验收照常，执行集合与 ST-S13-81 ③ 相同
    const v = verify(f);
    expect(v.data.gate, v.stderr).toEqual({ result: 'PASS', reason: null });
    expect(executedOf(v)).toEqual(LITE_SELECTED);
  });

  it('ST-S13-93: 端到端：同一提案先后在简易档与完整档下验收', () => {
    const f = liteProject();
    // ② 声明 assessed、scenarios: [S02]（S02 没有 delta）
    restoreDeclaration(f, ['S02']);
    // ③ 简易档：只执行新增的那条用例与主链路用例
    const lite = verify(f);
    expect(lite.data.gate, lite.stderr).toEqual({ result: 'PASS', reason: null });
    expect(lite.data.layers.declaration.status).toBe('not_evaluated');
    expect(executedOf(lite)).toEqual(LITE_SELECTED);
    // ④ 不带参数的开启命令改为完整档，并在提案内提交
    const full = run(f, ['layered', 'enable', ...JSON_FMT]);
    expect(full.status, full.stderr).toBe(0);
    expect(full.data).toMatchObject({ enabled: true, tier: 'full', changed: true });
    commitAll(f, 'switch to full tier');
    // ⑤ 完整档：执行 S01 的全部用例与主链路用例，只来自声明的 S02 不执行
    const v = verify(f);
    expect(v.data.gate, v.stderr).toEqual({ result: 'PASS', reason: null });
    expect(v.data.layers.tier).toBe('full');
    expect(executedOf(v)).toEqual(SELECTED);
    for (const id of ['UT-S02-01', 'UT-S02-02']) expect(executedOf(v), id).not.toContain(id);
    expect(v.data.layers.affected.scenarios.find((s: any) => s.id === 'S02')?.sources).toEqual(['declared']);
    expect(v.report).toMatch(/只来自声明的场景 \/ Declared only：S02（该声明未额外纳入用例/);
  });
});
