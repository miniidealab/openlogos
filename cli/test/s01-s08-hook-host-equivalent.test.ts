/**
 * fix-hook-skill-vitest-e2big：SessionStart 托管识别封闭表的宿主等价行（RunLogos launcher，Team #23）。
 *
 * 覆盖 UT-S01-150、UT-S08-101（与 logos/resources/test/core-S01-test-cases.md「Claude hook 宿主等价行测试用例」、
 * core-S08-test-cases.md「sync 遇到 RunLogos SessionStart launcher 测试用例」对齐；规则见功能规格 §2.105.4「宿主等价行」、
 * spec/pretooluse-guard.md「hook 注册形态（规范性）」）。
 * init / sync 走真实命令入口（mockCwd + captureConsole）；结果由全局 OpenLogos reporter 写入
 * logos/resources/verify/test-results.jsonl。
 */
import { describe, it, expect } from 'vitest';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { init } from '../src/commands/init.js';
import { sync } from '../src/commands/sync.js';
import {
  CLAUDE_GUARD_HOOK_COMMAND, CLAUDE_PHASE_HOOK_COMMAND, CLAUDE_PHASE_HOOK_LEGACY_COMMAND, CLAUDE_POST_CHECK_COMMAND,
  CLAUDE_STOP_CHECK_COMMAND, RUNLOGOS_PHASE_LAUNCHER_COMMAND, RUNLOGOS_PHASE_LAUNCHER_REL,
} from '../src/lib/claude-hook-registry.js';
import { captureConsole, makeTempRoot, mockCwd } from './helpers.js';

type Hook = { type?: string; command?: string; timeout?: number };
type Group = { matcher?: string; hooks: Hook[] };
type Hooks = Record<string, Group[]>;

const LAUNCHER: Hook = { type: 'command', command: RUNLOGOS_PHASE_LAUNCHER_COMMAND };
const CURRENT: Hook = { type: 'command', command: CLAUDE_PHASE_HOOK_COMMAND };
const LEGACY: Hook = { type: 'command', command: CLAUDE_PHASE_HOOK_LEGACY_COMMAND };

const settingsPath = (base: string): string => join(base, '.claude', 'settings.json');
const raw = (base: string): string => readFileSync(settingsPath(base), 'utf-8');
const parsed = (base: string): Record<string, unknown> & { hooks: Hooks } => JSON.parse(raw(base));
const hooksOf = (base: string): Hooks => parsed(base).hooks;
function writeSettings(base: string, value: unknown): void {
  mkdirSync(join(base, '.claude'), { recursive: true });
  writeFileSync(settingsPath(base), JSON.stringify(value, null, 2));
}
/** 按 RunLogos 的做法放入 launcher 文件（内容任意，不执行）。 */
function putLauncherFile(base: string): void {
  mkdirSync(join(base, '.claude', 'openlogos', 'bin'), { recursive: true });
  writeFileSync(join(base, RUNLOGOS_PHASE_LAUNCHER_REL), '// launcher\n');
}

async function initClaude(base: string): Promise<void> {
  const restore = mockCwd(base);
  const cap = captureConsole();
  try { await init('demo', { locale: 'zh', aiTool: 'claude-code' }); } finally { cap.restore(); restore(); }
}
function runSync(base: string): void {
  const restore = mockCwd(base);
  const cap = captureConsole();
  try { sync(); } finally { cap.restore(); restore(); }
}

const count = (groups: Group[] | undefined, hook: Hook): number =>
  (groups ?? []).flatMap(g => g.hooks).filter(h => JSON.stringify(h) === JSON.stringify(hook)).length;

/** 其它四个托管事件的注册结果（与 SessionStart 的处理无关）。 */
function otherEvents(hooks: Hooks): unknown {
  return {
    pre: count(hooks.PreToolUse, { type: 'command', command: CLAUDE_GUARD_HOOK_COMMAND }),
    post: count(hooks.PostToolUse, { type: 'command', command: CLAUDE_POST_CHECK_COMMAND }),
    postFailure: count(hooks.PostToolUseFailure, { type: 'command', command: CLAUDE_POST_CHECK_COMMAND }),
    stop: count(hooks.Stop, { type: 'command', command: CLAUDE_STOP_CHECK_COMMAND }),
  };
}

async function withRoot(fn: (root: string) => Promise<void>): Promise<void> {
  const { root, cleanup } = makeTempRoot();
  try { await fn(root); } finally { cleanup(); }
}

describe('S01 Claude hook 宿主等价行', () => {
  it('UT-S01-150: 封闭表识别宿主等价行', async () => {
    const others: unknown[] = [];
    const expectSecondInitNoChange = async (root: string, label: string): Promise<void> => {
      const before = raw(root);
      await initClaude(root);
      expect(raw(root), `${label}：再次 init 零变化`).toBe(before);
      others.push(otherEvents(hooksOf(root)));
    };
    /** 按用户条目处理：launcher 条目原样保留，OpenLogos 标准分组被追加且唯一。 */
    const expectUserEntry = (root: string, label: string, launcherHook: Hook, launcherGroup: Group): void => {
      const session = hooksOf(root).SessionStart;
      expect(session, label).toContainEqual(launcherGroup);
      expect(count(session, launcherHook), label).toBe(1);
      expect(count(session, CURRENT), label).toBe(1);
      expect(session.some(g => g.matcher === undefined && g.hooks.length === 1 && JSON.stringify(g.hooks[0]) === JSON.stringify(CURRENT)), label).toBe(true);
    };

    // ① 只有 launcher 行，launcher 文件存在：SessionStart 字节不变，没有追加标准分组
    await withRoot(async root => {
      putLauncherFile(root);
      writeSettings(root, { hooks: { SessionStart: [{ hooks: [LAUNCHER] }] } });
      await initClaude(root);
      expect(hooksOf(root).SessionStart, '①').toEqual([{ hooks: [LAUNCHER] }]);
      expect(raw(root), '① SessionStart 片段字节不变').toContain(JSON.stringify({ SessionStart: [{ hooks: [LAUNCHER] }] }, null, 2).slice(1, -1).trim().split('\n')[0]);
      await expectSecondInitNoChange(root, '①');
    });
    // ② launcher 行与文件都在，另有排在前面的现行行分组与一条历史相对路径行：收敛为只剩 launcher
    await withRoot(async root => {
      putLauncherFile(root);
      writeSettings(root, { hooks: { SessionStart: [{ hooks: [CURRENT] }, { hooks: [LAUNCHER] }, { hooks: [LEGACY] }] } });
      await initClaude(root);
      expect(hooksOf(root).SessionStart, '②').toEqual([{ hooks: [LAUNCHER] }]);
      await expectSecondInitNoChange(root, '②');
    });
    // ③ 只有 launcher 行，launcher 文件不存在：按用户条目处理
    await withRoot(async root => {
      writeSettings(root, { hooks: { SessionStart: [{ hooks: [LAUNCHER] }] } });
      await initClaude(root);
      expectUserEntry(root, '③', LAUNCHER, { hooks: [LAUNCHER] });
      await expectSecondInitNoChange(root, '③');
    });
    // ④ launcher 路径是目录而不是普通文件：同 ③
    await withRoot(async root => {
      mkdirSync(join(root, RUNLOGOS_PHASE_LAUNCHER_REL), { recursive: true });
      writeSettings(root, { hooks: { SessionStart: [{ hooks: [LAUNCHER] }] } });
      await initClaude(root);
      expectUserEntry(root, '④', LAUNCHER, { hooks: [LAUNCHER] });
      await expectSecondInitNoChange(root, '④');
    });
    // ⑤ launcher 行带 timeout 字段（文件存在）：按用户条目处理
    await withRoot(async root => {
      putLauncherFile(root);
      const timed: Hook = { ...LAUNCHER, timeout: 30 };
      writeSettings(root, { hooks: { SessionStart: [{ hooks: [timed] }] } });
      await initClaude(root);
      expectUserEntry(root, '⑤', timed, { hooks: [timed] });
      await expectSecondInitNoChange(root, '⑤');
    });
    // ⑥ launcher 行位于带 matcher 的分组（文件存在）：按用户条目处理
    await withRoot(async root => {
      putLauncherFile(root);
      writeSettings(root, { hooks: { SessionStart: [{ matcher: 'startup', hooks: [LAUNCHER] }] } });
      await initClaude(root);
      expectUserEntry(root, '⑥', LAUNCHER, { matcher: 'startup', hooks: [LAUNCHER] });
      await expectSecondInitNoChange(root, '⑥');
    });
    // 其它四个托管事件的结果与各臂无关：都各有且只有一条现行托管条目
    for (const o of others) expect(o).toEqual({ pre: 1, post: 1, postFailure: 1, stop: 1 });
  });
});

describe('S08 sync 遇到 RunLogos SessionStart launcher', () => {
  it('UT-S08-101: sync 遇到 RunLogos SessionStart launcher：不重复追加，已重复时收敛，没有 launcher 文件时照常追加', async () => {
    /** init 后按 RunLogos 的做法整段改写 SessionStart；返回改写后、sync 前除 SessionStart 外的设置。 */
    const prepare = async (root: string, extraGroups: Group[], withFile: boolean): Promise<Record<string, unknown>> => {
      await initClaude(root);
      const settings = parsed(root);
      settings.hooks.SessionStart = [{ hooks: [LAUNCHER] }, ...extraGroups];
      writeFileSync(settingsPath(root), JSON.stringify(settings, null, 2));
      if (withFile) putLauncherFile(root);
      return restOf(root);
    };
    function restOf(root: string): Record<string, unknown> {
      const { hooks, ...rest } = parsed(root);
      const otherHooks: Hooks = { ...hooks };
      delete otherHooks.SessionStart;
      return { ...rest, hooks: otherHooks };
    }
    const syncTwice = (root: string, label: string): void => {
      runSync(root);
      const once = raw(root);
      runSync(root);
      expect(raw(root), `${label}：第二次 sync 零变化`).toBe(once);
    };

    // ① 有 launcher 文件：SessionStart 逐字等于改写后的内容，没有第二条
    await withRoot(async root => {
      const before = await prepare(root, [], true);
      const sessionBefore = JSON.stringify(hooksOf(root).SessionStart);
      runSync(root);
      expect(JSON.stringify(hooksOf(root).SessionStart), '①').toBe(sessionBefore);
      expect(restOf(root), '① 其余事件与 language 不变').toEqual(before);
      syncTwice(root, '①');
    });
    // ② 有 launcher 文件，SessionStart 末尾另有一个只含 OpenLogos 现行行的分组（既有的重复状态）：收敛为只剩 launcher
    await withRoot(async root => {
      const before = await prepare(root, [{ hooks: [CURRENT] }], true);
      runSync(root);
      expect(hooksOf(root).SessionStart, '②').toEqual([{ hooks: [LAUNCHER] }]);
      expect(restOf(root), '② 其余事件与 language 不变').toEqual(before);
      syncTwice(root, '②');
    });
    // ③ 没有 launcher 文件：launcher 行保留，OpenLogos 标准分组被追加且唯一
    await withRoot(async root => {
      const before = await prepare(root, [], false);
      runSync(root);
      const session = hooksOf(root).SessionStart;
      expect(session[0], '③ launcher 行保留').toEqual({ hooks: [LAUNCHER] });
      expect(count(session, LAUNCHER), '③').toBe(1);
      expect(count(session, CURRENT), '③ 标准分组唯一').toBe(1);
      expect(restOf(root), '③ 其余事件与 language 不变').toEqual(before);
      syncTwice(root, '③');
    });
  });
});
