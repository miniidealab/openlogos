/**
 * layered-lite-tier：全量回归提醒 `release_debt`（功能规格 §2.118.8；spec/cli-json-output.md「共用对象：全量回归提醒」）。
 *
 * 回答「当前代码线、当前平台上，有几个提案有过提案级通过、但还没有被发布级通过覆盖」。
 * 只读计算、每次现算：数据来自验收历史中央索引与本地 git 的祖先关系，不落盘任何派生状态，不进入任何门禁。
 * 提案级 verify、`openlogos layered status` 与 `openlogos status` 共用这一份计算。
 */
import { t, type Locale } from '../i18n.js';
import { runGitReadonly } from './git-readonly.js';
import { currentPlatform, readAllRuns, type HistoryWarning, type VerificationRun } from './verification-history.js';

export interface ReleaseDebt {
  /** 计算所针对的平台（`<process.platform>-<process.arch>`）。 */
  platform: string;
  /** 计算所针对的代码线的末端提交（当前 HEAD）。 */
  head: string;
  /** 依据的发布级通过记录的提交；没有依据记录时为 null。 */
  release_commit: string | null;
  release_run_id: string | null;
  /** 未覆盖的提案数，等于 slugs 的长度。 */
  count: number;
  slugs: string[];
  /** slugs 的子集：通过记录的提交号与依据记录相同，但业务工作区状态无法确认（旧记录或 null）。 */
  unconfirmed: string[];
  /** 有过提案级通过，但通过记录的提交都不在当前代码线上的提案；不计入 count。 */
  unattributed: string[];
}

export type ReleaseDebtReason = 'not_git_repository' | 'ancestry_unavailable' | 'layered_disabled';

export interface ReleaseDebtResult {
  release_debt: ReleaseDebt | null;
  release_debt_reason: ReleaseDebtReason | null;
}

/** 只读 git 调用（可注入，供单元测试模拟祖先关系判断失败）。 */
export type ReleaseDebtGit = (root: string, args: string[]) => { status: number | null; stdout: string };

/** 与发布级验收、发布查询的 git 调用同一时限（§2.111.2）。 */
const GIT_TIMEOUT_MS = 60_000;
const defaultGit: ReleaseDebtGit = (root, args) => {
  const r = runGitReadonly(root, args, { timeoutMs: GIT_TIMEOUT_MS });
  return { status: r.error || r.timedOut ? null : r.status, stdout: r.stdout };
};

/** 本次运行尚未落盘的提案级通过结论（verify 计算提醒时计入，§2.118.8）。 */
export interface CurrentProposalPass {
  slug: string;
  /** 本次采集的业务工作区状态——即随后写入验收历史的同一个值。 */
  inputsDirty: boolean | null;
}

export interface ReleaseDebtOptions {
  git?: ReleaseDebtGit;
  platform?: string;
  /** 省略时读取验收历史中央索引。 */
  runs?: readonly VerificationRun[];
  current?: CurrentProposalPass | null;
  /**
   * 计算所针对的代码线末端提交。verify 传入本次运行固定的提交号（null 表示读不出），使报告里的提醒与随后写入的
   * 历史记录归属同一个提交；省略时读取当前 HEAD。
   */
  head?: string | null;
}

/** 提案级通过记录：verify、提案级、已完成、门禁 PASS、归属某个提案、不是切片 checkpoint。 */
function isProposalPass(run: VerificationRun): boolean {
  return run.kind === 'verify' && run.level === 'proposal' && run.outcome === 'completed' && run.gate.result === 'PASS'
    && run.proposal !== null && run.verify_mode !== 'slice-checkpoint';
}

/** 有结论的发布级记录（与 `verify --release --check` 同一判据，§2.109.12）。 */
function isConclusiveRelease(run: VerificationRun): boolean {
  return run.kind === 'verify' && run.level === 'release' && run.outcome === 'completed' && run.result_source === 'executed';
}

const byNewest = (a: VerificationRun, b: VerificationRun): number =>
  (a.started_at === b.started_at ? (a.run_id < b.run_id ? 1 : a.run_id > b.run_id ? -1 : 0) : a.started_at < b.started_at ? 1 : -1);

/**
 * 计算全量回归提醒。无法计算时 `release_debt` 为 null 并给出原因；`layered_disabled` 由调用方决定，不在这里产生。
 */
/** 一次验收运行的身份：提交号，与在该提交上采集的业务工作区状态（null 表示无法确认）。 */
export interface RunIdentity { head: string | null; inputsDirty: boolean | null }

/**
 * 固定一次验收运行的身份（评审 code-r2 F4）。依次读取提交号、业务工作区状态，再复核提交号：
 * 采集期间提交号变了（别的进程恰好在两次读取之间提交），读到的业务状态就不属于原提交——保留原提交号，
 * 业务状态记为无法确认（null），由 `unconfirmed` 规则按未覆盖处理，不会被原提交上的发布级通过消掉。
 * `readDirty` 返回 null 表示读不出。
 */
export function captureRunIdentity(readHead: () => string | null, readDirty: () => boolean | null): RunIdentity {
  const head = readHead();
  if (head === null) return { head, inputsDirty: null };
  const dirty = readDirty();
  if (readHead() !== head) return { head, inputsDirty: null };
  return { head, inputsDirty: dirty };
}

export function computeReleaseDebt(root: string, opts: ReleaseDebtOptions = {}): ReleaseDebtResult {
  const git = opts.git ?? defaultGit;
  const platform = opts.platform ?? currentPlatform();
  const unavailable = (reason: ReleaseDebtReason): ReleaseDebtResult => ({ release_debt: null, release_debt_reason: reason });

  const inRepo = git(root, ['rev-parse', '--is-inside-work-tree']);
  if (inRepo.status !== 0 || inRepo.stdout.trim() !== 'true') return unavailable('not_git_repository');
  let head: string;
  if (opts.head !== undefined) {
    if (opts.head === null || !/^[0-9a-f]{40,64}$/.test(opts.head)) return unavailable('not_git_repository');
    head = opts.head;
  } else {
    const headRead = git(root, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']);
    head = headRead.stdout.trim();
    if (headRead.status !== 0 || !/^[0-9a-f]{40,64}$/.test(head)) return unavailable('not_git_repository');
  }

  // 当前代码线：HEAD 及其全部祖先。一次调用取出，同一提交不重复判断；本地没有的提交对象自然不在其中。
  const lineRead = git(root, ['rev-list', head]);
  if (lineRead.status !== 0) return unavailable('ancestry_unavailable');
  const onLine = new Set(lineRead.stdout.split('\n').map(line => line.trim()).filter(Boolean));
  if (!onLine.has(head)) return unavailable('ancestry_unavailable');

  const runs = [...(opts.runs ?? readAllRuns(root).runs)].sort(byNewest);

  // —— 依据记录 R：当前平台、该提交最近一条有结论的发布级记录为 PASS、提交在当前代码线上的记录里最新的一条
  const latestByCommit = new Map<string, VerificationRun>();
  for (const run of runs) {
    if (!isConclusiveRelease(run) || run.platform !== platform || !run.commit.head) continue;
    if (!latestByCommit.has(run.commit.head)) latestByCommit.set(run.commit.head, run);
  }
  let basis: VerificationRun | null = null;
  for (const [commit, run] of latestByCommit) {
    if (run.gate.result !== 'PASS' || !onLine.has(commit)) continue;
    if (!basis || byNewest(run, basis) < 0) basis = run;
  }
  const basisCommit = basis?.commit.head ?? null;

  // R 所覆盖的提交：R 的提交及其全部祖先
  let covered = new Set<string>();
  if (basisCommit && basisCommit !== head) {
    const coveredRead = git(root, ['rev-list', basisCommit]);
    if (coveredRead.status !== 0) return unavailable('ancestry_unavailable');
    covered = new Set(coveredRead.stdout.split('\n').map(line => line.trim()).filter(Boolean));
  } else if (basisCommit) covered = onLine;

  // —— 逐提案：先筛出当前代码线上的提案级通过记录，再取最近一次
  interface Pass { head: string | null; inputsDirty: boolean | null | undefined }
  const passes = new Map<string, Pass[]>();
  const add = (slug: string, pass: Pass) => { passes.set(slug, [...(passes.get(slug) ?? []), pass]); };
  // 本次运行（尚未落盘）是最新的一条
  if (opts.current) add(opts.current.slug, { head, inputsDirty: opts.current.inputsDirty });
  for (const run of runs) {
    if (!isProposalPass(run)) continue;
    add(run.proposal!.slug, { head: run.commit.head, inputsDirty: run.inputs_dirty });
  }

  const slugs: string[] = [];
  const unconfirmed: string[] = [];
  const unattributed: string[] = [];
  for (const [slug, list] of passes) {
    const latest = list.find(pass => pass.head !== null && onLine.has(pass.head));
    if (!latest) { unattributed.push(slug); continue; }
    if (!basisCommit) { slugs.push(slug); continue; }
    if (latest.head === basisCommit) {
      // 同一提交：按那次验收采集的业务工作区状态判断；无法确认时按未覆盖并单列
      if (latest.inputsDirty === false) continue;
      slugs.push(slug);
      if (latest.inputsDirty !== true) unconfirmed.push(slug);
      continue;
    }
    if (!covered.has(latest.head!)) slugs.push(slug);
  }
  slugs.sort();
  unconfirmed.sort();
  unattributed.sort();
  return {
    release_debt: {
      platform, head, release_commit: basisCommit, release_run_id: basis?.run_id ?? null,
      count: slugs.length, slugs, unconfirmed, unattributed,
    },
    release_debt_reason: null,
  };
}

/** `openlogos layered status` / `openlogos status` 用：读取历史并计算，连同读取历史时的告警一并返回。 */
export function readReleaseDebt(root: string): ReleaseDebtResult & { warnings: HistoryWarning[] } {
  const { runs, warnings } = readAllRuns(root);
  return { ...computeReleaseDebt(root, { runs }), warnings };
}

const short = (commit: string): string => commit.slice(0, 7);

/** 提醒的文字（各行不带缩进）；验收报告、verify 文本输出、`layered status` 与 `status` 共用。 */
export function releaseDebtLines(locale: Locale, result: ReleaseDebtResult): string[] {
  const debt = result.release_debt;
  if (!debt) {
    return [t(locale, 'releaseDebt.unavailable', { reason: t(locale, `releaseDebt.reason.${result.release_debt_reason ?? 'ancestry_unavailable'}`) })];
  }
  const sep = locale === 'zh' ? '、' : ', ';
  const lines: string[] = [];
  const basis = debt.release_commit
    ? t(locale, 'releaseDebt.basis', { commit: short(debt.release_commit) })
    : t(locale, 'releaseDebt.noBasis');
  if (debt.count > 0) {
    lines.push(t(locale, 'releaseDebt.uncovered', { platform: debt.platform, count: String(debt.count), slugs: debt.slugs.join(sep), basis }));
  } else {
    lines.push(t(locale, 'releaseDebt.allCovered', { platform: debt.platform, basis }));
  }
  if (debt.unconfirmed.length > 0) lines.push(t(locale, 'releaseDebt.unconfirmed', { slugs: debt.unconfirmed.join(sep) }));
  if (debt.unattributed.length > 0) lines.push(t(locale, 'releaseDebt.unattributed', { slugs: debt.unattributed.join(sep) }));
  return lines;
}
