#!/usr/bin/env node
// 验证本机 test 环境安装的 0.17.1 包内 change-writer 参照对齐提示及隔离 Codex 项目的 init/sync 恢复链路。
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

const slug = 'change-writer-reference-alignment';
const version = '0.17.1';
const caseId = 'SMOKE-core-479';
const EXPECTED_ZH =
  '用户指定参照时，优先复用其实现，逐项对齐实际行为，只保留有明确需求或可验证技术依据的差异。';
const EXPECTED_EN =
  'When the user specifies a reference, prefer reusing its implementation, align actual behavior item by item, and keep only differences backed by explicit requirements or verifiable technical grounds.';
const CODEX_SKILL_REL = '.agents/plugins/openlogos/skills/change-writer/SKILL.md';

const text = file => readFileSync(file, 'utf8');
const json = file => JSON.parse(text(file));
const digest = file => createHash('sha256').update(readFileSync(file)).digest('hex');

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function extractPointerItem(doc, sectionRe, itemPrefix) {
  const lines = doc.split(/\r?\n/);
  const secStart = lines.findIndex(line => sectionRe.test(line));
  check(secStart >= 0, `未找到目标章节：${sectionRe}`);
  let secEnd = lines.length;
  for (let i = secStart + 1; i < lines.length; i++) {
    if (/^#{1,3}\s/.test(lines[i])) {
      secEnd = i;
      break;
    }
  }
  const sectionLines = lines.slice(secStart, secEnd);
  const itemStart = sectionLines.findIndex(line => line.startsWith(itemPrefix));
  check(itemStart >= 0, `未找到要点项：${itemPrefix}`);
  const collected = [sectionLines[itemStart]];
  for (let i = itemStart + 1; i < sectionLines.length; i++) {
    if (/^- \*\*/.test(sectionLines[i]) || sectionLines[i].trim() === '') break;
    collected.push(sectionLines[i]);
  }
  return collected.join('\n');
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

    // 1. 核对全局安装包内的中英文权威副本与插件副本。
    const pkgZh = join(pkgDir, 'skills/change-writer/SKILL.md');
    const pkgEn = join(pkgDir, 'skills/change-writer/SKILL.en.md');
    const pkgPlugin = join(pkgDir, 'claude-plugin-template/skills/change-writer/SKILL.md');
    for (const file of [pkgZh, pkgEn, pkgPlugin]) {
      check(existsSync(file), `安装包缺失文件：${file}`);
    }
    const pkgZhItem = extractPointerItem(text(pkgZh), /^### Step 4: 生成 proposal\.md\s*$/, '- **最小实现论证**');
    const pkgEnItem = extractPointerItem(text(pkgEn), /^### Step 4: Generate proposal\.md\s*$/, '- **Minimal Implementation Rationale**').replace(/\s+/g, ' ');
    const pkgPluginItem = extractPointerItem(text(pkgPlugin), /^### Step 4: Generate proposal\.md\s*$/, '- **Minimal Implementation Rationale**').replace(/\s+/g, ' ');
    check(pkgZhItem.includes(EXPECTED_ZH), '安装包中文 change-writer/SKILL.md 缺少参照对齐原句');
    check(pkgEnItem.includes(EXPECTED_EN), '安装包英文 change-writer/SKILL.en.md 缺少参照对齐原句');
    check(pkgPluginItem.includes(EXPECTED_EN), '安装包插件副本 claude-plugin-template/skills/change-writer/SKILL.md 缺少参照对齐原句');
    evidence.push('pkg_skills=ok');

    // 2. 在源码树外隔离临时目录运行 Codex init 与删句后 sync。
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'openlogos-cw-ref-align-')));
    const projectDir = join(tmp, 'codex-proj');
    const isolatedHome = join(tmp, 'home');
    mkdirSync(projectDir, { recursive: true });
    mkdirSync(isolatedHome, { recursive: true });

    const env = {
      ...process.env,
      HOME: isolatedHome,
      USERPROFILE: isolatedHome,
      OPENLOGOS_DISABLE_CODEX_PERSONAL_SYNC: '1',
      OPENLOGOS_SKIP_CODEX_PLUGIN_INSTALL: '1',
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

    cli('init', '--ai-tool', 'codex', '--locale', 'zh');
    const codexSkillPath = join(projectDir, CODEX_SKILL_REL);
    check(existsSync(codexSkillPath), `Codex init 后未生成 ${CODEX_SKILL_REL}`);
    const afterInit = text(codexSkillPath);
    const afterInitItem = extractPointerItem(afterInit, /^### Step 4: 生成 proposal\.md\s*$/, '- **最小实现论证**');
    check(afterInitItem.includes(EXPECTED_ZH), 'Codex init 后「最小实现论证」段缺少参照对齐原句');
    evidence.push('codex_init_exit=0', 'codex_init_skill=ok');

    // 3. 移除该原句模拟旧副本，再运行 openlogos sync 确认恢复。
    const mutated = afterInit.replace(EXPECTED_ZH, '');
    check(mutated !== afterInit && !mutated.includes(EXPECTED_ZH), '未能从临时项目副本移除参照对齐原句');
    writeFileSync(codexSkillPath, mutated, 'utf8');

    cli('sync');
    const afterSync = text(codexSkillPath);
    const afterSyncItem = extractPointerItem(afterSync, /^### Step 4: 生成 proposal\.md\s*$/, '- **最小实现论证**');
    check(afterSyncItem.includes(EXPECTED_ZH), 'openlogos sync 后未能恢复「最小实现论证」段参照对齐原句');
    evidence.push('codex_sync_exit=0', 'codex_sync_restored=ok');

    // 4. 确认个人插件同步确实被隔离。
    check(!existsSync(join(isolatedHome, 'plugins/openlogos')), '隔离环境变量未阻止个人插件目录写入');
    evidence.push('personal_plugin_isolated=ok');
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
    detail: error || '0.17.1 安装态 change-writer 参照对齐提示与 Codex 同步恢复通过',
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
