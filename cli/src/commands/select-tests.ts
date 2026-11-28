/**
 * `openlogos select-tests`（select-eligible-test-files，功能规格 §2.112.1～§2.112.6，
 * spec/cli-json-output.md「`openlogos select-tests --format json`」）。
 *
 * 只读：读取 verify 注入的用例清单（`OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`），在项目的测试目录中找出
 * 含清单内用例编号的测试文件并输出路径。不写任何文件、不启动测试框架、不联网。
 * 拿不准时一律不收窄（退出码 0），由测试入口回到原测试命令——只会多跑，不会少跑。
 */
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { readLocale, t, type Locale } from '../i18n.js';
import { makeEnvelope } from '../lib/json-output.js';
import { globToRegExp } from '../lib/verify-scope.js';

export const ELIGIBLE_IDS_ENV = 'OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS';

/** 不收窄的原因代码，按判定顺序排列（§2.112.5）。 */
export type SelectTestsReason =
  | 'no_eligible_list'
  | 'project_not_found'
  | 'include_missing'
  | 'test_roots_unavailable'
  | 'file_unreadable'
  | 'ids_not_found';

export interface SelectTestsData {
  narrowed: boolean;
  reason: SelectTestsReason | null;
  detail: string | null;
  eligible_ids: string[] | null;
  files: string[];
  missing_ids: string[];
}

interface Options {
  include: string[];
  exclude: string[];
  json: boolean;
}

/** 遍历测试目录时跳过的目录名（§2.112.3）。 */
const SKIPPED_DIRS = new Set(['node_modules', '.git', '.venv', 'venv', '__pycache__']);

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const toPosix = (p: string): string => (sep === '/' ? p : p.split(sep).join('/'));

/**
 * 解析清单（§2.112.2）：`null` 为没有清单；数组为合法清单（可以为空），已去重、升序。
 */
export function parseEligibleIds(raw: string | undefined): string[] | null {
  if (raw === undefined || raw === '') return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(value)) return null;
  if (!value.every(item => typeof item === 'string' && item !== '')) return null;
  return [...new Set(value as string[])].sort(byCodeUnit);
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * 一个编号的匹配器（§2.112.4）：连字符原样（前后不紧挨字母、数字、下划线、连字符），
 * 或下划线写法（前面不紧挨字母或数字，后面不紧挨数字）。按字面量查找，不解析任何语言的语法。
 */
export function idMatcher(id: string): (content: string) => boolean {
  const underscored = id.replaceAll('-', '_');
  const hyphenRe = new RegExp(`(?<![A-Za-z0-9_-])${escapeRegExp(id)}(?![A-Za-z0-9_-])`);
  const underscoreRe = underscored === id
    ? null
    : new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(underscored)}(?![0-9])`);
  return (content: string) =>
    (content.includes(id) && hyphenRe.test(content))
    || (underscoreRe !== null && content.includes(underscored) && underscoreRe.test(content));
}

/** 从 `start` 逐级向上查找 `logos/logos.config.json`；返回项目根与解析后的配置，找不到或无法解析为 null。 */
function findProject(start: string): { root: string; config: Record<string, unknown> } | null {
  let dir = resolve(start);
  for (;;) {
    const configPath = join(dir, 'logos', 'logos.config.json');
    if (existsSync(configPath)) {
      try {
        const config: unknown = JSON.parse(readFileSync(configPath, 'utf-8'));
        if (config === null || typeof config !== 'object' || Array.isArray(config)) return null;
        return { root: dir, config: config as Record<string, unknown> };
      } catch {
        return null;
      }
    }
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/** `sourceRoots.test` 中列出的目录（相对项目根的原始字符串）。 */
function configuredTestRoots(config: Record<string, unknown>): string[] {
  const sourceRoots = config.sourceRoots;
  if (sourceRoots === null || typeof sourceRoots !== 'object' || Array.isArray(sourceRoots)) return [];
  const test = (sourceRoots as Record<string, unknown>).test;
  const list = typeof test === 'string' ? [test] : Array.isArray(test) ? test : [];
  return list.filter((item): item is string => typeof item === 'string' && item.trim() !== '');
}

/** 模式不含 `/` 时与文件名比较，含 `/` 时与相对项目根的路径比较（§2.112.1）。 */
function globMatcher(patterns: string[]): (name: string, relPath: string) => boolean {
  const compiled = patterns.map(pattern => ({ byPath: pattern.includes('/'), re: globToRegExp(pattern) }));
  return (name, relPath) => compiled.some(({ byPath, re }) => re.test(byPath ? relPath : name));
}

class UnreadableError extends Error {
  constructor(readonly path: string) {
    super(path);
  }
}

/**
 * 一个配置的测试根的状态（§2.112.3、§2.112.5）：
 *   usable     普通目录，且从项目根到它的每一段都不是符号链接；
 *   absent     确认不存在，或某一段不是目录——跳过这个根；
 *   symlink    它自己或途中某一段是符号链接——不跟随，跳过这个根（经符号链接才能到达的文件不在候选范围内）；
 *   unreadable 因权限等原因无法判断——不能当作不存在，否则会漏掉其中的同编号文件。
 */
type TestRootState = 'usable' | 'absent' | 'symlink' | 'unreadable';

function inspectSegment(path: string): TestRootState {
  try {
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) return 'symlink';
    return stat.isDirectory() ? 'usable' : 'absent';
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === 'ENOENT' || code === 'ENOTDIR' ? 'absent' : 'unreadable';
  }
}

/**
 * 从项目根出发，逐段检查到配置的测试根途经的每一段。
 * `..` 按**完整的路径段**辨认（目录名 `..fixtures` 不是父目录）：遇到它就上移一级，上移之后往下的每一段照常检查，
 * 所以 `../shared/pkg/tests` 中的 `shared`、`pkg`、`tests` 都会被检查。
 * 只有与项目根不在同一卷（相对路径仍为绝对路径）时才只检查路径本身。
 */
function inspectTestRoot(projectRoot: string, dir: string): TestRootState {
  const rel = relative(projectRoot, dir);
  if (rel === '') return 'usable';
  if (isAbsolute(rel)) return inspectSegment(dir);
  let current = projectRoot;
  for (const segment of rel.split(sep)) {
    if (segment === '..') {
      current = dirname(current);
      continue;
    }
    current = join(current, segment);
    const state = inspectSegment(current);
    if (state !== 'usable') return state;
  }
  return 'usable';
}

/** 递归枚举候选文件（绝对路径）。读不出的目录抛 UnreadableError。 */
function collectCandidates(
  root: string,
  testDirs: string[],
  included: (name: string, relPath: string) => boolean,
  excluded: (name: string, relPath: string) => boolean,
): string[] {
  const found = new Set<string>();
  const walk = (dir: string): void => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      throw new UnreadableError(dir);
    }
    for (const entry of entries) {
      const full = join(dir, entry.name);
      // 不跟随符号链接，链接本身也不作为候选
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRS.has(entry.name)) walk(full);
        continue;
      }
      if (!entry.isFile()) continue;
      const relPath = toPosix(relative(root, full));
      if (included(entry.name, relPath) && !excluded(entry.name, relPath)) found.add(full);
    }
  };
  for (const dir of testDirs) walk(dir);
  return [...found];
}

function notNarrowed(
  reason: SelectTestsReason,
  detail: string,
  eligibleIds: string[] | null,
  missingIds: string[] = [],
): SelectTestsData {
  return { narrowed: false, reason, detail, eligible_ids: eligibleIds, files: [], missing_ids: missingIds };
}

/**
 * 选文件的纯计算（除读取文件外无副作用）。`cwd` 为执行命令时的当前目录，输出路径相对于它。
 */
export function selectTests(input: {
  rawEligibleIds: string | undefined;
  include: string[];
  exclude: string[];
  cwd: string;
}): { data: SelectTestsData; locale: Locale } {
  // 清单最先判定（§2.112.2、§2.112.5）
  const ids = parseEligibleIds(input.rawEligibleIds);
  const project = ids !== null && ids.length === 0 ? null : findProject(input.cwd);
  const locale: Locale = project ? readLocale(project.root) : 'en';
  if (ids === null) {
    return { data: notNarrowed('no_eligible_list', t(locale, 'selectTests.noEligibleList', { env: ELIGIBLE_IDS_ENV }), null), locale };
  }
  if (ids.length === 0) {
    // 空清单：本轮执行零条。不查找项目根，不遍历目录，不受 --include 是否给出的影响
    return { data: { narrowed: true, reason: null, detail: null, eligible_ids: [], files: [], missing_ids: [] }, locale };
  }
  if (!project) {
    return { data: notNarrowed('project_not_found', t(locale, 'selectTests.projectNotFound'), ids), locale };
  }
  if (input.include.length === 0) {
    return { data: notNarrowed('include_missing', t(locale, 'selectTests.includeMissing'), ids), locale };
  }
  const testDirs: string[] = [];
  let unreadableRoot: string | null = null;
  for (const dir of configuredTestRoots(project.config).map(item => resolve(project.root, item))) {
    const state = inspectTestRoot(project.root, dir);
    if (state === 'usable') testDirs.push(dir);
    else if (state === 'unreadable' && unreadableRoot === null) unreadableRoot = dir;
  }
  // 原因按 §2.112.5 的顺序判定：没有任何可用的根在前，有根读不出在后
  if (testDirs.length === 0 && unreadableRoot === null) {
    return { data: notNarrowed('test_roots_unavailable', t(locale, 'selectTests.testRootsUnavailable'), ids), locale };
  }
  if (unreadableRoot !== null) {
    // 无法判断的根不能当作不存在：其中可能有同编号的文件，只在其余根里收窄会漏跑
    const path = toPosix(relative(project.root, unreadableRoot)) || '.';
    return { data: notNarrowed('file_unreadable', t(locale, 'selectTests.fileUnreadable', { path }), ids), locale };
  }

  const contents = new Map<string, string>();
  try {
    const candidates = collectCandidates(project.root, testDirs, globMatcher(input.include), globMatcher(input.exclude));
    for (const file of candidates) {
      try {
        contents.set(file, readFileSync(file, 'utf-8'));
      } catch {
        throw new UnreadableError(file);
      }
    }
  } catch (error) {
    if (!(error instanceof UnreadableError)) throw error;
    const path = toPosix(relative(project.root, error.path)) || '.';
    return { data: notNarrowed('file_unreadable', t(locale, 'selectTests.fileUnreadable', { path }), ids), locale };
  }

  const selected = new Set<string>();
  const missing: string[] = [];
  for (const id of ids) {
    const matches = idMatcher(id);
    let found = false;
    for (const [file, content] of contents) {
      if (matches(content)) {
        selected.add(file);
        found = true;
      }
    }
    if (!found) missing.push(id);
  }
  if (missing.length > 0) {
    // 不以找得到的部分收窄：找不到的编号可能是运行时拼出来的，注册它的文件无法确定
    return {
      data: notNarrowed('ids_not_found', t(locale, 'selectTests.idsNotFound', { ids: missing.join(', ') }), ids, missing),
      locale,
    };
  }
  const files = [...selected].map(file => toPosix(relative(input.cwd, file))).sort(byCodeUnit);
  return { data: { narrowed: true, reason: null, detail: null, eligible_ids: ids, files, missing_ids: [] }, locale };
}

function cwdLocale(): Locale {
  const project = findProject(process.cwd());
  return project ? readLocale(project.root) : 'en';
}

function usageError(message: string): never {
  // 参数错误：退出码 2，标准输出为空（§2.112.6）
  console.error(`Error: ${message}\n${t(cwdLocale(), 'selectTests.usage')}`);
  process.exit(2);
}

function parseOptions(rest: string[]): Options {
  const opts: Options = { include: [], exclude: [], json: false };
  for (let i = 0; i < rest.length; i += 1) {
    const flag = rest[i];
    const value = rest[i + 1];
    const need = (): string => {
      if (value === undefined || value.startsWith('--')) usageError(`${flag} requires a value`);
      i += 1;
      return value;
    };
    if (flag === '--include') opts.include.push(need());
    else if (flag === '--exclude') opts.exclude.push(need());
    else if (flag === '--format') {
      const v = need();
      if (v !== 'json' && v !== 'text') usageError('--format must be json or text');
      opts.json = v === 'json';
    } else if (flag.startsWith('-')) usageError(`unknown option: ${flag}`);
    else usageError(`unexpected argument: ${flag}`);
  }
  return opts;
}

export function selectTestsCommand(rest: string[]): void {
  if (rest.includes('--help') || rest.includes('-h')) {
    console.log(t(cwdLocale(), 'selectTests.usage'));
    return;
  }
  const opts = parseOptions(rest);
  const { data, locale } = selectTests({
    rawEligibleIds: process.env[ELIGIBLE_IDS_ENV],
    include: opts.include,
    exclude: opts.exclude,
    cwd: process.cwd(),
  });
  // 说明文字只写标准错误；标准输出只有结果本身
  if (!data.narrowed) console.error(t(locale, 'selectTests.notNarrowed', { reason: data.reason ?? '', detail: data.detail ?? '' }));
  else if (data.files.length === 0) console.error(t(locale, 'selectTests.emptyList'));
  if (opts.json) {
    console.log(JSON.stringify(makeEnvelope('select-tests', data)));
  } else if (data.files.length > 0) {
    console.log(data.files.join('\n'));
  }
}
