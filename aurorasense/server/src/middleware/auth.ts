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

interface TokenPayload {
  sub: string;
  email: string;
  tier: string;
  /** Token version; absent on tokens issued before versions existed. */
  ver?: number;
}

export function signToken(user: { id: string; email: string; tier: string; tokenVersion: number }) {
  return jwt.sign({ sub: user.id, email: user.email, tier: user.tier, ver: user.tokenVersion }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  } as jwt.SignOptions);
}

export function verifyToken(token: string): TokenPayload {
  return jwt.verify(token, config.jwtSecret) as TokenPayload;
}

/**
 * Resolves a verified token to its account. Returns undefined when the account
 * is gone or the password changed after the token was issued.
 */
export function sessionUser(payload: TokenPayload) {
  const user = users.findById(payload.sub);
  if (!user || (payload.ver ?? 0) !== user.tokenVersion) return undefined;
  return user;
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Sign in to continue.' });
  try {
    const payload = verifyToken(token);
    const user = sessionUser(payload);
    if (!user) return res.status(401).json({ error: 'Session expired. Sign in again.' });
    req.user = { id: user.id, email: user.email, tier: user.tier };
    next();
  } catch {
    return res.status(401).json({ error: 'Session expired. Sign in again.' });
  }
}
