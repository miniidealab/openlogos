import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { readLocale, t } from '../i18n.js';
import { deployAiToolAssets, renderProjectAssets, writeProjectInstructions } from './init.js';
import { resolveConfiguredAiTools } from '../lib/ai-tool-adapter.js';
import { isProjectHost } from '../lib/project-hosts.js';
import { readLifecycleView } from '../lib/lifecycle-view.js';
import { syncLogosProjectName } from './sync.js';
import { migrateProjectLifecycle } from '../lib/migrate-lifecycle.js';
import { isAdoptedBootstrap } from '../lib/project-yaml.js';
import { isModuleReportComplete, moduleReportPath, usesModuleReports, type ReportPhase } from '../lib/module-phase-report.js';

function hasFile(path: string): boolean {
  return existsSync(path);
}

function reportHasPass(path: string): boolean {
  if (!existsSync(path)) return false;
  try {
    return /\bPASS\b/.test(readFileSync(path, 'utf-8'));
  } catch {
    return false;
  }
}

export function moduleDeploymentRequired(yaml: Record<string, unknown>, mod: { id: string; deployment_required?: boolean; skip_phases?: string[] }): boolean {
  if (mod.deployment_required === false) return false;
  if (Array.isArray(mod.skip_phases) && mod.skip_phases.includes('deployment')) return false;
  const gates = yaml.deployment_gates && typeof yaml.deployment_gates === 'object'
    ? (yaml.deployment_gates as Record<string, { deployment_required?: boolean }>)
    : {};
  if (gates[mod.id]?.deployment_required === false) return false;
  return true;
}

function moduleSmokeRequired(yaml: Record<string, unknown>, mod: { id: string; deployment_required?: boolean; skip_phases?: string[] }): boolean {
  if (!moduleDeploymentRequired(yaml, mod)) return false;
  const gates = yaml.deployment_gates && typeof yaml.deployment_gates === 'object'
    ? (yaml.deployment_gates as Record<string, { smoke_required?: boolean }>)
    : {};
  if (gates[mod.id]?.smoke_required === false) return false;
  return true;
}

export function launch(moduleArg?: string) {
  const root = process.cwd();
  const configPath = join(root, 'logos', 'logos.config.json');
  const locale = readLocale(root);

  if (!existsSync(configPath)) {
    console.error('Error: logos/logos.config.json not found.');
    console.error('Run `openlogos init` first to initialize the project.');
    process.exit(1);
  }

  const config = JSON.parse(readFileSync(configPath, 'utf-8'));

  const rawAiTool = config.aiTool ?? 'cursor';
  const aiTools = resolveConfiguredAiTools(rawAiTool);
  const transactional = aiTools.some(isProjectHost);
  // 新宿主的迁移也属于最后提交的生命周期变更，门禁失败时不得先改原项目。
  const migration = transactional ? null : migrateProjectLifecycle(root);
  const reportMigration = (result: ReturnType<typeof migrateProjectLifecycle>) => {
    if (result.autoMarked) console.log(t(locale, 'launch.migrationAuto', { module: result.autoMarked }));
    else if (result.warned) console.error(t(locale, 'launch.migrationWarn'));
  };
  if (migration) reportMigration(migration);

  const yamlPath = join(root, 'logos', 'logos-project.yaml');
  if (!existsSync(yamlPath)) {
    console.error('Error: logos/logos-project.yaml not found.');
    process.exit(1);
  }

  const yaml = parseYaml(readFileSync(yamlPath, 'utf-8')) ?? {};
  const modules: Array<{ id: string; name: string; lifecycle?: string; bootstrap?: string; deployment_required?: boolean; skip_phases?: string[] }> =
    Array.isArray(yaml.modules) ? yaml.modules : [];

  // Resolve target module id
  let targetId: string;
  if (moduleArg) {
    targetId = moduleArg;
  } else if (modules.length === 1) {
    targetId = modules[0].id;
  } else if (modules.length === 0) {
    console.error('Error: No modules registered in logos-project.yaml.');
    process.exit(1);
  } else {
    const ids = modules.map(m => m.id).join(', ');
    console.error(t(locale, 'launch.multiModuleError', { modules: ids }));
    process.exit(1);
  }

  const mod = modules.find(m => m.id === targetId);
  if (!mod) {
    console.error(t(locale, 'launch.moduleNotFound', { module: targetId }));
    process.exit(1);
  }

  const isBootstrapAdopted = isAdoptedBootstrap(mod.bootstrap);
  const already = mod.lifecycle === 'launched' && migration?.autoMarked !== targetId;
  if (!isBootstrapAdopted && already && !transactional) {
    console.log(`\n${t(locale, 'launch.moduleAlreadyLaunched', { module: targetId })}\n`);
    return;
  }

  if (!isBootstrapAdopted && !already) {
    // module-scoped-phase-reports：多模块项目的 initial 模块改认本模块报告（功能规格 §2.99.8），
    // 判据与 status 派生同一实现；单模块项目保留既有判定。
    // 走到这里目标模块尚未 launched（lifecycle 缺省即 initial）
    const moduleReports = usesModuleReports({ lifecycle: 'initial' }, modules.length >= 2);
    const requireModuleReport = (phase: ReportPhase, key: string) => {
      if (isModuleReportComplete(root, targetId, phase)) return;
      console.error(t(locale, key, { module: targetId, path: moduleReportPath(targetId, phase) }));
      process.exit(1);
    };

    if (moduleReports) {
      requireModuleReport('acceptance', 'launch.moduleVerifyRequired');
    } else {
      const verifyReportPath = join(root, 'logos', 'resources', 'verify', 'acceptance-report.md');
      if (!reportHasPass(verifyReportPath)) {
        console.error(t(locale, 'launch.verifyRequired', { module: targetId }));
        process.exit(1);
      }
    }

    if (moduleDeploymentRequired(yaml as Record<string, unknown>, mod)) {
      if (moduleReports) {
        requireModuleReport('deployment', 'launch.moduleDeployRequired');
      } else {
        const deploymentReportPath = join(root, 'logos', 'resources', 'verify', 'deployment-report.md');
        if (!hasFile(deploymentReportPath)) {
          console.error(t(locale, 'launch.deployRequired', { module: targetId }));
          process.exit(1);
        }
      }
    }

    if (moduleSmokeRequired(yaml as Record<string, unknown>, mod)) {
      if (moduleReports) {
        requireModuleReport('smoke', 'launch.moduleSmokeRequired');
      } else {
        const smokeReportPath = join(root, 'logos', 'resources', 'verify', 'smoke-report.md');
        if (!reportHasPass(smokeReportPath)) {
          console.error(t(locale, 'launch.smokeRequired', { module: targetId }));
          process.exit(1);
        }
      }
    }
  }

  const projectName = config.name || 'Unnamed Project';
  const lifecycleView = readLifecycleView(root, { launched: [targetId] });
  let migrated: ReturnType<typeof migrateProjectLifecycle> | undefined;
  renderProjectAssets(root, locale, rawAiTool, aiTools, 'launch', (stage, log) => {
    if (transactional) migrated = migrateProjectLifecycle(stage);
    syncLogosProjectName(stage, projectName);
    writeProjectInstructions(stage, locale, rawAiTool, lifecycleView.kind === 'mixed' ? lifecycleView : true);
    deployAiToolAssets(stage, aiTools, locale, true, 'synced', log, transactional);

    // 只改目标模块，沿用刚才可能已迁移、已对齐项目名的视图。
    const indexPath = join(stage, 'logos/logos-project.yaml');
    const updated = parseYaml(readFileSync(indexPath, 'utf8'));
    const target = updated.modules.find((m: { id: string }) => m.id === targetId);
    if (!target) throw new Error('模块已变化：logos/logos-project.yaml');
    if (target.lifecycle !== 'launched') {
      target.lifecycle = 'launched';
      writeFileSync(indexPath, stringifyYaml(updated, { lineWidth: 0 }));
    }
    if ('lifecycle' in config && !isBootstrapAdopted) {
      delete config.lifecycle;
      writeFileSync(join(stage, 'logos/logos.config.json'), JSON.stringify(config, null, 2));
    }
  });
  if (migrated) reportMigration(migrated);

  console.log(`\n${t(locale, 'launch.done', { module: targetId })}`);
  console.log(t(locale, 'launch.hint1'));
  console.log(t(locale, 'launch.hint2'));
  console.log('');
}
