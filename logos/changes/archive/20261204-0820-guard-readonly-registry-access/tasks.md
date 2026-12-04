# 实现任务

## [delta] 规格变更
- [x] 产出 delta 文件到 `deltas/prd/2-product-design/1-feature-specs/core-01-feature-specs.md` — 新增「已配置门禁登记表的 shell 文本识别收窄」一节，修订 §2.95.5 的识别口径
- [x] 产出 delta 文件到 `deltas/prd/3-technical-plan/2-scenario-implementation/core-S09-change-management.md` — 只读命令不因无关重定向被拦的异常分支（EX-9.83 起）
- [x] 产出 delta 文件到 `deltas/spec/pretooluse-guard.md` — 「已配置门禁的环境登记表」Bash / PowerShell 与 Cursor 两条的文本识别口径
- [x] 产出 delta 文件到 `deltas/test/core-S09-test-cases.md` — 只读与无关写入放行、重定向目标判定用例（Claude Code 与 Cursor 共用向量）
- [x] 产出 delta 文件到 `deltas/prd/3-technical-plan/3-deployment/core-01-deployment-plan.md` — 新增 0.16.46 本机测试环境发布
- [x] 产出 delta 文件到 `deltas/test/smoke/core-smoke-test-cases.md` — 新增 0.16.46 安装态 smoke

## [code] 代码实现

- [x] 切片1：Claude Code guard 的登记表 shell 文本识别按段判定——plugin/bin/guard-check 的 gated_registry_check（Bash / PowerShell 分支）按功能规格 §2.126.2 改写文本识别 ①：先按宿主 shell 识别引号、转义与完整重定向操作符（>| 、&>、N>&M、PowerShell *> 等不参与切段），再以引号外顶层控制操作符切段（heredoc 正文不切），按词的角色（命令词 / 普通参数 / 重定向目标）判定写入信号；保守回退（引号不闭合、heredoc / here-string 正文或命令替换中出现登记表、写入去向无法确定、命令词会执行参数、分组结构）沿用本版之前的整条命令规则；引擎识别 ②、Edit / Write 审批、门禁识别与拒绝文案不变；Bash 引擎可用时可取 guard-post-check.cjs 的 parseShell 结果但结论须与自带记号化一致。新增两宿主共用向量夹具（V-READ / V-WRITE / V-FALLBACK）与「放行」判定（exit 0、stdout 不含 permissionDecision、stderr 为空），同步托管副本与 asset-manifest、UT/ST + reporter。删后续自检：只改 Claude Code 一侧，不依赖 Cursor（切片2）与升版（切片3）；只做本片时 #30 原始误拒命令在 Claude Code 四种状态下放行、全部写入形态与回退形态仍拒绝，端到端可观察，可独立过本片 checkpoint（覆盖 UT-S09-579、UT-S09-580、UT-S09-581、UT-S09-582、ST-S09-227）
- [x] 切片2：Cursor 同口径识别与两宿主一致性——plugin-cursor/hooks/runtime.cjs 的 gatedRegistryShellVerdict 按同一判据改写（platform 为 win32 用 PowerShell 记号，否则 Bash 记号；非 win32 仍叠加引擎 writeTargets），读取切片1的共用向量；beforeShellExecution 对 V-READ 的最终结果为 permission === 'allow'（有无活跃提案），V-WRITE / V-FALLBACK 为 deny 且原因含「部署门禁配置受保护」；UT-S09-584 比较两宿主结论，并以固定提交 1c8f653153a3ac52505070f34b7e8d9bac2cb551（0.16.45）的整对旧版实现（Claude Code：guard-check + guard-post-check.cjs；Cursor：runtime.cjs 屏蔽源码布局回落、并置 openlogos-guard-post.cjs 并核验两侧引擎来源）做未配置门禁兼容对照；同步 Cursor 插件副本与 asset-manifest、UT + reporter。删后续自检：依赖已在前的切片1（共用向量与 Claude 实现），不依赖升版（切片3）；只做到本片时两宿主同口径可观察，可独立过本片 checkpoint（覆盖 UT-S09-583、UT-S09-584）
- [x] 切片3：0.16.46 升版与安装态 smoke 闭环——先确认 cli/package.json 为 0.16.45、npm view @miniidealab/openlogos@0.16.46 返回 E404，再以 node cli/scripts/bump-version.mjs 0.16.46 升版（禁止手改）并新增 CHANGELOG ## [0.16.46]（Fixed / 安全 / 接入提示：升级后各项目执行 openlogos sync）；升版后改动随包文件须重新 npm run build 并执行 node cli/scripts/build-asset-manifest.mjs；按部署方案只做 lint、tsc、build、asset-manifest 检查与分层 eligible 测试，不裸跑全量 npm test。新增 runner scripts/smoke-guard-readonly-registry.js（沿用 0.16.45 runner 的入口探测、子进程限时与严格判定，环境变量前缀 OPENLOGOS_GRA_），由 scripts/run-smoke.js 发现并显式分派 SMOKE-core-456～457：456 从入口 realpath 定位包根、按 asset-manifest 登记的 claude-plugin-template/bin/guard-check 读取随包 guard 并核对版本身份；457 在一次性项目经全局 sync 部署的 guard 上判定 #30 原始命令放行、写入登记表拒绝；完成后跑 smoke 覆盖预检。删后续自检：本片为最后一片，SMOKE-core-457 依赖切片1的 Claude 实现（已在前）；做完可观察到安装态 guard 的新行为，可独立过本片 checkpoint（覆盖 SMOKE-core-456、SMOKE-core-457）

## [deploy] 部署任务
- [x] 按已合并部署方案「OpenLogos 0.16.46 本机测试环境发布（guard-readonly-registry-access）」部署到 test，读回版本、制品身份与回滚身份，并在本仓执行一次 `openlogos sync` 读回托管 guard 副本
