import 'dotenv/config';
import crypto from 'node:crypto';

const generatedSecret = crypto.randomBytes(32).toString('hex');

export const config = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: process.env.JWT_SECRET || generatedSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
  stripePriceIdPro: process.env.STRIPE_PRICE_ID_PRO || '',
  stripePriceIdEnterprise: process.env.STRIPE_PRICE_ID_ENTERPRISE || '',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  maxUploadBytes: Number(process.env.MAX_UPLOAD_BYTES || 10 * 1024 * 1024),
  maxStoredRows: Number(process.env.MAX_STORED_ROWS || 2000),
};

if (!process.env.JWT_SECRET && config.nodeEnv === 'production') {
  // Fail loud in production rather than silently using an ephemeral secret.
  throw new Error('JWT_SECRET must be set in production.');
}

/** The upload size limit in words, for example "10 MB". */
export function uploadLimitLabel(bytes: number = config.maxUploadBytes): string {
  const mb = bytes / (1024 * 1024);
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`;
}
