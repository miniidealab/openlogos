#!/usr/bin/env node
'use strict';

// OpenLogos Cursor Hook Runtime — 部分强度门禁接线（capability honesty：OpenLogos 未接入 Cursor preToolUse，
// IDE 与 cursor-agent CLI 的文件编辑均只有 afterFileEdit 事后报告；spec/pretooluse-guard.md「Cursor hooks 部分强度
// 门禁适配合同」、spec/cursor-plugin.md §7/§8）。
// 模式：
//   session     — sessionStart：阶段上下文注入（输出不构成授权），并经事后检查引擎接管未关闭执行记录、注入待报告项
//   shell       — beforeShellExecution：保护范围变更受限命令 permission ask；git 判据生效时事前轻判（可确定的
//                 受保护目标 deny，其余 allow 并调用引擎 snapshot）；非 git 回落沿用既有 shell 判定
//   shell-after — afterShellExecution：调用引擎 check 对比执行前后的受保护内容（事后报告，observe-only）
//   edit        — afterFileEdit：越界编辑事后检测报告（不能阻断，如实声明）
// 事后检查引擎与 Claude Code 共用同一份字节：部署副本 .cursor/hooks/openlogos-guard-post.cjs（源 plugin/bin/guard-post-check.cjs）。
// fail-closed：shell 路径任何异常一律 deny；shell-after / edit 路径任何异常一律产出「无法安全判断」报告。

const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');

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

// 与 plugin/bin/guard-check 的 BASH_SAFE_PATTERNS 语义对齐（含 openlogos *、git push、只读命令族）。
const SHELL_SAFE_PATTERNS = [
  /^openlogos(\s|$)/,
  /^git (status|log|diff|show|branch|fetch|pull|stash list|tag$|describe|rev-parse|ls-files|shortlog|blame|remote)/,
  /^git (add|commit|push|tag )/,
  /^npm (test|run test|run build|run dev|run generate|run check|run lint|run typecheck|run start|pack)/,
  /^npx (vitest|jest|mocha|ts-node|tsc)/,
  /^vitest/, /^node --test/,
  /^ls(\s|$)/, /^cat /, /^find /, /^grep /, /^rg /, /^head /, /^tail /, /^wc /,
  /^echo /, /^printf /, /^pwd$/, /^cd /, /^which /, /^type /, /^env$/, /^printenv/,
  /^python3 -c/, /^node -e/, /^node -p/, /^curl /, /^wget /, /^jq /, /^sort /, /^uniq /,
  /^awk /, /^sed [^-]/, /^tr /, /^cut /, /^diff /, /^test /, /^\[ /, /^true$/, /^false$/,
  /^sleep /, /^date(\s|$)/, /^uname/, /^sw_vers/, /^nvm /, /^node --version/, /^npm --version/, /^gh /,
];

// 与 guard-check 的 BASH_WRITE_PATTERNS 对齐：命中即视为潜在仓库写入。
const SHELL_WRITE_PATTERNS = [
  /sed -i/, / > /, / >> /, /\| tee /, /^tee /, /^mv /, /^cp /, /^rm /, /^mkdir/, /^touch /,
  /^chmod /, /^chown /, /^npm install/, /^npm uninstall/, /^npm ci/,
  /^git reset/, /^git checkout /, /^git restore/, /^git rm/, /^git stash pop/, /^git stash drop/,
  /^git merge/, /^git rebase/, /^git cherry-pick/, /writeFileSync/, /mkdirSync/,
];

// 与 guard-check 的 WHITELIST_PREFIXES 对齐（guard 缺失时也允许写入的路径前缀；已去掉 .gitignore——
// 忽略规则来源属不可豁免项，两种模式下都受保护）。
// 注意：logos/changes/ 不入通用白名单——提案目录写入必须先过 proposal_step 收敛判定。
const PATH_WHITELIST_PREFIXES = [
  'logos/.openlogos-guard', 'logos/logos-project.yaml',
  '.claude/', '.opencode/', '.codex-plugin/', '.cursor/',
  'logos/skills/', 'logos/spec/', 'README', 'CLAUDE.md', 'AGENTS.md',
  'opencode.json', '.openlogos',
];

const RUNTIME_REL = 'logos/.openlogos-runtime';
const CONFIG_REL = 'logos/logos.config.json';
// 第三项：环境登记表（environment-registry 决策 C07），只匹配该单个文件
const BUILTIN_EXEMPT = ['logos/resources/reference/', 'logos/resources/verify/baseline-seed-runs/*/staging/', 'logos/environments.yaml'];
/** 事后检查引擎的 Cursor 部署副本（与 plugin/bin/guard-post-check.cjs 字节一致）。 */
const ENGINE_REL = '.cursor/hooks/openlogos-guard-post.cjs';
const ENGINE_FILE = 'openlogos-guard-post.cjs';

/**
 * 受限命令的宿主审批实测结论（spec/cursor-plugin.md §8）：实测能保证弹出审批 → 'ask'；不支持 ask 或实测不能保证
 * 弹出 → 'deny'。当前取值为规范写明的默认 'ask'，真实宿主逐模式实测（SMOKE-core-222）后按结论更新本常量。
 * 环境变量 OPENLOGOS_CURSOR_ASK_POLICY=deny 可把实测结论「不能保证弹出」注入为 deny（只能收紧，不能放宽）。
 */
const CURSOR_ASK_POLICY = 'ask';

/**
 * 单次 shell 调用的可靠关联标识字段（camel / snake）。宿主提供其一时以它关联 before / after 的执行记录。
 * 字段名以真实宿主实测为准（记入 spec/cursor-plugin.md 与 smoke 报告）。
 */
const CALL_ID_FIELDS = [['toolUseId', 'tool_use_id'], ['toolCallId', 'tool_call_id']];
/**
 * generation_id + 命令文本 SHA-256 作为关联键的前提是实测证明同一 generation 内不会并发执行字面相同的命令；
 * 实测证明之前为 false：只有 generation_id 时按匿名记录处理，不按「最近一次」猜测关联。
 */
const GENERATION_KEY_VERIFIED = false;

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

function normalizeCursorEvent(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new HookInputError('Hook 输入必须是 JSON 对象');
  }
  const workspaceRoots = alias(input, 'workspaceRoots', 'workspace_roots');
  let callId;
  for (const [camel, snake] of CALL_ID_FIELDS) {
    const value = alias(input, camel, snake);
    if (value !== undefined && callId === undefined) callId = value;
  }
  const event = {
    hookEventName: alias(input, 'hookEventName', 'hook_event_name'),
    conversationId: alias(input, 'conversationId', 'conversation_id'),
    generationId: alias(input, 'generationId', 'generation_id'),
    callId,
    command: input.command,
    filePath: alias(input, 'filePath', 'file_path'),
    workspaceRoots,
    cwd: input.cwd,
  };
  if (event.command !== undefined && typeof event.command !== 'string') {
    throw new HookInputError('command 必须是字符串');
  }
  if (event.filePath !== undefined && typeof event.filePath !== 'string') {
    throw new HookInputError('file_path 必须是字符串');
  }
  if (event.cwd !== undefined && typeof event.cwd !== 'string') {
    throw new HookInputError('cwd 必须是字符串');
  }
  if (workspaceRoots !== undefined && !Array.isArray(workspaceRoots)) {
    throw new HookInputError('workspace_roots 必须是数组');
  }
  for (const [name, value] of [['generation_id', event.generationId], ['调用标识', event.callId]]) {
    if (value !== undefined && value !== null && typeof value !== 'string' && typeof value !== 'number') {
      throw new HookInputError(`${name} 必须是字符串`);
    }
  }
  return event;
}

/**
 * 执行记录关联键（spec/cursor-plugin.md §8「快照关联」）：可靠的单次调用标识优先；仅有 generation_id 时，
 * 只在实测证明可用（GENERATION_KEY_VERIFIED）后以 generation_id + 命令文本 SHA-256 关联；否则返回 null（匿名记录）。
 */
function callKey(event) {
  if (event.callId !== undefined && event.callId !== null && String(event.callId) !== '') {
    return `cursor-${event.callId}`;
  }
  if (GENERATION_KEY_VERIFIED && event.generationId && typeof event.command === 'string') {
    const digest = crypto.createHash('sha256').update(event.command).digest('hex').slice(0, 16);
    return `cursor-gen-${event.generationId}-${digest}`;
  }
  return null;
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

function isLaunched(root) {
  const projectFile = path.join(root, 'logos', 'logos-project.yaml');
  if (!fs.existsSync(projectFile)) return false;
  return /\blifecycle\s*:\s*["']?launched\b/.test(fs.readFileSync(projectFile, 'utf8'));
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
  const guard = JSON.parse(fs.readFileSync(guardFile, 'utf8'));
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

const GUARD_STRENGTH_LINE =
  'guard 强度：Cursor（IDE 与 cursor-agent CLI）下写入门禁为部分强度——shell 命令经 beforeShellExecution 事前轻判（保护范围变更命令需宿主审批）并经 afterShellExecution 事后检查；文件编辑经 afterFileEdit 事后报告，不被事前阻断。OpenLogos 未接入 preToolUse，与 claude-code 不等价';

function sessionContext(root, sessionId) {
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
  const lines = [
    `OpenLogos lifecycle: ${state.lifecycle}`,
    `active change: ${state.slug || 'none'}`,
    `proposal_step: ${state.proposalStep || 'none'}`,
    `允许范围：${scope}`,
    GUARD_STRENGTH_LINE,
    '禁止动作：未经明确授权不得 merge、verify、deploy、smoke、archive 或 git push',
    `下一确认点：${nextGate}`,
  ];
  const pending = pendingEditReportNotice(root);
  if (pending) lines.push(pending);
  // 事后检查引擎接管未关闭执行记录（清理墓碑、对比），并把待报告项并入注入上下文；不关闭记录
  const guardMode = detectGuardMode(root);
  if (guardMode.git) {
    const result = runEngine(guardMode, ['check', '--session-start'], { hook_event_name: 'SessionStart', session_id: sessionId || null });
    if (result.status === 0 && result.stdout.trim()) lines.push(result.stdout.trim());
  }
  return lines.join('\n');
}

function resolveCandidate(root, rawPath) {
  if (typeof rawPath !== 'string' || rawPath.trim() === '' || rawPath.includes('\0')) {
    throw new HookInputError('目标路径缺失或非法');
  }
  const absolute = path.isAbsolute(rawPath) ? rawPath : path.resolve(root, rawPath);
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
    throw new HookInputError('目标越出项目根目录');
  }
  return relative.split(path.sep).join('/');
}

function isWhitelistedPath(relative) {
  return PATH_WHITELIST_PREFIXES.some(prefix => relative.startsWith(prefix));
}

function allowedScopeText(state) {
  return state.slug
    ? `logos/changes/${state.slug}/deltas/** and tasks.md (per proposal step)`
    : 'none (no active change proposal)';
}

function denyFacts(state, target) {
  return [
    'OpenLogos guard denied this shell write.',
    `Active change: ${state.slug || 'none'}`,
    `Proposal step: ${state.proposalStep || 'none'}`,
    `Allowed scope: ${allowedScopeText(state)}`,
    `Target: ${target}`,
    state.slug
      ? 'Next action: finish the current step deliverables, then follow the next confirmation gate.'
      : 'Next action: run `openlogos change <slug>` to open a change proposal first.',
  ].join('\n');
}

/** 判定文件路径写入是否在当前阶段范围内（shell 重定向目标与原生编辑共用）。 */
function decidePathScope(root, state, relative) {
  // 受保护判定第 2 步：guard 自有状态在任何 lifecycle 与提案状态下都不可写
  if (relative === RUNTIME_REL || relative.startsWith(`${RUNTIME_REL}/`)) {
    return { decision: 'deny', reason: `${RUNTIME_REL}/ 是 guard 自有状态（不可豁免），任何状态下都不允许写入` };
  }
  // 仅归属 initial 模块的目标（module-lifecycle-guard）：有无活跃提案、处于哪个阶段都放行
  if (mlgInitialOwned(mlgLoadModel(root), relative)) {
    return { decision: 'allow', reason: '目标仅归属 initial 模块（按模块生命周期判定），无需变更提案' };
  }
  if (!state.slug) {
    // 无活跃提案（非 git 回落口径）：不可豁免项（第 3、4 步）先于白名单与 guard.exempt
    const hard = nonExemptableVerdict(relative);
    if (hard) return { decision: 'deny', reason: `${hard.reason}（不可豁免）；请先运行 openlogos change <slug>` };
  }
  if (!relative.startsWith('logos/changes/') && isWhitelistedPath(relative)) {
    return { decision: 'allow', reason: '白名单路径' };
  }
  if (!state.slug) {
    if (isDefaultExemptPath(root, relative)) return { decision: 'allow', reason: 'guard.exempt 豁免路径' };
    return { decision: 'deny', reason: 'launched 项目没有活跃提案；请先运行 openlogos change <slug>' };
  }
  const proposalPrefix = `logos/changes/${state.slug}/`;
  const taskPath = `${proposalPrefix}tasks.md`;
  const proposalPath = `${proposalPrefix}proposal.md`;
  const deltaPrefix = `${proposalPrefix}deltas/`;
  if (relative.startsWith('logos/changes/') && !relative.startsWith(proposalPrefix)) {
    return { decision: 'deny', reason: '目标属于其他提案，超出当前 guard 范围' };
  }
  if (state.proposalStep === 'writing' || state.proposalStep === 'ready-to-delta') {
    return relative === proposalPath || relative === taskPath
      ? { decision: 'allow', reason: 'plan 阶段提案文件' }
      : { decision: 'deny', reason: 'plan 阶段仅允许当前提案 proposal.md 与 tasks.md' };
  }
  if (state.proposalStep === 'delta-writing') {
    return relative === taskPath || relative.startsWith(deltaPrefix)
      ? { decision: 'allow', reason: 'delta-writing 范围内' }
      : { decision: 'deny', reason: 'delta-writing 仅允许当前提案 deltas/** 与 tasks.md' };
  }
  if (state.proposalStep === 'ready-to-merge') {
    return { decision: 'deny', reason: 'delta 已完成；请等待 openlogos merge 人类确认，不得继续写入' };
  }
  return { decision: 'allow', reason: '当前 OpenLogos 阶段允许此操作' };
}

// ── Windows shell 输入（win32 下 beforeShellExecution，宿主 shell 为 PowerShell）──────────────
// 规范：spec/pretooluse-guard.md §PowerShell / cmd 写入检测模式、§Windows shell 输入的判定顺序。
// 与 plugin/bin/guard-check 的 PowerShell 分支同判：先识别写入信号，有则安全白名单不适用；
// 非 win32 平台维持既有「安全白名单先判」顺序，逐条不变。
const WS_WRITE_WORD = /^(set-content|add-content|out-file|new-item|remove-item|copy-item|move-item|rename-item|sc|ac|ni|ri|rm|del|erase|rd|rmdir|cp|copy|mv|move|ren)$/i;
const WS_CONTENT_WRITER = /^(set-content|add-content|out-file|sc|ac)$/i;
const WS_DOTNET_WRITE = /\[(system\.)?io\.file\]::write/i;
const WS_PATH_FLAG = /^-(path|filepath|literalpath|destination|newname)$/i;
const WS_VALUE_FLAG = /^-(itemtype|value|encoding|inputobject|type|name)$/i;
const WS_POSIX_PATH_CMD = /^(rm|cp|mv|mkdir|touch|chmod|chown)$/i;
const WS_COPY_WORD = /^(copy-item|cp|copy)$/i;
// 逗号为 PowerShell 数组分隔：未实现有界数组解析前按不可解析拒绝，避免白名单首目标掩盖后续受保护目标
const WS_UNPARSEABLE = /[$()`*?@{,]/;

function wsSegmentIsWrite(segment) {
  const word = segment.split(/\s+/)[0] || '';
  return WS_WRITE_WORD.test(word) || WS_DOTNET_WRITE.test(segment)
    || SHELL_WRITE_PATTERNS.some(pattern => pattern.test(segment));
}

/** 写入段的目标路径；无法结构化提取返回 null。 */
function wsSegmentTargets(segment) {
  if (WS_DOTNET_WRITE.test(segment)) return null;
  const tokens = segment.split(/\s+/).filter(Boolean);
  const word = tokens[0] || '';
  const targets = [];
  if (WS_WRITE_WORD.test(word)) {
    let nextIsPath = false;
    let nextIsValue = false;
    let positional = null;
    for (const token of tokens.slice(1)) {
      if (nextIsPath) { targets.push(token); nextIsPath = false; continue; }
      if (nextIsValue) { nextIsValue = false; continue; }
      if (WS_PATH_FLAG.test(token)) { nextIsPath = true; continue; }
      if (WS_VALUE_FLAG.test(token)) { nextIsValue = true; continue; }
      if (token.startsWith('-')) continue;
      if (WS_CONTENT_WRITER.test(word)) { if (positional === null) positional = token; } else targets.push(token);
    }
    if (WS_CONTENT_WRITER.test(word) && targets.length === 0) {
      if (positional === null) return null;
      targets.push(positional);
    }
    return targets;
  }
  if (WS_POSIX_PATH_CMD.test(word)) return tokens.slice(1).filter(token => !token.startsWith('-'));
  return null;
}

/**
 * 不可豁免项（受保护判定第 2–4 步的非 git 回落口径：不调用 git，git 元数据按字面 .git 路径段识别）。
 * 命中返回 { step, reason }，否则 null。git 判据生效时改由事后检查引擎 protectVerdict 判定。
 */
function nonExemptableVerdict(relative) {
  if (relative === RUNTIME_REL || relative.startsWith(`${RUNTIME_REL}/`)) {
    return { step: 2, reason: `guard 自有状态（${RUNTIME_REL}/）` };
  }
  const segments = relative.split('/');
  if (segments[segments.length - 1] === '.gitignore') return { step: 3, reason: '忽略规则来源（.gitignore）' };
  if (relative === CONFIG_REL) return { step: 3, reason: `保护范围来源（${CONFIG_REL}）` };
  if (relative === '.git/info/exclude' || relative.endsWith('/.git/info/exclude')) {
    return { step: 3, reason: '忽略规则来源（info/exclude）' };
  }
  if (segments.includes('.git')) return { step: 4, reason: 'git 元数据' };
  return null;
}

/** guard.exempt 条目合法性（与 guard-check / 引擎 exemptInvalidReason 同口径）：合法返回 true。 */
function exemptEntryValid(entry) {
  if (entry === '' || entry === '/' || entry === '*' || entry.includes('\\')) return false;
  if (entry.startsWith('/') || /^[A-Za-z]:/.test(entry)) return false;
  const body = entry.endsWith('/') ? entry.slice(0, -1) : entry;
  if (!body || body === '*' || `/${body}/`.includes('//')) return false;
  const segments = body.split('/');
  for (const segment of segments) {
    if (segment === '' || segment === '.' || segment === '..' || segment === '.gitignore') return false;
    if (segment !== '*' && segment.includes('*')) return false;
  }
  if (segments[0] === '.git') return false;
  if (body === RUNTIME_REL || body.startsWith(`${RUNTIME_REL}/`) || body === CONFIG_REL) return false;
  return true;
}

/** 读取 guard.exempt：缺省 → 内置默认；显式数组按原样（非法条目跳过并警告）；配置损坏 → []（不回落内置默认）。 */
function loadExemptEntries(root) {
  const warn = message => process.stderr.write(`OpenLogos Cursor Hook: ${message}\n`);
  let config;
  try {
    config = JSON.parse(fs.readFileSync(path.join(root, ...CONFIG_REL.split('/')), 'utf8'));
  } catch (error) {
    if (error && error.code === 'ENOENT') return BUILTIN_EXEMPT.slice();
    warn(`${CONFIG_REL} 配置异常（无法解析），guard.exempt 视为 []`);
    return [];
  }
  if (!config || typeof config !== 'object' || Array.isArray(config)) return [];
  if (!Object.prototype.hasOwnProperty.call(config, 'guard')) return BUILTIN_EXEMPT.slice();
  const guard = config.guard;
  if (!guard || typeof guard !== 'object' || Array.isArray(guard)) {
    warn(`${CONFIG_REL} 配置异常（guard 类型不符），guard.exempt 视为 []`);
    return [];
  }
  if (!Object.prototype.hasOwnProperty.call(guard, 'exempt')) return BUILTIN_EXEMPT.slice();
  if (!Array.isArray(guard.exempt)) {
    warn(`${CONFIG_REL} 配置异常（guard.exempt 类型不符），guard.exempt 视为 []`);
    return [];
  }
  const entries = [];
  for (const entry of guard.exempt) {
    if (typeof entry === 'string' && !/[\n\r\t\0]/.test(entry) && exemptEntryValid(entry)) entries.push(entry);
    else warn(`guard.exempt 非法条目已跳过：${JSON.stringify(entry)}`);
  }
  return entries;
}

/** 完整段匹配；以 / 结尾匹配目录本身及后代；* 恰好匹配一个满足标识符约束的路径段。 */
function exemptMatches(entry, relative) {
  const isDir = entry.endsWith('/');
  const es = (isDir ? entry.slice(0, -1) : entry).split('/');
  const rs = relative.split('/');
  if (isDir ? rs.length < es.length : rs.length !== es.length) return false;
  for (let i = 0; i < es.length; i += 1) {
    if (es[i] === '*') {
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(rs[i]) || rs[i].includes('..')) return false;
    } else if (es[i] !== rs[i]) return false;
  }
  return true;
}

/** 与 guard-check is_default_exempt_path 同一规则：命中 guard.exempt（缺省为内置默认 reference 与基线 staging）。 */
function isDefaultExemptPath(root, relative) {
  const segments = relative.split('/');
  if (segments.some(segment => segment === '' || segment === '.' || segment === '..')) return false;
  let walk = root;
  for (const segment of segments) {
    walk = path.join(walk, segment);
    try { if (fs.lstatSync(walk).isSymbolicLink()) return false; } catch { break; }
  }
  return loadExemptEntries(root).some(entry => exemptMatches(entry, relative));
}

function decideWindowsShell(root, trimmed) {
  const stripped = trimmed.replace(/'[^']*'/g, "''").replace(/"[^"]*"/g, '""');
  const merged = stripped.replace(/[0-9*]?>&[0-9]/g, '');
  const redirectTargets = [];
  for (const match of merged.matchAll(/[0-9*]?>>?\s*([^\s;|&<>]*)/g)) {
    if (/^(\$null|nul)$/i.test(match[1])) continue;
    redirectTargets.push(match[1]);
  }
  const segments = merged.split(/&&|\|\||;|\||&/)
    .map(segment => segment.trim().split('>')[0].trim())
    .filter(Boolean);
  const writeSegments = segments.filter(wsSegmentIsWrite);
  const signal = redirectTargets.length > 0 || (segments.length > 1 && writeSegments.length > 0);
  if (!signal) {
    if (SHELL_SAFE_PATTERNS.some(pattern => pattern.test(trimmed))) {
      return { decision: 'allow', reason: '安全白名单命令' };
    }
    if (writeSegments.length === 0) return { decision: 'allow', reason: '未命中写入模式，按既有 guard 语义放行' };
  }
  if (!isLaunched(root)) return { decision: 'allow', reason: 'initial 生命周期不启用变更硬门禁' };
  const state = readSessionState(root);
  const targets = [...redirectTargets];
  for (const segment of writeSegments) {
    const extracted = wsSegmentTargets(segment);
    if (extracted === null || extracted.length === 0) {
      return { decision: 'deny', reason: denyFacts(state, trimmed.slice(0, 120)) };
    }
    targets.push(...extracted);
  }
  if (targets.length === 0) return { decision: 'deny', reason: denyFacts(state, trimmed.slice(0, 120)) };
  for (const raw of targets) {
    const target = raw.replace(/^["']|["']$/g, '');
    if (target === '' || WS_UNPARSEABLE.test(target)) {
      return { decision: 'deny', reason: denyFacts(state, raw || trimmed.slice(0, 120)) };
    }
    let relative;
    try {
      relative = resolveCandidate(root, target.replace(/\\/g, '/'));
    } catch {
      return { decision: 'deny', reason: denyFacts(state, target) };
    }
    if (!nonExemptableVerdict(relative) && isDefaultExemptPath(root, relative)) continue;
    const scoped = decidePathScope(root, state, relative);
    if (scoped.decision !== 'allow') return { decision: 'deny', reason: denyFacts(state, relative) };
  }
  return { decision: 'allow', reason: '写入目标均在允许范围内' };
}

/**
 * 非 git 回落（及有活跃提案时）的既有 shell 判定：安全白名单先判、写入模式、路径判定、解析不出即阻断。
 * parser（cursor-heredoc-redirect-parse，功能规格 §2.128）：仅由 decideShell 的活跃提案分支、非 win32 时传入
 * `{ cwd }`，启用解析器路径；引擎不可用或解析异常时 decideShellParsed 返回 null，按下方修复前的文本规则逐字判定（§2.128.6）。
 */
function decideShellLegacy(root, trimmed, platform, parser = null) {
  if (platform === 'win32') return decideWindowsShell(root, trimmed);
  if (SHELL_SAFE_PATTERNS.some(pattern => pattern.test(trimmed))) {
    return { decision: 'allow', reason: '安全白名单命令' };
  }
  if (!isLaunched(root)) return { decision: 'allow', reason: 'initial 生命周期不启用变更硬门禁' };
  if (parser) {
    const parsed = decideShellParsed(root, trimmed, parser.cwd);
    if (parsed) return parsed;
  }
  if (!SHELL_WRITE_PATTERNS.some(pattern => pattern.test(trimmed))) {
    return { decision: 'allow', reason: '未命中写入模式，按既有 guard 语义放行' };
  }
  const state = readSessionState(root);
  // 尝试提取重定向目标做路径级判定（与 guard-check 一致）。
  const redirect = / >{1,2} *([^ ]+)/.exec(trimmed);
  if (redirect) {
    try {
      const relative = resolveCandidate(root, redirect[1]);
      const scoped = decidePathScope(root, state, relative);
      if (scoped.decision === 'allow') return scoped;
      return { decision: 'deny', reason: denyFacts(state, relative) };
    } catch {
      return { decision: 'deny', reason: denyFacts(state, redirect[1]) };
    }
  }
  if (!state.slug) {
    return { decision: 'deny', reason: denyFacts(state, trimmed.slice(0, 120)) };
  }
  if (state.proposalStep === 'writing' || state.proposalStep === 'ready-to-delta'
    || state.proposalStep === 'delta-writing' || state.proposalStep === 'ready-to-merge') {
    return { decision: 'deny', reason: denyFacts(state, trimmed.slice(0, 120)) };
  }
  return { decision: 'allow', reason: '当前 OpenLogos 阶段允许此操作' };
}

// ── 活跃提案下的 shell 重定向识别（cursor-heredoc-redirect-parse，Team #33；功能规格 §2.128；
//    spec/pretooluse-guard.md「Cursor hooks 部分强度门禁适配合同 > 事件字段归一化」）──────────────────
// 输出重定向与目标取共享引擎 parseShell / writeTargets（只调用、不修改）；heredoc 正文能否按字面忽略由 crScanHeredocs
// 逐个判定（接收方与可疑文本绑定同一份正文）；其余写入模式照旧按整条命令文本匹配。引擎不可用或解析异常时返回 null，
// 由调用方按修复前的文本规则逐字判定（§2.128.6）。
const CR_STAGE_DENY = new Set(['writing', 'ready-to-delta', 'delta-writing', 'ready-to-merge']);
const CR_SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish', 'eval', 'source', '.']);
const CR_WRAPPERS = new Set(['env', 'sudo', 'doas', 'exec', 'command', 'builtin', 'nohup', 'time', 'timeout', 'nice', 'xargs']);
const CR_TEXT_REDIRECT = [/ > /, / >> /];
const CR_OTHER_WRITE = SHELL_WRITE_PATTERNS.filter(p => !CR_TEXT_REDIRECT.some(r => r.source === p.source));

/**
 * 按 Bash 规则扫描命令中的 heredoc（§2.128.3 (b)）：返回顶层段（{ words, sep, heredocs }，sep 为该段之前的分隔符）
 * 与全部 heredoc（{ delim, quoted, strip, body, nested, seg }）。正文按 heredoc 跳过规则界定：同一行多个 heredoc 按出现
 * 顺序排队，从该行之后逐行读到与定界符相同的行（<<- 先去掉行首制表符）。命令替换、反引号与子 shell 内的 heredoc 标为 nested。
 * 定界符的 quoted 与 parseShell 同口径：只有单引号或双引号算带引号（<<\EOF 不算）。
 */
function crScanHeredocs(s) {
  const segs = [];
  const heredocs = [];
  const queue = [];
  let seg = { words: [], sep: null, heredocs: [] };
  let word = null;
  let pending = null; // { kind: 'heredoc', strip } | { kind: 'skip' }（重定向目标词、here-string 词）
  const ctx = []; // 'sub' | 'bt' | 'paren' | 'dq'
  const saved = [];
  const depth = () => ctx.filter(c => c !== 'dq').length;
  const n = s.length;
  let i = 0;
  const ensure = () => (word = word || { text: '', dynamic: false, glob: false, quoted: false });
  const flush = () => {
    if (!word) return;
    const w = word;
    word = null;
    if (pending && pending.kind === 'heredoc') {
      const h = { delim: w.text, quoted: w.quoted, strip: pending.strip, body: '', nested: depth() > 0, seg: depth() > 0 ? null : seg };
      heredocs.push(h);
      queue.push(h);
      if (depth() === 0) seg.heredocs.push(h);
      pending = null;
      return;
    }
    if (pending) { pending = null; return; }
    if (depth() === 0) seg.words.push(w);
  };
  const endSeg = sep => { flush(); segs.push(seg); seg = { words: [], sep, heredocs: [] }; };
  const readBodies = () => {
    while (queue.length) {
      const h = queue.shift();
      while (i < n) {
        let e = s.indexOf('\n', i);
        if (e < 0) e = n;
        const line = s.slice(i, e);
        i = e + 1;
        if ((h.strip ? line.replace(/^\t+/, '') : line) === h.delim) break;
        h.body += `${line}\n`;
      }
    }
  };
  const open = type => {
    if (word) word.dynamic = true;
    saved.push(word);
    word = null;
    ctx.push(type);
  };
  // 算术展开 $((…))：与共享解析器 parseShell 同口径，按括号深度整体跳过，内部的 << 是左移运算符而非 heredoc（code-r1 F2）
  const arithEnd = j => {
    let depthParen = 0;
    let k = j + 1;
    for (; k < n; k += 1) {
      if (s[k] === '(') depthParen += 1;
      else if (s[k] === ')') { depthParen -= 1; if (depthParen === 0) break; }
    }
    return Math.min(k + 1, n);
  };
  // 参数展开 ${…}（含子串偏移中的算术，如 ${word:1<<2}）：按花括号深度整体跳过，内部的 << 不是 heredoc（code-r2 F2）
  const braceEnd = j => {
    let depthBrace = 0;
    let k = j + 1;
    for (; k < n; k += 1) {
      if (s[k] === '{') depthBrace += 1;
      else if (s[k] === '}') { depthBrace -= 1; if (depthBrace === 0) break; }
    }
    return Math.min(k + 1, n);
  };
  const close = () => {
    flush();
    ctx.pop();
    word = saved.pop() || null;
    if (word) word.dynamic = true;
  };
  while (i < n) {
    const c = s[i];
    const d = s[i + 1];
    const top = ctx[ctx.length - 1];
    if (top === 'dq') {
      if (c === '\\') { ensure().text += d || ''; i += 2; continue; }
      if (c === '"') { ctx.pop(); i += 1; continue; }
      if (c === '$' && d === '(' && s[i + 2] === '(') { const e = arithEnd(i); const w = ensure(); w.dynamic = true; w.text += s.slice(i, e); i = e; continue; }
      if (c === '$' && d === '{') { const e = braceEnd(i); const w = ensure(); w.dynamic = true; w.text += s.slice(i, e); i = e; continue; }
      if (c === '$' && d === '(') { open('sub'); i += 2; continue; }
      if (c === '`') { open('bt'); i += 1; continue; }
      if (c === '$') ensure().dynamic = true;
      ensure().text += c;
      i += 1;
      continue;
    }
    if ((top === 'sub' || top === 'paren') && c === ')') { close(); i += 1; continue; }
    if (top === 'bt' && c === '`') { close(); i += 1; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { flush(); i += 1; continue; }
    if (c === '\n') {
      if (depth() === 0) endSeg('\n'); else flush();
      i += 1;
      readBodies();
      continue;
    }
    if (c === '#' && !word) { const e = s.indexOf('\n', i); i = e < 0 ? n : e; continue; }
    if (c === "'") {
      const w = ensure();
      w.quoted = true;
      const e = s.indexOf("'", i + 1);
      const end = e < 0 ? n : e;
      w.text += s.slice(i + 1, end);
      i = end + 1;
      continue;
    }
    if (c === '"') { ensure().quoted = true; ctx.push('dq'); i += 1; continue; }
    if (c === '\\') {
      if (d === '\n') { i += 2; continue; }
      ensure().text += d || '';
      i += 2;
      continue;
    }
    if (c === '$' && d === '(' && s[i + 2] === '(') { const e = arithEnd(i); const w = ensure(); w.dynamic = true; w.text += s.slice(i, e); i = e; continue; }
    if (c === '$' && d === '{') { const e = braceEnd(i); const w = ensure(); w.dynamic = true; w.text += s.slice(i, e); i = e; continue; }
    if (c === '$' && d === '(') { open('sub'); i += 2; continue; }
    if (c === '`') { open('bt'); i += 1; continue; }
    if (c === '(' && !word) { open('paren'); i += 1; continue; }
    if (c === ';') { if (depth() === 0) endSeg(';'); else flush(); i += 1; continue; }
    if (c === '|') {
      const sep = d === '|' ? '||' : '|';
      if (depth() === 0) endSeg(sep); else flush();
      i += (d === '|' || d === '&') ? 2 : 1;
      continue;
    }
    if (c === '&') {
      if (d === '>') { flush(); pending = { kind: 'skip' }; i += s[i + 2] === '>' ? 3 : 2; continue; }
      const sep = d === '&' ? '&&' : '&';
      if (depth() === 0) endSeg(sep); else flush();
      i += d === '&' ? 2 : 1;
      continue;
    }
    if (c === '<' && d === '<') {
      if (word && !word.quoted && /^\d+$/.test(word.text)) word = null;
      flush();
      if (s[i + 2] === '<') { pending = { kind: 'skip' }; i += 3; continue; }
      if (s[i + 2] === '-') { pending = { kind: 'heredoc', strip: true }; i += 3; continue; }
      pending = { kind: 'heredoc', strip: false };
      i += 2;
      continue;
    }
    if (c === '<' || c === '>') {
      if (word && !word.quoted && /^\d+$/.test(word.text)) word = null;
      flush();
      let j = i + 1;
      if (s[j] === '>' || s[j] === '|' || (c === '<' && s[j] === '>')) j += 1;
      if (s[j] === '&') j += 1;
      pending = { kind: 'skip' };
      i = j;
      continue;
    }
    const w = ensure();
    // 变量赋值词按「名称 + 等号」的位置识别：等号之前全为未加引号的名称字符（追加赋值另带一个 +）即为赋值，
    // 值中的引号不影响（code-r1 F1、code-r2 F1）
    if (c === '=' && !w.quoted && !w.dynamic && !w.assign && /^[A-Za-z_][A-Za-z0-9_]*\+?$/.test(w.text)) w.assign = true;
    if (c === '$') w.dynamic = true;
    if (c === '*' || c === '?' || c === '[') w.glob = true;
    if (c === '~' && w.text === '') w.dynamic = true;
    w.text += c;
    i += 1;
  }
  while (ctx.length) { if (ctx[ctx.length - 1] === 'dq') ctx.pop(); else close(); }
  endSeg(null);
  return { segs, heredocs };
}

/** 段的命令词（跳过开头的变量赋值）；无法确定返回 null。 */
function crCommandName(seg) {
  let k = 0;
  while (k < seg.words.length && seg.words[k].assign) k += 1;
  const first = seg.words[k];
  if (!first || first.dynamic || first.glob || first.text === '') return null;
  return path.posix.basename(first.text);
}

/** heredoc 正文可能由 shell 执行：接收方（带它的段及其后以 | 相连的同一管道）含 shell 命令词，或接收方无法确定。 */
function crShellMaybe(scan, h) {
  if (h.nested || !h.seg) return true;
  const start = scan.segs.indexOf(h.seg);
  if (start < 0) return true;
  for (let k = start; k < scan.segs.length; k += 1) {
    if (k > start && scan.segs[k].sep !== '|') break;
    const name = crCommandName(scan.segs[k]);
    if (name === null || CR_SHELLS.has(name) || CR_WRAPPERS.has(name)) return true;
  }
  return false;
}

/**
 * §2.128.3 (b)：任一 heredoc 的正文不能按字面忽略。两项条件都只看该 heredoc 自己的正文。
 * 哪些位置开始读取正文以共享解析器为准（code-r1 F2、code-r2 F2）：parseShell 没有 heredoc 重定向时直接不成立；
 * 本扫描得到的 heredoc 个数与 parseShell 不一致时，正文边界无法确定，按 (b) 成立（走既有阶段规则）。
 */
function crHeredocSignal(trimmed, parsed) {
  const parserCount = parsed.segments.reduce((sum, seg) => sum + seg.redirects.filter(r => r.op === '<<' || r.op === '<<-').length, 0);
  // 共享解析器没有 heredoc 时，正文判定直接结束（code-r2 F2）
  if (parserCount === 0) return false;
  if (!trimmed.includes('<<')) return true;
  const scan = crScanHeredocs(trimmed);
  if (scan.heredocs.length !== parserCount) return true;
  return scan.heredocs.some(h => (!h.quoted && /\$\(|`/.test(h.body))
    || (crShellMaybe(scan, h) && CR_TEXT_REDIRECT.some(re => re.test(h.body))));
}

/** 目标归类（§2.128.4）：与项目根同按 realpath 比较；返回 { kind: 'inside', rel } | { kind: 'outside' } | { kind: 'unknown' }。 */
function crClassifyTarget(root, absolute) {
  try {
    let ancestor = absolute;
    const tail = [];
    while (!fs.existsSync(ancestor)) {
      const parent = path.dirname(ancestor);
      if (parent === ancestor) break;
      tail.unshift(path.basename(ancestor));
      ancestor = parent;
    }
    const resolved = path.join(fs.realpathSync(ancestor), ...tail);
    const relative = path.relative(fs.realpathSync(root), resolved);
    if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) return { kind: 'outside' };
    if (relative === '') return { kind: 'unknown' };
    return { kind: 'inside', rel: relative.split(path.sep).join('/') };
  } catch {
    return { kind: 'unknown' };
  }
}

/** 只读命令判定（快照优化）；引擎解析异常时按非只读处理（照常拍快照）。 */
function crReadOnlyCall(engine, trimmed) {
  try { return engine.readOnlyCall(trimmed); } catch { return false; }
}

/** 事后检查引擎（共享 Bash 解析器）；找不到、加载失败或缺少所需函数时返回 null。 */
function crLoadEngine(root) {
  const enginePath = findEnginePath(root);
  if (!enginePath) return null;
  try {
    const engine = require(enginePath);
    return engine && typeof engine.parseShell === 'function' && typeof engine.writeTargets === 'function' ? engine : null;
  } catch {
    return null;
  }
}

/**
 * 解析器路径（§2.128.5 ②～⑥）。cwd 为 hook 输入的执行目录（缺失为 null：相对目标无法确定）。
 * 引擎不可用或 parseShell / writeTargets / 正文扫描抛出异常时返回 null（兼容回退）。
 */
function decideShellParsed(root, trimmed, cwd) {
  const engine = crLoadEngine(root);
  if (!engine) return null;
  let outCount;
  let determinable;
  let heredocHit;
  try {
    const parsed = engine.parseShell(trimmed);
    outCount = parsed.segments.reduce((sum, seg) => sum + seg.redirects.filter(r => r.out && r.target).length, 0);
    const base = typeof cwd === 'string' && cwd !== '' && path.isAbsolute(cwd) ? cwd : null;
    determinable = engine.writeTargets(trimmed, base).filter(t => t.op === 'redirect').map(t => t.path);
    heredocHit = crHeredocSignal(trimmed, parsed);
  } catch {
    return null;
  }
  const state = readSessionState(root);
  let unknown = outCount > determinable.length;
  const inside = [];
  for (const absolute of determinable) {
    const kind = crClassifyTarget(root, absolute);
    if (kind.kind === 'inside') inside.push(kind.rel);
    else if (kind.kind === 'unknown') unknown = true;
  }
  for (const relative of inside) {
    let scoped;
    try {
      scoped = decidePathScope(root, state, relative);
    } catch {
      return { decision: 'deny', reason: denyFacts(state, relative) };
    }
    if (scoped.decision !== 'allow') return { decision: 'deny', reason: denyFacts(state, relative) };
  }
  const stage = () => {
    if (!state.slug || CR_STAGE_DENY.has(state.proposalStep)) {
      return { decision: 'deny', reason: denyFacts(state, trimmed.slice(0, 120)) };
    }
    return { decision: 'allow', reason: '当前 OpenLogos 阶段允许此操作' };
  };
  if (unknown || heredocHit) return stage();
  if (inside.length > 0) return { decision: 'allow', reason: '重定向目标均在允许范围内' };
  if (CR_OTHER_WRITE.some(pattern => pattern.test(trimmed))) return stage();
  return { decision: 'allow', reason: '未命中写入模式，按既有 guard 语义放行' };
}

// ── 保护范围变更受限命令（spec/pretooluse-guard.md「保护范围变更的宿主原生审批（C14）」）──────────────
// openlogos exempt add|remove、openlogos ignore add|remove（list 不受限）；部署审批类命令（environment-promotion-approval，
// 决策 C05）：openlogos approve（任何参数形态）与带 --force-promote 的 openlogos deploy。任何 lifecycle、任何提案状态、两种模式下
// 都先于其他判定识别。独立形态（只允许 `cd <目录> &&` 前缀段）→ permission ask（实测不能保证弹出审批时 deny）；
// 复合形态一律 deny。与 plugin/bin/guard-check classify_scope_command 同一引号感知切分。

/**
 * 返回 { kind: 'none' | 'standalone' | 'compound', category }，category 为第一处受限命令的类别：
 * scope（exempt / ignore）、approve（openlogos approve）或 force（带 --force-promote 的 openlogos deploy）。
 */
function classifyScopeCommand(cmd) {
  const segs = [[]];
  const seps = [];
  let forbidden = false;
  let word = null;
  const stack = ['n'];
  const top = () => stack[stack.length - 1];
  const flush = () => { if (word !== null) { segs[segs.length - 1].push(word); word = null; } };
  const brk = (sep) => { flush(); seps.push(sep); segs.push([]); };
  for (let i = 0; i < cmd.length; i += 1) {
    const c = cmd[i];
    const d = cmd[i + 1];
    const m = top();
    if (m === 's') { if (c === "'") stack.pop(); else word += c; continue; }
    if (m === 'd') {
      if (c === '"') { stack.pop(); continue; }
      if (c === '\\' && i + 1 < cmd.length) { word += d; i += 1; continue; }
      if (c === '$' && d === '(') { forbidden = true; stack.push('p'); brk('$('); i += 1; continue; }
      if (c === '`') { forbidden = true; stack.push('b'); brk('`'); continue; }
      word += c;
      continue;
    }
    // 代码上下文：n（顶层）/ p（$( 或 ( 内）/ b（反引号内）
    if (c === "'") { if (word === null) word = ''; stack.push('s'); continue; }
    if (c === '"') { if (word === null) word = ''; stack.push('d'); continue; }
    if (c === '\\' && i + 1 < cmd.length) {
      if (d === '\n') { i += 1; continue; }
      word = (word ?? '') + d;
      i += 1;
      continue;
    }
    if (c === ' ' || c === '\t') { flush(); continue; }
    if (c === '\n') { forbidden = true; brk('\n'); continue; }
    if (c === '&' && d === '&') { brk('&&'); i += 1; continue; }
    if (c === '|' && d === '|') { brk('||'); i += 1; continue; }
    if (c === ';') { brk(';'); continue; }
    if (c === '$' && d === '(') { forbidden = true; stack.push('p'); brk('$('); i += 1; continue; }
    if (c === '`') { forbidden = true; if (m === 'b') stack.pop(); else stack.push('b'); brk('`'); continue; }
    if (c === '(') { forbidden = true; stack.push('p'); brk('('); continue; }
    if (c === ')') { forbidden = true; if (m === 'p') stack.pop(); brk(')'); continue; }
    if (c === '|' || c === '&' || c === '<' || c === '>') { forbidden = true; brk(c); continue; }
    word = (word ?? '') + c;
  }
  flush();
  const kindOf = (ws, depth = 0) => {
    for (let i = 0; i < ws.length; i += 1) {
      const w = ws[i];
      // shell 解释器 / eval 的字符串实参（如 bash -c "openlogos approve …"）按其中的词再识别一次，命中即复合形态
      if (depth < 2 && /^(.*[\\/])?(bash|sh|zsh|dash|ksh|eval)$/.test(w)) {
        for (const x of ws.slice(i + 1)) {
          const k = kindOf(x.split(/[\s;&|()`]+/).filter(Boolean), depth + 1);
          if (k) return k;
        }
      }
      if (w !== 'openlogos' && !/[\\/]openlogos(\.(c?js|cmd|exe|ps1))?$/i.test(w)) continue;
      const rest = ws.slice(i + 1).filter(x => !x.startsWith('-'));
      if ((rest[0] === 'exempt' || rest[0] === 'ignore') && (rest[1] === 'add' || rest[1] === 'remove')) return 'scope';
      if (rest[0] === 'approve') return 'approve';
      // smoke-manual-acceptance：人工验收记录命令（任何参数形态）
      if (rest[0] === 'accept') return 'accept';
      // layered-status-enable（§2.113.8）：openlogos layered enable / disable，任何参数形态；status 与其他子命令不受限
      if (rest[0] === 'layered') {
        const sub = rest.slice(1).find(x => x !== 'json' && x !== 'text');
        if (sub === 'enable' || sub === 'disable') return 'layered-' + sub;
      }
      if (rest[0] === 'deploy' && ws.slice(i + 1).some(x => x === '--force-promote' || x.startsWith('--force-promote='))) return 'force';
    }
    return null;
  };
  const nonEmpty = segs.filter(ws => ws.length > 0);
  const hits = nonEmpty.filter(ws => kindOf(ws) !== null);
  if (hits.length === 0) return { kind: 'none', category: null };
  const category = kindOf(hits[0]);
  const last = nonEmpty[nonEmpty.length - 1];
  const standalone = !forbidden && hits.length === 1 && hits[0] === last && last[0] === 'openlogos'
    && seps.every(sep => sep === '&&') && segs.every(ws => ws.length > 0)
    && nonEmpty.slice(0, -1).every(ws => ws[0] === 'cd' && ws.length <= 2);
  return { kind: standalone ? 'standalone' : 'compound', category };
}

/** 受限命令按类别的说明（与 guard-check 同口径）。 */
const SCOPE_CATEGORY_TEXT = {
  scope: {
    compound: '保护范围变更命令必须单独执行：一次调用只能包含一条 openlogos exempt / ignore 的 add / remove',
    deny: '保护范围变更需要用户在宿主界面批准：该命令会修改 guard 的保护范围（exempt / ignore 清单与 .gitignore 托管区块）。',
    user: '该命令会改变 OpenLogos guard 的保护范围（exempt / ignore 清单与 .gitignore 托管区块），需要您确认后执行',
    agent: '该命令修改 guard 保护范围',
  },
  approve: {
    compound: '部署审批类命令必须单独执行：一次调用只能包含一条 openlogos approve 或带 --force-promote 的 openlogos deploy',
    deny: '部署审批需要用户在宿主界面批准：该命令会写入部署审批（openlogos approve），审批只能由人产生。',
    user: '该命令会写入部署审批，需要您确认后执行',
    agent: '该命令写入部署审批',
  },
  accept: {
    compound: '人工验收记录命令必须单独执行：一次调用只能包含一条 openlogos accept',
    deny: '人工验收结果只能由人记录：该命令会写入人工验收结果（openlogos accept）。请在终端执行或在 RunLogos 界面逐条记录；不要由 AI 代记。',
    user: '该命令会记录人工验收结果，人工验收结果只能由人记录，需要您确认后执行',
    agent: '该命令记录人工验收结果（只能由人记录）',
  },
  'layered-enable': {
    compound: '分层验收开关命令必须单独执行：一次调用只能包含一条 openlogos layered enable 或 openlogos layered disable',
    deny: '分层验收开关需要用户在宿主界面批准：该命令会开启分层验收（提案级验收将只执行本提案、受影响与主链路用例）。',
    user: '该命令会开启分层验收（提案级验收将只执行本提案、受影响与主链路用例），需要您确认后执行',
    agent: '该命令开启分层验收',
  },
  // layered-lite-tier（功能规格 §2.118.10）：类别仍是 layered-enable，提示按命令中独立的 --lite 参数区分
  'layered-enable:lite': {
    compound: '分层验收开关命令必须单独执行：一次调用只能包含一条 openlogos layered enable 或 openlogos layered disable',
    deny: '分层验收开关需要用户在宿主界面批准：该命令会开启分层验收的简易档（提案级验收将只执行本提案用例与主链路用例，不评估受影响场景；全量回归须在发布前用 openlogos verify --release 完成）。',
    user: '该命令会开启分层验收的简易档（提案级验收将只执行本提案用例与主链路用例，不评估受影响场景；全量回归须在发布前用 openlogos verify --release 完成），需要您确认后执行',
    agent: '该命令开启分层验收的简易档',
  },
  'layered-disable': {
    compound: '分层验收开关命令必须单独执行：一次调用只能包含一条 openlogos layered enable 或 openlogos layered disable',
    deny: '分层验收开关需要用户在宿主界面批准：该命令会关闭分层验收（提案级验收将恢复为项目原有的验收范围）。',
    user: '该命令会关闭分层验收（提案级验收将恢复为项目原有的验收范围），需要您确认后执行',
    agent: '该命令关闭分层验收',
  },
  force: {
    compound: '部署审批类命令必须单独执行：一次调用只能包含一条 openlogos approve 或带 --force-promote 的 openlogos deploy',
    deny: '越过晋级检查需要用户在宿主界面批准：该命令会以 --force-promote 越过晋级检查，只能由人决定。',
    user: '该命令会越过晋级检查，需要您确认后执行',
    agent: '该命令越过晋级检查',
  },
};

/** 受限命令的审批结论取值：实测结论注入只能收紧为 deny。 */
function cursorAskPolicy(override) {
  if (override === 'deny' || process.env.OPENLOGOS_CURSOR_ASK_POLICY === 'deny') return 'deny';
  return CURSOR_ASK_POLICY;
}

/** 受限命令判定；不是受限命令返回 null。 */
function scopeChangeVerdict(trimmed, askPolicy) {
  if (!trimmed.includes('openlogos')) return null;
  const { kind, category } = classifyScopeCommand(trimmed);
  if (kind === 'none') return null;
  let textKey = category;
  if (category === 'layered-enable') {
    const words = trimmed.split(/\s+/);
    // layered-two-tier-scope（§2.121.8）：--proposal-only 已删除，只按有无 --lite 选择提示
    if (words.includes('--lite')) textKey = 'layered-enable:lite';
  }
  const text = SCOPE_CATEGORY_TEXT[textKey] ?? SCOPE_CATEGORY_TEXT.scope;
  if (kind === 'compound') {
    return {
      decision: 'deny',
      reason: `⛔ ${text.compound}，只允许 \`cd <目录> &&\` 前缀，不能与其他命令组合。\n\n命令：${trimmed}\n\n请拆成单独的调用后重试。`,
    };
  }
  if (cursorAskPolicy(askPolicy) === 'deny') {
    return {
      decision: 'deny',
      reason: `⛔ ${text.deny}\n\n命令：${trimmed}\n\n经真实宿主实测，当前 Cursor 运行模式不能保证对这一次调用弹出审批，无法证明由用户批准。请让用户在终端自行执行该命令；不要用对话中的口头同意替代。`,
    };
  }
  return {
    decision: 'ask',
    userMessage: `${text.user}：${trimmed}`,
    agentMessage: `${text.agent}，需用户在宿主审批中确认（${trimmed}）；不要用对话中的口头同意替代。`,
  };
}

// ── 已配置门禁的环境登记表（environment-promotion-approval，决策 C11；spec/pretooluse-guard.md
//    「已配置门禁的环境登记表」）：内容出现 promote_from / require_approval / manual_acceptance / require_release_pass 字段名或反斜杠字符即视为已配置门禁；
//    beforeShellExecution 对可确定写入或删除该文件的命令 deny：① 文本含该文件且有写入信号（命令名可带路径前缀与引号，
//    review code-r1 F1，只会多拦）；② 非 Windows 下经事后检查引擎 writeTargets 解析出的写入目标为该文件，
//    不适用 guard.exempt、不以活跃提案放行。文件编辑为事后报告（Cursor 既有限制）。
const GATED_REGISTRY_REL = 'logos/environments.yaml';

function registryHasGates(root) {
  try {
    const text = fs.readFileSync(path.join(root, ...GATED_REGISTRY_REL.split('/')), 'utf8');
    return text.includes('promote_from') || text.includes('require_approval') || text.includes('manual_acceptance') || text.includes('require_release_pass') || text.includes('\\');
  } catch {
    return false;
  }
}

const GATED_WRITE_RE = /(^|[;&|(`\s])["']?([^\s;&|(`"']*[/\\])?(rm|mv|cp|install|ln|rsync|touch|truncate|tee|sed|perl|awk|gawk|ed|ex|dd|chmod|chown|unlink|remove-item|set-content|add-content|out-file|new-item|copy-item|move-item|rename-item|clear-content|ri|del|erase|sc|ac|ni|rni|clc)["']?(\s|$)|>/i;

/** 事后检查引擎解析出的可确定写入目标（绝对路径）；引擎缺失或解析失败返回 []。 */
function engineWriteTargets(root, trimmed) {
  try {
    const enginePath = findEnginePath(root);
    if (!enginePath) return [];
    const engine = require(enginePath);
    return typeof engine.writeTargets === 'function' ? engine.writeTargets(trimmed, root).map(t => t.path) : [];
  } catch {
    return [];
  }
}

// ── ① 文本识别的按段判定（guard-readonly-registry-access，Team #30；功能规格 §2.126.2）──────────────
// 与 Claude Code plugin/bin/guard-check 内嵌脚本同一判据（共用测试向量 UT-S09-584）：先按宿主 shell（win32 为
// PowerShell，其余为 Bash）识别引号、转义与完整重定向操作符，再按引号外顶层控制操作符切段（heredoc 正文不切），
// 按词的角色（命令词 / 普通参数 / 重定向目标）判定写入信号；保守回退条件成立时按引入前的整条命令规则判定（只会多拦）。
const GRS_FILE_RE = /environments\.yaml(?![.A-Za-z0-9_-])/;
const GRS_END_RE = /environments\.yaml$/;
const GRS_WRITE = new Set(('rm mv cp install ln rsync touch truncate tee sed perl awk gawk ed ex dd chmod chown unlink '
  + 'remove-item set-content add-content out-file new-item copy-item move-item rename-item clear-content ri del erase sc ac ni rni clc').split(' '));
const GRS_EXEC = new Set(('sh bash zsh dash ksh fish python python2 python3 node deno bun ruby php osascript pwsh powershell cmd '
  + 'eval source . exec command builtin env sudo doas nohup time timeout nice xargs find parallel watch '
  + 'invoke-expression iex invoke-command icm start-process foreach-object % where-object ?').split(' '));
const GRS_KW_PS = new Set('if else elseif foreach for while do until switch function filter try catch finally trap'.split(' '));
const GRS_KW_BASH = new Set('if then else elif fi while until for do done case esac function select coproc !'.split(' '));

class GrsFallback extends Error {}
const grsFallback = () => { throw new GrsFallback('fallback'); };

function grsTokenize(s, ps) {
  const segs = [];
  let seg = { words: [], redirs: [] };
  let w = null;
  let pend = null;
  const heredocs = [];
  let i = 0;
  const n = s.length;
  const word = () => (w = w || { text: '', raw: '', dynamic: false, glob: false, quoted: false });
  const flush = () => {
    if (!w) return;
    const cur = w; w = null;
    if (!pend) { seg.words.push(cur); return; }
    const p = pend; pend = null;
    if (p.kind === 'heredoc') { heredocs.push({ delim: cur.text, strip: p.strip }); return; }
    if (p.kind === 'herestring') { if (GRS_FILE_RE.test(cur.text) || GRS_FILE_RE.test(cur.raw)) grsFallback(); return; }
    if (p.kind === 'dup' && !cur.quoted && /^(\d+|-)$/.test(cur.text)) return;
    seg.redirs.push({ out: p.kind === 'out' || p.kind === 'dup', target: cur });
  };
  const endSeg = () => { flush(); if (pend) grsFallback(); segs.push(seg); seg = { words: [], redirs: [] }; };
  const readHeredocs = () => {
    while (heredocs.length) {
      const h = heredocs.shift();
      let body = '';
      while (i < n) {
        let e = s.indexOf('\n', i);
        if (e < 0) e = n;
        const line = s.slice(i, e);
        i = e + 1;
        if ((h.strip ? line.replace(/^\t+/, '') : line) === h.delim) break;
        body += line + '\n';
      }
      if (GRS_FILE_RE.test(body) || GRS_FILE_RE.test(body.replace(/['"\\`]/g, ''))) grsFallback();
    }
  };
  // 命令替换 $(…) / 反引号：取到匹配的结束位置；内层提到登记表即回退，否则整体并入当前词并标记为动态（code-r1 F3）
  const substEnd = (j, backtick) => {
    let k;
    if (backtick) {
      for (k = j + 1; ; k += 1) {
        if (k >= n) grsFallback();
        if (s[k] === '\\') { k += 1; continue; }
        if (s[k] === '`') { k += 1; break; }
      }
    } else {
      const esc = ps ? '`' : '\\';
      let depth = 0;
      let q = null;
      for (k = j + 1; ; k += 1) {
        if (k >= n) grsFallback();
        const ch = s[k];
        if (q) {
          if (ch === esc && q === '"') { k += 1; continue; }
          if (ch === q) q = null;
          continue;
        }
        if (ch === "'" || ch === '"') { q = ch; continue; }
        if (ch === esc) { k += 1; continue; }
        if (ch === '(') depth += 1;
        else if (ch === ')') { depth -= 1; if (depth === 0) { k += 1; break; } }
      }
    }
    const inner = s.slice(j, k);
    if (GRS_FILE_RE.test(inner) || GRS_FILE_RE.test(inner.replace(/['"\\`]/g, ''))) grsFallback();
    // 替换内部实际执行的命令同样按命令词与写入候选判定：执行包装、分组、去向无法确定等即回退（code-r2 F3）
    grsJudge(grsTokenize(backtick ? s.slice(j + 1, k - 1) : s.slice(j + 2, k - 1), ps), ps);
    return k;
  };
  const redirectStart = () => {
    if (w && !w.quoted && (/^\d+$/.test(w.raw) || (ps && w.raw === '*'))) w = null; else flush();
    if (pend) grsFallback();
  };
  while (i < n) {
    const c = s[i];
    const d = s[i + 1];
    if (c === ' ' || c === '\t' || c === '\r') { flush(); i += 1; continue; }
    if (c === '\n') { endSeg(); i += 1; readHeredocs(); continue; }
    if (c === '#' && !w) {
      if (ps && s[i - 1] === '<') grsFallback();
      const e = s.indexOf('\n', i); i = e < 0 ? n : e; continue;
    }
    if (c === "'") {
      word(); w.quoted = true;
      let j = i + 1;
      for (;;) {
        if (j >= n) grsFallback();
        if (s[j] === "'") { if (ps && s[j + 1] === "'") { w.text += "'"; j += 2; continue; } break; }
        w.text += s[j]; j += 1;
      }
      w.raw += s.slice(i, j + 1); i = j + 1; continue;
    }
    if (c === '"') {
      word(); w.quoted = true;
      const esc = ps ? '`' : '\\';
      let j = i + 1;
      for (;;) {
        if (j >= n) grsFallback();
        const ch = s[j];
        if (ch === esc && j + 1 < n) { w.text += s[j + 1]; j += 2; continue; }
        if (ch === '"') break;
        if ((!ps && ch === '`') || (ch === '$' && s[j + 1] === '(')) { const e = substEnd(j, ch === '`'); w.dynamic = true; w.text += s.slice(j, e); j = e; continue; }
        if (ch === '$') w.dynamic = true;
        w.text += ch; j += 1;
      }
      w.raw += s.slice(i, j + 1); i = j + 1; continue;
    }
    if (c === (ps ? '`' : '\\')) {
      if (d === '\n') { i += 2; continue; }
      word(); w.quoted = true; w.text += d || ''; w.raw += c + (d || ''); i += 2; continue;
    }
    if (ps && c === '@' && !w && (d === "'" || d === '"')) {
      const end = s.indexOf('\n' + d + '@', i + 2);
      if (end < 0) grsFallback();
      const body = s.slice(i + 2, end);
      if (GRS_FILE_RE.test(body) || GRS_FILE_RE.test(body.replace(/['"`]/g, ''))) grsFallback();
      word(); w.quoted = true; w.text += body; w.raw += s.slice(i, end + 3); i = end + 3; continue;
    }
    if ((!ps && c === '`') || (c === '$' && d === '(')) {
      const e = substEnd(i, c === '`');
      word(); w.dynamic = true; w.text += s.slice(i, e); w.raw += s.slice(i, e); i = e; continue;
    }
    if ((!ps && c === '`') || c === '(' || c === ')' || c === '{' || c === '}') grsFallback();
    if (c === ';') { endSeg(); i += 1; continue; }
    if (c === '|') { endSeg(); i += (d === '|' || (!ps && d === '&')) ? 2 : 1; continue; }
    if (c === '&') {
      if (d === '&') { endSeg(); i += 2; continue; }
      if (!ps && d === '>') { redirectStart(); pend = { kind: 'out' }; i += s[i + 2] === '>' ? 3 : 2; continue; }
      if (ps && !w && seg.words.length === 0) { i += 1; continue; }
      endSeg(); i += 1; continue;
    }
    if (c === '>') {
      redirectStart();
      let j = i + 1;
      if (s[j] === '>') j += 1;
      else if (!ps && s[j] === '|') j += 1;
      if (s[j] === '&') { pend = { kind: 'dup' }; j += 1; } else pend = { kind: 'out' };
      i = j; continue;
    }
    if (c === '<') {
      if (ps) grsFallback();
      redirectStart();
      if (d === '<') {
        if (s[i + 2] === '<') { pend = { kind: 'herestring' }; i += 3; }
        else if (s[i + 2] === '-') { pend = { kind: 'heredoc', strip: true }; i += 3; }
        else { pend = { kind: 'heredoc', strip: false }; i += 2; }
      } else if (d === '>') { pend = { kind: 'out' }; i += 2; }
      else if (d === '&') { pend = { kind: 'in' }; i += 2; }
      else if (d === '(') grsFallback();
      else { pend = { kind: 'in' }; i += 1; }
      continue;
    }
    word();
    if (c === '$') { if (d === '(') grsFallback(); w.dynamic = true; }
    if (c === '*' || c === '?' || c === '[') w.glob = true;
    if (c === '~' && w.raw === '') w.dynamic = true;
    w.text += c; w.raw += c; i += 1;
  }
  endSeg();
  readHeredocs();
  return segs;
}

function grsCommandWord(seg, ps) {
  for (const w of seg.words) {
    if (!ps && /^[A-Za-z_][A-Za-z0-9_]*\+?=/.test(w.raw)) continue;
    const name = w.text.split(/[\\/]/).pop().toLowerCase();
    const base = name === '.' ? name : name.replace(/\.exe$/, '').replace(/[\d.]+$/, '');
    return { word: w, names: [name, base] };
  }
  return null;
}

function grsJudge(segs, ps) {
  const kw = ps ? GRS_KW_PS : GRS_KW_BASH;
  // $null 只在 PowerShell 中是丢弃目标；Bash 中是普通变量，按无法确定处理（code-r1 F1）
  const undetermined = t => (t.dynamic || t.glob) && !(ps && /^\$null$/i.test(t.text));
  for (const seg of segs) {
    const cw = grsCommandWord(seg, ps);
    if (cw) {
      if (cw.word.dynamic) grsFallback();
      if (cw.names.some(x => GRS_EXEC.has(x) || kw.has(x))) grsFallback();
      if (cw.names.some(x => GRS_WRITE.has(x))) {
        // 写类命令的普通参数不适用 $null 例外，只要是动态词或通配即回退（code-r2 F1）
        for (const a of seg.words.slice(seg.words.indexOf(cw.word) + 1)) if (a.dynamic || a.glob) grsFallback();
      }
    }
    for (const r of seg.redirs) if (r.out && undetermined(r.target)) grsFallback();
  }
  for (const seg of segs) {
    const cw = grsCommandWord(seg, ps);
    if (cw && cw.names.some(x => GRS_WRITE.has(x))) {
      const text = seg.words.map(x => x.text).concat(seg.redirs.map(r => r.target.text)).join(' ');
      if (GRS_FILE_RE.test(text)) return 'hit';
    }
    for (const r of seg.redirs) if (r.out && GRS_END_RE.test(r.target.text)) return 'hit';
  }
  return 'miss';
}

/** 按段判定的结论：hit / miss / fallback（同 guard-check 内嵌脚本输出）。 */
function gatedRegistrySegmentsVerdict(trimmed, platform = process.platform) {
  const ps = platform === 'win32';
  try {
    return grsJudge(grsTokenize(trimmed, ps), ps);
  } catch {
    return 'fallback';
  }
}

/** 文本识别 ①：第 1 步不含登记表文件名即不命中；回退时按引入前的整条命令规则判定。 */
function gatedRegistryTextHit(trimmed, platform = process.platform) {
  const dequoted = trimmed.replace(/['"\\`]/g, '');
  if (!GRS_FILE_RE.test(trimmed) && !GRS_FILE_RE.test(dequoted)) return false;
  const verdict = gatedRegistrySegmentsVerdict(trimmed, platform);
  if (verdict === 'hit') return true;
  if (verdict === 'miss') return false;
  return GATED_WRITE_RE.test(trimmed);
}

/** 可确定写入或删除已配置门禁登记表的 shell 命令判定；不相关返回 null。 */
function gatedRegistryShellVerdict(root, trimmed, platform = process.platform) {
  if (!registryHasGates(root)) return null;
  const registry = path.resolve(root, ...GATED_REGISTRY_REL.split('/'));
  const textHit = gatedRegistryTextHit(trimmed, platform);
  const engineHit = !textHit && platform !== 'win32'
    && engineWriteTargets(root, trimmed).some(p => path.resolve(root, p) === registry);
  if (!textHit && !engineHit) return null;
  return {
    decision: 'deny',
    reason: `⛔ 部署门禁配置受保护：${GATED_REGISTRY_REL} 已配置晋级 / 审批门禁（promote_from / require_approval），是部署门禁策略来源，不允许经 shell 写入、移动或删除（不适用 guard.exempt，活跃提案也不能放行）。\n\n命令：${trimmed.slice(0, 200)}\n\n如需调整门禁，请由用户自行编辑该文件；不要用对话中的口头同意替代。`,
  };
}

// ── 事后检查引擎接线（spec/pretooluse-guard.md「Bash / PowerShell 判定顺序（事前轻判 + 事后检查）」）──────
const ENGINE_MISSING = '事后检查引擎缺失';

/** 引擎位置：runtime 同目录部署副本 → 项目内部署路径 → 源码布局（plugin-cursor/hooks → plugin/bin）。 */
function findEnginePath(root) {
  const candidates = [path.join(__dirname, ENGINE_FILE), path.join(root, ...ENGINE_REL.split('/'))];
  if (path.basename(path.dirname(__dirname)) === 'plugin-cursor') {
    candidates.push(path.resolve(__dirname, '..', '..', 'plugin', 'bin', 'guard-post-check.cjs'));
  }
  return candidates.find(candidate => {
    try { return fs.statSync(candidate).isFile(); } catch { return false; }
  }) || null;
}

function insideGitWorkTree(root) {
  const result = cp.spawnSync('git', ['-C', root, 'rev-parse', '--is-inside-work-tree'], { encoding: 'utf8', timeout: 20000 });
  return !result.error && result.status === 0 && result.stdout.trim() === 'true';
}

/**
 * git 判据（launched 由调用方判断）：项目根在 git 工作树内、git 可执行、事后检查引擎存在且可加载。
 * 生效返回 { git: true, root, enginePath, engine, gctx }；否则 { git: false, why }。
 */
function detectGuardMode(root) {
  if (!insideGitWorkTree(root)) return { git: false, why: '项目根不在 git 工作树内或 git 不可执行' };
  const enginePath = findEnginePath(root);
  if (!enginePath) return { git: false, why: ENGINE_MISSING };
  let engine;
  try {
    engine = require(enginePath);
  } catch {
    return { git: false, why: ENGINE_MISSING };
  }
  if (!engine || typeof engine.protectVerdict !== 'function') return { git: false, why: ENGINE_MISSING };
  const gctx = engine.gitContext(root);
  if (!gctx) return { git: false, why: '项目根不在 git 工作树内或 git 不可执行' };
  return { git: true, root, enginePath, engine, gctx };
}

/** 以 Claude 形态的 hook 输入调用引擎子命令（--host cursor：恢复命令使用 Cursor 引擎路径）。 */
function runEngine(guardMode, args, input) {
  const result = cp.spawnSync(process.execPath, [guardMode.enginePath, ...args, '--host', 'cursor'], {
    cwd: guardMode.root,
    input: JSON.stringify(input),
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: guardMode.root, OPENLOGOS_GUARD_HOST: 'cursor' },
    timeout: 120000,
    maxBuffer: 64 * 1024 * 1024,
  });
  return { status: result.error ? null : result.status, stdout: result.stdout || '', stderr: result.stderr || '' };
}

/** Cursor 事件 → 引擎输入（tool_use_id 只在有可靠关联键时给出；缺失时引擎建立匿名记录）。 */
function engineShellInput(hookEventName, command, platform, event = {}) {
  const input = {
    hook_event_name: hookEventName,
    tool_name: platform === 'win32' ? 'PowerShell' : 'Bash',
    tool_input: { command },
    session_id: event.conversationId || null,
  };
  const key = event.key !== undefined ? event.key : callKey({ ...event, command });
  if (key) input.tool_use_id = key;
  return input;
}

function hasOpenRecords(root) {
  try {
    return fs.readdirSync(path.join(root, ...RUNTIME_REL.split('/'), 'guard-records'))
      .some(name => name.endsWith('.json') && !name.includes('.tmp-'));
  } catch {
    return false;
  }
}

/** 受保护判定（is_protected）：git 判据生效时由引擎 protectVerdict 判定（与 Claude 共用同一实现与测试向量）。 */
function protectedVerdictFor(guardMode, rawPath) {
  const relative = guardMode.engine.relOfRoot(guardMode.root, rawPath.replace(/\\/g, '/'));
  const verdict = guardMode.engine.protectVerdict(guardMode.engine.makeProtectCtx(guardMode.gctx), relative);
  return { ...verdict, relative };
}

/**
 * 受保护判定的对外入口（共享测试向量 UT-S09-404 驱动）：git 判据生效时为引擎十步判定；
 * 非 git 回落时为不可豁免项 → 白名单 → guard.exempt → 其余受保护（step 'fallback'）。
 */
function isProtectedPath(root, rawPath) {
  const guardMode = detectGuardMode(root);
  if (guardMode.git) return { mode: 'git', ...protectedVerdictFor(guardMode, rawPath) };
  const relative = resolveCandidate(root, rawPath.replace(/\\/g, '/'));
  const hard = nonExemptableVerdict(relative);
  if (hard) return { mode: 'fallback', protected: true, step: hard.step, reason: hard.reason, relative };
  if (isWhitelistedPath(relative)) return { mode: 'fallback', protected: false, step: 5, reason: '白名单', relative };
  if (isDefaultExemptPath(root, relative)) return { mode: 'fallback', protected: false, step: 6, reason: 'guard.exempt', relative };
  return { mode: 'fallback', protected: true, step: 'fallback', reason: '非 git 回落：不在白名单与 guard.exempt 内', relative };
}

const IGNORE_HINT_DIRS = new Set(['node_modules', 'dist', 'build', 'out', 'target', 'coverage', '.next', '.nuxt',
  'vendor', '.venv', 'venv', '__pycache__', '.cache', 'tmp']);

function gitDenyFacts(state, verdict, command) {
  const lines = [
    denyFacts(state, verdict.relative),
    `Reason: 命中原因：${verdict.reason}`,
    `Command: ${command.slice(0, 200)}`,
  ];
  if (String(verdict.step) === '10' && IGNORE_HINT_DIRS.has(verdict.relative.split('/')[0])) {
    lines.push('如该目录不应入库，可执行 `openlogos ignore add <pattern>`；该命令会改变保护范围，须经宿主原生审批由用户批准。');
  }
  return lines.join('\n');
}

/** win32（PowerShell）可确定写入目标：重定向与写入段的结构化目标；变量 / 子表达式 / 通配 / 数组目标交给事后检查。 */
function windowsDeterminableTargets(trimmed, root = process.cwd()) {
  const stripped = trimmed.replace(/'[^']*'/g, "''").replace(/"[^"]*"/g, '""');
  const merged = stripped.replace(/[0-9*]?>&[0-9]/g, '');
  const raw = [];
  for (const match of merged.matchAll(/[0-9*]?>>?\s*([^\s;|&<>]*)/g)) {
    if (!/^(\$null|nul)$/i.test(match[1])) raw.push(match[1]);
  }
  const segments = merged.split(/&&|\|\||;|\||&/).map(segment => segment.trim().split('>')[0].trim()).filter(Boolean);
  for (const segment of segments.filter(wsSegmentIsWrite)) {
    const extracted = WS_COPY_WORD.test(segment.split(/\s+/)[0] || '') ? wsCopyGitTargets(segment, root) : wsSegmentTargets(segment);
    if (extracted) raw.push(...extracted);
  }
  return raw.map(target => target.replace(/^["']|["']$/g, '')).filter(target => target !== '' && !WS_UNPARSEABLE.test(target));
}

/**
 * git 判据下 PowerShell 复制段（Copy-Item / cp / copy）的写入目标（与引擎 cpTargets、guard-check ws_copy_git_targets
 * 同口径）：源只被读取，不算写入目标；目标取 -Destination，或位置实参中的目标（未以 -Path / -LiteralPath 命名源时为
 * 第二个位置实参，否则为第一个）。目标是目录（以 / 或 \ 结尾，或判定时已存在的目录）时写入 目标/<源末段>，
 * 否则目标本身即写入路径。目标或源无法确定时不输出，交给事后检查。非 git 回落仍按 wsSegmentTargets 的全量实参口径。
 */
function wsCopyGitTargets(segment, root = process.cwd()) {
  const tokens = segment.split(/\s+/).filter(Boolean).slice(1);
  const unquote = token => token.replace(/^["']|["']$/g, '');
  let next = null;
  let dest = null;
  let namedSource = false;
  const positional = [];
  const sources = [];
  for (const token of tokens) {
    if (next === 'dest') { dest = token; next = null; continue; }
    if (next === 'src') { sources.push(token); next = null; continue; }
    if (next === 'value') { next = null; continue; }
    if (/^-destination$/i.test(token)) { next = 'dest'; continue; }
    if (/^-(path|literalpath)$/i.test(token)) { next = 'src'; namedSource = true; continue; }
    if (/^-(filter|include|exclude|credential|fromsession|tosession)$/i.test(token)) { next = 'value'; continue; }
    if (token.startsWith('-')) continue;
    positional.push(token);
  }
  if (dest === null) {
    if (namedSource) dest = positional[0] ?? null;
    else {
      if (positional.length) sources.push(positional[0]);
      dest = positional[1] ?? null;
    }
  }
  if (dest === null) return [];
  dest = unquote(dest);
  if (dest === '' || WS_UNPARSEABLE.test(dest)) return [];
  const dir = dest.replace(/\\/g, '/');
  let isDir = dir.endsWith('/');
  if (!isDir) {
    try { isDir = fs.statSync(path.resolve(root, dir)).isDirectory(); } catch { isDir = false; }
  }
  if (!isDir) return [dest];
  const out = [];
  for (const raw of sources) {
    const source = unquote(raw);
    if (source === '' || WS_UNPARSEABLE.test(source)) continue;
    const leaf = source.replace(/\\/g, '/').replace(/\/+$/, '').split('/').pop();
    if (!leaf || leaf === '.' || leaf === '..') continue;
    out.push(`${dir.replace(/\/+$/, '')}/${leaf}`);
  }
  return out;
}

/**
 * git 判据生效、launched、无活跃提案时的事前轻判：独立 git / openlogos 调用放行（有未关闭记录时 snapshot --rebase-only）；
 * 独立形态的引擎 restore 调用放行且不拍快照；可确定写入目标受保护 → deny；只读命令放行不拍快照；其余放行并拍快照。
 * 快照失败（整体状态采集失败）返回 null，由调用方按非 git 回落判定。
 */
function decideShellGit(root, trimmed, platform, guardMode, state, event) {
  const engine = guardMode.engine;
  const input = engineShellInput('PreToolUse', trimmed, platform, event);
  const recheck = () => { if (hasOpenRecords(root)) runEngine(guardMode, ['check', '--pre-tool-use'], input); };
  if (engine.independentCall(trimmed).independent) {
    if (hasOpenRecords(root) && runEngine(guardMode, ['snapshot', '--rebase-only'], input).status !== 0) return null;
    return { decision: 'allow', reason: '独立 git / openlogos 调用' };
  }
  if (engine.restoreCall(trimmed, root, 'cursor')) {
    recheck();
    return { decision: 'allow', reason: '独立形态的引擎 restore 调用' };
  }
  const targets = platform === 'win32'
    ? windowsDeterminableTargets(trimmed, root)
    : engine.writeTargets(trimmed, root).map(target => target.path);
  for (const target of targets) {
    const verdict = protectedVerdictFor(guardMode, target);
    if (verdict.protected) return { decision: 'deny', reason: gitDenyFacts(state, verdict, trimmed) };
  }
  if (platform !== 'win32' && engine.readOnlyCall(trimmed)) {
    recheck();
    return { decision: 'allow', reason: '只读命令（不拍快照）' };
  }
  if (runEngine(guardMode, ['snapshot'], input).status !== 0) return null;
  return { decision: 'allow', reason: '事前轻判放行，已为事后检查拍快照' };
}

/** guard 自有状态的可确定写入目标（任何 lifecycle 与提案状态都 deny）；命中返回目标路径。 */
function runtimeShellHit(root, trimmed, platform, guardMode, flags = {}) {
  if (!trimmed.includes('logos')) return null;
  if (platform !== 'win32' && guardMode.engine) {
    try {
      const hits = guardMode.engine.runtimeHits(root, guardMode.engine.writeTargets(trimmed, root));
      return hits.length ? hits[0] : null;
    } catch {
      // 引擎解析异常按引擎不可用处理（cursor-heredoc-redirect-parse code-r1 F3）：落到下方文本识别，保留运行时自有状态保护；
      // 并记下本事件已发生解析异常，后续判定不再启用解析器路径（code-r2 F3）
      flags.engineError = true;
    }
  }
  // PowerShell、引擎不可用或引擎解析异常：按文本保守识别（只会多拦）
  if (trimmed.includes('.openlogos-runtime')
    && /(^|[;&|(`\s])(rm|mv|cp|touch|mkdir|chmod|chown|tee|sed|remove-item|set-content|add-content|out-file|new-item|copy-item|move-item|ri|del|erase|sc|ac|ni)(\s|$)|>/i.test(trimmed)) {
    return `${RUNTIME_REL}/`;
  }
  return null;
}

/**
 * beforeShellExecution 判定（spec/pretooluse-guard.md「Bash / PowerShell 判定顺序」与 Cursor 合同）：
 * ① 保护范围变更受限命令（ask / deny）；② guard 自有状态可确定目标 deny；③ initial 放行；
 * ④ 有活跃提案：沿用既有提案期判定，放行时照常拍快照；⑤ git 判据生效：事前轻判 + 快照；
 * ⑥ 非 git 回落（或快照失败）：既有 shell 判定，引擎缺失时 deny 附带 `openlogos sync` 提示。
 * opts.event：Cursor 事件（关联键来源）；opts.askPolicy：注入受限命令审批实测结论（只能收紧为 deny）。
 */
function decideShell(root, command, platform = process.platform, opts = {}) {
  if (typeof command !== 'string' || command.trim() === '') {
    throw new HookInputError('beforeShellExecution 缺少 command');
  }
  const trimmed = command.trim();
  const scope = scopeChangeVerdict(trimmed, opts.askPolicy);
  if (scope) return scope;
  const gated = gatedRegistryShellVerdict(root, trimmed, platform);
  if (gated) return gated;
  const launched = isLaunched(root);
  const guardMode = launched || trimmed.includes('.openlogos-runtime') ? detectGuardMode(root) : { git: false, why: 'initial' };
  const shellFlags = { engineError: false };
  const runtimeHit = runtimeShellHit(root, trimmed, platform, guardMode, shellFlags);
  if (runtimeHit) {
    const state = readSessionState(root);
    return {
      decision: 'deny',
      reason: `${denyFacts(state, runtimeHit)}\nReason: ${RUNTIME_REL}/ 是 guard 自有状态（执行记录与待报告项），任何状态下都不允许经 shell 直接写入。`,
    };
  }
  if (!launched) return decideShellLegacy(root, trimmed, platform);
  const state = readSessionState(root);
  if (state.slug) {
    // 活跃提案、非 win32：启用解析器路径（cursor-heredoc-redirect-parse，§2.128）；执行目录只取 hook 输入的 cwd
    const cwd = opts.event && typeof opts.event.cwd === 'string' && opts.event.cwd !== '' ? opts.event.cwd : null;
    // 本事件前置检查已发生引擎解析异常时按引擎不可用处理，不启用解析器路径（§2.128.6；code-r2 F3）
    const legacy = decideShellLegacy(root, trimmed, platform, platform === 'win32' || shellFlags.engineError ? null : { cwd });
    if (legacy.decision === 'allow' && guardMode.git && (platform === 'win32' || !crReadOnlyCall(guardMode.engine, trimmed))) {
      runEngine(guardMode, ['snapshot'], engineShellInput('PreToolUse', trimmed, platform, opts.event));
    }
    return legacy;
  }
  if (guardMode.git) {
    const verdict = decideShellGit(root, trimmed, platform, guardMode, state, opts.event);
    if (verdict) return verdict;
  }
  const legacy = decideShellLegacy(root, trimmed, platform);
  if (legacy.decision === 'deny' && guardMode.why === ENGINE_MISSING) {
    legacy.reason += `\n（当前为非 git 回落：${ENGINE_MISSING}；运行 \`openlogos sync\` 补齐事后检查引擎）`;
  }
  return legacy;
}

const EDIT_NOT_BLOCKED_LINE =
  'This edit was NOT blocked. 本次编辑未被阻断（Cursor 文件编辑仅经 afterFileEdit 事后报告，IDE 与 CLI 均无事前阻断；OpenLogos 未接入 Cursor preToolUse），请核查并按需回退。';
const SHELL_NOT_BLOCKED_LINE = '本次 shell 命令已执行，以下改动未被阻断，请核查并按需回滚或先立案。';
const EDIT_REPORT_REL_FILE = '.cursor/openlogos-guard-reports.log';

/**
 * afterFileEdit / afterShellExecution 按 observe-only 声明（输出能否注入 agent 以真实宿主实测为准），
 * 报告的可达通道 = 追加落盘审计日志 + 下一次 sessionStart 注入未处理报告提示。
 */
function appendEditReport(root, report) {
  try {
    const target = path.join(root, ...EDIT_REPORT_REL_FILE.split('/'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.appendFileSync(target, `[${new Date().toISOString()}]\n${report}\n\n`);
  } catch { /* 审计落盘失败不影响 hook 主流程 */ }
}

function pendingEditReportNotice(root) {
  try {
    const target = path.join(root, ...EDIT_REPORT_REL_FILE.split('/'));
    if (!fs.existsSync(target)) return null;
    const content = fs.readFileSync(target, 'utf8');
    const count = (content.match(/OpenLogos guard/g) || []).length;
    if (count === 0) return null;
    return `⚠ 存在 ${count} 条越界编辑 / shell 事后检测报告未处理，见 ${EDIT_REPORT_REL_FILE}（人工核查并按需回退后可删除该文件）`;
  } catch {
    return null;
  }
}

/** afterFileEdit 的范围判定：git 判据生效且无活跃提案时走受保护判定（与 Claude 保护对象一致），否则走既有路径判定。 */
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

function editScope(root, state, filePath) {
  if (!state.slug) {
    const guardMode = detectGuardMode(root);
    if (guardMode.git) {
      const verdict = protectedVerdictFor(guardMode, filePath);
      return {
        relative: verdict.relative,
        decision: verdict.protected ? 'deny' : 'allow',
        reason: verdict.protected ? `受保护内容（命中原因：${verdict.reason}）；请先运行 openlogos change <slug>` : verdict.reason,
      };
    }
  }
  const relative = resolveCandidate(root, filePath);
  return { relative, ...decidePathScope(root, state, relative) };
}

function decideEdit(root, filePath) {
  if (typeof filePath !== 'string' || filePath.trim() === '') {
    throw new HookInputError('afterFileEdit 缺少 file_path');
  }
  if (!isLaunched(root)) return null;
  const state = readSessionState(root);
  // merged-target-protection：编辑命中已合并提案的合并目标且字节已偏离合并结果时事后报告（Cursor 无 preToolUse）
  const mergedHit = state.slug ? mtFindTarget(root, mtTargets(root, state.slug) || [], filePath) : null;
  const drifted = mergedHit ? mtDrifted(root, state.slug, mergedHit.path) : [];
  if (drifted.length > 0) {
    const report = [
      '⚠ OpenLogos guard: merged spec target edited directly (post-check).',
      mtDriftReport(root, state.slug, drifted.map(d => d.path)),
      EDIT_NOT_BLOCKED_LINE,
    ].join('\n');
    appendEditReport(root, report);
    return report;
  }
  const scoped = editScope(root, state, filePath);
  if (scoped.decision === 'allow') return null;
  const report = [
    '⚠ OpenLogos guard: file edit outside allowed scope detected (post-check).',
    `Edited: ${scoped.relative}`,
    `Reason: ${scoped.reason}`,
    `Active change: ${state.slug || 'none'} | Proposal step: ${state.proposalStep || 'none'}`,
    `Allowed scope: ${allowedScopeText(state)}`,
    EDIT_NOT_BLOCKED_LINE,
  ].join('\n');
  appendEditReport(root, report);
  return report;
}

function shellAfterReport(root, body) {
  const report = [
    '⚠ OpenLogos guard（afterShellExecution 事后检查）：',
    body,
    SHELL_NOT_BLOCKED_LINE,
  ].join('\n');
  if (root) appendEditReport(root, report);
  return report;
}

/**
 * afterShellExecution：调用引擎 check 做最终对比（spec「执行记录生命周期」：同一关联键的非后台记录关闭并写墓碑；
 * 无关联键只对比不关闭任何记录；拿不到锁时待报告项写入 pending-spill/）。无变化静默返回 null。
 */
function decideShellAfter(root, event, platform = process.platform) {
  if (typeof event.command !== 'string' || event.command.trim() === '') {
    throw new HookInputError('afterShellExecution 缺少 command');
  }
  const guardMode = detectGuardMode(root);
  if (!guardMode.git) {
    if (guardMode.why === ENGINE_MISSING && isLaunched(root)) {
      return shellAfterReport(root, `事后检查不可用：${ENGINE_MISSING}（${ENGINE_REL}）。请运行 \`openlogos sync\` 补齐事后检查引擎，并人工核查本次命令是否改动了受保护内容。`);
    }
    return null;
  }
  const result = runEngine(guardMode, ['check'], engineShellInput('PostToolUse', event.command.trim(), platform, event));
  if (result.status === 0) return null;
  if (result.status === 2) {
    let body = result.stderr.trim();
    if (!body) {
      try { body = String(JSON.parse(result.stdout).reason || ''); } catch { body = result.stdout.trim(); }
    }
    return shellAfterReport(root, body);
  }
  return shellAfterReport(root, `无法安全判断本次 shell 命令的事后检查结果（引擎退出码 ${result.status === null ? '未知' : result.status}${result.stderr.trim() ? `：${result.stderr.trim().slice(0, 300)}` : ''}），执行记录保持打开，请人工核查。`);
}

function sessionOutput(context) {
  // Cursor sessionStart 消费顶层 additional_context 字段（2026.08.31 真实宿主实测确认；
  // Claude 风格 hookSpecificOutput.additionalContext 不会进入 agent 上下文）。
  return { additional_context: context };
}

/** beforeShellExecution 输出：allow → {permission}；deny → 双消息同为原因；ask → 受限命令的用户 / agent 消息。 */
function shellOutput(result) {
  const output = { permission: result.decision };
  if (result.decision === 'deny') {
    output.user_message = result.reason;
    output.agent_message = result.reason;
  } else if (result.decision === 'ask') {
    output.user_message = result.userMessage;
    output.agent_message = result.agentMessage;
  }
  return output;
}

function editOutput(report) {
  return report === null ? {} : { agent_message: report };
}

const MODE_EVENTS = {
  session: 'sessionStart',
  shell: 'beforeShellExecution',
  'shell-after': 'afterShellExecution',
  edit: 'afterFileEdit',
};

function run(mode, raw, cwd, opts = {}) {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 1024 * 1024) {
    throw new HookInputError('Hook 输入为空或超过 1 MiB 限制');
  }
  const input = JSON.parse(raw);
  const event = normalizeCursorEvent(input);
  const expected = MODE_EVENTS[mode];
  if (event.hookEventName !== expected) {
    throw new HookInputError(`hook_event_name 必须为 ${expected}`);
  }
  const startDir = event.cwd
    || (Array.isArray(event.workspaceRoots) && typeof event.workspaceRoots[0] === 'string' ? event.workspaceRoots[0] : null)
    || cwd;
  const root = findProjectRoot(startDir);
  if (mode === 'session') {
    // CLI/项目不可用时静默降级为空对象，不注入伪状态。
    if (!root) return { output: {}, exitCode: 0 };
    return { output: sessionOutput(sessionContext(root, event.conversationId)), exitCode: 0 };
  }
  if (!root) throw new HookInputError('未找到 logos/logos.config.json');
  const platform = opts.platform || process.platform;
  if (mode === 'shell') {
    const result = decideShell(root, event.command, platform, { event, askPolicy: opts.askPolicy });
    return { output: shellOutput(result), exitCode: result.decision === 'deny' ? 2 : 0 };
  }
  if (mode === 'shell-after') {
    return { output: editOutput(decideShellAfter(root, event, platform)), exitCode: 0 };
  }
  const report = decideEdit(root, event.filePath);
  return { output: editOutput(report), exitCode: 0 };
}

function shellFailure(reason) {
  const message = `OpenLogos Cursor Hook fail-closed：${reason}`;
  return { output: shellOutput({ decision: 'deny', reason: message }), exitCode: 2 };
}

function editFailure(reason, root) {
  const report = [
    '⚠ OpenLogos guard: 无法安全判断本次编辑（fail-closed 报告），请人工核查。',
    `原因：${reason}`,
    EDIT_NOT_BLOCKED_LINE,
  ].join('\n');
  if (root) appendEditReport(root, report);
  return { output: editOutput(report), exitCode: 0 };
}

function shellAfterFailure(reason, root) {
  const report = shellAfterReport(root, `无法安全判断本次 shell 命令是否改动了受保护内容（fail-closed 报告）：${reason}`);
  return { output: editOutput(report), exitCode: 0 };
}

async function main() {
  const mode = process.argv[2];
  if (!Object.prototype.hasOwnProperty.call(MODE_EVENTS, mode)) {
    const failure = shellFailure('入口参数必须是 session、shell、shell-after 或 edit');
    process.stdout.write(JSON.stringify(failure.output) + '\n');
    process.exitCode = failure.exitCode;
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
    process.stderr.write(`OpenLogos Cursor Hook: ${message}\n`);
    const failure = mode === 'edit'
      ? editFailure(message, findProjectRoot(process.cwd()))
      : mode === 'shell-after'
        ? shellAfterFailure(message, findProjectRoot(process.cwd()))
        : mode === 'session'
          ? { output: {}, exitCode: 0 }
          : shellFailure(message);
    process.stdout.write(JSON.stringify(failure.output) + '\n');
    process.exitCode = failure.exitCode;
  }
}

module.exports = {
  mlgContext, mlgInitialOwned, mlgLoadModel, mlgOwnership, mlgParseProject,
  main,
  HookInputError,
  CURSOR_ASK_POLICY,
  GENERATION_KEY_VERIFIED,
  GUARD_STRENGTH_LINE,
  EDIT_NOT_BLOCKED_LINE,
  SHELL_NOT_BLOCKED_LINE,
  EDIT_REPORT_REL_FILE,
  PATH_WHITELIST_PREFIXES,
  callKey,
  classifyScopeCommand,
  decideEdit,
  decidePathScope,
  decideShell,
  gatedRegistrySegmentsVerdict,
  decideShellAfter,
  decideWindowsShell,
  deriveProposalStep,
  detectGuardMode,
  editOutput,
  findEnginePath,
  findProjectRoot,
  isProtectedPath,
  normalizeCursorEvent,
  readSessionState,
  resolveCandidate,
  run,
  sessionContext,
  shellOutput,
};

if (require.main === module) void main();
