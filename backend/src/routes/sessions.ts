import { Router, Response } from 'express';
import { z } from 'zod';
import { execute, query, queryOne } from '../db/database';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();
router.use(requireAuth);

const sessionSchema = z.object({
  session_name: z.string().trim().min(2, 'Session name must be at least 2 characters').max(80),
  description: z.string().trim().max(255).optional().or(z.literal('')),
});

router.get(
  '/',
  asyncHandler<AuthRequest>(async (_req, res: Response) => {
    const sessions = await query('SELECT * FROM sessions ORDER BY id ASC');
    res.json({ sessions });
  })
);

router.post(
  '/',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const parsed = sessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid session data' });
      return;
    }

    const { session_name, description } = parsed.data;

    const existing = await queryOne(
      'SELECT id FROM sessions WHERE LOWER(session_name) = LOWER($1)',
      [session_name]
    );
    if (existing) {
      res.status(409).json({ error: `Session "${session_name}" already exists` });
      return;
    }

    const created = await queryOne(
      'INSERT INTO sessions (session_name, description) VALUES ($1, $2) RETURNING *',
      [session_name, description || null]
    );

    res.status(201).json({ session: created });
  })
);

router.put(
  '/:id',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid session ID' });
      return;
    }

    const parsed = sessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid session data' });
      return;
    }

    const existing = await queryOne('SELECT id FROM sessions WHERE id = $1', [id]);
    if (!existing) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    const duplicate = await queryOne(
      'SELECT id FROM sessions WHERE LOWER(session_name) = LOWER($1) AND id != $2',
      [parsed.data.session_name, id]
    );
    if (duplicate) {
      res.status(409).json({ error: `Session "${parsed.data.session_name}" already exists` });
      return;
    }

    const updated = await queryOne(
      'UPDATE sessions SET session_name = $1, description = $2 WHERE id = $3 RETURNING *',
      [parsed.data.session_name, parsed.data.description || null, id]
    );

    res.json({ session: updated });
  })
);

router.delete(
  '/:id',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid session ID' });
      return;
    }

    const existing = await queryOne<{ id: number; session_name: string }>(
      'SELECT id, session_name FROM sessions WHERE id = $1',
      [id]
    );
    if (!existing) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    const totalRow = await queryOne<{ cnt: number }>('SELECT COUNT(*)::int as cnt FROM sessions');
    if ((totalRow?.cnt ?? 0) <= 1) {
      res.status(400).json({ error: 'At least one session category must remain.' });
      return;
    }

    const eventRef = await queryOne<{ cnt: number }>(
      'SELECT COUNT(*)::int AS cnt FROM sabha_events WHERE session_id = $1',
      [id]
    );
    if ((eventRef?.cnt ?? 0) > 0) {
      res.status(409).json({
        error: `Cannot delete "${existing.session_name}" because ${eventRef!.cnt} Sabha event(s) reference it.`,
      });
      return;
    }

    await execute('DELETE FROM sessions WHERE id = $1', [id]);
    res.json({ message: `Deleted session category "${existing.session_name}"` });
  })
);

export default router;
