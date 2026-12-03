-- Migration 002: Sabha Events, Member Status History, and Event Audit Logs

CREATE TABLE IF NOT EXISTS sabha_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE RESTRICT,
  event_name TEXT NOT NULL,
  event_date DATE NOT NULL,
  start_time TIME,
  end_time TIME,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  status TEXT NOT NULL CHECK (status IN ('Scheduled', 'In Progress', 'Completed', 'Cancelled')) DEFAULT 'Scheduled',
  counts_for_absence BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  completed_by INTEGER REFERENCES admins(id) ON DELETE RESTRICT,
  cancelled_at TIMESTAMPTZ,
  cancelled_by INTEGER REFERENCES admins(id) ON DELETE RESTRICT,
  cancel_reason TEXT
);

CREATE TABLE IF NOT EXISTS person_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id UUID NOT NULL REFERENCES people(id) ON DELETE RESTRICT,
  previous_status TEXT CHECK (previous_status IN ('Active', 'Inactive')),
  new_status TEXT NOT NULL CHECK (new_status IN ('Active', 'Inactive')),
  reason TEXT NOT NULL,
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('AUTOMATIC', 'MANUAL')),
  changed_by INTEGER REFERENCES admins(id) ON DELETE RESTRICT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS event_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES sabha_events(id) ON DELETE RESTRICT,
  action TEXT NOT NULL,
  previous_status TEXT,
  new_status TEXT,
  changed_by INTEGER NOT NULL REFERENCES admins(id) ON DELETE RESTRICT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reason TEXT,
  metadata JSONB
);

CREATE INDEX IF NOT EXISTS idx_sabha_events_date_status ON sabha_events(event_date DESC, status);
CREATE INDEX IF NOT EXISTS idx_sabha_events_session ON sabha_events(session_id);
CREATE INDEX IF NOT EXISTS idx_person_status_history_person ON person_status_history(person_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_event_audit_logs_event ON event_audit_logs(event_id, changed_at DESC);
