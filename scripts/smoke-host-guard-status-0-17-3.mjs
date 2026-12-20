#!/usr/bin/env node
// 验证本机 test 环境安装的 0.17.3 包：多宿主一次性配置/sync 与 antigravity@1.6.1 / pi@1.10.0 ready 状态。
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { recordSmokeNotApplicable, smokeResultPath } from './lib/smoke-not-applicable.mjs';
import { resolveGlobalEntry } from './smoke-verify-git-local-only.js';

const slug = 'host-guard-status-and-multi-host';
const version = '0.17.3';
const caseId = 'SMOKE-core-481';

const text = file => readFileSync(file, 'utf8');
const json = file => JSON.parse(text(file));
const digest = file => createHash('sha256').update(readFileSync(file)).digest('hex');

function check(ok, message) {
  if (!ok) throw new Error(message);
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

    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'openlogos-host-guard-ready-')));
    const projectDir = join(tmp, 'multi-demo');
    const isolatedHome = join(tmp, 'home');
    mkdirSync(projectDir, { recursive: true });
    mkdirSync(isolatedHome, { recursive: true });

    const runId = randomBytes(16).toString('hex');
    const env = {
      ...process.env,
      HOME: isolatedHome,
      USERPROFILE: isolatedHome,
      OPENLOGOS_DISABLE_CODEX_PERSONAL_SYNC: '1',
      OPENLOGOS_SKIP_CODEX_PLUGIN_INSTALL: '1',
      OPENLOGOS_GUARD_RUN_ID: runId,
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

    // 1. 一次性多宿主 init + 两次 sync 幂等
    cli('init', 'multi-demo', '--locale', 'zh', '--ai-tool', 'claude-code,antigravity,pi');
    const cfg = json(join(projectDir, 'logos/logos.config.json'));
    check(
      Array.isArray(cfg.aiTool) && cfg.aiTool.join(',') === 'claude-code,antigravity,pi',
      `多宿主配置不符：${JSON.stringify(cfg.aiTool)}`,
    );
    const mustExist = [
      'AGENTS.md',
      'CLAUDE.md',
      '.agents/hooks.json',
      '.agents/openlogos/antigravity.cjs',
      '.agents/openlogos/evidence.cjs',
      '.pi/extensions/openlogos.ts',
    ];
    for (const rel of mustExist) check(existsSync(join(projectDir, rel)), `缺少文件：${rel}`);
    cli('sync');
    const snap1 = mustExist.map(rel => digest(join(projectDir, rel))).join(',');
    cli('sync');
    const snap2 = mustExist.map(rel => digest(join(projectDir, rel))).join(',');
    check(snap1 === snap2, '重复 sync 不幂等');
    evidence.push('multi_host_init_sync=ok');

    // 2. 驱动 antigravity.cjs（1.6.1）与 evidence.cjs（pi 1.10.0），核对 ready / unattended_ready=true
    const agyScript = join(projectDir, '.agents/openlogos/antigravity.cjs');
    const convId = 'smoke-conv-481';
    const sendAgy = payload => {
      const res = spawnSync(process.execPath, [agyScript], {
        cwd: projectDir,
        env,
        input: JSON.stringify(payload),
        encoding: 'utf8',
        timeout: 10_000,
        windowsHide: true,
      });
      check(res.status === 0, `antigravity.cjs 异常退出：${res.status}`);
      return JSON.parse(res.stdout);
    };
    const startResp = sendAgy({
      cwd: projectDir, workspacePaths: [projectDir], conversationId: convId,
      hookEventName: 'SessionStart', clientVersion: '1.6.1',
    });
    check(Array.isArray(startResp.injectSteps) && startResp.injectSteps.length === 1, 'SessionStart 未注入上下文');
    const readResp = sendAgy({
      cwd: projectDir, workspacePaths: [projectDir], conversationId: convId,
      hookEventName: 'PreToolUse', toolCall: { name: 'read_file', args: { path: 'AGENTS.md' }, id: 't1' },
    });
    check(readResp.decision === 'allow', '只读调用未被放行');

    const savedRunId = process.env.OPENLOGOS_GUARD_RUN_ID;
    process.env.OPENLOGOS_GUARD_RUN_ID = runId;
    try {
      const requireFromProj = createRequire(join(projectDir, 'package.json'));
      const ev = requireFromProj(join(projectDir, '.agents/openlogos/evidence.cjs'));
      const piTicket = ev.begin('pi', convId, 'tui', '1.10.0');
      check(Boolean(piTicket) && Boolean(ev.finish(piTicket, 'check')), 'pi 证据写入失败');
    } finally {
      if (savedRunId === undefined) delete process.env.OPENLOGOS_GUARD_RUN_ID;
      else process.env.OPENLOGOS_GUARD_RUN_ID = savedRunId;
    }

    const readyStatus = JSON.parse(cli('status', '--format', 'json'));
    const agyGuard = readyStatus.data?.host_guards?.antigravity;
    const piGuard = readyStatus.data?.host_guards?.pi;
    check(
      agyGuard?.installation === 'current' && agyGuard.session === 'checked'
        && agyGuard.reason === 'ready' && agyGuard.unattended_ready === true,
      `antigravity 未就绪：${JSON.stringify(agyGuard)}`,
    );
    check(
      piGuard?.installation === 'current' && piGuard.session === 'checked'
        && piGuard.reason === 'ready' && piGuard.unattended_ready === true,
      `pi 未就绪：${JSON.stringify(piGuard)}`,
    );
    evidence.push('agy_ready=true', 'pi_ready=true');

    // 3. 篡改入口文件验证真实故障立即阻断
    writeFileSync(agyScript, text(agyScript) + '\n// drift\n', 'utf8');
    const driftStatus = JSON.parse(cli('status', '--format', 'json'));
    const driftGuard = driftStatus.data?.host_guards?.antigravity;
    check(
      driftGuard?.installation === 'drift' && driftGuard.reason === 'asset_drift' && driftGuard.unattended_ready === false,
      `篡改后未触发 asset_drift 阻断：${JSON.stringify(driftGuard)}`,
    );
    evidence.push('drift_blocked=ok');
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
    detail: error || '0.17.3 安装态多宿主配置/sync 与 antigravity@1.6.1 / pi@1.10.0 ready 状态通过',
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
