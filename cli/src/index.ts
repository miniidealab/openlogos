#!/usr/bin/env node

import { init } from './commands/init.js';
import { adopt } from './commands/adopt.js';
import { sync } from './commands/sync.js';
import { status } from './commands/status.js';
import { next } from './commands/next.js';
import { change } from './commands/change.js';
import { archive } from './commands/archive.js';
import { verify } from './commands/verify.js';
import { smoke } from './commands/smoke.js';
import { deployDone } from './commands/deploy-done.js';
import { deploy } from './commands/deploy.js';
import { approve } from './commands/approve.js';
import { accept } from './commands/accept.js';
import { branchCommand } from './commands/branch.js';
import { launch } from './commands/launch.js';
import { detect } from './commands/detect.js';
import { indexCommand } from './commands/index-cmd.js';
import { moduleList, moduleAdd, moduleRename, moduleRemove, moduleSetProductType } from './commands/module.js';
import { featureList } from './commands/feature.js';
import { featureBackfill } from './commands/feature-backfill.js';
import { checkUiPrototype } from './commands/check-ui-prototype.js';
import { checkUiHashMatchCommand } from './commands/check-ui-hash-match.js';
import { flowShow } from './commands/flow.js';
import { baselineSeedBegin, baselineSeedCommit, baselineSeedStatus } from './commands/baseline-seed.js';
import { watch } from './commands/watch.js';
import { impact } from './commands/impact.js';
import { VERSION, parseFormat } from './lib/json-output.js';
import { ensureBlockingStdio } from './lib/stdio-blocking.js';

export { VERSION } from './lib/json-output.js';
export type { OutputFormat } from './lib/json-output.js';
export type {
  VerifyData,
  VerifyPreRunCommandResult,
  VerifyPreRunData,
  VerifyPreRunMode,
  VerifyPreRunStage,
} from './commands/verify.js';
export type {
  NormalizedVerifyConfig,
  VerifyConfig,
  VerifyPreRunBackfillResult,
} from './lib/verify-config.js';

const HELP = `
openlogos - CLI tool for the OpenLogos methodology

Usage:
  openlogos <command> [options]

Commands:
  init [name]        Initialize a new OpenLogos project structure
                       --locale <en|zh>            Set language (skip prompt)
                       --ai-tool <claude-code|opencode|codex|cursor|zcode|qoder|workbuddy|antigravity|pi|other|all>  Set AI tool (skip prompt)
                       --aitool <claude-code|opencode|codex|cursor|zcode|qoder|workbuddy|antigravity|pi|other|all>   Alias for --ai-tool
  adopt [name]       Adopt an existing project into OpenLogos
                       --locale <en|zh>            Set language (skip prompt)
                       --ai-tool <claude-code|opencode|codex|cursor|zcode|qoder|workbuddy|antigravity|pi|other|all>  Set AI tool (skip prompt)
                       --aitool <claude-code|opencode|codex|cursor|zcode|qoder|workbuddy|antigravity|pi|other|all>   Alias for --ai-tool
  sync               Regenerate AI instruction files (AGENTS.md, CLAUDE.md)
  status             Show current project phase and suggest next steps
                       --module <id>               Filter to a specific module
  next               Show the single most actionable next step
                       --module <id>               Filter to a specific module
                       --auto                       Auto-pass skippable human gates (records GATE_AUTO_PASSED)
  watch              Stream live derived dev-flow status (read-only)
                       --module <id>               Filter to a specific module
                       --interval <seconds>        Polling interval (default: 2)
  verify             Verify test results against test case specs
                       --release                    Release-level full verification of the current commit (clean git tree required)
                       --release --check [--commit <sha>]  Read-only: does the commit have a valid release-level conclusion on this platform
  smoke              Verify deployed environment against smoke test specs
                       --env <name>                 Target environment label
  deploy-done        Mark the active change deployment as completed
                       --env <name>                 Target environment label (id or alias when logos/environments.yaml exists)
                       --ref <git revision>         Version actually deployed (recorded in DEPLOY_DONE and the local ledger)
  deploy             Run the deployment configured for an environment (logos/environments.yaml deploy)
                       --env <id|alias>             Target environment (required)
                       --ref <git revision>         Version to deploy (version channel; proposal channel defaults to HEAD)
                       --rollback                   Redeploy the environment's previous_ref (version channel)
                       --channel <proposal|version> Override the default channel
                       --dry-run                    Run all checks and show the plan without executing or writing
                       --force-promote "<reason>"   Bypass the promotion check with a recorded reason (human-only; guard-restricted for AI)
  approve            Approve one commit for an environment that requires approval (human-only; guard-restricted for AI)
                       --env <id|alias>             Target environment (required)
                       --ref <git revision>         Commit to approve (required)
                       --note <text>                Optional note
  accept             Record manual acceptance results for the current deployment (human-only; guard-restricted for AI)
                       --env <id|alias>             Target environment (manual_acceptance.enabled must be true)
                       --deploy <deploy_id>         Deployment the pending list was shown for (required)
                       --case <ID>[,<ID>…]          Manual case IDs (repeatable)
                       --result pass|fail           Result for all given cases
                       --note <text>                Required when --result fail
                       --evidence <path>            Evidence path recorded as given (repeatable)
  baseline-seed      Commit reverse-engineered baseline seed state (brownfield-adopter)
                       begin  --module <id> --manifest <path>   Freeze logical plan + create staging
                       commit --module <id> --run-id <id>       Validate staged bytes + atomic commit
                       status --module <id>                     Read run/staging progress
  launch             Activate change management for a module after first development cycle
                       launch [module-id]          Specify module (auto-detects if only one exists)
  change <slug>      Create a change proposal for iterative updates
                       --module <id>               Assign proposal to a specific module
  change-lint [--slug <slug>]   检查活跃提案的计划产物（proposal/tasks/deltas）是否交付合格（只读）
  merge <slug>       Merge spec deltas into the baseline in one call (atomic, all-or-nothing)
                     --restore-drift: after merge, save direct edits of merged targets as patches and rewrite from the delta
  lint-specs         Read-only structural check of test specs (duplicate IDs / table columns / ID format)
  archive <slug>     Archive a completed change proposal
  detect             Show CLI version and project detection info
  index              Generate an AI-ready prompt to rebuild resource_index with file-content-based desc
  module <sub>       Manage project modules (list / add <name> / rename <old> <new> / remove <name>)
  feature list       List feature groups per module (read-only)
                       --module <id>               Filter to a specific module
  feature-backfill   Generate an AI prompt to backfill feature groups (does not modify yaml)
                       --module <id>               Scope scenarios to a specific module
  flow show          Show the dev-flow orchestration (built-in or overlay-resolved)
                       --resolved                   Apply project logos/flow overlay
                       --lifecycle <initial|launched>  Pick which flow (default: inferred)
  knowledge <sub>    Enterprise knowledge without a proposal: apply <candidate-dir> [--init-tags] / apply --recover / index / check
                       list [--module <m>] [--tag <t>] / show <KXX> / refs <KXX|KXX-Rn>
  select-tests       Print the test files that contain the cases verify asked for (read-only; list comes from
                       OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS): --include <glob> [--exclude <glob>] [--format json]
  layered <sub>      Layered verification: status (read-only self-check: effective config, main path sections,
                       whether the last proposal-level verify was narrowed, readiness list) / enable / disable
                       (only write verify.layered.enabled and the tier; need host approval when run by an AI agent):
                       enable [--lite] (--lite = lite tier: only this proposal's cases and the main-path cases;
                       without it = full tier) [--format json]
  history <sub>      Verification history of verify / smoke runs (read-only): list [--kind verify|smoke] [--slug <s>]
                       [--result pass|fail|aborted] [--module <id>] [--level proposal|release]
                       [--commit <sha>] [--limit <n>] / show <run_id>
  impact             Classify a git change range as lifecycle-only bookkeeping (read-only, for CI)
                       --base <rev> --head <rev>   Git range mode (safe revision resolution)
                       --stdin                      Read \`git diff --no-relative --name-status -z\` bytes from stdin
                       --prefix <dir/>              Project prefix for --stdin mode (monorepo)
  ignore <add|remove|list> [pattern...]   Manage paths kept out of version control (.gitignore managed block)
  exempt <add|remove|list> [path...]      Manage committed paths that do not require a change proposal
  env list                                 List registered environments with current ref and last deploy / smoke
  env show <id|alias>                      Show one environment's configuration and recent history
  env check [<id|alias>] [--probe]         Validate logos/environments.yaml (and probe health / version URLs with --probe)
  branch <sync|status> [--base <ref>]     Sync the base branch into the current branch; show branch status
  branch integrate <ref> [--expect-proposal <slug>]... [--abort-on-conflict]
                                         Integrate an archived proposal branch into the current (release) branch

Options:
  --help, -h         Show this help message
  --version, -v      Show version number
  --fresh-sandbox    verify / smoke: rebuild the persistent sandbox workspace from scratch
  --all              verify: check every module (skip module-scoped verify range)
  --format <json>    Output in JSON format (supported: status, next, watch, verify, smoke, deploy-done, deploy, approve, accept, branch sync, branch status, branch integrate, merge, detect, flow show, feature list, feature-backfill, change-lint, impact, ignore list, exempt list, env list, env show, env check, knowledge apply, knowledge index, knowledge check, knowledge list, knowledge show, knowledge refs, history list, history show)

Examples:
  openlogos init my-saas-project
  openlogos adopt
  openlogos sync
  openlogos status
  openlogos status --format json
  openlogos verify
  openlogos verify --format json
  openlogos verify --fresh-sandbox
  openlogos verify --all
  openlogos smoke --env staging
  openlogos smoke --fresh-sandbox
  openlogos deploy-done --env staging
  openlogos deploy --env staging --ref v1.2.0
  openlogos branch status
  openlogos branch sync --base origin/main --format json
  openlogos detect --format json
  openlogos change add-remember-me
  openlogos merge add-remember-me
  openlogos lint-specs
  openlogos archive add-remember-me
  openlogos ignore add dist/
  openlogos exempt list --format json

Learn more: https://openlogos.ai
`;

/**
 * 取值选项集合：全局 help/version 分派必须位置感知——这些选项的下一个 token 是选项值，
 * 不参与全局 --help/-h/--version/-v 判定。否则 `impact --base --help` 会在命令级
 * 词法拒绝（IMPACT_INPUT_INVALID，S36 三层防线第一层）之前提前 exit 0，架空硬拒绝。
 */
const VALUE_OPTIONS = new Set([
  '--locale', '--ai-tool', '--aitool', '--module', '--interval', '--env',
  '--manifest', '--run-id', '--slug', '--lifecycle', '--format',
  '--base', '--head', '--prefix', '--ref',
  '--channel', '--complete', '--result', '--abandon', '--note', '--force-promote',
  '--tag',
]);

/** 剔除取值选项的值位 token，仅保留可参与全局选项判定的 token。 */
function nonValueTokens(args: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (VALUE_OPTIONS.has(args[i])) { i++; continue; }
    out.push(args[i]);
  }
  return out;
}

async function main() {
  // S16 EX-2.7：管道 / socket 输出设阻塞写，任何「写出后立即 process.exit」都不丢尾部
  ensureBlockingStdio();
  const args = process.argv.slice(2);
  const globalTokens = nonValueTokens(args);

  if (args[0] === 'select-tests') {
    // 按清单选测试文件（select-eligible-test-files，功能规格 §2.112）。命令自己解析全部参数：
    // 它由测试入口调用，参数错误一律以退出码 2、标准输出为空拒绝；--help 输出本命令的用法。
    const { selectTestsCommand } = await import('./commands/select-tests.js');
    selectTestsCommand(args.slice(1));
    return;
  }

  if (args[0] === 'layered' && globalTokens.includes('--proposal-only')) {
    // layered-two-tier-scope（§2.121.5，评审 code-r1 F5）：已删除的参数先于全局 --help / --version 按用法错误处理
    const { rejectRemovedLayeredFlags } = await import('./commands/layered.js');
    rejectRemovedLayeredFlags(args.slice(1));
  }

  if (args.length === 0 || globalTokens.includes('--help') || globalTokens.includes('-h')) {
    console.log(HELP);
    process.exit(0);
  }

  if (globalTokens.includes('--version') || globalTokens.includes('-v')) {
    console.log(VERSION);
    process.exit(0);
  }

  const command = args[0];
  const format = parseFormat(args);

  switch (command) {
    case 'init': {
      const initArgs = args.slice(1);
      let initName: string | undefined;
      const initOpts: { locale?: string; aiTool?: string | string[] } = {};
      const initTools: string[] = [];
      for (let i = 0; i < initArgs.length; i++) {
        if (initArgs[i] === '--locale' && initArgs[i + 1]) {
          initOpts.locale = initArgs[++i];
        } else if ((initArgs[i] === '--ai-tool' || initArgs[i] === '--aitool') && initArgs[i + 1]) {
          initTools.push(initArgs[++i]);
        } else if (!initArgs[i].startsWith('--')) {
          initName = initArgs[i];
        }
      }
      if (initTools.length === 1) initOpts.aiTool = initTools[0];
      else if (initTools.length > 1) initOpts.aiTool = initTools;
      await init(initName, Object.keys(initOpts).length > 0 ? initOpts : undefined);
      break;
    }
    case 'adopt': {
      const adoptArgs = args.slice(1);
      let adoptName: string | undefined;
      const adoptOpts: { locale?: string; aiTool?: string | string[] } = {};
      const adoptTools: string[] = [];
      for (let i = 0; i < adoptArgs.length; i++) {
        if (adoptArgs[i] === '--locale' && adoptArgs[i + 1]) {
          adoptOpts.locale = adoptArgs[++i];
        } else if ((adoptArgs[i] === '--ai-tool' || adoptArgs[i] === '--aitool') && adoptArgs[i + 1]) {
          adoptTools.push(adoptArgs[++i]);
        } else if (!adoptArgs[i].startsWith('--')) {
          adoptName = adoptArgs[i];
        }
      }
      if (adoptTools.length === 1) adoptOpts.aiTool = adoptTools[0];
      else if (adoptTools.length > 1) adoptOpts.aiTool = adoptTools;
      await adopt(adoptName, Object.keys(adoptOpts).length > 0 ? adoptOpts : undefined);
      break;
    }
    case 'sync':
      sync();
      break;
    case 'status': {
      const moduleArg = args.includes('--module') ? args[args.indexOf('--module') + 1] : undefined;
      status(format, moduleArg);
      break;
    }
    case 'next': {
      const moduleArg = args.includes('--module') ? args[args.indexOf('--module') + 1] : undefined;
      await next(format, moduleArg, args.includes('--auto'));
      break;
    }
    case 'watch': {
      const moduleArg = args.includes('--module') ? args[args.indexOf('--module') + 1] : undefined;
      const intervalRaw = args.includes('--interval') ? args[args.indexOf('--interval') + 1] : undefined;
      const interval = intervalRaw !== undefined ? Number(intervalRaw) : undefined;
      watch(format, moduleArg, Number.isFinite(interval) ? interval : undefined);
      break;
    }
    case 'verify': {
      // layered-verification（§2.109.11、§2.109.12）：--release 发布级全量验收；--release --check [--commit <sha>] 只读查询
      const releaseFlag = args.includes('--release');
      const checkFlag = args.includes('--check');
      const commitIndex = args.indexOf('--commit');
      const commitValue = commitIndex === -1 ? undefined : args[commitIndex + 1];
      const usage = (message: string): never => {
        if (format === 'json') console.error(JSON.stringify({ command: 'verify', version: VERSION, timestamp: new Date().toISOString(), error: { code: 'INVALID_ARGUMENT', message } }));
        else console.error(`Error: ${message}\nUsage: openlogos verify [--release [--check [--commit <sha>]]] [--all] [--fresh-sandbox] [--format json]`);
        process.exit(2);
      };
      if (checkFlag && !releaseFlag) usage('--check requires --release');
      if (commitIndex !== -1 && !(releaseFlag && checkFlag)) usage('--commit requires --release --check');
      if (commitIndex !== -1 && (commitValue === undefined || commitValue.startsWith('--'))) usage('--commit requires a value');
      if (releaseFlag && checkFlag) {
        const { verifyReleaseCheck } = await import('./commands/verify-release.js');
        verifyReleaseCheck(format, commitValue);
        break;
      }
      verify(format, { freshSandbox: args.includes('--fresh-sandbox'), all: args.includes('--all'), release: releaseFlag });
      break;
    }
    case 'smoke': {
      const envArg = args.includes('--env') ? args[args.indexOf('--env') + 1] : undefined;
      smoke(format, envArg, { freshSandbox: args.includes('--fresh-sandbox') });
      break;
    }
    case 'deploy-done': {
      const envArg = args.includes('--env') ? args[args.indexOf('--env') + 1] : undefined;
      // --ref 出现但缺值时传空串，由命令按 ENV_REF_UNRESOLVED 拒绝，不折叠成「未传」
      const refArg = args.includes('--ref') ? (args[args.indexOf('--ref') + 1] ?? '') : undefined;
      await deployDone(format, envArg, refArg);
      break;
    }
    case 'deploy': {
      // 取值参数出现但缺值（末尾或紧跟另一个 --flag）时记入 missingValue，由命令按 DEPLOY_ARGS_CONFLICT 拒绝
      const missingValue: string[] = [];
      const valueOf = (flag: string): string | undefined => {
        const i = args.indexOf(flag);
        if (i === -1) return undefined;
        const v = args[i + 1];
        if (v === undefined || (v.startsWith('--') && flag !== '--ref')) { missingValue.push(flag); return undefined; }
        return v;
      };
      const refIdx = args.indexOf('--ref');
      await deploy(format, {
        env: valueOf('--env'),
        // --ref 缺值时传空串，按 ENV_REF_UNRESOLVED 拒绝（与 deploy-done 一致）
        ref: refIdx === -1 ? undefined : (args[refIdx + 1] ?? ''),
        rollback: args.includes('--rollback'),
        channel: valueOf('--channel'),
        dryRun: args.includes('--dry-run'),
        complete: valueOf('--complete'),
        result: valueOf('--result'),
        abandon: valueOf('--abandon'),
        reconcile: args.includes('--reconcile'),
        forcePromote: valueOf('--force-promote'),
        missingValue,
      });
      break;
    }
    case 'approve': {
      // --env / --ref 出现但缺值时按未传处理（ENV_REQUIRED / APPROVAL_REF_REQUIRED），--ref 缺值传空串按 ENV_REF_UNRESOLVED 拒绝
      const valueAt = (flag: string): string | undefined => {
        const i = args.indexOf(flag);
        if (i === -1) return undefined;
        const v = args[i + 1];
        return v === undefined || v.startsWith('--') ? undefined : v;
      };
      const refIdx = args.indexOf('--ref');
      await approve(format, {
        env: valueAt('--env'),
        ref: refIdx === -1 ? undefined : (args[refIdx + 1] ?? ''),
        note: valueAt('--note'),
      });
      break;
    }
    case 'accept': {
      // 可重复参数（--case / --evidence）逐个收集；出现但缺值时按未传处理，由 accept 报 ACCEPT_ARGS_INVALID
      const valueAt = (flag: string): string | undefined => {
        const i = args.indexOf(flag);
        if (i === -1) return undefined;
        const v = args[i + 1];
        return v === undefined || v.startsWith('--') ? undefined : v;
      };
      const valuesOf = (flag: string): string[] => args.flatMap((a, i) => (a === flag && args[i + 1] !== undefined && !args[i + 1].startsWith('--') ? [args[i + 1]] : []));
      await accept(format, {
        env: valueAt('--env'),
        deploy: valueAt('--deploy'),
        cases: valuesOf('--case'),
        result: valueAt('--result'),
        note: valueAt('--note'),
        evidence: valuesOf('--evidence'),
      });
      break;
    }
    case 'change': {
      const restArgs = args.slice(1).filter(a => !a.startsWith('--'));
      const moduleIdx = args.indexOf('--module');
      // F2（code-r1）：`--module` 出现但缺值（末尾）或下一个仍是 flag → 缺值参数，非零退出并打印用法，
      // 不得折叠成「未传 --module」而静默创建默认（core）提案。
      if (moduleIdx !== -1) {
        const val = args[moduleIdx + 1];
        if (val === undefined || val.startsWith('--')) {
          console.error('Error: --module requires a module id (e.g. `openlogos change <slug> --module core`).');
          console.error('Usage: openlogos change <slug> [--module <id>]');
          process.exit(1);
        }
      }
      const moduleArg = moduleIdx !== -1 ? args[moduleIdx + 1] : undefined;
      change(restArgs[0], moduleArg);
      break;
    }
    case 'slice': {
      // 切片规划的唯一受控写入口（功能规格 §2.68）：一次调用完成校验、写 [code] 与 manifest、自算指纹。
      const { sliceCommand } = await import('./commands/slice.js');
      sliceCommand(args[1], args.slice(2), format);
      break;
    }
    case 'merge': {
      // 一次调用完成合并（功能规格 §2.69）：无 slot / seal / apply 子命令，无中间相位。
      const { merge } = await import('./commands/merge.js');
      // merged-target-protection（§2.123.3）：--restore-drift 只对已合并提案的漂移生效
      const restoreDrift = args.includes('--restore-drift');
      merge(args.slice(1).find(a => a !== '--restore-drift'), format, { restoreDrift });
      break;
    }
    case 'lint-specs': {
      // 只读规格结构检查（功能规格 §2.70）：不参与任何门，结论仅供人判断。
      const { lintSpecs } = await import('./commands/lint-specs.js');
      lintSpecs(format);
      break;
    }
    case 'launch':
      launch(args[1]);
      break;
    case 'archive':
      archive(args[1]);
      break;
    case 'detect':
      detect(format);
      break;
    case 'index':
      indexCommand();
      break;
    case 'flow': {
      const sub = args[1];
      if (sub === 'show') {
        const resolved = args.includes('--resolved');
        const lifecycle = args.includes('--lifecycle') ? args[args.indexOf('--lifecycle') + 1] : undefined;
        flowShow(format, { resolved, lifecycle });
      } else {
        console.error(`Unknown flow subcommand: ${sub ?? '(none)'}`);
        console.error('Usage: openlogos flow show [--resolved] [--lifecycle <initial|launched>] [--format json]');
        process.exit(1);
      }
      break;
    }
    case 'baseline-seed': {
      const sub = args[1];
      const moduleArg = args.includes('--module') ? args[args.indexOf('--module') + 1] : undefined;
      const manifestArg = args.includes('--manifest') ? args[args.indexOf('--manifest') + 1] : undefined;
      const runIdArg = args.includes('--run-id') ? args[args.indexOf('--run-id') + 1] : undefined;
      switch (sub) {
        case 'begin': baselineSeedBegin(moduleArg, manifestArg, format); break;
        case 'commit': baselineSeedCommit(moduleArg, runIdArg, format); break;
        case 'status': baselineSeedStatus(moduleArg, format); break;
        default:
          console.error(`Unknown baseline-seed subcommand: ${sub ?? '(none)'}`);
          console.error('Usage: openlogos baseline-seed <begin|commit|status> --module <id> [--manifest <path>] [--run-id <id>] [--format json]');
          process.exit(1);
      }
      break;
    }
    case 'module': {
      const sub = args[1];
      switch (sub) {
        case 'list': moduleList(format); break;
        case 'add': moduleAdd(args[2]); break;
        case 'rename': moduleRename(args[2], args[3]); break;
        case 'remove': moduleRemove(args[2]); break;
        case 'set-product-type': moduleSetProductType(args[2], args[3], format); break;
        default:
          console.error(`Unknown module subcommand: ${sub ?? '(none)'}`);
          console.error('Usage: openlogos module <list|add|rename|remove|set-product-type>');
          process.exit(1);
      }
      break;
    }
    case 'feature': {
      const sub = args[1];
      const moduleArg = args.includes('--module') ? args[args.indexOf('--module') + 1] : undefined;
      switch (sub) {
        case 'list': featureList(format, moduleArg); break;
        default:
          console.error(`Unknown feature subcommand: ${sub ?? '(none)'}`);
          console.error('Usage: openlogos feature list [--module <id>] [--format json]');
          process.exit(1);
      }
      break;
    }
    case 'feature-backfill': {
      const moduleArg = args.includes('--module') ? args[args.indexOf('--module') + 1] : undefined;
      featureBackfill(format, moduleArg);
      break;
    }
    case 'change-lint': {
      // code-r1 F8：区分「未传 --slug」（undefined → 允许 guard 回退）与「传了 flag 但缺值/值是另一 option」
      // （'' → 命令层按显式空值硬拒 slug_invalid，绝不回退 guard 对错误目标返回成功）。
      let slugArg: string | undefined;
      if (args.includes('--slug')) {
        const v = args[args.indexOf('--slug') + 1];
        slugArg = (v === undefined || v.startsWith('--')) ? '' : v;
      }
      const { changeLint } = await import('./commands/change-lint.js');
      changeLint(slugArg, format);
      break;
    }
    case 'impact': {
      impact(args.slice(1), format);
      break;
    }
    case 'knowledge': {
      // 企业知识直接录入与检索（knowledge-direct-intake，功能规格 §2.103）
      const { knowledgeCommand } = await import('./commands/knowledge.js');
      knowledgeCommand(args.slice(1), format);
      break;
    }
    case 'layered': {
      // 分层验收的开启与自检（layered-status-enable，功能规格 §2.113）。命令自己解析全部参数：
      // 未知子命令、未知选项与非法的 --format 取值一律按用法错误以 1 退出。
      const { layeredCommand } = await import('./commands/layered.js');
      layeredCommand(args.slice(1));
      break;
    }
    case 'history': {
      // 验收历史查询（verification-history，功能规格 §2.104.10）
      const { historyCommand } = await import('./commands/history.js');
      historyCommand(args.slice(1), format);
      break;
    }
    case 'ignore':
    case 'exempt': {
      // 版本管理范围配置（S40，功能规格 §2.88.4）：AI 发起的 add / remove 由 guard 交宿主原生审批。
      const { scopeCommand } = await import('./commands/scope.js');
      scopeCommand(command, args.slice(1));
      break;
    }
    case 'branch': {
      // 提案分支同步主分支（branch-sync-generated-files，spec/branch-sync.md）
      const rest = args.slice(1);
      const baseIdx = rest.indexOf('--base');
      const baseValue = baseIdx === -1 ? undefined : rest[baseIdx + 1];
      // --base 出现但缺值时传空串，按 BRANCH_BASE_UNRESOLVED 拒绝，不折叠成「未传」
      const base = baseIdx === -1 ? undefined : (baseValue === undefined || baseValue.startsWith('--') ? '' : baseValue);
      // 位置参数：子命令与 integrate 的来源分支（跳过各选项的取值）
      const positional = rest.filter((a, i) => !a.startsWith('--') && !(i > 0 && (VALUE_OPTIONS.has(rest[i - 1]) || rest[i - 1] === '--expect-proposal')));
      const action = positional[0];
      // --expect-proposal 可重复；出现但缺值时传空串，按用法错误拒绝（branch-integrate，spec/branch-sync.md §12.1）
      const expectProposals: string[] = [];
      rest.forEach((a, i) => {
        if (a !== '--expect-proposal') return;
        const v = rest[i + 1];
        expectProposals.push(v === undefined || v.startsWith('--') ? '' : v);
      });
      await branchCommand(action, format, { base, ref: positional[1], expectProposals, abortOnConflict: rest.includes('--abort-on-conflict') });
      break;
    }
    case 'env': {
      // 环境登记表只读查询（environment-registry，spec/environments.md §7.2）
      const { envCommand } = await import('./commands/env.js');
      await envCommand(args.slice(1), format);
      break;
    }
    case 'check-ui-prototype': {
      const slugArg = args.slice(1).find(a => !a.startsWith('--'));
      checkUiPrototype(slugArg, format);
      break;
    }
    case 'check-ui-hash-match': {
      const slugArg = args.slice(1).find(a => !a.startsWith('--'));
      checkUiHashMatchCommand(slugArg, format);
      break;
    }
    default:
      console.error(`Unknown command: ${command}`);
      console.log(HELP);
      process.exit(1);
  }
}

main();
