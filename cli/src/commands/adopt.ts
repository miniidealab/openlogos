import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import {
  type AiTool,
  detectProjectName,
  createLogosConfig,
  createAdoptLogosProject,
  chooseAiTool,
  DIRECTORIES,
  ensureVerifyPreRunConfig,
  printVerifyPreRunBackfillResult,
  deployAiToolAssets,
  deploySpecs,
  expandAiTools,
  preflightAiToolAssets,
  preflightInstructionFiles,
  renderProjectAssets,
  writeProjectInstructions,
} from './init.js';
import { parseAiToolList } from '../lib/ai-tool-adapter.js';
import type { Locale } from '../i18n.js';
import { isProjectHost } from '../lib/project-hosts.js';
import { acceptedEntries, applyIgnoreBlock, managedBlockPrecheck, planIgnoreSuggestions } from '../lib/ignore-suggest.js';

function isTTY(): boolean {
  return Boolean(process.stdin.isTTY);
}

async function chooseLocale(): Promise<Locale> {
  if (!isTTY()) return 'zh';

  console.log('\nChoose language / 选择语言:');
  console.log('  1. 中文 (default)');
  console.log('  2. English\n');

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return await new Promise<Locale>((resolve) => {
    rl.question('Your choice [1/2] (default: 1): ', (answer) => {
      rl.close();
      resolve(answer === '2' ? 'en' : 'zh');
    });
  });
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

function ensureDirectories(root: string) {
  for (const dir of DIRECTORIES) {
    const fullPath = join(root, dir);
    mkdirSync(fullPath, { recursive: true });
    const gitkeep = join(fullPath, '.gitkeep');
    if (!existsSync(gitkeep)) {
      writeFileSync(gitkeep, '');
    }
  }
}

function detectSourceLabel(root: string): string {
  if (existsSync(join(root, 'package.json'))) return 'package.json';
  if (existsSync(join(root, 'Cargo.toml'))) return 'Cargo.toml';
  if (existsSync(join(root, 'pyproject.toml'))) return 'pyproject.toml';
  return 'directory';
}

export async function adopt(name?: string, options?: { locale?: string; aiTool?: string | string[] }) {
  const root = process.cwd();
  const configPath = join(root, 'logos', 'logos.config.json');


  if (existsSync(configPath)) {
    console.error('✗ 该项目已初始化（logos/logos.config.json 已存在）');
    console.error('  请使用 openlogos init --ai-tool 追加工具或 openlogos sync 刷新现有配置。');
    process.exit(1);
  }

  const locale: Locale = options?.locale === 'en'
    ? 'en'
    : options?.locale === 'zh'
      ? 'zh'
      : await chooseLocale();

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

  const detected = detectProjectName(root);
  const projectName = name?.trim() || detected.name;
  const sourceLabel = detectSourceLabel(root);
  const deployTools = expandAiTools(aiTool);
  try {
    preflightAiToolAssets(root, deployTools);
    if (deployTools.includes('zcode') || deployTools.includes('qoder') || deployTools.includes('workbuddy')) preflightInstructionFiles(root, locale, aiTool, true);
  } catch (error) {
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
    return;
  }
  // guard-versioned-content-scope Step 5b：托管区块损坏 → 首写前失败，不留半接入状态（EX-GV-S20-1）
  const blockError = managedBlockPrecheck(root, locale);
  if (blockError) {
    console.error(blockError);
    process.exit(1);
    return;
  }

  console.log('\n$ openlogos adopt\n');
  console.log(`? 检测到已有项目：${projectName}（来自 ${sourceLabel}）`);
  console.log(`? 文档语言 (locale)：${locale}`);
  console.log(`? AI 工具：${Array.isArray(aiTool) ? aiTool.join(', ') : aiTool}\n`);
  console.log('✓ 读取项目信息完成\n');

  // Step 5a–5e：与 init 同一套技术栈建议忽略（问答在写配置之前）
  const ignorePlan = await planIgnoreSuggestions(root, locale, {
    interactive: isTTY(),
    ask: askQuestion,
    log: line => console.log(line),
  });
  const unversioned = acceptedEntries(ignorePlan);

  const projectHosts = deployTools.some(isProjectHost);
  const config = JSON.parse(createLogosConfig(projectName, locale, aiTool)) as Record<string, unknown>;
  if (unversioned) config.guard = { unversioned };
  const verifyBackfill = ensureVerifyPreRunConfig(root, config);
  renderProjectAssets(root, locale, aiTool, deployTools, 'adopt', (stage, log) => {
    ensureDirectories(stage);
    writeFileSync(join(stage, 'logos/logos.config.json'), JSON.stringify(config, null, 2));
    const written = applyIgnoreBlock(stage, locale, ignorePlan, { log, warn: line => console.warn(line) });
    if (projectHosts && !written) throw new Error('.gitignore 写入失败');
    writeFileSync(join(stage, 'logos/logos-project.yaml'), createAdoptLogosProject(projectName, locale));
    writeProjectInstructions(stage, locale, aiTool, true);
    deployAiToolAssets(stage, deployTools, locale, true, 'deployed', log, projectHosts);
    const specResult = deploySpecs(stage);
    if (specResult && specResult.count > 0) log(`✓ ${specResult.count} specs deployed to logos/spec/`);
  });
  console.log('✓ 创建 logos/ 标准目录结构');
  console.log('✓ 写入 logos.config.json');
  printVerifyPreRunBackfillResult(locale, verifyBackfill, '');
  console.log('✓ 写入 logos-project.yaml（bootstrap: adopted, lifecycle: launched）');
  console.log('✓ 标记待建现状基线（baseline_seed_state: required）');
  console.log(deployTools.every(isProjectHost) ? '✓ 写入 AGENTS.md' : '✓ 写入 AGENTS.md / CLAUDE.md');

  console.log('\n🎉 已有项目接入完成！\n');
  console.log('项目已进入存量项目接入模式（bootstrap: adopted）：');
  console.log('  · OpenLogos 基础设施已完整初始化');
  console.log('  · Initial 文档基线已跳过，不强制要求');
  console.log('  · 模块生命周期直接设为 launched');
  console.log('  · baseline_seed_state: required 仅保留为兼容/可选证据状态，不阻断变更\n');
  console.log('建议的下一步：直接运行 openlogos change <slug> 创建第一个变更提案。');
  console.log('  提案规划会按触达的功能/场景自动闭包：目标存在则 MODIFY，缺失则 CREATE 全量文档。');
  console.log('  无需先建立独立基线；openlogos baseline-seed begin 仅作为显式可选的证据扫描加速器。\n');
  // 能力降级语义：adopt 只做确定性初始化；无 AI 会话也不影响直接进入 change。
  if (!isTTY()) {
    console.log('ℹ 当前为非交互环境；初始化已完成，可在任意支持 OpenLogos 的 AI 会话中直接执行 openlogos change <slug>。\n');
  }
}
