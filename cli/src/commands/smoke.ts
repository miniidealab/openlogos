import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { readLocale, t } from '../i18n.js';
import { makeEnvelope, makeErrorEnvelope } from '../lib/json-output.js';
import type { OutputFormat } from '../lib/json-output.js';
import { normalizeSandboxConfig, runSandboxedCommand, buildInitialSandboxData, type SandboxData } from '../lib/sandbox.js';
import { parseJsonl } from './verify.js';
import {
  checkSmokeCoverage,
  resolveSmokeCommand,
  extractSmokeIdsFromContent,
  extractSmokeIdSetsFromContent,
  filterSmokeIdsByEnv,
  hasManualUtStCases,
  type SmokeCoverageCheck,
  type SmokeCoverageDiagnostic,
  type SmokeEnvFilter,
} from '../lib/smoke-coverage.js';
import { evaluateSmokePrecondition, readDeployDoneMarker, readLifecycleFacts } from '../lib/lifecycle-gate.js';
import type { LifecycleFacts } from '../lib/lifecycle-gate.js';
import {
  computeVerified, isDeployExecutionEnabled, loadEnvironmentRegistry, readDeploymentLedger, registryFailure, resolveEnvironment, ledgerStateForId, deployCompatibleWith,
} from '../lib/environments.js';
import { DEPLOY_LEDGER_REL } from '../lib/environments.js';
import type { CurrentDeployment, DeployLedgerRecord, EnvEvidence, RegistryLoad, SmokeLedgerRecord } from '../lib/environments.js';
import {
  activeProposalModule, gateReferenceDetails, gateReferenceMessage, isModuleScopeEnabled, moduleMismatchDetails, moduleMismatchMessage,
  modulesOwning, resolveModuleEnvironments, resolveTargetModule,
} from '../lib/module-env-scope.js';
import type { ModuleEnvDecl, TargetModule } from '../lib/module-env-scope.js';
import { isolatedSmokeModules, moduleSmokeConfig, resolveSmokeCaseSet, unknownSmokeModules } from '../lib/smoke-scope.js';
import { appendLedgerLine, appendLedgerLineLocked, removeOwnLedgerLine, withLedgerLock } from '../lib/deployment-ledger.js';
import { computeManualAcceptanceScope, deploymentHasManualCases } from '../lib/manual-acceptance.js';
import { currentDeploymentOf, manualResultsOf } from '../lib/environments.js';
import type { Locale } from '../i18n.js';
import {
  MODULE_ROW_LABEL, moduleReportPath, normalizeRelPath, publishReportAtomically, registeredModules, reservedModuleReportPaths, reservedPathCollisions,
} from '../lib/module-phase-report.js';
import { readProjectYaml } from '../lib/project-yaml.js';
import { acquireResultPathLocks, ResultPathBusyError, type ResultPathLockHandle } from '../lib/result-path-lock.js';
import {
  startHistoryRun, writeHistoryRun, historyTextLine, testPauseAfterReport, captureResultBytes,
  type HistoryMeta, type HistoryFinish,
} from '../lib/verification-history.js';

const DEFAULT_SMOKE_RESULT_PATH = 'logos/resources/verify/smoke-results.jsonl';
const DEFAULT_SMOKE_REPORT_PATH = 'logos/resources/verify/smoke-report.md';
const SMOKE_CASES_DIR = 'logos/resources/test/smoke';

export interface SmokeData {
  /** verification-history（§2.104.10）：本次运行写入的历史元数据；进入执行前被拒绝时不出现。 */
  history?: HistoryMeta;
  environment: string | null;
  summary: {
    defined_count: number;
    executed_count: number;
    passed_count: number;
    failed_count: number;
    skipped_count: number;
    uncovered_count: number;
    coverage_pct: number;
    pass_rate_pct: number;
  };
  gate: {
    /** PENDING：等待人工验收（smoke-manual-acceptance，§2.107.6），退出码与 FAIL 相同。 */
    result: 'PASS' | 'FAIL' | 'PENDING';
    reason: string | null;
  };
  changed_cases: string[];
  diagnostics: SmokeCoverageDiagnostic[];
  runners: string[];
  failed_cases: Array<{ id: string; error: string }>;
  uncovered_cases: string[];
  skipped_cases: string[];
  /**
   * 本提案新增 / 修改的 smoke 用例中以 skip 结束者（携带 runner 写入的缺失项说明）。这些用例是本次部署的必要证据，
   * skip 只说明未取得证据，门禁据此 FAIL（各提案 smoke 规格「有 skip 时不得写 SMOKE_PASS」）。仅非空时出现。
   */
  required_skipped_cases?: Array<{ id: string; detail: string }>;
  /**
   * 本提案变更用例中以 `reason_code:"platform-unavailable"` 且 `detail` 非空放行的 skip（功能规格 §2.48.5「平台不可执行
   * 例外」，verify-smoke-guard-fixes-0-15-20 决策 C03）：当前平台不能执行该用例，skip 即终态；单独列出供审计。仅非空时出现。
   */
  platform_skipped_cases?: Array<{ id: string; detail: string }>;
  sandbox: SandboxData;
  report_path: string;
  result_path: string;
  /** environment-registry：仅在项目存在 logos/environments.yaml 时输出（spec/cli-json-output.md）。 */
  environment_evidence?: SmokeEnvironmentEvidence;
  /** module-scoped-env-smoke：启用按模块区分时输出（spec/cli-json-output.md「smoke `scope`」），未启用不输出。 */
  scope?: SmokeScope;
  /**
   * smoke-manual-acceptance（功能规格 §2.107.11，spec/cli-json-output.md「冒烟阶段人工验收 JSON 增量」）：总是输出。
   * 未开启人工验收时为默认值（enabled=false，各列表为空）。
   */
  manual_acceptance: SmokeManualAcceptance;
}

/** smoke JSON `data.manual_acceptance`（smoke-manual-acceptance，功能规格 §2.107.11）。 */
export interface SmokeManualAcceptance {
  enabled: boolean;
  environment: string | null;
  deploy_id: string | null;
  deploy_confirmed: boolean;
  ref: string | null;
  baseline_ref: string | null;
  pending: string[];
  passed: string[];
  failed: Array<{ id: string; note: string }>;
  remaining: string[];
  regression_unresolved: string[];
  unexecuted: string[];
  warnings: Array<{ code: string; message: string }>;
}

/** 未开启人工验收（或尚未计算）时的默认 `data.manual_acceptance`。 */
export function defaultManualAcceptance(environment: string | null): SmokeManualAcceptance {
  return {
    enabled: false,
    environment,
    deploy_id: null,
    deploy_confirmed: false,
    ref: null,
    baseline_ref: null,
    pending: [],
    passed: [],
    failed: [],
    remaining: [],
    regression_unresolved: [],
    unexecuted: [],
    warnings: [],
  };
}

/** smoke JSON 顶层 `scope`（spec/cli-json-output.md「smoke / env / next 按模块区分增量」）。 */
export interface SmokeScope {
  mode: 'module' | 'project';
  module: string | null;
  context: 'proposal' | 'version';
  /** isolated_module：目标模块为独立 smoke 模块（smoke-scope-isolated-modules，可选取值的增加）。 */
  reasons: Array<'env' | 'proposal' | 'isolated_module'>;
  fallback_reason: { code: 'no_env_no_proposal' | 'env_unattributed' | 'env_shared'; detail: string } | null;
  out_of_scope_result_count: number;
  command_source: 'module' | 'project';
}

/** collectSmokeData 的按模块范围选项（module-scoped-env-smoke）；全部缺省时与引入前逐字一致。 */
export interface SmokeCollectOptions {
  resultPath?: string;
  reportPath?: string;
  /** 最终应覆盖集合 S 与全部已定义 ID：已定义但不在 S 中的结果行忽略并计数（§14.5）。 */
  caseScope?: { caseIds: string[]; allDefined: string[] };
  /** 按「目标环境」列筛选应覆盖集合（smoke-filter-by-target-env，Team #38）；未传 caseScope 时生效。 */
  envFilter?: SmokeEnvFilter | null;
  /** 输出到 data.scope；out_of_scope_result_count 由本函数回填。 */
  scope?: SmokeScope;
  /** 不影响门禁的警告诊断（smoke_module_unknown），在门禁判定之后追加到 diagnostics。 */
  warnings?: SmokeCoverageDiagnostic[];
  /**
   * verification-history（§2.104.5）：为 true 时不写共用报告，由调用方在全部门禁（沙箱失败改判、环境证据改判）
   * 之后以最终数据渲染一次并写出。缺省 false 保持既有直接调用方的行为。
   */
  deferReport?: boolean;
}

/** smoke 环境证据（spec/environments.md §5.2、§6）。 */
export interface SmokeEnvironmentEvidence {
  target: string;
  deploy_id: string | null;
  ref: string | null;
  deploy_env_confirmed: boolean;
  env_evidence: EnvEvidence;
  mismatched_case_ids: string[];
  missing_case_ids: string[];
  fresh_results: boolean;
  verified: boolean;
  ledger_written: boolean;
}

/** smoke 的环境上下文：环境解析结果与所依据的 DEPLOY_DONE（无活跃提案时 deploy 信息为空、未确认）。 */
interface SmokeEnvContext {
  registryPresent: boolean;
  target: string | null;
  slug: string | null;
  deployId: string | null;
  ref: string | null;
  deployEnvConfirmed: boolean;
  /**
   * 部署执行已启用（spec/environments.md §1，environment-deploy）：启用时做部署身份核对（§4.2），
   * 无活跃提案时也写账本（slug 为 null）。未启用时 smoke 行为与引入部署执行前逐字一致。
   */
  deployEnabled: boolean;
  /** 目标模块未声明环境（module-scoped-env-smoke，§14.4）：按无登记表处理，不写部署账本。 */
  moduleUndeclared: boolean;
  /** 版本上下文（§14.3）：不读写任何提案标记（含按 guard 写 marker 的回退）。 */
  versionContext: boolean;
  /** smoke 开始时该环境最近一条 deploy 记录的快照（编号、提交、确认状态；评审 code-r2 F1）。 */
  startDeploy: CurrentDeployment | null;
}

/** 按模块区分的 smoke 目标模块判定结果：null 为未启用或不限定模块（沿用全项目口径）。 */
type SmokeModuleScope = { kind: 'undeclared'; decl: ModuleEnvDecl } | { kind: 'declared'; decl: ModuleEnvDecl } | null;

/** 启用按模块区分时的 smoke 计划（§14.3）：目标模块 / 部署上下文、目标模块声明与已登记模块 id。 */
interface SmokeModulePlan {
  target: TargetModule;
  scope: SmokeModuleScope;
  moduleIds: string[];
  /** 不限定模块时的原因说明（scope.fallback_reason.detail）。 */
  fallbackDetail: string;
}

function smokeReject(format: OutputFormat, code: string, message: string, extra?: Record<string, unknown>): never {
  if (format === 'json') {
    console.error(JSON.stringify(makeErrorEnvelope('smoke', code, message, extra)));
  } else {
    console.error(`Error: [${code}] ${message}`);
  }
  process.exit(1);
}

/**
 * environment-registry：环境解析（spec/environments.md §3）与 DEPLOY_DONE 分类（§4.2）。
 * 在既有 fail-closed 前置之后、运行 smoke.command 之前执行；任一拒绝零副作用。
 * 无活跃提案（facts 为 null）时沿用既有行为：不读 marker、部署环境未确认。
 */
/**
 * 一次 smoke 运行只读取一次环境定义（spec/environments.md §17.2，code-r1 F3）：入口处加载并校验后缓存，模块解析、
 * 部署身份核对与人工验收（含锁内复核）都使用同一份定义；锁内只重读会并发变化的部署账本。
 */
let SMOKE_REGISTRY: { root: string; reg: RegistryLoad } | null = null;
function smokeRegistry(root: string): RegistryLoad {
  if (SMOKE_REGISTRY === null || SMOKE_REGISTRY.root !== root) SMOKE_REGISTRY = { root, reg: loadEnvironmentRegistry(root) };
  return SMOKE_REGISTRY.reg;
}

function resolveSmokeEnvironment(
  root: string, environment: string | undefined, facts: LifecycleFacts | null, format: OutputFormat, locale: Locale,
  scope: SmokeModuleScope = null, versionContext = false,
): SmokeEnvContext {
  // module-scoped-env-smoke（§14.4）：目标模块未声明环境时按「没有登记表」的原逻辑，--env 只作原始标签
  const reg: RegistryLoad = scope?.kind === 'undeclared' ? { state: 'absent' } : smokeRegistry(root);
  let target: string | null = environment ?? null;
  if (reg.state !== 'absent') {
    // 外部定义无法加载报 ENV_EXTERNAL_INVALID，其余非法报 ENV_REGISTRY_INVALID（spec/environments.md §17.6）
    const regFailure = registryFailure(reg);
    if (regFailure || reg.state === 'unloadable') {
      const failure = regFailure!;
      smokeReject(format, failure.code, t(locale, 'smoke.env.registryInvalid', { path: failure.path, reason: failure.reason }));
    }
    const available = reg.environments.map(e => e.id).join(', ');
    if (environment === undefined || environment.trim() === '') {
      smokeReject(format, 'ENV_REQUIRED', t(locale, 'smoke.env.required', { available }));
    }
    const resolved = resolveEnvironment(reg.environments, environment);
    if (!resolved.ok) smokeReject(format, 'ENV_UNKNOWN', t(locale, 'smoke.env.unknown', { input: environment, available }));
    // E(m) 非空的目标模块：--env 必须属于 E(m)（§14.4）
    if (scope?.kind === 'declared' && !scope.decl.environments.includes(resolved.id)) {
      smokeReject(format, 'ENV_MODULE_MISMATCH', moduleMismatchMessage(locale, scope.decl, resolved.id),
        { details: moduleMismatchDetails(scope.decl, resolved.id) });
    }
    target = resolved.id;
  }

  const ctx: SmokeEnvContext = {
    registryPresent: reg.state !== 'absent', target, slug: facts?.slug ?? null, deployId: null, ref: null, deployEnvConfirmed: false,
    deployEnabled: false, moduleUndeclared: scope?.kind === 'undeclared', versionContext, startDeploy: null,
  };
  // 部署身份核对的依据：账本中该环境最近一条 deploy 记录（任意 result；同一 deploy_id 以最后一行为准）
  let latestDeploy: DeployLedgerRecord | null = null;
  let markerDeploy: { known: boolean; compatible: boolean } = { known: false, compatible: true };
  const targetDef = reg.state === 'loaded' && target !== null ? reg.environments.find(e => e.id === target) : undefined;
  // 提案的 DEPLOY_DONE 只读取并分类一次（code-r2 F1）：来源判定、环境确认与证据构造使用同一个标记对象，
  // 已确认冒烟证据的 deploy_id 必然是核对过来源的那个编号
  const cls = facts ? readDeployDoneMarker(facts.proposalDir) : null;
  if (reg.state === 'loaded' && target !== null) {
    const ledger = readDeploymentLedger(root);
    // 提案标记所指部署须与当前目标定义相容（§17.8，code-r1 F1）：在确认部署之前按部署编号核对来源与目标指纹
    if (cls && targetDef) {
      const marker = cls;
      if (marker.kind === 'valid' && marker.marker.deploy_id && marker.marker.environment === target) {
        const rec = ledger.deployById?.get(marker.marker.deploy_id);
        markerDeploy = { known: rec !== undefined, compatible: deployCompatibleWith(rec, targetDef) };
      }
    }
    ctx.deployEnabled = isDeployExecutionEnabled(reg.environments, ledger);
    // 与当前环境定义相容的账本聚合（spec/environments.md §17.8）；未使用外部定义时即该环境的全部记录
    const targetState = ledgerStateForId(ledger, reg.environments, target);
    latestDeploy = targetState?.lastDeploy ?? null;
    ctx.startDeploy = currentDeploymentOf(targetState);
  }
  if (!facts || !cls) {
    if (ctx.deployEnabled && latestDeploy) {
      // 无活跃提案（environment-deploy，决策 C15）：部署身份取自账本记录
      ctx.deployId = latestDeploy.deploy_id;
      ctx.ref = latestDeploy.ref;
      ctx.deployEnvConfirmed = latestDeploy.result === 'done';
    }
    return ctx;
  }
  if (cls.kind === 'unreadable') {
    // 读取失败不能证明文件属于旧空格式：零副作用拒绝并保留 I/O 原因（code-r1 F1）
    smokeReject(format, 'SMOKE_DEPLOY_MARKER_INVALID', t(locale, 'smoke.env.markerUnreadable', { reason: cls.reason }),
      { details: { problems: ['unreadable'], reason: cls.reason } });
  }
  if (cls.kind === 'invalid') {
    smokeReject(format, 'SMOKE_DEPLOY_MARKER_INVALID', t(locale, 'smoke.env.markerInvalid', { problems: cls.problems.join(', ') }),
      { details: { problems: cls.problems } }); // spec/cli-json-output.md：error.details.problems 点名问题字段
  }
  if (cls.kind === 'valid') {
    if (!markerDeploy.compatible) {
      // 提案标记所指部署属于同名环境的另一目标定义（来源或目标指纹不同）：不得为它签发当前目标的冒烟证据，零副作用拒绝
      smokeReject(format, 'SMOKE_DEPLOY_SUPERSEDED', t(locale, 'smoke.env.targetChanged', { marker: cls.marker.deploy_id, environment: target ?? '-' }), {
        details: { marker: { deploy_id: cls.marker.deploy_id, ref: cls.marker.ref }, reason: 'environment-target-changed' },
      });
    }
    ctx.deployId = cls.marker.deploy_id;
    ctx.ref = cls.marker.ref;
    if (cls.marker.environment !== null && target !== null) {
      if (cls.marker.environment === target) {
        ctx.deployEnvConfirmed = true;
      } else if (ctx.registryPresent) {
        smokeReject(format, 'SMOKE_ENV_MISMATCH', t(locale, 'smoke.env.mismatch', { deployed: cls.marker.environment, target }));
      }
    }
    // 部署身份核对（决策 C15）：提案落标之后该环境又被部署过时，marker 已不代表环境当前部署，零副作用拒绝
    if (ctx.deployEnabled && latestDeploy && latestDeploy.deploy_id !== cls.marker.deploy_id) {
      smokeReject(format, 'SMOKE_DEPLOY_SUPERSEDED', t(locale, 'smoke.env.superseded', {
        marker: cls.marker.deploy_id, latest: latestDeploy.deploy_id, channel: latestDeploy.channel ?? 'proposal', result: latestDeploy.result,
      }), {
        details: {
          marker: { deploy_id: cls.marker.deploy_id, ref: cls.marker.ref },
          latest: {
            deploy_id: latestDeploy.deploy_id, ref: latestDeploy.ref, channel: latestDeploy.channel ?? 'proposal', result: latestDeploy.result,
          },
        },
      });
    }
  }
  return ctx;
}

/**
 * module-scoped-env-smoke（spec/environments.md §14.2～§14.4）：按 §14.3 确定目标模块，目标模块引用失效时在
 * 任何前置判定、执行与写入之前以 ENV_GATE_REFERENCE_UNKNOWN 拒绝。未启用、登记表非法（交由既有流程报
 * ENV_REGISTRY_INVALID）或不限定模块时返回 null。
 */
function resolveSmokeModuleScope(
  root: string, environment: string | undefined, facts: LifecycleFacts | null, format: OutputFormat, locale: Locale,
): SmokeModulePlan | null {
  if (!isModuleScopeEnabled(root)) return null;
  const reg = smokeRegistry(root);
  if (reg.state === 'unloadable' || (reg.state === 'loaded' && reg.errors.length > 0)) return null;
  const map = resolveModuleEnvironments(root, reg.state === 'loaded' ? reg.environments : null);
  const resolved = reg.state === 'loaded' && environment !== undefined && environment.trim() !== ''
    ? resolveEnvironment(reg.environments, environment)
    : null;
  const envId = resolved?.ok ? resolved.id : null;
  const proposalModule = facts ? activeProposalModule(root, facts.slug, facts.proposalDir, facts.moduleId) : null;
  const target = resolveTargetModule(map, envId, proposalModule);
  if (target.mode === 'project') {
    const fallbackDetail = target.fallback === 'no_env_no_proposal'
      ? 'no --env and no active proposal'
      : target.fallback === 'env_unattributed'
        ? `environment ${envId} is not declared by any module`
        : `environment ${envId} is declared by modules ${modulesOwning(map, envId!).join(', ')}`;
    return { target, scope: null, moduleIds: map.modules, fallbackDetail };
  }
  const decl = map.decls.get(target.module);
  if (!decl) return null;
  if (decl.state === 'invalid') {
    smokeReject(format, 'ENV_GATE_REFERENCE_UNKNOWN', gateReferenceMessage(locale, decl), { details: gateReferenceDetails(decl) });
  }
  return { target, scope: { kind: decl.state === 'undeclared' ? 'undeclared' : 'declared', decl }, moduleIds: map.modules, fallbackDetail: '' };
}

/**
 * smoke 命令的注入变量：有登记表且有目标环境时 OPENLOGOS_SMOKE_ENV（§6，既有规则）；确定了目标模块时另注入
 * OPENLOGOS_SMOKE_MODULE 与本次所用配置的 OPENLOGOS_SMOKE_RESULT_PATH（module-scoped-env-smoke，§14.5）。
 * 未启用或不限定模块时与引入前一致。
 */
function smokeExtraEnv(
  envCtx: SmokeEnvContext, targetModule: string | null, resultPath: string, resultPathRedirected = false,
): { extraEnv?: Record<string, string> } {
  const extra: Record<string, string> = {};
  if (envCtx.registryPresent && envCtx.target !== null) extra.OPENLOGOS_SMOKE_ENV = envCtx.target;
  if (targetModule !== null) {
    extra.OPENLOGOS_SMOKE_MODULE = targetModule;
    extra.OPENLOGOS_SMOKE_RESULT_PATH = resultPath;
  }
  // 结果路径因保留路径被改写时，无论是否限定模块都告诉 runner 改写后的位置（module-scoped-phase-reports）
  if (resultPathRedirected) extra.OPENLOGOS_SMOKE_RESULT_PATH = resultPath;
  return Object.keys(extra).length > 0 ? { extraEnv: extra } : {};
}

/** 按计入门禁的结果行判定环境证据（spec/environments.md §6）。 */
function evaluateEnvEvidence(rows: Array<Record<string, unknown>>, target: string): {
  env_evidence: EnvEvidence; mismatched: string[]; missing: string[];
} {
  const mismatched: string[] = [];
  const missing: string[] = [];
  for (const row of rows) {
    const id = String(row.id);
    if (!Object.prototype.hasOwnProperty.call(row, 'target_environment') || row.target_environment === undefined) missing.push(id);
    else if (row.target_environment !== target) mismatched.push(id);
  }
  const env_evidence: EnvEvidence = mismatched.length > 0
    ? 'mismatch'
    : (rows.length > 0 && missing.length === 0 ? 'declared' : 'missing');
  return { env_evidence, mismatched, missing };
}

/** 调用时 HEAD 与工作区状态：只作观察信息，不作为 smoke 记录的版本（版本继承 DEPLOY_DONE）。 */
function observeWorkspace(root: string): { head: string | null; dirty: boolean | null } {
  const run = (args: string[]) => spawnSync('git', args, { cwd: root, encoding: 'utf-8', timeout: 30_000 });
  const head = run(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']);
  const status = run(['status', '--porcelain']);
  const headOut = (head.stdout ?? '').trim();
  return {
    head: !head.error && head.status === 0 && /^[0-9a-f]{40}$/.test(headOut) ? headOut : null,
    dirty: !status.error && status.status === 0 ? (status.stdout ?? '').trim().length > 0 : null,
  };
}

export function extractSmokeDefinedIds(root: string, envFilter?: SmokeEnvFilter | null): string[] {
  const dir = join(root, SMOKE_CASES_DIR);
  if (!existsSync(dir)) return [];

  const ids = new Set<string>();
  try {
    const files = readdirSync(dir, { recursive: true })
      .map(f => String(f))
      .filter(f => f.endsWith('.md'));

    for (const file of files) {
      const content = readFileSync(join(dir, file), 'utf-8');
      for (const id of filterSmokeIdsByEnv(content, envFilter)) ids.add(id);
    }
  } catch { /* directory read error */ }

  return Array.from(ids).sort();
}

/** 已合并 smoke 规格中的人工 SMOKE 用例（首格带 manual 标记，功能规格 §2.107.2）。 */
export function extractSmokeManualIds(root: string): string[] {
  const dir = join(root, SMOKE_CASES_DIR);
  if (!existsSync(dir)) return [];
  const ids = new Set<string>();
  try {
    const files = readdirSync(dir, { recursive: true }).map(f => String(f)).filter(f => f.endsWith('.md'));
    for (const file of files) {
      for (const id of extractSmokeIdSetsFromContent(readFileSync(join(dir, file), 'utf-8')).manual) ids.add(id);
    }
  } catch { /* directory read error */ }
  return Array.from(ids).sort();
}

/** 是否存在人工用例（任意 UT / ST / SMOKE）：自动用例为零时据此决定空自动阶段（功能规格 §2.107.6）。 */
export function hasAnyManualCases(root: string): boolean {
  return extractSmokeManualIds(root).length > 0 || hasManualUtStCases(root);
}

function readSmokeResults(root: string, resultPath: string) {
  const fullResultPath = join(root, resultPath);
  return existsSync(fullResultPath) ? parseJsonl(readFileSync(fullResultPath, 'utf-8')) : [];
}

function scopeSummary(scope: SmokeScope): string {
  const head = scope.mode === 'module'
    ? `module ${scope.module} · ${scope.context} context`
    : `project (${scope.fallback_reason?.code ?? '-'})`;
  return `${head} · command: ${scope.command_source} · out-of-scope results: ${scope.out_of_scope_result_count}`;
}

function generateSmokeReport(data: SmokeData, moduleId: string | null = null): string {
  const now = new Date().toISOString().slice(0, 10);
  let md = `# Smoke Report\n\n> Generated by \`openlogos smoke\` on ${now}\n`;
  if (data.environment) md += `> Environment: ${data.environment}\n`;
  md += '\n## Summary\n\n';
  md += '| Metric | Value |\n|--------|-------|\n';
  // §2.99.2：模块冒烟报告的「模块」行（共用报告不出现，字节不变）
  if (moduleId !== null) md += `| ${MODULE_ROW_LABEL} | ${moduleId} |\n`;
  md += `| Defined cases | ${data.summary.defined_count} |\n`;
  md += `| Executed cases | ${data.summary.executed_count} |\n`;
  md += `| Passed | ${data.summary.passed_count} |\n`;
  md += `| Failed | ${data.summary.failed_count} |\n`;
  md += `| Skipped | ${data.summary.skipped_count} |\n`;
  md += `| Uncovered | ${data.summary.uncovered_count} |\n`;
  md += `| Coverage | ${data.summary.coverage_pct}% |\n`;
  md += `| Pass rate | ${data.summary.pass_rate_pct}% |\n`;
  // 「范围」行只在启用按模块区分时出现（spec/environments.md §14.6）；未启用时报告逐字不变
  if (data.scope) md += `| 范围 (Scope) | ${scopeSummary(data.scope)} |\n`;
  md += `| **Gate 3.8** | **${data.gate.result}** |\n\n`;

  if (data.failed_cases.length > 0) {
    md += '## Failed Cases\n\n| ID | Error |\n|----|-------|\n';
    for (const item of data.failed_cases) {
      md += `| ${item.id} | ${item.error.replace(/\|/g, '\\|').replace(/\n/g, ' ')} |\n`;
    }
    md += '\n';
  }

  if (data.uncovered_cases.length > 0) {
    md += '## Uncovered Cases\n\n';
    for (const id of data.uncovered_cases) md += `- ${id}\n`;
    md += '\n';
  }

  if (data.diagnostics.length > 0) {
    md += '## Diagnostics\n\n| Code | Message | Cases |\n|------|---------|-------|\n';
    for (const item of data.diagnostics) {
      md += `| ${item.code} | ${item.message.replace(/\|/g, '\\|').replace(/\n/g, ' ')} | ${(item.case_ids ?? []).join(', ')} |\n`;
    }
    md += '\n';
  }

  if (data.platform_skipped_cases && data.platform_skipped_cases.length > 0) {
    md += '## Platform-Unavailable Skips（平台不可执行）\n\n| ID | Detail |\n|----|--------|\n';
    for (const item of data.platform_skipped_cases) {
      md += `| ${item.id} | ${item.detail.replace(/\|/g, '\\|').replace(/\n/g, ' ')} |\n`;
    }
    md += '\n';
  }

  if (data.required_skipped_cases && data.required_skipped_cases.length > 0) {
    md += '## Required Cases Without Evidence\n\n| ID | Detail |\n|----|--------|\n';
    for (const item of data.required_skipped_cases) {
      md += `| ${item.id} | ${item.detail.replace(/\|/g, '\\|').replace(/\n/g, ' ')} |\n`;
    }
    md += '\n';
  }

  if (data.skipped_cases.length > 0) {
    md += '## Skipped Cases\n\n';
    for (const id of data.skipped_cases) md += `- ${id}\n`;
    md += '\n';
  }

  // smoke-manual-acceptance（§2.107.6）：关闭人工验收时列出「未执行的人工用例」；没有人工用例的项目报告逐字不变
  const ma = data.manual_acceptance;
  if (ma && ma.enabled) {
    md += '## 人工验收（Manual Acceptance）\n\n';
    md += `- 部署：${ma.deploy_id ?? '-'}（ref ${ma.ref ?? '-'}）；基线：${ma.baseline_ref ?? '-'}\n`;
    md += `- 待验收 ${ma.pending.length} 条；通过 ${ma.passed.length} 条；失败 ${ma.failed.length} 条；未记录 ${ma.remaining.length} 条\n\n`;
    if (ma.failed.length > 0) {
      md += '| 失败用例 | 说明 |\n|----|------|\n';
      for (const f of ma.failed) md += `| ${f.id} | ${f.note.replace(/\|/g, '\\|').replace(/\n/g, ' ')} |\n`;
      md += '\n';
    }
    if (ma.remaining.length > 0) {
      md += '未记录的人工用例：\n\n';
      for (const id of ma.remaining) md += `- ${id}\n`;
      md += '\n';
    }
    if (ma.regression_unresolved.length > 0) {
      md += `失效的回归用例：${ma.regression_unresolved.join(', ')}\n\n`;
    }
  }
  if (ma && !ma.enabled && ma.unexecuted.length > 0) {
    md += `## 未执行的人工用例（Manual Cases Not Executed）\n\n未执行的人工用例 ${ma.unexecuted.length} 条（本环境未开启人工验收，累积到下一次开启人工验收的环境）：\n\n`;
    for (const id of ma.unexecuted) md += `- ${id}\n`;
    md += '\n';
  }
  if (ma && ma.warnings.length > 0) {
    md += '## Manual Acceptance Warnings\n\n| Code | Message |\n|------|---------|\n';
    for (const w of ma.warnings) md += `| ${w.code} | ${w.message.replace(/\|/g, '\\|').replace(/\n/g, ' ')} |\n`;
    md += '\n';
  }

  return md;
}

/**
 * 按最终应覆盖集合 S 过滤结果行（§14.5）：已定义但不在 S 中的行忽略并计数；S 内与未定义 ID 保留。
 * 统计（collectSmokeData）与环境证据收尾（finalizeVerdict）共用本函数，保证两处只看同一批计入门禁的结果行
 * （spec/environments.md §6「只看计入门禁的结果行」；code-r1 F1）。caseScope 缺省（未启用或不限定模块）时原样返回。
 */
export function filterScopedResults<T extends { id: string }>(
  rows: T[], caseScope?: { caseIds: string[]; allDefined: string[] },
): { kept: T[]; outOfScope: number } {
  if (!caseScope) return { kept: rows, outOfScope: 0 };
  const inScope = new Set(caseScope.caseIds);
  const allDefined = new Set(caseScope.allDefined);
  const kept = rows.filter(r => !allDefined.has(r.id) || inScope.has(r.id));
  return { kept, outOfScope: rows.length - kept.length };
}

export function collectSmokeData(
  root: string,
  environment?: string,
  sandbox?: SandboxData,
  coverageCheck?: SmokeCoverageCheck,
  options: SmokeCollectOptions = {},
): SmokeData {
  const configPath = join(root, 'logos', 'logos.config.json');
  let resultPath = DEFAULT_SMOKE_RESULT_PATH;
  let reportPath = DEFAULT_SMOKE_REPORT_PATH;

  try {
    const config = JSON.parse(readFileSync(configPath, 'utf-8'));
    if (config.smoke?.result_path) resultPath = config.smoke.result_path;
    if (config.smoke?.report_path) reportPath = config.smoke.report_path;
  } catch { /* use defaults */ }
  if (options.resultPath) resultPath = options.resultPath;
  if (options.reportPath) reportPath = options.reportPath;

  const check = coverageCheck ?? checkSmokeCoverage(root, { resultPath, envFilter: options.envFilter });
  let results = readSmokeResults(root, resultPath);
  let defined = extractSmokeDefinedIds(root);
  // 按模块或按「目标环境」列限定（§14.5 / Team #38）：覆盖与结果过滤只用同一个集合 S——
  // 已定义但不在 S 中的结果忽略并计数；S 内与未定义 ID 照旧判定
  let effectiveScope = options.caseScope;
  if (!effectiveScope && options.envFilter) {
    const envDefined = extractSmokeDefinedIds(root, options.envFilter);
    if (envDefined.length < defined.length) {
      effectiveScope = { caseIds: envDefined, allDefined: defined };
    }
  }
  let outOfScope = 0;
  if (effectiveScope) {
    const scoped = filterScopedResults(results, effectiveScope);
    outOfScope = scoped.outOfScope;
    results = scoped.kept;
    defined = [...effectiveScope.caseIds];
  }
  // smoke-manual-acceptance（§2.107.2）：人工 SMOKE 不由 runner 执行，结果中出现即门禁 FAIL（manual_smoke_result_id）。
  const manualSmokeIds = new Set(extractSmokeManualIds(root));
  const manualResultIds = Array.from(new Set(results.filter(r => manualSmokeIds.has(r.id)).map(r => r.id))).sort();
  const manualDiagnostics: SmokeCoverageDiagnostic[] = manualResultIds.length > 0
    ? [{
        code: 'manual_smoke_result_id',
        message: `Smoke results contain manual SMOKE case IDs (manual cases must not be executed by runners): ${manualResultIds.join(', ')}`,
        case_ids: manualResultIds,
      }]
    : [];
  const resultIds = new Set(results.map(r => r.id));
  const passed = results.filter(r => r.status === 'pass');
  const failed = results.filter(r => r.status === 'fail');
  const skipped = results.filter(r => r.status === 'skip');
  const uncovered = defined.filter(id => !resultIds.has(id));
  const coveredCount = defined.filter(id => resultIds.has(id)).length;

  const coveragePct = defined.length > 0 ? Math.round((coveredCount / defined.length) * 100) : 0;
  const passRatePct = results.length > 0 ? Math.round(((passed.length + skipped.length) / results.length) * 100) : 0;
  // 必要证据缺失：本提案新增 / 修改的 smoke 用例以 skip 结束。历史 runner 的「不适用」skip 不在本提案变更集合内，
  // 统计口径不变（计入 executed、不计入 failed / uncovered）。
  const changedSet = new Set(check.changed_case_ids);
  // 平台不可执行例外（§2.48.5，决策 C03）：runner 声明 reason_code==="platform-unavailable" 且 detail 非空时放行；
  // 是否「不可执行」由 runner 声明，CLI 只核对声明完整。缺原因码、其他原因码或 detail 为空仍属必要证据缺失。
  const isPlatformSkip = (r: { reason_code?: unknown; detail?: unknown }) =>
    r.reason_code === 'platform-unavailable' && typeof r.detail === 'string' && r.detail.trim() !== '';
  const changedSkipped = skipped.filter(r => changedSet.has(r.id));
  const platformSkipped = changedSkipped.filter(r => isPlatformSkip(r as { reason_code?: unknown; detail?: unknown }))
    .map(r => ({ id: r.id, detail: String((r as { detail?: unknown }).detail) }));
  const requiredSkipped = changedSkipped.filter(r => !isPlatformSkip(r as { reason_code?: unknown; detail?: unknown }))
    .map(r => ({ id: r.id, detail: String((r as { detail?: unknown }).detail ?? r.error ?? '') }));
  const isPass = failed.length === 0 && uncovered.length === 0 && check.diagnostics.length === 0
    && requiredSkipped.length === 0 && manualDiagnostics.length === 0;
  let reason: string | null = null;
  if (!isPass) {
    if (failed.length > 0) reason = 'failed_cases';
    else if (check.diagnostics.length > 0) reason = check.diagnostics[0].code;
    else if (manualDiagnostics.length > 0) reason = 'manual_smoke_result_id';
    else if (requiredSkipped.length > 0) reason = 'required_cases_skipped';
    else reason = 'incomplete_coverage';
  }

  const data: SmokeData = {
    environment: environment ?? null,
    summary: {
      defined_count: defined.length,
      executed_count: results.length,
      passed_count: passed.length,
      failed_count: failed.length,
      skipped_count: skipped.length,
      uncovered_count: uncovered.length,
      coverage_pct: coveragePct,
      pass_rate_pct: passRatePct,
    },
    gate: {
      result: isPass ? 'PASS' : 'FAIL',
      reason,
    },
    changed_cases: check.changed_case_ids,
    diagnostics: [...check.diagnostics, ...manualDiagnostics],
    runners: check.runners,
    failed_cases: failed.map(r => ({ id: r.id, error: r.error ?? 'unknown' })),
    uncovered_cases: uncovered,
    skipped_cases: skipped.map(r => r.id),
    ...(requiredSkipped.length > 0 ? { required_skipped_cases: requiredSkipped } : {}),
    ...(platformSkipped.length > 0 ? { platform_skipped_cases: platformSkipped } : {}),
    sandbox: sandbox ?? buildInitialSandboxData(normalizeSandboxConfig({ sandbox_mode: 'auto' })),
    report_path: reportPath,
    result_path: resultPath,
    manual_acceptance: defaultManualAcceptance(environment ?? null),
  };
  if (options.warnings && options.warnings.length > 0) data.diagnostics = [...data.diagnostics, ...options.warnings];
  if (options.scope) data.scope = { ...options.scope, out_of_scope_result_count: outOfScope };

  if (!options.deferReport) writeSmokeReportBytes(root, data);

  return data;
}

/** 由数据渲染一次共用 smoke 报告并写出，返回写入的字节（供报告快照复用，不从共用路径回读）。 */
function writeSmokeReportBytes(root: string, data: SmokeData): string {
  const bytes = generateSmokeReport(data);
  const fullReportPath = join(root, data.report_path);
  mkdirSync(dirname(fullReportPath), { recursive: true });
  writeFileSync(fullReportPath, bytes);
  return bytes;
}


/** 配置的共用报告路径落在保留路径时改写到默认路径并给出警告 smoke_report_path_reserved（§2.99.2）。 */
function redirectReservedReportPath(
  root: string, reportPath: string, targetModule: string | null, locale: Locale,
): { reportPath: string; warning: SmokeCoverageDiagnostic | null } {
  if (!reservedModuleReportPaths(root).has(normalizeRelPath(reportPath))) return { reportPath, warning: null };
  const moduleOverride = targetModule !== null ? moduleSmokeConfig(root, targetModule)?.report_path : undefined;
  const configKey = moduleOverride && moduleOverride === reportPath ? `smoke.modules.${targetModule}.report_path` : 'smoke.report_path';
  return {
    reportPath: DEFAULT_SMOKE_REPORT_PATH,
    warning: {
      code: 'smoke_report_path_reserved', config_key: configKey, path: reportPath,
      message: t(locale, 'smoke.reportPathReserved', { key: configKey, path: reportPath, fallback: DEFAULT_SMOKE_REPORT_PATH }),
    },
  };
}

/** smoke 沙箱写入白名单：结果文件、本次报告、默认共用报告，以及多模块项目中 initial 模块的模块冒烟报告（§2.99.9）。 */
export function smokeReportAllowPaths(root: string, resultPath: string, reportPath: string): string[] {
  const paths = [resultPath, reportPath, DEFAULT_SMOKE_REPORT_PATH];
  const modules = registeredModules(readProjectYaml(root).data?.modules);
  if (modules.length >= 2) for (const m of modules) if (m.lifecycle === 'initial') paths.push(moduleReportPath(m.id, 'smoke'));
  return Array.from(new Set(paths));
}

/**
 * 写模块冒烟报告（§2.99.6）：未启用按模块区分时为每个 initial 模块写（内容即项目级结果）；已启用且目标模块确定为
 * initial 模块时只写该模块；已启用但不限定模块、或目标为 launched 模块时不写。返回写入的相对路径。
 */
export function writeModuleSmokeReports(root: string, data: SmokeData, plan: SmokeModulePlan | null, targetModule: string | null): string[] {
  const modules = registeredModules(readProjectYaml(root).data?.modules);
  if (modules.length < 2) return [];
  const initial = new Set(modules.filter(m => m.lifecycle === 'initial').map(m => m.id));
  const targets = plan === null
    ? modules.filter(m => initial.has(m.id)).map(m => m.id)
    : (plan.target.mode === 'module' && targetModule !== null && initial.has(targetModule) ? [targetModule] : []);
  const written: string[] = [];
  for (const m of targets) {
    const rel = moduleReportPath(m, 'smoke');
    publishReportAtomically(join(root, rel), generateSmokeReport(data, m));
    written.push(rel);
  }
  return written;
}

function readSmokeConfig(root: string, moduleId: string | null = null): {
  command?: string;
  resultPath: string;
  reportPath: string;
  sandbox: ReturnType<typeof normalizeSandboxConfig>;
  commandSource: 'module' | 'project';
} {
  const configPath = join(root, 'logos', 'logos.config.json');
  let resultPath = DEFAULT_SMOKE_RESULT_PATH;
  let reportPath = DEFAULT_SMOKE_REPORT_PATH;
  let command: string | undefined;
  let sandbox = normalizeSandboxConfig({});
  try {
    const config = JSON.parse(readFileSync(configPath, 'utf-8'));
    if (config.smoke?.result_path) resultPath = config.smoke.result_path;
    if (config.smoke?.report_path) reportPath = config.smoke.report_path;
    if (config.smoke?.command) command = config.smoke.command;
    sandbox = normalizeSandboxConfig(config.smoke);
  } catch { /* use defaults */ }
  // smoke.modules.<m>（§14.5）：目标模块配置了的字段覆盖项目级，未写的字段回落；沙箱沿用项目级
  const mod = moduleId !== null ? moduleSmokeConfig(root, moduleId) : null;
  if (mod?.result_path) resultPath = mod.result_path;
  if (mod?.report_path) reportPath = mod.report_path;
  if (mod?.command) command = mod.command;
  return {
    command: resolveSmokeCommand(root, command) ?? undefined, resultPath, reportPath, sandbox,
    commandSource: mod?.command ? 'module' : 'project',
  };
}

/**
 * 写账本路径上 smoke marker 与账本的写入口（fix-environment-registry-review-gaps 决策 C02）。
 * 缺省为真实文件系统与账本锁；测试据此注入失败以构造标记阶段失败与恢复失败（UT-S19-69～UT-S19-71）。
 */
export interface SmokeWriteIo {
  writeMarker(path: string, content: string | Buffer): void;
  removeMarker(path: string): void;
  appendLedger(root: string, line: string): void;
  removeOwnLedger(root: string, line: string, removeIfEmpty: boolean): 'removed' | 'absent';
}

export const defaultSmokeWriteIo: SmokeWriteIo = {
  writeMarker: (path, content) => writeFileSync(path, content),
  removeMarker: path => rmSync(path, { force: true }),
  appendLedger: (root, line) => appendLedgerLine(root, line),
  removeOwnLedger: (root, line, removeIfEmpty) => removeOwnLedgerLine(root, line, removeIfEmpty),
};

/** 标记阶段失败后未能恢复的位置及原因（`error.details.rollback_problems` 的元素）。 */
export interface SmokeRollbackProblem {
  path: string;
  reason: string;
}

/** smoke 侧运行选项（功能规格 §2.91.7，S19「smoke 沙箱复用」规则 4）。 */
export interface SmokeRunOptions {
  freshSandbox?: boolean;
  /** 仅供测试注入：写账本路径上的标记与账本写入口（未给出的项用缺省实现）。 */
  writeIo?: Partial<SmokeWriteIo>;
  /** 仅供测试：人工阶段取得账本锁之前（构造锁外判定之后写入 manual 记录的交错，UT-S46-24）。 */
  beforeLedgerLock?: () => void;
  /** 仅供测试：账本 smoke 行追加之后、提案标记阶段之前（构造交错执行，ST-S46-08 / ST-S46-11）。 */
  afterLedgerAppend?: () => void;
}

function errorReason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function smoke(format: OutputFormat = 'text', environment?: string, runOptions: SmokeRunOptions = {}) {
  const root = process.cwd();
  SMOKE_REGISTRY = null; // 每次运行在入口重新读取一次环境定义（code-r1 F3）
  const configPath = join(root, 'logos', 'logos.config.json');

  if (!existsSync(configPath)) {
    if (format === 'json') {
      console.error(JSON.stringify(makeErrorEnvelope(
        'smoke', 'PROJECT_NOT_INITIALIZED', 'logos/logos.config.json not found.',
      )));
      process.exit(1);
    }
    console.error('Error: logos/logos.config.json not found.');
    console.error('Run `openlogos init` first to initialize the project.');
    process.exit(1);
  }

  const locale = readLocale(root);

  // §2.67.1 前置 fail-closed 门：在读取配置、执行 smoke.command、进入 sandbox 之前判定。
  // 顺序 ①→②→③→④ 命中即停，只报第一个错误码；拒绝时零副作用——尤其不得先清空
  // smoke-results.jsonl（下方 command 分支会截断该文件），也绝不补写 DEPLOY_DONE。
  const activeFacts = readLifecycleFacts(root);
  // module-scoped-env-smoke：目标模块与引用失效判定先于提案前置（§14.2，零副作用）
  const plan = resolveSmokeModuleScope(root, environment, activeFacts, format, locale);
  const moduleScope = plan?.scope ?? null;
  const targetModule = plan?.target.mode === 'module' ? plan.target.module : null;
  // 版本上下文（§14.3）：目标模块不是活跃提案模块——不套用提案前置、不读写任何提案标记，部署身份取账本
  const versionContext = plan?.target.mode === 'module' && plan.target.context === 'version';
  const facts = versionContext ? null : activeFacts;
  if (facts) {
    const rejection = evaluateSmokePrecondition(facts, (key, vars) => t(locale, key, vars));
    if (rejection) {
      if (format === 'json') {
        console.error(JSON.stringify(makeErrorEnvelope('smoke', rejection.code, rejection.message)));
      } else {
        console.error(`Error: [${rejection.code}] ${rejection.message}`);
      }
      process.exit(1);
    }
  }

  // environment-registry：环境解析与 DEPLOY_DONE 分类（拒绝时零副作用，排在运行 smoke.command 之前）
  const envCtx = resolveSmokeEnvironment(root, environment, facts, format, locale, moduleScope, versionContext);
  // 有登记表时 JSON / 报告中的 environment 为解析后的 id；无登记表时为原始标签（逐字不变）
  const reportedEnvironment = envCtx.target ?? undefined;

  const smokeConfig = readSmokeConfig(root, targetModule);
  const { command, sandbox, commandSource } = smokeConfig;
  // module-scoped-phase-reports（code-r1 F3 / code-r2 F3）：结果账本同样不得落在模块报告保留路径上——与报告路径同一处理，
  // 改写到默认结果路径并给出 smoke_report_path_reserved 警告；改写后的路径注入 runner，CLI 不截断、不写入保留路径
  const resultKey = targetModule !== null && moduleSmokeConfig(root, targetModule)?.result_path === smokeConfig.resultPath
    ? `smoke.modules.${targetModule}.result_path` : 'smoke.result_path';
  const resultCollision = reservedPathCollisions(root, [[resultKey, smokeConfig.resultPath]])[0];
  const resultPath = resultCollision ? DEFAULT_SMOKE_RESULT_PATH : smokeConfig.resultPath;
  const resultWarning: SmokeCoverageDiagnostic | null = resultCollision ? {
    code: 'smoke_report_path_reserved', config_key: resultCollision[0], path: resultCollision[1],
    message: t(locale, 'smoke.resultPathReserved', { key: resultCollision[0], path: resultCollision[1], fallback: DEFAULT_SMOKE_RESULT_PATH }),
  } : null;
  // module-scoped-phase-reports：共用报告不得写入模块报告保留路径（§2.99.2）
  const reserved = redirectReservedReportPath(root, smokeConfig.reportPath, targetModule, locale);
  const reportPath = reserved.reportPath;
  const allowedWritePaths = smokeReportAllowPaths(root, resultPath, reportPath);
  let sandboxData = buildInitialSandboxData(sandbox);
  // 只有本次实际运行 smoke.command（运行前清空结果文件）时，结果才属于这次部署
  const freshResults = Boolean(command);

  // verification-history（§2.104.4 / §2.104.6）：通过前置检查后、截断或读取结果之前开启运行，获取有效结果路径的锁；
  // 冲突时以 RESULT_PATH_BUSY 拒绝，不截断结果文件、不写历史
  let resultLock: ResultPathLockHandle;
  try {
    resultLock = acquireResultPathLocks(root, [resultPath]);
  } catch (e) {
    if (e instanceof ResultPathBusyError) {
      if (format === 'json') console.error(JSON.stringify(makeErrorEnvelope('smoke', e.code, e.message, { details: { paths: e.paths } })));
      else console.error(`\nError: ${e.message}`);
      process.exit(2);
    }
    throw e;
  }
  // 锁在任何退出路径上都释放（含进程内调用时被拦截的 process.exit 抛出）
  try {
  // 版本上下文（§14.3）不读写任何提案文件：历史不归属活跃提案，只写中央索引
  const historyRun = startHistoryRun(root, 'smoke', { withoutProposal: Boolean(versionContext) });
  const resultSource: 'executed' | 'reused' = command ? 'executed' : 'reused';
  const historyBase = (): Pick<HistoryFinish, 'moduleScope' | 'verifyMode' | 'attemptedSliceId' | 'environment' | 'deployId' | 'resultSource'> => ({
    moduleScope: targetModule !== null ? [targetModule] : null,
    verifyMode: null,
    attemptedSliceId: null,
    environment: envCtx.target ?? null,
    deployId: envCtx.deployId ?? null,
    resultSource,
  });
  /** 最终报告字节（由 finalizeVerdict 在最终门禁之后渲染一次）。 */
  let finalReportBytes: string | null = null;
  /** 采集当时的结果字节（code-r1 F3）：在 collectSmokeData 读取结果之后立即捕获，历史写入不再二次读取。 */
  let collectedResult: ReturnType<typeof captureResultBytes> = null;
  const recordCompleted = (data: SmokeData): void => {
    data.history = writeHistoryRun(historyRun, {
      ...historyBase(),
      outcome: 'completed',
      // PENDING（等待人工验收）不是 PASS / FAIL 门禁结论：历史 gate.result 记为 null，reason 保留 manual_acceptance_pending
      gate: { result: data.gate.result === 'PENDING' ? null : data.gate.result, reason: data.gate.reason },
      errorCode: null,
      counts: {
        defined: data.summary.defined_count,
        executed: data.summary.executed_count,
        passed: data.summary.passed_count,
        failed: data.summary.failed_count,
        skipped: data.summary.skipped_count,
        uncovered: data.summary.uncovered_count,
      },
      failedIds: data.failed_cases.map(item => item.id).filter(id => id !== 'sandbox'),
      skippedIds: data.skipped_cases,
      uncoveredIds: data.uncovered_cases,
      resultPath: existsSync(join(root, resultPath)) ? resultPath : null,
      resultCapture: collectedResult,
      reportBytes: finalReportBytes,
    });
    resultLock.release();
  };
  /** 进入执行后的既有早退（§2.104.4）：写 aborted 历史，沿用既有错误信封、错误码与退出码，附 error.details.history。 */
  const abortWithHistory = (code: 'NO_SMOKE_RESULTS' | 'NO_SMOKE_CASES', message: string): never => {
    const meta = writeHistoryRun(historyRun, {
      ...historyBase(),
      outcome: 'aborted',
      gate: { result: null, reason: null },
      errorCode: code,
      counts: {},
      resultPath: existsSync(join(root, resultPath)) ? resultPath : null,
      resultCapture: captureResultBytes(root, resultPath),
      reportBytes: null,
    });
    resultLock.release();
    if (format === 'json') {
      console.error(JSON.stringify(makeErrorEnvelope('smoke', code, message, { details: { history: meta } })));
      process.exit(1);
    }
    console.error(`\nError: ${message}`);
    console.error(historyTextLine(meta, locale));
    process.exit(1);
  };

  if (command) {
    // 每次执行已配置的 smoke.command 都必须从空账本开始。
    // 否则上一次部署留下的 pass/skip 会被当成本轮真实结果，形成伪覆盖。
    const fullResultPath = join(root, resultPath);
    mkdirSync(dirname(fullResultPath), { recursive: true });
    writeFileSync(fullResultPath, '');

    if (format !== 'json') console.log(`\n⚙️  Running smoke.command: ${command}`);
    const result = runSandboxedCommand({
      root,
      command,
      format,
      sandbox,
      allowedWritePaths,
      freshSandbox: runOptions.freshSandbox === true,
      ...(smokeExtraEnv(envCtx, targetModule, resultPath, resultCollision !== undefined)),
    });
    sandboxData = result.sandbox;
    if (result.command.status === 'fail') {
      if (format !== 'json') {
        console.warn('\n⚠️  smoke.command exited with non-zero status. Continuing smoke with existing results.');
      }
    }
  }

  // smoke-filter-by-target-env（Team #38）：传入 --env 解析出目标环境时，按用例表「目标环境」列筛选当前环境用例
  const envReg = smokeRegistry(root);
  const envFilter: SmokeEnvFilter | null = envCtx.target !== null
    ? { targetEnv: envCtx.target, environments: envReg.state === 'loaded' ? envReg.environments : null }
    : null;

  const coverageCheck = checkSmokeCoverage(root, {
    command,
    resultPath,
    envFilter,
    ...(versionContext ? { versionContext: true } : {}),
  });
  // 按模块限定的应覆盖集合 S 与 scope（只在启用按模块区分时生效，§14.5、§14.6）
  const collectOptions: SmokeCollectOptions = { resultPath, reportPath, deferReport: true, envFilter };
  const unknownModules = unknownSmokeModules(root);
  if (unknownModules.length > 0) {
    collectOptions.warnings = unknownModules.map(id => ({
      code: 'smoke_module_unknown' as const, module: id,
      message: t(locale, 'smoke.module.unknown', { module: id }),
    }));
  }
  if (reserved.warning) collectOptions.warnings = [...(collectOptions.warnings ?? []), reserved.warning];
  if (resultWarning) collectOptions.warnings = [...(collectOptions.warnings ?? []), resultWarning];
  const allAutoDefinedIds = extractSmokeDefinedIds(root);
  if (plan) {
    // 独立 smoke 模块（smoke-scope-isolated-modules）：决定集合 S 的口径与 scope.reasons 的 isolated_module
    const isolatedModules = isolatedSmokeModules(root);
    if (targetModule !== null) {
      collectOptions.caseScope = resolveSmokeCaseSet(
        root, plan.moduleIds, targetModule, coverageCheck.changed_case_ids, isolatedModules, envFilter,
      );
    } else if (envFilter) {
      const envDefined = extractSmokeDefinedIds(root, envFilter);
      if (envDefined.length < allAutoDefinedIds.length) {
        collectOptions.caseScope = { caseIds: envDefined, allDefined: allAutoDefinedIds };
      }
    }
    collectOptions.scope = {
      mode: plan.target.mode,
      module: targetModule,
      context: plan.target.mode === 'module' ? plan.target.context : (activeFacts ? 'proposal' : 'version'),
      reasons: plan.target.mode === 'module'
        ? [...plan.target.reasons, ...(targetModule !== null && isolatedModules.includes(targetModule) ? ['isolated_module' as const] : [])]
        : [],
      fallback_reason: plan.target.mode === 'project' ? { code: plan.target.fallback, detail: plan.fallbackDetail } : null,
      out_of_scope_result_count: 0,
      command_source: commandSource,
    };
  } else if (envFilter) {
    const envDefined = extractSmokeDefinedIds(root, envFilter);
    if (envDefined.length < allAutoDefinedIds.length) {
      collectOptions.caseScope = { caseIds: envDefined, allDefined: allAutoDefinedIds };
    }
  }
  const io: SmokeWriteIo = { ...defaultSmokeWriteIo, ...runOptions.writeIo };

  /**
   * 门禁结论的统一收尾（code-r1 F3）：环境证据（spec/environments.md §6）→ 账本 smoke 行（§5.1）→ smoke marker。
   * 所有已形成 PASS / FAIL 结论的路径都必须经过这里，不得在输出前提前返回而遗漏证据与账本。
   */
  /**
   * smoke-manual-acceptance（§2.107.4、§2.107.6）：传入 --env 且（该环境写了 manual_acceptance，或项目存在人工用例）时
   * 计算 data.manual_acceptance；否则保持默认值，未配置项目的输出逐字不变。本切片只计算与展示，不改变门禁结论。
   */
  /** 人工阶段上下文（开启人工验收时由 applyManualAcceptance 设置）：锁内复核据此重读该部署的 manual 记录。 */
  let manualCtx: { scopeUnresolved: boolean; deployId: string | null } | null = null;
  /** 自动阶段（含环境证据改判）是否通过：人工阶段只在自动阶段 PASS 后判定（§2.107.6）。 */
  let autoStagePassed = false;

  /** 按该部署的 manual 记录刷新 passed / failed / remaining（同一部署同一用例以最后一条为准）。 */
  const refreshManualResults = (data: SmokeData, results: Map<string, { result: 'pass' | 'fail'; note: string | null }>): void => {
    const ma = data.manual_acceptance;
    ma.passed = ma.pending.filter(id => results.get(id)?.result === 'pass');
    ma.failed = ma.pending.filter(id => results.get(id)?.result === 'fail').map(id => ({ id, note: results.get(id)?.note ?? '' }));
    ma.remaining = ma.pending.filter(id => !results.has(id));
  };

  // 评审 code-r1 F1 / code-r2 F1：本次运行开始时的部署 D（编号、提交、确认状态整组），贯穿清单计算、报告与证据写入
  const expectedDeploy: CurrentDeployment | null = envCtx.deployId === null ? null
    : envCtx.startDeploy && envCtx.startDeploy.deploy_id === envCtx.deployId ? envCtx.startDeploy
      : { deploy_id: envCtx.deployId, ref: envCtx.ref, result: 'unknown', confirmed: false };
  // 惰性求值：只有自动用例为零或需要决定是否输出人工验收段时才读取已部署版本（未使用人工用例的项目不多跑 git）
  let deployedHasManualMemo: boolean | null = null;
  // 评审 code-r3 F5：无活跃提案且部署执行未启用（只经 deploy-done 登记部署）时 envCtx.deployId 为空，改用开始时读到的
  // 环境部署快照判断已部署版本是否含人工用例；smoke 是否写账本仍只由部署执行开关决定
  const deployedHasManual = (): boolean => (deployedHasManualMemo ??= envCtx.target !== null
    && deploymentHasManualCases(root, expectedDeploy ?? envCtx.startDeploy));
  const applyManualAcceptance = (data: SmokeData): void => {
    manualCtx = null;
    if (envCtx.target === null) return;
    const reg = smokeRegistry(root);
    const env = reg.state === 'loaded' ? reg.environments.find(e => e.id === envCtx.target) ?? null : null;
    const ledger = readDeploymentLedger(root);
    const state = ledgerStateForId(ledger, reg.state === 'loaded' ? reg.environments : null, envCtx.target);
    // 评审 code-r1 F1：以本次运行开始时解析出的部署身份（envCtx.deployId）贯穿清单计算、锁内复核与证据写入
    const scope = computeManualAcceptanceScope(root, env, state, { expected: expectedDeploy });
    // 评审 code-r1 F5：关闭环境按部署提交与上一部署提交计算「未执行的人工用例」，不依赖调用者当前工作区；
    // 环境未配置该字段、计算结果为空、已部署版本与工作区都没有人工用例时保持默认输出（未使用人工用例的项目逐字不变）
    if (!env?.manualAcceptance && scope.unexecuted.length === 0 && !hasAnyManualCases(root) && !deployedHasManual()) return;
    data.manual_acceptance = {
      enabled: scope.enabled,
      environment: envCtx.target,
      deploy_id: scope.deploy_id,
      deploy_confirmed: scope.deploy_confirmed,
      ref: scope.ref,
      baseline_ref: scope.baseline_ref,
      pending: scope.pending,
      passed: [],
      failed: [],
      remaining: [],
      regression_unresolved: scope.regression_unresolved,
      unexecuted: scope.unexecuted,
      warnings: scope.warnings.map(w => ({ code: w.code, message: w.message })),
    };
    refreshManualResults(data, scope.deploy_id !== null ? manualResultsOf(state, scope.deploy_id) : new Map());
    if (scope.enabled) manualCtx = { scopeUnresolved: scope.scope_unresolved, deployId: envCtx.deployId ?? scope.deploy_id };
  };

  /**
   * 人工阶段判定（§2.107.6，顺序取第一条成立的）：清单无法确定 → 回归用例失效 → 有 fail → 全部 pass（含 P 为空）
   * → 其余 PENDING。只在开启人工验收且自动阶段 PASS 时改判；返回是否为人工通过（写 manual_passed）。
   */
  const judgeManual = (data: SmokeData): boolean => {
    if (!manualCtx || !autoStagePassed) return false;
    const ma = data.manual_acceptance;
    if (manualCtx.scopeUnresolved) { data.gate = { result: 'FAIL', reason: 'manual_scope_unresolved' }; return false; }
    if (ma.regression_unresolved.length > 0) { data.gate = { result: 'FAIL', reason: 'manual_regression_unresolved' }; return false; }
    if (ma.failed.length > 0) { data.gate = { result: 'FAIL', reason: 'manual_cases_failed' }; return false; }
    if (ma.remaining.length === 0) { data.gate = { result: 'PASS', reason: null }; return true; }
    data.gate = { result: 'PENDING', reason: 'manual_acceptance_pending' };
    return false;
  };

  const finalizeVerdict = (data: SmokeData): void => {
    applyManualAcceptance(data);
    let evidence: SmokeEnvironmentEvidence | null = null;
    let manualPassed = false;
    if (envCtx.target !== null) {
      // 与统计同一批计入门禁的结果行：范围外已定义结果不参与环境证据（code-r1 F1）
      const rows = filterScopedResults(readSmokeResults(root, resultPath), collectOptions.caseScope).kept as unknown as Array<Record<string, unknown>>;
      const judged = evaluateEnvEvidence(rows, envCtx.target);
      if (envCtx.registryPresent && judged.env_evidence === 'mismatch' && data.gate.result === 'PASS') {
        data.gate.result = 'FAIL';
        data.gate.reason = 'SMOKE_ENV_EVIDENCE_MISMATCH';
      }
      const result: 'pass' | 'fail' = data.gate.result === 'PASS' ? 'pass' : 'fail';
      evidence = {
        target: envCtx.target,
        deploy_id: envCtx.deployId,
        ref: envCtx.ref,
        deploy_env_confirmed: envCtx.deployEnvConfirmed,
        env_evidence: judged.env_evidence,
        mismatched_case_ids: judged.mismatched,
        missing_case_ids: judged.missing,
        fresh_results: freshResults,
        verified: computeVerified({
          result, env_evidence: judged.env_evidence, fresh_results: freshResults,
          deploy_env_confirmed: envCtx.deployEnvConfirmed, ref: envCtx.ref,
        }),
        ledger_written: false,
      };
      if (envCtx.registryPresent) {
        data.environment_evidence = evidence;
      }
    }
    // 人工阶段（锁外预判，只用于报告；落账前在账本锁内复核，§2.107.6）
    autoStagePassed = data.gate.result === 'PASS';
    manualPassed = judgeManual(data);
    if (evidence && manualCtx) {
      evidence.verified = computeVerified({
        result: data.gate.result === 'PASS' ? 'pass' : 'fail', env_evidence: evidence.env_evidence, fresh_results: freshResults,
        deploy_env_confirmed: envCtx.deployEnvConfirmed, ref: envCtx.ref,
      });
    }

    // verification-history（§2.104.5）：沙箱失败改判与环境证据改判之后由最终数据渲染一次共用报告；
    // 同一份字节稍后用作报告快照，不从共用路径回读
    finalReportBytes = writeSmokeReportBytes(root, data);
    testPauseAfterReport();

    // 存在活跃提案且传入 --env 时先追加账本 smoke 行、再写 smoke marker（spec/environments.md §5.1，决策 C02）
    // 部署执行已启用而无活跃提案时也写账本（slug 为 null，只写账本、不写提案标记；environment-deploy 决策 C15）
    if (evidence && (envCtx.slug !== null || envCtx.deployEnabled) && !envCtx.moduleUndeclared) {
      writeLedgerThenMarkers(data, evidence, envCtx.slug, manualPassed);
      return;
    }

    // 不写账本时（未传 --env 或无活跃提案）沿用既有行为：按 guard 写 marker，失败静默跳过。
    // 版本上下文不读写任何提案标记（§14.3）
    const guardPath = join(root, 'logos', '.openlogos-guard');
    if (!envCtx.versionContext && existsSync(guardPath)) {
      try {
        const guard = JSON.parse(readFileSync(guardPath, 'utf-8'));
        const slug = guard.activeChange;
        if (slug) {
          const proposalDir = join(root, 'logos', 'changes', slug);
          if (existsSync(proposalDir)) {
            if (data.gate.result === 'PASS') {
              writeFileSync(join(proposalDir, 'SMOKE_PASS'), '');
              const failPath = join(proposalDir, 'SMOKE_FAIL');
              if (existsSync(failPath)) rmSync(failPath, { force: true });
            } else if (data.gate.result === 'PENDING') {
              for (const name of ['SMOKE_PASS', 'SMOKE_FAIL']) rmSync(join(proposalDir, name), { force: true });
            } else {
              writeFileSync(join(proposalDir, 'SMOKE_FAIL'), '');
              const passPath = join(proposalDir, 'SMOKE_PASS');
              if (existsSync(passPath)) rmSync(passPath, { force: true });
            }
          }
        }
      } catch { /* guard 文件读取失败时静默跳过 */ }
    }
  };

  /**
   * 账本先写、标记后写（EX-19.20、EX-19.21）：账本追加失败不碰任何 marker；账本已写后标记阶段任一步失败，
   * 按变更前快照恢复两种 marker 并撤销本次账本行。失败以 SMOKE_LEDGER_WRITE_FAILED 结束，恢复动作逐项捕获。
   */
  const writeLedgerThenMarkers = (data: SmokeData, evidence: SmokeEnvironmentEvidence, slug: string | null, manualPassedPre = false): void => {
    let gateResult = data.gate.result;
    // 门禁已形成后的账本 / 标记失败（code-r1 F4）：先经同一收尾入口写 completed 历史（最终门禁与同一份报告字节），
    // 再沿用 SMOKE_LEDGER_WRITE_FAILED 错误信封退出，历史元数据追加在既有 details 中
    const ledgerFailure = (stage: 'ledger' | 'marker', message: string, details: Record<string, unknown>): never => {
      recordCompleted(data);
      return smokeReject(format, 'SMOKE_LEDGER_WRITE_FAILED', message, { details: { stage, ...details, gate_result: gateResult, history: data.history } });
    };

    const observed = observeWorkspace(root);
    const buildRecord = (manualPassed: boolean): SmokeLedgerRecord => {
      const pending = data.gate.result === 'PENDING';
      return {
        kind: 'smoke',
        environment: evidence.target,
        slug,
        recorded_at: new Date().toISOString(),
        observed_head: observed.head,
        observed_dirty: observed.dirty,
        deploy_id: evidence.deploy_id,
        ref: evidence.ref,
        result: data.gate.result === 'PASS' ? 'pass' : pending ? 'pending' : 'fail',
        env_evidence: evidence.env_evidence,
        fresh_results: evidence.fresh_results,
        deploy_env_confirmed: evidence.deploy_env_confirmed,
        verified: pending ? false : evidence.verified,
        ...(manualPassed ? { manual_passed: true } : {}),
        ...(pending ? { manual_pending: [...data.manual_acceptance.remaining] } : {}),
      };
    };
    let line = `${JSON.stringify(buildRecord(manualPassedPre))}\n`;
    const ledgerExisted = existsSync(join(root, DEPLOY_LEDGER_REL));
    let appendError: unknown = null;
    try {
      if (manualCtx && autoStagePassed) {
        // smoke-manual-acceptance（§2.107.6，评审 proposal-r2 F3/F6）：取得账本锁后、追加前重读该部署的 manual 记录并
        // 重新判定人工阶段（锁外判定只用于提前报告）；PENDING 的 manual_pending 为锁内读取时仍无记录的用例
        runOptions.beforeLedgerLock?.();
        const before = data.gate.result;
        withLedgerLock(root, () => {
          // 锁内只重读部署账本；环境定义沿用本次运行入口读取的那一份（code-r1 F3）
          const lockedReg = smokeRegistry(root);
          const state = ledgerStateForId(readDeploymentLedger(root), lockedReg.state === 'loaded' ? lockedReg.environments : null, evidence.target);
          // 评审 code-r1 F1：锁内核对环境当前部署仍是本次运行的部署（ID、ref、确认状态）；已被更替时不得为旧部署签发人工通过
          const current = currentDeploymentOf(state);
          if (!current || current.deploy_id !== manualCtx!.deployId || !current.confirmed || current.ref !== evidence.ref) {
            manualCtx!.scopeUnresolved = true;
            if (!data.manual_acceptance.warnings.some(w => w.code === 'manual_deployment_replaced')) {
              data.manual_acceptance.warnings.push({
                code: 'manual_deployment_replaced',
                message: `Environment deployment is no longer ${manualCtx!.deployId}; re-run smoke for the current deployment.`,
              });
            }
          }
          if (manualCtx!.deployId !== null) refreshManualResults(data, manualResultsOf(state, manualCtx!.deployId));
          const passedNow = judgeManual(data);
          evidence.verified = computeVerified({
            result: data.gate.result === 'PASS' ? 'pass' : 'fail', env_evidence: evidence.env_evidence, fresh_results: freshResults,
            deploy_env_confirmed: envCtx.deployEnvConfirmed, ref: envCtx.ref,
          });
          line = `${JSON.stringify(buildRecord(passedNow))}\n`;
          appendLedgerLineLocked(root, line);
        });
        gateResult = data.gate.result;
        // 锁内复核改判时按最终结论重写共用报告
        if (gateResult !== before) finalReportBytes = writeSmokeReportBytes(root, data);
      } else {
        // 与 deploy-done 共用账本锁（code-r2 F2）。抛错即账本保持调用前字节：末行缺换行时原样拒绝，追加经临时文件
        // 原子替换、失败不留残片；释放锁失败不算追加失败（code-r1 F1、F2，code-r2 F1）
        io.appendLedger(root, line);
      }
    } catch (error) {
      appendError = error;
    }
    if (appendError !== null) {
      const reason = errorReason(appendError);
      ledgerFailure('ledger', t(locale, 'smoke.ledger.appendFailed', { reason, gate: gateResult }), { reason });
    }
    evidence.ledger_written = true;
    runOptions.afterLedgerAppend?.();
    // 无活跃提案：没有提案标记阶段
    if (slug === null) return;

    const proposalRel = `logos/changes/${slug}`;
    const proposalDir = join(root, proposalRel);
    if (!existsSync(proposalDir)) return;
    const names = ['SMOKE_PASS', 'SMOKE_FAIL'] as const;
    // PENDING（§2.107.6）：不写新标记，只清除两种旧标记（沿用同一快照恢复）
    const target: string | null = gateResult === 'PASS' ? 'SMOKE_PASS' : gateResult === 'PENDING' ? null : 'SMOKE_FAIL';
    const others: string[] = gateResult === 'PASS' ? ['SMOKE_FAIL'] : gateResult === 'PENDING' ? ['SMOKE_PASS', 'SMOKE_FAIL'] : ['SMOKE_PASS'];
    const clearedMarkers: string[] = [];
    let snapshot: Map<string, Buffer | null> | null = null;
    let markerError: unknown = null;
    try {
      // 变更 marker 前快照两种 marker 的存在性与原始字节
      snapshot = new Map(names.map(name => {
        const path = join(proposalDir, name);
        return [name, existsSync(path) ? readFileSync(path) : null] as [string, Buffer | null];
      }));
      if (target !== null) io.writeMarker(join(proposalDir, target), '');
      for (const other of others) {
        const otherPath = join(proposalDir, other);
        if (existsSync(otherPath)) { io.removeMarker(otherPath); clearedMarkers.push(other); }
      }
    } catch (error) {
      markerError = error;
    }
    if (markerError === null) {
      if (gateResult === 'PENDING') (evidence as SmokeEnvironmentEvidence & { markers_cleared?: string[] }).markers_cleared = clearedMarkers;
      return;
    }

    const problems: SmokeRollbackProblem[] = [];
    const attempt = (path: string, fn: () => void) => {
      try { fn(); } catch (error) { problems.push({ path, reason: errorReason(error) }); }
    };
    // 快照未取得时 marker 尚未被改动，只需撤销账本行
    for (const [name, before] of snapshot ?? []) {
      const path = join(proposalDir, name);
      attempt(`${proposalRel}/${name}`, () => {
        if (before === null) {
          if (existsSync(path)) io.removeMarker(path);
        } else if (!existsSync(path) || !readFileSync(path).equals(before)) {
          io.writeMarker(path, before);
        }
      });
    }
    attempt(DEPLOY_LEDGER_REL, () => { io.removeOwnLedger(root, line, !ledgerExisted); });

    const reason = errorReason(markerError);
    const rollback = problems.length === 0 ? 'complete' : 'incomplete';
    ledgerFailure('marker', t(locale, 'smoke.ledger.markerFailed', {
      reason,
      gate: gateResult,
      rollback: problems.length === 0
        ? t(locale, 'smoke.ledger.rollbackComplete')
        : t(locale, 'smoke.ledger.rollbackIncomplete', { problems: problems.map(p => `${p.path}: ${p.reason}`).join('; ') }),
    }), { reason, rollback, rollback_problems: problems });
  };

  // smoke-manual-acceptance（§2.107.6）：自动用例为零但存在人工用例（任意 UT / ST / SMOKE）时，自动阶段视为空通过——
  // 不要求结果文件、不报 NO_SMOKE_RESULTS / NO_SMOKE_CASES；两类都没有时仍报 NO_SMOKE_CASES。
  const autoDefinedIds = collectOptions.caseScope ? collectOptions.caseScope.caseIds : extractSmokeDefinedIds(root, envFilter);
  // 评审 code-r2 F5：已部署版本含人工用例（全部人工用例，不只本次增量）也构成空自动阶段，不因调用者工作区缺人工用例而
  // 在读取部署清单前以 NO_SMOKE_RESULTS 退出；读取结果与人工清单计算共用（listManualCasesAt 按 commit 缓存）
  const emptyAutoStage = autoDefinedIds.length === 0 && (hasAnyManualCases(root) || deployedHasManual());
  // 当仓内存在 smoke 规格、但经目标环境筛选后当前环境无适用自动用例且无人工用例时，直接 fail-closed 报 NO_SMOKE_CASES
  if (allAutoDefinedIds.length > 0 && autoDefinedIds.length === 0 && !emptyAutoStage) {
    abortWithHistory(
      'NO_SMOKE_CASES',
      envCtx.target
        ? `No smoke cases defined for target environment "${envCtx.target}" in logos/resources/test/smoke/.`
        : 'No smoke case specs found in logos/resources/test/smoke/.',
    );
  }
  if (!existsSync(join(root, resultPath)) && !emptyAutoStage) {
    if (coverageCheck.changed_case_ids.length > 0) {
      const data = collectSmokeData(root, reportedEnvironment, sandboxData, coverageCheck, collectOptions);
      collectedResult = captureResultBytes(root, resultPath);
      finalizeVerdict(data);
      writeModuleSmokeReports(root, data, plan, targetModule);
      recordCompleted(data);
      if (format === 'json') {
        console.log(JSON.stringify(makeEnvelope('smoke', data)));
        // 设 exitCode 后返回，保证管道消费方读到完整 envelope（S16 EX-2.6）
        process.exitCode = 1;
        return;
      }
      console.error(`\nError: No smoke results found at ${resultPath}.`);
      for (const item of data.diagnostics) {
        console.error(`- ${item.code}: ${item.message}`);
      }
      console.error(historyTextLine(data.history!, locale));
      process.exit(1);
    }
    // 采集时结果文件不存在且本提案没有变更 smoke 用例（EX-19H.2）
    abortWithHistory('NO_SMOKE_RESULTS', `No smoke results found at ${resultPath}.`);
  }

  if (autoDefinedIds.length === 0 && !emptyAutoStage) {
    abortWithHistory('NO_SMOKE_CASES', 'No smoke case specs found in logos/resources/test/smoke/.');
  }

  const data = collectSmokeData(root, reportedEnvironment, sandboxData, coverageCheck, collectOptions);
  collectedResult = captureResultBytes(root, resultPath);
  if (sandboxData.status === 'fail' && data.gate.result === 'PASS') {
    data.gate.result = 'FAIL';
    data.gate.reason = 'failed_cases';
    if (data.failed_cases.length === 0) {
      data.failed_cases.push({
        id: 'sandbox',
        error: sandboxData.diagnostics[0] ?? 'smoke sandbox failed',
      });
    }
  }

  finalizeVerdict(data);
  // 共用报告最后一次写入（含环境证据收尾重写）之后，按最终结论写模块冒烟报告（§2.99.6）
  writeModuleSmokeReports(root, data, plan, targetModule);
  // verification-history（§2.104.4）：最终门禁处写 completed 历史
  recordCompleted(data);

  if (format === 'json') {
    console.log(JSON.stringify(makeEnvelope('smoke', data)));
    // 设 exitCode 后自然退出，保证管道消费方读到完整 envelope（S16 EX-2.6）
    if (data.gate.result !== 'PASS') process.exitCode = 1;
    return;
  }

  console.log('\n🔎 OpenLogos Smoke Verification\n');
  if (data.environment) console.log(`  Environment: ${data.environment}`);
  if (data.environment_evidence) {
    const ev = data.environment_evidence;
    console.log(`  ${t(locale, 'smoke.env.evidence', {
      evidence: ev.env_evidence,
      ref: ev.ref ?? t(locale, 'smoke.env.refUnknown'),
      verified: t(locale, ev.verified ? 'smoke.env.verified' : 'smoke.env.notVerified'),
    })}`);
  }
  console.log(`  Defined:  ${data.summary.defined_count}`);
  console.log(`  Executed: ${data.summary.executed_count}`);
  console.log(`  Passed:   ${data.summary.passed_count}`);
  console.log(`  Failed:   ${data.summary.failed_count}`);
  console.log(`  Skipped:  ${data.summary.skipped_count}`);
  console.log(`  Coverage: ${data.summary.coverage_pct}%`);
  console.log(`  Pass rate: ${data.summary.pass_rate_pct}%`);
  if (data.sandbox.mode !== 'off' || data.sandbox.status !== 'skipped') {
    console.log(`  ${t(locale, 'smoke.sandboxSummary', {
      mode: data.sandbox.mode,
      status: data.sandbox.status,
      isolated: String(data.sandbox.isolated),
      writeDenied: String(data.sandbox.workspace_write_denied),
    })}`);
    for (const line of data.sandbox.diagnostics) {
      console.log(`    - ${line}`);
    }
    if (data.sandbox.infos && data.sandbox.infos.length > 0) {
      for (const line of data.sandbox.infos) {
        console.log(`    ℹ️  ${line}`);
      }
    }
  }

  if (data.failed_cases.length > 0) {
    console.log('\nFailed smoke cases:');
    for (const item of data.failed_cases) console.log(`  ${item.id}  ${item.error}`);
  }

  if (data.uncovered_cases.length > 0) {
    console.log('\nUncovered smoke cases:');
    for (const id of data.uncovered_cases) console.log(`  ${id}`);
  }

  if (data.platform_skipped_cases && data.platform_skipped_cases.length > 0) {
    console.log('\nPlatform-unavailable smoke cases (skip accepted):');
    for (const item of data.platform_skipped_cases) console.log(`  ${item.id}: ${item.detail}`);
  }

  if (data.required_skipped_cases && data.required_skipped_cases.length > 0) {
    console.log('\nRequired smoke cases without evidence (skip):');
    for (const item of data.required_skipped_cases) console.log(`  ${item.id}: ${item.detail}`);
  }

  if (data.diagnostics.length > 0) {
    console.log('\nSmoke diagnostics:');
    for (const item of data.diagnostics) {
      const cases = item.case_ids?.length ? ` (${item.case_ids.join(', ')})` : '';
      console.log(`  ${item.code}${cases}: ${item.message}`);
    }
  }

  console.log(`\n${data.gate.result === 'PASS' ? '✅' : '❌'} Gate 3.8: ${data.gate.result}`);
  console.log(`\n📄 ${t(locale, 'verify.reportPath', { path: data.report_path })}`);
  console.log(`${historyTextLine(data.history!, locale)}\n`);

  if (data.gate.result !== 'PASS') process.exit(1);
  } finally {
    resultLock.release();
  }
}
