import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { makeTempRoot, scaffoldProject, mockCwd } from './helpers.js';
import { inferResourceDesc } from '../src/lib/sync-resource-index.js';
import { syncResourceIndex } from '../src/lib/sync-resource-index.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('S18 Unit Tests — sync-resource-index inferResourceDesc', () => {

  /* ---- scenario overview ---- */

  it('UT-S18-01: infers desc for core-00-scenario-overview.md (zh)', () => {
    const desc = inferResourceDesc(
      'logos/resources/prd/3-technical-plan/2-scenario-implementation/core-00-scenario-overview.md',
      'zh',
    );
    expect(desc).not.toBeNull();
    expect(desc).toContain('场景实现概览');
  });

  it('UT-S18-02: infers desc for 00-scenario-overview.md without prefix (zh)', () => {
    const desc = inferResourceDesc(
      'logos/resources/prd/3-technical-plan/2-scenario-implementation/00-scenario-overview.md',
      'zh',
    );
    expect(desc).not.toBeNull();
    expect(desc).toContain('场景实现概览');
  });

  it('UT-S18-03: infers desc for payment-00-scenario-overview.md (en)', () => {
    const desc = inferResourceDesc(
      'logos/resources/prd/3-technical-plan/2-scenario-implementation/payment-00-scenario-overview.md',
      'en',
    );
    expect(desc).not.toBeNull();
    expect(desc).toContain('Scenario overview');
  });

  /* ---- scenario sequence diagrams ---- */

  it('UT-S18-04: infers desc for core-S01-cli-init.md (zh)', () => {
    const desc = inferResourceDesc(
      'logos/resources/prd/3-technical-plan/2-scenario-implementation/core-S01-cli-init.md',
      'zh',
    );
    expect(desc).not.toBeNull();
    expect(desc).toContain('S01');
    expect(desc).toContain('场景时序图');
  });

  it('UT-S18-05: infers desc for S01-cli-init.md without prefix (zh)', () => {
    const desc = inferResourceDesc(
      'logos/resources/prd/3-technical-plan/2-scenario-implementation/S01-cli-init.md',
      'zh',
    );
    expect(desc).not.toBeNull();
    expect(desc).toContain('S01');
  });

  it('UT-S18-06: infers desc for payment-S12-checkout.md (en)', () => {
    const desc = inferResourceDesc(
      'logos/resources/prd/3-technical-plan/2-scenario-implementation/payment-S12-checkout.md',
      'en',
    );
    expect(desc).not.toBeNull();
    expect(desc).toContain('S12');
    expect(desc).toContain('sequence diagram');
  });

  /* ---- test cases ---- */

  it('UT-S18-07: infers desc for core-S01-test-cases.md (zh)', () => {
    const desc = inferResourceDesc(
      'logos/resources/test/core-S01-test-cases.md',
      'zh',
    );
    expect(desc).not.toBeNull();
    expect(desc).toContain('S01');
    expect(desc).toContain('测试用例');
  });

  it('UT-S18-08: infers desc for S01-test-cases.md without prefix (zh)', () => {
    const desc = inferResourceDesc(
      'logos/resources/test/S01-test-cases.md',
      'zh',
    );
    expect(desc).not.toBeNull();
    expect(desc).toContain('S01');
  });

  it('UT-S18-09: infers desc for payment-S12-test-cases.md (en)', () => {
    const desc = inferResourceDesc(
      'logos/resources/test/payment-S12-test-cases.md',
      'en',
    );
    expect(desc).not.toBeNull();
    expect(desc).toContain('S12');
    expect(desc).toContain('test cases');
  });

  /* ---- other rules still work ---- */

  it('UT-S18-10: infers desc for architecture file (zh)', () => {
    const desc = inferResourceDesc(
      'logos/resources/prd/3-technical-plan/1-architecture/core-01-architecture-overview.md',
      'zh',
    );
    expect(desc).not.toBeNull();
    expect(desc).toContain('架构');
  });

  it('UT-S18-10b: infers desc for deployment plan file (zh)', () => {
    const desc = inferResourceDesc(
      'logos/resources/prd/3-technical-plan/3-deployment/core-01-deployment-plan.md',
      'zh',
    );
    expect(desc).not.toBeNull();
    expect(desc).toContain('部署方案');
    expect(desc).toContain('smoke');
  });

  it('UT-S18-10c: infers desc for smoke test cases (en)', () => {
    const desc = inferResourceDesc(
      'logos/resources/test/smoke/core-smoke-test-cases.md',
      'en',
    );
    expect(desc).not.toBeNull();
    expect(desc).toContain('smoke test cases');
  });

  it('UT-S18-11: returns null for unrecognized path', () => {
    const desc = inferResourceDesc('some/random/file.txt', 'zh');
    expect(desc).toBeNull();
  });

  it('UT-S18-12: infers desc for spec doc (en)', () => {
    const desc = inferResourceDesc('spec/module-naming-convention.md', 'en');
    expect(desc).not.toBeNull();
    expect(desc).toContain('spec');
  });

  it('UT-S18-13: 校验本仓 logos-project.yaml 场景计数器、场景列表与资源索引全部与工作树一致', () => {
    const yamlPath = join(REPO_ROOT, 'logos', 'logos-project.yaml');
    const doc = parseYaml(readFileSync(yamlPath, 'utf-8')) as {
      scenario_counter?: { next_id?: number };
      scenarios?: Array<{ id?: string }>;
      resource_index?: Array<{ path?: string; desc?: string }>;
      release_workflows?: Record<string, { references?: string[] }>;
    };

    const scenarios = doc.scenarios ?? [];
    const yamlIds = scenarios.map(s => String(s.id ?? ''));
    const yamlIdSet = new Set(yamlIds);
    expect(yamlIdSet.size, 'scenarios[] 中存在重复场景 ID').toBe(yamlIds.length);

    const scDir = join(REPO_ROOT, 'logos', 'resources', 'prd', '3-technical-plan', '2-scenario-implementation');
    const testDir = join(REPO_ROOT, 'logos', 'resources', 'test');
    const diskIds = new Set<string>();
    for (const file of [...readdirSync(scDir), ...readdirSync(testDir)]) {
      const m = file.match(/^core-(S\d+)-.+\.md$/);
      if (m) diskIds.add(m[1]);
    }
    const missingScenarios = [...diskIds].filter(id => !yamlIdSet.has(id)).sort();
    expect(missingScenarios, `磁盘已有场景未登记在 scenarios[]：${missingScenarios.join(', ')}`).toEqual([]);

    const allNums = [...diskIds, ...yamlIdSet]
      .map(id => Number(id.slice(1)))
      .filter(n => Number.isFinite(n));
    const maxScenarioNum = Math.max(...allNums);
    expect(doc.scenario_counter?.next_id).toBeGreaterThan(maxScenarioNum);

    const resourceIndex = doc.resource_index ?? [];
    expect(resourceIndex.length).toBeGreaterThan(0);
    const seenPaths = new Set<string>();
    const duplicates: string[] = [];
    const missingPaths: string[] = [];
    for (const entry of resourceIndex) {
      const p = String(entry.path ?? '');
      if (seenPaths.has(p)) duplicates.push(p);
      seenPaths.add(p);
      if (!p || !existsSync(join(REPO_ROOT, p))) missingPaths.push(p);
    }
    expect(duplicates, `resource_index 存在重复路径：${duplicates.join(', ')}`).toEqual([]);
    expect(missingPaths, `resource_index 存在失效路径：${missingPaths.join(', ')}`).toEqual([]);

    const missingWorkflowRefs: string[] = [];
    for (const wf of Object.values(doc.release_workflows ?? {})) {
      for (const ref of wf.references ?? []) {
        if (!existsSync(join(REPO_ROOT, ref))) missingWorkflowRefs.push(ref);
      }
    }
    expect(missingWorkflowRefs, `release_workflows 存在失效引用：${missingWorkflowRefs.join(', ')}`).toEqual([]);
  });
});

describe('S18 Scenario Tests — resource_index sync', () => {
  let root: string;
  let cleanup: () => void;
  let restoreCwd: () => void;

  beforeEach(() => {
    ({ root, cleanup } = makeTempRoot());
    scaffoldProject(root, { locale: 'zh' });
    restoreCwd = mockCwd(root);
  });

  afterEach(() => {
    restoreCwd();
    cleanup();
  });

  it('ST-S18-01: 补录 resource_index', () => {
    const testDir = join(root, 'logos', 'resources', 'test');
    mkdirSync(testDir, { recursive: true });
    writeFileSync(join(testDir, 'core-S99-test-cases.md'), '# demo');

    const result = syncResourceIndex(root, 'zh');
    expect(result.added).toBeGreaterThan(0);

    const yaml = readFileSync(join(root, 'logos', 'logos-project.yaml'), 'utf-8');
    expect(yaml).toContain('path: logos/resources/test/core-S99-test-cases.md');
    expect(yaml).toContain('测试用例');
  });
});
