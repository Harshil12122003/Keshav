import { Pool, PoolClient, QueryResult, QueryResultRow, types } from 'pg';

// Parse PostgreSQL int8 (COUNT/SUM) and numeric (ROUND/AVG) as JS numbers
types.setTypeParser(20, (val) => (val === null ? null : Number.parseInt(val, 10)));
types.setTypeParser(1700, (val) => (val === null ? null : Number.parseFloat(val)));

export type SqlParam = string | number | boolean | null | number[] | string[];

export interface QueryExecutor {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: SqlParam[]
  ): Promise<QueryResult<T>>;
}

let poolInstance: Pool | null = null;
let initialized = false;

export function getPool(): Pool {
  if (!poolInstance) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL environment variable is not set in backend/.env');
    }

    const isLocal =
      connectionString.includes('localhost') || connectionString.includes('127.0.0.1');

    poolInstance = new Pool({
      connectionString,
      ssl: isLocal ? false : { rejectUnauthorized: false },
      max: process.env.VERCEL ? 3 : 10,
      idleTimeoutMillis: 30000,
    });
  }
  return poolInstance;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: SqlParam[] = [],
  executor: QueryExecutor = getPool()
): Promise<T[]> {
  const result = await executor.query<T>(text, params);
  return result.rows;
}

export async function queryOne<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: SqlParam[] = [],
  executor: QueryExecutor = getPool()
): Promise<T | undefined> {
  const result = await executor.query<T>(text, params);
  return result.rows[0];
}

export async function execute(
  text: string,
  params: SqlParam[] = [],
  executor: QueryExecutor = getPool()
): Promise<QueryResult> {
  return executor.query(text, params);
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function initDatabase(): Promise<Pool> {
  const pool = getPool();
  if (!initialized) {
    await runMigrations(pool);
    initialized = true;
  }
  return pool;
}

export async function runMigrations(executor: QueryExecutor = getPool()): Promise<void> {
  await executor.query(`
    CREATE TABLE IF NOT EXISTS admins (
      id SERIAL PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (NOW()::TEXT)
    );

    CREATE TABLE IF NOT EXISTS people (
      id SERIAL PRIMARY KEY,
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
      id SERIAL PRIMARY KEY,
      session_name TEXT NOT NULL UNIQUE,
      description TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id SERIAL PRIMARY KEY,
      person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE RESTRICT,
      session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE RESTRICT,
      attendance_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Present', 'Absent')),
      marked_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      marked_by INTEGER NOT NULL REFERENCES admins(id) ON DELETE RESTRICT,
      UNIQUE (person_id, session_id, attendance_date)
    );

    CREATE TABLE IF NOT EXISTS attendance_audit_logs (
      id SERIAL PRIMARY KEY,
      attendance_id INTEGER NOT NULL REFERENCES attendance(id) ON DELETE CASCADE,
      previous_status TEXT,
      new_status TEXT NOT NULL,
      changed_by INTEGER NOT NULL REFERENCES admins(id) ON DELETE RESTRICT,
      changed_at TEXT NOT NULL,
      change_reason TEXT
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    INSERT INTO app_settings (key, value)
    VALUES ('person_id_prefix', 'BAPS')
    ON CONFLICT (key) DO NOTHING;

    CREATE INDEX IF NOT EXISTS idx_people_code ON people(person_code);
    CREATE INDEX IF NOT EXISTS idx_people_status ON people(status);
    CREATE INDEX IF NOT EXISTS idx_attendance_date_session ON attendance(attendance_date, session_id);
    CREATE INDEX IF NOT EXISTS idx_attendance_person ON attendance(person_id);
    CREATE INDEX IF NOT EXISTS idx_audit_attendance_id ON attendance_audit_logs(attendance_id);
  `);
}

export async function getPersonPrefix(executor: QueryExecutor = getPool()): Promise<string> {
  const row = await queryOne<{ value: string }>(
    "SELECT value FROM app_settings WHERE key = 'person_id_prefix'",
    [],
    executor
  );
  return row?.value || 'BAPS';
}

export function normalizePrefix(raw: string): string {
  return raw.trim().replace(/-+$/, '').toUpperCase();
}

export async function renumberAllPeople(prefixOverride?: string): Promise<void> {
  const prefix = prefixOverride ? normalizePrefix(prefixOverride) : await getPersonPrefix();
  const people = await query<{ id: number }>(
    'SELECT id FROM people ORDER BY person_code ASC, id ASC'
  );

  const nowIso = new Date().toISOString();

  await withTransaction(async (client) => {
    // Two-pass update avoids transient UNIQUE constraint collisions
    for (let i = 0; i < people.length; i++) {
      await client.query('UPDATE people SET person_code = $1 WHERE id = $2', [
        `__TMP_${people[i].id}__`,
        people[i].id,
      ]);
    }
    for (let i = 0; i < people.length; i++) {
      const code = `${prefix}-${String(i + 1).padStart(3, '0')}`;
      await client.query('UPDATE people SET person_code = $1, updated_at = $2 WHERE id = $3', [
        code,
        nowIso,
        people[i].id,
      ]);
    }
  });
}

export async function updatePersonPrefix(newPrefixRaw: string): Promise<string> {
  const prefix = normalizePrefix(newPrefixRaw);
  const nowIso = new Date().toISOString();

  await withTransaction(async (client) => {
    await client.query(
      "INSERT INTO app_settings (key, value) VALUES ('person_id_prefix', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
      [prefix]
    );

    // Preserve each person's existing numeric suffix when changing series prefix
    const people = await query<{ id: number; person_code: string }>(
      'SELECT id, person_code FROM people ORDER BY person_code ASC, id ASC',
      [],
      client
    );

    for (let i = 0; i < people.length; i++) {
      await client.query('UPDATE people SET person_code = $1 WHERE id = $2', [
        `__TMP_${people[i].id}__`,
        people[i].id,
      ]);
    }
    for (let i = 0; i < people.length; i++) {
      const match = /-(\d+)$/.exec(people[i].person_code);
      const numStr = match ? match[1].padStart(3, '0') : String(i + 1).padStart(3, '0');
      await client.query('UPDATE people SET person_code = $1, updated_at = $2 WHERE id = $3', [
        `${prefix}-${numStr}`,
        nowIso,
        people[i].id,
      ]);
    }
  });

  return prefix;
}

export async function generateNextPersonCode(executor: QueryExecutor = getPool()): Promise<string> {
  const prefix = await getPersonPrefix(executor);
  const rows = await query<{ person_code: string }>('SELECT person_code FROM people', [], executor);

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
