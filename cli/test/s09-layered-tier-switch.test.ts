/**
 * S09 分层验收开关的档位参数（layered-lite-tier，切片 2）：开关命令的写入与自检、生成指令。
 *
 * 覆盖 UT-S09-535～UT-S09-541，对应场景「S09 分层验收开关的档位参数（layered-lite-tier）」Step 5～11、EX-9.59～EX-9.65，
 * 功能规格 §2.113.1、§2.113.6、§2.118.6、§2.118.10，spec/agents-md.md「分层验收开关的生成指令：简易档（layered-lite-tier）」。
 * 命令用例在一次性目录的夹具 LP 中执行构建后的 cli/dist/index.js（夹具建立后已执行一次 sync）；
 * 生成指令用例执行真实的 init / sync，逐字比对以 spec/agents-md.md 中的文案为基准。
 * UT-S09-541 的基准是用 0.16.36 的 CLI 在同样的 launched / zh 项目中生成的 AGENTS.md 与 CLAUDE.md（test/golden/）；
 * 比较前另去掉 0.16.43 新增的「合并之后改规格」一条（flow-marker-timestamps C07，基准不改）与 0.16.50 新增的
 * 「外部环境定义」硬红线一条（external-env-definition，基准不改）。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S09）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTempRoot } from './helpers.js';
import { mainPathSection, table } from './golden/s13-layered-fixture.mjs';
import { CLI, JSON_FMT, S01, cli, createLp, mark, put, readConfig } from './layered-switch-fixture.js';

vi.setConfig({ testTimeout: 300_000 });

const HERE = dirname(fileURLToPath(import.meta.url));
const SPEC = readFileSync(resolve(HERE, '../../spec/agents-md.md'), 'utf-8');
type Locale = 'zh' | 'en';

const roots: string[] = [];
const cleanups: Array<() => void> = [];
afterEach(() => {
  while (roots.length) rmSync(roots.pop()!, { recursive: true, force: true });
  while (cleanups.length) cleanups.pop()!();
});
function lp(opts: Parameters<typeof createLp>[0] = {}): string {
  const root = createLp(opts);
  roots.push(root);
  return root;
}
const sw = (root: string, sub: string, ...flags: string[]) => cli(root, ['layered', sub, ...flags, ...JSON_FMT]);
const layeredOf = (root: string): Record<string, any> | undefined => readConfig(root).verify?.layered;

describe('S09 分层验收开关的档位参数 — 写入规则', () => {
  it('UT-S09-535: 开启简易档：写入与输出；--proposal-only 不再写入（layered-two-tier-scope 修改）', () => {
    // ① 开启简易档
    const root = lp();
    const before = readConfig(root);
    const r = sw(root, 'enable', '--lite');
    expect(r.status, r.stderr).toBe(0);
    expect(r.data).toMatchObject({
      enabled: true, changed: true, tier: 'lite', proposal_only: false,
      previous_enabled: null, previous_tier: null, previous_proposal_only: null,
    });
    expect(r.data.hints).toContain('runner_must_select_files');
    const raw = readFileSync(join(root, 'logos/logos.config.json'), 'utf8');
    const after = JSON.parse(raw);
    expect(after.verify.layered).toEqual({ enabled: true, tier: 'lite' });
    // 其他键的顺序与取值不变：顶层键顺序相同，verify 内既有键在前、新建的 layered 在末尾
    expect(Object.keys(after)).toEqual(Object.keys(before));
    expect(Object.keys(after.verify)).toEqual([...Object.keys(before.verify), 'layered']);
    expect(after.zzz_marker).toBe('keep');
    expect(after.verify.result_path).toBe(before.verify.result_path);
    expect(raw).toBe(`${JSON.stringify(after, null, 2)}\n`);

    // ② 带已删除的 --proposal-only：用法错误，stdout 为空、stderr 说明已删除，配置不变
    const other = lp();
    const otherBefore = mark(other);
    const removed = sw(other, 'enable', '--lite', '--proposal-only');
    expect(removed.status).toBe(1);
    expect(removed.stdout).toBe('');
    expect(removed.stderr).toContain('--proposal-only');
    expect(removed.stderr).toContain('已删除');
    expect(mark(other)).toEqual(otherBefore);
  });

  it('UT-S09-536: 只改档位、写回完整档、不创建档位键、已是目标时零写入（layered-two-tier-scope 修改）', () => {
    // ① 已开启完整档 → 简易档
    const a = lp({ layered: { enabled: true } });
    const ra = sw(a, 'enable', '--lite');
    expect(ra.status, ra.stderr).toBe(0);
    expect(ra.data).toMatchObject({ changed: true, previous_enabled: true, previous_tier: null, tier: 'lite' });
    expect(ra.data.hints).toContain('runner_must_select_files');
    expect(layeredOf(a)).toEqual({ enabled: true, tier: 'lite' });

    // ② 只跑本提案用例 → 不带参数：tier 写回 full，proposal_only 键被移除
    const b = lp({ layered: { enabled: true, tier: 'lite', proposal_only: true } });
    const rb = sw(b, 'enable');
    expect(rb.status, rb.stderr).toBe(0);
    expect(rb.data).toMatchObject({ changed: true, previous_tier: 'lite', previous_proposal_only: true, tier: 'full', proposal_only: false });
    expect(layeredOf(b)).toEqual({ enabled: true, tier: 'full' });
    expect(Object.prototype.hasOwnProperty.call(layeredOf(b), 'proposal_only')).toBe(false);

    // ③ 带已删除的 --proposal-only：用法错误，配置文件字节不变（layered-two-tier-scope）
    const c = lp({ layered: { enabled: true, tier: 'lite' } });
    const cBefore = mark(c);
    const rc = sw(c, 'enable', '--lite', '--proposal-only');
    expect(rc.status).toBe(1);
    expect(rc.stdout).toBe('');
    expect(rc.stderr).toContain('--proposal-only');
    expect(mark(c)).toEqual(cBefore);

    // ④ 没有 verify.layered 的项目执行不带参数的 enable：只有 enabled，没有 tier 键
    const d = lp();
    const rd = sw(d, 'enable');
    expect(rd.status, rd.stderr).toBe(0);
    expect(rd.data).toMatchObject({ changed: true, tier: 'full', proposal_only: false });
    expect(layeredOf(d)).toEqual({ enabled: true });

    // ⑤ 已是目标：两次都零写入
    const e = lp({ layered: { enabled: true, tier: 'lite' } });
    const before = mark(e);
    for (let i = 0; i < 2; i += 1) {
      const re = sw(e, 'enable', '--lite');
      expect(re.status, re.stderr).toBe(0);
      expect(re.data.changed).toBe(false);
      expect(re.data.hints).not.toContain('runner_must_select_files');
      expect(mark(e)).toEqual(before);
    }
  });

  it('UT-S09-537: 参数用法错误', () => {
    const root = lp({ layered: { enabled: true, tier: 'lite' } });
    const before = mark(root);
    const commands = [
      ['layered', 'enable', '--proposal-only'],
      ['layered', 'disable', '--lite'],
      ['layered', 'status', '--proposal-only'],
      ['layered', 'enable', '--lite', '--unknown'],
    ];
    for (const args of commands) {
      const r = cli(root, args);
      const name = args.join(' ');
      expect(r.status, name).toBe(1);
      expect(r.stdout, name).toBe('');
      expect(r.stderr, name).toContain('openlogos layered enable [--lite]');
      expect(mark(root), name).toEqual(before);
    }
  });

  it('UT-S09-538: 关闭保留档位，之后不带参数的开启写回完整档（layered-two-tier-scope 修改）', () => {
    const root = lp({ layered: { enabled: true, tier: 'lite', proposal_only: true } });
    const off = sw(root, 'disable');
    expect(off.status, off.stderr).toBe(0);
    expect(off.data).toMatchObject({ enabled: false, changed: true, tier: 'lite', proposal_only: false });
    expect(off.data.previous_tier).toBeUndefined();
    // disable 不动其他键：残留的 proposal_only 原样保留
    expect(layeredOf(root)).toEqual({ enabled: false, tier: 'lite', proposal_only: true });

    const st = sw(root, 'status');
    expect(st.status, st.stderr).toBe(0);
    expect(st.data.config).toMatchObject({ enabled: false, tier: 'lite', proposal_only: false });
    expect(st.data.warnings.map((w: any) => w.code)).toContain('layered_proposal_only_ignored');

    const on = sw(root, 'enable');
    expect(on.status, on.stderr).toBe(0);
    expect(on.data).toMatchObject({ enabled: true, changed: true, tier: 'full', proposal_only: false, previous_tier: 'lite' });
    expect(layeredOf(root)).toEqual({ enabled: true, tier: 'full' });
  });

  it('UT-S09-539: 开启前自检：主链路两项在两个档位下都是阻塞项（layered-two-tier-scope 修改）', () => {
    const arms: Array<[string, Parameters<typeof createLp>[0], (root: string) => void, string]> = [
      ['甲：超限', { layered: { main_path_max: 1 } },
        root => put(root, S01, table(['UT-S01-01', 'UT-S01-02']) + mainPathSection(['UT-S01-01', 'UT-S01-02'])), 'main_path_over_limit'],
      ['乙：结构问题', {},
        root => put(root, S01, table(['UT-S01-01', 'UT-S01-02']) + mainPathSection(['UT-S01-01', 'UT-S01-99'])), 'main_path_invalid'],
    ];
    for (const [name, opts, breakMainPath, code] of arms) {
      const root = lp(opts);
      breakMainPath(root);
      const itemOf = (items: any[]) => items.filter((i: any) => i.code === code);
      const before = mark(root);

      // ①③ 两个档位的开启都被拒绝，配置不变
      for (const flags of [['--lite'], []]) {
        const r = sw(root, 'enable', ...flags);
        const label = `${name} enable ${flags.join(' ')}`;
        expect(r.status, label).toBe(1);
        expect(r.error.code, label).toBe('LAYERED_NOT_READY');
        expect(itemOf(r.error.details.blockers), label).toHaveLength(1);
        expect(itemOf(r.error.details.blockers)[0].severity, label).toBe('blocker');
        if (code === 'main_path_invalid') {
          expect(itemOf(r.error.details.blockers)[0], label).toMatchObject({ file: S01, problem: 'undefined_id' });
          expect(itemOf(r.error.details.blockers)[0].line, label).toBeGreaterThan(0);
        }
        expect(mark(root), label).toEqual(before);
      }

      // ② status：阻塞项，ready 为 false
      const s1 = sw(root, 'status');
      expect(s1.data.readiness.ready, name).toBe(false);
      expect(itemOf(s1.data.readiness.items).map((i: any) => i.severity), name).toEqual(['blocker']);

      // ④ 同一问题、配置残留 proposal_only：仍为阻塞项（不再降为提示）
      const legacy = lp({ layered: { ...((opts.layered as object) ?? {}), enabled: false, tier: 'lite', proposal_only: true } });
      breakMainPath(legacy);
      const s2 = sw(legacy, 'status');
      expect(s2.data.readiness.ready, name).toBe(false);
      expect(itemOf(s2.data.readiness.items).map((i: any) => i.severity), name).toEqual(['blocker']);
    }
  });

  it('UT-S09-550: --proposal-only 的用法错误写明已删除', () => {
    const root = lp({ layered: { enabled: true, tier: 'lite' } });
    const before = mark(root);
    for (const args of [
      ['layered', 'enable', '--lite', '--proposal-only', '--format', 'json'],
      ['layered', 'enable', '--proposal-only', '--lite'],
      ['layered', 'disable', '--proposal-only'],
    ]) {
      const r = cli(root, args);
      const name = args.join(' ');
      expect(r.status, name).toBe(1);
      // 沿用既有参数解析错误契约：stdout 为空（带 --format json 时同样没有信封），stderr 写说明与用法
      expect(r.stdout, name).toBe('');
      expect(r.stderr, name).toContain('--proposal-only');
      expect(r.stderr, name).toContain('已删除');
      expect(r.stderr, name).toContain('--lite');
      expect(r.stderr, name).toContain('openlogos layered enable [--lite]');
      expect(mark(root), name).toEqual(before);
    }
    // 评审 code-r1 F5：与全局 --help / --version 同时出现时，已删除的参数仍按用法错误处理（不被全局帮助或版本掩盖）
    for (const args of [
      ['layered', 'status', '--proposal-only', '--help'],
      ['layered', 'enable', '--lite', '--proposal-only', '-h'],
      ['layered', 'status', '--proposal-only', '--version'],
      ['layered', '--version', 'enable', '--proposal-only'],
    ]) {
      const r = cli(root, args);
      const name = args.join(' ');
      expect(r.status, name).toBe(1);
      expect(r.stdout, name).toBe('');
      expect(r.stderr, name).toContain('--proposal-only');
      expect(r.stderr, name).toContain('已删除');
      expect(mark(root), name).toEqual(before);
    }
    // 单独请求帮助与版本时照常
    const help = cli(root, ['layered', '--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toContain('layered <sub>');
    const version = cli(root, ['layered', 'status', '--version']);
    expect(version.status).toBe(0);
    expect(version.stdout.trim()).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('UT-S09-551: 开启简易档时清除残留的 proposal_only', () => {
    const root = lp({ layered: { enabled: true, tier: 'lite', proposal_only: true } });
    const before = readConfig(root);
    const r = sw(root, 'enable', '--lite');
    expect(r.status, r.stderr).toBe(0);
    expect(r.data).toMatchObject({ changed: true, tier: 'lite', proposal_only: false, previous_proposal_only: true });
    const after = readConfig(root);
    expect(after.verify.layered).toEqual({ enabled: true, tier: 'lite' });
    expect(Object.keys(after)).toEqual(Object.keys(before));
    expect(Object.keys(after.verify)).toEqual(Object.keys(before.verify));
    expect(after.zzz_marker).toBe('keep');
  });

  it('UT-S09-552: layered status 对残留的 proposal_only 给出警告', () => {
    const arms: Array<[Record<string, unknown>, 'lite' | 'full']> = [
      [{ enabled: true, tier: 'lite', proposal_only: true }, 'lite'],
      [{ enabled: true, proposal_only: 'yes' }, 'full'],
    ];
    for (const [layered, tier] of arms) {
      const root = lp({ layered });
      const st = sw(root, 'status');
      const name = JSON.stringify(layered);
      expect(st.status, `${name}\n${st.stderr}`).toBe(0);
      expect(st.data.config.proposal_only, name).toBe(false);
      expect(st.data.warnings, name).toContainEqual({ code: 'layered_proposal_only_ignored', ids: [], tier });
      expect(st.data.config.invalid_fields, name).not.toContain('verify.layered.proposal_only');
    }
  });
});

// ───────────────────────────── 生成指令 ─────────────────────────────

function specParagraph(heading: string, locale: Locale): string {
  const at = SPEC.indexOf(heading);
  expect(at, heading).toBeGreaterThan(-1);
  const section = SPEC.slice(at);
  const after = section.slice(section.indexOf(locale === 'zh' ? 'zh 文案（逐字' : 'en 文案（逐字'));
  const start = after.indexOf('```markdown') + '```markdown'.length;
  return after.slice(start, after.indexOf('```', start)).trim();
}
const basePara = (locale: Locale) => specParagraph('## 分层验收开关的生成指令（layered-status-enable）', locale);
const litePara = (locale: Locale) => specParagraph('## 分层验收开关的生成指令：简易档（layered-lite-tier）', locale);
const count = (text: string, needle: string): number => text.split(needle).length - 1;
/**
 * 0.16.43（merged-target-protection）在「行为约束」新增的「合并之后改规格」一条（flow-marker-timestamps C07）。
 * 定位方式与 cli/src/commands/init.ts 的生成内容一致：一整行列表项，以（可加粗的）规则名开头；中英文同一方式。
 */
const MERGED_RULE_LINE: Record<Locale, RegExp> = {
  zh: /\n- (?:\*\*)?合并之后改规格(?:\*\*)?：[^\n]*/g,
  en: /\n- (?:\*\*)?Changing specs after merge(?:\*\*)?:[^\n]*/g,
};
/**
 * bundle-assets-and-decision-sync（§2.127.2）：变更流程第 5 步补充了「按规格提交清单强制入库」的说明。
 * 与 0.16.36 基准比较前还原为旧措辞；新措辞恰好出现一次，不在场时让比较失败。
 */
const STEP5_ADDITION_ZH = '：按 `openlogos merge` 给出的规格提交清单强制入库（`git add -f -- <清单>`，被 `.gitignore` 排除的新规格也要入库），不执行无路径参数的 `git add -u` / `git add .`';
function withOldStep5(text: string, where: string): string {
  expect(text.split(STEP5_ADDITION_ZH).length - 1, `${where} 第 5 步恰含一次规格提交清单说明`).toBe(1);
  return text.replace(STEP5_ADDITION_ZH, '');
}

/**
 * 0.16.50（external-env-definition）在「两档授权语义」硬红线列表末尾新增的「外部环境定义」一条（spec/agents-md.md
 * 「两档授权语义的『外部环境定义』硬红线条目」）。基准不改，比较前去掉恰好一条。
 */
const EXTERNAL_ENV_RED_LINE = /\n- \*\*硬红线（任何模式、含 `--auto` 都不放行）\*\*：外部环境定义只能由派发部署任务的执行机[^\n]*/g;

/** 去掉恰好一条「外部环境定义」硬红线（连同其前的换行）；不在场或重复时让比较失败而不是静默通过。 */
function withoutExternalEnvRedLine(text: string, where: string): string {
  const hits = text.match(EXTERNAL_ENV_RED_LINE) ?? [];
  expect(hits.length, `${where} 恰含一条「外部环境定义」硬红线`).toBe(1);
  return text.replace(EXTERNAL_ENV_RED_LINE, '');
}

/** 去掉恰好一条「合并之后改规格」规则行（连同其前的换行）；不在场或重复时让比较失败而不是静默通过。 */
function withoutMergedRule(text: string, locale: Locale, where: string): string {
  const hits = text.match(MERGED_RULE_LINE[locale]) ?? [];
  expect(hits.length, `${where} 恰含一条「合并之后改规格」`).toBe(1);
  return text.replace(MERGED_RULE_LINE[locale], '');
}

function run(root: string, args: string[], env: NodeJS.ProcessEnv = process.env) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd: root, encoding: 'utf-8', env });
}
/** 一次性项目：init 后按生命周期改写 yaml，再 sync。 */
function project(locale: Locale, lifecycle: 'initial' | 'launched' | 'mixed'): { root: string; env: NodeJS.ProcessEnv } {
  const tmp = makeTempRoot();
  cleanups.push(tmp.cleanup);
  const home = makeTempRoot();
  cleanups.push(home.cleanup);
  const env = { ...process.env, OPENLOGOS_CODEX_PERSONAL_HOME: home.root };
  const init = run(tmp.root, ['init', 'p', '--locale', locale, '--ai-tool', 'claude-code'], env);
  expect(init.status, `${init.stdout}\n${init.stderr}`).toBe(0);
  if (lifecycle !== 'initial') {
    const yamlPath = join(tmp.root, 'logos/logos-project.yaml');
    let yaml = readFileSync(yamlPath, 'utf-8').replace(/lifecycle:\s*\S+/, 'lifecycle: launched');
    if (lifecycle === 'mixed') yaml = yaml.replace(/(modules:\n)/, '$1  - id: extra\n    name: Extra\n    lifecycle: initial\n');
    writeFileSync(yamlPath, yaml);
  }
  const sync = run(tmp.root, ['sync'], env);
  expect(sync.status, `${sync.stdout}\n${sync.stderr}`).toBe(0);
  return { root: tmp.root, env };
}
function instructionFiles(root: string): Array<[string, string]> {
  return ['AGENTS.md', 'CLAUDE.md'].filter(file => existsSync(join(root, file))).map(file => [file, readFileSync(join(root, file), 'utf-8')]);
}

describe('S09 分层验收开关的档位参数 — 生成指令', () => {
  it('UT-S09-540: 生成指令含简易档一段，三种生命周期视图、中英文都有（layered-two-tier-scope 修改）', () => {
    for (const lifecycle of ['initial', 'launched', 'mixed'] as const) {
      for (const locale of ['zh', 'en'] as const) {
        const label = `${lifecycle} ${locale}`;
        const { root } = project(locale, lifecycle);
        const files = instructionFiles(root);
        expect(files.map(([file]) => file), label).toEqual(['AGENTS.md', 'CLAUDE.md']);
        const base = basePara(locale);
        const lite = litePara(locale);
        expect(lite.length, label).toBeGreaterThan(100);
        for (const needle of ['openlogos layered enable --lite', 'plan.eligible_test_ids', 'openlogos verify --release']) {
          expect(lite, `${label} ${needle}`).toContain(needle);
        }
        // layered-two-tier-scope：只有两档，不再出现 --proposal-only
        expect(lite, label).not.toContain('--proposal-only');
        for (const [file, text] of files) {
          const where = `${label} ${file}`;
          expect(count(text, lite), `${where} 恰好一次`).toBe(1);
          expect(count(text, base), `${where} 既有段落恰好一次`).toBe(1);
          // 紧跟既有的分层验收开关一段，之间只有一个空行
          expect(text, where).toContain(`${base}\n\n${lite}`);
          // 位于「openlogos CLI 规则」一节末尾
          const heading = locale === 'zh' ? '## ⚠️ openlogos CLI 规则' : '## ⚠️ openlogos CLI Rule';
          const sectionAt = text.indexOf(heading);
          expect(sectionAt, where).toBeGreaterThan(-1);
          const nextSection = text.indexOf('\n## ', sectionAt + heading.length);
          const section = text.slice(sectionAt, nextSection === -1 ? undefined : nextSection);
          expect(section.trimEnd().endsWith(lite), `${where} 位于该节末尾`).toBe(true);
        }
      }
    }
  }, 600_000);

  it('UT-S09-541: 既有段落与其余文字不变，重复 sync 零变化', () => {
    const { root, env } = project('zh', 'launched');
    const lite = litePara('zh');
    const once = Object.fromEntries(instructionFiles(root));
    for (const file of ['AGENTS.md', 'CLAUDE.md']) {
      // ① 与 0.16.36 生成的基准相比：去掉 0.16.43 新增的「合并之后改规格」一条后（flow-marker-timestamps C07，
      //    基准文件不改），差异恰为新增的简易档一段及其前的一个空行
      const golden = readFileSync(resolve(HERE, `golden/s09-instructions-0.16.36-launched-zh.${file}`), 'utf-8');
      expect(golden, file).toContain(basePara('zh'));
      expect(golden, file).not.toContain('--lite');
      expect(golden.match(MERGED_RULE_LINE.zh), `${file} 基准不含新规则`).toBeNull();
      expect(withOldStep5(withoutMergedRule(withoutExternalEnvRedLine(once[file], file), 'zh', file), file).replace(`\n\n${lite}`, ''), file).toBe(golden);
      expect(once[file], file).toContain(basePara('zh'));
    }
    // ② 重复 sync 零变化
    for (let i = 0; i < 2; i += 1) expect(run(root, ['sync'], env).status).toBe(0);
    for (const [file, text] of instructionFiles(root)) expect(text, file).toBe(once[file]);
  }, 300_000);
});
