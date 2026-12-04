## D14：部署审批、晋级越过与门禁配置的修改只能由人经宿主原生审批产生，`--auto` 的 standing 授权不覆盖

### 状态

accepted（2026-10-15）

### 背景

`environment-promotion-approval` 让登记表中预留的 `promote_from` 与 `require_approval` 生效：前者要求部署的版本已在上游环境验证过，后者要求有人对「这个环境 + 这个 commit」批准过。`require_approval` 的含义就是「这个环境要人点头」。而 OpenLogos 的全自动模式（`openlogos next --auto`）把部署执行纳入 standing 授权，AI 可以在无人值守下执行 `openlogos deploy`。若 AI 能自己执行 `openlogos approve`、给部署加 `--force-promote`，或直接编辑登记表把门关掉（登记表是 guard 的内置默认豁免，environment-registry 决策 C07），两道门都会形同虚设。guard 已有「保护范围变更的宿主原生审批（C14）」：对受限命令返回 `permissionDecision: ask`，由宿主对这一次调用弹出审批，无法弹审批的模式一律阻断，并约定宿主 driver 不得代替用户批准。

### 决策

部署审批（`openlogos approve`）、晋级越过（带 `--force-promote` 的 `openlogos deploy`）与已配置门禁的环境登记表的修改，只能由人经宿主原生审批产生：前两者加入 guard 的受限命令清单，已配置门禁的登记表成为门禁策略来源（不适用默认豁免、不以活跃提案放行，直接修改与删除须经宿主原生审批）。`--auto` 的 standing 授权不覆盖这三类动作；目标环境要求审批而该版本未获审批，或晋级检查未通过，是继 `loop-exhausted` 之后第二条任何模式都不自动放行的硬停点。审批写入本机部署账本，不使用任何本地凭据文件证明「人批过」。

### 理由

- C14 已能证明「这一次调用经用户在宿主界面批准」，且已写明宿主 driver 不得代批；直接复用即可满足「AI 不能自批」，不新建审批通道或服务。
- 无人值守运行通常处于 `bypassPermissions` / `auto` / 非交互模式，受限调用因此被阻断，`--auto` 自然停在等待审批，不需要新增 flow 节点、门或 marker。
- 门禁写在登记表里，只保护命令不保护配置等于只锁门不锁窗；全自动运行中通常已有活跃提案，「须立案」挡不住改配置，因此必须用宿主原生审批保护。
- 审批写入运行态目录下的账本，该目录对 AI 编辑工具恒阻断，AI 无法用普通工具伪造审批记录。
- 审批的使用是单向事实：曾被成功部署使用即永久已使用，之后对同一部署的 `--abandon` 或补记不让它重新有效，一次审批只放行一次成功发布（review delta-r1 F1）。
- CLI 认定的门禁必须能被 guard 识别：登记表加载器要求门禁字段以普通键名书写，guard 对出现字段名或反斜杠字符的登记表按已配置门禁保护，二者合起来不存在「CLI 启用门禁而 guard 放行改配置」的写法（review delta-r1 F2）。

### 备选方案

- **审批写成本地凭据文件（如 `APPROVED` marker）**：被否。任何普通工具调用都能伪造。
- **只在指令文本里要求 AI 不得自批**：被否。惯性越界时没有任何阻断。
- **`--auto` 下自动审批并记审计**：被否。等于没有审批。
- **已配置门禁的登记表沿用默认豁免或只要求立案**：被否。普通编辑即可关掉门，全自动运行中立案条件通常已满足。
- **guard 解析 YAML、只拦削弱门禁的修改**：被否。guard-check 是不带 YAML 解析器的 shell 脚本，无法可靠判断一次编辑是否削弱门禁；对已配置门禁的登记表的任何修改都要人确认，误判只会多拦。

### 影响面

- guard 受限命令清单与已配置门禁的登记表保护判定（`plugin/bin/guard-check`、`plugin-cursor/hooks/runtime.cjs`），`spec/pretooluse-guard.md`「保护范围变更的宿主原生审批（C14）」与「guard.exempt 与内置默认」。
- `spec/change-management.md` 两档授权原则与硬红线；deployment-executor 的 `--auto` 段；生成的 AGENTS.md / CLAUDE.md 硬红线条目。
- `spec/environments.md` §9、§12；`openlogos deploy-done --env` 对受门环境拒绝。
- 约束今后任何向部署链路增加「需要人确认」动作的提案：须复用宿主原生审批，不得以凭据文件或指令文本代替，且 `--auto` 不覆盖。

### 来源

提案 `environment-promotion-approval`（决策 C02、C03、C05、C11）；关联 `environment-registry` 决策 C07、`guard-versioned-content-scope` 决策 C14、`environment-deploy` 的 D13。
