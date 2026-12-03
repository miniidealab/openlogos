/**
 * layered-lite-tier 切片 5 的共用夹具（s13-layered-release-debt.test.ts、s11-status-release-debt.test.ts）。
 *
 * 夹具 RD：一次性 git 项目（S13 夹具 LV 的骨架，没有活跃提案，分层按用例设置），按用例给出的提交图建立真实的 git 提交，
 * 并直接向验收历史中央索引写入符合 openlogos/verification-run@1 的记录：
 *   - P(slug, 提交, …)：一条提案级通过记录（inputs_dirty 缺省 false；`noInputsDirty` 表示记录中没有该字段）；
 *   - REL(提交, 结论, 平台)：一条有结论的发布级记录。
 * 记录的 started_at 按书写顺序递增。全部命令执行构建后的 cli/dist/index.js。
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { buildTestChangeSet } from '../src/lib/test-change-set.js';
import { commitAll, createLv, git, lvEnv, put } from './golden/s13-layered-fixture.mjs';
import { CLI, record, writeHistory } from './layered-switch-fixture.js';

export const PLATFORM = `${process.platform}-${process.arch}`;
export const OTHER_PLATFORM = PLATFORM === 'linux-x64' ? 'darwin-arm64' : 'linux-x64';
export type Lv = ReturnType<typeof createLv>;

/** 夹具 RD：没有活跃提案的 git 项目；`layered` 缺省为简易档。 */
export function createRd(opts: Record<string, unknown> = {}): Lv {
  return createLv({ buildTestChangeSet, guard: 'none', layered: { enabled: true, tier: 'lite' }, ...opts });
}

let serial = 0;
/** 新建一个提交并返回其提交号。 */
export function commit(f: Lv, label: string): string {
  serial += 1;
  put(f.root, `src/rd-${serial}.ts`, `export const ${label.replace(/[^a-zA-Z0-9]/g, '_')}_${serial} = ${serial};\n`);
  commitAll(f, label);
  return git(f.root, ['rev-parse', 'HEAD']);
}
export const headOf = (f: Lv): string => git(f.root, ['rev-parse', 'HEAD']);

let minute = 0;
const nextMinute = (): number => { minute = (minute % 58) + 1; return minute; };

export interface PassOptions { inputsDirty?: boolean | null; noInputsDirty?: boolean; commitDirty?: boolean; over?: Record<string, unknown> }
/** 一条提案级通过记录。 */
export function P(slug: string, head: string | null, opts: PassOptions = {}): Record<string, any> {
  const rec = record(nextMinute(), {
    proposal: { slug, run_dir: 'verify-runs/x' }, platform: PLATFORM,
    commit: { head, dirty: opts.commitDirty ?? false },
    ...(opts.noInputsDirty ? {} : { inputs_dirty: opts.inputsDirty === undefined ? false : opts.inputsDirty }),
    ...(opts.over ?? {}),
  });
  rec.proposal.run_dir = `verify-runs/${rec.run_id}`;
  return rec;
}
/** 一条有结论的发布级记录。 */
export function REL(head: string, result: 'PASS' | 'FAIL' = 'PASS', platform: string = PLATFORM): Record<string, any> {
  return record(nextMinute(), {
    level: 'release', platform, proposal: null, raw_location: 'none', module_scope: null, verify_mode: null,
    gate: { result, reason: result === 'PASS' ? null : 'failed_cases' },
    commit: { head, dirty: false },
  });
}
/**
 * 按书写顺序写入历史：记录的时间与运行编号按数组顺序重排为递增（record() 的时间按分钟取模，跨用例可能回绕）。
 */
export function history(f: Lv, records: Array<Record<string, any>>): void {
  records.forEach((rec, index) => {
    const mm = String(index + 1).padStart(2, '0');
    const kind = rec.kind as string;
    rec.run_id = `20261201T10${mm}00000Z-${kind}-${String(index + 1).padStart(6, '0')}`;
    rec.started_at = `2026-12-01T10:${mm}:00.000Z`;
    rec.finished_at = `2026-12-01T10:${mm}:30.000Z`;
    if (rec.proposal) rec.proposal.run_dir = `verify-runs/${rec.run_id}`;
  });
  writeHistory(f.root, records);
}

export interface CliRun { status: number | null; stdout: string; stderr: string; data: any }
export function cliRun(f: Lv, args: string[], env: Record<string, string | undefined> = {}): CliRun {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: f.root, encoding: 'utf8', timeout: 240_000, env: lvEnv(f, env) });
  const line = (r.stdout ?? '').split('\n').reverse().find(l => l.trim().startsWith('{'));
  let data: any = null;
  try { data = line ? JSON.parse(line).data : null; } catch { data = null; }
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', data };
}
/** `openlogos layered status --format json` 的 data。 */
export function layeredStatus(f: Lv): any {
  const r = cliRun(f, ['layered', 'status', '--format', 'json']);
  if (r.status !== 0) throw new Error(`layered status 失败：${r.stderr}`);
  return r.data;
}
/** `openlogos status --format json` 的 data。 */
export function projectStatus(f: Lv): any {
  const r = cliRun(f, ['status', '--format', 'json']);
  if (r.status !== 0) throw new Error(`status 失败：${r.stdout}\n${r.stderr}`);
  return r.data;
}

/** 项目内全部文件（不含 .git 内部文件与 node_modules）的路径与内容摘要。 */
export function snapshot(root: string): Record<string, string> {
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
