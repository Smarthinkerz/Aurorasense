export type PasteFormat = 'csv' | 'json' | 'text';

/**
 * Guesses how pasted data should be parsed. JSON must actually parse; CSV needs at
 * least two lines with the same number (two or more) of comma separated cells, since
 * the server's CSV parser splits on commas. Anything else is treated as plain text.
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
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 20);
  if (lines.length >= 2) {
    const counts = lines.map((l) => l.split(',').length);
    if (counts[0] >= 2 && counts.every((c) => c === counts[0])) return 'csv';
  }
  return 'text';
}
