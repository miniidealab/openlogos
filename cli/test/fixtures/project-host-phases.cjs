// 临时样本仅在判定子进程内提供阶段文件的只读视图，不在磁盘生成审批或合并记录。
const fs = require('node:fs');
const path = require('node:path');
const base = process.env.TEST_PROJECT_HOST_ROOT;
if (base && process.argv[1] === path.join(base, '.agents/openlogos/guard.cjs')) {
  const view = JSON.parse(process.env.TEST_PROJECT_HOST_VIEW);
  const lstat = fs.lstatSync;
  const read = fs.readFileSync;
  const key = p => typeof p === 'string' ? path.relative(base, p).split(path.sep).join('/') : '';
  // 提案文件也可能是本次写入目标，需提供完整的普通文件属性（目录、链接与硬链接数）。
  const fileStat = lstat(path.join(base, 'logos/logos.config.json'));
  fs.lstatSync = (p, ...args) => Object.hasOwn(view, key(p)) ? fileStat : lstat(p, ...args);
  fs.readFileSync = (p, ...args) => Object.hasOwn(view, key(p)) ? view[key(p)] : read(p, ...args);
}
