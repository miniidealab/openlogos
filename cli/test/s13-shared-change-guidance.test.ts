/**
 * shared-path-declared-coverage 切片 4：shared_change 的填报口径（脚手架注释与 change-writer 规则）。
 * 用例 ID 与 logos/resources/test/core-S13-test-cases.md「S13 共享路径的覆盖声明测试（shared-path-declared-coverage）」严格对齐：
 * UT-S13-392、ST-S13-77。
 * 测试结果由全局 OpenLogos reporter（vitest.config.ts 注册）写入 logos/resources/verify/test-results.jsonl。
 *
 * 两条用例都执行本仓构建后的 cli/dist/index.js，在一次性 launched 项目（夹具 LV，不预置提案）中经 `openlogos change` 建立提案。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTestChangeSet } from '../src/lib/test-change-set.js';
import { createLv, destroyLv, lvEnv, put, runVerify, table } from './golden/s13-layered-fixture.mjs';

vi.setConfig({ testTimeout: 180_000 });

const CLI_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(CLI_ROOT, 'dist', 'index.js');
const REPO = resolve(CLI_ROOT, '..');

type Lv = ReturnType<typeof createLv>;
const made: Lv[] = [];
afterEach(() => { while (made.length) destroyLv(made.pop()!); });
function project(opts: Record<string, unknown> = {}): Lv {
  const f = createLv({ buildTestChangeSet, guard: 'none', ...opts });
  made.push(f);
  return f;
}
function change(f: Lv, slug: string): string {
  const r = spawnSync(process.execPath, [CLI, 'change', slug], { cwd: f.root, encoding: 'utf8', env: lvEnv(f), timeout: 120_000 });
  expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(0);
  return join(f.root, 'logos/changes', slug, 'proposal.md');
}
/** 把提案「受影响场景」段（zh）的 YAML 改写为给定内容。 */
function fillDeclaration(proposalPath: string, yaml: string): void {
  const content = readFileSync(proposalPath, 'utf8');
  const next = content.replace(/(## 受影响场景\s*\n+```yaml\n)[\s\S]*?(```)/, (_m, open, close) => `${open}${yaml}\n${close}`);
  expect(next).not.toBe(content);
  writeFileSync(proposalPath, next);
}
const executedOf = (run: { calls: any[] }): string[] => Array.from(new Set(run.calls.flatMap(c => c.executed as string[]))).sort();

describe('S13 共享路径的覆盖声明 — shared_change 的填报口径', () => {
  it('UT-S13-392: 脚手架对 shared_change 的注释与填报规则一致', () => {
    // zh
    const zh = readFileSync(change(project({ locale: 'zh' }), 'sc-zh'), 'utf8');
    const zhSection = /## 受影响场景\s*\n+```yaml\n([\s\S]*?)```/.exec(zh)?.[1] ?? '';
    expect(zhSection.split('\n')).toContain('shared_change: false         # 写 true 表示要求本次提案级验收执行全部用例');
    expect(zhSection).toContain('schema: openlogos/affected-scenarios@1');
    expect(zhSection).toContain('assessment: pending');
    expect(zhSection).toContain('scenarios: []');
    expect(zh).not.toContain('本次是否涉及共享代码、配置或依赖');
    // en
    const en = readFileSync(change(project({ locale: 'en' }), 'sc-en'), 'utf8');
    const enSection = /## Affected Scenarios\s*\n+```yaml\n([\s\S]*?)```/.exec(en)?.[1] ?? '';
    expect(enSection.split('\n')).toContain("shared_change: false         # true = run every case in this proposal's verify");
    expect(enSection).toContain('scenarios: []');
    expect(en).not.toContain('does this change touch shared code, configuration or dependencies');
    // change-writer Skill（随包部署的源文件，中英文）
    const skillZh = readFileSync(join(REPO, 'skills/change-writer/SKILL.md'), 'utf8');
    const ruleZh = skillZh.slice(skillZh.indexOf('- `shared_change`：'), skillZh.indexOf('- `scenarios`：只写'));
    expect(ruleZh).toContain('作者要求本次提案级验收执行全部用例');
    expect(ruleZh).toMatch(/\*\*不要\*\*因为下列情形写 `true`：依赖的新增、升级或移除；构建、运行或测试配置的改动/);
    expect(ruleZh).not.toMatch(/^\s*- 构建、运行或测试配置；/m);
    expect(ruleZh).not.toMatch(/^\s*- 依赖的新增、升级或移除。/m);
    const skillEn = readFileSync(join(REPO, 'skills/change-writer/SKILL.en.md'), 'utf8');
    const ruleEn = skillEn.slice(skillEn.indexOf('- **Affected Scenarios**'), skillEn.indexOf('- **Summary**'));
    expect(ruleEn).toContain('the author\n  asks for every case');
    expect(ruleEn).toContain('**Do not** write `true` merely because dependencies are added, upgraded or\n  removed, or because build / run / test configuration changes');
  });

  it('ST-S13-77: 端到端：依赖升级按新规则立案与作者要求全量', () => {
    const f = project({
      docs: { 'core-S08-test-cases.md': table(['UT-S08-01', 'UT-S08-02']) },
      layered: { enabled: true, shared_paths: [{ path: '**/package.json', covered_by: ['S08'] }] },
    });
    const proposal = change(f, 'dep-bump');
    // 按脚手架注释与 change-writer 规则：依赖升级、说得清波及范围 → shared_change: false
    fillDeclaration(proposal, 'schema: openlogos/affected-scenarios@1\nassessment: assessed\nshared_change: false\nscenarios: []');
    put(f.root, 'package.json', '{ "dependencies": { "left-pad": "^1.3.0" } }\n');
    const normal = runVerify(CLI, f);
    expect(normal.data.layers.expansion.level).toBe('none');
    expect(executedOf(normal)).toEqual(['UT-S03-01', 'UT-S08-01', 'UT-S08-02']);
    expect(normal.data.layers.shared_paths.covered).toEqual([{ file: 'package.json', scenarios: ['S08'] }]);
    // 作者要求全量
    fillDeclaration(proposal, 'schema: openlogos/affected-scenarios@1\nassessment: assessed\nshared_change: true\nscenarios: []');
    // 父进程已带着一份真子集清单（如由另一个分层验收入口启动）：全量时不得沿用它（code-r1 F1）
    const full = runVerify(CLI, f, { env: { OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS: JSON.stringify(['UT-S01-01']) } });
    expect(full.calls[0].eligible).toBeNull();
    expect(full.data.layers.expansion.level).toBe('full');
    expect(full.data.layers.expansion.reasons.map((r: any) => r.code)).toContain('shared_change_declared');
    expect(executedOf(full)).toEqual(full.data.layers.total.ids);
    expect(full.data.layers.total.count).toBe(full.data.summary.defined_count);
    expect(executedOf(full)).toContain('UT-S03-02');
  });
});
