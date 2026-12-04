/**
 * default-deploy-env-and-spec-debt 切片 3：change-writer / deployment-designer 写明新的部署决定优先顺序
 * （功能规格 §2.125.2，决策 D16；需求 AC-DEFAULT-DEPLOY-03）。
 * 用例 ID 与 logos/resources/test/core-S09-test-cases.md「S09 提案默认环境即默认部署测试（default-deploy-env-and-spec-debt）」
 * 严格对齐：UT-S09-578。读根技能与在一次性 zh 项目中 `openlogos sync` 部署的副本（执行本仓构建后的 cli/dist/index.js）。
 * 测试结果由全局 OpenLogos reporter（vitest.config.ts 注册）写入 logos/resources/verify/test-results.jsonl。
 */
import { describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

vi.setConfig({ testTimeout: 180_000 });

const CLI_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = resolve(CLI_ROOT, '..');
const CLI = join(CLI_ROOT, 'dist', 'index.js');

/** 从标题行起截到下一个同级或更高级标题之前。 */
function sectionOf(text: string, heading: string): string {
  const lines = text.split('\n');
  const start = lines.findIndex(l => l.startsWith(heading));
  expect(start, `找到章节：${heading}`).toBeGreaterThanOrEqual(0);
  const level = heading.match(/^#+/)![0].length;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (new RegExp(`^#{1,${level}} `).test(lines[i])) { end = i; break; }
  }
  return lines.slice(start, end).join('\n');
}

describe('S09 提案默认环境即默认部署 — 技能文本', () => {
  it('UT-S09-578: change-writer 与 deployment-designer 写明新的优先顺序', () => {
    const cw = readFileSync(join(REPO, 'skills/change-writer/SKILL.md'), 'utf-8');
    const cwEn = readFileSync(join(REPO, 'skills/change-writer/SKILL.en.md'), 'utf-8');
    const dd = readFileSync(join(REPO, 'skills/deployment-designer/SKILL.md'), 'utf-8');

    const zh = sectionOf(cw, '#### 部署决定与提案默认部署环境');
    for (const rule of [
      '用户在本次需求中明确说「这次不部署」', '移除 `tasks.md` 中 `openlogos change` 预填的 `[deploy]` 段',
      '用户在本次需求中明确指定了另一个目标环境', '不得留下指向默认环境的待执行部署任务',
      '默认需要部署，纯文档、纯规格类提案也不例外', '**不构成覆盖**', '不要把它作为待用户确认的问题放进 unresolved',
      '没有适用的默认环境', '按变更内容判断',
      '「显式不部署 + 自动模式」', '「无覆盖指令 + 自动模式」',
    ]) expect(zh, `change-writer 中文节含：${rule}`).toContain(rule);
    expect(zh, '不再含旧语义').not.toContain('默认值不参与');

    const en = sectionOf(cwEn, '## Proposal default environment means deploy');
    for (const rule of [
      'do not deploy this time', 'remove the `[deploy]` section', 'named a different target environment',
      'no pending deploy task still points to the default environment', 'documentation-only and spec-only proposals included',
      'does **not** override the default', 'explicit no-deploy + `--auto`', 'No override + `--auto`',
    ]) expect(en, `change-writer 英文节含：${rule}`).toContain(rule);

    expect(dd).toContain('「新提案默认需要部署到这个环境」');
    expect(dd).toContain('设置后新提案默认部署到该环境，纯文档提案也一样');
    expect(dd).not.toContain('它不决定提案是否需要部署');

    // sync 部署到一次性 zh 项目的副本与根技能逐字节一致
    const tmp = mkdtempSync(join(tmpdir(), 'ol-s09-dde-sync-'));
    try {
      expect(spawnSync('git', ['init', '-q'], { cwd: tmp }).status).toBe(0);
      const run = (args: string[]) => spawnSync(process.execPath, [CLI, ...args], { cwd: tmp, encoding: 'utf-8', timeout: 120_000 });
      const init = run(['init', '--locale', 'zh', '--ai-tool', 'other']);
      expect(init.status, init.stderr).toBe(0);
      const sync = run(['sync']);
      expect(sync.status, sync.stderr).toBe(0);
      for (const name of ['change-writer', 'deployment-designer']) {
        const deployed = readFileSync(join(tmp, 'logos/skills', name, 'SKILL.md'));
        const source = readFileSync(join(REPO, 'skills', name, 'SKILL.md'));
        expect(deployed.equals(source), `${name} 部署副本与根文件逐字节一致`).toBe(true);
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
