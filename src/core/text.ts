// Text helpers for reports. Page text is untrusted (D-005): a tool name, a schema key, a throw message or
// a line of the page's accessibility snapshot must not be able to restyle, reorder or add lines to a
// report. Internal: not exported from the package.

const ranges: [number, number][] = [
  [0x00, 0x1f], // C0 controls, ESC and the line breaks among them
  [0x7f, 0x9f], // DEL and C1 controls (8-bit CSI is U+009B)
  [0x061c, 0x061c], // Arabic letter mark (bidi)
  [0x200b, 0x200b], // zero-width space
  [0x200e, 0x200f], // left-to-right and right-to-left marks
  [0x2028, 0x2029], // line and paragraph separators
  [0x202a, 0x202e], // bidi embeddings and overrides
  [0x2060, 0x2060], // word joiner
  [0x2066, 0x2069], // bidi isolates
  [0xfeff, 0xfeff], // zero-width no-break space (BOM)
];
const hex = (n: number) => `\\u${n.toString(16).padStart(4, '0')}`;
const range = ([a, b]: [number, number]) => (a === b ? hex(a) : `${hex(a)}-${hex(b)}`);
// Every character above, plus a lone surrogate half (raw strings have not been through JSON.stringify).
const UNSAFE = new RegExp(`[${ranges.map(range).join('')}]|[\\ud800-\\udbff](?![\\udc00-\\udfff])|(?<![\\ud800-\\udbff])[\\udc00-\\udfff]`, 'g');
const NAMED: Record<string, string> = { '\n': '\\n', '\r': '\\r', '\t': '\\t' };

/**
 * Escapes every control, C1, line-separator, bidi and invisible character in `text` as `\n`, `\r`, `\t` or
 * `\uXXXX`, without quoting it. Text already escaped this way, or by JSON.stringify, comes back unchanged.
 */
export const safeText = (text: string): string => text.replace(UNSAFE, (c) => NAMED[c] ?? hex(c.charCodeAt(0)));

/** A total order on strings by UTF-16 code unit. Unlike localeCompare, it never ties two distinct strings. */
export const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
