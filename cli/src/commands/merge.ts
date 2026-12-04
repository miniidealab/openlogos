import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { readLocale, t, mergePromptTemplate, type Locale } from '../i18n.js';
import { resetCodeSection } from '../lib/proposal-lifecycle.js';
// S35 前置重构②③⑤：段标记/模板骨架校验、delta 分类、模块归属解析改为共享判据打包调用（严禁第二份判据）。
import { DELTA_TO_RESOURCE, validateMarkdownDelta, classifyProposalDeltas, resolveProposalModuleContext, DeltaScanUnreadableError, evaluateDeltaConservation, deltaTargetProjectPath, resolveModifiedSectionKeys, runChangeLint, isKnowledgeTargetPath } from '../lib/change-lint.js';
import { BASELINE_CLOSURE_APPLY_JOURNAL, recoverBaselineClosureApply } from '../lib/baseline-apply.js';
import { holdKnowledgeLockForProcess } from '../lib/knowledge-lock.js';
import { resolvePendingAmendContext } from '../lib/merge-baseline.js';
import { deriveUiImpact, readUiUxDeclaration } from '../lib/ui-first.js';
import { markAmendContext, mergeClockNow, mergeDirect, type MergeDirectHooks } from '../lib/merge-direct.js';
import { describeMergeFailure, extractMergeFailureDiagnostics } from '../lib/merge-failure-report.js';
import { checkMergedProposal, executeAmend, readDriftChangedData } from '../lib/merge-amend.js';
import { editedCommitPaths, latestCommitRecord, renderCommitPaths } from '../lib/merge-commit-paths.js';
import { makeEnvelope, makeErrorEnvelope, type OutputFormat } from '../lib/json-output.js';
import {
  checkUiHashMatch, commitVerifiedPrototypes, recoverCommitJournal,
  finalizePrototypeCommit, rollbackPrototypeCommit,
  readPlanApproved, classifyProvenance, PROTOTYPE_DELTA_SUBPATH, PROTOTYPE_RESOURCE_SUBPATH,
  type CommitResult,
} from '../lib/ui-provenance.js';
import { hasSpecCompleteMarker, SPEC_MERGED_MARKER } from '../lib/proposal-markers.js';

/**
 * `spec/proposal-ui-ux-first.md` §12.3.2 原型落盘失败分档。
 *
 * **档位只由控制流位置与唯一入口的结构化返回值派生**，绝不从输出文本反推（§2.69.2）：
 * - `none` / `committed`：`ok:true`，按 committed 是否为空区分；
 * - `P0` 写入前拒绝：`ok:false` 且 `rolledBack` 字段缺席——唯一入口在写入任何 target 字节之前
 *   返回（partial provenance、staged 全量 hash 失配），此时磁盘零改动；
 * - `P1` 已完整回滚：`ok:false, rolledBack:true`；
 * - `P2` 回滚不完整 / 不可确认：`ok:false, rolledBack:false`，恢复材料被刻意保留。
 */
export type PrototypeCommitTier = 'skipped' | 'none' | 'committed' | 'P0' | 'P1' | 'P2';

export interface PrototypeCommitOutcome {
  tier: PrototypeCommitTier;
  committed: string[];
  reason?: string;
}

export function gradePrototypeCommit(result: CommitResult): PrototypeCommitOutcome {
  if (result.ok) {
    return { tier: result.committed.length > 0 ? 'committed' : 'none', committed: [...result.committed] };
  }
  if (result.rolledBack === undefined) return { tier: 'P0', committed: [], reason: result.reason };
  return { tier: result.rolledBack ? 'P1' : 'P2', committed: [], reason: result.reason };
}

/**
 * §12.3.1 约束 B：落盘结果进 merge 摘要，与 canonical target 同级可见。
 * **禁止静默**——成功逐个列出目标相对路径，零个明说「本次无原型资产」，失败打印该档规定的状态声明。
 */
export function renderPrototypeSummary(outcome: PrototypeCommitOutcome): string[] {
  const resourceRel = PROTOTYPE_RESOURCE_SUBPATH.replace(/\\/g, '/');
  switch (outcome.tier) {
    case 'skipped':
      return [];
    case 'none':
      return ['  原型落盘：本次无原型资产'];
    case 'committed':
      return [
        `  原型落盘：${outcome.committed.length} 个已提交`,
        ...outcome.committed.map(b => `    → ${resourceRel}/${b}`),
      ];
    case 'P0':
      return [
        `  ⚠️  原型未落盘（${outcome.reason ?? 'unknown'}）：resources 保持 merge 前态、零残留；规格 delta 照常合并。`,
        '      跑 `openlogos check-ui-hash-match` 查看失配详情；或显式重入 plan 刷新 PLAN_APPROVED.hashes 后重跑。',
      ];
    case 'P1':
      return [
        `  ⚠️  原型未落盘（${outcome.reason ?? 'unknown'}）：提交中途失败后**已完整回滚**，resources 保持 merge 前态、零残留；规格 delta 照常合并。`,
        '      跑 `openlogos check-ui-hash-match` 查看详情；或显式重入 plan 刷新 PLAN_APPROVED.hashes 后重跑。',
      ];
    case 'P2':
      // 档 P2 的状态声明由 describeMergeFailure 的 prototype-unconfirmed 专用文案统一输出，
      // 摘要在此不重复、更不得出现任何零残留措辞（合并已中止，本函数在该档不会被摘要路径调用）。
      return [`  ⚠️  原型事务状态不可确认（${outcome.reason ?? 'unknown'}）：见上方失败报告。`];
  }
}


/**
 * §12.3.3 阶段钩子构造：原型事务的**提交点 / 清理点 / 回滚点**。
 *
 * 独立导出以便测试直接把真实钩子挂到 `runDirectMerge`（而不是复刻一份，避免第二份判据）。
 * `outcome` 为出参：钩子把分档结果写回，供摘要与失败路径读取。
 */
export function buildPrototypeHooks(
  changePath: string,
  root: string,
  slug: string,
  outcome: PrototypeCommitOutcome,
): MergeDirectHooks {
  return {
    afterPrepare() {
      let graded: PrototypeCommitOutcome;
      try {
        graded = gradePrototypeCommit(commitVerifiedPrototypes(changePath, root, { deferCleanup: true }));
      } catch (err) {
        // code-r1 F3：唯一入口**抛出**而非返回 CommitResult（如 rename 之后 journal 持久化失败、
        // abortTransaction 二次抛出）。此时无法证实原型是否已被替换 ⇒ fail-safe 取档 P2：
        // 保留全部恢复材料、中止合并，绝不按「未写入」声明旧态。
        outcome.tier = 'P2';
        outcome.committed = [];
        outcome.reason = `commit_threw:${(err as Error).message}`;
        return { abort: true, reason: `原型事务在写入过程中抛出异常，状态不可确认（${(err as Error).message}）` };
      }
      outcome.tier = graded.tier;
      outcome.committed = graded.committed;
      outcome.reason = graded.reason;
      // 档 P2：回滚不完整/不可确认 ⇒ 中止合并（不落盘、不写 SPEC_MERGED、非零退出），
      // 恢复材料保留，状态声明由 describeMergeFailure 的 prototype-unconfirmed 专用文案输出。
      if (graded.tier === 'P2') {
        return { abort: true, reason: `原型事务回滚不完整或状态不可确认（${graded.reason ?? 'unknown'}）` };
      }
    },
    landedPrototypes() {
      // bundle-assets-and-decision-sync（§2.127.2）：已落盘的原型计入规格提交清单
      if (outcome.tier !== 'committed') return [];
      return outcome.committed.map(name => `logos/resources/prd/2-product-design/2-page-design/${name}`);
    },
    afterCommit() {
      if (outcome.tier !== 'committed') return;
      const fin = finalizePrototypeCommit(changePath);
      if (!fin.ok) {
        console.log(`  ⚠️  原型事务材料清理失败（${fin.reason}）：原型字节已正确落盘，`
          + `残留材料在 logos/changes/${slug}/ 下，可手工清理或等下次 merge 启动恢复。`);
      }
    },
    onApplyFailure(info) {
      if (outcome.tier !== 'committed') return;
      // code-r1 F1：**只有规格侧已确认整批回滚时**才补偿回滚原型。规格侧「已提交或不可确认」
      // （如 phase='committed' 之后清理失败：主文档已是新字节、SPEC_MERGED 已在场）时单独把原型
      // 退回旧版，会造出「规格新 / 原型旧」的永久分叉，且销毁补偿材料后重跑也修不回来。
      if (!info.rolledBack) {
        console.error('  ⚠️  规格侧状态不可确认（可能已提交）：不单独回滚原型，原型恢复材料全部保留。');
        console.error('      请核对 git status；git diff logos/resources/ 与 SPEC_MERGED 是否在场后再决定处置。');
        return { consistent: false, unconfirmed: true, reason: 'spec_state_unconfirmed' };
      }
      // 规格侧已确认回滚 ⇒ 依保留的 journal 回滚原型，两侧共同回到 merge 前一致态。
      // code-r2 F2：补偿调用必须有异常边界——返回失败与直接抛错都要形成「原型不可确认」的
      // 结构化结果回传给协调层，绝不让异常在整体阶段戳生成前逃出（那会退回档 A 的旧态断言）。
      let rb: { ok: boolean; rolledBack: boolean; reason?: string };
      try {
        rb = rollbackPrototypeCommit(changePath);
      } catch (err) {
        rb = { ok: false, rolledBack: false, reason: `rollback_threw:${(err as Error).message}` };
      }
      if (rb.rolledBack) {
        console.error('  原型已依 journal 回滚至 merge 前字节（恢复材料已清理）。');
        return { consistent: true, unconfirmed: false };
      }
      // code-r1 F2：补偿失败必须回传，否则整体会被盖上「已整批回滚」的档 B。
      console.error(`  ⚠️  原型回滚不完整（${rb.reason ?? 'unknown'}）：部分原型可能仍是新字节，恢复材料已保留，`
        + '请核对 git diff logos/resources/prd/2-product-design/2-page-design/ 后再重跑 merge。');
      return { consistent: false, unconfirmed: true, reason: rb.reason };
    },
  };
}

/** 原型资产：2-page-design 下的 .html（由 commitVerifiedPrototypes 落盘，merge-executor 不碰）。 */
function isPrototypeAsset(relativePath: string): boolean {
  return relativePath.replace(/\\/g, '/').includes('/2-product-design/2-page-design/')
    && relativePath.endsWith('.html');
}

/** 读 guard 文件（activeChange / module）；缺失或损坏返回 null。 */
function readGuard(root: string): { activeChange?: string; module?: string } | null {
  const guardPath = join(root, 'logos', '.openlogos-guard');
  if (!existsSync(guardPath)) return null;
  try {
    const g = JSON.parse(readFileSync(guardPath, 'utf-8'));
    return (g && typeof g === 'object') ? g : null;
  } catch { return null; }
}

interface DeltaFile {
  deltaPath: string;
  targetDir: string;
  relativePath: string;
}

/**
 * S35 code-r1 F2：merge 的 delta 消费集合 = 共享分类器的**无逻辑投影**
 * （`classifyProposalDeltas(...).filter(mergeDisposition === 'mergeable')`）。
 * 路径枚举、隐藏规则、symlink containment 与 IO 错误只在 delta-classify.ts 实现一次——
 * 判据改一处，消费点（merge）与检查点（lint L6）同时生效。
 */
export function scanDeltas(deltasDir: string): DeltaFile[] {
  const proposalDir = dirname(deltasDir);
  const entries = classifyProposalDeltas(proposalDir);
  // r4 F7：错误态先于投影——分类器的 ioError fail-fast 哨兵条目绝不混入普通清单
  // （否则「产物不可读」被过滤成空 delta，经 no-delta 早退写成 SPEC_MERGED 假成功）。
  const ioBroken = entries.find(e => e.ioError);
  if (ioBroken) throw new DeltaScanUnreadableError(ioBroken);
  return entries
    .filter(e => e.mergeDisposition === 'mergeable')
    .map(e => {
      const withinCategory = e.relativePath.split('/').slice(2).join('/');
      return {
        deltaPath: join(proposalDir, e.relativePath),
        targetDir: join(DELTA_TO_RESOURCE[e.category], dirname(withinCategory)),
        relativePath: e.relativePath,
      };
    });
}

function noDeltaSpecMergedMarker(): string {
  return JSON.stringify({
    type: 'no_delta_spec_complete',
    reason: 'pure-code proposal has no spec delta',
    completed_at: new Date().toISOString(),
  }, null, 2) + '\n';
}

/** 仅供既有 0.13.x 回归测试读取；安装态 0.14.0 永不启用。 */
function legacyMergeTestMode(): boolean {
  return process.env.NODE_ENV === 'test' && process.env.OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY === '1';
}

export interface RunDirectMergeDeps {
  /** 仅测试注入：桩化合并实现，用于在不真实落盘的前提下观察失败出口行为。 */
  merge?: typeof mergeDirect;
  stderr?: (line: string) => void;
  exit?: (code: number) => never;
  /** §12.3.3 阶段钩子：原型事务的提交点 / 清理点 / 回滚点，透传给 `mergeDirect`。 */
  hooks?: MergeDirectHooks;
  /** `--format json`：失败报告之后追加 stderr 错误 envelope（最后一行）。 */
  json?: boolean;
  /** flow-marker-timestamps：命令入口取得的开始时刻，写入首次合并记录的 `started_at`。 */
  startedAt?: string;
}

/**
 * `--format json` 的失败出口：错误 envelope 恒为 stderr 最后一行（宿主据此取稳定错误码）。
 * 增量修正路径（§2.84.3「增量修正路径的状态声明」）把状态声明与核对指引并入 message，宿主无需解析人读 stderr；
 * 首次合并的 envelope 逐字不变。
 */
function emitJsonFailure(error: unknown, writeErr: (line: string) => void, statement: string[] = []): void {
  const diag = extractMergeFailureDiagnostics(error);
  const message = statement.length > 0 ? [diag.message, ...statement.map(line => line.trim())].join('\n') : diag.message;
  // merged-target-protection（§2.123.6）：MERGE_AMEND_DRIFT_CHANGED 的结构化结果放在 error.data
  const data = readDriftChangedData(error);
  writeErr(JSON.stringify(makeErrorEnvelope('merge', diag.code, message, data ? { data } : undefined)));
}

/**
 * 直接合并的命令层包装：失败出口由「**默认放行**未登记错误类」改为「**默认兜底**」（§2.84.3）。
 *
 * 旧实现只映射 `MergeDirectError`、其余一律 `throw e`——`TestChangeSetBuildError` 等内部错误类
 * 因此逃到进程顶层裸抛 Node 未捕获异常堆栈：无稳定前缀、无错误码、无状态声明、无回滚点，
 * §2.69.1 明文失败语义对它们整体不成立（20260914 下游 driver 实测即卡在此：账本只剩 exit 1）。
 *
 * 现在：任何逃出者都产出四要素稳定形态（稳定前缀与错误码 + 按档状态声明 + 后续动作指引 + 非零
 * 退出）。状态声明按结构化事实分档，**不**无条件断言零残留——committed 之后的清理失败会使
 * 「保持合并前字节」成为与磁盘相反的断言，那比裸堆栈更有害。
 */
export function runDirectMerge(root: string, changePath: string, slug: string, deps: RunDirectMergeDeps = {}) {
  const runMerge = deps.merge ?? mergeDirect;
  const writeErr = deps.stderr ?? ((line: string) => console.error(line));
  const exit = deps.exit ?? ((code: number) => process.exit(code));
  try {
    return runMerge(root, changePath, slug, deps.hooks ?? {}, deps.startedAt);
  } catch (e) {
    for (const line of describeMergeFailure(changePath, slug, e).lines) writeErr(line);
    if (deps.json) emitJsonFailure(e, writeErr);
    return exit(1);
  }
}

/**
 * 已合并提案的再次调用（功能规格 §2.69.1「已合并后再次调用」、§2.69.4）：
 * delta 摘要未变 → 幂等 `already-merged`；有变化 → 拒绝边界 → 待应用修正准入（change-lint 同判）
 * → 增量修正。**不调用 `resetCodeSection`**——修正发生在实现之后，`[code]` 原样保留。
 */
function runMergedProposal(
  root: string, changePath: string, slug: string, locale: Locale, json: boolean, out: (line: string) => void,
  restoreDrift = false,
): void {
  const fail = (error: unknown): never => {
    // 修正路径的一切失败都带「本次是增量修正」事实，报告改用修正专用文案（§2.84.3）。
    markAmendContext(error);
    const report = describeMergeFailure(changePath, slug, error);
    for (const line of report.lines) console.error(line);
    if (json) emitJsonFailure(error, line => console.error(line), report.statement);
    return process.exit(1);
  };
  let check: ReturnType<typeof checkMergedProposal>;
  try {
    check = checkMergedProposal(root, changePath, { restoreDrift });
  } catch (e) {
    return fail(e);
  }
  const specMergedPath = `logos/changes/${slug}/${SPEC_MERGED_MARKER}`;
  if (check.kind === 'already-merged') {
    // bundle-assets-and-decision-sync（§2.127.2）：取回最近一次成功合并持久化的规格提交清单，按摘要判定合并后被编辑的路径
    const commit = latestCommitRecord(check.record);
    const edited = editedCommitPaths(root, commit);
    if (json) {
      console.log(JSON.stringify(makeEnvelope('merge', {
        slug, result: 'already-merged', delta_digest: check.digest, target_count: 0, targets: [],
        spec_merged_path: specMergedPath, test_change_set: check.record.test_change_set ?? null,
        invalidated_markers: [], amend: null, drift: null,
        commit_paths: commit.commit_paths, commit_paths_edited: edited,
      })));
    } else {
      out(`\n✓ ${t(locale, 'merge.alreadyMerged', { slug })}`);
      for (const line of renderCommitPaths(commit.commit_paths, edited, locale)) out(line);
    }
    return;
  }

  // 准入 = change-lint 完整结论；修正待应用时 lint 自动进入以合并基线为 before 的上下文（§2.69.4.4）。
  admitOrExit(root, changePath, slug, json, true);

  let result: ReturnType<typeof executeAmend>;
  try {
    result = executeAmend(root, changePath, slug, check.plan);
  } catch (e) {
    return fail(e);
  }
  if (json) {
    console.log(JSON.stringify(makeEnvelope('merge', { ...result, commit_paths_edited: [] })));
    return;
  }
  out(`\n📋 ${t(locale, 'merge.summary')}`);
  out(t(locale, 'merge.proposal', { slug }));
  if (result.amend) {
    out(`  增量修正：重修 ${result.amend.targets_recomposed.length} / 新增 ${result.amend.targets_added.length} / 撤回 ${result.amend.targets_restored.length}`);
  } else {
    out(`  按 delta 写回漂移目标：${result.drift.restored.join('、')}`);
  }
  for (const target of result.targets) out(`    → ${target}`);
  for (const patch of result.drift.patches) out(`  直接改动已存为补丁：${patch}`);
  if (result.drift.adopted.length > 0) {
    out(`  已采用主文档中与本次合并结果相同的直接修改（不再写入）：${result.drift.adopted.join('、')}`);
  }
  out(`\n  ✓ ${specMergedPath}（增量修正，${result.target_count} 个 canonical target 一次性原子落盘）`);
  out(`  test_change_set: C=${result.test_change_set.changed_test_ids.length} R=${result.test_change_set.removed_test_ids.length}`);
  if (result.invalidated_markers.length > 0) {
    out(`  已清除验收/交付标记：${result.invalidated_markers.join('、')}——须对修正后的规格重新 verify（需部署的提案重新部署与 smoke）。`);
  }
  for (const line of renderCommitPaths(result.commit_paths, [], locale)) out(line);
}

/** §2.51.2：merge 的准入判定**等于** change-lint 的完整结论（首次合并与增量修正共用）。 */
function admitOrExit(root: string, changePath: string, slug: string, json: boolean, amend = false): void {
  // 增量修正路径的准入拒绝属档 A：规格与 SPEC_MERGED 保持本次修正前的状态（§2.84.3 增量修正路径的状态声明）。
  const untouched = amend
    ? '  未进入修正写入，已合并的规格与 SPEC_MERGED 保持本次修正前的状态。'
    : '  未生成 MERGE_PROMPT、未写 SPEC_MERGED、counter 或 index。';
  // 此前这里有两处缩水：① 用 hasBaselineClosureSignal 决定要不要预检——没有 baseline_closure
  // 声明或 [MODIFY]/[CREATE] 标记的提案整道预检不做；② 即使做了，也只保留
  // BASELINE_CLOSURE_VIOLATION_CODES 共 9 个码，L10 的 authority 违规与 L0～L7 全部被丢弃。
  // 于是 change-lint 判 FAIL 并点名具体测试 ID 的提案，在这里被照常放行。
  //
  // 此前另有一条 apply 路径对同一提案给出不同结论，正是「消费方自建缩水副本」这一分裂形态。
  // 0.15.0 删除该路径后，merge 的准入判定就是 change-lint 的完整结论，唯一一份。
  const preflight = runChangeLint(root, changePath, slug);
  if (!preflight.ok) {
    const prefix = preflight.errorCode === 'module_unresolved' ? '模块归属无法解析；' : '';
    console.error(`Error: ${prefix}merge 前合规预检无法完成（${preflight.errorCode}）：${preflight.message}`);
    console.error(amend ? `  拒绝 merge：${untouched.trim()}` : '  拒绝 merge：未生成 MERGE_PROMPT、未写 SPEC_MERGED、counter 或 index。');
    if (json) console.error(JSON.stringify(makeErrorEnvelope('merge', preflight.errorCode, preflight.message)));
    process.exit(1);
  }
  if (preflight.violations.length > 0) {
    console.error(`Error: change-lint 未通过（${preflight.violations.length} 项违规），拒绝 merge：`);
    // §2.51.5：逐条可归因——每条单独输出 code / 路径 / 具体字段 / fix_hint，禁止只给聚合结论。
    for (const v of preflight.violations) {
      console.error(`  - [${v.code}] ${v.path}：${v.message}`);
      if (v.fix_hint) console.error(`      修复：${v.fix_hint}`);
    }
    console.error(untouched);
    console.error('  自查命令：openlogos change-lint --slug ' + slug + '（其结论与本准入判定同源）');
    if (json) {
      console.error(JSON.stringify(makeErrorEnvelope('merge', 'MERGE_ADMISSION_REJECTED',
        preflight.violations.map(v => `[${v.code}] ${v.path}`).join('；'))));
    }
    process.exit(1);
  }
}

/**
 * 本次合并（首次或增量修正）的写入集合是否可能含 `logos/resources/knowledge/` 目标（§2.103.4「事务」第 7 条）：
 * 当前有 `deltas/knowledge/` 产物，或处于待应用修正且合并基线含知识目标——撤回最后一份知识 delta 时，
 * 恢复集合仍会写回知识文件（code-r1 F1）。判定失败时保守地视为「含」。
 */
function mergeMayWriteKnowledge(root: string, changePath: string): boolean {
  // code-r2 F1：残留的合并事务日志（如修正在新版 SPEC_MERGED 落盘后、日志标为 committed 前中断）会在下方
  // recoverBaselineClosureApply 中把目标写回——其目标含知识文件（或日志不可解析）时，恢复同样须先持锁。
  const journal = join(changePath, BASELINE_CLOSURE_APPLY_JOURNAL);
  if (existsSync(journal)) {
    try {
      const parsed = JSON.parse(readFileSync(journal, 'utf-8')) as { entries?: Array<{ target_path?: unknown }> };
      if (!Array.isArray(parsed.entries)) return true;
      if (parsed.entries.some(e => typeof e.target_path !== 'string' || e.target_path.startsWith('logos/resources/knowledge/'))) return true;
    } catch {
      return true;
    }
  }
  const dir = join(changePath, 'deltas', 'knowledge');
  try { if (existsSync(dir) && readdirSync(dir).length > 0) return true; } catch { return true; }
  if (!hasSpecCompleteMarker(changePath)) return false;
  try {
    const ctx = resolvePendingAmendContext(root, changePath);
    return ctx !== null && ctx.baseline.targets.some(t => t.path.startsWith('logos/resources/knowledge/'));
  } catch {
    return true;
  }
}

export function merge(slug?: string, format: OutputFormat = 'text', opts: { restoreDrift?: boolean } = {}) {
  // flow-marker-timestamps（§2.124.3）：命令入口、任何检查之前取开始时刻；只有首次合并落盘的记录会用到它
  const startedAt = mergeClockNow();
  const json = format === 'json';
  // JSON 模式下 stdout 只留 envelope：人读进度行改走 stderr。
  const out = json ? (line: string) => console.error(line) : (line: string) => console.log(line);
  const root = process.cwd();
  const configPath = join(root, 'logos', 'logos.config.json');

  if (!existsSync(configPath)) {
    console.error('Error: logos/logos.config.json not found.');
    console.error('Run `openlogos init` first to initialize the project.');
    process.exit(1);
  }

  if (!slug) {
    console.error('Error: Missing change proposal name.');
    console.error('Usage: openlogos merge <slug>');
    console.error('Example: openlogos merge add-remember-me');
    process.exit(1);
  }

  const changePath = join(root, 'logos', 'changes', slug);

  if (!existsSync(changePath)) {
    console.error(`Error: Change proposal '${slug}' not found.`);
    process.exit(1);
  }

  const locale = readLocale(root);

  // F2：显式 merge <slug> 必须与 active guard 一致——guard 指向另一个提案时拒绝，
  // 杜绝「guard 指向 B、却 merge A」绕过 A 的 UI 强制门。guard 缺失（纯 CLI/无提案态）不强制此项。
  const guard = readGuard(root);
  if (guard && typeof guard.activeChange === 'string' && guard.activeChange && guard.activeChange !== slug) {
    console.error(`Error: active guard 指向提案 '${guard.activeChange}'，与 merge 目标 '${slug}' 不一致。`);
    console.error('  拒绝 merge：请先切换到正确的活跃提案，或核对 slug。未生成 MERGE_PROMPT、未写 SPEC_MERGED。');
    process.exit(1);
  }

  // knowledge-direct-intake（功能规格 §2.103.4「事务」第 7 条）：本提案含知识 delta 时，准入与写入在企业知识
  // 排他锁内进行，与 `openlogos knowledge apply` 互斥；锁持有到进程退出。
  if (mergeMayWriteKnowledge(root, changePath) && holdKnowledgeLockForProcess(root) === 'busy') {
    console.error('Error: 另一个企业知识录入（openlogos knowledge apply / index）正在进行，等待排他锁超时。');
    console.error('  拒绝 merge：未生成 MERGE_PROMPT、未写 SPEC_MERGED。稍后重试。');
    process.exit(1);
  }

  // S39 apply 崩溃恢复：任何新 prompt/marker 或其它事务动作前，先把上一次闭包 apply
  // 收敛为全旧或已提交全新；journal 损坏/材料不足时 fail-closed 并保留诊断材料。
  const closureApplyRecovery = recoverBaselineClosureApply(root, changePath);
  if (!closureApplyRecovery.ok) {
    console.error(`Error: baseline closure apply 事务无法安全恢复：${closureApplyRecovery.error}`);
    console.error('  拒绝 merge：未生成新的 MERGE_PROMPT、未写 SPEC_MERGED、counter 或 index。');
    process.exit(1);
  }
  if (closureApplyRecovery.recovered === 'rolled_back') {
    out('  ↺ 检测到残留 baseline closure apply journal，已回滚至全旧一致态。');
  } else if (closureApplyRecovery.recovered === 'committed') {
    out('  ↺ 检测到已提交 baseline closure apply journal，后置状态完整，已清理恢复材料。');
  }

  // F1：崩溃恢复——在扫描 delta / 任何新校验或写入之前，先检测并消化残留 commit journal
  // （前滚补完或回滚到全有或全无态），避免后续 commitVerifiedPrototypes 删除恢复材料造成断链。
  const recovered = recoverCommitJournal(changePath);
  if (recovered === 'failed') {
    // 损坏/截断 journal、schema 非法、路径越界或恢复 I/O 失败 → fail closed：保留诊断材料、不继续新事务。
    console.error('Error: 检测到残留原型事务 journal 损坏/截断/路径越界，无法安全恢复到全有或全无态。');
    console.error(`  已保留 logos/changes/${slug}/${'UI_COMMIT_JOURNAL.json'} 及 staging/backup 供诊断；拒绝继续 merge（未生成 MERGE_PROMPT、未写 SPEC_MERGED）。`);
    process.exit(1);
  }
  if (recovered !== 'none') {
    out(`  ↺ 检测到残留原型事务 journal，已${recovered === 'rolled_forward' ? '前滚补完' : '回滚'}至一致态。`);
  }

  // 已完成规格阶段（含 legacy MERGED）：幂等或增量修正（§2.69.4），不进入首次合并路径。
  if (hasSpecCompleteMarker(changePath)) {
    // 历史 MERGE_PROMPT 回归模式（仅 0.13.x 测试、安装态永不启用）写的是无基线的旧形态 marker，
    // 该模式下保持原「已合并即返回」语义；增量修正只存在于生产合并路径。
    if (legacyMergeTestMode()) {
      out(`\n✓ ${t(locale, 'merge.alreadyMerged', { slug })}`);
      return;
    }
    runMergedProposal(root, changePath, slug, locale, json, out, opts.restoreDrift === true);
    return;
  }

  // S39 merge 纵深防御：任何 reset/UI commit/prompt/marker 写入之前，对已激活 on-touch 的提案
  // 重跑 change-lint 所消费的同一 ClosureEvaluator。legacy（无声明且 tasks 无模式）不得被 L9
  // §12.7 的 auto-reset 必须**先于**准入判定：提前填充的 [code] 正是本流程设计来自动自愈的状态
  // （幂等、旧内容备份到 CODE_AUTORESET、不阻断）。若把合规门放在自愈之前，就会拒绝流程本该
  // 自动修好的东西——那是真误伤，而非提案不合规（架构 §四十一.6.3）。
  resetCodeSection(changePath, 'merge', locale);

  // §2.51.2 / 架构 §四十一.6.1：merge 的准入判定**等于** change-lint 的完整结论。
  admitOrExit(root, changePath, slug, json);

  const deltasDir = join(changePath, 'deltas');
  let deltas: DeltaFile[];
  try {
    deltas = scanDeltas(deltasDir);
  } catch (e) {
    // r4 F7：delta 枚举/元数据 IO 错误 → 与 change-lint 同映射（artifact_unreadable），
    // 绝不把不可读产物投影成 no-delta 成功。
    if (e instanceof DeltaScanUnreadableError) {
      console.error(`Error: delta 产物不可读（artifact_unreadable）：logos/changes/${slug}/${e.entry.relativePath}：${e.entry.ioError}`);
      console.error('  拒绝 merge：未生成 MERGE_PROMPT、未写 SPEC_MERGED。修复文件权限/IO 后重试。');
      process.exit(1);
    }
    throw e;
  }

  // F4 R7 / F1 freshness：原型完整性门（键=持久化 PLAN_APPROVED provenance，不读会话 capability）。
  // F2 修复：强制门的**触发**不得依赖易失/可损坏的 guard——两条独立触发，取或：
  //   (a) 持久化 PLAN_APPROVED 已含「曾渲染」证据（full/partial）⇒ 无论 guard/module 能否解析都强制；
  //   (b) module-aware ui_impact 派生为真（module 经共享 resolver 解析）。
  // S35 code-r2 F1：本块必须先于 no-delta 早退——否则 `> module: ghost` + ui_impact:true 的无 delta 提案
  // 会在 resolver 与 UI 门执行前直接写入 SPEC_MERGED（module-aware 判定的提案须先完成 resolver）。
  const provClass = classifyProvenance(readPlanApproved(changePath));
  const hasUiProvenanceEvidence = provClass === 'full' || provClass === 'partial';
  // S35 code-r1 F1：模块归属经共享 proposal-context resolver（头优先 / 同 slug guard 回退 / 模块须在 yaml 注册）。
  const moduleCtx = resolveProposalModuleContext(root, changePath, slug);

  // F2（code-r2）+ S35 code-r1 F1：当提案「看起来是 UI-first」（声明 ui_impact:true 或 deltas 下存在
  // page-design 原型 HTML）但既无「曾渲染」provenance 证据、模块上下文又不可解析（含**模块不存在于
  // logos-project.yaml** 的未知模块）时，**无法确认是否 GUI 项目** → 不得静默按非 GUI 跳过强制门 → fail closed。
  const decl = readUiUxDeclaration(changePath);
  const protoDeltaDir = join(changePath, PROTOTYPE_DELTA_SUBPATH);
  const hasPrototypeHtml = existsSync(protoDeltaDir)
    && readdirSync(protoDeltaDir).some(f => f.endsWith('.html') && statSync(join(protoDeltaDir, f)).isFile());
  const looksUiFirst = decl.ui_impact === true || hasPrototypeHtml;
  if (looksUiFirst && !hasUiProvenanceEvidence && !moduleCtx.ok) {
    // §2.74.2：同属 provenance 观察面，降为告警——模块归属无法解析不影响合并本身的正确性。
    out(`  ⚠️  提案声明 ui_impact:true 或存在 page-design 原型，但模块归属无法解析（${moduleCtx.detail}）。`);
    out('      建议补 proposal.md 的 `> module:` 头（并确保模块已在 logos-project.yaml 注册）。');
  }

  const uiImpact = hasUiProvenanceEvidence
    || (moduleCtx.ok && deriveUiImpact(root, moduleCtx.moduleId, changePath));
  if (uiImpact) {
    // ① 命令级 pre-merge hash gate：堵直接调用绕过。full 失配/损坏、partial → fail closed（不生成 MERGE_PROMPT、不写 SPEC_MERGED）。
    // §2.74.2：原型 hash 对账是**审计性质的观察**（防「批准后漂移」），按 §10 不得出现在流程分支的
    // 条件里，故降为告警。诊断能力不减——`openlogos check-ui-hash-match` 单独运行仍如实报失配并非零退出。
    const hm = checkUiHashMatch(changePath);
    if (!hm.ok) {
      out(`  ⚠️  UI provenance 校验失败（${hm.cls}/${hm.code}）：${hm.detail ?? '批准后原型漂移或 provenance 不完整'}`);
      out('      如需修复：显式重入 plan 刷新 PLAN_APPROVED.hashes 后重跑 `openlogos check-ui-hash-match` 复核。');
    }
    // ② 原型正式字节由 commitVerifiedPrototypes 落盘。
    //    §12.3.1 约束 A：**正常分支**的调用点在下方 `prototypeHooks.afterPrepare`——安装态
    //    （无 OPENLOGOS_INTERNAL_*、NODE_ENV!=='test'）执行 `openlogos merge` 时必定被求值。
    //    此处仅保留历史 MERGE_PROMPT 回归路径（该路径不经 mergeDirect，故钩子不会触发）。
    if (legacyMergeTestMode()) {
      const commit = commitVerifiedPrototypes(changePath, root);
      if (!commit.ok) {
        for (const line of renderPrototypeSummary(gradePrototypeCommit(commit))) out(line);
      }
    }
  }

  // §12.3.3 写入阶段前置 + 材料保留：原型事务挂在 mergeDirect 的阶段钩子上——
  // 全部 canonical target 解析/合成/物质结果复验完成之后才提交原型（合成失败时原型根本不提交），
  // 且恢复材料保留到「规格原子落盘 + SPEC_MERGED 写入」均成功之后才清理。
  const prototypeOutcome: PrototypeCommitOutcome = { tier: 'skipped', committed: [] };
  const prototypeHooks: MergeDirectHooks = uiImpact && !legacyMergeTestMode()
    ? buildPrototypeHooks(changePath, root, slug, prototypeOutcome)
    : {};

  if (deltas.length === 0) {
    if (legacyMergeTestMode()) {
      writeFileSync(join(changePath, SPEC_MERGED_MARKER), noDeltaSpecMergedMarker());
      out(`\n✓ ${t(locale, 'merge.noDelta', { slug })}`);
      return;
    }
    const noDelta = runDirectMerge(root, changePath, slug, { hooks: prototypeHooks, json, startedAt });
    for (const line of renderPrototypeSummary(prototypeOutcome)) out(line);
    if (json) {
      console.log(JSON.stringify(makeEnvelope('merge', { ...noDelta, result: 'merged', invalidated_markers: [], amend: null, drift: null, commit_paths_edited: [] })));
      return;
    }
    out(`\n✓ ${t(locale, 'merge.noDelta', { slug })}`);
    if (noDelta) for (const line of renderCommitPaths(noDelta.commit_paths, [], locale)) out(line);
    return;
  }

  // F3：非法 .md delta 报错停下——绝不静默整份覆盖主文档、不写 SPEC_MERGED。
  // 收窄：仅 markdown 规格/skill delta 受此约束；`2-page-design/` 原型资产（.html）走整份落盘、不需段标记。
  // S35 显式语义收紧之二：经共享 validateMarkdownDelta，除段标记外同时拒绝模板骨架（占位字面量未替换）。
  const conservationSectionWriters = new Map<string, string[]>(); // code-r1 F1：`${targetRel}#${sectionLine}` → 写者列表
  for (const d of deltas) {
    if (d.relativePath.endsWith('.md') && !isPrototypeAsset(d.relativePath)) {
      const content = readFileSync(d.deltaPath, 'utf-8');
      const v = validateMarkdownDelta(content);
      if (v.missingSectionMarker) {
        console.error(`Error: 非法 delta（缺 ADDED/MODIFIED/REMOVED 段标记）：${d.relativePath}`);
        console.error('  绝不静默整份覆盖主文档；请补段标记后重试。未生成 MERGE_PROMPT、未写 SPEC_MERGED。');
        process.exit(1);
      }
      if (v.templateSkeleton) {
        console.error(`Error: 非法 delta（模板占位字面量未替换）：${d.relativePath}（${v.skeletonHits[0]}）`);
        console.error('  模板骨架 delta 会把占位内容写入主文档；请替换为真实内容后重试。未生成 MERGE_PROMPT、未写 SPEC_MERGED。');
        process.exit(1);
      }
      // S37 L8 条目守恒（merge-conservation-archive-audit）：与 change-lint L8 共享同一判据函数
      //（严禁第二份判据）。任一违规 → 非零退出、不生成 MERGE_PROMPT、不写任何 marker（与模板骨架拒绝同级）。
      // 目标主文档不存在（全新文档）无守恒义务。
      const targetRel = deltaTargetProjectPath(d.relativePath);
      if (targetRel) {
        const targetAbs = join(root, targetRel);
        if (existsSync(targetAbs)) {
          const targetContent = readFileSync(targetAbs, 'utf-8');
          // §2.73：条目守恒降级为警告——诊断照常逐条给出，但不再阻断合并。
          // 静默删除由 `openlogos verify` 的孤儿结果检查兜住（规格删了 ID 而测试还在跑即判不一致）。
          // 例外：锚不可解析是定位失败，`composeOpenLogosMarkdown` 在合成阶段仍会 fail-closed。
          for (const cv of evaluateDeltaConservation(content, targetContent, { knowledge: isKnowledgeTargetPath(targetRel) })) {
            out(`  ⚠️  [${cv.code}] ${d.relativePath}：${cv.message}`);
          }
          // code-r1 F1：跨 delta 文件的同一目标章节多写者 fail-closed（与 lint 共享同一解析辅助）
          for (const key of resolveModifiedSectionKeys(content, targetContent)) {
            const k = `${targetRel}#${key}`;
            conservationSectionWriters.set(k, [...(conservationSectionWriters.get(k) ?? []), d.relativePath]);
          }
        }
      }
    }
  }
  for (const [k, writers] of conservationSectionWriters) {
    if (writers.length < 2) continue;
    out(`  ⚠️  [delta_implicit_id_removal] 目标 ${k.split('#')[0]} 的同一章节被 ${writers.length} 个 delta 文件的 MODIFIED 写入（${writers.join('、')}）`
      + '——顺序应用下后写覆盖前写；每章节仅允许一个 MODIFIED 写者');
  }

  if (legacyMergeTestMode()) {
    const proposalPath = join(changePath, 'proposal.md');
    const proposalContent = existsSync(proposalPath) ? readFileSync(proposalPath, 'utf-8') : '(proposal.md not found)';
    const promptDeltas = uiImpact ? deltas.filter(d => !isPrototypeAsset(d.relativePath)) : deltas;
    if (promptDeltas.length === 0) {
      writeFileSync(join(changePath, SPEC_MERGED_MARKER), noDeltaSpecMergedMarker());
      out(`\n✓ ${t(locale, 'merge.noDelta', { slug })}`);
      return;
    }
    const promptContent = mergePromptTemplate(locale, slug, proposalContent, promptDeltas.map(d => ({
      relativePath: d.relativePath, deltaFullPath: relative(root, d.deltaPath), targetDir: d.targetDir,
    })));
    writeFileSync(join(changePath, 'MERGE_PROMPT.md'), promptContent);
    writeFileSync(join(changePath, 'MERGE_PROMPT_GENERATED'), '');
    out(`\n  ✓ logos/changes/${slug}/MERGE_PROMPT.md`);
    return;
  }

  const result = runDirectMerge(root, changePath, slug, { hooks: prototypeHooks, json, startedAt });
  if (json) {
    console.log(JSON.stringify(makeEnvelope('merge', {
      ...result, result: 'merged', invalidated_markers: [], amend: null, drift: null, commit_paths_edited: [],
    })));
    return;
  }

  out(`\n📋 ${t(locale, 'merge.summary')}`);
  out(t(locale, 'merge.proposal', { slug }));
  out(t(locale, 'merge.deltaCount', { count: String(deltas.length) }));
  for (const target of result.targets) {
    out(`    → ${target}`);
  }
  // §12.3.1 约束 B：原型落盘结果与 canonical target 同级可见，禁止静默。
  for (const line of renderPrototypeSummary(prototypeOutcome)) out(line);

  out(`\n  ✓ logos/changes/${slug}/${SPEC_MERGED_MARKER}（${result.target_count} 个 canonical target 一次性原子落盘）`);
  out(`  test_change_set: C=${result.test_change_set.changed_test_ids.length} R=${result.test_change_set.removed_test_ids.length}`);
  for (const line of renderCommitPaths(result.commit_paths, [], locale)) out(line);

  out(`\n${t(locale, 'merge.archiveHint', { slug })}\n`);
}
