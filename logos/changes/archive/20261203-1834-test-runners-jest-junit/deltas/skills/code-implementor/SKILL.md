## MODIFIED — Step 4: 生成测试代码 > OpenLogos Reporter 嵌入（强制前置）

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

Java（JUnit）项目不在测试方法里调用 reporter：按 `logos/spec/test-results.md`「按清单选文件的测试入口：jest 与 JUnit」放入「Java 结果监听器」并经 ServiceLoader 注册，它自动上报每条测试方法的结果；测试方法本名以下划线形态的编号开头（`void UT_S01_01_detectProjectName()`）。

**第四步：生成按清单选文件的测试入口**

分层验收与切片 checkpoint 会把本次要执行的用例清单经 `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` 交给测试命令。测试入口不按清单收窄时，门禁结论仍然正确，但每次都执行全量。创建 reporter 的同一批里生成测试入口：

1. 按 `logos/spec/test-results.md`「按清单选文件的测试入口」与「按清单选文件的测试入口：jest 与 JUnit」的模板创建入口脚本（vitest、jest、Maven、Gradle 用对应的 Node 入口，如 `scripts/run-tests.mjs`；pytest 用 Python 入口，如 `scripts/run_tests.py`）。只改模板开头的常量：原测试命令、`INCLUDE`、`EXCLUDE`、结果文件路径。
   - vitest 项目：加入模板的「vitest 配置函数」与「vitest runner」两个文件，按「vitest 配置的接法」改 `vitest.config.ts`——项目的 `include`、`exclude`、`includeSource`、`dir`、`typecheck` 都经配置函数给出，并登记 runner。vitest 的位置参数是子串过滤、`-t` 作用在含分组名的完整名称上，都不能用来收窄；没有这一步，选中的文件与用例筛选都不生效。
   - pytest 项目：把「pytest 收集阶段筛选」的代码加进放 reporter 的 `conftest.py`。
   - jest 项目：加入模板的「jest 测试环境」文件，并把 jest 配置的 `testEnvironment` 指向它（项目原来的测试环境写进模板的 `BASE_ENVIRONMENT`）；测试文件头部的 `@jest-environment` 声明逐个处理——与 `BASE_ENVIRONMENT` 相同的删除，需要不同环境的另复制一份模板并改为指向它，否则这些文件收窄时不筛选；原测试命令里不带测试路径与 `-t`。reporter 用 TypeScript 模板。
   - Maven / Gradle 的 Java 项目：放入「Java 结果监听器」「Java 发现后过滤器」「Java 清单解析」三个类与两个 ServiceLoader 注册文件；按「JUnit 的接法」补齐测试依赖——`junit-platform-launcher` 在测试编译期可见（Maven `test` scope、Gradle `testImplementation`），JUnit 4 项目加 `junit-vintage-engine`，Gradle 测试任务使用 `useJUnitPlatform()`。入口的原测试命令不带 `-Dtest` / `--tests`；Gradle 必须带 `--rerun`。
   - 第一步创建的 reporter 用规范当前的模板：经入口启动时只追加、不清空结果文件（结果文件由入口在每次框架运行之前清空一次）；Python reporter 从测试函数本名提取编号。
2. 把 `logos/logos.config.json` 中 verify 的测试命令（`pre_run_command`，或已配置的 `regression_command` / `incremental_command`、`verify.modules.<id>` 命令组）指向入口，例如 `"pre_run_command": "node scripts/run-tests.mjs"`。
3. 遵守模板的规则，不要改写成别的形式：
   - 入口只读取 `openlogos select-tests --format json` 的结果，按完整路径把文件交给测试框架（vitest 经环境变量与配置函数，pytest 用位置参数，jest 用 `--runTestsByPath` 加真实路径）；Java 入口不把文件或类交给构建工具，只经环境变量启用过滤器。不要用 `$(openlogos select-tests …)` 把文本输出接到命令行上，也不要把路径当作 vitest 的位置参数。
   - 清单是空数组时表示本轮执行零条：入口在调用选文件命令之前就处理它——不启动测试框架，并把结果文件清空为零行。不要把它当作没有清单，也不要让它依赖命令是否可用。
   - 选中文件里清单外的用例在运行之前筛掉，依据是叶用例自己的编号（vitest 用模板的 runner，pytest 在收集阶段取消选择，jest 用模板的测试环境，Java 用发现后过滤器）；不要改用 vitest 或 jest 的 `-t`。
   - **reporter 不按清单丢弃结果**：已执行的用例上报什么就写什么。在 reporter 里按清单过滤会让 verify 收不到未知编号与人工用例编号。
   - 命令不可用、不收窄时执行原测试命令。
4. 用例名（pytest 为函数名，Java 为测试方法名）必须以自己的用例编号开头（`it('UT-S01-01: …')`、`def test_UT_S01_01_…`、`void UT_S01_01_…()`），否则收窄时该用例不会被启动。分组名、类名可以带编号，但不能代替用例名里的编号：判断只看叶用例自己的名称。
5. 项目已有自己的按清单选文件实现时，保留它，不用模板覆盖。模板覆盖 vitest、pytest、jest 与 JUnit（Maven / Gradle，JUnit 4 经 Vintage 引擎）：Go、TestNG、Kotlin 等其他技术栈，使用 vitest workspace / `projects`、jest `projects` 或已有自定义 runner 的项目，以及不接 JUnit Platform 的原生 JUnit 4 项目，不生成入口，测试命令保持原样。
