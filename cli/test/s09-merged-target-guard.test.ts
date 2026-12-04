/**
 * 写入时拦截与提示、生成指令（merged-target-protection，切片 slice-03-guard-instructions-release）。
 *
 * 覆盖 UT-S09-562～UT-S09-565、ST-S09-224，对应 `spec/pretooluse-guard.md`「合并目标判定」、功能规格 §2.123.8～§2.123.9、
 * `spec/agents-md.md`「合并后改规格只改 delta 的生成指令」与场景 S09「合并目标漂移的拦截与自愈」Step 1～14。
 *
 * 夹具 MT：`mktemp -d` 下 `git init` 的隔离 launched 项目（frontier 夹具 + 根 `spec/demo.md` + 新建场景文档），以本仓构建的
 * CLI 执行首次合并。guard 判定直接调用本仓 `plugin/bin/guard-check`（bash）与三个 JS 宿主运行时的 `decideGuard`，
 * 事后报告调用本仓 `plugin/bin/guard-post-check.cjs` 与 Cursor 运行时；生成指令以构建后的 CLI 在一次性项目中 init / sync。
 * 结果由 OpenLogos reporter 依 it 标题中的 ID 写入 logos/resources/verify/test-results.jsonl。
 */
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanupFixtureRoots, frontierFixture, invoke, put } from './frontier-fixture.js';
import { makeTempRoot } from './helpers.js';

vi.setConfig({ testTimeout: 120_000 });
afterAll(cleanupFixtureRoots);
const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../..');
const CLI = resolve(HERE, '../dist/index.js');
const GUARD_CHECK = join(REPO, 'plugin', 'bin', 'guard-check');
const POST_CHECK = join(REPO, 'plugin', 'bin', 'guard-post-check.cjs');
const require = createRequire(import.meta.url);
type GuardRuntime = { decideGuard(root: string, event: Record<string, unknown>): { decision: string; reason: string } };
const HOSTS: Record<string, GuardRuntime> = {
  zcode: require(join(REPO, 'plugin-zcode', 'runtime', 'hook-runtime.js')),
  qoder: require(join(REPO, 'plugin-qoder', 'hooks', 'runtime.cjs')),
  workbuddy: require(join(REPO, 'plugin-workbuddy', 'hooks', 'runtime.cjs')),
};
const cursor = require(join(REPO, 'plugin-cursor', 'hooks', 'runtime.cjs')) as {
  run(mode: string, raw: string, cwd: string): { output: { agent_message?: string }; exitCode: number };
};

const DEMO = 'spec/demo.md';
const TEST = 'logos/resources/test/core-S01-test-cases.md';
const CREATED = 'logos/resources/prd/3-technical-plan/2-scenario-implementation/core-S02-new.md';
const demoAfter = (version: string) => `# Demo\n\n## 一、规则\n\n${version}\n`;

type Fixture = ReturnType<typeof frontierFixture>;

function git(root: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}：${r.stderr}`);
  return r.stdout;
}

function commitAll(root: string, message: string): void {
  git(root, ['add', '-A']);
  git(root, ['commit', '-q', '--allow-empty', '-m', message]);
}

function writeDemoDelta(f: Fixture, version: string): void {
  put(f.root, `logos/changes/${f.slug}/deltas/${DEMO}`, `## MODIFIED — 一、规则\n\n${version}\n`);
}

function mergedMt(): Fixture {
  const f = frontierFixture();
  put(f.root, DEMO, '# Demo\n\n## 一、规则\n\n旧规则。\n');
  writeDemoDelta(f, '规则 v1。');
  put(f.root, `logos/changes/${f.slug}/deltas/prd/3-technical-plan/2-scenario-implementation/core-S02-new.md`, '## ADDED — 新场景\n\n第一版场景内容。\n');
  git(f.root, ['init', '-q']);
  git(f.root, ['config', 'user.email', 'fixture@example.com']);
  git(f.root, ['config', 'user.name', 'fixture']);
  git(f.root, ['config', 'commit.gpgsign', 'false']);
  commitAll(f.root, 'init');
  const r = invoke(['merge', f.slug, '--format', 'json'], f.root);
  expect(r.status, r.stderr).toBe(0);
  commitAll(f.root, 'merge');
  return f;
}

/** 项目内符号链接别名：alias.md → spec/demo.md，specalias → spec（评审 code-r1 F4 的共用向量）。 */
function addAliases(f: Fixture): void {
  symlinkSync('spec/demo.md', join(f.root, 'alias.md'));
  symlinkSync('spec', join(f.root, 'specalias'));
}

function setLocale(f: Fixture, locale: 'zh' | 'en'): void {
  const p = join(f.root, 'logos', 'logos.config.json');
  writeFileSync(p, `${JSON.stringify({ ...JSON.parse(readFileSync(p, 'utf8')), locale })}\n`);
}

function guardCheck(root: string, toolName: string, toolInput: Record<string, unknown>) {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.CLAUDE_PROJECT_DIR;
  const r = spawnSync('bash', [GUARD_CHECK], {
    input: JSON.stringify({ tool_name: toolName, tool_input: toolInput }), cwd: root, encoding: 'utf8', timeout: 30_000, env,
  });
  return { exitCode: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

function hostEvent(root: string, toolName: string, toolInput: Record<string, unknown>) {
  return { hookEventName: 'PreToolUse', toolName, toolInput, cwd: root };
}

const MERGED_ZH = '该文件是本提案已合并的规格目标';
const MERGED_EN = 'This file is a merged spec target of the current proposal';

interface Vector { label: string; tool: string; input: Record<string, unknown>; merged: boolean; delta?: string; prepare?: (f: Fixture) => void }

function vectors(f: Fixture): Vector[] {
  const deltaDemo = `logos/changes/${f.slug}/deltas/spec/demo.md`;
  const deltaTest = `logos/changes/${f.slug}/deltas/test/core-S01-test-cases.md`;
  return [
    { label: 'Edit 根 spec 目标', tool: 'Edit', input: { file_path: DEMO, old_string: '规则', new_string: '改' }, merged: true, delta: deltaDemo },
    { label: 'Write 根 spec 目标', tool: 'Write', input: { file_path: DEMO, content: 'x' }, merged: true, delta: deltaDemo },
    { label: 'MultiEdit 根 spec 目标', tool: 'MultiEdit', input: { file_path: DEMO, edits: [] }, merged: true, delta: deltaDemo },
    { label: 'NotebookEdit 根 spec 目标', tool: 'NotebookEdit', input: { notebook_path: DEMO, new_source: 'x' }, merged: true, delta: deltaDemo },
    { label: 'Write 含 .. 的路径', tool: 'Write', input: { file_path: './spec/../spec/demo.md', content: 'x' }, merged: true, delta: deltaDemo },
    { label: 'Write 资源目标', tool: 'Write', input: { file_path: TEST, content: 'x' }, merged: true, delta: deltaTest },
    // 评审 code-r1 F4：经项目内符号链接访问合并目标（文件别名与目录别名）与规范路径同判
    { label: 'Write 文件符号链接别名', tool: 'Write', input: { file_path: 'alias.md', content: 'x' }, merged: true, delta: deltaDemo },
    { label: 'Edit 目录符号链接别名', tool: 'Edit', input: { file_path: 'specalias/demo.md', old_string: '规则', new_string: '改' }, merged: true, delta: deltaDemo },
    { label: 'Write 本提案 delta', tool: 'Write', input: { file_path: deltaDemo, content: 'x' }, merged: false },
    { label: 'Write 非合并目标', tool: 'Write', input: { file_path: 'spec/other.md', content: 'x' }, merged: false },
    {
      label: 'SPEC_MERGED 非法 JSON', tool: 'Write', input: { file_path: DEMO, content: 'x' }, merged: false,
      prepare: g => writeFileSync(join(g.proposalDir, 'SPEC_MERGED'), '{ not json'),
    },
    {
      label: 'SPEC_MERGED 缺失', tool: 'Write', input: { file_path: DEMO, content: 'x' }, merged: false,
      prepare: g => rmSync(join(g.proposalDir, 'SPEC_MERGED')),
    },
  ];
}

/** 每个向量各用一份全新夹具时开销过大：只有带 prepare 的向量另建夹具。 */
function fixtureFor(base: Fixture, v: Vector): Fixture {
  if (!v.prepare) return base;
  const g = mergedMt();
  v.prepare(g);
  return g;
}

describe('S09 合并目标漂移的拦截与自愈测试（merged-target-protection）', () => {
  it('UT-S09-562：Claude Code guard 拒绝直接写合并目标', () => {
    const f = mergedMt();
    addAliases(f);
    for (const v of vectors(f)) {
      const g = fixtureFor(f, v);
      const r = guardCheck(g.root, v.tool, v.input);
      const text = `${r.stdout}\n${r.stderr}`;
      if (v.merged) {
        expect(r.exitCode, `${v.label}：${text}`).toBe(2);
        expect(text, v.label).toContain(MERGED_ZH);
        expect(text, v.label).toContain(v.delta!);
        expect(text, v.label).toContain(`openlogos merge ${f.slug}`);
        expect(text, v.label).not.toContain('deltas/logos/');
        expect(JSON.parse(r.stdout).reason, v.label).toContain(v.delta!);
      } else {
        expect(text, v.label).not.toContain(MERGED_ZH);
        expect(r.exitCode, `${v.label}：${text}`).toBe(0);
      }
    }
    // en 文案：根 spec 目标与资源目标都给出可合并的 delta 路径
    setLocale(f, 'en');
    for (const [target, delta] of [[DEMO, `logos/changes/${f.slug}/deltas/spec/demo.md`], [TEST, `logos/changes/${f.slug}/deltas/test/core-S01-test-cases.md`]]) {
      const r = guardCheck(f.root, 'Write', { file_path: target, content: 'x' });
      expect(r.exitCode).toBe(2);
      expect(r.stderr).toContain(MERGED_EN);
      expect(r.stderr).toContain(`After merge, edit ${delta} and let the incremental merge (openlogos merge ${f.slug}) write it`);
      expect(r.stderr).not.toContain('deltas/logos/');
    }
  });

  it('UT-S09-563：ZCode / Qoder / WorkBuddy 与 Claude Code 同判', () => {
    const f = mergedMt();
    addAliases(f);
    for (const v of vectors(f)) {
      const g = fixtureFor(f, v);
      const claude = guardCheck(g.root, v.tool, v.input);
      const claudeMerged = `${claude.stdout}${claude.stderr}`.includes(MERGED_ZH);
      for (const [host, runtime] of Object.entries(HOSTS)) {
        const result = runtime.decideGuard(g.root, hostEvent(g.root, v.tool, v.input));
        const merged = result.reason.includes(MERGED_ZH);
        // 合并目标规则的结论与 Claude Code 相同；命中时一律拒绝、原因含同一 delta 路径
        expect(merged, `${host} ${v.label}`).toBe(claudeMerged);
        if (merged) {
          expect(result.decision, `${host} ${v.label}`).toBe('deny');
          expect(result.reason, `${host} ${v.label}`).toContain(v.delta!);
          expect(`${claude.stdout}${claude.stderr}`, v.label).toContain(v.delta!);
        }
      }
    }
    setLocale(f, 'en');
    for (const [host, runtime] of Object.entries(HOSTS)) {
      const r = runtime.decideGuard(f.root, hostEvent(f.root, 'Write', { file_path: TEST, content: 'x' }));
      expect(r.decision, host).toBe('deny');
      expect(r.reason, host).toContain(MERGED_EN);
      expect(r.reason, host).toContain(`logos/changes/${f.slug}/deltas/test/core-S01-test-cases.md`);
    }
  });

  it('UT-S09-564：Bash 写入与 Cursor 编辑的事后报告', () => {
    const postCheck = (root: string, command: string) => spawnSync(process.execPath, [POST_CHECK, 'check'], {
      input: JSON.stringify({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command } }),
      cwd: root, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    });
    // ① Claude Code 事后检查：Bash 改写合并目标后报告目标与 --restore-drift，不撤销修改
    const f = mergedMt();
    writeFileSync(join(f.root, DEMO), demoAfter('规则 经 Bash 改写。'));
    const r1 = postCheck(f.root, `printf x > ${DEMO}`);
    expect(r1.status, r1.stderr).toBe(2);
    expect(r1.stderr).toContain('合并目标已被直接修改');
    expect(r1.stderr).toContain(DEMO);
    expect(r1.stderr).toContain(`openlogos merge ${f.slug} --restore-drift`);
    expect(JSON.parse(r1.stdout).reason).toContain(DEMO);
    expect(readFileSync(join(f.root, DEMO), 'utf8')).toBe(demoAfter('规则 经 Bash 改写。'));
    // 同一内容不重复报告
    const again = postCheck(f.root, 'echo hi');
    expect(again.stderr).not.toContain('合并目标已被直接修改');

    // ② Cursor afterFileEdit：编辑合并目标后报告
    const g = mergedMt();
    writeFileSync(join(g.root, DEMO), demoAfter('规则 经 Cursor 编辑。'));
    const edit = cursor.run('edit', JSON.stringify({ hook_event_name: 'afterFileEdit', file_path: DEMO, cwd: g.root }), g.root);
    expect(edit.exitCode).toBe(0);
    expect(edit.output.agent_message).toContain(DEMO);
    expect(edit.output.agent_message).toContain('--restore-drift');
    expect(readFileSync(join(g.root, DEMO), 'utf8')).toBe(demoAfter('规则 经 Cursor 编辑。'));

    // ③ 只改 delta：不报告合并目标漂移
    const h = mergedMt();
    writeDemoDelta(h, '规则 v2。');
    const r3 = postCheck(h.root, 'echo ok');
    expect(r3.stderr).not.toContain('合并目标已被直接修改');
    expect(r3.status).toBe(0);
    const edit3 = cursor.run('edit', JSON.stringify({ hook_event_name: 'afterFileEdit', file_path: `logos/changes/${h.slug}/deltas/${DEMO}`, cwd: h.root }), h.root);
    expect(edit3.output.agent_message ?? '').not.toContain('merged spec target');
  });

  it('UT-S09-565：生成指令与技能写明「合并之后改规格只改 delta」', () => {
    const spec = readFileSync(join(REPO, 'spec', 'agents-md.md'), 'utf8');
    const section = spec.slice(spec.indexOf('## 合并后改规格只改 delta 的生成指令（merged-target-protection）'));
    const verbatim = (locale: 'zh' | 'en') => {
      const after = section.slice(section.indexOf(locale === 'zh' ? 'zh 文案（逐字' : 'en 文案（逐字'));
      const start = after.indexOf('```markdown') + '```markdown'.length;
      return after.slice(start, after.indexOf('```', start)).trim();
    };
    const run = (root: string, args: string[], env: NodeJS.ProcessEnv) => spawnSync(process.execPath, [CLI, ...args], { cwd: root, encoding: 'utf8', env });
    const count = (text: string, needle: string) => text.split(needle).length - 1;
    for (const locale of ['zh', 'en'] as const) {
      const line = verbatim(locale);
      expect(line.length, locale).toBeGreaterThan(100);
      for (const lifecycle of ['initial', 'launched', 'mixed'] as const) {
        const tmp = makeTempRoot();
        cleanups.push(tmp.cleanup);
        const home = makeTempRoot();
        cleanups.push(home.cleanup);
        const env = { ...process.env, OPENLOGOS_CODEX_PERSONAL_HOME: home.root };
        expect(run(tmp.root, ['init', 'p', '--locale', locale, '--ai-tool', 'claude-code'], env).status).toBe(0);
        if (lifecycle !== 'initial') {
          const yamlPath = join(tmp.root, 'logos/logos-project.yaml');
          let yaml = readFileSync(yamlPath, 'utf8').replace(/lifecycle:\s*\S+/, 'lifecycle: launched');
          if (lifecycle === 'mixed') yaml = yaml.replace(/(modules:\n)/, '$1  - id: extra\n    name: Extra\n    lifecycle: initial\n');
          writeFileSync(yamlPath, yaml);
        }
        expect(run(tmp.root, ['sync'], env).status).toBe(0);
        const files = ['AGENTS.md', 'CLAUDE.md'].filter(name => existsSync(join(tmp.root, name)));
        expect(files.length, `${locale} ${lifecycle}`).toBeGreaterThan(0);
        const once: Record<string, string> = {};
        for (const name of files) {
          const text = readFileSync(join(tmp.root, name), 'utf8');
          once[name] = text;
          expect(count(text, line), `${locale} ${lifecycle} ${name} 恰好一次`).toBe(1);
          const scope = text.split('\n').findIndex(l => l.startsWith(locale === 'zh' ? '- **保护范围配置**' : '- **Protection scope**'));
          if (scope >= 0) expect(text.split('\n')[scope + 1], `${locale} ${lifecycle} ${name} 紧跟保护范围配置`).toBe(line);
          if (lifecycle !== 'initial') expect(scope, `${locale} ${lifecycle} ${name} 有保护范围配置`).toBeGreaterThan(-1);
        }
        // 重复 sync 零变化
        expect(run(tmp.root, ['sync'], env).status).toBe(0);
        for (const name of files) expect(readFileSync(join(tmp.root, name), 'utf8'), `${locale} ${lifecycle} ${name} sync 幂等`).toBe(once[name]);
        // init 部署到项目的技能副本含本节
        if (lifecycle === 'launched') {
          const skillFiles: string[] = [];
          const walk = (dir: string) => {
            for (const name of readdirSync(dir)) {
              const p = join(dir, name);
              if (name === 'node_modules' || name === '.git') continue;
              if (statSync(p).isDirectory()) walk(p);
              else if (name === 'SKILL.md' && /(change-writer|merge-executor|code-implementor)$/.test(dirname(p))) skillFiles.push(p);
            }
          };
          walk(tmp.root);
          expect(skillFiles.length, `${locale} 技能副本`).toBeGreaterThanOrEqual(3);
          const heading = locale === 'zh' ? '## 合并之后改规格只改 delta（merged-target-protection）' : '## After merge, change specs only through deltas (merged-target-protection)';
          for (const p of skillFiles) expect(readFileSync(p, 'utf8'), p).toContain(heading);
        }
      }
    }
    // 本仓六份技能（中英文）都含本节
    for (const skill of ['change-writer', 'merge-executor', 'code-implementor']) {
      expect(readFileSync(join(REPO, 'skills', skill, 'SKILL.md'), 'utf8')).toContain('## 合并之后改规格只改 delta（merged-target-protection）');
      expect(readFileSync(join(REPO, 'skills', skill, 'SKILL.en.md'), 'utf8')).toContain('## After merge, change specs only through deltas (merged-target-protection)');
    }
  }, 600_000);

  it('ST-S09-224：端到端——拦截、改 delta、自动采用与还原', () => {
    const f = mergedMt();
    const status = () => JSON.parse(invoke(['status', '--format', 'json'], f.root).stdout).data.modules[0].active_change.spec_amend;
    const merge = (extra: string[] = []) => {
      const r = invoke(['merge', f.slug, ...extra, '--format', 'json'], f.root);
      return r.status === 0 ? JSON.parse(r.stdout).data : null;
    };
    // ① guard 拒绝以 Write 写 spec/demo.md
    expect(guardCheck(f.root, 'Write', { file_path: DEMO, content: 'x' }).exitCode).toBe(2);
    // ② 改 delta；③ status 可修正、不受阻
    writeDemoDelta(f, '规则 v2。');
    const s3 = status();
    expect(s3.pending).toBe(true);
    expect(s3.blocked_reason).toBeNull();
    // ④ 普通 merge
    expect(merge()?.result).toBe('amended');
    expect(readFileSync(join(f.root, DEMO), 'utf8')).toBe(demoAfter('规则 v2。'));
    // ⑤ 再次修改 delta，并以 Bash 直接改 spec/demo.md（含 delta 之外的改动）
    writeDemoDelta(f, '规则 v3。');
    writeFileSync(join(f.root, DEMO), demoAfter('规则 手工改动。'));
    // ⑥ status 受阻于不可采用的漂移
    const s6 = status();
    expect(s6.pending).toBe(true);
    expect(s6.blocked_reason).toBe('drift');
    expect(s6.drift_blocked).toContain(DEMO);
    // ⑦ --restore-drift：存补丁，主文档等于 ⑤ 的 delta 的新合成结果
    const r7 = merge(['--restore-drift']);
    expect(r7?.result).toBe('drift-restored');
    expect(existsSync(join(f.root, r7.drift.patches[0]))).toBe(true);
    expect(readFileSync(join(f.root, DEMO), 'utf8')).toBe(demoAfter('规则 v3。'));
    // ⑧ delta 不改，再次直接改；⑨ status 不阻塞但列出漂移；⑩ 普通 merge 幂等零写入
    writeFileSync(join(f.root, DEMO), demoAfter('规则 又一次手工改动。'));
    const s9 = status();
    expect(s9.pending).toBe(false);
    expect(s9.blocked_reason).toBeNull();
    expect(s9.drift_blocked).toEqual([DEMO]);
    const r10 = merge();
    expect(r10?.result).toBe('already-merged');
    expect(r10?.target_count).toBe(0);
    expect(readFileSync(join(f.root, DEMO), 'utf8')).toBe(demoAfter('规则 又一次手工改动。'));
    expect(readFileSync(join(f.root, CREATED), 'utf8')).toContain('第一版场景内容');
  });
});
