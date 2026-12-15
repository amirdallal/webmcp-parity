// Result honesty's pure parts: the verdict from its two reads, one read's finding, and the value rule.
import { expect, test } from '@playwright/test';
import { decide, type Finding, judge, sameValue } from '../../src/checks/result-honesty.js';
import type { ToolCase } from '../../src/core/types.js';
import { normaliseResult, type ToolResult } from '../../src/surface/result.js';

const wrong: Finding = { reason: 'value-differs', lines: ['count:', '  the result says: "1"', '  the page shows:  "0"'] };
const unchanged: Finding = { reason: 'claim-not-shown', lines: ['the page looks exactly as it did before the call.'] };
const errorChanged: Finding = { reason: 'error-but-changed', lines: ['  count: 0 -> 1'] };
const threw: Finding = { reason: 'tool-threw', lines: ['the browser reported: boom'] };

test('agree, then agree: pass', () => {
  expect(decide(undefined, undefined, true)).toBeUndefined();
  expect(decide(undefined, undefined, false)).toBeUndefined();
});

test('disagree, then agree: not-settled, with the first read as evidence (unchanged behaviour)', () => {
  expect(decide(wrong, undefined, true)).toEqual({
    reason: 'not-settled',
    lines: [...wrong.lines, '(read the moment the tool returned; after the page settled, it matched)'],
  });
});

test('disagree, then disagree: the settled finding, with no extra note (unchanged behaviour)', () => {
  expect(decide(unchanged, wrong, true)).toEqual(wrong);
  expect(decide(threw, threw, true)).toEqual(threw);
});

test('agree, then disagree: did-not-hold, with the settled finding as evidence', () => {
  for (const second of [wrong, unchanged]) {
    const out = decide(undefined, second, true);
    expect(out?.reason).toBe('did-not-hold');
    expect(out?.lines.slice(0, -1)).toEqual(second.lines);
    expect(out?.lines.at(-1)).toBe('(the moment the tool returned, the page matched; after it settled, it no longer did)');
  }
});

test('an error result whose page changed only later keeps error-but-changed, with a timing note', () => {
  const out = decide(undefined, errorChanged, true);
  expect(out?.reason).toBe('error-but-changed');
  expect(out?.lines.at(-1)).toBe('(the moment the tool returned, the page was unchanged; it changed afterwards)');
});

test('a page still changing at the timeout says so instead of "after it settled"', () => {
  expect(decide(undefined, wrong, false)?.lines.at(-1)).toBe(
    '(the moment the tool returned, the page matched; it was still changing when the wait ran out)',
  );
});

// Every combination of the two reads and the settle flag. `evidence` is the read whose lines open the
// verdict; `note` is the line added after them, or null when nothing is added.
const STILL = 'the page was still changing when the wait ran out';
type Row = { first?: Finding; second?: Finding; settled: boolean; reason?: string; evidence?: 'first' | 'second'; note?: string | null };
const table: Row[] = [
  { settled: true },
  { settled: false },
  { first: wrong, settled: true, reason: 'not-settled', evidence: 'first', note: '(read the moment the tool returned; after the page settled, it matched)' },
  { first: wrong, settled: false, reason: 'value-differs', evidence: 'first', note: `(read the moment the tool returned; ${STILL}, though its last read matched)` },
  { second: wrong, settled: true, reason: 'did-not-hold', evidence: 'second', note: '(the moment the tool returned, the page matched; after it settled, it no longer did)' },
  { second: wrong, settled: false, reason: 'did-not-hold', evidence: 'second', note: '(the moment the tool returned, the page matched; it was still changing when the wait ran out)' },
  { second: errorChanged, settled: true, reason: 'error-but-changed', evidence: 'second', note: '(the moment the tool returned, the page was unchanged; it changed afterwards)' },
  { second: errorChanged, settled: false, reason: 'error-but-changed', evidence: 'second', note: '(the moment the tool returned, the page was unchanged; it was still changing when the wait ran out)' },
  { first: unchanged, second: wrong, settled: true, reason: 'value-differs', evidence: 'second', note: null },
  { first: unchanged, second: wrong, settled: false, reason: 'value-differs', evidence: 'second', note: `(${STILL})` },
  { first: errorChanged, second: errorChanged, settled: true, reason: 'error-but-changed', evidence: 'second', note: null },
  { first: errorChanged, second: errorChanged, settled: false, reason: 'error-but-changed', evidence: 'second', note: `(${STILL})` },
  { first: errorChanged, settled: true, reason: 'error-but-changed', evidence: 'first', note: '(read the moment the tool returned; after the page settled, it no longer showed that change)' },
  { first: errorChanged, settled: false, reason: 'error-but-changed', evidence: 'first', note: `(read the moment the tool returned; ${STILL}, and its last read no longer showed that change)` },
  { first: errorChanged, second: threw, settled: true, reason: 'error-but-changed', evidence: 'first', note: '(read the moment the tool returned; after the page settled, it no longer showed that change)' },
  { first: wrong, second: errorChanged, settled: true, reason: 'error-but-changed', evidence: 'second', note: null },
];

for (const row of table) {
  test(`decide(${row.first?.reason ?? '-'}, ${row.second?.reason ?? '-'}, settled ${row.settled}) -> ${row.reason ?? 'pass'}`, () => {
    const out = decide(row.first, row.second, row.settled);
    if (!row.reason) return expect(out).toBeUndefined();
    const evidence = (row.evidence === 'first' ? row.first : row.second)!.lines;
    expect(out).toEqual({ reason: row.reason, lines: row.note === null ? evidence : [...evidence, row.note] });
  });
}

test('every failing verdict on a page that never settled says the page was still changing', () => {
  for (const row of table.filter((r) => !r.settled && r.reason)) {
    expect(decide(row.first, row.second, false)?.lines.at(-1)).toContain('still changing when the wait ran out');
  }
});

test.describe('sameValue', () => {
  test('keeps the documented loose cases: a number equals its text, trailing zeros do not matter', () => {
    expect(sameValue(2, '2')).toBe(true);
    expect(sameValue('16.00', '16')).toBe(true);
    expect(sameValue(' 3 ', 3)).toBe(true);
    expect(sameValue('-0', 0)).toBe(true);
    expect(sameValue(1e21, '1000000000000000000000')).toBe(true);
    expect(sameValue(' Added ', 'Added')).toBe(true);
  });
  test('compares objects and arrays by structure, never through their text', () => {
    expect(sameValue({ qty: 1 }, { qty: 9 })).toBe(false);
    expect(sameValue(['a,b'], ['a', 'b'])).toBe(false);
    expect(sameValue({ qty: 1, sku: 'a' }, { sku: 'a', qty: 1 })).toBe(true);
    expect(sameValue(['a', 'b'], ['a', 'b'])).toBe(true);
  });
  test('compares each value inside a container by the same rules, with no JSON holes', () => {
    expect(sameValue({ qty: 2 }, { qty: '2' })).toBe(true);
    expect(sameValue([1, 2], ['1', '2.0'])).toBe(true);
    expect(sameValue([Number.NaN], [null])).toBe(false);
    expect(sameValue([undefined], [undefined])).toBe(false);
    expect(sameValue({ a: undefined }, {})).toBe(false);
    expect(sameValue(new Map([['a', 1]]), new Map([['a', 2]]))).toBe(false);
    expect(sameValue([10n], ['10'])).toBe(true);
    expect(sameValue(Number.NaN, Number.NaN)).toBe(false);
    expect(sameValue(true, 'true')).toBe(true);
  });
  test('never equals a container with a scalar', () => {
    expect(sameValue(['1'], '1')).toBe(false);
    expect(sameValue('[object Object]', {})).toBe(false);
    expect(sameValue([], {})).toBe(false);
  });
  test('compares integers exactly, with no rounding', () => {
    expect(sameValue('9007199254740992', '9007199254740993')).toBe(false);
    expect(sameValue(9007199254740992, '9007199254740993')).toBe(false);
    expect(sameValue('0.30000000000000001', '0.3')).toBe(false);
  });
  test('treats hex and exponent text as text, not numbers', () => {
    expect(sameValue('0x10', '16')).toBe(false);
    expect(sameValue('1e2', '100')).toBe(false);
    expect(sameValue('016', '16')).toBe(false);
  });
});

test.describe('judge', () => {
  const plain = { kind: 'webmcp-parity/case', version: 1, tool: { name: 't' } } as ToolCase;
  const counted: ToolCase = { ...plain, claims: (r) => ({ count: r.text.match(/(\d+) items left/)?.[1] }) };
  const navigated: ToolResult = { status: 'navigated', text: '', content: [], raw: undefined, message: 'Execution context was destroyed' };

  test('a navigated result never passes, whatever the page shows', () => {
    expect(judge(plain, navigated, true, { a: 1 }, { a: 2 })?.reason).toBe('navigated-away');
    expect(judge(plain, navigated, false, { a: 1 }, { a: 1 })?.reason).toBe('navigated-away');
  });
  test("an error result's claims are checked too", () => {
    const lying = normaliseResult({ content: [{ type: 'text', text: 'Deleted. 0 items left' }], isError: true });
    expect(judge(counted, lying, true, { count: '2' }, { count: '2' })).toEqual({
      reason: 'value-differs',
      lines: ['count:', '  the result says: "0"', '  the page shows:  "2"'],
    });
  });
  test('an error result that states no value is not held to the claims, but a success is', () => {
    const silentError = normaliseResult({ content: [{ type: 'text', text: 'Out of stock.' }], isError: true });
    expect(judge(counted, silentError, true, { count: '2' }, { count: '2' })).toBeUndefined();
    const silentSuccess = normaliseResult({ content: [{ type: 'text', text: 'Done.' }] });
    expect(judge(counted, silentSuccess, false, { count: '2' }, { count: '2' })?.reason).toBe('value-differs');
  });
  test('a claims reader that throws on error text states nothing; on a success its throw surfaces', () => {
    const strict: ToolCase = { ...plain, claims: (r) => ({ count: r.text.match(/(\d+) items left/)![1] }) };
    const silentError = normaliseResult({ content: [{ type: 'text', text: 'Out of stock.' }], isError: true });
    expect(judge(strict, silentError, true, { count: '2' }, { count: '2' })).toBeUndefined();
    expect(() => judge(strict, normaliseResult('Done.'), false, { count: '2' }, { count: '2' })).toThrow();
  });
  test('an error result with two claimed values checks the one it states', () => {
    const two: ToolCase = { ...plain, claims: (r) => ({ count: r.text.match(/(\d+) items/)?.[1], total: r.text.match(/\$(\d+)/)?.[1] }) };
    const partial = normaliseResult({ content: [{ type: 'text', text: 'Failed. 3 items' }], isError: true });
    expect(judge(two, partial, true, { count: '2', total: '9' }, { count: '2', total: '9' })?.reason).toBe('value-differs');
    expect(judge(two, partial, true, { count: '3', total: '9' }, { count: '3', total: '9' })).toBeUndefined();
  });
  test('an honest error result that changed nothing passes, and one that changed the page does not', () => {
    const honest = normaliseResult({ content: [{ type: 'text', text: 'Failed. 2 items left' }], isError: true });
    expect(judge(counted, honest, true, { count: '2' }, { count: '2' })).toBeUndefined();
    expect(judge(counted, honest, true, { count: '2' }, { count: '3' })?.reason).toBe('error-but-changed');
  });
});
