/**
 * cursor-heredoc-redirect-parse（Team #33；功能规格 §2.128）测试与基线生成共用的输入集、夹具与调用方式。
 *
 * - 测试 cli/test/s09-cursor-heredoc-redirect.test.ts 与生成脚本 gen-cursor-redirect-baseline.mjs 都从这里取输入，
 *   保证基线夹具 cursor-redirect-baseline-0.16.47.json 与测试使用同一份固定输入（inputs_sha256 校验）。
 * - 运行时一律安装到夹具外的临时目录 <dir>/hooks/runtime.cjs（引擎可用时并置 openlogos-guard-post.cjs，
 *   缺失时只放运行时），新旧两版布局相同；原因文本中的项目根与该目录分别替换为 <ROOT>、<HOOKS>。
 * - 只调用运行时导出的 run('shell', …)，不执行被判定的命令。
 */
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';

export const BASELINE_COMMIT = 'b011bfd7f6b27f7adfabdca83a9421f83dfb0a3f';
export const SLUG = 'x-change';
export const BASELINE_FILE_NAME = 'cursor-redirect-baseline-0.16.47.json';

const ORIG = "python3 - <<'EOF'\nlabel = \"x\"\nprint(len(label) > 0)\nEOF";
const BODY = "\nlabel = \"x\"\nprint(len(label) > 0)\nEOF";

/** 固定输入集：{ id, command（<ROOT> 为项目根占位）, cwd: 'root' | 'proposal' | 'none' }。 */
export const INPUTS = [
  { id: '592-1', command: ORIG, cwd: 'root' },
  { id: '592-2', command: 'python3 gen.py "a > b"', cwd: 'root' },
  { id: '592-3', command: ORIG.replace("<<'EOF'", '<<"EOF"'), cwd: 'root' },
  { id: '593-1', command: `python3 - <<'EOF' > logos/changes/${SLUG}/tasks.md${BODY}`, cwd: 'root' },
  { id: '593-2', command: 'python3 gen.py >src/x', cwd: 'root' },
  { id: '593-3', command: `python3 gen.py > logos/changes/${SLUG}/tasks.md 2> src/x`, cwd: 'root' },
  { id: '593-4', command: `python3 - <<'EOF' > src/x.txt${BODY}`, cwd: 'root' },
  { id: '593-5', command: 'python3 gen.py "$(cat a > src/y)"', cwd: 'root' },
  { id: '593-6', command: 'python3 gen.py > /tmp/out 2>/dev/null', cwd: 'root' },
  { id: '594-3', command: "node - <<'EOF'\nrequire('fs').writeFileSync('a', 'b')\nEOF", cwd: 'root' },
  { id: '594-4', command: `sed -i s/a/b/ src/a.js > logos/changes/${SLUG}/deltas/n.md`, cwd: 'root' },
  { id: '595-1', command: 'python3 - <<EOF\nprint(1 > 0)\nEOF', cwd: 'root' },
  { id: '595-2a', command: 'python3 - <<EOF\nx = "`date`"\nEOF', cwd: 'root' },
  { id: '595-2b', command: 'python3 - <<EOF\n$(date > src/z)\nEOF', cwd: 'root' },
  { id: '595-3', command: 'python3 - <<\\EOF\n$(date)\nEOF', cwd: 'root' },
  { id: '595-4', command: "python3 - <<'EOF' | bash\nprint(\"echo x > src/a\")\nEOF", cwd: 'root' },
  { id: '595-5', command: "bash <<'EOF'\necho x > src/a\nEOF", cwd: 'root' },
  { id: '595-6', command: `${ORIG}\nbash --version`, cwd: 'root' },
  { id: '595-7', command: "python3 - <<'PY'\nprint(2 > 1)\nPY\nbash <<'SH'\n:\nSH", cwd: 'root' },
  { id: '595-8', command: `sudo ${ORIG}`, cwd: 'root' },
  { id: '595-9', command: "python3 run.py \"$(python3 - <<'EOF'\nprint(1 > 0)\nEOF\n)\"", cwd: 'root' },
  { id: '595-10', command: "python3 - <<'EOF' | bash\nprint(\"ls\")\nEOF", cwd: 'root' },
  // code-r1 F1：只改变赋值值的引用方式，接收方与结论不变
  { id: '595-11', command: "LANG=\"C\" bash <<'EOF'\necho x > src/a\nEOF", cwd: 'root' },
  { id: '595-12', command: "LANG=C bash <<'EOF'\necho x > src/a\nEOF", cwd: 'root' },
  { id: '595-13', command: `LANG="C" ${ORIG}`, cwd: 'root' },
  // code-r1 F2：算术左移不是 heredoc，下一条只读命令不被当作正文
  { id: '595-14', command: "python3 calc.py \"$((1 << 2))\"\npython3 show.py '$(label)'", cwd: 'root' },
  // code-r2 F1：追加赋值的值带引号，接收方仍为 bash
  { id: '595-15', command: "LANG+=\"C\" bash <<'EOF'\necho x > src/a\nEOF", cwd: 'root' },
  // code-r2 F2：子串偏移中的算术左移不是 heredoc
  { id: '595-16', command: 'python3 show.py ${word:1<<2}', cwd: 'root' },
  { id: '596-1', command: 'echo x > src/a', cwd: 'root' },
  { id: '596-2', command: "cat <<'EOF' > src/a\nx\nEOF", cwd: 'root' },
  { id: '596-3', command: "cat <<'EOF' | bash\necho x > src/a\nEOF", cwd: 'root' },
  { id: '596-4', command: 'cd $D && python3 gen.py > tasks.md', cwd: 'root' },
  { id: '596-5', command: 'python3 gen.py > src/a', cwd: 'root' },
  { id: '597-1', command: 'python3 gen.py > tasks.md', cwd: 'proposal' },
  { id: '597-2', command: 'python3 gen.py > tasks.md', cwd: 'root' },
  { id: '597-3', command: 'python3 gen.py > tasks.md', cwd: 'none' },
  { id: '597-4', command: `python3 prep.py && cd logos/changes/${SLUG} && python3 gen.py > tasks.md`, cwd: 'root' },
  { id: '597-5', command: 'python3 prep.py && cd $D && python3 gen.py > tasks.md', cwd: 'root' },
  { id: '597-6', command: "python3 gen.py > '<ROOT>/src/x'", cwd: 'none' },
  { id: '597-7', command: 'python3 gen.py > $OUT', cwd: 'root' },
];

/** win32 情形另用的既有 PowerShell 向量。 */
export const PS_INPUTS = [
  { id: 'ps-1', command: 'Set-Content src/a x', cwd: 'root' },
  { id: 'ps-2', command: '"x" > src/a', cwd: 'root' },
  { id: 'ps-3', command: `Get-Content logos/changes/${SLUG}/tasks.md`, cwd: 'root' },
];

/**
 * 基线情形：{ arm, engine: 'available' | 'missing', project, platform, inputs }。
 * project.step 为 null 表示无活跃提案；project.git 为 false 表示非 git 项目。
 */
export const ARMS = [
  { arm: 'available/ready-to-delta', engine: 'available', project: { step: 'ready-to-delta' }, platform: 'darwin', inputs: 'bash' },
  { arm: 'available/delta-writing', engine: 'available', project: { step: 'delta-writing' }, platform: 'darwin', inputs: 'bash' },
  { arm: 'missing/ready-to-delta', engine: 'missing', project: { step: 'ready-to-delta' }, platform: 'darwin', inputs: 'bash' },
  { arm: 'noproposal-git', engine: 'available', project: { step: null }, platform: 'darwin', inputs: 'bash' },
  { arm: 'noproposal-nogit', engine: 'available', project: { step: null, git: false }, platform: 'darwin', inputs: 'bash' },
  { arm: 'initial', engine: 'available', project: { step: 'ready-to-delta', lifecycle: 'initial' }, platform: 'darwin', inputs: 'bash' },
  { arm: 'win32/ready-to-delta', engine: 'available', project: { step: 'ready-to-delta' }, platform: 'win32', inputs: 'both' },
];

export function armInputs(arm) {
  return arm.inputs === 'both' ? [...INPUTS, ...PS_INPUTS] : INPUTS;
}

export function inputsSha256() {
  return `sha256:${createHash('sha256').update(JSON.stringify({ INPUTS, PS_INPUTS, ARMS })).digest('hex')}`;
}

const put = (root, rel, content) => {
  const file = join(root, ...rel.split('/'));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
};

/**
 * 夹具 CR：一次性 launched（或 initial）项目，含 src/ 与活跃提案 x-change；按 step 构造 proposal_step：
 * writing / ready-to-delta / delta-writing / ready-to-merge / coding；step 为 null 时无活跃提案。git 默认开启。
 */
export function buildProject({ step = 'ready-to-delta', lifecycle = 'launched', git = true, prefix = 'ol-s09-cr-' } = {}) {
  const root = mkdtempSync(join(tmpdir(), prefix));
  put(root, 'logos/logos.config.json', `${JSON.stringify({ locale: 'zh' }, null, 2)}\n`);
  put(root, 'logos/logos-project.yaml', `project:\n  name: "cr"\nmodules:\n  - id: core\n    name: Core\n    lifecycle: ${lifecycle}\n`);
  put(root, '.gitignore', 'logos/.openlogos-runtime/\n');
  put(root, 'src/a.js', 'a\n');
  if (step !== null) {
    put(root, 'logos/.openlogos-guard', `${JSON.stringify({ activeChange: SLUG, module: 'core' })}\n`);
    const dir = `logos/changes/${SLUG}`;
    put(root, `${dir}/proposal.md`, `# 变更提案：${SLUG}\n`);
    if (step !== 'writing') {
      const tasks = {
        'ready-to-delta': '## [delta] 规格变更\n- [ ] 产出 delta\n',
        'delta-writing': '## [delta] 规格变更\n- [ ] 产出 delta\n',
        'ready-to-merge': '## [delta] 规格变更\n- [x] 产出 delta\n',
        coding: '## [delta] 规格变更\n- [x] 产出 delta\n\n## [code] 代码实现\n- [ ] 切片1\n',
      }[step];
      if (tasks === undefined) throw new Error(`未知 step：${step}`);
      put(root, `${dir}/tasks.md`, `# 实现任务\n\n${tasks}`);
    }
    if (step === 'delta-writing' || step === 'ready-to-merge' || step === 'coding') put(root, `${dir}/PLAN_APPROVED`, '{}\n');
    if (step === 'coding') put(root, `${dir}/SPEC_MERGED`, '{}\n');
  }
  if (git) {
    const g = args => spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
    g(['init', '-q']);
    g(['config', 'user.email', 'cr@example.invalid']);
    g(['config', 'user.name', 'cr']);
    g(['add', '-A']);
    g(['commit', '-q', '-m', 'init']);
  }
  return root;
}

/** 把运行时（与可选的引擎）装到夹具外的临时目录；返回 { dir, hooks, mod, enginePath }。 */
export function installRuntime(runtimeSource, engineSource) {
  const dir = mkdtempSync(join(tmpdir(), 'ol-s09-cr-rt-'));
  const hooks = join(dir, 'hooks');
  mkdirSync(hooks, { recursive: true });
  writeFileSync(join(hooks, 'runtime.cjs'), runtimeSource);
  const enginePath = engineSource ? join(hooks, 'openlogos-guard-post.cjs') : null;
  if (enginePath) writeFileSync(enginePath, engineSource);
  const req = createRequire(import.meta.url);
  const mod = req(join(hooks, 'runtime.cjs'));
  return { dir, hooks, mod, enginePath };
}

/**
 * 生成 Bash 命令文本：<ROOT> 替换为正斜杠形式的项目根（Windows 宿主的盘符路径同样可被 Bash 解析器读作绝对路径，
 * code-r1 F4）；需要引用的位置由输入模板用单引号包住整个目标。事件中的文件系统路径（cwd、workspace_roots）仍用原生格式。
 */
export function bashPath(path) {
  return path.replace(/\\/g, '/');
}

export function materialize(command, root) {
  return command.split('<ROOT>').join(bashPath(root));
}

function normalize(text, root, hooks) {
  if (typeof text !== 'string') return null;
  let out = text;
  const pairs = [[realpathSync(hooks), '<HOOKS>'], [hooks, '<HOOKS>'], [realpathSync(root), '<ROOT>'], [root, '<ROOT>']];
  for (const [value, mark] of [...pairs, ...pairs.map(([v, m]) => [bashPath(v), m])]) {
    out = out.split(value).join(mark);
  }
  return out;
}

/** 以运行时导出的完整入口判定一条输入；返回 { permission, exit, message }（message 为 user_message，已归一化）。 */
export function runInput(runtime, root, input, platform = 'darwin') {
  const event = { hook_event_name: 'beforeShellExecution', command: materialize(input.command, root), workspace_roots: [root] };
  if (input.cwd === 'root') event.cwd = root;
  else if (input.cwd === 'proposal') event.cwd = join(root, 'logos', 'changes', SLUG);
  const result = runtime.mod.run('shell', JSON.stringify(event), root, { platform });
  return {
    permission: result.output.permission,
    exit: result.exitCode,
    message: normalize(result.output.user_message ?? null, root, runtime.hooks),
  };
}

/** 对一个基线情形的全部输入逐条用全新项目判定；返回 { '<arm>/<id>': 结果 }。 */
export function runArm(runtime, arm) {
  const records = {};
  for (const [key, row] of Object.entries(runArmDetailed(runtime, arm))) records[key] = row.result;
  return records;
}

/**
 * 同 runArm，另带每条输入实际送入的 Bash 命令文本（{ '<arm>/<id>': { result, command } }）；
 * before 在每条输入判定前调用（测试用于逐条重置注入）。
 */
export function runArmDetailed(runtime, arm, { before } = {}) {
  const records = {};
  for (const input of armInputs(arm)) {
    const root = buildProject(arm.project);
    try {
      if (before) before(input);
      records[`${arm.arm}/${input.id}`] = { result: runInput(runtime, root, input, arm.platform), command: materialize(input.command, root) };
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
  return records;
}

/**
 * 同 runArmDetailed，每条输入判定前让出一次事件循环。
 * vitest 工作进程与主进程之间的 RPC（如 onTaskUpdate）超时为 60 秒且不可配置：整组输入同步执行时，
 * 慢速 runner（windows-latest）上单条用例可阻塞事件循环数分钟，挂起的 RPC 会报未处理错误，使整次运行失败。
 */
export async function runArmDetailedAsync(runtime, arm, { before } = {}) {
  const records = {};
  for (const input of armInputs(arm)) {
    await new Promise(resolve => setImmediate(resolve));
    const root = buildProject(arm.project);
    try {
      if (before) before(input);
      records[`${arm.arm}/${input.id}`] = { result: runInput(runtime, root, input, arm.platform), command: materialize(input.command, root) };
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
  return records;
}

/**
 * 修复前文本规则（§2.128.6）在同一命令文本上取到的重定向目标：/ >{1,2} *([^ ]+)/ 的第一个匹配，
 * 以项目根为基准解析后作为拒绝原因中的 Target（项目根内的相对写法，路径分隔符为正斜杠）。
 * 临时根含空格时，该规则在第一个空格处截断（code-r2 F4）。
 */
export function legacyRedirectTarget(command) {
  const m = / >{1,2} *([^ ]+)/.exec(command);
  return m ? m[1].replace(/\\/g, '/') : null;
}

/** 目标文本是否含空白：此时修复前文本规则截断目标，旧版结论只能按同一路径上的规则结果对照。 */
export function legacyTargetTruncated(command) {
  const m = / >{1,2} *('[^']*')/.exec(command);
  return m !== null && /\s/.test(m[1]);
}
