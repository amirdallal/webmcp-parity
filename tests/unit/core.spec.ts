// Core pure functions: launch settings, extension API rules, settings precedence, diff, normaliser.
import { expect, test } from '@playwright/test';
import { sameValue } from '../../src/checks/result-honesty.js';
import { defineCheck, defineToolCase } from '../../src/core/check.js';
import { describeDiff, lineDiff, sameState } from '../../src/core/diff.js';
import { resolveSettings } from '../../src/core/settings.js';
import { defaultNormaliser, defineNormaliser, normaliseState } from '../../src/core/state.js';
import { withWebMCP } from '../../src/test/fixture.js';
import type { ToolCase } from '../../src/core/types.js';
import { formatVerdict } from '../../src/core/format.js';
import type { Verdict } from '../../src/core/types.js';
import { ToolNotFoundError, ToolTimeoutError } from '../../src/surface/errors.js';
import { safeText } from '../../src/core/text.js';
import { ToolAmbiguousError } from '../../src/surface/adapter.js';
import { describeResult } from '../../src/surface/result.js';

test.describe('withWebMCP', () => {
  test('adds the Chromium flag and keeps user args', () => {
    expect(withWebMCP('chromium', { args: ['--mute-audio'] }).args).toEqual(['--mute-audio', '--enable-features=WebMCP']);
  });
  test('merges into an existing --enable-features instead of adding a second one', () => {
    expect(withWebMCP('chromium', { args: ['--enable-features=Foo'] }).args).toEqual(['--enable-features=Foo,WebMCP']);
    expect(withWebMCP('chromium', { args: ['--enable-features=WebMCP'] }).args).toEqual(['--enable-features=WebMCP']);
  });
  test('sets both Firefox prefs and keeps user prefs', () => {
    expect(withWebMCP('firefox', { firefoxUserPrefs: { a: 1 } }).firefoxUserPrefs).toEqual({
      'dom.modelcontext.enabled': true,
      'dom.modelcontext.testing.enabled': true,
      a: 1,
    });
  });
  test('leaves WebKit alone', () => {
    expect(withWebMCP('webkit', { args: ['x'] })).toEqual({ args: ['x'] });
  });
});

test.describe('defineCheck', () => {
  const base = { name: 'announces', reasons: { 'not-announced': { severity: 'low' as const, says: 's', hint: 'h' } }, parseCase: (c: ToolCase) => c, runCase: async () => ({}) as never };
  test('refuses an unsupported apiVersion with the migration line', () => {
    expect(() => defineCheck({ ...base, apiVersion: 2 })).toThrow(/written for extension API version 2.*supports version 1[\s\S]*Breaking section of the changelog/);
  });
  test('requires kebab-case names and reasons', () => {
    expect(() => defineCheck({ ...base, apiVersion: 1, name: 'Announces' })).toThrow(/kebab-case/);
    expect(() => defineCheck({ ...base, apiVersion: 1, reasons: { Bad: base.reasons['not-announced'] } as never })).toThrow(/kebab-case/);
  });
  test('accepts a valid check', () => {
    expect(defineCheck({ ...base, apiVersion: 1 }).kind).toBe('webmcp-parity/check');
  });
});

test('defineToolCase brands the case and requires a tool name', () => {
  expect(defineToolCase({ tool: { name: 'a' } })).toMatchObject({ kind: 'webmcp-parity/case', version: 1 });
  expect(() => defineToolCase({ tool: { name: '' } })).toThrow(/tool: \{ name, input \}/);
});

test('settings precedence: defaults < test.use < call', () => {
  const s = resolveSettings({ toolTimeoutMs: 5000, settle: { quietMs: 100 } }, { settle: { timeoutMs: 900 } });
  expect(s).toMatchObject({ toolTimeoutMs: 5000, settle: { quietMs: 100, timeoutMs: 900 } });
  expect(resolveSettings().toolTimeoutMs).toBe(10_000);
  expect(resolveSettings({ toolTimeoutMs: 1 }, { toolTimeoutMs: undefined }).toolTimeoutMs).toBe(1);
});

test.describe('diff', () => {
  test('key order never matters', () => {
    expect(sameState({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
  });
  test('line lists show only the lines that differ', () => {
    expect(lineDiff(['h', 'a', 'x'], ['h', 'b', 'x'])).toEqual({ onlyA: ['a'], onlyB: ['b'] });
    expect(describeDiff({ screen: ['h', 'a'] }, { screen: ['h', 'b'] }, 'tool path', 'UI path')).toEqual([
      'screen:',
      '  only after the tool path: a',
      '  only after the UI path: b',
    ]);
  });
  test('only differing keys are listed', () => {
    expect(describeDiff({ a: '1', b: 'x' }, { a: '0', b: 'x' }, 'tool path', 'UI path')).toEqual(['a:', '  tool path: "1"', '  UI path:   "0"']);
  });
});

test.describe('key order', () => {
  test('distinct keys that a locale ties still compare equal in either insertion order', () => {
    const composed = String.fromCharCode(0xe9);
    const decomposed = `e${String.fromCharCode(0x301)}`;
    expect(sameState({ [composed]: 1, [decomposed]: 2 }, { [decomposed]: 2, [composed]: 1 })).toBe(true);
    expect(sameState({ b: 1, B: 2, a: 3 }, { a: 3, B: 2, b: 1 })).toBe(true);
    expect(sameState({ [composed]: 1, [decomposed]: 2 }, { [composed]: 2, [decomposed]: 1 })).toBe(false);
  });
});

test.describe('page text in reports', () => {
  const evil = `x\u001b[2J\nFAKE\u009b31m${String.fromCharCode(0x202e, 0x2028)}y`;
  /** Any control, C1, line-separator or bidi character, other than the newlines formatVerdict puts between lines. */
  const c = (from: number, to = from) => `${String.fromCharCode(from)}-${String.fromCharCode(to)}`;
  const UNSAFE = new RegExp(`[\\x00-\\x09\\x0b-\\x1f\\x7f-\\x9f${c(0x200e, 0x200f)}${c(0x2028, 0x2029)}${c(0x202a, 0x202e)}${c(0x2066, 0x2069)}]`);
  const reason = { severity: 'high' as const, says: 'The page disagrees.', hint: 'fix it' };
  const t = (part: Partial<Verdict['trace']>): Verdict['trace'] => ({ toolInput: {}, toolsListed: [], toolCalled: true, uiRan: true, ...part });
  const fail = (part: Partial<Verdict['trace']>, lines: string[] = []): Verdict => ({ status: 'fail', check: 'demo', code: 'demo/x', ...reason, evidence: { lines }, trace: t(part) });
  const lineCount = (s: string) => s.split('\n').length;

  test('a tool name, a throw message and a snapshot line cannot inject control characters', () => {
    const plain = formatVerdict(fail({ toolName: 'a', toolInput: {} }, ['screen:', '  only after the tool path: a']));
    const threw = { status: 'threw' as const, text: '', content: [], raw: undefined, message: evil };
    const report = formatVerdict(fail({ toolName: evil, toolInput: { q: evil }, result: threw }, describeDiff({ screen: [evil] }, { screen: [] }, 'tool path', 'UI path')));
    expect(report).not.toMatch(UNSAFE);
    expect(report).toContain('x\\u001b[2J\\nFAKE');
    expect(lineCount(report)).toBe(lineCount(plain) + 1); // the tool result line, and no line a page added
    expect(describeResult(threw)).toBe('the tool threw (x\\u001b[2J\\nFAKE\\u009b31m\\u202e\\u2028y)');
    expect(describeDiff({ [evil]: 1 }, { [evil]: 2 }, 'a', 'b').join('\n')).not.toMatch(UNSAFE);
  });

  test('safeText escapes every unsafe range and lone surrogate, keeps pairs, and is idempotent', () => {
    const ch = (n: number) => String.fromCharCode(n);
    const each = [0x00, 0x09, 0x0a, 0x0d, 0x1b, 0x1f, 0x7f, 0x9b, 0x9f, 0x061c, 0x200b, 0x200e, 0x200f, 0x2028, 0x2029, 0x202a, 0x202e, 0x2060, 0x2066, 0x2069, 0xfeff];
    for (const n of each) expect(safeText(`a${ch(n)}b`), n.toString(16)).toMatch(/^a\\(u[0-9a-f]{4}|[ntr])b$/);
    expect(safeText(`a${ch(0xd83d)}b${ch(0xde00)}c`)).toBe('a\\ud83db\\ude00c');
    const pair = `smile ${ch(0xd83d)}${ch(0xde00)} caf${ch(0xe9)}`;
    expect(safeText(pair)).toBe(pair);
    const once = safeText(evil);
    expect(safeText(once)).toBe(once);
  });

  test('describeDiff and describeResult escape at the source, not only in formatVerdict', () => {
    const bidi = `a${String.fromCharCode(0x202e)}b\u009b`;
    expect(describeDiff({ screen: [bidi] }, { screen: [] }, 'tool path', 'UI path')).toEqual(['screen:', '  only after the tool path: a\\u202eb\\u009b']);
    expect(describeDiff({ k: bidi }, { k: 'x' }, 'a', 'b')).toEqual(['k:', '  a: "a\\u202eb\\u009b"', '  b: "x"']);
    const ok = { text: bidi, content: [], raw: undefined };
    expect(describeResult({ status: 'ok', ...ok })).toBe('"a\\u202eb\\u009b"');
    expect(describeResult({ status: 'error', ...ok })).toBe('error result "a\\u202eb\\u009b"');
    expect(new ToolTimeoutError(bidi, 5, false).says).toContain('a\\u202eb\\u009b');
  });

  test('an ambiguous tool: frame names, frame URLs and the tool name cannot inject control characters', () => {
    const frames: unknown[] = [];
    const frame = (name: string, url: string) => ({ name: () => name, url: () => url, page: () => ({ frames: () => frames }) });
    frames.push(frame('', 'https://shop.test/'), frame(evil, `https://shop.test/${evil}`));
    const err = new ToolAmbiguousError(evil, frames as never);
    const v: Verdict = { status: 'blocked', check: 'demo', code: err.code, says: err.says, hint: err.hint, trace: t({ toolName: evil }) };
    const report = formatVerdict(v);
    expect(report).not.toMatch(UNSAFE);
    expect(report).toContain('frame 2 (name "x\\u001b[2J\\nFAKE');
    expect(report).toContain('https://shop.test/x\\u001b[2J\\nFAKE');
    expect(err.says).not.toMatch(UNSAFE);
  });

  test('a pass and a blocked verdict escape the tool name too', () => {
    expect(formatVerdict({ status: 'pass', check: 'demo', trace: t({ toolName: evil }) })).not.toMatch(UNSAFE);
    const blocked = new ToolNotFoundError(evil, [evil, 'ok'], 10);
    expect(blocked.message).not.toMatch(UNSAFE);
    const v: Verdict = { status: 'blocked', check: 'demo', code: blocked.code, says: blocked.says, hint: blocked.hint, trace: t({}) };
    expect(formatVerdict(v)).not.toMatch(UNSAFE);
    expect(blocked.says).toContain('`ok`');
  });
});

test.describe('normaliser', () => {
  test('default replaces uuids and ISO timestamps only', () => {
    const s = { id: 'order 3f2b8c1e-9a4d-4b7e-8f00-1234567890ab', at: 'Placed 2026-12-14T10:22:31.123Z', n: 'Order 1234567890, $12.00' };
    expect(defaultNormaliser.apply(s)).toEqual({ id: 'order <uuid>', at: 'Placed <timestamp>', n: 'Order 1234567890, $12.00' });
  });
  test('extra normalisers run after the default, everywhere in the state', () => {
    const orderNo = defineNormaliser('order numbers', [[/Order \d+/, 'Order <n>']]);
    expect(normaliseState({ list: ['Order 77 placed'] }, [orderNo])).toEqual({ list: ['Order <n> placed'] });
  });
});

test('sameValue: numbers compare as numbers, else trimmed text', () => {
  expect(sameValue('3', 3)).toBe(true);
  expect(sameValue('16.00', '16')).toBe(true);
  expect(sameValue(' Added ', 'Added')).toBe(true);
  expect(sameValue('2', '1')).toBe(false);
  expect(sameValue(undefined, '1')).toBe(false);
  expect(sameValue('', '0')).toBe(false);
});
