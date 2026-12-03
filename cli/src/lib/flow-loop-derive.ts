/**
 * flow-loop-derive — M2 切片 2：implement(code/verify) loop 真迭代派生。
 *
 * A 被动派生：OpenLogos 不自驱动跑测试，只读 `LOOP_ITERS` 账本 + resolved flow 派生
 * `loop_state{iteration/converged/escalated}`。仅当 resolved 有激活的 loop（max_iters>1）
 * 且非「initial 多模块」时产出；否则 null（builtin/未激活项目逐字节不变 → golden 零漂移）。
 * 见 spec/flow-spec.md §6/§12.2、spec/cli-json-output.md §3.9/§13。
 */
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { loadFlow, findActivatedLoop, type Flow } from './flow.js';
import { isCodeRequiredForProposal, deriveProposalFacts, readSlicesApprovedAt } from './proposal-lifecycle.js';
import type { ModuleInfo } from '../commands/status.js';
import { deriveSliceVerificationState } from './test-slice-manifest.js';
import { VERIFY_PASS_MARKER } from './proposal-markers.js';
import { readProposalRunRecord } from './verification-history.js';

/** verify 写入的失败标记文件名（与 lifecycle-gate 的 VERIFY_FAIL_MARKER 同值；此处不引入以免加深模块依赖）。 */
const VERIFY_FAIL_MARKER = 'VERIFY_FAIL';

/**
 * verify-precheck-not-loop-iter（功能规格 §2.117.3）：活跃提案的 Gate FAIL 原因属于以下几种时不计入修复迭代——
 * 环境预检拒绝与用例分层错误要靠准备环境、声明要求或改标用例解决，修复 Agent 改代码消除不了。
 */
export const LOOP_EXEMPT_REASONS: ReadonlySet<string> = new Set([
  'verify_requirements_invalid', 'acceptance_requirement_undeclared', 'verify_env_not_ready', 'case_tier_mismatch',
  // layered-decl-fail-and-flow-timeline（§2.120.4）：提案起点不可用不是代码问题，不计入修复迭代
  'layered_base_ref_unavailable',
]);

/**
 * verify-precheck-not-loop-iter（§2.117.7）：切片 final 路径的正式 final 结果。
 * ① 有 VERIFY_PASS → pass；② 否则 VERIFY_FAIL 的内容是一个 run_id，且两处历史中有该次本提案免计次记录、
 * formal_final_before 为 pass / fail → 取该值；③ 否则 fail。证据只绑定到撤销通过资格的那一次运行：
 * 之后的真实 FAIL 写空 VERIFY_FAIL、PASS 删除它，分支同步与 merge --amend 一并清除两个标记。
 */
export function formalFinalResult(root: string, proposalDir: string): 'pass' | 'fail' {
  // code-r1 F4：不先查后读——直接读失败标记；读取时标记已消失（并发的 PASS 验收或分支同步删除）则按此刻的
  // 标记状态重新判定一次；其他 I/O 错误（如不可读）向上抛出，由调用方保守处理（状态读取判 fail、verify 写 null）。
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (existsSync(join(proposalDir, VERIFY_PASS_MARKER))) return 'pass';
    let runId: string;
    try {
      runId = readFileSync(join(proposalDir, VERIFY_FAIL_MARKER), 'utf-8').trim();
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw e;
    }
    if (!runId) return 'fail';
    const record = readProposalRunRecord(root, basename(proposalDir), runId);
    if (!record || record.gate.result !== 'FAIL' || !LOOP_EXEMPT_REASONS.has(record.gate.reason ?? '')) return 'fail';
    return record.formal_final_before === 'pass' || record.formal_final_before === 'fail' ? record.formal_final_before : 'fail';
  }
  return existsSync(join(proposalDir, VERIFY_PASS_MARKER)) ? 'pass' : 'fail';
}

/** 状态读取用：取证遇到无法读取的标记时保守判 fail，不让整个状态查询抛错（code-r1 F4）。 */
function formalFinalResultForStatus(root: string, proposalDir: string): 'pass' | 'fail' {
  try { return formalFinalResult(root, proposalDir); } catch { return 'fail'; }
}

export interface LoopState {
  subflow_id: string;
  until: string;
  max_iters: number;
  iteration: number;
  converged: boolean;
  escalated: boolean;
  // contract-self-description 切片1（C2）：implement 进入时刻（ISO 8601，审计用），读自结构化
  // SLICES_APPROVED marker 的 approved_at；旧格式空 marker → 省略该字段（兼容）。
  activated_at?: string;
  // S29：仅当 overlay set-loop 显式写了 exhausted_gate 时才出现；未写则省略（消费方按 false 处理）→ 保 S27 激活-loop 零漂移
  exhausted_skippable?: boolean;
}

export interface LoopIterRow {
  iter?: number;
  node?: string;
  result?: 'pass' | 'fail';
  module?: string;
  timestamp?: string;
  slice?: string; // change-flow-redesign：切片循环（until=code_slices_green）激活时记录本轮尝试的切片
  verify_mode?: 'slice-checkpoint' | 'final';
  attempted_slice_id?: string | null;
}

/** 账本路径：launched = 提案目录、initial = logos/resources/verify/。 */
export function loopLedgerPath(root: string, proposalDir: string | null): string {
  return proposalDir
    ? join(proposalDir, 'LOOP_ITERS')
    : join(root, 'logos', 'resources', 'verify', 'LOOP_ITERS');
}

/** 读账本并按 module 过滤（顺序保留；坏行跳过）。 */
export function readLoopIters(path: string, moduleId: string): LoopIterRow[] {
  if (!existsSync(path)) return [];
  const rows: LoopIterRow[] = [];
  for (const line of readFileSync(path, 'utf-8').split('\n')) {
    const s = line.trim();
    if (!s) continue;
    try {
      const r = JSON.parse(s) as LoopIterRow;
      if ((r.module ?? 'core') === moduleId) rows.push(r);
    } catch { /* 坏行跳过 */ }
  }
  return rows;
}

/**
 * 派生 loop_state。无激活 loop / initial 多模块 → null（不新增字段，golden 零漂移）。
 * @param flow 可传入已 resolved 的 flow 复用；缺省自行 loadFlow(resolved)。
 */
export function deriveLoopState(
  root: string,
  mod: ModuleInfo,
  proposalDir: string | null,
  isMultiModule: boolean = false,
  flow?: Flow,
): LoopState | null {
  const resolved = flow ?? loadFlow(root, { lifecycle: mod.lifecycle, resolved: true }).flow;
  const act = findActivatedLoop(resolved);
  if (!act) return null;
  // R7：initial 多模块无法把项目级单次 verify 归属到某模块 → 不激活
  if (mod.lifecycle === 'initial' && isMultiModule) return null;
  // launched 无活跃提案 → 无提案目录账本，绝不 fallback 读 initial 账本（“launch 后不读 initial 账本”）
  if (mod.lifecycle === 'launched' && !proposalDir) return null;

  // contract-self-description 切片1（C2）：launched 提案的 loop_state 挂出收紧为 implement 进入判据——
  // code_required ∧ spec_complete ∧ slices_planned ∧ slices_approved（与 active_change.facts 同一份计算，
  // spec/flow-spec.md §12.2）。四条缺一即省略字段：writing/spec 阶段与 ready-to-implement 驻留态不挂、
  // docs-only（code_required=false）永不挂。initial（overlay set-loop 显式激活、无提案生命周期）保持
  // 既有结构性激活语义不变。
  let activatedAt: string | null = null;
  if (mod.lifecycle === 'launched' && proposalDir) {
    const facts = deriveProposalFacts(proposalDir);
    if (!(facts.code_required && facts.spec_complete && facts.slices_planned && facts.slices_approved)) {
      return null;
    }
    activatedAt = readSlicesApprovedAt(proposalDir);
  }

  const rows = readLoopIters(loopLedgerPath(root, proposalDir), mod.id);
  const iteration = rows.length;
  const testsGreen = iteration > 0 && rows[rows.length - 1].result === 'pass';
  // change-flow-redesign 切片4：until==code_slices_green 时收敛 = section_complete:code ∧ tests_green。
  // 空 [code]（无 section 或 total==0）→ 退化为纯 tests_green（converged 仅看末行 pass），绝不死锁。
  // until==tests_green 行为完全不变。
  // verify-precheck-not-loop-iter（§2.117.5）：活跃提案的收敛与升级分开判定——免计次的 Gate FAIL 不写账本，
  // 以账本末行判绿的路径另须无 VERIFY_FAIL 才能出环（不被旧 PASS 放行），升级只看正式结果（不因本次停因误判耗尽）。
  // initial 项目保持既有公式（formal 与 exit 合一）。
  const activeProposal = mod.lifecycle === 'launched' && proposalDir !== null;
  const exitEligibleByLedger = !(activeProposal && existsSync(join(proposalDir!, VERIFY_FAIL_MARKER)));
  let formalConverged = testsGreen;
  let exitEligible = exitEligibleByLedger;
  if (act.until === 'code_slices_green' && proposalDir) {
    const code = readCodeSection(proposalDir);
    const hasCodeSlices = code.total > 0;
    const codeRequired = isCodeRequiredForProposal(proposalDir);
    const sliceVerification = deriveSliceVerificationState(root, proposalDir, { module: mod.id });
    if (hasCodeSlices && sliceVerification) {
      // 切片 final 路径（§2.117.5、§2.117.7）：正式收敛读 formal_final_result（VERIFY_PASS 或被免计次 FAIL 撤销前的结果）；
      // 出环要求有 VERIFY_PASS 且无 VERIFY_FAIL（中断留下两个标记时不出环）。initial 无提案目录、不进入本分支。
      const finalGreen = activeProposal
        ? formalFinalResultForStatus(root, proposalDir) === 'pass'
        : existsSync(join(proposalDir, VERIFY_PASS_MARKER));
      formalConverged = finalGreen
        && sliceVerification.manifest_status === 'valid'
        && sliceVerification.verify_mode === 'final'
        && code.done === code.total;
      exitEligible = !activeProposal || (existsSync(join(proposalDir, VERIFY_PASS_MARKER)) && !existsSync(join(proposalDir, VERIFY_FAIL_MARKER)));
    } else {
      formalConverged = hasCodeSlices
        ? testsGreen && code.done === code.total // legacy 多切片无 manifest 的兼容路径
        : (!codeRequired && testsGreen);          // 空 [code] 仅在无需代码时退化为 tests_green
    }
  }
  const converged = formalConverged && exitEligible;
  const escalated = iteration >= act.max_iters && !formalConverged;
  const state: LoopState = { subflow_id: act.subflow_id, until: act.until, max_iters: act.max_iters, iteration, converged, escalated };
  // activated_at 在 exhausted_skippable 之前挂出（spec/cli-json-output.md §3.9 字段表序）；旧空 marker → 省略
  if (activatedAt) state.activated_at = activatedAt;
  // S29：仅当 resolved loop 显式带 exhausted_gate（来自 overlay set-loop）时才输出 exhausted_skippable；
  // 未写则省略该键 → 既有 S27 激活-loop 的 loop_state JSON 不新增字段（真零漂移）。
  const eg = resolved.subflows.find(s => s.id === act.subflow_id)?.loop?.exhausted_gate;
  if (eg != null) state.exhausted_skippable = eg.skippable ?? false;
  return state;
}

/**
 * 读提案 tasks.md 的 [code] section，判 section_complete（legacy 语义）：
 * 无 [code] section 或 total==0 → 视为完成（退化路径，由调用方决定如何退化）；
 * total>0 时 done===total 才完成。done 采用 S31 父切片完成规则：
 * 父切片 checkbox 已勾选，且其下所有缩进子任务 checkbox 均已勾选。
 */
function readCodeSection(proposalDir: string): { total: number; done: number } {
  const tasksPath = join(proposalDir, 'tasks.md');
  if (!existsSync(tasksPath)) return { total: 0, done: 0 };
  const state = deriveSliceState(proposalDir, readFileSync(tasksPath, 'utf-8'));
  return { total: state.total, done: state.done };
}

/** 代码切片循环状态（spec/cli-json-output.md §3.10(2)）。仅切片循环激活时由调用方输出。 */
export interface SliceChild {
  text: string;
  checked: boolean;
}

export interface SliceState {
  total: number;
  done: number;
  current?: string;
  current_children?: SliceChild[];
  current_unchecked_children?: string[];
  remaining: number;
}

interface CodeSlice {
  text: string;
  checked: boolean;
  children: SliceChild[];
}

function extractCodeSlices(content: string): CodeSlice[] {
  const slices: CodeSlice[] = [];
  const lines = content.split(/\r?\n/);
  const sectionPattern = /^## \[([a-z][a-z0-9-]*)\]/i;
  let inCode = false;
  let current: CodeSlice | null = null;

  for (const line of lines) {
    const sectionMatch = line.match(sectionPattern);
    if (sectionMatch) {
      inCode = sectionMatch[1].toLowerCase() === 'code';
      current = null;
      continue;
    }
    if (!inCode) continue;

    const parentMatch = line.match(/^- \[([ x])\]\s+(.+)$/i);
    if (parentMatch) {
      current = {
        checked: parentMatch[1].toLowerCase() === 'x',
        text: parentMatch[2].trim(),
        children: [],
      };
      slices.push(current);
      continue;
    }

    const childMatch = line.match(/^\s+- \[([ x])\]\s+(.+)$/i);
    if (childMatch && current) {
      current.children.push({
        checked: childMatch[1].toLowerCase() === 'x',
        text: childMatch[2].trim(),
      });
    }
  }

  return slices;
}

function isSliceDone(slice: CodeSlice): boolean {
  return slice.checked && slice.children.every(child => child.checked);
}

/**
 * 派生切片状态：读提案 tasks.md 的 [code] section。
 * - total = 顶层父切片数（缩进 checkbox 不计入）
 * - done  = 已完成父切片数（父切片勾选且其下缩进 checkbox 全勾）
 * - current = 第一个未完成父切片标题文本（全完成时省略）
 * - remaining = total - done
 * 仅在切片循环激活（until=code_slices_green）时由调用方调用并挂载。
 */
export function deriveSliceState(proposalDir: string, tasksContent?: string): SliceState {
  let content = tasksContent;
  if (content === undefined) {
    const tasksPath = join(proposalDir, 'tasks.md');
    content = existsSync(tasksPath) ? readFileSync(tasksPath, 'utf-8') : '';
  }
  const slices = extractCodeSlices(content);
  const total = slices.length;
  const done = slices.filter(isSliceDone).length;
  const currentSlice = slices.find(slice => !isSliceDone(slice));
  const currentUncheckedChildren = currentSlice?.children.filter(child => !child.checked).map(child => child.text);
  return {
    total,
    done,
    remaining: total - done,
    ...(currentSlice != null ? { current: currentSlice.text } : {}),
    ...(currentSlice && currentSlice.children.length > 0 ? { current_children: currentSlice.children } : {}),
    ...(currentUncheckedChildren && currentUncheckedChildren.length > 0 ? { current_unchecked_children: currentUncheckedChildren } : {}),
  };
}

/**
 * 切片循环激活时派生 slice_state，否则 null（与 deriveLoopState 同构的激活/归属门禁，保 golden）。
 * 激活条件：resolved 有激活 loop（max_iters>1）且 `until==='code_slices_green'`，
 * 且非「initial 多模块」、launched 必须有活跃提案目录。
 */
export function deriveSliceStateIfActive(
  root: string,
  mod: ModuleInfo,
  proposalDir: string | null,
  isMultiModule: boolean = false,
  flow?: Flow,
): SliceState | null {
  const resolved = flow ?? loadFlow(root, { lifecycle: mod.lifecycle, resolved: true }).flow;
  const act = findActivatedLoop(resolved);
  if (!act || act.until !== 'code_slices_green') return null;
  // 与 deriveLoopState 同构的归属门禁
  if (mod.lifecycle === 'initial' && isMultiModule) return null;
  if (mod.lifecycle === 'launched' && !proposalDir) return null;
  // 切片状态读提案目录 tasks.md 的 [code]；initial（无提案目录）→ 读项目级无意义，省略
  if (!proposalDir) return null;
  return deriveSliceState(proposalDir);
}

/** loop 退出 gate id（达上限 human gate）。 */
export function loopExhaustedGateId(subflowId: string): string {
  return `gate:${subflowId}:loop-exhausted`;
}

/**
 * loop 是否进入「阻塞 / 续迭代」语义：已激活、未收敛、**至少跑过一轮**（iteration≥1）、
 * 且**前沿已到 verify**。否则（iteration=0 / 前沿在 implement 之前）保持正常流程，
 * 不得抢占 ready-to-merge 等前序停顿点（仅约束 implement/verify 出环）。
 */
export function isLoopBlocking(loopState: LoopState | null | undefined, atVerifyFrontier: boolean): boolean {
  return Boolean(loopState && !loopState.converged && loopState.iteration >= 1 && atVerifyFrontier);
}
