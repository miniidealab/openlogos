import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parse } from 'yaml';
import { assetSourcePath, bundledManifestPath, readBundledAssetManifest, validateAssetManifest } from './asset-manifest.js';
import { checkedPath, readState } from './init-transaction.js';
import { memberOf, nodeValue, parseJsonText, replaceWithValue, setObjectMember, type JsonNode } from './json-text-edit.js';
import type { AiToolId } from './ai-tool-adapter.js';
import type { Locale } from '../i18n.js';

const shared = '.agents/openlogos/';
const ownerPath = shared + 'manifest.json';
const hooksPath = '.agents/hooks.json';
const piSettings = '.pi/settings.json';
const agy = shared + 'antigravity.cjs';
const pi = '.pi/extensions/openlogos.ts';
const packageRoot = dirname(bundledManifestPath());
const hash = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export const isProjectHost = (id: string) => id === 'pi' || id === 'antigravity';

function uniqueKeys(node: JsonNode): boolean {
  if (node.kind === 'array') return node.items.every(uniqueKeys);
  if (node.kind !== 'object') return true;
  return new Set(node.members.map(m => m.key)).size === node.members.length
    && node.members.every(m => uniqueKeys(m.value));
}

function readObject(text: string, path: string) {
  try {
    const value: unknown = JSON.parse(text);
    if (object(value) && uniqueKeys(parseJsonText(text))) return value;
  } catch { /* 错误中不包含用户文件的原文 */ }
  throw new Error('配置文件格式无效：' + path);
}

function runtimeFiles(tools: readonly string[]) {
  const files = new Map([
    [shared + 'guard.cjs', 'host-templates/guard.cjs'],
    [shared + 'evidence.cjs', 'host-templates/evidence.cjs'],
    [shared + 'guard-post-check.cjs', 'claude-plugin-template/bin/guard-post-check.cjs'],
  ]);
  if (tools.includes('antigravity')) files.set(agy, 'host-templates/antigravity.cjs');
  if (tools.includes('pi')) files.set(pi, 'host-templates/openlogos.ts');
  return files;
}

function handler(root: string) {
  const file = join(realpathSync(root), agy);
  if (/[\r\n]/.test(file) || (process.platform === 'win32' && /[%!"]/.test(file))) throw new Error('无法安全引用 Hook 路径：' + file);
  const quoted = process.platform === 'win32' ? '"' + file + '"' : "'" + file.replaceAll("'", "'\\''") + "'";
  return { type: 'command', command: 'node ' + quoted, timeout: 10 };
}

function validHandler(item: unknown, expected: ReturnType<typeof handler>, enabled: boolean) {
  return object(item) && item.type === expected.type && item.command === expected.command
    && item.timeout === expected.timeout && (!enabled || item.enabled === undefined || item.enabled === true);
}

function registered(entry: unknown, expected: ReturnType<typeof handler>, enabled: boolean) {
  if (!object(entry) || (enabled && entry.enabled !== undefined && entry.enabled !== true)) return false;
  if (!Array.isArray(entry.SessionStart) || !Array.isArray(entry.PreToolUse)) return false;
  const starts = entry.SessionStart.filter(h => validHandler(h, expected, enabled));
  const guards = entry.PreToolUse.filter(object).flatMap(g =>
    (g.matcher === '*' || g.matcher === '') && (!enabled || g.enabled === undefined || g.enabled === true)
    && Array.isArray(g.hooks) ? g.hooks.filter(h => validHandler(h, expected, enabled)) : []);
  return starts.length === 1 && guards.length === 1;
}

function piDisabled(root: string, validate = false) {
  const settings = readState(root, piSettings);
  if (!settings) return false;
  const cfg = readObject(settings.bytes.toString(), piSettings);
  const list = cfg.extensions;
  if (validate) {
    const switches = [cfg.noExtensions, cfg.enableExtensions, cfg.enableProjectExtensions, object(list) ? list.enabled : undefined];
    if (switches.some(v => v !== undefined && typeof v !== 'boolean')
        || (list !== undefined && typeof list !== 'boolean' && !object(list) && !Array.isArray(list))) {
      throw new Error('Pi 扩展开关配置无效：' + piSettings);
    }
  }
  return cfg.noExtensions === true || cfg.enableExtensions === false || cfg.enableProjectExtensions === false
    || list === false || (object(list) && list.enabled === false)
    || (Array.isArray(list) && list.some(s => typeof s === 'string' && /^[-!]/.test(s)
      && /^(?:(?:\.\/)?(?:\.pi\/)?extensions\/?)?(?:openlogos(?:\.ts)?|\*{1,2}(?:\/\*)?(?:\.ts)?)?$/.test(s.slice(1))));
}

interface Ownership {
  version: string;
  files: Record<string, string>;
  hook?: string;
}

function ownership(bytes: Buffer | undefined): Ownership | undefined {
  if (!bytes) return;
  const data = readObject(bytes.toString(), ownerPath);
  const runtime = runtimeFiles(['antigravity', 'pi']);
  if (!object(data.files) || typeof data.version !== 'string' || !data.version
      || (data.hook !== undefined && (typeof data.hook !== 'string' || !/^[a-f0-9]{64}$/.test(data.hook)))
      || new Set(Object.keys(data.files).map(p => p.toLowerCase())).size !== Object.keys(data.files).length
      || Object.entries(data.files).some(([path, digest]) =>
        !(/^\.agents\/skills\/[a-z0-9-]+\//.test(path) || runtime.has(path))
        || path.includes('\\') || path.split('/').some(part => !part || part === '..' || part === '.')
        || typeof digest !== 'string' || !/^[0-9a-f]{64}$/.test(digest))) throw new Error('归属文件无效：' + ownerPath);
  return data as unknown as Ownership;
}

/** 只替换旧清单能够证明归属的处理器字段，不重新序列化同组用户钩子。 */
function mergeRegistration(original: string, item: ReturnType<typeof handler>, previous?: string) {
  const doc = readObject(original, hooksPath);
  const tree = parseJsonText(original);
  const entry = memberOf(tree, 'openlogos')?.value;
  if (!entry) {
    const value = { SessionStart: [item], PreToolUse: [{ matcher: '*', hooks: [item] }] };
    return setObjectMember(original, tree, tree, 'openlogos', value);
  }
  const conflict = () => new Error('Hook 同名或归属不明：' + hooksPath);
  if (!previous || !object(doc.openlogos)) throw conflict();
  const list = (parent: JsonNode, key: string) => {
    const node = memberOf(parent, key)?.value;
    if (node?.kind !== 'array') throw conflict();
    return node.items;
  };
  const switches = (value: Record<string, unknown>) => {
    if (value.enabled !== undefined && typeof value.enabled !== 'boolean') throw conflict();
  };
  switches(doc.openlogos);
  const starts = list(entry, 'SessionStart');
  const guards = list(entry, 'PreToolUse').flatMap(group => {
    const value = nodeValue(original, group);
    if (!object(value) || (value.matcher !== '*' && value.matcher !== '')) return [];
    switches(value);
    return list(group, 'hooks');
  });
  const edits: Array<{ node: JsonNode; value: unknown }> = [];
  for (const handlers of [starts, guards]) {
    const matches = handlers.filter(node => {
      const current = nodeValue(original, node);
      if (!object(current)) return false;
      const { type, command, timeout } = current;
      return hash(JSON.stringify({ type, command, timeout })) === previous || validHandler(current, item, false);
    });
    if (matches.length !== 1) throw conflict();
    const current = nodeValue(original, matches[0]) as Record<string, unknown>;
    switches(current);
    for (const [key, value] of Object.entries(item)) {
      const field = memberOf(matches[0], key)?.value;
      if (!field) throw conflict();
      if (current[key] !== value) edits.push({ node: field, value });
    }
  }
  let result = original;
  for (const { node, value } of edits.sort((a, b) => b.node.start - a.node.start)) {
    result = replaceWithValue(result, node, value);
  }
  return result;
}

/** 预检只读。技能目录以名称和相对文件逐项核对，不能整目录接管。 */
export function planProjectHosts(root: string, tools: AiToolId[], locale: Locale,
  descriptions: Record<string, Record<Locale, string>>, source = packageRoot) {
  const manifest = readBundledAssetManifest(join(source, 'asset-manifest.json'));
  validateAssetManifest(manifest, source);
  const files = new Map<string, Buffer>();
  const expected = new Map<string, ReturnType<typeof readState>>();
  const disabled = new Set<string>();
  const before = (path: string) => {
    const state = readState(root, path);
    expected.set(path, state);
    return state?.bytes;
  };
  const old = ownership(before(ownerPath));
  const owner: Ownership = { version: manifest.version, files: {} };
  const fold = new Set<string>();
  const add = (path: string, data: Buffer) => {
    if (files.get(path)?.equals(data)) return;
    if (fold.has(path.toLowerCase())) throw new Error('公共目标冲突：' + path);
    fold.add(path.toLowerCase());
    const current = before(path);
    const previous = old?.files[path];
    if (current && (!previous || (hash(current) !== previous && !current.equals(data)))) {
      throw new Error('归属不明或内容已改动：' + path);
    }
    owner.files[path] = hash(data);
    files.set(path, data);
  };
  const sources = new Map([...manifest.skills, ...manifest.plugins].map(e => [e.path, e.sha256]));
  const asset = (path: string) => {
    const data = readFileSync(assetSourcePath(source, path));
    if (hash(data) !== sources.get(path)) throw new Error('制品缺失或摘要不符：' + path);
    return data;
  };
  for (const [target, src] of runtimeFiles(tools)) add(target, asset(src));
  for (const [name, desc] of Object.entries(descriptions)) {
    const dir = '.agents/skills/' + name;
    if (existsSync(checkedPath(root, dir)) && !old?.files[dir + '/SKILL.md']) throw new Error('用户技能同名：' + dir);
    const prefix = 'skills/' + name + '/';
    const en = prefix + 'SKILL.en.md';
    let text = asset(locale === 'en' && sources.has(en) ? en : prefix + 'SKILL.md').toString();
    if (!text.startsWith('---')) {
      text = '---\nname: ' + name + '\ndescription: ' + JSON.stringify(desc[locale]) + '\n---\n\n' + text;
    }
    const meta = parse(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)?.[1] ?? '');
    if (meta?.name !== name || typeof meta.description !== 'string' || !meta.description.trim()) {
      throw new Error('技能元数据不匹配：' + dir);
    }
    add(dir + '/SKILL.md', Buffer.from(text));
    for (const { path } of manifest.skills) {
      if (path.startsWith(prefix) && !/^SKILL(?:\.en)?\.md$/.test(path.slice(prefix.length))) {
        add(dir + '/' + path.slice(prefix.length), asset(path));
      }
    }
  }

  if (tools.includes('antigravity')) {
    const original = before(hooksPath)?.toString() ?? '{}';
    const item = handler(root);
    owner.hook = hash(JSON.stringify(item));
    const merged = mergeRegistration(original, item, old?.hook);
    const entry = readObject(merged, hooksPath).openlogos;
    if (!registered(entry, item, false)) throw new Error('Hook 合并校验失败：' + hooksPath);
    if (!registered(entry, item, true)) disabled.add('antigravity');
    files.set(hooksPath, Buffer.from(merged));
  }
  if (tools.includes('pi') && piDisabled(root, true)) disabled.add('pi');
  files.set(ownerPath, Buffer.from(JSON.stringify(owner, null, 2) + '\n'));
  const status = (paths: string[]) => !paths.some(p => expected.get(p)) ? 'installed'
    : paths.some(p => !expected.get(p)?.bytes.equals(files.get(p)!)) ? 'updated' : 'unchanged';
  const common = [...files.keys()].filter(p => ![agy, pi, hooksPath, ownerPath].includes(p));
  const summary = (locale: Locale) => {
    const zh = locale === 'zh';
    const label = (paths: string[]) => {
      const state = status(paths);
      return zh ? { installed: '已安装', updated: '已更新', unchanged: '未变化' }[state] : state;
    };
    const lines = ['  ✓ AGENTS.md / .agents/skills/ / .agents/openlogos/ ' + label(common)];
    for (const id of tools.filter(isProjectHost)) {
      const antigravity = id === 'antigravity';
      const paths = antigravity ? [agy, hooksPath] : [pi];
      const prefix = (antigravity ? 'Antigravity CLI ' : 'Pi ') + paths.join(' + ') + ' ' + label(paths);
      if (disabled.has(id)) {
        lines.push('  ⚠ ' + prefix + (zh ? '，已保留禁用设置。不可无人值守，请检查宿主设置后重启会话。'
          : ' (disabled). Check host settings and restart. Unattended execution is unavailable.'));
      } else if (antigravity) {
        lines.push('  ✓ ' + prefix + (zh ? '。首次从项目根启动 agy 时，请确认项目信任并用 /hooks 核对加载。Hook 超时或未运行时可能放行。'
          : '. Start agy at the project root, review trust and check /hooks. A missing or timed-out hook may allow execution.'));
      } else {
        lines.push('  ✓ ' + prefix + (zh ? '。首次从项目根启动 pi 时，请自行决定是否信任项目。信任不会批准工具调用。'
          : '. Start pi at the project root and review trust. Trust does not authorize tool calls.'));
      }
    }
    lines.push(zh ? '请核对实际回调，异常时在独立终端运行 openlogos status。'
      : 'Check actual callbacks. Run openlogos status in a separate terminal if needed.');
    return lines;
  };
  return { files, expected, manifest, summary };
}

export type HostInstallation = 'invalid' | 'missing' | 'disabled' | 'drift' | 'current';

/** 与分层检查共用文件及注册判据。诊断只检查选中宿主，另一端的禁用不影响本端。 */
export function projectHostInstallation(root: string, host: 'antigravity' | 'pi'): HostInstallation {
  try {
    const manifest = readBundledAssetManifest();
    const issues = new Set<HostInstallation>();
    const stampPath = 'logos/.openlogos-sync.json';
    const stamp = readState(root, stampPath);
    if (!stamp) issues.add('missing');
    else {
      const value = readObject(stamp.bytes.toString(), stampPath);
      if (typeof value.managedAssetsHash !== 'string' || typeof value.planContractVersion !== 'string') return 'invalid';
      if (value.managedAssetsHash !== manifest.payloadHash || value.planContractVersion !== manifest.planContractVersion) issues.add('drift');
    }
    if (!ownership(readState(root, ownerPath)?.bytes)) issues.add('missing');
    for (const path of runtimeFiles([host]).keys()) {
      if (!readState(root, path)) issues.add('missing');
    }
    if (host === 'antigravity') {
      const raw = readState(root, hooksPath);
      const text = raw?.bytes.toString() ?? '{}';
      const doc = readObject(text, hooksPath);
      if (!('openlogos' in doc)) issues.add('missing');
      else {
        const entry = doc.openlogos;
        if (!object(entry) || (entry.enabled !== undefined && typeof entry.enabled !== 'boolean')) return 'invalid';
        if (entry.enabled === false) issues.add('disabled');
        if (!('SessionStart' in entry) || !('PreToolUse' in entry)) issues.add('missing');
        else if (!Array.isArray(entry.SessionStart) || !Array.isArray(entry.PreToolUse)) return 'invalid';
        else {
          const command = handler(root).command;
          const groups = entry.PreToolUse.filter(object);
          const handlers = groups.flatMap(g => Array.isArray(g.hooks) ? g.hooks : []).filter(object);
          if (!entry.SessionStart.length || !handlers.length) issues.add('missing');
          const managed = [...entry.SessionStart.filter(object), ...handlers].filter(h => h.command === command);
          const owners = groups.filter(g => Array.isArray(g.hooks) && g.hooks.some(h => managed.includes(h)));
          for (const item of [...managed, ...owners]) {
            if (item.enabled !== undefined && typeof item.enabled !== 'boolean') return 'invalid';
            if (item.enabled === false) issues.add('disabled');
          }
        }
      }
    } else if (piDisabled(root, true)) issues.add('disabled');
    if (issues.has('missing')) return 'missing';
    if (issues.has('disabled')) return 'disabled';
    const { drift, unregistered } = checkProjectHosts(root, [host]);
    return issues.has('drift') || drift.length || unregistered.length ? 'drift' : 'current';
  } catch { return 'invalid'; }
}

/** 只比较静态文件，不加载用户的 Hook 或扩展。 */
export function checkProjectHosts(root: string, tools: string[]) {
  const drift: string[] = [];
  const unregistered: string[] = [];
  let owner: Ownership | undefined;
  try { owner = ownership(readState(root, ownerPath)?.bytes); } catch { /* 归属异常 */ }
  if (!owner) drift.push(ownerPath);
  const manifest = readBundledAssetManifest();
  const sources = manifest.plugins;
  if (owner && owner.version !== manifest.version) drift.push(ownerPath);
  for (const [rel, src] of runtimeFiles(tools)) {
    try {
      const digest = hash(readFileSync(assetSourcePath(packageRoot, src)));
      const actual = readState(root, rel);
      if (sources.find(e => e.path === src)?.sha256 !== digest || !actual
          || hash(actual.bytes) !== digest || owner?.files[rel] !== digest) drift.push(rel);
    } catch { drift.push(rel); }
  }
  if (tools.includes('antigravity')) {
    try {
      const item = handler(root);
      const doc = JSON.parse(readState(root, hooksPath)?.bytes.toString() ?? '{}');
      if (owner?.hook !== hash(JSON.stringify(item)) || !registered(doc.openlogos, item, true)) unregistered.push(hooksPath);
    } catch { unregistered.push(hooksPath); }
  }
  if (tools.includes('pi')) {
    try { if (piDisabled(root)) unregistered.push(piSettings); } catch { unregistered.push(piSettings); }
  }
  return { drift, unregistered };
}
