import { Router, Response } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { autoDeactivateAbsentMembers, autoMarkRemainingAbsent } from '../services/autoAbsent';
import { getTodayKolkataDate } from '../utils/time';

const router = Router();
router.use(requireAuth);

const markAttendanceSchema = z.object({
  person_id: z.number().int().positive(),
  session_id: z.number().int().positive(),
  attendance_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.enum(['Present', 'Absent']),
  change_reason: z.string().trim().max(255).optional(),
});

const updateAttendanceSchema = z.object({
  status: z.enum(['Present', 'Absent']),
  change_reason: z.string().trim().max(255).optional(),
});

const bulkAttendanceSchema = z.object({
  person_ids: z.array(z.number().int().positive()).min(1, 'At least one person must be selected'),
  session_id: z.number().int().positive(),
  attendance_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.enum(['Present', 'Absent']),
  change_reason: z.string().trim().max(255).optional(),
});

router.get('/', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';
  const startDate = typeof req.query.startDate === 'string' ? req.query.startDate.trim() : '';
  const endDate = typeof req.query.endDate === 'string' ? req.query.endDate.trim() : '';
  const sessionId = req.query.sessionId ? Number(req.query.sessionId) : null;
  const personId = req.query.personId ? Number(req.query.personId) : null;
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (date) {
    conditions.push('a.attendance_date = ?');
    params.push(date);
  }
  if (startDate) {
    conditions.push('a.attendance_date >= ?');
    params.push(startDate);
  }
  if (endDate) {
    conditions.push('a.attendance_date <= ?');
    params.push(endDate);
  }
  if (sessionId && Number.isInteger(sessionId)) {
    conditions.push('a.session_id = ?');
    params.push(sessionId);
  }
  if (personId && Number.isInteger(personId)) {
    conditions.push('a.person_id = ?');
    params.push(personId);
  }
  if (status === 'Present' || status === 'Absent') {
    conditions.push('a.status = ?');
    params.push(status);
  }
  if (search) {
    conditions.push('(LOWER(p.person_code) LIKE LOWER(?) OR LOWER(p.full_name) LIKE LOWER(?))');
    const like = `%${search}%`;
    params.push(like, like);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const records = db
    .prepare(
      `SELECT
         a.id,
         a.person_id,
         p.person_code,
         p.full_name,
         p.status as person_status,
         a.session_id,
         s.session_name,
         a.attendance_date,
         a.status,
         a.marked_at,
         a.updated_at,
         a.marked_by,
         adm.username as marked_by_username,
         (SELECT COUNT(*) FROM attendance_audit_logs l WHERE l.attendance_id = a.id) as audit_count
       FROM attendance a
       JOIN people p ON p.id = a.person_id
       JOIN sessions s ON s.id = a.session_id
       JOIN admins adm ON adm.id = a.marked_by
       ${whereClause}
       ORDER BY a.attendance_date DESC, a.marked_at DESC, p.person_code ASC`
    )
    .all(...params);

  res.json({ records });
});

router.get('/today', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const date =
    typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : getTodayKolkataDate();

  if (date < getTodayKolkataDate()) {
    autoMarkRemainingAbsent(db);
  }

  let sessionId = req.query.sessionId ? Number(req.query.sessionId) : null;
  let session: { id: number; session_name: string; description: string | null } | undefined;

  if (sessionId && Number.isInteger(sessionId)) {
    session = db.prepare('SELECT id, session_name, description FROM sessions WHERE id = ?').get(sessionId) as
      | { id: number; session_name: string; description: string | null }
      | undefined;
  }
  if (!session) {
    session = db.prepare('SELECT id, session_name, description FROM sessions ORDER BY id ASC LIMIT 1').get() as
      | { id: number; session_name: string; description: string | null }
      | undefined;
    sessionId = session?.id ?? null;
  }

  const totalRegistered = (
    db.prepare('SELECT COUNT(*) as cnt FROM people').get() as { cnt: number }
  ).cnt;

  const activePeople = db
    .prepare(
      `SELECT
         p.id as person_id,
         p.person_code,
         p.full_name,
         p.mobile_number,
         a.id as attendance_id,
         a.status as attendance_status,
         a.marked_at,
         a.updated_at
       FROM people p
       LEFT JOIN attendance a
         ON a.person_id = p.id AND a.attendance_date = ? AND a.session_id = ?
       WHERE p.status = 'Active'
       ORDER BY p.person_code ASC`
    )
    .all(date, sessionId ?? -1) as {
    person_id: number;
    person_code: string;
    full_name: string;
    mobile_number: string | null;
    attendance_id: number | null;
    attendance_status: 'Present' | 'Absent' | null;
    marked_at: string | null;
    updated_at: string | null;
  }[];

  let presentCount = 0;
  let absentCount = 0;
  for (const row of activePeople) {
    if (row.attendance_status === 'Present') presentCount++;
    else if (row.attendance_status === 'Absent') absentCount++;
  }
  const totalActive = activePeople.length;
  const remainingCount = totalActive - presentCount - absentCount;
  const attendancePercentage =
    totalActive > 0 ? Math.round((presentCount / totalActive) * 1000) / 10 : 0;

  const topPeriodRaw = typeof req.query.topPeriod === 'string' ? req.query.topPeriod : '1m';
  const topPeriod = ['1m', '3m', '6m', 'all'].includes(topPeriodRaw) ? topPeriodRaw : '1m';

  let topStartDate: string | null = null;
  if (topPeriod !== 'all') {
    const monthsBack = topPeriod === '1m' ? 1 : topPeriod === '3m' ? 3 : 6;
    const anchor = new Date(`${date}T12:00:00+05:30`);
    anchor.setUTCMonth(anchor.getUTCMonth() - monthsBack);
    topStartDate = getTodayKolkataDate(anchor);
  }

  const topMembersQuery = topStartDate
    ? db.prepare(
        `SELECT
           p.id as person_id,
           p.person_code,
           p.full_name,
           COUNT(CASE WHEN a.status = 'Present' THEN 1 END) as present_count,
           COUNT(a.id) as total_marked,
           ROUND(
             CASE WHEN COUNT(a.id) > 0
               THEN (COUNT(CASE WHEN a.status = 'Present' THEN 1 END) * 100.0) / COUNT(a.id)
               ELSE 0
             END, 1
           ) as attendance_percentage,
           AVG(
             CASE WHEN a.status = 'Present' THEN
               (CAST(strftime('%H', datetime(a.marked_at, '+5 hours', '+30 minutes')) AS INTEGER) * 3600 +
                CAST(strftime('%M', datetime(a.marked_at, '+5 hours', '+30 minutes')) AS INTEGER) * 60 +
                CAST(strftime('%S', datetime(a.marked_at, '+5 hours', '+30 minutes')) AS INTEGER))
             END
           ) as avg_ist_seconds
         FROM people p
         JOIN attendance a ON a.person_id = p.id
         WHERE p.status = 'Active' AND a.attendance_date >= ? AND a.attendance_date <= ?
         GROUP BY p.id
         HAVING present_count > 0
         ORDER BY present_count DESC, attendance_percentage DESC, avg_ist_seconds ASC, p.person_code ASC
         LIMIT 5`
      )
    : db.prepare(
        `SELECT
           p.id as person_id,
           p.person_code,
           p.full_name,
           COUNT(CASE WHEN a.status = 'Present' THEN 1 END) as present_count,
           COUNT(a.id) as total_marked,
           ROUND(
             CASE WHEN COUNT(a.id) > 0
               THEN (COUNT(CASE WHEN a.status = 'Present' THEN 1 END) * 100.0) / COUNT(a.id)
               ELSE 0
             END, 1
           ) as attendance_percentage,
           AVG(
             CASE WHEN a.status = 'Present' THEN
               (CAST(strftime('%H', datetime(a.marked_at, '+5 hours', '+30 minutes')) AS INTEGER) * 3600 +
                CAST(strftime('%M', datetime(a.marked_at, '+5 hours', '+30 minutes')) AS INTEGER) * 60 +
                CAST(strftime('%S', datetime(a.marked_at, '+5 hours', '+30 minutes')) AS INTEGER))
             END
           ) as avg_ist_seconds
         FROM people p
         JOIN attendance a ON a.person_id = p.id
         WHERE p.status = 'Active'
         GROUP BY p.id
         HAVING present_count > 0
         ORDER BY present_count DESC, attendance_percentage DESC, avg_ist_seconds ASC, p.person_code ASC
         LIMIT 5`
      );

  const topMembersRaw = (
    topStartDate ? topMembersQuery.all(topStartDate, date) : topMembersQuery.all()
  ) as {
    person_id: number;
    person_code: string;
    full_name: string;
    present_count: number;
    total_marked: number;
    attendance_percentage: number;
    avg_ist_seconds: number | null;
  }[];

  const formatIstSeconds = (secs: number | null): string => {
    if (secs === null || Number.isNaN(secs)) return '-';
    const rounded = Math.round(secs);
    const h24 = Math.floor(rounded / 3600) % 24;
    const m = Math.floor((rounded % 3600) / 60);
    const s = rounded % 60;
    const period = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')} ${period}`;
  };

  const topMembers = topMembersRaw.map((m) => ({
    person_id: m.person_id,
    person_code: m.person_code,
    full_name: m.full_name,
    present_count: m.present_count,
    total_marked: m.total_marked,
    attendance_percentage: m.attendance_percentage,
    avg_arrival_time: formatIstSeconds(m.avg_ist_seconds),
  }));

  res.json({
    date,
    session: session ?? null,
    summary: {
      total_registered: totalRegistered,
      total_active: totalActive,
      present_count: presentCount,
      absent_count: absentCount,
      remaining_count: remainingCount,
      attendance_percentage: attendancePercentage,
    },
    records: activePeople.map((r) => ({
      ...r,
      attendance_status: r.attendance_status ?? 'Not Marked',
    })),
    top_period: topPeriod,
    top_members: topMembers,
  });
});

router.get('/person/:personId', (req: AuthRequest, res: Response) => {
  const personId = Number(req.params.personId);
  if (!Number.isInteger(personId) || personId <= 0) {
    res.status(400).json({ error: 'Invalid person ID' });
    return;
  }

  const db = getDb();
  const person = db.prepare('SELECT * FROM people WHERE id = ?').get(personId);
  if (!person) {
    res.status(404).json({ error: 'Person not found' });
    return;
  }

  const records = db
    .prepare(
      `SELECT
         a.id,
         a.person_id,
         a.session_id,
         s.session_name,
         a.attendance_date,
         a.status,
         a.marked_at,
         a.updated_at
       FROM attendance a
       JOIN sessions s ON s.id = a.session_id
       WHERE a.person_id = ?
       ORDER BY a.attendance_date DESC, a.marked_at DESC`
    )
    .all(personId) as { status: 'Present' | 'Absent' }[];

  const totalMarked = records.length;
  const presentCount = records.filter((r) => r.status === 'Present').length;
  const absentCount = totalMarked - presentCount;

  res.json({
    person,
    stats: {
      total_marked: totalMarked,
      present_count: presentCount,
      absent_count: absentCount,
      attendance_percentage: totalMarked > 0 ? Math.round((presentCount / totalMarked) * 1000) / 10 : 0,
    },
    records,
  });
});

router.get('/:id/audit', (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid attendance ID' });
    return;
  }

  const db = getDb();
  const logs = db
    .prepare(
      `SELECT
         l.id,
         l.attendance_id,
         l.previous_status,
         l.new_status,
         l.changed_by,
         adm.username as changed_by_username,
         l.changed_at,
         l.change_reason
       FROM attendance_audit_logs l
       JOIN admins adm ON adm.id = l.changed_by
       WHERE l.attendance_id = ?
       ORDER BY l.changed_at DESC, l.id DESC`
    )
    .all(id);

  res.json({ logs });
});

router.post('/', (req: AuthRequest, res: Response) => {
  const parsed = markAttendanceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid attendance payload' });
    return;
  }

  const db = getDb();
  const { person_id, session_id, status, change_reason } = parsed.data;
  const attendanceDate = parsed.data.attendance_date || getTodayKolkataDate();
  const nowIso = new Date().toISOString();
  const adminId = req.admin!.id;

  const person = db.prepare('SELECT id, person_code, full_name FROM people WHERE id = ?').get(person_id);
  if (!person) {
    res.status(404).json({ error: 'Person not found' });
    return;
  }

  const session = db.prepare('SELECT id, session_name FROM sessions WHERE id = ?').get(session_id);
  if (!session) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }

  const existing = db
    .prepare(
      'SELECT id, status FROM attendance WHERE person_id = ? AND session_id = ? AND attendance_date = ?'
    )
    .get(person_id, session_id, attendanceDate) as { id: number; status: 'Present' | 'Absent' } | undefined;

  let attendanceId: number;
  let updated = false;

  if (!existing) {
    const insertRes = db
      .prepare(
        `INSERT INTO attendance (person_id, session_id, attendance_date, status, marked_at, updated_at, marked_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(person_id, session_id, attendanceDate, status, nowIso, nowIso, adminId);
    attendanceId = Number(insertRes.lastInsertRowid);
  } else {
    attendanceId = existing.id;
    updated = true;
    if (existing.status !== status) {
      db.exec('BEGIN TRANSACTION;');
      try {
        db.prepare(
          'UPDATE attendance SET status = ?, updated_at = ?, marked_by = ? WHERE id = ?'
        ).run(status, nowIso, adminId, existing.id);

        db.prepare(
          `INSERT INTO attendance_audit_logs (attendance_id, previous_status, new_status, changed_by, changed_at, change_reason)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(
          existing.id,
          existing.status,
          status,
          adminId,
          nowIso,
          change_reason || 'Updated from Take Attendance screen'
        );
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
    }
  }

  const record = db
    .prepare(
      `SELECT
         a.id,
         a.person_id,
         p.person_code,
         p.full_name,
         a.session_id,
         s.session_name,
         a.attendance_date,
         a.status,
         a.marked_at,
         a.updated_at,
         a.marked_by
       FROM attendance a
       JOIN people p ON p.id = a.person_id
       JOIN sessions s ON s.id = a.session_id
       WHERE a.id = ?`
    )
    .get(attendanceId);

  const autoDeactivated =
    status === 'Absent' ? autoDeactivateAbsentMembers(db, [person_id]) : [];

  res.status(updated ? 200 : 201).json({
    record,
    updated,
    auto_deactivated: autoDeactivated.length > 0,
    auto_deactivated_codes: autoDeactivated,
  });
});

router.put('/:id', (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid attendance ID' });
    return;
  }

  const parsed = updateAttendanceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid update payload' });
    return;
  }

  const db = getDb();
  const existing = db.prepare('SELECT id, status FROM attendance WHERE id = ?').get(id) as
    | { id: number; status: 'Present' | 'Absent' }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Attendance record not found' });
    return;
  }

  const { status, change_reason } = parsed.data;
  const nowIso = new Date().toISOString();
  const adminId = req.admin!.id;

  if (existing.status !== status) {
    db.exec('BEGIN TRANSACTION;');
    try {
      db.prepare('UPDATE attendance SET status = ?, updated_at = ?, marked_by = ? WHERE id = ?').run(
        status,
        nowIso,
        adminId,
        id
      );

      db.prepare(
        `INSERT INTO attendance_audit_logs (attendance_id, previous_status, new_status, changed_by, changed_at, change_reason)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(id, existing.status, status, adminId, nowIso, change_reason || 'Corrected by admin');
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }

  const updated = db
    .prepare(
      `SELECT
         a.id,
         a.person_id,
         p.person_code,
         p.full_name,
         a.session_id,
         s.session_name,
         a.attendance_date,
         a.status,
         a.marked_at,
         a.updated_at,
         a.marked_by
       FROM attendance a
       JOIN people p ON p.id = a.person_id
       JOIN sessions s ON s.id = a.session_id
       WHERE a.id = ?`
    )
    .get(id);

  const autoDeactivated = status === 'Absent' ? autoDeactivateAbsentMembers(db) : [];

  res.json({
    record: updated,
    auto_deactivated: autoDeactivated.length > 0,
    auto_deactivated_codes: autoDeactivated,
  });
});

router.post('/bulk', (req: AuthRequest, res: Response) => {
  const parsed = bulkAttendanceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid bulk payload' });
    return;
  }

  const db = getDb();
  const { person_ids, session_id, status, change_reason } = parsed.data;
  const attendanceDate = parsed.data.attendance_date || getTodayKolkataDate();
  const nowIso = new Date().toISOString();
  const adminId = req.admin!.id;

  const session = db.prepare('SELECT id FROM sessions WHERE id = ?').get(session_id);
  if (!session) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }

  const findExisting = db.prepare(
    'SELECT id, status FROM attendance WHERE person_id = ? AND session_id = ? AND attendance_date = ?'
  );
  const insertStmt = db.prepare(
    `INSERT INTO attendance (person_id, session_id, attendance_date, status, marked_at, updated_at, marked_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  const updateStmt = db.prepare(
    'UPDATE attendance SET status = ?, updated_at = ?, marked_by = ? WHERE id = ?'
  );
  const auditStmt = db.prepare(
    `INSERT INTO attendance_audit_logs (attendance_id, previous_status, new_status, changed_by, changed_at, change_reason)
     VALUES (?, ?, ?, ?, ?, ?)`
  );

  let inserted = 0;
  let updated = 0;

  db.exec('BEGIN TRANSACTION;');
  try {
    for (const personId of person_ids) {
      const existing = findExisting.get(personId, session_id, attendanceDate) as
        | { id: number; status: 'Present' | 'Absent' }
        | undefined;
      if (!existing) {
        insertStmt.run(personId, session_id, attendanceDate, status, nowIso, nowIso, adminId);
        inserted++;
      } else if (existing.status !== status) {
        updateStmt.run(status, nowIso, adminId, existing.id);
        auditStmt.run(
          existing.id,
          existing.status,
          status,
          adminId,
          nowIso,
          change_reason || 'Bulk attendance update'
        );
        updated++;
      }
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const autoDeactivated =
    status === 'Absent' ? autoDeactivateAbsentMembers(db, person_ids) : [];

  res.json({
    message: `Marked ${inserted + updated} attendance records`,
    inserted,
    updated,
    auto_deactivated_codes: autoDeactivated,
  });
});

export default router;
