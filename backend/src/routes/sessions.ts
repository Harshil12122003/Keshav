import { Router, Response } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database';
import { AuthRequest, requireAuth } from '../middleware/auth';

const router = Router();
router.use(requireAuth);

const sessionSchema = z.object({
  session_name: z.string().trim().min(2, 'Session name must be at least 2 characters').max(80),
  description: z.string().trim().max(255).optional().or(z.literal('')),
});

router.get('/', (_req: AuthRequest, res: Response) => {
  const db = getDb();
  const sessions = db.prepare('SELECT * FROM sessions ORDER BY id ASC').all();
  res.json({ sessions });
});

router.post('/', (req: AuthRequest, res: Response) => {
  const parsed = sessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid session data' });
    return;
  }

  const db = getDb();
  const { session_name, description } = parsed.data;

  const existing = db
    .prepare('SELECT id FROM sessions WHERE LOWER(session_name) = LOWER(?)')
    .get(session_name);
  if (existing) {
    res.status(409).json({ error: `Session "${session_name}" already exists` });
    return;
  }

  const nowIso = new Date().toISOString();
  const result = db
    .prepare('INSERT INTO sessions (session_name, description, created_at) VALUES (?, ?, ?)')
    .run(session_name, description || null, nowIso);

  const created = db.prepare('SELECT * FROM sessions WHERE id = ?').get(Number(result.lastInsertRowid));
  res.status(201).json({ session: created });
});

router.put('/:id', (req: AuthRequest, res: Response) => {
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

  const db = getDb();
  const existing = db.prepare('SELECT id FROM sessions WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }

  const duplicate = db
    .prepare('SELECT id FROM sessions WHERE LOWER(session_name) = LOWER(?) AND id != ?')
    .get(parsed.data.session_name, id);
  if (duplicate) {
    res.status(409).json({ error: `Session "${parsed.data.session_name}" already exists` });
    return;
  }

  db.prepare('UPDATE sessions SET session_name = ?, description = ? WHERE id = ?').run(
    parsed.data.session_name,
    parsed.data.description || null,
    id
  );

  const updated = db.prepare('SELECT * FROM sessions WHERE id = ?').get(id);
  res.json({ session: updated });
});

router.delete('/:id', (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid session ID' });
    return;
  }

  const db = getDb();
  const existing = db.prepare('SELECT id, session_name FROM sessions WHERE id = ?').get(id) as
    | { id: number; session_name: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }

  const totalSessions = (db.prepare('SELECT COUNT(*) as cnt FROM sessions').get() as { cnt: number }).cnt;
  if (totalSessions <= 1) {
    res.status(400).json({ error: 'At least one attendance session must remain.' });
    return;
  }

  db.exec('BEGIN TRANSACTION;');
  try {
    db.prepare(
      'DELETE FROM attendance_audit_logs WHERE attendance_id IN (SELECT id FROM attendance WHERE session_id = ?)'
    ).run(id);
    db.prepare('DELETE FROM attendance WHERE session_id = ?').run(id);
    db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  res.json({ message: `Deleted session "${existing.session_name}"` });
});

export default router;
