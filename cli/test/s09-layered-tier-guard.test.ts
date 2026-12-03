/**
 * S09 分层验收开关的档位参数（layered-lite-tier，切片 2）：guard 的审批提示按档位区分。
 *
 * 覆盖 UT-S09-529～UT-S09-534，对应场景「S09 分层验收开关的档位参数（layered-lite-tier）」Step 1～4、EX-9.57～EX-9.59，
 * 功能规格 §2.118.10，spec/pretooluse-guard.md「分层验收开关的档位参数（layered-lite-tier）」；
 * layered-two-tier-scope（§2.121.8）起简易档提示改为新文案、删除 --proposal-only 分支（UT-S09-530、533 修改，新增 UT-S09-549）。
 * 与既有 UT-S09-507～517 同一夹具形态：以真实 plugin/bin/guard-check 与构造的 PreToolUse 输入执行；
 * Cursor、qoder、workbuddy、zcode 以分发源 runtime 的函数层调用判定。用例只调用 guard 入口与适配层，不执行真实的开关命令。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S09）。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTempRoot, scaffoldProject } from './helpers.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const GUARD = resolve(HERE, '../../plugin/bin/guard-check');
const require = createRequire(import.meta.url);
const cursor = require(resolve(HERE, '../../plugin-cursor/hooks/runtime.cjs')) as {
  decideShell(root: string, command: string, platform?: string, opts?: Record<string, unknown>): { decision: string; reason?: string; userMessage?: string };
};
type Decide = { decideGuard(root: string, event: Record<string, unknown>): { decision: string; reason: string } };
const hosts: Record<string, Decide> = {
  qoder: require(resolve(HERE, '../../plugin-qoder/hooks/runtime.cjs')),
  workbuddy: require(resolve(HERE, '../../plugin-workbuddy/hooks/runtime.cjs')),
  zcode: require(resolve(HERE, '../../plugin-zcode/runtime/hook-runtime.js')),
};

const ENABLE = 'openlogos layered enable';
const DISABLE = 'openlogos layered disable';
const LITE = `${ENABLE} --lite`;
const LITE_PO = `${ENABLE} --lite --proposal-only`;
// layered-two-tier-scope（S09「分层验收开关两档测试」导言）：「简易档提示」的新取值；「只跑本提案用例提示」不再产生
const LITE_TEXT = '该命令会开启分层验收的简易档（提案级验收将只执行本提案用例与主链路用例，不评估受影响场景；全量回归须在发布前用 openlogos verify --release 完成）';
const LITE_TEXT_EN = "This command turns on the lite tier of layered verification (proposal-level verification will run only this proposal's cases and the main-path cases, without evaluating affected scenarios; full regression must be done before release with openlogos verify --release)";
const ENABLE_TEXT = '该命令会开启分层验收（提案级验收将只执行本提案、受影响与主链路用例）';
const DISABLE_TEXT = '该命令会关闭分层验收（提案级验收将恢复为项目原有的验收范围）';
const TIMEOUT = 120_000;

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

function cleanEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('OPENLOGOS_') || k === 'CLAUDE_PROJECT_DIR') delete env[k];
  return { ...env, ...extra };
}

/** 项目（缺省 launched、git 仓库）；proposal 为 true 时带活跃提案。 */
function project(opts: { lifecycle?: 'launched' | 'initial'; proposal?: boolean; locale?: 'zh' | 'en' } = {}): string {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  scaffoldProject(root, { locale: opts.locale ?? 'zh' });
  writeFileSync(join(root, 'logos/logos-project.yaml'), `project:\n  name: g\nmodules:\n  - id: core\n    name: Core\n    lifecycle: ${opts.lifecycle ?? 'launched'}\n`);
  if (opts.proposal) {
    mkdirSync(join(root, 'logos/changes/ship-it'), { recursive: true });
    writeFileSync(join(root, 'logos/changes/ship-it/proposal.md'), '# 变更提案：ship-it\n');
    writeFileSync(join(root, 'logos/.openlogos-guard'), JSON.stringify({ activeChange: 'ship-it', module: 'core' }));
  }
  const git = (args: string[]) => spawnSync('git', args, { cwd: root, encoding: 'utf-8' });
  git(['init', '-q']); git(['config', 'user.name', 't']); git(['config', 'user.email', 't@example.invalid']);
  git(['add', '-A']); git(['commit', '-qm', 'init']);
  return root;
}

function bash(root: string, command: string, mode?: string) {
  const input: Record<string, unknown> = {
    session_id: 's09-layered-tier', transcript_path: join(root, 't.jsonl'), cwd: root, hook_event_name: 'PreToolUse',
    tool_name: 'Bash', tool_input: { command }, tool_use_id: 'toolu_layered_tier',
  };
  if (mode !== undefined) input.permission_mode = mode;
  const r = spawnSync('bash', [GUARD], { input: JSON.stringify(input), cwd: root, encoding: 'utf-8', timeout: 30_000, env: cleanEnv({ CLAUDE_PROJECT_DIR: root }) });
  return { exitCode: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

function askReason(r: ReturnType<typeof bash>, label: string): string {
  expect(r.exitCode, `${label}\n${r.stderr}`).toBe(0);
  const out = JSON.parse(r.stdout.trim());
  expect(out.hookSpecificOutput.permissionDecision, label).toBe('ask');
  return out.hookSpecificOutput.permissionDecisionReason as string;
}

describe('S09 分层验收开关的档位参数 — Claude Code', () => {
  it('UT-S09-529: 带 --lite 的开启命令交宿主审批，提示写明简易档', () => {
    const root = project();
    for (const mode of ['default', 'acceptEdits']) {
      for (const cmd of [LITE, `cd ${root} && ${LITE}`, `${LITE} --format json`]) {
        const reason = askReason(bash(root, cmd, mode), `${mode} ${cmd}`);
        expect(reason, cmd).toContain(LITE_TEXT);
        expect(reason, cmd).toContain(cmd);
        expect(reason, cmd).not.toContain('只跑本提案用例');
        expect(reason, cmd).toContain('需要您确认后执行');
      }
    }
  }, TIMEOUT);

  it('UT-S09-530: 带已删除的 --proposal-only 时按有无 --lite 选择提示，与参数顺序无关（layered-two-tier-scope 修改）', () => {
    const root = project();
    const commands = [LITE_PO, `${ENABLE} --proposal-only --lite`, `${ENABLE} --format json --proposal-only --lite`];
    const stripped: string[] = [];
    for (const mode of ['default', 'acceptEdits']) {
      for (const cmd of commands) {
        const reason = askReason(bash(root, cmd, mode), `${mode} ${cmd}`);
        expect(reason, cmd).toContain(LITE_TEXT);
        expect(reason, cmd).toContain(cmd);
        expect(reason, cmd).not.toContain('只跑本提案用例');
        if (mode === 'default') stripped.push(reason.replace(cmd, '<cmd>'));
      }
    }
    // 三条命令的提示文字除命令原文外相同
    expect(new Set(stripped).size).toBe(1);
  }, TIMEOUT);

  it('UT-S09-549: 简易档审批提示的新文案（中英文）', () => {
    const zh = askReason(bash(project(), LITE, 'default'), 'zh');
    expect(zh).toBe(`${LITE_TEXT}（${LITE}），需要您确认后执行`);
    const en = askReason(bash(project({ locale: 'en' }), LITE, 'default'), 'en');
    expect(en).toBe(`${LITE_TEXT_EN} (${LITE}). It runs only after you confirm.`);
    for (const reason of [zh, en]) {
      expect(reason).not.toContain('已识别受影响场景');
      expect(reason).not.toContain('声明缺失或无效时不再扩大范围');
    }
  }, TIMEOUT);

  it('UT-S09-531: 不带 --lite 的形态与关闭命令沿用既有提示', () => {
    const root = project();
    for (const cmd of [ENABLE, `${ENABLE} --proposal-only`, `${ENABLE} --lite=1`, `${ENABLE} --liter`]) {
      const reason = askReason(bash(root, cmd, 'default'), cmd);
      expect(reason, cmd).toContain(ENABLE_TEXT);
      expect(reason, cmd).toContain(cmd);
      expect(reason, cmd).not.toContain('简易档');
    }
    for (const cmd of [DISABLE, `${DISABLE} --lite`]) {
      const reason = askReason(bash(root, cmd, 'default'), cmd);
      expect(reason, cmd).toContain(DISABLE_TEXT);
      expect(reason, cmd).not.toContain('简易档');
    }
  }, TIMEOUT);

  it('UT-S09-532: 新参数不构成放行理由', () => {
    const root = project();
    for (const mode of ['bypassPermissions', 'dontAsk', 'auto', 'plan', undefined]) {
      for (const cmd of [LITE, LITE_PO]) {
        const r = bash(root, cmd, mode);
        const label = `${mode ?? '缺失'} ${cmd}`;
        expect(r.exitCode, label).toBe(2);
        expect(r.stdout, label).not.toContain('"ask"');
        expect(r.stdout + r.stderr, label).toContain('宿主不会弹出确认');
      }
    }
    for (const cmd of [`${LITE} && openlogos verify`, `bash -c "${LITE_PO}"`]) {
      const r = bash(root, cmd, 'default');
      expect(r.exitCode, cmd).toBe(2);
      expect(r.stdout, cmd).not.toContain('"ask"');
      expect(r.stdout + r.stderr, cmd).toContain('分层验收开关命令必须单独执行');
    }
    // layered status 不受限
    const st = bash(root, 'openlogos layered status --format json', 'default');
    expect(st.exitCode).toBe(0);
    expect(st.stdout).not.toContain('permissionDecision');
    expect(st.stdout + st.stderr).not.toContain('分层验收');
  }, TIMEOUT);
});

describe('S09 分层验收开关的档位参数 — Cursor 与不能审批的宿主', () => {
  it('UT-S09-533: Cursor 同口径（layered-two-tier-scope 修改）', () => {
    const root = project();
    for (const [cmd, text] of [[LITE, LITE_TEXT], [LITE_PO, LITE_TEXT], [ENABLE, ENABLE_TEXT]] as const) {
      const d = cursor.decideShell(root, cmd, 'darwin');
      expect(d.decision, cmd).toBe('ask');
      expect(d.userMessage, cmd).toContain(text);
      expect(d.userMessage, cmd).toContain(cmd);
      expect(d.userMessage, cmd).not.toContain('只跑本提案用例');
    }
    // 不带 --lite 的提示不含简易档字样
    expect(cursor.decideShell(root, ENABLE, 'darwin').userMessage).not.toContain('简易档');
    const compound = cursor.decideShell(root, `${LITE} && openlogos verify`, 'darwin');
    expect(compound.decision).toBe('deny');
    expect(compound.reason).toContain('分层验收开关命令必须单独执行');
  }, TIMEOUT);

  it('UT-S09-534: qoder / workbuddy / zcode 对带新参数的命令同样拒绝', () => {
    const arms: Array<[string, string]> = [
      ['launched 无活跃提案', project()],
      ['launched 有活跃提案', project({ proposal: true })],
      ['initial', project({ lifecycle: 'initial' })],
    ];
    for (const host of ['qoder', 'workbuddy', 'zcode']) {
      const decide = (root: string, toolName: string, command: string) => {
        const toolInput = toolName === 'execute_command' ? { cmd: command } : { command };
        return hosts[host].decideGuard(root, { hookEventName: 'PreToolUse', toolName, toolInput, cwd: root });
      };
      const tools = host === 'qoder' ? ['Bash'] : ['Bash', 'execute_command'];
      for (const [label, root] of arms) {
        const configBefore = readFileSync(join(root, 'logos/logos.config.json'), 'utf8');
        for (const toolName of tools) {
          for (const command of [LITE, `${LITE_PO} --format json`, `bash -c "${LITE}"`]) {
            const d = decide(root, toolName, command);
            const where = `${host} ${label} ${toolName} ${command}`;
            expect(d.decision, where).toBe('deny');
            expect(d.reason, where).toContain('本宿主无法保证原生审批');
            expect(d.reason, where).toContain('请在终端执行');
            expect(d.reason, where).not.toContain('initial 生命周期不启用变更硬门禁');
          }
          const st = decide(root, toolName, 'openlogos layered status --format json');
          expect(st.reason, `${host} ${label} ${toolName} status`).not.toContain('分层验收开关');
          if (label === 'initial') expect(st.decision, `${host} initial status`).toBe('allow');
        }
        expect(readFileSync(join(root, 'logos/logos.config.json'), 'utf8'), `${host} ${label} 配置不变`).toBe(configBefore);
      }
    }
  }, TIMEOUT);
});
