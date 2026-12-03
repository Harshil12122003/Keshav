import 'dotenv/config';
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { getPool, initDatabase, resetDbInitCache } from '../db/database';
import { seedDatabase } from '../db/seed';
import app from '../server';

const TEST_SCHEMA = `test_sabha_${Date.now()}`;
let server: http.Server;
let baseUrl = '';
let authCookie = '';
let weeklySessionId = 1;

async function api<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<{ status: number; data: T }> {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(authCookie ? { Cookie: authCookie } : {}),
      ...(options.headers || {}),
    },
  });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.SEED_SAMPLE_DATA = 'false';

  const pool = getPool();
  await pool.query(`CREATE SCHEMA ${TEST_SCHEMA}`);
  pool.on('connect', (client) => {
    client.query(`SET search_path TO ${TEST_SCHEMA}, public`).catch(() => {});
  });
  // Ensure existing idle clients also use the test schema
  const c = await pool.connect();
  await c.query(`SET search_path TO ${TEST_SCHEMA}, public`);
  c.release();

  resetDbInitCache();
  await initDatabase();
  await seedDatabase();

  server = app.listen(0);
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Failed to bind test server');
  baseUrl = `http://127.0.0.1:${addr.port}`;

  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: process.env.ADMIN_USERNAME || 'admin@baps.org',
      password: process.env.ADMIN_PASSWORD || 'BapsAdmin@2026',
    }),
  });
  assert.equal(loginRes.status, 200);
  const setCookie = loginRes.headers.get('set-cookie');
  assert.ok(setCookie, 'Expected auth cookie on login');
  authCookie = setCookie.split(';')[0];

  const sessRes = await api<{ sessions: Array<{ id: number; session_name: string }> }>('/api/sessions');
  assert.equal(sessRes.status, 200);
  weeklySessionId = sessRes.data.sessions[0].id;
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  const pool = getPool();
  await pool.query(`DROP SCHEMA IF EXISTS ${TEST_SCHEMA} CASCADE`);
  await pool.end();
});

describe('Permanent Member ID System', () => {
  it('assigns sequential IDs, never reuses deleted IDs, and handles concurrent registrations', async () => {
    const r1 = await api<{ person: { id: string; person_code: string } }>('/api/people', {
      method: 'POST',
      body: JSON.stringify({ full_name: 'Member One', registration_date: '2026-11-01' }),
    });
    assert.equal(r1.status, 201);
    assert.equal(r1.data.person.person_code, 'BAPS-001');

    const r2 = await api<{ person: { id: string; person_code: string } }>('/api/people', {
      method: 'POST',
      body: JSON.stringify({ full_name: 'Member Two', registration_date: '2026-11-01' }),
    });
    assert.equal(r2.status, 201);
    assert.equal(r2.data.person.person_code, 'BAPS-002');

    // Soft-delete BAPS-002
    const delRes = await api(`/api/people/${r2.data.person.id}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);

    // Next member must be BAPS-003 (never reuse BAPS-002, never renumber BAPS-001)
    const r3 = await api<{ person: { id: string; person_code: string } }>('/api/people', {
      method: 'POST',
      body: JSON.stringify({ full_name: 'Member Three', registration_date: '2026-11-01' }),
    });
    assert.equal(r3.status, 201);
    assert.equal(r3.data.person.person_code, 'BAPS-003');

    // Simultaneous registrations
    const concurrent = await Promise.all(
      [1, 2, 3, 4, 5].map((n) =>
        api<{ person: { person_code: string } }>('/api/people', {
          method: 'POST',
          body: JSON.stringify({ full_name: `Concurrent ${n}`, registration_date: '2026-11-01' }),
        })
      )
    );
    const codes = concurrent.map((c) => {
      assert.equal(c.status, 201);
      return c.data.person.person_code;
    });
    assert.equal(new Set(codes).size, 5, 'All concurrent registrations must have unique codes');

    // Changing prefix must NOT modify existing BAPS-001
    const prefRes = await api('/api/settings/person-prefix', {
      method: 'PUT',
      body: JSON.stringify({ prefix: 'KP' }),
    });
    assert.equal(prefRes.status, 200);

    const checkOne = await api<{ person: { person_code: string } }>(
      `/api/people/${r1.data.person.id}`
    );
    assert.equal(checkOne.data.person.person_code, 'BAPS-001');
  });
});

describe('Event Management, Attendance & Audit Trail', () => {
  it('supports variable dates/times, multiple events on one date, cancellation, and audit logging', async () => {
    const e1 = await api<{ event: { id: string } }>('/api/events', {
      method: 'POST',
      body: JSON.stringify({
        session_id: weeklySessionId,
        event_name: 'Weekly Sabha Morning',
        event_date: '2026-12-06',
        start_time: '09:00',
        end_time: '11:00',
      }),
    });
    assert.equal(e1.status, 201);

    // Edit date/time before completion
    const editE1 = await api<{ event: { start_time: string } }>(`/api/events/${e1.data.event.id}`, {
      method: 'PUT',
      body: JSON.stringify({ start_time: '10:00' }),
    });
    assert.equal(editE1.status, 200);
    assert.ok(editE1.data.event.start_time.startsWith('10:00'));

    // Second event on same date, then cancel it
    const e2 = await api<{ event: { id: string } }>('/api/events', {
      method: 'POST',
      body: JSON.stringify({
        session_id: weeklySessionId,
        event_name: 'Cancelled Evening Sabha',
        event_date: '2026-12-06',
        start_time: '19:00',
      }),
    });
    assert.equal(e2.status, 201);

    const cancelRes = await api(`/api/events/${e2.data.event.id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Hall maintenance' }),
    });
    assert.equal(cancelRes.status, 200);

    const ppl = await api<{ people: Array<{ id: string }> }>('/api/people?status=Active');
    const personId = ppl.data.people[0].id;

    // Prevent attendance on cancelled event
    const badMark = await api('/api/attendance', {
      method: 'POST',
      body: JSON.stringify({ person_id: personId, event_id: e2.data.event.id, status: 'Present' }),
    });
    assert.equal(badMark.status, 400);

    // Prevent completing cancelled event
    const badComplete = await api(`/api/events/${e2.data.event.id}/complete`, { method: 'POST' });
    assert.equal(badComplete.status, 400);

    // Mark Present then correct to Absent and verify audit log
    const markRes = await api<{ record: { id: number } }>('/api/attendance', {
      method: 'POST',
      body: JSON.stringify({ person_id: personId, event_id: e1.data.event.id, status: 'Present' }),
    });
    assert.equal(markRes.status, 201);

    const corrRes = await api(`/api/attendance/${markRes.data.record.id}`, {
      method: 'PUT',
      body: JSON.stringify({ status: 'Absent', change_reason: 'Marked wrong person' }),
    });
    assert.equal(corrRes.status, 200);

    const auditRes = await api<{ logs: Array<{ previous_status: string; new_status: string; change_reason: string }> }>(
      `/api/attendance/${markRes.data.record.id}/audit`
    );
    assert.equal(auditRes.status, 200);
    assert.equal(auditRes.data.logs.length, 1);
    assert.equal(auditRes.data.logs[0].previous_status, 'Present');
    assert.equal(auditRes.data.logs[0].new_status, 'Absent');
    assert.equal(auditRes.data.logs[0].change_reason, 'Marked wrong person');

    // Duplicate (person_id, event_id) rejected by DB unique constraint
    const pool = getPool();
    await assert.rejects(
      pool.query(
        `INSERT INTO attendance (person_id, event_id, status, marked_by) VALUES ($1, $2, 'Present', 1)`,
        [personId, e1.data.event.id]
      )
    );
  });
});

describe('Four Consecutive Absence Automation & Edge Cases', () => {
  it('enforces 4-absence rule only across eligible completed events and supports reactivation + reconciliation', async () => {
    // Register a fresh member registered on 2026-12-10
    const memRes = await api<{ person: { id: string; person_code: string } }>('/api/people', {
      method: 'POST',
      body: JSON.stringify({ full_name: 'Absence Test Member', registration_date: '2026-12-10' }),
    });
    assert.equal(memRes.status, 201);
    const memberId = memRes.data.person.id;

    // Event BEFORE registration_date (2026-12-08) -> member must be excluded on completion
    const preEvt = await api<{ event: { id: string } }>('/api/events', {
      method: 'POST',
      body: JSON.stringify({
        session_id: weeklySessionId,
        event_name: 'Pre-registration Sabha',
        event_date: '2026-12-08',
      }),
    });
    await api(`/api/events/${preEvt.data.event.id}/complete`, { method: 'POST' });

    // Non-eligible event (counts_for_absence = false) -> must not count
    const nonElig = await api<{ event: { id: string } }>('/api/events', {
      method: 'POST',
      body: JSON.stringify({
        session_id: weeklySessionId,
        event_name: 'Optional Gathering',
        event_date: '2026-12-11',
        counts_for_absence: false,
      }),
    });
    await api(`/api/events/${nonElig.data.event.id}/complete`, { method: 'POST' });

    // Uncompleted event -> must not count
    await api('/api/events', {
      method: 'POST',
      body: JSON.stringify({
        session_id: weeklySessionId,
        event_name: 'Uncompleted Sabha',
        event_date: '2026-12-12',
      }),
    });

    // 3 eligible completed events (including 2 on same date 2026-12-13) -> member remains Active
    const eligDates = [
      { name: 'Sabha A', date: '2026-12-13', time: '09:00' },
      { name: 'Sabha B', date: '2026-12-13', time: '18:00' },
      { name: 'Sabha C', date: '2026-12-14', time: '19:00' },
    ];
    for (const ev of eligDates) {
      const created = await api<{ event: { id: string } }>('/api/events', {
        method: 'POST',
        body: JSON.stringify({
          session_id: weeklySessionId,
          event_name: ev.name,
          event_date: ev.date,
          start_time: ev.time,
        }),
      });
      const comp = await api<{ auto_deactivated_codes: string[] }>(
        `/api/events/${created.data.event.id}/complete`,
        { method: 'POST' }
      );
      assert.equal(comp.status, 200);
      assert.ok(!comp.data.auto_deactivated_codes.includes(memRes.data.person.person_code));
    }

    const afterThree = await api<{ person: { status: string } }>(`/api/people/${memberId}`);
    assert.equal(afterThree.data.person.status, 'Active');

    // 4th eligible completed event -> member becomes Inactive
    const fourth = await api<{ event: { id: string } }>('/api/events', {
      method: 'POST',
      body: JSON.stringify({
        session_id: weeklySessionId,
        event_name: 'Sabha D',
        event_date: '2026-12-15',
        start_time: '19:00',
      }),
    });
    const compFourth = await api<{ auto_deactivated_codes: string[] }>(
      `/api/events/${fourth.data.event.id}/complete`,
      { method: 'POST' }
    );
    assert.equal(compFourth.status, 200);
    assert.ok(compFourth.data.auto_deactivated_codes.includes(memRes.data.person.person_code));

    // Idempotent duplicate complete call
    const dupComp = await api<{ already_completed: boolean; auto_marked_absent: number }>(
      `/api/events/${fourth.data.event.id}/complete`,
      { method: 'POST' }
    );
    assert.equal(dupComp.status, 200);
    assert.equal(dupComp.data.already_completed, true);
    assert.equal(dupComp.data.auto_marked_absent, 0);

    // Verify status history recorded AUTOMATIC deactivation
    const hist = await api<{
      status_history: Array<{ trigger_type: string; new_status: string; reason: string }>;
    }>(`/api/people/${memberId}/history`);
    assert.ok(
      hist.data.status_history.some(
        (h) =>
          h.trigger_type === 'AUTOMATIC' &&
          h.new_status === 'Inactive' &&
          h.reason === 'Four consecutive eligible Sabha absences'
      )
    );

    // Correcting 4th event attendance to Present returns reconciliation note without silent reactivation
    const attList = await api<{ records: Array<{ id: number }> }>(
      `/api/attendance?eventId=${fourth.data.event.id}&personId=${memberId}`
    );
    const attId = attList.data.records[0].id;
    const corr = await api<{ reconciliation_notes: Array<{ person_code: string }> }>(
      `/api/attendance/${attId}`,
      {
        method: 'PUT',
        body: JSON.stringify({ status: 'Present', change_reason: 'Admin verified presence' }),
      }
    );
    assert.equal(corr.status, 200);
    assert.equal(corr.data.reconciliation_notes.length, 1);

    // Manual reactivation works and preserves attendance history
    const reactRes = await api<{ person: { status: string } }>(
      `/api/people/${memberId}/reactivate`,
      {
        method: 'POST',
        body: JSON.stringify({ reason: 'Confirmed active participation' }),
      }
    );
    assert.equal(reactRes.status, 200);
    assert.equal(reactRes.data.person.status, 'Active');
  });
});

describe('Production Migration Integrity', () => {
  it('preserves existing production records in public schema', async () => {
    const pool = getPool();
    const res = await pool.query<{ cnt: number }>(
      'SELECT COUNT(*)::int AS cnt FROM public.people WHERE deleted_at IS NULL'
    );
    assert.ok(res.rows[0].cnt >= 1, 'Production public.people record must remain intact');

    const attRes = await pool.query<{ cnt: number }>(
      'SELECT COUNT(*)::int AS cnt FROM public.attendance WHERE event_id IS NOT NULL'
    );
    assert.ok(attRes.rows[0].cnt >= 2, 'Production public.attendance records must be linked to sabha_events');
  });
});
