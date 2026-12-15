// The adapter's result-shape normalisation and its error wording. No browser.
import { expect, test } from '@playwright/test';
import { ToolNotFoundError, ToolTimeoutError, WebMCPUnavailableError } from '../../src/surface/errors.js';
import { describeResult, normaliseResult, resultFromRejection } from '../../src/surface/result.js';

test.describe('normaliseResult', () => {
  test('imperative {content:[...]} becomes ok with joined text', () => {
    const raw = { content: [{ type: 'text', text: 'Added.' }, { type: 'image', data: 'x' }, { type: 'text', text: 'Cart has 1 items.' }] };
    const r = normaliseResult(raw);
    expect(r.status).toBe('ok');
    expect(r.text).toBe('Added.\nCart has 1 items.');
    expect(r.content).toHaveLength(3);
    expect(r.raw).toBe(raw);
  });

  test('isError: true becomes status error', () => {
    const r = normaliseResult({ content: [{ type: 'text', text: 'Out of stock.' }], isError: true });
    expect(r).toMatchObject({ status: 'error', text: 'Out of stock.' });
  });

  test('a declarative bare string becomes one text item', () => {
    const r = normaliseResult('Added 2. Cart has 2 items.');
    expect(r).toMatchObject({ status: 'ok', text: 'Added 2. Cart has 2 items.', content: [{ type: 'text', text: 'Added 2. Cart has 2 items.' }] });
  });

  test('odd shapes stay visible instead of crashing', () => {
    expect(normaliseResult(undefined)).toMatchObject({ status: 'ok', text: '', content: [] });
    expect(normaliseResult(42).text).toBe('42');
    expect(normaliseResult({ content: 'not a list' })).toMatchObject({ status: 'ok', text: '', content: [] });
  });
});

test.describe('resultFromRejection', () => {
  test("Chromium's lost throw message is a 'threw' outcome", () => {
    const r = resultFromRejection('webMCP.callTool: OperationError: Tool execution failed.', false);
    expect(r).toMatchObject({ status: 'threw', message: 'OperationError: Tool execution failed.' });
  });
  test("Firefox's kept throw message is a 'threw' outcome too", () => {
    expect(resultFromRejection('webMCP.callTool: boom from execute', false)).toMatchObject({ status: 'threw', message: 'boom from execute' });
  });
  test('a navigation mid-call that the adapter saw is a navigated outcome', () => {
    const r = resultFromRejection('webMCP.callTool: Execution context was destroyed, most likely because of a navigation.', true);
    expect(r?.status).toBe('navigated');
  });
  test('the navigation message alone, with no navigation seen, is a throw: a page can write that text itself', () => {
    expect(resultFromRejection('Execution context was destroyed by my app', false)).toMatchObject({
      status: 'threw',
      message: 'Execution context was destroyed by my app',
    });
    expect(resultFromRejection('webMCP.callTool: Execution context was destroyed, most likely because of a navigation.', false)?.status).toBe('threw');
  });
  test('a navigation seen during the call does not turn an ordinary throw into a navigation', () => {
    expect(resultFromRejection('webMCP.callTool: boom from execute', true)?.status).toBe('threw');
  });
  test("a page's own error text is never mistaken for Playwright's (Firefox keeps page messages)", () => {
    expect(resultFromRejection('webMCP.callTool: Feature WebMCP is not enabled. for this account', false)?.status).toBe('threw');
    expect(resultFromRejection('webMCP.callTool: the frame was detached from the basket', false)?.status).toBe('threw');
    expect(resultFromRejection('webMCP.callTool: Timeout 50ms exceeded while saving', false)?.status).toBe('threw');
  });
  test('not-registered, timeout and WebMCP-off are not outcomes (the adapter reports them)', () => {
    expect(resultFromRejection('webMCP.callTool: No WebMCP tool named "x". Available tools: a.', false)).toBeUndefined();
    expect(resultFromRejection('webMCP.callTool: Timeout 8000ms exceeded.', false)).toBeUndefined();
    expect(resultFromRejection('webMCP.tools: WebMCP is not enabled. Launch the browser with ...', false)).toBeUndefined();
  });
});

test('describeResult says what happened in plain words', () => {
  expect(describeResult(normaliseResult('hi'))).toBe('"hi"');
  expect(describeResult(resultFromRejection('OperationError: Tool execution failed.', false)!)).toContain('the tool threw');
  expect(describeResult(resultFromRejection('Execution context was destroyed', true)!)).toContain('navigated away');
});

test.describe('error messages name the next step', () => {
  test('WebMCP off, Chromium', () => {
    const m = new WebMCPUnavailableError('chromium').message;
    expect(m).toContain("import { test, expect } from 'webmcp-parity'");
    expect(m).toContain('--enable-features=WebMCP');
  });
  test('WebMCP off, Firefox', () => {
    const m = new WebMCPUnavailableError('firefox').message;
    expect(m).toContain('dom.modelcontext.enabled');
    expect(m).toContain('dom.modelcontext.testing.enabled');
  });
  test('WebKit', () => {
    expect(new WebMCPUnavailableError('webkit').message).toContain('does not implement WebMCP yet');
  });
  test('tool not registered lists what is', () => {
    const e = new ToolNotFoundError('add_to_cart', ['add_item', 'search'], 2000);
    expect(e.message).toContain('no WebMCP tool named `add_to_cart`');
    expect(e.message).toContain('`add_item`, `search`');
    expect(e.code).toBe('setup/tool-not-registered');
    expect(new ToolNotFoundError('x', [], 2000).message).toContain('calls registerTool');
  });
  test('a declarative timeout explains toolautosubmit', () => {
    expect(new ToolTimeoutError('f', 10000, true).message).toContain('toolautosubmit');
    expect(new ToolTimeoutError('f', 10000, false).message).toContain('toolTimeoutMs');
  });
});
