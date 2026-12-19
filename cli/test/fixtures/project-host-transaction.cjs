'use strict';

// 仅在一次性项目的 CLI 子进程中注入一次文件系统故障，回滚使用真实实现。
const fs = require('node:fs');
const { resolve } = require('node:path');
const { syncBuiltinESMExports } = require('node:module');
const target = resolve(process.env.TEST_FAIL_HOST_PATH);
let written = false;
let fired = false;
function fault() {
  fired = true;
  throw new Error('模拟提交故障');
}
for (const operation of ['renameSync', 'linkSync']) {
  const original = fs[operation];
  fs[operation] = (from, to) => {
    const match = to === target && !fired;
    if (match && process.env.TEST_FAIL_HOST_PHASE === 'replace') fault();
    original(from, to);
    if (match) written = true;
  };
}
const read = fs.readFileSync;
fs.readFileSync = (file, ...rest) => {
  if (!fired && written && file === target && process.env.TEST_FAIL_HOST_PHASE === 'readback') fault();
  return read(file, ...rest);
};
syncBuiltinESMExports();
