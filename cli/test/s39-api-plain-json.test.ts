/**
 * slice-01-api-plain-json 实现验收（提案 fix-change-lint-delta-false-rejects）。
 *
 * 覆盖 UT-S39-94～UT-S39-100 与 ST-S39-36，对应场景 S39「api JSON 与 SQL delta 的内容校验分流」
 * Step 1～4、EX-39D.1～EX-39D.4，功能规格 §2.119.1、§2.119.6。
 * 结果由全局 OpenLogos reporter 依 it 标题中的 ID 写入 logos/resources/verify/test-results.jsonl。
 *
 * 断言纪律：
 * ① 全部合法性判定经公开入口 `validateAndStripNonMarkdownDelta` 求值；
 * ② 「受理」同时断言 `payload` 与控制行之后的原始字节逐字节相等（Buffer 比较）；
 * ③ 夹具一律在一次性目录内构造，不读写本仓的 `logos/`。
 */
import { afterAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { validateAndStripNonMarkdownDelta } from '../src/lib/non-markdown-delta.js';
import BASELINE from './fixtures/s39-orchestration-baseline.json' with { type: 'json' };
import { invoke } from './frontier-fixture.js';

const roots: string[] = [];
afterAll(() => { while (roots.length) rmSync(roots.pop()!, { recursive: true, force: true }); });

const marker = (mode: 'CREATE' | 'MODIFY', target: string) =>
  mode === 'CREATE' ? `## ADDED — ${target}（新文件，整文件）\n` : `## MODIFIED — ${target}（整文件替换）\n`;
const sha256 = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');

function put(root: string, rel: string, content: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
}

/** 最小项目根；`targets` 为已存在的目标文件。 */
function project(targets: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'openlogos-api-json-'));
  roots.push(root);
  put(root, 'logos/logos-project.yaml', 'project:\n  name: api-json\nmodules:\n  - id: core\n    name: Core\n    lifecycle: launched\n');
  for (const [rel, content] of Object.entries(targets)) put(root, rel, content);
  return root;
}

const TRACE = 'logos/resources/api/core-08-traceability.json';
const CONTRACTS = 'logos/resources/api/core-07-local-contracts.json';
const PATHS = 'logos/resources/api/core-09-paths.json';
const API = 'logos/resources/api/core-api.json';

/** 合规的 OpenAPI 文档（含鉴权、兼容 / 弃用与错误响应语义）。 */
const openApi = (version: string, extra: Record<string, unknown> = {}) => `${JSON.stringify({
  openapi: version, info: { title: 'Fixture API', version: '1.0.0' },
  paths: { '/items': { get: {
    operationId: 'listItems', security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'ok' }, 400: { description: 'error' } },
  } } },
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } },
    schemas: { Item: { type: 'object', deprecated: false } },
  },
  ...extra,
}, null, 2)}\n`;

/** 以 MODIFY 提交 body；返回结果与「payload 是否等于原始字节」。 */
function modify(root: string | undefined, target: string, body: string, targetOriginal?: string | null) {
  const options = { ...(root ? { root } : {}), ...(targetOriginal !== undefined ? { targetOriginal } : {}) };
  const result = validateAndStripNonMarkdownDelta(`${marker('MODIFY', target)}${body}`, 'MODIFY', target, options);
  return { ...result, bytesEqual: result.payload !== undefined && Buffer.from(result.payload, 'utf8').equals(Buffer.from(body, 'utf8')) };
}
const create = (root: string, target: string, body: string) => {
  const result = validateAndStripNonMarkdownDelta(`${marker('CREATE', target)}${body}`, 'CREATE', target, { root });
  return { ...result, bytesEqual: result.payload !== undefined && Buffer.from(result.payload, 'utf8').equals(Buffer.from(body, 'utf8')) };
};

describe('S39 api 类别 JSON 的分流 — 普通 JSON 被受理', () => {
  it('UT-S39-94: 未声明 openapi 的对象根 JSON 按普通 JSON 受理', () => {
    const root = project({ [TRACE]: '{"commands":[]}\n' });
    // 带缩进与尾随换行，没有 openapi / info / paths
    const body = '{\n    "commands": [\n        { "id": "cmd-1", "scenario": "S01" }\n    ],\n    "note": "手工缩进"\n}\n\n';
    const r = modify(root, TRACE, body);
    expect(r.ok, r.message).toBe(true);
    expect(r.bytesEqual).toBe(true);
    expect(r.payload).toBe(body);
    expect(r.degradation).toBeUndefined();
    expect(r.tier).toBeUndefined();
  });

  it('UT-S39-95: 根不限类型', () => {
    const root = project({ [TRACE]: '[]\n', [CONTRACTS]: '{}\n', [PATHS]: '{"k":1}\n' });
    // ① 数组根的追溯表
    const array = modify(root, TRACE, '[{"id":"cmd-1"}]\n');
    expect(array.ok, array.message).toBe(true);
    expect(array.bytesEqual).toBe(true);
    // ② 把 {} 整份替换为布尔 schema false
    const bool = modify(root, CONTRACTS, 'false\n');
    expect(bool.ok, bool.message).toBe(true);
    expect(bool.bytesEqual).toBe(true);
    // ③ 其余标量
    for (const body of ['true\n', 'null\n', '42\n', '"x"\n']) {
      const r = modify(root, PATHS, body);
      expect(r.ok, `${body.trim()}：${r.message}`).toBe(true);
      expect(r.bytesEqual, body.trim()).toBe(true);
    }
  });

  it('UT-S39-96: 含 paths 等字段的普通 JSON 不被当成 OpenAPI', () => {
    const root = project({ [PATHS]: '{"paths":["docs/login"]}\n' });
    const more = modify(root, PATHS, '{"paths":["docs/login","docs/logout"]}\n');
    expect(more.ok, more.message).toBe(true);
    expect(more.bytesEqual).toBe(true);
    // 顶层有 info 与 components、没有 openapi
    const lookalike = modify(root, PATHS, `${JSON.stringify({ info: { title: 't' }, components: { schemas: {} }, paths: {} })}\n`);
    expect(lookalike.ok, lookalike.message).toBe(true);
    expect(lookalike.bytesEqual).toBe(true);
    for (const r of [more, lookalike]) expect(r.message ?? '').not.toMatch(/openapi|OpenAPI/);
  });

  it('UT-S39-97: 普通 JSON 的重复键与语法错误拒绝', () => {
    const root = project({ [TRACE]: '[]\n' });
    const arms: Array<[string, string]> = [
      ['顶层重复键', '{"a":1,"a":2}\n'],
      ['数组元素内重复键', '[{"id":1,"id":2}]\n'],
      ['嵌套对象内重复键', '{"outer":{"k":1,"k":2}}\n'],
      ['尾随逗号', '{"a":1,}\n'],
      ['单引号字符串', "{'a':1}\n"],
    ];
    for (const [label, body] of arms) {
      const r = modify(root, TRACE, body);
      expect(r.ok, label).toBe(false);
      expect(r.payload, label).toBeUndefined();
      expect(r.message, label).toMatch(/^JSON 不合法：.+/);
    }
    // 评审 code-r1 F5：重复键的诊断指出位置，指向后出现的那个键
    const multiline = '[\n  {\n    "id": 1,\n    "id": 2\n  }\n]\n';
    const located = modify(root, TRACE, multiline);
    expect(located.ok).toBe(false);
    expect(located.message).toMatch(/^JSON 不合法：/);
    expect(located.message).toContain('Map keys must be unique');
    expect(located.message).toContain('（第 4 行第 5 列）');
    // 评审 code-r2 F5：同一份内容以 LF、CRLF 与单独的 CR 换行，三种都拒绝且定位一致
    const lines = ['{', '  "id":1,', '  "id":2', '}'];
    for (const [name, eol] of [['LF', '\n'], ['CRLF', '\r\n'], ['CR', '\r']] as const) {
      const r = modify(root, TRACE, lines.join(eol) + eol);
      expect(r.ok, name).toBe(false);
      expect(r.message, name).toMatch(/^JSON 不合法：/);
      expect(r.message, name).toContain('Map keys must be unique');
      expect(r.message, name).toContain('（第 3 行第 3 列）');
    }
    // 单独的 CR 换行、没有重复键的内容照常受理，字节原样返回
    const crOk = modify(root, TRACE, '{\r  "id":1,\r  "name":"a"\r}\r');
    expect(crOk.ok, crOk.message).toBe(true);
    expect(crOk.bytesEqual).toBe(true);
    // 单行输入同样带位置：第二个 "id" 在第 1 行第 10 列
    expect(modify(root, TRACE, '[{"id":1,"id":2}]\n').message).toContain('（第 1 行第 10 列）');
  });
});

describe('S39 api 类别 JSON 的分流 — 不变的结论与防绕过', () => {
  it('UT-S39-98: 声明了 openapi 的 JSON 照旧按 OpenAPI 校验', () => {
    const root = project();
    // ① 合规的 OpenAPI 3.0 JSON
    const good = create(root, API, openApi('3.0.3'));
    expect(good.ok, good.message).toBe(true);
    expect(good.bytesEqual).toBe(true);
    // ② 版本不受支持
    const v2 = create(root, API, openApi('2.0'));
    expect(v2.ok).toBe(false);
    expect(v2.message).toBe('openapi 必须是受支持的 3.0.x 或 3.1.x');
    // ③ 声明 3.0.3 但缺 components.schemas
    const noSchemas = create(root, API, `${JSON.stringify({
      openapi: '3.0.3', info: { title: 'Fixture API', version: '1.0.0' },
      paths: { '/items': { get: { operationId: 'listItems', security: [{ bearerAuth: [] }], responses: { 200: { description: 'ok' }, 400: { description: 'error' } } } } },
      components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } } },
    }, null, 2)}\n`);
    expect(noSchemas.ok).toBe(false);
    expect(noSchemas.message).toBe('components.schemas 必须非空');
    // openapi 字段取值不是字符串也仍走 OpenAPI 校验，不落普通 JSON
    const odd = create(root, API, '{"openapi":3}\n');
    expect(odd.ok).toBe(false);
    expect(odd.message).toBe('openapi 必须是受支持的 3.0.x 或 3.1.x');
  });

  it('UT-S39-99: 已有 OpenAPI 文件不能靠删掉声明逃过校验', () => {
    const plain = '{"commands":[{"id":"cmd-1"}]}\n';
    const KEEP = '目标原本是 OpenAPI 文档，替换内容必须保留 openapi 声明';
    // ① 目标现有内容是声明了 openapi 的根对象：对象根与数组根两臂都拒绝
    const declared = project({ [API]: openApi('3.0.3') });
    for (const body of [plain, '[{"id":"cmd-1"}]\n']) {
      const r = modify(declared, API, body);
      expect(r.ok, body).toBe(false);
      expect(r.message, body).toContain(KEEP);
    }
    // ② 目标不存在（CREATE）
    const absent = project();
    const created = create(absent, API, plain);
    expect(created.ok, created.message).toBe(true);
    expect(created.bytesEqual).toBe(true);
    // ③ 目标现有内容不是合法 JSON
    const broken = project({ [API]: '{"openapi": "3.0.3", \n' });
    const overBroken = modify(broken, API, plain);
    expect(overBroken.ok, overBroken.message).toBe(true);
    // ④ 不传项目根
    const noRoot = modify(undefined, API, plain);
    expect(noRoot.ok, noRoot.message).toBe(true);
    expect(noRoot.bytesEqual).toBe(true);
    // 调用方显式给出的目标原文优先于磁盘：磁盘上是 OpenAPI，给出的原文是普通 JSON → 受理；反之拒绝
    expect(modify(declared, API, plain, '{}\n').ok).toBe(true);
    expect(modify(declared, API, plain, null).ok).toBe(true);
    const reverse = modify(project({ [API]: '{}\n' }), API, plain, openApi('3.1.0'));
    expect(reverse.ok).toBe(false);
    expect(reverse.message).toContain(KEEP);
    // 替换内容自己声明了 openapi 时照常按 OpenAPI 校验，不受这条规则影响
    expect(modify(declared, API, openApi('3.1.0')).ok).toBe(true);
  });

  it('UT-S39-100: 其他类别的结论不变', () => {
    const root = project();
    const plainObject = 'name: 不是 OpenAPI\nitems:\n  - a\n';
    // ① api 目录下不是 OpenAPI 的 YAML / YML
    for (const target of ['logos/resources/api/core-notes.yaml', 'logos/resources/api/core-notes.yml']) {
      const r = create(root, target, plainObject);
      expect(r.ok, target).toBe(false);
      expect(r.message, target).toBe('openapi 必须是受支持的 3.0.x 或 3.1.x');
    }
    // ② 根为数组的编排 JSON
    const orch = create(root, 'logos/resources/scenario/core-auth.json', '[{"id":"S1"}]\n');
    expect(orch.ok).toBe(false);
    expect(orch.message).toContain('根必须是对象');
    expect(orch.message).toMatch(/^编排 JSON 不合法：/);
    // ③ 根为数组的受控根 JSON Schema
    const schema = create(root, 'spec/schema/x.json', '[]\n');
    expect(schema.ok).toBe(false);
    expect(schema.message).toContain('根必须是对象');
    // ④ 合规的编排 JSON 对象
    const orchBody = `${JSON.stringify({ name: '登录', steps: [{ id: 'S1', call: 'POST /login' }] }, null, 2)}\n`;
    const orchOk = create(root, 'logos/resources/scenario/core-auth.json', orchBody);
    expect(orchOk.ok, orchOk.message).toBe(true);
    expect(orchOk.bytesEqual).toBe(true);
    // 编排 JSON 的重复键仍被拦下（共用的解析层）
    expect(create(root, 'logos/resources/scenario/core-auth.json', '{"a":1,"a":2}\n').ok).toBe(false);
  });
});

describe('S39 场景测试——真实 CLI 下普通 JSON 的受理与落盘', () => {
  it('ST-S39-36: 真实 CLI：普通 JSON 的受理与落盘', () => {
    const SLUG = 'orch-fixture';
    const base = (BASELINE.lintScenarios as unknown as Record<string, { files: Record<string, string> }>)['orch-legal'].files;
    const root = mkdtempSync(join(tmpdir(), 'openlogos-api-json-cli-'));
    roots.push(root);
    for (const [rel, content] of Object.entries(base)) {
      // 夹具原有的编排目标与其 delta 不在本用例范围内
      if (rel.includes('scenario/core-auth.json')) continue;
      put(root, rel, content);
    }
    // 已合并规格：三份都没有 openapi 的 JSON
    put(root, CONTRACTS, '{}\n');
    put(root, TRACE, '[\n  { "id": "cmd-1" }\n]\n');
    put(root, PATHS, '{"paths":["docs/login"]}\n');
    // 三份整文件替换 delta
    const bodies: Record<string, string> = {
      [CONTRACTS]: 'false\n',
      [TRACE]: '[\n  { "id": "cmd-1" },\n  { "id": "cmd-2" }\n]\n',
      [PATHS]: '{"paths":["docs/login","docs/logout"]}\n',
    };
    const deltaOf = (target: string) => `logos/changes/${SLUG}/deltas/api/${target.split('/').pop()}`;
    for (const [target, body] of Object.entries(bodies)) put(root, deltaOf(target), `${marker('MODIFY', target)}${body}`);
    const tasks = base[`logos/changes/${SLUG}/tasks.md`]
      .replace('- [x] [MODIFY] `deltas/scenario/core-auth.json`：编排目标整文件替换\n',
        Object.keys(bodies).map(t => `- [x] [MODIFY] \`deltas/api/${t.split('/').pop()}\`：普通 JSON 整文件替换`).join('\n') + '\n');
    expect(tasks).toContain('deltas/api/core-08-traceability.json');
    put(root, `logos/changes/${SLUG}/tasks.md`, tasks);

    // lint：exit 0、无违规
    const lint = invoke(['change-lint', '--slug', SLUG, '--format', 'json'], root);
    expect(lint.status, `${lint.stdout}\n${lint.stderr}`).toBe(0);
    const envelope = JSON.parse(lint.stdout.trim().split('\n').pop()!);
    expect(envelope.data.pass).toBe(true);
    expect(envelope.data.violations).toEqual([]);

    // merge：exit 0 并写出 SPEC_MERGED（真实进程）
    const merged = invoke(['merge', SLUG], root);
    expect(merged.status, `${merged.stdout}\n${merged.stderr}`).toBe(0);
    expect(existsSync(join(root, 'logos/changes', SLUG, 'SPEC_MERGED'))).toBe(true);

    // 三个目标文件的字节分别等于各 delta 控制行之后的字节
    for (const [target, body] of Object.entries(bodies)) {
      const deltaBytes = readFileSync(join(root, deltaOf(target)));
      const afterMarker = deltaBytes.subarray(deltaBytes.indexOf(0x0a) + 1);
      const written = readFileSync(join(root, target));
      expect(written.equals(afterMarker), target).toBe(true);
      expect(sha256(written), target).toBe(sha256(Buffer.from(body, 'utf8')));
    }
  });
});
