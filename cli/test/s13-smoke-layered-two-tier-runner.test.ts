/**
 * 安装态 smoke runner `scripts/smoke-layered-two-tier-scope.js` 的判据（layered-two-tier-scope，评审 code-r1 F1）。
 *
 * 不落真实全局环境：以本仓构建后的 cli/dist/index.js 为入口直接调用 runner 的分派函数。
 * 反例入口：包一层转发到同一构建，只把 `verify` 的结果改成退出码 1、`gate.result="FAIL"`——调用记录与警告保持正确。
 * runner 必须把这种安装态记为 fail（三组残留 proposal_only 的 verify 都失败时，SMOKE-core-438 不能通过）。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

vi.setConfig({ testTimeout: 300_000 });

const CLI = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'dist', 'index.js');
const RUNNER = resolve(dirname(fileURLToPath(import.meta.url)), '../../scripts/smoke-layered-two-tier-scope.js');

const dirs: string[] = [];
afterEach(() => { while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true }); });

/** 转发到真实构建的入口：`verify` 照常执行（入口被调用、调用记录与警告都真实），但输出的门禁改为 FAIL、退出码改为 1。 */
function failingVerifyEntry(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'openlogos-ltt-fake-')));
  dirs.push(dir);
  const path = join(dir, 'fake-cli.mjs');
  writeFileSync(path, `import { spawnSync } from 'node:child_process';
const args = process.argv.slice(2);
const r = spawnSync(process.execPath, [${JSON.stringify(CLI)}, ...args], { encoding: 'utf8', stdio: ['inherit', 'pipe', 'pipe'] });
let out = r.stdout ?? '';
let status = r.status ?? 1;
if (args[0] === 'verify') {
  const lines = out.trimEnd().split('\\n');
  const i = lines.map(l => l.trim().startsWith('{')).lastIndexOf(true);
  if (i >= 0) {
    const env = JSON.parse(lines[i]);
    env.data.gate = { result: 'FAIL', reason: 'failed_cases' };
    lines[i] = JSON.stringify(env);
    out = lines.join('\\n') + '\\n';
  }
  status = 1;
}
process.stdout.write(out);
process.stderr.write(r.stderr ?? '');
process.exit(status);
`);
  return path;
}

describe('安装态 smoke runner 判据：分层验收两档（不落真实全局环境）', () => {
  it('internal-ltt-smoke-01: verify 全部失败时 SMOKE-core-438 记为 fail，真实构建下记为 pass', async () => {
    const runner = await import(RUNNER);
    const deployed = { candidate_version: runner.APPROVED_VERSION, deploy_id: 'test-deploy' };
    try {
      const bad = await runner.dispatchCases(failingVerifyEntry(), deployed, runner.CASES, ['SMOKE-core-438']);
      const row = bad.get('SMOKE-core-438');
      expect(row.status, row.detail).toBe('fail');
      expect(row.detail).toContain('verify 应以退出码 0 通过');
      expect(row.evidence).toContain('verify.exit=1');

      const good = await runner.dispatchCases(CLI, deployed, runner.CASES, ['SMOKE-core-438']);
      const ok = good.get('SMOKE-core-438');
      expect(ok.status, `${ok.detail}\n${(ok.evidence ?? []).filter((e: string) => !e.startsWith('artifact.')).join('\n')}`).toBe('pass');
    } finally {
      runner.cleanupScopes();
    }
  });
});
