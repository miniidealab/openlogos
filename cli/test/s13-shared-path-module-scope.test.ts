/**
 * shared-path-declared-coverage 切片 2：评估不可用的提案按模块时不被共享改动拖回全量（分层口径的模块范围）。
 * 用例 ID 与 logos/resources/test/core-S13-test-cases.md「S13 共享路径的覆盖声明测试（shared-path-declared-coverage）」严格对齐：
 * UT-S13-382～385、ST-S13-78。
 * 测试结果由全局 OpenLogos reporter（vitest.config.ts 注册）写入 logos/resources/verify/test-results.jsonl。
 *
 * 夹具 SC-mod：夹具 LV-mod（core 的 paths 为 src/**、tools/**，backend、web 各自声明 paths，各有命令组）；活跃提案属于 core
 * （delta 新增 UT-S01-03），「受影响场景」段为 assessment: unknown、shared_change: false；仓库根另有不属于任何模块 paths 的
 * infra/router.toml、infra/plain.toml、misc/notes.txt；建立提案之前提交
 * shared_paths: [{ path: infra/router.toml, covered_by: [S06] }, infra/plain.toml]。提案期间只改 core 的 src/core.ts（另加各用例的改动）。
 * 断言「哪些命令组被启动」「实际执行了哪些用例」一律读项目外的调用记录。
 *
 * UT-S13-382 第一臂与引入前实现对照：golden/s13-shared-path-module-baseline.json 由引入前（0.16.32）的构建生成——
 *   OPENLOGOS_CAPTURE_SPDC_MODULE_BASELINE=<引入前构建的 dist/index.js> npx vitest run test/s13-shared-path-module-scope.test.ts -t UT-S13-382
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTestChangeSet } from '../src/lib/test-change-set.js';
import { createLv, declarationYaml, destroyLv, put, runVerify } from './golden/s13-layered-fixture.mjs';
import { editConfig } from './golden/s13-shared-config-fixture.mjs';

vi.setConfig({ testTimeout: 180_000 });

const CLI_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(CLI_ROOT, 'dist', 'index.js');
const BASELINE = join(CLI_ROOT, 'test/golden/s13-shared-path-module-baseline.json');
const CONFIG = 'logos/logos.config.json';

const CORE_ALL = ['UT-S01-01', 'UT-S01-02', 'UT-S01-03', 'UT-S03-01', 'UT-S03-02'];
const S06 = ['UT-S06-01'];

type Lv = ReturnType<typeof createLv>;
const made: Lv[] = [];
afterEach(() => { while (made.length) destroyLv(made.pop()!); });

function scMod(opts: Record<string, unknown> = {}): Lv {
  const f = createLv({
    buildTestChangeSet, mod: true, owner: 'core',
    change: { target: 'core-S01-test-cases.md', added: ['UT-S01-03'] },
    declaration: declarationYaml({ assessment: 'unknown', scenarios: [] }),
    layered: { enabled: true, shared_paths: [{ path: 'infra/router.toml', covered_by: ['S06'] }, 'infra/plain.toml'] },
    beforeInit: (root: string) => {
      put(root, 'infra/router.toml', 'a = 0\n');
      put(root, 'infra/plain.toml', 'b = 0\n');
      put(root, 'misc/notes.txt', 'notes\n');
    },
    ...opts,
  });
  made.push(f);
  // 夹具 LV-mod 缺省会改动 backend/api.ts；本夹具只改 core 的文件，把它恢复为提交时的内容
  put(f.root, 'backend/api.ts', 'export const api = 1;\n');
  put(f.root, 'src/core.ts', 'export const core = 2;\n');
  return f;
}
const verify = (f: Lv, cli = CLI) => runVerify(cli, f);
const executedOf = (run: { calls: any[] }): string[] => Array.from(new Set(run.calls.flatMap(c => c.executed as string[]))).sort();
const runnersOf = (run: { calls: any[] }): string[] => Array.from(new Set(run.calls.map(c => c.runner as string))).sort();
const reasonCodes = (data: any): string[] => data.layers.expansion.reasons.map((r: any) => r.code);
const warningCodes = (data: any): string[] => (data.warnings ?? []).map((w: any) => w.code);
const changeWebCommand = (f: Lv) => editConfig(f.root, (cfg: any) => { cfg.verify.modules.web.pre_run_command = 'node tools/lv-runner.mjs web extra'; });
/** 与引入前实现对照的字段：分层集合与扩大、模块范围、被启动的命令组与实际执行的用例。 */
const comparable = (run: any) => ({
  // layered-lite-tier：全量回归提醒含平台与提交号，不属于与引入前对照的字段
  layers: Object.fromEntries(Object.entries(run.data.layers).filter(([key]) => key !== 'release_debt' && key !== 'release_debt_reason')),
  scope: run.data.scope,
  runners: runnersOf(run),
  executed: executedOf(run),
});

describe('S13 共享路径的覆盖声明 — 分层口径的模块范围', () => {
  it('UT-S13-382: 按模块：验收配置变化与没有覆盖的共享文件不改变执行集合', () => {
    const capture = process.env.OPENLOGOS_CAPTURE_SPDC_MODULE_BASELINE;
    if (capture) writeFileSync(BASELINE, `${JSON.stringify(comparable(verify(scMod(), capture)), null, 2)}\n`);
    // ① 只改 core 的普通文件
    const one = verify(scMod());
    expect(one.data.layers.expansion.level).toBe('module');
    expect(reasonCodes(one.data)).toEqual(['assessment_unknown']);
    expect(one.data.scope.mode).toBe('module');
    expect(one.data.scope.modules).toEqual(['core']);
    expect(one.data.layers.expansion.modules).toBeUndefined();
    expect(Object.keys(one.data.layers.expansion)).toEqual(['level', 'reasons']);
    expect(one.data.layers.shared_paths).toBeUndefined();
    expect(warningCodes(one.data)).not.toContain('layered_shared_change_unverified');
    expect(existsSync(BASELINE)).toBe(true);
    expect(comparable(one)).toEqual(JSON.parse(readFileSync(BASELINE, 'utf8')));
    // ② 另改 web 命令组的一个参数（验收配置的相关变化）
    const f2 = scMod();
    changeWebCommand(f2);
    const two = verify(f2);
    // ③ 另改没有覆盖声明、未归属任何模块的共享文件
    const three = verify(scMod({ changes: { 'infra/plain.toml': 'b = 1\n' } }));
    for (const [name, run] of [['②', two], ['③', three]] as const) {
      expect(run.data.layers.expansion.level, name).toBe('module');
      expect(reasonCodes(run.data), name).toEqual(['assessment_unknown']);
      expect(run.data.scope.mode, name).toBe('fallback-full');
      expect(run.data.layers.expansion.modules, name).toEqual(['core']);
      expect(run.data.layers.execution.ids, name).toEqual(one.data.layers.execution.ids);
      expect(runnersOf(run), name).toEqual(runnersOf(one));
      expect(warningCodes(run.data), name).toContain('layered_shared_change_unverified');
    }
    expect(two.data.scope.fallback_reason.code).toBe('shared_config_changed');
    expect(two.data.layers.shared_paths.uncovered).toEqual([{ file: CONFIG, kind: 'verify_config', detail: `${CONFIG}（verify）` }]);
    expect(three.data.scope.fallback_reason.code).toBe('unmapped_file');
    expect(three.data.layers.shared_paths.uncovered).toEqual([{ file: 'infra/plain.toml', kind: 'shared_path', detail: 'infra/plain.toml' }]);
  });

  it('UT-S13-383: 按模块：跨模块的覆盖声明并入该场景，其他模块其余用例不执行', () => {
    const base = verify(scMod());
    const run = verify(scMod({ changes: { 'infra/router.toml': 'a = 1\n' } }));
    expect(run.data.layers.expansion.level).toBe('module');
    expect(run.data.scope.mode).toBe('fallback-full');
    expect(run.data.scope.fallback_reason.code).toBe('unmapped_file');
    expect(run.data.layers.expansion.modules).toEqual(['core']);
    expect(run.data.layers.execution.ids).toEqual([...base.data.layers.execution.ids, ...S06].sort());
    expect(executedOf(run)).toEqual([...CORE_ALL, ...S06].sort());
    for (const id of ['UT-S05-01', 'UT-S05-02', 'UT-S07-01', 'UT-S07-02']) expect(executedOf(run), id).not.toContain(id);
    expect(runnersOf(run)).toEqual(['backend', 'core']);
    expect(run.data.layers.affected.scenarios.find((s: any) => s.id === 'S06').sources).toEqual(['shared_path']);
    expect(run.data.layers.shared_paths.covered).toEqual([{ file: 'infra/router.toml', scenarios: ['S06'] }]);
    expect(warningCodes(run.data)).not.toContain('layered_shared_change_unverified');
  });

  it('UT-S13-384: 按模块：其余使模块范围不可用的原因照旧全量', () => {
    // ① 另改未归属任何模块、也不命中共享路径的文件
    const a = verify(scMod({ changes: { 'misc/notes.txt': 'changed\n' } }));
    // ② 单模块项目（按模块限定范围未启用），声明无法评估，改动缺省清单中的 package.json
    const single = createLv({ buildTestChangeSet, declaration: declarationYaml({ assessment: 'unknown' }), changes: { 'package.json': '{}\n' } });
    made.push(single);
    const b = verify(single);
    for (const [name, run] of [['①', a], ['②', b]] as const) {
      expect(run.data.layers.expansion.level, name).toBe('full');
      expect(reasonCodes(run.data), name).toEqual(['assessment_unknown', 'module_scope_unavailable']);
      expect(run.data.layers.expansion.modules, name).toBeUndefined();
      expect(run.data.layers.total.count, name).toBe(run.data.summary.defined_count);
    }
    expect(runnersOf(a)).toEqual(['backend', 'core', 'web']);
    expect(b.data.layers.shared_paths.uncovered.map((u: any) => u.file)).toEqual(['package.json']);
    expect(warningCodes(b.data)).not.toContain('layered_shared_change_unverified');
  });

  it('UT-S13-385: 命中共享路径且能归到模块的文件照常计入该模块', () => {
    const run = verify(scMod({
      layered: { enabled: true, shared_paths: ['backend/**/package.json'] },
      changes: { 'backend/package.json': '{}\n' },
    }));
    expect(run.data.layers.expansion.level).toBe('module');
    expect(run.data.scope.mode).toBe('module');
    expect(run.data.scope.modules).toEqual(['core', 'backend']);
    expect(run.data.layers.expansion.modules).toBeUndefined();
    for (const id of ['UT-S05-01', 'UT-S05-02', 'UT-S06-01']) expect(run.data.layers.execution.ids, id).toContain(id);
    expect(run.data.layers.shared_paths.uncovered).toEqual([{ file: 'backend/package.json', kind: 'shared_path', detail: 'backend/package.json' }]);
  });
});

describe('S13 共享路径的覆盖声明 — 分层口径的模块范围（场景测试）', () => {
  it('ST-S13-78: 端到端：评估不可用的多模块提案不被共享改动拖回全量', () => {
    const f = scMod();
    // ① 只改 core 的普通文件
    const one = verify(f);
    expect(one.data.layers.expansion.level).toBe('module');
    expect(runnersOf(one)).toEqual(['core']);
    // ② 另改 web 命令组的一个参数
    const configBefore = readFileSync(join(f.root, CONFIG), 'utf8');
    changeWebCommand(f);
    const two = verify(f);
    expect(two.data.layers.expansion.level).toBe('module');
    expect(executedOf(two)).toEqual(executedOf(one));
    expect(warningCodes(two.data)).toContain('layered_shared_change_unverified');
    writeFileSync(join(f.root, CONFIG), configBefore);
    // ③ 撤销 ②，另改覆盖声明指向 backend 的 S06 的共享文件
    put(f.root, 'infra/router.toml', 'a = 1\n');
    const three = verify(f);
    expect(three.data.layers.expansion.level).toBe('module');
    expect(executedOf(three)).toEqual([...executedOf(one), ...S06].sort());
    expect(runnersOf(three)).toEqual(['backend', 'core']);
    expect(executedOf(three)).not.toContain('UT-S05-01');
    put(f.root, 'infra/router.toml', 'a = 0\n');
    // ④ 撤销 ③，另改未归属任何模块、也不命中共享路径的文件
    put(f.root, 'misc/notes.txt', 'changed\n');
    const four = verify(f);
    expect(four.data.layers.expansion.level).toBe('full');
    expect(reasonCodes(four.data)).toContain('module_scope_unavailable');
    expect(runnersOf(four)).toEqual(['backend', 'core', 'web']);
  });
});
