/**
 * layered-decl-fail-and-flow-timeline 切片 1：「受影响场景」声明不可用时分层验收判失败（功能规格 §2.120.1、§2.120.6、§2.109.7）。
 * 用例 ID 与 logos/resources/test/core-S13-test-cases.md「S13 分层验收声明与起点不可用判失败测试（layered-decl-fail-and-flow-timeline）」
 * 严格对齐：UT-S13-445、UT-S13-448、UT-S13-449、UT-S13-450、ST-S13-91。
 * 测试结果由全局 OpenLogos reporter（vitest.config.ts 注册）写入 logos/resources/verify/test-results.jsonl。
 *
 * 断言「入口被调用几次」「实际执行了哪些用例」一律读项目外的调用记录。
 * UT-S13-449 与引入前实现对照：golden/s13-layered-decl-fail-baseline.json 由引入前（0.16.38）的构建生成——
 *   OPENLOGOS_CAPTURE_LDF_BASELINE=<引入前构建的 dist/index.js> npx vitest run test/s13-layered-decl-fail.test.ts -t UT-S13-449
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTestChangeSet } from '../src/lib/test-change-set.js';
import { planSlices } from '../src/commands/slice.js';
import {
  commitAll, createLv, declarationSection, declarationYaml, destroyLv, lvEnv, put, runVerify, table,
} from './golden/s13-layered-fixture.mjs';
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

  it('UT-S13-449: 声明可用、起点可用时与引入前相同', () => {
    const arms: Array<[string, Record<string, unknown>]> = [['LV', {}], ['LT', { layered: LITE }]];
    const comparable = (run: any) => ({
      gate: run.data.gate,
      level: run.data.layers.expansion.level,
      total: run.data.layers.total.ids,
      executed: executedOf(run),
    });
    const capture = process.env.OPENLOGOS_CAPTURE_LDF_BASELINE;
    if (capture) {
      const golden = Object.fromEntries(arms.map(([name, opts]) => [name, comparable(verify(lv(opts), capture))]));
      writeFileSync(BASELINE, `${JSON.stringify(golden, null, 2)}\n`);
    }
    expect(existsSync(BASELINE)).toBe(true);
    const golden = JSON.parse(readFileSync(BASELINE, 'utf8'));
    for (const [name, opts] of arms) {
      const run = verify(lv(opts));
      expect(run.data.gate, name).toEqual({ result: 'PASS', reason: null });
      expect(run.data.layers.expansion.level, name).toBe('none');
      expect(comparable(run), name).toEqual(golden[name]);
      expect(run.data.layers, name).not.toHaveProperty('base_ref');
    }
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

describe('S13 分层验收声明不可用判失败 — 场景测试', () => {
  it('ST-S13-91: 端到端：完整档下无法评估的声明判失败，补声明后按声明执行', () => {
    const SLUG = 'ldf-demo';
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

    // ③ 改回 assessed、scenarios: [S02]：按声明执行 S01、S02 的用例与主链路用例
    setProposalDeclaration(dir, declarationYaml({ scenarios: ['S02'] }));
    const v = verify(f);
    expect(v.data.gate, v.stderr).toEqual({ result: 'PASS', reason: null });
    expect(v.data.layers.expansion.level).toBe('none');
    expect(executedOf(v)).toEqual(['UT-S01-01', 'UT-S01-02', 'UT-S01-03', 'UT-S01-04', 'UT-S02-01', 'UT-S02-02', 'UT-S03-01']);
  });
});
