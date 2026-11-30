import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { datasets, events, UPLOAD_EVENT } from '../db.js';
import { config } from '../config.js';
import { requireAuth } from '../middleware/auth.js';
import { parseCsv, parseJson, parseText } from '../services/parser.js';
import { uploadsRemaining, tierSpec } from '../services/tiers.js';

export const datasetsRouter = Router();
datasetsRouter.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadBytes },
});

datasetsRouter.get('/', (req, res) => {
  const list = datasets.listByUser(req.user!.id);
  res.json({
    datasets: list.map((d) => ({ ...d, live: !!d.live, columns: JSON.parse(d.columns) })),
    uploadsRemaining: uploadsRemaining(req.user!.id, req.user!.tier),
    tier: tierSpec(req.user!.tier),
  });
});

datasetsRouter.post('/', upload.single('file'), (req, res) => {
  const remaining = uploadsRemaining(req.user!.id, req.user!.tier);
  if (remaining !== null && remaining <= 0) {
    return res.status(402).json({
      error: 'You have used all 3 free uploads this month. Upgrade to Pro for unlimited uploads.',
      code: 'UPLOAD_LIMIT',
    });
  }

  const body = z
    .object({
      name: z.string().min(1).max(120).optional(),
      sourceType: z.enum(['csv', 'json', 'text']).optional(),
      content: z.string().max(config.maxUploadBytes).optional(),
      // Multipart forms send strings, so "false" must stay false.
      live: z
        .union([z.boolean(), z.enum(['true', 'false', '1', '0', 'on', 'off'])])
        .transform((v) => v === true || v === 'true' || v === '1' || v === 'on')
        .optional(),
    })
    .safeParse(req.body ?? {});
  if (!body.success) return res.status(400).json({ error: body.error.issues[0].message });

  let text: string;
  let sourceType = body.data.sourceType;
  let name = body.data.name;

  if (req.file) {
    text = req.file.buffer.toString('utf-8');
    name = name || req.file.originalname.replace(/\.[^.]+$/, '');
    if (!sourceType) {
      const ext = (req.file.originalname.split('.').pop() || '').toLowerCase();
      sourceType = ext === 'json' ? 'json' : ext === 'txt' || ext === 'md' ? 'text' : 'csv';
    }
  } else if (body.data.content) {
    text = body.data.content;
    sourceType = sourceType || 'csv';
    name = name || 'Pasted data';
  } else {
    return res.status(400).json({ error: 'Attach a file or paste data content.' });
  }

  const live = body.data.live === true;
  if (live && !tierSpec(req.user!.tier).realtime) {
    return res.status(402).json({ error: 'Real-time streams are a Pro feature.', code: 'TIER' });
  }

  try {
    const parsed =
      sourceType === 'json'
        ? parseJson(text, config.maxStoredRows)
        : sourceType === 'text'
          ? parseText(text, config.maxStoredRows)
          : parseCsv(text, config.maxStoredRows);

    const dataset = datasets.create({
      userId: req.user!.id,
      name: name!,
      sourceType: sourceType!,
      live,
      rowCount: parsed.rowCount,
      columns: JSON.stringify(parsed.columns),
      rows: JSON.stringify(parsed.rows),
    });
    events.create({ userId: req.user!.id, type: UPLOAD_EVENT, payload: JSON.stringify({ datasetId: dataset.id }) });
    res.status(201).json({
      dataset: {
        id: dataset.id,
        name: dataset.name,
        sourceType: dataset.sourceType,
        live: !!dataset.live,
        rowCount: dataset.rowCount,
        columns: parsed.columns,
        createdAt: dataset.createdAt,
      },
      truncated: parsed.truncated === true,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'The file could not be parsed.';
    res.status(422).json({ error: `Couldn't read that data: ${message}` });
  }
});

datasetsRouter.get('/:id', (req, res) => {
  const dataset = datasets.findForUser(req.params.id, req.user!.id);
  if (!dataset) return res.status(404).json({ error: 'Dataset not found.' });
  res.json({
    dataset: {
      id: dataset.id,
      name: dataset.name,
      sourceType: dataset.sourceType,
      live: !!dataset.live,
      rowCount: dataset.rowCount,
      columns: JSON.parse(dataset.columns),
      rows: JSON.parse(dataset.rows),
      createdAt: dataset.createdAt,
    },
  });
});

datasetsRouter.delete('/:id', (req, res) => {
  const count = datasets.deleteForUser(req.params.id, req.user!.id);
  if (!count) return res.status(404).json({ error: 'Dataset not found.' });
  res.json({ deleted: true });
});
