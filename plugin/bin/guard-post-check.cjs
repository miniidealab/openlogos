#!/usr/bin/env node
'use strict';
/**
 * OpenLogos guard 事后检查引擎（guard-versioned-content-scope，spec/pretooluse-guard.md
 * 「版本控制内容保护与事后检查（规范性）」）。Node CommonJS，零外部依赖。
 *
 * 子命令：
 *   snapshot [--rebase-only]                 PreToolUse 拍快照（guard-check 调用；含对未关闭记录的补查）
 *   check [--stop|--session-start|--pre-tool-use|--rebase-only]
 *                                            PostToolUse / PostToolUseFailure / Stop / SessionStart / PreToolUse 补查
 *   restore <record_id> -- <path>            按报告记录把单个路径恢复为执行前的原始字节
 *   boundary-start / boundary-end            提案边界（openlogos change 写 guard 文件前 / archive 删 guard 文件前）
 *   classify [--host claude|cursor] [--shell bash|powershell]
 *                                            guard-check 内部使用：独立调用 / restore / 只读 / 可确定写入目标
 *
 * 状态目录 logos/.openlogos-runtime/（.gitignore 托管区块固定忽略）：
 *   guard-records/<id>.json   执行记录          pending-reports.jsonl  待报告项
 *   reported.jsonl            已报告去重表      raw-baseline.json      原始字节基线缓存
 *   state.lock                项目级状态锁      state.lock.reclaim      回收过期锁的互斥
 *   pending-spill/<pid>-<时间戳>.json  拿不到锁时溢出的待报告项
 *   guard-records/<id>.closed 已关闭记录的墓碑（下一次会话开始后清理）
 * 本文件同时导出纯函数（module.exports），供测试在函数层调用真实实现。
 *
 * 仅测试使用的故障注入（默认关闭，生产环境不设置）：
 *   OPENLOGOS_GUARD_TEST_FAULT=throw-before-rename          原子落盘写完临时文件、rename 之前抛错
 *   OPENLOGOS_GUARD_TEST_FAULT=pause-before-rename          同一位置挂起（供测试 kill -9）
 *   OPENLOGOS_GUARD_TEST_FAULT=kill-after-record-writes:<n> 本进程第 n 次执行记录落盘后以 SIGKILL 自终止
 *   OPENLOGOS_GUARD_TEST_FAULT=kill-after-emit              反馈写出后、去重表与送达状态落盘前以 SIGKILL 自终止
 *   OPENLOGOS_GUARD_TEST_FAULT=pause-reclaim:<ms>           回收过期锁时在「判定过期」与「替换锁文件」之间停顿
 *   OPENLOGOS_GUARD_TEST_LOCK_WAIT_MS=<ms>                  覆盖等锁上限（默认 5000）
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const cp = require('child_process');

const RUNTIME_REL = 'logos/.openlogos-runtime';
// OpenLogos 运行时状态（guard-runtime-state-exempt，功能规格 §2.115）：archive-watch 在 Windows 上写协议文件的目录
const OWN_RUNTIME_REL = 'logos/.runtime';
const CONFIG_REL = 'logos/logos.config.json';
const GUARD_FILE_REL = 'logos/.openlogos-guard';
const RESOURCES_REL = 'logos/resources';
const MAX_RETAIN_BYTES = 5 * 1024 * 1024;
const CLAUDE_ENGINE_REL = '.claude/openlogos/bin/guard-post-check.cjs';
const CURSOR_ENGINE_REL = '.cursor/hooks/openlogos-guard-post.cjs';
const LOCK_WAIT_MS = 5000;
const SPILL_DIR = 'pending-spill';
const LOCK_STALE_MS = 30000;
const RECLAIM_ORPHAN_MS = 10 * 60 * 1000;

// 与 plugin/bin/guard-check 的 WHITELIST_PREFIXES 逐项一致（受保护判定第 5 步；已去掉 .gitignore）
const WHITELIST_PREFIXES = [
  'logos/changes/', 'logos/.openlogos-guard', 'logos/logos-project.yaml', '.claude/', '.opencode/', '.codex-plugin/',
  '.cursor/', 'logos/skills/', 'logos/spec/', 'README', 'CLAUDE.md', 'AGENTS.md', 'opencode.json', '.openlogos',
];
// 第三项：环境登记表（environment-registry 决策 C07），只匹配该单个文件
const BUILTIN_EXEMPT = ['logos/resources/reference/', 'logos/resources/verify/baseline-seed-runs/*/staging/', 'logos/environments.yaml'];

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

/* ─────────────────────────── 基础工具 ─────────────────────────── */

/** 可注入时钟（测试以 OPENLOGOS_GUARD_NOW_NS 固定）：纳秒 BigInt。 */
function nowNs() {
  const inj = process.env.OPENLOGOS_GUARD_NOW_NS;
  if (inj && /^\d+$/.test(inj)) return BigInt(inj);
  return BigInt(Date.now()) * 1000000n;
}

/** 测试观测钩子：OPENLOGOS_GUARD_TRACE 指向文件时逐行追加 JSON 事件（git 调用、hash 批次、restore 改名）。 */
function trace(ev) {
  const f = process.env.OPENLOGOS_GUARD_TRACE;
  if (!f) return;
  try { fs.appendFileSync(f, `${JSON.stringify({ pid: process.pid, ...ev })}\n`); } catch { /* 观测失败不影响判定 */ }
}

function sleepMs(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function randTag() {
  return Math.random().toString(36).slice(2, 8);
}

/** 测试故障注入（OPENLOGOS_GUARD_TEST_FAULT，默认关闭）：返回 { kind, arg } 或 null。 */
function testFault() {
  const v = process.env.OPENLOGOS_GUARD_TEST_FAULT;
  if (!v) return null;
  const i = v.indexOf(':');
  return i < 0 ? { kind: v, arg: '' } : { kind: v.slice(0, i), arg: v.slice(i + 1) };
}

/** 原子落盘：同目录临时文件 *.tmp-<pid>-<rand> 写入后 rename 覆盖。 */
function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${randTag()}`;
  fs.writeFileSync(tmp, data);
  const f = testFault();
  if (f && f.kind === 'throw-before-rename') {
    throw new Error(`测试故障注入：${path.basename(file)} rename 之前失败`);
  }
  if (f && f.kind === 'pause-before-rename') {
    trace({ op: 'fault-pause', tmp });
    for (;;) sleepMs(1000); // 等待测试 kill -9
  }
  fs.renameSync(tmp, file);
}

function readJsonl(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf-8'); } catch { return []; }
  const out = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { /* 损坏行跳过 */ }
  }
  return out;
}

function writeJsonl(file, items) {
  writeAtomic(file, items.map(i => JSON.stringify(i)).join('\n') + (items.length ? '\n' : ''));
}

function realpathSafe(p) {
  try { return fs.realpathSync(p); } catch { return path.resolve(p); }
}

function lstatSafe(p) {
  try { return fs.lstatSync(p, { bigint: true }); } catch { return null; }
}

function toPosix(p) {
  return p.split(path.sep).join('/');
}

/* ─────────────────────────── git 调用 ─────────────────────────── */

function runGit(root, args, opts = {}) {
  const ev = { op: 'git', args };
  if (args.includes('--stdin-paths') && typeof opts.input === 'string') ev.paths = opts.input.split('\n').filter(Boolean);
  trace(ev);
  const r = cp.spawnSync('git', ['-C', root, '-c', 'core.quotePath=false', ...args], {
    input: opts.input, maxBuffer: 1024 * 1024 * 1024, env: opts.env || process.env, timeout: opts.timeout || 120000,
  });
  return {
    status: r.error ? null : r.status,
    stdout: r.stdout || Buffer.alloc(0),
    stderr: r.stderr ? r.stderr.toString('utf-8') : '',
  };
}

function gitText(root, args, opts) {
  const r = runGit(root, args, opts);
  return r.status === 0 ? r.stdout.toString('utf-8') : null;
}

function splitZ(buf) {
  return buf.toString('utf-8').split('\0').filter(Boolean);
}

/* ─────────────────────────── 项目根与 git 上下文 ─────────────────────────── */

function hasConfig(dir) {
  try { return fs.statSync(path.join(dir, CONFIG_REL)).isFile(); } catch { return false; }
}

/** 项目根：CLAUDE_PROJECT_DIR（在场但不是 OpenLogos 项目 → null）→ cwd 向上查找 → 引擎托管位置反推。 */
function findRoot() {
  const env = process.env.CLAUDE_PROJECT_DIR;
  if (env) return hasConfig(env) ? realpathSafe(env) : null;
  let d = process.cwd();
  for (;;) {
    if (hasConfig(d)) return realpathSafe(d);
    const up = path.dirname(d);
    if (up === d) break;
    d = up;
  }
  const here = path.dirname(__filename);
  for (const c of [path.resolve(here, '..', '..', '..'), path.resolve(here, '..', '..')]) {
    if (hasConfig(c)) return realpathSafe(c);
  }
  return null;
}

/** 项目根相对路径（与 guard-check 的 node 归一化分支同口径：最深已存在祖先 realpath，越界为 ../ 前缀）。 */
function relOfRoot(root, p) {
  const abs = path.isAbsolute(p) ? p : path.join(root, p);
  let anc = abs;
  const tail = [];
  while (anc && !fs.existsSync(anc)) {
    const parsed = path.parse(anc);
    if (anc === parsed.root) break;
    tail.push(path.basename(anc));
    anc = path.dirname(anc);
  }
  let realAnc = anc;
  try { realAnc = fs.realpathSync(anc); } catch { /* 保持原样 */ }
  const realP = tail.length ? path.join(realAnc, ...tail.reverse()) : realAnc;
  let rel = path.relative(realpathSafe(root), realP);
  if (rel.startsWith('..')) {
    const rel2 = path.relative(root, abs);
    if (!rel2.startsWith('..')) rel = rel2;
  }
  if (path.isAbsolute(rel)) rel = `../${rel}`;
  rel = toPosix(rel);
  return rel === '' ? '.' : rel;
}

/**
 * 按目录项定位的项目根相对路径（restore 等以报告路径定位目录项的场合）：只归一化父目录（最深已存在祖先 realpath），
 * 最后一级目录项本身不解析——它被换成符号链接时仍指向报告中的那个路径。父目录 realpath 后须位于项目根之内，
 * 父目录含逃逸到项目外的符号链接时返回 null（不做词法回退）。
 */
function entryRelOfRoot(root, p) {
  const abs = path.resolve(root, p);
  if (abs === path.parse(abs).root) return null;
  const base = path.basename(abs);
  let anc = path.dirname(abs);
  const tail = [];
  while (!fs.existsSync(anc)) {
    if (anc === path.parse(anc).root) break;
    tail.push(path.basename(anc));
    anc = path.dirname(anc);
  }
  let realAnc;
  try { realAnc = fs.realpathSync(anc); } catch { return null; }
  const parent = tail.length ? path.join(realAnc, ...tail.reverse()) : realAnc;
  const prel = toPosix(path.relative(realpathSafe(root), parent));
  if (prel === '..' || prel.startsWith('../') || path.isAbsolute(prel)) return null;
  return prel === '' ? base : `${prel}/${base}`;
}

/** 位于项目根之内时返回相对路径，否则 null。 */
function insideRoot(root, abs) {
  const rel = toPosix(path.relative(realpathSafe(root), realpathSafe(abs)));
  if (rel === '' || rel === '..' || rel.startsWith('../') || path.isAbsolute(rel)) return null;
  return rel;
}

/**
 * git 判据上下文：项目根在 git 工作树内且 git 可执行时返回 { root, gitDirsAbs, gitDirsRel, excludesRel, hooksPathRel }，
 * 否则 null（非 git：引擎不做任何事后检查）。
 */
function gitContext(root) {
  const out = gitText(root, ['rev-parse', '--is-inside-work-tree', '--absolute-git-dir', '--path-format=absolute',
    '--git-common-dir', '--path-format=absolute', '--show-toplevel']);
  if (out === null) return null;
  const lines = out.split('\n');
  if (lines[0] !== 'true') return null;
  const gitDir = lines[1];
  const commonDir = lines[2];
  const top = lines[3] || root;
  const gitDirsAbs = [];
  const gitDirsRel = [];
  for (const d of [gitDir, commonDir]) {
    if (!d || gitDirsAbs.includes(d)) continue;
    gitDirsAbs.push(d);
    const r = insideRoot(root, d);
    if (r !== null && !gitDirsRel.includes(r)) gitDirsRel.push(r);
  }
  const cfgPath = (key) => {
    const v = gitText(root, ['config', '--path', '--get', key]);
    if (v === null) return null;
    const t = v.replace(/\n$/, '');
    if (!t) return null;
    return path.isAbsolute(t) ? t : path.join(top, t);
  };
  const ex = cfgPath('core.excludesFile');
  const hp = cfgPath('core.hooksPath');
  return {
    root,
    gitDirsAbs,
    gitDirsRel,
    excludesRel: ex ? insideRoot(root, ex) : null,
    hooksPathRel: hp ? insideRoot(root, hp) : null,
  };
}

function guardFileExists(root) {
  try { return fs.statSync(path.join(root, GUARD_FILE_REL)).isFile(); } catch { return false; }
}

/* ─────────────────────────── guard.exempt ─────────────────────────── */

/** 条目合法返回 null；非法返回原因（与 guard-check exempt_entry_invalid_reason 同口径）。 */
function exemptInvalidReason(e) {
  if (e === '' || e === '/' || e === '*') return '空串、/ 或单独 *';
  if (e.includes('\\')) return '含反斜杠';
  if (e.startsWith('/') || /^[A-Za-z]:/.test(e)) return '绝对路径';
  const body = e.endsWith('/') ? e.slice(0, -1) : e;
  if (!body) return '空路径';
  if (`/${body}/`.includes('//')) return '含空段';
  const segs = body.split('/');
  for (const s of segs) {
    if (s === '' || s === '.' || s === '..') return '含 . / .. / 空段';
    if (s !== '*' && s.includes('*')) return '* 须独占一个路径段';
    if (s === '.gitignore') return '忽略规则来源（.gitignore）不可豁免';
  }
  if (body === '*') return '单独 *';
  if (segs[0] === '.git') return 'git 元数据（.git）不可豁免';
  if (body === RUNTIME_REL || body.startsWith(`${RUNTIME_REL}/`)) return `guard 自有状态（${RUNTIME_REL}/）不可豁免`;
  if (body === CONFIG_REL) return `${CONFIG_REL} 不可豁免`;
  return null;
}

/** 读取 guard.exempt：缺省 → 内置默认；显式数组按原样；损坏 → []（不回落内置默认）。 */
function loadExempt(root) {
  const warnings = [];
  let d;
  try {
    d = JSON.parse(fs.readFileSync(path.join(root, CONFIG_REL), 'utf-8'));
  } catch (e) {
    if (e && e.code === 'ENOENT') return { entries: BUILTIN_EXEMPT.slice(), status: 'default', warnings };
    warnings.push(`${CONFIG_REL} 配置异常（无法解析），guard.exempt 视为 []`);
    return { entries: [], status: 'corrupt', warnings };
  }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return { entries: [], status: 'corrupt', warnings };
  if (!Object.prototype.hasOwnProperty.call(d, 'guard')) return { entries: BUILTIN_EXEMPT.slice(), status: 'default', warnings };
  const g = d.guard;
  if (!g || typeof g !== 'object' || Array.isArray(g)) return { entries: [], status: 'corrupt', warnings };
  if (!Object.prototype.hasOwnProperty.call(g, 'exempt')) return { entries: BUILTIN_EXEMPT.slice(), status: 'default', warnings };
  if (!Array.isArray(g.exempt)) return { entries: [], status: 'corrupt', warnings };
  const entries = [];
  for (const it of g.exempt) {
    if (typeof it !== 'string' || /[\n\r\t\0]/.test(it)) { warnings.push('guard.exempt 非法条目已跳过（不是字符串）'); continue; }
    const why = exemptInvalidReason(it);
    if (why) { warnings.push(`guard.exempt 非法条目已跳过：${it}（${why}）`); continue; }
    entries.push(it);
  }
  return { entries, status: 'explicit', warnings };
}

/** 完整段匹配；以 / 结尾匹配目录本身及后代；* 恰好匹配一个满足标识符约束的路径段。 */
function exemptMatches(e, rel) {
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

/* ─────────────────────────── 受保护判定（is_protected，JS 同口径实现） ─────────────────────────── */

function makeProtectCtx(gctx) {
  return { ...gctx, exempt: loadExempt(gctx.root).entries, mlg: mlgLoadModel(gctx.root) };
}

/**
 * git 判据下 initial_owned 的目录枚举（spec「归属判定」目录目标第 2 条）：复用快照候选采集，
 * 只计受保护候选；目录下有 git 元数据 / core.hooksPath 候选或采集失败时不豁免。
 */
function mlgGitOpts(pctx) {
  return {
    enumerate: (dir) => {
      try {
        if (!pctx.mlgCands) pctx.mlgCands = collectCandidates(pctx);
      } catch {
        return null;
      }
      const out = [];
      for (const [rel, cand] of pctx.mlgCands) {
        if (!rel.startsWith(`${dir}/`)) continue;
        if (cand.hint === 'meta' || cand.hint === 'hookspath') return null;
        out.push(rel);
      }
      return out;
    },
    isProtected: rel => verdictFor(pctx, rel, pctx.mlgCands.get(rel)).protected,
    // 受保护判定第 2–4 步（自有状态、保护范围来源含 core.excludesFile、git 元数据）在模块一步之前返回，按步号识别
    nonExemptable: (rel) => {
      const v = verdictFor(pctx, rel, pctx.mlgCands.get(rel));
      return v.protected && [2, 3, 4].includes(v.step);
    },
  };
}

/** protectVerdict 的模块生命周期一步：仅归属 initial 模块的目标不保护（混合生命周期项目才可能命中）。 */
function mlgUnprotected(pctx, rel) {
  if (pctx.mlg === undefined) pctx.mlg = mlgLoadModel(pctx.root);
  return !!(pctx.mlg && pctx.mlg.hasInitial && mlgInitialOwned(pctx.mlg, rel, mlgGitOpts(pctx)));
}

function hasSymlinkComponent(root, rel) {
  let walk = root;
  for (const seg of rel.split('/')) {
    walk = path.join(walk, seg);
    const st = lstatSafe(walk);
    if (!st) return false;
    if (st.isSymbolicLink()) return true;
  }
  return false;
}

/**
 * 十步判定（spec「受保护判定」）。hint 由批量扫描给出已知的 git 状态（tracked / untracked / ignored），
 * 缺省时逐路径查询 git；查询失败按受保护处理。返回 { protected, step, reason }。
 */
function protectVerdict(pctx, rel, hint) {
  const P = (step, reason) => ({ protected: true, step, reason });
  const U = (step, reason) => ({ protected: false, step, reason });
  if (rel === '..' || rel.startsWith('../')) return U(1, '项目根之外');
  if (rel === RUNTIME_REL || rel.startsWith(`${RUNTIME_REL}/`)) return P(2, `guard 自有状态（${RUNTIME_REL}/）`);
  const base = rel.split('/').pop();
  if (base === '.gitignore') return P(3, '忽略规则来源（.gitignore）');
  if (rel === CONFIG_REL) return P(3, `保护范围来源（${CONFIG_REL}）`);
  for (const gd of pctx.gitDirsRel) if (rel === `${gd}/info/exclude`) return P(3, '忽略规则来源（info/exclude）');
  if (pctx.excludesRel && rel === pctx.excludesRel) return P(3, '忽略规则来源（core.excludesFile）');
  for (const gd of pctx.gitDirsRel) if (rel === gd || rel.startsWith(`${gd}/`)) return P(4, 'git 元数据');
  if (pctx.excludesRel !== undefined && mlgUnprotected(pctx, rel)) return U('M', '仅归属 initial 模块（按模块生命周期判定）');
  if (WHITELIST_PREFIXES.some(p => rel.startsWith(p))) return U(5, '白名单');
  const dotted = `/${rel}/`;
  if (!dotted.includes('//') && !dotted.includes('/./') && !dotted.includes('/../')
    && pctx.exempt.some(e => exemptMatches(e, rel)) && !hasSymlinkComponent(pctx.root, rel)) {
    return U(6, 'guard.exempt');
  }
  if (rel === RESOURCES_REL || rel.startsWith(`${RESOURCES_REL}/`)) return P(7, '规格目录（logos/resources/）');
  if (hint === 'tracked') return P(8, '已跟踪');
  if (hint !== 'untracked' && hint !== 'ignored') {
    const r = runGit(pctx.root, ['--literal-pathspecs', 'ls-files', '--error-unmatch', '--', rel]);
    if (r.status === 0) return P(8, '已跟踪');
    if (r.status !== 1) return P(8, 'git 查询失败（ls-files），按受保护处理');
  }
  if (hint !== 'untracked' && !hasSymlinkComponent(pctx.root, rel)) {
    if (hint === 'ignored') return U(9, '被 git 忽略且未跟踪');
    const r = runGit(pctx.root, ['check-ignore', '-q', '--', rel]);
    if (r.status === 0) return U(9, '被 git 忽略且未跟踪');
    if (r.status !== 1) return P(9, 'git 查询失败（check-ignore），按受保护处理');
  }
  return P(10, '未被忽略的新文件');
}

/* ─────────────────────────── shell 命令解析（Bash 语法，引号感知） ─────────────────────────── */

/**
 * 解析为段序列：{ words: Word[], redirects: Redirect[], sep, nested }。
 * Word = { text, dynamic（含变量 / 命令替换）, glob（引号外通配或花括号）, tilde, quoted }。
 * violations 依出现顺序记录「独立调用」切段规则下的违规记号：| > < $( ` ( ) & << 换行。
 * 命令替换、子 shell 与反引号的内部命令解析为 nested 段（只用于提取写入目标）。
 */
function parseShell(src) {
  const segments = [];
  const violations = [];
  const heredocs = [];
  let pos = 0;

  const skipHeredocs = () => {
    while (heredocs.length) {
      const h = heredocs.shift();
      for (;;) {
        if (pos >= src.length) return;
        let end = src.indexOf('\n', pos);
        if (end < 0) end = src.length;
        let line = src.slice(pos, end);
        pos = end + 1;
        if (h.strip) line = line.replace(/^\t+/, '');
        if (line === h.delim) break;
      }
    }
  };

  const parseDollar = (w, list) => {
    const d = src[pos + 1];
    if (d === '(') {
      w.dynamic = true;
      violations.push('$(');
      if (src[pos + 2] === '(') {
        // 算术展开：按括号深度跳过
        let depth = 0;
        let i = pos + 1;
        for (; i < src.length; i++) {
          if (src[i] === '(') depth++;
          else if (src[i] === ')') { depth--; if (depth === 0) break; }
        }
        w.text += src.slice(pos, i + 1);
        pos = i + 1;
        return;
      }
      w.text += '$(…)';
      pos += 2;
      list(')', true);
      return;
    }
    if (d === '{') {
      let depth = 0;
      let i = pos + 1;
      for (; i < src.length; i++) {
        if (src[i] === '{') depth++;
        else if (src[i] === '}') { depth--; if (depth === 0) break; }
      }
      w.dynamic = true;
      w.text += src.slice(pos, i + 1);
      pos = i + 1;
      return;
    }
    const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(pos + 1));
    if (m) { w.dynamic = true; w.text += `$${m[0]}`; pos += 1 + m[0].length; return; }
    if (d !== undefined && /[0-9@*#?$!-]/.test(d)) { w.dynamic = true; w.text += `$${d}`; pos += 2; return; }
    w.text += '$';
    pos += 1;
  };

  const parseDouble = (w, list) => {
    w.quoted = true;
    pos += 1;
    while (pos < src.length) {
      const c = src[pos];
      const d = src[pos + 1];
      if (c === '"') { pos += 1; return; }
      if (c === '\\' && d !== undefined && '$`"\\\n'.includes(d)) { if (d !== '\n') w.text += d; pos += 2; continue; }
      if (c === '$') { parseDollar(w, list); continue; }
      if (c === '`') { w.dynamic = true; violations.push('`'); pos += 1; list('`', true); continue; }
      w.text += c;
      pos += 1;
    }
  };

  const list = (term, nested) => {
    let seg = { words: [], redirects: [], sep: null, nested };
    let word = null;
    let pending = null;
    const ensure = () => {
      if (word === null) word = { text: '', dynamic: false, glob: false, tilde: false, quoted: false };
      return word;
    };
    const flush = () => {
      if (word === null) return;
      if (pending) {
        pending.target = word;
        if (pending.heredoc) heredocs.push({ delim: word.text, strip: pending.op === '<<-' });
        seg.redirects.push(pending);
        pending = null;
      } else seg.words.push(word);
      word = null;
    };
    const endSeg = (sep) => {
      flush();
      if (pending) { seg.redirects.push(pending); pending = null; }
      if (seg.words.length || seg.redirects.length) segments.push(seg);
      seg = { words: [], redirects: [], sep, nested };
    };
    while (pos < src.length) {
      const c = src[pos];
      const d = src[pos + 1];
      if (term === '`' && c === '`') { pos += 1; endSeg(null); return; }
      if (term === ')' && c === ')') { pos += 1; endSeg(null); return; }
      if (c === ' ' || c === '\t') { flush(); pos += 1; continue; }
      if (c === '\n') { violations.push('\n'); endSeg('\n'); pos += 1; skipHeredocs(); continue; }
      if (c === '#' && word === null) { while (pos < src.length && src[pos] !== '\n') pos += 1; continue; }
      if (c === '\\') {
        if (d === '\n') { pos += 2; continue; }
        const w = ensure();
        if (d !== undefined) w.text += d;
        pos += 2;
        continue;
      }
      if (c === "'") {
        const w = ensure();
        w.quoted = true;
        pos += 1;
        while (pos < src.length && src[pos] !== "'") { w.text += src[pos]; pos += 1; }
        pos += 1;
        continue;
      }
      if (c === '"') { parseDouble(ensure(), list); continue; }
      if (c === '$') { parseDollar(ensure(), list); continue; }
      if (c === '`') { ensure().dynamic = true; violations.push('`'); pos += 1; list('`', true); continue; }
      if (c === '&' && d === '&') { endSeg('&&'); pos += 2; continue; }
      if (c === '|' && d === '|') { endSeg('||'); pos += 2; continue; }
      if (c === ';') { endSeg(';'); pos += d === ';' ? 2 : 1; continue; }
      if (c === '|') { violations.push('|'); endSeg('|'); pos += d === '&' ? 2 : 1; continue; }
      if (c === '&' && d === '>') {
        flush();
        if (pending) { seg.redirects.push(pending); pending = null; }
        const op = src[pos + 2] === '>' ? '&>>' : '&>';
        violations.push('>');
        pending = { op, fd: null, target: null, out: true };
        pos += op.length;
        continue;
      }
      if (c === '&') { violations.push('&'); endSeg('&'); pos += 1; continue; }
      if (c === '>' || c === '<') {
        let fd = null;
        if (word !== null && /^\d+$/.test(word.text) && !word.quoted && !word.dynamic) { fd = word.text; word = null; } else flush();
        if (pending) { seg.redirects.push(pending); pending = null; }
        let op;
        if (c === '>') {
          op = d === '>' ? '>>' : d === '|' ? '>|' : d === '&' ? '>&' : '>';
          violations.push('>');
          pos += op.length;
          if (op === '>&') {
            let q = pos;
            while (src[q] === ' ' || src[q] === '\t') q += 1;
            const m = /^(\d+|-)(?=[\s;&|<>)`]|$)/.exec(src.slice(q));
            if (m) { pos = q + m[0].length; continue; }
          }
          pending = { op, fd, target: null, out: true };
        } else {
          if (d === '<' && src[pos + 2] === '<') { op = '<<<'; violations.push('<<'); }
          else if (d === '<' && src[pos + 2] === '-') { op = '<<-'; violations.push('<<'); }
          else if (d === '<') { op = '<<'; violations.push('<<'); }
          else if (d === '>') { op = '<>'; violations.push('<'); }
          else if (d === '&') { op = '<&'; violations.push('<'); }
          else { op = '<'; violations.push('<'); }
          pos += op.length;
          if (op === '<&') {
            let q = pos;
            while (src[q] === ' ' || src[q] === '\t') q += 1;
            const m = /^(\d+|-)(?=[\s;&|<>)`]|$)/.exec(src.slice(q));
            if (m) { pos = q + m[0].length; continue; }
          }
          pending = { op, fd, target: null, out: op === '<>', heredoc: op === '<<' || op === '<<-' };
        }
        continue;
      }
      if (c === '(') { violations.push('('); endSeg('('); pos += 1; list(')', true); continue; }
      if (c === ')') { violations.push(')'); endSeg(')'); pos += 1; continue; }
      const w = ensure();
      if (!w.quoted && w.text === '' && c === '~') w.tilde = true;
      if ('*?[{'.includes(c)) w.glob = true;
      w.text += c;
      pos += 1;
    }
    endSeg(null);
  };

  list(null, false);
  return { segments, violations };
}

function firstWordName(seg) {
  const w = seg.words[0];
  if (!w || w.dynamic) return null;
  return w.text;
}

/** 独立 git / openlogos 调用（spec「独立 git / openlogos 调用豁免」切段规则）：返回 { independent, violation }。 */
function independentCall(cmd) {
  const p = parseShell(cmd);
  if (p.violations.length) return { independent: false, violation: p.violations[0] };
  let core = false;
  for (const s of p.segments) {
    const name = firstWordName(s);
    if (s.redirects.length) return { independent: false, violation: '>' };
    if (name !== 'git' && name !== 'openlogos' && name !== 'cd') {
      return { independent: false, violation: s.words[0] ? s.words[0].text : '' };
    }
    if (name !== 'cd') core = true;
  }
  if (!core) return { independent: false, violation: null };
  return { independent: true, violation: null };
}

/** 复合调用中含 git / openlogos 段（反馈提示「拆成单独调用后重试」）。 */
function compoundGitOrOpenlogos(cmd) {
  if (!cmd) return false;
  if (independentCall(cmd).independent) return false;
  return parseShell(cmd).segments.some(s => {
    const n = firstWordName(s);
    return n === 'git' || n === 'openlogos';
  });
}

function engineWordAccepted(word, root, host) {
  const t = word.text;
  if (host === 'cursor') {
    if (word.dynamic) return false;
    return t === CURSOR_ENGINE_REL || t === `./${CURSOR_ENGINE_REL}` || t === path.join(root, CURSOR_ENGINE_REL)
      || t === path.join(realpathSafe(root), CURSOR_ENGINE_REL);
  }
  if (t === `$CLAUDE_PROJECT_DIR/${CLAUDE_ENGINE_REL}` || t === `\${CLAUDE_PROJECT_DIR}/${CLAUDE_ENGINE_REL}`) return true;
  if (word.dynamic) return false;
  const cands = [path.join(root, CLAUDE_ENGINE_REL), path.join(realpathSafe(root), CLAUDE_ENGINE_REL)];
  if (process.env.CLAUDE_PROJECT_DIR) cands.push(path.join(process.env.CLAUDE_PROJECT_DIR, CLAUDE_ENGINE_REL));
  return cands.includes(t);
}

/** 独立形态的引擎 restore 调用（R9a）：允许 cd 前缀段，restore 须为唯一非 cd 段且引擎路径为托管路径。 */
function restoreCall(cmd, root, host = 'claude') {
  const p = parseShell(cmd);
  if (p.violations.length) return null;
  const non = [];
  for (const s of p.segments) {
    if (s.redirects.length) return null;
    if (firstWordName(s) === 'cd') { if (s.words.length > 2) return null; continue; }
    non.push(s);
  }
  if (non.length !== 1) return null;
  const w = non[0].words;
  if (w.length !== 6) return null;
  if (w[0].dynamic || w[0].text !== 'node') return null;
  if (!engineWordAccepted(w[1], root, host)) return null;
  if (w[2].text !== 'restore' || w[4].text !== '--') return null;
  if ([w[2], w[3], w[4], w[5]].some(x => x.dynamic || x.glob)) return null;
  return { recordId: w[3].text, path: w[5].text };
}

// 只读快照优化名单：只读、不执行其他命令、不写文件（find / awk / sed / sort / tee 等可写，不在此列）
const READONLY_COMMANDS = new Set([
  'ls', 'cat', 'grep', 'egrep', 'fgrep', 'head', 'tail', 'wc', 'pwd', 'which', 'type', 'echo', 'printf', 'test', '[',
  'true', 'false', 'uname', 'sw_vers', 'whoami', 'id', 'printenv', 'env', 'realpath', 'readlink', 'basename', 'dirname',
  'diff', 'cmp', 'cut', 'tr', 'nl', 'stat', 'du', 'df', 'jq',
]);

/** 只读命令：单段、无重定向 / 管道 / 复合 / 命令替换 / 后台符，首词在只读名单（env 仅限无参数）。 */
function readOnlyCall(cmd) {
  const p = parseShell(cmd);
  if (p.violations.length || p.segments.length !== 1) return false;
  const s = p.segments[0];
  if (s.nested || s.redirects.length) return false;
  const name = firstWordName(s);
  if (!name || !READONLY_COMMANDS.has(name)) return false;
  if (name === 'env' && s.words.length !== 1) return false;
  return true;
}

const PATH_COMMANDS = new Set(['rm', 'cp', 'mv', 'mkdir', 'touch', 'chmod', 'chown']);

function determinable(w) {
  return !!w && !w.dynamic && !w.glob && !w.tilde && w.text !== '' && !w.text.includes('\n');
}

/**
 * git 判据下 cp 的写入目标（源只被读取，不算写入目标；非 git 回落由 guard-check / Cursor 既有判定保持全量实参口径）：
 * - `-t DIR` / `--target-directory[=]DIR`：全部位置实参都是源，写入 DIR/<源的末段>；
 * - 否则最后一个位置实参是目标：它是目录（以 / 结尾、判定时已存在的目录，或有多个源）时写入 目标/<源的末段>，
 *   否则目标本身就是写入路径（`-T` 强制按文件处理）。
 * 按「目标目录/源末段」逐一判定而不是判定目录本身：只判定真正被写入的目录项，不会因目录已跟踪而误拦
 * 写入被忽略文件的复制（如 `cp a.log src/`，*.log 被忽略）。目标或某个源无法确定时，对应写入交给事后检查。
 */
function cpTargets(args, resolve) {
  let afterDD = false;
  let skipNext = false;
  let tdirWord = null;
  let tdirSeen = false;
  let noTargetDir = false;
  const pos = [];
  for (let i = 0; i < args.length; i++) {
    const w = args[i];
    if (skipNext) { skipNext = false; continue; }
    if (!afterDD && !w.dynamic && w.text === '--') { afterDD = true; continue; }
    if (!afterDD && !w.dynamic && w.text.length > 1 && w.text.startsWith('-')) {
      if (w.text === '-t' || w.text === '--target-directory') { tdirSeen = true; tdirWord = args[i + 1] || null; skipNext = true; }
      else if (w.text.startsWith('--target-directory=')) { tdirSeen = true; tdirWord = { ...w, text: w.text.slice('--target-directory='.length) }; }
      else if (/^-[A-Za-z]*t./.test(w.text) && !w.text.startsWith('--')) {
        // 组合短选项中 t 之后的剩余部分即目录（如 -rtDIR）；无法可靠拆分时视为目标不可确定
        tdirSeen = true;
        const m = /^-[A-Za-z]*?t(.+)$/.exec(w.text);
        tdirWord = m ? { ...w, text: m[1] } : null;
      } else if (/^-[A-Za-z]*t$/.test(w.text)) { tdirSeen = true; tdirWord = args[i + 1] || null; skipNext = true; }
      else if (w.text === '-S' || w.text === '--suffix') skipNext = true;
      else if (w.text === '-T' || w.text === '--no-target-directory' || (/^-[A-Za-z]+$/.test(w.text) && w.text.includes('T'))) noTargetDir = true;
      continue;
    }
    pos.push(w);
  }
  const out = [];
  const into = (dirWord, sources) => {
    const dir = dirWord ? resolve(dirWord) : null;
    if (!dir) return; // 目标目录不可确定：交给事后检查
    for (const src of sources) {
      if (!determinable(src)) continue; // 源不可确定 → 写入的目录项不可确定：交给事后检查
      const leaf = path.basename(src.text.replace(/\/+$/, ''));
      if (!leaf || leaf === '.' || leaf === '..') continue;
      out.push(path.join(dir, leaf));
    }
  };
  if (tdirSeen) { into(tdirWord, pos); return out; }
  if (pos.length < 2) return out; // 缺少目标实参：cp 自身会报错，不写入
  const dest = pos[pos.length - 1];
  const sources = pos.slice(0, -1);
  const destAbs = resolve(dest);
  if (!destAbs) return out;
  let isDir = false;
  if (!noTargetDir) {
    isDir = sources.length > 1 || /\/$/.test(dest.text);
    if (!isDir) { try { isDir = fs.statSync(destAbs).isDirectory(); } catch { isDir = false; } }
  }
  if (isDir) into(dest, sources);
  else out.push(destAbs);
  return out;
}

/**
 * 事前可确定的写入目标（spec「Bash / PowerShell 判定顺序」第 6 步）：重定向目标与
 * rm / mv / mkdir / touch / chmod / chown 的路径实参、cp 的目标（见 cpTargets，源不算写入目标）；cd 段改变后续相对路径的基准，
 * 基准不可确定时后续相对目标视为不可确定。返回 [{ path（绝对）, op }]。
 */
function writeTargets(cmd, root) {
  const p = parseShell(cmd);
  const targets = [];
  let base = root;
  let nestedBase = root;
  let prevNested = false;
  const resolveT = (w, b) => {
    if (!determinable(w)) return null;
    if (path.isAbsolute(w.text)) return w.text;
    if (b === null) return null;
    return path.resolve(b, w.text);
  };
  for (const s of p.segments) {
    if (s.nested && !prevNested) nestedBase = base;
    prevNested = s.nested;
    const cur = s.nested ? nestedBase : base;
    let effective = cur;
    for (const r of s.redirects) {
      if (!r.out || !r.target) continue;
      const t = resolveT(r.target, cur);
      if (t) targets.push({ path: t, op: 'redirect' });
    }
    const words = s.words.slice();
    while (words.length && !words[0].dynamic && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0].text)) words.shift();
    if (words.length && !words[0].dynamic && !words[0].glob) {
      const name = path.basename(words[0].text);
      if (name === 'cd' && words[0].text === 'cd') {
        const arg = words[1];
        if (!arg) effective = os.homedir();
        else if (!determinable(arg) || arg.text === '-') effective = null;
        else effective = path.isAbsolute(arg.text) ? arg.text : (cur === null ? null : path.resolve(cur, arg.text));
      } else if (name === 'cp') {
        for (const t of cpTargets(words.slice(1), w => resolveT(w, cur))) targets.push({ path: t, op: 'cp' });
      } else if (PATH_COMMANDS.has(name)) {
        let afterDD = false;
        let skipFirst = name === 'chmod' || name === 'chown';
        let skipNext = false;
        let nextIsPath = false;
        for (const w of words.slice(1)) {
          if (skipNext) { skipNext = false; continue; }
          if (nextIsPath) { nextIsPath = false; const t = resolveT(w, cur); if (t) targets.push({ path: t, op: name }); continue; }
          if (!afterDD && !w.dynamic && w.text === '--') { afterDD = true; continue; }
          if (!afterDD && !w.dynamic && w.text.length > 1 && w.text.startsWith('-')) {
            if (name === 'mkdir' && (w.text === '-m' || w.text === '--mode')) skipNext = true;
            else if (name === 'mv' && (w.text === '-t' || w.text === '--target-directory')) nextIsPath = true;
            else if (name === 'mv' && w.text.startsWith('--target-directory=')) {
              const t = resolveT({ ...w, text: w.text.slice('--target-directory='.length) }, cur);
              if (t) targets.push({ path: t, op: name });
            } else if (name === 'mv' && (w.text === '-S' || w.text === '--suffix')) skipNext = true;
            continue;
          }
          if (skipFirst) { skipFirst = false; continue; }
          const t = resolveT(w, cur);
          if (t) targets.push({ path: t, op: name });
        }
      }
    }
    if (s.nested) nestedBase = effective; else base = effective;
  }
  return targets;
}

/** guard 自有状态目录命中：目标在运行时目录内，或 rm / mv / chmod / chown 作用于其祖先目录。 */
function runtimeHits(root, targets) {
  const hits = [];
  for (const t of targets) {
    const rel = relOfRoot(root, t.path);
    if (rel === RUNTIME_REL || rel.startsWith(`${RUNTIME_REL}/`)) { hits.push(t.path); continue; }
    if (['rm', 'mv', 'chmod', 'chown'].includes(t.op) && (rel === '.' || RUNTIME_REL.startsWith(`${rel}/`))) hits.push(t.path);
  }
  return hits;
}

/* ─────────────────────────── 原始字节摘要与基线缓存 ─────────────────────────── */

function statSig(st) {
  return { size: String(st.size), mtime_ns: String(st.mtimeNs), ino: String(st.ino), ctime_ns: String(st.ctimeNs) };
}

function typeOf(st) {
  if (st.isSymbolicLink()) return 'symlink';
  if (st.isDirectory()) return 'dir';
  if (st.isFile()) return 'file';
  return null;
}

/** 批量计算原始字节 blob oid（--no-filters）；write 时写入对象库。单个失败的路径不出现在结果中。 */
function hashFiles(root, rels, write) {
  const out = new Map();
  const ok = rels.filter(r => !r.includes('\n'));
  if (!ok.length) return out;
  const base = ['hash-object', ...(write ? ['-w'] : []), '--no-filters'];
  const r = runGit(root, [...base, '--stdin-paths'], { input: `${ok.join('\n')}\n` });
  if (r.status === 0) {
    const lines = r.stdout.toString('utf-8').split('\n').filter(Boolean);
    if (lines.length === ok.length) { ok.forEach((p, i) => out.set(p, lines[i].trim())); return out; }
  }
  for (const p of ok) {
    const r1 = runGit(root, [...base, '--', p]);
    if (r1.status === 0) out.set(p, r1.stdout.toString('utf-8').trim());
  }
  return out;
}

/** 符号链接以链接目标文本计算 blob（写入对象库，恢复时以临时链接 + rename 重建）。 */
function hashSymlink(root, rel, write = true) {
  let target;
  try { target = fs.readlinkSync(path.join(root, rel)); } catch { return null; }
  const r = runGit(root, ['hash-object', ...(write ? ['-w'] : []), '--stdin'], { input: target });
  return r.status === 0 ? r.stdout.toString('utf-8').trim() : null;
}

function cachePath(root) {
  return path.join(root, RUNTIME_REL, 'raw-baseline.json');
}

function loadCache(root) {
  try {
    const c = JSON.parse(fs.readFileSync(cachePath(root), 'utf-8'));
    if (c && c.version === 1 && c.tracked && c.extra) return c;
  } catch { /* 首次建立 */ }
  return { version: 1, tracked: {}, extra: {} };
}

function saveCache(root, cache) {
  writeAtomic(cachePath(root), JSON.stringify(cache));
}

/** stat 签名一致且 mtime 早于记录时刻（racy 规避）才复用缓存摘要。 */
function cacheHit(entry, sig, type, needWrite) {
  if (!entry || entry.type !== type) return false;
  if (entry.size !== sig.size || entry.mtime_ns !== sig.mtime_ns || entry.ino !== sig.ino || entry.ctime_ns !== sig.ctime_ns) return false;
  if (!(BigInt(entry.mtime_ns) < BigInt(entry.recorded_at_ns))) return false;
  if (needWrite && !entry.written) return false;
  return true;
}

/* ─────────────────────────── 快照扫描 ─────────────────────────── */

function walkFiles(root, absDir, out) {
  let names;
  try { names = fs.readdirSync(absDir); } catch { return; }
  for (const n of names) {
    const abs = path.join(absDir, n);
    const st = lstatSafe(abs);
    if (!st) continue;
    if (st.isDirectory()) walkFiles(root, abs, out);
    else if (st.isFile() || st.isSymbolicLink()) out.push(abs);
  }
}

/**
 * 候选路径与已知 git 状态：全部已跟踪文件（原始字节基线缓存覆盖全部已跟踪文件）、未跟踪未忽略文件、
 * logos/resources/ 下被忽略的文件、任意层级被忽略的 .gitignore（含被忽略目录之内的）、logos/logos.config.json、项目内 core.excludesFile、
 * git 元数据（git 目录与项目内 common dir 下的 config、info/**、hooks/**，项目内 core.hooksPath）。
 * 运行时目录一律排除。
 */
function collectCandidates(gctx) {
  const root = gctx.root;
  const cands = new Map();
  const add = (rel, hint, extra = {}) => {
    if (!rel || rel === RUNTIME_REL || rel.startsWith(`${RUNTIME_REL}/`)) return;
    if (!cands.has(rel)) cands.set(rel, { hint, ...extra });
  };
  const staged = runGit(root, ['ls-files', '-z', '-s']);
  if (staged.status !== 0) throw new Error(`git ls-files 失败：${staged.stderr}`);
  for (const line of splitZ(staged.stdout)) {
    const m = /^(\d+) ([0-9a-f]+) (\d)\t(.*)$/s.exec(line);
    if (!m || m[1] === '160000') continue;
    add(m[4], 'tracked', { indexOid: m[2], indexMode: m[1] });
  }
  const others = runGit(root, ['ls-files', '-z', '-o', '--exclude-standard']);
  if (others.status !== 0) throw new Error(`git ls-files -o 失败：${others.stderr}`);
  for (const p of splitZ(others.stdout)) if (!p.endsWith('/')) add(p, 'untracked');
  const ignoredTop = runGit(root, ['ls-files', '-z', '-o', '-i', '--exclude-standard', '--directory']);
  if (ignoredTop.status !== 0) throw new Error(`git ls-files -i 失败：${ignoredTop.stderr}`);
  let resourcesIgnored = false;
  for (const p of splitZ(ignoredTop.stdout)) {
    if (p.endsWith('/')) {
      if (`${RESOURCES_REL}/`.startsWith(p) || p.startsWith(`${RESOURCES_REL}/`)) resourcesIgnored = true;
      continue;
    }
    if (p.startsWith(`${RESOURCES_REL}/`)) resourcesIgnored = true;
  }
  // 任意层级的忽略规则来源（C14）：被忽略的 .gitignore 独立收集，包括被忽略目录（dist/、node_modules/ 等）之内的。
  // 用 git 自身的遍历（glob pathspec）而不是 find：口径与 git 一致（不进入嵌套仓库 / 子模块），只输出 .gitignore，
  // 不把被忽略目录的全部内容展开进候选。
  const globEnv = { ...process.env };
  delete globEnv.GIT_LITERAL_PATHSPECS; // 字面 pathspec 模式会让 :(glob) 失效
  const ignoredRules = runGit(root, ['ls-files', '-z', '-o', '-i', '--exclude-standard', '--', ':(glob)**/.gitignore'], { env: globEnv });
  if (ignoredRules.status !== 0) throw new Error(`git ls-files 忽略规则来源失败：${ignoredRules.stderr}`);
  for (const p of splitZ(ignoredRules.stdout)) if (p.split('/').pop() === '.gitignore') add(p, 'ignored');
  if (resourcesIgnored) {
    const res = runGit(root, ['ls-files', '-z', '-o', '-i', '--exclude-standard', '--', RESOURCES_REL]);
    if (res.status !== 0) throw new Error(`git ls-files 规格目录失败：${res.stderr}`);
    for (const p of splitZ(res.stdout)) if (!p.endsWith('/')) add(p, 'ignored');
  }
  add(CONFIG_REL, 'ignored');
  if (gctx.excludesRel) add(gctx.excludesRel, 'ignored');
  for (const d of gctx.gitDirsAbs) {
    const files = [path.join(d, 'config')];
    walkFiles(root, path.join(d, 'info'), files);
    walkFiles(root, path.join(d, 'hooks'), files);
    for (const f of files) {
      const rel = insideRoot(root, f);
      if (rel !== null) add(rel, 'meta');
    }
  }
  if (gctx.hooksPathRel && !gctx.gitDirsRel.some(g => gctx.hooksPathRel === g || gctx.hooksPathRel.startsWith(`${g}/`))) {
    const files = [];
    walkFiles(root, path.join(root, gctx.hooksPathRel), files);
    for (const f of files) {
      const rel = insideRoot(root, f);
      if (rel !== null) add(rel, 'hookspath');
    }
  }
  return cands;
}

function verdictFor(pctx, rel, cand) {
  if (cand.hint === 'hookspath') return { protected: true, step: 4, reason: 'git 元数据（core.hooksPath）' };
  const hint = cand.hint === 'meta' ? undefined : cand.hint;
  return protectVerdict(pctx, rel, hint);
}

/**
 * 扫描当前状态：返回 { states: Map<rel, State>（仅受保护路径）, cache }。
 * State = { exists, type, digest, raw_oid, recoverable, mode, tracked, size, mtime_ns, ino, ctime_ns }。
 * 已跟踪文件全部进入原始字节基线缓存（stat 签名增量），其余受保护候选按同一规则缓存。
 */
function scanProject(pctx, cacheIn) {
  const root = pctx.root;
  const cache = cacheIn || loadCache(root);
  const cands = collectCandidates(pctx);
  const recordedAt = nowNs();
  const next = { version: 1, tracked: {}, extra: {} };
  const states = new Map();
  const pend = { small: [], big: [], links: [] };
  const work = [];
  for (const [rel, cand] of cands) {
    const tracked = cand.hint === 'tracked';
    const v = verdictFor(pctx, rel, cand);
    if (!v.protected && !tracked) continue;
    const st = lstatSafe(path.join(root, rel));
    if (!st) continue;
    const type = typeOf(st);
    if (!type) continue;
    if (type === 'dir' && !tracked) continue;
    const sig = statSig(st);
    const mode = Number(st.mode & 0o7777n);
    const item = { rel, cand, tracked, protected: v.protected, type, sig, mode, oid: null, written: false };
    work.push(item);
    if (type === 'dir') continue;
    const bucket = tracked ? cache.tracked : cache.extra;
    const big = type === 'file' && st.size > BigInt(MAX_RETAIN_BYTES);
    const prev = bucket[rel];
    if (cacheHit(prev, sig, type, !big)) { item.oid = prev.raw_oid; item.written = prev.written; continue; }
    if (type === 'symlink') pend.links.push(item);
    else if (big) pend.big.push(item);
    else pend.small.push(item);
  }
  const small = hashFiles(root, pend.small.map(i => i.rel), true);
  for (const i of pend.small) { i.oid = small.get(i.rel) || null; i.written = !!i.oid; }
  const big = hashFiles(root, pend.big.map(i => i.rel), false);
  for (const i of pend.big) { i.oid = big.get(i.rel) || null; i.written = false; }
  for (const i of pend.links) { i.oid = hashSymlink(root, i.rel, true); i.written = !!i.oid; }
  let changed = pend.small.length + pend.big.length + pend.links.length > 0;
  for (const i of work) {
    if (i.type !== 'dir' && i.oid) {
      const bucket = i.tracked ? next.tracked : next.extra;
      const prev = (i.tracked ? cache.tracked : cache.extra)[i.rel];
      const reused = prev && prev.raw_oid === i.oid && cacheHit(prev, i.sig, i.type, false);
      bucket[i.rel] = {
        ...i.sig, type: i.type, mode: i.mode, raw_oid: i.oid, written: i.written,
        recorded_at_ns: reused ? prev.recorded_at_ns : String(recordedAt),
      };
    }
    if (!i.protected) continue;
    // 运行时状态不进入受保护状态（快照条目、比对与报告都看不到它）；原始字节基线缓存照旧维护
    if (isOwnRuntimeState(pctx, i.rel)) continue;
    let digest;
    let recoverable;
    if (i.type === 'dir') { digest = 'dir'; recoverable = false; }
    else if (!i.oid) { digest = `unreadable:${i.sig.size}:${i.sig.mtime_ns}`; recoverable = false; }
    else {
      digest = i.oid;
      recoverable = i.written || (i.tracked && i.cand.indexOid === i.oid);
    }
    states.set(i.rel, {
      exists: true, type: i.type, digest, raw_oid: i.oid || null, recoverable, mode: i.mode, tracked: i.tracked, ...i.sig,
    });
  }
  if (!changed) {
    changed = Object.keys(next.tracked).length !== Object.keys(cache.tracked).length
      || Object.keys(next.extra).length !== Object.keys(cache.extra).length;
  }
  return { states, cache: next, cacheChanged: changed };
}

/**
 * 事后检查筛去的 OpenLogos 运行时状态（§2.115.2）：字面路径 logos/.runtime 或其后代，
 * 但保护范围来源（任意层级 .gitignore、git 目录下 info/exclude、项目内 core.excludesFile）与 git 元数据除外——
 * 它们按受保护判定第 3、4 步照常采集与报告。只用于事后环节；共用候选采集与事前判定不调用它。
 */
function isOwnRuntimeState(ctx, rel) {
  if (typeof rel !== 'string' || (rel !== OWN_RUNTIME_REL && !rel.startsWith(`${OWN_RUNTIME_REL}/`))) return false;
  if (rel.split('/').pop() === '.gitignore') return false;
  for (const gd of (ctx && ctx.gitDirsRel) || []) {
    if (rel === gd || rel.startsWith(`${gd}/`)) return false;
  }
  if (ctx && ctx.excludesRel && rel === ctx.excludesRel) return false;
  // 项目内 core.hooksPath 目录同属 git 元数据（快照覆盖范围第 5 条），照常采集与报告（code-r1 F1）
  if (ctx && ctx.hooksPathRel && (rel === ctx.hooksPathRel || rel.startsWith(`${ctx.hooksPathRel}/`))) return false;
  return true;
}

/**
 * 持锁操作中的运行时状态筛除只使用调用方已成功解析的 git 上下文，不在操作中途重新查询（code-r2 F1）：
 * 没有上下文（git 查询失败）时不做任何筛除——无从识别例外（保护范围来源、项目内 core.hooksPath 等元数据）时
 * 待判项与去重条目原样保留，待之后取得上下文的持锁操作再判定。
 */
const canFilterRuntime = ctx => !!(ctx && Array.isArray(ctx.gitDirsRel));

/** 单路径当前状态（不写对象库）：用于覆盖范围之外的路径与 restore 前置校验。 */
function statePath(root, rel) {
  const st = lstatSafe(path.join(root, rel));
  if (!st) return { exists: false };
  const type = typeOf(st);
  const sig = statSig(st);
  const mode = Number(st.mode & 0o7777n);
  if (type === 'dir') return { exists: true, type, digest: 'dir', raw_oid: null, recoverable: false, mode, ...sig };
  if (type === 'symlink') {
    const oid = hashSymlink(root, rel, false);
    return { exists: true, type, digest: oid || `unreadable:${sig.size}:${sig.mtime_ns}`, raw_oid: oid, recoverable: false, mode, ...sig };
  }
  if (type === 'file') {
    const oid = hashFiles(root, [rel], false).get(rel) || null;
    return { exists: true, type, digest: oid || `unreadable:${sig.size}:${sig.mtime_ns}`, raw_oid: oid, recoverable: false, mode, ...sig };
  }
  return { exists: true, type: 'other', digest: 'other', raw_oid: null, recoverable: false, mode, ...sig };
}

/** 记录条目只留判定与恢复所需字段（stat 签名由缓存承担）。 */
function entryOf(s) {
  return { exists: true, type: s.type, digest: s.digest, raw_oid: s.raw_oid, recoverable: s.recoverable, mode: s.mode, tracked: !!s.tracked };
}

/**
 * 变化判定（原始字节）：基线条目 vs 当前状态；新增 / 删除 / 类型变化 / 摘要变化。类型变化按 git 文件模式理解：
 * 普通文件的执行位变化（100644 ↔ 100755）摘要不变时记为 type 并附 exec_change；git 不记录的其他权限位变化不计入。
 * 基线中有、当前覆盖范围中没有的路径（被忽略、被移出覆盖）按磁盘实况单独计算。
 */
function diffStates(root, baseEntries, states, memo) {
  const changes = [];
  const paths = new Set([...Object.keys(baseEntries), ...states.keys()]);
  for (const p of [...paths].sort()) {
    const b = baseEntries[p];
    let c = states.get(p);
    if (!c && b) {
      if (memo && memo.has(p)) c = memo.get(p);
      else { c = statePath(root, p); if (memo) memo.set(p, c); }
      if (!c.exists) c = null;
    }
    if (!b && !c) continue;
    if (b && !c) { changes.push({ path: p, change: 'deleted', before: b, after: { exists: false } }); continue; }
    if (!b && c) { changes.push({ path: p, change: 'added', before: { exists: false }, after: c }); continue; }
    if (b.type !== c.type) { changes.push({ path: p, change: 'type', before: b, after: c }); continue; }
    const ex = execChange(root, b, c);
    if (b.digest !== c.digest) changes.push({ path: p, change: 'modified', before: b, after: c, ...(ex ? { exec_change: ex } : {}) });
    else if (ex) changes.push({ path: p, change: 'type', before: b, after: c, exec_change: ex });
  }
  return changes;
}

/**
 * git 文件模式（100644 / 100755）：普通文件按属主执行位区分，与 git 记录口径一致；其他权限位（如 0600）git 不记录。
 * 非普通文件或缺少 mode 返回 null。
 */
function gitFileMode(s) {
  if (!s || !s.exists || s.type !== 'file' || typeof s.mode !== 'number') return null;
  return s.mode & 0o100 ? '100755' : '100644';
}

const fileModeMemo = new Map();
/** 仓库是否记录执行位（core.fileMode，缺省 true）。 */
function trackFileMode(root) {
  if (!fileModeMemo.has(root)) {
    const v = gitText(root, ['config', '--bool', '--get', 'core.fileMode']);
    fileModeMemo.set(root, !(v !== null && v.trim() === 'false'));
  }
  return fileModeMemo.get(root);
}

/** 执行位变化（spec「类型变化」按 git 文件模式理解）：返回 { from, to } 或 null。 */
function execChange(root, b, c) {
  const from = gitFileMode(b);
  const to = gitFileMode(c);
  if (!from || !to || from === to || !trackFileMode(root)) return null;
  return { from, to };
}

/* ─────────────────────────── 运行时状态：锁、记录、待报告与去重 ─────────────────────────── */

const rtPath = (root, ...p) => path.join(root, RUNTIME_REL, ...p);

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

function lockWaitMs() {
  const v = process.env.OPENLOGOS_GUARD_TEST_LOCK_WAIT_MS;
  return v && /^\d+$/.test(v) ? Number(v) : LOCK_WAIT_MS;
}

/** 锁文件身份：经同一 fd 取 inode 与内容（两者对应同一个文件）；不存在或读取失败返回 null。 */
function lockIdentity(file) {
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch { return null; }
  try {
    const st = fs.fstatSync(fd, { bigint: true });
    const text = fs.readFileSync(fd, 'utf-8');
    return { ino: String(st.ino), text, mtimeMs: Number(st.mtimeMs) };
  } catch { return null; } finally {
    try { fs.closeSync(fd); } catch { /* ignore */ }
  }
}

function sameIdentity(a, b) {
  return !!a && !!b && a.ino === b.ino && a.text === b.text;
}

/** 按身份判定过期：持锁超过 30 秒且持有进程已不存在；内容无法解析时按文件 mtime 判定时长。 */
function identityStale(id) {
  try {
    const cur = JSON.parse(id.text);
    const at = Date.parse(cur.acquired_at);
    return Number.isFinite(at) && Date.now() - at > LOCK_STALE_MS && !pidAlive(cur.pid);
  } catch {
    return Date.now() - id.mtimeMs > LOCK_STALE_MS;
  }
}

/** 锁文件是否过期（spec「共享状态的并发与中断」）。 */
function lockStale(file) {
  const id = lockIdentity(file);
  return !!id && identityStale(id);
}

/**
 * 回收互斥 state.lock.reclaim 的过期判定：持有者进程已不存在（回收临界区只有毫秒级），或内容无法解析且超过 30 秒
 * （创建后、写入前崩溃），或存在超过 10 分钟（pid 被复用时的兜底）。
 */
function reclaimMutexStale(id) {
  try {
    const cur = JSON.parse(id.text);
    const at = Date.parse(cur.acquired_at);
    if (!Number.isFinite(at)) return Date.now() - id.mtimeMs > LOCK_STALE_MS;
    return !pidAlive(cur.pid) || Date.now() - at > RECLAIM_ORPHAN_MS;
  } catch {
    return Date.now() - id.mtimeMs > LOCK_STALE_MS;
  }
}

/**
 * 打破崩溃回收者遗留的回收互斥：改名到墓碑后核对身份，确认改走的正是判定过期的那一个才删除；改走的是别人
 * 刚建的互斥时尽量放回（放不回时，被改走的持有者在替换锁文件前核对自己的互斥会发现并放弃）。
 */
function breakReclaimMutex(mfile, judged) {
  const grave = `${mfile}.stale-${process.pid}-${randTag()}`;
  try { fs.renameSync(mfile, grave); } catch { return; }
  if (sameIdentity(lockIdentity(grave), judged)) {
    trace({ op: 'reclaim-mutex-broken' });
    try { fs.unlinkSync(grave); } catch { /* ignore */ }
    return;
  }
  try { fs.linkSync(grave, mfile); } catch { /* 已有新的回收互斥 */ }
  try { fs.unlinkSync(grave); } catch { /* ignore */ }
}

/** 测试故障注入 pause-reclaim:<ms>：在「判定过期」与「替换锁文件」之间停顿，放大并发回收的竞态窗口。 */
function reclaimPause() {
  const f = testFault();
  if (f && f.kind === 'pause-reclaim') sleepMs(Number(f.arg) || 200);
}

function lockContent() {
  return JSON.stringify({ pid: process.pid, host: os.hostname(), acquired_at: new Date().toISOString() });
}

/**
 * 串行化回收过期锁：以 O_EXCL 创建回收互斥后，重新读取锁文件并核对身份（inode + 内容）仍是之前判定过期的那一把，
 * 才以「同目录临时文件 + rename」把锁文件原子替换为本进程的锁——锁文件名任何时刻都不空出，第三方无从趁机创建；
 * 身份不一致（已被别人回收并重建）则放弃，回到正常竞争。成功返回 true（本进程已持锁）。
 */
function reclaimStaleLock(file, judged) {
  const mfile = `${file}.reclaim`;
  const token = JSON.stringify({ pid: process.pid, host: os.hostname(), acquired_at: new Date().toISOString(), token: randTag() });
  let mine;
  try {
    const fd = fs.openSync(mfile, 'wx');
    try {
      fs.writeSync(fd, token);
      mine = { ino: String(fs.fstatSync(fd, { bigint: true }).ino), text: token };
    } finally { fs.closeSync(fd); }
  } catch (e) {
    if (e.code === 'EEXIST') {
      const m = lockIdentity(mfile);
      if (m && reclaimMutexStale(m)) breakReclaimMutex(mfile, m);
    }
    return false;
  }
  let tmp = null;
  try {
    reclaimPause();
    const cur = lockIdentity(file);
    if (!sameIdentity(cur, judged) || !identityStale(cur)) { trace({ op: 'reclaim-abort', why: 'identity' }); return false; }
    tmp = `${file}.tmp-${process.pid}-${randTag()}`;
    fs.writeFileSync(tmp, lockContent(), { flag: 'wx' });
    if (!sameIdentity(lockIdentity(mfile), mine)) { trace({ op: 'reclaim-abort', why: 'mutex-lost' }); return false; }
    fs.renameSync(tmp, file);
    tmp = null;
    trace({ op: 'lock-broken' });
    return true;
  } catch {
    return false;
  } finally {
    if (tmp) { try { fs.unlinkSync(tmp); } catch { /* ignore */ } }
    if (sameIdentity(lockIdentity(mfile), mine)) { try { fs.unlinkSync(mfile); } catch { /* ignore */ } }
  }
}

/**
 * 项目级锁 state.lock（O_CREAT|O_EXCL；等锁最多 5 秒；持锁超过 30 秒且进程已不存在视为过期，经回收互斥串行回收）。
 * 返回释放函数或 null。
 */
function acquireLock(root, waitMs = lockWaitMs()) {
  const file = rtPath(root, 'state.lock');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const deadline = Date.now() + waitMs;
  const release = () => {
    try {
      const cur = JSON.parse(fs.readFileSync(file, 'utf-8'));
      if (cur.pid === process.pid) {
        trace({ op: 'lock-released', t: Date.now() });
        fs.unlinkSync(file);
      }
    } catch { /* 已被打破 */ }
  };
  for (;;) {
    let got = false;
    try {
      const fd = fs.openSync(file, 'wx');
      fs.writeSync(fd, lockContent());
      fs.closeSync(fd);
      got = true;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
    if (!got) {
      const judged = lockIdentity(file);
      if (judged && identityStale(judged)) {
        trace({ op: 'lock-stale-judged', ino: judged.ino });
        reclaimPause();
        got = reclaimStaleLock(file, judged);
      }
    }
    if (got) {
      trace({ op: 'lock-acquired', t: Date.now() });
      return release;
    }
    if (Date.now() >= deadline) return null;
    sleepMs(50);
  }
}

/**
 * 持锁后的整理（spec「共享状态的并发与中断」）：清理过期临时文件（持锁时其他进程的 *.tmp-* 必为残留）、
 * 把 pending-spill/ 合并进 pending-reports.jsonl 后删除；会话开始时同时清理墓碑。
 */
function housekeep(root, opts = {}, gctx = null) {
  for (const dir of [rtPath(root), rtPath(root, 'guard-records'), rtPath(root, SPILL_DIR)]) {
    let names;
    try { names = fs.readdirSync(dir); } catch { continue; }
    for (const n of names) {
      const m = /\.(?:tmp|stale)-(\d+)-[A-Za-z0-9]+$/.exec(n);
      if (m && Number(m[1]) !== process.pid) {
        try { fs.unlinkSync(path.join(dir, n)); trace({ op: 'tmp-cleaned', name: n }); } catch { /* 已不存在 */ }
      }
      if (opts.sessionStart && dir.endsWith('guard-records') && n.endsWith('.closed')) {
        // 先删可能残留的同名记录文件（关闭中途被中断），再删墓碑，避免记录在清理墓碑后复活
        try { fs.unlinkSync(path.join(dir, `${n.slice(0, -7)}.json`)); } catch { /* 无残留 */ }
        try { fs.unlinkSync(path.join(dir, n)); trace({ op: 'tombstone-cleaned', name: n }); } catch { /* 已不存在 */ }
      }
    }
  }
  mergeSpills(root, gctx);
}

/** 溢出文件：pending-spill/<pid>-<时间戳>.json，以 O_EXCL 创建（拿不到锁时调用，不经锁）。 */
function writeSpill(root, items) {
  const dir = rtPath(root, SPILL_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const base = `${process.pid}-${nowNs()}`;
  for (let i = 0; ; i++) {
    const file = path.join(dir, `${base}${i ? `-${i}` : ''}.json`);
    try {
      const fd = fs.openSync(file, 'wx');
      try { fs.writeSync(fd, JSON.stringify(items)); } finally { fs.closeSync(fd); }
      return file;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
  }
}

function readSpills(root) {
  const dir = rtPath(root, SPILL_DIR);
  let names;
  try { names = fs.readdirSync(dir).filter(n => /^\d+-\d+(?:-\d+)?\.json$/.test(n)).sort(); } catch { return []; }
  return names.map(n => {
    const file = path.join(dir, n);
    let items = null;
    try { const d = JSON.parse(fs.readFileSync(file, 'utf-8')); if (Array.isArray(d)) items = d; } catch { /* 写入中途被中断：对应记录仍未关闭，之后的检查会重新发现 */ }
    return { file, items: items || [] };
  });
}

/** 锁内合并溢出项：与去重表、现有待报告项比对后追加，合并后删除溢出文件。 */
function mergeSpills(root, gctx = null) {
  const spills = readSpills(root);
  if (!spills.length) return 0;
  const reported = loadReported(root);
  const pending = readJsonl(pendingFile(root));
  // 合并写盘前筛去运行时状态（§2.115.3，code-r1 F2）：升级前留下的溢出项不进入待报告队列
  const rtCtx = canFilterRuntime(gctx) ? gctx : null;
  // 没有可用的 git 上下文而溢出项含运行时目录路径：无从识别例外，整批溢出文件原样保留，待之后取得上下文的持锁操作合并（code-r2 F1）
  if (!rtCtx && spills.some(sp => sp.items.some(it => it && typeof it.path === 'string'
    && (it.path === OWN_RUNTIME_REL || it.path.startsWith(`${OWN_RUNTIME_REL}/`))))) {
    trace({ op: 'spill-merge-deferred', files: spills.length });
    return 0;
  }
  let added = 0;
  for (const sp of spills) {
    for (const it of sp.items) {
      if (!it || !it.path || isDuplicate(it, reported, pending)) continue;
      if (rtCtx && isOwnRuntimeState(rtCtx, it.path)) continue;
      pending.push(it);
      added += 1;
    }
  }
  if (added) writeJsonl(pendingFile(root), pending);
  for (const sp of spills) { try { fs.unlinkSync(sp.file); } catch { /* 已删除 */ } }
  trace({ op: 'spill-merged', files: spills.length, added });
  return added;
}

function safeId(id) {
  return String(id).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 200);
}

function listRecordIds(root) {
  try {
    return fs.readdirSync(rtPath(root, 'guard-records'))
      .filter(n => n.endsWith('.json') && !n.includes('.tmp-'))
      .map(n => n.slice(0, -5));
  } catch { return []; }
}

function loadRecord(root, id) {
  try { return JSON.parse(fs.readFileSync(rtPath(root, 'guard-records', `${id}.json`), 'utf-8')); } catch { return null; }
}

const tombstonePath = (root, id) => rtPath(root, 'guard-records', `${id}.closed`);

function isClosed(root, id) {
  return fs.existsSync(tombstonePath(root, id));
}

let recordWrites = 0;

/**
 * 写执行记录（锁内调用）：已有墓碑 → 丢弃（已关闭的记录不复活）；代际不新于磁盘上的记录 → 丢弃（落后写入）。
 * 返回是否写入。
 */
function saveRecord(root, rec) {
  if (isClosed(root, rec.id)) { trace({ op: 'record-drop', id: rec.id, why: 'tombstone' }); return false; }
  const disk = loadRecord(root, rec.id);
  if (disk && !(Number(rec.generation || 0) > Number(disk.generation || 0))) {
    trace({ op: 'record-drop', id: rec.id, why: 'generation', have: disk.generation, got: rec.generation });
    return false;
  }
  writeAtomic(rtPath(root, 'guard-records', `${rec.id}.json`), JSON.stringify(rec));
  recordWrites += 1;
  const f = testFault();
  if (f && f.kind === 'kill-after-record-writes' && recordWrites >= Number(f.arg || 1)) process.kill(process.pid, 'SIGKILL');
  return true;
}

/** 代际 +1 后写入。 */
function updateRecord(root, rec) {
  rec.generation = Number(rec.generation || 1) + 1;
  return saveRecord(root, rec);
}

/** 关闭记录：先写墓碑再删除记录文件（中途中断时墓碑在场即视为已关闭）。 */
function closeRecord(root, id) {
  const tomb = tombstonePath(root, id);
  if (!fs.existsSync(tomb)) writeAtomic(tomb, JSON.stringify({ id, closed_at: new Date().toISOString() }));
  try { fs.unlinkSync(rtPath(root, 'guard-records', `${id}.json`)); } catch { /* 已不存在 */ }
  trace({ op: 'record-closed', id });
}

/** 未关闭记录（按建立先后）；墓碑在场的记录视为已关闭（tidy 时顺带删除残留记录文件，仅限锁内）。 */
function loadOpenRecords(root, tidy = true) {
  const out = [];
  for (const id of listRecordIds(root)) {
    if (isClosed(root, id)) {
      if (tidy) { try { fs.unlinkSync(rtPath(root, 'guard-records', `${id}.json`)); } catch { /* ignore */ } }
      continue;
    }
    const r = loadRecord(root, id);
    if (r && !r.closed) out.push(r);
  }
  return out.sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : (a.seq || 0) - (b.seq || 0)));
}

const pendingFile = root => rtPath(root, 'pending-reports.jsonl');
const reportedFile = root => rtPath(root, 'reported.jsonl');

function fileNonEmpty(f) {
  try { return fs.statSync(f).size > 0; } catch { return false; }
}

/** 去重键：(path, raw_digest, 事件签名)；事件签名为 ino:ctime_ns，已删除时为 absent:<观测序号>。 */
function eventKey(after) {
  if (!after || !after.exists) return { raw_digest: 'absent', sig: null };
  return { raw_digest: after.digest, sig: `${after.ino}:${after.ctime_ns}` };
}

function isDuplicate(change, reported, pending) {
  const k = eventKey(change.after);
  const seen = [reported.get(change.path), ...pending.filter(i => i.path === change.path).map(i => ({ ...eventKey(i.after), path: i.path }))]
    .filter(Boolean);
  return seen.some(e => (k.raw_digest === 'absent' ? e.raw_digest === 'absent' : e.raw_digest === k.raw_digest && e.sig === k.sig));
}

function loadReported(root) {
  const m = new Map();
  for (const e of readJsonl(reportedFile(root))) if (e && e.path) m.set(e.path, e);
  return m;
}

function saveReported(root, m, gctx = null) {
  // 持锁保存时清除运行时状态条目（§2.115.3）：所有调用方（检查点、快照补查、提案边界）共用这一处（code-r1 F3）；
  // 只用调用方已解析的上下文，没有上下文时原样保留（code-r2 F1）
  const ctx = canFilterRuntime(gctx) ? gctx : null;
  if (ctx) for (const p of [...m.keys()]) if (isOwnRuntimeState(ctx, p)) m.delete(p);
  writeJsonl(reportedFile(root), [...m.values()]);
}

function dedupeEntry(f, reported) {
  const k = eventKey(f.after);
  let sig = k.sig;
  if (k.raw_digest === 'absent') {
    const prev = reported.get(f.path);
    const n = prev && prev.raw_digest === 'absent' && /^absent:(\d+)$/.test(prev.sig || '') ? Number(prev.sig.slice(7)) + 1 : 1;
    sig = `absent:${n}`;
  }
  return {
    path: f.path, raw_digest: k.raw_digest, sig, record_id: f.record_id, change: f.change,
    before: f.before, after: f.after, reported_at: new Date().toISOString(),
  };
}

/* ─────────────────────────── 反馈 ─────────────────────────── */

const CHANGE_LABEL = { added: '新增', deleted: '删除', type: '类型变化', modified: '内容变化' };

/** 变化标签：执行位变化逐项标明 git 文件模式的前后值。 */
function changeLabel(f) {
  const base = CHANGE_LABEL[f.change] || f.change;
  const ex = f.exec_change;
  if (!ex) return base;
  const detail = `执行位变化 ${ex.from} → ${ex.to}`;
  return f.change === 'type' ? `${base}：${detail}` : `${base}，${detail}`;
}

function shellQuote(s) {
  return /^[A-Za-z0-9._/@%+=:,-]+$/.test(s) ? s : `'${s.replace(/'/g, "'\\''")}'`;
}

function restoreCommand(host, recordId, rel) {
  const eng = host === 'cursor' ? `node "${CURSOR_ENGINE_REL}"` : `node "$CLAUDE_PROJECT_DIR/${CLAUDE_ENGINE_REL}"`;
  return `${eng} restore ${recordId} -- ${shellQuote(rel)}`;
}

function restorable(f) {
  if (!f.before || !f.before.exists) return true;
  return !!f.before.recoverable && (f.before.type === 'file' || f.before.type === 'symlink');
}

function trunc(s, n = 200) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
}

/**
 * 反馈文本：变化清单（逐项标明类型）、归因、恢复命令（不可恢复条目标明）、下一步、复合 git / openlogos 拆分提示。
 * 归因到本次调用 → 要求回滚或立案；无法唯一归因 → 需向用户确认，不要求回滚。
 */
function renderFeedback(findings, opts = {}) {
  const host = opts.host || 'claude';
  const lines = ['⛔ openlogos guard 事后检查：发现受保护内容被改动（项目处于 launched 生命周期且没有活跃的变更提案，修改受保护内容需要先立案）。'];
  const groups = [
    findings.filter(f => f.attribution && f.attribution.kind === 'self'),
    findings.filter(f => !f.attribution || f.attribution.kind !== 'self'),
  ];
  const listBlock = (items) => {
    lines.push('变化文件：');
    for (const f of items) lines.push(`  - ${f.path}（${changeLabel(f)}）`);
    const rec = items.filter(restorable);
    const non = items.filter(f => !restorable(f));
    return { rec, non };
  };
  const nonBlock = (non) => {
    if (!non.length) return;
    lines.push('不可自动恢复（超过 5 MiB、无法读取或执行前为目录，只记录了摘要）：');
    for (const f of non) lines.push(`  - ${f.path}`);
  };
  const [self, other] = groups;
  if (self.length) {
    const cmd = self[0].attribution.command;
    lines.push('', `归因：本次调用（命令：${trunc(cmd)}）`);
    const { rec, non } = listBlock(self);
    if (rec.length) {
      lines.push('恢复命令（恢复为执行前的原始字节，请逐条执行）：');
      for (const f of rec) lines.push(`  ${restoreCommand(host, f.record_id, f.path)}`);
    }
    nonBlock(non);
    if (self.some(f => compoundGitOrOpenlogos(f.attribution.command))) {
      lines.push('提示：改动来自包含 git / openlogos 的复合调用——请把 git / openlogos 操作拆成单独调用后重试（独立的 git / openlogos 调用不报告）。');
    }
    lines.push('下一步：请回滚上述改动（执行上面的恢复命令），或先运行 `openlogos change <slug>` 立案后再修改。');
  }
  if (other.length) {
    lines.push('', '归因：无法唯一归因——可能来自未结束的后台调用或用户手动修改，需向用户确认，请勿自行回滚。');
    const cmds = [...new Set(other.flatMap(f => (f.attribution && f.attribution.commands) || []).filter(Boolean))];
    if (cmds.length) {
      lines.push('相关未关闭调用：');
      for (const c of cmds) lines.push(`  - ${trunc(c)}`);
    }
    const { rec, non } = listBlock(other);
    if (rec.length) {
      lines.push('如用户确认需要恢复，可执行以下恢复命令：');
      for (const f of rec) lines.push(`  ${restoreCommand(host, f.record_id, f.path)}`);
    }
    nonBlock(non);
    if (other.some(f => f.attribution && compoundGitOrOpenlogos(f.attribution.command))) {
      lines.push('提示：改动可能来自包含 git / openlogos 的复合调用——请把 git / openlogos 操作拆成单独调用后重试。');
    }
    lines.push('下一步：需向用户确认这些改动的来源，请勿自行回滚；如确需修改受保护内容，请先运行 `openlogos change <slug>` 立案。');
  }
  return lines.join('\n');
}

/** 同步写满 fd（macOS 上管道的 process.stdout/stderr 是异步写；非阻塞管道写满时 EAGAIN 重试）。 */
function writeAllSync(fd, str) {
  const buf = Buffer.from(str, 'utf-8');
  let off = 0;
  while (off < buf.length) {
    try {
      off += fs.writeSync(fd, buf, off, buf.length - off);
    } catch (e) {
      if (e.code !== 'EAGAIN') throw e;
      sleepMs(5);
    }
  }
}

/** 双通道反馈（stderr 可读文本 + stdout JSON），同步写出后才返回。 */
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

const MT_REPORTED_FILE = 'merged-drift-reported.json';

/**
 * Bash / PowerShell 之后的合并目标漂移报告（merged-target-protection，spec/pretooluse-guard.md「合并目标判定」）：
 * 活跃提案已合并时，比较合并目标当前字节与 after_sha256；同一路径、同一内容只报告一次，回到合并结果即清除记录。
 * 只报告、不撤销修改；任何读取或写入失败都静默放弃（不影响事后检查主流程）。
 */
function mergedDriftText(root) {
  let slug = null;
  try { slug = JSON.parse(fs.readFileSync(path.join(root, 'logos', '.openlogos-guard'), 'utf8')).activeChange; } catch { return null; }
  if (typeof slug !== 'string' || !slug) return null;
  const drifted = mtDrifted(root, slug);
  const file = path.join(root, RUNTIME_REL, MT_REPORTED_FILE);
  let reported = {};
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (raw && raw.slug === slug && raw.entries && typeof raw.entries === 'object') reported = raw.entries;
  } catch { reported = {}; }
  const fresh = drifted.filter(d => reported[d.path] !== (d.sha || 'missing'));
  const next = {};
  for (const d of drifted) next[d.path] = d.sha || 'missing';
  if (JSON.stringify(next) !== JSON.stringify(reported)) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      writeAtomic(file, JSON.stringify({ slug, entries: next }));
    } catch { /* 去重表写入失败：下次可能重复报告，不影响结论 */ }
  }
  return fresh.length > 0 ? `⚠ OpenLogos guard：${mtDriftReport(root, slug, fresh.map(d => d.path))}` : null;
}

function emitBlock(text) {
  writeAllSync(2, `${text}\n`);
  writeAllSync(1, JSON.stringify({ reason: text }));
}

/* ─────────────────────────── 检查点核心 ─────────────────────────── */

/**
 * 与未关闭记录对比，产出去重后的新发现；同时清除已回到基线路径的去重条目。
 * 基线以最早的未关闭记录为准（新快照不吸收期间出现的变化）；此外任一较新记录的基线与当前不一致的路径同样计为变化
 * （多记录基线更新被中断时，部分记录仍是旧基线——只会多报、不会漏报）。同一路径取最早一个不一致的记录作为「执行前」。
 * cur 为本次调用自己的记录（仅 PostToolUse / PostToolUseFailure）。
 */
function findNew(ctx, normal, cur, states, reported, pending) {
  if (!normal.length) return [];
  const memo = new Map();
  const byPath = new Map();
  for (const rec of normal) {
    for (const ch of diffStates(ctx.root, rec.entries || {}, states, memo)) {
      // 基线与当前状态的路径并集中筛去运行时状态（§2.115.3）
      if (isOwnRuntimeState(ctx, ch.path)) continue;
      if (!byPath.has(ch.path)) byPath.set(ch.path, { ...ch, base_id: rec.id });
    }
  }
  const changes = [...byPath.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  // 去重条目清除：路径回到该报告的执行前状态（已恢复）即清除，同一内容再次出现时重新报告
  for (const [p, e] of [...reported]) {
    if (!e.before) continue;
    let now = states.get(p);
    if (!now) { now = memo.has(p) ? memo.get(p) : statePath(ctx.root, p); }
    if (sameState(now, e.before, ctx.root)) reported.delete(p);
  }
  const selfOnly = !!cur && normal.length === 1 && normal[0].id === cur.id;
  const others = normal.filter(r => !cur || r.id !== cur.id);
  const out = [];
  for (const ch of changes) {
    if (isDuplicate(ch, reported, pending)) continue;
    const { base_id: baseId, ...rest } = ch;
    out.push({
      ...rest,
      record_id: cur ? cur.id : baseId,
      attribution: selfOnly ? { kind: 'self', command: cur.command }
        : { kind: 'unattributed', commands: others.map(r => r.command), command: cur ? cur.command : null },
      found_at: new Date().toISOString(),
    });
  }
  return out;
}

/** 独立 git / openlogos 调用的基线局部更新：只把本次调用改动的路径在全部未关闭记录中更新为调用后内容。 */
function rebaseFrom(ctx, rb, normal, states, reported) {
  const changed = diffStates(ctx.root, rb.entries || {}, states);
  if (!changed.length) return [];
  applyRebase(ctx.root, normal, changed, reported);
  return changed.map(c => c.path);
}

/**
 * 把一组路径在多个记录中的基线更新为当前内容（逐记录落盘，代际 +1）。中途中断只会留下部分记录仍是旧基线，
 * 之后的检查对这些路径照常报告（多报不漏报）。清除这些路径的去重条目。
 */
function applyRebase(root, recs, changed, reported) {
  for (const n of recs) {
    n.entries = n.entries || {};
    for (const ch of changed) {
      if (ch.after.exists) n.entries[ch.path] = entryOf(ch.after);
      else delete n.entries[ch.path];
    }
    updateRecord(root, n);
  }
  for (const ch of changed) reported.delete(ch.path);
}

/* ─────────────────────────── 后台任务结束证据（BashOutput / TaskOutput / KillShell / TaskStop） ─────────────────────────── */

const BG_QUERY_TOOLS = new Set(['BashOutput', 'TaskOutput']);
const BG_KILL_TOOLS = new Set(['KillShell', 'TaskStop']);
const BG_ENDED = /^(completed|complete|succeeded|success|failed|failure|error|errored|killed|terminated|stopped|cancelled|canceled|exited|finished|done|timed_out)$/i;
const BG_RUNNING = /^(running|pending|in_progress|started|queued|not_ready)$/i;
const BG_ID_KEYS = ['backgroundTaskId', 'background_task_id', 'bash_id', 'bashId', 'shell_id', 'shellId', 'task_id', 'taskId'];

function parseMaybeJson(v) {
  if (typeof v !== 'string') return v;
  const t = v.trim();
  if (!t.startsWith('{') && !t.startsWith('[')) return v;
  try { return JSON.parse(t); } catch { return v; }
}

/** 在对象树中按键收集字符串 / 数字值（深度受限，容错各版本字段位置）。 */
function collectByKeys(obj, keys, out = [], depth = 0) {
  obj = parseMaybeJson(obj);
  if (!obj || typeof obj !== 'object' || depth > 4) return out;
  for (const [k, v] of Object.entries(obj)) {
    if (keys.includes(k) && (typeof v === 'string' || typeof v === 'number') && String(v).trim()) out.push(String(v).trim());
    else if (v && typeof v === 'object') collectByKeys(v, keys, out, depth + 1);
  }
  return out;
}

/** 文本形态的 tool_response 中的任务标识（如 "Command running in background with ID: b1"）。 */
function idsFromText(v) {
  const out = [];
  const t = typeof v === 'string' ? v : (v && typeof v === 'object' ? JSON.stringify(v) : '');
  const re = /(?:background with ID|shell[_ ]id|task[_ ]id|bash[_ ]id)["']?\s*[:=]\s*["']?([A-Za-z0-9._-]+)/gi;
  let m;
  while ((m = re.exec(t))) out.push(m[1]);
  return out;
}

/** 后台调用的 PostToolUse 返回的后台任务标识（字段容错：tool_response 中各版本键名或文本）。 */
function backgroundTaskIdOf(input) {
  const ids = collectByKeys(input.tool_response, BG_ID_KEYS);
  if (ids.length) return ids[0];
  const t = idsFromText(input.tool_response);
  return t.length ? t[0] : null;
}

/** 任务状态：优先 task.status，其次顶层 status / state；文本形态取 <status>x</status> 或 status: x。 */
function taskStatusOf(resp) {
  resp = parseMaybeJson(resp);
  if (resp && typeof resp === 'object') {
    const task = parseMaybeJson(resp.task);
    for (const v of [task && task.status, task && task.state, resp.status, resp.state]) {
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    const deep = collectByKeys(resp, ['status', 'state']);
    if (deep.length) return deep[0];
    const exit = collectByKeys(resp, ['exitCode', 'exit_code']);
    if (exit.length && /^-?\d+$/.test(exit[0])) return Number(exit[0]) === 0 ? 'completed' : 'failed';
    return null;
  }
  if (typeof resp === 'string') {
    const m = /<status>\s*([A-Za-z_]+)\s*<\/status>/i.exec(resp) || /\bstatus["']?\s*[:=]\s*["']?([A-Za-z_]+)/i.exec(resp);
    return m ? m[1] : null;
  }
  return null;
}

/**
 * 后台任务结束确认（spec「执行记录生命周期」关闭条件 2）：返回 { ids, ended, status }。
 * 查询类工具：状态为完成 / 失败 / 被终止才算结束，运行中或无法识别不算；终止类工具：PostToolUse 且未显示失败即成功。
 */
function backgroundEndOf(tool, event, input) {
  const ids = [...new Set([...collectByKeys(input.tool_input, BG_ID_KEYS.concat(['id'])), ...collectByKeys(input.tool_response, BG_ID_KEYS), ...idsFromText(input.tool_response)])];
  if (event !== 'PostToolUse') return { ids, ended: false, status: 'failure-event' };
  if (BG_KILL_TOOLS.has(tool)) {
    const r = parseMaybeJson(input.tool_response);
    const failed = r && typeof r === 'object' && (r.success === false || r.is_error === true || !!r.error);
    return { ids, ended: !failed, status: failed ? 'kill-failed' : 'killed' };
  }
  const st = taskStatusOf(input.tool_response);
  if (!st || BG_RUNNING.test(st)) return { ids, ended: false, status: st || 'unknown' };
  return { ids, ended: BG_ENDED.test(st), status: st };
}

/**
 * Stop 输入的后台任务现状（spec「执行记录生命周期」关闭条件 4）：宿主给出的、仍在进行中的任务清单。
 * 现状有效（字段是数组，且每个条目都是带非空字符串 id 的对象；空数组有效）时返回进行中任务标识的 Set，
 * 否则返回 null（字段缺失、不是数组、任一条目形态不符）——字段缺失不等于空数组。不读取条目的 status。
 */
function backgroundTasksOf(input) {
  const list = input && typeof input === 'object' ? input.background_tasks : undefined;
  if (!Array.isArray(list)) return null;
  const ids = new Set();
  for (const it of list) {
    if (!it || typeof it !== 'object' || Array.isArray(it) || typeof it.id !== 'string' || !it.id.trim()) return null;
    ids.add(it.id);
  }
  return ids;
}

/**
 * 记录是否按 Stop 的后台任务现状关闭：只处理本会话、已回填后台任务标识的后台记录；标识不在现状中才关闭。
 * 现状无效、输入缺少 session_id、其他会话记录、未回填标识记录、匿名记录、rebase-only 记录一律不适用。
 */
function closableByBackgroundTasks(rec, input, inflight) {
  if (!inflight || !rec || rec.background !== true || rec.anonymous || rec.rebase_only) return false;
  const sid = input && typeof input.session_id === 'string' ? input.session_id : '';
  if (!sid || rec.session_id !== sid) return false;
  const tid = rec.background_task_id;
  if (typeof tid !== 'string' && typeof tid !== 'number') return false;
  if (!String(tid).trim()) return false;
  return !inflight.has(String(tid));
}

/** 超期关闭阈值（spec「执行记录生命周期」关闭条件 5）：7 天，引擎内常量，不进 logos.config.json。 */
const RECORD_EXPIRE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * 记录是否超期（关闭条件 5）：created_at 距当前时间超过 7 天（恰好 7 天不算），且不属于当前会话
 * （记录的 session_id 与本次 hook 输入不同，或记录没有 session_id）。输入缺少 session_id 时无法判断归属，一律不算超期；
 * rebase-only 记录不在此列；created_at 无法解析时不算超期。nowMs 取引擎的可注入时钟。
 */
function recordExpired(rec, input, nowMs) {
  const sid = input && typeof input === 'object' && typeof input.session_id === 'string' ? input.session_id : '';
  if (!sid || !rec || rec.rebase_only) return false;
  if (typeof rec.session_id === 'string' && rec.session_id === sid) return false;
  const created = Date.parse(rec.created_at);
  if (!Number.isFinite(created)) return false;
  return nowMs - created > RECORD_EXPIRE_MS;
}

function nowMs() {
  return Number(nowNs() / 1000000n);
}

function readInput() {
  let raw = '';
  try { raw = fs.readFileSync(0, 'utf-8'); } catch { return {}; }
  if (!raw.trim()) return {};
  try { const d = JSON.parse(raw); return d && typeof d === 'object' ? d : {}; } catch { return null; }
}

function hostOf(argv, input) {
  const i = argv.indexOf('--host');
  if (i >= 0 && argv[i + 1]) return argv[i + 1];
  if (process.env.OPENLOGOS_GUARD_HOST) return process.env.OPENLOGOS_GUARD_HOST;
  if (input && /ShellExecution$/.test(String(input.hook_event_name || ''))) return 'cursor';
  return 'claude';
}

/* ─────────────────────────── 子命令 ─────────────────────────── */

function cmdSnapshot(argv, input) {
  if (input === null) return 1;
  const rebaseOnly = argv.includes('--rebase-only');
  const root = findRoot();
  if (!root) return 1;
  const gctx = gitContext(root);
  if (!gctx) return 1;
  if (rebaseOnly && !listRecordIds(root).length) return 0;
  const release = acquireLock(root);
  if (!release) return 1; // 拿不到锁：整体状态采集失败，guard-check 按非 git 回落判定
  try {
    housekeep(root, {}, gctx);
    const recs = loadOpenRecords(root);
    const normal = recs.filter(r => !r.rebase_only);
    if (rebaseOnly && !normal.length) return 0;
    const pctx = makeProtectCtx(gctx);
    const scanned = scanProject(pctx);
    const { states, cache } = scanned;
    const proposal = guardFileExists(root);
    if (normal.length && !proposal) {
      const reported = loadReported(root);
      const pending = readJsonl(pendingFile(root));
      const found = findNew(pctx, normal, null, states, reported, pending);
      if (found.length) writeJsonl(pendingFile(root), [...pending, ...found]);
      saveReported(root, reported, gctx);
    }
    const ti = input.tool_input && typeof input.tool_input === 'object' ? input.tool_input : {};
    const ts = nowNs();
    const id = input.tool_use_id ? safeId(input.tool_use_id) : `anon-${ts}-${randTag()}`;
    const entries = {};
    for (const [p, s] of states) entries[p] = entryOf(s);
    const head = gitText(root, ['rev-parse', '-q', '--verify', 'HEAD']);
    const rec = {
      id,
      anonymous: !input.tool_use_id,
      host: hostOf(argv, input),
      session_id: input.session_id || null,
      command: typeof ti.command === 'string' ? ti.command : '',
      background: ti.run_in_background === true,
      background_task_id: null,
      created_at: new Date(nowMs()).toISOString(),
      seq: Number(process.hrtime.bigint() % 1000000000000000n),
      head: head ? head.trim() : '',
      index_tree: indexTree(root),
      entries,
      generation: 1,
      closed: false,
      rebase_only: rebaseOnly,
    };
    saveRecord(root, rec);
    if (scanned.cacheChanged || !fs.existsSync(cachePath(root))) saveCache(root, cache);
    process.stdout.write(`record=${id}\n`);
    return 0;
  } finally {
    release();
  }
}

/** 执行前索引对应的树对象：在索引副本上 write-tree，不触碰真实索引（不持有 index.lock）。 */
function indexTree(root) {
  const gd = gitText(root, ['rev-parse', '--git-path', 'index']);
  if (gd === null) return null;
  const idx = path.resolve(root, gd.trim());
  if (!fs.existsSync(idx)) return null;
  const tmp = path.join(os.tmpdir(), `openlogos-index-${process.pid}-${randTag()}`);
  try {
    fs.copyFileSync(idx, tmp);
    const out = gitText(root, ['write-tree'], { env: { ...process.env, GIT_INDEX_FILE: tmp } });
    return out ? out.trim() : null;
  } catch { return null; } finally {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  }
}

/** 检查点事件：{ event, post, tool }；不处理的输入返回 null。 */
function checkEvent(argv, input) {
  const event = argv.includes('--stop') ? 'Stop'
    : argv.includes('--session-start') ? 'SessionStart'
      : argv.includes('--pre-tool-use') ? 'PreToolUse'
        : (input.hook_event_name || 'PostToolUse');
  const post = event === 'PostToolUse' || event === 'PostToolUseFailure';
  const tool = post ? input.tool_name : null;
  if (post) {
    if (tool !== 'Bash' && tool !== 'PowerShell' && !BG_QUERY_TOOLS.has(tool) && !BG_KILL_TOOLS.has(tool)) return null;
  } else if (!['Stop', 'SessionStart', 'PreToolUse'].includes(event)) return null;
  return { event, post, tool, shell: tool === 'Bash' || tool === 'PowerShell' };
}

function dirNonEmpty(d) {
  try { return fs.readdirSync(d).length > 0; } catch { return false; }
}

function cmdCheck(argv, input) {
  // SessionStart 入口原样转交宿主输入：不是 JSON 对象时按空输入处理（照常接管、对比与注入，只是不做超期关闭）
  if (argv.includes('--session-start') && (input === null || Array.isArray(input))) input = {};
  if (input === null) return 0;
  const ev = checkEvent(argv, input);
  if (!ev) return 0;
  const root = findRoot();
  if (!root) return 0;
  const drift = ev.post && ev.shell ? mergedDriftText(root) : null;
  const code = cmdCheckCore(argv, input, ev, root);
  if (!drift) return code;
  if (code === 2) { writeAllSync(2, `${drift}\n`); return 2; } // 事后检查已送达反馈：合并目标漂移随之写出
  emitBlock(drift);
  return 2;
}

function cmdCheckCore(argv, input, ev, root) {
  const hasRecords = listRecordIds(root).length > 0;
  if (!ev.shell && ev.post && !hasRecords) return 0; // 后台查询 / 终止类工具只处理后台记录的关闭判定
  if (!hasRecords && !fileNonEmpty(pendingFile(root)) && !dirNonEmpty(rtPath(root, SPILL_DIR))
    && !(ev.event === 'SessionStart' && dirNonEmpty(rtPath(root, 'guard-records')))) {
    // 快速返回之前（§2.115.3）：去重表若含旧引擎写下的运行时状态条目，取锁清除后再返回——只清理，不比对、不报告
    if (fileContains(reportedFile(root), OWN_RUNTIME_REL)) cleanupRuntimeDedupe(root);
    return 0;
  }
  const gctx = gitContext(root);
  if (!gctx) return 0;
  const host = hostOf(argv, input);
  const release = acquireLock(root);
  if (!release) {
    // 拿不到锁：PostToolUse / PostToolUseFailure / Stop（及补查）把新发现以 O_EXCL 写入 pending-spill/，下次持锁时合并送达
    if (ev.event !== 'SessionStart') {
      const n = spillCheck(gctx, ev, input);
      process.stderr.write(`openlogos guard：状态锁被占用，${n ? `${n} 项待报告变化已写入 ${RUNTIME_REL}/${SPILL_DIR}/，` : ''}将在之后的检查点送达（执行记录保持打开）。\n`);
    }
    return 0;
  }
  let result;
  try {
    result = checkLocked(gctx, ev, input, host);
  } finally {
    release();
  }
  if (result.emitted) return 2; // 反馈已在锁内、送达状态落盘之前写出
  if (result.text) { process.stdout.write(`${result.text}\n`); return 0; } // SessionStart 注入上下文
  return 0;
}

function fileContains(file, needle) {
  try { return fs.readFileSync(file, 'utf-8').includes(needle); } catch { return false; }
}

/** 从待报告项与去重表中筛去运行时状态（§2.115.3）；返回 { pending, changed }。reported 原地修改。 */
function dropRuntimeState(gctx, pending, reported) {
  const kept = pending.filter(it => !(it && isOwnRuntimeState(gctx, it.path)));
  let changed = kept.length !== pending.length;
  for (const p of [...reported.keys()]) {
    if (isOwnRuntimeState(gctx, p)) { reported.delete(p); changed = true; }
  }
  return { pending: kept, changed };
}

/** 快速返回路径上的清理：取锁后只清除去重表中的运行时状态条目，状态文件格式不变；拿不到锁时留到之后的检查点。 */
/** 快速返回路径清理的最长等待：过期锁判定时限加常规等锁时限（测试接缝 OPENLOGOS_GUARD_TEST_CLEANUP_DEADLINE_MS）。 */
function cleanupDeadlineMs() {
  const v = process.env.OPENLOGOS_GUARD_TEST_CLEANUP_DEADLINE_MS;
  return v && /^\d+$/.test(v) ? Number(v) : LOCK_STALE_MS + lockWaitMs();
}

/**
 * 竞争时的优先级（code-r2 F4，§2.115.3）：状态锁合同优先——不在锁外改写去重表。存活进程持锁超过最长等待时，
 * 清理延至之后任一次持锁保存（saveReported），本次只读命令照常以 0 结束、不阻断，并在 stderr 说明延期。
 */
function cleanupRuntimeDedupe(root) {
  const gctx = gitContext(root);
  if (!gctx) return;
  const file = reportedFile(root);
  // 返回前确认清理已落盘（code-r1 F4）：等待超过常规锁时限，直到本进程取锁清理，或观察到持锁方已清理；
  // 上限取过期锁判定时限加常规等待，期间持锁方若已死亡，过期锁会被回收
  const deadline = Date.now() + cleanupDeadlineMs();
  for (;;) {
    const raw = (() => { try { return fs.readFileSync(file, 'utf-8'); } catch { return ''; } })();
    if (!raw.includes(OWN_RUNTIME_REL)) return;
    const reported = new Map();
    for (const e of readJsonl(file)) if (e && e.path) reported.set(e.path, e);
    if (![...reported.keys()].some(p => isOwnRuntimeState(gctx, p))) return; // 只剩例外条目（保护范围来源 / 元数据）
    const release = acquireLock(root, Math.min(lockWaitMs(), 200));
    if (release) {
      try {
        saveReported(root, loadReported(root), gctx);
        trace({ op: 'runtime-dedupe-cleaned' });
      } finally {
        release();
      }
      return;
    }
    if (Date.now() >= deadline) {
      process.stderr.write(`openlogos guard：状态锁持续被占用，${RUNTIME_REL}/reported.jsonl 中的运行时状态条目将在之后的检查点清除。\n`);
      return;
    }
  }
}

/** 不持锁的检查：只读状态、计算新发现并写入溢出文件；不关闭记录、不改基线与去重表、不写缓存。返回溢出项数。 */
function spillCheck(gctx, ev, input) {
  const root = gctx.root;
  const recs = loadOpenRecords(root, false);
  const normal = recs.filter(r => !r.rebase_only);
  if (!normal.length || guardFileExists(root)) return 0;
  const reported = loadReported(root);
  const pending = [...readJsonl(pendingFile(root)), ...readSpills(root).flatMap(sp => sp.items)];
  const curId = ev.shell && input.tool_use_id ? safeId(input.tool_use_id) : null;
  const cur = curId ? normal.find(r => r.id === curId) || null : null;
  const { states } = scanProject(makeProtectCtx(gctx));
  const found = findNew(gctx, normal, cur, states, reported, pending);
  if (found.length) writeSpill(root, found);
  return found.length;
}

/**
 * 持锁检查点（spec「执行记录生命周期」「送达渠道」）：
 * - Bash / PowerShell 的 PostToolUse / PostToolUseFailure：同标识非后台记录最终对比后关闭；后台记录回填 background_task_id、不关闭；
 *   无标识或标识已关闭（迟到）只做对比；rebase-only 记录按独立调用豁免局部更新基线后删除。
 * - BashOutput / TaskOutput / KillShell / TaskStop：后台任务确认结束时关闭对应后台记录，新发现写入待报告项。
 * - Stop：全部非后台记录最终对比后关闭；后台记录只在输入的后台任务现状有效、且本会话已回填标识的记录不在其中时关闭。
 * - SessionStart：清理墓碑，对比并把待报告项并入注入上下文（不移除，之后的 Bash 结束事件或 Stop 照常送达）；除超期关闭外不关闭记录。
 * - 任一检查点：建立超过 7 天且不属于当前会话的记录最终对比后关闭（超期关闭）；输入缺少 session_id 时不做。
 * - PreToolUse 补查：新发现写入待报告项。
 * 有活跃提案时只维护记录（最终对比、关闭、去重），不报告新变化；已有待报告项照常送达。
 */
function checkLocked(gctx, ev, input, host) {
  const root = gctx.root;
  const { event } = ev;
  housekeep(root, { sessionStart: event === 'SessionStart' }, gctx);
  const recs = loadOpenRecords(root);
  const proposal = guardFileExists(root);
  const reported = loadReported(root);
  let pending = readJsonl(pendingFile(root));
  // 升级前留下的状态（§2.115.3）：已排队的待报告项（housekeep 已把溢出项并入）与去重表中的运行时状态在此筛去；
  // 从队列移除不产生新报告，去重表随下方的 saveReported 落盘
  {
    const dropped = dropRuntimeState(gctx, pending, reported);
    if (dropped.pending.length !== pending.length) { pending = dropped.pending; writeJsonl(pendingFile(root), pending); }
  }
  let states = null;
  let cache = null;
  let cacheChanged = false;
  const scan = () => {
    if (!states) ({ states, cache, cacheChanged } = scanProject(makeProtectCtx(gctx)));
    return states;
  };

  const toClose = [];
  let cur = null;
  let rebaseRec = null;
  let backfill = null;
  if (ev.shell) {
    const curId = input.tool_use_id ? safeId(input.tool_use_id) : null;
    const r = curId ? recs.find(x => x.id === curId) : null;
    if (r && r.rebase_only) rebaseRec = r;
    else if (r) {
      cur = r;
      if (r.background) backfill = backgroundTaskIdOf(input);
      else toClose.push(r.id);
    }
  } else if (ev.post) {
    const end = backgroundEndOf(ev.tool, event, input);
    trace({ op: 'background-end', tool: ev.tool, ids: end.ids, ended: end.ended, status: end.status });
    if (end.ended) {
      for (const r of recs) if (r.background && r.background_task_id && end.ids.includes(String(r.background_task_id))) toClose.push(r.id);
    }
  } else if (event === 'Stop') {
    for (const r of recs) if (!r.background) toClose.push(r.id);
    // 关闭条件 4：后台任务自行结束后宿主只通知模型、不产生工具调用；以 Stop 输入的后台任务现状（成员关系）为结束证据
    const inflight = backgroundTasksOf(input);
    const byTasks = recs.filter(r => closableByBackgroundTasks(r, input, inflight)).map(r => r.id);
    trace({ op: 'stop-background-tasks', valid: !!inflight, inflight: inflight ? inflight.size : null, closed: byTasks });
    toClose.push(...byTasks);
  }
  // 关闭条件 5（超期关闭）：任一持锁检查点回收建立超过 7 天且不属于当前会话的记录；与其他关闭一样先做最终对比
  const expired = recs.filter(r => !toClose.includes(r.id) && recordExpired(r, input, nowMs())).map(r => r.id);
  if (expired.length) trace({ op: 'expired-close', event, closed: expired });
  toClose.push(...expired);

  if (rebaseRec) {
    rebaseFrom(gctx, rebaseRec, recs.filter(r => !r.rebase_only), scan(), reported);
    closeRecord(root, rebaseRec.id);
  }
  const normal = recs.filter(r => !r.rebase_only);
  let found = normal.length ? findNew(gctx, normal, cur, scan(), reported, pending) : [];
  if (proposal) found = []; // 有活跃提案：只维护记录（最终对比、关闭、去重），不报告新变化
  if (cache && (cacheChanged || !fs.existsSync(cachePath(root)))) saveCache(root, cache);
  if (cur && backfill && cur.background_task_id !== backfill) {
    cur.background_task_id = backfill;
    updateRecord(root, cur);
  }

  let text = null;
  let emitted = false;
  if (event === 'PreToolUse' || event === 'SessionStart' || !ev.shell && ev.post) {
    if (found.length) { pending = [...pending, ...found]; writeJsonl(pendingFile(root), pending); }
    saveReported(root, reported, gctx);
    if (event === 'SessionStart' && pending.length) {
      text = [
        'OpenLogos guard：存在尚未送达的受保护内容变化（来自上一会话或会话之间仍在运行的后台调用）。',
        '这些变化会在下一次 Bash / PowerShell 调用结束或 Stop 时再次送达。',
        renderFeedback(pending, { host }),
      ].join('\n');
    }
  } else {
    const deliver = [...pending, ...found];
    if (deliver.length) {
      // 先把反馈完整同步写出，再更新去重表与送达状态：中断只会让同一事件下次再报一次，不会丢报告
      emitBlock(renderFeedback(deliver, { host }));
      emitted = true;
      const f = testFault();
      if (f && f.kind === 'kill-after-emit') process.kill(process.pid, 'SIGKILL');
      for (const it of deliver) reported.set(it.path, dedupeEntry(it, reported));
      writeJsonl(pendingFile(root), []);
    }
    saveReported(root, reported, gctx);
  }
  // 关闭放在送达状态落盘之后：中途中断时记录仍打开，之后的检查重新发现（多报不漏报）
  for (const id of toClose) closeRecord(root, id);
  return { text, emitted };
}

/** 提案边界（spec「提案边界」）：boundary-start 把未报告变化存为待报告项；boundary-end 把全部未关闭记录的基线整体更新为当前内容。 */
function cmdBoundary(name) {
  const out = (o) => { process.stdout.write(`${JSON.stringify({ subcommand: name, ...o })}\n`); };
  const root = findRoot();
  trace({ op: 'boundary', name, guard_exists: !!root && guardFileExists(root) });
  if (!root) { out({ status: 'skipped', reason: 'no-project' }); return 0; }
  if (!listRecordIds(root).length) { out({ status: 'ok', records: 0 }); return 0; }
  const gctx = gitContext(root);
  if (!gctx) { out({ status: 'skipped', reason: 'not-git' }); return 0; }
  const release = acquireLock(root);
  if (!release) {
    process.stderr.write(`openlogos guard ${name}：状态锁被占用，未能固定提案边界。\n`);
    out({ status: 'lock-timeout' });
    return 1;
  }
  try {
    housekeep(root, {}, gctx);
    const normal = loadOpenRecords(root).filter(r => !r.rebase_only);
    if (!normal.length) { out({ status: 'ok', records: 0 }); return 0; }
    const { states, cache } = scanProject(makeProtectCtx(gctx));
    saveCache(root, cache);
    const reported = loadReported(root);
    const pending = readJsonl(pendingFile(root));
    if (name === 'boundary-start') {
      const found = findNew(gctx, normal, null, states, reported, pending);
      if (found.length) writeJsonl(pendingFile(root), [...pending, ...found]);
      saveReported(root, reported, gctx);
      out({ status: 'ok', records: normal.length, pending_added: found.map(f => f.path) });
      return 0;
    }
    // boundary-end：逐记录把基线整体替换为当前内容；基线变化的路径清除去重条目（待报告项保留，照常送达）
    const changedPaths = new Set();
    for (const r of normal) {
      for (const ch of diffStates(root, r.entries || {}, states)) changedPaths.add(ch.path);
    }
    for (const r of normal) {
      const entries = {};
      for (const [p, st] of states) entries[p] = entryOf(st);
      r.entries = entries;
      updateRecord(root, r);
    }
    for (const p of changedPaths) reported.delete(p);
    saveReported(root, reported, gctx);
    out({ status: 'ok', records: normal.length, rebased: [...changedPaths].sort() });
    return 0;
  } finally {
    release();
  }
}

/** 状态一致：存在性、类型、原始摘要与 git 文件模式（执行位；仓库 core.fileMode=false 时不比较）都相同。 */
function sameState(a, b, root) {
  if (!a.exists || !b.exists) return a.exists === b.exists;
  if (a.type !== b.type || a.digest !== b.digest) return false;
  if (root && !trackFileMode(root)) return true;
  const ma = gitFileMode(a);
  const mb = gitFileMode(b);
  return !ma || !mb || ma === mb;
}

function blobBytes(root, oid) {
  const r = runGit(root, ['cat-file', 'blob', oid]);
  if (r.status !== 0) throw new Error(`对象库中找不到 ${oid}（可能已被 git 回收）`);
  return r.stdout;
}

/** 按目录项原子替换：同目录临时文件 .<name>.openlogos-restore-<pid>，写入后 rename，不沿符号链接写入。 */
function replaceEntry(abs, before, root) {
  const dir = path.dirname(abs);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(abs)}.openlogos-restore-${process.pid}`);
  try { fs.unlinkSync(tmp); } catch { /* 无残留 */ }
  if (before.type === 'symlink') {
    fs.symlinkSync(blobBytes(root, before.raw_oid).toString('utf-8'), tmp);
  } else {
    const data = blobBytes(root, before.raw_oid);
    const fd = fs.openSync(tmp, 'wx', 0o600);
    try {
      fs.writeSync(fd, data);
      fs.fchmodSync(fd, before.mode & 0o7777);
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
  }
  trace({ op: 'restore-rename', tmp: path.basename(tmp), dest: abs });
  fs.renameSync(tmp, abs);
}

function cmdRestore(argv) {
  const dd = argv.indexOf('--');
  const recordId = argv[0];
  const target = dd >= 0 ? argv[dd + 1] : undefined;
  if (!recordId || recordId === '--' || dd !== 1 || !target || argv.length !== 3) {
    process.stderr.write('用法：guard-post-check.cjs restore <record_id> -- <path>\n');
    return 64;
  }
  const root = findRoot();
  if (!root) { process.stderr.write('openlogos guard restore：找不到 OpenLogos 项目根。\n'); return 1; }
  // 只归一化父目录、不解析最后一级目录项：被换成符号链接的路径仍按报告路径恢复（不跟随链接定位到链接目标）
  const rel = entryRelOfRoot(root, target);
  if (rel === null || rel === '.' || rel === '..' || rel.startsWith('../')) {
    process.stderr.write(`openlogos guard restore：路径不在项目根之内（或父目录含逃逸到项目外的符号链接）：${target}\n`);
    return 1;
  }
  // 锁外解析 git 上下文供持锁合并与保存使用；取不到时不筛除运行时状态（code-r2 F1）
  const gctx = gitContext(root);
  const release = acquireLock(root);
  if (!release) { process.stderr.write('openlogos guard restore：状态锁被占用，请稍后重试。\n'); return 1; }
  try {
    housekeep(root, {}, gctx);
    const reported = loadReported(root);
    const entry = reported.get(rel);
    if (!entry || entry.record_id !== recordId) {
      process.stderr.write(`openlogos guard restore：没有找到记录 ${recordId} 对 ${rel} 的报告（可能已恢复或已被新的改动取代），未做任何修改。\n`);
      return 1;
    }
    const abs = path.join(root, rel);
    const now = statePath(root, rel);
    if (!sameState(now, entry.after, root)) {
      process.stderr.write(`openlogos guard restore：${rel} 的当前状态与报告记录的执行后状态不一致（报告之后又被修改过），拒绝恢复以免覆盖之后的修改。\n`);
      return 1;
    }
    const before = entry.before || { exists: false };
    if (!before.exists) {
      if (now.exists && now.type === 'dir') {
        process.stderr.write(`openlogos guard restore：${rel} 执行前不存在、当前是目录，拒绝自动恢复，请人工处理。\n`);
        return 1;
      }
      if (now.exists) fs.unlinkSync(abs);
    } else {
      if (before.type === 'dir' || !before.recoverable || !before.raw_oid) {
        process.stderr.write(`openlogos guard restore：${rel} 执行前的内容不可自动恢复（超过 5 MiB、无法读取或为目录），请人工处理。\n`);
        return 1;
      }
      if (now.exists && now.type === 'dir') {
        process.stderr.write(`openlogos guard restore：${rel} 当前是目录，拒绝自动恢复，请人工处理。\n`);
        return 1;
      }
      replaceEntry(abs, before, root);
    }
    // 恢复本身不产生新报告：被恢复路径在全部未关闭记录中的基线改回执行前状态，清除该路径的去重条目与待报告项
    for (const r of loadOpenRecords(root)) {
      if (!r.entries) continue;
      if (before.exists) r.entries[rel] = { ...before };
      else delete r.entries[rel];
      updateRecord(root, r);
    }
    reported.delete(rel);
    saveReported(root, reported, gctx);
    const pending = readJsonl(pendingFile(root));
    if (pending.some(i => i.path === rel)) writeJsonl(pendingFile(root), pending.filter(i => i.path !== rel));
    const cache = loadCache(root);
    if (before.exists && before.tracked && before.raw_oid) {
      const st = lstatSafe(abs);
      if (st) cache.tracked[rel] = { ...statSig(st), type: before.type, mode: before.mode, raw_oid: before.raw_oid, written: true, recorded_at_ns: String(nowNs()) };
      saveCache(root, cache);
    }
    process.stdout.write(`openlogos guard restore：已把 ${rel} 恢复为执行前状态（${before.exists ? '原始字节' : '删除新增的目录项'}）。\n`);
    return 0;
  } catch (e) {
    process.stderr.write(`openlogos guard restore 失败：${e && e.message ? e.message : e}\n`);
    return 1;
  } finally {
    release();
  }
}

function cmdClassify(argv, input) {
  if (input === null) return 1;
  const ti = input.tool_input && typeof input.tool_input === 'object' ? input.tool_input : {};
  const cmd = typeof ti.command === 'string' ? ti.command.trim() : '';
  const host = hostOf(argv, input);
  const si = argv.indexOf('--shell');
  const shell = si >= 0 ? argv[si + 1] : 'bash';
  const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const lines = [];
  const ind = independentCall(cmd);
  let kind = 'other';
  if (ind.independent) kind = 'independent';
  else if (restoreCall(cmd, root, host)) kind = 'restore';
  else if (shell !== 'powershell' && readOnlyCall(cmd)) kind = 'readonly';
  lines.push(`kind=${kind}`);
  if (ind.violation) lines.push(`violation=${ind.violation.replace(/\n/g, '\\n')}`);
  if (shell !== 'powershell') {
    const targets = writeTargets(cmd, root);
    for (const t of targets) if (!t.path.includes('\n')) lines.push(`target=${t.path}`);
    for (const h of runtimeHits(root, targets)) if (!h.includes('\n')) lines.push(`runtime=${h}`);
  }
  process.stdout.write(`${lines.join('\n')}\n`);
  return 0;
}

/** owned <rel>...：逐个输出 initial_owned 的目标（guard-check 在 git 判据下判定目录目标时调用）。 */
function cmdOwned(argv) {
  const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const gctx = gitContext(root);
  const pctx = gctx ? makeProtectCtx(gctx) : null;
  const ctx = pctx ? null : mlgLoadModel(root);
  for (const rel of argv.filter(a => a !== '--')) {
    if (rel.includes('\n')) continue;
    const owned = pctx ? mlgUnprotected(pctx, rel) : mlgInitialOwned(ctx, rel);
    if (owned) process.stdout.write(`owned=${rel}\n`);
  }
  return 0;
}

/**
 * guard-check 内部使用：merged-target <slug> <目标路径>（相对当前目录，即项目根）——命中合并目标时向 stdout 写拒绝原因。
 * 与各 JS 宿主运行时共用同一实现（mtDenyReason），使 Claude Code 与 ZCode / Qoder / WorkBuddy 的结论与文案一致。
 */
function cmdMergedTarget(argv) {
  const [slug, target] = argv;
  const reason = mtDenyReason(process.cwd(), slug, target);
  if (reason) process.stdout.write(reason);
  return 0;
}

function main(argv) {
  const sub = argv[0];
  const rest = argv.slice(1);
  switch (sub) {
    case 'snapshot': return cmdSnapshot(rest, readInput());
    case 'check': return cmdCheck(rest, readInput());
    case 'restore': return cmdRestore(rest);
    case 'boundary-start':
    case 'boundary-end': return cmdBoundary(sub);
    case 'classify': return cmdClassify(rest, readInput());
    case 'owned': return cmdOwned(rest);
    case 'merged-target': return cmdMergedTarget(rest);
    default:
      process.stderr.write(`openlogos guard 事后检查引擎：未知子命令 ${sub === undefined ? '（空）' : sub}；可用：snapshot / check / restore / boundary-start / boundary-end\n`);
      return 64;
  }
}

module.exports = {
  RUNTIME_REL, OWN_RUNTIME_REL, isOwnRuntimeState, WHITELIST_PREFIXES, BUILTIN_EXEMPT, MAX_RETAIN_BYTES, entryRelOfRoot, cpTargets, sameState,
  parseShell, independentCall, restoreCall, readOnlyCall, writeTargets, runtimeHits, compoundGitOrOpenlogos,
  loadExempt, exemptMatches, exemptInvalidReason, protectVerdict, makeProtectCtx, gitContext, relOfRoot,
  collectCandidates, scanProject, statePath, diffStates, entryOf, eventKey, isDuplicate, dedupeEntry,
  renderFeedback, restoreCommand, findNew, rebaseFrom, applyRebase, loadCache, main,
  acquireLock, lockStale, lockIdentity, housekeep, writeAtomic, writeJsonl, readJsonl, writeSpill, readSpills, mergeSpills,
  saveRecord, updateRecord, closeRecord, loadRecord, loadOpenRecords, isClosed, loadReported, saveReported,
  backgroundTaskIdOf, backgroundEndOf, taskStatusOf, backgroundTasksOf, closableByBackgroundTasks, recordExpired, RECORD_EXPIRE_MS,
  mlgContext, mlgInitialOwned, mlgLoadModel, mlgOwnership, mlgParseProject,
  mtDenyReason, mtDrifted, mtDeltaPath, mergedDriftText,
};

if (require.main === module) {
  let code;
  try {
    code = main(process.argv.slice(2));
  } catch (e) {
    process.stderr.write(`openlogos guard 事后检查引擎异常：${e && e.stack ? e.stack : e}\n`);
    code = 1;
  }
  process.exitCode = code;
}
