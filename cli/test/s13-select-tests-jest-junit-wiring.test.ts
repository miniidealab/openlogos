/**
 * S13 按清单选文件：Gradle、JUnit 4 经 Vintage、分层验收端到端与收口（test-runners-jest-junit，切片 3）。
 *
 * 覆盖 UT-S13-468、UT-S13-469、ST-S13-96、ST-S13-97、ST-S13-98，对应场景「S13 按清单选文件：jest 与 JUnit」
 * Step 1～10、EX-13.190，功能规格 §2.122.8～§2.122.10、§2.122.12，需求 AC-TEST-RUNNERS-01、07～10、12。
 * Gradle / JV 夹具见 select-tests-junit-gradle-fixture.ts，jest 与 Maven 的模板取用见切片 1、2 的夹具；
 * 模板都取自本仓 spec/test-results.md 的代码块原文。ST-S13-98 的项目沿用 S13 分层夹具 LV 的骨架
 * （一次性 git 项目、单模块 core launched、分层完整档开启并提交、活跃提案已合并），`pre_run_command` 指向入口，
 * 以本仓构建的 CLI 执行 verify 与 layered status；入口经 PATH 上的转发脚本调用本仓构建的 `openlogos select-tests`。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S13）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { buildTestChangeSet } from '../src/lib/test-change-set.js';
import {
  createLv, declarationYaml, destroyLv, lvEnv, mainPathSection, runVerify, table,
} from './golden/s13-layered-fixture.mjs';
import { CLI, CLI_ROOT, REPO_ROOT, cleanupTempDirs, openlogosShim, put, tempDir, type Outside } from './select-tests-entry-fixture.js';
import { JEST_TEMPLATES, calls, createJestOutside, jestEntry, jsReporter, recordingJestCommand } from './select-tests-jest-fixture.js';
import { POM, javaCalls, javaEntry, javaLaunches, javaResults, recordingCommand, resetJavaRecords, runJavaEntry, createJavaOutside, type JavaProject } from './select-tests-junit-fixture.js';
import {
  GRADLE_TEST, adaptGradle, compileGradle, compileMaven, createConventionalGradle, createVintageMaven, putEntry, putJavaTemplates,
} from './select-tests-junit-gradle-fixture.js';

vi.setConfig({ testTimeout: 1_200_000 });

type Lv = ReturnType<typeof createLv>;
const made: Lv[] = [];
afterEach(() => {
  while (made.length) destroyLv(made.pop()!);
  cleanupTempDirs();
});

const sorted = (list: string[]) => [...list].sort();
const read = (rel: string) => readFileSync(join(REPO_ROOT, rel), 'utf8');

/** 从 `start` 行起到 `stop` 匹配的下一行之前的片段。 */
function sectionOf(text: string, start: string, stop: RegExp): string {
  const lines = text.split('\n');
  const from = lines.indexOf(start);
  expect(from, `找不到「${start}」`).toBeGreaterThanOrEqual(0);
  let to = from + 1;
  while (to < lines.length && !stop.test(lines[to])) to++;
  return lines.slice(from, to).join('\n');
}

describe('S13 按清单选文件：jest 与 JUnit 收口 — 单元测试', () => {
  it('UT-S13-468: 规范模板与技能同源', () => {
    const spec = read('spec/test-results.md');
    const headings = [
      '### Node 入口（jest）',
      '### jest 测试环境（`scripts/openlogos-jest-environment.cjs`）',
      '### Java 结果监听器（`OpenLogosTestExecutionListener.java`）',
      '### Java 发现后过滤器（`OpenLogosPostDiscoveryFilter.java`）',
      '### Java 清单解析（`JsonStrings.java`）',
      '### Node 入口（Maven / Gradle）',
    ];
    const lines = spec.split('\n');
    for (const heading of headings) {
      expect(lines.filter(line => line === heading), heading).toHaveLength(1);
      const section = sectionOf(spec, heading, /^#{1,3} /);
      const fences = section.split('\n').filter(line => /^```/.test(line));
      expect(fences, `${heading} 下的代码块`).toHaveLength(2);
    }

    const zh = sectionOf(read('skills/code-implementor/SKILL.md'), '**第四步：生成按清单选文件的测试入口**', /^#{2,4} /);
    const enStop = /^#{2,4} /;
    const en = sectionOf(read('skills/code-implementor/SKILL.en.md'), '#### Test Entry That Selects Files From the Case List', enStop);
    const plugin = sectionOf(read('plugin/skills/code-implementor/SKILL.md'), '#### Test Entry That Selects Files From the Case List', enStop);
    for (const [name, step] of [['SKILL.md', zh], ['SKILL.en.md', en], ['plugin SKILL.md', plugin]] as const) {
      for (const word of ['jest', 'Maven', 'Gradle', '--runTestsByPath', 'junit-platform-launcher', 'testImplementation', 'junit-vintage-engine', 'useJUnitPlatform()', '--rerun', '-Dtest']) {
        expect(step, `${name} 第四步应写明 ${word}`).toContain(word);
      }
    }
    expect(zh).toContain('「Java 结果监听器」「Java 发现后过滤器」「Java 清单解析」');
    for (const step of [en, plugin]) expect(step).toContain('the three classes (result listener, post-discovery filter, JSON list parser) and the two ServiceLoader registration files');
    for (const [name, rel] of [['SKILL.md', 'skills/code-implementor/SKILL.md'], ['SKILL.en.md', 'skills/code-implementor/SKILL.en.md'], ['plugin SKILL.md', 'plugin/skills/code-implementor/SKILL.md']] as const) {
      const text = read(rel);
      expect(text, name).not.toContain('模板只覆盖 vitest 与 pytest');
      expect(text, name).not.toContain('The templates cover vitest and pytest only');
    }
  });

  it('UT-S13-469: 验收环境复用既有命令声明', async () => {
    const config = JSON.parse(read('logos/logos.config.json')) as { verify: { requirements: { commands?: string[]; checks?: Array<{ name: string; command: string }> } } };
    const requirements = config.verify.requirements;
    expect(requirements.commands).toEqual(expect.arrayContaining(['java', 'mvn', 'gradle']));
    for (const check of requirements.checks ?? []) {
      expect(`${check.name} ${check.command}`, '不新增 Java 工具链检查').not.toMatch(/java|jdk|mvn|maven|gradle/i);
    }
    // 本仓 logos/ 不入库：干净检出由 pretest 把受版本控制的可共享声明应用到配置，三条命令须能由此恢复（code-r1 F3）
    const shared = JSON.parse(read('scripts/repo-verify-requirements.json')) as { commands?: string[]; checks?: Array<{ name: string; command: string }> };
    expect(shared.commands).toEqual(expect.arrayContaining(['java', 'mvn', 'gradle']));
    for (const check of shared.checks ?? []) expect(`${check.name} ${check.command}`).not.toMatch(/java|jdk|mvn|maven|gradle/i);
    const { applyRepoVerifyRequirements } = await import('../../scripts/apply-repo-verify-requirements.mjs');
    const clean = tempDir('ol-repo-req-');
    put(clean, 'scripts/repo-verify-requirements.json', read('scripts/repo-verify-requirements.json'));
    applyRepoVerifyRequirements(clean);
    const restored = JSON.parse(readFileSync(join(clean, 'logos/logos.config.json'), 'utf8')) as { verify: { requirements: { commands?: string[] } } };
    expect(restored.verify.requirements.commands).toEqual(expect.arrayContaining(['java', 'mvn', 'gradle']));
  });
});

describe('S13 按清单选文件：jest 与 JUnit 收口 — 场景测试', () => {
  it('ST-S13-96: 端到端：Gradle 从常规配置接入，同一工作区连续三轮', async () => {
    // Gradle 编译与三轮执行同步进行，CI 上合计可超过 60 秒：各步之间让出事件循环，避免 vitest RPC（onTaskUpdate）超时
    const yieldLoop = () => new Promise(resolve => setImmediate(resolve));
    const p = createConventionalGradle();
    // ① 只按「JUnit 的接法」补齐依赖并放入文件
    adaptGradle(p.root);
    expect(readFileSync(join(p.root, 'build.gradle'), 'utf8')).toContain("testImplementation 'org.junit.platform:junit-platform-launcher'");
    const compiled = compileGradle(p.root);
    expect(compiled.status, compiled.output).toBe(0);
    await yieldLoop();
    putEntry(p, GRADLE_TEST);
    // ② 同一工作区、不清理构建目录，连续三轮
    const rounds: Array<[string, string[], string]> = [
      ['["UT-S01-01"]', ['beforeAll-ATest', 'UT-S01-01'], 'UT-S01-01'],
      ['["UT-S01-02"]', ['beforeAll-ATest', 'UT-S01-02', 'UT-S01-02'], 'UT-S01-02'],
      ['["UT-S01-02"]', ['beforeAll-ATest', 'UT-S01-02', 'UT-S01-02'], 'UT-S01-02'],
    ];
    for (const [index, [eligible, expected, id]] of rounds.entries()) {
      await yieldLoop();
      resetJavaRecords(p.out);
      const r = runJavaEntry(p, { eligible });
      const label = `第 ${index + 1} 轮 ${eligible}\n${r.output}`;
      expect(r.status, label).toBe(0);
      expect(javaLaunches(p.out)[0].args, label).toEqual(GRADLE_TEST.slice(1));
      expect(sorted(javaCalls(p.out)), label).toEqual(sorted(expected));
      expect(javaResults(p.root), label).toEqual([expect.objectContaining({ id, status: 'pass' })]);
    }
    await yieldLoop();
    // ③ 对照：原测试命令不带 --rerun，重复第二轮的清单——测试任务被判定为最新而未执行
    putEntry(p, GRADLE_TEST.filter(arg => arg !== '--rerun'));
    resetJavaRecords(p.out);
    const control = runJavaEntry(p, { eligible: '["UT-S01-02"]' });
    expect(control.status, control.output).toBe(0);
    expect(javaLaunches(p.out)[0].args).not.toContain('--rerun');
    expect(javaCalls(p.out)).toEqual([]);
    expect(javaResults(p.root)).toEqual([]);
  });

  it('ST-S13-97: 端到端：JUnit 4 经 Vintage 引擎接入', () => {
    const gradle = createConventionalGradle({ vintage: true });
    adaptGradle(gradle.root);
    const compiled = compileGradle(gradle.root);
    expect(compiled.status, compiled.output).toBe(0);
    putEntry(gradle, GRADLE_TEST);
    const maven = createVintageMaven();
    for (const [name, p] of [['Gradle', gradle], ['Maven', maven]] as const) {
      resetJavaRecords(p.out);
      const r = runJavaEntry(p, { eligible: '["UT-S02-02"]' });
      expect(r.status, `${name}\n${r.output}`).toBe(0);
      expect(javaCalls(p.out), name).toEqual(['UT-S02-02']);
      expect(javaResults(p.root), name).toEqual([expect.objectContaining({ id: 'UT-S02-02', status: 'pass' })]);
    }
  });

  it('ST-S13-98: 端到端：分层验收经入口收窄（jest 与 Maven）', () => {
    // 提案集合恰为 UT-S01-01（主链路）与 UT-S02-01（本提案新增）；UT-S01-02、UT-S03-01 在集合之外
    const docs = {
      'core-S01-test-cases.md': table(['UT-S01-01', 'UT-S01-02']) + mainPathSection(['UT-S01-01']),
      'core-S03-test-cases.md': table(['UT-S03-01']),
    };
    const change = { target: 'core-S02-test-cases.md', added: ['UT-S02-01'] };

    const lvProject = (testRoots: string[], gitignore: string[], beforeInit: (root: string) => void): Lv => {
      const f = createLv({
        buildTestChangeSet,
        docsOnly: true,
        docs,
        change,
        declaration: declarationYaml({ scenarios: [] }),
        config: { sourceRoots: { src: ['src'], test: testRoots } },
        verify: { pre_run_command: 'node scripts/run-tests.mjs', rerun_failed: { enabled: false } },
        gitignore,
        beforeInit,
      });
      made.push(f);
      return f;
    };
    const cliEnv = (outside: Outside, extra: Record<string, string>) => ({
      NODE_OPTIONS: undefined, PATH: `${openlogosShim(outside, 'real').dir}${delimiter}${process.env.PATH ?? ''}`, ...extra,
    });
    const layeredStatus = (f: Lv, env: Record<string, string | undefined>) => {
      const r = spawnSync(process.execPath, [CLI, 'layered', 'status', '--format', 'json'], { cwd: f.root, encoding: 'utf8', timeout: 120_000, env: lvEnv(f, env) });
      const line = r.stdout.split('\n').reverse().find(l => l.trim().startsWith('{'));
      return JSON.parse(line ?? 'null') as { data: { last_run: { result: string } } };
    };
    const expectNarrowed = (name: string, f: Lv, env: Record<string, string | undefined>, executed: () => string[]) => {
      const run = runVerify(CLI, f, { env });
      const label = `${name}\n${run.stdout}\n${run.stderr}`;
      expect(run.data?.gate?.result, label).toBe('PASS');
      expect(run.data.layers.tier, label).toBe('full');
      expect(run.data.layers.outside_result_count, label).toBe(0);
      expect(sorted(executed()), label).toEqual(sorted(['UT-S01-01', 'UT-S02-01']));
      expect(layeredStatus(f, env).data.last_run.result, label).toBe('narrowed');
    };

    // jest 项目
    const jo = createJestOutside();
    const header = (rec: string) => `const fs = require('node:fs');\nconst { reportResult } = require('./helpers/reporter.js');\nconst rec = s => fs.appendFileSync(${JSON.stringify(rec)}, s + '\\n');\n`;
    const jestCase = (id: string) => `test('${id} case', () => { rec('${id}'); reportResult('${id}', 'pass'); });\n`;
    const jest = lvProject(['tests'], ['node_modules'], root => {
      put(root, 'jest.config.cjs', `module.exports = {\n  testEnvironment: '<rootDir>/scripts/openlogos-jest-environment.cjs',\n  cacheDirectory: ${JSON.stringify(join(jo.dir, 'jest-cache'))},\n};\n`);
      put(root, 'scripts/openlogos-jest-environment.cjs', JEST_TEMPLATES.environment());
      put(root, 'scripts/run-tests.mjs', jestEntry({ baseCommand: recordingJestCommand(jo) }));
      put(root, 'tests/helpers/reporter.js', jsReporter());
      put(root, 'tests/s01.test.js', header(jo.calls) + jestCase('UT-S01-01') + jestCase('UT-S01-02'));
      put(root, 'tests/s02.test.js', header(jo.calls) + jestCase('UT-S02-01'));
      put(root, 'tests/s03.test.js', `${header(jo.calls)}rec('load-s03');\n${jestCase('UT-S03-01')}`);
      mkdirSync(join(root, 'node_modules'));
      symlinkSync(join(CLI_ROOT, 'node_modules', 'jest'), join(root, 'node_modules', 'jest'), 'dir');
      symlinkSync(join(CLI_ROOT, 'node_modules', 'jest-environment-node'), join(root, 'node_modules', 'jest-environment-node'), 'dir');
    });
    expectNarrowed('jest', jest, cliEnv(jo.outside, {}), () => calls(jo));
    expect(calls(jo)).not.toContain('load-s03');

    // Maven 项目
    const mo = createJavaOutside();
    const javaClass = (name: string, ids: string[]) => `package demo;\n\nimport org.junit.jupiter.api.*;\n\nclass ${name} {\n    static void log(String s) { try { java.nio.file.Files.write(java.nio.file.Paths.get(System.getenv("JM_CALLS")), (s + "\\n").getBytes(java.nio.charset.StandardCharsets.UTF_8), java.nio.file.StandardOpenOption.CREATE, java.nio.file.StandardOpenOption.APPEND); } catch (java.io.IOException e) { throw new java.io.UncheckedIOException(e); } }\n\n${ids.map(id => `    @Test void ${id.replace(/-/g, '_')}_case() { log("${id}"); }\n`).join('')}}\n`;
    const maven = lvProject(['src/test/java'], ['target'], root => {
      put(root, 'pom.xml', POM([]));
      putJavaTemplates(root);
      put(root, 'src/test/java/demo/S01Test.java', javaClass('S01Test', ['UT-S01-01', 'UT-S01-02']));
      put(root, 'src/test/java/demo/S02Test.java', javaClass('S02Test', ['UT-S02-01']));
      put(root, 'src/test/java/demo/S03Test.java', javaClass('S03Test', ['UT-S03-01']));
      put(root, 'scripts/run-tests.mjs', javaEntry({ baseCommand: recordingCommand(mo, ['mvn', '-o', '-q', 'test']) }));
      compileMaven(root);
    });
    const mp: JavaProject = { root: maven.root, out: mo };
    expectNarrowed('Maven', maven, cliEnv(mo.outside, { JM_CALLS: mo.calls }), () => javaCalls(mo));
    // 入口收窄了：构建工具的测试进程里有选中文件变量
    const launch = javaLaunches(mp.out)[0];
    expect(launch.selected).not.toBeNull();
    expect(existsSync(join(maven.root, 'target'))).toBe(true);
  });
});
