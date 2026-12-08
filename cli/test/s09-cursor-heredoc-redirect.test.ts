/**
 * cursor-heredoc-redirect-parse [code] 切片 1：Cursor 活跃提案下的 shell 重定向识别（Team #33；功能规格 §2.128；
 * spec/pretooluse-guard.md「Cursor hooks 部分强度门禁适配合同 > 事件字段归一化」）。
 *
 * 覆盖 UT-S09-592～599、ST-S09-229，与 logos/resources/test/core-S09-test-cases.md
 * 「S09 Cursor 活跃提案下的 shell 重定向识别测试（cursor-heredoc-redirect-parse）」严格对齐。
 * - 判定入口：运行时导出的完整入口 run('shell', …, { platform: 'darwin' })（beforeShellExecution 最终输出）；
 *   运行时装到夹具外临时目录，引擎可用时并置 openlogos-guard-post.cjs，缺失时只放运行时（屏蔽源码布局回落）。
 * - 旧版对照只读基线夹具 fixtures/cursor-redirect-baseline-0.16.47.json（提交 b011bfd7），不执行 git show，浅检出可运行。
 * - 只断言 hook 决策，不执行被判定的命令。
 * 测试结果由全局 OpenLogos reporter（vitest.config.ts 注册）写入 logos/resources/verify/test-results.jsonl。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ARMS, BASELINE_COMMIT, BASELINE_FILE_NAME, INPUTS, PS_INPUTS, SLUG,
  armInputs, buildProject, inputsSha256, installRuntime, legacyRedirectTarget, legacyTargetTruncated, materialize,
  runArmDetailedAsync, runInput,
} from './fixtures/cursor-redirect-cases.mjs';

type Result = { permission: string; exit: number; message: string | null };
type Runtime = { dir: string; hooks: string; mod: any; enginePath: string | null };
type Input = { id: string; command: string; cwd: 'root' | 'proposal' | 'none' };

const TIMEOUT = 300_000;
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
const RUNTIME_SRC = readFileSync(join(REPO, 'plugin-cursor', 'hooks', 'runtime.cjs'), 'utf8');
const ENGINE_SRC = readFileSync(join(REPO, 'plugin', 'bin', 'guard-post-check.cjs'), 'utf8');
const BASELINE = JSON.parse(readFileSync(join(HERE, 'fixtures', BASELINE_FILE_NAME), 'utf8'));
const BODY = "\nlabel = \"x\"\nprint(len(label) > 0)\nEOF";
const PLAN_DELTA_STEPS = ['writing', 'ready-to-delta', 'delta-writing', 'ready-to-merge'];
const requireCjs = createRequire(import.meta.url);

let available: Runtime;
let missing: Runtime;
beforeAll(() => {
  available = installRuntime(RUNTIME_SRC, ENGINE_SRC);
  missing = installRuntime(RUNTIME_SRC, null);
});
afterAll(() => {
  for (const rt of [available, missing]) if (rt) rmSync(rt.dir, { recursive: true, force: true });
});

const input = (id: string): Input => {
  const found = [...INPUTS, ...PS_INPUTS].find((x: Input) => x.id === id);
  if (!found) throw new Error(`未知输入 ${id}`);
  return found;
};

/** judge 之前让出一次事件循环（原因见夹具 runArmDetailedAsync：vitest RPC 60 秒超时）。 */
async function judgeYielding(step: string | null, item: Input, rt: Runtime = available, platform = 'darwin'): Promise<Result> {
  await new Promise(resolve => setImmediate(resolve));
  return judge(step, item, rt, platform);
}

function judge(step: string | null, item: Input, rt: Runtime = available, platform = 'darwin'): Result {
  const root = buildProject({ step });
  try {
    return runInput(rt, root, item, platform);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/** 基线夹具：先核对基线提交与固定输入集摘要，不一致即失败并提示重新生成。 */
function baseline(): Record<string, Result> {
  expect(BASELINE.baseline_commit, '基线提交不符：请以 gen-cursor-redirect-baseline.mjs 重新生成').toBe(BASELINE_COMMIT);
  expect(BASELINE.inputs_sha256, '固定输入集已变化：请以 gen-cursor-redirect-baseline.mjs 重新生成夹具').toBe(inputsSha256());
  return BASELINE.records;
}

/**
 * 与基线逐字对照。临时根含空格时，修复前文本规则在第一个空格处截断目标（code-r2 F4）：此时以同一路径上的旧版规则结果
 * 对照——permission、退出码与基线相同，原因中的 Target 为该规则在同一命令文本上取到的目标，其余各行与基线相同。
 */
function expectAsBaseline(key: string, now: Result, old: Result, command: string): void {
  if (!legacyTargetTruncated(command)) {
    expect(now, key).toEqual(old);
    return;
  }
  expect([now.permission, now.exit], key).toEqual([old.permission, old.exit]);
  expect(now.message, key).toBe(old.message?.replace(/\nTarget: [^\n]*/, `\nTarget: ${legacyRedirectTarget(command)}`));
}

function expectArmAsBaseline(rows: Record<string, { result: Result; command: string }>, old: Record<string, Result>, label: string): void {
  for (const [key, row] of Object.entries(rows)) expectAsBaseline(`${label} ${key}`, row.result, old[key], row.command);
}

function expectAllow(r: Result, label: string): void {
  expect(r.permission, `${label} ${r.message ?? ''}`).toBe('allow');
  expect(r.exit, label).toBe(0);
}

function expectDeny(r: Result, label: string, step: string, target?: string): void {
  expect(r.permission, label).toBe('deny');
  expect(r.exit, label).toBe(2);
  expect(r.message, label).toContain(`Active change: ${SLUG}`);
  expect(r.message, label).toContain(`Proposal step: ${step}`);
  if (target !== undefined) expect(r.message, label).toContain(`Target: ${target}\n`);
}

describe('S09 Cursor 活跃提案下的 shell 重定向识别（cursor-heredoc-redirect-parse）', () => {
  it('UT-S09-592: 只读 heredoc 与引号内 > 放行（#33 原例）', async () => {
    for (const step of PLAN_DELTA_STEPS) {
      for (const id of ['592-1', '592-2', '592-3']) expectAllow(await judgeYielding(step, input(id)), `${step} ${id}`);
    }
    // 对照：0.16.47 在 ready-to-delta 对原例拒绝，原因中的目标以 0) 开头
    const old = baseline()['available/ready-to-delta/592-1'];
    expect(old.permission).toBe('deny');
    expect(old.message).toMatch(/\nTarget: 0\)/);
  }, TIMEOUT);

  it('UT-S09-593: 输出重定向目标逐个判定', async () => {
    const step = 'ready-to-delta';
    expectAllow(await judgeYielding(step, input('593-1')), '593-1 提案 tasks.md');
    expectDeny(await judgeYielding(step, input('593-2')), '593-2 无空格', step, 'src/x');
    expectDeny(await judgeYielding(step, input('593-3')), '593-3 第二个目标', step, 'src/x');
    expectDeny(await judgeYielding(step, input('593-4')), '593-4 heredoc 外层', step, 'src/x.txt');
    expectDeny(await judgeYielding(step, input('593-5')), '593-5 命令替换内部', step, 'src/y');
    expectAllow(await judgeYielding(step, input('593-6')), '593-6 项目根之外');
  }, TIMEOUT);

  it('UT-S09-594: 写入信号组合：只替换重定向来源，混合写命令处理不变', async () => {
    for (const step of ['ready-to-delta', 'delta-writing', 'coding']) {
      expectAllow(await judgeYielding(step, input('592-1')), `${step} ① 纯正文比较`);
      expectAllow(await judgeYielding(step, input('593-1')), `${step} ② 正文比较加外层重定向`);
    }
    expectDeny(await judgeYielding('ready-to-delta', input('594-3')), 'ready-to-delta ③', 'ready-to-delta');
    expectDeny(await judgeYielding('delta-writing', input('594-3')), 'delta-writing ③', 'delta-writing');
    expectAllow(await judgeYielding('coding', input('594-3')), 'coding ③');
    const mixed = await judgeYielding('delta-writing', input('594-4'));
    expectAllow(mixed, 'delta-writing ④ 混合');
    expect(mixed).toEqual(baseline()['available/delta-writing/594-4']);
  }, TIMEOUT);

  it('UT-S09-595: heredoc 正文能否按字面忽略（接收方与可疑文本绑定同一正文）', async () => {
    for (const id of ['595-1', '595-6', '595-7', '595-10', '595-13', '595-14', '595-16']) expectAllow(await judgeYielding('ready-to-delta', input(id)), `ready-to-delta ${id}`);
    for (const id of ['595-2a', '595-2b', '595-3', '595-4', '595-5', '595-8', '595-9']) {
      expectDeny(await judgeYielding('ready-to-delta', input(id)), `ready-to-delta ${id}`, 'ready-to-delta');
    }
    // code-r1 F1：只改变赋值值的引用方式（LANG="C" 与 LANG=C），接收方仍为 bash，结论相同
    const quotedAssign = await judgeYielding('ready-to-delta', input('595-11'));
    const plainAssign = await judgeYielding('ready-to-delta', input('595-12'));
    expectDeny(quotedAssign, '595-11 LANG="C" bash', 'ready-to-delta');
    expect([quotedAssign.permission, quotedAssign.exit]).toEqual([plainAssign.permission, plainAssign.exit]);
    // code-r2 F1：追加赋值 LANG+="C" 同样识别为赋值前缀
    const appendAssign = await judgeYielding('ready-to-delta', input('595-15'));
    expectDeny(appendAssign, '595-15 LANG+="C" bash', 'ready-to-delta');
    expect([appendAssign.permission, appendAssign.exit]).toEqual([plainAssign.permission, plainAssign.exit]);
    for (const id of ['595-1', '595-2a', '595-2b', '595-3', '595-4', '595-5', '595-6', '595-7', '595-8', '595-9', '595-10', '595-11', '595-12', '595-13', '595-14', '595-15', '595-16']) {
      expectAllow(await judgeYielding('coding', input(id)), `coding ${id}`);
    }
  }, TIMEOUT);

  it('UT-S09-596: 安全白名单优先不变', async () => {
    const old = baseline();
    for (const id of ['596-1', '596-2', '596-3', '596-4']) {
      const r = await judgeYielding('ready-to-delta', input(id));
      expectAllow(r, id);
      expect(r, id).toEqual(old[`available/ready-to-delta/${id}`]);
    }
    expectDeny(await judgeYielding('ready-to-delta', input('596-5')), '596-5', 'ready-to-delta', 'src/a');
  }, TIMEOUT);

  it('UT-S09-597: 执行目录与 cd 决定相对目标', async () => {
    // code-r1 F4 夹具自检：含盘符与空格的 Windows 根目录生成的 Bash 文本，仍被共享解析器读作一个可确定的绝对目标
    const winRoot = 'C:\\Users\\Te ster\\work';
    const text = materialize(input('597-6').command, winRoot);
    expect(text).toBe("python3 gen.py > 'C:/Users/Te ster/work/src/x'");
    const outs = requireCjs(join(REPO, 'plugin', 'bin', 'guard-post-check.cjs')).parseShell(text).segments
      .flatMap((seg: any) => seg.redirects.filter((r: any) => r.out));
    expect(outs.map((r: any) => [r.target.text, r.target.dynamic])).toEqual([['C:/Users/Te ster/work/src/x', false]]);
    const step = 'ready-to-delta';
    expectAllow(await judgeYielding(step, input('597-1')), '① cwd 为提案目录');
    expectDeny(await judgeYielding(step, input('597-2')), '② cwd 为项目根', step, 'tasks.md');
    expectDeny(await judgeYielding(step, input('597-3')), '③ 只有 workspace_roots', step);
    expectAllow(await judgeYielding(step, input('597-4')), '④ cd 进入提案目录');
    expectDeny(await judgeYielding(step, input('597-5')), '⑤ cd 参数无法确定', step);
    expectDeny(await judgeYielding(step, input('597-6')), '⑥ 无 cwd 的绝对目标', step, 'src/x');
    expectDeny(await judgeYielding(step, input('597-7')), '⑦ 目标含变量', step);
    for (const id of ['597-1', '597-2', '597-3', '597-4', '597-5', '597-6', '597-7']) expectAllow(await judgeYielding('coding', input(id)), `coding ${id}`);
  }, TIMEOUT);

  it('UT-S09-598: 引擎不可用时与修复前逐字相同', async () => {
    const old = baseline();
    const arm = ARMS.find((a: { arm: string }) => a.arm === 'missing/ready-to-delta');
    // 引擎缺失
    const viaMissing = await runArmDetailedAsync(missing, arm);
    expectArmAsBaseline(viaMissing, old, '引擎缺失');
    expect(viaMissing['missing/ready-to-delta/592-1'].result.message).toMatch(/\nTarget: 0\)/);
    expect(viaMissing['missing/ready-to-delta/592-1'].result.message).not.toContain('openlogos sync');
    // 解析异常：引擎可用（git 夹具），但 parseShell 或 writeTargets 抛出异常；writeTargets 也被先于本判定的运行时目录检查调用，
    // 其异常按引擎不可用处理（code-r1 F3），完整 hook 入口的结论仍与 0.16.47 引擎缺失时相同
    const engine = requireCjs(available.enginePath as string);
    for (const fn of ['parseShell', 'writeTargets']) {
      const original = engine[fn];
      engine[fn] = () => { throw new Error(`注入：${fn} 异常`); };
      try {
        expectArmAsBaseline(await runArmDetailedAsync(available, arm), old, `${fn} 异常`);
      } finally {
        engine[fn] = original;
      }
    }
    // code-r2 F3：writeTargets 只在本事件的第一次调用抛错（前置运行时目录检查，或无该检查时的解析器路径），之后恢复正常；
    // 本事件仍按引擎不可用处理，结论与 0.16.47 引擎缺失时相同
    const originalWriteTargets = engine.writeTargets;
    let thrown = false;
    engine.writeTargets = (...args: unknown[]) => {
      if (!thrown) { thrown = true; throw new Error('注入：writeTargets 首次调用异常'); }
      return originalWriteTargets(...args);
    };
    try {
      expectArmAsBaseline(await runArmDetailedAsync(available, arm, { before: () => { thrown = false; } }), old, 'writeTargets 首次异常');
    } finally {
      engine.writeTargets = originalWriteTargets;
    }
    // code-r2 F4：含空格的临时根也经过引擎缺失分支，以同一路径上的旧版规则结果对照；新版的完整目标另行断言
    const spaced = buildProject({ step: 'ready-to-delta', prefix: 'ol s09 cr ' });
    try {
      const item = input('597-6');
      const command = materialize(item.command, spaced);
      expect(legacyTargetTruncated(command)).toBe(true);
      expectAsBaseline('含空格根 引擎缺失 597-6', runInput(missing, spaced, item), old['missing/ready-to-delta/597-6'], command);
      expectDeny(runInput(available, spaced, item), '含空格根 新版 597-6', 'ready-to-delta', 'src/x');
    } finally {
      rmSync(spaced, { recursive: true, force: true });
    }
    // 两种夹具对同一输入的结论差异如实记录
    const diff: Input[] = [];
    for (const item of armInputs(arm) as Input[]) {
      if ((await judgeYielding('ready-to-delta', item)).permission !== old[`missing/ready-to-delta/${item.id}`].permission) diff.push(item);
    }
    console.info(`[UT-S09-598] 引擎可用与缺失结论不同的输入：${diff.map((x: Input) => x.id).join('、') || '无'}`);
    expect(diff.map((x: Input) => x.id)).toContain('592-1');
  }, TIMEOUT);

  it('UT-S09-599: 不适用范围逐条不变', async () => {
    const old = baseline();
    for (const name of ['noproposal-git', 'noproposal-nogit', 'initial', 'win32/ready-to-delta']) {
      const arm = ARMS.find((a: { arm: string }) => a.arm === name);
      const now = await runArmDetailedAsync(available, arm);
      expect(Object.keys(now).length, name).toBe(armInputs(arm).length);
      expectArmAsBaseline(now, old, name);
    }
  }, TIMEOUT);
});

describe('S09 Cursor 活跃提案下的 shell 重定向识别端到端（cursor-heredoc-redirect-parse）', () => {
  it('ST-S09-229: 端到端：经 hook 子进程判定 #33 原例、越界重定向与提案子目录写入', () => {
    const root = buildProject({ step: 'ready-to-delta' });
    try {
      const hooks = join(root, '.cursor', 'hooks');
      mkdirSync(hooks, { recursive: true });
      const deployed = join(hooks, 'openlogos-runtime.cjs');
      copyFileSync(join(REPO, 'plugin-cursor', 'hooks', 'runtime.cjs'), deployed);
      copyFileSync(join(REPO, 'plugin', 'bin', 'guard-post-check.cjs'), join(hooks, 'openlogos-guard-post.cjs'));
      const proposalDir = join(root, 'logos', 'changes', SLUG);
      const listing = () => [readdirSync(join(root, 'src')).sort(), readdirSync(proposalDir).sort()];
      const before = listing();
      const events = [
        { command: `python3 - <<'EOF'${BODY}`, cwd: root },
        { command: `python3 - <<'EOF' > src/x.txt${BODY}`, cwd: root },
        { command: `python3 - <<'EOF' > tasks.md${BODY}`, cwd: proposalDir },
        { command: `python3 - <<'EOF' > tasks.md${BODY}`, cwd: undefined },
      ].map(e => JSON.stringify({ hook_event_name: 'beforeShellExecution', command: e.command, workspace_roots: [root], ...(e.cwd ? { cwd: e.cwd } : {}) }));
      // 主臂（各平台）：子进程加载部署副本，显式传 platform: 'darwin'，透传输出与退出码
      const mainScript = [
        'const m = require(process.argv[1]);',
        "let raw = ''; process.stdin.on('data', d => { raw += d; }).on('end', () => {",
        "  const r = m.run('shell', raw, process.argv[2], { platform: 'darwin' });",
        "  process.stdout.write(JSON.stringify(r.output) + '\\n'); process.exitCode = r.exitCode;",
        '});',
      ].join('\n');
      const viaMain = events.map(raw => spawnSync(process.execPath, ['-e', mainScript, deployed, root], { cwd: root, input: raw, encoding: 'utf8' }));
      const arms: Array<[string, typeof viaMain]> = [['主臂', viaMain]];
      if (process.platform !== 'win32') {
        arms.push(['宿主入口对照臂', events.map(raw => spawnSync(process.execPath, [deployed, 'shell'], { cwd: root, input: raw, encoding: 'utf8' }))]);
      } else {
        console.info('[ST-S09-229] skip 宿主入口对照臂：直接入口取宿主平台 win32，进入 PowerShell 分支，不在本用例范围');
      }
      for (const [name, results] of arms) {
        const out = results.map(r => ({ status: r.status, json: JSON.parse(r.stdout.trim().split('\n').pop() as string) }));
        expect(results[0].stdout.trim(), `${name} ①`).toBe('{"permission":"allow"}');
        expect(out[0].status, `${name} ①`).toBe(0);
        expect(out[1].json.permission, `${name} ②`).toBe('deny');
        expect(out[1].status, `${name} ②`).toBe(2);
        for (const field of ['user_message', 'agent_message']) {
          for (const part of [SLUG, 'ready-to-delta', 'src/x.txt']) expect(out[1].json[field], `${name} ② ${field}`).toContain(part);
        }
        expect(out[2].json.permission, `${name} ③`).toBe('allow');
        expect(out[2].status, `${name} ③`).toBe(0);
        expect(out[3].json.permission, `${name} ④`).toBe('deny');
        expect(out[3].status, `${name} ④`).toBe(2);
      }
      expect(listing(), 'hook 只给结论、不执行命令').toEqual(before);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, TIMEOUT);
});

describe('S09 Cursor 重定向识别安装态 smoke runner 的部署身份（cursor-heredoc-redirect-parse）', () => {
  // code-r1 F5 反例：部署编号与版本相同、回执提交与账本请求提交不同 → 前置判 fail，身份用例 SMOKE-core-460 失败
  it('smoke runner 反例：账本请求提交与回执提交不同时身份用例失败', async () => {
    const runner = await import('../../scripts/smoke-cursor-heredoc-redirect.js');
    const root = mkdtempSync(join(tmpdir(), 'ol-s09-cr-runner-'));
    try {
      const deployId = 'd-same';
      const ledger = { kind: 'deploy', slug: runner.SLUG, environment: 'test', result: 'done', deploy_id: deployId, ref: 'a'.repeat(40), ref_requested: 'a'.repeat(40) };
      const receipt = { deploy_id: deployId, result: 'done', environment: 'test', candidate_version: runner.APPROVED_VERSION, entry_realpath: '/x/dist/index.js', ref: 'b'.repeat(40) };
      mkdirSync(join(root, 'logos', '.openlogos-runtime', 'local-install'), { recursive: true });
      writeFileSync(join(root, 'logos', '.openlogos-runtime', 'deployments.jsonl'), `${JSON.stringify(ledger)}\n`);
      writeFileSync(join(root, 'logos', '.openlogos-runtime', 'local-install', 'last-deploy.json'), JSON.stringify(receipt));
      const mismatch = runner.deployedCandidate(root, runner.SLUG, () => runner.APPROVED_VERSION);
      expect(mismatch.problem).toContain(`账本 ref_requested=${'a'.repeat(40)}`);
      writeFileSync(join(root, 'logos', '.openlogos-runtime', 'local-install', 'last-deploy.json'), JSON.stringify({ ...receipt, ref: 'a'.repeat(40) }));
      expect(runner.deployedCandidate(root, runner.SLUG, () => runner.APPROVED_VERSION).receipt?.ledger_ref_requested).toBe('a'.repeat(40));
      // 身份用例直接以不一致的身份分派：判 fail，其余用例不执行
      const entry = join(REPO, 'cli', 'dist', 'index.js');
      const out = await runner.dispatchCases(entry, { ...receipt, entry_realpath: entry, ledger_ref_requested: 'a'.repeat(40) });
      expect(out.get('SMOKE-core-460').status).toBe('fail');
      expect(out.get('SMOKE-core-460').detail).toContain('请求提交与回执不一致');
      expect(out.get('SMOKE-core-461').executed).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, TIMEOUT);
});
