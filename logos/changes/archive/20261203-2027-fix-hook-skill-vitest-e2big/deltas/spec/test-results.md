## MODIFIED — 按清单选文件的测试入口（select-eligible-test-files） > Node 入口（vitest）

````javascript
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

// 项目配置：只改下面四个常量
const BASE_COMMAND = [process.execPath, 'node_modules/vitest/vitest.mjs', 'run']; // 原测试命令
const INCLUDE = ['*.test.ts'];
const EXCLUDE = [];
const RESULT_PATH = 'logos/resources/verify/test-results.jsonl';

const ELIGIBLE_ENV = 'OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS';
const SELECTED_ENV = 'OPENLOGOS_SELECTED_TEST_FILES';
const RESET_ENV = 'OPENLOGOS_TEST_RESULTS_RESET';
const WINDOWS = process.platform === 'win32';
const LENGTH_LIMIT = WINDOWS ? 30000 : 200000;

function resetResults() {
  mkdirSync(dirname(RESULT_PATH), { recursive: true });
  writeFileSync(RESULT_PATH, '');
}

function run(command, selectedFiles) {
  resetResults();
  const env = { ...process.env, [RESET_ENV]: '1' };
  delete env[SELECTED_ENV];
  if (selectedFiles) env[SELECTED_ENV] = JSON.stringify(selectedFiles);
  const result = spawnSync(command[0], command.slice(1), { stdio: 'inherit', env });
  if (result.error) {
    // 收窄的启动因参数或环境过大被系统拒绝（如 Linux 单个环境字符串的上限）：去掉选中文件变量，执行一次原测试命令
    if (selectedFiles && result.error.code === 'E2BIG') return run(BASE_COMMAND);
    console.error(String(result.error));
    return 1;
  }
  return result.status ?? 1;
}

// 返回值：undefined 为没有清单；数组为合法清单（可以为空）
function eligibleIds() {
  const raw = process.env[ELIGIBLE_ENV];
  if (raw === undefined) return undefined;
  try {
    const value = JSON.parse(raw);
    if (Array.isArray(value) && value.every(id => typeof id === 'string' && id !== '')) return [...new Set(value)];
  } catch {
    return undefined;
  }
  return undefined;
}

function select() {
  const args = ['select-tests', '--format', 'json'];
  for (const glob of INCLUDE) args.push('--include', glob);
  for (const glob of EXCLUDE) args.push('--exclude', glob);
  // Windows 上全局命令是 .cmd，需要经 shell 启动；这里的参数只有上面的常量，不含测试文件路径
  const result = spawnSync(WINDOWS ? 'openlogos.cmd' : 'openlogos', args, { encoding: 'utf8', shell: WINDOWS });
  if (result.error || result.status !== 0) return null;
  try {
    const data = JSON.parse(result.stdout).data;
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

function main() {
  const ids = eligibleIds();
  if (ids === undefined) return run(BASE_COMMAND);
  if (ids.length === 0) {
    resetResults();
    return 0;
  }
  const data = select();
  const files = data && data.narrowed === true && Array.isArray(data.files) ? data.files : [];
  if (files.length === 0 || !files.every(file => typeof file === 'string')) return run(BASE_COMMAND);
  // 选中的文件经环境变量交给 vitest 配置函数与 runner；清单本身已在环境中
  if (JSON.stringify(files).length > LENGTH_LIMIT) return run(BASE_COMMAND);
  return run(BASE_COMMAND, files);
}

process.exit(main());
````

- `BASE_COMMAND` 写成可以直接执行的程序加参数（如上例的 `node` 加框架入口文件）。不要写 `npx …`：Windows 上它是 `.cmd`，不经 shell 无法启动。
- `INCLUDE` / `EXCLUDE` 中的 glob 不要含空格。
- 入口的当前目录必须是 vitest 的根目录：命令输出的路径相对于当前目录。
- 入口不给 vitest 加任何参数：选中的文件与清单都经环境变量到达下面的配置函数与 runner。
- 长度上限按字符数估计，不等于各系统的真实限制（Linux 上单个环境字符串最多 128 KiB）。收窄的启动被系统以 `E2BIG` 拒绝时，入口去掉选中文件变量、执行一次原测试命令；其余启动错误以 1 退出，测试框架启动后的退出码原样返回（fix-hook-skill-vitest-e2big，与 jest、Maven / Gradle 入口相同）。
