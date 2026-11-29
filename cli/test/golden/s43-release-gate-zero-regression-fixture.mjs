/**
 * UT-S43-22（release-gate-and-shared-coverage 切片 1）零回归夹具：没有任何环境写 require_release_pass 的四种项目
 * ——没有登记表、有登记表但无门禁、已启用部署执行但无门禁（复用 s43-gate-zero-regression-fixture.mjs 的三种夹具）、
 * 已启用部署执行且只配置 promote_from / require_approval——执行 deploy（版本通道）/ deploy-done / smoke / status /
 * env list / env show，记录规范化后的输出、退出码、账本字节与提案目录文件。
 *
 * 基线以引入本提案前的 CLI（0.16.34）生成：node s43-release-gate-zero-regression-fixture.mjs <cli-entry> <out.json>。
 * 见 test/golden/README.md「s43-release-gate-zero-regression-baseline.json」。
 */
import { writeFileSync } from 'node:fs';
import { FIXTURES, observeDeployGateFixtures } from './s43-gate-zero-regression-fixture.mjs';

const R1 = '1'.repeat(40);
const REGISTRY_PROMOTION_APPROVAL = [
  'schema_version: 1', 'environments:',
  '  - {id: staging, name: Staging, tier: staging, deploy: {mode: script, script: deploy/staging.sh}}',
  '  - {id: prod, name: Production, tier: prod, aliases: [生产], deploy: {mode: script, script: deploy/prod.sh}, promote_from: staging, require_approval: true}', '',
].join('\n');
const EXEC_DEPLOY = {
  kind: 'deploy', environment: 'prod', slug: null, recorded_at: '2026-10-15T01:00:00.000Z', observed_head: R1, observed_dirty: false,
  deploy_id: 'd-exec-1', ref: R1, ref_source: 'explicit', result: 'done',
  channel: 'version', mode: 'script', ref_input: 'v1', ref_requested: R1, rollback: false, rollback_from: null, duration_ms: 900,
  ci_run_id: null, ci_run_url: null, ci_reported_ref: null, failure_reason: null, log_path: null, reconciled: false,
};

export const RELEASE_GATE_FIXTURES = [
  ...FIXTURES,
  { name: 'deploy-enabled-promotion-approval-only', registry: REGISTRY_PROMOTION_APPROVAL, ledger: [EXEC_DEPLOY], commands: 'full' },
];

export function observeReleaseGateZeroRegression(cliEntry) {
  return observeDeployGateFixtures(cliEntry, RELEASE_GATE_FIXTURES);
}

if (process.argv[1] && process.argv[1].endsWith('s43-release-gate-zero-regression-fixture.mjs') && process.argv.length >= 4) {
  writeFileSync(process.argv[3], JSON.stringify(observeReleaseGateZeroRegression(process.argv[2]), null, 2) + '\n');
  console.log(`baseline written: ${process.argv[3]}`);
}
