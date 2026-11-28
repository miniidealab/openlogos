#!/usr/bin/env node
/**
 * 验收环境检查 `pytest-available`（select-eligible-test-files；提案「验收标准」的 check:pytest-available，
 * spec/test-results.md「写入责任」）。
 *
 * ST-S13-61 要真实执行 pytest 的收集与 reporter 钩子。这里在 verify 执行任何用例之前确认 pytest 可用：
 * 依次尝试 `python3`、`python`，执行 `<解释器> -m pytest --version`，有一个退出码为 0 即通过。
 * 只读：不创建、不修改任何文件。场景测试用同一个 `findPytestInterpreter` 定位解释器，判定同源。
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const PYTHON_CANDIDATES = ['python3', 'python'];

/** 返回第一个能执行 `-m pytest --version` 的解释器命令名；都不行时返回 null。 */
export function findPytestInterpreter() {
  for (const python of PYTHON_CANDIDATES) {
    const result = spawnSync(python, ['-m', 'pytest', '--version'], {
      stdio: 'ignore',
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
    });
    if (!result.error && result.status === 0) return python;
  }
  return null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exit(findPytestInterpreter() === null ? 1 : 0);
}
