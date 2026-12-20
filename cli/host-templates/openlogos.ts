import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent';

// 项目扩展不能代为授信。只接收宿主上下文中的会话与工作目录。
const guard = fileURLToPath(new URL('../../.agents/openlogos/guard.cjs', import.meta.url));
const load = createRequire(import.meta.url);
interface Ledger {
  begin(host: 'pi', session: string, mode: string, version?: string): object | undefined;
  finish(ticket: object, event: 'check' | 'fault' | 'close'): object | undefined;
}

function detectVersion(ctx: ExtensionContext): string | undefined {
  const fromCtx = 'version' in ctx && typeof (ctx as { version?: unknown }).version === 'string'
    ? (ctx as { version: string }).version.trim()
    : '';
  if (fromCtx) return fromCtx;
  if (typeof process.env.PI_VERSION === 'string' && process.env.PI_VERSION.trim()) {
    return process.env.PI_VERSION.trim();
  }
  try {
    const probe = spawnSync('pi', ['--version'], { encoding: 'utf8', timeout: 1500, windowsHide: true });
    if (!probe.error && probe.status === 0) {
      const line = String(probe.stdout || '').split(/\r?\n/).map(s => s.trim()).find(Boolean);
      if (line) return line;
    }
  } catch { /* 客户端版本探测失败时不阻断 session_start */ }
  return undefined;
}
interface Binding { id: string; cwd: string; ledger: Ledger; ticket?: object }
function record(current: Binding | undefined, event: 'check' | 'fault' | 'close') {
  if (!current?.ticket) return;
  if (!current.ledger.finish(current.ticket, event) && event === 'check') throw new Error(failure);
}
function fault(current: Binding | undefined) {
  try { record(current, 'fault'); } catch { /* 不能持久化也要返回阻断 */ }
}
const installed = new WeakSet();
const failure = '守卫故障：会话异常、依赖缺失或判定超时';

function check(ctx: ExtensionContext, event?: { toolName: string; toolCallId: string; input: unknown }) {
  const input = {
    host: 'pi', cwd: ctx.cwd, session: ctx.sessionManager.getSessionId(), start: !event,
    tool: event?.toolName, id: event?.toolCallId, args: event?.input,
  };
  const child = spawnSync('bun' in process.versions ? 'node' : process.execPath, [guard], {
    input: JSON.stringify(input), encoding: 'utf8', timeout: 3500, killSignal: 'SIGKILL', windowsHide: true,
  });
  if (child.error || child.status !== 0) throw new Error(failure);
  const result = JSON.parse(child.stdout);
  if (result.fault || typeof result.ok !== 'boolean'
      || (!result.ok && (typeof result.reason !== 'string' || !result.reason))) throw new Error(failure);
  return result;
}

export default function register(pi: ExtensionAPI) {
  if (installed.has(pi)) return;
  installed.add(pi);
  let binding: Binding | undefined;
  pi.on('session_start', (_event, ctx) => {
    const previous = binding;
    binding = undefined;
    // 同一会话重载可以用新代次替换损坏的旧记录，关闭失败不能阻止重新绑定。
    try { record(previous, 'close'); } catch { fault(previous); }
    try {
      const id = ctx.sessionManager.getSessionId();
      if (typeof id !== 'string' || !id.trim()) return;
      const ledger: Ledger = load('../../.agents/openlogos/evidence.cjs');
      const mode = 'mode' in ctx && typeof ctx.mode === 'string' ? ctx.mode : 'unknown';
      binding = { id, cwd: ctx.cwd, ledger, ticket: ledger.begin('pi', id, mode, detectVersion(ctx)) };
      if (binding.ticket && !check(ctx).context) throw new Error(failure);
    } catch {
      fault(binding);
      binding = undefined;
    }
  });
  const bound = (ctx: ExtensionContext) => binding && binding.id === ctx.sessionManager.getSessionId() && binding.cwd === ctx.cwd;
  pi.on('before_agent_start', (event, ctx) => {
    let info = failure;
    try {
      if (bound(ctx)) {
        const result = check(ctx);
        info = result.context || result.reason || failure;
      }
    } catch { fault(binding); }
    return { systemPrompt: (event.systemPrompt || '') + '\n\n' + info };
  });
  pi.on('tool_call', async (event, ctx) => {
    const current = binding;
    try {
      if (!bound(ctx)) return { block: true, reason: failure };
      if (!event) throw new Error(failure);
      const result = check(ctx, event);
      record(current, 'check');
      if (result.ok !== true) return { block: true, reason: result.reason || failure };
      if (result.confirm) {
        if (event.toolName !== 'bash' || typeof event.input.command !== 'string') return { block: true, reason: failure };
        const command = event.input.command;
        if (ctx.hasUI !== true || typeof ctx.ui?.confirm !== 'function'
            || await ctx.ui.confirm('OpenLogos 本次操作确认', command) !== true) {
          return { block: true, reason: '未取得本次确认，请本人在独立终端操作' };
        }
        if (binding !== current || !bound(ctx) || command !== event.input.command
            || check(ctx, event).confirm !== result.confirm) return { block: true, reason: '会话或操作已变化，请重新确认' };
        record(current, 'check');
      }
      // 继续宿主原有权限检查，不返回批准或替换参数。
    } catch {
      fault(current);
      return { block: true, reason: failure };
    }
  });
  pi.on('session_shutdown', (_event, ctx) => {
    const current = binding;
    try {
      if (ctx && !bound(ctx)) return;
      binding = undefined;
      record(current, 'close');
    } catch { fault(current); }
  });
}
