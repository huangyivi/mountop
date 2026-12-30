import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { migrateAppearances } from './appearance.js';

export interface SqlDatabase {
  exec(sql: string): void;
  all<T>(sql: string, ...params: SQLInputValue[]): T[];
  get<T>(sql: string, ...params: SQLInputValue[]): T | undefined;
  run(sql: string, ...params: SQLInputValue[]): void;
}

export function openDatabase(path: string): SqlDatabase {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS employees (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      persona TEXT NOT NULL,
      style TEXT NOT NULL,
      background TEXT NOT NULL DEFAULT '',
      strengths TEXT NOT NULL DEFAULT '[]',
      system_prompt TEXT NOT NULL,
      appearance_seed INTEGER NOT NULL,
      role TEXT NOT NULL DEFAULT 'frontend',
      agent_kind TEXT NOT NULL DEFAULT 'chat',
      hired_at TEXT NOT NULL,
      fired_at TEXT
    );
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      brief TEXT NOT NULL DEFAULT '',
      folder TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS studio (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      peak INTEGER NOT NULL DEFAULT 0
    );
    INSERT OR IGNORE INTO studio (id, peak) VALUES (1, 0);
    `);
  ensureColumn(db, 'employees', 'role', "TEXT NOT NULL DEFAULT 'frontend'");
  ensureColumn(db, 'employees', 'background', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'employees', 'strengths', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'employees', 'appearance', 'TEXT');
  ensureColumn(db, 'employees', 'gender', 'TEXT');
  ensureColumn(db, 'projects', 'folder', "TEXT NOT NULL DEFAULT ''");
  db.exec(`
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      employee_id TEXT NOT NULL,
      role TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  ensureColumn(db, 'messages', 'attachments', 'TEXT');
  const sql: SqlDatabase = {
    exec(sql) {
      db.exec(sql);
    },
    all<T>(sql: string, ...params: SQLInputValue[]) {
      return db.prepare(sql).all(...params) as T[];
    },
    get<T>(sql: string, ...params: SQLInputValue[]) {
      return db.prepare(sql).get(...params) as T | undefined;
    },
    run(sql, ...params) {
      db.prepare(sql).run(...params);
    },
  };
  transaction(sql, () => migrateAppearances(sql));
  return sql;
}

export function transaction<T>(db: SqlDatabase, work: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!columns.some((item) => item.name === column))
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}
