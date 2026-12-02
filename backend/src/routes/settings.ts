import { Router, Response } from 'express';
import { z } from 'zod';
import { getDb, getPersonPrefix, updatePersonPrefix } from '../db/database';
import { AuthRequest, requireAuth } from '../middleware/auth';

const router = Router();
router.use(requireAuth);

const prefixSchema = z.object({
  prefix: z
    .string()
    .trim()
    .min(1, 'ID prefix is required')
    .max(12, 'ID prefix must be 12 characters or less')
    .regex(/^[A-Za-z0-9]+$/, 'ID prefix can only contain letters and numbers'),
});

router.get('/', (_req: AuthRequest, res: Response) => {
  const db = getDb();
  const person_id_prefix = getPersonPrefix(db);
  res.json({ person_id_prefix });
});

router.put('/person-prefix', (req: AuthRequest, res: Response) => {
  const parsed = prefixSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid ID prefix' });
    return;
  }

  const db = getDb();
  const updatedPrefix = updatePersonPrefix(db, parsed.data.prefix);
  res.json({
    person_id_prefix: updatedPrefix,
    message: `Updated ID series to ${updatedPrefix}-001... for all members`,
  });
});

export default router;
