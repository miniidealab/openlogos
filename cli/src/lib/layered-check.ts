/**
 * layered-status-enable（功能规格 §2.113）：`openlogos layered status|enable|disable` 共用的只读检查。
 *
 * 三件事，都不写任何文件：
 * 1. 配置结构与主链路的就绪检查（§2.113.3）——直接读 `logos/logos.config.json` 的原始 JSON，不经 `normalizeVerifyConfig`
 *    （后者把非对象的 `verify` 当作空对象，会掩盖类型错误）；
 * 2. 开关保护的安装检查（§2.113.8A）——同步戳 + 各宿主的 hook 运行文件与注册入口；
 * 3. 上一次验收的入口是否收窄（§2.113.4）——只判读最近一条提案级、非切片 checkpoint 的 verify 记录。
 *
 * `status` 报告这些结果，`enable` / `disable` 据同一结果决定是否拒绝；同一项目状态下三者看到的结论相同。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deriveManagedAssetsDiagnostic, readBundledAssetManifest } from './asset-manifest.js';
import { checkProjectHosts, isProjectHost } from './project-hosts.js';
import { QODER_PLUGIN_REL_DIR, WORKBUDDY_PLUGIN_REL_DIR, ZCODE_PLUGIN_REL_DIR, resolveConfiguredAiTools } from './ai-tool-adapter.js';
import { CLAUDE_ENGINE_REL, CLAUDE_HOOK_EVENT_SPECS, isClosedTableEntry } from './claude-hook-registry.js';
import {
  CURSOR_ENGINE_REL_FILE, CURSOR_HOOKS_REL_FILE, CURSOR_RUNTIME_REL_FILE, findCursorEngineSource,
} from './cursor-adapter.js';
import { readMainPathSet, type MainPathProblemCode } from './main-path.js';
import { normalizeLayeredConfig } from './verify-config.js';
import { readAllRuns, type HistoryLayersSummary, type HistoryWarning, type VerificationRun } from './verification-history.js';

export const LAYERED_CONFIG_REL = 'logos/logos.config.json';
export const SYNC_STAMP_REL = 'logos/.openlogos-sync.json';
const CLAUDE_GUARD_REL = '.claude/openlogos/bin/guard-check';
const CLAUDE_SETTINGS_REL = '.claude/settings.json';

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

// ───────────────────────────── 配置读取 ─────────────────────────────

export type RawConfigRead =
  | { ok: true; config: Record<string, unknown> }
  | { ok: false };

/** 读取配置文件原文：不存在、不是合法 JSON 或根不是对象时为 `ok: false`（`LAYERED_CONFIG_UNREADABLE`）。 */
export function readRawLayeredConfig(root: string): RawConfigRead {
  const path = join(root, ...LAYERED_CONFIG_REL.split('/'));
  if (!existsSync(path)) return { ok: false };
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as unknown;
    return isObj(parsed) ? { ok: true, config: parsed } : { ok: false };
  } catch {
    return { ok: false };
  }
}

// ───────────────────────────── 就绪检查 ─────────────────────────────

export type ReadinessSeverity = 'blocker' | 'notice';
export type ReadinessCode =
  | 'verify_not_object' | 'layered_not_object' | 'main_path_invalid' | 'main_path_over_limit'
  | 'layered_field_invalid' | 'runner_not_narrowed';

/** 就绪问题项：八个字段始终存在（spec/cli-json-output.md「共用对象：就绪问题项」）。 */
export interface ReadinessItem {
  severity: ReadinessSeverity;
  code: ReadinessCode;
  field: string | null;
  file: string | null;
  id: string | null;
  line: number | null;
  problem: MainPathProblemCode | null;
  detail: string;
}

export interface LayeredConfigView {
  enabled: boolean;
  /** layered-lite-tier（§2.118.9）：档位与「只跑本提案用例」的生效值；未开启时同样给出配置中保留的值。 */
  tier: 'full' | 'lite';
  proposal_only: boolean;
  main_path_max: number;
  shared_paths: string[];
  shared_paths_source: 'default' | 'config';
  /** 生效清单中带覆盖声明的条目（§2.114.8），按配置顺序；不检查场景是否存在。 */
  shared_path_coverage: Array<{ path: string; covered_by: string[] }>;
  invalid_fields: string[];
}

export interface MainPathView {
  count: number;
  limit: number;
  files: string[];
  problems: Array<{ file: string; id: string | null; code: MainPathProblemCode; line: number }>;
}

export interface ReadinessProbe {
  config: LayeredConfigView;
  mainPath: MainPathView;
  /** 阻塞项在前、提示在后；不含 `runner_not_narrowed`（由调用方按上一次验收的结论追加）。 */
  items: ReadinessItem[];
  /** layered-two-tier-scope（§2.121.5）：配置残留 `proposal_only` 且不是 false，由调用方给出 `layered_proposal_only_ignored`。 */
  proposalOnlyIgnored: boolean;
}

const item = (
  severity: ReadinessSeverity, code: ReadinessCode, detail: string,
  loc: Partial<Pick<ReadinessItem, 'field' | 'file' | 'id' | 'line' | 'problem'>> = {},
): ReadinessItem => ({
  severity, code, field: loc.field ?? null, file: loc.file ?? null, id: loc.id ?? null,
  line: loc.line ?? null, problem: loc.problem ?? null, detail,
});

/**
 * 文本输出用的逐条目覆盖声明（与生效清单一一对应、按配置顺序）。JSON 的 `shared_path_coverage` 只列带声明的条目，
 * 同一 glob 写了多条时无法据此还原每一行，故另存于此，不进入 JSON（§2.114.8）。
 */
const SHARED_PATH_ENTRIES = new WeakMap<LayeredConfigView, Array<{ path: string; coveredBy: string[] }>>();
export function sharedPathEntriesOf(view: LayeredConfigView): Array<{ path: string; coveredBy: string[] }> {
  return SHARED_PATH_ENTRIES.get(view) ?? view.shared_paths.map(path => ({ path, coveredBy: [] }));
}

/**
 * §2.113.3：配置结构与主链路的只读检查。
 * 阻塞项的判据与 verify 的 `main_path_invalid` / `main_path_over_limit` 相同（结构问题优先，另列超限）。
 *
 * layered-two-tier-scope（§2.121.5）：主链路两项在两个档位下都是阻塞项（原「只跑本提案用例时降为提示」随
 * `proposal_only` 删除）；残留的 `proposal_only` 只经 `proposalOnlyIgnored` 交给调用方给出警告。
 */
export function probeReadiness(root: string, config: Record<string, unknown>): ReadinessProbe {
  const blockers: ReadinessItem[] = [];
  const notices: ReadinessItem[] = [];

  const verifyRaw = config.verify;
  let layeredRaw: unknown;
  if (verifyRaw !== undefined && !isObj(verifyRaw)) {
    // verify 不是对象时，verify.layered 无从读取，不再报 layered_not_object
    blockers.push(item('blocker', 'verify_not_object', '`verify` exists but is not an object', { field: 'verify' }));
  } else if (isObj(verifyRaw)) {
    layeredRaw = verifyRaw.layered;
    if (layeredRaw !== undefined && !isObj(layeredRaw)) {
      blockers.push(item('blocker', 'layered_not_object', '`verify.layered` exists but is not an object', { field: 'verify.layered' }));
      layeredRaw = undefined;
    }
  }

  const normalized = normalizeLayeredConfig(layeredRaw);
  const invalidFields = [...normalized.invalid].sort();
  for (const field of invalidFields) {
    notices.push(item('notice', 'layered_field_invalid', `\`${field}\` has an invalid value; the default is used`, { field }));
  }
  const sharedFromConfig = isObj(layeredRaw) && layeredRaw.shared_paths !== undefined
    && !normalized.invalid.includes('verify.layered.shared_paths');
  const configView: LayeredConfigView = {
    enabled: normalized.enabled,
    tier: normalized.tier,
    proposal_only: normalized.proposalOnly,
    main_path_max: normalized.mainPathMax,
    shared_paths: [...normalized.sharedPaths],
    shared_paths_source: sharedFromConfig ? 'config' : 'default',
    shared_path_coverage: normalized.sharedPathEntries
      .filter(entry => entry.coveredBy.length > 0)
      .map(entry => ({ path: entry.path, covered_by: [...entry.coveredBy] })),
    invalid_fields: invalidFields,
  };
  SHARED_PATH_ENTRIES.set(configView, normalized.sharedPathEntries.map(entry => ({ path: entry.path, coveredBy: [...entry.coveredBy] })));

  const mainPath = readMainPathSet(root);
  const problems = mainPath.problems
    .map(p => ({ file: p.file, id: p.id, code: p.code, line: p.line }))
    .sort((a, b) => (a.file === b.file ? a.line - b.line : a.file < b.file ? -1 : 1));
  const mainPathSeverity: ReadinessSeverity = 'blocker';
  const mainPathItems: ReadinessItem[] = [];
  for (const p of problems) {
    mainPathItems.push(item(mainPathSeverity, 'main_path_invalid', `main path section problem: ${p.code}`, {
      file: p.file, id: p.id, line: p.line, problem: p.code,
    }));
  }
  if (mainPath.ids.length > normalized.mainPathMax) {
    mainPathItems.push(item(mainPathSeverity, 'main_path_over_limit',
      `main path cases ${mainPath.ids.length} exceed the limit ${normalized.mainPathMax}`));
  }
  blockers.push(...mainPathItems);

  return {
    config: configView,
    mainPath: { count: mainPath.ids.length, limit: normalized.mainPathMax, files: [...mainPath.files].sort(), problems },
    items: [...blockers, ...notices],
    proposalOnlyIgnored: normalized.proposalOnlyIgnored,
  };
}

// ───────────────────────────── 安装检查 ─────────────────────────────

export type InstallReason = 'stamp_missing' | 'stamp_stale' | 'stamp_invalid' | 'guard_asset_drift' | 'hook_not_registered';

/** `status` 的 `managed_assets`；`ok` 为 false 时 `reason` / `paths` 即 `LAYERED_SYNC_REQUIRED` 的 details。 */
export interface ManagedAssetsReport {
  ok: boolean;
  reason: InstallReason | null;
  paths: string[];
  sync_stamp: 'current' | 'missing' | 'stale' | 'invalid';
}

/** 各宿主随包模板的定位函数（与 init / sync 的部署映射同一来源，由命令层注入，避免本模块依赖命令实现）。 */
export interface HostTemplateSources {
  claude: () => string | null;
  cursor: () => string | null;
  qoder: () => string | null;
  workbuddy: () => string | null;
  zcode: () => string | null;
}

interface HostFinding { drift: string[]; unregistered: string[] }

/** 字节校验：目标存在且与随包副本逐字节一致；随包副本缺失时无法证明一致，同样判漂移。 */
function sameBytes(source: string | null, target: string): boolean {
  if (!source || !existsSync(source) || !existsSync(target)) return false;
  try { return readFileSync(source).equals(readFileSync(target)); } catch { return false; }
}

function readJson(path: string): unknown {
  try { return JSON.parse(readFileSync(path, 'utf8')) as unknown; } catch { return undefined; }
}

function checkFiles(root: string, source: string | null, pairs: Array<[string | null, string]>, out: HostFinding): void {
  for (const [from, rel] of pairs) {
    if (!sameBytes(source === null ? null : from, join(root, ...rel.split('/')))) out.drift.push(rel);
  }
}

/** Claude Code：guard-check 与事后检查引擎；`.claude/settings.json` 的 PreToolUse 托管条目。 */
function checkClaude(root: string, source: string | null): HostFinding {
  const out: HostFinding = { drift: [], unregistered: [] };
  checkFiles(root, source, [
    [source ? join(source, 'bin', 'guard-check') : null, CLAUDE_GUARD_REL],
    [source ? join(source, 'bin', 'guard-post-check.cjs') : null, CLAUDE_ENGINE_REL],
  ], out);
  const settings = readJson(join(root, ...CLAUDE_SETTINGS_REL.split('/')));
  const groups = isObj(settings) && isObj(settings.hooks) && Array.isArray(settings.hooks.PreToolUse) ? settings.hooks.PreToolUse : [];
  const spec = CLAUDE_HOOK_EVENT_SPECS.PreToolUse;
  // 按 sync 迁移完成后的有效覆盖范围判定（评审 code-r1 F2、code-r2 F2）：分组的 matcher 须是现行的托管 matcher，
  // 且分组内有封闭表中的 guard 条目。历史 matcher 只覆盖 Bash、不含 PowerShell，sync 会把它迁移到现行 matcher；
  // 迁移之前 PowerShell 工具的调用进不了 guard，不算已注册。条目还在、但分组只覆盖文件编辑工具时同理。
  const registered = groups.some(group => isObj(group) && typeof group.matcher === 'string' && group.matcher === spec.matcher
    && Array.isArray(group.hooks) && group.hooks.some(hook => isClosedTableEntry(hook, spec)));
  if (!registered) out.unregistered.push(CLAUDE_SETTINGS_REL);
  return out;
}

/** Cursor：runtime（入口兼判定脚本）与事后检查引擎；`.cursor/hooks.json` 的 beforeShellExecution 托管条目。 */
function checkCursor(root: string, source: string | null): HostFinding {
  const out: HostFinding = { drift: [], unregistered: [] };
  checkFiles(root, source, [
    [source ? join(source, 'hooks', 'runtime.cjs') : null, CURSOR_RUNTIME_REL_FILE],
    [source ? findCursorEngineSource(source) : null, CURSOR_ENGINE_REL_FILE],
  ], out);
  // 事件范围、入口与参数都按随包模板核对：模板 beforeShellExecution 下的每个条目须原样出现在项目的同一事件下
  if (!templateEntriesPresent(source ? join(source, 'hooks', 'hooks.json') : null, join(root, ...CURSOR_HOOKS_REL_FILE.split('/')), 'beforeShellExecution')) {
    out.unregistered.push(CURSOR_HOOKS_REL_FILE);
  }
  return out;
}

/** 键顺序无关的结构相等（注册条目的比较）。 */
function sameJson(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, index) => sameJson(item, b[index]));
  }
  if (isObj(a) && isObj(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(key => Object.prototype.hasOwnProperty.call(b, key) && sameJson(a[key], b[key]));
  }
  return a === b;
}

/**
 * 注册校验（评审 code-r1 F2）：随包模板在 `event` 下的每个条目（含分组的 matcher、命令、参数）都须原样出现在
 * 项目注册文件的同一事件下。只在文本里找得到入口片段不算：条目被挪到别的事件、或分组的 matcher 改成不覆盖
 * shell 工具时，宿主不会为开关调用触发 guard。模板读不到或该事件下没有条目时无法证明已注册，判未注册。
 */
function templateEntriesPresent(templatePath: string | null, targetPath: string, event: string): boolean {
  const entriesOf = (doc: unknown): unknown[] => (isObj(doc) && isObj(doc.hooks) && Array.isArray(doc.hooks[event]) ? doc.hooks[event] as unknown[] : []);
  const expected = templatePath ? entriesOf(readJson(templatePath)) : [];
  if (expected.length === 0) return false;
  const actual = entriesOf(readJson(targetPath));
  return expected.every(entry => actual.some(candidate => sameJson(entry, candidate)));
}

/**
 * 插件宿主（Qoder / WorkBuddy / ZCode）：项目内已部署插件副本的全部 hook 运行文件——注册指向的入口，
 * 加上入口加载的判定脚本；同一插件 `hooks/hooks.json` 的 PreToolUse 注册须与随包模板的分组逐项相同
 * （matcher 的事件范围、入口与 `guard` 参数）。
 */
function checkPlugin(root: string, source: string | null, relDir: string, runtimeFiles: string[]): HostFinding {
  const out: HostFinding = { drift: [], unregistered: [] };
  checkFiles(root, source, runtimeFiles.map(file => [source ? join(source, ...file.split('/')) : null, `${relDir}/${file}`]), out);
  const hooksRel = `${relDir}/hooks/hooks.json`;
  if (!templateEntriesPresent(source ? join(source, 'hooks', 'hooks.json') : null, join(root, ...hooksRel.split('/')), 'PreToolUse')) {
    out.unregistered.push(hooksRel);
  }
  return out;
}

/**
 * 配置中的 aiTool → 由 init / sync 在项目内部署 guard 的宿主。宿主集合与 sync 用同一套解析（评审 code-r1 F3）：
 * 字段缺省时按 `cursor`（sync 对存量配置的缺省值），`all` 由 `resolveConfiguredAiTools` 展开。
 *
 * 配置含未知取值时 sync 的严格解析会在任何写入之前失败（评审 code-r2 F3）：此时 `resolved` 为 false，调用方不得把
 * 这份配置解释为「保护已确认」。能识别的宿主仍照常检查——`all` 经注册表展开为全部部署 guard 的宿主，不因为同一份
 * 列表里另有未知取值而被丢弃。
 */
function guardedHosts(rawAiTool: unknown): { hosts: Array<keyof HostTemplateSources>; project: string[]; resolved: boolean } {
  const raw = rawAiTool ?? 'cursor';
  const map: Record<string, keyof HostTemplateSources> = {
    'claude-code': 'claude', cursor: 'cursor', qoder: 'qoder', workbuddy: 'workbuddy', zcode: 'zcode',
  };
  const all = Object.values(map);
  let ids: string[];
  let resolved = true;
  try {
    ids = resolveConfiguredAiTools(raw);
  } catch {
    resolved = false;
    // 逐项识别：all 展开为注册表中的全部宿主，已知取值保留，未知取值只影响 resolved
    ids = (Array.isArray(raw) ? raw : [raw]).flatMap(value => (value === 'all' ? resolveConfiguredAiTools('all') : typeof value === 'string' ? [value] : []));
  }
  const out = new Set(ids.map(id => map[id]).filter((host): host is keyof HostTemplateSources => host !== undefined));
  return { hosts: all.filter(host => out.has(host)), project: ids.filter(isProjectHost), resolved };
}

/**
 * §2.113.8A：开关保护的安装检查。同步戳为当前版本，且各宿主的全部 hook 运行文件与随包副本逐字节一致、注册入口在位。
 * 同时成立多个原因时取靠前的一个：stamp_missing、stamp_stale、stamp_invalid、guard_asset_drift、hook_not_registered。
 */
export function checkSwitchProtection(root: string, config: Record<string, unknown>, sources: HostTemplateSources): ManagedAssetsReport {
  let stamp: ManagedAssetsReport['sync_stamp'];
  try {
    stamp = deriveManagedAssetsDiagnostic(root, readBundledAssetManifest()).status;
  } catch {
    stamp = 'invalid';
  }

  const drift: string[] = [];
  const unregistered: string[] = [];
  const { hosts, project, resolved } = guardedHosts(config.aiTool);
  // 宿主配置无法解析：sync 对这份配置不会部署任何东西，未知宿主的 guard 无从定位、无法证明在位——与随包副本缺失时
  // 相同，按「无法证明一致」判为漂移，并指向配置文件。同步戳只比较资产哈希，不会因宿主列表的变化自动失效。
  if (!resolved) drift.push(LAYERED_CONFIG_REL);
  for (const host of hosts) {
    const source = sources[host]();
    const finding = host === 'claude' ? checkClaude(root, source)
      : host === 'cursor' ? checkCursor(root, source)
        : host === 'qoder' ? checkPlugin(root, source, QODER_PLUGIN_REL_DIR, ['hooks/runtime.mjs', 'hooks/runtime.cjs'])
          : host === 'workbuddy' ? checkPlugin(root, source, WORKBUDDY_PLUGIN_REL_DIR, ['hooks/runtime.mjs', 'hooks/runtime.cjs'])
            : checkPlugin(root, source, ZCODE_PLUGIN_REL_DIR, ['runtime/hook-runtime.js']);
    drift.push(...finding.drift);
    unregistered.push(...finding.unregistered);
  }

  const fail = (reason: InstallReason, paths: string[]): ManagedAssetsReport =>
    ({ ok: false, reason, paths: [...new Set(paths)].sort(), sync_stamp: stamp });
  if (stamp === 'missing') return fail('stamp_missing', [SYNC_STAMP_REL]);
  if (stamp === 'stale') return fail('stamp_stale', [SYNC_STAMP_REL]);
  if (stamp === 'invalid') return fail('stamp_invalid', [SYNC_STAMP_REL]);
  if (project.length) {
    const finding = checkProjectHosts(root, project);
    drift.push(...finding.drift);
    unregistered.push(...finding.unregistered);
  }
  if (drift.length > 0) return fail('guard_asset_drift', drift);
  if (unregistered.length > 0) return fail('hook_not_registered', unregistered);
  return { ok: true, reason: null, paths: [], sync_stamp: stamp };
}

// ───────────────────────────── 上一次验收 ─────────────────────────────

export type LastRunResult = 'narrowed' | 'not_narrowed' | 'unknown';
export type LastRunReason =
  | 'no_proposal_run' | 'run_aborted' | 'no_layers_summary' | 'not_executed' | 'results_reused'
  | 'expanded_to_full' | 'no_results';

export interface LastRunView {
  result: LastRunResult;
  reason: LastRunReason | null;
  run_id: string | null;
  started_at: string | null;
  proposal_slug: string | null;
  summary: HistoryLayersSummary | null;
}

/** §2.113.4「选哪一条」：按 readAllRuns 的顺序取第一条提案级、非切片 checkpoint 的 verify 记录；不向更早的记录回退。 */
export function selectLastProposalRun(runs: readonly VerificationRun[]): VerificationRun | null {
  return runs.find(run => run.kind === 'verify' && run.level === 'proposal' && run.verify_mode !== 'slice-checkpoint') ?? null;
}

/** §2.113.4「怎么判读」：九行自上而下取第一个成立的。集合外有结果即未收窄，不看集合内。 */
export function judgeLastRun(run: VerificationRun | null): LastRunView {
  if (!run) return { result: 'unknown', reason: 'no_proposal_run', run_id: null, started_at: null, proposal_slug: null, summary: null };
  const base = {
    run_id: run.run_id, started_at: run.started_at, proposal_slug: run.proposal?.slug ?? null,
    // 旧记录的摘要没有 tier：按完整档给出（§2.118.9）
    summary: run.layers ? { tier: run.layers.tier ?? 'full', ...run.layers } : null,
  };
  const unknown = (reason: LastRunReason): LastRunView => ({ result: 'unknown', reason, ...base });
  if (run.outcome === 'aborted') return unknown('run_aborted');
  if (!run.layers) return unknown('no_layers_summary');
  if (run.result_source === 'none') return unknown('not_executed');
  if (run.result_source === 'reused') return unknown('results_reused');
  if (run.layers.expansion_level === 'full') return unknown('expanded_to_full');
  if (run.layers.outside_result_count > 0) return { result: 'not_narrowed', reason: null, ...base };
  if (run.layers.inside_result_count > 0) return { result: 'narrowed', reason: null, ...base };
  return unknown('no_results');
}

export function readLastRun(root: string): { lastRun: LastRunView; warnings: HistoryWarning[] } {
  const { runs, warnings } = readAllRuns(root);
  return { lastRun: judgeLastRun(selectLastProposalRun(runs)), warnings };
}

/** `runner_not_narrowed` 提示（上一次验收的结论为未收窄时追加在清单末尾）。 */
export function runnerNotNarrowedItem(lastRun: LastRunView): ReadinessItem | null {
  if (lastRun.result !== 'not_narrowed') return null;
  return item('notice', 'runner_not_narrowed', `run ${lastRun.run_id} received results outside the verification set`);
}
