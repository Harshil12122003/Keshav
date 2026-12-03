import { Router, Response } from 'express';
import { z } from 'zod';
import { execute, query, queryOne, SqlParam, withTransaction } from '../db/database';
import { AuthRequest, requireAuth } from '../middleware/auth';
import {
  autoDeactivateAbsentMembers,
  reconcileMemberStatusAfterCorrection,
} from '../services/autoDeactivateAbsent';
import { asyncHandler } from '../utils/asyncHandler';
import { getTodayKolkataDate } from '../utils/time';

const router = Router();
router.use(requireAuth);

const uuidSchema = z.string().uuid();

const markAttendanceSchema = z.object({
  person_id: z.string().uuid('Invalid member ID'),
  event_id: z.string().uuid('Invalid event ID'),
  status: z.enum(['Present', 'Absent']),
  change_reason: z.string().trim().max(255).optional(),
});

const updateAttendanceSchema = z.object({
  status: z.enum(['Present', 'Absent']),
  change_reason: z.string().trim().min(2, 'Please provide a correction reason').max(255),
});

const bulkAttendanceSchema = z.object({
  person_ids: z.array(z.string().uuid()).min(1, 'At least one member must be selected'),
  event_id: z.string().uuid('Invalid event ID'),
  status: z.enum(['Present', 'Absent']),
  change_reason: z.string().trim().max(255).optional(),
});

router.get(
  '/',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const eventId = typeof req.query.eventId === 'string' ? req.query.eventId.trim() : '';
    const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate.trim() : '';
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate.trim() : '';
    const sessionId = req.query.sessionId ? Number(req.query.sessionId) : null;
    const personId = typeof req.query.personId === 'string' ? req.query.personId.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const conditions: string[] = [];
    const params: SqlParam[] = [];

    if (eventId && uuidSchema.safeParse(eventId).success) {
      params.push(eventId);
      conditions.push(`a.event_id = $${params.length}`);
    }
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      params.push(date);
      conditions.push(`se.event_date = $${params.length}::date`);
    }
    if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      params.push(startDate);
      conditions.push(`se.event_date >= $${params.length}::date`);
    }
    if (endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      params.push(endDate);
      conditions.push(`se.event_date <= $${params.length}::date`);
    }
    if (sessionId && Number.isInteger(sessionId)) {
      params.push(sessionId);
      conditions.push(`se.session_id = $${params.length}`);
    }
    if (personId && uuidSchema.safeParse(personId).success) {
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
         p.person_code AS member_code,
         p.full_name,
         p.status AS person_status,
         p.deleted_at,
         a.event_id,
         se.event_name,
         se.event_date::text AS attendance_date,
         se.event_date::text AS event_date,
         se.start_time::text AS start_time,
         se.status AS event_status,
         se.counts_for_absence,
         se.session_id,
         s.session_name,
         a.status,
         a.marked_at,
         a.updated_at,
         a.marked_by,
         adm.username AS marked_by_username,
         (SELECT COUNT(*)::int FROM attendance_audit_logs l WHERE l.attendance_id = a.id) AS audit_count
       FROM attendance a
       JOIN people p ON p.id = a.person_id
       JOIN sabha_events se ON se.id = a.event_id
       JOIN sessions s ON s.id = se.session_id
       JOIN admins adm ON adm.id = a.marked_by
       ${whereClause}
       ORDER BY se.event_date DESC, se.start_time DESC NULLS LAST, a.marked_at DESC, p.person_code ASC`,
      params
    );

    res.json({ records });
  })
);

router.get(
  '/event/:eventId',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const idParsed = uuidSchema.safeParse(req.params.eventId);
    if (!idParsed.success) {
      res.status(400).json({ error: 'Invalid event ID' });
      return;
    }

    const event = await queryOne<{
      id: string;
      session_id: number;
      session_name: string;
      event_name: string;
      event_date: string;
      start_time: string | null;
      end_time: string | null;
      status: string;
      counts_for_absence: boolean;
      completed_at: string | null;
    }>(
      `SELECT se.*, se.event_date::text AS event_date, se.start_time::text AS start_time, se.end_time::text AS end_time, s.session_name
       FROM sabha_events se
       JOIN sessions s ON s.id = se.session_id
       WHERE se.id = $1`,
      [idParsed.data]
    );

    if (!event) {
      res.status(404).json({ error: 'Sabha event not found' });
      return;
    }

    const rows = await query<{
      person_id: string;
      person_code: string;
      member_code: string;
      full_name: string;
      mobile_number: string | null;
      person_status: string;
      deleted_at: string | null;
      attendance_id: number | null;
      attendance_status: 'Present' | 'Absent' | null;
      marked_at: string | null;
      updated_at: string | null;
    }>(
      `SELECT
         p.id AS person_id,
         p.person_code,
         p.person_code AS member_code,
         p.full_name,
         p.mobile_number,
         p.status AS person_status,
         p.deleted_at::text AS deleted_at,
         a.id AS attendance_id,
         a.status AS attendance_status,
         a.marked_at,
         a.updated_at
       FROM people p
       LEFT JOIN attendance a ON a.person_id = p.id AND a.event_id = $1
       WHERE (p.deleted_at IS NULL AND p.status = 'Active' AND p.registration_date <= $2::date)
          OR a.id IS NOT NULL
       ORDER BY p.person_code ASC`,
      [event.id, event.event_date]
    );

    let presentCount = 0;
    let absentCount = 0;
    for (const r of rows) {
      if (r.attendance_status === 'Present') presentCount++;
      else if (r.attendance_status === 'Absent') absentCount++;
    }
    const totalEligible = rows.length;
    const unmarkedCount = totalEligible - presentCount - absentCount;

    res.json({
      event,
      summary: {
        total_eligible: totalEligible,
        present_count: presentCount,
        absent_count: absentCount,
        unmarked_count: unmarkedCount,
        attendance_percentage:
          totalEligible > 0 ? Math.round((presentCount / totalEligible) * 1000) / 10 : 0,
      },
      records: rows.map((r) => ({
        ...r,
        attendance_status: r.attendance_status ?? 'Not Marked',
      })),
    });
  })
);

router.get(
  '/today',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const date =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : getTodayKolkataDate();

    const requestedEventId =
      typeof req.query.eventId === 'string' && uuidSchema.safeParse(req.query.eventId).success
        ? req.query.eventId
        : null;

    let event = requestedEventId
      ? await queryOne<{
          id: string;
          session_id: number;
          session_name: string;
          event_name: string;
          event_date: string;
          start_time: string | null;
          status: string;
          counts_for_absence: boolean;
        }>(
          `SELECT se.*, se.event_date::text AS event_date, se.start_time::text AS start_time, s.session_name
           FROM sabha_events se
           JOIN sessions s ON s.id = se.session_id
           WHERE se.id = $1`,
          [requestedEventId]
        )
      : await queryOne<{
          id: string;
          session_id: number;
          session_name: string;
          event_name: string;
          event_date: string;
          start_time: string | null;
          status: string;
          counts_for_absence: boolean;
        }>(
          `SELECT se.*, se.event_date::text AS event_date, se.start_time::text AS start_time, s.session_name
           FROM sabha_events se
           JOIN sessions s ON s.id = se.session_id
           WHERE se.event_date = $1::date AND se.status <> 'Cancelled'
           ORDER BY se.start_time DESC NULLS LAST, se.created_at DESC
           LIMIT 1`,
          [date]
        );

    if (!event && !requestedEventId) {
      event = await queryOne<{
        id: string;
        session_id: number;
        session_name: string;
        event_name: string;
        event_date: string;
        start_time: string | null;
        status: string;
        counts_for_absence: boolean;
      }>(
        `SELECT se.*, se.event_date::text AS event_date, se.start_time::text AS start_time, s.session_name
         FROM sabha_events se
         JOIN sessions s ON s.id = se.session_id
         WHERE se.status <> 'Cancelled'
         ORDER BY se.event_date DESC, se.start_time DESC NULLS LAST, se.created_at DESC
         LIMIT 1`
      );
    }

    const memberCounts = await queryOne<{
      total_registered: number;
      total_active: number;
      total_inactive: number;
    }>(
      `SELECT
         COUNT(*) FILTER (WHERE deleted_at IS NULL)::int AS total_registered,
         COUNT(*) FILTER (WHERE deleted_at IS NULL AND status = 'Active')::int AS total_active,
         COUNT(*) FILTER (WHERE deleted_at IS NULL AND status = 'Inactive')::int AS total_inactive
       FROM people`
    );

    const activePeople = event
      ? await query<{
          person_id: string;
          person_code: string;
          full_name: string;
          mobile_number: string | null;
          attendance_id: number | null;
          attendance_status: 'Present' | 'Absent' | null;
          marked_at: string | null;
          updated_at: string | null;
        }>(
          `SELECT
             p.id AS person_id,
             p.person_code,
             p.full_name,
             p.mobile_number,
             a.id AS attendance_id,
             a.status AS attendance_status,
             a.marked_at,
             a.updated_at
           FROM people p
           LEFT JOIN attendance a ON a.person_id = p.id AND a.event_id = $1
           WHERE (p.deleted_at IS NULL AND p.status = 'Active' AND p.registration_date <= $2::date)
              OR a.id IS NOT NULL
           ORDER BY p.person_code ASC`,
          [event.id, event.event_date]
        )
      : [];

    let presentCount = 0;
    let absentCount = 0;
    for (const row of activePeople) {
      if (row.attendance_status === 'Present') presentCount++;
      else if (row.attendance_status === 'Absent') absentCount++;
    }
    const totalEligible = activePeople.length;
    const remainingCount = totalEligible - presentCount - absentCount;
    const attendancePercentage =
      totalEligible > 0 ? Math.round((presentCount / totalEligible) * 1000) / 10 : 0;

    const topPeriodRaw = typeof req.query.topPeriod === 'string' ? req.query.topPeriod : '1m';
    const topPeriod = ['1m', '3m', '6m', 'all'].includes(topPeriodRaw) ? topPeriodRaw : '1m';

    let topStartDate: string | null = null;
    if (topPeriod !== 'all') {
      const monthsBack = topPeriod === '1m' ? 1 : topPeriod === '3m' ? 3 : 6;
      const anchor = new Date(`${date}T12:00:00+05:30`);
      anchor.setUTCMonth(anchor.getUTCMonth() - monthsBack);
      topStartDate = getTodayKolkataDate(anchor);
    }

    const delaySecondsExpr = `
      CASE WHEN se.start_time IS NOT NULL THEN
        EXTRACT(EPOCH FROM (
          a.marked_at - ((se.event_date::text || ' ' || se.start_time::text)::timestamp AT TIME ZONE 'Asia/Kolkata')
        ))
      ELSE NULL END
    `;

    const topMembersRaw = await query<{
      person_id: string;
      person_code: string;
      full_name: string;
      present_count: number;
      total_marked: number;
      attendance_percentage: number;
      on_time_count: number;
      avg_delay_seconds: number | null;
    }>(
      topStartDate
        ? `SELECT
             p.id AS person_id,
             p.person_code,
             p.full_name,
             COUNT(CASE WHEN a.status = 'Present' THEN 1 END)::int AS present_count,
             COUNT(a.id)::int AS total_marked,
             ROUND(
               CASE WHEN COUNT(a.id) > 0
                 THEN (COUNT(CASE WHEN a.status = 'Present' THEN 1 END) * 100.0) / COUNT(a.id)
                 ELSE 0
               END, 1
             )::float AS attendance_percentage,
             COUNT(CASE WHEN a.status = 'Present' AND (${delaySecondsExpr}) <= 0 THEN 1 END)::int AS on_time_count,
             AVG(CASE WHEN a.status = 'Present' THEN GREATEST(0, (${delaySecondsExpr})) END)::float AS avg_delay_seconds
           FROM people p
           JOIN attendance a ON a.person_id = p.id
           JOIN sabha_events se ON se.id = a.event_id
           WHERE p.status = 'Active'
             AND p.deleted_at IS NULL
             AND se.status = 'Completed'
             AND se.counts_for_absence = TRUE
             AND se.event_date >= $1::date
           GROUP BY p.id, p.person_code, p.full_name
           HAVING COUNT(CASE WHEN a.status = 'Present' THEN 1 END) > 0
           ORDER BY present_count DESC, attendance_percentage DESC, on_time_count DESC, avg_delay_seconds ASC NULLS LAST, p.person_code ASC
           LIMIT 5`
        : `SELECT
             p.id AS person_id,
             p.person_code,
             p.full_name,
             COUNT(CASE WHEN a.status = 'Present' THEN 1 END)::int AS present_count,
             COUNT(a.id)::int AS total_marked,
             ROUND(
               CASE WHEN COUNT(a.id) > 0
                 THEN (COUNT(CASE WHEN a.status = 'Present' THEN 1 END) * 100.0) / COUNT(a.id)
                 ELSE 0
               END, 1
             )::float AS attendance_percentage,
             COUNT(CASE WHEN a.status = 'Present' AND (${delaySecondsExpr}) <= 0 THEN 1 END)::int AS on_time_count,
             AVG(CASE WHEN a.status = 'Present' THEN GREATEST(0, (${delaySecondsExpr})) END)::float AS avg_delay_seconds
           FROM people p
           JOIN attendance a ON a.person_id = p.id
           JOIN sabha_events se ON se.id = a.event_id
           WHERE p.status = 'Active'
             AND p.deleted_at IS NULL
             AND se.status = 'Completed'
             AND se.counts_for_absence = TRUE
           GROUP BY p.id, p.person_code, p.full_name
           HAVING COUNT(CASE WHEN a.status = 'Present' THEN 1 END) > 0
           ORDER BY present_count DESC, attendance_percentage DESC, on_time_count DESC, avg_delay_seconds ASC NULLS LAST, p.person_code ASC
           LIMIT 5`,
      topStartDate ? [topStartDate] : []
    );

    const formatPunctuality = (avgDelaySecs: number | null): string => {
      if (avgDelaySecs === null || Number.isNaN(avgDelaySecs)) return '—';
      const mins = Math.round(avgDelaySecs / 60);
      if (mins <= 0) return 'On Time';
      return `+${mins}m late`;
    };

    const topMembers = topMembersRaw.map((m) => ({
      person_id: m.person_id,
      person_code: m.person_code,
      full_name: m.full_name,
      present_count: m.present_count,
      total_marked: m.total_marked,
      attendance_percentage: m.attendance_percentage,
      on_time_count: m.on_time_count,
      avg_delay_minutes:
        m.avg_delay_seconds !== null ? Math.round(m.avg_delay_seconds / 60) : null,
      punctuality_label: formatPunctuality(m.avg_delay_seconds),
    }));

    res.json({
      date,
      event: event ?? null,
      session: event ? { id: event.session_id, session_name: event.session_name } : null,
      summary: {
        total_registered: memberCounts?.total_registered ?? 0,
        total_active: memberCounts?.total_active ?? 0,
        total_inactive: memberCounts?.total_inactive ?? 0,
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

const memberHistoryHandler = asyncHandler<AuthRequest>(async (req, res: Response) => {
  const idParsed = uuidSchema.safeParse(req.params.personId);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid member ID' });
    return;
  }

  const person = await queryOne(
    `SELECT *, person_code AS member_code, registration_date::text AS registration_date
     FROM people WHERE id = $1`,
    [idParsed.data]
  );
  if (!person) {
    res.status(404).json({ error: 'Member not found' });
    return;
  }

  const records = await query<{ status: 'Present' | 'Absent' }>(
    `SELECT
       a.id,
       a.person_id,
       a.event_id,
       se.event_name,
       se.event_date::text AS attendance_date,
       se.event_date::text AS event_date,
       se.start_time::text AS start_time,
       se.status AS event_status,
       se.counts_for_absence,
       se.session_id,
       s.session_name,
       a.status,
       a.marked_at,
       a.updated_at
     FROM attendance a
     JOIN sabha_events se ON se.id = a.event_id
     JOIN sessions s ON s.id = se.session_id
     WHERE a.person_id = $1
     ORDER BY se.event_date DESC, se.start_time DESC NULLS LAST, a.marked_at DESC`,
    [idParsed.data]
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
});

router.get('/member/:personId', memberHistoryHandler);
router.get('/person/:personId', memberHistoryHandler);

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
         adm.username AS changed_by_username,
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

    const { person_id, event_id, status, change_reason } = parsed.data;
    const adminId = req.admin!.id;

    const result = await withTransaction(async (client) => {
      const event = await queryOne<{
        id: string;
        event_date: string;
        status: string;
        counts_for_absence: boolean;
      }>(
        'SELECT id, event_date::text AS event_date, status, counts_for_absence FROM sabha_events WHERE id = $1 FOR SHARE',
        [event_id],
        client
      );
      if (!event) return { error: 'Sabha event not found', statusCode: 404 as const };
      if (event.status === 'Cancelled') {
        return { error: 'Attendance cannot be marked for a cancelled event.', statusCode: 400 as const };
      }
      if (event.status === 'Completed') {
        return {
          error: 'Event is already completed. Use attendance correction or reopen the event.',
          statusCode: 400 as const,
        };
      }

      const person = await queryOne<{
        id: string;
        person_code: string;
        full_name: string;
        status: string;
        deleted_at: string | null;
        registration_date: string;
      }>(
        'SELECT id, person_code, full_name, status, deleted_at::text AS deleted_at, registration_date::text AS registration_date FROM people WHERE id = $1',
        [person_id],
        client
      );
      if (!person) return { error: 'Member not found', statusCode: 404 as const };
      if (person.deleted_at) {
        return { error: 'Soft-deleted members cannot be marked for attendance.', statusCode: 400 as const };
      }
      if (person.registration_date > event.event_date) {
        return {
          error: `${person.person_code} was registered after this event date and is not eligible.`,
          statusCode: 400 as const,
        };
      }

      const existing = await queryOne<{ id: number; status: 'Present' | 'Absent' }>(
        'SELECT id, status FROM attendance WHERE person_id = $1 AND event_id = $2 FOR UPDATE',
        [person_id, event_id],
        client
      );

      let attendanceId: number;
      let updated = false;

      if (!existing) {
        const inserted = await queryOne<{ id: number }>(
          `INSERT INTO attendance (person_id, event_id, status, marked_at, updated_at, marked_by)
           VALUES ($1, $2, $3, NOW(), NOW(), $4)
           RETURNING id`,
          [person_id, event_id, status, adminId],
          client
        );
        attendanceId = inserted!.id;
      } else {
        attendanceId = existing.id;
        updated = true;
        if (existing.status !== status) {
          await execute(
            'UPDATE attendance SET status = $1, updated_at = NOW(), marked_by = $2 WHERE id = $3',
            [status, adminId, existing.id],
            client
          );

          await execute(
            `INSERT INTO attendance_audit_logs (attendance_id, previous_status, new_status, changed_by, changed_at, change_reason)
             VALUES ($1, $2, $3, $4, NOW(), $5)`,
            [
              existing.id,
              existing.status,
              status,
              adminId,
              change_reason || 'Updated from Take Attendance screen',
            ],
            client
          );
        }
      }

      const record = await queryOne(
        `SELECT
           a.id,
           a.person_id,
           p.person_code,
           p.full_name,
           a.event_id,
           se.event_name,
           se.event_date::text AS attendance_date,
           s.session_name,
           a.status,
           a.marked_at,
           a.updated_at,
           a.marked_by
         FROM attendance a
         JOIN people p ON p.id = a.person_id
         JOIN sabha_events se ON se.id = a.event_id
         JOIN sessions s ON s.id = se.session_id
         WHERE a.id = $1`,
        [attendanceId],
        client
      );

      return { record, updated };
    });

    if ('error' in result && result.error) {
      res.status(result.statusCode ?? 400).json({ error: result.error });
      return;
    }

    res.status(result.updated ? 200 : 201).json({
      record: result.record,
      updated: result.updated,
      auto_deactivated: false,
      auto_deactivated_codes: [],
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

    const { status, change_reason } = parsed.data;
    const adminId = req.admin!.id;

    const result = await withTransaction(async (client) => {
      const existing = await queryOne<{
        id: number;
        person_id: string;
        event_id: string;
        status: 'Present' | 'Absent';
        event_status: string;
        counts_for_absence: boolean;
      }>(
        `SELECT a.id, a.person_id, a.event_id, a.status, se.status AS event_status, se.counts_for_absence
         FROM attendance a
         JOIN sabha_events se ON se.id = a.event_id
         WHERE a.id = $1
         FOR UPDATE OF a`,
        [id],
        client
      );

      if (!existing) return { error: 'Attendance record not found', statusCode: 404 as const };
      if (existing.event_status === 'Cancelled') {
        return { error: 'Cancelled event attendance cannot be modified.', statusCode: 400 as const };
      }

      if (existing.status !== status) {
        await execute(
          'UPDATE attendance SET status = $1, updated_at = NOW(), marked_by = $2 WHERE id = $3',
          [status, adminId, id],
          client
        );

        await execute(
          `INSERT INTO attendance_audit_logs (attendance_id, previous_status, new_status, changed_by, changed_at, change_reason)
           VALUES ($1, $2, $3, $4, NOW(), $5)`,
          [id, existing.status, status, adminId, change_reason],
          client
        );
      }

      let autoDeactivated: string[] = [];
      let reconciliationNotes: Array<{ person_code: string; note: string }> = [];

      if (existing.event_status === 'Completed' && existing.counts_for_absence && existing.status !== status) {
        const rec = await reconcileMemberStatusAfterCorrection(client, existing.person_id, adminId);
        autoDeactivated = rec.deactivatedCodes;
        reconciliationNotes = rec.reconciliationNotes;
      }

      const updated = await queryOne(
        `SELECT
           a.id,
           a.person_id,
           p.person_code,
           p.full_name,
           a.event_id,
           se.event_name,
           se.event_date::text AS attendance_date,
           s.session_name,
           a.status,
           a.marked_at,
           a.updated_at,
           a.marked_by
         FROM attendance a
         JOIN people p ON p.id = a.person_id
         JOIN sabha_events se ON se.id = a.event_id
         JOIN sessions s ON s.id = se.session_id
         WHERE a.id = $1`,
        [id],
        client
      );

      return { updated, autoDeactivated, reconciliationNotes };
    });

    if ('error' in result && result.error) {
      res.status(result.statusCode ?? 400).json({ error: result.error });
      return;
    }

    const autoDeactivated = result.autoDeactivated ?? [];
    res.json({
      record: result.updated,
      auto_deactivated: autoDeactivated.length > 0,
      auto_deactivated_codes: autoDeactivated,
      reconciliation_notes: result.reconciliationNotes ?? [],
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

    const { person_ids, event_id, status, change_reason } = parsed.data;
    const adminId = req.admin!.id;

    const result = await withTransaction(async (client) => {
      const event = await queryOne<{
        id: string;
        event_date: string;
        status: string;
      }>(
        'SELECT id, event_date::text AS event_date, status FROM sabha_events WHERE id = $1 FOR SHARE',
        [event_id],
        client
      );

      if (!event) return { error: 'Sabha event not found', statusCode: 404 as const };
      if (event.status === 'Cancelled') {
        return { error: 'Attendance cannot be marked for a cancelled event.', statusCode: 400 as const };
      }
      if (event.status === 'Completed') {
        return {
          error: 'Completed events cannot be bulk-marked. Reopen the event first.',
          statusCode: 400 as const,
        };
      }

      const eligible = await query<{ id: string }>(
        `SELECT id FROM people
         WHERE id = ANY($1::uuid[])
           AND deleted_at IS NULL
           AND status = 'Active'
           AND registration_date <= $2::date`,
        [person_ids, event.event_date],
        client
      );
      const eligibleIds = eligible.map((e) => e.id);

      let inserted = 0;
      let updated = 0;

      for (const personId of eligibleIds) {
        const existing = await queryOne<{ id: number; status: 'Present' | 'Absent' }>(
          'SELECT id, status FROM attendance WHERE person_id = $1 AND event_id = $2 FOR UPDATE',
          [personId, event_id],
          client
        );
        if (!existing) {
          await execute(
            `INSERT INTO attendance (person_id, event_id, status, marked_at, updated_at, marked_by)
             VALUES ($1, $2, $3, NOW(), NOW(), $4)`,
            [personId, event_id, status, adminId],
            client
          );
          inserted++;
        } else if (existing.status !== status) {
          await execute(
            'UPDATE attendance SET status = $1, updated_at = NOW(), marked_by = $2 WHERE id = $3',
            [status, adminId, existing.id],
            client
          );
          await execute(
            `INSERT INTO attendance_audit_logs (attendance_id, previous_status, new_status, changed_by, changed_at, change_reason)
             VALUES ($1, $2, $3, $4, NOW(), $5)`,
            [existing.id, existing.status, status, adminId, change_reason || 'Bulk attendance update'],
            client
          );
          updated++;
        }
      }

      return { inserted, updated, skipped: person_ids.length - eligibleIds.length };
    });

    if ('error' in result && result.error) {
      res.status(result.statusCode ?? 400).json({ error: result.error });
      return;
    }

    const insertedCount = result.inserted ?? 0;
    const updatedCount = result.updated ?? 0;
    res.json({
      message: `Marked ${insertedCount + updatedCount} attendance records`,
      inserted: insertedCount,
      updated: updatedCount,
      skipped: result.skipped ?? 0,
      auto_deactivated_codes: [],
    });
  })
);

export default router;
