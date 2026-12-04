/**
 * fix-hook-skill-vitest-e2big：vitest 入口收窄启动遇 E2BIG 时执行一次原测试命令（Team #25）。
 *
 * 覆盖 UT-S13-470（与 logos/resources/test/core-S13-test-cases.md「S13 vitest 入口收窄启动遇 E2BIG 时回退测试」对齐；
 * 功能规格 §2.112.7 第 6 步）。入口取本仓 spec/test-results.md「Node 入口（vitest）」代码块原文，只替换开头的项目配置常量
 * 与长度上限；原测试命令为启动记录程序（记录后转交本仓 cli 的 vitest）。
 * 构造：6 个各 100,000 字符的填充变量（每个低于 Linux 单串 128 KiB）+ 假 select-tests 返回约 600,000 字符的文件列表
 * （低于入口读取输出的 1 MiB 缓冲）；收窄启动合计约 1.2 MB，超过 macOS 1 MiB 总量，选中文件变量单个超过 Linux 128 KiB。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S13）。
 */
import { afterEach, describe, expect, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  bareProject, caseOf, cleanupTempDirs, createOutside, entryEnv, launches, linkNodeModules, put, recordingCommand,
  resetRecords, scaffoldVitestProject, sentinels, vitestFile,
} from './select-tests-entry-fixture.js';
import { fakeSelectShim } from './select-tests-jest-fixture.js';
import { itOnPlatform } from './platform-skip.js';

vi.setConfig({ testTimeout: 300_000 });
afterEach(() => cleanupTempDirs());

const FIX_LINE = "    if (selectedFiles && result.error.code === 'E2BIG') return run(BASE_COMMAND);\n";

describe('S13 vitest 入口 E2BIG 回退', () => {
  itOnPlatform(process.platform !== 'win32', 'Windows 的启动上限与报错码不同，不构造 E2BIG',
    'UT-S13-470: vitest 入口：收窄启动被系统以 E2BIG 拒绝时执行一次原测试命令', () => {
      const root = bareProject();
      linkNodeModules(root);
      const outside = createOutside();
      scaffoldVitestProject(root, { baseCommand: recordingCommand(outside, 'forward') });
      const entryPath = join(root, 'scripts/run-tests.mjs');
      const entry = readFileSync(entryPath, 'utf-8');
      expect(entry.split(FIX_LINE).length, '入口原文含 E2BIG 回退一行').toBe(2);
      const limitLine = /^const LENGTH_LIMIT = .*$/m;
      expect(entry.match(new RegExp(limitLine.source, 'gm'))?.length).toBe(1);
      writeFileSync(entryPath, entry.replace(limitLine, 'const LENGTH_LIMIT = 100000000;'));
      put(root, 'tests/a.test.ts', vitestFile(outside, { reporterImport: './helpers/reporter', cases: [caseOf('UT-X01-1')] }));
      put(root, 'tests/b.test.ts', vitestFile(outside, { reporterImport: './helpers/reporter', cases: [caseOf('UT-X01-2')] }));

      // 约 600,000 字符的文件列表：低于入口读取 select-tests 输出的 1 MiB 缓冲上限
      const files: string[] = [];
      let length = 2;
      for (let i = 0; length < 600_000; i += 1) {
        const name = `tests/bulk/${String(i).padStart(6, '0')}-${'x'.repeat(180)}.test.ts`;
        files.push(name);
        length += name.length + 3;
      }
      expect(JSON.stringify(files).length).toBeGreaterThan(590_000);
      expect(JSON.stringify(files).length).toBeLessThan(700_000);
      const shimDir = fakeSelectShim(outside.dir, files);
      const padding: Record<string, string> = {};
      for (let i = 0; i < 6; i += 1) padding[`OPENLOGOS_FHSV_PAD_${i}`] = 'p'.repeat(100_000);
      const env = entryEnv({ eligible: '["UT-X01-1"]', shimDir, extra: padding });
      const runEntry = () => spawnSync(process.execPath, ['scripts/run-tests.mjs'], { cwd: root, encoding: 'utf-8', env, timeout: 240_000 });

      const r = runEntry();
      expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
      const recorded = launches(outside);
      // 被拒的那次收窄启动没有运行记录程序：启动记录只有回退的一次
      expect(recorded).toHaveLength(1);
      expect(recorded[0].selected).toBeNull();
      expect(recorded[0].reset).toBe('1');
      // 原测试命令执行全部用例（没有收窄）
      expect(sentinels(outside)).toEqual(['UT-X01-1', 'UT-X01-2']);

      // 对照：去掉修复的入口在同一构造下以 1 退出，证明构造确实触发了 E2BIG
      resetRecords(outside);
      writeFileSync(entryPath, readFileSync(entryPath, 'utf-8').replace(FIX_LINE, ''));
      const control = runEntry();
      expect(control.status, `${control.stdout}${control.stderr}`).toBe(1);
      expect(`${control.stderr}`).toContain('E2BIG');
      expect(launches(outside)).toEqual([]);
    });
});
