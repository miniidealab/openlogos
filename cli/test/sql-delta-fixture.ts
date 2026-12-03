/**
 * fix-change-lint-delta-false-rejects 的 SQL / lint 用例共用夹具（切片 2 起）。
 * 一次性目录由调用方登记到自己的清理列表；本文件不持有全局状态。
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import BASELINE from './fixtures/s39-orchestration-baseline.json' with { type: 'json' };

export const SLUG = 'orch-fixture';
export const SCHEMA = 'logos/resources/database/schema.sql';
export const MIGRATION = 'logos/resources/database/migration-001-add-active.sql';

export const marker = (mode: 'CREATE' | 'MODIFY', target: string) =>
  (mode === 'CREATE' ? `## ADDED — ${target}（新文件，整文件）\n` : `## MODIFIED — ${target}（整文件替换）\n`);
export const sha256 = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');

export function put(root: string, rel: string, content: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
}

/** 「加列脚本」：注释里写有 CREATE TABLE 字样，可执行语句只有一条 ALTER TABLE。 */
export const ADD_COLUMN = [
  '-- migration: change a column; no CREATE TABLE needed',
  '-- rollback: remove the added column',
  'ALTER TABLE devices ADD COLUMN active INTEGER;',
  '',
].join('\n');

/** 「建表文件」：能通过五项结构检查，SQLite 空库可执行，PostgreSQL 可解析。 */
export const SCHEMA_SQL = [
  '-- migration: create devices',
  '-- rollback: drop table devices',
  'CREATE TABLE devices (',
  '  id INTEGER PRIMARY KEY,',
  '  name TEXT NOT NULL,',
  '  CONSTRAINT devices_name_unique UNIQUE (name)',
  ');',
  'CREATE INDEX idx_devices_name ON devices(name);',
  '',
].join('\n');

/** 「版本条件文本 A」：无条件加列 + 只在 8.4.0 起执行的建表。 */
export const CONDITIONAL_A = `${ADD_COLUMN}/*!80400 CREATE TABLE device_log (id INTEGER) */;\n`;
/** 「版本条件文本 B」：唯一的迁移语句写在版本条件注释里。 */
export const CONDITIONAL_B = [
  '-- migration: add an active flag',
  '-- rollback: remove the active column',
  '/*!80400 ALTER TABLE devices ADD COLUMN active INTEGER */;',
  '',
].join('\n');

/** `tech_stack.database` 的 YAML 片段：字符串为方言名；对象带可选版本。 */
export function databaseYaml(dialect: string, version?: string): string {
  return version === undefined
    ? `tech_stack:\n  database: ${dialect}\n`
    : `tech_stack:\n  database:\n    type: ${dialect}\n    version: "${version}"\n`;
}

/** 只为调用校验入口准备的最小项目根。 */
export function minimalProject(roots: string[], dialect: string, version?: string, targets: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'openlogos-sql-delta-'));
  roots.push(root);
  put(root, 'logos/logos-project.yaml',
    `project:\n  name: sql-delta\n${databaseYaml(dialect, version)}modules:\n  - id: core\n    name: Core\n    lifecycle: launched\n`);
  for (const [rel, content] of Object.entries(targets)) put(root, rel, content);
  return root;
}

const baseFiles = (): Record<string, string> =>
  (BASELINE.lintScenarios as unknown as Record<string, { files: Record<string, string> }>)['orch-legal'].files;

/**
 * 可通过 change-lint 并可真实 merge 的 launched 提案夹具（取自既有的编排夹具，去掉编排目标）。
 *   - `targets`：已合并的目标文件；
 *   - `deltas`：键为 `deltas/` 之下的相对路径，值为含控制行的完整 delta 内容。
 */
export function lintProject(roots: string[], opts: {
  dialect?: string; version?: string;
  targets?: Record<string, string>;
  deltas: Record<string, string>;
  /** 建成 git 仓库并提交全部内容（需要走 merge 修正路径的用例使用）。 */
  git?: boolean;
}): string {
  const base = baseFiles();
  const root = mkdtempSync(join(tmpdir(), 'openlogos-lint-delta-'));
  roots.push(root);
  for (const [rel, content] of Object.entries(base)) {
    if (rel.includes('scenario/core-auth.json')) continue;
    put(root, rel, content);
  }
  put(root, 'logos/logos-project.yaml',
    `project:\n  name: Lint Delta Fixture\n${databaseYaml(opts.dialect ?? 'sqlite', opts.version)}modules:\n  - id: core\n    name: Core\n    lifecycle: launched\nscenario_counter:\n  next_id: 40\nresource_index: []\n`);
  for (const [rel, content] of Object.entries(opts.targets ?? {})) put(root, rel, content);
  for (const [rel, content] of Object.entries(opts.deltas)) put(root, `logos/changes/${SLUG}/deltas/${rel}`, content);
  writeTasks(root, Object.keys(opts.deltas));
  // 合并基线把各目标首次合并之前的字节存为 git blob：修正路径要读回它，夹具必须是 git 仓库
  if (opts.git) {
    const run = (args: string[]) => {
      const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
      if (r.status !== 0) throw new Error(`git ${args.join(' ')} 失败：${r.stderr}`);
    };
    run(['init', '-q']);
    run(['add', '-A']);
    run(['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-q', '-m', 'fixture']);
  }
  return root;
}

/** 按当前的整文件 delta 清单重写夹具的 tasks.md（修正提案、增删 delta 之后调用）。 */
export function writeTasks(root: string, deltaRels: string[]): void {
  const lines = deltaRels.map(rel => `- [x] [MODIFY] \`deltas/${rel}\`：整文件 delta`).join('\n');
  const tasks = baseFiles()[`logos/changes/${SLUG}/tasks.md`]
    .replace('- [x] [MODIFY] `deltas/scenario/core-auth.json`：编排目标整文件替换\n', `${lines}\n`);
  if (!tasks.includes(lines)) throw new Error('夹具 tasks.md 的编排条目格式与预期不符');
  put(root, `logos/changes/${SLUG}/tasks.md`, tasks);
}
