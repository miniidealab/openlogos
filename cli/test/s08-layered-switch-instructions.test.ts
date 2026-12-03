/**
 * S08 生成指令分层验收开关说明（layered-status-enable，切片 slice-04-generated-instructions-and-install）。
 *
 * 覆盖 UT-S08-97～UT-S08-100，对应 spec/agents-md.md「分层验收开关的生成指令（layered-status-enable）」与功能规格 §2.113.9；
 * 需求 AC-LAYERED-CMD-17；场景 core-S09-change-management.md EX-9.42。
 * 逐字比对以 spec/agents-md.md 中的文案为基准，不在测试里另写一份等价文字；CLI 走真实入口 cli/dist/index.js。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S08）。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTempRoot } from './helpers.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = resolve(HERE, '../dist/index.js');
const SPEC = readFileSync(resolve(HERE, '../../spec/agents-md.md'), 'utf-8');
type Locale = 'zh' | 'en';
const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

/** 从 spec/agents-md.md「分层验收开关的生成指令」一节取出 zh / en 逐字文案（各自 markdown 代码块内的唯一一行）。 */
function specParagraph(locale: Locale): string {
  const section = SPEC.slice(SPEC.indexOf('## 分层验收开关的生成指令（layered-status-enable）'));
  const after = section.slice(section.indexOf(locale === 'zh' ? 'zh 文案（逐字）' : 'en 文案（逐字）'));
  const start = after.indexOf('```markdown') + '```markdown'.length;
  return after.slice(start, after.indexOf('```', start)).trim();
}

/**
 * layered-lite-tier 起，本段之后紧跟一段简易档说明（spec/agents-md.md「分层验收开关的生成指令：简易档（layered-lite-tier）」）；
 * 本文件的用例仍断言既有一段逐字不变、恰好一次，只是它不再是该节的最后一段。
 */
function liteParagraph(locale: Locale): string {
  const section = SPEC.slice(SPEC.indexOf('## 分层验收开关的生成指令：简易档（layered-lite-tier）'));
  const after = section.slice(section.indexOf(locale === 'zh' ? 'zh 文案（逐字）' : 'en 文案（逐字）'));
  const start = after.indexOf('```markdown') + '```markdown'.length;
  return after.slice(start, after.indexOf('```', start)).trim();
}

/** 「保护范围配置」条目的既有文案（spec/agents-md.md「变更管理例外文件清单与保护范围配置」第 2、3 条）。 */
function protectionScopeText(locale: Locale): string {
  const section = SPEC.slice(SPEC.indexOf('## 变更管理例外文件清单与保护范围配置（guard-versioned-content-scope）'));
  if (locale === 'zh') {
    const line = section.split('\n').find(l => l.startsWith('2. 同一段追加一行：'))!;
    return line.slice('2. 同一段追加一行：'.length).trim();
  }
  const line = section.split('\n').find(l => l.startsWith('3. 中英文模板同口径；en 文案：'))!;
  return line.slice(line.indexOf('`` ') + 3, line.lastIndexOf(' ``')).trim();
}

const count = (text: string, needle: string): number => text.split(needle).length - 1;
function run(root: string, args: string[], env: NodeJS.ProcessEnv = process.env) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd: root, encoding: 'utf-8', env });
}

interface ProjectOptions { locale: Locale; aiTool?: string; lifecycle: 'initial' | 'launched' | 'mixed' }
/** 一次性项目：init 后按生命周期改写 yaml，再 sync。返回项目根与子进程环境。 */
function project(opts: ProjectOptions): { root: string; env: NodeJS.ProcessEnv } {
  const tmp = makeTempRoot();
  cleanups.push(tmp.cleanup);
  // Codex 的个人插件目录指到一次性目录，不触碰用户主目录
  const home = makeTempRoot();
  cleanups.push(home.cleanup);
  const env = { ...process.env, OPENLOGOS_CODEX_PERSONAL_HOME: home.root };
  const init = run(tmp.root, ['init', 'p', '--locale', opts.locale, '--ai-tool', opts.aiTool ?? 'claude-code'], env);
  expect(init.status, `${init.stdout}\n${init.stderr}`).toBe(0);
  if (opts.lifecycle !== 'initial') {
    const yamlPath = join(tmp.root, 'logos/logos-project.yaml');
    let yaml = readFileSync(yamlPath, 'utf-8').replace(/lifecycle:\s*\S+/, 'lifecycle: launched');
    if (opts.lifecycle === 'mixed') yaml = yaml.replace(/(modules:\n)/, '$1  - id: extra\n    name: Extra\n    lifecycle: initial\n');
    writeFileSync(yamlPath, yaml);
  }
  const sync = run(tmp.root, ['sync'], env);
  expect(sync.status, `${sync.stdout}\n${sync.stderr}`).toBe(0);
  return { root: tmp.root, env };
}

/** 生成的指令文件（存在的才返回）。 */
function instructionFiles(root: string): Array<[string, string]> {
  return ['AGENTS.md', 'CLAUDE.md'].filter(file => existsSync(join(root, file))).map(file => [file, readFileSync(join(root, file), 'utf-8')]);
}

/** 说明逐字出现、恰好一次，位于「openlogos CLI 规则」一节的代码块之后、下一节之前。 */
function expectParagraph(file: string, text: string, locale: Locale, label: string): void {
  const paragraph = specParagraph(locale);
  expect(paragraph.length, label).toBeGreaterThan(100);
  expect(count(text, paragraph), `${label} ${file} 恰好一次`).toBe(1);
  const heading = locale === 'zh' ? '## ⚠️ openlogos CLI 规则' : '## ⚠️ openlogos CLI Rule';
  const sectionAt = text.indexOf(heading);
  expect(sectionAt, `${label} ${file} CLI 规则一节`).toBeGreaterThan(-1);
  const nextSection = text.indexOf('\n## ', sectionAt + heading.length);
  const section = text.slice(sectionAt, nextSection === -1 ? undefined : nextSection);
  expect(section, `${label} ${file}`).toContain(paragraph);
  // 既有代码块在前，说明在该节末尾
  const fenceEnd = section.lastIndexOf('```');
  expect(fenceEnd, `${label} ${file} 既有代码块`).toBeGreaterThan(-1);
  expect(section.indexOf(paragraph), `${label} ${file} 位于代码块之后`).toBeGreaterThan(fenceEnd);
  // 位于该节末尾：其后只有 layered-lite-tier 新增的简易档一段（之间一个空行）
  expect(section.trimEnd().endsWith(`${paragraph}\n\n${liteParagraph(locale)}`), `${label} ${file} 位于该节末尾`).toBe(true);
  // 首句只出现一次
  const firstSentence = paragraph.slice(0, 40);
  expect(count(text, firstSentence), `${label} ${file} 首句一次`).toBe(1);
}

describe('S08 生成指令分层验收开关说明（layered-status-enable）', () => {
  it('UT-S08-97: launched 项目的 zh / en 生成指令含分层验收开关说明', () => {
    for (const locale of ['zh', 'en'] as const) {
      const { root } = project({ locale, lifecycle: 'launched' });
      const files = instructionFiles(root);
      expect(files.map(([file]) => file), locale).toEqual(['AGENTS.md', 'CLAUDE.md']);
      const paragraph = specParagraph(locale);
      for (const cmd of ['openlogos layered enable', 'openlogos layered disable', 'openlogos layered status']) expect(paragraph, cmd).toContain(cmd);
      expect(paragraph, locale).toContain(locale === 'zh' ? '请用户在终端自行执行' : 'ask the user to run them in a terminal');
      for (const [file, text] of files) expectParagraph(file, text, locale, `launched ${locale}`);
    }
  }, 240_000);

  it('UT-S08-98: initial 项目同样生成（Codex / OpenCode 的唯一约束）', () => {
    for (const aiTool of ['codex', 'opencode', 'claude-code']) {
      for (const locale of ['zh', 'en'] as const) {
        const label = `initial ${aiTool} ${locale}`;
        const { root } = project({ locale, aiTool, lifecycle: 'initial' });
        const files = instructionFiles(root);
        expect(files.map(([file]) => file), label).toContain('AGENTS.md');
        if (aiTool === 'claude-code') expect(files.map(([file]) => file), label).toContain('CLAUDE.md');
        for (const [file, text] of files) {
          expectParagraph(file, text, locale, label);
          expect(text, `${label} ${file}`).toContain(locale === 'zh' ? '请用户在终端自行执行' : 'ask the user to run them in a terminal');
          // initial 视图的变更管理文字照旧，且没有 launched / mixed 才有的「保护范围配置」条目
          expect(text, `${label} ${file}`).toContain(locale === 'zh' ? '## 变更管理（自动判断）' : '## Change Management (Auto-detect)');
          expect(text, `${label} ${file}`).toContain(locale === 'zh' ? '首轮开发完成后运行 `openlogos launch` 激活变更管理。' : 'run `openlogos launch` to activate change management.');
          expect(text, `${label} ${file}`).not.toContain(protectionScopeText(locale).slice(0, 60));
        }
      }
    }
  }, 480_000);

  it('UT-S08-99: mixed 视图同样生成，且不重复', () => {
    for (const locale of ['zh', 'en'] as const) {
      const { root } = project({ locale, lifecycle: 'mixed' });
      const files = instructionFiles(root);
      expect(files.length, locale).toBeGreaterThan(0);
      for (const [file, text] of files) {
        expectParagraph(file, text, locale, `mixed ${locale}`);
        // 「保护范围配置」条目中不出现开启命令：没有在该条目重复生成
        const scopeLine = text.split('\n').find(line => line.includes(locale === 'zh' ? '保护范围配置' : 'Protection scope'));
        expect(scopeLine, `mixed ${locale} ${file} 保护范围配置条目`).toBeDefined();
        expect(scopeLine!, `mixed ${locale} ${file}`).not.toContain('openlogos layered enable');
      }
    }
  }, 240_000);

  it('UT-S08-100: 托管段其余文字不变，重复 sync 零变化', () => {
    const { root, env } = project({ locale: 'zh', lifecycle: 'launched' });
    const claudePath = join(root, 'CLAUDE.md');
    writeFileSync(claudePath, `${readFileSync(claudePath, 'utf-8')}\n\n## 用户自有段\n保留我。\n`);
    expect(run(root, ['sync'], env).status).toBe(0);
    const once = Object.fromEntries(instructionFiles(root));
    for (const [file, text] of Object.entries(once)) {
      // 剔除规范文案后，条目既有文案与其余各段都在
      const stripped = text.replace(specParagraph('zh'), '').replace(liteParagraph('zh'), '');
      expect(stripped, file).not.toContain('openlogos layered');
      expect(stripped, file).toContain(protectionScopeText('zh'));
      for (const marker of [
        '## ⚠️ openlogos CLI 规则', 'cd <项目根目录> && openlogos <command>', 'logos/.openlogos-guard', '### 变更流程',
        'gate:implement:loop-exhausted', 'DEPLOY_APPROVAL_REQUIRED', 'manual_acceptance_pending',
      ]) expect(stripped, `${file} ${marker}`).toContain(marker);
    }
    for (let i = 0; i < 2; i += 1) expect(run(root, ['sync'], env).status).toBe(0);
    for (const [file, text] of instructionFiles(root)) expect(text, file).toBe(once[file]);
    expect(once['CLAUDE.md']).toContain('## 用户自有段\n保留我。');
  }, 240_000);
});
