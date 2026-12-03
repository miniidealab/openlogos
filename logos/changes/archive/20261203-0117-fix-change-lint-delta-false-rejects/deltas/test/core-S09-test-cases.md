## ADDED — S09 页面原型文件名按已登记模块校验测试（fix-change-lint-delta-false-rejects）

> 覆盖场景 `core-S09-change-lifecycle.md`「S09 页面原型文件名按已登记模块校验（fix-change-lint-delta-false-rejects）」Step 1～9、EX-9.66～EX-9.71，功能规格 §2.119.7、§2.26.1、§2.26.2；需求 AC-LINT-DELTA-13。
>
> **夹具 `PM`**：一次性目录中的 launched GUI 项目。
> - `logos/logos-project.yaml` 登记 `core`（`product_type: desktop`）与 `mobile`（`product_type: mobile`）两个模块；
> - `logos/resources/prd/2-product-design/2-page-design/mobile-01-app-prototype.html` 已存在（旧内容）；
> - 活跃提案归属 `core`，「UI/UX 变更声明」`ui_impact: true`、`design_system_mode: fallback` 并填有原因（不需要设计系统令牌）。
>
> 判定函数用例直接调用 `isValidPrototypeBasename`；对账用例调用 `check-ui-prototype` 的库入口并读取 `code`、`errorCode` 与 `reason`；落盘用例沿用既有原型落盘用例的夹具形态（批准记录含 `pages` 与 `hashes`）。

### 单元测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| UT-S09-542 | 判定函数按模块清单判断前缀 | 无 | 以清单 `['core','mobile']` 判断 `core-01-home.html`、`mobile-01-app-prototype.html`、`tablet-01-home.html`；不传清单时判断前两个 | 有清单：前两个合法、第三个不合法；不传清单：`core-01-home.html` 合法、`mobile-01-app-prototype.html` 不合法 |
| UT-S09-543 | 模块 id 含连字符 | 无 | 清单 `['admin','admin-web']`：判断 `admin-web-01-dashboard.html`、`admin-02-users.html`、`admin-web-dashboard.html`；清单只有 `['admin']` 时判断 `admin-web-01-dashboard.html` | 前两个合法；第三个不合法（缺序号）；只有 `admin` 时 `admin-web-01-dashboard.html` 不合法（`web` 不是数字序号） |
| UT-S09-544 | 其余命名规则不变 | 清单 `['core','mobile']` | `../mobile-01-a.html`、`sub/mobile-01-a.html`、`mobile-01-a.htm`、`mobile-01-A.html`、`mobile-x-a.html`、空字符串、非字符串 | 全部不合法 |
| UT-S09-545 | 模块清单的读取与兜底 | 一次性项目四种状态：① 登记 `core`、`mobile`；② 没有 `logos/logos-project.yaml`；③ 文件无法解析；④ 文件可解析但没有登记任何模块 | 读取用于原型判定的模块清单 | ① 为 `core`、`mobile`；②③④ 为只有 `core`；以②③④得到的清单调用判定函数时，`core-04-settings.html` 合法、`mobile-01-app-prototype.html` 不合法 |
| UT-S09-546 | 原型对账受理其他模块前缀，两条规则不再互斥 | 夹具 `PM`；页面目录产出 `mobile-01-app-prototype.html`（非空） | ① 声明该文件；② 页面目录有该文件但声明清单为另一个已产出的 `core-04-settings.html`；③ 声明并产出 `tablet-01-home.html`；④ 声明 `../mobile-01-app-prototype.html` | ① `code` 为 0；② `errorCode` 为 `prototype_extra`，`data.extra` 含 `mobile-01-app-prototype.html`；③ `errorCode` 为 `prototype_basename_invalid`，`reason` 含「可用模块前缀」与 `core`、`mobile`，不含「期望 core-NN」；④ `errorCode` 为 `prototype_path_traversal` |
| UT-S09-547 | 批准记录接受其他模块前缀 | 夹具 `PM`；按 ① 的声明生成批准记录，`pages` 与 `hashes` 的键含 `mobile-01-app-prototype.html` | 运行 provenance 校验；另一臂把批准记录的键改为 `tablet-01-home.html` | 第一臂校验通过；第二臂按既有的批准记录不合法出口拒绝 |
| UT-S09-548 | 落盘入口接受其他模块前缀并更新已有文件 | 夹具 `PM`；批准记录与页面目录中的 `mobile-01-app-prototype.html` 一致 | ① 调用原型落盘入口；② 另一轮在落盘前把 `logos/logos-project.yaml` 中的 `mobile` 模块移除 | ① 成功，`logos/resources/prd/2-product-design/2-page-design/mobile-01-app-prototype.html` 的字节等于提案里的新原型；② 按既有的原型落盘失败出口拒绝，目标文件仍是旧内容，页面设计目录没有新增文件 |

### 场景测试

| ID | 测试点 | 前置条件 | 输入/操作 | 预期输出 |
|----|--------|---------|------|---------|
| ST-S09-223 | 真实 CLI：归属 core 的提案更新 mobile 模块的原型 | 夹具 `PM`，经真实 `openlogos change` 建立提案并填好；页面目录产出新的 `mobile-01-app-prototype.html` 并在声明中列出 | 依次运行 `openlogos check-ui-prototype`（或流程节点使用的等价命令）、`openlogos change-lint --format json`、批准方案、`openlogos merge` | 对账 exit 0；lint exit 0、没有 `prototype_basename_invalid` 与 `prototype_extra`；merge exit 0，目标 `mobile-01-app-prototype.html` 的字节等于新原型。对照臂：把声明与文件都改名为 `tablet-01-home.html` 后，对账与 lint 都以 `prototype_basename_invalid` 失败，merge 不落盘 |

### 覆盖度校验

| 来源 | 覆盖用例 |
|---|---|
| Step 1～5（声明、模块清单、判定） | UT-S09-542～UT-S09-545 |
| Step 6～7（对账与批准记录） | UT-S09-546、UT-S09-547 |
| Step 8～9（落盘） | UT-S09-548、ST-S09-223 |
| EX-9.66 | UT-S09-542、UT-S09-546、ST-S09-223 |
| EX-9.67 | UT-S09-545（判定函数一层的兜底）；完整命令在清单损坏时以 `module_unresolved` 退出，见 `core-S35-test-cases.md` UT-S35-243 |
| EX-9.68 | UT-S09-544、UT-S09-546 |
| EX-9.69 | UT-S09-546 |
| EX-9.70 | UT-S09-543 |
| EX-9.71 | UT-S09-548 |
| AC-LINT-DELTA-13 | UT-S09-542～UT-S09-548、ST-S09-223 |

### 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记，不限平台；写 OpenLogos reporter，测试名含对应 ID。
- 既有的原型用例（`core-NN-<slug>.html` 前缀）不修改期望：单模块项目的清单只有 `core`，结论与改动前相同。
- 场景用例在一次性目录中执行真实 CLI，不读写本仓的 `logos/` 与工作区；真实 `merge` 的子进程环境不带入测试进程的内部变量；一次性目录在用例结束时删除。
- 「字节等于」以 Buffer 逐字节比较或 SHA-256 比较；「没有新增文件」以落盘前后的目录清单比较。
