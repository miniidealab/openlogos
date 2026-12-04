#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const WRITE_TOOLS = new Set([
  'Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Bash',
  'write_to_file', 'replace_in_file', 'execute_command',
]);
const READ_TOOLS = new Set(['Read', 'Glob', 'Grep', 'WebFetch', 'WebSearch', 'Task', 'TodoRead']);
const SAFE_BASH = /^(?:pwd|ls(?:\s|$)|cat\s|sed\s|rg\s|git\s+(?:status|log|diff|show|branch|rev-parse|ls-files)(?:\s|$)|openlogos\s+(?:status|next|flow)(?:\s|$))/;

class HookInputError extends Error {}

// >>> openlogos module-ownership v1（module-lifecycle-guard；spec/pretooluse-guard.md「按文件归属的模块生命周期判定」）
// 本段在事后检查引擎（plugin/bin/）与 Cursor、Qoder、WorkBuddy、ZCode 的 hook 运行时中逐字节相同（UT-S09-468 校验），
// 只依赖本文件顶部的 fs / path；plugin/bin/guard-check 以纯 bash 实现同一规则，共用测试向量
// plugin/test-vectors/guard-module-lifecycle.json。
const MLG_WHITELIST = [
  'logos/changes/', 'logos/.openlogos-guard', 'logos/logos-project.yaml', '.claude/', '.opencode/', '.codex-plugin/',
  '.cursor/', 'logos/skills/', 'logos/spec/', 'README', 'CLAUDE.md', 'AGENTS.md', 'opencode.json', '.openlogos',
];
const MLG_BUILTIN_EXEMPT = ['logos/resources/reference/', 'logos/resources/verify/baseline-seed-runs/*/staging/', 'logos/environments.yaml'];
const MLG_WALK_LIMIT = 5000;

function mlgTrim(s) {
  return s.replace(/^\s+/, '').replace(/\s+$/, '');
}

/**
 * YAML 子集标量：双引号（只支持 \" 与 \\ 两种转义）、单引号（不含 '' 转义）、无引号（` #` 起为注释）。
 * 返回 null 表示不可解析（code-r1 F1：锚点 / 别名 / 标签 / 块标量 / 其它转义等无法可靠解释的写法一律保守不解析）。
 * 无引号且按 YAML 1.2 core schema 解析为非字符串（数字、布尔、null）时返回 MLG_NON_STRING。
 */
const MLG_NON_STRING = Symbol('mlg-non-string');
const MLG_CORE_NON_STRING = /^(?:~|null|Null|NULL|true|True|TRUE|false|False|FALSE|[-+]?[0-9]+|0o[0-7]+|0x[0-9a-fA-F]+|[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)(?:[eE][-+]?[0-9]+)?|[-+]?\.(?:inf|Inf|INF)|\.(?:nan|NaN|NAN))$/;
function mlgScalar(raw) {
  const t = mlgTrim(raw);
  if (t === '') return '';
  if (t[0] === '"' || t[0] === "'") {
    const q = t[0];
    let v = '';
    let j = 1;
    for (; j < t.length; j++) {
      const c = t[j];
      if (c === q) break;
      if (q === '"' && c === '\\') {
        const n = t[j + 1];
        if (n !== '"' && n !== '\\') return null;
        v += n;
        j += 1;
        continue;
      }
      v += c;
    }
    if (j >= t.length) return null;
    const rest = mlgTrim(t.slice(j + 1));
    if (rest !== '' && rest[0] !== '#') return null;
    return v;
  }
  if (t[0] === '#') return '';
  if ('|>*&!{}[]%@`,?:-'.includes(t[0]) && !(t[0] === '-' && /^-[^\s]/.test(t))) return null;
  const k = t.indexOf(' #');
  const v = mlgTrim(k >= 0 ? t.slice(0, k) : t);
  return MLG_CORE_NON_STRING.test(v) ? MLG_NON_STRING : v;
}

/** 流式序列 `[a, "b", 'c']`（不支持嵌套）。返回 null 表示不可解析。 */
function mlgFlow(raw) {
  const t = mlgTrim(raw);
  if (t[0] !== '[') return null;
  const pieces = [];
  let cur = '';
  let q = '';
  let end = -1;
  for (let i = 1; i < t.length; i++) {
    const c = t[i];
    if (q === '') {
      if (c === '"' || c === "'") q = c;
      else if (c === ',') { pieces.push(cur); cur = ''; continue; }
      else if (c === ']') { pieces.push(cur); end = i; break; }
    } else if (q === '"' && c === '\\') { cur += c + (t[i + 1] || ''); i += 1; continue; } else if (c === q) q = '';
    cur += c;
  }
  if (end < 0) return null;
  const rest = mlgTrim(t.slice(end + 1));
  if (rest !== '' && rest[0] !== '#') return null;
  const out = [];
  for (const p of pieces) {
    if (mlgTrim(p) === '') continue;
    const v = mlgScalar(p);
    if (v === null) return null;
    if (v !== MLG_NON_STRING) out.push(v);
  }
  return out;
}

/**
 * logos-project.yaml 子集解析：只取 modules[].id / lifecycle / paths 与 scenarios[].id / module。
 * 不可解析（含 modules 缺失或不是序列）返回 null——调用方不做按文件判定。
 */
function mlgParseProject(text) {
  const model = { modules: [], scenarios: [] };
  let section = null;
  let item = null;
  let dashIndent = -1;
  let inPaths = false;
  let skipIndent = -1;
  let sawModules = false;
  const applyKV = (body, indent) => {
    const m = /^([A-Za-z_][A-Za-z0-9_-]*)\s*:(.*)$/.exec(body);
    if (!m) return false;
    const key = m[1];
    const rawv = m[2];
    inPaths = false;
    if (section === 'modules' && key === 'paths') {
      const v = mlgTrim(rawv);
      if (v === '' || v[0] === '#') { item.paths = []; inPaths = true; return true; }
      if (v[0] === '[') {
        const list = mlgFlow(v);
        if (list === null) return false;
        item.paths = list;
        return true;
      }
      return false;
    }
    if ((section === 'modules' && (key === 'id' || key === 'lifecycle')) || (section === 'scenarios' && (key === 'id' || key === 'module'))) {
      const v = mlgScalar(rawv);
      if (v === null) return false;
      item[key] = v === MLG_NON_STRING ? '' : v;
      return true;
    }
    if (/^[|>]/.test(mlgTrim(rawv))) skipIndent = indent;
    return true;
  };
  for (const raw0 of String(text).split('\n')) {
    const raw = raw0.endsWith('\r') ? raw0.slice(0, -1) : raw0;
    if (/^\s*(#|$)/.test(raw)) continue;
    if (raw.includes('\t')) {
      if (section) return null;
      continue;
    }
    const top = /^([A-Za-z_][A-Za-z0-9_-]*)\s*:(.*)$/.exec(raw);
    if (top) {
      section = top[1] === 'modules' ? 'modules' : top[1] === 'scenarios' ? 'scenarios' : null;
      item = null;
      dashIndent = -1;
      inPaths = false;
      skipIndent = -1;
      if (section === 'modules') sawModules = true;
      if (section) {
        const v = mlgTrim(top[2]);
        if (v !== '' && v[0] !== '#' && v !== '[]') return null;
      }
      continue;
    }
    if (!section) continue;
    const body = raw.replace(/^ +/, '');
    const indent = raw.length - body.length;
    if (skipIndent >= 0) {
      if (indent > skipIndent) continue;
      skipIndent = -1;
    }
    const dash = /^-(?:\s+(.*))?$/.exec(body);
    if (dash) {
      const rest = dash[1] === undefined ? '' : dash[1];
      if (inPaths && indent > dashIndent) {
        const v = mlgScalar(rest);
        if (v === null) return null;
        if (v !== MLG_NON_STRING) item.paths.push(v);
        continue;
      }
      if (dashIndent < 0 || indent === dashIndent) {
        dashIndent = indent;
        inPaths = false;
        item = section === 'modules' ? { id: '', lifecycle: '', paths: [] } : { id: '', module: '' };
        (section === 'modules' ? model.modules : model.scenarios).push(item);
        if (mlgTrim(rest) === '') continue;
        if (!applyKV(rest, indent)) return null;
        continue;
      }
      if (indent > dashIndent) continue;
      return null;
    }
    if (!item || indent <= dashIndent) return null;
    if (!applyKV(body, indent)) return null;
  }
  return sawModules ? model : null;
}

/** guard.exempt：缺省 → 内置默认；显式数组按原样（非字符串条目跳过）；损坏 → []。 */
function mlgLoadExempt(root) {
  let d;
  try {
    d = JSON.parse(fs.readFileSync(path.join(root, 'logos', 'logos.config.json'), 'utf-8'));
  } catch (e) {
    return e && e.code === 'ENOENT' ? MLG_BUILTIN_EXEMPT.slice() : [];
  }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return [];
  if (!Object.prototype.hasOwnProperty.call(d, 'guard')) return MLG_BUILTIN_EXEMPT.slice();
  const g = d.guard;
  if (!g || typeof g !== 'object' || Array.isArray(g)) return [];
  if (!Object.prototype.hasOwnProperty.call(g, 'exempt')) return MLG_BUILTIN_EXEMPT.slice();
  if (!Array.isArray(g.exempt)) return [];
  return g.exempt.filter(e => typeof e === 'string' && e !== '');
}

/** exempt 条目完整段匹配：以 / 结尾匹配目录本身及后代；* 恰好匹配一个满足标识符约束的段。 */
function mlgExemptHit(e, rel) {
  if (`/${rel}/`.includes('//') || `/${rel}/`.includes('/./') || `/${rel}/`.includes('/../')) return false;
  const isDir = e.endsWith('/');
  const es = (isDir ? e.slice(0, -1) : e).split('/');
  const rs = rel.split('/');
  if (isDir ? rs.length < es.length : rs.length !== es.length) return false;
  for (let i = 0; i < es.length; i++) {
    if (es[i] === '*') {
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(rs[i]) || rs[i].includes('..')) return false;
    } else if (es[i] !== rs[i]) return false;
  }
  return true;
}

/** `paths` 条目合法性与 glob 语义均同 cli/src/lib/verify-scope.ts（isValidModulePath / globToRegExp）。 */
function mlgValidPath(entry) {
  if (typeof entry !== 'string' || mlgTrim(entry) === '') return false;
  if (entry.startsWith('/')) return false;
  return !entry.split('/').some(seg => seg === '..');
}

function mlgGlobRe(glob) {
  let out = '';
  for (let i = 0; i < glob.length; i += 1) {
    const ch = glob[i];
    if (ch === '*') {
      if (glob[i + 1] === '*') {
        const prevSlash = i === 0 || glob[i - 1] === '/';
        const nextSlash = glob[i + 2] === '/';
        if (prevSlash && nextSlash) { out += '(?:.*/)?'; i += 2; continue; }
        out += '.*'; i += 1; continue;
      }
      out += '[^/]*';
    } else if (ch === '?') {
      out += '[^/]';
    } else {
      out += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`^${out}$`);
}

/** 读取项目的归属上下文；yaml 缺失或不可解析返回 null（不做按文件判定）。 */
function mlgLoadModel(root) {
  let text;
  try { text = fs.readFileSync(path.join(root, 'logos', 'logos-project.yaml'), 'utf-8'); } catch { return null; }
  const model = mlgParseProject(text);
  if (!model) return null;
  return mlgContext(root, model, mlgLoadExempt(root));
}

function mlgContext(root, model, exempt) {
  const res = new Map();
  for (const m of model.modules) {
    if (!m.id || res.has(m.id)) continue;
    res.set(m.id, (m.paths || []).filter(mlgValidPath).map(mlgGlobRe));
  }
  return { root, model, exempt, res, hasInitial: model.modules.some(m => m.lifecycle === 'initial') };
}

/**
 * 归属判定（spec「归属判定」1～6 步）：返回 { verdict, step, modules }，
 * verdict ∈ initial | launched | unattributed | cross | not-applicable。
 */
function mlgOwnership(ctx, rel) {
  const NA = step => ({ verdict: 'not-applicable', step, modules: [] });
  if (!ctx || !ctx.model) return NA(0);
  if (typeof rel !== 'string' || rel === '' || rel === '.' || rel === '..' || rel.startsWith('../') || rel.startsWith('/')) return NA(0);
  const segs = rel.split('/');
  const base = segs[segs.length - 1];
  if (rel === 'logos/.openlogos-runtime' || rel.startsWith('logos/.openlogos-runtime/')) return NA(1);
  if (base === '.gitignore' || segs.includes('.git')) return NA(1);
  if (MLG_WHITELIST.some(p => rel.startsWith(p))) return NA(2);
  if (rel === 'logos/environments.yaml') return NA(2);
  if (rel === 'logos/resources/verify' || rel.startsWith('logos/resources/verify/')) return NA(2);
  if (ctx.exempt.some(e => mlgExemptHit(e, rel))) return NA(2);
  if (rel === 'logos/logos.config.json') return NA(3);
  const mods = ctx.model.modules;
  const ids = [];
  for (const m of mods) if (m.id && !ids.includes(m.id)) ids.push(m.id);
  let hit = null;
  let step = 0;
  if (rel.startsWith('logos/resources/')) {
    let best = '';
    for (const id of ids) if (base.startsWith(`${id}-`) && id.length > best.length) best = id;
    if (best) { hit = [best]; step = 4; }
  }
  if (!hit && rel.startsWith('logos/resources/api/')) {
    const m = /^(S[0-9]+)-.*\.ya?ml$/.exec(base);
    const sc = m ? ctx.model.scenarios.find(s => s.id === m[1]) : null;
    if (sc) {
      const mod = sc.module || 'core';
      if (ids.includes(mod)) { hit = [mod]; step = 5; }
    }
  }
  if (!hit) {
    hit = [];
    step = 6;
    for (const id of ids) if (ctx.res.get(id).some(re => re.test(rel))) hit.push(id);
  }
  if (hit.length === 0) return { verdict: 'unattributed', step, modules: [] };
  const lc = id => (mods.find(m => m.id === id) || {}).lifecycle;
  const initial = hit.filter(id => lc(id) === 'initial').length;
  const verdict = initial === hit.length ? 'initial' : initial === 0 ? 'launched' : 'cross';
  return { verdict, step, modules: hit };
}

/** 目录下现存文件（含符号链接，按路径判定）；超过上限或遍历出错返回 null。 */
function mlgWalk(root, rel) {
  const out = [];
  const walk = (r) => {
    for (const name of fs.readdirSync(path.join(root, r))) {
      const child = `${r}/${name}`;
      const st = fs.lstatSync(path.join(root, child));
      if (st.isDirectory()) walk(child);
      else out.push(child);
      if (out.length > MLG_WALK_LIMIT) throw new Error('limit');
    }
  };
  try { walk(rel); } catch { return null; }
  return out;
}

/**
 * 写入目标是否「仅归属 initial 模块」（initial_owned）。目录目标：目录本身与后代都不是不可豁免项，
 * 且枚举出的每个受保护后代都 initial_owned；opts.enumerate(rel) 给出候选（缺省为遍历现存文件），
 * opts.isProtected(rel) 给出受保护判定（缺省全部视为受保护），opts.nonExemptable(rel) 以完整上下文识别不可豁免项
 * （如 core.excludesFile，code-r1 F2）；枚举失败不豁免。符号链接分量一律不豁免。
 */
function mlgInitialOwned(ctx, rel, opts = {}) {
  if (!ctx || !ctx.hasInitial) return false;
  const own = mlgOwnership(ctx, rel);
  if (own.verdict === 'not-applicable' && own.step <= 1) return false;
  let walk = ctx.root;
  let st = null;
  for (const seg of rel.split('/')) {
    walk = path.join(walk, seg);
    try { st = fs.lstatSync(walk); } catch { st = null; break; }
    if (st.isSymbolicLink()) return false;
  }
  if (st && st.isDirectory()) {
    const list = opts.enumerate ? opts.enumerate(rel) : mlgWalk(ctx.root, rel);
    if (list === null) return false;
    if (list.length === 0) return own.verdict === 'initial';
    for (const f of list) {
      if (mlgOwnership(ctx, f).verdict === 'not-applicable' && mlgOwnership(ctx, f).step <= 1) return false;
      if (opts.nonExemptable && opts.nonExemptable(f)) return false;
      if (opts.isProtected && !opts.isProtected(f)) continue;
      if (mlgOwnership(ctx, f).verdict !== 'initial') return false;
    }
    return true;
  }
  return own.verdict === 'initial';
}
// <<< openlogos module-ownership v1

function sameValue(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function alias(record, camel, snake) {
  const hasCamel = Object.prototype.hasOwnProperty.call(record, camel);
  const hasSnake = Object.prototype.hasOwnProperty.call(record, snake);
  if (hasCamel && hasSnake && !sameValue(record[camel], record[snake])) {
    throw new HookInputError(`字段别名冲突：${camel}/${snake}`);
  }
  return hasCamel ? record[camel] : record[snake];
}

function normalizeHookEvent(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new HookInputError('Hook 输入必须是 JSON 对象');
  }
  const event = {
    sessionId: alias(input, 'sessionId', 'session_id'),
    transcriptPath: alias(input, 'transcriptPath', 'transcript_path'),
    hookEventName: alias(input, 'hookEventName', 'hook_event_name'),
    toolName: alias(input, 'toolName', 'tool_name'),
    toolInput: alias(input, 'toolInput', 'tool_input'),
    toolUseId: alias(input, 'toolUseId', 'tool_use_id'),
    source: input.source,
    cwd: input.cwd,
  };
  if (event.toolInput !== undefined && (!event.toolInput || typeof event.toolInput !== 'object' || Array.isArray(event.toolInput))) {
    throw new HookInputError('toolInput/tool_input 必须是对象');
  }
  if (event.toolName !== undefined && typeof event.toolName !== 'string') {
    throw new HookInputError('toolName/tool_name 必须是字符串');
  }
  if (event.cwd !== undefined && typeof event.cwd !== 'string') {
    throw new HookInputError('cwd 必须是字符串');
  }
  return event;
}

function findProjectRoot(start) {
  let current = path.resolve(start || process.cwd());
  for (;;) {
    if (fs.existsSync(path.join(current, 'logos', 'logos.config.json'))) return current;
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function isLaunched(root) {
  const projectFile = path.join(root, 'logos', 'logos-project.yaml');
  if (!fs.existsSync(projectFile)) return false;
  return /\blifecycle\s*:\s*[\"']?launched\b/.test(fs.readFileSync(projectFile, 'utf8'));
}

function codeTasks(content, section) {
  let active = false;
  const items = [];
  for (const line of content.replace(/\r\n/g, '\n').split('\n')) {
    const heading = /^## \[([a-z][a-z0-9-]*)\]/i.exec(line);
    if (heading) {
      active = heading[1].toLowerCase() === section;
      continue;
    }
    if (!active) continue;
    const item = /^- \[([ x])\]\s+(.+)$/i.exec(line);
    if (item) items.push({ checked: item[1].toLowerCase() === 'x', text: item[2] });
  }
  return items;
}

function deriveProposalStep(proposalDir) {
  if (fs.existsSync(path.join(proposalDir, 'SMOKE_PASS'))) return 'smoke-passed';
  if (fs.existsSync(path.join(proposalDir, 'DEPLOY_DONE'))) return 'ready-to-smoke';
  if (fs.existsSync(path.join(proposalDir, 'VERIFY_PASS'))) return 'ready-to-deploy';
  if (fs.existsSync(path.join(proposalDir, 'SPEC_MERGED'))) {
    const tasks = fs.readFileSync(path.join(proposalDir, 'tasks.md'), 'utf8');
    return codeTasks(tasks, 'code').every(item => item.checked) ? 'ready-to-verify' : 'coding';
  }
  const tasksFile = path.join(proposalDir, 'tasks.md');
  const tasks = fs.existsSync(tasksFile) ? fs.readFileSync(tasksFile, 'utf8') : '';
  const deltas = codeTasks(tasks, 'delta');
  if (fs.existsSync(path.join(proposalDir, 'PLAN_APPROVED'))) {
    return deltas.length > 0 && deltas.every(item => item.checked) ? 'ready-to-merge' : 'delta-writing';
  }
  return fs.existsSync(path.join(proposalDir, 'proposal.md')) && fs.existsSync(tasksFile)
    ? 'ready-to-delta'
    : 'writing';
}

function readSessionState(root) {
  const launched = isLaunched(root);
  const guardFile = path.join(root, 'logos', '.openlogos-guard');
  if (!fs.existsSync(guardFile)) {
    return { lifecycle: launched ? 'launched' : 'initial', slug: null, proposalStep: null, proposalDir: null };
  }
  const guard = readJson(guardFile);
  const slug = guard.activeChange;
  if (typeof slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new HookInputError('guard.activeChange 非法');
  }
  const proposalDir = path.join(root, 'logos', 'changes', slug);
  return {
    lifecycle: launched ? 'launched' : 'initial',
    slug,
    proposalStep: deriveProposalStep(proposalDir),
    proposalDir,
  };
}

function sessionContext(root) {
  const state = readSessionState(root);
  const scope = state.slug
    ? `仅限活跃提案 ${state.slug} 与当前阶段允许的文件范围`
    : '无活跃提案，不允许修改源码';
  const nextGate = {
    writing: '完成提案后等待 plan-exit 确认',
    'ready-to-delta': '等待 plan-exit 确认',
    'delta-writing': '完成 delta 后等待 openlogos merge 人类确认',
    'ready-to-merge': '等待 openlogos merge 人类确认',
    coding: '完成代码与测试后等待 openlogos verify 人类确认',
    'ready-to-verify': '等待 openlogos verify 人类确认',
  }[state.proposalStep] || '创建变更提案后再修改源码';
  return [
    `OpenLogos lifecycle: ${state.lifecycle}`,
    `active change: ${state.slug || 'none'}`,
    `proposal_step: ${state.proposalStep || 'none'}`,
    `允许范围：${scope}`,
    '禁止动作：未经明确授权不得 merge、verify、deploy、smoke、archive 或 git push',
    `下一确认点：${nextGate}`,
  ].join('\n');
}

function resolveCandidate(root, rawPath) {
  if (typeof rawPath !== 'string' || rawPath.trim() === '' || rawPath.includes('\0')) {
    throw new HookInputError('写入目标路径缺失或非法');
  }
  if (path.isAbsolute(rawPath) || rawPath.replace(/\\/g, '/').split('/').includes('..')) {
    throw new HookInputError('写入目标必须是项目根相对路径且不得包含 ..');
  }
  const absolute = path.resolve(root, rawPath);
  let ancestor = absolute;
  const tail = [];
  while (!fs.existsSync(ancestor)) {
    const parent = path.dirname(ancestor);
    if (parent === ancestor) break;
    tail.unshift(path.basename(ancestor));
    ancestor = parent;
  }
  const realAncestor = fs.realpathSync(ancestor);
  const resolved = path.join(realAncestor, ...tail);
  const realRoot = fs.realpathSync(root);
  const relative = path.relative(realRoot, resolved);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new HookInputError('写入目标越出项目根目录');
  }
  return relative.split(path.sep).join('/');
}

function targetFromEvent(event) {
  const input = event.toolInput || {};
  if (event.toolName === 'Bash' || event.toolName === 'execute_command') {
    const command = input.command ?? input.cmd;
    if (typeof command !== 'string' || /[;&|><`$()\n\r]/.test(command) || !SAFE_BASH.test(command.trim())) return null;
    return { safeBash: true };
  }
  const raw = input.filePath ?? input.file_path ?? input.path ?? input.notebook_path;
  return { path: raw };
}

// ── 合并目标判定（merged-target-protection，spec/pretooluse-guard.md「合并目标判定」，功能规格 §2.123.8）──
// 活跃提案存在 SPEC_MERGED 且未归档时，merge_baseline.targets[].path 列出的合并目标只能经增量合并改动。
// delta 路径按 delta 类别表（cli/src/lib/delta-classify.ts DELTA_TO_RESOURCE）反向映射：最长资源根前缀换成
// logos/changes/<slug>/deltas/<类别>。本段在 guard-check 与各 JS 宿主运行时同口径（共用测试向量）。
const MT_DELTA_CATEGORIES = [
  ['prd', 'logos/resources/prd'], ['api', 'logos/resources/api'], ['database', 'logos/resources/database'],
  ['scenario', 'logos/resources/scenario'], ['test', 'logos/resources/test'], ['decisions', 'logos/resources/decisions'],
  ['knowledge', 'logos/resources/knowledge'], ['spec', 'spec'], ['skills', 'skills'],
];
function mtFold(p) {
  return process.platform === 'darwin' || process.platform === 'win32' ? String(p).toLowerCase() : String(p);
}
function mtLocaleEn(root) {
  try { return JSON.parse(fs.readFileSync(path.join(root, 'logos', 'logos.config.json'), 'utf8')).locale === 'en'; } catch { return false; }
}
/** 合并目标清单；SPEC_MERGED 缺失、不可解析或没有 merge_baseline.targets 数组时为 null（本规则不生效）。 */
function mtTargets(root, slug) {
  if (typeof slug !== 'string' || !slug) return null;
  let record;
  try { record = JSON.parse(fs.readFileSync(path.join(root, 'logos', 'changes', slug, 'SPEC_MERGED'), 'utf8')); } catch { return null; }
  const targets = record && typeof record === 'object' && record.merge_baseline && record.merge_baseline.targets;
  if (!Array.isArray(targets)) return null;
  return targets.filter(t => t && typeof t.path === 'string' && typeof t.after_sha256 === 'string');
}
/** 项目根相对路径（按 path.resolve 消解 . 与 ..）；越出项目根返回 null。 */
function mtRelative(root, raw) {
  if (typeof raw !== 'string' || raw.trim() === '' || raw.includes('\0')) return null;
  const rel = path.relative(path.resolve(root), path.resolve(root, raw));
  if (!rel || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) return null;
  return rel.split(path.sep).join('/');
}
/**
 * 解析符号链接后的项目根相对路径（评审 code-r1 F4）：最深已存在祖先取 realpath，其后的段原样拼回；
 * 越出项目根或无法解析时返回 null（越界写入仍由各宿主既有规则处理）。
 */
function mtRealRelative(root, raw) {
  if (typeof raw !== 'string' || raw.trim() === '' || raw.includes('\0')) return null;
  try {
    let ancestor = path.resolve(root, raw);
    const tail = [];
    while (!fs.existsSync(ancestor)) {
      const parent = path.dirname(ancestor);
      if (parent === ancestor) return null;
      tail.unshift(path.basename(ancestor));
      ancestor = parent;
    }
    const realRoot = fs.realpathSync(root);
    const rel = path.relative(realRoot, path.join(fs.realpathSync(ancestor), ...tail));
    if (!rel || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) return null;
    return rel.split(path.sep).join('/');
  } catch {
    return null;
  }
}
/** 写入目标对应的合并目标：词法路径或解析符号链接后的路径与清单成员（同样解析后）相同即命中。 */
function mtFindTarget(root, targets, raw) {
  const candidates = [mtRelative(root, raw), mtRealRelative(root, raw)].filter(Boolean).map(mtFold);
  if (candidates.length === 0) return null;
  return targets.find((t) => {
    const forms = [t.path, mtRealRelative(root, t.path)].filter(Boolean).map(mtFold);
    return forms.some(f => candidates.includes(f));
  }) || null;
}
function mtDeltaPath(slug, target, en) {
  let best = null;
  for (const [category, resource] of MT_DELTA_CATEGORIES) {
    if (target.startsWith(`${resource}/`) && (!best || resource.length > best[1].length)) best = [category, resource];
  }
  if (!best) return en ? `the matching delta under logos/changes/${slug}/deltas/` : `logos/changes/${slug}/deltas/ 下对应的 delta`;
  return `logos/changes/${slug}/deltas/${best[0]}/${target.slice(best[1].length + 1)}`;
}
/** 写入目标命中合并目标时返回拒绝原因（zh / en 按项目 locale），否则 null。 */
function mtDenyReason(root, slug, rawPath) {
  const targets = mtTargets(root, slug);
  if (!targets) return null;
  const hit = mtFindTarget(root, targets, rawPath);
  if (!hit) return null;
  const en = mtLocaleEn(root);
  const delta = mtDeltaPath(slug, hit.path, en);
  return en
    ? `This file is a merged spec target of the current proposal: ${hit.path}. After merge, edit ${delta} and let the incremental merge (openlogos merge ${slug}) write it; do not edit the main document directly.`
    : `该文件是本提案已合并的规格目标：${hit.path}。合并之后请改 ${delta}，由增量合并（openlogos merge ${slug}）落盘；不要直接修改主文档。`;
}
/** 当前字节与 after_sha256 不符的合并目标（升序）；规则不生效时为 []。 */
function mtDrifted(root, slug, only) {
  const targets = mtTargets(root, slug);
  if (!targets) return [];
  const out = [];
  for (const t of targets) {
    if (only && mtFold(t.path) !== mtFold(only)) continue;
    let sha = null;
    try { sha = require('crypto').createHash('sha256').update(fs.readFileSync(path.join(root, ...t.path.split('/')))).digest('hex'); } catch { sha = null; }
    if (sha !== t.after_sha256) out.push({ path: t.path, sha });
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}
function mtDriftReport(root, slug, paths) {
  return mtLocaleEn(root)
    ? `Merged spec targets were edited directly: ${paths.join(', ')}. Move the change into the matching deltas/ file and restore the main document, or run openlogos merge ${slug} --restore-drift to save a patch and rewrite from the delta.`
    : `合并目标已被直接修改：${paths.join('、')}。请把改动搬进对应的 deltas/ 文件并还原主文档，或在增量合并时用 openlogos merge ${slug} --restore-drift 先存补丁再按 delta 写回。`;
}
// ── 合并目标判定结束 ──

function deny(reason) {
  return { decision: 'deny', reason };
}

function allow(reason = '当前 OpenLogos 阶段允许此操作') {
  return { decision: 'allow', reason };
}

/** 目标仅归属 initial 模块（module-lifecycle-guard）：路径不可解析时不判定，交由既有规则。 */
function initialOwnedTarget(root, rawPath) {
  let relative;
  try { relative = resolveCandidate(root, rawPath); } catch { return false; }
  return mlgInitialOwned(mlgLoadModel(root), relative);
}

// smoke-manual-acceptance（spec/pretooluse-guard.md「已知覆盖限制」第 5 条例外）：本宿主不能保证可靠的原生审批，
// 人工验收记录命令在任何提前放行（initial 生命周期、安全命令、initial 模块归属）之前一律拒绝。
const ACCEPT_COMMAND_RE = /(^|[^A-Za-z0-9_.-])openlogos(\.(c?js|cmd|exe|ps1))?["']?\s+(?:-[^\s]*\s+)*accept(\s|$|["'])/i;
function manualAcceptDenial(event) {
  const input = (event && event.toolInput) || {};
  const cmd = typeof input.command === 'string' ? input.command : (typeof input.cmd === 'string' ? input.cmd : '');
  if (!cmd || !ACCEPT_COMMAND_RE.test(cmd)) return null;
  return deny('人工验收结果只能由人记录：' + 'openlogos accept 不能经 AI 执行（本宿主无法保证原生审批）。请在终端执行，或在 RunLogos 界面逐条记录；不要由 AI 代记。');
}

// layered-status-enable（功能规格 §2.113.8；spec/pretooluse-guard.md「分层验收开关命令受限」）：本宿主不能保证可靠的原生审批，
// 分层验收开关命令（openlogos layered enable / disable，任何形态）在任何提前放行之前一律拒绝；layered status 不在此列。
// 按 shell 命令段的词识别实际调用（评审 code-r1 F1）：引号与控制操作符（; & | ( ) < > 反引号、换行）都是词的边界，
// 因此受限调用无论在组合的首尾、分隔符两侧有没有空白都能识别。只看词序列，不区分是否在引号内：只会多拦。
function layeredSwitchInCommand(cmd) {
  const words = String(cmd).split(/[\s;&|()<>`"']+/).filter(Boolean);
  const skipOptions = (index) => {
    let i = index;
    while (i < words.length && words[i].startsWith('-')) i += words[i] === '--format' ? 2 : 1;
    return i;
  };
  for (let i = 0; i < words.length; i += 1) {
    if (!/(^|[\\/])openlogos(\.(c?js|cmd|exe|ps1))?$/i.test(words[i])) continue;
    const at = skipOptions(i + 1);
    if (words[at] !== 'layered') continue;
    const sub = words[skipOptions(at + 1)];
    if (sub === 'enable' || sub === 'disable') return true;
  }
  return false;
}
function layeredSwitchDenial(event) {
  const input = (event && event.toolInput) || {};
  const cmd = typeof input.command === 'string' ? input.command : (typeof input.cmd === 'string' ? input.cmd : '');
  if (!cmd || !layeredSwitchInCommand(cmd)) return null;
  return deny('分层验收开关须由用户确认后修改：' + '本宿主无法保证原生审批，openlogos layered enable / disable 不能经 AI 执行。请在终端执行。');
}

function decideGuard(root, event) {
  const acceptDenial = manualAcceptDenial(event);
  if (acceptDenial) return acceptDenial;
  const layeredDenial = layeredSwitchDenial(event);
  if (layeredDenial) return layeredDenial;
  if (READ_TOOLS.has(event.toolName)) return allow('已知只读工具');
  if (!WRITE_TOOLS.has(event.toolName)) return deny('未知或间接写工具无法证明只读，按 fail-closed 阻断');
  if (!isLaunched(root)) return allow('initial 生命周期不启用变更硬门禁');
  const target = targetFromEvent(event);
  if (target && target.safeBash) return allow('只读命令');
  if (event.toolName === 'Bash' || event.toolName === 'execute_command') return deny('无法可靠证明命令只读，按 fail-closed 阻断');
  if (initialOwnedTarget(root, target && target.path)) return allow('目标仅归属 initial 模块（按模块生命周期判定），无需变更提案');

  const state = readSessionState(root);
  if (!state.slug) return deny('launched 项目没有 guard；请先运行 openlogos change <slug>');
  // merged-target-protection：活跃提案已合并后，合并目标只经增量合并改动（先于路径解析，与 guard-check 同判 .. 路径）
  const mergedReason = mtDenyReason(root, state.slug, target && target.path);
  if (mergedReason) return deny(mergedReason);
  const relative = resolveCandidate(root, target && target.path);
  const proposalPrefix = `logos/changes/${state.slug}/`;
  const taskPath = `${proposalPrefix}tasks.md`;
  const proposalPath = `${proposalPrefix}proposal.md`;
  const deltaPrefix = `${proposalPrefix}deltas/`;

  if (relative.startsWith('logos/changes/') && !relative.startsWith(proposalPrefix)) {
    return deny('目标属于其他提案，超出当前 guard 范围');
  }
  if (state.proposalStep === 'writing' || state.proposalStep === 'ready-to-delta') {
    return relative === proposalPath || relative === taskPath
      ? allow()
      : deny('plan 阶段仅允许当前提案 proposal.md 与 tasks.md');
  }
  if (state.proposalStep === 'delta-writing') {
    return relative === taskPath || relative.startsWith(deltaPrefix)
      ? allow()
      : deny('delta-writing 仅允许当前提案 deltas/** 与 tasks.md');
  }
  if (state.proposalStep === 'ready-to-merge') {
    return deny('delta 已完成；请等待 openlogos merge 人类确认，不得继续写入');
  }
  return allow();
}

function sessionOutput(context) {
  return {
    hookSpecificOutput: {
      hookEventName: 'SessionStart',
      additionalContext: context,
    },
  };
}

function guardOutput(result) {
  const output = {
    continue: result.decision === 'allow',
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: result.decision,
    },
  };
  if (result.reason) output.hookSpecificOutput.permissionDecisionReason = result.reason;
  return output;
}

function protocolFailure(reason) {
  return guardOutput(deny(`OpenLogos Hook fail-closed：${reason}`));
}

function run(mode, raw, cwd) {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 1024 * 1024) {
    throw new HookInputError('Hook 输入为空或超过 1 MiB 限制');
  }
  const input = JSON.parse(raw);
  const event = normalizeHookEvent(input);
  const expectedEvent = mode === 'session' ? 'SessionStart' : 'PreToolUse';
  if (event.hookEventName !== expectedEvent) throw new HookInputError(`hook_event_name 必须为 ${expectedEvent}`);
  if (mode === 'guard' && (!event.toolName || !event.toolInput)) {
    throw new HookInputError('PreToolUse 缺少 tool_name/tool_input');
  }
  const root = findProjectRoot(event.cwd || cwd);
  if (!root) throw new HookInputError('未找到 logos/logos.config.json');
  return mode === 'session'
    ? { output: sessionOutput(sessionContext(root)), exitCode: 0 }
    : (() => {
        const result = decideGuard(root, event);
        return { output: guardOutput(result), exitCode: result.decision === 'deny' ? 2 : 0 };
      })();
}

async function main() {
  const mode = process.argv[2];
  if (mode !== 'session' && mode !== 'guard') {
    process.stdout.write(JSON.stringify(protocolFailure('入口参数必须是 session 或 guard')) + '\n');
    process.exitCode = 2;
    return;
  }
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  try {
    const result = run(mode, raw, process.cwd());
    process.stdout.write(JSON.stringify(result.output) + '\n');
    process.exitCode = result.exitCode;
  } catch (error) {
    const message = error instanceof Error ? error.message : '未知运行时错误';
    process.stderr.write(`OpenLogos WorkBuddy Hook: ${message}\n`);
    process.stdout.write(JSON.stringify(protocolFailure(message)) + '\n');
    process.exitCode = 2;
  }
}

module.exports = {
  mlgContext, mlgInitialOwned, mlgLoadModel, mlgOwnership, mlgParseProject,
  main,
  HookInputError,
  decideGuard,
  deriveProposalStep,
  findProjectRoot,
  guardOutput,
  normalizeHookEvent,
  readSessionState,
  resolveCandidate,
  run,
  sessionContext,
};

if (require.main === module) void main();
