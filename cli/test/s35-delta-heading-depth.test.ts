/**
 * 切片 1（delta-heading-depth-guidance，Team #35 / #36）：正文标题重定位越界报违规与 change-writer 新写法。
 * 覆盖 UT-S35-251～UT-S35-259、ST-S35-41、ST-S35-42（功能规格 §2.129，场景 S35 EX-35H.1～EX-35H.8）；
 * 逐条 ID 由全局 OpenLogos reporter（test/openlogos-reporter.ts）写入 test-results.jsonl，scenario_id=S35。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import {
  composeOpenLogosMarkdown, evaluateAddedAnchorUniqueness, evaluateDeltaHeadingDepth,
} from '../src/lib/markdown-section-authority.js';
import { DELTA_HEADING_TOO_DEEP_FIX_HINT, runChangeLint, type ChangeLintViolation } from '../src/lib/change-lint.js';
import {
  makeTempRoot, mergeAdmissibleProposal, mergeAdmissibleTasks, registerCoreModule, scaffoldProject,
} from './helpers.js';

const REPO = resolve(__dirname, '..', '..');
const CLI = resolve(__dirname, '..', 'dist', 'index.js');
const SLUG = 'hd-demo';
const CODE = 'delta_heading_too_deep';

const SPEC_TARGET = 'logos/resources/prd/2-product-design/1-feature-specs/core-01-feature-specs.md';
const SPEC_DELTA = 'deltas/prd/2-product-design/1-feature-specs/core-01-feature-specs.md';
const NEW_TARGET = 'logos/resources/prd/1-product-requirements/core-02-new.md';
const NEW_DELTA = 'deltas/prd/1-product-requirements/core-02-new.md';
const SCENE_TARGET = 'logos/resources/prd/3-technical-plan/2-scenario-implementation/core-S50-demo.md';
const SCENE_DELTA = 'deltas/prd/3-technical-plan/2-scenario-implementation/core-S50-demo.md';

/** 夹具 HD 的主文档：H2～H6 各一节、正文各一行。 */
const SPEC_DOC = [
  '# 功能规格', '',
  '## 1 总览', '', '总览正文。', '',
  '### 1.1 分组', '', '分组正文。', '',
  '#### 1.1.1 细项', '', '细项正文。', '',
  '##### 1.1.1.1 条目', '', '条目正文。', '',
  '###### 1.1.1.1.1 末级', '', '末级正文。', '',
].join('\n');

/** #35 原例：新建文档只有一个顶层 ADDED 段，正文 `#` 加 `#####`。 */
const ISSUE35_BODY = '# 某需求文档\n\n需求概述。\n\n##### 正常：登录成功\n\n用户输入正确密码后进入首页。\n';
const ISSUE35_DELTA = `## ADDED — 某需求文档\n\n${ISSUE35_BODY}`;
const WHOLE_FILE_DELTA = `## ADDED — ${NEW_TARGET}（新文件，整文件）\n${ISSUE35_BODY}`;

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

interface Fixture { root: string; proposalDir: string }

function writeAt(base: string, rel: string, content: string): void {
  const abs = join(base, ...rel.split('/'));
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, content);
}

/** 夹具 HD：一次性 launched 项目 + 提案 hd-demo（change-lint 可通过的最小形态）。 */
function setup(): Fixture {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  scaffoldProject(root, { locale: 'zh' });
  registerCoreModule(root, 'launched');
  writeAt(root, SPEC_TARGET, SPEC_DOC);
  const proposalDir = join(root, 'logos', 'changes', SLUG);
  mkdirSync(proposalDir, { recursive: true });
  writeFileSync(join(proposalDir, 'proposal.md'), mergeAdmissibleProposal());
  writeFileSync(join(proposalDir, 'tasks.md'), mergeAdmissibleTasks());
  writeFileSync(join(root, 'logos', '.openlogos-guard'), JSON.stringify({ activeChange: SLUG, module: 'core' }));
  return { root, proposalDir };
}

/** 放入用例 delta（并同步 tasks.md 的 [delta] 登记）。 */
function putDeltas(f: Fixture, deltas: Record<string, string>): void {
  for (const [rel, content] of Object.entries(deltas)) writeAt(f.proposalDir, rel, content);
  writeFileSync(join(f.proposalDir, 'tasks.md'),
    mergeAdmissibleTasks(Object.keys(deltas).map(p => `- [ ] 产出 delta 到 \`${p}\`。`)));
}

/** 夹具自检：放入用例 delta 之前 change-lint exit 0、pass=true（delta-r1 F3）。 */
function selfCheck(f: Fixture): void {
  const r = cli(f, ['change-lint', '--slug', SLUG, '--format', 'json']);
  expect(r.status, r.stdout + r.stderr).toBe(0);
  expect(JSON.parse(r.stdout).data.pass).toBe(true);
}

/** 准备好夹具并自检通过后再放入用例 delta。 */
function fixtureWith(deltas: Record<string, string>): Fixture {
  const f = setup();
  selfCheck(f);
  putDeltas(f, deltas);
  return f;
}

function lint(f: Fixture) {
  const out = runChangeLint(f.root, f.proposalDir, SLUG);
  if (!out.ok) throw new Error(out.message);
  return out;
}

const byCode = (vs: readonly ChangeLintViolation[], code: string) => vs.filter(v => v.code === code);

function cli(f: Fixture, args: string[]) {
  // vitest 全局注入 OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY=1（只产 MERGE_PROMPT）；本文件验真实直接合并，显式关掉。
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: f.root, encoding: 'utf8', timeout: 120000,
    env: { ...process.env, OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY: '0' },
  });
}

const lintJson = (f: Fixture) => cli(f, ['change-lint', '--slug', SLUG, '--format', 'json']);
const mergeJson = (f: Fixture) => cli(f, ['merge', SLUG, '--format', 'json']);
const specMerged = (f: Fixture) => existsSync(join(f.proposalDir, 'SPEC_MERGED'));
const readTarget = (f: Fixture, rel: string) => readFileSync(join(f.root, ...rel.split('/')), 'utf8');

/** 顶层 ADDED 新建 core-02-new.md，正文由给定级别的标题组成。 */
function addedWithLevels(levels: number[]): string {
  const body = levels.map((lv, i) => `${'#'.repeat(lv)} 标题${i + 1}\n\n正文${i + 1}。`).join('\n\n');
  return `## ADDED — 新文档\n\n${body}\n`;
}

describe('S35 正文标题重定位越界（delta-heading-depth-guidance）', () => {
  it('UT-S35-251: 新建文档的正文标题过深报 delta_heading_too_deep（#35 原例），不再崩溃', () => {
    const f = fixtureWith({ [NEW_DELTA]: ISSUE35_DELTA });
    const r = lintJson(f);
    expect(r.status, r.stderr).toBe(2);
    expect(r.stderr).not.toMatch(/at \S+ \(|Error: Delta 正文标题/); // 无未捕获异常堆栈
    const env = JSON.parse(r.stdout);
    expect(env.command).toBe('change-lint');
    const vs = env.data.violations as ChangeLintViolation[];
    const hits = byCode(vs, CODE);
    expect(hits).toHaveLength(1);
    expect(hits[0].path).toBe(`logos/changes/${SLUG}/${NEW_DELTA}`);
    expect(hits[0].message).toContain('ADDED');
    expect(hits[0].message).toContain('某需求文档');
    expect(hits[0].message).toContain('正常：登录成功');
    expect(hits[0].message).toContain('H5');
    expect(hits[0].message).toContain('H7');
    expect(hits[0].fix_hint).toContain('最多相差 3 级');
    expect(hits[0].fix_hint).toContain('整文件');
    expect(hits[0].fix_hint).toBe(DELTA_HEADING_TOO_DEEP_FIX_HINT);
    expect(byCode(vs, 'delta_section_anchor_unresolvable')).toHaveLength(0);

    // code-r1 F1：越界标题只含行内代码时，诊断写出作者原文（第一个越界标题），两个方法名可区分
    const g = fixtureWith({ [NEW_DELTA]: '## ADDED — 接口文档\n\n# 接口文档\n\n概述。\n\n##### `connect()`\n\n建立连接。\n\n##### `disconnect()`\n\n断开连接。\n' });
    const codeHits = byCode(lint(g).violations, CODE);
    expect(codeHits).toHaveLength(1);
    expect(codeHits[0].message).toContain('「`connect()`」');
    expect(codeHits[0].message).not.toContain('disconnect');
  });

  it('UT-S35-252: 整体上提不能修复，保留最浅标题只上提过深小节后受理', () => {
    const arms: Array<[number[], boolean]> = [[[2, 6], true], [[1, 5], true], [[2, 5], false]];
    for (const [levels, expectHit] of arms) {
      const f = fixtureWith({ [NEW_DELTA]: addedWithLevels(levels) });
      const hits = byCode(lint(f).violations, CODE);
      if (expectHit) {
        expect(hits, levels.join(',')).toHaveLength(1);
        expect(hits[0].message).toContain('合成后为 H7');
      } else {
        expect(lint(f).violations, levels.join(',')).toEqual([]);
      }
    }
  });

  it('UT-S35-253: 段标题为 H6 时正文不能有标题；H6 章节下不能新增子章节', () => {
    const run = (delta: string) => lint(fixtureWith({ [SPEC_DELTA]: delta })).violations;
    // ① H6 目标的 MODIFIED，正文含标题 → 报出
    const v1 = run('## MODIFIED — 1.1.1.1.1 末级\n\n### 说明\n\n末级新正文。\n');
    expect(byCode(v1, CODE)).toHaveLength(1);
    expect(byCode(v1, CODE)[0].fix_hint).toContain('普通段落或加粗');
    // ② 改为加粗 → 受理
    expect(run('## MODIFIED — 1.1.1.1.1 末级\n\n**说明**\n\n末级新正文。\n')).toEqual([]);
    // ③ H6 父章节下 ADDED，正文含标题 → 报出
    expect(byCode(run('## ADDED — 1.1.1.1.1 末级 > 新增\n\n### 说明\n\n新增正文。\n'), CODE)).toHaveLength(1);
    // ④ 改为加粗 → 不再报本码，但新增标题与父同级，既有锚规则仍报（delta-r1 F1）
    const v4 = run('## ADDED — 1.1.1.1.1 末级 > 新增\n\n**说明**\n\n新增正文。\n');
    expect(byCode(v4, CODE)).toHaveLength(0);
    expect(byCode(v4, 'delta_section_anchor_unresolvable')).toHaveLength(1);
    // ⑤ 挂到 H5 父章节、普通正文 → 受理
    expect(run('## ADDED — 1.1.1.1 条目 > 新增\n\n新增正文。\n')).toEqual([]);
  });

  it('UT-S35-254: 只含 MODIFIED 的越界：lint 报出，merge 以同一结论拒绝且不写规格', () => {
    const f = fixtureWith({ [SPEC_DELTA]: '## MODIFIED — 1.1.1.1 条目\n\n### 甲\n\n甲正文。\n\n#### 乙\n\n乙正文。\n' });
    const hits = byCode(lint(f).violations, CODE);
    expect(hits).toHaveLength(1);
    expect(hits[0].message).toContain('MODIFIED');
    expect(hits[0].message).toContain('乙');
    expect(hits[0].message).toContain('原为 H4');
    expect(hits[0].message).toContain('合成后为 H7');
    const before = readTarget(f, SPEC_TARGET);
    const m = mergeJson(f);
    expect(m.status, m.stdout + m.stderr).toBe(1);
    expect(m.stderr).toContain(`[${CODE}]`);
    expect(m.stderr).toContain('MERGE_ADMISSION_REJECTED');
    expect(readTarget(f, SPEC_TARGET)).toBe(before);
    expect(specMerged(f)).toBe(false);
  });

  it('UT-S35-255: 已合并提案的修正以合并基线为前态判定（原名只存在于基线）', () => {
    const f = fixtureWith({ [SPEC_DELTA]: '## RENAMED — 1.1.1.1 条目\n\n1.1.1.1 条目（改名）\n' });
    // 合并基线的合并前字节存入 git 对象库（merge-baseline.ts readBaselineBefore），夹具须是 git 仓库。
    const init = spawnSync('git', ['init', '-q'], { cwd: f.root, encoding: 'utf8' });
    expect(init.status, init.stderr).toBe(0);
    const first = cli(f, ['merge', SLUG]);
    expect(first.status, first.stdout + first.stderr).toBe(0);
    expect(specMerged(f)).toBe(true);
    expect(readTarget(f, SPEC_TARGET)).toContain('##### 1.1.1.1 条目（改名）');
    // ① 不改 delta：摘要相同、冻结，不报
    expect(byCode(lint(f).violations, CODE)).toHaveLength(0);
    // ② 改为以原名为锚的越界 MODIFIED：只有读合并基线才能定位原名章节
    writeAt(f.proposalDir, SPEC_DELTA, '## MODIFIED — 1.1.1.1 条目\n\n### 甲\n\n甲正文。\n\n#### 乙\n\n乙正文。\n');
    const hits = byCode(lint(f).violations, CODE);
    expect(hits).toHaveLength(1);
    expect(hits[0].message).toContain('MODIFIED');
    expect(hits[0].message).toContain('1.1.1.1 条目');
    expect(hits[0].message).toContain('乙');
    expect(hits[0].message).toContain('原为 H4');
    expect(hits[0].message).toContain('合成后为 H7');
  });

  it('UT-S35-256: 与其他违规并存时各自报出，均归 L4', () => {
    const f = fixtureWith({
      [NEW_DELTA]: ISSUE35_DELTA,
      [SPEC_DELTA]: '这份 delta 没有任何段标记。\n',
    });
    const out = lint(f);
    const vs = out.violations;
    const depth = byCode(vs, CODE);
    const marker = byCode(vs, 'delta_missing_section_marker');
    expect(depth).toHaveLength(1);
    expect(depth[0].path).toBe(`logos/changes/${SLUG}/${NEW_DELTA}`);
    expect(marker).toHaveLength(1);
    expect(marker[0].path).toBe(`logos/changes/${SLUG}/${SPEC_DELTA}`);
    expect(depth[0].check_layer).toBe(4);
    expect(marker[0].check_layer).toBe(4);
    // 规格：L4 的计数恰为 2（code-r1 F3）
    expect(out.checks.find(c => c.id === 4)?.violations).toBe(2);
  });

  it('UT-S35-257: 合成函数越界返回结构化失败，未越界结果不变', () => {
    // ① 结构化：不抛出；ADDED 唯一性不认领越界
    expect(() => evaluateDeltaHeadingDepth('', ISSUE35_DELTA, 'CREATE')).not.toThrow();
    const depth = evaluateDeltaHeadingDepth('', ISSUE35_DELTA, 'CREATE');
    expect(depth).toEqual({
      ok: false, op: 'ADDED', anchor: '某需求文档',
      overflow: { text: '正常：登录成功', originalLevel: 5, rebasedLevel: 7 },
    });
    expect(evaluateAddedAnchorUniqueness('', ISSUE35_DELTA, 'CREATE')).toEqual({ ok: true });
    // ② composeOpenLogosMarkdown 照旧抛出，消息前缀不变（merge-direct 据此报 MERGE_DELTA_INVALID）
    expect(() => composeOpenLogosMarkdown('', ISSUE35_DELTA, 'CREATE'))
      .toThrow(/^Delta 正文标题重定位超出 H1-H6：正常：登录成功$/);
    // ③ 未越界：期望文本写在测试内
    expect(composeOpenLogosMarkdown('', '## ADDED — 新文档\n\n## 甲\n\n正文甲。\n\n##### 乙\n\n正文乙。\n', 'CREATE'))
      .toBe('## 新文档\n\n### 甲\n\n正文甲。\n\n###### 乙\n\n正文乙。\n');
    expect(composeOpenLogosMarkdown('', '## ADDED — 新文档\n\n#### 甲\n\n正文甲。\n', 'CREATE'))
      .toBe('## 新文档\n\n#### 甲\n\n正文甲。\n');
    const modified = composeOpenLogosMarkdown(SPEC_DOC, '## MODIFIED — 1.1 分组\n\n#### 新细项\n\n新正文。\n', 'MODIFY');
    // 1.1 是文档最后一个 H3，其章节延续到文末（含原子孙节），整节被替换为新正文；完整逐字节比对（code-r1 F3）
    expect(modified).toBe('# 功能规格\n\n## 1 总览\n\n总览正文。\n\n### 1.1 分组\n\n#### 新细项\n\n新正文。\n');
    expect(evaluateDeltaHeadingDepth(SPEC_DOC, '## MODIFIED — 1.1 分组\n\n#### 新细项\n\n新正文。\n', 'MODIFY'))
      .toEqual({ ok: true });
  });

  it('UT-S35-258: 整文件封装不进入本判定，merge 原样落盘', () => {
    const f = fixtureWith({ [NEW_DELTA]: WHOLE_FILE_DELTA });
    expect(lint(f).violations).toEqual([]);
    const m = cli(f, ['merge', SLUG, '--format', 'json']);
    expect(m.status, m.stdout + m.stderr).toBe(0);
    expect(readTarget(f, NEW_TARGET)).toBe(ISSUE35_BODY);
  });

  it('UT-S35-259: change-writer 技能文本含新写法，S39 模板不再重复 ADDED 标题', () => {
    const zh = readFileSync(join(REPO, 'skills', 'change-writer', 'SKILL.md'), 'utf8');
    const en = readFileSync(join(REPO, 'skills', 'change-writer', 'SKILL.en.md'), 'utf8');
    // ① canonical 输出模板一节的模板围栏
    const tplSection = zh.slice(zh.indexOf('### canonical 输出模板'), zh.indexOf('### 写入与读取兼容边界'));
    const fence = /````markdown\n([\s\S]*?)\n````/.exec(tplSection);
    expect(fence).not.toBeNull();
    const fenceHeadings = fence![1].split('\n').filter(l => /^#{1,6} /.test(l));
    expect(fenceHeadings[0]).toBe('## 场景目标');
    expect(fenceHeadings.some(l => /^# /.test(l))).toBe(false);
    // ② Step 6 新小节
    const zhStep6 = zh.slice(zh.indexOf('#### 正文标题层级与新建整篇文档'));
    expect(zhStep6.length).toBeGreaterThan(0);
    for (const s of ['最多相差 3 级', '整体上提无效', '（新文件，整文件）', '不要再写与段标题同名的标题']) {
      expect(zhStep6, s).toContain(s);
    }
    // ③ 英文技能同一规则
    const enSection = en.slice(en.indexOf('#### Body heading levels and new whole documents'));
    expect(en.indexOf('#### Body heading levels and new whole documents')).toBeGreaterThan(-1);
    for (const s of [CODE, 'at most 3 levels', '（新文件，整文件）']) expect(enSection, s).toContain(s);
  });

  it('ST-S35-41: 真实 CLI 复现 #35，改用整文件封装后合并', () => {
    const f = fixtureWith({ [NEW_DELTA]: ISSUE35_DELTA });
    const l1 = lintJson(f);
    expect(l1.status, l1.stderr).toBe(2);
    expect(byCode(JSON.parse(l1.stdout).data.violations, CODE)).toHaveLength(1);
    const m1 = mergeJson(f);
    expect(m1.status, m1.stdout + m1.stderr).toBe(1);
    expect(m1.stderr).toContain('MERGE_ADMISSION_REJECTED');
    expect(existsSync(join(f.root, ...NEW_TARGET.split('/')))).toBe(false);
    expect(specMerged(f)).toBe(false);
    // ③ 改为整文件封装
    writeAt(f.proposalDir, NEW_DELTA, WHOLE_FILE_DELTA);
    const l2 = lintJson(f);
    expect(l2.status, l2.stdout + l2.stderr).toBe(0);
    expect(JSON.parse(l2.stdout).data.pass).toBe(true);
    const m2 = cli(f, ['merge', SLUG]);
    expect(m2.status, m2.stdout + m2.stderr).toBe(0);
    expect(readTarget(f, NEW_TARGET)).toBe(ISSUE35_BODY);
  });

  it('ST-S35-42: 按修正后的 S39 模板以两种写法新建场景文档', () => {
    const zh = readFileSync(join(REPO, 'skills', 'change-writer', 'SKILL.md'), 'utf8');
    const tplSection = zh.slice(zh.indexOf('### canonical 输出模板'), zh.indexOf('### 写入与读取兼容边界'));
    const template = /````markdown\n([\s\S]*?)\n````/.exec(tplSection)![1];
    const body = template
      .replace(/<[^>\n]+>/g, '示例内容')
      .replace(/EX-1\.1/g, 'EX-50.1')
      .replace(/SXX-AC-XX/g, 'S50-AC-01')
      .replace(/UT-SXX-XX/g, 'UT-S50-01')
      .replace(/ST-SXX-XX/g, 'ST-S50-01') + '\n';
    expect(body).not.toMatch(/SXX|<[^>]+>/);

    // ① 章节写法
    const a = fixtureWith({ [SCENE_DELTA]: `## ADDED — S50：示例场景\n\n${body}` });
    const la = lintJson(a);
    expect(la.status, la.stdout + la.stderr).toBe(0);
    expect(JSON.parse(la.stdout).data.pass).toBe(true);
    const ma = cli(a, ['merge', SLUG]);
    expect(ma.status, ma.stdout + ma.stderr).toBe(0);
    const docA = readTarget(a, SCENE_TARGET).split('\n');
    expect(docA.filter(l => /S50：示例场景/.test(l) && /^#{1,6} /.test(l))).toEqual(['## S50：示例场景']);
    expect(docA).toContain('### 场景目标');
    expect(docA.some(l => /^#### EX-50\.1：/.test(l))).toBe(true);

    // ② 整文件写法（delta-r1 F2）
    const payload = `# S50：示例场景\n\n${body}`;
    const b = fixtureWith({ [SCENE_DELTA]: `## ADDED — ${SCENE_TARGET}（新文件，整文件）\n${payload}` });
    const lb = lintJson(b);
    expect(lb.status, lb.stdout + lb.stderr).toBe(0);
    expect(JSON.parse(lb.stdout).data.pass).toBe(true);
    const mb = cli(b, ['merge', SLUG]);
    expect(mb.status, mb.stdout + mb.stderr).toBe(0);
    const docB = readTarget(b, SCENE_TARGET);
    expect(docB).toBe(payload);
    expect(docB.split('\n')).toContain('## 场景目标');
    expect(docB.split('\n').some(l => /^### EX-50\.1：/.test(l))).toBe(true);
  });
});

