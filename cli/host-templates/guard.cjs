'use strict';

// 每次回调在限时子进程内运行。只返回决策，不执行传入的工具、命令或项目脚本。
const fs = require('node:fs');
const path = require('node:path');
const engine = require('./guard-post-check.cjs');
const root = fs.realpathSync(path.resolve(__dirname, '../..'));
const configName = 'logos/logos.config.json';
const manual = '此操作需要本人在独立终端执行，项目授信或自动运行不能代替审批';
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = v => typeof v === 'string' && v.trim() && !v.includes('\0');
const under = (rel, dir) => rel === dir || rel.startsWith(dir + '/');
const inside = p => {
  const rel = path.relative(root, p);
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
};
class Refusal extends Error {}
function requirePolicy(ok, reason) {
  if (!ok) throw new Refusal(reason);
}
function valid(ok) {
  if (!ok) throw new Error('无效的协议或项目状态');
}
function json(file) {
  const value = JSON.parse(fs.readFileSync(file, 'utf8'));
  valid(record(value));
  return value;
}

function rootOf(cwd) {
  valid(text(cwd) && path.isAbsolute(cwd));
  const dir = fs.realpathSync(cwd);
  requirePolicy(fs.statSync(dir).isDirectory() && inside(dir), '工作目录不属于当前项目');
  for (let p = dir; p !== root; p = path.dirname(p)) {
    requirePolicy(!fs.existsSync(path.join(p, configName)), '工作目录属于其他项目');
  }
  return dir;
}

// 逐段解析真实祖先，拒绝链接转向。不能先用 resolve 抹掉链接后面的 ..。
function target(cwd, name, directory = false) {
  valid(text(name));
  requirePolicy(!/[\r\n]/.test(name) && !name.startsWith('~') && !name.startsWith('@'), '不能确定文件目标');
  if (process.platform === 'win32') {
    name = name.replaceAll('/', '\\');
    requirePolicy(!name.startsWith('\\') && !/^[A-Za-z]:[^\\]/.test(name)
      && !name.slice(path.parse(name).root.length).includes(':'), '无法确认目标卷或数据流');
  }
  const prefix = path.parse(name).root;
  let current = prefix || cwd;
  for (const part of name.slice(prefix.length).split(path.sep)) {
    if (!part || part === '.') continue;
    requirePolicy(process.platform !== 'win32' || part === '..' || !/[ .]$/.test(part), '文件路径存在歧义');
    current = path.join(current, part);
    const stat = fs.lstatSync(current, { throwIfNoEntry: false });
    if (stat?.isSymbolicLink()) {
      // 允许系统目录别名（例如 macOS 的 /tmp），不跨越项目内链接。
      requirePolicy(!inside(path.dirname(current)), '拒绝经由链接写入');
      current = fs.realpathSync(current);
    }
    if (inside(current) && current !== root && stat?.isDirectory()) {
      requirePolicy(!fs.existsSync(path.join(current, configName)), '目标归属其他项目');
    }
  }
  requirePolicy(inside(current), '目标越出项目根');
  if (directory) return rootOf(current);
  const st = fs.lstatSync(current, { throwIfNoEntry: false });
  requirePolicy(!st || (st.isFile() && st.nlink === 1), '写入目标不是独立普通文件');
  return path.relative(root, current).split(path.sep).join('/');
}

function section(tasks, key) {
  let active = false;
  const checks = [];
  for (const line of tasks.split(/\r?\n/)) {
    if (line.startsWith('## ')) active = line.startsWith('## [' + key + ']');
    const match = active && /^- \[([ xX])\]\s+\S/.exec(line);
    if (match) checks.push(match[1] !== ' ');
  }
  return checks;
}

function state(host) {
  const config = json(path.join(root, configName));
  const tools = [config.aiTool].flat();
  valid(config.guard === undefined || record(config.guard));
  valid(fs.realpathSync(path.join(root, configName)) === path.join(root, configName));
  valid(tools.includes(host) || tools.includes('all'));
  const model = engine.mlgLoadModel(root);
  valid(model && model.model.modules.length && model.model.modules.every(m =>
    text(m.id) && ['initial', 'launched'].includes(m.lifecycle)));
  const modules = model.model.modules;
  const launched = modules.some(m => m.lifecycle === 'launched');
  const base = { model, config, launched, module: modules.map(m => m.id).join('、') };
  const guard = path.join(root, 'logos/.openlogos-guard');
  const guardStat = fs.lstatSync(guard, { throwIfNoEntry: false });
  if (!guardStat) return { ...base, step: launched ? 'launched' : 'initial' };
  valid(guardStat.isFile());
  const { activeChange: slug, module = 'core' } = json(guard);
  valid(text(slug) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && modules.some(m => m.id === module));
  const prefix = 'logos/changes/' + slug + '/';
  const dir = path.resolve(root, prefix);
  valid(fs.realpathSync(dir) === dir);
  const exists = name => {
    const file = path.join(dir, name);
    const st = fs.lstatSync(file, { throwIfNoEntry: false });
    valid(!st || st.isFile());
    return Boolean(st);
  };
  const approved = (file, kind) => {
    if (!exists(file)) return false;
    const data = json(path.join(dir, file));
    valid(data.schema === 'openlogos/' + kind + '-approved@1' && Number.isFinite(Date.parse(data.approved_at)));
    return true;
  };
  const plan = approved('PLAN_APPROVED', 'plan');
  const slices = approved('SLICES_APPROVED', 'slices');
  const merged = exists('SPEC_MERGED');
  valid((!slices || merged) && (!merged || plan) && (!exists('VERIFY_PASS') || merged));
  const tasks = exists('tasks.md') ? fs.readFileSync(path.join(dir, 'tasks.md'), 'utf8') : '';
  const delta = section(tasks, 'delta');
  const code = section(tasks, 'code');
  const active = { ...base, slug, module, prefix };
  if (!plan) return { ...active, step: tasks && exists('proposal.md') ? 'ready-to-delta' : 'writing' };
  valid(tasks && exists('proposal.md'));
  if (!merged) return { ...active, step: delta.length && delta.every(Boolean) ? 'ready-to-merge' : 'delta-writing' };
  const merge = json(path.join(dir, 'SPEC_MERGED'));
  const targets = merge.merge_baseline?.targets;
  valid(Array.isArray(targets) && targets.every(t => text(t?.path)) && !delta.includes(false));
  const step = exists('SMOKE_PASS') ? 'smoke-passed' : exists('DEPLOY_DONE') ? 'ready-to-smoke'
    : exists('VERIFY_PASS') ? 'ready-to-deploy' : !slices ? 'ready-to-implement'
      : code.includes(false) ? 'coding' : 'ready-to-verify';
  return { ...active, step, targets };
}

const hints = {
  initial: '初始模块按设计开发，保护配置由本人操作',
  launched: '无活动提案，受保护写入须先立案 openlogos change',
  writing: '仅写当前提案规划文件和原型，等待方案批准',
  'ready-to-delta': '仅写当前提案规划文件和原型，等待方案批准',
  'delta-writing': '仅写本提案增量和任务进度，完成后等待合并',
  'ready-to-merge': '增量已完成，等待本人确认合并',
  'ready-to-implement': '规格已合并，等待切片批准，禁止编码',
  coding: '仅限本提案获批切片的实现和测试，完成后等待验收',
  'ready-to-verify': '切片已完成，等待本人确认验收',
  'ready-to-deploy': '已验收，按部署方案等待下一确认点',
  'ready-to-smoke': '已部署，等待本人确认冒烟',
  'smoke-passed': '冒烟已通过，等待本人确认归档',
};
function context(s) {
  return 'OpenLogos 模块 ' + s.module + '，提案 ' + (s.slug || '无') + '，阶段 ' + s.step + '。' + hints[s.step];
}

function checkFile(s, rel) {
  const folded = rel.toLowerCase();
  requirePolicy(!/(^|\/)(\.gitignore|\.git|\.gitattributes)(\/|$)/.test(folded)
    && folded !== configName && folded !== 'logos/environments.yaml'
    && !/^logos\/\.openlogos/.test(folded) && !/^(\.agents|\.pi)(\/|$)/.test(folded), manual);
  if (folded.startsWith('logos/changes/')) {
    requirePolicy(s.prefix && rel.startsWith(s.prefix), '不能写入其他提案或已归档提案');
    const local = rel.slice(s.prefix.length);
    const plan = ['writing', 'ready-to-delta'].includes(s.step);
    if (plan && (/^(proposal\.md|tasks\.md|design-system\.json)$/.test(local)
      || /^deltas\/prd\/2-product-design\/2-page-design\/[^/]+\.html$/.test(local))) return;
    if (s.step === 'delta-writing' && (local.startsWith('deltas/') || local === 'tasks.md')) return;
    if (s.step === 'coding' && local === 'tasks.md') return;
    throw new Refusal('当前阶段不能修改该提案文件。' + hints[s.step]);
  }
  requirePolicy(!s.targets?.some(t => t.path.normalize().toLowerCase() === folded.normalize()), '合并主文档受保护，请走本提案增量合并');
  const git = engine.gitContext(root);
  const protection = git && engine.protectVerdict(engine.makeProtectCtx(git), rel);
  requirePolicy(!protection?.protected || ![2, 3, 4].includes(protection.step), manual);
  if (!s.launched && !s.slug) return;
  if (engine.mlgInitialOwned(s.model, rel)) return;
  if (!s.slug) {
    if (git ? !protection.protected : engine.WHITELIST_PREFIXES.some(p => rel.startsWith(p))
        || engine.loadExempt(root).entries.some(e => engine.exemptMatches(e, rel))) return;
    throw new Refusal(hints.launched);
  }
  requirePolicy(s.step === 'coding', hints[s.step]);
  const owner = engine.mlgOwnership(s.model, rel);
  requirePolicy(!owner.modules.length || owner.modules.includes(s.module), '超出活动模块范围');
  const roots = s.config.sourceRoots ?? { src: ['src'], test: ['test'] };
  valid(Array.isArray(roots.src) && Array.isArray(roots.test));
  const allowed = [...roots.src, ...roots.test].some(r => text(r) && under(rel, r.replace(/^\.\//, '').replace(/\/+$/, '')));
  requirePolicy(allowed || rel === 'logos/resources/verify/test-results.jsonl', '超出当前提案实现和测试范围');
}

// 只接受能够逐段证明为只读或能枚举全部写入目标的命令。不能根据第一段提前允许。
function command(s, cwd, cmd) {
  const { segments, violations } = engine.parseShell(cmd);
  requirePolicy(segments.length && !violations.some(x => ['<<', '(', ')', '$(', '&'].includes(x)),
    '命令含不明确的复合或嵌套操作。' + manual);
  let gate;
  for (const [i, part] of segments.entries()) {
    const { words, redirects } = part;
    requirePolicy(!part.nested && words.length && words.every(w => !w.dynamic && !w.tilde && !w.glob), manual);
    const [name, ...args] = words.map(w => w.text);
    for (const r of redirects) {
      const w = r.target;
      requirePolicy(w && !w.dynamic && !w.glob && !w.tilde && ['>', '>>', '&>', '&>>', '<'].includes(r.op), manual);
      if (r.out) checkFile(s, target(cwd, w.text));
    }
    if (name === 'cd') {
      requirePolicy(args.length === 1 && !args[0].startsWith('-') && !redirects.length
        && (i === 0 || part.sep === '&&') && segments[i + 1]?.sep === '&&', manual);
      cwd = target(cwd, args[0], true);
      continue;
    }
    if (['touch', 'tee'].includes(name)) {
      requirePolicy(args.length > 0, manual);
      for (const arg of args) {
        if (name === 'tee' && arg === '-a') continue;
        requirePolicy(!arg.startsWith('-'), manual);
        checkFile(s, target(cwd, arg));
      }
      continue;
    }
    if (name === 'openlogos' || name === 'git') {
      const [action, sub] = args;
      if (name === 'openlogos' && (['ignore', 'exempt', 'layered'].includes(action))) {
        requirePolicy(sub === (action === 'layered' ? 'status' : 'list') && !redirects.length
          && (args.length === 2 || (args.length === 4 && args[2] === '--format' && args[3] === 'json')), manual);
        continue;
      }
      if (name === 'openlogos' && ['status', 'next', 'change-lint'].includes(action) &&
          (args.length === 1 || (args.length === 3 && sub === '--format' && args[2] === 'json'))) continue;
      if (name === 'git' && ['status', 'diff', 'log', 'ls-files', 'show'].includes(action)
          && args.slice(1).every(a => !a.startsWith('-') || ['--short','--stat','--name-only','--oneline','--cached','--'].includes(a))) continue;
      requirePolicy(cwd === root && segments.length === 1 && !redirects.length && !args.some(a => /^--force-promote/.test(a)), manual);
      if (name === 'openlogos' && action === 'change' && !s.slug && args.length === 2 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(sub)) continue;
      requirePolicy(name === 'git' ? action === 'push' : ['merge', 'verify', 'deploy', 'smoke', 'archive'].includes(action), manual);
      requirePolicy(!['merge', 'archive'].includes(action) || (sub && sub === s.slug), '命令未指向当前活动提案');
      gate = action;
      continue;
    }
    requirePolicy(/^[a-z]+$/.test(name) && name !== 'env' && engine.readOnlyCall(name), '无法确认命令为只读或确定写入目标。' + manual);
  }
  return gate ? { confirm: gate } : {};
}

function field(obj, names) {
  const values = names.filter(k => Object.hasOwn(obj, k)).map(k => obj[k]);
  valid(values.length && values.every(text));
  requirePolicy(values.every(v => v === values[0]), '工具参数中的同义字段冲突');
  return values[0];
}

function decide(input) {
  valid(record(input) && ['antigravity', 'pi'].includes(input.host) && text(input.session));
  const cwd = rootOf(input.cwd);
  const antigravity = input.host === 'antigravity';
  if (antigravity) {
    valid(Array.isArray(input.workspaces) && input.workspaces.length === 1);
    const workspace = rootOf(input.workspaces[0]);
    const relative = path.relative(workspace, cwd);
    requirePolicy(relative !== '..' && !relative.startsWith('..' + path.sep), '工作区与命令目录不一致');
  }
  const s = state(input.host);
  if (input.start === true) return { context: context(s) };
  const { tool, args, id } = input;
  valid(text(id) && text(tool) && record(args));
  const files = antigravity ? ['write_file', 'edit_file', 'read_file'] : ['write', 'edit', 'read'];
  if (files.includes(tool)) {
    const aliases = ['path', 'Path', 'file_path', 'TargetFile'];
    if (!antigravity) valid(text(args.path));
    requirePolicy(!['paths', 'files', 'targets', 'operations', 'cwd', 'Cwd', 'command', 'CommandLine', 'filePath', 'targetFile'].some(k => k in args)
      && !args.edits?.some?.(edit => record(edit) && aliases.some(k => k in edit)), '不支持多义或批量文件参数');
    const name = field(args, aliases);
    if (tool !== files[2]) checkFile(s, target(cwd, name));
    return {};
  }
  if (tool === (antigravity ? 'run_command' : 'bash')) {
    if (!antigravity) valid(text(args.command) && !('cwd' in args) && !('Cwd' in args));
    const base = 'Cwd' in args || 'cwd' in args ? target(cwd, field(args, ['Cwd', 'cwd']), true) : cwd;
    return command(s, base, field(args, ['command', 'CommandLine']));
  }
  throw new Refusal('未知工具，无法确定写入范围');
}

function evaluate(input) {
  try {
    return { ok: true, ...decide(input) };
  } catch (error) {
    return error instanceof Refusal
      ? { ok: false, reason: error.message }
      : { ok: false, fault: true, reason: '守卫故障：无法校验事件、依赖或项目状态' };
  }
}

module.exports = { evaluate };
if (require.main === module) process.stdout.write(JSON.stringify(evaluate(JSON.parse(fs.readFileSync(0, 'utf8')))));
