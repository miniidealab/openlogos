/**
 * 把分支合入当前分支（spec/branch-sync.md §12；来源变更 branch-integrate，场景 S44，Team openlogos #34 第 2 项）。
 *
 * 用于团队版本化发布的版本组装：在版本分支（HEAD，目标分支）上逐个合入已归档的提案分支（来源分支）。
 * 与 `branch sync` 方向相反，复用其前置检查、模块锁与恢复门、未入库文件占用检查、登记表三方合并、
 * 剩余冲突收集与中途失败回退；差异逐条见 §12：
 * - 处置清单按三方处置，冲突时以目标分支为准（§12.4）；
 * - 目标是来源的祖先即快进（§12.6 第 7 步）；
 * - 有剩余冲突且带 --abort-on-conflict 时，在清除标记之前中止（§12.7）；
 * - 结果字段按提案决策 C08：`commit` 与 `conflicts`（spec/cli-json-output.md「`openlogos branch integrate --format json`」）。
 * - 「引入的已归档提案」按 §12.2 的归档事件计算；发起合并之前做来源检查（§12.3），不满足即以
 *   BRANCH_SOURCE_NOT_INTEGRABLE 拒绝，零改动。
 */
import { existsSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { t, type Locale } from '../i18n.js';
import {
  acquireModuleLocks, assertProjectAndRepo, assertRepoReady, BASELINE_RUNS_PREFIX, BranchError, byString, CHANGES_REL, clearMarkers,
  computeReplaceList, conflictCategory, currentBranch, divergedBaselineRunFiles, git, isRegularMode, listMatches,
  planRegistry, refreshIndex, REGISTRY_REL, resolveCommit, stageBlob, treeBlobs, treeModes, unmergedPaths, untrackedCollisions,
  writeBlobBytes,
  type BranchSyncData, type BranchSyncStep, type ConflictReason, type GitResult, type RegistrySkipReason, type RegistryStatus,
  type ReplaceListItem,
} from './branch-sync.js';
import { releaseLock } from './baseline-seed-txn.js';
import { assertRenderedRegistry, renderMergedRegistry } from './registry-merge.js';
import { syncResourceIndex } from './sync-resource-index.js';

export type KeptAction = 'kept-target' | 'deleted';
export type IntegrateStep = BranchSyncStep | 'abort';

export interface BranchIntegrateOptions {
  /** `--expect-proposal` 的值（命令层已校验格式；此处去重升序后输出） */
  expected: string[];
  abortOnConflict: boolean;
}

export interface BranchIntegrateData {
  result: 'integrated' | 'up-to-date' | 'conflicts';
  aborted: boolean;
  source: { ref: string; commit: string };
  target: { branch: string | null; head_before: string };
  merge_base: string;
  /** integrated：合入后的新 HEAD；其余结果为 null */
  commit: string | null;
  fast_forward: boolean;
  expected_proposals: string[];
  introduced_proposals: string[];
  kept: Array<{ path: string; action: KeptAction }>;
  registry: BranchSyncData['registry'];
  conflicts: BranchSyncData['remaining_conflicts'];
  markers_cleared: BranchSyncData['invalidated_markers'];
  diagnostics: BranchSyncData['diagnostics'];
}

/** 测试注入点；生产路径不传。 */
export interface BranchIntegrateHooks {
  beforeAcquireLocks?: () => void;
  afterAcquireLocks?: () => void;
  /** 各处置步骤开始之前；抛错即模拟该步骤失败 */
  beforeStep?: (step: BranchSyncStep) => void;
  tamperRegistryText?: (text: string) => string;
  /** 发起合并成功之后、任何处置之前；抛错即模拟合并启动后的读取或处置失败（应走恢复路径） */
  afterMergeStarted?: () => void;
  /** 替身 git：对发起合并与中止恢复（`merge --abort` / `reset`）的调用返回结果；返回 undefined 时走真实 git */
  git?: (args: string[]) => GitResult | undefined;
}

/* ─────────────── 引入的已归档提案（§12.2） ─────────────── */

const ARCHIVE_REL = `${CHANGES_REL}/archive`;
const ARCHIVE_STAMP_RE = /^\d{8}-\d{4}-(.+)$/;

/** 归档目录名 → 提案名：形如 `YYYYMMDD-HHMM-<slug>` 时去掉前缀，否则为目录名本身。 */
export function proposalNameOfArchiveDir(dir: string): string {
  const m = ARCHIVE_STAMP_RE.exec(dir);
  return m ? m[1] : dir;
}

/** `logos/changes/archive/<dir>/…` 中的 `<dir>`；不在某个归档目录之内的路径为 null。 */
function archiveDirOf(rel: string): string | null {
  if (!rel.startsWith(`${ARCHIVE_REL}/`)) return null;
  const parts = rel.slice(ARCHIVE_REL.length + 1).split('/');
  return parts.length >= 2 && parts[0] !== '' ? parts[0] : null;
}

/**
 * 归档事件：给定修订范围内添加了归档目录中文件的提交，按提案名聚合（提交按 git log 输出顺序，最新在前）。
 * 必须遍历全部父支、不做历史简化（`--full-history`），并为合并提交输出合并差异（`--diff-merges=combined`）：
 * 前者防止在双亲合并处跳过侧支，后者防止漏掉首次随合并提交入库的归档文件（delta-r3 / delta-r4 F1）。
 */
export function archiveEvents(root: string, revisions: string[]): Map<string, string[]> {
  // -z：路径以 NUL 分隔、不加引号也不做 C 风格转义（含双引号等字符的合法提案名不会被漏掉，code-r1 F3）；
  // 提交边界以 \x01 前缀单独编码
  const r = git(root, [
    'log', '-z', '--full-history', '--diff-merges=combined', '--diff-filter=A', '--name-only',
    '--format=%x01%H', ...revisions, '--', `${ARCHIVE_REL}/`,
  ]);
  if (!r.ok) throw new Error(`git log (archive events): ${r.stderr}`);
  const out = new Map<string, string[]>();
  let commit: string | null = null;
  for (const raw of r.stdout.split('\0')) {
    const token = raw.startsWith('\n') ? raw.slice(1) : raw;
    if (token.startsWith('\x01')) { commit = token.slice(1); continue; }
    const dir = archiveDirOf(token);
    if (dir === null || commit === null) continue;
    const name = proposalNameOfArchiveDir(dir);
    const commits = out.get(name) ?? [];
    if (!commits.includes(commit)) commits.push(commit);
    out.set(name, commits);
  }
  return out;
}

export interface ArchiveAnalysis {
  /** 引入的已归档提案名（升序） */
  introduced: string[];
  /** `target..source` 中的归档事件（按提案名） */
  sourceEvents: Map<string, string[]>;
  /** 「目标已归档」的提案名 */
  targetArchived: Set<string>;
}

/**
 * §12.2：引入的已归档提案 = `target..source` 历史中有归档事件、且不属于「目标已归档」的提案。
 * 「目标已归档」：目标提交中存在该提案的已归档目录，或目标历史中（同一查询方式）有它的归档事件；
 * 目标事后清理了归档目录不影响这一判断。来源事后清理了归档目录的，归档事件仍在范围内，照样计入。
 */
export function analyzeArchives(root: string, target: string, source: string): ArchiveAnalysis {
  const targetArchived = new Set<string>();
  for (const path of treeBlobs(root, target).keys()) {
    const dir = archiveDirOf(path);
    if (dir !== null) targetArchived.add(proposalNameOfArchiveDir(dir));
  }
  for (const name of archiveEvents(root, [target]).keys()) targetArchived.add(name);
  const sourceEvents = archiveEvents(root, [`${target}..${source}`]);
  const introduced = [...sourceEvents.keys()].filter(name => !targetArchived.has(name)).sort(byString);
  return { introduced, sourceEvents, targetArchived };
}

/** 引入的已归档提案名（升序）；UT-S44-30 的纯计算入口。 */
export function computeIntroducedProposals(root: string, target: string, source: string): string[] {
  return analyzeArchives(root, target, source).introduced;
}

/* ─────────────── 来源检查（§12.3） ─────────────── */

export type NotIntegrableReason =
  'active-proposal' | 'no-archived-proposal' | 'unexpected-proposal' | 'missing-expected-proposal' | 'unverified-tail';

function notIntegrable(reason: NotIntegrableReason, extra: { proposals?: string[]; archive_point?: string; paths?: string[] } = {}): BranchError {
  const vars: Record<string, string> = {};
  if (extra.proposals) vars.proposals = extra.proposals.join(', ');
  if (extra.archive_point) vars.archive_point = extra.archive_point.slice(0, 8);
  if (extra.paths) {
    const shown = extra.paths.slice(0, 10).map(f => `  ${f}`);
    if (extra.paths.length > 10) shown.push(`  … (+${extra.paths.length - 10})`);
    vars.paths = shown.join('\n');
  }
  return new BranchError('BRANCH_SOURCE_NOT_INTEGRABLE', `branch.error.notIntegrable.${reason}`, vars, { reason, ...extra });
}

/** 提交中的未归档提案目录（`logos/changes/` 下除 `archive/` 以外、含被跟踪文件的一级子目录），升序。 */
function activeProposalDirs(tree: Map<string, string>): string[] {
  const dirs = new Set<string>();
  for (const path of tree.keys()) {
    if (!path.startsWith(`${CHANGES_REL}/`)) continue;
    const parts = path.slice(CHANGES_REL.length + 1).split('/');
    if (parts.length >= 2 && parts[0] !== 'archive' && parts[0] !== '') dirs.add(parts[0]);
  }
  return [...dirs].sort(byString);
}

/**
 * 归档点（§12.3 ④）：每个引入提案的归档提交是 `target..source` 中首次添加其归档文件的提交（拓扑上最早的一个；
 * 首次随合并提交入库时即该合并提交），所有归档提交中拓扑上最晚（最靠近来源）的一个为归档点。
 */
function archivePoint(root: string, target: string, source: string, events: Map<string, string[]>, introduced: string[]): string {
  const order = git(root, ['rev-list', '--topo-order', `${target}..${source}`]);
  if (!order.ok) throw new Error(`git rev-list: ${order.stderr}`);
  const rank = new Map(order.stdout.split('\n').filter(Boolean).map((c, i) => [c, i] as const)); // 0 = 最靠近来源
  let point: string | null = null;
  for (const name of introduced) {
    // 该提案的归档提交：rank 最大（拓扑上最早）
    const first = (events.get(name) ?? []).reduce<string | null>((acc, c) => (acc === null || (rank.get(c) ?? -1) > (rank.get(acc) ?? -1) ? c : acc), null);
    if (first !== null && (point === null || (rank.get(first) ?? Infinity) < (rank.get(point) ?? Infinity))) point = first;
  }
  if (point === null) throw new Error('archive point not found');
  return point;
}

/**
 * 来源检查（§12.3 ①～④），按顺序第一个不满足的即抛 BRANCH_SOURCE_NOT_INTEGRABLE；通过时返回引入的已归档提案。
 */
export function checkSource(root: string, target: string, source: string, expected: string[]): string[] {
  // ① 来源提交中的未归档提案目录
  const active = activeProposalDirs(treeBlobs(root, source));
  if (active.length > 0) throw notIntegrable('active-proposal', { proposals: active });
  // ② 没有引入任何已归档提案
  const { introduced, sourceEvents, targetArchived } = analyzeArchives(root, target, source);
  if (introduced.length === 0) throw notIntegrable('no-archived-proposal');
  // ③ 名单核对：先判多出，再判缺少（目标已归档计为已满足）
  if (expected.length > 0) {
    const unexpected = introduced.filter(name => !expected.includes(name));
    if (unexpected.length > 0) throw notIntegrable('unexpected-proposal', { proposals: unexpected });
    const missing = expected.filter(name => !targetArchived.has(name) && !introduced.includes(name));
    if (missing.length > 0) throw notIntegrable('missing-expected-proposal', { proposals: missing });
  }
  // ④ 归档点之后不得再有任何内容差异
  const point = archivePoint(root, target, source, sourceEvents, introduced);
  const diff = git(root, ['diff', '-z', '--name-only', point, source]);
  if (!diff.ok) throw new Error(`git diff: ${diff.stderr}`);
  const paths = diff.stdout.split('\0').filter(Boolean).sort(byString);
  if (paths.length > 0) throw notIntegrable('unverified-tail', { archive_point: point, paths });
  return introduced;
}

/* ─────────────── 主流程（§12.6） ─────────────── */

/**
 * 合并现场的三态探测：present（存在 MERGE_HEAD）、absent（确认不存在）、unknown（路径查询失败，无法确认）。
 * 与 branch-sync 的 gitPathExists 不同，查询失败不折叠为「不存在」（code-r2 F2）。经由替身 git 以便注入读取失败。
 */
function mergeHeadState(root: string, gitVia: (args: string[]) => GitResult): 'present' | 'absent' | 'unknown' {
  const r = gitVia(['rev-parse', '--git-path', 'MERGE_HEAD']);
  if (!r.ok || r.stdout.trim() === '') return 'unknown';
  const p = r.stdout.trim();
  return existsSync(isAbsolute(p) ? p : join(root, p)) ? 'present' : 'absent';
}

/** 按 spec/cli-json-output.md 的字段顺序组装结果。 */
function assemble(
  head: Pick<BranchIntegrateData, 'source' | 'target' | 'merge_base' | 'expected_proposals'>,
  rest: Omit<BranchIntegrateData, 'source' | 'target' | 'merge_base' | 'expected_proposals'>,
): BranchIntegrateData {
  return {
    result: rest.result, aborted: rest.aborted, source: head.source, target: head.target, merge_base: head.merge_base,
    commit: rest.commit, fast_forward: rest.fast_forward, expected_proposals: head.expected_proposals,
    introduced_proposals: rest.introduced_proposals, kept: rest.kept, registry: rest.registry, conflicts: rest.conflicts,
    markers_cleared: rest.markers_cleared, diagnostics: rest.diagnostics,
  };
}

const emptyRegistry = (status: RegistryStatus, reason: RegistrySkipReason | null = null): BranchSyncData['registry'] => (
  { path: REGISTRY_REL, status, reason, counters: [], index_backfilled: 0, conflicts: [] });

/**
 * `branch integrate`（§12.6）。发起合并之前的任何拒绝都不产生改动；合并发起之后任一步失败都中止合并、
 * 让 git 状态回到合入前（§7.2；`restored` 只保证 git 状态，已清除的未跟踪标记不随恢复回来）。
 */
export function runBranchIntegrate(
  root: string, sourceRef: string, opts: BranchIntegrateOptions, locale: Locale, hooks: BranchIntegrateHooks = {},
): BranchIntegrateData {
  // 1. 前置条件（§7.3）与 branch_sync 配置合法（清单在此计算一次，第 4 步复用）
  assertProjectAndRepo(root);
  assertRepoReady(root);
  const list = computeReplaceList(root);

  // 2. 来源分支与共同起点（§12.2）；不读 branch_sync.base_branch 与远端默认分支
  const sourceCommit = resolveCommit(root, sourceRef);
  if (sourceCommit === null) throw new BranchError('BRANCH_BASE_UNRESOLVED', 'branch.error.sourceRefUnresolved', { ref: sourceRef });
  const head = resolveCommit(root, 'HEAD');
  const mb = head === null ? null : git(root, ['merge-base', head, sourceCommit]);
  if (head === null || mb === null || !mb.ok || !/^[0-9a-f]{40}$/.test(mb.stdout)) {
    throw new BranchError('BRANCH_NO_MERGE_BASE', 'branch.error.noMergeBase', { ref: sourceRef });
  }
  const mergeBase = mb.stdout;
  const branch = currentBranch(root);
  const expected = [...new Set(opts.expected)].sort(byString);
  const base: Pick<BranchIntegrateData, 'source' | 'target' | 'merge_base' | 'expected_proposals'> = {
    source: { ref: sourceRef, commit: sourceCommit },
    target: { branch, head_before: head },
    merge_base: mergeBase,
    expected_proposals: expected,
  };

  // 目标已包含来源：已是最新，不取锁、不产生提交、不清除标记
  if (mergeBase === sourceCommit) {
    // 已是最新：引入集合为空，只核对名单中的提案是否都「目标已归档」（§12.3 末段）
    if (expected.length > 0) {
      const targetArchived = analyzeArchives(root, head, sourceCommit).targetArchived;
      const missing = expected.filter(name => !targetArchived.has(name));
      if (missing.length > 0) throw notIntegrable('missing-expected-proposal', { proposals: missing });
    }
    return assemble(base, {
      result: 'up-to-date', aborted: false, commit: null, fast_forward: false, introduced_proposals: [],
      kept: [], registry: emptyRegistry('not-needed'), conflicts: [], markers_cleared: [], diagnostics: [],
    });
  }

  // 3. 来源检查（§12.3）：只读 git 对象，在取锁与发起合并之前
  const introduced = checkSource(root, head, sourceCommit, expected);

  // 5. 取得模块锁，持锁检查基线提交记录并重新确认仓库检查（§6）
  hooks.beforeAcquireLocks?.();
  const runsDir = join(root, BASELINE_RUNS_PREFIX);
  const runsDirExisted = existsSync(runsDir);
  let locks: string[] = [];
  try {
    locks = acquireModuleLocks(root);
    hooks.afterAcquireLocks?.();
    assertRepoReady(root);
    // 持锁重验：HEAD 的提交号与符号引用（含分离 HEAD）都不得变化——同提交的另一分支也算目标变了（code-r1 F1）
    if (resolveCommit(root, 'HEAD') !== head || currentBranch(root) !== branch || resolveCommit(root, sourceRef) !== sourceCommit) {
      throw new BranchError('BRANCH_OPERATION_IN_PROGRESS', 'branch.error.integrateRepoChanged');
    }
    return integrateUnderLocks(root, locale, hooks, opts, { base, head, mergeBase, sourceCommit, sourceRef, branch, list, introduced });
  } finally {
    for (const id of locks) releaseLock(root, id);
    if (!runsDirExisted) { try { rmdirSync(runsDir); } catch { /* 非空或已不存在：保持原样 */ } }
  }
}

interface IntegrateContext {
  base: Pick<BranchIntegrateData, 'source' | 'target' | 'merge_base' | 'expected_proposals'>;
  head: string;
  mergeBase: string;
  sourceCommit: string;
  sourceRef: string;
  branch: string | null;
  list: ReplaceListItem[];
  introduced: string[];
}

function integrateUnderLocks(
  root: string, locale: Locale, hooks: BranchIntegrateHooks, opts: BranchIntegrateOptions, ctx: IntegrateContext,
): BranchIntegrateData {
  const { head, mergeBase, sourceCommit, sourceRef, branch, list } = ctx;
  const gitVia = (args: string[]): GitResult => hooks.git?.(args) ?? git(root, args);

  // 6. 登记表的三个版本：O、A（目标）、B（来源）
  const trees = { base: treeBlobs(root, mergeBase), ours: treeBlobs(root, head), theirs: treeBlobs(root, sourceCommit) };
  const registryPlan = planRegistry(root, trees);
  const divergedRuns = divergedBaselineRunFiles(trees);

  // 7. 占用检查（§7.4，以来源代替主分支），再选择方式：目标是来源的祖先即快进（§12.6 第 7 步）
  const occupied = untrackedCollisions(root, trees.ours, trees.theirs);
  if (occupied.length > 0) {
    const shown = occupied.slice(0, 10).map(f => `  ${f}`);
    if (occupied.length > 10) shown.push(`  … (+${occupied.length - 10})`);
    throw new BranchError('BRANCH_UNTRACKED_COLLISION', 'branch.error.integrateUntrackedCollision', { files: shown.join('\n') }, { paths: occupied });
  }
  const fastForward = mergeBase === head;
  // 文件模式取自不可变的目标与来源提交：在发起合并之前读取，合并启动后不再有恢复路径之外的读取（code-r1 F2）
  const headModes = treeModes(root, head);
  // 合并的输入固定为已确认的来源提交（与树读取、登记表计划、清单处置和输出身份同一版本）
  const mergeArgs = fastForward
    ? ['-c', 'core.editor=true', 'merge', '--ff-only', '--no-overwrite-ignore', sourceCommit]
    : ['-c', 'core.editor=true', 'merge', '--no-ff', '--no-commit', '--no-overwrite-ignore',
      '-m', `Merge ${sourceRef} into ${branch ?? 'HEAD'}`, sourceCommit];
  const started = gitVia(mergeArgs);
  const mergeDetail = started.stderr || started.stdout;
  // 快进失败时 git 不做任何改动：合并未发起
  if (fastForward && !started.ok) throw new BranchError('BRANCH_SYNC_MERGE_FAILED', 'branch.error.mergeFailed', { detail: mergeDetail });

  // 非快进合并成功返回即已进入合并现场，直接进入恢复保护区；返回非零时在保护区内区分三种结果（code-r2 F2）
  let step: BranchSyncStep = 'replace';
  try {
    if (!fastForward && !started.ok) {
      const state = mergeHeadState(root, gitVia);
      // 确实未启动：仓库状态未变，按 BRANCH_SYNC_MERGE_FAILED 报告（不需要恢复）
      if (state === 'absent') throw new BranchError('BRANCH_SYNC_MERGE_FAILED', 'branch.error.mergeFailed', { detail: mergeDetail });
      // 无法确认是否已启动：按合并已启动处理，尝试恢复并如实报告 restored
      if (state === 'unknown') throw new Error(`无法确认合并是否已启动（读取 MERGE_HEAD 路径失败）；git merge：${mergeDetail}`);
      // present：正常冲突，合并现场已建立，继续处置
    }
    hooks.afterMergeStarted?.();
    const kept: BranchIntegrateData['kept'] = [];
    const registry = emptyRegistry(fastForward ? 'not-needed' : registryPlan.status, fastForward ? null : registryPlan.reason);
    if (!fastForward) {
      // 8. 清单三方处置（§12.4）：只有一边改动的沿用 git 结果；两边都改且不同取目标（目标没有则删除）
      hooks.beforeStep?.('replace');
      const candidates = new Set([...trees.base.keys(), ...trees.ours.keys(), ...trees.theirs.keys()].filter(p => listMatches(list, p)));
      for (const path of [...candidates].sort(byString)) {
        const o = trees.base.get(path);
        const a = trees.ours.get(path);
        const b = trees.theirs.get(path);
        if (a === b || b === o || a === o) continue;
        if (a !== undefined) {
          const mode = headModes.get(path);
          if (isRegularMode(mode)) {
            writeBlobBytes(root, path, a, mode!);
            stageBlob(root, path, a, mode!);
          } else {
            const co = git(root, ['checkout', head, '--', path]);
            if (!co.ok) throw new Error(`git checkout ${path}: ${co.stderr}`);
          }
          kept.push({ path, action: 'kept-target' });
        } else {
          const rm = git(root, ['rm', '-q', '-f', '--ignore-unmatch', '--', path]);
          if (!rm.ok) throw new Error(`git rm ${path}: ${rm.stderr}`);
          rmSync(join(root, path), { force: true });
          kept.push({ path, action: 'deleted' });
        }
      }
      refreshIndex(root);

      // 9. 登记表（§12.5，沿用 §5.5）：以目标文档为底稿，没有冲突才写回，写回后补录资源索引
      step = 'registry';
      hooks.beforeStep?.('registry');
      if (registryPlan.outcome !== null) {
        registry.counters = registryPlan.outcome.counters;
        registry.conflicts = registryPlan.outcome.conflicts;
        if (registryPlan.status === 'merged') {
          let text = renderMergedRegistry(registryPlan.oursText!, registryPlan.outcome);
          if (hooks.tamperRegistryText) text = hooks.tamperRegistryText(text);
          assertRenderedRegistry(text, registryPlan.outcome.merged!);
          writeFileSync(join(root, REGISTRY_REL), text);
          registry.index_backfilled = syncResourceIndex(root, locale).added;
          const add = git(root, ['add', '--', REGISTRY_REL]);
          if (!add.ok) throw new Error(`git add ${REGISTRY_REL}: ${add.stderr}`);
        }
      }
    }
    // 纯快进时不处置清单（§12.4）：工作区保持 git 正常签出的内容（含换行与过滤转换），不按原始 blob 字节重写（code-r1 F4）
    refreshIndex(root);

    // 10. 剩余冲突（§8 的三类来源与类别）
    const remaining = new Map<string, ConflictReason>();
    if (!fastForward) {
      for (const path of unmergedPaths(root)) remaining.set(path, 'git-conflict');
      for (const path of divergedRuns) remaining.set(path, 'baseline-run-diverged');
      if (registry.status === 'conflict') remaining.set(REGISTRY_REL, 'registry-entry-conflict');
    }
    const conflicts = [...remaining.entries()]
      .sort((x, y) => byString(x[0], y[0]))
      .map(([path, reason]) => ({ path, category: conflictCategory(path), reason }));
    const diagnostics = registry.counters.filter(c => c.both_advanced).map(c => ({
      code: 'counter_both_advanced',
      message: t(locale, 'branch.sync.counterBothAdvanced', { counter: c.name, ours: String(c.ours), theirs: String(c.theirs), merged: String(c.merged) }),
      counter: c.name,
    }));
    const common = { fast_forward: fastForward, introduced_proposals: ctx.introduced, kept, registry, conflicts, diagnostics };

    // 11a. 有冲突且按请求中止：在清除标记之前中止，标记逐字节保留（§12.7）
    if (conflicts.length > 0 && opts.abortOnConflict) {
      refreshIndex(root);
      const undo = gitVia(['merge', '--abort']);
      const restored = undo.ok && resolveCommit(root, 'HEAD') === head && mergeHeadState(root, gitVia) === 'absent';
      if (!restored) {
        throw new BranchError('BRANCH_SYNC_FAILED', 'branch.error.integrateAbortFailed',
          { detail: undo.stderr || undo.stdout || 'merge --abort' }, { step: 'abort', restored: false });
      }
      return assemble(ctx.base, { result: 'conflicts', aborted: true, commit: null, markers_cleared: [], ...common });
    }

    // 11b. 清除标记（§9），没有冲突时完成合并提交；有冲突时保留合并现场
    step = 'markers';
    hooks.beforeStep?.('markers');
    const markers = clearMarkers(root);
    step = 'commit';
    if (!fastForward && conflicts.length === 0) {
      hooks.beforeStep?.('commit');
      const commit = git(root, ['-c', 'core.editor=true', 'commit', '-q', '--no-edit']);
      if (!commit.ok) throw new Error(`git commit: ${commit.stderr || commit.stdout}`);
    }
    return assemble(ctx.base, {
      result: conflicts.length === 0 ? 'integrated' : 'conflicts', aborted: false,
      commit: conflicts.length === 0 ? resolveCommit(root, 'HEAD') ?? head : null,
      markers_cleared: markers, ...common,
    });
  } catch (error) {
    // 中止失败已自行报告；确实未启动的合并无需恢复
    if (error instanceof BranchError && (error.code === 'BRANCH_SYNC_FAILED' || error.code === 'BRANCH_SYNC_MERGE_FAILED')) throw error;
    refreshIndex(root);
    const undo = fastForward ? gitVia(['reset', '-q', '--keep', head]) : gitVia(['merge', '--abort']);
    // restored 只在能确认「没有进行中的合并」时为 true；状态读不到时如实报告未恢复
    const restored = undo.ok && resolveCommit(root, 'HEAD') === head && mergeHeadState(root, gitVia) === 'absent';
    const detail = error instanceof Error ? error.message : String(error);
    throw new BranchError('BRANCH_SYNC_FAILED', restored ? 'branch.error.integrateFailedRestored' : 'branch.error.integrateFailedNotRestored',
      { step, detail }, { step, restored });
  }
}
