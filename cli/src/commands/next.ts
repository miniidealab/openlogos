import { existsSync, readFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { readLocale, t, type Locale } from '../i18n.js';
import { makeEnvelope, makeErrorEnvelope } from '../lib/json-output.js';
import type { OutputFormat } from '../lib/json-output.js';
import { collectStatusData, deriveActiveOverlay } from './status.js';
import type { ProposalStep, ProposalBlockReason, PlanState, CmdGate, ProductTypeConfirmation } from './status.js';
import { knowledgeStatusHint } from '../lib/knowledge-lookup.js';
import { formatYamlDegradedLines, isAdoptedBootstrap, readProjectYaml } from '../lib/project-yaml.js';
import type { BaselineSeedState, BaselineCoverage } from '../lib/baseline-provenance.js';
import { effectiveBaselineSeedState } from '../lib/baseline-jit.js';
import { gateForProposalStep, deriveLaunchedCmdGate, type CmdGateEval } from '../lib/flow-derive.js';
import type { CurrentNode, CmdEval, NextNode } from '../lib/flow-overlay-derive.js';
import { resolveNextNode } from '../lib/flow-overlay-derive.js';
import type { LoopState, SliceState } from '../lib/flow-loop-derive.js';
import { loopExhaustedGateId, isLoopBlocking, deriveLoopState } from '../lib/flow-loop-derive.js';
import { deriveProposalFacts } from '../lib/proposal-lifecycle.js';
import { contractVersion, mintStep } from '../lib/step-registry.js';
import type { StepMeta } from '../lib/step-registry.js';
import { formatFeaturesText } from '../lib/feature-grouping.js';
import type { FeatureGroupItem } from '../lib/feature-grouping.js';
import { FlowError } from '../lib/flow.js';
import { runFlowCmd, CmdSpawnError } from '../lib/flow-cmd.js';
import { isTasksCodeFilled, writeSlicesApprovedMarker } from '../lib/proposal-lifecycle.js';
import type { ProposalFacts } from '../lib/proposal-lifecycle.js';
import { writePlanApprovedMarker } from '../lib/ui-provenance.js';
import type { CodePlanningDiagnostic } from '../lib/proposal-lifecycle.js';
import { canConsumeAutomationDiagnosticAtStep, type AutomationDiagnostic } from '../lib/automation-diagnostic.js';
import { BaselineCommitInProgressError } from '../lib/baseline-seed-txn.js';
import {
  TEST_SLICE_MANIFEST, deriveSliceVerificationState, isManifestRecoveryReason,
  type SliceVerificationState,
} from '../lib/test-slice-manifest.js';
import type { StateInconsistency } from '../lib/lifecycle-gate.js';
import { readDeployDoneMarker } from '../lib/lifecycle-gate.js';
import { readProposalManualState } from '../lib/proposal-manual-state.js';

export interface NextModuleItem {
  id: string;
  name: string;
  lifecycle: 'initial' | 'launched';
  bootstrap?: 'normal' | 'adopted';
  action: string;
  command: string | null;
  detail: string;
  active_change: string | null;
  proposal_step: ProposalStep | null;
  reason?: ProposalBlockReason;
  deployment_decision_conflict?: boolean;
  deployment_decision_conflict_reason?: string | null;
  deployment_warnings?: string[];
  plan_state?: PlanState;
  code_planning_diagnostic?: CodePlanningDiagnostic;
  // expose-code-required-field：当前活跃提案是否需要代码实现（取值＝isCodeRequiredForProposal）。
  // next 里 active_change 是 slug 字符串，故本字段平铺在 module 级（同 proposal_step 的处理）；仅活跃提案时出现。
  code_required?: boolean;
  // contract-self-description 切片1（C3）：facts 权威事实块，同上平铺在 module 级（仅活跃提案时出现）。
  facts?: ProposalFacts;
  // §2.67.3：矛盾事实只读对账投影。status 挂在 active_change 下；next 的 active_change 是 slug
  // 字符串，故沿用本文件既有约定平铺在 module 级（仅命中时出现，一致状态下该键不存在）。
  state_inconsistency?: StateInconsistency;
  // contract-self-description 切片2（C1）：step_meta 同上平铺在 module 级（仅活跃提案时出现）。
  step_meta?: StepMeta;
  current_node?: CurrentNode;
  loop_state?: LoopState;
  slice_state?: SliceState;
  slice_verification_state?: SliceVerificationState;
  next_node?: NextNode;
  cmd_gate?: CmdGate;
  automation_diagnostic?: AutomationDiagnostic;
  // fix-next-ensure-initial-plan-slice-transaction（§2.65）：切片事务 canonical 投影——
  // manifest-recovery 分支与 ready-to-implement 问即建共用本字段（消费方按存在性消费）。
  // brownfield-adopter（S33）：现状基线种子状态与覆盖率（仅 bootstrap=adopted 且无活跃提案时附带）
  baseline_seed_state?: BaselineSeedState;
  baseline_coverage?: BaselineCoverage;
  // add-feature-model（S34）：透传 status 的 feature 分组（与 status 同源同字段）。
  features?: FeatureGroupItem[];
}

export interface NextData {
  // contract-self-description 切片2（C5）：机器契约版本握手（与 status 同构）。
  contract: { version: string };
  action: string;
  command: string | null;
  detail: string;
  active_change: string | null;
  proposal_step: string | null;
  reason?: ProposalBlockReason;
  modules?: NextModuleItem[];
  // M2 切片 1a：base data 的 current_node（仅当前为 overlay-added 时附带）
  current_node?: CurrentNode;
  // M2 切片 2：loop 真迭代派生（仅 overlay 激活时附带）
  loop_state?: LoopState;
  // change-flow-redesign 切片6：代码切片循环状态（仅切片循环激活时附带）
  slice_state?: SliceState;
  slice_verification_state?: SliceVerificationState;
  // S30：builtin cmd gate 承载（仅 cmd gate observe-pending 时附带）
  cmd_gate?: CmdGate;
  automation_diagnostic?: AutomationDiagnostic;
  plan_state?: PlanState;
  // proposal-ui-ux-first 切片1：与 status 同构挂顶层的缺 product_type 诊断（warning，仅存在缺字段 launched 模块时附带）。
  product_type_confirmation?: ProductTypeConfirmation;
  // proposal-ui-ux-first 切片3：前置能力门 capability surface（与 status 同构，仅能力就绪时附带）。
  capabilities?: { ui_prototype_render: true };
  // S28：next_node 编排提示（仅有当前节点时附带；命令级建议/auto 放行/loop 达上限省略）
  next_node?: NextNode;
  // 切片 C：仅 --auto 模式附带，默认 next 省略（保持 1:1）
  auto?: boolean;
  gate_id?: string | null;
  skippable?: boolean | null;
  gate_auto_passed?: boolean;
  // auto-execute-redline-steps：--auto 下非门 CLI 命令步骤（verify/smoke/archive）就绪可自动执行时为 true（默认 next 省略）
  auto_execute?: boolean;
  // smoke-manual-acceptance（§2.107.8）：驻留 awaiting-manual-acceptance 时附带（剩余清单只读账本）
  manual_acceptance?: { environment: string; deploy_id: string; remaining: string[] };
  // M2 切片 1b：本次 next 执行了 cmd: 节点求值时附带（budget=1，transient，不写 marker）
  cmd_node_id?: string;
  cmd_predicate_field?: 'done_when' | 'fail_when';
  cmd_exit_code?: number | null;
  cmd_timed_out?: boolean;
  cmd_satisfied?: boolean;
  // brownfield-adopter（S33）：现状基线覆盖率（legacy 无 modules 时挂顶层；有 modules 时挂 modules[].baseline_coverage）
  baseline_coverage?: BaselineCoverage;
}

function manifestRecoveryNode(state: SliceVerificationState): NextNode | null {
  if (state.human_action_required) return null;
  // 三态判据来自切片事务模块的唯一定义（架构 §四十一.4：判据只能有一个实现）。
  if (!isManifestRecoveryReason(state.reason)) return null;
  return {
    id: 'plan-slices',
    name: '恢复测试—切片清单',
    subflow_id: 'slice',
    skill: 'slice-planner',
    working_agent: null,
    review_agent: null,
    pre_script: null,
    post_script: null,
    dispatch: {
      idempotent: true,
      timeout_seconds: 900,
      artifacts_hint: ['tasks.md', 'TEST_SLICE_MANIFEST.json', 'logos/resources/test/'],
    },
  };
}

/** 在活跃提案目录追加一行 GATE_AUTO_PASSED JSONL 审计（总是追加、不去重）。 */
function appendGateAutoPassed(root: string, slug: string, gateId: string, step: string): void {
  const path = join(root, 'logos', 'changes', slug, 'GATE_AUTO_PASSED');
  const line = JSON.stringify({ gate_id: gateId, proposal_step: step, timestamp: new Date().toISOString() });
  appendFileSync(path, line + '\n');
}

/**
 * 消费 plan-exit gate：写入明确状态源，后续派生不再停留在 ready-to-delta。
 * proposal-ui-ux-first（F3/F4）：`PLAN_APPROVED` 是「存在性 marker + 可选 provenance JSON body」的
 * 向后兼容超集——driver 自动放行走空写（不渲染、不宣称 UI 已确认）；渲染面板（runlogos）批准时
 * 才写 `{ui_prototype_rendered,pages,hashes}` body。此处（openlogos 自动消费路径）保持空写。
 */
function writePlanApproved(root: string, slug: string): void {
  writePlanApprovedMarker(join(root, 'logos', 'changes', slug));
}

/**
 * split-slice-planner-stage：消费 slice-exit gate，写入状态源，后续派生从 ready-to-implement 续推到 coding。
 * contract-self-description 切片1（C2/D5）：升级为结构化 JSON 单行 marker（approved_at = loop_state.activated_at
 * 的持久时间源）；已存在不重写——重复 `next --auto` 不刷新时间戳，读取侧兼容旧空文件。
 */
function writeSlicesApproved(root: string, slug: string): void {
  writeSlicesApprovedMarker(join(root, 'logos', 'changes', slug));
}

/**
 * slice-exit 是否可 auto 放行。
 * `[code]` 未 filled → false（前沿 plan-slices）；filled → true（前沿 slice-exit）。
 * 提前填充的 `[code]` 统一由 `openlogos merge` 在 spec-complete 前 auto-reset。
 */
function isSliceExitAutoReady(root: string, slug: string): boolean {
  const dir = join(root, 'logos', 'changes', slug);
  const tasksPath = join(dir, 'tasks.md');
  if (!existsSync(tasksPath)) return false;
  const content = readFileSync(tasksPath, 'utf-8');
  if (!isTasksCodeFilled(content)) return false;
  const state = deriveSliceVerificationState(root, dir, { change: slug });
  return state == null || state.manifest_status === 'valid';
}

/** S39：adopted 三态只影响可选证据说明，绝不劫持无提案时的主 action/command。 */
function adoptedDirectChangeDetail(locale: string, state: BaselineSeedState, legacyHint = ''): string {
  const zh = state === 'required'
    ? '无需先单独建立基线，可直接发起变更；openlogos baseline-seed begin 仅是显式可选的证据加速器。'
    : state === 'partial'
      ? '未提交 staging 不进入有效视图且不阻断变更，可直接发起变更；openlogos baseline-seed commit 仅用于显式恢复可选种子扫描。'
      : '现状基线可作为证据加速器，可直接发起变更迭代。';
  const en = state === 'required'
    ? 'No standalone baseline is required: start a change directly. baseline-seed begin remains an explicit optional evidence accelerator.'
    : state === 'partial'
      ? 'Uncommitted staging is excluded from the effective view and does not block change; baseline-seed commit is an explicit optional recovery action.'
      : 'The current-state baseline can accelerate evidence lookup; start a change directly.';
  return (locale === 'zh' ? zh : en) + legacyHint;
}

/** auto 放行时的建议文案（仅 ready-to-merge 这类可跳 gate 会用到）。 */
function autoPassMessage(locale: Locale, gateId: string, step: string, slug: string): { action: string; command: string | null; detail: string } {
  const command = step === 'ready-to-merge' ? `openlogos merge ${slug}` : null;
  if (locale === 'zh') {
    return {
      action: `auto：可跳人类确认点已放行（gate: ${gateId}）`,
      command,
      detail: 'gate 已自动放行，宿主可直接执行、无需人类授权；审计已追加 GATE_AUTO_PASSED。',
    };
  }
  return {
    action: `auto: skippable human gate passed (gate: ${gateId})`,
    command,
    detail: 'Gate auto-passed; host may proceed without human authorization. GATE_AUTO_PASSED audit appended.',
  };
}

/** S29：loop 达上限退出 gate 经 overlay 标记可跳、auto 放行未收敛代码时的高危文案。 */
function loopExhaustedAutoPassMessage(locale: Locale, gateId: string): { action: string; command: string | null; detail: string } {
  if (locale === 'zh') {
    return {
      action: `auto：达迭代上限退出 gate 已放行（gate: ${gateId}，overlay 标记可跳）`,
      command: null,
      detail: '⚠ 高危：本次放行的是未通过测试的代码（无人值守，由 overlay exhausted_gate.skippable 显式开启）；审计已追加 GATE_AUTO_PASSED。',
    };
  }
  return {
    action: `auto: loop-exhausted gate passed (gate: ${gateId}, overlay-marked skippable)`,
    command: null,
    detail: 'DANGER: released code that did NOT pass tests (unattended, explicitly enabled via overlay exhausted_gate.skippable). GATE_AUTO_PASSED audit appended.',
  };
}

function buildModuleNextItem(
  root: string,
  mod: {
    id: string;
    name: string;
    lifecycle: 'initial' | 'launched';
    bootstrap?: 'normal' | 'adopted';
    baseline_seed_state?: BaselineSeedState;
    /** baseline-seed-legacy-default-unify：yaml 未落盘显式枚举（派生态）→ 引导附 sync 迁移提示。 */
    baseline_seed_legacy?: boolean;
    suggestion: string;
    active_change: {
      slug: string;
      proposal_step: ProposalStep;
      reason?: ProposalBlockReason;
      deployment_decision_conflict?: boolean;
      deployment_decision_conflict_reason?: string | null;
      deployment_warnings?: string[];
      plan_state?: PlanState;
      code_planning_diagnostic?: CodePlanningDiagnostic;
      state_inconsistency?: StateInconsistency;
    } | null;
  },
  guardActiveChange: string | null,
  guardModule: string | null,
  locale: string,
): NextModuleItem {
  if (mod.lifecycle === 'launched') {
    if (mod.active_change) {
      if (mod.active_change.deployment_decision_conflict) {
        return {
          id: mod.id, name: mod.name, lifecycle: 'launched',
          action: locale === 'zh' ? '修正部署决策冲突' : 'Fix deployment decision conflict',
          command: null,
          detail: mod.active_change.deployment_warnings?.join(' ') || mod.suggestion,
          active_change: mod.active_change.slug,
          proposal_step: mod.active_change.proposal_step,
          ...(mod.active_change.reason ? { reason: mod.active_change.reason } : {}),
          deployment_decision_conflict: true,
          deployment_decision_conflict_reason: mod.active_change.deployment_decision_conflict_reason ?? null,
          ...(mod.active_change.deployment_warnings ? { deployment_warnings: mod.active_change.deployment_warnings } : {}),
          ...(mod.active_change.plan_state ? { plan_state: mod.active_change.plan_state } : {}),
        };
      }
      const step = mod.active_change.proposal_step;
      const { action, command } = actionForProposalStep(locale, step);
      // §2.67.3：命中对账投影时，在既有部署授权引导之后追加一行显式补救建议——
      // 点明矛盾事实与补救命令，不再沉默重复「请执行部署任务」。
      const inconsistency = mod.active_change.state_inconsistency;
      const detail = inconsistency
        ? `${mod.suggestion} ${t(locale as Parameters<typeof t>[0], 'next.stateInconsistencyHint', {
            evidence: inconsistency.evidence.join('、'),
            remediation: inconsistency.remediation,
          })}`
        : mod.suggestion;
      return {
        id: mod.id, name: mod.name, lifecycle: 'launched',
        action, command, detail,
        ...(inconsistency ? { state_inconsistency: inconsistency } : {}),
        active_change: mod.active_change.slug, proposal_step: step,
        ...(mod.active_change.reason ? { reason: mod.active_change.reason } : {}),
        ...(mod.active_change.plan_state ? { plan_state: mod.active_change.plan_state } : {}),
        ...(mod.active_change.code_planning_diagnostic
          ? { code_planning_diagnostic: mod.active_change.code_planning_diagnostic }
          : {}),
      };
    }

    // No active change on this module
    if (guardActiveChange && guardModule !== mod.id) {
      // Blocked by another module's guard
      const detail = locale === 'zh'
        ? `当前活跃提案 ${guardActiveChange}（归属 ${guardModule ?? '?'}）未完成，请先完成后再为此模块创建新提案`
        : `Active proposal ${guardActiveChange} (module: ${guardModule ?? '?'}) is in progress — finish it before creating a new proposal for this module`;
      return {
        id: mod.id, name: mod.name, lifecycle: 'launched',
        action: 'blocked', command: null, detail,
        active_change: null, proposal_step: null,
      };
    }

    if (isAdoptedBootstrap(mod.bootstrap)) {
      // baseline-seed-legacy-default-unify：有效状态一律经共享 helper（唯一事实源，禁止本地缺省规则）。
      // mod.baseline_seed_state 来自 collectStatusData（adopted 恒派生输出）→ helper 短路返回；legacy 提示由 baseline_seed_legacy 承载。
      const seedState: BaselineSeedState = effectiveBaselineSeedState(root, mod.id, mod.baseline_seed_state).state;
      const legacyHint = mod.baseline_seed_legacy
        ? (locale === 'zh' ? '（legacy 项目未标注种子状态，建议运行 openlogos sync 迁移元数据）' : ' (legacy: run openlogos sync to record baseline state)')
        : '';
      return {
        id: mod.id, name: mod.name, lifecycle: 'launched',
        bootstrap: mod.bootstrap,
        action: t(locale as Parameters<typeof t>[0], 'next.createChange'),
        command: 'openlogos change <slug>',
        detail: adoptedDirectChangeDetail(locale, seedState, legacyHint),
        active_change: null, proposal_step: null,
      };
    }

    return {
      id: mod.id, name: mod.name, lifecycle: 'launched',
      bootstrap: mod.bootstrap,
      action: t(locale as Parameters<typeof t>[0], 'next.createChange'),
      command: 'openlogos change <slug>',
      detail: mod.suggestion,
      active_change: null, proposal_step: null,
    };
  }

  // initial lifecycle — not affected by guard
  return {
    id: mod.id, name: mod.name, lifecycle: 'initial',
    bootstrap: mod.bootstrap,
    action: mod.suggestion,
    command: null,
    detail: '',
    active_change: null, proposal_step: null,
  };
}

/**
 * 重划入口提示（功能规格 §2.56.6、架构 §四十四 projections next-node-replan-hint）：
 * 切片已规划（当前事务 completed、manifest 在盘）且 SLICES_APPROVED 不在场时，
 * 返回与实现/批准指引并列的重划出口文案；已批准后不主动提示（入口由拒绝文案承载）。
 * 与 allowed_actions 同一次求值同源：每次调用按当前事务与 marker 状态重算，无缓存。
 * 事务不可读时维持既有 fail 语义，不渲染基于猜测的入口（返回空串）。
 */
export function replanHintFor(root: string, slug: string, step: ProposalStep | null, locale: string): string {
  if (step !== 'ready-to-implement') return '';
  const proposalDir = join(root, 'logos', 'changes', slug);
  try {
    // 切片事务删除后，「已规划未批准」直接由结构化产物在场性判定：manifest 在场 ∧ 未批准。
    const approved = existsSync(join(proposalDir, 'SLICES_APPROVED'));
    if (existsSync(join(proposalDir, TEST_SLICE_MANIFEST)) && !approved) {
      return t(locale as Parameters<typeof t>[0], 'next.replanHint');
    }
  } catch { /* 不可读 → 空串 */ }
  return '';
}

function actionForProposalStep(locale: string, step: ProposalStep | null): { action: string; command: string | null; detailKey: string } {
  switch (step) {
    case 'writing':
      return { action: t(locale as Parameters<typeof t>[0], 'next.fillProposal'), command: null, detailKey: 'next.fillProposalDetail' };
    case 'ready-to-delta':
      return { action: t(locale as Parameters<typeof t>[0], 'next.approvePlan'), command: null, detailKey: 'next.approvePlanDetail' };
    case 'delta-writing':
    case 'implementing':
    case 'in-progress':
      return { action: t(locale as Parameters<typeof t>[0], 'next.writeDeltas'), command: null, detailKey: 'next.writeDeltasDetail' };
    case 'ready-to-merge':
      return { action: t(locale as Parameters<typeof t>[0], 'next.merge'), command: null, detailKey: 'next.mergeDetail' };
    case 'merge-generated':
      return { action: t(locale as Parameters<typeof t>[0], 'next.executeMerge'), command: null, detailKey: 'next.executeMergeDetail' };
    case 'spec-complete-required':
      return { action: t(locale as Parameters<typeof t>[0], 'next.specCompleteRequired'), command: null, detailKey: 'next.specCompleteRequiredDetail' };
    case 'test-id-required':
      return { action: t(locale as Parameters<typeof t>[0], 'next.testIdRequired'), command: null, detailKey: 'next.testIdRequiredDetail' };
    case 'ready-to-implement':
      return { action: t(locale as Parameters<typeof t>[0], 'next.planSlices'), command: null, detailKey: 'next.planSlicesDetail' };
    case 'coding':
      return { action: t(locale as Parameters<typeof t>[0], 'next.startCoding'), command: null, detailKey: 'next.startCodingDetail' };
    case 'ready-to-verify':
      return { action: t(locale as Parameters<typeof t>[0], 'next.runVerify'), command: null, detailKey: 'next.runVerifyDetail' };
    case 'verify-passed':
    case 'deploy-done':
    case 'smoke-passed':
      return { action: t(locale as Parameters<typeof t>[0], 'next.archive'), command: null, detailKey: 'next.archiveDetail' };
    case 'ready-to-deploy':
      return { action: t(locale as Parameters<typeof t>[0], 'next.authorizeDeploy'), command: null, detailKey: 'next.authorizeDeployDetail' };
    case 'ready-to-smoke':
      return { action: t(locale as Parameters<typeof t>[0], 'next.runSmoke'), command: null, detailKey: 'next.runSmokeDetail' };
    case 'awaiting-manual-acceptance':
      return { action: t(locale as Parameters<typeof t>[0], 'next.awaitManual'), command: null, detailKey: 'next.awaitManualDetail' };
    case 'smoke-failed':
      return { action: t(locale as Parameters<typeof t>[0], 'next.fixAndSmoke'), command: null, detailKey: 'next.fixAndSmokeDetail' };
    case 'verify-failed':
      return { action: t(locale as Parameters<typeof t>[0], 'next.fixAndVerify'), command: null, detailKey: 'next.fixAndVerifyDetail' };
    default:
      return { action: t(locale as Parameters<typeof t>[0], 'next.fillProposal'), command: null, detailKey: 'next.fillProposalDetail' };
  }
}

/**
 * module-scoped-env-smoke（spec/environments.md §14.7）：ready-to-smoke 的 auto 命令带上活跃提案
 * DEPLOY_DONE 记录的环境；旧空格式、environment 为 null 或读取失败时保持 `openlogos smoke`。
 */
function smokeAutoCommand(root: string, slug: string): string {
  const read = readDeployDoneMarker(join(root, 'logos', 'changes', slug));
  if (read.kind !== 'valid' || typeof read.marker.environment !== 'string' || read.marker.environment === '') {
    return 'openlogos smoke';
  }
  const env = read.marker.environment;
  return `openlogos smoke --env ${/^[A-Za-z0-9._:@/+-]+$/.test(env) ? env : `'${env.replace(/'/g, `'\\''`)}'`}`;
}

export async function next(format: OutputFormat = 'text', moduleId?: string, auto: boolean = false) {
  const root = process.cwd();
  const configPath = join(root, 'logos', 'logos.config.json');

  if (!existsSync(configPath)) {
    if (format === 'json') {
      console.error(JSON.stringify(makeErrorEnvelope(
        'next', 'PROJECT_NOT_INITIALIZED', 'logos/logos.config.json not found.',
      )));
      process.exit(1);
    }
    console.error('Error: logos/logos.config.json not found.');
    console.error('Run `openlogos init` first to initialize the project.');
    process.exit(1);
  }

  // Validate --module if provided
  if (moduleId) {
    const yamlPath = join(root, 'logos', 'logos-project.yaml');
    if (existsSync(yamlPath)) {
      try {
        const yaml = parseYaml(readFileSync(yamlPath, 'utf-8'));
        const mods = Array.isArray(yaml?.modules) ? yaml.modules as Array<{ id: string }> : [];
        if (!mods.find(m => m.id === moduleId)) {
          console.error(`Error: Module '${moduleId}' not found in logos-project.yaml.`);
          console.error('Run `openlogos module list` to see available modules.');
          process.exit(1);
        }
      } catch { /* ignore */ }
    }
  }

  const locale = readLocale(root);

  // M2 切片 1b：cmd: 谓词求值（仅 next）。当前节点是待执行 cmd 节点 → 执行一次（budget=1，transient，不写 marker），
  // 结果回灌派生（cmdEval），让本次 next 输出反映 done/failed/active 续推态。status/watch 不走此路径。
  let cmdEval: CmdEval | undefined;
  let cmdResult: { node_id: string; predicate_field: 'done_when' | 'fail_when'; exit_code: number | null; timed_out: boolean; satisfied: boolean } | undefined;
  try {
    const observe = deriveActiveOverlay(root, moduleId);
    const pc = observe?.pending_cmd;
    if (pc) {
      let runRes: Awaited<ReturnType<typeof runFlowCmd>>;
      try {
        runRes = await runFlowCmd(pc.command, root, pc.timeout_seconds);
      } catch (e) {
        if (e instanceof CmdSpawnError) {
          // 契约（cli-json-output.md §6.1）：message 须含节点 id + 命令名 + errno
          const msg = locale === 'zh'
            ? `cmd 节点 \`${pc.node_id}\` 命令无法启动：${pc.command}（${e.errno}）`
            : `cmd node \`${pc.node_id}\` command failed to spawn: ${pc.command} (${e.errno})`;
          if (format === 'json') {
            console.error(JSON.stringify(makeErrorEnvelope('next', 'FLOW_CMD_SPAWN_FAILED', msg)));
          } else {
            console.error(`✖ ${msg}`);
          }
          process.exit(1);
        }
        throw e;
      }
      const satisfied = runRes.exitCode === 0 && !runRes.timedOut;
      cmdEval = { node_id: pc.node_id, satisfied };
      cmdResult = {
        node_id: pc.node_id, predicate_field: pc.predicate_field,
        exit_code: runRes.exitCode, timed_out: runRes.timedOut, satisfied,
      };
    }
  } catch (e) {
    if (e instanceof BaselineCommitInProgressError) {
      if (format === 'json') console.error(JSON.stringify(makeErrorEnvelope('next', e.code, e.message)));
      else console.error(`✖ ${e.message}`);
      process.exit(1);
    }
    if (e instanceof FlowError) {
      if (format === 'json') {
        console.error(JSON.stringify(makeErrorEnvelope('next', e.code, e.message)));
      } else {
        console.error(`✖ flow 配置错误（${e.code}）：${e.message}`);
      }
      process.exit(1);
    }
    throw e;
  }

  // S30：builtin gate（verify/deploy/smoke）接 cmd: 时，next 求值该 gate cmd（budget=1，与 overlay-add cmd 共享）。
  // 仅当 overlay-add cmd 未消耗 budget（cmdEval 未定）时才评 builtin gate；①无入参派生定位前沿 → ②求值 → ③回灌。
  let cmdGateEval: CmdGateEval | undefined;
  if (!cmdEval) {
    try {
      const base = collectStatusData(root, moduleId);
      // 定位前沿 step：**指定了 --module 时只看该模块自身的活跃提案**——绝不回退顶层 proposal_step，
      // 否则会执行用户未指定的其它模块活跃提案的 cmd gate（High）。
      let baseStep: string | undefined;
      if (moduleId) {
        baseStep = base.modules?.find(m => m.id === moduleId)?.active_change?.proposal_step ?? undefined;
      } else {
        const activeMod = base.modules?.find(m => m.active_change?.slug === (base.active_change ?? undefined));
        baseStep = activeMod?.active_change?.proposal_step ?? base.proposal_step ?? undefined;
      }
      const gate = baseStep ? deriveLaunchedCmdGate(root, baseStep) : null;
      if (gate) {
        let runRes: Awaited<ReturnType<typeof runFlowCmd>>;
        try {
          runRes = await runFlowCmd(gate.command, root, gate.timeout_seconds);
        } catch (e) {
          if (e instanceof CmdSpawnError) {
            const msg = locale === 'zh'
              ? `cmd gate \`${gate.node_id}.${gate.field}\` 命令无法启动：${gate.command}（${e.errno}）`
              : `cmd gate \`${gate.node_id}.${gate.field}\` command failed to spawn: ${gate.command} (${e.errno})`;
            if (format === 'json') console.error(JSON.stringify(makeErrorEnvelope('next', 'FLOW_CMD_SPAWN_FAILED', msg)));
            else console.error(`✖ ${msg}`);
            process.exit(1);
          }
          throw e;
        }
        const satisfied = runRes.exitCode === 0 && !runRes.timedOut;
        cmdGateEval = { node_id: gate.node_id, field: gate.field, satisfied };
        cmdResult = {
          node_id: gate.node_id, predicate_field: gate.field,
          exit_code: runRes.exitCode, timed_out: runRes.timedOut, satisfied,
        };
      }
    } catch (e) {
      if (e instanceof BaselineCommitInProgressError) {
        if (format === 'json') console.error(JSON.stringify(makeErrorEnvelope('next', e.code, e.message)));
        else console.error(`✖ ${e.message}`);
        process.exit(1);
      }
      if (e instanceof FlowError) {
        if (format === 'json') console.error(JSON.stringify(makeErrorEnvelope('next', e.code, e.message)));
        else console.error(`✖ flow 配置错误（${e.code}）：${e.message}`);
        process.exit(1);
      }
      throw e;
    }
  }

  let data: ReturnType<typeof collectStatusData>;
  try {
    data = collectStatusData(root, moduleId, cmdEval, cmdGateEval);
  } catch (e) {
    if (e instanceof BaselineCommitInProgressError) {
      if (format === 'json') console.error(JSON.stringify(makeErrorEnvelope('next', e.code, e.message)));
      else console.error(`✖ ${e.message}`);
      process.exit(1);
    }
    if (e instanceof FlowError) {
      if (format === 'json') {
        console.error(JSON.stringify(makeErrorEnvelope('next', e.code, e.message)));
      } else {
        console.error(`✖ flow 配置错误（${e.code}）：${e.message}`);
      }
      process.exit(1);
    }
    throw e;
  }

  // baseline-seed-legacy-default-unify：legacy 派生态判定——raw yaml 无显式枚举（归一化后仍 undefined）的 adopted 模块。
  // 有效状态本身来自 collectStatusData 的 helper 派生；此处只判「是否派生值」以附 sync 迁移提示。
  const legacySeedModuleIds = new Set<string>(
    (readProjectYaml(root).data?.modules ?? [])
      .filter(m => isAdoptedBootstrap(m.bootstrap) && m.baseline_seed_state === undefined)
      .map(m => m.id),
  );

  // Read guard module
  let guardModule: string | null = null;
  const guardPath = join(root, 'logos', '.openlogos-guard');
  if (existsSync(guardPath)) {
    try {
      const guard = JSON.parse(readFileSync(guardPath, 'utf-8'));
      guardModule = guard.module || null;
    } catch { /* ignore */ }
  }

  // Build per-module next items if modules exist
  let moduleItems: NextModuleItem[] | undefined;
  if (data.modules && data.modules.length > 0) {
    moduleItems = data.modules.map(m => buildModuleNextItem(
      root,
      {
        id: m.id, name: m.name, lifecycle: m.lifecycle, bootstrap: m.bootstrap,
        baseline_seed_state: m.baseline_seed_state,
        baseline_seed_legacy: legacySeedModuleIds.has(m.id),
        suggestion: m.suggestion,
        active_change: m.active_change ? {
          slug: m.active_change.slug,
          proposal_step: m.active_change.proposal_step,
          reason: m.active_change.reason,
          deployment_decision_conflict: m.active_change.deployment_decision_conflict,
          deployment_decision_conflict_reason: m.active_change.deployment_decision_conflict_reason,
          deployment_warnings: m.active_change.deployment_warnings,
          plan_state: m.active_change.plan_state,
          code_planning_diagnostic: m.active_change.code_planning_diagnostic,
          state_inconsistency: m.active_change.state_inconsistency,
        } : null,
      },
      data.active_change,
      guardModule,
      locale,
    ));
    // M2 切片 1a：透传 overlay current_node，并在卡住时把 action 指向该节点（Review F3）
    moduleItems = moduleItems.map((item, i) => {
      const cn = data.modules![i].current_node;
      const ls = data.modules![i].loop_state;
      const ss = data.modules![i].slice_state;
      const sv = data.modules![i].slice_verification_state;
      const cg = data.modules![i].cmd_gate;
      const ad = data.modules![i].automation_diagnostic;
      // expose-code-required-field：把 status active_change.code_required 平铺到 next 的 module 级（仅活跃提案时）。
      const cr = data.modules![i].active_change?.code_required;
      // contract-self-description 切片1（C3）：facts 同样平铺到 module 级（仅活跃提案时）。
      const fx = data.modules![i].active_change?.facts;
      // contract-self-description 切片2（C1）：step_meta 同样平铺（仅活跃提案时）。
      const stm = data.modules![i].active_change?.step_meta;
      // brownfield-adopter（S33）：透传现状基线覆盖率与状态（与 status 同源同字段）。
      const bc = data.modules![i].baseline_coverage;
      const bss = data.modules![i].baseline_seed_state;
      // add-feature-model（S34）：透传 feature 分组（与 status 同源同字段）。
      const ft = data.modules![i].features;
      const withFields: NextModuleItem = {
        ...item,
        ...(cn ? { current_node: cn } : {}),
        ...(ls ? { loop_state: ls } : {}),
        ...(ss ? { slice_state: ss } : {}),
        ...(sv ? { slice_verification_state: sv } : {}),
        ...(cg ? { cmd_gate: cg } : {}),
        ...(ad ? { automation_diagnostic: ad } : {}),
        ...(cr !== undefined ? { code_required: cr } : {}),
        ...(fx ? { facts: fx } : {}),
        ...(stm ? { step_meta: stm } : {}),
        ...(bss ? { baseline_seed_state: bss } : {}),
        ...(bc ? { baseline_coverage: bc } : {}),
        ...(ft !== undefined ? { features: ft } : {}),
      };
      if (cn) {
        return {
          ...withFields,
          action: locale === 'zh'
            ? `先完成 overlay 节点「${cn.name}」（${cn.id}）${cn.state === 'failed' ? '（失败，需修复）' : ''}`
            : `Finish overlay node "${cn.name}" (${cn.id})${cn.state === 'failed' ? ' (failed — fix it)' : ''}`,
          command: null,
          detail: locale === 'zh' ? '当前流程卡在 overlay 节点，完成其判定后再推进后续步骤。'
            : 'Flow is at an overlay node; finish it before later steps.',
        };
      }
      // M2 切片 2：loop 阻塞时模块项指向 loop（前沿到 verify、跑过≥1 轮、未收敛、未被 overlay 节点抢占，F1）
      const m = data.modules![i];
      const mAtVerify = m.active_change?.proposal_step === 'ready-to-verify'
        || m.active_change?.proposal_step === 'verify-failed' || m.current_phase === 'phase.3-6';
      // verify-precheck-not-loop-iter code-r1 F1：已耗尽的循环先走耗尽门，不被同轮局部通过的 repair 诊断覆盖
      const mRecoverableGlobalVerify = ad?.reason === 'global-verify-failed' && ad.human_action_required === false && !ls?.escalated;
      if (ls && isLoopBlocking(ls, mAtVerify) && !mRecoverableGlobalVerify) {
        return {
          ...withFields,
          action: ls.escalated
            ? (locale === 'zh' ? `loop 已达迭代上限 ${ls.max_iters} 轮仍未绿 → 升级人类确认` : `Loop hit max_iters=${ls.max_iters} — human decision needed`)
            : (locale === 'zh' ? `loop 第 ${ls.iteration}/${ls.max_iters} 轮未绿 → 修复后重跑 openlogos verify` : `Loop round ${ls.iteration}/${ls.max_iters} not green — fix and rerun openlogos verify`),
          command: null,
          detail: locale === 'zh' ? '修复后重跑 verify；测试绿即出环续推。' : 'Fix and rerun verify; loop exits once green.',
        };
      }
      return withFields;
    });
  }

  // Global action (legacy / no-modules path)
  let action: string;
  let command: string | null = null;
  let detail: string;

  if (data.lifecycle === 'launched') {
    if (!data.active_change) {
      const bootstrapModule = data.modules?.find(m => m.lifecycle === 'launched' && isAdoptedBootstrap(m.bootstrap));
      if (bootstrapModule) {
        // baseline-seed-legacy-default-unify：有效状态一律经共享 helper（唯一事实源；status 已恒派生 → 短路）。
        const seedState: BaselineSeedState = effectiveBaselineSeedState(root, bootstrapModule.id, bootstrapModule.baseline_seed_state).state;
        action = t(locale, 'next.createChange');
        command = 'openlogos change <slug>';
        detail = adoptedDirectChangeDetail(locale, seedState);
      } else {
        action = t(locale, 'next.createChange');
        command = 'openlogos change <slug>';
        detail = t(locale, 'next.createChangeDetail');
      }
    } else {
      const slug = data.active_change;
      const activeModule = data.modules?.find(m => m.active_change?.slug === slug);
      if (activeModule?.active_change?.deployment_decision_conflict) {
        action = locale === 'zh' ? '修正部署决策冲突' : 'Fix deployment decision conflict';
        command = null;
        detail = activeModule.active_change.deployment_decision_conflict_reason
          || activeModule.active_change.deployment_warnings?.join(' ')
          || (locale === 'zh'
            ? 'proposal.md 与 tasks.md 的部署决策不一致，请先修正。'
            : 'proposal.md and tasks.md disagree on deployment decisions — fix them first.');
      } else {
        const nextAction = actionForProposalStep(locale, data.proposal_step);
        action = nextAction.action;
        command = nextAction.command;
        detail = t(locale, nextAction.detailKey, { slug });
        detail += replanHintFor(root, slug, data.proposal_step, locale);
      }
    }
  } else if (data.all_done) {
    action = t(locale, 'next.launch');
    command = 'openlogos launch';
    detail = t(locale, 'launch.suggest');
  } else {
    const firstModule = data.modules?.find(m => isAdoptedBootstrap(m.bootstrap) || m.lifecycle === 'initial');
    const bootstrapAdopted = isAdoptedBootstrap(firstModule?.bootstrap)
      || firstModule?.phase_progress?.['phase.1']?.skip_reason === 'bootstrap-adopted'
      || firstModule?.phase_progress?.['phase.2']?.skip_reason === 'bootstrap-adopted'
      || firstModule?.phase_progress?.['phase.3-0']?.skip_reason === 'bootstrap-adopted'
      || firstModule?.phase_progress?.['phase.1']?.skip_reason === 'bootstrap-skipped'
      || firstModule?.phase_progress?.['phase.2']?.skip_reason === 'bootstrap-skipped'
      || firstModule?.phase_progress?.['phase.3-0']?.skip_reason === 'bootstrap-skipped';

    if (bootstrapAdopted && !data.active_change) {
      // baseline-seed-legacy-default-unify：有效状态一律经共享 helper（唯一事实源；status 已恒派生 → 短路）。
      // bootstrapAdopted 为 true 蕴含 firstModule 存在（其判定全部引用 firstModule）。
      const seedState: BaselineSeedState = effectiveBaselineSeedState(root, firstModule!.id, firstModule!.baseline_seed_state).state;
      action = t(locale, 'next.createChange');
      command = 'openlogos change <slug>';
      detail = adoptedDirectChangeDetail(locale, seedState);
    } else {
      action = data.suggestion;
      command = null;
      detail = data.current_phase
        ? t(locale, 'next.phaseDetail', { phase: data.current_phase })
        : '';
    }
  }

  // 切片 C：--auto skip-gate（最小 A 方案，仅作用于现有 launched 停顿点）。默认（无 --auto）行为 1:1 不变。
  let autoGateId: string | null = null;
  let autoSkippable: boolean | null = null;
  let gateAutoPassed = false;
  let planGateAutoConsumed = false;
  let sliceGateAutoConsumed = false;
  // M2 切片 1a（R2 安全）：当前节点为未完成的 overlay-added 节点时，gate 未到达 → 不得 auto-pass。
  const activeStatusMod = data.modules?.find(m => m.active_change?.slug === data.active_change);
  const blockedByOverlayNode = Boolean(activeStatusMod?.current_node || data.current_node);
  // M2 切片 2：loop 阻塞仅当前沿已到 verify、跑过≥1 轮、未收敛（F1：不抢占 ready-to-merge 等前序停顿点）
  const loopState = activeStatusMod?.loop_state ?? data.loop_state;
  const automationDiagnostic = activeStatusMod?.automation_diagnostic ?? data.automation_diagnostic;
  const automationDiagnosticStep = activeStatusMod?.active_change?.proposal_step ?? data.proposal_step;
  // verify-precheck-not-loop-iter code-r1 F1：已耗尽（escalated）的循环先走既有耗尽门；只有尚有预算时才采纳 repair 诊断
  const recoverableGlobalVerify = automationDiagnostic?.reason === 'global-verify-failed'
    && automationDiagnostic.human_action_required === false
    && !loopState?.escalated
    && canConsumeAutomationDiagnosticAtStep(automationDiagnosticStep);
  const loopAtVerify = data.proposal_step === 'ready-to-verify' || data.proposal_step === 'verify-failed'
    || data.current_phase === 'phase.3-6';
  const blockedByLoop = isLoopBlocking(loopState, loopAtVerify);
  const blockedByHardLoop = blockedByLoop && !recoverableGlobalVerify;
  // S30·#1：--module 指向**非活跃模块**时禁用 auto gate——绝不给其它模块的活跃提案写 GATE_AUTO_PASSED。
  // （data.active_change 是 guard 顶层 = 活跃模块；过滤模块若无匹配的活跃提案 → activeStatusMod 为空 → 不放行）
  const autoEnabled = !moduleId || Boolean(activeStatusMod);
  if (auto && autoEnabled) {
    if (blockedByOverlayNode) {
      // R2 安全（优先于 loop 达上限 / 普通 gate）：仍卡在未完成 overlay-added 节点（active/failed）→ gate 未到达。
      // 即便 loop 已 escalated 且 exhausted_gate.skippable:true，也**不得** auto-pass、不写 GATE_AUTO_PASSED；gate_id/skippable 置 null。
      autoGateId = null;
      autoSkippable = null;
    } else if (blockedByHardLoop && loopState?.escalated) {
      // R1 / S29：达上限 → loop 退出 human gate。默认（未写 exhausted_gate）固定不可跳、照常阻塞、不写 GATE_AUTO_PASSED；
      // overlay 显式 exhausted_gate.skippable:true 时 → 高危 auto 放行未收敛代码（需活跃提案以落审计）。
      autoGateId = loopExhaustedGateId(loopState.subflow_id);
      if (loopState.exhausted_skippable === true) {
        autoSkippable = true;
        if (data.active_change) {
          appendGateAutoPassed(root, data.active_change, autoGateId, data.proposal_step ?? 'loop-exhausted');
          gateAutoPassed = true;
          const passed = loopExhaustedAutoPassMessage(locale, autoGateId);
          action = passed.action; command = passed.command; detail = passed.detail;
          const mi = moduleItems?.find(m => m.active_change === data.active_change);
          if (mi) { mi.action = passed.action; mi.command = passed.command; mi.detail = passed.detail; }
        }
      } else {
        autoSkippable = false;
      }
    } else {
      // Review F3：loop 未收敛时还没到 gate 边界 → gate_id/skippable 置 null（overlay 节点已在上面优先处理）
      const blocked = blockedByHardLoop;
      const gate = (data.proposal_step && !blocked) ? gateForProposalStep(data.proposal_step) : null;
      autoGateId = gate ? gate.gate_id : null;
      autoSkippable = gate ? gate.skippable : null;
      if (gate && gate.skippable && data.active_change && !blocked) {
        if (gate.gate_id === 'slice-exit'
          && data.proposal_step === 'ready-to-implement'
          && !isSliceExitAutoReady(root, data.active_change)) {
          // [code] 未 filled（前沿 plan-slices），不放行。next_node 由下方 resolveNextNode 重读 tasks.md 自动派生 plan-slices。
          autoGateId = null;
          autoSkippable = null;
        } else {
          appendGateAutoPassed(root, data.active_change, gate.gate_id, data.proposal_step!);
          gateAutoPassed = true;
          if (gate.gate_id === 'plan-exit' && data.proposal_step === 'ready-to-delta') {
            writePlanApproved(root, data.active_change);
            planGateAutoConsumed = true;
            const mintedDelta = mintStep('delta-writing'); // 覆盖点唯一铸造（C1/F5）：步骤与 step_meta 成对产出
            data.proposal_step = mintedDelta.proposal_step;
            const activeModule = data.modules?.find(m => m.active_change?.slug === data.active_change);
            if (activeModule?.active_change) {
              activeModule.active_change.proposal_step = mintedDelta.proposal_step;
              activeModule.active_change.proposal_step_label = t(locale, 'status.proposalStep.delta-writing');
              activeModule.active_change.step_meta = mintedDelta.step_meta;
              activeModule.active_change.plan_state = {
                ...activeModule.active_change.plan_state,
                plan_gate_pending: false,
                plan_approved: true,
                diagnostic: 'plan gate 已消费，继续派发 write-delta。',
              } as PlanState;
            }
            const nextAction = actionForProposalStep(locale, 'delta-writing');
            action = nextAction.action;
            command = nextAction.command;
            detail = t(locale, nextAction.detailKey, { slug: data.active_change });
            const mi = moduleItems?.find(m => m.active_change === data.active_change);
            if (mi) {
              mi.proposal_step = mintedDelta.proposal_step;
              mi.step_meta = mintedDelta.step_meta;
              if (mi.plan_state) {
                mi.plan_state = {
                  ...mi.plan_state,
                  plan_gate_pending: false,
                  plan_approved: true,
                  diagnostic: 'plan gate 已消费，继续派发 write-delta。',
                };
              }
              mi.action = action;
              mi.command = command;
              mi.detail = detail;
            }
          } else if (gate.gate_id === 'slice-exit' && data.proposal_step === 'ready-to-implement') {
            // split-slice-planner-stage：消费 slice-exit → 写 SLICES_APPROVED，续推到 coding（同次响应重新派生，保留 next_node=code）。
            writeSlicesApproved(root, data.active_change);
            sliceGateAutoConsumed = true;
            const mintedCoding = mintStep('coding'); // 覆盖点唯一铸造（C1/F5）
            data.proposal_step = mintedCoding.proposal_step;
            const activeModule = data.modules?.find(m => m.active_change?.slug === data.active_change);
            if (activeModule?.active_change) {
              activeModule.active_change.proposal_step = mintedCoding.proposal_step;
              activeModule.active_change.proposal_step_label = t(locale, 'status.proposalStep.coding');
              activeModule.active_change.step_meta = mintedCoding.step_meta;
            }
            const nextAction = actionForProposalStep(locale, 'coding');
            action = nextAction.action;
            command = nextAction.command;
            detail = t(locale, nextAction.detailKey, { slug: data.active_change });
            const mi = moduleItems?.find(m => m.active_change === data.active_change);
            if (mi) {
              mi.proposal_step = mintedCoding.proposal_step;
              mi.step_meta = mintedCoding.step_meta;
              mi.action = action;
              mi.command = command;
              mi.detail = detail;
            }
            // contract-self-description 切片1（C2/C3）：消费后磁盘已有 SLICES_APPROVED——同次响应按
            // 「同一磁盘状态同一输出」重新派生 facts 与 loop_state（四事实此刻齐备 → loop_state 挂出，
            // 下游 withSlice 才能注入 next_node.slice 上下文）。
            const consumedDir = join(root, 'logos', 'changes', data.active_change);
            if (activeModule?.active_change) {
              activeModule.active_change.facts = deriveProposalFacts(consumedDir);
              const rederived = deriveLoopState(
                root,
                activeModule as unknown as Parameters<typeof deriveLoopState>[1],
                consumedDir,
                (data.modules?.length ?? 1) > 1,
              );
              if (rederived) activeModule.loop_state = rederived;
              if (mi) {
                mi.facts = activeModule.active_change.facts;
                if (rederived) mi.loop_state = rederived;
              }
            } else if (data.modules === undefined) {
              // code review F4：legacy 项目（无 modules[]）同样按「消费后同一磁盘状态重新派生」——
              // 否则同次响应 proposal_step 已 coding、marker 已写，顶层 loop_state 却仍是消费前快照（缺席），
              // 首次 code 派发拿不到 loop/slice 上下文。
              const legacyMod = { id: guardModule ?? 'core', name: guardModule ?? 'core', lifecycle: 'launched' as const };
              const rederivedLegacy = deriveLoopState(root, legacyMod as Parameters<typeof deriveLoopState>[1], consumedDir, false);
              if (rederivedLegacy) data.loop_state = rederivedLegacy;
            }
          } else {
            const passed = autoPassMessage(locale, gate.gate_id, data.proposal_step!, data.active_change);
            action = passed.action; command = passed.command; detail = passed.detail;
            const mi = moduleItems?.find(m => m.active_change === data.active_change);
            if (mi) { mi.action = passed.action; mi.command = passed.command; mi.detail = passed.detail; }
          }
        }
      }
    }
  }

  // Review F3：当前卡在未完成 overlay 节点 → 顶层 action/detail 指向该节点，不再提示后续 builtin gate/merge/verify
  const overlayCur = activeStatusMod?.current_node ?? data.current_node;
  if (overlayCur) {
    action = locale === 'zh'
      ? `先完成 overlay 节点「${overlayCur.name}」（${overlayCur.id}）${overlayCur.state === 'failed' ? '（失败，需修复）' : ''}`
      : `Finish overlay node "${overlayCur.name}" (${overlayCur.id})${overlayCur.state === 'failed' ? ' (failed — fix it)' : ''}`;
    command = null;
    detail = locale === 'zh' ? '当前流程卡在 overlay 节点，完成其判定后再推进后续步骤。'
      : 'Flow is at an overlay node; finish it before later steps.';
  }

  // M2 切片 2：loop 阻塞时顶层 action/detail 指向 loop（未被 overlay 节点抢占、且前沿已到 verify 时，F1）
  // S29：若达上限已被 auto 放行（gateAutoPassed），保留放行文案、不再覆盖为阻塞措辞。
  if (blockedByHardLoop && loopState && !overlayCur && !gateAutoPassed) {
    if (loopState.escalated) {
      action = locale === 'zh'
        ? `loop 已达迭代上限 ${loopState.max_iters} 轮仍未绿 → 升级人类确认（继续迭代 / 调整 / 放弃）`
        : `Loop hit max_iters=${loopState.max_iters} without green — human decision needed (continue / adjust / abandon)`;
      detail = locale === 'zh'
        ? `达迭代上限是人类确认点（gate: ${loopExhaustedGateId(loopState.subflow_id)}）；可调大 max_iters 续跑或修到测试绿。`
        : `Reaching max_iters is a human gate (gate: ${loopExhaustedGateId(loopState.subflow_id)}).`;
    } else {
      action = locale === 'zh'
        ? `loop 第 ${loopState.iteration}/${loopState.max_iters} 轮未绿 → 修复后重跑 openlogos verify（继续迭代）`
        : `Loop round ${loopState.iteration}/${loopState.max_iters} not green — fix and rerun openlogos verify`;
      detail = locale === 'zh'
        ? '让 working_agent 修复后重跑 verify；测试绿即出环续推。'
        : 'Fix and rerun verify; the loop exits once tests are green.';
    }
    command = null;
  }

  // base data 的 current_node：契约规定有 modules[] 时挂 modules[].current_node，仅 legacy 无 modules[] 才回退顶层（Review F4）
  const baseCurrentNode = data.modules === undefined ? data.current_node : undefined;
  // loop_state：有 modules[] 时挂 modules[].loop_state（透传），legacy 才回退顶层
  const baseLoopState = data.modules === undefined ? data.loop_state : undefined;
  // slice_state：同构挂载——有 modules[] 时挂 modules[].slice_state，legacy 才回退顶层
  const baseSliceState = data.modules === undefined ? data.slice_state : undefined;
  const baseSliceVerificationState = data.modules === undefined ? data.slice_verification_state : undefined;
  const basePlanState = data.modules === undefined ? data.plan_state : undefined;

  // S28：next_node 编排提示——modules[] 各项 + legacy 顶层。R4 auto 放行默认省略；
  // plan-exit 被消费后已重新派生到 write-delta，按窄例外保留 next_node。
  const nextNodeFor = (sm: { id: string; name: string; lifecycle: 'initial' | 'launched'; current_phase: string | null; current_node?: CurrentNode; loop_state?: LoopState; automation_diagnostic?: AutomationDiagnostic; active_change?: { proposal_step: string; slug?: string } | null }, gap: boolean): NextNode | null => {
    const step = sm.active_change?.proposal_step ?? null;
    const atVerify = step === 'ready-to-verify' || step === 'verify-failed' || sm.current_phase === 'phase.3-6';
    const recoverable = sm.automation_diagnostic?.reason === 'global-verify-failed'
      && sm.automation_diagnostic.human_action_required === false
      && !sm.loop_state?.escalated
      && canConsumeAutomationDiagnosticAtStep(step);
    // R8：透传活跃提案目录，供 resolveNextNode 判 [code] 脱模板 + SLICES_APPROVED 以二分 slice-exit 前沿。
    const proposalDir = sm.active_change?.slug ? join(root, 'logos', 'changes', sm.active_change.slug) : undefined;
    return resolveNextNode(root, { id: sm.id, name: sm.name, lifecycle: sm.lifecycle }, {
      currentNode: sm.current_node, proposalStep: step, currentPhase: sm.current_phase,
      loopBlocking: isLoopBlocking(sm.loop_state, atVerify), loopEscalated: recoverable ? false : sm.loop_state?.escalated,
      gateAutoPassed: gap, proposalDir,
    });
  };
  // 切片6：切片循环阻塞在 code 工作节点（next_node.id==='code'）且未达上限时，注入 next_node.slice = slice_state.current。
  const withSlice = (nn: NextNode | null, ls: LoopState | undefined, ss: SliceState | undefined, _atVerify: boolean): NextNode | null => {
    if (!nn || nn.id !== 'code') return nn;
    if (!ss || ss.current == null) return nn;
    // 切片循环激活（until=code_slices_green）、未收敛、未达上限 → 注入 next_node.slice。
    // 不依赖 isLoopBlocking（其要求 iteration≥1 + verify 前沿）：正常 coding 阶段 next_node 已指向 code、
    // slice_state.current 有值，宿主需据此注入"只做这一片"上下文（spec/cli-json-output.md §3.10(4)）。
    if (!ls || ls.until !== 'code_slices_green' || ls.converged) return nn;
    return {
      ...nn,
      slice: ss.current,
      ...(ss.current_children && ss.current_children.length > 0 ? { slice_children: ss.current_children } : {}),
    };
  };
  // R5：命令级建议（创建提案 / 补 baseline / launch）时省略 next_node——这类不是某个 flow 节点。
  // 顶层 command 是 `openlogos change …`/`openlogos launch` 即命令级（如 adopted 补 baseline：current_phase 虽非空，
  // 但真实建议是 add-baseline-docs，不能误把 scenario-modeling 当 next_node）。
  const isCommandLevel = (cmd: string | null): boolean => Boolean(cmd && /^openlogos\s+(change|launch|baseline-seed)\b/.test(cmd));
  const commandLevelTop = isCommandLevel(command);
  if (moduleItems && data.modules) {
    moduleItems = moduleItems.map((item, i) => {
      if (commandLevelTop || isCommandLevel(item.command)) return item; // 命令级建议 → 省略 next_node
      const gap = gateAutoPassed && !planGateAutoConsumed && !sliceGateAutoConsumed && item.active_change === data.active_change;
      const sm = data.modules![i];
      const smStep = sm.active_change?.proposal_step ?? null;
      const smAtVerify = smStep === 'ready-to-verify' || smStep === 'verify-failed' || sm.current_phase === 'phase.3-6';
      const nn = withSlice(nextNodeFor(sm, gap), sm.loop_state, sm.slice_state, smAtVerify);
      return nn ? { ...item, next_node: nn } : item;
    });
    moduleItems = moduleItems.map((item, index) => {
      const state = data.modules![index].slice_verification_state;
      if (!state?.reason) return item;
      const recovery = manifestRecoveryNode(state);
      // §2.53.6 / 架构 §四十三.1：恢复的**执行权**归 OpenLogos——此处创建或返回事务投影，
      // 而非仅返回一个建议节点。无失效态不创建；已有活跃事务则幂等返回。
      const nextItem: NextModuleItem = {
        ...item,
        reason: state.reason as ProposalBlockReason,
        action: recovery
          ? `恢复测试—切片清单（${state.reason}）`
          : `测试—切片清单保守阻塞（${state.reason}）`,
        command: null,
        // 恢复回归只读建议：next 不创建任何事务、无写副作用，直接指向唯一写入口。
        detail: recovery
          ? '测试—切片清单需要重建：请重跑 `openlogos slice plan --file <slices.json>`（幂等覆盖），保留既有任务与 checkpoint。'
          : '未知主版本或归属歧义不得自动覆盖；请人工消歧或升级兼容后重试。',
        ...(recovery ? { next_node: recovery } : {}),
      };
      if (!recovery) delete nextItem.next_node;
      return nextItem;
    });
  }
  let baseNextNode: NextNode | undefined;
  if (data.modules === undefined && !commandLevelTop) {
    const baseAtVerify = data.proposal_step === 'ready-to-verify' || data.proposal_step === 'verify-failed'
      || data.current_phase === 'phase.3-6';
    baseNextNode = withSlice(nextNodeFor({
      id: 'core', name: 'core', lifecycle: data.lifecycle === 'launched' ? 'launched' : 'initial',
      current_phase: data.current_phase, current_node: data.current_node, loop_state: data.loop_state,
      automation_diagnostic: data.automation_diagnostic,
      active_change: data.proposal_step ? { proposal_step: data.proposal_step, slug: data.active_change ?? undefined } : null,
    }, gateAutoPassed && !planGateAutoConsumed && !sliceGateAutoConsumed), data.loop_state, data.slice_state, baseAtVerify) ?? undefined;
    if (baseSliceVerificationState?.reason) {
      baseNextNode = manifestRecoveryNode(baseSliceVerificationState) ?? undefined;
    }
  }

  // M2 切片 1b：cmd 执行后，顶层 action/detail 反映命令结果（done 续推 / 未通过重试 / 超时）
  if (cmdResult) {
    const r = cmdResult;
    if (r.satisfied) {
      // 命令通过：done_when:cmd → 节点完成续推；fail_when:cmd 通过 → 命中失败（节点 failed，由 overlayCur 接管）。
      // 若续推后落到未收敛 loop / 其它 overlay 节点，detail 应由其接管，不覆盖（避免 action=loop 而 detail=cmd 不一致，F2）；cmd 结果仍在机器字段。
      if (r.predicate_field === 'done_when' && !blockedByLoop && !overlayCur) {
        detail = locale === 'zh'
          ? `命令通过（exit 0），cmd 节点已完成，继续后续步骤。`
          : `Command passed (exit 0); cmd node done — proceeding.`;
      }
    } else {
      const reason = r.timed_out
        ? (locale === 'zh' ? '命令超时' : 'command timed out')
        : (locale === 'zh' ? `命令未通过（exit ${r.exit_code ?? '?'}）` : `command did not pass (exit ${r.exit_code ?? '?'})`);
      detail = locale === 'zh'
        ? `${reason}；cmd 节点判定未满足，修复后重新运行 openlogos next 再次求值。`
        : `${reason}; cmd predicate not satisfied — fix and run openlogos next to re-evaluate.`;
    }
  }

  // S30·#1：指定 --module 时，顶层 active_change/proposal_step/action/detail 必须与**过滤后的模块**收敛，
  // 不得泄漏 guard 顶层（其它模块活跃提案）的建议——否则机器消费者会按顶层推进错误模块。
  let topActiveChange = data.active_change;
  let topProposalStep = data.proposal_step;
  let topReason = data.reason;
  if (moduleId && data.modules && data.modules.length === 1) {
    const md = data.modules[0];
    topActiveChange = md.active_change?.slug ?? null;
    topProposalStep = md.active_change?.proposal_step ?? null;
    topReason = md.active_change?.reason;
    const mi = moduleItems?.[0];
    if (mi) { action = mi.action; command = mi.command; detail = mi.detail; }
  }

  // smoke-manual-acceptance（§2.107.8、§2.107.9）：等待人工验收——剩余非空时建议人执行的 accept 命令原文（--auto 不放行）；
  // 剩余为空时建议重跑 smoke（与 ready-to-smoke 同口径）
  let manualAcceptance: NextData['manual_acceptance'];
  let manualRerunReady = false;
  if (topProposalStep === 'awaiting-manual-acceptance' && topActiveChange) {
    const ms = readProposalManualState(root, topActiveChange);
    if (ms?.waiting) {
      manualAcceptance = { environment: ms.environment, deploy_id: ms.waiting.deploy_id, remaining: ms.waiting.remaining };
      const envArg = /^[A-Za-z0-9._:@/+-]+$/.test(ms.environment) ? ms.environment : `'${ms.environment.replace(/'/g, `'\\''`)}'`;
      if (ms.waiting.remaining.length > 0) {
        // 评审 code-r1 F2：结果是人的选择，不预填；占位符整体加引号，原样执行时 CLI 收到 `<pass 或 fail>` 而以 ACCEPT_ARGS_INVALID 零写入拒绝
        command = `openlogos accept --env ${envArg} --deploy ${ms.waiting.deploy_id} --case ${ms.waiting.remaining.join(',')} --result '<pass 或 fail>'`;
        action = locale === 'zh'
          ? `等待人工验收：${ms.waiting.remaining.length} 条人工用例待人记录（只能由人执行）`
          : `Awaiting manual acceptance: ${ms.waiting.remaining.length} manual case(s) to be recorded by a human`;
        detail = locale === 'zh'
          ? `人工验收结果只能由人记录：逐条执行后按实际结果把 '<pass 或 fail>' 替换为 pass 或 fail（未替换时命令被拒绝、不写入；失败须加 --note "<说明>"，可只填部分用例），在终端以 \`! <命令>\` 执行或在 RunLogos 界面记录；AI 不得代记。全部记录后重跑 openlogos smoke --env ${envArg}。`
          : `Manual acceptance results can only be recorded by a human: after running each case, replace '<pass 或 fail>' with pass or fail (an unreplaced placeholder is rejected and nothing is written; add --note "<reason>" for failures; you may list only some cases), then run it in a terminal via \`! <command>\` or use the RunLogos UI; AI must not record them. Re-run openlogos smoke --env ${envArg} once all are recorded.`;
      } else {
        manualRerunReady = true;
        command = `openlogos smoke --env ${envArg}`;
        action = locale === 'zh' ? '人工结果已全部记录：重跑 openlogos smoke' : 'All manual results recorded: re-run openlogos smoke';
        detail = locale === 'zh'
          ? `人工用例已全部记录，明确授权执行 \`${command}\` 得出门禁结论。`
          : `All manual cases are recorded — explicitly request \`${command}\` to reach the gate verdict.`;
      }
      const mi = moduleItems?.find(m => m.active_change === topActiveChange);
      if (mi) { mi.action = action; mi.command = command; mi.detail = detail; }
    }
  }

  if (recoverableGlobalVerify && automationDiagnostic) {
    command = null;
    action = locale === 'zh'
      ? '全量 verify 未通过，但当前切片证据已成立 → 派发 repair/code'
      : 'Global verify failed but current slice evidence is valid — dispatch repair/code';
    detail = automationDiagnostic.remediation;
    const mi = moduleItems?.find(m => m.active_change === topActiveChange);
    if (mi) { mi.action = action; mi.command = command; mi.detail = detail; }
  }

  // auto-execute-redline-steps：--auto 下，非门 CLI 命令步骤（verify/smoke/archive）就绪时输出 auto_execute:true + command，
  // 供无人值守 driver 自动执行。硬红线排除：卡在 overlay 节点 / loop 阻塞（含达上限 loop-exhausted）/ failed 步骤均不置。
  // gate_auto_passed（flow 门）与 auto_execute（非门命令步骤）正交，同一响应至多一个为真。
  let autoExecute = false;
  const blockedBySliceManifest = Boolean(
    baseSliceVerificationState?.reason
      || moduleItems?.some(item => item.active_change === topActiveChange && item.slice_verification_state?.reason),
  );
  if (auto && autoEnabled && !blockedByOverlayNode && !blockedByHardLoop
    && !blockedBySliceManifest && !recoverableGlobalVerify && topActiveChange) {
    let autoCmd: string | null = null;
    if (topProposalStep === 'ready-to-verify') autoCmd = 'openlogos verify';
    else if (topProposalStep === 'ready-to-smoke') autoCmd = smokeAutoCommand(root, topActiveChange);
    // 等待人工验收且剩余为空：重跑 smoke 属既有 smoke standing 授权；剩余非空时不放行（硬停点，§2.107.9）
    else if (topProposalStep === 'awaiting-manual-acceptance' && manualRerunReady) autoCmd = command;
    else if (topProposalStep === 'verify-passed' || topProposalStep === 'deploy-done' || topProposalStep === 'smoke-passed') autoCmd = `openlogos archive ${topActiveChange}`;
    if (autoCmd) {
      autoExecute = true;
      command = autoCmd;
      action = locale === 'zh' ? `auto: 自动执行 ${autoCmd}（无需人工确认）` : `auto: run ${autoCmd} (no human confirmation)`;
      detail = locale === 'zh'
        ? `无人值守模式：standing 授权，直接执行 \`${autoCmd}\`，无需人类确认。`
        : `Unattended mode: standing authorization — run \`${autoCmd}\` directly without human confirmation.`;
      const mi = moduleItems?.find(m => m.active_change === topActiveChange);
      if (mi) { mi.action = action; mi.command = command; mi.detail = detail; }
    }
  }

  const result: NextData = {
    // add-feature-model（S34，delta-F1=B）：条件版本——响应含任一 modules[].features 时 1.1.0，否则 1.0.0
    contract: { version: contractVersion(
      (data.modules ?? []).some(m => m.features !== undefined),
      (moduleItems ?? []).some(m => m.slice_verification_state !== undefined)
        || baseSliceVerificationState !== undefined,
      (moduleItems ?? []).some(m => m.plan_state?.plan_package !== undefined)
        || basePlanState?.plan_package !== undefined,
    ) },
    action,
    command,
    detail,
    active_change: topActiveChange,
    proposal_step: topProposalStep,
    ...(topReason ? { reason: topReason } : {}),
    ...(moduleItems !== undefined ? { modules: moduleItems } : {}),
    ...(baseCurrentNode ? { current_node: baseCurrentNode } : {}),
    ...(baseLoopState ? { loop_state: baseLoopState } : {}),
    ...(baseSliceState ? { slice_state: baseSliceState } : {}),
    ...(baseSliceVerificationState ? { slice_verification_state: baseSliceVerificationState } : {}),
    ...(data.modules === undefined && data.cmd_gate ? { cmd_gate: data.cmd_gate } : {}),
    ...(data.modules === undefined && data.automation_diagnostic ? { automation_diagnostic: data.automation_diagnostic } : {}),
    ...(basePlanState ? { plan_state: basePlanState } : {}),
    // proposal-ui-ux-first 切片1：与 status 同构，直接透传 collectStatusData 计算的顶层诊断（省略即省略）。
    ...(data.product_type_confirmation ? { product_type_confirmation: data.product_type_confirmation } : {}),
    ...(data.capabilities ? { capabilities: data.capabilities } : {}),
    ...(baseNextNode ? { next_node: baseNextNode } : {}),
    ...(auto ? { auto: true, gate_id: autoGateId, skippable: autoSkippable, gate_auto_passed: gateAutoPassed } : {}),
    ...(autoExecute ? { auto_execute: true } : {}),
    ...(manualAcceptance ? { manual_acceptance: manualAcceptance } : {}),
    ...(cmdResult ? {
      cmd_node_id: cmdResult.node_id,
      cmd_predicate_field: cmdResult.predicate_field,
      cmd_exit_code: cmdResult.exit_code,
      cmd_timed_out: cmdResult.timed_out,
      cmd_satisfied: cmdResult.satisfied,
    } : {}),
  };

  if (format === 'json') {
    console.log(JSON.stringify(makeEnvelope('next', result)));
    return;
  }

  // AC-YAMLW-04：与 status 同源的降级告警（同一 formatYamlDegradedLines 渲染入口）
  for (const line of formatYamlDegradedLines(data.yaml_diagnostics, locale)) console.log(line);
  // knowledge-direct-intake（功能规格 §2.103.13）：知识检查有问题时的文本提示；JSON 输出不变
  { const hint = knowledgeStatusHint(root); if (hint) console.log(`⚠️  ${hint}`); }

  console.log(`\n💡 ${t(locale, 'next.title')}\n`);

  // S28（可选文本展示）：把 next_node 编排提示就近内联为一行「下一节点：<name>（skill: <skill>）」。
  // JSON 的 next_node 仍是硬契约；此处仅为人类可读的便利展示，省略时不影响任何机器消费方。
  const nextNodeLine = (nn: NextNode | undefined): string | null => {
    if (!nn) return null;
    const skill = nn.skill ? (locale === 'zh' ? `（skill: ${nn.skill}）` : ` (skill: ${nn.skill})`) : '';
    return `${t(locale, 'next.nextNode')}: ${nn.name}${skill}`;
  };

  if (moduleItems && moduleItems.length > 0) {
    for (const m of moduleItems) {
      const icon = m.lifecycle === 'initial' ? '🔄' : (m.action === 'blocked' ? '⏸️ ' : '✅');
      console.log(`  ${icon}  ${m.id} (${m.name})`);
      console.log(`       ${m.action}`);
      if (m.command) console.log(`       → ${m.command}`);
      if (m.detail) console.log(`       ${m.detail}`);
      const nl = nextNodeLine(m.next_node);
      if (nl) console.log(`       ${nl}`);
      // add-feature-model（S34，delta-F2）：feature 分组文本呈现（纯 pre-feature 时零字节零漂移）
      for (const line of formatFeaturesText(m.features)) console.log(line);
    }
  } else {
    console.log(`   ${action}`);
    if (command) console.log(`\n   → ${command}`);
    if (detail) console.log(`\n   ${detail}`);
    const nl = nextNodeLine(result.next_node);
    if (nl) console.log(`\n   ${nl}`);
  }
  console.log();
}
