/**
 * layered-status-enable 切片 2 的共用夹具（s13-layered-switch*.test.ts）。
 *
 * - 夹具 LP：一次性目录中经构建后的 CLI `init` 建立的项目，建立后用同一份构建产物执行一次 `sync`
 *   （开关命令的前置：开关保护的安装检查须通过）。
 * - 历史夹具：直接向中央索引目录写入符合 openlogos/verification-run@1 的记录（只用于单元测试）。
 * - 活跃提案：在 LP 上建 git 仓库、提交全部内容，再写 guard（baseRef 为该提交）与提案目录。
 *
 * 全部命令执行构建后的 cli/dist/index.js，不使用本机全局安装的 CLI；夹具不读写本仓的配置、验收历史与活跃提案。
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mainPathSection, table } from './golden/s13-layered-fixture.mjs';

export const CLI_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const CLI = join(CLI_ROOT, 'dist', 'index.js');
export const CONFIG = 'logos/logos.config.json';
export const HISTORY_DIR = 'logos/resources/verify/history';
export const SYNC_STAMP = 'logos/.openlogos-sync.json';
export const S01 = 'logos/resources/test/core-S01-test-cases.md';
export const JSON_FMT = ['--format', 'json'];

const GIT_ENV = {
  GIT_AUTHOR_NAME: 'fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
  GIT_COMMITTER_NAME: 'fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null',
};

export function cleanEnv(extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: '1' };
  for (const key of Object.keys(env)) {
    if (key.startsWith('OPENLOGOS_VERIFY_') || key.startsWith('OPENLOGOS_TEST_') || key.startsWith('LV_')) delete env[key];
  }
  Object.assign(env, extra);
  for (const [key, value] of Object.entries(env)) if (value === undefined) delete env[key];
  return env;
}

export interface Run { status: number | null; stdout: string; stderr: string; data: any; error: any }

function lastJson(text: string): any {
  const line = (text ?? '').split('\n').reverse().find(l => l.trim().startsWith('{'));
  try { return line ? JSON.parse(line) : null; } catch { return null; }
}

/** 执行构建后的 CLI；`data` 取标准输出的信封，`error` 取标准错误的错误信封。 */
export function cli(root: string, args: string[], env: NodeJS.ProcessEnv = cleanEnv()): Run {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: root, encoding: 'utf8', env, timeout: 120_000 });
  return {
    status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '',
    data: lastJson(r.stdout ?? '')?.data ?? null, error: lastJson(r.stderr ?? '')?.error ?? null,
  };
}

export const layered = (root: string, sub: string, env?: NodeJS.ProcessEnv) => cli(root, ['layered', sub, ...JSON_FMT], env);

export function put(root: string, rel: string, content: string | Buffer): void {
  const path = join(root, ...rel.split('/'));
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

export const read = (root: string, rel: string): string => readFileSync(join(root, ...rel.split('/')), 'utf8');
export const readConfig = (root: string): Record<string, any> => JSON.parse(read(root, CONFIG));
export function writeConfig(root: string, config: unknown, indent = 2): void {
  put(root, CONFIG, `${JSON.stringify(config, null, indent)}\n`);
}

export interface FileMark { sha: string; mtimeMs: number }
/** 配置文件的 SHA-256 与修改时间（「字节不变」「零写入」的判定依据）。 */
export function mark(root: string, rel = CONFIG): FileMark {
  const path = join(root, ...rel.split('/'));
  return { sha: createHash('sha256').update(readFileSync(path)).digest('hex'), mtimeMs: statSync(path).mtimeMs };
}

export interface LpOptions {
  /** 写入 `verify.layered` 的取值；省略时不写该字段。 */
  layered?: unknown;
  locale?: 'zh' | 'en';
  aiTool?: string;
  /** false → 只 init，不执行 sync（模拟从未同步的项目）。 */
  sync?: boolean;
  /** init / sync 子进程的额外环境变量（如把 Codex 个人目录指到临时目录）。 */
  env?: Record<string, string>;
  /** 建立后对配置对象做的改动（在 sync 之前）。 */
  mutate?: (config: Record<string, any>) => void;
}

/**
 * 夹具 LP：`core-S01-test-cases.md`（UT-S01-01、02，主链路列出 UT-S01-01）与 `core-S02-test-cases.md`（UT-S02-01）；
 * 配置另有 `verify.result_path` 与位于 `verify` 之后的 `zzz_marker`。调用方负责在用例结束时删除返回的目录。
 */
export function createLp(opts: LpOptions = {}): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'ol-layered-switch-')));
  const env = cleanEnv(opts.env ?? {});
  const init = cli(root, ['init', 'lp', '--locale', opts.locale ?? 'zh', '--ai-tool', opts.aiTool ?? 'claude-code'], env);
  if (init.status !== 0) throw new Error(`夹具 LP：init 失败\n${init.stdout}\n${init.stderr}`);
  const config = readConfig(root);
  delete config.zzz_marker;
  config.verify = { ...(config.verify ?? {}), result_path: 'logos/resources/verify/test-results.jsonl' };
  if (opts.layered !== undefined) config.verify.layered = opts.layered;
  config.zzz_marker = 'keep';
  opts.mutate?.(config);
  writeConfig(root, config);
  put(root, S01, table(['UT-S01-01', 'UT-S01-02']) + mainPathSection(['UT-S01-01']));
  put(root, 'logos/resources/test/core-S02-test-cases.md', table(['UT-S02-01']));
  if (opts.sync !== false) syncProject(root, env);
  return root;
}

export function syncProject(root: string, env: NodeJS.ProcessEnv = cleanEnv()): void {
  const sync = cli(root, ['sync'], env);
  if (sync.status !== 0) throw new Error(`夹具：sync 失败\n${sync.stdout}\n${sync.stderr}`);
}

export function git(root: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...GIT_ENV } });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} 失败：${r.stderr}`);
  return (r.stdout ?? '').trim();
}

/** 在 LP 上建立活跃提案：提交当前全部内容作为提案起点，再写 guard 与提案目录。返回提案 slug。 */
export function openProposalOnLp(root: string, slug = 'lp-change'): string {
  git(root, ['init', '-q']);
  git(root, ['add', '-A']);
  git(root, ['commit', '-qm', 'base']);
  const head = git(root, ['rev-parse', 'HEAD']);
  put(root, `logos/changes/${slug}/proposal.md`, `# 变更提案：${slug}\n`);
  put(root, 'logos/.openlogos-guard', JSON.stringify({ activeChange: slug, module: 'core', createdAt: '2026-11-28T00:00:00.000Z', baseRef: head }, null, 2));
  return slug;
}

// ───────────────────────────── 历史夹具 ─────────────────────────────

export type Layers = { expansion_level: string; execution_count: number; inside_result_count: number; outside_result_count: number };
export const L = (expansion_level: string, execution_count: number, inside_result_count: number, outside_result_count: number): Layers =>
  ({ expansion_level, execution_count, inside_result_count, outside_result_count });

let seq = 0;
/** 记录 R(…)：`minute` 越大越新；未写出的字段取合法的缺省值。 */
export function record(minute: number, over: Record<string, unknown> = {}): Record<string, any> {
  seq += 1;
  const mm = String(minute).padStart(2, '0');
  const kind = (over.kind as string) ?? 'verify';
  const runId = `20261128T11${mm}00000Z-${kind}-${String(seq).padStart(6, '0')}`;
  const base: Record<string, any> = {
    schema: 'openlogos/verification-run@1', run_id: runId, kind,
    started_at: `2026-11-28T11:${mm}:00.000Z`, finished_at: `2026-11-28T11:${mm}:30.000Z`,
    outcome: 'completed', gate: { result: 'PASS', reason: null }, error_code: null,
    proposal: { slug: 'demo-change', run_dir: `verify-runs/${runId}` },
    module_scope: null, verify_mode: null, attempted_slice_id: null, environment: null, deploy_id: null,
    counts: { defined: 3, executed: 3, passed: 3, failed: 0, skipped: 0, uncovered: 0 },
    failed_ids: [], skipped_ids: [], uncovered_ids: [],
    ...(kind === 'verify' ? { flaky_ids: [], level: 'proposal', platform: 'darwin-arm64' } : {}),
    result_source: 'executed', commit: { head: 'a'.repeat(40), dirty: false }, cli_version: '0.16.32', raw_location: 'proposal',
  };
  return { ...base, ...over };
}

export function writeHistory(root: string, records: Array<Record<string, any>>): void {
  for (const rec of records) put(root, `${HISTORY_DIR}/${rec.run_id}.json`, `${JSON.stringify(rec, null, 2)}\n`);
}

/** 就绪问题项中参与一致性比较的七个字段（`detail` 不作要求）。 */
export function sevenFields(items: any[]): any[] {
  return items.map(({ severity, code, field, file, id, line, problem }) => ({ severity, code, field, file, id, line, problem }));
}

export const blockersOf = (statusData: any): any[] => statusData.readiness.items.filter((i: any) => i.severity === 'blocker');
