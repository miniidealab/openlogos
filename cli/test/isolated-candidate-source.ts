/**
 * 隔离候选源码副本（fix-isolated-pack-build-script）：供需要在隔离副本上真实 `npm pack`（含 prepack）的用例共用，
 * 目前为 ST-S08-41（s08-gitignore-sync.test.ts）与 ST-S19-15（s19-release-0-14-1.test.ts）。
 *
 * prepack 先执行 `npm run build`，构建末尾的随包资产生成步骤（cli/scripts/build-bundled-assets.mjs）从仓库根读取
 * `skills/` 与 `scripts/build-plugin-skills.sh`；prepack 随后从仓库根复制 skills、spec 与各插件目录。副本必须包含
 * 这些仓库根输入，否则 prepack 在副本中以 ENOENT 失败（规格：core-S08-test-cases.md ST-S08-41、
 * core-S19-test-cases.md ST-S19-15）。打包只在副本内进行，不写本仓工作区。
 *
 * 本模块不得 import vitest。
 */
import { cpSync, mkdirSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** cli/ 下由 prepack 生成、不得从工作区复制进副本的顶层目录（副本中由 prepack 重新生成）。 */
export const CLI_GENERATED_DIRS: readonly string[] = [
  'node_modules', 'skills', 'spec', 'opencode-plugin-template', 'codex-plugin-template',
  'claude-plugin-template', 'zcode-plugin-template', 'qoder-plugin-template', 'workbuddy-plugin-template', 'cursor-plugin-template',
];

/** prepack 与随包资产生成步骤读取的仓库根输入（目录或文件，项目根相对路径）。 */
export const REPO_BUILD_INPUTS: readonly string[] = [
  'skills', 'spec', 'plugin-opencode', 'plugin-codex', 'plugin', 'plugin-zcode', 'plugin-qoder', 'plugin-workbuddy', 'plugin-cursor',
  'scripts/build-plugin-skills.sh',
];

export interface IsolatedCandidateSourceOptions {
  /** 复制 cli/ 时是否跳过 .tgz 文件（ST-S08-41 沿用原实现跳过；ST-S19-15 原实现不跳过）。 */
  excludeTarballs?: boolean;
}

/**
 * 在 sourceRoot 下搭建隔离候选源码副本，返回副本中的 cli 目录（`npm pack <cli>` 的参数）。
 * cli/node_modules 以符号链接接入，避免重复安装依赖。
 */
export function createIsolatedCandidateSource(
  repoRoot: string, sourceRoot: string, options: IsolatedCandidateSourceOptions = {},
): string {
  const cliRoot = join(repoRoot, 'cli');
  const isolatedCli = join(sourceRoot, 'cli');
  const generated = new Set(CLI_GENERATED_DIRS);
  cpSync(cliRoot, isolatedCli, {
    recursive: true,
    filter: src => src === cliRoot
      || (!generated.has(src.slice(cliRoot.length + 1).split('/')[0]) && !(options.excludeTarballs && src.endsWith('.tgz'))),
  });
  for (const rel of REPO_BUILD_INPUTS) {
    const target = join(sourceRoot, rel);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(join(repoRoot, rel), target, { recursive: true });
  }
  symlinkSync(join(cliRoot, 'node_modules'), join(isolatedCli, 'node_modules'));
  return isolatedCli;
}
