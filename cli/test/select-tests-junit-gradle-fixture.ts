/**
 * 夹具 JG（Gradle + JUnit 5）与 JV（JUnit 4 经 Vintage，Maven 与 Gradle 各一份），test-runners-jest-junit 切片 3。
 *
 * 三个 Java 类与「Node 入口（Maven / Gradle）」沿用切片 2 夹具（select-tests-junit-fixture.ts）从本仓
 * spec/test-results.md 取出的代码块原文；依赖按「JUnit 的接法」补齐。
 * JG 的起始配置是常规 Gradle 配置（launcher 为 `testRuntimeOnly`），`adaptGradle` 只按「JUnit 的接法」
 * 把 launcher 改为 `testImplementation` 并放入文件。构建工具离线优先：预热解析正式测试命令所需的全部依赖
 * （Maven 以「清单为空的收窄」执行一次 test；Gradle 编译测试并解析 testRuntimeClasspath，含 testRuntimeOnly 的 Vintage），
 * 本地缓存缺依赖时联网补齐一次。
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { entryEnv, put, tempDir } from './select-tests-entry-fixture.js';
import { JUNIT_TEMPLATES, createJavaOutside, javaEntry, recordingCommand, warmMaven, type JavaProject } from './select-tests-junit-fixture.js';

const LOG = 'static void log(String s) { try { java.nio.file.Files.write(java.nio.file.Paths.get(System.getenv("JM_CALLS")), (s + "\\n").getBytes(java.nio.charset.StandardCharsets.UTF_8), java.nio.file.StandardOpenOption.CREATE, java.nio.file.StandardOpenOption.APPEND); } catch (java.io.IOException e) { throw new java.io.UncheckedIOException(e); } }';

/** 夹具 JG 的 JUnit 5 测试类（不含 RemoteServiceTest）。 */
export const JG_CLASSES: Record<string, string> = {
  'src/test/java/demo/ATest.java': `package demo;

import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class ATest {
    ${LOG}

    @BeforeAll static void beforeAll() { log("beforeAll-ATest"); }

    @Test void UT_S01_01_plain() { log("UT-S01-01"); }

    @RepeatedTest(2) void UT_S01_02_repeated() { log("UT-S01-02"); }

    @ParameterizedTest @ValueSource(ints = {1, 2}) void UT_S01_04_param(int i) { log("UT-S01-04"); }

    @Test void noIdTest() { log("noid"); }
}
`,
};

/** 夹具 JV 的 JUnit 4 测试类。 */
export const JV_LEGACY: Record<string, string> = {
  'src/test/java/demo/LegacyTest.java': `package demo;

import org.junit.Test;

public class LegacyTest {
    ${LOG}

    @Test public void UT_S02_01_legacy() { log("UT-S02-01"); }

    @Test public void UT_S02_02_legacy() { log("UT-S02-02"); }
}
`,
};

/** 常规 Gradle 配置：Jupiter 为 testImplementation、launcher 为 testRuntimeOnly、useJUnitPlatform()。 */
export const GRADLE_CONVENTIONAL = (vintage: boolean) => `plugins { id 'java' }
repositories { mavenCentral() }
dependencies {
    testImplementation platform('org.junit:junit-bom:5.10.1')
    testImplementation 'org.junit.jupiter:junit-jupiter'
    testRuntimeOnly 'org.junit.platform:junit-platform-launcher'
${vintage ? "    testImplementation 'junit:junit:4.13.2'\n    testRuntimeOnly 'org.junit.vintage:junit-vintage-engine'\n" : ''}}
test { useJUnitPlatform() }
`;

const LAUNCHER_RUNTIME_ONLY = "    testRuntimeOnly 'org.junit.platform:junit-platform-launcher'\n";
const LAUNCHER_IMPLEMENTATION = "    testImplementation 'org.junit.platform:junit-platform-launcher'\n";

/** 三个类与两个注册文件（「JUnit 的接法」第 3 步）。 */
export function putJavaTemplates(root: string): void {
  put(root, 'src/test/java/openlogos/OpenLogosTestExecutionListener.java', JUNIT_TEMPLATES.listener());
  put(root, 'src/test/java/openlogos/OpenLogosPostDiscoveryFilter.java', JUNIT_TEMPLATES.filter());
  put(root, 'src/test/java/openlogos/JsonStrings.java', JUNIT_TEMPLATES.jsonStrings());
  put(root, 'src/test/resources/META-INF/services/org.junit.platform.launcher.TestExecutionListener', 'openlogos.OpenLogosTestExecutionListener\n');
  put(root, 'src/test/resources/META-INF/services/org.junit.platform.launcher.PostDiscoveryFilter', 'openlogos.OpenLogosPostDiscoveryFilter\n');
}

/** 按「JUnit 的接法」接入 Gradle 项目：launcher 改为 testImplementation，放入三个类与两个注册文件。 */
export function adaptGradle(root: string): void {
  const path = join(root, 'build.gradle');
  const text = readFileSync(path, 'utf8');
  if (text.split(LAUNCHER_RUNTIME_ONLY).length !== 2) throw new Error('build.gradle 中 launcher 的 testRuntimeOnly 声明不是恰好一处');
  writeFileSync(path, text.replace(LAUNCHER_RUNTIME_ONLY, LAUNCHER_IMPLEMENTATION));
  putJavaTemplates(root);
}

export const GRADLE_TEST = ['gradle', '--offline', '-q', 'test', '--rerun'];

/** 建立常规配置的 Gradle 项目（尚未接入）。 */
export function createConventionalGradle(options: { vintage?: boolean } = {}): JavaProject {
  const out = createJavaOutside();
  const root = tempDir('ol-junit-gradle-');
  put(root, 'logos/logos.config.json', `${JSON.stringify({ name: 'jg', sourceRoots: { test: ['src/test/java'] } }, null, 2)}\n`);
  put(root, 'settings.gradle', "rootProject.name = 'jg'\n");
  put(root, 'build.gradle', GRADLE_CONVENTIONAL(options.vintage === true));
  for (const [rel, content] of Object.entries({ ...JG_CLASSES, ...(options.vintage ? JV_LEGACY : {}) })) put(root, rel, content);
  return { root, out };
}

/** 写入入口：原测试命令为记录型程序包着 `command`。 */
export function putEntry(p: JavaProject, command: string[]): void {
  put(p.root, 'scripts/run-tests.mjs', javaEntry({ baseCommand: recordingCommand(p.out, command) }));
}

/**
 * 预热用的 Gradle 初始化脚本（放在项目外）：编译测试并解析 testRuntimeClasspath 的全部文件。
 * 不以空清单执行 test：Gradle 9 在有测试源码却没有发现任何测试时令测试任务失败（failOnNoDiscoveredTests）。
 */
export const GRADLE_WARM_INIT = `allprojects { p ->
    p.plugins.withId('java') {
        p.tasks.register('openlogosResolveTestRuntime') {
            dependsOn 'testClasses'
            def classpath = p.configurations.named('testRuntimeClasspath')
            doLast { println("openlogos-warm: \${classpath.get().files.size()} files") }
        }
    }
}
`;

/** Gradle 预热：测试编译 + 测试运行期依赖（离线优先，本地缓存缺依赖时联网补齐一次）。返回最后一次的结果。 */
export function compileGradle(root: string): { status: number | null; output: string } {
  const env = entryEnv();
  const init = join(tempDir('ol-gradle-warm-'), 'warm.init.gradle');
  writeFileSync(init, GRADLE_WARM_INIT);
  const args = ['-q', '--init-script', init, 'openlogosResolveTestRuntime'];
  const offline = spawnSync('gradle', ['--offline', ...args], { cwd: root, encoding: 'utf8', timeout: 600_000, env });
  if (offline.status === 0) return { status: 0, output: `${offline.stdout}${offline.stderr}` };
  const online = spawnSync('gradle', args, { cwd: root, encoding: 'utf8', timeout: 600_000, env });
  return { status: online.status, output: `${offline.stdout}${offline.stderr}\n--- online ---\n${online.stdout}${online.stderr}` };
}

/** JV 的 Maven 份：JUnit 5 + launcher（test scope）+ junit 4 + junit-vintage-engine。 */
export const POM_VINTAGE = `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <groupId>demo</groupId>
  <artifactId>jv</artifactId>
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
    <dependency><groupId>junit</groupId><artifactId>junit</artifactId><version>4.13.2</version><scope>test</scope></dependency>
    <dependency><groupId>org.junit.vintage</groupId><artifactId>junit-vintage-engine</artifactId><scope>test</scope></dependency>
  </dependencies>
  <build>
    <plugins>
      <plugin>
        <groupId>org.apache.maven.plugins</groupId>
        <artifactId>maven-surefire-plugin</artifactId>
        <version>3.5.6</version>
      </plugin>
    </plugins>
  </build>
</project>
`;

/** Maven 预热：同切片 2 夹具（以「清单为空的收窄」执行一次 test，离线优先）。 */
export function compileMaven(root: string): void {
  warmMaven(root);
}

/** 夹具 JV 的 Maven 份（已接入）。 */
export function createVintageMaven(): JavaProject {
  const out = createJavaOutside();
  const root = tempDir('ol-junit-jv-mvn-');
  put(root, 'logos/logos.config.json', `${JSON.stringify({ name: 'jv', sourceRoots: { test: ['src/test/java'] } }, null, 2)}\n`);
  put(root, 'pom.xml', POM_VINTAGE);
  putJavaTemplates(root);
  for (const [rel, content] of Object.entries({ ...JG_CLASSES, ...JV_LEGACY })) put(root, rel, content);
  const p = { root, out };
  putEntry(p, ['mvn', '-o', '-q', 'test']);
  compileMaven(root);
  return p;
}
