/**
 * S13 按清单选文件：JUnit 5 经 Maven（test-runners-jest-junit，切片 2）。
 *
 * 覆盖 UT-S13-463～UT-S13-467、ST-S13-95，对应场景「S13 按清单选文件：jest 与 JUnit」Step 1～10、
 * EX-13.188、EX-13.189、EX-13.191、EX-13.194，功能规格 §2.122.5～§2.122.8，需求 AC-TEST-RUNNERS-04～07、11。
 * 夹具 JM 见 select-tests-junit-fixture.ts：三个 Java 类与 Maven / Gradle 入口都取自本仓 spec/test-results.md
 * 的代码块原文；使用本机的 java 与 mvn（verify.requirements.commands 声明），Maven 离线优先。
 * 入口经 PATH 上的转发脚本调用本仓构建的 `openlogos select-tests`，不使用全局安装的 CLI。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S13）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { cleanupTempDirs, put } from './select-tests-entry-fixture.js';
import { fakeSelectShim } from './select-tests-jest-fixture.js';
import {
  MVN_TEST, createMavenProject, javaCalls, javaEntry, recordingCommand, javaLaunches, javaResults, resetJavaRecords, runJavaEntry, runMavenDirect,
  type JavaProject, type ResultRow,
} from './select-tests-junit-fixture.js';

vi.setConfig({ testTimeout: 900_000 });

afterEach(() => cleanupTempDirs());

const sorted = (list: string[]) => [...list].sort();
const byId = (rows: ResultRow[]): Record<string, ResultRow[]> => {
  const out: Record<string, ResultRow[]> = {};
  for (const row of rows) (out[row.id] ??= []).push(row);
  return out;
};
const callsOf = (p: JavaProject) => sorted(javaCalls(p.out));

describe('S13 按清单选文件：JUnit 经 Maven — 单元测试', () => {
  it('UT-S13-463: Java 编号取自方法本名', () => {
    const p = createMavenProject();
    const r = runMavenDirect(p, { probe: true });
    expect(r.output).toContain('Tests run');
    const probe = JSON.parse(readFileSync(p.out.probe, 'utf8')) as { ids: Array<string | null> };
    // UT_S01_01_detectProjectName、test_UT_S01_02_x、testUT_S01_03、UT_S01_0123、ST_S13_101_y、noId
    expect(probe.ids).toEqual(['UT-S01-01', 'UT-S01-02', null, null, 'ST-S13-101', null]);
    // 类名带另一个编号：只看方法本名
    const q = createMavenProject({
      classes: {
        'src/test/java/demo/UT_S09_09Test.java': 'package demo;\n\nimport org.junit.jupiter.api.Test;\n\nclass UT_S09_09Test {\n    @Test void UT_S01_01_x() {}\n}\n',
      },
    });
    const rq = runMavenDirect(q);
    expect(rq.status, rq.output).toBe(0);
    expect((javaResults(q.root) ?? []).map(row => row.id)).toEqual(['UT-S01-01']);
  });

  it('UT-S13-464: Java 清单解析', () => {
    const p = createMavenProject();
    runMavenDirect(p, { probe: true });
    const probe = JSON.parse(readFileSync(p.out.probe, 'utf8')) as { parsed: Array<string[] | null> };
    expect(probe.parsed).toEqual([
      ['UT-S01-01', 'UT-S01-02'], [], ['a"b'], ['UT'],
      null, null, null, null, null,
    ]);
  });

  it('UT-S13-465: Java 结果监听器写结果，同一编号的多次调用合并', () => {
    const p = createMavenProject();
    // ① 不经入口：旧记录被清空，每个编号恰一行
    put(p.root, 'logos/resources/verify/test-results.jsonl', '{"id":"UT-OLD-1","status":"pass","timestamp":"2026-01-01T00:00:00.000Z"}\n');
    const first = runMavenDirect(p);
    expect(first.status, '含失败用例，mvn 非零退出').not.toBe(0);
    const rows = javaResults(p.root) ?? [];
    for (const row of rows) {
      expect(typeof row.id).toBe('string');
      expect(typeof row.status).toBe('string');
      expect(typeof row.timestamp).toBe('string');
    }
    const ids = byId(rows);
    expect(sorted(Object.keys(ids))).toEqual(sorted([
      'UT-S01-01', 'UT-S01-02', 'UT-S01-04', 'UT-S01-05', 'UT-S01-06', 'UT-S01-07', 'UT-S01-08', 'UT-S03-01', 'UT-S03-02', 'UT-S03-03', 'UT-S03-04',
    ]));
    for (const [id, list] of Object.entries(ids)) expect(list, id).toHaveLength(1);
    const one = (id: string) => ids[id][0];
    for (const id of ['UT-S01-01', 'UT-S01-02', 'UT-S01-04', 'UT-S03-03']) expect(one(id).status, id).toBe('pass');
    for (const id of ['UT-S01-05', 'UT-S01-08', 'UT-S03-01', 'UT-S03-02']) {
      expect(one(id).status, id).toBe('fail');
      expect(one(id).error, id).toBeTruthy();
    }
    expect(one('UT-S01-05').error).toContain('boom "quoted"');
    // 工厂中一过一败、失败的子用例自带 URI 来源：该编号恰一行 fail，含失败详情
    expect(one('UT-S03-04').status).toBe('fail');
    expect(one('UT-S03-04').error).toContain('bad child');
    for (const id of ['UT-S01-06', 'UT-S01-07']) {
      expect(one(id).status, id).toBe('skip');
      expect(one(id).detail, id).toBeTruthy();
      expect(one(id).error, id).toBeUndefined();
    }
    expect(one('UT-S01-07').detail).toBe('off');
    // ② OPENLOGOS_TEST_RESULTS_RESET=1：在已有内容之后追加，不清空
    const before = readFileSync(`${p.root}/logos/resources/verify/test-results.jsonl`, 'utf8');
    runMavenDirect(p, { reset: true });
    const after = readFileSync(`${p.root}/logos/resources/verify/test-results.jsonl`, 'utf8');
    expect(after.startsWith(before)).toBe(true);
    expect(after.split('\n').filter(Boolean).length).toBe(before.split('\n').filter(Boolean).length * 2);
  });

  it('UT-S13-466: Java 过滤器按方法来源筛选', () => {
    const p = createMavenProject();
    const selected = JSON.stringify(['src/test/java/demo/ATest.java']);
    const run = (eligible: string, narrowed: boolean) => {
      resetJavaRecords(p.out);
      const r = runMavenDirect(p, { eligible, selected: narrowed ? selected : undefined });
      return { r, calls: callsOf(p) };
    };
    // ① 只选普通测试：重复与参数化测试的方法体 0 次
    const a = run('["UT-S01-01"]', true);
    expect(a.r.status, a.r.output).toBe(0);
    expect(a.calls).toEqual(sorted(['beforeAll-ATest', 'UT-S01-01']));
    // ② 只选重复测试：方法体 2 次，结果一行 pass
    const b = run('["UT-S01-02"]', true);
    expect(b.r.status, b.r.output).toBe(0);
    expect(b.calls).toEqual(sorted(['beforeAll-ATest', 'UT-S01-02', 'UT-S01-02']));
    expect(javaResults(p.root)).toEqual([expect.objectContaining({ id: 'UT-S01-02', status: 'pass' })]);
    // ③ 只选参数化测试：两次
    const c = run('["UT-S01-04"]', true);
    expect(c.calls).toEqual(sorted(['beforeAll-ATest', 'UT-S01-04', 'UT-S01-04']));
    // ④ 清单中的编号都不在：没有方法执行，空类被剪掉，@BeforeAll 不运行
    const d = run('["UT-S09-99"]', true);
    expect(d.calls).toEqual([]);
    // 不设置 OPENLOGOS_SELECTED_TEST_FILES：四种清单都执行全部方法
    for (const eligible of ['["UT-S01-01"]', '["UT-S01-02"]', '["UT-S01-04"]', '["UT-S09-99"]']) {
      const all = run(eligible, false);
      for (const id of ['beforeAll-ATest', 'UT-S01-01', 'UT-S01-02', 'UT-S01-04', 'UT-S01-05', 'UT-S01-08', 'noid', 'UT-S03-01', 'UT-S03-03']) {
        expect(all.calls, `${eligible} 未收窄`).toContain(id);
      }
    }
  });

  it('UT-S13-467: Java 入口按三种清单行事且不传选择参数', () => {
    const p = createMavenProject();
    const expectedArgs = MVN_TEST.slice(1);
    // ① 不设置清单
    resetJavaRecords(p.out);
    runJavaEntry(p);
    let launches = javaLaunches(p.out);
    expect(launches).toHaveLength(1);
    expect(launches[0].args).toEqual(expectedArgs);
    expect(launches[0].args.join(' ')).not.toContain('-Dtest');
    expect(launches[0].selected).toBeNull();
    expect(launches[0].reset).toBe('1');
    // ② 空清单：构建工具未启动，结果文件为零行，退出码 0
    resetJavaRecords(p.out);
    const empty = runJavaEntry(p, { eligible: '[]' });
    expect(empty.status, empty.output).toBe(0);
    expect(javaLaunches(p.out)).toEqual([]);
    expect(javaResults(p.root)).toEqual([]);
    // ③ 找得全：参数仍是原测试命令，测试进程中有 OPENLOGOS_SELECTED_TEST_FILES
    resetJavaRecords(p.out);
    const narrowed = runJavaEntry(p, { eligible: '["UT-S01-01"]' });
    expect(narrowed.status, narrowed.output).toBe(0);
    launches = javaLaunches(p.out);
    expect(launches).toHaveLength(1);
    expect(launches[0].args).toEqual(expectedArgs);
    expect(launches[0].selected).not.toBeNull();
    expect(JSON.parse(launches[0].selected!)).toContain('src/test/java/demo/ATest.java');
    // ④ 找不到编号：执行原测试命令，没有 OPENLOGOS_SELECTED_TEST_FILES
    resetJavaRecords(p.out);
    runJavaEntry(p, { eligible: '["UT-S09-99"]' });
    launches = javaLaunches(p.out);
    expect(launches).toHaveLength(1);
    expect(launches[0].args).toEqual(expectedArgs);
    expect(launches[0].selected).toBeNull();
    // ⑤ 收窄的启动被系统以 E2BIG 拒绝：执行一次原测试命令
    if (process.platform !== 'win32') {
      // 文件列表低于入口的字符上限，但单个环境字符串超过系统上限（macOS 总长 1 MiB、Linux 128 KiB）
      const q = createMavenProject({
        classes: { 'src/test/java/demo/OkTest.java': 'package demo;\n\nimport org.junit.jupiter.api.Test;\n\nclass OkTest {\n    static void log(String s) { try { java.nio.file.Files.write(java.nio.file.Paths.get(System.getenv("JM_CALLS")), (s + "\\n").getBytes(java.nio.charset.StandardCharsets.UTF_8), java.nio.file.StandardOpenOption.CREATE, java.nio.file.StandardOpenOption.APPEND); } catch (java.io.IOException e) { throw new java.io.UncheckedIOException(e); } }\n    @Test void UT_S01_01_a() { log("UT-S01-01"); }\n    @Test void UT_S01_02_b() { log("UT-S01-02"); }\n}\n' },
      });
      put(q.root, 'scripts/run-tests.mjs', javaEntry({ baseCommand: recordingCommand(q.out, MVN_TEST), lengthLimit: 100_000_000 }));
      // select-tests 的输出须低于入口读取输出的缓冲上限（spawnSync 缺省 1 MiB），否则入口在选文件这一步就回退、到不了收窄启动；
      // 文件列表 JSON 取略低于 1 MiB：加上环境中的其他变量后超过 macOS 的 1 MiB 总长，也远超 Linux 的 128 KiB 单串上限
      const target = 1024 * 1024 - 64;
      const name = (i: number) => `src/test/java/demo/${String(i).padStart(6, '0')}${'X'.repeat(170)}Test.java`;
      const files = Array.from({ length: Math.floor((target - 1) / (name(0).length + 3)) }, (_, i) => name(i));
      expect(JSON.stringify(files).length).toBeLessThanOrEqual(target);
      expect(JSON.stringify(files).length).toBeGreaterThan(target - (name(0).length + 3));
      resetJavaRecords(q.out);
      const r = runJavaEntry(q, { eligible: '["UT-S01-01"]', shimDir: fakeSelectShim(q.out.dir, files) });
      expect(r.status, r.output).toBe(0);
      const fallback = javaLaunches(q.out);
      // 被拒的那次启动从未运行记录型程序：启动记录只有回退的一次，且没有选中文件变量
      expect(fallback).toHaveLength(1);
      expect(fallback[0].args).toEqual(MVN_TEST.slice(1));
      expect(fallback[0].selected).toBeNull();
      // 原测试命令执行全部方法（过滤器未启用）
      expect(callsOf(q)).toEqual(sorted(['UT-S01-01', 'UT-S01-02']));
      expect(sorted((javaResults(q.root) ?? []).map(row => row.id))).toEqual(sorted(['UT-S01-01', 'UT-S01-02']));
    }
  });
});

describe('S13 按清单选文件：JUnit 经 Maven — 场景测试', () => {
  it('ST-S13-95: 端到端：Maven JUnit 5 按清单收窄，以 POM 的排除规则为上界', () => {
    const p = createMavenProject();
    // ① 只选 UT-S01-01
    const a = runJavaEntry(p, { eligible: '["UT-S01-01"]' });
    expect(a.status, a.output).toBe(0);
    expect(callsOf(p)).toEqual(sorted(['beforeAll-ATest', 'UT-S01-01']));
    expect((javaResults(p.root) ?? []).map(row => row.id)).toEqual(['UT-S01-01']);
    // ② 只选 UT-S01-02：方法体 2 次，结果一行
    resetJavaRecords(p.out);
    const b = runJavaEntry(p, { eligible: '["UT-S01-02"]' });
    expect(b.status, b.output).toBe(0);
    expect(callsOf(p)).toEqual(sorted(['beforeAll-ATest', 'UT-S01-02', 'UT-S01-02']));
    expect(javaResults(p.root)).toEqual([expect.objectContaining({ id: 'UT-S01-02', status: 'pass' })]);
    // ③ 只选被 POM 排除的类中的编号：RemoteServiceTest 的方法体从未执行，结果文件为零行
    resetJavaRecords(p.out);
    const c = runJavaEntry(p, { eligible: '["UT-S01-03"]' });
    expect(c.status, c.output).toBe(0);
    expect(javaCalls(p.out)).toEqual([]);
    expect(javaResults(p.root)).toEqual([]);
  });
});
