/**
 * fix-hook-skill-vitest-e2big：change-writer 技能与变更管理规范不再要求已于 0.15.0 废止的规格闭包（Team #21）。
 *
 * 覆盖 UT-S09-553（与 logos/resources/test/core-S09-test-cases.md「change-writer 技能不再要求已废止的规格闭包测试」对齐）。
 * 读取本仓技能、插件技能与规范；以本仓构建的 CLI 在一次性项目中 init，比对部署的技能副本。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S09）。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CLI, REPO_ROOT } from './select-tests-entry-fixture.js';

const dirs: string[] = [];
afterEach(() => { while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true }); });

const read = (rel: string): string => readFileSync(join(REPO_ROOT, rel), 'utf-8');

/** 从标题行起，到下一个同级或更高级标题之前（跳过代码块内的行）。 */
function sectionOf(text: string, heading: string): string {
  const lines = text.split('\n');
  const start = lines.indexOf(heading);
  expect(start, `找不到「${heading}」`).toBeGreaterThanOrEqual(0);
  const level = heading.match(/^#+/)![0].length;
  let fence: string | null = null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    const m = /^(`{3,})/.exec(lines[i]);
    if (m) { fence = fence === null ? m[1] : (lines[i].trim() === fence ? null : fence); continue; }
    if (fence === null && new RegExp(`^#{1,${level}} `).test(lines[i])) { end = i; break; }
  }
  return lines.slice(start, end).join('\n');
}

describe('S09 change-writer 不再要求已废止的规格闭包', () => {
  it('UT-S09-553: change-writer 技能与变更管理规范不再以 baseline_closure 为要求或条件', () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'ol-cw-closure-')));
    dirs.push(root);
    const res = spawnSync(process.execPath, [CLI, 'init', 'cw-closure', '--locale', 'zh', '--ai-tool', 'claude-code'], {
      cwd: root, encoding: 'utf-8', env: { ...process.env, OPENLOGOS_CODEX_PERSONAL_HOME: join(root, '.codex-home') },
    });
    expect(res.status, res.stderr).toBe(0);

    const zh = read('skills/change-writer/SKILL.md');
    const skills: Array<[string, string]> = [
      ['skills/change-writer/SKILL.md', zh],
      ['skills/change-writer/SKILL.en.md', read('skills/change-writer/SKILL.en.md')],
      ['plugin/skills/change-writer/SKILL.md', read('plugin/skills/change-writer/SKILL.md')],
      ['一次性项目 logos/skills/change-writer/SKILL.md', readFileSync(join(root, 'logos/skills/change-writer/SKILL.md'), 'utf-8')],
    ];
    for (const [name, text] of skills) {
      expect(text.split('\n'), name).not.toContain('## S39：按触达目标形成规格闭包（baseline-on-touch）');
      expect(text, name).not.toContain('baseline_closure:');
      expect(text, name).not.toContain('P==T==D');
      expect(text, name).not.toContain('无 JIT 红线');
    }

    // 场景 CREATE 模板一节仍在，「强制适用」以「delta 新建场景文档」为条件
    expect(zh.split('\n')).toContain('## S39 场景 CREATE canonical 模板与结构 lint 收据');
    const trigger = sectionOf(zh.slice(zh.indexOf('## S39 场景 CREATE canonical 模板与结构 lint 收据')), '### 强制适用');
    expect(trigger).toContain('delta 新建场景文档');
    expect(trigger).not.toContain('baseline_closure');

    // 仍有效的写作规则移入「Step 6 补充五」
    const general = sectionOf(zh, '## Step 6 补充五：delta 写作通则（effective view、整文件控制行与单一 delta）');
    expect(general).toContain('## MODIFIED — <target>（整文件替换）');
    expect(general).toContain('## ADDED — <target>（新文件，整文件）');
    expect(general).toContain('同一 canonical target 只能有一份 delta');

    // 变更管理规范的生产端完成条件指向技能一节
    const production = sectionOf(read('spec/change-management.md'), '### 生产端完成条件');
    expect(production).not.toContain('baseline_closure');
    expect(production).not.toContain('baseline-closure.md` §17');
    expect(production).toContain('「S39 场景 CREATE canonical 模板与结构 lint 收据」');

    // init 部署的技能副本与本仓逐字节相同
    expect(readFileSync(join(root, 'logos/skills/change-writer/SKILL.md'), 'utf-8')).toBe(zh);
  });
});
