import { Router, Response } from 'express';
import { z } from 'zod';
import { generateNextPersonCode, getDb, renumberAllPeople } from '../db/database';
import { AuthRequest, requireAuth } from '../middleware/auth';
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

router.get('/', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : 'All';

  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (status === 'Active' || status === 'Inactive') {
    conditions.push('status = ?');
    params.push(status);
  }

  if (search) {
    conditions.push('(LOWER(person_code) LIKE LOWER(?) OR LOWER(full_name) LIKE LOWER(?) OR mobile_number LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const people = db
    .prepare(`SELECT * FROM people ${whereClause} ORDER BY person_code ASC`)
    .all(...params);

  const nextCode = generateNextPersonCode(db);

  res.json({
    people,
    next_person_code: nextCode,
  });
});

router.post('/', (req: AuthRequest, res: Response) => {
  const parsed = createPersonSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid person data' });
    return;
  }

  const db = getDb();
  const { full_name, mobile_number, address, status } = parsed.data;
  const personCode = parsed.data.person_code?.trim() || generateNextPersonCode(db);

  const existing = db
    .prepare('SELECT id FROM people WHERE LOWER(person_code) = LOWER(?)')
    .get(personCode);

  if (existing) {
    res.status(409).json({ error: `Person ID ${personCode} already exists` });
    return;
  }

  const today = getTodayKolkataDate();
  const nowIso = new Date().toISOString();

  const result = db
    .prepare(
      `INSERT INTO people (person_code, full_name, mobile_number, address, registration_date, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      personCode.toUpperCase(),
      full_name,
      mobile_number || null,
      address || null,
      today,
      status,
      nowIso,
      nowIso
    );

  const created = db.prepare('SELECT * FROM people WHERE id = ?').get(Number(result.lastInsertRowid));
  res.status(201).json({ person: created });
});

router.get('/:id', (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid person ID' });
    return;
  }

  const db = getDb();
  const person = db.prepare('SELECT * FROM people WHERE id = ?').get(id);
  if (!person) {
    res.status(404).json({ error: 'Person not found' });
    return;
  }

  const stats = db
    .prepare(
      `SELECT
         COUNT(*) as total_marked,
         SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) as present_count,
         SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END) as absent_count
       FROM attendance
       WHERE person_id = ?`
    )
    .get(id) as { total_marked: number; present_count: number | null; absent_count: number | null };

  res.json({
    person,
    stats: {
      total_marked: stats.total_marked || 0,
      present_count: stats.present_count || 0,
      absent_count: stats.absent_count || 0,
      attendance_percentage:
        stats.total_marked > 0
          ? Math.round(((stats.present_count || 0) / stats.total_marked) * 1000) / 10
          : 0,
    },
  });
});

router.put('/:id', (req: AuthRequest, res: Response) => {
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

  const db = getDb();
  const existing = db.prepare('SELECT id FROM people WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Person not found' });
    return;
  }

  const { full_name, mobile_number, address, status } = parsed.data;
  const nowIso = new Date().toISOString();

  db.prepare(
    `UPDATE people
     SET full_name = ?, mobile_number = ?, address = ?, status = ?, updated_at = ?
     WHERE id = ?`
  ).run(full_name, mobile_number || null, address || null, status, nowIso, id);

  const updated = db.prepare('SELECT * FROM people WHERE id = ?').get(id);
  res.json({ person: updated });
});

router.patch('/:id/status', (req: AuthRequest, res: Response) => {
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

  const db = getDb();
  const existing = db.prepare('SELECT id FROM people WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Person not found' });
    return;
  }

  const nowIso = new Date().toISOString();
  db.prepare('UPDATE people SET status = ?, updated_at = ? WHERE id = ?').run(
    parsed.data.status,
    nowIso,
    id
  );

  const updated = db.prepare('SELECT * FROM people WHERE id = ?').get(id);
  res.json({ person: updated });
});

router.delete('/:id', (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid person ID' });
    return;
  }

  const db = getDb();
  const existing = db
    .prepare('SELECT id, person_code, full_name FROM people WHERE id = ?')
    .get(id) as { id: number; person_code: string; full_name: string } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Person not found' });
    return;
  }

  db.exec('BEGIN TRANSACTION;');
  try {
    db.prepare(
      'DELETE FROM attendance_audit_logs WHERE attendance_id IN (SELECT id FROM attendance WHERE person_id = ?)'
    ).run(id);
    db.prepare('DELETE FROM attendance WHERE person_id = ?').run(id);
    db.prepare('DELETE FROM people WHERE id = ?').run(id);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  // Automatically shift remaining person numbers sequentially (001, 002, ...)
  renumberAllPeople(db);

  res.json({
    message: `Removed ${existing.full_name} (${existing.person_code}) and renumbered remaining members`,
  });
});

export default router;
