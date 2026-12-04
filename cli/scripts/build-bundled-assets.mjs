#!/usr/bin/env node
/**
 * 随包资产生成步骤（bundle-assets-and-decision-sync，Team #31；功能规格 §2.127.4）。
 *
 * 唯一的生成步骤，开发构建（npm run build）与测试编译（test/global-setup.ts）在 tsc 之后都调用它：
 *   1. 以 scripts/build-plugin-skills.sh 重建全部插件技能副本（在一次性目录中生成，再与 plugin/skills/ 逐文件比对）；
 *   2. 以 cli/scripts/build-asset-manifest.mjs --source repo 重算随包清单。
 *
 * 两种模式：
 *   - 写入模式（本地开发默认）：只覆盖与生成结果不同的派生文件；
 *   - 校验模式：只比对、不写入；不一致时以 1 退出，列出不一致的文件与修复命令 `cd cli && npm run build`。
 *     触发条件（任一成立）：OPENLOGOS_BUNDLED_ASSETS_MODE=check；CI 存在；兜底信号 OPENLOGOS_SANDBOX_RUN 或
 *     OPENLOGOS_VERIFY_LEVEL 存在。OPENLOGOS_BUNDLED_ASSETS_MODE=write 仅在以上都不成立时生效；其他取值以 2 退出。
 *
 * 脚本目录以 import.meta.url 定位（不用 Node.js 20.11 起才有的目录属性），Node.js 18 可运行。
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const cliRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(cliRoot, '..');
const FIX = 'cd cli && npm run build';

/** 解析模式：'check' | 'write'；非法取值返回 null。 */
export function resolveMode(env = process.env) {
  const explicit = env.OPENLOGOS_BUNDLED_ASSETS_MODE;
  if (explicit !== undefined && explicit !== '' && explicit !== 'check' && explicit !== 'write') return null;
  const has = name => typeof env[name] === 'string' && env[name] !== '';
  if (explicit === 'check' || has('CI') || has('OPENLOGOS_SANDBOX_RUN') || has('OPENLOGOS_VERIFY_LEVEL')) return 'check';
  return 'write';
}

function listFiles(dir, base = dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name === '__pycache__') continue;
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) out.push(...listFiles(abs, base));
    else out.push(relative(base, abs).split('\\').join('/'));
  }
  return out.sort();
}

/** 在一次性目录中运行插件技能生成脚本，返回生成的 plugin/skills 目录与清理函数。 */
function generatePluginSkills() {
  const tmp = mkdtempSync(join(tmpdir(), 'openlogos-bundled-assets-'));
  mkdirSync(join(tmp, 'scripts'), { recursive: true });
  mkdirSync(join(tmp, 'plugin', 'skills'), { recursive: true });
  cpSync(join(repoRoot, 'scripts', 'build-plugin-skills.sh'), join(tmp, 'scripts', 'build-plugin-skills.sh'));
  cpSync(join(repoRoot, 'skills'), join(tmp, 'skills'), { recursive: true });
  const r = spawnSync('bash', [join('scripts', 'build-plugin-skills.sh')], { cwd: tmp, encoding: 'utf8' });
  if (r.error || r.status !== 0) {
    rmSync(tmp, { recursive: true, force: true });
    throw new Error(`插件技能生成脚本失败：${r.error?.message ?? (r.stderr || r.stdout || '').slice(-400)}`);
  }
  return { dir: join(tmp, 'plugin', 'skills'), cleanup: () => rmSync(tmp, { recursive: true, force: true }) };
}

function run() {
  const mode = resolveMode();
  if (mode === null) {
    console.error(`OPENLOGOS_BUNDLED_ASSETS_MODE 取值非法：${process.env.OPENLOGOS_BUNDLED_ASSETS_MODE}（只接受 check 或 write）`);
    return 2;
  }
  const stale = [];
  // ① 插件技能副本
  const generated = generatePluginSkills();
  try {
    const target = join(repoRoot, 'plugin', 'skills');
    for (const rel of listFiles(generated.dir)) {
      const from = join(generated.dir, ...rel.split('/'));
      const to = join(target, ...rel.split('/'));
      const want = readFileSync(from);
      if (existsSync(to) && readFileSync(to).equals(want)) continue;
      stale.push(`plugin/skills/${rel}`);
      if (mode === 'write') {
        mkdirSync(dirname(to), { recursive: true });
        writeFileSync(to, want);
      }
    }
  } finally {
    generated.cleanup();
  }
  // ② 随包清单（写入模式下先写副本再重算，清单即反映新副本）
  const manifestArgs = [join(cliRoot, 'scripts', 'build-asset-manifest.mjs'), '--source', 'repo'];
  if (mode === 'check') manifestArgs.push('--check');
  const m = spawnSync(process.execPath, manifestArgs, { cwd: cliRoot, encoding: 'utf8' });
  if (m.error) {
    console.error(`随包清单生成器无法启动：${m.error.message}`);
    return 1;
  }
  if (mode === 'check' && m.status === 1) stale.push('cli/asset-manifest.json');
  else if (m.status !== 0) {
    console.error(`随包清单生成器失败：${(m.stderr || m.stdout || '').slice(-400)}`);
    return 1;
  }

  if (mode === 'check' && stale.length > 0) {
    console.error('随包资产与源文件不一致（校验模式，未写入任何文件）：');
    for (const p of stale) console.error(`  - ${p}`);
    console.error(`修复：${FIX}，然后提交上述文件`);
    return 1;
  }
  if (mode === 'write' && stale.length > 0) {
    console.log(`随包资产已重建：${stale.filter(p => p.startsWith('plugin/')).length} 个插件技能副本；cli/asset-manifest.json 已重算`);
  }
  return 0;
}

function invokedAsEntry() {
  if (!process.argv[1]) return false;
  try {
    // 临时目录可能经符号链接到达（macOS 的 /var → /private/var）：两侧都取真实路径再比较
    return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (invokedAsEntry()) process.exit(run());
