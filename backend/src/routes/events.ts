import { Router, Response } from 'express';
import { z } from 'zod';
import { query, queryOne, SqlParam, withTransaction } from '../db/database';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { autoDeactivateAbsentMembers } from '../services/autoDeactivateAbsent';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();
router.use(requireAuth);

const uuidSchema = z.string().uuid('Invalid event ID');

const createEventSchema = z.object({
  session_id: z.number().int().positive(),
  event_name: z.string().trim().min(2, 'Event name must be at least 2 characters').max(120),
  event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Event date must be YYYY-MM-DD'),
  start_time: z
    .string()
    .regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Start time must be HH:MM')
    .nullable()
    .optional(),
  end_time: z
    .string()
    .regex(/^\d{2}:\d{2}(:\d{2})?$/, 'End time must be HH:MM')
    .nullable()
    .optional(),
  counts_for_absence: z.boolean().optional().default(true),
});

const updateEventSchema = createEventSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  'At least one field is required to update'
);

const reasonSchema = z.object({
  reason: z.string().trim().min(3, 'A reason of at least 3 characters is required').max(255),
});

const optionalReasonSchema = z.object({
  reason: z.string().trim().max(255).optional(),
});

router.get(
  '/',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const sessionId = req.query.sessionId ? Number(req.query.sessionId) : null;
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate.trim() : '';
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate.trim() : '';

    const conditions: string[] = [];
    const params: SqlParam[] = [];

    if (status && ['Scheduled', 'In Progress', 'Completed', 'Cancelled'].includes(status)) {
      params.push(status);
      conditions.push(`se.status = $${params.length}`);
    }
    if (sessionId && Number.isInteger(sessionId)) {
      params.push(sessionId);
      conditions.push(`se.session_id = $${params.length}`);
    }
    if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      params.push(startDate);
      conditions.push(`se.event_date >= $${params.length}::date`);
    }
    if (endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      params.push(endDate);
      conditions.push(`se.event_date <= $${params.length}::date`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const events = await query(
      `SELECT
         se.*,
         se.event_date::text AS event_date,
         s.session_name,
         adm.username AS completed_by_username,
         (SELECT COUNT(*)::int FROM attendance a WHERE a.event_id = se.id AND a.status = 'Present') AS present_count,
         (SELECT COUNT(*)::int FROM attendance a WHERE a.event_id = se.id AND a.status = 'Absent') AS absent_count,
         (SELECT COUNT(*)::int FROM people p WHERE p.status = 'Active' AND p.deleted_at IS NULL AND p.registration_date <= se.event_date) AS eligible_count
       FROM sabha_events se
       JOIN sessions s ON s.id = se.session_id
       LEFT JOIN admins adm ON adm.id = se.completed_by
       ${whereClause}
       ORDER BY se.event_date DESC, se.start_time DESC NULLS LAST, se.created_at DESC`,
      params
    );

    res.json({ events });
  })
);

router.get(
  '/:id',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const idParsed = uuidSchema.safeParse(req.params.id);
    if (!idParsed.success) {
      res.status(400).json({ error: 'Invalid event ID' });
      return;
    }

    const event = await queryOne(
      `SELECT
         se.*,
         se.event_date::text AS event_date,
         s.session_name,
         adm.username AS completed_by_username,
         (SELECT COUNT(*)::int FROM attendance a WHERE a.event_id = se.id AND a.status = 'Present') AS present_count,
         (SELECT COUNT(*)::int FROM attendance a WHERE a.event_id = se.id AND a.status = 'Absent') AS absent_count,
         (SELECT COUNT(*)::int FROM people p WHERE p.status = 'Active' AND p.deleted_at IS NULL AND p.registration_date <= se.event_date) AS eligible_count
       FROM sabha_events se
       JOIN sessions s ON s.id = se.session_id
       LEFT JOIN admins adm ON adm.id = se.completed_by
       WHERE se.id = $1`,
      [idParsed.data]
    );

    if (!event) {
      res.status(404).json({ error: 'Sabha event not found' });
      return;
    }

    const auditLogs = await query(
      `SELECT l.*, adm.username AS changed_by_username
       FROM event_audit_logs l
       JOIN admins adm ON adm.id = l.changed_by
       WHERE l.event_id = $1
       ORDER BY l.changed_at DESC`,
      [idParsed.data]
    );

    res.json({ event, audit_logs: auditLogs });
  })
);

router.post(
  '/',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const parsed = createEventSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid event data' });
      return;
    }

    const { session_id, event_name, event_date, start_time, end_time, counts_for_absence } =
      parsed.data;

    const session = await queryOne('SELECT id FROM sessions WHERE id = $1', [session_id]);
    if (!session) {
      res.status(404).json({ error: 'Session category not found' });
      return;
    }

    const created = await withTransaction(async (client) => {
      const evt = await queryOne<{ id: string }>(
        `INSERT INTO sabha_events
           (session_id, event_name, event_date, start_time, end_time, timezone, status, counts_for_absence)
         VALUES ($1, $2, $3::date, $4::time, $5::time, 'Asia/Kolkata', 'Scheduled', $6)
         RETURNING *, event_date::text AS event_date`,
        [session_id, event_name, event_date, start_time ?? null, end_time ?? null, counts_for_absence],
        client
      );

      await client.query(
        `INSERT INTO event_audit_logs (event_id, action, previous_status, new_status, changed_by, reason)
         VALUES ($1, 'CREATED', NULL, 'Scheduled', $2, 'Event scheduled by admin')`,
        [evt!.id, req.admin!.id]
      );

      return evt!;
    });

    res.status(201).json({ event: created });
  })
);

router.put(
  '/:id',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const idParsed = uuidSchema.safeParse(req.params.id);
    if (!idParsed.success) {
      res.status(400).json({ error: 'Invalid event ID' });
      return;
    }

    const parsed = updateEventSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid event data' });
      return;
    }

    const updated = await withTransaction(async (client) => {
      const existing = await queryOne<{
        id: string;
        session_id: number;
        event_name: string;
        event_date: string;
        start_time: string | null;
        end_time: string | null;
        status: string;
        counts_for_absence: boolean;
      }>('SELECT *, event_date::text AS event_date FROM sabha_events WHERE id = $1 FOR UPDATE', [
        idParsed.data,
      ], client);

      if (!existing) {
        return { error: 'Sabha event not found', statusCode: 404 as const };
      }
      if (existing.status === 'Completed') {
        return {
          error: 'Completed events cannot be edited directly. Reopen the event first if changes are required.',
          statusCode: 400 as const,
        };
      }
      if (existing.status === 'Cancelled') {
        return { error: 'Cancelled events cannot be edited.', statusCode: 400 as const };
      }

      const d = parsed.data;
      if (d.session_id !== undefined) {
        const sess = await queryOne('SELECT id FROM sessions WHERE id = $1', [d.session_id], client);
        if (!sess) return { error: 'Session category not found', statusCode: 404 as const };
      }

      const evt = await queryOne(
        `UPDATE sabha_events
         SET session_id = $1,
             event_name = $2,
             event_date = $3::date,
             start_time = $4::time,
             end_time = $5::time,
             counts_for_absence = $6,
             updated_at = NOW()
         WHERE id = $7
         RETURNING *, event_date::text AS event_date`,
        [
          d.session_id ?? existing.session_id,
          d.event_name ?? existing.event_name,
          d.event_date ?? existing.event_date,
          d.start_time !== undefined ? d.start_time : existing.start_time,
          d.end_time !== undefined ? d.end_time : existing.end_time,
          d.counts_for_absence ?? existing.counts_for_absence,
          existing.id,
        ],
        client
      );

      await client.query(
        `INSERT INTO event_audit_logs (event_id, action, previous_status, new_status, changed_by, reason)
         VALUES ($1, 'UPDATED', $2, $2, $3, 'Event details updated by admin')`,
        [existing.id, existing.status, req.admin!.id]
      );

      return { event: evt };
    });

    if ('error' in updated && updated.error) {
      res.status(updated.statusCode).json({ error: updated.error });
      return;
    }

    res.json({ event: updated.event });
  })
);

router.post(
  '/:id/start',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const idParsed = uuidSchema.safeParse(req.params.id);
    if (!idParsed.success) {
      res.status(400).json({ error: 'Invalid event ID' });
      return;
    }

    const result = await withTransaction(async (client) => {
      const existing = await queryOne<{ id: string; status: string }>(
        'SELECT id, status FROM sabha_events WHERE id = $1 FOR UPDATE',
        [idParsed.data],
        client
      );
      if (!existing) return { error: 'Sabha event not found', statusCode: 404 as const };
      if (existing.status === 'Cancelled') {
        return { error: 'Cancelled events cannot be started.', statusCode: 400 as const };
      }
      if (existing.status === 'Completed') {
        return { error: 'Completed events cannot be started. Reopen first.', statusCode: 400 as const };
      }
      if (existing.status === 'In Progress') {
        const evt = await queryOne(
          'SELECT *, event_date::text AS event_date FROM sabha_events WHERE id = $1',
          [existing.id],
          client
        );
        return { event: evt };
      }

      const evt = await queryOne(
        `UPDATE sabha_events
         SET status = 'In Progress', updated_at = NOW()
         WHERE id = $1
         RETURNING *, event_date::text AS event_date`,
        [existing.id],
        client
      );

      await client.query(
        `INSERT INTO event_audit_logs (event_id, action, previous_status, new_status, changed_by, reason)
         VALUES ($1, 'STARTED', $2, 'In Progress', $3, 'Attendance session started')`,
        [existing.id, existing.status, req.admin!.id]
      );

      return { event: evt };
    });

    if ('error' in result && result.error) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    res.json({ event: result.event });
  })
);

router.post(
  '/:id/cancel',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const idParsed = uuidSchema.safeParse(req.params.id);
    if (!idParsed.success) {
      res.status(400).json({ error: 'Invalid event ID' });
      return;
    }

    const bodyParsed = optionalReasonSchema.safeParse(req.body ?? {});
    const reason = bodyParsed.success ? bodyParsed.data.reason || 'Event cancelled by admin' : 'Event cancelled by admin';

    const result = await withTransaction(async (client) => {
      const existing = await queryOne<{ id: string; status: string }>(
        'SELECT id, status FROM sabha_events WHERE id = $1 FOR UPDATE',
        [idParsed.data],
        client
      );
      if (!existing) return { error: 'Sabha event not found', statusCode: 404 as const };
      if (existing.status === 'Completed') {
        return { error: 'Completed events cannot be cancelled.', statusCode: 400 as const };
      }
      if (existing.status === 'Cancelled') {
        const evt = await queryOne(
          'SELECT *, event_date::text AS event_date FROM sabha_events WHERE id = $1',
          [existing.id],
          client
        );
        return { event: evt };
      }

      const evt = await queryOne(
        `UPDATE sabha_events
         SET status = 'Cancelled',
             cancelled_at = NOW(),
             cancelled_by = $1,
             cancel_reason = $2,
             updated_at = NOW()
         WHERE id = $3
         RETURNING *, event_date::text AS event_date`,
        [req.admin!.id, reason, existing.id],
        client
      );

      await client.query(
        `INSERT INTO event_audit_logs (event_id, action, previous_status, new_status, changed_by, reason)
         VALUES ($1, 'CANCELLED', $2, 'Cancelled', $3, $4)`,
        [existing.id, existing.status, req.admin!.id, reason]
      );

      return { event: evt };
    });

    if ('error' in result && result.error) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    res.json({ event: result.event });
  })
);

/**
 * POST /api/events/:id/complete
 * Atomic, idempotent event finalization:
 * - Locks event row with SELECT ... FOR UPDATE
 * - Excludes soft-deleted members & members registered after event_date
 * - Inserts Absent for unmarked eligible Active members
 * - Preserves already marked attendance
 * - Marks event Completed
 * - Runs 4-consecutive-absence automation & logs status history + event audit
 */
router.post(
  '/:id/complete',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const idParsed = uuidSchema.safeParse(req.params.id);
    if (!idParsed.success) {
      res.status(400).json({ error: 'Invalid event ID' });
      return;
    }

    const adminId = req.admin!.id;

    const result = await withTransaction(async (client) => {
      const event = await queryOne<{
        id: string;
        event_name: string;
        event_date: string;
        status: string;
        counts_for_absence: boolean;
      }>(
        'SELECT id, event_name, event_date::text AS event_date, status, counts_for_absence FROM sabha_events WHERE id = $1 FOR UPDATE',
        [idParsed.data],
        client
      );

      if (!event) {
        return { error: 'Sabha event not found', statusCode: 404 as const };
      }
      if (event.status === 'Cancelled') {
        return { error: 'A cancelled event can never be completed.', statusCode: 400 as const };
      }
      if (event.status === 'Completed') {
        const existingEvt = await queryOne(
          'SELECT *, event_date::text AS event_date FROM sabha_events WHERE id = $1',
          [event.id],
          client
        );
        return {
          event: existingEvt,
          already_completed: true,
          auto_marked_absent: 0,
          auto_deactivated_codes: [] as string[],
        };
      }

      // Insert Absent for eligible Active members not yet marked for this event
      const insertRes = await client.query(
        `INSERT INTO attendance (person_id, event_id, status, marked_at, updated_at, marked_by)
         SELECT p.id, $1, 'Absent', NOW(), NOW(), $2
         FROM people p
         WHERE p.status = 'Active'
           AND p.deleted_at IS NULL
           AND p.registration_date <= $3::date
           AND NOT EXISTS (
             SELECT 1 FROM attendance a
             WHERE a.person_id = p.id AND a.event_id = $1
           )
         ON CONFLICT (person_id, event_id) DO NOTHING`,
        [event.id, adminId, event.event_date]
      );

      const autoMarkedAbsent = insertRes.rowCount ?? 0;

      const completedEvt = await queryOne(
        `UPDATE sabha_events
         SET status = 'Completed',
             completed_at = NOW(),
             completed_by = $1,
             updated_at = NOW()
         WHERE id = $2
         RETURNING *, event_date::text AS event_date`,
        [adminId, event.id],
        client
      );

      // Evaluate 4-absence rule only if this event counts for absence
      const deactivatedCodes = event.counts_for_absence
        ? await autoDeactivateAbsentMembers(client, undefined, adminId)
        : [];

      await client.query(
        `INSERT INTO event_audit_logs
           (event_id, action, previous_status, new_status, changed_by, reason, metadata)
         VALUES ($1, 'COMPLETED', $2, 'Completed', $3, 'Event finalized and unmarked eligible members marked Absent', $4::jsonb)`,
        [
          event.id,
          event.status,
          adminId,
          JSON.stringify({
            auto_marked_absent: autoMarkedAbsent,
            auto_deactivated_codes: deactivatedCodes,
          }),
        ]
      );

      return {
        event: completedEvt,
        already_completed: false,
        auto_marked_absent: autoMarkedAbsent,
        auto_deactivated_codes: deactivatedCodes,
      };
    });

    if ('error' in result && result.error) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    res.json(result);
  })
);

router.post(
  '/:id/reopen',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const idParsed = uuidSchema.safeParse(req.params.id);
    if (!idParsed.success) {
      res.status(400).json({ error: 'Invalid event ID' });
      return;
    }

    const bodyParsed = reasonSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      res.status(400).json({ error: bodyParsed.error.errors[0]?.message || 'Reopen reason is required' });
      return;
    }

    const result = await withTransaction(async (client) => {
      const existing = await queryOne<{ id: string; status: string }>(
        'SELECT id, status FROM sabha_events WHERE id = $1 FOR UPDATE',
        [idParsed.data],
        client
      );
      if (!existing) return { error: 'Sabha event not found', statusCode: 404 as const };
      if (existing.status !== 'Completed') {
        return { error: 'Only completed events can be reopened.', statusCode: 400 as const };
      }

      const evt = await queryOne(
        `UPDATE sabha_events
         SET status = 'In Progress',
             updated_at = NOW()
         WHERE id = $1
         RETURNING *, event_date::text AS event_date`,
        [existing.id],
        client
      );

      await client.query(
        `INSERT INTO event_audit_logs (event_id, action, previous_status, new_status, changed_by, reason)
         VALUES ($1, 'REOPENED', 'Completed', 'In Progress', $2, $3)`,
        [existing.id, req.admin!.id, bodyParsed.data.reason]
      );

      return { event: evt };
    });

    if ('error' in result && result.error) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    res.json({ event: result.event });
  })
);

export default router;
