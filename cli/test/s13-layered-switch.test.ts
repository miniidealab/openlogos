/**
 * S13 分层验收的开启与自检（layered-status-enable，切片 2）：开关命令 `openlogos layered enable / disable` 的单元测试。
 * 覆盖 UT-S13-347～356、364～369
 * （与 logos/resources/test/core-S13-test-cases.md「S13 分层验收的开启与自检测试（layered-status-enable）」对齐；
 * 功能规格 §2.113.3、§2.113.6、§2.113.7、§2.113.8A、§2.113.10，spec/cli-json-output.md「`openlogos layered` 命令组」）。
 *
 * 全部用例直接执行构建后的 cli/dist/index.js，不经 guard；夹具 LP 建在一次性目录，建立后执行一次 sync。
 * 「字节不变」读配置文件的 SHA-256，「零写入」另核对修改时间。原因代码、字段路径与数组内容为精确比较；
 * `detail` 与提示文字不作断言（UT-S13-366 专门核对文本措辞）。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S13）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import YAML from 'yaml';
import { mainPathSection, table } from './golden/s13-layered-fixture.mjs';
import {
  CONFIG, HISTORY_DIR, L, S01, SYNC_STAMP,
  blockersOf, cleanEnv, cli, createLp, layered, mark, openProposalOnLp, put, read, readConfig, record, sevenFields,
  syncProject, writeConfig, writeHistory, type LpOptions,
} from './layered-switch-fixture.js';
import { itOnPlatform } from './platform-skip.js';

vi.setConfig({ testTimeout: 240_000 });

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    try { chmodSync(join(dir, 'logos'), 0o755); } catch { /* 目录不存在或已恢复 */ }
    rmSync(dir, { recursive: true, force: true });
  }
});
function lp(opts: LpOptions = {}): string {
  const root = createLp(opts);
  dirs.push(root);
  return root;
}
function tmp(prefix: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  dirs.push(dir);
  return dir;
}
const UNDEFINED_MAIN = table(['UT-S01-01', 'UT-S01-02']) + mainPathSection(['UT-S01-01', 'UT-S01-99']);
/** 把配置原文中的 `verify` 替换为给定取值（保持其余内容）。 */
function setVerify(root: string, value: unknown): void {
  const config = readConfig(root);
  config.verify = value;
  writeConfig(root, config);
}
function expectUnchanged(root: string, before: ReturnType<typeof mark>, label = ''): void {
  const after = mark(root);
  expect(after.sha, `${label} 字节`).toBe(before.sha);
  expect(after.mtimeMs, `${label} 修改时间`).toBe(before.mtimeMs);
}
/** 项目根与 logos/ 下没有残留的临时文件。 */
function expectNoTempFiles(root: string): void {
  for (const dir of [root, join(root, 'logos')]) {
    expect(readdirSync(dir).filter(name => name.includes('openlogos-tmp'))).toEqual([]);
  }
}

describe('S13 分层验收的开启与自检 — 就绪检查与 enable / disable 的拒绝', () => {
  it('UT-S13-347: 子字段取值非法列为提示，不构成阻塞', () => {
    const root = lp({ layered: { enabled: 'yes', main_path_max: 0, shared_paths: ['/abs'] } });
    const st = layered(root, 'status');
    // shared_paths 逐项校验（shared-path-declared-coverage）：不合法的条目被丢弃并指出条目位置，不回到缺省清单
    const fields = ['verify.layered.enabled', 'verify.layered.main_path_max', 'verify.layered.shared_paths[0]'];
    expect(st.data.config.invalid_fields).toEqual(fields);
    expect(st.data.config).toMatchObject({ enabled: false, main_path_max: 50, shared_paths: [], shared_paths_source: 'config', shared_path_coverage: [] });
    expect(st.data.readiness.ready).toBe(true);
    expect(st.data.readiness.items.map((i: any) => [i.severity, i.code, i.field])).toEqual(fields.map(f => ['notice', 'layered_field_invalid', f]));

    const en = layered(root, 'enable');
    expect(en.status, en.stderr).toBe(0);
    expect(en.data).toMatchObject({ enabled: true, changed: true, previous_enabled: null });
    const after = readConfig(root).verify.layered;
    expect(after).toEqual({ enabled: true, main_path_max: 0, shared_paths: ['/abs'] });
  });

  it('UT-S13-348: verify / verify.layered 类型错误：status 的阻塞项与 enable、disable 的拒绝一致', () => {
    const arms: Array<[string, (root: string) => void, string, string]> = [
      ['① verify 为字符串', root => setVerify(root, 'npm test'), 'verify_not_object', 'verify'],
      ['② verify 为数组', root => setVerify(root, []), 'verify_not_object', 'verify'],
      ['③ verify.layered 为字符串', root => setVerify(root, { ...readConfig(root).verify, layered: 'on' }), 'layered_not_object', 'verify.layered'],
    ];
    for (const [label, mutate, code, field] of arms) {
      const root = lp();
      mutate(root);
      const before = mark(root);
      const st = layered(root, 'status');
      expect(st.status, label).toBe(0);
      expect(st.data.readiness.ready, label).toBe(false);
      const blockers = blockersOf(st.data);
      expect(blockers.map((b: any) => [b.code, b.field]), label).toEqual([[code, field]]);
      expect(st.data.config, label).toMatchObject({ enabled: false, main_path_max: 50, shared_paths_source: 'default' });
      for (const sub of ['enable', 'disable']) {
        const run = layered(root, sub);
        expect(run.status, `${label} ${sub}`).toBe(1);
        expect(run.stdout.trim(), `${label} ${sub}`).toBe('');
        expect(run.error.code, `${label} ${sub}`).toBe('LAYERED_NOT_READY');
        expect(sevenFields(run.error.details.blockers), `${label} ${sub}`).toEqual(sevenFields(blockers));
      }
      expectUnchanged(root, before, label);
    }
  });

  it('UT-S13-349: 主链路小节写错或超限：status 列出，enable 以相同的项拒绝', () => {
    // ① 另列出未定义的编号与一条带 [manual] 的用例
    const a = lp();
    put(a, S01, `${['| ID | 描述 |', '|---|---|', '| UT-S01-01 | fixture |', '| UT-S01-02 | fixture |', '| UT-S01-03 [manual] | fixture |'].join('\n')}\n`
      + mainPathSection(['UT-S01-01', 'UT-S01-99', 'UT-S01-03']));
    // ② 主链路合法，上限为 1，小节列出两条
    const b = lp({ layered: { main_path_max: 1 } });
    put(b, S01, table(['UT-S01-01', 'UT-S01-02']) + mainPathSection(['UT-S01-01', 'UT-S01-02']));

    const sa = layered(a, 'status');
    expect(sa.data.main_path.problems.map((p: any) => p.code)).toEqual(['undefined_id', 'manual_case']);
    const ba = blockersOf(sa.data);
    expect(ba.map((x: any) => [x.code, x.problem, x.file])).toEqual([
      ['main_path_invalid', 'undefined_id', S01], ['main_path_invalid', 'manual_case', S01],
    ]);
    expect(ba[0].line).toBeLessThan(ba[1].line);
    expect(ba.map((x: any) => x.id)).toEqual(['UT-S01-99', 'UT-S01-03']);

    const sb = layered(b, 'status');
    const bb = blockersOf(sb.data);
    expect(bb.map((x: any) => x.code)).toEqual(['main_path_over_limit']);
    expect(sb.data.main_path).toMatchObject({ count: 2, limit: 1 });

    for (const [root, blockers, label] of [[a, ba, '①'], [b, bb, '②']] as Array<[string, any[], string]>) {
      const before = mark(root);
      const en = layered(root, 'enable');
      expect(en.status, label).toBe(1);
      expect(en.error.code, label).toBe('LAYERED_NOT_READY');
      expect(sevenFields(en.error.details.blockers), label).toEqual(sevenFields(blockers));
      expectUnchanged(root, before, label);
      // 关闭不看主链路：未开启时零写入
      const dis = layered(root, 'disable');
      expect(dis.status, label).toBe(0);
      expect(dis.data.changed, label).toBe(false);
      expectUnchanged(root, before, label);
    }
  });

  it('UT-S13-350: 主链路为 0 条时允许开启并给出提示', () => {
    const root = lp();
    put(root, S01, table(['UT-S01-01', 'UT-S01-02']));
    const st = layered(root, 'status');
    expect(st.data.main_path).toMatchObject({ count: 0, files: [] });
    expect(st.data.readiness.ready).toBe(true);
    const en = layered(root, 'enable');
    expect(en.status, en.stderr).toBe(0);
    expect(en.data.changed).toBe(true);
    expect(en.data.hints).toEqual(['runner_must_select_files', 'main_path_empty']);
    expect(en.data.main_path.count).toBe(0);
  });

  it('UT-S13-351: 配置文件不存在、不是 JSON 或根不是对象', () => {
    const arms: Array<[string, (root: string) => void]> = [
      ['① 不存在', root => rmSync(join(root, CONFIG))],
      ['② 不是 JSON', root => writeFileSync(join(root, CONFIG), '{ not json')],
      ['③ 根为数组', root => writeFileSync(join(root, CONFIG), '[]')],
    ];
    for (const [label, mutate] of arms) {
      const root = lp();
      mutate(root);
      const exists = existsSync(join(root, CONFIG));
      const before = exists ? mark(root) : null;
      for (const sub of ['status', 'enable', 'disable']) {
        const run = layered(root, sub);
        expect(run.status, `${label} ${sub}`).toBe(1);
        expect(run.stdout.trim(), `${label} ${sub}`).toBe('');
        expect(run.error.code, `${label} ${sub}`).toBe('LAYERED_CONFIG_UNREADABLE');
      }
      if (before) expectUnchanged(root, before, label);
      else expect(existsSync(join(root, CONFIG)), label).toBe(false);
    }
  });
});

describe('S13 分层验收的开启与自检 — enable / disable 的写入', () => {
  it('UT-S13-352: enable 只改一个字段，创建缺失的层级', () => {
    const arms: Array<[string, (config: Record<string, any>) => void, boolean | null]> = [
      ['① 没有 verify.layered', () => { /* 夹具缺省 */ }, null],
      ['② 没有 verify 键', config => { delete config.verify; }, null],
      ['③ layered 没有 enabled', config => { config.verify.layered = { main_path_max: 30, shared_paths: ['a/**'] }; }, null],
      ['④ enabled 为 false', config => { config.verify.layered = { enabled: false, main_path_max: 30 }; }, false],
    ];
    for (const [label, mutate, previous] of arms) {
      const root = lp({ mutate });
      const before = readConfig(root);
      const en = layered(root, 'enable');
      expect(en.status, `${label} ${en.stderr}`).toBe(0);
      expect(en.data, label).toMatchObject({ enabled: true, changed: true, previous_enabled: previous, config_path: CONFIG });
      expect(en.data.hints[0], label).toBe('runner_must_select_files');
      const after = readConfig(root);

      // 解析后只有 verify.layered.enabled 与写入前不同
      const expected = JSON.parse(JSON.stringify(before));
      expected.verify = expected.verify ?? {};
      expected.verify.layered = { ...(expected.verify.layered ?? {}), enabled: true };
      expect(after, label).toEqual(expected);
      // 顶层键顺序不变；新建的 verify 在末尾
      const topBefore = Object.keys(before);
      expect(Object.keys(after), label).toEqual(topBefore.includes('verify') ? topBefore : [...topBefore, 'verify']);
      // verify 内既有键顺序不变；新建的 layered 在末尾
      const verifyBefore = Object.keys(before.verify ?? {});
      expect(Object.keys(after.verify), label).toEqual(verifyBefore.includes('layered') ? verifyBefore : [...verifyBefore, 'layered']);
      // layered 内既有键顺序不变；新增的 enabled 在末尾
      const layeredBefore = Object.keys(before.verify?.layered ?? {});
      expect(Object.keys(after.verify.layered), label).toEqual(layeredBefore.includes('enabled') ? layeredBefore : [...layeredBefore, 'enabled']);
      expect(after.zzz_marker, label).toBe('keep');
      // 两空格缩进的合法 JSON，没有残留临时文件
      // 文件末尾是否有换行沿用写入前的原文（sync 改写过的配置没有）
      expect(read(root, CONFIG).trimEnd(), label).toBe(JSON.stringify(after, null, 2));
      expectNoTempFiles(root);
    }
  });

  it('UT-S13-353: 已开启且没有阻塞项时零写入', () => {
    const root = lp({ layered: { enabled: true } });
    // 文件用四空格缩进书写
    writeConfig(root, readConfig(root), 4);
    const before = mark(root);
    for (let i = 0; i < 2; i += 1) {
      const en = layered(root, 'enable');
      expect(en.status, en.stderr).toBe(0);
      expect(en.data).toMatchObject({ enabled: true, changed: false, previous_enabled: true });
      expect(en.data.hints).not.toContain('runner_must_select_files');
      expectUnchanged(root, before, `第 ${i + 1} 次`);
    }
    expect(read(root, CONFIG)).toContain('\n    "name"');
  });

  itOnPlatform(
    process.platform !== 'win32' && process.getuid?.() !== 0,
    'directory write permission cannot make the write fail on Windows or when running as root',
    'UT-S13-354: 写入失败时原文件不变',
    () => {
      const root = lp();
      const before = mark(root);
      chmodSync(join(root, 'logos'), 0o555);
      const en = layered(root, 'enable');
      chmodSync(join(root, 'logos'), 0o755);
      expect(en.status).toBe(1);
      expect(en.error.code).toBe('LAYERED_WRITE_FAILED');
      expectUnchanged(root, before);
      expectNoTempFiles(root);
    },
  );

  it('UT-S13-355: disable 只写回 false', () => {
    const arms: Array<[string, unknown, boolean | null]> = [
      ['① enabled 为 true', { enabled: true, main_path_max: 30 }, true],
      ['② enabled 不是布尔', { enabled: 'yes' }, null],
    ];
    for (const [label, layeredValue, previous] of arms) {
      const root = lp({ layered: layeredValue });
      const before = readConfig(root);
      const dis = layered(root, 'disable');
      expect(dis.status, `${label} ${dis.stderr}`).toBe(0);
      expect(dis.data, label).toMatchObject({ enabled: false, changed: true, previous_enabled: previous });
      expect(dis.data.hints, label).toContain('layered_narrowing_off');
      expect(dis.data.hints, label).not.toContain('proposal_verify_full');
      const after = readConfig(root);
      const expected = JSON.parse(JSON.stringify(before));
      expected.verify.layered.enabled = false;
      expect(after, label).toEqual(expected);
      expect(Object.keys(after), label).toEqual(Object.keys(before));
      expect(Object.keys(after.verify.layered), label).toEqual(Object.keys(before.verify.layered));
    }
  });

  it('UT-S13-356: 未开启时 disable 零写入；主链路写错不妨碍关闭', () => {
    const arms: Array<[string, LpOptions]> = [
      ['① 没有 verify 键', { mutate: config => { delete config.verify; } }],
      ['② 没有 verify.layered', {}],
      ['③ layered 为空对象', { layered: {} }],
      ['④ enabled 为 false', { layered: { enabled: false } }],
    ];
    for (const [label, opts] of arms) {
      const root = lp(opts);
      const before = mark(root);
      const dis = layered(root, 'disable');
      expect(dis.status, `${label} ${dis.stderr}`).toBe(0);
      expect(dis.data, label).toMatchObject({ enabled: false, changed: false });
      expect(dis.data.hints, label).toEqual([]);
      expectUnchanged(root, before, label);
    }
    // ⑤ 已开启且主链路小节列出未定义的编号：关闭照常写入
    const root = lp({ layered: { enabled: true } });
    put(root, S01, UNDEFINED_MAIN);
    const dis = layered(root, 'disable');
    expect(dis.status, dis.stderr).toBe(0);
    expect(dis.data.changed).toBe(true);
    expect(readConfig(root).verify.layered.enabled).toBe(false);
  });

  it('UT-S13-367: 已开启、但有阻塞项时 enable 以阻塞项为准', () => {
    const a = lp({ layered: { enabled: true } });
    put(a, S01, UNDEFINED_MAIN);
    const b = lp({ layered: { enabled: true, main_path_max: 1 } });
    put(b, S01, table(['UT-S01-01', 'UT-S01-02']) + mainPathSection(['UT-S01-01', 'UT-S01-02']));
    for (const [root, code, label] of [[a, 'main_path_invalid', '①'], [b, 'main_path_over_limit', '②']] as Array<[string, string, string]>) {
      const before = mark(root);
      const st = layered(root, 'status');
      expect(st.status, label).toBe(0);
      expect(st.data.config.enabled, label).toBe(true);
      expect(st.data.readiness.ready, label).toBe(false);
      const blockers = blockersOf(st.data);
      expect(blockers.map((x: any) => x.code), label).toEqual([code]);
      const en = layered(root, 'enable');
      expect(en.status, label).toBe(1);
      expect(en.error.code, label).toBe('LAYERED_NOT_READY');
      expect(sevenFields(en.error.details.blockers), label).toEqual(sevenFields(blockers));
      // 标准输出没有 changed 为 false 的成功信封
      expect(en.stdout.trim(), label).toBe('');
      expectUnchanged(root, before, label);
    }
  });
});

describe('S13 分层验收的开启与自检 — 用法、提示与文本输出', () => {
  it('UT-S13-364: 用法错误与 JSON 契约', () => {
    const root = lp();
    const before = mark(root);
    for (const args of [['layered'], ['layered', 'foo'], ['layered', 'status', '--format', 'xml'], ['layered', 'enable', '--unknown']]) {
      const run = cli(root, args);
      expect(run.status, args.join(' ')).toBe(1);
      expect(run.stdout.trim(), args.join(' ')).toBe('');
      expect(run.stderr, args.join(' ')).toContain('openlogos layered status');
    }
    expectUnchanged(root, before);
    const help = cli(root, ['layered', '--help']);
    expect(help.status).toBe(0);
    for (const sub of ['status', 'enable', 'disable']) expect(help.stdout, sub).toContain(sub);
    expect(help.stdout).toContain('layered <sub>');
    // layered-lite-tier（SMOKE-core-412 回流）：帮助列出开启命令的档位参数；layered-two-tier-scope 起只有 --lite
    expect(help.stdout).toContain('--lite');
    expect(help.stdout).not.toContain('--proposal-only');
  });

  it('UT-S13-365: 有活跃提案时的提示按方向给出', () => {
    const HINT = 'active_change_next_verify_full';
    /** 夹具 LP-mod：两个 launched 模块 core、web，各声明非空 paths（按模块限定范围已启用）。 */
    const lpMod = (opts: LpOptions = {}): string => {
      const r = lp(opts);
      const yamlPath = join(r, 'logos/logos-project.yaml');
      const doc = YAML.parse(readFileSync(yamlPath, 'utf8'));
      doc.modules = [
        { id: 'core', name: 'core', lifecycle: 'launched', paths: ['src/**'] },
        { id: 'web', name: 'web', lifecycle: 'launched', paths: ['web/**'] },
      ];
      writeFileSync(yamlPath, YAML.stringify(doc));
      return r;
    };
    const expectEnable = (data: any, label: string) => {
      expect(data.changed, label).toBe(true);
      expect(data.hints, label).toContain('runner_must_select_files');
      expect(data.hints, label).not.toContain(HINT);
    };
    // ① LP（单模块，模块范围未启用），有活跃提案
    const a = lp();
    const slug = openProposalOnLp(a);
    const ea = layered(a, 'enable');
    expect(ea.data.active_change).toBe(slug);
    expectEnable(ea.data, '①');
    expect(layered(a, 'disable').data.hints).toEqual(['layered_narrowing_off']);
    // ② LP，没有活跃提案
    const b = lp();
    const eb = layered(b, 'enable');
    expect(eb.data.active_change).toBeNull();
    expectEnable(eb.data, '②');
    expect(layered(b, 'disable').data.hints).toEqual(['layered_narrowing_off']);
    // ③ LP-mod，提案起点已开启：关闭后与起点有差异 → 给出；再开启回到起点 → 不给
    const c = lpMod({ layered: { enabled: true } });
    const slugC = openProposalOnLp(c);
    const dc = layered(c, 'disable');
    expect(dc.data).toMatchObject({ changed: true, active_change: slugC });
    expect(dc.data.hints).toEqual(['layered_narrowing_off', HINT]);
    expectEnable(layered(c, 'enable').data, '③');
    // ④ LP-mod，提案起点没有 verify.layered：关闭后留下 { enabled: false }，仍有差异 → 给出
    const d = lpMod();
    openProposalOnLp(d);
    expectEnable(layered(d, 'enable').data, '④');
    expect(layered(d, 'disable').data.hints).toEqual(['layered_narrowing_off', HINT]);
    // ⑤ LP-mod，提案起点为 { enabled: false }：关闭使配置回到起点 → 不给
    const e = lpMod({ layered: { enabled: false } });
    openProposalOnLp(e);
    expectEnable(layered(e, 'enable').data, '⑤');
    expect(layered(e, 'disable').data.hints).toEqual(['layered_narrowing_off']);
    // ⑥ LP-mod，已开启但没有活跃提案
    const g = lpMod({ layered: { enabled: true } });
    const dg = layered(g, 'disable');
    expect(dg.data.active_change).toBeNull();
    expect(dg.data.hints).toEqual(['layered_narrowing_off']);
  });

  it('UT-S13-389: layered status 显示覆盖声明与条目级非法字段', () => {
    const shared = ['**/package-lock.json', { path: '**/package.json', covered_by: ['S01', 'S02'] }, { path: 'infra/**', covered_by: [] }, { path: 'docs/**', covered_by: ['S99'] }];
    const root = lp({ layered: { shared_paths: shared } });
    const st = layered(root, 'status');
    expect(st.status, st.stderr).toBe(0);
    expect(st.data.config.shared_paths).toEqual(['**/package-lock.json', '**/package.json', 'infra/**', 'docs/**']);
    expect(st.data.config.shared_paths_source).toBe('config');
    expect(st.data.config.shared_path_coverage).toEqual([
      { path: '**/package.json', covered_by: ['S01', 'S02'] }, { path: 'docs/**', covered_by: ['S99'] },
    ]);
    expect(st.data.config.invalid_fields).toEqual(['verify.layered.shared_paths[2].covered_by']);
    expect(st.data.readiness.ready).toBe(true);
    expect(st.data.readiness.items.map((i: any) => [i.severity, i.code, i.field]))
      .toContainEqual(['notice', 'layered_field_invalid', 'verify.layered.shared_paths[2].covered_by']);
    // 未配置 shared_paths 时为空数组
    expect(layered(lp(), 'status').data.config.shared_path_coverage).toEqual([]);
    // 文本输出（zh）在共享路径清单中标出覆盖场景
    const text = cli(root, ['layered', 'status']);
    expect(text.status).toBe(0);
    expect(text.stdout).toContain('**/package.json → 覆盖场景 S01、S02');
    expect(text.stdout).toContain('docs/** → 覆盖场景 S99');
    // 同一 glob 写了多条：每一行只标出它自己的覆盖场景（code-r1 F4）
    const dup = lp({ layered: { shared_paths: [{ path: 'infra/**', covered_by: ['S01'] }, 'infra/**', { path: 'infra/**', covered_by: ['S02'] }] } });
    const dupLines = cli(dup, ['layered', 'status']).stdout.split('\n').filter(l => l.trim().startsWith('- infra/**'));
    expect(dupLines.map(l => l.trim())).toEqual(['- infra/** → 覆盖场景 S01', '- infra/**', '- infra/** → 覆盖场景 S02']);
  });

  it('UT-S13-366: 文本输出的措辞与语言', () => {
    const narrowed = record(20, { layers: L('none', 3, 3, 0) });
    const notNarrowed = record(20, { layers: L('none', 3, 3, 1) });
    for (const locale of ['zh', 'en'] as const) {
      const a = lp({ locale });
      writeHistory(a, [narrowed]);
      const ta = cli(a, ['layered', 'status']);
      expect(ta.status, locale).toBe(0);
      expect(ta.stdout, locale).toContain(narrowed.run_id);
      const b = lp({ locale });
      writeHistory(b, [notNarrowed]);
      const tb = cli(b, ['layered', 'status']);
      expect(tb.status, locale).toBe(0);
      expect(tb.stdout, locale).toContain('openlogos select-tests');
      if (locale === 'zh') {
        expect(ta.stdout).toContain('上一次验收没有收到集合外的结果');
        expect(ta.stdout).not.toContain('入口没有执行集合外的文件');
        expect(tb.stdout).toContain('未收窄');
      } else {
        expect(ta.stdout).toContain('received no results outside the verification set');
        expect(tb.stdout).toContain('not narrowed');
        expect(ta.stdout).not.toMatch(/[一-鿿]/);
      }
      // 关闭的文字：恢复为项目原有的验收范围，不出现「全量」/ full
      const c = lp({ locale, layered: { enabled: true } });
      const dis = cli(c, ['layered', 'disable']);
      expect(dis.status, `${locale} ${dis.stderr}`).toBe(0);
      if (locale === 'zh') {
        expect(dis.stdout).toContain('恢复为项目原有的验收范围');
        expect(dis.stdout).not.toContain('全量');
      } else {
        expect(dis.stdout).toContain('original verification scope');
        expect(dis.stdout.toLowerCase()).not.toContain('full');
      }
    }
    expect(existsSync(join(dirs[0], HISTORY_DIR))).toBe(true);
  });
});

describe('S13 分层验收的开启与自检 — 开关保护的安装检查', () => {
  const GUARD = '.claude/openlogos/bin/guard-check';
  const SETTINGS = '.claude/settings.json';

  function staleStamp(root: string): void {
    const stamp = JSON.parse(read(root, SYNC_STAMP));
    stamp.managedAssetsHash = 'f'.repeat(64);
    put(root, SYNC_STAMP, `${JSON.stringify(stamp, null, 2)}\n`);
  }
  function flipByte(root: string, rel: string): void {
    const bytes = readFileSync(join(root, rel));
    put(root, rel, Buffer.concat([bytes, Buffer.from('\n# drift\n')]));
  }
  function dropClaudeGuardRegistration(root: string): void {
    const settings = JSON.parse(read(root, SETTINGS));
    settings.hooks.PreToolUse = [];
    put(root, SETTINGS, `${JSON.stringify(settings, null, 2)}\n`);
  }
  /** 保留 guard 条目，只把所在分组的 matcher 改为不含 Bash / PowerShell。 */
  function narrowClaudeGuardMatcher(root: string): void {
    const settings = JSON.parse(read(root, SETTINGS));
    const groups: any[] = settings.hooks.PreToolUse;
    const group = groups.find(g => JSON.stringify(g.hooks).includes('guard-check'));
    expect(group, 'guard 所在的 PreToolUse 分组').toBeDefined();
    expect(group.matcher).toContain('Bash');
    group.matcher = 'Edit|Write|MultiEdit|NotebookEdit';
    put(root, SETTINGS, `${JSON.stringify(settings, null, 2)}\n`);
    expect(read(root, SETTINGS)).toContain('guard-check');
  }
  /** 保留 guard 条目，把所在分组的 matcher 改回历史取值（覆盖 Bash，不含 PowerShell）。 */
  function legacyClaudeGuardMatcher(root: string): void {
    const settings = JSON.parse(read(root, SETTINGS));
    const group = (settings.hooks.PreToolUse as any[]).find(g => JSON.stringify(g.hooks).includes('guard-check'));
    expect(group.matcher).toContain('PowerShell');
    group.matcher = 'Edit|Write|Bash';
    put(root, SETTINGS, `${JSON.stringify(settings, null, 2)}\n`);
  }
  /** status 报告不具备开关保护，enable / disable 以同一原因与路径拒绝，配置零写入。 */
  function expectRefused(root: string, reason: string, stamp: string, label: string, subs = ['enable', 'disable']): string[] {
    const before = mark(root);
    const st = layered(root, 'status');
    expect(st.status, label).toBe(0);
    expect(st.data.managed_assets, label).toMatchObject({ ok: false, reason, sync_stamp: stamp });
    expect(st.data.managed_assets.action, label).toBeTruthy();
    for (const sub of subs) {
      const run = layered(root, sub);
      expect(run.status, `${label} ${sub}`).toBe(1);
      expect(run.stdout.trim(), `${label} ${sub}`).toBe('');
      expect(run.error.code, `${label} ${sub}`).toBe('LAYERED_SYNC_REQUIRED');
      expect(run.error.details.reason, `${label} ${sub}`).toBe(reason);
      expect(run.error.details.paths, `${label} ${sub}`).toEqual(st.data.managed_assets.paths);
      expect(run.error.details.blockers, `${label} ${sub}`).toBeUndefined();
    }
    expectUnchanged(root, before, label);
    return st.data.managed_assets.paths;
  }
  function expectRecoversAfterSync(root: string, label: string, env?: NodeJS.ProcessEnv): void {
    syncProject(root, env);
    const st = layered(root, 'status');
    expect(st.data.managed_assets, label).toMatchObject({ ok: true, reason: null, paths: [], sync_stamp: 'current' });
    const en = layered(root, 'enable');
    expect(en.status, `${label} ${en.stderr}`).toBe(0);
    expect(en.data.changed, label).toBe(true);
  }

  it('UT-S13-368: 项目不具备开关保护时 enable / disable 拒绝，status 报告同一原因', async () => {
    const arms: Array<[string, LpOptions, (root: string) => void, string, string, string]> = [
      ['① 只 init、从未 sync', { sync: false }, () => { /* 无同步戳 */ }, 'stamp_missing', 'missing', SYNC_STAMP],
      ['② 同步戳的哈希被改', {}, staleStamp, 'stamp_stale', 'stale', SYNC_STAMP],
      ['③ 同步戳不是合法 JSON', {}, root => put(root, SYNC_STAMP, '{ not json'), 'stamp_invalid', 'invalid', SYNC_STAMP],
      ['④ guard-check 被改动', {}, root => flipByte(root, GUARD), 'guard_asset_drift', 'current', GUARD],
      ['⑤ PreToolUse 托管条目被删', {}, dropClaudeGuardRegistration, 'hook_not_registered', 'current', SETTINGS],
      // 评审 code-r1 F2：guard 条目还在，但所在分组只覆盖文件编辑工具，shell 调用不会触发它
      ['⑤b 条目还在、分组不覆盖 shell 工具', {}, narrowClaudeGuardMatcher, 'hook_not_registered', 'current', SETTINGS],
      // 评审 code-r2 F2：历史注册只覆盖 Bash、不含 PowerShell；sync 会把它迁移到现行 matcher，迁移之前不算已注册
      ['⑤c 历史 matcher 仍在（缺 PowerShell）', {}, legacyClaudeGuardMatcher, 'hook_not_registered', 'current', SETTINGS],
    ];
    for (const [label, opts, mutate, reason, stamp, path] of arms) {
      // 逐臂同步执行在 CI 上可超过 60 秒：每臂之前让出事件循环，避免 vitest RPC（onTaskUpdate）超时
      await new Promise(resolve => setImmediate(resolve));
      const root = lp(opts);
      mutate(root);
      const paths = expectRefused(root, reason, stamp, label);
      expect(paths, label).toContain(path);
      expectRecoversAfterSync(root, label);
    }

    // ⑥ 对照：sync 之后不做改动
    const ok = lp();
    expect(layered(ok, 'status').data.managed_assets).toEqual({ ok: true, reason: null, paths: [], action: null, sync_stamp: 'current' });
    expect(layered(ok, 'enable').status).toBe(0);

    // ⑦ 已经开启、资产过期：不以 0 退出
    const on = lp({ layered: { enabled: true } });
    staleStamp(on);
    expectRefused(on, 'stamp_stale', 'stale', '⑦', ['enable']);

    // ⑧ 同 ⑦，另有主链路问题：status 同时给出两者，enable 只报告需要同步
    const both = lp({ layered: { enabled: true } });
    staleStamp(both);
    put(both, S01, UNDEFINED_MAIN);
    const st = layered(both, 'status');
    expect(st.data.managed_assets.ok).toBe(false);
    expect(blockersOf(st.data).map((b: any) => b.code)).toEqual(['main_path_invalid']);
    expectRefused(both, 'stamp_stale', 'stale', '⑧', ['enable']);

    // 评审 code-r2 F3：同步戳有效，宿主列表同时含 all 与未知取值——严格解析失败不得被解释为保护已确认，
    // all 所代表的已配置宿主也不因此被丢弃
    const setAiTool = (root: string, value: unknown) => { const config = readConfig(root); config.aiTool = value; writeConfig(root, config); };
    // ⑨ 既有宿主的注册同时缺失
    const mixedBroken = lp();
    setAiTool(mixedBroken, ['all', 'no-such-host']);
    dropClaudeGuardRegistration(mixedBroken);
    const brokenPaths = expectRefused(mixedBroken, 'guard_asset_drift', 'current', '⑨ 混合宿主列表且注册缺失');
    expect(brokenPaths, '⑨').toContain(CONFIG);
    // all 被展开：本项目没有部署的其他宿主也被检查到
    expect(brokenPaths, '⑨').toContain('.cursor/hooks/openlogos-runtime.cjs');
    // ⑩ 只有未知取值、Claude 安装完好：同样不报告具备开关保护
    const unknownOnly = lp();
    setAiTool(unknownOnly, 'no-such-host');
    expect(expectRefused(unknownOnly, 'guard_asset_drift', 'current', '⑩ 只有未知宿主'), '⑩').toEqual([CONFIG]);
    // ⑪ 已知取值与未知取值并列、Claude 安装完好：仍拒绝，指向配置文件；改回可解析的配置后通过
    const mixedKnown = lp();
    setAiTool(mixedKnown, ['claude-code', 'no-such-host']);
    expect(expectRefused(mixedKnown, 'guard_asset_drift', 'current', '⑪ 已知与未知并列'), '⑪').toEqual([CONFIG]);
    setAiTool(mixedKnown, 'claude-code');
    expect(layered(mixedKnown, 'status').data.managed_assets, '⑪ 修正后').toMatchObject({ ok: true, reason: null, paths: [] });
    expect(layered(mixedKnown, 'enable').status, '⑪ 修正后').toBe(0);

    // 另一臂：aiTool 为 codex，只做同步戳检查
    const env = cleanEnv({ OPENLOGOS_CODEX_PERSONAL_HOME: tmp('ol-codex-home-') });
    const codex = lp({ aiTool: 'codex', sync: false, env: { OPENLOGOS_CODEX_PERSONAL_HOME: env.OPENLOGOS_CODEX_PERSONAL_HOME! } });
    expectRefused(codex, 'stamp_missing', 'missing', 'codex');
    expectRecoversAfterSync(codex, 'codex', env);
  });

  it('UT-S13-369: 插件宿主的注册入口缺失、入口或判定脚本过期，都判为不具备开关保护', async () => {
    // 整条用例同步执行四个宿主共约 20 个项目，CI 上可超过 60 秒：每段之前让出事件循环，避免 vitest RPC（onTaskUpdate）超时
    const yieldLoop = () => new Promise(resolve => setImmediate(resolve));
    interface Host {
      aiTool: string; registration: string; entry: string; judge: string | null;
      drop: (hooks: any) => void;
      /** 保留条目，只让它收不到 shell 事件（评审 code-r1 F2）。 */
      narrow: (hooks: any) => void;
    }
    const pluginDrop = (hooks: any) => { hooks.hooks.PreToolUse = []; };
    const pluginNarrow = (hooks: any) => { for (const group of hooks.hooks.PreToolUse) group.matcher = 'Edit|Write'; };
    // Cursor 的事件本身就是范围：把 shell 条目挪到文件编辑事件下，beforeShellExecution 下不再有它
    const cursorNarrow = (hooks: any) => {
      hooks.hooks.afterFileEdit = [...(hooks.hooks.afterFileEdit ?? []), ...hooks.hooks.beforeShellExecution];
      hooks.hooks.beforeShellExecution = [];
    };
    const hosts: Host[] = [
      { aiTool: 'qoder', registration: '.qoder/plugins/openlogos/hooks/hooks.json', entry: '.qoder/plugins/openlogos/hooks/runtime.mjs', judge: '.qoder/plugins/openlogos/hooks/runtime.cjs', drop: pluginDrop, narrow: pluginNarrow },
      { aiTool: 'workbuddy', registration: '.workbuddy/plugins/openlogos/hooks/hooks.json', entry: '.workbuddy/plugins/openlogos/hooks/runtime.mjs', judge: '.workbuddy/plugins/openlogos/hooks/runtime.cjs', drop: pluginDrop, narrow: pluginNarrow },
      { aiTool: 'zcode', registration: '.zcode/plugins/openlogos/hooks/hooks.json', entry: '.zcode/plugins/openlogos/runtime/hook-runtime.js', judge: null, drop: pluginDrop, narrow: pluginNarrow },
      { aiTool: 'cursor', registration: '.cursor/hooks.json', entry: '.cursor/hooks/openlogos-runtime.cjs', judge: null, drop: hooks => { hooks.hooks.beforeShellExecution = []; }, narrow: cursorNarrow },
    ];
    for (const host of hosts) {
      await yieldLoop();
      // 对照：sync 之后不做改动
      const control = lp({ aiTool: host.aiTool });
      expect(layered(control, 'status').data.managed_assets, host.aiTool).toMatchObject({ ok: true, reason: null, paths: [] });
      expect(layered(control, 'enable').status, host.aiTool).toBe(0);

      await yieldLoop();
      // 甲：注册条目缺失，runtime 文件保持完整
      const jia = lp({ aiTool: host.aiTool });
      const hooks = JSON.parse(read(jia, host.registration));
      host.drop(hooks);
      put(jia, host.registration, `${JSON.stringify(hooks, null, 2)}\n`);
      expect(expectRefused(jia, 'hook_not_registered', 'current', `${host.aiTool} 甲`, ['enable']), host.aiTool).toEqual([host.registration]);
      expectRecoversAfterSync(jia, `${host.aiTool} 甲`);

      await yieldLoop();
      // 甲二：条目还在，但收不到 shell 事件（分组 matcher 不覆盖 shell 工具，或条目被挪到别的事件下）
      const jia2 = lp({ aiTool: host.aiTool });
      const narrowed = JSON.parse(read(jia2, host.registration));
      const entryName = host.entry.split('/').pop()!;
      expect(JSON.stringify(narrowed), `${host.aiTool} 改动前含入口`).toContain(entryName);
      host.narrow(narrowed);
      // 入口片段仍在注册文件里：只查文本会误判为已注册
      expect(JSON.stringify(narrowed), `${host.aiTool} 改动后仍含入口`).toContain(entryName);
      put(jia2, host.registration, `${JSON.stringify(narrowed, null, 2)}\n`);
      expect(expectRefused(jia2, 'hook_not_registered', 'current', `${host.aiTool} 甲二`), host.aiTool).toEqual([host.registration]);
      expectRecoversAfterSync(jia2, `${host.aiTool} 甲二`);

      await yieldLoop();
      // 乙：注册指向的入口文件被改动，注册保持完整
      const yi = lp({ aiTool: host.aiTool });
      flipByte(yi, host.entry);
      expect(expectRefused(yi, 'guard_asset_drift', 'current', `${host.aiTool} 乙`, ['enable']), host.aiTool).toEqual([host.entry]);
      expectRecoversAfterSync(yi, `${host.aiTool} 乙`);

      await yieldLoop();
      // 丙：仅判定脚本过期（入口与判定脚本是两个文件的宿主才有）
      if (host.judge) {
        const bing = lp({ aiTool: host.aiTool });
        put(bing, host.judge, "'use strict';\n// 升级前版本的替身：不含对 layered 命令的判断\nmodule.exports = { main: async () => {} };\n");
        const paths = expectRefused(bing, 'guard_asset_drift', 'current', `${host.aiTool} 丙`);
        expect(paths, host.aiTool).toEqual([host.judge]);
        expect(paths, host.aiTool).not.toContain(host.entry);
        expectRecoversAfterSync(bing, `${host.aiTool} 丙`);
      }
    }

    await yieldLoop();
    // 评审 code-r1 F3：省略 aiTool 的存量配置——sync 按 cursor 部署，安装检查同样按 cursor 检查
    const omit = (root: string) => {
      const config = readConfig(root);
      delete config.aiTool;
      writeConfig(root, config);
      expect('aiTool' in readConfig(root)).toBe(false);
    };
    const whole = lp({ aiTool: 'cursor' });
    omit(whole);
    syncProject(whole);
    expect(existsSync(join(whole, '.cursor/hooks/openlogos-runtime.cjs')), '省略 aiTool 时 sync 部署 Cursor').toBe(true);
    expect(layered(whole, 'status').data.managed_assets, '省略 aiTool 完整安装').toMatchObject({ ok: true, reason: null, paths: [] });
    expect(layered(whole, 'enable').status).toBe(0);
    const drifted = lp({ aiTool: 'cursor' });
    omit(drifted);
    syncProject(drifted);
    flipByte(drifted, '.cursor/hooks/openlogos-runtime.cjs');
    expect(expectRefused(drifted, 'guard_asset_drift', 'current', '省略 aiTool 文件漂移')).toEqual(['.cursor/hooks/openlogos-runtime.cjs']);
    const unreg = lp({ aiTool: 'cursor' });
    omit(unreg);
    syncProject(unreg);
    const cursorHooks = JSON.parse(read(unreg, '.cursor/hooks.json'));
    cursorHooks.hooks.beforeShellExecution = [];
    put(unreg, '.cursor/hooks.json', `${JSON.stringify(cursorHooks, null, 2)}\n`);
    expect(expectRefused(unreg, 'hook_not_registered', 'current', '省略 aiTool 注册缺失')).toEqual(['.cursor/hooks.json']);
  });
});
