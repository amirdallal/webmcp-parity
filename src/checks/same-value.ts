// The one comparison rule result honesty uses between a value the tool's result claims and the value
// the page shows. Pure: unit-tested without a browser. It must never call two different values equal.

/** Plain decimal text: an optional minus, an integer part without leading zeros, an optional fraction. */
const DECIMAL = /^(-?)(0|[1-9]\d*)(?:\.(\d+))?$/;

const isContainer = (v: unknown): v is object => typeof v === 'object' && v !== null;

/**
 * The canonical decimal text of a number, or of a string that is plain decimal text: `16.00` -> `16`,
 * `-0` -> `0`. `undefined` for anything else (hex, exponents, `Infinity`, words), which then compares as
 * text. Integers keep every digit, so two different large integers never round to the same value.
 */
function canonicalDecimal(value: unknown): string | undefined {
  let text: string;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return undefined;
    // The exact integer a number holds, with no exponent: 1e21 -> 1000000000000000000000.
    text = Number.isInteger(value) ? BigInt(value).toString() : String(value);
  } else if (typeof value === 'string' || typeof value === 'bigint') {
    text = String(value).trim();
  } else {
    return undefined;
  }
  const m = DECIMAL.exec(text);
  if (!m) return undefined;
  const [, sign, int, fraction = ''] = m;
  const frac = fraction.replace(/0+$/, '');
  const zero = int === '0' && frac === '';
  return `${zero ? '' : sign}${int}${frac ? `.${frac}` : ''}`;
}

const isPlainObject = (v: object): v is Record<string, unknown> => Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null;

/** Two containers: arrays by length and position, plain objects by key set, every leaf by {@link sameValue}. */
function sameContainer(a: object, b: object): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
  }
  // A Map, a Set or a class instance has no fields to compare: never call it equal to anything.
  if (!isPlainObject(a) || !isPlainObject(b)) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((k) => Object.hasOwn(b, k) && sameValue(a[k], b[k]));
}

/**
 * Do a claimed value and a shown value agree?
 * - Objects and arrays compare by structure (key order ignored), each value inside by these same rules,
 *   and never equal a scalar.
 * - Numbers, and strings that are plain decimal text, compare by exact decimal value: `2` equals `"2"`,
 *   `"16.00"` equals `"16"`. Hex (`0x10`) and exponent (`1e2`) text are not numbers here.
 * - Anything else compares as text, after trimming.
 * - A missing value (`undefined` or `null`) on either side never agrees.
 */
export function sameValue(claimed: unknown, shown: unknown): boolean {
  if (claimed === undefined || claimed === null || shown === undefined || shown === null) return false;
  const ca = isContainer(claimed);
  const cb = isContainer(shown);
  if (ca || cb) return ca && cb && sameContainer(claimed, shown);
  // NaN is no value at all: it never agrees, not even with itself.
  if (Number.isNaN(claimed) || Number.isNaN(shown)) return false;
  const a = canonicalDecimal(claimed);
  const b = canonicalDecimal(shown);
  if (a !== undefined && b !== undefined) return a === b;
  return String(claimed).trim() === String(shown).trim();
}
