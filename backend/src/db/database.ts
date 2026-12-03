import { Pool, PoolClient, QueryResult, QueryResultRow, types } from 'pg';
import { runVersionedMigrations } from './migrator';

// Parse PostgreSQL int8 (COUNT/SUM/seq) and numeric (ROUND) as JS numbers
types.setTypeParser(20, (val) => (val === null ? null : Number.parseInt(val, 10)));
types.setTypeParser(1700, (val) => (val === null ? null : Number.parseFloat(val)));
// Keep DATE (1082) as 'YYYY-MM-DD' string without JS Date timezone shifts
types.setTypeParser(1082, (val) => val);

export type SqlParam = string | number | boolean | null | number[] | string[] | Date;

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
      throw new Error('DATABASE_URL environment variable is not set');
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
    await runVersionedMigrations(pool);
    initialized = true;
  }
  return pool;
}

export function resetDbInitCache(): void {
  initialized = false;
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

/**
 * Updates the prefix used ONLY for future member registrations.
 * Historical member_code values are permanent and never modified.
 */
export async function updatePersonPrefix(
  newPrefixRaw: string,
  executor: QueryExecutor = getPool()
): Promise<string> {
  const prefix = normalizePrefix(newPrefixRaw);
  await executor.query(
    "INSERT INTO app_settings (key, value) VALUES ('person_id_prefix', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
    [prefix]
  );
  return prefix;
}

/**
 * Atomically allocates the next permanent member code using PostgreSQL sequence `member_code_seq`.
 * Safe under concurrent registrations and never reuses deleted numbers.
 */
export async function allocateNextPersonCode(executor: QueryExecutor = getPool()): Promise<string> {
  const prefix = await getPersonPrefix(executor);
  const seqRow = await queryOne<{ seq: number }>(
    "SELECT nextval('member_code_seq') AS seq",
    [],
    executor
  );
  const nextNum = seqRow!.seq;
  return `${prefix}-${String(nextNum).padStart(3, '0')}`;
}

/**
 * Non-mutating preview of the next permanent member code for UI display.
 */
export async function peekNextPersonCode(executor: QueryExecutor = getPool()): Promise<string> {
  const prefix = await getPersonPrefix(executor);
  const seqRow = await queryOne<{ last_value: number; is_called: boolean }>(
    'SELECT last_value, is_called FROM member_code_seq',
    [],
    executor
  );
  const nextNum = seqRow ? (seqRow.is_called ? seqRow.last_value + 1 : seqRow.last_value) : 1;
  return `${prefix}-${String(nextNum).padStart(3, '0')}`;
}
