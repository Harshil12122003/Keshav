import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(__dirname, '../../data');
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'baps_attendance.db');

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    dbInstance = new DatabaseSync(DB_PATH);
    dbInstance.exec('PRAGMA journal_mode = WAL;');
    dbInstance.exec('PRAGMA foreign_keys = ON;');
    runMigrations(dbInstance);
  }
  return dbInstance;
}

export function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS people (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      person_code TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      mobile_number TEXT,
      address TEXT,
      registration_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Active', 'Inactive')) DEFAULT 'Active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_name TEXT NOT NULL UNIQUE,
      description TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      person_id INTEGER NOT NULL,
      session_id INTEGER NOT NULL,
      attendance_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Present', 'Absent')),
      marked_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      marked_by INTEGER NOT NULL,
      FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE RESTRICT,
      FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE RESTRICT,
      FOREIGN KEY (marked_by) REFERENCES admins(id) ON DELETE RESTRICT,
      UNIQUE (person_id, session_id, attendance_date)
    );

    CREATE TABLE IF NOT EXISTS attendance_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      attendance_id INTEGER NOT NULL,
      previous_status TEXT,
      new_status TEXT NOT NULL,
      changed_by INTEGER NOT NULL,
      changed_at TEXT NOT NULL,
      change_reason TEXT,
      FOREIGN KEY (attendance_id) REFERENCES attendance(id) ON DELETE CASCADE,
      FOREIGN KEY (changed_by) REFERENCES admins(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    INSERT OR IGNORE INTO app_settings (key, value) VALUES ('person_id_prefix', 'BAPS');

    CREATE INDEX IF NOT EXISTS idx_people_code ON people(person_code);
    CREATE INDEX IF NOT EXISTS idx_people_status ON people(status);
    CREATE INDEX IF NOT EXISTS idx_attendance_date_session ON attendance(attendance_date, session_id);
    CREATE INDEX IF NOT EXISTS idx_attendance_person ON attendance(person_id);
    CREATE INDEX IF NOT EXISTS idx_audit_attendance_id ON attendance_audit_logs(attendance_id);
  `);
}

export function getPersonPrefix(db: DatabaseSync): string {
  const row = db
    .prepare("SELECT value FROM app_settings WHERE key = 'person_id_prefix'")
    .get() as { value: string } | undefined;
  return row?.value || 'BAPS';
}

export function normalizePrefix(raw: string): string {
  return raw.trim().replace(/-+$/, '').toUpperCase();
}

export function renumberAllPeople(db: DatabaseSync, prefixOverride?: string): void {
  const prefix = prefixOverride ? normalizePrefix(prefixOverride) : getPersonPrefix(db);
  const people = db
    .prepare('SELECT id FROM people ORDER BY person_code ASC, id ASC')
    .all() as { id: number }[];

  const nowIso = new Date().toISOString();
  const tempStmt = db.prepare('UPDATE people SET person_code = ? WHERE id = ?');
  const finalStmt = db.prepare('UPDATE people SET person_code = ?, updated_at = ? WHERE id = ?');

  db.exec('BEGIN TRANSACTION;');
  try {
    // Two-pass update avoids transient UNIQUE constraint collisions
    for (let i = 0; i < people.length; i++) {
      tempStmt.run(`__TMP_${people[i].id}__`, people[i].id);
    }
    for (let i = 0; i < people.length; i++) {
      const code = `${prefix}-${String(i + 1).padStart(3, '0')}`;
      finalStmt.run(code, nowIso, people[i].id);
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function updatePersonPrefix(db: DatabaseSync, newPrefixRaw: string): string {
  const prefix = normalizePrefix(newPrefixRaw);
  db.prepare(
    "INSERT INTO app_settings (key, value) VALUES ('person_id_prefix', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  ).run(prefix);

  // Preserve each person's existing numeric suffix when changing series prefix
  const people = db
    .prepare('SELECT id, person_code FROM people ORDER BY person_code ASC, id ASC')
    .all() as { id: number; person_code: string }[];

  const nowIso = new Date().toISOString();
  const tempStmt = db.prepare('UPDATE people SET person_code = ? WHERE id = ?');
  const finalStmt = db.prepare('UPDATE people SET person_code = ?, updated_at = ? WHERE id = ?');

  db.exec('BEGIN TRANSACTION;');
  try {
    for (let i = 0; i < people.length; i++) {
      tempStmt.run(`__TMP_${people[i].id}__`, people[i].id);
    }
    for (let i = 0; i < people.length; i++) {
      const match = /-(\d+)$/.exec(people[i].person_code);
      const numStr = match ? match[1].padStart(3, '0') : String(i + 1).padStart(3, '0');
      finalStmt.run(`${prefix}-${numStr}`, nowIso, people[i].id);
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  return prefix;
}

export function generateNextPersonCode(db: DatabaseSync): string {
  const prefix = getPersonPrefix(db);
  const rows = db
    .prepare('SELECT person_code FROM people')
    .all() as { person_code: string }[];

  let maxNum = 0;
  for (const row of rows) {
    const match = /-(\d+)$/.exec(row.person_code);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  const next = maxNum + 1;
  return `${prefix}-${String(next).padStart(3, '0')}`;
}
