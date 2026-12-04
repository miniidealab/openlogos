import { existsSync, readFileSync, writeFileSync, appendFileSync, linkSync, unlinkSync, readdirSync, statSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { parseStrictTimestampMs } from './timestamp.js';
import {
  VERIFY_PASS_MARKER, SLICES_APPROVED_MARKER, PLAN_APPROVED_MARKER, hasSpecCompleteMarker,
} from './proposal-markers.js';
// 循环导入（安全性见 detectProposalStep 注释）：仅函数声明跨界调用、无顶层跨界求值。
import { detectMintedStepViaFlow } from './flow-derive.js';

import { join, resolve } from 'node:path';
import { listFiles } from './list-files.js';
import {
  authorityScan, extractUniqueAuthoritySection, isTableDelimiterRow, tableRowCells, scanHeadingRecords,
} from './markdown-scan.js';
import { classifyProposalDeltas, listEvidenceTestDeltaFiles } from './delta-classify.js';
// ModuleInfo 仅作类型使用，type-only 引入不构成运行时循环依赖。
import type { ModuleInfo } from '../commands/status.js';
import { deriveSliceVerificationState } from './test-slice-manifest.js';
import { DEPLOYMENT_IMPACT_FIELDS, PLAN_SECTION_REGISTRY, evaluateProposalStructure, parseEnglishYesNo } from './plan-package-contract.js';
import { isDefaultEnvReasonPlaceholder } from '../i18n.js';
import type { CompletionIssue, PlanPackageEvaluation } from './plan-package-contract.js';
import { evaluatePlanPackage } from './plan-package.js';
import { deriveManagedAssetsDiagnostic, readBundledAssetManifest, type ManagedAssetsDiagnostic } from './asset-manifest.js';
import { isAcceptedTestId, stripFirstCellManualMarker, testIdScanRe } from './test-id.js';

export type ProposalStep =
  | 'writing'
  | 'ready-to-delta'
  | 'delta-writing'
  | 'ready-to-merge'
  | 'merge-generated'
  | 'spec-complete-required'
  | 'test-id-required'
  | 'ready-to-implement'
  | 'coding'
  | 'ready-to-verify'
  | 'verify-passed'
  | 'verify-failed'
  | 'ready-to-deploy'
  | 'deploy-done'
  | 'ready-to-smoke'
  /** smoke-manual-acceptance（§2.107.8）：DEPLOY_DONE 对应部署最近一条 smoke 记录为 pending。 */
  | 'awaiting-manual-acceptance'
  | 'smoke-passed'
  | 'smoke-failed'
  | 'implementing'
  | 'in-progress';

export type DeploymentDecisionSource = 'proposal' | 'tasks' | 'module-default' | 'legacy-fallback';

export interface ProposalDeploymentDecision {
  deployment_required: boolean | null;
  smoke_required: boolean | null;
  deployment_reason: string | null;
  deployment_decision_source: DeploymentDecisionSource;
  deployment_decision_conflict: boolean;
  deployment_decision_conflict_reason: string | null;
  deployment_warnings: string[];
}

export type DeploymentProgressStatus = 'pending' | 'done' | 'empty' | 'unavailable';

export interface DeploymentProgress {
  checked: number;
  total: number;
  percent: number;
  status: DeploymentProgressStatus;
  label: string;
}

export interface DeploymentDocument {
  path: string;
  name: 'tasks.md';
  exists: boolean;
}

export interface TaskItem {
  checked: boolean;
  text: string;
}

export interface CodePlanningDiagnostic {
  reason: 'tasks-code-section-missing' | 'slices-not-planned';
  tasksPath: string;
  remediation: string;
}

/**
 * 阻塞理由全集——**运行期数组是类型的唯一来源**（`ProposalBlockReason` 由它派生）。
 *
 * 一致性锚（§2.79.2）以本数组为遍历源断言「每条理由都有可达的自检入口」：因为类型即数组，
 * 新增理由必然进入遍历，未接线时锚挂红。禁止在别处复制一份理由名单——那会让锚失去判别力，
 * 把机器检查退化回「记得同步」的纪律。
 */
export const PROPOSAL_BLOCK_REASONS = [
  'no_delta_spec_marker_missing',
  'code_change_requires_real_test_ids',
  'test-slice-manifest-missing',
  'test-slice-manifest-invalid',
  'test-slice-manifest-stale',
  'test-slice-manifest-unsupported',
  'test-slice-assignment-ambiguous',
  'slice-task-state-inconsistent',
] as const;

export type ProposalBlockReason = typeof PROPOSAL_BLOCK_REASONS[number];

export type TasksExecutionScope = 'delta' | 'deploy' | 'code' | 'none';

export interface PlanState {
  plan_ready: boolean;
  plan_gate_pending: boolean;
  plan_approved: boolean;
  tasks_template_filled: boolean;
  tasks_execution_done: number;
  tasks_execution_total: number;
  tasks_execution_scope: TasksExecutionScope;
  plan_package: PlanPackageEvaluation;
  completion_contract_version: string;
  completion_issues: CompletionIssue[];
  proposal_filled: boolean;
  tasks_plan_filled: boolean;
  tasks_code_required: boolean;
  tasks_code_slices_filled: boolean;
  managed_assets: ManagedAssetsDiagnostic;
  diagnostic?: string;
}

export const MERGE_SUPPORTED_DELTA_DIRS = ['prd', 'api', 'database', 'scenario', 'test', 'decisions', 'knowledge', 'spec', 'skills'] as const;
export {
  PLAN_APPROVED_MARKER, SPEC_MERGED_MARKER, LEGACY_MERGED_MARKER, VERIFY_PASS_MARKER, HISTORICAL_MARKERS,
  hasSpecCompleteMarker,
} from './proposal-markers.js';
// split-slice-planner-stage：slice-exit 门被 --auto 消费后的状态源（类比 PLAN_APPROVED）。
export { SLICES_APPROVED_MARKER } from './proposal-markers.js';

const DEPLOYMENT_BOOLEAN_TEMPLATE_FIELDS = [
  '是否需要部署',
  '是否涉及数据迁移',
  '是否需要回滚预案',
  '是否需要 smoke',
];

const DEPLOYMENT_FIELD_PLACEHOLDERS: Record<string, string> = {
  部署原因: '[说明为什么需要或不需要部署]',
  影响环境: '[本地 / 测试 / 预发 / 生产 / 无]',
};

function isTemplateBooleanChoice(value: string | null): boolean {
  return value !== null && /^是\s*\/\s*否$/.test(value.trim());
}

export function isDeploymentSectionTemplateFilled(content: string): boolean {
  const sectionResult = extractUniqueAuthoritySection(content, '部署影响');
  if (sectionResult.status === 'missing') return true;
  if (sectionResult.status === 'duplicate' || sectionResult.content === null) return false;
  const section = sectionResult.content;

  if (hasDuplicateDeploymentFields(section)) return false;

  for (const label of DEPLOYMENT_BOOLEAN_TEMPLATE_FIELDS) {
    if (isTemplateBooleanChoice(parseChineseField(section, label))) {
      return false;
    }
  }

  for (const [label, placeholder] of Object.entries(DEPLOYMENT_FIELD_PLACEHOLDERS)) {
    if (parseChineseField(section, label) === placeholder) {
      return false;
    }
  }
  // default-deploy-env-and-spec-debt（§2.125.1）：脚手架按提案默认环境写入的「部署原因」占位同样视为未填写
  if (isDefaultEnvReasonPlaceholder(parseChineseField(section, '部署原因'))) return false;

  return true;
}

export function isProposalTemplateFilled(content: string): boolean {
  const normalized = content.trim();
  if (!normalized) return false;
  // 新 scaffold 走 Plan Package evaluator；旧已启动提案保留缺 deployment
  // canonical 章节的读取兼容，避免因 CLI 升级直接回退 writing。
  const strictFilled = evaluateProposalStructure(normalized).length === 0;
  const legacyFilled = normalized.includes('## 变更原因')
    && normalized.includes('## 变更类型')
    && normalized.includes('## 变更范围')
    && normalized.includes('## 变更概述')
    && !normalized.includes('[为什么要做这个变更？')
    && !normalized.includes('[需求级 / 设计级 / 接口级 / 代码级]')
    && !normalized.includes('[列表]')
    && !normalized.includes('[用 1-3 段话概述具体改什么]')
    && isDeploymentSectionTemplateFilled(normalized);
  const baseFilled = strictFilled || legacyFilled;
  if (!baseFilled) return false;
  // §2.74.1：proposal 是否填好，只看结构与部署声明；决策澄清是文档，不参与该谓词。
  return true;
}

export function isTasksTemplateFilled(content: string): boolean {
  const normalized = content.trim();
  if (!normalized) return false;
  const placeholderLines = [
    '- [ ] 更新需求文档的场景和验收条件',
    '- [ ] 更新产品设计文档的功能规格',
    '- [ ] 更新原型',
    '- [ ] 更新场景时序图',
    '- [ ] 更新 API YAML',
    '- [ ] 更新 DB DDL',
    '- [ ] 更新 API 编排测试用例',
    '- [ ] 实现代码变更',
    '- [ ] Update requirements scenarios and acceptance criteria',
    '- [ ] Update product design feature specs',
    '- [ ] Update prototypes',
    '- [ ] Update scenario sequence diagrams',
    '- [ ] Update API YAML',
    '- [ ] Update DB DDL',
    '- [ ] Update API orchestration test cases',
    '- [ ] Implement code changes',
  ];
  // §12.7 的 auto-reset 把 `[code]` 段重置为 CODE_SECTION_RESET_PLACEHOLDER，其中文取值恰好也在
  // 上面的脚手架占位清单中。同一字面量在两处含义相反：在 [code] 段它是**正确的重置后状态**，
  // 在其它段才是「模板未替换」。因此本判据只扫描 [code] 段之外的行——否则流程自愈的产物会被
  // 判为不合规，构成 §四十一.1 的门禁不可满足（merge 准入消费本判据后即暴露）。
  const codeSection = extractCodeSectionRaw(normalized);
  const scanned = codeSection ? normalized.replace(codeSection, '') : normalized;
  const lines = new Set(scanned.split(/\r?\n/).map(line => line.trim()));
  return !placeholderLines.some(line => lines.has(line));
}

/**
 * split-slice-planner-stage / fix-next-node-slice-exit-frontier：
 * `[code]` section 是否已脱模板（== flow `tasks_code_filled` 谓词）——slice-planner 已写出真实切片清单。
 * 判据：`## [code]` section 含 ≥1 个 checkbox 条目，且其文本非模板占位（`[切片清单占位]` / `实现代码变更` / `Implement code changes`）。
 * 供 `resolveNextNode` 对 `ready-to-implement` 前沿二分（未脱模板 → `plan-slices` 节点；已脱模板 → `slice-exit` 门）。
 */
const CODE_SECTION_PLACEHOLDERS = new Set([
  '[切片清单占位]',
  '实现代码变更',
  'Implement code changes',
]);

export function isTasksCodeFilled(content: string): boolean {
  return extractTaskSectionItems(content, 'code')
    .some(item => item.text.trim() !== '' && !CODE_SECTION_PLACEHOLDERS.has(item.text.trim()));
}



function hasTestDeltaSignal(proposalDir: string, tasksContent: string): boolean {
  if (/\bdeltas\/test\//.test(tasksContent) && testIdScanRe().test(tasksContent)) {
    return true;
  }

  for (const file of listFiles(join(proposalDir, 'deltas', 'test'))) {
    const fullPath = join(proposalDir, 'deltas', 'test', file);
    try {
      if (testIdScanRe().test(readFileSync(fullPath, 'utf-8'))) {
        return true;
      }
    } catch {
      // 忽略不可读文件；listFiles 已过滤普通文件，此处只兜底竞态。
    }
  }
  return false;
}

function proposalDeclaresCodeRequired(content: string): boolean {
  return /(?:代码级|code-level|code\s+level|业务代码|实现代码|代码实现|runner|reporter)/i.test(content);
}

function proposalDeclaresNoCode(content: string): boolean {
  return /(?:无需代码|无代码|纯文档|不涉及代码|no\s+code|docs-only|documentation-only)/i.test(content);
}

export function isCodeRequiredForProposal(
  proposalDir: string,
  tasksContent?: string,
  sections?: Record<string, { checked: number; total: number }> | null,
): boolean {
  const taskText = tasksContent ?? (existsSync(join(proposalDir, 'tasks.md'))
    ? readFileSync(join(proposalDir, 'tasks.md'), 'utf-8') : '');
  const parsedSections = sections ?? parseTaskSections(taskText);
  if (parsedSections?.code) return true;

  const proposalContent = existsSync(join(proposalDir, 'proposal.md'))
    ? readFileSync(join(proposalDir, 'proposal.md'), 'utf-8') : '';

  const testDeltaRequiresCode = hasTestDeltaSignal(proposalDir, taskText);
  if (testDeltaRequiresCode) return true;
  if (proposalDeclaresNoCode(proposalContent)) return false;
  return proposalDeclaresCodeRequired(proposalContent);
}

function readIfExists(path: string): string {
  return existsSync(path) ? readFileSync(path, 'utf-8') : '';
}

// ── S35 change-lint 前置重构①：结构化 test-id evaluator（lint 与 flow-derive 同源，严禁第二份判据）──

/**
 * ID 闭合文法兼容基线：现行宽语法的锚定整串版（spec §2.30，与 TEST_CASE_ID_PATTERN 同构、仅改整串锚定）。
 * r4 F20：点号仅允许作段内分隔（如 `01.1`）——候选以 `.` 开头/结尾或含空 dot 段（`xx.`、`a..b`）不构成 ID，
 * 否则 `UT-S99-xx.` 的尾段变成 `xx.`、绕过占位黑名单的整段精确匹配。
 */
export { TEST_ID_ANCHORED_RE } from './test-id.js';
// 完整接纳规则（兼容基线 + 减法拒绝①通配 + 减法拒绝②占位尾段）自 fix-table-test-id-manual-marker
// 起归语法权威 test-id.ts 单点承载——表格行级读法与语义变更集共用同一结论（code-r1 F2），
// 本模块只转发，不再持有第二份黑名单。
export { isAcceptedTestId } from './test-id.js';

/**
 * 权威 test-id parser（spec §2.30）：按词法边界切候选（空白/反引号/除 `-` `.` `*` `?` 方括号外的标点），
 * 候选必须整串满足兼容基线文法；含通配字符或占位尾段的候选整体拒绝、前缀不采信。
 */
export function parseTestCaseIds(text: string): string[] {
  const ids: string[] = [];
  // 候选 = [A-Za-z0-9.-] 加上须整体拒绝的通配字符 [*?[\]] 的最长连续段；其余字符（空白/反引号/中英文标点）均为边界。
  for (const raw of text.match(/[A-Za-z0-9.*?[\]-]+/g) ?? []) {
    // r4 F20：候选首尾的点号是句末/边界标点、不是 ID 组成部分——先规范化剥除再整串判定：
    // `UT-S99-xx.` 规范化为 `UT-S99-xx` 后照常命中占位黑名单；`见 UT-S09-02.` 的合法 ID 不因句末点号丢失。
    const candidate = raw.replace(/^\.+|\.+$/g, '');
    if (isAcceptedTestId(candidate)) ids.push(candidate);
  }
  return ids;
}

/** 约定的 ID 列表头（code-r2 F5）：表格首列表头必须是 ID / 用例 ID / 用例ID 才构成测试规格 ID 列。 */
export const TEST_ID_HEADER_RE = /^(?:用例\s*)?id$/i;

/**
 * 从 markdown **真实测试规格表格**的结构化 ID 列（首列）提取已定义测试 ID（code-r1 F5 / r2 强化）：
 * 权威掩码剔除代码围栏、缩进代码块与 HTML 注释；只认「表头行 + delimiter 行 + 数据行」的完整
 * 表格块（兼容无首尾 pipe），且要求 delimiter 与表头列数一致、**首列表头 ∈ {ID, 用例 ID}**——
 * 孤立 pipe 行、散文/覆盖清单、注释/缩进示例中的 token、非 ID 列普通表格均不构成存在性。
 */
export function extractStructuredTestIds(content: string): string[] {
  const lines = content.split(/\r?\n/);
  const scan = authorityScan(lines);
  const ids: string[] = [];
  let i = 0;
  while (i < lines.length) {
    if (scan.masked[i] || !scan.text[i].includes('|')) { i++; continue; }
    let j = i;
    while (j < lines.length && !scan.masked[j] && scan.text[j].includes('|')) j++;
    const block = scan.text.slice(i, j);
    if (block.length >= 3 && isTableDelimiterRow(block[1])) {
      const header = tableRowCells(block[0]);
      const delimiter = tableRowCells(block[1]);
      if (header.length > 0 && header.length === delimiter.length && TEST_ID_HEADER_RE.test(header[0])) {
        for (const row of block.slice(2)) {
          // r3 F19：按 GFM 语义稳定提取首 cell（tableRowCells 已处理 \| 转义与 code span 内管道）；
          // 描述列的额外/缺失 cell 不否定首列 ID——corpus 零收窄契约优先。
          const cells = tableRowCells(row);
          // 首格剥离经语法权威单点（覆盖 [manual/<平台>] 变体，此前的字面 [manual] 剥离漏掉平台形态）。
          const first = stripFirstCellManualMarker(cells[0] ?? '');
          if (isAcceptedTestId(first)) ids.push(first);
        }
      }
    }
    i = j;
  }
  return ids;
}

export type TestEvidenceStage = 'plan' | 'spec-complete' | 'slice';

/**
 * 证据等级阶段分类（spec §2.30 分类函数，输入 = marker × tasks.md 机器事实）。
 * `[delta]` 勾选度计数基**仅含任务文字带 `deltas/` 目标路径的 delta 产出条目**——
 * 非 delta / merge-time checkbox 不参与计数（防延后元数据任务把 delta 完成态压回 plan 级）。
 */
export function classifyTestEvidenceStage(proposalDir: string, tasksContent?: string): TestEvidenceStage {
  // 注意：本函数不用裸 `return '<literal>'`（UT-S11-55 注册表 lint 全形态扫描 return 字面量），
  // 一律经变量赋值返回；stage 值非 ProposalStep，不进 step-registry。
  let stage: TestEvidenceStage = 'plan';
  if (hasSpecCompleteMarker(proposalDir)) {
    stage = 'slice';
  } else {
    const taskText = tasksContent ?? readIfExists(join(proposalDir, 'tasks.md'));
    const sections = parseTaskSections(taskText);
    if (sections && Object.prototype.hasOwnProperty.call(sections, 'delta')) {
      const deltaProducing = extractTaskSectionItems(taskText, 'delta').filter(i => i.text.includes('deltas/'));
      if (deltaProducing.length > 0 && deltaProducing.every(i => i.checked)) stage = 'spec-complete';
    }
  }
  return stage;
}

export interface ReuseDeclarationEntry {
  line: string;
  id: string | null;
  problem: 'syntax' | 'not-found' | 'duplicate' | null;
}

export interface ReuseDeclarationResult {
  present: boolean;
  entries: ReuseDeclarationEntry[];
  validIds: string[];
  allValid: boolean;
}

/**
 * 解析 proposal.md 中标题精确为 `## 复用测试 ID` 的复用声明小节（固定语法：每行 `- <ID> — <一句话用途>`）。
 * 逐项判定：语法非法 / ID 不存在于已合并结构化 ID 列 / 重复，各标注 problem；合法项不因此失效但小节整体不判过。
 */
export function parseReuseDeclaration(proposalContent: string, mergedIds: Set<string>): ReuseDeclarationResult {
  const lines = proposalContent.split(/\r?\n/);
  const scan = authorityScan(lines);
  // code-r1 F11（r2 强化）：标题只认权威掩码外（围栏/缩进代码/HTML 注释之外）的精确二级 heading。
  const start = lines.findIndex((_, i) => !scan.masked[i] && scan.text[i].trim() === '## 复用测试 ID');
  if (start === -1) return { present: false, entries: [], validIds: [], allValid: false };

  const entries: ReuseDeclarationEntry[] = [];
  const seen = new Set<string>();
  const validIds: string[] = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (!scan.masked[i] && /^##\s/.test(scan.text[i])) break;
    if (scan.masked[i]) continue; // 掩码内容不参与解析
    const line = scan.text[i];
    if (line.trim() === '') continue;
    if (!line.trim().startsWith('- ')) {
      // F11：声明段内除空行外的每个内容行都必须符合固定列表语法——非列表正文行报 syntax。
      entries.push({ line: line.trim(), id: null, problem: 'syntax' });
      continue;
    }
    const m = line.trim().match(/^-\s+(\S+)\s+—\s+(.+)$/);
    if (!m || !isAcceptedTestId(m[1])) {
      entries.push({ line: line.trim(), id: null, problem: 'syntax' });
      continue;
    }
    const id = m[1];
    if (seen.has(id)) {
      entries.push({ line: line.trim(), id, problem: 'duplicate' });
      continue;
    }
    seen.add(id);
    if (!mergedIds.has(id)) {
      entries.push({ line: line.trim(), id, problem: 'not-found' });
      continue;
    }
    entries.push({ line: line.trim(), id, problem: null });
    validIds.push(id);
  }
  const allValid = entries.length > 0 && entries.every(e => e.problem === null);
  return { present: true, entries, validIds, allValid };
}

/** 读取已合并 `logos/resources/test/**` 全部结构化 ID 列（仅用于复用声明的存在性校验）。 */
export function readMergedStructuredTestIds(proposalDir: string): Set<string> {
  const mergedTestDir = join(proposalDir, '..', '..', 'resources', 'test');
  const ids = new Set<string>();
  for (const file of listFiles(mergedTestDir)) {
    if (!file.endsWith('.md')) continue;
    try {
      for (const id of extractStructuredTestIds(readFileSync(join(mergedTestDir, file), 'utf-8'))) ids.add(id);
    } catch { /* 不可读文件不构成存在性 */ }
  }
  return ids;
}

export interface TestIdEvidenceResult {
  stage: TestEvidenceStage;
  /** 本提案在当前证据等级下是否解析到可采信证据。 */
  evidenceOk: boolean;
  /** 复用声明逐行问题（存在即为 L3 violation）。 */
  reuse: ReuseDeclarationResult;
  /**
   * L3 唯一总判定（code-r1 F10）：evidenceOk 且复用声明（若存在）零非法项。
   * lint 与 flow-derive 均只消费本字段——不得各自拼装 pass/fail（同判据同结论）。
   */
  pass: boolean;
}

/**
 * 分阶段测试证据模型（spec §2.30，proposal-scoped）：
 * - slice：曾有测试 delta → 只读本提案 deltas/test/** 映射到的已合并目标文件结构化 ID 列；否则只认合法复用清单。
 *   **禁止扫描 logos/resources/test/ 全目录**（全局无关 ID 不构成本提案证据）。
 * - spec-complete：从本提案已产出 deltas/test/ 文件的结构化 ID 列或经校验复用清单解析。
 * - plan（有 [delta]）：任务规划了 deltas/test/ 目标，或合法复用清单。
 * - plan（无 [delta]，纯代码提案）：复用清单或已存在 deltas/test/ 文件。
 */
export function evaluateTestIdEvidence(proposalDir: string, tasksContent?: string): TestIdEvidenceResult {
  const taskText = tasksContent ?? readIfExists(join(proposalDir, 'tasks.md'));
  const proposalContent = readIfExists(join(proposalDir, 'proposal.md'));
  const stage = classifyTestEvidenceStage(proposalDir, taskText);
  const reuse = parseReuseDeclaration(proposalContent, readMergedStructuredTestIds(proposalDir));
  const reuseEvidence = reuse.present && reuse.allValid && reuse.validIds.length > 0;

  // code-r1 F6：测试 delta 清单来自共享分类器——只有 mergeable 且路径合法的条目才可贡献证据
  // （隐藏文件、unknown/reference、symlink 逃逸等被 L6 忽略/判非法的条目不构成 plan/spec-complete/slice 证据）。
  const deltaTestDir = join(proposalDir, 'deltas', 'test');
  const deltaTestFiles = listEvidenceTestDeltaFiles(proposalDir);

  const structuredIdsFrom = (paths: string[]): number => {
    let count = 0;
    for (const p of paths) {
      try {
        count += extractStructuredTestIds(readFileSync(p, 'utf-8')).length;
      } catch { /* 不可读不计入证据 */ }
    }
    return count;
  };

  let evidenceOk: boolean;
  if (stage === 'slice') {
    if (deltaTestFiles.length > 0) {
      const mergedTargets = deltaTestFiles.map(f => join(proposalDir, '..', '..', 'resources', 'test', f));
      evidenceOk = structuredIdsFrom(mergedTargets) > 0 || reuseEvidence;
    } else {
      evidenceOk = reuseEvidence;
    }
  } else if (stage === 'spec-complete') {
    evidenceOk = structuredIdsFrom(deltaTestFiles.map(f => join(deltaTestDir, f))) > 0 || reuseEvidence;
  } else {
    const sections = parseTaskSections(taskText);
    const hasDeltaSection = sections !== null && Object.prototype.hasOwnProperty.call(sections, 'delta');
    if (hasDeltaSection) {
      const plansTestDelta = extractTaskSectionItems(taskText, 'delta').some(i => i.text.includes('deltas/test/'));
      evidenceOk = plansTestDelta || reuseEvidence;
    } else {
      evidenceOk = deltaTestFiles.length > 0 || reuseEvidence;
    }
  }

  // code-r1 F10：唯一总判定——合法替代证据不得掩盖非法复用声明（lint 与 flow-derive 同判据同结论）。
  const reuseClean = reuse.entries.every(e => e.problem === null);
  return { stage, evidenceOk, reuse, pass: evidenceOk && reuseClean };
}

export function hasRealTestIdsForProposal(proposalDir: string, tasksContent?: string): boolean {
  // S35 显式语义收紧之一：flow-derive `test-id-required` 改为共享结构化 evaluator 的打包调用——
  // 占位/通配 ID 不再采信、证据 proposal-scoped、按阶段分类判定；消费 evaluator 的唯一总判定
  // `pass`（含复用声明零非法项），与 change-lint L3 同判据同结论（code-r1 F10）。
  return evaluateTestIdEvidence(proposalDir, tasksContent).pass;
}

export function getProposalStepReason(
  proposalDir: string,
  step?: ProposalStep,
  tasksContent?: string,
): ProposalBlockReason | null {
  const taskText = tasksContent ?? readIfExists(join(proposalDir, 'tasks.md'));
  const sections = parseTaskSections(taskText);
  const codeRequired = isCodeRequiredForProposal(proposalDir, taskText, sections);
  const currentStep = step ?? detectProposalStep(proposalDir);

  if (currentStep === 'spec-complete-required' && codeRequired && !hasSpecCompleteMarker(proposalDir)) {
    return 'no_delta_spec_marker_missing';
  }
  if (currentStep === 'test-id-required' && codeRequired && hasSpecCompleteMarker(proposalDir)
    && !hasRealTestIdsForProposal(proposalDir, taskText)) {
    return 'code_change_requires_real_test_ids';
  }
  return null;
}

export function getCodePlanningDiagnostic(proposalDir: string, tasksContent?: string): CodePlanningDiagnostic | null {
  const taskText = tasksContent ?? (existsSync(join(proposalDir, 'tasks.md'))
    ? readFileSync(join(proposalDir, 'tasks.md'), 'utf-8') : '');
  const sections = parseTaskSections(taskText);
  if (!isCodeRequiredForProposal(proposalDir, taskText, sections)) return null;

  const code = sections?.code;
  const slug = proposalDir.split(/[\\/]/).filter(Boolean).pop() ?? '<slug>';
  const tasksPath = `logos/changes/${slug}/tasks.md`;
  if (!code) {
    return {
      reason: 'tasks-code-section-missing',
      tasksPath,
      remediation: '补空 ## [code] section 后重新进入 plan-slices，或由 slice-planner 创建 section',
    };
  }
  if (!isTasksCodeFilled(taskText)) {
    return {
      reason: 'slices-not-planned',
      tasksPath,
      remediation: '由 slice-planner 基于已合并规格和真实 UT/ST ID 写入 [code] 切片',
    };
  }
  return null;
}

export function isCodeRequiredButUnplanned(proposalDir: string, tasksContent?: string): boolean {
  const taskText = tasksContent ?? (existsSync(join(proposalDir, 'tasks.md'))
    ? readFileSync(join(proposalDir, 'tasks.md'), 'utf-8') : '');
  return isCodeRequiredForProposal(proposalDir, taskText) && !isTasksCodeFilled(taskText);
}

/** enforce-slice-stage-ordering：auto-reset 时把 `## [code]` 重置成的纯代码模板占位（等价 change-writer 纯代码模板）。 */
const CODE_SECTION_RESET_PLACEHOLDER: Record<string, string> = {
  zh: '- [ ] 实现代码变更',
  en: '- [ ] Implement code changes',
};

/** 提取 tasks.md 中 `## [code]` section 的原始文本（标题到下一个 `## ` 前），用于 auto-reset 备份。 */
/** 提取 `## [code]` section 原文（标题到下一个 `## ` 前）。切片事务的整节替换复用同一判据。 */
export function extractCodeSectionRaw(content: string): string {
  const lines = content.split(/\r?\n/);
  const out: string[] = [];
  let inCode = false;
  for (const line of lines) {
    if (/^## \[code\]/i.test(line)) { inCode = true; out.push(line); continue; }
    if (inCode) {
      if (/^## /.test(line)) break;
      out.push(line);
    }
  }
  return out.join('\n').trimEnd();
}

/** 把 `## [code]` section body 换成给定内容（保留 `## [code]` 标题行）。重置与事务写入共用。 */
export function replaceCodeSectionBody(content: string, placeholder: string): string {
  const lines = content.split(/\r?\n/);
  const out: string[] = [];
  let inCode = false;
  for (const line of lines) {
    if (/^## \[code\]/i.test(line)) {
      out.push(line, '', placeholder);
      inCode = true;
      continue;
    }
    if (inCode) {
      if (/^## /.test(line)) { inCode = false; out.push('', line); }
      continue; // 丢弃 [code] 旧 body
    }
    out.push(line);
  }
  return out.join('\n');
}

/**
 * enforce-slice-stage-ordering：auto-reset 提前填充的 `[code]` section（§12.7）。
 * 仅当 `[code]` 已 `tasks_code_filled`（提前填充）时，重置为纯代码模板占位并把旧内容备份到提案目录 `CODE_AUTORESET`。
 * 幂等：`[code]` 已占位（未 `tasks_code_filled`）时不清理、不备份，返回 false。
 * ⚠️ 只在有副作用命令（`openlogos merge`）中调用；**绝不**在 `status`/`flow-derive` 被动派生路径调用（A 被动派生只读）。
 */
export function resetCodeSection(proposalDir: string, trigger: string, locale = 'zh'): boolean {
  const tasksPath = join(proposalDir, 'tasks.md');
  if (!existsSync(tasksPath)) return false;
  const content = readFileSync(tasksPath, 'utf-8');
  if (!isTasksCodeFilled(content)) return false; // 幂等：已占位不动
  const oldCode = extractCodeSectionRaw(content);
  const placeholder = CODE_SECTION_RESET_PLACEHOLDER[locale] ?? CODE_SECTION_RESET_PLACEHOLDER.zh;
  writeFileSync(tasksPath, replaceCodeSectionBody(content, placeholder));
  const backup = JSON.stringify({ ts: new Date().toISOString(), trigger, old_code: oldCode });
  appendFileSync(join(proposalDir, 'CODE_AUTORESET'), backup + '\n');
  return true;
}

export function countMergeableDeltaFiles(proposalDir: string): number {
  let count = 0;
  for (const category of MERGE_SUPPORTED_DELTA_DIRS) {
    count += listFiles(join(proposalDir, 'deltas', category)).length;
  }
  return count;
}



// ── contract-self-description 切片1：facts 权威事实块 + 结构化 SLICES_APPROVED ──

export interface ProposalFacts {
  spec_complete: boolean;
  slices_planned: boolean;
  slices_approved: boolean;
  code_required: boolean;
  has_delta_tasks: boolean;
  verify_pass: boolean;
}

/**
 * CLI 权威计算的确定性事实块（spec/cli-json-output.md §3.3「facts 权威事实块」）。
 * loop_state 激活判据（flow-loop-derive）与本函数是**同一份计算**——单一事实源，禁止第二处实现。
 */
export function deriveProposalFacts(proposalDir: string, tasksContent?: string): ProposalFacts {
  const taskText = tasksContent ?? (existsSync(join(proposalDir, 'tasks.md'))
    ? readFileSync(join(proposalDir, 'tasks.md'), 'utf-8') : '');
  const sections = parseTaskSections(taskText);
  const codeFilled = isTasksCodeFilled(taskText);
  const sliceVerification = codeFilled
    ? deriveSliceVerificationState(resolve(proposalDir, '../../..'), proposalDir)
    : null;
  return {
    spec_complete: hasSpecCompleteMarker(proposalDir),
    slices_planned: codeFilled && (sliceVerification == null || sliceVerification.manifest_status === 'valid'),
    slices_approved: existsSync(join(proposalDir, SLICES_APPROVED_MARKER)),
    code_required: isCodeRequiredForProposal(proposalDir, taskText, sections),
    has_delta_tasks: (sections?.delta?.total ?? 0) > 0,
    verify_pass: existsSync(join(proposalDir, VERIFY_PASS_MARKER)),
  };
}

/**
 * 结构化 SLICES_APPROVED marker（spec/flow-spec.md §12.5(3)）：消费 slice-exit 时原子写入一次
 * JSON 单行 `{"schema":"openlogos/slices-approved@1","approved_at":"<ISO 8601>"}`；
 * 已存在**不重写**（重复 `next --auto` 不刷新 approved_at）。
 */
export function writeSlicesApprovedMarker(proposalDir: string): void {
  const path = join(proposalDir, SLICES_APPROVED_MARKER);
  if (existsSync(path)) return; // 快路径：已存在不重写（approved_at 一次写定）
  // code review F2：原子独占发布——先写完整内容到临时文件，再 linkSync 单赢发布：
  // 并发竞争时后到者 EEXIST（保留先赢内容、不覆盖不刷新）；崩溃只可能留下 tmp 残件，
  // 目标路径要么不存在、要么是完整单行 JSON（绝无半内容）。
  const tmp = join(proposalDir, `.${SLICES_APPROVED_MARKER}.tmp-${randomUUID()}`);
  const line = JSON.stringify({ schema: 'openlogos/slices-approved@1', approved_at: new Date().toISOString() });
  writeFileSync(tmp, line + '\n');
  try {
    linkSync(tmp, path);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; // EEXIST = 并发先赢，静默保留
  } finally {
    try { unlinkSync(tmp); } catch { /* tmp 清理尽力而为 */ }
  }
}

/**
 * 读结构化 SLICES_APPROVED 的 approved_at（loop_state.activated_at 的持久时间源）。
 * 旧格式空文件 / 非法 JSON → null（存在性仍表示「切片门已消费」，仅时间戳缺失）。
 */
export function readSlicesApprovedAt(proposalDir: string): string | null {
  const path = join(proposalDir, SLICES_APPROVED_MARKER);
  if (!existsSync(path)) return null;
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf-8')) as { schema?: unknown; approved_at?: unknown };
    // code review F6：读取端校验——schema 常量与严格 RFC 3339 时间格式；任一无效 → 按「无时间戳」省略
    // （存在性仍是「切片门已消费」的权威事实，损坏 marker 不得把坏时间原样发布进 loop_state.activated_at）。
    if (parsed.schema !== 'openlogos/slices-approved@1') return null;
    if (typeof parsed.approved_at !== 'string' || parseStrictTimestampMs(parsed.approved_at) == null) return null;
    return parsed.approved_at;
  } catch {
    return null;
  }
}

export function countTasks(content: string): { checked: number; total: number } {
  const checked = (content.match(/^- \[x\]/gim) ?? []).length;
  const unchecked = (content.match(/^- \[ \]/gm) ?? []).length;
  return { checked, total: checked + unchecked };
}

export function allTasksChecked(content: string): boolean {
  const { checked, total } = countTasks(content);
  return total > 0 && checked === total;
}

/**
 * 解析 tasks.md 中的结构化 section。
 * 识别 `## [tag] ...` 格式的 section 标题，返回每个 tag 对应的 checked/total。
 * 若文件中没有任何 `## [tag]` 标记，返回 null（表示旧格式，降级为全局判断）。
 */
export function parseTaskSections(content: string): Record<string, { checked: number; total: number }> | null {
  const lines = content.split(/\r?\n/);
  const sectionPattern = /^## \[([a-z][a-z0-9-]*)\]/i;
  let currentTag: string | null = null;
  let hasAnyTag = false;
  const sections: Record<string, { checked: number; total: number }> = {};

  for (const line of lines) {
    const match = line.match(sectionPattern);
    if (match) {
      currentTag = match[1].toLowerCase();
      hasAnyTag = true;
      if (!sections[currentTag]) {
        sections[currentTag] = { checked: 0, total: 0 };
      }
    } else if (currentTag) {
      if (/^- \[x\]/i.test(line)) {
        sections[currentTag].checked++;
        sections[currentTag].total++;
      } else if (/^- \[ \]/.test(line)) {
        sections[currentTag].total++;
      }
    }
  }

  return hasAnyTag ? sections : null;
}

export function extractTaskSectionItems(content: string, tag: string): TaskItem[] {
  const items: TaskItem[] = [];
  const lines = content.split(/\r?\n/);
  const sectionPattern = /^## \[([a-z][a-z0-9-]*)\]/i;
  let inSection = false;

  for (const line of lines) {
    const sectionMatch = line.match(sectionPattern);
    if (sectionMatch) {
      inSection = sectionMatch[1].toLowerCase() === tag.toLowerCase();
      continue;
    }
    if (!inSection) continue;

    const itemMatch = line.match(/^- \[([ x])\] (.+)$/i);
    if (itemMatch) {
      items.push({
        checked: itemMatch[1].toLowerCase() === 'x',
        text: itemMatch[2].trim(),
      });
    }
  }

  return items;
}

export function readTaskSectionItems(proposalDir: string, tag: string): TaskItem[] {
  const tasksPath = join(proposalDir, 'tasks.md');
  if (!existsSync(tasksPath)) return [];
  return extractTaskSectionItems(readFileSync(tasksPath, 'utf-8'), tag);
}

function resolveTasksExecution(
  sections: Record<string, { checked: number; total: number }> | null,
): { done: number; total: number; scope: TasksExecutionScope } {
  for (const scope of ['delta', 'deploy', 'code'] as const) {
    if (sections?.[scope]) {
      return {
        done: sections[scope].checked,
        total: sections[scope].total,
        scope,
      };
    }
  }
  return { done: 0, total: 0, scope: 'none' };
}

export function derivePlanState(
  proposalDir: string,
  step: ProposalStep,
  deploymentDecision: Pick<ProposalDeploymentDecision, 'deployment_decision_conflict' | 'deployment_decision_conflict_reason'>,
  tasksContent?: string,
): PlanState {
  const tasksPath = join(proposalDir, 'tasks.md');
  const taskText = tasksContent ?? (existsSync(tasksPath) ? readFileSync(tasksPath, 'utf-8') : '');
  const sections = parseTaskSections(taskText);
  const execution = resolveTasksExecution(sections);
  const planPackage = evaluatePlanPackage(resolve(proposalDir, '../../..'), proposalDir);
  const proposalFilled = planPackage.proposal.filled;
  const tasksTemplateFilled = planPackage.tasks.plan_filled && sections !== null;
  const planApproved = existsSync(join(proposalDir, PLAN_APPROVED_MARKER))
    || (step !== 'writing' && step !== 'ready-to-delta');
  const conflict = deploymentDecision.deployment_decision_conflict;
  const planReady = planPackage.ready && !conflict;
  const planGatePending = step === 'ready-to-delta' && !planApproved && planReady;

  let diagnostic: string | undefined;
  if (conflict) {
    diagnostic = deploymentDecision.deployment_decision_conflict_reason
      ?? 'proposal.md 与 tasks.md 存在 plan 层冲突，请先修正后再继续。';
  } else if (!proposalFilled || !tasksTemplateFilled) {
    diagnostic = 'proposal/tasks 尚未完成脱模板，不能进入 plan gate。';
  } else if (planGatePending) {
    diagnostic = 'proposal/tasks 已完成，等待 plan-exit 批准或 next --auto 消费；checkbox 表示后续执行进度。';
  } else if (planApproved) {
    diagnostic = 'plan gate 已消费或前沿已离开 ready-to-delta，按当前执行前沿继续推进。';
  }

  return {
    plan_ready: planReady,
    plan_gate_pending: planGatePending,
    plan_approved: planApproved,
    tasks_template_filled: tasksTemplateFilled,
    tasks_execution_done: execution.done,
    tasks_execution_total: execution.total,
    tasks_execution_scope: execution.scope,
    plan_package: planPackage,
    completion_contract_version: planPackage.contract_version,
    completion_issues: planPackage.issues,
    proposal_filled: planPackage.proposal.filled,
    tasks_plan_filled: planPackage.tasks.plan_filled,
    tasks_code_required: planPackage.tasks.code_required,
    tasks_code_slices_filled: planPackage.tasks.code_slices_filled,
    managed_assets: deriveManagedAssetsDiagnostic(resolve(proposalDir, '../../..'), readBundledAssetManifest()),
    ...(diagnostic ? { diagnostic } : {}),
  };
}

export function getDeployTasks(proposalDir: string): TaskItem[] {
  return readTaskSectionItems(proposalDir, 'deploy');
}

function parseChineseBoolean(section: string, label: string): boolean | null {
  const value = parseChineseField(section, label);
  // 允许模板约定的解释性括注（如「是（发布后验证）」），但不接受任意前缀猜测。
  if (value && /^是(?:$|\s*[（(])/.test(value)) return true;
  if (value && /^否(?:$|\s*[（(])/.test(value)) return false;
  return null;
}

function parseChineseField(section: string, label: string): string | null {
  const values = parseChineseFieldValues(section, label);
  return values.length === 1 ? values[0] : null;
}

function parseChineseFieldValues(section: string, label: string): Array<string | null> {
  const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matches = section.matchAll(new RegExp(`^-\\s*${escapedLabel}\\s*[：:]\\s*(.*)$`, 'gm'));
  return Array.from(matches, match => match[1].trim() || null);
}

function hasDuplicateDeploymentFields(section: string): boolean {
  const knownFields = [
    ...DEPLOYMENT_BOOLEAN_TEMPLATE_FIELDS,
    ...Object.keys(DEPLOYMENT_FIELD_PLACEHOLDERS),
  ];
  return knownFields.some(label => parseChineseFieldValues(section, label).length > 1);
}

export function parseProposalDeploymentDecision(content: string): Pick<
  ProposalDeploymentDecision,
  'deployment_required' | 'smoke_required' | 'deployment_reason'
> | null {
  const sectionResult = extractUniqueAuthoritySection(content, PLAN_SECTION_REGISTRY.deployment.zh);
  // default-deploy-env-and-spec-debt（§2.125.3）：中文章节缺失时识别英文「Deployment Impact」；中文路径逐字不变。
  if (sectionResult.status === 'missing') return parseEnglishDeploymentDecision(content);
  if (sectionResult.status !== 'unique' || sectionResult.content === null) return null;
  const section = sectionResult.content;
  if (hasDuplicateDeploymentFields(section)) return null;

  const deploymentRequired = parseChineseBoolean(section, '是否需要部署');
  const smokeRequired = parseChineseBoolean(section, '是否需要 smoke');
  const deploymentReasonValue = parseChineseField(section, '部署原因');
  const deploymentReason = deploymentReasonValue === DEPLOYMENT_FIELD_PLACEHOLDERS['部署原因']
    || isDefaultEnvReasonPlaceholder(deploymentReasonValue)
    ? null
    : deploymentReasonValue;

  if (deploymentRequired === null && smokeRequired === null && deploymentReason === null) {
    return null;
  }

  return {
    deployment_required: deploymentRequired,
    smoke_required: smokeRequired,
    deployment_reason: deploymentReason,
  };
}

/** 英文模板「Deployment reason」的占位（`cli/src/i18n.ts` proposalTemplate en）。 */
const EN_DEPLOYMENT_REASON_PLACEHOLDER = '[Explain why deployment is or is not required]';

function parseEnglishFieldValues(section: string, label: string): Array<string | null> {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 与 plan-package-contract 的英文字段约定一致：字段名大小写不敏感
  const matches = section.matchAll(new RegExp(`^-\\s*${escaped}\\s*[:：]\\s*(.*)$`, 'gmi'));
  return Array.from(matches, match => match[1].trim() || null);
}

function parseEnglishBoolean(section: string, label: string): boolean | null {
  const values = parseEnglishFieldValues(section, label);
  const value = values.length === 1 ? values[0] : null;
  // 与 plan 完成合同共用英文布尔判据（yes / no，可接括注或分号说明）；模板占位「yes / no」与其他取值不可解析
  return parseEnglishYesNo(value);
}

/**
 * 英文「## Deployment Impact」的部署决定（default-deploy-env-and-spec-debt §2.125.3）：字段名与顺序取自
 * plan-package-contract 的双语约定；章节重复、字段重复时不可解析（与中文同口径）。
 */
function parseEnglishDeploymentDecision(content: string): Pick<
  ProposalDeploymentDecision,
  'deployment_required' | 'smoke_required' | 'deployment_reason'
> | null {
  const sectionResult = extractUniqueAuthoritySection(content, PLAN_SECTION_REGISTRY.deployment.en);
  if (sectionResult.status !== 'unique' || sectionResult.content === null) return null;
  const section = sectionResult.content;
  const f = DEPLOYMENT_IMPACT_FIELDS.en;
  const labels = [f.required, f.reason, f.environments, f.migration, f.rollback, f.smoke];
  if (labels.some(label => parseEnglishFieldValues(section, label).length > 1)) return null;

  const deploymentRequired = parseEnglishBoolean(section, f.required);
  const smokeRequired = parseEnglishBoolean(section, f.smoke);
  const reasonValues = parseEnglishFieldValues(section, f.reason);
  const reasonValue = reasonValues.length === 1 ? reasonValues[0] : null;
  const deploymentReason = reasonValue === EN_DEPLOYMENT_REASON_PLACEHOLDER || isDefaultEnvReasonPlaceholder(reasonValue)
    ? null : reasonValue;
  if (deploymentRequired === null && smokeRequired === null && deploymentReason === null) return null;
  return { deployment_required: deploymentRequired, smoke_required: smokeRequired, deployment_reason: deploymentReason };
}

function getTaskSectionSummary(
  tasksContent: string,
  tag: string,
): { summary: { checked: number; total: number } | null; present: boolean } {
  const sections = parseTaskSections(tasksContent);
  const present = sections !== null && Object.prototype.hasOwnProperty.call(sections, tag);
  return {
    summary: getSectionSummary(sections, tag),
    present,
  };
}

export function getDeploySectionSummary(tasksContent: string): { checked: number; total: number } | null {
  return getTaskSectionSummary(tasksContent, 'deploy').summary;
}

function deploymentConflictWarning(deploymentRequired: boolean, hasDeploySection: boolean): string | null {
  if (!deploymentRequired && hasDeploySection) {
    return '部署决策冲突：proposal.md 声明无需部署，但 tasks.md 存在 [deploy] section。请先修正 proposal / tasks。';
  }
  if (deploymentRequired && !hasDeploySection) {
    return '部署决策冲突：proposal.md 声明需要部署，但 tasks.md 缺少 [deploy] section。请先修正 proposal / tasks。';
  }
  return null;
}

export function resolveDeploymentProgress(proposalDir: string): DeploymentProgress {
  const tasksPath = join(proposalDir, 'tasks.md');
  if (!existsSync(tasksPath)) {
    return {
      checked: 0,
      total: 0,
      percent: 0,
      status: 'unavailable',
      label: '0/0',
    };
  }

  let tasksContent: string;
  try {
    tasksContent = readFileSync(tasksPath, 'utf-8');
  } catch {
    return {
      checked: 0,
      total: 0,
      percent: 0,
      status: 'unavailable',
      label: '0/0',
    };
  }

  const { summary, present } = getTaskSectionSummary(tasksContent, 'deploy');
  if (!present) {
    return {
      checked: 0,
      total: 0,
      percent: 0,
      status: 'unavailable',
      label: '0/0',
    };
  }

  if (!summary || summary.total === 0) {
    return {
      checked: 0,
      total: 0,
      percent: 0,
      status: 'empty',
      label: '0/0',
    };
  }

  const checked = summary.checked;
  const total = summary.total;
  return {
    checked,
    total,
    percent: Math.round((checked / total) * 100),
    status: checked >= total ? 'done' : 'pending',
    label: `${checked}/${total}`,
  };
}

export function resolveDeploymentDocument(root: string, proposalSlug: string): DeploymentDocument {
  const relativePath = `logos/changes/${proposalSlug}/tasks.md`;
  return {
    path: relativePath,
    name: 'tasks.md',
    exists: existsSync(join(root, relativePath)),
  };
}

function readProposalDeploymentDecision(
  proposalDir: string,
): Pick<ProposalDeploymentDecision, 'deployment_required' | 'smoke_required' | 'deployment_reason'> | null {
  const proposalPath = join(proposalDir, 'proposal.md');
  if (!existsSync(proposalPath)) return null;
  return parseProposalDeploymentDecision(readFileSync(proposalPath, 'utf-8'));
}

export function resolveProposalDeploymentDecision(
  proposalDir: string,
  moduleDefaults: Pick<ModuleInfo, 'deployment_required' | 'smoke_required'> = {},
): ProposalDeploymentDecision {
  const tasksPath = join(proposalDir, 'tasks.md');
  const tasksContent = existsSync(tasksPath) ? readFileSync(tasksPath, 'utf-8') : '';
  const { summary: deploySection, present: hasDeploySection } = getTaskSectionSummary(tasksContent, 'deploy');
  const hasDeployTasks = Boolean(deploySection && deploySection.total > 0);
  const proposalDecision = readProposalDeploymentDecision(proposalDir);

  if (proposalDecision && proposalDecision.deployment_required !== null) {
    const warning = deploymentConflictWarning(proposalDecision.deployment_required, hasDeploySection);
    return {
      deployment_required: proposalDecision.deployment_required,
      smoke_required: proposalDecision.smoke_required,
      deployment_reason: proposalDecision.deployment_reason,
      deployment_decision_source: 'proposal',
      deployment_decision_conflict: warning !== null,
      deployment_decision_conflict_reason: warning,
      deployment_warnings: warning ? [warning] : [],
    };
  }

  if (hasDeployTasks) {
    return {
      deployment_required: true,
      smoke_required: moduleDefaults.smoke_required ?? null,
      deployment_reason: '历史提案依据 tasks.md 的 [deploy] section 回退判断需要部署。',
      deployment_decision_source: 'tasks',
      deployment_decision_conflict: false,
      deployment_decision_conflict_reason: null,
      deployment_warnings: [],
    };
  }

  if (moduleDefaults.deployment_required === false || moduleDefaults.smoke_required === false) {
    return {
      deployment_required: moduleDefaults.deployment_required ?? null,
      smoke_required: moduleDefaults.smoke_required ?? null,
      deployment_reason: '历史提案缺少结构化部署影响，使用模块级默认部署门禁。',
      deployment_decision_source: 'module-default',
      deployment_decision_conflict: false,
      deployment_decision_conflict_reason: null,
      deployment_warnings: [],
    };
  }

    return {
      deployment_required: false,
      smoke_required: false,
      deployment_reason: '历史提案缺少结构化部署影响，依据无 [deploy] section 回退判断无需部署。',
      deployment_decision_source: 'legacy-fallback',
      deployment_decision_conflict: false,
      deployment_decision_conflict_reason: null,
      deployment_warnings: [],
    };
  }

// ── 部署方案覆盖（deploy-plan-gate-release-0-15-19，功能规格 §2.90）──────────────────

/** (a) 部署方案 delta 的提案内目录（任务文字与 delta 文件两种证据共用同一路径片段）。 */
export const DEPLOYMENT_PLAN_DELTA_DIR = 'deltas/prd/3-technical-plan/3-deployment/';
/** (b) 「部署方案依据」逐字定位的已合并部署方案目录（项目根相对，不递归）。 */
export const DEPLOYMENT_PLAN_RESOURCE_DIR = 'logos/resources/prd/3-technical-plan/3-deployment';
const DEPLOYMENT_PLAN_REFERENCE_LABEL = '部署方案依据';

export type DeploymentPlanCoverageStatus =
  | 'not_applicable' | 'covered_by_delta' | 'covered_by_reference' | 'reference_unresolved' | 'missing';
export type DeploymentPlanReferenceProblem = 'not_found' | 'ambiguous' | 'duplicate';

export interface DeploymentPlanCoverage {
  status: DeploymentPlanCoverageStatus;
  /** 去包裹后的引用值；未解析引用时为 null。duplicate 时取第一处的值。 */
  reference: string | null;
  reference_problem: DeploymentPlanReferenceProblem | null;
  /** 引用逐字命中的标题数（duplicate 时为字段出现次数）；未解析引用时为 0。 */
  hits: number;
}

/** 已合并部署方案文件不可读：消费方映射为操作错误 `artifact_unreadable`（§2.90.4），不得降级为 not_found。 */
export class DeploymentPlanUnreadableError extends Error {
  constructor(public readonly relativePath: string) {
    super(`无法读取 ${relativePath}`);
    this.name = 'DeploymentPlanUnreadableError';
  }
}

function unwrapDeploymentPlanReference(value: string): string {
  const trimmed = value.trim();
  const wrapped = /^「(.*)」$/.exec(trimmed) ?? /^`(.*)`$/.exec(trimmed);
  return wrapped ? wrapped[1].trim() : trimmed;
}

function countDeploymentPlanHeadingHits(root: string, reference: string): number {
  const dir = join(root, DEPLOYMENT_PLAN_RESOURCE_DIR);
  if (!existsSync(dir)) return 0;
  let hits = 0;
  for (const name of readdirSync(dir).filter(f => f.endsWith('.md')).sort()) {
    const path = join(dir, name);
    if (!statSync(path).isFile()) continue;
    let content: string;
    try {
      content = readFileSync(path, 'utf-8');
    } catch {
      throw new DeploymentPlanUnreadableError(`${DEPLOYMENT_PLAN_RESOURCE_DIR}/${name}`);
    }
    // 共享 fence-aware 标题扫描（与 delta 锚解析同一实现）：围栏内的 `#` 行不算标题；逐字比对原始标题文本。
    hits += scanHeadingRecords(content.split(/\r?\n/)).filter(h => h.rawText === reference).length;
  }
  return hits;
}

/**
 * 部署方案覆盖的**唯一判定**（§2.90）：change-lint L5 与 Plan Package 都只经此求值，不各自解析。
 * 仅 proposal 明确声明需要部署时适用；先判 (a) 本提案更新部署方案（[delta] 任务或 mergeable 部署方案 delta），
 * (a) 成立即不再解析「部署方案依据」；否则按 (b) 在已合并部署方案中逐字唯一定位。只读。
 */
export function evaluateDeploymentPlanCoverage(
  root: string,
  proposalDir: string,
  decision: ProposalDeploymentDecision = resolveProposalDeploymentDecision(proposalDir),
): DeploymentPlanCoverage {
  const result = (status: DeploymentPlanCoverageStatus, reference: string | null = null,
    problem: DeploymentPlanReferenceProblem | null = null, hits = 0): DeploymentPlanCoverage =>
    ({ status, reference, reference_problem: problem, hits });
  if (decision.deployment_decision_source !== 'proposal' || decision.deployment_required !== true) {
    return result('not_applicable');
  }

  const tasksPath = join(proposalDir, 'tasks.md');
  const tasksContent = existsSync(tasksPath) ? readFileSync(tasksPath, 'utf-8') : '';
  const hasPlanTask = extractTaskSectionItems(tasksContent, 'delta').some(item => item.text.includes(DEPLOYMENT_PLAN_DELTA_DIR));
  // 与 L6 同一分类器：既要被 merge 消费（mergeable），也要通过 L6（valid）——逃逸提案目录的文件 symlink
  // 仍会被 merge 跟随（mergeable），但 L6 判 invalid，按 §2.90.2 不算覆盖。
  const hasPlanDelta = classifyProposalDeltas(proposalDir).some(entry =>
    entry.mergeDisposition === 'mergeable' && entry.lintValidity === 'valid'
    && entry.relativePath.startsWith(DEPLOYMENT_PLAN_DELTA_DIR));
  if (hasPlanTask || hasPlanDelta) return result('covered_by_delta');

  const proposalPath = join(proposalDir, 'proposal.md');
  const section = existsSync(proposalPath) ? extractUniqueAuthoritySection(readFileSync(proposalPath, 'utf-8'), '部署影响') : null;
  const values = section && section.status === 'unique' && section.content !== null
    ? parseChineseFieldValues(section.content, DEPLOYMENT_PLAN_REFERENCE_LABEL)
    : [];
  if (values.length === 0) return result('missing');
  if (values.length > 1) {
    const first = values.find((v): v is string => v !== null);
    return result('reference_unresolved', first ? unwrapDeploymentPlanReference(first) : null, 'duplicate', values.length);
  }
  if (values[0] === null) return result('missing');
  const reference = unwrapDeploymentPlanReference(values[0]);
  if (!reference) return result('missing');
  const hits = countDeploymentPlanHeadingHits(root, reference);
  if (hits === 1) return result('covered_by_reference', reference, null, 1);
  return result('reference_unresolved', reference, hits === 0 ? 'not_found' : 'ambiguous', hits);
}

/** `deployment_plan_reference_unresolved` / `proposal_deployment_plan_reference_unresolved` 共用的说明（§2.90.3）。 */
export function describeUnresolvedDeploymentPlanReference(coverage: DeploymentPlanCoverage): string {
  const value = `部署方案依据「${coverage.reference ?? ''}」`;
  if (coverage.reference_problem === 'duplicate') return `${value}在部署影响段出现了 ${coverage.hits} 次`;
  if (coverage.reference_problem === 'ambiguous') return `${value}命中 ${coverage.hits} 处标题，无法确定指哪一节`;
  return `${value}在 ${DEPLOYMENT_PLAN_RESOURCE_DIR}/ 中找不到同名标题`;
}

export const DEPLOYMENT_PLAN_MISSING_MESSAGE = 'proposal.md 声明需要部署，但本提案既未更新部署方案，也未说明沿用哪一节已合并部署方案';
export const DEPLOYMENT_PLAN_MISSING_FIX_HINT = '二选一：在 tasks.md 的 [delta] 增加一条部署方案任务，如「- [ ] 产出 delta 文件到 `deltas/prd/3-technical-plan/3-deployment/<模块>-01-deployment-plan.md` — 新增本次发布章节」；或在 proposal.md「部署影响」写「- 部署方案依据：<已合并部署方案中的章节标题>」';
export const DEPLOYMENT_PLAN_REFERENCE_UNRESOLVED_FIX_HINT = '把「部署方案依据」改为已合并部署方案中逐字存在且唯一的章节标题（通常是版本发布章节的 ## 标题），只写一行；或删除该行，改为在 [delta] 增加部署方案任务';

function getSectionSummary(
  sections: Record<string, { checked: number; total: number }> | null,
  tag: string,
): { checked: number; total: number } | null {
  return sections?.[tag] ?? null;
}

export function hasSmokeCasesForProposal(proposalDir: string): boolean {
  return listFiles(join(proposalDir, '..', '..', 'resources', 'test', 'smoke')).length > 0;
}

export function detectProposalStep(
  proposalDir: string,
  moduleDefaults: Pick<ModuleInfo, 'deployment_required' | 'smoke_required'> = {},
): ProposalStep {
  // code review r3-F5（C1 收敛为一）+ smoke-repair（SMOKE-core-48）：镜像判定树已删除——唯一权威检测器
  // = flow-derive.detectMintedStepViaFlow（同一棵判定树、同一注册表铸造出口），**静态循环导入直连**。
  // 此前的运行时 delegate 注册在「入口只加载本模块、不加载 flow-derive」时（如 baseline-seed commit）
  // 未注册即抛错，炸出错误信封（SMOKE-core-48 回归）。ESM 循环安全依据：两模块顶层互不求值对方
  // 非函数绑定，函数声明跨循环 hoisted，本调用发生在两模块均已求值之后。
  return detectMintedStepViaFlow(proposalDir, moduleDefaults).proposal_step;
}
