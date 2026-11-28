/**
 * select-eligible-test-files（code-r1 F3）：使用者读到的托管副本带有已合并的测试入口指引。
 * 入口夹具读的是根规范；这里从**消费端**读——由构建产物的 `openlogos init` 部署到项目里的规范与技能副本、
 * 英文技能源与随插件交付的技能——逐项对照根文件。本文件不对应任何用例编号。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

vi.setConfig({ testTimeout: 120_000 });

const CLI_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = resolve(CLI_ROOT, '..');
const CLI = join(CLI_ROOT, 'dist', 'index.js');
const read = (path: string): string => readFileSync(path, 'utf-8');

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

/** 用构建产物在一次性目录里初始化项目，返回项目根。 */
function initProject(locale: 'zh' | 'en'): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), `ol-managed-copies-${locale}-`)));
  dirs.push(root);
  const env = { ...process.env, OPENLOGOS_CODEX_PERSONAL_HOME: join(root, '.codex-home') };
  const res = spawnSync(process.execPath, [CLI, 'init', `copies-${locale}`, '--locale', locale, '--ai-tool', 'claude-code'], { cwd: root, env, encoding: 'utf-8' });
  expect(res.status, res.stderr).toBe(0);
  return root;
}

/** 规范副本必须带有的入口约定：标题、结果重置约定、Python 编号提取方式。 */
function expectEntryContract(spec: string): void {
  for (const heading of [
    '## 按清单选文件的测试入口（select-eligible-test-files）',
    '### Node 入口（vitest）',
    '### vitest 配置函数（`scripts/openlogos-vitest-files.ts`）',
    '### vitest runner（`scripts/openlogos-vitest-runner.ts`）',
    '### vitest 配置的接法',
    '### Python 入口（pytest）',
    '### pytest 收集阶段筛选（conftest.py）',
  ]) expect(spec.split('\n'), heading).toContain(heading);
  // 结果重置约定：入口清空一次，reporter 见到它只追加
  expect(spec).toContain("process.env.OPENLOGOS_TEST_RESULTS_RESET !== '1'");
  expect(spec).toContain('os.environ.get("OPENLOGOS_TEST_RESULTS_RESET") != "1"');
  // Python 编号取自测试函数本名，不再从完整的 nodeid 提取
  expect(spec).toContain('test_id = _item_test_id(item)');
  expect(spec).not.toContain('_extract_test_id(item.nodeid)');
}

describe('托管副本带有测试入口指引（select-eligible-test-files）', () => {
  it('init 部署到项目里的规范副本与根规范一致，含入口章节与 JSON 契约', () => {
    const root = initProject('zh');
    const spec = read(join(root, 'logos/spec/test-results.md'));
    expect(spec).toBe(read(join(REPO, 'spec/test-results.md')));
    expectEntryContract(spec);
    const json = read(join(root, 'logos/spec/cli-json-output.md'));
    expect(json).toBe(read(join(REPO, 'spec/cli-json-output.md')));
    expect(json).toContain('## `openlogos select-tests --format json`（select-eligible-test-files）');
  });

  it('init 部署到项目里的 code-implementor 技能含生成入口的步骤（中文与英文）', () => {
    const zh = read(join(initProject('zh'), 'logos/skills/code-implementor/SKILL.md'));
    expect(zh).toBe(read(join(REPO, 'skills/code-implementor/SKILL.md')));
    expect(zh).toContain('**第四步：生成按清单选文件的测试入口**');
    expect(zh).toContain('reporter 中没有按清单过滤结果的代码');

    const en = read(join(initProject('en'), 'logos/skills/code-implementor/SKILL.md'));
    expect(en).toBe(read(join(REPO, 'skills/code-implementor/SKILL.en.md')));
    expectEnglishSkill(en);
  });

  it('随插件交付的 code-implementor 技能含生成入口的步骤', () => {
    expectEnglishSkill(read(join(REPO, 'plugin/skills/code-implementor/SKILL.md')));
  });
});

function expectEnglishSkill(skill: string): void {
  expect(skill).toContain('#### Test Entry That Selects Files From the Case List');
  expect(skill).toContain('openlogos select-tests --format json');
  expect(skill).toContain('OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS');
  // 关键规则都在：空清单执行零条、reporter 不按清单丢弃、按叶用例筛选、测试命令指向入口
  expect(skill).toContain('An empty array means "run zero cases this round"');
  expect(skill).toContain('**The reporter does not drop results by the list**');
  expect(skill).toContain("judged by the leaf case's own ID");
  expect(skill).toContain('"pre_run_command": "node scripts/run-tests.mjs"');
  expect(skill).toContain('- [ ] The reporter contains no code that filters results by the list');
}
