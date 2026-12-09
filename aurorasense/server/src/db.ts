/**
 * AuroraSense data layer — built on Node's embedded SQLite (node:sqlite).
 * Zero native dependencies; runs anywhere Node 22+ runs, including containers.
 * WAL mode is enabled for concurrent read performance.
 *
 * The repo interface below is the seam for a Postgres swap: implement the same
 * functions with `pg` and point db.ts at it (see README → "Moving to Postgres").
 */
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';

// node:sqlite via createRequire — older Vite (used by Vitest) doesn't yet list
// node:sqlite as a builtin, so a static import fails inside the test pipeline.
const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

const dbUrl = process.env.DATABASE_URL || 'file:./data/aurorasense.db';
const dbPath = dbUrl === ':memory:' ? ':memory:' : dbUrl.replace(/^file:/, '');
if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });

export const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  passwordHash TEXT NOT NULL,
  name TEXT NOT NULL,
  tier TEXT NOT NULL DEFAULT 'free',
  stripeCustomerId TEXT,
  stripeSubId TEXT,
  tokenVersion INTEGER NOT NULL DEFAULT 0,
  createdAt TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS cognitive_profiles (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  learningStyle TEXT NOT NULL DEFAULT 'hybrid',
  answers TEXT NOT NULL DEFAULT '[]',
  traits TEXT NOT NULL DEFAULT '{}',
  updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS datasets (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sourceType TEXT NOT NULL DEFAULT 'csv',
  live INTEGER NOT NULL DEFAULT 0,
  rowCount INTEGER NOT NULL DEFAULT 0,
  columns TEXT NOT NULL DEFAULT '[]',
  rows TEXT NOT NULL DEFAULT '[]',
  createdAt TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_datasets_user ON datasets(userId, createdAt);
CREATE TABLE IF NOT EXISTS mappings (
  id TEXT PRIMARY KEY,
  datasetId TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
  environment TEXT NOT NULL,
  config TEXT NOT NULL,
  createdAt TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS analytics_events (
  id TEXT PRIMARY KEY,
  userId TEXT REFERENCES users(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '{}',
  createdAt TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_events_user ON analytics_events(userId, type);
`);

// Databases created before tokenVersion existed get the column added in place.
// Every existing session keeps working because old tokens count as version 0.
const userColumns = db.prepare('PRAGMA table_info(users)').all() as { name: string }[];
if (!userColumns.some((c) => c.name === 'tokenVersion')) {
  db.exec('ALTER TABLE users ADD COLUMN tokenVersion INTEGER NOT NULL DEFAULT 0');
}

const cuid = () => `c${crypto.randomBytes(12).toString('hex')}`;

/* -------------------------------- Types -------------------------------- */

export interface UserRow {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  tier: string;
  stripeCustomerId: string | null;
  stripeSubId: string | null;
  /** Raised on every password change; tokens signed with an older value are rejected. */
  tokenVersion: number;
  createdAt: string;
}
export interface ProfileRow {
  id: string;
  userId: string;
  learningStyle: string;
  answers: string;
  traits: string;
  updatedAt: string;
}
export interface DatasetRow {
  id: string;
  userId: string;
  name: string;
  sourceType: string;
  live: number;
  rowCount: number;
  columns: string;
  rows: string;
  createdAt: string;
}

/* --------------------------------- Repo -------------------------------- */

export const users = {
  findByEmail: (email: string) =>
    db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined,
  findById: (id: string) => db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined,
  create(data: { email: string; passwordHash: string; name: string; tier?: string }): UserRow {
    const id = cuid();
    db.prepare('INSERT INTO users (id, email, passwordHash, name, tier) VALUES (?, ?, ?, ?, ?)').run(
      id,
      data.email,
      data.passwordHash,
      data.name,
      data.tier ?? 'free',
    );
    return this.findById(id)!;
  },
  /** Stores the new hash and signs out every existing session of the account. */
  setPassword(id: string, passwordHash: string) {
    db.prepare('UPDATE users SET passwordHash = ?, tokenVersion = tokenVersion + 1 WHERE id = ?').run(passwordHash, id);
  },
  setSubscription(id: string, data: { tier: string; stripeCustomerId?: string; stripeSubId?: string }) {
    db.prepare(
      'UPDATE users SET tier = ?, stripeCustomerId = COALESCE(?, stripeCustomerId), stripeSubId = COALESCE(?, stripeSubId) WHERE id = ?',
    ).run(data.tier, data.stripeCustomerId ?? null, data.stripeSubId ?? null, id);
  },
  /**
   * Removes the account and everything it owns. Datasets, mappings and the
   * cognitive profile cascade; analytics events would only be anonymized by
   * their foreign key, so they are deleted explicitly in the same transaction.
   */
  deleteWithData(id: string) {
    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM analytics_events WHERE userId = ?').run(id);
      const changes = Number(db.prepare('DELETE FROM users WHERE id = ?').run(id).changes);
      db.exec('COMMIT');
      return changes;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  },
  downgradeByStripeSub(stripeSubId: string) {
    db.prepare("UPDATE users SET tier = 'free', stripeSubId = NULL WHERE stripeSubId = ?").run(stripeSubId);
  },
};

export const profiles = {
  findByUserId: (userId: string) =>
    db.prepare('SELECT * FROM cognitive_profiles WHERE userId = ?').get(userId) as ProfileRow | undefined,
  upsert(userId: string, data: { learningStyle: string; answers: string; traits: string }): ProfileRow {
    const existing = this.findByUserId(userId);
    if (existing) {
      db.prepare(
        "UPDATE cognitive_profiles SET learningStyle = ?, answers = ?, traits = ?, updatedAt = datetime('now') WHERE userId = ?",
      ).run(data.learningStyle, data.answers, data.traits, userId);
    } else {
      db.prepare(
        'INSERT INTO cognitive_profiles (id, userId, learningStyle, answers, traits) VALUES (?, ?, ?, ?, ?)',
      ).run(cuid(), userId, data.learningStyle, data.answers, data.traits);
    }
    return this.findByUserId(userId)!;
  },
};

export const datasets = {
  listByUser: (userId: string) =>
    db
      .prepare(
        'SELECT id, name, sourceType, live, rowCount, columns, createdAt FROM datasets WHERE userId = ? ORDER BY createdAt DESC',
      )
      .all(userId) as unknown as Omit<DatasetRow, 'rows'>[],
  countSince: (userId: string, isoDate: string) =>
    (db.prepare('SELECT COUNT(*) AS n FROM datasets WHERE userId = ? AND createdAt >= ?').get(userId, isoDate) as {
      n: number;
    }).n,
  countByUser: (userId: string) =>
    (db.prepare('SELECT COUNT(*) AS n FROM datasets WHERE userId = ?').get(userId) as { n: number }).n,
  create(data: {
    userId: string;
    name: string;
    sourceType: string;
    live: boolean;
    rowCount: number;
    columns: string;
    rows: string;
  }): DatasetRow {
    const id = cuid();
    db.prepare(
      'INSERT INTO datasets (id, userId, name, sourceType, live, rowCount, columns, rows) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(id, data.userId, data.name, data.sourceType, data.live ? 1 : 0, data.rowCount, data.columns, data.rows);
    return db.prepare('SELECT * FROM datasets WHERE id = ?').get(id) as unknown as DatasetRow;
  },
  findForUser: (id: string, userId: string) =>
    db.prepare('SELECT * FROM datasets WHERE id = ? AND userId = ?').get(id, userId) as unknown as
      | DatasetRow
      | undefined,
  deleteForUser: (id: string, userId: string) =>
    Number(db.prepare('DELETE FROM datasets WHERE id = ? AND userId = ?').run(id, userId).changes),
};

export const mappings = {
  create(data: { datasetId: string; environment: string; config: string }): { id: string } {
    const id = cuid();
    db.prepare('INSERT INTO mappings (id, datasetId, environment, config) VALUES (?, ?, ?, ?)').run(
      id,
      data.datasetId,
      data.environment,
      data.config,
    );
    return { id };
  },
};

/** Parses a stored JSON column, falling back to the raw text if it is not valid JSON. */
function parseStored(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * Everything stored about one account, in a portable shape. The password
 * hash and the payment provider identifiers are left out on purpose.
 */
export function exportForUser(userId: string) {
  const user = users.findById(userId);
  if (!user) return null;
  const profile = profiles.findByUserId(userId);
  const datasetRows = db
    .prepare('SELECT * FROM datasets WHERE userId = ? ORDER BY createdAt ASC')
    .all(userId) as unknown as DatasetRow[];
  const mappingsFor = db.prepare(
    'SELECT id, environment, config, createdAt FROM mappings WHERE datasetId = ? ORDER BY createdAt ASC',
  );
  const eventRows = db
    .prepare('SELECT type, payload, createdAt FROM analytics_events WHERE userId = ? ORDER BY createdAt ASC')
    .all(userId) as unknown as { type: string; payload: string; createdAt: string }[];

  return {
    format: 'aurorasense-export',
    version: 1,
    exportedAt: new Date().toISOString(),
    account: {
      id: user.id,
      email: user.email,
      name: user.name,
      tier: user.tier,
      hasPaidSubscription: !!user.stripeSubId,
      createdAt: user.createdAt,
    },
    cognitiveProfile: profile
      ? {
          learningStyle: profile.learningStyle,
          answers: parseStored(profile.answers),
          traits: parseStored(profile.traits),
          updatedAt: profile.updatedAt,
        }
      : null,
    datasets: datasetRows.map((d) => ({
      id: d.id,
      name: d.name,
      sourceType: d.sourceType,
      live: !!d.live,
      rowCount: d.rowCount,
      createdAt: d.createdAt,
      columns: parseStored(d.columns),
      rows: parseStored(d.rows),
      mappings: (mappingsFor.all(d.id) as unknown as { id: string; environment: string; config: string; createdAt: string }[]).map(
        (m) => ({ id: m.id, environment: m.environment, createdAt: m.createdAt, config: parseStored(m.config) }),
      ),
    })),
    events: eventRows.map((e) => ({ type: e.type, createdAt: e.createdAt, payload: parseStored(e.payload) })),
  };
}

/** Server recorded event types use this prefix; clients may not send them. */
export const SYSTEM_EVENT_PREFIX = 'system:';
export const UPLOAD_EVENT = 'system:dataset_upload';

export const events = {
  create(data: { userId: string | null; type: string; payload: string }) {
    db.prepare('INSERT INTO analytics_events (id, userId, type, payload) VALUES (?, ?, ?, ?)').run(
      cuid(),
      data.userId,
      data.type,
      data.payload,
    );
  },
  countTypeSince: (userId: string, type: string, isoDate: string) =>
    (db
      .prepare('SELECT COUNT(*) AS n FROM analytics_events WHERE userId = ? AND type = ? AND createdAt >= ?')
      .get(userId, type, isoDate) as { n: number }).n,
  summaryByUser: (userId: string) =>
    db
      .prepare('SELECT type, COUNT(*) AS count FROM analytics_events WHERE userId = ? GROUP BY type')
      .all(userId) as unknown as { type: string; count: number }[],
};
