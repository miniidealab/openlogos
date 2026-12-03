/**
 * slice-04-prototype-module-prefix 实现验收（S35 侧；提案 fix-change-lint-delta-false-rejects）。
 *
 * 覆盖 UT-S35-243、UT-S35-244 与 ST-S35-40，对应场景 S35「合法 delta 的受理修正」Step 5～8、
 * EX-35D.1、EX-35D.4～EX-35D.6，功能规格 §2.119.7。
 * 结果由全局 OpenLogos reporter 依 it 标题中的 ID 写入 logos/resources/verify/test-results.jsonl。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runChangeLint } from '../src/lib/change-lint.js';
import { MOBILE_PROTO, NEW_MOBILE, createPm, sha, type PmFixture } from './prototype-module-fixture.js';
import { ADD_COLUMN, MIGRATION, SCHEMA, SCHEMA_SQL, marker } from './sql-delta-fixture.js';

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

const CLI = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'dist', 'index.js');
const TRACE = 'logos/resources/api/core-08-traceability.json';
const TRACE_OLD = '[\n  { "id": "cmd-1" }\n]\n';
const TRACE_NEW = '[\n  { "id": "cmd-1" },\n  { "id": "cmd-2" }\n]\n';
const TARGETS = { [TRACE]: TRACE_OLD, [SCHEMA]: SCHEMA_SQL };
const database = (dialect: string) => `tech_stack:\n  database: ${dialect}\n`;

function lint(f: PmFixture) {
  const result = runChangeLint(f.root, f.dir, f.slug);
  return {
    pass: result.violations.length === 0,
    violations: result.violations,
    l7: result.checks.find(c => c.id === 7),
    basename: result.violations.filter(v => v.code === 'prototype_basename_invalid'),
  };
}

/** 真实 CLI 子进程（不带入测试进程的内部变量）。 */
function cli(cwd: string, args: string[]) {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (k.startsWith('OPENLOGOS_INTERNAL_') || k === 'NODE_ENV' || typeof v !== 'string') continue;
    env[k] = v;
  }
  env.NODE_ENV = 'production';
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8', env, timeout: 120_000 });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

describe('S35 合法 delta 的受理修正 — L7 与三类 delta 同现', () => {
  it('UT-S35-243: L7 按已登记模块校验原型文件名', () => {
    // ① 声明其他已登记模块前缀的原型
    const ok = lint(createPm(cleanups));
    expect(ok.basename).toEqual([]);
    expect(ok.l7?.violations).toBe(0);
    expect(ok.pass).toBe(true);

    // ② 未登记的前缀
    const bad = lint(createPm(cleanups, { prototypes: { 'tablet-01-home.html': NEW_MOBILE } }));
    expect(bad.basename).toHaveLength(1);
    expect(bad.basename[0].check_layer).toBe(7);
    expect(bad.basename[0].message).toContain('可用模块前缀');
    expect(bad.basename[0].message).toContain('core');
    expect(bad.basename[0].message).toContain('mobile');

    // ③ 项目清单无法解析：完整命令到不了 L7，以操作错误 module_unresolved 退出
    const broken = createPm(cleanups);
    writeFileSync(join(broken.root, 'logos/logos-project.yaml'), 'project:\n  name: [unclosed\nmodules:\n  - id: core\n   bad: :\n');
    expect(existsSync(CLI)).toBe(true);
    const r = cli(broken.root, ['change-lint', '--slug', broken.slug, '--format', 'json']);
    expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(1);
    const envelope = JSON.parse(r.stderr.trim().split('\n').pop()!);
    expect(envelope.error.code).toBe('module_unresolved');
    // stdout 没有 lint 结果（没有 L7 的结论）
    expect(r.stdout).not.toContain('"violations"');
    expect(r.stdout).not.toContain('prototype_basename_invalid');
  });

  it('UT-S35-244: 三类 delta 同现时各自独立判定', () => {
    const f = createPm(cleanups, {
      projectExtra: database('postgresql'),
      targets: TARGETS,
      prototypes: { 'tablet-01-home.html': NEW_MOBILE },
      deltas: {
        // 受理：数组根的追溯表
        'api/core-08-traceability.json': `${marker('MODIFY', TRACE)}${TRACE_NEW}`,
        // 被拒：加列脚本整份替换建表文件
        'database/schema.sql': `${marker('MODIFY', SCHEMA)}${ADD_COLUMN}`,
      },
    });
    const run = lint(f);
    expect(run.pass).toBe(false);
    const sorted = run.violations.map(v => v.code).sort();
    expect(sorted).toEqual(['non_markdown_delta_invalid', 'prototype_basename_invalid']);
    const invalid = run.violations.find(v => v.code === 'non_markdown_delta_invalid')!;
    expect(invalid.path).toContain('deltas/database/schema.sql');
    expect(invalid.message).toContain('新建独立的迁移文件');
    // 追溯表的 delta 不在违规中
    for (const v of run.violations) expect(v.path).not.toContain('core-08-traceability.json');
  });
});

describe('S35 场景测试——真实 CLI 下三类 delta 同在一个提案', () => {
  it('ST-S35-40: 真实 CLI：复现卡住合并的三类 delta，lint 与 merge 结论一致', () => {
    expect(existsSync(CLI)).toBe(true);
    const migration = `${ADD_COLUMN}CREATE INDEX idx_devices_active ON devices(active);\n`;
    const f = createPm(cleanups, {
      slug: 'st35-40',
      projectExtra: database('mysql'),
      targets: TARGETS,
      deltas: {
        'api/core-08-traceability.json': `${marker('MODIFY', TRACE)}${TRACE_NEW}`,
        'database/migration-001-add-active.sql': `${marker('CREATE', MIGRATION)}${migration}`,
      },
    });
    const schemaHash = sha(SCHEMA_SQL);

    const lintRun = cli(f.root, ['change-lint', '--slug', f.slug, '--format', 'json']);
    expect(lintRun.status, `${lintRun.stdout}\n${lintRun.stderr}`).toBe(0);
    const data = JSON.parse(lintRun.stdout.trim().split('\n').pop()!).data as
      { violations: unknown[]; warnings?: Array<Record<string, string>> };
    expect(data.violations).toEqual([]);
    const skipped = (data.warnings ?? []).filter(w => w.code === 'sql_dialect_precheck_skipped');
    expect(skipped).toHaveLength(1);
    expect(skipped[0].message).toContain('适配器尚未实现');
    expect(Object.keys(skipped[0]).sort()).toEqual(['code', 'fix_hint', 'message']);

    const merged = cli(f.root, ['merge', f.slug]);
    expect(merged.status, `${merged.stdout}\n${merged.stderr}`).toBe(0);
    expect(existsSync(join(f.dir, 'SPEC_MERGED'))).toBe(true);
    // 追溯表与迁移文件落盘且字节等于 delta 正文；建表文件字节不变；mobile 原型为提案里的新内容
    expect(readFileSync(join(f.root, TRACE)).equals(Buffer.from(TRACE_NEW, 'utf8'))).toBe(true);
    expect(readFileSync(join(f.root, MIGRATION)).equals(Buffer.from(migration, 'utf8'))).toBe(true);
    expect(sha(readFileSync(join(f.root, SCHEMA), 'utf8'))).toBe(schemaHash);
    expect(readFileSync(join(f.resourceDir, MOBILE_PROTO)).equals(Buffer.from(NEW_MOBILE, 'utf8'))).toBe(true);
  });
});
