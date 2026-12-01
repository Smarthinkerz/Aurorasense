/** Delimiters AuroraSense recognizes in CSV style data, in order of preference on a tie. */
export const DELIMITERS = [',', '\t', ';', '|'] as const;
export type Delimiter = (typeof DELIMITERS)[number];

/** Counts a delimiter in one line, ignoring anything inside double quotes. */
function countOutsideQuotes(line: string, delimiter: string): number {
  let inQuotes = false;
  let count = 0;
  for (const ch of line) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch === delimiter) count++;
  }
  return count;
}

/**
 * Picks the delimiter of CSV style text by looking at its first lines. A delimiter that
 * appears the same number of times on every sampled line wins over one that varies;
 * among those, the one with the most cells wins. Comma is the fallback.
 */
export function detectDelimiter(text: string): Delimiter {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .slice(0, 10);
  if (!lines.length) return ',';
  let best: Delimiter = ',';
  let bestScore = 0;
  for (const d of DELIMITERS) {
    const counts = lines.map((l) => countOutsideQuotes(l, d));
    const header = counts[0];
    if (header === 0) continue;
    const consistent = counts.every((c) => c === header);
    // Consistent columns matter more than raw count: 1000 ranks above any ragged count.
    const score = (consistent ? 1000 : 0) + header;
    if (score > bestScore) {
      best = d;
      bestScore = score;
    }
  }
  return best;
}
