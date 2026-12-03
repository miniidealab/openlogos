/**
 * slice-03-target-original-by-baseline 实现验收（提案 fix-change-lint-delta-false-rejects）。
 *
 * 覆盖 UT-S39-112 与 ST-S39-39，对应场景 S39「api JSON 与 SQL delta 的内容校验分流」Step 0、
 * EX-39D.15～EX-39D.18，S35 EX-35D.7，功能规格 §2.119.4「两次判断的方向不同」「目标原文的取值」。
 * 结果由全局 OpenLogos reporter 依 it 标题中的 ID 写入 logos/resources/verify/test-results.jsonl。
 *
 * 场景用例在一次性目录中执行真实 CLI（change-lint 与 merge；修正经再次 merge 的修正路径），
 * 不读写本仓的 `logos/`。
 */
import { afterAll, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { decodeUtf8Strict, validateAndStripNonMarkdownDelta } from '../src/lib/non-markdown-delta.js';
import { composeTargetBytes } from '../src/lib/merge-direct.js';
import { runChangeLint } from '../src/lib/change-lint.js';
import { invoke } from './frontier-fixture.js';
import {
  ADD_COLUMN, SCHEMA, SCHEMA_SQL, SLUG, lintProject, marker, minimalProject, put, sha256, writeTasks,
} from './sql-delta-fixture.js';

const roots: string[] = [];
afterAll(() => { while (roots.length) rmSync(roots.pop()!, { recursive: true, force: true }); });

const CONTRACTS = 'logos/resources/api/core-07-local-contracts.json';
const TRACE = 'logos/resources/api/core-08-traceability.json';
const API = 'logos/resources/api/core-api.json';
const MIGRATION_0 = 'logos/resources/database/migration-000.sql';
const KEEP_OPENAPI = '替换内容必须保留 openapi 声明';
const NEW_MIGRATION_FILE = '新建独立的迁移文件';

const openApi = (title: string) => `${JSON.stringify({
  openapi: '3.0.3', info: { title, version: '1.0.0' },
  paths: { '/items': { get: {
    operationId: 'listItems', security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'ok' }, 400: { description: 'error' } },
  } } },
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } },
    schemas: { Item: { type: 'object', deprecated: false } },
  },
}, null, 2)}\n`;

const MIGRATION_V1 = '-- migration: add created_at\n-- rollback: drop created_at\nALTER TABLE devices ADD COLUMN created_at TEXT;\n';
const MIGRATION_V2 = '-- migration: add created_at and an index\n-- rollback: drop the index and the column\nALTER TABLE devices ADD COLUMN created_at TEXT;\nCREATE INDEX idx_devices_created ON devices(created_at);\n';

describe('S39 目标原文 — 校验入口', () => {
  it('UT-S39-112: 目标的建表语句只在版本条件注释里；目标原文由调用方给出', () => {
    const CONDITIONAL_SCHEMA = '-- migration: create devices\n-- rollback: drop devices\n/*!80400 CREATE TABLE devices (id INT PRIMARY KEY) */;\n';
    const submit = (root: string, mode: 'CREATE' | 'MODIFY', target: string, body: string, targetOriginal?: string | null) =>
      validateAndStripNonMarkdownDelta(`${marker(mode, target)}${body}`, mode, target,
        { root, ...(targetOriginal !== undefined ? { targetOriginal } : {}) });

    // ① 三种版本下以 MODIFY 提交加列脚本
    const expected: Array<[string | undefined, boolean]> = [[undefined, false], ['8.0', true], ['8.4', false]];
    for (const [version, accepted] of expected) {
      const root = minimalProject(roots, 'mysql', version, { [SCHEMA]: CONDITIONAL_SCHEMA });
      const r = submit(root, 'MODIFY', SCHEMA, ADD_COLUMN);
      expect(r.ok, `版本 ${String(version)}：${r.message}`).toBe(accepted);
      if (!accepted) expect(r.message, String(version)).toContain('目标是建表文件');
      // 入口不写文件：三轮目标字节都不变
      expect(readFileSync(join(root, SCHEMA), 'utf8'), String(version)).toBe(CONDITIONAL_SCHEMA);
    }
    // 方向相反的对照：同一段条件建表语句放在「新迁移」里、未声明版本时不算建表语句（不触发五项检查）
    const undeclared = minimalProject(roots, 'mysql', undefined, { [SCHEMA]: CONDITIONAL_SCHEMA });
    const asNewContent = submit(undeclared, 'CREATE', 'logos/resources/database/other.sql',
      `${ADD_COLUMN}/*!80400 CREATE TABLE devices (id INT) */;\n`);
    expect(asNewContent.ok, asNewContent.message).toBe(true);

    // ② 未声明版本时把加列脚本作为新文件提交
    const asNewFile = submit(undeclared, 'CREATE', 'logos/resources/database/migration-001.sql', ADD_COLUMN);
    expect(asNewFile.ok, asNewFile.message).toBe(true);
    expect(asNewFile.payload).toBe(ADD_COLUMN);

    // ③ 磁盘上的目标声明了 openapi，但调用方给出的目标原文为 {}：按传入的原文判断，受理
    const diskOpenApi = minimalProject(roots, 'postgresql', undefined, { [CONTRACTS]: openApi('on disk') });
    const byOriginal = submit(diskOpenApi, 'MODIFY', CONTRACTS, 'false\n', '{}\n');
    expect(byOriginal.ok, byOriginal.message).toBe(true);
    expect(byOriginal.payload).toBe('false\n');
    // 不给出原文时回退为磁盘：同一提交被拒（证明 ③ 的受理来自传入的原文）
    expect(submit(diskOpenApi, 'MODIFY', CONTRACTS, 'false\n').ok).toBe(false);

    // ④ 反过来：磁盘上是 {}，传入的目标原文声明了 openapi
    const diskPlain = minimalProject(roots, 'postgresql', undefined, { [CONTRACTS]: '{}\n' });
    const protectedByOriginal = submit(diskPlain, 'MODIFY', CONTRACTS, 'false\n', openApi('before first merge'));
    expect(protectedByOriginal.ok).toBe(false);
    expect(protectedByOriginal.message).toContain(KEEP_OPENAPI);

    // SQL 一侧同理：磁盘上是建表文件，传入的原文是迁移文件 → 受理；反之拒绝
    const diskSchema = minimalProject(roots, 'postgresql', undefined, { [SCHEMA]: SCHEMA_SQL });
    expect(submit(diskSchema, 'MODIFY', SCHEMA, ADD_COLUMN, MIGRATION_V1).ok).toBe(true);
    const diskMigration = minimalProject(roots, 'postgresql', undefined, { [SCHEMA]: MIGRATION_V1 });
    const sqlProtected = submit(diskMigration, 'MODIFY', SCHEMA, ADD_COLUMN, SCHEMA_SQL);
    expect(sqlProtected.ok).toBe(false);
    expect(sqlProtected.message).toContain('目标是建表文件');
    // 调用方明确给出「没有原文」：增量迁移的整份替换按建表文件处理
    expect(submit(diskMigration, 'MODIFY', SCHEMA, ADD_COLUMN, null).ok).toBe(false);
  });
});

describe('S39 场景测试——真实 CLI 下直接提交与先合并再修正', () => {
  const TARGETS = {
    [CONTRACTS]: '{}\n',
    [TRACE]: '[\n  { "id": "cmd-1" }\n]\n',
    [API]: openApi('merged spec'),
    [MIGRATION_0]: MIGRATION_V1,
    [SCHEMA]: SCHEMA_SQL,
  };
  const D_CONTRACTS = 'api/core-07-local-contracts.json';
  const D_TRACE = 'api/core-08-traceability.json';
  const D_API = 'api/core-api.json';
  const D_MIGRATION_0 = 'database/migration-000.sql';
  const D_SCHEMA = 'database/schema.sql';

  const project = (deltas: Record<string, string>) => lintProject(roots, { dialect: 'postgresql', targets: TARGETS, deltas, git: true });
  const lint = (root: string) => {
    const r = invoke(['change-lint', '--slug', SLUG, '--format', 'json'], root);
    return { status: r.status, data: JSON.parse(r.stdout.trim().split('\n').pop()!).data, raw: `${r.stdout}\n${r.stderr}` };
  };
  const merge = (root: string) => {
    const r = invoke(['merge', SLUG, '--format', 'json'], root);
    let data: Record<string, unknown> | null = null;
    try { data = JSON.parse(r.stdout.trim().split('\n').pop()!).data; } catch { data = null; }
    return { status: r.status, data, raw: `${r.stdout}\n${r.stderr}` };
  };
  /** 把提案的整文件 delta 换成给定的一组（先清掉本夹具用到的旧 delta），并重写 tasks.md。 */
  const setDeltas = (root: string, deltas: Record<string, string>) => {
    for (const rel of [D_CONTRACTS, D_TRACE, D_API, D_MIGRATION_0, D_SCHEMA]) {
      rmSync(join(root, 'logos/changes', SLUG, 'deltas', rel), { force: true });
    }
    for (const [rel, content] of Object.entries(deltas)) put(root, `logos/changes/${SLUG}/deltas/${rel}`, content);
    writeTasks(root, Object.keys(deltas));
  };
  const invalid = (run: ReturnType<typeof lint>) =>
    (run.data.violations as Array<{ code: string; message: string; path: string }>).filter(v => v.code === 'non_markdown_delta_invalid');

  const FINAL = {
    [D_CONTRACTS]: `${marker('MODIFY', CONTRACTS)}false\n`,
    [D_MIGRATION_0]: `${marker('MODIFY', MIGRATION_0)}${MIGRATION_V2}`,
  };

  it('ST-S39-39: 真实 CLI：直接提交最终 delta 与先合并再修正，结论与最终字节相同', () => {
    // ───── 臂 A：直接提交最终 delta ─────
    const a = project(FINAL);
    const lintA = lint(a);
    expect(lintA.status, lintA.raw).toBe(0);
    const mergeA = merge(a);
    expect(mergeA.status, mergeA.raw).toBe(0);
    expect(existsSync(join(a, 'logos/changes', SLUG, 'SPEC_MERGED'))).toBe(true);

    // ───── 臂 B：先合并别的内容，再修正为同一份最终 delta ─────
    const b = project({
      [D_CONTRACTS]: `${marker('MODIFY', CONTRACTS)}${openApi('first merge')}`,
      [D_MIGRATION_0]: `${marker('MODIFY', MIGRATION_0)}${SCHEMA_SQL.replace(/devices/g, 'gadgets')}`,
    });
    const firstLint = lint(b);
    expect(firstLint.status, firstLint.raw).toBe(0);
    const firstMerge = merge(b);
    expect(firstMerge.status, firstMerge.raw).toBe(0);
    // 首次合并确实把两个目标改成了 OpenAPI 文档与建表文件（修正若回读磁盘就会被拒）
    expect(readFileSync(join(b, CONTRACTS), 'utf8')).toContain('"openapi"');
    expect(readFileSync(join(b, MIGRATION_0), 'utf8')).toContain('CREATE TABLE gadgets');
    setDeltas(b, FINAL);
    const amendLint = lint(b);
    expect(amendLint.status, amendLint.raw).toBe(0);
    expect(invalid(amendLint)).toEqual([]);
    const amendMerge = merge(b);
    expect(amendMerge.status, amendMerge.raw).toBe(0);
    expect(amendMerge.data?.result).toBe('amended');

    // 两臂的最终字节逐字节相同
    for (const [target, body] of [[CONTRACTS, 'false\n'], [MIGRATION_0, MIGRATION_V2]] as const) {
      const bytesA = readFileSync(join(a, target));
      const bytesB = readFileSync(join(b, target));
      expect(bytesA.equals(bytesB), target).toBe(true);
      expect(bytesA.equals(Buffer.from(body, 'utf8')), target).toBe(true);
    }

    // ───── 臂 C（对照）：首次合并之前就是 OpenAPI 文档 / 建表文件的目标，修正时仍受保护 ─────
    const c = project({
      [D_API]: `${marker('MODIFY', API)}${openApi('first merge')}`,
      [D_SCHEMA]: `${marker('MODIFY', SCHEMA)}${SCHEMA_SQL.replace('  name TEXT NOT NULL,\n', '  name TEXT NOT NULL,\n  active INTEGER,\n')}`,
    });
    expect(lint(c).status).toBe(0);
    expect(merge(c).status).toBe(0);
    const apiAfterFirst = sha256(readFileSync(join(c, API)));
    const schemaAfterFirst = sha256(readFileSync(join(c, SCHEMA)));
    setDeltas(c, {
      [D_API]: `${marker('MODIFY', API)}false\n`,
      [D_SCHEMA]: `${marker('MODIFY', SCHEMA)}${ADD_COLUMN}`,
    });
    const lintC = lint(c);
    expect(lintC.status, lintC.raw).toBe(2);
    const violationsC = invalid(lintC);
    expect(violationsC).toHaveLength(2);
    expect(violationsC.find(v => v.path.includes(D_API))!.message).toContain(KEEP_OPENAPI);
    expect(violationsC.find(v => v.path.includes(D_SCHEMA))!.message).toContain(NEW_MIGRATION_FILE);
    const mergeC = merge(c);
    expect(mergeC.status).not.toBe(0);
    // 修正不落盘：两个目标仍是首次合并后的字节
    expect(sha256(readFileSync(join(c, API)))).toBe(apiAfterFirst);
    expect(sha256(readFileSync(join(c, SCHEMA)))).toBe(schemaAfterFirst);

    // ───── 臂 D：修正时才第一次触及的路径（首次合并只含追溯表） ─────
    const firstOnlyTrace = { [D_TRACE]: `${marker('MODIFY', TRACE)}[\n  { "id": "cmd-1" },\n  { "id": "cmd-2" }\n]\n` };
    // D1：修正时新增对已有迁移文件的整份修订——合并基线里没有这条路径的记录，原文按磁盘上的迁移文件判断
    const d1 = project(firstOnlyTrace);
    expect(lint(d1).status).toBe(0);
    expect(merge(d1).status).toBe(0);
    setDeltas(d1, { ...firstOnlyTrace, [D_MIGRATION_0]: `${marker('MODIFY', MIGRATION_0)}${MIGRATION_V2}` });
    const lintD1 = lint(d1);
    expect(lintD1.status, lintD1.raw).toBe(0);
    const mergeD1 = merge(d1);
    expect(mergeD1.status, mergeD1.raw).toBe(0);
    expect(mergeD1.data?.result).toBe('amended');
    expect(readFileSync(join(d1, MIGRATION_0)).equals(Buffer.from(MIGRATION_V2, 'utf8'))).toBe(true);

    // D2：修正时新增对已有 OpenAPI 文件的替换且删掉声明——原文按磁盘上的 OpenAPI 文件判断，仍被拒
    const d2 = project(firstOnlyTrace);
    expect(lint(d2).status).toBe(0);
    expect(merge(d2).status).toBe(0);
    const apiBefore = sha256(readFileSync(join(d2, API)));
    setDeltas(d2, { ...firstOnlyTrace, [D_API]: `${marker('MODIFY', API)}{"commands":[]}\n` });
    const lintD2 = lint(d2);
    expect(lintD2.status, lintD2.raw).toBe(2);
    const violationsD2 = invalid(lintD2);
    expect(violationsD2).toHaveLength(1);
    expect(violationsD2[0].message).toContain(KEEP_OPENAPI);
    expect(merge(d2).status).not.toBe(0);
    expect(sha256(readFileSync(join(d2, API)))).toBe(apiBefore);
  });
});

describe('S39 严格 UTF-8 — 首次合并、修正合成与 change-lint 对同一份字节给出同一结论', () => {
  // 评审 code-r1 F2：普通 JSON 字符串值里有一个非法字节 FF。宽松解码会把它替换成 U+FFFD，之后 JSON 校验通过，
  // 而落盘时切的是原始坏字节——三条路径必须共用严格解码并一致拒绝。
  const D_CONTRACTS = 'api/core-07-local-contracts.json';
  const head = Buffer.from(`${marker('MODIFY', CONTRACTS)}{"label":"`, 'utf8');
  const tail = Buffer.from('"}\n', 'utf8');
  const INVALID = Buffer.concat([head, Buffer.from([0xff]), tail]);
  // 对照：同一位置是合法编码的 U+FFFD（EF BF BD）
  const VALID = Buffer.concat([head, Buffer.from([0xef, 0xbf, 0xbd]), tail]);

  const project = (bytes: Buffer) => {
    const root = lintProject(roots, { dialect: 'postgresql', targets: { [CONTRACTS]: '{}\n' }, deltas: { [D_CONTRACTS]: 'placeholder' } });
    const deltaPath = join(root, 'logos/changes', SLUG, 'deltas', D_CONTRACTS);
    mkdirSync(dirname(deltaPath), { recursive: true });
    writeFileSync(deltaPath, bytes);
    return root;
  };
  const compose = (root: string) => composeTargetBytes(
    root, join(root, 'logos/changes', SLUG), { deltaPath: `deltas/${D_CONTRACTS}`, targetPath: CONTRACTS },
    'MODIFY', Buffer.from('{}\n', 'utf8'), true);
  const lintInvalid = (root: string) => runChangeLint(root, join(root, 'logos/changes', SLUG), SLUG)
    .violations.filter(v => v.code === 'non_markdown_delta_invalid');

  it('internal-S39-strict-utf8: 非法 UTF-8 的普通 JSON 在三条路径都被拒绝，合法编码的 U+FFFD 通过', () => {
    expect(decodeUtf8Strict(INVALID)).toBeNull();
    expect(decodeUtf8Strict(VALID)).toContain('\ufffd');

    // ① change-lint（L4）
    const bad = project(INVALID);
    const violations = lintInvalid(bad);
    expect(violations).toHaveLength(1);
    expect(violations[0].message).toContain('不是合法 UTF-8');
    // ② 修正合成（merge 修正路径实际使用的 composeTargetBytes(..., true)）
    expect(() => compose(bad)).toThrowError(/不是合法 UTF-8/);
    // ③ 首次合并（真实 CLI）：非零退出，不写 SPEC_MERGED，目标字节不变
    const merged = invoke(['merge', SLUG], bad);
    expect(merged.status).not.toBe(0);
    expect(existsSync(join(bad, 'logos/changes', SLUG, 'SPEC_MERGED'))).toBe(false);
    expect(readFileSync(join(bad, CONTRACTS), 'utf8')).toBe('{}\n');

    // 对照：合法编码的 U+FFFD 三条路径都通过，落盘字节等于原始字节
    const good = project(VALID);
    expect(lintInvalid(good)).toEqual([]);
    const composed = compose(good);
    expect(composed.kind).toBe('prepared');
    const body = VALID.subarray(VALID.indexOf(0x0a) + 1);
    expect(Buffer.from(composed.afterBytes).equals(body)).toBe(true);
    const mergedGood = invoke(['merge', SLUG], good);
    expect(mergedGood.status, `${mergedGood.stdout}\n${mergedGood.stderr}`).toBe(0);
    expect(readFileSync(join(good, CONTRACTS)).equals(body)).toBe(true);
  });
});

