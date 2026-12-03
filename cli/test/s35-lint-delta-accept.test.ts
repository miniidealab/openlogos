/**
 * slice-02-sql-incremental-migration 实现验收（S35 侧；提案 fix-change-lint-delta-false-rejects）。
 *
 * 覆盖 UT-S35-240～UT-S35-242，对应场景 S35「合法 delta 的受理修正」Step 1～4、EX-35D.2、EX-35D.3，
 * 功能规格 §2.119、§2.52.4、§2.52.7。校验入口自身的分支由 s39-api-plain-json / s39-sql-incremental-migration
 * 覆盖；这里只验证 change-lint 如何消费它们的结论。
 * 结果由全局 OpenLogos reporter 依 it 标题中的 ID 写入 logos/resources/verify/test-results.jsonl。
 *
 * 降级提示只按公开契约断言：`warnings[]` 每项的 `code`、`message`、`fix_hint`，并断言没有其他字段。
 */
import { afterAll, describe, expect, it } from 'vitest';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { runChangeLint } from '../src/lib/change-lint.js';
import {
  ADD_COLUMN, CONDITIONAL_A, MIGRATION, SCHEMA, SCHEMA_SQL, SLUG, lintProject, marker,
} from './sql-delta-fixture.js';

const roots: string[] = [];
afterAll(() => { while (roots.length) rmSync(roots.pop()!, { recursive: true, force: true }); });

const TRACE = 'logos/resources/api/core-08-traceability.json';
const API = 'logos/resources/api/core-api.json';
const SQL_CODE = 'sql_dialect_precheck_skipped';

const openApi = (version: string) => `${JSON.stringify({
  openapi: version, info: { title: 'Fixture API', version: '1.0.0' },
  paths: { '/items': { get: {
    operationId: 'listItems', security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'ok' }, 400: { description: 'error' } },
  } } },
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } },
    schemas: { Item: { type: 'object', deprecated: false } },
  },
}, null, 2)}\n`;

const TARGETS = { [TRACE]: '[\n  { "id": "cmd-1" }\n]\n', [API]: openApi('3.0.3'), [SCHEMA]: SCHEMA_SQL };

function lint(root: string) {
  const result = runChangeLint(root, join(root, 'logos/changes', SLUG), SLUG);
  return {
    pass: result.violations.length === 0,
    violations: result.violations,
    invalid: result.violations.filter(v => v.code === 'non_markdown_delta_invalid'),
    warnings: (result.warnings ?? []) as Array<Record<string, string>>,
    l4: result.checks.find(c => c.id === 4),
  };
}
const sqlWarnings = (run: ReturnType<typeof lint>) => run.warnings.filter(w => w.code === SQL_CODE);

describe('S35 合法 delta 的受理修正 — L4 消费校验入口的结论', () => {
  it('UT-S35-240: L4 不再因普通 JSON 与增量迁移报违规', () => {
    const root = lintProject(roots, {
      dialect: 'postgresql', targets: TARGETS,
      deltas: {
        'api/core-08-traceability.json': `${marker('MODIFY', TRACE)}[\n  { "id": "cmd-1" },\n  { "id": "cmd-2" }\n]\n`,
        'database/migration-001-add-active.sql': `${marker('CREATE', MIGRATION)}${ADD_COLUMN}`,
      },
    });
    const run = lint(root);
    expect(run.invalid).toEqual([]);
    expect(run.l4?.violations).toBe(0);
    expect(run.violations).toEqual([]);
    expect(run.pass).toBe(true);
  });

  it('UT-S35-241: 留痕进 warnings，不改变门禁结论', () => {
    const delta = (body: string) => ({ 'database/migration-001-add-active.sql': `${marker('CREATE', MIGRATION)}${body}` });
    // sqlite 轮：增量迁移不在空库执行
    const sqlite = lint(lintProject(roots, { dialect: 'sqlite', targets: TARGETS, deltas: delta(ADD_COLUMN) }));
    // mysql 轮（未声明版本）：适配器未实现 + 版本条件语句没有计入
    const mysql = lint(lintProject(roots, { dialect: 'mysql', targets: TARGETS, deltas: delta(CONDITIONAL_A) }));
    for (const [label, run] of [['sqlite', sqlite], ['mysql', mysql]] as const) {
      expect(run.pass, label).toBe(true);
      expect(run.violations, label).toEqual([]);
      for (const w of sqlWarnings(run)) expect(Object.keys(w).sort(), label).toEqual(['code', 'fix_hint', 'message']);
    }

    const s = sqlWarnings(sqlite);
    expect(s).toHaveLength(1);
    expect(s[0].message).toContain('deltas/database/migration-001-add-active.sql');
    expect(s[0].message).toContain('未执行 sqlite 隔离执行预检');
    expect(s[0].message).toContain('已执行层级：structure');
    expect(s[0].message).toContain('缺失：无');
    expect(s[0].fix_hint).toContain('无法在空库中执行');

    const m = sqlWarnings(mysql);
    expect(m).toHaveLength(2);
    const notImplemented = m.filter(w => w.message.includes('适配器尚未实现'));
    const conditional = m.filter(w => w.message.includes('80400'));
    expect(notImplemented).toHaveLength(1);
    expect(conditional).toHaveLength(1);
    expect(conditional[0]).not.toBe(notImplemented[0]);
    expect(conditional[0].message).toContain('CREATE TABLE device_log');
    expect(conditional[0].fix_hint).toContain('tech_stack.database');
    expect(conditional[0].fix_hint).toContain('version');
    for (const w of m) expect(w.message).toContain('已执行层级：structure');
  });

  it('UT-S35-242: 对照的不合规 delta 仍报原错误码', () => {
    const arms: Array<[string, Record<string, string>, string]> = [
      ['① 声明了不受支持的 openapi 版本', { 'api/core-api.json': `${marker('MODIFY', API)}${openApi('2.0')}` }, '3.0.x 或 3.1.x'],
      ['② 把 OpenAPI 文件替换为未声明 openapi 的对象', { 'api/core-api.json': `${marker('MODIFY', API)}{"commands":[]}\n` }, '替换内容必须保留 openapi 声明'],
      ['③ 建表却没有主键', {
        'database/new-tables.sql': `${marker('CREATE', 'logos/resources/database/new-tables.sql')}${SCHEMA_SQL.replace(' PRIMARY KEY', '')}`,
      }, '缺主键'],
      ['④ 加列脚本整份替换建表文件', { 'database/schema.sql': `${marker('MODIFY', SCHEMA)}${ADD_COLUMN}` }, '新建独立的迁移文件'],
      ['⑤ 普通 JSON 含重复键', { 'api/core-08-traceability.json': `${marker('MODIFY', TRACE)}[{"id":1,"id":2}]\n` }, 'JSON 不合法'],
    ];
    for (const [label, deltas, verdict] of arms) {
      const run = lint(lintProject(roots, { dialect: 'postgresql', targets: TARGETS, deltas }));
      expect(run.pass, label).toBe(false);
      expect(run.invalid, label).toHaveLength(1);
      expect(run.invalid[0].message, label).toContain(verdict);
      expect(run.invalid[0].check_layer, label).toBe(4);
      expect(run.invalid[0].path, label).toContain(Object.keys(deltas)[0]);
      expect(run.l4?.violations, label).toBe(1);
    }
  });
});
