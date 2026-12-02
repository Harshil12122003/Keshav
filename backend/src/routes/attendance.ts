import { Router, Response } from 'express';
import { z } from 'zod';
import { execute, query, queryOne, SqlParam, withTransaction } from '../db/database';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { autoDeactivateAbsentMembers, autoMarkRemainingAbsent } from '../services/autoAbsent';
import { asyncHandler } from '../utils/asyncHandler';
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

router.get(
  '/',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate.trim() : '';
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate.trim() : '';
    const sessionId = req.query.sessionId ? Number(req.query.sessionId) : null;
    const personId = req.query.personId ? Number(req.query.personId) : null;
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const conditions: string[] = [];
    const params: SqlParam[] = [];

    if (date) {
      params.push(date);
      conditions.push(`a.attendance_date = $${params.length}`);
    }
    if (startDate) {
      params.push(startDate);
      conditions.push(`a.attendance_date >= $${params.length}`);
    }
    if (endDate) {
      params.push(endDate);
      conditions.push(`a.attendance_date <= $${params.length}`);
    }
    if (sessionId && Number.isInteger(sessionId)) {
      params.push(sessionId);
      conditions.push(`a.session_id = $${params.length}`);
    }
    if (personId && Number.isInteger(personId)) {
      params.push(personId);
      conditions.push(`a.person_id = $${params.length}`);
    }
    if (status === 'Present' || status === 'Absent') {
      params.push(status);
      conditions.push(`a.status = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      const pIdx = params.length;
      conditions.push(
        `(LOWER(p.person_code) LIKE LOWER($${pIdx}) OR LOWER(p.full_name) LIKE LOWER($${pIdx}))`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const records = await query(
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
         (SELECT COUNT(*)::int FROM attendance_audit_logs l WHERE l.attendance_id = a.id) as audit_count
       FROM attendance a
       JOIN people p ON p.id = a.person_id
       JOIN sessions s ON s.id = a.session_id
       JOIN admins adm ON adm.id = a.marked_by
       ${whereClause}
       ORDER BY a.attendance_date DESC, a.marked_at DESC, p.person_code ASC`,
      params
    );

    res.json({ records });
  })
);

router.get(
  '/today',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const date =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : getTodayKolkataDate();

    if (date < getTodayKolkataDate()) {
      await autoMarkRemainingAbsent();
    }

    let sessionId = req.query.sessionId ? Number(req.query.sessionId) : null;
    let session: { id: number; session_name: string; description: string | null } | undefined;

    if (sessionId && Number.isInteger(sessionId)) {
      session = await queryOne<{ id: number; session_name: string; description: string | null }>(
        'SELECT id, session_name, description FROM sessions WHERE id = $1',
        [sessionId]
      );
    }
    if (!session) {
      session = await queryOne<{ id: number; session_name: string; description: string | null }>(
        'SELECT id, session_name, description FROM sessions ORDER BY id ASC LIMIT 1'
      );
      sessionId = session?.id ?? null;
    }

    const totalRegRow = await queryOne<{ cnt: number }>('SELECT COUNT(*)::int as cnt FROM people');
    const totalRegistered = totalRegRow?.cnt ?? 0;

    const activePeople = await query<{
      person_id: number;
      person_code: string;
      full_name: string;
      mobile_number: string | null;
      attendance_id: number | null;
      attendance_status: 'Present' | 'Absent' | null;
      marked_at: string | null;
      updated_at: string | null;
    }>(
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
         ON a.person_id = p.id AND a.attendance_date = $1 AND a.session_id = $2
       WHERE p.status = 'Active'
       ORDER BY p.person_code ASC`,
      [date, sessionId ?? -1]
    );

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

    const istSecondsExpr = `
      EXTRACT(HOUR FROM (a.marked_at::timestamptz AT TIME ZONE 'Asia/Kolkata')) * 3600 +
      EXTRACT(MINUTE FROM (a.marked_at::timestamptz AT TIME ZONE 'Asia/Kolkata')) * 60 +
      EXTRACT(SECOND FROM (a.marked_at::timestamptz AT TIME ZONE 'Asia/Kolkata'))
    `;

    const topMembersRaw = await query<{
      person_id: number;
      person_code: string;
      full_name: string;
      present_count: number;
      total_marked: number;
      attendance_percentage: number;
      avg_ist_seconds: number | null;
    }>(
      topStartDate
        ? `SELECT
             p.id as person_id,
             p.person_code,
             p.full_name,
             COUNT(CASE WHEN a.status = 'Present' THEN 1 END)::int as present_count,
             COUNT(a.id)::int as total_marked,
             ROUND(
               CASE WHEN COUNT(a.id) > 0
                 THEN (COUNT(CASE WHEN a.status = 'Present' THEN 1 END) * 100.0) / COUNT(a.id)
                 ELSE 0
               END, 1
             )::float as attendance_percentage,
             AVG(CASE WHEN a.status = 'Present' THEN (${istSecondsExpr}) END)::float as avg_ist_seconds
           FROM people p
           JOIN attendance a ON a.person_id = p.id
           WHERE p.status = 'Active' AND a.attendance_date >= $1 AND a.attendance_date <= $2
           GROUP BY p.id, p.person_code, p.full_name
           HAVING COUNT(CASE WHEN a.status = 'Present' THEN 1 END) > 0
           ORDER BY present_count DESC, attendance_percentage DESC, avg_ist_seconds ASC, p.person_code ASC
           LIMIT 5`
        : `SELECT
             p.id as person_id,
             p.person_code,
             p.full_name,
             COUNT(CASE WHEN a.status = 'Present' THEN 1 END)::int as present_count,
             COUNT(a.id)::int as total_marked,
             ROUND(
               CASE WHEN COUNT(a.id) > 0
                 THEN (COUNT(CASE WHEN a.status = 'Present' THEN 1 END) * 100.0) / COUNT(a.id)
                 ELSE 0
               END, 1
             )::float as attendance_percentage,
             AVG(CASE WHEN a.status = 'Present' THEN (${istSecondsExpr}) END)::float as avg_ist_seconds
           FROM people p
           JOIN attendance a ON a.person_id = p.id
           WHERE p.status = 'Active'
           GROUP BY p.id, p.person_code, p.full_name
           HAVING COUNT(CASE WHEN a.status = 'Present' THEN 1 END) > 0
           ORDER BY present_count DESC, attendance_percentage DESC, avg_ist_seconds ASC, p.person_code ASC
           LIMIT 5`,
      topStartDate ? [topStartDate, date] : []
    );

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
  })
);

router.get(
  '/person/:personId',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const personId = Number(req.params.personId);
    if (!Number.isInteger(personId) || personId <= 0) {
      res.status(400).json({ error: 'Invalid person ID' });
      return;
    }

    const person = await queryOne('SELECT * FROM people WHERE id = $1', [personId]);
    if (!person) {
      res.status(404).json({ error: 'Person not found' });
      return;
    }

    const records = await query<{ status: 'Present' | 'Absent' }>(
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
       WHERE a.person_id = $1
       ORDER BY a.attendance_date DESC, a.marked_at DESC`,
      [personId]
    );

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
  })
);

router.get(
  '/:id/audit',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid attendance ID' });
      return;
    }

    const logs = await query(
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
       WHERE l.attendance_id = $1
       ORDER BY l.changed_at DESC, l.id DESC`,
      [id]
    );

    res.json({ logs });
  })
);

router.post(
  '/',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const parsed = markAttendanceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid attendance payload' });
      return;
    }

    const { person_id, session_id, status, change_reason } = parsed.data;
    const attendanceDate = parsed.data.attendance_date || getTodayKolkataDate();
    const nowIso = new Date().toISOString();
    const adminId = req.admin!.id;

    const person = await queryOne('SELECT id, person_code, full_name FROM people WHERE id = $1', [
      person_id,
    ]);
    if (!person) {
      res.status(404).json({ error: 'Person not found' });
      return;
    }

    const session = await queryOne('SELECT id, session_name FROM sessions WHERE id = $1', [
      session_id,
    ]);
    if (!session) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    const existing = await queryOne<{ id: number; status: 'Present' | 'Absent' }>(
      'SELECT id, status FROM attendance WHERE person_id = $1 AND session_id = $2 AND attendance_date = $3',
      [person_id, session_id, attendanceDate]
    );

    let attendanceId: number;
    let updated = false;

    if (!existing) {
      const inserted = await queryOne<{ id: number }>(
        `INSERT INTO attendance (person_id, session_id, attendance_date, status, marked_at, updated_at, marked_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [person_id, session_id, attendanceDate, status, nowIso, nowIso, adminId]
      );
      attendanceId = inserted!.id;
    } else {
      attendanceId = existing.id;
      updated = true;
      if (existing.status !== status) {
        await withTransaction(async (client) => {
          await execute(
            'UPDATE attendance SET status = $1, updated_at = $2, marked_by = $3 WHERE id = $4',
            [status, nowIso, adminId, existing.id],
            client
          );

          await execute(
            `INSERT INTO attendance_audit_logs (attendance_id, previous_status, new_status, changed_by, changed_at, change_reason)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [
              existing.id,
              existing.status,
              status,
              adminId,
              nowIso,
              change_reason || 'Updated from Take Attendance screen',
            ],
            client
          );
        });
      }
    }

    const record = await queryOne(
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
       WHERE a.id = $1`,
      [attendanceId]
    );

    const autoDeactivated =
      status === 'Absent' ? await autoDeactivateAbsentMembers([person_id]) : [];

    res.status(updated ? 200 : 201).json({
      record,
      updated,
      auto_deactivated: autoDeactivated.length > 0,
      auto_deactivated_codes: autoDeactivated,
    });
  })
);

router.put(
  '/:id',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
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

    const existing = await queryOne<{ id: number; status: 'Present' | 'Absent' }>(
      'SELECT id, status FROM attendance WHERE id = $1',
      [id]
    );

    if (!existing) {
      res.status(404).json({ error: 'Attendance record not found' });
      return;
    }

    const { status, change_reason } = parsed.data;
    const nowIso = new Date().toISOString();
    const adminId = req.admin!.id;

    if (existing.status !== status) {
      await withTransaction(async (client) => {
        await execute(
          'UPDATE attendance SET status = $1, updated_at = $2, marked_by = $3 WHERE id = $4',
          [status, nowIso, adminId, id],
          client
        );

        await execute(
          `INSERT INTO attendance_audit_logs (attendance_id, previous_status, new_status, changed_by, changed_at, change_reason)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [id, existing.status, status, adminId, nowIso, change_reason || 'Corrected by admin'],
          client
        );
      });
    }

    const updated = await queryOne(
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
       WHERE a.id = $1`,
      [id]
    );

    const autoDeactivated = status === 'Absent' ? await autoDeactivateAbsentMembers() : [];

    res.json({
      record: updated,
      auto_deactivated: autoDeactivated.length > 0,
      auto_deactivated_codes: autoDeactivated,
    });
  })
);

router.post(
  '/bulk',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const parsed = bulkAttendanceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid bulk payload' });
      return;
    }

    const { person_ids, session_id, status, change_reason } = parsed.data;
    const attendanceDate = parsed.data.attendance_date || getTodayKolkataDate();
    const nowIso = new Date().toISOString();
    const adminId = req.admin!.id;

    const session = await queryOne('SELECT id FROM sessions WHERE id = $1', [session_id]);
    if (!session) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    let inserted = 0;
    let updated = 0;

    await withTransaction(async (client) => {
      for (const personId of person_ids) {
        const existing = await queryOne<{ id: number; status: 'Present' | 'Absent' }>(
          'SELECT id, status FROM attendance WHERE person_id = $1 AND session_id = $2 AND attendance_date = $3',
          [personId, session_id, attendanceDate],
          client
        );
        if (!existing) {
          await execute(
            `INSERT INTO attendance (person_id, session_id, attendance_date, status, marked_at, updated_at, marked_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [personId, session_id, attendanceDate, status, nowIso, nowIso, adminId],
            client
          );
          inserted++;
        } else if (existing.status !== status) {
          await execute(
            'UPDATE attendance SET status = $1, updated_at = $2, marked_by = $3 WHERE id = $4',
            [status, nowIso, adminId, existing.id],
            client
          );
          await execute(
            `INSERT INTO attendance_audit_logs (attendance_id, previous_status, new_status, changed_by, changed_at, change_reason)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [
              existing.id,
              existing.status,
              status,
              adminId,
              nowIso,
              change_reason || 'Bulk attendance update',
            ],
            client
          );
          updated++;
        }
      }
    });

    const autoDeactivated =
      status === 'Absent' ? await autoDeactivateAbsentMembers(person_ids) : [];

    res.json({
      message: `Marked ${inserted + updated} attendance records`,
      inserted,
      updated,
      auto_deactivated_codes: autoDeactivated,
    });
  })
);

export default router;
