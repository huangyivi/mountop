import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Bundle with the same TS/JSON resolution as the desktop main process.
const { outputFiles } = await build({
  stdin: {
    contents: `export {Office} from './electron/office.ts';export * from './server/appearance.ts'`,
    resolveDir: process.cwd(),
  },
  write: false,
  bundle: true,
  platform: 'node',
  format: 'esm',
});
const { Office, identity, combination, styleCandidates, migrateAppearances } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`
);
const candidate = (name) => ({
  name,
  appearanceSeed: 0,
  background: 'Bio',
  persona: 'Clear',
  style: 'Careful',
  strengths: ['UI', 'QA'],
  systemPrompt: 'Brief',
});

test('相同种子下批量生成仍有不同的形象，选人不会重算外观', () => {
  const profiles = Array.from({ length: 96 }, (_, i) => candidate(`Recruit ${i}`));
  const batch = styleCandidates(profiles, 'client', []);
  assert.equal(new Set(batch.map((e) => identity(e.appearance))).size, 96);
  assert.deepEqual(styleCandidates(profiles, 'client', []), batch);
  const office = new Office(':memory:', {});
  assert.deepEqual(office.hire(batch[2], 'client').appearance, batch[2].appearance);
  const [a, b, c] = batch;
  assert.throws(() => office.hireAll([a, b, c], 'client'), /已被录用/);
  assert.equal(office.employees().length, 1);
  const owners = styleCandidates(profiles.slice(0, 3), 'owner', []);
  assert.throws(() => office.hireAll(owners, 'owner'), /普通员工/);
  office.hire({ ...owners[1], name: 'New Lead' }, 'owner');
  assert.throws(() => office.hire(owners[0], 'owner'), /已经有/);
});

test('用完 294 套普通员工三件套后才复用部件组合，且仍能区分外观', () => {
  const batch = styleCandidates(
    Array.from({ length: 295 }, (_, i) => candidate(`Actor ${i}`)),
    'frontend',
    [],
  );
  assert.equal(new Set(batch.slice(0, 294).map((e) => combination(e.appearance))).size, 294);
  assert.equal(new Set(batch.map((e) => identity(e.appearance))).size, 295);
});

test('v1 整身键迁移为独立部件，二次读取不重抽', () => {
  const office = new Office(':memory:', {});
  const [profile] = styleCandidates([candidate('Ana')], 'qa', []);
  const hire = office.hire(profile, 'qa');
  office.db.run(
    'UPDATE employees SET appearance=? WHERE id=?',
    JSON.stringify({ version: 1, key: '48', hair: 6, skin: 1, fabric: 4 }),
    hire.id,
  );
  migrateAppearances(office.db);
  const expected = { version: 3, hairId: 4, topId: 8, pantsId: 1, hair: 6, skin: 1, fabric: 4, detailId: 0 };
  assert.deepEqual(office.employees()[0].appearance, expected);
  migrateAppearances(office.db);
  assert.deepEqual(office.employees()[0].appearance, expected);
});

test('性别不参与外观分配，独立编辑性别、肤色或配饰不改衣橱', () => {
  const office = new Office(':memory:', {});
  const profile = candidate('Sam');
  const options = ['女', '男', '非二元', '未注明'].map(
    (gender) => styleCandidates([{ ...profile, gender }], 'backend', [])[0],
  );
  assert.equal(new Set(options.map((p) => identity(p.appearance))).size, 1);
  const e = office.hire(options[0], 'backend');
  assert.equal(e.gender, '女');
  office.editIdentity(e.id, { gender: '男', appearance: e.appearance });
  assert.deepEqual(office.employees()[0].appearance, e.appearance);
  const look = { ...e.appearance, skin: 7, detailId: 3 };
  office.editIdentity(e.id, { gender: '男', appearance: look });
  assert.deepEqual(office.employees()[0], { ...e, gender: '男', appearance: look });
  for (const invalid of [{ skin: 8 }, { skin: -1 }, { detailId: 7 }, { detailId: 1.5 }]) {
    assert.throws(
      () => office.editIdentity(e.id, { gender: '女', appearance: { ...look, ...invalid } }),
      /无效/,
    );
  }
  assert.equal(office.employees()[0].gender, '男');
});

test('v2 显式性别与外观原样延续；未填写时不从发型或姓名猜测', () => {
  const office = new Office(':memory:', {});
  const old = { version: 2, hairId: 8, topId: 5, pantsId: 3, hair: 2, skin: 4, fabric: 5 };
  for (const [i, gender] of ['非二元', null, '男'].entries()) {
    office.db.run(
      `INSERT INTO employees(id,name,gender,persona,style,system_prompt,appearance_seed,appearance,hired_at)
    VALUES(?,?,?,'','','',0,?,'1')`,
      String(i),
      `Sam ${i}`,
      gender,
      JSON.stringify({ ...old, gender: i === 2 ? '女' : undefined }),
    );
  }
  migrateAppearances(office.db);
  migrateAppearances(office.db);
  const staff = office.employees();
  assert.deepEqual(
    staff.map((e) => e.gender),
    ['非二元', '未注明', '男'],
  );
  assert.deepEqual(staff[0].appearance, { ...old, version: 3, detailId: 2 });
});

test('老库首次补录后按 id 冻结，重命名、换位、进出公司不会改变其他人的形象', () => {
  const root = mkdtempSync(join(tmpdir(), 'mt-legacy-'));
  try {
    const file = join(root, 'legacy.db'),
      old = new DatabaseSync(file);
    old.exec(`CREATE TABLE employees(id TEXT PRIMARY KEY,name TEXT,appearance_seed INTEGER,hired_at TEXT,fired_at TEXT,persona TEXT,style TEXT,system_prompt TEXT,agent_kind TEXT);
      INSERT INTO employees VALUES('a','First',0,'1',NULL,'','','','chat'),('b','Second',0,'2',NULL,'','','','chat')`);
    old.close();
    const office = new Office(file, {});
    const [a, b] = office.employees();
    assert.notDeepEqual(a.appearance, b.appearance);
    office.db.run("UPDATE employees SET name='Renamed', hired_at='0' WHERE id='b'");
    office.fire('a');
    const next = new Office(file, {}).employees();
    assert.equal(next.length, 1);
    assert.equal(next[0].id, 'b');
    assert.deepEqual(next[0].appearance, b.appearance);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
