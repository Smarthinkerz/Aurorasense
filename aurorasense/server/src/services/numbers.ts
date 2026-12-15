/**
 * Reads numbers the way people write them in spreadsheets: "$1,200", "45%", "(120)" for a
 * loss, "OMR 12.500", and "N/A" where a value is missing. Decisions are made per column, so
 * a column that mixes currencies or mixes percentages with plain numbers is left as text
 * instead of being drawn on one misleading scale.
 */

/** Longest cell that can be a number with a unit. Also keeps the patterns below cheap. */
const MAX_NUMBER_LENGTH = 40;

const CURRENCY = '[$€£¥₹₩₽₺₪]|USD|EUR|GBP|CHF|CAD|AUD|JPY|CNY|INR|OMR|AED|SAR|QAR|KWD|BHD';
const NUMBER_WITH_UNIT = new RegExp(
  `^(-)?\\s?(${CURRENCY})?\\s?(-)?(\\d[\\d.,]*|[.,]\\d+)\\s?(${CURRENCY}|%)?$`,
  'i',
);

const MISSING = /^(n\/?a|#n\/a|nan|null|none|nil|-{1,3}|[–—])$/i;

/** True for the marks people type where a number is missing. Only meaningful in a number column. */
export function isMissingMark(value: string): boolean {
  return value.length <= 4 && MISSING.test(value);
}

/** Splits a cell into a plain signed number string and its unit ('' when it has none). */
export function splitUnit(value: string): { number: string; unit: string } {
  const asIs = { number: value, unit: '' };
  if (value.length > MAX_NUMBER_LENGTH) return asIs;
  let text = value
    .replace(/\u2212/g, '-')
    // Many locales export a fixed width space between thousands.
    .replace(/(\d)[\u00a0\u202f](?=\d{3}(?!\d))/g, '$1');
  let negative = false;
  const loss = /^\((.+)\)$/.exec(text);
  if (loss) {
    negative = true;
    text = loss[1].trim();
  }
  const m = NUMBER_WITH_UNIT.exec(text);
  if (!m) return asIs;
  const [, signBefore, before, signAfter, digits, after] = m;
  // "$5 USD" or "--5" or "(-5)": not a form we can be sure about.
  if ((before && after) || [negative, signBefore, signAfter].filter(Boolean).length > 1) return asIs;
  const sign = negative || signBefore || signAfter ? '-' : '';
  return { number: sign + digits, unit: (before ?? after ?? '').toUpperCase() };
}

/**
 * Decides how to read one column. Returns a function that strips units from a cell, or null
 * when the units in the column cannot share a scale.
 */
export function unitReader(values: string[]): ((value: string) => string) | null {
  const units = new Set<string>();
  for (const value of values) {
    const { number, unit } = splitUnit(value);
    // Only cells that look like numbers have a say; stray words are counted by the caller.
    if (unit || /^-?[\d.,]/.test(number)) units.add(unit);
  }
  const named = [...units].filter(Boolean);
  if (named.length > 1) return null;
  // "45%" next to "0.45" is ambiguous. A currency sign on some rows only is normal.
  if (units.has('%') && units.has('')) return null;
  return (value) => splitUnit(value).number;
}
