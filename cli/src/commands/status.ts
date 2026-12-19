import { existsSync, readdirSync, statSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { deriveSpecAmend, type SpecAmendProjection } from '../lib/merge-amend.js';
import { readLocale, t, PHASE_KEYS, SUGGEST_KEYS } from '../i18n.js';
import { buildInitialPhasePlan, deriveModulePhaseProgressViaFlow, flowExplicitSkipPhaseKeys, detectProposalStepViaFlow,
  detectMintedStepViaFlow, deriveLaunchedCmdGate, type CmdGateEval } from '../lib/flow-derive.js';
import { deriveOverlayView } from '../lib/flow-overlay-derive.js';
import type { OverlayNode, CurrentNode, OverlayView, CmdEval } from '../lib/flow-overlay-derive.js';
import { deriveLoopState, deriveSliceStateIfActive, isLoopBlocking } from '../lib/flow-loop-derive.js';
import type { LoopState, SliceState } from '../lib/flow-loop-derive.js';
import { FlowError } from '../lib/flow.js';
import { listFiles } from '../lib/list-files.js';
import { makeEnvelope, makeErrorEnvelope } from '../lib/json-output.js';
import { computeReleaseDebt, releaseDebtLines, type ReleaseDebtResult } from '../lib/release-debt.js';
import { readRawLayeredConfig } from '../lib/layered-check.js';
import { collectHostGuards, hostGuardLines, type HostGuards } from '../lib/host-guard-status.js';
import { normalizeLayeredConfig } from '../lib/verify-config.js';
import { collectStatusEnvironmentFields } from '../lib/environments.js';
import type { OutputFormat } from '../lib/json-output.js';
import { knowledgeStatusHint } from '../lib/knowledge-lookup.js';
import { readProjectYaml, isAdoptedBootstrap, formatYamlDegradedLines } from '../lib/project-yaml.js';
import type { BootstrapMode, YamlDiagnostics, ProjectYamlScenario } from '../lib/project-yaml.js';
import { buildModuleFeatures, formatFeaturesText } from '../lib/feature-grouping.js';
import type { FeatureGroupItem } from '../lib/feature-grouping.js';
import { buildBaselineCoverage } from '../lib/baseline-provenance.js';
import type { BaselineSeedState, BaselineCoverage, BaselineIndexEntry } from '../lib/baseline-provenance.js';
import {
  withBaselineReadLock, withRecoveredReadLocks, listBaselineSeedModuleIds,
  listRunIds, readRunRecord, BaselineCommitInProgressError,
} from '../lib/baseline-seed-txn.js';
import { effectiveBaselineSeedState } from '../lib/baseline-jit.js';
import { deriveSliceVerificationState, type SliceVerificationState } from '../lib/test-slice-manifest.js';

function commitInProgressCoverage(seedState: BaselineSeedState): BaselineCoverage {
  return {
    state: seedState, incomplete: seedState === 'partial',
    denominator: 0, tombstones: 0,
    source: 'documents', freshness: 'unknown', commit_in_progress: true,
  };
}

/**
 * 覆盖率构造。F7：`assumeLocked` 为 true 时表示调用方已在 `withBaselineReadLock` 区间内持锁——
 * 直接读取（同一锁区间，不再单独过门）；否则自建单模块读锁区间（取锁—检查/恢复—读取），提交进行中返回
 * commit_in_progress、不把当前集合当权威。
 */
function buildAdoptedCoverage(
  root: string,
  moduleId: string,
  seedState: BaselineSeedState,
  hasActiveProposal: boolean,
  baselineIndex?: Record<string, BaselineIndexEntry>,
  opts?: { assumeLocked?: boolean },
): BaselineCoverage {
  const compute = (): BaselineCoverage => {
    const cov = buildBaselineCoverage(root, moduleId, seedState, baselineIndex?.[moduleId]);
    if (seedState === 'partial' && hasActiveProposal) {
      // 有活跃提案：partial 恢复以结构化 advisory 呈现，不改 proposal_step、不阻断 change。
      const openRun = listRunIds(root)
        .map(id => readRunRecord(root, id))
        .filter(r => r && r.module === moduleId && r.status === 'open')
        .pop();
      cov.recovery = {
        available: true,
        entry: `openlogos baseline-seed commit --run-id ${openRun?.run_id ?? '<id>'}`,
        run_id: openRun?.run_id ?? null,
      };
    }
    return cov;
  };
  if (opts?.assumeLocked) return compute();
  const res = withBaselineReadLock(root, moduleId, new Date().toISOString(), compute);
  return res.ok ? res.value : commitInProgressCoverage(seedState);
}
import { modulesMissingProductType, PRODUCT_TYPE_ENUM, GUI_PRODUCT_TYPES, buildCapabilities } from '../lib/ui-first.js';
import { canConsumeAutomationDiagnosticAtStep, deriveAutomationDiagnostic, type AutomationDiagnostic } from '../lib/automation-diagnostic.js';
// proposal-lifecycle 函数簇已下沉到 ../lib/proposal-lifecycle.js（断开与 flow-derive.ts 的运行时循环依赖）。
import {
  countTasks,
  countMergeableDeltaFiles,
  parseTaskSections,
  extractTaskSectionItems,
  readTaskSectionItems,
  getDeployTasks,
  parseProposalDeploymentDecision,
  resolveDeploymentProgress,
  resolveDeploymentDocument,
  resolveProposalDeploymentDecision,
  detectProposalStep,
  getCodePlanningDiagnostic,
  getProposalStepReason,
  derivePlanState,
  isCodeRequiredForProposal,
  deriveProposalFacts,
} from '../lib/proposal-lifecycle.js';
import { contractVersion, mintStep } from '../lib/step-registry.js';
import { deriveStateInconsistency, readLifecycleFactsAt, type StateInconsistency } from '../lib/lifecycle-gate.js';
import type { StepMeta } from '../lib/step-registry.js';
import { applyFallbackSkipAndFrontier, isModuleReportComplete, REPORT_PHASE_BY_KEY, usesModuleReports } from '../lib/module-phase-report.js';
import type {
  ProposalFacts,
  ProposalStep,
  ProposalBlockReason,
  PlanState,
  CodePlanningDiagnostic,
  DeploymentDecisionSource,
  ProposalDeploymentDecision,
  DeploymentProgressStatus,
  DeploymentProgress,
  DeploymentDocument,
  TaskItem,
} from '../lib/proposal-lifecycle.js';

// re-export 保持对外接口与测试 import 路径不变。
export {
  parseTaskSections,
  extractTaskSectionItems,
  readTaskSectionItems,
  getDeployTasks,
  parseProposalDeploymentDecision,
  resolveDeploymentProgress,
  resolveDeploymentDocument,
  resolveProposalDeploymentDecision,
  detectProposalStep,
};
export type {
  ProposalStep,
  ProposalBlockReason,
  PlanState,
  DeploymentDecisionSource,
  ProposalDeploymentDecision,
  DeploymentProgressStatus,
  DeploymentProgress,
  DeploymentDocument,
  TaskItem,
};

interface PhaseStatus {
  key: string;
  label: string;
  path: string;
  done: boolean;
  skipped: boolean;
  files: string[];
}

interface ProposalInfo {
  name: string;
  hasProposal: boolean;
  hasTasks: boolean;
  deltaCount: number;
}

export interface ModuleInfo {
  id: string;
  name: string;
  lifecycle: 'initial' | 'launched';
  bootstrap?: BootstrapMode;
  skip_phases?: string[];
  deployment_required?: boolean;
  smoke_required?: boolean;
  /** brownfield-adopter（S33）：模块级现状基线种子状态枚举（含旧布尔兼容映射）。 */
  baseline_seed_state?: BaselineSeedState;
}

interface ScenarioCoverage {
  total: number;
  covered: number;
  missing: string[];
}

export interface PhaseProgressItem {
  done: boolean;
  skipped: boolean;
  skip_reason?: string;
  scenario_coverage?: ScenarioCoverage;
}

export interface ModuleStatusItem {
  id: string;
  name: string;
  lifecycle: 'initial' | 'launched';
  bootstrap?: BootstrapMode;
  current_phase: string | null;
  current_phase_label: string | null;
  phase_progress: Record<string, PhaseProgressItem> | null;
  active_change: {
    slug: string;
    proposal_step: ProposalStep;
    proposal_step_label: string;
    // contract-self-description 切片2（C1）：步骤自描述元数据，恒经 step-registry 铸造（proposal_step 覆盖点同步更新）。
    step_meta: StepMeta;
    reason?: ProposalBlockReason;
    has_proposal: boolean;
    has_tasks: boolean;
    tasks_checked: number;
    tasks_total: number;
    delta_count: number;
    // expose-code-required-field：当前活跃提案是否需要代码实现（取值＝isCodeRequiredForProposal，单一事实源）。
    // 仅在 active_change 非 null 时出现（本对象整体为 null 时不出现），供外部消费方直接读取，替代自建正则重判。
    code_required: boolean;
    // contract-self-description 切片1（C3）：CLI 权威计算的确定性事实块（六布尔，仅活跃提案时出现）。
    // 与 loop_state 激活判据同一份计算（deriveProposalFacts 单一事实源），driver 据此读「implement 是否已进入」。
    facts: ProposalFacts;
    deployment_required: boolean | null;
    smoke_required: boolean | null;
    deployment_reason: string | null;
    deployment_decision_source: DeploymentDecisionSource;
    deployment_decision_conflict: boolean;
    deployment_decision_conflict_reason: string | null;
    deployment_progress: DeploymentProgress;
    deployment_document: DeploymentDocument;
    deployment_warnings?: string[];
    deploy_tasks?: TaskItem[];
    plan_state?: PlanState;
    code_planning_diagnostic?: CodePlanningDiagnostic;
    // §2.67.3：矛盾事实只读对账投影（仅命中时出现，一致状态下该键不存在——不是 null）。
    state_inconsistency?: StateInconsistency;
    // merge-amend-merged-change：已完成规格阶段时的增量修正只读投影（未合并时该键不存在）。
    spec_amend?: SpecAmendProjection;
  } | null;
  suggestion: string;
  // M2 切片 1a：overlay 驱动派生（仅存在已到达 overlay-added 节点 / 当前为 overlay-added 时输出）
  overlay_nodes?: OverlayNode[];
  current_node?: CurrentNode;
  // M2 切片 2：loop 真迭代派生（仅 overlay set-loop 激活、非 initial 多模块时输出）
  loop_state?: LoopState;
  // change-flow-redesign 切片6：代码切片循环状态（仅切片循环 until=code_slices_green 激活时输出）
  slice_state?: SliceState;
  slice_verification_state?: SliceVerificationState;
  // S30：builtin gate（verify/deploy/smoke）接 cmd: 时的 observe-pending 承载（仅 cmd gate 时输出）
  cmd_gate?: CmdGate;
  automation_diagnostic?: AutomationDiagnostic;
  // brownfield-adopter（S33）：现状基线种子状态与覆盖率（仅 bootstrap=adopted 且无活跃提案时输出）
  baseline_seed_state?: BaselineSeedState;
  baseline_coverage?: BaselineCoverage;
  // add-feature-model（S34）：feature 功能分组（仅该 module 有注册 feature 或有场景带 feature 键时输出）。
  features?: FeatureGroupItem[];
}

/**
 * proposal-ui-ux-first 切片1：缺 product_type 字段的 launched 模块诊断（warning，不阻断）。
 * 契约见 spec/cli-json-output.md「## product_type 迁移相关 JSON 契约」(1)。
 * 仅当存在 ≥1 个缺字段 launched 模块时出现，否则整段省略（golden 零漂移）。
 */
export interface ProductTypeConfirmation {
  signal: 'PRODUCT_TYPE_CONFIRMATION_REQUIRED';
  level: 'warning';
  missing_module_ids: string[];
  next_action: {
    command: 'openlogos module set-product-type';
    enum: string[];
    gui_enum: string[];
    hint: string;
  };
}

/**
 * 从缺字段 launched module id 列表构造 product_type_confirmation 诊断对象。
 * 空列表返回 null（调用方据此省略整段，保持 golden 零漂移）。
 */
export function buildProductTypeConfirmation(missingIds: string[]): ProductTypeConfirmation | null {
  if (missingIds.length === 0) return null;
  return {
    signal: 'PRODUCT_TYPE_CONFIRMATION_REQUIRED',
    level: 'warning',
    missing_module_ids: missingIds,
    next_action: {
      command: 'openlogos module set-product-type',
      enum: [...PRODUCT_TYPE_ENUM],
      gui_enum: [...GUI_PRODUCT_TYPES],
      hint: '为每个缺字段 launched 模块显式设置 product_type；缺字段前一律按非 GUI 处理（安全默认）',
    },
  };
}

/** S30：builtin cmd gate 的机器契约（observe-pending）。 */
export interface CmdGate {
  node_id: string;          // 'verify' | 'deploy' | 'smoke'
  field: 'done_when' | 'fail_when';
  command: string;
  timeout_seconds: number;
}

export interface StatusData {
  host_guards?: HostGuards;
  // contract-self-description 切片2（C5）：机器契约版本握手（语义化，独立于 envelope 的 CLI version）。
  contract: { version: string };
  phases: Array<{ key: string; label: string; done: boolean; skipped: boolean; files: string[] }>;
  modules?: ModuleStatusItem[];
  active_proposals: Array<{
    name: string;
    has_proposal: boolean;
    has_tasks: boolean;
    delta_count: number;
  }>;
  current_phase: string | null;
  suggestion: string;
  all_done: boolean;
  lifecycle: string;
  locale: string;
  source_roots: { src: string[]; test: string[] } | null;
  active_change: string | null;
  proposal_step: ProposalStep | null;
  reason?: ProposalBlockReason;
  yaml_diagnostics: YamlDiagnostics | null;
  // M2 切片 1a：legacy 无 modules[] 项目的 overlay 顶层回退（有 modules[] 时挂 modules[] 下）
  overlay_nodes?: OverlayNode[];
  current_node?: CurrentNode;
  // M2 切片 2：loop 真迭代派生顶层回退（legacy 无 modules[] 时）
  loop_state?: LoopState;
  // change-flow-redesign 切片6：代码切片循环状态顶层回退（legacy 无 modules[] 时）
  slice_state?: SliceState;
  slice_verification_state?: SliceVerificationState;
  // S30：builtin cmd gate 顶层回退（仅 legacy 无 modules[] 时；有 modules[] 时挂 modules[].cmd_gate）
  cmd_gate?: CmdGate;
  automation_diagnostic?: AutomationDiagnostic;
  plan_state?: PlanState;
  // proposal-ui-ux-first 切片1：缺 product_type 字段的 launched 模块诊断（顶层，warning）。
  // 仅当存在 ≥1 个缺字段 launched 模块时出现，否则整段省略（golden 零漂移）。
  product_type_confirmation?: ProductTypeConfirmation;
  // proposal-ui-ux-first 切片3：前置能力门 capability surface（F2 R6）。
  // 仅当 logos/.session-capabilities.json 含 ui_prototype_render:true 时出现；缺失=降级（省略，golden 零漂移）。
  capabilities?: { ui_prototype_render: true };
}

// Phase paths indexed by PHASE_KEYS order
const PHASE_SUBPATHS = [
  'logos/resources/prd/1-product-requirements',
  'logos/resources/prd/2-product-design',
  'logos/resources/prd/3-technical-plan/1-architecture',
  'logos/resources/prd/3-technical-plan/2-scenario-implementation',
  'logos/resources/api',
  'logos/resources/database',
  'logos/resources/prd/3-technical-plan/3-deployment',
  'logos/resources/test',
  'logos/resources/scenario',
  'logos/resources/implementation',
  'logos/resources/verify/acceptance-report.md',
  'logos/resources/verify/deployment-report.md',
  'logos/resources/verify/smoke-report.md',
];

// Phases that require per-scenario file coverage
const SCENARIO_PHASES = new Set(['phase.3-1', 'phase.3-4a']);

const NON_FALLBACK_SKIP_PHASES = new Set([
  'phase.3-3-deployment',
  'phase.3-7-deploy',
  'phase.3-8-smoke',
]);

// listFiles 已下沉到 ../lib/list-files.js（断开与 flow-derive.ts 的运行时循环依赖）；re-export 保持对外接口不变。
export { listFiles };

// skip_phases value → PHASE_KEY mapping
const SKIP_PHASE_MAP: Record<string, string> = {
  api:      'phase.3-2-api',
  database: 'phase.3-2-db',
  scenario: 'phase.3-4b',
};

function deriveExplicitSkipPhaseKeys(mod: ModuleInfo): Set<string> {
  const explicitSkip = new Set((mod.skip_phases ?? []).map(s => SKIP_PHASE_MAP[s]).filter(Boolean));
  if ((mod.skip_phases ?? []).includes('deployment') || mod.deployment_required === false) {
    explicitSkip.add('phase.3-7-deploy');
    explicitSkip.add('phase.3-8-smoke');
  } else if (mod.smoke_required === false) {
    explicitSkip.add('phase.3-8-smoke');
  }
  return explicitSkip;
}

// 保留旧硬编码派生，供 B1 测试期「新派生==旧逻辑」并跑等价断言对照（不再用于生产路径）。
export function deriveModulePhaseProgress(
  root: string,
  mod: ModuleInfo,
  scenarios: Array<{ id: string }>,
  isMultiModule: boolean = false,
): { progress: Record<string, PhaseProgressItem>; currentPhase: string | null } {
  const progress: Record<string, PhaseProgressItem> = {};
  const isBootstrapAdopted = isAdoptedBootstrap(mod.bootstrap);
  const moduleReports = usesModuleReports(mod, isMultiModule);

  // Build set of phase keys to skip from explicit skip_phases declaration
  const explicitSkip = deriveExplicitSkipPhaseKeys(mod);

  for (let i = 0; i < PHASE_KEYS.length; i++) {
    const key = PHASE_KEYS[i];
    const dir = join(root, PHASE_SUBPATHS[i]);

    if (isBootstrapAdopted && (key === 'phase.1' || key === 'phase.2' || key === 'phase.3-0')) {
      progress[key] = { done: false, skipped: true, skip_reason: 'bootstrap-adopted' };
      continue;
    }

    // Explicitly skipped via skip_phases
    if (explicitSkip.has(key)) {
      progress[key] = { done: false, skipped: true };
      continue;
    }

    if (SCENARIO_PHASES.has(key)) {
      // Per-scenario coverage check
      const suffix = key === 'phase.3-1' ? '' : '-test-cases';
      const covered: string[] = [];
      const missing: string[] = [];
      for (const s of scenarios) {
        const pattern = `${mod.id}-${s.id}`;
        const files = listFiles(dir);
        const found = files.some(f => f.includes(pattern) && (suffix === '' || f.includes(suffix)));
        if (found) covered.push(s.id);
        else missing.push(s.id);
      }
      progress[key] = {
        done: missing.length === 0 && scenarios.length > 0,
        skipped: false,
        scenario_coverage: { total: scenarios.length, covered: covered.length, missing },
      };
    } else if (moduleReports && REPORT_PHASE_BY_KEY[key]) {
      // module-scoped-phase-reports：与 flow 派生同一判据（§2.99.3）
      progress[key] = { done: isModuleReportComplete(root, mod.id, REPORT_PHASE_BY_KEY[key]), skipped: false };
    } else {
      // In multi-module projects, only count files with the module's prefix.
      // In single-module projects, any file in the directory counts (backward compat).
      const allFiles = listFiles(dir);
      const files = isMultiModule
        ? allFiles.filter(f => posix.basename(f).startsWith(`${mod.id}-`))
        : allFiles;
      progress[key] = { done: files.length > 0, skipped: false };
    }
  }

  // Fallback: mark skipped for empty phases that appear before a done phase
  // (handles projects without skip_phases declared — backward compatibility);
  // report phases of multi-module initial modules are not anchors and obey the frontier gate (§2.99.4)
  const keys = PHASE_KEYS;
  applyFallbackSkipAndFrontier(keys, progress, NON_FALLBACK_SKIP_PHASES, moduleReports);

  const currentPhase = keys.find(k => !progress[k].done && !progress[k].skipped) ?? null;
  return { progress, currentPhase };
}

function buildModuleStatusItem(
  root: string,
  mod: ModuleInfo,
  scenarios: Array<{ id: string }>,
  locale: string,
  guardActiveChange: string | null,
  guardModule: string | null,
  isMultiModule: boolean = false,
  cmdEval?: CmdEval,
  cmdGateEval?: CmdGateEval,
  baselineIndex?: Record<string, BaselineIndexEntry>,
): ModuleStatusItem {
  if (mod.lifecycle === 'launched') {
    let activeChange: ModuleStatusItem['active_change'] = null;
    // brownfield-adopter（S33）：adopted 且无活跃提案时的现状基线状态与覆盖率（否则保持 undefined）。
    let baselineSeedState: BaselineSeedState | undefined;
    let baselineCoverage: BaselineCoverage | undefined;

    if (guardActiveChange && guardModule === mod.id) {
      const proposalDir = join(root, 'logos', 'changes', guardActiveChange);
      const deploymentDecision = existsSync(proposalDir)
        ? resolveProposalDeploymentDecision(proposalDir, mod)
        : {
            deployment_required: null,
            smoke_required: null,
            deployment_reason: null,
            deployment_decision_source: 'legacy-fallback' as const,
            deployment_decision_conflict: false,
            deployment_decision_conflict_reason: null,
            deployment_warnings: [],
          };
      const deploymentProgress = resolveDeploymentProgress(proposalDir);
      const deploymentDocument = resolveDeploymentDocument(root, guardActiveChange);
      // code review r2-F5：消费检测器的成对铸造结果（步骤与 step_meta 绑定产出，不再分开组装）
      const minted = existsSync(proposalDir) ? detectMintedStepViaFlow(proposalDir, mod, cmdGateEval) : mintStep('writing');
      const step = minted.proposal_step;
      const stepLabel = t(locale as Parameters<typeof t>[0], `status.proposalStep.${step}`);
      const hasProposal = existsSync(join(proposalDir, 'proposal.md'));
      const hasTasksFile = existsSync(join(proposalDir, 'tasks.md'));
      const tasksContent = hasTasksFile ? readFileSync(join(proposalDir, 'tasks.md'), 'utf-8') : '';
      const { checked, total } = countTasks(tasksContent);
      const deltaCount = countMergeableDeltaFiles(proposalDir);
      const deployTasks = getDeployTasks(proposalDir);
      const codePlanningDiagnostic = getCodePlanningDiagnostic(proposalDir, tasksContent);
      const reason = getProposalStepReason(proposalDir, step, tasksContent);
      const planState = derivePlanState(proposalDir, step, deploymentDecision, tasksContent);

      activeChange = {
        slug: guardActiveChange,
        proposal_step: minted.proposal_step,
        proposal_step_label: stepLabel,
        step_meta: minted.step_meta,
        ...(reason ? { reason } : {}),
        has_proposal: hasProposal,
        has_tasks: hasTasksFile,
        tasks_checked: checked,
        tasks_total: total,
        delta_count: deltaCount,
        code_required: isCodeRequiredForProposal(proposalDir, tasksContent),
        facts: deriveProposalFacts(proposalDir, tasksContent),
        deployment_required: deploymentDecision.deployment_required,
        smoke_required: deploymentDecision.smoke_required,
        deployment_reason: deploymentDecision.deployment_reason,
        deployment_decision_source: deploymentDecision.deployment_decision_source,
        deployment_decision_conflict: deploymentDecision.deployment_decision_conflict,
        deployment_decision_conflict_reason: deploymentDecision.deployment_decision_conflict_reason,
        deployment_progress: deploymentProgress,
        deployment_document: deploymentDocument,
        ...(deploymentDecision.deployment_warnings.length > 0
          ? { deployment_warnings: deploymentDecision.deployment_warnings }
          : {}),
        ...(deployTasks.length > 0 ? { deploy_tasks: deployTasks } : {}),
        plan_state: planState,
        ...(codePlanningDiagnostic ? { code_planning_diagnostic: codePlanningDiagnostic } : {}),
        // §2.67.3：`DEPLOY_DONE` 缺失但下游存在矛盾证据时挂只读对账投影；一致状态下该键不出现。
        ...((() => {
          const inconsistency = deriveStateInconsistency(
            readLifecycleFactsAt(root, guardActiveChange, guardModule),
            minted.proposal_step,
          );
          return inconsistency ? { state_inconsistency: inconsistency } : {};
        })()),
        // S11「已合并提案的增量修正只读投影」：宿主据此区分修正可用 / 已应用 / 待应用，不自行比较字节。
        ...((() => {
          const specAmend = existsSync(proposalDir) ? deriveSpecAmend(root, proposalDir) : null;
          return specAmend ? { spec_amend: specAmend } : {};
        })()),
      };
    }

    // M2 切片 2：loop 真迭代派生（launched 用提案目录账本）。**必须在 suggestion 计算之前**完成 step 回拉，
    // 否则旧 VERIFY_PASS 生成的「验收通过，可 archive」建议会残留（F1 文案不一致）。
    const launchedProposalDir = guardActiveChange && guardModule === mod.id
      ? join(root, 'logos', 'changes', guardActiveChange) : null;
    const loopState = deriveLoopState(root, mod, launchedProposalDir, isMultiModule);
    const sliceState = deriveSliceStateIfActive(root, mod, launchedProposalDir, isMultiModule);
    const sliceVerificationState = launchedProposalDir && guardActiveChange
      ? deriveSliceVerificationState(root, launchedProposalDir, {
          change: guardActiveChange,
          module: guardModule ?? mod.id,
        })
      : null;
    if (activeChange && sliceVerificationState) {
      activeChange.facts.slices_planned = sliceVerificationState.manifest_status === 'valid';
      if (sliceVerificationState.reason) activeChange.reason = sliceVerificationState.reason as ProposalBlockReason;
    }
    const rawAutomationDiagnostic = launchedProposalDir
      ? deriveAutomationDiagnostic(root, { proposalDir: launchedProposalDir, loopState, sliceState })
      : null;
    if (activeChange) {
      const gatedStep = gateLaunchedStepForLoop(activeChange.proposal_step, loopState);
      if (gatedStep && gatedStep !== activeChange.proposal_step) {
        const mintedGated = mintStep(gatedStep); // 覆盖点唯一铸造（C1/F5）：步骤与 step_meta 成对产出
        activeChange.proposal_step = mintedGated.proposal_step;
        activeChange.proposal_step_label = t(locale as Parameters<typeof t>[0], `status.proposalStep.${gatedStep}`);
        activeChange.step_meta = mintedGated.step_meta;
      }
    }

    let suggestion: string;
    if (activeChange) {
      if (activeChange.deployment_decision_conflict) {
        suggestion = locale === 'zh'
          ? '部署决策冲突，请先修正 proposal.md 与 tasks.md 后再继续。'
          : 'Deployment decision conflict — fix proposal.md and tasks.md before continuing.';
      } else if (activeChange.proposal_step === 'ready-to-merge') {
        suggestion = locale === 'zh'
          ? `明确授权执行 openlogos merge ${activeChange.slug}`
          : `Explicitly request: openlogos merge ${activeChange.slug}`;
      } else if (activeChange.proposal_step === 'merge-generated') {
        suggestion = locale === 'zh'
          ? `让 AI 读取 logos/changes/${activeChange.slug}/MERGE_PROMPT.md 并执行规格合并；完成后写入 SPEC_MERGED`
          : `Ask AI to read logos/changes/${activeChange.slug}/MERGE_PROMPT.md and merge specs; write SPEC_MERGED when done`;
      } else if (activeChange.proposal_step === 'spec-complete-required') {
        suggestion = locale === 'zh'
          ? `当前是无 delta 代码提案，先明确授权执行 openlogos merge ${activeChange.slug} 写入 no-delta SPEC_MERGED`
          : `No-delta code proposal: explicitly request openlogos merge ${activeChange.slug} to write the no-delta SPEC_MERGED marker`;
      } else if (activeChange.proposal_step === 'test-id-required') {
        suggestion = locale === 'zh'
          ? `先为 ${activeChange.slug} 补充或显式复用真实 UT/ST/SMOKE 测试 ID，再进入 slice-planner`
          : `Add or explicitly reference real UT/ST/SMOKE IDs for ${activeChange.slug} before running slice-planner`;
      } else if (activeChange.proposal_step === 'ready-to-implement') {
        suggestion = activeChange.code_planning_diagnostic
          ? (locale === 'zh'
              ? `先为 ${activeChange.slug} 运行 slice-planner，基于已合并规格和真实 UT/ST ID 写入 [code] 切片`
              : `Run slice-planner for ${activeChange.slug} first; write [code] slices from merged specs and real UT/ST IDs`)
          : (locale === 'zh'
              ? `切片已规划，批准 [code] 切片划分（slice-exit 门）后开始实现`
              : `Code slices are planned — approve the [code] slicing (slice-exit gate) before implementing`);
      } else if (activeChange.proposal_step === 'coding') {
        suggestion = locale === 'zh'
          ? `按已合并规格实现代码，完成后勾选 [code] section 所有任务`
          : `Implement code from merged specs, then check off all [code] section tasks`;
      } else if (activeChange.proposal_step === 'ready-to-verify') {
        suggestion = locale === 'zh'
          ? `代码已完成，明确授权执行 openlogos verify`
          : `Code is done — explicitly request: openlogos verify`;
      } else if (activeChange.proposal_step === 'verify-passed') {
        suggestion = locale === 'zh'
          ? `验收通过，明确授权执行 openlogos archive ${activeChange.slug}`
          : `Verification passed — explicitly request: openlogos archive ${activeChange.slug}`;
      } else if (activeChange.proposal_step === 'ready-to-deploy') {
        suggestion = locale === 'zh'
          ? `验收通过且存在部署任务。部署是人类确认点，请明确授权 AI 按部署方案执行部署`
          : `Verification passed with deployment tasks. Deployment is a human confirmation point — explicitly authorize AI to deploy from the deployment plan`;
      } else if (activeChange.proposal_step === 'deploy-done') {
        suggestion = locale === 'zh'
          ? `部署已完成。若无需 smoke，可明确授权执行 openlogos archive ${activeChange.slug}`
          : `Deployment is done. If smoke is not required, explicitly request: openlogos archive ${activeChange.slug}`;
      } else if (activeChange.proposal_step === 'ready-to-smoke') {
        suggestion = locale === 'zh'
          ? `部署已完成，明确授权执行 openlogos smoke`
          : `Deployment is done — explicitly request: openlogos smoke`;
      } else if (activeChange.proposal_step === 'awaiting-manual-acceptance') {
        suggestion = locale === 'zh'
          ? `等待人工验收：人工验收结果只能由人记录（openlogos accept），全部记录后重跑 openlogos smoke`
          : `Awaiting manual acceptance: manual results can only be recorded by a human (openlogos accept); re-run openlogos smoke once all are recorded`;
      } else if (activeChange.proposal_step === 'smoke-passed') {
        suggestion = locale === 'zh'
          ? `部署冒烟测试通过，明确授权执行 openlogos archive ${activeChange.slug}`
          : `Smoke passed — explicitly request: openlogos archive ${activeChange.slug}`;
      } else if (activeChange.proposal_step === 'smoke-failed') {
        suggestion = locale === 'zh'
          ? `部署冒烟测试未通过，修复部署环境或 smoke 问题后重新运行 openlogos smoke`
          : `Smoke failed — fix the deployment environment or smoke checks, then run openlogos smoke again`;
      } else if (activeChange.proposal_step === 'verify-failed') {
        suggestion = locale === 'zh'
          ? `验收未通过，修复问题后重新运行 openlogos verify`
          : `Verification failed — fix the issues and run openlogos verify again`;
      } else if (activeChange.proposal_step === 'ready-to-delta') {
        suggestion = locale === 'zh'
          ? `批准 ${activeChange.slug} 的方案（proposal/tasks 与 [code] 切片划分）后开始产出 delta；--auto 模式下 plan 门自动放行（留审计）`
          : `Approve the plan for ${activeChange.slug} (proposal/tasks and [code] slicing), then start writing deltas; in --auto the plan gate auto-passes (audited)`;
      } else if (activeChange.proposal_step === 'delta-writing' || activeChange.proposal_step === 'implementing' || activeChange.proposal_step === 'in-progress') {
        suggestion = locale === 'zh'
          ? `继续为 ${activeChange.slug} 产出 delta 文件，完成后明确授权执行 openlogos merge ${activeChange.slug}`
          : `Continue writing delta files for ${activeChange.slug}, then explicitly request: openlogos merge ${activeChange.slug}`;
      } else {
        suggestion = locale === 'zh'
          ? `继续完善 ${activeChange.slug}`
          : `Continue working on ${activeChange.slug}`;
      }
    } else if (guardActiveChange && guardModule !== mod.id) {
      suggestion = locale === 'zh'
        ? `当前提案 ${guardActiveChange}（归属 ${guardModule ?? '?'}）未完成，请先完成后再为此模块创建新提案`
        : `Active proposal ${guardActiveChange} (module: ${guardModule ?? '?'}) is in progress — finish it before creating a new proposal for this module`;
    } else if (isAdoptedBootstrap(mod.bootstrap)) {
      // brownfield-adopter（S33 / F7）：把「取锁—检查/恢复—读取（scanModuleCandidates + 覆盖率）」合并到**同一读锁区间**——
      // 杜绝旧「过门后释放锁、真实派生发生在锁外」的 TOCTOU（writer 可在门检查完成与目标读取之间启动提交，
      // 消费者仍读半集合）。提交进行中（锁被占用）→ commit_in_progress，不据半提交集合派生。
      const gateAt = new Date().toISOString();
      const derived = withBaselineReadLock(root, mod.id, gateAt, () => {
        // baseline-seed-legacy-default-unify：有效状态一律经共享 helper（唯一事实源）；已持锁 → assumeLocked 复用。
        const eff = effectiveBaselineSeedState(root, mod.id, mod.baseline_seed_state, { assumeLocked: true });
        const seedState = eff.state;
        const legacyHint = eff.legacy
          ? (locale === 'zh' ? '（legacy 项目未标注种子状态，建议运行 openlogos sync 迁移元数据）' : ' (legacy: run openlogos sync to record baseline state)')
          : '';
        let seed: BaselineSeedState | undefined;
        let cov: BaselineCoverage | undefined;
        let sug: string;
        if (seedState === 'seeded') {
          seed = seedState;
          cov = buildAdoptedCoverage(root, mod.id, seedState, false, baselineIndex, { assumeLocked: true });
          sug = (locale === 'zh'
            ? `现状基线已建立；可正常发起 openlogos change <slug> 迭代`
            : `Baseline established; run openlogos change <slug> to iterate`) + legacyHint;
        } else if (seedState === 'partial') {
          seed = seedState;
          cov = buildAdoptedCoverage(root, mod.id, seedState, false, baselineIndex, { assumeLocked: true });
          sug = (locale === 'zh'
            ? '未提交 staging 已从有效视图排除，不阻断变更；运行 openlogos change <slug> 直接创建新提案（baseline-seed commit 仅为显式可选恢复）'
            : 'Uncommitted staging is excluded and does not block change; run openlogos change <slug> (baseline-seed commit is optional recovery)') + legacyHint;
        } else {
          seed = seedState;
          cov = buildAdoptedCoverage(root, mod.id, seedState, false, baselineIndex, { assumeLocked: true });
          sug = (locale === 'zh'
            ? '无需先单独建立基线；运行 openlogos change <slug> 直接创建新提案（baseline-seed begin 仅为显式可选加速器）'
            : 'No standalone baseline is required; run openlogos change <slug> (baseline-seed begin is an explicit optional accelerator)') + legacyHint;
        }
        return { seed, cov, sug };
      });
      if (!derived.ok) {
        // baseline-seed-legacy-default-unify（EX-16.3）：提交进行中仍恒输出字段——explicit 直取，legacy 经 helper 保守兜底
        // （锁被占用 → helper 不做锁外扫描，返回 partial + commit_in_progress），不因原始字段缺失而缺字段。
        const eff = effectiveBaselineSeedState(root, mod.id, mod.baseline_seed_state);
        baselineSeedState = eff.state;
        baselineCoverage = commitInProgressCoverage(eff.state);
        suggestion = locale === 'zh'
          ? '现状基线提交进行中，请稍后重试 openlogos status'
          : 'Baseline commit in progress — retry openlogos status shortly';
      } else {
        if (derived.value.seed !== undefined) baselineSeedState = derived.value.seed;
        if (derived.value.cov !== undefined) baselineCoverage = derived.value.cov;
        suggestion = derived.value.sug;
      }
    } else {
      suggestion = locale === 'zh'
        ? '运行 openlogos change <slug> 创建新提案'
        : 'Run openlogos change <slug> to create a new change proposal';
    }

    // brownfield-adopter（S33）EX-3.5：adopted + 活跃提案 + partial → 附覆盖率 + recovery advisory；
    // proposal_step/suggestion 保持提案真实前沿，不被恢复劫持、不阻断 change。
    // baseline-seed-legacy-default-unify：契约收紧——adopted 模块恒输出 baseline_seed_state
    // （含活跃提案 / 被其它模块 guard 阻塞两条未派生路径），有效状态经共享 helper（legacy 自取读锁派生）。
    if (isAdoptedBootstrap(mod.bootstrap) && baselineSeedState === undefined) {
      const eff = effectiveBaselineSeedState(root, mod.id, mod.baseline_seed_state);
      baselineSeedState = eff.state;
      if (activeChange && eff.state === 'partial') {
        baselineCoverage = buildAdoptedCoverage(root, mod.id, 'partial', true, baselineIndex);
      }
    }

    const loopHalt = loopHaltSubflow(loopState);
    const overlay = deriveOverlayView(root, mod, scenarios, launchedProposalDir, isMultiModule, cmdEval, loopHalt);
    if (overlay && activeChange && overlay.proposal_step_override) {
      // 当前节点为 overlay-added → proposal_step 回退到前序最近 builtin step（合法枚举）
      const mintedOverride = mintStep(overlay.proposal_step_override as ProposalStep); // 覆盖点唯一铸造（C1/F5）
      activeChange.proposal_step = mintedOverride.proposal_step;
      activeChange.proposal_step_label = t(locale as Parameters<typeof t>[0], `status.proposalStep.${overlay.proposal_step_override}`);
      activeChange.step_meta = mintedOverride.step_meta;
    }
    if (overlay && overlay.current_node) {
      // Review F3：当前卡在未完成 overlay 节点 → suggestion 指向该节点，不再提示后续 builtin gate/merge/verify
      const cn = overlay.current_node;
      suggestion = locale === 'zh'
        ? `先完成 overlay 节点「${cn.name}」（${cn.id}）${cn.state === 'failed' ? '（失败，需修复）' : ''}；其完成判定见 flow 后再继续。`
        : `Finish overlay node "${cn.name}" (${cn.id})${cn.state === 'failed' ? ' (failed — fix it)' : ''} before continuing.`;
    }

    // 仅当前沿已到 verify（ready-to-verify / verify-failed）才进入 loop 阻塞语义，不抢占前序停顿点（F1）
    const launchedAtVerify = activeChange?.proposal_step === 'ready-to-verify' || activeChange?.proposal_step === 'verify-failed';
    if (isLoopBlocking(loopState, launchedAtVerify) && loopState) {
      suggestion = loopState.escalated
        ? (locale === 'zh'
            ? `loop 已达迭代上限 ${loopState.max_iters} 轮仍未绿 → 升级人类确认（继续迭代 / 调整 / 放弃）。`
            : `Loop hit max_iters=${loopState.max_iters} without green — human decision needed (continue / adjust / abandon).`)
        : (locale === 'zh'
            ? `loop 第 ${loopState.iteration}/${loopState.max_iters} 轮未绿 → 修复后重跑 openlogos verify（继续迭代）。`
            : `Loop round ${loopState.iteration}/${loopState.max_iters} not green — fix and rerun openlogos verify.`);
    }

    if (activeChange && sliceVerificationState?.reason) {
      const recoverable = ['test-slice-manifest-missing', 'test-slice-manifest-invalid', 'test-slice-manifest-stale']
        .includes(sliceVerificationState.reason);
      suggestion = recoverable
        ? (locale === 'zh'
            ? `测试—切片清单需要恢复（${sliceVerificationState.reason}）；派发 slice-planner 保留任务与 checkpoint 并重建 manifest。`
            : `Test-slice manifest recovery required (${sliceVerificationState.reason}); dispatch slice-planner without changing tasks/checkpoints.`)
        : (locale === 'zh'
            ? `测试—切片清单保守阻塞（${sliceVerificationState.reason}），请先人工消歧或升级兼容。`
            : `Test-slice manifest is conservatively blocked (${sliceVerificationState.reason}); resolve ambiguity or compatibility first.`);
    }

    // S30：当前前沿 builtin gate（verify/deploy/smoke）接 cmd: 时输出 cmd_gate（observe，不执行）。
    // overlay-added 当前节点优先（其 cmd 由 overlay_nodes/current_node + pending_cmd 承载），不与 builtin gate 重叠。
    const cmdGateDesc = (activeChange && !(overlay && overlay.current_node))
      ? deriveLaunchedCmdGate(root, activeChange.proposal_step) : null;
    // S30：cmd gate 时把建议从「openlogos verify」改成「门禁已接外部命令，运行 openlogos next 触发求值」
    if (cmdGateDesc) {
      suggestion = locale === 'zh'
        ? `门禁「${cmdGateDesc.node_id}」已接外部命令（${cmdGateDesc.field}: ${cmdGateDesc.command}）——运行 openlogos next 触发求值。`
        : `Gate "${cmdGateDesc.node_id}" is bound to an external command (${cmdGateDesc.field}: ${cmdGateDesc.command}) — run openlogos next to evaluate.`;
    }

    return {
      id: mod.id,
      name: mod.name,
      lifecycle: 'launched',
      bootstrap: mod.bootstrap,
      current_phase: null,
      current_phase_label: null,
      phase_progress: null,
      active_change: activeChange,
      suggestion,
      ...(overlay && overlay.overlay_nodes.length > 0 ? { overlay_nodes: overlay.overlay_nodes } : {}),
      ...(overlay && overlay.current_node ? { current_node: overlay.current_node } : {}),
      ...(loopStateForOutput(loopState, activeChange?.proposal_step) ? { loop_state: loopStateForOutput(loopState, activeChange?.proposal_step)! } : {}),
      ...(sliceState ? { slice_state: sliceState } : {}),
      ...(sliceVerificationState ? { slice_verification_state: sliceVerificationState } : {}),
      ...(cmdGateDesc ? { cmd_gate: cmdGateDesc } : {}),
      ...(rawAutomationDiagnostic && canConsumeAutomationDiagnosticAtStep(activeChange?.proposal_step)
        ? { automation_diagnostic: rawAutomationDiagnostic }
        : {}),
      ...(baselineSeedState ? { baseline_seed_state: baselineSeedState } : {}),
      ...(baselineCoverage ? { baseline_coverage: baselineCoverage } : {}),
    };
  }

  // initial lifecycle —— B1：改用 builtin flow 派生（1:1 不改行为）
  const derived = deriveModulePhaseProgressViaFlow(root, mod, scenarios, isMultiModule);
  // M2 切片 2（R8）：loop 激活且未收敛 → verify(phase.3-6) 不得 done、current 钉在 3-6，不推进到 deploy/launch
  const loopState = deriveLoopState(root, mod, null, isMultiModule);
  const gated = gateInitialPhasesForLoop(derived.progress, derived.currentPhase, loopState);
  const progress = gated.progress;
  const currentPhase = gated.currentPhase;
  const currentPhaseLabel = currentPhase ? t(locale as Parameters<typeof t>[0], currentPhase) : null;

  let suggestion: string;
  if (!currentPhase) {
    suggestion = locale === 'zh' ? '所有阶段已完成' : 'All phases complete';
  } else if (
    isAdoptedBootstrap(mod.bootstrap)
    && (currentPhase === 'phase.1' || currentPhase === 'phase.2' || currentPhase === 'phase.3-0')
  ) {
    suggestion = locale === 'zh'
      ? '文档基线已跳过（存量项目接入）'
      : 'Documentation baseline skipped (adopted access mode)';
  } else {
    const suggestKey = SUGGEST_KEYS[currentPhase];
    suggestion = suggestKey
      ? t(locale as Parameters<typeof t>[0], suggestKey)
      : (locale === 'zh' ? '继续推进当前阶段' : 'Continue current phase');
  }

  const overlay = deriveOverlayView(root, mod, scenarios, null, isMultiModule, cmdEval, loopHaltSubflow(loopState));
  if (overlay && overlay.current_node) {
    const cn = overlay.current_node;
    suggestion = locale === 'zh'
      ? `先完成 overlay 节点「${cn.name}」（${cn.id}）${cn.state === 'failed' ? '（失败，需修复）' : ''}后再继续。`
      : `Finish overlay node "${cn.name}" (${cn.id})${cn.state === 'failed' ? ' (failed — fix it)' : ''} before continuing.`;
  }

  // 仅当前沿已到 verify(phase.3-6) 才进入 loop 阻塞语义（按 pre-gate 当前阶段判断，F1）
  const vIdx = (PHASE_KEYS as readonly string[]).indexOf('phase.3-6');
  const initialAtVerify = derived.currentPhase === null
    || (PHASE_KEYS as readonly string[]).indexOf(derived.currentPhase) >= vIdx;
  if (isLoopBlocking(loopState, initialAtVerify) && loopState) {
    suggestion = loopState.escalated
      ? (locale === 'zh'
          ? `loop 已达迭代上限 ${loopState.max_iters} 轮仍未绿 → 升级人类确认（继续迭代 / 调整 / 放弃）。`
          : `Loop hit max_iters=${loopState.max_iters} without green — human decision needed.`)
      : (locale === 'zh'
          ? `loop 第 ${loopState.iteration}/${loopState.max_iters} 轮未绿 → 修复后重跑 openlogos verify（继续迭代）。`
          : `Loop round ${loopState.iteration}/${loopState.max_iters} not green — fix and rerun openlogos verify.`);
  }

  return {
    id: mod.id,
    name: mod.name,
    lifecycle: 'initial',
    bootstrap: mod.bootstrap,
    current_phase: currentPhase,
    current_phase_label: currentPhaseLabel,
    phase_progress: progress,
    active_change: null,
    suggestion,
    ...(overlay && overlay.overlay_nodes.length > 0 ? { overlay_nodes: overlay.overlay_nodes } : {}),
    ...(overlay && overlay.current_node ? { current_node: overlay.current_node } : {}),
    ...(loopState ? { loop_state: loopState } : {}),
  };
}

/**
 * R8：loop 激活且未收敛时，把 initial 的 verify(phase.3-6) 钉为未完成、当前阶段拉回 3-6，
 * 阻止因 acceptance-report.md 存在（FAIL 也写）而误推进到 deploy/smoke/launch。
 * 未激活 / 已收敛 → 原样返回（golden 零漂移）。
 */
function gateInitialPhasesForLoop(
  progress: Record<string, PhaseProgressItem>,
  currentPhase: string | null,
  loopState: LoopState | null,
): { progress: Record<string, PhaseProgressItem>; currentPhase: string | null } {
  if (!loopState || loopState.converged) return { progress, currentPhase }; // 出环用 converged 裁决（含 iteration=0 + 旧 report）
  const VERIFY = 'phase.3-6';
  const next = { ...progress };
  if (next[VERIFY]) next[VERIFY] = { ...next[VERIFY], done: false };
  const keys = PHASE_KEYS as readonly string[];
  const verifyIdx = keys.indexOf(VERIFY);
  const curIdx = currentPhase ? keys.indexOf(currentPhase) : Number.MAX_SAFE_INTEGER;
  // 仅在当前已推过 verify（或全完成）时拉回；若仍在 code(3-5) 之前则保持
  const newCurrent = (curIdx > verifyIdx) ? VERIFY : currentPhase;
  return { progress: next, currentPhase: newCurrent };
}

/**
 * F3：loop 激活且未收敛时返回需 halt 的 subflow id，供 overlay 走查不越过 implement。
 * 出环用 `converged` 裁决（不要求 iteration≥1）——即便 acceptance-report.md/VERIFY_PASS 已存在，
 * 未收敛就不得让 verify 之后的 overlay-added 节点变 current。
 */
function loopHaltSubflow(loopState: LoopState | null): string | undefined {
  return loopState && !loopState.converged ? loopState.subflow_id : undefined;
}

/** launched 阶段对 loop 出环把关：loop 激活且未收敛时，把「verify 已 done 或更后」的 step 拉回 ready-to-verify。 */
const STEP_PAST_VERIFY = new Set<ProposalStep>([
  'verify-passed', 'ready-to-deploy', 'deploy-done', 'ready-to-smoke', 'awaiting-manual-acceptance', 'smoke-passed', 'smoke-failed',
]);
function gateLaunchedStepForLoop(step: ProposalStep | null, loopState: LoopState | null): ProposalStep | null {
  if (!loopState || loopState.converged || !step) return step;
  return STEP_PAST_VERIFY.has(step) ? 'ready-to-verify' : step;
}

/**
 * code review r3-F5（生产者不变量）：loop_state 的**挂出**以同一次铸造的最终 step_meta.phase 为必要条件——
 * `phase === 'pre-implement'` 的任何步骤（含未来注册的新步骤）下必须省略 loop_state（非法组合在输出层被
 * 结构性抑制，而不只靠四事实与步骤派生恰好一致）。派生态 loopState 仍供 gate 回拉/诊断内部使用。
 */
function loopStateForOutput(ls: LoopState | null, step: ProposalStep | null | undefined): LoopState | null {
  if (!ls || !step) return ls;
  return mintStep(step).step_meta.phase === 'pre-implement' ? null : ls;
}

/** 项目级 loop_state（顶层 phases 把关 + legacy 顶层字段）：定位活跃/synth 模块后 deriveLoopState。 */
function computeProjectLoopState(
  root: string,
  rawModules: ModuleInfo[] | undefined,
  lifecycle: 'initial' | 'launched',
  activeChange: string | null,
  guardModule: string | null,
): LoopState | null {
  if (rawModules === undefined) {
    const synthMod: ModuleInfo = { id: 'core', name: 'core', lifecycle };
    const proposalDir = activeChange ? join(root, 'logos', 'changes', activeChange) : null;
    return deriveLoopState(root, synthMod, proposalDir, false);
  }
  const isMulti = rawModules.length > 1;
  const target = rawModules.find(m => m.id === guardModule) ?? (rawModules.length === 1 ? rawModules[0] : undefined);
  if (!target) return null;
  const proposalDir = activeChange && guardModule === target.id ? join(root, 'logos', 'changes', activeChange) : null;
  return deriveLoopState(root, target, proposalDir, isMulti);
}

/** 项目级 slice_state（legacy 顶层回退）：仅切片循环激活时非 null，挂载与 loop_state 同构。 */
function computeProjectSliceState(
  root: string,
  rawModules: ModuleInfo[] | undefined,
  lifecycle: 'initial' | 'launched',
  activeChange: string | null,
  guardModule: string | null,
): SliceState | null {
  if (rawModules === undefined) {
    const synthMod: ModuleInfo = { id: 'core', name: 'core', lifecycle };
    const proposalDir = activeChange ? join(root, 'logos', 'changes', activeChange) : null;
    return deriveSliceStateIfActive(root, synthMod, proposalDir, false);
  }
  const isMulti = rawModules.length > 1;
  const target = rawModules.find(m => m.id === guardModule) ?? (rawModules.length === 1 ? rawModules[0] : undefined);
  if (!target) return null;
  const proposalDir = activeChange && guardModule === target.id ? join(root, 'logos', 'changes', activeChange) : null;
  return deriveSliceStateIfActive(root, target, proposalDir, isMulti);
}

/**
 * 为「当前活跃模块」重新派生 overlay 视图（next 的 cmd 求值路径专用）。
 *
 * 复用 collectStatusData 的模块/场景/proposalDir 解析，但允许传入 cmdEval：
 * - 不传 cmdEval（观察）→ 用于取 `pending_cmd`（待执行 cmd 节点）；
 * - 传 cmdEval（求值）→ next 执行命令后回灌结果，得到该节点 done/failed/active 的续推视图。
 *
 * 返回 null 表示无 overlay（golden 零漂移）或无法定位活跃模块。
 */
export function deriveActiveOverlay(
  root: string,
  filterModuleId?: string,
  cmdEval?: CmdEval,
): OverlayView | null {
  const projectYaml = readProjectYaml(root);
  // 必须与 collectStatusData 的模块解析对齐（含 deployment_required/smoke_required + deployment_gates 覆盖），
  // 否则 launched 的 deploy/smoke 区域 when 判定会用错默认值 → next 预派生与 status 看到的 current/pending 漂移。
  const rawModules: ModuleInfo[] | undefined = Array.isArray(projectYaml.data?.modules)
    ? projectYaml.data.modules.map(m => ({
        id: m.id,
        name: m.name,
        lifecycle: (m.lifecycle === 'launched' ? 'launched' : 'initial') as 'initial' | 'launched',
        bootstrap: m.bootstrap ?? 'normal',
        skip_phases: Array.isArray(m.skip_phases) ? m.skip_phases : [],
        deployment_required: typeof m.deployment_required === 'boolean' ? m.deployment_required : undefined,
        smoke_required: typeof m.smoke_required === 'boolean' ? m.smoke_required : undefined,
      }))
    : undefined;
  if (rawModules) {
    const deploymentGates = projectYaml.data?.deployment_gates ?? {};
    for (const mod of rawModules) {
      const gates = deploymentGates[mod.id];
      if (gates) {
        if (typeof gates.deployment_required === 'boolean') mod.deployment_required = gates.deployment_required;
        if (typeof gates.smoke_required === 'boolean') mod.smoke_required = gates.smoke_required;
      }
    }
  }
  const scenarios: Array<{ id: string; module?: string }> = Array.isArray(projectYaml.data?.scenarios)
    ? projectYaml.data.scenarios : [];

  // guard：定位活跃提案及其归属模块
  let activeChange: string | null = null;
  let guardModule: string | null = null;
  const guardPath = join(root, 'logos', '.openlogos-guard');
  if (existsSync(guardPath)) {
    try {
      const guard = JSON.parse(readFileSync(guardPath, 'utf-8'));
      activeChange = guard.activeChange || null;
      guardModule = guard.module || null;
    } catch { /* ignore */ }
  }

  // legacy（无 modules[]）→ synth core，顶层派生
  if (rawModules === undefined) {
    const lifecycle: 'initial' | 'launched' = activeChange ? 'launched' : 'initial';
    const synthMod: ModuleInfo = { id: 'core', name: 'core', lifecycle };
    const proposalDir = activeChange ? join(root, 'logos', 'changes', activeChange) : null;
    return deriveOverlayView(root, synthMod, scenarios, proposalDir, false, cmdEval,
      loopHaltSubflow(deriveLoopState(root, synthMod, proposalDir, false)));
  }

  const isMultiModule = rawModules.length > 1;
  // 目标模块：显式 filter > guard 归属模块 > 单模块兜底
  const target = filterModuleId
    ? rawModules.find(m => m.id === filterModuleId)
    : (rawModules.find(m => m.id === guardModule) ?? (rawModules.length === 1 ? rawModules[0] : undefined));
  if (!target) return null;

  const moduleScenarios = scenarios.filter(s => (s.module ?? 'core') === target.id);
  const proposalDir = activeChange && guardModule === target.id
    ? join(root, 'logos', 'changes', activeChange) : null;
  return deriveOverlayView(root, target, moduleScenarios, proposalDir, isMultiModule, cmdEval,
    loopHaltSubflow(deriveLoopState(root, target, proposalDir, isMultiModule)));
}

/**
 * S39 统一读取硬门：锁住全部模块、恢复 journal 后，在同一临界区完成 resources/index/coverage 的真实读取。
 * 无法恢复时抛稳定 baseline_commit_in_progress，绝不返回“成功 + partial”半新视图。
 */
export function collectStatusData(root: string, filterModuleId?: string, cmdEval?: CmdEval, cmdGateEval?: CmdGateEval): StatusData {
  const locked = withRecoveredReadLocks(root, new Date().toISOString(), listBaselineSeedModuleIds(root),
    () => collectStatusDataLocked(root, filterModuleId, cmdEval, cmdGateEval));
  if (!locked.ok) {
    throw new BaselineCommitInProgressError(
      `baseline_commit_in_progress — 模块 ${locked.inProgress.join(', ')} 的现状基线提交进行中`,
    );
  }
  return locked.value;
}

function collectStatusDataLocked(root: string, filterModuleId?: string, cmdEval?: CmdEval, cmdGateEval?: CmdGateEval): StatusData {
  const configPath = join(root, 'logos', 'logos.config.json');
  const locale = readLocale(root);

  // ── Read YAML first so skip_phases is available before phase calculation ──
  let lifecycle: 'initial' | 'launched' = 'initial';
  let sourceRoots: { src: string[]; test: string[] } | null = null;
  try {
    const config = JSON.parse(readFileSync(configPath, 'utf-8'));
    sourceRoots = config.sourceRoots ?? null;
  } catch { /* ignore */ }

  let rawModules: ModuleInfo[] | undefined;
  let scenarios: ProjectYamlScenario[] = [];
  let yamlDiagnostics: YamlDiagnostics | null = null;
  // Global skip: only skip a phase if ALL initial modules declare it in skip_phases
  // (intersection, not union — one module needing a phase is enough to keep it)
  const globalSkipPhaseKeys = new Set<string>();
  // B1：phase 计划改由 builtin flow 派生（顺序/路径/场景标记/skip 来源均来自 flow）
  const phasePlan = buildInitialPhasePlan(root);

  const projectYaml = readProjectYaml(root);
  yamlDiagnostics = projectYaml.yaml_diagnostics;
  if (Array.isArray(projectYaml.data?.modules)) {
    rawModules = projectYaml.data.modules.map(m => ({
      id: m.id,
      name: m.name,
      lifecycle: (m.lifecycle === 'launched' ? 'launched' : 'initial') as 'initial' | 'launched',
      bootstrap: m.bootstrap ?? 'normal',
      skip_phases: Array.isArray(m.skip_phases) ? m.skip_phases : [],
      deployment_required: typeof m.deployment_required === 'boolean'
        ? m.deployment_required
        : undefined,
      smoke_required: typeof m.smoke_required === 'boolean'
        ? m.smoke_required
        : undefined,
      baseline_seed_state: m.baseline_seed_state,
    }));
    const deploymentGates = projectYaml.data.deployment_gates ?? {};
    for (const mod of rawModules) {
      const gates = deploymentGates[mod.id];
      if (gates) {
        if (typeof gates.deployment_required === 'boolean') mod.deployment_required = gates.deployment_required;
        if (typeof gates.smoke_required === 'boolean') mod.smoke_required = gates.smoke_required;
      }
    }
    if (rawModules.some(m => m.lifecycle === 'launched')) {
      lifecycle = 'launched';
    }
    // Intersection: a phase key is globally skipped only if every initial module skips it
    const initialModules = rawModules.filter(m => m.lifecycle === 'initial');
    if (initialModules.length > 0) {
      for (const item of phasePlan) {
        if (initialModules.every(m => flowExplicitSkipPhaseKeys(m, phasePlan).has(item.phaseKey))) {
          globalSkipPhaseKeys.add(item.phaseKey);
        }
      }
    }
  }
  if (Array.isArray(projectYaml.data?.scenarios)) {
    scenarios = projectYaml.data.scenarios;
  }

  // proposal-ui-ux-first 切片1：项目级聚合缺 product_type 字段的 launched 模块 id（按 modules[] 顺序）。
  // 不受 --module 过滤影响（missing_module_ids 是项目级并集，见 cli-json-output.md）。
  const productTypeConfirmation = buildProductTypeConfirmation(modulesMissingProductType(projectYaml.data));

  // ── Build top-level phases from flow plan, applying skip_phases ──
  const phases: PhaseStatus[] = phasePlan.map(item => ({
    key: item.phaseKey,
    label: t(locale, item.phaseKey),
    path: join(root, item.subpath),
    done: false,
    // 显式 when-skip 或 overlay op:skip（resolved flow 的 node.skipped）均标 skipped（Review F2）
    skipped: globalSkipPhaseKeys.has(item.phaseKey) || item.overlaySkipped === true,
    files: [],
  }));

  for (const phase of phases) {
    if (phase.skipped) continue; // don't scan explicitly skipped dirs
    phase.files = listFiles(phase.path);
    phase.done = phase.files.length > 0;
  }

  const bootstrapAdoptedModules = rawModules?.filter(m => isAdoptedBootstrap(m.bootstrap)) ?? [];
  if (bootstrapAdoptedModules.length > 0) {
    for (const phase of phases) {
      if (phase.key === 'phase.1' || phase.key === 'phase.2' || phase.key === 'phase.3-0') {
        phase.skipped = true;
        phase.done = false;
        phase.files = [];
      }
    }
  }

  // Fallback: also mark empty phases before the last done phase as skipped
  const lastDoneIdx = phases.reduce((acc, p, i) => (p.done ? i : acc), -1);
  for (let i = 0; i < lastDoneIdx; i++) {
    if (!phases[i].done && !NON_FALLBACK_SKIP_PHASES.has(phases[i].key)) phases[i].skipped = true;
  }

  // Collect active proposals
  const changesDir = join(root, 'logos', 'changes');
  const activeProposals: ProposalInfo[] = [];
  if (existsSync(changesDir)) {
    for (const entry of readdirSync(changesDir)) {
      if (entry === 'archive' || entry === '.gitkeep') continue;
      const entryPath = join(changesDir, entry);
      if (!statSync(entryPath).isDirectory()) continue;
      const hasProposal = existsSync(join(entryPath, 'proposal.md'));
      const hasTasks = existsSync(join(entryPath, 'tasks.md'));
      const deltaCount = existsSync(join(entryPath, 'deltas')) ? listFiles(join(entryPath, 'deltas')).length : 0;
      activeProposals.push({ name: entry, hasProposal, hasTasks, deltaCount });
    }
  }

  // Read guard
  let activeChange: string | null = null;
  let proposalStep: ProposalStep | null = null;
  let guardModule: string | null = null;
  const guardPath = join(root, 'logos', '.openlogos-guard');
  if (existsSync(guardPath)) {
    try {
      const guard = JSON.parse(readFileSync(guardPath, 'utf-8'));
      activeChange = guard.activeChange || null;
      guardModule = guard.module || null;
      if (activeChange) {
        const proposalDir = join(root, 'logos', 'changes', activeChange);
        const guardModuleDefaults = rawModules?.find(m => m.id === guardModule)
          ?? (rawModules?.length === 1 ? rawModules[0] : undefined);
        proposalStep = existsSync(proposalDir)
          ? detectProposalStepViaFlow(proposalDir, guardModuleDefaults, cmdGateEval)
          : 'writing';
      }
    } catch { /* ignore */ }
  }

  // S30·#1（High）：legacy（无 modules[]）有活跃提案 → 顶层 lifecycle 同 launched
  //（与 deriveOverlayDataForModule 的 legacy 分支一致）。否则顶层 cmd_gate（spec §3.8f）、
  // launched 判定、suggestion 永不成立——status/watch 看不到 pending cmd gate。
  if (rawModules === undefined && activeChange) lifecycle = 'launched';

  // M2 切片 2（R8）：loop 激活且未收敛 → 顶层 verify(phase.3-6) 不得 done（出环用 converged 裁决、不要求 iteration≥1），
  // 避免旧 acceptance-report.md 让 current_phase/all_done 误推进；同时把 launched step 拉回 ready-to-verify
  const projectLoopState = computeProjectLoopState(root, rawModules, lifecycle, activeChange, guardModule);
  const projectSliceState = computeProjectSliceState(root, rawModules, lifecycle, activeChange, guardModule);
  const projectProposalDir = activeChange ? join(root, 'logos', 'changes', activeChange) : null;
  const rawProjectAutomationDiagnostic = projectProposalDir
    ? deriveAutomationDiagnostic(root, { proposalDir: projectProposalDir, loopState: projectLoopState, sliceState: projectSliceState })
    : null;
  if (projectLoopState && !projectLoopState.converged) {
    const vp = phases.find(p => p.key === 'phase.3-6');
    if (vp && vp.done) vp.done = false;
    proposalStep = gateLaunchedStepForLoop(proposalStep, projectLoopState);
  }

  const firstIncomplete = phases.find(p => !p.done && !p.skipped);
  const allDone = !firstIncomplete;

  // Build module status items
  let modules: ModuleStatusItem[] | undefined;
  if (rawModules !== undefined) {
    const isMultiModule = rawModules.length > 1;
    const filtered = filterModuleId
      ? rawModules.filter(m => m.id === filterModuleId)
      : rawModules;
    modules = filtered.map(m => {
      // Only pass scenarios that belong to this module (module field defaults to 'core')
      const moduleScenarios = scenarios.filter(s => (s.module ?? 'core') === m.id);
      const item = buildModuleStatusItem(root, m, moduleScenarios, locale, activeChange, guardModule, isMultiModule, cmdEval, cmdGateEval, projectYaml.data?.baseline_index);
      // add-feature-model（S34）：附着 feature 分组（undefined = 纯 pre-feature module，省略字段）
      const moduleFeatures = buildModuleFeatures(m.id, moduleScenarios, projectYaml.data?.features);
      if (moduleFeatures !== undefined) {
        item.features = moduleFeatures;
      }
      return item;
    });
    // M2 切片 1a（Review F3）：当前落在 overlay-added 节点时，活跃模块已对 proposal_step 做了回退，
    // 顶层 proposal_step 必须同步，否则 next 的 action/gate 仍按旧状态判断。
    const activeMod = modules.find(m => m.id === guardModule && m.active_change);
    if (activeMod?.current_node && activeMod.active_change) {
      proposalStep = activeMod.active_change.proposal_step;
    }
  }

  let suggestion: string;
  if (allDone) {
    suggestion = lifecycle === 'launched'
      ? (locale === 'zh'
          ? '运行 openlogos change <slug> 创建新提案'
          : 'Run openlogos change <slug> to create a new change proposal')
      : t(locale, 'launch.suggest');
  } else if (bootstrapAdoptedModules.length > 0 && !activeChange) {
    // baseline-seed-legacy-default-unify：按第一个 adopted 模块的**有效**状态分档，一律经共享 helper（唯一事实源）。
    // F7：helper 内部 scanModuleCandidates 读权威文档，必须在**读锁区间**内派生——已持锁 → assumeLocked 复用；
    // 提交进行中（锁被占用）时不据半集合派生，改提示稍后重试。
    const topMod = bootstrapAdoptedModules[0];
    const topRes = withBaselineReadLock(root, topMod.id, new Date().toISOString(),
      () => effectiveBaselineSeedState(root, topMod.id, topMod?.baseline_seed_state, { assumeLocked: true }).state);
    if (!topRes.ok) {
      suggestion = locale === 'zh'
        ? '种子基线提交进行中——请稍后重试 openlogos status'
        : 'Baseline commit in progress — retry openlogos status shortly';
    } else {
      const seedState = topRes.value;
      // S39：required/安全 partial/seeded 三态的主动作完全等价；差异只体现在可选证据说明。
      suggestion = locale === 'zh'
        ? `运行 openlogos change <slug> 创建新提案（当前 seed=${seedState}；baseline-seed 仅为显式可选加速器）`
        : `Run openlogos change <slug> (seed=${seedState}; baseline-seed remains an explicit optional accelerator)`;
    }
  } else {
    const suggestKey = SUGGEST_KEYS[firstIncomplete!.key];
    suggestion = suggestKey ? t(locale, suggestKey) : t(locale, 'suggest.fallback');
  }

  // M2 切片 2：legacy loop 阻塞（前沿到 verify、跑过≥1 轮、未收敛）→ 顶层 suggestion 指向 loop（有 modules[] 时由 module 项承载，F1）
  const legacyAtVerify = !firstIncomplete
    || (PHASE_KEYS as readonly string[]).indexOf(firstIncomplete.key) >= (PHASE_KEYS as readonly string[]).indexOf('phase.3-6');
  if (rawModules === undefined && isLoopBlocking(projectLoopState, legacyAtVerify) && projectLoopState) {
    suggestion = projectLoopState.escalated
      ? (locale === 'zh'
          ? `loop 已达迭代上限 ${projectLoopState.max_iters} 轮仍未绿 → 升级人类确认（继续迭代 / 调整 / 放弃）。`
          : `Loop hit max_iters=${projectLoopState.max_iters} without green — human decision needed.`)
      : (locale === 'zh'
          ? `loop 第 ${projectLoopState.iteration}/${projectLoopState.max_iters} 轮未绿 → 修复后重跑 openlogos verify（继续迭代）。`
          : `Loop round ${projectLoopState.iteration}/${projectLoopState.max_iters} not green — fix and rerun openlogos verify.`);
  }

  const activeModule = modules?.find(m => m.id === guardModule && m.active_change);
  if (activeModule?.suggestion) {
    suggestion = activeModule.suggestion;
  }

  // M2 切片 1a：legacy 无 modules[] 项目 → overlay 顶层回退（有 modules[] 时挂 module 项下，不在此处）
  let topOverlay: ReturnType<typeof deriveOverlayView> = null;
  if (rawModules === undefined) {
    const synthMod: ModuleInfo = { id: 'core', name: 'core', lifecycle };
    const proposalDir = activeChange ? join(root, 'logos', 'changes', activeChange) : null;
    topOverlay = deriveOverlayView(root, synthMod, scenarios, proposalDir, false, cmdEval, loopHaltSubflow(projectLoopState));
    if (topOverlay && topOverlay.proposal_step_override && proposalStep) {
      proposalStep = topOverlay.proposal_step_override as ProposalStep;
    }
  }

  // S30：cmd_gate 顶层回退（仅 legacy 无 modules[]、launched、无 overlay 当前节点时）
  const topCmdGate = (rawModules === undefined && lifecycle === 'launched' && proposalStep
    && !(topOverlay && topOverlay.current_node))
    ? deriveLaunchedCmdGate(root, proposalStep) : null;
  const topPlanState = (rawModules === undefined && projectProposalDir && proposalStep && existsSync(projectProposalDir))
    ? derivePlanState(projectProposalDir, proposalStep, resolveProposalDeploymentDecision(projectProposalDir))
    : null;
  const topReason = (projectProposalDir && proposalStep && existsSync(projectProposalDir))
    ? getProposalStepReason(projectProposalDir, proposalStep)
    : null;
  return {
    // add-feature-model（S34，delta-F1=B）：条件版本——响应含任一 modules[].features 时 1.1.0，否则 1.0.0
    contract: { version: contractVersion(
      (modules ?? []).some(m => m.features !== undefined),
      (modules ?? []).some(m => m.slice_verification_state !== undefined),
      (modules ?? []).some(m => m.active_change?.plan_state?.plan_package !== undefined)
        || topPlanState?.plan_package !== undefined,
    ) },
    phases: phases.map(p => ({ key: p.key, label: p.label, done: p.done, skipped: p.skipped, files: p.files })),
    ...(modules !== undefined ? { modules } : {}),
    ...(topOverlay && topOverlay.overlay_nodes.length > 0 ? { overlay_nodes: topOverlay.overlay_nodes } : {}),
    ...(topOverlay && topOverlay.current_node ? { current_node: topOverlay.current_node } : {}),
    // M2 切片 2：loop_state 顶层回退（仅 legacy 无 modules[]；有 modules[] 时挂 modules[].loop_state）
    ...(rawModules === undefined && loopStateForOutput(projectLoopState, proposalStep) ? { loop_state: loopStateForOutput(projectLoopState, proposalStep)! } : {}),
    // change-flow-redesign 切片6：slice_state 顶层回退（仅 legacy 无 modules[]；有 modules[] 时挂 modules[].slice_state）
    ...(rawModules === undefined && projectSliceState ? { slice_state: projectSliceState } : {}),
    ...(topCmdGate ? { cmd_gate: topCmdGate } : {}),
    ...(rawModules === undefined && rawProjectAutomationDiagnostic && canConsumeAutomationDiagnosticAtStep(proposalStep)
      ? { automation_diagnostic: rawProjectAutomationDiagnostic }
      : {}),
    ...(topPlanState ? { plan_state: topPlanState } : {}),
    ...(productTypeConfirmation ? { product_type_confirmation: productTypeConfirmation } : {}),
    ...(buildCapabilities(root) ? { capabilities: buildCapabilities(root)! } : {}),
    active_proposals: activeProposals.map(p => ({
      name: p.name,
      has_proposal: p.hasProposal,
      has_tasks: p.hasTasks,
      delta_count: p.deltaCount,
    })),
    current_phase: firstIncomplete ? firstIncomplete.key : null,
    suggestion,
    all_done: allDone,
    lifecycle,
    locale,
    source_roots: sourceRoots,
    active_change: activeChange,
    proposal_step: proposalStep,
    ...(topReason ? { reason: topReason } : {}),
    yaml_diagnostics: yamlDiagnostics,
  };
}

/**
 * layered-lite-tier（§2.118.9）：`status` 的全量回归提醒。分层未开启（或配置读不出）时返回 null——
 * 不读取验收历史、不调用 git，输出与引入前相同。取值与同一时刻 `openlogos layered status` 的相同（同一份计算）。
 */
function collectStatusReleaseDebt(root: string): ReleaseDebtResult | null {
  const raw = readRawLayeredConfig(root);
  if (!raw.ok) return null;
  const verifyRaw = raw.config.verify;
  const layeredRaw = verifyRaw && typeof verifyRaw === 'object' && !Array.isArray(verifyRaw) ? (verifyRaw as Record<string, unknown>).layered : undefined;
  const layeredObject = layeredRaw && typeof layeredRaw === 'object' && !Array.isArray(layeredRaw) ? layeredRaw : undefined;
  if (!normalizeLayeredConfig(layeredObject).enabled) return null;
  return computeReleaseDebt(root);
}

export function status(format: OutputFormat = 'text', moduleId?: string) {
  const root = process.cwd();
  const configPath = join(root, 'logos', 'logos.config.json');

  if (!existsSync(configPath)) {
    if (format === 'json') {
      console.error(JSON.stringify(makeErrorEnvelope(
        'status', 'PROJECT_NOT_INITIALIZED', 'logos/logos.config.json not found.',
      )));
      process.exit(1);
    }
    console.error('Error: logos/logos.config.json not found.');
    console.error('Run `openlogos init` first to initialize the project.');
    process.exit(1);
  }

  // Validate --module if provided
  if (moduleId) {
    const projectYaml = readProjectYaml(root);
    const mods = projectYaml.data?.modules ?? [];
    if (!mods.find(m => m.id === moduleId)) {
      console.error(`Error: Module '${moduleId}' not found in logos-project.yaml.`);
      if (projectYaml.yaml_diagnostics) {
        console.error(`YAML diagnostics: ${projectYaml.yaml_diagnostics.messages.join('; ')}`);
      }
      console.error('Run `openlogos module list` to see available modules.');
      process.exit(1);
    }
  }

  let data: StatusData;
  try {
    data = collectStatusData(root, moduleId);
  } catch (e) {
    if (e instanceof BaselineCommitInProgressError) {
      if (format === 'json') console.error(JSON.stringify(makeErrorEnvelope('status', e.code, e.message)));
      else console.error(`✖ ${e.message}`);
      process.exit(1);
    }
    if (e instanceof FlowError) {
      if (format === 'json') {
        console.error(JSON.stringify(makeErrorEnvelope('status', e.code, e.message)));
      } else {
        console.error(`✖ flow 配置错误（${e.code}）：${e.message}`);
      }
      process.exit(1);
    }
    throw e;
  }

  // 仅 status 正常结果追加会话诊断，不进入 next、watch、恢复或错误响应。
  if (!data.yaml_diagnostics) {
    const raw = readRawLayeredConfig(root);
    const guards = raw.ok && collectHostGuards(root, raw.config.aiTool);
    if (guards) data.host_guards = guards;
  }
  if (format === 'json') {
    // environment-registry（S11 环境视图，spec/environments.md §7.3）：登记表不存在时不追加任何字段，输出逐字不变
    const environmentFields = collectStatusEnvironmentFields(root);
    // layered-lite-tier（§2.118.9）：分层开启时追加全量回归提醒；未开启时不追加任何字段，输出逐字不变
    const debtFields = collectStatusReleaseDebt(root);
    console.log(JSON.stringify(makeEnvelope('status', environmentFields || debtFields ? { ...data, ...(environmentFields ?? {}), ...(debtFields ?? {}) } : data)));
    return;
  }

  const locale = readLocale(root);
  const LINE = '─'.repeat(50);

  // AC-YAMLW-04：降级必须在人类可读通道可见，且与 next 同源；健康项目零新增输出
  for (const line of formatYamlDegradedLines(data.yaml_diagnostics, locale)) console.log(line);
  if (data.host_guards) for (const line of hostGuardLines(data.host_guards, locale)) console.log(line);
  // layered-lite-tier（§2.118.9）：分层开启时给出全量回归提醒（一行为主，另有说明时各占一行）；未开启时没有任何输出
  { const debt = collectStatusReleaseDebt(root); if (debt) { const [first, ...rest] = releaseDebtLines(locale, debt); console.log(`🔁 ${t(locale, 'releaseDebt.title')}：${first}`); for (const line of rest) console.log(`   ${line}`); console.log(`   ${t(locale, 'releaseDebt.howTo')}`); } }
  // knowledge-direct-intake（功能规格 §2.103.13）：知识检查有问题时的文本提示；JSON 输出不变
  { const hint = knowledgeStatusHint(root); if (hint) console.log(`⚠️  ${hint}`); }

  if (!moduleId) {
    console.log('\n📊 OpenLogos Project Status\n');
    console.log(LINE);

    const hasAdoptedModule = data.modules?.some(m => isAdoptedBootstrap(m.bootstrap)) ?? false;
    for (const phase of data.phases) {
      if (phase.skipped) {
        if (hasAdoptedModule && (phase.key === 'phase.1' || phase.key === 'phase.2' || phase.key === 'phase.3-0')) {
          const reason = locale === 'zh'
            ? '文档基线已跳过（存量项目接入）'
            : 'Documentation baseline skipped (adopted access mode)';
          console.log(`⏭️  ${phase.label} — ${reason}`);
        }
        continue;
      }
      const icon = phase.done ? '✅' : '🔲';
      console.log(`${icon}  ${phase.label}`);
      if (phase.done) {
        for (const f of phase.files) console.log(`     └─ ${f}`);
      }
    }
    console.log(LINE);
  }

  // Show modules
  if (data.modules && data.modules.length > 0) {
    if (!moduleId) console.log(`\n🧩 ${t(locale, 'status.modules')}`);
    for (const m of data.modules) {
      if (m.lifecycle === 'launched') {
        const ac = m.active_change;
        if (ac) {
          console.log(`  🔄  ${m.id} (${m.name})  [launched]`);
          console.log(`       ${t(locale, 'status.activeChange')}: ${ac.slug}  →  ${ac.proposal_step_label}`);
          console.log(`       tasks: ${ac.tasks_checked}/${ac.tasks_total}  deltas: ${ac.delta_count}`);
          console.log(`       deployment: ${ac.deployment_progress.status} ${ac.deployment_progress.label} (${ac.deployment_progress.percent}%)`);
          console.log(`       document: ${ac.deployment_document.name} → ${ac.deployment_document.path}${ac.deployment_document.exists ? '' : ' (missing)'}`);
          for (const line of specAmendDriftLines(ac.spec_amend, ac.slug, locale)) console.log(`       ${line}`);
          if (ac.deployment_warnings) {
            for (const warning of ac.deployment_warnings) {
              console.log(`       ⚠ ${warning}`);
            }
          }
          if (ac.deploy_tasks && ac.deploy_tasks.length > 0) {
            console.log(`       ${t(locale, 'status.deployTasks')}:`);
            for (const task of ac.deploy_tasks) {
              const taskIcon = task.checked ? '✓' : ' ';
              console.log(`         - [${taskIcon}] ${task.text}`);
            }
          }
        } else {
          const blocked = data.active_change && data.active_change !== null;
          const icon = blocked ? '⏸️ ' : '✅';
          console.log(`  ${icon}  ${m.id} (${m.name})  [launched]`);
        }
      } else {
        const phase = m.current_phase ? ` → ${m.current_phase_label}` : ' → 全部完成';
        console.log(`  🔄  ${m.id} (${m.name})  [initial${phase}]`);
        if (m.phase_progress && m.current_phase) {
          const cp = m.phase_progress[m.current_phase];
          if (cp?.scenario_coverage && cp.scenario_coverage.missing.length > 0) {
            console.log(`       缺少场景: ${cp.scenario_coverage.missing.join(', ')}`);
          }
        }
      }
      if (m.overlay_nodes && m.overlay_nodes.length > 0) {
        console.log(`       🧩 ${locale === 'zh' ? 'Overlay 节点' : 'Overlay nodes'}`);
        for (const on of m.overlay_nodes) {
          console.log(`         ▶ ${on.id} (${on.name}) · ${on.state} · subflow=${on.subflow_id} · #${on.node_index}`);
        }
      }
      // S30：cmd gate 时打印门禁命令（observe，不执行）
      if (m.cmd_gate) {
        const cg = m.cmd_gate;
        console.log(locale === 'zh'
          ? `       🔌 cmd gate: ${cg.node_id}.${cg.field} = ${cg.command}（运行 openlogos next 触发求值）`
          : `       🔌 cmd gate: ${cg.node_id}.${cg.field} = ${cg.command} (run openlogos next to evaluate)`);
      }
      console.log(`       💡 ${m.suggestion}`);
      // add-feature-model（S34，delta-F2）：feature 分组文本呈现（纯 pre-feature 时 formatter 返回 [] → 零字节零漂移）
      for (const line of formatFeaturesText(m.features)) console.log(line);
    }
    console.log('');
  }

  // legacy 无 modules[] 项目的 overlay 顶层渲染
  if (data.overlay_nodes && data.overlay_nodes.length > 0) {
    console.log(`\n🧩 ${locale === 'zh' ? 'Overlay 节点' : 'Overlay nodes'}`);
    for (const on of data.overlay_nodes) {
      console.log(`  ▶ ${on.id} (${on.name}) · ${on.state} · subflow=${on.subflow_id} · #${on.node_index}`);
    }
  }

  if (!moduleId) {
    if (data.source_roots) {
      console.log(`\n📂 Source roots: src=[${data.source_roots.src.join(', ')}] test=[${data.source_roots.test.join(', ')}]`);
    }

    if (data.active_change) {
      const stepLabel = t(locale, `status.proposalStep.${data.proposal_step ?? 'writing'}`);
      console.log(`\n🔒 ${t(locale, 'status.activeChange')}: ${data.active_change}`);
      console.log(`   ${t(locale, 'status.proposalStepLabel')}: ${stepLabel}`);
      console.log(LINE);
    } else if (data.active_proposals.length > 0) {
      console.log(`\n📝 ${t(locale, 'status.activeProposals')}`);
      for (const p of data.active_proposals) {
        const parts = [
          p.has_proposal ? 'proposal.md ✓' : 'proposal.md ✗',
          p.has_tasks ? 'tasks.md ✓' : 'tasks.md ✗',
          `deltas: ${p.delta_count} files`,
        ];
        console.log(`     └─ ${p.name} (${parts.join(' | ')})`);
      }
      console.log(LINE);
    }

    if (data.all_done) {
      console.log(`\n🎉 ${t(locale, 'status.allDone')}`);
      if (data.lifecycle === 'initial') {
        console.log(`   → ${t(locale, 'launch.suggest')}`);
        console.log(t(locale, 'status.allDoneHint') + '\n');
      } else {
        console.log('');
      }
    } else {
      const firstIncomplete = data.phases.find(p => !p.done && !p.skipped)!;
      const suggestionLabel = data.active_change && data.proposal_step
        ? t(locale, `status.proposalStep.${data.proposal_step}`)
        : firstIncomplete.label;
      console.log(`\n💡 ${t(locale, 'status.suggestNext', { label: suggestionLabel })}`);
      console.log(`   → ${data.suggestion}\n`);
    }
  }
}

/**
 * 合并目标漂移提示行（merged-target-protection，功能规格 §2.123.7）：有漂移时点名目标与处理办法；
 * 无漂移或无 spec_amend 时不输出。只展示，不参与任何流程判断。
 */
export function specAmendDriftLines(specAmend: SpecAmendProjection | undefined, slug: string, locale: string): string[] {
  if (!specAmend) return [];
  const lines: string[] = [];
  const en = locale === 'en';
  if (specAmend.drift_adoptable.length > 0) {
    lines.push(en
      ? `⚠ Merged targets edited directly, identical to the new delta merge result (a plain \`openlogos merge ${slug}\` adopts them): ${specAmend.drift_adoptable.join(', ')}`
      : `⚠ 合并目标被直接修改，与新 delta 的合并结果相同（普通 \`openlogos merge ${slug}\` 会自动采用）：${specAmend.drift_adoptable.join('、')}`);
  }
  if (specAmend.drift_blocked.length > 0) {
    lines.push(en
      ? `⚠ Merged targets edited directly outside the delta: ${specAmend.drift_blocked.join(', ')} — move the change into the matching deltas/ file and restore the main document, or run \`openlogos merge ${slug} --restore-drift\` to save a patch and rewrite from the delta`
      : `⚠ 合并目标被直接修改，含 delta 之外的改动：${specAmend.drift_blocked.join('、')}——请把改动搬进对应的 deltas/ 文件并还原主文档，或执行 \`openlogos merge ${slug} --restore-drift\` 先存补丁再按 delta 写回`);
  }
  return lines;
}
