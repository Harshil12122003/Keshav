-- Migration 003: Link Attendance to Sabha Events, Backfill Historical Events, Normalize Timestamps

ALTER TABLE attendance ADD COLUMN IF NOT EXISTS event_id UUID REFERENCES sabha_events(id) ON DELETE RESTRICT;

-- Backfill historical sabha_events from legacy (session_id, attendance_date) pairs
-- Assumption: Legacy rows did not record event start/end times or completion actor, so they remain NULL.
DO $$
DECLARE
  has_legacy_cols BOOLEAN;
  grp RECORD;
  new_event_id UUID;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'attendance' AND column_name = 'session_id'
  ) INTO has_legacy_cols;

  IF has_legacy_cols THEN
    FOR grp IN
      SELECT DISTINCT
        a.session_id,
        a.attendance_date::date AS evt_date,
        s.session_name
      FROM attendance a
      JOIN sessions s ON s.id = a.session_id
      WHERE a.event_id IS NULL AND a.session_id IS NOT NULL AND a.attendance_date IS NOT NULL
    LOOP
      SELECT id INTO new_event_id
      FROM sabha_events
      WHERE session_id = grp.session_id
        AND event_date = grp.evt_date
      ORDER BY created_at ASC
      LIMIT 1;

      IF new_event_id IS NULL THEN
        INSERT INTO sabha_events (
          session_id,
          event_name,
          event_date,
          start_time,
          end_time,
          timezone,
          status,
          counts_for_absence,
          created_at,
          updated_at
        )
        VALUES (
          grp.session_id,
          grp.session_name,
          grp.evt_date,
          NULL,
          NULL,
          'Asia/Kolkata',
          'Completed',
          TRUE,
          NOW(),
          NOW()
        )
        RETURNING id INTO new_event_id;
      END IF;

      UPDATE attendance
      SET event_id = new_event_id
      WHERE session_id = grp.session_id
        AND attendance_date::date = grp.evt_date
        AND event_id IS NULL;
    END LOOP;

    -- Keep legacy columns nullable for backward rollback safety
    ALTER TABLE attendance ALTER COLUMN session_id DROP NOT NULL;
    ALTER TABLE attendance ALTER COLUMN attendance_date DROP NOT NULL;
  END IF;
END $$;

-- Resolve any duplicate (person_id, event_id) before adding UNIQUE constraint (keep latest row)
DELETE FROM attendance a
USING attendance b
WHERE a.person_id = b.person_id
  AND a.event_id = b.event_id
  AND a.id < b.id;

ALTER TABLE attendance ALTER COLUMN event_id SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'attendance_person_id_event_id_key'
      AND conrelid = 'attendance'::regclass
  ) THEN
    ALTER TABLE attendance ADD CONSTRAINT attendance_person_id_event_id_key UNIQUE (person_id, event_id);
  END IF;
END $$;

-- Normalize timestamps to TIMESTAMPTZ
DO $$
DECLARE
  att_marked_type TEXT;
  audit_changed_type TEXT;
  adm_created_type TEXT;
  sess_created_type TEXT;
BEGIN
  SELECT data_type INTO att_marked_type
  FROM information_schema.columns
  WHERE table_schema = current_schema() AND table_name = 'attendance' AND column_name = 'marked_at';
  IF att_marked_type = 'text' THEN
    ALTER TABLE attendance ALTER COLUMN marked_at TYPE TIMESTAMPTZ USING marked_at::timestamptz;
    ALTER TABLE attendance ALTER COLUMN updated_at TYPE TIMESTAMPTZ USING updated_at::timestamptz;
  END IF;

  SELECT data_type INTO audit_changed_type
  FROM information_schema.columns
  WHERE table_schema = current_schema() AND table_name = 'attendance_audit_logs' AND column_name = 'changed_at';
  IF audit_changed_type = 'text' THEN
    ALTER TABLE attendance_audit_logs ALTER COLUMN changed_at TYPE TIMESTAMPTZ USING changed_at::timestamptz;
  END IF;

  SELECT data_type INTO adm_created_type
  FROM information_schema.columns
  WHERE table_schema = current_schema() AND table_name = 'admins' AND column_name = 'created_at';
  IF adm_created_type = 'text' THEN
    ALTER TABLE admins ALTER COLUMN created_at DROP DEFAULT;
    ALTER TABLE admins ALTER COLUMN created_at TYPE TIMESTAMPTZ USING created_at::timestamptz;
    ALTER TABLE admins ALTER COLUMN created_at SET DEFAULT NOW();
  END IF;

  SELECT data_type INTO sess_created_type
  FROM information_schema.columns
  WHERE table_schema = current_schema() AND table_name = 'sessions' AND column_name = 'created_at';
  IF sess_created_type = 'text' THEN
    ALTER TABLE sessions ALTER COLUMN created_at DROP DEFAULT;
    ALTER TABLE sessions ALTER COLUMN created_at TYPE TIMESTAMPTZ USING created_at::timestamptz;
    ALTER TABLE sessions ALTER COLUMN created_at SET DEFAULT NOW();
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_attendance_event ON attendance(event_id);
CREATE INDEX IF NOT EXISTS idx_attendance_person ON attendance(person_id);
CREATE INDEX IF NOT EXISTS idx_audit_attendance_id ON attendance_audit_logs(attendance_id);
