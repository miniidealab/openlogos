/**
 * S35 change-lint —— 提案计划产物左移硬检查的共享判据层（change-lint-shift-left）。
 *
 * 定位：`openlogos change-lint` 是既有共享判据函数的**打包调用层**（架构 §二十三）。
 * 不变量：严禁第二份判据——L1/L2/L3/L5 直接复用 proposal-lifecycle.ts 的既有导出；
 * L4（validateMarkdownDelta，fence-aware）在本文件单点实现并由 merge.ts 打包调用；
 * L6 与路径枚举归共享分类器 delta-classify.ts（merge 的 scanDeltas 为其投影）；
 * L7 复用 check-ui-prototype 的纯 evaluator。
 * 只读：本文件所有函数不写任何项目文件 / marker / 哈希清单。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { parseAcceptanceCriteria, describeAcceptanceProblem } from './acceptance-criteria.js';
import { parseAffectedDeclaration, knownScenarioIds, layeredDeltaTouchedScenarioIds, lintMergedDeltaTouchedScenarioIds, scenarioIdOfFile } from './affected-scenarios.js';
import { readMainPathSet, readMainPathLimit } from './main-path.js';
import { join } from 'node:path';
import {
  parseTaskSections,
  isCodeRequiredForProposal,
  resolveProposalDeploymentDecision,
  evaluateDeploymentPlanCoverage,
  describeUnresolvedDeploymentPlanReference,
  DeploymentPlanUnreadableError,
  DEPLOYMENT_PLAN_MISSING_MESSAGE,
  DEPLOYMENT_PLAN_MISSING_FIX_HINT,
  DEPLOYMENT_PLAN_REFERENCE_UNRESOLVED_FIX_HINT,
  evaluateTestIdEvidence,
  extractStructuredTestIds,
  extractTaskSectionItems,
  hasSpecCompleteMarker,
  getProposalStepReason,
  TEST_ID_HEADER_RE,
  isAcceptedTestId,
} from './proposal-lifecycle.js';
import { stripFirstCellManualMarker } from './test-id.js';
import { SPEC_MERGED_MARKER } from './proposal-markers.js';
import {
  enumerateTestDefinitionTables, findDuplicateHeaderCells,
  rowColumnsMatchHeader, testDefinitionRowId,
} from './test-table-shape.js';
import {
  authorityScan, scanHeadingRecords, stripInlineCode, isTableDelimiterRow, tableRowCells,
  type ScannedHeading,
} from './markdown-scan.js';
import {
  DELTA_TO_RESOURCE, classifyProposalDeltas, DeltaScanUnreadableError,
  type DeltaEntryClassification, type MergeDisposition, type LintValidity,
} from './delta-classify.js';
import { analyzeUiDeclarationStructure, isGuiProductType } from './ui-first.js';
import { readProjectYaml } from './project-yaml.js';
import { evaluateUiPrototype } from '../commands/check-ui-prototype.js';
import {
  canonicalTargetFromDeltaPath, classifyCanonicalTargetCategory, classifyDeltaRoute,
  type DeltaRoute,
} from './canonical-target.js';
import { expectedMarkerFor, firstLineOf } from './whole-file-marker.js';
import {
  decodeUtf8Strict, nonMarkdownMarkerForm, validateAndStripNonMarkdownDelta,
  type NonMarkdownDeltaResult, type SqlValidationDegradation,
} from './non-markdown-delta.js';
import {
  BaselineCommitInProgressError,
  listBaselineSeedModuleIds,
  withRecoveredReadLocks,
} from './baseline-seed-txn.js';
import {
  AFTER_STATE_LINE_NOTE, buildTestChangeSet, inheritedAmbiguousRowKeys, isInheritedAmbiguousRow,
  readTestChangeSet, TestChangeSetBuildError,
  type TestChangeSetInputTarget, type TestChangeSetReadResult,
} from './test-change-set.js';
import { deriveSliceVerificationState } from './test-slice-manifest.js';
import { evaluatePlanPackage } from './plan-package.js';
import { type PlanPackageEvaluation, type ChangeTypeLevel, resolveProposalChangeType } from './plan-package-contract.js';
import {
  buildRenameMaps,
  composeOpenLogosMarkdown,
  evaluateSectionDeltaL4,
  mapAnchorText,
  parseDeltaBlocks,
  parseMarkdownHeadings,
  resolveSectionAnchor,
} from './markdown-section-authority.js';
import { ADDED_ANCHOR_FIX_HINT } from './added-anchor-outcome.js';
import { resolvePendingAmendContext } from './merge-baseline.js';
import {
  CONSTRAINT_SECTION_TITLE, KNOWLEDGE_DIR, KNOWLEDGE_SOURCE_DIR, SCENARIO_DIR, buildKnowledgeView, candidateMarkdownAfter, extractConstraintReferences,
  findDuplicateIds, hasConstraintSection, isCanonicalKnowledgePath, parseKnowledgeEntry, readKnowledgeDir, resolveKnowledgeReference,
  KNOWLEDGE_TAGS_FILE, applyTagCriterion, parseTagTable, readTagStateFacts, resolveTagState, tagsOutsideTable,
} from './knowledge-view.js';
import { KNOWLEDGE_TXN_DIR, incompleteMessage, withKnowledgeReadLock } from './knowledge-lock.js';

// 单一事实源转发：分类器与类别映射归 delta-classify.ts；既有消费方（merge/tests）从本模块继续可见。
export { DELTA_TO_RESOURCE, classifyProposalDeltas, DeltaScanUnreadableError };
export type { DeltaEntryClassification, MergeDisposition, LintValidity };

/** 整文件新建封装的 op 与后缀取自协议单点（whole-file-marker），提示文案不复述字面量（UT-S39-85）。 */
const CREATE_MARKER = expectedMarkerFor('CREATE');

/**
 * `delta_heading_too_deep` 的修复提示（功能规格 §2.129.4）：说明重定位规则与层级跨度上限，并给出照着改就能通过的改法。
 * 「整体上提」无效必须点明——上提多少级，最浅标题就被补回多少级，跨度不变。
 */
export const DELTA_HEADING_TOO_DEEP_FIX_HINT =
  '正文最浅标题不深于段标题下一级时，正文标题整体下沉到段标题下一级（顶层 ADDED 段为 H3），其余保持相对层级，最深 H6；'
  + '因此正文从最浅到最深的标题最多相差「6 − 段标题级别 − 1」级，顶层 ADDED 段最多相差 3 级。'
  + '改法：保留最浅标题的级别，只把过深的小节上提，缩小层级跨度（整体上提无效，最浅标题会被补回同样的级数）；'
  + '或把过深的标题改成加粗段落标题；段标题已是 H6 时，正文标题改为普通段落或加粗文字（H6 章节下也不能新增子章节）；'
  + `新建整篇文档可改用 Markdown 整文件封装（首行 \`## ${CREATE_MARKER.op} — <目标路径>${CREATE_MARKER.suffix}\`），正文标题原样落盘。`;

// ── violation code 闭合注册表（55 码，spec/cli-json-output.md §3.15 为契约唯一枚举源）──

export const CHANGE_LINT_VIOLATION_CODES = [
  // L0 Plan Package 统一完成合同
  'proposal_required_section_missing',
  'proposal_required_section_duplicate',
  'proposal_required_section_empty',
  'proposal_placeholder_remaining',
  'proposal_change_type_invalid',
  'proposal_deployment_fields_invalid',
  'tasks_template_remaining',
  'tasks_code_entry_before_spec_complete',
  'tasks_code_section_missing',
  'tasks_deployment_conflict',
  // §2.90.4（deploy-plan-gate-release-0-15-19）：部署方案覆盖的 Plan Package 投影
  'proposal_deployment_plan_reference_unresolved',
  'tasks_deployment_plan_missing',
  // L1–L6（8 码）
  'tasks_sections_unparsable',
  'tasks_code_header_missing',
  'code_change_requires_real_test_ids',
  'delta_missing_section_marker',
  'delta_template_skeleton',
  // §2.82.2（fix-table-test-id-manual-marker）：delta 测试规格 ID 表首格可提取性前移检查（L4 族）
  'delta_test_table_id_unextractable',
  // §2.84.2（fix-merge-preflight-parity-and-bare-throw）：行级 / 表级形态判据前移（L4 族）。
  // 二者合起来覆盖后态 `test-change-set-ambiguous-table` 的全部触发形态。
  'delta_test_table_column_mismatch',
  'delta_test_table_duplicate_header',
  // §2.85（lint-modified-sibling-section-collision）：后态 `test-change-set-duplicate-id` 判据同源前移（L4 族）。
  // lint 侧对触及的 test 目标集合以同一合成器求后态、调用同一 buildTestChangeSet，其结论即违规。
  'delta_test_id_duplicate',
  'deployment_decision_conflict',
  // §2.90.3（deploy-plan-gate-release-0-15-19）：L5 部署方案覆盖
  'deployment_plan_missing',
  'deployment_plan_reference_unresolved',
  'delta_path_invalid',
  // L7 既有 checker 13 码
  'design_system_mode_invalid',
  'no_pages_declared',
  'prototype_path_traversal',
  'prototype_basename_invalid',
  'prototype_basename_duplicate',
  'prototype_missing',
  'prototype_extra',
  'prototype_empty',
  'design_system_missing',
  'design_system_invalid',
  'design_system_empty',
  'fallback_reason_missing',
  'fallback_token_forged',
  // L7 新增结构 3 码
  'ui_declaration_missing',
  'ui_declaration_unparsable',
  'ui_impact_not_boolean',
  // L8 S37 守恒 3 码（merge-conservation-archive-audit）
  'delta_implicit_id_removal',
  'delta_removed_unknown_id',
  'delta_section_anchor_unresolvable',
  'non_markdown_delta_invalid',
  // L9 下游阻塞理由预检（§2.79）——码即 ProposalBlockReason 本身，identity 不被折叠。
  // `code_change_requires_real_test_ids`（L3 已覆盖）与 `test-slice-manifest-stale`
  // （降级为 warning，同 §2.68.4）不在此列。
  'test-slice-manifest-missing',
  'test-slice-manifest-invalid',
  'test-slice-manifest-unsupported',
  'test-slice-assignment-ambiguous',
  'slice-task-state-inconsistent',
  // L10 企业知识（S45 enterprise-knowledge-base，功能规格 §2.102.10；不带 flow_reason）
  'knowledge_entry_invalid',
  'knowledge_reference_unknown',
  'knowledge_id_duplicate',
  'knowledge_removal_forbidden',
  'knowledge_retired_id_mutated',
  // L10 增量（knowledge-direct-intake，功能规格 §2.103.11）
  'knowledge_tag_unknown',
  'knowledge_tags_missing',
  'knowledge_apply_incomplete',
  // L11 proposal「验收标准」段格式（verify-self-sufficient-cases，功能规格 §2.106.8）：段在场时才检查；
  // 缺段走 warning `acceptance_criteria_missing`，不进本枚举。
  'acceptance_criteria_invalid',
  // L12 proposal「受影响场景」段结构（layered-verification，功能规格 §2.109.4）：段在场时才检查；
  // 缺段走 warning `affected_scenarios_missing`，不进本枚举。
  'affected_scenarios_invalid',
  // §2.129.4（delta-heading-depth-guidance）：L4 族——章节 delta 正文标题按重定位规则合成后超过 H6。
  // 层归属由 pushViolation 当场登记为 L4；追加在末尾只为保持既有码的顺序（零漂移锚按序比对）。
  'delta_heading_too_deep',
] as const;

export type ChangeLintViolationCode = typeof CHANGE_LINT_VIOLATION_CODES[number];

/** 仅 L2/L3/L5 三处语义真实重合携带可选 flow_reason（序列化类型恒为 string）。 */
const FLOW_REASON_MAP: Partial<Record<ChangeLintViolationCode, string>> = {
  tasks_code_header_missing: 'tasks-code-section-missing',
  code_change_requires_real_test_ids: 'code_change_requires_real_test_ids',
  deployment_decision_conflict: 'deployment_decision_conflict',
  // L9：lint 与 next/status 判据同源，故 code 与 flow_reason 逐字相同（§2.79.1）。
  'test-slice-manifest-missing': 'test-slice-manifest-missing',
  'test-slice-manifest-invalid': 'test-slice-manifest-invalid',
  'test-slice-manifest-unsupported': 'test-slice-manifest-unsupported',
  'test-slice-assignment-ambiguous': 'test-slice-assignment-ambiguous',
  'slice-task-state-inconsistent': 'slice-task-state-inconsistent',
};

export interface ChangeLintViolation {
  code: ChangeLintViolationCode;
  /** 相对项目根路径。 */
  path: string;
  message: string;
  fix_hint: string;
  flow_reason?: string;
  /**
   * 检查层归属（L0…L9）——**唯一来源**：`pushViolation` 登记本条违规时当场写入。
   * 计数侧（`countFor` / `checks[].violations`）与呈现侧（命令层渲染循环）消费**同一个值**；
   * 禁止任何消费方从 `code` 反推层号：同一 code 可合法横跨多层
   *（`delta_section_anchor_unresolvable` 现同时被 L4 与 L8 使用），入参只有 code 的函数
   * 结构上无法区分——反推不是「暂时不准」，是原理上不可能准（S35 契约一、C01）。
   *
   * 本字段是**呈现层的内部需要**，止于命令层：对外 `--format json` 经
   * {@link toPublicViolation} 投影后不含它（C03，JSON 契约零漂移）。
   */
  check_layer: number;
}

/** {@link ChangeLintViolation} 中仅供呈现层使用的内部字段名（键名单点，投影与定义同源）。 */
const VIOLATION_CHECK_LAYER_KEY = 'check_layer' as const;

/**
 * 违规的**登记入参**形态：层归属由登记点（`pushViolation` 的 `check` 实参）提供，
 * 调用方不构造、也无法构造——这是「恰有一处来源」的类型级保证。
 */
export type ChangeLintViolationDraft = Omit<ChangeLintViolation, typeof VIOLATION_CHECK_LAYER_KEY>;

/** 对外 JSON 输出的 violation 形态：不含层归属字段。 */
export type PublicChangeLintViolation = ChangeLintViolationDraft;

/**
 * 对外 JSON 输出投影（C03）：去掉仅供呈现层使用的层归属字段。
 * 与字段定义同处一文件，命令层无须知道键名；rest 解构保留其余键的原插入序，
 * 故投影结果与本刀之前的 violation 对象**逐字节相同**。
 */
export function toPublicViolation(v: ChangeLintViolation): PublicChangeLintViolation {
  const rest: Partial<ChangeLintViolation> = { ...v };
  delete rest[VIOLATION_CHECK_LAYER_KEY];
  return rest as PublicChangeLintViolation;
}

/**
 * change-lint 警告（decision-record-capability S38，delta-r1 F4）——与 `violations[]` **正交**：
 * warning 是**提醒**、不影响 `pass` / exit code，走独立通道、不进 `ChangeLintViolationCode` 闭合枚举。
 * 契约（出现/省略、item 闭合字段、稳定排序）以 `spec/cli-json-output.md` §3.15 为唯一事实源；
 * `warnings` 仅在**非空时出现**、否则整个字段省略（零漂移）。item 恰含 code/message/fix_hint（不含 path）。
 */
export type ChangeLintWarningCode =
  | 'decision_record_section_without_delta'
  | 'sql_dialect_precheck_skipped'
  // §2.73：L8 条目守恒由违规降级为警告——诊断逐字不变，只改严重度分级。
  | 'delta_implicit_id_removal'
  | 'delta_removed_unknown_id'
  // §2.79.1 / §2.68.4：指纹漂移是审计观察，不进流程分支，故 L9 的 stale 走 warning。
  | 'test-slice-manifest-stale'
  // §2.83（fix-ui-declaration-source-skew-and-missing-degate）：GUI 项目缺声明段降为警告——
  // 拦截保护的原型确认在 plan-exit 已兑现，merge 时点阻断无收益；消费侧派生 ui_impact:false
  // 安全默认（parseUiUxDeclaration 同口径）。在场但损坏 / 非布尔仍 fail-closed 违规。
  | 'ui_declaration_missing'
  // 待办步骤而非缺陷：记为 violation 会让 merge 拒绝它自己要写入的 marker（见 L9 实现处注释）。
  | 'no_delta_spec_marker_missing'
  // S35「变更类型 ↔ delta 层面观测」：声明类型与实际铺开的规格层不相称。**观测启发式，非方法论违规**
  // ——传播规则给的是「最少需要更新」下界，超出不等于违规，故只走 warning、不进违规码集合。
  | 'change_type_delta_layer_mismatch'
  // S45 L10：引用了 deprecated 的知识条目 / 规则——提醒、不阻断（文件与行写在 message）。
  | 'knowledge_reference_deprecated'
  // §2.106.8：proposal 缺「验收标准」段——非 canonical 段，提醒补段、不阻断在途提案。
  | 'acceptance_criteria_missing'
  // §2.109.4：proposal 缺「受影响场景」段——非 canonical 段，0.16.27 之前的提案没有它，只提醒。
  | 'affected_scenarios_missing'
  // §2.109.4：声明 assessment: unknown——合法，但分层开启时验收范围会扩大。
  | 'affected_scenarios_unknown'
  // §2.121.7（layered-two-tier-scope）：声明可用，但声明的场景中有本提案 delta 没有触及的——只提醒。
  | 'affected_scenarios_without_delta'
  // §2.109.3：主链路小节结构错误 / 超过上限——写规格时的提醒；分层开启时 verify 据此判 FAIL。
  | 'main_path_invalid'
  | 'main_path_over_limit';

export interface ChangeLintWarning {
  code: ChangeLintWarningCode;
  message: string;
  fix_hint: string;
  /** `affected_scenarios_without_delta` 列出的场景编号（字典序）；其余警告没有该字段。 */
  scenarios?: string[];
  /** `affected_scenarios_without_delta` 所在提案 `proposal.md` 的仓库相对路径（spec/cli-json-output.md，评审 code-r1 F4）。 */
  path?: string;
}

// ── L4 族：delta 测试规格 ID 表首格可提取性（§2.82.2，fix-table-test-id-manual-marker）──

interface UnextractableTestTableRow {
  /** 在 delta 文件中的 1 基行号。 */
  line: number;
  firstCell: string;
}

/**
 * 对 `deltas/test/**` 的 `.md` delta，检查 ADDED / MODIFIED 块内**测试 ID 表数据行**的首格是否
 * 可被表格首列读法提取——首格既非「裸 ID + 可选 manual 标记」形态（剥离标记后须被权威文法接纳，
 * 含占位尾段黑名单）即违规。价值：把此前一路放行到 plan-slices（无法自修节点）的首格形态问题，
 * 前移到 write-delta 节点（delta 在 agent 写权限内、change-lint 在其命令白名单内）暴露闭环。
 *
 * 识别口径复用既有结构化 ID 表规则（表头 `ID` / `用例 ID` / `用例ID`，`TEST_ID_HEADER_RE`），
 * **不得缩小扫描集合**；散文、非 ID 表与围栏内引用（authorityScan 掩码）不参与判定。
 */
export function findUnextractableTestTableRows(deltaContent: string): UnextractableTestTableRow[] {
  const out: UnextractableTestTableRow[] = [];
  for (const block of parseDeltaBlocks(deltaContent)) {
    if (block.op !== 'ADDED' && block.op !== 'MODIFIED') continue;
    const lines = block.lines;
    const scan = authorityScan(lines);
    // 表格块 = 连续含 `|` 的未掩码行（对齐 extractStructuredTestIds：兼容无首尾管道的合法表格
    // 外形，code-r1 F1——以「行首是否为管道」定行会缩小扫描集合、放过非法首格）。
    let i = 0;
    while (i < lines.length) {
      if (scan.masked[i] || !scan.text[i].includes('|')) { i++; continue; }
      let j = i;
      while (j < lines.length && !scan.masked[j] && scan.text[j].includes('|')) j++;
      const blockLines = scan.text.slice(i, j);
      if (blockLines.length >= 3 && isTableDelimiterRow(blockLines[1])) {
        const headers = tableRowCells(blockLines[0]).map(cell => cell.trim());
        const delimiters = tableRowCells(blockLines[1]);
        if (headers.length > 0 && headers.length === delimiters.length && TEST_ID_HEADER_RE.test(headers[0] ?? '')) {
          for (let k = 2; k < blockLines.length; k++) {
            const firstCell = (tableRowCells(blockLines[k])[0] ?? '').trim();
            if (!isAcceptedTestId(stripFirstCellManualMarker(firstCell))) {
              // block.lines[n] 对应文件 1 基行号 markerLine + n + 2（markerLine 为 0 基标记行）。
              out.push({ line: block.markerLine + i + k + 2, firstCell });
            }
          }
        }
      }
      i = j;
    }
  }
  return out;
}

export interface TestTableShapeViolation {
  kind: 'column-mismatch' | 'duplicate-header';
  /** delta 文件内 1 基行号——可自修实体的定位坐标，不是合并后态行号。 */
  line: number;
  headerCount: number;
  /** column-mismatch 专有：本行单元格数与首格 ID。 */
  rowCellCount?: number;
  firstCell?: string;
  /** duplicate-header 专有：重复出现的表头文本。 */
  duplicateHeaders?: string[];
}

/**
 * §2.84.2：对 `deltas/test/**` 的 `.md` delta，前移后态 `test-change-set-ambiguous-table` 的
 * **全部**触发形态——数据行列数 ≠ 表头列数、表头重复。
 *
 * 枚举口径走共享单点 `enumerateTestDefinitionTables`，与后态 `scanTestDefinitionCandidates`
 * 逐项一致（不限表头措辞、数据行至空行或掩码行为止、行身份按首格剥离 manual 标记后的合法
 * 测试 ID）——这正是 delta-r1 F1 指出的要害：只共享整数比较而各自决定进入比较的集合，
 * 漏扫的行照样在后态被拒。前移侧集合相对旧实现只**扩大**，扩大部分恰为此前已被后态拒绝的
 * 形态，不新增任何「后态接纳而预检拒绝」的组合。
 *
 * 与 §2.82.2 首格可提取性检查正交：后者的适用集合（`TEST_ID_HEADER_RE` 表头族）逐字不变，
 * 首格非法的行不构成 ID 行、在此不再判列数，同一行不重复报两码。
 */
export function findTestTableShapeViolations(
  deltaContent: string,
  /**
   * §2.86.3：对有前态的目标，由调用方注入同一继承判定（`isInheritedAmbiguousRow`）——判为原样继承的
   * 列数不一致行不报。缺省（CREATE 目标 / 未能求得后态）行为逐字不变。只作用于列数形态，表头重复不受影响。
   */
  isInheritedRow?: (headers: string[], cells: string[]) => boolean,
): TestTableShapeViolation[] {
  const out: TestTableShapeViolation[] = [];
  for (const block of parseDeltaBlocks(deltaContent)) {
    if (block.op !== 'ADDED' && block.op !== 'MODIFIED') continue;
    const lines = block.lines;
    const scan = authorityScan(lines);
    // block.lines[n] 对应文件 1 基行号 markerLine + n + 2（markerLine 为 0 基标记行）。
    const toFileLine = (blockLine: number) => block.markerLine + blockLine + 2;
    for (const table of enumerateTestDefinitionTables(lines, scan)) {
      const duplicateHeaders = findDuplicateHeaderCells(table.headers);
      if (duplicateHeaders.length > 0) {
        out.push({
          kind: 'duplicate-header',
          line: toFileLine(table.headerLine),
          headerCount: table.headers.length,
          duplicateHeaders,
        });
      }
      for (const { line, cells } of table.rows) {
        // 首格非法 → 该行不构成 ID 行，列数判定对其无意义（§2.82.2 各管各的）。
        if (testDefinitionRowId(cells) === null) continue;
        if (rowColumnsMatchHeader(table.headers.length, cells.length)) continue;
        if (isInheritedRow?.(table.headers, cells)) continue;
        out.push({
          kind: 'column-mismatch',
          line: toFileLine(line),
          headerCount: table.headers.length,
          rowCellCount: cells.length,
          firstCell: cells[0] ?? '',
        });
      }
    }
  }
  return out;
}

// ── L4：validateMarkdownDelta（前置重构②，fence-aware——F4 修正）──

export const SECTION_MARKER_RE = /^##\s+(ADDED|MODIFIED|REMOVED|RENAMED)\b/m;

/**
 * 权威模板占位字面量唯一常量表：覆盖两个权威模板
 * （spec/change-management.md 的 `[新增内容标题]` 系 + 根 Skill change-writer 的 `[新增章节标题]` 系）
 * × ADDED/MODIFIED/REMOVED 全部标题与正文占位变体。
 */
const TEMPLATE_PLACEHOLDER_TITLES = new Set([
  '[新增内容标题]', '[修改内容标题]', '[删除内容标题]',
  '[新增章节标题]', '[修改章节标题]', '[删除章节标题]',
  '[被删条目所在章节锚]',
]);
const TEMPLATE_PLACEHOLDER_BODY_LINES = new Set([
  '[新增的完整内容]',
  '[修改后的完整内容，替换主文档中同名章节]',
  '[说明删除原因]',
  '[修改后的完整内容，merge 时替换主文档中同名章节]',
  '[说明删除原因，merge 时删除主文档中同名章节]',
  '[说明删除原因；删除锚定章节全节，建议同时列出该节 ID 供审计]',
  '[说明删除原因，merge 时删除主文档中同名章节；建议列出该节 ID 供审计]',
  '[纯声明性标记：逐行点名被删 ID（- <ID> — <删除原因>）；merge 不据其执行编辑]',
  '[纯声明性标记，merge 不据其执行编辑：逐行点名被删 ID]',
]);

export interface MarkdownDeltaValidation {
  missingSectionMarker: boolean;
  templateSkeleton: boolean;
  /** 命中的占位行/占位标题（供 message 定位）。 */
  skeletonHits: string[];
}

/**
 * `.md` delta 结构校验（结构规则而非全文词表，**同一份 fence-aware 扫描**同时判两结论——F4）：
 * - missingSectionMarker：围栏外无任何 ADDED/MODIFIED/REMOVED/RENAMED **物质变更**段标记（围栏内示例不算权威标记）。
 *   S37：`REMOVED-ITEMS` 是合法段标记但**纯声明性**（无物质变更载体）——仅含 REMOVED-ITEMS 的 delta 仍判缺物质标记；
 * - templateSkeleton：围栏外 (a) marker 标题本身是占位标题，或 (b) 存在任一独占一行的权威模板
 *   占位符行——不要求正文全部由占位构成，真实内容与残留占位行混合的部分模板同样命中；
 *   行内代码、代码围栏中的引用不得命中。
 */
export function validateMarkdownDelta(content: string): MarkdownDeltaValidation {
  const lines = content.split(/\r?\n/);
  const scan = authorityScan(lines);
  let hasMaterialMarker = false;
  const hits: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (scan.masked[i]) continue; // 围栏/缩进代码/HTML 注释内的引用不构成权威结构、不得命中
    const trimmed = scan.text[i].trim();
    // 注意顺序：REMOVED-ITEMS 必须先于 REMOVED 判别（\b 在 `REMOVED-` 处成立，否则被误吞为 REMOVED）。
    const markerMatch = trimmed.match(/^##\s+(REMOVED-ITEMS|ADDED|MODIFIED|REMOVED|RENAMED)\b\s*(?:[—-]\s*(.+))?$/);
    if (markerMatch) {
      if (markerMatch[1] !== 'REMOVED-ITEMS') hasMaterialMarker = true;
      const title = stripInlineCode(markerMatch[2] ?? '').trim();
      if (TEMPLATE_PLACEHOLDER_TITLES.has(title)) hits.push((markerMatch[2] ?? '').trim());
      continue;
    }
    const body = stripInlineCode(trimmed).trim();
    if (TEMPLATE_PLACEHOLDER_BODY_LINES.has(body)) hits.push(trimmed);
  }
  return { missingSectionMarker: !hasMaterialMarker, templateSkeleton: hits.length > 0, skeletonHits: hits };
}

// ── L8：条目守恒判据（S37 merge-conservation-archive-audit，本文件单点实现、merge.ts 打包调用）──

/**
 * ID 模式注册表（S37）：守恒覆盖的 ID 类别唯一事实源——每类含 token 文法 + 结构化抽取位置双要素。
 * 测试 ID 的 token 判形复用 proposal-lifecycle 的权威 parser（结构位置 = 测试表 ID 首列，
 * 由 extractStructuredTestIds 承载）；本注册表只新增场景 ID 与节号两类。严禁在注册表外散落第二份 ID 正则。
 */
export const ID_PATTERN_REGISTRY = {
  /**
   * 场景 ID：`## SXX:` / `### SXX` 形态章节标题——SXX 后接冒号、空白或行尾均为合法结构位置
   * （契约 §2.33.3；真实语料含无冒号的 `### S01` 验收摘要标题）；`S999x` 等前缀伪命中仍拒绝。
   */
  scenarioHeading: /^(S\d+)(?=$|\s|[:：])/,
  /** 场景 ID：场景总览 / 场景地图表行首列单元格（整格恰为 SXX；表结构、表头 schema 与辖属上下文由抽取器把关）。 */
  scenarioRow: /^S\d+$/,
  /**
   * 决策记录 ID（S38 decision-record-capability）：`# DXX：` / `## DXX` 形态章节标题——
   * DXX 后接冒号、空白或行尾均为合法结构位置（决策记录文档标题）；`D123x` 等前缀伪命中仍拒绝。
   * 承 §2.33.3 预留「注册表扩展只改一处、判据函数零改动」——DXX 复用同一 flat 守恒机制。
   */
  decisionHeading: /^(D\d+)(?=$|\s|[:：])/,
  /** 决策记录 ID：决策表行首列单元格（整格恰为 DXX，供多决策索引表结构位置识别）。 */
  decisionRow: /^D\d+$/,
  /**
   * 企业知识条目 ID（S45 enterprise-knowledge-base，功能规格 §2.102.10）：`# KXX：` 形态条目标题。
   * **作用范围限 `logos/resources/knowledge/` 下的文档**（由调用方以 `knowledge` 选项开启）——场景文档
   * 「适用业务约束」表首列的 KXX 是引用、不是场景文档自身的条目 ID，不得进守恒集合。
   */
  knowledgeHeading: /^(K\d+)(?=$|\s|[:：])/,
  /** 企业知识规则 ID：知识条目「规则」表首列单元格（整格恰为 KXX-Rn；同样仅在知识文档内生效）。 */
  knowledgeRuleRow: /^K\d+-R\d+$/,
  /**
   * 决策表首列表头语义（code-r1 F1）：首列表头须为「编号 / 决策编号」——比照 scenarioTableHeader。
   * 决策表分支与场景表分支正交分流：场景表数据行为 SXX（不命中 decisionRow）、决策表数据行为 DXX
   * （不命中 scenarioRow），故两分支可安全并跑于同一张表而互不污染。
   */
  decisionTableHeader: /^(?:决策\s*)?编号$/,
  /** 场景表首列表头语义（结构化归属，code-r1 F3）：首列表头须为「编号 / 场景编号」。 */
  scenarioTableHeader: /^(?:场景\s*)?编号$/,
  /** 场景表第二列表头 schema（code-r2 F3）：正式场景表第二列恒为「场景名称」——普通编号表（如「编号+说明」）不构成场景 ID 结构位置。 */
  scenarioTableSecondHeader: /^场景名称$/,
  /** 场景表辖属语义（code-r2 F3）：表的辖属标题链（块内最近祖先标题 + 章节锚上下文）须含场景总览 / 场景地图语义标题。 */
  scenarioSectionTitle: /场景总览|场景地图/,
  /**
   * 节号完整 token 文法（等价 `N(?:\.N)*(?:[A-Za-z]|\.[A-Za-z])?`）：多级数字 + 可选直接单字母后缀
   * 或末级点分单字母；完整 token 即 ID——`2.29.1` ≠ `2.29.2` ≠ `2.29`，`2.2b` ≠ `2.2c`，`2.19.A` ≠ `2.19.B`。
   * 结构位置 = 仅标题行首 token，版本号 / 散文小数天然排除。
   */
  sectionNumber: /^\d+(?:\.\d+)*(?:[A-Za-z]|\.[A-Za-z])?$/,
} as const;

/**
 * 本文件各标题消费方的**文本视图选择**（C05，经 proposal-r1 F2 修订）。
 *
 * 标题扫描已收敛为共享单点 `scanHeadingRecords`（本文件不再自建第二份）；但**扫描共享不等于
 * 文本视图共享**——`stripInlineCode` 整段删除行内代码，对锚定位是等价规范化、对身份**有损**。
 * 故每个消费方在此显式选定，不得由「跟着谁改」隐式决定：
 *
 * | 消费方 | 视图 | 理由 |
 * |---|---|---|
 * | 注册表 ID 抽取（SXX/DXX 标题、节号） | `rawText` | 与上线前逐字同口径，零行为变更 |
 * | L8 场景表**辖属路径身份** / 语义链 | `rawText` | 身份必须无损——见下方反例 |
 * | 决策章节判定（`已确定的设计决策`） | `rawText` | 显式选定；与上线前同口径，零行为变更 |
 * | 章节锚解析 / RENAMED 折算 | `normalizedText` | 由 `parseMarkdownHeadings` 提供，向 merge 侧对齐 |
 *
 * **身份视图不得改取 `normalizedText`**：基线 `### 业务 ` + '`正式`' + ` 下的场景行 S01 被移到
 * `### 业务 ` + '`历史`' + ` 下且未声明删除或 RENAMED 时，现状返回 `delta_implicit_id_removal`
 * 并点名 S01 与表身份「业务 `正式`」；改用规范化文本后两个辖属路径坍缩为「业务」、身份相同，
 * 守恒返回空集——正式条目被替换却不再要求声明。冲突时的修复方向是改回无损文本，不是削弱断言。
 */
export const HEADING_VIEW = {
  /** 注册表 ID 抽取、L8 辖属身份与语义链、决策章节判定——**无损身份视图**。 */
  identity: (heading: ScannedHeading): string => heading.rawText,
} as const;

type DocHeading = ScannedHeading;

/** 一段行文本的结构化 ID 抽取结果：flat = 无身份维度的类别；scenarioRows = 场景表行 ID → 表身份键集合。 */
interface RegistryIdExtraction {
  flat: Set<string>;
  /**
   * code-r3/r5 F3：场景表行 ID 携带**表身份键**——`<辖属子路径><NUL><同子路径内表序号>`。
   * 辖属子路径 = 章节根以下的辖属标题链（`父 > 子` 连接；直接辖属为空串）；表序号 = 该子路径下
   * 合格场景表在文档序中的 0 基位次（code-r5 F3：同一子路径下多张合法场景表不再共享身份被 `Set` 坍缩，
   * 历史快照副本不能为正式表的删除背书）。
   */
  scenarioRows: Map<string, Set<string>>;
  /** code-r5 F3：辖属子路径 → 该子路径下合格场景表张数（用于违规消息中定位「第几张 / 共几张」）。 */
  scenarioTableCount: Map<string, number>;
}

const IDENTITY_SEP = '\u0000'; // NUL：标题源文本绝不含此字符，作 <子路径, 序号> 分隔符不与子路径内容冲突

/** 组装表身份键：`<子路径><NUL><0 基表序号>`。 */
function makeTableIdentity(subPathKey: string, ordinal: number): string {
  return `${subPathKey}${IDENTITY_SEP}${ordinal}`;
}

/** 把表身份键解码为人读描述（供违规消息）。总张数 >1 时补「第 N 张 / 共 M 张」以消歧同路径多表。 */
function describeTableIdentity(identity: string, countBySubPath: Map<string, number>): string {
  const sep = identity.indexOf(IDENTITY_SEP);
  const subPathKey = sep >= 0 ? identity.slice(0, sep) : identity;
  const ordinal = sep >= 0 ? Number(identity.slice(sep + 1)) : 0;
  const total = countBySubPath.get(subPathKey) ?? 1;
  const base = subPathKey === '' ? '正式表·直接辖属' : `「${subPathKey}」`;
  return total > 1 ? `${base}·第 ${ordinal + 1} 张场景表（共 ${total} 张）` : base;
}

/**
 * 从一段行文本按注册表抽取结构化 ID（测试表 ID 首列 / 场景标题与场景表行首列 / 标题行节号）。
 * code-r1/r2/r3 F3：场景表行只采信同时满足身份绑定的**完整 GFM 表**数据行首格——
 * ① 结构：表头 + delimiter + 数据行、列数一致（孤立 pipe 行出局）；
 * ② schema：首列表头 ∈ {编号, 场景编号} **且第二列表头为「场景名称」**（「编号+说明」类普通编号表出局）；
 * ③ 辖属：辖属标题链（含 contextTitle）须含场景总览 / 场景地图语义标题（其他章节里的编号表出局）；
 * ④ **表身份键**（code-r3）：场景行 ID 不进 flat 集合，而是携带「章节根以下的辖属子路径」身份——
 *   守恒侧仅当既有 ID 与保留 ID **表身份相同**才认可保留，外层场景锚不再是后代子节克隆表的通行证
 *  （`### 历史引用` 下的双列克隆表身份为「历史引用」，与正式表身份 `''` 不同，无法背书删除）。
 * ⑤ **决策表首列**（code-r1 F1）：首列表头为决策编号语义（`decisionTableHeader`）的合法 GFM 表，
 *   首列恰为 DXX 的数据行 ID 进 flat（复用同一 flat 守恒机制、与决策标题同集合，见 §2.34.2）。
 * chunkRootIsFirstHeading：目标章节切片以章节标题开头时置 true——该标题是身份路径的根、不入子路径。
 */
function extractRegistryIds(lines: string[], contextTitle = '', chunkRootIsFirstHeading = false, knowledge = false): RegistryIdExtraction {
  const flat = new Set<string>();
  const scenarioRows = new Map<string, Set<string>>();
  const scenarioTableCount = new Map<string, number>();
  const content = lines.join('\n');
  for (const id of extractStructuredTestIds(content)) flat.add(id);
  const scan = authorityScan(lines);
  // 标题扫描取共享单点；本函数的全部消费方取**无损身份视图**（见 HEADING_VIEW）。
  const headings = scanHeadingRecords(lines, scan.masked, scan.text);
  const rootHeading = chunkRootIsFirstHeading && headings.length > 0 ? headings[0] : null;
  for (const h of headings) {
    const text = HEADING_VIEW.identity(h);
    const sm = ID_PATTERN_REGISTRY.scenarioHeading.exec(text);
    if (sm) flat.add(sm[1]);
    // S38：决策记录 DXX 标题（结构位置 = 决策记录文档标题），复用 flat 守恒机制
    const dm = ID_PATTERN_REGISTRY.decisionHeading.exec(text);
    if (dm) flat.add(dm[1]);
    // S45：知识条目 KXX 标题——仅知识文档内生效
    if (knowledge) {
      const km = ID_PATTERN_REGISTRY.knowledgeHeading.exec(text);
      if (km) flat.add(km[1]);
    }
    const firstToken = text.split(/\s+/)[0] ?? '';
    if (ID_PATTERN_REGISTRY.sectionNumber.test(firstToken)) flat.add(firstToken);
  }
  /** 表起始行的辖属子路径（外→内，排除章节根标题）与语义链（含根与 contextTitle，供场景语义判定）。 */
  const governing = (tableLine: number): { subPath: string[]; semanticChain: string[] } => {
    const nearestUp: DocHeading[] = [];
    let level = Number.POSITIVE_INFINITY;
    for (let k = headings.length - 1; k >= 0; k--) {
      const h = headings[k];
      if (h.line < tableLine && h.level < level) { nearestUp.push(h); level = h.level; }
    }
    // 辖属路径身份与语义链取**无损**标题文本（HEADING_VIEW.identity）——改取规范化文本会让
    // 仅在行内代码内容上不同的辖属标题坍缩为同一身份，绕过 L8 条目守恒（C05 安全锚）。
    const subPath = nearestUp.filter(h => h !== rootHeading).map(h => HEADING_VIEW.identity(h)).reverse();
    const semanticChain = [...nearestUp.map(h => HEADING_VIEW.identity(h))];
    if (rootHeading) semanticChain.push(HEADING_VIEW.identity(rootHeading));
    if (contextTitle) semanticChain.push(contextTitle);
    return { subPath, semanticChain };
  };
  let i = 0;
  while (i < lines.length) {
    if (scan.masked[i] || !scan.text[i].includes('|')) { i++; continue; }
    let j = i;
    while (j < lines.length && !scan.masked[j] && scan.text[j].includes('|')) j++;
    const block = scan.text.slice(i, j);
    if (block.length >= 3 && isTableDelimiterRow(block[1])) {
      const header = tableRowCells(block[0]);
      const delimiter = tableRowCells(block[1]);
      const schemaOk = header.length >= 2 && header.length === delimiter.length
        && ID_PATTERN_REGISTRY.scenarioTableHeader.test(header[0])
        && ID_PATTERN_REGISTRY.scenarioTableSecondHeader.test(header[1]);
      const { subPath, semanticChain } = governing(i);
      const contextOk = semanticChain.some(t => ID_PATTERN_REGISTRY.scenarioSectionTitle.test(t));
      if (schemaOk && contextOk) {
        // code-r5 F3：同一辖属子路径下的多张合格场景表按文档序取 0 基位次，位次入表身份键——
        // 同路径双表（正式表 + 历史快照副本）不再共享同一身份被 `Set` 坍缩。
        const subPathKey = subPath.join(' > ');
        const ordinal = scenarioTableCount.get(subPathKey) ?? 0;
        scenarioTableCount.set(subPathKey, ordinal + 1);
        const identity = makeTableIdentity(subPathKey, ordinal);
        for (const row of block.slice(2)) {
          const first = (tableRowCells(row)[0] ?? '').trim();
          if (ID_PATTERN_REGISTRY.scenarioRow.test(first)) {
            const set = scenarioRows.get(first) ?? new Set<string>();
            set.add(identity);
            scenarioRows.set(first, set);
          }
        }
      }
      // S38（code-r1 F1）：决策表首列结构位置——合法 GFM 表 + 首列表头为决策编号语义时，
      // 首列恰为 DXX 的数据行 ID 进 flat（架构 §二十五 / feature-spec §2.34.2「首列结构位置携带的
      // DXX 受隐式删除保护」，复用同一 flat 守恒机制、与决策标题同集合）。与场景表分支正交并跑：
      // 场景行为 SXX 不命中 decisionRow、决策行为 DXX 不命中 scenarioRow，故互不污染。
      const decisionSchemaOk = header.length >= 1 && header.length === delimiter.length
        && ID_PATTERN_REGISTRY.decisionTableHeader.test(header[0]);
      if (decisionSchemaOk) {
        for (const row of block.slice(2)) {
          const first = (tableRowCells(row)[0] ?? '').trim();
          if (ID_PATTERN_REGISTRY.decisionRow.test(first)) flat.add(first);
        }
      }
      // S45：知识条目规则表首列的 KXX-Rn——仅知识文档内生效（场景引用表不进守恒集合）
      if (knowledge && header.length === delimiter.length) {
        for (const row of block.slice(2)) {
          const first = (tableRowCells(row)[0] ?? '').trim();
          if (ID_PATTERN_REGISTRY.knowledgeRuleRow.test(first)) flat.add(first);
        }
      }
    }
    i = j;
  }
  return { flat, scenarioRows, scenarioTableCount };
}

/** 抽取结果的全部 ID（flat ∪ 场景行键集）。 */
function allIdsOf(x: RegistryIdExtraction): Set<string> {
  const out = new Set<string>(x.flat);
  for (const id of x.scenarioRows.keys()) out.add(id);
  return out;
}

/** REMOVED-ITEMS 点名行固定语法：`- <ID> — <删除原因>`（仅散文提及不构成点名）。 */
const REMOVED_ITEMS_LINE_RE = /^-\s+(\S+)\s+—\s*\S/;

export interface DeltaConservationViolation {
  code: 'delta_implicit_id_removal' | 'delta_removed_unknown_id' | 'delta_section_anchor_unresolvable';
  anchor: string;
  message: string;
  fix_hint: string;
}

/**
 * S37 守恒判据纯函数（事前点数，lint L8 与 merge 消费点共享的唯一实现）：
 * 逐触及章节（MODIFIED / REMOVED / REMOVED-ITEMS 锚定）按结构化归属对账——
 * 锚定章节既有结构化 ID − 同锚 MODIFIED 新内容结构 ID − 同锚 REMOVED-ITEMS 点名 −（整节 REMOVED 全节 ID）
 * 必须为空。目标主文档不存在（targetContent === null，新文件）时无守恒义务。
 * 纯函数、无 IO、不抛未捕获异常（畸形输入产出空块列表，由 L4 先行拦截）。
 */
/**
 * 本 delta 内 `RENAMED` 造成的「新标题 → 旧标题」反向映射，取自共享单点 `buildRenameMaps`。
 *
 * 规范要求更名后以**新标题**作后续块的锚（`spec/change-management.md`「Delta `RENAMED` op」
 * 与既有 op 的组合）。但本文件的静态判据在**合并前**的主文档里解析锚——新标题此刻尚不存在，
 * 直接解析必然 not-found。合成器 `composeOpenLogosMarkdown` 是顺序应用的、不受影响，
 * 于是出现「规范要求的写法被 lint 拒绝、真实合并却成功」的判据分叉。
 *
 * 折算这张表即可消除分叉：解析失败时把新标题折回旧标题重试一次。
 *
 * **非法 RENAMED 块统一为拒绝（C04）**：此前本文件的私有副本对非法块 `continue` 跳过，
 * merge 侧 `return false` 拒绝——同一形态两个结论。现两侧同走 `buildRenameMaps`，非法即 `error`，
 * 调用方据此产出 L8 违规（`delta_section_anchor_unresolvable`，与「空锚 fail-closed」同族：
 * 控制块畸形导致定位失败）。该形态改前改后都不可合并，本次只把报错从合成阶段提前到预检阶段。
 */
function renamedMapsOf(blocks: ReturnType<typeof parseDeltaBlocks>) {
  return buildRenameMaps(blocks);
}

/**
 * 在合并前文档中解析锚；锚是「本 delta 内被 RENAMED 过的新标题」时折回旧标题重试。
 * 两次都不中才算真的锚不可解析。折算调**共享实现** `mapAnchorText`（本文件不再持有副本）。
 */
function resolveAnchorWithRenames(
  headings: ReturnType<typeof parseMarkdownHeadings>,
  anchor: string,
  reverse: Map<string, string>,
): ReturnType<typeof resolveSectionAnchor> {
  const direct = resolveSectionAnchor(headings, anchor);
  if (direct.status === 'ok' || reverse.size === 0) return direct;
  const folded = mapAnchorText(anchor, reverse);
  if (folded === anchor) return direct;
  const second = resolveSectionAnchor(headings, folded);
  return second.status === 'ok' ? second : direct;
}

// ── §2.85：后态测试 ID 重复判据的同源前移（L4 族）────────────────────────────────────────

/** `delta_test_id_duplicate` 的固定 fix_hint：两条修复路径（功能规格 §2.85.2）。 */
export const DELTA_TEST_ID_DUPLICATE_FIX_HINT =
  '两条修复路径：① 整篇改写多章节文档时，为每个被改写的同级章节各写一个 `## MODIFIED — <章节标题>` 块、'
  + '只携带该章节自己的正文——MODIFIED 的替换范围止于下一个同级标题，正文内同级或更浅的标题会被下沉嵌入锚章节而非替换兄弟章节；'
  + '② 若确为新增条目，删去或改名重复的测试 ID。'
  + '该形态在 merge 内部 buildTestChangeSet 阶段同样被拒（test-change-set-duplicate-id），此处前移以便当场修正';

/** 与 merge-direct 送入 buildTestChangeSet 的目标口径同一：语义类别 test，或路径前缀 logos/resources/test/。 */
function isTestChangeSetTarget(targetPath: string, category: ReturnType<typeof classifyCanonicalTargetCategory>): boolean {
  return category === 'test' || targetPath.replace(/\\/g, '/').startsWith('logos/resources/test/');
}

/** 文本中首格身份等于 `id` 的测试定义行（1 基行号）；枚举口径复用后态同一单点。 */
function testIdRowLines(text: string, id: string): number[] {
  const lines = text.split('\n');
  const out: number[] = [];
  for (const table of enumerateTestDefinitionTables(lines)) {
    for (const row of table.rows) {
      if (testDefinitionRowId(row.cells) === id) out.push(row.line + 1);
    }
  }
  return out;
}

/** 从 `test-change-set-duplicate-id：<id>` / `…：after:<id>` 取重复 ID；取不到返回 null，不臆造。 */
function duplicateTestIdOf(message: string): string | null {
  const m = /：(?:after:)?(\S+)\s*$/.exec(message);
  return m ? m[1] : null;
}

/**
 * 诊断信号（§2.85.2，只丰富 message、不参与判定）：MODIFIED 正文含与锚**同父链同级同名**的标题——
 * 正文标题 h（围栏感知）满足 `h.level <= hit.level`，且目标存在 t 使 `t.text === h.text`、
 * t 与 hit 在 h.level 深度上同父链、t 位于锚章节范围之外。RENAMED 折算复用 `mapAnchorText` 单点。
 * 命中即说明作者把「章节」理解成了「整份文档」：正文已被合成器合法下沉嵌入锚章节、原章节保留。
 */
function siblingCollisionHints(deltaText: string, beforeContent: string): Array<{ anchor: string; title: string }> {
  const blocks = parseDeltaBlocks(deltaText);
  const maps = buildRenameMaps(blocks);
  if (maps.error) return [];
  const headings = parseMarkdownHeadings(beforeContent);
  const out: Array<{ anchor: string; title: string }> = [];
  for (const b of blocks) {
    if (b.op !== 'MODIFIED' || !b.anchor) continue;
    const r = resolveAnchorWithRenames(headings, b.anchor, maps.reverse);
    if (r.status !== 'ok') continue;
    const hit = r.hit!;
    for (const h of parseMarkdownHeadings(b.lines.join('\n'))) {
      if (h.level > hit.level) continue;
      // hit 在 h.level 深度上的父链：同级即 hit 自己的父链；更浅则再向上回退（层级连续时等于
      // `hit.path.slice(0, h.level - 1)`）。
      const parentDepth = hit.path.length - 1 - (hit.level - h.level);
      if (parentDepth < 0) continue;
      const parent = hit.path.slice(0, parentDepth);
      const folded = mapAnchorText(h.text, maps.reverse);
      const collided = headings.some(t => t.level === h.level
        && (t.text === h.text || t.text === folded)
        && (t.line < hit.line || t.line >= hit.endLine)
        && t.path.length === parent.length + 1
        && parent.every((seg, i) => t.path[i] === seg));
      if (collided && !out.some(x => x.anchor === b.anchor && x.title === h.text)) {
        out.push({ anchor: b.anchor, title: h.text });
      }
    }
  }
  return out;
}

/** 前移侧收集的单个 test 目标后态（与 merge 同输入）。 */
interface TestAfterState {
  relPath: string;
  deltaText: string;
  /** 章节路由下的合并前字节（供诊断信号解析锚）；整文件 CREATE 或目标不存在时为 null。 */
  beforeContent: string | null;
  target: TestChangeSetInputTarget;
}

export interface DeltaConservationOptions {
  /** 目标为 `logos/resources/knowledge/` 下的知识条目时置 true：KXX / KXX-Rn 进入守恒集合（S45）。 */
  knowledge?: boolean;
}

/** 目标路径是否为知识条目（S45 守恒注册表 KXX / KXX-Rn 的作用范围）。 */
export function isKnowledgeTargetPath(targetPath: string | null | undefined): boolean {
  return typeof targetPath === 'string' && targetPath.replace(/\\/g, '/').startsWith(`${KNOWLEDGE_DIR}/`);
}

export function evaluateDeltaConservation(deltaContent: string, targetContent: string | null, opts: DeltaConservationOptions = {}): DeltaConservationViolation[] {
  if (targetContent === null) return [];
  const blocks = parseDeltaBlocks(deltaContent);
  // C04：非法 RENAMED 块两侧统一为拒绝，且**先于**下方的「无物质块则提前返回」——只含一个畸形
  // RENAMED 的 delta 同样必须被报出（merge 侧本就拒绝它）。此前本侧对非法块 `continue` 跳过、
  // 继续用残缺映射表求锚，等于放行一个 merge 必拒的形态，与「预检必先报」自相矛盾。
  // 复用既有 `delta_section_anchor_unresolvable`（与「空锚 fail-closed」同族：控制块畸形 →
  // 定位失败），**不新增违规码**——`ChangeLintViolationCode` 成员集合逐字不变。
  const renamedMaps = renamedMapsOf(blocks);
  if (renamedMaps.error) {
    const offending = blocks.find(b => b.op === 'RENAMED');
    return [{
      code: 'delta_section_anchor_unresolvable',
      anchor: offending?.anchor ?? '',
      message: `非法 \`## RENAMED\` 段：${renamedMaps.error}`,
      fix_hint: 'RENAMED 块正文必须**恰为一行**新标题文本（非空、不带 `#` 前缀）；'
        + '它不携带正文、不改层级——需要改正文请另写 `## MODIFIED` 块',
    }];
  }
  // RENAMED 不参与守恒对账：它不携带正文、不增删任何结构化条目（规格「与条目守恒（L8）的关系」）。
  // 若把它当 MODIFIED 对账，其单行正文会被读成「整节只剩一行」→ 全节 ID 假性隐式删除。
  const material = blocks.filter(b => b.op !== 'ADDED' && b.op !== 'RENAMED');
  if (material.length === 0) return [];
  const anchored = material.filter(b => b.anchor);

  const targetLines = targetContent.split(/\r?\n/);
  const headings = parseMarkdownHeadings(targetContent);
  const renamedReverse = renamedMaps.reverse;

  // code-r2 F5：每条 violation 携带其**真实声明源行**（空锚/锚不可解析/多写者 = 相关 marker 行、
  // unknown = REMOVED-ITEMS 点名行、配对缺陷 = 声明块 marker 行、missing = 造成最终态缺失的 MODIFIED
  // marker 行），最终按 (源行, 生成序) 全局稳定排序——同锚声明跨越其他锚交错时仍是源位置序
  //（§3.15「同 path 按源位置出现序」），不按锚首现分组折叠。
  const entries: { line: number; ord: number; v: DeltaConservationViolation }[] = [];
  let ord = 0;
  const emit = (line: number, v: DeltaConservationViolation) => { entries.push({ line, ord: ord++, v }); };

  // 空锚物质变更/声明块（code-r1 F2）：fail-closed，不得过滤。
  for (const b of material) {
    if (b.anchor) continue;
    emit(b.markerLine, {
      code: 'delta_section_anchor_unresolvable',
      anchor: '',
      message: `第 ${b.markerLine + 1} 行 \`## ${b.op}\` 段标记缺章节锚——无法定位目标章节（fail-closed，不做任何猜测）`,
      fix_hint: '为段标记补章节锚：`## ' + b.op + ' — <目标章节标题>`；标题重复时用标题路径锚（`父级标题 > 目标标题`）',
    });
  }

  const anchors: string[] = [];
  for (const b of anchored) if (!anchors.includes(b.anchor)) anchors.push(b.anchor);
  for (const anchor of anchors) {
    const sameAnchor = anchored.filter(b => b.anchor === anchor);
    const groupLine = Math.min(...sameAnchor.map(b => b.markerLine));
    const resolution = resolveAnchorWithRenames(headings, anchor, renamedReverse);
    if (resolution.status !== 'ok') {
      const detail = resolution.status === 'not_found'
        ? '未命中任何章节（not-found）'
        : `命中 ${resolution.candidates.length} 处（ambiguous）：行 ${resolution.candidates.map(c => c.line + 1).join('、')}`;
      emit(groupLine, {
        code: 'delta_section_anchor_unresolvable',
        anchor,
        message: `章节锚「${anchor}」在目标主文档${detail}`,
        fix_hint: '改用标题路径锚唯一定位（`父级标题 > 目标标题`，以 ` > ` 连接）；禁止依赖工具取第一个命中或合并同名章节',
      });
      continue;
    }
    const hit = resolution.hit!;
    const end = hit.endLine;
    const contextTitle = anchor.split(' > ').pop() ?? anchor;
    const existing = extractRegistryIds(targetLines.slice(hit.line, end), contextTitle, true, opts.knowledge === true);
    const existingAll = allIdsOf(existing);

    // code-r1 F1：同章节单写者规则（fail-closed）——merge-executor 逐块「替换同名章节」，
    // 最终落盘只由最后一块决定；多个同锚 MODIFIED 的并集不是可落盘状态，前块内容会被静默覆盖。
    const modifiedBlocks = sameAnchor.filter(b => b.op === 'MODIFIED');
    if (modifiedBlocks.length > 1) {
      emit(modifiedBlocks[0].markerLine, {
        code: 'delta_implicit_id_removal',
        anchor,
        message: `章节「${anchor}」存在 ${modifiedBlocks.length} 个 MODIFIED 写者（行 ${modifiedBlocks.map(b => b.markerLine + 1).join('、')}）——逐块替换语义下仅最后一块落盘，前块携带/新增的条目会被静默覆盖；每章节仅允许一个 MODIFIED 写者`,
        fix_hint: '把同一章节的全部变更合并进单个 MODIFIED 块（携带该章节最终态的整节全量内容）',
      });
      continue; // 冲突未解决前不再做该锚的集合对账（对账基准不成立）
    }
    const retained: RegistryIdExtraction = {
      flat: new Set<string>(), scenarioRows: new Map<string, Set<string>>(), scenarioTableCount: new Map<string, number>(),
    };
    for (const b of modifiedBlocks) {
      // MODIFIED 控制行只负责定位，不会写入最终文档；唯一命中的目标根标题会原位保留。
      // 因此 retained 必须按真实最终章节重建，且根标题身份只能来自解析结果，不能扫描 anchor 文本猜测。
      const effectiveLines = [`${'#'.repeat(hit.level)} ${hit.text}`, ...b.lines];
      const r = extractRegistryIds(effectiveLines, contextTitle, true, opts.knowledge === true);
      for (const id of r.flat) retained.flat.add(id);
      for (const [id, idents] of r.scenarioRows) {
        const set = retained.scenarioRows.get(id) ?? new Set<string>();
        for (const k of idents) set.add(k);
        retained.scenarioRows.set(id, set);
      }
    }
    const named = new Set<string>();
    const removedItemsBlocks = sameAnchor.filter(b => b.op === 'REMOVED-ITEMS');
    for (const b of removedItemsBlocks) {
      for (let li = 0; li < b.lines.length; li++) {
        const m = REMOVED_ITEMS_LINE_RE.exec(b.lines[li].trim());
        if (!m) continue;
        const id = m[1];
        named.add(id);
        if (!existingAll.has(id)) {
          emit(b.markerLine + 1 + li, {
            code: 'delta_removed_unknown_id',
            anchor,
            message: `REMOVED-ITEMS 点名的 ${id} 不属于锚定章节「${anchor}」的既有结构化 ID 集合（拼写不存在或点名了别的章节的 ID）`,
            fix_hint: '核对 ID 拼写，或把点名行移到该 ID 原所在章节的 REMOVED-ITEMS 块（点名须归属 ID 原章节）',
          });
        }
      }
    }
    const hasModified = modifiedBlocks.length > 0;
    const wholeRemoved = sameAnchor.some(b => b.op === 'REMOVED');
    if (removedItemsBlocks.length > 0 && !hasModified && !wholeRemoved) {
      emit(removedItemsBlocks[0].markerLine, {
        code: 'delta_implicit_id_removal',
        anchor,
        message: `REMOVED-ITEMS —「${anchor}」缺少同锚 MODIFIED 配对块——点名无物质载体（部分删除的物质变更由 MODIFIED 整节替换完成）`,
        fix_hint: '补充同锚 `## MODIFIED — <章节锚>` 块并携带删除后剩余的整节全量内容',
      });
    }
    if (!wholeRemoved && hasModified) {
      // code-r4 F3：守恒单位 = (ID, 表身份)。既有 ID 的**每个**既有结构形态逐个要求在新内容的
      // **同一形态/同一表身份**中保留，或被同锚 REMOVED-ITEMS 显式点名——任一交集不再放行：
      // 目标预先同时含正式条目与历史副本时，仅保留历史副本不能背书正式条目的删除。
      for (const id of existingAll) {
        if (named.has(id)) continue;
        const emitMissing = (formDetail: string) => emit(modifiedBlocks[0].markerLine, {
          code: 'delta_implicit_id_removal',
          anchor,
          message: `MODIFIED —「${anchor}」将隐式删除该章节既有 ID：${id}${formDetail}（未在新内容同一结构位置保留、未被同锚 REMOVED-ITEMS 点名、未随整节 REMOVED 删除）`,
          fix_hint: '把该 ID 的条目补回同锚 MODIFIED 块的**同一结构位置/表身份**（携带整节全量内容），或新增同锚 REMOVED-ITEMS 块逐行点名（`- <ID> — <删除原因>`）',
        });
        if (existing.flat.has(id) && !retained.flat.has(id)) {
          emitMissing('');
        }
        const identities = existing.scenarioRows.get(id);
        if (identities) {
          const kept = retained.scenarioRows.get(id) ?? new Set<string>();
          for (const ident of identities) {
            if (!kept.has(ident)) {
              emitMissing(`（场景表身份：${describeTableIdentity(ident, existing.scenarioTableCount)}）`);
            }
          }
        }
      }
    }
  }
  return entries.sort((a, b) => a.line !== b.line ? a.line - b.line : a.ord - b.ord).map(e => e.v);
}

/**
 * 提案级跨文件单写者检查辅助（code-r1 F1）：返回本 delta 文件中锚唯一解析成功的 MODIFIED 块
 * 的目标章节键（目标文档内的章节起始行号）。lint 与 merge 用它对同一目标文件跨 delta 文件
 * 检出「同一章节多写者」——与 evaluateDeltaConservation 共享同一解析/锚定实现，严禁第二份判据。
 */
export function resolveModifiedSectionKeys(deltaContent: string, targetContent: string | null): number[] {
  if (targetContent === null) return [];
  const all = parseDeltaBlocks(deltaContent);
  const blocks = all.filter(b => b.op === 'MODIFIED' && b.anchor);
  if (blocks.length === 0) return [];
  const headings = parseMarkdownHeadings(targetContent);
  const maps = renamedMapsOf(all);
  // 非法 RENAMED 块下不产出任何写者键：该 delta 已由 evaluateDeltaConservation fail-closed 拒绝，
  // 此处再用残缺映射表求锚只会得到不可信的键（C04 两侧统一处置）。
  if (maps.error) return [];
  const reverse = maps.reverse;
  const keys: number[] = [];
  for (const b of blocks) {
    const r = resolveAnchorWithRenames(headings, b.anchor, reverse);
    if (r.status === 'ok') keys.push(r.hit!.line);
  }
  return keys;
}

/** delta 相对路径（`deltas/<category>/<rest>`）→ 项目根相对目标路径；无法映射（unknown 类别 / 根级直放）→ null。 */
export function deltaTargetProjectPath(relativePath: string): string | null {
  return canonicalTargetFromDeltaPath(relativePath);
}

// ── 前置重构⑤：共享 proposal-context resolver（模块归属单一事实源）──

/**
 * 自 merge.ts 私有 readProposalModule 提取：读 proposal.md 头部 `> module: <id>`（持久事实源）。
 * F11：只认**围栏外**的头行——围栏内示例不构成权威 module 声明。
 */
export function readProposalModuleHeader(proposalDir: string): string | undefined {
  const p = join(proposalDir, 'proposal.md');
  if (!existsSync(p)) return undefined;
  try {
    const lines = readFileSync(p, 'utf-8').split(/\r?\n/);
    const scan = authorityScan(lines);
    for (let i = 0; i < lines.length; i++) {
      if (scan.masked[i]) continue; // r2 F11：围栏/缩进代码/HTML 注释内的示例头不构成权威 module 声明
      const m = /^>\s*module:\s*([a-z][a-z0-9-]*)\s*$/i.exec(scan.text[i].trim());
      if (m) return m[1];
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function readGuardFile(root: string): { activeChange?: string; module?: string } | null {
  const guardPath = join(root, 'logos', '.openlogos-guard');
  if (!existsSync(guardPath)) return null;
  try {
    const g = JSON.parse(readFileSync(guardPath, 'utf-8'));
    return (g && typeof g === 'object') ? g : null;
  } catch { return null; }
}

export type ProposalModuleResolution =
  | { ok: true; moduleId: string; productType?: string; isGui: boolean }
  | { ok: false; detail: string };

/**
 * 模块归属解析（module-aware 判据的唯一权威，含 L7 与 merge 的 UI 门——F1）：
 * ① proposal.md 头 `> module:` 优先（持久事实源）；② 头缺失且 guard.activeChange==slug 才回退 guard.module；
 * ③ 冲突以头为准；④ 无法解析或模块不在 logos-project.yaml → fail-closed（module_unresolved，不得静默按非 GUI 跳过）。
 */
export function resolveProposalModuleContext(root: string, proposalDir: string, slug: string): ProposalModuleResolution {
  const header = readProposalModuleHeader(proposalDir);
  let moduleId = header;
  if (!moduleId) {
    const guard = readGuardFile(root);
    if (guard && guard.activeChange === slug && typeof guard.module === 'string' && guard.module) {
      moduleId = guard.module;
    }
  }
  if (!moduleId) {
    return { ok: false, detail: '无法解析提案所属模块（proposal.md 缺 "> module:" 头且 guard 不指向该提案）' };
  }
  const modules = readProjectYaml(root).data?.modules ?? [];
  const mod = modules.find(m => m.id === moduleId);
  if (!mod) {
    return { ok: false, detail: `提案声明模块 '${moduleId}' 不存在于 logos-project.yaml` };
  }
  return { ok: true, moduleId, productType: mod.product_type, isGui: isGuiProductType(mod.product_type) };
}

// ── 打包调用层：L1–L7 聚合（纯 evaluator，只读）──

export type ChangeLintOpErrorCode =
  | 'not_initialized'
  | 'no_active_proposal'
  | 'slug_not_found'
  | 'slug_invalid'
  | 'module_unresolved'
  | 'artifact_unreadable'
  | 'baseline_commit_in_progress';

export type ChangeLintRunResult =
  | {
      ok: true;
      slug: string;
      violations: ChangeLintViolation[];
      warnings: ChangeLintWarning[];
      checks: { id: number; label: string; violations: number }[];
      plan_package: PlanPackageEvaluation;
      test_change_set?: TestChangeSetReadResult;
    }
  | { ok: false; errorCode: ChangeLintOpErrorCode; message: string };

/**
 * 决策记录 warning 判据（S38，delta-r1 F4；code-r1/r2 F3 修正范围）：proposal 含「已确定的设计决策」
 * **章节标题**（fence/注释外的真实标题，不采信围栏内示例）、但 `[delta]` 段无任何 `deltas/decisions/`
 * 产出（`[delta]` 段**结构化任务项**规划或实际 mergeable decisions delta 条目均无）→ 提醒补决策记录 delta。
 * code-r1 F3：① 决策章节判定改走 fence-aware 标题扫描（authorityScan + scanHeadingRecords）——围栏内的
 * `## 已确定的设计决策` 示例不再误触发。
 * code-r2 F3：② `deltas/decisions/` 扫描收敛到 `[delta]` 段的**结构化任务项**（复用 proposal-lifecycle
 * 的 extractTaskSectionItems，仅匹配 `- [ ]` / `- [x]` 项正文）——段内的普通说明、HTML 注释、围栏示例
 * （如「本案不要创建 `deltas/decisions/`」）不再冒充权威任务、不再误抑制 warning。
 * 纯结构判定、复用既有 proposal / tasks 分节解析，无第二份 proposal 解析。
 */
/**
 * S35 免计层级表：按声明类型给出**不计入越界**的 delta 层。
 *
 * 取界依据（场景 S35「免计层级表」）：代码级免计 `test`——方法论是「代码 + **重新验收**」，
 * 重新验收可正当地带回归测试规格；接口级再免计传播规则的「API/DB + 编排」；设计级再免计
 * 「原型 + 场景」与方法论自身产物 `spec` / `skills`；需求级全免计（恒不告警）。
 *
 * ⚠️ 本表是**新立的观测启发式**，不是方法论判据的投影：传播规则表头为「最少需要更新」，
 * 给的是下界不是上界，越界**不等于**违反方法论。诊断文案不得措辞为「违规」。
 *
 * ⚠️ 完备性约定：层标识取自分类器唯一事实源 `DELTA_TO_RESOURCE` 的类别（`prd` 细到子目录）。
 * **新增 delta 类别时本表须同批扩充**——新类别未入表即按「不免计」处理。
 */
const CHANGE_TYPE_EXEMPT_LAYERS: Record<ChangeTypeLevel, readonly string[]> = {
  code: ['test'],
  interface: ['test', 'api', 'database', 'scenario'],
  design: ['test', 'api', 'database', 'scenario', 'prd/2-product-design', 'prd/3-technical-plan', 'spec', 'skills'],
  requirements: [], // 恒不告警，由下方提前返回处理，不走本表
};

/** 决策留痕是变更自身的元数据、非规格产物，与变更层级正交——各声明类型均免计。 */
const UNIVERSAL_EXEMPT_LAYERS: readonly string[] = ['decisions'];

/** delta 条目 → 规格层标识：`prd` 细到子目录（取自 relativePath），其余按一级 category。 */
function deltaLayerOf(entry: DeltaEntryClassification): string {
  if (entry.category !== 'prd') return entry.category;
  // `deltas/prd/<sub>/...` → `prd/<sub>`；`deltas/prd/x.md`（无子目录）→ `prd`
  const parts = entry.relativePath.split('/');
  return parts.length >= 4 ? `prd/${parts[2]}` : 'prd';
}

/**
 * S35「变更类型 ↔ delta 层面观测」：声明类型与实际铺开的规格层不相称时产一条 warning。
 *
 * 判据双源均为既有：类型经 `resolveProposalChangeType`（歧义 → `null` → 静默，宁可漏报不误报），
 * 层级取 `classifyProposalDeltas()` 中 `mergeable + valid` 的**有效条目**——`explicitly_ignored`
 * / `invalid` / 未知类别 / 根下直放一律不计入，它们本就不进规格层，计入会把 L6 已覆盖的形态
 * 二次报成层级越界。只在「实际超出声明」方向告警，反向不告警（该形态未观测到，不预造机制）。
 */
export function computeChangeTypeLayerWarnings(
  proposalContent: string,
  deltaEntries: DeltaEntryClassification[],
): ChangeLintWarning[] {
  const level = resolveProposalChangeType(proposalContent);
  if (level === null || level === 'requirements') return [];
  const exempt = new Set([...UNIVERSAL_EXEMPT_LAYERS, ...CHANGE_TYPE_EXEMPT_LAYERS[level]]);
  const overreach = [...new Set(
    deltaEntries
      .filter(e => e.mergeDisposition === 'mergeable' && e.lintValidity === 'valid')
      .map(deltaLayerOf)
      .filter(layer => layer.length > 0 && !exempt.has(layer)),
  )].sort();
  if (overreach.length === 0) return [];
  const declared = CHANGE_TYPE_DISPLAY[level];
  return [{
    code: 'change_type_delta_layer_mismatch',
    // 措辞约束（场景 S35「输出契约」）：只陈述「不相称、值得看一眼」，不得断言违反方法论。
    message: `proposal 声明「${declared}」，但本次 delta 还触及了 ${overreach.map(l => `\`${l}\``).join('、')}——声明类型与实际铺开的规格面不相称，值得看一眼`,
    fix_hint: '确认变更类型声明是否准确（更贴切的类型？），或在「变更范围」说明本次为何需要触及这些层；本项为观测提示，不阻断合并',
  }];
}

/** 四档类型的中文显示名（与提案模板措辞一致）。 */
const CHANGE_TYPE_DISPLAY: Record<ChangeTypeLevel, string> = {
  requirements: '需求级', design: '设计级', interface: '接口级', code: '代码级',
};

export function computeDecisionRecordWarnings(
  proposalContent: string,
  tasksContent: string,
  hasDecisionsDeltaEntry: boolean,
): ChangeLintWarning[] {
  const lines = proposalContent.split(/\r?\n/);
  const scan = authorityScan(lines);
  // 视图**显式选定**（C05）：决策章节判定取无损标题文本，与上线前同口径、零行为变更；
  // 不得因「标题扫描收敛」而隐式跟随锚定位改取规范化文本。
  const hasDecisionSection = scanHeadingRecords(lines, scan.masked, scan.text)
    .some(h => HEADING_VIEW.identity(h).includes('已确定的设计决策'));
  if (!hasDecisionSection) return [];
  // code-r2 F3：仅采信 [delta] 段的结构化任务项正文，且先 fence/注释掩码——[delta] 段内的普通说明、
  // HTML 注释、围栏示例（哪怕形如 `- [ ] …deltas/decisions/…`）均被剔除，不构成「已规划」、不误抑制 warning。
  const taskLines = tasksContent.split(/\r?\n/);
  const taskScan = authorityScan(taskLines);
  const maskedTasks = taskLines.map((l, i) => (taskScan.masked[i] ? '' : l)).join('\n');
  const deltaTaskText = extractTaskSectionItems(maskedTasks, 'delta').map(it => it.text).join('\n');
  const plansDecisionsDelta = hasDecisionsDeltaEntry || /deltas\/decisions\//.test(deltaTaskText);
  if (plansDecisionsDelta) return [];
  return [{
    code: 'decision_record_section_without_delta',
    message: 'proposal 含「已确定的设计决策」章节，但 [delta] 未规划 deltas/decisions/ 产出',
    fix_hint: '补 deltas/decisions/<module>-DXX-<slug>.md 决策记录 delta（升格判据见 change-writer），或移除该决策章节',
  }];
}

/** 严格 slug 词法（spec §2.30；r2 F18）：不匹配者仅当历史目录实际存在时走只读兼容，否则 slug_invalid。 */
export const SLUG_STRICT_RE = /^[a-z0-9][a-z0-9-]*$/;

/** slug 词法硬拒绝：空值、路径分隔符、`.`、`..`、绝对路径（F8：显式 flag 缺值同拒）。 */
/** delta 目录下（不递归）的 Markdown 文件名；目录不存在时为空。 */
function listDeltaMarkdown(dir: string): string[] {
  if (!existsSync(dir)) return [];
  try {
    return readdirSync(dir).map(String).filter(f => f.endsWith('.md')).sort();
  } catch {
    return [];
  }
}

export function isDangerousSlug(slug: string): boolean {
  if (!slug) return true;
  if (slug === '.' || slug === '..') return true;
  if (/[\\/]/.test(slug)) return true;
  if (slug.startsWith('/') || /^[A-Za-z]:/.test(slug)) return true;
  return false;
}

interface CheckAcc {
  violations: ChangeLintViolation[];
  seq: Map<string, number>;
  /**
   * 违规 → 同（层, path）内的源位置出现序，**仅排序用**。
   * 层归属刻意**不**存在这里：它只写在 violation 本体的 `check_layer` 上（S35 契约一）——
   * 旁路再存一份就是第二处来源，两份必然漂移（本刀所修缺陷即此形态）。
   */
  order: Map<ChangeLintViolation, number>;
}

function pushViolation(acc: CheckAcc, check: number, v: ChangeLintViolationDraft): void {
  const flowReason = FLOW_REASON_MAP[v.code];
  // 层归属在登记的此刻写入本体（唯一来源）。键序：本体字段 → check_layer → flow_reason；
  // check_layer 经 toPublicViolation 投影剥离后，对外键序与本刀之前逐字相同。
  const base: ChangeLintViolation = { ...v, check_layer: check };
  const out: ChangeLintViolation = flowReason ? { ...base, flow_reason: flowReason } : base;
  const key = `${check}|${out.path}`;
  const seq = acc.seq.get(key) ?? 0;
  acc.seq.set(key, seq + 1);
  acc.order.set(out, seq);
  acc.violations.push(out);
}

/**
 * 对提案目录运行 L1–L7 全部检查并按全序稳定排序返回。
 * 读取顺序（操作错误即终止红线由调用方 change-lint 命令实现）：
 * proposal.md（含 module resolver）→ tasks.md → deltas/**（含全量可读性探测——F7）。
 */
/** 降级留痕到公开 `warnings[].fix_hint` 的投影：按原因给出（功能规格 §2.119.5）。 */
function sqlDegradationFixHint(degradation: SqlValidationDegradation): string {
  switch (degradation.reason) {
    case 'adapter-not-installed':
      return `安装 ${degradation.missing.join('、')} 后可获得更强的 ${degradation.dialect} 校验层级；结构检查已全部通过，本条不阻断交付`;
    case 'incremental-migration':
      return '增量迁移依赖已有的表，无法在空库中执行；结构检查已全部通过，本条不阻断交付';
    case 'version-conditional-statements':
      return '在 logos-project.yaml 的 tech_stack.database 声明 version，或把这些语句改为无条件语句；本条不阻断交付';
    default:
      return `${degradation.dialect} 的语法/执行预检适配器尚未实现；结构检查已全部通过，本条不阻断交付`;
  }
}

export function runChangeLint(root: string, proposalDir: string, slug: string): ChangeLintRunResult {
  try {
    const locked = withRecoveredReadLocks(root, new Date().toISOString(), listBaselineSeedModuleIds(root),
      () => runChangeLintLocked(root, proposalDir, slug));
    if (!locked.ok) {
      return {
        ok: false,
        errorCode: 'baseline_commit_in_progress',
        message: `模块 ${locked.inProgress.join(', ')} 的未终结种子提交无法在 lint 读取前恢复`,
      };
    }
    return locked.value;
  } catch (e) {
    if (e instanceof BaselineCommitInProgressError) {
      return { ok: false, errorCode: 'baseline_commit_in_progress', message: e.message };
    }
    throw e;
  }
}

function runChangeLintLocked(root: string, proposalDir: string, slug: string): ChangeLintRunResult {
  try {
    return runChangeLintChecks(root, proposalDir, slug);
  } catch (e) {
    // §2.90.4：已合并部署方案不可读是操作错误，不得降级为 not_found（EX-L5D-3）。
    if (e instanceof DeploymentPlanUnreadableError) {
      return { ok: false, errorCode: 'artifact_unreadable', message: e.message };
    }
    throw e;
  }
}

interface KnowledgeLayerInput {
  root: string;
  slug: string;
  deltaEntries: DeltaEntryClassification[];
  deltaContents: Map<string, string>;
  priorStateOf: (targetPath: string) => PriorTargetState;
  specCompleteRaw: boolean;
  amendCtx: ReturnType<typeof resolvePendingAmendContext>;
}

interface KnowledgeLayerResult {
  enabled: boolean;
  violations: ChangeLintViolationDraft[];
  warnings: ChangeLintWarning[];
}

/**
 * L10 企业知识（S45，功能规格 §2.102.6 / §2.102.10，架构 57.3～57.4 第 0/3/4 步）。
 *
 * 启用条件：本提案有 `deltas/knowledge/`，或场景 delta 含「适用业务约束」章节，或处于待应用修正阶段且
 * 修正目标集合含 `logos/resources/knowledge/` 下的目标。三者都不满足时直接返回、不读任何知识文件。
 *
 * 候选后态按既有阶段判定计算：未合并 = 磁盘前态叠加 delta；已合并且无待应用修正 = 直接读落盘（不重放）；
 * 待应用修正 = 合并基线（`priorStateOf` → `amendCtx.beforeOf`）叠加修正 delta，撤回的基线目标恢复为基线内容。
 */
/** L10 的知识与场景候选状态（evaluateKnowledgeLayer 与 `knowledge apply` 的 proposal_view 共用，§2.103.4）。 */
export interface KnowledgeCandidateState {
  enabled: boolean;
  replay: boolean;
  knowledgeAll: DeltaEntryClassification[];
  knowledgeDeltas: DeltaEntryClassification[];
  malformedKnowledge: DeltaEntryClassification[];
  scenarios: Array<{ target: string; deltaRel: string; content: string }>;
  removedScenarioTargets: Set<string>;
  live: Map<string, string>;
  candidate: Map<string, string>;
  deltaRelByTarget: Map<string, string>;
  touchedKnowledge: Set<string>;
  /** `deltas/knowledge/` 下的目录内非条目文件（TAGS.md / INDEX.md / .tags-enabled），§2.103.5。 */
  nonEntryKnowledge: string[];
}

function computeKnowledgeCandidateState(input: KnowledgeLayerInput, opts: { force?: boolean } = {}): KnowledgeCandidateState {
  const { root, slug, deltaEntries, deltaContents, priorStateOf, specCompleteRaw, amendCtx } = input;
  const mergeable = deltaEntries.filter(e => e.mergeDisposition === 'mergeable' && e.lintValidity === 'valid');
  const targetOf = (e: DeltaEntryClassification) => canonicalTargetFromDeltaPath(e.relativePath);
  const categoryOf = (e: DeltaEntryClassification) => {
    const t = targetOf(e);
    return t === null ? null : classifyCanonicalTargetCategory(t);
  };
  const rel = (e: DeltaEntryClassification) => `logos/changes/${slug}/${e.relativePath}`;
  const replay = !specCompleteRaw || amendCtx !== null;
  // code-r1 F2：知识目标的规范形态 = 顶层 `logos/resources/knowledge/<module>-KXX-<slug>.md`——与落盘扫描
  // （readKnowledgeDir 只读顶层 .md）同一规则。不符合的目标（非 .md、嵌套子目录、文件名不含 KXX）在准入拒绝。
  const knowledgeAll = mergeable.filter(e => categoryOf(e) === 'knowledge');
  const isCanonicalKnowledgeTarget = (t: string) => isCanonicalKnowledgePath(t); // code-r2 F2：与视图有效性判定同一函数
  const knowledgeDeltas = knowledgeAll.filter(e => isCanonicalKnowledgeTarget(targetOf(e)!));
  const malformedKnowledge = knowledgeAll.filter(e => !isCanonicalKnowledgeTarget(targetOf(e)!));
  const scenarioDeltas = mergeable.filter(e => e.relativePath.endsWith('.md') && categoryOf(e) === 'scenario');
  const amendKnowledgeTargets = amendCtx
    ? amendCtx.baseline.targets.map(t => t.path).filter(p => p.startsWith(`${KNOWLEDGE_DIR}/`))
    : [];

  // —— 场景候选后态（code-r1 F1 / F4）：在合成后的候选场景上判定约束章节，而非原始 delta 文本；
  //    待应用修正时纳入 merge-amend 恢复集合中的场景（撤回的场景目标恢复为合并基线内容）。——
  interface ScenarioState { target: string; deltaRel: string; content: string }
  const scenarios: ScenarioState[] = [];
  const currentScenarioTargets = new Set<string>();
  for (const e of scenarioDeltas) {
    const target = targetOf(e)!;
    currentScenarioTargets.add(target);
    const deltaText = deltaContents.get(e.relativePath) ?? '';
    let content: string | null = null;
    if (replay) {
      const prior = priorStateOf(target);
      if (prior.frozen || !prior.readable) continue;
      // 候选场景里的约束章节只可能来自 delta 本身（含 ADDED / MODIFIED 控制行与章节路径锚）或既有前态；
      // 两者都不含章节标题时不合成——没有知识的提案不多调用一次合成器（零回归）。
      if (!deltaText.includes(CONSTRAINT_SECTION_TITLE) && !(prior.content ?? '').includes(CONSTRAINT_SECTION_TITLE)) continue;
      content = candidateMarkdownAfter(root, target, deltaText, { mode: prior.mode, content: prior.content });
    } else {
      try { content = readFileSync(join(root, ...target.split('/')), 'utf-8'); } catch { content = null; }
    }
    if (content !== null) scenarios.push({ target, deltaRel: rel(e), content });
  }
  const removedScenarioTargets = new Set<string>();
  if (amendCtx) {
    for (const t of amendCtx.baseline.targets) {
      if (currentScenarioTargets.has(t.path) || classifyCanonicalTargetCategory(t.path) !== 'scenario') continue;
      const state = amendCtx.beforeOf(t.path);
      if (state === 'unknown') continue;
      if (state.mode === 'MODIFY' && state.content !== null) scenarios.push({ target: t.path, deltaRel: t.path, content: state.content });
      else removedScenarioTargets.add(t.path);
    }
  }
  const scenarioHasSection = scenarios.some(sc => hasConstraintSection(sc.content));
  const nonEntryKnowledge = deltaEntries
    .map(e => e.relativePath.replace(/\\/g, '/'))
    .filter(p => /^deltas\/knowledge\/(?:TAGS\.md|INDEX\.md|\.tags-enabled)$/.test(p))
    .map(p => `logos/changes/${slug}/${p}`);
  const enabled = knowledgeAll.length > 0 || scenarioHasSection || amendKnowledgeTargets.length > 0 || nonEntryKnowledge.length > 0;
  const live = new Map<string, string>();
  const candidate = new Map<string, string>();
  const deltaRelByTarget = new Map<string, string>();
  const touchedKnowledge = new Set<string>();
  if (!enabled && !opts.force) {
    return { enabled, replay, knowledgeAll, knowledgeDeltas, malformedKnowledge, scenarios, removedScenarioTargets, live, candidate, deltaRelByTarget, touchedKnowledge, nonEntryKnowledge };
  }
  // —— 知识候选后态 ——
  for (const [p, c] of readKnowledgeDir(root)) { live.set(p, c); candidate.set(p, c); }
  if (replay) {
    const currentTargets = new Set<string>();
    for (const e of knowledgeDeltas) {
      const target = targetOf(e)!;
      currentTargets.add(target);
      touchedKnowledge.add(target);
      deltaRelByTarget.set(target, rel(e));
      const prior = priorStateOf(target);
      if (prior.frozen || !prior.readable) continue;
      const after = candidateMarkdownAfter(root, target, deltaContents.get(e.relativePath) ?? '', { mode: prior.mode, content: prior.content });
      if (after === null) continue; // 合成失败归既有 L4 判据
      candidate.set(target, after);
    }
    if (amendCtx) {
      for (const path of amendKnowledgeTargets) {
        if (currentTargets.has(path)) continue;
        touchedKnowledge.add(path);
        const state = amendCtx.beforeOf(path);
        if (state === 'unknown') continue;
        if (state.mode === 'MODIFY' && state.content !== null) candidate.set(path, state.content);
        else candidate.delete(path);
      }
    }
  } else {
    for (const e of knowledgeDeltas) {
      const target = targetOf(e)!;
      touchedKnowledge.add(target);
      deltaRelByTarget.set(target, rel(e));
    }
  }
  return { enabled, replay, knowledgeAll, knowledgeDeltas, malformedKnowledge, scenarios, removedScenarioTargets, live, candidate, deltaRelByTarget, touchedKnowledge, nonEntryKnowledge };
}

function evaluateKnowledgeLayer(input: KnowledgeLayerInput): KnowledgeLayerResult {
  const { root } = input;
  // 先只判启用条件（不读知识文件）；启用后在知识读锁区间内计算候选并完成全部知识读取（§2.103.4「事务」第 6 条）。
  const probe = computeKnowledgeCandidateState(input);
  const result: KnowledgeLayerResult = { enabled: probe.enabled, violations: [], warnings: [] };
  if (!probe.enabled) return result;
  const locked = withKnowledgeReadLock(root, () => evaluateKnowledgeLayerLocked(input, result));
  if (!locked.ok) {
    result.violations.push({
      code: 'knowledge_apply_incomplete',
      path: `${KNOWLEDGE_TXN_DIR}/`,
      message: `企业知识录入事务未完成：${incompleteMessage(locked.reason)}；不在半写入或跨提交的状态上解析引用`,
      fix_hint: locked.reason === 'busy' ? '等待另一个 openlogos knowledge apply / index 完成后重跑' : '运行 openlogos knowledge apply --recover 后重跑',
    });
  }
  return result;
}

function evaluateKnowledgeLayerLocked(input: KnowledgeLayerInput, result: KnowledgeLayerResult): KnowledgeLayerResult {
  const { root } = input;
  const st = computeKnowledgeCandidateState(input, { force: true });
  const { deltaContents } = input;
  const { replay, knowledgeDeltas, malformedKnowledge, scenarios, removedScenarioTargets, live, candidate, deltaRelByTarget, touchedKnowledge, nonEntryKnowledge } = st;
  const rel = (e: DeltaEntryClassification) => `logos/changes/${input.slug}/${e.relativePath}`;
  const targetOf = (e: DeltaEntryClassification) => canonicalTargetFromDeltaPath(e.relativePath);
  for (const p of nonEntryKnowledge) {
    result.violations.push({
      code: 'knowledge_entry_invalid',
      path: p,
      message: `${p.split('/').pop()} 不是知识条目：标签表与索引只能经 openlogos knowledge apply / index 维护`,
      fix_hint: '删除该 delta；需要的新标签先用 openlogos knowledge apply 加入 TAGS.md',
    });
  }

  for (const e of malformedKnowledge) {
    if (nonEntryKnowledge.includes(rel(e))) continue;
    result.violations.push({
      code: 'knowledge_entry_invalid',
      path: rel(e),
      message: `知识目标 ${targetOf(e)} 不符合规范形态 ${KNOWLEDGE_DIR}/<module>-KXX-<slug>.md（只允许顶层、.md、文件名为模块前缀 + KXX + slug）`,
      fix_hint: `把条目放到 ${KNOWLEDGE_DIR}/ 顶层并命名为 <module>-KXX-<slug>.md`,
    });
  }

  // —— 标签表三态（§2.103.6 / §2.103.11）——
  const tagFacts = readTagStateFacts(root);
  const tagState = resolveTagState(tagFacts);
  const tagTable = tagState === 'enabled' && tagFacts.tags !== null ? parseTagTable(tagFacts.tags) : null;
  const view = buildKnowledgeView([...candidate].map(([p, c]) => parseKnowledgeEntry(p, c, { root })));
  const entryByPath = new Map(view.entries.map(e => [e.path, e]));

  // —— 第 0 步：本提案新增 / 修改条目的结构（已合并且无待应用修正时不重放）——
  if (replay) {
    for (const [target, deltaRel] of [...deltaRelByTarget].sort()) {
      const entry = entryByPath.get(target);
      if (!entry) continue;
      if (entry.valid) {
        // §2.103.11：标签表已启用时，本提案新增或修改的条目使用表外标签 → knowledge_tag_unknown
        const outside = tagTable ? tagsOutsideTable(entry, tagTable) : [];
        if (outside.length > 0) {
          result.violations.push({
            code: 'knowledge_tag_unknown',
            path: deltaRel,
            message: `知识条目 ${entry.id ?? target} 的标签不在标签表（${KNOWLEDGE_TAGS_FILE}）：${outside.join('、')}`,
            fix_hint: '改用标签表中的标签或别名，或先用 openlogos knowledge apply 把新标签加入 TAGS.md',
          });
        }
        continue;
      }
      result.violations.push({
        code: 'knowledge_entry_invalid',
        path: deltaRel,
        message: `知识条目 ${target} 结构无效：${entry.problems.join('；')}`,
        fix_hint: '按条目模板补齐：H1 以 KXX 开头；「元数据」YAML 含合法 type / scope / status（scope=module 时 module）、非空 tags、'
          + `source（每项 path 指向 ${KNOWLEDGE_SOURCE_DIR}/ 内现存原文、version 非空）；type=rule 时规则表每行首列为本条目 KXX-Rn、状态为 active / deprecated`,
      });
    }
  }

  // —— 第 1/2 步：禁止删除已生效条目 / 规则、退役 ID 冻结（比较对象 = 当前已生效版本 live，不退回合并基线）——
  if (replay && touchedKnowledge.size > 0) {
    const liveEntries = new Map([...live].map(([p, c]) => [p, parseKnowledgeEntry(p, c)]));
    const pathFor = (target: string) => deltaRelByTarget.get(target) ?? target;
    const explicitRemoval = new Set<string>();
    for (const e of knowledgeDeltas) {
      const target = targetOf(e)!;
      if (!live.has(target)) continue; // 本提案新增、尚未生效的条目不受限
      const ops = parseDeltaBlocks(deltaContents.get(e.relativePath) ?? '').map(b => b.op);
      if (ops.includes('REMOVED') || ops.includes('REMOVED-ITEMS')) explicitRemoval.add(target);
    }
    const removalFix = '已生效的知识条目与规则不允许删除：退役请把条目元数据 status 或规则行「状态」改为 deprecated，文件名与编号原样保留';
    for (const target of [...touchedKnowledge].sort()) {
      const before = liveEntries.get(target);
      if (!before || !before.id) continue;
      const afterContent = candidate.get(target);
      const after = entryByPath.get(target);
      const problems: string[] = [];
      if (explicitRemoval.has(target)) problems.push('delta 对已生效条目写了 REMOVED / REMOVED-ITEMS');
      if (afterContent === undefined || !after) problems.push(`已生效条目 ${before.id} 在候选后态中消失`);
      else {
        if (after.id !== before.id) problems.push(`已生效条目的编号由 ${before.id} 变为 ${after.id ?? '（无）'}`);
        const gone = before.rules.filter(r => !after.rules.some(a => a.id === r.id)).map(r => r.id);
        if (gone.length > 0) problems.push(`已生效规则 ${[...new Set(gone)].join('、')} 在候选后态中消失`);
      }
      if (problems.length > 0) {
        result.violations.push({
          code: 'knowledge_removal_forbidden',
          path: pathFor(target),
          message: `知识条目 ${target}：${problems.join('；')}`,
          fix_hint: removalFix,
        });
      }
      if (afterContent === undefined || !after) continue;
      // 退役条目整体冻结（H1、元数据、规则表全部行、「说明」正文）
      if (before.status === 'deprecated' && afterContent.replace(/\s+$/, '') !== live.get(target)!.replace(/\s+$/, '')) {
        result.violations.push({
          code: 'knowledge_retired_id_mutated',
          path: pathFor(target),
          message: `已退役条目 ${before.id} 被重新激活或改写（已生效版本：${target}）`,
          fix_hint: '恢复退役条目的全部内容；新的业务规则使用新 ID（最大 KXX + 1）',
        });
        continue;
      }
      // 退役规则行冻结「规则」「状态」「例外」三列
      for (const rule of before.rules) {
        if (rule.status !== 'deprecated') continue;
        const now = after.rules.find(r => r.id === rule.id);
        if (!now || now.rowText.trim() === rule.rowText.trim()) continue;
        result.violations.push({
          code: 'knowledge_retired_id_mutated',
          path: pathFor(target),
          message: `已退役规则 ${rule.id} 被重新激活或改写（已生效版本：${target}）`,
          fix_hint: '恢复退役规则行的规则、状态与例外；新的业务规则使用新 ID（该条目最大 Rn + 1）',
        });
      }
    }
  }

  // —— 第 3 步：重号 ——
  const duplicates = findDuplicateIds(view);
  const reportedDup = new Set<string>();
  const reportDuplicate = (id: string, paths: string[], fallbackPath: string) => {
    if (reportedDup.has(id)) return;
    reportedDup.add(id);
    const uniquePaths = [...new Set(paths)];
    const touched = uniquePaths.find(p => deltaRelByTarget.has(p));
    result.violations.push({
      code: 'knowledge_id_duplicate',
      path: touched ? deltaRelByTarget.get(touched)! : fallbackPath,
      message: uniquePaths.length > 1
        ? `知识编号 ${id} 重复：${uniquePaths.join('、')}`
        : `知识规则编号 ${id} 在 ${uniquePaths[0]} 内重复出现`,
      fix_hint: '合并前把本提案新增的条目重编号为当前最大 KXX + 1（条目内新规则取最大 Rn + 1），并同步改写本提案内的全部引用',
    });
  };
  if (touchedKnowledge.size > 0) {
    for (const d of duplicates) reportDuplicate(d.id, d.paths, d.paths[0]);
  }

  // —— 标签表已启用但词表丢失（§2.103.6）：本提案知识 delta 与场景中的每一处知识引用都要求先恢复 ——
  const tagsMissingFix = '从 git 恢复 logos/resources/knowledge/TAGS.md，或经 openlogos knowledge apply 提交完整 TAGS.md，或运行 openlogos knowledge apply --init-tags';
  if (tagState === 'missing') {
    for (const [target, deltaRel] of [...deltaRelByTarget].sort()) {
      result.violations.push({
        code: 'knowledge_tags_missing',
        path: deltaRel,
        message: `标签表已启用但 ${KNOWLEDGE_TAGS_FILE} 丢失，无法判定知识条目 ${target} 的有效性`,
        fix_hint: tagsMissingFix,
      });
    }
  }
  const refView = applyTagCriterion(view, tagState, tagTable);

  // —— 第 4 步：引用解析 ——
  const warn = (message: string) => result.warnings.push({
    code: 'knowledge_reference_deprecated',
    message,
    fix_hint: '确认是否仍应遵守已退役的知识；需要新规则时引用新 ID',
  });
  const warnedRefs = new Set<string>();
  for (const sc of scenarios) {
    for (const ref of extractConstraintReferences(sc.content)) {
      if (tagState === 'missing') {
        result.violations.push({
          code: 'knowledge_tags_missing',
          path: sc.deltaRel,
          message: `${sc.target}:${ref.line} 引用的 ${ref.ref}：标签表已启用但 ${KNOWLEDGE_TAGS_FILE} 丢失，无法判定目标有效性`,
          fix_hint: tagsMissingFix,
        });
        continue;
      }
      const r = resolveKnowledgeReference(refView, ref.ref);
      if (r.kind === 'duplicate') {
        reportDuplicate(r.id, r.paths, sc.deltaRel);
      } else if (r.kind === 'unknown') {
        result.violations.push({
          code: 'knowledge_reference_unknown',
          path: sc.deltaRel,
          message: r.reason === 'invalid'
            ? (entryByPath.get(r.entryPath ?? '')?.valid
              ? `${sc.target}:${ref.line} 引用的 ${ref.ref} 目标条目标签不在标签表（${r.entryPath}）`
              : `${sc.target}:${ref.line} 引用的 ${ref.ref} 目标条目结构无效（${r.entryPath}）`)
            : `${sc.target}:${ref.line} 引用的 ${ref.ref} 在有效知识视图中不存在`,
          fix_hint: '核对引用拼写；新知识先在 deltas/knowledge/ 规划对应条目；目标条目结构无效时按条目模板补齐',
        });
      } else if (r.deprecated) {
        warnedRefs.add(`${sc.target}|${ref.line}|${ref.ref}`);
        warn(`${sc.target}:${ref.line} 引用的 ${ref.ref} 已退役（deprecated）`);
      }
    }
  }

  // —— 本提案退役的条目 / 规则仍被有效场景视图引用 → 告警 ——
  if (replay && touchedKnowledge.size > 0) {
    const liveView = buildKnowledgeView([...live].map(([p, c]) => parseKnowledgeEntry(p, c)));
    const newlyDeprecated = new Set<string>();
    for (const target of touchedKnowledge) {
      const after = entryByPath.get(target);
      const before = liveView.entries.find(e => e.path === target);
      if (!after || !before || !after.id) continue;
      if (after.status === 'deprecated' && before.status !== 'deprecated') newlyDeprecated.add(after.id);
      for (const rule of after.rules) {
        const prev = before.rules.find(r => r.id === rule.id);
        if (rule.status === 'deprecated' && prev && prev.status !== 'deprecated') newlyDeprecated.add(rule.id);
      }
    }
    if (newlyDeprecated.size > 0) {
      const effectiveScenarios = new Map<string, string>();
      const scenarioDir = join(root, ...SCENARIO_DIR.split('/'));
      if (existsSync(scenarioDir)) {
        for (const name of readdirSync(scenarioDir).sort()) {
          if (!name.endsWith('.md')) continue;
          try { effectiveScenarios.set(`${SCENARIO_DIR}/${name}`, readFileSync(join(scenarioDir, name), 'utf-8')); } catch { /* 跳过 */ }
        }
      }
      for (const sc of scenarios) effectiveScenarios.set(sc.target, sc.content);
      for (const t of removedScenarioTargets) effectiveScenarios.delete(t);
      for (const [target, content] of [...effectiveScenarios].sort()) {
        for (const ref of extractConstraintReferences(content)) {
          const entryId = ref.ref.split('-')[0];
          if (!newlyDeprecated.has(ref.ref) && !newlyDeprecated.has(entryId)) continue;
          const key = `${target}|${ref.line}|${ref.ref}`;
          if (warnedRefs.has(key)) continue;
          warnedRefs.add(key);
          warn(`${target}:${ref.line} 引用的 ${ref.ref} 已被本提案退役（deprecated）`);
        }
      }
    }
  }
  return result;
}

/** 依赖前态检查的输入（§2.69.4.4）：`frozen` = 合并完成后不重放。 */
type PriorTargetState =
  | { frozen: true }
  | { frozen: false; mode: 'CREATE' | 'MODIFY'; content: string | null; readable: boolean };

function runChangeLintChecks(root: string, proposalDir: string, slug: string): ChangeLintRunResult {
  let proposalContent = '';
  let tasksContent = '';
  const proposalPath = join(proposalDir, 'proposal.md');
  const tasksPath = join(proposalDir, 'tasks.md');
  try {
    if (existsSync(proposalPath)) proposalContent = readFileSync(proposalPath, 'utf-8');
  } catch {
    return { ok: false, errorCode: 'artifact_unreadable', message: `无法读取 logos/changes/${slug}/proposal.md` };
  }

  // §2.51.5：缺件必须给出可归因结论而非栈。evaluatePlanPackage 对缺件按既有不变量抛出
  // （UT-S11-61：操作错误不得吞成成功态），此处转成 artifact_unreadable——既保留「不吞」，
  // 又让 merge / next 等调用方拿到可定位的诊断。
  if (!existsSync(join(proposalDir, 'tasks.md'))) {
    return { ok: false, errorCode: 'artifact_unreadable', message: `无法读取 logos/changes/${slug}/tasks.md` };
  }

  // 模块归属解析（module-aware 判据的唯一权威；proposal.md 步内、tasks.md 前）
  const moduleCtx = resolveProposalModuleContext(root, proposalDir, slug);
  if (!moduleCtx.ok) {
    return { ok: false, errorCode: 'module_unresolved', message: moduleCtx.detail };
  }

  try {
    if (existsSync(tasksPath)) tasksContent = readFileSync(tasksPath, 'utf-8');
  } catch {
    return { ok: false, errorCode: 'artifact_unreadable', message: `无法读取 logos/changes/${slug}/tasks.md` };
  }

  // deltas/**：共享分类器一次遍历（F2）；枚举/元数据 IO 错误与任一 mergeable 条目不可读 → artifact_unreadable（F7）
  const deltaEntries = classifyProposalDeltas(proposalDir);
  const ioBroken = deltaEntries.find(e => e.ioError);
  if (ioBroken) {
    return { ok: false, errorCode: 'artifact_unreadable', message: `logos/changes/${slug}/${ioBroken.relativePath}：${ioBroken.ioError}` };
  }
  // r2 F3 + r5 F7：内容探测范围 = 分类器标记的 contentProbeEligible 条目（本地普通文件 / 边界内
  // 目标为普通文件的 symlink），与 mergeDisposition/lintValidity 正交——reference/隐藏/unknown 等
  // 被 L6 忽略或判非法的**本地**文件同样探测（「delta 任一不可读 → artifact_unreadable」是操作级
  // 红线）；逃逸/断链 symlink、目录与非常规文件恒不解引用（不读提案边界外目标）。按分类器输出的
  // 稳定路径序探测，首个失败即终止（不再读取后序产物）。
  const deltaContents = new Map<string, string>();
  for (const entry of deltaEntries) {
    if (!entry.contentProbeEligible) continue;
    try {
      deltaContents.set(entry.relativePath, readFileSync(join(proposalDir, entry.relativePath), 'utf-8'));
    } catch {
      return { ok: false, errorCode: 'artifact_unreadable', message: `无法读取 logos/changes/${slug}/${entry.relativePath}` };
    }
  }

  const relTasks = `logos/changes/${slug}/tasks.md`;
  const relProposal = `logos/changes/${slug}/proposal.md`;
  const acc: CheckAcc = { violations: [], seq: new Map(), order: new Map() };

  // L0：所有 plan 消费方共用的唯一完成契约。
  const planPackage = evaluatePlanPackage(root, proposalDir);
  for (const completionIssue of planPackage.issues) {
    pushViolation(acc, 0, {
      code: completionIssue.code,
      path: completionIssue.path,
      message: completionIssue.message,
      fix_hint: completionIssue.fix_hint,
    });
  }

  const sections = parseTaskSections(tasksContent);
  const codeRequired = isCodeRequiredForProposal(proposalDir, tasksContent, sections);

  // L1：tasks.md 结构可解析（≥1 个 `## [tag]` 标题）
  if (sections === null) {
    pushViolation(acc, 1, {
      code: 'tasks_sections_unparsable',
      path: relTasks,
      message: 'tasks.md 无任何 `## [tag]` section 标题，结构不可解析',
      fix_hint: '按 tasks 结构化格式补 `## [delta]` / `## [code]` / `## [deploy]` section 标题（至少一个）',
    });
  }

  // L2：需代码的提案有 `## [code]` 标题（空段占位合法）
  if (codeRequired && sections !== null && !Object.prototype.hasOwnProperty.call(sections, 'code')) {
    pushViolation(acc, 2, {
      code: 'tasks_code_header_missing',
      path: relTasks,
      message: '需代码的提案缺少 ## [code] 标题',
      fix_hint: '在 tasks.md 保留空 `## [code] 代码实现` 标题（切片由 merge 后 slice-planner 填写）',
    });
  }

  // L3：分阶段测试证据模型（仅 code_required 提案）
  if (codeRequired) {
    const evidence = evaluateTestIdEvidence(proposalDir, tasksContent);
    for (const entry of evidence.reuse.entries) {
      if (entry.problem === null) continue;
      const problemLabel = entry.problem === 'syntax' ? '语法非法（每行须为 `- <ID> — <一句话用途>` 且 ID 满足闭合文法）'
        : entry.problem === 'duplicate' ? '重复的复用 ID'
          : 'ID 不存在于已合并 logos/resources/test/ 规格的结构化 ID 列';
      pushViolation(acc, 3, {
        code: 'code_change_requires_real_test_ids',
        path: relProposal,
        message: `复用测试 ID 声明第 ${evidence.reuse.entries.indexOf(entry) + 1} 项${problemLabel}：${entry.line}`,
        fix_hint: '修正该行为 `- <已存在的具体 ID> — <一句话用途>`，或删除该行；ID 须精确存在于已合并测试规格表格首列',
      });
    }
    if (!evidence.evidenceOk) {
      pushViolation(acc, 3, {
        code: 'code_change_requires_real_test_ids',
        path: relTasks,
        message: `需代码的提案在当前证据等级（${evidence.stage}）下无可采信的 UT/ST/SMOKE ID`,
        fix_hint: '在 tasks.md 的 [delta] 规划测试规格 delta（目标含 `deltas/test/`），或在 proposal.md 的「## 复用测试 ID」小节按固定语法列出已存在的具体 ID（如 UT-S09-02）',
      });
    }
  }

  // §2.74.1：决策澄清不再被解析——小节作为文档保留，不产生任何 violation 或 warning。

  // L4 / L6：仅对已存在 delta 文件
  const nonMarkdownDegradations: Array<{ path: string; degradation: SqlValidationDegradation }> = [];
  /** L4 已就 RENAMED 块形态报过违规的 delta——L8 不再对其重复求守恒（映射表本就不可信）。 */
  const renamedFormBroken = new Set<string>();
  /**
   * §2.85：触及的 test 目标后态集合——章节路由经同一合成器、合法 Markdown 整文件 CREATE 经同一封装
   * 校验器剥离 payload；集合口径与 merge-direct 送入 buildTestChangeSet 的 tests 逐字一致。
   * 合成 / 封装因他因失败的目标不纳入（归各自判据）。循环结束后对集合**一次**调用同一判据。
   */
  const testAfterStates: TestAfterState[] = [];
  // §2.69.4.4「待应用修正」上下文：已合并、有合并基线且 delta 摘要 ≠ 已合并摘要时，依赖前态的检查
  // 以合并基线为可信 before **照常执行**（与 merge 同一 evaluator、同判同拒）；摘要相同或无基线时
  // amendCtx 为 null，下列阶段闸保持「合并完成后不重放」语义逐字不变（§2.85.3 阶段边界唯一例外）。
  const specCompleteRaw = hasSpecCompleteMarker(proposalDir);
  const amendCtx = specCompleteRaw ? resolvePendingAmendContext(root, proposalDir) : null;
  /** 依赖前态检查的输入：未合并 → 磁盘事实；修正待应用 → 合并基线；其余 post-merge（含基线不可读）→ 冻结。 */
  const priorStateOf = (targetPath: string): PriorTargetState => {
    if (!specCompleteRaw) {
      const abs = join(root, ...targetPath.split('/'));
      if (!existsSync(abs)) return { frozen: false, mode: 'CREATE', content: null, readable: true };
      try { return { frozen: false, mode: 'MODIFY', content: readFileSync(abs, 'utf-8'), readable: true }; }
      catch { return { frozen: false, mode: 'MODIFY', content: null, readable: false }; }
    }
    if (!amendCtx) return { frozen: true };
    const state = amendCtx.beforeOf(targetPath);
    if (state === 'unknown') return { frozen: true };
    return { frozen: false, mode: state.mode, content: state.content, readable: true };
  };
  for (const entry of deltaEntries) {
    const relPath = `logos/changes/${slug}/${entry.relativePath}`;
    if (entry.lintValidity === 'invalid') {
      pushViolation(acc, 6, {
        code: 'delta_path_invalid',
        path: relPath,
        message: `delta 路径非法：${entry.invalidReason ?? '未知原因'}`,
        fix_hint: '把 delta 移到合法类别目录（prd/api/database/scenario/test/spec/skills），并确保不经 symlink 逃逸提案目录',
      });
    }
    const isPrototypeAsset = entry.relativePath.includes('/2-product-design/2-page-design/') && entry.relativePath.endsWith('.html');
    // code-r1 F2：**先解析 canonical target 与语义类别，再按同一类别判据分派**——此前本处按
    // `endsWith('.md')` 先行排除，使「进入比较的集合」与 merge 合成侧仍不相同：`deltas/scenario/x.md`
    // 的类别是 orchestration、merge 会把它交给整文件入口并拒绝，而 lint 按后缀把它当 Markdown
    // 章节 delta 放行——lint 全绿而 merge 必失败的组合再次成立。后缀不参与通道判定（S39）；
    // 类别内不支持的扩展名由公开校验入口拒绝。
    const entryTargetPath = canonicalTargetFromDeltaPath(entry.relativePath);
    const entryCategory = entryTargetPath ? classifyCanonicalTargetCategory(entryTargetPath) : null;
    // **分流判定取 `classifyDeltaRoute` 单点**，与 merge prepare 侧同源且对三值作相同处置
    // （S39）。此前本处只按语义类别判一个布尔，识别不出「已声明整文件封装但受理不合法」这一档；
    // 那类输入会落回章节路径被 composer 成功合成出带协议后缀的畸形标题——既有标题残渣正是这么来的。
    //
    // **阶段边界（S39「阶段边界（spec-complete 前后）」）**：Markdown 整文件的受理判定依赖
    // **合并前**的磁盘事实（目标不存在即 CREATE）。合并成功后目标已经存在，此时按新写入的事实
    // 重判 mode，原本合法的 `（新文件，整文件）` marker 立刻变成「mode 不符」，一次成功的合并被
    // 倒挂成失败。判别取既有 spec-complete 完成标记，**不得**以「目标文件是否存在」自行推断
    // 阶段——那恰好是被污染的那个事实。与 L8 条目守恒的 post-merge 处理同型。
    //
    // **冻结的是「重放」，不是「身份」**（code-r1 F1）：post-merge 必须**保留其整文件身份**，
    // 只停止依赖 before/mode 的受理判定与内容校验。此前这里把它降级成 `section`，于是已经合法
    // 落盘的**正文**被当成章节指令解析——正文里一行 `## RENAMED — 术语` 加两段文字，会被
    // `buildRenameMaps(parseDeltaBlocks(...))` 判成「RENAMED 块正文有 2 行」，一次成功的合并
    // 在 post-merge lint 上炸掉。整文件协议的核心语义是「正文即最终字节」，正文里出现什么标题
    // 都不该被读成指令；修复方向是保留身份、跳过章节解析，**不是**回头去限制正文标题。
    const entryPrior = entryTargetPath !== null ? priorStateOf(entryTargetPath) : null;
    const specComplete = entryPrior !== null ? entryPrior.frozen : (specCompleteRaw && !amendCtx);
    /** 本 delta 的 test 目标后态（仅合并前、合成成功时可得）——§2.86 L4 列数检查的继承判定输入。 */
    let entryTestAfterState: TestAfterState | null = null;
    let entryRoute: DeltaRoute = { kind: 'section' };
    /** post-merge 冻结：整文件身份保留，但受理判定与内容校验不重放。 */
    let wholeFileFrozen = false;
    if (entryTargetPath !== null) {
      const evaluated = classifyDeltaRoute({
        firstLine: firstLineOf(deltaContents.get(entry.relativePath) ?? ''),
        targetPath: entryTargetPath,
        semanticCategory: entryCategory,
        mode: entryPrior && !entryPrior.frozen
          ? entryPrior.mode
          : (existsSync(join(root, ...entryTargetPath.split('/'))) ? 'MODIFY' : 'CREATE'),
      });
      // 既有三类按语义类别进入整文件通道，与合并前后无关，行为逐字不变；只有 Markdown 整文件
      // 这条**新增**的、依赖合并前事实的路由受阶段边界约束。
      // `evaluated.kind !== 'section'` 等价于「首行声明了整文件封装」——声明形态与 mode 无关，
      // 故它在合并前后都成立，可以安全地用来保留身份（识别口径仍取共享判定，不另写一份）。
      if (specComplete && evaluated.channel !== 'non-markdown' && evaluated.kind !== 'section') {
        entryRoute = { kind: 'whole-file', channel: 'markdown', marker: evaluated.marker };
        wholeFileFrozen = true;
      } else {
        entryRoute = evaluated;
      }
    }
    const entryIsWholeFile = entryRoute.kind === 'whole-file';
    const materialEntry = entry.mergeDisposition === 'mergeable' && entry.lintValidity === 'valid';
    if (materialEntry && entryRoute.kind === 'invalid-envelope') {
      // 已识别为整文件封装但受理不合法：**fail-closed 拒绝，禁止降级为 `section`**。
      const declaredMode = entryRoute.marker?.declaredMode ?? 'CREATE';
      pushViolation(acc, 4, {
        code: 'non_markdown_delta_invalid',
        path: relPath,
        message: entryRoute.reason ?? '整文件封装声明不自洽',
        fix_hint: '首行已声明整文件封装，两条合法路径二选一：'
          + `① 走整文件——首行写 \`${nonMarkdownMarkerForm(declaredMode)}\` 控制标记（target 逐字等于 canonical target，`
          + 'op 与后缀须与本次 mode 相符；Markdown 整文件只在新建目标时受理），其后正文即目标最终字节；'
          + '② 走章节 op——把首行改成不带整文件后缀的 `## ADDED — <章节标题>`，由锚发射标题、body 不含标题本身',
      });
    }
    if (materialEntry && !entryIsWholeFile && entryRoute.kind !== 'invalid-envelope'
      && entry.relativePath.endsWith('.md') && !isPrototypeAsset) {
      const deltaText = deltaContents.get(entry.relativePath) ?? '';
      // code-r1 F1：`RENAMED` **块形态**是纯 delta 形态判据（只看块自身：锚在场、正文恰一行、
      // 非空、不带 `#`），**不依赖基线主文档**，故归 L4 并先于任何「目标不存在 → 无守恒义务」
      // 的跳过。此前它依附在 L8 的 `evaluateDeltaConservation` 上，于是两个入口绕过全部校验：
      // ① 目标尚不存在（同一 delta 先 ADDED 再 RENAMED）；② `## RENAMED` 无锚。两者 merge
      // 侧均拒绝，lint 侧却零违规——正是本提案要消除的「预检全绿而 merge 必炸」形态。
      // 复用既有 `delta_section_anchor_unresolvable`（与「空锚 fail-closed」同族：控制块畸形 →
      // 定位失败），**不新增违规码**。
      const renamedForm = buildRenameMaps(parseDeltaBlocks(deltaText));
      if (renamedForm.error) {
        renamedFormBroken.add(entry.relativePath);
        const offending = parseDeltaBlocks(deltaText).find(b => b.op === 'RENAMED');
        pushViolation(acc, 4, {
          code: 'delta_section_anchor_unresolvable',
          path: relPath,
          message: `非法 \`## RENAMED\` 段${offending?.anchor ? `（锚「${offending.anchor}」）` : ''}：${renamedForm.error}`,
          fix_hint: 'RENAMED 段须写作 `## RENAMED — <目标章节标题>`，块正文**恰为一行**新标题文本'
            + '（非空、不带 `#` 前缀）；它不携带正文、不改层级——需要改正文请另写 `## MODIFIED` 块',
        });
      }
      // **`ADDED` 锚合成后唯一性的前移点**（S35）：判据与 merge 侧 `verifyAgentMaterialOutcome`
      // 的 ADDED 分支跨模块同源（共用 `evaluateAddedAnchorOutcome`），并经同一条合成路径取
      // 合成后文档。此前 lint 侧零覆盖——守恒对账谓词把 ADDED 排除在外、别处亦无等价检查，
      // 于是 `PASS（10/10）` 与 merge 必炸可以并存（20260921 runlogos S81：199 次 merge 全失败）。
      //
      // 三条边界：
      // ① **通道闸**——只对分流结果为 `section` 的 delta 生效。本分支的进入条件已排除整文件封装
      //    （含刀一新增的 Markdown 整文件，其首行同为 `## ADDED —`、目标同为 `.md`，按后缀或
      //    语义类别补集都区分不出来）；修复方向是按通道排除，**不是**给 payload 补路径标题。
      // ② **阶段边界**——本判据的 before 取合并前字节，`SPEC_MERGED` 之后不重放：合并成功后目标
      //    已含该章节，拿当前文件当 before 必然返回「没有形成唯一新增结果」，一次成功的合并被
      //    倒挂成失败。与 L8 条目守恒的 post-merge 处理同型，取同一个完成标记判据。
      // ③ **复用既有违规码** `delta_section_anchor_unresolvable`（与「空锚 fail-closed」「非法
      //    RENAMED 块」同族：控制块畸形 → 定位失败），不新增违规码、不改 L4 检查项计数。
      if (!specComplete && entryTargetPath !== null && entryPrior && !entryPrior.frozen
        && !renamedFormBroken.has(entry.relativePath)) {
        // 前态取 priorStateOf：未合并为磁盘事实，修正待应用为合并基线（§2.69.4.4）。
        const exists = entryPrior.mode === 'MODIFY';
        const beforeContent = entryPrior.content ?? '';
        const readable = entryPrior.readable;
        // §2.129.4：正文标题重定位越界——同一进入条件、同一合成路径；ADDED 与 MODIFIED 段均参与，
        // 每份 delta 至多一条。越界时 ADDED 锚唯一性不认领（evaluateSectionDeltaL4 中由越界判据独占认领），不双报。
        // 两个判据消费同一次章节合成（code-r1 F4）。
        const l4 = readable ? evaluateSectionDeltaL4(beforeContent, deltaText, exists ? 'MODIFY' : 'CREATE') : null;
        const depth = l4 ? l4.depth : { ok: true as const };
        if (!depth.ok) {
          const o = depth.overflow;
          pushViolation(acc, 4, {
            code: 'delta_heading_too_deep',
            path: relPath,
            message: `${depth.op} 段「${depth.anchor}」的正文标题「${o.text}」原为 H${o.originalLevel}，`
              + `按重定位规则合成后为 H${o.rebasedLevel}，超出 H6`,
            fix_hint: DELTA_HEADING_TOO_DEEP_FIX_HINT,
          });
        }
        const added = l4 ? l4.added : { ok: true };
        if (!added.ok) {
          pushViolation(acc, 4, {
            code: 'delta_section_anchor_unresolvable',
            path: relPath,
            message: added.error ?? 'ADDED 章节没有形成唯一新增结果',
            fix_hint: ADDED_ANCHOR_FIX_HINT,
          });
        }
        // §2.85.1：章节路由的 test 目标——以同一 composeOpenLogosMarkdown（含身份复验）求后态。
        // 合成因他因失败（锚不可解析 / MODIFIED 身份不守恒等）→ 不纳入集合，归各自判据、本码不报。
        if (readable && isTestChangeSetTarget(entryTargetPath, entryCategory)) {
          try {
            const after = composeOpenLogosMarkdown(beforeContent, deltaText, exists ? 'MODIFY' : 'CREATE');
            entryTestAfterState = {
              relPath,
              deltaText,
              beforeContent: exists ? beforeContent : null,
              target: {
                targetPath: entryTargetPath,
                beforeBytes: exists ? Buffer.from(beforeContent, 'utf8') : null,
                afterBytes: Buffer.from(after, 'utf8'),
              },
            };
            testAfterStates.push(entryTestAfterState);
          } catch {
            // 归各自判据（§2.85.3「只认领自身失败」）。
          }
        }
      }
      const v = validateMarkdownDelta(deltaText);
      if (v.missingSectionMarker) {
        pushViolation(acc, 4, {
          code: 'delta_missing_section_marker',
          path: relPath,
          message: '`.md` delta 缺少围栏外的 ADDED/MODIFIED/REMOVED 段标记（围栏内示例不算权威标记）',
          fix_hint: '为每个变更章节添加 `## ADDED — <标题>` / `## MODIFIED — <标题>` / `## REMOVED — <标题>` 标记',
        });
      }
      if (v.templateSkeleton) {
        pushViolation(acc, 4, {
          code: 'delta_template_skeleton',
          path: relPath,
          message: `delta 残留未替换的模板占位字面量：${v.skeletonHits[0]}${v.skeletonHits.length > 1 ? ` 等 ${v.skeletonHits.length} 处` : ''}`,
          fix_hint: '把模板占位字面量（如 `[新增章节标题]`、`[新增的完整内容]`）替换为真实内容——只要残留任一独占占位行即被 lint 与 merge 拒绝',
        });
      }
      // §2.82.2：测试规格 delta 的 ID 表首格可提取性前移（仅 deltas/test/**）。
      if (entry.relativePath.replace(/\\/g, '/').startsWith('deltas/test/')) {
        for (const bad of findUnextractableTestTableRows(deltaContents.get(entry.relativePath) ?? '')) {
          pushViolation(acc, 4, {
            code: 'delta_test_table_id_unextractable',
            path: relPath,
            message: `delta 测试规格 ID 表第 ${bad.line} 行首格不可提取（非「裸 ID + 可选 manual 标记」形态）：'${bad.firstCell}'`,
            fix_hint: '把该行首格写成合法测试 ID（可带 `[manual]` / `[manual/<平台>]` 标记，剥离后须为真实非占位 ID），或把非用例行移出 ID 表',
          });
        }
        // §2.84.2：行级 / 表级形态前移——枚举口径与后态 buildTestChangeSet 同源，
        // 覆盖 `test-change-set-ambiguous-table` 的全部触发形态。
        // §2.86.3：列数检查依赖合并前态——对有前态目标以同一合成后态调用同一继承判定过滤原样继承行；
        // 阶段边界复用完成标记：`SPEC_MERGED` 在场时不重放，也不回退到只扫 delta 片段的严格扫描
        // （合并后已无合并前快照，回退会让原样携带的欠债被重新报出）。表头重复不依赖前态，照常检查。
        const inheritedTarget = entryTestAfterState?.target.beforeBytes ? entryTestAfterState.target : null;
        const inheritedKeys = inheritedTarget
          ? inheritedAmbiguousRowKeys(inheritedTarget.targetPath, inheritedTarget.beforeBytes, inheritedTarget.afterBytes)
          : null;
        const shapeViolations = findTestTableShapeViolations(
          deltaContents.get(entry.relativePath) ?? '',
          inheritedKeys && inheritedTarget
            ? (headers, cells) => isInheritedAmbiguousRow(inheritedKeys, inheritedTarget.targetPath, headers, cells)
            : undefined,
        );
        for (const bad of shapeViolations) {
          if (bad.kind === 'column-mismatch') {
            if (specComplete) continue;
            pushViolation(acc, 4, {
              code: 'delta_test_table_column_mismatch',
              path: relPath,
              message: `delta 测试定义表第 ${bad.line} 行列数与表头不一致：表头 ${bad.headerCount} 列，本行 ${bad.rowCellCount} 列（首格 '${bad.firstCell}'）`,
              fix_hint: '补齐或删除该行的管道符使其列数等于表头列数——该形态在 merge 内部 buildTestChangeSet 阶段同样被拒（test-change-set-ambiguous-table），此处前移以便当场修正',
            });
            continue;
          }
          pushViolation(acc, 4, {
            code: 'delta_test_table_duplicate_header',
            path: relPath,
            message: `delta 测试定义表第 ${bad.line} 行表头存在重复列名：${bad.duplicateHeaders?.map(h => `'${h}'`).join('、')}（表头 ${bad.headerCount} 列）`,
            fix_hint: '把重复的表头列名改为互不相同——该形态在 merge 内部 buildTestChangeSet 阶段同样被拒（test-change-set-ambiguous-table），此处前移以便当场修正',
          });
        }
      }
    }
    // non-Markdown（OpenAPI / SQL / 编排 JSON）整文件 delta：首行控制标记 + 内容合法性。
    // lite-cut2b：该判据原挂在 L9 下，L9 删除后迁入 L4——它本就是「delta 形态是否合法」这一类。
    // 进入判定的类别集合取 `NON_MARKDOWN_CATEGORIES` 单点，与 merge 合成侧同源；**判据只看语义
    // 类别、不看后缀**（S35 不变量 3：只共享最后那次比较、各自决定进入比较的集合，等同于把分裂
    // 从判据挪到集合）。旧写法先按 `.md` 后缀排除，既漏 `deltas/scenario/*.md`，也曾漏整个
    // scenario 类别。
    // post-merge 冻结时跳过内容校验（受理判定依赖合并前事实，重放必产假阳性）；
    // 身份仍是整文件，故上方章节分支同样不会接手它。
    if (materialEntry && entryIsWholeFile && !wholeFileFrozen) {
      const targetPath = entryTargetPath!;
      const targetAbs = join(root, ...targetPath.split('/'));
      // 修正待应用时受理模式取基线首次模式（目标此刻已存在，按磁盘重判会倒挂首次 CREATE 的封装声明）。
      const mode = amendCtx && entryPrior && !entryPrior.frozen
        ? entryPrior.mode
        : (existsSync(targetAbs) ? 'MODIFY' : 'CREATE');
      // 目标原文按目标取值（功能规格 §2.119.4「目标原文的取值」），复用本层既有的前态读取 `priorStateOf`：
      // 未合并过、或修正时才第一次触及的路径 → 磁盘事实；合并基线里有记录的 → 首次合并之前的字节
      // （首次 CREATE 没有原文）。前态冻结时（合并基线里有记录但字节读不出，或合并完成后的重放）目标原文
      // 无法确定：不回读磁盘——磁盘上是上次合并写入的内容——只跳过依赖目标原文的两项判断，其余检查照常。
      const priorKnown = entryPrior !== null && !entryPrior.frozen;
      // 严格 UTF-8（评审 code-r1 F2）：`deltaContents` 是按 utf-8 宽松读入的文本，非法字节已被替换成 U+FFFD，
      // 拿它校验会与 merge 的结论分叉。整文件 delta 另读一次原始字节，与首次合并、修正合成共用同一处严格解码。
      let strictText: string | null;
      try { strictText = decodeUtf8Strict(readFileSync(join(proposalDir, entry.relativePath))); } catch { strictText = null; }
      const checked: NonMarkdownDeltaResult = strictText === null
        ? { ok: false, message: 'delta 不是合法 UTF-8' }
        : validateAndStripNonMarkdownDelta(
          strictText, mode, targetPath,
          priorKnown
            ? { root, targetOriginal: entryPrior.mode === 'MODIFY' ? entryPrior.content : null }
            : { root, targetOriginalUnknown: true });
      if (!checked.ok) {
        pushViolation(acc, 4, {
          code: 'non_markdown_delta_invalid',
          path: relPath,
          message: checked.message ?? 'non-Markdown delta 不合法',
          // marker 形态由协议常量派生（`nonMarkdownMarkerForm`），禁止手写——手写的那份曾在井号数、
          // 破折号、后缀三处与实际协议不符，照它修复必然再次失败。解释性措辞可随 locale 变化，形态不可。
          fix_hint: `首行写 \`${nonMarkdownMarkerForm(mode)}\` 控制标记，其后正文即目标最终字节；`
            + 'OpenAPI 须过 3.0/3.1 schema，SQL 须能在空库事务执行并回滚，编排 JSON 须语法合法且无重复键；'
            + 'Markdown 文档（新建）只校验 marker / 路径 / 类别 / payload 形态，不套 OpenAPI、SQL 与根 Schema',
        });
      }
      for (const degradation of checked.degradations ?? (checked.degradation ? [checked.degradation] : [])) {
        nonMarkdownDegradations.push({ path: relPath, degradation });
      }
      // §2.85.1：封装合法的 Markdown 整文件 CREATE 的 test 目标——payload 即后态（与 merge-direct 同一
      // 校验与剥离）。整文件通道没有内容层 ID 判据，**不得按通道把它排除出 ID 检查集合**。
      if (checked.ok && typeof checked.payload === 'string' && mode === 'CREATE'
        && entryRoute.kind === 'whole-file' && entryRoute.channel === 'markdown'
        && isTestChangeSetTarget(targetPath, entryCategory)) {
        testAfterStates.push({
          relPath,
          deltaText: deltaContents.get(entry.relativePath) ?? '',
          beforeContent: null,
          target: { targetPath, beforeBytes: null, afterBytes: Buffer.from(checked.payload, 'utf8') },
        });
      }
    }
  }

  // §2.85：对触及的 test 目标集合**一次**调用同一 buildTestChangeSet（纯函数、零改动、仅新增调用方），
  // 只认领 `test-change-set-duplicate-id`；`-ambiguous-table` 已由上方 L4 行级 / 表级码覆盖（不双报），
  // 其余码不认领。阶段边界：SPEC_MERGED 之后不重放（取既有完成标记判据，不以「目标是否已含该 ID」推断）。
  if (testAfterStates.length > 0 && (!specCompleteRaw || amendCtx !== null)) {
    try {
      buildTestChangeSet({ change: slug, module: moduleCtx.moduleId, targets: testAfterStates.map(s => s.target) });
    } catch (error) {
      if (error instanceof TestChangeSetBuildError && error.code === 'test-change-set-duplicate-id') {
        const id = duplicateTestIdOf(error.message);
        const involved = testAfterStates.filter(s => error.targetPaths.includes(s.target.targetPath));
        const afterLocation = involved.map(s => {
          const lines = id ? testIdRowLines(s.target.afterBytes.toString('utf8'), id) : [];
          return `${s.target.targetPath}:${lines.length > 0 ? lines.map(l => `第 ${l} 行`).join('、') : '（未定位到行）'}`;
        }).join('；');
        for (const s of involved) {
          const deltaLines = id ? testIdRowLines(s.deltaText, id) : [];
          const attribution = deltaLines.length > 0
            ? `delta 侧归属：本 delta 第 ${deltaLines.map(String).join('、')} 行`
            : 'delta 侧归属：本 delta 内未出现该 ID 行（重复来自目标既有内容或另一 delta）';
          const hints = s.beforeContent !== null ? siblingCollisionHints(s.deltaText, s.beforeContent) : [];
          const signal = hints.length > 0
            ? `；疑似整篇改写吞并兄弟章节「${hints.map(h => h.title).join('」「')}」——MODIFIED 的替换范围止于下一个同级标题，`
              + `正文已被下沉嵌入锚章节「${hints[0].anchor}」、原章节保留`
            : '';
          pushViolation(acc, 4, {
            code: 'delta_test_id_duplicate',
            path: s.relPath,
            message: `合成后态中测试 ID ${id ?? '（未知）'} 重复：${afterLocation}${AFTER_STATE_LINE_NOTE}；${attribution}${signal}`,
            fix_hint: DELTA_TEST_ID_DUPLICATE_FIX_HINT,
          });
        }
      }
    }
  }

  // L5：部署决策一致性
  const deployment = resolveProposalDeploymentDecision(proposalDir);
  if (deployment.deployment_decision_conflict) {
    pushViolation(acc, 5, {
      code: 'deployment_decision_conflict',
      path: relProposal,
      message: deployment.deployment_decision_conflict_reason ?? 'proposal 部署声明与 tasks.md [deploy] section 冲突',
      fix_hint: '需要部署 → tasks.md 增加 [deploy] section；无需部署 → 删除 [deploy] section 或把 proposal.md 部署影响改为「否」',
    });
  }
  // L5：部署方案覆盖（§2.90）——与 Plan Package 同一判定，不自行解析 tasks / delta / 部署方案；与冲突判定互相独立。
  const planCoverage = evaluateDeploymentPlanCoverage(root, proposalDir, deployment);
  if (planCoverage.status === 'missing') {
    pushViolation(acc, 5, {
      code: 'deployment_plan_missing',
      path: relProposal,
      message: DEPLOYMENT_PLAN_MISSING_MESSAGE,
      fix_hint: DEPLOYMENT_PLAN_MISSING_FIX_HINT,
    });
  } else if (planCoverage.status === 'reference_unresolved') {
    pushViolation(acc, 5, {
      code: 'deployment_plan_reference_unresolved',
      path: relProposal,
      message: describeUnresolvedDeploymentPlanReference(planCoverage),
      fix_hint: DEPLOYMENT_PLAN_REFERENCE_UNRESOLVED_FIX_HINT,
    });
  }

  // L7：仅 GUI 项目（resolver 判定 product_type ∈ GUI）
  const uiWarnings: ChangeLintWarning[] = [];
  const guiActive = moduleCtx.isGui;
  if (guiActive) {
    const structure = analyzeUiDeclarationStructure(proposalContent);
    if (!structure.ok) {
      if (structure.problem === 'ui_declaration_missing') {
        // §2.83：缺段降为警告 + 派生 ui_impact:false 安全默认——与 parseUiUxDeclaration 的
        // 「缺段 → false」口径合流（缺段派生值恒 false，天然不触发逐页对账分支）；merge 准入
        // 只读 violations，仅缺段警告的提案照常放行。在场但写坏（下方 else 分支）仍 fail-closed。
        uiWarnings.push({
          code: 'ui_declaration_missing',
          message: `${relProposal}：${structure.detail}（已按安全默认派生 ui_impact:false）`,
          fix_hint: '按脚手架骨架补回「## UI/UX 变更声明」段（fenced YAML：ui_impact 布尔、design_system_mode、pages 清单）；本次不动界面即如实写 ui_impact: false',
        });
      } else {
        pushViolation(acc, 7, {
          code: structure.problem,
          path: relProposal,
          message: structure.detail,
          fix_hint: '在 proposal.md 写入「## UI/UX 变更声明」段（fenced YAML：ui_impact 布尔、design_system_mode、pages 清单）',
        });
      }
    } else if (structure.ui_impact) {
      const outcome = evaluateUiPrototype(proposalDir);
      if (outcome.code !== 0) {
        const code = (CHANGE_LINT_VIOLATION_CODES as readonly string[]).includes(outcome.errorCode ?? '')
          ? outcome.errorCode as ChangeLintViolationCode
          : 'design_system_mode_invalid';
        pushViolation(acc, 7, {
          code,
          path: relProposal,
          message: outcome.reason,
          fix_hint: '按 ui-ux-first 可交付要求补齐：声明清单 == 产出文件（逐页非空）、design_system_mode 分档令牌规则',
        });
      }
    }
  }

  // L11：proposal「验收标准」段（§2.106.8）——解析与 verify 对账同源（parseAcceptanceCriteria）。
  // 缺段只警告（不计违规、不改退出码）；段在场时字段缺失 / 空值 / 占位 / 条目格式非法报违规。
  const acceptance = parseAcceptanceCriteria(proposalContent);
  const acceptanceWarnings: ChangeLintWarning[] = [];
  if (!acceptance.present) {
    acceptanceWarnings.push({
      code: 'acceptance_criteria_missing',
      message: `${relProposal}：缺少「验收标准」段（自动验收环境要求、平台限定用例、需要人参与的验收）`,
      fix_hint: '按 openlogos change 脚手架在「变更概述」之前补回「## 验收标准」段（自动验收环境要求、平台限定用例、需要人参与的验收），三个字段没有就写「无」',
    });
  } else {
    for (const problem of acceptance.problems) {
      const { message, fix_hint } = describeAcceptanceProblem(problem, relProposal);
      pushViolation(acc, 11, { code: 'acceptance_criteria_invalid', path: relProposal, message, fix_hint });
    }
  }

  // L12：proposal「受影响场景」段（§2.109.4）——可用性判定与 verify 同源（parseAffectedDeclaration）。
  // 缺段只警告；未填写（pending）、结构非法、理由为空、编号重复、场景不存在报违规；unknown 通过并提示。
  // §2.120.5：两条警告提示分层开启时提案级验收将判 FAIL（change-lint 不读取分层开关）。
  const affected = parseAffectedDeclaration(proposalContent, knownScenarioIds(root, proposalDir));
  const layeredWarnings: ChangeLintWarning[] = [];
  const AFFECTED_FIX_HINT = '在「受影响场景」段的 YAML 中：assessment 写 assessed（已逐个评估）或 unknown（无法评估，不猜测）；shared_change 写布尔值；scenarios 每项写已存在的场景编号 id 与非空 reason，编号不重复';
  if (affected.status === 'missing') {
    layeredWarnings.push({
      code: 'affected_scenarios_missing',
      message: `${relProposal}：缺少「受影响场景」段；分层验收开启时，提案级验收将判 FAIL（layered_declaration_unusable）`,
      fix_hint: '按 openlogos change 脚手架在「变更概述」之前补回「## 受影响场景」段（fenced YAML：schema、assessment、shared_change、scenarios）',
    });
  } else if (affected.status === 'invalid') {
    for (const problem of affected.problems) {
      pushViolation(acc, 12, {
        code: 'affected_scenarios_invalid',
        path: relProposal,
        message: `${relProposal}:${affected.line} 受影响场景段：${problem}`,
        fix_hint: AFFECTED_FIX_HINT,
      });
    }
  } else if (affected.status === 'scenario_unknown') {
    pushViolation(acc, 12, {
      code: 'affected_scenarios_invalid',
      path: relProposal,
      message: `${relProposal}:${affected.line} 受影响场景段引用了不存在的场景：${affected.unknownScenarioIds.join('、')}`,
      fix_hint: '只写已存在的场景编号（已合并的场景文档或测试用例文档，或本提案 deltas 中新建的场景）；写错的编号改正或删除',
    });
  } else if (affected.status === 'unknown') {
    layeredWarnings.push({
      code: 'affected_scenarios_unknown',
      message: `${relProposal}：受影响场景声明为「无法评估」（assessment: unknown）；分层验收开启时，提案级验收将判 FAIL。请逐个评估后改为 assessed，说不清波及范围时声明 shared_change: true`,
      fix_hint: '逐个评估后改为 assessment: assessed 并列出受影响场景；说不清波及范围时声明 shared_change: true（执行全部用例）',
    });
  }

  // §2.121.7（layered-two-tier-scope）：声明可用时，声明的场景中没有本提案 delta 的给出警告。
  // 「delta 触及」按逐份测试用例文档比较用例行（§2.109.5）：首次合并前与修正待应用时用上方 L4 同一次合成的
  // 合成前后字节；SPEC_MERGED 之后用已合并的测试变更集。不采用 verify 侧未合并时按文件名并入的回退。
  if (affected.status === 'usable' && affected.recognized.length > 0) {
    const touched = new Set<string>();
    for (const file of listDeltaMarkdown(join(proposalDir, 'deltas/prd/3-technical-plan/2-scenario-implementation'))) {
      const id = scenarioIdOfFile(file);
      if (id) touched.add(id);
    }
    if (!specCompleteRaw || amendCtx !== null) {
      const compared = new Set<string>();
      for (const state of testAfterStates) {
        const targetPath = state.target.targetPath;
        if (!targetPath.endsWith('-test-cases.md')) continue;
        const id = scenarioIdOfFile(targetPath);
        if (!id) continue;
        compared.add(targetPath);
        try {
          const one = buildTestChangeSet({ change: 'delta-touch', module: 'delta-touch', targets: [state.target] });
          if (one.changed_test_ids.length > 0 || one.removed_test_ids.length > 0) touched.add(id);
        } catch {
          // 合成后态无法比较（已由 L4 报违规）：不据此提示，避免在违规之上叠加派生警告
          touched.add(id);
        }
      }
      // 有 delta 却没有合成后态的测试用例文档（合成失败，已由 L4 报违规）：同样不据此提示
      for (const file of listDeltaMarkdown(join(proposalDir, 'deltas/test'))) {
        if (!file.endsWith('-test-cases.md')) continue;
        const id = scenarioIdOfFile(file);
        if (id && !compared.has(`logos/resources/test/${file}`)) touched.add(id);
      }
    } else {
      // SPEC_MERGED 之后：以已校验的测试变更集为证据逐份判断，无法比较合并前内容时不按文件名并入（评审 code-r1 F2）。
      // 测试变更集本身不可读或无效时由既有判据另行报告，这里按文件名并入，不在无效证据上叠加提醒。
      let read: ReturnType<typeof readTestChangeSet> | null = null;
      try {
        read = readTestChangeSet(root, proposalDir, { change: slug, module: moduleCtx.moduleId });
      } catch { read = null; }
      const ids = read && read.valid
        ? lintMergedDeltaTouchedScenarioIds(root, proposalDir)
        : layeredDeltaTouchedScenarioIds(root, proposalDir, 'invalid');
      for (const id of ids) touched.add(id);
    }
    const without = affected.recognized.map(item => item.id).filter(id => !touched.has(id)).sort();
    if (without.length > 0) {
      layeredWarnings.push({
        code: 'affected_scenarios_without_delta',
        path: relProposal,
        message: `受影响场景声明中的 ${without.join('、')} 没有本提案的 delta：完整档不会为它额外执行用例，简易档不评估受影响场景。只声明有 delta 的场景；确实受波及而没有改动规格或测试时，补对应的 delta，或声明 \`shared_change: true\``,
        fix_hint: '从「受影响场景」段删去没有 delta 的场景；确实受波及时补对应的规格或测试 delta，或声明 shared_change: true',
        scenarios: without,
      });
    }
  }

  // 主链路小节（§2.109.3）——读取与 verify 同源（readMainPathSet）；对象是测试文档的有效视图：
  // 已合并文档叠加本提案测试 delta 的合成后态（与上方 L4 同一合成结果）。问题一律为警告，不计违规。
  const mainPathOverrides = new Map<string, string>();
  // SPEC_MERGED 之后磁盘上的测试文档已是合并结果，不再叠加 delta（重放会把主链路小节算成两个）；
  // 修正待应用时以合并基线叠加修正后的 delta（与 L4 的阶段边界相同）。
  if (!specCompleteRaw || amendCtx !== null) {
    for (const state of testAfterStates) mainPathOverrides.set(state.target.targetPath, state.target.afterBytes.toString('utf8'));
  }
  const mainPath = readMainPathSet(root, mainPathOverrides);
  const mainPathLimit = readMainPathLimit(root);
  const verifyNote = mainPathLimit.layeredEnabled ? '；分层验收已开启，verify 会据此在执行测试之前判 FAIL' : '';
  for (const problem of mainPath.problems) {
    layeredWarnings.push({
      code: 'main_path_invalid',
      message: `${problem.file}:${problem.line} 主链路小节 ${problem.code}${problem.id ? `（${problem.id}）` : ''}${verifyNote}`,
      fix_hint: '主链路小节只能列本文档用例表中已定义、且不带 [manual] 的 UT/ST；每个列表项以用例 ID 开头；同一 ID 不重复；一个文档只有一个主链路小节',
    });
  }
  if (mainPath.ids.length > mainPathLimit.limit) {
    layeredWarnings.push({
      code: 'main_path_over_limit',
      message: `主链路用例共 ${mainPath.ids.length} 条，超过上限 ${mainPathLimit.limit}（verify.layered.main_path_max）${verifyNote}`,
      fix_hint: '精简主链路：只保留「坏了就等于产品不可用」且快而稳定的用例；确需更多时由用户调整 verify.layered.main_path_max',
    });
  }

  // L8：条目守恒（S37）——仅 mergeable+valid 的 `.md` 规格 delta（原型资产天然被 .md 过滤排除）；
  // 目标主文档不存在（全新文档）跳过；目标存在但不可读 → artifact_unreadable（操作级红线）。
  // SPEC_MERGED 后已没有 merge 前目标快照，拿 delta 再对最终目标做守恒会制造假阳性；纵深守恒必须发生在
  // merge 写 prompt 前。因此 post-merge 只运行 L9 的最终事实/P==T==D 检查，不重放 L8。
  const conservationWarnings: ChangeLintWarning[] = [];
  const sectionWriters = new Map<string, string[]>(); // `${targetRel}#${sectionLine}` → 写者 delta relPath 列表（code-r1 F1 跨文件单写者）
  // §2.50.7 A：改用权威判据——持 legacy MERGED 的提案此前被误判为「未 merge」并被重放 L8（假阳性）。
  const postMerge = hasSpecCompleteMarker(proposalDir);
  // 修正待应用（§2.69.4.4）时以合并基线为守恒前态照常执行；其余 post-merge 不重放。
  for (const entry of (postMerge && !amendCtx) ? [] : deltaEntries) {
    if (!(entry.mergeDisposition === 'mergeable' && entry.lintValidity === 'valid' && entry.relativePath.endsWith('.md'))) continue;
    // L4 已就 RENAMED 块形态报过违规：映射表不可信，再算守恒只会输出派生症状并与 L4 重复报同一码。
    if (renamedFormBroken.has(entry.relativePath)) continue;
    const targetRel = deltaTargetProjectPath(entry.relativePath);
    if (!targetRel) continue;
    const targetAbs = join(root, targetRel);
    let targetContent: string;
    if (amendCtx) {
      const prior = priorStateOf(targetRel);
      if (prior.frozen || prior.mode === 'CREATE' || prior.content === null) continue; // 基线不可读 / 新文件无守恒义务
      targetContent = prior.content;
    } else {
      if (!existsSync(targetAbs)) continue; // 新文件无守恒义务
      try {
        targetContent = readFileSync(targetAbs, 'utf-8');
      } catch {
        return { ok: false, errorCode: 'artifact_unreadable', message: `无法读取守恒目标主文档 ${targetRel}` };
      }
    }
    const relPath = `logos/changes/${slug}/${entry.relativePath}`;
    const content = deltaContents.get(entry.relativePath) ?? '';
    for (const v of evaluateDeltaConservation(content, targetContent, { knowledge: isKnowledgeTargetPath(targetRel) })) {
      // §2.73：守恒两码降级为警告；锚不可解析是**定位失败**而非守恒判断，保持违规——
      // 否则用户只会更晚在 merge 合成阶段看到同一个错误。
      // 例外（code-r1 F3）：修正待应用（§2.69.4.4）时，已合并需求「S09 增量修正与 change-lint 同判」与
      // UT-S09-443 要求「修正引入条目丢失」同判**拒绝**——以合并基线为前态的隐式删除升为违规，merge 准入
      // 据此拒绝。§2.73 的警告口径对首次合并逐字不变；`delta_removed_unknown_id` 不属条目丢失，仍为警告。
      if (v.code === 'delta_section_anchor_unresolvable' || (amendCtx && v.code === 'delta_implicit_id_removal')) {
        pushViolation(acc, 8, { code: v.code, path: relPath, message: v.message, fix_hint: v.fix_hint });
      } else {
        conservationWarnings.push({ code: v.code, message: `${relPath}：${v.message}`, fix_hint: v.fix_hint });
      }
    }
    for (const key of resolveModifiedSectionKeys(content, targetContent)) {
      const k = `${targetRel}#${key}`;
      sectionWriters.set(k, [...(sectionWriters.get(k) ?? []), relPath]);
    }
  }
  // code-r1 F1：跨 delta 文件的同一目标章节多写者 fail-closed——逐文件求值均相对合并前主文档，
  // 顺序应用时后一文件的整节替换会静默覆盖前一文件的写入；对每个涉事文件各报一条。
  for (const [k, writers] of sectionWriters) {
    if (writers.length < 2) continue;
    const [targetRel] = k.split('#');
    for (const relPath of writers) {
      conservationWarnings.push({
        code: 'delta_implicit_id_removal',
        message: `${relPath}：目标 ${targetRel} 的同一章节被 ${writers.length} 个 delta 文件的 MODIFIED 写入（${writers.join('、')}）——顺序应用下后写覆盖前写；每章节仅允许一个 MODIFIED 写者`,
        fix_hint: '把该章节的全部变更合并进单个 delta 文件的单个 MODIFIED 块（携带最终态整节全量内容）',
      });
    }
  }

  // §2.52.7 / 架构 §四十二.2：方言层被跳过必须可见，但不是违规——走 warnings，不影响 L4 通过与否。
  const sqlWarnings: ChangeLintWarning[] = nonMarkdownDegradations.map(notice => ({
    code: 'sql_dialect_precheck_skipped' as const,
    // §2.119.5：reason / tier 是校验入口的内部字段，公开输出仍只有 code / message / fix_hint 三项；
    // 原因从 message 读出，缺失项为空时写「无」。
    message: `${notice.path}：${notice.degradation.detail}（缺失：${notice.degradation.missing.join('、') || '无'}；已执行层级：${notice.degradation.tier}）`,
    fix_hint: sqlDegradationFixHint(notice.degradation),
  }));

  // ── L9 下游阻塞理由预检（§2.79）────────────────────────────────────────────
  // 回答的问题是「如果我现在报完成，下游会不会拒绝我」。判据**复用** next / status 的同一
  // deriver：lint 不得自建第二套阻塞判定（那正是本轮要消除的判据副本形态）。
  // 理由在当前阶段不成立、或判定器按设计不适用（结论为 null）时一律不报告——
  // 「不适用」不是负面结论（根规范 §2.2.1）。
  const blockWarnings: ChangeLintWarning[] = [];
  const stepReason = getProposalStepReason(proposalDir, undefined, tasksContent);
  if (stepReason === 'no_delta_spec_marker_missing') {
    // **待办步骤，不是缺陷**，故走 warning：该理由只在「纯代码提案尚未 no-delta merge」时成立，
    // 而那正是 merge 本身要消解的状态。merge 的准入判定就是本命令的 violations 全集，
    // 把它记成 violation 会让 merge 拒绝它自己要修的前置——自检入口反倒成了死锁源。
    // 可达性由 warning 通道满足（§2.79.2 的锚只要求「能被检出」，不要求严重度）。
    blockWarnings.push({
      code: 'no_delta_spec_marker_missing',
      message: `logos/changes/${slug}/：提案需要代码实现，但 spec-complete marker（SPEC_MERGED）尚未写入`,
      fix_hint: '对纯代码提案执行 openlogos merge <slug> 写入 no-delta SPEC_MERGED，再进入 plan-slices。',
    });
  }
  const sliceState = deriveSliceVerificationState(root, proposalDir, {
    change: slug, module: moduleCtx.moduleId,
  });
  const sliceReason = sliceState?.reason ?? null;
  if (sliceReason && sliceReason !== 'code_change_requires_real_test_ids') {
    const manifestPath = `logos/changes/${slug}/TEST_SLICE_MANIFEST.json`;
    // 违规明细原样带出：逐条保留 validator 的 code / path / message / fix_hint。
    // JSON 指针拼在项目相对路径之后（形如 `<manifest>#$.slices[0].owned_test_ids`），
    // 既满足 lint 的「path 为项目相对路径」契约，又不丢失定位精度。
    const details = sliceState?.violations ?? [];
    const rows = details.length > 0 ? details : [{
      code: sliceReason, path: '$', message: `下游判定为 ${sliceReason}`,
      fix_hint: '按 next 的恢复指引重跑 openlogos slice plan --file <slices.json>。',
    }];
    for (const item of rows) {
      const path = `${manifestPath}#${item.path}`;
      if (sliceReason === 'test-slice-manifest-stale') {
        // 指纹漂移是审计观察，不进流程分支（§2.68.4）：走 warnings，不改退出码。
        blockWarnings.push({
          code: 'test-slice-manifest-stale',
          message: `${path}：${item.message}`,
          fix_hint: item.fix_hint,
        });
        continue;
      }
      pushViolation(acc, 9, {
        code: sliceReason as ChangeLintViolationCode,
        path, message: item.message, fix_hint: item.fix_hint,
      });
    }
  }

  // L10 企业知识（S45）：启用条件不满足时不读任何知识文件、不登记检查项行（零漂移）。
  const knowledgeLayer = evaluateKnowledgeLayer({
    root, slug, deltaEntries, deltaContents, priorStateOf, specCompleteRaw, amendCtx,
  });
  for (const v of knowledgeLayer.violations) pushViolation(acc, 10, v);

  // 全序稳定排序：①检查项 L1→L8；②path 字典序；③源位置出现序；④code；⑤message
  const sorted = [...acc.violations].sort((a, b) => {
    if (a.check_layer !== b.check_layer) return a.check_layer - b.check_layer;
    if (a.path !== b.path) return a.path < b.path ? -1 : 1;
    const sa = acc.order.get(a)!;
    const sb = acc.order.get(b)!;
    if (sa !== sb) return sa - sb;
    if (a.code !== b.code) return a.code < b.code ? -1 : 1;
    return a.message < b.message ? -1 : a.message > b.message ? 1 : 0;
  });

  const mergeableCount = deltaEntries.filter(e => e.mergeDisposition === 'mergeable').length;
  const invalidCount = deltaEntries.filter(e => e.lintValidity === 'invalid').length;
  const mdDeltaCount = deltaEntries.filter(e => e.mergeDisposition === 'mergeable' && e.relativePath.endsWith('.md')).length;
  // 计数侧与呈现侧的同源点：两者都按 violation 本体的 `check_layer` 归层（S35 契约一）。
  const countFor = (check: number) => sorted.filter(v => v.check_layer === check).length;

  const checks: { id: number; label: string; violations: number }[] = [
    { id: 0, label: 'Plan Package 完成合同', violations: countFor(0) },
    { id: 1, label: 'tasks.md 结构可解析', violations: countFor(1) },
    { id: 2, label: '[code] 标题在场（空段占位合法）', violations: countFor(2) },
    { id: 3, label: '测试证据在场（分阶段证据模型）', violations: countFor(3) },
    { id: 4, label: `delta 段标记与脱模板（${mdDeltaCount} 个 .md delta）`, violations: countFor(4) },
    { id: 5, label: '部署决策一致', violations: countFor(5) },
    { id: 6, label: `delta 路径合法（${mergeableCount} mergeable / ${invalidCount} invalid）`, violations: countFor(6) },
    ...(guiActive ? [{ id: 7, label: 'UI 声明结构合法', violations: countFor(7) }] : []),
    { id: 8, label: '条目守恒（ID 隐式删除拦截）', violations: countFor(8) },
    { id: 9, label: '下游阻塞理由预检（ProposalBlockReason 全覆盖）', violations: countFor(9) },
    ...(knowledgeLayer.enabled ? [{ id: 10, label: '企业知识（结构 / 引用 / 重号）', violations: countFor(10) }] : []),
    ...(acceptance.present ? [{ id: 11, label: '验收标准段格式', violations: countFor(11) }] : []),
    ...(affected.status !== 'missing' ? [{ id: 12, label: '受影响场景声明', violations: countFor(12) }] : []),
  ];

  // 决策记录 warning（S38，delta-r1 F4）：独立通道，不影响 pass / exit code / violations 枚举。
  // 按 §3.15 稳定排序（code 后 message）；本命令仅一种 warning code，排序为恒等。
  const hasDecisionsDeltaEntry = deltaEntries.some(e => e.category === 'decisions' && e.mergeDisposition === 'mergeable');
  const warnings = [...computeDecisionRecordWarnings(proposalContent, tasksContent, hasDecisionsDeltaEntry), ...computeChangeTypeLayerWarnings(proposalContent, deltaEntries), ...sqlWarnings, ...conservationWarnings, ...blockWarnings, ...uiWarnings, ...knowledgeLayer.warnings, ...acceptanceWarnings, ...layeredWarnings]
    .sort((a, b) => (a.code !== b.code ? (a.code < b.code ? -1 : 1) : (a.message < b.message ? -1 : a.message > b.message ? 1 : 0)));

  return {
    ok: true, slug, violations: sorted, warnings, checks, plan_package: planPackage,
    ...(postMerge ? {
      test_change_set: readTestChangeSet(root, proposalDir, {
        change: slug,
        module: moduleCtx.moduleId,
      }),
    } : {}),
  };
}

/**
 * 活跃提案的知识与场景候选状态（knowledge-direct-intake，功能规格 §2.103.4 的 `proposal_view` 与判据 9 的配对视图）。
 * 与 L10 同一阶段判定与合成器：未合并 = 磁盘叠加 delta；已合并且无待应用修正 = 落盘（`replay=false`）；
 * 待应用修正 = 合并基线叠加修正 delta。不读锁——调用方（`knowledge apply`）已持写锁。
 * 提案目录不存在时返回 null（视为无活跃提案）；提案存在但产物不可读时抛 {@link ProposalKnowledgeUnreadableError}
 * ——调用方不得把「视图不可计算」当作「无提案」（code-r1 F3）。
 */
export class ProposalKnowledgeUnreadableError extends Error {
  constructor(public readonly slug: string, public readonly artifact: string, detail: string) {
    super(`无法计算活跃提案 ${slug} 的知识候选状态：logos/changes/${slug}/${artifact} 不可读（${detail}）`);
    this.name = 'ProposalKnowledgeUnreadableError';
  }
}

export function computeProposalKnowledgeState(root: string, slug: string): KnowledgeCandidateState | null {
  const proposalDir = join(root, 'logos', 'changes', slug);
  if (!existsSync(proposalDir)) return null;
  const deltaEntries = classifyProposalDeltas(proposalDir);
  const broken = deltaEntries.find(e => e.ioError);
  if (broken) throw new ProposalKnowledgeUnreadableError(slug, broken.relativePath, String(broken.ioError));
  const deltaContents = new Map<string, string>();
  for (const entry of deltaEntries) {
    if (!entry.contentProbeEligible) continue;
    try { deltaContents.set(entry.relativePath, readFileSync(join(proposalDir, entry.relativePath), 'utf-8')); }
    catch (e) { throw new ProposalKnowledgeUnreadableError(slug, entry.relativePath, e instanceof Error ? e.message : String(e)); }
  }
  const specCompleteRaw = hasSpecCompleteMarker(proposalDir);
  // code-r2 / code-r3 F3：阶段证据（合并标记）读取失败 ≠ 「旧标记 / 无待应用修正」——由阶段解析器以 strict 模式
  // 在**同一次**读取中传播错误（不另做一次可读性预检），否则待应用修正新增的知识会被漏判。
  // 内容可读但不是带合并基线的新形态（legacy 标记）仍按无待应用修正处理。
  let amendCtx: ReturnType<typeof resolvePendingAmendContext> = null;
  if (specCompleteRaw) {
    try {
      amendCtx = resolvePendingAmendContext(root, proposalDir, { strict: true });
    } catch (e) {
      throw new ProposalKnowledgeUnreadableError(slug, SPEC_MERGED_MARKER, e instanceof Error ? e.message : String(e));
    }
  }
  const priorStateOf = (targetPath: string): PriorTargetState => {
    if (!specCompleteRaw) {
      const abs = join(root, ...targetPath.split('/'));
      if (!existsSync(abs)) return { frozen: false, mode: 'CREATE', content: null, readable: true };
      try { return { frozen: false, mode: 'MODIFY', content: readFileSync(abs, 'utf-8'), readable: true }; }
      catch { return { frozen: false, mode: 'MODIFY', content: null, readable: false }; }
    }
    if (!amendCtx) return { frozen: true };
    const state = amendCtx.beforeOf(targetPath);
    if (state === 'unknown') return { frozen: true };
    return { frozen: false, mode: state.mode, content: state.content, readable: true };
  };
  return computeKnowledgeCandidateState({ root, slug, deltaEntries, deltaContents, priorStateOf, specCompleteRaw, amendCtx }, { force: true });
}
