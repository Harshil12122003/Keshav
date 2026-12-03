import { Router, Response } from 'express';
import { z } from 'zod';
import { getPersonPrefix, updatePersonPrefix } from '../db/database';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { asyncHandler } from '../utils/asyncHandler';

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

router.get(
  '/',
  asyncHandler<AuthRequest>(async (_req, res: Response) => {
    const person_id_prefix = await getPersonPrefix();
    res.json({ person_id_prefix });
  })
);

router.put(
  '/person-prefix',
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const parsed = prefixSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid ID prefix' });
      return;
    }

    const updatedPrefix = await updatePersonPrefix(parsed.data.prefix);
    res.json({
      person_id_prefix: updatedPrefix,
      message: `Updated ID prefix to ${updatedPrefix} for future registrations (existing member IDs remain permanent)`,
    });
  })
);

export default router;
