/** "1 row", "5 rows", "12,500 rows": plain counts for the Studio. */
export function countLabel(count: number, singular: string, plural = `${singular}s`): string {
  const n = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  return `${n.toLocaleString('en-US')} ${n === 1 ? singular : plural}`;
}

export const rowLabel = (count: number) => countLabel(count, 'row');
export const columnLabel = (count: number) => countLabel(count, 'column');

/** The day the monthly upload count starts over: the first of next month, in UTC like the server. */
export function nextResetLabel(now: Date = new Date()): string {
  const reset = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return reset.toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
}
