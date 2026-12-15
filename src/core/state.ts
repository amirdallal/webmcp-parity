// State readers and normalisers: what a check compares, and how noise is removed first.
import type { Page } from '@playwright/test';
import type { Normaliser, StateReader } from './types.js';

/** Names a state reader so reports can say which one ran. The function itself is unchanged. */
export function defineStateReader(name: string, read: (page: Page) => Promise<unknown>): StateReader {
  const reader = (page: Page) => read(page);
  return Object.assign(reader, { readerName: name });
}

/**
 * The default reader: what a person (or a screen reader) is shown. It takes Playwright's accessibility
 * snapshot of the page's `<body>`, as a list of lines. The whole body, not just `<main>`: a header cart
 * badge or a toast outside `<main>` must count too, or a check could pass while it differs.
 * Hidden elements are left out, and layout or styling cannot cause a difference.
 */
export const defaultStateReader: StateReader = defineStateReader('screen (accessibility snapshot)', async (page) => {
  const snapshot = await page.locator('body').ariaSnapshot({ timeout: 5_000 });
  return { screen: snapshot.split('\n').filter((line) => line.trim() !== '') };
});

/** A normaliser from plain search-and-replace rules, applied to every string inside the state. */
export function defineNormaliser(name: string, rules: Array<[RegExp, string]>): Normaliser {
  const fixed = rules.map(([re, to]) => [new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`), to] as const);
  const walk = (value: unknown): unknown => {
    if (typeof value === 'string') return fixed.reduce((s, [re, to]) => s.replace(re, to), value);
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v)]));
    }
    return value;
  };
  return { name, apply: walk };
}

/**
 * The default normaliser. Deliberately small: it replaces only values that are never the point of a
 * check, so it cannot hide a real difference. Numbers, prices and order numbers are left alone; add
 * a normaliser of your own for those.
 */
export const defaultNormaliser: Normaliser = defineNormaliser('default (uuids, ISO timestamps)', [
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<uuid>'],
  [/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?\b/g, '<timestamp>'],
]);

/** Runs the default normaliser, then each extra one, in order. */
export function normaliseState(state: unknown, extra: Normaliser[]): unknown {
  return [defaultNormaliser, ...extra].reduce((s, n) => n.apply(s), state);
}
