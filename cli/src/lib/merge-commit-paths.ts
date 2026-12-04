/**
 * 合并后的规格提交清单与决策计数器对齐（bundle-assets-and-decision-sync，Team #32；功能规格 §2.127.2、§2.127.3，
 * `spec/cli-json-output.md`「openlogos merge 规格提交清单」）。
 *
 * - 规格提交清单 `commit_paths` 只取本次合并实际落盘的结果，并为每个路径记下本次落盘字节的摘要
 *   `commit_digests`，与 `SPEC_MERGED`（首次合并）或该次 `amendments` 记录同批持久化；
 * - `already-merged` 重试时取回最近一次持久化的清单，按摘要判定合并后被编辑的路径；
 * - 决策计数器在合并准备阶段与资源索引合成同一份 YAML 字节：`next_id = max(当前值, 最大 DXX + 1)`，只升不降。
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { withDecisionCounter } from './decision-record.js';

export const PROJECT_YAML_REL = 'logos/logos-project.yaml';
const DECISION_DIR_REL = 'logos/resources/decisions';
const DECISION_FILE_RE = /^[A-Za-z0-9][A-Za-z0-9_-]*-D(\d+)-[^/]+\.md$/;

const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');

/** `logos/resources/decisions/<module>-DXX-<slug>.md` 的编号；不是决策记录时返回 null。 */
export function decisionNumberOf(relPath: string): number | null {
  const normalized = relPath.replace(/\\/g, '/');
  if (!normalized.startsWith(`${DECISION_DIR_REL}/`)) return null;
  const name = normalized.slice(DECISION_DIR_REL.length + 1);
  if (name.includes('/')) return null;
  const m = DECISION_FILE_RE.exec(name);
  return m ? Number(m[1]) : null;
}

/** 合并后将落盘的最大决策编号：已落盘的决策记录 + 本次写出的目标。 */
export function maxLandedDecision(root: string, writtenTargets: string[]): number {
  let max = 0;
  const dir = join(root, ...DECISION_DIR_REL.split('/'));
  if (existsSync(dir)) {
    for (const name of readdirSync(dir)) {
      const n = decisionNumberOf(`${DECISION_DIR_REL}/${name}`);
      if (n !== null && n > max) max = n;
    }
  }
  for (const target of writtenTargets) {
    const n = decisionNumberOf(target);
    if (n !== null && n > max) max = n;
  }
  return max;
}

/**
 * 对齐决策计数器后的 YAML 文本：`next_id = max(当前值, 最大 DXX + 1)`，只升不降；当前值缺失按 1 计。
 * 不需要前移、没有决策记录或 YAML 无法解析时原样返回（不因计数器改变字节）。
 */
export function alignDecisionCounterText(text: string, root: string, writtenTargets: string[]): string {
  const max = maxLandedDecision(root, writtenTargets);
  if (max === 0) return text;
  let current = 1;
  try {
    const data = parse(text) as Record<string, unknown> | null;
    const raw = (data?.decision_counter as Record<string, unknown> | undefined)?.next_id;
    if (typeof raw === 'number' && Number.isInteger(raw) && raw > 0) current = raw;
  } catch {
    return text;
  }
  const target = max + 1;
  return target > current ? withDecisionCounter(text, target) : text;
}

export interface CommitRecord {
  commit_paths: string[];
  commit_digests: Record<string, string>;
}

/** 由「路径 → 本次落盘字节摘要」构造清单（升序去重）。 */
export function buildCommitRecord(digests: Map<string, string>): CommitRecord {
  const paths = [...digests.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const out: Record<string, string> = {};
  for (const p of paths) out[p] = digests.get(p)!;
  return { commit_paths: paths, commit_digests: out };
}

function asCommitRecord(value: unknown): CommitRecord | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (!Array.isArray(v.commit_paths) || !v.commit_paths.every(p => typeof p === 'string')) return null;
  const digests: Record<string, string> = {};
  if (v.commit_digests && typeof v.commit_digests === 'object' && !Array.isArray(v.commit_digests)) {
    for (const [k, d] of Object.entries(v.commit_digests as Record<string, unknown>)) if (typeof d === 'string') digests[k] = d;
  }
  return { commit_paths: [...v.commit_paths as string[]], commit_digests: digests };
}

/**
 * 最近一次成功合并持久化的清单：最后一条带 `commit_paths` 的 `amendments` 记录，没有则取顶层；
 * 都没有（本版之前写出的 SPEC_MERGED）返回空清单，不从 git 历史回推。
 */
export function latestCommitRecord(record: Record<string, unknown> | null): CommitRecord {
  if (!record) return { commit_paths: [], commit_digests: {} };
  const amendments = Array.isArray(record.amendments) ? record.amendments as unknown[] : [];
  for (let i = amendments.length - 1; i >= 0; i -= 1) {
    const rec = asCommitRecord(amendments[i]);
    if (rec) return rec;
  }
  return asCommitRecord(record) ?? { commit_paths: [], commit_digests: {} };
}

/** 清单中当前内容与持久化摘要不同（或已不存在）的路径；没有摘要的路径不判定。 */
export function editedCommitPaths(root: string, rec: CommitRecord): string[] {
  const edited: string[] = [];
  for (const path of rec.commit_paths) {
    const expected = rec.commit_digests[path];
    if (!expected) continue;
    const abs = join(root, ...path.split('/'));
    const actual = existsSync(abs) ? sha256(readFileSync(abs)) : null;
    if (actual !== expected) edited.push(path);
  }
  return edited;
}

/** 当前磁盘字节的摘要（文件不存在返回 null）。 */
export function diskDigest(root: string, path: string): string | null {
  const abs = join(root, ...path.split('/'));
  return existsSync(abs) ? sha256(readFileSync(abs)) : null;
}

const SAFE_ARG = /^[A-Za-z0-9_./@%+=:,-]+$/;
/** 可直接执行的暂存命令：`git add -f -- <清单>`（必要时为路径加单引号）。 */
export function gitAddHint(paths: string[]): string {
  return `git add -f -- ${paths.map(p => (SAFE_ARG.test(p) ? p : `'${p.replace(/'/g, `'\\''`)}'`)).join(' ')}`;
}

/** 文本输出：规格提交清单、暂存提示与「合并后已被编辑」提示。 */
export function renderCommitPaths(paths: string[], edited: string[], locale: string): string[] {
  if (paths.length === 0) return [];
  const en = locale === 'en';
  const lines = [en ? '\n  Spec commit list (stage exactly these paths, ignored files included):' : '\n  规格提交清单（只暂存这些路径，被 .gitignore 排除的也要入库）：'];
  for (const p of paths) lines.push(`    + ${p}`);
  lines.push(`  ${gitAddHint(paths)}`);
  for (const p of edited) {
    lines.push(en
      ? `  ⚠️  ${p} has been edited since the merge — review it against the merged version before committing`
      : `  ⚠️  ${p}：该文件在合并后已被编辑，请核对合并版本`);
  }
  return lines;
}
