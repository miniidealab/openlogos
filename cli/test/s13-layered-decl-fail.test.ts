/**
 * layered-decl-fail-and-flow-timeline 切片 1：「受影响场景」声明不可用时分层验收判失败（功能规格 §2.120.1、§2.120.6、§2.109.7）。
 * 用例 ID 与 logos/resources/test/core-S13-test-cases.md「S13 分层验收声明与起点不可用判失败测试（layered-decl-fail-and-flow-timeline）」
 * 严格对齐：UT-S13-445、UT-S13-448、UT-S13-449、UT-S13-450、ST-S13-91（切片 1）；
 * UT-S13-439～UT-S13-444、UT-S13-446、UT-S13-447、ST-S13-92（切片 2：提案起点不可用判失败，§2.120.2～§2.120.4）。
 * 测试结果由全局 OpenLogos reporter（vitest.config.ts 注册）写入 logos/resources/verify/test-results.jsonl。
 *
 * 断言「入口被调用几次」「实际执行了哪些用例」一律读项目外的调用记录。
 * UT-S13-449 与引入前实现对照：golden/s13-layered-decl-fail-baseline.json 由引入前（0.16.38）的构建生成——
 *   OPENLOGOS_CAPTURE_LDF_BASELINE=<引入前构建的 dist/index.js> npx vitest run test/s13-layered-decl-fail.test.ts -t UT-S13-449
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { registerSchema, validate } from '@hyperjump/json-schema/draft-2020-12';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTestChangeSet } from '../src/lib/test-change-set.js';
import { planSlices } from '../src/commands/slice.js';
import {
  ALL_DEFAULT, commitAll, createLv, declarationSection, declarationYaml, destroyLv, lvEnv, mainPathSection, put, runVerify, table,
} from './golden/s13-layered-fixture.mjs';
import { TEST_TIMEOUT_INJECT_ENV } from '../src/lib/git-readonly.js';
import { makeTempRoot } from './helpers.js';

vi.setConfig({ testTimeout: 300_000 });

const CLI_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(CLI_ROOT, 'dist', 'index.js');
const SPEC = readFileSync(resolve(CLI_ROOT, '../spec/agents-md.md'), 'utf-8');
const BASELINE = join(CLI_ROOT, 'test/golden/s13-layered-decl-fail-baseline.json');
const LITE = { enabled: true, tier: 'lite' };

type Lv = ReturnType<typeof createLv>;
const made: Lv[] = [];
const cleanups: Array<() => void> = [];
afterEach(() => {
  while (made.length) destroyLv(made.pop()!);
  while (cleanups.length) cleanups.pop()!();
});
function lv(opts: Record<string, unknown> = {}): Lv {
  const f = createLv({ buildTestChangeSet, ...opts });
  made.push(f);
  return f;
}
const verify = (f: Lv, cli = CLI) => runVerify(cli, f);
const executedOf = (run: { calls: any[] }): string[] => Array.from(new Set(run.calls.flatMap(c => c.executed as string[]))).sort();
const warningCodes = (data: any): string[] => (data.warnings ?? []).map((w: any) => w.code);

function cliRun(f: Lv, args: string[]) {
  // 测试进程带有「历史 MERGE_PROMPT 回归模式」的环境变量；真实 merge 须走直接合并
  const r = spawnSync(process.execPath, [CLI, ...args], {
    cwd: f.root, encoding: 'utf8', timeout: 240_000, env: lvEnv(f, { OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY: undefined }),
  });
  const line = (r.stdout ?? '').split('\n').reverse().find(l => l.trim().startsWith('{'));
  let data: any = null;
  try { data = line ? JSON.parse(line).data : null; } catch { data = null; }
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', data };
}

/** 夹具 LS（`owned` 范围）：本提案新增 UT-S01-04、UT-S01-05，两片各 owned 一条。 */
function lsOwned(opts: Record<string, any> = {}): Lv {
  const a = ['UT-S01-04'];
  const b = ['UT-S01-05'];
  const f = lv({
    change: { target: 'core-S01-test-cases.md', added: [...a, ...b] },
    tasks: [
      '# 实现任务', '', '## [delta] 规格变更', '- [x] 已合并', '', '## [code] 代码实现',
      `- [ ] 切片1：能力 a（覆盖 ${a.join('、')}）`, `- [ ] 切片2：能力 b（覆盖 ${b.join('、')}）`, '',
    ].join('\n'),
    ...opts,
    verify: { slice_scope: 'owned' },
  });
  writeFileSync(join(f.proposalDir!, 'SLICES_APPROVED'), '');
  const specTarget = 'logos/resources/test/core-S01-test-cases.md';
  const slicesFile = join(f.proposalDir!, 'slices.json');
  writeFileSync(slicesFile, JSON.stringify({ slices: [
    { slice_id: 'slice-a', task_text: `切片1：能力 a（覆盖 ${a.join('、')}）`, owned_test_ids: a, runner_selectors: a, spec_targets: [specTarget] },
    { slice_id: 'slice-b', task_text: `切片2：能力 b（覆盖 ${b.join('、')}）`, owned_test_ids: b, runner_selectors: b, spec_targets: [specTarget] },
  ] }, null, 2));
  planSlices(f.root, slicesFile);
  return f;
}

describe('S13 分层验收声明不可用判失败 — 切片 checkpoint 与取值收敛', () => {
  it('UT-S13-445: 切片 checkpoint 同样判失败', () => {
    const f = lsOwned({ declaration: null });
    const run = verify(f);
    expect(run.data.verify_mode).toBe('slice-checkpoint');
    expect(run.data.gate).toEqual({ result: 'FAIL', reason: 'layered_declaration_unusable' });
    expect(run.calls).toHaveLength(0);
    const ledger = join(f.proposalDir!, 'SLICE_CHECKPOINTS.jsonl');
    const rows = existsSync(ledger) ? readFileSync(ledger, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
    expect(rows.filter((r: any) => r.slice_id === 'slice-a' && r.result === 'PASS')).toEqual([]);
  });

  it('UT-S13-448: 扩大级别与原因的取值收敛', () => {
    const noGuard = lv();
    rmSync(join(noGuard.root, 'logos/.openlogos-guard'));
    const arms: Array<[string, Lv]> = [
      ['LV 缺省', lv()],
      ['LV shared_change', lv({ declaration: declarationYaml({ shared: 'true' }) })],
      ['LV 没有 guard', noGuard],
      ['LV-mod S05', lv({ mod: true, declaration: declarationYaml({ scenarios: ['S05'] }) })],
      ['LT 声明可用', lv({ layered: LITE })],
    ];
    for (const [name, f] of arms) {
      const run = verify(f);
      const expansion = run.data.layers.expansion;
      expect(['none', 'full'], name).toContain(expansion.level);
      for (const r of expansion.reasons) expect(['no_active_change', 'shared_change_declared'], name).toContain(r.code);
      expect(expansion, name).not.toHaveProperty('modules');
      expect(warningCodes(run.data), name).not.toContain('layered_declaration_not_expanded');
    }
  });

  it('UT-S13-449: 声明的场景都有 delta、起点可用时与引入前一致（layered-two-tier-scope 修改）', () => {
    // 声明改为 scenarios: [S01]（有 delta）：完整档的集合不受 layered-two-tier-scope 影响，仍与引入前的 golden 相同；
    // 简易档（§2.121.2）只执行本提案用例与主链路用例
    const declaration = declarationYaml({ scenarios: ['S01'] });
    const comparable = (run: any) => ({
      gate: run.data.gate,
      level: run.data.layers.expansion.level,
      total: run.data.layers.total.ids,
      executed: executedOf(run),
    });
    const capture = process.env.OPENLOGOS_CAPTURE_LDF_BASELINE;
    if (capture) writeFileSync(BASELINE, `${JSON.stringify({ LV: comparable(verify(lv({ declaration }), capture)) }, null, 2)}\n`);
    expect(existsSync(BASELINE)).toBe(true);
    const golden = JSON.parse(readFileSync(BASELINE, 'utf8'));
    const full = verify(lv({ declaration }));
    expect(full.data.gate).toEqual({ result: 'PASS', reason: null });
    expect(full.data.layers.expansion.level).toBe('none');
    expect(comparable(full)).toEqual(golden.LV);
    expect(full.data.layers.total.ids).toEqual(['UT-S01-01', 'UT-S01-02', 'UT-S01-03', 'UT-S01-04', 'UT-S03-01']);
    expect(executedOf(full)).toEqual(full.data.layers.total.ids);
    expect(full.data.layers).not.toHaveProperty('base_ref');

    const lite = verify(lv({ layered: LITE, declaration }));
    expect(lite.data.gate).toEqual({ result: 'PASS', reason: null });
    expect(lite.data.layers.total.ids).toEqual(['UT-S01-04', 'UT-S03-01']);
    expect(lite.data.layers).not.toHaveProperty('base_ref');
  });
});

/** 从 spec/agents-md.md 的某一节取出 zh / en 逐字文案（各自 markdown 代码块内的唯一一段）。 */
function specText(heading: string, locale: 'zh' | 'en'): string {
  const section = SPEC.slice(SPEC.indexOf(heading));
  const after = section.slice(section.indexOf(locale === 'zh' ? 'zh 文案（逐字' : 'en 文案（逐字'));
  const start = after.indexOf('```markdown') + '```markdown'.length;
  return after.slice(start, after.indexOf('```', start)).trim();
}
const count = (text: string, part: string) => text.split(part).length - 1;

describe('S13 分层验收声明不可用判失败 — 生成指令', () => {
  it('UT-S13-450: 生成指令的简易档一段改为说明判失败', () => {
    for (const locale of ['zh', 'en'] as const) {
      const tmp = makeTempRoot();
      cleanups.push(tmp.cleanup);
      const home = makeTempRoot();
      cleanups.push(home.cleanup);
      const env = { ...process.env, OPENLOGOS_CODEX_PERSONAL_HOME: home.root };
      const exec = (args: string[]) => spawnSync(process.execPath, [CLI, ...args], { cwd: tmp.root, encoding: 'utf8', env, timeout: 120_000 });
      const init = exec(['init', 'p', '--locale', locale, '--ai-tool', 'claude-code']);
      expect(init.status, `${init.stdout}\n${init.stderr}`).toBe(0);
      expect(exec(['sync']).status, locale).toBe(0);
      const first = ['CLAUDE.md', 'AGENTS.md'].map(file => readFileSync(join(tmp.root, file), 'utf8'));
      expect(exec(['sync']).status, locale).toBe(0);
      const second = ['CLAUDE.md', 'AGENTS.md'].map(file => readFileSync(join(tmp.root, file), 'utf8'));
      expect(second, `${locale} 第二次 sync 零变化`).toEqual(first);
      const lite = specText('## 分层验收开关的生成指令：简易档（layered-lite-tier）', locale);
      const switchParagraph = specText('## 分层验收开关的生成指令（layered-status-enable）', locale);
      expect(lite, locale).toContain(locale === 'zh' ? '直接判失败' : 'fails before running any test');
      for (const [i, text] of first.entries()) {
        const label = `${locale} ${i === 0 ? 'CLAUDE.md' : 'AGENTS.md'}`;
        expect(count(text, lite), label).toBe(1);
        expect(count(text, switchParagraph), label).toBe(1);
      }
    }
  });
});

/** 把 `openlogos change` 的脚手架填成可通过 change-lint 的提案，「受影响场景」段替换为给定声明。 */
function fillProposal(dir: string, declaration: string): void {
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
  sub(/## 受影响场景\n[\s\S]*?(?=## 变更概述)/, `${declarationSection(declaration)}\n`);
  writeFileSync(path, p);
}
function setProposalDeclaration(dir: string, declaration: string): void {
  const path = join(dir, 'proposal.md');
  const p = readFileSync(path, 'utf8');
  const next = p.replace(/## 受影响场景\n[\s\S]*?(?=## 变更概述)/, `${declarationSection(declaration)}\n`);
  if (next === p) throw new Error('夹具：提案中找不到「受影响场景」段');
  writeFileSync(path, next);
}
const loopIters = (dir: string): number => {
  const path = join(dir, 'LOOP_ITERS');
  return existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean).length : 0;
};

const LDF_SLUG = 'ldf-demo';
/**
 * ST-S13-91 的项目：同 ST-S13-65 的项目与按清单收窄的入口；以完整档开启分层并提交；经真实的 change / merge 建立提案
 * （声明 assessed、scenarios: []，delta 新增 UT-S01-04），提案期间修改一个源码文件。
 */
function ldfProject(): { f: Lv; dir: string } {
  const SLUG = LDF_SLUG;
  const f = createLv({ buildTestChangeSet, guard: 'none', layered: null, config: { aiTool: 'claude-code' } });
  made.push(f);
  const sync = cliRun(f, ['sync']);
  expect(sync.status, `${sync.stdout}\n${sync.stderr}`).toBe(0);
  commitAll(f, 'synced');
  const on = cliRun(f, ['layered', 'enable', '--format', 'json']);
  expect(on.status, on.stderr).toBe(0);
  expect(on.data).toMatchObject({ enabled: true, tier: 'full' });
  commitAll(f, 'enable layered');
  expect(cliRun(f, ['change', SLUG]).status).toBe(0);
  const dir = join(f.root, 'logos/changes', SLUG);
  fillProposal(dir, declarationYaml({ scenarios: [] }));
  writeFileSync(join(dir, 'tasks.md'), '# 实现任务\n\n## [delta] 规格变更\n- [x] 产出 `deltas/test/core-S01-test-cases.md` — 新增 UT-S01-04\n\n## [code] 代码实现\n');
  put(f.root, `logos/changes/${SLUG}/deltas/test/core-S01-test-cases.md`, `## ADDED — 新增用例（${SLUG}）\n\n${table(['UT-S01-04'])}`);
  const merge = cliRun(f, ['merge', SLUG]);
  expect(merge.status, `merge 须成功\n${merge.stdout}\n${merge.stderr}`).toBe(0);
  put(f.root, 'src/core.ts', 'export const core = 2;\n');
  f.proposalDir = dir;
  return { f, dir };
}

describe('S13 分层验收声明不可用判失败 — 场景测试', () => {
  it('ST-S13-91: 端到端：完整档下无法评估的声明判失败，补声明后按声明执行（layered-two-tier-scope 修改）', () => {
    const { f, dir } = ldfProject();
    setProposalDeclaration(dir, declarationYaml({ assessment: 'unknown', scenarios: [] }));

    // ① 无法评估：执行前判 FAIL，入口没有被调用，计入修复迭代
    const itersBefore = loopIters(dir);
    const blocked = verify(f);
    expect(blocked.data.gate, blocked.stderr).toEqual({ result: 'FAIL', reason: 'layered_declaration_unusable' });
    expect(blocked.calls).toHaveLength(0);
    expect(loopIters(dir)).toBe(itersBefore + 1);

    // ② change-lint 只警告
    const lint = cliRun(f, ['change-lint', '--format', 'json']);
    expect(lint.status, `${lint.stdout}\n${lint.stderr}`).toBe(0);
    expect((lint.data.warnings ?? []).map((w: any) => w.code)).toContain('affected_scenarios_unknown');

    // ③ 改回 assessed、scenarios: [S02]：执行 S01 的用例与主链路用例；S02 只来自声明（没有 delta），其用例不执行
    setProposalDeclaration(dir, declarationYaml({ scenarios: ['S02'] }));
    const v = verify(f);
    expect(v.data.gate, v.stderr).toEqual({ result: 'PASS', reason: null });
    expect(v.data.layers.expansion.level).toBe('none');
    expect(executedOf(v)).toEqual(['UT-S01-01', 'UT-S01-02', 'UT-S01-03', 'UT-S01-04', 'UT-S03-01']);
    expect(v.report).toMatch(/只来自声明的场景 \/ Declared only：S02（该声明未额外纳入用例/);
  });
});

// ───────────────────────────── 切片 2：提案起点不可用判失败 ─────────────────────────────

let schemaId = '';
beforeAll(() => {
  const schema = JSON.parse(readFileSync(resolve(CLI_ROOT, '../spec/schema/verify.schema.json'), 'utf8'));
  schemaId = schema.$id;
  try { registerSchema(schema); } catch { /* 同一 worker 内已注册 */ }
});
const reasonCodes = (data: any): string[] => data.layers.expansion.reasons.map((r: any) => r.code);
const S03_TWO_MAIN = { 'core-S03-test-cases.md': table(['UT-S03-01', 'UT-S03-02']) + mainPathSection(['UT-S03-01', 'UT-S03-02']) };
const S03_BAD_MAIN = { 'core-S03-test-cases.md': table(['UT-S03-01', 'UT-S03-02']) + mainPathSection(['UT-S03-01', 'UT-S03-99']) };
const report = (f: Lv): string => readFileSync(join(f.root, 'logos/resources/verify/acceptance-report.md'), 'utf8');
/** 项目内（不含 .git）全部文件的清单与摘要。 */
function snapshot(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (name === '.git') continue;
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else out[relative(root, path)] = createHash('sha256').update(readFileSync(path)).digest('hex');
    }
  };
  walk(root);
  return out;
}

describe('S13 分层验收起点不可用判失败 — 判定与优先级', () => {
  it('UT-S13-439: 声明共享改动时起点不可用不判失败', () => {
    const run = verify(lv({ declaration: declarationYaml({ shared: 'true' }), guard: 'no-base' }));
    expect(run.data.layers.expansion.level).toBe('full');
    expect(reasonCodes(run.data)).toEqual(['shared_change_declared']);
    expect(run.data.gate.reason).not.toBe('layered_base_ref_unavailable');
    expect(run.data.layers.base_ref.code).toBe('base_ref_missing');
    expect(executedOf(run)).toEqual(ALL_DEFAULT);
    expect(run.data.gate.result).toBe('PASS');
  });

  it('UT-S13-440: 起点与声明都不可用时起点优先，报告两节都写', () => {
    const f = lv({ declaration: null, guard: 'no-base' });
    const run = verify(f);
    expect(run.data.gate.reason).toBe('layered_base_ref_unavailable');
    expect(run.data.layers.base_ref.code).toBe('base_ref_missing');
    expect(run.data.layers.declaration.status).toBe('missing');
    expect(run.calls).toHaveLength(0);
    expect(run.report).toContain('提案起点不可用 / Proposal Base Unavailable');
    expect(run.report).toContain('受影响场景声明不可用 / Affected Scenarios Declaration Unusable');
  });

  it('UT-S13-441: 执行前原因的优先级', () => {
    // ① 测试变更集无效优先于起点不可用
    const a = lv({ guard: 'no-base' });
    const markerPath = join(a.proposalDir!, 'SPEC_MERGED');
    const marker = JSON.parse(readFileSync(markerPath, 'utf8'));
    marker.test_change_set.changed_test_ids = ['UT-S01-99'];
    writeFileSync(markerPath, JSON.stringify(marker, null, 2));
    const ra = verify(a);
    expect(ra.data.gate.reason).toBe('test_change_set_invalid');
    // ② 声明不可用优先于主链路结构错误（问题仍列出）
    const rb = verify(lv({ declaration: null, docs: S03_BAD_MAIN }));
    expect(rb.data.gate.reason).toBe('layered_declaration_unusable');
    expect(rb.data.layers.main_path.problems.length).toBeGreaterThan(0);
    // ③ 声明不可用优先于主链路超限
    const rc = verify(lv({ declaration: null, layered: { enabled: true, main_path_max: 1 }, docs: S03_TWO_MAIN }));
    expect(rc.data.gate.reason).toBe('layered_declaration_unusable');
    // ④ 夹具 LE（P 为空）：声明不可用优先于集合为空
    const d = lv({ declaration: null, docs: { 'core-S03-test-cases.md': table(['UT-S03-01', 'UT-S03-02']) } });
    rmSync(join(d.proposalDir!, 'deltas/test'), { recursive: true, force: true });
    put(d.root, `logos/changes/${'lv-demo'}/SPEC_MERGED`, `${JSON.stringify({
      type: 'baseline_closure_spec_complete',
      test_change_set: buildTestChangeSet({ change: 'lv-demo', module: 'core', targets: [] }),
    }, null, 2)}\n`);
    put(d.root, 'logos/resources/test/core-S01-test-cases.md', table(['UT-S01-01', 'UT-S01-02', 'UT-S01-03']));
    const rd = verify(d);
    expect(rd.data.layers.total.count).toBe(0);
    expect(rd.data.gate.reason).toBe('layered_declaration_unusable');
    for (const run of [ra, rb, rc, rd]) expect(run.calls).toHaveLength(0);
  });

  it('UT-S13-442: 起点不可用不计入修复迭代，声明不可用照常计入', () => {
    const a = lv({ guard: 'no-base' });
    const ra = verify(a);
    expect(ra.data.gate.reason).toBe('layered_base_ref_unavailable');
    expect(loopIters(a.proposalDir!)).toBe(0);
    const b = lv({ declaration: null });
    const rb = verify(b);
    expect(rb.data.gate.reason).toBe('layered_declaration_unusable');
    expect(loopIters(b.proposalDir!)).toBe(1);
  });
});

describe('S13 分层验收起点不可用判失败 — 报告、JSON 与集合预览', () => {
  it('UT-S13-443: 报告小节与处理办法', () => {
    const NO_RUN = '本次未执行任何预跑命令';
    const decl: Array<[string, Record<string, unknown>, string[]]> = [
      ['① 缺段', { declaration: null }, ['`missing`']],
      ['② 无法评估', { declaration: declarationYaml({ assessment: 'unknown' }) }, ['`unknown`', 'assessed', 'shared_change: true']],
      ['③ 不存在的场景', { declaration: declarationYaml({ scenarios: ['S02', 'S99'] }) }, ['`scenario_unknown`', 'S99']],
    ];
    for (const [name, opts, needles] of decl) {
      const f = lv(opts);
      verify(f);
      const text = report(f);
      expect(text, name).toContain('受影响场景声明不可用 / Affected Scenarios Declaration Unusable');
      expect(text, name).toContain('layered_declaration_unusable');
      expect(text, name).toContain(NO_RUN);
      for (const needle of needles) expect(text, `${name} ${needle}`).toContain(needle);
    }
    const base: Array<[string, Record<string, unknown>, Record<string, string>, string, string[]]> = [
      ['④ 缺 baseRef', { guard: 'no-base' }, {}, 'base_ref_missing', ['openlogos layered disable', 'shared_change: true']],
      ['⑤ baseRef 不存在', { guard: 'bad-base' }, {}, 'base_ref_unreachable', ['git fetch']],
      ['⑥ 差异计算超时', {}, { [TEST_TIMEOUT_INJECT_ENV]: JSON.stringify(['diff --name-status']) }, 'diff_failed', ['重新验收']],
    ];
    for (const [name, opts, env, code, needles] of base) {
      const f = lv(opts);
      runVerify(CLI, f, { env });
      const text = report(f);
      expect(text, name).toContain('提案起点不可用 / Proposal Base Unavailable');
      expect(text, name).toContain('layered_base_ref_unavailable');
      expect(text, name).toContain(code);
      expect(text, name).toContain(NO_RUN);
      for (const needle of needles) expect(text, `${name} ${needle}`).toContain(needle);
    }
  });

  it('UT-S13-444: 复跑、历史、标记与 JSON 契约', async () => {
    const arms: Array<[string, Record<string, unknown>, string, boolean]> = [
      ['① 缺段', { declaration: null }, 'layered_declaration_unusable', false],
      ['② 缺 baseRef', { guard: 'no-base' }, 'layered_base_ref_unavailable', true],
    ];
    for (const [name, opts, reason, hasBaseRef] of arms) {
      const f = lv(opts);
      writeFileSync(join(f.proposalDir!, 'VERIFY_PASS'), '');
      const run = verify(f);
      expect(run.data.gate, name).toEqual({ result: 'FAIL', reason });
      expect(run.data.rerun.attempted, name).toBe(false);
      expect(run.data.rerun.skipped_reason, name).toBe('gate_blocked');
      const list = cliRun(f, ['history', 'list', '--format', 'json']);
      const latest = list.data.runs[0];
      expect(latest.result_source, name).toBe('none');
      expect(latest.gate.reason, name).toBe(reason);
      expect(existsSync(join(f.proposalDir!, 'VERIFY_FAIL')), name).toBe(true);
      expect(existsSync(join(f.proposalDir!, 'VERIFY_PASS')), name).toBe(false);
      const output = await validate(schemaId, run.data);
      expect(output.valid, `${name} ${JSON.stringify(output).slice(0, 400)}`).toBe(true);
      if (hasBaseRef) expect(run.data.layers, name).toHaveProperty('base_ref');
      else expect(run.data.layers, name).not.toHaveProperty('base_ref');
    }
  });

  it('UT-S13-446: 集合预览给出同一原因且只读', () => {
    const arms: Array<[string, Record<string, unknown>, string]> = [
      ['① 缺段', { declaration: null }, 'layered_declaration_unusable'],
      ['② 缺 baseRef', { guard: 'no-base' }, 'layered_base_ref_unavailable'],
    ];
    for (const [name, opts, reason] of arms) {
      const f = lv(opts);
      const before = snapshot(f.root);
      const st = cliRun(f, ['layered', 'status', '--format', 'json']);
      expect(st.status, `${name} ${st.stderr}`).toBe(0);
      expect(snapshot(f.root), name).toEqual(before);
      expect(st.data.plan.gate_block, name).toBe(reason);
      expect(st.data.plan.expansion.level, name).toBe('none');
      const run = verify(f);
      expect(run.data.gate.reason, name).toBe(st.data.plan.gate_block);
    }
  });

  it('UT-S13-447: 发布级与分层未开启不受影响', () => {
    // ① 发布级：活跃提案缺段且 guard 没有 baseRef，全部提交且干净
    const a = lv({ declaration: null, guard: 'no-base', commitAll: true });
    const ra = runVerify(CLI, a, { args: ['--release', '--format', 'json'] });
    expect(ra.data.level).toBe('release');
    expect(['layered_base_ref_unavailable', 'layered_declaration_unusable']).not.toContain(ra.data.gate.reason);
    expect(ra.data.layers).toBeUndefined();
    expect(executedOf(ra).length).toBeGreaterThanOrEqual(ALL_DEFAULT.length);
    // ② 分层未开启：缺段的提案照常执行
    const b = lv({ layered: { enabled: false }, declaration: null });
    const rb = verify(b);
    expect(rb.data.layers).toBeUndefined();
    expect(rb.calls.length).toBeGreaterThan(0);
    expect(rb.data.gate).toEqual({ result: 'PASS', reason: null });
  });
});

describe('S13 分层验收起点不可用判失败 — 场景测试', () => {
  it('ST-S13-92: 端到端：起点提交本地不存在判失败，声明全量时照常执行，恢复后按声明执行（layered-two-tier-scope 修改）', () => {
    // ST-S13-91 第 ③ 步之后的项目：声明 assessed、scenarios: [S02]
    const { f, dir } = ldfProject();
    setProposalDeclaration(dir, declarationYaml({ scenarios: ['S02'] }));
    const guardPath = join(f.root, 'logos/.openlogos-guard');
    const guard = JSON.parse(readFileSync(guardPath, 'utf8'));
    expect(typeof guard.baseRef).toBe('string');
    const remotes = spawnSync('git', ['remote'], { cwd: f.root, encoding: 'utf8' }).stdout.trim();
    expect(remotes).toBe('');

    // ① baseRef 改为本地不存在的提交号
    writeFileSync(guardPath, JSON.stringify({ ...guard, baseRef: '0123456789abcdef0123456789abcdef01234567' }, null, 2));
    const itersBefore = loopIters(dir);
    const st = cliRun(f, ['layered', 'status', '--format', 'json']);
    expect(st.status, st.stderr).toBe(0);
    expect(st.data.plan.gate_block).toBe('layered_base_ref_unavailable');
    const blocked = verify(f);
    expect(blocked.data.gate.reason).toBe('layered_base_ref_unavailable');
    expect(blocked.data.layers.base_ref.code).toBe('base_ref_unreachable');
    expect(blocked.calls).toHaveLength(0);
    expect(loopIters(dir)).toBe(itersBefore);

    // ② 声明 shared_change: true：扩大到全量，照常执行
    setProposalDeclaration(dir, declarationYaml({ shared: 'true', scenarios: ['S02'] }));
    const full = verify(f);
    expect(full.data.layers.expansion.level).toBe('full');
    expect(reasonCodes(full.data)).toEqual(['shared_change_declared']);
    expect(executedOf(full)).toEqual([...ALL_DEFAULT].sort());

    // ③ 恢复 baseRef、声明改回 shared_change: false：只执行 S01 的用例与主链路用例（S02 只来自声明，未执行）
    writeFileSync(guardPath, JSON.stringify(guard, null, 2));
    setProposalDeclaration(dir, declarationYaml({ scenarios: ['S02'] }));
    const narrowed = verify(f);
    expect(narrowed.data.layers.expansion.level).toBe('none');
    expect(executedOf(narrowed)).toEqual(['UT-S01-01', 'UT-S01-02', 'UT-S01-03', 'UT-S01-04', 'UT-S03-01']);
  });
});
