#!/usr/bin/env node
/**
 * 本仓 prod 发布门禁（release-gate-and-shared-coverage 决策 C02、C03；部署方案「本仓 prod 发布（release-gate-and-shared-coverage）」；
 * 功能规格 §2.116.8）。把「部署前要求发布级验收通过」装进本仓不经过 openlogos deploy 的实际发布入口。
 *
 *   apply                                  把入库声明 scripts/repo-release-policy.json 应用到本机 logos/environments.yaml 与
 *                                          logos/logos.config.json：先核对两个文件，都可应用时才写入；缺失补齐；冲突报错退出、
 *                                          不改写；从不删除或削弱门禁；本仓旧的共享路径清单逐项相同时迁移为空清单。
 *   preflight                              发布准备：实际调用的全局 CLI 必须能识别 require_release_pass
 *                                          （openlogos env show prod --format json 输出 require_release_pass: true）。
 *   tag --commit <SHA> --tag <vX.Y.Z>      核对 prod 版本通道未决记录指向该 SHA、该 SHA 在 release_platform 上有发布级 PASS 后，
 *                                          在同一 SHA 上创建注释 tag，说明中嵌入该次发布级运行记录。
 *   check-tag --tag <vX.Y.Z> [--commit <SHA>]
 *                                          npm 入口（publish.yml，npm publish 之前）：从注释 tag 说明取出运行记录，以本次构建产物
 *                                          中的 evaluateReleaseCheck 判定 tag 指向的 SHA 在 release_platform 上为 PASS。
 *   deploy-website --commit <SHA|HEAD>     官网入口（website 的 npm run deploy）：核对该 SHA 的本机发布级 PASS 后，在该 SHA 的
 *                                          隔离检出中安装依赖、构建并上传到生产分支（--branch，与 publish.yml 相同；隔离检出为
 *                                          detached HEAD，不带分支会发成 Preview），结束后移除检出；工作区中未提交的修改不进入产物。
 *
 * 全局选项：--root <仓库根>（缺省为本脚本上一级目录）。失败时以 1 退出并输出原因；不合格时不执行任何外部写入。
 * tag 说明中的运行记录用于发现漏跑或跳过发布级验收的发布，不防有意伪造。
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ENV_REL = 'logos/environments.yaml';
export const CONFIG_REL = 'logos/logos.config.json';
export const POLICY_REL = 'scripts/repo-release-policy.json';
export const HISTORY_REL = 'logos/resources/verify/history';
export const PENDING_DIR_REL = 'logos/.openlogos-runtime/deploy-pending';
export const GUARD_REL = 'logos/.openlogos-guard';
export const EVIDENCE_BEGIN = '<!-- openlogos-release-evidence:begin -->';
export const EVIDENCE_END = '<!-- openlogos-release-evidence:end -->';
const WIN = process.platform === 'win32';

export class GateError extends Error {}
const fail = message => { throw new GateError(message); };

export function loadPolicy(root) {
  return JSON.parse(readFileSync(join(root, POLICY_REL), 'utf-8'));
}

/**
 * 只有需要经 shell 解析批处理入口（Windows 上的 openlogos.cmd）的命令才走 shell；git 直接以参数数组执行，
 * 避免 cmd.exe 把 `<SHA>^{commit}` 中的 `^` 当作转义符吞掉（code-r1 F3）。
 */
export function needsShell(cmd, platform = process.platform) {
  return platform === 'win32' && cmd !== 'git';
}

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf-8', shell: needsShell(cmd), maxBuffer: 64 * 1024 * 1024, ...opts });
  return { status: r.error ? null : r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', error: r.error ?? null };
}
function git(root, args) {
  const r = run('git', args, { cwd: root });
  return r.status === 0 ? r.stdout.trim() : null;
}
function resolveCommit(root, ref) {
  const sha = typeof ref === 'string' && ref !== '' && !ref.startsWith('-') ? git(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]) : null;
  if (!sha) fail(`无法解析提交：${ref}`);
  return sha;
}
/** 调用 PATH 上的全局 openlogos，返回 --format json 的 data 或 error。 */
function openlogosJson(root, args) {
  const r = run('openlogos', [...args, '--format', 'json'], { cwd: root });
  if (r.error) fail(`无法启动全局 openlogos：${r.error.message}`);
  const last = text => text.trim().split('\n').reverse().find(l => l.trim().startsWith('{'));
  let data = null;
  let error = null;
  try { data = JSON.parse(last(r.stdout) ?? 'null')?.data ?? null; } catch { /* 无 stdout envelope */ }
  try { error = JSON.parse(last(r.stderr) ?? 'null')?.error ?? null; } catch { /* 无 stderr envelope */ }
  return { status: r.status, data, error, stderr: r.stderr };
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ───────────────────────────── apply ───────────────────────────── */

function loadYaml(root) {
  return createRequire(join(root, 'cli', 'package.json'))('yaml');
}

/** 本仓 cli 构建产物中的 verify 模块（发布级命令选择与 verify 共用同一实现，code-r2 F2）。 */
async function loadVerifyModule(root) {
  const file = join(root, 'cli', 'dist', 'commands', 'verify.js');
  if (!existsSync(file)) fail(`找不到 cli 构建产物 ${file}；请先在 cli/ 执行 npm ci && npm run build`);
  return import(pathToFileURL(file).href);
}

/**
 * 以 verify 自身的规则（releaseVerifyCommandGroups：配置归一化含旧字段 test_command、按已登记模块选择命令组）求一份配置在
 * 本仓下发布级实际会执行的命令组。config 为 undefined 时读取本机现有配置，否则在一次性目录中按给定配置求值。
 */
async function releaseCommandsFor(root, config) {
  const { releaseVerifyCommandGroups } = await loadVerifyModule(root);
  if (config === undefined) return releaseVerifyCommandGroups(root);
  const dir = mkdtempSync(join(tmpdir(), 'openlogos-release-gate-cfg-'));
  try {
    mkdirSync(join(dir, 'logos'), { recursive: true });
    writeFileSync(join(dir, CONFIG_REL), JSON.stringify(config));
    if (existsSync(join(root, 'logos/logos-project.yaml'))) copyFileSync(join(root, 'logos/logos-project.yaml'), join(dir, 'logos/logos-project.yaml'));
    return releaseVerifyCommandGroups(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** 核对两个本机配置文件，返回 { conflicts, writes }；不写任何文件。 */
export async function planApply(root, policy = loadPolicy(root)) {
  const YAML = loadYaml(root);
  const conflicts = [];
  const writes = [];
  const hints = [];
  const prod = policy.prod;
  const entry = { id: prod.id, name: prod.name, tier: prod.tier, deploy: prod.deploy, require_release_pass: prod.require_release_pass };

  const envPath = join(root, ENV_REL);
  if (!existsSync(envPath)) {
    writes.push({ rel: ENV_REL, content: YAML.stringify({ schema_version: 1, environments: [entry] }, { lineWidth: 0 }), note: '新建登记表并写入 prod' });
  } else {
    const doc = YAML.parseDocument(readFileSync(envPath, 'utf-8'));
    const js = doc.errors.length === 0 ? doc.toJS() : null;
    if (!js || !Array.isArray(js.environments)) {
      conflicts.push(`${ENV_REL} 无法解析或缺少 environments 列表`);
    } else {
      const idx = js.environments.findIndex(e => e && e.id === prod.id);
      if (idx < 0) {
        doc.get('environments').add(doc.createNode(entry));
        writes.push({ rel: ENV_REL, content: doc.toString({ lineWidth: 0 }), note: '新增 prod 条目' });
      } else {
        const current = js.environments[idx];
        const node = doc.get('environments').get(idx);
        const notes = [];
        if (current.deploy === undefined || current.deploy === null) {
          node.set('deploy', doc.createNode(prod.deploy));
          notes.push('补齐 prod.deploy');
        } else if (!same({ mode: current.deploy.mode, plan_section: current.deploy.plan_section }, prod.deploy)) {
          conflicts.push(`${ENV_REL} 的 prod.deploy 与声明不一致（本机 mode=${current.deploy.mode}，plan_section=${current.deploy.plan_section ?? 'null'}；声明 mode=${prod.deploy.mode}，plan_section=${prod.deploy.plan_section}）`);
        }
        if (current.require_release_pass === undefined) {
          node.set('require_release_pass', prod.require_release_pass);
          notes.push('补齐 prod.require_release_pass');
        } else if (current.require_release_pass !== prod.require_release_pass) {
          conflicts.push(`${ENV_REL} 的 prod.require_release_pass 为 ${JSON.stringify(current.require_release_pass)}，声明要求 ${JSON.stringify(prod.require_release_pass)}（apply 不削弱门禁，也不改写冲突值）`);
        }
        if (notes.length > 0) writes.push({ rel: ENV_REL, content: doc.toString({ lineWidth: 0 }), note: notes.join('、') });
      }
    }
  }

  const cfgPath = join(root, CONFIG_REL);
  const testCommand = { result_path: policy.verify.result_path, pre_run_command: policy.verify.pre_run_command };
  if (!existsSync(cfgPath)) {
    writes.push({
      rel: CONFIG_REL,
      content: `${JSON.stringify({ verify: { ...testCommand, layered: { shared_paths: policy.shared_paths } } }, null, 2)}\n`,
      note: '新建配置并写入本仓测试入口与共享路径清单',
    });
  } else {
    let cfg = null;
    try { cfg = JSON.parse(readFileSync(cfgPath, 'utf-8')); } catch { /* 下方报冲突 */ }
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
      conflicts.push(`${CONFIG_REL} 无法解析`);
    } else {
      const current = cfg.verify?.layered?.shared_paths;
      const notes = [];
      // 发布级验收须有测试入口（code-r1 F2、code-r2 F2）：按 verify 自身的选择规则判断——已能选出命令时保留原有选择、
      // 不改写任何命令字段；选不出命令时才补齐本仓入口
      const hasCommand = (await releaseCommandsFor(root)).length > 0;
      if (!hasCommand) {
        const verify = (cfg.verify && typeof cfg.verify === 'object') ? cfg.verify : (cfg.verify = {});
        if (verify.result_path === undefined) verify.result_path = testCommand.result_path;
        verify.pre_run_command = testCommand.pre_run_command;
        notes.push('补齐本仓测试入口 verify.pre_run_command');
      } else {
        // bundle-assets-and-decision-sync（§2.127.4）：恰为旧默认测试入口时迁移为显式资产校验入口；
        // 其他自定义命令不改写，只提示手工加入资产校验模式
        const currentCommand = cfg.verify?.pre_run_command;
        if (typeof currentCommand === 'string' && policy.legacy_pre_run_command && currentCommand === policy.legacy_pre_run_command
          && currentCommand !== testCommand.pre_run_command) {
          cfg.verify.pre_run_command = testCommand.pre_run_command;
          notes.push('把本仓旧测试入口迁移为显式资产校验入口');
        } else if (typeof currentCommand === 'string' && currentCommand !== testCommand.pre_run_command
          && !currentCommand.includes('test-with-assets-check') && !currentCommand.includes('OPENLOGOS_BUNDLED_ASSETS_MODE')) {
          hints.push(`${CONFIG_REL} 的 verify.pre_run_command 为自定义命令，apply 不改写；请手工加入 OPENLOGOS_BUNDLED_ASSETS_MODE=check（或改用 ${testCommand.pre_run_command}），使验收只校验随包资产、不改写`);
        }
      }
      let note = null;
      if (current === undefined) note = '补齐 verify.layered.shared_paths';
      else if (same(current, policy.shared_paths)) note = null;
      else if (same(current, policy.legacy_shared_paths)) note = '把本仓旧共享路径清单迁移为空清单';
      else conflicts.push(`${CONFIG_REL} 的 verify.layered.shared_paths 与声明及本仓旧清单都不一致（apply 不改写自定义清单）`);
      if (note) {
        const verify = (cfg.verify && typeof cfg.verify === 'object') ? cfg.verify : (cfg.verify = {});
        const layered = (verify.layered && typeof verify.layered === 'object') ? verify.layered : (verify.layered = {});
        layered.shared_paths = [...policy.shared_paths];
        notes.push(note);
      }
      if (!hasCommand && (await releaseCommandsFor(root, cfg)).length === 0) {
        conflicts.push(`${CONFIG_REL} 补齐本仓测试入口后，verify 仍选不出发布级命令（例如 verify.modules.<id> 的覆盖为空），apply 不改写模块覆盖，请人工修正 verify 配置`);
      } else if (notes.length > 0) {
        writes.push({ rel: CONFIG_REL, content: `${JSON.stringify(cfg, null, 2)}\n`, note: notes.join('、') });
      }
    }
  }
  return { conflicts, writes, hints };
}

export async function apply(root) {
  const { conflicts, writes, hints } = await planApply(root);
  if (conflicts.length > 0) fail(`本机配置与声明冲突，未写入任何文件：\n  - ${conflicts.join('\n  - ')}`);
  for (const w of writes) writeFileSync(join(root, w.rel), w.content);
  const lines = writes.map(w => `${w.rel}：${w.note}`);
  // 提示项不计入写入，经 lines.hints 交给调用方输出
  lines.hints = hints;
  return lines;
}

/* ─────────────────────────── preflight ─────────────────────────── */

export async function preflight(root, policy = loadPolicy(root)) {
  const r = openlogosJson(root, ['env', 'show', policy.prod.id]);
  if (r.status !== 0 || !r.data) fail(`openlogos env show ${policy.prod.id} 失败：${r.error?.message ?? r.stderr.trim()}`);
  if (r.data.require_release_pass !== true) {
    fail(`全局 CLI 的 env show ${policy.prod.id} 没有输出 require_release_pass: true——实际调用的 CLI 早于 0.16.35、不识别该字段，或本机尚未应用声明。请先升级 CLI 到不低于 0.16.35，并执行 node scripts/release-gate.mjs apply；在此之前不开放新发布流程。`);
  }
  const mode = r.data.environment?.deploy?.mode;
  if (mode !== undefined && mode !== policy.prod.deploy.mode) fail(`prod 的 deploy.mode 为 ${mode}，声明为 ${policy.prod.deploy.mode}`);
  const plan = await planApply(root, policy);
  if (plan.conflicts.length > 0 || plan.writes.length > 0) {
    fail(`本机配置尚未与声明一致（${[...plan.conflicts, ...plan.writes.map(w => `${w.rel}：${w.note}`)].join('；')}）；请先执行 node scripts/release-gate.mjs apply`);
  }
  return `全局 CLI 已识别 prod 的发布级验收门禁（require_release_pass: true）`;
}

/* ──────────────────────── 发布级结论（本机） ──────────────────────── */

/** 本机对该提交的发布级结论须为 PASS 且在 release_platform 上；返回所依据的运行记录。 */
export function localReleaseRun(root, sha, policy = loadPolicy(root)) {
  const r = openlogosJson(root, ['verify', '--release', '--check', '--commit', sha]);
  if (!r.data) fail(`openlogos verify --release --check 失败：${r.error?.message ?? r.stderr.trim()}`);
  if (r.data.platform !== policy.release_platform) {
    fail(`本机平台 ${r.data.platform} 不是声明的发布平台 ${policy.release_platform}；本仓只认发布平台上的发布级结论`);
  }
  if (!r.data.valid || !r.data.latest) {
    fail(`提交 ${sha} 在 ${policy.release_platform} 上没有发布级 PASS（${r.data.reason ?? 'no_conclusive_run'}）。请在该提交、工作区干净时执行 openlogos verify --release。`);
  }
  const file = join(root, HISTORY_REL, `${r.data.latest.run_id}.json`);
  if (!existsSync(file)) fail(`找不到发布级运行记录 ${HISTORY_REL}/${r.data.latest.run_id}.json`);
  const record = JSON.parse(readFileSync(file, 'utf-8'));
  if (record.commit?.head !== sha) fail(`运行记录 ${record.run_id} 的提交 ${record.commit?.head} 不是 ${sha}`);
  return record;
}

/* ────────────────────────────── tag ────────────────────────────── */

export function tag(root, { commit, tag: name }, policy = loadPolicy(root)) {
  if (!name || name.startsWith('-')) fail('缺少 --tag <vX.Y.Z>');
  const sha = resolveCommit(root, commit);
  if (git(root, ['rev-parse', '--verify', '--quiet', `refs/tags/${name}`])) fail(`tag ${name} 已存在；失败的 tag 不删除、不复用，请以新 patch 版本重新发布`);
  // tag 与 prod 未决记录必须是同一提交（code-r1 F4）：否则账本记的是未决记录的提交，发布的却是 tag 的提交
  const pendingPath = join(root, PENDING_DIR_REL, `${policy.prod.id}.json`);
  if (!existsSync(pendingPath)) fail(`prod 没有未决部署记录；请先过门：${channelsHint(policy, sha)}`);
  let pending = null;
  try { pending = JSON.parse(readFileSync(pendingPath, 'utf-8')); } catch { fail(`prod 未决部署记录无法解析：${pendingPath}`); }
  if (pending === null || typeof pending !== 'object') fail(`prod 未决部署记录无法解析：${pendingPath}`);
  if (pending.environment !== policy.prod.id) fail(`prod 未决部署记录的环境是 ${pending.environment}，不是 ${policy.prod.id}`);
  if (pending.mode !== 'agent') fail(`prod 未决部署记录的 mode=${pending.mode}，不是 agent 部署；${channelsHint(policy, sha)}`);
  if (pending.channel === 'proposal') {
    // 发布提案内经提案通道过门（release-0-16-52 决策 C12）：未决记录的提案须是 guard 记录的唯一活跃提案
    const active = activeChange(root);
    if (typeof pending.slug !== 'string' || pending.slug === '') fail(`prod 未决部署记录是提案通道，但没有提案名；${channelsHint(policy, sha)}`);
    if (active === null) fail(`prod 未决部署记录是提案通道（提案 ${pending.slug}），但 ${GUARD_REL} 缺失或无法解析，无法确认它是当前活跃提案；${channelsHint(policy, sha)}`);
    if (active !== pending.slug) fail(`prod 未决部署记录的提案 ${pending.slug} 与 ${GUARD_REL} 的活跃提案 ${active} 不一致；提案通道须与 guard 的活跃提案一致。${channelsHint(policy, sha)}`);
  } else if (pending.channel !== 'version') {
    fail(`prod 未决部署记录的通道 channel=${pending.channel} 不受理；${channelsHint(policy, sha)}`);
  }
  if (pending.ref_requested !== sha) fail(`prod 未决部署记录的提交是 ${pending.ref_requested}，不是要打 tag 的 ${sha}；tag、发布级运行与未决记录必须是同一提交`);
  const record = localReleaseRun(root, sha, policy);
  const dir = mkdtempSync(join(tmpdir(), 'openlogos-release-tag-'));
  try {
    const msg = join(dir, 'message.txt');
    writeFileSync(msg, `${name}\n\nOpenLogos release-level verification evidence (release-gate-and-shared-coverage).\n\n${EVIDENCE_BEGIN}\n${JSON.stringify(record)}\n${EVIDENCE_END}\n`);
    const r = run('git', ['tag', '-a', name, sha, '-F', msg], { cwd: root });
    if (r.status !== 0) fail(`创建 tag 失败：${r.stderr.trim()}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return `已在 ${sha} 上创建注释 tag ${name}，嵌入发布级运行 ${record.run_id}`;
}

/** 两种合法过门通道的提示（release-0-16-52 决策 C12）。 */
function channelsHint(policy, sha) {
  return `合法通道有两种：没有活跃提案时用版本通道 openlogos deploy --env ${policy.prod.id} --channel version --ref ${sha}；在发布提案内（该提案即 ${GUARD_REL} 的活跃提案、处于 ready-to-deploy）用提案通道 openlogos deploy --env ${policy.prod.id}`;
}

/** guard 记录的活跃提案名；guard 缺失、无法解析或没有 activeChange 时为 null。 */
function activeChange(root) {
  const file = join(root, GUARD_REL);
  if (!existsSync(file)) return null;
  try {
    const guard = JSON.parse(readFileSync(file, 'utf-8'));
    return guard !== null && typeof guard === 'object' && typeof guard.activeChange === 'string' && guard.activeChange !== '' ? guard.activeChange : null;
  } catch {
    return null;
  }
}

/* ─────────────────────────── check-tag ─────────────────────────── */

/** 从 tag 说明中取出嵌入的运行记录；没有时返回 null。 */
export function extractEvidence(text) {
  const start = text.indexOf(EVIDENCE_BEGIN);
  const end = text.indexOf(EVIDENCE_END);
  if (start < 0 || end < start) return null;
  try { return JSON.parse(text.slice(start + EVIDENCE_BEGIN.length, end).trim()); } catch { return null; }
}

export async function checkTag(root, { tag: name, commit }, policy = loadPolicy(root)) {
  if (!name || name.startsWith('-')) fail('缺少 --tag <vX.Y.Z>');
  const type = git(root, ['cat-file', '-t', `refs/tags/${name}`]);
  if (type === null) fail(`找不到 tag ${name}`);
  if (type !== 'tag') fail(`tag ${name} 是轻量 tag，没有携带发布级证据；请用 node scripts/release-gate.mjs tag 创建注释 tag`);
  const target = resolveCommit(root, `refs/tags/${name}`);
  if (commit && resolveCommit(root, commit) !== target) fail(`tag ${name} 指向 ${target}，不是本次构建的提交 ${commit}`);
  const contents = git(root, ['for-each-ref', '--format=%(contents)', `refs/tags/${name}`]) ?? '';
  const record = extractEvidence(contents);
  if (!record) fail(`tag ${name} 的说明中没有发布级运行记录`);
  if (record.commit?.head !== target) fail(`tag ${name} 携带的运行记录属于提交 ${record.commit?.head}，不是 tag 指向的 ${target}`);
  const dist = join(root, 'cli', 'dist', 'commands', 'verify-release.js');
  if (!existsSync(dist)) fail(`找不到构建产物 ${dist}；check-tag 须在 cli 构建之后执行`);
  const { evaluateReleaseCheck } = await import(pathToFileURL(dist).href);
  const check = evaluateReleaseCheck([record], target, policy.release_platform);
  if (!check.valid) fail(`tag ${name} 携带的运行记录不能证明 ${target} 在 ${policy.release_platform} 上发布级 PASS（${check.reason}）`);
  return `tag ${name} → ${target}：携带 ${policy.release_platform} 上的发布级 PASS（${record.run_id}）`;
}

/* ───────────────────────── deploy-website ───────────────────────── */

export function deployWebsite(root, { commit }, policy = loadPolicy(root)) {
  const sha = resolveCommit(root, commit ?? 'HEAD');
  const record = localReleaseRun(root, sha, policy);
  const dir = mkdtempSync(join(tmpdir(), 'openlogos-website-'));
  const checkout = join(dir, 'checkout');
  const added = run('git', ['worktree', 'add', '--detach', checkout, sha], { cwd: root });
  if (added.status !== 0) { rmSync(dir, { recursive: true, force: true }); fail(`创建隔离检出失败：${added.stderr.trim()}`); }
  try {
    const site = join(checkout, 'website');
    for (const [cmd, args] of [['npm', ['ci']], ['npm', ['run', 'build']], ['npx', ['wrangler', 'pages', 'deploy', 'dist', '--project-name', 'openlogos', '--branch', policy.website_branch]]]) {
      const r = spawnSync(cmd, args, { cwd: site, stdio: 'inherit', shell: WIN });
      if (r.error || r.status !== 0) fail(`官网部署步骤失败：${cmd} ${args.join(' ')}（${r.error?.message ?? `退出码 ${r.status}`}）`);
    }
  } finally {
    run('git', ['worktree', 'remove', '--force', checkout], { cwd: root });
    rmSync(dir, { recursive: true, force: true });
    run('git', ['worktree', 'prune'], { cwd: root });
  }
  return `已从 ${sha} 的隔离检出构建并上传官网（依据发布级运行 ${record.run_id}）`;
}

/* ────────────────────────────── 入口 ────────────────────────────── */

function parseArgs(argv) {
  const [sub, ...rest] = argv;
  const opts = {};
  for (let i = 0; i < rest.length; i += 1) {
    const m = /^--(root|commit|tag)$/.exec(rest[i]);
    if (!m) fail(`未知参数：${rest[i]}`);
    opts[m[1]] = rest[i + 1];
    i += 1;
  }
  return { sub, opts };
}

function invokedAsEntry() {
  try { return Boolean(process.argv[1]) && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
}

if (invokedAsEntry()) {
  try {
    const { sub, opts } = parseArgs(process.argv.slice(2));
    const root = resolve(opts.root ?? join(dirname(fileURLToPath(import.meta.url)), '..'));
    let out;
    if (sub === 'apply') {
      const lines = await apply(root);
      out = lines.length > 0 ? `已应用声明：\n  - ${lines.join('\n  - ')}` : '本机配置已与声明一致，未写入任何文件';
      if (lines.hints?.length > 0) out += `\n  提示：\n  - ${lines.hints.join('\n  - ')}`;
    } else if (sub === 'preflight') out = await preflight(root);
    else if (sub === 'tag') out = tag(root, opts);
    else if (sub === 'check-tag') out = await checkTag(root, opts);
    else if (sub === 'deploy-website') out = deployWebsite(root, opts);
    else fail(`用法：node scripts/release-gate.mjs <apply|preflight|tag|check-tag|deploy-website> [--commit <SHA>] [--tag <vX.Y.Z>] [--root <仓库根>]`);
    console.log(`✓ ${out}`);
  } catch (e) {
    console.error(`✖ ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}
