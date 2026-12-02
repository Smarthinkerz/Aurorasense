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

/** Matches the Excel style first line `sep=;` (optionally quoted) that names the delimiter. */
const SEP_HINT = /^\uFEFF?\s*"?sep=(.)"?\s*(?:\r?\n|$)/i;

/**
 * Some exporters write a `sep=;` line before the header so Excel knows the delimiter.
 * Returns the text without that line and the delimiter it names, when it is one we support.
 * The hint line is dropped either way, since it is never part of the data.
 */
export function stripSepHint(text: string): { text: string; delimiter?: Delimiter } {
  const match = SEP_HINT.exec(text);
  if (!match) return { text };
  const named = match[1];
  const delimiter = (DELIMITERS as readonly string[]).includes(named) ? (named as Delimiter) : undefined;
  return { text: text.slice(match[0].length), delimiter };
}

/**
 * True when text reads as a tab separated table rather than prose: at least a header and
 * one data line in the sample, and every sampled line has the same number of tabs (at
 * least one). Spreadsheet "Text (Tab delimited)" and "Unicode Text" exports are saved as
 * .txt, and this lets them load as tables instead of word counts.
 */
export function looksTabSeparated(text: string): boolean {
  const lines = stripSepHint(text.slice(0, 64 * 1024))
    .text.replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .slice(0, 10);
  if (lines.length < 2) return false;
  const counts = lines.map((l) => countOutsideQuotes(l, '\t'));
  return counts[0] > 0 && counts.every((c) => c === counts[0]);
}
