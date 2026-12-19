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
// D09 尚无经真机核验合格的版本。不能用项目配置、会话自报或环境变量扩充此表。
const measured: readonly Capability[] = [];
const load = createRequire(import.meta.url);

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
  if (host === 'antigravity' && evidence.mode === 'project-hook') return result('checked', 'partial_guard');
  const profile = capabilities.find(p => p.host === host && p.version === evidence.version && p.mode === evidence.mode);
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

const guides: Record<Reason, [string, string]> = {
  install_invalid: ['安装配置不可读，请核对清单和配置。', 'Review the installation and configuration.'],
  asset_missing: ['缺少入口或运行文件，请核对安装并重新同步。', 'Check missing entry points and runtime files, then sync.'],
  host_disabled: ['入口已禁用，请检查宿主设置并重启。', 'Check disabled hooks or extensions and restart.'],
  asset_drift: ['文件或注册已变化，请核对后同步并重启。', 'Check changed files or registrations, sync and restart.'],
  not_observed: ['未观测到本次会话，请核对启动关联、项目信任和入口。', 'Check the launch association, project trust and entry points.'],
  evidence_invalid: ['记录不可用，请检查时间和运行目录。', 'Check the clock and runtime directory.'],
  session_mismatch: ['会话关联不唯一或不匹配，请重新启动并单独查询。', 'Restart and query the intended session separately.'],
  guard_error: ['守卫异常，请检查依赖并重启会话。', 'Check dependencies and restart the session.'],
  awaiting_check: ['仅观察到加载，尚无工具检查。请核对写前入口。', 'Loaded without a tool check. Check the pre-tool handler.'],
  evidence_expired: ['上次检查已过期，请核对本次会话和入口。', 'The last check expired. Review the active session and handler.'],
  partial_guard: ['已观察到工具检查，异常时仍可能放行。请人工核对执行结果。', 'A tool check ran. Errors may allow execution. Check the outcome manually.'],
  capability_unverified: ['当前版本和运行模式尚无合格实测，请保留人工检查。', 'This version and mode have no qualifying device test. Keep manual checks enabled.'],
  ready: ['守卫前置已满足，仍须另核权限。', 'Guard prerequisites met. Check permissions separately.'],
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
    lines.push(zh
      ? '  ' + label + '　安装 ' + installation + '，会话 ' + session + '，' + (ready ? '可' : '不可') + '无人值守（' + reason + '）'
      : '  ' + label + '  installation=' + installation + ' session=' + session + ' unattended=' + ready + ' (' + reason + ')');
    lines.push('    ' + guides[reason][zh ? 0 : 1]);
    if (host === 'antigravity' && reason !== 'partial_guard') lines.push(zh
      ? '    项目 Hook 未运行或超时时可能放行，请在 /hooks 检查加载。'
      : '    A missing or timed-out project hook may allow execution. Check /hooks.');
  }
  return lines;
}
