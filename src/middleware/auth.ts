import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { pool } from '../db/pool';

export interface AuthPayload {
  userId?: string;
  role: 'user' | 'admin';
}

export function signUserToken(userId: string, isRootAdmin = false): string {
  return jwt.sign(
    { userId, role: isRootAdmin ? 'admin' : 'user' } satisfies AuthPayload,
    config.jwtSecret,
    { expiresIn: '7d' }
  );
}

export function signAdminToken(): string {
  return jwt.sign({ role: 'admin' } satisfies AuthPayload, config.jwtSecret, {
    expiresIn: '24h',
  });
}

export interface AuthedRequest extends Request {
  auth?: AuthPayload;
}

export function requireUser(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) {
    res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    return;
  }

  try {
    const payload = jwt.verify(token, config.jwtSecret) as AuthPayload;
    if (!payload.userId) {
      res.status(401).json({ error: 'Foydalanuvchi tokeni noto‘g‘ri.' });
      return;
    }
    req.auth = payload;
    next();
  } catch {
    res.status(401).json({ error: 'Sessiya muddati tugagan. Qayta kiring.' });
  }
}

export async function requireAdmin(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) {
    res.status(401).json({ error: 'Admin avtorizatsiyasi talab qilinadi.' });
    return;
  }

  try {
    const payload = jwt.verify(token, config.jwtSecret) as AuthPayload;
    if (payload.role === 'admin') {
      req.auth = payload;
      next();
      return;
    }
    if (payload.userId) {
      const { rows } = await pool.query<{ is_root_admin: boolean }>(
        'SELECT is_root_admin FROM users WHERE id = $1',
        [payload.userId]
      );
      if (rows[0]?.is_root_admin) {
        req.auth = { ...payload, role: 'admin' };
        next();
        return;
      }
    }
    res.status(403).json({ error: 'Faqat bosh admin uchun ruxsat berilgan.' });
  } catch {
    res.status(401).json({ error: 'Admin sessiyasi yaroqsiz.' });
  }
}
