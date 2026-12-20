'use strict';

const { spawnSync } = require('node:child_process');
const { join } = require('node:path');
const failure = { decision: 'deny', reason: '守卫故障：事件异常、依赖缺失或判定超时' };

function detectVersion(event) {
  for (const candidate of [event?.clientVersion, event?.version, process.env.ANTIGRAVITY_VERSION]) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }
  try {
    const probe = spawnSync('agy', ['--version'], { encoding: 'utf8', timeout: 1500, windowsHide: true });
    if (!probe.error && probe.status === 0) {
      const line = String(probe.stdout || '').split(/\r?\n/).map(s => s.trim()).find(Boolean);
      if (line) return line;
    }
  } catch { /* 客户端版本探测失败时不阻断 SessionStart */ }
  return undefined;
}

function handle(raw) {
  let ledger;
  let ticket;
  try {
    const event = JSON.parse(raw);
    const start = event.hookEventName === 'SessionStart';
    ledger = require('./evidence.cjs');
    ticket = start ? ledger.begin('antigravity', event.conversationId, 'project-hook', detectVersion(event))
      : ledger.capture('antigravity', event.conversationId);
    if (!start && event.hookEventName !== 'PreToolUse') throw new Error();
    const call = event.toolCall;
    const input = {
      host: 'antigravity', start, cwd: event.cwd, workspaces: event.workspacePaths,
      session: event.conversationId, tool: call?.name, args: call?.args, id: call?.id,
    };
    const child = spawnSync(process.execPath, [join(__dirname, 'guard.cjs')], {
      input: JSON.stringify(input), encoding: 'utf8', timeout: 3500, killSignal: 'SIGKILL', windowsHide: true,
    });
    if (child.error || child.status !== 0) throw new Error();
    const result = JSON.parse(child.stdout);
    if (result.fault || typeof result.ok !== 'boolean'
        || (!result.ok && (typeof result.reason !== 'string' || !result.reason))) throw new Error();
    if (start) {
      if (!result.ok || typeof result.context !== 'string' || !result.context) throw new Error();
      return { injectSteps: [{ systemMessage: { systemMessage: result.context } }] };
    }
    if (ticket && !ledger.finish(ticket, 'check')) return failure;
    if (!result.ok) return { decision: 'deny', reason: result.reason };
    if (result.confirm) return { decision: 'deny', reason: '此流程确认点须由本人在独立终端操作' };
    return { decision: 'allow' };
  } catch {
    try { if (ticket) ledger.finish(ticket, 'fault'); } catch { /* 记录不可写仍须按协议阻断 */ }
    return failure;
  }
}

// 宿主在非零退出时可能忽略 Hook，连标准输入未结束的情况也必须在宿主超时前作答。
let raw = '';
let sent = false;
const timer = setTimeout(() => finish(failure), 4000);
function finish(value) {
  if (sent) return;
  sent = true;
  clearTimeout(timer);
  process.stdin.destroy();
  process.stdout.write(JSON.stringify(value) + '\n');
}
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  raw += chunk;
  if (raw.length > 8 * 1024 * 1024) finish(failure);
});
process.stdin.on('error', () => finish(failure));
process.stdin.on('end', () => finish(handle(raw)));
