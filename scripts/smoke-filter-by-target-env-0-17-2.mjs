#!/usr/bin/env node
// 验证本机 test 环境安装的 0.17.2 包：按 smoke 规格表「目标环境」列筛选当前环境用例及兼容旧 skip 行。
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { recordSmokeNotApplicable, smokeResultPath } from './lib/smoke-not-applicable.mjs';
import { resolveGlobalEntry } from './smoke-verify-git-local-only.js';

const slug = 'smoke-filter-by-target-env';
const version = '0.17.2';
const caseId = 'SMOKE-core-480';

const text = file => readFileSync(file, 'utf8');
const json = file => JSON.parse(text(file));
const digest = file => createHash('sha256').update(readFileSync(file)).digest('hex');

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function put(root, rel, content) {
  const full = join(root, rel);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, 'utf8');
}

function deployment(root) {
  const ledger = join(root, 'logos/.openlogos-runtime/deployments.jsonl');
  const receipt = json(join(root, 'logos/.openlogos-runtime/local-install/last-deploy.json'));
  const rows = text(ledger).split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
  const last = rows.filter(row => row.kind === 'deploy' && row.environment === 'test' && row.result === 'done').at(-1);
  check(
    last?.slug === slug && last.rollback !== true && last.deploy_id && last.deploy_id === receipt.deploy_id
      && last.ref && last.ref === receipt.ref && receipt.result === 'done' && receipt.environment === 'test',
    '部署账本与本次 test 回执不匹配',
  );
  const { entry } = resolveGlobalEntry();
  check(
    entry && entry === receipt.entry_realpath && digest(entry) === receipt.candidate_entry_sha256
      && receipt.candidate_version === version && json(join(root, 'cli/package.json')).version === version,
    '全局入口、制品摘要或候选版本不符',
  );
  return { entry, deployId: last.deploy_id };
}

function runSmoke(root) {
  const start = Date.now();
  const output = smokeResultPath(root);
  mkdirSync(dirname(output), { recursive: true });
  const evidence = [];
  let tmp;
  let error;

  try {
    const { entry, deployId } = deployment(root);
    evidence.push(`deploy_id=${deployId}`, `version=${version}`, `entry_sha256=${digest(entry)}`);

    const pkgDir = dirname(dirname(entry));
    check(
      json(join(pkgDir, 'package.json')).name === '@miniidealab/openlogos'
        && json(join(pkgDir, 'package.json')).version === version
        && json(join(pkgDir, 'asset-manifest.json')).version === version,
      '全局安装包元数据版本不符',
    );

    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'openlogos-smoke-env-filter-')));
    const projectDir = join(tmp, 'proj');
    const isolatedHome = join(tmp, 'home');
    mkdirSync(projectDir, { recursive: true });
    mkdirSync(isolatedHome, { recursive: true });

    const env = {
      ...process.env,
      HOME: isolatedHome,
      USERPROFILE: isolatedHome,
    };
    for (const key of Object.keys(env)) {
      if (
        key.startsWith('OPENLOGOS_SMOKE_')
        || key.startsWith('OPENLOGOS_DEPLOY_')
        || key.startsWith('OPENLOGOS_VERIFY_')
      ) {
        delete env[key];
      }
    }

    const cli = (...args) => {
      const res = spawnSync(process.execPath, [entry, ...args], {
        cwd: projectDir,
        env,
        encoding: 'utf8',
        timeout: 30_000,
        windowsHide: true,
      });
      check(res.status === 0, `openlogos ${args.join(' ')} 失败（exit=${res.status}）：${res.stderr || res.stdout}`);
      return res.stdout;
    };

    check(cli('--version').trim() === version, '全局 CLI --version 与预期不符');

    put(projectDir, 'logos/logos-project.yaml', [
      'project:',
      '  name: s97-smoke-fixture',
      'modules:',
      '  - id: core',
      '    name: 核心',
      '    lifecycle: launched',
    ].join('\n') + '\n');
    put(projectDir, 'logos/environments.yaml', [
      'schema_version: 1',
      'environments:',
      '  - id: staging',
      '    name: 预发',
      '    tier: staging',
      '  - id: production',
      '    name: 生产',
      '    tier: prod',
      '    aliases: [prod]',
    ].join('\n') + '\n');
    put(projectDir, 'logos/resources/test/smoke/core-production-smoke-test-cases.md', [
      '# core: 部署后冒烟测试用例',
      '| ID | 描述 | 目标环境 | 预期结果 |',
      '|----|------|----------|----------|',
      '| SMOKE-prod-01 | 生产健康 | production | ok |',
      '| SMOKE-staging-01 | 预发健康 | staging | ok |',
      '| SMOKE-common-01 | 通用健康 |  | ok |',
    ].join('\n') + '\n');

    const writeRunner = legacySkip => {
      put(projectDir, 'scripts/smoke-runner.mjs', [
        'import { appendFileSync } from "node:fs";',
        'const env = process.env.OPENLOGOS_SMOKE_ENV || "";',
        'const out = process.env.OPENLOGOS_SMOKE_RESULT_PATH || "logos/resources/verify/smoke-results.jsonl";',
        'const rows = [];',
        'if (env === "staging") {',
        '  rows.push({ id: "SMOKE-staging-01", status: "pass", target_environment: "staging", timestamp: new Date().toISOString() });',
        '  rows.push({ id: "SMOKE-common-01", status: "pass", target_environment: "staging", timestamp: new Date().toISOString() });',
        ...(legacySkip ? ['  rows.push({ id: "SMOKE-prod-01", status: "skip", detail: "other env", timestamp: new Date().toISOString() });'] : []),
        '} else if (env === "production") {',
        '  rows.push({ id: "SMOKE-prod-01", status: "pass", target_environment: "production", timestamp: new Date().toISOString() });',
        '  rows.push({ id: "SMOKE-common-01", status: "pass", target_environment: "production", timestamp: new Date().toISOString() });',
        '}',
        'for (const r of rows) appendFileSync(out, JSON.stringify(r) + "\\n");',
      ].join('\n') + '\n');
    };

    put(projectDir, 'logos/logos.config.json', JSON.stringify({
      name: 's97-smoke-fixture',
      locale: 'zh',
      aiTool: 'claude-code',
      smoke: {
        command: 'node scripts/smoke-runner.mjs',
        result_path: 'logos/resources/verify/smoke-results.jsonl',
        sandbox_mode: 'off',
      },
    }, null, 2));

    writeRunner(false);
    const stagingRes = JSON.parse(cli('smoke', '--env', 'staging', '--format', 'json'));
    check(
      stagingRes.data?.gate?.result === 'PASS'
        && stagingRes.data?.summary?.defined_count === 2
        && stagingRes.data?.summary?.coverage_pct === 100
        && stagingRes.data?.environment_evidence?.env_evidence === 'declared',
      `staging 冒烟结果异常：${JSON.stringify(stagingRes.data?.summary)}`,
    );
    evidence.push('staging=PASS(2/2)');

    const prodRes = JSON.parse(cli('smoke', '--env', 'production', '--format', 'json'));
    check(
      prodRes.data?.gate?.result === 'PASS'
        && prodRes.data?.summary?.defined_count === 2
        && prodRes.data?.summary?.coverage_pct === 100
        && prodRes.data?.environment_evidence?.env_evidence === 'declared',
      `production 冒烟结果异常：${JSON.stringify(prodRes.data?.summary)}`,
    );
    evidence.push('production=PASS(2/2)');

    writeRunner(true);
    const legacyRes = JSON.parse(cli('smoke', '--env', 'staging', '--format', 'json'));
    check(
      legacyRes.data?.gate?.result === 'PASS'
        && legacyRes.data?.summary?.defined_count === 2
        && legacyRes.data?.summary?.skipped_count === 0
        && legacyRes.data?.environment_evidence?.env_evidence === 'declared',
      `兼容旧 skip 行结果异常：${JSON.stringify(legacyRes.data?.summary)}`,
    );
    evidence.push('legacy_skip_compat=PASS');
  } catch (e) {
    error = e?.message || String(e);
  } finally {
    try {
      if (tmp) rmSync(tmp, { recursive: true, force: true });
    } catch {
      error = error || '清理临时目录失败';
    }
  }

  const row = {
    id: caseId,
    status: error ? 'fail' : 'pass',
    timestamp: new Date().toISOString(),
    duration_ms: Date.now() - start,
    environment: 'test-local-global',
    target_environment: 'test',
    detail: error || '0.17.2 安装态双环境冒烟按目标环境列筛选与旧 skip 兼容通过',
    evidence,
  };
  appendFileSync(output, JSON.stringify(row) + '\n');
  if (error) {
    console.error(`${caseId} 检查未通过：${error}`);
    process.exitCode = 1;
  }
}

async function main() {
  const root = process.cwd();
  const guard = join(root, 'logos/.openlogos-guard');
  if (
    (process.env.OPENLOGOS_SMOKE_ENV && process.env.OPENLOGOS_SMOKE_ENV !== 'test')
    || !existsSync(guard)
    || json(guard).activeChange !== slug
  ) {
    recordSmokeNotApplicable([caseId], {
      reason: '非本提案的本机安装态验收',
      missing: ['active-change-or-test'],
    });
    return;
  }
  runSmoke(root);
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) {
  await main();
}
