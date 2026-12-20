/**
 * S19 — 按「目标环境」列筛选冒烟用例（smoke-filter-by-target-env，Team #38）。
 * 覆盖 UT-S19-138～UT-S19-143 与 ST-S19-42～ST-S19-44。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl。
 */
import { describe, it, expect, afterEach } from 'vitest';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTempRoot, scaffoldProject, registerCoreModule } from './helpers.js';
import {
  checkSmokeCoverage,
  extractSmokeAutoEntriesFromContent,
  filterSmokeIdsByEnv,
  smokeCaseMatchesEnv,
} from '../src/lib/smoke-coverage.js';
import { resolveSmokeCaseSet } from '../src/lib/smoke-scope.js';
import { collectSmokeData } from '../src/commands/smoke.js';
import type { EnvironmentDef } from '../src/lib/environments.js';

const CLI_ENTRY = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'dist', 'index.js');

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

function put(root: string, rel: string, content: string): void {
  const full = join(root, rel);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, 'utf-8');
}

function makeEnvDef(id: string, aliases: string[] = []): EnvironmentDef {
  return {
    id,
    name: id,
    tier: id === 'prod' || id === 'production' ? 'prod' : 'staging',
    aliases,
    description: null,
    url: null,
    health: null,
    version: null,
    secrets: [],
    deploy: null,
    promoteFrom: null,
    requireApproval: false,
    requireReleasePass: false,
    manualAcceptance: null,
    modules: null,
    source: 'repo',
    targetSha256: `sha256-${id}`,
  };
}

function runCliSmoke(cwd: string, args: string[]) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.startsWith('OPENLOGOS_SMOKE_') || key.startsWith('OPENLOGOS_DEPLOY_') || key.startsWith('OPENLOGOS_VERIFY_')) {
      delete env[key];
    }
  }
  const r = spawnSync(process.execPath, [CLI_ENTRY, 'smoke', ...args], {
    cwd,
    env,
    encoding: 'utf-8',
    timeout: 30_000,
    windowsHide: true,
  });
  return r;
}

describe('S19 Unit Tests — smoke 按「目标环境」列筛选', () => {
  it('UT-S19-138: 识别中英文「目标环境」列并拆分多环境词元与通配词', () => {
    const md = [
      '# Smoke Cases',
      '',
      '| ID | 描述 | 目标环境 | 预期 |',
      '|----|------|----------|------|',
      '| SMOKE-s-01 | 预发健康 | staging | ok |',
      '| SMOKE-m-02 | 双环境 | `staging / production` | ok |',
      '| SMOKE-m-03 | 逗号多环境 | test, prod | ok |',
      '| SMOKE-a-04 | 空目标环境 |  | ok |',
      '| SMOKE-a-05 | 通配中文 | 不限 | ok |',
      '| SMOKE-a-06 | 通配短横 | - | ok |',
      '',
      '| ID | Description | Target Environment | Expected |',
      '|----|-------------|-------------------|----------|',
      '| SMOKE-en-07 | prod only | production | ok |',
      '| SMOKE-en-08 | all envs | all | ok |',
      '',
      '| ID | 描述 | 预期 |',
      '|----|------|------|',
      '| SMOKE-nc-09 | 无目标环境列 | ok |',
    ].join('\n');

    const entries = new Map(extractSmokeAutoEntriesFromContent(md).map(e => [e.id, e.environments]));
    expect(entries.get('SMOKE-s-01')).toEqual(['staging']);
    expect(entries.get('SMOKE-m-02')).toEqual(['staging', 'production']);
    expect(entries.get('SMOKE-m-03')).toEqual(['test', 'prod']);
    expect(entries.get('SMOKE-a-04')).toBeNull();
    expect(entries.get('SMOKE-a-05')).toBeNull();
    expect(entries.get('SMOKE-a-06')).toBeNull();
    expect(entries.get('SMOKE-en-07')).toEqual(['production']);
    expect(entries.get('SMOKE-en-08')).toBeNull();
    expect(entries.get('SMOKE-nc-09')).toBeNull();
  });

  it('UT-S19-139: 跨表重置列索引不泄漏且人工行不入自动集合', () => {
    const md = [
      '| ID | 描述 | 目标环境 |',
      '|----|------|----------|',
      '| SMOKE-p-01 | 生产 | production |',
      '| SMOKE-m-01 [manual] | 人工 | production |',
      '',
      '| ID | 描述 | 预期结果 |',
      '|----|------|----------|',
      '| SMOKE-g-02 | 紧随其后的表没有目标环境列 | 返回 200 |',
    ].join('\n');

    const entries = extractSmokeAutoEntriesFromContent(md);
    expect(entries).toEqual([
      { id: 'SMOKE-g-02', environments: null },
      { id: 'SMOKE-p-01', environments: ['production'] },
    ]);
    // 即使在 staging 下，后表的 SMOKE-g-02 也不会把“返回 200”误当目标环境而排除。
    expect(filterSmokeIdsByEnv(md, { targetEnv: 'staging' })).toEqual(['SMOKE-g-02']);
  });

  it('UT-S19-140: 环境登记表别名归一化匹配与无登记表大小写不敏感匹配', () => {
    const registry: EnvironmentDef[] = [
      makeEnvDef('test', ['本地', '测试', 'local', 'local-global', 'staging']),
      makeEnvDef('prod', ['生产', 'production']),
    ];

    expect(smokeCaseMatchesEnv(['staging'], { targetEnv: 'test', environments: registry })).toBe(true);
    expect(smokeCaseMatchesEnv(['local-global'], { targetEnv: 'test', environments: registry })).toBe(true);
    expect(smokeCaseMatchesEnv(['production'], { targetEnv: 'test', environments: registry })).toBe(false);
    expect(smokeCaseMatchesEnv(['production'], { targetEnv: 'prod', environments: registry })).toBe(true);
    expect(smokeCaseMatchesEnv(['other-env'], { targetEnv: 'test', environments: registry })).toBe(false);
    expect(smokeCaseMatchesEnv(null, { targetEnv: 'test', environments: registry })).toBe(true);

    // 无登记表：大小写不敏感精确匹配
    expect(smokeCaseMatchesEnv(['Staging'], { targetEnv: 'staging', environments: null })).toBe(true);
    expect(smokeCaseMatchesEnv(['production'], { targetEnv: 'staging', environments: null })).toBe(false);
    // 未传 filter：不过滤
    expect(smokeCaseMatchesEnv(['production'], null)).toBe(true);
  });

  it('UT-S19-141: 多模块 resolveSmokeCaseSet 与目标环境筛选正交组合', () => {
    const { root, cleanup } = makeTempRoot();
    cleanups.push(cleanup);
    put(root, 'logos/resources/test/smoke/core-smoke-test-cases.md', [
      '| ID | 描述 | 目标环境 |',
      '|----|------|----------|',
      '| SMOKE-core-01 | core 预发 | staging |',
      '| SMOKE-core-02 | core 生产 | production |',
      '| SMOKE-core-03 | core 通用 |  |',
    ].join('\n'));
    put(root, 'logos/resources/test/smoke/web-smoke-test-cases.md', [
      '| ID | 描述 | 目标环境 |',
      '|----|------|----------|',
      '| SMOKE-web-01 | web 预发 | staging |',
      '| SMOKE-web-02 | web 生产 | production |',
    ].join('\n'));

    const res = resolveSmokeCaseSet(root, ['core', 'web'], 'web', [], ['web'], { targetEnv: 'staging' });
    expect(res.caseIds).toEqual(['SMOKE-web-01']);
    expect(res.allDefined).toEqual([
      'SMOKE-core-01', 'SMOKE-core-02', 'SMOKE-core-03', 'SMOKE-web-01', 'SMOKE-web-02',
    ]);
  });

  it('UT-S19-142: checkSmokeCoverage 按目标环境筛选提案变更 smoke 用例', () => {
    const { root, cleanup } = makeTempRoot();
    cleanups.push(cleanup);
    put(root, 'logos/.openlogos-guard', JSON.stringify({ activeChange: 'demo-env', module: 'core' }));
    put(root, 'logos/changes/demo-env/deltas/test/smoke/core-smoke-test-cases.md', [
      '## ADDED — 双环境',
      '| ID | 描述 | 目标环境 |',
      '|----|------|----------|',
      '| SMOKE-s-01 | 预发 | staging |',
      '| SMOKE-p-01 | 生产 | production |',
    ].join('\n'));
    put(root, 'scripts/smoke-demo.js', '// demo runner');
    put(root, 'logos/resources/verify/smoke-results.jsonl', JSON.stringify({
      id: 'SMOKE-s-01', status: 'pass', timestamp: new Date().toISOString(),
    }) + '\n');

    const stagingCheck = checkSmokeCoverage(root, {
      command: 'node scripts/smoke-demo.js',
      envFilter: { targetEnv: 'staging' },
    });
    expect(stagingCheck.changed_case_ids).toEqual(['SMOKE-s-01']);
    expect(stagingCheck.result).toBe('PASS');

    // 不传 envFilter（如 verify 阶段）：保留全部变更用例并检出 SMOKE-p-01 未覆盖
    const fullCheck = checkSmokeCoverage(root, { command: 'node scripts/smoke-demo.js' });
    expect(fullCheck.changed_case_ids).toEqual(['SMOKE-p-01', 'SMOKE-s-01']);
    expect(fullCheck.uncovered_case_ids).toEqual(['SMOKE-p-01']);
    expect(fullCheck.result).toBe('FAIL');
  });

  it('UT-S19-143: 非目标环境旧 runner skip 行经范围过滤不污染统计与覆盖率', () => {
    const { root, cleanup } = makeTempRoot();
    cleanups.push(cleanup);
    scaffoldProject(root, { locale: 'zh' });
    put(root, 'logos/resources/test/smoke/core-smoke-test-cases.md', [
      '| ID | 描述 | 目标环境 |',
      '|----|------|----------|',
      '| SMOKE-staging-01 | 预发健康 | staging |',
      '| SMOKE-prod-01 | 生产健康 | production |',
    ].join('\n'));
    put(root, 'logos/resources/verify/smoke-results.jsonl', [
      JSON.stringify({ id: 'SMOKE-staging-01', status: 'pass', target_environment: 'staging', timestamp: new Date().toISOString() }),
      JSON.stringify({ id: 'SMOKE-prod-01', status: 'skip', detail: 'non-target env', timestamp: new Date().toISOString() }),
    ].join('\n') + '\n');

    const data = collectSmokeData(root, 'staging', undefined, undefined, {
      envFilter: { targetEnv: 'staging' },
      deferReport: true,
    });
    expect(data.gate.result).toBe('PASS');
    expect(data.summary.defined_count).toBe(1);
    expect(data.summary.executed_count).toBe(1);
    expect(data.summary.passed_count).toBe(1);
    expect(data.summary.skipped_count).toBe(0);
    expect(data.summary.coverage_pct).toBe(100);
  });
});

describe('S19 Scenario Tests — 真实 CLI 按「目标环境」列筛选冒烟用例', () => {
  function setupS97Project(options: { includeLegacySkip?: boolean; prodOnlySpec?: boolean; proposalDelta?: boolean } = {}) {
    const { root, cleanup } = makeTempRoot();
    cleanups.push(cleanup);
    scaffoldProject(root, { locale: 'zh' });
    registerCoreModule(root, 'launched');
    put(root, 'logos/environments.yaml', [
      'schema_version: 1',
      'environments:',
      '  - id: staging',
      '    name: 预发',
      '    tier: staging',
      '    aliases: [预发]',
      '  - id: production',
      '    name: 生产',
      '    tier: prod',
      '    aliases: [prod, 生产]',
    ].join('\n') + '\n');

    const specLines = options.prodOnlySpec
      ? [
          '# core: 仅生产冒烟',
          '| ID | 描述 | 目标环境 |',
          '|----|------|----------|',
          '| SMOKE-prod-01 | 生产健康 | production |',
        ]
      : [
          '# core: 部署后冒烟测试用例',
          '| ID | 描述 | 目标环境 | 前置条件 | 操作 | 预期结果 |',
          '|----|------|----------|----------|------|----------|',
          '| SMOKE-prod-01 | 已部署代码健康 | production | 已按提交部署 | health | ok |',
          '| SMOKE-staging-01 | 预发已部署代码健康 | staging | 已按提交部署 | health | ok |',
          '| SMOKE-common-01 | 通用健康检查 |  | 已部署 | health | ok |',
        ];
    put(root, 'logos/resources/test/smoke/core-production-smoke-test-cases.md', specLines.join('\n') + '\n');

    const runnerScript = [
      'import { appendFileSync } from "node:fs";',
      'const env = process.env.OPENLOGOS_SMOKE_ENV || "unknown";',
      'const out = process.env.OPENLOGOS_SMOKE_RESULT_PATH || "logos/resources/verify/smoke-results.jsonl";',
      'const rows = [];',
      'if (env === "staging") {',
      '  rows.push({ id: "SMOKE-staging-01", status: "pass", target_environment: "staging", timestamp: new Date().toISOString() });',
      '  rows.push({ id: "SMOKE-common-01", status: "pass", target_environment: "staging", timestamp: new Date().toISOString() });',
      ...(options.includeLegacySkip
        ? ['  rows.push({ id: "SMOKE-prod-01", status: "skip", detail: "legacy skip without target_environment", timestamp: new Date().toISOString() });']
        : []),
      '} else if (env === "production") {',
      '  rows.push({ id: "SMOKE-prod-01", status: "pass", target_environment: "production", timestamp: new Date().toISOString() });',
      '  rows.push({ id: "SMOKE-common-01", status: "pass", target_environment: "production", timestamp: new Date().toISOString() });',
      '}',
      'for (const r of rows) appendFileSync(out, JSON.stringify(r) + "\\n");',
    ].join('\n');
    put(root, 'scripts/smoke-env-runner.mjs', runnerScript + '\n');

    put(root, 'logos/logos.config.json', JSON.stringify({
      name: 's97-fixture',
      locale: 'zh',
      aiTool: 'claude-code',
      smoke: {
        command: 'node scripts/smoke-env-runner.mjs',
        result_path: 'logos/resources/verify/smoke-results.jsonl',
        sandbox_mode: 'off',
      },
    }, null, 2));

    if (options.proposalDelta) {
      const slug = 'dual-env-change';
      put(root, 'logos/.openlogos-guard', JSON.stringify({ activeChange: slug, module: 'core' }));
      put(root, `logos/changes/${slug}/proposal.md`, [
        '# 变更提案：dual-env-change',
        '',
        '> module: core',
        '',
        '## 部署影响',
        '- 是否需要部署：是',
        '- 部署原因：双环境冒烟验证',
        '- 影响环境：staging',
        '- 是否涉及数据迁移：否',
        '- 是否需要回滚预案：否',
        '- 是否需要 smoke：是',
      ].join('\n') + '\n');
      put(root, `logos/changes/${slug}/tasks.md`, '# 实现任务\n\n## [delta]\n- [x] smoke\n\n## [code]\n- [x] impl\n\n## [deploy]\n- [x] deploy staging\n');
      put(root, `logos/changes/${slug}/SPEC_MERGED`, '{}');
      put(root, `logos/changes/${slug}/VERIFY_PASS`, '');
      put(root, `logos/changes/${slug}/DEPLOY_DONE`, JSON.stringify({
        environment: 'staging',
        ref: 'a'.repeat(40),
        ref_source: 'explicit',
        deploy_id: 'dep-1',
        recorded_at: new Date().toISOString(),
      }));
      put(root, `logos/changes/${slug}/deltas/test/smoke/core-production-smoke-test-cases.md`, [
        '## ADDED — 双环境变更',
        '| ID | 描述 | 目标环境 |',
        '|----|------|----------|',
        '| SMOKE-staging-01 | 预发 | staging |',
        '| SMOKE-prod-01 | 生产 | production |',
      ].join('\n'));
    }

    return root;
  }

  it('ST-S19-42: 真实 CLI 复现 S97 双环境冒烟，预发与生产分别只运行各自用例均 PASS', () => {
    const root = setupS97Project();

    const rStaging = runCliSmoke(root, ['--env', 'staging', '--format', 'json']);
    expect(rStaging.status, rStaging.stderr).toBe(0);
    const jStaging = JSON.parse(rStaging.stdout);
    expect(jStaging.data.gate.result).toBe('PASS');
    expect(jStaging.data.summary.defined_count).toBe(2);
    expect(jStaging.data.summary.passed_count).toBe(2);
    expect(jStaging.data.summary.coverage_pct).toBe(100);
    expect(jStaging.data.environment_evidence.env_evidence).toBe('declared');

    const rProd = runCliSmoke(root, ['--env', 'production', '--format', 'json']);
    expect(rProd.status, rProd.stderr).toBe(0);
    const jProd = JSON.parse(rProd.stdout);
    expect(jProd.data.gate.result).toBe('PASS');
    expect(jProd.data.summary.defined_count).toBe(2);
    expect(jProd.data.summary.passed_count).toBe(2);
    expect(jProd.data.summary.coverage_pct).toBe(100);
    expect(jProd.data.environment_evidence.env_evidence).toBe('declared');
  });

  it('ST-S19-43: 真实 CLI 提案含双环境 smoke delta 且兼容旧 runner 输出另一环境 skip 行', () => {
    const root = setupS97Project({ includeLegacySkip: true, proposalDelta: true });

    const r = runCliSmoke(root, ['--env', 'staging', '--format', 'json']);
    expect(r.status, r.stderr).toBe(0);
    const json = JSON.parse(r.stdout);
    expect(json.data.gate.result).toBe('PASS');
    expect(json.data.changed_cases).toEqual(['SMOKE-staging-01']);
    expect(json.data.summary.defined_count).toBe(2);
    expect(json.data.summary.skipped_count).toBe(0);
    expect(json.data.environment_evidence.env_evidence).toBe('declared');
    expect(existsSync(join(root, 'logos/changes/dual-env-change/SMOKE_PASS'))).toBe(true);
  });

  it('ST-S19-44: 真实 CLI 当前环境无任何适用自动用例时 fail-closed 报 NO_SMOKE_CASES', () => {
    const root = setupS97Project({ prodOnlySpec: true });

    const r = runCliSmoke(root, ['--env', 'staging', '--format', 'json']);
    expect(r.status).toBe(1);
    const err = JSON.parse(r.stderr);
    expect(err.error.code).toBe('NO_SMOKE_CASES');
  });
});
