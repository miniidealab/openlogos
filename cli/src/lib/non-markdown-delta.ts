/**
 * non-Markdown（OpenAPI / SQL / 编排 JSON）整文件 delta 的 marker 协议与内容校验。
 *
 * 这类 canonical target 不是 Markdown 章节文档：delta 首行是控制标记、正文即最终字节。
 * 本模块负责标记校验、剥离与内容合法性（OpenAPI 3.0/3.1 schema、SQL 方言分层校验与适配器路由、
 * 编排 JSON 的重复键预检与严格语法）。
 *
 * **入口的受理范围与 `NON_MARKDOWN_CATEGORIES` 同源**：类别集合里有的类别，这里必须有对应的
 * 受理分支与已定义的校验层级。只扩集合而不扩受理范围，故障只会从合成阶段的「缺少物质控制段」
 * 平移为本入口的类别拒绝，仍然不可合并（S39「类别集合与校验入口是两件必须同批的事」）。
 *
 * 承自已删除的 `baseline-closure.ts`：与闭包规划无关，逐行保留；其在 change-lint 中的挂载点
 * 由 L9 迁至 L4（delta 段标记与脱模板）。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import {
  validate as compileOpenApi30,
  type Output as OpenApiValidationOutput,
  type OutputUnit as OpenApiValidationOutputUnit,
} from '@hyperjump/json-schema/openapi-3-0';
import { validate as compileOpenApi31 } from '@hyperjump/json-schema/openapi-3-1';
import { parseDocument } from 'yaml';
import { classifyCanonicalTargetCategory, classifyDeltaRoute, isNonMarkdownCategory } from './canonical-target.js';
import {
  NON_MD_MARKER, NON_MD_MARKER_RESIDUE, expectedMarkerFor, nonMarkdownMarkerForm,
} from './whole-file-marker.js';

// 协议形态（井号数 / op / 破折号 / 后缀）下沉到 `whole-file-marker.ts`——定义点仍只有一份，
// 下沉只为让 `canonical-target.ts` 的三值分流判定能同源消费而不形成依赖环。此处 re-export
// 以保持既有导入路径不变（调用方仍从本模块取 `nonMarkdownMarkerForm`）。
export { nonMarkdownMarkerForm };

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export type SqlValidationTier = 'structure' | 'syntax' | 'execution';

/** 方言层被跳过时的可归因留痕（架构 §四十二.1：能力缺失只能降级，不能阻断）。 */
export interface SqlValidationDegradation {
  /** 降级原因：适配器未实现（产品能力）还是未安装（环境能力）。 */
  reason: 'adapter-not-implemented' | 'adapter-not-installed'
    /** 增量迁移依赖已有表，SQLite 不在空库里执行它（§2.119.5）。 */
    | 'incremental-migration'
    /** MySQL 项目没有声明目标版本，带版本号的可执行注释里的语句没有计入分流（§2.119.3）。 */
    | 'version-conditional-statements';
  dialect: DatabaseDialect;
  /** 具体缺什么——方言名或二进制名，用于诊断点名。 */
  missing: string[];
  /** 实际执行到的层级。降级时恒为 'structure'。 */
  tier: SqlValidationTier;
  detail: string;
}

export interface NonMarkdownDeltaResult {
  ok: boolean;
  payload?: string;
  message?: string;
  /** SQL delta 专有：实际执行层级；非 SQL 目标为 undefined。 */
  tier?: SqlValidationTier;
  /** SQL delta 专有：方言层被跳过时的留痕；未降级时为 undefined。有多条时为第一条（兼容既有读取方）。 */
  degradation?: SqlValidationDegradation;
  /** SQL delta 专有：全部留痕。同一份 delta 命中多种原因时各有一条；没有留痕时为 undefined。 */
  degradations?: SqlValidationDegradation[];
}

/**
 * 不限根类型的 JSON 解析层（功能规格 §2.119.1）：重复键预检 + 严格 JSON 语法两层，对根的类型不作要求。
 * `JSON.parse` 接受重复 key 且后者覆盖前者，所以先用 YAML 1.2 duplicate-aware parser 检查——任意层级
 * （含数组元素内的对象）的重复键都在这里拦下——再执行 JSON 严格语法。
 * 「根须为对象」不属于这一层：由确实要求对象的调用方（OpenAPI、编排 JSON、受控根 JSON Schema）各自加上。
 */
/** 把字符偏移换算成「（第 L 行第 C 列）」；偏移不可用时为空串。 */
function positionOf(text: string, offset: number | undefined): string {
  if (typeof offset !== 'number' || offset < 0 || offset > text.length) return '';
  // LF、CRLF 与单独的 CR 都算一次换行，按原文计算行列
  const before = text.slice(0, offset);
  const breaks = [...before.matchAll(/\r\n|\r|\n/g)];
  const line = breaks.length + 1;
  const last = breaks.at(-1);
  const column = offset - (last ? last.index! + last[0].length : 0) + 1;
  return `（第 ${line} 行第 ${column} 列）`;
}

function parseJsonAnyRoot(payload: string): { ok: true; value: unknown } | { ok: false; error: string; located: string } {
  // 单独的 CR 也是换行（评审 code-r2 F5）：重复键预检器不把它当换行，整份内容会被当成一行而漏检。
  // 预检前把单独的 CR 换成 LF——等长替换，偏移不变；JSON 字符串里本就不允许未转义的 CR，结论不受影响。
  // 严格语法一层仍对原文执行。
  const ydoc = parseDocument(payload.replace(/\r(?!\n)/g, '\n'), { uniqueKeys: true, strict: true, prettyErrors: false });
  if (ydoc.errors.length > 0) {
    // `located` 带上解析器报告的位置（重复键指向后出现的那个键），供普通 JSON 的诊断使用（评审 code-r1 F5）；
    // `error` 保持原文，OpenAPI、编排 JSON 与受控根 JSON Schema 的既有判词逐字不变。
    return {
      ok: false,
      error: ydoc.errors.map(e => e.message).join('；'),
      located: ydoc.errors.map(e => `${e.message}${positionOf(payload, e.pos?.[0])}`).join('；'),
    };
  }
  try {
    return { ok: true, value: JSON.parse(payload) as unknown };
  } catch (e) { return { ok: false, error: String(e), located: String(e) }; }
}

function duplicateAwareObject(payload: string, extension: string): { value?: Record<string, unknown>; error?: string } {
  if (extension === '.json') {
    const parsed = parseJsonAnyRoot(payload);
    if (!parsed.ok) return { error: parsed.error };
    return asRecord(parsed.value) ? { value: parsed.value as Record<string, unknown> } : { error: '根必须是对象' };
  }
  const doc = parseDocument(payload, { uniqueKeys: true, strict: true, prettyErrors: false });
  if (doc.errors.length > 0) return { error: doc.errors.map(e => e.message).join('；') };
  try {
    const value = doc.toJS({ maxAliasCount: 100 });
    return asRecord(value) ? { value: value as Record<string, unknown> } : { error: '根必须是对象' };
  } catch (e) { return { error: String(e) }; }
}

function collectRefs(value: unknown, refs: string[]): void {
  if (Array.isArray(value)) { value.forEach(v => collectRefs(v, refs)); return; }
  const obj = asRecord(value);
  if (!obj) return;
  for (const [k, v] of Object.entries(obj)) {
    if (k === '$ref' && typeof v === 'string') refs.push(v);
    collectRefs(v, refs);
  }
}

function pointerExists(root: Record<string, unknown>, pointer: string): boolean {
  // 当前受控 validator 没有外部 bundler；无法解析的外部引用必须 fail-closed，不能假定成功。
  if (!pointer.startsWith('#/')) return false;
  let cur: unknown = root;
  for (const raw of pointer.slice(2).split('/')) {
    const key = raw.replace(/~1/g, '/').replace(/~0/g, '~');
    const obj = asRecord(cur);
    if (!obj || !Object.prototype.hasOwnProperty.call(obj, key)) return false;
    cur = obj[key];
  }
  return true;
}

type ControlledOpenApiValidator = (value: unknown, outputFormat: 'DETAILED') => OpenApiValidationOutput;
const OFFICIAL_OPENAPI_VALIDATORS: Partial<Record<'3.0' | '3.1', ControlledOpenApiValidator>> = {};
let officialOpenApiCompilerError: string | null = null;

/*
 * Hyperjump 的公开 API 先异步编译、再返回同步 validator。模块加载时一次性预编译 OAI 官方
 * 3.0 schema 与 3.1 schema-base（后者同时校验 Schema Object）；之后 evaluator/merge-apply
 * 继续共享同步判据。编译器不可用时只记录失败并在 API 目标上 fail-closed。
 */
try {
  const [openApi30, openApi31] = await Promise.all([
    compileOpenApi30('https://spec.openapis.org/oas/3.0/schema'),
    compileOpenApi31('https://spec.openapis.org/oas/3.1/schema-base'),
  ]);
  OFFICIAL_OPENAPI_VALIDATORS['3.0'] = openApi30 as ControlledOpenApiValidator;
  OFFICIAL_OPENAPI_VALIDATORS['3.1'] = openApi31 as ControlledOpenApiValidator;
} catch (e) {
  officialOpenApiCompilerError = String(e);
}

function officialOpenApiValidator(version: '3.0' | '3.1'): { validate?: ControlledOpenApiValidator; error?: string } {
  const validate = OFFICIAL_OPENAPI_VALIDATORS[version];
  return validate
    ? { validate }
    : { error: officialOpenApiCompilerError ?? `OpenAPI ${version} 官方 schema 未完成编译` };
}

function formatSchemaErrors(output: OpenApiValidationOutput): string {
  if (output.valid) return '';
  const leaves: string[] = [];
  const visit = (items: OpenApiValidationOutputUnit[]): void => {
    for (const item of items) {
      if (leaves.length >= 5) return;
      if (item.errors && item.errors.length > 0) visit(item.errors);
      else {
        const keyword = item.keyword.split('/').pop() ?? item.keyword;
        leaves.push(`${item.instanceLocation || '#'} ${keyword}`);
      }
    }
  };
  visit(output.errors ?? []);
  return leaves.join('；') || '未提供详细错误';
}

function validateOpenApi(payload: string, extension: string): string | null {
  const parsed = duplicateAwareObject(payload, extension);
  if (!parsed.value) return `OpenAPI 解析失败：${parsed.error}`;
  const root = parsed.value;
  const version = typeof root.openapi === 'string' && /^3\.0\.[0-9]+$/.test(root.openapi)
    ? '3.0'
    : typeof root.openapi === 'string' && /^3\.1\.[0-9]+$/.test(root.openapi) ? '3.1' : null;
  if (!version) return 'openapi 必须是受支持的 3.0.x 或 3.1.x';
  const official = officialOpenApiValidator(version);
  if (!official.validate) return `OpenAPI ${version} 官方 schema validator 不可用：${official.error ?? '未知错误'}`;
  const schemaResult = official.validate(root, 'DETAILED');
  if (!schemaResult.valid) {
    return `OpenAPI ${version} 官方 schema 校验失败：${formatSchemaErrors(schemaResult)}`;
  }

  const paths = asRecord(root.paths)!;
  const components = asRecord(root.components);
  if (!components || !asRecord(components.schemas) || Object.keys(asRecord(components.schemas)!).length === 0) {
    return 'components.schemas 必须非空';
  }
  const operationIds = new Set<string>();
  for (const pathItem of Object.values(paths)) {
    const item = asRecord(pathItem);
    if (!item) continue;
    for (const [method, rawOp] of Object.entries(item)) {
      if (!/^(get|put|post|delete|patch|options|head|trace)$/.test(method)) continue;
      const op = asRecord(rawOp);
      if (!op || typeof op.operationId !== 'string' || op.operationId.trim() === '') return `operation ${method} 缺 operationId`;
      if (operationIds.has(op.operationId)) return `operationId 重复：${op.operationId}`;
      operationIds.add(op.operationId);
    }
  }
  if (operationIds.size === 0) return 'paths 中没有 operation';
  const refs: string[] = [];
  collectRefs(root, refs);
  const broken = refs.find(r => !pointerExists(root, r));
  if (broken) return `本地 $ref 无法解析：${broken}`;
  const lower = payload.toLowerCase();
  if (!/(security|bearer|oauth|api[-_ ]?key)/i.test(lower)) return '缺鉴权/security 定义';
  if (!/(deprecated|compatib|兼容|弃用)/i.test(lower)) return '缺兼容或弃用语义';
  if (!/(4\d\d|5\d\d|error|错误)/i.test(lower)) return '缺错误响应语义';
  return null;
}

/** 文本能解析为根对象且该对象有 `openapi` 字段（不看取值，也不看 `paths` 等其他字段）。解析不了即否。 */
function declaresOpenApi(text: string): boolean {
  try {
    const root = asRecord(JSON.parse(text) as unknown);
    return root !== null && Object.prototype.hasOwnProperty.call(root, 'openapi');
  } catch { return false; }
}

/**
 * `logos/resources/api/` 下 `.json` 目标的内容校验（功能规格 §2.119.1）。
 *
 * 分流只看替换内容：根是对象且有 `openapi` 字段的按 OpenAPI 校验（判词与此前相同）；其余是普通 JSON
 * （本机命令的 JSON Schema、追溯表等），只做重复键预检与严格语法，根可以是对象、数组或标量。
 * **不按 `paths`、`info`、`components` 等字段推断 OpenAPI 身份**——普通追溯表完全可能有这些字段。
 *
 * 防绕过：整文件替换时目标原文是声明了 `openapi` 的根对象的，替换内容也必须声明。目标原文为 null
 * （新建、读不到）或解析不了时不适用。
 */
function validateApiJson(payload: string, mode: 'MODIFY' | 'CREATE', targetOriginal: string | null): string | null {
  if (declaresOpenApi(payload)) return validateOpenApi(payload, '.json');
  const parsed = parseJsonAnyRoot(payload);
  if (!parsed.ok) return `JSON 不合法：${parsed.located}`;
  if (mode === 'MODIFY' && targetOriginal !== null && declaresOpenApi(targetOriginal)) {
    return '目标原本是 OpenAPI 文档，替换内容必须保留 openapi 声明';
  }
  return null;
}

function validateOpenLogosRootJsonSchema(payload: string): string | null {
  const parsed = duplicateAwareObject(payload, '.json');
  if (!parsed.value) return `JSON Schema 严格解析失败：${parsed.error}`;
  const root = parsed.value;
  if (typeof root.$schema !== 'string' || root.$schema !== 'https://json-schema.org/draft/2020-12/schema') {
    return '根 JSON Schema 必须声明 draft 2020-12 `$schema`';
  }
  if (typeof root.$id !== 'string' || root.$id.trim() === '') return '根 JSON Schema 必须声明非空 `$id`';
  if (root.type !== 'object') return '根 JSON Schema 顶层 type 必须为 object';
  if (!asRecord(root.properties) || Object.keys(asRecord(root.properties)!).length === 0) return '根 JSON Schema 必须声明非空 properties';
  return null;
}

export type DatabaseDialect = 'sqlite' | 'postgresql' | 'mysql';

function normalizeDatabaseDialect(value: string): DatabaseDialect | null {
  const normalized = value.trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (['sqlite', 'sqlite3'].includes(normalized)) return 'sqlite';
  if (['postgres', 'postgresql', 'pgsql'].includes(normalized)) return 'postgresql';
  if (['mysql', 'mariadb'].includes(normalized)) return 'mysql';
  return null;
}

/** 从合并后的项目 tech_stack 解析 SQL 方言；缺失、冲突或未知时一律 fail-closed。 */
export function resolveProjectDatabaseDialect(root: string): { dialect?: DatabaseDialect; error?: string } {
  const indexPath = join(root, 'logos', 'logos-project.yaml');
  if (!existsSync(indexPath)) return { error: '缺少 logos/logos-project.yaml，无法确定 SQL 方言' };
  const doc = parseDocument(readFileSync(indexPath, 'utf-8'), { uniqueKeys: true, strict: true, prettyErrors: false });
  if (doc.errors.length > 0) return { error: `logos-project.yaml 严格解析失败：${doc.errors.map(e => e.message).join('；')}` };
  let rootValue: unknown;
  try { rootValue = doc.toJS({ maxAliasCount: 100 }); } catch (e) { return { error: `logos-project.yaml 转换失败：${String(e)}` }; }
  const techStack = asRecord(asRecord(rootValue)?.tech_stack);
  const database = techStack?.database;
  const candidates: string[] = [];
  if (typeof database === 'string') candidates.push(database);
  else {
    const db = asRecord(database);
    if (db) {
      for (const key of ['dialect', 'engine', 'type', 'name']) {
        if (typeof db[key] === 'string') candidates.push(db[key] as string);
      }
    }
  }
  if (candidates.length === 0) return { error: 'tech_stack.database 未声明 SQL 方言' };
  const normalized = [...new Set(candidates.map(normalizeDatabaseDialect))];
  if (normalized.includes(null)) return { error: `tech_stack.database 含不支持的方言：${candidates.join('、')}` };
  if (normalized.length !== 1) return { error: `tech_stack.database 方言冲突：${candidates.join('、')}` };
  return { dialect: normalized[0]! };
}

interface SqlValidationOutcome {
  problem: string | null;
  tier: SqlValidationTier;
  degradation?: SqlValidationDegradation;
  /** 方言层之外另加的留痕（如 version-conditional-statements）。 */
  extraDegradations?: SqlValidationDegradation[];
}

/** 项目声明的数据库目标版本（`tech_stack.database.version`）；只用于 MySQL 版本条件注释的判断（§2.119.3）。 */
export interface DatabaseVersionDeclaration {
  /** 可比较的版本号：major*10000 + minor*100 + patch；未声明或无法解析时为 null。 */
  number: number | null;
  /** 写了却无法解析为数字版本号时的原文；用于留痕说明。 */
  unparseable: string | null;
}

const NO_DATABASE_VERSION: DatabaseVersionDeclaration = { number: null, unparseable: null };

/** 把 `8.0`、`8.0.36`、`8` 解析为可比较的版本号；只写主次版本号的按第 0 个修订比较。 */
export function parseDatabaseVersion(raw: unknown): DatabaseVersionDeclaration {
  if (raw === undefined || raw === null) return NO_DATABASE_VERSION;
  const text = String(raw).trim();
  if (text === '') return NO_DATABASE_VERSION;
  const m = /^(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(text);
  if (!m) return { number: null, unparseable: text };
  return { number: Number(m[1]) * 10000 + Number(m[2] ?? 0) * 100 + Number(m[3] ?? 0), unparseable: null };
}

/** 读取 `tech_stack.database.version`。文件缺失、解析失败或 database 不是对象时按未声明处理。 */
export function resolveProjectDatabaseVersion(root: string): DatabaseVersionDeclaration {
  try {
    const indexPath = join(root, 'logos', 'logos-project.yaml');
    if (!existsSync(indexPath)) return NO_DATABASE_VERSION;
    const doc = parseDocument(readFileSync(indexPath, 'utf-8'), { uniqueKeys: true, strict: true, prettyErrors: false });
    if (doc.errors.length > 0) return NO_DATABASE_VERSION;
    const database = asRecord(asRecord(asRecord(doc.toJS({ maxAliasCount: 100 }))?.tech_stack)?.database);
    return database ? parseDatabaseVersion(database.version) : NO_DATABASE_VERSION;
  } catch { return NO_DATABASE_VERSION; }
}

// 一段取决于服务器版本的 MySQL 可执行注释（带版本号的 `/*!NNNNN … */`，或 MariaDB 专用的 `/*M! … */`）。
interface VersionConditionalBlock {
  /** 注释头：`!80400`、`M!100500` 等。 */
  head: string;
  /** 注释内的 SQL 原文（已压成单行）。 */
  sql: string;
  /** 注释内的可执行文本（注释与字符串已剔除）。 */
  executable: string;
  /** `executed`：已确认会执行（已并入可执行文本）；`skipped`：已确认不执行；`unknown`：无法确认。 */
  state: 'executed' | 'skipped' | 'unknown';
}

interface ExecutableSql {
  /** 可确认执行的 SQL 文本：注释与字符串已按方言剔除，无法确认或确认不执行的版本条件语句不在其中。 */
  text: string;
  conditional: VersionConditionalBlock[];
}

//
// 按方言识别可执行语句（§2.119.3）。注释与字符串、标识符里的内容不参与语句识别：
//   - 三种方言：`--` 到行尾、`/* … */` 块注释、单引号字符串、双引号字符串或标识符；
//   - SQLite 另有反引号与方括号标识符；PostgreSQL 的块注释可嵌套，另有美元引号字符串；
//   - MySQL 另有 `#` 到行尾、反引号标识符；无版本号的 `/*! … */` 任何版本都执行，其中的 SQL 照常参与；
//     带版本号的 `/*!NNNNN … */` 按声明的目标版本判断，未声明时无法确认；`/*M! … */` 一律无法确认。
// 只做文本扫描：不执行、不连库。
//
function extractExecutableSql(payload: string, dialect: DatabaseDialect, version: DatabaseVersionDeclaration): ExecutableSql {
  const conditional: VersionConditionalBlock[] = [];
  const scan = (src: string): string => {
    let out = '';
    let i = 0;
    const n = src.length;
    while (i < n) {
      const ch = src[i];
      const next = src[i + 1];
      // 行注释
      if ((ch === '-' && next === '-') || (dialect === 'mysql' && ch === '#')) {
        const end = src.indexOf('\n', i);
        i = end < 0 ? n : end;
        out += ' ';
        continue;
      }
      // 块注释与 MySQL 可执行注释
      if (ch === '/' && next === '*') {
        if (dialect === 'mysql') {
          const head = /^\/\*(M?!)(\d{5,6})?/.exec(src.slice(i, i + 12));
          if (head) {
            const close = src.indexOf('*/', i + head[0].length);
            const end = close < 0 ? n : close;
            const inner = src.slice(i + head[0].length, end);
            i = close < 0 ? n : close + 2;
            const mariaOnly = head[1] === 'M!';
            if (!mariaOnly && head[2] === undefined) { out += ` ${scan(inner)} `; continue; }
            const executable = scan(inner);
            let state: VersionConditionalBlock['state'] = 'unknown';
            if (!mariaOnly && version.number !== null) state = version.number >= Number(head[2]) ? 'executed' : 'skipped';
            conditional.push({ head: `${head[1]}${head[2] ?? ''}`, sql: inner.replace(/\s+/g, ' ').trim(), executable, state });
            out += state === 'executed' ? ` ${executable} ` : ' ';
            continue;
          }
        }
        let depth = 1;
        let j = i + 2;
        while (j < n && depth > 0) {
          if (dialect === 'postgresql' && src[j] === '/' && src[j + 1] === '*') { depth += 1; j += 2; continue; }
          if (src[j] === '*' && src[j + 1] === '/') { depth -= 1; j += 2; continue; }
          j += 1;
        }
        i = j;
        out += ' ';
        continue;
      }
      // PostgreSQL 美元引号字符串
      // 词法（评审 code-r1 F1）：`$` 紧跟在标识符字符之后时是标识符的一部分（如 `audit$seq$`），不是美元引号的起点；
      // 标签为空或一个不含 `$` 的标识符（可以带数字，如 `$v1$`），结束符必须与完整标签逐字相同。
      if (dialect === 'postgresql' && ch === '$' && !(i > 0 && /[A-Za-z0-9_$\u0080-\uffff]/.test(src[i - 1]))) {
        // 从当前位置匹配**完整**定界符（评审 code-r2 F1）：标签长度没有上限，不能截取固定窗口后再匹配。
        DOLLAR_QUOTE_TAG.lastIndex = i;
        const tag = DOLLAR_QUOTE_TAG.exec(src);
        if (tag) {
          const close = src.indexOf(tag[0], i + tag[0].length);
          i = close < 0 ? n : close + tag[0].length;
          out += " '' ";
          continue;
        }
      }
      // 引号字符串与标识符
      const closer = ch === "'" || ch === '"' ? ch
        : ch === '`' && dialect !== 'postgresql' ? '`'
          : ch === '[' && dialect === 'sqlite' ? ']' : null;
      if (closer) {
        let j = i + 1;
        while (j < n) {
          if (dialect === 'mysql' && src[j] === '\\' && closer !== '`') { j += 2; continue; }
          if (src[j] === closer) {
            if (closer !== ']' && src[j + 1] === closer) { j += 2; continue; }
            break;
          }
          j += 1;
        }
        i = j < n ? j + 1 : n;
        out += " '' ";
        continue;
      }
      out += ch;
      i += 1;
    }
    return out;
  };
  return { text: scan(payload), conditional };
}

// 语句的主命令（评审 code-r1 F3）：只看每条语句开头的命令，出现在别处的关键词不算——
// `EXPLAIN CREATE INDEX …` 的主命令是 EXPLAIN，它不建索引。
/** PostgreSQL 美元引号定界符：`$$` 或 `$tag$`，标签是不含 `$` 的标识符。粘连匹配，由调用方设置 lastIndex。 */
const DOLLAR_QUOTE_TAG = /\$(?:[A-Za-z_\u0080-\uffff][A-Za-z0-9_\u0080-\uffff]*)?\$/y;

const CREATE_TABLE_COMMAND = /^CREATE\s+(?:(?:GLOBAL|LOCAL|TEMP|TEMPORARY|UNLOGGED|VIRTUAL)\s+)*TABLE\b/i;
const MIGRATION_COMMAND = /^(?:ALTER\s+TABLE\b|CREATE\s+(?:UNIQUE\s+)?INDEX\b)/i;
/** 可执行文本按分号切成语句（注释与字符串已剔除，分号只可能是语句边界）。 */
/**
 * 例程定义的主命令：存储过程、函数、触发器、事件。它们的过程体里可以有分号分隔的语句，
 * 那些语句只在例程被调用或触发时执行，不是本脚本的顶层语句（评审 code-r2 F3）。
 * CREATE 与对象关键字之间只允许已知的修饰词，避免把 `CREATE TABLE event (…)` 认成事件定义。
 */
const ROUTINE_DEFINITION_COMMAND = /^CREATE\s+(?:OR\s+REPLACE\s+)?(?:DEFINER\s*=\s*(?:''\s*@\s*''|\S+)\s+)?(?:(?:AGGREGATE|TEMP|TEMPORARY|CONSTRAINT)\s+)*(?:PROCEDURE|FUNCTION|TRIGGER|EVENT)\b/i;
interface SqlStatements {
  /** 顶层语句：会在执行本脚本时直接执行。 */
  top: string[];
  /** 全部分号片段（含例程体内的）。 */
  all: string[];
  /** 有例程体到文本末尾都没有闭合：其后的片段是否属于顶层无法确定。 */
  unterminated: boolean;
}

/**
 * 记号：分号、点号、冒号、圆括号、被剔除的引用内容留下的占位（`''`），以及词
 * （`@var` / `@@var` 连同前缀算一个词，不会被认成关键字）。
 * 引用标识符与括号必须作为记号保留（评审 code-r4 F3）：`CREATE PROCEDURE \`p\`() IF …` 里，
 * IF 前面是名字与参数表，不是 PROCEDURE。
 */
const SQL_TOKEN = /;|\.|:|\(|\)|''|@{1,2}[A-Za-z0-9_$\u0080-\uffff]+|[A-Za-z_\u0080-\uffff][A-Za-z0-9_$\u0080-\uffff]*/g;
/** 带专用结束标记的控制语句：`END IF` / `END LOOP` / `END WHILE` / `END REPEAT` / `END CASE`。 */
const CONTROL_BLOCKS = new Set(['IF', 'LOOP', 'WHILE', 'REPEAT', 'CASE']);
/** 能作为例程体首条语句开头的关键字。定义头里的特性词（RETURNS、COMMENT、DETERMINISTIC、SQL SECURITY…）都不在其中。 */
const BODY_START_WORDS = new Set([
  'BEGIN', 'IF', 'CASE', 'LOOP', 'WHILE', 'REPEAT',
  'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'REPLACE', 'SET', 'CALL', 'CREATE', 'ALTER', 'DROP', 'TRUNCATE', 'RENAME',
  'RETURN', 'DECLARE', 'WITH', 'VALUES', 'TABLE', 'START', 'COMMIT', 'ROLLBACK', 'SIGNAL', 'RESIGNAL', 'GET',
  'OPEN', 'FETCH', 'CLOSE', 'LEAVE', 'ITERATE', 'PREPARE', 'EXECUTE', 'DEALLOCATE', 'LOCK', 'UNLOCK',
  'GRANT', 'REVOKE', 'ANALYZE', 'OPTIMIZE', 'LOAD', 'HANDLER',
]);

/**
 * 把可执行文本切成顶层语句（注释与字符串已剔除）。
 *
 * 例程定义（过程、函数、触发器、事件）的体里可以有分号分隔的语句，那些语句只在例程被调用或触发时执行。
 * 一份例程定义分三段识别（评审 code-r2 F3、code-r3 F3、code-r4 F3）：
 *   1. **定义头**：对象关键字、可选的 `IF NOT EXISTS`、名字、参数表与特性。头里不开启任何控制块。
 *      头在这些位置结束：过程与函数是参数表的右括号之后；触发器是 `FOR EACH ROW` 之后（`BEGIN` 随时可以开始体）；
 *      事件是 `DO` 之后。
 *   2. **体的首条语句**：头结束后第一个能作语句开头的关键字。它是控制语句（`BEGIN` / `IF` / `CASE` / `LOOP` /
 *      `WHILE` / `REPEAT`）时开启对应的块；是普通语句（`SELECT` 等）时不开启——其后的 `IF(…)` 是表达式。
 *   3. **体内**：`IF` / `LOOP` / `WHILE` / `REPEAT` 只在语句位置才是块的起点。语句位置是：分号、`BEGIN`、标签之后；
 *      IF 语句与 CASE 语句分支的 `THEN` / `ELSE` 之后；`WHILE … DO` 之后。CASE 表达式分支里的 `THEN` / `ELSE`
 *      之后是表达式，不是语句位置。语句位置上的 `CASE` 是 CASE 语句（`END CASE`），其余是 CASE 表达式（`END`）。
 *      变量（`@begin`）与限定名（`t.begin`）不是关键字。
 * 例程定义在块全部闭合后的第一个分号处结束，其后才是下一条顶层语句。
 */
function statementsOf(executableText: string): SqlStatements {
  const all = executableText.split(';').map(part => part.trim()).filter(Boolean);
  const tokens = [...executableText.matchAll(SQL_TOKEN)].map(m => ({ text: m[0], index: m.index! }));
  const top: string[] = [];
  const pushStatement = (from: number, to: number): void => {
    const statement = executableText.slice(from, to).trim();
    if (statement) top.push(statement);
  };
  const isWordToken = (token: string): boolean => /^[@A-Za-z_\u0080-\uffff]/.test(token);
  /** 第 k 个记号之后的下一个词（大写）；紧跟的不是词时为空串。 */
  const nextWord = (k: number): string => {
    const next = tokens[k + 1]?.text;
    return next !== undefined && isWordToken(next) && !next.startsWith('@') ? next.toUpperCase() : '';
  };

  let statementStart = 0;
  let inRoutine = false;
  let routineKind = '';
  let blocks: string[] = [];
  let headerDone = false;        // 定义头已结束，下一个语句关键字是体的首条语句
  let paramsSeen = false;        // 过程与函数：已经进入过参数表
  let parenDepth = 0;
  let bodyStarted = false;
  let statementPosition = false; // 下一个词处在例程体内某条语句的开头
  let previousWord = '';
  let afterDot = false;

  for (let k = 0; k < tokens.length; k += 1) {
    const { text, index } = tokens[k];

    if (!inRoutine) {
      if (text === ';') { pushStatement(statementStart, index); statementStart = index + 1; continue; }
      const isFirstToken = executableText.slice(statementStart, index).trim() === '';
      const routine = isFirstToken ? ROUTINE_DEFINITION_COMMAND.exec(executableText.slice(index)) : null;
      if (routine) {
        inRoutine = true;
        routineKind = routine[0].trim().split(/\s+/).pop()!.toUpperCase();
        blocks = []; headerDone = false; paramsSeen = false; parenDepth = 0;
        bodyStarted = false; statementPosition = false; previousWord = ''; afterDot = false;
      }
      continue;
    }

    if (text === ';') {
      if (blocks.length === 0) {
        pushStatement(statementStart, index);
        statementStart = index + 1;
        inRoutine = false;
      } else {
        statementPosition = true;
      }
      previousWord = ''; afterDot = false;
      continue;
    }
    if (text === '(') {
      parenDepth += 1;
      if (!bodyStarted && (routineKind === 'PROCEDURE' || routineKind === 'FUNCTION')) paramsSeen = true;
      statementPosition = false; previousWord = ''; afterDot = false;
      continue;
    }
    if (text === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
      // 过程与函数的定义头在参数表闭合处结束
      if (!bodyStarted && paramsSeen && parenDepth === 0 && (routineKind === 'PROCEDURE' || routineKind === 'FUNCTION')) headerDone = true;
      statementPosition = false; previousWord = ''; afterDot = false;
      continue;
    }
    if (text === '.') { afterDot = true; continue; }
    if (text === ':') {
      // 标签（`lbl: LOOP`）之后是语句位置；`:=` 赋值与 `::` 类型转换不是标签
      const next = executableText[index + 1];
      const prev = executableText[index - 1];
      if (bodyStarted && next !== '=' && next !== ':' && prev !== ':') statementPosition = true;
      continue;
    }
    if (text === "''" || text.startsWith('@') || afterDot) {
      // 引用内容的占位、变量与限定名的后半段都不是关键字
      afterDot = false; statementPosition = false; previousWord = '';
      continue;
    }

    const word = text.toUpperCase();

    if (!bodyStarted) {
      // —— 定义头：不开启任何控制块（`IF NOT EXISTS` 在这里只是存在性子句）
      if (routineKind === 'TRIGGER' && word === 'ROW') headerDone = true;
      else if (routineKind === 'EVENT' && word === 'DO' && parenDepth === 0) { headerDone = true; previousWord = word; continue; }
      const startsBody = parenDepth === 0
        && ((headerDone && BODY_START_WORDS.has(word)) || (routineKind === 'TRIGGER' && word === 'BEGIN'));
      // 体以标签开头（`lbl: BEGIN`）：标签词本身不在关键字表里，看它后面是不是冒号
      const labelStart = parenDepth === 0 && headerDone && tokens[k + 1]?.text === ':';
      if (!startsBody && !labelStart) { previousWord = word; continue; }
      bodyStarted = true;
      statementPosition = true;
      if (labelStart && !startsBody) { statementPosition = false; previousWord = word; continue; }
    }

    // —— 体内
    if (word === 'END') {
      const next = nextWord(k);
      if (next === 'CASE') {
        // `END CASE` 结束最近的 CASE 语句（没有时退而结束 CASE 表达式）
        const at = blocks.lastIndexOf('CASE') >= 0 ? blocks.lastIndexOf('CASE') : blocks.lastIndexOf('CASE-EXPRESSION');
        if (at >= 0) blocks.splice(at, 1);
      } else if (CONTROL_BLOCKS.has(next)) {
        const at = blocks.lastIndexOf(next);
        if (at >= 0) blocks.splice(at, 1);
      } else {
        // 单独的 END 结束最近的 BEGIN 块或 CASE 表达式
        for (let j = blocks.length - 1; j >= 0; j -= 1) {
          if (blocks[j] === 'BEGIN' || blocks[j] === 'CASE-EXPRESSION') { blocks.splice(j, 1); break; }
        }
      }
      statementPosition = false;
    } else if (previousWord === 'END' && CONTROL_BLOCKS.has(word)) {
      // `END IF` 等结束标记的后半个词，已在 END 处处理
      statementPosition = false;
    } else if (word === 'BEGIN') {
      blocks.push('BEGIN'); statementPosition = true;
    } else if (word === 'CASE') {
      // 语句位置上的 CASE 是 CASE 语句（`END CASE` 结束，分支里是语句）；其余是 CASE 表达式（`END` 结束，分支里是表达式）
      blocks.push(statementPosition ? 'CASE' : 'CASE-EXPRESSION'); statementPosition = false;
    } else if (word === 'IF' || word === 'WHILE') {
      if (statementPosition) blocks.push(word);
      statementPosition = false;
    } else if (word === 'LOOP' || word === 'REPEAT') {
      if (statementPosition) { blocks.push(word); statementPosition = true; } else statementPosition = false;
    } else if (word === 'THEN' || word === 'ELSE') {
      // 只有 IF 语句与 CASE 语句的分支里才是语句（评审 code-r5 F3）。CASE 表达式的分支、以及不在任何控制语句里的
      // THEN / ELSE（单条 SELECT 里的表达式）后面是表达式，其中的 `IF(…)` 是函数，不开启块。
      const enclosing = blocks[blocks.length - 1];
      statementPosition = enclosing === 'IF' || enclosing === 'CASE';
    } else if (word === 'DO') {
      // `WHILE … DO` 之后是语句
      statementPosition = blocks[blocks.length - 1] === 'WHILE';
    } else {
      statementPosition = false;
    }
    previousWord = word;
  }
  pushStatement(statementStart, executableText.length);
  return { top, all, unterminated: inRoutine && blocks.length > 0 };
}
const hasCreateTable = (executableText: string): boolean => statementsOf(executableText).top.some(s => CREATE_TABLE_COMMAND.test(s));
const hasMigration = (executableText: string): boolean => statementsOf(executableText).top.some(s => MIGRATION_COMMAND.test(s));
/**
 * 目标保护用的偏严判定：顶层有建表语句；或有没闭合的例程体、其后出现建表语句——此时无法确定它是不是顶层语句，
 * 按建表文件保护（与 §2.119.4「保护目标偏严」同一方向）。
 */
function mayDefineTable(executableText: string): boolean {
  const statements = statementsOf(executableText);
  return statements.top.some(s => CREATE_TABLE_COMMAND.test(s))
    || (statements.unterminated && statements.all.some(s => CREATE_TABLE_COMMAND.test(s)));
}

/**
 * 目标原文是不是建表文件（§2.119.4「两次判断的方向不同」）：可执行语句中有 `CREATE TABLE`，
 * 或有是否执行无法确认的版本条件建表语句。后者在判断新迁移时不算数，在这里算数——目标版本上它可能
 * 正是唯一的建表定义，被整份覆盖后无法恢复。声明了版本时按版本判断（低于门槛的不算）。
 */
function isSchemaDefiningSql(text: string, dialect: DatabaseDialect, version: DatabaseVersionDeclaration): boolean {
  const executable = extractExecutableSql(text, dialect, version);
  return mayDefineTable(executable.text)
    || executable.conditional.some(block => block.state === 'unknown' && mayDefineTable(block.executable));
}


type SqlDeltaKind = 'schema' | 'migration';

/**
 * 结构完整度（§2.52.2、§2.119.2）。先按可执行语句分种类，再按种类决定要求的项目：
 *   - 建表 delta（可执行语句中有 `CREATE TABLE`）：五项照旧；
 *   - 增量迁移 delta（没有）：至少一条 `ALTER TABLE` 或 `CREATE [UNIQUE] INDEX` 语句，加迁移与回滚语义。
 * 与适配器可用性无关，任何方言下都执行。「迁移 / 回滚语义」一项照旧对原文（含注释）判断。
 */
function validateSqlStructure(payload: string, executable: ExecutableSql): { problem: string | null; kind: SqlDeltaKind } {
  if (!hasCreateTable(executable.text)) {
    if (!hasMigration(executable.text)) {
      // 迁移语句只出现在不执行或无法确认是否执行的版本条件注释里：不能把可能不执行的语句当作已满足要求
      const onlyConditional = executable.conditional.some(block => block.state !== 'executed'
        && (hasMigration(block.executable) || hasCreateTable(block.executable)));
      return {
        kind: 'migration',
        problem: onlyConditional
          ? '没有可确认执行的迁移语句：迁移语句只出现在取决于服务器版本的注释内'
          : '缺 CREATE TABLE、ALTER TABLE 或 CREATE INDEX 语句',
      };
    }
    if (!/(migration|migrate|迁移)/i.test(payload) || !/(rollback|回滚)/i.test(payload)) return { kind: 'migration', problem: '缺迁移/回滚语义' };
    return { kind: 'migration', problem: null };
  }
  return { kind: 'schema', problem: validateSchemaSqlStructure(payload) };
}

/** 建表 delta 的结构检查：主键、约束、索引、迁移回滚语义四项的判断口径与此前相同。 */
function validateSchemaSqlStructure(payload: string): string | null {
  // 类别最低完整度与真正 parser/执行预检是两层门；关键词只负责提示缺少哪种设计资产。
  if (!/\bPRIMARY\s+KEY\b/i.test(payload)) return '缺主键';
  if (!/\b(CONSTRAINT|FOREIGN\s+KEY|UNIQUE|CHECK)\b/i.test(payload)) return '缺约束';
  if (!/\bCREATE\s+(?:UNIQUE\s+)?INDEX\b/i.test(payload)) return '缺索引';
  if (!/(migration|migrate|迁移)/i.test(payload) || !/(rollback|回滚)/i.test(payload)) return '缺迁移/回滚语义';
  return null;
}

function degrade(
  dialect: DatabaseDialect,
  reason: SqlValidationDegradation['reason'],
  missing: string[],
  detail: string,
): SqlValidationOutcome {
  return { problem: null, tier: 'structure', degradation: { reason, dialect, missing, tier: 'structure', detail } };
}

/** SQLite 隔离执行预检：BEGIN → payload → 计数 → ROLLBACK，不落盘。 */
function validateSqliteByExecution(payload: string): SqlValidationOutcome {
  const sqlite = spawnSync('sqlite3', [':memory:'], {
    input: `.bail on\nPRAGMA foreign_keys=ON;\nBEGIN IMMEDIATE;\n${payload}\n`
      + "SELECT 'openlogos_tables=' || count(*) FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%';\n"
      + "SELECT 'openlogos_indexes=' || count(*) FROM sqlite_schema WHERE type='index' AND sql IS NOT NULL;\nROLLBACK;\n",
    encoding: 'utf-8', timeout: 10_000,
  });
  // §四十二.1：二进制缺失是**环境能力**缺失，不是提案缺陷——降级而非阻断。
  if (sqlite.error) {
    return degrade('sqlite', 'adapter-not-installed', ['sqlite3'],
      `本机未找到 sqlite3 可执行文件（${sqlite.error.message}）；已完成结构检查，未执行 sqlite 隔离执行预检`);
  }
  if (sqlite.status !== 0) return { problem: `SQLite 执行预检失败：${(sqlite.stderr || '').trim()}`, tier: 'execution' };
  const tables = Number(/openlogos_tables=(\d+)/.exec(sqlite.stdout || '')?.[1] ?? 0);
  const indexes = Number(/openlogos_indexes=(\d+)/.exec(sqlite.stdout || '')?.[1] ?? 0);
  if (tables < 1) return { problem: 'SQLite schema 预检后没有用户表', tier: 'execution' };
  if (indexes < 1) return { problem: 'SQLite schema 预检后没有显式索引', tier: 'execution' };
  return { problem: null, tier: 'execution' };
}

/**
 * 在一次性子进程中初始化 libpg_query WASM 并解析 stdin 上的 payload，以 JSON 回报判决。
 * 只做文本到 AST 的转换：不执行、不连库、不落盘、不联网。
 */
const PG_PARSE_SCRIPT = [
  "const entry = process.argv[1];",
  "let chunks = '';",
  "process.stdin.setEncoding('utf8');",
  "process.stdin.on('data', d => { chunks += d; });",
  "process.stdin.on('end', async () => {",
  "  try {",
  "    const mod = require(entry);",
  "    const factory = typeof mod === 'function' ? mod : mod.default;",
  "    if (typeof factory !== 'function') throw new Error('模块未暴露工厂函数');",
  "    const instance = await factory();",
  "    if (!instance || typeof instance.parse !== 'function') throw new Error('实例未暴露 parse 方法');",
  "    const parsed = instance.parse(chunks);",
  "    process.stdout.write(JSON.stringify(parsed.error",
  "      ? { ok: false, error: String(parsed.error.message) }",
  "      : { ok: true }));",
  "  } catch (error) {",
  "    process.stdout.write(JSON.stringify({ loadFailed: error instanceof Error ? error.message : String(error) }));",
  "  }",
  "});",
].join('\n');

/**
 * PostgreSQL 语法级校验：走 libpg_query 的 WASM 编译产物——即 PostgreSQL 自身的语法解析器，
 * 因此**定义上不会误拦合法 PG SQL**。只做文本到 AST 的转换：不执行、不连库、不落盘、不起进程。
 *
 * 这是**语法级**而非执行级——它不会发现「引用了不存在的表」这类只有执行才能发现的问题。
 * 层级自述为 'syntax'，与 SQLite 的 'execution' 明确区别（架构 §四十二.2）。
 */
function validatePostgresBySyntax(payload: string): SqlValidationOutcome {
  // 解析器工厂返回 Promise，而 validateSql 与其三个消费方都是同步的。与其把 async 涟漪扩散到
  // change-lint / merge / baseline-apply，不如沿用 SQLite 分支既有的 spawnSync 子进程模式——
  // 判据同步、WASM 在一次性子进程中初始化并随进程退出回收。
  let entry: string;
  try {
    entry = createRequire(import.meta.url).resolve('pg-query-emscripten');
  } catch (error) {
    return degrade('postgresql', 'adapter-not-installed', ['pg-query-emscripten'],
      `PostgreSQL 语法解析器未安装（${error instanceof Error ? error.message : String(error)}）；`
        + '已完成结构检查，未执行 postgresql 语法预检');
  }
  const child = spawnSync(process.execPath, ['-e', PG_PARSE_SCRIPT, entry], {
    input: payload, encoding: 'utf-8', timeout: 30_000,
  });
  if (child.error) {
    return degrade('postgresql', 'adapter-not-installed', ['pg-query-emscripten'],
      `PostgreSQL 语法解析器无法运行（${child.error.message}）；已完成结构检查，未执行 postgresql 语法预检`);
  }
  const raw = (child.stdout || '').trim();
  let verdict: { ok?: boolean; error?: string; loadFailed?: string };
  try {
    verdict = JSON.parse(raw) as typeof verdict;
  } catch {
    return degrade('postgresql', 'adapter-not-installed', ['pg-query-emscripten'],
      `PostgreSQL 语法解析器返回非预期输出（${(child.stderr || raw).slice(0, 200)}）；`
        + '已完成结构检查，未执行 postgresql 语法预检');
  }
  // 加载失败按「未安装」降级；解析失败才是提案缺陷（§四十二.1 的责任归属）。
  if (verdict.loadFailed) {
    return degrade('postgresql', 'adapter-not-installed', ['pg-query-emscripten'],
      `PostgreSQL 语法解析器无法加载（${verdict.loadFailed}）；已完成结构检查，未执行 postgresql 语法预检`);
  }
  if (!verdict.ok) return { problem: `PostgreSQL 语法预检失败：${verdict.error ?? '未知解析错误'}`, tier: 'syntax' };
  return { problem: null, tier: 'syntax' };
}

/**
 * SQL delta 校验（§2.52 / 架构 §四十二）。
 *
 * 分两层：结构层与方言无关且始终执行；方言层按本机可用适配器路由，不可用时**降级为跳过并留痕**，
 * 绝不阻断交付。此前的实现对非 SQLite 方言无条件 early return，把「产品尚未实现该适配器」表述为
 * 「你的 SQL 不合格」——让用户为工具的未完成买单，且对 PG/MySQL 项目没有任何合法出路。
 *
 * 不变量：任何方言的 payload 都不得送入其它方言的校验器。降级是**不执行方言层**，
 * 而非改用别的方言执行——绝无「用 SQLite 兜底」这条路径。
 */
function validateSql(
  payload: string,
  dialect: DatabaseDialect,
  context: { mode: 'MODIFY' | 'CREATE'; targetOriginal: string | null; targetOriginalUnknown?: boolean; version: DatabaseVersionDeclaration },
): SqlValidationOutcome {
  const executable = extractExecutableSql(payload, dialect, context.version);
  const structural = validateSqlStructure(payload, executable);
  if (structural.problem) {
    // 版本写了却无法解析时，在判词里说明它按未声明处理（拒绝的结果没有留痕通道）
    const note = context.version.unparseable !== null && executable.conditional.length > 0
      ? `（tech_stack.database.version 无法解析：${context.version.unparseable}，按未声明处理）` : '';
    return { problem: `${structural.problem}${note}`, tier: 'structure' };
  }

  // 增量迁移不能整份替换建表文件（§2.119.4）：整文件协议把控制行之后的字节写成目标文件的全部内容。
  // 目标原文无法确定时跳过这项判断（不回读磁盘）。
  if (structural.kind === 'migration' && context.mode === 'MODIFY' && !context.targetOriginalUnknown
    && (context.targetOriginal === null || isSchemaDefiningSql(context.targetOriginal, dialect, context.version))) {
    return { problem: '目标是建表文件，替换内容必须是完整后态；增量迁移请新建独立的迁移文件', tier: 'structure' };
  }

  // 没有声明目标版本时，带版本号的可执行注释里的语句没有计入分流：留痕说明（§2.119.3）
  const unknown = executable.conditional.filter(block => block.state === 'unknown');
  const extraDegradations: SqlValidationDegradation[] = unknown.length === 0 ? [] : [{
    reason: 'version-conditional-statements', dialect, missing: ['tech_stack.database.version'], tier: 'structure',
    detail: `以下语句是否执行取决于服务器版本，未计入建表 / 迁移语句的判定：${unknown.map(b => `/*${b.head} ${b.sql} */`).join('；')}`
      + (context.version.unparseable !== null ? `（tech_stack.database.version 无法解析：${context.version.unparseable}，按未声明处理）` : ''),
  }];
  const withExtras = (outcome: SqlValidationOutcome): SqlValidationOutcome =>
    (outcome.problem === null && extraDegradations.length > 0 ? { ...outcome, extraDegradations } : outcome);

  if (dialect === 'sqlite') {
    // 增量迁移依赖已有的表，空的内存库里必然失败：不执行，按降级通道留痕（§2.119.5）
    if (structural.kind === 'migration') {
      return withExtras({
        problem: null, tier: 'structure',
        degradation: {
          reason: 'incremental-migration', dialect, missing: [], tier: 'structure',
          detail: '增量迁移依赖已有表，未执行 sqlite 隔离执行预检；已完成结构检查',
        },
      });
    }
    return withExtras(validateSqliteByExecution(payload));
  }

  if (dialect === 'postgresql') return withExtras(validatePostgresBySyntax(payload));

  // MySQL 尚无不会误拦合法 SQL 的权威解析器——现有唯一候选实测对合法分区表误拦，
  // 用它等于把「完全阻断」换成「随机阻断」。按未实现降级，等权威解析器出现再补。
  return withExtras(degrade(dialect, 'adapter-not-implemented', [dialect],
    `${dialect} 的语法/执行预检适配器尚未实现；已完成结构检查，未执行 ${dialect} 方言校验`));
}

/**
 * 编排 JSON（`orchestration` 类别，`logos/resources/scenario/**`）的内容校验。
 *
 * 只做**重复键预检 + 严格 JSON 语法**两层：`JSON.parse` 接受重复 key 且 last-wins，故必须先过
 * `duplicateAwareObject` 的 YAML 1.2 duplicate-aware parser 才能拦住它。
 *
 * **不套用 OpenAPI 3.x schema、也不套用受控根 JSON Schema**——编排文件不是 OpenAPI 文档，
 * 强加 schema 会把一次修复变成一次格式收紧（S39 不变量 4）。通过后返回的是**剥离 marker 后的
 * 原始 payload 字节**，不重排、不重新序列化。
 */
function validateOrchestrationJson(payload: string): string | null {
  const parsed = duplicateAwareObject(payload, '.json');
  return parsed.error ? `编排 JSON 不合法：${parsed.error}` : null;
}

/**
 * 校验并剥离整文件 delta 首行。返回的 payload 不含 marker，调用方不得把 marker 写入目标。
 *
 * 受理范围有两类：① `NON_MARKDOWN_CATEGORIES` 的 API/DB/编排（按各自格式契约做内容校验）；
 * ② **Markdown 文档类别下的 `.md`**（S39「Markdown 新建文档的整文件协议」新增）——只做
 * marker + 路径 + 类别闸 + payload 形态四层，**不套 OpenAPI 3.x schema、不做 SQL 方言校验、
 * 不套受控根 JSON Schema**（Markdown 没有这类语法契约，强加任何一条都会把一次能力补全变成
 * 一次格式收紧），且**不对 payload 正文标题作任何章节重复判断**：首行 marker 是应被剥离的控制行，
 * payload 首行的 H1 是文档自己的标题，二者之间不存在「章节重复」这回事。
 */
/** 目标原文：调用方显式给出的优先；省略时 MODIFY 且有项目根就读磁盘上的目标文件。 */
function resolveTargetOriginal(
  options: { root?: string; targetOriginal?: string | null },
  mode: 'MODIFY' | 'CREATE',
  canonicalTargetPath: string,
): string | null {
  if (options.targetOriginal !== undefined) return options.targetOriginal;
  if (mode !== 'MODIFY' || !options.root) return null;
  try {
    const abs = join(options.root, ...canonicalTargetPath.split('/'));
    return existsSync(abs) ? readFileSync(abs, 'utf-8') : null;
  } catch { return null; }
}

/**
 * 严格 UTF-8 解码（评审 code-r1 F2）：字节不是合法 UTF-8 时返回 null，不做替换。
 * `Buffer#toString('utf8')` 会把非法字节替换成 U+FFFD，之后的 JSON / SQL 校验都通过，而落盘时切的是原始字节——
 * 首次合并、修正合成与 change-lint 必须共用这一处解码，才能对同一份字节给出同一结论。
 */
export function decodeUtf8Strict(bytes: Uint8Array): string | null {
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); } catch { return null; }
}

export function validateAndStripNonMarkdownDelta(
  content: string,
  mode: 'MODIFY' | 'CREATE',
  canonicalTargetPath: string,
  options: {
    root?: string;
    databaseDialect?: DatabaseDialect;
    /**
     * 目标原文（功能规格 §2.119.4「目标原文的取值」）：调用方给出字符串即以它为准，给出 null 表示没有原文。
     * 省略时入口按磁盘取：MODIFY 且有项目根时读 canonical target 的现有内容，读不到为 null。
     */
    targetOriginal?: string | null;
    /**
     * 目标原文无法确定（合并基线里有记录但保存的字节读不出，或合并完成后的冻结态）：跳过依赖目标原文的
     * 两项判断——「目标原本声明 openapi」与「目标是建表文件」——其余检查照常。此时不回读磁盘：
     * 磁盘上是上次合并写入的内容，不是目标原文。
     */
    targetOriginalUnknown?: boolean;
  } = {},
): NonMarkdownDeltaResult {
  const newline = content.indexOf('\n');
  if (newline < 0) return { ok: false, message: '整文件 delta 缺 payload 或首行行结束符' };
  const first = content.slice(0, newline).replace(/\r$/, '');
  const marker = NON_MD_MARKER.exec(first);
  if (!marker) return { ok: false, message: '首行控制 marker 不合法' };
  // op 与后缀的期望值取协议单点派生，禁止在此复述字面量（形态漂移即诊断失真）。
  const expected = expectedMarkerFor(mode);
  if (marker[1] !== expected.op || marker[3] !== expected.suffix) return { ok: false, message: `首行 mode 与 ${mode} 不一致` };
  if (marker[2] !== canonicalTargetPath) return { ok: false, message: `首行 target 与 canonical target 不一致：${marker[2]}` };
  const payload = content.slice(newline + 1);
  if (payload.trim() === '') return { ok: false, message: '剥离 marker 后 payload 为空' };
  if (NON_MD_MARKER_RESIDUE.test(payload)) return { ok: false, message: 'payload 内残留控制 marker' };
  if (/\b(?:TODO|TBD)\b|后续补充|\[新增的完整内容\]/i.test(payload)) return { ok: false, message: 'payload 含模板/TODO 骨架' };
  const ext = posix.extname(canonicalTargetPath).toLowerCase();
  let problem: string | null;
  if (canonicalTargetPath.startsWith('logos/resources/api/') && ext === '.json') {
    problem = validateApiJson(payload, mode,
      options.targetOriginalUnknown ? null : resolveTargetOriginal(options, mode, canonicalTargetPath));
  } else if (canonicalTargetPath.startsWith('logos/resources/api/') && ['.yaml', '.yml'].includes(ext)) {
    // YAML 目标不分流：api 目录下的 YAML 一律是 OpenAPI 文档。
    problem = validateOpenApi(payload, ext);
  } else if (canonicalTargetPath.startsWith('logos/resources/database/') && ext === '.sql') {
    const resolved = options.databaseDialect
      ? { dialect: options.databaseDialect }
      : options.root ? resolveProjectDatabaseDialect(options.root) : { error: '缺少项目根，无法确定 SQL 方言' };
    if (!resolved.dialect) return { ok: false, message: resolved.error ?? '无法确定 SQL 方言' };
    const outcome = validateSql(payload, resolved.dialect, {
      mode,
      targetOriginal: options.targetOriginalUnknown ? null : resolveTargetOriginal(options, mode, canonicalTargetPath),
      targetOriginalUnknown: options.targetOriginalUnknown === true,
      version: options.root ? resolveProjectDatabaseVersion(options.root) : NO_DATABASE_VERSION,
    });
    if (outcome.problem) return { ok: false, message: outcome.problem, tier: outcome.tier };
    const degradations = [...(outcome.degradation ? [outcome.degradation] : []), ...(outcome.extraDegradations ?? [])];
    return {
      ok: true, payload, tier: outcome.tier,
      ...(degradations.length > 0 ? { degradation: degradations[0], degradations } : {}),
    };
  } else if (canonicalTargetPath.startsWith('logos/resources/scenario/') && ext === '.json') {
    // orchestration：编排测试文件不是 OpenAPI 文档，只做 marker + 语法 + 重复键，不进 schema 校验。
    problem = validateOrchestrationJson(payload);
  } else if (/^spec\/schema\/[a-z0-9][a-z0-9.-]*\.json$/.test(canonicalTargetPath)) {
    problem = validateOpenLogosRootJsonSchema(payload);
  } else if (ext === '.md' && !isNonMarkdownCategory(classifyCanonicalTargetCategory(canonicalTargetPath))) {
    // **类别闸**（S39 C05）：受理判据取 `NON_MARKDOWN_CATEGORIES` 的**补集**，不是「后缀为 .md」。
    // `logos/resources/api|database|scenario/**` 下的 `.md` 语义类别仍是 api/database/orchestration，
    // 落不进本分支、继续走下方 else 的拒绝——它们的格式契约一个字都不放宽。后缀不能**替代**类别，
    // 只能在类别已判定为 Markdown 文档之后再作一道附加条件。
    //
    // **受理边界取共享判定单点**（code-r1 F2）：本入口与 `classifyDeltaRoute` 是同一条受理边界的
    // 两个消费方，**禁止**在此复述「只在 CREATE 受理」。此前本分支只判后缀与类别、不判 mode，
    // 于是一个**自洽的** MODIFY marker（`## MODIFIED — <target>（整文件替换）` + mode 为 MODIFY）
    // 会全部通过——上方第 421 行的 mode 一致性检查只比对 marker 与调用方传入的 mode，对这种自洽
    // 组合恒成立。而同一输入交 `classifyDeltaRoute` 返回 `invalid-envelope`：两处受理边界分裂，
    // 公开入口凭空多出一项 delta 明令不开放的能力（Markdown 整文件替换不在本次范围，改已有
    // Markdown 必须走章节 op）。现改为直接消费该判定，两处不可能再分叉。
    const route = classifyDeltaRoute({
      firstLine: first,
      targetPath: canonicalTargetPath,
      semanticCategory: classifyCanonicalTargetCategory(canonicalTargetPath),
      mode,
    });
    if (route.kind !== 'whole-file' || route.channel !== 'markdown') {
      return { ok: false, message: route.reason ?? 'Markdown 整文件封装受理不合法' };
    }
    // Markdown 没有语法契约，故本分支**无内容层校验**：marker / 路径一致 / 类别闸 / payload 形态
    // 四层已在上方全部求值完毕，通过即返回**剥离 marker 后的原始 payload**，不做任何重排、
    // 重新序列化或换行规整（「正文即最终字节」）。
    problem = null;
  } else {
    return {
      ok: false,
      message: '整文件协议只支持 API YAML/YML/JSON、database SQL、编排 JSON 与受控根 spec/schema JSON',
    };
  }
  return problem ? { ok: false, message: problem } : { ok: true, payload };
}

