import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { readLocale, t, proposalTemplate, tasksTemplate } from '../i18n.js';
import { listProjectModuleIds, withRecoveredReadLocks } from '../lib/baseline-seed-txn.js';
import { runGuardBoundary } from '../lib/guard-boundary.js';
import { loadEnvironmentRegistry } from '../lib/environments.js';
import { isModuleScopeEnabled, resolveModuleEnvironments } from '../lib/module-env-scope.js';

interface ModuleEntry {
  id: string;
  lifecycle?: string;
}

/**
 * 提案起点提交（功能规格 §2.96.6，spec/change-management.md「guard 文件记录提案起点 baseRef」）：
 * 项目是已有提交的 git 仓库时返回当时 HEAD 的 40 位提交号；非 git、尚无提交或 git 不可用时返回 null（不写该字段）。
 */
export function resolveProposalBaseRef(root: string): string | null {
  const r = spawnSync('git', ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], { cwd: root, encoding: 'utf8' });
  if (r.error || r.status !== 0) return null;
  const sha = r.stdout.trim();
  return /^[0-9a-f]{40}$/.test(sha) ? sha : null;
}

function resolveModule(root: string, moduleArg: string | undefined, locale: string, slug: string): string {
  const yamlPath = join(root, 'logos', 'logos-project.yaml');
  let modules: ModuleEntry[] = [];
  if (existsSync(yamlPath)) {
    try {
      const yaml = parseYaml(readFileSync(yamlPath, 'utf-8'));
      if (Array.isArray(yaml?.modules)) modules = yaml.modules as ModuleEntry[];
    } catch { /* ignore */ }
  }
  const l = locale as 'en' | 'zh';

  if (moduleArg) {
    if (!modules.find(m => m.id === moduleArg)) {
      console.error(t(l, 'change.moduleNotFound', { module: moduleArg }));
      // F1（code-r1）：决策表第 2 行要求「模块不存在 + 合法清单」——按 modules[] 声明顺序列出全部合法 id。
      console.error(t(l, 'change.moduleNotFoundAvailable', { modules: modules.map(m => m.id).join(', ') }));
      console.error(t(l, 'change.moduleNotFoundHint'));
      process.exit(1);
    }
    return moduleArg;
  }

  if (modules.length === 1) return modules[0].id;   // 单模块归属该唯一模块（可能非 core，不硬编码）
  const core = modules.find(m => m.id === 'core');
  if (core) return 'core';                          // 多模块含 core → 默认挂靠 core
  if (modules.length === 0) return 'core';          // 退化：无模块注册，保留既有兜底（不改行为）

  // 多模块（≥2）无 core 且未传 --module → fail-closed（issue #17）：
  // 非零退出，为每个合法 module id 各给出一条完整可执行的重试命令；绝不静默回退 modules[0]。
  console.error(t(l, 'change.moduleNoCore'));
  console.error(t(l, 'change.moduleNoCoreRetryHeader'));
  for (const m of modules) {
    console.error(`  openlogos change ${slug} --module ${m.id}`);
  }
  process.exit(1);
}

/**
 * 提案模块适用的提案默认环境（default-deploy-env-and-spec-debt §2.125.1，spec/environments.md §13、§14）：
 * 登记表存在且无 error、配置了 proposal_default_env；按模块区分启用时该环境须属于提案模块。
 * 任一不满足（含读取异常）返回 null——脚手架逐字不变，change 不因登记表问题失败。
 */
export function applicableProposalDefaultEnv(root: string, moduleId: string): string | null {
  try {
    const registry = loadEnvironmentRegistry(root);
    if (registry.state !== 'loaded' || registry.errors.length > 0 || !registry.proposalDefaultEnv) return null;
    const envId = registry.proposalDefaultEnv;
    if (!isModuleScopeEnabled(root)) return envId;
    const map = resolveModuleEnvironments(root, registry.environments);
    return map.decls.get(moduleId)?.environments.includes(envId) ? envId : null;
  } catch {
    return null;
  }
}

export function change(slug?: string, moduleArg?: string) {
  const root = process.cwd();
  const configPath = join(root, 'logos', 'logos.config.json');

  if (!existsSync(configPath)) {
    console.error('Error: logos/logos.config.json not found.');
    console.error('Run `openlogos init` first to initialize the project.');
    process.exit(1);
  }

  if (!slug) {
    console.error('Error: Missing change proposal name.');
    console.error('Usage: openlogos change <slug>');
    console.error('Example: openlogos change add-remember-me');
    process.exit(1);
  }

  const changePath = join(root, 'logos', 'changes', slug);
  const locale = readLocale(root);

  if (existsSync(changePath)) {
    console.error(`Error: Change proposal '${slug}' already exists.`);
    process.exit(1);
  }

  const guardPath = join(root, 'logos', '.openlogos-guard');
  if (existsSync(guardPath)) {
    try {
      const guard = JSON.parse(readFileSync(guardPath, 'utf-8'));
      const activeChange = typeof guard.activeChange === 'string' ? guard.activeChange : null;
      const activeChangePath = activeChange ? join(root, 'logos', 'changes', activeChange) : null;
      const archivedChangePath = activeChange ? join(root, 'logos', 'changes', 'archive', activeChange) : null;

      if (activeChange && activeChangePath && archivedChangePath && existsSync(activeChangePath) && !existsSync(archivedChangePath)) {
        console.error(t(locale, 'change.guardConflict', { activeChange }));
        console.error(t(locale, 'change.guardConflictHint', { activeChange }));
        process.exit(1);
      }
    } catch {
      console.error(t(locale, 'change.guardInvalid'));
      console.error(t(locale, 'change.guardInvalidHint'));
      process.exit(1);
    }
  }

  // `change` 也是 adopted 项目的 resources 读取入口：在解析模块、创建提案或写 guard 前，
  // 与 status/next/index/sync 共用 seed journal 恢复硬门，并把锁持有到全部提案写入结束。
  // 无模块注册时仍锁 core；findUnfinalizedJournal 会严格扫描所有 journal，损坏记录不能被静默跳过。
  // 提案起点边界：写 guard 文件之前把未关闭执行记录中尚未报告的受保护变化存为待报告项（引擎缺失时跳过）。
  // 放在 seed journal 读锁之前：读锁文件（logos/resources/verify/baseline-seed-runs/*.commit.lock）是本命令自身的
  // 临时写入，不得被当作提案开始前的变化存入待报告项。
  runGuardBoundary(root, 'boundary-start');
  const projectModules = listProjectModuleIds(root);
  const at = new Date().toISOString();
  const locked = withRecoveredReadLocks(root, at, projectModules.length > 0 ? projectModules : ['core'], () => {
    const yamlPath = join(root, 'logos', 'logos-project.yaml');
    let allModules: ModuleEntry[] = [];
    if (existsSync(yamlPath)) {
      try {
        const yaml = parseYaml(readFileSync(yamlPath, 'utf-8'));
        if (Array.isArray(yaml?.modules)) allModules = yaml.modules as ModuleEntry[];
      } catch { /* ignore */ }
    }
    const moduleId = resolveModule(root, moduleArg, locale, slug);

    // Print module assignment message
    if (moduleArg) {
      console.log(`\n${t(locale, 'change.creating', { slug })}`);
      console.log(t(locale, 'change.moduleAssigned', { module: moduleId }));
    } else if (allModules.length === 1) {
      console.log(`\n${t(locale, 'change.creating', { slug })}`);
      console.log(t(locale, 'change.moduleAuto', { module: moduleId }));
    } else {
      console.log(`\n${t(locale, 'change.creating', { slug })}`);
      console.log(t(locale, 'change.moduleDefault', { module: moduleId }));
    }
    console.log('');

    // knowledge-direct-intake（功能规格 §2.103.13）：提案骨架含 deltas/knowledge/（知识修订须与场景同批生效时使用）
    const deltaDirs = ['deltas/prd', 'deltas/api', 'deltas/database', 'deltas/scenario', 'deltas/knowledge'];

    mkdirSync(changePath, { recursive: true });
    for (const dir of deltaDirs) {
      mkdirSync(join(changePath, dir), { recursive: true });
    }

    // default-deploy-env-and-spec-debt（§2.125.1）：适用的提案默认环境 → 预填「部署影响」与 [deploy] 段
    const defaultEnv = applicableProposalDefaultEnv(root, moduleId);
    writeFileSync(join(changePath, 'proposal.md'), proposalTemplate(locale, slug, moduleId, defaultEnv));
    console.log(`  ✓ logos/changes/${slug}/proposal.md`);

    const launched = allModules.find(module => module.id === moduleId)?.lifecycle === 'launched';
    writeFileSync(join(changePath, 'tasks.md'), tasksTemplate(locale, launched, defaultEnv));
    console.log(`  ✓ logos/changes/${slug}/tasks.md`);

    console.log(`  ✓ logos/changes/${slug}/deltas/`);

    // baseRef 只在能确定提案起点时写入；缺字段的 guard 与引入前字节一致，读取方按缺省处理。
    const baseRef = resolveProposalBaseRef(root);
    const guard = JSON.stringify({
      activeChange: slug,
      module: moduleId,
      createdAt: at,
      ...(baseRef ? { baseRef } : {}),
    }, null, 2);
    writeFileSync(guardPath, guard);
    console.log(`  ✓ logos/.openlogos-guard`);

    console.log(`\n${t(locale, 'change.done')}`);
    console.log(t(locale, 'change.step1', { slug }));
    console.log(t(locale, 'change.step2'));
    console.log(t(locale, 'change.step3'));
    console.log(t(locale, 'change.step4', { slug }) + '\n');
  });

  if (!locked.ok) {
    console.error(`Error: baseline_commit_in_progress — 模块 ${locked.inProgress.join(', ')} 的现状基线事务无法在创建提案前恢复。`);
    process.exit(1);
  }
}
