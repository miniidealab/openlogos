import { accessSync, constants, existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { readLocale, t, type Locale } from '../i18n.js';
import { makeEnvelope, makeErrorEnvelope } from '../lib/json-output.js';
import type { OutputFormat } from '../lib/json-output.js';
import { readProjectYaml } from '../lib/project-yaml.js';
import { detectProposalStepViaFlow, type CmdGateEval } from '../lib/flow-derive.js';
import { loadFlow, isCmdPred, FlowError, readProjectCmdTimeout } from '../lib/flow.js';
import { runFlowCmd, CmdSpawnError } from '../lib/flow-cmd.js';
import {
  parseTaskSections,
  resolveProposalDeploymentDecision,
  type ModuleInfo,
} from './status.js';
import { VERIFY_PASS_MARKER } from '../lib/proposal-markers.js';
import { DEPLOY_LEDGER_REL, isGatedEnvironment, loadEnvironmentRegistry, registryFailure, resolveEnvironment } from '../lib/environments.js';
import type { RegistryLoad } from '../lib/environments.js';
import {
  activeProposalModule, gateReferenceDetails, gateReferenceMessage, isModuleScopeEnabled, moduleMismatchDetails, moduleMismatchMessage,
  modulesOwning, resolveModuleEnvironments,
} from '../lib/module-env-scope.js';
import type { DeployLedgerRecord } from '../lib/environments.js';
import { appendLedgerLine, removeOwnLedgerLine } from '../lib/deployment-ledger.js';
import { appendModuleDeploymentReport, isMultiModuleInitial, moduleReportPath } from '../lib/module-phase-report.js';

export const DEPLOYMENT_REPORT_PATH = 'logos/resources/verify/deployment-report.md';

/**
 * S30·决策 G：verify 判定结果。
 * 通过时若经 done_when:cmd 求值 → 带 `cmdEval`（回灌 detectProposalStepViaFlow，使 next_step 正确推进到 deploy/smoke）。
 * 未通过时带 cmd 上下文（供错误 envelope message）。
 */
type VerifyForDeploy =
  | { passed: true; cmdEval?: CmdGateEval }
  | { passed: false; cmd?: { field: 'done_when' | 'fail_when'; command: string; exit_code: number | null; timed_out: boolean } };

/**
 * S30·决策 G：按 resolved verify 节点 per-field 谓词判定「verify 是否通过」。
 * marker verify（默认）= 现状逐字节等价（VERIFY_FAIL 存在→否；VERIFY_PASS 存在→是）。
 * cmd-gate verify（overlay modify）= 就地求值（fail>done）。
 * FlowError（含非法 overlay / 非法项目级 timeout）与 CmdSpawnError **向上抛**，由 deployDone fail loud（绝不吞错）。
 */
async function isVerifyPassedForDeploy(root: string, proposalDir: string): Promise<VerifyForDeploy> {
  const flow = loadFlow(root, { lifecycle: 'launched', resolved: true }).flow; // FlowError 传播
  let verify;
  for (const s of flow.subflows) for (const n of s.nodes) if (n.id === 'verify') verify = n;
  // 理论不可达（builtin launched 必有 verify 节点）：退回默认 marker 名
  if (!verify) return (existsSync(join(proposalDir, VERIFY_PASS_MARKER)) && !existsSync(join(proposalDir, 'VERIFY_FAIL'))) ? { passed: true } : { passed: false };
  const done = verify.done_when, fail = verify.fail_when;
  // S30·#3（Medium）：与 status 派生（flow-derive markerName）一致——resolved verify 谓词只允许 cmd:/marker:。
  // 其它（如 file:logos/X）是配置错误：fail loud FLOW_SCHEMA_INVALID，绝不落到「未通过」误报 VERIFY_NOT_PASSED
  //（否则同一非法 flow，status 与 deploy-done 错误码不一致，自动化会把配置错当成验收未通过）。
  const assertVerifyPred = (field: 'done_when' | 'fail_when', pred: unknown) => {
    if (typeof pred === 'string' && (pred.startsWith('cmd:') || pred.startsWith('marker:'))) return;
    throw new FlowError('FLOW_SCHEMA_INVALID', `launched flow verify.${field} 期望 cmd:/marker: 谓词，实际为 ${pred}`);
  };
  assertVerifyPred('fail_when', fail);
  assertVerifyPred('done_when', done);
  // S30·#2（High）：marker 命中按 **resolved verify 节点的 marker 名**判定——
  // 支持 S25 overlay modify verify.done_when:marker:CUSTOM_VERIFY；默认 builtin（VERIFY_PASS/VERIFY_FAIL）逐字节等价。
  const markerHit = (pred: unknown): boolean =>
    typeof pred === 'string' && pred.startsWith('marker:') && existsSync(join(proposalDir, pred.slice('marker:'.length).trim()));
  // 仅当存在 cmd 谓词时才读项目级 timeout（marker-only verify 不应被无关的 timeout 配置卡住，保持现状）。
  // 非法项目级 timeout → FLOW_SCHEMA_INVALID 向上抛，在跑 cmd / 写 marker 前 fail loud。
  const timeout = (isCmdPred(done) || isCmdPred(fail)) ? (verify.cmd_timeout_seconds ?? readProjectCmdTimeout(root) ?? 60) : 60;
  const evalCmd = async (field: 'done_when' | 'fail_when', pred: string) => {
    const command = pred.slice('cmd:'.length).trim();
    let r;
    try {
      r = await runFlowCmd(command, root, timeout);
    } catch (e) {
      // CmdSpawnError：补上 field（契约：message 须含 verify.<field> + 命令 + errno），向上抛
      if (e instanceof CmdSpawnError) { (e as CmdSpawnError & { field?: string }).field = field; }
      throw e;
    }
    return { satisfied: r.exitCode === 0 && !r.timedOut, field, command, exit_code: r.exitCode, timed_out: r.timedOut };
  };
  // fail_when 优先（cmd / resolved marker 名）
  if (isCmdPred(fail)) { const r = await evalCmd('fail_when', fail!); if (r.satisfied) return { passed: false, cmd: r }; }
  else if (markerHit(fail)) return { passed: false };
  // done_when（cmd / resolved marker 名）
  if (isCmdPred(done)) {
    const r = await evalCmd('done_when', done!);
    // 通过：带 cmdEval 回灌（detect 据此推进过 verify → deploy/smoke），磁盘无 done marker 也不会误判停门前
    return r.satisfied ? { passed: true, cmdEval: { node_id: 'verify', field: 'done_when', satisfied: true } } : { passed: false, cmd: r };
  }
  if (typeof done === 'string' && done.startsWith('marker:')) return markerHit(done) ? { passed: true } : { passed: false };
  return { passed: false };
}

export interface ActiveProposalGuard {
  slug: string;
  proposalDir: string;
  moduleId: string | null;
}

export interface DeployDoneData {
  slug: string;
  environment: string | null;
  marker_path: string;
  deployment_report_path: string;
  deploy_tasks_checked: number;
  deploy_tasks_total: number;
  cleared_smoke_markers: string[];
  next_step: 'ready-to-smoke' | 'deploy-done';
  /** environment-registry：仅在项目存在 logos/environments.yaml 时输出（spec/cli-json-output.md）。 */
  deployment?: {
    deploy_id: string;
    environment: string;
    ref: string | null;
    ref_source: 'explicit' | 'unknown';
    observed_head: string | null;
    ledger_written: boolean;
  };
}

/** DEPLOY_DONE 单行 JSON 内容（spec/environments.md §4.1）。 */
export interface DeployDoneMarker {
  deploy_id: string;
  environment: string | null;
  ref: string | null;
  ref_source: 'explicit' | 'unknown';
  recorded_at: string;
}

interface ResolvedDeployTarget {
  registryPresent: boolean;
  environment: string | null;
  ref: string | null;
  refSource: 'explicit' | 'unknown';
  /** 目标环境来自外部环境定义时的来源身份（spec/environments.md §17.7）：按该次解析结果写入账本记录。 */
  source?: { environment_source: 'external'; external_sha256: string; external_target_sha256: string };
}

function git(root: string, args: string[]): { ok: boolean; stdout: string } {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf-8', timeout: 30_000 });
  return { ok: !r.error && r.status === 0, stdout: (r.stdout ?? '').trim() };
}

/**
 * environment-registry：环境与版本判定（spec/environments.md §3、§4.1）。纯读，必须在任何写入之前完成；
 * 失败经 fail 退出（零副作用）。登记表不存在时 --env 为原始标签、行为与引入前一致。
 */
function resolveDeployTarget(
  root: string, environment: string | undefined, refInput: string | undefined, format: OutputFormat, locale: Locale,
  undeclaredModule = false,
): ResolvedDeployTarget {
  // module-scoped-env-smoke（§14.4）：未声明环境的提案模块按「没有登记表」处理，--env 只作原始标签
  const reg: RegistryLoad = undeclaredModule ? { state: 'absent' } : loadEnvironmentRegistry(root);
  let resolvedEnv: string | null = environment ?? null;
  if (reg.state !== 'absent') {
    // 外部定义无法加载报 ENV_EXTERNAL_INVALID，其余非法报 ENV_REGISTRY_INVALID（spec/environments.md §17.6）
    const regFailure = registryFailure(reg);
    if (regFailure || reg.state === 'unloadable') {
      const failure = regFailure!;
      fail(format, locale, failure.code, 'deployDone.error.registryInvalid', { path: failure.path, reason: failure.reason });
    }
    const available = reg.environments.map(e => e.id).join(', ');
    if (environment === undefined || environment.trim() === '') {
      fail(format, locale, 'ENV_REQUIRED', 'deployDone.error.envRequired', { available });
    }
    const resolved = resolveEnvironment(reg.environments, environment);
    if (!resolved.ok) {
      fail(format, locale, 'ENV_UNKNOWN', 'deployDone.error.envUnknown', { input: environment, available });
    }
    resolvedEnv = resolved.id;
    // 受门环境（environment-promotion-approval，spec/environments.md §12.6）：--env 解析之后、--ref 解析与任何写入之前拒绝，
    // 不能以 deploy-done 绕过晋级与审批门；改用 openlogos deploy
    if (isGatedEnvironment(reg.environments.find(e => e.id === resolved.id)!)) {
      fail(format, locale, 'DEPLOY_DONE_GATED_ENV', 'deployDone.error.gatedEnv', { environment: resolved.id });
    }
  }
  // external-env-definition（§17.7）：直接登记外部定义的环境时按该次解析结果写入来源身份
  const targetEnv = reg.state === 'loaded' && resolvedEnv !== null ? reg.environments.find(e => e.id === resolvedEnv) : undefined;
  const source = reg.state === 'loaded' && reg.external && targetEnv?.source !== undefined && targetEnv.targetSha256 !== undefined
    ? { source: { environment_source: 'external' as const, external_sha256: reg.external.sha256, external_target_sha256: targetEnv.targetSha256 } }
    : {};

  if (refInput === undefined) {
    return { registryPresent: reg.state !== 'absent', environment: resolvedEnv, ref: null, refSource: 'unknown', ...source };
  }
  // 拒绝空值与以 - 开头的值（不让 --ref 的值被 git 当作选项解析）
  const parsed = refInput.trim() === '' || refInput.startsWith('-')
    ? { ok: false, stdout: '' }
    : git(root, ['rev-parse', '--verify', '--quiet', `${refInput}^{commit}`]);
  if (!parsed.ok || !/^[0-9a-f]{40}$/.test(parsed.stdout)) {
    fail(format, locale, 'ENV_REF_UNRESOLVED', 'deployDone.error.refUnresolved', { ref: refInput });
  }
  return { registryPresent: reg.state !== 'absent', environment: resolvedEnv, ref: parsed.stdout, refSource: 'explicit', ...source };
}

/**
 * module-scoped-env-smoke（spec/environments.md §14.4）：启用按模块区分时，deploy-done 的目标模块恒为提案模块；
 * 依次校验引用失效（ENV_GATE_REFERENCE_UNKNOWN）与环境归属（ENV_MODULE_MISMATCH），排在既有前置与受门环境检查之前，
 * 任一拒绝零写入。返回 true 表示提案模块未声明环境（按无登记表处理、不写部署账本）。未启用、无活跃提案或登记表非法时
 * 返回 false，交由既有流程（含 NO_ACTIVE_CHANGE / ENV_REGISTRY_INVALID）处理。
 */
function checkDeployDoneModuleScope(root: string, environment: string | undefined, format: OutputFormat, locale: Locale): boolean {
  if (!isModuleScopeEnabled(root)) return false;
  const active = readActiveProposalGuard(root);
  if (!active || !existsSync(active.proposalDir)) return false;
  const proposalModule = activeProposalModule(root, active.slug, active.proposalDir, active.moduleId);
  if (proposalModule === null) return false;
  const reg = loadEnvironmentRegistry(root);
  if (reg.state === 'unloadable' || (reg.state === 'loaded' && reg.errors.length > 0)) return false;
  const map = resolveModuleEnvironments(root, reg.state === 'loaded' ? reg.environments : null);
  const decl = map.decls.get(proposalModule);
  if (!decl) return false;
  if (decl.state === 'invalid') {
    failRaw(format, 'ENV_GATE_REFERENCE_UNKNOWN', gateReferenceMessage(locale, decl), 'deploy-done', { details: gateReferenceDetails(decl) });
  }
  const resolved = reg.state === 'loaded' && environment !== undefined && environment.trim() !== ''
    ? resolveEnvironment(reg.environments, environment)
    : null;
  const mismatch = (envId: string): never => failRaw(
    format, 'ENV_MODULE_MISMATCH', moduleMismatchMessage(locale, decl, envId), 'deploy-done', { details: moduleMismatchDetails(decl, envId) },
  );
  if (decl.state === 'undeclared') {
    // 不得把本模块提案标记为部署到另一模块已声明的环境
    if (resolved?.ok && modulesOwning(map, resolved.id).length > 0) mismatch(resolved.id);
    return true;
  }
  if (resolved?.ok && !decl.environments.includes(resolved.id)) mismatch(resolved.id);
  return false;
}

/** 调用时 HEAD 与工作区状态：只作观察信息（spec/environments.md §5.2），不作为部署版本。 */
export function observeWorkspace(root: string): { head: string | null; dirty: boolean | null } {
  const head = git(root, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']);
  const status = git(root, ['status', '--porcelain']);
  return {
    head: head.ok && /^[0-9a-f]{40}$/.test(head.stdout) ? head.stdout : null,
    dirty: status.ok ? status.stdout.length > 0 : null,
  };
}

interface SectionCheckResult {
  content: string;
  checked: number;
  total: number;
}

export function readActiveProposalGuard(root: string): ActiveProposalGuard | null {
  const guardPath = join(root, 'logos', '.openlogos-guard');
  if (!existsSync(guardPath)) return null;

  try {
    const guard = JSON.parse(readFileSync(guardPath, 'utf-8'));
    const slug = typeof guard.activeChange === 'string' ? guard.activeChange.trim() : '';
    if (!slug) return null;
    return {
      slug,
      proposalDir: join(root, 'logos', 'changes', slug),
      moduleId: typeof guard.module === 'string' && guard.module.trim() ? guard.module.trim() : null,
    };
  } catch {
    return null;
  }
}

export function checkTaskSection(content: string, tag: string): SectionCheckResult {
  const lines = content.split(/\r?\n/);
  const sectionPattern = /^## \[([a-z][a-z0-9-]*)\]/i;
  let inSection = false;
  let total = 0;

  const checkedLines = lines.map(line => {
    const sectionMatch = line.match(sectionPattern);
    if (sectionMatch) {
      inSection = sectionMatch[1].toLowerCase() === tag.toLowerCase();
      return line;
    }

    if (!inSection) return line;
    if (/^- \[[ x]\]/i.test(line)) {
      total += 1;
      return line.replace(/^- \[[ x]\]/i, '- [x]');
    }
    return line;
  });

  return {
    content: checkedLines.join('\n'),
    checked: total,
    total,
  };
}

export function resolveModuleDefaults(root: string, moduleId: string | null): Pick<ModuleInfo, 'deployment_required' | 'smoke_required'> {
  const project = readProjectYaml(root).data;
  const modules = project?.modules ?? [];
  const selectedModule = moduleId
    ? modules.find(mod => mod.id === moduleId)
    : modules.length === 1 ? modules[0] : undefined;
  const gates = selectedModule ? project?.deployment_gates?.[selectedModule.id] : undefined;

  return {
    deployment_required: typeof gates?.deployment_required === 'boolean'
      ? gates.deployment_required
      : selectedModule?.deployment_required,
    smoke_required: typeof gates?.smoke_required === 'boolean'
      ? gates.smoke_required
      : selectedModule?.smoke_required,
  };
}

function fail(
  format: OutputFormat, locale: Locale, code: string, messageKey: string, vars?: Record<string, string>, command = 'deploy-done',
): never {
  const message = t(locale, messageKey, vars);
  failRaw(format, code, message, command);
}

/**
 * S30：format 感知的原始 message 错误退出（json → envelope，否则 `Error: …`）。
 * command 为错误信封的 command 字段：`openlogos deploy` 复用提案通道前置时传 'deploy'（environment-deploy）。
 */
function failRaw(format: OutputFormat, code: string, message: string, command = 'deploy-done', extra?: Record<string, unknown>): never {
  if (format === 'json') {
    console.error(JSON.stringify(makeErrorEnvelope(command, code, message, extra)));
  } else if (command === 'deploy-done') {
    console.error(`Error: ${message}`);
  } else {
    console.error(`Error: [${code}] ${message}`); // openlogos deploy 文本模式（spec/cli-json-output.md「deploy 失败输出」）
  }
  process.exit(1);
}

function readDeploySummary(proposalDir: string): { checked: number; total: number } | null {
  const tasksPath = join(proposalDir, 'tasks.md');
  if (!existsSync(tasksPath)) return null;
  const sections = parseTaskSections(readFileSync(tasksPath, 'utf-8'));
  return sections?.deploy ?? null;
}

function clearSmokeMarkers(proposalDir: string): string[] {
  const cleared: string[] = [];
  for (const marker of ['SMOKE_PASS', 'SMOKE_FAIL']) {
    const markerPath = join(proposalDir, marker);
    if (existsSync(markerPath)) {
      rmSync(markerPath, { force: true });
      cleared.push(marker);
    }
  }
  return cleared;
}

/**
 * 落标写入前的现场快照（code-r1 F2）：tasks.md、旧 smoke marker、旧 DEPLOY_DONE 与账本是否存在。
 * 任一写入失败时据此恢复，保证「命令失败时不得产生部分状态更新」（功能规格 §2.11）。
 * 账本不按长度快照：smoke 等其他 writer 可能在此期间追加，补偿只移除本次自己的那一行（code-r2 F2）。
 */
export interface WriteSnapshot {
  tasksPath: string;
  tasks: string;
  smokeMarkers: Array<{ path: string; content: Buffer }>;
  markerPath: string;
  marker: Buffer | null;
  root: string;
  ledgerExisted: boolean;
}

export function takeWriteSnapshot(root: string, proposalDir: string, markerPath: string, ledgerPath: string): WriteSnapshot {
  const tasksPath = join(proposalDir, 'tasks.md');
  return {
    tasksPath,
    tasks: readFileSync(tasksPath, 'utf-8'),
    smokeMarkers: ['SMOKE_PASS', 'SMOKE_FAIL']
      .map(name => join(proposalDir, name))
      .filter(path => existsSync(path))
      .map(path => ({ path, content: readFileSync(path) })),
    markerPath,
    marker: existsSync(markerPath) ? readFileSync(markerPath) : null,
    root,
    ledgerExisted: existsSync(ledgerPath),
  };
}

/**
 * 按快照恢复；返回未能恢复的条目（为空即已回到写入前状态）。只回退本次命令写过的位置：
 * ownLedgerLine 为本次已成功追加的账本行（未追加为 null，此时不触碰账本）。
 */
export function restoreWriteSnapshot(snap: WriteSnapshot, ownLedgerLine: string | null): string[] {
  const problems: string[] = [];
  const attempt = (label: string, fn: () => void) => {
    try { fn(); } catch (error) { problems.push(`${label}: ${(error as Error).message}`); }
  };
  attempt('tasks.md', () => {
    if (readFileSync(snap.tasksPath, 'utf-8') !== snap.tasks) writeFileSync(snap.tasksPath, snap.tasks);
  });
  for (const m of snap.smokeMarkers) {
    attempt(m.path, () => {
      if (!existsSync(m.path) || !readFileSync(m.path).equals(m.content)) writeFileSync(m.path, m.content);
    });
  }
  attempt('DEPLOY_DONE', () => {
    if (snap.marker === null) {
      if (existsSync(snap.markerPath)) rmSync(snap.markerPath, { force: true });
    } else if (!existsSync(snap.markerPath) || !readFileSync(snap.markerPath).equals(snap.marker)) {
      writeFileSync(snap.markerPath, snap.marker);
    }
  });
  if (ownLedgerLine !== null) {
    attempt('deployments.jsonl', () => {
      removeOwnLedgerLine(snap.root, ownLedgerLine, !snap.ledgerExisted);
    });
  }
  return problems;
}

function normalizeNextStep(step: string): DeployDoneData['next_step'] {
  return step === 'ready-to-smoke' ? 'ready-to-smoke' : 'deploy-done';
}

/** S30：verify 节点 done_when/fail_when 是否为 cmd-gate（读 resolved launched flow；FlowError 向上抛）。 */
function checkVerifyIsCmdGate(root: string): boolean {
  const flow = loadFlow(root, { lifecycle: 'launched', resolved: true }).flow;
  for (const s of flow.subflows) for (const n of s.nodes) if (n.id === 'verify') return isCmdPred(n.done_when) || isCmdPred(n.fail_when);
  return false;
}

/** S30：执行 verify 判定；FlowError/CmdSpawnError/未通过一律 fail loud；通过则返回结果（带 cmdEval 回灌用）。 */
async function verifyOrFail(
  root: string, proposalDir: string, format: OutputFormat, locale: Locale, command = 'deploy-done',
): Promise<{ passed: true; cmdEval?: CmdGateEval }> {
  let verifyResult: VerifyForDeploy;
  try {
    verifyResult = await isVerifyPassedForDeploy(root, proposalDir);
  } catch (e) {
    if (e instanceof FlowError) failRaw(format, e.code, e.message, command);
    if (e instanceof CmdSpawnError) {
      const field = (e as CmdSpawnError & { field?: string }).field ?? 'done_when';
      failRaw(format, 'FLOW_CMD_SPAWN_FAILED', `verify.${field} cmd gate 命令无法启动：${e.command}（${e.errno}）`, command);
    }
    throw e;
  }
  if (!verifyResult.passed) {
    const c = verifyResult.cmd;
    if (c) {
      const baseMsg = t(locale, 'deployDone.error.verifyNotPassed');
      failRaw(format, 'VERIFY_NOT_PASSED', `${baseMsg}：verify.${c.field} = cmd:${c.command}（${c.timed_out ? '超时' : `exit ${c.exit_code ?? '?'}`}）`, command);
    }
    fail(format, locale, 'VERIFY_NOT_PASSED', 'deployDone.error.verifyNotPassed', undefined, command);
  }
  return verifyResult;
}

/** 提案通道前置检查的结果（environment-deploy 与 deploy-done 共用）。 */
export interface ProposalDeployPreflight {
  active: ActiveProposalGuard;
  moduleDefaults: Pick<ModuleInfo, 'deployment_required' | 'smoke_required'>;
  /**
   * 完成 verify 判定：marker verify 已在前置中判定、直接返回；cmd-gate verify 的命令可有副作用，
   * 调用方须在自己的全部纯读前置之后再调用（S30·#2）。
   */
  finishVerify: () => Promise<{ passed: true; cmdEval?: CmdGateEval }>;
  /** verify 判据为 cmd 命令（finishVerify 会执行该命令）；只读调用方（如 deploy --dry-run）据此拒绝而不执行（code-r1 F3）。 */
  verifyIsCmdGate: boolean;
}

/**
 * 提案通道前置（S21；spec/environments.md §11.5）：活跃提案、verify、部署决策、[deploy] 任务与部署报告。
 * requireReport=false 时只检查报告输出位置可写——`openlogos deploy` 在执行之后才按实际结果写报告（delta-r1 F4）。
 * 任一不满足即以 command 对应的错误信封退出（零副作用）。
 */
export async function preflightProposalDeploy(
  root: string, format: OutputFormat, locale: Locale, opts: { command: string; requireReport: boolean },
): Promise<ProposalDeployPreflight> {
  const { command } = opts;
  const active = readActiveProposalGuard(root);
  if (!active) {
    fail(format, locale, 'NO_ACTIVE_CHANGE', 'deployDone.error.noActiveChange', undefined, command);
  }

  if (!existsSync(active.proposalDir)) {
    fail(format, locale, 'CHANGE_NOT_FOUND', 'deployDone.error.changeNotFound', { slug: active.slug }, command);
  }

  // S30·#2：verify 求值顺序按 verify 类型分流——
  //  · marker verify（默认）：保持 S21 旧顺序，verify marker 先于部署决策/报告校验（逐字节等价现状）；
  //  · cmd-gate verify：命令可有副作用，纯读前置（决策/section/报告）全过后再执行 cmd（无需部署/缺报告时绝不跑外部命令）。
  let verifyIsCmdGate: boolean;
  try {
    verifyIsCmdGate = checkVerifyIsCmdGate(root);
  } catch (e) {
    if (e instanceof FlowError) failRaw(format, e.code, e.message, command);
    throw e;
  }

  let verifyResult: { passed: true; cmdEval?: CmdGateEval } | undefined;
  if (!verifyIsCmdGate) {
    verifyResult = await verifyOrFail(root, active.proposalDir, format, locale, command); // marker：verify 先
  }

  const moduleDefaults = resolveModuleDefaults(root, active.moduleId);
  const deploymentDecision = resolveProposalDeploymentDecision(active.proposalDir, moduleDefaults);
  if (deploymentDecision.deployment_decision_conflict) {
    fail(format, locale, 'DEPLOYMENT_DECISION_CONFLICT', 'deployDone.error.decisionConflict', {
      reason: deploymentDecision.deployment_decision_conflict_reason ?? '',
    }, command);
  }

  if (deploymentDecision.deployment_required !== true) {
    fail(format, locale, 'DEPLOYMENT_NOT_REQUIRED', 'deployDone.error.notRequired', undefined, command);
  }

  const deploySummary = readDeploySummary(active.proposalDir);
  if (!deploySummary || deploySummary.total === 0) {
    fail(format, locale, 'DEPLOY_TASKS_MISSING', 'deployDone.error.deployTasksMissing', undefined, command);
  }

  const deploymentReportFullPath = join(root, DEPLOYMENT_REPORT_PATH);
  if (opts.requireReport) {
    if (!existsSync(deploymentReportFullPath)) {
      fail(format, locale, 'DEPLOYMENT_REPORT_MISSING', 'deployDone.error.deploymentReportMissing', {
        path: DEPLOYMENT_REPORT_PATH,
      }, command);
    }
  } else if (!reportLocationWritable(deploymentReportFullPath)) {
    fail(format, locale, 'DEPLOYMENT_REPORT_MISSING', 'deployDone.error.deploymentReportNotWritable', {
      path: DEPLOYMENT_REPORT_PATH,
    }, command);
  }

  return {
    active,
    moduleDefaults,
    finishVerify: async () => verifyResult ?? verifyOrFail(root, active.proposalDir, format, locale, command),
    verifyIsCmdGate,
  };
}

/** 报告输出位置可写：文件存在时可写；不存在时最近的已存在祖先目录可写（写入时按需创建目录）。 */
function reportLocationWritable(file: string): boolean {
  try {
    if (existsSync(file)) {
      accessSync(file, constants.W_OK);
      return statSync(file).isFile();
    }
    let dir = dirname(file);
    while (!existsSync(dir)) {
      const parent = dirname(dir);
      if (parent === dir) return false;
      dir = parent;
    }
    accessSync(dir, constants.W_OK);
    return statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

/** 落标写入的输入：本次部署的 DEPLOY_DONE 内容与要追加的账本行（null 表示不写账本）。 */
export interface DeployCompletionInput {
  root: string;
  active: ActiveProposalGuard;
  marker: DeployDoneMarker;
  ledgerLine: string | null;
  /** 写 DEPLOY_DONE 的写入口；测试注入写入失败（UT-S42-15），缺省为 writeFileSync。 */
  writeMarker?: (path: string, content: string) => void;
}

export type DeployCompletionResult =
  | {
    ok: true; markerPath: string; deployTasksChecked: number; deployTasksTotal: number;
    clearedSmokeMarkers: string[]; ledgerWritten: boolean;
  }
  | { ok: false; stage: 'snapshot' | 'write'; reason: string; rollbackProblems: string[] };

/**
 * 落标写入（S21 写入路径；environment-deploy 提案通道复用，同一 deploy_id 写 DEPLOY_DONE 与账本）：
 * 快照 → 勾选 [deploy] → 清理旧 smoke 标记 → 追加账本 → 最后写 DEPLOY_DONE；任一步失败按快照恢复并只撤销本次账本行
 *（code-r1 F2、code-r2 F2）。不直接退出进程：失败以结构化结果返回，由调用方映射为各自的错误码。
 */
export function writeDeployCompletion(input: DeployCompletionInput): DeployCompletionResult {
  const { root, active, marker, ledgerLine } = input;
  const markerRelativePath = `logos/changes/${active.slug}/DEPLOY_DONE`;
  let snapshot: WriteSnapshot;
  try {
    snapshot = takeWriteSnapshot(root, active.proposalDir, join(root, markerRelativePath), join(root, DEPLOY_LEDGER_REL));
  } catch (error) {
    // 快照读取失败（如 DEPLOY_DONE 被目录替代）：尚未写入任何文件
    return { ok: false, stage: 'snapshot', reason: (error as Error).message, rollbackProblems: [] };
  }

  const checkedTasks = checkTaskSection(snapshot.tasks, 'deploy');
  let clearedSmokeMarkers: string[] = [];
  let ownLedgerLine: string | null = null;
  try {
    writeFileSync(snapshot.tasksPath, checkedTasks.content);
    clearedSmokeMarkers = clearSmokeMarkers(active.proposalDir);
    if (ledgerLine !== null) {
      appendLedgerLine(root, ledgerLine); // 锁内经临时文件原子替换追加；抛错时账本保持调用前字节
      ownLedgerLine = ledgerLine;
    }
    // DEPLOY_DONE 最后写：成功时它在场即蕴含勾选、清理与账本记录均已完成；重跑整体重写
    (input.writeMarker ?? writeFileSync)(join(root, markerRelativePath), `${JSON.stringify(marker)}\n`);
  } catch (error) {
    // 任一写入失败：按快照恢复 tasks.md、旧 smoke marker、旧 DEPLOY_DONE 与账本，不留部分状态（code-r1 F2）
    return { ok: false, stage: 'write', reason: (error as Error).message, rollbackProblems: restoreWriteSnapshot(snapshot, ownLedgerLine) };
  }
  return {
    ok: true, markerPath: markerRelativePath, deployTasksChecked: checkedTasks.checked, deployTasksTotal: checkedTasks.total,
    clearedSmokeMarkers, ledgerWritten: ownLedgerLine !== null,
  };
}

export interface DeployDoneHooks {
  /** 模块部署报告临时文件的写入（用于构造发布中断，UT-S21-28）；缺省为 writeFileSync。 */
  moduleReportWrite?: (tmpPath: string, content: string) => void;
}

export async function deployDone(format: OutputFormat = 'text', environment?: string, refInput?: string, hooks: DeployDoneHooks = {}) {
  const root = process.cwd();
  const configPath = join(root, 'logos', 'logos.config.json');
  const locale = readLocale(root);

  if (!existsSync(configPath)) {
    fail(format, locale, 'PROJECT_NOT_INITIALIZED', 'deployDone.error.projectNotInitialized');
  }

  // module-scoped-env-smoke：引用失效 → 归属，排在既有前置与受门环境检查之前（§14.4）
  const undeclaredModule = checkDeployDoneModuleScope(root, environment, format, locale);

  const { active, moduleDefaults, finishVerify } = await preflightProposalDeploy(root, format, locale, {
    command: 'deploy-done', requireReport: true,
  });

  // environment-registry：环境与 --ref 判定是纯读前置，排在 cmd-gate verify 与任何写入之前
  const target = resolveDeployTarget(root, environment, refInput, format, locale, undeclaredModule);

  const verifyResult = await finishVerify(); // cmd-gate：纯读前置之后执行 cmd；marker verify 已在前置中判定

  const observed = observeWorkspace(root);
  const marker: DeployDoneMarker = {
    deploy_id: randomUUID(),
    environment: target.environment,
    ref: target.ref,
    ref_source: target.refSource,
    recorded_at: new Date().toISOString(),
  };

  // 传入 --env 时追加账本 deploy 记录（spec/environments.md §5.1、§5.2）
  // 未声明环境的模块不写部署账本（module-scoped-env-smoke，§14.4）
  let ledgerLine: string | null = null;
  if (target.environment !== null && !undeclaredModule) {
    const record: DeployLedgerRecord = {
      kind: 'deploy',
      environment: target.environment,
      slug: active.slug,
      recorded_at: marker.recorded_at,
      observed_head: observed.head,
      observed_dirty: observed.dirty,
      deploy_id: marker.deploy_id,
      ref: marker.ref,
      ref_source: marker.ref_source,
      result: 'done',
      ...target.source,
    };
    ledgerLine = `${JSON.stringify(record)}\n`;
  }

  const completion = writeDeployCompletion({ root, active, marker, ledgerLine });
  if (!completion.ok) {
    failRaw(format, 'DEPLOY_DONE_WRITE_FAILED', t(locale, 'deployDone.error.writeFailed', {
      reason: completion.reason,
      rollback: completion.stage === 'snapshot'
        ? t(locale, 'deployDone.error.writeFailedNothingWritten')
        : completion.rollbackProblems.length === 0
          ? t(locale, 'deployDone.error.writeFailedRolledBack')
          : t(locale, 'deployDone.error.writeFailedRollbackIncomplete', { problems: completion.rollbackProblems.join('; ') }),
    }));
  }
  const markerRelativePath = completion.markerPath;
  const ledgerWritten = completion.ledgerWritten;

  // module-scoped-phase-reports：提案模块为多模块项目中的 initial 模块时，落标成功后追加模块部署报告（§2.99.7）
  const reportModule = activeProposalModule(root, active.slug, active.proposalDir, active.moduleId);
  if (isMultiModuleInitial(root, reportModule)) {
    const rel = moduleReportPath(reportModule!, 'deployment');
    try {
      appendModuleDeploymentReport(root, reportModule!, t(locale, 'deploy.report.title'), [
        t(locale, 'deploy.report.section', { time: marker.recorded_at, environment: marker.environment ?? '-' }),
        '',
        `- ${t(locale, 'deploy.report.environment')}: ${marker.environment ?? '-'}`,
        `- ${t(locale, 'deploy.report.channel')}: proposal / deploy-done`,
        `- deploy_id: ${marker.deploy_id}`,
        `- ref: ${marker.ref ?? t(locale, 'deploy.report.unconfirmed')}（${marker.ref_source}）`,
        `- ${t(locale, 'deploy.report.result')}: done`,
        `- recorded_at: ${marker.recorded_at}`,
      ], hooks.moduleReportWrite);
    } catch (error) {
      failRaw(format, 'DEPLOY_RECORD_FAILED', t(locale, 'deploy.error.moduleReportFailed', {
        deployId: marker.deploy_id, environment: marker.environment ?? '-', path: rel, reason: (error as Error).message,
      }), 'deploy-done', {
        details: { deploy_id: marker.deploy_id, environment: marker.environment, deployed: true, ledger_written: ledgerWritten, marker_path: markerRelativePath, module_report_path: rel },
      });
    }
  }
  const checkedTasks = { checked: completion.deployTasksChecked, total: completion.deployTasksTotal };
  const clearedSmokeMarkers = completion.clearedSmokeMarkers;
  // S30·#1：cmd-gate verify 通过后磁盘无 VERIFY_PASS，必须把 cmdEval 回灌 detect，否则会误判停在 ready-to-verify
  //（→ 错误地把需 smoke 的提案报成可归档）。marker verify 时 cmdEval 为空、行为不变。
  const nextStep = normalizeNextStep(detectProposalStepViaFlow(active.proposalDir, moduleDefaults, verifyResult?.cmdEval));

  const data: DeployDoneData = {
    slug: active.slug,
    environment: target.environment,
    marker_path: markerRelativePath,
    deployment_report_path: DEPLOYMENT_REPORT_PATH,
    deploy_tasks_checked: checkedTasks.checked,
    deploy_tasks_total: checkedTasks.total,
    cleared_smoke_markers: clearedSmokeMarkers,
    next_step: nextStep,
  };
  if (target.registryPresent && target.environment !== null) {
    data.deployment = {
      deploy_id: marker.deploy_id,
      environment: target.environment,
      ref: marker.ref,
      ref_source: marker.ref_source,
      observed_head: observed.head,
      ledger_written: ledgerWritten,
      // external-env-definition（§17.7，code-r1 F5）：与写入账本的来源字段相同；来源为仓库时不出现
      ...target.source,
    };
  }

  if (format === 'json') {
    console.log(JSON.stringify(makeEnvelope('deploy-done', data)));
    return;
  }

  console.log(`\n${t(locale, 'deployDone.title')}\n`);
  console.log(`  ${t(locale, 'deployDone.proposal', { slug: data.slug })}`);
  if (data.environment) console.log(`  ${t(locale, 'deployDone.environment', { environment: data.environment })}`);
  if (data.deployment) {
    console.log(`  ${data.deployment.ref
      ? t(locale, 'deployDone.ref', { ref: data.deployment.ref })
      : t(locale, 'deployDone.refUnknown')}`);
  }
  console.log(`  ${t(locale, 'deployDone.marker', { path: data.marker_path })}`);
  console.log(`  ${t(locale, 'deployDone.deployTasks', {
    checked: String(data.deploy_tasks_checked),
    total: String(data.deploy_tasks_total),
  })}`);
  console.log(`  ${t(locale, 'deployDone.clearedSmokeMarkers', {
    markers: data.cleared_smoke_markers.length > 0 ? data.cleared_smoke_markers.join(', ') : '-',
  })}`);
  const nextCommand = data.next_step === 'ready-to-smoke'
    ? `openlogos smoke${data.environment ? ` --env ${data.environment}` : ''}`
    : `openlogos archive ${data.slug}`;
  console.log(`\n${t(locale, data.next_step === 'ready-to-smoke' ? 'deployDone.nextSmoke' : 'deployDone.nextArchive', {
    command: nextCommand,
  })}\n`);
}
