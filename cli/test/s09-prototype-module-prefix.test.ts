/**
 * slice-04-prototype-module-prefix 实现验收（S09 侧；提案 fix-change-lint-delta-false-rejects）。
 *
 * 覆盖 UT-S09-542～UT-S09-548 与 ST-S09-223，对应场景 S09「页面原型文件名按已登记模块校验」
 * Step 1～9、EX-9.66～EX-9.71，功能规格 §2.119.7、§2.26.1、§2.26.2；需求 AC-LINT-DELTA-13。
 * 结果由全局 OpenLogos reporter 依 it 标题中的 ID 写入 logos/resources/verify/test-results.jsonl。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isValidPrototypeBasename, readPrototypeModuleIds } from '../src/lib/ui-first.js';
import { evaluateUiPrototype } from '../src/commands/check-ui-prototype.js';
import { classifyProvenance, commitVerifiedPrototypes, readPlanApproved } from '../src/lib/ui-provenance.js';
import { makeTempRoot } from './helpers.js';
import {
  MOBILE_PROTO, NEW_MOBILE, OLD_MOBILE, TWO_MODULES_YAML, createPm, put, sha,
} from './prototype-module-fixture.js';

const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

const CLI = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'dist', 'index.js');
const landed = (f: { resourceDir: string }, name: string) =>
  (existsSync(join(f.resourceDir, name)) ? readFileSync(join(f.resourceDir, name), 'utf8') : null);

describe('S09 页面原型文件名 — 判定函数与模块清单', () => {
  it('UT-S09-542: 判定函数按模块清单判断前缀', () => {
    const modules = ['core', 'mobile'];
    expect(isValidPrototypeBasename('core-01-home.html', modules)).toBe(true);
    expect(isValidPrototypeBasename('mobile-01-app-prototype.html', modules)).toBe(true);
    expect(isValidPrototypeBasename('tablet-01-home.html', modules)).toBe(false);
    // 不传清单：只有 core
    expect(isValidPrototypeBasename('core-01-home.html')).toBe(true);
    expect(isValidPrototypeBasename('mobile-01-app-prototype.html')).toBe(false);
  });

  it('UT-S09-543: 模块 id 含连字符', () => {
    const both = ['admin', 'admin-web'];
    expect(isValidPrototypeBasename('admin-web-01-dashboard.html', both)).toBe(true);
    expect(isValidPrototypeBasename('admin-02-users.html', both)).toBe(true);
    // 缺序号
    expect(isValidPrototypeBasename('admin-web-dashboard.html', both)).toBe(false);
    // 只登记 admin：web 不是数字序号
    expect(isValidPrototypeBasename('admin-web-01-dashboard.html', ['admin'])).toBe(false);
  });

  it('UT-S09-544: 其余命名规则不变', () => {
    const modules = ['core', 'mobile'];
    for (const name of [
      '../mobile-01-a.html', 'sub/mobile-01-a.html', 'sub\\mobile-01-a.html',
      'mobile-01-a.htm', 'mobile-01-A.html', 'mobile-x-a.html', 'mobile-01-.html', 'mobile-01-a..html', '',
    ]) {
      expect(isValidPrototypeBasename(name, modules), JSON.stringify(name)).toBe(false);
    }
    for (const value of [null, undefined, 42, {}, ['mobile-01-a.html']]) {
      expect(isValidPrototypeBasename(value, modules), String(value)).toBe(false);
    }
  });

  it('UT-S09-545: 模块清单的读取与兜底', () => {
    const project = (yaml: string | null) => {
      const { root, cleanup } = makeTempRoot();
      cleanups.push(cleanup);
      if (yaml !== null) put(root, 'logos/logos-project.yaml', yaml);
      return root;
    };
    // ① 登记 core、mobile
    expect(readPrototypeModuleIds(project(TWO_MODULES_YAML()))).toEqual(['core', 'mobile']);
    // ②③④ 文件缺失、无法解析、没有登记任何模块：只有 core
    const fallbacks = [
      project(null),
      project('project:\n  name: [unclosed\nmodules:\n  - id: core\n   bad indent: :\n'),
      project('project:\n  name: empty\nmodules: []\n'),
    ];
    // 评审 code-r1 F4：清单取自项目读取器规范化后的模块条目——不完整的条目（缺 name）不算已登记
    const partial = project('project:\n  name: partial\nmodules:\n  - id: core\n    name: Core\n    lifecycle: launched\n  - id: tablet\n');
    expect(readPrototypeModuleIds(partial)).toEqual(['core']);
    expect(isValidPrototypeBasename('tablet-01-home.html', readPrototypeModuleIds(partial))).toBe(false);
    for (const root of fallbacks) {
      const ids = readPrototypeModuleIds(root);
      expect(ids).toEqual(['core']);
      // 以回退得到的清单调用判定函数：只接受 core 前缀
      expect(isValidPrototypeBasename('core-04-settings.html', ids)).toBe(true);
      expect(isValidPrototypeBasename(MOBILE_PROTO, ids)).toBe(false);
    }
  });
});

describe('S09 页面原型文件名 — 对账、批准记录与落盘', () => {
  it('UT-S09-546: 原型对账受理其他模块前缀，两条规则不再互斥', () => {
    // ① 声明并产出 mobile 原型
    const ok = evaluateUiPrototype(createPm(cleanups).dir);
    expect(ok.code, ok.reason).toBe(0);
    // ② 页面目录有 mobile 原型，但声明清单只有另一个已产出的 core 原型
    const extra = evaluateUiPrototype(createPm(cleanups, {
      prototypes: { [MOBILE_PROTO]: NEW_MOBILE, 'core-04-settings.html': '<h1>settings</h1>\n' },
      declared: ['core-04-settings.html'],
    }).dir);
    expect(extra.code).not.toBe(0);
    expect(extra.errorCode).toBe('prototype_extra');
    expect((extra.data as { extra: string[] }).extra).toContain(MOBILE_PROTO);
    // ③ 未登记的前缀
    const unregistered = evaluateUiPrototype(createPm(cleanups, { prototypes: { 'tablet-01-home.html': '<h1>tablet</h1>\n' } }).dir);
    expect(unregistered.code).not.toBe(0);
    expect(unregistered.errorCode).toBe('prototype_basename_invalid');
    expect(unregistered.reason).toContain('可用模块前缀');
    expect(unregistered.reason).toContain('core');
    expect(unregistered.reason).toContain('mobile');
    expect(unregistered.reason).not.toContain('期望 core-NN');
    // 评审 code-r1 F4：有效的归属模块与不完整的模块条目并存——对账拒绝该前缀，提示只列已登记的模块
    const incomplete = createPm(cleanups, { prototypes: { 'tablet-01-home.html': '<h1>tablet</h1>\n' } });
    writeFileSync(join(incomplete.root, 'logos/logos-project.yaml'),
      'project:\n  name: pm-fixture\nmodules:\n  - id: core\n    name: Core\n    lifecycle: launched\n    product_type: desktop\n  - id: tablet\n');
    const notRegistered = evaluateUiPrototype(incomplete.dir);
    expect(notRegistered.errorCode).toBe('prototype_basename_invalid');
    expect(notRegistered.reason).toContain('可用模块前缀：core）');
    expect(notRegistered.reason).not.toContain('core、tablet');
    // ④ 路径穿越
    const traversal = evaluateUiPrototype(createPm(cleanups, { declared: [`../${MOBILE_PROTO}`] }).dir);
    expect(traversal.errorCode).toBe('prototype_path_traversal');
  });

  it('UT-S09-547: 批准记录接受其他模块前缀', () => {
    const f = createPm(cleanups);
    const prov = readPlanApproved(f.dir);
    expect(prov.pages).toEqual([MOBILE_PROTO]);
    expect(Object.keys(prov.hashes ?? {})).toEqual([MOBILE_PROTO]);
    expect(classifyProvenance(prov)).toBe('full');
    // 批准记录的键改为未登记前缀：按既有的批准记录不合法出口处理（partial，fail closed）
    const bad = createPm(cleanups, { approved: { 'tablet-01-home.html': NEW_MOBILE } });
    expect(classifyProvenance(readPlanApproved(bad.dir))).toBe('partial');
    const rejected = commitVerifiedPrototypes(bad.dir, bad.root);
    expect(rejected.ok).toBe(false);
    expect(landed(bad, MOBILE_PROTO)).toBe(OLD_MOBILE);
  });

  it('UT-S09-548: 落盘入口接受其他模块前缀并更新已有文件', () => {
    // ① 落盘：更新 mobile 模块已有的原型
    const f = createPm(cleanups);
    expect(landed(f, MOBILE_PROTO)).toBe(OLD_MOBILE);
    const committed = commitVerifiedPrototypes(f.dir, f.root);
    expect(committed.ok, committed.reason).toBe(true);
    expect(committed.cls).toBe('full');
    expect(committed.committed).toEqual([MOBILE_PROTO]);
    expect(landed(f, MOBILE_PROTO)).toBe(NEW_MOBILE);
    expect(sha(landed(f, MOBILE_PROTO)!)).toBe(sha(NEW_MOBILE));

    // ② 落盘前模块被移除：按既有的原型落盘失败出口拒绝，目标仍是旧内容，目录没有新增文件
    const g = createPm(cleanups);
    writeFileSync(join(g.root, 'logos/logos-project.yaml'),
      'project:\n  name: pm-fixture\nmodules:\n  - id: core\n    name: Core\n    lifecycle: launched\n    product_type: desktop\n');
    const before = readdirSync(g.resourceDir).sort();
    const refused = commitVerifiedPrototypes(g.dir, g.root);
    expect(refused.ok).toBe(false);
    expect(refused.committed).toEqual([]);
    expect(landed(g, MOBILE_PROTO)).toBe(OLD_MOBILE);
    expect(readdirSync(g.resourceDir).sort()).toEqual(before);
  });
});

describe('S09 场景测试——真实 CLI 下跨模块更新原型', () => {
  it('ST-S09-223: 真实 CLI：归属 core 的提案更新 mobile 模块的原型', () => {
    expect(existsSync(CLI)).toBe(true);
    // 安装态环境：不带入测试进程的内部变量
    const env: Record<string, string> = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (k.startsWith('OPENLOGOS_INTERNAL_') || k === 'NODE_ENV' || typeof v !== 'string') continue;
      env[k] = v;
    }
    env.NODE_ENV = 'production';
    const run = (cwd: string, args: string[]) => {
      const r = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8', env, timeout: 120_000 });
      return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
    };
    const lintData = (r: { stdout: string }) => JSON.parse(r.stdout.trim().split('\n').pop()!).data as
      { pass: boolean; violations: Array<{ code: string; message: string }> };

    // 主臂：声明并产出新的 mobile 原型（批准记录已含 pages 与 hashes）
    const f = createPm(cleanups, { slug: 'st223a' });
    const check = run(f.root, ['check-ui-prototype', '--slug', f.slug]);
    expect(check.status, `${check.stdout}\n${check.stderr}`).toBe(0);
    const lint = run(f.root, ['change-lint', '--slug', f.slug, '--format', 'json']);
    expect(lint.status, `${lint.stdout}\n${lint.stderr}`).toBe(0);
    const codes = lintData(lint).violations.map(v => v.code);
    expect(codes).not.toContain('prototype_basename_invalid');
    expect(codes).not.toContain('prototype_extra');
    const merged = run(f.root, ['merge', f.slug]);
    expect(merged.status, `${merged.stdout}\n${merged.stderr}`).toBe(0);
    expect(existsSync(join(f.dir, 'SPEC_MERGED'))).toBe(true);
    expect(readFileSync(join(f.resourceDir, MOBILE_PROTO)).equals(Buffer.from(NEW_MOBILE, 'utf8'))).toBe(true);

    // 对照臂：声明、文件与批准记录都改名为未登记的前缀
    const g = createPm(cleanups, { slug: 'st223b', prototypes: { 'tablet-01-home.html': NEW_MOBILE } });
    const checkBad = run(g.root, ['check-ui-prototype', '--slug', g.slug, '--format', 'json']);
    expect(checkBad.status).not.toBe(0);
    expect(`${checkBad.stdout}\n${checkBad.stderr}`).toContain('prototype_basename_invalid');
    const lintBad = run(g.root, ['change-lint', '--slug', g.slug, '--format', 'json']);
    expect(lintBad.status).toBe(2);
    const invalid = lintData(lintBad).violations.filter(v => v.code === 'prototype_basename_invalid');
    expect(invalid).toHaveLength(1);
    expect(invalid[0].message).toContain('可用模块前缀');
    const mergeBad = run(g.root, ['merge', g.slug]);
    expect(mergeBad.status).not.toBe(0);
    expect(existsSync(join(g.dir, 'SPEC_MERGED'))).toBe(false);
    expect(existsSync(join(g.resourceDir, 'tablet-01-home.html'))).toBe(false);
    expect(readFileSync(join(g.resourceDir, MOBILE_PROTO), 'utf8')).toBe(OLD_MOBILE);
  });
});
