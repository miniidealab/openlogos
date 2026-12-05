/**
 * external-env-definition 切片 3：生成指令中的「外部环境定义」硬红线（S08）。
 *
 * 覆盖 UT-S08-111～UT-S08-114（logos/resources/test/core-S08-test-cases.md「生成指令『外部环境定义』硬红线测试用例
 * （external-env-definition）」），对应 spec/agents-md.md「两档授权语义的『外部环境定义』硬红线条目（external-env-definition）」。
 * 逐字比对以 spec/agents-md.md 中的文案为基准；CLI 走真实入口 cli/dist/index.js。
 * 结果由全局 OpenLogos reporter 写入 logos/resources/verify/test-results.jsonl（scenario_id=S08）。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTempRoot } from './helpers.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = resolve(HERE, '../dist/index.js');
const SPEC = readFileSync(resolve(HERE, '../../spec/agents-md.md'), 'utf-8');
const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

/** 从 spec/agents-md.md 的新节中取出 zh / en 逐字文案（各自 markdown 代码块内的唯一一行）。 */
function specLine(locale: 'zh' | 'en'): string {
  const section = SPEC.slice(SPEC.indexOf('两档授权语义的「外部环境定义」硬红线条目'));
  const label = locale === 'zh' ? 'zh 文案（逐字）' : 'en 文案（逐字）';
  const after = section.slice(section.indexOf(label));
  const open = after.indexOf('```markdown') + '```markdown'.length;
  return after.slice(open, after.indexOf('```', open)).trim();
}

/** 「等待人工验收」硬红线条目的起始标记（既有条目，新条目紧随其后）。 */
const MANUAL_MARKER = { zh: '冒烟阶段「等待人工验收」且仍有未记录的人工用例', en: 'the smoke stage is "awaiting manual acceptance"' } as const;
/** 硬红线列表之后的下一节标题。 */
const NEXT_SECTION = { zh: '### 行为约束', en: '### Behavioral Constraints' } as const;

function run(root: string, args: string[]) {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: root, encoding: 'utf-8' });
  expect(r.status, `${args.join(' ')}: ${r.stderr}`).toBe(0);
}

function launchedProject(locale: 'zh' | 'en'): string {
  const tmp = makeTempRoot();
  cleanups.push(tmp.cleanup);
  run(tmp.root, ['init', 'p', '--locale', locale, '--ai-tool', 'claude-code']);
  const yamlPath = join(tmp.root, 'logos/logos-project.yaml');
  writeFileSync(yamlPath, readFileSync(yamlPath, 'utf-8').replace(/lifecycle:\s*\S+/, 'lifecycle: launched'));
  run(tmp.root, ['sync']);
  return tmp.root;
}

function expectRedLine(root: string, locale: 'zh' | 'en'): void {
  const line = specLine(locale);
  expect(line.length).toBeGreaterThan(80);
  expect(line).toContain('OPENLOGOS_EXTERNAL_ENVIRONMENTS');
  for (const file of ['AGENTS.md', 'CLAUDE.md']) {
    const text = readFileSync(join(root, file), 'utf-8');
    const at = text.indexOf(line);
    expect(at, `${locale} ${file} 含新硬红线`).toBeGreaterThan(-1);
    const manualAt = text.indexOf(MANUAL_MARKER[locale]);
    expect(manualAt, `${locale} ${file} 等待人工验收条目`).toBeGreaterThan(-1);
    expect(at, `${locale} ${file} 位于等待人工验收条目之后`).toBeGreaterThan(manualAt);
    // 列表最后一条：其后紧接空行与下一节标题
    expect(text.slice(at + line.length).startsWith(`\n\n${NEXT_SECTION[locale]}`), `${locale} ${file} 为列表最后一条`).toBe(true);
    // 既有四条硬红线原样保留
    for (const kept of locale === 'zh'
      ? ['gate:implement:loop-exhausted', '目标环境要求审批而该版本未获审批', '目标环境要求发布级验收', MANUAL_MARKER.zh]
      : ['gate:implement:loop-exhausted', 'the target environment requires approval', 'release-level', MANUAL_MARKER.en]) {
      expect(text, `${locale} ${file} 保留 ${kept}`).toContain(kept);
    }
  }
}

describe('S08 生成指令「外部环境定义」硬红线（external-env-definition）', () => {
  it('UT-S08-111: zh 生成指令含新硬红线', () => {
    expectRedLine(launchedProject('zh'), 'zh');
  }, 120_000);

  it('UT-S08-112: en 生成指令含新硬红线', () => {
    expectRedLine(launchedProject('en'), 'en');
  }, 120_000);

  it('UT-S08-113: initial 生命周期不生成；mixed 视图与其他硬红线一起生成', () => {
    const tmp = makeTempRoot();
    cleanups.push(tmp.cleanup);
    run(tmp.root, ['init', 'p', '--locale', 'zh', '--ai-tool', 'claude-code']);
    run(tmp.root, ['sync']);
    for (const file of ['AGENTS.md', 'CLAUDE.md']) {
      const text = readFileSync(join(tmp.root, file), 'utf-8');
      expect(text, `initial ${file}`).not.toContain('OPENLOGOS_EXTERNAL_ENVIRONMENTS');
      expect(text, `initial ${file}`).not.toContain(specLine('zh'));
    }
    // mixed：一个 launched 模块 + 一个 initial 模块
    const yamlPath = join(tmp.root, 'logos/logos-project.yaml');
    const yaml = readFileSync(yamlPath, 'utf-8').replace(/lifecycle:\s*\S+/, 'lifecycle: launched');
    writeFileSync(yamlPath, yaml.replace(/(modules:\n)/, '$1  - id: extra\n    name: Extra\n    lifecycle: initial\n'));
    run(tmp.root, ['sync']);
    const claude = readFileSync(join(tmp.root, 'CLAUDE.md'), 'utf-8');
    expect(claude).toContain(MANUAL_MARKER.zh);
    expect(claude).toContain(specLine('zh'));
    expect(claude.indexOf(specLine('zh'))).toBeGreaterThan(claude.indexOf(MANUAL_MARKER.zh));
  }, 120_000);

  it('UT-S08-114: 旧托管段升级只多出本条，重复 sync 零变化', () => {
    const root = launchedProject('zh');
    const line = specLine('zh');
    const files = ['AGENTS.md', 'CLAUDE.md'];
    // 以不含本条的旧托管段初始化，并在托管段外追加用户内容
    const legacy: Record<string, string> = {};
    for (const file of files) {
      const current = readFileSync(join(root, file), 'utf-8');
      expect(current).toContain(`${line}\n`);
      legacy[file] = `${current.replace(`${line}\n`, '')}\n\n## 用户自有段\n保留我。\n`;
      writeFileSync(join(root, file), legacy[file]);
    }
    run(root, ['sync']);
    for (const file of files) {
      const upgraded = readFileSync(join(root, file), 'utf-8');
      // 第一次 sync：只多出本条（插在「等待人工验收」条目之后），其余托管文字与用户内容字节不变
      const manualLineEnd = legacy[file].indexOf('\n', legacy[file].indexOf(MANUAL_MARKER.zh)) + 1;
      const expected = legacy[file].slice(0, manualLineEnd) + `${line}\n` + legacy[file].slice(manualLineEnd);
      expect(upgraded, file).toBe(expected);
    }
    const once = Object.fromEntries(files.map(f => [f, readFileSync(join(root, f), 'utf-8')]));
    for (let i = 0; i < 2; i++) run(root, ['sync']);
    for (const file of files) expect(readFileSync(join(root, file), 'utf-8'), `${file} 重复 sync 零变化`).toBe(once[file]);
  }, 180_000);
});
