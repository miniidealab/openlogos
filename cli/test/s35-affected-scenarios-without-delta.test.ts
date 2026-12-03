/**
 * S35 change-lint 提示声明了却没有 delta 的场景（layered-two-tier-scope，切片 4）。
 *
 * 覆盖 UT-S35-245～UT-S35-250，对应功能规格 §2.121.7，场景 S35 Step 1～6、EX-35T.5～EX-35T.7，需求 AC-LAYERED-TWO-TIER-10。
 * 夹具 LL：一次性 launched 项目（S13 夹具 LV 的内容，分层未开启），已合并场景文档与测试用例文档 core-S01、core-S02；
 * 经真实 CLI 的 `openlogos change` 建立活跃提案，各 canonical 段填写完整，「受影响场景」段按用例设置；
 * 需要合并的用例经真实的 `openlogos merge` 写出 SPEC_MERGED。change-lint 与 verify 都以构建后的 cli/dist/index.js 执行。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S35）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { layeredDeltaTouchedScenarioIds, readAffectedDeclaration } from '../src/lib/affected-scenarios.js';
import { buildTestChangeSet } from '../src/lib/test-change-set.js';
import {
  createLv, declarationSection, declarationYaml, destroyLv, lvEnv, mainPathSection, put, runVerify,
} from './golden/s13-layered-fixture.mjs';

vi.setConfig({ testTimeout: 180_000 });

const CLI = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'dist', 'index.js');
const SLUG = 'll-demo';
const SCENARIO_DIR = 'logos/resources/prd/3-technical-plan/2-scenario-implementation';

const rows = (ids: string[]) => `${['| ID | 描述 |', '|---|---|', ...ids.map(id => `| ${id} | fixture |`)].join('\n')}\n`;
const doc = (ids: string[]) => `# 测试用例\n\n## 单元测试\n\n${rows(ids)}\n## 覆盖度校验\n\n- 覆盖说明\n`;
const S01 = ['UT-S01-01', 'UT-S01-02', 'UT-S01-03'];
const S02 = ['UT-S02-01', 'UT-S02-02'];
const LL_DOCS = {
  'core-S01-test-cases.md': doc(S01),
  'core-S02-test-cases.md': doc(S02),
  'core-S03-test-cases.md': `${doc(['UT-S03-01', 'UT-S03-02'])}${mainPathSection(['UT-S03-01'])}`,
};

/** 常用 delta（相对 deltas/ 的路径 → 内容）。 */
const D_S01_ADD = { 'test/core-S01-test-cases.md': `## MODIFIED — 单元测试\n\n${rows([...S01, 'UT-S01-04'])}` };
/** 只为 S02 新增「主链路用例」小节，不改用例表。 */
const D_S02_MAIN_ONLY = { 'test/core-S02-test-cases.md': `## ADDED — 主链路用例\n\n- UT-S02-01\n` };
/** 改 S02 的场景文档。 */
const D_S02_SCENARIO = { 'prd/3-technical-plan/2-scenario-implementation/core-S02-demo.md': '## MODIFIED — 场景目标\n\n新目标。\n' };

function proposalMd(declaration: string | null): string {
  return [
    `# 变更提案：${SLUG}`, '', '> module: core', '',
    '## 变更原因', '夹具。', '', '## 变更类型', '代码级', '', '## 变更范围', '- 影响的测试规格：夹具私有测试用例文档。', '',
    '## 部署影响', '- 是否需要部署：否', '- 部署原因：夹具不产生部署影响', '- 影响环境：无',
    '- 是否涉及数据迁移：否', '- 是否需要回滚预案：否', '- 是否需要 smoke：否', '',
    '## UI/UX 变更声明', '', '```yaml', 'ui_impact: false', 'design_system_mode: generated', 'design_system_fallback_reason: ""', 'pages: []', '```', '',
    '## 决策澄清', '', '```yaml', 'schema: openlogos/clarification@1', 'mode: adaptive', 'status: complete',
    'impacts:', '  data:', '    status: none', '    reason: 夹具不涉及数据影响',
    '  compatibility:', '    status: none', '    reason: 夹具不涉及兼容性影响',
    '  security_privacy:', '    status: none', '    reason: 夹具不涉及安全或隐私影响',
    '  public_release:', '    status: none', '    reason: 夹具不涉及公开发布',
    '  external_commitment:', '    status: none', '    reason: 夹具不涉及外部承诺',
    'decisions: []', 'unresolved: []', 'defaults: []', '```', '',
    '## 验收标准', '- 自动验收环境要求：无', '- 平台限定用例：无', '- 需要人参与的验收：无', '',
    ...(declaration === null ? [] : [declarationSection(declaration)]),
    '## 复用测试 ID', '', '- UT-S03-01 — 夹具既有用例', '',
    '## 变更概述', '夹具。', '',
  ].join('\n');
}

type Lv = ReturnType<typeof createLv>;
type Ll = Lv & { proposalDir: string };
const made: Lv[] = [];
afterEach(() => { while (made.length) destroyLv(made.pop()!); });

function cli(f: Lv, args: string[]) {
  const r = spawnSync(process.execPath, [CLI, ...args], {
    cwd: f.root, encoding: 'utf8', timeout: 120_000, env: lvEnv(f, { OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY: '0' }),
  });
  const line = (r.stdout ?? '').split('\n').reverse().find(l => l.trim().startsWith('{'));
  let envelope: any = null;
  try { envelope = line ? JSON.parse(line) : null; } catch { /* 下方断言 */ }
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', data: envelope?.data ?? null };
}

interface LlOpts {
  deltas: Record<string, string>;
  /** 声明的场景；`unknown: true` 时 assessment 为 unknown；`declaration: false` 不写该段 */
  scenarios?: string[];
  unknown?: boolean;
  declaration?: false;
  merged?: boolean;
  layered?: unknown;
}

/** 建夹具 LL：真实 CLI 建立提案，写入 delta 与声明；`merged` 时经真实 merge 合并。 */
function ll(opts: LlOpts): Ll {
  const f = createLv({
    buildTestChangeSet, guard: 'none', docs: LL_DOCS, docsOnly: true, commitAll: true,
    layered: opts.layered ?? null,
    changes: {
      [`${SCENARIO_DIR}/core-S01-demo.md`]: '# S01 演示\n\n## 场景目标\n\n原目标。\n',
      [`${SCENARIO_DIR}/core-S02-demo.md`]: '# S02 演示\n\n## 场景目标\n\n原目标。\n',
    },
  });
  made.push(f);
  const created = cli(f, ['change', SLUG]);
  expect(created.status, created.stderr || created.stdout).toBe(0);
  const proposalDir = join(f.root, 'logos/changes', SLUG);
  const scenarios = opts.scenarios ?? [];
  const declaration = opts.declaration === false ? null
    : declarationYaml({ scenarios, ...(opts.unknown ? { assessment: 'unknown' } : {}) });
  put(f.root, `logos/changes/${SLUG}/proposal.md`, proposalMd(declaration));
  const targets = Object.keys(opts.deltas);
  put(f.root, `logos/changes/${SLUG}/tasks.md`, [
    '# 实现任务', '', '## [delta] 规格变更', '', ...targets.map(t => `- [x] 产出 delta 到 \`deltas/${t}\`。`), '', '## [code] 代码实现', '',
  ].join('\n'));
  for (const [rel, content] of Object.entries(opts.deltas)) put(f.root, `logos/changes/${SLUG}/deltas/${rel}`, content);
  if (declaration !== null && !opts.unknown) {
    const read = readAffectedDeclaration(f.root, proposalDir);
    expect(read.status, JSON.stringify(read.problems)).toBe('usable');
    expect(read.recognized.map(item => item.id)).toEqual(scenarios);
  }
  if (opts.merged) {
    const merged = cli(f, ['merge', SLUG]);
    expect(merged.status, merged.stderr || merged.stdout).toBe(0);
    expect(existsSync(join(proposalDir, 'SPEC_MERGED'))).toBe(true);
  }
  f.proposalDir = proposalDir;
  return f as Ll;
}

const lint = (f: Lv) => cli(f, ['change-lint', '--format', 'json']);
const warningOf = (data: any, code: string): any => (data?.warnings ?? []).find((w: any) => w.code === code);
const warningCodes = (data: any): string[] => (data?.warnings ?? []).map((w: any) => w.code);
const violationCount = (data: any): number => (data?.violations ?? []).length;

describe('S35 change-lint：声明了却没有 delta 的场景（layered-two-tier-scope）', () => {
  it('UT-S35-245: 声明的场景没有 delta 时给出警告', () => {
    const r = lint(ll({ deltas: D_S01_ADD, scenarios: ['S01', 'S02'] }));
    expect(r.status, r.stderr || r.stdout).toBe(0);
    expect(r.data.pass).toBe(true);
    expect(violationCount(r.data)).toBe(0);
    const hits = (r.data.warnings ?? []).filter((w: any) => w.code === 'affected_scenarios_without_delta');
    expect(hits).toHaveLength(1);
    expect(hits[0].scenarios).toEqual(['S02']);
    // 评审 code-r1 F4：警告带提案 proposal.md 的仓库相对路径
    expect(hits[0].path).toBe(`logos/changes/${SLUG}/proposal.md`);
    expect(hits[0].message).toContain('完整档不会为它额外执行用例');
    expect(hits[0].message).toContain('简易档不评估受影响场景');
    expect(hits[0].scenarios).not.toContain('S01');
  });

  it('UT-S35-246: 声明的场景都有 delta 时不给出警告', () => {
    const r = lint(ll({ deltas: { ...D_S01_ADD, ...D_S02_SCENARIO }, scenarios: ['S01', 'S02'] }));
    expect(r.status, r.stderr || r.stdout).toBe(0);
    expect(warningCodes(r.data)).not.toContain('affected_scenarios_without_delta');
  });

  it('UT-S35-247: 声明不可用时只按既有规则处理', () => {
    const unknown = lint(ll({ deltas: D_S01_ADD, scenarios: ['S02'], unknown: true }));
    expect(unknown.status, unknown.stderr || unknown.stdout).toBe(0);
    expect(warningCodes(unknown.data)).toContain('affected_scenarios_unknown');
    expect(warningCodes(unknown.data)).not.toContain('affected_scenarios_without_delta');
    const missing = lint(ll({ deltas: D_S01_ADD, declaration: false }));
    expect(missing.status, missing.stderr || missing.stdout).toBe(0);
    expect(warningCodes(missing.data)).toContain('affected_scenarios_missing');
    expect(warningCodes(missing.data)).not.toContain('affected_scenarios_without_delta');
  });

  it('UT-S35-248: 只改测试用例文档的非用例内容不算 delta 触及', () => {
    const r = lint(ll({ deltas: { ...D_S01_ADD, ...D_S02_MAIN_ONLY }, scenarios: ['S01', 'S02'] }));
    expect(r.status, r.stderr || r.stdout).toBe(0);
    expect(warningOf(r.data, 'affected_scenarios_without_delta')?.scenarios).toEqual(['S02']);
  });

  it('UT-S35-249: merge 之后按已合并的测试变更集判断', () => {
    const f = ll({ deltas: D_S01_ADD, scenarios: ['S01', 'S02'] });
    const before = lint(f);
    expect(warningOf(before.data, 'affected_scenarios_without_delta')?.scenarios).toEqual(['S02']);
    const merged = cli(f, ['merge', SLUG]);
    expect(merged.status, merged.stderr || merged.stdout).toBe(0);
    expect(existsSync(join(f.proposalDir, 'SPEC_MERGED'))).toBe(true);
    const after = lint(f);
    expect(after.status, after.stderr || after.stdout).toBe(0);
    expect(warningOf(after.data, 'affected_scenarios_without_delta')?.scenarios).toEqual(['S02']);

    // 评审 code-r1 F2 对照：S02 的测试 delta 只加主链路小节，合并后 S02 的合并前对象不可读——
    // change-lint 以已校验的测试变更集为证据，合并前后都报告 S02；verify 侧的文件名回退照旧并入 S02
    const g = ll({ deltas: { ...D_S01_ADD, ...D_S02_MAIN_ONLY }, scenarios: ['S01', 'S02'] });
    expect(warningOf(lint(g).data, 'affected_scenarios_without_delta')?.scenarios).toEqual(['S02']);
    const mergedG = cli(g, ['merge', SLUG]);
    expect(mergedG.status, mergedG.stderr || mergedG.stdout).toBe(0);
    const markerPath = join(g.proposalDir, 'SPEC_MERGED');
    const marker = JSON.parse(readFileSync(markerPath, 'utf8'));
    expect(marker.test_change_set.changed_test_ids).toEqual(['UT-S01-04']);
    expect(marker.test_change_set.removed_test_ids).toEqual([]);
    const s02 = marker.merge_baseline.targets.find((t: any) => t.path === 'logos/resources/test/core-S02-test-cases.md');
    expect(s02?.before?.git_blob).toBeTruthy();
    s02.before.git_blob = '0123456789abcdef0123456789abcdef01234567';
    writeFileSync(markerPath, `${JSON.stringify(marker, null, 2)}\n`);
    expect(layeredDeltaTouchedScenarioIds(g.root, g.proposalDir, 'valid')).toContain('S02');
    const afterG = lint(g);
    expect(afterG.status, afterG.stderr || afterG.stdout).toBe(0);
    expect(warningOf(afterG.data, 'affected_scenarios_without_delta')?.scenarios).toEqual(['S02']);

    // 评审 code-r2 F2：跨文档删除与移动——S02 的合并前对象不可读时，按逐份文档的证据归属，不用提案级数组推断。
    // 每例两臂：合并记录带合并时逐份记下的用例变化（case_changes）；去掉该字段（本字段之前写入的旧记录，从 delta 恢复归属）
    const cases: Array<[string, Record<string, string>, string[] | undefined]> = [
      // ① S01 删除 UT-S01-03，S02 只补主链路小节：只有 S01 被触及，S02 照常报告
      ['跨文档删除', {
        'test/core-S01-test-cases.md': `## MODIFIED — 单元测试\n\n${rows(['UT-S01-01', 'UT-S01-02'])}\n## REMOVED-ITEMS — 单元测试\n\n- UT-S01-03\n`,
        ...D_S02_MAIN_ONLY,
      }, ['S02']],
      // ② UT-S02-02 从 S02 移到 S01：两份文档都被触及，S02 不报告
      ['跨文档移动', {
        'test/core-S01-test-cases.md': `## MODIFIED — 单元测试\n\n${rows([...S01, 'UT-S02-02'])}`,
        'test/core-S02-test-cases.md': `## MODIFIED — 单元测试\n\n${rows(['UT-S02-01'])}\n## REMOVED-ITEMS — 单元测试\n\n- UT-S02-02\n`,
      }, undefined],
    ];
    for (const [name, deltas, expected] of cases) {
      for (const legacy of [false, true]) {
        const label = `${name}${legacy ? '（旧记录）' : ''}`;
        const h = ll({ deltas, scenarios: ['S01', 'S02'] });
        expect(warningOf(lint(h).data, 'affected_scenarios_without_delta')?.scenarios, `${label} 合并前`).toEqual(expected);
        const m = cli(h, ['merge', SLUG]);
        expect(m.status, `${label}\n${m.stderr || m.stdout}`).toBe(0);
        const path = join(h.proposalDir, 'SPEC_MERGED');
        const rec = JSON.parse(readFileSync(path, 'utf8'));
        const t02 = rec.merge_baseline.targets.find((t: any) => t.path === 'logos/resources/test/core-S02-test-cases.md');
        expect(t02?.before?.git_blob, label).toBeTruthy();
        t02.before.git_blob = '0123456789abcdef0123456789abcdef01234567';
        if (legacy) for (const t of rec.merge_baseline.targets) delete t.case_changes;
        else expect(t02.case_changes, label).toBeDefined();
        writeFileSync(path, `${JSON.stringify(rec, null, 2)}\n`);
        const post = lint(h);
        expect(post.status, `${label}\n${post.stderr || post.stdout}`).toBe(0);
        expect(warningOf(post.data, 'affected_scenarios_without_delta')?.scenarios, `${label} 合并后`).toEqual(expected);
      }
    }
  });

  it('UT-S35-250: 同一份只改主链路小节的测试 delta：两个入口各自的结论', () => {
    // 同 UT-S35-248（未合并），项目已开启完整档分层验收
    const f = ll({ deltas: { ...D_S01_ADD, ...D_S02_MAIN_ONLY }, scenarios: ['S01', 'S02'], layered: { enabled: true } });
    // ① change-lint：按合成前后的用例行判断，S02 未被触及
    const r = lint(f);
    expect(r.status, r.stderr || r.stdout).toBe(0);
    expect(warningOf(r.data, 'affected_scenarios_without_delta')?.scenarios).toEqual(['S02']);
    // ② verify：未合并时按文件名并入的既有回退不变（同 UT-S13-303）
    const v = runVerify(CLI, f);
    const s02 = v.data.layers.affected.scenarios.find((s: any) => s.id === 'S02');
    expect(s02?.sources).toContain('delta');
  });
});
