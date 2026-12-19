'use strict';

// 此模块随入口部署。查询端只使用 CLI 自带的副本，不加载项目中的脚本。
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomBytes } = require('node:crypto');
const { performance } = require('node:perf_hooks');

const digest = value => createHash('sha256').update(value).digest('hex');
const fresh = () => randomBytes(16).toString('hex');
const hex = (v, length = 64) => typeof v === 'string' && v.length === length && /^[0-9a-f]+$/.test(v);
const hosts = ['antigravity', 'pi'];
const modes = ['project-hook', 'tui', 'rpc', 'print', 'json', 'unknown'];
const runtime = 'logos/.openlogos-runtime/host-guards';
const here = path.resolve(__dirname, '../..');
const stat = file => fs.lstatSync(file, { throwIfNoEntry: false });
function ensure(ok) {
  if (!ok) throw new Error('守卫记录不可用');
}

// 只沿固定目录或摘要名逐段进入。读端严格不创建目录或锁。
function directory(root, rel, create = false) {
  let dir = root;
  for (const name of rel.split('/')) {
    dir = path.join(dir, name);
    if (create) {
      try { fs.mkdirSync(dir, { mode: 0o700 }); }
      catch (e) { if (e.code !== 'EEXIST') throw e; }
    }
    const st = stat(dir);
    if (!st && !create) return undefined;
    ensure(st?.isDirectory() && !st.isSymbolicLink());
  }
  return dir;
}

function bytes(file, max = 4096) {
  const st = stat(file);
  ensure(st?.isFile() && st.nlink === 1 && st.size <= max);
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const opened = fs.fstatSync(fd);
    ensure(opened.isFile() && opened.dev === st.dev && opened.ino === st.ino && opened.nlink === 1 && opened.size <= max);
    const data = fs.readFileSync(fd);
    ensure(data.length <= max);
    return data;
  } finally { fs.closeSync(fd); }
}

function assets(root, host) {
  const dir = directory(root, '.agents/openlogos');
  const owner = JSON.parse(bytes(path.join(dir, 'manifest.json'), 256 * 1024));
  const stamp = JSON.parse(bytes(path.join(directory(root, 'logos'), '.openlogos-sync.json'), 256 * 1024));
  const entry = host === 'pi' ? path.join(directory(root, '.pi/extensions'), 'openlogos.ts')
    : path.join(dir, 'antigravity.cjs');
  const files = [entry, ...['guard.cjs', 'guard-post-check.cjs', 'evidence.cjs'].map(name => path.join(dir, name))];
  ensure(typeof owner.version === 'string' && owner.version.length > 0);
  ensure(typeof stamp.planContractVersion === 'string' && typeof stamp.managedAssetsHash === 'string');
  const hashes = files.map(file => digest(bytes(file, 2 * 1024 * 1024)));
  return digest(JSON.stringify([owner.version, stamp.planContractVersion, stamp.managedAssetsHash, ...hashes]));
}

function scope(root, host, run) {
  ensure(hosts.includes(host));
  const project = digest(fs.realpathSync(root));
  const launch = digest(host + '\0' + run);
  return { project, host, launch };
}

function locate(host, id) {
  const run = process.env.OPENLOGOS_GUARD_RUN_ID;
  if (!hex(run, 32)) return undefined;
  ensure(typeof id === 'string' && id.trim().length > 0);
  return { ...scope(here, host, run), session: digest(id) };
}

function folder(root, key, create) {
  return directory(root, runtime + '/' + key.launch, create);
}

function readRecord(file, now) {
  const r = JSON.parse(bytes(file));
  ensure(r && r.schema === 1 && hosts.includes(r.host) && modes.includes(r.mode));
  for (const k of ['project', 'launch', 'session', 'assets', 'binding']) ensure(hex(r[k]));
  ensure(hex(r.generation, 32) && (r.version === null || hex(r.version)));
  ensure(Number.isSafeInteger(r.loaded) && r.loaded >= 0 && r.loaded <= now);
  for (const at of [r.checked, r.fault, r.closed]) {
    ensure(at === null || (Number.isSafeInteger(at) && at >= r.loaded && at <= now));
  }
  ensure(r.checkGeneration === null || hex(r.checkGeneration, 32));
  ensure((r.checked === null) === (r.checkGeneration === null));
  ensure(r.fault === null || r.checked === null || r.fault >= r.checked);
  ensure(r.closed === null || r.closed >= (r.fault ?? r.checked ?? r.loaded));
  return r;
}

// 关联加载时的模式、版本和入口。只检测记录混用，不承担认证或授信。
function binding(r) {
  return digest(JSON.stringify([r.project, r.host, r.launch, r.session, r.generation, r.assets, r.mode, r.version]));
}

function matches(r, key) {
  return r.project === key.project && r.host === key.host && r.launch === key.launch && r.session === key.session
    && r.binding === binding(r) && (!r.checkGeneration || r.checkGeneration === r.generation);
}

// 同一会话在短临界区中读改写，耗时判定在锁外进行。过期回调不得覆盖新代次。
function update(key, fn) {
  const dir = folder(here, key, true);
  const file = path.join(dir, key.session + '.json');
  const lock = file + '.lock';
  const until = performance.now() + 200;
  while (true) {
    try { fs.mkdirSync(lock, { mode: 0o700 }); break; }
    catch (error) {
      ensure(error.code === 'EEXIST' && performance.now() < until);
      const current = stat(lock);
      if (!current) continue;
      ensure(current.isDirectory());
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
    }
  }
  const temp = path.join(lock, 'next');
  try {
    const before = stat(file);
    ensure(!before || (before.isFile() && before.nlink === 1));
    const next = fn(file);
    if (!next) return;
    fs.writeFileSync(temp, JSON.stringify(next), { mode: 0o600, flag: 'wx' });
    ensure(folder(here, key, false) === dir && stat(lock)?.isDirectory());
    fs.renameSync(temp, file);
    return next;
  } finally {
    try { fs.unlinkSync(temp); } catch { /* 已替换 */ }
    fs.rmdirSync(lock);
  }
}

function begin(host, session, mode, version) {
  const key = locate(host, session);
  if (!key) return;
  const generation = fresh();
  const fingerprint = assets(here, host);
  const record = {
    schema: 1, ...key, generation, assets: fingerprint,
    mode: host === 'antigravity' ? 'project-hook' : modes.includes(mode) && mode !== 'project-hook' ? mode : 'unknown',
    version: typeof version === 'string' && version.trim() ? digest(version) : null,
    checked: null, checkGeneration: null, fault: null, closed: null,
  };
  update(key, () => ({ ...record, binding: binding(record), loaded: Date.now() }));
  return { ...key, generation, assets: fingerprint };
}

// Antigravity 的每次事件是独立进程，工具判定前捕获加载代次。没有启动事件不能补造加载。
function capture(host, session) {
  const key = locate(host, session);
  if (!key) return;
  const dir = folder(here, key, false);
  if (!dir) return;
  const file = path.join(dir, key.session + '.json');
  if (!stat(file)) return;
  const r = readRecord(file, Date.now());
  ensure(matches(r, key) && r.closed === null);
  return { ...key, generation: r.generation, assets: r.assets };
}

function finish(ticket, event) {
  if (!ticket) return;
  ensure(['check', 'fault', 'close'].includes(event));
  return update(ticket, file => {
    const now = Date.now();
    const r = readRecord(file, now);
    if (!matches(r, ticket) || r.closed !== null || r.generation !== ticket.generation) return;
    if (event === 'close') r.closed = now;
    else if (event === 'fault') r.fault ??= now;
    else if (r.fault === null) {
      ensure(ticket.assets === r.assets && assets(here, r.host) === r.assets);
      r.checked = now;
      r.checkGeneration = ticket.generation;
    }
    return r;
  });
}

// 只读快照。读到并发替换、多个未关闭会话或不匹配的身份时不猜测最新会话。
function observe(root, host, run, now = Date.now()) {
  if (!hex(run, 32)) return { kind: 'missing' };
  try {
    root = fs.realpathSync(root);
    const key = scope(root, host, run);
    const dir = folder(root, key, false);
    if (!dir) return { kind: 'missing' };
    const names = fs.readdirSync(dir).sort();
    if (!names.length) return { kind: 'missing' };
    ensure(names.length <= 256);
    const files = names.map(name => {
      ensure(/^[a-f0-9]{64}\.json$/.test(name));
      const file = path.join(dir, name);
      const r = readRecord(file, now);
      return { name, r };
    });
    const expected = assets(root, host);
    if (files.some(({ name, r }) => !matches(r, { ...key, session: name.slice(0, -5) }) || r.assets !== expected)) {
      return { kind: 'mismatch' };
    }
    const live = files.filter(({ r }) => r.closed === null);
    if (live.length > 1 || JSON.stringify(names) !== JSON.stringify(fs.readdirSync(dir).sort())) return { kind: 'mismatch' };
    if (!live.length) return { kind: files.some(({ r }) => r.fault !== null) ? 'fault' : 'missing' };
    const { name, r } = live[0];
    if (JSON.stringify(readRecord(path.join(dir, name), now)) !== JSON.stringify(r)) return { kind: 'mismatch' };
    if (r.fault !== null) return { kind: 'fault' };
    if (r.checked === null) return { kind: 'loaded' };
    if (now - r.checked >= 60_000) return { kind: 'expired' };
    return { kind: 'checked', version: r.version, mode: r.mode };
  } catch { return { kind: 'invalid' }; }
}

module.exports = { begin, capture, finish, observe };
