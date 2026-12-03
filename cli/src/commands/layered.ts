/**
 * `openlogos layered status|enable|disable`（layered-status-enable，功能规格 §2.113；
 * spec/cli-json-output.md「`openlogos layered` 命令组」）。
 *
 * - `status` 只读：报告 CLI 版本、开关保护的安装状态、分层验收的生效配置、主链路小节、上一次验收的测试入口是否收窄，
 *   以及就绪问题清单。
 * - `enable` / `disable`：经与 `status` 相同的检查后，只把 `logos/logos.config.json` 的 `verify.layered.enabled`
 *   写为 true / false。判定顺序固定：配置可读 → 开关保护的安装检查 → 阻塞项 → 开关是否已是目标值 → 写入。
 *
 * 命令在项目根执行。CLI 自身不做审批：AI 发起的 enable / disable 由 guard 交宿主原生审批（§2.113.8）。
 */
import { existsSync, readFileSync } from 'node:fs';
import { previewLayeredPlan, type LayeredPlanPreview } from './verify.js';
import { computeReleaseDebt, releaseDebtLines, type ReleaseDebt, type ReleaseDebtReason } from '../lib/release-debt.js';
import { join } from 'node:path';
import { readLocale, t, type Locale } from '../i18n.js';
import { atomicWriteFile } from '../lib/gitignore-managed-block.js';
import { compareSharedVerifyConfig, moduleScopeEnabled, resolveProposalChangedFiles } from '../lib/verify-scope.js';
import { readProjectYaml } from '../lib/project-yaml.js';
import { makeEnvelope, makeErrorEnvelope, VERSION } from '../lib/json-output.js';
import {
  LAYERED_CONFIG_REL, checkSwitchProtection, probeReadiness, sharedPathEntriesOf, readLastRun, readRawLayeredConfig, runnerNotNarrowedItem,
  type HostTemplateSources, type InstallReason, type LastRunView, type LayeredConfigView, type MainPathView,
  type ManagedAssetsReport, type ReadinessItem,
} from '../lib/layered-check.js';
import type { HistoryWarning } from '../lib/verification-history.js';
import {
  findClaudePluginTemplateSource, findCursorPluginTemplateSource, findQoderPluginTemplateSource,
  findWorkBuddyPluginTemplateSource, findZCodePluginTemplateSource,
} from './init.js';

/** 各宿主随包模板的定位：与 init / sync 的部署使用同一组函数，安装检查不另维护一份映射。 */
export const HOST_TEMPLATE_SOURCES: HostTemplateSources = {
  claude: findClaudePluginTemplateSource,
  cursor: findCursorPluginTemplateSource,
  qoder: findQoderPluginTemplateSource,
  workbuddy: findWorkBuddyPluginTemplateSource,
  zcode: findZCodePluginTemplateSource,
};

export interface ManagedAssetsData extends ManagedAssetsReport { action: string | null }

export interface LayeredStatusData {
  cli_version: string;
  managed_assets: ManagedAssetsData;
  config: LayeredConfigView;
  main_path: MainPathView;
  last_run: LastRunView;
  readiness: { ready: boolean; items: ReadinessItem[] };
  warnings: LayeredStatusWarning[];
  /** layered-lite-tier（§2.118.7）：本次验收集合预览；分层未开启或没有活跃提案时为 null。 */
  plan: LayeredPlanPreview | null;
  /** layered-lite-tier（§2.118.8）：全量回归提醒；分层未开启时为 null，原因 `layered_disabled`。 */
  release_debt: ReleaseDebt | null;
  release_debt_reason: ReleaseDebtReason | null;
}

/** layered-two-tier-scope（§2.121.5）：残留的 `proposal_only` 已忽略，`tier` 为实际档位。 */
export interface ProposalOnlyIgnoredWarning { code: 'layered_proposal_only_ignored'; ids: string[]; tier: 'full' | 'lite' }
export type LayeredStatusWarning = HistoryWarning | ProposalOnlyIgnoredWarning;

class UsageError extends Error {}

const PROPOSAL_ONLY_REMOVED = '--proposal-only has been removed: layered verification now has two tiers; use --lite for the lite tier (this proposal\'s cases and the main-path cases) / --proposal-only 已删除：分层验收只有两个档位，简易档用 --lite（只执行本提案用例与主链路用例）';

/**
 * layered-two-tier-scope（§2.121.5，评审 code-r1 F5）：`openlogos layered` 的参数中出现已删除的 `--proposal-only` 时，
 * 在全局 `--help` / `--version` 分派之前按同一用法错误处理（退出码 1、标准输出为空、标准错误说明已删除）。
 * 由入口在分派全局帮助与版本之前调用；参数中没有该参数时直接返回。
 */
export function rejectRemovedLayeredFlags(args: string[]): void {
  if (!args.includes('--proposal-only')) return;
  console.error(`Error: ${PROPOSAL_ONLY_REMOVED}\n${t(readLocale(process.cwd()), 'layered.usage')}`);
  process.exit(1);
}

type SubCommand = 'status' | 'enable' | 'disable';
/** layered-lite-tier（§2.113.6）：`enable` 的目标档位。layered-two-tier-scope（§2.121.5）起只有两档。 */
export interface TierTarget { tier: 'full' | 'lite' }
const FULL_TIER: TierTarget = { tier: 'full' };
interface Parsed { sub: SubCommand; json: boolean; target: TierTarget }

/**
 * 参数解析：只接受一个子命令、`--format json|text`，以及 `enable` 的 `--lite`；其余一律按用法错误处理。
 * `--lite` 出现在 `status` / `disable` 上是用法错误（§2.113.1）。layered-two-tier-scope（§2.121.5）：`--proposal-only`
 * 已删除，出现在任何子命令上都是用法错误，错误说明写明它已删除、简易档用 `--lite`。
 */
function parseArgs(args: string[]): Parsed {
  let sub: string | null = null;
  let json = false;
  let lite = false;
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (token === '--lite') {
      lite = true;
    } else if (token === '--proposal-only') {
      throw new UsageError(PROPOSAL_ONLY_REMOVED);
    } else if (token === '--format') {
      const value = args[i + 1];
      if (value !== 'json' && value !== 'text') throw new UsageError(`--format must be json or text`);
      json = value === 'json';
      i += 1;
    } else if (token.startsWith('-')) {
      throw new UsageError(`unknown option: ${token}`);
    } else if (sub === null) {
      sub = token;
    } else {
      throw new UsageError(`unexpected argument: ${token}`);
    }
  }
  if (sub === null) throw new UsageError('missing subcommand');
  if (sub !== 'status' && sub !== 'enable' && sub !== 'disable') throw new UsageError(`unknown subcommand: ${sub}`);
  if (lite && sub !== 'enable') throw new UsageError('--lite is only valid with enable');
  return { sub, json, target: { tier: lite ? 'lite' : 'full' } };
}

/** §2.113.2：在 `root` 上组装 status 的全部数据；配置不可读时返回 null（`LAYERED_CONFIG_UNREADABLE`）。 */
export function buildLayeredStatus(root: string, locale: Locale, sources: HostTemplateSources = HOST_TEMPLATE_SOURCES): LayeredStatusData | null {
  const raw = readRawLayeredConfig(root);
  if (!raw.ok) return null;
  const probe = probeReadiness(root, raw.config);
  const protection = checkSwitchProtection(root, raw.config, sources);
  const { lastRun, warnings } = readLastRun(root);
  const notNarrowed = runnerNotNarrowedItem(lastRun);
  const items = notNarrowed ? [...probe.items, notNarrowed] : probe.items;
  const debt = probe.config.enabled ? computeReleaseDebt(root) : { release_debt: null, release_debt_reason: 'layered_disabled' as const };
  return {
    cli_version: VERSION,
    managed_assets: { ...protection, action: protection.ok ? null : t(locale, 'layered.syncAction') },
    config: probe.config,
    main_path: probe.mainPath,
    last_run: lastRun,
    readiness: { ready: !items.some(entry => entry.severity === 'blocker'), items },
    warnings: probe.proposalOnlyIgnored
      ? [...warnings, { code: 'layered_proposal_only_ignored', ids: [], tier: probe.config.tier }]
      : warnings,
    // 配置结构有误（verify / verify.layered 不是对象）时不计算预览：生效值按缺省即未开启
    plan: probe.config.enabled ? previewLayeredPlan(root) : null,
    release_debt: debt.release_debt,
    release_debt_reason: debt.release_debt_reason,
  };
}

function locate(entry: ReadinessItem): string {
  if (entry.file) return `${entry.file}${entry.line !== null ? `:${entry.line}` : ''}${entry.id ? ` ${entry.id}` : ''}${entry.problem ? ` (${entry.problem})` : ''}`;
  return entry.field ?? '';
}

function installReasonText(locale: Locale, reason: InstallReason): string {
  return t(locale, `layered.install.${reason}`);
}

function lastRunText(locale: Locale, lastRun: LastRunView): string {
  if (lastRun.result === 'narrowed') return t(locale, 'layered.lastRun.narrowed');
  if (lastRun.result === 'not_narrowed') return t(locale, 'layered.lastRun.notNarrowed');
  return t(locale, 'layered.lastRun.unknown', { reason: t(locale, `layered.reason.${lastRun.reason}`) });
}

function printStatusText(locale: Locale, data: LayeredStatusData): void {
  const yes = t(locale, 'layered.yes');
  const no = t(locale, 'layered.no');
  const lines: string[] = [];
  lines.push(t(locale, 'layered.title'));
  lines.push('');
  lines.push(`${t(locale, 'layered.section.version')}: ${data.cli_version}`);
  lines.push('');
  lines.push(t(locale, 'layered.section.install'));
  lines.push(`  ${t(locale, 'layered.install.ok')}: ${data.managed_assets.ok ? yes : no}`);
  lines.push(`  ${t(locale, 'layered.install.stamp')}: ${data.managed_assets.sync_stamp}`);
  if (!data.managed_assets.ok && data.managed_assets.reason) {
    lines.push(`  ${installReasonText(locale, data.managed_assets.reason)}`);
    for (const path of data.managed_assets.paths) lines.push(`    - ${path}`);
    if (data.managed_assets.action) lines.push(`  ${data.managed_assets.action}`);
  }
  lines.push('');
  lines.push(t(locale, 'layered.section.config'));
  lines.push(`  ${t(locale, 'layered.config.enabled')}: ${data.config.enabled ? yes : no}`);
  lines.push(`  ${t(locale, 'layered.config.tier')}: ${t(locale, `layered.tier.${data.config.tier}`)}${data.config.proposal_only ? ` (${t(locale, 'layered.config.proposalOnly')})` : ''}`);
  lines.push(`  main_path_max: ${data.config.main_path_max}`);
  lines.push(`  shared_paths (${t(locale, `layered.config.source.${data.config.shared_paths_source}`)}): ${data.config.shared_paths.length}`);
  // 逐条目渲染（按配置顺序）：同一 glob 写了多条时，每一行只标出它自己的覆盖场景
  for (const entry of sharedPathEntriesOf(data.config)) {
    lines.push(entry.coveredBy.length > 0
      ? `    - ${entry.path} → ${t(locale, 'layered.config.coveredBy')} ${entry.coveredBy.join(locale === 'zh' ? '、' : ', ')}`
      : `    - ${entry.path}`);
  }
  if (data.config.invalid_fields.length > 0) lines.push(`  ${t(locale, 'layered.config.invalid')}: ${data.config.invalid_fields.join(', ')}`);
  lines.push('');
  lines.push(t(locale, 'layered.section.mainPath'));
  lines.push(`  ${t(locale, 'layered.mainPath.count')}: ${data.main_path.count} / ${data.main_path.limit}`);
  for (const file of data.main_path.files) lines.push(`    - ${file}`);
  lines.push('');
  lines.push(t(locale, 'layered.section.lastRun'));
  lines.push(`  ${lastRunText(locale, data.last_run)}`);
  if (data.last_run.run_id) lines.push(`  run_id: ${data.last_run.run_id}`);
  if (data.last_run.result === 'not_narrowed') lines.push(`  ${t(locale, 'layered.lastRun.notNarrowedHint')}`);
  lines.push('');
  if (data.plan) {
    const plan = data.plan;
    lines.push(t(locale, 'layered.section.plan'));
    lines.push(`  ${t(locale, 'layered.plan.change')}: ${plan.active_change}`);
    lines.push(`  ${t(locale, 'layered.plan.expansion')}: ${plan.expansion.level}${plan.expansion.reasons.length > 0 ? ` (${plan.expansion.reasons.map(r => r.code).join(', ')})` : ''}`);
    if (!plan.available) lines.push(`  ${t(locale, 'layered.plan.unavailable', { reason: plan.reason ?? '' })}`);
    else {
      lines.push(`  ${t(locale, 'layered.plan.eligible')}: ${plan.eligible_test_ids!.length}${plan.verify_mode ? ` (${plan.verify_mode}${plan.attempted_slice_id ? ` ${plan.attempted_slice_id}` : ''})` : ''}`);
      if (plan.pending_test_ids!.length > 0) lines.push(`  ${t(locale, 'layered.plan.pending')}: ${plan.pending_test_ids!.length}`);
      if (plan.gate_block) lines.push(`  ${t(locale, 'layered.plan.gateBlock', { reason: plan.gate_block })}`);
    }
    lines.push(`  ${t(locale, 'layered.plan.readOnly')}`);
    lines.push('');
  }
  if (data.config.enabled) {
    lines.push(t(locale, 'releaseDebt.title'));
    for (const line of releaseDebtLines(locale, data)) lines.push(`  ${line}`);
    lines.push('');
  }
  lines.push(t(locale, 'layered.section.readiness'));
  const blockers = data.readiness.items.filter(entry => entry.severity === 'blocker');
  const notices = data.readiness.items.filter(entry => entry.severity === 'notice');
  if (blockers.length === 0) lines.push(`  ${t(locale, 'layered.readiness.none')}`);
  for (const entry of blockers) lines.push(`  [${t(locale, 'layered.readiness.blocker')}] ${entry.code} ${locate(entry)} — ${t(locale, `layered.fix.${entry.code}`)}`);
  for (const entry of notices) lines.push(`  [${t(locale, 'layered.readiness.notice')}] ${entry.code} ${locate(entry)}`.trimEnd());
  for (const warning of data.warnings) {
    lines.push('path' in warning ? `  ⚠ ${warning.code}: ${warning.path}` : `  ⚠ ${warning.code}: ${t(locale, `layered.tier.${warning.tier}`)}`);
  }
  console.log(lines.join('\n'));
}

// ───────────────────────────── enable / disable ─────────────────────────────

export type SwitchHint = 'runner_must_select_files' | 'main_path_empty' | 'layered_narrowing_off' | 'active_change_next_verify_full';

export interface SwitchData {
  enabled: boolean;
  /** 写入后的档位与「只跑本提案用例」的生效值；`disable` 为保留在配置中的生效值（§2.118.6）。 */
  tier: 'full' | 'lite';
  proposal_only: boolean;
  changed: boolean;
  previous_enabled: boolean | null;
  /** 写入前配置中的原值；字段不存在或取值非法时为 null。只在 `enable` 输出。 */
  previous_tier?: 'full' | 'lite' | null;
  previous_proposal_only?: boolean | null;
  config_path: string;
  main_path?: { count: number; limit: number };
  active_change: string | null;
  notices?: ReadinessItem[];
  hints: SwitchHint[];
}

export type SwitchOutcome =
  | { ok: true; data: SwitchData }
  | { ok: false; code: 'LAYERED_CONFIG_UNREADABLE' | 'LAYERED_WRITE_FAILED'; details: { path: string } }
  | { ok: false; code: 'LAYERED_SYNC_REQUIRED'; details: { reason: InstallReason; paths: string[]; action: string } }
  | { ok: false; code: 'LAYERED_NOT_READY'; details: { blockers: ReadinessItem[] } };

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * 「该提案此后的验收会扩大到全量」只在确有其事时给出（§2.113.6）：有活跃提案，且写入之后配置文件中影响验收的内容
 * 与该提案起点相比确有差异——与 verify 判断共享验收配置变化用的是同一比较。写入使配置回到提案起点的内容时不给。
 */
function configDiffersFromProposalBase(root: string): { slug: string | null; differs: boolean } {
  const base = resolveProposalChangedFiles(root);
  if (!base.ok) return { slug: base.slug, differs: false };
  return { slug: base.slug, differs: compareSharedVerifyConfig(root, base.baseRef, LAYERED_CONFIG_REL).kind === 'related' };
}

/**
 * §2.113.6 / §2.113.7：开启或关闭。判定顺序固定——配置可读 → 安装检查 → 阻塞项 → 是否已是目标值 → 写入；
 * 任一步拒绝时配置文件不被触碰（字节与修改时间不变）。
 *
 * layered-lite-tier（§2.113.6）：`enable` 写 `enabled`；目标为简易档时 `tier: "lite"`，目标为完整档时已有的
 * `tier` 键写回 `"full"`、没有该键不创建。layered-two-tier-scope（§2.121.5）：两种目标都删除残留的 `proposal_only` 键；
 * 主链路两项在两个档位下都是阻塞项。`disable` 只写 `enabled`，不动其他键。
 */
export function switchLayered(
  root: string, target: boolean, locale: Locale, sources: HostTemplateSources = HOST_TEMPLATE_SOURCES,
  write: (path: string, data: string) => void = atomicWriteFile,
  mode: TierTarget = FULL_TIER,
): SwitchOutcome {
  const raw = readRawLayeredConfig(root);
  if (!raw.ok) return { ok: false, code: 'LAYERED_CONFIG_UNREADABLE', details: { path: LAYERED_CONFIG_REL } };
  const config = raw.config;

  // 安装检查先于阻塞项与「已是目标值」：项目内的 guard 不是当前版本时不写配置
  const protection = checkSwitchProtection(root, config, sources);
  if (!protection.ok && protection.reason) {
    return {
      ok: false, code: 'LAYERED_SYNC_REQUIRED',
      details: { reason: protection.reason, paths: protection.paths, action: t(locale, 'layered.syncAction') },
    };
  }

  // 开启：按本次请求的目标档位判断主链路两项；关闭：按实际档位（它只看配置结构的两项，结论不受影响）
  const probe = probeReadiness(root, config);
  const blockers = probe.items.filter(entry => entry.severity === 'blocker'
    // 关闭不会让 verify 因主链路判 FAIL：只看配置结构的两项
    && (target || entry.code === 'verify_not_object' || entry.code === 'layered_not_object'));
  if (blockers.length > 0) return { ok: false, code: 'LAYERED_NOT_READY', details: { blockers } };

  const verify = isRecord(config.verify) ? config.verify : undefined;
  const layered = verify && isRecord(verify.layered) ? verify.layered : undefined;
  const current = layered?.enabled;
  const previous = typeof current === 'boolean' ? current : null;
  const previousTier = layered?.tier === 'full' || layered?.tier === 'lite' ? layered.tier : null;
  const previousProposalOnly = typeof layered?.proposal_only === 'boolean' ? layered.proposal_only : null;
  // 输出的档位：开启为目标档位，关闭为保留在配置中的生效值
  const outTier = target ? mode.tier : probe.config.tier;
  const mainPath = { count: probe.mainPath.count, limit: probe.mainPath.limit };
  const notices = probe.items.filter(entry => entry.severity === 'notice');
  const shape = (changed: boolean, activeChange: string | null, hints: SwitchHint[]): SwitchData => ({
    enabled: target, tier: outTier, proposal_only: false, changed, previous_enabled: previous,
    ...(target ? { previous_tier: previousTier, previous_proposal_only: previousProposalOnly } : {}),
    config_path: LAYERED_CONFIG_REL,
    ...(target ? { main_path: mainPath } : {}),
    active_change: activeChange,
    ...(target ? { notices } : {}),
    hints,
  });

  // 已是目标值：零写入。关闭时字段不存在（含 verify / verify.layered 不存在）同样视为未开启。
  // 开启时另须档位的生效值已是目标（已开启、没有 tier 字段的项目执行不带参数的 enable 属于这一情形）
  // layered-two-tier-scope：残留的 proposal_only 键要删除，不算已是目标值
  const hasLegacyProposalOnly = layered !== undefined && Object.prototype.hasOwnProperty.call(layered, 'proposal_only');
  const alreadyThere = target
    ? current === true && probe.config.tier === mode.tier && !hasLegacyProposalOnly
    : (current === false || current === undefined);
  if (alreadyThere) {
    const active = resolveProposalChangedFiles(root);
    const hints: SwitchHint[] = target && mainPath.count === 0 ? ['main_path_empty'] : [];
    return { ok: true, data: shape(false, active.slug, hints) };
  }

  // 只改一个字段：缺失的层级在所属对象末尾创建，其余键的取值与顺序不变
  const nextVerify: Record<string, unknown> = verify ?? {};
  const nextLayered: Record<string, unknown> = layered ?? {};
  nextLayered.enabled = target;
  if (target) {
    if (mode.tier === 'lite') nextLayered.tier = 'lite';
    else if (Object.prototype.hasOwnProperty.call(nextLayered, 'tier')) nextLayered.tier = 'full';
    delete nextLayered.proposal_only;
  }
  nextVerify.layered = nextLayered;
  config.verify = nextVerify;
  const path = join(root, ...LAYERED_CONFIG_REL.split('/'));
  const trailingNewline = existsSync(path) && readFileSync(path, 'utf8').endsWith('\n');
  try {
    write(path, `${JSON.stringify(config, null, 2)}${trailingNewline ? '\n' : ''}`);
  } catch {
    return { ok: false, code: 'LAYERED_WRITE_FAILED', details: { path: LAYERED_CONFIG_REL } };
  }

  const base = configDiffersFromProposalBase(root);
  const hints: SwitchHint[] = [];
  if (target) {
    hints.push('runner_must_select_files');
    if (mainPath.count === 0) hints.push('main_path_empty');
  } else {
    hints.push('layered_narrowing_off');
  }
  // §2.114.8：开启后走分层验收，验收配置变化不再使其扩大，不给这条提示；关闭后走未分层的验收，
  // 只在按模块限定范围已启用时 §2.96 才会因配置差异回落全量（未启用的项目关闭后本来就是全部用例）
  if (!target && base.slug && base.differs && moduleScopeEnabled(readProjectYaml(root).data?.modules ?? [])) {
    hints.push('active_change_next_verify_full');
  }
  return { ok: true, data: shape(true, base.slug, hints) };
}

function printSwitchText(locale: Locale, sub: 'enable' | 'disable', data: SwitchData): void {
  const lines: string[] = [];
  if (data.changed) lines.push(t(locale, sub === 'enable' ? 'layered.switch.enabled' : 'layered.switch.disabled', { path: data.config_path }));
  else lines.push(t(locale, sub === 'enable' ? 'layered.switch.alreadyEnabled' : 'layered.switch.alreadyDisabled'));
  if (sub === 'enable') lines.push(`  ${t(locale, 'layered.config.tier')}: ${t(locale, `layered.tier.${data.tier}`)}`);
  for (const hint of data.hints) lines.push(`  - ${t(locale, `layered.hint.${hint}`, { slug: data.active_change ?? '' })}`);
  for (const entry of data.notices ?? []) lines.push(`  [${t(locale, 'layered.readiness.notice')}] ${entry.code} ${locate(entry)}`.trimEnd());
  console.log(lines.join('\n'));
}

function failSwitch(locale: Locale, parsed: Parsed, outcome: Extract<SwitchOutcome, { ok: false }>): never {
  const messages: Record<typeof outcome.code, string> = {
    LAYERED_CONFIG_UNREADABLE: t(locale, 'layered.configUnreadable', { path: LAYERED_CONFIG_REL }),
    LAYERED_SYNC_REQUIRED: t(locale, 'layered.syncRequired'),
    LAYERED_NOT_READY: t(locale, 'layered.notReady'),
    LAYERED_WRITE_FAILED: t(locale, 'layered.writeFailed', { path: LAYERED_CONFIG_REL }),
  };
  const message = messages[outcome.code];
  if (parsed.json) {
    console.error(JSON.stringify(makeErrorEnvelope(`layered ${parsed.sub}`, outcome.code, message, { details: outcome.details })));
    process.exit(1);
  }
  const lines = [`Error: ${message}`];
  if (outcome.code === 'LAYERED_SYNC_REQUIRED') {
    lines.push(`  ${installReasonText(locale, outcome.details.reason)}`);
    for (const path of outcome.details.paths) lines.push(`    - ${path}`);
    lines.push(`  ${outcome.details.action}`);
  } else if (outcome.code === 'LAYERED_NOT_READY') {
    for (const entry of outcome.details.blockers) {
      lines.push(`  [${t(locale, 'layered.readiness.blocker')}] ${entry.code} ${locate(entry)} — ${t(locale, `layered.fix.${entry.code}`)}`);
    }
  }
  console.error(lines.join('\n'));
  process.exit(1);
}

export function layeredCommand(args: string[]): void {
  const root = process.cwd();
  const locale = readLocale(root);
  let parsed: Parsed;
  try {
    parsed = parseArgs(args);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    // 用法错误：用法写到标准错误，标准输出为空，以 1 退出，不输出信封
    console.error(`Error: ${error.message}\n${t(locale, 'layered.usage')}`);
    process.exit(1);
  }

  if (parsed.sub === 'enable' || parsed.sub === 'disable') {
    const outcome = switchLayered(root, parsed.sub === 'enable', locale, undefined, undefined, parsed.target);
    if (!outcome.ok) failSwitch(locale, parsed, outcome);
    if (parsed.json) console.log(JSON.stringify(makeEnvelope(`layered ${parsed.sub}`, outcome.data)));
    else printSwitchText(locale, parsed.sub, outcome.data);
    return;
  }

  const data = buildLayeredStatus(root, locale);
  if (!data) {
    const message = t(locale, 'layered.configUnreadable', { path: LAYERED_CONFIG_REL });
    if (parsed.json) {
      console.error(JSON.stringify(makeErrorEnvelope(`layered ${parsed.sub}`, 'LAYERED_CONFIG_UNREADABLE', message, {
        details: { path: LAYERED_CONFIG_REL },
      })));
    } else {
      console.error(`Error: ${message}`);
    }
    process.exit(1);
  }
  if (parsed.json) console.log(JSON.stringify(makeEnvelope('layered status', data)));
  else printStatusText(locale, data);
}
