import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAssetManifest, validateAssetManifest } from '../dist/lib/asset-manifest.js';

// 随包清单生成器（bundle-assets-and-decision-sync，功能规格 §2.127.4）：
//   --source repo     只读仓库源文件与本次编译结果（开发构建、测试编译、升版脚本），忽略 cli/claude-plugin-template 等打包暂存目录；
//   --source package  只读包内暂存副本并校验（prepack 复制资产之后）；
//   --check           只比对、不写入：与磁盘上的 cli/asset-manifest.json 不一致时以 1 退出。
// 未指定来源时报错退出，不再按「包内副本存在就优先」隐式选择。脚本目录以 import.meta.url 定位（Node.js 18 可用）。
const cliRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(cliRoot, '..');
const args = process.argv.slice(2);
const sourceIdx = args.indexOf('--source');
const sourceMode = sourceIdx >= 0 ? args[sourceIdx + 1] : undefined;
const checkOnly = args.includes('--check');
if (sourceMode !== 'repo' && sourceMode !== 'package') {
  console.error('build-asset-manifest：必须以 --source repo 或 --source package 指定输入来源');
  process.exit(2);
}
const source = (packaged, repository) => (sourceMode === 'package' ? join(cliRoot, packaged) : join(repoRoot, repository));
const packageJson = JSON.parse(readFileSync(join(cliRoot, 'package.json'), 'utf8'));
const sources = [
  { group: 'schemas', path: 'spec/authority-closure.md', sourcePath: source('spec/authority-closure.md', 'spec/authority-closure.md') },
  { group: 'skills', path: 'skills/architecture-designer/SKILL.md', sourcePath: source('skills/architecture-designer/SKILL.md', 'skills/architecture-designer/SKILL.md') },
  { group: 'skills', path: 'skills/change-writer/SKILL.md', sourcePath: source('skills/change-writer/SKILL.md', 'skills/change-writer/SKILL.md') },
  { group: 'skills', path: 'skills/change-writer/SKILL.en.md', sourcePath: source('skills/change-writer/SKILL.en.md', 'skills/change-writer/SKILL.en.md') },
  { group: 'skills', path: 'skills/merge-executor/SKILL.md', sourcePath: source('skills/merge-executor/SKILL.md', 'skills/merge-executor/SKILL.md') },
  { group: 'skills', path: 'skills/merge-executor/SKILL.en.md', sourcePath: source('skills/merge-executor/SKILL.en.md', 'skills/merge-executor/SKILL.en.md') },
  { group: 'skills', path: 'skills/scenario-architect/SKILL.md', sourcePath: source('skills/scenario-architect/SKILL.md', 'skills/scenario-architect/SKILL.md') },
  { group: 'skills', path: 'skills/deployment-designer/SKILL.md', sourcePath: source('skills/deployment-designer/SKILL.md', 'skills/deployment-designer/SKILL.md') },
  { group: 'skills', path: 'skills/deployment-executor/SKILL.md', sourcePath: source('skills/deployment-executor/SKILL.md', 'skills/deployment-executor/SKILL.md') },
  { group: 'skills', path: 'skills/test-writer/SKILL.md', sourcePath: source('skills/test-writer/SKILL.md', 'skills/test-writer/SKILL.md') },
  { group: 'skills', path: 'skills/code-reviewer/SKILL.md', sourcePath: source('skills/code-reviewer/SKILL.md', 'skills/code-reviewer/SKILL.md') },
  { group: 'templates', path: 'dist/i18n.js', sourcePath: join(cliRoot, 'dist/i18n.js') },
  { group: 'schemas', path: 'spec/schema/next.schema.json', sourcePath: source('spec/schema/next.schema.json', 'spec/schema/next.schema.json') },
  { group: 'schemas', path: 'spec/schema/status.schema.json', sourcePath: source('spec/schema/status.schema.json', 'spec/schema/status.schema.json') },
  { group: 'schemas', path: 'spec/schema/merge-transaction.schema.json', sourcePath: source('spec/schema/merge-transaction.schema.json', 'spec/schema/merge-transaction.schema.json') },
  { group: 'plugins', path: 'claude-plugin-template/.claude-plugin/plugin.json', sourcePath: source('claude-plugin-template/.claude-plugin/plugin.json', 'plugin/.claude-plugin/plugin.json') },
  // fix-claude-guard-hook-project-dir-and-sync-deploy：guard-check 纳入托管资产面（版本化哈希）
  { group: 'plugins', path: 'claude-plugin-template/bin/guard-check', sourcePath: source('claude-plugin-template/bin/guard-check', 'plugin/bin/guard-check') },
  // guard-versioned-content-scope：事后检查引擎与 SessionStart phase 脚本同列登记（版本化哈希）
  { group: 'plugins', path: 'claude-plugin-template/bin/guard-post-check.cjs', sourcePath: source('claude-plugin-template/bin/guard-post-check.cjs', 'plugin/bin/guard-post-check.cjs') },
  { group: 'plugins', path: 'claude-plugin-template/bin/openlogos-phase', sourcePath: source('claude-plugin-template/bin/openlogos-phase', 'plugin/bin/openlogos-phase') },
  { group: 'plugins', path: 'claude-plugin-template/skills/change-writer/SKILL.md', sourcePath: source('claude-plugin-template/skills/change-writer/SKILL.md', 'plugin/skills/change-writer/SKILL.md') },
  { group: 'plugins', path: 'claude-plugin-template/skills/architecture-designer/SKILL.md', sourcePath: source('claude-plugin-template/skills/architecture-designer/SKILL.md', 'plugin/skills/architecture-designer/SKILL.md') },
  { group: 'plugins', path: 'claude-plugin-template/skills/scenario-architect/SKILL.md', sourcePath: source('claude-plugin-template/skills/scenario-architect/SKILL.md', 'plugin/skills/scenario-architect/SKILL.md') },
  { group: 'plugins', path: 'claude-plugin-template/skills/deployment-designer/SKILL.md', sourcePath: source('claude-plugin-template/skills/deployment-designer/SKILL.md', 'plugin/skills/deployment-designer/SKILL.md') },
  { group: 'plugins', path: 'claude-plugin-template/skills/deployment-executor/SKILL.md', sourcePath: source('claude-plugin-template/skills/deployment-executor/SKILL.md', 'plugin/skills/deployment-executor/SKILL.md') },
  { group: 'plugins', path: 'claude-plugin-template/skills/test-writer/SKILL.md', sourcePath: source('claude-plugin-template/skills/test-writer/SKILL.md', 'plugin/skills/test-writer/SKILL.md') },
  { group: 'plugins', path: 'claude-plugin-template/skills/code-reviewer/SKILL.md', sourcePath: source('claude-plugin-template/skills/code-reviewer/SKILL.md', 'plugin/skills/code-reviewer/SKILL.md') },
];
if (sourceMode === 'package') {
  const missing = sources.filter(row => !existsSync(row.sourcePath)).map(row => row.path);
  if (missing.length > 0) {
    console.error(`build-asset-manifest --source package：包内暂存副本缺失：${missing.join('、')}`);
    process.exit(1);
  }
}
const manifest = buildAssetManifest(packageJson.version, '1.4.0', sources);
const target = join(cliRoot, 'asset-manifest.json');
const text = JSON.stringify(manifest, null, 2) + '\n';
if (checkOnly) {
  const current = existsSync(target) ? readFileSync(target, 'utf8') : null;
  if (current !== text) {
    console.error('cli/asset-manifest.json 与随包资产不一致');
    process.exit(1);
  }
  console.log(`asset manifest 一致: ${manifest.payloadHash}`);
} else {
  if (!existsSync(target) || readFileSync(target, 'utf8') !== text) writeFileSync(target, text);
  if (sourceMode === 'package') validateAssetManifest(manifest, cliRoot);
  console.log(`asset manifest: ${manifest.payloadHash}`);
}
