/**
 * Reads dates by form, one column at a time. The built in Date.parse is too eager for this:
 * it accepts "Room-1" and "North/1" as dates, rejects "25/12/2026", and reads a date with no
 * time zone in the zone of the server.
 */

/** Longest cell that can be a date. Also keeps the patterns below cheap. */
const MAX_DATE_LENGTH = 40;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]{0,6}\\.?';
const TIME = '(?:(?:T|,? )(\\d{1,2}):(\\d{2})(?::(\\d{2})(?:[.,]\\d+)?)? ?(am|pm)?)?';

const YEAR_FIRST = new RegExp(`^(\\d{4})[-/.](\\d{1,2})(?:[-/.](\\d{1,2}))?${TIME} ?(Z|[+-]\\d{2}:?\\d{2})?$`, 'i');
const YEAR_LAST = new RegExp(`^(\\d{1,2})([-/.])(\\d{1,2})\\2(\\d{4}|\\d{2})${TIME}$`, 'i');
const DAY_MONTH_NAME = new RegExp(`^(?:[a-z]{3,9},? )?(\\d{1,2})[- ]${MONTH}[- ,]{1,2}(\\d{4}|\\d{2})${TIME}$`, 'i');
const MONTH_NAME_DAY = new RegExp(`^(?:[a-z]{3,9},? )?${MONTH} (\\d{1,2}),? (\\d{4})${TIME}$`, 'i');
const MONTH_NAME_YEAR = new RegExp(`^${MONTH}[- ](\\d{4})$`, 'i');

type Order = 'month first' | 'day first';

function fullYear(text: string): number {
  const n = Number(text);
  return text.length === 4 ? n : n + (n < 70 ? 2000 : 1900);
}

/** Milliseconds for a calendar date, or null for one that does not exist, such as February 30. */
function stamp(year: number, month: number, day: number, time: (string | undefined)[]): number | null {
  // Part numbers such as 4410-07 are not dates. The range leaves room for Hijri years.
  if (year < 1300 || year > 2199) return null;
  const [h, m, s, half] = time;
  let hour = Number(h ?? 0);
  if (half) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (half.toLowerCase() === 'pm' ? 12 : 0);
  }
  const minute = Number(m ?? 0);
  const second = Number(s ?? 0);
  if (hour > 23 || minute > 59 || second > 59) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.getTime() + ((hour * 60 + minute) * 60 + second) * 1000;
}

function zoneOffset(zone: string | undefined): number {
  if (!zone || /^z$/i.test(zone)) return 0;
  const digits = zone.slice(1).replace(':', '');
  const minutes = Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2));
  return (zone[0] === '-' ? -minutes : minutes) * 60_000;
}

const monthNumber = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

/** Reads one date. `order` settles forms such as 05/12/2026. Returns null when it is not a date. */
export function readDate(value: string, order: Order = 'month first'): number | null {
  if (value.length > MAX_DATE_LENGTH || !/\d/.test(value)) return null;
  let m = YEAR_FIRST.exec(value);
  if (m) {
    const at = stamp(Number(m[1]), Number(m[2]), Number(m[3] ?? 1), m.slice(4, 8));
    return at === null ? null : at - zoneOffset(m[8]);
  }
  m = YEAR_LAST.exec(value);
  if (m) {
    const [day, month] = order === 'day first' ? [m[1], m[3]] : [m[3], m[1]];
    return stamp(fullYear(m[4]), Number(month), Number(day), m.slice(5, 9));
  }
  m = DAY_MONTH_NAME.exec(value);
  if (m) return stamp(fullYear(m[3]), monthNumber(m[2]), Number(m[1]), m.slice(4, 8));
  m = MONTH_NAME_DAY.exec(value);
  if (m) return stamp(Number(m[3]), monthNumber(m[1]), Number(m[2]), m.slice(4, 8));
  m = MONTH_NAME_YEAR.exec(value);
  if (m) return stamp(Number(m[2]), monthNumber(m[1]), 1, []);
  return null;
}

/**
 * Decides how a column writes its dates and returns a reader, or null when the column is not
 * dates. A day above 12 anywhere settles the order for every row; dots are always day first.
 * With nothing to settle it, 05/12/2026 is read month first, the American way.
 */
export function dateReader(values: string[]): ((value: string) => number | null) | null {
  if (!values.length) return null;
  const score = (order: Order) => values.filter((v) => readDate(v, order) !== null).length;
  const monthFirst = score('month first');
  const dayFirst = score('day first');
  if (Math.max(monthFirst, dayFirst) / values.length <= 0.85) return null;
  const dotted = values.some((v) => YEAR_LAST.exec(v.slice(0, MAX_DATE_LENGTH))?.[2] === '.');
  const order: Order = dayFirst > monthFirst || (dotted && dayFirst === monthFirst) ? 'day first' : 'month first';
  return (value) => readDate(value, order);
}
