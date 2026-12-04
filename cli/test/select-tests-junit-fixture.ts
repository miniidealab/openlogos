/**
 * 夹具 JM（Maven + JUnit 5 项目，test-runners-jest-junit 切片 2）。
 *
 * Java 结果监听器、Java 发现后过滤器、Java 清单解析与「Node 入口（Maven / Gradle）」都从本仓
 * spec/test-results.md 对应小节的代码块取**原文**；入口只替换开头的项目配置常量。不另写等价实现。
 * 两个 ServiceLoader 注册文件与依赖按「JUnit 的接法」写入。
 *
 * 记录都在项目外：
 *   - 调用记录：每个测试方法在方法体第一行追加自己的编号，类的 @BeforeAll 追加 `beforeAll-<类名>`；
 *   - 启动记录：原测试命令配置为记录型程序，记下构建工具实际收到的参数与两个环境变量，再转交 mvn；
 *   - 探针输出：模板的编号提取与清单解析由同包的探针测试类直接调用，结果写到项目外的 JSON 文件。
 * Maven 离线优先：建立夹具时以「清单为空的收窄」执行一次 `test`（过滤器排除全部方法，一个测试方法都不运行），
 * 让编译依赖之外的 surefire 及其 JUnit Platform provider、测试运行期依赖也就位；离线失败时联网补齐一次，之后的运行都带 -o。
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RESULTS, entryEnv, openlogosShim, put, specCodeBlock, tempDir, type Outside, type ShimKind } from './select-tests-entry-fixture.js';

export const JUNIT_TEMPLATES = {
  listener: () => specCodeBlock('### Java 结果监听器（`OpenLogosTestExecutionListener.java`）'),
  filter: () => specCodeBlock('### Java 发现后过滤器（`OpenLogosPostDiscoveryFilter.java`）'),
  jsonStrings: () => specCodeBlock('### Java 清单解析（`JsonStrings.java`）'),
  entry: () => specCodeBlock('### Node 入口（Maven / Gradle）'),
};

function replaceOnce(text: string, pattern: RegExp, replacement: string, what: string): string {
  const count = (text.match(new RegExp(pattern.source, `${pattern.flags.replace('g', '')}g`)) ?? []).length;
  if (count !== 1) throw new Error(`模板中「${what}」出现 ${count} 次，期望恰好 1 次`);
  return text.replace(pattern, () => replacement);
}

/** Maven / Gradle 入口原文，只替换开头的项目配置常量。 */
export function javaEntry(config: { baseCommand: string[]; include?: string[]; lengthLimit?: number }): string {
  let text = JUNIT_TEMPLATES.entry();
  text = replaceOnce(text, /^const BASE_COMMAND = .*$/m, `const BASE_COMMAND = ${JSON.stringify(config.baseCommand)};`, 'BASE_COMMAND');
  if (config.include) text = replaceOnce(text, /^const INCLUDE = .*$/m, `const INCLUDE = ${JSON.stringify(config.include)};`, 'INCLUDE');
  if (config.lengthLimit !== undefined) {
    text = replaceOnce(text, /^const LENGTH_LIMIT = .*$/m, `const LENGTH_LIMIT = ${config.lengthLimit};`, 'LENGTH_LIMIT');
  }
  return text;
}

export const MVN_TEST = ['mvn', '-o', '-q', 'test'];

/** 项目外的记录区。 */
export interface JavaOutside { dir: string; calls: string; launches: string; recorder: string; probe: string; outside: Outside }

const RECORDER = `const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const [logFile, ...command] = process.argv.slice(2);
fs.appendFileSync(logFile, JSON.stringify({
  args: command.slice(1),
  selected: process.env.OPENLOGOS_SELECTED_TEST_FILES ?? null,
  reset: process.env.OPENLOGOS_TEST_RESULTS_RESET ?? null,
}) + '\\n');
const result = spawnSync(command[0], command.slice(1), { stdio: 'inherit', shell: process.platform === 'win32' });
process.exit(result.status ?? 1);
`;

export function createJavaOutside(): JavaOutside {
  const dir = tempDir('ol-junit-out-');
  const recorder = join(dir, 'recorder.cjs');
  writeFileSync(recorder, RECORDER);
  const outside: Outside = { dir, sentinels: join(dir, 'sentinels'), launches: join(dir, 'unused.jsonl'), recorder };
  return { dir, calls: join(dir, 'calls.log'), launches: join(dir, 'launches.jsonl'), recorder, probe: join(dir, 'probe.json'), outside };
}

/** 记录型原测试命令：记下构建工具收到的参数，再原样执行 `command`。 */
export const recordingCommand = (o: JavaOutside, command: string[]): string[] => [process.execPath, o.recorder, o.launches, ...command];

export interface JavaLaunch { args: string[]; selected: string | null; reset: string | null }
export function javaLaunches(o: JavaOutside): JavaLaunch[] {
  if (!existsSync(o.launches)) return [];
  return readFileSync(o.launches, 'utf-8').split('\n').filter(Boolean).map(line => JSON.parse(line) as JavaLaunch);
}
export function javaCalls(o: JavaOutside): string[] {
  return existsSync(o.calls) ? readFileSync(o.calls, 'utf-8').split('\n').filter(Boolean) : [];
}
export function resetJavaRecords(o: JavaOutside): void {
  rmSync(o.calls, { force: true });
  rmSync(o.launches, { force: true });
}

const LOG = 'static void log(String s) { try { java.nio.file.Files.write(java.nio.file.Paths.get(System.getenv("JM_CALLS")), (s + "\\n").getBytes(java.nio.charset.StandardCharsets.UTF_8), java.nio.file.StandardOpenOption.CREATE, java.nio.file.StandardOpenOption.APPEND); } catch (java.io.IOException e) { throw new java.io.UncheckedIOException(e); } }';

/** 夹具 JM 的测试类（UT-S13-463 起的约定）。 */
export const JM_CLASSES: Record<string, string> = {
  'src/test/java/demo/ATest.java': `package demo;

import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class ATest {
    ${LOG}
    static int flaky = 0;

    @BeforeAll static void beforeAll() { log("beforeAll-ATest"); }

    @Test void UT_S01_01_plain() { log("UT-S01-01"); }

    @RepeatedTest(2) void UT_S01_02_repeated() { log("UT-S01-02"); }

    @ParameterizedTest @ValueSource(ints = {1, 2}) void UT_S01_04_param(int i) { log("UT-S01-04"); }

    @Test void UT_S01_05_fails() { log("UT-S01-05"); Assertions.fail("boom \\"quoted\\"\\nline2"); }

    @Test void UT_S01_06_aborted() { log("UT-S01-06"); Assumptions.assumeTrue(false, "not here"); }

    @Disabled("off") @Test void UT_S01_07_disabled() { log("UT-S01-07"); }

    @RepeatedTest(2) void UT_S01_08_flaky() { log("UT-S01-08"); flaky++; if (flaky == 1) Assertions.fail("first fails"); }

    @Test void noIdTest() { log("noid"); }
}
`,
  'src/test/java/demo/FactoryTest.java': `package demo;

import java.util.Iterator;
import java.util.stream.Stream;
import org.junit.jupiter.api.*;

class FactoryTest {
    ${LOG}

    @TestFactory Stream<DynamicTest> UT_S03_01_throwsFirst() { log("UT-S03-01"); throw new IllegalStateException("factory broke"); }

    @TestFactory Iterator<DynamicTest> UT_S03_02_throwsLater() {
        log("UT-S03-02");
        return new Iterator<DynamicTest>() {
            int i = 0;
            public boolean hasNext() { return true; }
            public DynamicTest next() {
                if (i++ == 0) return DynamicTest.dynamicTest("ok", () -> {});
                throw new IllegalStateException("stream broke");
            }
        };
    }

    // 第二个动态用例自带 HTTPS 来源（替换缺省的工厂方法来源）并失败：结果须归到工厂方法的编号
    @TestFactory Stream<DynamicTest> UT_S03_04_mixedSources() {
        log("UT-S03-04");
        return Stream.of(
            DynamicTest.dynamicTest("ok", () -> {}),
            DynamicTest.dynamicTest("bad", java.net.URI.create("https://example.com/dynamic"), () -> Assertions.fail("bad child")));
    }

    @TestFactory Stream<DynamicTest> UT_S03_03_fine() {
        log("UT-S03-03");
        return Stream.of(DynamicTest.dynamicTest("a", () -> {}), DynamicTest.dynamicTest("b", () -> {}));
    }
}
`,
  'src/test/java/demo/RemoteServiceTest.java': `package demo;

import org.junit.jupiter.api.*;

class RemoteServiceTest {
    ${LOG}

    @Test void UT_S01_03_remote() { log("UT-S01-03"); }
}
`,
  // 探针：与模板同包，直接调用编号提取与清单解析；方法名不带编号（不上报、收窄时不运行）。
  // 输入在运行时拼出，源码里没有完整编号字面量，不影响 select-tests 的选文件。
  'src/test/java/openlogos/TemplateProbeTest.java': `package openlogos;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class TemplateProbeTest {
    private static String q(String s) {
        return s == null ? "null" : "\\"" + s.replace("\\\\", "\\\\\\\\").replace("\\"", "\\\\\\"") + "\\"";
    }

    @Test void probe() throws Exception {
        String out = System.getenv("JM_PROBE");
        if (out == null) return;
        String u = "UT" + "_S01";
        String[] names = { u + "_01_detectProjectName", "test_" + u + "_02_x", "test" + u + "_03", u + "_0123", "ST" + "_S13_101_y", "noId" };
        List<String> ids = new ArrayList<>();
        for (String n : names) ids.add(q(OpenLogosTestExecutionListener.idOfMethod(n)));
        String[] inputs = { "[\\"UT-S01-01\\",\\"UT-S01-02\\"]", " [ ] ", "[\\"a\\\\\\"b\\"]", "[\\"\\\\u0055T\\"]", "[\\"\\"]", "[1]", "[\\"a\\",]", "[\\"a\\"] x", "not json" };
        List<String> parsed = new ArrayList<>();
        for (String in : inputs) {
            List<String> r = JsonStrings.parse(in);
            if (r == null) { parsed.add("null"); continue; }
            List<String> items = new ArrayList<>();
            for (String s : r) items.add(q(s));
            parsed.add("[" + String.join(",", items) + "]");
        }
        String json = "{\\"ids\\":[" + String.join(",", ids) + "],\\"parsed\\":[" + String.join(",", parsed) + "]}";
        Files.write(Paths.get(out), json.getBytes(StandardCharsets.UTF_8));
    }
}
`,
};

export const POM = (excludes: string[]) => `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <groupId>demo</groupId>
  <artifactId>jm</artifactId>
  <version>1</version>
  <properties>
    <maven.compiler.release>17</maven.compiler.release>
    <project.build.sourceEncoding>UTF-8</project.build.sourceEncoding>
  </properties>
  <dependencyManagement>
    <dependencies>
      <dependency><groupId>org.junit</groupId><artifactId>junit-bom</artifactId><version>5.10.1</version><type>pom</type><scope>import</scope></dependency>
    </dependencies>
  </dependencyManagement>
  <dependencies>
    <dependency><groupId>org.junit.jupiter</groupId><artifactId>junit-jupiter</artifactId><scope>test</scope></dependency>
    <dependency><groupId>org.junit.platform</groupId><artifactId>junit-platform-launcher</artifactId><scope>test</scope></dependency>
  </dependencies>
  <build>
    <plugins>
      <plugin>
        <groupId>org.apache.maven.plugins</groupId>
        <artifactId>maven-surefire-plugin</artifactId>
        <version>3.5.6</version>
        <configuration>
          <excludes>${excludes.map(e => `<exclude>${e}</exclude>`).join('')}</excludes>
        </configuration>
      </plugin>
    </plugins>
  </build>
</project>
`;

export interface JavaProject { root: string; out: JavaOutside }

/**
 * 建立夹具 JM：`sourceRoots.test` 为 src/test/java；按「JUnit 的接法」放入三个模板类与两个注册文件；
 * surefire 排除 RemoteServiceTest。建立后离线编译一次（本地仓库缺依赖时联网补齐一次）。
 */
export function createMavenProject(options: { classes?: Record<string, string>; excludes?: string[]; baseCommand?: string[] } = {}): JavaProject {
  const out = createJavaOutside();
  const root = tempDir('ol-junit-mvn-');
  put(root, 'logos/logos.config.json', `${JSON.stringify({ name: 'jm', sourceRoots: { test: ['src/test/java'] } }, null, 2)}\n`);
  put(root, 'pom.xml', POM(options.excludes ?? ['**/RemoteServiceTest.java']));
  put(root, 'src/test/java/openlogos/OpenLogosTestExecutionListener.java', JUNIT_TEMPLATES.listener());
  put(root, 'src/test/java/openlogos/OpenLogosPostDiscoveryFilter.java', JUNIT_TEMPLATES.filter());
  put(root, 'src/test/java/openlogos/JsonStrings.java', JUNIT_TEMPLATES.jsonStrings());
  put(root, 'src/test/resources/META-INF/services/org.junit.platform.launcher.TestExecutionListener', 'openlogos.OpenLogosTestExecutionListener\n');
  put(root, 'src/test/resources/META-INF/services/org.junit.platform.launcher.PostDiscoveryFilter', 'openlogos.OpenLogosPostDiscoveryFilter\n');
  for (const [rel, content] of Object.entries(options.classes ?? JM_CLASSES)) put(root, rel, content);
  put(root, 'scripts/run-tests.mjs', javaEntry({ baseCommand: recordingCommand(out, options.baseCommand ?? MVN_TEST) }));
  warmMaven(root);
  return { root, out };
}

/**
 * 预热：与正式测试命令相同的 `test` 阶段，以「清单为空的收窄」执行（过滤器排除全部方法，不运行任何测试方法），
 * 测试编译、surefire 插件与它选用的 JUnit Platform provider、测试运行期依赖都在这一步解析。
 * 离线优先：离线失败（本地仓库缺依赖）时联网补齐一次。预热留下的空结果文件随即删除。
 */
export function warmMaven(root: string): void {
  const env = entryEnv({ eligible: '[]', extra: { OPENLOGOS_SELECTED_TEST_FILES: '["openlogos-warm"]' } });
  const offline = spawnSync('mvn', ['-o', '-q', 'test'], { cwd: root, encoding: 'utf8', timeout: 600_000, env });
  if (offline.status !== 0) {
    const online = spawnSync('mvn', ['-q', 'test'], { cwd: root, encoding: 'utf8', timeout: 600_000, env });
    if (online.status !== 0) throw new Error(`Maven 夹具预热失败：\n${offline.stdout}${offline.stderr}\n--- online ---\n${online.stdout}${online.stderr}`);
  }
  rmSync(join(root, RESULTS), { force: true });
}

/** 直接运行 Maven（不经入口）。 */
export function runMavenDirect(p: JavaProject, env: { eligible?: string; selected?: string; reset?: boolean; probe?: boolean } = {}): { status: number | null; output: string } {
  const extra: Record<string, string> = { JM_CALLS: p.out.calls };
  if (env.selected !== undefined) extra.OPENLOGOS_SELECTED_TEST_FILES = env.selected;
  if (env.reset) extra.OPENLOGOS_TEST_RESULTS_RESET = '1';
  if (env.probe) extra.JM_PROBE = p.out.probe;
  const r = spawnSync('mvn', MVN_TEST.slice(1), { cwd: p.root, encoding: 'utf8', timeout: 300_000, env: entryEnv({ eligible: env.eligible, extra }) });
  return { status: r.status, output: `${r.stdout}${r.stderr}` };
}

/** 经入口运行；`shim` 决定 PATH 上的 openlogos（缺省为转发到本仓构建产物的 real）。 */
export function runJavaEntry(p: JavaProject, options: { eligible?: string; shim?: ShimKind; shimDir?: string } = {}): { status: number | null; output: string } {
  const shimDir = options.shimDir ?? openlogosShim(p.out.outside, options.shim ?? 'real').dir;
  const r = spawnSync(process.execPath, ['scripts/run-tests.mjs'], {
    cwd: p.root, encoding: 'utf8', timeout: 300_000,
    env: entryEnv({ eligible: options.eligible, shimDir, extra: { JM_CALLS: p.out.calls } }),
  });
  return { status: r.status, output: `${r.stdout}${r.stderr}` };
}

export interface ResultRow { id: string; status: string; timestamp?: string; error?: string; detail?: string; duration_ms?: number }
/** 结果文件中的记录（按写入顺序）；文件不存在返回 null。 */
export function javaResults(root: string): ResultRow[] | null {
  const path = join(root, RESULTS);
  if (!existsSync(path)) return null;
  return readFileSync(path, 'utf-8').split('\n').filter(Boolean).map(line => JSON.parse(line) as ResultRow);
}
