export type PasteFormat = 'csv' | 'json' | 'text';

/** Delimiters the server's CSV parser detects: comma, tab, semicolon and pipe. */
const DELIMITERS = [',', '\t', ';', '|'];

/**
 * Guesses how pasted data should be parsed. JSON must actually parse; CSV needs at
 * least two lines with the same number (two or more) of cells split by one of the
 * delimiters above, so data copied from a spreadsheet (tab separated) counts as CSV.
 * Anything else is treated as plain text.
 */
export function detectFormat(raw: string): PasteFormat {
  const text = raw.trim();
  if (!text) return 'text';
  if (text.startsWith('[') || text.startsWith('{')) {
    try {
      JSON.parse(text);
      return 'json';
    } catch {
      // Falls through: brackets alone do not make it JSON.
    }
  }
  const lines = text
    .split(/\r?\n/)
    .filter((l) => l.trim())
    // An Excel style `sep=;` first line names the delimiter; the server drops it too.
    .filter((l, i) => i > 0 || !/^"?sep=.?"?$/i.test(l.trim()))
    .slice(0, 20);
  if (lines.length >= 2) {
    for (const d of DELIMITERS) {
      const counts = lines.map((l) => l.split(d).length);
      if (counts[0] >= 2 && counts.every((c) => c === counts[0])) return 'csv';
    }
  }
  return 'text';
}
