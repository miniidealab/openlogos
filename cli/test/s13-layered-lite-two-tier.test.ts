/**
 * S13 分层验收两档：简易档只跑本提案与主链路（layered-two-tier-scope，切片 3）。
 *
 * 覆盖 UT-S13-451、UT-S13-454～UT-S13-457，对应功能规格 §2.121.1、§2.121.2、§2.121.5、§2.121.6，
 * 场景 S13 EX-13.179、EX-13.180、EX-13.183～EX-13.185，需求 AC-LAYERED-TWO-TIER-01、03、06、08、09。
 * 以夹具 LV / LT / LV-mod-np（cli/test/golden/s13-layered-fixture.mjs）与真实 CLI 执行 `layered status` 与 `verify`；
 * git 调用经既有的只读 git 记录接缝记下（cli/test/golden/s13-git-local-fixture.mjs）。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S13）。
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { registerSchema, validate } from '@hyperjump/json-schema/draft-2020-12';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTestChangeSet } from '../src/lib/test-change-set.js';
import { createLv, destroyLv, lvEnv, runVerify } from './golden/s13-layered-fixture.mjs';
import { cleanupScratch, installGitRecorder, readGitCalls } from './golden/s13-git-local-fixture.mjs';

vi.setConfig({ testTimeout: 180_000 });

const CLI_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(CLI_ROOT, 'dist', 'index.js');
const REPO = resolve(CLI_ROOT, '..');

const LITE = { enabled: true, tier: 'lite' };
/** 简易档的提案集合：P = C ∪ MP。 */
const LT_SET = ['UT-S01-04', 'UT-S03-01'];
/** 完整档的缺省集合（缺省声明 S02 只来自声明，不额外纳入）。 */
const LV_SET = ['UT-S01-01', 'UT-S01-02', 'UT-S01-03', 'UT-S01-04', 'UT-S03-01'];

type Lv = ReturnType<typeof createLv>;
const made: Lv[] = [];
afterEach(() => {
  while (made.length) destroyLv(made.pop()!);
  cleanupScratch();
});
function lv(opts: Record<string, unknown> = {}): Lv {
  const f = createLv({ buildTestChangeSet, ...opts });
  made.push(f);
  return f;
}
const verify = (f: Lv, o?: { args?: string[]; env?: Record<string, string | undefined> }) => runVerify(CLI, f, o);
const executedOf = (run: { calls: any[] }): string[] => Array.from(new Set(run.calls.flatMap(c => c.executed as string[]))).sort();
const warningsOf = (data: any, code: string): any[] => (data.warnings ?? []).filter((w: any) => w.code === code);

/** `layered status --format json`（只读）。 */
function status(f: Lv, env: Record<string, string | undefined> = {}): { status: number | null; data: any; stderr: string } {
  const r = spawnSync(process.execPath, [CLI, 'layered', 'status', '--format', 'json'], {
    cwd: f.root, encoding: 'utf8', timeout: 120_000, env: lvEnv(f, env),
  });
  const line = (r.stdout ?? '').split('\n').reverse().find(l => l.trim().startsWith('{'));
  return { status: r.status, data: line ? JSON.parse(line).data : null, stderr: r.stderr ?? '' };
}

/** 项目目录（不含 .git）的文件清单与摘要。 */
function snapshot(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      if (name === '.git' || name === 'node_modules') continue;
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else out[relative(root, full)] = createHash('sha256').update(readFileSync(full)).digest('hex');
    }
  };
  walk(root);
  return out;
}

/** 读取提案起点的 git 调用：`cat-file -e <baseRef>` 与 `diff`。 */
const baseReadCalls = (calls: Array<{ args: string }>): string[] =>
  calls.map(c => c.args).filter(args => args.startsWith('diff') || /^cat-file -e [0-9a-f]{7,}/.test(args));

let schemaId = '';
beforeAll(() => {
  const schema = JSON.parse(readFileSync(join(REPO, 'spec/schema/verify.schema.json'), 'utf8'));
  schemaId = schema.$id;
  try { registerSchema(schema); } catch { /* 同一 worker 内已注册 */ }
});

describe('S13 分层验收两档 — 简易档的契约', () => {
  it('UT-S13-451: 简易档的报告与 JSON 契约', async () => {
    const run = verify(lv({ layered: LITE }));
    expect(run.status, run.stderr).toBe(0);
    const l = run.data.layers;
    expect(l.affected).toEqual({ count: 0, ids: [], scenarios: [] });
    expect(l.declaration).toEqual({ status: 'not_evaluated', detail: null });
    expect(l.total.ids).toEqual(LT_SET);
    expect(l).not.toHaveProperty('base_ref');
    expect(l).not.toHaveProperty('shared_paths');
    const result = await validate(schemaId, run.data);
    expect(result.valid, JSON.stringify(result).slice(0, 400)).toBe(true);
    expect(run.report).toContain('简易档不评估受影响场景');
    expect(run.report).not.toContain('只跑本提案用例');
  });

  it('UT-S13-454: 简易档与完整档在同一提案上的集合差', () => {
    const full = verify(lv());
    const lite = verify(lv({ layered: LITE }));
    expect(executedOf(full)).toEqual(LV_SET);
    expect(executedOf(lite)).toEqual(LT_SET);
    for (const run of [full, lite]) {
      for (const id of ['UT-S02-01', 'UT-S02-02']) expect(executedOf(run), id).not.toContain(id);
      expect(run.data.gate.result).toBe('PASS');
    }
  });

  it('UT-S13-455: 残留的 proposal_only 只给警告，档位只由 tier 决定', () => {
    const arms: Array<[Record<string, unknown>, 'lite' | 'full', string[]]> = [
      [{ enabled: true, tier: 'lite', proposal_only: true }, 'lite', LT_SET],
      [{ enabled: true, tier: 'full', proposal_only: true }, 'full', LV_SET],
      [{ enabled: true, proposal_only: true }, 'full', LV_SET],
    ];
    for (const [layered, tier, expected] of arms) {
      const name = JSON.stringify(layered);
      const f = lv({ layered });
      const st = status(f);
      expect(st.status, `${name}\n${st.stderr}`).toBe(0);
      const v = verify(f);
      expect(executedOf(v), name).toEqual(expected);
      if (tier === 'lite') expect(executedOf(v), name).not.toContain('UT-S01-01');
      for (const data of [v.data, st.data]) {
        const ignored = warningsOf(data, 'layered_proposal_only_ignored');
        expect(ignored, name).toHaveLength(1);
        expect(ignored[0], name).toEqual({ code: 'layered_proposal_only_ignored', ids: [], tier });
      }
      expect(v.data.layers.proposal_only, name).toBe(false);
      expect(st.data.config.proposal_only, name).toBe(false);
      expect(st.data.plan.proposal_only, name).toBe(false);
      expect(st.data.plan.eligible_test_ids, name).toEqual(v.data.layers.execution.ids);
    }
  });
});

describe('S13 分层验收两档 — 简易档不读提案起点', () => {
  it('UT-S13-456: 简易档与按模块限定范围并存的三种配置', () => {
    /** 夹具 LV-mod-np：LV-mod 不配置 verify.modules（三个模块共用项目级测试命令），简易档，guard 去掉 baseRef。 */
    const modNp = (): Lv => lv({
      mod: true, layered: LITE, guard: 'no-base',
      beforeInit: (root: string) => {
        const path = join(root, 'logos/logos.config.json');
        const cfg = JSON.parse(readFileSync(path, 'utf8'));
        delete cfg.verify.modules;
        // 共用的项目级测试命令（入口照常记录调用）
        writeFileSync(path, `${JSON.stringify(cfg, null, 2)}\n`);
      },
    });

    // ① 多模块有 paths、没有 --all：读取提案起点，缺 baseRef 时按既有规则回落全量模块范围；简易档集合不变、不判失败
    const a = modNp();
    const ra = verify(a);
    expect(ra.status, ra.stderr).toBe(0);
    expect(ra.data.scope.mode).toBe('fallback-full');
    expect(ra.data.scope.fallback_reason.code).toBe('base_ref_missing');
    expect(ra.data.gate.reason).not.toBe('layered_base_ref_unavailable');
    const liteSetA = [...ra.data.layers.changed.ids, ...ra.data.layers.main_path.ids].sort();
    expect(ra.data.layers.total.ids).toEqual(liteSetA);
    expect(executedOf(ra)).toEqual(liteSetA);
    expect(status(a).data.plan.eligible_test_ids).toEqual(ra.data.layers.execution.ids);

    // ② 单模块（即使配置了 verify.modules.core）：模块范围未启用；简易档不发出读取提案起点的 git 调用
    const b = lv({ layered: LITE, verify: { modules: { core: { pre_run_command: 'node tools/lv-runner.mjs core' } } } });
    const recB = installGitRecorder();
    const sb = status(b, recB.env());
    const rb = verify(b, { env: recB.env() });
    expect(rb.status, rb.stderr).toBe(0);
    expect(rb.data).not.toHaveProperty('scope');
    // 记录接缝确实生效（记下了其他只读 git 调用），其中没有读取提案起点的调用
    expect(readGitCalls(recB).length).toBeGreaterThan(0);
    expect(baseReadCalls(readGitCalls(recB))).toEqual([]);
    expect(executedOf(rb)).toEqual(LT_SET);
    expect(sb.data.plan.eligible_test_ids).toEqual(rb.data.layers.execution.ids);

    // ③ 同 ①，verify 加 --all（layered status 不接受 --all）：模块范围为全部模块，不读提案起点
    const c = modNp();
    const recC = installGitRecorder();
    const sc = status(c, recC.env());
    const recC2 = installGitRecorder();
    const rc = verify(c, { args: ['--format', 'json', '--all'], env: recC2.env() });
    expect(rc.status, rc.stderr).toBe(0);
    expect(rc.data.scope.mode).toBe('all');
    expect(rc.data.scope.modules).toEqual(['core', 'backend', 'web']);
    expect(readGitCalls(recC2).length).toBeGreaterThan(0);
    expect(baseReadCalls(readGitCalls(recC2))).toEqual([]);
    expect(executedOf(rc)).toEqual(executedOf(ra));
    expect(sc.data.plan.eligible_test_ids).toEqual(rc.data.layers.execution.ids);
  });

  it('UT-S13-457: 集合预览以 guard 取活跃提案，简易档不读提案起点', () => {
    const f = lv({ layered: LITE, guard: 'no-base' });
    const rec = installGitRecorder();
    const before = snapshot(f.root);
    const st = status(f, rec.env());
    expect(st.status, st.stderr).toBe(0);
    expect(st.data.plan).not.toBeNull();
    expect(st.data.plan.active_change).toBe('lv-demo');
    expect(st.data.plan.gate_block).toBeNull();
    expect(st.data.plan.eligible_test_ids).toEqual(LT_SET);
    expect(readGitCalls(rec).length).toBeGreaterThan(0);
    expect(baseReadCalls(readGitCalls(rec))).toEqual([]);
    expect(snapshot(f.root)).toEqual(before);
    const v = verify(f);
    expect(v.data.layers.execution.ids).toEqual(st.data.plan.eligible_test_ids);
    expect(v.data.gate).toEqual({ result: 'PASS', reason: null });
  });
});
