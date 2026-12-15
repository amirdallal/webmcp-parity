// Compares two states and describes the difference in lines a person can read. State comes from the
// page, so every key, value and snapshot line is escaped before it is printed.
import { compareText, safeText } from './text.js';

/**
 * Stable JSON: object keys sorted by code unit, so key order never makes two states differ. (localeCompare
 * ties distinct keys such as a precomposed and a decomposed accent, which then keep insertion order.)
 */
export function stableJson(value: unknown): string {
  return JSON.stringify(value, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => compareText(a, b)))
      : v,
  );
}

export const sameState = (a: unknown, b: unknown) => stableJson(a) === stableJson(b);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isLines = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const show = (v: unknown) => (v === undefined ? '(missing)' : safeText(JSON.stringify(v) ?? String(v)));

/** Lines present in one list and not the other, in order (a longest-common-subsequence diff). */
export function lineDiff(a: string[], b: string[]): { onlyA: string[]; onlyB: string[] } {
  const n = a.length;
  const m = b.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
  const onlyA: string[] = [];
  const onlyB: string[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) onlyA.push(a[i++]!);
    else onlyB.push(b[j++]!);
  }
  onlyA.push(...a.slice(i));
  onlyB.push(...b.slice(j));
  return { onlyA, onlyB };
}

/**
 * Describes how state `a` differs from state `b`. Only differing keys are listed.
 * `labelA` and `labelB` name the two sides (for example "tool path" and "UI path").
 */
export function describeDiff(a: unknown, b: unknown, labelA: string, labelB: string): string[] {
  const out: string[] = [];
  const entry = (rawKey: string, va: unknown, vb: unknown) => {
    if (sameState(va, vb)) return;
    const key = safeText(rawKey);
    if (isLines(va) && isLines(vb)) {
      const { onlyA, onlyB } = lineDiff(va, vb);
      out.push(`${key}:`);
      for (const line of onlyA) out.push(`  only after the ${labelA}: ${safeText(line.trim())}`);
      for (const line of onlyB) out.push(`  only after the ${labelB}: ${safeText(line.trim())}`);
      return;
    }
    const w = Math.max(labelA.length, labelB.length) + 1;
    out.push(`${key}:`, `  ${`${labelA}:`.padEnd(w)} ${show(va)}`, `  ${`${labelB}:`.padEnd(w)} ${show(vb)}`);
  };
  if (isRecord(a) && isRecord(b)) {
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
    for (const key of keys) entry(key, a[key], b[key]);
  } else {
    entry('state', a, b);
  }
  return out;
}
