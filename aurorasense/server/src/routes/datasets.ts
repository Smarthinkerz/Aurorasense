import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { datasets, events, UPLOAD_EVENT } from '../db.js';
import { config, uploadLimitLabel } from '../config.js';
import { requireAuth } from '../middleware/auth.js';
import { looksTabSeparated } from '../services/delimiter.js';
import { decodeUpload } from '../services/encoding.js';
import { analyze, ParseError, parseCsv, parseJson, parseText, type ParsedDataset } from '../services/parser.js';
import { readXlsx, XlsxError } from '../services/xlsx.js';
import { uploadLimitMessage, uploadsRemaining, tierSpec } from '../services/tiers.js';

export const datasetsRouter = Router();
datasetsRouter.use(requireAuth);

const ACCEPTED_EXTENSIONS: Record<string, 'csv' | 'json' | 'text'> = {
  csv: 'csv',
  json: 'json',
  txt: 'text',
  md: 'text',
};
/** Spreadsheet workbooks are read from their bytes, not decoded as text. */
const WORKBOOK_EXTENSION = 'xlsx';
const MAX_NAME_LENGTH = 120;

/** Turns an uploaded file name into a safe, readable dataset name. */
export function datasetNameFromFile(originalName: string): string {
  const base = originalName.split(/[\\/]/).pop() ?? '';
  const cleaned = base
    .replace(/\.[^.]+$/, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME_LENGTH)
    .trim();
  return cleaned || 'Untitled dataset';
}

function fileExtension(originalName: string): string {
  const base = originalName.split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
}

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
      error: uploadLimitMessage(req.user!.tier),
      code: 'UPLOAD_LIMIT',
    });
  }

  const body = z
    .object({
      name: z
        .string({ error: 'Enter the dataset name as text.' })
        .trim()
        .min(1, 'Enter a name for the dataset.')
        .max(MAX_NAME_LENGTH, `Keep the dataset name to ${MAX_NAME_LENGTH} characters or fewer.`)
        .optional(),
      sourceType: z.enum(['csv', 'json', 'text'], { error: 'Choose CSV, JSON or text as the data type.' }).optional(),
      content: z
        .string({ error: 'Paste the data as text.' })
        .max(config.maxUploadBytes, `That data is larger than the ${uploadLimitLabel()} upload limit.`)
        .optional(),
      // Multipart forms send strings, so "false" must stay false.
      live: z
        .union([z.boolean(), z.enum(['true', 'false', '1', '0', 'on', 'off'])], {
          error: 'Choose whether live data is on or off.',
        })
        .transform((v) => v === true || v === 'true' || v === '1' || v === 'on')
        .optional(),
    })
    .safeParse(req.body ?? {});
  if (!body.success) return res.status(400).json({ error: body.error.issues[0].message });

  let text: string;
  let sourceType: string | undefined = body.data.sourceType;
  let name = body.data.name;
  let workbook: ParsedDataset | null = null;
  let sheets: { read: string; count: number } | undefined;

  if (req.file && !sourceType && fileExtension(req.file.originalname) === WORKBOOK_EXTENSION) {
    try {
      const read = readXlsx(req.file.buffer, config.maxStoredRows);
      workbook = { ...analyze(read.records), truncated: read.truncated };
      sheets = { read: read.sheetName, count: read.visibleSheetCount };
    } catch (err) {
      const message = err instanceof XlsxError || err instanceof ParseError ? err.message : 'That workbook could not be read. Export the sheet as CSV and upload that.';
      return res.status(422).json({ error: message, code: 'WORKBOOK' });
    }
    sourceType = 'xlsx';
    text = '';
    name = name || datasetNameFromFile(req.file.originalname);
  } else if (req.file) {
    const extension = fileExtension(req.file.originalname);
    const inferredType = !sourceType;
    if (!sourceType) {
      sourceType = ACCEPTED_EXTENSIONS[extension];
      if (!sourceType) {
        return res.status(415).json({
          error: 'That file type is not supported. Upload a .csv, .xlsx, .json, .txt or .md file.',
          code: 'FILE_TYPE',
        });
      }
    }
    const decoded = decodeUpload(req.file.buffer);
    if (decoded === null) {
      return res.status(422).json({
        error: 'That file looks binary. Export it as CSV or JSON and upload again.',
        code: 'BINARY',
      });
    }
    if (decoded.trim() === '') {
      return res.status(422).json({
        error: 'That file is empty. Choose a file that has data in it.',
        code: 'EMPTY',
      });
    }
    text = decoded;
    // A spreadsheet "Text (Tab delimited)" export is a .txt file but holds a table.
    if (inferredType && extension === 'txt' && looksTabSeparated(text)) sourceType = 'csv';
    name = name || datasetNameFromFile(req.file.originalname);
  } else if (body.data.content !== undefined && body.data.content.trim() === '') {
    return res.status(422).json({ error: 'Paste some data first.', code: 'EMPTY' });
  } else if (body.data.content) {
    if (body.data.content.includes('\u0000')) {
      return res.status(422).json({
        error: 'That content looks binary. Paste CSV, JSON or plain text.',
        code: 'BINARY',
      });
    }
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

  let parsed: ParsedDataset;
  try {
    parsed = workbook
      ? workbook
      : sourceType === 'json'
        ? parseJson(text, config.maxStoredRows)
        : sourceType === 'text'
          ? parseText(text, config.maxStoredRows)
          : parseCsv(text, config.maxStoredRows);
  } catch (err) {
    // Only messages written for customers are shown; anything else gets a general sentence.
    const message = err instanceof ParseError ? err.message : 'Check that it is CSV, Excel, JSON or plain text.';
    return res.status(422).json({ error: `Couldn't read that data: ${message}` });
  }

  try {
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
      // Workbooks only: which sheet was read and how many a person can see, so the app can say the others were skipped.
      ...(sheets ? { sheets } : {}),
      // Plain text only: the most used words are kept, so the app can say when others were left out.
      ...(parsed.words ? { words: parsed.words } : {}),
    });
  } catch (err) {
    // A storage failure is not a problem with the person's data, and its text is not for customers.
    console.error('dataset save failed', err);
    res.status(500).json({ error: 'Your data was read but could not be saved. Try again in a moment.' });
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
