/**
 * S01 — 多宿主 --ai-tool 一次性配置与 sync 幂等（host-guard-status-and-multi-host，Team #43）。
 * 覆盖 UT-S01-153 与 ST-S01-152。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl。
 */
import { describe, it, expect, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAiToolList } from '../src/lib/ai-tool-adapter.js';

const CLI_ENTRY = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'dist', 'index.js');
const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

function runCli(cwd: string, args: string[], home: string) {
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    OPENLOGOS_DISABLE_CODEX_PERSONAL_SYNC: '1',
    OPENLOGOS_SKIP_CODEX_PLUGIN_INSTALL: '1',
  };
  return spawnSync(process.execPath, [CLI_ENTRY, ...args], {
    cwd,
    env,
    encoding: 'utf-8',
    timeout: 30_000,
    windowsHide: true,
  });
}

function sha256File(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

describe('S01 多宿主 --ai-tool 一次性配置与 sync 幂等', () => {
  it('UT-S01-153: parseAiToolList 支持逗号分隔、重复传参、去重保序与非法值 fail-closed', () => {
    expect(parseAiToolList('antigravity')).toEqual(['antigravity']);
    expect(parseAiToolList('claude-code,antigravity,pi')).toEqual(['claude-code', 'antigravity', 'pi']);
    expect(parseAiToolList(['claude-code', 'antigravity, pi', 'antigravity'])).toEqual(['claude-code', 'antigravity', 'pi']);
    expect(parseAiToolList('all')).toEqual(['all']);

    expect(parseAiToolList('')).toBeNull();
    expect(parseAiToolList('antigravity,')).toBeNull();
    expect(parseAiToolList('antigravity,unknown-tool')).toBeNull();
    expect(parseAiToolList(['claude-code', 'bad-host'])).toBeNull();
  });

  it('ST-S01-152: 真实 CLI init / adopt 一次性配置多宿主并执行 openlogos sync 保持守卫资产完整幂等', () => {
    const base = realpathSync(mkdtempSync(join(tmpdir(), 'openlogos-multi-host-')));
    cleanups.push(() => rmSync(base, { recursive: true, force: true }));
    const home = join(base, 'home');
    const initDir = join(base, 'init-proj');
    const adoptDir = join(base, 'adopt-proj');
    const badDir = join(base, 'bad-proj');
    mkdirSync(home, { recursive: true });
    mkdirSync(initDir, { recursive: true });
    mkdirSync(adoptDir, { recursive: true });
    mkdirSync(badDir, { recursive: true });
    writeFileSync(join(adoptDir, 'package.json'), JSON.stringify({ name: 'adopt-demo', version: '1.0.0' }));

    // 1. init 逗号分隔一次性配置三宿主并两次 sync
    const rInit = runCli(initDir, ['init', 'multi-demo', '--locale', 'zh', '--ai-tool', 'claude-code,antigravity,pi'], home);
    expect(rInit.status, rInit.stderr).toBe(0);
    const initCfg = JSON.parse(readFileSync(join(initDir, 'logos/logos.config.json'), 'utf-8'));
    expect(initCfg.aiTool).toEqual(['claude-code', 'antigravity', 'pi']);
    const trackedFiles = [
      'AGENTS.md',
      'CLAUDE.md',
      '.agents/hooks.json',
      '.agents/openlogos/antigravity.cjs',
      '.agents/openlogos/guard.cjs',
      '.agents/openlogos/evidence.cjs',
      '.pi/extensions/openlogos.ts',
    ];
    for (const rel of trackedFiles) expect(existsSync(join(initDir, rel)), rel).toBe(true);

    expect(runCli(initDir, ['sync'], home).status).toBe(0);
    const snap1 = trackedFiles.map(rel => sha256File(join(initDir, rel)));
    expect(runCli(initDir, ['sync'], home).status).toBe(0);
    const snap2 = trackedFiles.map(rel => sha256File(join(initDir, rel)));
    expect(snap2).toEqual(snap1);

    // 2. adopt 重复 --ai-tool 一次性接入双宿主并 sync
    const rAdopt = runCli(adoptDir, ['adopt', '--locale', 'zh', '--ai-tool', 'antigravity', '--ai-tool', 'pi'], home);
    expect(rAdopt.status, rAdopt.stderr).toBe(0);
    const adoptCfg = JSON.parse(readFileSync(join(adoptDir, 'logos/logos.config.json'), 'utf-8'));
    expect(adoptCfg.aiTool).toEqual(['antigravity', 'pi']);
    expect(existsSync(join(adoptDir, '.agents/hooks.json'))).toBe(true);
    expect(existsSync(join(adoptDir, '.agents/openlogos/antigravity.cjs'))).toBe(true);
    expect(existsSync(join(adoptDir, '.pi/extensions/openlogos.ts'))).toBe(true);
    expect(runCli(adoptDir, ['sync'], home).status).toBe(0);

    // 3. 含非法工具时 fail-closed 拒绝且不写配置
    const rBad = runCli(badDir, ['init', 'bad', '--locale', 'zh', '--ai-tool', 'antigravity,bad-tool'], home);
    expect(rBad.status).not.toBe(0);
    expect(existsSync(join(badDir, 'logos/logos.config.json'))).toBe(false);
  }, 40_000);
});
