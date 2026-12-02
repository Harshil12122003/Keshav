import { Router, Response } from 'express';
import { z } from 'zod';
import {
  execute,
  generateNextPersonCode,
  query,
  queryOne,
  renumberAllPeople,
  SqlParam,
  withTransaction,
} from '../db/database';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { asyncHandler } from '../utils/asyncHandler';
import { getTodayKolkataDate } from '../utils/time';

const router = Router();
router.use(requireAuth);

const createPersonSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
  mobile_number: z.string().trim().max(20).optional().or(z.literal('')),
  address: z.string().trim().max(255).optional().or(z.literal('')),
  status: z.enum(['Active', 'Inactive']).optional().default('Active'),
  person_code: z.string().trim().max(30).optional(),
});

const updatePersonSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
  mobile_number: z.string().trim().max(20).optional().or(z.literal('')),
  address: z.string().trim().max(255).optional().or(z.literal('')),
  status: z.enum(['Active', 'Inactive']),
});

const statusPatchSchema = z.object({
  status: z.enum(['Active', 'Inactive']),
});

router.get(
  '/',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : 'All';

    const conditions: string[] = [];
    const params: SqlParam[] = [];

    if (status === 'Active' || status === 'Inactive') {
      params.push(status);
      conditions.push(`status = $${params.length}`);
    }

    if (search) {
      params.push(`%${search}%`);
      const pIdx = params.length;
      conditions.push(
        `(LOWER(person_code) LIKE LOWER($${pIdx}) OR LOWER(full_name) LIKE LOWER($${pIdx}) OR mobile_number LIKE $${pIdx})`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const people = await query(`SELECT * FROM people ${whereClause} ORDER BY person_code ASC`, params);
    const nextCode = await generateNextPersonCode();

    res.json({
      people,
      next_person_code: nextCode,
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
    const personCode = parsed.data.person_code?.trim() || (await generateNextPersonCode());

    const existing = await queryOne(
      'SELECT id FROM people WHERE LOWER(person_code) = LOWER($1)',
      [personCode]
    );

    if (existing) {
      res.status(409).json({ error: `Person ID ${personCode} already exists` });
      return;
    }

    const today = getTodayKolkataDate();
    const nowIso = new Date().toISOString();

    const created = await queryOne(
      `INSERT INTO people (person_code, full_name, mobile_number, address, registration_date, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        personCode.toUpperCase(),
        full_name,
        mobile_number || null,
        address || null,
        today,
        status,
        nowIso,
        nowIso,
      ]
    );

    res.status(201).json({ person: created });
  })
);

router.get(
  '/:id',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid person ID' });
      return;
    }

    const person = await queryOne('SELECT * FROM people WHERE id = $1', [id]);
    if (!person) {
      res.status(404).json({ error: 'Person not found' });
      return;
    }

    const stats = await queryOne<{
      total_marked: number;
      present_count: number;
      absent_count: number;
    }>(
      `SELECT
         COUNT(*)::int as total_marked,
         COALESCE(SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END), 0)::int as present_count,
         COALESCE(SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END), 0)::int as absent_count
       FROM attendance
       WHERE person_id = $1`,
      [id]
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

router.put(
  '/:id',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid person ID' });
      return;
    }

    const parsed = updatePersonSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid person data' });
      return;
    }

    const existing = await queryOne('SELECT id FROM people WHERE id = $1', [id]);
    if (!existing) {
      res.status(404).json({ error: 'Person not found' });
      return;
    }

    const { full_name, mobile_number, address, status } = parsed.data;
    const nowIso = new Date().toISOString();

    const updated = await queryOne(
      `UPDATE people
       SET full_name = $1, mobile_number = $2, address = $3, status = $4, updated_at = $5
       WHERE id = $6
       RETURNING *`,
      [full_name, mobile_number || null, address || null, status, nowIso, id]
    );

    res.json({ person: updated });
  })
);

router.patch(
  '/:id/status',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid person ID' });
      return;
    }

    const parsed = statusPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid status' });
      return;
    }

    const existing = await queryOne('SELECT id FROM people WHERE id = $1', [id]);
    if (!existing) {
      res.status(404).json({ error: 'Person not found' });
      return;
    }

    const nowIso = new Date().toISOString();
    const updated = await queryOne(
      'UPDATE people SET status = $1, updated_at = $2 WHERE id = $3 RETURNING *',
      [parsed.data.status, nowIso, id]
    );

    res.json({ person: updated });
  })
);

router.delete(
  '/:id',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid person ID' });
      return;
    }

    const existing = await queryOne<{ id: number; person_code: string; full_name: string }>(
      'SELECT id, person_code, full_name FROM people WHERE id = $1',
      [id]
    );

    if (!existing) {
      res.status(404).json({ error: 'Person not found' });
      return;
    }

    await withTransaction(async (client) => {
      await execute(
        'DELETE FROM attendance_audit_logs WHERE attendance_id IN (SELECT id FROM attendance WHERE person_id = $1)',
        [id],
        client
      );
      await execute('DELETE FROM attendance WHERE person_id = $1', [id], client);
      await execute('DELETE FROM people WHERE id = $1', [id], client);
    });

    // Automatically shift remaining person numbers sequentially (001, 002, ...)
    await renumberAllPeople();

    res.json({
      message: `Removed ${existing.full_name} (${existing.person_code}) and renumbered remaining members`,
    });
  })
);

export default router;
