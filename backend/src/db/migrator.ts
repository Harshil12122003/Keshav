import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';

export interface MigrationDef {
  version: string;
  name: string;
  filename: string;
}

const MIGRATIONS: MigrationDef[] = [
  {
    version: '001',
    name: 'permanent_member_ids',
    filename: '001_permanent_member_ids.sql',
  },
  {
    version: '002',
    name: 'sabha_events_and_audit',
    filename: '002_sabha_events_and_audit.sql',
  },
  {
    version: '003',
    name: 'attendance_events_and_timestamps',
    filename: '003_attendance_events_and_timestamps.sql',
  },
];

function loadMigrationSql(filename: string): string {
  const candidates = [
    path.resolve(__dirname, 'migrations', filename),
    path.resolve(process.cwd(), 'src', 'db', 'migrations', filename),
    path.resolve(process.cwd(), 'backend', 'src', 'db', 'migrations', filename),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return fs.readFileSync(candidate, 'utf8');
    }
  }

  throw new Error(`Migration SQL file not found: ${filename}`);
}

export async function runVersionedMigrations(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const appliedRes = await pool.query<{ version: string }>(
    'SELECT version FROM schema_migrations'
  );
  const applied = new Set(appliedRes.rows.map((r) => r.version));

  for (const m of MIGRATIONS) {
    if (applied.has(m.version)) continue;

    const sql = loadMigrationSql(m.filename);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query(
        'INSERT INTO schema_migrations (version, name) VALUES ($1, $2)',
        [m.version, m.name]
      );
      await client.query('COMMIT');
      console.log(`[Migration] Applied ${m.version}_${m.name}`);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}
