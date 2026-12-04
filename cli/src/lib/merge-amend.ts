/**
 * 已合并提案的增量修正（功能规格 §2.69.4，merge-amend-merged-change）。
 *
 * 同一条 `openlogos merge <slug>` 在 `SPEC_MERGED` 已在场时：delta 摘要未变 → 幂等 `already-merged`；
 * 有变化 → 从合并基线重新合成全部目标、整体重算 `test_change_set`、一次原子落盘、改写 `SPEC_MERGED`，
 * 并使依赖旧规格的验收 / 交付事实失效。
 *
 * 复用而不另写：目标集派生（`planDirectTargets`）、单目标合成（`composeTargetBytes`）、落盘阶段
 * （`applyPreparedInputs` → `applyBaselineClosureBatch`，原语零改动）、`buildTestChangeSet`。
 * 不调用 `resetCodeSection`，不触碰 `[code]`、`SLICES_APPROVED` 与切片清单。
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { acquireReadLockWithRetry, isSafeModuleId, releaseLock, runsRoot } from './baseline-seed-txn.js';
import { basename, join, relative } from 'node:path';
import type { ApplyDriftChanged, BaselineClosureApplyInput } from './baseline-apply.js';
import {
  applyPreparedInputs, composeTargetBytes, isTestTarget, markAmendContext, MergeDirectError, metadataBytes, moduleFromGuard,
  planDirectTargets, readMergeFailureStage, stampMergeFailureStage,
  type ApplyBatchFn, type PlannedTarget,
} from './merge-direct.js';
import {
  AMEND_INVALIDATED_MARKERS, captureAfter, captureBaselineTarget, caseChangesOf, changedPrototypeIdentities, collectPrototypeIdentities,
  computeDeltaDigest, gitBlobExists, MERGE_BASELINE_SCHEMA,
  readBaselineAfter, readBaselineBefore, readSpecMergedRecord, sha256Hex,
  type MergeAmendmentRecord, type MergeBaseline, type MergeBaselineTarget,
} from './merge-baseline.js';
import { hasSpecCompleteMarker, SPEC_MERGED_MARKER } from './proposal-markers.js';
import { buildTestChangeSet, forwardMergeTestChangeSets, type TestChangeSetV1 } from './test-change-set.js';
import { buildCommitRecord, type CommitRecord } from './merge-commit-paths.js';


/** `status` 投影与 merge 错误码一一对应的受阻原因（§2.69.4.6）。 */
export type AmendBlockedReason = 'baseline-missing' | 'baseline-unreadable' | 'drift' | 'create-withdraw' | 'prototype-changed';

export interface AmendPlan {
  record: Record<string, unknown>;
  baseline: MergeBaseline;
  amendments: MergeAmendmentRecord[];
  currentDigest: string;
  /** 重修 `P ∩ C`：合成起点为基线 before（首次 CREATE 为 null）。 */
  recomposed: Array<{ target: PlannedTarget; recorded: MergeBaselineTarget; beforeBytes: Buffer | null }>;
  /** 新增 `C − P`：合成起点为当前主文档（缺失即 CREATE）。 */
  added: Array<{ target: PlannedTarget; beforeBytes: Buffer | null }>;
  /** 撤回 `P − C`（仅首次 MODIFY）：写回基线 before。 */
  restored: Array<{ recorded: MergeBaselineTarget; beforeBytes: Buffer }>;
  /**
   * 可采用的漂移目标（merged-target-protection，§2.123.2）：当前字节已等于本次合成结果，不写入、
   * 计入修正记录的 `drift.adopted`，合并记录按当前字节登记。
   */
  adopted: Set<string>;
  /** `--restore-drift`：本次是否按 delta 写回不可采用的漂移（§2.123.3）。 */
  restoreDrift: boolean;
  /** 按 delta 写回的漂移目标与其补丁（§2.123.4）；键为目标路径。 */
  driftRestore: Map<string, DriftRestoreItem>;
  /** 摘要未变时的还原：写回合并后内容（§2.123.5）；此时 recomposed / added / restored 为空。 */
  restoreOnly: Array<{ recorded: MergeBaselineTarget; afterBytes: Buffer }>;
  /** 写回目标的预期前态（§2.123.6）：判定时读到的字节 sha256，缺失为 null。 */
  expected: Map<string, string | null>;
}

/** 一个按 delta 写回的漂移目标：补丁路径（项目根相对）与待写补丁字节（同名补丁已存在时为 null，直接复用）。 */
export interface DriftRestoreItem {
  path: string;
  patchPath: string;
  patchBytes: Buffer | null;
}

/** 漂移分类结果（§2.123.2）：两组路径均升序、互不相交，并集为全部漂移目标。 */
export interface DriftClassification {
  adoptable: string[];
  blocked: string[];
}

function currentBytesOf(root: string, path: string): Buffer | null {
  const abs = join(root, ...path.split('/'));
  try { return existsSync(abs) ? readFileSync(abs) : null; } catch { return null; }
}

/**
 * 合并目标的漂移分类（功能规格 §2.123.2）——merge 拒绝边界 ③ 与 `status` 的 `spec_amend` 投影共用，全程只读。
 *
 * 漂移 = 当前字节 sha256 ≠ `after_sha256`（文件缺失也算）。先看摘要是否变化，再决定读哪些字节：
 * - 摘要未变：不重新合成、不读基线 before，漂移一律不可采用；
 * - 摘要已变：以「基线 before（首次 MODIFY，读回并复核）或空前态（首次 CREATE）+ 当前 delta」重新合成，
 *   当前字节等于合成字节即可采用。当前 delta 已不涉及的首次 MODIFY 目标（撤回）合成结果即基线 before。
 *   before 不可读、合成失败或无法确定目标集时计为不可采用。
 */
export function classifyDrift(
  root: string, proposalDir: string, baseline: MergeBaseline, currentDigest: string,
  currentTargets?: PlannedTarget[] | null, snapshot?: Map<string, Buffer | null>,
): DriftClassification {
  // 评审 code-r1 F1：调用方给出快照时，分类、预期前态与补丁取同一次读取的字节
  const bytesOf = (path: string) => (snapshot && snapshot.has(path) ? snapshot.get(path)! : currentBytesOf(root, path));
  const drifted = baseline.targets.filter((t) => {
    const bytes = bytesOf(t.path);
    return !bytes || sha256Hex(bytes) !== t.after_sha256;
  });
  if (drifted.length === 0) return { adoptable: [], blocked: [] };
  if (currentDigest === baseline.delta_digest) return { adoptable: [], blocked: sortPaths(drifted.map(t => t.path)) };
  let plan: PlannedTarget[] | null = currentTargets ?? null;
  if (plan === null) {
    try { plan = planDirectTargets(root, proposalDir); } catch { plan = null; }
  }
  const byPath = new Map((plan ?? []).map(t => [t.targetPath, t]));
  const adoptable: string[] = [];
  const blocked: string[] = [];
  for (const t of drifted) {
    const current = bytesOf(t.path);
    let ok = false;
    if (current && plan) {
      const before = t.mode === 'MODIFY' && t.before ? readBaselineBefore(root, t.before) : null;
      const target = byPath.get(t.path);
      if (t.mode === 'MODIFY' && !before) ok = false;
      else if (target) {
        try {
          ok = composeTargetBytes(root, proposalDir, target, t.mode, before, true).afterBytes.equals(current);
        } catch { ok = false; }
      } else {
        ok = t.mode === 'MODIFY' && before !== null && before.equals(current);
      }
    }
    (ok ? adoptable : blocked).push(t.path);
  }
  return { adoptable: sortPaths(adoptable), blocked: sortPaths(blocked) };
}

export type MergedProposalCheck =
  | { kind: 'already-merged'; digest: string; record: Record<string, unknown> }
  | { kind: 'amend'; plan: AmendPlan };

function sortPaths(paths: string[]): string[] {
  return [...paths].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * 原型资产的变化判据（code-r1 F2）：当前原型 delta 身份集合与基线记录比较——删除、新增、修改都算变化。
 * 此前只枚举当前仍在的文件、再与已落盘同名资产比较，删除一份或整个原型目录都会漏过拒绝边界 ⑤。
 */
function changedPrototypes(proposalDir: string, baseline: MergeBaseline): string[] {
  return changedPrototypeIdentities(baseline.prototypes, collectPrototypeIdentities(proposalDir));
}

function amendError(code: ConstructorParameters<typeof MergeDirectError>[0], message: string, guidance: string): MergeDirectError {
  return new MergeDirectError(code, `${message}。${guidance}`);
}

function gitShow(root: string, spec: string): Buffer | null {
  try {
    const r = spawnSync('git', ['show', spec], { cwd: root, encoding: 'buffer', maxBuffer: 1024 * 1024 * 512 });
    return r.status === 0 && r.stdout ? r.stdout : null;
  } catch {
    return null;
  }
}

/**
 * 合并后内容（功能规格 §2.123.5），前一种来源可用即不再往下：
 * 1. `after.git_blob`，以 `after_sha256` 复核；
 * 2. 摘要未变时以合成器重建（首次 MODIFY 用可读且复核通过的基线 before，首次 CREATE 用空前态），命中 `after_sha256` 才采信；
 *    before 不可读时跳过本步；
 * 3. git 暂存区与 HEAD 中该路径哈希等于 `after_sha256` 的版本；
 * 4. 都不可用返回 null。
 */
export function mergedAfterContent(
  root: string, proposalDir: string, recorded: MergeBaselineTarget, digestUnchanged: boolean,
  currentTargets?: PlannedTarget[] | null,
): Buffer | null {
  const fromBlob = readBaselineAfter(root, recorded);
  if (fromBlob) return fromBlob;
  if (digestUnchanged) {
    let plan: PlannedTarget[] | null = currentTargets ?? null;
    if (plan === null) { try { plan = planDirectTargets(root, proposalDir); } catch { plan = null; } }
    const target = plan?.find(t => t.targetPath === recorded.path);
    const before = recorded.mode === 'MODIFY' && recorded.before ? readBaselineBefore(root, recorded.before) : null;
    if (target && (recorded.mode === 'CREATE' || before)) {
      try {
        const rebuilt = composeTargetBytes(root, proposalDir, target, recorded.mode, before, true).afterBytes;
        if (sha256Hex(rebuilt) === recorded.after_sha256) return rebuilt;
      } catch { /* 重建失败：继续下一种来源 */ }
    }
  }
  for (const spec of [`:${recorded.path}`, `HEAD:${recorded.path}`]) {
    const bytes = gitShow(root, spec);
    if (bytes && sha256Hex(bytes) === recorded.after_sha256) return bytes;
  }
  return null;
}

/** 能否无损表示为统一文本差异：合法 UTF-8、不含 NUL，且解码再编码逐字节相同（评审 code-r1 F3）。 */
function losslessText(bytes: Buffer): boolean {
  if (bytes.includes(0)) return false;
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); } catch { return false; }
  return Buffer.from(text, 'utf8').equals(bytes);
}

/** 快照补丁的说明行：首行之后即直接改动后的原字节（去掉首行即可逐字节取回）。 */
export const DRIFT_SNAPSHOT_HEADER = '# openlogos drift snapshot';

/**
 * 合并后内容到当前内容的统一差异（§2.123.4）。合并后内容不可得、任一侧不能无损表示为文本、git 不可用或
 * 给出二进制差异提示时，存说明行 + 当前内容原字节（评审 code-r1 F3：补丁必须能还原直接编辑的字节）。
 */
function driftPatchBytes(path: string, mergedAfter: Buffer | null, current: Buffer): Buffer {
  const snapshot = (why: string) => Buffer.concat([
    Buffer.from(`${DRIFT_SNAPSHOT_HEADER} (${why}): ${path}\n`, 'utf8'), current,
  ]);
  if (!mergedAfter) return snapshot('merged content unavailable');
  if (!losslessText(mergedAfter) || !losslessText(current)) return snapshot('not representable as a text diff');
  let dir: string | null = null;
  try {
    dir = mkdtempSync(join(tmpdir(), 'openlogos-drift-patch-'));
    writeFileSync(join(dir, 'merged'), mergedAfter);
    writeFileSync(join(dir, 'current'), current);
    const r = spawnSync('git', ['diff', '--no-index', '--no-color', '--no-ext-diff', '--', 'merged', 'current'],
      { cwd: dir, encoding: 'buffer', maxBuffer: 1024 * 1024 * 512 });
    if ((r.status !== 0 && r.status !== 1) || !r.stdout || r.stdout.length === 0) return snapshot('git diff unavailable');
    if (!losslessText(r.stdout) || /^Binary files .* differ$/m.test(r.stdout.toString('utf8'))) return snapshot('not representable as a text diff');
    const text = r.stdout.toString('utf8')
      .replace(/^diff --git a\/merged b\/current$/m, `diff --git a/${path} b/${path}`)
      .replace(/^--- a\/merged$/m, `--- a/${path}`)
      .replace(/^\+\+\+ b\/current$/m, `+++ b/${path}`);
    return Buffer.from(text, 'utf8');
  } catch {
    return snapshot('git diff unavailable');
  } finally {
    if (dir !== null) {
      for (const name of ['merged', 'current']) { try { unlinkSync(join(dir, name)); } catch { /* 已不存在 */ } }
      try { rmdirSync(dir); } catch { /* 清理失败不影响结果 */ }
    }
  }
}

/** 为不可采用的漂移目标准备补丁（§2.123.4）：路径按修正序号与当前内容摘要命名，同名已存在即复用、不覆盖。 */
function buildDriftRestore(
  root: string, proposalDir: string, baseline: MergeBaseline, amendments: MergeAmendmentRecord[], blocked: string[],
  digestUnchanged: boolean, currentTargets: PlannedTarget[] | null, snapshot: Map<string, Buffer | null>,
): Map<string, DriftRestoreItem> {
  const seq = amendments.length + 1;
  const proposalRel = relative(root, proposalDir).replace(/\\/g, '/');
  const out = new Map<string, DriftRestoreItem>();
  for (const path of blocked) {
    const recorded = baseline.targets.find(t => t.path === path)!;
    const current = snapshot.get(path) ?? Buffer.alloc(0);
    const patchPath = `${proposalRel}/reviews/drift/${seq}/${path}.${sha256Hex(current).slice(0, 12)}.patch`;
    const exists = existsSync(join(root, ...patchPath.split('/')));
    const mergedAfter = exists ? null : mergedAfterContent(root, proposalDir, recorded, digestUnchanged, currentTargets);
    out.set(path, { path, patchPath, patchBytes: exists ? null : driftPatchBytes(path, mergedAfter, current) });
  }
  return out;
}

function currentShaOf(root: string, path: string): string | null {
  const bytes = currentBytesOf(root, path);
  return bytes ? sha256Hex(bytes) : null;
}

/**
 * 已合并提案的只读判定（§2.69.4.3 第 1～4 步）：幂等 / 拒绝边界 / 增量修正计划。
 *
 * **零写入**：拒绝边界按 ① → ④ → ⑤ → ③ → ② 检查，命中即抛 `MERGE_AMEND_*`（准备阶段、档 A）。
 * 不读 git 历史，只按基线证据读回 blob。
 */
export function checkMergedProposal(
  root: string, proposalDir: string, opts: { restoreDrift?: boolean; afterClassify?: () => void } = {},
): MergedProposalCheck {
  // 修正路径的一切逃出者都带「本次是增量修正」事实（§2.84.3 增量修正路径的状态声明）。
  try { return checkMergedProposalInner(root, proposalDir, opts.restoreDrift === true, opts.afterClassify); } catch (error) { throw markAmendContext(error); }
}

/** 合并目标当前字节的一次性快照（评审 code-r1 F1）：分类、预期前态与补丁都取这一次读取。 */
function snapshotTargets(root: string, baseline: MergeBaseline): Map<string, Buffer | null> {
  return new Map(baseline.targets.map(t => [t.path, currentBytesOf(root, t.path)]));
}

function expectedFrom(snapshot: Map<string, Buffer | null>): Map<string, string | null> {
  return new Map([...snapshot].map(([path, bytes]) => [path, bytes ? sha256Hex(bytes) : null]));
}

/** `afterClassify` 仅测试接缝：分类之后、读取基线与制作补丁期间。 */
function checkMergedProposalInner(
  root: string, proposalDir: string, restoreDrift: boolean, afterClassify?: () => void,
): MergedProposalCheck {
  const { record, baseline, amendments } = readSpecMergedRecord(proposalDir);
  // ① 旧标记（含 legacy MERGED、非法 JSON）：无基线即无从判定，一律拒绝，不从 git 历史回推。
  if (!record || !baseline) {
    throw amendError('MERGE_AMEND_BASELINE_MISSING',
      '提案已完成规格阶段，但 SPEC_MERGED 没有合并基线记录（本版之前合并的旧标记或 legacy MERGED），无法判定 delta 是否已应用，也不从 git 历史回推合并前字节',
      '若 delta 未修改，无需重跑 merge；如需修正规格，请保持本提案现状并另立新提案承载修正');
  }
  const currentDigest = computeDeltaDigest(proposalDir);
  if (currentDigest === baseline.delta_digest) {
    if (!restoreDrift) return { kind: 'already-merged', digest: currentDigest, record };
    // --restore-drift 在摘要短路之前处理（§2.123.3）：摘要未变时漂移一律不可采用，写回合并后内容。
    const snapshot = snapshotTargets(root, baseline);
    const drift = classifyDrift(root, proposalDir, baseline, currentDigest, null, snapshot);
    if (drift.blocked.length === 0) return { kind: 'already-merged', digest: currentDigest, record };
    afterClassify?.();
    let planned: PlannedTarget[] | null = null;
    try { planned = planDirectTargets(root, proposalDir); } catch { planned = null; }
    const restoreOnly: AmendPlan['restoreOnly'] = [];
    const unavailable: string[] = [];
    for (const path of drift.blocked) {
      const recorded = baseline.targets.find(t => t.path === path)!;
      const afterBytes = mergedAfterContent(root, proposalDir, recorded, true, planned);
      if (afterBytes) restoreOnly.push({ recorded, afterBytes });
      else unavailable.push(path);
    }
    if (unavailable.length > 0) {
      throw amendError('MERGE_AMEND_BASELINE_UNREADABLE',
        `合并后内容不可得（after.git_blob、以未变 delta 重建、git 暂存区与 HEAD 四种来源都不可用）：${unavailable.join('、')}`,
        '无法还原这些目标；请人工核对后把需要的改动写进 delta，或另立新提案承载修正');
    }
    return {
      kind: 'amend',
      plan: {
        record, baseline, amendments, currentDigest, recomposed: [], added: [], restored: [], adopted: new Set(),
        restoreDrift: true, restoreOnly, expected: expectedFrom(snapshot),
        driftRestore: buildDriftRestore(root, proposalDir, baseline, amendments, drift.blocked, true, planned, snapshot),
      },
    };
  }

  const current = planDirectTargets(root, proposalDir);
  const currentByPath = new Map(current.map(t => [t.targetPath, t]));
  const recordedByPath = new Map(baseline.targets.map(t => [t.path, t]));

  // ④ 撤回首次 CREATE 的目标：恢复需删除文件与 resource_index 条目，超出落盘原语能力。
  const withdrawnCreate = baseline.targets.filter(t => !currentByPath.has(t.path) && t.mode === 'CREATE').map(t => t.path);
  if (withdrawnCreate.length > 0) {
    throw amendError('MERGE_AMEND_CREATE_WITHDRAW',
      `当前 delta 不再涉及首次以 CREATE 新建的目标：${withdrawnCreate.join('、')}——恢复需删除文件与其 resource_index 条目，超出落盘原语能力`,
      '恢复本提案对应 delta 以通过修正，或另立新提案删除该文件及其 resource_index 条目');
  }
  // ⑤ 原型资产变化：原型落盘走 commitVerifiedPrototypes 与 provenance 校验，不在增量修正能力内。
  const prototypes = changedPrototypes(proposalDir, baseline);
  if (prototypes.length > 0) {
    throw amendError('MERGE_AMEND_PROTOTYPE_UNSUPPORTED',
      `原型资产相对上次合并有变化：${prototypes.join('、')}`,
      '原型落盘走 commitVerifiedPrototypes 与 provenance 校验，请另立新提案');
  }
  // ③ 主文档漂移（merged-target-protection §2.123.2）：只有不可采用的漂移拒绝；
  // 当前字节已等于本次合成结果的目标自动采用，不写入。
  const snapshot = snapshotTargets(root, baseline);
  const drift = classifyDrift(root, proposalDir, baseline, currentDigest, current, snapshot);
  afterClassify?.();
  if (drift.blocked.length > 0 && !restoreDrift) {
    const slug = basename(proposalDir);
    throw amendError('MERGE_AMEND_DRIFT',
      `上次合并后主文档已被直接修改，且与当前 delta 的合并结果不同：${drift.blocked.join('、')}`,
      `不做三方合并；请把改动搬进本提案 deltas/ 下对应的 delta 并还原主文档，或执行 openlogos merge ${slug} --restore-drift 先把直接改动存为补丁、再按 delta 写回`);
  }
  // ② 基线读回：首次 MODIFY 目标按 blob id 读回并以 sha256 复核。
  const beforeOf = new Map<string, Buffer>();
  const unreadable: string[] = [];
  for (const t of baseline.targets) {
    if (t.mode !== 'MODIFY' || !t.before) continue;
    const bytes = readBaselineBefore(root, t.before);
    if (bytes) beforeOf.set(t.path, bytes);
    else unreadable.push(`${t.path}（${t.before.git_blob === null ? 'git_blob 为 null' : `blob ${t.before.git_blob} 不可读或 sha256 不匹配`}）`);
  }
  if (unreadable.length > 0) {
    throw amendError('MERGE_AMEND_BASELINE_UNREADABLE',
      `合并基线不可读或不匹配：${unreadable.join('、')}`,
      '请另立新提案承载修正');
  }

  const plan: AmendPlan = {
    record, baseline, amendments, currentDigest, recomposed: [], added: [], restored: [], adopted: new Set(drift.adoptable),
    restoreDrift, restoreOnly: [], expected: expectedFrom(snapshot),
    driftRestore: restoreDrift && drift.blocked.length > 0
      ? buildDriftRestore(root, proposalDir, baseline, amendments, drift.blocked, false, current, snapshot) : new Map(),
  };
  for (const target of current) {
    const recorded = recordedByPath.get(target.targetPath);
    if (recorded) {
      plan.recomposed.push({ target, recorded, beforeBytes: recorded.mode === 'MODIFY' ? beforeOf.get(recorded.path)! : null });
    } else {
      const abs = join(root, ...target.targetPath.split('/'));
      const beforeBytes = target.mode === 'MODIFY' ? readFileSync(abs) : null;
      plan.added.push({ target, beforeBytes });
      plan.expected.set(target.targetPath, beforeBytes ? sha256Hex(beforeBytes) : null);
    }
  }
  for (const recorded of baseline.targets) {
    if (!currentByPath.has(recorded.path)) plan.restored.push({ recorded, beforeBytes: beforeOf.get(recorded.path)! });
  }
  return { kind: 'amend', plan };
}

export interface AmendResult {
  slug: string;
  result: 'amended' | 'drift-restored';
  delta_digest: string;
  target_count: number;
  targets: string[];
  spec_merged_path: string;
  test_change_set: TestChangeSetV1;
  invalidated_markers: string[];
  /** 仅 `amended` 时非 null（`spec/cli-json-output.md` merge 合同）。 */
  amend: { targets_recomposed: string[]; targets_added: string[]; targets_restored: string[] } | null;
  /** merged-target-protection（§2.123.3）：自动采用（不写入、不计入 `targets`）/ 按 delta 写回的漂移目标与补丁路径。 */
  drift: { adopted: string[]; restored: string[]; patches: string[] };
  /** 规格提交清单（bundle-assets-and-decision-sync，§2.127.2）：本次写入的目标、自动采用的漂移目标与实际变化的项目元数据。 */
  commit_paths: string[];
}

/** 仅测试注入：落盘原语、标记删除与恢复写入的故障点。生产恒为真实实现。 */
export interface AmendDeps {
  apply?: ApplyBatchFn;
  removeMarker?: (abs: string) => void;
  restoreMarker?: (abs: string, bytes: Buffer) => void;
  /** 仅测试接缝（§2.123.6）：清除标记前的预检之前（即补丁已制作、落盘准备之前）。 */
  beforePrecheck?: () => void;
  /** 仅测试接缝：落盘原语每写完（或跳过空操作）一个目标之后。 */
  afterWrite?: (targetPath: string) => void;
  /** 仅测试接缝：全部写入之后、发布 SPEC_MERGED 之前的只读复核之前。 */
  beforePublish?: () => void;
  /** 仅测试接缝：落盘原语准备私有备份、复制目标之前。 */
  beforeStage?: (targetPath: string) => void;
}

/** `MERGE_AMEND_DRIFT_CHANGED` 的结构化结果（`spec/cli-json-output.md`，§2.123.6）。 */
export interface DriftChangedData {
  stage: 'before-write' | 'partial-commit';
  changed_targets: string[];
  markers_touched: boolean;
  invalidated_markers: string[];
  rolled_back?: string[];
  unchanged_external?: string[];
  unconfirmed?: string[];
  /** 评审 code-r1 F2：无法确认回滚的目标的写入前字节（调用前的直接编辑）另存位置。 */
  rescued?: Array<{ target: string; path: string }>;
}

const DRIFT_CHANGED_DATA = Symbol.for('openlogos.mergeDriftChangedData');

/** 读取错误对象上的 `MERGE_AMEND_DRIFT_CHANGED` 结构化结果（命令层写入 error.data）。 */
export function readDriftChangedData(error: unknown): DriftChangedData | null {
  if (error === null || typeof error !== 'object') return null;
  const data = (error as Record<symbol, unknown>)[DRIFT_CHANGED_DATA];
  return data && typeof data === 'object' ? data as DriftChangedData : null;
}

function attachDriftChangedData<T>(error: T, data: DriftChangedData): T {
  if (error !== null && typeof error === 'object') {
    try { Object.defineProperty(error, DRIFT_CHANGED_DATA, { value: data, enumerable: false, configurable: true }); } catch { /* 冻结对象 */ }
  }
  return error;
}

/**
 * 执行增量修正（§2.69.4.3 第 5～9 步）。调用前须已通过 `checkMergedProposal` 与准入。
 *
 * 顺序「先清后写」：全部合成与测试变更集成功之后才清除验收标记，然后原子落盘。
 * **恢复的唯一条件是「已确认旧规格」**：标记清除阶段自身失败（尚未写规格），或落盘原语返回
 * `rolled_back === true`（阶段戳 `apply-rolled-back`）。其余失败（档 C）保持标记缺失——
 * 原语 `ok:false` 不等于已回滚（delta r1 F1）。
 */
export function executeAmend(root: string, proposalDir: string, slug: string, plan: AmendPlan, deps: AmendDeps = {}): AmendResult {
  // verify-precheck-not-loop-iter code-r2 F3：修正清除验收标记与免计次 verify 的「取证 → 写历史 → 发布标记」
  // 用同一把模块事务锁串行（与 branch sync 相同），整个修正过程持锁，使清单枚举与清除之间不会插入新的证据发布。
  // 取不到锁时零写入失败（prepare 档），稍后重试。
  const moduleId = moduleFromGuard(root, slug);
  const lockModule = isSafeModuleId(moduleId) ? moduleId : 'core';
  const runs = runsRoot(root);
  const runsExisted = existsSync(runs);
  let held = false;
  try { held = acquireReadLockWithRetry(root, lockModule); } catch { held = false; }
  if (!held) {
    if (!runsExisted) { try { rmdirSync(runs); } catch { /* 非空或已不存在 */ } }
    throw markAmendContext(stampMergeFailureStage(
      new Error(`模块 ${lockModule} 的事务锁被占用（验收、分支同步或基线操作进行中），增量修正未执行任何写入，请稍后重试`), 'prepare'));
  }
  try {
    return executeAmendInner(root, proposalDir, slug, plan, deps);
  } catch (error) {
    throw markAmendContext(error);
  } finally {
    try { releaseLock(root, lockModule); } catch { /* 已释放 */ }
    if (!runsExisted) { try { rmdirSync(runs); } catch { /* 非空或已不存在：只回收空目录 */ } }
  }
}

function executeAmendInner(root: string, proposalDir: string, slug: string, plan: AmendPlan, deps: AmendDeps): AmendResult {
  const inputs: BaselineClosureApplyInput[] = [];
  const tests: Array<{ targetPath: string; beforeBytes: Buffer | null; afterBytes: Buffer }> = [];
  const nextTargets: MergeBaselineTarget[] = [];
  const readonlyChecks: Array<{ targetPath: string; sha256: string }> = [];
  let testChangeSet: TestChangeSetV1;
  let markerBytes: Buffer;
  let commit: CommitRecord;
  const markerPath = relative(root, join(proposalDir, SPEC_MERGED_MARKER)).replace(/\\/g, '/');
  const presentMarkers = AMEND_INVALIDATED_MARKERS.filter(name => existsSync(join(proposalDir, name)));
  const restoreOnly = plan.restoreOnly.length > 0;
  // 按 delta 写回的漂移目标若已被删除，以 CREATE 写回（预期前态为不存在）
  const writeMode = (path: string): 'CREATE' | 'MODIFY' =>
    plan.driftRestore.has(path) && !existsSync(join(root, ...path.split('/'))) ? 'CREATE' : 'MODIFY';

  // —— 准备（零写入，除对象库的内容寻址 blob 外）：任何逃出者带 `prepare` 戳（档 A）——
  try {
    for (const item of plan.restoreOnly) {
      inputs.push({ kind: 'prepared', targetPath: item.recorded.path, mode: writeMode(item.recorded.path), bytes: item.afterBytes });
    }
    for (const item of plan.recomposed) {
      const composed = composeTargetBytes(root, proposalDir, item.target, item.recorded.mode, item.beforeBytes, true);
      // 可采用的漂移目标当前字节已等于合成结果：不写入（§2.123.3），提交前只读复核（§2.123.6 第 3 条），合并记录照常按该字节登记
      if (plan.adopted.has(item.target.targetPath)) {
        readonlyChecks.push({ targetPath: item.target.targetPath, sha256: sha256Hex(composed.afterBytes) });
      } else {
        inputs.push({ kind: 'prepared', targetPath: item.target.targetPath, mode: writeMode(item.target.targetPath), bytes: composed.afterBytes });
      }
      if (isTestTarget(item.target)) tests.push({ targetPath: item.target.targetPath, beforeBytes: item.beforeBytes, afterBytes: composed.afterBytes });
      // 修正后按基线 before → 本次 after 重算该文档的用例变化（评审 code-r2 F2）；算不出时去掉旧值
      const recorded = { ...item.recorded };
      delete recorded.case_changes;
      const caseChanges = caseChangesOf(item.target.targetPath, item.recorded.mode === 'MODIFY' ? item.beforeBytes : null, composed.afterBytes);
      delete recorded.after;
      nextTargets.push({
        ...recorded, after_sha256: sha256Hex(composed.afterBytes), after: captureAfter(root, composed.afterBytes),
        ...(caseChanges ? { case_changes: caseChanges } : {}),
      });
    }
    for (const item of plan.added) {
      const composed = composeTargetBytes(root, proposalDir, item.target, item.target.mode, item.beforeBytes, true);
      inputs.push({ kind: 'prepared', targetPath: item.target.targetPath, mode: item.target.mode, bytes: composed.afterBytes });
      if (isTestTarget(item.target)) tests.push({ targetPath: item.target.targetPath, beforeBytes: item.beforeBytes, afterBytes: composed.afterBytes });
      nextTargets.push(captureBaselineTarget(root, item.target.targetPath, item.target.mode, item.beforeBytes, composed.afterBytes));
    }
    for (const item of plan.restored) {
      if (plan.adopted.has(item.recorded.path)) {
        readonlyChecks.push({ targetPath: item.recorded.path, sha256: sha256Hex(item.beforeBytes) });
      } else {
        inputs.push({ kind: 'prepared', targetPath: item.recorded.path, mode: writeMode(item.recorded.path), bytes: item.beforeBytes });
      }
      if (item.recorded.path.startsWith('logos/resources/test/')) {
        tests.push({ targetPath: item.recorded.path, beforeBytes: item.beforeBytes, afterBytes: item.beforeBytes });
      }
    }
    if (!restoreOnly) {
      const metadata = metadataBytes(root, slug, plan.added.map(a => a.target));
      if (metadata) inputs.push({ kind: 'prepared', targetPath: 'logos/logos-project.yaml', mode: 'MODIFY', bytes: metadata });
    }
    // 补丁与规格同批写入（§2.123.4）：拒绝时零副作用；同名补丁已存在即复用、不覆盖
    for (const item of plan.driftRestore.values()) {
      if (item.patchBytes) inputs.push({ kind: 'prepared', targetPath: item.patchPath, mode: 'CREATE', bytes: item.patchBytes });
    }

    // 摘要未变的还原不改变规格内容：test_change_set 与合并基线原样保留（不为旧记录回填 after.git_blob）
    testChangeSet = restoreOnly
      ? plan.record.test_change_set as TestChangeSetV1
      : forwardMergeTestChangeSets(buildTestChangeSet({ change: slug, module: moduleFromGuard(root, slug), targets: tests }), []);

    // 规格提交清单（bundle-assets-and-decision-sync，§2.127.2）：本次写入的规格目标与项目元数据按写入字节、
    // 自动采用的漂移目标按复核字节取摘要；SPEC_MERGED 与补丁文件不计入
    const patchPaths = new Set([...plan.driftRestore.values()].map(i => i.patchPath));
    const commitDigests = new Map<string, string>();
    for (const input of inputs) {
      if (input.kind !== 'prepared' || patchPaths.has(input.targetPath)) continue;
      commitDigests.set(input.targetPath, sha256Hex(input.bytes));
    }
    for (const check of readonlyChecks) commitDigests.set(check.targetPath, check.sha256);
    commit = buildCommitRecord(commitDigests);

    const lists = amendLists(plan);
    const drift = driftOf(plan);
    const amendment: MergeAmendmentRecord = {
      amended_at: new Date().toISOString(),
      previous_delta_digest: plan.baseline.delta_digest,
      delta_digest: plan.currentDigest,
      ...lists,
      invalidated_markers: [...presentMarkers],
      ...(drift.adopted.length > 0 || drift.restored.length > 0 ? { drift } : {}),
      commit_paths: commit.commit_paths,
      commit_digests: commit.commit_digests,
    };
    const nextBaseline: MergeBaseline = restoreOnly ? plan.baseline : {
      schema: MERGE_BASELINE_SCHEMA,
      delta_digest: plan.currentDigest,
      // 走到此处说明拒绝边界 ⑤ 未命中，当前原型身份与记录一致，原样登记。
      prototypes: collectPrototypeIdentities(proposalDir),
      targets: nextTargets.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
    };
    markerBytes = Buffer.from(`${JSON.stringify({
      ...plan.record,
      test_change_set: testChangeSet,
      merge_baseline: nextBaseline,
      amendments: [...plan.amendments, amendment],
    }, null, 2)}\n`, 'utf8');
    inputs.push({ kind: 'prepared', targetPath: markerPath, mode: 'MODIFY', bytes: markerBytes });
  } catch (error) {
    throw stampMergeFailureStage(error, 'prepare');
  }

  // —— 预期前态（§2.123.6）：规格目标取判定时读到的字节；补丁预期不存在；其余（metadata、SPEC_MERGED）取此刻字节 ——
  const pre = new Map<string, string | null>();
  for (const input of inputs) {
    if (input.kind !== 'prepared') continue;
    const path = input.targetPath;
    if (plan.expected.has(path)) pre.set(path, plan.expected.get(path)!);
    else if (input.mode === 'CREATE') pre.set(path, null);
    else pre.set(path, currentShaOf(root, path));
  }

  // —— 第 6a 步：清除标记之前的只读预检；不符即零副作用拒绝（markers_touched: false）——
  deps.beforePrecheck?.();
  const precheckChanged = [
    ...[...pre].filter(([path, sha]) => currentShaOf(root, path) !== sha).map(([path]) => path),
    ...readonlyChecks.filter(c => currentShaOf(root, c.targetPath) !== c.sha256).map(c => c.targetPath),
  ].sort();
  if (precheckChanged.length > 0) {
    const err = new MergeDirectError('MERGE_AMEND_DRIFT_CHANGED',
      `目标在制作补丁 / 判定之后又被修改，未进入写入：${precheckChanged.join('、')}。请核对这些文件后重新执行 openlogos merge ${slug}`);
    throw attachDriftChangedData(err, {
      stage: 'before-write', changed_targets: precheckChanged, markers_touched: false, invalidated_markers: [],
    });
  }

  // —— 验收事实失效（先清后写）——
  const removeMarker = deps.removeMarker ?? ((abs: string) => unlinkSync(abs));
  const restoreMarker = deps.restoreMarker ?? ((abs: string, bytes: Buffer) => writeFileSync(abs, bytes));
  const backups = new Map<string, Buffer>();
  for (const name of presentMarkers) backups.set(name, readFileSync(join(proposalDir, name)));
  const removed: string[] = [];
  const restoreAll = (): string[] => {
    const failed: string[] = [];
    for (const name of removed) {
      try { restoreMarker(join(proposalDir, name), backups.get(name)!); } catch { failed.push(name); }
    }
    return failed;
  };
  try {
    for (const name of presentMarkers) {
      removeMarker(join(proposalDir, name));
      removed.push(name);
    }
  } catch (error) {
    // 规格尚未写入 ⇒ 已确认旧规格：恢复已清除的标记，按档 A 退出。
    const failed = restoreAll();
    const err = error instanceof Error ? error : new Error(String(error));
    err.message = `清除验收/交付标记失败（${err.message}），规格尚未写入；已清除的标记${failed.length > 0 ? `恢复失败：${failed.join('、')}，提案须重新 verify` : '已按备份恢复'}`;
    throw stampMergeFailureStage(err, 'prepare');
  }

  try {
    applyPreparedInputs(root, proposalDir, inputs, {}, deps.apply, {
      expect: {
        pre, readonly: readonlyChecks,
        ...(deps.beforePublish ? { beforeReadonly: deps.beforePublish } : {}),
        ...(deps.beforeStage ? { beforeStage: deps.beforeStage } : {}),
      },
      ...(deps.afterWrite ? { afterWrite: deps.afterWrite } : {}),
    });
  } catch (error) {
    const stage = readMergeFailureStage(error);
    const err = error instanceof Error ? error : new Error(String(error));
    let stillMissing: string[] = [...removed];
    if (removed.length > 0) {
      if (stage === 'apply-rolled-back') {
        const failed = restoreAll();
        stillMissing = failed;
        if (failed.length > 0) err.message += `；被清除的验收/交付标记恢复失败：${failed.join('、')}（规格已确认回到修正前字节），提案须重新 verify`;
        else err.message += `；被清除的验收/交付标记已按备份恢复：${removed.join('、')}`;
      } else {
        // 档 C：规格可能已是修正后字节或半新半旧——禁止恢复旧通过事实。
        err.message += `；被清除的验收/交付标记未恢复：${removed.join('、')}（规格状态不可确认，可能已是修正后字节），提案须重新 verify`;
      }
    }
    const dc = (error as { driftChanged?: ApplyDriftChanged } | null)?.driftChanged;
    if (dc) {
      // §2.69.4.3 第 9a 步：markers_touched 取实际删除计数；invalidated_markers 为实际清除且结束时仍缺失的标记
      attachDriftChangedData(err, {
        stage: dc.stage,
        changed_targets: dc.changed_targets,
        markers_touched: removed.length > 0,
        invalidated_markers: [...stillMissing].sort(),
        ...(dc.stage === 'partial-commit'
          ? { rolled_back: dc.rolled_back, unchanged_external: dc.unchanged_external, unconfirmed: dc.unconfirmed, rescued: dc.rescued } : {}),
      });
      if (dc.rescued.length > 0) {
        err.message += `；无法确认回滚的目标在写入前的内容（调用前的直接修改）已另存：${dc.rescued.map(r => `${r.target} → ${r.path}`).join('、')}`;
      }
    }
    throw err;
  }

  const drift = driftOf(plan);
  const restored = drift.restored.length > 0;
  const amend = amendLists(plan);
  const targets = restoreOnly
    ? sortPaths(plan.restoreOnly.map(r => r.recorded.path))
    : sortPaths([...amend.targets_recomposed, ...amend.targets_added, ...amend.targets_restored]);
  return {
    slug,
    result: restored ? 'drift-restored' : 'amended',
    delta_digest: plan.currentDigest,
    target_count: targets.length,
    targets,
    spec_merged_path: markerPath,
    test_change_set: testChangeSet,
    invalidated_markers: [...presentMarkers],
    amend: restored ? null : amend,
    drift,
    commit_paths: commit.commit_paths,
  };
}

/** 本次漂移处理（§2.123.3）：自动采用 / 按 delta 写回的目标与补丁路径（升序）。 */
function driftOf(plan: AmendPlan): { adopted: string[]; restored: string[]; patches: string[] } {
  return {
    adopted: sortPaths([...plan.adopted]),
    restored: sortPaths([...plan.driftRestore.keys()]),
    patches: sortPaths([...plan.driftRestore.values()].map(i => i.patchPath)),
  };
}

/** 本次实际写入的三类目标（采用的漂移目标不写入，不计入任何一类，§2.123.3）。 */
function amendLists(plan: AmendPlan): { targets_recomposed: string[]; targets_added: string[]; targets_restored: string[] } {
  const written = (path: string) => !plan.adopted.has(path);
  return {
    targets_recomposed: sortPaths(plan.recomposed.map(r => r.target.targetPath).filter(written)),
    targets_added: sortPaths(plan.added.map(a => a.target.targetPath)),
    targets_restored: sortPaths(plan.restored.map(r => r.recorded.path).filter(written)),
  };
}

/** `status` 的 `modules[].active_change.spec_amend` 只读投影（S11「已合并提案的增量修正只读投影」）。 */
export interface SpecAmendProjection {
  merged_delta_digest: string | null;
  current_delta_digest: string;
  /** 有修正待应用；无基线时为 null（不可判定，宿主不得当作 false）。 */
  pending: boolean | null;
  blocked_reason: AmendBlockedReason | null;
  amend_count: number;
  /** merged-target-protection（§2.123.7）：漂移且可采用 / 不可采用的合并目标（升序；无漂移或无基线为 []）。 */
  drift_adoptable: string[];
  drift_blocked: string[];
}

/**
 * 派生 `spec_amend` 投影：未完成规格阶段返回 null（不挂键）。
 *
 * **全程只读**：摘要与 merge 同一实现（`computeDeltaDigest`）；`pending === true` 时按 merge 同一顺序
 * ④ → ⑤ → ③ → ② 只读检查拒绝边界（① 无基线另行输出）。漂移分类与 merge 共用 `classifyDrift`
 * （③ 只看不可采用的漂移，§2.123.7），其余基线 blob 仅以 `git cat-file -e` 探测。
 * 不写文件、不写 git 对象、不改 `proposal_step` 派生。
 */
export function deriveSpecAmend(root: string, proposalDir: string): SpecAmendProjection | null {
  if (!hasSpecCompleteMarker(proposalDir)) return null;
  let current: string;
  try { current = computeDeltaDigest(proposalDir); } catch { return null; }
  const { record, baseline, amendments } = readSpecMergedRecord(proposalDir);
  if (!record || !baseline) {
    return {
      merged_delta_digest: null, current_delta_digest: current, pending: null, blocked_reason: 'baseline-missing', amend_count: 0,
      drift_adoptable: [], drift_blocked: [],
    };
  }
  const pending = current !== baseline.delta_digest;
  const drift = classifyDrift(root, proposalDir, baseline, current);
  return {
    merged_delta_digest: baseline.delta_digest,
    current_delta_digest: current,
    pending,
    blocked_reason: pending ? firstAmendBlocker(root, proposalDir, baseline, drift) : null,
    amend_count: amendments.length,
    drift_adoptable: drift.adoptable,
    drift_blocked: drift.blocked,
  };
}

/** 拒绝边界的只读判定（与 `checkMergedProposal` 同序：④ → ⑤ → ③ → ②），首个命中即返回。 */
function firstAmendBlocker(root: string, proposalDir: string, baseline: MergeBaseline, drift: DriftClassification): AmendBlockedReason | null {
  let currentPaths: Set<string> | null = null;
  try {
    currentPaths = new Set(planDirectTargets(root, proposalDir).map(t => t.targetPath));
  } catch {
    // delta 路径非法等由 change-lint / merge 的既有判据报出，不属本投影的受阻原因。
    currentPaths = null;
  }
  if (currentPaths && baseline.targets.some(t => t.mode === 'CREATE' && !currentPaths!.has(t.path))) return 'create-withdraw';
  if (changedPrototypes(proposalDir, baseline).length > 0) return 'prototype-changed';
  if (drift.blocked.length > 0) return 'drift';
  for (const t of baseline.targets) {
    if (t.mode !== 'MODIFY' || !t.before) continue;
    if (t.before.git_blob === null || !gitBlobExists(root, t.before.git_blob)) return 'baseline-unreadable';
  }
  return null;
}
