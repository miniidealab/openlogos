## ADDED — 生成指令「外部环境定义」硬红线测试用例（external-env-definition）

> 覆盖 `spec/agents-md.md`「两档授权语义的『外部环境定义』硬红线条目（external-env-definition）」、场景 `core-S08-sync-ai-tools.md`「生成指令中的外部环境定义硬红线（external-env-definition）」（Step 1～5、EX-52.1、EX-52.2）与功能规格 §2.130.3；需求 AC-ENV-EXT-09。全部用例在 `mktemp -d` 一次性项目中执行 `openlogos init` / `sync`，测试代码写入 OpenLogos reporter，`scenario_id="S08"`。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| UT-S08-111 | zh 生成指令含新硬红线 | launched 项目，`locale: "zh"` | `openlogos init` 后读取 AGENTS.md 与 CLAUDE.md | 托管段硬红线列表逐字含 `spec/agents-md.md` 规定的 zh 条目，位于「等待人工验收」条目之后、为列表最后一条；既有四条硬红线原样保留 |
| UT-S08-112 | en 生成指令含新硬红线 | 同上，`locale: "en"` | 同上 | 逐字含 en 条目，位于「awaiting manual acceptance」条目之后、为列表最后一条 |
| UT-S08-113 | `initial` 生命周期不生成 | `lifecycle: initial` 项目；另一臂为 `mixed` 视图 | `openlogos sync` | `initial` 不出现该条目（两档授权段整段不生成）；`mixed` 视图与其他硬红线一起生成 |
| UT-S08-114 | 旧托管段升级与重复 sync 零变化 | 以不含本条的旧托管段（取既有基准文本）初始化的项目，托管段外有用户内容 | 执行 `openlogos sync`，再执行两次 `sync` | 第一次只在硬红线列表末尾多出本条，托管段其余文字与托管段外内容字节不变；之后两次 AGENTS.md / CLAUDE.md 字节不变 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| Step 1～5 | UT-S08-111、UT-S08-112 |
| EX-52.1 | UT-S08-113 |
| EX-52.2 | UT-S08-114 |

### 自动化与证据要求

- 逐字比对以 `spec/agents-md.md` 中的文案为基准；全部用例自动执行、不限平台，写 OpenLogos reporter，测试名含对应 ID。
- 既有断言生成指令全文的基准（如 `cli/test/fixtures/s09-module-instructions-baseline.json`）同步更新为含本条的新文本，基准只允许多出本条。
