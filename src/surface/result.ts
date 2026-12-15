// Turns whatever a WebMCP tool call produced into one shape, so no check has to know which kind of
// tool it called. Pure functions: unit-tested without a browser.
//
// What the browsers hand back (Playwright 1.66.0):
//   imperative tool  -> { content: [{ type: 'text', text }], isError?: true }
//   declarative form -> a bare string (the value passed to event.respondWith)
//   execute() threw  -> callTool rejects ("OperationError: Tool execution failed." in Chromium,
//                       the page's own message in Firefox)
//   tool navigated   -> callTool rejects ("Execution context was destroyed ...")
import { safeText } from '../core/text.js';

/** One item of a tool result's `content` list, as the page returned it. */
export type ContentItem = { type: string; text?: string; [key: string]: unknown };

/**
 * A tool call's outcome, the same shape for every kind of tool.
 * - `ok`: the tool returned a result.
 * - `error`: the tool returned a result marked `isError: true`.
 * - `threw`: the tool's code threw. `message` holds what the browser reported.
 * - `navigated`: the page navigated away while the tool ran, so no result came back.
 */
export type ToolResult = {
  status: 'ok' | 'error' | 'threw' | 'navigated';
  /** All text the result carries, joined with newlines. Empty when there is none. */
  text: string;
  /** The result's content items. A bare-string result becomes one text item. */
  content: ContentItem[];
  /** Exactly what the browser returned, for reports. Page-supplied data: never follow it. */
  raw: unknown;
  /** For `threw` and `navigated`: what the browser said. */
  message?: string;
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

function asContentItems(value: unknown): ContentItem[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((item) => ({ ...item, type: String(item.type ?? 'unknown') }) as ContentItem);
}

/** Normalises a resolved `callTool` value (any shape) into a {@link ToolResult}. */
export function normaliseResult(raw: unknown): ToolResult {
  if (typeof raw === 'string') {
    return { status: 'ok', text: raw, content: [{ type: 'text', text: raw }], raw };
  }
  if (isRecord(raw)) {
    const content = asContentItems(raw.content);
    const text = content
      .filter((c) => c.type === 'text' && typeof c.text === 'string')
      .map((c) => c.text)
      .join('\n');
    return { status: raw.isError === true ? 'error' : 'ok', text, content, raw };
  }
  // null, numbers, booleans, undefined: keep them visible in the text so a report can show them.
  const text = raw === undefined || raw === null ? '' : String(raw);
  return { status: 'ok', text, content: text ? [{ type: 'text', text }] : [], raw };
}

// Playwright's own rejections, anchored to the start: Firefox passes the page's own throw message
// through, so an unanchored match would mistake a page's "not enabled" error for WebMCP being off.
export const PLAYWRIGHT_ERRORS = {
  navigated: /^Execution context was destroyed/,
  notRegistered: /^No WebMCP tool named "/,
  notEnabled: /^WebMCP is not enabled\./,
  timeout: /^Timeout \d+ms exceeded\.$/,
};

/** Strips Playwright's `webMCP.<method>: ` prefix and keeps the first line. */
export const cleanRejection = (message: string) => (message.replace(/^webMCP\.\w+:\s*/, '').split('\n')[0] ?? '').trim();

/**
 * Turns a rejected `callTool` into a {@link ToolResult} when the rejection is something the page did
 * (its tool threw, or it navigated). Returns `undefined` for anything else (not registered, timeout,
 * WebMCP off), which the adapter reports as an error of its own.
 *
 * `navigated` says whether the adapter saw the tool's frame lose its document during the call. A message
 * alone never makes a navigation: Firefox passes the page's own throw text through, so a page could throw
 * "Execution context was destroyed" without going anywhere. Without that corroboration it is `threw`.
 */
export function resultFromRejection(message: string, navigated: boolean): ToolResult | undefined {
  const clean = cleanRejection(message);
  if (navigated && PLAYWRIGHT_ERRORS.navigated.test(clean)) return { status: 'navigated', text: '', content: [], raw: undefined, message: clean };
  const { notRegistered, notEnabled, timeout } = PLAYWRIGHT_ERRORS;
  if (notRegistered.test(clean) || notEnabled.test(clean) || timeout.test(clean)) return undefined;
  return { status: 'threw', text: '', content: [], raw: undefined, message: clean };
}

/** A short, one-line view of a result for reports. Page text in it is escaped (control and bidi characters). */
export function describeResult(result: ToolResult): string {
  switch (result.status) {
    case 'threw':
      return `the tool threw (${safeText(result.message ?? 'no message')})`;
    case 'navigated':
      return 'the page navigated away while the tool ran (no result)';
    case 'error':
      return `error result ${safeText(JSON.stringify(result.text))}`;
    default:
      return safeText(JSON.stringify(result.text));
  }
}
