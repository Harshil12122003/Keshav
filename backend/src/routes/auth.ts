import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { execute, queryOne } from '../db/database';
import { AuthRequest, COOKIE_NAME, JWT_SECRET, requireAuth } from '../middleware/auth';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username or email is required'),
  password: z.string().min(1, 'Password is required'),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(6, 'New password must be at least 6 characters'),
});

router.post(
  '/login',
  asyncHandler(async (req, res: Response) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid credentials' });
      return;
    }

    const { username, password } = parsed.data;
    const admin = await queryOne<{
      id: number;
      username: string;
      password_hash: string;
      created_at: string;
    }>('SELECT id, username, password_hash, created_at FROM admins WHERE LOWER(username) = LOWER($1)', [
      username,
    ]);

    if (!admin || !bcrypt.compareSync(password, admin.password_hash)) {
      res.status(401).json({ error: 'Invalid username or password' });
      return;
    }

    const token = jwt.sign({ id: admin.id, username: admin.username }, JWT_SECRET, {
      expiresIn: '12h',
    });

    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 12 * 60 * 60 * 1000,
    });

    res.json({
      admin: {
        id: admin.id,
        username: admin.username,
        created_at: admin.created_at,
      },
    });
  })
);

router.post('/logout', (_req, res: Response) => {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });
  res.json({ message: 'Logged out successfully' });
});

router.get(
  '/me',
  requireAuth,
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const admin = await queryOne<{ id: number; username: string; created_at: string }>(
      'SELECT id, username, created_at FROM admins WHERE id = $1',
      [req.admin!.id]
    );

    if (!admin) {
      res.status(401).json({ error: 'Admin account not found' });
      return;
    }

    res.json({ admin });
  })
);

router.put(
  '/password',
  requireAuth,
  asyncHandler<AuthRequest>(async (req, res: Response) => {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid input' });
      return;
    }

    const { currentPassword, newPassword } = parsed.data;
    const admin = await queryOne<{ id: number; password_hash: string }>(
      'SELECT id, password_hash FROM admins WHERE id = $1',
      [req.admin!.id]
    );

    if (!admin || !bcrypt.compareSync(currentPassword, admin.password_hash)) {
      res.status(400).json({ error: 'Current password is incorrect' });
      return;
    }

    const newHash = bcrypt.hashSync(newPassword, 10);
    await execute('UPDATE admins SET password_hash = $1 WHERE id = $2', [newHash, admin.id]);

    res.json({ message: 'Password updated successfully' });
  })
);

export default router;
