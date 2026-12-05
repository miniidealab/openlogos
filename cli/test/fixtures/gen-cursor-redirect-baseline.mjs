#!/usr/bin/env node
/**
 * 生成 cursor-redirect-baseline-0.16.47.json（cursor-heredoc-redirect-parse，功能规格 §2.128.8；测试规格
 * 「S09 Cursor 活跃提案下的 shell 重定向识别测试」导言「基线夹具」）。
 *
 * 以提交 b011bfd7（0.16.47）的 Cursor 运行时与事后检查引擎，对 cursor-redirect-cases.mjs 的固定输入集逐条判定，
 * 记录 permission、退出码与 user_message（项目根替换为 <ROOT>、运行时目录替换为 <HOOKS>）。
 * 只在具备该提交的本地检出中手工运行；日常回归（含 CI 与 Windows 浅检出）只读取生成的夹具。
 *
 * 用法（仓库根执行）：node cli/test/fixtures/gen-cursor-redirect-baseline.mjs
 */
import { spawnSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARMS, BASELINE_COMMIT, BASELINE_FILE_NAME, inputsSha256, installRuntime, runArm } from './cursor-redirect-cases.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..', '..');

function show(rel) {
  const r = spawnSync('git', ['-C', repo, 'show', `${BASELINE_COMMIT}:${rel}`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) {
    throw new Error(`无法取出 ${BASELINE_COMMIT}:${rel}（需要具备该提交的本地检出）：${r.stderr.trim()}`);
  }
  return r.stdout;
}

const runtimeSource = show('plugin-cursor/hooks/runtime.cjs');
const engineSource = show('plugin/bin/guard-post-check.cjs');
const available = installRuntime(runtimeSource, engineSource);
const missing = installRuntime(runtimeSource, null);
const records = {};
try {
  for (const arm of ARMS) Object.assign(records, runArm(arm.engine === 'missing' ? missing : available, arm));
} finally {
  rmSync(available.dir, { recursive: true, force: true });
  rmSync(missing.dir, { recursive: true, force: true });
}

const target = join(here, BASELINE_FILE_NAME);
writeFileSync(target, `${JSON.stringify({
  description: 'Cursor 运行时（plugin-cursor/hooks/runtime.cjs）0.16.47 对 cursor-heredoc-redirect-parse 固定输入集的 beforeShellExecution 最终输出；UT-S09-592～599 的旧版对照（Team #33）',
  baseline_commit: BASELINE_COMMIT,
  inputs_sha256: inputsSha256(),
  generated_by: 'cli/test/fixtures/gen-cursor-redirect-baseline.mjs',
  records,
}, null, 2)}\n`);
console.log(`baseline: ${Object.keys(records).length} records → ${target}`);
