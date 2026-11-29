#!/usr/bin/env node
/**
 * cli 的 `npm test` 前置钩子（pretest）。依次：
 *   1. 发布级运行按锁文件安装依赖（release-gate-and-shared-coverage 决策 C05，spec/test-results.md「发布级运行的级别变量」）：
 *      环境变量 OPENLOGOS_VERIFY_LEVEL 为 `release`（由 `openlogos verify --release` 注入）时，先在 cli/ 执行 `npm ci`，
 *      使本次发布级 PASS 基于待发布提交锁定的依赖；安装失败则以非零退出，npm test 随之失败，本次运行不能得到 PASS。
 *      其余情况（未设置、`proposal` 或其他值）不安装，行为与引入前一致。
 *   2. 把本仓可共享的 verify.requirements 声明应用到项目配置（scripts/apply-repo-verify-requirements.mjs，既有行为）。
 * 用法：node scripts/cli-pretest.mjs [仓库根，默认为本脚本上一级目录]
 */
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyRepoVerifyRequirements } from './apply-repo-verify-requirements.mjs';

/**
 * 发布级运行时在 cliDir 中执行 `npm ci`。返回 { action: 'skipped' | 'installed' }；安装失败时抛出错误。
 * @param {string} cliDir
 * @param {NodeJS.ProcessEnv} [env]
 */
export function installLockedDepsIfRelease(cliDir, env = process.env) {
  if (env.OPENLOGOS_VERIFY_LEVEL !== 'release') return { action: 'skipped' };
  const r = spawnSync('npm', ['ci'], { cwd: cliDir, env, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.error) throw new Error(`发布级运行按锁文件安装依赖失败（npm ci 无法启动）：${r.error.message}`);
  if (r.status !== 0) throw new Error(`发布级运行按锁文件安装依赖失败（npm ci 退出码 ${r.status ?? `信号 ${r.signal}`}），本次发布级运行不能得到 PASS`);
  return { action: 'installed' };
}

function invokedAsEntry() {
  // 按真实路径比较：经符号链接目录（如 macOS 的 /var → /private/var）启动时，未解析的路径与模块路径不同
  try { return Boolean(process.argv[1]) && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
}

if (invokedAsEntry()) {
  const root = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..'));
  try {
    const install = installLockedDepsIfRelease(join(root, 'cli'));
    if (install.action === 'installed') console.log('release-level run: dependencies installed from cli/package-lock.json (npm ci)');
    const r = applyRepoVerifyRequirements(root);
    if (r.action !== 'unchanged') console.log(`repo verify.requirements ${r.action}: ${r.added.join(', ')}`);
  } catch (e) {
    console.error(`✖ ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}
