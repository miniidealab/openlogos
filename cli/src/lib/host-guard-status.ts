import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolveConfiguredAiTools } from './ai-tool-adapter.js';
import { projectHostInstallation, type HostInstallation } from './project-hosts.js';
import type { Locale } from '../i18n.js';

const hosts = ['antigravity', 'pi'] as const;
type Host = typeof hosts[number];
type Session = 'unknown' | 'loaded' | 'checked' | 'expired' | 'error';
const installReasons = {
  invalid: 'install_invalid', missing: 'asset_missing', disabled: 'host_disabled', drift: 'asset_drift',
} as const;
const observations = {
  missing: ['unknown', 'not_observed'],
  invalid: ['error', 'evidence_invalid'],
  mismatch: ['unknown', 'session_mismatch'],
  fault: ['error', 'guard_error'],
  loaded: ['loaded', 'awaiting_check'],
  expired: ['expired', 'evidence_expired'],
} as const;
type Reason = typeof installReasons[keyof typeof installReasons] | typeof observations[keyof typeof observations][1]
  | 'partial_guard' | 'capability_unverified' | 'ready';
export interface HostGuard {
  installation: HostInstallation;
  session: Session;
  reason: Reason;
  unattended_ready: boolean;
}
export type HostGuards = Partial<Record<Host, HostGuard>>;
type Evidence = { kind: keyof typeof observations } | { kind: 'checked'; version: string | null; mode: string };
interface Capability {
  host: Host;
  version: string;
  mode: string;
  failClosed: boolean;
  finalInput: boolean;
}
// 经真机核验登记的宿主版本与模式白名单（Team #43，C02）。不能用项目配置、会话自报或环境变量扩充此表。
export const MEASURED_HOST_CAPABILITIES: readonly Capability[] = [
  { host: 'antigravity', version: '1.6.1', mode: 'project-hook', failClosed: true, finalInput: true },
  { host: 'pi', version: '1.10.0', mode: 'tui', failClosed: true, finalInput: true },
  { host: 'pi', version: '1.10.0', mode: 'rpc', failClosed: true, finalInput: true },
  { host: 'pi', version: '1.10.0', mode: 'print', failClosed: true, finalInput: true },
  { host: 'pi', version: '1.10.0', mode: 'json', failClosed: true, finalInput: true },
];
const measured: readonly Capability[] = MEASURED_HOST_CAPABILITIES;
const load = createRequire(import.meta.url);
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

function matchesMeasuredVersion(profileVersion: string, evidenceVersion: string | null): boolean {
  if (!evidenceVersion) return false;
  return profileVersion === evidenceVersion || sha256(profileVersion) === evidenceVersion;
}

export function evaluateHostGuard(host: Host, installation: HostInstallation, evidence: Evidence,
  capabilities: readonly Capability[] = measured): HostGuard {
  const result = (session: Session, reason: Reason): HostGuard => ({
    installation, session, reason, unattended_ready: installation === 'current' && session === 'checked' && reason === 'ready',
  });
  if (installation !== 'current') return result('unknown', installReasons[installation]);
  if (evidence.kind !== 'checked') {
    const [session, reason] = observations[evidence.kind];
    return result(session, reason);
  }
  const profile = capabilities.find(p =>
    p.host === host && p.mode === evidence.mode && matchesMeasuredVersion(p.version, evidence.version));
  if (!profile || !evidence.version || evidence.mode === 'unknown') return result('checked', 'capability_unverified');
  return result('checked', profile.failClosed === true && profile.finalInput === true ? 'ready' : 'partial_guard');
}

function inspect(root: string, host: Host): HostGuard {
  const installation = projectHostInstallation(root, host);
  if (installation !== 'current') return evaluateHostGuard(host, installation, { kind: 'missing' });
  try {
    // 始终加载随 CLI 分发的只读实现，绝不 require 项目下的模块。
    const reader = load('../../host-templates/evidence.cjs') as {
      observe(dir: string, name: Host, run?: string): Evidence;
    };
    return evaluateHostGuard(host, installation, reader.observe(root, host, process.env.OPENLOGOS_GUARD_RUN_ID));
  } catch { return evaluateHostGuard(host, installation, { kind: 'invalid' }); }
}

export function collectHostGuards(root: string, aiTool: unknown): HostGuards | undefined {
  const raw = Array.isArray(aiTool) ? aiTool : [aiTool];
  let selected: string[];
  let invalid = false;
  try { selected = resolveConfiguredAiTools(aiTool); }
  catch {
    invalid = true;
    selected = raw.includes('all') ? [...hosts] : raw.filter((t): t is string => typeof t === 'string');
  }
  const view: HostGuards = {};
  for (const host of hosts) {
    if (!selected.includes(host)) continue;
    view[host] = invalid ? evaluateHostGuard(host, 'invalid', { kind: 'missing' }) : inspect(root, host);
  }
  return Object.keys(view).length ? view : undefined;
}

const FAULT_REASONS = new Set<Reason>([
  'install_invalid', 'asset_missing', 'host_disabled', 'asset_drift',
  'evidence_invalid', 'session_mismatch', 'guard_error', 'evidence_expired',
]);

const guides: Record<Reason, [string, string]> = {
  install_invalid: ['安装配置不可读，请核对清单和配置。', 'Review the installation and configuration.'],
  asset_missing: ['缺少入口或运行文件，请核对安装并重新同步。', 'Check missing entry points and runtime files, then sync.'],
  host_disabled: ['入口已禁用，请检查宿主设置并重启。', 'Check disabled hooks or extensions and restart.'],
  asset_drift: ['文件或注册已变化，请核对后同步并重启。', 'Check changed files or registrations, sync and restart.'],
  not_observed: ['守卫已安装，尚未观测到本次会话，请核对启动关联、项目信任和入口。', 'Guard is installed; session not yet observed. Check launch association, project trust and entry points.'],
  evidence_invalid: ['记录不可用，请检查时间和运行目录。', 'Check the clock and runtime directory.'],
  session_mismatch: ['会话关联不唯一或不匹配，请重新启动并单独查询。', 'Restart and query the intended session separately.'],
  guard_error: ['守卫异常，请检查依赖并重启会话。', 'Check dependencies and restart the session.'],
  awaiting_check: ['守卫已加载并处于运行观测中，尚无工具检查记录。', 'Guard loaded and observing; awaiting a pre-tool check.'],
  evidence_expired: ['上次检查已过期，请核对本次会话和入口。', 'The last check expired. Review the active session and handler.'],
  partial_guard: ['守卫已安装并观测到工具检查（非故障）；异常时仍可能放行，请保留人工核对。', 'Guard is installed and observing checks (non-fault); errors may allow execution, keep manual review.'],
  capability_unverified: ['守卫已安装并观测到工具检查（非故障）；当前版本/模式尚未登记实测白名单，请保留人工核对。', 'Guard is installed and observing checks (non-fault); version/mode not yet in measured list, keep manual review.'],
  ready: ['守卫已就绪并观测到有效检查，仍须另核权限与授信。', 'Guard ready with observed checks. Verify trust and permissions separately.'],
};

export function hostGuardLines(view: HostGuards, locale: Locale): string[] {
  const zh = locale === 'zh';
  const lines = [zh ? '宿主守卫（安装和检查记录不代表已授信或已批准工具调用）'
    : 'Host guards (installation and checks do not imply trust or tool approval)'];
  for (const host of hosts) {
    const value = view[host];
    if (!value) continue;
    const { installation, session, reason, unattended_ready: ready } = value;
    const label = host === 'antigravity' ? 'Antigravity CLI' : 'Pi';
    const isFault = installation !== 'current' || FAULT_REASONS.has(reason);
    const tier = ready
      ? (zh ? '已就绪，可无人值守' : 'ready, unattended=true')
      : isFault
        ? (zh ? '故障阻断，不可无人值守' : 'blocked, unattended=false')
        : (zh ? '运行观测中，暂不可无人值守' : 'observing, unattended=false');
    lines.push(zh
      ? '  ' + label + '　安装 ' + installation + '，会话 ' + session + '，' + tier + '（' + reason + '）'
      : '  ' + label + '  installation=' + installation + ' session=' + session + ' state=' + tier + ' (' + reason + ')');
    lines.push('    ' + guides[reason][zh ? 0 : 1]);
    if (host === 'antigravity' && !isFault && reason !== 'partial_guard') lines.push(zh
      ? '    提示：项目 Hook 未加载或超过宿主超时时可能放行，可在 /hooks 核对加载状态。'
      : '    Note: a missing or timed-out project hook may allow execution. Verify loading in /hooks.');
  }
  return lines;
}
