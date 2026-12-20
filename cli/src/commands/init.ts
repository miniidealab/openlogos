import { mkdirSync, writeFileSync, readFileSync, existsSync, copyFileSync, readdirSync, chmodSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { createInterface } from 'node:readline';
import { execSync, spawnSync } from 'node:child_process';
import { ensureManagedGitattributes } from '../lib/gitattributes.js';
import {
  type LifecycleInput, applyMixedLifecycle, mixedExemptionSection, mixedHostNote, readLifecycleView, toLifecycleView,
} from '../lib/lifecycle-view.js';
import { parse as parseYaml } from 'yaml';
import { type Locale, t, conventionsForYaml, conventionsForAgentsMd } from '../i18n.js';
import {
  DEFAULT_SANDBOX_DENY_WORKSPACE_WRITE,
  DEFAULT_SANDBOX_MODE,
  backfillVerifyPreRunConfig,
} from '../lib/verify-config.js';
import {
  type AiTool,
  type AiToolId,
  QODER_PLUGIN_REL_DIR,
  WORKBUDDY_PLUGIN_REL_DIR,
  ZCODE_PLUGIN_REL_DIR,
  createQoderAgentsInstruction,
  createWorkBuddyAgentsInstruction,
  createZCodeAgentsInstruction,
  deployQoderAssets,
  deployWorkBuddyAssets,
  deployZCodeAssets,
  expandRegisteredAiTools,
  resolveConfiguredAiTools,
  localizedQoderResult,
  localizedWorkBuddyResult,
  localizedZCodeResult,
  parseAiToolList,
  parseRegisteredAiTool,
  preflightQoderTarget,
  preflightWorkBuddyTarget,
  preflightZCodeTarget,
} from '../lib/ai-tool-adapter.js';
import {
  CURSOR_GUARD_STRENGTH_NOTICE_ZH,
  CURSOR_SKILLS_REL_DIR,
  createCursorAgentsInstruction,
  deployCursorAssets,
  localizedCursorResult,
  preflightCursorTarget,
} from '../lib/cursor-adapter.js';
import { commitInit, readState } from '../lib/init-transaction.js';
import { isProjectHost, planProjectHosts } from '../lib/project-hosts.js';
import { writeSyncStamp } from '../lib/asset-manifest.js';
import { removeTree } from '../lib/fs-remove.js';
import { CLAUDE_HOOK_EVENT_SPECS, mergeClaudeHookEvent, type ClaudeHookEventSpec } from '../lib/claude-hook-registry.js';
import { memberOf, nodeValue, parseJsonText, setObjectMember } from '../lib/json-text-edit.js';
import { defaultGitBashDeps, warnIfGitBashMissing } from '../lib/git-bash-prerequisite.js';
import { acceptedEntries, applyIgnoreBlock, managedBlockPrecheck, planIgnoreSuggestions } from '../lib/ignore-suggest.js';

export type { AiTool } from '../lib/ai-tool-adapter.js';

const OPENLOGOS_BEGIN_MARKER = '<!-- OPENLOGOS:BEGIN -->';
const OPENLOGOS_END_MARKER = '<!-- OPENLOGOS:END -->';
const CODEX_OPENLOGOS_PLUGIN_ID = 'openlogos';
const CODEX_OPENLOGOS_PLUGIN_REL_DIR = '.agents/plugins/openlogos';
const CODEX_OPENLOGOS_SKILLS_REL_DIR = `${CODEX_OPENLOGOS_PLUGIN_REL_DIR}/skills`;
const CODEX_MARKETPLACE_REL_PATH = '.agents/plugins/marketplace.json';
const CODEX_PERSONAL_MARKETPLACE_REL_PATH = '.agents/plugins/marketplace.json';
const CODEX_PERSONAL_PLUGIN_REL_DIR = 'plugins/openlogos';
const CODEX_HOOK_REL_PATH = `${CODEX_OPENLOGOS_PLUGIN_REL_DIR}/hooks/session-start.sh`;
const CODEX_LEGACY_PLUGIN_REL_DIR = '.codex-plugin';
const CODEX_LEGACY_HOOK_REL_PATH = `${CODEX_LEGACY_PLUGIN_REL_DIR}/hooks/session-start.sh`;
/**
 * Codex SessionStart hook 以显式 `bash "<脚本>"` 调用（架构 §五十二 52.5 第 5 条）：不依赖文件关联或可执行位，
 * POSIX 与 Windows 同一写法。TOML 基本字符串内的双引号以 `\"` 转义。
 */
export const CODEX_HOOK_COMMAND = `bash "${CODEX_HOOK_REL_PATH}"`;
const CODEX_HOOK_COMMAND_TOML_LINE = `command = ${JSON.stringify(CODEX_HOOK_COMMAND)}`;

export function parseAiTool(value: unknown): AiTool | undefined {
  return parseRegisteredAiTool(value);
}

export function expandAiTools(rawAiTool: unknown): AiToolId[] {
  return expandRegisteredAiTools(rawAiTool);
}

export function resolveDocsAiTool(rawAiTool: unknown): AiTool {
  const tools = expandAiTools(rawAiTool);
  return tools.length === 1 ? tools[0] : 'all';
}

export function resolveDocsAiToolForTarget(rawAiTool: unknown, target: 'agents' | 'claude'): AiTool {
  const tools = expandAiTools(rawAiTool);
  if (tools.length === 1) return tools[0];

  if (target === 'agents') {
    const needsSharedLogosSkills = tools.includes('claude-code')
      || tools.includes('opencode')
      || tools.includes('zcode')
      || tools.includes('qoder')
      || tools.includes('workbuddy')
      || tools.includes('other');
    if (tools.includes('codex') && !needsSharedLogosSkills) return 'codex';
    return 'all';
  }

  if (tools.includes('claude-code')) return 'claude-code';
  if (tools.includes('other')) return 'other';
  return 'cursor';
}

export function mergeAiToolConfig(existingRawAiTool: unknown, requestedAiTool: AiTool): AiTool | AiToolId[] {
  const existingTools = resolveConfiguredAiTools(existingRawAiTool === undefined ? 'cursor' : existingRawAiTool);
  const mergedTools = requestedAiTool === 'all' && !Array.isArray(existingRawAiTool)
    ? [
        ...expandRegisteredAiTools('all'),
        ...existingTools.filter(tool => !expandRegisteredAiTools('all').includes(tool)),
      ]
    : [...existingTools, ...expandAiTools(requestedAiTool)];

  const uniqueTools = Array.from(new Set(mergedTools));
  return uniqueTools.length === 1 ? uniqueTools[0] : uniqueTools;
}

type NameSource = 'argument' | 'package.json' | 'Cargo.toml' | 'pyproject.toml' | 'directory';

interface NameResult {
  name: string;
  source: NameSource;
}

export function readConfigName(root: string): NameResult | null {
  const pkgPath = join(root, 'package.json');
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));
      if (pkg.name && typeof pkg.name === 'string') {
        const name = pkg.name.replace(/^@[^/]+\//, '');
        return { name, source: 'package.json' };
      }
    } catch { /* ignore parse errors */ }
  }

  const cargoPath = join(root, 'Cargo.toml');
  if (existsSync(cargoPath)) {
    try {
      const content = readFileSync(cargoPath, 'utf-8');
      const match = content.match(/^\s*name\s*=\s*"([^"]+)"/m);
      if (match) return { name: match[1], source: 'Cargo.toml' };
    } catch { /* ignore */ }
  }

  const pyprojectPath = join(root, 'pyproject.toml');
  if (existsSync(pyprojectPath)) {
    try {
      const content = readFileSync(pyprojectPath, 'utf-8');
      const match = content.match(/^\s*name\s*=\s*"([^"]+)"/m);
      if (match) return { name: match[1], source: 'pyproject.toml' };
    } catch { /* ignore */ }
  }

  return null;
}

export function detectProjectName(root: string): NameResult {
  const configName = readConfigName(root);
  if (configName) return configName;
  return { name: basename(root), source: 'directory' };
}

function askQuestion(prompt: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(prompt, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function isTTY(): boolean {
  return Boolean(process.stdin.isTTY);
}

async function resolveProjectName(locale: Locale, root: string, explicitName?: string): Promise<NameResult> {
  if (!explicitName) {
    return detectProjectName(root);
  }

  const configName = readConfigName(root);

  if (!configName || configName.name === explicitName) {
    return { name: explicitName, source: 'argument' };
  }

  console.log(`\n⚠ ${t(locale, 'init.nameConflict')}`);
  console.log(t(locale, 'init.nameChoice1', { name: explicitName }));
  console.log(t(locale, 'init.nameChoice2', { name: configName.name, source: configName.source }) + '\n');

  if (!isTTY()) {
    return { name: explicitName, source: 'argument' };
  }

  const answer = await askQuestion(t(locale, 'init.namePrompt'));

  if (answer === '2') {
    return configName;
  }
  return { name: explicitName, source: 'argument' };
}

function detectAiToolFromEnv(): AiTool {
  if (process.env.CODEBUDDY_PLUGIN_ROOT) return 'workbuddy';
  if (process.env.QODER_PLUGIN_ROOT) return 'qoder';
  if (process.env.ZCODE_PLUGIN_ROOT) return 'zcode';
  if (process.env.CLAUDE_PLUGIN_ROOT || process.env.CLAUDE_CODE) return 'claude-code';
  return 'claude-code';
}

async function chooseLocale(): Promise<Locale> {
  if (!isTTY()) {
    console.error('Error: --locale is required in non-interactive mode.');
    console.error('');
    console.error('Usage: openlogos init --locale <en|zh> [--ai-tool <claude-code|opencode|codex|cursor|zcode|qoder|workbuddy|antigravity|pi|other|all>] [name]');
    console.error('');
    console.error('Ask the user to choose a language first:');
    console.error('  --locale en    English');
    console.error('  --locale zh    中文');
    process.exit(1);
  }

  console.log('\nChoose language / 选择语言:');
  console.log('  1. English (default)');
  console.log('  2. 中文\n');

  const answer = await askQuestion('Your choice [1/2] (default: 1): ');
  return answer === '2' ? 'zh' : 'en';
}

export async function chooseAiTool(locale: Locale): Promise<AiTool> {
  if (!isTTY()) return detectAiToolFromEnv();

  console.log(`\n${t(locale, 'init.aiToolHeader')}`);
  console.log(t(locale, 'init.aiToolClaudeCode'));
  console.log(t(locale, 'init.aiToolOpenCode'));
  console.log(t(locale, 'init.aiToolCodex'));
  console.log(t(locale, 'init.aiToolCursor'));
  console.log(t(locale, 'init.aiToolOther'));
  console.log(t(locale, 'init.aiToolAll') + '\n');
  console.log('  7. ZCode');
  console.log('  8. Qoder');
  console.log('  9. WorkBuddy');
  console.log('  10. Google Antigravity CLI (agy)');
  console.log('  11. Pi Coding Agent (pi)\n');
  return parseAiToolChoice(await askQuestion(t(locale, 'init.aiToolPrompt')));
}

export function parseAiToolChoice(answer: string): AiTool {
  const choices: AiTool[] = ['claude-code', 'opencode', 'codex', 'cursor', 'other', 'all',
    'zcode', 'qoder', 'workbuddy', 'antigravity', 'pi'];
  const key = answer.trim() || '1';
  if (!/^(?:[1-9]|10|11)$/.test(key)) throw new Error('请选择 1～11 中的一个工具编号');
  return choices[Number(key) - 1];
}

export const SKILL_NAMES = [
  'project-init',
  'prd-writer',
  'product-designer',
  'ui-ux-pro-max',
  'architecture-designer',
  'scenario-architect',
  'api-designer',
  'db-designer',
  'deployment-designer',
  'test-writer',
  'test-orchestrator',
  'code-implementor',
  'code-reviewer',
  'change-writer',
  'slice-planner',
  'deployment-executor',
  'merge-executor',
] as const;

const MULTI_FILE_SKILLS = new Set<string>([
  'ui-ux-pro-max',
]);

export const SKILL_DESCRIPTIONS: Record<string, { en: string; zh: string }> = {
  'project-init': { en: 'Project initialization and structure setup', zh: '项目初始化与结构搭建' },
  'prd-writer': { en: 'Requirements document authoring', zh: '需求文档编写' },
  'product-designer': { en: 'Product design and prototyping', zh: '产品设计与原型' },
  'ui-ux-pro-max': { en: 'UI/UX design intelligence (67 styles / 96 palettes / 57 font pairings / 25 charts / 13 stacks). Auto-invoked by product-designer in Phase 2 for GUI products (Web / Mobile / Desktop).', zh: 'UI/UX 设计智能（67 风格 / 96 调色板 / 57 字体配对 / 25 图表 / 13 技术栈）。Phase 2 处理 GUI 类产品（Web / Mobile / Desktop）设计时由 product-designer 自动调用。' },
  'architecture-designer': { en: 'Technical architecture and technology selection', zh: '技术架构与技术选型' },
  'scenario-architect': { en: 'Business scenario modeling and sequence diagrams', zh: '业务场景建模与时序图' },
  'api-designer': { en: 'OpenAPI specification design', zh: 'OpenAPI 规格设计' },
  'db-designer': { en: 'Database schema design', zh: '数据库 Schema 设计' },
  'deployment-designer': { en: 'Deployment plan and smoke strategy design (Step 3)', zh: '部署方案与 smoke 策略设计（Step 3）' },
  'test-writer': { en: 'Unit test + scenario test case design (Step 4a, all projects)', zh: '单元测试 + 场景测试用例设计（Step 4a）' },
  'test-orchestrator': { en: 'API orchestration test design (Step 4b, API projects only)', zh: 'API 编排测试设计（Step 4b，仅 API 项目）' },
  'code-implementor': { en: 'Code and test code generation with spec fidelity (Step 5)', zh: '基于规格链的代码与测试代码生成（Step 5）' },
  'code-reviewer': { en: 'Code review and compliance checking', zh: '代码审查与规范检查' },
  'change-writer': { en: 'Change proposal writing and impact analysis', zh: '变更提案编写与影响分析' },
  'slice-planner': { en: 'Post-merge [code] slice planning: six-dim scoring + vertical/horizontal discriminator + delete-the-rest falsification gate (sole source of truth for [code] slicing)', zh: 'merge 后 [code] 切片规划：六维打分 + 垂直/横向判别器 + 删后续证伪门（launched 变更下 [code] 切片的唯一事实源）' },
  'deployment-executor': { en: 'Human-confirmed deployment execution after verify', zh: 'verify 通过后的人类确认部署执行' },
  'merge-executor': { en: 'Delta merge execution via MERGE_PROMPT.md', zh: '通过 MERGE_PROMPT.md 执行 Delta 合并' },
};

export function findSkillsSource(): string | null {
  const currentFile = fileURLToPath(import.meta.url);
  const currentDir = dirname(currentFile);

  // npm package layout: <pkg>/dist/commands/init.js → <pkg>/skills/
  const packageSkills = join(currentDir, '..', '..', 'skills');
  if (existsSync(packageSkills)) return packageSkills;

  // dev layout: cli/src/commands/init.ts → <repo>/skills/
  const devSkills = join(currentDir, '..', '..', '..', 'skills');
  if (existsSync(devSkills)) return devSkills;

  return null;
}

export function findSpecSource(): string | null {
  const currentFile = fileURLToPath(import.meta.url);
  const currentDir = dirname(currentFile);

  const packageSpec = join(currentDir, '..', '..', 'spec');
  if (existsSync(packageSpec)) return packageSpec;

  const devSpec = join(currentDir, '..', '..', '..', 'spec');
  if (existsSync(devSpec)) return devSpec;

  return null;
}

export function findOpenCodePluginTemplateSource(): string | null {
  const currentFile = fileURLToPath(import.meta.url);
  const currentDir = dirname(currentFile);

  // npm package layout: <pkg>/dist/commands/init.js → <pkg>/opencode-plugin-template/
  const packageTemplate = join(currentDir, '..', '..', 'opencode-plugin-template');
  if (existsSync(packageTemplate)) return packageTemplate;

  // dev layout: cli/src/commands/init.ts → <repo>/plugin-opencode/template/
  const devTemplate = join(currentDir, '..', '..', '..', 'plugin-opencode', 'template');
  if (existsSync(devTemplate)) return devTemplate;

  return null;
}

export function findCodexPluginTemplateSource(): string | null {
  const currentFile = fileURLToPath(import.meta.url);
  const currentDir = dirname(currentFile);

  // npm package layout: <pkg>/dist/commands/init.js → <pkg>/codex-plugin-template/
  const packageTemplate = join(currentDir, '..', '..', 'codex-plugin-template');
  if (existsSync(packageTemplate)) return packageTemplate;

  // dev layout: cli/src/commands/init.ts → <repo>/plugin-codex/
  const devTemplate = join(currentDir, '..', '..', '..', 'plugin-codex');
  if (existsSync(devTemplate)) return devTemplate;

  return null;
}

export function findZCodePluginTemplateSource(): string | null {
  const currentFile = fileURLToPath(import.meta.url);
  const currentDir = dirname(currentFile);
  const packageTemplate = join(currentDir, '..', '..', 'zcode-plugin-template');
  if (existsSync(packageTemplate)) return packageTemplate;
  const devTemplate = join(currentDir, '..', '..', '..', 'plugin-zcode');
  return existsSync(devTemplate) ? devTemplate : null;
}

export function findQoderPluginTemplateSource(): string | null {
  const currentFile = fileURLToPath(import.meta.url);
  const currentDir = dirname(currentFile);
  const packageTemplate = join(currentDir, '..', '..', 'qoder-plugin-template');
  if (existsSync(packageTemplate)) return packageTemplate;
  const devTemplate = join(currentDir, '..', '..', '..', 'plugin-qoder');
  return existsSync(devTemplate) ? devTemplate : null;
}

export function findWorkBuddyPluginTemplateSource(): string | null {
  const currentFile = fileURLToPath(import.meta.url);
  const currentDir = dirname(currentFile);
  const packageTemplate = join(currentDir, '..', '..', 'workbuddy-plugin-template');
  if (existsSync(packageTemplate)) return packageTemplate;
  const devTemplate = join(currentDir, '..', '..', '..', 'plugin-workbuddy');
  return existsSync(devTemplate) ? devTemplate : null;
}

export function findCursorPluginTemplateSource(): string | null {
  const currentFile = fileURLToPath(import.meta.url);
  const currentDir = dirname(currentFile);
  const packageTemplate = join(currentDir, '..', '..', 'cursor-plugin-template');
  if (existsSync(packageTemplate)) return packageTemplate;
  const devTemplate = join(currentDir, '..', '..', '..', 'plugin-cursor');
  return existsSync(devTemplate) ? devTemplate : null;
}

export function preflightAiToolAssets(root: string, aiTools: AiToolId[]): void {
  if (aiTools.includes('zcode')) {
    const source = findZCodePluginTemplateSource();
    if (!source) throw new Error('ZCode plugin template not found.');
    preflightZCodeTarget(root, source);
  }
  if (aiTools.includes('qoder')) {
    const source = findQoderPluginTemplateSource();
    if (!source) throw new Error('Qoder plugin template not found.');
    preflightQoderTarget(root, source);
  }
  if (aiTools.includes('workbuddy')) {
    const source = findWorkBuddyPluginTemplateSource();
    if (!source) throw new Error('WorkBuddy plugin template not found.');
    preflightWorkBuddyTarget(root, source);
  }
  if (aiTools.includes('cursor')) {
    const source = findCursorPluginTemplateSource();
    if (!source) throw new Error('Cursor plugin template not found.');
    const claudeTemplate = findClaudePluginTemplateSource();
    preflightCursorTarget(root, {
      skills: findSkillsSource(),
      commands: claudeTemplate ? join(claudeTemplate, 'commands') : null,
    }, SKILL_NAMES);
  }
}

export function preflightInstructionFiles(
  root: string,
  locale: Locale,
  rawAiTool: unknown,
  isLaunched: LifecycleInput,
): void {
  for (const [fileName, target] of [['AGENTS.md', 'agents'], ['CLAUDE.md', 'claude']] as const) {
    const file = join(root, fileName);
    const existing = existsSync(file) ? readFileSync(file, 'utf8') : null;
    mergeInstructionFileContent(
      existing,
      createAgentsMd(locale, resolveDocsAiToolForTarget(rawAiTool, target), target, isLaunched),
    );
  }
}

function mergeCodexConfig(root: string): { created: boolean; updated: boolean } {
  const configDir = join(root, '.codex');
  const configPath = join(configDir, 'config.toml');

  const hookBlock = `\n[[hooks.SessionStart]]\n[[hooks.SessionStart.hooks]]\ntype = "command"\n${CODEX_HOOK_COMMAND_TOML_LINE}\ntimeout = 5\nasync = false\nstatusMessage = "Loading OpenLogos phase context..."\n`;

  mkdirSync(configDir, { recursive: true });

  if (!existsSync(configPath)) {
    writeFileSync(configPath, hookBlock);
    return { created: true, updated: true };
  }

  const existing = readFileSync(configPath, 'utf-8');
  let content = existing;
  let changed = false;
  const legacyHookCleanup = removeLegacyOpenLogosCodexHookBlocks(content);
  if (legacyHookCleanup.changed) {
    content = legacyHookCleanup.content;
    changed = true;
  }
  const openLogosPluginBlockCleanup = removeTomlTableBlock(content, '[plugins.openlogos]');
  if (openLogosPluginBlockCleanup.changed) {
    content = openLogosPluginBlockCleanup.content;
    changed = true;
  }
  const hasOpenLogosHook = content.includes(CODEX_HOOK_COMMAND_TOML_LINE);

  if (!hasOpenLogosHook) {
    content += hookBlock;
    changed = true;
  }

  if (changed) {
    writeFileSync(configPath, content);
  }
  return { created: false, updated: changed };
}

function removeLegacyOpenLogosCodexHookBlocks(content: string): { content: string; changed: boolean } {
  const lines = content.split('\n');
  const kept: string[] = [];
  let changed = false;

  for (let i = 0; i < lines.length;) {
    if (lines[i]?.trim() !== '[[hooks.SessionStart]]') {
      kept.push(lines[i]);
      i++;
      continue;
    }

    const block: string[] = [];
    block.push(lines[i]);
    i++;

    while (i < lines.length) {
      const trimmed = lines[i].trim();
      const startsNewTomlTable = trimmed.startsWith('[')
        && trimmed !== '[[hooks.SessionStart.hooks]]'
        && !trimmed.startsWith('[hooks.SessionStart.');
      if (startsNewTomlTable) break;
      block.push(lines[i]);
      i++;
    }

    const blockText = block.join('\n');
    const isLegacyOpenLogosHook = blockText.includes(`command = "${CODEX_LEGACY_HOOK_REL_PATH}"`)
      || blockText.includes(`command = "./${CODEX_LEGACY_HOOK_REL_PATH}"`)
      // 旧版直接执行脚本（依赖可执行位）的托管条目：移除后由显式 bash 条目原地替代
      || blockText.includes(`command = "${CODEX_HOOK_REL_PATH}"`)
      || blockText.includes(`command = "./${CODEX_HOOK_REL_PATH}"`);
    if (isLegacyOpenLogosHook) {
      changed = true;
      continue;
    }

    kept.push(...block);
  }

  return { content: kept.join('\n'), changed };
}

function removeTomlTableBlock(content: string, tableHeader: string): { content: string; changed: boolean } {
  const lines = content.split('\n');
  const kept: string[] = [];
  let changed = false;

  for (let i = 0; i < lines.length;) {
    if (lines[i]?.trim() !== tableHeader) {
      kept.push(lines[i]);
      i++;
      continue;
    }

    changed = true;
    i++;
    while (i < lines.length) {
      const trimmed = lines[i].trim();
      if (trimmed.startsWith('[')) break;
      i++;
    }
  }

  return { content: kept.join('\n'), changed };
}

function createCodexMarketplaceEntry(): Record<string, unknown> {
  return {
    name: CODEX_OPENLOGOS_PLUGIN_ID,
    source: {
      source: 'local',
      path: `./${CODEX_OPENLOGOS_PLUGIN_REL_DIR}`,
    },
    policy: {
      installation: 'AVAILABLE',
      authentication: 'ON_INSTALL',
    },
    category: 'Engineering',
  };
}

function createCodexPersonalMarketplaceEntry(): Record<string, unknown> {
  return {
    name: CODEX_OPENLOGOS_PLUGIN_ID,
    source: {
      source: 'local',
      path: `./${CODEX_PERSONAL_PLUGIN_REL_DIR}`,
    },
    policy: {
      installation: 'AVAILABLE',
      authentication: 'ON_INSTALL',
    },
    category: 'Engineering',
  };
}

function upsertCodexMarketplace(root: string): { created: boolean; updated: boolean } {
  const marketplacePath = join(root, CODEX_MARKETPLACE_REL_PATH);
  mkdirSync(dirname(marketplacePath), { recursive: true });

  const entry = createCodexMarketplaceEntry();
  if (!existsSync(marketplacePath)) {
    writeFileSync(marketplacePath, JSON.stringify({
      name: basename(root),
      interface: {
        displayName: `${basename(root)} project plugins`,
      },
      plugins: [entry],
    }, null, 2));
    return { created: true, updated: true };
  }

  let data: Record<string, unknown>;
  try {
    data = JSON.parse(readFileSync(marketplacePath, 'utf-8'));
  } catch {
    return { created: false, updated: false };
  }

  const plugins = Array.isArray(data.plugins)
    ? data.plugins as unknown[]
    : [];
  const index = plugins.findIndex((item) => {
    if (typeof item !== 'object' || item === null) return false;
    const record = item as Record<string, unknown>;
    return record.id === CODEX_OPENLOGOS_PLUGIN_ID
      || record.name === CODEX_OPENLOGOS_PLUGIN_ID
      || record.name === 'OpenLogos';
  });

  let changed = false;
  if (typeof data.name !== 'string' || data.name.length === 0) {
    data.name = basename(root);
    changed = true;
  }
  if (!data.interface || typeof data.interface !== 'object' || Array.isArray(data.interface)) {
    data.interface = { displayName: `${basename(root)} project plugins` };
    changed = true;
  }
  if (index >= 0) {
    const current = plugins[index] as Record<string, unknown>;
    const {
      id: _id,
      path: _path,
      plugin: _plugin,
      description: _description,
      ...preserved
    } = current;
    void _id;
    void _path;
    void _plugin;
    void _description;
    const merged = { ...preserved, ...entry };
    if (JSON.stringify(current) !== JSON.stringify(merged)) {
      plugins[index] = merged;
      changed = true;
    }
  } else {
    plugins.push(entry);
    changed = true;
  }

  if (data.plugins !== plugins) {
    data.plugins = plugins;
    changed = true;
  }

  if (changed) {
    writeFileSync(marketplacePath, JSON.stringify(data, null, 2));
  }
  return { created: false, updated: changed };
}

function upsertCodexPersonalMarketplace(home: string): { created: boolean; updated: boolean; path: string } {
  const marketplacePath = join(home, CODEX_PERSONAL_MARKETPLACE_REL_PATH);
  mkdirSync(dirname(marketplacePath), { recursive: true });

  const entry = createCodexPersonalMarketplaceEntry();
  if (!existsSync(marketplacePath)) {
    writeFileSync(marketplacePath, JSON.stringify({
      name: 'personal',
      interface: {
        displayName: 'Personal',
      },
      plugins: [entry],
    }, null, 2));
    return { created: true, updated: true, path: marketplacePath };
  }

  let data: Record<string, unknown>;
  try {
    data = JSON.parse(readFileSync(marketplacePath, 'utf-8'));
  } catch {
    return { created: false, updated: false, path: marketplacePath };
  }

  const plugins = Array.isArray(data.plugins)
    ? data.plugins as unknown[]
    : [];
  const index = plugins.findIndex((item) => {
    if (typeof item !== 'object' || item === null) return false;
    const record = item as Record<string, unknown>;
    return record.id === CODEX_OPENLOGOS_PLUGIN_ID
      || record.name === CODEX_OPENLOGOS_PLUGIN_ID
      || record.name === 'OpenLogos';
  });

  let changed = false;
  if (data.name !== 'personal') {
    data.name = 'personal';
    changed = true;
  }
  if (!data.interface || typeof data.interface !== 'object' || Array.isArray(data.interface)) {
    data.interface = { displayName: 'Personal' };
    changed = true;
  }
  if (index >= 0) {
    const current = plugins[index] as Record<string, unknown>;
    const {
      id: _id,
      path: _path,
      plugin: _plugin,
      description: _description,
      ...preserved
    } = current;
    void _id;
    void _path;
    void _plugin;
    void _description;
    const merged = { ...preserved, ...entry };
    if (JSON.stringify(current) !== JSON.stringify(merged)) {
      plugins[index] = merged;
      changed = true;
    }
  } else {
    plugins.push(entry);
    changed = true;
  }

  if (data.plugins !== plugins) {
    data.plugins = plugins;
    changed = true;
  }

  if (changed) {
    writeFileSync(marketplacePath, JSON.stringify(data, null, 2));
  }
  return { created: false, updated: changed, path: marketplacePath };
}

function writeCodexRootCompatibilityPlugin(root: string): { created: boolean; updated: boolean; skipped: boolean } {
  const legacyDir = join(root, CODEX_LEGACY_PLUGIN_REL_DIR);
  const pluginJsonPath = join(legacyDir, 'plugin.json');
  if (existsSync(pluginJsonPath) && readCodexPluginName(pluginJsonPath) !== CODEX_OPENLOGOS_PLUGIN_ID) {
    return { created: false, updated: false, skipped: true };
  }

  mkdirSync(legacyDir, { recursive: true });
  const manifest = {
    name: CODEX_OPENLOGOS_PLUGIN_ID,
    version: '0.13.4',
    description: 'OpenLogos methodology — Why→What→How structured AI-driven development',
    skills: `./${CODEX_OPENLOGOS_SKILLS_REL_DIR}/`,
    interface: {
      display_name: 'OpenLogos',
      short_description: 'Structured development: PRD → Design → Scenarios → API → Code',
      default_prompt: ['What should I do next in the OpenLogos workflow?'],
    },
  };
  const next = `${JSON.stringify(manifest, null, 2)}\n`;
  const created = !existsSync(pluginJsonPath);
  if (!created && readFileSync(pluginJsonPath, 'utf-8') === next) {
    return { created: false, updated: false, skipped: false };
  }

  writeFileSync(pluginJsonPath, next);
  return { created, updated: true, skipped: false };
}

function readCodexPluginName(pluginJsonPath: string): string | null {
  try {
    const data = JSON.parse(readFileSync(pluginJsonPath, 'utf-8'));
    return typeof data?.name === 'string' ? data.name : null;
  } catch {
    return null;
  }
}

function removeLegacyOpenLogosCodexPlugin(root: string): boolean {
  const legacyDir = join(root, CODEX_LEGACY_PLUGIN_REL_DIR);
  const pluginJsonPath = join(legacyDir, 'plugin.json');
  if (!existsSync(pluginJsonPath)) return false;

  if (readCodexPluginName(pluginJsonPath) !== CODEX_OPENLOGOS_PLUGIN_ID) return false;

  removeTree(legacyDir);
  return true;
}

function resolveCodexPersonalHome(): string {
  return process.env.OPENLOGOS_CODEX_PERSONAL_HOME || homedir();
}

function shouldSkipCodexPersonalSync(): boolean {
  if (process.env.OPENLOGOS_DISABLE_CODEX_PERSONAL_SYNC === '1') return true;
  return Boolean((process.env.VITEST || process.env.VITEST_WORKER_ID) && !process.env.OPENLOGOS_CODEX_PERSONAL_HOME);
}

function shouldSkipCodexPluginInstall(): boolean {
  return process.env.OPENLOGOS_SKIP_CODEX_PLUGIN_INSTALL === '1'
    || Boolean(process.env.VITEST || process.env.VITEST_WORKER_ID);
}

function installCodexPersonalPlugin(): { status: 'installed' | 'skipped' | 'failed'; error?: string } {
  if (shouldSkipCodexPluginInstall()) return { status: 'skipped' };

  try {
    execSync('codex plugin add openlogos@personal --json', { stdio: 'pipe' });
    return { status: 'installed' };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { status: 'failed', error: message };
  }
}

function deployCodexPersonalPlugin(root: string, locale: Locale, deferred = false): {
  skipped: boolean;
  plugin: { created: boolean; updated: boolean; path?: string };
  marketplace: { created: boolean; updated: boolean; path?: string };
  install: { status: 'installed' | 'skipped' | 'failed'; error?: string };
} {
  if (deferred || shouldSkipCodexPersonalSync()) {
    return {
      skipped: true,
      plugin: { created: false, updated: false },
      marketplace: { created: false, updated: false },
      install: { status: 'skipped' },
    };
  }

  const home = resolveCodexPersonalHome();
  const personalPluginDir = join(home, CODEX_PERSONAL_PLUGIN_REL_DIR);
  const projectPluginDir = join(root, CODEX_OPENLOGOS_PLUGIN_REL_DIR);
  const created = !existsSync(personalPluginDir);
  removeTree(personalPluginDir);
  copyDirRecursive(projectPluginDir, personalPluginDir);

  const skillsSource = findSkillsSource();
  if (skillsSource && existsSync(skillsSource)) {
    writeCodexSkillsToTarget(join(personalPluginDir, 'skills'), skillsSource, locale);
  }

  const marketplace = upsertCodexPersonalMarketplace(home);
  const install = installCodexPersonalPlugin();

  return {
    skipped: false,
    plugin: { created, updated: true, path: personalPluginDir },
    marketplace,
    install,
  };
}

function countSkillDirs(path: string): number {
  if (!existsSync(path)) return 0;
  try {
    return readdirSync(path, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .length;
  } catch {
    return 0;
  }
}

function detectCodexProjectSkillBoundary(
  root: string,
  legacyOpenLogosPluginRemoved = false,
): { legacySkillCount: number; projectPluginCount: number; hasLegacyPlugin: boolean; legacyOpenLogosPluginRemoved: boolean } {
  const legacySkillCount = countSkillDirs(join(root, '.agents', 'skills'));
  let projectPluginCount = 0;
  const pluginsDir = join(root, '.agents', 'plugins');
  if (existsSync(pluginsDir)) {
    try {
      projectPluginCount = readdirSync(pluginsDir, { withFileTypes: true })
        .filter(entry => entry.isDirectory() && entry.name !== CODEX_OPENLOGOS_PLUGIN_ID)
        .length;
    } catch { /* ignore unreadable project plugin dirs */ }
  }
  return {
    legacySkillCount,
    projectPluginCount,
    hasLegacyPlugin: existsSync(join(root, '.codex-plugin')),
    legacyOpenLogosPluginRemoved,
  };
}

export function deployCodexPlugin(root: string, locale: Locale = 'en', deferPersonal = false): {
  target: string;
  config: { created: boolean; updated: boolean };
  marketplace: { created: boolean; updated: boolean };
  personal: {
    skipped: boolean;
    plugin: { created: boolean; updated: boolean; path?: string };
    marketplace: { created: boolean; updated: boolean; path?: string };
    install: { status: 'installed' | 'skipped' | 'failed'; error?: string };
  };
  compatibilityPlugin: { created: boolean; updated: boolean; skipped: boolean };
  boundary: { legacySkillCount: number; projectPluginCount: number; hasLegacyPlugin: boolean; legacyOpenLogosPluginRemoved: boolean };
} | null {
  const source = findCodexPluginTemplateSource();
  if (!source || !existsSync(source)) return null;

  const pluginDir = join(root, CODEX_OPENLOGOS_PLUGIN_REL_DIR);
  const codexPluginDir = join(pluginDir, '.codex-plugin');
  const hooksDir = join(pluginDir, 'hooks');
  mkdirSync(codexPluginDir, { recursive: true });
  mkdirSync(hooksDir, { recursive: true });

  const pluginJsonSrc = join(source, 'plugin.json');
  const hookSrc = join(source, 'session-start.sh');

  if (!existsSync(pluginJsonSrc) || !existsSync(hookSrc)) return null;

  copyFileSync(pluginJsonSrc, join(codexPluginDir, 'plugin.json'));
  const hookDest = join(hooksDir, 'session-start.sh');
  copyFileSync(hookSrc, hookDest);
  try { chmodSync(hookDest, 0o755); } catch { /* ignore on platforms that don't support chmod */ }

  const marketplaceResult = upsertCodexMarketplace(root);
  const configResult = mergeCodexConfig(root);
  const legacyOpenLogosPluginRemoved = removeLegacyOpenLogosCodexPlugin(root);
  const compatibilityPlugin = writeCodexRootCompatibilityPlugin(root);
  const personal = deployCodexPersonalPlugin(root, locale, deferPersonal);
  const boundary = detectCodexProjectSkillBoundary(root, legacyOpenLogosPluginRemoved);

  const targetLabel = locale === 'zh'
    ? '.agents/plugins/openlogos/ + ~/.agents/plugins/marketplace.json + ~/.codex plugin cache + .codex/config.toml'
    : '.agents/plugins/openlogos/ + ~/.agents/plugins/marketplace.json + ~/.codex plugin cache + .codex/config.toml';

  return { target: targetLabel, config: configResult, marketplace: marketplaceResult, personal, compatibilityPlugin, boundary };
}

function mergeOpenCodeConfig(root: string) {
  const configPath = join(root, 'opencode.json');
  const defaultConfig: Record<string, unknown> = {
    '$schema': 'https://opencode.ai/config.json',
    permission: {
      bash: 'ask',
      edit: 'ask',
      read: 'allow',
      glob: 'allow',
      grep: 'allow',
      skill: 'allow',
    },
  };

  if (!existsSync(configPath)) {
    writeFileSync(configPath, JSON.stringify(defaultConfig, null, 2));
    return { created: true, updated: true };
  }

  let changed = false;
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(readFileSync(configPath, 'utf-8'));
  } catch {
    // invalid json: keep file intact and skip merge
    return { created: false, updated: false };
  }

  if (!data['$schema']) {
    data['$schema'] = 'https://opencode.ai/config.json';
    changed = true;
  }

  const permission = (data.permission && typeof data.permission === 'object' && !Array.isArray(data.permission))
    ? data.permission as Record<string, unknown>
    : {};
  const defaults = defaultConfig.permission as Record<string, unknown>;

  for (const [key, value] of Object.entries(defaults)) {
    if (!(key in permission)) {
      permission[key] = value;
      changed = true;
    }
  }

  data.permission = permission;

  if (changed) {
    writeFileSync(configPath, JSON.stringify(data, null, 2));
  }
  return { created: false, updated: changed };
}

export function findClaudePluginTemplateSource(): string | null {
  const currentFile = fileURLToPath(import.meta.url);
  const currentDir = dirname(currentFile);

  // npm package layout: <pkg>/dist/commands/init.js → <pkg>/claude-plugin-template/
  const packageTemplate = join(currentDir, '..', '..', 'claude-plugin-template');
  if (existsSync(packageTemplate)) return packageTemplate;

  // dev layout: cli/src/commands/init.ts → <repo>/plugin/
  const devTemplate = join(currentDir, '..', '..', '..', 'plugin');
  if (existsSync(devTemplate)) return devTemplate;

  return null;
}

// fix-claude-guard-hook-project-dir-and-sync-deploy：hook 注册统一为 Claude Code 官方项目根定位。
// fix-claude-hook-windows-powershell-fallback：托管 hook 的命令、封闭表识别与迁移集中在 claude-hook-registry；
// `.claude/settings.json` 的全部写回（SessionStart、PreToolUse、事后检查、回复语言）都以原文最小文本编辑完成
// （功能规格 §2.105.4「写回方式」、§2.89.2），不整文件重新序列化。
export {
  CLAUDE_GUARD_HOOK_COMMAND, CLAUDE_GUARD_HOOK_LEGACY_COMMAND, CLAUDE_PHASE_HOOK_COMMAND, CLAUDE_PHASE_HOOK_LEGACY_COMMAND,
  CLAUDE_GUARD_HOOK_MATCHER, CLAUDE_ENGINE_REL, CLAUDE_POST_CHECK_COMMAND, CLAUDE_STOP_CHECK_COMMAND,
} from '../lib/claude-hook-registry.js';

export const CLAUDE_POST_HOOKS: ReadonlyArray<{ event: string; matcher: string | null; command: string }> = [
  CLAUDE_HOOK_EVENT_SPECS.PostToolUse, CLAUDE_HOOK_EVENT_SPECS.PostToolUseFailure, CLAUDE_HOOK_EVENT_SPECS.Stop,
].map(spec => ({ event: spec.event, matcher: spec.matcher, command: spec.current }));

/** settings.json 顶层必须是 JSON 对象；数组 / 标量与非法 JSON 同样按损坏处理（sync-claude-response-language C03）。 */
function readSettingsObjectText(settingsPath: string): string | null {
  if (!existsSync(settingsPath)) return null;
  const text = readFileSync(settingsPath, 'utf-8');
  try {
    if (parseJsonText(text).kind !== 'object') return null; // 顶层非对象按损坏处理，原样保留
  } catch {
    return null; // Malformed JSON — leave file intact, skip merge
  }
  return text;
}

/** 依次对若干事件做封闭表迁移；只在原文发生变化时写回。 */
function mergeClaudeHookEvents(root: string, specs: ClaudeHookEventSpec[]): boolean {
  const settingsPath = join(root, '.claude', 'settings.json');
  const before = readSettingsObjectText(settingsPath);
  if (before === null) return false;
  let text = before;
  for (const spec of specs) text = mergeClaudeHookEvent(text, spec, { projectRoot: root });
  if (text === before) return false;
  writeFileSync(settingsPath, text);
  return true;
}

/** PreToolUse guard hook（spec/pretooluse-guard.md §hook 注册形态）：封闭表识别、纯托管分组 matcher 原地升级。 */
function mergeClaudePreToolUseGuard(root: string): boolean {
  return mergeClaudeHookEvents(root, [CLAUDE_HOOK_EVENT_SPECS.PreToolUse]); // SessionStart merge creates the file first
}

/**
 * guard-versioned-content-scope：事后检查引擎 hook（spec/pretooluse-guard.md「Claude Code hook 注册与引擎分发」）。
 * PostToolUse / PostToolUseFailure / Stop 按封闭表迁移：缺失则追加标准分组；纯托管分组 matcher 就地校正；
 * 混合分组保留原 matcher 与用户条目、托管条目移入标准分组；同一事件多条托管条目收敛为一条。
 * settings.json 不存在或不可解析时不写。返回是否发生变更。
 */
export function mergeClaudePostCheckHooks(root: string): boolean {
  return mergeClaudeHookEvents(root, [
    CLAUDE_HOOK_EVENT_SPECS.PostToolUse, CLAUDE_HOOK_EVENT_SPECS.PostToolUseFailure, CLAUDE_HOOK_EVENT_SPECS.Stop,
  ]);
}

/**
 * Merges the openlogos SessionStart hook into .claude/settings.json.
 * 文件不存在时整文件新建骨架；已存在时按封闭表迁移。Returns whether the file was created or updated.
 */
function mergeClaudeSettings(root: string): { created: boolean; updated: boolean } {
  const settingsDir = join(root, '.claude');
  const settingsPath = join(settingsDir, 'settings.json');
  mkdirSync(settingsDir, { recursive: true });

  if (!existsSync(settingsPath)) {
    const initial = {
      hooks: {
        SessionStart: [{ hooks: [{ type: 'command', command: CLAUDE_HOOK_EVENT_SPECS.SessionStart.current }] }],
      },
    };
    writeFileSync(settingsPath, JSON.stringify(initial, null, 2));
    return { created: true, updated: true };
  }
  return { created: false, updated: mergeClaudeHookEvents(root, [CLAUDE_HOOK_EVENT_SPECS.SessionStart]) };
}

/**
 * sync-claude-response-language（功能规格 §2.89）：项目 locale → Claude Code `language` 设置的托管值。
 * 托管值集合即本表取值，按字符串精确比较；不在集合内的值一律视为用户自定义值。
 */
export const CLAUDE_LANGUAGE_BY_LOCALE: Readonly<Record<Locale, string>> = { zh: 'chinese', en: 'english' };

/**
 * 按 locale 合并项目 `.claude/settings.json` 顶层 `language`（§2.89.2）：缺失则在顶层末尾插入成员、托管值跟随
 * locale 时只替换值字面量、自定义值保留（由调用方提示）、非法 JSON / 顶层非对象原样保留。
 * 只在变更时写回，且以最小文本编辑完成，`language` 片段之外的字节不变。
 */
export function mergeClaudeLanguageSetting(root: string, locale: Locale): { updated: boolean; customValue?: unknown } {
  const settingsPath = join(root, '.claude', 'settings.json');
  const text = readSettingsObjectText(settingsPath);
  if (text === null) return { updated: false };
  const rootNode = parseJsonText(text);
  const target = CLAUDE_LANGUAGE_BY_LOCALE[locale];
  const existing = memberOf(rootNode, 'language');
  if (existing) {
    const current = nodeValue(text, existing.value);
    if (current === target) return { updated: false };
    if (typeof current !== 'string' || !Object.values(CLAUDE_LANGUAGE_BY_LOCALE).includes(current)) {
      return { updated: false, customValue: current };
    }
  }
  writeFileSync(settingsPath, setObjectMember(text, rootNode, rootNode, 'language', target));
  return { updated: true };
}

export function deployClaudeCodePlugin(root: string, locale: Locale = 'en'): {
  commandCount: number;
  agentCount: number;
  hooksUpdated: boolean;
  skipped: boolean;
} | null {
  const source = findClaudePluginTemplateSource();
  if (!source || !existsSync(source)) return null;

  // fix-claude-guard-hook-project-dir-and-sync-deploy（缺陷③）：guard 资产（bin + hook 注册/迁移）
  // 是 sync 托管资产面成员，**恒部署**——不得被 commands 幂等 skip 一并跳过，否则存量项目永远补不齐硬闸。
  const guardAssetsUpdated = deployClaudeGuardAssets(root, source);
  // sync-claude-response-language：language 合并紧随 hooks 合并（骨架已由 SessionStart 合并创建），
  // 同属恒部署路径（§2.89.3）。
  const languageResult = mergeClaudeLanguageSetting(root, locale);
  if ('customValue' in languageResult) {
    console.log(`  ℹ ${t(locale, 'init.claudeLanguageCustom', { value: JSON.stringify(languageResult.customValue) })}`);
  }
  const guardHooksUpdated = guardAssetsUpdated || languageResult.updated;

  // Idempotency check: if commands dir already has files, skip commands/agents deployment
  const commandsTargetDir = join(root, '.claude', 'commands', 'openlogos');
  if (existsSync(commandsTargetDir)) {
    try {
      const existing = readdirSync(commandsTargetDir).filter(f => f.endsWith('.md'));
      if (existing.length > 0) {
        return { commandCount: 0, agentCount: 0, hooksUpdated: guardHooksUpdated, skipped: true };
      }
    } catch { /* fall through to deploy */ }
  }

  // Deploy commands: plugin/commands/*.md → .claude/commands/openlogos/
  let commandCount = 0;
  const commandsSrcDir = join(source, 'commands');
  if (existsSync(commandsSrcDir)) {
    mkdirSync(commandsTargetDir, { recursive: true });
    for (const file of readdirSync(commandsSrcDir).filter(f => f.endsWith('.md'))) {
      copyFileSync(join(commandsSrcDir, file), join(commandsTargetDir, file));
      commandCount++;
    }
  }

  // Deploy agents: plugin/agents/*.md → .claude/agents/
  let agentCount = 0;
  const agentsSrcDir = join(source, 'agents');
  if (existsSync(agentsSrcDir)) {
    const agentsTargetDir = join(root, '.claude', 'agents');
    mkdirSync(agentsTargetDir, { recursive: true });
    for (const file of readdirSync(agentsSrcDir).filter(f => f.endsWith('.md'))) {
      copyFileSync(join(agentsSrcDir, file), join(agentsTargetDir, file));
      agentCount++;
    }
  }

  return {
    commandCount,
    agentCount,
    hooksUpdated: guardHooksUpdated,
    skipped: false,
  };
}

/**
 * fix-claude-guard-hook-project-dir-and-sync-deploy：guard 资产两件套的恒部署入口
 * （init/adopt/sync 共用）——bin 以随包字节刷新（版本化哈希由 asset-manifest 登记），
 * hook 注册走幂等迁移语义。返回 settings.json 是否发生变更。
 */
export function deployClaudeGuardAssets(root: string, source: string): boolean {
  const binTargetDir = join(root, '.claude', 'openlogos', 'bin');

  // Deploy bin: plugin/bin/openlogos-phase → .claude/openlogos/bin/openlogos-phase
  const binSrc = join(source, 'bin', 'openlogos-phase');
  if (existsSync(binSrc)) {
    mkdirSync(binTargetDir, { recursive: true });
    const binDest = join(binTargetDir, 'openlogos-phase');
    copyFileSync(binSrc, binDest);
    try { chmodSync(binDest, 0o755); } catch { /* ignore on platforms that don't support chmod */ }
  }

  // Deploy bin: plugin/bin/guard-check → .claude/openlogos/bin/guard-check
  const guardSrc = join(source, 'bin', 'guard-check');
  if (existsSync(guardSrc)) {
    mkdirSync(binTargetDir, { recursive: true });
    const guardDest = join(binTargetDir, 'guard-check');
    copyFileSync(guardSrc, guardDest);
    try { chmodSync(guardDest, 0o755); } catch { /* ignore on platforms that don't support chmod */ }
  }

  // Deploy bin: plugin/bin/guard-post-check.cjs → .claude/openlogos/bin/guard-post-check.cjs（事后检查引擎）。
  // 随包缺少引擎：fail loud 点名资产路径，且不注册指向缺失文件的 PostToolUse / PostToolUseFailure / Stop hook。
  const engineSrc = join(source, 'bin', 'guard-post-check.cjs');
  const engineAvailable = existsSync(engineSrc);
  if (engineAvailable) {
    mkdirSync(binTargetDir, { recursive: true });
    const engineDest = join(binTargetDir, 'guard-post-check.cjs');
    copyFileSync(engineSrc, engineDest);
    try { chmodSync(engineDest, 0o755); } catch { /* ignore on platforms that don't support chmod */ }
  } else {
    console.error(`Error: 随包资产缺失：${engineSrc}（guard 事后检查引擎）；未注册事后检查 hook，请重新安装 openlogos 后再运行 openlogos sync。`);
    process.exitCode = 1;
  }

  // Merge SessionStart hook into .claude/settings.json（创建骨架先行）
  const settingsResult = mergeClaudeSettings(root);

  // Merge PreToolUse guard hook into .claude/settings.json
  const guardUpdated = mergeClaudePreToolUseGuard(root);

  // Merge PostToolUse / PostToolUseFailure / Stop 事后检查 hook（引擎在盘才注册）
  const postUpdated = engineAvailable ? mergeClaudePostCheckHooks(root) : false;

  return settingsResult.updated || guardUpdated || postUpdated;
}

export function deployOpenCodePlugin(root: string, locale: Locale = 'en'): { target: string; config: { created: boolean; updated: boolean }; commandCount: number } | null {
  const source = findOpenCodePluginTemplateSource();
  if (!source || !existsSync(source)) return null;

  const pluginTargetDir = join(root, '.opencode', 'plugins');
  mkdirSync(pluginTargetDir, { recursive: true });

  const sourceFile = join(source, 'openlogos.js');
  if (!existsSync(sourceFile)) return null;

  copyFileSync(sourceFile, join(pluginTargetDir, 'openlogos.js'));
  const configResult = mergeOpenCodeConfig(root);

  let commandCount = 0;
  const commandsSourceDir = join(source, 'commands');
  if (existsSync(commandsSourceDir)) {
    const commandsTargetDir = join(root, '.opencode', 'commands');
    mkdirSync(commandsTargetDir, { recursive: true });
    for (const file of readdirSync(commandsSourceDir).filter(f => f.endsWith('.md'))) {
      copyFileSync(join(commandsSourceDir, file), join(commandsTargetDir, file));
      commandCount++;
    }
  }

  return {
    target: locale === 'zh' ? '.opencode/plugins/openlogos.js + opencode.json' : '.opencode/plugins/openlogos.js + opencode.json',
    config: configResult,
    commandCount,
  };
}

export function deploySpecs(root: string): { count: number } | null {
  const source = findSpecSource();
  if (!source || !existsSync(source)) return null;

  const targetDir = join(root, 'logos', 'spec');
  mkdirSync(targetDir, { recursive: true });

  const files = readdirSync(source).filter(f => f.endsWith('.md') || f.endsWith('.json'));
  for (const file of files) {
    copyFileSync(join(source, file), join(targetDir, file));
  }

  return { count: files.length };
}

function readProjectLaunched(root: string): boolean {
  const yamlPath = join(root, 'logos', 'logos-project.yaml');
  if (!existsSync(yamlPath)) return false;

  try {
    const yaml = parseYaml(readFileSync(yamlPath, 'utf-8'));
    if (Array.isArray(yaml?.modules)) {
      return (yaml.modules as Array<{ lifecycle?: string }>).some(m => m.lifecycle === 'launched');
    }
  } catch { /* ignore invalid project index */ }

  return false;
}

type DeployLogMode = 'deployed' | 'synced';

export function deployAiToolAssets(
  root: string,
  aiTools: AiToolId[],
  locale: Locale,
  isLaunched: boolean,
  mode: DeployLogMode = 'deployed',
  log: (line: string) => void = console.log,
  deferPersonal = false,
) {
  const skillMessageKey = mode === 'synced' ? 'init.skillsSynced' : 'init.skillsDeployed';
  const opencodeMessageKey = mode === 'synced' ? 'init.opencodePluginSynced' : 'init.opencodePluginDeployed';
  const codexMessageKey = mode === 'synced' ? 'init.codexPluginSynced' : 'init.codexPluginDeployed';
  const claudeMessageKey = mode === 'synced' ? 'init.claudePluginSynced' : 'init.claudePluginDeployed';

  for (const tool of aiTools.filter(tool => !isProjectHost(tool) && tool !== 'zcode' && tool !== 'qoder' && tool !== 'workbuddy' && tool !== 'cursor')) {
    const deployResult = deploySkills(root, tool, locale, isLaunched);
    if (deployResult && deployResult.count > 0) {
      log(`  ✓ ${t(locale, skillMessageKey, { count: String(deployResult.count), target: deployResult.target })}`);
    }
  }

  if (aiTools.includes('cursor')) {
    const source = findCursorPluginTemplateSource();
    if (!source) throw new Error('Cursor plugin template not found.');
    // 多文件 Skill 资产（如 ui-ux-pro-max 的 scripts/data）仍落 logos/skills（与其他宿主一致）。
    const skillsSource = findSkillsSource();
    if (skillsSource && existsSync(skillsSource)) deployMultiFileSkillAssets(skillsSource, root);
    const claudeTemplate = findClaudePluginTemplateSource();
    const result = deployCursorAssets(root, source, {
      skills: findSkillsSource(),
      commands: claudeTemplate ? join(claudeTemplate, 'commands') : null,
      // 事后检查引擎包内唯一源（与 .claude/openlogos/bin/guard-post-check.cjs 同一份字节）
      engine: claudeTemplate ? join(claudeTemplate, 'bin', 'guard-post-check.cjs') : null,
    }, SKILL_NAMES, locale);
    log(`  ✓ ${localizedCursorResult(locale, result)}`);
    // guard 部分强度提示行（capability honesty，固定必显，不随 locale 翻译协议表述）
    log(`  ℹ ${CURSOR_GUARD_STRENGTH_NOTICE_ZH}`);
  }

  if (aiTools.includes('opencode')) {
    const pluginResult = deployOpenCodePlugin(root, locale);
    if (pluginResult) {
      log(`  ✓ ${t(locale, opencodeMessageKey, { target: pluginResult.target })}`);
      if (pluginResult.config.created) {
        log(`  ✓ ${t(locale, 'init.opencodeConfigCreated')}`);
      } else if (pluginResult.config.updated) {
        log(`  ✓ ${t(locale, 'init.opencodeConfigUpdated')}`);
      }
      if (pluginResult.commandCount > 0) {
        log(`  ✓ ${t(locale, 'init.opencodeCommandsDeployed', { count: String(pluginResult.commandCount) })}`);
      }
    }
  }

  if (aiTools.includes('codex')) {
    const codexResult = deployCodexPlugin(root, locale, deferPersonal);
    if (codexResult) {
      log(`  ✓ ${t(locale, codexMessageKey, { target: codexResult.target })}`);
      if (codexResult.config.created) {
        log(`  ✓ ${t(locale, 'init.codexConfigCreated')}`);
      } else if (codexResult.config.updated) {
        log(`  ✓ ${t(locale, 'init.codexConfigUpdated')}`);
      }
      if (codexResult.personal.install.status === 'installed') {
        log(`  ✓ ${t(locale, 'init.codexPersonalPluginInstalled')}`);
      } else if (codexResult.personal.install.status === 'failed') {
        console.warn(`  ⚠ ${t(locale, 'init.codexPersonalPluginInstallFailed')}`);
      }
      if (
        codexResult.boundary.legacySkillCount > 0
        || codexResult.boundary.projectPluginCount > 0
        || codexResult.boundary.hasLegacyPlugin
      ) {
        log(`  ℹ ${t(locale, 'init.codexProjectSkillsPreserved')}`);
      }
    }
  }

  if (aiTools.includes('claude-code')) {
    const claudeResult = deployClaudeCodePlugin(root, locale);
    if (claudeResult) {
      if (claudeResult.skipped) {
        log(`  ℹ ${t(locale, 'init.claudePluginSkipped')}`);
      } else {
        log(`  ✓ ${t(locale, claudeMessageKey, { commandCount: String(claudeResult.commandCount), agentCount: String(claudeResult.agentCount) })}`);
        if (claudeResult.hooksUpdated) {
          log(`  ✓ ${t(locale, 'init.claudeHooksUpdated')}`);
        }
      }
    }
    // fix-claude-hook-windows-powershell-fallback（§2.105.5）：win32 上 Claude Code 可能找不到 Git Bash 时，
    // 只向 stderr 输出前提警告；stdout 与退出码不变，非 Windows 不检查。
    warnIfGitBashMissing(locale, defaultGitBashDeps());
  }

  if (aiTools.includes('zcode')) {
    const source = findZCodePluginTemplateSource();
    if (!source) throw new Error('ZCode plugin template not found.');
    const claudeTemplate = findClaudePluginTemplateSource();
    const result = deployZCodeAssets(root, source, {
      skills: findSkillsSource(),
      commands: claudeTemplate ? join(claudeTemplate, 'commands') : null,
      agents: claudeTemplate ? join(claudeTemplate, 'agents') : null,
    });
    log(`  ✓ ${localizedZCodeResult(locale, result)}`);
  }

  if (aiTools.includes('qoder')) {
    const source = findQoderPluginTemplateSource();
    if (!source) throw new Error('Qoder plugin template not found.');
    const claudeTemplate = findClaudePluginTemplateSource();
    const result = deployQoderAssets(root, source, {
      skills: findSkillsSource(),
      commands: claudeTemplate ? join(claudeTemplate, 'commands') : null,
      agents: claudeTemplate ? join(claudeTemplate, 'agents') : null,
    });
    log(`  ✓ ${localizedQoderResult(locale, result)}`);
  }

  if (aiTools.includes('workbuddy')) {
    const source = findWorkBuddyPluginTemplateSource();
    if (!source) throw new Error('WorkBuddy plugin template not found.');
    const claudeTemplate = findClaudePluginTemplateSource();
    const result = deployWorkBuddyAssets(root, source, {
      skills: findSkillsSource(),
      commands: claudeTemplate ? join(claudeTemplate, 'commands') : null,
      agents: claudeTemplate ? join(claudeTemplate, 'agents') : null,
    });
    log(`  ✓ ${localizedWorkBuddyResult(locale, result)}`);
  }
}

function countMarker(content: string, marker: string): number {
  return content.split(marker).length - 1;
}

function normalizeForLegacyCompare(content: string): string {
  return content.replace(/\r\n/g, '\n').trim();
}

function withoutManagedMarkers(content: string): string {
  return content
    .replace(new RegExp(`^\\s*${OPENLOGOS_BEGIN_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'gm'), '')
    .replace(new RegExp(`^\\s*${OPENLOGOS_END_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'gm'), '')
    .trim();
}

export function createManagedInstructionBlock(generatedContent: string): string {
  const body = withoutManagedMarkers(generatedContent);
  return `${OPENLOGOS_BEGIN_MARKER}\n${body}\n${OPENLOGOS_END_MARKER}\n`;
}

export function mergeInstructionFileContent(existingContent: string | null, generatedContent: string): string {
  const eol = existingContent?.includes('\r\n') ? '\r\n' : '\n';
  const block = createManagedInstructionBlock(generatedContent).replace(/\r?\n/g, eol);
  if (existingContent === null || existingContent.length === 0) return block;

  const beginCount = countMarker(existingContent, OPENLOGOS_BEGIN_MARKER);
  const endCount = countMarker(existingContent, OPENLOGOS_END_MARKER);

  if (beginCount !== endCount || beginCount > 1) {
    throw new Error('Invalid OpenLogos managed block markers: expected exactly one complete block or no markers.');
  }

  if (beginCount === 1) {
    const beginIndex = existingContent.indexOf(OPENLOGOS_BEGIN_MARKER);
    const endIndex = existingContent.indexOf(OPENLOGOS_END_MARKER);
    if (endIndex < beginIndex) {
      throw new Error('Invalid OpenLogos managed block markers: end marker appears before begin marker.');
    }
    return existingContent.slice(0, beginIndex) + block.trimEnd() + existingContent.slice(endIndex + OPENLOGOS_END_MARKER.length);
  }

  if (normalizeForLegacyCompare(existingContent) === normalizeForLegacyCompare(generatedContent)) {
    return block;
  }

  let prefix = existingContent;
  if (!prefix.endsWith('\n')) prefix += eol;
  if (!prefix.endsWith(eol + eol)) prefix += eol;
  return prefix + block;
}

function resolveInstructionFilePath(root: string, fileName: 'AGENTS.md' | 'CLAUDE.md'): string {
  const desired = fileName.toLowerCase();
  const entries = readdirSync(root);
  const exactEntry = entries.find(entry => entry === fileName);
  if (exactEntry) return join(root, exactEntry);

  const matches = entries.filter(entry => entry.toLowerCase() === desired);
  if (matches.length === 1) return join(root, matches[0]);
  if (matches.length > 1) {
    throw new Error(`Multiple case variants found for ${fileName}: ${matches.join(', ')}`);
  }
  return join(root, fileName);
}

export function writeManagedInstructionFile(root: string, fileName: 'AGENTS.md' | 'CLAUDE.md', generatedContent: string): string {
  const targetPath = resolveInstructionFilePath(root, fileName);
  const existing = existsSync(targetPath) ? readFileSync(targetPath, 'utf-8') : null;
  writeFileSync(targetPath, mergeInstructionFileContent(existing, generatedContent));
  return targetPath;
}

export function writeInstructionFiles(root: string, locale: Locale, rawAiTool: unknown, isLaunched: LifecycleInput) {
  writeManagedInstructionFile(
    root,
    'AGENTS.md',
    createAgentsMd(locale, resolveDocsAiToolForTarget(rawAiTool, 'agents'), 'agents', isLaunched),
  );
  writeManagedInstructionFile(
    root,
    'CLAUDE.md',
    createAgentsMd(locale, resolveDocsAiToolForTarget(rawAiTool, 'claude'), 'claude', isLaunched),
  );
}

/** mixed 视图对 Cursor policy 规则的改写表（spec/agents-md.md「混合生命周期项目的变更管理条款生成」）。 */
const POLICY_MIXED_REPLACEMENTS: Record<Locale, Array<[string, string]>> = {
  zh: [
    ['- **有 guard 文件** → 可以修改代码，但只能在该提案范围内修改', '- **有 guard 文件** → launched 模块文件、共享配置与未归属文件可以修改，但只能在该提案范围内修改'],
    ['- **无 guard 文件** → **禁止修改任何源代码**', '- **无 guard 文件** → **禁止修改 launched 模块文件、共享配置与未归属文件**'],
    ['- 发现 bug/问题时：', '- 在 launched 模块文件、共享配置或未归属文件中发现 bug/问题时：'],
    ['- 修改代码前：', '- 修改 launched 模块文件、共享配置或未归属文件前：'],
  ],
  en: [
    ['- **Guard file exists** → you may modify code, but only within the scope of that proposal', '- **Guard file exists** → launched module files, shared configuration and unattributed files may be modified, but only within the scope of that proposal'],
    ['- **No guard file** → **modifying source code is FORBIDDEN**', '- **No guard file** → **modifying launched module files, shared configuration and unattributed files is FORBIDDEN**'],
    ['- When you discover a bug/issue:', '- When you discover a bug/issue in launched module files, shared configuration or unattributed files:'],
    ['- Before modifying code:', '- Before modifying launched module files, shared configuration or unattributed files:'],
  ],
};

/** mixed 视图对 AGENTS.md / CLAUDE.md 变更管理段的改写表。 */
const AGENTS_MIXED_REPLACEMENTS: Record<Locale, Array<[string, string]>> = {
  zh: [
    ['- **有 guard 文件** → 可以修改代码，但 **只能在该提案范围内** 修改', '- **有 guard 文件** → launched 模块文件、共享配置与未归属文件可以修改，但 **只能在该提案范围内** 修改'],
    ['- **无 guard 文件** → **禁止修改任何源代码**', '- **无 guard 文件** → **禁止修改 launched 模块文件、共享配置与未归属文件**'],
    ['- **发现 bug/问题时**：', '- **在 launched 模块文件、共享配置或未归属文件中发现 bug/问题时**：'],
    ['- **修改代码前**：', '- **修改 launched 模块文件、共享配置或未归属文件前**：'],
  ],
  en: [
    ['- **Guard file exists** → you may modify code, but **only within the scope of that proposal**', '- **Guard file exists** → launched module files, shared configuration and unattributed files may be modified, but **only within the scope of that proposal**'],
    ['- **No guard file** → **modifying source code is FORBIDDEN**', '- **No guard file** → **modifying launched module files, shared configuration and unattributed files is FORBIDDEN**'],
    ['- **When you discover a bug/issue**:', '- **When you discover a bug/issue in launched module files, shared configuration or unattributed files**:'],
    ['- **Before modifying code**:', '- **Before modifying launched module files, shared configuration or unattributed files**:'],
  ],
};

export function generatePolicyMdc(locale: Locale, lifecycle: LifecycleInput = false): string {
  const view = toLifecycleView(lifecycle);
  const isLaunched = view.kind !== 'initial';
  const langSection = locale === 'zh'
    ? `## ⚠️ 语言策略（最高优先级）

本项目的文档语言为 **中文**（配置于 \`logos/logos.config.json\` → \`locale: "zh"\`）。

**你的所有输出——包括生成的文档、代码注释、回复消息——必须使用中文。**
即使 Skill 文件使用其他语言编写，你的输出也必须是中文。
违反此规则将导致产出不可用。`
    : `## ⚠️ Language Policy (Highest Priority)

This project's document language is **English** (configured in \`logos/logos.config.json\` → \`locale: "en"\`).

**ALL your output — including generated documents, code comments, and responses — MUST be in English.**
Even if Skill files are written in another language, your output MUST be in English.
Violating this rule will render the output unusable.`;

  let changeMgmtSection = isLaunched
    ? (locale === 'zh'
      ? `## ⛔ 变更管理（强制执行）

本项目使用 \`logos/.openlogos-guard\` 锁文件来追踪活跃变更。
- **有 guard 文件** → 可以修改代码，但只能在该提案范围内修改
- **无 guard 文件** → **禁止修改任何源代码**，必须先运行 \`openlogos change <slug>\`

### 行为约束
- 发现 bug/问题时：只输出分析和方案，**禁止直接修改代码**
- 修改代码前：先确认 guard 文件存在且修改在提案范围内
- 唯一例外：纯 typo 修复、\`README.md\` 等非方法论文件
- 保护范围配置：\`.gitignore\`、\`.git/info/exclude\` 与 \`logos/logos.config.json\` 的 \`guard\` 字段决定 guard 的保护范围，不得直接修改；需要忽略或豁免路径时，直接执行 \`openlogos ignore add|remove …\` 或 \`openlogos exempt add|remove …\`（\`list\` 不受限），由宿主对这次命令弹出原生审批、用户批准后执行；若 guard 提示当前权限模式下宿主不会弹出审批，请用户在终端用 \`! <命令原文>\` 自行执行，或切换到默认权限模式后重试，不得以对话中的口头同意替代审批。\`logos/logos.config.json\` 的其他字段（如 \`verify.requirements\`）只在已立案且属于当前提案范围时，由实现任务直接修改。
- 合并之后改规格：提案存在 \`SPEC_MERGED\` 后，其中记录的合并目标（包括根目录 \`spec/\`、\`skills/\` 等，不只 \`logos/resources/\`）只能改本提案 \`deltas/\` 下对应的 delta，由增量合并（\`openlogos merge <slug>\`）落盘；不得直接修改这些主文档。已经直接改过时：与新 delta 合并结果相同的改动由普通 merge 自动采用，其余用 \`openlogos merge <slug> --restore-drift\` 先存补丁再按 delta 写回。`
      : `## ⛔ Change Management (Enforced)

This project uses \`logos/.openlogos-guard\` lock file to track active changes.
- **Guard file exists** → you may modify code, but only within the scope of that proposal
- **No guard file** → **modifying source code is FORBIDDEN** — run \`openlogos change <slug>\` first

### Behavioral Constraints
- When you discover a bug/issue: only output analysis and proposed fix — do NOT modify code directly
- Before modifying code: verify the guard file exists and changes are within the proposal scope
- Only exception: pure typo fixes, \`README.md\` and other non-methodology files
- Protection scope: \`.gitignore\`, \`.git/info/exclude\` and the \`guard\` field of \`logos/logos.config.json\` define the guard's protection scope and must not be edited directly. To ignore or exempt a path, run \`openlogos ignore add|remove …\` or \`openlogos exempt add|remove …\` directly (\`list\` is unrestricted); the host will show its native approval prompt for that command and it runs only after the user approves. If the guard reports that the current permission mode will not show an approval prompt, ask the user to run \`! <command>\` in the terminal or switch to the default permission mode and retry; a verbal "yes" in the conversation never replaces the approval. Other fields of \`logos/logos.config.json\` (such as \`verify.requirements\`) may be edited directly by the implementation task only when a change proposal is active and the edit is within its scope.
- Changing specs after merge: once the proposal has \`SPEC_MERGED\`, the merged targets it records (including root \`spec/\` and \`skills/\`, not only \`logos/resources/\`) may only be changed through the matching delta under this proposal's \`deltas/\`, written by the incremental merge (\`openlogos merge <slug>\`); do not edit those main documents directly. If they were edited directly: edits identical to the new delta's merge result are adopted by a plain merge; for the rest, run \`openlogos merge <slug> --restore-drift\` to save a patch and rewrite from the delta.`)
    : (locale === 'zh'
      ? `## 变更管理（自动判断）

**判断依据**：检查 \`logos-project.yaml\` 中是否存在 \`lifecycle: launched\` 的模块。
- **存在任何 launched 模块** → 必须先创建变更提案，再修改任何代码或文档
- **不存在任何 launched 模块** → 按 Phase 推进即可，无需变更提案

当前项目处于初始开发阶段，按照 Phase 1 → 2 → 3 的顺序逐步创建文档。
首轮开发完成后，运行 \`openlogos launch\` 激活变更管理。`
      : `## Change Management (Auto-detect)

**How to determine**: Check \`logos-project.yaml\` for any module with \`lifecycle: launched\`.
- **Any launched module exists** → you MUST create a change proposal before modifying any code or documents
- **No launched modules** → follow the Phase progression, no change proposals needed

This project is currently in initial development — follow the Phase 1 → 2 → 3 progression to create documents.
After the first full cycle is complete, run \`openlogos launch\` to activate change management.`);
  changeMgmtSection = applyMixedLifecycle(changeMgmtSection, view, mixedExemptionSection(locale, view),
    locale === 'zh' ? '### 行为约束' : '### Behavioral Constraints', POLICY_MIXED_REPLACEMENTS[locale]);

  return `---
description: "OpenLogos — Project Policy: Language & Change Management (always active)"
alwaysApply: true
---

${langSection}

${changeMgmtSection}
`;
}

function resolveSkillFile(sourceDir: string, skillName: string, locale: Locale): string | null {
  if (locale === 'en') {
    const enPath = join(sourceDir, skillName, 'SKILL.en.md');
    if (existsSync(enPath)) return enPath;
  }
  const defaultPath = join(sourceDir, skillName, 'SKILL.md');
  if (existsSync(defaultPath)) return defaultPath;
  return null;
}

function hasYamlFrontmatter(content: string): boolean {
  return /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.test(content);
}

export function createCodexSkillContent(skillName: string, content: string): string {
  if (hasYamlFrontmatter(content)) return content;

  const description = SKILL_DESCRIPTIONS[skillName]?.en ?? skillName;
  return `---\nname: ${JSON.stringify(skillName)}\ndescription: ${JSON.stringify(description)}\n---\n\n${content}`;
}

function writeCodexSkillsToTarget(targetDir: string, source: string, locale: Locale): number {
  let count = 0;
  for (const name of SKILL_NAMES) {
    const skillDir = join(targetDir, name);
    mkdirSync(skillDir, { recursive: true });
    const srcPath = resolveSkillFile(source, name, locale);
    if (srcPath) {
      const content = readFileSync(srcPath, 'utf-8');
      writeFileSync(join(skillDir, 'SKILL.md'), createCodexSkillContent(name, content));
      count++;
    }
  }
  return count;
}

function copyDirRecursive(src: string, dest: string): void {
  mkdirSync(dest, { recursive: true });
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    const srcPath = join(src, entry.name);
    const destPath = join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      copyFileSync(srcPath, destPath);
    }
  }
}

function deployMultiFileSkillAssets(source: string, root: string): void {
  const logosSkillsDir = join(root, 'logos', 'skills');
  for (const name of MULTI_FILE_SKILLS) {
    const srcDir = join(source, name);
    if (!existsSync(srcDir)) continue;
    copyDirRecursive(srcDir, join(logosSkillsDir, name));
  }
}

/** Python 探测候选（架构 §五十二 52.5 第 1 条），与钩子脚本、ui-ux-pro-max Skill 同一口径。 */
export const PYTHON_PROBE_CANDIDATES: ReadonlyArray<{ label: string; command: string; args: string[] }> = [
  { label: 'python3', command: 'python3', args: [] },
  { label: 'python', command: 'python', args: [] },
  { label: 'py -3', command: 'py', args: ['-3'] },
];

/**
 * 依次尝试 python3 → python → py -3，以**实际执行成功**（`-c "import sys"` 退出 0）为准，返回所选命令；
 * 不以 `command -v` / PATH 可发现性为准——Windows 上 `python3` 可能是可被发现但运行即失败的商店占位别名。
 */
export function detectPythonCommand(env: NodeJS.ProcessEnv = process.env): string | null {
  for (const candidate of PYTHON_PROBE_CANDIDATES) {
    const r = spawnSync(candidate.command, [...candidate.args, '-c', 'import sys'], {
      env, stdio: 'ignore', timeout: 10_000, windowsHide: true,
    });
    if (!r.error && r.status === 0) return candidate.label;
  }
  return null;
}

function maybePrintPythonHint(locale: Locale): void {
  if (detectPythonCommand() !== null) return;
  const yellow = (s: string) => `\x1b[33m${s}\x1b[0m`;
  console.log('');
  console.log(yellow(t(locale, 'init.pythonMissingHeader')));
  console.log(t(locale, 'init.pythonMissingBody'));
}

export function ensureVerifyPreRunConfig(root: string, config: Record<string, unknown>): {
  status: 'exists' | 'added' | 'todo';
  command?: string;
  mutated: boolean;
} {
  return backfillVerifyPreRunConfig(root, config);
}

export function printVerifyPreRunBackfillResult(
  locale: Locale,
  result: { status: 'exists' | 'added' | 'todo'; command?: string },
  prefix = '  ',
  log: (line: string) => void = console.log,
): void {
  if (result.status === 'added' && result.command) {
    log(`${prefix}✓ ${t(locale, 'verify.preRunConfigAdded', { command: result.command })}`);
  } else if (result.status === 'todo') {
    log(`${prefix}⚠ ${t(locale, 'verify.preRunConfigTodo')}`);
  }
}

export function deploySkills(
  root: string,
  aiTool: AiTool,
  locale: Locale = 'en',
  _isLaunched: boolean = false,
  skillsSource?: string,
): { target: string; count: number } | null {
  const source = skillsSource ?? findSkillsSource();
  if (!source || !existsSync(source)) return null;

  deployMultiFileSkillAssets(source, root);

  let count = 0;

  // cursor-adapter-parity：cursor 不再走 .mdc 转换——原生 Agent Skills 由
  // deployAiToolAssets 的 deployCursorAssets 分支部署（.cursor/skills/），
  // 历史托管 .mdc 在该分支内完成迁移清理。deploySkills 不再持有 cursor 分支。

  if (aiTool === 'codex') {
    const targetDir = join(root, CODEX_OPENLOGOS_SKILLS_REL_DIR);
    count = writeCodexSkillsToTarget(targetDir, source, locale);
    return { target: `${CODEX_OPENLOGOS_SKILLS_REL_DIR}/`, count };
  }

  const targetDir = join(root, 'logos', 'skills');
  for (const name of SKILL_NAMES) {
    const skillDir = join(targetDir, name);
    mkdirSync(skillDir, { recursive: true });
    const srcPath = resolveSkillFile(source, name, locale);
    if (srcPath) {
      copyFileSync(srcPath, join(skillDir, 'SKILL.md'));
      count++;
    }
  }
  return { target: 'logos/skills/', count };
}

function shouldIncludeActiveSkills(aiTool: AiTool, target: 'agents' | 'claude'): boolean {
  if (aiTool === 'all') return true;
  if (aiTool === 'cursor') return target === 'agents';
  if (aiTool === 'claude-code') return target === 'claude';
  if (aiTool === 'opencode') return target === 'agents';
  if (aiTool === 'codex') return target === 'agents';
  return true;
}

function skillBasePath(aiTool: AiTool | undefined, target: 'agents' | 'claude' | undefined): string {
  if (aiTool === 'antigravity' || aiTool === 'pi') return '.agents/skills';
  if (aiTool === 'codex' && target === 'agents') {
    return CODEX_OPENLOGOS_SKILLS_REL_DIR;
  }
  if (aiTool === 'cursor' && target === 'agents') {
    return CURSOR_SKILLS_REL_DIR;
  }
  if (aiTool === 'zcode' && target === 'agents') {
    return `${ZCODE_PLUGIN_REL_DIR}/skills`;
  }
  if (aiTool === 'qoder' && target === 'agents') {
    return `${QODER_PLUGIN_REL_DIR}/skills`;
  }
  if (aiTool === 'workbuddy' && target === 'agents') {
    return `${WORKBUDDY_PLUGIN_REL_DIR}/skills`;
  }
  return 'logos/skills';
}

function generateActiveSkillsSection(locale: Locale, aiTool?: AiTool, target?: 'agents' | 'claude'): string {
  if (aiTool === 'codex' && target === 'agents') {
    const headingOfficial = locale === 'zh' ? '### OpenLogos 方法论 Skills' : '### OpenLogos Methodology Skills';
    const headingProject = locale === 'zh' ? '### 项目专属 Skills' : '### Project-Specific Skills';
    const projectNote = locale === 'zh'
      ? '项目插件技能使用 `$<plugin>:<skill>` 命名空间（例如 `$adcn:release-guard`），位于 `.agents/plugins/<plugin>/skills/`；历史或 repo-scoped local skill 保留在 `.agents/skills/`，不得描述为 OpenLogos 官方技能。'
      : 'Project plugin skills use the `$<plugin>:<skill>` namespace (for example `$adcn:release-guard`) from `.agents/plugins/<plugin>/skills/`; legacy or repo-scoped local skills remain under `.agents/skills/` and must not be described as official OpenLogos skills.';
    let section = `${headingOfficial}\n`;
    for (const name of SKILL_NAMES) {
      const desc = SKILL_DESCRIPTIONS[name]?.[locale] ?? SKILL_DESCRIPTIONS[name]?.en ?? name;
      section += `- \`$openlogos:${name}\` — \`${CODEX_OPENLOGOS_SKILLS_REL_DIR}/${name}/SKILL.md\` — ${desc}\n`;
    }
    section += `\n${headingProject}\n- ${projectNote}\n`;
    return section;
  }

  let section = '';
  if (target === 'claude' && aiTool === 'claude-code') {
    section += locale === 'zh'
      ? '### OpenLogos 方法论 Skills\n'
      : '### OpenLogos Methodology Skills\n';
  }
  const basePath = skillBasePath(aiTool, target);
  for (const name of SKILL_NAMES) {
    const desc = SKILL_DESCRIPTIONS[name]?.[locale] ?? SKILL_DESCRIPTIONS[name]?.en ?? name;
    const skillBase = MULTI_FILE_SKILLS.has(name) ? 'logos/skills' : basePath;
    section += `- \`${skillBase}/${name}/SKILL.md\` — ${desc}\n`;
  }
  if (target === 'claude' && aiTool === 'claude-code') {
    section += locale === 'zh'
      ? '\n### 项目专属 Skills\n- `.claude/skills/<skill>/SKILL.md` 中的项目技能保持项目归属，不会进入 OpenLogos 官方插件或 `logos/skills/`；如存在，请按项目语义单独调用和维护。\n'
      : '\n### Project-Specific Skills\n- Project skills under `.claude/skills/<skill>/SKILL.md` remain project-owned and are not copied into the OpenLogos official plugin or `logos/skills/`; when present, invoke and maintain them by project semantics.\n';
  }
  return section;
}

function skillPath(name: string, aiTool?: AiTool, target?: 'agents' | 'claude'): string {
  return `${skillBasePath(aiTool, target)}/${name}/SKILL.md`;
}

function generatePhaseDetectionPlain(locale: Locale): string {
  if (locale === 'zh') {
    return `Phase 检测逻辑：
- \`logos/resources/prd/1-product-requirements/\` 为空 → 建议 Phase 1（prd-writer）
- 需求存在但 \`2-product-design/\` 为空 → 建议 Phase 2（product-designer）
- 设计存在但 \`3-technical-plan/1-architecture/\` 为空 → 建议 Phase 3 Step 0（architecture-designer）
- 架构存在但 \`3-technical-plan/2-scenario-implementation/\` 为空 → 建议 Phase 3 Step 1（scenario-architect）
- 场景存在但 \`logos/resources/api/\` 为空 → 建议 Phase 3 Step 2（api-designer + db-designer）
- API / DB 设计完成后但 \`3-technical-plan/3-deployment/\` 为空 → 建议 Phase 3 Step 3（deployment-designer）
- 部署方案存在但 \`logos/resources/test/\` 为空 → 建议 Phase 3 Step 4a（test-writer；如需部署需同时设计 smoke）
- 测试用例存在但 \`logos/resources/scenario/\` 为空 → 建议 Phase 3 Step 4b（test-orchestrator，仅 API 项目）
- 编排测试存在但 \`logos/resources/implementation/\` 为空 → 建议 Phase 3 Step 5（code-implementor）
- 代码已生成但 \`logos/resources/verify/acceptance-report.md\` 不存在 → 建议 Phase 3 Step 6（运行测试后 \`openlogos verify\`）
- 部署完成但 \`smoke-report.md\` / \`SMOKE_PASS\` 缺失 → 建议 Phase 3 Step 8（\`openlogos smoke\`）

文件命名规范（模块前缀）：
- 所有设计文档遵循 \`<module>-<序号>-<类型>.md\` 格式，初始项目默认使用 \`core-\` 前缀
- 场景实现文件：\`<module>-SXX-<slug>.md\`（如 \`core-S01-cli-init.md\`）
- 测试用例文件：\`<module>-SXX-test-cases.md\`（如 \`core-S01-test-cases.md\`）
- 场景编号全局唯一，由 \`logos-project.yaml\` 的 \`scenario_counter.next_id\` 维护，严禁不同模块从 S01 重新开始
- 多模块状态：\`openlogos status\` 聚合展示所有模块（in-progress 置顶）；\`openlogos next\` 单模块直接建议，多模块并列列出，无 in-progress 时提示 \`module add\``;
  }
  return `Phase detection logic:
- \`logos/resources/prd/1-product-requirements/\` is empty → suggest Phase 1 (prd-writer)
- requirements exist but \`2-product-design/\` is empty → suggest Phase 2 (product-designer)
- design exists but \`3-technical-plan/1-architecture/\` is empty → suggest Phase 3 Step 0 (architecture-designer)
- architecture exists but \`3-technical-plan/2-scenario-implementation/\` is empty → suggest Phase 3 Step 1 (scenario-architect)
- scenarios exist but \`logos/resources/api/\` is empty → suggest Phase 3 Step 2 (api-designer + db-designer)
- API / DB design is complete but \`3-technical-plan/3-deployment/\` is empty → suggest Phase 3 Step 3 (deployment-designer)
- deployment plan exists but \`logos/resources/test/\` is empty → suggest Phase 3 Step 4a (test-writer; design smoke when deployment is required)
- test cases exist but \`logos/resources/scenario/\` is empty → suggest Phase 3 Step 4b (test-orchestrator, API projects only)
- orchestration tests exist but \`logos/resources/implementation/\` is empty → suggest Phase 3 Step 5 (code-implementor)
- code generated but \`logos/resources/verify/acceptance-report.md\` is missing → suggest Phase 3 Step 6 (run tests then \`openlogos verify\`)
- deployment is done but \`smoke-report.md\` / \`SMOKE_PASS\` is missing → suggest Phase 3 Step 8 (\`openlogos smoke\`)

File naming convention (module prefix):
- All design documents follow \`<module>-<number>-<type>.md\` format; default module is \`core-\` prefix
- Scenario implementation files: \`<module>-SXX-<slug>.md\` (e.g. \`core-S01-cli-init.md\`)
- Test case files: \`<module>-SXX-test-cases.md\` (e.g. \`core-S01-test-cases.md\`)
- Scenario numbers are globally unique, maintained by \`scenario_counter.next_id\` in \`logos-project.yaml\`; never restart from S01 for a new module
- Multi-module status: \`openlogos status\` shows all modules (in-progress first); \`openlogos next\` gives direct suggestion for single module, lists all for multiple, prompts \`module add\` when none in-progress`;
}

function generatePhaseDetectionWithSkills(locale: Locale, aiTool?: AiTool, target?: 'agents' | 'claude'): string {
  if (locale === 'zh') {
    return `Phase 检测逻辑（检测到对应阶段时，**必须先读取** Skill 文件并按其步骤执行）：
- \`logos/resources/prd/1-product-requirements/\` 为空 → Phase 1 → **读取 \`${skillPath('prd-writer', aiTool, target)}\` 并按其步骤执行**
- 需求存在但 \`2-product-design/\` 为空 → Phase 2 → **读取 \`${skillPath('product-designer', aiTool, target)}\` 并按其步骤执行**
- 设计存在但 \`3-technical-plan/1-architecture/\` 为空 → Phase 3 Step 0 → **读取 \`${skillPath('architecture-designer', aiTool, target)}\` 并按其步骤执行**
- 架构存在但 \`3-technical-plan/2-scenario-implementation/\` 为空 → Phase 3 Step 1 → **读取 \`${skillPath('scenario-architect', aiTool, target)}\` 并按其步骤执行**
- 场景存在但 \`logos/resources/api/\` 为空 → Phase 3 Step 2 → **读取 \`${skillPath('api-designer', aiTool, target)}\` 和 \`${skillPath('db-designer', aiTool, target)}\` 并按其步骤执行**
- API / DB 设计完成后但 \`3-technical-plan/3-deployment/\` 为空 → Phase 3 Step 3 → **读取 \`${skillPath('deployment-designer', aiTool, target)}\` 并按其步骤执行**
- 部署方案存在但 \`logos/resources/test/\` 为空 → Phase 3 Step 4a → **读取 \`${skillPath('test-writer', aiTool, target)}\` 并按其步骤执行**（如需部署需同时设计 smoke）
- 测试用例存在但 \`logos/resources/scenario/\` 为空 → Phase 3 Step 4b → **读取 \`${skillPath('test-orchestrator', aiTool, target)}\` 并按其步骤执行**（仅 API 项目）
- 编排测试存在但 \`logos/resources/implementation/\` 为空 → Phase 3 Step 5 → **读取 \`${skillPath('code-implementor', aiTool, target)}\` 并按其步骤执行**（完成后可用 \`${skillPath('code-reviewer', aiTool, target)}\` 进行代码审查）
- 代码已生成但 \`logos/resources/verify/acceptance-report.md\` 不存在 → Phase 3 Step 6（运行测试后 \`openlogos verify\`）
- 部署完成但 \`smoke-report.md\` / \`SMOKE_PASS\` 缺失 → Phase 3 Step 8（\`openlogos smoke\`，人类确认点）

文件命名规范（模块前缀）：
- 所有设计文档遵循 \`<module>-<序号>-<类型>.md\` 格式，初始项目默认使用 \`core-\` 前缀
- 场景实现文件：\`<module>-SXX-<slug>.md\`（如 \`core-S01-cli-init.md\`）
- 测试用例文件：\`<module>-SXX-test-cases.md\`（如 \`core-S01-test-cases.md\`）
- 场景编号全局唯一，由 \`logos-project.yaml\` 的 \`scenario_counter.next_id\` 维护，严禁不同模块从 S01 重新开始
- 多模块状态：\`openlogos status\` 聚合展示所有模块（in-progress 置顶）；\`openlogos next\` 单模块直接建议，多模块并列列出，无 in-progress 时提示 \`module add\``;
  }
  return `Phase detection logic (**when a phase is detected, you MUST read the corresponding Skill file and follow its steps**):
- \`logos/resources/prd/1-product-requirements/\` is empty → Phase 1 → **read \`${skillPath('prd-writer', aiTool, target)}\` and follow its steps**
- requirements exist but \`2-product-design/\` is empty → Phase 2 → **read \`${skillPath('product-designer', aiTool, target)}\` and follow its steps**
- design exists but \`3-technical-plan/1-architecture/\` is empty → Phase 3 Step 0 → **read \`${skillPath('architecture-designer', aiTool, target)}\` and follow its steps**
- architecture exists but \`3-technical-plan/2-scenario-implementation/\` is empty → Phase 3 Step 1 → **read \`${skillPath('scenario-architect', aiTool, target)}\` and follow its steps**
- scenarios exist but \`logos/resources/api/\` is empty → Phase 3 Step 2 → **read \`${skillPath('api-designer', aiTool, target)}\` and \`${skillPath('db-designer', aiTool, target)}\` and follow their steps**
- API / DB design is complete but \`3-technical-plan/3-deployment/\` is empty → Phase 3 Step 3 → **read \`${skillPath('deployment-designer', aiTool, target)}\` and follow its steps**
- deployment plan exists but \`logos/resources/test/\` is empty → Phase 3 Step 4a → **read \`${skillPath('test-writer', aiTool, target)}\` and follow its steps** (design smoke when deployment is required)
- test cases exist but \`logos/resources/scenario/\` is empty → Phase 3 Step 4b → **read \`${skillPath('test-orchestrator', aiTool, target)}\` and follow its steps** (API projects only)
- orchestration tests exist but \`logos/resources/implementation/\` is empty → Phase 3 Step 5 → **read \`${skillPath('code-implementor', aiTool, target)}\` and follow its steps** (after completion, use \`${skillPath('code-reviewer', aiTool, target)}\` for code review)
- code generated but \`logos/resources/verify/acceptance-report.md\` is missing → Phase 3 Step 6 (run tests then \`openlogos verify\`)
- deployment is done but \`smoke-report.md\` / \`SMOKE_PASS\` is missing → Phase 3 Step 8 (\`openlogos smoke\`, human confirmation point)

File naming convention (module prefix):
- All design documents follow \`<module>-<number>-<type>.md\` format; default module is \`core-\` prefix
- Scenario implementation files: \`<module>-SXX-<slug>.md\` (e.g. \`core-S01-cli-init.md\`)
- Test case files: \`<module>-SXX-test-cases.md\` (e.g. \`core-S01-test-cases.md\`)
- Scenario numbers are globally unique, maintained by \`scenario_counter.next_id\` in \`logos-project.yaml\`; never restart from S01 for a new module
- Multi-module status: \`openlogos status\` shows all modules (in-progress first); \`openlogos next\` gives direct suggestion for single module, lists all for multiple, prompts \`module add\` when none in-progress`;
}

function generateStep4ExecutionRules(locale: Locale): string {
  if (locale === 'zh') {
    return `Step 5 执行规则（大任务）：
1. 大任务可按场景/子模块分批实现，但每一批必须闭环
2. 每一批必须同时包含：业务代码 + UT/ST 测试代码 + OpenLogos reporter
3. 输出代码前，先列出本批覆盖的 UT/ST 用例 ID，并确保与 \`logos/resources/test/*.md\` 对齐
4. 不允许将全部测试推迟到最终批次统一补写

Step 5 分批执行提示词（可直接复用）：
- \`请按 Phase 3 Step 5 执行本次实现。若任务较大可分批，但每批必须同时交付：（1）业务代码，（2）对应 UT/ST 测试代码，（3）写入 logos/resources/verify/test-results.jsonl 的 OpenLogos reporter。输出代码前请先列出本批覆盖的 UT/ST 用例 ID。\``;
  }

  return `Step 5 execution rules (large tasks):
1. Large implementation can be split by scenario/module, but each batch must be closed-loop
2. Each batch must include business code + UT/ST test code + OpenLogos reporter
3. Before generating code, list the UT/ST case IDs covered in this batch and keep IDs aligned with \`logos/resources/test/*.md\`
4. Do not postpone all tests to the final batch

Ready-to-use prompt for Step 5 batch execution:
- \`Please execute Phase 3 Step 5 for this scope. If the task is large, split into batches, but each batch must deliver: (1) business code, (2) matching UT/ST test code, (3) OpenLogos reporter writing to logos/resources/verify/test-results.jsonl. Before outputting code, list the UT/ST IDs covered in this batch.\``;
}

function generateDocumentPostEditVerify(locale: Locale): string {
  if (locale === 'zh') {
    return `## 文档修改后的验证（强制）

每次**写入或修改** Markdown / 文本类规格文档（例如 \`logos/resources/\`、\`logos/changes/\`、\`logos/spec/\` 或项目根 \`spec/\` 下的 \`.md\`，以及根目录 \`AGENTS.md\` / \`CLAUDE.md\`）后：

1. **必须**用当前环境可用的方式**从磁盘重新读取**本次修改涉及的片段（例如 Read 工具、或终端 \`sed\` / \`rg\`），向用户展示**文件中的实际原文**（可省略无关段落并标注 \`...\`）。
2. **禁止**仅以自然语言概括「已改为……」作为唯一交付物，而不附带可对照的原文佐证。
3. **例外**：纯 typo 或单字符标点修改时，至少读回**受影响的那一行**，或展示等价的 diff 片段。

**目的**：避免工具声称已保存、但实际未落盘或路径错误导致内容「丢失」而不自知。
`;
  }

  return `## Document Edit Verification (Required)

After every **write or modify** operation on Markdown / text specification files (e.g. \`.md\` under \`logos/resources/\`, \`logos/changes/\`, \`logos/spec/\` or project-root \`spec/\`, plus root \`AGENTS.md\` / \`CLAUDE.md\`):

1. You **MUST** re-read the affected span **from disk** using whatever means the environment provides (e.g. Read tool, or terminal \`sed\` / \`rg\`), and show the user the **actual file text** (you may omit unrelated parts with \`...\`).
2. You **MUST NOT** deliver only a prose summary like "it now says…" without verifiable on-disk excerpts.
3. **Exception**: for pure typos or single-character punctuation fixes, at minimum re-read and show **the affected line** or an equivalent diff hunk.

**Rationale**: avoid silent failures when the model believes the file was saved but the write did not land or the wrong path was used.
`;
}

export const REFERENCE_SUBDIRECTORIES = [
  'requirement',
  'todolist',
  'code',
  'image',
  'temp',
  'note',
  // S45：企业原始资料（guard 默认豁免的 reference/ 子目录）
  'knowledge',
];

export const DIRECTORIES = [
  'logos/resources/prd/1-product-requirements',
  'logos/resources/prd/2-product-design/1-feature-specs',
  'logos/resources/prd/2-product-design/2-page-design',
  'logos/resources/prd/3-technical-plan/1-architecture',
  'logos/resources/prd/3-technical-plan/2-scenario-implementation',
  'logos/resources/prd/3-technical-plan/3-deployment',
  'logos/resources/api',
  'logos/resources/database',
  'logos/resources/test',
  'logos/resources/test/smoke',
  'logos/resources/scenario',
  'logos/resources/implementation',
  // S45：企业知识条目
  'logos/resources/knowledge',
  'logos/resources/verify',
  'logos/resources/reference',
  ...REFERENCE_SUBDIRECTORIES.map(dir => `logos/resources/reference/${dir}`),
  'logos/changes',
  'logos/changes/archive',
];

/** @deprecated use isLaunched: boolean instead */
export type Lifecycle = 'initial' | 'active';

export function createLogosConfig(name: string, locale: Locale, aiTool: AiTool | AiTool[] = 'cursor'): string {
  const aiToolValue: AiTool | AiToolId[] = Array.isArray(aiTool)
    ? expandRegisteredAiTools(aiTool)
    : aiTool === 'all'
      ? expandRegisteredAiTools('all')
      : aiTool;
  return JSON.stringify({
    name,
    locale,
    aiTool: aiToolValue,
    description: '',
    documents: {
      prd: {
        label: { en: 'Product Docs', zh: '产品文档' },
        path: './resources/prd',
        pattern: '**/*.{md,html,htm,pdf}',
      },
      api: {
        label: { en: 'API Docs', zh: 'API 文档' },
        path: './resources/api',
        pattern: '**/*.{yaml,yml,json}',
      },
      test: {
        label: { en: 'Test Cases', zh: '测试用例' },
        path: './resources/test',
        pattern: '**/*.md',
      },
      scenario: {
        label: { en: 'Scenarios', zh: '业务场景' },
        path: './resources/scenario',
        pattern: '**/*.json',
      },
      database: {
        label: { en: 'Database', zh: '数据库' },
        path: './resources/database',
        pattern: '**/*.sql',
      },
      implementation: {
        label: { en: 'Implementation', zh: '实现清单' },
        path: './resources/implementation',
        pattern: '**/*.md',
      },
      verify: {
        label: { en: 'Verify Reports', zh: '验收报告' },
        path: './resources/verify',
        pattern: '**/*.{jsonl,md}',
      },
      changes: {
        label: { en: 'Change Proposals', zh: '变更提案' },
        path: './changes',
        pattern: '**/*.{md,json}',
      },
    },
    sourceRoots: {
      src: ['src'],
      test: ['test'],
    },
    verify: {
      result_path: 'logos/resources/verify/test-results.jsonl',
      sandbox_mode: DEFAULT_SANDBOX_MODE,
      sandbox_deny_workspace_write: DEFAULT_SANDBOX_DENY_WORKSPACE_WRITE,
    },
    smoke: {
      result_path: 'logos/resources/verify/smoke-results.jsonl',
      report_path: 'logos/resources/verify/smoke-report.md',
      sandbox_mode: DEFAULT_SANDBOX_MODE,
      sandbox_deny_workspace_write: DEFAULT_SANDBOX_DENY_WORKSPACE_WRITE,
    },
  }, null, 2);
}

export function createLogosProject(name: string, locale: Locale): string {
  return `project:
  name: "${name}"
  description: ""
  methodology: "OpenLogos"

tech_stack: {}

scenario_counter:
  next_id: 1

modules:
  - id: core
    name: ${locale === 'zh' ? '核心功能' : 'Core'}
    lifecycle: initial
    # skip_phases: [api, scenario]   # 由 architecture-designer Skill 在技术选型后填写
    # 可选值: api（无 HTTP API）, database（无数据库）, scenario（无 API 编排测试）, deployment（无部署执行与 smoke 门禁）
    # deployment_required: false   # 纯文档、纯库或明确无需部署的模块可设为 false

resource_index: []

${conventionsForYaml(locale)}
`;
}

export function createAdoptLogosProject(name: string, locale: Locale): string {
  return `project:
  name: "${name}"
  description: ""
  methodology: "OpenLogos"

tech_stack: {}

scenario_counter:
  next_id: 1

modules:
  - id: core
    name: ${locale === 'zh' ? '核心功能' : 'Core'}
    lifecycle: launched
    bootstrap: adopted
    baseline_seed_state: required
    skip_phases: [api, database, scenario]
    deployment_required: true

deployment_gates:
  core:
    deployment_required: true
    smoke_required: true
    environments:
      - staging

resource_index: []

${conventionsForYaml(locale)}
`;
}

export function createAgentsMd(locale: Locale, aiTool?: AiTool, target?: 'agents' | 'claude', lifecycle: LifecycleInput = false): string {
  const view = toLifecycleView(lifecycle);
  const isLaunched = view.kind !== 'initial';
  const hostLifecycle = view.kind;
  const hostNote = view.kind === 'mixed' ? mixedHostNote(locale, view) : undefined;
  const includeSkills = aiTool && target ? shouldIncludeActiveSkills(aiTool, target) : false;

  const langPolicy = locale === 'zh'
    ? `## ⚠️ 语言策略（最高优先级）

本项目的文档语言为 **中文**（配置于 \`logos/logos.config.json\` → \`locale: "zh"\`）。

**你的所有输出——包括生成的文档、代码注释、回复消息——必须使用中文。**
即使 Skill 文件使用其他语言编写，你的输出也必须是中文。
违反此规则将导致产出不可用。
`
    : `## ⚠️ Language Policy (Highest Priority)

This project's document language is **English** (configured in \`logos/logos.config.json\` → \`locale: "en"\`).

**ALL your output — including generated documents, code comments, and responses — MUST be in English.**
Even if Skill files are written in another language, your output MUST be in English.
Violating this rule will render the output unusable.
`;

  let content = `# AI Assistant Instructions

This project follows the **OpenLogos** methodology.
Read \`logos/logos-project.yaml\` first to understand the project resource index.

## Project Context
- Config: \`logos/logos.config.json\`
- Resource Index: \`logos/logos-project.yaml\`

${langPolicy}
## Methodology Rules
1. Never write code without first completing the design documents
2. Follow the Why → What → How progression
3. All API designs must originate from scenario sequence diagrams
4. All code changes must have corresponding API orchestration tests
5. Use the Delta change workflow for iterations (see logos/changes/ directory)
6. All generated test code must include an OpenLogos reporter (see logos/spec/test-results.md)

## Interaction Guidelines
When the user's request is vague or they ask "what should I do next":
1. Scan \`logos/resources/\` to determine the current project phase
2. Suggest the specific next step based on what's missing
3. Provide a ready-to-use prompt the user can directly say
4. Never start generating documents without confirming key information

${includeSkills ? generatePhaseDetectionWithSkills(locale, aiTool, target) : generatePhaseDetectionPlain(locale)}

${generateStep4ExecutionRules(locale)}

${generateDocumentPostEditVerify(locale)}
`;

  if (aiTool === 'zcode' && target === 'agents') {
    content += '\n## ZCode 宿主指令\n' + createZCodeAgentsInstruction(locale, hostLifecycle, hostNote) + '\n';
  }
  if (aiTool === 'qoder' && target === 'agents') {
    content += '\n## Qoder 宿主指令\n' + createQoderAgentsInstruction(locale, hostLifecycle, hostNote) + '\n';
  }
  if (aiTool === 'workbuddy' && target === 'agents') {
    content += '\n## WorkBuddy 宿主指令\n' + createWorkBuddyAgentsInstruction(locale, hostLifecycle, hostNote) + '\n';
  }
  if (aiTool === 'cursor' && target === 'agents') {
    content += '\n## Cursor 宿主指令\n' + createCursorAgentsInstruction(locale, hostLifecycle, hostNote) + '\n';
  }

  if (includeSkills) {
    const skillAutoLoadInstr = locale === 'zh'
      ? `**重要**：当你识别到当前 Phase 后，必须先读取对应的 Skill 文件（使用上方 Phase 检测逻辑中指定的路径），按 Skill 中定义的步骤逐步执行。不要跳过 Skill 文件直接生成内容。\n`
      : `**IMPORTANT**: When you identify the current Phase, you MUST first read the corresponding Skill file (using the path specified in the Phase detection logic above) and follow its steps sequentially. Do NOT skip the Skill file and generate content directly.\n`;

    content += `
## Active Skills
${skillAutoLoadInstr}
${generateActiveSkillsSection(locale, aiTool, target)}`;
  }

  let changeMgmt = isLaunched
    ? (locale === 'zh'
      ? `## ⛔ 变更管理（强制执行）

### Guard 机制
本项目使用 \`logos/.openlogos-guard\` 锁文件来追踪活跃变更。
- **有 guard 文件** → 可以修改代码，但 **只能在该提案范围内** 修改
- **无 guard 文件** → **禁止修改任何源代码**，必须先运行 \`openlogos change <slug>\`

### 变更流程
1. 运行 \`openlogos change <slug>\` 创建提案（自动写入 guard 文件）
2. 使用 change-writer Skill 填写 \`proposal.md\` + \`tasks.md\`
3. **等待用户确认后** 再开始产出 delta
4. delta 产出完成后提醒用户明确授权运行 \`openlogos merge <slug>\`
5. merge 完成后 AI 自动 commit 规格文档（告知用户，无需确认）：按 \`openlogos merge\` 给出的规格提交清单强制入库（\`git add -f -- <清单>\`，被 \`.gitignore\` 排除的新规格也要入库），不执行无路径参数的 \`git add -u\` / \`git add .\`
6. 按合并后的规格实现代码，完成后 AI 自动 commit 代码（告知用户，无需确认）
7. 提醒用户明确授权运行 \`openlogos verify\` 验收
8. 如存在 \`[deploy]\` section，验收通过后提醒用户明确授权 AI 按部署方案执行部署
9. 部署完成后提醒用户明确授权运行 \`openlogos smoke\`
10. verify 通过且无部署任务，或部署完成且 smoke 通过后，提醒用户明确授权运行 \`openlogos archive <slug>\`（自动删除 guard 文件）
11. archive 完成后 AI 自动 commit 归档（告知用户，无需确认）
12. 提醒用户确认是否执行 \`git push\`（人类确认点）

**两档授权语义（半自动 / 全自动）：**
- **半自动 / 手动模式（默认，无 \`--auto\`）**：\`openlogos merge\`、\`openlogos verify\`、部署执行、\`openlogos smoke\`、\`openlogos archive\` 和 \`git push\` 是人类确认点。AI 未经用户明确授权不得自行执行；用户明确要求执行（包括使用对应 slash command）时，AI 可以代为执行。不得在"顺手完成流程"、"按流程走完"等隐式场景中自动触发。
- **全自动 / 无人值守模式（\`openlogos next --auto\`）**：用户选择 \`--auto\` 即构成对该提案全链路的 standing 授权——AI driver 被授权**自动执行** verify、部署、smoke、archive、git push（以及可跳 flow 门 plan/spec/slice/deliver），无需逐步人类确认。\`git push\` 无需额外机制（PreToolUse guard 安全白名单本就放行）。
- **硬红线（任何模式、含 \`--auto\` 都不放行）**：达迭代上限仍未过测试的未收敛代码（\`gate:implement:loop-exhausted\`）——全自动也照常阻塞，**绝不放行未通过测试的代码**。
- **硬红线（任何模式、含 \`--auto\` 都不放行）**：目标环境要求审批而该版本未获审批，或晋级检查未通过（\`DEPLOY_APPROVAL_REQUIRED\` / \`DEPLOY_PROMOTION_UNVERIFIED\`）——部署停在「等待审批」或「晋级未满足」，由人审批后重新驱动即可继续。AI 不得自行执行 \`openlogos approve\`、不得加 \`--force-promote\` 越过晋级、不得换环境或版本、不得改用手工部署或 \`deploy-done\`，也不得修改已配置门禁的 \`logos/environments.yaml\` 来关闭门禁。
- **硬红线（任何模式、含 \`--auto\` 都不放行）**：目标环境要求发布级验收（\`require_release_pass: true\`）而该提交在本机平台上没有发布级 PASS（\`DEPLOY_RELEASE_UNVERIFIED\`）——部署停在「发布级验收未满足」，没有越过参数，\`--force-promote\` 也不越过它。AI 不得修改 \`logos/environments.yaml\` 的 \`require_release_pass\` 来关闭门禁、不得换环境或版本、不得改用手工部署或 \`deploy-done\`，也不得伪造或编辑发布级运行记录。满足它只能靠该提交上真实通过的 \`openlogos verify --release\`（按 verify 的授权规则执行），通过后宿主重新驱动即可继续。
- **硬红线（任何模式、含 \`--auto\` 都不放行）**：冒烟阶段「等待人工验收」且仍有未记录的人工用例（smoke \`gate.result=PENDING\` / \`manual_acceptance_pending\`，驻留态 \`awaiting-manual-acceptance\`）——人工验收结果只能由人记录。AI 不得执行 \`openlogos accept\`（任何参数形态），不得修改 \`logos/environments.yaml\` 的 \`manual_acceptance\` 来关闭人工验收，也不得为人工用例伪造 smoke 结果；人在终端或 RunLogos 界面记录后，宿主重新驱动 \`openlogos smoke\` 即可继续。
- **硬红线（任何模式、含 \`--auto\` 都不放行）**：外部环境定义只能由派发部署任务的执行机（如 RunLogos Team 的执行机）提供——它覆盖的环境不再执行仓库登记表上的门禁。AI 不得设置或修改环境变量 \`OPENLOGOS_EXTERNAL_ENVIRONMENTS\`，不得生成、修改或替换外部环境定义文件，也不得借此改变部署目标或绕过审批、晋级、发布级验收与人工验收；需要按外部定义部署时，由执行机在派发时提供，AI 只按已提供的定义执行。

### 行为约束
- **发现 bug/问题时**：只输出分析和修复方案，**禁止直接修改代码**，等待用户决定是否创建变更提案
- **修改代码前**：先确认 guard 文件存在且当前修改在提案范围内
- **唯一例外**：纯 typo 修复（不改变语义）、\`README.md\` 等非方法论文件
- **保护范围配置**：\`.gitignore\`、\`.git/info/exclude\` 与 \`logos/logos.config.json\` 的 \`guard\` 字段决定 guard 的保护范围，不得直接修改；需要忽略或豁免路径时，直接执行 \`openlogos ignore add|remove …\` 或 \`openlogos exempt add|remove …\`（\`list\` 不受限），由宿主对这次命令弹出原生审批、用户批准后执行；若 guard 提示当前权限模式下宿主不会弹出审批，请用户在终端用 \`! <命令原文>\` 自行执行，或切换到默认权限模式后重试，不得以对话中的口头同意替代审批。\`logos/logos.config.json\` 的其他字段（如 \`verify.requirements\`）只在已立案且属于当前提案范围时，由实现任务直接修改。
- **合并之后改规格**：提案存在 \`SPEC_MERGED\` 后，其中记录的合并目标（包括根目录 \`spec/\`、\`skills/\` 等，不只 \`logos/resources/\`）只能改本提案 \`deltas/\` 下对应的 delta，由增量合并（\`openlogos merge <slug>\`）落盘；不得直接修改这些主文档。已经直接改过时：与新 delta 合并结果相同的改动由普通 merge 自动采用，其余用 \`openlogos merge <slug> --restore-drift\` 先存补丁再按 delta 写回。

**违反此规则将破坏项目的变更可追溯性。**
`
      : `## ⛔ Change Management (Enforced)

### Guard Mechanism
This project uses \`logos/.openlogos-guard\` lock file to track active changes.
- **Guard file exists** → you may modify code, but **only within the scope of that proposal**
- **No guard file** → **modifying source code is FORBIDDEN** — run \`openlogos change <slug>\` first

### Change Workflow
1. Run \`openlogos change <slug>\` to create a proposal (automatically writes guard file)
2. Fill in \`proposal.md\` + \`tasks.md\` using the change-writer Skill
3. **Wait for user approval** before producing any delta
4. After delta is complete, remind the user to explicitly authorize running \`openlogos merge <slug>\`
5. After merge, AI automatically commits spec documents (inform user, no confirmation needed): force-stage exactly the spec commit list printed by \`openlogos merge\` (\`git add -f -- <list>\`, including new specs excluded by \`.gitignore\`); never run a bare \`git add -u\` / \`git add .\`
6. Implement code per the updated specs; AI automatically commits code when done (inform user, no confirmation needed)
7. Remind the user to explicitly authorize running \`openlogos verify\` for acceptance
8. If a \`[deploy]\` section exists, after verification passes remind the user to explicitly authorize AI to deploy from the deployment plan
9. After deployment, remind the user to explicitly authorize running \`openlogos smoke\`
10. When verify passes with no deployment tasks, or deployment is done and smoke passes, remind the user to explicitly authorize running \`openlogos archive <slug>\` (auto-removes guard file)
11. After archive, AI automatically commits the archive (inform user, no confirmation needed)
12. Remind the user to confirm whether to run \`git push\` (human confirmation point)

**Two-tier authorization (semi-auto / full-auto):**
- **Semi-auto / manual mode (default, no \`--auto\`)**: \`openlogos merge\`, \`openlogos verify\`, deployment execution, \`openlogos smoke\`, \`openlogos archive\`, and \`git push\` are human confirmation points. AI must not execute them without explicit user authorization. When the user explicitly requests execution (including via the corresponding slash commands), AI may execute them. Must not be triggered implicitly in scenarios like "continue" or "follow the process".
- **Full-auto / unattended mode (\`openlogos next --auto\`)**: choosing \`--auto\` constitutes standing authorization for the whole proposal chain — the AI driver is authorized to **automatically run** verify, deployment, smoke, archive, and git push (plus the skippable flow gates plan/spec/slice/deliver) without per-step human confirmation. \`git push\` needs no extra mechanism (the PreToolUse guard's safe whitelist already allows it).
- **Hard red line (never auto-passed in ANY mode, including \`--auto\`)**: un-converged code that still fails tests after hitting the iteration cap (\`gate:implement:loop-exhausted\`) — full-auto stays blocked and **never releases code that did not pass tests**.
- **Hard red line (never auto-passed in ANY mode, including \`--auto\`)**: the target environment requires approval and this version has not been approved, or the promotion check has not passed (\`DEPLOY_APPROVAL_REQUIRED\` / \`DEPLOY_PROMOTION_UNVERIFIED\`) — the deployment stops at "awaiting approval" or "promotion not satisfied" and resumes once a human approves and the host re-drives it. AI must never run \`openlogos approve\` itself, add \`--force-promote\` to bypass promotion, switch environment or version, fall back to manual deployment or \`deploy-done\`, or edit a gated \`logos/environments.yaml\` to turn the gates off.
- **Hard red line (never auto-passed in ANY mode, including \`--auto\`)**: the target environment requires release-level verification (\`require_release_pass: true\`) and this commit has no release-level PASS on this platform (\`DEPLOY_RELEASE_UNVERIFIED\`) — the deployment stops at "release verification not satisfied"; there is no bypass flag and \`--force-promote\` does not bypass it. AI must never edit \`require_release_pass\` in \`logos/environments.yaml\` to turn the gate off, switch environment or version, fall back to manual deployment or \`deploy-done\`, or fabricate or edit release-level run records. The only way through is a real \`openlogos verify --release\` PASS on that commit (run under verify's authorization rules); the host then re-drives the deployment.
- **Hard red line (never auto-passed in ANY mode, including \`--auto\`)**: the smoke stage is "awaiting manual acceptance" with unrecorded manual cases (smoke \`gate.result=PENDING\` / \`manual_acceptance_pending\`, stage \`awaiting-manual-acceptance\`) — manual acceptance results can only be recorded by a human. AI must never run \`openlogos accept\` (in any form), edit \`manual_acceptance\` in \`logos/environments.yaml\` to turn manual acceptance off, or fabricate smoke results for manual cases; once a human records the results in a terminal or the RunLogos UI, the host re-drives \`openlogos smoke\` to continue.
- **Hard red line (never auto-passed in ANY mode, including \`--auto\`)**: an external environment definition may only be supplied by the executor that dispatches the deployment task (e.g. a RunLogos Team executor) — environments it covers no longer run the gates in the repository registry. AI must never set or change the \`OPENLOGOS_EXTERNAL_ENVIRONMENTS\` environment variable, create, edit or replace an external environment definition file, or use one to change a deployment target or bypass approval, promotion, release-level verification or manual acceptance; when a deployment must follow an external definition, the executor supplies it at dispatch time and AI only executes with the definition already provided.

### Behavioral Constraints
- **When you discover a bug/issue**: only output analysis and proposed fix — **do NOT modify code directly** — wait for the user to decide whether to create a change proposal
- **Before modifying code**: verify the guard file exists and your changes are within the proposal scope
- **Only exception**: pure typo fixes (no semantic change), \`README.md\` and other non-methodology files
- **Protection scope**: \`.gitignore\`, \`.git/info/exclude\` and the \`guard\` field of \`logos/logos.config.json\` define the guard's protection scope and must not be edited directly. To ignore or exempt a path, run \`openlogos ignore add|remove …\` or \`openlogos exempt add|remove …\` directly (\`list\` is unrestricted); the host will show its native approval prompt for that command and it runs only after the user approves. If the guard reports that the current permission mode will not show an approval prompt, ask the user to run \`! <command>\` in the terminal or switch to the default permission mode and retry; a verbal "yes" in the conversation never replaces the approval. Other fields of \`logos/logos.config.json\` (such as \`verify.requirements\`) may be edited directly by the implementation task only when a change proposal is active and the edit is within its scope.
- **Changing specs after merge**: once the proposal has \`SPEC_MERGED\`, the merged targets it records (including root \`spec/\` and \`skills/\`, not only \`logos/resources/\`) may only be changed through the matching delta under this proposal's \`deltas/\`, written by the incremental merge (\`openlogos merge <slug>\`); do not edit those main documents directly. If they were edited directly: edits identical to the new delta's merge result are adopted by a plain merge; for the rest, run \`openlogos merge <slug> --restore-drift\` to save a patch and rewrite from the delta.

**Violating this rule will break the project's change traceability.**
`)
    : (locale === 'zh'
      ? `## 变更管理（自动判断）

**判断依据**：检查 \`logos-project.yaml\` 中是否存在 \`lifecycle: launched\` 的模块。
- **存在任何 launched 模块** → 必须先创建变更提案（\`logos/changes/\`），再修改任何代码或文档
- **不存在任何 launched 模块** → 按 Phase 推进即可，无需变更提案
- **合并之后改规格**：提案存在 \`SPEC_MERGED\` 后，其中记录的合并目标（包括根目录 \`spec/\`、\`skills/\` 等，不只 \`logos/resources/\`）只能改本提案 \`deltas/\` 下对应的 delta，由增量合并（\`openlogos merge <slug>\`）落盘；不得直接修改这些主文档。已经直接改过时：与新 delta 合并结果相同的改动由普通 merge 自动采用，其余用 \`openlogos merge <slug> --restore-drift\` 先存补丁再按 delta 写回。

首轮开发完成后运行 \`openlogos launch\` 激活变更管理。
`
      : `## Change Management (Auto-detect)

**How to determine**: Check \`logos-project.yaml\` for any module with \`lifecycle: launched\`.
- **Any launched module exists** → you MUST create a change proposal (\`logos/changes/\`) before modifying any code or documents
- **No launched modules** → follow the Phase progression, no change proposals needed
- **Changing specs after merge**: once the proposal has \`SPEC_MERGED\`, the merged targets it records (including root \`spec/\` and \`skills/\`, not only \`logos/resources/\`) may only be changed through the matching delta under this proposal's \`deltas/\`, written by the incremental merge (\`openlogos merge <slug>\`); do not edit those main documents directly. If they were edited directly: edits identical to the new delta's merge result are adopted by a plain merge; for the rest, run \`openlogos merge <slug> --restore-drift\` to save a patch and rewrite from the delta.

After the first cycle is complete, run \`openlogos launch\` to activate change management.
`);
  changeMgmt = applyMixedLifecycle(changeMgmt, view, mixedExemptionSection(locale, view),
    locale === 'zh' ? '### 变更流程' : '### Change Workflow', AGENTS_MIXED_REPLACEMENTS[locale]);

  // layered-status-enable（spec/agents-md.md「分层验收开关的生成指令」）：本节在 initial / launched / mixed 三种视图都生成，
  // 末尾一段是分层验收开关的做法——Codex / OpenCode 没有命令拦截，这段文字是它们唯一的约束。文案与规范逐字一致。
  const cliRule = locale === 'zh'
    ? `## ⚠️ openlogos CLI 规则

运行任何 \`openlogos\` 命令之前，**必须先 cd 到项目根目录**（即 \`logos/logos.config.json\` 所在目录）。
在子目录（如 \`src/\`、\`src-tauri/\`）下直接运行会导致 \`logos.config.json not found\` 错误。

正确写法：
\`\`\`bash
cd <项目根目录> && openlogos <command>
\`\`\`

开启或关闭分层验收（\`logos/logos.config.json\` 的 \`verify.layered.enabled\`）不需要立案，也不要直接编辑配置文件：在 Claude Code 与 Cursor 中直接执行 \`openlogos layered enable\` / \`openlogos layered disable\`，由宿主对这次命令弹出原生审批、用户批准后执行；guard 提示当前权限模式下宿主不会弹出审批时，请用户在终端自行执行，不得以对话中的口头同意替代。在其他宿主（Qoder、WorkBuddy、ZCode、Codex、OpenCode 等）中宿主不会弹出审批，AI 不得执行这两条命令，请用户在终端自行执行。命令提示需要先同步时，先在本项目执行 \`openlogos sync\`。查看状态用 \`openlogos layered status\`（不受限）。

分层验收有两个档位。简易档用 \`openlogos layered enable --lite\` 开启：提案级验收只执行本提案用例与主链路用例，不评估受影响场景。完整档用 \`openlogos layered enable\` 开启：另执行有 delta 的受影响场景的用例。提案的「受影响场景」段只声明有 delta 的场景；完整档下该段缺失或无效、或提案起点不可用时，提案级验收在执行测试之前直接判失败、不扩大范围：按报告修正后重新验收，说不清波及范围时声明 \`shared_change: true\`。\`openlogos layered enable --lite\` 与 \`openlogos layered enable\` / \`openlogos layered disable\` 受同样的限制：在 Claude Code 与 Cursor 中由宿主弹出原生审批，在其他宿主中 AI 不得执行、请用户在终端自行执行。分层开启后，交付前自测只运行 \`openlogos layered status --format json\` 的 \`plan.eligible_test_ids\` 对应的测试，不要自跑全量，也不要为取得清单运行 \`openlogos verify\`；\`plan.gate_block\` 不为空时先按它修正提案。全量回归在发布前用 \`openlogos verify --release\` 完成；\`openlogos status\` 会提示当前代码线上还有几个提案没有被发布级验收覆盖。
`
    : `## ⚠️ openlogos CLI Rule

Before running any \`openlogos\` command, you **MUST cd to the project root** (the directory containing \`logos/logos.config.json\`).
Running from a subdirectory (e.g. \`src/\`, \`src-tauri/\`) will cause a \`logos.config.json not found\` error.

Correct usage:
\`\`\`bash
cd <project-root> && openlogos <command>
\`\`\`

Turning layered verification (\`verify.layered.enabled\` in \`logos/logos.config.json\`) on or off does not need a change proposal, and the config file must not be edited directly: in Claude Code and Cursor, run \`openlogos layered enable\` / \`openlogos layered disable\` directly; the host shows its native approval prompt for that command and it runs only after the user approves. If the guard reports that the current permission mode will not show an approval prompt, ask the user to run the command in a terminal; a verbal "yes" in the conversation never replaces the approval. In any other host (Qoder, WorkBuddy, ZCode, Codex, OpenCode, etc.) no approval prompt is shown, so AI must not run these two commands — ask the user to run them in a terminal. If the command reports that a sync is required, run \`openlogos sync\` in this project first. Use \`openlogos layered status\` (unrestricted) to inspect the state.

Layered verification has two tiers. Turn on the lite tier with \`openlogos layered enable --lite\`: proposal-level verification runs only this proposal's cases and the main-path cases, without evaluating affected scenarios. Turn on the full tier with \`openlogos layered enable\`: it also runs the cases of the affected scenarios that have a delta. Declare only the scenarios that have a delta in the proposal's "Affected Scenarios" section; in the full tier, when that section is missing or invalid, or the proposal base is unavailable, proposal-level verification fails before running any test instead of widening the scope: fix it as the report says and verify again, and declare \`shared_change: true\` when you cannot tell what is affected. \`openlogos layered enable --lite\` is restricted exactly like \`openlogos layered enable\` / \`openlogos layered disable\`: in Claude Code and Cursor the host shows its native approval prompt, and in any other host AI must not run it — ask the user to run it in a terminal. While layered verification is on, pre-delivery self-testing runs only the tests for \`plan.eligible_test_ids\` from \`openlogos layered status --format json\`; do not run the full suite yourself, and do not run \`openlogos verify\` just to obtain the list; when \`plan.gate_block\` is not null, fix the proposal first. Full regression is done before release with \`openlogos verify --release\`; \`openlogos status\` shows how many proposals on the current code line are not yet covered by a release-level pass.
`;

  content += `
${changeMgmt}
${cliRule}
## Conventions
${conventionsForAgentsMd(locale)}
`;

  return content;
}

// 只暂存目标文件。旧宿主继续由自己的安装器处理，未选新宿主时走原来的直接写入路径。
export function renderProjectAssets(root: string, locale: Locale, configured: unknown, requested: AiToolId[],
  operation: 'init' | 'append' | 'adopt' | 'sync' | 'launch',
  render: (stage: string, log: (line: string) => void) => void) {
  const tools = resolveConfiguredAiTools(configured);
  if (!tools.some(isProjectHost)) return render(root, console.log);
  if (operation === 'sync' || operation === 'launch') preflightAiToolAssets(root, requested);
  if (operation === 'adopt' && readState(root, 'logos/logos-project.yaml')) {
    throw new Error('现有项目索引归属不明：logos/logos-project.yaml');
  }
  const plan = planProjectHosts(root, tools, locale, SKILL_DESCRIPTIONS);
  const seed = ['.gitattributes', 'logos/logos.config.json', 'logos/logos-project.yaml',
    'logos/.openlogos-sync.json', 'logos/spec'];
  if (operation === 'init' || operation === 'adopt') seed.push('.gitignore', ...DIRECTORIES.map(dir => dir + '/.gitkeep'));
  if (operation === 'sync') seed.push('.gitignore', 'logos/logos-project.yaml.bak', 'logos/flow/launched.yaml');
  if (tools.includes('pi')) seed.push('.pi/settings.json');
  const legacySelected = tools.some(t => !isProjectHost(t));
  for (const file of ['AGENTS.md', 'CLAUDE.md']) {
    if (file === 'CLAUDE.md' && !legacySelected) continue;
    const matches = readdirSync(root).filter(p => p.toLowerCase() === file.toLowerCase());
    if (matches.length > 1) throw new Error('指令文件大小写冲突：' + matches.join('、'));
    if (matches.length) {
      const state = readState(root, matches[0]);
      plan.expected.set(matches[0], state);
      try { mergeInstructionFileContent(state?.bytes.toString() ?? null, ''); }
      catch { throw new Error('托管区块标记冲突：' + matches[0]); }
    }
    seed.push(...matches);
  }
  if (requested.some(t => !isProjectHost(t))) seed.push('logos/skills');
  const legacy: Partial<Record<AiToolId, string[]>> = {
    cursor: ['.cursor/hooks.json', '.cursor/hooks', '.cursor/agents', '.cursor/skills', '.cursor/rules'],
    codex: ['.codex/config.toml', '.codex-plugin', '.agents/plugins/openlogos', '.agents/plugins/marketplace.json'],
    'claude-code': ['.claude/settings.json', '.claude/agents', '.claude/commands/openlogos', '.claude/openlogos'],
    opencode: ['opencode.json', '.opencode/commands', '.opencode/plugins'],
    zcode: [ZCODE_PLUGIN_REL_DIR], qoder: [QODER_PLUGIN_REL_DIR],
    workbuddy: [WORKBUDDY_PLUGIN_REL_DIR, '.workbuddy/settings.json'],
  };
  for (const tool of requested) seed.push(...(legacy[tool] ?? []));
  // 渲染成功只说明暂存副本可用。项目全部提交并读回前，不输出任何安装成功提示。
  const messages: string[] = [];
  commitInit(root, seed, plan.expected, stage => {
    render(stage, line => messages.push(line));
    for (const [rel, bytes] of plan.files) {
      const target = join(stage, rel);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, bytes, { mode: plan.expected.get(rel)?.mode });
    }
    writeSyncStamp(join(stage, 'logos/.openlogos-sync.json'), plan.manifest);
  });
  for (const line of [...messages, ...plan.summary(locale)]) console.log(line);
  // Codex 个人目录在项目事务之外。接入、同步或上线失败时，不得提前刷新个人副本。
  if (requested.includes('codex') && ['adopt', 'sync', 'launch'].includes(operation)) {
    try {
      const result = deployCodexPersonalPlugin(root, locale);
      if (result.install.status === 'installed') console.log('  ✓ ' + t(locale, 'init.codexPersonalPluginInstalled'));
      if (result.install.status === 'failed') console.warn('  ⚠ ' + t(locale, 'init.codexPersonalPluginInstallFailed'));
    } catch { console.warn('  ⚠ ' + t(locale, 'init.codexPersonalPluginInstallFailed')); }
  }
  if (operation === 'sync' || operation === 'launch') console.log(locale === 'zh'
    ? '请核对托管资产，重新打开会话后用 openlogos status 检查守卫。'
    : 'Review the managed files and restart the session, then check openlogos status.');
}

export function writeProjectInstructions(root: string, locale: Locale, configured: unknown, lifecycle: LifecycleInput) {
  const tools = resolveConfiguredAiTools(configured);
  const hosts = tools.filter(isProjectHost);
  if (!hosts.length) return writeInstructionFiles(root, locale, configured, lifecycle);
  const others = tools.filter(t => !isProjectHost(t));
  const primary = others.length ? resolveDocsAiToolForTarget(others, 'agents') : hosts[0];
  const notes = (locale === 'zh' ? [
    '## OpenLogos 项目入口',
    '项目技能共用 .agents/skills/，用户技能与项目自有技能保留各自归属。',
    hosts.includes('antigravity') && 'Antigravity CLI 在 .agents/hooks.json 注册 .agents/openlogos/antigravity.cjs，项目 Hook 未运行时可能放行。',
    hosts.includes('pi') && 'Pi 在 .pi/extensions/openlogos.ts 加载扩展，项目信任不能替代每次工具审批。',
    others.includes('codex') && 'Codex 插件及技能单独位于 .agents/plugins/openlogos/。',
    '首次使用须由本人授信。规则和技能可读不代表当前守卫已加载，请核对实际回调，异常时在独立终端运行 openlogos status。',
    '两端均须本人在独立终端修改 ignore、exempt 或开关分层验收。禁止代审批、代记录人工验收或绕过晋级、发布级验收。',
  ] : [
    '## OpenLogos project integrations',
    'Project skills share .agents/skills/. User and project-specific skills keep their ownership.',
    hosts.includes('antigravity') && 'Antigravity CLI registers .agents/openlogos/antigravity.cjs in .agents/hooks.json. A missing hook may allow execution.',
    hosts.includes('pi') && 'Pi loads .pi/extensions/openlogos.ts. Project trust does not approve tool calls.',
    others.includes('codex') && 'The Codex plugin and its skills are separate in .agents/plugins/openlogos/.',
    'Review trust at first use and check actual callbacks. Run openlogos status in a separate terminal if needed.',
    'Only a human at a terminal may modify ignore or exempt rules or toggle layered verification. Never approve deployments, record manual acceptance or bypass promotion and release checks.',
  ]).filter(Boolean).join('\n');
  writeManagedInstructionFile(root, 'AGENTS.md', createAgentsMd(locale, primary, 'agents', lifecycle) + '\n' + notes);
  if (others.length) writeManagedInstructionFile(root, 'CLAUDE.md',
    createAgentsMd(locale, resolveDocsAiToolForTarget(others, 'claude'), 'claude', lifecycle));
}

export async function init(name?: string, options?: { locale?: string; aiTool?: string | string[] }) {
  const root = process.cwd();
  const configPath = join(root, 'logos', 'logos.config.json');

  if (existsSync(configPath)) {
    if (options?.aiTool !== undefined) {
      const requestedList = parseAiToolList(options.aiTool);
      if (!requestedList) {
        const display = Array.isArray(options.aiTool) ? options.aiTool.join(',') : options.aiTool;
        console.error(`Error: unsupported AI tool "${display}".`);
        console.error('Supported values: claude-code, opencode, codex, cursor, zcode, qoder, workbuddy, antigravity, pi, other, all');
        process.exit(1);
      }

      let config: Record<string, unknown>;
      try {
        config = JSON.parse(readFileSync(configPath, 'utf-8'));
      } catch {
        console.error('Error: failed to parse logos/logos.config.json.');
        process.exit(1);
      }

      const locale: Locale = config.locale === 'zh' ? 'zh' : 'en';
      const requestedTools = expandAiTools(requestedList);
      try {
        for (const reqTool of requestedList) {
          config.aiTool = mergeAiToolConfig(config.aiTool, reqTool);
        }
        preflightAiToolAssets(root, requestedTools);
        if (requestedTools.includes('zcode') || requestedTools.includes('qoder') || requestedTools.includes('workbuddy')) {
          preflightInstructionFiles(root, locale, config.aiTool, readLifecycleView(root));
        }
      } catch (error) {
        console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
        process.exit(1);
        return;
      }
      const verifyBackfill = ensureVerifyPreRunConfig(root, config);
      const view = readLifecycleView(root);
      const isLaunched = readProjectLaunched(root);
      console.log(`\nAdding AI tool target(s) to existing OpenLogos project: ${requestedTools.join(', ')}\n`);
      renderProjectAssets(root, locale, config.aiTool, requestedTools, 'append', stage => {
        writeFileSync(join(stage, 'logos/logos.config.json'), JSON.stringify(config, null, 2));
        writeProjectInstructions(stage, locale, config.aiTool, view);
        console.log('  ✓ AGENTS.md updated');
        if (!expandAiTools(config.aiTool).every(isProjectHost)) console.log('  ✓ CLAUDE.md updated');
        printVerifyPreRunBackfillResult(locale, verifyBackfill);
        deployAiToolAssets(stage, requestedTools, locale, isLaunched, 'synced');
        ensureManagedGitattributes(stage);
        const specResult = deploySpecs(stage);
        if (specResult && specResult.count > 0) console.log(`  ✓ ${specResult.count} specs synced to logos/spec/`);
      });
      console.log('\nAI tool target update complete.\n');
      return;
    }

    console.error('Error: logos/logos.config.json already exists in current directory.');
    console.error('This directory has already been initialized as an OpenLogos project.');
    const hasManifest = existsSync(join(root, 'package.json'))
      || existsSync(join(root, 'Cargo.toml'))
      || existsSync(join(root, 'pyproject.toml'));
    if (hasManifest) {
      console.error('Tip: If this is an existing project, use `openlogos adopt` instead.');
    }
    console.error('Use `openlogos init --ai-tool <tool>` to add a target AI tool, or `openlogos sync` to refresh the current configuration.');
    process.exit(1);
  }

  const locale: Locale = options?.locale === 'zh' ? 'zh' : options?.locale === 'en' ? 'en' : await chooseLocale();
  let aiTool: AiTool | AiTool[];
  if (options?.aiTool !== undefined) {
    const parsedList = parseAiToolList(options.aiTool);
    if (!parsedList) {
      const display = Array.isArray(options.aiTool) ? options.aiTool.join(',') : options.aiTool;
      console.error(`Error: unsupported AI tool "${display}".`);
      console.error('Supported values: claude-code, opencode, codex, cursor, zcode, qoder, workbuddy, antigravity, pi, other, all');
      process.exit(1);
    }
    aiTool = parsedList.length === 1 ? parsedList[0] : parsedList;
  } else {
    aiTool = await chooseAiTool(locale);
  }
  const { name: projectName, source: nameSource } = await resolveProjectName(locale, root, name);
  const deployTools = expandAiTools(aiTool);
  try {
    preflightAiToolAssets(root, deployTools);
    if (deployTools.includes('zcode') || deployTools.includes('qoder') || deployTools.includes('workbuddy')) preflightInstructionFiles(root, locale, aiTool, false);
  } catch (error) {
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
    return;
  }
  // guard-versioned-content-scope Step 5c：托管区块损坏 → 首写前失败，不留半套初始化产物（EX-GV-S01-1）
  const blockError = managedBlockPrecheck(root, locale);
  if (blockError) {
    console.error(blockError);
    process.exit(1);
    return;
  }
  // Step 5a–5f：技术栈建议忽略（问答在写配置之前；--locale / --ai-tool 不跳过本问）
  const ignorePlan = await planIgnoreSuggestions(root, locale, {
    interactive: isTTY(),
    ask: askQuestion,
    log: line => console.log(line),
  });
  const unversioned = acceptedEntries(ignorePlan);

  const sourceLabel: Record<NameSource, string> = {
    'argument': '',
    'package.json': ' ← from package.json',
    'Cargo.toml': ' ← from Cargo.toml',
    'pyproject.toml': ' ← from pyproject.toml',
    'directory': ' ← from directory name',
  };

  console.log(`\n${t(locale, 'init.creating', { name: projectName, source: sourceLabel[nameSource] })}\n`);

  const projectRoot = root;
  renderProjectAssets(root, locale, aiTool, deployTools, 'init', root => {
    for (const dir of DIRECTORIES) {
      const fullPath = join(root, dir);
      mkdirSync(fullPath, { recursive: true });
      writeFileSync(join(fullPath, '.gitkeep'), '');
      console.log(`  ✓ ${dir}/`);
    }

    const initialConfig = JSON.parse(createLogosConfig(projectName, locale, aiTool)) as Record<string, unknown>;
    // Step 6：接受时写入 guard.unversioned；拒绝 / 无建议 / 非交互不写该字段，guard.exempt 缺省即内置默认
    if (unversioned) initialConfig.guard = { unversioned };
    const verifyBackfill = ensureVerifyPreRunConfig(projectRoot, initialConfig);
    writeFileSync(join(root, 'logos', 'logos.config.json'), JSON.stringify(initialConfig, null, 2));
    console.log(`  ✓ logos/logos.config.json`);
    printVerifyPreRunBackfillResult(locale, verifyBackfill);
    // Step 6a / 11：渲染 .gitignore 托管区块（运行时目录直接写入并告知）
    const ignoreWritten = applyIgnoreBlock(root, locale, ignorePlan, { log: line => console.log(line), warn: line => console.warn(line) });

    if (!ignoreWritten && deployTools.some(isProjectHost)) throw new Error('.gitignore 写入失败');
    writeFileSync(join(root, 'logos', 'logos-project.yaml'), createLogosProject(projectName, locale));
    console.log(`  ✓ logos/logos-project.yaml`);

    writeProjectInstructions(root, locale, aiTool, false);
    console.log('  ✓ AGENTS.md');
    if (!deployTools.every(isProjectHost)) console.log('  ✓ CLAUDE.md');

    deployAiToolAssets(root, deployTools, locale, false, 'deployed');
    if (ensureManagedGitattributes(root)) console.log('  ✓ .gitattributes');

    const specResult = deploySpecs(root);
    if (specResult && specResult.count > 0) {
      console.log(`  ✓ ${specResult.count} specs deployed to logos/spec/`);
    }
  });

  const isAutoDetected = nameSource !== 'argument';
  const nameHint = isAutoDetected
    ? `\n${t(locale, 'init.nameTip', { name: projectName, source: sourceLabel[nameSource] })}\n`
    : '';

  console.log(`\n${t(locale, 'init.done')}`);
  console.log(t(locale, 'init.step1'));
  if (nameHint) console.log(nameHint);
  console.log(t(locale, 'init.step2'));
  console.log(t(locale, 'init.step3') + '\n');

  maybePrintPythonHint(locale);
}
