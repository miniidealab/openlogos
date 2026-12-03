/**
 * 夹具 `PM`（fix-change-lint-delta-false-rejects 切片 4）：一次性目录中的 launched GUI 项目。
 *   - `logos/logos-project.yaml` 登记 `core`（desktop）与 `mobile`（mobile）两个模块；
 *   - 页面设计目录已有旧的 `mobile-01-app-prototype.html`；
 *   - 活跃提案归属 `core`，「UI/UX 变更声明」`ui_impact: true`、`design_system_mode: fallback` 并填有原因；
 *   - 批准记录 `PLAN_APPROVED` 含 `pages` 与 `hashes`（与页面目录产出的原型一致）；
 *   - 另有一份可合并的 Markdown 测试规格 delta，使提案能经真实的 `merge` 落盘。
 * 形态沿用既有原型落盘用例（s09-merge-prototype-install-path）的夹具。
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { makeTempRoot, mergeAdmissibleProposal, registerCoreModule, scaffoldProject } from './helpers.js';
import { PROTOTYPE_DELTA_SUBPATH, PROTOTYPE_RESOURCE_SUBPATH } from '../src/lib/ui-provenance.js';

export const MOBILE_PROTO = 'mobile-01-app-prototype.html';
export const OLD_MOBILE = '<h1>mobile old</h1>\n';
export const NEW_MOBILE = '<h1>mobile new</h1>\n<p>device limit</p>\n';
export const SPEC_REL = 'logos/resources/test/core-S99-test-cases.md';
export const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export const TWO_MODULES_YAML = (extra = '') => [
  'project:', '  name: pm-fixture',
  extra.trimEnd(),
  'modules:',
  '  - id: core', '    name: Core', '    lifecycle: launched', '    product_type: desktop',
  '  - id: mobile', '    name: Mobile', '    lifecycle: launched', '    product_type: mobile',
  '',
].filter((line, i) => !(i === 2 && line === '')).join('\n');

const BASELINE_SPEC = ['# core-S99 测试用例', '', '## 一、既有用例', '', '| ID | 用例 |', '|---|---|', '| UT-S99-01 | 既有 |', ''].join('\n');
const SPEC_DELTA = ['## MODIFIED — 一、既有用例', '', '| ID | 用例 |', '|---|---|', '| UT-S99-01 | 既有 |', '| UT-S99-02 | 新增 |', ''].join('\n');

export interface PmOptions {
  slug?: string;
  /** 页面目录产出的原型（basename → 内容）。缺省为新的 mobile 原型。 */
  prototypes?: Record<string, string>;
  /** 声明清单中的 prototype；缺省与 `prototypes` 的键相同。 */
  declared?: string[];
  /** 批准记录的 pages / hashes 键；缺省与 `prototypes` 相同。传 null 表示写空的 PLAN_APPROVED。 */
  approved?: Record<string, string> | null;
  /** 写入 `logos-project.yaml` 的 `tech_stack` 等附加段（YAML 文本）。 */
  projectExtra?: string;
  /** 已合并的其他目标文件（相对项目根 → 内容）。 */
  targets?: Record<string, string>;
  /** 另外的整文件 delta（`deltas/` 之下的相对路径 → 含控制行的内容）。 */
  deltas?: Record<string, string>;
}

export interface PmFixture { root: string; dir: string; slug: string; protoDir: string; resourceDir: string }

export function put(root: string, rel: string, content: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
}

export function createPm(cleanups: Array<() => void>, opts: PmOptions = {}): PmFixture {
  const slug = opts.slug ?? 'proto-prefix';
  const prototypes = opts.prototypes ?? { [MOBILE_PROTO]: NEW_MOBILE };
  const declared = opts.declared ?? Object.keys(prototypes);
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  scaffoldProject(root, { locale: 'zh' });
  registerCoreModule(root);
  put(root, 'logos/logos-project.yaml', TWO_MODULES_YAML(opts.projectExtra ?? ''));
  put(root, 'logos/.openlogos-guard', JSON.stringify({ activeChange: slug, module: 'core', createdAt: '2026-12-03T00:00:00.000Z' }));

  const dir = join(root, 'logos', 'changes', slug);
  const pagesYaml = declared.map((n, i) => `  - id: p${i}\n    prototype: ${JSON.stringify(n)}\n    description: page ${i}`).join('\n');
  const uiBlock = [
    '', '## UI/UX 变更声明', '', '```yaml',
    'ui_impact: true', 'design_system_mode: fallback', 'design_system_fallback_reason: "夹具：不使用设计系统"',
    declared.length > 0 ? `pages:\n${pagesYaml}` : 'pages: []',
    '```', '',
  ].join('\n');
  put(root, `logos/changes/${slug}/proposal.md`,
    mergeAdmissibleProposal(slug, 'core').replace(/\n## 决策澄清/, `${uiBlock}\n## 决策澄清`));
  const deltaRels = ['test/core-S99-test-cases.md', ...Object.keys(opts.deltas ?? {})];
  put(root, `logos/changes/${slug}/tasks.md`, [
    '# 实现任务', '', '## [delta] 规格变更', '',
    ...deltaRels.map(rel => `- [x] 产出 delta 文件到 \`deltas/${rel}\` — 夹具`),
    '', '## [code] 代码实现', '',
  ].join('\n'));

  const protoDir = join(dir, PROTOTYPE_DELTA_SUBPATH);
  mkdirSync(protoDir, { recursive: true });
  for (const [name, content] of Object.entries(prototypes)) writeFileSync(join(protoDir, name), content);
  if (opts.approved !== null) {
    const approved = opts.approved ?? prototypes;
    writeFileSync(join(dir, 'PLAN_APPROVED'), `${JSON.stringify({
      ui_prototype_rendered: true,
      pages: Object.keys(approved),
      hashes: Object.fromEntries(Object.entries(approved).map(([name, content]) => [name, sha(content)])),
    }, null, 2)}\n`);
  } else {
    writeFileSync(join(dir, 'PLAN_APPROVED'), '');
  }

  const resourceDir = join(root, PROTOTYPE_RESOURCE_SUBPATH);
  mkdirSync(resourceDir, { recursive: true });
  writeFileSync(join(resourceDir, MOBILE_PROTO), OLD_MOBILE);

  put(root, `logos/changes/${slug}/deltas/test/core-S99-test-cases.md`, SPEC_DELTA);
  put(root, SPEC_REL, BASELINE_SPEC);
  for (const [rel, content] of Object.entries(opts.targets ?? {})) put(root, rel, content);
  for (const [rel, content] of Object.entries(opts.deltas ?? {})) put(root, `logos/changes/${slug}/deltas/${rel}`, content);
  return { root, dir, slug, protoDir, resourceDir };
}
