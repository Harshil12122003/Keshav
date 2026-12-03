-- Migration 001: Permanent Member IDs, UUID Primary Keys, Soft Delete & Member Code Sequence
-- Non-destructive migration: preserves all existing people, attendance, and audit rows.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Ensure base tables exist (idempotent for fresh/test environments)
CREATE TABLE IF NOT EXISTS admins (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS people (
  id INTEGER PRIMARY KEY,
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attendance (
  id SERIAL PRIMARY KEY,
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE RESTRICT,
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE RESTRICT,
  attendance_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Present', 'Absent')),
  marked_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  marked_by INTEGER NOT NULL REFERENCES admins(id) ON DELETE RESTRICT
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

-- 2. Create atomic PostgreSQL sequence for permanent member_code numbering
CREATE SEQUENCE IF NOT EXISTS member_code_seq START WITH 1 INCREMENT BY 1 NO MAXVALUE CACHE 1;

DO $$
DECLARE
  max_num BIGINT;
BEGIN
  SELECT COALESCE(
    MAX(
      CASE
        WHEN person_code ~ '-[0-9]+$'
          THEN (regexp_replace(person_code, '^.*-([0-9]+)$', '\1'))::BIGINT
        ELSE 0
      END
    ),
    0
  )
  INTO max_num
  FROM people;

  PERFORM setval('member_code_seq', GREATEST(max_num, 0) + 1, false);
END $$;

-- 3. Add soft-delete columns to people
ALTER TABLE people ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE people ADD COLUMN IF NOT EXISTS deleted_by INTEGER REFERENCES admins(id) ON DELETE RESTRICT;

-- 4. Convert people.id from integer to UUID in-place (preserving legacy_id & all attendance FKs)
DO $$
DECLARE
  id_type TEXT;
BEGIN
  SELECT data_type INTO id_type
  FROM information_schema.columns
  WHERE table_schema = current_schema() AND table_name = 'people' AND column_name = 'id';

  IF id_type <> 'uuid' THEN
    ALTER TABLE people ADD COLUMN IF NOT EXISTS new_id UUID NOT NULL DEFAULT gen_random_uuid();
    ALTER TABLE people ADD COLUMN IF NOT EXISTS legacy_id INTEGER;
    UPDATE people SET legacy_id = id WHERE legacy_id IS NULL;

    ALTER TABLE attendance ADD COLUMN IF NOT EXISTS person_uuid UUID;
    UPDATE attendance a
    SET person_uuid = p.new_id
    FROM people p
    WHERE p.id = a.person_id AND a.person_uuid IS NULL;

    ALTER TABLE attendance DROP CONSTRAINT IF EXISTS attendance_person_id_fkey;
    ALTER TABLE attendance DROP CONSTRAINT IF EXISTS attendance_person_id_session_id_attendance_date_key;
    ALTER TABLE people DROP CONSTRAINT IF EXISTS people_pkey;

    ALTER TABLE people DROP COLUMN id;
    ALTER TABLE people RENAME COLUMN new_id TO id;
    ALTER TABLE people ADD PRIMARY KEY (id);

    ALTER TABLE attendance DROP COLUMN person_id;
    ALTER TABLE attendance RENAME COLUMN person_uuid TO person_id;
    ALTER TABLE attendance ALTER COLUMN person_id SET NOT NULL;
    ALTER TABLE attendance ADD CONSTRAINT attendance_person_id_fkey
      FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE RESTRICT;
  END IF;
END $$;

-- 5. Normalize date/timestamp columns on people
DO $$
DECLARE
  reg_type TEXT;
  crt_type TEXT;
BEGIN
  SELECT data_type INTO reg_type
  FROM information_schema.columns
  WHERE table_schema = current_schema() AND table_name = 'people' AND column_name = 'registration_date';

  IF reg_type = 'text' THEN
    ALTER TABLE people ALTER COLUMN registration_date TYPE DATE USING registration_date::date;
  END IF;

  SELECT data_type INTO crt_type
  FROM information_schema.columns
  WHERE table_schema = current_schema() AND table_name = 'people' AND column_name = 'created_at';

  IF crt_type = 'text' THEN
    ALTER TABLE people ALTER COLUMN created_at TYPE TIMESTAMPTZ USING created_at::timestamptz;
    ALTER TABLE people ALTER COLUMN updated_at TYPE TIMESTAMPTZ USING updated_at::timestamptz;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_people_code ON people(person_code);
CREATE INDEX IF NOT EXISTS idx_people_status ON people(status);
CREATE INDEX IF NOT EXISTS idx_people_deleted_at ON people(deleted_at);
