/**
 * bundle-assets-and-decision-sync [code] 切片 2：跨 shell 的验收预跑入口（功能规格 §2.127.4「跨 shell 的启动方式」）。
 *
 * 覆盖 UT-S08-110，与 logos/resources/test/core-S08-test-cases.md 严格对齐。本文件登记进 cli/package.json 的
 * `test:windows`：Windows 回归 job 中 `spawn(..., { shell: true })` 走真实 cmd.exe，其余平台走 /bin/sh。
 * 包装脚本在夹具中以记录型 vitest 桩启动，不运行真实测试套件。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = resolve(CLI_ROOT, '..');
const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

describe('S08 跨 shell 的验收预跑入口（bundle-assets-and-decision-sync）', () => {
  it('UT-S08-110: 跨 shell 的验收预跑入口', () => {
    // ① 入库声明的命令：不含环境赋值前缀，也不调用 bash / sh
    const command = JSON.parse(readFileSync(join(REPO, 'scripts/repo-release-policy.json'), 'utf8')).verify.pre_run_command as string;
    expect(command).toBe('cd cli && node scripts/test-with-assets-check.mjs');
    expect(command).not.toMatch(/(^|\s)[A-Za-z_][A-Za-z0-9_]*=/);
    expect(command).not.toMatch(/(^|\s)(bash|sh)(\s|$)/);
    // ② cmd.exe（/d /s /c）与 POSIX sh -c 的词法规则下都解析为「cd cli」与「node …」两段
    for (const rule of ['cmd', 'sh']) {
      const parts = command.split('&&').map(p => p.trim());
      expect(parts, rule).toHaveLength(2);
      expect(parts[0], rule).toBe('cd cli');
      expect(parts[1].split(/\s+/)[0], rule).toBe('node');
      // 两种规则下都没有需要引号或转义的字符
      expect(command, rule).not.toMatch(/["'`$^%|<>()]/);
    }

    // ③ 夹具：包装脚本 + 记录型 vitest 桩；以宿主默认 shell 原样执行命令并追加 `-- <探针>`
    const root = mkdtempSync(join(tmpdir(), 'ol-s08-110-'));
    cleanups.push(() => rmSync(root, { recursive: true, force: true }));
    mkdirSync(join(root, 'cli', 'scripts'), { recursive: true });
    copyFileSync(join(CLI_ROOT, 'scripts', 'test-with-assets-check.mjs'), join(root, 'cli', 'scripts', 'test-with-assets-check.mjs'));
    mkdirSync(join(root, 'cli', 'node_modules', 'vitest'), { recursive: true });
    writeFileSync(join(root, 'cli', 'node_modules', 'vitest', 'vitest.mjs'), [
      "import { writeFileSync } from 'node:fs';",
      "writeFileSync('record.json', JSON.stringify({ argv: process.argv.slice(2), mode: process.env.OPENLOGOS_BUNDLED_ASSETS_MODE ?? null }));",
      'process.exit(Number(process.env.STUB_EXIT ?? 0));', '',
    ].join('\n'));
    const env = { ...process.env };
    delete env.OPENLOGOS_BUNDLED_ASSETS_MODE;
    for (const exit of ['0', '3']) {
      const r = spawnSync(`${command} -- test/probe.test.ts`, { cwd: root, shell: true, encoding: 'utf8', env: { ...env, STUB_EXIT: exit } });
      expect(r.status, `${exit} ${r.stderr}`).toBe(Number(exit));
      const rec = JSON.parse(readFileSync(join(root, 'cli', 'record.json'), 'utf8'));
      expect(rec.mode).toBe('check');
      expect(rec.argv).toEqual(['run', 'test/probe.test.ts']);
    }
    // 登记进 test:windows
    expect(JSON.parse(readFileSync(join(CLI_ROOT, 'package.json'), 'utf8')).scripts['test:windows']).toContain('test/s08-assets-check-entry.test.ts');
  });
});
