## MODIFIED — Step 4: Generate Test Code > OpenLogos Reporter Embedding

Every test file must embed the OpenLogos reporter, implemented per the template in `logos/spec/test-results.md`:

- Output path: `logos/resources/verify/test-results.jsonl`
- Format: JSONL (one JSON object per line)
- Each case outputs: `{ "id": "UT-S01-01", "status": "pass"|"fail"|"skip", ... }`
- First run truncates the file, subsequent writes append
- Ensure `logos/resources/verify/` directory exists before writing

Select the reporter template for the appropriate language (TypeScript/Python/Go, etc.) based on `tech_stack` (templates in `logos/spec/test-results.md`).

Java (JUnit) projects do not call a reporter inside test methods: add the "Java 结果监听器" (JUnit Platform result listener) from `logos/spec/test-results.md` ("按清单选文件的测试入口：jest 与 JUnit") and register it through ServiceLoader; it reports every test method automatically. Start each test method's own name with its case ID in underscore form (`void UT_S01_01_detectProjectName()`).

## MODIFIED — Step 4: Generate Test Code > Test Entry That Selects Files From the Case List

Layered verification and slice checkpoints hand the cases to run to the test command through `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`. A test entry that ignores the list still yields a correct gate result, but it runs the full suite every time. Generate the entry in the same batch as the shared reporter:

1. Create the entry script from the templates in `logos/spec/test-results.md` ("按清单选文件的测试入口" and "按清单选文件的测试入口：jest 与 JUnit"): the matching Node entry for vitest, jest, Maven or Gradle (for example `scripts/run-tests.mjs`), a Python entry for pytest (for example `scripts/run_tests.py`). Change only the constants at the top: the original test command, `INCLUDE`, `EXCLUDE` and the result file path.
   - vitest projects: add the two template files (the vitest config function and the vitest runner) and wire `vitest.config.ts` as the template shows — give the project's `include`, `exclude`, `includeSource`, `dir` and `typecheck` through the config function and register the runner. vitest's positional arguments are substring filters and `-t` matches the full name including suite names, so neither can be used to narrow.
   - pytest projects: add the collection-time filter from the template to the `conftest.py` that holds the reporter.
   - jest projects: add the template's jest test environment file and point the jest config's `testEnvironment` at it (put the project's previous test environment into the template's `BASE_ENVIRONMENT`); handle every `@jest-environment` docblock in test files — delete the ones equal to `BASE_ENVIRONMENT`, and for files that need another environment copy the template with that `BASE_ENVIRONMENT` and point the docblock at the copy; otherwise those files are not filtered when narrowed. The original test command carries no test paths and no `-t`. Use the TypeScript reporter template.
   - Maven / Gradle Java projects: add the three classes (result listener, post-discovery filter, JSON list parser) and the two ServiceLoader registration files; complete the test dependencies as "JUnit 的接法" says — `junit-platform-launcher` visible at test compile time (Maven `test` scope, Gradle `testImplementation`), `junit-vintage-engine` for JUnit 4 projects, and `useJUnitPlatform()` on the Gradle test task. The entry's original command carries no `-Dtest` / `--tests`; for Gradle it must include `--rerun`.
   - Use the current reporter templates: when started through the entry, the reporter only appends (the entry clears the result file once before each framework run), and the Python reporter takes the case ID from the test function's own name.
2. Point the verify test command in `logos/logos.config.json` (`pre_run_command`, or the configured `regression_command` / `incremental_command` / `verify.modules.<id>` command groups) at the entry, for example `"pre_run_command": "node scripts/run-tests.mjs"`.
3. Keep the rules of the template; do not rewrite it into another form:
   - The entry reads only the result of `openlogos select-tests --format json` and hands the files to the framework by exact path (vitest through the environment variable and the config function, pytest as positional arguments, jest through `--runTestsByPath` with real paths). The Java entry passes no files or classes to the build tool; it only enables the filter through the environment. Do not splice the text output into a command line with `$(openlogos select-tests …)`.
   - An empty array means "run zero cases this round": the entry handles it before calling the select command — it does not start the framework and truncates the result file to zero lines. Do not treat it as "no list", and do not let it depend on whether the command is available.
   - Cases outside the list in the selected files are filtered out before the run, judged by the leaf case's own ID (the template runner for vitest, deselection at collection time for pytest, the template test environment for jest, the post-discovery filter for Java). Do not switch to vitest's or jest's `-t`.
   - **The reporter does not drop results by the list**: whatever an executed case reports is written. Filtering inside the reporter would hide unknown IDs and manual-case IDs from verify.
   - When the command is unavailable or does not narrow, run the original test command.
4. A case name (the function name for pytest, the test method name for Java) must start with its own case ID (`it('UT-S01-01: …')`, `def test_UT_S01_01_…`, `void UT_S01_01_…()`); otherwise the case is not started when narrowed. A suite or class name may carry an ID but does not replace the ID in the case name.
5. If the project already has its own implementation, keep it. The templates cover vitest, pytest, jest and JUnit (Maven / Gradle; JUnit 4 through the Vintage engine): for Go, TestNG, Kotlin and other stacks, for vitest workspace / `projects`, jest `projects` or custom-runner setups, and for native JUnit 4 projects that do not run on the JUnit Platform, do not generate an entry and leave the test command as it is.
