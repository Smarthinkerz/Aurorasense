import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { config, uploadLimitLabel } from './config.js';
import { authRouter } from './routes/auth.js';
import { datasetsRouter } from './routes/datasets.js';
import {
  analyticsRouter,
  billingRouter,
  mappingsRouter,
  profileRouter,
  rawBodyParser,
  stripeWebhookHandler,
} from './routes/rest.js';

/** Body size cap for every JSON route except dataset uploads. */
export const JSON_BODY_LIMIT = '100kb';
/** Pasted data is sent as JSON; leave room above the upload limit for JSON escaping. */
const DATASET_JSON_LIMIT = '12mb';
export const REQUEST_TOO_LARGE_MESSAGE = 'That request is too large. Shorten it and try again.';

/** Plain messages for rate limited requests. Sent as JSON so the app can show them. */
export const RATE_LIMIT_MESSAGES = {
  api: 'Too many requests. Wait a minute and try again.',
  auth: 'Too many attempts. Wait 15 minutes and try again.',
  login: 'Too many failed sign in attempts for this email. Wait 15 minutes and try again.',
} as const;

/** Failed sign ins allowed per email address in 15 minutes. */
export const LOGIN_FAILURES_PER_EMAIL = 10;

function rateLimitBody(error: string) {
  return { error, code: 'RATE_LIMIT' };
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy:
        config.nodeEnv === 'production'
          ? {
              directives: {
                // Tone.js runs its audio clock in a small Web Worker built from a blob: URL.
                // Without this the worker is blocked and playback falls back to a timer that
                // drifts and stalls in background tabs.
                workerSrc: ["'self'", 'blob:'],
              },
            }
          : false,
      crossOriginEmbedderPolicy: false, // Three.js textures / audio worklets
    }),
  );
  app.use(cors({ origin: config.clientOrigin, credentials: true }));

  // Stripe webhook must see the raw body — mount before json parser.
  app.post('/api/billing/webhook', rawBodyParser, async (req, res) => {
    const result = await stripeWebhookHandler(req.body as Buffer, req.headers['stripe-signature'] as string);
    res.status(result.status).json(result.body);
  });

  // Pasted datasets arrive as JSON, so only the datasets route takes large bodies. Every other
  // route (sign in, register, profile, analytics) is capped small so a stranger cannot make the
  // server parse megabytes of JSON per request. A body parsed here is skipped by the parser below.
  app.use('/api/datasets', express.json({ limit: DATASET_JSON_LIMIT }));
  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.use(express.urlencoded({ extended: true, limit: JSON_BODY_LIMIT }));

  const apiLimiter = rateLimit({
    windowMs: 60_000,
    max: 240,
    standardHeaders: true,
    legacyHeaders: false,
    message: rateLimitBody(RATE_LIMIT_MESSAGES.api),
  });
  const authLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: rateLimitBody(RATE_LIMIT_MESSAGES.auth),
  });
  // Per account, not per address: stops password guessing spread across many addresses.
  // Only failed sign ins count, so the owner signing in normally is never blocked by it.
  const loginPerEmailLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: LOGIN_FAILURES_PER_EMAIL,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => `email:${String(req.body?.email ?? '').trim().toLowerCase()}`,
    skip: (req) => typeof req.body?.email !== 'string' || req.body.email.trim() === '',
    message: rateLimitBody(RATE_LIMIT_MESSAGES.login),
  });
  app.use('/api', apiLimiter);
  app.use('/api/auth/login', authLimiter, loginPerEmailLimiter);
  app.use('/api/auth/register', authLimiter);
  app.use('/api/auth/password', authLimiter);
  app.use('/api/auth/account', authLimiter);
  app.use('/api/auth/export', authLimiter);

  app.get('/api/health', (_req, res) =>
    res.json({ ok: true, service: 'aurorasense', version: '1.0.0', time: new Date().toISOString() }),
  );

  app.use('/api/auth', authRouter);
  app.use('/api/datasets', datasetsRouter);
  app.use('/api/mappings', mappingsRouter);
  app.use('/api/profile', profileRouter);
  app.use('/api/billing', billingRouter);
  app.use('/api/analytics', analyticsRouter);

  // Serve the built client in production (single-container deploy).
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  }

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint not found.' }));

  // Central error handler
  app.use((err: Error & { status?: number }, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = err.status || (err.message?.includes('File too large') ? 413 : 500);
    const isUpload = req.originalUrl.startsWith('/api/datasets');
    const message =
      status === 413
        ? isUpload
          ? `That file is larger than the ${uploadLimitLabel()} upload limit.`
          : REQUEST_TOO_LARGE_MESSAGE
        : config.nodeEnv === 'production'
          ? 'Something went wrong. Try again.'
          : err.message;
    res.status(status).json({ error: message });
  });

  return app;
}
