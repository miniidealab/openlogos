/**
 * slice-02-sql-incremental-migration 实现验收（S39 侧；提案 fix-change-lint-delta-false-rejects）。
 *
 * 覆盖 UT-S39-101～UT-S39-111 与 ST-S39-37，对应场景 S39「api JSON 与 SQL delta 的内容校验分流」
 * Step 5～8、EX-39D.5～EX-39D.14，功能规格 §2.119.2～§2.119.6、§2.52.2～§2.52.4。
 * 结果由全局 OpenLogos reporter 依 it 标题中的 ID 写入 logos/resources/verify/test-results.jsonl。
 *
 * 不连接任何数据库。SQLite 与 PostgreSQL 的方言层在本机没有对应适配器时按既有的降级结论断言，不跳过。
 */
import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { validateAndStripNonMarkdownDelta, type NonMarkdownDeltaResult } from '../src/lib/non-markdown-delta.js';
import { invoke } from './frontier-fixture.js';
import {
  ADD_COLUMN, CONDITIONAL_A, CONDITIONAL_B, MIGRATION, SCHEMA, SCHEMA_SQL, SLUG,
  lintProject, marker, minimalProject, sha256,
} from './sql-delta-fixture.js';

const roots: string[] = [];
afterAll(() => { while (roots.length) rmSync(roots.pop()!, { recursive: true, force: true }); });

const HAS_SQLITE = spawnSync('sqlite3', ['-version'], { encoding: 'utf8' }).status === 0;
const NEW_FILE = 'logos/resources/database/new-file.sql';

type Checked = NonMarkdownDeltaResult & { bytesEqual: boolean };
function submit(root: string, mode: 'CREATE' | 'MODIFY', target: string, body: string): Checked {
  const r = validateAndStripNonMarkdownDelta(`${marker(mode, target)}${body}`, mode, target, { root });
  return { ...r, bytesEqual: r.payload !== undefined && Buffer.from(r.payload, 'utf8').equals(Buffer.from(body, 'utf8')) };
}
const reasons = (r: NonMarkdownDeltaResult) => (r.degradations ?? []).map(d => d.reason);
const NOTES = '-- migration: add something\n-- rollback: remove it\n';
const STRUCTURE_ERRORS = ['缺 CREATE TABLE', '缺主键', '缺约束', '缺索引'];

describe('S39 SQL delta — 建表与增量迁移的结构层', () => {
  it('UT-S39-101: 建表 delta 五项检查照旧', () => {
    for (const dialect of ['postgresql', 'mysql', 'sqlite'] as const) {
      const root = minimalProject(roots, dialect);
      const arms: Array<[string, string, string]> = [
        ['去掉主键', SCHEMA_SQL.replace(' PRIMARY KEY', ''), '缺主键'],
        ['去掉约束', SCHEMA_SQL.replace('  name TEXT NOT NULL,\n  CONSTRAINT devices_name_unique UNIQUE (name)\n', '  name TEXT NOT NULL\n'), '缺约束'],
        ['去掉索引', SCHEMA_SQL.replace('CREATE INDEX idx_devices_name ON devices(name);\n', ''), '缺索引'],
        ['去掉迁移说明', SCHEMA_SQL.replace('-- migration: create devices\n', ''), '缺迁移/回滚语义'],
        ['去掉回滚说明', SCHEMA_SQL.replace('-- rollback: drop table devices\n', '-- undo: drop table devices\n'), '缺迁移/回滚语义'],
      ];
      for (const [label, body, verdict] of arms) {
        expect(body, `${label} 夹具应与完整建表文件不同`).not.toBe(SCHEMA_SQL);
        const r = submit(root, 'CREATE', NEW_FILE, body);
        expect(r.ok, `${dialect} ${label}`).toBe(false);
        expect(r.message, `${dialect} ${label}`).toBe(verdict);
        expect(r.tier, `${dialect} ${label}`).toBe('structure');
      }
      // 完整一臂：结论与层级和改动前相同
      const full = submit(root, 'CREATE', NEW_FILE, SCHEMA_SQL);
      expect(full.ok, `${dialect}：${full.message}`).toBe(true);
      expect(full.bytesEqual).toBe(true);
      if (dialect === 'mysql') {
        expect(full.tier).toBe('structure');
        expect(reasons(full)).toEqual(['adapter-not-implemented']);
      } else if (dialect === 'sqlite') {
        expect(full.tier).toBe(HAS_SQLITE ? 'execution' : 'structure');
        expect(reasons(full)).toEqual(HAS_SQLITE ? [] : ['adapter-not-installed']);
      } else {
        // PostgreSQL：解析器可用时为语法级；不可用时按既有的降级结论
        expect(['syntax', 'structure']).toContain(full.tier);
        expect(reasons(full)).toEqual(full.tier === 'syntax' ? [] : ['adapter-not-installed']);
      }
    }
  });

  it('UT-S39-102: 增量迁移作为新文件受理', () => {
    const root = minimalProject(roots, 'postgresql');
    const arms: Array<[string, string]> = [
      ['加列脚本', ADD_COLUMN],
      ['只有 CREATE INDEX', `${NOTES}CREATE INDEX idx_a ON devices(active);\n`],
      ['只有 CREATE UNIQUE INDEX', `${NOTES}CREATE UNIQUE INDEX idx_u ON devices(name);\n`],
      ['ALTER TABLE 与 CREATE INDEX 都有', `${NOTES}ALTER TABLE devices ADD COLUMN active INTEGER;\nCREATE INDEX idx_a ON devices(active);\n`],
    ];
    for (const [label, body] of arms) {
      const r = submit(root, 'CREATE', NEW_FILE, body);
      expect(r.ok, `${label}：${r.message}`).toBe(true);
      expect(r.bytesEqual, label).toBe(true);
      expect(['syntax', 'structure'], label).toContain(r.tier);
      if (r.tier === 'syntax') expect(reasons(r), label).toEqual([]);
      for (const text of STRUCTURE_ERRORS) expect(r.message ?? '', label).not.toContain(text);
    }
  });

  it('UT-S39-103: 增量迁移的拒绝条件', () => {
    const root = minimalProject(roots, 'postgresql');
    const noStatement = submit(root, 'CREATE', NEW_FILE, `${NOTES}INSERT INTO devices (name) VALUES ('a');\n`);
    expect(noStatement.ok).toBe(false);
    expect(noStatement.message).toBe('缺 CREATE TABLE、ALTER TABLE 或 CREATE INDEX 语句');
    const noRollback = submit(root, 'CREATE', NEW_FILE, ADD_COLUMN.replace('-- rollback: remove the added column\n', ''));
    const noMigration = submit(root, 'CREATE', NEW_FILE, ADD_COLUMN.replace('-- migration: change a column; no CREATE TABLE needed\n', ''));
    for (const r of [noRollback, noMigration]) {
      expect(r.ok).toBe(false);
      expect(r.message).toBe('缺迁移/回滚语义');
      expect(r.tier).toBe('structure');
    }
    // 评审 code-r1 F3：只看每条语句的主命令。`EXPLAIN CREATE INDEX …` 只生成执行计划、不建索引，不算迁移语句
    const sqlite = minimalProject(roots, 'sqlite');
    const explainOnly = submit(sqlite, 'CREATE', NEW_FILE, `${NOTES}EXPLAIN CREATE INDEX idx ON devices(id);\n`);
    expect(explainOnly.ok).toBe(false);
    expect(explainOnly.message).toBe('缺 CREATE TABLE、ALTER TABLE 或 CREATE INDEX 语句');
    const explainThenReal = submit(sqlite, 'CREATE', NEW_FILE,
      `${NOTES}EXPLAIN CREATE INDEX idx ON devices(id);\nCREATE INDEX idx ON devices(id);\n`);
    expect(explainThenReal.ok, explainThenReal.message).toBe(true);
    expect(reasons(explainThenReal)).toEqual(['incremental-migration']);
    // 评审 code-r2 F3：只定义存储过程不是迁移——过程体里的 CREATE INDEX 要等调用过程时才执行
    const mysql = minimalProject(roots, 'mysql');
    const PROCEDURE = 'CREATE PROCEDURE p() BEGIN SELECT 1; CREATE INDEX idx ON devices(id); END;\n';
    const procedureOnly = submit(mysql, 'CREATE', NEW_FILE, `${NOTES}${PROCEDURE}`);
    expect(procedureOnly.ok).toBe(false);
    expect(procedureOnly.message).toBe('缺 CREATE TABLE、ALTER TABLE 或 CREATE INDEX 语句');
    // 过程定义之后另有顶层的建索引语句：受理
    const procedureThenIndex = submit(mysql, 'CREATE', NEW_FILE, `${NOTES}${PROCEDURE}CREATE INDEX idx2 ON devices(name);\n`);
    expect(procedureThenIndex.ok, procedureThenIndex.message).toBe(true);
    // 过程体里有嵌套块、END IF 与带 DEFINER 的定义：体内语句都不算顶层；其后的顶层语句照常识别
    const nestedBody = [
      "CREATE DEFINER='root'@'localhost' PROCEDURE q()",
      'BEGIN',
      '  IF 1 = 1 THEN',
      '    BEGIN ALTER TABLE devices ADD COLUMN x INT; END;',
      '  END IF;',
      '  CREATE TABLE inner_t (id INT);',
      'END;',
      '',
    ].join('\n');
    const nestedOnly = submit(mysql, 'CREATE', NEW_FILE, `${NOTES}${nestedBody}`);
    expect(nestedOnly.ok).toBe(false);
    expect(nestedOnly.message).toBe('缺 CREATE TABLE、ALTER TABLE 或 CREATE INDEX 语句');
    const nestedThenAlter = submit(mysql, 'CREATE', NEW_FILE, `${NOTES}${nestedBody}ALTER TABLE devices ADD COLUMN active INTEGER;\n`);
    expect(nestedThenAlter.ok, nestedThenAlter.message).toBe(true);
    // 评审 code-r3 F3：过程体的边界按控制语句与对应的结束标记识别
    // ① 体直接以 IF 开头、没有 BEGIN：体内的 CREATE INDEX 不是顶层迁移
    const ifBody = submit(mysql, 'CREATE', NEW_FILE,
      `${NOTES}CREATE PROCEDURE p() IF TRUE THEN SELECT 1; CREATE INDEX idx ON devices(id); END IF;\n`);
    expect(ifBody.ok).toBe(false);
    expect(ifBody.message).toBe('缺 CREATE TABLE、ALTER TABLE 或 CREATE INDEX 语句');
    // ② 体内有名为 @begin 的变量：不是块起点，过程在 END 处结束，其后的 CREATE INDEX 是顶层迁移
    const variableNamedBegin = submit(mysql, 'CREATE', NEW_FILE,
      `${NOTES}CREATE PROCEDURE p() BEGIN SET @begin = 1; END; CREATE INDEX idx ON devices(id);\n`);
    expect(variableNamedBegin.ok, variableNamedBegin.message).toBe(true);
    // 其余控制语句同理：体以 WHILE / LOOP / REPEAT / CASE 开头时，体内语句都不算顶层
    const controlBodies = [
      'CREATE PROCEDURE p() WHILE FALSE DO CREATE INDEX idx ON devices(id); END WHILE;',
      'CREATE PROCEDURE p() lbl: LOOP CREATE INDEX idx ON devices(id); LEAVE lbl; END LOOP;',
      'CREATE PROCEDURE p() REPEAT CREATE INDEX idx ON devices(id); UNTIL TRUE END REPEAT;',
      'CREATE PROCEDURE p() CASE WHEN TRUE THEN CREATE INDEX idx ON devices(id); END CASE;',
    ];
    for (const body of controlBodies) {
      const only = submit(mysql, 'CREATE', NEW_FILE, `${NOTES}${body}\n`);
      expect(only.ok, body).toBe(false);
      expect(only.message, body).toBe('缺 CREATE TABLE、ALTER TABLE 或 CREATE INDEX 语句');
      const thenTop = submit(mysql, 'CREATE', NEW_FILE, `${NOTES}${body}\nALTER TABLE devices ADD COLUMN active INTEGER;\n`);
      expect(thenTop.ok, `${body}：${thenTop.message}`).toBe(true);
    }
    // 不是块起点的写法不影响边界：IF() 函数、IF EXISTS 存在性子句、CASE 表达式、限定名里的 begin
    const notBlocks = [
      'CREATE PROCEDURE p() BEGIN SET @x = IF(1 = 1, 2, 3); DROP TABLE IF EXISTS tmp_t; END;',
      'CREATE PROCEDURE IF NOT EXISTS p() BEGIN SELECT CASE WHEN 1 = 1 THEN 2 ELSE 3 END; END;',
      'CREATE PROCEDURE p() BEGIN SELECT t.begin FROM t; SET @v := IF(TRUE, 1, 0); END;',
      'CREATE PROCEDURE p() DROP TABLE IF EXISTS tmp_t;',
    ];
    for (const body of notBlocks) {
      const only = submit(mysql, 'CREATE', NEW_FILE, `${NOTES}${body}\n`);
      expect(only.ok, body).toBe(false);
      const thenTop = submit(mysql, 'CREATE', NEW_FILE, `${NOTES}${body}\nCREATE INDEX idx2 ON devices(name);\n`);
      expect(thenTop.ok, `${body}：${thenTop.message}`).toBe(true);
    }
    // 评审 code-r4 F3：定义头、体的首条语句与表达式要分开
    // ① 给同一个过程名加反引号不改变拒绝结果：IF EXISTS (…) THEN 在这里是体的首条语句，不是定义头的存在性子句
    for (const name of ['p', '`p`', '"p"']) {
      const ifExistsBody = submit(mysql, 'CREATE', NEW_FILE,
        `${NOTES}CREATE PROCEDURE ${name}() IF EXISTS (SELECT 1) THEN\n  SELECT 1;\n  CREATE INDEX idx ON devices(id);\nEND IF;\n`);
      expect(ifExistsBody.ok, name).toBe(false);
      expect(ifExistsBody.message, name).toBe('缺 CREATE TABLE、ALTER TABLE 或 CREATE INDEX 语句');
    }
    // ② 改变 SELECT 的表达式不改变顶层索引的受理结果：单语句体里的 IF() 是表达式，过程在第一个分号处结束
    for (const expression of ['1', 'IF(TRUE, 1, 0)', 'CASE WHEN TRUE THEN 1 ELSE 0 END', 'IF(TRUE, IF(FALSE, 1, 2), 0)']) {
      const singleStatementBody = submit(mysql, 'CREATE', NEW_FILE,
        `${NOTES}CREATE PROCEDURE p() SELECT ${expression};\nCREATE INDEX idx ON devices(id);\n`);
      expect(singleStatementBody.ok, `${expression}：${singleStatementBody.message}`).toBe(true);
    }
    // 评审 code-r5 F3：CASE 表达式分支里的 IF() 是函数——放在 THEN 分支、ELSE 分支都不影响过程在分号处结束
    for (const expression of [
      'CASE WHEN TRUE THEN IF(TRUE,1,0) ELSE 0 END',
      'CASE WHEN TRUE THEN 0 ELSE IF(TRUE,1,0) END',
      'CASE WHEN TRUE THEN IF(TRUE,1,0) ELSE IF(FALSE,1,0) END',
      'CASE 1 WHEN 1 THEN CASE WHEN TRUE THEN IF(TRUE,1,0) ELSE 0 END ELSE 0 END',
    ]) {
      const afterSingleSelect = submit(mysql, 'CREATE', NEW_FILE,
        `${NOTES}CREATE PROCEDURE p() SELECT ${expression};\nCREATE INDEX idx ON devices(id);\n`);
      expect(afterSingleSelect.ok, `${expression}：${afterSingleSelect.message}`).toBe(true);
      // 同一表达式出现在 BEGIN 体与 IF 语句的分支里：体内语句仍不算顶层，体结束后的顶层语句照常识别
      const inBlock = `CREATE PROCEDURE p() BEGIN IF TRUE THEN SET @v = ${expression}; CREATE INDEX idx ON devices(id); END IF; END;`;
      const blockOnly = submit(mysql, 'CREATE', NEW_FILE, `${NOTES}${inBlock}\n`);
      expect(blockOnly.ok, expression).toBe(false);
      const blockThenTop = submit(mysql, 'CREATE', NEW_FILE, `${NOTES}${inBlock}\nCREATE INDEX idx2 ON devices(name);\n`);
      expect(blockThenTop.ok, `${expression}：${blockThenTop.message}`).toBe(true);
    }
    // CASE 语句的分支里是语句：其中的 IF 语句照常成对，体内的 CREATE INDEX 不算顶层
    const caseStatement = 'CREATE PROCEDURE p() CASE WHEN TRUE THEN IF TRUE THEN CREATE INDEX idx ON devices(id); END IF; ELSE SELECT 1; END CASE;';
    expect(submit(mysql, 'CREATE', NEW_FILE, `${NOTES}${caseStatement}\n`).ok).toBe(false);
    const caseThenTop = submit(mysql, 'CREATE', NEW_FILE, `${NOTES}${caseStatement}\nALTER TABLE devices ADD COLUMN active INTEGER;\n`);
    expect(caseThenTop.ok, caseThenTop.message).toBe(true);
    // 定义头里的存在性子句、参数表与特性都不开启块；头结束后的 IF 才是体
    const headerForms: Array<[string, boolean]> = [
      // [脚本, 是否有顶层迁移]
      ['CREATE PROCEDURE IF NOT EXISTS p() IF TRUE THEN CREATE INDEX idx ON devices(id); END IF;', false],
      ['CREATE PROCEDURE IF NOT EXISTS `p`(IN n INT) COMMENT \'c\' SQL SECURITY INVOKER IF n > 0 THEN CREATE INDEX idx ON devices(id); END IF;', false],
      ['CREATE FUNCTION f(a INT) RETURNS INT DETERMINISTIC RETURN IF(a > 0, 1, 0);\nCREATE INDEX idx ON devices(id);', true],
      ['CREATE TRIGGER trg BEFORE UPDATE ON devices FOR EACH ROW IF NEW.id > 0 THEN SET NEW.name = \'x\'; CREATE INDEX idx ON devices(id); END IF;', false],
      ['CREATE TRIGGER trg BEFORE INSERT ON devices FOR EACH ROW SET NEW.name = IF(NEW.id > 0, \'a\', \'b\');\nALTER TABLE devices ADD COLUMN active INTEGER;', true],
      ['CREATE EVENT IF NOT EXISTS ev ON SCHEDULE EVERY 1 DAY DO IF TRUE THEN CREATE INDEX idx ON devices(id); END IF;', false],
      ['CREATE EVENT ev ON SCHEDULE EVERY 1 DAY DO SELECT IF(TRUE, 1, 0);\nCREATE INDEX idx ON devices(id);', true],
    ];
    for (const [script, hasTopLevelMigration] of headerForms) {
      const r = submit(mysql, 'CREATE', NEW_FILE, `${NOTES}${script}\n`);
      expect(r.ok, `${script}：${r.message}`).toBe(hasTopLevelMigration);
      if (!hasTopLevelMigration) expect(r.message, script).toBe('缺 CREATE TABLE、ALTER TABLE 或 CREATE INDEX 语句');
    }
    // SQLite 触发器体里的语句同理；名为 event 的表不是事件定义，仍按建表 delta 检查
    const trigger = submit(sqlite, 'CREATE', NEW_FILE,
      `${NOTES}CREATE TRIGGER trg AFTER INSERT ON devices BEGIN CREATE INDEX idx ON devices(id); END;\n`);
    expect(trigger.ok).toBe(false);
    expect(trigger.message).toBe('缺 CREATE TABLE、ALTER TABLE 或 CREATE INDEX 语句');
    const eventTable = submit(sqlite, 'CREATE', NEW_FILE, `${NOTES}CREATE TABLE event (id INTEGER);\n`);
    expect(eventTable.ok).toBe(false);
    expect(eventTable.message).toBe('缺主键');
    // 目标保护偏严：目标里的例程体没有闭合、其后有建表语句时，仍按建表文件保护
    const unterminated = `${NOTES}CREATE PROCEDURE p() BEGIN SELECT 1;\nCREATE TABLE devices (id INT PRIMARY KEY);\n`;
    const openBody = minimalProject(roots, 'mysql', undefined, { [SCHEMA]: unterminated });
    const overOpenBody = submit(openBody, 'MODIFY', SCHEMA, ADD_COLUMN);
    expect(overOpenBody.ok).toBe(false);
    expect(overOpenBody.message).toContain('目标是建表文件');
    // 同理：EXPLAIN 里的 CREATE TABLE 不把 delta 变成建表 delta
    const explainTable = submit(sqlite, 'CREATE', NEW_FILE,
      `${NOTES}EXPLAIN CREATE TABLE t (id INTEGER);\nALTER TABLE devices ADD COLUMN active INTEGER;\n`);
    expect(explainTable.ok, explainTable.message).toBe(true);
  });

  it('UT-S39-104: 注释与字符串里的关键字不算', () => {
    const root = minimalProject(roots, 'postgresql');
    const accepted: Array<[string, string]> = [
      ['-- 注释里有 CREATE TABLE', ADD_COLUMN],
      ['块注释里有 CREATE TABLE', `${NOTES}/* CREATE TABLE x (id int) */\nALTER TABLE devices ADD COLUMN active INTEGER;\n`],
      ['字符串里有 CREATE TABLE', `${NOTES}ALTER TABLE t ADD COLUMN note TEXT DEFAULT 'CREATE TABLE';\n`],
    ];
    for (const [label, body] of accepted) {
      const r = submit(root, 'CREATE', NEW_FILE, body);
      expect(r.ok, `${label}：${r.message}`).toBe(true);
      expect(r.bytesEqual, label).toBe(true);
    }
    // 确实含建表语句、没有主键：仍按建表 delta 检查
    const real = submit(root, 'CREATE', NEW_FILE,
      `${NOTES}CREATE TABLE device_log (id INTEGER);\nALTER TABLE devices ADD COLUMN active INTEGER;\n`);
    expect(real.ok).toBe(false);
    expect(real.message).toBe('缺主键');
  });
});

describe('S39 SQL delta — 注释按方言识别', () => {
  it('UT-S39-105: MySQL 的注释与无版本号可执行注释', () => {
    const root = minimalProject(roots, 'mysql');
    const arms: Array<[string, string]> = [
      ['# 注释里有 CREATE TABLE', '# migration: no CREATE TABLE needed\n# rollback: remove the added column\nALTER TABLE devices ADD COLUMN active INTEGER;\n'],
      ['迁移语句在无版本号的可执行注释里', `${NOTES}/*! ALTER TABLE devices ADD COLUMN active INTEGER */;\n`],
      ['双引号字符串与反引号标识符', `${NOTES}ALTER TABLE \`CREATE TABLE\` ADD COLUMN note VARCHAR(32) DEFAULT "CREATE TABLE";\n`],
    ];
    for (const [label, body] of arms) {
      const r = submit(root, 'CREATE', NEW_FILE, body);
      expect(r.ok, `${label}：${r.message}`).toBe(true);
      expect(r.bytesEqual, label).toBe(true);
      expect(r.tier, label).toBe('structure');
      // 只有既有的「适配器尚未实现」留痕，没有版本条件留痕
      expect(reasons(r), label).toEqual(['adapter-not-implemented']);
    }
    // 对照：同样的 # 在 PostgreSQL 下不是注释——整段成了一条以 # 开头的语句，主命令既不是建表也不是迁移，被拒
    const pg = submit(minimalProject(roots, 'postgresql'), 'CREATE', NEW_FILE, arms[0][1]);
    expect(pg.ok).toBe(false);
    expect(pg.message).toBe('缺 CREATE TABLE、ALTER TABLE 或 CREATE INDEX 语句');
  });

  it('UT-S39-106: 版本条件文本 A 在三种版本下的结论', () => {
    const at = (version?: string) => submit(minimalProject(roots, 'mysql', version), 'CREATE', NEW_FILE, CONDITIONAL_A);
    // 8.0：建表语句不执行，按增量迁移受理
    const v80 = at('8.0');
    expect(v80.ok, v80.message).toBe(true);
    expect(reasons(v80)).toEqual(['adapter-not-implemented']);
    // 8.4 与 8.4.2：建表语句执行，按建表 delta 检查
    for (const version of ['8.4', '8.4.2']) {
      const r = at(version);
      expect(r.ok, version).toBe(false);
      expect(r.message, version).toBe('缺主键');
    }
    // 未声明：按增量迁移受理，并留一条版本条件的痕
    const unknown = at();
    expect(unknown.ok, unknown.message).toBe(true);
    expect(unknown.bytesEqual).toBe(true);
    const trace = (unknown.degradations ?? []).find(d => d.reason === 'version-conditional-statements');
    expect(trace).toBeDefined();
    expect(trace!.detail).toContain('80400');
    expect(trace!.detail).toContain('CREATE TABLE device_log');
    expect(trace!.missing).toEqual(['tech_stack.database.version']);
    expect(trace!.tier).toBe('structure');
  });

  it('UT-S39-107: 版本条件文本 B 与无法确认的版本', () => {
    const NOT_CONFIRMED = '没有可确认执行的迁移语句';
    const at = (body: string, version?: string) => submit(minimalProject(roots, 'mysql', version), 'CREATE', NEW_FILE, body);
    // ① 文本 B
    for (const version of ['8.0', undefined]) {
      const r = at(CONDITIONAL_B, version);
      expect(r.ok, String(version)).toBe(false);
      expect(r.message, String(version)).toContain(NOT_CONFIRMED);
    }
    const v84 = at(CONDITIONAL_B, '8.4');
    expect(v84.ok, v84.message).toBe(true);
    expect(reasons(v84)).toEqual(['adapter-not-implemented']);
    const latest = at(CONDITIONAL_B, 'latest');
    expect(latest.ok).toBe(false);
    expect(latest.message).toContain(NOT_CONFIRMED);
    expect(latest.message).toContain('无法解析');
    expect(latest.message).toContain('latest');
    // ② MariaDB 专用注释：四轮都按未声明版本的版本条件语句处理
    const maria = CONDITIONAL_B.replace('/*!80400', '/*M!100500');
    expect(maria).not.toBe(CONDITIONAL_B);
    for (const version of ['8.0', '8.4', undefined, 'latest']) {
      const r = at(maria, version);
      expect(r.ok, String(version)).toBe(false);
      expect(r.message, String(version)).toContain(NOT_CONFIRMED);
    }
  });

  it('UT-S39-108: PostgreSQL 的注释、字符串与语法解析', () => {
    const root = minimalProject(roots, 'postgresql');
    const nested = submit(root, 'CREATE', NEW_FILE,
      `${NOTES}/* a /* CREATE TABLE x (id int) */ b */\nALTER TABLE devices ADD COLUMN active INTEGER;\n`);
    const dollar = submit(root, 'CREATE', NEW_FILE,
      `${NOTES}ALTER TABLE devices ADD COLUMN note TEXT DEFAULT $tag$CREATE TABLE$tag$;\n`);
    // 评审 code-r1 F1：标签可以带数字（$v1$）；`$` 紧跟在标识符之后是标识符的一部分，不是字符串起点
    const numbered = submit(root, 'CREATE', NEW_FILE,
      `${NOTES}ALTER TABLE devices ADD COLUMN note TEXT DEFAULT $v1$CREATE TABLE$v1$;\n`);
    const identifier = submit(root, 'CREATE', NEW_FILE,
      `${NOTES}CREATE SEQUENCE audit$seq$;\nCREATE TABLE device_log (id INTEGER);\n`);
    expect(identifier.ok).toBe(false);
    expect(identifier.message).toBe('缺主键');
    for (const [label, r] of [['嵌套块注释', nested], ['美元引号字符串', dollar], ['带数字标签的美元引号字符串', numbered]] as const) {
      expect(r.ok, `${label}：${r.message}`).toBe(true);
      expect(r.bytesEqual, label).toBe(true);
      expect(['syntax', 'structure'], label).toContain(r.tier);
    }
    // 语法错误：结构层通过（有 ALTER TABLE），由 PostgreSQL 语法解析拒绝
    const broken = submit(root, 'CREATE', NEW_FILE, `${NOTES}ALTER TABLE devices ADD COLUMN;\n`);
    if (nested.tier === 'syntax') {
      expect(broken.ok).toBe(false);
      expect(broken.message).toMatch(/^PostgreSQL 语法预检失败/);
      expect(broken.tier).toBe('syntax');
    } else {
      // 解析器不可用：按既有的降级结论，结构层通过即受理并留痕
      expect(broken.ok).toBe(true);
      expect(reasons(broken)).toEqual(['adapter-not-installed']);
    }
  });
});

describe('S39 SQL delta — 目标保护与方言层', () => {
  it('UT-S39-109: 增量迁移不能整份替换建表文件', () => {
    const REJECT = '目标是建表文件，替换内容必须是完整后态';
    const commented = '-- migration: note\n-- rollback: note\n-- old: CREATE TABLE devices (id INTEGER PRIMARY KEY);\nALTER TABLE devices ADD COLUMN created_at TEXT;\n';
    const cases: Array<[string, string | null, boolean]> = [
      ['① 目标是建表文件', SCHEMA_SQL, false],
      ['② 目标本身是另一份增量迁移', `${NOTES}ALTER TABLE devices ADD COLUMN created_at TEXT;\n`, true],
      ['③ 目标不存在但以 MODIFY 模式调用', null, false],
      ['④ 目标的 CREATE TABLE 只出现在注释里', commented, true],
    ];
    for (const [label, original, accepted] of cases) {
      const root = minimalProject(roots, 'postgresql', undefined, original === null ? {} : { [SCHEMA]: original });
      const r = submit(root, 'MODIFY', SCHEMA, ADD_COLUMN);
      expect(r.ok, `${label}：${r.message}`).toBe(accepted);
      if (!accepted) {
        expect(r.message, label).toContain(REJECT);
        expect(r.message, label).toContain('新建独立的迁移文件');
        expect(r.tier, label).toBe('structure');
      } else {
        expect(r.bytesEqual, label).toBe(true);
      }
      // 入口不写文件：目标字节不变
      if (original !== null) expect(readFileSync(join(root, SCHEMA), 'utf8'), label).toBe(original);
      else expect(existsSync(join(root, SCHEMA)), label).toBe(false);
    }
    // 评审 code-r1 F1：目标原文里的标识符 `audit$seq$` 不是美元引号起点，其后的建表语句必须被看见
    const withSequence = 'CREATE SEQUENCE audit$seq$;\nCREATE TABLE devices (id INT PRIMARY KEY);\n';
    const seqRoot = minimalProject(roots, 'postgresql', undefined, { [SCHEMA]: withSequence });
    const overSequence = submit(seqRoot, 'MODIFY', SCHEMA, ADD_COLUMN);
    expect(overSequence.ok).toBe(false);
    expect(overSequence.message).toContain(REJECT);
    expect(readFileSync(join(seqRoot, SCHEMA), 'utf8')).toBe(withSequence);
    // 评审 code-r2 F1：美元引号的标签没有长度上限。126 与 127 个字母的标签都要识别成完整定界符——
    // 否则字符串里的单引号会吞掉后面真正的建表语句，目标失去保护
    for (const length of [126, 127, 400]) {
      const tag = `$${'t'.repeat(length)}$`;
      const original = `SELECT ${tag}it's ready${tag};\nCREATE TABLE devices(id integer);\n`;
      const longRoot = minimalProject(roots, 'postgresql', undefined, { [SCHEMA]: original });
      const overLong = submit(longRoot, 'MODIFY', SCHEMA, ADD_COLUMN);
      expect(overLong.ok, `标签长度 ${length}`).toBe(false);
      expect(overLong.message, `标签长度 ${length}`).toContain(REJECT);
      expect(readFileSync(join(longRoot, SCHEMA), 'utf8'), `标签长度 ${length}`).toBe(original);
    }
    // 对 ① 提交修改后的完整建表文件：受理（建表 delta 的受理不看目标）
    const root = minimalProject(roots, 'postgresql', undefined, { [SCHEMA]: SCHEMA_SQL });
    const fullState = submit(root, 'MODIFY', SCHEMA, SCHEMA_SQL.replace('  name TEXT NOT NULL,\n', '  name TEXT NOT NULL,\n  active INTEGER,\n'));
    expect(fullState.ok, fullState.message).toBe(true);
    expect(readFileSync(join(root, SCHEMA), 'utf8')).toBe(SCHEMA_SQL);
  });

  it('UT-S39-110: SQLite 增量迁移降级留痕', () => {
    const root = minimalProject(roots, 'sqlite');
    const savedPath = process.env.PATH;
    const rounds: Array<[string, () => void]> = [
      ['本机 PATH', () => { process.env.PATH = savedPath; }],
      ['PATH 置空', () => { process.env.PATH = ''; }],
    ];
    try {
      for (const [label, setup] of rounds) {
        setup();
        // ① 增量迁移：不调用 sqlite3，两轮结论相同
        const migration = submit(root, 'CREATE', MIGRATION, ADD_COLUMN);
        expect(migration.ok, `${label}：${migration.message}`).toBe(true);
        expect(migration.bytesEqual, label).toBe(true);
        expect(migration.tier, label).toBe('structure');
        expect(migration.degradations, label).toHaveLength(1);
        expect(migration.degradation, label).toEqual(migration.degradations![0]);
        expect(migration.degradation, label).toMatchObject({ reason: 'incremental-migration', dialect: 'sqlite', tier: 'structure', missing: [] });
        expect(migration.degradation!.detail, label).toContain('未执行 sqlite 隔离执行预检');
        // ② 建表文件：仍走隔离执行
        const schema = submit(root, 'CREATE', NEW_FILE, SCHEMA_SQL);
        expect(schema.ok, `${label}：${schema.message}`).toBe(true);
        const sqliteAvailable = label === '本机 PATH' && HAS_SQLITE;
        expect(schema.tier, label).toBe(sqliteAvailable ? 'execution' : 'structure');
        expect(reasons(schema), label).toEqual(sqliteAvailable ? [] : ['adapter-not-installed']);
      }
    } finally {
      process.env.PATH = savedPath;
    }
  });

  it('UT-S39-111: 多条留痕并存，留痕不改变受理结论', () => {
    const r = submit(minimalProject(roots, 'mysql'), 'CREATE', NEW_FILE, CONDITIONAL_A);
    expect(r.ok, r.message).toBe(true);
    expect(r.message).toBeUndefined();
    expect(r.bytesEqual).toBe(true);
    expect(reasons(r)).toEqual(['adapter-not-implemented', 'version-conditional-statements']);
    expect(r.degradation).toEqual(r.degradations![0]);
    for (const d of r.degradations!) expect(d.tier).toBe('structure');
  });
});

describe('S39 场景测试——真实 CLI 下同一份加列脚本的两种提交方式', () => {
  it('ST-S39-37: 真实 CLI：同一份加列脚本，新建可合并、替换建表文件被拒', () => {
    const schemaHash = sha256(Buffer.from(SCHEMA_SQL, 'utf8'));
    const lint = (root: string) => {
      const r = invoke(['change-lint', '--slug', SLUG, '--format', 'json'], root);
      return { status: r.status, data: JSON.parse(r.stdout.trim().split('\n').pop()!).data, raw: `${r.stdout}\n${r.stderr}` };
    };

    // 臂 A：作为新迁移文件
    const a = lintProject(roots, {
      dialect: 'postgresql', targets: { [SCHEMA]: SCHEMA_SQL },
      deltas: { 'database/migration-001-add-active.sql': `${marker('CREATE', MIGRATION)}${ADD_COLUMN}` },
    });
    const lintA = lint(a);
    expect(lintA.status, lintA.raw).toBe(0);
    expect(lintA.data.violations).toEqual([]);
    const mergeA = invoke(['merge', SLUG], a);
    expect(mergeA.status, `${mergeA.stdout}\n${mergeA.stderr}`).toBe(0);
    expect(existsSync(join(a, 'logos/changes', SLUG, 'SPEC_MERGED'))).toBe(true);
    expect(readFileSync(join(a, MIGRATION)).equals(Buffer.from(ADD_COLUMN, 'utf8'))).toBe(true);
    expect(sha256(readFileSync(join(a, SCHEMA)))).toBe(schemaHash);

    // 臂 B：同一份脚本整份替换建表文件
    const b = lintProject(roots, {
      dialect: 'postgresql', targets: { [SCHEMA]: SCHEMA_SQL },
      deltas: { 'database/schema.sql': `${marker('MODIFY', SCHEMA)}${ADD_COLUMN}` },
    });
    const lintB = lint(b);
    expect(lintB.status, lintB.raw).toBe(2);
    const violations = lintB.data.violations.filter((v: { code: string }) => v.code === 'non_markdown_delta_invalid');
    expect(violations).toHaveLength(1);
    expect(violations[0].message).toContain('新建独立的迁移文件');
    expect(violations[0].path).toContain('deltas/database/schema.sql');
    const mergeB = invoke(['merge', SLUG], b);
    expect(mergeB.status).not.toBe(0);
    expect(existsSync(join(b, 'logos/changes', SLUG, 'SPEC_MERGED'))).toBe(false);
    expect(sha256(readFileSync(join(b, SCHEMA)))).toBe(schemaHash);
  });
});
