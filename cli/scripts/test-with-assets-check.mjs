#!/usr/bin/env node
/**
 * 验收预跑入口（bundle-assets-and-decision-sync，功能规格 §2.127.4「跨 shell 的启动方式」）。
 *
 * 本仓 verify.pre_run_command 为 `cd cli && node scripts/test-with-assets-check.mjs`：各 shell（含 Windows 默认的
 * cmd.exe）都能执行，不需要 `VAR=value 命令` 形式的环境赋值前缀。本脚本在 Node 内设置
 * OPENLOGOS_BUNDLED_ASSETS_MODE=check（测试编译的随包资产步骤只校验、不改写），再以 process.execPath 启动
 * vitest run（与 npm test 的 `vitest run` 等价），透传附加参数（开头的 `--` 略去），以子进程的退出码退出。
 */
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const cliRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let args = process.argv.slice(2);
if (args[0] === '--') args = args.slice(1);

const r = spawnSync(process.execPath, [join(cliRoot, 'node_modules', 'vitest', 'vitest.mjs'), 'run', ...args], {
  cwd: cliRoot,
  stdio: 'inherit',
  env: { ...process.env, OPENLOGOS_BUNDLED_ASSETS_MODE: 'check' },
});
if (r.error) {
  console.error(`无法启动 vitest：${r.error.message}`);
  process.exit(1);
}
process.exit(r.status ?? 1);
