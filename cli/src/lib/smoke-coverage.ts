import { existsSync, readFileSync, readdirSync, statSync, type Dirent } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { resolveEnvironment, type EnvironmentDef } from './environments.js';
import { MANUAL_MARKER_RE, matchTableTestIdRow } from './test-id.js';

const SMOKE_ID_PATTERN = /\bSMOKE-[A-Za-z0-9-]+-\d{1,3}\b/g;
const RUNNER_NAME_PATTERN = /^smoke-.+\.(?:sh|js|mjs|cjs|ts)$/;
const IGNORED_DIRS = new Set(['.git', 'node_modules', 'dist', 'logos']);

export type SmokeCoverageDiagnosticCode =
  | 'smoke_runner_missing'
  | 'smoke_reporter_missing'
  | 'smoke_cases_uncovered'
  /** module-scoped-env-smoke：smoke.modules.<id> 未登记（警告，不影响门禁；spec/environments.md §14.5）。 */
  | 'smoke_module_unknown'
  /** module-scoped-phase-reports：配置的报告路径落在模块报告保留路径上，共用报告改写到默认路径（警告，§2.99.2）。 */
  | 'smoke_report_path_reserved'
  /** smoke-manual-acceptance：smoke 结果中出现人工 SMOKE 用例 ID（门禁 FAIL，功能规格 §2.107.2）。 */
  | 'manual_smoke_result_id';

export interface SmokeCoverageDiagnostic {
  code: SmokeCoverageDiagnosticCode;
  message: string;
  case_ids?: string[];
  command?: string | null;
  result_path?: string;
  runner_paths?: string[];
  /** smoke_module_unknown：未登记的模块 id。 */
  module?: string;
  /** smoke_report_path_reserved：落在保留路径上的配置项与原路径。 */
  config_key?: string;
  path?: string;
}

export interface SmokeCoverageCheck {
  result: 'PASS' | 'FAIL';
  changed_case_ids: string[];
  executed_case_ids: string[];
  uncovered_case_ids: string[];
  diagnostics: SmokeCoverageDiagnostic[];
  runners: string[];
  command: string | null;
  result_path: string;
}

export interface SmokeEnvFilter {
  targetEnv: string;
  environments?: EnvironmentDef[] | null;
}

export interface SmokeCaseEnvEntry {
  id: string;
  /** null 表示不限定环境（通用用例，对所有环境生效）；非空数组为该用例声明的目标环境词元。 */
  environments: string[] | null;
}

export interface SmokeCoverageOptions {
  slug?: string;
  /**
   * 版本上下文（module-scoped-env-smoke，spec/environments.md §14.5）：变更用例集合 C 为空——不读取活跃提案的
   * 变更用例，也不回退读取全局 guard。
   */
  versionContext?: boolean;
  command?: string | null;
  resultPath?: string;
  /** 按「目标环境」列筛选提案变更用例（smoke-filter-by-target-env，Team #38）；缺省或 null 不筛选。 */
  envFilter?: SmokeEnvFilter | null;
}

/**
 * 统一 smoke dispatcher 是项目级约定入口；显式配置优先，未配置但入口文件在场时
 * 使用确定性默认值。这样本地 config 未纳入版本控制时，verify/smoke 仍能识别已交付 runner。
 */
export function resolveSmokeCommand(root: string, configured?: string | null): string | null {
  if (typeof configured === 'string' && configured.trim()) return configured.trim();
  return existsSync(join(root, 'scripts', 'run-smoke.js')) ? 'node scripts/run-smoke.js' : null;
}

function uniqueSorted(values: Iterable<string>): string[] {
  return Array.from(new Set(values)).sort();
}

/**
 * smoke 规格首格读法（smoke-manual-acceptance，功能规格 §2.107.2）：首格为「裸 SMOKE ID（可带反引号）+ 可选
 * `[manual]` / `[manual/<平台>]`」。manual 标记语法与 UT/ST 同源（`MANUAL_MARKER_RE` 的源串）。
 */
const SMOKE_FIRST_CELL_RE = new RegExp(`^\`?(SMOKE-[A-Za-z0-9-]+-\\d{1,3})\`?(\\s*${MANUAL_MARKER_RE.source})?$`);

/** 解析 smoke 规格的首格：裸 SMOKE ID（可带反引号）+ 可选 manual 标记；不匹配返回 null。 */
export function parseSmokeFirstCell(cell: string): { id: string; manual: boolean } | null {
  const match = SMOKE_FIRST_CELL_RE.exec(cell.trim());
  return match ? { id: match[1], manual: match[2] !== undefined } : null;
}

/** 一份 smoke 规格的两份集合：自动用例与人工用例（均为裸 ID，去重升序）。 */
export interface SmokeIdSets {
  auto: string[];
  manual: string[];
}

const TARGET_ENV_WILDCARDS = new Set([
  '*', 'all', '全部', '所有', '所有环境', '不限', '通用', '-', '—', '无', 'none', 'n/a',
]);

function normalizeCellLabel(cell: string): string {
  return cell.trim().replace(/^\*\*|\*\*$/g, '').replace(/^`|`$/g, '').trim();
}

function splitMarkdownTableCells(line: string): string[] {
  const trimmed = line.trim();
  const inner = trimmed.startsWith('|') ? trimmed.slice(1) : trimmed;
  const body = inner.endsWith('|') ? inner.slice(0, -1) : inner;
  return body.split('|').map(c => c.trim());
}

function isSeparatorRow(cells: string[]): boolean {
  return cells.length > 0 && cells.every(c => /^:?-{2,}:?$/.test(c.replace(/\s+/g, '')));
}

function isTargetEnvHeader(cell: string): boolean {
  const label = normalizeCellLabel(cell);
  const lower = label.toLowerCase();
  return label === '目标环境' || lower === 'target environment' || lower === 'target_environment';
}

function isGenericIdHeader(cell: string): boolean {
  const label = normalizeCellLabel(cell);
  const lower = label.toLowerCase();
  return lower === 'id' || label === '用例 ID' || label === '用例ID' || lower === 'case id';
}

/** 解析目标环境列单元格：空值或通配词返回 null（对所有环境生效），否则返回去重词元数组。 */
export function parseTargetEnvCell(rawCell: string): string[] | null {
  const cleaned = normalizeCellLabel(rawCell);
  if (!cleaned) return null;
  if (TARGET_ENV_WILDCARDS.has(cleaned.toLowerCase())) return null;
  const parts = cleaned
    .split(/[,、，/]+/)
    .map(part => normalizeCellLabel(part))
    .filter(Boolean);
  if (parts.length === 0) return null;
  if (parts.some(part => TARGET_ENV_WILDCARDS.has(part.toLowerCase()))) return null;
  return Array.from(new Set(parts));
}

/**
 * 提取一份 smoke 规格中的自动用例及其「目标环境」列声明（smoke-filter-by-target-env，Team #38）。
 * - 离开表格（非 `|` 开头行）或进入不含「目标环境」列的新表头时重置列索引，避免跨表污染；
 * - 人工用例（`[manual]`）不进入自动集合；无表格用例行时退回全文正则扫描，所有退回 ID 视为通用用例（`environments: null`）。
 */
export function extractSmokeAutoEntriesFromContent(content: string): SmokeCaseEnvEntry[] {
  const autoMap = new Map<string, string[] | null>();
  const manualSet = new Set<string>();
  let envColIdx = -1;

  for (const line of content.split('\n')) {
    if (!line.trim().startsWith('|')) {
      envColIdx = -1;
      continue;
    }
    const cells = splitMarkdownTableCells(line);
    if (cells.length === 0 || isSeparatorRow(cells)) continue;

    const firstCell = cells[0] ?? '';
    const match = SMOKE_FIRST_CELL_RE.exec(firstCell);
    if (!match) {
      const targetIdx = cells.findIndex(isTargetEnvHeader);
      if (targetIdx >= 0) envColIdx = targetIdx;
      else if (isGenericIdHeader(firstCell)) envColIdx = -1;
      continue;
    }

    const id = match[1];
    if (match[2] !== undefined) {
      manualSet.add(id);
      continue;
    }
    const rowEnvs = envColIdx >= 0 ? parseTargetEnvCell(cells[envColIdx] ?? '') : null;
    if (!autoMap.has(id)) {
      autoMap.set(id, rowEnvs);
    } else {
      const prev = autoMap.get(id);
      if (prev === null || prev === undefined || rowEnvs === null) {
        autoMap.set(id, null);
      } else {
        autoMap.set(id, Array.from(new Set([...prev, ...rowEnvs])));
      }
    }
  }

  if (autoMap.size > 0 || manualSet.size > 0) {
    return Array.from(autoMap.entries())
      .filter(([id]) => !manualSet.has(id))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, environments]) => ({ id, environments }));
  }

  return uniqueSorted([...content.matchAll(SMOKE_ID_PATTERN)].map(match => match[0]))
    .map(id => ({ id, environments: null }));
}

/** 判定一条 smoke 用例的目标环境声明是否匹配当前目标环境（支持环境登记表 id / alias 归一化）。 */
export function smokeCaseMatchesEnv(
  caseEnvs: readonly string[] | null,
  filter?: SmokeEnvFilter | null,
): boolean {
  if (!filter || !filter.targetEnv.trim()) return true;
  if (caseEnvs === null) return true;
  const target = filter.targetEnv.trim();
  const targetLower = target.toLowerCase();
  const registry = filter.environments && filter.environments.length > 0 ? filter.environments : null;
  for (const token of caseEnvs) {
    if (registry) {
      const resolved = resolveEnvironment(registry, token);
      if (resolved.ok) {
        if (resolved.id === target) return true;
        continue;
      }
    }
    if (token.toLowerCase() === targetLower) return true;
  }
  return false;
}

/** 提取一份 smoke 规格中适用于当前目标环境的自动用例 ID（filter 缺省时返回全部自动用例）。 */
export function filterSmokeIdsByEnv(content: string, filter?: SmokeEnvFilter | null): string[] {
  return extractSmokeAutoEntriesFromContent(content)
    .filter(entry => smokeCaseMatchesEnv(entry.environments, filter))
    .map(entry => entry.id);
}

/**
 * 读取一份 smoke 规格中的自动 / 人工用例。带 manual 标记的行同样计为「表格用例行」——只要文件中有任一表格
 * 用例行（自动或人工），就不退回全文扫描（全文回退只在没有任何表格用例行时发生，且回退结果全部视为自动用例，
 * 与引入人工标记前逐字一致）。
 */
export function extractSmokeIdSetsFromContent(content: string): SmokeIdSets {
  const auto: string[] = [];
  const manual: string[] = [];
  for (const line of content.split('\n')) {
    if (!line.trim().startsWith('|')) continue;
    const firstCell = line.split('|')[1]?.trim() ?? '';
    const match = SMOKE_FIRST_CELL_RE.exec(firstCell);
    if (!match) continue;
    if (match[2] !== undefined) manual.push(match[1]);
    else auto.push(match[1]);
  }
  if (auto.length > 0 || manual.length > 0) {
    const manualSet = uniqueSorted(manual);
    // 同一 ID 同时出现裸行与人工行时按人工处理：人工用例不得进入自动集合（不要求 runner、不计 uncovered）。
    return { auto: uniqueSorted(auto).filter(id => !manualSet.includes(id)), manual: manualSet };
  }
  return { auto: uniqueSorted([...content.matchAll(SMOKE_ID_PATTERN)].map(match => match[0])), manual: [] };
}

/** 自动 smoke 用例（既有读法的消费方：defined / changed_case_ids / 模块用例范围）。人工用例不在其中。 */
export function extractSmokeIdsFromContent(content: string): string[] {
  return extractSmokeIdSetsFromContent(content).auto;
}

/**
 * 是否存在需要人参与的 UT/ST 用例（首格带 manual 标记）：用于判定「自动用例为零但存在人工用例」（§2.107.6）。
 * 只扫描非 smoke 目录下的 `*-test-cases.md`。
 */
export function hasManualUtStCases(root: string): boolean {
  const dir = join(root, 'logos', 'resources', 'test');
  if (!existsSync(dir)) return false;
  let files: string[];
  try {
    files = readdirSync(dir, { recursive: true }).map(f => String(f)).filter(f => f.endsWith('-test-cases.md'));
  } catch {
    return false;
  }
  for (const file of files) {
    let content: string;
    try { content = readFileSync(join(dir, file), 'utf-8'); } catch { continue; }
    for (const line of content.split('\n')) {
      const row = matchTableTestIdRow(line);
      if (row && row.manual && /^(?:UT|ST)-/.test(row.id)) return true;
    }
  }
  return false;
}

function readActiveChangeSlug(root: string): string | null {
  const guardPath = join(root, 'logos', '.openlogos-guard');
  if (!existsSync(guardPath)) return null;
  try {
    const guard = JSON.parse(readFileSync(guardPath, 'utf-8'));
    return typeof guard.activeChange === 'string' && guard.activeChange.trim()
      ? guard.activeChange.trim()
      : null;
  } catch {
    return null;
  }
}

/**
 * 提案用例清单读取的遍历（只用于 extractChangedSmokeIds 读取 deltas/test/smoke）：保持既有行为——跟随目录链接、
 * 不吞目录枚举错误，确保放在链接子目录里的新增用例不被漏读。项目根 runner 搜索改用 walkProjectFiles。
 */
function walkFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    let stat;
    try {
      stat = statSync(full);
    } catch {
      continue;
    }
    if (stat.isDirectory()) {
      if (!IGNORED_DIRS.has(entry)) out.push(...walkFiles(full));
      continue;
    }
    if (stat.isFile()) out.push(full);
  }
  return out;
}

export function extractChangedSmokeIds(
  root: string,
  slug?: string,
  envFilter?: SmokeEnvFilter | null,
): string[] {
  const activeSlug = slug ?? readActiveChangeSlug(root);
  if (!activeSlug) return [];

  const proposalDir = join(root, 'logos', 'changes', activeSlug);
  const deltaDirs = [
    join(proposalDir, 'deltas', 'test', 'smoke'),
  ];

  const ids: string[] = [];
  for (const dir of deltaDirs) {
    for (const file of walkFiles(dir).filter(f => f.endsWith('.md'))) {
      try {
        ids.push(...filterSmokeIdsByEnv(readFileSync(file, 'utf-8'), envFilter));
      } catch {
        // 忽略不可读 delta，后续 smoke/verify 会通过缺覆盖暴露问题。
      }
    }
  }

  return uniqueSorted(ids);
}

/** 项目根 runner 搜索使用的目录项（与 `Dirent` 同形，便于测试注入合成目录项）。 */
export type RunnerDirEntry = Pick<Dirent, 'name' | 'isDirectory' | 'isFile' | 'isSymbolicLink'>;

/** 项目根 runner 搜索的文件系统依赖；缺省为真实文件系统，测试可注入合成目录项。 */
export interface RunnerWalkDeps {
  /** 枚举目录项，不跟随链接（`readdirSync(dir, { withFileTypes: true })` 语义）。 */
  readDir(dir: string): RunnerDirEntry[];
  /** 跟随链接取目标类型，仅用于判断符号链接的目标是否为普通文件。 */
  statTarget(path: string): { isFile(): boolean };
}

const REAL_RUNNER_WALK_DEPS: RunnerWalkDeps = {
  readDir: dir => readdirSync(dir, { withFileTypes: true }),
  statTarget: path => statSync(path),
};

/**
 * 项目根 runner 搜索专用遍历（fix-smoke-runner-discovery-overflow，S19「runner 发现的遍历规则」）：
 * - 不进入目录符号链接；符号链接只在目标是普通文件时收为候选（悬空链接忽略）；
 * - 按目录名忽略 IGNORED_DIRS；
 * - 显式栈遍历、向同一数组逐项追加，不把子树结果展开成函数参数，结果数量不受参数个数上限约束；
 * - 读不了的目录跳过、继续遍历，不抛异常。
 * 提案用例读取（extractChangedSmokeIds）不适用本规则，仍用 walkFiles 保持既有行为。
 */
export function walkProjectFiles(root: string, deps: RunnerWalkDeps = REAL_RUNNER_WALK_DEPS): string[] {
  const out: string[] = [];
  const stack: string[] = [root];
  while (stack.length > 0) {
    const dir = stack.pop() as string;
    let entries: RunnerDirEntry[];
    try {
      entries = deps.readDir(dir);
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        try {
          if (deps.statTarget(full).isFile()) out.push(full);
        } catch {
          // 悬空链接或目标不可读：不作为候选。
        }
        continue;
      }
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) stack.push(full);
        continue;
      }
      if (entry.isFile()) out.push(full);
    }
  }
  return out;
}

export function discoverSmokeRunners(root: string, deps?: RunnerWalkDeps): string[] {
  const runners: string[] = [];
  for (const file of walkProjectFiles(root, deps)) {
    const rel = relative(root, file).replace(/\\/g, '/');
    const parts = rel.split('/');
    if (!parts.includes('scripts')) continue;
    if (!RUNNER_NAME_PATTERN.test(basename(file))) continue;
    runners.push(rel);
  }
  return uniqueSorted(runners);
}

function commandUsesDispatcher(command: string | null | undefined): boolean {
  if (!command) return false;
  return /(?:^|\s)(?:node\s+)?scripts\/run-smoke\.js(?:\s|$)/.test(command)
    || /(?:^|\s)(?:node\s+)?\.\/scripts\/run-smoke\.js(?:\s|$)/.test(command);
}

function commandReferencesRunner(command: string | null | undefined, runners: string[]): boolean {
  if (!command) return false;
  const normalized = command.replace(/\\/g, '/');
  if (commandUsesDispatcher(command)) return true;
  return runners.some(runner => {
    const base = basename(runner);
    return normalized.includes(runner) || normalized.includes(`scripts/${base}`) || normalized.includes(base);
  });
}

function readResultIds(root: string, resultPath: string): string[] {
  const full = join(root, resultPath);
  if (!existsSync(full)) return [];
  const ids: string[] = [];
  for (const line of readFileSync(full, 'utf-8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const obj = JSON.parse(trimmed);
      if (typeof obj.id === 'string' && typeof obj.status === 'string') ids.push(obj.id);
    } catch {
      // 仅跳过坏行；verify/smoke 的 JSONL 解析保持同样容错语义。
    }
  }
  return uniqueSorted(ids);
}

export function checkSmokeCoverage(root: string, options: SmokeCoverageOptions = {}): SmokeCoverageCheck {
  const resultPath = options.resultPath ?? 'logos/resources/verify/smoke-results.jsonl';
  const command = options.command ?? null;
  const changedCaseIds = options.versionContext ? [] : extractChangedSmokeIds(root, options.slug, options.envFilter);
  const executedCaseIds = readResultIds(root, resultPath);
  const executedSet = new Set(executedCaseIds);
  const uncoveredCaseIds = changedCaseIds.filter(id => !executedSet.has(id));
  const runners = discoverSmokeRunners(root);
  const diagnostics: SmokeCoverageDiagnostic[] = [];

  if (changedCaseIds.length > 0) {
    // 默认 dispatcher 只执行它能发现的 runner：一个也发现不到时同样不可达（S19「Gate 判定补充」）。
    const dispatcherWithoutRunner = commandUsesDispatcher(command) && runners.length === 0;
    const commandReachable = !dispatcherWithoutRunner && commandReferencesRunner(command, runners);
    if (!commandReachable) {
      diagnostics.push({
        code: 'smoke_runner_missing',
        message: dispatcherWithoutRunner
          ? '当前 smoke.command 为默认 dispatcher，但项目中未发现任何 smoke runner（目录链接内的脚本不计入）。'
          : command
            ? '当前 smoke.command 未能被静态确认会执行本提案新增 smoke runner。'
            : '当前提案新增了 smoke 用例，但未配置 smoke.command 执行 smoke runner。',
        case_ids: changedCaseIds,
        command,
        runner_paths: runners,
      });
    }

    if (runners.length > 0 && executedCaseIds.length === 0) {
      diagnostics.push({
        code: 'smoke_reporter_missing',
        message: `已发现 smoke runner，但 ${resultPath} 不存在、为空或没有有效 JSONL 记录。`,
        case_ids: changedCaseIds,
        result_path: resultPath,
        runner_paths: runners,
      });
    }

    if (uncoveredCaseIds.length > 0 && executedCaseIds.length > 0) {
      diagnostics.push({
        code: 'smoke_cases_uncovered',
        message: '本提案新增的 smoke 用例没有对应执行结果。',
        case_ids: uncoveredCaseIds,
        result_path: resultPath,
      });
    }
  }

  return {
    result: diagnostics.length === 0 ? 'PASS' : 'FAIL',
    changed_case_ids: changedCaseIds,
    executed_case_ids: executedCaseIds,
    uncovered_case_ids: uncoveredCaseIds,
    diagnostics,
    runners,
    command,
    result_path: resultPath,
  };
}
