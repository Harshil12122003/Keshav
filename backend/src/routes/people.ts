import { Router, Response } from 'express';
import { z } from 'zod';
import {
  allocateNextPersonCode,
  peekNextPersonCode,
  query,
  queryOne,
  SqlParam,
  withTransaction,
} from '../db/database';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { asyncHandler } from '../utils/asyncHandler';
import { getTodayKolkataDate } from '../utils/time';

const router = Router();
router.use(requireAuth);

const uuidSchema = z.string().uuid('Invalid member ID');

const createPersonSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
  mobile_number: z.string().trim().max(20).optional().or(z.literal('')),
  address: z.string().trim().max(255).optional().or(z.literal('')),
  registration_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Registration date must be YYYY-MM-DD')
    .optional(),
  status: z.enum(['Active', 'Inactive']).optional().default('Active'),
  person_code: z.string().trim().max(30).optional(),
});

const updatePersonSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
  mobile_number: z.string().trim().max(20).optional().or(z.literal('')),
  address: z.string().trim().max(255).optional().or(z.literal('')),
  status: z.enum(['Active', 'Inactive']),
  status_reason: z.string().trim().max(255).optional(),
});

const statusPatchSchema = z.object({
  status: z.enum(['Active', 'Inactive']),
  reason: z.string().trim().max(255).optional(),
});

const reactivateSchema = z.object({
  reason: z.string().trim().min(3, 'Reactivation reason must be at least 3 characters').max(255).optional(),
});

router.get(
  '/',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : 'All';
    const includeDeleted = req.query.includeDeleted === 'true';

    const conditions: string[] = [];
    const params: SqlParam[] = [];

    if (status === 'Deleted') {
      conditions.push('p.deleted_at IS NOT NULL');
    } else {
      if (!includeDeleted) {
        conditions.push('p.deleted_at IS NULL');
      }
      if (status === 'Active' || status === 'Inactive') {
        params.push(status);
        conditions.push(`p.status = $${params.length}`);
      }
    }

    if (search) {
      params.push(`%${search}%`);
      const pIdx = params.length;
      conditions.push(
        `(LOWER(p.person_code) LIKE LOWER($${pIdx}) OR LOWER(p.full_name) LIKE LOWER($${pIdx}) OR COALESCE(p.mobile_number, '') LIKE $${pIdx})`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const people = await query(
      `SELECT
         p.*,
         p.person_code AS member_code,
         p.registration_date::text AS registration_date,
         (
           SELECT COUNT(*)::int
           FROM (
             SELECT a.status
             FROM sabha_events se
             JOIN attendance a ON a.event_id = se.id AND a.person_id = p.id
             WHERE se.status = 'Completed'
               AND se.counts_for_absence = TRUE
               AND se.event_date >= p.registration_date
             ORDER BY se.event_date DESC, se.start_time DESC NULLS LAST, se.created_at DESC
             LIMIT 4
           ) last4
           WHERE last4.status = 'Absent'
         ) AS recent_absences_count
       FROM people p
       ${whereClause}
       ORDER BY p.person_code ASC`,
      params
    );

    const counts = await queryOne<{
      active_count: number;
      inactive_count: number;
      deleted_count: number;
    }>(
      `SELECT
         COUNT(*) FILTER (WHERE deleted_at IS NULL AND status = 'Active')::int AS active_count,
         COUNT(*) FILTER (WHERE deleted_at IS NULL AND status = 'Inactive')::int AS inactive_count,
         COUNT(*) FILTER (WHERE deleted_at IS NOT NULL)::int AS deleted_count
       FROM people`
    );

    const nextCode = await peekNextPersonCode();

    res.json({
      people,
      next_person_code: nextCode,
      counts: counts ?? { active_count: 0, inactive_count: 0, deleted_count: 0 },
    });
  })
);

router.post(
  '/',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const parsed = createPersonSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid person data' });
      return;
    }

    const { full_name, mobile_number, address, status } = parsed.data;
    const regDate = parsed.data.registration_date || getTodayKolkataDate();

    const result = await withTransaction(async (client) => {
      const customCode = parsed.data.person_code?.trim().toUpperCase();
      let personCode: string;

      if (customCode) {
        const existing = await queryOne(
          'SELECT id FROM people WHERE LOWER(person_code) = LOWER($1)',
          [customCode],
          client
        );
        if (existing) {
          return { error: `Member ID ${customCode} already exists`, statusCode: 409 as const };
        }
        personCode = customCode;
      } else {
        personCode = await allocateNextPersonCode(client);
      }

      const created = await queryOne<{ id: string }>(
        `INSERT INTO people
           (person_code, full_name, mobile_number, address, registration_date, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5::date, $6, NOW(), NOW())
         RETURNING *, person_code AS member_code, registration_date::text AS registration_date`,
        [personCode, full_name, mobile_number || null, address || null, regDate, status],
        client
      );

      await client.query(
        `INSERT INTO person_status_history
           (person_id, previous_status, new_status, reason, trigger_type, changed_by)
         VALUES ($1, NULL, $2, 'Initial member registration', 'MANUAL', $3)`,
        [created!.id, status, req.admin!.id]
      );

      return { person: created };
    });

    if ('error' in result && result.error) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    res.status(201).json({ person: result.person });
  })
);

router.get(
  '/:id',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const idParsed = uuidSchema.safeParse(req.params.id);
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

    const stats = await queryOne<{
      total_marked: number;
      present_count: number;
      absent_count: number;
    }>(
      `SELECT
         COUNT(*)::int AS total_marked,
         COALESCE(SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END), 0)::int AS present_count,
         COALESCE(SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END), 0)::int AS absent_count
       FROM attendance
       WHERE person_id = $1`,
      [idParsed.data]
    );

    const totalMarked = stats?.total_marked || 0;
    const presentCount = stats?.present_count || 0;
    const absentCount = stats?.absent_count || 0;

    res.json({
      person,
      stats: {
        total_marked: totalMarked,
        present_count: presentCount,
        absent_count: absentCount,
        attendance_percentage:
          totalMarked > 0 ? Math.round((presentCount / totalMarked) * 1000) / 10 : 0,
      },
    });
  })
);

router.get(
  '/:id/history',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const idParsed = uuidSchema.safeParse(req.params.id);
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

    const statusHistory = await query(
      `SELECT h.*, adm.username AS changed_by_username
       FROM person_status_history h
       LEFT JOIN admins adm ON adm.id = h.changed_by
       WHERE h.person_id = $1
       ORDER BY h.changed_at DESC`,
      [idParsed.data]
    );

    const attendanceHistory = await query(
      `SELECT
         a.id,
         a.event_id,
         se.event_name,
         se.event_date::text AS event_date,
         se.start_time::text AS start_time,
         se.status AS event_status,
         se.counts_for_absence,
         s.session_name,
         a.status,
         a.marked_at,
         a.updated_at,
         adm.username AS marked_by_username
       FROM attendance a
       JOIN sabha_events se ON se.id = a.event_id
       JOIN sessions s ON s.id = se.session_id
       JOIN admins adm ON adm.id = a.marked_by
       WHERE a.person_id = $1
       ORDER BY se.event_date DESC, se.start_time DESC NULLS LAST, a.marked_at DESC`,
      [idParsed.data]
    );

    res.json({
      person,
      status_history: statusHistory,
      attendance_history: attendanceHistory,
    });
  })
);

router.put(
  '/:id',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const idParsed = uuidSchema.safeParse(req.params.id);
    if (!idParsed.success) {
      res.status(400).json({ error: 'Invalid member ID' });
      return;
    }

    const parsed = updatePersonSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid member data' });
      return;
    }

    const result = await withTransaction(async (client) => {
      const existing = await queryOne<{
        id: string;
        status: 'Active' | 'Inactive';
        deleted_at: string | null;
      }>('SELECT id, status, deleted_at::text AS deleted_at FROM people WHERE id = $1 FOR UPDATE', [
        idParsed.data,
      ], client);

      if (!existing) return { error: 'Member not found', statusCode: 404 as const };
      if (existing.deleted_at) {
        return { error: 'Soft-deleted members cannot be edited.', statusCode: 400 as const };
      }

      const { full_name, mobile_number, address, status, status_reason } = parsed.data;

      const updated = await queryOne(
        `UPDATE people
         SET full_name = $1, mobile_number = $2, address = $3, status = $4, updated_at = NOW()
         WHERE id = $5
         RETURNING *, person_code AS member_code, registration_date::text AS registration_date`,
        [full_name, mobile_number || null, address || null, status, existing.id],
        client
      );

      if (existing.status !== status) {
        await client.query(
          `INSERT INTO person_status_history
             (person_id, previous_status, new_status, reason, trigger_type, changed_by)
           VALUES ($1, $2, $3, $4, 'MANUAL', $5)`,
          [
            existing.id,
            existing.status,
            status,
            status_reason || 'Manual status update by admin',
            req.admin!.id,
          ]
        );
      }

      return { person: updated };
    });

    if ('error' in result && result.error) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    res.json({ person: result.person });
  })
);

router.patch(
  '/:id/status',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const idParsed = uuidSchema.safeParse(req.params.id);
    if (!idParsed.success) {
      res.status(400).json({ error: 'Invalid member ID' });
      return;
    }

    const parsed = statusPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid status' });
      return;
    }

    const result = await withTransaction(async (client) => {
      const existing = await queryOne<{
        id: string;
        status: 'Active' | 'Inactive';
        deleted_at: string | null;
      }>('SELECT id, status, deleted_at::text AS deleted_at FROM people WHERE id = $1 FOR UPDATE', [
        idParsed.data,
      ], client);

      if (!existing) return { error: 'Member not found', statusCode: 404 as const };
      if (existing.deleted_at) {
        return { error: 'Soft-deleted members cannot change status.', statusCode: 400 as const };
      }

      const updated = await queryOne(
        `UPDATE people SET status = $1, updated_at = NOW() WHERE id = $2
         RETURNING *, person_code AS member_code, registration_date::text AS registration_date`,
        [parsed.data.status, existing.id],
        client
      );

      if (existing.status !== parsed.data.status) {
        await client.query(
          `INSERT INTO person_status_history
             (person_id, previous_status, new_status, reason, trigger_type, changed_by)
           VALUES ($1, $2, $3, $4, 'MANUAL', $5)`,
          [
            existing.id,
            existing.status,
            parsed.data.status,
            parsed.data.reason || 'Manual status update by admin',
            req.admin!.id,
          ]
        );
      }

      return { person: updated };
    });

    if ('error' in result && result.error) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    res.json({ person: result.person });
  })
);

router.post(
  '/:id/reactivate',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const idParsed = uuidSchema.safeParse(req.params.id);
    if (!idParsed.success) {
      res.status(400).json({ error: 'Invalid member ID' });
      return;
    }

    const parsed = reactivateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid reactivation payload' });
      return;
    }

    const reason = parsed.data.reason || 'Manual admin reactivation';

    const result = await withTransaction(async (client) => {
      const existing = await queryOne<{
        id: string;
        person_code: string;
        full_name: string;
        status: 'Active' | 'Inactive';
        deleted_at: string | null;
      }>(
        'SELECT id, person_code, full_name, status, deleted_at::text AS deleted_at FROM people WHERE id = $1 FOR UPDATE',
        [idParsed.data],
        client
      );

      if (!existing) return { error: 'Member not found', statusCode: 404 as const };
      if (existing.deleted_at) {
        return { error: 'Soft-deleted members cannot be reactivated.', statusCode: 400 as const };
      }
      if (existing.status === 'Active') {
        return { error: `${existing.person_code} is already Active.`, statusCode: 400 as const };
      }

      const updated = await queryOne(
        `UPDATE people SET status = 'Active', updated_at = NOW() WHERE id = $1
         RETURNING *, person_code AS member_code, registration_date::text AS registration_date`,
        [existing.id],
        client
      );

      await client.query(
        `INSERT INTO person_status_history
           (person_id, previous_status, new_status, reason, trigger_type, changed_by)
         VALUES ($1, $2, 'Active', $3, 'MANUAL', $4)`,
        [existing.id, existing.status, reason, req.admin!.id]
      );

      return { person: updated };
    });

    if ('error' in result && result.error) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    res.json({
      person: result.person,
      message: 'Member reactivated with full attendance history preserved.',
    });
  })
);

/**
 * DELETE /api/people/:id
 * Soft-deletes a member using deleted_at.
 * Never deletes historical attendance or audit logs, and never renumbers existing member IDs.
 */
router.delete(
  '/:id',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const idParsed = uuidSchema.safeParse(req.params.id);
    if (!idParsed.success) {
      res.status(400).json({ error: 'Invalid member ID' });
      return;
    }

    const result = await withTransaction(async (client) => {
      const existing = await queryOne<{
        id: string;
        person_code: string;
        full_name: string;
        deleted_at: string | null;
      }>(
        'SELECT id, person_code, full_name, deleted_at::text AS deleted_at FROM people WHERE id = $1 FOR UPDATE',
        [idParsed.data],
        client
      );

      if (!existing) return { error: 'Member not found', statusCode: 404 as const };
      if (existing.deleted_at) {
        return { error: 'Member is already soft-deleted.', statusCode: 400 as const };
      }

      const updated = await queryOne(
        `UPDATE people
         SET deleted_at = NOW(), deleted_by = $1, updated_at = NOW()
         WHERE id = $2
         RETURNING *, person_code AS member_code, registration_date::text AS registration_date`,
        [req.admin!.id, existing.id],
        client
      );

      return { person: updated, existing };
    });

    if ('error' in result && result.error) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    res.json({
      person: result.person,
      message: `Soft-deleted ${result.existing!.full_name} (${result.existing!.person_code}). Permanent ID and historical attendance preserved.`,
    });
  })
);

export default router;
