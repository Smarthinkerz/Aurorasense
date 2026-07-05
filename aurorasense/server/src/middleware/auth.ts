import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { users } from '../db.js';

export interface AuthUser {
  id: string;
  email: string;
  tier: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signToken(user: { id: string; email: string; tier: string }) {
  return jwt.sign({ sub: user.id, email: user.email, tier: user.tier }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  } as jwt.SignOptions);
}

export function verifyToken(token: string): { sub: string; email: string; tier: string } {
  return jwt.verify(token, config.jwtSecret) as { sub: string; email: string; tier: string };
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Sign in to continue.' });
  try {
    const payload = verifyToken(token);
    const user = users.findById(payload.sub);
    if (!user) return res.status(401).json({ error: 'Account not found.' });
    req.user = { id: user.id, email: user.email, tier: user.tier };
    next();
  } catch {
    return res.status(401).json({ error: 'Session expired. Sign in again.' });
  }
}
