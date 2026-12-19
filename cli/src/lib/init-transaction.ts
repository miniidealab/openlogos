import {
  chmodSync, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  realpathSync, rmSync, rmdirSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { renameWithRetry } from './fs-retry.js';

export interface FileState { bytes: Buffer; mode: number }
const equal = (a?: FileState, b?: FileState) => a && b
  ? a.bytes.equals(b.bytes) && a.mode === b.mode : a === b;

/** 逐段检查，不能让不存在的文件名掩盖祖先中的链接或大小写冲突。 */
export function checkedPath(root: string, rel: string): string {
  let path = root;
  for (const part of rel.split('/')) {
    if (!part || part === '.' || part === '..' || /[\\:\0]/.test(part)) throw new Error('非法目标路径：' + rel);
    if (existsSync(path) && readdirSync(path).some(n => n !== part && n.toLowerCase() === part.toLowerCase())) {
      throw new Error('目标大小写冲突：' + rel);
    }
    path = join(path, part);
    const st = lstatSync(path, { throwIfNoEntry: false });
    if (st?.isSymbolicLink()) throw new Error('目标路径包含链接：' + rel);
  }
  return path;
}

export function readState(root: string, rel: string): FileState | undefined {
  const path = checkedPath(root, rel);
  const st = lstatSync(path, { throwIfNoEntry: false });
  if (!st) return undefined;
  if (!st.isFile()) throw new Error('目标不是普通文件：' + rel);
  return { bytes: readFileSync(path), mode: st.mode & 0o777 };
}

function visit(root: string, rel: string, accept: (path: string, file: FileState) => void) {
  const path = checkedPath(root, rel);
  if (!existsSync(path)) return;
  if (lstatSync(path).isDirectory()) {
    for (const name of readdirSync(path)) visit(root, rel + '/' + name, accept);
  } else {
    accept(rel, readState(root, rel)!);
  }
}

function put(root: string, rel: string, file: FileState) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, file.bytes);
  chmodSync(target, file.mode);
}

const last = ['.agents/openlogos/manifest.json', 'logos/logos.config.json', 'logos/logos-project.yaml', 'logos/.openlogos-sync.json'];

/** 旧宿主在隔离目录内执行合并。仅提交本次有差异的文件，回滚时保留并发改动。 */
export function commitInit(root: string, seed: string[], expected: Map<string, FileState | undefined>,
  render: (stage: string) => void): void {
  root = realpathSync(root);
  const dir = mkdtempSync(join(root, '.openlogos-init-'));
  const stage = join(dir, 'project', basename(root));
  const before = new Map(expected);
  const after = new Map<string, FileState>();
  const committed: string[] = [];
  const created = new Set<string>();
  let target = '';
  try {
    mkdirSync(stage, { recursive: true });
    for (const rel of new Set(seed)) {
      visit(root, rel, (file, data) => {
        if (!before.has(file)) before.set(file, data);
        put(stage, file, data);
      });
    }
    render(stage);
    for (const entry of readdirSync(stage)) visit(stage, entry, (p, data) => after.set(p, data));
    const paths = [...new Set([...after.keys(), ...before.keys()])].sort((a, b) => last.indexOf(a) - last.indexOf(b));
    const check = (path: string, state?: FileState) => {
      target = path;
      if (!equal(state, readState(root, path))) throw new Error('文件已变化，请核对：' + path);
    };
    for (const path of paths) check(path, before.get(path));
    let verified = false;
    for (const path of paths) {
      if (!verified && last.includes(path)) {
        // 入口、说明和共用文件全部读回后，才允许提交归属、配置、生命周期和同步戳。
        for (const asset of paths) if (!last.includes(asset)) check(asset, after.get(asset));
        verified = true;
      }
      const old = before.get(path);
      const next = after.get(path);
      if (equal(old, next)) continue;
      target = path;
      const dest = checkedPath(root, path);
      check(path, old);
      if (old) put(join(dir, 'backup'), path, old);
      if (!next) unlinkSync(dest);
      else if (old) renameWithRetry(join(stage, path), dest);
      else {
        const first = mkdirSync(dirname(dest), { recursive: true });
        if (first) {
          for (let p = dirname(dest); p !== root; p = dirname(p)) {
            created.add(p);
            if (p === first) break;
          }
        }
        linkSync(join(stage, path), dest);
      }
      committed.push(path);
      check(path, next);
    }
    for (const path of paths) check(path, after.get(path));
  } catch (error) {
    const conflicts: string[] = [];
    for (const path of committed.reverse()) {
      try {
        if (!equal(readState(root, path), after.get(path))) { conflicts.push(path); continue; }
        const dest = join(root, path);
        if (before.get(path)) renameWithRetry(join(dir, 'backup', path), dest);
        else unlinkSync(dest);
      } catch { conflicts.push(path); }
    }
    for (const path of [...created].sort((a, b) => b.length - a.length)) {
      try { rmdirSync(path); } catch { /* 目录已有其他文件，保留 */ }
    }
    if (conflicts.length) throw new Error('提交失败：' + target + '。以下路径无法安全恢复：' + conflicts.join('、'), { cause: error });
    if (target) throw new Error('提交失败，已撤回本次写入：' + target + '。' + (error instanceof Error ? error.message : ''), { cause: error });
    throw error;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
