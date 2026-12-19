import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { makeTempRoot, scaffoldProject, captureConsole, mockCwd, mockProcessExit } from './helpers.js';
import {
  readConfigName,
  detectProjectName,
  createLogosConfig,
  createLogosProject,
  createAgentsMd,
  findSkillsSource,
  deploySkills,
  deployClaudeCodePlugin,
  findClaudePluginTemplateSource,
  findCursorPluginTemplateSource,
  generatePolicyMdc,
  deployCodexPlugin,
  createCodexSkillContent,
  mergeAiToolConfig,
  resolveDocsAiToolForTarget,
  mergeInstructionFileContent,
  writeManagedInstructionFile,
  REFERENCE_SUBDIRECTORIES,
  SKILL_NAMES,
  init,
} from '../src/commands/init.js';
import { deployCursorAssets } from '../src/lib/cursor-adapter.js';
import { readLocale, t } from '../src/i18n.js';

/* ---------- Readline mock setup ---------- */
let readlineAnswers: string[] = [];
const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
vi.mock('node:readline', () => ({
  createInterface: vi.fn(() => ({
    question: vi.fn((_prompt: string, cb: (answer: string) => void) => {
      cb(readlineAnswers.shift() ?? '');
    }),
    close: vi.fn(),
  })),
}));

/* ---------- Unit Tests ---------- */
describe('S01 Unit Tests — readConfigName / detectProjectName', () => {
  let root: string;
  let cleanup: () => void;

  beforeEach(() => {
    ({ root, cleanup } = makeTempRoot());
  });
  afterEach(() => cleanup());

  it('UT-S01-01: should read project name from package.json', () => {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'my-app' }));
    const result = readConfigName(root);
    expect(result).toEqual({ name: 'my-app', source: 'package.json' });
  });

  it('UT-S01-02: should strip @scope/ prefix from package.json name', () => {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: '@org/my-app' }));
    const result = readConfigName(root);
    expect(result).toEqual({ name: 'my-app', source: 'package.json' });
  });

  it('UT-S01-03: should read project name from Cargo.toml', () => {
    writeFileSync(join(root, 'Cargo.toml'), '[package]\nname = "rust-app"\nversion = "0.1.0"\n');
    const result = readConfigName(root);
    expect(result).toEqual({ name: 'rust-app', source: 'Cargo.toml' });
  });

  it('UT-S01-04: should read project name from pyproject.toml', () => {
    writeFileSync(join(root, 'pyproject.toml'), '[project]\nname = "py-app"\n');
    const result = readConfigName(root);
    expect(result).toEqual({ name: 'py-app', source: 'pyproject.toml' });
  });

  it('UT-S01-05: should return null when no config files exist', () => {
    const result = readConfigName(root);
    expect(result).toBeNull();
  });

  it('UT-S01-06: should fall back to directory name', () => {
    const result = detectProjectName(root);
    expect(result).toEqual({ name: basename(root), source: 'directory' });
  });
});

describe('S01 Unit Tests — createLogosConfig / createLogosProject / createAgentsMd', () => {
  it('UT-S01-07: createLogosConfig generates valid JSON with required fields', () => {
    const output = createLogosConfig('test', 'en');
    const parsed = JSON.parse(output);
    expect(parsed.name).toBe('test');
    expect(parsed.locale).toBe('en');
    expect(parsed.aiTool).toBe('cursor');
    expect(parsed.lifecycle).toBeUndefined();
    expect(parsed.documents.prd).toBeDefined();
    expect(parsed.documents.changes).toBeDefined();
    expect(parsed.documents.changes.path).toBe('./changes');
    expect(parsed.verify.result_path).toBeDefined();
    expect(parsed.sourceRoots).toBeDefined();
    expect(parsed.sourceRoots.src).toEqual(['src']);
    expect(parsed.sourceRoots.test).toEqual(['test']);
  });

  it('UT-S01-07d: createLogosConfig preserves verify.result_path and default pre-run slot', () => {
    const output = createLogosConfig('test', 'en');
    const parsed = JSON.parse(output);
    expect(parsed.verify.result_path).toBe('logos/resources/verify/test-results.jsonl');
    expect(parsed.verify.pre_run_command).toBeUndefined();
    expect(parsed.verify.sandbox_mode).toBe('auto');
    // fix-windows-platform-compat（架构 §五十二 52.6）：默认根在读取时按平台解析，不固化进配置
    expect(parsed.verify.sandbox_root).toBeUndefined();
    expect(parsed.verify.sandbox_deny_workspace_write).toBe(true);
    expect(parsed.smoke.sandbox_mode).toBe('auto');
    expect(parsed.smoke.sandbox_root).toBeUndefined();
    expect(parsed.smoke.sandbox_deny_workspace_write).toBe(true);
  });

  it('UT-S01-07b: createLogosConfig includes aiTool when provided', () => {
    const output = createLogosConfig('test', 'en', 'claude-code');
    const parsed = JSON.parse(output);
    expect(parsed.aiTool).toBe('claude-code');
  });

  it('UT-S01-07c: createLogosConfig includes codex in all mode', () => {
    const output = createLogosConfig('test', 'en', 'all');
    const parsed = JSON.parse(output);
    expect(parsed.aiTool).toContain('codex');
  });

  it('UT-S01-08: createLogosProject includes project name and zh conventions', () => {
    const output = createLogosProject('test', 'zh');
    expect(output).toContain('name: "test"');
    expect(output).toContain('遵循 OpenLogos');
  });

  it('UT-S01-09: createAgentsMd includes Phase detection logic', () => {
    const output = createAgentsMd('en');
    expect(output).toContain('Phase detection logic');
    expect(output).toContain('prd-writer');
    expect(output).toContain('product-designer');
  });

  it('UT-S01-09b: createAgentsMd includes Step 5 batch execution rules in English', () => {
    const output = createAgentsMd('en');
    expect(output).toContain('Step 5 execution rules (large tasks)');
    expect(output).toContain('UT/ST case IDs');
    expect(output).toContain('test-results.jsonl');
  });

  it('UT-S01-09c: createAgentsMd includes Step 5 batch execution rules in Chinese', () => {
    const output = createAgentsMd('zh');
    expect(output).toContain('Step 5 执行规则（大任务）');
    expect(output).toContain('UT/ST 用例 ID');
    expect(output).toContain('test-results.jsonl');
  });

  it('UT-S01-09d: createAgentsMd includes document post-edit verification (zh + en)', () => {
    const zh = createAgentsMd('zh');
    expect(zh).toContain('文档修改后的验证（强制）');
    expect(zh).toContain('从磁盘重新读取');
    const en = createAgentsMd('en');
    expect(en).toContain('Document Edit Verification (Required)');
    expect(en).toContain('re-read the affected span');
  });

  it('UT-S01-46: createAgentsMd (launched) includes full-auto two-tier authorization carve-out (auto-full-unattended)', () => {
    // 两档授权写在 launched 强制变更管理块中，故须 isLaunched=true
    const zh = createAgentsMd('zh', undefined, undefined, true);
    // 半自动：人类确认点不变
    expect(zh).toContain('半自动 / 手动模式');
    expect(zh).toContain('人类确认点');
    // 全自动：standing 授权自动跑 verify/smoke/archive/git push
    expect(zh).toContain('全自动 / 无人值守模式');
    expect(zh).toContain('standing 授权');
    expect(zh).toContain('openlogos next --auto');
    // 硬红线：loop-exhausted 任何模式都不放行未过测试代码
    expect(zh).toContain('gate:implement:loop-exhausted');
    expect(zh).toContain('绝不放行未通过测试的代码');

    const en = createAgentsMd('en', undefined, undefined, true);
    expect(en).toContain('Semi-auto / manual mode');
    expect(en).toContain('human confirmation points');
    expect(en).toContain('Full-auto / unattended mode');
    expect(en).toContain('standing authorization');
    expect(en).toContain('gate:implement:loop-exhausted');
    expect(en).toContain('never releases code that did not pass tests');
  });

  it('UT-S01-10: createAgentsMd switches conventions by locale', () => {
    const en = createAgentsMd('en');
    const zh = createAgentsMd('zh');
    expect(en).toContain('Follow the OpenLogos');
    expect(zh).toContain('遵循 OpenLogos');
  });

  it('UT-S01-10b: createAgentsMd uses Codex openlogos plugin skill paths for codex agents target', () => {
    const output = createAgentsMd('en', 'codex', 'agents');
    expect(output).toContain('$openlogos:prd-writer');
    expect(output).toContain('.agents/plugins/openlogos/skills/prd-writer/SKILL.md');
    expect(output).not.toContain('`logos/skills/prd-writer/SKILL.md`');
  });

  it('UT-S01-10c: resolveDocsAiToolForTarget keeps cursor+codex AGENTS.md on Codex skill paths', () => {
    expect(resolveDocsAiToolForTarget(['cursor', 'codex'], 'agents')).toBe('codex');
    expect(resolveDocsAiToolForTarget(['cursor', 'codex'], 'claude')).toBe('cursor');
  });
});

describe('S01 Unit Tests — managed instruction file merge', () => {
  let root: string;
  let cleanup: () => void;

  beforeEach(() => {
    ({ root, cleanup } = makeTempRoot());
  });
  afterEach(() => cleanup());

  it('UT-S01-45: merge existing AGENTS.md / CLAUDE.md without marker by appending managed block', () => {
    const merged = mergeInstructionFileContent('user rule\n', 'generated rule');

    expect(merged).toContain('user rule');
    expect(merged).toContain('<!-- OPENLOGOS:BEGIN -->');
    expect(merged).toContain('generated rule');
    expect(merged).toContain('<!-- OPENLOGOS:END -->');
  });

  it('UT-S01-46: replace only existing managed block and preserve surrounding user content', () => {
    const existing = [
      'before',
      '<!-- OPENLOGOS:BEGIN -->',
      'old generated',
      '<!-- OPENLOGOS:END -->',
      'after',
      '',
    ].join('\n');

    const merged = mergeInstructionFileContent(existing, 'new generated');

    expect(merged).toContain('before');
    expect(merged).toContain('after');
    expect(merged).toContain('new generated');
    expect(merged).not.toContain('old generated');
    expect(merged.match(/OPENLOGOS:BEGIN/g)).toHaveLength(1);
  });

  it('UT-S01-47: incomplete managed marker fails loud without producing merged content', () => {
    expect(() => mergeInstructionFileContent('user\n<!-- OPENLOGOS:BEGIN -->\nold', 'new'))
      .toThrow('Invalid OpenLogos managed block markers');
  });

  it('UT-S01-48: case variants reuse the existing real path', () => {
    writeFileSync(join(root, 'agents.md'), 'user lowercase\n');

    const target = writeManagedInstructionFile(root, 'AGENTS.md', 'generated');

    expect(target).toBe(join(root, 'agents.md'));
    expect(readdirSync(root)).toContain('agents.md');
    expect(readdirSync(root)).not.toContain('AGENTS.md');
    const content = readFileSync(join(root, 'agents.md'), 'utf-8');
    expect(content).toContain('user lowercase');
    expect(content).toContain('generated');
  });
});

describe('S01 Unit Tests — aiTool config merge', () => {
  it('UT-S01-43: mergeAiToolConfig appends requested tool without duplicates', () => {
    expect(mergeAiToolConfig('cursor', 'codex')).toEqual(['cursor', 'codex']);
    expect(mergeAiToolConfig(['cursor', 'codex'], 'codex')).toEqual(['cursor', 'codex']);
  });

  it('UT-S01-44: mergeAiToolConfig expands all to every deployable target', () => {
    expect(mergeAiToolConfig('cursor', 'all')).toEqual(['claude-code', 'opencode', 'codex', 'cursor', 'zcode', 'qoder', 'workbuddy', 'antigravity', 'pi']);
  });
});

describe('S01 Unit Tests — packaging and usage text', () => {
  it('UT-S01-11: cli package.json includes codex plugin template in publish artifacts', async () => {
    const pkgText = readFileSync(join(rootDir, 'cli', 'package.json'), 'utf-8');
    const pkg = JSON.parse(pkgText);

    expect(pkg.files).toContain('codex-plugin-template');
    expect(pkg.files).toContain('zcode-plugin-template');
    expect(pkg.scripts.prepack).toContain("../plugin-codex");
    expect(pkg.scripts.postpack).toContain("./codex-plugin-template");
  });

  it('UT-S01-12: help text and non-interactive usage include codex', async () => {
    const indexText = readFileSync(join(rootDir, 'cli', 'src', 'index.ts'), 'utf-8');
    const initText = readFileSync(join(rootDir, 'cli', 'src', 'commands', 'init.ts'), 'utf-8');

    expect(indexText).toContain('--ai-tool <claude-code|opencode|codex|cursor|zcode|qoder|workbuddy|antigravity|pi|other|all>');
    expect(indexText).toContain('--aitool <claude-code|opencode|codex|cursor|zcode|qoder|workbuddy|antigravity|pi|other|all>');
    expect(initText).toContain('--ai-tool <claude-code|opencode|codex|cursor|zcode|qoder|workbuddy|antigravity|pi|other|all>');
  });
});

describe('S01 Unit Tests — createAgentsMd Active Skills', () => {
  it('UT-S01-15: cursor → AGENTS.md includes Active Skills', () => {
    const output = createAgentsMd('en', 'cursor', 'agents');
    expect(output).toContain('## Active Skills');
    expect(output).toContain('skills/prd-writer/');
  });

  it('UT-S01-16: cursor → CLAUDE.md does NOT include Active Skills', () => {
    const output = createAgentsMd('en', 'cursor', 'claude');
    expect(output).not.toContain('## Active Skills');
  });

  it('UT-S01-17: claude-code → CLAUDE.md includes Active Skills', () => {
    const output = createAgentsMd('en', 'claude-code', 'claude');
    expect(output).toContain('## Active Skills');
  });

  it('UT-S01-18: claude-code → AGENTS.md does NOT include Active Skills', () => {
    const output = createAgentsMd('en', 'claude-code', 'agents');
    expect(output).not.toContain('## Active Skills');
  });

  it('UT-S01-17b: opencode → AGENTS.md includes Active Skills', () => {
    const output = createAgentsMd('en', 'opencode', 'agents');
    expect(output).toContain('## Active Skills');
  });

  it('UT-S01-18b: opencode → CLAUDE.md does NOT include Active Skills', () => {
    const output = createAgentsMd('en', 'opencode', 'claude');
    expect(output).not.toContain('## Active Skills');
  });

  it('UT-S01-19: other → both include Active Skills', () => {
    const agents = createAgentsMd('en', 'other', 'agents');
    const claude = createAgentsMd('en', 'other', 'claude');
    expect(agents).toContain('## Active Skills');
    expect(claude).toContain('## Active Skills');
  });

  it('UT-S01-20: Active Skills section lists all 17 skills', () => {
    const output = createAgentsMd('en', 'cursor', 'agents');
    for (const name of SKILL_NAMES) {
      expect(output).toContain(`skills/${name}/`);
    }
  });

  it('UT-S01-21: Active Skills zh locale uses Chinese descriptions', () => {
    const output = createAgentsMd('zh', 'cursor', 'agents');
    expect(output).toContain('需求文档编写');
    expect(output).toContain('产品设计与原型');
  });
});

describe('S01 Unit Tests — createAgentsMd Language Policy', () => {
  it('UT-S01-27: en locale includes English language policy with highest priority', () => {
    const output = createAgentsMd('en', 'cursor', 'agents');
    expect(output).toContain('Language Policy (Highest Priority)');
    expect(output).toContain('MUST be in English');
    expect(output).toContain('"en"');
  });

  it('UT-S01-28: zh locale includes Chinese language policy with highest priority', () => {
    const output = createAgentsMd('zh', 'cursor', 'agents');
    expect(output).toContain('语言策略（最高优先级）');
    expect(output).toContain('必须使用中文');
    expect(output).toContain('"zh"');
  });

  it('UT-S01-29: en locale active lifecycle includes enforced Change Management with guard', () => {
    const output = createAgentsMd('en', 'cursor', 'agents', true);
    expect(output).toContain('Change Management (Enforced)');
    expect(output).toContain('.openlogos-guard');
    expect(output).toContain('openlogos change');
    expect(output).toContain('Behavioral Constraints');
    expect(output).toContain('do NOT modify code directly');
  });

  it('UT-S01-30: zh locale active lifecycle includes enforced Change Management with guard', () => {
    const output = createAgentsMd('zh', 'cursor', 'agents', true);
    expect(output).toContain('变更管理（强制执行）');
    expect(output).toContain('.openlogos-guard');
    expect(output).toContain('openlogos change');
    expect(output).toContain('行为约束');
    expect(output).toContain('禁止直接修改代码');
  });

  it('UT-S01-31: initial lifecycle shows soft Change Management in AGENTS.md', () => {
    const output = createAgentsMd('en', 'cursor', 'agents', false);
    expect(output).toContain('Auto-detect');
    expect(output).toContain('openlogos launch');
    expect(output).not.toContain('Enforced');
  });

  it('UT-S01-32: zh initial lifecycle shows soft Change Management', () => {
    const output = createAgentsMd('zh', 'cursor', 'agents', false);
    expect(output).toContain('自动判断');
    expect(output).toContain('openlogos launch');
    expect(output).not.toContain('必须遵守');
  });
});

describe('S01 Unit Tests — generatePolicyMdc lifecycle', () => {
  it('UT-S01-33: initial lifecycle policy has soft change management', () => {
    const content = generatePolicyMdc('en', false);
    expect(content).toContain('alwaysApply: true');
    expect(content).toContain('Language Policy (Highest Priority)');
    expect(content).toContain('Auto-detect');
    expect(content).toContain('openlogos launch');
    expect(content).not.toContain('stop coding immediately');
  });

  it('UT-S01-34: active lifecycle policy has enforced change management with guard', () => {
    const content = generatePolicyMdc('en', true);
    expect(content).toContain('Language Policy (Highest Priority)');
    expect(content).toContain('Change Management (Enforced)');
    expect(content).toContain('.openlogos-guard');
  });

  it('UT-S01-35: zh initial lifecycle policy', () => {
    const content = generatePolicyMdc('zh', false);
    expect(content).toContain('语言策略（最高优先级）');
    expect(content).toContain('自动判断');
    expect(content).not.toContain('立即停止编码');
  });

  it('UT-S01-36: zh active lifecycle policy with guard', () => {
    const content = generatePolicyMdc('zh', true);
    expect(content).toContain('语言策略（最高优先级）');
    expect(content).toContain('变更管理（强制执行）');
    expect(content).toContain('.openlogos-guard');
  });
});

describe('S01 Unit Tests — Claude Code Skill Binding', () => {
  it('UT-S01-37: claude-code CLAUDE.md has Skill paths in Phase detection', () => {
    const output = createAgentsMd('en', 'claude-code', 'claude');
    expect(output).toContain('logos/skills/prd-writer/SKILL.md');
    expect(output).toContain('logos/skills/scenario-architect/SKILL.md');
    expect(output).toContain('read');
    expect(output).toContain('follow');
  });

  it('UT-S01-38: claude-code CLAUDE.md has auto-load instruction in Active Skills', () => {
    const output = createAgentsMd('en', 'claude-code', 'claude');
    expect(output).toContain('MUST first read the corresponding Skill file');
  });

  it('UT-S01-39: cursor AGENTS.md has Skill paths in Phase detection', () => {
    const output = createAgentsMd('en', 'cursor', 'agents');
    expect(output).toContain('.cursor/skills/prd-writer/SKILL.md');
    expect(output).toContain('follow its steps');
  });

  it('UT-S01-40: cursor CLAUDE.md does NOT have Skill paths (plain detection)', () => {
    const output = createAgentsMd('en', 'cursor', 'claude');
    expect(output).not.toContain('logos/skills/prd-writer/SKILL.md');
    expect(output).toContain('Phase detection logic:');
  });

  it('UT-S01-41: zh locale claude-code has Chinese Skill binding', () => {
    const output = createAgentsMd('zh', 'claude-code', 'claude');
    expect(output).toContain('logos/skills/prd-writer/SKILL.md');
    expect(output).toContain('必须先读取');
  });

  it('UT-S01-42: no aiTool defaults to plain Phase detection', () => {
    const output = createAgentsMd('en');
    expect(output).toContain('Phase detection logic:');
    expect(output).not.toContain('logos/skills/prd-writer/SKILL.md');
  });
});

describe('S01 Unit Tests — findSkillsSource / deploySkills', () => {
  it('UT-S01-22: findSkillsSource finds skills directory', () => {
    const source = findSkillsSource();
    expect(source).not.toBeNull();
    expect(existsSync(join(source!, 'prd-writer', 'SKILL.md'))).toBe(true);
  });

  // cursor-adapter-parity：cursor 不再产 .mdc——原生 Agent Skills 部署到 .cursor/skills/，
  // 语言策略/变更管理策略由 AGENTS.md managed block 与 hooks 门禁承载（UT-S01-23 系列改测新契约）。
  function deployCursorForTest(root: string, locale: 'zh' | 'en') {
    const claudeTemplate = findClaudePluginTemplateSource();
    return deployCursorAssets(root, findCursorPluginTemplateSource()!, {
      skills: findSkillsSource(),
      commands: claudeTemplate ? join(claudeTemplate, 'commands') : null,
    }, SKILL_NAMES, locale);
  }

  it('UT-S01-23: deploySkills cursor deploys .mdc files (default en)', () => {
    // 新契约：cursor 原生 Skills 取代 .mdc（cursor-adapter-parity）
    const { root, cleanup } = makeTempRoot();
    try {
      const result = deployCursorForTest(root, 'en');
      expect(result.target).toBe('.cursor/skills');
      expect(result.skillCount).toBeGreaterThanOrEqual(13);
      expect(existsSync(join(root, '.cursor', 'skills', 'prd-writer', 'SKILL.md'))).toBe(true);
      expect(existsSync(join(root, '.cursor', 'rules'))).toBe(false);
      const content = readFileSync(join(root, '.cursor', 'skills', 'prd-writer', 'SKILL.md'), 'utf-8');
      expect(content).toContain('---');
      expect(content).not.toContain('alwaysApply');
    } finally {
      cleanup();
    }
  });

  it('UT-S01-23b: deploySkills cursor en uses SKILL.en.md content', () => {
    const { root, cleanup } = makeTempRoot();
    try {
      deployCursorForTest(root, 'en');
      const content = readFileSync(join(root, '.cursor', 'skills', 'prd-writer', 'SKILL.md'), 'utf-8');
      expect(content).toContain('Trigger Conditions');
      expect(content).not.toContain('触发条件');
    } finally {
      cleanup();
    }
  });

  it('UT-S01-23c: deploySkills cursor zh uses SKILL.md (Chinese)', () => {
    const { root, cleanup } = makeTempRoot();
    try {
      deployCursorForTest(root, 'zh');
      const content = readFileSync(join(root, '.cursor', 'skills', 'prd-writer', 'SKILL.md'), 'utf-8');
      expect(content).toContain('触发条件');
    } finally {
      cleanup();
    }
  });

  it('UT-S01-23d: deploySkills cursor deploys openlogos-policy.mdc (initial lifecycle)', () => {
    // 新契约：policy 不再以 .mdc 承载——语言策略在 AGENTS.md，写入门禁在 hooks 托管条目。
    const { root, cleanup } = makeTempRoot();
    try {
      deployCursorForTest(root, 'en');
      expect(existsSync(join(root, '.cursor', 'rules', 'openlogos-policy.mdc'))).toBe(false);
      const hooks = JSON.parse(readFileSync(join(root, '.cursor', 'hooks.json'), 'utf-8'));
      // guard-versioned-content-scope：托管事件按 spec/cursor-plugin.md §7 含 afterShellExecution
      expect(Object.keys(hooks.hooks).sort()).toEqual(['afterFileEdit', 'afterShellExecution', 'beforeShellExecution', 'sessionStart']);
      const agents = createAgentsMd('en', 'cursor', 'agents', false);
      expect(agents).toContain('Language Policy (Highest Priority)');
    } finally {
      cleanup();
    }
  });

  it('UT-S01-23d2: deploySkills cursor active lifecycle has enforced policy with guard', () => {
    const { root, cleanup } = makeTempRoot();
    try {
      deployCursorForTest(root, 'en');
      const agents = createAgentsMd('en', 'cursor', 'agents', true);
      expect(agents).toContain('Change Management (Enforced)');
      expect(agents).toContain('.openlogos-guard');
      expect(agents).toContain('Cursor 宿主指令');
      expect(agents).toContain('preToolUse');
    } finally {
      cleanup();
    }
  });

  it('UT-S01-23e: deploySkills cursor zh initial lifecycle policy', () => {
    const { root, cleanup } = makeTempRoot();
    try {
      deployCursorForTest(root, 'zh');
      const agents = createAgentsMd('zh', 'cursor', 'agents', false);
      expect(agents).toContain('语言策略（最高优先级）');
      expect(agents).toContain('必须使用中文');
      expect(existsSync(join(root, '.cursor', 'rules'))).toBe(false);
    } finally {
      cleanup();
    }
  });

  it('UT-S01-23f: createCodexSkillContent adds required YAML frontmatter', () => {
    const content = createCodexSkillContent('prd-writer', '# Skill: PRD Writer\n\nBody');

    expect(content).toMatch(/^---\nname: "prd-writer"\ndescription: "Requirements document authoring"\n---\n\n# Skill: PRD Writer/);
  });

  it('UT-S01-23g: createCodexSkillContent preserves existing YAML frontmatter', () => {
    const original = '---\nname: "custom"\ndescription: "custom desc"\n---\n\n# Body';

    expect(createCodexSkillContent('prd-writer', original)).toBe(original);
  });

  it('UT-S01-24: deploySkills claude-code deploys SKILL.md files', () => {
    const { root, cleanup } = makeTempRoot();
    try {
      const result = deploySkills(root, 'claude-code', 'en');
      expect(result).not.toBeNull();
      expect(result!.target).toBe('logos/skills/');
      expect(result!.count).toBe(17);
      expect(existsSync(join(root, 'logos', 'skills', 'prd-writer', 'SKILL.md'))).toBe(true);
    } finally {
      cleanup();
    }
  });

  it('UT-S01-24b: deploySkills codex writes Codex-compatible SKILL.md frontmatter', () => {
    const { root, cleanup } = makeTempRoot();
    try {
      const result = deploySkills(root, 'codex', 'en');
      expect(result).not.toBeNull();
      expect(result!.target).toBe('.agents/plugins/openlogos/skills/');
      expect(result!.count).toBe(17);

      const content = readFileSync(join(root, '.agents', 'plugins', 'openlogos', 'skills', 'prd-writer', 'SKILL.md'), 'utf-8');
      expect(content).toMatch(/^---\nname: "prd-writer"\ndescription: "Requirements document authoring"\n---\n\n# Skill: PRD Writer/);
    } finally {
      cleanup();
    }
  });

  it('UT-S01-25: deploySkills other deploys to logos/skills/', () => {
    const { root, cleanup } = makeTempRoot();
    try {
      const result = deploySkills(root, 'other', 'en');
      expect(result).not.toBeNull();
      expect(result!.target).toBe('logos/skills/');
      expect(result!.count).toBe(17);
    } finally {
      cleanup();
    }
  });

  it('UT-S01-26: deploySkills returns null when source missing', () => {
    const { root, cleanup } = makeTempRoot();
    try {
      const result = deploySkills(root, 'cursor', 'en', 'initial', '/nonexistent/path');
      expect(result).toBeNull();
    } finally {
      cleanup();
    }
  });

  it('UT-S01-49: Codex init assets use repo marketplace and OpenLogos plugin namespace', () => {
    const { root, cleanup } = makeTempRoot();
    try {
      const skillsResult = deploySkills(root, 'codex', 'en');
      const pluginResult = deployCodexPlugin(root, 'en');

      expect(skillsResult?.target).toBe('.agents/plugins/openlogos/skills/');
      expect(pluginResult).not.toBeNull();
      expect(existsSync(join(root, '.agents', 'plugins', 'marketplace.json'))).toBe(true);
      expect(existsSync(join(root, '.agents', 'plugins', 'openlogos', 'skills', 'prd-writer', 'SKILL.md'))).toBe(true);
      expect(existsSync(join(root, '.agents', 'plugins', 'openlogos', '.codex-plugin', 'plugin.json'))).toBe(true);

      const marketplace = JSON.parse(readFileSync(join(root, '.agents', 'plugins', 'marketplace.json'), 'utf-8'));
      expect(marketplace.plugins).toEqual(expect.arrayContaining([
        expect.objectContaining({
          name: 'openlogos',
          source: { source: 'local', path: './.agents/plugins/openlogos' },
        }),
      ]));
      const pluginManifest = JSON.parse(readFileSync(join(root, '.agents', 'plugins', 'openlogos', '.codex-plugin', 'plugin.json'), 'utf-8'));
      expect(pluginManifest.skills).toBe('./skills/');
      const rootManifest = JSON.parse(readFileSync(join(root, '.codex-plugin', 'plugin.json'), 'utf-8'));
      expect(rootManifest.name).toBe('openlogos');
      expect(rootManifest.skills).toBe('./.agents/plugins/openlogos/skills/');
    } finally {
      cleanup();
    }
  });

  it('UT-S01-50: Codex init does not absorb project-specific .agents/skills into openlogos', () => {
    const { root, cleanup } = makeTempRoot();
    try {
      mkdirSync(join(root, '.agents', 'skills', 'release-guard'), { recursive: true });
      writeFileSync(join(root, '.agents', 'skills', 'release-guard', 'SKILL.md'), '# Release Guard\n');

      deploySkills(root, 'codex', 'en');
      deployCodexPlugin(root, 'en');

      expect(readFileSync(join(root, '.agents', 'skills', 'release-guard', 'SKILL.md'), 'utf-8')).toBe('# Release Guard\n');
      expect(existsSync(join(root, '.agents', 'plugins', 'openlogos', 'skills', 'release-guard', 'SKILL.md'))).toBe(false);
      expect(createAgentsMd('en', 'codex', 'agents')).not.toContain('$openlogos:release-guard');
    } finally {
      cleanup();
    }
  });

  it('UT-S01-50b: Codex init syncs OpenLogos plugin to the personal marketplace without project skills', () => {
    const { root, cleanup } = makeTempRoot();
    const { root: fakeHome, cleanup: cleanupHome } = makeTempRoot();
    const previousHome = process.env.OPENLOGOS_CODEX_PERSONAL_HOME;
    try {
      process.env.OPENLOGOS_CODEX_PERSONAL_HOME = fakeHome;
      mkdirSync(join(fakeHome, 'plugins', 'openlogos', 'skills', 'old-project-skill'), { recursive: true });
      writeFileSync(join(fakeHome, 'plugins', 'openlogos', 'skills', 'old-project-skill', 'SKILL.md'), '# Old Project Skill\n');
      mkdirSync(join(root, '.agents', 'skills', 'cnb-tke-release-guard'), { recursive: true });
      writeFileSync(join(root, '.agents', 'skills', 'cnb-tke-release-guard', 'SKILL.md'), '# CNB TKE Release Guard\n');

      deploySkills(root, 'codex', 'en');
      const result = deployCodexPlugin(root, 'en');

      expect(result?.personal.skipped).toBe(false);
      expect(result?.personal.install.status).toBe('skipped');
      expect(existsSync(join(fakeHome, 'plugins', 'openlogos', '.codex-plugin', 'plugin.json'))).toBe(true);
      expect(existsSync(join(fakeHome, 'plugins', 'openlogos', 'skills', 'prd-writer', 'SKILL.md'))).toBe(true);
      expect(existsSync(join(fakeHome, 'plugins', 'openlogos', 'skills', 'cnb-tke-release-guard', 'SKILL.md'))).toBe(false);
      expect(existsSync(join(fakeHome, 'plugins', 'openlogos', 'skills', 'old-project-skill', 'SKILL.md'))).toBe(false);

      const marketplace = JSON.parse(readFileSync(join(fakeHome, '.agents', 'plugins', 'marketplace.json'), 'utf-8'));
      expect(marketplace.name).toBe('personal');
      expect(marketplace.plugins).toEqual(expect.arrayContaining([
        expect.objectContaining({
          name: 'openlogos',
          source: { source: 'local', path: './plugins/openlogos' },
        }),
      ]));
    } finally {
      if (previousHome === undefined) {
        delete process.env.OPENLOGOS_CODEX_PERSONAL_HOME;
      } else {
        process.env.OPENLOGOS_CODEX_PERSONAL_HOME = previousHome;
      }
      cleanupHome();
      cleanup();
    }
  });

  it('UT-S01-51: Codex init preserves non-OpenLogos historical .codex-plugin while creating new marketplace assets', () => {
    const { root, cleanup } = makeTempRoot();
    try {
      mkdirSync(join(root, '.codex-plugin'), { recursive: true });
      writeFileSync(join(root, '.codex-plugin', 'plugin.json'), '{"name":"legacy-custom"}\n');
      writeFileSync(join(root, '.codex-plugin', 'custom.txt'), 'keep\n');

      const result = deployCodexPlugin(root, 'en');

      expect(readFileSync(join(root, '.codex-plugin', 'plugin.json'), 'utf-8')).toBe('{"name":"legacy-custom"}\n');
      expect(readFileSync(join(root, '.codex-plugin', 'custom.txt'), 'utf-8')).toBe('keep\n');
      expect(existsSync(join(root, '.agents', 'plugins', 'marketplace.json'))).toBe(true);
      expect(existsSync(join(root, '.agents', 'plugins', 'openlogos', '.codex-plugin', 'plugin.json'))).toBe(true);
      expect(result?.boundary.hasLegacyPlugin).toBe(true);
      expect(result?.boundary.legacyOpenLogosPluginRemoved).toBe(false);
    } finally {
      cleanup();
    }
  });

  it('UT-S01-51b: Codex init removes legacy OpenLogos root .codex-plugin and old SessionStart hook', () => {
    const { root, cleanup } = makeTempRoot();
    try {
      mkdirSync(join(root, '.codex-plugin', 'hooks'), { recursive: true });
      writeFileSync(join(root, '.codex-plugin', 'plugin.json'), '{"name":"openlogos"}\n');
      writeFileSync(join(root, '.codex-plugin', 'custom.txt'), 'legacy openlogos asset\n');
      mkdirSync(join(root, '.codex'), { recursive: true });
      writeFileSync(
        join(root, '.codex', 'config.toml'),
        [
          '[plugins.other]',
          'enabled = true',
          '',
          '[[hooks.SessionStart]]',
          '[[hooks.SessionStart.hooks]]',
          'type = "command"',
          'command = ".codex-plugin/hooks/session-start.sh"',
          'timeout = 5',
          '',
          '[[hooks.SessionStart]]',
          '[[hooks.SessionStart.hooks]]',
          'type = "command"',
          'command = ".agents/plugins/openlogos/hooks/session-start.sh"',
          '',
          '[[hooks.SessionStart]]',
          '[[hooks.SessionStart.hooks]]',
          'type = "command"',
          'command = "./other.sh"',
          '',
        ].join('\n')
      );

      const result = deployCodexPlugin(root, 'en');

      expect(existsSync(join(root, '.codex-plugin', 'hooks'))).toBe(false);
      expect(existsSync(join(root, '.agents', 'plugins', 'openlogos', '.codex-plugin', 'plugin.json'))).toBe(true);
      expect(result?.boundary.hasLegacyPlugin).toBe(true);
      expect(result?.boundary.legacyOpenLogosPluginRemoved).toBe(true);
      expect(result?.compatibilityPlugin.updated).toBe(true);
      const rootManifest = JSON.parse(readFileSync(join(root, '.codex-plugin', 'plugin.json'), 'utf-8'));
      expect(rootManifest.name).toBe('openlogos');
      expect(rootManifest.skills).toBe('./.agents/plugins/openlogos/skills/');

      const codexConfig = readFileSync(join(root, '.codex', 'config.toml'), 'utf-8');
      expect(codexConfig).not.toContain('command = ".codex-plugin/hooks/session-start.sh"');
      expect(codexConfig).toContain('command = "./other.sh"');
      expect(codexConfig).toContain('command = "bash \\".agents/plugins/openlogos/hooks/session-start.sh\\""');
      const hookMatches = codexConfig.match(/command = "bash \\"\.agents\/plugins\/openlogos\/hooks\/session-start\.sh\\""/g) ?? [];
      expect(hookMatches).toHaveLength(1);
    } finally {
      cleanup();
    }
  });

  it('UT-S01-52: Claude Code init preserves .claude/skills project skills outside OpenLogos plugin', () => {
    const { root, cleanup } = makeTempRoot();
    try {
      mkdirSync(join(root, '.claude', 'skills', 'release-guard'), { recursive: true });
      writeFileSync(join(root, '.claude', 'skills', 'release-guard', 'SKILL.md'), '# Release Guard\n');

      deployClaudeCodePlugin(root, 'en');
      deploySkills(root, 'claude-code', 'en');

      expect(readFileSync(join(root, '.claude', 'skills', 'release-guard', 'SKILL.md'), 'utf-8')).toBe('# Release Guard\n');
      expect(existsSync(join(root, 'logos', 'skills', 'release-guard', 'SKILL.md'))).toBe(false);
    } finally {
      cleanup();
    }
  });

  it('UT-S01-53: generated instructions group OpenLogos and project-specific Skills', () => {
    const codex = createAgentsMd('en', 'codex', 'agents');
    expect(codex).toContain('### OpenLogos Methodology Skills');
    expect(codex).toContain('### Project-Specific Skills');
    expect(codex).toContain('$openlogos:prd-writer');
    expect(codex).toContain('$<plugin>:<skill>');
    expect(codex).not.toContain('$openlogos:release-guard');

    const claude = createAgentsMd('en', 'claude-code', 'claude');
    expect(claude).toContain('### OpenLogos Methodology Skills');
    expect(claude).toContain('### Project-Specific Skills');
    expect(claude).toContain('.claude/skills/<skill>/SKILL.md');
  });
});

describe('S01 Unit Tests — i18n readLocale / t', () => {
  let root: string;
  let cleanup: () => void;

  beforeEach(() => {
    ({ root, cleanup } = makeTempRoot());
  });
  afterEach(() => cleanup());

  it('UT-S01-11: readLocale returns zh when config has locale zh', () => {
    mkdirSync(join(root, 'logos'), { recursive: true });
    writeFileSync(join(root, 'logos', 'logos.config.json'), JSON.stringify({ locale: 'zh' }));
    expect(readLocale(root)).toBe('zh');
  });

  it('UT-S01-12: readLocale defaults to en when config is missing', () => {
    expect(readLocale(root)).toBe('en');
  });

  it('UT-S01-13: t() replaces template variables', () => {
    const result = t('en', 'verify.coverage', { pct: '80', covered: '8', total: '10' });
    expect(result).toBe('Coverage:  80%  (8/10)');
  });

  it('UT-S01-14: t() returns key itself when message not found', () => {
    expect(t('zh', '不存在的key')).toBe('不存在的key');
  });
});

/* ---------- Scenario Tests ---------- */
describe('S01 Scenario Tests — init command', () => {
  let root: string;
  let cleanup: () => void;
  let restoreCwd: () => void;
  let con: ReturnType<typeof captureConsole>;
  let exitSpy: ReturnType<typeof mockProcessExit>;
  let originalIsTTY: boolean | undefined;

  beforeEach(() => {
    ({ root, cleanup } = makeTempRoot());
    restoreCwd = mockCwd(root);
    con = captureConsole();
    exitSpy = mockProcessExit();
    originalIsTTY = process.stdin.isTTY;
    readlineAnswers = [];
  });

  afterEach(() => {
    process.stdin.isTTY = originalIsTTY;
    con.restore();
    exitSpy.mockRestore();
    restoreCwd();
    cleanup();
  });

  it('ST-S01-01: full init with explicit project name (Claude Code default)', async () => {
    process.stdin.isTTY = true;
    readlineAnswers = ['1', '4']; // English, Cursor (option 4)

    await init('my-project');

    expect(existsSync(join(root, 'logos', 'logos.config.json'))).toBe(true);
    const config = JSON.parse(readFileSync(join(root, 'logos', 'logos.config.json'), 'utf-8'));
    expect(config.name).toBe('my-project');
    expect(config.locale).toBe('en');
    expect(config.aiTool).toBe('cursor');

    expect(existsSync(join(root, 'logos', 'logos-project.yaml'))).toBe(true);
    const yaml = readFileSync(join(root, 'logos', 'logos-project.yaml'), 'utf-8');
    expect(yaml).toContain('name: "my-project"');

    expect(existsSync(join(root, 'AGENTS.md'))).toBe(true);
    expect(existsSync(join(root, 'CLAUDE.md'))).toBe(true);

    const agents = readFileSync(join(root, 'AGENTS.md'), 'utf-8');
    expect(agents).toContain('## Active Skills');
    const claude = readFileSync(join(root, 'CLAUDE.md'), 'utf-8');
    expect(claude).not.toContain('## Active Skills');

    expect(existsSync(join(root, '.cursor', 'skills', 'prd-writer', 'SKILL.md'))).toBe(true);
    const commandSkills = readdirSync(join(root, '.cursor', 'skills')).filter(f => f.startsWith('openlogos-'));
    expect(commandSkills.length).toBeGreaterThan(0);
    expect(existsSync(join(root, '.cursor', 'rules'))).toBe(false);

    const agentsPolicy = readFileSync(join(root, 'AGENTS.md'), 'utf-8');
    expect(agentsPolicy).toContain('Language Policy');

    expect(existsSync(join(root, 'logos', 'spec', 'test-results.md'))).toBe(true);
    expect(existsSync(join(root, 'logos', 'spec', 'sql-comment-convention.md'))).toBe(true);
    for (const dir of REFERENCE_SUBDIRECTORIES) {
      expect(existsSync(join(root, 'logos', 'resources', 'reference', dir, '.gitkeep'))).toBe(true);
    }

    const agents2 = readFileSync(join(root, 'AGENTS.md'), 'utf-8');
    expect(agents2).toContain('logos/spec/test-results.md');

    const allLogs = con.logs.join('\n');
    expect(allLogs).toContain('✓');
    expect(allLogs).toContain('specs deployed');
    expect(allLogs).toContain('Next steps');
    // guard-versioned-content-scope C11：提示行改为 Cursor（IDE 与 CLI）部分强度声明
    expect(allLogs).toContain('Guard strength on Cursor (IDE and cursor-agent CLI) is partial');
  });

  it('ST-S01-02: auto-detect project name from directory', async () => {
    process.stdin.isTTY = true;
    readlineAnswers = ['1', '4']; // English, Cursor (option 4)

    await init();

    const config = JSON.parse(readFileSync(join(root, 'logos', 'logos.config.json'), 'utf-8'));
    expect(config.name).toBe(basename(root));
    const allLogs = con.logs.join('\n');
    expect(allLogs).toContain(basename(root));
  });

  it('chooses Chinese locale', async () => {
    process.stdin.isTTY = true;
    readlineAnswers = ['2', '4']; // Chinese, Cursor (option 4)

    await init('zh-test');

    const config = JSON.parse(readFileSync(join(root, 'logos', 'logos.config.json'), 'utf-8'));
    expect(config.locale).toBe('zh');

    const yaml = readFileSync(join(root, 'logos', 'logos-project.yaml'), 'utf-8');
    expect(yaml).toContain('遵循 OpenLogos');
  });

  it('ST-S01-04: reject init when project already initialized', async () => {
    mkdirSync(join(root, 'logos'), { recursive: true });
    writeFileSync(join(root, 'logos', 'logos.config.json'), '{}');

    await expect(init()).rejects.toThrow('process.exit(1)');
    const allErrors = con.errors.join('\n');
    expect(allErrors).toContain('already exists');
    expect(allErrors).toContain('init --ai-tool <tool>');
  });

  it('ST-S01-EX-adopt: logos/ 已存在且检测到已有项目时，提示改用 openlogos adopt', async () => {
    mkdirSync(join(root, 'logos'), { recursive: true });
    writeFileSync(join(root, 'logos', 'logos.config.json'), '{}');
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'existing-project' }));

    await expect(init()).rejects.toThrow('process.exit(1)');
    const allErrors = con.errors.join('\n');
    expect(allErrors).toContain('openlogos adopt');
  });

  it('ST-S01-05: non-TTY without --locale exits with error', async () => {
    process.stdin.isTTY = undefined as unknown as boolean;

    await expect(init('ci-project')).rejects.toThrow('process.exit(1)');
    const allErrors = con.errors.join('\n');
    expect(allErrors).toContain('--locale is required');
  });

  it('ST-S01-05b: non-TTY with --locale and --ai-tool succeeds', async () => {
    process.stdin.isTTY = undefined as unknown as boolean;

    await init('ci-project', { locale: 'en', aiTool: 'cursor' });

    const config = JSON.parse(readFileSync(join(root, 'logos', 'logos.config.json'), 'utf-8'));
    expect(config.locale).toBe('en');
    expect(config.name).toBe('ci-project');
    expect(config.aiTool).toBe('cursor');

    expect(existsSync(join(root, '.cursor', 'skills', 'prd-writer', 'SKILL.md'))).toBe(true);
  });

  it('ST-S01-04: init preserves existing user root instruction files', async () => {
    process.stdin.isTTY = undefined as unknown as boolean;
    writeFileSync(join(root, 'AGENTS.md'), 'team agents rule\n');
    writeFileSync(join(root, 'CLAUDE.md'), 'team claude rule\n');

    await init('ci-project', { locale: 'en', aiTool: 'cursor' });

    const agents = readFileSync(join(root, 'AGENTS.md'), 'utf-8');
    const claude = readFileSync(join(root, 'CLAUDE.md'), 'utf-8');
    expect(agents).toContain('team agents rule');
    expect(claude).toContain('team claude rule');
    expect(agents.match(/OPENLOGOS:BEGIN/g)).toHaveLength(1);
    expect(claude.match(/OPENLOGOS:BEGIN/g)).toHaveLength(1);
  });

  it('ST-S01-EX-04: incomplete managed block blocks init without overwriting file', async () => {
    process.stdin.isTTY = undefined as unknown as boolean;
    const originalAgents = 'team agents rule\n<!-- OPENLOGOS:BEGIN -->\nold generated\n';
    writeFileSync(join(root, 'AGENTS.md'), originalAgents);

    await expect(init('ci-project', { locale: 'en', aiTool: 'cursor' }))
      .rejects.toThrow('Invalid OpenLogos managed block markers');

    expect(readFileSync(join(root, 'AGENTS.md'), 'utf-8')).toBe(originalAgents);
  });

  it('ST-S01-05d: invalid explicit --ai-tool exits with error', async () => {
    process.stdin.isTTY = undefined as unknown as boolean;

    await expect(init('ci-project', { locale: 'en', aiTool: 'ghost' })).rejects.toThrow('process.exit(1)');
    const allErrors = con.errors.join('\n');
    expect(allErrors).toContain('unsupported AI tool "ghost"');
  });

  it('ST-S01-05c: non-TTY with --locale zh auto-detects claude-code from env', async () => {
    process.stdin.isTTY = undefined as unknown as boolean;
    process.env.CLAUDE_CODE = '1';

    await init('ci-project', { locale: 'zh' });

    const config = JSON.parse(readFileSync(join(root, 'logos', 'logos.config.json'), 'utf-8'));
    expect(config.locale).toBe('zh');
    expect(config.aiTool).toBe('claude-code');

    delete process.env.CLAUDE_CODE;
  });

  it('ST-S01-03: non-TTY with --locale and test script writes verify.pre_run_command', async () => {
    process.stdin.isTTY = undefined as unknown as boolean;
    writeFileSync(join(root, 'package.json'), JSON.stringify({
      name: 'ci-project',
      scripts: { test: 'vitest run' },
    }));

    await init('ci-project', { locale: 'en', aiTool: 'cursor' });

    const config = JSON.parse(readFileSync(join(root, 'logos', 'logos.config.json'), 'utf-8'));
    expect(config.verify.pre_run_command).toBe('npm test');
  });

  it('ST-S01-EX-03: non-TTY init without detectable test command prints verify pre-run TODO', async () => {
    process.stdin.isTTY = undefined as unknown as boolean;

    await init('ci-project', { locale: 'zh', aiTool: 'cursor' });

    const config = JSON.parse(readFileSync(join(root, 'logos', 'logos.config.json'), 'utf-8'));
    expect(config.verify.pre_run_command).toBeUndefined();
    expect(con.logs.join('\n')).toContain('无法推断 verify 预跑配置');
  });

  it('ST-S01-06-legacy: name conflict — user selects package.json name', async () => {
    process.stdin.isTTY = true;
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'old-name' }));
    readlineAnswers = ['1', '4', '2']; // English, Cursor (option 4), choose package.json name

    await init('new-name');

    const config = JSON.parse(readFileSync(join(root, 'logos', 'logos.config.json'), 'utf-8'));
    expect(config.name).toBe('old-name');
    const allLogs = con.logs.join('\n');
    expect(allLogs).toContain('old-name');
  });

  it('ST-S01-07-legacy: choose Claude Code → deploys to logos/skills/ and .claude/ plugin assets', async () => {
    process.stdin.isTTY = true;
    readlineAnswers = ['1', '1']; // English, Claude Code (option 1, default)

    await init('cc-project');

    const config = JSON.parse(readFileSync(join(root, 'logos', 'logos.config.json'), 'utf-8'));
    expect(config.aiTool).toBe('claude-code');

    expect(existsSync(join(root, 'logos', 'skills', 'prd-writer', 'SKILL.md'))).toBe(true);
    const skillDirs = readdirSync(join(root, 'logos', 'skills'));
    expect(skillDirs.length).toBe(17);

    const claude = readFileSync(join(root, 'CLAUDE.md'), 'utf-8');
    expect(claude).toContain('## Active Skills');
    const agents = readFileSync(join(root, 'AGENTS.md'), 'utf-8');
    expect(agents).not.toContain('## Active Skills');

    const allLogs = con.logs.join('\n');
    expect(allLogs).toContain('17 skills deployed to logos/skills/');

    // Claude Code plugin assets
    expect(existsSync(join(root, '.claude', 'commands', 'openlogos'))).toBe(true);
    const commandFiles = readdirSync(join(root, '.claude', 'commands', 'openlogos')).filter(f => f.endsWith('.md'));
    expect(commandFiles.length).toBeGreaterThan(0);
    expect(existsSync(join(root, '.claude', 'agents'))).toBe(true);
    expect(existsSync(join(root, '.claude', 'openlogos', 'bin', 'openlogos-phase'))).toBe(true);
    expect(existsSync(join(root, '.claude', 'settings.json'))).toBe(true);
    const settings = JSON.parse(readFileSync(join(root, '.claude', 'settings.json'), 'utf-8'));
    expect(settings.hooks?.SessionStart).toBeDefined();
  });

  it('ST-S01-07b: choose OpenCode → deploys to logos/skills/, Active Skills in AGENTS.md', async () => {
    process.stdin.isTTY = true;
    readlineAnswers = ['1', '2']; // English, OpenCode (option 2)

    await init('oc-project');

    const config = JSON.parse(readFileSync(join(root, 'logos', 'logos.config.json'), 'utf-8'));
    expect(config.aiTool).toBe('opencode');

    expect(existsSync(join(root, 'logos', 'skills', 'prd-writer', 'SKILL.md'))).toBe(true);
    const skillDirs = readdirSync(join(root, 'logos', 'skills'));
    expect(skillDirs.length).toBe(17);

    const agents = readFileSync(join(root, 'AGENTS.md'), 'utf-8');
    expect(agents).toContain('## Active Skills');
    const claude = readFileSync(join(root, 'CLAUDE.md'), 'utf-8');
    expect(claude).not.toContain('## Active Skills');

    expect(existsSync(join(root, '.opencode', 'plugins', 'openlogos.js'))).toBe(true);
    expect(existsSync(join(root, '.opencode', 'commands', 'openlogos-status.md'))).toBe(true);
    const opencodeConfig = JSON.parse(readFileSync(join(root, 'opencode.json'), 'utf-8'));
    expect(opencodeConfig.permission.bash).toBe('ask');
    expect(opencodeConfig.permission.skill).toBe('allow');

    const allLogsOc = con.logs.join('\n');
    expect(allLogsOc).toContain('slash commands');
  });

  it('ST-S01-08-legacy: choose Other → both files include Active Skills', async () => {
    process.stdin.isTTY = true;
    readlineAnswers = ['1', '5']; // English, Other (option 5)

    await init('other-project');

    const config = JSON.parse(readFileSync(join(root, 'logos', 'logos.config.json'), 'utf-8'));
    expect(config.aiTool).toBe('other');

    const agents = readFileSync(join(root, 'AGENTS.md'), 'utf-8');
    expect(agents).toContain('## Active Skills');
    const claude = readFileSync(join(root, 'CLAUDE.md'), 'utf-8');
    expect(claude).toContain('## Active Skills');

    expect(existsSync(join(root, 'logos', 'skills', 'prd-writer', 'SKILL.md'))).toBe(true);
  });

  it('ST-S01-06: Codex initialization creates OpenLogos marketplace and preserves project plugin', async () => {
    mkdirSync(join(root, '.agents', 'plugins', 'adcn', 'skills', 'release-guard'), { recursive: true });
    writeFileSync(join(root, '.agents', 'plugins', 'adcn', 'skills', 'release-guard', 'SKILL.md'), '# Release Guard\n');
    mkdirSync(join(root, '.agents', 'plugins'), { recursive: true });
    writeFileSync(join(root, '.agents', 'plugins', 'marketplace.json'), JSON.stringify({
      plugins: [
        { id: 'adcn', name: 'ADCN', path: '.agents/plugins/adcn' },
      ],
    }, null, 2));

    await init('codex-marketplace', { locale: 'en', aiTool: 'codex' });

    expect(existsSync(join(root, '.agents', 'plugins', 'openlogos', 'skills', 'prd-writer', 'SKILL.md'))).toBe(true);
    expect(readFileSync(join(root, '.agents', 'plugins', 'adcn', 'skills', 'release-guard', 'SKILL.md'), 'utf-8')).toBe('# Release Guard\n');

    const marketplace = JSON.parse(readFileSync(join(root, '.agents', 'plugins', 'marketplace.json'), 'utf-8'));
    expect(marketplace.plugins).toEqual([
      expect.objectContaining({ id: 'adcn', path: '.agents/plugins/adcn' }),
      expect.objectContaining({
        name: 'openlogos',
        source: { source: 'local', path: './.agents/plugins/openlogos' },
      }),
    ]);
  });

  it('ST-S01-07: Codex initialization does not expose project skill as OpenLogos skill', async () => {
    mkdirSync(join(root, '.agents', 'skills', 'release-guard'), { recursive: true });
    writeFileSync(join(root, '.agents', 'skills', 'release-guard', 'SKILL.md'), '# Release Guard\n');

    await init('codex-local-skill', { locale: 'en', aiTool: 'codex' });

    expect(readFileSync(join(root, '.agents', 'skills', 'release-guard', 'SKILL.md'), 'utf-8')).toBe('# Release Guard\n');
    expect(existsSync(join(root, '.agents', 'plugins', 'openlogos', 'skills', 'release-guard', 'SKILL.md'))).toBe(false);
    const agents = readFileSync(join(root, 'AGENTS.md'), 'utf-8');
    expect(agents).toContain('Project-Specific Skills');
    expect(agents).not.toContain('$openlogos:release-guard');
    expect(con.logs.join('\n')).toContain('Project-specific Codex skills/plugins were preserved outside the OpenLogos namespace.');
  });

  it('ST-S01-08: Claude initialization preserves project-specific .claude/skills', async () => {
    mkdirSync(join(root, '.claude', 'skills', 'release-guard'), { recursive: true });
    writeFileSync(join(root, '.claude', 'skills', 'release-guard', 'SKILL.md'), '# Release Guard\n');

    await init('claude-project-skill', { locale: 'en', aiTool: 'claude-code' });

    expect(readFileSync(join(root, '.claude', 'skills', 'release-guard', 'SKILL.md'), 'utf-8')).toBe('# Release Guard\n');
    expect(existsSync(join(root, 'logos', 'skills', 'release-guard', 'SKILL.md'))).toBe(false);
    const claude = readFileSync(join(root, 'CLAUDE.md'), 'utf-8');
    expect(claude).toContain('Project-Specific Skills');
    expect(claude).toContain('.claude/skills/<skill>/SKILL.md');
  });

  it('ST-S01-09: Chinese locale with Claude Code', async () => {
    process.stdin.isTTY = true;
    readlineAnswers = ['2', '1']; // Chinese, Claude Code (option 1, default)

    await init('zh-cc');

    const config = JSON.parse(readFileSync(join(root, 'logos', 'logos.config.json'), 'utf-8'));
    expect(config.locale).toBe('zh');
    expect(config.aiTool).toBe('claude-code');

    const allLogs = con.logs.join('\n');
    expect(allLogs).toContain('个 Skills 已部署到 logos/skills/');

    const claude = readFileSync(join(root, 'CLAUDE.md'), 'utf-8');
    expect(claude).toContain('需求文档编写');
  });

  it('ST-S01-10: init with codex deploys native plugin assets and binds AGENTS.md to openlogos plugin skills', async () => {
    await init('codex-project', { locale: 'en', aiTool: 'codex' });

    expect(existsSync(join(root, '.agents', 'plugins', 'marketplace.json'))).toBe(true);
    expect(existsSync(join(root, '.agents', 'plugins', 'openlogos', 'skills', 'prd-writer', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(root, '.agents', 'plugins', 'openlogos', '.codex-plugin', 'plugin.json'))).toBe(true);
    expect(existsSync(join(root, '.agents', 'plugins', 'openlogos', 'hooks', 'session-start.sh'))).toBe(true);
    expect(existsSync(join(root, '.codex-plugin', 'plugin.json'))).toBe(true);
    expect(existsSync(join(root, '.codex', 'config.toml'))).toBe(true);

    const agents = readFileSync(join(root, 'AGENTS.md'), 'utf-8');
    expect(agents).toContain('$openlogos:prd-writer');
    expect(agents).toContain('.agents/plugins/openlogos/skills/prd-writer/SKILL.md');
    expect(agents).toContain('Project-Specific Skills');
    expect(agents).not.toContain('`logos/skills/prd-writer/SKILL.md`');

    const codexConfig = readFileSync(join(root, '.codex', 'config.toml'), 'utf-8');
    expect(codexConfig).not.toContain('[plugins.openlogos]');
    expect(codexConfig).toContain('command = "bash \\".agents/plugins/openlogos/hooks/session-start.sh\\""');

    const marketplace = JSON.parse(readFileSync(join(root, '.agents', 'plugins', 'marketplace.json'), 'utf-8'));
    expect(marketplace.plugins).toEqual(expect.arrayContaining([
      expect.objectContaining({
        name: 'openlogos',
        source: { source: 'local', path: './.agents/plugins/openlogos' },
      }),
    ]));
    const rootManifest = JSON.parse(readFileSync(join(root, '.codex-plugin', 'plugin.json'), 'utf-8'));
    expect(rootManifest.skills).toBe('./.agents/plugins/openlogos/skills/');

    const skill = readFileSync(join(root, '.agents', 'plugins', 'openlogos', 'skills', 'prd-writer', 'SKILL.md'), 'utf-8');
    expect(skill).toMatch(/^---\nname: "prd-writer"\ndescription: "Requirements document authoring"\n---/);
  });

  it('ST-S01-10b: codex SessionStart hook uses status lifecycle for launched projects', async () => {
    await init('codex-project', { locale: 'zh', aiTool: 'codex' });
    writeFileSync(
      join(root, 'logos', 'logos-project.yaml'),
      [
        'project:',
        '  name: "codex-project"',
        'modules:',
        '  - id: core',
        '    name: Core',
        '    lifecycle: launched',
        '',
      ].join('\n'),
    );

    const binDir = join(root, 'bin');
    mkdirSync(binDir, { recursive: true });
    const wrapperPath = join(binDir, 'openlogos');
    writeFileSync(
      wrapperPath,
      [
        '#!/usr/bin/env bash',
        'if [ "$1" = "status" ] && [ "$2" = "--format" ] && [ "$3" = "json" ]; then',
        '  cat <<\'JSON\'',
        '{"command":"status","version":"test","data":{"lifecycle":"launched","current_phase":null,"suggestion":"→ 或运行 `openlogos launch` 开始迭代开发","all_done":true,"active_change":null}}',
        'JSON',
        '  exit 0',
        'fi',
        'echo "unexpected openlogos args: $*" >&2',
        'exit 1',
        '',
      ].join('\n'),
    );
    execFileSync('chmod', ['755', wrapperPath]);

    const output = execFileSync(
      'bash',
      [join(root, '.agents', 'plugins', 'openlogos', 'hooks', 'session-start.sh')],
      {
        cwd: root,
        env: { ...process.env, PATH: `${binDir}:${process.env.PATH ?? ''}` },
        encoding: 'utf-8',
      },
    );
    const parsed = JSON.parse(output);
    const context = parsed.hookSpecificOutput.additionalContext as string;

    expect(context).toContain('Lifecycle: launched');
    expect(context).toContain('Change Management: ACTIVE');
    expect(context).toContain('openlogos change <slug>');
    expect(context).not.toContain('Lifecycle: initial');
    expect(context).not.toContain('no change proposals needed');
    expect(parsed.systemMessage).toContain('NO active change proposal');
  });

  // 重型端到端用例（多宿主完整部署 / 大量真实子进程）：单独运行约 1 秒，全量并发负载下会超过默认 10 秒，显式放宽超时（不改断言）。
  it('ST-S01-11: init with all includes codex assets and keeps shared logos skills for compatibility', { timeout: 60_000 }, async () => {
    await init('all-project', { locale: 'en', aiTool: 'all' });

    expect(existsSync(join(root, '.agents', 'plugins', 'openlogos', 'skills', 'prd-writer', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(root, '.cursor', 'skills', 'prd-writer', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(root, '.agents', 'plugins', 'openlogos', '.codex-plugin', 'plugin.json'))).toBe(true);
    expect(existsSync(join(root, 'logos', 'skills', 'prd-writer', 'SKILL.md'))).toBe(true);

    const codexSkill = readFileSync(join(root, '.agents', 'plugins', 'openlogos', 'skills', 'prd-writer', 'SKILL.md'), 'utf-8');
    expect(codexSkill).toMatch(/^---\nname: "prd-writer"\ndescription: "Requirements document authoring"\n---/);

    const sharedSkill = readFileSync(join(root, 'logos', 'skills', 'prd-writer', 'SKILL.md'), 'utf-8');
    expect(sharedSkill).not.toMatch(/^---\nname: "prd-writer"/);

    const agents = readFileSync(join(root, 'AGENTS.md'), 'utf-8');
    expect(agents).toContain('logos/skills/prd-writer/SKILL.md');
    const claude = readFileSync(join(root, 'CLAUDE.md'), 'utf-8');
    expect(claude).toContain('logos/skills/prd-writer/SKILL.md');
  });

  it('ST-S01-12: existing cursor project can add codex target without rebuilding resources', async () => {
    scaffoldProject(root, { locale: 'en' });
    const configPath = join(root, 'logos', 'logos.config.json');
    const config = JSON.parse(readFileSync(configPath, 'utf-8'));
    config.aiTool = 'cursor';
    writeFileSync(configPath, JSON.stringify(config, null, 2));

    mkdirSync(join(root, '.cursor', 'rules'), { recursive: true });
    writeFileSync(join(root, '.cursor', 'rules', 'prd-writer.mdc'), '# existing cursor skill');
    const resourcePath = join(root, 'logos', 'resources', 'prd', '1-product-requirements', 'core-01-existing.md');
    writeFileSync(resourcePath, '# existing requirements');
    const yamlPath = join(root, 'logos', 'logos-project.yaml');
    writeFileSync(yamlPath, 'project:\n  name: "test-project"\nmodules:\n  - id: core\n    name: Core\n    lifecycle: launched\ncustom: keep-me\n');

    await init(undefined, { aiTool: 'codex' });

    const updatedConfig = JSON.parse(readFileSync(configPath, 'utf-8'));
    expect(updatedConfig.aiTool).toEqual(['cursor', 'codex']);
    expect(existsSync(join(root, '.agents', 'plugins', 'openlogos', 'skills', 'prd-writer', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(root, '.agents', 'plugins', 'openlogos', '.codex-plugin', 'plugin.json'))).toBe(true);
    expect(existsSync(join(root, '.codex', 'config.toml'))).toBe(true);
    expect(readFileSync(resourcePath, 'utf-8')).toBe('# existing requirements');
    expect(readFileSync(yamlPath, 'utf-8')).toContain('custom: keep-me');

    const skill = readFileSync(join(root, '.agents', 'plugins', 'openlogos', 'skills', 'prd-writer', 'SKILL.md'), 'utf-8');
    expect(skill).toMatch(/^---\nname: "prd-writer"\ndescription: "Requirements document authoring"\n---/);

    const agents = readFileSync(join(root, 'AGENTS.md'), 'utf-8');
    expect(agents).toContain('.agents/plugins/openlogos/skills/prd-writer/SKILL.md');
    expect(agents).not.toContain('`logos/skills/prd-writer/SKILL.md`');
    const claude = readFileSync(join(root, 'CLAUDE.md'), 'utf-8');
    expect(claude).not.toContain('## Active Skills');

    const allLogs = con.logs.join('\n');
    expect(allLogs).toContain('Adding AI tool target(s)');
    expect(allLogs).toContain('17 skills synced to .agents/plugins/openlogos/skills/');
    expect(allLogs).toContain('Codex plugin synced');
  });

  it('ST-S01-05: init --ai-tool preserves user content outside managed block', async () => {
    scaffoldProject(root, { locale: 'en' });
    const configPath = join(root, 'logos', 'logos.config.json');
    const config = JSON.parse(readFileSync(configPath, 'utf-8'));
    config.aiTool = 'cursor';
    writeFileSync(configPath, JSON.stringify(config, null, 2));
    writeFileSync(join(root, 'AGENTS.md'), 'team agents rule\n');
    writeFileSync(join(root, 'CLAUDE.md'), 'team claude rule\n');

    await init(undefined, { aiTool: 'codex' });

    const agents = readFileSync(join(root, 'AGENTS.md'), 'utf-8');
    const claude = readFileSync(join(root, 'CLAUDE.md'), 'utf-8');
    expect(agents).toContain('team agents rule');
    expect(agents).toContain('.agents/plugins/openlogos/skills/prd-writer/SKILL.md');
    expect(claude).toContain('team claude rule');
    expect(agents.match(/OPENLOGOS:BEGIN/g)).toHaveLength(1);
    expect(claude.match(/OPENLOGOS:BEGIN/g)).toHaveLength(1);
  });

  // 重型端到端用例（多宿主完整部署 / 大量真实子进程）：单独运行约 1 秒，全量并发负载下会超过默认 10 秒，显式放宽超时（不改断言）。
  it('ST-S01-13: existing project can add all targets and writes stable aiTool array', { timeout: 60_000 }, async () => {
    scaffoldProject(root, { locale: 'en' });
    const configPath = join(root, 'logos', 'logos.config.json');
    const config = JSON.parse(readFileSync(configPath, 'utf-8'));
    config.aiTool = 'cursor';
    writeFileSync(configPath, JSON.stringify(config, null, 2));

    await init(undefined, { aiTool: 'all' });

    const updatedConfig = JSON.parse(readFileSync(configPath, 'utf-8'));
    expect(updatedConfig.aiTool).toEqual(['claude-code', 'opencode', 'codex', 'cursor', 'zcode', 'qoder', 'workbuddy', 'antigravity', 'pi']);
    expect(existsSync(join(root, '.cursor', 'skills', 'prd-writer', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(root, '.agents', 'plugins', 'openlogos', 'skills', 'prd-writer', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(root, 'logos', 'skills', 'prd-writer', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(root, '.opencode', 'plugins', 'openlogos.js'))).toBe(true);
    expect(existsSync(join(root, '.agents', 'plugins', 'openlogos', '.codex-plugin', 'plugin.json'))).toBe(true);
    expect(existsSync(join(root, '.claude', 'commands', 'openlogos'))).toBe(true);
    expect(existsSync(join(root, '.zcode', 'plugins', 'openlogos', '.zcode-plugin', 'plugin.json'))).toBe(true);

    const agents = readFileSync(join(root, 'AGENTS.md'), 'utf-8');
    expect(agents).toContain('logos/skills/prd-writer/SKILL.md');
    const claude = readFileSync(join(root, 'CLAUDE.md'), 'utf-8');
    expect(claude).toContain('logos/skills/prd-writer/SKILL.md');
  });

  it('ST-S01-14: adding codex twice is idempotent', async () => {
    scaffoldProject(root, { locale: 'en' });
    const configPath = join(root, 'logos', 'logos.config.json');
    const config = JSON.parse(readFileSync(configPath, 'utf-8'));
    config.aiTool = 'cursor';
    writeFileSync(configPath, JSON.stringify(config, null, 2));

    await init(undefined, { aiTool: 'codex' });
    await init(undefined, { aiTool: 'codex' });

    const updatedConfig = JSON.parse(readFileSync(configPath, 'utf-8'));
    expect(updatedConfig.aiTool).toEqual(['cursor', 'codex']);

    const codexConfig = readFileSync(join(root, '.codex', 'config.toml'), 'utf-8');
    const hookMatches = codexConfig.match(/command = "bash \\"\.agents\/plugins\/openlogos\/hooks\/session-start\.sh\\""/g) ?? [];
    expect(hookMatches).toHaveLength(1);

    const skill = readFileSync(join(root, '.agents', 'plugins', 'openlogos', 'skills', 'prd-writer', 'SKILL.md'), 'utf-8');
    const frontmatterMatches = skill.match(/^---$/gm) ?? [];
    expect(frontmatterMatches).toHaveLength(2);
  });
});

/* ========== Unit Tests — deployClaudeCodePlugin ========== */

describe('S01 Unit Tests — deployClaudeCodePlugin', () => {
  let root: string;
  let cleanup: () => void;

  beforeEach(() => {
    ({ root, cleanup } = makeTempRoot());
  });
  afterEach(() => cleanup());

  it('UT-S01-27: deployClaudeCodePlugin deploys commands, agents, bin and settings.json', () => {
    const source = findClaudePluginTemplateSource();
    if (!source) return; // skip if template not available in this env

    const result = deployClaudeCodePlugin(root, 'en');
    expect(result).not.toBeNull();
    expect(result!.skipped).toBe(false);
    expect(result!.commandCount).toBeGreaterThan(0);
    expect(result!.agentCount).toBeGreaterThan(0);
    expect(result!.hooksUpdated).toBe(true);

    // commands deployed to .claude/commands/openlogos/
    expect(existsSync(join(root, '.claude', 'commands', 'openlogos'))).toBe(true);
    const commandFiles = readdirSync(join(root, '.claude', 'commands', 'openlogos')).filter(f => f.endsWith('.md'));
    expect(commandFiles.length).toBe(result!.commandCount);

    // agents deployed to .claude/agents/
    expect(existsSync(join(root, '.claude', 'agents'))).toBe(true);
    const agentFiles = readdirSync(join(root, '.claude', 'agents')).filter(f => f.endsWith('.md'));
    expect(agentFiles.length).toBe(result!.agentCount);

    // bin deployed to .claude/openlogos/bin/
    expect(existsSync(join(root, '.claude', 'openlogos', 'bin', 'openlogos-phase'))).toBe(true);

    // settings.json written with SessionStart hook
    expect(existsSync(join(root, '.claude', 'settings.json'))).toBe(true);
    const settings = JSON.parse(readFileSync(join(root, '.claude', 'settings.json'), 'utf-8'));
    expect(settings.hooks?.SessionStart).toBeDefined();
    const hooks = settings.hooks.SessionStart as Array<{ hooks: Array<{ command: string }> }>;
    const hasHook = hooks.some(g => g.hooks?.some(h => h.command === '"$CLAUDE_PROJECT_DIR"/.claude/openlogos/bin/openlogos-phase'));
    expect(hasHook).toBe(true);
  });

  it('UT-S01-28: deployClaudeCodePlugin is idempotent — skips when commands dir already has files', () => {
    const source = findClaudePluginTemplateSource();
    if (!source) return;

    // First deploy
    const first = deployClaudeCodePlugin(root, 'en');
    expect(first).not.toBeNull();
    expect(first!.skipped).toBe(false);

    // Second deploy — should be skipped
    const second = deployClaudeCodePlugin(root, 'en');
    expect(second).not.toBeNull();
    expect(second!.skipped).toBe(true);
    expect(second!.commandCount).toBe(0);
    expect(second!.agentCount).toBe(0);
    expect(second!.hooksUpdated).toBe(false);
  });

  it('UT-S01-29: deployClaudeCodePlugin hooks are idempotent — does not duplicate SessionStart entry', () => {
    const source = findClaudePluginTemplateSource();
    if (!source) return;

    // First deploy writes settings.json
    deployClaudeCodePlugin(root, 'en');
    const settingsAfterFirst = JSON.parse(readFileSync(join(root, '.claude', 'settings.json'), 'utf-8'));
    const countAfterFirst = (settingsAfterFirst.hooks?.SessionStart as unknown[])?.length ?? 0;

    // Manually remove commands dir so second deploy is not skipped, but settings already has hook
    const commandsDir = join(root, '.claude', 'commands', 'openlogos');
    rmSync(commandsDir, { recursive: true, force: true });

    // Second deploy — commands re-deployed, but hook should NOT be duplicated
    deployClaudeCodePlugin(root, 'en');
    const settingsAfterSecond = JSON.parse(readFileSync(join(root, '.claude', 'settings.json'), 'utf-8'));
    const countAfterSecond = (settingsAfterSecond.hooks?.SessionStart as unknown[])?.length ?? 0;

    expect(countAfterSecond).toBe(countAfterFirst);
  });

  it('UT-S01-30: deployClaudeCodePlugin merges hook into existing settings.json without overwriting other keys', () => {
    const source = findClaudePluginTemplateSource();
    if (!source) return;

    // Pre-create settings.json with existing content
    mkdirSync(join(root, '.claude'), { recursive: true });
    const existing = { permissions: { allow: ['Bash'] }, someOtherKey: 'value' };
    writeFileSync(join(root, '.claude', 'settings.json'), JSON.stringify(existing, null, 2));

    deployClaudeCodePlugin(root, 'en');

    const settings = JSON.parse(readFileSync(join(root, '.claude', 'settings.json'), 'utf-8'));
    // Existing keys preserved
    expect(settings.permissions?.allow).toEqual(['Bash']);
    expect(settings.someOtherKey).toBe('value');
    // Hook added
    expect(settings.hooks?.SessionStart).toBeDefined();
  });
});
