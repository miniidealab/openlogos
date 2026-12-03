/**
 * layered-verification：提案级验收的三层集合与扩大规则（功能规格 §2.109.5～§2.109.8）。
 *
 * 只读计算，单一事实源：verify 与切片状态派生共用这一份结果，不各自再算受影响用例。
 *   P = C ∪ A ∪ MP
 *   - C  本提案用例：经校验的测试变更集中的 UT/ST；
 *   - A  受影响用例：受影响场景 AS（声明中的已识别场景 ∪ 本提案 delta 触及的场景 ∪ 被改动共享路径声明的覆盖场景）的全部自动化 UT/ST；
 *   - MP 主链路用例：全部测试用例文档主链路小节的并集。
 * 扩大规则只扩大不缩小：全量（第 1 级）或按模块（第 2 级）。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LayeredTier, NormalizedLayeredConfig } from './verify-config.js';
import {
  SHARED_VERIFY_CONFIG_PATHS, compareSharedVerifyConfig, globToRegExp, moduleIdsOf, resolveProposalChangedFiles, testFileModule,
  type GitRunner, type VerifyScopeData,
} from './verify-scope.js';
import { classifyRootRelativePath } from './impact-classify.js';
import { readStrictSkipSet } from './verify-skip-classification.js';
import { layeredDeltaTouchedScenarioIds, readAffectedDeclaration, scenarioIdOfFile, type AffectedDeclarationStatus } from './affected-scenarios.js';
import { readMainPathSet, type MainPathProblemCode } from './main-path.js';
import { MANUAL_MARKER_RE, TABLE_CELL_ID_RE } from './test-id.js';
import type { ReleaseDebt, ReleaseDebtReason } from './release-debt.js';

export type LayeredExpansionLevel = 'none' | 'module' | 'full';
export type LayeredExpansionCode =
  | 'no_active_change' | 'base_ref_unavailable' | 'shared_path_changed' | 'shared_change_declared'
  | 'declaration_missing' | 'declaration_invalid' | 'assessment_unknown' | 'scenario_unknown'
  | 'module_scope_unavailable';
export type LayeredScenarioSource = 'declared' | 'delta' | 'shared_path';

/**
 * 共享路径与验收配置改动的处理明细（功能规格 §2.114.2、§2.114.4、§2.114.7）。
 * 三个数组都为空、没有活跃提案或提案起点不可用时，`layers.shared_paths` 整个键不出现。
 */
export interface LayeredSharedPathsData {
  covered: Array<{ file: string; scenarios: string[] }>;
  uncovered: Array<{ file: string; kind: 'shared_path' | 'verify_config'; detail: string }>;
  unusable_declarations: Array<{ path: string; scenario: string; reason: 'scenario_not_found' | 'no_automated_cases' }>;
}

export interface LayeredIdSet { count: number; ids: string[] }

/** verify JSON `data.layers`（spec/cli-json-output.md「verify 分层验收与发布级验收」）。 */
export interface VerifyLayersData {
  /** layered-lite-tier（§2.118.9）：本次验收的档位与「只跑本提案用例」的生效值。 */
  tier: LayeredTier;
  proposal_only: boolean;
  changed: LayeredIdSet;
  affected: LayeredIdSet & { scenarios: Array<{ id: string; sources: LayeredScenarioSource[] }> };
  main_path: LayeredIdSet & {
    limit: number;
    problems: Array<{ file: string; id: string | null; code: MainPathProblemCode }>;
    flaky_ids: string[];
  };
  total: LayeredIdSet;
  execution: LayeredIdSet;
  declaration: { status: AffectedDeclarationStatus | 'none'; detail: string | null };
  /** `modules` 只在按模块、且分层口径的模块范围与 data.scope 自身结果不同时出现（§2.114.7）。 */
  expansion: { level: LayeredExpansionLevel; modules?: string[]; reasons: Array<{ code: LayeredExpansionCode; detail: string }> };
  /** 可选：本次共享路径与验收配置改动的处理明细（shared-path-declared-coverage）。 */
  shared_paths?: LayeredSharedPathsData;
  outside_result_count: number;
  /**
   * layered-lite-tier（§2.118.8）：全量回归提醒，由 verify 在最终门禁之后回填（含本次运行）；
   * 无法计算时为 null，原因见 `release_debt_reason`。
   */
  release_debt?: ReleaseDebt | null;
  release_debt_reason?: ReleaseDebtReason | null;
}

export interface LayeredPlan {
  /** 输出用数据；`execution`、`main_path.flaky_ids`、`outside_result_count` 由 verify 在执行后回填。 */
  layers: VerifyLayersData;
  /** 提案集合 P（字典序）。 */
  total: string[];
  /** P 是否小于全量（扩大级别不是 full）。 */
  narrowed: boolean;
  /**
   * 启用了按模块限定范围（或 --all）时，本次要执行命令组的模块（按模块登记顺序）；未启用时为 null。
   */
  commandModules: string[] | null;
  /**
   * 执行预跑命令之前的门禁原因（§2.109.10 第 1 条），按优先级取第一个：主链路小节结构错误 → 主链路超过上限 →
   * 提案集合为空（layered-lite-tier，§2.118.4：未扩大到全量且 P 为空，完整档与简易档都适用）；都没有时为 null。
   * 只跑本提案用例时不判定主链路两项（§2.118.3）。字段沿用原名，三种原因走同一个出口。
   */
  mainPathBlock: 'main_path_invalid' | 'main_path_over_limit' | 'layered_set_empty' | null;
  /**
   * layered-lite-tier（§2.118.2）：简易档下声明不可用、且没有因第 1 级扩大到全量时，本次没有按声明扩大范围——
   * 取声明状态，由 verify 输出警告 `layered_declaration_not_expanded`；其余情形为 null。
   */
  declarationNotExpanded: Exclude<AffectedDeclarationStatus, 'usable'> | null;
}

export interface LayeredPlanInput {
  root: string;
  config: NormalizedLayeredConfig;
  /** 全部不带 `[manual]` 的已定义用例（verify 的已定义集合全集）。 */
  definedIds: readonly string[];
  /** §2.96 的计算结果；未启用按模块限定范围时为 null。 */
  scope: VerifyScopeData | null;
  /** §2.96 的范围内用例集 S = D_M ∪ C；scope.mode 不是 module 时为 null。 */
  scopeInScope: ReadonlySet<string> | null;
  /**
   * 分层口径的模块范围（§2.114.6）及其范围内用例集；与 §2.96 自身结果相同（或未启用）时省略，第 2 级取 scope / scopeInScope。
   */
  layeredScope?: VerifyScopeData | null;
  layeredScopeInScope?: ReadonlySet<string> | null;
  git?: GitRunner;
}

const TEST_CASES_DIR = 'logos/resources/test';
const AUTOMATED_RE = /^(UT|ST)-/;

interface TestDoc { file: string; scenario: string | null; module: string | null; ids: string[] }

/** 测试用例文档索引：每个文档的场景编号、所属模块与其中的自动化 UT/ST（限已定义集合内）。 */
function indexTestDocs(root: string, defined: ReadonlySet<string>, moduleIds: string[]): TestDoc[] {
  const dir = join(root, TEST_CASES_DIR);
  if (!existsSync(dir)) return [];
  let files: string[];
  try {
    files = readdirSync(dir, { recursive: true }).map(f => String(f).split('\\').join('/')).filter(f => f.endsWith('-test-cases.md')).sort();
  } catch {
    return [];
  }
  const docs: TestDoc[] = [];
  for (const file of files) {
    let content: string;
    try { content = readFileSync(join(dir, file), 'utf-8'); } catch { continue; }
    const ids = new Set<string>();
    for (const line of content.split('\n')) {
      if (!line.trim().startsWith('|')) continue;
      const firstCell = (line.split('|').map(cell => cell.trim())[1]) ?? '';
      if (!TABLE_CELL_ID_RE.test(firstCell)) continue;
      const id = firstCell.replace(MANUAL_MARKER_RE, '').replace(/\s+/g, ' ').trim();
      if (AUTOMATED_RE.test(id) && defined.has(id)) ids.add(id);
    }
    docs.push({ file, scenario: scenarioIdOfFile(file), module: testFileModule(file, moduleIds), ids: Array.from(ids) });
  }
  return docs;
}

const idSet = (ids: Iterable<string>): LayeredIdSet => {
  const sorted = Array.from(new Set(ids)).sort();
  return { count: sorted.length, ids: sorted };
};

/** 计算分层验收的三层集合、扩大级别与本次命令组（只读）。 */
export function computeLayeredPlan(input: LayeredPlanInput): LayeredPlan {
  const { root, config, scope, scopeInScope } = input;
  const defined = new Set(input.definedIds);
  const moduleIds = moduleIdsOf(root);
  const docs = indexTestDocs(root, defined, moduleIds);
  const reasons: Array<{ code: LayeredExpansionCode; detail: string }> = [];

  // —— 主链路 MP（没有活跃提案时照常读取与检查）
  const mainPathRead = readMainPathSet(root);
  const mainPathIds = mainPathRead.ids.filter(id => defined.has(id));
  const problems = mainPathRead.problems.map(p => ({ file: p.file, id: p.id, code: p.code }));

  // —— 第 1 级：全量（只剩没有活跃提案、提案起点不可用、提案声明要求全量三类）
  const sharedDetail: LayeredSharedPathsData = { covered: [], uncovered: [], unusable_declarations: [] };
  const sharedScenarioIds = new Set<string>();
  const byScenarioNumber = (a: string, b: string) => Number(a.slice(1)) - Number(b.slice(1)) || a.localeCompare(b);
  const base = resolveProposalChangedFiles(root, input.git);
  const hasProposal = base.ok || base.code !== 'no_active_change';
  if (!hasProposal) reasons.push({ code: 'no_active_change', detail: '没有活跃提案' });
  else if (!base.ok) reasons.push({ code: 'base_ref_unavailable', detail: `${base.code}：${base.detail}` });
  else {
    // 共享路径与验收配置改动不再扩大到全量（§2.114.2、§2.114.4）：逐个改动文件判断有没有覆盖。
    const entries = config.sharedPathEntries.map(entry => ({ ...entry, re: globToRegExp(entry.path) }));
    const unusableSeen = new Set<string>();
    const scenarioState = (id: string): 'ok' | 'scenario_not_found' | 'no_automated_cases' => {
      const owned = docs.filter(doc => doc.scenario === id);
      if (owned.length === 0) return 'scenario_not_found';
      return owned.some(doc => doc.ids.length > 0) ? 'ok' : 'no_automated_cases';
    };
    for (const file of base.files) {
      if (classifyRootRelativePath(file) === 'lifecycle') continue;
      const matched = entries.filter(entry => entry.re.test(file));
      if (matched.length === 0) {
        // 没有被 shared_paths 匹配的两份共享验收配置文件按字段判断（§2.96.3.1）：相关变化或无法判断只记为没有覆盖
        if (!SHARED_VERIFY_CONFIG_PATHS.includes(file)) continue;
        const verdict = compareSharedVerifyConfig(root, base.baseRef, file, input.git);
        if (verdict.kind === 'related') sharedDetail.uncovered.push({ file, kind: 'verify_config', detail: verdict.detail });
        continue;
      }
      const good = new Set<string>();
      for (const entry of matched) {
        for (const scenario of entry.coveredBy) {
          const state = scenarioState(scenario);
          if (state === 'ok') { good.add(scenario); continue; }
          const key = `${entry.path}\u0000${scenario}`;
          if (unusableSeen.has(key)) continue;
          unusableSeen.add(key);
          sharedDetail.unusable_declarations.push({ path: entry.path, scenario, reason: state });
        }
      }
      if (good.size > 0) {
        const list = Array.from(good).sort(byScenarioNumber);
        sharedDetail.covered.push({ file, scenarios: list });
        for (const scenario of list) sharedScenarioIds.add(scenario);
      } else sharedDetail.uncovered.push({ file, kind: 'shared_path', detail: file });
    }
    const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
    sharedDetail.covered.sort((a, b) => byText(a.file, b.file));
    sharedDetail.uncovered.sort((a, b) => byText(a.file, b.file));
    sharedDetail.unusable_declarations.sort((a, b) => byText(a.path, b.path) || byText(a.scenario, b.scenario));
  }

  // —— 声明、受影响场景 AS、本提案用例 C
  const proposalDir = hasProposal ? base.proposalDir : null;
  const declaration = proposalDir ? readAffectedDeclaration(root, proposalDir) : null;
  const sources = new Map<string, Set<LayeredScenarioSource>>();
  const addSource = (id: string, source: LayeredScenarioSource) => {
    if (!sources.has(id)) sources.set(id, new Set());
    sources.get(id)!.add(source);
  };
  for (const item of declaration?.recognized ?? []) addSource(item.id, 'declared');
  // 测试变更集只读取一次：既决定本提案用例 C，也决定测试用例文档的 delta 触及按内容还是按文件名判断（§2.109.5）
  const strictSet = hasProposal ? readStrictSkipSet(root) : null;
  for (const id of proposalDir ? layeredDeltaTouchedScenarioIds(root, proposalDir, strictSet?.state ?? 'unmerged') : []) addSource(id, 'delta');
  // 被改动的共享路径声明的、接得住的覆盖场景（§2.114.3）
  for (const id of sharedScenarioIds) addSource(id, 'shared_path');
  const scenarios = Array.from(sources.keys())
    .sort(byScenarioNumber)
    .map(id => ({ id, sources: (['declared', 'delta', 'shared_path'] as const).filter(s => sources.get(id)!.has(s)) }));
  const scenarioCases = docs.filter(doc => doc.scenario !== null && sources.has(doc.scenario)).flatMap(doc => doc.ids);

  const changedIds = strictSet ? Array.from(strictSet.ids).filter(id => defined.has(id)) : [];

  if (declaration?.sharedChange) reasons.push({ code: 'shared_change_declared', detail: '提案声明 shared_change: true' });
  const fullByLevelOne = reasons.length > 0;

  // —— 第 2 级：按模块。只在完整档生效；简易档下声明不可用不扩大、不记录这四个原因代码（§2.109.7、§2.118.2），
  // 声明状态与 detail 照常给出，改由 verify 以警告说明。
  const lite = config.tier === 'lite';
  let declarationDetail: string | null = null;
  let moduleLevel = false;
  let declarationNotExpanded: LayeredPlan['declarationNotExpanded'] = null;
  if (declaration && declaration.status !== 'usable') {
    let reason: { code: LayeredExpansionCode; detail: string };
    if (declaration.status === 'missing') {
      reason = { code: 'declaration_missing', detail: '提案没有「受影响场景」段' };
    } else if (declaration.status === 'invalid') {
      declarationDetail = declaration.problems.join('；');
      reason = { code: 'declaration_invalid', detail: declarationDetail };
    } else if (declaration.status === 'unknown') {
      reason = { code: 'assessment_unknown', detail: '提案声明 assessment: unknown' };
    } else {
      declarationDetail = `不存在的场景：${declaration.unknownScenarioIds.join('、')}`;
      reason = { code: 'scenario_unknown', detail: declarationDetail };
    }
    if (lite) {
      if (!fullByLevelOne) declarationNotExpanded = declaration.status;
    } else {
      moduleLevel = true;
      reasons.push(reason);
    }
  }
  // 第 2 级取分层口径的模块范围（§2.114.6）：验收配置变化与命中共享路径的未归属文件不再使它回落
  const levelScope = input.layeredScope !== undefined ? input.layeredScope : scope;
  const levelInScope = input.layeredScope !== undefined ? (input.layeredScopeInScope ?? null) : scopeInScope;
  const moduleScopeUsable = levelScope !== null && levelScope.mode === 'module' && levelInScope !== null;
  let level: LayeredExpansionLevel = 'none';
  if (fullByLevelOne) level = 'full';
  else if (moduleLevel) {
    if (moduleScopeUsable) level = 'module';
    else {
      level = 'full';
      reasons.push({
        code: 'module_scope_unavailable',
        detail: levelScope === null ? '按模块限定范围未启用' : `按模块限定范围为 ${levelScope.mode}${levelScope.fallback_reason ? `（${levelScope.fallback_reason.code}）` : ''}`,
      });
    }
  }

  // —— 集合
  let affectedIds: string[];
  let totalIds: string[];
  if (level === 'full') {
    affectedIds = [...input.definedIds];
    totalIds = [...input.definedIds];
  } else {
    affectedIds = level === 'module'
      ? [...input.definedIds.filter(id => levelInScope!.has(id) && AUTOMATED_RE.test(id)), ...scenarioCases]
      : scenarioCases;
    // 只跑本提案用例（§2.118.3）：P = C；A 与 MP 照常算出并输出，但不并入 P、不执行
    totalIds = config.proposalOnly ? [...changedIds] : [...changedIds, ...affectedIds, ...mainPathIds];
  }
  const total = idSet(totalIds);

  // —— 命令组（§2.109.8）：只在启用了按模块限定范围或 --all 时区分
  let commandModules: string[] | null = null;
  if (scope !== null) {
    if (level === 'full' || scope.mode === 'all') commandModules = [...moduleIds];
    else {
      const wanted = new Set<string>(level === 'module' ? levelScope!.modules : []);
      let global = false;
      const totalSet = new Set(total.ids);
      const mainPathSet = new Set(mainPathIds);
      for (const doc of docs) {
        // none：P 中用例所属模块；module：范围 M 之外只再取 MP 与 AS 中用例所属模块
        const relevant = level === 'none'
          ? doc.ids.some(id => totalSet.has(id))
          : doc.ids.some(id => mainPathSet.has(id)) || (doc.scenario !== null && sources.has(doc.scenario) && doc.ids.length > 0);
        if (!relevant) continue;
        if (doc.module === null) global = true;
        else wanted.add(doc.module);
      }
      commandModules = global ? [...moduleIds] : moduleIds.filter(id => wanted.has(id));
    }
  }

  // 只跑本提案用例时不做主链路判定（§2.118.3）：问题仍列在 layers.main_path.problems
  const mainPathOnly = config.proposalOnly ? null
    : problems.length > 0 ? 'main_path_invalid' as const
      : mainPathIds.length > config.mainPathMax ? 'main_path_over_limit' as const : null;
  // 集合为空（§2.118.4）：按提案集合 P 判定（不按 checkpoint 的执行集合）；扩大到全量时不适用
  const mainPathBlock = mainPathOnly ?? (level !== 'full' && total.count === 0 ? 'layered_set_empty' as const : null);

  return {
    layers: {
      tier: config.tier,
      proposal_only: config.proposalOnly,
      changed: idSet(changedIds),
      affected: { ...idSet(affectedIds), scenarios },
      main_path: { ...idSet(mainPathIds), limit: config.mainPathMax, problems, flaky_ids: [] },
      total,
      execution: { count: total.count, ids: [...total.ids] },
      declaration: { status: declaration ? declaration.status : 'none', detail: declarationDetail },
      expansion: {
        level,
        ...(level === 'module' && levelScope && (scope?.mode !== 'module' || scope.modules.join('\u0000') !== levelScope.modules.join('\u0000'))
          ? { modules: [...levelScope.modules] } : {}),
        reasons,
      },
      ...(sharedDetail.covered.length + sharedDetail.uncovered.length + sharedDetail.unusable_declarations.length > 0 ? { shared_paths: sharedDetail } : {}),
      outside_result_count: 0,
    },
    total: total.ids,
    narrowed: level !== 'full',
    commandModules,
    mainPathBlock,
    declarationNotExpanded,
  };
}

export const LAYERED_LEVEL_LABEL = '提案级（分层）/ proposal (layered)';
export const LAYERED_LITE_LEVEL_LABEL = '提案级（简易）/ proposal (lite)';
/** 验收报告「级别 / Level」的取值（§2.118.9）：完整档不变，简易档为「提案级（简易）」。 */
export const layeredLevelLabel = (layers: Pick<VerifyLayersData, 'tier'>): string =>
  (layers.tier === 'lite' ? LAYERED_LITE_LEVEL_LABEL : LAYERED_LEVEL_LABEL);
export const LAYERED_NOT_RELEASE_NOTE = '提案级通过不等于可以发布；发布前须有该提交的发布级全量结论 / A proposal-level pass does not mean the product can be released; a release-level full run for this commit is required before release';

/** 验收报告「验收范围 / Verification Scope」小节（§2.109.13）；不含命令输出。 */
export function renderLayeredScopeSection(layers: VerifyLayersData, gateReason: string | null): string {
  const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
  let md = '## 验收范围 / Verification Scope\n\n';
  md += '| 层 / Layer | 用例数 / Cases |\n|---|---|\n';
  md += `| 本提案用例 / Changed | ${layers.changed.count} |\n`;
  md += `| 受影响用例 / Affected | ${layers.affected.count} |\n`;
  md += `| 主链路用例 / Main path | ${layers.main_path.count}（上限 / limit ${layers.main_path.limit}） |\n`;
  md += `| 合计（提案集合）/ Total | ${layers.total.count} |\n`;
  md += `| 本次执行集合 / Execution | ${layers.execution.count} |\n\n`;
  const scenarios = layers.affected.scenarios.map(s => `${s.id}（${s.sources.join('、')}）`).join('、');
  // layered-lite-tier（§2.118.9）：档位与「只跑本提案用例」只在简易档下写出——完整档的报告正文不变
  if (layers.tier === 'lite') {
    md += `- 档位 / Tier：简易档 / lite\n`;
    // 配置、提案集合的扩大级别与本次执行范围分别说明（评审 code-r1 F5、code-r2 F5）：配置值照实写出；
    // 提案集合扩大到全量、且本次执行集合就是整个提案集合时，才说全部用例都已执行；
    // 切片 checkpoint 的执行集合小于提案集合时，按本次执行集合的清单说明本轮范围。
    const executedAll = layers.execution.count >= layers.total.count;
    const proposalOnlyNote = !layers.proposal_only ? '否 / no'
      : layers.expansion.level !== 'full'
        ? '是 / yes（受影响用例与主链路用例未执行 / affected and main-path cases were not run）'
        : executedAll
          ? '是 / yes（本次已扩大到全量，全部用例都已执行 / expanded to full this time: every case was run）'
          : `是 / yes（提案集合已扩大到全量；本次只执行其中 ${layers.execution.count} 条：${layers.execution.ids.join('、') || '无 / none'}，其余用例本次未执行 / the proposal set was expanded to full, but only the listed cases were run this time）`;
    md += `- 只跑本提案用例 / Proposal cases only：${proposalOnlyNote}\n`;
  }
  md += `- 受影响场景 / Affected scenarios：${scenarios || '无 / none'}\n`;
  md += `- 声明状态 / Declaration：\`${layers.declaration.status}\`${layers.declaration.detail ? ` — ${cell(layers.declaration.detail)}` : ''}\n`;
  if (layers.tier === 'lite' && layers.declaration.status !== 'usable' && layers.declaration.status !== 'none' && layers.expansion.level === 'none') {
    md += '  - 简易档：声明不可用，本次没有按它扩大范围，只按本提案用例、已识别场景与 delta 触及场景验收 / lite tier: the declaration is unusable and the scope was not widened\n';
  }
  md += `- 扩大级别 / Expansion：\`${layers.expansion.level}\`\n`;
  for (const reason of layers.expansion.reasons) md += `  - \`${reason.code}\`：${cell(reason.detail)}\n`;
  md += `- 集合外结果行数 / Results outside the set：${layers.outside_result_count}\n\n`;
  if (layers.shared_paths) {
    const sp = layers.shared_paths;
    md += '### 共享路径改动 / Shared Path Changes\n\n';
    for (const item of sp.covered) md += `- 有覆盖 / covered：\`${cell(item.file)}\` → ${item.scenarios.join('、')}\n`;
    if (sp.uncovered.length > 0) {
      md += '- 没有被针对性验证，由发布级验收覆盖 / not specifically verified; covered by the release-level run：\n';
      for (const item of sp.uncovered) md += `  - \`${cell(item.file)}\`（\`${item.kind}\`）${item.detail !== item.file ? `：${cell(item.detail)}` : ''}\n`;
    }
    for (const item of sp.unusable_declarations) md += `- 不可用的覆盖声明 / unusable declaration：\`${cell(item.path)}\` → ${item.scenario}（\`${item.reason}\`）\n`;
    md += '\n';
  }
  if (gateReason === 'main_path_invalid') {
    md += '### 主链路小节结构错误 / Main Path Section Invalid\n\n- Reason: `main_path_invalid`；本次未执行任何预跑命令 / no pre-run command was executed\n';
    for (const p of layers.main_path.problems) md += `- ${p.file}：\`${p.code}\`${p.id ? `（${p.id}）` : ''}\n`;
    md += '\n';
  } else if (gateReason === 'layered_set_empty') {
    md += '### 验收集合为空 / Verification Set Empty\n\n- Reason: `layered_set_empty`；本次未执行任何预跑命令 / no pre-run command was executed\n';
    md += `- 本提案用例 / Changed：${layers.changed.count}；受影响用例 / Affected：${layers.affected.count}${layers.proposal_only ? '（未并入 / not included）' : ''}；主链路用例 / Main path：${layers.main_path.count}${layers.proposal_only ? '（未并入 / not included）' : ''}\n`;
    md += '- 没有任何用例会验收这次改动。补救办法 / How to fix：\n';
    md += '  - 为本次改动补充或修改测试用例（经规格 delta）/ add or modify test cases for this change (through a spec delta)；\n';
    md += '  - 或在提案「受影响场景」段声明受波及的场景 / or declare the affected scenarios in the proposal\'s "Affected Scenarios" section；\n';
    md += '  - 确实要执行全部用例时声明 `shared_change: true` / declare `shared_change: true` to run every case.\n\n';
  } else if (gateReason === 'main_path_over_limit') {
    md += '### 主链路超过上限 / Main Path Over Limit\n\n- Reason: `main_path_over_limit`；本次未执行任何预跑命令 / no pre-run command was executed\n';
    md += `- 上限 / limit：${layers.main_path.limit}；实际 / actual：${layers.main_path.count}\n\n`;
  } else if (layers.main_path.problems.length > 0 || layers.main_path.count > layers.main_path.limit) {
    md += '### 主链路约束 / Main Path Constraints\n\n';
    for (const p of layers.main_path.problems) md += `- ${p.file}：\`${p.code}\`${p.id ? `（${p.id}）` : ''}\n`;
    if (layers.main_path.count > layers.main_path.limit) md += `- 上限 / limit：${layers.main_path.limit}；实际 / actual：${layers.main_path.count}\n`;
    md += '\n';
  }
  if (layers.main_path.flaky_ids.length > 0) {
    md += '### 主链路用例偶发 / Flaky Main Path Cases\n\n';
    md += `- \`main_path_flaky\`：${layers.main_path.flaky_ids.join('、')}\n`;
    md += '- 主链路用例不得依赖复跑通过：修复该用例，或把它移出主链路 / main path cases must not rely on reruns: fix the case or remove it from the main path\n\n';
  }
  md += `> ${LAYERED_NOT_RELEASE_NOTE}\n\n`;
  // layered-lite-tier（§2.118.8）：全量回归提醒（verify 已回填时才写）
  if (layers.release_debt !== undefined) {
    md += '## 全量回归提醒 / Full Regression Reminder\n\n';
    for (const line of releaseDebtReportLines(layers)) md += `- ${line}\n`;
    md += '- 全量回归用 `openlogos verify --release`；本提醒不改变门禁结论 / run `openlogos verify --release` for full regression; this reminder does not change the gate\n\n';
  }
  return md;
}

/** 验收报告中全量回归提醒的各行（双语，不依赖 locale；§2.118.8）。 */
function releaseDebtReportLines(layers: VerifyLayersData): string[] {
  const debt = layers.release_debt;
  if (!debt) return [`无法计算 / unavailable：\`${layers.release_debt_reason ?? 'ancestry_unavailable'}\``];
  const lines: string[] = [];
  lines.push(`代码线 / code line：\`${debt.head.slice(0, 7)}\`；平台 / platform：\`${debt.platform}\``);
  lines.push(debt.release_commit
    ? `依据的发布级提交 / release-level basis：\`${debt.release_commit.slice(0, 7)}\`（${debt.release_run_id ?? ''}）`
    : '当前代码线在本平台尚无发布级通过记录 / no release-level pass on this code line for this platform yet');
  lines.push(debt.count > 0
    ? `尚未被发布级验收覆盖的提案 / proposals not yet covered：${debt.count} — ${debt.slugs.join('、')}`
    : '当前代码线上的提案都已被发布级验收覆盖 / every proposal on this code line is covered by a release-level pass');
  if (debt.unconfirmed.length > 0) lines.push(`其中无法确认当时业务工作区是否干净 / working tree state unconfirmed：${debt.unconfirmed.join('、')}`);
  if (debt.unattributed.length > 0) lines.push(`验收提交不在当前代码线上 / not on this code line：${debt.unattributed.join('、')}`);
  return lines;
}
