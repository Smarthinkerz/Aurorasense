/** Widest table we read. Excel allows 16,384 columns, but one world uses at most a handful. */
export const MAX_COLUMNS = 1000;

export const TOO_MANY_COLUMNS = `That data has more than ${MAX_COLUMNS.toLocaleString('en-US')} columns. Keep the columns you need and upload it again.`;
export const COLUMN_NAMES_TOO_LONG = 'The column names are too long to store with every row. Shorten them and upload it again.';

/**
 * Stored rows repeat every column name, so name length times row count is what a dataset
 * costs at minimum. A small file with huge names must not expand into gigabytes.
 */
export const MAX_NAME_OVERHEAD = 64 * 1024 * 1024;

/**
 * Gives every column a name of its own: a blank header becomes "Column 3" and a repeated one
 * gets a number ("sales", "sales 2"), so no column overwrites another.
 */
export function uniqueHeaders(header: readonly (string | undefined)[]): string[] {
  const bases = header.map((cell, i) => (cell ?? '').trim() || `Column ${i + 1}`);
  // Names that are in the file as written keep their spelling; made up ones step around them.
  const taken = new Set(bases);
  const used = new Set<string>();
  const counts = new Map<string, number>();
  return bases.map((base) => {
    let name = base;
    if (used.has(base)) {
      let n = counts.get(base) ?? 1;
      do name = `${base} ${++n}`;
      while (taken.has(name) || used.has(name));
      counts.set(base, n);
    }
    used.add(name);
    return name;
  });
}
