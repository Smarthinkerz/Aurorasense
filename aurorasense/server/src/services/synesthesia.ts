/**
 * AuroraSense synesthetic mapping engine.
 *
 * Converts a dataset's statistical profile + a user's cognitive profile into a
 * deterministic multi-sensory mapping: colour, spatial layout, geometry, motion,
 * and sonification parameters that the client renders in 3D and audio.
 *
 * The engine is deterministic (seeded per dataset+user) so the same data always
 * produces the same world for the same person — a requirement for the
 * "personal synesthetic language" the product promises. If OPENAI_API_KEY is
 * set, an LLM narrative layer is added on top (see narrate()).
 */
import crypto from 'node:crypto';
import type { ColumnStats, Row } from './parser.js';
import { config } from '../config.js';
import { dateReader } from './dates.js';

export type Environment = 'datascape' | 'neuralweb' | 'ocean' | 'cosmic' | 'geometric';

export const ENVIRONMENTS: { id: Environment; label: string; description: string }[] = [
  { id: 'datascape', label: 'DataScape', description: 'Rolling terrain where elevation encodes value' },
  { id: 'neuralweb', label: 'Neural Web', description: 'Interconnected nodes revealing relationships' },
  { id: 'ocean', label: 'Ocean Depths', description: 'Descend through layers where depth is time or category' },
  { id: 'cosmic', label: 'Cosmic Field', description: 'Records as star systems in navigable space' },
  { id: 'geometric', label: 'Abstract Geometric', description: 'Pure mathematical spatial form' },
];

export interface CognitiveTraits {
  learningStyle: 'visual' | 'auditory' | 'kinesthetic' | 'hybrid';
  colorSensitivity: number; // 0..1 — how saturated/wide the palette should be
  motionTolerance: number; // 0..1 — animation speed / particle density
  tonalPreference: 'pentatonic' | 'major' | 'minor' | 'dorian';
  spatialDensity: number; // 0..1 — how tightly packed the layout is
  contrast: number; // 0..1
}

export interface SensoryPoint {
  id: number;
  x: number;
  y: number;
  z: number;
  size: number;
  hue: number; // 0..360
  saturation: number; // 0..1
  lightness: number; // 0..1
  note: string; // e.g. "C4"
  velocity: number; // 0..1 audio velocity
  label: string;
  value: number | null;
  category: string | null;
}

export interface SynestheticMapping {
  environment: Environment;
  seed: number;
  dimensions: {
    x: string | null;
    y: string | null;
    size: string | null;
    color: string | null;
    sound: string | null;
    label: string | null;
  };
  palette: { baseHue: number; hueSpan: number; saturation: number; lightnessRange: [number, number] };
  motion: { speed: number; particleDensity: number; waveAmplitude: number };
  audio: { scale: string[]; tempoBpm: number; reverb: number; baseOctave: number };
  points: SensoryPoint[];
  narrative: string;
  stats: { rowCount: number; numericColumns: number; categoricalColumns: number };
}

const SCALES: Record<CognitiveTraits['tonalPreference'], number[]> = {
  pentatonic: [0, 2, 4, 7, 9],
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
};

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function defaultTraits(): CognitiveTraits {
  return {
    learningStyle: 'hybrid',
    colorSensitivity: 0.65,
    motionTolerance: 0.5,
    tonalPreference: 'pentatonic',
    spatialDensity: 0.5,
    contrast: 0.6,
  };
}

/** Deterministic seed from dataset + user identity. */
function seedFrom(...parts: string[]): number {
  const h = crypto.createHash('sha256').update(parts.join('|')).digest();
  return h.readUInt32BE(0);
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalize(value: number, min: number, max: number): number {
  if (max === min) return 0.5;
  return (value - min) / (max - min);
}

function noteFor(n: number, scale: number[], baseOctave: number): string {
  // n in 0..1 mapped across two octaves of the chosen scale
  const steps = scale.length * 2;
  const idx = Math.min(steps - 1, Math.floor(n * steps));
  const degree = scale[idx % scale.length];
  const octave = baseOctave + Math.floor(idx / scale.length);
  return `${NOTE_NAMES[degree]}${octave}`;
}

/**
 * Picks up to `max` rows spread evenly across the dataset, always keeping the
 * first and the last row. A whole number stride would waste the budget: 600
 * rows with a limit of 500 would only draw every second row, 300 points.
 */
export function sampleEvenly<T>(rows: T[], max: number): T[] {
  const limit = Math.max(0, Math.floor(max));
  if (rows.length <= limit) return rows;
  if (limit === 0) return [];
  if (limit === 1) return [rows[0]];
  return Array.from({ length: limit }, (_, i) => rows[Math.round((i * (rows.length - 1)) / (limit - 1))]);
}

/** "id", "Order ID", "customer_id", "userId", "#", "S/N", "Row No.", "index" and the like. */
const RECORD_NUMBER_NAME = /^(#|s\/?n|idx|index|serial|row)$|(^|[\s_.-])(id|no\.?|nr\.?|number|index)$|[a-z]I[dD]$/;

/** True for a column that numbers the records: named like one, and a different whole number in every row. */
function isRecordNumber(name: string, rows: Row[]): boolean {
  if (!RECORD_NUMBER_NAME.test(name) && !RECORD_NUMBER_NAME.test(name.toLowerCase())) return false;
  const values = rows.map((r) => r[name]).filter((v) => v !== null && v !== undefined);
  return values.every((v) => Number.isInteger(v)) && new Set(values).size === values.length;
}

/** Oldest first. Rows with no readable date go last; equal dates keep the order of the file. */
function sortByTime(rows: Row[], timeOf: (row: Row) => number | null): Row[] {
  return rows
    .map((row) => ({ row, at: timeOf(row) ?? Infinity }))
    .sort((a, b) => (a.at === b.at ? 0 : a.at - b.at))
    .map((r) => r.row);
}

/** Most points one generated world draws; larger datasets are sampled evenly down to this. */
export const MAX_POINTS = 500;

export function generateMapping(opts: {
  environment: Environment;
  columns: ColumnStats[];
  rows: Row[];
  traits: CognitiveTraits;
  datasetId: string;
  userId: string;
  maxPoints?: number;
}): SynestheticMapping {
  const { environment, columns, rows, traits, datasetId, userId } = opts;
  const maxPoints = opts.maxPoints ?? MAX_POINTS;
  const seed = seedFrom(datasetId, userId, environment);
  const rand = mulberry32(seed);

  // Blank columns say nothing, and record numbers only count rows: neither should shape the world.
  const useful = columns.filter((c) => c.nullCount < rows.length);
  const measures = useful.filter((c) => c.kind === 'numeric' && !isRecordNumber(c.name, rows));
  // When a record number is the only number there is, it is better than none.
  const numeric = measures.length ? measures : useful.filter((c) => c.kind === 'numeric');
  const categorical = useful.filter((c) => c.kind === 'categorical');
  const datetime = useful.filter((c) => c.kind === 'datetime');
  const textCols = useful.filter((c) => c.kind === 'text' || c.kind === 'categorical');

  // Dimension assignment: prefer time on X, primary numeric on Y,
  // secondary numeric on size, category (or tertiary numeric) on colour.
  const byVariance = [...numeric].sort((a, b) => (b.stddev ?? 0) - (a.stddev ?? 0));
  const xCol = datetime[0]?.name ?? byVariance[1]?.name ?? categorical[0]?.name ?? null;
  const yCol = byVariance[0]?.name ?? null;
  const sizeCol = byVariance[2]?.name ?? byVariance[0]?.name ?? null;
  const colorCol = categorical[0]?.name ?? byVariance[1]?.name ?? yCol;
  const soundCol = yCol ?? sizeCol;
  const labelCol = textCols[0]?.name ?? xCol;

  // Palette from traits + seed: base hue is stable per dataset/user pair.
  const baseHue = Math.floor(rand() * 360);
  const hueSpan = 40 + traits.colorSensitivity * 200;
  const saturation = 0.35 + traits.colorSensitivity * 0.55;
  const lightnessRange: [number, number] = [0.35 - traits.contrast * 0.15, 0.6 + traits.contrast * 0.25];

  const scale = SCALES[traits.tonalPreference];
  const baseOctave = 3;

  const colStats = (name: string | null) => columns.find((c) => c.name === name);
  const categories = colorCol ? colStats(colorCol)?.categories ?? null : null;

  // Time runs left to right and the data plays in time order, however the file was sorted.
  const readTime = datetime[0]
    ? dateReader(rows.map((r) => r[datetime[0].name]).filter((v): v is string => typeof v === 'string'))
    : null;
  const timeOf = (row: Row): number | null => {
    const v = readTime ? row[datetime[0].name] : null;
    return typeof v === 'string' ? readTime!(v) : null;
  };
  const ordered = readTime ? sortByTime(rows, timeOf) : rows;
  const sampled = sampleEvenly(ordered, maxPoints);
  const times = sampled.map(timeOf);
  const known = times.filter((v): v is number => v !== null);
  // At most maxPoints values, so spreading them is safe.
  const firstTime = Math.min(...known);
  const lastTime = Math.max(...known);

  const points: SensoryPoint[] = sampled.map((row, i) => {
    const t = sampled.length > 1 ? i / (sampled.length - 1) : 0.5;

    const yStats = colStats(yCol);
    const yRaw = yCol != null ? row[yCol] : null;
    const yNorm =
      typeof yRaw === 'number' && yStats?.min !== undefined && yStats?.max !== undefined
        ? normalize(yRaw, yStats.min, yStats.max)
        : rand() * 0.4 + 0.3;

    const xStats = colStats(xCol);
    const xRaw = xCol != null ? row[xCol] : null;
    let xNorm: number;
    if (typeof xRaw === 'number' && xStats?.min !== undefined && xStats?.max !== undefined) {
      xNorm = normalize(xRaw, xStats.min, xStats.max);
    } else if (xStats?.kind === 'datetime' && typeof xRaw === 'string') {
      // A date that cannot be read keeps its place in the order.
      const at = times[i];
      xNorm = at === null ? t : normalize(at, firstTime, lastTime);
    } else if (xStats?.kind === 'categorical' && xStats.categories && typeof xRaw === 'string') {
      const idx = xStats.categories.indexOf(xRaw);
      xNorm = idx >= 0 ? idx / Math.max(1, xStats.categories.length - 1) : rand();
    } else {
      xNorm = t;
    }

    const sStats = colStats(sizeCol);
    const sRaw = sizeCol != null ? row[sizeCol] : null;
    const sNorm =
      typeof sRaw === 'number' && sStats?.min !== undefined && sStats?.max !== undefined
        ? normalize(sRaw, sStats.min, sStats.max)
        : 0.5;

    // Colour: categorical → hue bucket; numeric → position on hue span.
    let hueT: number;
    let category: string | null = null;
    const cRaw = colorCol != null ? row[colorCol] : null;
    if (categories && typeof cRaw === 'string') {
      const idx = Math.max(0, categories.indexOf(cRaw));
      hueT = categories.length > 1 ? idx / (categories.length - 1) : 0.5;
      category = cRaw;
    } else if (typeof cRaw === 'number') {
      const cStats = colStats(colorCol);
      hueT =
        cStats?.min !== undefined && cStats?.max !== undefined
          ? normalize(cRaw, cStats.min, cStats.max)
          : 0.5;
    } else {
      hueT = yNorm;
    }

    const soundStats = colStats(soundCol);
    const soundRaw = soundCol != null ? row[soundCol] : null;
    const soundNorm =
      typeof soundRaw === 'number' && soundStats?.min !== undefined && soundStats?.max !== undefined
        ? normalize(soundRaw, soundStats.min, soundStats.max)
        : yNorm;

    const spread = 18 + (1 - traits.spatialDensity) * 26;
    const labelRaw = labelCol != null ? row[labelCol] : null;

    return {
      id: i,
      x: (xNorm - 0.5) * spread * 2,
      y: yNorm * 12 + 0.5,
      z: (rand() - 0.5) * spread * (environment === 'datascape' ? 1.6 : 2),
      size: 0.25 + sNorm * 1.4,
      hue: (baseHue + hueT * hueSpan) % 360,
      saturation,
      lightness: lightnessRange[0] + yNorm * (lightnessRange[1] - lightnessRange[0]),
      note: noteFor(soundNorm, scale, baseOctave),
      velocity: 0.35 + sNorm * 0.55,
      label: labelRaw != null ? String(labelRaw) : `Row ${i + 1}`,
      value: typeof yRaw === 'number' ? yRaw : null,
      category,
    };
  });

  const mapping: SynestheticMapping = {
    environment,
    seed,
    dimensions: { x: xCol, y: yCol, size: sizeCol, color: colorCol, sound: soundCol, label: labelCol },
    palette: { baseHue, hueSpan, saturation, lightnessRange },
    motion: {
      speed: 0.2 + traits.motionTolerance * 0.8,
      particleDensity: 0.3 + traits.motionTolerance * 0.7,
      waveAmplitude: 0.4 + traits.motionTolerance * 0.6,
    },
    audio: {
      scale: Array.from({ length: scale.length * 2 }, (_, i) => noteFor(i / (scale.length * 2 - 1), scale, baseOctave)),
      tempoBpm: Math.round(70 + traits.motionTolerance * 60),
      reverb: traits.learningStyle === 'auditory' ? 0.5 : 0.3,
      baseOctave,
    },
    points,
    narrative: buildNarrative(environment, numeric, points.length, { x: xCol, y: yCol, color: colorCol }),
    stats: {
      rowCount: rows.length,
      numericColumns: columns.filter((c) => c.kind === 'numeric').length,
      categoricalColumns: columns.filter((c) => c.kind === 'categorical').length,
    },
  };
  return mapping;
}

function buildNarrative(
  env: Environment,
  numeric: ColumnStats[],
  pointCount: number,
  dims: { x: string | null; y: string | null; color: string | null },
): string {
  const envName = ENVIRONMENTS.find((e) => e.id === env)?.label ?? env;
  const parts = [`${pointCount} points rendered in ${envName}.`];
  if (dims.y) parts.push(`Height and pitch follow "${dims.y}".`);
  if (dims.x) parts.push(`Position along the horizon follows "${dims.x}".`);
  if (dims.color) parts.push(`Color is keyed to "${dims.color}".`);
  if (numeric[0]?.mean !== undefined) {
    parts.push(
      `"${numeric[0].name}" ranges from ${round(numeric[0].min!)} to ${round(numeric[0].max!)} (mean ${round(numeric[0].mean)}).`,
    );
  }
  return parts.join(' ');
}

function round(n: number): string {
  return Math.abs(n) >= 100 ? n.toFixed(0) : n.toFixed(2);
}

/** Upper bound on the optional narration call so a slow upstream cannot stall scene generation. */
export const NARRATE_TIMEOUT_MS = 8000;

/** Optional LLM narrative enrichment. No-op without OPENAI_API_KEY; falls back to the built-in narrative on any failure. */
export async function narrate(
  mapping: SynestheticMapping,
  datasetName: string,
  { timeoutMs = NARRATE_TIMEOUT_MS }: { timeoutMs?: number } = {},
): Promise<string> {
  if (!config.openaiApiKey) return mapping.narrative;
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        Authorization: `Bearer ${config.openaiApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        max_tokens: 160,
        messages: [
          {
            role: 'system',
            content:
              'You narrate data landscapes for a synesthetic visualization app. Two sentences, vivid but factual, second person.',
          },
          {
            role: 'user',
            content: `Dataset "${datasetName}". ${mapping.narrative} Environment: ${mapping.environment}.`,
          },
        ],
      }),
    });
    if (!res.ok) return mapping.narrative;
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return json.choices?.[0]?.message?.content?.trim() || mapping.narrative;
  } catch {
    return mapping.narrative;
  }
}

/** Compute cognitive traits from onboarding quiz answers (index of chosen option per question). */
export function traitsFromAnswers(answers: number[]): CognitiveTraits {
  // Quiz design (mirrored on the client): 15 questions, options ordered so that
  // higher index = more visual-intense / motion-tolerant / dense preference.
  const pick = (i: number, fallback = 1) => (answers[i] ?? fallback) as number;
  const avg = (idxs: number[]) => idxs.reduce((a, i) => a + pick(i), 0) / (idxs.length * 3);

  const visualScore = avg([0, 3, 6, 9]);
  const audioScore = avg([1, 4, 7, 10]);
  const kinScore = avg([2, 5, 8, 11]);
  const style: CognitiveTraits['learningStyle'] =
    Math.max(visualScore, audioScore, kinScore) - Math.min(visualScore, audioScore, kinScore) < 0.15
      ? 'hybrid'
      : visualScore >= audioScore && visualScore >= kinScore
        ? 'visual'
        : audioScore >= kinScore
          ? 'auditory'
          : 'kinesthetic';

  const tonal: CognitiveTraits['tonalPreference'] = (['pentatonic', 'major', 'minor', 'dorian'] as const)[
    Math.min(3, pick(12))
  ];

  return {
    learningStyle: style,
    colorSensitivity: 0.3 + visualScore * 0.7,
    motionTolerance: 0.25 + kinScore * 0.7,
    tonalPreference: tonal,
    spatialDensity: 0.3 + (pick(13) / 3) * 0.6,
    contrast: 0.35 + (pick(14) / 3) * 0.6,
  };
}
