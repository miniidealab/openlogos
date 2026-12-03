/**
 * layered-decl-fail-and-flow-timeline 切片 3：放行「批准方案」门时写入批准时间（功能规格 §2.120.7；场景 S09 EX-9.72～EX-9.74）。
 * 用例 ID 与 logos/resources/test/core-S24-test-cases.md「S24 批准方案时间测试（layered-decl-fail-and-flow-timeline）」严格对齐：
 * UT-S24-37～UT-S24-41、ST-S24-16。
 * 夹具 PA：一次性 launched 项目（单模块 core），提案 pa-demo 处于 ready-to-delta；CLI 走本仓构建后的 cli/dist/index.js。
 * 测试结果由全局 OpenLogos reporter（vitest.config.ts 注册）写入 logos/resources/verify/test-results.jsonl。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stringify as stringifyYaml } from 'yaml';
import { makeTempRoot, scaffoldProject, withCompleteClarification } from './helpers.js';
import { classifyProvenance, readPlanApproved, writePlanApprovedMarker } from '../src/lib/ui-provenance.js';

vi.setConfig({ testTimeout: 120_000 });

const CLI = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'dist', 'index.js');
const SLUG = 'pa-demo';
const REQ_DOC = 'logos/resources/prd/1-product-requirements/core-01-requirements.md';
const REQ_DELTA = 'deltas/prd/1-product-requirements/core-01-requirements.md';
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

const PROPOSAL = withCompleteClarification([
  `# 变更提案：${SLUG}`, '', '## 变更原因', '需要新能力。', '', '## 变更类型', '需求级', '',
  '## 变更范围', '- 影响的需求文档：core-01-requirements', '', '## 部署影响',
  '- 是否需要部署：否', '- 部署原因：说明', '- 影响环境：无',
  '- 是否涉及数据迁移：否', '- 是否需要回滚预案：否', '- 是否需要 smoke：否', '',
  '## 变更概述', '新增一条需求。',
  '', '## 复用测试 ID', '', '- UT-S24-23 — 回归覆盖',
].join('\n'));
const TASKS_UNSTARTED = `# 任务\n\n## [delta] 规格变更\n- [ ] 产出 \`${REQ_DELTA}\` — 新增需求\n`;

interface Pa { root: string; dir: string; planPath: string; auditPath: string }

/** 夹具 PA：launched 单模块项目，活跃提案 pa-demo 处于 ready-to-delta，没有 delta 文件与 PLAN_APPROVED。 */
function pa(): Pa {
  const { root, cleanup } = makeTempRoot();
  cleanups.push(cleanup);
  scaffoldProject(root);
  writeFileSync(join(root, 'logos', 'logos-project.yaml'), stringifyYaml({
    modules: [{ id: 'core', name: 'Core', lifecycle: 'launched' }],
    deployment_gates: { core: { deployment_required: false, smoke_required: false } },
  }, { lineWidth: 0 }));
  writeFileSync(join(root, 'logos', '.openlogos-guard'),
    JSON.stringify({ activeChange: SLUG, module: 'core', createdAt: '2026-12-03T00:00:00.000Z' }));
  const dir = join(root, 'logos', 'changes', SLUG);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'proposal.md'), PROPOSAL);
  writeFileSync(join(dir, 'tasks.md'), TASKS_UNSTARTED);
  mkdirSync(join(root, 'logos/resources/test'), { recursive: true });
  writeFileSync(join(root, 'logos/resources/test/core-S24-test-cases.md'), '| ID | 用例 |\n|---|---|\n| UT-S24-23 | 回归 |\n');
  mkdirSync(dirname(join(root, REQ_DOC)), { recursive: true });
  writeFileSync(join(root, REQ_DOC), '# 需求\n\n## 一、既有需求\n\n既有内容。\n');
  return { root, dir, planPath: join(dir, 'PLAN_APPROVED'), auditPath: join(dir, 'GATE_AUTO_PASSED') };
}

function cli(f: Pa, args: string[]) {
  const r = spawnSync(process.execPath, [CLI, ...args], {
    cwd: f.root, encoding: 'utf8', timeout: 60_000, env: { ...process.env, OPENLOGOS_INTERNAL_LEGACY_MERGE_APPLY: undefined },
  });
  const line = (r.stdout ?? '').split('\n').reverse().find(l => l.trim().startsWith('{'));
  let data: any = null;
  try { data = line ? JSON.parse(line).data : null; } catch { data = null; }
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', data };
}
const auto = (f: Pa) => cli(f, ['next', '--auto', '--format', 'json']);
const planAuditLines = (f: Pa): string[] => (existsSync(f.auditPath) ? readFileSync(f.auditPath, 'utf8').split('\n').filter(Boolean) : [])
  .filter(l => JSON.parse(l).gate_id === 'plan-exit');

describe('S24 批准方案时间 — 单元测试', () => {
  it('UT-S24-37: next --auto 放行 plan-exit 时写入带批准时间的 PLAN_APPROVED', () => {
    const f = pa();
    const t0 = Date.now();
    const r = auto(f);
    const t1 = Date.now();
    expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(0);
    expect(r.data.gate_auto_passed).toBe(true);
    expect(r.data.proposal_step).toBe('delta-writing');
    expect(r.data.modules[0].next_node?.id).toBe('write-delta');
    const text = readFileSync(f.planPath, 'utf8');
    expect(text.endsWith('\n')).toBe(true);
    expect(text.trimEnd().includes('\n')).toBe(false);
    const body = JSON.parse(text);
    expect(Object.keys(body).sort()).toEqual(['approved_at', 'schema']);
    expect(body.schema).toBe('openlogos/plan-approved@1');
    expect(body.approved_at).toMatch(ISO_RE);
    const at = Date.parse(body.approved_at);
    expect(at).toBeGreaterThanOrEqual(t0);
    expect(at).toBeLessThanOrEqual(t1);
  });

  it('UT-S24-38: 已存在的空 PLAN_APPROVED 不被改写', () => {
    const f = pa();
    expect(auto(f).status).toBe(0);
    writeFileSync(f.planPath, '');
    const mtime = statSync(f.planPath).mtimeMs;
    const r = auto(f);
    expect(r.status, r.stderr).toBe(0);
    expect(statSync(f.planPath).size).toBe(0);
    expect(statSync(f.planPath).mtimeMs).toBe(mtime);
    expect(r.data.proposal_step).toBe('delta-writing');
  });

  it('UT-S24-39: 已存在的 UI provenance body 不被改写', () => {
    const { root, cleanup } = makeTempRoot();
    cleanups.push(cleanup);
    const body = JSON.stringify({ ui_prototype_rendered: true, pages: ['core-01-home.html'], hashes: { 'core-01-home.html': 'a'.repeat(64) } });
    const path = join(root, 'PLAN_APPROVED');
    writeFileSync(path, body);
    const before = readFileSync(path);
    writePlanApprovedMarker(root);
    expect(readFileSync(path).equals(before)).toBe(true);
  });

  it('UT-S24-40: 带批准时间的 body 判为 legacy，状态派生不变', () => {
    const f = pa();
    expect(auto(f).status).toBe(0);
    const prov = readPlanApproved(f.dir);
    expect(prov.present).toBe(true);
    expect(prov.empty).toBe(false);
    expect(prov).not.toHaveProperty('ui_prototype_rendered');
    expect(prov.malformed).not.toBe(true);
    expect(classifyProvenance(prov)).toBe('legacy');
    // 与空文件时相同
    const { root, cleanup } = makeTempRoot();
    cleanups.push(cleanup);
    writeFileSync(join(root, 'PLAN_APPROVED'), '');
    expect(classifyProvenance(readPlanApproved(root))).toBe('legacy');
    const st = cli(f, ['status', '--format', 'json']);
    expect(st.status, st.stderr).toBe(0);
    const ac = st.data.modules.find((m: any) => m.active_change)?.active_change;
    expect(ac.plan_state.plan_approved).toBe(true);
    expect(ac.plan_state.plan_gate_pending).toBe(false);
  });

  it('UT-S24-41: 重复放行不改写批准时间、不追加审计', () => {
    const f = pa();
    expect(auto(f).status).toBe(0);
    const before = readFileSync(f.planPath);
    expect(planAuditLines(f)).toHaveLength(1);
    expect(auto(f).status).toBe(0);
    expect(readFileSync(f.planPath).equals(before)).toBe(true);
    expect(planAuditLines(f)).toHaveLength(1);
  });
});

describe('S24 批准方案时间 — 场景测试', () => {
  it('ST-S24-16: 批准时间早于合并完成时间，合并不改写批准记录', () => {
    const f = pa();
    // ① 放行 plan-exit
    const r = auto(f);
    expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(0);
    expect(r.data.proposal_step).toBe('delta-writing');
    const approved = readFileSync(f.planPath);
    // ② 产出 delta 并勾选
    mkdirSync(dirname(join(f.dir, REQ_DELTA)), { recursive: true });
    writeFileSync(join(f.dir, REQ_DELTA), '## ADDED — 二、新增需求\n\n新增内容。\n');
    writeFileSync(join(f.dir, 'tasks.md'), TASKS_UNSTARTED.replace('- [ ]', '- [x]'));
    // ③ merge
    const merge = cli(f, ['merge', SLUG]);
    expect(merge.status, `${merge.stdout}\n${merge.stderr}`).toBe(0);
    expect(existsSync(join(f.dir, 'SPEC_MERGED'))).toBe(true);
    // ④ 批准记录不变，批准时间早于合并完成时间
    expect(readFileSync(f.planPath).equals(approved)).toBe(true);
    const approvedAt = Date.parse(JSON.parse(approved.toString('utf8')).approved_at);
    const merged = JSON.parse(readFileSync(join(f.dir, 'SPEC_MERGED'), 'utf8'));
    expect(approvedAt).toBeLessThan(Date.parse(merged.completed_at));
  });
});
