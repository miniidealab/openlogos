/**
 * slice-05-skills-release-0-16-38-install 实现验收（提案 fix-change-lint-delta-false-rejects）。
 *
 * 覆盖 ST-S39-38：技能指引、lint 与 merge 三处结论一致（需求 AC-LINT-DELTA-14；功能规格 §2.119.8）。
 * 读取的是本仓根 `skills/` 下的权威技能文件，不读 `logos/skills/` 的副本。
 * 结果由全局 OpenLogos reporter 依 it 标题中的 ID 写入 logos/resources/verify/test-results.jsonl。
 */
import { afterAll, describe, expect, it } from 'vitest';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { invoke } from './frontier-fixture.js';
import { ADD_COLUMN, MIGRATION, SCHEMA, SCHEMA_SQL, SLUG, lintProject, marker, sha256 } from './sql-delta-fixture.js';

const roots: string[] = [];
afterAll(() => { while (roots.length) rmSync(roots.pop()!, { recursive: true, force: true }); });

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const skill = (name: string) => readFileSync(join(REPO_ROOT, 'skills', name, 'SKILL.md'), 'utf8');
/** 取出标题为 `title` 的章节正文（到下一个同级或更高级标题为止）。 */
function section(text: string, title: string): string {
  const lines = text.split('\n');
  const start = lines.findIndex(l => /^#{1,6} /.test(l) && l.replace(/^#+/, '').trim() === title);
  if (start < 0) throw new Error(`技能中找不到章节：${title}`);
  const level = lines[start].length - lines[start].replace(/^#+/, '').length;
  let end = start + 1;
  while (end < lines.length && !(new RegExp(`^#{1,${level}} `).test(lines[end]))) end += 1;
  return lines.slice(start + 1, end).join('\n');
}

const TRACE = 'logos/resources/api/core-08-traceability.json';
const TRACE_OLD = '[\n  { "id": "cmd-1" }\n]\n';
const TRACE_NEW = '[\n  { "id": "cmd-1" },\n  { "id": "cmd-2" }\n]\n';

describe('S39 场景测试——技能指引与 CLI 结论一致', () => {
  it('ST-S39-38: 技能指引、lint 与 merge 三处结论一致', () => {
    // ───── ① 四份技能的分流条款 ─────
    const api = skill('api-designer');
    const db = skill('db-designer');
    const mergeExecutor = skill('merge-executor');
    const changeWriter = skill('change-writer');
    for (const [name, text] of [['api-designer', api], ['db-designer', db], ['merge-executor', mergeExecutor], ['change-writer', changeWriter]] as const) {
      expect(text, `${name} 应引用功能规格 §2.119`).toContain('§2.119');
    }
    // 四份技能都有分流小节
    const apiPlain = section(api, 'S39 delta 模式补充：api 目录下的普通 JSON（fix-change-lint-delta-false-rejects）');
    const dbMigration = section(db, 'S39 delta 模式补充：独立迁移文件（fix-change-lint-delta-false-rejects）');
    const cwSection = section(changeWriter, 'Step 6 补充四：api 目录下的普通 JSON 与 SQL 增量迁移的 delta 写法（fix-change-lint-delta-false-rejects）');
    const meSection = section(mergeExecutor, '3. 类别语法与最低校验（强制）');
    // api-designer 的 MODIFY 条款不再无条件要求「payload 是完整 OpenAPI」
    const apiModify = section(api, 'MODIFY');
    expect(apiModify).not.toContain('其后 payload 是完整 OpenAPI。');
    expect(apiModify).toContain('没有声明 `openapi` 的 `.json` 目标是普通 JSON');
    expect(apiPlain).toContain('不要给普通 JSON 补这些字段');
    expect(apiPlain).toContain('根可以是对象、数组或标量');
    // merge-executor：api JSON 第 2 条与 database SQL 条款含普通 JSON 与增量迁移的分支，没有适配器不是拒绝理由
    expect(meSection).toContain('普通 JSON');
    expect(meSection).toContain('增量迁移 delta');
    expect(meSection).toContain('§2.52.3');
    expect(meSection).toContain('不是拒绝理由');
    expect(meSection).not.toContain('若缺失或无对应 validator，plan 应为 AMBIGUOUS');
    // db-designer：迁移文件不在空库执行；没有适配器不是拒绝理由；不能整份替换建表文件
    expect(dbMigration).toContain('不执行（空库里没有被修改的表）');
    expect(dbMigration).toContain('不是拒绝理由');
    expect(section(db, 'MODIFY')).toContain('新建独立的迁移文件');
    // change-writer：两类 delta 的写法与原型前缀
    expect(cwSection).toContain('不要为了过检查加一张用不到的表');
    expect(section(changeWriter, '⑤ 原型作为 page-design delta 产出 + 填写声明段')).toContain('<模块>-NN-<slug>.html');

    // ───── ②③ 按指引写出的同一组 delta，在两个尚未合并的同源夹具中经 lint 与 merge ─────
    const deltas = {
      'api/core-08-traceability.json': `${marker('MODIFY', TRACE)}${TRACE_NEW}`,
      'database/migration-001-add-active.sql': `${marker('CREATE', MIGRATION)}${ADD_COLUMN}`,
    };
    const expectedHint: Record<string, string> = { sqlite: '未执行 sqlite 隔离执行预检', mysql: '适配器尚未实现' };
    for (const dialect of ['sqlite', 'mysql'] as const) {
      const root = lintProject(roots, { dialect, targets: { [TRACE]: TRACE_OLD, [SCHEMA]: SCHEMA_SQL }, deltas });
      // 各自独立合并：迁移目标起初不存在，提案没有合并过
      expect(existsSync(join(root, MIGRATION)), dialect).toBe(false);
      expect(existsSync(join(root, 'logos/changes', SLUG, 'SPEC_MERGED')), dialect).toBe(false);

      const lint = invoke(['change-lint', '--slug', SLUG, '--format', 'json'], root);
      expect(lint.status, `${dialect}：${lint.stdout}\n${lint.stderr}`).toBe(0);
      const data = JSON.parse(lint.stdout.trim().split('\n').pop()!).data as
        { violations: unknown[]; warnings?: Array<Record<string, string>> };
      expect(data.violations, dialect).toEqual([]);
      const skipped = (data.warnings ?? []).filter(w => w.code === 'sql_dialect_precheck_skipped');
      expect(skipped, dialect).toHaveLength(1);
      expect(skipped[0].message, dialect).toContain(expectedHint[dialect]);
      expect(Object.keys(skipped[0]).sort(), dialect).toEqual(['code', 'fix_hint', 'message']);

      const merged = invoke(['merge', SLUG, '--format', 'json'], root);
      expect(merged.status, `${dialect}：${merged.stdout}\n${merged.stderr}`).toBe(0);
      const mergeData = JSON.parse(merged.stdout.trim().split('\n').pop()!).data as { result?: string; targets: string[] };
      // 这次合并确实处理了这两个目标（不是 already-merged）
      expect(mergeData.result, dialect).not.toBe('already-merged');
      expect(mergeData.targets, dialect).toEqual(expect.arrayContaining([TRACE, MIGRATION]));
      expect(existsSync(join(root, 'logos/changes', SLUG, 'SPEC_MERGED')), dialect).toBe(true);
      // 迁移文件从不存在变为字节等于加列脚本；追溯表字节等于 delta 正文；原建表文件字节不变
      expect(readFileSync(join(root, MIGRATION)).equals(Buffer.from(ADD_COLUMN, 'utf8')), dialect).toBe(true);
      expect(readFileSync(join(root, TRACE)).equals(Buffer.from(TRACE_NEW, 'utf8')), dialect).toBe(true);
      expect(sha256(readFileSync(join(root, SCHEMA))), dialect).toBe(sha256(Buffer.from(SCHEMA_SQL, 'utf8')));
    }
  });
});
