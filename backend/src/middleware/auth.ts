import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export interface AuthAdmin {
  id: number;
  username: string;
}

export interface AuthRequest extends Request {
  admin?: AuthAdmin;
}

function resolveJwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
    throw new Error('JWT_SECRET must be configured in production (min 16 characters)');
  }
  return 'baps-dev-only-jwt-secret-change-in-production';
}

export const JWT_SECRET = resolveJwtSecret();
export const COOKIE_NAME = 'baps_admin_token';

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const token = req.cookies?.[COOKIE_NAME] || extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please log in.' });
    return;
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { id: number; username: string };
    req.admin = { id: decoded.id, username: decoded.username };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
  }
}

function extractBearerToken(header?: string): string | null {
  if (!header) return null;
  if (header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return null;
}
