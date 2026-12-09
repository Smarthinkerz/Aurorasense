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

/** A number as people read it: "1,234.57", "-0.5", "42". */
export function readableNumber(value: number): string {
  return value.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

interface DescribablePoint {
  label: string;
  value: number | null;
  category: string | null;
  note: string;
}

/**
 * What a listener hears when a point is selected: the same facts the point card shows,
 * with the value named by its column. "Muscat, temp 34, Coastal, note C4".
 */
export function describePoint(point: DescribablePoint, valueColumn: string | null | undefined): string {
  const parts = [point.label];
  if (point.value !== null && Number.isFinite(point.value)) parts.push(`${valueColumn || 'value'} ${readableNumber(point.value)}`);
  // When the label column also sets the color, the category repeats the label; say it once.
  if (point.category && point.category !== point.label) parts.push(point.category);
  parts.push(`note ${point.note}`);
  return parts.join(', ');
}
