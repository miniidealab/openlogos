## MODIFIED — OpenLogos Reporter 嵌入（强制前置）

> ⚠️ **Reporter 是第零步，不是最后一步。** 在写任何测试用例代码之前，必须先创建共享 reporter 工具文件。没有 reporter，`openlogos verify` 无法读取结果，Gate 3.5 永远无法通过。

**第一步：创建共享 reporter 文件**

在测试目录下创建共享 reporter 工具文件（根据 `tech_stack` 选择语言），所有测试文件统一从这里 import，不要在每个测试文件里重复内联：

```
<sourceRoots.test>/
└── helpers/
    └── reporter.ts   ← 先建这个，再写测试用例
```

reporter 模板见 `logos/spec/test-results.md`。核心要求：

- 输出路径：`logos/resources/verify/test-results.jsonl`
- 格式：JSONL（每行一个 JSON 对象）
- 每个用例输出：`{ "id": "UT-S01-01", "status": "pass"|"fail"|"skip", ... }`
- 首次运行 truncate 文件，后续 append
- 写入前确保 `logos/resources/verify/` 目录存在

**第二步：在每个测试文件顶部 import reporter**

```typescript
import { reportResult } from './helpers/reporter';
```

**第三步：每个测试用例用 try/catch 包裹并调用 reportResult**

```typescript
it('UT-S01-01: ...', () => {
  const start = Date.now();
  try {
    // 测试逻辑
    reportResult('UT-S01-01', 'pass', undefined, Date.now() - start);
  } catch (e) {
    reportResult('UT-S01-01', 'fail', String(e), Date.now() - start);
    throw e;
  }
});
```

Playwright E2E 测试使用 `test.afterEach` + fixture 捕获结果，参见 `logos/spec/test-results.md` 中的 Playwright 模板。

**第四步：生成按清单选文件的测试入口**

分层验收与切片 checkpoint 会把本次要执行的用例清单经 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 交给测试命令。测试入口不按清单收窄时，门禁结论仍然正确，但每次都执行全量。创建 reporter 的同一批里生成测试入口：

1. 按 `logos/spec/test-results.md`「按清单选文件的测试入口」的模板创建入口脚本（vitest 用 Node 入口，如 `scripts/run-tests.mjs`；pytest 用 Python 入口，如 `scripts/run_tests.py`）。只改模板开头的常量：原测试命令、`INCLUDE`、`EXCLUDE`、结果文件路径。
   - vitest 项目：加入模板的「vitest 配置函数」与「vitest runner」两个文件，按「vitest 配置的接法」改 `vitest.config.ts`——项目的 `include`、`exclude`、`includeSource`、`dir`、`typecheck` 都经配置函数给出，并登记 runner。vitest 的位置参数是子串过滤、`-t` 作用在含分组名的完整名称上，都不能用来收窄；没有这一步，选中的文件与用例筛选都不生效。
   - pytest 项目：把「pytest 收集阶段筛选」的代码加进放 reporter 的 `conftest.py`。
   - 第一步创建的 reporter 用规范当前的模板：经入口启动时只追加、不清空结果文件（结果文件由入口在每次框架运行之前清空一次）；Python reporter 从测试函数本名提取编号。
2. 把 `logos/logos.config.json` 中 verify 的测试命令（`pre_run_command`，或已配置的 `regression_command` / `incremental_command`、`verify.modules.<id>` 命令组）指向入口，例如 `"pre_run_command": "node scripts/run-tests.mjs"`。
3. 遵守模板的规则，不要改写成别的形式：
   - 入口只读取 `openlogos select-tests --format json` 的结果，按完整路径把文件交给测试框架（vitest 经环境变量与配置函数，pytest 用位置参数）；不要用 `$(openlogos select-tests …)` 把文本输出接到命令行上，也不要把路径当作 vitest 的位置参数。
   - 清单是空数组时表示本轮执行零条：入口在调用选文件命令之前就处理它——不启动测试框架，并把结果文件清空为零行。不要把它当作没有清单，也不要让它依赖命令是否可用。
   - 选中文件里清单外的用例在运行之前筛掉，依据是叶用例自己的编号（vitest 用模板的 runner，pytest 在收集阶段取消选择）；不要改用 vitest 的 `-t`。
   - **reporter 不按清单丢弃结果**：已执行的用例上报什么就写什么。在 reporter 里按清单过滤会让 verify 收不到未知编号与人工用例编号。
   - 命令不可用、不收窄时执行原测试命令。
4. 用例名（pytest 为函数名）必须以自己的用例编号开头（`it('UT-S01-01: …')`、`def test_UT_S01_01_…`），否则收窄时该用例不会被启动。分组名可以带编号，但不能代替用例名里的编号：判断只看叶用例自己的名称。
5. 项目已有自己的按清单选文件实现时，保留它，不用模板覆盖。模板只覆盖 vitest 与 pytest：jest、Go 等其他技术栈，以及使用 vitest workspace / `projects` 或已有自定义 runner 的项目，不生成入口，测试命令保持原样。

## MODIFIED — Step 5: 自检

每批代码完成后，执行以下自检（相当于 code-reviewer 的前置轻量版本）：

- [ ] API 路由路径和 HTTP 方法与 YAML 一致
- [ ] HTTP 状态码（正常 + 异常）与 YAML 一致
- [ ] 错误响应格式遵循 `{ code, message }` 规范
- [ ] DB 操作的表名、列名与 DDL 一致
- [ ] 多表写操作已使用事务
- [ ] 批前声明的所有 UT/ST ID 在测试代码中都存在
- [ ] **共享 reporter 文件已创建**（`<test>/helpers/reporter.ts` 或等效路径）
- [ ] **每个测试文件都已 import reporter**，无遗漏
- [ ] **每个测试用例都有 try/catch + reportResult 调用**，无遗漏
- [ ] 运行测试后 `logos/resources/verify/test-results.jsonl` 已生成且非空
- [ ] **按清单选文件的测试入口已创建**（模板覆盖的技术栈），verify 的测试命令已指向它；没有设置清单时执行入口，结果与原测试命令相同
- [ ] 设置 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 为本批某一个用例编号后执行入口：只有该用例有结果；设置为 `[]` 后执行入口：测试框架没有启动，结果文件为零行
- [ ] reporter 中没有按清单过滤结果的代码
- [ ] vitest 项目：`vitest.config.ts` 已经配置函数给出 `include` / `exclude` / `includeSource` / `dir` / `typecheck` 并登记 runner；有两个以上测试文件时，经入口执行后每个文件的结果都在结果文件中
- [ ] 若本批新增或修改 `SMOKE-*`：smoke runner / reporter / dispatcher 已实现，`smoke-results.jsonl` 覆盖新增 ID，且 smoke 覆盖预检无 `smoke_runner_missing` / `smoke_reporter_missing` / `smoke_cases_uncovered`
- [ ] 无硬编码敏感信息（密码、密钥、测试数据）

如果发现不一致，**立即修正后再交付**，不要等到 code-reviewer 阶段。
