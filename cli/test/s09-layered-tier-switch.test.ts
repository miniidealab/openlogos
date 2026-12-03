/**
 * S09 分层验收开关的档位参数（layered-lite-tier，切片 2）：开关命令的写入与自检、生成指令。
 *
 * 覆盖 UT-S09-535～UT-S09-541，对应场景「S09 分层验收开关的档位参数（layered-lite-tier）」Step 5～11、EX-9.59～EX-9.65，
 * 功能规格 §2.113.1、§2.113.6、§2.118.6、§2.118.10，spec/agents-md.md「分层验收开关的生成指令：简易档（layered-lite-tier）」。
 * 命令用例在一次性目录的夹具 LP 中执行构建后的 cli/dist/index.js（夹具建立后已执行一次 sync）；
 * 生成指令用例执行真实的 init / sync，逐字比对以 spec/agents-md.md 中的文案为基准。
 * UT-S09-541 的基准是用 0.16.36 的 CLI 在同样的 launched / zh 项目中生成的 AGENTS.md 与 CLAUDE.md（test/golden/）。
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
  it('UT-S09-535: 开启简易档与只跑本提案用例：写入与输出', () => {
    const arms: Array<[string[], boolean, Record<string, unknown>]> = [
      [['--lite'], false, { enabled: true, tier: 'lite' }],
      [['--lite', '--proposal-only'], true, { enabled: true, tier: 'lite', proposal_only: true }],
    ];
    for (const [flags, proposalOnly, expected] of arms) {
      const root = lp();
      const before = readConfig(root);
      const r = sw(root, 'enable', ...flags);
      const name = flags.join(' ');
      expect(r.status, `${name}\n${r.stderr}`).toBe(0);
      expect(r.data, name).toMatchObject({
        enabled: true, changed: true, tier: 'lite', proposal_only: proposalOnly,
        previous_enabled: null, previous_tier: null, previous_proposal_only: null,
      });
      expect(r.data.hints, name).toContain('runner_must_select_files');
      const raw = readFileSync(join(root, 'logos/logos.config.json'), 'utf8');
      const after = JSON.parse(raw);
      expect(after.verify.layered, name).toEqual(expected);
      // 其他键的顺序与取值不变：顶层键顺序相同，verify 内既有键在前、新建的 layered 在末尾
      expect(Object.keys(after), name).toEqual(Object.keys(before));
      expect(Object.keys(after.verify), name).toEqual([...Object.keys(before.verify), 'layered']);
      expect(after.zzz_marker, name).toBe('keep');
      expect(after.verify.result_path, name).toBe(before.verify.result_path);
      expect(raw, name).toBe(`${JSON.stringify(after, null, 2)}\n`);
    }
  });

  it('UT-S09-536: 只改档位、写回完整档、不创建档位键、已是目标时零写入', () => {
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

    // ③ 简易档 → 只跑本提案用例
    const c = lp({ layered: { enabled: true, tier: 'lite' } });
    const rc = sw(c, 'enable', '--lite', '--proposal-only');
    expect(rc.status, rc.stderr).toBe(0);
    expect(rc.data).toMatchObject({ changed: true, tier: 'lite', proposal_only: true, previous_proposal_only: null });
    expect(layeredOf(c)).toEqual({ enabled: true, tier: 'lite', proposal_only: true });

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
      expect(r.stderr, name).toContain('openlogos layered enable [--lite [--proposal-only]]');
      expect(mark(root), name).toEqual(before);
    }
  });

  it('UT-S09-538: 关闭保留档位，之后不带参数的开启写回完整档', () => {
    const root = lp({ layered: { enabled: true, tier: 'lite', proposal_only: true } });
    const off = sw(root, 'disable');
    expect(off.status, off.stderr).toBe(0);
    expect(off.data).toMatchObject({ enabled: false, changed: true, tier: 'lite', proposal_only: true });
    expect(off.data.previous_tier).toBeUndefined();
    expect(layeredOf(root)).toEqual({ enabled: false, tier: 'lite', proposal_only: true });

    const st = sw(root, 'status');
    expect(st.status, st.stderr).toBe(0);
    expect(st.data.config).toMatchObject({ enabled: false, tier: 'lite', proposal_only: true });

    const on = sw(root, 'enable');
    expect(on.status, on.stderr).toBe(0);
    expect(on.data).toMatchObject({ enabled: true, changed: true, tier: 'full', proposal_only: false, previous_tier: 'lite' });
    expect(layeredOf(root)).toEqual({ enabled: true, tier: 'full' });
  });

  it('UT-S09-539: 开启前自检按目标档位判断主链路两项', () => {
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

      // ① 目标为只跑本提案用例：开启成功，主链路问题列为提示
      const po = sw(root, 'enable', '--lite', '--proposal-only');
      expect(po.status, `${name}\n${po.stderr}`).toBe(0);
      expect(po.data.changed, name).toBe(true);
      expect(itemOf(po.data.notices), name).toHaveLength(1);
      expect(itemOf(po.data.notices)[0].severity, name).toBe('notice');
      if (code === 'main_path_invalid') {
        expect(itemOf(po.data.notices)[0], name).toMatchObject({ file: S01, problem: 'undefined_id' });
        expect(itemOf(po.data.notices)[0].line, name).toBeGreaterThan(0);
      }
      expect(po.data.hints, name).not.toContain('main_path_empty');
      expect(layeredOf(root), name).toMatchObject({ enabled: true, tier: 'lite', proposal_only: true });

      // ② status 按实际档位：提示，ready 为 true
      const s1 = sw(root, 'status');
      expect(s1.data.readiness.ready, name).toBe(true);
      expect(itemOf(s1.data.readiness.items).map((i: any) => i.severity), name).toEqual(['notice']);

      // ③④ 改回带主链路的档位：拒绝，配置不变
      const before = mark(root);
      for (const flags of [['--lite'], []]) {
        const r = sw(root, 'enable', ...flags);
        const label = `${name} enable ${flags.join(' ')}`;
        expect(r.status, label).toBe(1);
        expect(r.error.code, label).toBe('LAYERED_NOT_READY');
        expect(itemOf(r.error.details.blockers), label).toHaveLength(1);
        expect(itemOf(r.error.details.blockers)[0].severity, label).toBe('blocker');
        expect(mark(root), label).toEqual(before);
      }

      // ⑤ 仍为只跑本提案用例：与 ② 相同
      const s2 = sw(root, 'status');
      expect(s2.data.readiness.ready, name).toBe(true);
      expect(itemOf(s2.data.readiness.items).map((i: any) => i.severity), name).toEqual(['notice']);
      expect(s2.data.config, name).toMatchObject({ tier: 'lite', proposal_only: true });

      // ⑥ 同一问题、配置为未开启的完整档：阻塞项
      const off = lp({ layered: { enabled: false, ...((opts.layered as object) ?? {}) } });
      breakMainPath(off);
      const s3 = sw(off, 'status');
      expect(s3.data.readiness.ready, name).toBe(false);
      expect(itemOf(s3.data.readiness.items).map((i: any) => i.severity), name).toEqual(['blocker']);
    }
  });
});

// ───────────────────────────── 生成指令 ─────────────────────────────

function specParagraph(heading: string, locale: Locale): string {
  const at = SPEC.indexOf(heading);
  expect(at, heading).toBeGreaterThan(-1);
  const section = SPEC.slice(at);
  const after = section.slice(section.indexOf(locale === 'zh' ? 'zh 文案（逐字）' : 'en 文案（逐字）'));
  const start = after.indexOf('```markdown') + '```markdown'.length;
  return after.slice(start, after.indexOf('```', start)).trim();
}
const basePara = (locale: Locale) => specParagraph('## 分层验收开关的生成指令（layered-status-enable）', locale);
const litePara = (locale: Locale) => specParagraph('## 分层验收开关的生成指令：简易档（layered-lite-tier）', locale);
const count = (text: string, needle: string): number => text.split(needle).length - 1;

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
  it('UT-S09-540: 生成指令含简易档一段，三种生命周期视图、中英文都有', () => {
    for (const lifecycle of ['initial', 'launched', 'mixed'] as const) {
      for (const locale of ['zh', 'en'] as const) {
        const label = `${lifecycle} ${locale}`;
        const { root } = project(locale, lifecycle);
        const files = instructionFiles(root);
        expect(files.map(([file]) => file), label).toEqual(['AGENTS.md', 'CLAUDE.md']);
        const base = basePara(locale);
        const lite = litePara(locale);
        expect(lite.length, label).toBeGreaterThan(100);
        for (const needle of ['openlogos layered enable --lite', '--proposal-only', 'plan.eligible_test_ids', 'openlogos verify --release']) {
          expect(lite, `${label} ${needle}`).toContain(needle);
        }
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
      // ① 与 0.16.36 生成的基准相比，差异恰为新增的简易档一段及其前的一个空行
      const golden = readFileSync(resolve(HERE, `golden/s09-instructions-0.16.36-launched-zh.${file}`), 'utf-8');
      expect(golden, file).toContain(basePara('zh'));
      expect(golden, file).not.toContain('--lite');
      expect(once[file].replace(`\n\n${lite}`, ''), file).toBe(golden);
      expect(once[file], file).toContain(basePara('zh'));
    }
    // ② 重复 sync 零变化
    for (let i = 0; i < 2; i += 1) expect(run(root, ['sync'], env).status).toBe(0);
    for (const [file, text] of instructionFiles(root)) expect(text, file).toBe(once[file]);
  }, 300_000);
});
