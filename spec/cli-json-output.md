# CLI JSON 结构化输出规格

> 版本: 1.0.0 | 创建日期: 2026-04-13

## 1. 概述

OpenLogos CLI 的 `status`、`next`、`verify`、`smoke`、`detect`、`deploy-done`、`flow show`、`watch` 等命令支持 `--format json` 参数，输出结构化 JSON 供外部工具（如 RunLogos）以编程方式消费。

> `openlogos watch` 的 `--format json` 输出**每条一行的 JSON 流**（多条 envelope，逐行换行分隔），而非单条；其余命令仍为单条 envelope。详见「`openlogos watch --format json`」一节。

### 1.1 通用约定

- **触发方式**：在命令后追加 `--format json`
- **输出目标**：JSON 输出到 **stdout**；错误信息仍输出到 **stderr**
- **JSON 格式**：紧凑单行输出（无缩进），方便管道处理
- **退出码**：与人类可读模式保持一致
- **编码**：UTF-8
- **字段命名**：snake_case

### 1.2 通用信封结构

所有命令的 JSON 输出共享同一信封结构（`watch` 为该信封的流式多条输出）：

```jsonc
{
  "command": "<command-name>",   // "status" | "next" | "verify" | "smoke" | "detect" | "deploy-done" | "deploy" | "approve" | "module list" | "flow show" | "watch"
  "version": "<cli-version>",
  "timestamp": "<ISO-8601>",
  "data": { ... }
}
```

**`contract` 契约版本握手（contract-self-description）**：`status` / `next` 的 `data` 顶层新增 `"contract": {"version": "1.0.0"}`（语义化契约版本，独立于 CLI 版本演进；信封顶层 `version` 仍为 CLI 版本串，两者互不替代、不得混用）。

- **初始 `contract.version = "1.0.0"`**：本次交付的契约形态即 1.0.0；此前无 `contract` 字段的历史输出视为「0.x 前契约时代」，消费方按缺字段保守分支处理。
- **SemVer 规则**：**major** = 必填字段删除/改义、闭合枚举语义变化（含移除值）、既有字段挂出判据变更；**minor** = 向后兼容扩展（新增可选字段、闭合枚举新增值）；**patch** = 不改形态与语义的澄清。
- **版本-schema 一一映射**：`spec/schema/status.schema.json`、`spec/schema/next.schema.json`（内嵌契约版本号，随 npm prepack 打包）；响应 `contract.version` 与打包 schema 版本一致，CI 校验。详见「JSON Schema 发布与契约版本（contract-self-description）」一节。
- **消费方约定（规范性引用，验收归 runlogos R5）**：未知 major / 缺 `contract` 字段 → 保守模式（仅 next 驱动普通推进 + 看门狗，启发式判定降级为仅观察）；契约内任何枚举遇未知值 → 保守分支。本条为规范性引用：生产者侧（本仓）不验收消费方行为，见「JSON Schema 发布与契约版本（contract-self-description）」的验收边界。

**主动破例声明（golden 全量重拍）**：新增 `data` 顶层 `contract` 对象破坏既有「data 顶层逐字节不变（golden 零漂移）」不变量——**全部 9 个 golden 基线快照**（`cli/test/golden-baseline.test.ts`）重拍。这是本提案唯一的全量 golden 重拍点，破坏性集中在此，随大版本发布。

### 1.3 JSON Schema 发布与契约版本（contract-self-description）

status / next 机器契约随包发布 JSON Schema，并以 CI 把「契约自描述」变成可证伪判据。

**Schema 发布**：

- CLI 仓发布 status/next 的 JSON Schema：`spec/schema/status.schema.json`、`spec/schema/next.schema.json`（内嵌契约版本号，随 `contract.version` 演进，见 §1.2 版本-schema 一一映射）。
- schema 文件随 npm `prepack` 打包进发布产物，附**包内容验证测试**：打包产物必须包含两份 schema 文件，且其内嵌版本号与响应 `contract.version` 一致。

**版本一致性 CI 校验**：

- 响应 `contract.version` 与打包 schema 版本一一对应（§1.2 映射规则的 CI 落点）；不一致 → CI 失败。
- 每个注册步骤/节点必须通过 schema 校验（含 `step_meta` / `dispatch` 必填；overlay-add 未声明 `dispatch` 走保守默认后同样过校验——节点 schema 校验按完整对象通过）。

**生产者一致性漂移注入测试（反面锚）**：

- 在 CLI 注册全新步骤（如 `x-future-step`, `phase=pre-implement`）→ 断言：
  - (a) 注册表 / step_meta / schema 三方同步、schema 校验通过；
  - (b) **该 pre-implement 步骤下 `loop_state` 不输出**（§3.9 激活判据的反面锚——`pre-implement + loop_state` 是非法组合，生产者测试断言其不存在，而非将其固化为合法夹具）。

**验收边界（消灭跨仓越权）**：

- openlogos 本提案只验**生产者契约**：注册表/step_meta/schema 三方同步；`pre-implement 步骤不输出 loop_state` 的反面锚（漂移注入 x-future-step 生产者一致性测试）；contract.version 与打包 schema 一致；dispatch/facts 字段来源正确；包内 schema 完整。
- 消费方保守模式 / 零误杀 / suspect 可逆态验收归 runlogos R5 提案（用本提案发布的新生产者夹具喂旧/现役消费者做韧性测试）；双向契约测试是跨仓总方案完成定义，不是本仓单仓的完成判据。

### 1.4 modules[].features feature 分组契约（add-feature-model）

status / next 的 `data.modules[]` 新增**可选字段 `features`**，承载 module → feature → scenario 三层模型的 feature 分组。按 §1.2 SemVer 规则，新增可选字段属 **minor**（`1.0.0` → `1.1.0`）。

> **版本策略：条件版本（范围锚所有者裁定 = B，回应 delta-F1）**：为**真正满足"feature 全缺失时逐字节一致"验收**（含 `contract.version` 字段），采用**条件版本发射**——`data.contract.version` = **`1.1.0` 当且仅当**本次响应至少含一个 `modules[].features` 字段；否则**保持 `1.0.0`**。
> - **纯 pre-feature 项目**（响应无任何 `features`）→ `contract.version` 仍为 `1.0.0`，输出**逐字节完全不变**（含版本字段），真正零漂移、无 golden 重拍。
> - **带 feature 的响应**（≥1 module 输出 `features`）→ `contract.version` = `1.1.0`。
> - **两版契约各自自洽**：`features` 出现 ⟺ `contract.version==1.1.0`；`1.0.0` 响应**永不含** `features`。这不构成"同版本两形态"——1.0.0 与 1.1.0 是两个自洽契约，响应按 contract-self-description 声明各自实际满足的版本。
> - **schema 与 CI**：两版契约同时打包并存（见下"schema 版本并存"）；一一映射 CI 校验调整为：**响应 `contract.version` ∈ schema 支持的版本集**，且 **`features` present ⟹ version `1.1.0`**、**version `1.0.0` ⟹ 无 `features`**。npm prepack 包内容验证覆盖两版。

#### 字段形态

```json
"modules": [
  {
    "id": "core",
    "features": [
      {
        "id": "F01",
        "name": "项目生命周期与初始化",
        "spec": "core-01",
        "scenarios": [
          { "id": "S01", "name": "初始化 OpenLogos 项目" },
          { "id": "S14", "name": "切换到 launched 生命周期" }
        ]
      },
      {
        "id": "__ungrouped__",
        "name": "未分组",
        "spec": null,
        "scenarios": [ { "id": "S30", "name": "cmd: 放开到 verify/deploy/smoke gate" } ]
      }
    ]
  }
]
```

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `modules[].features` | array \| 省略 | 否 | **省略当且仅当**该 module 既无注册 feature（`features[]` 中 `module==本 module`）**且**其下无任何场景带 `feature` 键。**当响应所有 module 都省略 `features`（纯 pre-feature 项目）→ `contract.version` 保持 `1.0.0`、输出逐字节完全不变**；任一 module 输出 `features` → 响应 `contract.version=1.1.0`。否则**输出**（见下"输出条件与降级桶"，回应 delta-F10） |
| `features[].id` | string | 是 | 合法 `F0X`（`^F(?:0[1-9]\|[1-9]\d+)$`，项目全局唯一，禁 `F00`/前导零如 `F001`）**或**固定保留伪 feature `"__ungrouped__"` |
| `features[].name` | string | 是 | feature 名称；未分组桶为「未分组」 |
| `features[].spec` | string \| null | 是 | feature-specs 文档序号（如 `core-01`），无链接时为 `null`（键恒在场） |
| `features[].scenarios` | array | 是 | **稳定场景成员列表**，元素 `{id,name}`；空成员为 `[]` |

#### 语义约束

- **coverage 基准**：`features[].scenarios` 是**稳定成员列表（与 phase / module 生命周期无关）**，在 initial / launched / 独立 `feature list` 三种上下文取值一致；**不复用**依附具体 phase/node 计算的 `scenario_coverage`。phase 维度覆盖率仍只由 `modules[].phase_progress[].scenario_coverage` 承载，不下放 feature 层。
- **输出条件与降级桶（回应 delta-F10）**：status/next 的 `modules[].features` **省略当且仅当**该 module 既无注册 feature、**且**其下无任何场景带 `feature` 键（纯 pre-feature module）。**只要**该 module 有 ≥1 个注册 feature，**或**有 ≥1 个场景带 `feature` 键（含未知/跨 module 的悬空引用），就**必须输出** `features`——因此显式写了未知/跨 module 引用的场景**一定能**出现在末位 `__ungrouped__` 桶，绝不因"无注册 feature"被省略而丢失降级桶。当响应任一 module 输出 `features` 时该响应 `contract.version=1.1.0`；全响应无 `features` 时保持 `1.0.0`（条件版本，见上）。
- **schema 版本并存（条件版本，回应 delta-F1）**：`status.schema.json` / `next.schema.json` 的 `contract.version` 由 `const "1.0.0"` 放宽为 `enum ["1.0.0","1.1.0"]`，并加条件约束 `features` present ⟹ `contract.version=="1.1.0"`、`contract.version=="1.0.0"` ⟹ module 无 `features`。`x-contract-version` 标为向后兼容 superset 的最高版本 `1.1.0`，`$comment` 说明本 schema 同时校验 1.0.0 与 1.1.0 响应；一一映射 CI 校验相应调整为"响应 version ∈ schema 支持集 + features⟹1.1.0"。
- **空成员 feature 展示规则（回应 delta-F4）**：合法模型允许先登记 F01、再逐步归属。**输出时**始终列出该 module 下全部注册 feature（空成员 `scenarios:[]`，不过滤）；末位 `__ungrouped__` 仅当该 module 有 ≥1 个未归属/降级场景时出现。
- **"未分组"= 固定保留伪 feature**：机器值 `id:"__ungrouped__"`（双下划线包裹，不匹配 `^F(?:0[1-9]|[1-9]\d+)$` 合法 ID，防冲突），恒排 `features[]` **末位**。
- **feature item 形态由 schema 锁定（回应 delta-F8）**：`status.schema.json` / `next.schema.json` 的 `$defs/feature` 将 `id`/`name`/`spec`/`scenarios` 全部列为 `required`（`spec` 类型 `["string","null"]`，无链接为 `null` 但键在场），`id` 用 `anyOf(pattern "^F(?:0[1-9]|[1-9]\\d+)$"`（**规范编号**：`F01`…`F09`/`F10`…`F99`/`F100`+，拒 `F00`/`F0`/`F001` 等前导零非规范编号）`, const "__ungrouped__")`，杜绝非法 id / 缺 spec 通过校验。
- **稳定排序**：合法 feature 按 `features[]` YAML 声明顺序；其名下 `scenarios` 按 `scenarios[]` YAML 顺序。
- **归属降级**：`scenario.feature` 缺失 / 指向未知 feature / 指向跨 module 的 feature —— 三态一律入所属 module 的"未分组"桶（不报错、不阻断），且据上"输出条件"，即使 module 无注册 feature 也会因存在 `feature` 键而输出该桶。
- **next 透传**：`next` 的 `modules[].features` 与 status 输出的 feature 集合一致（同一派生），`next` 不在 feature 层改变"下一步"选择逻辑；文本与 JSON 同构。

#### feature list / feature-backfill 命令契约

- **`openlogos feature list [--module <id>] [--format json]`**（只读，专用分组视图，回应 delta-F10）：
  - 成功 → `makeEnvelope("feature list", data)`，`data.modules[].features[]` 的 item 形态与上文同构。**feature list 作为专用分组视图无 legacy golden、不受零漂移约束**：对每个 module 列出全部注册 feature（空成员 `scenarios:[]`）+ 末位 `__ungrouped__`（当且仅当该 module 有 ≥1 个未归属/降级场景）。因此 module 有场景但无注册 feature 时返回 `features:[{"id":"__ungrouped__",...}]`（**非** `[]`）。
  - `features: []` **仅**用于**真正空 module**——既无注册 feature、也无任何场景成员。
  - 与 status/next 关系：三命令对**已输出**的 feature 集合一致；差异仅在 status/next 为保零漂移，对纯 pre-feature 项目省略 `features` 字段，而 feature list 始终展示分组（含 `__ungrouped__`）。
  - `--module <id>` 未注册 → 通用错误 envelope（§6），错误码 **`MODULE_NOT_FOUND`**，输出 stderr、非零退出码。
- **`openlogos feature-backfill [--module <id>] [--format json]`**（生成 prompt，不改 yaml）：
  - 文本模式打印 prompt 路径与引导语；`--format json` 返回 `{ prompt_path, scenarios_total, ungrouped_total, features_existing }`。
  - 幂等：重复运行覆盖同一 `logos/feature-backfill-prompt.md`，退出码 0。


### 1.5 feature-backfill 纳入逆向候选契约（feature-backfill-brownfield）

扩展 §1.4 的 `feature-backfill` 命令契约，接回 S33 逆向**场景**候选（S34 能力增量，向后兼容 = 响应新增字段）。

- **读侧扩展（只筛 scenario-candidates，回应 F1）**：`feature-backfill` 生成 prompt 时,除 `scenarios[]` 外**只纳入逆向场景候选**——因候选无 `kind` 字段,权威筛选 = 读**已提交 run manifest** 的 `kind==scenario-candidates → target_path`,只取这些文档 `## 逆向基线来源` 的 `candidates[]`,筛选谓词**固定 `state=="active" && verified==false`**（`verified:true` 已人工确认候选**排除**、不计数);纳入项全部 `verified:false`,prompt 中如实标注"逆向候选 / verified:false / 未进 scenarios[]"。system-map 候选**不纳入**。
- **已登记去重（幂等硬门，回应 scenario-registry-duplicate-on-rescan）**：候选筛选**以现有 `scenarios[]` 为对账基准**——凡候选的 `(module, name)` 已存在于 `scenarios[]`（`name` 逐字相等、module 归属相同）者**一律剔除**,不入 prompt、不计入 `baseline_candidates_total`。此门保证"重扫 / 重跑 feature-backfill"对**已登记**场景**幂等**（不把已登记场景当新候选再登记一遍、`scenario_counter` 不为重复项自增）,兑现上一条"未进 scenarios[]"的断言。剔除仅作用于**候选入 prompt 前的读侧过滤**,**绝不改动** `## 逆向基线来源` 章节的候选 `state` / `verified`(候选保持 `active && verified:false`;去重是导航侧幂等,非候选生命周期迁移)。
- **提交恢复读锁（回应 F2）**：候选筛选/计数/prompt 构造在 `withRecoveredReadLocks` 同一临界区内完成;无法取锁/恢复 → 走通用错误 envelope（§6),错误码 **`BASELINE_COMMIT_IN_PROGRESS`**、输出 stderr、非零退出、**不写/不覆盖** prompt。
- **输出字段(必填,回应 F4)**：`feature-backfill --format json` 成功响应的 `data` **必含** `baseline_candidates_total`（integer,`minimum: 0`,键恒在场):**最终写入 prompt 的场景候选数**（`kind + module + state + verified + 候选 key 去重 + 已登记 scenarios[]（同 module 同 name）排除` 全部过滤后)。完整成功形态:
  ```json
  { "prompt_path": "logos/feature-backfill-prompt.md", "scenarios_total": 0, "ungrouped_total": 0, "features_existing": 0, "baseline_candidates_total": 4 }
  ```
  零候选时 `baseline_candidates_total: 0`（**键仍在场**,区分"零候选"与"旧实现无键")。**首轮 backfill（候选尚未登记进 `scenarios[]`）计数与旧行为一致**——已登记去重只在候选已有同 module 同 name 登记条目时减少计数,不影响真·新增候选。
- **`--module` 口径(回应 F5)**：传 `--module` 只纳入该 module 候选、未注册 → 错误码 `MODULE_NOT_FOUND`(与 `feature list` 一致);无 `--module` 按 `modules[]` 顺序聚合全项目;`baseline_candidates_total` 恒等于过滤后最终纳入数。
- **降级(回应 F6，唯一行为)**：索引 stale → 锁内从权威文档重算(成功、照常纳入);**权威章节解析失败 → 走通用错误 envelope、错误码 `BASELINE_PROVENANCE_INVALID`、非零退出、不写/不覆盖 prompt**（不以 `baseline_candidates_total=0` 冒充非存量零候选、不走 warning 成功)。
- **红线**：本命令仍**只生成 prompt、不改 `logos-project.yaml`、不改 `## 逆向基线来源` 章节、不触发覆盖率副作用**;逆向候选进 `scenarios[]`（含 scenario 取号/计数器推进）与 feature 分配由 AI 按 prompt 回写,且**不改动 provenance `verified`**（导航 ≠ 可信度）。
- **status/next 契约不变**：status/next 仍只读 `scenarios[]`、不吞逆向候选;条件版本（§1.4）不变。

### 1.5.1 feature-backfill 错误 envelope 富化：触发文件路径 + 分类（provenance-scan-canonical-recompute）

扩展 §1.5：`feature-backfill` 报 `BASELINE_PROVENANCE_INVALID` 时，通用错误 envelope（§6）的 `error` 对象**新增两字段**（向后兼容 = 新增字段；错误码语义、非零退出、「不写/不覆盖 prompt」红线均不变）：

- **`paths`**（`string[]`，键恒在场，可为空数组）：本次判定为 provenance 迹象、导致失败的文件**相对项目根路径**清单，确定性排序（按路径升序）。
- **`reason`**（`string` 闭合枚举）：失败原因分类——
  - `unparseable`：权威/约定目标 `## 逆向基线来源` 坏 fenced YAML（解析失败）；
  - `unclassifiable-evidence`：有 provenance / `baseline_index` 迹象，但无 committed run manifest 且无约定命名文件（`<module>-scenario-candidates.md`），不可定类。

错误形态示例：

```json
{
  "error": {
    "code": "BASELINE_PROVENANCE_INVALID",
    "message": "reverse baseline provenance section invalid/unparseable for module(s): core. reason=unparseable; paths=[logos/resources/reference/x.md]",
    "paths": ["logos/resources/reference/x.md"],
    "reason": "unparseable"
  }
}
```

- **与扫描侧 canonical 采信（core-06 §一.A / feature-specs §2.27.10）配合**：格式合法但 hash 失配的编造/示例 key 在候选采信阶段即被排除、**不再进入本错误路径**（此前会误报）。进入本路径者必为真实坏结构或真不可定类，`paths` 直指问题文件。
- **消费方约定**：`reason` 遇未知值 → 保守分支（当作一般 provenance 失败处理）；`paths` 缺失 → 视为空清单（旧实现无该字段）。
---

## 2. `openlogos detect --format json`

探测 CLI 版本和当前目录的项目信息。合并了 `--version` 的功能并扩展了项目探测能力。

### 2.1 用法

```bash
openlogos detect                # 人类可读格式
openlogos detect --format json  # JSON 格式
```

### 2.2 JSON Schema（data 部分）

```jsonc
{
  "cli": {
    "version": "0.5.9",           // CLI 版本号
    "node_version": "v22.0.0"     // Node.js 运行时版本
  },
  "project": null | {             // null 表示当前目录不是 OpenLogos 项目
    "name": "my-project",         // 项目名
    "locale": "zh",               // 语言设置
    "lifecycle": "launched",        // "initial" | "launched"
    "modules": [
      {
        "id": "core",
        "name": "核心功能",
        "lifecycle": "launched"
      }
    ],
    "description": "项目描述",     // 项目描述
    "source_roots": null | {      // 源代码根目录，null 表示未配置
      "src": ["src"],             // 业务代码根目录列表
      "test": ["test"]            // 测试代码根目录列表
    }
  },
  "yaml_diagnostics": null | {
    "parse_status": "recovered",
    "messages": ["logos-project.yaml 存在可恢复的解析错误"]
  }
}
```

### 2.3 字段说明

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `cli.version` | string | 是 | CLI 包版本号 |
| `cli.node_version` | string | 是 | 当前 Node.js 版本（`process.version`）|
| `project` | object \| null | 是 | 若当前目录含 `logos/logos.config.json` 则返回项目信息，否则 null |
| `project.name` | string | 是 | 项目名（来自 config） |
| `project.locale` | string | 是 | 项目语言设置 |
| `project.lifecycle` | string | 是 | 项目生命周期阶段；由 `project.modules` 派生，任一模块为 `launched` 时项目也必须为 `launched` |
| `project.modules` | array | 否 | 模块注册表；存在 `logos-project.yaml` 的 `modules[]` 时返回。即使 YAML 存在可恢复解析错误，也不得省略此字段 |
| `project.modules[].id` | string | 是 | 模块标识符 |
| `project.modules[].name` | string | 是 | 模块名称 |
| `project.modules[].lifecycle` | string | 是 | 模块生命周期：`"initial"` 或 `"launched"` |
| `project.description` | string | 是 | 项目描述 |
| `project.source_roots` | object \| null | 是 | 源代码根目录配置；未配置时为 null |
| `project.source_roots.src` | string[] | 是 | 业务代码根目录列表 |
| `project.source_roots.test` | string[] | 是 | 测试代码根目录列表 |
| `yaml_diagnostics` | object \| null | 否 | `logos-project.yaml` 的解析诊断；存在可恢复/不可恢复错误时返回 |
| `yaml_diagnostics.parse_status` | string | 是 | `"recovered"` 或 `"error"`；`recovered` 表示已从 AST 恢复可用的 `modules` 等数据 |
| `yaml_diagnostics.messages` | string[] | 是 | 诊断消息摘要 |

### 2.4 解析语义

- 当 `yaml_diagnostics.parse_status = "recovered"` 时，`project.modules` 必须保留，`project.lifecycle` 必须按恢复后的模块状态派生。
- 当 `yaml_diagnostics.parse_status = "error"` 时，CLI 必须返回明确诊断消息，不得静默伪装成正常的 `initial` 项目。

---

## 3. `openlogos status --format json`

### 3.1 用法

```bash
openlogos status                # 人类可读格式
openlogos status --format json  # JSON 格式
```

### 3.2 JSON Schema（data 部分）

```jsonc
{
  "phases": [
    {
      "key": "phase.1",
      "label": "Phase 1 · 需求文档 (WHY)",
      "done": true,
      "skipped": false,
      "files": ["core-01-requirements.md"]
    },
    {
      "key": "phase.2",
      "label": "Phase 2 · 产品设计 (WHAT)",
      "done": false,
      "skipped": false,
      "files": []
    },
    {
      "key": "phase.3-3-deployment",
      "label": "Phase 3-3 · 部署方案",
      "done": true,
      "skipped": false,
      "files": ["core-01-deployment-plan.md"]
    },
    {
      "key": "phase.3-7-deploy",
      "label": "Phase 3-7 · 部署执行",
      "done": false,
      "skipped": false,
      "files": []
    },
    {
      "key": "phase.3-8-smoke",
      "label": "Phase 3-8 · 部署冒烟测试（smoke）",
      "done": false,
      "skipped": false,
      "files": []
    }
    // ... 所有 phase
  ],
  "modules": [                      // 模块注册表（来自 logos-project.yaml）
    {
      "id": "core",
      "name": "核心功能",
      "lifecycle": "initial",       // "initial" | "launched"
      "current_phase": "phase.3-2-api",  // 当前推进阶段 key；launched 模块为 null
      "current_phase_label": "Phase 3.2 · API 设计",
      "phase_progress": {           // 各阶段进度；launched 模块为 null
        "phase.1": { "done": true, "skipped": false },
        "phase.3-1": {
          "done": false, "skipped": false,
          "scenario_coverage": { "total": 3, "covered": 2, "missing": ["S03"] }
        }
      },
      "active_change": null,        // 仅 launched 模块有值
      "suggestion": "对 AI 说：「设计 API」"
    },
    {
      "id": "payment",
      "name": "支付模块",
      "lifecycle": "launched",
      "current_phase": null,
      "current_phase_label": null,
      "phase_progress": null,
      "active_change": {            // 当前活跃变更提案
        "slug": "add-refund",
        "proposal_step": "delta-writing",  // 见 proposal_step 枚举
        "proposal_step_label": "撰写 Delta",
        "has_proposal": true,
        "has_tasks": true,
        "tasks_checked": 2,
        "tasks_total": 5,
        "delta_count": 1,
        "deployment_required": false,
        "smoke_required": false,
        "deployment_reason": "文档-only 提案，不需要发布运行产物",
        "deployment_decision_source": "proposal",
        "deployment_decision_conflict": false,
        "deployment_decision_conflict_reason": null
      },
      "suggestion": "继续为 add-refund 产出 delta 文件，完成后明确授权执行 openlogos merge add-refund"
    }
  ],
  "active_proposals": [
    {
      "name": "add-feature",
      "has_proposal": true,
      "has_tasks": true,
      "delta_count": 3
    }
  ],
  "current_phase": "phase.2",      // 第一个未完成 phase 的 key，若全部完成则为 null
  "suggestion": "对 AI 说：「基于需求文档做产品设计」",  // 建议的下一步操作
  "all_done": false,               // 是否所有 phase 都已完成
  "lifecycle": "launched",          // 项目生命周期，派生值："initial" | "launched"
  "source_roots": null | {         // 源代码根目录，null 表示未配置
    "src": ["src"],
    "test": ["test"]
  },
  "yaml_diagnostics": null | {
    "parse_status": "recovered",
    "messages": ["logos-project.yaml 存在可恢复的解析错误"]
  }
}
```

### 3.3 字段说明

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `phases` | array | 是 | 所有阶段的状态列表（固定 10 个元素） |
| `phases[].key` | string | 是 | 阶段标识符（如 `phase.1`, `phase.3-2-api`） |
| `phases[].label` | string | 是 | 阶段的本地化标签 |
| `phases[].done` | boolean | 是 | 该阶段是否已完成（有文件 = true） |
| `phases[].skipped` | boolean | 是 | 该阶段是否被跳过（空但后续阶段已完成） |
| `phases[].files` | string[] | 是 | 该阶段目录下的文件列表 |
| `modules` | array | 否 | 模块注册表；`logos-project.yaml` 无 `modules[]` 时省略此字段（向下兼容） |
| `modules[].id` | string | 是 | 模块标识符 |
| `modules[].name` | string | 是 | 模块名称 |
| `modules[].lifecycle` | string | 是 | 模块生命周期：`"initial"` 或 `"launched"` |
| `modules[].current_phase` | string \| null | 是 | 当前推进阶段 key；`launched` 模块为 null |
| `modules[].current_phase_label` | string \| null | 是 | 当前阶段本地化标签；`launched` 模块为 null |
| `modules[].phase_progress` | object \| null | 是 | 各阶段进度 map（key = phase key）；`launched` 模块为 null |
| `modules[].phase_progress[key].done` | boolean | 是 | 该阶段是否已完成 |
| `modules[].phase_progress[key].skipped` | boolean | 是 | 该阶段是否被跳过 |
| `modules[].phase_progress[key].scenario_coverage` | object \| undefined | 否 | 仅场景类阶段（`phase.3-1`、`phase.3-4a`）存在 |
| `modules[].active_change` | object \| null | 是 | 当前活跃变更提案；`initial` 模块或无活跃提案时为 null |
| `modules[].active_change.slug` | string | 是 | 提案 slug |
| `modules[].active_change.proposal_step` | string | 是 | 提案阶段：`"writing"` \| `"ready-to-delta"` \| `"delta-writing"` \| `"ready-to-merge"` \| `"merge-generated"` \| `"ready-to-implement"` \| `"coding"` \| `"ready-to-verify"` \| `"verify-passed"` \| `"verify-failed"` \| `"ready-to-deploy"` \| `"deploy-done"` \| `"ready-to-smoke"` \| `"smoke-passed"` \| `"smoke-failed"`；`"implementing"` / `"in-progress"` 为旧版本兼容值。`ready-to-implement`（split-slice-planner-stage 新增）置于 `"merge-generated"` 与 `"coding"` 之间，详见 §3.10 |
| `modules[].active_change.proposal_step_label` | string | 是 | 提案阶段本地化标签 |
| `modules[].active_change.step_meta` | object | 是（`active_change` 非 null 时） | 步骤自描述元数据 `{"phase", "kind"}`，来自步骤注册表（唯一铸造点），见下文「step_meta 与步骤注册表（contract-self-description）」 |
| `modules[].active_change.step_meta.phase` | string | 是 | `"pre-implement"` \| `"implement"` \| `"post-implement"`；小闭合枚举，消费方遇未知值必须走保守分支（见 §1.2 消费方约定） |
| `modules[].active_change.step_meta.kind` | string | 是 | `"produce"` \| `"gate"` \| `"command-required"` \| `"residency"`；小闭合枚举，消费方遇未知值必须走保守分支 |
| `modules[].active_change.facts` | object | 是（`active_change` 非 null 时） | CLI 权威计算的确定性事实块（全布尔，仅活跃提案时输出），见下文「facts 权威事实块（contract-self-description）」 |
| `modules[].active_change.has_proposal` | boolean | 是 | 是否存在 proposal.md |
| `modules[].active_change.has_tasks` | boolean | 是 | 是否存在 tasks.md |
| `modules[].active_change.tasks_checked` | number | 是 | 已勾选任务数 |
| `modules[].active_change.tasks_total` | number | 是 | 总任务数 |
| `modules[].active_change.delta_count` | number | 是 | deltas 目录下的文件数 |
| `modules[].active_change.code_required` | boolean | 是（`active_change` 非 null 时；为 null 时整个对象不出现，本字段亦不出现） | 当前活跃提案是否需要代码实现。取值**必须**等于内部谓词 `isCodeRequiredForProposal`（`cli/src/lib/proposal-lifecycle.ts`），供外部消费方直接读取，替代自行用关键词正则重判「要不要代码」。详见 §3.11 |
| `modules[].active_change.deployment_required` | boolean \| null | 是 | 活跃提案是否需要部署；无法判断时为 null |
| `modules[].active_change.smoke_required` | boolean \| null | 是 | 活跃提案是否需要部署后 smoke；无法判断时为 null |
| `modules[].active_change.deployment_reason` | string \| null | 是 | 来自 `proposal.md` 的部署原因或兼容推断说明 |
| `modules[].active_change.deployment_decision_source` | string | 是 | `"proposal"` \| `"tasks"` \| `"module-default"` \| `"legacy-fallback"`，表示部署决策来源 |
| `modules[].active_change.deployment_decision_conflict` | boolean | 是 | `proposal.md` 与 `[deploy]` section 是否冲突 |
| `modules[].active_change.deployment_decision_conflict_reason` | string \| null | 否 | 冲突原因摘要；无冲突时为 null |
| `modules[].suggestion` | string | 是 | 针对该模块的下一步建议（本地化文本） |
| `modules[].baseline_seed_state` | string | 否（非 adopted 模块省略；adopted 模块在**恢复门通过后的正常成功 envelope** 中恒输出） | brownfield-adopter（S33）：`required｜partial｜seeded`。正常路径 explicit 优先；yaml 缺省时经共享 helper `effectiveBaselineSeedState` 派生（有候选+open run→`partial`、有候选无 open run→`seeded`、无候选→`required`），无 `unknown`。若未终结 journal 无法恢复，命令返回 `baseline_commit_in_progress` 操作错误 envelope，在调用 helper 或读取候选前停止；错误态不输出正常 `data.modules[]`，也不承诺派生本字段。不新增 `baseline_seed_state_source` 字段 |
| `modules[].baseline_coverage` | object | 否 | S33 现状基线覆盖率；仅 `bootstrap=adopted`、恢复门通过且基线派生可用的正常成功 envelope 输出，`status`/`next` 字段一致。见 §3.12 |
| `active_proposals` | array | 是 | 活跃变更提案列表 |
| `active_proposals[].name` | string | 是 | 提案目录名 |
| `active_proposals[].has_proposal` | boolean | 是 | 是否存在 proposal.md |
| `active_proposals[].has_tasks` | boolean | 是 | 是否存在 tasks.md |
| `active_proposals[].delta_count` | number | 是 | deltas 目录下的文件数 |
| `current_phase` | string \| null | 是 | 当前应推进的阶段 key；全部完成时为 null |
| `suggestion` | string | 是 | 建议的下一步操作（本地化文本） |
| `all_done` | boolean | 是 | 是否全部阶段已完成（skipped 阶段不阻塞） |
| `lifecycle` | string | 是 | 项目生命周期（`initial` 或 `launched`，由模块状态派生） |
| `source_roots` | object \| null | 是 | 源代码根目录配置；未配置时为 null |
| `yaml_diagnostics` | object \| null | 否 | `logos-project.yaml` 的解析诊断；存在可恢复/不可恢复错误时返回 |
| `yaml_diagnostics.parse_status` | string | 是 | `"recovered"` 或 `"error"`；`recovered` 表示已从 AST 恢复可用的 `modules` 等数据 |
| `yaml_diagnostics.messages` | string[] | 是 | 诊断消息摘要 |

以上“必填/恒输出”约束只适用于正常成功 envelope。`baseline_commit_in_progress` 使用 §6 通用错误 envelope：`error.data` 只可携从最小安全元数据取得的 `module`、`run_id`、`journal_phase` 与修复提示，不得为补齐正常字段读取 resources/index/coverage。

**step_meta 与步骤注册表（contract-self-description）**

- `modules[].active_change.step_meta = {"phase", "kind"}`；`phase ∈ pre-implement|implement|post-implement`；`kind ∈ produce|gate|command-required|residency`。
- 唯一铸造点 = `cli/src/lib/step-registry.ts`（收敛 `detectProposalStep` 与 `detectProposalStepViaFlow` 双镜像及 status/next 覆盖点）；任何代码路径产生 `proposal_step` 必须经注册表。CI lint：字面量赋 proposal_step 不经注册表 → 测试失败。
- **不新增 proposal_step 枚举值**；`step_meta` 不构成第二枚举——phase/kind 为小闭合枚举，消费方遇未知值必须按保守分支处理（§1.2），CLI 新增值不再构成对旧 driver 的破坏。
- 全量注册表（`proposal_step` → phase/kind 映射，与实现中 `step-registry.ts` 一一对应）：

| proposal_step | phase | kind |
|---|---|---|
| writing | pre-implement | produce |
| ready-to-delta | pre-implement | gate |
| delta-writing | pre-implement | produce |
| ready-to-merge | pre-implement | gate |
| merge-generated | pre-implement | command-required |
| spec-complete-required | pre-implement | command-required |
| test-id-required | pre-implement | residency |
| ready-to-implement | pre-implement | residency |
| coding | implement | produce |
| ready-to-verify | implement | command-required |
| verify-failed | implement | residency |
| verify-passed | post-implement | residency |
| ready-to-deploy | post-implement | gate |
| deploy-done | post-implement | residency |
| ready-to-smoke | post-implement | command-required |
| smoke-passed | post-implement | residency |
| smoke-failed | post-implement | residency |
| implementing（旧兼容） | implement | produce |
| in-progress（旧兼容） | implement | produce |

**facts 权威事实块（contract-self-description）**

- `modules[].active_change.facts = {"spec_complete", "slices_planned", "slices_approved", "code_required", "has_delta_tasks", "verify_pass"}`（全布尔，仅活跃提案时输出）。
- CLI 权威计算：spec_complete = SPEC_MERGED/MERGED 在场；slices_planned = tasks.md `[code]` 含真实脱占位条目；slices_approved = SLICES_APPROVED marker 在场；code_required / has_delta_tasks 沿现行判定；verify_pass = VERIFY_PASS marker。单一事实源在 CLI，driver 的自读/私有解析降级为低版本 fallback。
- §3.9 的 `loop_state` 激活判据与 facts 同源（同一份计算，不允许两处实现），driver 可直接从 facts 读出「implement 是否已进入」。
- `facts.code_required` 与既有 `active_change.code_required`（§3.11）取值恒相等（同一谓词）；facts 与既有 `consistency` 契约对齐、不矛盾。

**扩展口径（golden）**：`step_meta` / `facts` 为 `active_change` 新增 key，走 §3.11(2) 既有可控扩展口径——仅在 `active_change` 非 null 时出现，**无活跃提案的项目其 `next`/`status` JSON 不新增任何字段、既有 golden 不漂移**；有活跃提案的受影响 golden 须同步更新。

### 3.4 解析语义

`yaml_diagnostics.parse_status = "recovered"` 时，`modules` 必须保留，`lifecycle` 必须按恢复后的模块状态派生，不得因为 YAML 局部损坏而退回 `initial`。若无法恢复任何模块信息，则 CLI 必须返回明确的 `yaml_diagnostics`，而不是静默吞错。

### 3.5 冲突语义

`deployment_decision_conflict=true` 表示 CLI 检测到活跃提案的 `proposal.md` 部署影响声明与 `tasks.md` 的 `[deploy]` section 不一致。客户端必须将其视为阻塞态，提示用户修正提案或任务清单，不得继续展示部署、smoke 或归档主动作。

### 3.12 现状基线覆盖率字段（baseline_coverage，brownfield-adopter S33）

`bootstrap=adopted` 模块在 journal 恢复门通过、覆盖率派生可用的正常成功响应中，`status`/`next --format json` 通过 `modules[].baseline_coverage` 输出现状 seed 的机器信息（`next` 挂 `modules[].baseline_coverage`；legacy 无 `modules[]` 才回退顶层）。该对象不决定业务主动作。字段：

| 字段 | 类型 | 说明 |
|------|------|------|
| `state` | string | `required｜partial｜seeded`，映射模块级 `baseline_seed_state` |
| `incomplete` | boolean | **恒存在为布尔**（稳定 shape，不省略）：`state==partial` → `true`，`required`/`seeded` → `false`。`partial` 时不得用已落盘候选当最终计数 |
| `denominator` | number | 候选计数 = `active ∪ tombstone`（`retired` 不计入）；`0` 表示覆盖率 `n/a`。纯逆向候选计数，无分子/比值 |
| `tombstones` | number | `denominator` 内的 tombstone 数（仍计入；纯机器字段，不进人读引导语） |
| `source` | string | `derived-index`（用了 `baseline_index` 派生索引）｜`documents`（直接从文档权威章节重算） |
| `freshness` | string | `fresh｜stale｜unknown`；索引 `source_hash` 与文档实时聚合 hash 不符时为 `stale`，此时不输出貌似精确的计数结论 |
| `recovery` | object | 仅安全 `partial`（只有 open run/未提交 staging，已确认无未终结 journal）且存在可执行重试时可出现：`{ available:true, entry:"openlogos baseline-seed commit --run-id <id>", run_id }`；无可提交 run 时 `entry` 可指向重新 `begin`。有无活跃提案均只作非阻断 advisory，不改写顶层 action/next_node/proposal_step |

**默认动作与提案优先级**：恢复门通过后，无活跃提案时 `required`、安全 `partial`、`seeded` 的主 `action`/`next_node` 均指向 `openlogos change <slug>`；有活跃提案时保持该提案真实 `action`/`next_node`/`proposal_step`。seed begin/commit 仅为显式可选旁路。覆盖率只读已合并主文档的 `## 逆向基线来源`；未合并 delta 和 staging 不计入。

**事务硬门**：`prepared`/`committing` 等未终结 journal 不是正常 `partial` 分支。机器读取入口必须在同一模块锁内、读取任何 resources/index/coverage 或调用 legacy 状态 helper 之前先恢复；无法恢复时非零返回 `baseline_commit_in_progress` 通用错误 envelope，不输出正常 `modules[]`、`baseline_seed_state`、`baseline_coverage`、change/seed action，也不得读取半新集合。

> 注（drop-baseline-confirmation）：人工确认机制删除后，`verify --format json` **不再输出** `data.baseline_warnings`——`verify` 对 `verified:false` 逆向 spec 既不产软告警、也不硬失败（grandfather 豁免存量代码，verify 从不因逆向候选 fail）。
>
> 注（drop-coverage-human-verified）：覆盖率退化为**纯逆向候选计数**——`human_verified`（分子）、`human_verified_delta`、`coverage`（比值）三字段**已删**。因该形态尚未对用户发布、无兼容负担，`spec/schema/*.json` 与 golden 均不含 `baseline_coverage`，故 schema / golden / `contract.version` 均无改动。
>
> 注（plain-baseline-guidance）：覆盖率仅作 JSON 机器字段；`status`/`next` 人读不展示覆盖率行，`tombstone`/`逆向候选` 等内部记账概念不向用户暴露。

### 3.13 `openlogos baseline-seed --format json`（brownfield-adopter S33）

`baseline_seed_state` 与逆向目标文件的**唯一写入入口**，两阶段 staging。三子命令共用 envelope `command: "baseline-seed"`：

- **begin**：`data = { ok, run_id, module, baseline_seed_state, expected, staging }`（`baseline_seed_state` 为当前值，begin 不下调）。
- **commit**：`data = { ok, run_id, module, baseline_seed_state, committed:[], missing:[], invalid:[] }`；`baseline_seed_state` = `seeded`（必需 kind 齐 + 全部合法）｜`partial`（≥1 未全，不提交不完整集合）｜保持。
- **status**：`data = { ok, module, baseline_seed_state, run_id, staged, expected, missing:[] }`。

**错误 envelope**（协议错误非零退出）：`error.code ∈ { missing_required_kind, path_escape, candidate_key_mismatch, unknown_run, stale_run, run_locked, baseline_commit_in_progress, invalid_manifest }`；错误时不写 `baseline_seed_state`、不提交任何 staged 文件。

### 3.6 overlay 派生字段（overlay_nodes / current_node）

派生引擎基于 **resolved flow（内置 + 项目 overlay 合并）**。overlay `op:add` 引入的节点
**无 phase key、无 proposal_step**，经以下 node 级字段承载（与 §3.3 既有 phase / proposal_step 维度并存）：

**`modules[].overlay_nodes[]`**（仅承载 overlay-ADDED 节点；省略规则见下）：

| 字段 | 类型 | 说明 |
|------|------|------|
| `overlay_nodes[].id` | string | overlay-added 节点 id |
| `overlay_nodes[].name` | string | 节点展示名 |
| `overlay_nodes[].state` | string | `"done"` \| `"active"` \| `"skipped"` \| `"failed"` |
| `overlay_nodes[].subflow_id` | string | 所属 subflow id |
| `overlay_nodes[].node_index` | number | resolved 序列内 0 基序号（判 gate 前后关系） |
| `overlay_nodes[].overlay_op` | string | 恒为 `"add"` |

> **只输出已到达节点**：`overlay_nodes` 仅列出**已到达**的 overlay-added 节点——其态必为 `done`/`active`/`skipped`/`failed` 之一（`active` 恒为唯一当前节点）。**尚未到达（未轮到）的 overlay-added 节点不在 `overlay_nodes` 中**（其计划可经 `flow show --resolved` 查看）。`pending`（未到达/未求值）态本切片不引入，留 cmd: 切片（S26）。

**`modules[].current_node`**（object \| 省略；**仅当当前节点为 overlay-added 时输出**）：

| 字段 | 类型 | 说明 |
|------|------|------|
| `current_node.id` | string | 当前 overlay-added 节点 id |
| `current_node.name` | string | 节点展示名 |
| `current_node.state` | string | `done` / `active` / `skipped` / `failed` |
| `current_node.subflow_id` | string | 所属 subflow id |
| `current_node.node_index` | number | resolved 序列 0 基序号 |
| `current_node.phase_key` | null | **恒为 null**（current_node 仅为 overlay-added 节点输出）|
| `current_node.overlay_op` | string | **恒为 `"add"`** |

> **收紧约束（避免破坏 golden）**：`current_node` **只在当前节点是 overlay-added 时输出**；builtin 当前节点**不输出** `current_node`（由既有 `current_phase` / `proposal_step` 表达）。实现**不得**为 builtin current 输出 `current_node`，否则无 overlay 项目会产生新字段、破坏零漂移。

**省略规则（可测，保 golden）**：
1. `overlay_nodes` 仅当该模块 resolved flow 含 **≥1 个已到达的** overlay-added 节点时输出，否则**省略字段**（不输出空数组）。故「存在 overlay `add` 但尚未到达」与「无 overlay」一样：`overlay_nodes` 省略（计划仍可经 `flow show --resolved` 查看）；
2. `current_node` 仅当当前节点为 overlay-added 时输出，否则省略；
3. 有效 overlay-only-builtin（无 add = initial 的 skip/modify/reorder + launched 的 modify）不新增任何字段。
据此**无 overlay 文件 → 三条均不触发 → §3.2/§3.3 输出逐字节不变**。

**legacy 回退**：`modules[]` 省略的无注册表项目（见 §3.3 `modules` 字段），`overlay_nodes` / `current_node` 回退到**顶层**同名字段；消费方先读 `modules[].*`、缺则读顶层。

### 3.7 launched proposal_step 与 overlay-added 当前节点

`modules[].active_change.proposal_step`（§3.3 既有枚举值集合不变）在 launched 当前节点落于 **overlay-added 节点**时，
取值 = resolved 序列中该节点**之前最近一个 builtin 节点**对应的 step（保持合法枚举、后向兼容，**不置 null**）；
**若无前序 builtin（`add ... before` 插到首个 builtin 之前），取 `"writing"`**（状态机首态）。精确位置由 §3.6 `current_node` 承载。

### 3.8 cmd: 谓词字段（M2 切片 1b）

`cmd:<command>` 谓词（仅 overlay-add 节点）点亮后，机器契约新增：

**(a) node 级 state 枚举追加 `pending`**：`overlay_nodes[].state` 与 `current_node.state` 取值集扩为
`"done" | "active" | "skipped" | "failed" | "pending"`。`pending` 表示该 `cmd:` 节点**在观察派生（status/watch）下未被求值**——status/watch 不执行命令。无 `cmd:` 节点时不会出现 `pending`。

**(b) `flow show --resolved` node 字段新增 `cmd_timeout_seconds`**：

| 字段 | 类型 | 说明 |
|---|---|---|
| `flow.subflows[].nodes[].cmd_timeout_seconds` | integer ≥ 1 \| null | 节点级 cmd 超时秒数；缺省 null（回退项目级 `flow.cmd_timeout_seconds` / 内置 60s）。`< 1` 或非整数 → `FLOW_SCHEMA_INVALID` |

**(c) `next --format json` 的 cmd 结果字段**（success envelope `data` 顶层；**仅本次 next 执行了 cmd 时出现，否则整组省略**）：

| 字段 | 类型 | 说明 |
|---|---|---|
| `cmd_node_id` | string | 被求值的 cmd 节点 id（即使 done 后 current 已续推，仍归属被求值节点）|
| `cmd_predicate_field` | string | `"done_when"` \| `"fail_when"` |
| `cmd_exit_code` | number \| null | 命令退出码；超时为 null |
| `cmd_timed_out` | boolean | 是否超时 |
| `cmd_satisfied` | boolean | 该 cmd 谓词是否满足（exit 0）；**非节点最终完成态**（看 `current_node.state`）|

出现条件矩阵：

| 触发 | `cmd_predicate_field` | `cmd_exit_code` | `cmd_timed_out` | `cmd_satisfied` | 结果 |
|---|---|---|---|---|---|
| done_when:cmd exit 0 | done_when | 0 | false | true | 节点 done、本次续推 |
| done_when:cmd 非 0 | done_when | N | false | false | active |
| done_when:cmd 超时 | done_when | null | true | false | active |
| fail_when:cmd exit 0 | fail_when | 0 | false | true | failed |
| fail_when:cmd 非 0/超时（未命中） | fail_when | N/null | false/true | false | 继续评该节点（非 cmd 的）done_when |
| 本次未执行 cmd | — | — | — | — | 字段整组省略 |

**(d) 执行输出隔离 / 容量边界**：`next` 执行 cmd 时 child stdout/stderr **必须捕获、绝不写父进程 stdout**（保 `next --format json` 单条合法 envelope）；
持续 drain 防阻塞、每路尾部 ≤64KiB 截断；**命令输出不进 envelope**。

**(e) 每次 next cmd budget = 1**：单次 `next` 至多执行 1 个 cmd；续推后若新 current 又是 cmd 节点，输出为 `current_node`（`state: "pending"`）但不执行第二个。

**(f) builtin gate 的 `cmd_gate` 字段（S30）**：S30 把 cmd: 放开到 launched `verify`/`deploy`/`smoke` gate。因 `current_node` **仅承载 overlay-add 节点**
（§3.6 收紧约束不变），builtin gate 的 observe-pending 另由 **`cmd_gate`** 字段承载：

| 字段 | 类型 | 说明 |
|---|---|---|
| `cmd_gate.node_id` | string | `"verify"` \| `"deploy"` \| `"smoke"` |
| `cmd_gate.field` | string | `"done_when"` \| `"fail_when"` |
| `cmd_gate.command` | string | cmd: 之后的命令串（已 trim） |
| `cmd_gate.timeout_seconds` | integer ≥ 1 | 生效超时（节点级 > 项目级 > 60s） |

- **出现条件**：当前前沿是 verify/deploy/smoke 且其 cmd 字段仍 pending（节点态 `pending`）时输出——含三路径：① `status`/`watch` 恒不求值；② `next` 中该 cmd 非 0/超时/未命中；③ `next` 中**因 `budget=1` 已被前序 cmd 耗尽而未求值**、停在该 cmd gate。**仅 cmd gate（overlay modify）时出现，否则整字段省略 → golden 零漂移**。
- **挂载位置（与 `loop_state` §3.9 同构）**：有 `modules[]` → **`modules[].cmd_gate`**（**与 `active_change` 平级**，**不**挂在 `active_change` 下——`next` 的 module item 里 `active_change` 是**字符串**而非对象，见 §3.7）；legacy 无 `modules[]` → 回退**顶层 `cmd_gate`**；`next` base data 同步挂 `next.modules[].cmd_gate`。消费方先读 `modules[].*`、缺则读顶层。
- builtin gate 由 **`cmd_gate` + `proposal_step`（停门前）**共同表达；`current_node` 维持只给 overlay-add。

**(g) `cmd_node_id` 支持 builtin 节点 id（S30）**：§3.8(c) 的 cmd 结果字段（`cmd_node_id`/`cmd_predicate_field`/`cmd_exit_code`/`cmd_timed_out`/`cmd_satisfied`）
按「被求值的 cmd 节点 id」定义，**天然支持 builtin gate id**（`cmd_node_id: "verify"|"deploy"|"smoke"`），`next` 求值 builtin gate cmd 时复用、无需新增字段。

**(h) next 瞬态 `proposal_step` 与 status 有意不一致（S30，落契约）**：cmd gate 下 `next` 据 cmd 求值合成本次 envelope 的 `proposal_step`：
`done_when:cmd` exit 0 → 显示**推进过门**（按部署决策落 `verify-passed` / `ready-to-deploy`）；`fail_when:cmd` exit 0 → 显示 `verify-failed`/`smoke-failed`。
但 **`next` 不写 marker** → **下一次 `status`/`watch` 回到停门前**（如 `ready-to-verify`）。这是**有意的 next/status 不一致**：`next` envelope 门后态 = 「本次响应据 cmd 求值合成」；`status`/`watch` 反映「持久化前沿（停门前）」。消费方**不得**把 `next` 的瞬态 `proposal_step` 当持久状态缓存。

### 3.9 loop_state 派生字段（M2 切片 2）

implement（code/verify）子流程的 resolved loop 定义满足 `max_iters > 1`（builtin launched 默认 `max_iters:30`，或经 overlay `set-loop`）时，机器契约可输出 `loop_state`；是否真正挂出由下方激活判据决定。

**激活判据（contract-self-description，主动破例收紧）**：`loop_state` 挂出 **iff** `code_required ∧ spec_complete ∧ slices_planned ∧ slices_approved`（与 facts 同一份计算，见 §3.3「facts 权威事实块」；`slices_approved` 的权威事实 = `SLICES_APPROVED` marker 在场）；否则省略字段。四条缺一即不挂出：

- `ready-to-implement`（切片已规划、待 slice-exit 批准）的合法驻留态**不挂**；
- docs-only / no-code 提案（`code_required=false`）**永不挂**，不因 launched flow 含 loop 定义而挂出；
- spec 阶段（`writing` 至 `merge-generated` / `spec-complete-required` / `test-id-required`）不挂。

**主动破例声明**：本判据破坏既有「launched 下 `loop_state` 常驻输出」不变量（本节旧口径「launched 模块下常驻输出」、`spec/flow-spec.md` §6/§12.2、S27「常驻输出」措辞——各处同步修订）。收紧后 spec 阶段 / 切片未规划 / 切片待批准时不再输出 `loop_state`；launched 活跃提案 golden 系列（用例 5/6/8/9）重拍。**`slice_state` 常驻口径（§3.10(2)）不变**，两者激活判据分别写明、不得互相推导。

**`modules[].loop_state`**（object \| 省略；**仅按上方激活判据挂出时输出**）：

| 字段 | 类型 | 说明 |
|------|------|------|
| `loop_state.subflow_id` | string | 激活 loop 的 subflow id（如 `"implement"`）|
| `loop_state.until` | string | 收敛谓词，**闭合枚举 `"tests_green" \| "code_slices_green"`**（builtin launched 默认 `"code_slices_green"`；schema 锁定双值，消费方遇未知值走保守分支）|
| `loop_state.max_iters` | number | resolved loop 的迭代上限（整数 ≥ 1；> 1 才会出现本对象）|
| `loop_state.iteration` | number | 已完成的 verify 轮次（= `LOOP_ITERS` 按当前 module 过滤后的行数）|
| `loop_state.converged` | boolean | **按 resolved `until` 求值**（两分支，无无条件公式）：`tests_green` → 末轮测试绿（账本末行 `result == "pass"`）；`code_slices_green` → `section_complete:code ∧ tests_green`（`[code]` 全勾 且 末轮绿；空 `[code]` 退化为纯 `tests_green`）。派生细节见 `spec/flow-spec.md` §6/§12.2/§12.4 |
| `loop_state.escalated` | boolean | `iteration >= max_iters && !converged`（达上限仍未绿）|
| `loop_state.activated_at` | string \| **省略** | implement loop 激活时刻（ISO 8601，审计用），读自结构化 `SLICES_APPROVED` marker 的 `approved_at`；旧格式空 marker → **省略该字段**（兼容） |
| `loop_state.exhausted_skippable` | boolean \| **省略** | 达上限退出 gate 是否可被 `next --auto` 放行 = resolved loop 的 `exhausted_gate.skippable`。**仅当 overlay `set-loop` 显式写了 `exhausted_gate` 时输出**；未写则**省略**，消费方按 `false` 处理 |

- **`exhausted_skippable`（S29）省略规则（保真零漂移）**：**只有** overlay `set-loop` 显式写了 `set.exhausted_gate`（如 `{skippable:true}`）时，
  才把 `exhausted_skippable` 加入 `loop_state`；**未写 `exhausted_gate` → 字段省略**（不输出 `exhausted_skippable:false`）。
  这样**既有 S27 激活-loop（仅 `max_iters>1`、无 `exhausted_gate`）的 `loop_state` JSON 不新增此字段**。
  它只在 `escalated == true` 时影响 `--auto` 放行（见 §11.1），其余态仅为声明。builtin / 未激活 loop → 整个 `loop_state` 省略。
  **零漂移口径（S29 字段自身）**：未写任何 S29 字段（`exhausted_gate` / `coverage_threshold`）的项目，`status`/`next`/`watch`/`flow show` 输出不因 S29 新增任何字段。

**`SLICES_APPROVED` 结构化 marker（修订 §3.10(1.1) 的「内容可为空」约定）**：消费 slice-exit 时原子写入一次，JSON 单行：`{"schema":"openlogos/slices-approved@1","approved_at":"<ISO 8601>"}`；已存在不重写（重复 `next --auto` 不刷新）；兼容读旧空文件（视为已批准、无时间戳，`activated_at` 省略）。同一磁盘状态永远派生同一 JSON，不破坏 A 被动派生确定性。

**挂载位置（与 §3.6 overlay 字段同构）**：
- 有 `modules[]` 的项目 → `modules[].loop_state`（按模块）；
- legacy 无 `modules[]` → 回退**顶层** `loop_state`；消费方先读 `modules[].*`、缺则读顶层；
- `openlogos next --format json` 的 base data **同步挂 `next.modules[].loop_state`**（顶层仅 legacy fallback）；
- `openlogos watch` 的 data 与 status 同构，**继承同一挂载与省略规则**（见 §10.5）。

**省略规则（可测）**：`loop_state` **仅当** resolved 目标 subflow `loop.max_iters > 1` **且满足上方四合取激活判据**时输出，
否则**省略字段**。据此 builtin（`max_iters:1`）、未激活的项目、以及 **initial 多模块**（不支持、不激活）→ `loop_state`
一律省略；无活跃提案项目输出逐字节不变。

**与 `proposal_step` 的关系（JSON 兼容）**：`loop-exhausted` **不是新的 `proposal_step` 枚举值**——§3.3 的 `proposal_step`
集合保持不变（launched loop 未收敛时仍为 `ready-to-verify` / `verify-failed` 等既有值）。"是否达上限"**只由 `loop_state.escalated`
\+ `next --auto` 的 gate 字段表达**（见 §11.1），实现不得为表达本 gate 而新增 `proposal_step`。

**出环判定（消费方须知）**：loop 激活且 `converged == false` 时，implement 视为**未完成**——`current_phase`（initial）/
`proposal_step`（launched）**不得**前进到后续 subflow（deliver/deploy/launch），即便 verify 节点的 `done_when`
（如 initial 的 `file:acceptance-report.md`，FAIL 也会写报告）已满足。

---

## 3.10 change-flow-redesign 契约增量（proposal_step / slice_state / next_node.slice / plan 门）

本节定义 change-flow-redesign 对既有契约的增量；显式修订 §3.3（proposal_step 枚举）、§3.9（loop_state）、§9（flow show）相关字段与 `openlogos next` 的 `next_node`。

### (1) `proposal_step` 枚举新增 `ready-to-delta`（修订 §3.3）

`§3.3` 的 `modules[].active_change.proposal_step` 闭合枚举**新增取值 `"ready-to-delta"`**，置于 `"writing"` 与 `"delta-writing"` 之间。完整集合为：
`"writing"` | `"ready-to-delta"` | `"delta-writing"` | `"ready-to-merge"` | `"merge-generated"` | `"coding"` | `"ready-to-verify"` | `"verify-passed"` | `"verify-failed"` | `"ready-to-deploy"` | `"deploy-done"` | `"ready-to-smoke"` | `"smoke-passed"` | `"smoke-failed"`（`"implementing"` / `"in-progress"` 仍为旧版本兼容值）。

- 语义：`proposal.md` 与 `tasks.md` 均已脱模板、但尚未产出任何 delta 且不存在 `PLAN_APPROVED` marker 时的驻留态，对应 launched `plan` 出口「批准方案」门。
- `proposal_step_label`（本地化）：`zh` = `"方案待批准"`。
- 说明：本提案为开发态、主动扩展该闭合枚举（破"枚举不新增"不变量），消费方（含 RunLogos）须同步识别新值。

### (1.1) `proposal_step` 枚举再新增 `ready-to-implement`（修订 §3.3）

`§3.3` 的 `modules[].active_change.proposal_step` 闭合枚举**再新增取值 `"ready-to-implement"`**（split-slice-planner-stage），置于 `"merge-generated"` 与 `"coding"` 之间。叠加 (1) 后的完整集合为：
`"writing"` | `"ready-to-delta"` | `"delta-writing"` | `"ready-to-merge"` | `"merge-generated"` | `"ready-to-implement"` | `"coding"` | `"ready-to-verify"` | `"verify-passed"` | `"verify-failed"` | `"ready-to-deploy"` | `"deploy-done"` | `"ready-to-smoke"` | `"smoke-passed"` | `"smoke-failed"`（`"implementing"` / `"in-progress"` 仍为旧版本兼容值）。

- 语义：`SPEC_MERGED` 存在、提案 `code_required`、`[code]` section 尚未由 slice-planner 写定（仍为模板/空、未全部勾选）且 `SLICES_APPROVED` marker 不存在时的驻留态，对应 launched `slice` 出口「切片待批准」门（`gate_id=slice-exit`、`skippable:true`）。`[code]` 切片由 merge 后的 `slice` 子流程（slice-planner）对已合并规格 + 真实测试 ID 撰写。
- `proposal_step_label`（本地化）：`zh` = `"切片待批准"`。
- **gate / current 映射**：`STEP_TO_GATE_SUBFLOW` 增 `ready-to-implement → slice` 出口门（`gate_id=slice-exit`、`skippable:true`）；`STEP_TO_CURRENT_BUILTIN` 增 `ready-to-implement → plan-slices` 节点。`next --auto` 的 `gate_id` / `skippable` 映射见 §11。
- **`slice-exit` `--auto` 放行 = 消费 gate**（对齐 (5) plan 门写法）：`next --auto` 在 `ready-to-implement` 自动放行 `slice-exit` 时，必须：
  1. 向活跃提案目录 `GATE_AUTO_PASSED` 追加一行 `{gate_id:"slice-exit", proposal_step:"ready-to-implement", timestamp}`；
  2. 写入 `SLICES_APPROVED` marker（活跃提案目录下，内容可为空、存在性为准；类比 `plan-exit` 写 `PLAN_APPROVED`）。
  写入后**同次响应重新派生**为 `coding` / `code` 前沿，`proposal_step == "coding"`、`next_node.id == "code"`。
- **`slice-exit` 顶层 gate 字段的出现条件（fix-post-merge-slice-planner-auto-skip）**：`proposal_step=="ready-to-implement"` 时，顶层 `gate_id:"slice-exit"` / `gate_auto_passed:true` 只允许在 `tasks_code_filled==true` 后出现。若 `[code]` 仍为模板、空 section 或占位项，`next --auto --format json` 必须保持前沿为 `plan-slices`，输出形态应满足：`modules[].proposal_step == "ready-to-implement"`；`modules[].next_node.id == "plan-slices"`；`modules[].next_node.gate_id` 省略；`gate_auto_passed` 为 `false` 或省略；`gate_id` 为 `null` 或省略，绝不得为 `"slice-exit"`；不写入 `SLICES_APPROVED`，不追加 `GATE_AUTO_PASSED{gate_id:"slice-exit"}`，不返回 `next_node.id=="code"`。`[code]` 已脱模板且 `SLICES_APPROVED` 不存在时，既有语义保持不变：默认 `next` 输出 `next_node.id=="plan-slices"` 且 `next_node.gate_id=="slice-exit"`；`next --auto` 消费该门，写入 `SLICES_APPROVED`，并在同次响应重新派生为 `coding` / `next_node.id=="code"`。
- **`SLICES_APPROVED` marker**：表示 slice 出口 gate 已被消费；存在后即使 `[code]` 尚未勾选，也派生为 `coding` / `code` 前沿。`GATE_AUTO_PASSED` 仍只表示审计轨迹。
- **幂等边界**：同一提案已存在 `SLICES_APPROVED` 时，`proposal_step` 不再是 `ready-to-implement`，重复 `next --auto` 不得再次追加 `gate_id:"slice-exit"` 审计行。
- 说明：本提案为开发态、主动扩展该闭合枚举（破"枚举不新增"不变量），消费方（含 RunLogos）须同步识别新值。

### (2) 新增 `slice_state`（代码切片循环；修订 §3.9 同构挂载）

切片循环激活（`implement` resolved `loop.until == code_slices_green` 且 `max_iters > 1`；builtin launched 默认满足）时，机器契约新增 `slice_state`。挂载与 `loop_state` 同构：有 `modules[]` → `modules[].slice_state`，legacy 无 `modules[]` → 顶层 `slice_state`；`openlogos next` 同步挂 `next.modules[].slice_state`；`watch.data` 继承。`status` / `watch` / `next` 携带，`flow show` 不带。

| 字段 | 类型 | 说明 |
|---|---|---|
| `slice_state.total` | number | `[code]` 切片总数 |
| `slice_state.done` | number | 已勾选切片数（= `section_complete:code` 的已完成计数）|
| `slice_state.current` | string \| 省略 | 当前待实现切片（第一个未勾 `[code]` 行标题）；全部完成时省略 |
| `slice_state.remaining` | number | `total - done` |

**省略规则（保 golden）**：`slice_state` **仅切片循环激活时输出**，否则整字段省略（不物化 `null`）。空 `[code]`（`total==0`）下 `code_slices_green` 退化为 `tests_green`，此时 `slice_state` 仍可输出 `{total:0, done:0, remaining:0}`（无 `current`）供展示，loop 收敛按 `tests_green` 判。**因 builtin launched `implement` 默认激活，launched 模块下 `slice_state` 常驻输出——该常驻口径经 contract-self-description 明示维持不变**；`loop_state` 则不再常驻，按 §3.9 的四合取激活判据挂出（contract-self-description 主动破例，两者激活判据分别写明）；initial 多模块不支持、省略。`slice_state` 是切片规划进度的展示面、不触发 driver loop 分支。

### (3) `LOOP_ITERS` 账本新增可选 `slice` 字段（修订 §3.9 计数来源）

切片循环激活时，`openlogos verify` 追加的 `LOOP_ITERS` 账本行可带可选 `slice` 字段：
`{ "iter": 5, "node": "verify", "result": "pass", "slice": "切片3：API 编排", "module": "core", "timestamp": "…" }`。
`iteration` / `converged` 计数语义不变（`slice` 仅承载每片尝试历史，非权威完成依据——完成以 `[code]` 勾选为准）。未激活时省略 `slice`，账本逐字节兼容既有。

### (4) `next_node` 在切片循环下带 `slice` 子提示

`openlogos next` 的 `next_node`（见 next base data 节）在切片循环未收敛、未达上限时（`next_node` 按 R7 指向 `code` 工作节点），新增可选子字段 `next_node.slice`（string，= `slice_state.current`），供宿主注入"只做这一片"的上下文。非切片循环 / 收敛 / 达上限时省略。

### (5) plan 门与 deliver 门的 `--auto` 契约（修订 §11 auto gate）

- **`plan-exit`（修订）**：`ready-to-delta` 下 `next --auto` 自动放行该可跳门时，必须向活跃提案目录 `GATE_AUTO_PASSED` JSONL 追加一行 `{gate_id:"plan-exit", proposal_step:"ready-to-delta", timestamp}`，并写入 `PLAN_APPROVED` marker。写入后同次响应重新派生为 `delta-writing` / `write-delta` 前沿，`next_node.id == "write-delta"`。
- **`PLAN_APPROVED` marker**：活跃提案目录下的持久化 marker（`logos/changes/<slug>/PLAN_APPROVED`，内容可为空，存在性为准）。它表示 plan 出口 gate 已被消费；`GATE_AUTO_PASSED` 仍只表示审计轨迹。
- **幂等边界**：同一提案已存在 `PLAN_APPROVED` 时，`proposal_step` 不再是 `ready-to-delta`，重复 `next --auto` 不得再次追加 `gate_id:"plan-exit"` 审计行。
- **`deliver-entry`（不变）**：该门 `skippable:true`。`ready-to-deploy` 下 `next --auto` 自动放行，输出 `gate_id="deliver-entry"`、`skippable:true`、`gate_auto_passed:true`，并追加 `GATE_AUTO_PASSED` 审计行。
- **授权语义（钉死）**：部署放行依据 = **本次 `next --auto` 响应输出 `gate_auto_passed === true`**（live 决策）；`GATE_AUTO_PASSED` 为 append-only 审计轨迹，**历史审计行不构成对后续部署或 plan gate 的授权**，默认 `next`（无 `--auto`）一律忽略之（与 S24 一致）。plan gate 状态推进只认 `PLAN_APPROVED` 或实际 delta 产出。
- `ready-to-merge`（`spec` 出口）保持 `skippable:true`（语义不变，仅 gate 归属子流程由 `propose` 改为 `spec`）。

---

## 3.11 `code_required` 契约字段（expose-code-required-field）

把已在 flow 派生中使用的内部谓词 `code_required`（驱动 `when: code_required` 子流程跳过、`plan-slices` 判定等，见 §3.10 与场景 S32/S24/S31）暴露为**显式契约字段**，作为「是否需要代码实现」的**单一事实源**，供外部消费方（如 RunLogos 驱动）直接读取，替代自行用关键词正则重判。

### (1) 字段定义（修订 §3.3）
- 路径：`modules[].active_change.code_required`
- 类型：`boolean`
- 取值：等于内部谓词 `isCodeRequiredForProposal`（`cli/src/lib/proposal-lifecycle.ts`）——`true`＝提案含 `## [code]` 产出需求（有 `[code]` 段 / `[delta]` 新增 `UT-*`/`ST-*`/`SMOKE-*` / proposal 声明代码级）；`false`＝纯文档 / 纯规格提案。

### (2) 出现条件与零漂移边界
- **仅在 `active_change` 非 null 时出现**；无活跃提案时 `active_change==null`，本字段随整个对象一并不出现。
- 因此**无活跃提案的项目其 `next`/`status` JSON 不新增任何字段，既有 golden 不漂移**；有活跃提案的项目 `active_change` 对象新增一个 key，受影响 golden 须同步更新。

### (3) 一致性约束
- `code_required==false` ⟹ `next_node.id` 不为 `"code"`/`"plan-slices"`；`slice` 子流程（`when: code_required`）整段跳过。
- `code_required==true` 且 `[code]` 未脱模板 ⟹ 维持 `proposal_step=="ready-to-implement"`、`next_node.id=="plan-slices"`。
- 本字段只读、纯派生；`next` 不因输出本字段而写任何 marker。

---

## 3.13 launched plan_state 诊断对象

为避免消费方把 `tasks.md` checkbox 执行进度误判为任务规划失败，`status` / `next` / `watch` 在 launched 活跃提案下新增可选诊断对象 `plan_state`。该对象是非破坏性扩展；缺失时旧消费方行为不变，新消费方应优先使用它区分 plan ready、plan gate pending 与任务执行进度。

### 挂载位置

- 有 `modules[]` 的输出：挂载到 `modules[].active_change.plan_state`。
- legacy 单模块或顶层兼容输出：可回退到顶层 `plan_state`。
- `next --format json` 的 module item 与 `status --format json` 保持同构；`watch` 事件中的 `data` 与 `status` 同构。

### Schema

```jsonc
{
  "plan_state": {
    "plan_ready": true,
    "plan_gate_pending": true,
    "plan_approved": false,
    "tasks_template_filled": true,
    "tasks_execution_done": 0,
    "tasks_execution_total": 8,
    "tasks_execution_scope": "delta",
    "diagnostic": "proposal/tasks 已完成，等待 plan-exit 批准；checkbox 表示 delta 执行进度"
  }
}
```

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `plan_ready` | boolean | 是 | proposal/tasks 已脱模板，且无部署决策冲突等 plan 层阻断 |
| `plan_gate_pending` | boolean | 是 | 当前停在 plan 出口门：`proposal_step=="ready-to-delta"` 且 `PLAN_APPROVED` 不存在 |
| `plan_approved` | boolean | 是 | plan gate 已消费：`PLAN_APPROVED` 存在，或当前已离开 `ready-to-delta` |
| `tasks_template_filled` | boolean | 是 | `tasks.md` 已脱模板并含有效 section 结构 |
| `tasks_execution_done` | number | 是 | 当前执行 section 的已勾选任务数；不得用于反推 plan 是否 ready |
| `tasks_execution_total` | number | 是 | 当前执行 section 的任务总数 |
| `tasks_execution_scope` | `"delta"` \| `"deploy"` \| `"code"` \| `"none"` | 是 | 当前统计口径；plan 段通常为 `"delta"` |
| `diagnostic` | string | 否 | 面向 AI driver / UI 的短诊断，说明等待态或阻断原因 |

### 派生规则

- `proposal_step=="writing"`：`plan_ready=false`；`plan_gate_pending=false`；`plan_approved=false`；若 `tasks.md` 尚未脱模板，`tasks_template_filled=false`。
- `proposal_step=="ready-to-delta"`：当 proposal/tasks 已脱模板且无冲突时，必须输出 `plan_ready=true`、`plan_gate_pending=true`、`plan_approved=false`。此时 `tasks_execution_done` 可以为 0；这表示 delta 尚未执行，不表示任务规划失败。
- `proposal_step=="delta-writing"` 或后续态：`plan_gate_pending=false`；`plan_approved=true`。
- `deployment_decision_conflict==true` 或 proposal/tasks 结构冲突：`plan_ready=false`，`diagnostic` 应说明冲突；不得伪装为 plan gate pending。
- `[delta]` section 存在时，`tasks_execution_scope="delta"`，统计 `[delta]` checkbox；无 `[delta]` 且有 `[deploy]` 时统计 `[deploy]`；无可统计 section 时为 `"none"` 且 done/total 均为 0。

### 消费方契约

- UI / driver 不得再通过 `tasks_execution_done / tasks_execution_total` 比值判断 plan 是否失败。
- `plan_ready=true && plan_gate_pending=true` 应展示为“方案已完成，等待 plan gate 批准或 auto 消费”。
- `next --auto` 若消费 `plan-exit` 并返回 `gate_auto_passed=true` 与 `next_node.id=="write-delta"`，消费方必须继续派发 `write-delta`。
- 历史 `GATE_AUTO_PASSED` 仍只是审计；`plan_approved` 的状态源为 `PLAN_APPROVED` 或实际离开 `ready-to-delta` 的派生事实。

---

## 3.14 `capabilities` 段（UI 前置能力门载体，status / next）

为把 UI-first 的**前置能力门**（capability gate）表达为机器可读契约，`openlogos status` / `next` 的 `--format json`
输出在 `data` 顶层**新增可选对象 `capabilities`**。它承载「当前会话是否具备渲染 UI 原型的能力」，
供 openlogos 侧在 `plan-exit` **之前**决定进入「渲染确认模式」还是「降级模式」。

### (1) 输入通道：`logos/.session-capabilities.json`

`status` / `next` 是 openlogos 的**输出**；能力信号的**输入**由持久化文件通道提供：

- **runlogos 在会话建立时写** `logos/.session-capabilities.json`，例：

  ```json
  { "ui_prototype_render": true }
  ```

- **`openlogos-phase` 钩子（SessionStart 上下文）与 `status` / `next`（JSON）读该文件**，据以生成上下文
  `capabilities` 段与 JSON `capabilities` 字段。
- **文件缺失 = 能力缺失（降级模式）**：文件不存在、无法解析、或缺 `ui_prototype_render` 键时，
  `capabilities.ui_prototype_render` 一律派生为 `false`（安全默认降级，不 claim UI 确认）。
- 该文件是 **runlogos 私有会话态**，位于 `logos/` 下（gitignore），**非方法论产物**，openlogos 侧只读不写。

由此闭环：**runlogos 写文件 → openlogos 读并 surface → 流程在 plan-exit 前决定模式**。

### (2) `capabilities` 段 Schema（status / next 的 `data` 顶层）

```jsonc
{
  // ... 既有 status / next data 字段 ...
  "capabilities": {
    "ui_prototype_render": true    // 当前会话是否具备渲染 UI 原型的能力（缺失=false，降级）
  }
}
```

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `capabilities` | object \| 省略 | 否 | 会话能力声明；见「出现与省略规则」。挂载于 `status` / `next` 的 `data` 顶层 |
| `capabilities.ui_prototype_render` | boolean | 是（`capabilities` 出现时）| 当前会话是否能渲染 UI 原型：由 `logos/.session-capabilities.json` 的 `ui_prototype_render` 派生；文件缺失 / 不可解析 / 缺键 → `false`（降级） |

### (3) 出现与省略规则（零漂移边界）

- `capabilities` **仅当** `logos/.session-capabilities.json` 存在**且**可解析出至少一个已知能力键时输出；
  文件缺失 / 不可解析 → **整个 `capabilities` 段省略**（不输出 `{"ui_prototype_render": false}`）。
- 由此**未提供 capability 文件的项目**（现有绝大多数项目、纯 CLI / API / Skills 项目）——其
  `status` / `next` JSON **逐字节不变**，既有 golden 不漂移。
- 消费方语义：**`capabilities` 段省略 == 能力缺失（降级）**；`capabilities.ui_prototype_render:false` 显式声明降级；
  二者对下游模式选择等价。
- `watch` 的 `data` 与 `status` 同构：若实现将 `capabilities` 纳入 `watch` 流，须遵循同一出现 / 省略规则；
  本切片契约以 `status` / `next` 为准。

### (4) 消费契约：capability 仅用于 plan-exit *之前* 的模式选择（红线，F4 R7）

- **模式选择（plan-exit 之前）** 才读 `capabilities`：
  - `capabilities.ui_prototype_render == true`（会话就绪）→ **渲染确认模式**：面板渲染原型，批准即构成 UI 视觉确认，
    要求写入绑定 `pages` / `hashes` 的 `PLAN_APPROVED` provenance。
  - `capabilities` 缺失 / `ui_prototype_render == false`（旧面板 / openlogos-CLI-only）→ **降级模式**：
    不 claim「UI/UX 确认已前移」，给 advisory 提示、不阻断。
- **这是 `logos/.session-capabilities.json` 与本 `capabilities` 段的唯一合法用途**——只用于 plan-exit **之前**选择交互模式。

- **强制语义（plan-exit *之后*：merge / 落盘 / 落盘后复核）绝不读会话 capability**，一律以持久化
  `PLAN_APPROVED` provenance 为准：
  - `PLAN_APPROVED` 含 UI provenance（`ui_prototype_rendered:true` + `pages` + `hashes`，即该批准曾走渲染确认路径）
    ⇒ 所有 merge / 落盘 / 落盘后复核入口**永久 fail closed**：`hashes` 必须存在且逐文件重算匹配；
    缺失 / 损坏 / 失配一律拒绝。**当前会话 `capabilities` 段缺失 / `.session-capabilities.json` 被清理一律不得降级**——
    「曾渲染确认」的证据已固化在批准记录里，易失会话态无权推翻它。
  - 仅当批准记录明确为 legacy/degraded、或旧空 marker 且无任何「曾渲染确认」证据时，才走 F3 向后兼容 advisory 放行。
- **反例（明令禁止）**：不得以「消费 merge 时 `capabilities` 段缺失」为由，对已含 UI provenance 的 `PLAN_APPROVED`
  放行漂移原型——这构成跨会话降级绕过（渲染会话写 `hashes` → 原型被改 → 新 CLI-only 会话 merge 放行「确认 vX、实现 vY」）。

### (5) JSON 字段示例

**会话就绪（runlogos 写入 `{"ui_prototype_render": true}`）** — `openlogos status --format json` 片段：

```json
{
  "command": "status",
  "version": "0.5.9",
  "timestamp": "2026-07-10T12:00:00.000Z",
  "data": {
    "capabilities": { "ui_prototype_render": true },
    "current_phase": null,
    "suggestion": "...",
    "all_done": false,
    "lifecycle": "launched"
  }
}
```

**能力缺失（无 `logos/.session-capabilities.json`）** — `capabilities` 段**省略**，输出与既有 golden 逐字节一致：

```json
{
  "command": "next",
  "version": "0.5.9",
  "timestamp": "2026-07-10T12:00:00.000Z",
  "data": {
    "current_phase": null,
    "suggestion": "...",
    "lifecycle": "launched"
  }
}
```

### (6) [code] 触点（本 delta 只定契约）

- **改源模板**：`plugin/bin/openlogos-phase`（Claude）+ `plugin-codex/session-start.sh`（Codex 入口）读
  `logos/.session-capabilities.json`，在注入上下文块追加 `capabilities` 段；`.claude/openlogos/bin/openlogos-phase`
  为 sync 部署副本、**不直接改**。
- **改 JSON 输出**：`cli/src/commands/status.ts` / `cli/src/commands/next.ts` 读该文件、按本节规则派生并挂 `data.capabilities`。
- **上下文 `capabilities` 段与 JSON `capabilities` 字段必须一致 surface**（同一 `.session-capabilities.json` 派生源），
  跨仓端到端 smoke 断言两入口一致（见提案 F2 R7）。

---

## 4. `openlogos deploy-done --format json`

### 4.1 用法

```bash
openlogos deploy-done
openlogos deploy-done --env staging
openlogos deploy-done --format json
```

### 4.2 JSON Schema（data 部分）

```jsonc
{
  "slug": "add-feature",
  "environment": "staging",
  "marker_path": "logos/changes/add-feature/DEPLOY_DONE",
  "deployment_report_path": "logos/resources/verify/deployment-report.md",
  "deploy_tasks_checked": 3,
  "deploy_tasks_total": 3,
  "cleared_smoke_markers": ["SMOKE_PASS", "SMOKE_FAIL"],
  "next_step": "ready-to-smoke"
}
```

### 4.3 字段说明

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `slug` | string | 是 | 当前活跃提案 slug |
| `environment` | string \| null | 是 | `--env` 指定的部署环境标签；未指定时为 null |
| `marker_path` | string | 是 | 写入的 `DEPLOY_DONE` marker 路径 |
| `deployment_report_path` | string | 是 | 部署报告路径 |
| `deploy_tasks_checked` | number | 是 | `deploy-done` 后 `[deploy]` section 已勾选任务数 |
| `deploy_tasks_total` | number | 是 | `[deploy]` section 任务总数 |
| `cleared_smoke_markers` | string[] | 是 | 本次清理的旧 smoke marker 名称 |
| `next_step` | string | 是 | 下一步状态：`"ready-to-smoke"` 或 `"deploy-done"` |

### 4.4 错误语义

`deploy-done --format json` 的错误仍使用通用错误 envelope，错误码建议包括：

- `PROJECT_NOT_INITIALIZED`
- `NO_ACTIVE_CHANGE`
- `CHANGE_NOT_FOUND`
- `VERIFY_NOT_PASSED`
- `DEPLOYMENT_DECISION_CONFLICT`
- `DEPLOYMENT_NOT_REQUIRED`
- `DEPLOY_TASKS_MISSING`
- `DEPLOYMENT_REPORT_MISSING`

任何错误分支都不得写入 `DEPLOY_DONE`，不得勾选 `[deploy]` 任务，也不得清理 smoke marker。

---

## 4. `openlogos verify --format json`

### 4.1 用法

```bash
openlogos verify                # 人类可读格式
openlogos verify --format json  # JSON 格式
```

### 4.2 JSON Schema（data 部分）

```jsonc
{
  "summary": {
    "defined_count": 10,          // 定义的测试用例总数（不含 [manual] 用例）
    "ut_count": 6,                // 单元测试用例数
    "st_count": 4,                // 场景测试用例数
    "manual_count": 2,            // 标记为 [manual] 的用例数（已从 defined_count 中排除）
    "executed_count": 10,         // 已执行的测试用例数
    "passed_count": 8,            // 通过数
    "failed_count": 1,            // 失败数
    "skipped_count": 1,           // 跳过数
    "uncovered_count": 0,         // 未覆盖数
    "coverage_pct": 100,          // 覆盖率百分比（整数）
    "pass_rate_pct": 80           // 通过率百分比（整数）
  },
  "gate": {
    "result": "FAIL",             // "PASS" | "FAIL"
    "reason": "failed_cases"      // 失败原因分类，见下表
  },
  "failed_cases": [
    {
      "id": "UT-S01-03",
      "error": "Expected 200, got 500"
    }
  ],
  "uncovered_cases": ["ST-S02-01"],
  "skipped_cases": ["UT-S01-05"],
  "checklist": {
    "total": 5,
    "checked": 5,
    "unchecked_items": []         // 未确认的覆盖度校验项
  },
  "ac_trace": {
    "total": 4,
    "passed": 3,
    "failed_criteria": [
      {
        "ac_id": "S01-AC-02",
        "description": "异常处理",
        "linked_case_ids": ["ST-S01-02"],
        "status": "FAIL"
      }
    ]
  },
  "pre_run": {
    "mode": "two_phase",          // "none" | "pre_run_command" | "two_phase"
    "commands": [
      {
        "stage": "regression",    // "pre_run" | "regression" | "incremental"
        "command": "npm test",
        "status": "pass",         // "pass" | "fail" | "skipped"
        "exit_code": 0,
        "duration_ms": 1200
      },
      {
        "stage": "incremental",
        "command": "npm run test:changed",
        "status": "pass",
        "exit_code": 0,
        "duration_ms": 600
      }
    ],
    "result_paths": {
      "final": "logos/resources/verify/test-results.jsonl",
      "regression": "logos/resources/verify/test-results.regression.jsonl",
      "incremental": "logos/resources/verify/test-results.incremental.jsonl"
    },
    "merge_strategy": "last-write-wins",
    "diagnostics": [],
    "suggestions": []
  },
  "sandbox": {
    "mode": "auto",               // "off" | "auto" | "always"
    "root": "/private/tmp",
    "isolated": true,
    "workspace_write_denied": true,
    "status": "pass",             // "pass" | "warn" | "fail" | "skipped"
    "diagnostics": [],
    "suggestions": []
  },
  "report_path": "logos/resources/verify/acceptance-report.md"
}
```

### 4.3 字段说明

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `summary.defined_count` | number | 是 | 规格中定义的测试用例总数 |
| `summary.ut_count` | number | 是 | 其中的 UT 数量 |
| `summary.st_count` | number | 是 | 其中的 ST 数量 |
| `summary.executed_count` | number | 是 | 实际执行的用例数 |
| `summary.passed_count` | number | 是 | 通过的用例数 |
| `summary.failed_count` | number | 是 | 失败的用例数 |
| `summary.skipped_count` | number | 是 | 跳过的用例数 |
| `summary.uncovered_count` | number | 是 | 未覆盖的用例数 |
| `summary.coverage_pct` | number | 是 | 覆盖率（0-100 整数） |
| `summary.pass_rate_pct` | number | 是 | 通过率（0-100 整数） |
| `gate.result` | string | 是 | 门禁结果：`"PASS"` 或 `"FAIL"` |
| `gate.reason` | string \| null | 是 | FAIL 时的原因分类，PASS 时为 null |
| `failed_cases` | array | 是 | 失败的测试用例列表 |
| `uncovered_cases` | string[] | 是 | 未覆盖的用例 ID 列表 |
| `skipped_cases` | string[] | 是 | 跳过的用例 ID 列表 |
| `checklist.total` | number | 是 | 覆盖度校验项总数 |
| `checklist.checked` | number | 是 | 已确认的项数 |
| `checklist.unchecked_items` | array | 是 | 未确认项列表（含 text 和 file） |
| `ac_trace.total` | number | 是 | 验收条件总数 |
| `ac_trace.passed` | number | 是 | 通过的验收条件数 |
| `ac_trace.failed_criteria` | array | 是 | 未通过的验收条件列表 |
| `pre_run.mode` | string | 是 | verify 预跑模式：`"none"`、`"pre_run_command"` 或 `"two_phase"` |
| `pre_run.commands` | array | 是 | 实际执行或跳过的命令阶段 |
| `pre_run.commands[].stage` | string | 是 | `pre_run`、`regression` 或 `incremental` |
| `pre_run.commands[].command` | string | 是 | 实际执行的命令文本 |
| `pre_run.commands[].status` | string | 是 | `pass`、`fail` 或 `skipped` |
| `pre_run.commands[].exit_code` | number | 否 | 命令退出码 |
| `pre_run.commands[].duration_ms` | number | 否 | 命令执行时长 |
| `pre_run.result_paths.final` | string | 是 | 最终验收读取的 JSONL 路径 |
| `pre_run.result_paths.regression` | string \| null | 否 | 回归阶段结果路径 |
| `pre_run.result_paths.incremental` | string \| null | 否 | 增量阶段结果路径 |
| `pre_run.merge_strategy` | string \| null | 否 | 两阶段合并策略，当前为 `last-write-wins` |
| `pre_run.diagnostics` | string[] | 是 | 可展示给用户的问题诊断 |
| `pre_run.suggestions` | string[] | 是 | 可展示给用户的修复建议 |
| `sandbox.mode` | string | 是 | verify 沙箱模式：`"off"`、`"auto"` 或 `"always"` |
| `sandbox.root` | string | 是 | 沙箱根目录 |
| `sandbox.isolated` | boolean | 是 | 本次执行是否实际隔离 |
| `sandbox.workspace_write_denied` | boolean | 是 | 是否拒绝写入仓库工作区 |
| `sandbox.status` | string | 是 | 沙箱执行结果 |
| `sandbox.diagnostics` | string[] | 是 | 沙箱诊断信息（问题诊断） |
| `sandbox.suggestions` | string[] | 是 | 沙箱修复建议 |
| `sandbox.infos` | string[] | 否 | 信息级说明通道（additive、向后兼容）：承载不影响 `sandbox.status` 的说明（如依赖目录豁免提示），仅在非空时出现；不得混入 `diagnostics`，verify 不得将其复制进 `pre_run.diagnostics`，文本输出以 `ℹ️` 渲染一次 |
| `report_path` | string | 是 | 生成的验收报告路径 |

### 4.4 gate.reason 取值

| 值 | 说明 |
|----|------|
| `null` | 门禁通过 |
| `"failed_cases"` | 存在失败的测试用例 |
| `"pre_run_failed"` | 预跑命令（`pre_run_command`，或两阶段 `regression` / `incremental` 任一段）以非零状态退出，且账本中无失败用例（verify-smoke-guard-fixes-0-15-20） |
| `"result_ledger_inconsistent"` | 结果账本不自洽（见 `consistency`） |
| `"incomplete_coverage"` | 存在未覆盖的测试用例 |
| `"checklist_incomplete"` | 设计时覆盖度校验未完全确认 |
| `"ac_trace_incomplete"` | 验收条件追溯未完全通过 |

**优先级**（FAIL 时取第一个命中者，功能规格 §2.75.1，按预跑命令是否失败分两支）：预跑命令任一段非零退出时为 `failed_cases` → `pre_run_failed`（有失败用例取前者，否则一律取后者）；预跑命令全部成功或未配置时保持既有顺序 `result_ledger_inconsistent` → `failed_cases` → `incomplete_coverage`，与修改前逐字一致。`pre_run_failed` 命中时，`consistency` 与 `uncovered_cases` 等诊断照常输出，不作为主原因。`checklist_incomplete` / `ac_trace_incomplete` 为历史取值，§2.75 收敛后不再产生，消费方遇到时按 FAIL 处理即可。

### 4.5 预跑状态兼容规则

- 旧项目只配置 `verify.pre_run_command` 时，`pre_run.mode="pre_run_command"`。
- 配置 `verify.regression_command` 或 `verify.incremental_command` 时，`pre_run.mode="two_phase"`。
- 没有任何预跑命令时，`pre_run.mode="none"`。
- `sandbox_mode="off"` 时，`sandbox.status="skipped"`，并保持历史兼容行为。
- `sandbox_mode="auto"` 时，环境支持隔离则 `sandbox.status="pass"`，不支持则 `sandbox.status="warn"` 并给出降级原因；无法启用运行期写保护时同样 `warn` 并披露残留风险。
- `sandbox_mode="always"` 时，若无法隔离、沙箱副本存在逃逸 symlink 或无法启用运行期写保护则必须失败。
- 沙箱写入审计豁免沙箱内一次性依赖目录（规范化后存在完整路径段严格等于 `node_modules`）；豁免生效时以 `sandbox.infos` 输出一条信息级说明，`sandbox.status` 不因此改变。
- 覆盖不足且 `pre_run.mode="none"` 时，必须输出局部测试诊断和配置建议。
- **预跑命令失败**：单阶段或两阶段任一段非零退出时，对应 `pre_run.commands[]` 条目 `status="fail"`、`exit_code` 如实记录，门禁 FAIL（`gate.reason` 见 §4.4 优先级）。
- **输出尾部字段**（additive，仅 `--format json`）：`pre_run.commands[]` 每个实际执行的条目增加 `stdout_tail: string` 与 `stderr_tail: string`——各为该段命令输出的末尾最多 80 行且不超过 8 KiB（截断落在完整 UTF-8 字符边界），已去除 ANSI 控制序列，不做内容脱敏；无输出时为空字符串；`status="skipped"` 的条目不出现这两个字段。截获不得提前终止子进程或改变其退出码；沙箱与非沙箱执行同一口径。文本模式不截获、不出现这两个字段。
- 输出尾部只出现在 JSON 输出中，**不写入** `acceptance-report.md`（报告只记失败阶段与退出码）。

## 5. `openlogos smoke --format json`

冒烟测试用于验收部署后的目标环境是否可用，不并入 `openlogos verify`。

### 5.1 用法

```bash
openlogos smoke                # 人类可读格式
openlogos smoke --format json  # JSON 格式
openlogos smoke --env staging
openlogos smoke --env production --format json
```

### 5.2 JSON Schema（data 部分）

```jsonc
{
  "environment": "staging",             // smoke 目标环境；未指定时为 null
  "summary": {
    "defined_count": 5,                 // 定义的 smoke 用例数
    "executed_count": 5,                // 已执行 smoke 用例数
    "passed_count": 5,
    "failed_count": 0,
    "skipped_count": 0,
    "uncovered_count": 0,
    "coverage_pct": 100,
    "pass_rate_pct": 100
  },
  "gate": {
    "result": "PASS",                  // "PASS" | "FAIL"
    "reason": null                     // 失败原因分类
  },
  "failed_cases": [],
  "uncovered_cases": [],
  "skipped_cases": [],
  "changed_cases": [],
  "diagnostics": [],
  "runners": [],
  "sandbox": {
    "mode": "auto",               // "off" | "auto" | "always"
    "root": "/private/tmp",
    "isolated": true,
    "workspace_write_denied": true,
    "status": "pass",             // "pass" | "warn" | "fail" | "skipped"
    "diagnostics": [],
    "suggestions": []
  },
  "report_path": "logos/resources/verify/smoke-report.md",
  "result_path": "logos/resources/verify/smoke-results.jsonl"
}
```

### 5.3 字段说明

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `environment` | string \| null | 是 | 目标环境，由 `--env` 指定 |
| `summary.defined_count` | number | 是 | smoke 用例规格中定义的用例数 |
| `summary.executed_count` | number | 是 | smoke 结果中实际执行的用例数 |
| `gate.result` | string | 是 | `PASS` 或 `FAIL` |
| `gate.reason` | string \| null | 是 | 失败原因，如 `failed_cases` / `incomplete_coverage` / `smoke_runner_missing` / `smoke_reporter_missing` / `smoke_cases_uncovered` / `required_cases_skipped`；优先级 `failed_cases` → 覆盖预检诊断码 → `required_cases_skipped` → `incomplete_coverage` |
| `changed_cases` | string[] | 是 | 当前活跃提案新增或修改的 `SMOKE-*` 用例 ID；无活跃提案或无 smoke 变更时为空 |
| `diagnostics` | array | 是 | smoke 覆盖预检诊断；每项包含 `code`、`message`、可选 `case_ids` / `runner_paths` / `result_path` |
| `runners` | string[] | 是 | 静态发现的 `scripts/smoke-*` runner 路径 |
| `failed_cases` | array | 是 | 失败 smoke 用例 |
| `uncovered_cases` | array | 是 | 未覆盖 smoke 用例 ID |
| `skipped_cases` | string[] | 是 | 全部以 `skip` 结束的 smoke 用例 ID |
| `required_skipped_cases` | array | 否 | 本提案变更用例（`changed_cases`）中非平台不可执行的 skip，每项 `{id, detail}`；非空时 `gate.reason` 为 `required_cases_skipped`（无更高优先级原因时）；为空时不出现 |
| `platform_skipped_cases` | array | 否 | 本提案变更用例中以 `reason_code:"platform-unavailable"` 且 `detail` 非空放行的 skip，每项 `{id, detail}`，供审计；为空时不出现（verify-smoke-guard-fixes-0-15-20） |
| `sandbox.mode` | string | 是 | smoke 沙箱模式：`"off"`、`"auto"` 或 `"always"` |
| `sandbox.root` | string | 是 | 沙箱根目录 |
| `sandbox.isolated` | boolean | 是 | 本次执行是否实际隔离 |
| `sandbox.workspace_write_denied` | boolean | 是 | 是否拒绝写入仓库工作区 |
| `sandbox.status` | string | 是 | 沙箱执行结果 |
| `sandbox.diagnostics` | string[] | 是 | 沙箱诊断信息（问题诊断） |
| `sandbox.suggestions` | string[] | 是 | 沙箱修复建议 |
| `sandbox.infos` | string[] | 否 | 信息级说明通道（additive、向后兼容）：与 verify 共享执行器语义，承载依赖目录豁免等不影响 `sandbox.status` 的说明，仅在非空时出现 |
| `report_path` | string | 是 | smoke 报告路径 |
| `result_path` | string | 是 | smoke 结果路径 |

`openlogos smoke` 与 `openlogos verify` 共享 JSONL 结果思想，但读取的是 `smoke.result_path`，默认 `logos/resources/verify/smoke-results.jsonl`。冒烟测试用例建议存放在 `logos/resources/test/smoke/`。

### 5.4 兼容规则

- `smoke.command` 仍按既有语义执行。
- `sandbox_mode` / `sandbox_root` / `sandbox_deny_workspace_write` 仅影响执行环境，不改变 smoke 门禁定义。
- 当沙箱失败时，`smoke` 仍应写入结果报告，但 JSON 输出必须明确失败原因。
- 当活跃提案新增或修改 `SMOKE-*` 用例时，`openlogos smoke` 必须额外执行 smoke 覆盖预检：缺少可达 runner 时输出 `smoke_runner_missing`，发现 runner 但没有有效结果时输出 `smoke_reporter_missing`，新增 ID 没有执行结果时输出 `smoke_cases_uncovered`。
- 推荐 `smoke.command` 指向 `node scripts/run-smoke.js` 统一 dispatcher；dispatcher 自动发现并执行 `scripts/smoke-*` runner。
- **smoke 结果记录**（`smoke.result_path` 每行）：`{ "id", "status": "pass"|"fail"|"skip", "detail"?: string, "reason_code"?: string, "error"?: string }`。skip 记录必须携带机器可读的不适用原因 `detail`；`reason_code` 可选，当前门禁唯一识别的取值为 `"platform-unavailable"`。
- **必要用例 skip**：本提案变更用例以 skip 结束时 Gate FAIL（`required_cases_skipped`），例外是 `reason_code === "platform-unavailable"` 且 `detail` 非空，该类放行并列入 `platform_skipped_cases`。非本提案用例的 skip 口径不变，不得单独导致 FAIL。

## 6. 错误处理

当命令因错误退出时（如项目未初始化、找不到文件等），JSON 模式下输出错误 JSON 到 **stderr** 并以非零退出码退出：

```jsonc
{
  "command": "<command-name>",
  "version": "<cli-version>",
  "timestamp": "<ISO-8601>",
  "error": {
    "code": "PROJECT_NOT_INITIALIZED",
    "message": "logos/logos.config.json not found."
  }
}
```

### 6.1 错误码

| 错误码 | 说明 |
|--------|------|
| `PROJECT_NOT_INITIALIZED` | 当前目录不是 OpenLogos 项目 |
| `NO_TEST_RESULTS` | 找不到测试结果文件 |
| `NO_TEST_CASES` | 找不到测试用例规格文件 |
| `FLOW_NOT_FOUND` | 内置 flow 模板缺失 / 无法定位 |
| `FLOW_SCHEMA_INVALID` | flow 或 overlay 校验失败（含 overlay-add 谓词不可求值、launched builtin skip/reorder、`op:modify` 覆盖 `id`、`cmd:` 用于 builtin、同节点双 cmd、`cmd_timeout_seconds` < 1 等）|
| `FLOW_CMD_SPAWN_FAILED` | `cmd:` 命令的 **shell 进程本身无法启动**（child_process `'error'` 事件，如 shell 缺失 / `EACCES`）；message 含节点 id + 命令名 + errno。**命令不存在（shell exit 127/9009）不属此类**，按非 0 走 success envelope |
| `ARCHIVE_WATCH_PREPARE_FAILED` | Windows `archive` 无法建立安全握手请求、发现不可协调实例、检测到 single-flight 冲突或实例快照在 rename 前发生竞态；fail-closed，不 rename、不动 guard |
| `ARCHIVE_WATCH_ACK_TIMEOUT` | Windows `archive` 在有界 deadline 内未收齐全部 `released` ACK；fail-closed，待处理实例写入协议 `result.json` |
| `ARCHIVE_WATCH_INSTANCE_FAILED` | Windows `archive` 收到实例 `failed` ACK 或无效 ACK；fail-closed，稳定 reason 写入协议 `result.json` |
| `ARCHIVE_WATCH_STATE_INCONSISTENT` | Windows `archive` 的 live/archive/guard 磁盘三态无法唯一调和；保留磁盘事实并 fail-closed |
| `IMPACT_GIT_DIFF_FAILED` | `impact --base/--head` 模式下 git 不可用、非 git 仓库、修订经 `rev-parse --verify --end-of-options` 解析失败、或 `git diff` 非零退出；操作错误（非零退出），区别于判定完成的 fail-closed `lifecycle_only: false` |
| `IMPACT_INPUT_INVALID` | `impact` 参数组合非法（`--stdin` 与 `--base/--head` 并存、两组皆缺、`--base`/`--head` 只给其一、`--prefix` 用于非 `--stdin` 模式）、`--base`/`--head` 值为空或 option-like（`-` 开头，词法拒绝、不传给任何 git 进程）、或 `--stdin` 模式 stdin 读取失败（I/O 层无法取得输入） |

> `openlogos watch` 的错误仍使用通用错误 envelope（`command: "watch"`）；项目未初始化时输出 `PROJECT_NOT_INITIALIZED` 并以非零退出码退出，不进入轮询循环。`openlogos next --auto` 的错误沿用 `next` 既有错误语义（如 `PROJECT_NOT_INITIALIZED` / `NO_ACTIVE_CHANGE`），不新增错误码。
>
> `openlogos archive` 仍是纯文本命令，不新增 stdout JSON envelope。上述 `ARCHIVE_WATCH_*` 以稳定错误码文本写 stderr 并非零退出；机器可读握手细节位于 `logos/.runtime/archive-watch/v1/requests/<requestId>/result.json`。
>
> `openlogos impact` 的操作错误（`IMPACT_*`）在 `--format json` 下走 stderr error envelope、默认文本下走 stderr `Error [<code>]: <message>`；**判定完成（含 fail-closed `lifecycle_only: false`）不是错误**，走 stdout success envelope、exit 0（见 §3.16）。
>
> `openlogos deploy`（来源变更 environment-deploy）的错误码与 `error.details` 形态见「`openlogos deploy --format json`（environment-deploy）」，完整列表与触发条件见 `spec/environments.md` §8；smoke 新增的 `SMOKE_DEPLOY_SUPERSEDED` 见「smoke / env / status 部署字段增量（environment-deploy）」。
>
> `openlogos approve`、`deploy` 的晋级与审批错误码（`DEPLOY_PROMOTION_UNVERIFIED`、`DEPLOY_APPROVAL_REQUIRED`）与 `deploy-done` 的 `DEPLOY_DONE_GATED_ENV`（来源变更 environment-promotion-approval）见「`openlogos approve --format json`（environment-promotion-approval）」与「deploy / deploy-done / env / status 晋级与审批增量（environment-promotion-approval）」，完整列表与触发条件见 `spec/environments.md` §8、§12。

### 6.2 overlay 派生错误信封

派生（`status` / `next` / `watch` 调 `collectStatusData`）抛 `FlowError` 时，命令以
**`makeErrorEnvelope(command, e.code, e.message)`** 输出到 stderr 并非零退出——**`code` 取 `e.code`、不硬编码**
（`FlowErrorCode` ∈ `PROJECT_NOT_INITIALIZED` / `FLOW_NOT_FOUND` / `FLOW_SCHEMA_INVALID`，见 §6.1）。
本切片新增的语义错误——**launched builtin `skip`/`reorder`**、**overlay-add 节点谓词组合不可求值**——`code` 为 `FLOW_SCHEMA_INVALID`。
`watch` 命中该错误时不进入 / 停止轮询。

---

## 7. `openlogos module list --format json`

列出项目中注册的所有模块及其生命周期状态。

### 7.1 用法

```bash
openlogos module list                # 人类可读格式
openlogos module list --format json  # JSON 格式
```

### 7.2 JSON Schema（data 部分）

```jsonc
{
  "modules": [
    {
      "id": "core",
      "name": "核心功能",
      "lifecycle": "initial"    // "initial" | "launched"
    },
    {
      "id": "payment",
      "name": "支付模块",
      "lifecycle": "launched"
    }
  ]
}
```

### 7.3 字段说明

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `modules` | array | 是 | 模块列表（与 `logos-project.yaml` 中的顺序一致） |
| `modules[].id` | string | 是 | 模块标识符（小写字母/数字/连字符） |
| `modules[].name` | string | 是 | 模块名称 |
| `modules[].lifecycle` | string | 是 | 模块生命周期：`"initial"` 或 `"launched"` |

> 若项目未注册任何模块，`modules` 为空数组 `[]`，不报错。

### 7.4 `logos-project.yaml` 受损时的错误分层（fix-module-cmd-yaml-error-handling）

`module` 命令族（list / add / rename / remove / set-product-type）读取 `logos-project.yaml` 统一走 `lib/project-yaml` 的恢复读取路径（严格解析失败时 AST 恢复 + `yaml_diagnostics`），与 `status` / `next` 同一口径。**禁止**把解析异常静默折叠为空模块清单。

**恢复态（`parse_status: "recovered"`，AST 恢复出 modules）**：

- `module list --format json`：正常返回恢复出的 modules，`data` 新增**可选字段 `yaml_diagnostics`**（结构与 `status` 的同名字段一致：`{ parse_status, messages }`）。健康 yaml 下该键**整体省略**——既有 golden 零漂移。
- 写命令（add / rename / remove / set-product-type）：**拒绝写回**，报错误码 `PROJECT_YAML_DEGRADED_WRITE_REFUSED`（通用错误 envelope，stderr、非零退出）。AST 恢复只保证恢复部分字段，序列化恢复态会把未恢复字段静默丢弃，故不写回。

**不可恢复（`parse_status: "error"`，恢复不出 modules）**：

- 全族命令报错误码 `PROJECT_YAML_UNPARSABLE`，`message` 附解析器原始错误与行号；**绝不**折叠为 `MODULE_NOT_FOUND`。

**数据不摧毁不变量**：上述任一降级 / 错误分支**零写入**——命令执行前后 `logos-project.yaml` 文件字节不变。

| 错误码 | 说明 |
|--------|------|
| `PROJECT_YAML_UNPARSABLE` | `logos-project.yaml` 解析失败且 AST 恢复不出 `modules`；`message` 含解析器原始错误与行号 |
| `PROJECT_YAML_DEGRADED_WRITE_REFUSED` | 读取走了 AST 恢复路径（降级态），写命令拒绝把恢复态序列化写回；提示先修复 yaml 语法 |

---

## 8. 完整用法示例

```bash
# 获取项目状态（机器可读）
openlogos status --format json | jq '.data.current_phase'

# 获取 CLI 版本和项目探测信息
openlogos detect --format json | jq '.data.cli.version'

# 获取测试验收摘要
openlogos verify --format json | jq '.data.gate.result'

# 列出所有模块的生命周期
openlogos module list --format json | jq '.data.modules[] | {id, lifecycle}'

# 在脚本中检查是否有 launched 模块
openlogos module list --format json | jq -e '.data.modules | any(.lifecycle == "launched")'

# 在脚本中检查门禁结果
if openlogos verify --format json 2>/dev/null | jq -e '.data.gate.result == "PASS"' > /dev/null; then
  echo "All tests passed!"
fi
```

---

## 9. `openlogos flow show --format json`

查看 OpenLogos 研发流程编排：默认输出内置 raw flow，`--resolved` 输出应用项目 overlay 合并后的生效流程。本命令为只读，不写文件、不接入 status / next 派生。

### 9.1 用法

```bash
openlogos flow show                                  # 内置 raw flow（人类可读）
openlogos flow show --format json                    # 内置 raw flow（JSON）
openlogos flow show --resolved --format json         # overlay 合并后的生效流程（JSON）
openlogos flow show --lifecycle launched --format json
```

### 9.2 JSON Schema（data 部分）

```jsonc
{
  "lifecycle": "initial",          // "initial" | "launched"，本次查看的 flow
  "resolved": false,               // 是否为 overlay 合并后的生效流程（--resolved 时为 true）
  "overlay_applied": false,        // 是否实际应用了项目 logos/flow/<lifecycle>.yaml overlay
  "builtin_version": "v1",         // 内置模板内容版本（对应 extends 的 @vN）
  "warnings": [                    // 解析告警；无告警时为空数组
    {
      "code": "FLOW_VERSION_MISMATCH",
      "message": "overlay 引用 builtin:initial@v1，内置模板当前为 v2，请复核 overlay 是否仍引用有效 node id"
    }
  ],
  "flow": {                        // flow 结构本体（subflows / nodes / gates）
    "flow": "initial",             // flow id（与文件名一致）
    "version": 1,                  // flow 文件 schema 版本（整数）
    "extends": null,               // resolved 时可保留来源；raw 内置为 null
    "subflows": [
      {
        "id": "why",
        "name": "WHY 需求",
        "when": null,              // subflow 级条件，可选
        "loop": null,              // 可选；M1 退化环
        "gate": {
          "type": "human",         // "none" | "human" |（"cmd" 为 M2 预留）
          "position": "exit",      // "entry" | "exit"
          "skippable": true
        },
        "nodes": [
          {
            "id": "prd",
            "name": "需求",
            "skill": "prd-writer",
            "when": "bootstrap != adopted",
            "for_each": null,
            "produces": "logos/resources/prd/1-product-requirements/",
            "done_when": "dir_nonempty",
            "fail_when": null,
            "skipped": false,        // resolved 输出：overlay skip 或 when=false 生效时为 true（节点保留不删除）
            "overlay_op": null       // resolved 输出：触及该节点的 overlay 操作 "skip"|"add"|"modify"|"reorder"|null
          }
          // ... 其余 nodes
        ]
      }
      // ... 其余 subflows
    ]
  }
}
```

### 9.3 字段说明

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `lifecycle` | string | 是 | 本次查看的 flow：`"initial"` 或 `"launched"` |
| `resolved` | boolean | 是 | 是否为 overlay 合并后的生效流程；`--resolved` 时为 true |
| `overlay_applied` | boolean | 是 | 是否实际应用了项目 `logos/flow/<lifecycle>.yaml` overlay（无 overlay 文件时为 false，即便 `--resolved`）|
| `builtin_version` | string | 是 | 内置模板内容版本，对应 `extends` 的 `@vN`（如 `"v1"`）|
| `warnings` | array | 是 | 解析告警列表；无告警为 `[]` |
| `warnings[].code` | string | 是 | 告警码，如 `"FLOW_VERSION_MISMATCH"` |
| `warnings[].message` | string | 是 | 告警可读描述 |
| `flow` | object | 是 | flow 结构本体 |
| `flow.flow` | string | 是 | flow id（与文件名一致）|
| `flow.version` | number | 是 | flow 文件 schema 版本（整数）|
| `flow.extends` | string \| null | 否 | overlay 基线引用；raw 内置为 null |
| `flow.subflows` | array | 是 | 有序子流程列表 |
| `flow.subflows[].id` | string | 是 | subflow id |
| `flow.subflows[].name` | string | 是 | subflow 展示名 |
| `flow.subflows[].when` | string \| null | 否 | subflow 级条件 |
| `flow.subflows[].loop` | object \| null | 否 | loop 字段；M1 解析但按退化环处理 |
| `flow.subflows[].gate` | object | 是 | 门禁定义 |
| `flow.subflows[].gate.type` | string | 是 | `"none"` \| `"human"`（`"cmd"` 为 M2 预留）|
| `flow.subflows[].gate.position` | string | 是 | `"entry"` \| `"exit"`（默认 exit）|
| `flow.subflows[].gate.skippable` | boolean | 是 | auto 模式下该 human gate 是否允许自动跳过 |
| `flow.subflows[].nodes` | array | 是 | 有序 node 列表 |
| `flow.subflows[].nodes[].id` | string | 是 | node id，flow 内全局唯一 |
| `flow.subflows[].nodes[].name` | string | 是 | node 展示名 |
| `flow.subflows[].nodes[].skill` | string \| null | 否 | 绑定 skill |
| `flow.subflows[].nodes[].when` | string \| null | 否 | 条件谓词 |
| `flow.subflows[].nodes[].for_each` | string \| null | 否 | fan-out 维度 |
| `flow.subflows[].nodes[].produces` | string \| null | 否 | 产出位置/模板 |
| `flow.subflows[].nodes[].coverage_threshold` | number | 否 | fan-out 聚合阈值（`0 < x <= 1`）；**仅 `done_when: all_present` 的 fan-out 节点可设**。**仅在 overlay 显式设置了有效 number 时才作为键出现；未设置则该键完全省略**（**绝不输出 `null`**）。非法值（越界/非数）**或设在非 `all_present` 节点** → `FLOW_SCHEMA_INVALID`（fail loud） |
| `flow.subflows[].nodes[].done_when` | string \| null | 否 | 完成判定谓词 |
| `flow.subflows[].nodes[].fail_when` | string \| null | 否 | 失败/阻塞判定谓词 |
| `flow.subflows[].nodes[].skipped` | boolean | 否 | **resolved 输出专用**：节点是否被标记 skipped（overlay `skip` 或 `when=false` 生效；节点**保留不删除**）。raw 输出省略或为 false |
| `flow.subflows[].nodes[].overlay_op` | string \| null | 否 | **resolved 输出专用**：触及该节点的 overlay 操作 `"skip"`/`"add"`/`"modify"`/`"reorder"`/null；raw 输出为 null |

- **`coverage_threshold` 省略-非-null（保 flow show 零漂移，关键，S29）**：与 `skill`/`when`/`for_each` 等**恒为 `null`** 的兄弟字段**不同**——`coverage_threshold` **未显式设置时必须整键省略，不得物化为 `coverage_threshold: null`**；若 overlay YAML 写了 `coverage_threshold: null`，派生时**normalize 为 absent**（视同未设置、省略）。这样既有所有节点的 flow show 快照**不新增键** → builtin / 未设阈值项目 `flow show` 逐字节不变。
- **fan-out done 语义（S29）**：`done_when: all_present` 的节点，其 done 判定为 `covered / total >= coverage_threshold`（缺省阈值 = `1.0` → 等价「全部就绪」）；`total == 0` 维持 `all_present` 现状（视为未 done）。覆盖度对象 `{ total, covered, missing }` 不变；status/watch 的 `scenario_coverage` 结构不变，其 `done` 在设置阈值时按阈值判定。builtin 模板不写 `coverage_threshold` → 行为与 `all_present` 1:1 → golden 零漂移。

### 9.4 错误语义

`flow show --format json` 的错误仍使用通用错误 envelope（见「错误处理」一节），错误码建议包括：

- `PROJECT_NOT_INITIALIZED` — 当前目录不是 OpenLogos 项目
- `FLOW_NOT_FOUND` — 包内内置模板或指定 `--lifecycle` 对应的 flow 不存在
- `FLOW_SCHEMA_INVALID` — flow 文件或 overlay 基础 schema 校验失败（未知 op、缺必填字段、target node id 不存在等），message 应指出具体非法位置
- `FLOW_VERSION_MISMATCH` — 仅作为 `warnings[]` 中的**告警码**出现（不阻断解析）；不作为错误 envelope 的 `error.code`

错误分支不输出半成品 `flow`；schema 非法时必须以 `FLOW_SCHEMA_INVALID` 失败，而非静默返回部分合并结果。

---

## 10. `openlogos watch --format json`（实时派生状态流）

`openlogos watch` 是 `status` 的实时版：轮询 `collectStatusData`（与 `status` 同一派生数据源），把一次性快照变成实时流。本命令**只读**，不写文件、不推进状态、不接入 status / next 的写副作用。

### 10.1 用法

```bash
openlogos watch                          # 文本模式
openlogos watch --format json            # JSON 流
openlogos watch --interval 5             # 轮询间隔 5 秒（默认 2 秒）
openlogos watch --module core            # 继承 --module 过滤
openlogos watch --module core --format json
```

### 10.2 流契约（须严格遵守）

- **启动先输出一次初始快照**（`seq=0`，`event="snapshot"`），无需等到下一次变化。
- 之后**仅在派生状态变化时**输出一条（`event="change"`，`seq` 递增）。
- **变化判定** = 相邻两次 `collectStatusData` 的 `data` 深比较（深相等则不输出）。
- 每条输出携带递增 `seq` 与 `timestamp`。
- `data.status` 与 `openlogos status --format json` 的 `data` **同构**（同一派生结构）。
- **继承 `--module`**：派生与变化判定仅针对该模块，等价 `openlogos status --module <id>` 的派生数据。
- **退出**：Ctrl-C / SIGINT 优雅退出，全程无写副作用。
- **错误**：项目未初始化时输出 `PROJECT_NOT_INITIALIZED` 错误 envelope（到 stderr）并以非零退出码退出，不进入轮询循环。

### 10.3 JSON Schema（每条 envelope 的 data 部分）

```jsonc
{
  "seq": 0,                         // 事件序号，从 0（初始快照）起递增
  "event": "snapshot",             // "snapshot"（初始快照）| "change"（变化事件）
  "module": "core",                // 继承的 --module 过滤；未指定时为 null
  "status": { /* 与 openlogos status 的 data 同构 */ }
}
```

### 10.4 字段说明

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `seq` | number | 是 | 事件序号；初始快照为 0，之后每条变化事件递增 |
| `event` | string | 是 | `"snapshot"`（启动初始快照）或 `"change"`（后续仅变化时输出） |
| `module` | string \| null | 是 | 继承的 `--module` 过滤值；未指定时为 null |
| `status` | object | 是 | 派生状态，结构与 `openlogos status --format json` 的 `data` 一致 |

> 注：顶层 envelope 的 `timestamp` 即该条事件的产生时间；每条 envelope 独立成行（行分隔的 JSON 流）。

### 10.5 watch 的 overlay 派生字段（继承 status data）

`openlogos watch` 的每条 envelope `data` **结构同构于 `status` data**（见 §10.3）。因此 §3.6 / §3.7 的
`overlay_nodes` / `current_node` 字段、§3.9 的 `loop_state` 字段及其省略规则**对 watch 同样适用**——
存在已到达 overlay-added 节点 / loop 激活时随流输出，无 overlay / 未激活时省略（流内容与未引入相应切片时一致）。
watch 为**观察派生**：遇 loop 只读账本展示 `loop_state`、**不执行测试、不写账本**。

---

## `openlogos next --format json`（base data）

`openlogos next --format json` 的 base `data` 新增 `modules[].current_node`（结构同 §3.6），
**仅当当前节点为 overlay-added 时输出**，否则省略；legacy 无 `modules[]` 时回退顶层 `current_node`。
默认（无 overlay）`next` **不新增 `current_node`**（此处仅就 `current_node` 而言）；**`next_node`（S28）另按下文规则输出**——即默认 builtin 当前节点也会带 `next_node`。`--auto` 的 gate 字段见下节 §11。

### next_node 编排提示字段（S28）

`openlogos next` 的 `data` 新增 **`next_node`** 对象——把「下一步该处理的真实 flow node 用哪个 skill/agent、要不要跑脚本」
以机器字段透出给宿主编排。**仅 `next` 暴露**（`status`/`watch` 不输出）；仍 **A 被动派生**：字段是不透明标签，OpenLogos 不解释、
不映射 agent、不执行 script，是否执行/以何权限执行由宿主决定。

**总定义**：`next_node` = 取自 **resolved flow（含 overlay）** 的「**本次 `next` 响应最终建议处理的真实 flow node**」的 hints。
**默认 = 当前前沿节点**；R3（cmd 续推）/ R4（auto 放行）/ R7（loop 阻塞）/ R5（命令级建议）/ R8（切片出口门前沿）是对默认的例外（见下）。

**字段与类型**（对象本身可省略；一旦出现，`id`/`name`/`subflow_id`、下列 5 个 hint 字段与 `dispatch`（完整对象）固定存在，`gate_id` / `slice` / `slice_children` / `requires_reviewed` 为可选）：

| 字段 | 类型 | 说明 |
|---|---|---|
| `next_node.id` | string | 节点 id（取自 resolved flow）|
| `next_node.name` | string | 节点展示名 |
| `next_node.subflow_id` | string | 所属 subflow id |
| `next_node.skill` | string \| null | 绑定的 skill；无绑定为 `null`（如 verify/deploy/smoke 由 CLI 驱动、`skill` 为 `null`）|
| `next_node.working_agent` | string \| null | working agent 标签；无绑定为 `null` |
| `next_node.review_agent` | string \| null | review agent 标签；无绑定为 `null` |
| `next_node.pre_script` | string \| null | 前置脚本；无为 `null` |
| `next_node.post_script` | string \| null | 后置脚本；无为 `null` |
| `next_node.dispatch` | object | **恒存在的完整派发契约对象**（contract-self-description）：`{"idempotent": bool, "timeout_seconds": int, "artifacts_hint": string[]}`，无二义分支，规则见下文「dispatch 派发契约」 |
| `next_node.dispatch.idempotent` | boolean | 该节点派发重投是否安全；`false` = 重投不安全 |
| `next_node.dispatch.timeout_seconds` | integer | 派发超时秒数；唯一默认值源（fallback） = flow 文件顶层 `defaults.dispatch.timeout_seconds`（resolved 时物化进每个节点，输出层不再有第二处默认） |
| `next_node.dispatch.artifacts_hint` | string[] | 节点产物提示（如 `["proposal.md"]`）；`[]` ＝「产物未知」契约语义：消费方不得据此判死，只能升级观察 |
| `next_node.requires_reviewed` | string[] | **可选**。节点声明的前置评审要求（如 apply-merge 声明 `["proposal","delta"]`）；driver 的 `priorReviewNode` 本地映射表退化为消费该声明。未声明时省略 |
| `next_node.gate_id` | string | **可选**。当前沿是「某 flow node 已完成、停在其所属 subflow 的出口/入口人类门待批准」时出现，值 = 派生 gate id（`<subflow.id>-<gate.position>`，见 §11）。**出现即表示：该节点的产出已完成、宿主不得再派该节点的 skill 重跑，而应把它当人类门处理（半自动停等确认；`--auto` 则该门被自动放行、见 R4）**。非门前沿时省略（R8） |

- **`skill`/`working_agent`/`review_agent`/`pre_script`/`post_script` 这 5 个 hint 字段固定存在、用 `null` 表示无绑定**；
  消费方**不得**把 `skill` 当作必有 `string`。
- **`gate_id` 是可选子字段，出现与否是消费方区分「派节点 vs 停门」的判据**——不出现时按 `id` 派节点的 skill/agent；出现时前沿在门上、不重派节点。**注意与顶层 `gate_id`（§11 gate 字段表）区分**：顶层 `gate_id` 仅 `--auto` 输出、描述「当前 `--auto` 放行/停在的门」；`next_node.gate_id` 是**前沿子字段、任意档（含默认 `next`）均可出现**、描述「前沿节点后紧邻的待批准门」。二者在语义与出现条件上均不同，不得混用。
- 取自 **resolved flow** → overlay `modify code set:{review_agent: my-reviewer}` 会如实反映为 `next_node.review_agent = "my-reviewer"`。

**dispatch 派发契约（contract-self-description）**：

- 每个 `next_node` 恒带完整 `dispatch: {"idempotent": bool, "timeout_seconds": int, "artifacts_hint": string[]}`；节点可另声明 `requires_reviewed: string[]`。
- **权威数据源 = flow 节点定义**（内置模板 `spec/flow/initial.yaml`、`spec/flow/launched.yaml` 逐节点人工声明，**不从 produces/done_when 推导**——推导算法本身会成为新的隐式世界模型）；显式声明则以声明为准；resolved flow 派生把节点元数据透传进 `next_node`。
- **overlay-add 未声明 `dispatch` 时的保守默认（完整对象，消灭实现自行猜测）**：

```yaml
dispatch:
  idempotent: false            # 未声明即视为重投不安全（宁慢勿错杀）
  timeout_seconds: <flow 文件 defaults.dispatch.timeout_seconds>
  artifacts_hint: []           # 空数组 = 「产物未知」，语义写入契约：
                               # 消费方不得以 artifacts_hint 为空/不达作为判死依据，只能升级观察
```

- `timeout_seconds` 的**唯一默认值源（fallback）** = flow 文件顶层新增 `defaults: {dispatch: {timeout_seconds: 900}}`（内置模板给出具体数值，项目 overlay 可覆盖；resolved 时物化进每个节点）。flow 文件 schema `version: 1` 保持不变（字段为向后兼容扩展）。
- 内置节点声明基准（权威声明在 flow 模板，此处为口径摘要）：内容产出/评审节点（write-proposal、write-tasks、write-delta、plan-slices、review 类、code）idempotent:true；一次性落盘/执行节点（apply-merge、deploy、archive 类）idempotent:false；verify/smoke 命令节点 idempotent:true。timeout_seconds：默认 900，code/implement 类 3600，deploy 类 1800。artifacts_hint 写该节点的具体产物提示（如 `["proposal.md"]`、`["logos/resources/**","SPEC_MERGED"]`）。apply-merge 声明 `requires_reviewed: ["proposal","delta"]`。

**挂载位置（与 `current_node`/`loop_state` 同构）**：有 `modules[]` → `modules[].next_node`；legacy 无 `modules[]` → 顶层 `next_node`。

**前沿节点解析（默认，无例外时）**：overlay `current_node` 存在 → 取该节点；否则 launched 用 `STEP_TO_CURRENT_BUILTIN[proposal_step]`、
initial 用 `current_phase → PHASE_KEY_TO_NODE_ID`（显式正向 map，**不**反查 `NODE_TO_PHASE_KEY`）定位 builtin 节点 id，再从 resolved flow 取 hints。

**例外**：
- **【R3】cmd 瞬态求值（overlay-add 节点 + builtin verify/deploy/smoke cmd gate，S30）**：`next_node` 取**本次响应 cmd 求值（cmdEval 回灌）后**的最终节点——`done_when:cmd` `exit 0` 续推 → 指向**续推后**节点（**不**指向已 done 的 cmd 节点/gate）；`fail_when:cmd` `exit 0` → 该节点/gate `failed` → 指向**该 cmd 节点/gate**；cmd 非 0/超时 → 指向**该 cmd 节点/gate**（求值后 `active`/停门前）；budget=1 遇第二个 cmd → 指向**第二个 pending cmd** 节点/gate。builtin gate id 取 `cmd_gate.node_id`。
- **【R4】`--auto` 放行**：`gate_auto_passed === true` 时默认**省略 `next_node`**（放行后宿主走 gate 的 command，下一节点待重新 `next` 派生）。**例外一：`gate_id === "plan-exit"` 时，CLI 已写入 `PLAN_APPROVED` 并重新派生到 `write-delta`，本次响应必须输出 `next_node.id == "write-delta"`。例外二（split-slice-planner-stage）：仅当 `gate_id === "slice-exit"`、`gate_auto_passed === true` 且 CLI 已确认 `[code]` 满足 `tasks_code_filled` 时，CLI 才会写入 `SLICES_APPROVED` 并重新派生到 `coding` / `code` 前沿，本次响应必须输出 `next_node.id == "code"`。若 `[code]` 未脱模板，则 `slice-exit` 尚未到达，不适用 R4 放行例外；响应必须按 R8 走 `plan-slices` 节点前沿。** `--auto` 放行态下 `next_node` 不带 `gate_id`（门已被消费，非"待批准"，见 R8）。
- **【R7】loop 阻塞**：未达上限 → `next_node` = loop subflow 的**工作节点**（overlay `current_node` 优先；否则 resolved flow 中 `id == "code"` 且未 `skipped` 的节点，**非 `verify`**，对齐 action「修代码」）；`code` 缺失/被 overlay `skip` → **省略**（仅 initial 等**合法 resolved flow**——launched 对 builtin `code` 的 `skip`/`reorder` 在派生入口已 `FLOW_SCHEMA_INVALID`、走不到此省略）；达上限（`escalated`）→ **省略**（宿主读 `loop_state.escalated`）。与 `loop_state` 互补：环状态看 `loop_state`，这一轮派哪个节点的 skill/agent 看 `next_node`。
- **【R5】命令级建议**：当前建议不指向某 flow node（`all_done` / launched 或 adopted 无 active proposal → `openlogos change <slug>` / `openlogos launch` 等）→ **省略 `next_node`**。恢复门通过后的 `required`、安全 `partial`、`seeded` 共用同一 direct-change 分支，不存在 `add-baseline-docs` fixture。`plan-exit` / `slice-exit` auto 消费后已分别指向真实 `write-delta` / `code` 节点，不按命令级建议省略。
- **【R8】切片出口门前沿（默认 `next`，含半自动/手动；本次修复）**：`proposal_step == "ready-to-implement"` 是「`plan-slices` 节点完成判定 `tasks_code_filled` 二分」的驻留态，`next_node` 据此二分（落地 `spec/flow-spec.md` §12.5(2)/§12.6(2) 已规定的前沿）：
  - `[code]` 仍为模板（未 `tasks_code_filled`）→ `plan-slices` 未完成，前沿 = 该节点：`next_node.id == "plan-slices"`、**不带** `gate_id`。默认 `next` 与 `next --auto` 在此前沿上一致：宿主应派 slice-planner 规划切片，CLI 不得自动消费 `slice-exit`。
  - `[code]` 已脱模板（`tasks_code_filled`）且 `SLICES_APPROVED` **不存在** → `plan-slices` 完成、前沿移到 `slice` 出口门：`next_node.id == "plan-slices"` **并附加** `next_node.gate_id == "slice-exit"`（宿主**不得**再派 slice-planner；半自动/手动停等人类在 `slice-exit` 门确认，`--auto` 则按 R4 例外二自动放行、消费后 `next_node.id == "code"` 且无 `gate_id`）。
  - `SLICES_APPROVED` 已存在（门已消费）→ `proposal_step == "coding"`、`next_node.id == "code"`、无 `gate_id`（不属本例外，走默认前沿）。
  - **动机**：修复「半自动 driver 以 `next_node` 派活时，`ready-to-implement` 恒得 `next_node.id == "plan-slices"`（切片写好也不带门信号）→ 反复重派 slice-planner 死循环」的 openlogos 侧根因。此前仅顶层 `--auto` `gate_id` 落地，`next_node.gate_id`（flow-spec §12.5 承诺的前沿子字段）从未实现。

**golden**：`next_node` 对有当前节点的项目新增 → `next --format json` 快照更新（本切片有意为 next 加字段、重新 baseline）；「`status`/`watch`/`flow show` 输出不变」是 S28 切片的**历史局部口径，已被 contract-self-description 的提案级差异白名单覆盖、在本提案内不再成立**（全部 9 个 status/next golden 快照均**允许且要求**新增 `data.contract`——与 §1.2 的全量重拍声明一致；活跃提案快照允许 `step_meta`/`facts`；launched 活跃提案用例 5/6/8/9 允许且要求 pre-implement `loop_state` 缺席；`flow show` 允许顶层 `defaults` 与逐节点 `dispatch`/`requires_reviewed`；白名单之外逐字节零漂移，复核锚 = ST-S28-11）。本次修复新增 `plan-exit` auto 例外，`next --auto --format json` 的相关 golden 需要同步重拍并复核差异仅为 `proposal_step` 前移、`next_node=write-delta` 与一次性 `PLAN_APPROVED` 副作用；split-slice-planner-stage 新增 `slice-exit` auto 例外，差异须仅为 `proposal_step` 由 `ready-to-implement` 前移到 `coding`、`next_node=code` 与一次性 `SLICES_APPROVED` 副作用。fix-next-node-slice-exit-frontier（R8）新增「切片已划未批准」态的 `next_node.gate_id == "slice-exit"`：默认 `next --format json` 相关 golden 已重拍，该态下 `next_node` 新增可选 `gate_id` 字段。**contract-self-description（主动破例）破 R8「既有字段逐字节不变」锚**：此前锚定的「`id`/`name`/`subflow_id`/5 个 hint 逐字节不变」既有 8 字段口径由本提案主动破例——`next_node` 新增恒存在的 `dispatch` 完整对象与可选 `requires_reviewed` 子字段，next golden（用例 2/6）重拍，差异须严格限定为新增这两个子字段（既有 8 字段的取值逐字节不变；`--auto` 放行态与其它 proposal_step 的既有字段输出不变）。

---

## 11. `openlogos next --auto` 的 gate 字段

`openlogos next --auto`（skip-gate）在既有 `next` data 基础上附带 gate 决策字段，描述当前停顿点对应的 launched flow gate 及 auto 放行结果。**默认 `next`（无 `--auto`）不输出这些 gate/auto 字段；此处「`data` 1:1 不变」仅就 auto/gate 字段而言——默认 `next` 仍按 base data 契约输出，含 S28 的 `next_node`。**

```jsonc
{
  // ... 既有 next data 字段 ...
  "auto": true,
  "gate_id": "plan-exit",
  "skippable": true,
  "gate_auto_passed": true
}
```

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `auto` | boolean | 否 | 是否启用 `--auto`；默认 `next` 省略或为 false |
| `gate_id` | string \| null | 否 | 当前停顿点对应的 launched gate id；`ready-to-delta`→`plan-exit`、`ready-to-merge`→`spec-exit`、`ready-to-implement`→`slice-exit`、`ready-to-deploy`→`deliver-entry`；无对应 gate（如 `ready-to-smoke`）时为 null |
| `skippable` | boolean \| null | 否 | 该 human gate 是否允许 auto 跳过：`ready-to-delta` / `ready-to-merge` / `ready-to-implement` / `ready-to-deploy`→true；达上限 `loop-exhausted`→默认 false |
| `gate_auto_passed` | boolean | 否 | 本次 `--auto` 是否实际放行并追加审计。`plan-exit` 放行还必须写入 `PLAN_APPROVED`、`slice-exit` 放行还必须写入 `SLICES_APPROVED`；`skippable:false` 或无 gate 时为 false；放行依据为本次响应而非历史审计行 |

`ready-to-implement` 的 gate 字段是**到达 slice 出口门后**的字段，不是该驻留态的无条件字段。CLI 必须先用 `tasks_code_filled` 二分 `ready-to-implement`：未脱模板时 `gate_id` 不得为 `"slice-exit"`，`gate_auto_passed` 不得为 `true`；已脱模板且 `SLICES_APPROVED` 不存在时，才允许输出 / 消费 `"slice-exit"`。

**`gate_id` 派生规则（契约闭合）**：`spec/flow/launched.yaml` 的 gate 挂在 subflow 上、无显式 id 字段，
故 `gate_id` 为**派生值** = `<subflow.id>-<gate.position>`（`gate.position` 缺省为 `exit`）。
据此：plan subflow 出口 gate → **`plan-exit`**；spec subflow 出口 gate → **`spec-exit`**；slice subflow 出口 gate → **`slice-exit`**；deliver subflow 的入口 gate → **`deliver-entry`**。
实现侧 gate 助手须按此规则生成 `gate_id`。

**plan-exit 消费后的同次响应**：当 `gate_id=="plan-exit"` 且 `gate_auto_passed==true` 时，CLI 必须在写入 `GATE_AUTO_PASSED` 和 `PLAN_APPROVED` 后重新派生响应数据；响应中的活跃提案 `proposal_step` 应为 `"delta-writing"`，并带 `next_node.id=="write-delta"`。消费方不得把 `gate_auto_passed==true` 一概理解为“本次无 next_node”。

**slice-exit 消费后的同次响应（split-slice-planner-stage）**：当 `gate_id=="slice-exit"`、`gate_auto_passed==true` 且 `[code]` 已满足 `tasks_code_filled` 时，CLI 必须在写入 `GATE_AUTO_PASSED` 和 `SLICES_APPROVED` 后重新派生响应数据；响应中的活跃提案 `proposal_step` 应为 `"coding"`，并带 `next_node.id=="code"`。同一提案已存在 `SLICES_APPROVED` 时不再追加同一 `slice-exit` 审计行（幂等）。若 `[code]` 未脱模板，则不得进入本分支。

**缺失 `[code]` section 的代码必需态 JSON 契约（fix-missing-code-section-slice-gate）**：当 launched 活跃提案处于 post-merge 阶段，且 CLI 根据 proposal / delta / 测试规格变化推导出 `code_required==true`，但 `tasks.md` 缺失 `## [code]` 或 `[code]` 尚未脱模板时，`status` / `next` / `watch` 的机器契约必须表达为“待切片”，不得表达为“可 verify”。

- `modules[].active_change.proposal_step` 保持 `"ready-to-implement"`；
- `modules[].next_node.id` 必须为 `"plan-slices"`；
- `modules[].next_node.gate_id` 必须省略；
- 顶层 `gate_id` 必须为 `null` 或省略，不得为 `"slice-exit"`；
- `gate_auto_passed` 必须为 `false` 或省略；
- 不得返回 `next_node.id=="verify"` 或 `next_node.id=="code"`；
- 不得写入 `SLICES_APPROVED`，不得追加 `GATE_AUTO_PASSED{gate_id:"slice-exit"}`。

实现可在 module item 或 next payload 中追加非破坏性诊断对象，消费方按可选字段处理：

```json
{
  "slice_diagnostic": {
    "reason": "tasks-code-section-missing",
    "tasksPath": "logos/changes/<slug>/tasks.md",
    "remediation": "补空 ## [code] section 后重新进入 plan-slices，或由 slice-planner 创建 section"
  }
}
```

`reason` 取值建议：

| reason | 含义 |
|---|---|
| `tasks-code-section-missing` | `code_required==true`，但 `tasks.md` 缺失 `## [code]` section |
| `slices-not-planned` | `## [code]` 存在但为空、模板或占位项，尚未满足 `tasks_code_filled` |

该诊断不新增 `proposal_step` 枚举，不改变既有成功 envelope；它用于防止 RunLogos 等消费方把“没有切片”误解释为“可以 verify / repair”。

**范围边界（auto-full-unattended 重定义）**：`--auto` = **全自动 / 无人值守 standing run-scoped 授权**，作用对象分两层：

1. **可跳 flow 门（经上表 `gate_id` / `skippable` / `gate_auto_passed` 字段表达）**：launched 的 plan 出口（`ready-to-delta`，会被 `PLAN_APPROVED` 消费）、spec 出口（`ready-to-merge`）、slice 出口（`ready-to-implement`，会被 `SLICES_APPROVED` 消费）、deliver 入口（`ready-to-deploy`）四门，`skippable:true`，`--auto` 自动放行。
2. **代码已绿后的盖章 / 发布红线步骤（无 flow gate，不经 `gate_id` 字段表达）**：`verify`、`smoke`、`archive`、`git push` 没有对应 flow gate（故停在这些步骤时 `gate_id==null`），不由 `next --auto` 的 gate 字段表达。它们在全自动下的「自动执行」**纯由生成的指令文本（AGENTS.md / CLAUDE.md）承载**——宿主 AI driver 读到全自动授权后自行运行；CLI **不**引入运行域 marker、**不**写合成审计行。其中 `git push` 无需任何额外机制：PreToolUse guard 的安全白名单本就放行 `git push`（`plugin/bin/guard-check` 的 `BASH_SAFE_PATTERNS` 含 `^git push`），全自动与半自动的唯一差异在于指令文本是否授权 AI 自行发起。这一层是无人值守**授权语义**，不是 `next --auto` 的 gate 字段语义。

**硬红线（任何模式、含 `--auto` 都不放行）**：`gate:implement:loop-exhausted` 默认不可跳（见 §11.1），全自动也照常阻塞、绝不放行未收敛代码——不在上述两层放行范围内。

`initial` 的 WHY/WHAT 建议门本轮不接入 `--auto`（仅 schema 预留）。

### 11.1 loop-exhausted gate（M2 切片 2 / S29 可放行）

当 implement loop 激活且 `loop_state.escalated == true`（达 `max_iters` 仍未收敛）时，`next` 派生为 implement 子流程的
**退出 human gate**。其 `--auto` 行为由 resolved loop 的 `exhausted_gate.skippable` 决定（机器字段 `loop_state.exhausted_skippable`，
**未写 `exhausted_gate` 时该字段省略、按 `false` 处理**）。

**默认（`exhausted_skippable` 省略或 `false`，S27 行为不变）** —— `--auto` 下 gate 字段（§11）取值：

| 字段 | 值 | 说明 |
|------|----|------|
| `gate_id` | `"gate:implement:loop-exhausted"` | loop 退出 gate 的确定性 id（`gate:<subflow>:loop-exhausted`）|
| `skippable` | `false` | 默认不可跳（未声明 `exhausted_gate.skippable`）|
| `gate_auto_passed` | `false` | 达上限 gate 即使 `--auto` 也**不放行、不追加 `GATE_AUTO_PASSED`** |

- 行为：达上限 gate 默认 `skippable:false` → `--auto` **照常阻塞**（不放行未收敛代码）。

**opt-in 放行（`exhausted_skippable == true`，S29 高危）** —— overlay `set-loop` 写了 `set.exhausted_gate.skippable: true` 时，
`--auto` 下：

| 字段 | 值 | 说明 |
|------|----|------|
| `gate_id` | `"gate:implement:loop-exhausted"` | 同上 |
| `skippable` | `true` | 用户显式声明达上限可跳 |
| `gate_auto_passed` | `true` | **本次 `--auto` 实际放行未收敛代码**，并向 `GATE_AUTO_PASSED` 追加审计行 |

- 放行语义同既有 skippable gate 的 `--auto`：写 `GATE_AUTO_PASSED`（§12 schema，`gate_id:"gate:implement:loop-exhausted"`）、action 转 proceed，
  implement 放行进入后续 subflow（**无人值守放行未通过测试的代码**——这是用户在 overlay 显式开启的高危行为，OpenLogos 据 overlay 被动派生）。
- **R2 安全优先**：以上放行的**前提是当前未卡在未完成的 overlay-added 节点**（`current_node` 为 active/failed）。若仍卡在未完成 overlay 节点，gate 尚未到达 →
  **不放行**：`gate_auto_passed:false`、`gate_id:null`、`skippable:null`、不写 `GATE_AUTO_PASSED`（即便 `escalated` + `exhausted_skippable:true`）。
- 默认 `next`（无 `--auto`）始终忽略 `GATE_AUTO_PASSED`、绝不因其越过 gate（§12 不变）。

- "继续迭代" = 人类用 overlay `set-loop` 调大 `max_iters`（`escalated` 自动解除）或修到收敛出环；**gate 不重置计数**。
- `proposal_step` 不因本 gate 改变（仍为既有枚举值）；达上限信息只在 `loop_state.escalated` / `exhausted_skippable` + 本节 gate 字段表达。

### 11.1 补充：loop-exhausted 不在全自动盖章/发布放行内

> **auto-full-unattended 澄清（不改 §11.1 既有派生逻辑）**：本提案把 `verify` / `smoke` / `archive` / `git push` 这 4 样「代码已绿后的盖章/发布」红线纳入全自动 standing 授权放行，但 **`gate:implement:loop-exhausted` 明确排除在外**。§11.1 的默认表（`skippable:false` / `gate_auto_passed:false` / `--auto` 照常阻塞）与 opt-in 表（仅 overlay `exhausted_skippable==true` 时放行）**全部保持不变**。理由：loop-exhausted = 代码未过测试，放行它即发布未验证成果，与全自动「只发布已验证成果」的前提相悖。它是该前提的守门人，永不随 `--auto` 自动放行；唯一放行通道仍是用户在 overlay 显式声明的高危 opt-in（与是否 `--auto` 无关）。

### 11.2 `auto_execute`：非门动作步骤的无人值守执行信号（auto-execute-redline-steps）

`gate_auto_passed` 只覆盖**可跳 flow 门**（plan/spec/slice/deliver）。但 `verify` / `smoke` / `archive` **不是 flow 门**——它们是要 driver 去**执行的 CLI 命令**，无 gate 可「跳」。为让无人值守 driver（runlogos）在 `--auto` 下自动执行它们，`next --auto` 新增 **`auto_execute`** 字段。

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `auto_execute` | boolean | 否 | `--auto` 下，当前停顿点是一个**已就绪、可在无人值守模式自动执行的 CLI 命令动作步骤**时为 `true`，并把 `command` 填为该具体命令。默认 `next`（无 `--auto`）**永不输出**此字段。 |

**置 `true` 的条件**（全部满足）：

1. `auto === true`；
2. 当前**未被阻塞**——不卡在未完成 overlay-added 节点（R2 安全闸）、且 `!blockedByLoop`（loop 未阻塞/未达上限）；
3. `proposal_step ∈ { ready-to-verify, verify-passed, deploy-done, smoke-passed, ready-to-smoke }`。

**伴随 `command` 填充**（这些步骤默认 `command:null`，`auto_execute` 时填具体命令）：

| proposal_step | command |
|---|---|
| `ready-to-verify` | `openlogos verify` |
| `ready-to-smoke` | `openlogos smoke` |
| `verify-passed` / `deploy-done` / `smoke-passed` | `openlogos archive <slug>` |

`action` / `detail` 同时改为「auto: 自动执行 …，无需人工确认」措辞。

**不置 `auto_execute`（保持人类确认 / 修复语义）**：

- 默认 `next`（无 `--auto`）——永不输出。
- **硬红线**：loop 达上限未收敛（`blockedByLoop` + `loop_state.escalated`）→ 由 §11.1 的 loop-exhausted gate 处理，**绝不** `auto_execute`（不放行未过测试代码）。
- `verify-failed` / `smoke-failed`——属「修复后重试」语义，非「就绪可执行」，不置。
- flow 门步骤（`ready-to-delta` / `ready-to-merge` / `ready-to-implement` / `ready-to-deploy`）——由 `gate_auto_passed` 表达，不走 `auto_execute`。

**语义**：`auto_execute === true` = 在无人值守 `--auto` 模式下，宿主 driver 被授权**立即执行 `command`、无需人类确认**。它是 `gate_auto_passed`（门放行）在「非门 CLI 命令步骤」上的对应物；二者正交、同一响应里至多一个为真。**消费方契约**：runlogos 等 driver 据 `auto_execute===true` + `command` 自动执行该命令；为 false / 缺省时按既有「提示人类授权」处理（半自动行为不变）。

---

## 12. `GATE_AUTO_PASSED` JSONL 审计 schema

`GATE_AUTO_PASSED` 是活跃提案目录下的 **JSONL 审计日志**：`logos/changes/<slug>/GATE_AUTO_PASSED`。

- **审计不是状态源**：默认 `next`（无 `--auto`）与 `status` **忽略**该文件、绝不因其存在而让默认 `next` 自动越过 gate；此处「不改变」仅指**不因 `GATE_AUTO_PASSED` 越过 gate**——`next` 的 base data 仍按当前契约输出（S28 起可能含 `next_node`）。
- **plan gate 的状态源是 `PLAN_APPROVED`**：`plan-exit` auto 放行时除追加审计外，还必须写入 `PLAN_APPROVED` marker；后续状态推进由该 marker 或实际 delta 产出驱动，不由审计行驱动。
- **slice gate 的状态源是 `SLICES_APPROVED`（split-slice-planner-stage）**：`slice-exit` auto 放行时除追加审计外，还必须写入 `SLICES_APPROVED` marker；后续状态推进由该 marker 或实际 `[code]` 全部勾选驱动，不由审计行驱动。
  > **auto-full-unattended 说明**：全自动盖章/发布红线步骤（`verify` / `smoke` / `archive` / `git push`）**不**写 `GATE_AUTO_PASSED`——它们无 flow gate、由指令文本授权宿主 driver 自行执行，审计落在各步既有 marker（`VERIFY_PASS` / `SMOKE_PASS` / `DEPLOY_DONE`）与提案归档动作上。`GATE_AUTO_PASSED` 仅记录可跳 flow 门（plan/spec/slice/deliver）的放行。
- **追加策略**：处于可跳 gate 且本次实际放行时追加一行。`plan-exit` 第一次放行后前沿离开 `ready-to-delta`，重复 `next --auto` 不得再追加同一 `plan-exit` 审计；`slice-exit` 第一次放行后前沿离开 `ready-to-implement`（已存在 `SLICES_APPROVED`），重复 `next --auto` 不得再追加同一 `slice-exit` 审计；`ready-to-merge` / `ready-to-deploy` 等未被本命令消费的 gate 仍保留既有 append-only 审计轨迹。

每行 schema：

```jsonc
{ "gate_id": "plan-exit", "proposal_step": "ready-to-delta", "timestamp": "2026-06-25T08:01:12Z" }
```

`slice-exit` 放行行示例：

```jsonc
{ "gate_id": "slice-exit", "proposal_step": "ready-to-implement", "timestamp": "2026-06-30T08:01:12Z" }
```

字段说明：

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `gate_id` | string | 是 | 被本次 `--auto` 放行的可跳 flow 门 id（`plan-exit` / `spec-exit` / `slice-exit` / `deliver-entry`） |
| `proposal_step` | string | 是 | 放行前的 proposal_step；`plan-exit` 应记录 `"ready-to-delta"`、`slice-exit` 应记录 `"ready-to-implement"` |
| `timestamp` | string | 是 | ISO 时间戳 |

## 13. `LOOP_ITERS` JSONL 账本 schema

`LOOP_ITERS` 是 loop 真迭代的**迭代账本**（append-only JSONL），由 `openlogos verify` 在 **loop 激活时**追加。

- **路径**：launched = `logos/changes/<slug>/LOOP_ITERS`（提案级 episode）；initial = `logos/resources/verify/LOOP_ITERS`（项目级）。
- **写入责任与时机**：由 **CLI 主进程**在**算出 gate 结果（PASS/FAIL）之后、不依赖 guard 的共享路径**追加（**非 pre-run 命令写**，免 sandbox 白名单）；
  `result` 取**沙箱降级后的最终** gate 结果。**配置类早退**（`NO_TEST_RESULTS` / `NO_TEST_CASES` / `PROJECT_NOT_INITIALIZED`）
  **不计为一次迭代、不写**。未激活（builtin `max_iters:1`）时不写（零副作用）。
- **launched 额外写 `VERIFY_PASS`/`VERIFY_FAIL` marker + 写账本；initial 不进 guard 块、只写 `LOOP_ITERS`**。

每行 schema：

```jsonc
{ "iter": 2, "node": "verify", "result": "fail", "module": "core", "timestamp": "2026-06-20T20:31:07Z" }
```

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `iter` | number | 是 | 本轮序号 = **同 `module` 已有行数 + 1**（按 module 过滤计数，**非整文件总行数**），与读取侧 `loop_state.iteration` 对齐 |
| `node` | string | 是 | 求值节点，本切片恒为 `"verify"` |
| `result` | string | 是 | `"pass"`（测试绿）\| `"fail"`（未绿/沙箱降级 FAIL）|
| `module` | string | 是 | 该轮归属模块；读取侧按 `module` 过滤（避免 initial 项目级账本多模块串号）|
| `timestamp` | string | 是 | ISO-8601 |

- **module 来源**：launched = `guard.module`；initial 单模块 = 该唯一模块；**initial 多模块** = verify 为项目级单次运行、无法归属 →
  **不写账本、loop 视为未激活**（本切片已知不支持）。launch 后 initial 账本仅历史产物，launched 派生只读提案目录账本。
- **状态回退**：verify 再次 FAIL 沿用现有行为清除 `VERIFY_PASS` 及下游 `DEPLOY_DONE`/`SMOKE_*` → implement loop 重新打开；账本续写、`converged` 反映最后一次。

## 自动流程韧性诊断 JSON 契约

### 12. 自动流程诊断字段

`status` / `next` / `verify` 的 JSON 输出可包含 `automation_diagnostic`，供 RunLogos / driver 消费。

```json
{
  "automation_diagnostic": {
    "reason": "global-verify-failed",
    "completion_state": "slice_done_global_verify_failed",
    "failed_tests": ["UT-S05-10c"],
    "required_test_ids": ["UT-S32-19"],
    "validated_artifacts": ["cli/src/lib/flow-derive.ts"],
    "missing_artifacts": [],
    "suggested_next_node": "code",
    "human_action_required": false,
    "remediation": "全量 verify 仍失败，基于 failed_tests 派发 repair/code。"
  }
}
```

### 字段说明

| 字段 | 类型 | 说明 |
|---|---|---|
| `reason` | string | 结构化失败原因 |
| `completion_state` | string | dispatch 完成状态分层 |
| `failed_tests` | string[] | 全量 verify 失败测试 |
| `required_test_ids` | string[] | 当前切片要求覆盖的测试 ID |
| `validated_artifacts` | string[] | 已确认存在且在范围内的 artifacts |
| `missing_artifacts` | string[] | 缺失或无法验证的 artifacts |
| `suggested_next_node` | string | 建议下一节点，如 `code`、`plan-slices`、`verify` |
| `human_action_required` | boolean | 是否必须人工介入 |
| `remediation` | string | 可行动修复说明 |

### 原因枚举

- `artifact-missing`
- `artifact-out-of-scope`
- `focused-tests-missing`
- `reporter-missing`
- `global-verify-failed`
- `driver-cannot-validate-artifacts`
- `no-progress`

### 兼容规则

- 既有 `proposal_step` / `next_node` 字段保持兼容。
- 默认文本输出可摘要诊断；JSON 输出必须保留机器字段。
- `claimed-done-but-unverified` 若保留，仅作为兼容别名，不得替代 `reason`。

> **auto-full-unattended 注**：本提案曾设想引入 `AUTO_MODE` 运行域 marker 让 PreToolUse guard 放行 `git push`，后经实测证伪——guard 的安全白名单（`plugin/bin/guard-check` `BASH_SAFE_PATTERNS`）本就含 `^git push`，从不拦截，故该 marker 多余、未引入。全自动下 `git push` 的「自动发起」纯由生成的指令文本授权宿主 driver 承载（见 §11 范围边界第 2 层）。

## 12.1 `automation_diagnostic` 前沿作用域

`automation_diagnostic` 分为两类输出：

- **执行结果诊断**：`openlogos verify --format json` 可在本次 verify 结果中输出 `automation_diagnostic`，用于解释当前验收失败、缺失 reporter、缺失 focused tests 或全量失败原因。
- **可驱动前沿诊断**：`openlogos status --format json` / `openlogos next --format json` 只有在当前活跃提案前沿属于实现/验证闭环时，才可输出会改变下一步动作的 `automation_diagnostic`，即带有 `reason:"global-verify-failed"`、`suggested_next_node:"code"` 或等价 repair 语义、`human_action_required:false` 的诊断。

实现/验证闭环前沿仅包括：

- `proposal_step=="coding"`；
- `proposal_step=="ready-to-verify"` 且 implement loop 已进入过代码实现阶段；
- `proposal_step=="verify-failed"`；
- implement loop 未收敛、未达上限并需要重新派发 `code` / repair 的状态。

以下前沿不得被历史 verify 失败、历史 `test-results.jsonl`、历史 `acceptance-report.md` 或上一轮提案残留的 `automation_diagnostic` 覆盖为 repair/code 建议：

- `writing`
- `ready-to-delta`
- `delta-writing`
- `ready-to-merge`
- `merge-generated`
- `ready-to-implement` 且 `plan-slices` 未完成或正停在 `slice-exit`
- `ready-to-deploy`
- `deploy-done`
- `ready-to-smoke`
- `smoke-passed`

在上述非实现/验证前沿，`status` / `next` 可以省略 `automation_diagnostic`，也可以输出不改变 flow 前沿的只读诊断；但不得输出 `suggested_next_node:"code"` / `"verify"`，不得把 `action` 改为 repair/code，不得清空当前 gate 或命令步骤本应返回的 `command`。

## 11.3 `ready-to-merge --auto` 与 stale diagnostic 的命令保留

当活跃提案处于 `ready-to-merge`，且调用 `openlogos next --auto --format json` 时，即使工作区存在历史 verify 失败证据或 stale `automation_diagnostic`，响应仍必须保留 spec 出口门的自动放行语义：

- 顶层或模块级 `proposal_step` 为 `"ready-to-merge"` 或本次 gate 响应对应的 spec 出口前沿；
- `gate_id=="spec-exit"`；
- `skippable===true`；
- `gate_auto_passed===true`；
- `command=="openlogos merge <slug>"` 出现在既有契约定义的顶层和 / 或 `modules[].active_change.command` 位置；
- `action` / `detail` 表达 merge 可执行，而不是 repair/code；
- 不写 `PLAN_APPROVED`、不写 `SLICES_APPROVED`；
- 不得因 `global-verify-failed` 将 `command` 置为 `null`。

该规则同样适用于多模块输出：模块级活跃提案的 command 不得被非当前前沿的 `automation_diagnostic` 清空。

## 3.13 no-delta spec-complete 与测试 ID 门禁 JSON 契约

### `spec-complete-required`

当活跃提案需要代码实现，但缺少 `SPEC_MERGED` / `MERGED` 时，`status` / `next` / `watch` 必须表达为 spec-complete 阻塞。

```json
{
  "proposal_step": "spec-complete-required",
  "active_change": {
    "code_required": true,
    "code_planning_diagnostic": {
      "reason": "no_delta_spec_marker_missing",
      "remediation": "run openlogos merge <slug> to write SPEC_MERGED"
    }
  }
}
```

约束：

- 不得返回 `next_node.id=="plan-slices"`；
- 不得返回 `next_node.id=="code"`；
- 不得返回 `next_node.id=="verify"`；
- `next --auto` 不得把该状态当作 skippable gate。

### `test-id-required`

当活跃提案已完成 spec-complete 且需要代码实现，但缺少真实测试 ID 时，`status` / `next` / `watch` 必须表达为测试 ID 阻塞。

```json
{
  "proposal_step": "test-id-required",
  "active_change": {
    "code_required": true,
    "code_planning_diagnostic": {
      "reason": "code_change_requires_real_test_ids",
      "remediation": "add or reference real UT/ST/SMOKE IDs before plan-slices"
    }
  }
}
```

约束：

- 不得返回 `next_node.id=="plan-slices"`；
- 不得写入 `SLICES_APPROVED`；
- 不得输出 `gate_auto_passed:true`；
- 不得进入 implement loop repair。

### `reason` 取值

| reason | 含义 | 建议处理 |
|---|---|---|
| `no_delta_spec_marker_missing` | 代码提案缺少 spec-complete marker | 执行 `openlogos merge <slug>`；无 delta 时写 no-delta `SPEC_MERGED` |
| `code_change_requires_real_test_ids` | 代码提案缺少真实测试 ID | 补充测试资源或显式声明复用真实 UT/ST/SMOKE ID |

### `SPEC_MERGED` 内容

no-delta merge 写入的 `SPEC_MERGED` 建议为：

```json
{
  "type": "no_delta_spec_complete",
  "reason": "pure-code proposal has no spec delta",
  "completed_at": "..."
}
```

## product_type 迁移相关 JSON 契约（proposal-ui-ux-first）

> **背景（F1 critical）**：存量已 `launched` 的 GUI 项目升级后不重跑 `init`/`adopt`，其
> `logos-project.yaml` 的 `modules[]` 普遍**缺 `product_type` 字段**。本节把「缺字段迁移入口」
> 与「回填结果」定义为机器可读契约，供 driver / RunLogos 精确发现待确认项并回填。
>
> **数据源与迁移语义权威**：`spec/logos-project.md`（`modules[].product_type` 是唯一事实源，
> 枚举 `web|desktop|mobile|cli|api|library|skills|service`，GUI 集合 = {`web`,`desktop`,`mobile`}，缺失=非 GUI 安全默认）。
> 本节只定义 **JSON 输出形态**（`status`/`next` 诊断信号、`module list` 字段、`set-product-type` 结果 envelope）。

### (1) `status` / `next` 缺字段诊断信号 `PRODUCT_TYPE_CONFIRMATION_REQUIRED`

`status` / `next` 的 success envelope 检测到**任一 `launched` 模块缺 `product_type` 字段**时，
在 `data` 顶层输出**可选诊断对象 `product_type_confirmation`**。它是 **warning（不阻断既有流程）**，
携带 `next_action` 指向 `openlogos module set-product-type`，并**列出全部缺字段的 module ids** 供精确回填。

**Schema（挂 `status` / `next` 的 `data` 顶层）**：

```jsonc
{
  // ... 既有 status / next data 字段 ...
  "product_type_confirmation": {
    "signal": "PRODUCT_TYPE_CONFIRMATION_REQUIRED",
    "level": "warning",                      // 恒为 warning：不阻断，仅暴露待确认项
    "missing_module_ids": ["web", "admin"],  // 缺 product_type 的 launched module id 列表（保持 modules[] 内出现顺序）
    "next_action": {
      "command": "openlogos module set-product-type",
      "enum": ["web", "desktop", "mobile", "cli", "api", "library", "skills", "service"],
      "gui_enum": ["web", "desktop", "mobile"],
      "hint": "为每个缺字段 launched 模块显式设置 product_type；缺字段前一律按非 GUI 处理（安全默认）"
    }
  }
}
```

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `product_type_confirmation` | object \| 省略 | 否 | 见「出现与省略规则」。仅当存在缺字段的 launched 模块时输出 |
| `product_type_confirmation.signal` | string | 是（对象出现时）| 恒为 `"PRODUCT_TYPE_CONFIRMATION_REQUIRED"` |
| `product_type_confirmation.level` | string | 是 | 恒为 `"warning"`（不阻断） |
| `product_type_confirmation.missing_module_ids` | string[] | 是 | 缺 `product_type` 的 **launched** module id 列表；非空、去重、按 `modules[]` 出现顺序（golden 确定性）|
| `product_type_confirmation.next_action.command` | string | 是 | 恒为 `"openlogos module set-product-type"` |
| `product_type_confirmation.next_action.enum` | string[] | 是 | 全部合法枚举值（固定顺序 = `["web","desktop","mobile","cli","api","library","skills","service"]`；扩展只允许尾部追加，既有前缀顺序不变）|
| `product_type_confirmation.next_action.gui_enum` | string[] | 是 | GUI 子集 `["web","desktop","mobile"]` |
| `product_type_confirmation.next_action.hint` | string | 否 | 面向 driver / UI 的短提示 |

**挂载位置（module-aware，与既有 overlay/loop 字段挂载同构）**：
- `missing_module_ids` 是**项目级聚合**（跨所有 launched 模块的缺字段并集），故 `product_type_confirmation`
  **挂 `data` 顶层**（不挂 `modules[].active_change`，因缺字段与是否有活跃提案无关）。
- `next --format json` 的 base data 与 `status` 同构挂顶层 `product_type_confirmation`；
  `watch` 的 `data` 与 `status` 同构，继承同一出现 / 省略规则。

**出现与省略规则（零漂移边界）**：
- `product_type_confirmation` **仅当**存在 **≥1 个 launched 模块缺 `product_type` 字段**时输出；
  否则**整个对象省略**（不输出 `missing_module_ids:[]`）。
- 由此**所有 launched 模块均已显式设置 `product_type` 的项目**、以及**无 launched 模块的 initial 项目**——
  其 `status` / `next` JSON **逐字节不变**，既有 golden 不漂移。
- **确定性**：`missing_module_ids` 按 `modules[]` 出现顺序枚举缺字段模块，同一 `logos-project.yaml` 下输出稳定，golden 可钉。

**消费契约（安全默认不因诊断改变）**：
- 该信号**只暴露待确认项，绝不隐式升级为 GUI**：缺字段模块在**显式设置前仍按非 GUI 处理**
  （`ui_impact` 恒 `false`、不注入 overlay）。
- `next --auto` 检测到缺字段时**照常输出本诊断对象**（不阻断推进、不猜测升级），供 driver 暴露 next action；
  仅在经 `set-product-type` / `module add` 显式配置 GUI 枚举后才注入 overlay（红线，见 `spec/logos-project.md` §4）。

### (2) `openlogos module list --format json` 每模块新增 `product_type`

修订 §7.2 / §7.3：`module list` 的 `data.modules[]` 每项**新增可选字段 `product_type`**，
让消费方无需另读 `logos-project.yaml` 即可判定 GUI / 非 GUI。

**修订后 Schema（data 部分）**：

```jsonc
{
  "modules": [
    {
      "id": "web",
      "name": "Web 控制台",
      "lifecycle": "launched",
      "product_type": "web"       // 缺失时该键省略（不物化 null）——见向后兼容
    },
    {
      "id": "api",
      "name": "后端服务",
      "lifecycle": "launched",
      "product_type": "api"
    },
    {
      "id": "legacy",
      "name": "历史模块",
      "lifecycle": "launched"
      // 无 product_type 键：存量未回填模块 → 消费方按「缺失=非 GUI 安全默认」处理
    }
  ]
}
```

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `modules[].product_type` | string \| 省略 | 否 | 模块产品类型枚举（`web`/`desktop`/`mobile`/`cli`/`api`/`library`/`skills`/`service`）。**`logos-project.yaml` 中该模块无 `product_type` 字段时，本键整体省略（不输出 `null`）**，与源 YAML 一一对应 |

**向后兼容（省略而非 null）**：
- **字段缺失即省略**：源 `modules[].product_type` 不存在时，JSON **不输出该键**（不物化 `product_type:null`）。
  消费方语义：**键缺失 == 非 GUI 安全默认**（与 `spec/logos-project.md`「缺失=非 GUI」一致）。
- 由此**全部模块均未回填 `product_type` 的存量项目**，其 `module list --format json` 输出与本特性前
  **逐字节一致**（既有 §7 golden 不漂移）；仅已显式设置的模块多出一个 `product_type` 键。
- **golden 稳定性**：某模块是否出现 `product_type` 键，**确定性地**取决于源 YAML 是否含该字段——
  「缺字段 = 非 GUI」时 diagnostic（§1）出现 / 本字段省略，二者互为对照且可钉 golden。

### (3) `openlogos module set-product-type --format json` 结果 envelope

`openlogos module set-product-type <module-id> <enum> --format json` 走通用信封
（`command: "module set-product-type"`）。

**成功（写入 / 更新）** — success envelope `data`：

```json
{
  "command": "module set-product-type",
  "version": "0.5.9",
  "timestamp": "2026-07-10T12:00:00.000Z",
  "data": {
    "module_id": "web",
    "product_type": "web",
    "is_gui": true,
    "changed": true,
    "overlay_sync_hint": "openlogos sync"
  }
}
```

**成功（幂等 no-op，值与当前相同）** — `changed:false`，仍为成功（退出码 0）：

```json
{
  "command": "module set-product-type",
  "version": "0.5.9",
  "timestamp": "2026-07-10T12:00:00.000Z",
  "data": {
    "module_id": "web",
    "product_type": "web",
    "is_gui": true,
    "changed": false,
    "overlay_sync_hint": null
  }
}
```

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `data.module_id` | string | 是 | 被设置的 module id |
| `data.product_type` | string | 是 | 设置后的 product_type 枚举值 |
| `data.is_gui` | boolean | 是 | 是否 ∈ GUI 集合 {`web`,`desktop`,`mobile`} |
| `data.changed` | boolean | 是 | 是否真正发生写入；幂等 no-op（值未变）为 `false`，仍成功 |
| `data.overlay_sync_hint` | string \| null | 是 | 设为 GUI 枚举且**新使项目含 GUI 模块**时提示 `"openlogos sync"`；否则 / no-op 时为 `null`。仅提示，`set-product-type` 本身不动 `launched.yaml` |

**错误** — 走通用错误 envelope（见 §6，输出到 stderr、非零退出）；新增错误码：

| 错误码 | 说明 |
|--------|------|
| `INVALID_PRODUCT_TYPE` | `<enum>` 非合法枚举；`message` **必须列出全部合法枚举**（`web`/`desktop`/`mobile`/`cli`/`api`/`library`/`skills`）|
| `MODULE_NOT_FOUND` | `<module-id>` 不在 `logos-project.yaml` 的 `modules[]`。**语义收窄（fix-module-cmd-yaml-error-handling）**：仅在「yaml 正常解析或已恢复出 modules，且 modules 中确实没有该 id」时使用；yaml 解析失败一律走 `PROJECT_YAML_UNPARSABLE` / `PROJECT_YAML_DEGRADED_WRITE_REFUSED`（见 §7.4），禁止折叠 |
| `MISSING_ARGUMENT` | 缺 `<module-id>` 或 `<enum>`（usage error），`message` 含用法串 |
| `PROJECT_YAML_UNPARSABLE` | `logos-project.yaml` 解析失败且 AST 恢复不出 `modules`（见 §7.4） |
| `PROJECT_YAML_DEGRADED_WRITE_REFUSED` | 读取走了 AST 恢复路径（降级态），拒绝写回（见 §7.4） |

**非法枚举错误示例**：

```json
{
  "command": "module set-product-type",
  "version": "0.5.9",
  "timestamp": "2026-07-10T12:00:00.000Z",
  "error": {
    "code": "INVALID_PRODUCT_TYPE",
    "message": "非法的 product_type：frontend。合法枚举：web | desktop | mobile | cli | api | library | skills（GUI 集合 = web / desktop / mobile）"
  }
}
```

**未知 module 错误示例**：

```json
{
  "command": "module set-product-type",
  "version": "0.5.9",
  "timestamp": "2026-07-10T12:00:00.000Z",
  "error": {
    "code": "MODULE_NOT_FOUND",
    "message": "未知模块：payments。当前已注册模块：web、api、tooling"
  }
}
```

**契约不变量**：
- 任何错误分支**不得写入** `logos-project.yaml`（非法枚举 / 未知 module / 缺参一律零副作用）。
- `set-product-type` **仅改 `modules[].product_type`**，不注入 / 移除 overlay；overlay 收敛仍由 `sync` 幂等负责
  （见 `spec/logos-project.md` §5），`overlay_sync_hint` 只是引导。
- 成功 envelope 的 `is_gui` 由 `product_type ∈ {web,desktop,mobile}` 派生，供消费方直接判定，无需自行维护 GUI 集合。

## 3.15 `openlogos change-lint --format json`（change-lint-shift-left S35）

### 用法

```bash
openlogos change-lint [--slug <slug>] [--format json]
```

无 `--slug` 时取 guard 活跃提案。**遵守 §1.2 通用信封，无裸 JSON 例外。** 默认（无 `--format json`）为人读文本输出，不输出 JSON；本节契约仅约束 `--format json`。

### 成功态（检查完成，无论 pass 与否）→ stdout success envelope

```json
{
  "command": "change-lint",
  "version": "<cli version>",
  "timestamp": "<RFC 3339>",
  "data": {
    "slug": "change-lint-shift-left",
    "pass": false,
    "violations": [
      {
        "code": "tasks_code_header_missing",
        "path": "logos/changes/change-lint-shift-left/tasks.md",
        "message": "需代码的提案缺少 ## [code] 标题",
        "fix_hint": "在 tasks.md 保留空 `## [code] 代码实现` 标题（切片由 merge 后 slice-planner 填写）",
        "flow_reason": "tasks-code-section-missing"
      },
      {
        "code": "code_change_requires_real_test_ids",
        "path": "logos/changes/change-lint-shift-left/tasks.md",
        "message": "需代码的提案在当前证据等级下无可采信的 UT/ST/SMOKE ID",
        "fix_hint": "在 tasks.md 的 [delta] 规划测试规格 delta，或在 proposal.md 的「## 复用测试 ID」小节按固定语法列出已存在的具体 ID（如 UT-S09-02）",
        "flow_reason": "code_change_requires_real_test_ids"
      },
      {
        "code": "deployment_decision_conflict",
        "path": "logos/changes/change-lint-shift-left/proposal.md",
        "message": "proposal 声明需要部署，但 tasks.md 无 [deploy] section",
        "fix_hint": "在 tasks.md 增加 [deploy] section，或把 proposal.md 部署影响改为「否」",
        "flow_reason": "deployment_decision_conflict"
      }
    ]
  }
}
```

- `pass:true` → exit 0；`pass:false` → exit 2（检查红，可原地修复）。
- `violations[]` 四字段 `code` / `path` / `message` / `fix_hint` **全必填**；`flow_reason` 可选。
- **`flow_reason` 序列化契约（唯一形态）**：类型恒为 **string**，仅 L2/L3/L5 三个 code 携带（其余 code 不得出现该字段）。取值见下表；L5 的值固定为字符串 `"deployment_decision_conflict"`（即源字段**名**——其源 `resolveProposalDeploymentDecision().deployment_decision_conflict` 本身是 boolean，但 `flow_reason` **不序列化布尔值**，下游按 `code` 定位、按该字符串名回查源字段）。上方三例即 L2/L3/L5 的规范 JSON。
- `path` 相对**项目根**；**排序（全序，含最终 tie-break）**：①检查项 L1→L7；②`path` 字典序；③**源位置出现序**（同文件多条违规按源行号/声明行出现顺序，如复用清单逐行违规）；④`code` 字典序；⑤`message` 字典序。同输入必得同序列（稳定排序承诺）。全过时 `violations: []`（空数组必在，不省略）。

### 操作错误 → stderr error envelope，exit 1

`makeErrorEnvelope("change-lint", <code>, <message>)`；操作错误码（与 violation code 分池）：`not_initialized` | `no_active_proposal` | `slug_not_found` | `slug_invalid` | `module_unresolved`（提案模块归属无法唯一解析或不存在于 `logos-project.yaml`——module-aware 判据〔L7〕缺输入，fail-closed 不完成检查）| `artifact_unreadable`（提案产物读取失败的通用码——`proposal.md` / `tasks.md` / delta 文件任一不可读，`message` 必须含具体文件路径）。

**读取顺序与终止红线**：命令按 **`logos/logos.config.json` 存在性探测（所有分支的第一步；缺失 → `not_initialized`，此时不读 guard 及任何后续产物）** → guard → slug 解析/containment → `proposal.md`（含 module resolver）→ `tasks.md` → `deltas/**` 的顺序读取；操作错误的判定**允许其判定所必需的最小读取**（如 `module_unresolved` 需先读 proposal.md 与 guard），红线是**错误一旦确定即终止**——不再读取任何其它产物、不调用任何检查项、不产生第二份输出。未初始化目录**必得** `not_initialized` 而非 `no_active_proposal`（顺序保证，ST-S35-03b 锚定）。

### `violations[].code` 闭合枚举（`ChangeLintViolationCode`，26 码）

| 检查项 | code | flow_reason（string，可选） |
|--------|------|---------------------------|
| L1 | `tasks_sections_unparsable` | — |
| L2 | `tasks_code_header_missing` | `"tasks-code-section-missing"`（`CodePlanningDiagnostic.reason` 枚举成员） |
| L3 | `code_change_requires_real_test_ids` | `"code_change_requires_real_test_ids"`（`ProposalBlockReason` 枚举成员） |
| L4 | `delta_missing_section_marker`、`delta_template_skeleton` | — |
| L5 | `deployment_decision_conflict` | `"deployment_decision_conflict"`（源字段名；源字段类型 boolean） |
| L6 | `delta_path_invalid` | — |
| L7（既有 checker 13 码） | `design_system_mode_invalid`、`no_pages_declared`、`prototype_path_traversal`、`prototype_basename_invalid`、`prototype_basename_duplicate`、`prototype_missing`、`prototype_extra`、`prototype_empty`、`design_system_missing`、`design_system_invalid`、`design_system_empty`、`fallback_reason_missing`、`fallback_token_forged` | — |
| L7（新增结构 3 码） | `ui_declaration_missing`、`ui_declaration_unparsable`、`ui_impact_not_boolean` | — |
| L8（S37 守恒 3 码） | `delta_implicit_id_removal`、`delta_removed_unknown_id`、`delta_section_anchor_unresolvable` | — |

该表为**唯一枚举源**：实现以导出的闭合 TypeScript union/常量表承载，禁开放字符串；下游消费方遇表外 code 应按契约违约处理（保守模式）。

### 解析语义

- 下游 driver 按 exit code 三分流：0 交付合格；2 读 `data.violations` 逐条生成修复动作（`fix_hint` 可直接进修复提示词）；1 读 stderr envelope 的 `code` 排障——「可原地修复的检查红」与「命令未完成检查」由此稳定区分。
- `--help` 的全局 `--format json` 支持列表同步收录 `change-lint`。

### L8 条目守恒检查项登记（merge-conservation-archive-audit S37）

- **检查项**：L8 条目守恒（delta 条目级隐式删除拦截）。对每个目标为带稳定 ID 条目规格的 `.md` delta，**逐触及章节、按结构化归属**对账：
  - **结构化归属**：ID 的存在 / 保留 / 点名只认结构位置（测试表 ID 首列、`## SXX:` 标题与场景表行首列、标题行节号——多级数字 + 可选直接字母后缀或末级点分字母的完整 token，`2.29.1` 与 `2.29.2`、`2.19.A` 与 `2.19.B` 均为不同 ID）；散文提及、非 ID 列单元格、代码围栏引用一律不计。ID 类别经 ID 模式注册表统一定义。
  - `delta_implicit_id_removal`：锚定章节既有结构化 ID 未在同锚 MODIFIED 新内容的结构位置保留、未被同锚 `REMOVED-ITEMS` 点名（每行 `- <ID> — <删除原因>`）、也未随整节 `REMOVED` 删除 → 每 ID 一条；REMOVED-ITEMS 缺同锚 MODIFIED 配对亦按本码报出（点名无物质载体）。
  - `delta_removed_unknown_id`：REMOVED-ITEMS 点名的 ID 不属于其锚定章节的既有结构化 ID 集合（含拼写不存在与跨章节点名两种形态）。
  - `delta_section_anchor_unresolvable`：段标记章节锚（单段或标题路径 `父级 > 目标`）在目标主文档解析到 0 个或 ≥2 个章节（fail-closed，诊断区分 not-found / ambiguous 并列候选位置；禁止取第一个命中或合并同名章节）。
  - 目标主文档不存在（全新文档）跳过守恒。
- **排序**：violations 稳定排序扩展为 L1→L8 + path 字典序，同 path 按源位置出现序 tie-break（既有规则延伸，L8 排 L7 之后）。
- **fix_hint 语义**：`delta_implicit_id_removal` 给出双修复路径（补回同锚 MODIFIED 块结构条目 / 补充同锚 REMOVED-ITEMS 点名行）；`delta_removed_unknown_id` 提示核对 ID 拼写或锚定正确章节；`delta_section_anchor_unresolvable` 提示改用标题路径锚并列出候选章节。
- **消费点同判据**：`openlogos merge` 打包调用同一判据函数，任一违规即非零退出、不生成 `MERGE_PROMPT.md`、不写任何 marker（无 stdout JSON envelope 变更——merge 仍为文本命令）。
- **阶段感知**：plan 段无 delta 时 L8 空集通过（「产出多少查多少」，与 L4/L6 同口径）。
- 只读性、envelope 结构、exit code 三分流（0/2/1）均与 §3.15 既有契约一致，L8 仅新增检查维度。



> 归属 `## 3.15 openlogos change-lint --format json`；为 change-lint JSON 补充**警告通道**的权威机器契约（delta-r1 F4）。与既有 `violations[]`（失败性、恒在场空数组）正交——warning 是**提醒**、不影响 `pass` / exit code。**采用 ADDED 子节而非 MODIFIED 整个 §3.15**，以免整节替换触发 L8 守恒对既有枚举表 / 解析语义子节的携带负担；本子节只新增 `warnings[]` 定义，不改 §3.15 既有字段。

### change-lint warnings[]（S38 决策记录提示）

- **出现 / 省略规则（零漂移）**：`data.warnings` **仅在非空时出现**；无 warning 时**整个字段省略**（不是 `[]`）。这保证「无决策章节 / 无 warning」时 `change-lint --format json` 输出与本字段引入前**逐字节一致**（UT-S38-03 / ST-S38-02 锚定的零回归）。⚠ 注意与 `## 3.10` `flow show` 的 `warnings[]`（恒在场、空为 `[]`）语义**不同**——那是 flow 命令的既有契约，此处是 change-lint 命令的新契约，二者各自独立、互不改动。
- **item 闭合字段**：`warnings[]` 每项恰含 `code`（string）、`message`（string）、`fix_hint`（string）三字段全必填；**不含** `path`（决策记录 warning 是提案级、非文件行级；未来若需文件级 warning 再于本契约扩字段）。
- **稳定排序（全序）**：`warnings[]` 按 ①`code` 字典序 ②`message` 字典序 排序；同输入必得同序列（重复运行逐字节一致）。
- **与 `pass` / exit code 正交**：warning **不改变** `pass` 与 exit code——`pass` 仅由 `violations[]` 是否为空决定（`pass:true`→exit 0；`pass:false`→exit 2）。仅有 warning、无 violation 时 `pass:true`、exit 0、`violations:[]`（空数组仍必在，语义不变）、`warnings:[…]` 出现。
- **warning 与 violation 并存 envelope**：二者同时存在时，`violations[]`（`pass:false`、exit 2）与 `warnings[]` **并列输出、各自独立排序、互不混入**；消费方按 exit code 走既有三分流，`warnings[]` 仅作附加提醒读取，不参与 exit code 判定。
- **闭合枚举分池**：warning code（如 `decision_record_section_without_delta`）**不进** `ChangeLintViolationCode` 闭合枚举（该枚举仍为失败性 violation 专用，26 码不变）；warning code 是独立命名空间。

示例（仅有决策 warning、无 violation）：

```json
{
  "command": "change-lint",
  "data": {
    "slug": "add-oauth-provider",
    "pass": true,
    "violations": [],
    "warnings": [
      {
        "code": "decision_record_section_without_delta",
        "message": "proposal 含「已确定的设计决策」章节，但 [delta] 未规划 deltas/decisions/ 产出",
        "fix_hint": "补 deltas/decisions/<module>-DXX-<slug>.md 决策记录 delta，或移除该决策章节"
      }
    ]
  }
}
```

## 3.16 `openlogos impact --format json`（ci-change-impact-contract S36）

### 用法

```bash
openlogos impact --base <rev> --head <rev> [--format json]
git diff --no-relative --name-status -z <base> <head> | openlogos impact --stdin [--prefix <dir/>] [--format json]
```

- `--base/--head` 模式：CLI 内部安全解析修订（词法拒 option-like → `git rev-parse --verify --end-of-options <rev>^{commit}` 解析完整 OID → `git diff --no-relative --name-status -z` 只收规范化 OID；**显式 `--no-relative` 中和仓库/用户 `diff.relative=true` 配置**，保证输出为 top-level 坐标、不裁剪项目前缀外变更），并经 `git rev-parse --show-prefix` 自动取得项目前缀（monorepo 兼容）。
- `--stdin` 模式：消费管道输入的同格式字节流，完全不依赖 git；`--prefix <dir/>` 显式声明项目前缀，缺省 = 输入已是项目根相对；调用方须保证字节流为 top-level 坐标（示例统一带 `--no-relative`）。`--prefix` 仅 `--stdin` 模式合法。
- 供 `--help` 全局 `--format json` 支持列表同步收录 `impact`。

### JSON Schema（data 部分）

```jsonc
{
  "schema_version": "openlogos-change-impact.v1",
  "lifecycle_only": false,
  "files": [
    { "status": "R", "path": "logos/changes/archive/20260801-x/proposal.md", "old_path": "logos/changes/x/proposal.md", "class": "lifecycle" },
    { "status": "M", "path": "cli/src/index.ts", "old_path": null, "class": "external" }
  ],
  "non_lifecycle_paths": ["cli/src/index.ts"],
  "operations": ["archive"],
  "changes": ["x"],
  "reasons": ["non-lifecycle path: cli/src/index.ts"]
}
```

### 字段说明

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `schema_version` | string | 是 | 固定 `"openlogos-change-impact.v1"`；字段只增不改，破坏性变更升 v2 并保留 v1 过渡期 |
| `lifecycle_only` | boolean | 是 | **唯一决策字段**：`true` 当且仅当变更集非空、全部记录解析成功、每个文件（R/C 含双侧）均为 `lifecycle` class；一切不确定输入（未知状态字母、解析失败、空 diff、空输入）fail-closed 为 `false` |
| `files` | array | 是 | 逐文件分类结果（顺序与输入流一致） |
| `files[].status` | string | 是 | 规范化单字母 `A` / `M` / `D` / `R` / `C`（相似度后缀已剥除） |
| `files[].path` | string | 是 | 新路径，**原始输入坐标**（不剥项目前缀） |
| `files[].old_path` | string \| null | 是 | 旧路径（仅 R/C），其余 `null`；原始输入坐标 |
| `files[].class` | string | 是 | `"lifecycle"` / `"project"` / `"external"`（R/C 取双侧中更不安全一侧；分类坐标为剥除项目前缀后的项目根相对路径，契约见 `spec/change-impact.md`） |
| `non_lifecycle_paths` | array | 是 | 导致 `lifecycle_only: false` 的越界路径清单（原始输入坐标，确定性排序）；fail-closed 兜底触发时可为空、原因见 `reasons` |
| `operations` | array | 是 | 辅助展示：推断出的生命周期操作（如 `"archive"`）；不可推断时空数组；**CI 不得据其做部署决策** |
| `changes` | array | 是 | 辅助展示：涉及的提案 slug 列表；**CI 不得据其做部署决策** |
| `reasons` | array | 是 | 辅助展示：结论原因（越界路径、fail-closed 兜底原因等） |

### 解析语义

- **exit code**：0 = 判定完成（`lifecycle_only` 真假皆 0）；非零 = 操作错误。退出码不编码判定结论，CI 只读 `lifecycle_only`。
- 判定完成 → stdout success envelope；操作错误 → stderr error envelope（错误码见 §6.1：`IMPACT_GIT_DIFF_FAILED` / `IMPACT_INPUT_INVALID`）。默认（无 `--format json`）输出人读文本，stdout 无 JSON。
- **命名回归红线**：data 递归键集合必须恰为上表声明的键（全 snake_case，§1.1），不得出现未声明键（防实现内部 camelCase 类型名泄漏到 stdout）。
- 命令全程只读（项目内外零写入）；路径语义、坐标系与修订参数安全的权威声明见根 `spec/change-impact.md`。

## 切片验收与 manifest 恢复 JSON 契约

### 契约版本

本能力为 1.x 向后兼容增量，`data.contract.version` 升为 `1.1.0`，对应打包的 status、next 与 verify JSON Schema。消费方必须按 schema 校验 `output.data`；未知字段可忽略，未知枚举值或未知 manifest 主版本必须走保守分支。

### status/next slice_verification_state

处于多切片 slice/implement 阶段时，status 与 next 暴露同源对象：

```json
{
  "slice_verification_state": {
    "manifest_status": "valid",
    "verify_mode": "slice-checkpoint",
    "attempted_slice_id": "slice-02-runner",
    "confirmed_slice_ids": ["slice-01-manifest"],
    "eligible_test_ids": ["ST-S31-12", "UT-S31-28"],
    "pending_test_ids": ["ST-S31-13", "UT-S31-29"],
    "verify_scope": "owned"
  }
}
```

数组稳定排序；同一磁盘状态在 status/next 中逐字段同义。

`verify_scope`（slice-verify-efficient-mode，1.x 可选增量）：manifest 有效时为其冻结的 checkpoint 验收范围 `baseline` / `owned`（manifest 缺该字段时为 `baseline`）；manifest 缺失、非法、不受支持或判定器不适用时为 `null`。`owned` 时 `eligible_test_ids` 不含基线回归用例，宿主可据此只派发覆盖 eligible 的测试、调整派发提示词；final 的 eligible 仍为全部已定义用例。该字段只读自 manifest，status/next 不按当前配置重新判定。打包的 status / next JSON Schema 中 `sliceVerificationState` 已允许附加属性，新增字段不改变既有校验；消费方未识别该字段时按 `baseline` 语义保守处理。单切片 legacy、docs-only 或已越过 final 的兼容路径可省略整个对象。

### 恢复动作

manifest 缺失或可恢复失效时，next data 必须包含：

```json
{
  "reason": "test-slice-manifest-missing",
  "slice_verification_state": {
    "manifest_status": "missing",
    "verify_mode": null,
    "attempted_slice_id": null,
    "confirmed_slice_ids": [],
    "eligible_test_ids": [],
    "pending_test_ids": []
  },
  "next_node": {
    "id": "plan-slices",
    "name": "恢复测试—切片清单",
    "subflow_id": "slice",
    "skill": "slice-planner",
    "working_agent": null,
    "review_agent": null,
    "pre_script": null,
    "post_script": null,
    "dispatch": {
      "idempotent": true,
      "timeout_seconds": 900,
      "artifacts_hint": ["tasks.md", "TEST_SLICE_MANIFEST.json", "logos/resources/test/"]
    }
  }
}
```

稳定 reason 枚举：

- `test-slice-manifest-missing`
- `test-slice-manifest-invalid`
- `test-slice-manifest-stale`
- `test-slice-manifest-unsupported`
- `test-slice-assignment-ambiguous`

前三者可派发恢复；后两者保守阻塞并给出诊断，不自动覆盖。恢复态不得同时宣称 verify Gate FAIL，不写 marker 或 loop 行。

### LOOP_ITERS 扩展

新增可选字段 `verify_mode` 与 `attempted_slice_id`。checkpoint 失败两者分别为 `slice-checkpoint` 与非空稳定 ID；final 行为 `final` 与 null。旧行缺字段继续可读，但不能用于恢复新 manifest 的 attempted identity。

### 宿主消费规则

RunLogos 只消费 `reason`、`next_node`、`dispatch` 与状态对象，不读取 proposal/tasks 判完成。派发完成后必须重新调用 OpenLogos 获取 canonical 状态；相同恢复动作应按 idempotent 语义重投。未知字段忽略，未知 enum/schema 不能猜测为成功。

### 契约版本

status/next 响应出现 `plan_package`、`completion_issues` 或 dispatch `completion` 时，`data.contract.version` 必须为 `1.3.0`。字段只增不改；1.0.0～1.2.0 消费方按未知字段保守兼容。

### PlanPackageEvaluation

```json
{
  "schema": "openlogos/plan-package-evaluation@1",
  "contract_version": "1",
  "ready": false,
  "proposal": {"filled": false, "issues": []},
  "tasks": {
    "plan_filled": true,
    "code_required": true,
    "code_slices_filled": false,
    "issues": []
  },
  "issues": []
}
```

status/next 的模块级 `plan_state.plan_package` 承载完整对象；为便于旧 consumer 渐进迁移，`plan_state` 同时可投影 `completion_contract_version`、`completion_issues`、`proposal_filled`、`tasks_plan_filled`、`tasks_code_required`、`tasks_code_slices_filled`。投影存在时必须与对象逐字段一致。

### CompletionIssue

| 字段 | 必需 | 语义 |
|---|---|---|
| `code` | 是 | 稳定机器问题码 |
| `path` | 是 | 项目根相对路径 |
| `message` | 是 | locale 人读说明 |
| `fix_hint` | 是 | 可执行修复建议 |
| `section_id` | 否 | locale-independent section 语义 ID |
| `line` | 否 | 1-based 行号 |
| `actual` | 否 | 脱敏实际值 |
| `expected` | 否 | 期望值或 canonical 标题 |

首版问题码至少包含 proposal required section missing/duplicate/empty、placeholder remaining、change type invalid、deployment fields invalid、clarification invalid、tasks template remaining、code entry before spec-complete、code section missing。数组按共享 evaluator 顺序稳定输出。

### change-lint

检查成功但 L0 未通过仍使用 stdout success envelope、`data.pass=false`、exit 2，并携带 `data.plan_package`。L0 通过后才继续 L1～L9；最终 pass 必须与 plan_package.ready 等价。操作错误仍 stderr error envelope、exit 1。

### dispatch completion

`next_node.dispatch.completion`：

```json
{
  "command": "openlogos change-lint --slug fix-x --format json",
  "expected": {
    "/data/pass": true,
    "/data/plan_package/ready": true
  },
  "expected_proposal_step": "ready-to-delta"
}
```

`expected` 的 key 为 RFC 6901 JSON Pointer，value 为期望标量。未知 completion 字段允许忽略；无法执行或无法证明全部期望时不得报告完成。

### 等价、挂载与兼容

- 单模块 legacy 顶层与 `modules[]` 同构时，plan package 内容必须相同。
- 历史已越过 plan 的响应可省略新诊断或给 warning，但不得回退 proposal_step。
- 旧 CLI 无 completion contract 时，新宿主提示升级/sync，不解析 Markdown 猜测。

## 3.17 `state_inconsistency` 对账投影字段（lifecycle-failclosed-reconciliation）

`status` / `next`（以及复用 `collectStatusData` 的 `watch`）在检测到**活跃提案的事实矛盾**时输出的只读投影，供宿主面板呈现对账提示。它不改变任何既有字段的语义。

### 挂载位置

- `modules[].active_change.state_inconsistency`（权威位置）。
- legacy 单模块输出可回退顶层 `state_inconsistency`（与 `plan_state` 的回退规则同构）。
- 与 `plan_state`、`automation_diagnostic`、`merge_transaction`、`slice_transaction` 等既有只读投影**并列挂载**，互不覆盖。

### 出现条件

全部成立才出现：

1. 存在活跃提案；
2. `proposal_step === "ready-to-deploy"`（即 `DEPLOY_DONE` 缺失）；
3. 至少一项**矛盾的下游证据**在场（见 `evidence` 枚举）。

**零漂移边界**：不满足时该键**不出现**（不是输出 `null`）。既有 `status` / `next` golden 因此逐字不受影响。

### Schema

```jsonc
{
  "kind": "deploy_done_missing_with_downstream_evidence",
  "evidence": ["smoke_pass_marker_present", "deploy_tasks_all_checked"],
  "remediation": "openlogos deploy-done"
}
```

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `kind` | string | 是 | 矛盾类型。当前唯一取值 `deploy_done_missing_with_downstream_evidence`；未来新增取值时消费方按未知值保守处理（呈现但不据其自动动作） |
| `evidence` | string[] | 是 | 非空、去重、**按固定顺序**输出的证据枚举（顺序：`smoke_pass_marker_present` → `smoke_fail_marker_present` → `deploy_tasks_all_checked`），保证同一磁盘事实下输出稳定可 golden |
| `remediation` | string | 是 | 一条可直接执行的补救命令；当前恒为 `"openlogos deploy-done"` |

`evidence` 取值：

| 值 | 磁盘事实 |
|---|---|
| `smoke_pass_marker_present` | 提案目录存在 `SMOKE_PASS` |
| `smoke_fail_marker_present` | 提案目录存在 `SMOKE_FAIL` |
| `deploy_tasks_all_checked` | `tasks.md` 的 `[deploy]` section 全部条目已勾选 |

### 派生规则与不变量

1. **即时只读派生**：每次命令调用重新计算，**不落盘、不缓存**，无新鲜度问题、无 shadow source。
2. **不改 `proposal_step`**：投影是旁挂说明而非状态跃迁；`ready-to-deploy` 仍是 `ready-to-deploy`，下游门禁仍按缺标状态 fail-closed。
3. **不写任何 marker**：尤其不写 `DEPLOY_DONE`——`status` / `next` 是被动派生，本字段不破坏该性质。
4. **`DEPLOY_DONE` 唯一 writer 不变**：补救只能由 `openlogos deploy-done` 完成；消费方不得据本字段自动补写 marker。
5. `status` schema 为 `additionalProperties: true`，本字段为 additive、向后兼容；旧消费方忽略即可。

### 消费方契约

- 面板应把 `evidence` 呈现为「检测到什么矛盾事实」，把 `remediation` 呈现为可一键复制/执行的补救命令。
- 消费方**不得**据本字段推断部署已完成，也不得据其跳过任何 fail-closed 门。
- `next` 的人类可读输出在既有引导之后追加一行对账建议；文本形态非机器契约，机器消费一律走本字段。

## 5.5 smoke 前置 fail-closed 错误语义（lifecycle-failclosed-reconciliation）

`openlogos smoke` 在执行 `smoke.command` **之前**完成前置校验；任一不满足即 fail-closed 拒绝，走 §6 通用错误 envelope（stderr + 非零退出），**不产生任何 success envelope**。

判定顺序固定 ①→②→③→④，命中即停，只报第一个错误码：

| # | 前置 | 错误码 | message 必须含的补救命令 |
|---|---|---|---|
| ① | 提案声明需要 smoke（`smoke_required=true`） | `SMOKE_NOT_REQUIRED` | `openlogos archive <slug>` |
| ② | 提案部署决策无冲突 | `SMOKE_DEPLOY_DECISION_CONFLICT` | 先修正 `proposal.md` / `tasks.md` |
| ③ | `DEPLOY_DONE` 存在 | `SMOKE_DEPLOY_NOT_DONE` | `openlogos deploy-done` |
| ④ | `tasks.md` 的 `[deploy]` section 全勾 | `SMOKE_DEPLOY_TASKS_INCOMPLETE` | 补齐 `[deploy]` 任务后 `openlogos deploy-done` |

**零副作用（强制）**：任一 fail-closed 分支都不得执行 `smoke.command`、不得进入 sandbox、不得写 `SMOKE_PASS` / `SMOKE_FAIL`、不得生成 `smoke-report.md`、不得追加 `smoke-results.jsonl`。

**禁止 auto-heal**：`openlogos smoke` 在任何分支下都不得写入 `DEPLOY_DONE`。

**零回归**：四项前置全满足时进入既有执行路径，§5.2 data schema、§5.3 字段说明与 §5.4 兼容规则逐项不变。

## 6.3 生命周期 fail-closed 错误码（lifecycle-failclosed-reconciliation）

以下错误码与 §6.1 表并列生效，均为**前置门未过**的 fail-closed 拒绝，共同不变量是「零副作用」：拒绝分支不产生任何状态更新。

| 错误码 | 命令 | 说明 |
|--------|------|------|
| `SMOKE_NOT_REQUIRED` | `smoke` | 提案声明无需 smoke；建议直接归档 |
| `SMOKE_DEPLOY_DECISION_CONFLICT` | `smoke` | 提案部署决策冲突；须先修正 `proposal.md` / `tasks.md` |
| `SMOKE_DEPLOY_NOT_DONE` | `smoke` | `DEPLOY_DONE` 缺失；须先完成部署并执行 `openlogos deploy-done` |
| `SMOKE_DEPLOY_TASKS_INCOMPLETE` | `smoke` | `tasks.md` 的 `[deploy]` section 未全勾 |
| `ARCHIVE_VERIFY_NOT_PASSED` | `archive` | `VERIFY_PASS` 缺失或 `VERIFY_FAIL` 在场 |
| `ARCHIVE_DEPLOY_NOT_DONE` | `archive` | 需部署提案的 `DEPLOY_DONE` 缺失（`SMOKE_PASS` 在场也不例外） |
| `ARCHIVE_SMOKE_NOT_PASSED` | `archive` | 需 smoke 提案的 `SMOKE_PASS` 缺失或 `SMOKE_FAIL` 在场 |

**输出通道**：

- `SMOKE_*` 走 §6 通用错误 envelope（`--format json` 下 stderr JSON；默认文本下 stderr 文本），非零退出。
- `ARCHIVE_*` 与既有 `ARCHIVE_WATCH_*` 一致——`openlogos archive` **仍是纯文本命令，不新增 stdout JSON envelope**；以稳定错误码文本写 stderr 并非零退出。

**archive 链条判定顺序**固定 `ARCHIVE_VERIFY_NOT_PASSED` → `ARCHIVE_DEPLOY_NOT_DONE` → `ARCHIVE_SMOKE_NOT_PASSED`，命中即停；后两者只对 `deployment_required=true`（及 `smoke_required=true`）的提案适用。链条校验在 Windows 归档握手**之前**执行：顺序为「链条校验 → 握手（`ARCHIVE_WATCH_*`）→ rename」，链条不满足时不建立握手请求。

**`--auto` 语义**：standing 授权放行的是「运行该命令这个动作」，**不跳过**上述前置门；前置不满足时 `--auto` 同样 fail-closed 拒绝，`GATE_AUTO_PASSED` 审计行不构成对缺口状态的放行依据。

## openlogos slice plan 输出合同

`openlogos slice plan --file <slices.json> [--format json]` 是切片规划的**唯一受控写入口**，一次调用完成校验、写 `[code]` 段、写 `TEST_SLICE_MANIFEST.json` 与指纹自算。

### 适用范围

本合同覆盖 `slice plan` 的输入结构与 JSON 输出。切片规划的**下游消费**（`verify` 的 `slice-checkpoint` 增量验收、`status` / `next` 的切片派生）读取的仍是 `TEST_SLICE_MANIFEST.json` 与 `SLICE_CHECKPOINTS.jsonl` 两个结构化事实源，其字段契约不因本次变更改动。

### 输入结构（`slices.json`）

顶层为切片数组（或含 `slices` 键的对象），每项固定含：

| 字段 | 类型 | 约束 |
|---|---|---|
| `slice_id` | string | 提案内唯一，kebab-case |
| `task_text` | string | 非空；逐字写入 `[code]` 段该切片的 checkbox 条目文本 |
| `owned_test_ids` | string[] | 非空；每个 ID 必须存在于已合并测试规格 |
| `runner_selectors` | string[] | 非空 |
| `spec_targets` | string[] | 非空；项目根相对路径 |

字段与既有 `TEST_SLICE_MANIFEST.json` 的 `slices` 逐字一致，不新造 schema。

### 输出（`--format json`）

成功时 stdout 输出标准 envelope，`data` 至少含 `slice_count`、`slice_ids`、`task_fingerprint`、`spec_fingerprint`、`manifest_path`。失败时走 §6 通用错误 envelope 并非零退出。

`data` 另含（slice-verify-efficient-mode）：

| 字段 | 类型 | 说明 |
|---|---|---|
| `verify_scope` | `"baseline"` \| `"owned"` | 本次写入 manifest 的 checkpoint 验收范围 |
| `verify_scope_source` | `"retained"` \| `"recovered"` \| `"decided"` | `retained`：同一划分，沿用在盘旧 manifest 的值（旧值缺省视为 `baseline`）；`recovered`：旧 manifest 缺失或不可用，从 checkpoint 账本按候选身份唯一恢复；`decided`：本次按当前配置与用例数判定（真正重划、首次规划，或账本中无当前划分的已确认切片） |

判定规则见根规范 `spec/test-slice-manifest.md` §2.3.2、§2.4。既有五个字段的语义与取值不变。文本模式的成功摘要在 `task_fingerprint` 行之后新增一行「验收范围：<verify_scope>（<verify_scope_source>）」。

### 稳定错误码

| 错误码 | 触发 |
|---|---|
| `SLICE_PLAN_INPUT_INVALID` | `slices.json` 非法 JSON、非数组、数组为空、缺必需字段 |
| `SLICE_PLAN_DUPLICATE_SLICE_ID` | `slice_id` 在提案内重复 |
| `SLICE_PLAN_UNKNOWN_TEST_ID` | `owned_test_ids` 含未在已合并测试规格中定义的 ID；或本提案变更用例没有被任何切片认领、被多个切片认领（validator 违规 `test-slice-test-id-unknown` / `test-slice-test-id-missing` / `test-slice-test-id-duplicate`，现行口径，行为不变）。exit 1，明细在 stderr 错误信封顶层的 `violations` |
| `SLICE_PLAN_NO_ACTIVE_CHANGE` | 无活跃提案、提案目录缺失，或 `--slug` 指向的不是活跃提案（guard 的 `activeChange` 与之不同、没有 guard 或 guard 无法解析；功能规格 §2.110.1）。拒绝时 `tasks.md` 与切片清单保持原内容（exit 1） |
| `SLICE_PLAN_VERIFY_SCOPE_AMBIGUOUS` | 旧 manifest 缺失或不可用，且 checkpoint 账本中当前划分在 `baseline` 与 `owned` 两个候选身份下都有 PASS 行，无法唯一恢复冻结的验收范围；错误 envelope 点名两个候选身份与命中的 `slice_id`（exit 1） |
| `SLICE_PLAN_VERIFY_SCOPE_CONFIG_INVALID` | 需要判定验收范围时，`verify.slice_scope` 不在 `auto` / `baseline` / `owned` 内，或 `verify.slice_scope_threshold` 不是正整数；沿用与账本恢复路径不触发（exit 1） |

**零副作用（强制）**：任一错误码触发时，`tasks.md` 与 `TEST_SLICE_MANIFEST.json` 均不得被修改。

### 结构化事实源不变量（规范性）

**流程判断必须使用结构化数据；非结构化文本只用于展示给用户。**

`owned_test_ids` 是 `verify` 计算 `eligible` 集合的输入，属流程判断数据。因此消费方**禁止**从 `tasks.md` 的 `[code]` 段散文解析该集合——正文中「被提及」的测试 ID（如叙述某 ID 转为历史锚）不等于该切片「拥有」它，实测这种解析会使 `eligible` 多算并以缺结果误红。唯一合法来源是 `TEST_SLICE_MANIFEST.json` 的 `owned_test_ids`。

### 重跑时的 checkbox 保留（规范性）

`slice plan` 既是初次规划入口，也是 manifest 失效恢复与划分重划的入口——三者是同一个动作（根规范 `spec/test-slice-manifest.md` §2.3、§2.4）。因此**重跑不得冲掉已完成切片的实现进度**，该保留由命令**构造性完成**，不设开关、不依赖调用方或 Agent 纪律：

- 逐 `slice_id` 判定：新输入中某 `slice_id` 的 `task_text` 与其旧值**逐字相等**时，该条目在重写后的 `[code]` 段中沿用旧勾选状态（`- [x]` 保持 `- [x]`）；不相等或该 `slice_id` 为新增时写为未勾选（`- [ ]`）。
- 旧值取自在盘旧 `TEST_SLICE_MANIFEST.json` 的 `slice_id → task_text` 映射；旧 manifest 缺失或不可解析（manifest missing 的恢复正是此形态）时退化为直接在旧 `[code]` 段中查找同文本条目——判据仍是同一条「文本逐字相等才保留」。
- 初次规划无旧 `[code]` 条目与旧 manifest，规则天然无副作用：**既有输入零改动即得与 0.15.0 逐字一致的行为**，命令面与输入结构不做破坏性变更。

**对输出的影响**：`slice_count`、`slice_ids`、`task_fingerprint`、`spec_fingerprint`、`manifest_path` 五个 `data` 字段的语义与取值口径**均不变**——checkbox 状态不进入 manifest，也不改变 `[code]` 条目的文本与顺序。

**checkbox 不参与 `task_fingerprint`（规范性，订正）**：`task_fingerprint` 不是对 `tasks.md` 的字节求哈希，而是对 `[code]` 段的**结构化模型**求哈希——按顶层顺序保留规范化 `task_text` 与父子关系，**`checked` 状态、列表标记、行尾空白与无语义空行一律不参与**（根规范 `spec/test-slice-manifest.md` §4.1）。因此同一 `slices.json` 在「全未勾选」与「部分已勾选」两种在盘态下重跑，`[code]` 文本相同、`task_fingerprint` 也**必然相同**。

> 本段订正 0.15.1 的一处错误表述（原文称「`- [x]` 与 `- [ ]` 的字节差异会如实反映其中……`task_fingerprint` 可以不同」）。该表述与根规范 §4.1 及既有实现均不符，且若被实现者采信，会使勾选后恢复重跑的 manifest 身份发生变化（`task_fingerprint` 是身份组成，见根规范 §6.1），本规范承诺的「恢复保住 checkpoint 账本」随之不成立。

`slice plan` **不触碰** `SLICES_APPROVED` 与 `SLICE_CHECKPOINTS.jsonl`：前者属 slice-exit 门、后者属 `verify` 账本，均不在本命令的写域内。

### 指纹语义（降级为观察）

`task_fingerprint` / `spec_fingerprint` 由 `slice plan` 依**刚写出的** `tasks.md` 与 `spec_targets` 即时计算并写入 manifest。二者承担**两种彼此独立的角色**，必须分开对待——混为一谈会得出「同一个字段既不许参与判定又必须参与判定」的假矛盾。

#### 角色一：漂移诊断（观察，不作独立阻塞门）

把在盘 manifest 记录的指纹与**当下重算之值**比较，得出 stale 与否。它回答的是「产物写出之后，它所依据的东西有没有被改过」，属事后诊断。其 **stale 判定为警告而非阻塞**：不得单独构成一道门，不得据此阻断 `status` / `next` / `verify` 的前进。该结论不因本次变更放宽（功能规格 §2.68.4）。

#### 角色二：持久化身份的组成（允许影响 checkpoint 采信）

把指纹**写进 manifest**、并作为其判定实质身份的组成部分。它回答的是另一个问题——「某条已落盘的 PASS checkpoint 属不属于**当前这份**切片划分」，属归属判定。该用法**允许影响流程判定**：checkpoint 的采信按根规范 `spec/test-slice-manifest.md` §6.1 比对身份，`task_fingerprint` 或 `spec_fingerprint` 变化即身份变化，旧账本不再被采信。

两者不冲突，因为比较的对象与产出的结论都不同：角色一比「当下重算 vs 在盘记录」，产出诊断；角色二比「checkpoint 记录的身份 vs 当前 manifest 的身份」，产出归属。**禁止**把角色一的 stale 结论升格为阻塞门；**同样禁止**以角色一的「观察性质」为由把指纹排除出身份——后者会让「划分或其依赖的规格已经变了」这件事在归属判定中不可见，旧绿得以冒充新证据。

#### 不得进入身份的：无判定价值的写盘时刻

`TEST_SLICE_MANIFEST.json` 的 `generated_at` 与上述两者**不同类**：它是纯时间戳，只记录写盘时刻，判定价值为零——两次调用相差毫秒即不同，而这种不同**不携带任何**关于「切片划分或其依赖是否改变」的信息。因此它不得进入任何流程分支的条件，包括 checkpoint 的身份。

**已知违例与订正**：0.15.1 及之前，切片 checkpoint 的采信条件是「行的 `manifest_sha256` 等于 manifest **整份文件字节**的哈希」，而文件字节含 `generated_at`。于是一个无判定价值的时间戳事实上决定了流程分支——以逐字相同的 `slices.json` 恢复重跑（根规范 §2.3）重建 manifest 时 `generated_at` 必然不同，整本 checkpoint 账本随之全部落空，§9 承诺的「恢复仅重建 manifest、保留 checkpoint」名存实亡。订正后 checkpoint 绑定 manifest 的**判定实质身份**（`schema` / `change` / `module` / `slices` / `task_fingerprint` / `spec_fingerprint` 的规范化 JSON SHA-256，排除 `generated_at`），口径见根规范 §6.1。

**对本合同其余部分的影响：无。** `slice plan` 的输入结构、`data` 的五个字段、稳定错误码与零副作用要求逐条不变；`TEST_SLICE_MANIFEST.json` 的 schema、字段与 `generated_at` 亦不变——变的只是 checkpoint 账本拿什么去比对身份。

**判据（供后续实现自检）**：凡「某个值参与流程判定」的地方，都要能回答「它变化时，被判定的事实是否真的变了」。答不上来的（如 `generated_at`），说明绑错了对象；答得上来的（如 `slices`、两个 fingerprint），才有资格进入身份。

## openlogos merge 直接合并输出合同

`openlogos merge <slug> [--format json]` 一次调用完成合并；提案已合并时，同一条命令按 delta 摘要执行幂等返回或增量修正（功能规格 §2.69.1、§2.69.4）。

### 成功输出

stdout 输出标准 envelope，`data` 至少含：

| 字段 | 类型 | 说明 |
|---|---|---|
| `slug` | string | 提案 slug |
| `result` | `"merged"` \| `"amended"` \| `"already-merged"` \| `"drift-restored"` | 首次合并 / 增量修正 / 幂等（当前 delta 摘要等于已合并摘要且无需写回）/ `--restore-drift` 写回了不可采用的漂移（merged-target-protection，功能规格 §2.123.3）；闭合枚举，消费方遇未知值按保守分支处理 |
| `delta_digest` | string | 本次所用 delta 的摘要（`sha256:<hex>`，算法见功能规格 §2.69.4.1）；`already-merged` 时即已合并摘要 |
| `target_count` | number | 本次实际写入的 canonical target 数；`already-merged` 为 0 |
| `targets` | string[] | 本次实际写入的 canonical target 路径（升序）；`already-merged` 为 `[]` |
| `spec_merged_path` | string | `SPEC_MERGED` 相对路径 |
| `test_change_set` | object | 结构化，与 `SPEC_MERGED` 中同源；`amended` 时为整体重算后的结果 |
| `invalidated_markers` | string[] | 本次清除的验收 / 交付标记文件名（升序，取自 `VERIFY_PASS` / `VERIFY_FAIL` / `DEPLOY_DONE` / `SMOKE_PASS` / `SMOKE_FAIL`）；`merged` 与 `already-merged` 恒为 `[]` |
| `amend` | object \| null | 仅 `amended` 时非 null：`{ "targets_recomposed": string[], "targets_added": string[], "targets_restored": string[] }`，三类互不相交、并集等于 `targets` |
| `drift` | object \| null | merged-target-protection（§2.123）：`amended` 与 `drift-restored` 时非 null：`{ "adopted": string[], "restored": string[], "patches": string[] }`（升序）——本次自动采用的漂移目标（不写入，不计入 `targets`）、按 delta 写回的漂移目标与生成的补丁路径；其余结果为 null |

宿主据 `result` 区分「首次合并完成 / 修正已应用 / 已是最新无需修正 / 漂移已按 delta 写回」，**不得**自行比较 delta 与主文档字节。

### 稳定错误码

| 错误码 | 触发 |
|---|---|
| `MERGE_NO_ACTIVE_CHANGE` | 无活跃提案或提案目录缺失（含已归档提案） |
| `MERGE_DELTA_INVALID` | delta 段标记缺失、章节锚解析到 0 或多处、物质结果复验不通过 |
| `MERGE_TARGET_MISMATCH` | P==T==D 不成立（proposal / tasks / deltas 目标集不等） |
| `MERGE_ALREADY_COMPLETE` | 内部防御码：首次合并路径在 `SPEC_MERGED` 已在场时被调用。命令层对已合并提案改走幂等或增量修正，正常流程不再对外产生 |
| `MERGE_AMEND_BASELINE_MISSING` | 已合并、delta 已修改，但 `SPEC_MERGED` 无 `merge_baseline`（旧标记或 legacy `MERGED`）；不从 git 历史回推 |
| `MERGE_AMEND_BASELINE_UNREADABLE` | 需读回的合并前字节 `git_blob` 为 null、对象不可读或 sha256 不匹配；merged-target-protection（功能规格 §2.123.5）起另含：delta 摘要未变、带 `--restore-drift` 而合并后内容的四种来源都不可用 |
| `MERGE_AMEND_DRIFT` | delta 摘要已变、存在不可采用的漂移（功能规格 §2.123.2）且未带 `--restore-drift`（摘要未变时不带选项按摘要短路返回 `already-merged`）；message 点名不可采用的漂移文件并提示 `--restore-drift`。可采用的漂移不触发本码 |
| `MERGE_AMEND_DRIFT_CHANGED` | merged-target-protection（§2.123.6）：写回时目标不等于制作补丁时的预期前态，或自动采用的目标在提交前复核不符。`data.stage`：`"before-write"`——没有写入任何规格目标；`"partial-commit"`——已写入部分目标，`SPEC_MERGED` 不写入。`data` 恒含 `changed_targets`、`markers_touched`（boolean，本次是否实际删除过验收 / 交付标记，即删除计数大于零）与 `invalidated_markers`（string[]，本次实际清除、结束时仍缺失的标记；只描述标记，调用前没有在场标记时恒为 `[]`）；`partial-commit` 时另含 `rolled_back`、`unchanged_external`、`unconfirmed` 与 `rescued`（`{ target, path }[]`：无法确认回滚的目标在写入前的字节——调用前的直接改动——另存的项目根相对路径），目标是否回滚只以前三项为准，不得以 `invalidated_markers` 为空推断已回滚（评审 delta-r2 F1、delta-r4 F1） |
| `MERGE_AMEND_CREATE_WITHDRAW` | 首次以 CREATE 新建的目标在当前 delta 中已不再涉及 |
| `MERGE_AMEND_PROTOTYPE_UNSUPPORTED` | 原型资产相对上次合并有变化 |
| `MERGE_APPLY_FAILED` | 落盘失败。是否已整批回滚以原语结构化返回 `rolled_back` 为准（功能规格 §2.84.3 档 B / 档 C）；增量修正时**仅** `rolled_back === true` 才恢复被清除的验收 / 交付标记，否则标记保持缺失 |

**零副作用（强制）**：除 `MERGE_APPLY_FAILED` 与「`data.stage` 为 `"partial-commit"` 或 `data.markers_touched` 为 `true`」的 `MERGE_AMEND_DRIFT_CHANGED` 外，任一错误码触发时 `logos/resources/`、`SPEC_MERGED` 与提案目录内全部标记均未被触碰；其余 `MERGE_AMEND_*` 全部在写入与清除标记之前判定；`stage: "before-write"` 且 `markers_touched: false` 的 `MERGE_AMEND_DRIFT_CHANGED` 同样零副作用（清除标记前的预检拒绝恒属此类）。`partial-commit` 或 `markers_touched: true` 时按 `data.rolled_back` / `unchanged_external` / `unconfirmed` 与 `data.invalidated_markers` 如实报告各目标与标记的实际状态，消费方不得以错误码本身推断零副作用（merged-target-protection，功能规格 §2.123.6）。`MERGE_APPLY_FAILED` 时状态声明按功能规格 §2.84.3 三档如实报告，不得以错误码本身推断已回滚；增量修正下档 B 恢复标记失败须点名未恢复的标记，档 C 不恢复标记并如实报告规格可能已是修正后字节。错误 message 附 `git checkout logos/resources/` 作为兜底回滚提示；`MERGE_AMEND_*` 另附手工处理指引（另立新提案或人工处理）。

### SPEC_MERGED 结构（结构化事实源）

```jsonc
{
  "type": "merge_complete",
  "started_at": "<ISO 时间戳>",                // 可选，flow-marker-timestamps 新增：写入本记录的那次 merge 命令的开始时刻；增量修正不改写，旧记录缺失
  "completed_at": "<ISO 时间戳>",              // 首次合并时间，增量修正不改写
  "test_change_set": { /* schema 与内容口径与事务时代逐字段一致；增量修正时整体重算 */ },
  "merge_baseline": {
    "schema": "openlogos/merge-baseline@1",
    "delta_digest": "sha256:<hex>",
    "targets": [
      {
        "path": "<canonical target>",
        "mode": "CREATE" | "MODIFY",            // 首次触及时的模式
        "before": null | { "sha256": "<hex>", "git_blob": "<hex>" | null },
        "after_sha256": "<hex>",
        "after": { "git_blob": "<hex>" | null },  // 可选，merged-target-protection 新增；旧记录缺失
        "case_changes": { "changed": ["<测试 ID>"], "removed": ["<测试 ID>"] }  // 可选，仅测试用例文档
      }
    ]
  },
  "amendments": [
    {
      "amended_at": "<ISO 时间戳>",
      "previous_delta_digest": "sha256:<hex>",
      "delta_digest": "sha256:<hex>",
      "targets_recomposed": [], "targets_added": [], "targets_restored": [],
      "invalidated_markers": [],
      "drift": { "adopted": [], "restored": [], "patches": [] }   // 可选，merged-target-protection 新增
    }
  ]
}
```

`test_change_set` 被 `verify`、`change-lint`、`test-slice-manifest` 三处消费——**流程判断使用结构化数据**，消费方读取行为零改动；`merge_baseline` / `amendments` 为新增字段，旧消费方忽略即可。本版之前写入的 `SPEC_MERGED` 不含这两个字段，读取方必须容忍缺失（视为无基线）。

`case_changes`（layered-two-tier-scope，§2.121.7）：测试用例文档（`logos/resources/test/*-test-cases.md`）目标在合并 / 修正时以基线 before 与本次 after 逐份比较得到的用例新增或修改（`changed`）与删除（`removed`）。change-lint 在 `SPEC_MERGED` 之后、合并前对象不可读时用它判断该文档是否有用例变化（合并后内容的 sha256 须仍等于 `after_sha256`）。可选字段：比较失败时不写；此前写入的记录没有它，change-lint 改从该文档的 delta 恢复归属；形态不对时只忽略该字段，不使基线失效。

`started_at`（flow-marker-timestamps，功能规格 §2.124.3）：安装版首次合并（有无 delta 都写 `type: "merge_complete"`）在命令入口、任何检查之前取开始时刻，与 `completed_at` 同在一份记录、随规格同一事务落盘，`started_at` ≤ `completed_at`。两者是两次独立的时钟采样（`completed_at` 在准备记录时另取），不得以同一次采样同时赋值；快速合并时两值可以相同。准备记录时若 `completed_at` 早于 `started_at`（系统校时回拨），`merge` 以错误码 `MERGE_CLOCK_REGRESSED` 拒绝：准备阶段判定、零副作用（`logos/resources/` 与 `SPEC_MERGED` 未被触碰），可直接重跑。记录由哪次命令的事务提交落盘，时间就归属那次命令；之后 `already-merged` 不写，增量修正与 `--restore-drift` 沿用旧值，旧记录没有时不补。供 Team 还原「合并规格」阶段的开始时间；`verify`、`change-lint`、`test-slice-manifest`、`status` 不读取它，读取方必须容忍缺失。

## openlogos lint-specs 输出合同

`openlogos lint-specs [--format json]` 是规格结构的**只读诊断**命令，检查 `logos/resources/test/` 下的重复 ID、表格列数一致性与 ID 格式。

成功时 stdout 输出 envelope，`data` 含 `checked_files`、`issues`（每项含 `code` / `path` / `line` / `message`）。发现问题时非零退出。

**不参与任何门（强制）**：`merge` / `verify` / `archive` / `change-lint` 均不读取本命令结论、不因其结果阻断——它承接的是 seal preflight 删除后的结构检查能力，但以诊断工具而非门的形态提供。

## modules[].active_change.spec_amend 增量修正只读投影

> 来源变更：merge-amend-merged-change。场景 S11「S11 已合并提案的增量修正只读投影」；功能规格 §2.69.4。

### 挂载位置

- `openlogos status --format json` 的 `modules[].active_change.spec_amend`；`watch` 事件 `data` 与 `status` 同构，随之出现。
- **仅当活跃提案已完成规格阶段**（`SPEC_MERGED` 或 legacy `MERGED` 在场）时出现；未合并提案、无活跃提案时不出现该键，既有 golden 不漂移。

### Schema

```jsonc
{
  "spec_amend": {
    "merged_delta_digest": "sha256:<hex>" | null,
    "current_delta_digest": "sha256:<hex>",
    "pending": true | false | null,
    "blocked_reason": null | "baseline-missing" | "baseline-unreadable" | "drift" | "create-withdraw" | "prototype-changed",
    "amend_count": 0,
    "drift_adoptable": [],
    "drift_blocked": []
  }
}
```

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `merged_delta_digest` | string \| null | 是 | `SPEC_MERGED.merge_baseline.delta_digest`；无基线或标记不可解析时为 null |
| `current_delta_digest` | string | 是 | 按功能规格 §2.69.4.1 算法对当前 `deltas/` 计算的摘要（与 merge 同一实现） |
| `pending` | boolean \| null | 是 | 有修正待应用：`current ≠ merged`；`merged_delta_digest` 为 null 时为 null（不可判定） |
| `blocked_reason` | string \| null | 是 | `pending == true` 时按 merge 同一顺序只读检查拒绝边界的首个命中（③ 只看不可采用的漂移），取值与 merge 错误码一一对应（`baseline-unreadable` ↔ `MERGE_AMEND_BASELINE_UNREADABLE` 等）；`pending == false` 时为 null；无基线时为 `"baseline-missing"`。闭合枚举，遇未知值按受阻处理 |
| `amend_count` | number | 是 | `SPEC_MERGED.amendments` 长度；无该字段时为 0 |
| `drift_adoptable` | string[] | 是 | merged-target-protection（功能规格 §2.123.2、§2.123.7）：漂移且可采用的合并目标（升序）；无基线时为 `[]` |
| `drift_blocked` | string[] | 是 | 漂移且不可采用的合并目标（升序）。`blocked_reason` 的 `drift` 只在本数组非空时给出；全部漂移可采用且其余准入条件满足时 `blocked_reason` 为 null |

### 派生规则

- `baseline-unreadable` 在 status 中只以 `git cat-file -e` 探测对象存在性；sha256 复核在 merge 执行时完成，故 status 未报受阻时 merge 仍可能以 `MERGE_AMEND_BASELINE_UNREADABLE` 拒绝（对象损坏），反之不成立。
- 投影只读：不写任何文件、不写 git 对象、不清除或生成标记、不改变 `proposal_step` 派生。
- `pending` 不改变 `proposal_step`：已合并提案的前沿仍由既有派生决定；修正成功后因验收标记被清除，前沿按既有规则回到待 verify 一侧。

### 消费方契约

- `pending == true && blocked_reason == null`：修正入口可用，宿主可在获授权后执行 `openlogos merge <slug>`（半自动下仍是人类确认点）。
- `pending == false`：修正已应用或从未修改，不需要再次 merge。
- `pending == null`：不可判定（旧标记），宿主**不得**按 false 处理、**不得**自行比较字节；如需修正，按 `blocked_reason: "baseline-missing"` 的指引另立新提案。
- `blocked_reason` 非 null：执行 merge 必然以对应错误码拒绝，宿主应转人工处理。

## verify / smoke `sandbox.reuse` 沙箱复用字段

> 归属 `## 4. openlogos verify --format json`（§4.3 字段说明）与 `## 5. openlogos smoke --format json`（§5.3 字段说明）；来源变更 verify-sandbox-reuse-0-16-1（决策 C05），功能规格 §2.91。**采用 ADDED 子节而非 MODIFIED §4.3 / §5.3**：本节只新增 `sandbox.reuse` 的定义，不改两节既有字段与兼容规则。

### 字段

`sandbox` 对象新增**可选**字段 `reuse`（additive、向后兼容）。`sandbox.mode` 为 `"off"` 时不出现；为 `"auto"` / `"always"` 时恒出现。

```jsonc
"sandbox": {
  "mode": "auto",
  "root": "/Volumes/BuildWork/openlogos-sandbox/openlogos-cli-sandbox-reuse-3f2a9c0d1e4b5a6c/ws-000000000007",
  "isolated": true,
  "workspace_write_denied": true,
  "status": "pass",
  "diagnostics": [],
  "suggestions": [],
  "infos": ["沙箱复用：reused（世代 ws-000000000007；复制 3、删除 1、内容比较 5；同步 412 ms）"],
  "reuse": {
    "enabled": true,
    "state": "reused",           // "created" | "reused" | "recovered" | "fresh" | "busy-fallback" | "unsupported" | "disabled"
    "dir": "/Volumes/BuildWork/openlogos-sandbox/openlogos-cli-sandbox-reuse-3f2a9c0d1e4b5a6c",
    "generation": "ws-000000000007",
    "copied": 3,
    "removed": 1,
    "content_compared": 5,
    "sync_ms": 412,
    "abandoned": []
  }
}
```

| 字段 | 类型 | 必填（reuse 出现时） | 说明 |
|---|---|---|---|
| `reuse.enabled` | boolean | 是 | 配置是否启用复用（`sandbox_reuse` 读取后的值）；`false` 时 `state` 为 `disabled` |
| `reuse.state` | string | 是 | `created`：首次创建项目目录与工作区世代；`reused`：沿用上一正常释放世代；`recovered`：上一持有者非正常退出、上一轮释放为 `tainted`（旧写入者存活检查未通过：命令进程组仍有成员、存在带该世代运行标记的存活进程，或无法完成检查）或发布前复查不通过，新建世代；`fresh`：`--fresh-sandbox` 新建世代；`busy-fallback`：锁被占用或无法确认，本次退回一次性临时沙箱；`unsupported`：文件系统不支持 `link()` 或平台不具备进程组探测或运行标记扫描能力，本次退回一次性临时沙箱；`disabled`：`sandbox_reuse=false` |
| `reuse.dir` | string \| null | 是 | 持久沙箱项目目录绝对路径；`disabled` 时为 `null` |
| `reuse.generation` | string \| null | 是 | 本次使用的工作区世代目录名，恒等于本次发布的锁记录 `ws`；`busy-fallback` / `unsupported` / `disabled` 时为 `null` |
| `reuse.copied` | number | 是 | 本次同步复制（新建或覆盖字节）的普通文件与 symlink 数，含白名单结果文件等一切参与镜像的路径；仅原位整定 `mode` / `mtime` 而未重写字节的文件不计入；`busy-fallback` / `unsupported` / `disabled` 时为 `0` |
| `reuse.removed` | number | 是 | 本次同步删除的条目数（按顶层被删条目计） |
| `reuse.content_compared` | number | 是 | 本次两侧均存在、未能凭同步清单指纹跳过而判定内容的普通文件数（大小不同直接判为不同、大小相同逐字节比较；含判定后相同而未复制的） |
| `reuse.sync_ms` | number | 是 | 本次同步耗时（毫秒）；`busy-fallback` / `unsupported` / `disabled` 时为 `0` |
| `reuse.abandoned` | string[] | 是 | 被弃用、需用户确认无进程使用后手动清理的工作区世代绝对路径；无则为空数组 |

### 规则

- `sandbox.root` 在 `created` / `reused` / `recovered` / `fresh` 时为当前工作区世代目录，`busy-fallback` / `unsupported` / `disabled` 时为一次性临时目录（既有语义）。
- verify 多阶段（回归 + 增量）时，`sandbox.reuse` 取最后一次执行阶段的值；`infos` 照既有规则去重合并。
- 复用摘要只进 `sandbox.infos`，不得进入 `sandbox.diagnostics` 或 verify 的 `pre_run.diagnostics`；`reuse` 的任何取值都不改变 `sandbox.status` 与门禁结论。非法缓存路径的诊断属于问题诊断，进 `sandbox.diagnostics`。
- 消费方（RunLogos / CI）判断是否命中复用应读 `reuse.state`，不得解析 `infos` 文案。

## `openlogos env list|show|check --format json`（environment-registry）

> 来源变更：environment-registry（决策 C04、C08）。格式与判据权威：`spec/environments.md`。三个命令只读、不要求活跃提案，使用通用成功 / 错误 envelope；面向人的文案走 i18n。

### 用法

```bash
openlogos env list [--format json]
openlogos env show <id|alias> [--format json]
openlogos env check [<id|alias>] [--probe] [--format json]
```

### 公共对象

**DeployRecord**（账本 deploy 记录投影）：

```jsonc
{
  "deploy_id": "6f1c…",                // string
  "slug": "add-login",                 // string
  "ref": "<40 位 commit>",             // string | null（null = 版本未知）
  "ref_source": "explicit",            // "explicit" | "unknown"
  "observed_head": "<40 位 commit>",   // string | null，仅观察信息
  "observed_dirty": false,             // boolean | null，仅观察信息
  "recorded_at": "2026-10-14T08:00:00.000Z"
}
```

**SmokeRecord**（账本 smoke 记录投影）：

```jsonc
{
  "deploy_id": "6f1c…",                // string | null（依据旧空 DEPLOY_DONE 时为 null）
  "slug": "add-login",
  "ref": "<40 位 commit>",             // string | null，继承所依据的部署记录
  "result": "pass",                    // "pass" | "fail"
  "env_evidence": "declared",          // "declared" | "missing" | "mismatch"
  "fresh_results": true,               // boolean，本次是否实际运行 smoke.command 产生新结果
  "deploy_env_confirmed": true,        // boolean
  "verified": true,                    // boolean，判据见 spec/environments.md §5.3
  "observed_head": "<40 位 commit>",
  "recorded_at": "2026-10-14T08:05:00.000Z"
}
```

**EnvView**：`{ id, name, tier, current_ref, last_deploy: DeployRecord | null, last_smoke: SmokeRecord | null }`；`current_ref` 为 `last_deploy.ref`（无部署记录时为 null）。

**Ledger**：`{ path: "logos/.openlogos-runtime/deployments.jsonl", corrupt_lines: number }`。

### `env list`（data）

```jsonc
{
  "registry_path": "logos/environments.yaml",
  "registry_present": true,            // 登记表不存在时为 false，environments 为 []
  "proposal_default_env": "test",      // 可选（来源变更 proposal-default-environment）：仅登记表配置了顶层 proposal_default_env 时输出，值为环境 id；未配置时不输出该键
  "environments": [
    { "id": "test", "name": "测试环境", "tier": "test", "aliases": ["测试", "qa"],
      "current_ref": "…", "last_deploy": { /* DeployRecord */ }, "last_smoke": { /* SmokeRecord */ } }
  ],
  "ledger": { "path": "logos/.openlogos-runtime/deployments.jsonl", "corrupt_lines": 0 },
  "warnings": [ { "code": "ENV_UNKNOWN_FIELD", "message": "…", "environment": "prod", "field": "promote_from" } ]
}
```

- `proposal_default_env`（来源变更 proposal-default-environment，决策 C06）：权威定义见 `spec/environments.md` §13。只在登记表配置了该字段时出现；未配置（含无登记表）时 data 字段集与引入前逐字一致。`env show`、`env check` 的 data 与 `status` 不输出该字段（`env show` 另在 `environment.deploy` 输出部署配置，见下节）。登记表中该字段非法时登记表按非法处理，`env list` 使用错误 envelope `ENV_REGISTRY_INVALID`（退出码 1），`env check` 在 `data.errors` 中报 `ENV_FIELD_INVALID`（`field=proposal_default_env`）。

### `env show`（data）

```jsonc
{
  "environment": {                     // 登记表中该环境的配置（只含规范字段；secrets 只有变量名）
    "id": "prod", "name": "生产环境", "tier": "prod", "aliases": ["生产"],
    "description": null, "health": "https://…", "version": "https://…", "secrets": ["PROD_TOKEN"],
    "deploy": {                        // 可选（来源变更 proposal-default-environment）：仅该环境配置了 deploy 时输出；经 spec/environments.md §11.2 校验后的配置，不含命令与密钥值
      "mode": "agent",                 // "script" | "ci" | "agent"
      "script": null, "args": [], "workdir": "worktree", "timeout_sec": 1800,
      "provider": null, "workflow": null, "workflow_ref": null, "inputs": {}, "poll_interval_sec": 10,
      "trigger_script": null, "status_script": null,
      "plan_section": "生产环境发布步骤"  // 登记表实际写的章节标题
    }
  },
  "current_ref": "…",
  "last_deploy": { /* DeployRecord */ },
  "last_smoke": { /* SmokeRecord */ },
  "history": [ { "kind": "smoke", /* SmokeRecord 字段 */ }, { "kind": "deploy", /* DeployRecord 字段 */ } ],  // 最多 20 条，新到旧
  "ledger": { "path": "…", "corrupt_lines": 0 },
  "warnings": []
}
```

- `environment.deploy`（来源变更 proposal-default-environment，proposal delta-r1 F1）：权威定义见 `spec/environments.md` §13.3。该环境未配置 `deploy` 时不输出该键，此时 `environment` 字段集与引入前逐字一致。字段与登记表 `deploy`（§11.2）一一对应，未适用于当前 `mode` 的字段为 null 或默认值；`secrets` 仍只有变量名。用途：让提案阶段（change-writer）无需解析登记表原文即可取得该环境实际引用的脚本、工作流与方案章节。`env show` 不输出 `proposal_default_env`。

### `env check`（data）

```jsonc
{
  "scope": "prod",                     // 传入 <id|alias> 时为解析后的 id，否则为 null（全部环境）
  "ok": false,                         // errors 为空时为 true
  "errors": [
    { "code": "ENV_DUPLICATE_ID_OR_ALIAS", "message": "…", "environment": "prod", "field": "aliases" },
    { "code": "ENV_GATE_REFERENCE_UNKNOWN", "message": "…", "module": "core", "value": "staging" },
    { "code": "ENV_SECRET_MISSING", "message": "…", "environment": "prod", "name": "PROD_TOKEN" },
    { "code": "ENV_PROBE_FAILED", "message": "…", "environment": "prod", "kind": "health", "url": "https://…" }
  ],
  "warnings": [ { "code": "ENV_UNKNOWN_FIELD", "message": "…" } ],
  "secrets": [ { "environment": "prod", "name": "PROD_TOKEN", "present": false } ],   // 只有变量名与是否存在，永不含值
  "probes": [                          // 未加 --probe 时为 []
    { "environment": "prod", "kind": "health", "url": "https://…", "status": 200, "ok": true, "duration_ms": 120, "error": null },
    { "environment": "prod", "kind": "version", "url": "https://…", "status": 200, "ok": true, "duration_ms": 98, "error": null, "body_excerpt": "1.4.2" }
  ]
}
```

- `body_excerpt` 只在 `kind=version` 时出现，为响应正文前 200 个字符（去除首尾空白）。
- 存在任一 error 时退出码 1，仍输出完整 data（成功 envelope 之外以 `ok=false` 表达）；登记表不存在或无法加载时使用错误 envelope（`ENV_REGISTRY_NOT_FOUND` / `ENV_REGISTRY_INVALID`），退出码 1。

### 错误语义

| 命令 | 错误码 | 退出码 |
|---|---|---|
| `env list` | `ENV_REGISTRY_INVALID`（登记表存在但非法） | 1 |
| `env show` | `ENV_REGISTRY_NOT_FOUND`、`ENV_REGISTRY_INVALID`、`ENV_UNKNOWN` | 1 |
| `env check` | `ENV_REGISTRY_NOT_FOUND`、`ENV_REGISTRY_INVALID`、`ENV_UNKNOWN`（scope 解析失败）；以及 data.errors 中的 `ENV_FIELD_INVALID`、`ENV_DUPLICATE_ID_OR_ALIAS`、`ENV_GATE_REFERENCE_UNKNOWN`、`ENV_SECRET_MISSING`、`ENV_PROBE_FAILED` | 1 |

## deploy-done / smoke / status 环境字段（environment-registry）

> 来源变更：environment-registry（决策 C04～C06、C08）。**没有 `logos/environments.yaml` 的项目，本节新增的字段与错误码一律不出现**（例外：`deploy-done --ref` 的 `ENV_REF_UNRESOLVED` 只在使用新参数时产生；`SMOKE_DEPLOY_MARKER_INVALID`、`DEPLOY_DONE_WRITE_FAILED` 与 `SMOKE_LEDGER_WRITE_FAILED` 见下文各自的产生条件），既有字段语义不变。

**错误 envelope 的附加字段（来源变更 fix-environment-registry-review-gaps，决策 C01）**：本节的错误码沿用 §6 通用错误 envelope；个别错误码在 `error` 对象中额外携带结构化字段（目前只有 `details`，各错误码的形态见下文）。附加字段只做新增，不得覆盖 `code` 与 `message`；未列出附加字段的错误码，其 `error` 对象与 §6 逐字一致。CLI 实现上由共用的错误 envelope 构造入口接受可选附加字段，未传时输出逐字不变。

### `openlogos deploy-done`

- 用法新增：`openlogos deploy-done --env <id|alias> [--ref <git revision>] [--format json]`。
- 有登记表时，既有字段 `environment` 为**解析后的 id**（无登记表时仍为原始标签或 null）。
- 有登记表时 data 新增：

```jsonc
"deployment": {
  "deploy_id": "6f1c…",
  "environment": "test",              // 解析后的 id
  "ref": "<40 位 commit>",            // string | null
  "ref_source": "explicit",           // "explicit" | "unknown"
  "observed_head": "<40 位 commit>",  // string | null，仅观察
  "ledger_written": true              // 传入 --env 时为 true
}
```

- 新增错误码：`ENV_REGISTRY_INVALID`、`ENV_REQUIRED`、`ENV_UNKNOWN`、`ENV_REF_UNRESOLVED`。全部在任何写入之前判定；错误分支不得写入 `DEPLOY_DONE`、不得勾选 `[deploy]`、不得清理 smoke marker、不得写账本。
- 写入阶段错误码 `DEPLOY_DONE_WRITE_FAILED`（错误 envelope，退出码 1；有无登记表都可能产生）：写入前快照读取失败（此时尚未写入任何文件），或勾选 `[deploy]`、清理旧 smoke marker、追加账本、最后写 `DEPLOY_DONE` 任一步失败。后一种情形按快照恢复 tasks.md、旧 `SMOKE_PASS` / `SMOKE_FAIL`、旧 `DEPLOY_DONE`，并只撤销本次追加的账本行；`message` 说明已完整恢复，或列出未能恢复的条目（`spec/environments.md` §5.1）。

### `openlogos smoke`

- 有登记表时，既有字段 `environment` 为解析后的 id。
- 有登记表时 data 新增：

```jsonc
"environment_evidence": {
  "target": "prod",                   // 本次解析后的 id，也是注入的 OPENLOGOS_SMOKE_ENV
  "deploy_id": "6f1c…",               // string | null
  "ref": "<40 位 commit>",            // string | null，继承 DEPLOY_DONE
  "deploy_env_confirmed": true,
  "env_evidence": "declared",         // "declared" | "missing" | "mismatch"
  "mismatched_case_ids": [],          // env_evidence=mismatch 时列出声明不一致的结果行 id
  "missing_case_ids": [],             // env_evidence=missing 时列出缺少声明的结果行 id
  "fresh_results": true,              // 未运行 smoke.command、只汇总已有结果时为 false
  "verified": true,
  "ledger_written": true              // 无活跃提案时为 false（不写账本），deploy_id / ref 为 null、deploy_env_confirmed 为 false
}
```

- 门禁新增失败原因 `gate.reason = "SMOKE_ENV_EVIDENCE_MISMATCH"`（登记表存在且任一结果行 `target_environment` 与 `target` 不一致），此时写 `SMOKE_FAIL`、退出码 1。
- 前置新增错误码（错误 envelope，退出码 1，不运行 `smoke.command`、不写 smoke marker、不写账本）：`ENV_REGISTRY_INVALID`、`ENV_REQUIRED`、`ENV_UNKNOWN`、`SMOKE_ENV_MISMATCH`（以上只在登记表存在时产生），以及**无论有无登记表**都可能出现的 `SMOKE_DEPLOY_MARKER_INVALID`（存在活跃提案且 `DEPLOY_DONE` 非空损坏或无法读取）。无登记表时合法 marker 的环境标签与 `--env` 不一致不报错。
- `SMOKE_DEPLOY_MARKER_INVALID` 的 `error.details`（来源变更 fix-environment-registry-review-gaps，决策 C01）：

```jsonc
// DEPLOY_DONE 内容非法（非空损坏）
"error": {
  "code": "SMOKE_DEPLOY_MARKER_INVALID",
  "message": "…",                     // 文本不变，仍列出问题
  "details": { "problems": ["ref", "recorded_at"] }   // 问题字段名或诊断项，非空数组
}
// DEPLOY_DONE 存在但无法读取（被目录替代、权限不足、检查后消失）
"error": {
  "code": "SMOKE_DEPLOY_MARKER_INVALID",
  "message": "…",
  "details": { "problems": ["unreadable"], "reason": "EACCES: permission denied, open '…/DEPLOY_DONE'" }
}
```

- 写入阶段错误码 `SMOKE_LEDGER_WRITE_FAILED`（错误 envelope，退出码 1；只在存在活跃提案且传入 `--env`、需要追加账本时产生，与有无登记表无关；来源变更 fix-environment-registry-review-gaps，决策 C02）。smoke 先追加账本、后写 smoke marker（`spec/environments.md` §5.1）：
  - 账本追加失败（含账本锁等待超时）：不写、不改任何 smoke marker，账本无本次的行或残片；
  - 账本已写、随后标记阶段失败（写目标 marker 失败，或目标 marker 已写成、删除对侧 marker 失败）：按执行前快照恢复 `SMOKE_PASS` / `SMOKE_FAIL` 并撤销本次账本行；恢复动作逐项捕获，恢复失败不抛未捕获异常，以 `rollback` 如实报告。
  - `smoke-report.md` 可能已按本次门禁结论写出，保留，`message` 说明这一点。

```jsonc
"error": {
  "code": "SMOKE_LEDGER_WRITE_FAILED",
  "message": "…",
  "details": {
    "stage": "ledger",                // "ledger"：账本追加失败；"marker"：账本已写、标记阶段失败
    "reason": "deployment ledger is locked by another openlogos process (…)",
    "gate_result": "PASS",            // 本次门禁结论，"PASS" | "FAIL"
    "rollback": "complete",           // 仅 stage=marker 时出现："complete" | "incomplete"
    "rollback_problems": []           // 仅 stage=marker 时出现：未能恢复的位置及原因；rollback=complete 时为 []
  }
}
```

### `openlogos status`

- 有登记表时顶层新增 `environments`（EnvView 数组，见「`openlogos env list|show|check --format json`」公共对象）与 `environment_ledger`（Ledger 对象）。
- 登记表存在但非法时 `environments` 为 `[]`，并新增 `environment_registry_error`：`{ "code": "ENV_REGISTRY_INVALID", "message": "…" }`；退出码不因此改变。
- 登记表不存在时以上三个字段都不出现。`status` 不发起任何网络请求。

## `openlogos deploy --format json`（environment-deploy）

> 来源变更：environment-deploy（决策 C04～C12）。行为与判据的权威定义见 `spec/environments.md` §11；本节只定义 JSON 形态。信封沿用 §1.2，`command` 为 `"deploy"`；错误沿用 §6 通用错误 envelope（附加字段约定见「deploy-done / smoke / status 环境字段」开头）。

### deploy 用法

```bash
openlogos deploy --env <id|alias> [--ref <revision>] [--rollback] [--channel proposal|version] [--dry-run] --format json
openlogos deploy --env <id|alias> --complete <deploy_id> --result done|failed --format json
openlogos deploy --env <id|alias> --abandon <deploy_id> --format json
openlogos deploy --env <id|alias> --reconcile --format json
```

### deploy 成功输出（stdout，退出码 0）

```jsonc
{
  "command": "deploy",
  "version": "<cli-version>",
  "timestamp": "<ISO-8601>",
  "data": {
    "status": "done",                    // "done" | "dry-run" | "awaiting-agent" | "reconciled" | "still-running" | "abandoned"
    "environment": "prod",               // 解析后的 id
    "deploy_id": "6f1c…",                // dry-run 时为 null
    "channel": "version",                // "proposal" | "version"
    "mode": "script",                    // "script" | "ci" | "agent"
    "ref_input": "v1.0.4",
    "ref_requested": "<40 位 commit>",
    "ref": "<40 位 commit>",             // 已确认的部署版本；未确认为 null
    "ref_source": "explicit",            // "explicit" | "ci-reported" | "unknown"
    "rollback": false,
    "rollback_from": null,
    "duration_ms": 41230,
    "ci": null,                          // ci 方式：{"provider","run_id","run_url","conclusion","reported_ref"}
    "log_path": "logos/.openlogos-runtime/deploy-logs/6f1c….log",
    "output_tail": "…",                  // 已遮盖密钥；末尾 80 行或 8 KiB
    "ledger_written": true,
    "proposal": null,                    // 提案通道：{"slug","marker_path","deploy_tasks_checked","deploy_tasks_total","cleared_smoke_markers","deployment_report_path","next_step"}
    "plan": null,                        // dry-run：{"workdir","script","args","workflow","dispatch_ref","inputs","timeout_sec"}；agent：{"plan_path","plan_section"}
    "warnings": []                       // [{"code":"DEPLOY_REF_UNCONFIRMED","message":"…","requested":"…","reported":"…"}]
  }
}
```

- `status=dry-run`：只做检查，`deploy_id`、`ref`、`duration_ms`、`log_path`、`output_tail` 为 null，`ledger_written=false`，`plan` 给出将要执行的内容。
- `status=awaiting-agent`：agent 方式开始阶段，已登记未决记录，`ledger_written=false`，`plan` 给出部署方案位置与章节。
- `status=reconciled`：`--reconcile` 查到远程已完成并补记终态记录；`still-running`：远程仍在运行，环境保持占用，`ledger_written=false`。
- `status=abandoned`：`--abandon` 解除未决记录并追加 `result=unknown`、`failure_reason=abandoned` 的记录。
- 成功但版本未确认时 `status` 仍为 `done`，`ref` 为 null、`ref_source="unknown"`，`warnings` 含 `DEPLOY_REF_UNCONFIRMED`。

### deploy 失败输出（stderr，退出码 1）

部署已执行但失败、结果未知或记录失败时，错误 envelope 的 `error.details` 带本次部署信息：

```jsonc
"error": {
  "code": "DEPLOY_FAILED",               // 或 "DEPLOY_RESULT_UNKNOWN" / "DEPLOY_RECORD_FAILED"
  "message": "…",
  "details": {
    "deploy_id": "6f1c…",
    "environment": "prod",
    "channel": "proposal",
    "mode": "script",
    "ref_requested": "<40 位 commit>",
    "exit_code": 3,                      // 非 script 方式或超时为 null
    "timed_out": false,
    "failure_reason": "exit-code",       // 见 spec/environments.md §5.2
    "ci": null,
    "log_path": "logos/.openlogos-runtime/deploy-logs/6f1c….log",
    "output_tail": "…",
    "ledger_written": true,
    "deployed": false,                   // 仅 DEPLOY_RECORD_FAILED 为 true
    "unwritten_record": null             // 仅 DEPLOY_RECORD_FAILED：未能写入的账本记录原文
  }
}
```

- 前置拒绝（零执行、零写入）使用不带 `details` 的通用错误 envelope，错误码：`PROJECT_NOT_INITIALIZED`、`ENV_REGISTRY_NOT_FOUND`、`ENV_REGISTRY_INVALID`、`ENV_REQUIRED`、`ENV_UNKNOWN`、`ENV_REF_UNRESOLVED`、`DEPLOY_NOT_CONFIGURED`、`DEPLOY_ARGS_CONFLICT`、`DEPLOY_REF_REQUIRED`、`DEPLOY_ROLLBACK_TARGET_MISSING`、`DEPLOY_GIT_REQUIRED`、`DEPLOY_WORKTREE_MISMATCH`、`DEPLOY_SCRIPT_MISSING`、`DEPLOY_SCRIPT_NOT_EXECUTABLE`、`DEPLOY_CI_UNAVAILABLE`、`DEPLOY_CI_REF_NOT_DISPATCHABLE`、`DEPLOY_SECRETS_MISSING`、`DEPLOY_PENDING_NOT_FOUND`，以及提案通道沿用的 `NO_ACTIVE_CHANGE`、`CHANGE_NOT_FOUND`、`VERIFY_NOT_PASSED`、`DEPLOYMENT_DECISION_CONFLICT`、`DEPLOYMENT_NOT_REQUIRED`、`DEPLOY_TASKS_MISSING`。
- `DEPLOY_IN_PROGRESS` 的 `error.details` 为 `{"holder": {"deploy_id","mode","started_at","pid","run_id","run_url","unresolved"}}`。
- `DEPLOY_SECRETS_MISSING` 的 `error.details` 为 `{"missing": ["PROD_TOKEN"]}`，只列名字。
- 文本模式：实时输出部署过程，结束时打印结论、`deploy_id`、已确认版本与 `log_path`；错误打印 `Error: [<code>] <message>`。

## smoke / env / status 部署字段增量（environment-deploy）

> 来源变更：environment-deploy（决策 C06、C15）。以下字段、写入与错误码只在部署执行已启用时出现（`spec/environments.md` §1：登记表中至少一个环境配置了 `deploy`，或账本中已有 `openlogos deploy` 写出的记录）；未启用的项目（含无登记表的项目）输出与写入与引入前逐字一致，既有字段语义不变。

### smoke 部署身份字段（environment-deploy）

- 前置新增错误码 `SMOKE_DEPLOY_SUPERSEDED`（错误 envelope，退出码 1，零副作用）：部署执行已启用（`spec/environments.md` §1）、传入 `--env` 且存在活跃提案时，`DEPLOY_DONE.deploy_id` 不是账本中该环境最近一条 deploy 记录（`spec/environments.md` §4.2「部署身份核对」）：

```jsonc
"error": {
  "code": "SMOKE_DEPLOY_SUPERSEDED",
  "message": "…",
  "details": {
    "marker": { "deploy_id": "6f1c…", "ref": "<40 位 commit>" },
    "latest": { "deploy_id": "9a2b…", "ref": "<40 位 commit>", "channel": "version", "result": "done" }
  }
}
```

- 无活跃提案、部署执行已启用且传入 `--env` 时，`environment_evidence` 的 `deploy_id`、`ref` 取自账本中该环境最近一条 deploy 记录（无记录为 null），`deploy_env_confirmed` 在该记录 `result=done` 时为 true，`ledger_written=true`（追加 `slug` 为 null 的 smoke 记录）；不写任何提案 marker。`verified` 规则不变。

### env 与 status 部署视图字段（environment-deploy）

- EnvView（`env list` 的 `environments[]`、`env show` 的顶层视图字段、`status` 的 `environments[]`）在部署执行已启用时新增 `previous_ref`、`deploy_mode`、`deploy_in_progress`；`current_ref` 改为最近一条成功部署的已确认版本（成功但未确认时为 null）；`last_deploy` 新增 `result`、`channel`、`mode`、`ref_requested`、`failure_reason`（旧形态记录为 null）。字段定义见 `spec/environments.md` §7.1：

```jsonc
{
  "id": "prod", "name": "生产环境", "tier": "prod",
  "current_ref": "<40 位 commit>",
  "previous_ref": "<40 位 commit>",      // string | null，回滚目标
  "deploy_mode": "script",               // "script" | "ci" | "agent" | null
  "deploy_in_progress": null,            // {"deploy_id","mode","started_at","run_id","run_url","unresolved"} | null
  "last_deploy": { "deploy_id": "…", "slug": null, "ref": "…", "ref_source": "explicit", "result": "done",
                   "channel": "version", "mode": "script", "ref_requested": "…", "failure_reason": null,
                   "observed_head": "…", "observed_dirty": false, "recorded_at": "…" },
  "last_smoke": { /* 不变 */ }
}
```

- `env show` 的 `history[]` 中 deploy 记录带全部扩展字段（`spec/environments.md` §5.2）。
- `env check` 的 `errors[]` 新增 `deploy` 子字段的 `ENV_FIELD_INVALID` 条目（`field` 形如 `deploy.script`）；配置了 `deploy` 的环境额外报告 `secrets` 存在性与 ci 方式的 `gh` 可用性（只报是否满足，不读取值）。
- `spec/schema/status.schema.json` 覆盖 `environments`、`environment_ledger`、`environment_registry_error` 及本节新增字段（schema 文件在实现中直接修改，不经 delta）。

## `openlogos approve --format json`（environment-promotion-approval）

> 来源变更：environment-promotion-approval（决策 C02、C05、C07）。行为与判据的权威定义见 `spec/environments.md` §12.2；本节只定义 JSON 形态。信封沿用 §1.2，`command` 为 `"approve"`；错误沿用 §6 通用错误 envelope。

### approve 用法

```bash
openlogos approve --env <id|alias> --ref <revision> [--note <文字>] --format json
```

### approve 成功输出（stdout，退出码 0）

```jsonc
{
  "command": "approve",
  "version": "<cli-version>",
  "timestamp": "<ISO-8601>",
  "data": {
    "environment": "prod",                 // 解析后的 id
    "approval_id": "3b0e…",               // 新写入或既有的未使用审批
    "created": true,                       // false：已有该环境该 commit 的未使用审批，幂等返回、未写新行
    "ref": "<40 位 commit>",
    "ref_input": "v1.0.4",
    "approver": "Alice <alice@example.com>", // 只作展示，可为 null
    "note": "发版窗口",                     // 可为 null
    "recorded_at": "<ISO-8601>"            // created=false 时为既有审批的写入时间
  }
}
```

### approve 失败输出（stderr，退出码 1）

- 通用错误 envelope，不带 `details`，错误码：`PROJECT_NOT_INITIALIZED`、`ENV_REGISTRY_NOT_FOUND`、`ENV_REGISTRY_INVALID`、`ENV_REQUIRED`、`ENV_UNKNOWN`、`APPROVAL_NOT_REQUIRED`、`APPROVAL_REF_REQUIRED`、`ENV_REF_UNRESOLVED`；账本写入失败（含账本锁等待超时）为 `APPROVAL_WRITE_FAILED`，账本保持调用前字节。
- 文本模式：成功时打印环境、commit、`approval_id` 与是否新写入；错误打印 `Error: [<code>] <message>`。
- AI 宿主内调用受 guard 宿主原生审批约束（`spec/pretooluse-guard.md`「保护范围变更的宿主原生审批（C14）」），被阻断时命令不执行，不产生本节输出。

## deploy / deploy-done / env / status 晋级与审批增量（environment-promotion-approval）

> 来源变更：environment-promotion-approval（决策 C01、C06～C09）。以下字段与错误码只在目标环境的登记表条目写有 `promote_from` 或 `require_approval` 时出现（`spec/environments.md` §12.1、§7.1）；未写这两个字段的项目输出与引入前逐字一致，既有字段语义不变。

### deploy 参数与错误码（environment-promotion-approval）

- 新增参数 `--force-promote "<理由>"`（`openlogos deploy` 用法见「`openlogos deploy --format json`（environment-deploy）」）。理由为空、目标环境未配置 `promote_from`、与 `--rollback` 或 `--complete` / `--abandon` / `--reconcile` 同用时为 `DEPLOY_ARGS_CONFLICT`。
- 前置拒绝（零执行、零写入）新增两个带 `error.details` 的错误码：

```jsonc
"error": {
  "code": "DEPLOY_PROMOTION_UNVERIFIED",
  "message": "…",
  "details": {
    "environment": "prod",
    "promote_from": "staging",
    "requested": "<40 位 commit>",
    "upstream_current_ref": "<40 位 commit> | null",
    "upstream_candidate_ref": "<40 位 commit> | null"   // 上游最近一条 verified=true smoke 记录的 ref
  }
}
```

```jsonc
"error": {
  "code": "DEPLOY_APPROVAL_REQUIRED",
  "message": "…",
  "details": {
    "environment": "prod",
    "requested": "<40 位 commit>",
    "approve_command": "openlogos approve --env prod --ref <40 位 commit>"
  }
}
```

- 取得环境锁后复核发现审批已被其他部署使用时，同样以 `DEPLOY_APPROVAL_REQUIRED` 结束（零执行），`details` 形态相同。

### deploy 成功输出新增字段（environment-promotion-approval）

- 目标环境为受门环境时，`data` 新增：`approval_id`（字符串或 null）、`promoted_from`（字符串或 null）、`promotion_override_reason`（字符串或 null），取值与本次账本记录一致；`status=awaiting-agent` 时取值与未决记录一致。
- `status=dry-run` 时 `plan` 新增 `approval_id`（将使用的审批或 null）与 `promotion`：通过晋级检查时为 `{"from": "<上游 id>", "verified_ref": "<40 位 commit>"}`，越过时为 `{"override_reason": "<理由>"}`，未配置 `promote_from` 或 `--rollback` 时为 null。

### deploy-done 错误码（environment-promotion-approval）

- `deploy-done --env` 的目标环境为受门环境时以通用错误 envelope（`command: "deploy-done"`）输出 `DEPLOY_DONE_GATED_ENV`，退出码 1，零写入；`message` 提示改用 `openlogos deploy --env <id>`。不带 `details`。

### env 与 status 晋级与审批视图字段（environment-promotion-approval）

- EnvView（`env list` 的 `environments[]`、`env show` 的顶层视图字段、`status` 的 `environments[]`）在该环境登记表条目写有 `promote_from` 或 `require_approval` 时新增四个字段，定义见 `spec/environments.md` §7.1：

```jsonc
{
  "id": "prod", "name": "生产环境", "tier": "prod",
  "promote_from": "staging",               // string | null
  "require_approval": true,                // boolean
  "open_approvals": [                      // 未使用的审批
    { "approval_id": "3b0e…", "ref": "<40 位 commit>", "approver": "Alice <alice@example.com>", "note": null, "recorded_at": "…" }
  ],
  "promotion": { "from": "staging", "candidate_ref": "<40 位 commit>" }   // 未配置 promote_from 时为 null
}
```

- `env show` 的 `history[]` 可含 `kind: "approval"` 的记录（字段见 `spec/environments.md` §5.2）；deploy 记录可带 `approval_id`、`promoted_from`、`promotion_override_reason`。
- `env check` 的 `errors[]` 新增 `promote_from` / `require_approval` 的 `ENV_FIELD_INVALID` 条目（`field` 为字段名）。
- `spec/schema/status.schema.json` 覆盖上述新增字段（可选字段，不提升 `contract.version` 的 major）。

## verify `scope` 按模块限定范围字段

> 归属 `## 4. openlogos verify --format json`（§4.3 字段说明）；来源变更 module-scoped-verify，功能规格 §2.96。**采用 ADDED 子节而非 MODIFIED §4.2 / §4.3**：本节只新增 `scope` 与 `pre_run.commands[].modules` 的定义，不改 §4 既有字段、取值与兼容规则。schema 定义见 `spec/schema/verify.schema.json` 的 `$defs.verifyScope`。

### 何时输出

- 传入 `openlogos verify --all`，或项目已启用模块范围（项目有多个模块，且至少一个模块声明了非空 `modules[].paths`）时，`data` 顶层输出 `scope`。
- **未启用时不输出 `scope` 键**，`pre_run.commands[]` 也不带 `modules`；verify JSON 与引入前逐字节一致。消费方（含 RunLogos）不读 `scope` 也能照常工作。
- `contract.version` 不变（仍为 `1.0.0` / `1.1.0`），因为 `scope` 是顶层的可选新增字段（schema 顶层 `additionalProperties: true`）。

### 字段

```jsonc
"scope": {
  "mode": "module",                  // "module" | "all" | "fallback-full"
  "modules": ["core", "portal-web"],   // 本次范围内的模块 id，按 logos-project.yaml 中的顺序
  "reasons": [                       // mode=module 时列出每个模块进入范围的依据；其余模式为 []
    { "module": "portal-web", "source": "proposal", "ref": "module-scoped-demo" },
    { "module": "portal-web", "source": "delta", "ref": "deltas/test/portal-web-S50-test-cases.md" },
    { "module": "core", "source": "path", "ref": "src-tauri/src/protocol.rs" }
  ],
  "fallback_reason": null,           // mode=fallback-full 时为 { "code", "detail" }，否则 null
  "out_of_scope_result_count": 0     // 被忽略的范围外结果行数
}
```

| 字段 | 类型 | 说明 |
|------|------|------|
| `mode` | string | `module`：按范围 M 执行与核对。`all`：传入 `--all`，按全部模块执行与核对。`fallback-full`：已启用模块范围，但本次无法可靠确定范围，按全部模块执行与核对。 |
| `modules` | string[] | 本次范围内的模块 id，按 `logos-project.yaml` 中的顺序。`all` / `fallback-full` 时为全部已登记模块。 |
| `reasons` | object[] | 仅 `mode=module` 时非空，每条为 `{ module, source, ref }`。`source` 取 `proposal`（提案归属模块，`ref` 为提案 slug）、`delta`（delta 目标文件前缀，`ref` 为 delta 相对提案目录的路径）、`spec`（`logos/resources/` 下带模块前缀的规格文件被改动，`ref` 为文件路径）或 `path`（改动文件命中 `modules[].paths`，`ref` 为文件路径）。同一模块可以有多条依据。 |
| `fallback_reason` | object \| null | 仅 `mode=fallback-full` 时为 `{ code, detail }`，否则为 `null`。`code` 取值见下表；`detail` 写明具体文件或原因。 |
| `out_of_scope_result_count` | integer | 结果文件中属于范围外模块用例的行数。这些行被忽略：不判未定义、不判 `outside_eligible`、不计入 `summary` 统计。`all` / `fallback-full` 时恒为 0。 |

`fallback_reason.code` 取值：

| code | 含义 |
|------|------|
| `no_active_change` | 没有活跃提案，无法确定提案归属与改动 |
| `base_ref_missing` | guard 没有 `baseRef`（引入前创建的提案） |
| `not_git_repository` | 项目不是 git 仓库 |
| `base_ref_unreachable` | `baseRef` 指向的提交在本地不存在（如历史被改写，或部分克隆中本地没有该提交对象——verify 不从远端取回），或检查该提交的调用超过时限；`detail` 写明具体情形 |
| `diff_failed` | 计算改动文件集合的 git 命令失败，包括本地读不到所需的文件内容（verify 不从远端取回）与调用超过时限；`detail` 写明具体情形 |
| `shared_config_changed` | `logos/logos.config.json` 或 `logos/logos-project.yaml` 按字段判断为相关变化：相关字段或清单未列出的字段有变化，或任一侧原文无法严格解析（功能规格 §2.96.3.1）。只有无关字段变化时不产生本原因。`detail` 逐个文件写明：`<路径>（<字段>、<字段>…）`（字段按字典序），或 `<路径>（提案起点中的内容<原因>）` / `<路径>（工作区中的内容<原因>）`，原因为 `不存在`、`读取失败`、`无法解析`、`顶层不是对象` 之一；两个文件都命中时用 `、` 连接，`logos/logos.config.json` 在前 |
| `unmapped_file` | 有改动文件一个模块也归不到；`detail` 为首个文件路径与总数 |
| `module_paths_invalid` | 某模块的 `paths` 不合法；`detail` 点名模块与非法项 |

### `pre_run.commands[].modules`

启用模块范围或传入 `--all` 时，`pre_run.commands[]` 的每条记录新增 `modules`：该命令所属命令组服务的模块 id 数组，按 `logos-project.yaml` 顺序。多个模块共用同一命令组时，该组只执行一次，`modules` 列出全部这些模块。命令失败时，`gate.reason` 仍为既有的 `pre_run_failed`，由 `modules` 标出失败命令属于哪些模块。

### 诊断

`verify.modules` 中出现未在 `logos-project.yaml` 登记的模块 id 时，`pre_run.diagnostics` 追加一条警告，内容含 `verify_module_unknown` 与该 id。该项被忽略，不改变 `gate`。

### 文本输出与验收报告

文本输出与验收报告 Summary 表新增一行「范围 / Scope」，例如 `module（portal-web）`、`all`、`fallback-full（unmapped_file：scripts/x.sh 等 3 个文件）`。未启用时不出现该行。

## smoke / env / next 按模块区分增量（module-scoped-env-smoke）

> 来源变更 module-scoped-env-smoke（决策 C01；proposal-r1 F1、F2），功能规格 §2.98，规范见 `spec/environments.md` §14。**采用 ADDED 子节而非 MODIFIED**：本节只新增可选字段与 `next` 命令文本的取值规则，不改 `## 5. openlogos smoke --format json`、`openlogos env list|show|check --format json`、`### 11.2 auto_execute` 既有字段、取值与兼容规则。未启用按模块区分（`spec/environments.md` §14.1）的项目，下列 `scope`、`modules` 一律不输出，envelope 逐字节不变。

### smoke `scope`（data 顶层，可选）

启用按模块区分时输出：

| 字段 | 类型 | 说明 |
|---|---|---|
| `scope.mode` | `"module"` \| `"project"` | 目标模块确定为 `module`；未传 `--env` 且无活跃提案、或环境不属于任何模块 / 属于多个模块而无可取的提案模块时为 `project`（全部用例、项目级命令） |
| `scope.module` | string \| null | 目标模块 id；`mode=project` 时为 null |
| `scope.context` | `"proposal"` \| `"version"` | 部署上下文（`spec/environments.md` §14.3）：`proposal` 沿用提案前置、`DEPLOY_DONE` 与提案标记；`version` 不读写任何提案标记，部署身份取账本 |
| `scope.reasons` | string[] | 确定目标模块的依据，取值 `env`（`--env` 属于该模块的环境集合）、`proposal`（取活跃提案模块） |
| `scope.fallback_reason` | object \| null | `mode=project` 时说明原因：`{ code, detail }`，`code` 取 `no_env_no_proposal`、`env_unattributed`、`env_shared` |
| `scope.out_of_scope_result_count` | integer | 结果行 ID 在 smoke 规格中已定义、但不在本次最终应覆盖集合 S（`spec/environments.md` §14.5）中而被忽略的条数；S 内的结果（含其他模块前缀的变更用例）不计入此数 |
| `scope.command_source` | `"module"` \| `"project"` | 实际所用 smoke 命令来自 `smoke.modules.<id>` 还是项目级 |

- `summary.defined_count`、`uncovered_cases` 等既有字段按本次范围计算（`spec/environments.md` §14.5）；`mode=project` 时与未启用相同。
- `diagnostics` 新增警告 `smoke_module_unknown`（`smoke.modules.<id>` 未登记）。
- 版本上下文时 `environment_evidence` 的 `deploy_id`、`ref`、`deploy_env_confirmed` 取自账本中该环境最近一条 deploy 记录，`ledger_written=true`（追加 `slug` 为 null 的 smoke 记录），与「smoke 部署身份字段（environment-deploy）」无活跃提案分支同一口径；不写任何提案 marker。

### smoke / deploy-done / deploy 新增错误码

- `ENV_MODULE_MISMATCH`（退出码 1，stderr error envelope）：`error.details` = `{ module, environment, module_environments }`，`module_environments` 为目标模块的环境集合 E(m)（未声明时为 `[]`）。
- `ENV_GATE_REFERENCE_UNKNOWN`：启用时也由 `deploy-done` / `smoke` / `deploy` 在任何写入前输出，`error.details` = `{ module, invalid_references }`。

### `env list` / `env show` 环境条目 `modules`（可选）

启用按模块区分时，每个环境条目新增 `modules: string[]`——在 `deployment_gates.<module>.environments` 中声明了该环境（按 id 或别名解析）的模块 id，按 `logos-project.yaml` 模块顺序；无模块声明时为 `[]`。未启用时不输出。`env check` 的 data 不变。

### `next --auto` 的 smoke 命令文本

`### 11.2 auto_execute` 表中 `ready-to-smoke` 一行的 `command` 取值细化：活跃提案 `DEPLOY_DONE` 为合法新格式且 `environment` 非空时为 `openlogos smoke --env <environment>`；旧空格式、`environment` 为 null 或读取失败时仍为 `openlogos smoke`。与是否启用按模块区分无关；字段集合与类型不变。

## `openlogos branch sync|status --format json`（branch-sync-generated-files）

> 来源变更：branch-sync-generated-files（决策 C01）。行为与判据的权威定义见 `spec/branch-sync.md`；本节只定义 JSON 形态。信封沿用 §1.2，`command` 为 `"branch sync"` 或 `"branch status"`；错误沿用 §6 通用错误 envelope。

### branch 用法

```bash
openlogos branch sync   [--base <ref>] --format json
openlogos branch status [--base <ref>] --format json
```

### branch sync 输出（stdout，退出码 0 或 2）

结果为 `synced`、`up-to-date` 时退出码 0；结果为 `conflicts` 时仍是 stdout 上的 success envelope，退出码 2——命令本身执行成功，只是还有冲突需要处理，调用方需要读取 `data` 才能继续。

```jsonc
{
  "command": "branch sync",
  "version": "<cli-version>",
  "timestamp": "<ISO-8601>",
  "data": {
    "result": "conflicts",                 // "synced" | "up-to-date" | "conflicts"
    "branch": "proposal/add-export",       // HEAD 分离时为 null
    "base": {
      "ref": "origin/main",                // 解析所用的引用原文
      "source": "remote-default",          // "flag" | "config" | "remote-default"
      "commit": "<40 位 commit>"
    },
    "merge_base": "<40 位 commit>",
    "head_before": "<40 位 commit>",
    "head_after": "<40 位 commit>",        // synced：同步后的 HEAD（纯快进时等于 base.commit，否则为合并提交）；up-to-date / conflicts：等于 head_before
    "fast_forward": false,                 // true：纯快进（本分支没有自己的提交，且没有被跟踪的标记需要删除）；其余为 false
    "replaced": [                          // 同步处置清单内被处置的文件，按 path 升序；up-to-date 时为 []
      { "path": "logos/resources/verify/acceptance-report.md", "action": "took-base" },
      { "path": "logos/resources/verify/team-acceptance-report.md", "action": "deleted" }
    ],
    "registry": {
      "path": "logos/logos-project.yaml",
      "status": "merged",                  // "merged" | "not-needed" | "skipped" | "conflict"
      "reason": null,                      // status=skipped 时的原因："missing" | "unparsable" | "shape-unsupported"；其余为 null
      "counters": [                        // 仅列出本次条目合并中处理过的整数计数器；其他 status 下为 []
        { "name": "scenario_counter", "base": 44, "ours": 45, "theirs": 46, "merged": 46, "both_advanced": true }
      ],
      "index_backfilled": 0,               // 条目合并后资源索引补录的条数
      "conflicts": []                      // status=conflict 时非空，见下
    },
    "remaining_conflicts": [               // 按 path 升序；result=conflicts 时非空，其余为 []
      { "path": "logos/resources/prd/1-product-requirements/core-01-requirements.md", "category": "spec", "reason": "git-conflict" }
    ],
    "invalidated_markers": [               // 按 slug 升序；每项的 markers 按名称升序；没有被清除的标记时为 []
      { "slug": "add-export", "markers": ["VERIFY_PASS"] }
    ],
    "diagnostics": [                       // 可为 []
      { "code": "counter_both_advanced", "message": "…", "counter": "scenario_counter" }
    ]
  }
}
```

字段说明：

- `replaced[].action`：`took-base`（取主分支内容）或 `deleted`（主分支没有、本分支有，已删除）。两边内容本就相同的路径不出现。
- `registry.status`：`merged` 已按条目合并并写回；`not-needed` 至多一边改过登记表，沿用 git 的结果；`skipped` 无法做条目合并（见 `reason`），沿用 git 的结果；`conflict` 条目合并出现冲突，未写回。
- `registry.conflicts[]`：每项 `{ "field": "scenarios", "key": "S44", "kind": "both-added-different" }`。`field` 为登记表顶层字段名；`key` 为键控列表中的键，整字段冲突时为 `null`；`kind` ∈ `both-added-different` | `both-modified` | `delete-modify`。按 `field`、`key` 升序。
- `remaining_conflicts[].category` ∈ `registry` | `config` | `spec` | `verify-record` | `proposal` | `other`；`reason` ∈ `git-conflict` | `registry-entry-conflict` | `baseline-run-diverged`。同一路径只出现一次；同时命中多个原因时取 `registry-entry-conflict`、`baseline-run-diverged`、`git-conflict` 中排在前面的一个。
- `result` 与其他字段的关系：`conflicts` ⟺ `remaining_conflicts` 非空；`registry.status=conflict` 时登记表必在 `remaining_conflicts` 中；`up-to-date` 时 `replaced`、`invalidated_markers`、`remaining_conflicts` 均为 `[]`，`registry.status` 为 `not-needed`，`fast_forward` 为 `false`。
- `diagnostics[].code` 目前只有 `counter_both_advanced`（附 `counter` 字段）。消费方遇到未知 code 应忽略该条。

消费方约定：是否还有冲突以 `result` 与 `remaining_conflicts` 为准，不以 git 索引的未合并状态为准（原因为 `registry-entry-conflict`、`baseline-run-diverged` 的路径在索引中不一定呈现为未合并）。

### branch status 输出（stdout，退出码 0）

```jsonc
{
  "command": "branch status",
  "version": "<cli-version>",
  "timestamp": "<ISO-8601>",
  "data": {
    "branch": "proposal/add-export",       // HEAD 分离时为 null
    "head": "<40 位 commit>",
    "base": { "ref": "origin/main", "source": "remote-default", "commit": "<40 位 commit>" },
    "merge_base": "<40 位 commit>",
    "behind": 3,                           // 主分支有而本分支没有的提交数
    "ahead": 5,                            // 本分支有而主分支没有的提交数
    "up_to_date": false                    // behind == 0
  }
}
```

### branch 失败输出（stderr，退出码 1）

通用错误 envelope。除 `BRANCH_SYNC_CONFIG_INVALID`、`BRANCH_UNTRACKED_COLLISION` 与 `BRANCH_SYNC_FAILED` 外不带 `details`。

| 错误码 | 命令 | 说明 |
|---|---|---|
| `PROJECT_NOT_INITIALIZED` | sync / status | 当前目录不是 OpenLogos 项目根 |
| `BRANCH_NOT_GIT_REPO` | sync / status | 不在 git 仓库内，或 git 不可用 |
| `BRANCH_BASE_UNRESOLVED` | sync / status | 主分支无法确定，或给出的引用解析不到提交；message 提示用 `--base` 指定 |
| `BRANCH_NO_MERGE_BASE` | sync / status | 本分支与主分支没有共同起点 |
| `BRANCH_OPERATION_IN_PROGRESS` | sync | 有进行中的合并、变基、拣选、回退或二分查找 |
| `BRANCH_WORKTREE_DIRTY` | sync | 已跟踪的文件有未提交改动 |
| `BRANCH_SYNC_CONFIG_INVALID` | sync | `branch_sync` 配置非法，或同步处置清单中有路径与保护路径重叠；`error.details` = `{ "entries": [{ "config_key": "branch_sync.replace_paths", "value": "…", "reason": "outside-verify-dir" }] }`。`config_key` 取 `branch_sync.replace_paths`、`branch_sync.base_branch`、`verify.result_path`、`verify.regression_result_path`、`verify.incremental_result_path` 之一（后三项只会带 `protected-path`）；`reason` 取 `syntax`、`outside-verify-dir`、`protected-path`、`type` 之一；`entries` 按 `config_key`、`value` 升序 |
| `baseline_commit_in_progress` | sync | 拿不到模块事务锁，或持锁检查时存在未终结或损坏的基线提交记录；沿用基线事务既有的错误码 |
| `BRANCH_UNTRACKED_COLLISION` | sync | 主分支新增的路径在工作区已被未跟踪或被忽略的文件、目录占用；`error.details` = `{ "paths": ["…"] }`，按升序；合并未发起 |
| `BRANCH_SYNC_MERGE_FAILED` | sync | git 因其他原因拒绝发起合并，仓库状态未变；message 含 git 的原始报错 |
| `BRANCH_SYNC_FAILED` | sync | 合并发起后中途失败；`error.details` = `{ "step": "replace", "restored": true }`，`step` 取 `replace`、`registry`、`markers`、`commit` 之一；`restored: false` 表示中止合并也失败，仓库可能仍处于合并进行中 |

除 `BRANCH_SYNC_FAILED` 且 `restored: false` 外，以上错误发生时工作区、索引与分支指向均与执行前一致。

文本模式：成功时逐行打印结果、主分支与共同起点、被处置的文件、登记表状态、剩余冲突与被清除的标记；错误打印 `Error: [<code>] <message>`。

## change-lint 企业知识检查（L10，S45 enterprise-knowledge-base）

> 归属 `## 3.15 openlogos change-lint --format json`。本子节为 change-lint 新增检查层 L10（企业知识），只扩充 `violations[].code` 闭合枚举与 `warnings[].code` 命名空间，不改 §3.15 的信封、字段（violation 仍为 `code` / `path` / `message` / `fix_hint`，不新增 `details` 等字段）、排序与 exit code 三分流；L10 码不带 `flow_reason`。采用 ADDED 子节而非 MODIFIED 既有枚举表，以免整节替换触发 L8 守恒对既有子节的携带负担。规则权威：功能规格 §2.102.10。

### 新增 violation code（进入 `ChangeLintViolationCode` 闭合枚举）

| 检查项 | code | 触发 | `path` | fix_hint 语义 |
|---|---|---|---|---|
| L10 | `knowledge_reference_unknown` | 本提案触及的场景目标中，「适用业务约束」表首列的 `KXX` / `KXX-Rn` 在有效知识视图中不存在，或目标条目结构无效 | 场景 delta 路径；`message` 含行号与引用文本，目标结构无效时注明 | 核对拼写，在 `deltas/knowledge/` 规划对应条目，或补齐目标条目的结构 |
| L10 | `knowledge_id_duplicate` | 有效知识集合内两个文件使用同一 KXX，或同一条目内重复 Rn；本提案场景引用到重号 ID 时同样报出 | 本提案涉及的那个来源路径；`message` 同时列出两个来源路径 | 合并前把本提案新增的条目重编号，并同步改写本提案内的引用 |
| L10 | `knowledge_removal_forbidden` | `deltas/knowledge/` 对已合并条目写 `REMOVED` / `REMOVED-ITEMS`；已合并 KXX 的文件名改变；已合并的条目或规则在合成结果中消失 | 对应知识 delta 路径；无对应 delta 的恢复目标用实际恢复的规范目标路径 | 改为把条目或规则状态标为 `deprecated` |
| L10 | `knowledge_retired_id_mutated` | 已生效版本中为 `deprecated` 的条目，在候选后态中 H1、「元数据」、「规则」表任一行或「说明」节正文与已生效版本不逐字一致（含状态改回 `active`）；或已生效版本中为 `deprecated` 的规则行，其「规则」「状态」「例外」任一列不逐字一致（含待应用修正撤回最后一个知识 delta 后，恢复目标回到合并基线内容） | 对应知识 delta 路径；无对应 delta 的恢复目标用实际恢复的规范目标路径（`logos/resources/knowledge/…`）；`message` 含 ID 与已生效版本路径 | 恢复退役内容；新规则使用新 ID |
| L10 | `knowledge_entry_invalid` | 本提案新增或修改的条目结构无效：H1 未以文件名中的 KXX 开头、缺「元数据」节或 YAML 不可解析、`type` / `scope` / `status` 缺失或取值非法、`scope=module` 而 `module` 为空、`tags` 缺失或为空、`source` 缺失或为空或某项缺 `path` / `version`、`source.path` 不是仓库相对路径、规范化（含 symlink 解析）后不在 `logos/resources/reference/knowledge/` 之内、或指向不存在的文件、`type=rule` 而无规则行、规则表中任一行首列不是本条目的 `KXX-Rn` 或「状态」不是 `active` / `deprecated` | 对应知识 delta 路径；`message` 点名缺失项 | 按条目模板补齐结构 |

- 重号 ID 的引用只报 `knowledge_id_duplicate`，不另报 `knowledge_reference_unknown`。
- 前态与候选后态按合并阶段计算（功能规格 §2.102.6）：首次合并前以磁盘为前态；已合并且无待应用修正时直接读落盘文档、只做引用解析与重号；待应用修正时以合并基线为前态，与 `merge-amend` 同一目标集合。
- 下游判定只读结构化的 `code` 与 `path`；`message` 中的来源路径等供人读与诊断，不作为流程判据。
- **排序**：L10 排在既有检查层之后，同层沿用 §3.15 的 path 字典序 → 源位置出现序 → code → message 全序。
- **消费点同判据**：`openlogos merge` 写入前执行的 change-lint 准入调用同一判据，任一 L10 violation 即拒绝合并、不写任何文件。

### 新增 warning code（`warnings[]` 命名空间）

| code | 触发 | `message` |
|---|---|---|
| `knowledge_reference_deprecated` | 本提案触及的场景引用了 `deprecated` 的条目或规则；或本提案退役的条目 / 规则仍被有效场景视图引用 | 含场景文件路径、行号与被引用的 ID |

- `warnings[]` 的出现 / 省略规则、item 闭合字段（`code`、`message`、`fix_hint`，不含 `path`）与排序沿用「change-lint warnings[]（S38 决策记录提示）」，不影响 `pass` 与 exit code。文件与行写在 `message` 中。

### 零漂移

L10 的启用条件：本提案有 `deltas/knowledge/`，或本提案场景 delta 含「适用业务约束」章节，或提案处于待应用修正阶段且修正目标集合（`merge-amend` 的重组 / 新增 / 恢复三类）含 `logos/resources/knowledge/` 下的目标——撤回最后一个知识 delta、删除空的 `deltas/knowledge/` 目录后，被恢复为合并基线内容的知识目标仍在恢复集合中，照常比较当前已生效版本与候选后态。三者都不满足时 L10 不执行，`change-lint --format json` 输出与本子节引入前除 `timestamp` 外逐字节一致。

## change-lint 企业知识检查增量：标签表（L10，knowledge-direct-intake）

> 归属 `## 3.15 openlogos change-lint --format json` 与「change-lint 企业知识检查（L10，S45 enterprise-knowledge-base）」。本子节只扩充 `violations[].code` 闭合枚举，不改 §3.15 的信封、字段（violation 仍为 `code` / `path` / `message` / `fix_hint`）、排序与 exit code 三分流；新增码不带 `flow_reason`。采用 ADDED 子节而非 MODIFIED 既有枚举表，理由同 S45 首版。规则权威：功能规格 §2.103.11。

### 新增 violation code（进入 `ChangeLintViolationCode` 闭合枚举）

| 检查项 | code | 触发 | `path` | fix_hint 语义 |
|---|---|---|---|---|
| L10 | `knowledge_tag_unknown` | 标签表已启用，本提案新增或修改的条目有标签既不是 `TAGS.md` 中的标签也不是别名 | 对应知识 delta 路径；`message` 含条目 ID 与标签 | 改用表中的标签或别名，或先用 `openlogos knowledge apply` 把标签加入 `TAGS.md` |
| L10 | `knowledge_apply_incomplete` | L10 启用时，在 `knowledge-apply.lock` 读锁区间内发现未完成的知识录入事务（进程中断后尚未回滚），或退避预算内取不到该锁（另一个录入正在提交） | `logos/.openlogos-runtime/knowledge-apply/` | 运行 `openlogos knowledge apply --recover` 后重跑 |
| L10 | `knowledge_tags_missing` | 标签表三态为「已启用但词表丢失」（`TAGS.md` 不存在，而启用标记或 git HEAD 中的 `TAGS.md` 仍在），本提案场景中引用了知识，或本提案含知识 delta | 场景 delta 路径（每处引用一条，`message` 含行号与引用文本）或知识 delta 路径 | 从 git 恢复 `TAGS.md`，或经 `openlogos knowledge apply` 提交完整 `TAGS.md`，或 `openlogos knowledge apply --init-tags` 重新初始化 |

- 既有 `knowledge_reference_unknown` 的触发扩充：标签表已启用时，被引用的目标条目有标签不在表中，视为目标无效，`message` 注明「目标条目标签不在标签表」。
- 既有 `knowledge_entry_invalid` 的触发扩充：`deltas/knowledge/` 下出现 `TAGS.md`、`INDEX.md` 或 `.tags-enabled`，`message` 注明「标签表与索引只能经 `openlogos knowledge apply` / `index` 维护」。
- 标签表三态为「从未启用」时，以上扩充都不生效，L10 与 S45 首版判据一致。
- L10 的启用条件不变；三者都不满足时 `change-lint --format json` 输出与本子节引入前除 `timestamp` 外逐字节一致。

## `openlogos knowledge` 命令组（knowledge-direct-intake）

> 规则权威：功能规格 §2.103。六个子命令共用 §1.2 通用信封，`command` 取值为 `"knowledge apply"`、`"knowledge index"`、`"knowledge check"`、`"knowledge list"`、`"knowledge show"`、`"knowledge refs"`；不携带 `contract` 字段（`contract` 只属于 `status` / `next`）。`status` / `next` 的 JSON 不因本提案变化。

### 共用对象

**issue**（`errors[]` 与 `warnings[]` 的元素，闭合字段）：

```jsonc
{ "code": "knowledge_entry_invalid", "path": "logos/resources/knowledge/core-K05-x.md", "message": "…", "fix_hint": "…" }
```

- `path` 为项目根相对路径；候选目录中的文件写作 `candidate:<候选目录内相对路径>`；无具体文件时为 `null`。
- 排序：`path` 字典序（`null` 最后）→ `code` → `message`。
- `tag_state` 闭合枚举：`"never"` | `"enabled"` | `"missing"`。

**错误码**（`errors[].code`）：S45 既有 `knowledge_entry_invalid`、`knowledge_id_duplicate`、`knowledge_removal_forbidden`、`knowledge_retired_id_mutated`、`knowledge_reference_unknown`，以及本提案新增 `knowledge_tag_unknown`、`knowledge_tags_missing`、`knowledge_tags_invalid`、`knowledge_apply_input_invalid`、`knowledge_apply_conflict`、`knowledge_apply_write_failed`、`knowledge_apply_recover_failed`、`knowledge_apply_incomplete`、`knowledge_apply_busy`（apply / index / `--recover` 等待排他锁超过 30 秒，退出码 2，`result="rejected"`，未做任何恢复或写入）。
**warning 码**（`warnings[].code`）：`knowledge_reference_deprecated`、`knowledge_index_stale`、`knowledge_tag_synonym`。

### `openlogos knowledge apply <候选目录> [--init-tags] --format json` / `openlogos knowledge apply --recover --format json`

```jsonc
"data": {
  "result": "applied" | "rejected" | "unchanged" | "write_failed" | "recovered",
  "rolled_back": true,                     // 仅 result=write_failed 时出现：整批回滚是否成功
  "candidate_dir": "/tmp/tmp.abc",          // 绝对路径；仅 --init-tags 时为 null
  "tag_state_before": "never" | "enabled" | "missing",
  "tag_state_after": "never" | "enabled" | "missing",
  "written": ["logos/resources/reference/knowledge/refund-v3.md", "logos/resources/knowledge/core-K01-refund.md", "logos/resources/knowledge/TAGS.md", "logos/resources/knowledge/.tags-enabled", "logos/resources/knowledge/INDEX.md"],
  "errors": [ /* issue */ ],
  "warnings": [ /* issue */ ]
}
```

- `written` 按实际写入顺序列出；`result` 不是 `"applied"` 时为 `[]`。`"unchanged"` 表示候选与磁盘逐字节相同或 `enabled` 状态下单独 `--init-tags`。
- 退出码：`applied` / `unchanged` / `recovered` → 0；`rejected` → 1；用法错误、项目根不正确、`write_failed` → 2。`write_failed` 时 `errors[]` 含 `knowledge_apply_write_failed`，`message` 写明失败目标；`rolled_back=false` 时另含 `knowledge_apply_recover_failed`，事务日志保留。开始时恢复上一次未完成事务失败 → `result="rejected"`、`errors[]` 含 `knowledge_apply_recover_failed`、退出码 2。
- `--recover`：只恢复未完成事务；有事务且回滚成功 → `result="recovered"`；无未完成事务 → `result="unchanged"`；`written` 为 `[]`，`candidate_dir` 为 `null`。

### `openlogos knowledge index --format json`

```jsonc
"data": { "result": "written" | "unchanged" | "rejected", "path": "logos/resources/knowledge/INDEX.md", "entries": 12, "tag_state": "enabled", "errors": [] }
```

- `tag_state="missing"` 时 `result="rejected"`，`errors[]` 含 `knowledge_tags_missing`，退出码 1；其余退出码 0。

### `openlogos knowledge check --format json`

```jsonc
"data": {
  "tag_state": "enabled",
  "entries": 12,
  "head_compare": "ok" | "unavailable",     // 非 git 项目为 unavailable
  "errors": [ /* issue */ ],
  "warnings": [ /* issue */ ]
}
```

- 只读。退出码：`errors` 为空 → 0；非空 → 1；用法错误或项目根不正确 → 2。

### `openlogos knowledge list [--module <m>] [--tag <t>] --format json`

```jsonc
"data": {
  "tag_state": "enabled",
  "filters": { "module": "core", "tag": null },
  "entries": [
    {
      "id": "K12", "title": "K12：退款限额", "path": "logos/changes/p2/deltas/knowledge/core-K12-refund-limit.md",
      "origin": "resources" | "delta",
      "type": "rule", "scope": "module", "module": "core", "tags": ["退款"], "status": "active",
      "rules_active": 2, "rules_total": 2,
      "valid": true, "problems": []
    }
  ]
}
```

- `entries` 按 KXX 数值升序，同号按 `path`；`origin="delta"` 时 `path` 为提案内 delta 路径。结构无效或标签不在表中的条目 `valid=false`，`problems[]` 为可读说明字符串。
- 退出码：0；用法错误 → 2。

### `openlogos knowledge show <KXX> --format json`

```jsonc
"data": {
  "id": "K04",
  "path": "logos/resources/knowledge/core-K04-settle.md",       // 规范目标路径
  "origin": "resources" | "delta",                              // 本提案是否叠加了 delta
  "delta_path": "logos/changes/p2/deltas/knowledge/core-K04-settle.md",  // origin=delta 时出现
  "content": "# K04：结算规则\n…",                              // 有效知识视图中的合成后全文（与合并结果逐字节一致）
  "rules": [ { "id": "K04-R1", "rule": "…", "status": "active", "exception": "无" } ],
  "valid": true, "problems": []
}
```

- 不存在 → 退出码 1，`errors[]` 含 `knowledge_reference_unknown`；重号 → 退出码 1，`errors[]` 含 `knowledge_id_duplicate`（`message` 列出各来源）；参数不匹配 `^K\d+$` → 退出码 2；成功 → 0。

### `openlogos knowledge refs <KXX|KXX-Rn> --format json`

```jsonc
"data": {
  "query": "K03-R1",
  "target_status": "active" | "deprecated" | "unknown" | "invalid" | "duplicate",
  "refs": [
    { "scenario_path": "logos/resources/prd/3-technical-plan/2-scenario-implementation/core-S12-refund.md", "line": 88,
      "ref": "K03-R1", "level": "rule" | "entry", "location": "Step 4「提交退款」", "exception": "无", "origin": "resources" | "delta" }
  ]
}
```

- `refs` 按 `scenario_path` → `line` 排序；没有引用时为 `[]`。参数不匹配 `^K\d+(-R\d+)?$` → 退出码 2；其余退出码 0。
- **未完成事务与读锁**：`check` / `list` / `show` / `refs` 在 `knowledge-apply.lock` 读锁区间内读取（功能规格 §2.103.4「事务」第 6 条）。区间内存在未完成的录入事务，或退避预算内取不到锁时，`list` / `show` / `refs` 不输出视图数据，`data` 为 `{"errors": [issue]}`（含 `knowledge_apply_incomplete`，`message` 区分「上一次录入被中断」与「另一个录入正在进行」），退出码 1；`check` 在事务未完成时照常输出并在 `errors[]` 中报告，取不到锁时与前三者相同；`index` 先取写锁、恢复再生成。

## `openlogos history` 命令组与 verify / smoke 的 history 字段（verification-history）

> 规则权威：功能规格 §2.104；留存约定见 `spec/test-results.md`「验收历史留存（verification-history）」。两个子命令共用 §1.2 通用信封，`command` 取值为 `"history list"`、`"history show"`；不携带 `contract` 字段（`contract` 只属于 `status` / `next`）。

### verify / smoke 的 `data.history`

本次运行开启了历史（命令通过前置检查、进入执行或结果采集）时输出 history 元数据：到达最终门禁时在成功信封的 `data.history`；进入执行后以既有错误早退（`NO_TEST_RESULTS`、`NO_TEST_CASES`、`NO_SMOKE_RESULTS`、`NO_SMOKE_CASES`）时，沿用 §6 的 stderr 错误信封、既有错误码与退出码，经 `makeErrorEnvelope` 扩展字段放在 `error.details.history`（该错误已有 `details` 对象时作为其 `history` 键追加，不改其余键）；进入执行前被拒绝时不出现。

```jsonc
"history": {
  "run_id": "20261122T061530123Z-verify-a1b2c3",
  "index_path": "logos/resources/verify/history/20261122T061530123Z-verify-a1b2c3.json",  // 项目根相对路径
  "run_dir": "logos/changes/vh-demo/verify-runs/20261122T061530123Z-verify-a1b2c3",     // 无活跃提案时为 null
  "raw_location": "proposal" | "local" | "none",
  "write_status": "written" | "failed",
  "write_error": { "code": "verification_history_write_failed", "layer": "index" | "proposal" | "local", "path": "logos/resources/verify/history/…" }  // 仅 write_status=failed 时出现
}
```

- `write_status="failed"` 时 `write_error` 点名失败层与路径；门禁、退出码与其余字段不受影响。
- `spec/schema/verify.schema.json` 顶层允许附加字段，`history` 作为可选字段出现不改变该 schema 的校验结果；既有字段与 golden 中的其他字段不变。

### 结果路径运行锁冲突

- verify / smoke 在开启运行时若任一有效结果路径被其他运行持有，按 §6 错误信封输出到 stderr：`error.code = "RESULT_PATH_BUSY"`，`message` 点名冲突路径（项目根相对），`error.details.paths` 列出全部冲突路径，退出码 2；不写历史、不出现 history 元数据。

### 共用对象：run

`history list` 的元素与 `history show` 的 `run` 为中央索引记录本身（`schema: "openlogos/verification-run@1"`，字段闭合，见功能规格 §2.104.3）：

```jsonc
{
  "schema": "openlogos/verification-run@1",
  "run_id": "20261122T061530123Z-verify-a1b2c3",
  "kind": "verify" | "smoke",
  "started_at": "2026-11-22T06:15:30.123Z",
  "finished_at": "2026-11-22T06:16:02.004Z",
  "outcome": "completed" | "aborted",
  "gate": { "result": "PASS" | "FAIL" | null, "reason": "failed_cases" },
  "error_code": null,
  "proposal": { "slug": "vh-demo", "run_dir": "verify-runs/20261122T061530123Z-verify-a1b2c3" },  // 或 null
  "module_scope": ["core"],                // 或 null
  "verify_mode": "slice-checkpoint" | "final" | null,
  "attempted_slice_id": "slice-01-demo",   // 或 null
  "environment": null,                     // smoke 为目标环境 id
  "deploy_id": null,                       // smoke 为核对的 deploy_id
  "counts": { "defined": 3, "executed": 3, "passed": 1, "failed": 2, "skipped": 0, "uncovered": 0 },
  "failed_ids": ["UT-S01-01", "UT-S01-02"],
  "skipped_ids": [],
  "uncovered_ids": [],
  "flaky_ids": [],                         // 可选；verify 判为偶发的用例 ID（verify-flaky-rerun）
  "level": "proposal" | "release",         // 可选；verify 的验收级别（layered-verification）
  "platform": "darwin-arm64",              // 可选；verify 运行所在平台（layered-verification）
  "result_source": "executed" | "reused" | "none",
  "commit": { "head": "000ac05…", "dirty": false },
  "cli_version": "0.16.20",
  "raw_location": "proposal" | "local" | "none"
}
```

`result_source: "none"`（verify-self-sufficient-cases）出现在 verify 没有执行任何命令、也没有读取结果就判 FAIL 的记录中：环境预检类原因（`verify_requirements_invalid`、`acceptance_requirement_undeclared`、`verify_env_not_ready`），以及分层验收在执行前判定的 `main_path_invalid`、`main_path_over_limit`（layered-verification）。这类记录 `outcome` 为 `"completed"`，`gate.result` 为 `"FAIL"`、`gate.reason` 为该原因，`counts` 各项为 null，各 ID 数组为空。`history show` 对这类记录不给出逐用例结果；报告快照按既有留存策略提供——有活跃提案时从提案完整记录（`raw_in_proposal: true`）或本机原文目录（`raw_in_proposal: false`）读取，无活跃提案时只有中央索引、注明本次没有完整记录。0.16.24 之前的读取方把它当作损坏记录跳过并提示。

`flaky_ids`（verify-flaky-rerun）：0.16.26 起的 verify 记录恒写入，没有偶发用例时为空数组；smoke 记录不写。数组内的用例计入 `counts.passed`，不在 `failed_ids` 中。读取方遇到缺少该字段的记录按空数组处理；0.16.26 之前的读取方忽略该字段，照常读取记录。

`level`、`platform`（layered-verification）：0.16.27 起的 verify 记录恒写入；smoke 记录不写。发布级记录（`level: "release"`）的 `proposal` 为 null、`raw_location` 为 `"none"`、`verify_mode` 与 `module_scope` 为 null，`commit.head` 是执行前固定的提交号、`commit.dirty` 为 false；`history show` 对它不提供提案完整记录。读取方遇到缺少 `level` 的记录按 `"proposal"` 处理，缺少 `platform` 的按 null 处理；0.16.27 之前的读取方忽略这两个字段，照常读取记录。

### `openlogos history list [--kind verify|smoke] [--slug <slug>] [--result pass|fail|aborted] [--module <id>] [--limit <n>] --format json`

```jsonc
"data": {
  "runs": [ /* run，按 started_at 倒序 */ ],
  "total": 12,          // 筛选后、截断前的条数
  "warnings": [ { "code": "verification_history_corrupt", "path": "logos/resources/verify/history/x.json", "message": "…" } ]
}
```

- `--result pass` / `fail` 匹配 `gate.result`；`aborted` 匹配 `outcome`。`--limit` 缺省 20。目录不存在时 `runs=[]`、`total=0`。
- 退出码：0；参数非法 → 2。

### `openlogos history show <run_id> --format json`

```jsonc
"data": {
  "run": { /* run */ },
  "full_record": { "path": "logos/changes/archive/20261122-0730-vh-demo/verify-runs/<run_id>", "results_path": "…/results.jsonl", "report_path": "…/report.md" } | "unavailable",
  "raw": { "path": "logos/.openlogos-runtime/verify-runs/<run_id>" } | "unavailable" | null,  // raw_location 非 local 时为 null
  "unavailable_reason": null | "no_proposal" | "not_found_locally",
  "warnings": []
}
```

- `full_record` 按 run_id 依次在活动提案与归档提案的运行目录中精确查找；`report_path` 在该次没有报告快照（早退）或原文在本机时为 null。
- 退出码：0；run_id 不存在（含对应中央索引文件损坏）→ 1，按 §6 错误信封输出 `error.code = "HISTORY_RUN_NOT_FOUND"`；参数非法 → 2。

### 错误码与 warning 码

- 错误信封 `error.code`：`RESULT_PATH_BUSY`（verify / smoke）、`HISTORY_RUN_NOT_FOUND`（history show）。
- history 元数据 `write_error.code`：`verification_history_write_failed`（verify / smoke）。
- `data.warnings[].code`：`verification_history_corrupt`（history list / show）。

## 冒烟阶段人工验收 JSON 增量（smoke-manual-acceptance）

> 来源变更：smoke-manual-acceptance（决策 C01、C02；proposal-r1 F1～F6、proposal-r2 F3/F6 处置）。行为与判据的权威定义见 `spec/environments.md` §15 与功能规格 §2.107；本节只定义 JSON 形态。信封沿用 §1.2，错误沿用 §6 通用错误 envelope。未配置 `manual_acceptance` 且没有人工用例的项目：`smoke` 只多出值为默认的 `data.manual_acceptance`，其余命令输出与引入前逐字一致。

### smoke 增量

- `data.gate.result` 取值新增 `"PENDING"`，此时退出码为 1。
- `data.gate.reason` 取值新增 `"manual_scope_unresolved"`、`"manual_regression_unresolved"`、`"manual_cases_failed"`、`"manual_acceptance_pending"`。
- `data.diagnostics[].code` 新增 `"manual_smoke_result_id"`，门禁 FAIL。
- 新增 `data.manual_acceptance`（总是输出）：

```jsonc
"manual_acceptance": {
  "enabled": true,                       // 环境是否开启人工验收；无登记表或未配置为 false
  "environment": "prod",                 // 未传 --env 时为 null
  "deploy_id": "6f1c…",                  // 当前部署（最近一条 deploy 记录）；没有时为 null
  "deploy_confirmed": true,              // 当前部署结果是否为 done；false 时开启环境判 manual_scope_unresolved
  "ref": "<40 位 commit> | null",        // 已部署版本 R
  "baseline_ref": "<40 位 commit> | null", // 基线 B；首次开启为 null
  "pending": ["ST-S01-05", "SMOKE-core-901"], // P(E, D)（开启时）；关闭时为 []
  "passed": ["ST-S01-05"],               // P 中在 D 上最后结果为 pass 的 ID
  "failed": [{ "id": "SMOKE-core-901", "note": "首启白屏" }],
  "remaining": [],                       // P 中尚无 D 记录的 ID
  "regression_unresolved": [],           // 开启时失效的回归 ID
  "unexecuted": [],                      // 关闭时「未执行的人工用例」；开启时为 []
  "warnings": [                          // manual_regression_unknown / manual_baseline_unavailable / manual_deployment_replaced / manual_scope_unresolved（关闭时）
    { "code": "manual_baseline_unavailable", "message": "…" }
  ]
}
```

- 自动用例为零、只有人工用例时：`data.summary.defined_count=0`、`executed_count=0`，不报 `NO_SMOKE_RESULTS` / `NO_SMOKE_CASES`。
- 账本写入证据 `data.evidence`（既有）在 PENDING 时同样给出 `ledger_written`；提案通道清除的旧标记列在 `data.evidence.markers_cleared`（新增，字符串数组，可为空）。

### `openlogos accept --format json`

用法：

```bash
openlogos accept --env <id|alias> --deploy <deploy_id> --case <ID>[,<ID>…] --result pass|fail [--note <文字>] [--evidence <路径>]… --format json
```

成功输出（stdout，退出码 0）：

```jsonc
{
  "command": "accept",
  "version": "<cli-version>",
  "timestamp": "<ISO-8601>",
  "data": {
    "environment": "prod",
    "deploy_id": "6f1c…",
    "ref": "<40 位 commit> | null",
    "recorded": [
      { "case_id": "ST-S01-05", "result": "pass" },
      { "case_id": "SMOKE-core-901", "result": "pass" }
    ],
    "remaining": [],                     // 记录后 P 中仍无 D 记录的 ID
    "expired_pass": false,               // true：本次追加前 D 已有未过期的通过记录（两种通道相同；提案通道另删除 SMOKE_PASS）
    "recorder": "Alice <alice@example.com>", // 只作展示，可为 null
    "warnings": [ { "code": "accept_evidence_missing", "path": "shots/first-run.png" } ]
  }
}
```

失败输出（stderr，退出码 1）：通用错误 envelope。错误码包括：
- `PROJECT_NOT_INITIALIZED`、`ENV_REGISTRY_NOT_FOUND`、`ENV_REGISTRY_INVALID`、`ENV_REQUIRED`、`ENV_UNKNOWN`；
- `ACCEPT_ARGS_INVALID`、`ACCEPT_NOTE_REQUIRED`、`ACCEPT_NOT_ENABLED`、`ACCEPT_NO_DEPLOYMENT`；
- `ACCEPT_DEPLOYMENT_UNCONFIRMED`（`details` 含 `environment`、`deploy_id`、`result`：最近一条 deploy 记录结果为 `unknown` / `failed`）；
- `ACCEPT_LEDGER_WRITE_FAILED`；
- 带 `details` 的两个：

```jsonc
"error": { "code": "ACCEPT_DEPLOY_CHANGED", "message": "…",
  "details": { "environment": "prod", "expected": "<--deploy 给出的 deploy_id>", "current": "<锁内读取的当前 deploy_id>" } }
```

```jsonc
"error": { "code": "ACCEPT_CASE_NOT_PENDING", "message": "…",
  "details": { "environment": "prod", "deploy_id": "6f1c…", "not_pending": ["UT-S01-99"], "reason": "not_in_list | scope_unresolved" } }
```

- 文本模式：成功时打印环境、部署、已记录用例与剩余清单；错误打印 `Error: [<code>] <message>`。
- AI 宿主内调用受 guard 宿主原生审批约束（`spec/pretooluse-guard.md`「保护范围变更的宿主原生审批（C14）」），被阻断时命令不执行，不产生本节输出。

### EnvView 增量（`env show` / `env list` / `status`）

- 只在配置了 `manual_acceptance` 的环境上新增：

```jsonc
"manual_acceptance": {
  "enabled": true,
  "regression": ["ST-S01-05"],
  "waiting": { "deploy_id": "6f1c…", "remaining": ["SMOKE-core-901"] }   // 当前部署最近 smoke 记录不是 pending 时为 null
}
```

- `last_smoke.result` 取值新增 `"pending"`（此时 `verified=false`）；`last_smoke` 可选新增 `manual_passed`、`manual_pending`。
- 未配置该字段的环境不出现该键；`status.schema.json` 同步。

### next / status 增量

- `proposal_step` / 驻留态新增 `"awaiting-manual-acceptance"`（label「等待人工验收」 / "Awaiting manual acceptance"）。
- 剩余非空时：
  - `next_node` 的建议命令为 `openlogos accept --env <E> --deploy <deploy_id> --case <ID,…> --result '<pass 或 fail>'`：结果不预填，占位符整体加单引号；原样执行时 CLI 收到 `<pass 或 fail>`，以 `ACCEPT_ARGS_INVALID` 拒绝且零写入，人须按实际结果替换为 `pass` 或 `fail`（失败加 `--note`）；
  - `auto_execute=false`；`--auto` 下 `gate_auto_passed` 不为 true；
  - `data.manual_acceptance = {environment, deploy_id, remaining[]}` 随 `active_change` 输出。
- 剩余为空时：建议命令为 `openlogos smoke --env <E>`，`auto_execute` 与 `ready-to-smoke` 同口径。
- `next.schema.json` 的驻留态枚举同步。

### archive 错误细化

`ARCHIVE_SMOKE_NOT_PASSED` 在账本核对失败时带 `error.details`：

```jsonc
{ "reason": "smoke_pass_expired", "environment": "prod", "deploy_id": "6f1c…" }
```

既有触发（`SMOKE_PASS` 缺失或 `SMOKE_FAIL` 在场）不带 `details`，形态不变。

## verify 失败用例复跑与偶发（verify-flaky-rerun）

> 规则权威见功能规格 §2.108。以下字段加在 `openlogos verify --format json` 的 `data` 中，全部为新增，既有字段的含义不变。

```jsonc
{
  "rerun": {
    "attempted": true,                 // 是否执行了复跑
    "skipped_reason": null,            // 未复跑的原因，见下表；attempted 为 true 时为 null
    "max_cases": 10,                   // 生效的上限
    "requested_ids": ["UT-S01-01"],    // 复跑集合 R，按 ID 字典序；无失败用例时为空数组
    "commands": [                      // 分派到复跑用例的命令组（含因执行环境不可用而未执行的）；没有分派时为空数组
      {
        "stage": "pre_run",            // "pre_run" | "regression" | "incremental"
        "modules": null,               // 命令组服务的模块 id 数组；未启用模块范围时为 null
        "ids": ["UT-S01-01"],          // 该命令组对应的 R 子集
        "first_exit_code": 1,          // 首跑退出码
        "rerun_exit_code": 0,          // 复跑退出码；未复跑时为 null
        "skipped_reason": null,        // 该命令组未复跑的原因：null | "sandbox_unavailable"
        "status_after": "pass"         // 门禁采用的命令组状态："pass" | "fail"；按 §2.108.7 改判，未改判时为首跑状态
      }
    ]
  },
  "flaky_cases": [                     // 为空时不出现
    { "id": "UT-S01-01", "module": "core", "first_error": "Expected 200, got 500" }
  ]
}
```

| 字段 | 类型 | 必有 | 说明 |
|---|---|---|---|
| `rerun` | object | 是 | 0.16.26 起恒输出，包括环境预检类原因判 FAIL 的响应 |
| `rerun.attempted` | boolean | 是 | 是否执行了复跑 |
| `rerun.skipped_reason` | string \| null | 是 | 见下表 |
| `rerun.max_cases` | integer | 是 | 生效的 `verify.rerun_failed.max_cases` |
| `rerun.requested_ids` | string[] | 是 | 复跑集合；因 `too_many_failures` 未复跑时仍列出 |
| `rerun.commands` | array | 是 | 分派到复跑用例的命令组；每项 `{stage, modules, ids, first_exit_code, rerun_exit_code, skipped_reason, status_after}`。`ids` 为分派给该命令组的用例（每个用例只分派给其生效记录的来源）；因首跑执行环境不可用而未复跑时 `rerun_exit_code` 为 null、`skipped_reason` 为 `"sandbox_unavailable"`，该项仍保留；`status_after` 取首跑的命令组状态（§2.108.7「其余情况」，未执行复跑不改判，也不强制为 `"fail"`）。`rerun.attempted=false` 时 `commands` 只在 `skipped_reason="sandbox_unavailable"` 下非空 |
| `flaky_cases` | array | 否 | 偶发用例，每项 `{id, module, first_error}`；`module` 无法归属时为 null，`first_error` 取首跑记录的 `error`，没有则为 null；为空时不出现 |

`rerun.skipped_reason` 取值：

| 取值 | 含义 |
|---|---|
| `"precheck_failed"` | 环境预检类原因命中，未执行预跑 |
| `"disabled"` | `verify.rerun_failed.enabled` 为 false |
| `"no_command"` | 本次没有执行任何预跑命令 |
| `"gate_blocked"` | `test_change_set_invalid` 命中 |
| `"no_failed_cases"` | 结果中没有失败的规格内 UT/ST（含测试入口回滚了结果账本的情形） |
| `"too_many_failures"` | 复跑集合超过上限 |
| `"sandbox_unavailable"` | 需要复跑的命令组，其首跑执行环境全部无法继续使用；相关用例维持失败 |

既有字段在复跑后的取值：

- `failed_cases`：合并后仍失败的用例；偶发用例不在其中。
- `pre_run.commands[]`：`status` 与 `exit_code` 仍是首跑的事实，不改写。
- `gate`：以合并后的结果与 `rerun.commands[].status_after` 判定；不新增 `gate.reason` 取值。首跑账本的一致性诊断（如非法行）保留到最终门禁，偶发判定不抵消 `result_ledger_inconsistent`。
- `consistency`：包含首跑与复跑中的非法行，复跑中的注明来源。
- `summary` 等计数：偶发用例计入通过。

新增警告码（`warnings[]`）：

| 警告码 | 含义 |
|---|---|
| `flaky_cases_present` | 门禁 PASS 且存在偶发用例；详情列出用例 ID |
| `rerun_config_invalid` | `verify.rerun_failed` 取值非法，非法项已按缺省值处理；详情指出字段 |

消费方约定：0.16.26 之前的输出没有 `rerun`，按「未复跑」处理；宿主展示验收结果时，应把 `flaky_cases` 与失败、跳过并列展示，不要并入通过。

## verify 分层验收与发布级验收（layered-verification）

> 规则权威见功能规格 §2.109。以下字段、命令与取值全部为新增，既有字段的含义不变。

### verify `data` 的新增字段

```jsonc
{
  "level": "proposal",                 // "proposal" | "release"；0.16.27 起恒输出
  "layers": {                          // 只在分层开启的提案级验收输出
    "changed":   { "count": 1, "ids": ["UT-S01-04"] },
    "affected":  {
      "count": 5,
      "ids": ["UT-S01-01", "UT-S01-02", "UT-S01-03", "UT-S02-01", "UT-S02-02"],
      "scenarios": [
        { "id": "S01", "sources": ["delta"] },
        { "id": "S02", "sources": ["declared"] }
      ]
    },
    "main_path": {
      "count": 1,
      "limit": 50,
      "ids": ["UT-S03-01"],
      "problems": [],                  // 主链路小节的结构错误
      "flaky_ids": []                  // 本次被判为偶发的主链路用例
    },
    "total": { "count": 7, "ids": ["UT-S01-01", "…"] },       // 提案集合 P
    "execution": { "count": 7, "ids": ["UT-S01-01", "…"] },   // 本次执行集合 E；final 时等于 total
    "declaration": { "status": "usable", "detail": null },
    "expansion": { "level": "none", "reasons": [] },
    "outside_result_count": 0
  },
  "release": {                         // 只在发布级验收输出
    "commit": "c3c7a9e3772f3ffd56f33b35fd939c17ff6dce76",
    "platform": "darwin-arm64",
    "commit_unchanged": true,
    "worktree_clean": true,
    "head_at_finish": "c3c7a9e3772f3ffd56f33b35fd939c17ff6dce76"
  }
}
```

| 字段 | 类型 | 必有 | 说明 |
|---|---|---|---|
| `level` | string | 是 | `"proposal"`：`openlogos verify`；`"release"`：`openlogos verify --release` |
| `layers` | object | 否 | 分层开启（`verify.layered.enabled: true`）的提案级验收输出，含切片 checkpoint 与执行前判 FAIL 的响应；未开启或发布级时不出现 |
| `layers.changed` | object | 是 | 本提案用例：`count` 与按字典序的 `ids` |
| `layers.affected` | object | 是 | 受影响用例及其场景；`scenarios[].sources` 为 `"declared"`、`"delta"`、`"shared_path"` 的非空子集（`"shared_path"` 为 0.16.33 新增，见「verify 共享路径的覆盖声明（shared-path-declared-coverage）」）。扩大到按模块或全量时 `ids` 为扩大后的取值，`scenarios` 仍列出声明、delta 与共享路径覆盖声明得到的场景 |
| `layers.main_path` | object | 是 | 主链路用例、生效上限、结构错误、本次偶发的主链路用例 |
| `layers.main_path.problems[]` | array | 是 | 每项 `{ file, id, code }`；`code` 为 `undefined_id` \| `manual_case` \| `not_ut_st` \| `duplicate_id` \| `duplicate_section` \| `item_without_id`；`id` 无法确定时为 null |
| `layers.total` | object | 是 | 提案集合 P（三层合集，或扩大后的集合）：`count` 与 `ids` |
| `layers.execution` | object | 是 | 本次执行集合 E：final 验收等于 `total`；切片 checkpoint 为当前 eligible（`total` 的子集，不含 pending）。注入测试入口的清单、`summary` 的已定义数、复跑集合都取它 |
| `layers.declaration` | object | 是 | 提案「受影响场景」段的可用性：`status` 为 `usable` \| `missing` \| `invalid` \| `unknown` \| `scenario_unknown`，没有活跃提案时为 `none`；`detail` 给出具体问题或 null。状态不是 `usable` 时，能读出的共享标志与已识别场景仍被采信（见 `expansion.reasons` 与 `affected.scenarios`） |
| `layers.expansion` | object | 是 | `level` 为 `"none"` \| `"module"` \| `"full"`；`reasons[]` 每项 `{ code, detail }`；`level` 为 `"module"` 且分层口径的模块范围与 `scope` 自身的结果不同时另有 `modules`（0.16.33 新增） |
| `layers.outside_result_count` | integer | 是 | 结果文件中属于已定义用例但不在提案集合 `total` 内的行数；执行前判 FAIL 时为 0。checkpoint 中在 `total` 内但不在 `execution` 内的结果行（pending 被提前上报）不计入这里，照旧进入 `consistency.outside_eligible_result_ids`。`owned` 范围的 checkpoint 恒为 0：`execution` 之外的任何已定义用例的结果行都照旧进入 `outside_eligible_result_ids` |
| `release` | object | 否 | 发布级验收输出 |
| `release.commit` | string | 是 | 执行前固定的完整提交号 |
| `release.platform` | string | 是 | `<process.platform>-<process.arch>` |
| `release.commit_unchanged` / `release.worktree_clean` | boolean | 是 | 收尾复核结果；任一为 false 时 `gate.reason` 为 `release_commit_changed` |
| `release.head_at_finish` | string \| null | 是 | 收尾时读取到的 HEAD |

`layers.expansion.reasons[].code` 取值：

| 取值 | 扩大到 | 含义 |
|---|---|---|
| `no_active_change` | 全量 | 没有活跃提案 |
| `base_ref_unavailable` | 全量 | 提案起点不可用或差异计算失败；`detail` 写明具体情形 |
| `shared_path_changed` | 全量 | **0.16.33 起不再产生**。此前表示改动命中 `verify.layered.shared_paths`，或两个共享验收配置文件按字段判断为相关变化；旧验收记录中可能出现，消费方应继续容忍 |
| `shared_change_declared` | 全量 | 声明 `shared_change: true`（只要该标志可读出即采信，不要求声明其余部分合法） |
| `declaration_missing` | 按模块 | 提案没有「受影响场景」段 |
| `declaration_invalid` | 按模块 | 该段未填写或结构非法 |
| `assessment_unknown` | 按模块 | 声明 `assessment: unknown` |
| `scenario_unknown` | 按模块 | 声明了不存在的场景；`detail` 点名编号 |
| `module_scope_unavailable` | 全量 | 需要按模块扩大，但按模块限定范围未启用，或分层口径的模块范围回落到全量（0.16.33 起，验收配置变化与命中共享路径的文件不再导致这一回落） |

既有字段在分层开启时的取值：

- `summary.defined_count` 等计数、`uncovered_cases`、`failed_cases`：以 `layers.execution` 为已定义集合。
- `consistency`：final 验收与 `baseline` 范围的 checkpoint 中，提案集合 `layers.total` 之外的已定义用例的结果不计入 `outside_eligible_result_ids`，不产生 `result_outside_eligible_scope`；checkpoint 中 pending 用例被提前上报时照旧计入并判定。`owned` 范围的 checkpoint 完全沿用既有规则：`layers.execution` 之外的任何已定义用例的结果都计入并判 `result_outside_eligible_scope`。
- `rerun.requested_ids`：在 `layers.execution` 之内。
- `pre_run.commands[].status`：不因忽略集合外结果行而改变；测试入口因集合外用例失败而非零退出时，门禁照旧为 `pre_run_failed`。
- `scope`（按模块限定范围）：照旧输出其自身的计算结果，可能为 `fallback-full`（如 `shared_config_changed`）而 `layers.expansion.level` 为 `"none"` 或 `"module"`；分层开启时实际执行的范围以 `layers` 为准。
- `report_path`：提案级为 `logos/resources/verify/acceptance-report.md`，发布级为 `logos/resources/verify/release/acceptance-report.md`。

发布级验收对全部不带 `[manual]` 的 UT/ST 严格判定跳过：平台跳过列入 `platform_skipped_cases`，其余 skip 列入 `tier_mismatch_cases` 并使 `gate.reason` 为 `case_tier_mismatch`；发布级不输出 `unclassified_skipped_cases` 警告。

发布级验收的 `data` 不含 `layers`、`verify_mode`、`attempted_slice_id`、`eligible_test_ids`、`pending_test_ids`、`manifest`、`checkpoint`、`test_change_set`、`scope`、`automation_diagnostic`；`smoke_precheck` 为未执行的空结果；`history.run_dir` 为 null、`history.raw_location` 为 `"none"`。

### `gate.reason` 新增取值

| 取值 | 含义 |
|---|---|
| `"main_path_invalid"` | 分层开启：主链路小节有结构错误（见 `layers.main_path.problems`）；执行预跑命令之前判定 |
| `"main_path_over_limit"` | 分层开启：主链路用例数超过 `verify.layered.main_path_max`；执行预跑命令之前判定 |
| `"main_path_flaky"` | 分层开启：主链路用例首跑失败、复跑通过（见 `layers.main_path.flaky_ids`） |
| `"release_commit_changed"` | 发布级：收尾时 HEAD 与执行前固定的提交不同，或工作区已不干净 |

优先级（FAIL 时取第一个命中者）：

- 提案级（分层开启）：环境预检类原因 → `test_change_set_invalid` → `main_path_invalid` → `main_path_over_limit` → `main_path_flaky` → 既有顺序（预跑失败一支的 `failed_cases` / `case_tier_mismatch` / `pre_run_failed`；否则 `result_ledger_inconsistent` → `failed_cases` → `case_tier_mismatch` → `incomplete_coverage`）。
- 发布级：环境预检类原因 → `release_commit_changed` → 既有顺序。
- 分层未开启的提案级：与引入前逐字一致。

`main_path_invalid` / `main_path_over_limit` 判 FAIL 的响应没有执行任何命令：`summary` 各计数为 0，`pre_run.commands` 为空，`rerun.skipped_reason` 为 `"precheck_failed"`，验收历史 `result_source` 为 `"none"`。

### `warnings` 新增取值

| 警告码 | 含义 |
|---|---|
| `layered_runner_not_narrowed` | 分层收窄生效，但结果文件中有验收集合之外的已定义用例的结果行（`layers.outside_result_count` 大于 0）；测试入口没有按清单收窄。执行了集合外文件但没有上报的入口不会触发 |
| `layered_config_invalid` | `verify.layered` 取值非法，非法项已按缺省值处理；`fields` 指出字段 |

### `openlogos verify --release [--format json]`

发布级全量验收。成功进入执行后，输出信封与 `openlogos verify --format json` 相同，`data.level` 为 `"release"` 并含 `data.release`。退出码：`gate.result` 为 PASS 时 0，否则 1。

前置条件不满足时输出错误信封，退出码 2，不执行任何命令、不写验收历史：

| 错误码 | 含义 | `error.details` |
|---|---|---|
| `RELEASE_VERIFY_NOT_GIT` | 项目不是 git 仓库，或 HEAD 无法解析为提交 | — |
| `RELEASE_VERIFY_DIRTY` | 工作区有未提交改动或未跟踪文件（lifecycle 路径除外） | `paths`：至多 20 条；`total`：总条数 |
| `RELEASE_VERIFY_NO_COMMAND` | 没有配置可执行的测试命令；发布级不接受只读取既有结果 | — |

### `openlogos verify --release --check [--commit <sha>] [--format json]`

只读查询：目标提交在当前平台上是否有有效的发布级结论。

```jsonc
{
  "level": "release",
  "commit": "c3c7a9e3772f3ffd56f33b35fd939c17ff6dce76",   // 目标提交的完整提交号
  "platform": "darwin-arm64",
  "valid": true,
  "reason": null,              // 见下表
  "latest": { /* 共用对象：run */ }   // 判定所依据的运行；没有时为 null
}
```

| `reason` | `valid` | 含义 |
|---|---|---|
| null | true | 目标提交在当前平台上最近一次有结论的发布级运行为 PASS |
| `"latest_failed"` | false | 该运行为 FAIL（此前即使有 PASS 也不再有效） |
| `"other_platform_only"` | false | 目标提交只在其他平台有结论 |
| `"other_commit_only"` | false | 只有其他提交的结论（提交变了即作废） |
| `"no_conclusive_run"` | false | 没有任何有结论的发布级运行 |

- 「有结论的发布级运行」：`kind=verify`、`level=release`、`outcome=completed`、`result_source=executed` 的记录。环境预检类原因判 FAIL 的运行（`result_source=none`）不是结论。
- `latest` 在 `other_platform_only`、`other_commit_only` 时为最近的那条其他平台 / 其他提交的结论，供调用方展示。
- 退出码：`valid` 为 true 时 0，否则 1。
- 错误信封（退出码 2）：`RELEASE_VERIFY_NOT_GIT`（未给 `--commit` 且不是 git 仓库）、`RELEASE_CHECK_COMMIT_INVALID`（`--commit` 无法解析为提交）。
- `--check` 与 `--commit` 只能与 `--release` 同用；`--commit` 只能与 `--check` 同用。否则为用法错误。

### `openlogos history list` 的新增筛选

`openlogos history list [--level proposal|release] [--commit <sha>] …`

- `--level`：只列出该级别的 verify 记录（缺少 `level` 字段的旧记录按 `proposal`）；smoke 记录不匹配任何 `--level`。
- `--commit`：`commit.head` 以给定值为前缀的记录。
- 与既有筛选（`--kind`、`--slug`、`--result`、`--module`、`--limit`）可以组合。`--level` 取值非法时为用法错误。

### 消费方约定

- 0.16.27 之前的输出没有 `level`，按 `"proposal"` 处理。
- 宿主展示验收结果时必须标明级别：提案级通过不等于可以发布。
- 判断「某个提交是否可以发布」时使用 `verify --release --check` 或按上面的口径读取历史，不要用提案级的 `gate.result`，也不要只看是否存在某条 PASS 记录。
- 多个目标平台的聚合由调用方完成：对每个平台分别取 `history list --level release --commit <sha>` 中最近一次有结论的运行。

## `openlogos select-tests --format json`（select-eligible-test-files）

> 规则权威见功能规格 §2.112。命令只读，供项目的测试入口读取；入口写法见 `spec/test-results.md`「按清单选文件的测试入口」。

### 输出

信封同 §1.2，`command` 为 `"select-tests"`。标准输出只有这一行 JSON；说明文字写到标准错误。

```jsonc
{
  "command": "select-tests",
  "version": "0.16.31",
  "timestamp": "2026-11-28T08:00:00.000Z",
  "data": {
    "narrowed": true,                  // 是否收窄
    "reason": null,                    // 不收窄的原因代码；已收窄时为 null
    "detail": null,                    // 对原因的说明文字；已收窄时为 null
    "eligible_ids": ["UT-S01-01"],     // 读到的清单，去重、升序；没有清单时为 null
    "files": ["tests/test_init.py"],   // 选中的文件，相对于执行命令时的当前目录，以 / 分隔，升序
    "missing_ids": []                  // 在候选文件中找不到的编号，升序
  }
}
```

### 字段

| 字段 | 类型 | 说明 |
|---|---|---|
| `narrowed` | boolean | `true`：测试入口只应启动 `files` 中的文件，`files` 为空表示不启动任何文件。`false`：测试入口应执行原测试命令 |
| `reason` | string \| null | `narrowed` 为 `false` 时的原因代码，取值见下表；`narrowed` 为 `true` 时为 `null` |
| `detail` | string \| null | 说明文字，供人阅读，不作为判断依据；`narrowed` 为 `true` 时为 `null` |
| `eligible_ids` | string[] \| null | 从 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 读到的清单；没有清单时为 `null`，空清单时为 `[]` |
| `files` | string[] | `narrowed` 为 `false` 时恒为 `[]` |
| `missing_ids` | string[] | 仅 `reason` 为 `ids_not_found` 时非空 |

六个字段始终存在。

### `reason` 取值

| 取值 | 情形 |
|---|---|
| `no_eligible_list` | 变量未设置、为空串、不是合法 JSON、不是数组、含非字符串或空字符串元素 |
| `project_not_found` | 从当前目录向上找不到 `logos/logos.config.json`，或该文件无法解析 |
| `include_missing` | 没有给 `--include` |
| `test_roots_unavailable` | 没有配置 `sourceRoots.test`、其为空，或所列目录都不存在 |
| `file_unreadable` | 候选范围内有目录或文件读不出 |
| `ids_not_found` | 清单中至少有一个编号在全部候选文件里都找不到 |

同时成立多个时，取表中靠前的一个。清单最先判定：读到空清单（`[]`）时直接返回 `narrowed: true`、`files: []`，不落入 `project_not_found`、`include_missing` 等后面的各项。

### 三种典型输出

空清单（`OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS='[]'`）——已收窄，执行零条：

```jsonc
"data": { "narrowed": true, "reason": null, "detail": null, "eligible_ids": [], "files": [], "missing_ids": [] }
```

没有清单：

```jsonc
"data": { "narrowed": false, "reason": "no_eligible_list", "detail": "…", "eligible_ids": null, "files": [], "missing_ids": [] }
```

清单中有找不到的编号：

```jsonc
"data": { "narrowed": false, "reason": "ids_not_found", "detail": "…", "eligible_ids": ["UT-S01-01", "UT-S01-99"], "files": [], "missing_ids": ["UT-S01-99"] }
```

### 退出码

| 退出码 | 情形 | 标准输出 |
|---|---|---|
| 0 | 已收窄（含 `files` 为空）；不收窄 | 上述 JSON |
| 2 | 参数错误：未知选项、`--format` 取值非法 | 无；用法说明写到标准错误 |

这个命令在找不到项目时不使用 `PROJECT_NOT_INITIALIZED` 错误信封，而是以 `project_not_found` 不收窄并退出 0：它由测试入口调用，任何拿不准的情况都应当让入口回到原测试命令。

### 消费方约定

- 只按 `narrowed` 与 `files` 决定启动什么；`narrowed` 不是 `true` 时一律执行原测试命令。
- 命令非零退出、或标准输出无法整体解析为 JSON 时，按不收窄处理。
- 遇到未知的 `reason` 取值时按不收窄处理。

## `openlogos layered` 命令组（layered-status-enable）

> 规则权威见功能规格 §2.113。三个子命令都在项目根执行。成功时标准输出只有一行 JSON 信封（同 §1.2）；失败时错误信封写到标准错误，退出码 1。`status` 供 RunLogos 等宿主直接读取。

### 共用对象：就绪问题项

```jsonc
{
  "severity": "blocker",            // "blocker" | "notice"
  "code": "main_path_invalid",      // 见下表
  "field": null,                    // 配置字段路径，如 "verify"、"verify.layered.main_path_max"；不适用时为 null
  "file": "logos/resources/test/core-S01-test-cases.md",   // 测试用例文档；不适用时为 null
  "id": "UT-S01-99",                // 涉及的用例编号；不适用或无法确定时为 null
  "line": 42,                       // 文档内 1 基行号；不适用时为 null
  "problem": "undefined_id",        // 主链路问题代码；不适用时为 null
  "detail": "…"                     // 说明文字，供人阅读，不作为判断依据
}
```

八个字段始终存在。

| `severity` | `code` | 情形 | 非空的定位字段 |
|---|---|---|---|
| `blocker` | `verify_not_object` | `verify` 已存在但不是对象 | `field`（`"verify"`） |
| `blocker` | `layered_not_object` | `verify.layered` 已存在但不是对象 | `field`（`"verify.layered"`） |
| `blocker` | `main_path_invalid` | 主链路小节的一个结构问题 | `file`、`line`、`problem`，能确定时有 `id` |
| `blocker` | `main_path_over_limit` | 主链路用例条数超过生效上限 | 无 |
| `notice` | `layered_field_invalid` | `verify.layered` 下一个子字段取值非法、已按缺省值处理 | `field` |
| `notice` | `runner_not_narrowed` | 上一次验收的结论为未收窄 | 无 |

`problem` 取值：`undefined_id`、`manual_case`、`not_ut_st`、`duplicate_id`、`duplicate_section`、`item_without_id`（与 verify `data.layers.main_path.problems[].code` 相同）。

数组顺序固定：阻塞项在前、提示在后；同类按上表顺序；`main_path_invalid` 各项按 `file`、`line` 升序。

### `openlogos layered status --format json`

```jsonc
{
  "command": "layered status",
  "version": "0.16.32",
  "timestamp": "2026-11-28T12:00:00.000Z",
  "data": {
    "cli_version": "0.16.32",
    "managed_assets": {                      // 本项目是否具备开关保护（与 enable / disable 共用的只读检查）
      "ok": true,                            // false 时 enable / disable 会以 LAYERED_SYNC_REQUIRED 拒绝
      "reason": null,                        // ok 为 false 时的原因，取值同 LAYERED_SYNC_REQUIRED 的 details.reason
      "paths": [],                           // 涉及的项目根相对路径，升序；ok 为 true 时为 []
      "action": null,                        // 需要处理时的说明文字，否则为 null
      "sync_stamp": "current"                // 同步戳自身的诊断："current" | "missing" | "stale" | "invalid"
    },
    "config": {
      "enabled": true,
      "main_path_max": 50,
      "shared_paths": ["**/package.json", "…"],
      "shared_paths_source": "default",      // "default" | "config"
      "invalid_fields": []                   // 如 ["verify.layered.main_path_max"]
    },
    "main_path": {
      "count": 12,
      "limit": 50,
      "files": ["logos/resources/test/core-S01-test-cases.md"],
      "problems": [                          // 结构问题；没有时为 []
        { "file": "logos/resources/test/core-S02-test-cases.md", "id": "UT-S02-99", "code": "undefined_id", "line": 42 }
      ]
    },
    "last_run": {
      "result": "narrowed",                  // "narrowed" | "not_narrowed" | "unknown"
      "reason": null,                        // result 为 "unknown" 时的原因代码，否则为 null
      "run_id": "20261128T115800123Z-verify-a1b2c3",   // 判读的那条记录；没有记录时为 null
      "started_at": "2026-11-28T11:58:00.123Z",        // 同上
      "proposal_slug": "demo-change",                  // 该记录所属提案；没有记录或记录不属任何提案时为 null
      "summary": {                           // 该记录的 layers 摘要；记录没有摘要或没有记录时为 null
        "expansion_level": "none",
        "execution_count": 7,
        "inside_result_count": 7,
        "outside_result_count": 0
      }
    },
    "readiness": {
      "ready": true,                         // 没有阻塞项
      "items": []                            // 就绪问题项数组
    },
    "warnings": []                           // 读取验收历史时的告警；没有时为 []
  }
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `cli_version` | string | 当前执行的 CLI 版本，与信封 `version` 相同 |
| `managed_assets` | object | `enable` / `disable` 写入前所做的同一只读检查的结果（功能规格 §2.113.8A）：同步戳为当前版本，且本项目各宿主的 guard 文件与注册入口实际在位。`ok` 为 `false` 时，`enable` / `disable` 会以 `LAYERED_SYNC_REQUIRED` 拒绝；调用方应先提示用户在该项目执行 `openlogos sync` |
| `config.enabled` | boolean | 生效的开关值；`verify` / `verify.layered` 类型错误或 `enabled` 取值非法时为缺省值 `false` |
| `config.main_path_max` | integer | 生效的主链路上限 |
| `config.shared_paths` | string[] | 生效的共享路径清单 |
| `config.shared_paths_source` | string | `"config"`：取自项目配置（含空数组）；`"default"`：未配置或取值非法，使用缺省清单 |
| `config.invalid_fields` | string[] | 取值非法、已按缺省值处理的字段路径，升序 |
| `main_path.count` | integer | 全项目主链路用例条数（去重后的并集） |
| `main_path.limit` | integer | 等于 `config.main_path_max` |
| `main_path.files` | string[] | 含主链路小节的测试用例文档，项目根相对路径，升序 |
| `main_path.problems` | object[] | 每项 `{ file, id, code, line }` |
| `last_run.result` | string | 见下 |
| `last_run.reason` | string \| null | 见下表 |
| `last_run.run_id`、`started_at`、`proposal_slug`、`summary` | — | 取自判读的那条历史记录 |
| `readiness.ready` | boolean | `items` 中没有 `severity` 为 `blocker` 的项 |
| `readiness.items` | object[] | 就绪问题项 |

`data` 下七个顶层字段（`cli_version`、`managed_assets`、`config`、`main_path`、`last_run`、`readiness`、`warnings`）及上表各字段始终存在。`managed_assets` 不进 `readiness.items`，`readiness.ready` 不反映它。

`managed_assets.reason` 取值：`stamp_missing`、`stamp_stale`、`stamp_invalid`、`guard_asset_drift`、`hook_not_registered`；同时成立多个时取靠前的一个。`sync_stamp` 为 `"current"` 时 `ok` 仍可能为 `false`（某个 hook 运行文件被改动或过期，或注册入口缺失）。`guard_asset_drift` 覆盖各宿主的全部 hook 运行文件——注册指向的入口，以及入口加载的、实际执行判定的脚本（如 Qoder、WorkBuddy 的 `hooks/runtime.mjs` 与 `hooks/runtime.cjs`）；`paths` 指明具体是哪个文件：项目是否具备开关保护只看 `ok`。同一项目状态下，`ok` 为 `false` 时的 `reason`、`paths` 与 `enable` / `disable` 返回的 `LAYERED_SYNC_REQUIRED` 的 `details.reason`、`details.paths` 相同。

`last_run` 的取值（判读顺序见功能规格 §2.113.4）：

| `result` | `reason` | 情形 |
|---|---|---|
| `unknown` | `no_proposal_run` | 历史中没有提案级、非切片 checkpoint 的 verify 记录 |
| `unknown` | `run_aborted` | 该记录的 `outcome` 为 `aborted` |
| `unknown` | `no_layers_summary` | 该记录没有 `layers` 摘要（当时未开启分层，或记录产生于 0.16.32 之前） |
| `unknown` | `not_executed` | 该记录的 `result_source` 为 `none` |
| `unknown` | `results_reused` | 该记录的 `result_source` 为 `reused` |
| `unknown` | `expanded_to_full` | 该次扩大到全量 |
| `not_narrowed` | `null` | 集合外结果行数大于 0（不看集合内收到多少） |
| `narrowed` | `null` | 集合外结果行数为 0，集合内收到结果的用例数大于 0 |
| `unknown` | `no_results` | 集合外与集合内都没有收到结果 |

`narrowed` 的含义是「该次验收没有收到集合外的结果」，不保证入口没有执行集合外的测试文件。

`data.warnings`：读取验收历史时遇到损坏的记录，给出 `{ "code": "verification_history_corrupt", "path": "…", "message": "…" }`（既有 warning 码）；没有时为空数组。

退出码：0（报告已输出，包括 `ready` 为 `false`、`managed_assets.ok` 为 `false`）；1（`LAYERED_CONFIG_UNREADABLE`、用法错误）。

### `openlogos layered enable --format json`

```jsonc
{
  "command": "layered enable",
  "version": "0.16.32",
  "timestamp": "2026-11-28T12:00:00.000Z",
  "data": {
    "enabled": true,
    "changed": true,                 // 本次是否写了配置文件；前置检查通过且已开启时为 false
    "previous_enabled": false,       // 写入前 verify.layered.enabled 的值；字段不存在或不是布尔时为 null
    "config_path": "logos/logos.config.json",
    "main_path": { "count": 12, "limit": 50 },
    "active_change": null,           // 活跃提案的 slug；没有时为 null
    "notices": [],                   // 就绪问题项中 severity 为 notice 的项
    "hints": ["runner_must_select_files"]
  }
}
```

`hints` 取值（数组内按下表顺序）：

| 取值 | 何时出现 |
|---|---|
| `runner_must_select_files` | 本次写入成功（`changed: true`） |
| `main_path_empty` | 主链路用例为 0 条 |

0.16.33 起 `enable` 的 `hints` 不再出现 `active_change_next_verify_full`：验收配置变化不再使分层验收扩大到全量，在活跃提案中开启时开关写入造成的配置差异本身不会触发全量（提案声明要求全量等其他原因照常生效）。

### `openlogos layered disable --format json`

```jsonc
{
  "command": "layered disable",
  "version": "0.16.32",
  "timestamp": "2026-11-28T12:00:00.000Z",
  "data": {
    "enabled": false,
    "changed": true,                 // 本来未开启时为 false
    "previous_enabled": true,        // 字段不存在或不是布尔时为 null
    "config_path": "logos/logos.config.json",
    "active_change": null,
    "hints": ["layered_narrowing_off"]
  }
}
```

`hints` 取值：`layered_narrowing_off`（`changed: true`：分层收窄已关闭，提案级验收恢复为项目原有的验收范围）；`active_change_next_verify_full`（以下条件同时成立时出现：`changed: true`；有活跃提案；写入之后 `logos/logos.config.json` 中影响验收的内容与该提案起点相比确有差异，与 verify 判断共享验收配置变化的同一比较；项目的按模块限定范围已启用。含义：关闭后走未分层的验收，该提案此后的验收会因验收配置变化回落到全量。关闭使配置回到提案起点的内容时不出现；未启用按模块限定范围的项目不出现）。`changed: false` 时为空数组。

`layered_narrowing_off` 不表示全量：关闭后 verify 按项目既有规则确定范围，配置了按模块限定范围的项目仍按模块执行。消费方展示时不得写成「回到全量」。

### 错误码

| `error.code` | 命令 | 情形 | `error.details` |
|---|---|---|---|
| `LAYERED_CONFIG_UNREADABLE` | 三个子命令 | `logos/logos.config.json` 不存在、不是合法 JSON、根不是对象 | `{ "path": "logos/logos.config.json" }` |
| `LAYERED_SYNC_REQUIRED` | `enable`、`disable` | 本项目的托管资产不是当前 CLI 的版本：同步戳缺失、过期或无法解析，项目内的 guard 文件缺失或与随包副本不一致，或 hook 注册条目缺失 | `{ "reason": "stamp_missing" \| "stamp_stale" \| "stamp_invalid" \| "guard_asset_drift" \| "hook_not_registered", "paths": ["…"], "action": "…" }` |
| `LAYERED_NOT_READY` | `enable`、`disable` | 有阻塞项。`enable` 取全部阻塞项；`disable` 只取 `verify_not_object`、`layered_not_object` | `{ "blockers": [就绪问题项…] }` |
| `LAYERED_WRITE_FAILED` | `enable`、`disable` | 写入配置文件失败 | `{ "path": "logos/logos.config.json" }` |

- 四种错误退出码都是 1，配置文件字节与修改时间不变。
- **判定顺序**：`LAYERED_CONFIG_UNREADABLE` → `LAYERED_SYNC_REQUIRED` → `LAYERED_NOT_READY` → 开关是否已是目标值 → 写入（失败为 `LAYERED_WRITE_FAILED`）。因此开关已是 `true` 而有阻塞项时，`enable` 返回 `LAYERED_NOT_READY`，不返回 `changed: false` 的成功信封。
- `LAYERED_SYNC_REQUIRED` 的 `details.reason` 同时成立多个时取上列靠前的一个；`paths` 为涉及的项目根相对路径（同步戳、各宿主的 guard 文件或注册文件），升序。`reason` 与 `paths` 和同一状态下 `status` 的 `managed_assets.reason`、`managed_assets.paths` 相同。
- `LAYERED_SYNC_REQUIRED` 优先于 `LAYERED_NOT_READY` 与「已是目标值」：开关已是 `true`、项目未同步时，`enable` 返回 `LAYERED_SYNC_REQUIRED`，不返回 `changed: false` 的成功信封；同时还有主链路阻塞项时也返回 `LAYERED_SYNC_REQUIRED`，不列阻塞项。
- `enable` 的 `details.blockers` 与同一项目状态下 `status` 的 `readiness.items` 中 `severity` 为 `blocker` 的项逐项相同（`detail` 文字除外不作要求，其余七个字段相同、顺序相同）。
- 用法错误（不带子命令、未知子命令、未知选项、`--format` 取值非法）：用法写到标准错误，退出码 1，不输出信封。

### 验收历史记录的可选字段 `layers`

「共用对象：run」新增一个可选字段：

```jsonc
"layers": {                        // 可选；分层开启且完成的提案级 verify 记录（layered-status-enable）
  "expansion_level": "none",       // "none" | "module" | "full"
  "execution_count": 7,            // 本次执行集合的条数
  "inside_result_count": 7,        // 执行集合内收到结果的用例数（按用例编号去重）
  "outside_result_count": 0        // 集合外结果行数，同 verify data.layers.outside_result_count
}
```

- 0.16.32 起，分层开启、`level` 为 `"proposal"`、`outcome` 为 `"completed"` 的 verify 记录写入（含 `verify_mode` 为 `null`、`"final"`、`"slice-checkpoint"`）。未开启分层的 verify、发布级 verify、`aborted` 记录与 smoke 记录不写。
- 字段存在时四个子字段都必须存在且取值合法，否则该记录按损坏处理（`verification_history_corrupt`）。
- `schema` 标识不变。读取方遇到没有该字段的记录照常读取；0.16.32 之前的读取方忽略该字段。
- `history list` / `history show` 原样返回该字段；verify 的 `data` 不变。

### 消费方约定

- 是否可以开启看 `readiness.ready` 与 `managed_assets.ok`：两者都为 `true` 时 `enable` 才会进入写入；`status` 的退出码不表达是否就绪。
- 入口是否收窄只看 `last_run.result`；遇到未知的 `reason` 取值时按无法判断展示。
- 遇到未知的就绪问题 `code` 时，按其 `severity` 处理。
- `detail` 与 `hints` 对应的文字只供展示，不作为判断依据。

## verify 共享路径的覆盖声明（shared-path-declared-coverage）

> 规则权威见功能规格 §2.114。0.16.33 起生效。本节的字段与取值均为新增或在既有枚举上新增；既有字段不改名、不改类型。提案没有改动任何共享路径与验收配置时，`openlogos verify --format json` 的输出与 0.16.32 相同。

### verify `data.layers` 的新增内容

```jsonc
{
  "layers": {
    "affected": {
      "count": 9,
      "ids": ["…"],
      "scenarios": [
        { "id": "S02", "sources": ["declared"] },
        { "id": "S13", "sources": ["shared_path"] }        // 新增来源取值
      ]
    },
    "expansion": { "level": "module", "modules": ["core"], "reasons": [ { "code": "assessment_unknown", "detail": "…" } ] },   // modules：本例 scope 因验收配置变化回落全量，分层仍按模块
    "shared_paths": {                                        // 可选
      "covered": [
        { "file": "infra/router.toml", "scenarios": ["S13"] }
      ],
      "uncovered": [
        { "file": "logos/logos.config.json", "kind": "verify_config", "detail": "logos/logos.config.json（verify）" },
        { "file": "package-lock.json", "kind": "shared_path", "detail": "package-lock.json" }
      ],
      "unusable_declarations": [
        { "path": "docs/**", "scenario": "S99", "reason": "scenario_not_found" }
      ]
    }
  }
}
```

| 字段 | 类型 | 必有 | 说明 |
|---|---|---|---|
| `layers.affected.scenarios[].sources` | string[] | 是 | 新增取值 `"shared_path"`：该场景因被改动的共享路径的覆盖声明而并入。数组内顺序为 `declared`、`delta`、`shared_path` |
| `layers.expansion.modules` | string[] | 否 | 分层口径的模块范围（功能规格 §2.114.6），按模块登记顺序。只在 `level` 为 `"module"`、且它与 `scope` 自身的结果不同时出现（`scope.mode` 不是 `"module"`，或 `scope.modules` 与之不同）；二者相同时不出现，模块范围读 `scope.modules`，`layers.expansion` 与 0.16.32 相同 |
| `layers.shared_paths` | object | 否 | 本次共享路径与验收配置改动的处理明细。三个数组都为空时不出现；没有活跃提案或提案起点不可用时不出现；扩大到全量（`shared_change_declared`）时照常给出 |
| `layers.shared_paths.covered[]` | array | 是 | 有覆盖的改动文件：`{ file, scenarios }`，`scenarios` 为并入的场景编号（按编号数值升序）。按 `file` 字典序 |
| `layers.shared_paths.uncovered[]` | array | 是 | 没有覆盖的改动文件：`{ file, kind, detail }`。`kind` 为 `"shared_path"`（命中共享路径而没有接得住的覆盖声明，`detail` 为路径）或 `"verify_config"`（共享验收配置按字段判断为相关变化或无法判断，含改动文件集合已取得、但读取该文件在提案起点的内容失败或超时；`detail` 的写法同 `scope.fallback_reason` 的 `shared_config_changed`）。按 `file` 字典序 |
| `layers.shared_paths.unusable_declarations[]` | array | 是 | 被命中但接不住的覆盖声明：`{ path, scenario, reason }`。`path` 为声明它的条目的 glob；`reason` 为 `"scenario_not_found"`（没有该场景的测试用例文档）或 `"no_automated_cases"`（有文档但没有自动化用例）。按 `path`、`scenario` 字典序 |

- 并入的场景用例计入 `layers.affected`、`layers.total` 与 `layers.execution`，按既有规则注入清单。
- 切片 checkpoint 的响应同样输出上述内容。发布级验收不输出 `layers`。

### `layers.expansion.reasons[].code` 的变化

- `shared_path_changed` 不再产生（改动命中共享路径、验收配置相关字段变化都不再扩大到全量）。
- 第 1 级（全量）的取值只剩 `no_active_change`、`base_ref_unavailable`、`shared_change_declared`；`module_scope_unavailable` 照旧。
- 不新增原因代码。

### `warnings` 新增取值

| 警告码 | 何时出现 | 附加字段 |
|---|---|---|
| `layered_shared_change_unverified` | `layers.shared_paths.uncovered` 非空，且 `layers.expansion.level` 不是 `"full"`。含义：这些改动没有被针对性验证，由发布级验收覆盖 | `files`：`uncovered[].file` 的列表；`ids` 为空数组 |
| `layered_coverage_declaration_unusable` | `layers.shared_paths.unusable_declarations` 非空 | `declarations`：同 `unusable_declarations`；`ids` 为空数组 |

- 两个警告都不改变 `gate` 与退出码。
- `layered_config_invalid` 的 `fields` 可出现条目级路径：`verify.layered.shared_paths[<i>]`、`verify.layered.shared_paths[<i>].path`、`verify.layered.shared_paths[<i>].covered_by`（`<i>` 为配置数组下标，从 0 起）。`shared_paths` 不是数组时仍为 `verify.layered.shared_paths`。

### `openlogos layered status --format json` 的新增字段

```jsonc
"config": {
  "enabled": true,
  "main_path_max": 50,
  "shared_paths": ["**/package-lock.json", "**/package.json", "infra/router.toml"],
  "shared_paths_source": "config",
  "shared_path_coverage": [                                  // 新增
    { "path": "**/package.json", "covered_by": ["S01", "S13"] },
    { "path": "infra/router.toml", "covered_by": ["S13"] }
  ],
  "invalid_fields": []
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `config.shared_path_coverage` | array | 恒输出。生效清单中带覆盖声明的条目，每项 `{ path, covered_by }`，按配置顺序；没有时为空数组。`status` 不检查声明的场景是否存在 |
| `config.shared_paths` | string[] | 含义不变：生效的共享路径（对象条目取其 `path`）。逐项校验后被丢弃的条目不在其中 |
| `config.shared_paths_source` | string | `shared_paths` 是数组时为 `"config"`（即使有条目被丢弃）；不是数组或未配置时为 `"default"` |
| `config.invalid_fields` | string[] | 可出现上述条目级路径；就绪问题清单照旧为每个非法字段给出一项 `severity="notice"`、`code="layered_field_invalid"` |

### schema

`spec/schema/verify.schema.json` 中 `layers.affected.scenarios[].sources` 的枚举新增 `"shared_path"`；`layers.shared_paths` 与 `layers.expansion.modules` 是可选属性（`layers` 与 `expansion` 已允许附加属性）。schema 文件随代码实现更新，不经本 delta 合并，沿用 layered-verification 的先例；扩大原因的枚举保留 `shared_path_changed`，以便校验旧记录。

### 消费方约定

- 展示验收范围时，把 `layers.shared_paths.uncovered` 作为「未被针对性验证的改动」展示，不并入通过或失败；`covered` 可与受影响场景一起展示。
- 0.16.33 之前的输出没有 `layers.shared_paths`、`layers.expansion.modules` 与 `config.shared_path_coverage`，按不存在处理。
- 判断「是否扩大到全量」只读 `layers.expansion.level`，不依赖某个原因代码是否出现。

## deploy / env 发布级验收门禁增量（release-gate-and-shared-coverage）

> 来源变更：release-gate-and-shared-coverage（决策 C01）。以下字段与错误码只在目标环境的登记表条目写有 `require_release_pass` 时出现（`spec/environments.md` §16）；未写该字段的项目输出与引入前逐字一致，既有字段语义不变。字段语义与触发条件以 `spec/environments.md` §16 为准。

### deploy 错误码（release-gate-and-shared-coverage）

- 前置拒绝（零执行、零写入）新增一个带 `error.details` 的错误码，取得环境锁后复核失败时形态相同：

```jsonc
"error": {
  "code": "DEPLOY_RELEASE_UNVERIFIED",
  "message": "…",
  "details": {
    "environment": "prod",
    "requested": "<40 位 commit>",
    "platform": "darwin-arm64",              // 本机平台，<process.platform>-<process.arch>
    "reason": "no_conclusive_run",           // no_conclusive_run | latest_failed | other_platform_only | other_commit_only
    "latest_run_id": "<run_id> | null",      // 该 commit 在本机平台上最近一次有结论的发布级运行
    "verify_command": "openlogos verify --release"
  }
}
```

- 没有越过本检查的参数；`--force-promote` 的参数规则不变。

### deploy 成功输出新增字段（release-gate-and-shared-coverage）

- 目标环境 `require_release_pass: true` 时，`data` 新增 `release_run_id`（字符串或 null，`--rollback` 时为 null），取值与本次账本记录一致；`status=awaiting-agent` 时取值与未决记录一致。
- `status=dry-run` 时 `plan` 新增 `release_run_id`（将依据的运行，`--rollback` 时为 null）。

### env 与 status 视图字段（release-gate-and-shared-coverage）

- EnvView（`env list` 的 `environments[]`、`env show` 的顶层视图字段、`status` 的 `environments[]`）在该环境登记表条目写有 `require_release_pass` 时新增 `require_release_pass`（布尔）。
- `env show` 的 `history[]` 中 deploy 记录可带 `release_run_id`。
- `env check` 的 `errors[]` 新增 `require_release_pass` 的 `ENV_FIELD_INVALID` 条目（`field` 为字段名）。
- `spec/schema/status.schema.json` 覆盖新增的可选字段（不提升 `contract.version` 的 major）。

## `LOOP_ITERS` 免计次原因与验收历史字段 `formal_final_before`（verify-precheck-not-loop-iter）

> 来源变更：verify-precheck-not-loop-iter（Team #11）。规则权威见功能规格 §2.117。本节补充 §13「`LOOP_ITERS` JSONL 账本 schema」的写入条件，并为验收历史的「共用对象：run」新增一个可选字段；§13 的行 schema、路径、module 来源与状态回退不变。

### 对 §13 写入条件的补充

- **免计次原因**：launched 活跃提案的提案级 verify 判 Gate FAIL、`gate.reason` 为 `verify_env_not_ready`、`acceptance_requirement_undeclared`、`verify_requirements_invalid` 或 `case_tier_mismatch` 时，**不追加**提案目录 `logos/changes/<slug>/LOOP_ITERS`，与 §13 已列的配置类早退一样不计为一次迭代。与配置类早退不同的是，这类运行照常写 `VERIFY_FAIL`、清除 `VERIFY_PASS` 及下游 `DEPLOY_DONE` / `SMOKE_*`，照常输出 verify JSON、写报告与验收历史。
- **照常追加**：其余 Gate FAIL（含 `failed_cases`、`pre_run_failed`、`test_change_set_invalid`）与 PASS 按 §13 与切片规则追加；用例失败与分层错误同时存在时 `gate.reason` 为 `failed_cases`。
- **不适用**：initial 项目级账本 `logos/resources/verify/LOOP_ITERS` 仍对任何 Gate FAIL 追加；发布级 verify 照旧不写账本。
- **`loop_state` 的派生**：活跃提案的 `converged` / `escalated` 按 `spec/flow-spec.md`「收敛公式」中的「活跃提案的收敛与升级分开判定」派生，`loop_state` 字段集合与 `iteration` 的定义（= 按 module 过滤后的行数）不变。
- 账本行 schema、`iter` 的计算与读取方式不变；不回溯清理既有行。

### 验收历史记录的可选字段 `formal_final_before`

「共用对象：run」新增一个可选字段：

```jsonc
"formal_final_before": "pass"     // 可选；"pass" | "fail" | null
```

- **写入条件**：verify 记录同时满足以下各项时写入，其他 verify 记录、发布级记录、`aborted` 记录与 smoke 记录不写：
  - guard 有活跃提案（`proposal` 非 null）；
  - `level` 为 `"proposal"`、`outcome` 为 `"completed"`；
  - `gate.result` 为 `FAIL`，且 `gate.reason` 属于上节的免计次原因。
- **取值**：本次 verify 撤销 `VERIFY_PASS` 之前算出的正式 final 结果，算法见 `spec/flow-spec.md`「收敛公式」的 `formal_final_result`：
  - 提案目录有 `VERIFY_PASS` 为 `"pass"`；
  - 否则 `VERIFY_FAIL` 的内容指认的 `run_id` 在中央索引或提案运行目录 `record.json` 中有本提案带该字段的免计次记录时，沿用其值；
  - 否则为 `"fail"`；
  - 读取出错、无法得出时为 `null`。
- **写入顺序与标记内容**：免计次的 verify 依次执行三步：
  1. 写本次历史记录（中央索引与提案运行目录）；
  2. 写 `VERIFY_FAIL`，内容为本次 `run_id`（单行）；
  3. 撤销 `VERIFY_PASS` 与下游标记。

  其他 FAIL 照旧写空的 `VERIFY_FAIL`。读取方只判断该标记是否存在，行为不变。
- **校验**：字段存在而取值不是 `"pass"`、`"fail"`、`null` 之一时，该记录按损坏处理（`verification_history_corrupt`）。
- **兼容**：`schema` 标识不变（`openlogos/verification-run@1`）；读取方遇到没有该字段的记录照常读取；0.16.36 之前的读取方忽略该字段。中央索引与提案运行目录 `record.json` 写的是同一份记录。
- `history list` / `history show` 原样返回该字段；verify 的 `data` 不新增字段。

## 分层验收简易档与全量回归提醒（layered-lite-tier）

> 规则权威见功能规格 §2.118。以下字段、参数与取值全部为新增；既有字段的含义不变。「verify 分层验收与发布级验收（layered-verification）」「`openlogos layered` 命令组（layered-status-enable）」「verify 共享路径的覆盖声明（shared-path-declared-coverage）」中与本节不一致之处以本节为准。分层未开启时，verify 与 `status` 的输出与引入前相同。

### 共用对象：全量回归提醒 `release_debt`

```jsonc
"release_debt": {
  "platform": "darwin-arm64",          // 当前平台 <process.platform>-<process.arch>
  "head": "9a68d91f…",                 // 当前 HEAD 的完整提交号
  "release_commit": "82898a75…",       // 依据的发布级通过记录的提交；没有依据记录时为 null
  "release_run_id": "20261201T080000123Z-verify-a1b2c3",   // 依据记录的运行编号；没有时为 null
  "count": 2,                          // 未覆盖的提案数，等于 slugs 的长度
  "slugs": ["add-export", "fix-login"],       // 未覆盖的提案，字典序
  "unconfirmed": [],                         // slugs 中因业务工作区状态无法确认而计入的提案，字典序
  "unattributed": ["old-experiment"]          // 没有任何当前代码线记录的提案，字典序；不计入 count
},
"release_debt_reason": null
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `release_debt` | object \| null | 可以计算时为对象；无法计算时为 `null`，原因见 `release_debt_reason` |
| `release_debt.platform` | string | 计算所针对的平台 |
| `release_debt.head` | string | 计算所针对的代码线的末端提交 |
| `release_debt.release_commit` | string \| null | 依据记录的提交：当前平台、有效的发布级结论为 PASS、提交等于 `head` 或是其祖先的发布级记录中开始时间最新的一条 |
| `release_debt.release_run_id` | string \| null | 依据记录的 `run_id` |
| `release_debt.count` | integer | 当前代码线上有过提案级通过、但没有被依据记录覆盖的提案数；没有依据记录时，当前代码线上的提案全部计入 |
| `release_debt.slugs` | string[] | 上述提案的 slug |
| `release_debt.unconfirmed` | string[] | `slugs` 的子集：通过记录的提交号与依据记录相同，但该记录的 `inputs_dirty` 为 `null` 或没有该字段（0.16.37 之前的记录），无法确认当时业务工作区是否干净，按未覆盖计入 |
| `release_debt.unattributed` | string[] | 有过提案级通过，但其通过记录的提交都不在当前代码线上（提交号为空、本地没有该对象，或不是 `head` 的祖先）的提案 |
| `release_debt_reason` | string \| null | `release_debt` 为对象时恒为 `null`；为 `null` 时取下表之一 |

`release_debt_reason` 取值：

| 取值 | 情形 | 出现在 |
|---|---|---|
| `not_git_repository` | 项目不是 git 仓库，或 HEAD 不能解析为提交 | 四处 |
| `ancestry_unavailable` | 判断祖先关系的 git 调用失败或超时 | 四处 |
| `layered_disabled` | 分层未开启 | 只在 `openlogos layered status` |

对象内八个字段始终存在。同一提交上的覆盖判断使用验收历史的 `inputs_dirty`（见「验收历史的新增字段」），不使用 `commit.dirty`。提案级通过记录指 `kind` 为 `verify`、`level` 为 `proposal`、`outcome` 为 `completed`、`gate.result` 为 `PASS`、`proposal` 不为 null、`verify_mode` 不是 `slice-checkpoint` 的验收历史记录。覆盖关系的判定见功能规格 §2.118.8。该对象只用于展示，不参与任何门禁判定。

### verify `data.layers` 的新增字段

```jsonc
"layers": {
  "tier": "lite",                      // 新增："full" | "lite"
  "proposal_only": false,              // 新增：生效值
  "changed":   { "count": 1, "ids": ["UT-S01-04"] },
  "affected":  { "count": 3, "ids": ["UT-S01-01", "UT-S01-02", "UT-S01-03"], "scenarios": [{ "id": "S01", "sources": ["delta"] }] },
  "main_path": { "count": 0, "limit": 50, "ids": [], "problems": [], "flaky_ids": [] },
  "total":     { "count": 4, "ids": ["UT-S01-01", "UT-S01-02", "UT-S01-03", "UT-S01-04"] },
  "execution": { "count": 4, "ids": ["UT-S01-01", "UT-S01-02", "UT-S01-03", "UT-S01-04"] },
  "declaration": { "status": "missing", "detail": null },
  "expansion": { "level": "none", "reasons": [] },
  "outside_result_count": 0,
  "release_debt": { "platform": "darwin-arm64", "head": "9a68d91f…", "release_commit": null, "release_run_id": null, "count": 1, "slugs": ["add-export"], "unconfirmed": [], "unattributed": [] },   // 新增
  "release_debt_reason": null          // 新增
}
```

| 字段 | 类型 | 必有 | 说明 |
|---|---|---|---|
| `layers.tier` | string | 是 | 本次验收的档位：`"full"`（完整档）或 `"lite"`（简易档） |
| `layers.proposal_only` | boolean | 是 | 是否只跑本提案用例的生效值；`tier` 为 `"full"` 时恒为 `false` |
| `layers.release_debt` | object \| null | 是 | 见上。verify 中的取值把本次运行的结论计入：本次为非 checkpoint 的提案级运行且门禁 PASS 时，本提案有一条提交为当前 HEAD、`inputs_dirty` 为本次采集值的记录（即随后写入验收历史的同一个值） |
| `layers.release_debt_reason` | string \| null | 是 | 见上；verify 中不出现 `layered_disabled`（此时没有 `layers`） |

既有字段在不同档位下的取值：

- **简易档、声明不可用**：`declaration.status` 照常为 `missing` / `invalid` / `unknown` / `scenario_unknown`；`expansion.level` 为 `"none"`，`reasons` 中不出现 `declaration_missing`、`declaration_invalid`、`assessment_unknown`、`scenario_unknown`、`module_scope_unavailable`；`warnings` 有 `layered_declaration_not_expanded`。
- **只跑本提案用例**（`proposal_only: true`）且未扩大到全量：`total` 与 `execution` 只含 `changed` 的用例；`affected`、`main_path` 照常输出计算结果（场景及来源、用例 ID、条数、结构问题），这些用例不在 `total` 内、不执行；`main_path.flaky_ids` 恒为空数组。
- **扩大到全量**：三种档位下取值与引入前相同。
- **执行前判 FAIL**（含 `layered_set_empty`）：`release_debt` 照常计算并输出。

### `gate.reason` 新增取值

| 取值 | 含义 |
|---|---|
| `"layered_set_empty"` | 分层开启（完整档或简易档）、未扩大到全量，且提案集合 `layers.total` 为空；执行预跑命令之前判定 |

优先级（分层开启的提案级验收；FAIL 时取第一个命中者）：

环境预检类原因 → `test_change_set_invalid` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty` → `main_path_flaky` → 既有顺序。

- `layered_set_empty` 判 FAIL 的响应没有执行任何命令：`summary` 各计数为 0，`pre_run.commands` 为空，`rerun.skipped_reason` 为 `"precheck_failed"`，`layers.total.count` 与 `layers.execution.count` 为 0，验收历史 `result_source` 为 `"none"`。
- 结果文件是否存在不影响这一响应：从未生成过结果文件的项目同样得到 `gate.reason: "layered_set_empty"` 的完整响应（退出码与其他 Gate FAIL 相同），不返回错误信封 `NO_TEST_RESULTS` / `NO_TEST_CASES`；不创建结果文件。
- 只跑本提案用例时不产生 `main_path_invalid`、`main_path_over_limit`、`main_path_flaky`。
- `layered_set_empty` 不属于 `LOOP_ITERS` 的免计次原因（「`LOOP_ITERS` 免计次原因与验收历史字段 `formal_final_before`（verify-precheck-not-loop-iter）」）。
- 扩大到全量与分层未开启时不产生。

### `warnings` 新增取值

| 警告码 | 含义 |
|---|---|
| `layered_declaration_not_expanded` | 简易档下提案「受影响场景」声明不可用，本次没有按它扩大范围，只按本提案用例、已识别场景与 delta 触及场景验收。带 `declaration_status`（`missing` \| `invalid` \| `unknown` \| `scenario_unknown`） |

`layered_config_invalid` 的 `fields` 可以出现 `verify.layered.tier`、`verify.layered.proposal_only`。

### 验收历史的新增字段

```jsonc
"layers": {
  "tier": "lite",                  // 新增："full" | "lite"
  "expansion_level": "none",
  "execution_count": 4,
  "inside_result_count": 4,
  "outside_result_count": 0
}
```

0.16.37 起写入 `layers` 摘要的记录恒带 `tier`。读取时没有 `tier` 的记录按 `"full"` 处理；存在但不是这两个取值时该记录按损坏记录处理（warning `verification_history_corrupt`）。`schema` 标识不变。

记录另增加可选顶层字段 `inputs_dirty`：

```jsonc
"inputs_dirty": false            // true | false | null
```

| 取值 | 含义 |
|---|---|
| `false` | 该次验收时业务工作区干净：没有已跟踪文件的改动（含暂存），也没有未跟踪且未忽略的文件；提案目录、验收产物、guard 状态等 lifecycle 路径不计 |
| `true` | 有上述改动 |
| `null` | 不是 git 仓库或 git 调用失败 |

- 判定与发布级验收前置检查的「工作区干净」相同（同一函数）。既有字段 `commit.dirty` 的含义与取法不变（不含未跟踪文件、包含已跟踪的验收产物），不用于覆盖判断。
- 0.16.37 起提案级 verify 记录恒写入（不论是否开启分层、不论门禁结论）；发布级与 smoke 记录不写。读取时字段存在但不是布尔或 `null` 的记录按损坏记录处理；没有该字段的旧记录照常读取。

### `openlogos layered enable [--lite [--proposal-only]] --format json`

```jsonc
{
  "command": "layered enable",
  "version": "0.16.37",
  "timestamp": "2026-12-03T12:00:00.000Z",
  "data": {
    "enabled": true,
    "tier": "lite",                    // 新增：写入后的档位
    "proposal_only": false,            // 新增：写入后的生效值
    "changed": true,
    "previous_enabled": false,
    "previous_tier": null,             // 新增：写入前配置中的 tier；字段不存在或取值非法时为 null
    "previous_proposal_only": null,    // 新增：写入前配置中的 proposal_only；字段不存在或不是布尔时为 null
    "config_path": "logos/logos.config.json",
    "main_path": { "count": 12, "limit": 50 },
    "active_change": null,
    "notices": [],
    "hints": ["runner_must_select_files"]
  }
}
```

| 参数 | 目标档位 | 写入 |
|---|---|---|
| （无） | 完整档 | `enabled: true`；已有的 `tier` 键写为 `"full"`（没有该键则不创建，缺省即完整档）；移除 `proposal_only` |
| `--lite` | 简易档 | `enabled: true`、`tier: "lite"`，移除 `proposal_only` |
| `--lite --proposal-only` | 简易档，只跑本提案用例 | `enabled: true`、`tier: "lite"`、`proposal_only: true` |
| `--proposal-only`（不带 `--lite`） | — | 用法错误：用法写到标准错误，退出码 1，不写文件 |

- `changed` 为 `false` 的条件改为「配置已是目标」：`enabled` 为 `true`、`tier` 的生效值等于目标档位、`proposal_only` 的生效值等于目标。已开启、没有 `tier` 字段的项目执行不带参数的 `enable` 属于这一情形。此前没有档位字段的项目执行不带参数的 `enable`，写入结果与 0.16.36 相同。
- 只改档位（`enabled` 原本就是 `true`）时 `changed` 为 `true`，`hints` 含 `runner_must_select_files`。
- 目标为只跑本提案用例时：`hints` 不出现 `main_path_empty`；主链路小节写错或超限不构成 `LAYERED_NOT_READY`，对应的就绪问题项以 `severity: "notice"` 列在 `notices` 中。其他目标档位下这两项仍是阻塞项，在 `LAYERED_NOT_READY` 的 `error.details.blockers` 中给出。
- 参数顺序不限；`--format json` 可与两个参数任意组合。

### `openlogos layered disable --format json` 的新增字段

`data` 新增 `tier`、`proposal_only`：保留在配置中的档位生效值。`disable` 不改这两个字段；带 `--lite` 或 `--proposal-only` 是用法错误。

### `openlogos layered status --format json` 的新增字段

```jsonc
"config": {
  "enabled": true,
  "tier": "lite",                      // 新增
  "proposal_only": false,              // 新增
  "main_path_max": 50,
  "shared_paths": ["**/package.json", "…"],
  "shared_paths_source": "default",
  "shared_path_coverage": [],
  "invalid_fields": []
},
"last_run": {
  "result": "narrowed", "reason": null, "run_id": "…", "started_at": "…", "proposal_slug": "demo-change",
  "summary": { "tier": "lite", "expansion_level": "none", "execution_count": 4, "inside_result_count": 4, "outside_result_count": 0 }   // summary.tier 新增
},
"plan": {                              // 新增：本次验收集合预览；分层未开启或没有活跃提案时为 null
  "active_change": "demo-change",
  "tier": "lite",
  "proposal_only": false,
  "verify_mode": "slice-checkpoint",   // null | "slice-checkpoint" | "final"
  "attempted_slice_id": "slice-1",     // 没有切片清单时为 null
  "verify_scope": "owned",             // "baseline" | "owned"；没有切片清单时为 null
  "expansion": { "level": "none", "reasons": [] },
  "total_count": 2,                    // 提案集合 P 的条数
  "eligible_test_ids": ["UT-S01-04"],  // 本次执行集合 E，字典序
  "pending_test_ids": ["UT-S01-05"],   // 后续切片尚未轮到的本提案用例
  "gate_block": null,                  // 此刻运行 verify 会在执行前判 FAIL 的原因，或 null
  "available": true,
  "reason": null
},
"release_debt": { "platform": "darwin-arm64", "head": "…", "release_commit": null, "release_run_id": null, "count": 1, "slugs": ["demo-change"], "unconfirmed": [], "unattributed": [] },   // 新增
"release_debt_reason": null            // 新增
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `config.tier` | string | 档位的生效值：`"full"` \| `"lite"`；未开启时同样给出配置中保留的值 |
| `config.proposal_only` | boolean | 生效值；`tier` 不是 `"lite"` 时恒为 `false` |
| `config.invalid_fields` | string[] | 可以出现 `verify.layered.tier`、`verify.layered.proposal_only` |
| `last_run.summary.tier` | string | 该记录 `layers` 摘要的档位；旧记录没有时为 `"full"` |
| `plan` | object \| null | 分层开启且有活跃提案时为对象，否则为 `null` |
| `plan.active_change` | string | 活跃提案的 slug |
| `plan.tier`、`plan.proposal_only` | — | 生效的档位，与 `config` 相同 |
| `plan.verify_mode` | string \| null | 与此刻运行 `openlogos verify` 的 `verify_mode` 相同 |
| `plan.attempted_slice_id`、`plan.verify_scope` | string \| null | 当前切片与切片清单冻结的范围 |
| `plan.expansion` | object | 同 verify 的 `layers.expansion` |
| `plan.total_count` | integer \| null | 提案集合 P 的条数；`available` 为 `false` 时为 `null` |
| `plan.eligible_test_ids` | string[] \| null | 此刻运行提案级 verify 将执行的用例。没有切片清单或 `final` 时即 P；`slice-checkpoint` 时为当前 eligible。配置、提案文件与工作区不变时，与随后 verify 的 `layers.execution.ids` 相同。`available` 为 `false` 时为 `null` |
| `plan.pending_test_ids` | string[] \| null | 后续切片尚未轮到的本提案用例；没有切片清单或 `final` 时为 `[]`。`available` 为 `false` 时为 `null` |
| `plan.gate_block` | string \| null | `test_change_set_invalid`、`main_path_invalid`、`main_path_over_limit`、`layered_set_empty` 之一（按 verify 的优先级取第一个），或 `null`。不含环境预检类原因 |
| `plan.available` | boolean | 执行集合能否算出 |
| `plan.reason` | string \| null | `available` 为 `false` 时的原因代码（如 `test-slice-manifest-invalid`），否则为 `null` |
| `release_debt`、`release_debt_reason` | — | 见「共用对象」；分层未开启时 `release_debt` 为 `null`、`release_debt_reason` 为 `"layered_disabled"` |

- `data` 的顶层字段由七个增加为十个：新增 `plan`、`release_debt`、`release_debt_reason`，始终存在。`plan` 为对象时其十三个字段始终存在。
- **扩大级别不覆盖清单**：有切片清单的提案即使 `plan.expansion.level` 为 `"full"`，checkpoint 的 `eligible_test_ids` 仍只含当前切片可执行的用例（`owned` 范围：已确认切片与本片的 owned 用例；`baseline` 范围另加基线部分），后续切片的用例在 `pending_test_ids`。
- **只读**：`plan` 的计算不执行预跑命令、不做环境预检，不写验收历史、切片 checkpoint、提案标记与任何文件。
- **就绪问题项的级别**：`main_path_invalid`、`main_path_over_limit` 在配置中的实际档位为只跑本提案用例时 `severity` 为 `"notice"`，其他档位下为 `"blocker"`；`readiness.ready` 按实际档位计算。级别为 `"notice"` 时这两项排在提示一组的最前。`layered_field_invalid` 的 `field` 可以是 `"verify.layered.tier"`、`"verify.layered.proposal_only"`。
- 退出码不变。

### `openlogos status --format json` 的新增字段

- 分层开启（`verify.layered.enabled: true`，任一档位）时，`data` 顶层新增 `release_debt` 与 `release_debt_reason`（见「共用对象」），取值与同一时刻 `openlogos layered status` 的相同。
- 分层未开启时这两个字段都不出现，输出与引入前相同；`status` 不为此读取验收历史或调用 git。
- 这两个字段不改变 `status` 的其他字段与退出码。

### 文本输出

- verify：门禁结论行的级别，简易档为「提案级（简易）/ proposal (lite)」；提案级通过时在「提案级通过不等于可以发布」之后追加全量回归提醒的一句。
- `layered status`：配置一栏增加档位；新增「本次验收集合预览」与「全量回归提醒」两段。
- `status`：分层开启时增加一行全量回归提醒。
- 提醒的文字：`count` 大于 0 时写明未覆盖的提案数与名称、平台、依据的发布级提交（没有时写「当前代码线在本平台尚无发布级通过记录」），并提示执行 `openlogos verify --release`；`count` 为 0 时写明当前代码线上的提案都已被发布级验收覆盖；`unattributed` 非空时另列；无法计算时写明原因。文字随 `locale` 输出中文或英文。

## 分层验收：声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）

> 规则权威见功能规格 §2.120。本节修订「verify 分层验收与发布级验收（layered-verification）」「verify 共享路径的覆盖声明（shared-path-declared-coverage）」「分层验收简易档与全量回归提醒（layered-lite-tier）」中的 `gate.reason`、`layers.expansion`、`warnings` 与 `plan.gate_block`，不一致之处以本节为准。分层未开启时，verify 的输出与引入前相同；发布级验收（`--release`）不变。

### verify `gate.reason` 新增两个取值

| 取值 | 含义 |
|---|---|
| `layered_declaration_unusable` | 分层开启的提案级验收，提案「受影响场景」声明为 `missing`、`invalid`、`unknown` 或 `scenario_unknown`，且没有声明 `shared_change: true`。执行任何预跑命令之前判定 |
| `layered_base_ref_unavailable` | 分层开启的提案级验收，提案起点不可用（`not_git_repository`、`base_ref_missing`、`base_ref_unreachable`、`diff_failed`），且没有声明 `shared_change: true`。执行任何预跑命令之前判定 |

- 两者都走执行前出口：`gate.result` 为 `"FAIL"`，没有执行预跑命令、没有读取结果文件；验收历史 `result_source` 为 `"none"`；`rerun.attempted` 为 `false`，`rerun.skipped_reason` 为 `"gate_blocked"`。
- 优先级（分层开启的提案级验收）：环境预检类原因 → `test_change_set_invalid` → `layered_base_ref_unavailable` → `layered_declaration_unusable` → `main_path_invalid` → `main_path_over_limit` → `layered_set_empty` → 其余既有顺序。
- `layered_base_ref_unavailable` 不向 `LOOP_ITERS` 追加行；`layered_declaration_unusable` 照常追加。

### `data.layers` 的变化

```jsonc
"layers": {
  "declaration": { "status": "invalid", "detail": "assessment 仍为 pending；S99 的 reason 为空" },
  "base_ref": { "code": "base_ref_unreachable", "detail": "baseRef 1a2b3c… 不可达（本地没有该对象）" },   // 只在提案起点不可用时出现
  "expansion": { "level": "none", "reasons": [] },
  // 其余字段不变
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `layers.base_ref` | object | 新增，可选。只在有活跃提案且提案起点不可用时出现：`code` 为 `not_git_repository` \| `base_ref_missing` \| `base_ref_unreachable` \| `diff_failed`，`detail` 为说明文字（含超时、本地缺对象等证据）。提案声明 `shared_change: true` 时同样给出，但不判失败 |
| `layers.declaration.detail` | string \| null | 含义不变：`invalid` 时为各问题以「；」连接，`scenario_unknown` 时为「不存在的场景：」加编号，其余为 `null` |
| `layers.expansion.level` | string | 只取 `"none"` 或 `"full"`；不再产生 `"module"` |
| `layers.expansion.reasons[].code` | string | 只取 `no_active_change`、`shared_change_declared`。`base_ref_unavailable`、`declaration_missing`、`declaration_invalid`、`assessment_unknown`、`scenario_unknown`、`module_scope_unavailable`、`shared_path_changed` 不再产生；schema 枚举保留，供读取历史记录 |
| `layers.expansion.modules` | string[] | 不再出现（只在 `"module"` 级出现） |

- 判失败时 `layers.expansion` 为 `{ "level": "none", "reasons": [] }`；`changed`、`affected`、`main_path`、`total` 照常给出能算出的结果，`execution` 与 `total` 相同（未执行）。
- 提案起点不可用时 `layers.shared_paths` 不出现（没有改动文件）。

### `warnings` 不再产生 `layered_declaration_not_expanded`

简易档下声明不可用的处理由「不扩大并给出警告」改为判 FAIL（`layered_declaration_unusable`），警告代码 `layered_declaration_not_expanded` 不再产生。历史记录中已有的该警告原样有效。

### `openlogos layered status --format json` 的 `plan.gate_block`

| 字段 | 类型 | 说明 |
|---|---|---|
| `plan.gate_block` | string \| null | `test_change_set_invalid`、`layered_base_ref_unavailable`、`layered_declaration_unusable`、`main_path_invalid`、`main_path_over_limit`、`layered_set_empty` 之一（按 verify 的优先级取第一个），或 `null`。不含环境预检类原因 |

`plan.expansion` 与 `layers.expansion` 相同，只取 `"none"` 或 `"full"`。

### change-lint 警告文字

`affected_scenarios_missing`、`affected_scenarios_unknown` 的代码与级别不变（`warnings[]`，不计违规、不改退出码），`message` 改为说明分层验收开启时提案级验收将判 FAIL；`affected_scenarios_unknown` 另说明说不清波及范围时声明 `shared_change: true`。

## 分层验收两档（layered-two-tier-scope）

> 规则权威见功能规格 §2.121。本节修订「verify 分层验收与发布级验收（layered-verification）」「verify 共享路径的覆盖声明（shared-path-declared-coverage）」「分层验收简易档与全量回归提醒（layered-lite-tier）」「分层验收：声明与起点不可用判失败（layered-decl-fail-and-flow-timeline）」中 `data.layers`、`warnings`、`openlogos layered` 命令组与 change-lint 的相关字段，不一致之处以本节为准。分层未开启时的输出、发布级验收（`--release`）不变。

### verify `data.layers`：两档的取值

| 字段 | 简易档（`tier: "lite"`，有活跃提案） | 完整档（`tier: "full"`） |
|---|---|---|
| `layers.total` | C ∪ MP | C ∪ A′ ∪ MP |
| `layers.affected` | `{ "count": 0, "ids": [], "scenarios": [] }` | `ids` 为 A′（只含 `sources` 有 `delta` 或 `shared_path` 的场景的用例）；`scenarios` 照常列出全部已识别场景及来源，含 `sources` 恰为 `["declared"]` 的场景 |
| `layers.declaration` | `{ "status": "not_evaluated", "detail": null }` | 不变 |
| `layers.expansion` | `{ "level": "none", "reasons": [] }`（没有活跃提案时为 `no_active_change` 全量） | 不变（`no_active_change`、`shared_change_declared`） |
| `layers.base_ref` | 不出现 | 不变（起点不可用时出现） |
| `layers.shared_paths` | 不出现 | 不变 |
| `layers.proposal_only` | 恒为 `false` | 恒为 `false` |

```jsonc
// 简易档
"layers": {
  "tier": "lite",
  "proposal_only": false,
  "changed": { "count": 1, "ids": ["UT-S01-04"] },
  "affected": { "count": 0, "ids": [], "scenarios": [] },
  "main_path": { "count": 1, "ids": ["UT-S03-01"], "limit": 50, "problems": [], "flaky_ids": [] },
  "total": { "count": 2, "ids": ["UT-S01-04", "UT-S03-01"] },
  "declaration": { "status": "not_evaluated", "detail": null },
  "expansion": { "level": "none", "reasons": [] }
  // 其余字段不变
}
```

- `layers.declaration.status` 新增取值 `not_evaluated`（简易档、有活跃提案）；`none` 仍表示没有活跃提案。
- 简易档的 `gate.reason` 不会是 `layered_declaration_unusable` 或 `layered_base_ref_unavailable`；`warnings` 不含 `layered_shared_change_unverified`、`layered_coverage_declaration_unusable`。

### 新警告 `layered_proposal_only_ignored`

| 字段 | 类型 | 说明 |
|---|---|---|
| `code` | string | `"layered_proposal_only_ignored"` |
| `ids` | string[] | 恒为空数组 |
| `tier` | string | 实际执行的档位：`"lite"` \| `"full"` |

- verify（提案级）与 `openlogos layered status` 在配置有 `verify.layered.proposal_only` 且取值不是 `false` 时给出（含非法取值）；文本写明「旧字段 proposal_only 已忽略，本次按<实际档位>执行」。只提醒，不改变门禁结论与退出码。
- 该字段取值非法时不再给出 `layered_config_invalid`。

### `openlogos layered` 命令组

- `openlogos layered enable [--lite] --format json`：不再接受 `--proposal-only`。该参数出现在任何子命令上都是用法错误，沿用既有的参数解析错误契约：标准输出为空（带 `--format json` 时同样没有 JSON 信封），标准错误写错误说明与用法，以 1 退出；错误说明写明 `--proposal-only` 已删除，简易档用 `--lite`。
- `enable` 的 `data.proposal_only` 恒为 `false`；`data.previous_proposal_only` 照旧给出写入前的原值（字段不存在或取值非法时为 `null`）。写入时删除残留的 `proposal_only` 键；仅为删除该键而写入时 `changed` 为 `true`。
- `openlogos layered status --format json`：`config.proposal_only`、`plan.proposal_only` 恒为 `false`；`warnings` 可含 `layered_proposal_only_ignored`；`plan.active_change` 取自 guard 的 `activeChange`；简易档下 `plan.gate_block` 只取 `test_change_set_invalid`、`main_path_invalid`、`main_path_over_limit`、`layered_set_empty` 之一或 `null`。
- 就绪检查（`readiness`）：主链路两项在两个档位下都是阻塞项；`layered_field_invalid` 不再检查 `verify.layered.proposal_only`。

### change-lint 新警告 `affected_scenarios_without_delta`

| 字段 | 类型 | 说明 |
|---|---|---|
| `code` | string | `"affected_scenarios_without_delta"` |
| `path` | string | 提案 `proposal.md` 的路径 |
| `scenarios` | string[] | 声明了却没有本提案 delta 的场景编号，字典序 |
| `message` | string | 说明这些场景在验收时不会额外执行用例，并给出处理办法 |
| `fix_hint` | string | 只声明有 delta 的场景；确实受波及时补对应 delta 或声明 `shared_change: true` |

- 只在「受影响场景」段可用（`assessed`）时判断；进入 `warnings[]`，不计违规、不改退出码。

## verify 错误码 `VERIFY_PROPOSAL_BUSY`（default-deploy-env-and-spec-debt）

> 来源：Team 需求池 openlogos #29（决策 C08）。行为自 0.16.36（verify-precheck-not-loop-iter，Team #11）起已存在，本节只补登记；功能规格 §2.125.4。错误 envelope 形态见 §6，错误码表 §6.1 以本节补充。

| 错误码 | 命令 | 触发条件与处置 |
|---|---|---|
| `VERIFY_PROPOSAL_BUSY` | `verify` | 免计次运行（环境预检失败、用例分层错误等 gate.reason 判为不计入修复迭代的运行）须持有模块事务锁（与 branch sync、`merge --amend` 同一把）；在有界等待内拿不到锁时退出。`--format json` 下 stderr 最后一行为通用错误 envelope：`error.code = "VERIFY_PROPOSAL_BUSY"`，`error.details.retryable = true`，`error.details.history` 为本次验收历史记录的元数据；非零退出 |

- **保证**：不写本次的 `VERIFY_PASS` / `VERIFY_FAIL`，不计入活跃提案的修复迭代（`LOOP_ITERS`）。
- **不保证报告原样**：取锁发生在本次预检失败报告写入之后——verify 先为这次失败注册报告渲染器并写入共用的 `logos/resources/verify/acceptance-report.md`，再尝试取得模块事务锁，等锁超时返回 BUSY 时不恢复该文件。因此 BUSY 之后共用验收报告可能已是本次预检的报告，不能当作上一次验收的证据；上一次验收以验收历史与 `VERIFY_PASS` / `VERIFY_FAIL` 标记为准。
- **验收历史**：记一条 `outcome: "aborted"`、`error_code: "VERIFY_PROPOSAL_BUSY"` 的记录（`openlogos history` 可查），不附报告快照；它说明本次运行未形成验收结论，与共用报告文件的内容无关。
- **宿主处置**：按 `retryable: true` 稍后重跑 `openlogos verify`；不得把它当作验收失败或环境预检失败处理。

## openlogos merge 规格提交清单（bundle-assets-and-decision-sync）

> 来源：Team 需求池 openlogos #31、#32；功能规格 §2.127.2、§2.127.3。本节补充「openlogos merge 直接合并输出合同」：成功输出新增字段，`SPEC_MERGED` 新增可选字段；既有字段、取值与错误码不变。

### 成功输出新增字段

| 字段 | 类型 | 说明 |
|---|---|---|
| `commit_paths` | string[] | 规格提交清单（项目根相对路径，升序去重）。`merged` / `amended` / `drift-restored` 时取自本次实际落盘的结果，见下文「来源」。`already-merged` 时取最近一次成功合并持久化的清单；旧 `SPEC_MERGED` 没有该字段时为 `[]` |
| `commit_paths_edited` | string[] | 仅 `already-merged` 时可能非空：`commit_paths` 中当前内容的 SHA-256 与持久化的 `commit_digests` 不同（或文件已不存在）的路径（升序），含项目索引、撤回文件与原型产物；没有 `commit_digests` 的路径不列入；其余结果恒为 `[]` |

**来源**：
1. 既有 `targets`：`merged`、`amended`、`drift-restored` 三种写盘结果一律取本次实际写入的 `targets`（`amended` 已含重修、新增与撤回三类；`drift-restored` 已含写回的漂移目标与同一次新写出的目标）。
2. 本次自动采用的漂移目标：`drift.adopted`（不写入、不在 `targets` 中）。
3. 内容实际变化的 `logos/logos-project.yaml`：资源索引或 `decision_counter.next_id` 任一变化。
4. 本次已成功落盘的原型产物。

**与既有字段的关系**：
- `targets` 仍只表示本次实际写入的 canonical target，`already-merged` 时仍为 `[]`。
- `commit_paths` 不改变 `targets`、`amend`、`drift` 的语义。
- 消费方提交规格时以 `commit_paths` 为准，只用 `git add -f -- <commit_paths>` 暂存（被 `.gitignore` 排除的新规格文件也入库），不执行无路径参数的 `git add -u` / `git add .`。

文本输出在合并摘要之后列出同一清单，并给出一行 `git add -f -- <清单>`。存在 `commit_paths_edited` 时，逐项提示「该文件在合并后已被编辑，请核对合并版本」。

### SPEC_MERGED 新增可选字段

```jsonc
{
  "type": "merge_complete",
  // …既有字段不变…
  "commit_paths": ["<项目根相对路径>"],          // 可选，bundle-assets-and-decision-sync 新增：首次合并的规格提交清单；旧记录缺失
  "commit_digests": { "<项目根相对路径>": "<sha256 hex>" },  // 可选，与 commit_paths 一一对应：本次落盘字节的摘要
  "amendments": [
    {
      // …既有字段不变…
      "commit_paths": ["<项目根相对路径>"],      // 可选：该次增量修正或 --restore-drift 的规格提交清单
      "commit_digests": { "<项目根相对路径>": "<sha256 hex>" }
    }
  ]
}
```

- **落盘时机**：`commit_paths` 与 `SPEC_MERGED`（或该次 `amendments` 记录）在同一原子批次落盘。批次失败时不写入，重试时重算。
- **取回规则**：`already-merged` 时取最后一条带 `commit_paths` 的 `amendments` 记录，没有则取顶层 `commit_paths`，都没有则为 `[]`，不从 git 历史回推；`commit_paths_edited` 按同一条记录的 `commit_digests` 判定。
- **摘要来源**：`commit_digests` 中合并目标复用合并基线的 `after_sha256`；没有基线摘要的路径（`logos/logos-project.yaml`、撤回写回的目标、原型产物）按本次落盘的字节计算。
- **决策计数器**：合并时 `logos/logos-project.yaml` 的 `decision_counter.next_id` 按功能规格 §2.127.3 与资源索引在同一份字节中更新，变化时计入 `commit_paths`。

## change-lint 正文标题重定位越界（L4，delta-heading-depth-guidance）

> 归属 `## 3.15 openlogos change-lint --format json`。本子节只扩充 `violations[].code` 闭合枚举，不改 §3.15 的信封、字段（violation 仍为 `code` / `path` / `message` / `fix_hint`）、排序与 exit code 三分流；新增码不带 `flow_reason`。采用 ADDED 子节而非 MODIFIED 既有枚举表，理由同「change-lint 企业知识检查（L10，S45 enterprise-knowledge-base）」。规则权威：功能规格 §2.129。

### 新增 violation code（进入 `ChangeLintViolationCode` 闭合枚举）

| 检查项 | code | 触发 | `path` | fix_hint 语义 |
|---|---|---|---|---|
| L4 | `delta_heading_too_deep` | 章节通道的 `.md` delta 在逐目标前态未冻结且可读、`RENAMED` 形态合法时，按重定位规则合成后有正文标题超过 H6（`ADDED` 与 `MODIFIED` 段均适用；每份 delta 至多一条，指向合成时第一个越界的段） | delta 路径；`message` 含段的 op、锚、越界标题文本、原级别与重定位后的级别 | 说明重定位规则与层级跨度上限（顶层 `ADDED` 段正文标题最多相差 3 级）；保留最浅标题只上提过深小节，或改为加粗段落标题；段标题为 H6 时正文标题改为普通段落或加粗文字；新建整篇文档可改用 Markdown 整文件封装 |

- **取代崩溃**：此前同一输入使 `change-lint` 以未捕获异常退出（exit 1、无信封）；现在以 exit 2 输出 success envelope，其余检查照常给出结论。
- **不双报**：同一份 delta 报出本码时，不再报 `delta_section_anchor_unresolvable`（ADDED 锚合成后唯一性），§2.85 的 test 目标后态不纳入集合。
- **消费点同判据**：`openlogos merge` 写入前执行的 change-lint 准入调用同一判据，本码出现即按既有路径拒绝合并（exit 1，`--format json` 时 stderr 错误信封码 `MERGE_ADMISSION_REJECTED`），不写合并目标与 `SPEC_MERGED`。
- **排序**：沿用 §3.15 的 path 字典序 → 源位置出现序 → code → message 全序。
- **零漂移**：没有越界 delta 的提案，同一输入、同一项目状态下 `change-lint --format json` 信封的 `command` 与 `data` 与本子节引入前一致；跨版本比较整个信封时，顶层 `version`（取自包清单，随升版变化）与 `timestamp` 一并归一化后比较。发布身份由安装态 smoke 的版本断言单独核对（delta-r1 F4）。

## 外部环境定义（external-env-definition）

> 归属「`openlogos env list|show|check --format json`（environment-registry）」与 `openlogos deploy` / `deploy-done` / `status` 的既有 JSON 合同。本节只在设置了 `OPENLOGOS_EXTERNAL_ENVIRONMENTS` 时新增字段与错误码；未设置时各命令的 JSON 除 `timestamp` 与信封 `version` 外与引入前逐字一致。规则权威：`spec/environments.md` §17；功能规格 §2.130。

### env list / env show（data 新增，仅提供了外部定义时）

```jsonc
{
  "registry_path": "logos/environments.yaml",
  "registry_present": true,            // 含义不变：仓库登记表文件是否存在
  "external": {                        // 新增：外部定义
    "path": "/abs/path/external-environments.json",
    "sha256": "<64 位小写十六进制>",   // 文件字节的 SHA-256
    "source": "runlogos-team"          // 文件中的来源说明
  },
  "environments": [
    { "id": "staging", "name": "预发环境", "tier": "staging", "aliases": ["预发"],
      "source": "merged",              // 新增："repo" | "external" | "merged"
      "target_sha256": "<64 位>",       // 新增：仅 external / merged，目标指纹（§17.5）
      "current_ref": "…", "last_deploy": { /* DeployRecord */ }, "last_smoke": { /* SmokeRecord */ } }
  ]
}
```

- `env show` 的 `environment` 对象同样新增 `source` 与（external / merged 时）`target_sha256`，data 顶层新增 `external`；来源为 merged 时 `environment.deploy` 为仓库条目的部署配置，来源为 external 时不出现 `deploy`。
- 仓库登记表不存在而提供了外部定义时：`env list` 的 `registry_present` 为 false，`environments` 为外部定义的环境；`env show` / `env check` 不报 `ENV_REGISTRY_NOT_FOUND`。
- `current_ref` 与 `last_deploy` 按 §17.8 只取相容记录；`env show` 的历史（`history`）展示全部记录。

### DeployRecord 新增字段（可选）

| 字段 | 类型 | 出现条件 |
|---|---|---|
| `environment_source` | `"external"` | 该次部署的目标环境来自外部定义（首次受理时确定，§17.7） |
| `external_sha256` | string | 同上 |
| `external_target_sha256` | string | 同上 |

来源为仓库时三个字段都不出现。`deploy --format json` 的成功输出与 `deploy-done --format json` 的部署记录投影同样携带这三个字段。

### env check

- 外部定义可加载但非法、或与仓库合并冲突时，数据信封的 `data.errors[]` 逐条报 `ENV_FIELD_INVALID` / `ENV_DUPLICATE_ID_OR_ALIAS`，每项新增 `"source": "repo" | "external"`（合并冲突记 `external`），退出码 1。
- 提供了外部定义时，`data.errors[]` 中来自仓库登记表的项同样带 `"source": "repo"`；未提供外部定义时各项不带 `source`，与引入前逐字一致。
- `secrets` 存在性检查对 external / merged 环境按外部定义的密钥名执行。

### 错误码

| code | 位置 | 退出码 | 含义 |
|---|---|---|---|
| `ENV_EXTERNAL_INVALID` | 命令级错误信封 `error.code`（`env list`、`env show`、`env check`、`deploy`、`deploy-done`、`smoke`、`approve`、`accept`） | 1 | 外部定义无法加载：变量值不是绝对路径、文件不存在或不可读、不是合法 JSON、顶层不是对象、`schema` 不符、`environments` 不是数组；message 含变量名与路径 |
| `ENV_REGISTRY_INVALID`（既有） | 命令级错误信封 `error.code`（`env check` 以外的上述命令） | 1 | 外部定义可加载但字段非法或合并冲突时沿用；message 标明问题来自外部定义 |

### status

- 外部定义无法加载时：`environments` 为空数组，`environment_registry_error` 为 `{ "code": "ENV_EXTERNAL_INVALID", "message": "…" }`；可加载但非法时 `code` 为 `ENV_REGISTRY_INVALID`。退出码不因此改变。
- 提供了合法外部定义时，`environments[]` 各项新增 `source`（与 `env list` 同义）。

## `openlogos branch integrate --format json`（branch-integrate）

> 来源变更：branch-integrate（Team openlogos #34 第 2 项；决策 C02～C08）。行为与判据的权威定义见 `spec/branch-sync.md` §12；本节只定义 JSON 形态。信封沿用 §1.2，`command` 为 `"branch integrate"`；错误沿用 §6 通用错误 envelope。本节不改「`openlogos branch sync|status --format json`」一节的任何字段。

### branch integrate 用法

```bash
openlogos branch integrate <ref> [--expect-proposal <slug>]... [--abort-on-conflict] --format json
```

缺少 `<ref>`、`--expect-proposal` 的值非法时，打印用法到 stderr，退出码 1，不输出 JSON 信封（与 `branch` 缺少子命令时相同）。

### branch integrate 输出（stdout，退出码 0 或 2）

结果为 `integrated`、`up-to-date` 时退出码 0。结果为 `conflicts` 时仍是 stdout 上的 success envelope，退出码 2：命令本身执行成功，只是还有冲突，调用方需要读取 `data` 决定保留现场、放弃还是退回。

```jsonc
{
  "command": "branch integrate",
  "version": "<cli-version>",
  "timestamp": "<ISO-8601>",
  "data": {
    "result": "conflicts",                 // "integrated" | "up-to-date" | "conflicts"
    "aborted": true,                       // 仅 result=conflicts 且带 --abort-on-conflict 时为 true；其余为 false
    "source": {
      "ref": "proposal/add-export",        // <ref> 参数原文
      "commit": "<40 位 commit>"
    },
    "target": {
      "branch": "release/1.3.0",           // HEAD 分离时为 null
      "head_before": "<40 位 commit>"
    },
    "merge_base": "<40 位 commit>",
    "commit": null,                        // integrated：合入后的新 HEAD（纯快进时等于 source.commit，否则为合并提交）；up-to-date 与 conflicts：null
    "fast_forward": false,
    "expected_proposals": ["add-export", "add-export-fix"],   // --expect-proposal 去重后按升序；未给出时为 []
    "introduced_proposals": ["add-export-fix"],               // 引入的已归档提案名，按升序；up-to-date 时为 []
    "kept": [                              // 清单内两边都改且不同的路径（§12.4 第三种情形），按 path 升序
      { "path": "logos/resources/verify/acceptance-report.md", "action": "kept-target" },
      { "path": "logos/resources/verify/test-results.jsonl", "action": "kept-target" }
    ],
    "registry": {                          // 形态与 branch sync 的 data.registry 相同
      "path": "logos/logos-project.yaml",
      "status": "merged",
      "reason": null,
      "counters": [
        { "name": "scenario_counter", "base": 46, "ours": 47, "theirs": 47, "merged": 47, "both_advanced": true }
      ],
      "index_backfilled": 0,
      "conflicts": []
    },
    "conflicts": [                         // 剩余冲突；每项的形态、类别与原因同 branch sync 的 remaining_conflicts[]；按 path 升序
      { "path": "spec/branch-sync.md", "category": "other", "reason": "git-conflict" }
    ],
    "markers_cleared": [],                 // 形态同 branch sync 的 invalidated_markers；aborted=true 与 up-to-date 时恒为 []
    "diagnostics": [
      { "code": "counter_both_advanced", "message": "…", "counter": "scenario_counter" }
    ]
  }
}
```

字段说明：

- `kept[].action`：`kept-target` 表示取目标分支的内容；`deleted` 表示目标分支没有该路径、已删除。只有一边改动的清单路径按 git 的正常结果处理，不出现在 `kept` 中。
- `aborted=true` 时，工作区、索引与分支指向已回到 `target.head_before`。`kept`、`registry` 描述中止前的处置，仅供诊断，不代表仓库现状。`conflicts` 是中止前收集到的剩余冲突。
- `result` 与其他字段的关系：
  - `result=conflicts` ⟺ `conflicts` 非空；
  - `up-to-date` 时 `kept`、`introduced_proposals`、`markers_cleared`、`conflicts` 均为 `[]`，`commit` 为 `null`，`registry.status` 为 `not-needed`，`fast_forward` 为 `false`；
  - `integrated` 时 `commit` 等于命令结束时的 HEAD，工作区干净；其余结果 `commit` 为 `null`。
- `diagnostics[].code` 目前只有 `counter_both_advanced`。消费方遇到未知 code 应忽略该条。

消费方约定：
- 字段名按提案决策 C08：合入后的提交取 `data.commit`，剩余冲突取 `data.conflicts[]`（delta-r1 F4）。实现可复用 `branch sync` 的内部结果，但输出时映射为本节字段名；`branch sync` 的 `head_after`、`remaining_conflicts` 不变。
- 是否还有冲突以 `result` 与 `conflicts` 为准，不以 git 索引为准。
- 执行机据 `result` 决定继续下一个提案（`integrated`、`up-to-date`）或把当前提案退回（`conflicts`）。
- 执行机据 `introduced_proposals` 核对本次带进来的提案。

### branch integrate 失败输出（stderr，退出码 1）

通用错误 envelope。沿用 `branch sync` 的错误码，含义相同，只是「主分支」换为「来源分支」：`PROJECT_NOT_INITIALIZED`、`BRANCH_NOT_GIT_REPO`、`BRANCH_BASE_UNRESOLVED`、`BRANCH_NO_MERGE_BASE`、`BRANCH_OPERATION_IN_PROGRESS`、`BRANCH_WORKTREE_DIRTY`、`BRANCH_SYNC_CONFIG_INVALID`、`baseline_commit_in_progress`、`BRANCH_UNTRACKED_COLLISION`、`BRANCH_SYNC_MERGE_FAILED`、`BRANCH_SYNC_FAILED`。另有：

| 错误码 | 说明 |
|---|---|
| `BRANCH_SOURCE_NOT_INTEGRABLE` | 来源检查不通过（`spec/branch-sync.md` §12.3），合并未发起，零改动。`error.details` = `{ "reason": "<原因>", ... }`，`reason` 及其附带字段见下表 |

| `reason` | 附带字段 |
|---|---|
| `active-proposal` | `proposals`：来源中未归档提案目录名，升序 |
| `no-archived-proposal` | 无 |
| `unexpected-proposal` | `proposals`：名单外的引入提案名，升序 |
| `missing-expected-proposal` | `proposals`：缺少的预期提案名，升序 |
| `unverified-tail` | `archive_point`：归档点提交（40 位）；`paths`：归档点之后有差异的路径，升序 |

`BRANCH_SYNC_FAILED` 的 `details.step` 在 `branch sync` 的取值之外增加 `abort`：带 `--abort-on-conflict` 中止合并失败，此时 `restored` 为 `false`。

以上错误中，除 `BRANCH_SYNC_FAILED` 外都发生在发起合并之前：工作区、索引、分支指向与提案标记均与执行前一致。

`BRANCH_SYNC_FAILED` 的 `details.restored` 只描述 git 状态（delta-r1 F3，`spec/branch-sync.md` §12.6）：
- `true`：HEAD 与分支指向、索引、全部被跟踪的文件已回到执行前，没有进行中的合并；
- 未被 git 跟踪的标记若在失败前已按 §12.7 清除，不随恢复回来；
- `false`：中止合并也失败，仓库可能仍处于合并进行中。

文本模式：成功时逐行打印结果、来源与目标、共同起点、引入的提案、被处置的文件、登记表状态、剩余冲突与被清除的标记；`aborted` 时说明已回到合入前。错误打印 `Error: [<code>] <message>`。

## status 的 Antigravity CLI 与 Pi 会话诊断（S11、S16）

### 出现条件

在 `openlogos status --format json` 的正常响应中，若工具集合展开后含 antigravity 或 pi，在 data 增加可选对象 host_guards。仅输出所选新宿主，键是 antigravity 或 pi，每端一次。未配置时省略整个对象。已有命令名、通用字段、退出状态、错误和恢复分支不变。宿主读取故障不能污染 JSON 或改变其他端结论。

调用方启动宿主前为该次启动生成 32 位小写十六进制随机值，通过 OPENLOGOS_GUARD_RUN_ID 同时传给该宿主进程和为其发起的 status 查询。每次启动独立取值，不能跨进程沿用。多宿主分别发起查询，仅消费与其进程对应的键。无标识或格式不正确时仍可查安装，运行证据不可关联。不得将此值写入仓库配置、日志或响应，不能把它用作授权。

### 字段及判定

| 每个宿主的字段 | 类型 | 取值 |
|---|---|---|
| installation | 字符串 | current 表示静态检查通过，missing 表示缺失，disabled 表示明确禁用，drift 表示内容或注册漂移，invalid 表示配置或读取错误 |
| session | 字符串 | unknown 无可用关联，loaded 已观察到本次加载，checked 有有效的写前判定，expired 证据超时，error 运行故障或记录损坏 |
| reason | 字符串 | 下表第一个匹配分支的稳定原因码 |
| unattended_ready | 布尔 | 仅当 reason 为 ready 且 installation 为 current、session 为 checked 时为真 |

所有字段必有，枚举区分大小写。主机未履行确认前置时只用稳定原因码，不拼入错误原文。

| 优先顺序 | 条件 | session | reason |
|---|---|---|---|
| 1 | 安装异常，多个问题按 invalid、missing、disabled、drift 的顺序取首个 | unknown | install_invalid、asset_missing、host_disabled、asset_drift 之一 |
| 2 | 未给出合法启动标识或没有对应记录 | unknown | not_observed |
| 3 | 记录损坏、时间超前或不可安全读取 | error | evidence_invalid |
| 4 | 项目、启动、宿主、会话、代次、版本或摘要不符，或存在歧义 | unknown | session_mismatch |
| 5 | 入口报告执行错误 | error | guard_error |
| 6 | 会话已关闭或未启动 | unknown | not_observed |
| 7 | 只有本次启动记录 | loaded | awaiting_check |
| 8 | 上次工具检查距今至少 60 秒 | expired | evidence_expired |
| 9 | 未命中实测白名单（版本缺失、模式为 unknown 或无该版本及模式的真机记录） | checked | capability_unverified |
| 10 | 命中实测白名单，但记录表明无法保证异常拒绝或最终输入核对（failClosed 或 finalInput 为 false） | checked | partial_guard |
| 11 | 命中实测白名单且 failClosed 与 finalInput 均为 true | checked | ready |

实测白名单由 CLI 静态维护（支持与记录中的明文版本或 SHA-256 版本摘要比对），不再对 `antigravity` 的 `project-hook` 模式做硬编码拦截。当前登记的真机实测条目：`antigravity@1.6.1`（`project-hook`）与 `pi@1.10.0`（`tui`、`rpc`、`print`、`json`）。文本模式输出明确区分「故障阻断」「运行观测中」与「已就绪」。

### 响应片段及消费

```json
{
  "host_guards": {
    "antigravity": {"installation":"current","session":"checked","reason":"partial_guard","unattended_ready":false},
    "pi": {"installation":"current","session":"unknown","reason":"not_observed","unattended_ready":false}
  }
}
```

每次派活前重新查询。消费方对非成功响应、陈旧快照、缺键、类型或枚举不符、相互矛盾的组合一律拒绝无人值守。不能退回读取文件、匹配终端文案或用另一端的结论。ready 仅表达守卫前置成立，账号、宿主就绪、项目授信和工具权限由调用方另外确认。
