// The tool surface adapter: the ONLY code in webmcp-parity that touches the browser's WebMCP API.
// When Chrome or Firefox moves the API, this folder changes and nothing else does.
import type { Frame, JSHandle, Page } from '@playwright/test';
import { ToolNotFoundError, ToolTimeoutError, WebMCPParityError, WebMCPUnavailableError } from './errors.js';
import { cleanRejection, normaliseResult, PLAYWRIGHT_ERRORS, resultFromRejection, type ToolResult } from './result.js';
import { safeText } from '../core/text.js';

/** Default time a single tool call may take before the check gives up: 10 seconds. */
export const DEFAULT_TOOL_TIMEOUT_MS = 10_000;
/** How long to wait for a tool to appear after the page loads. */
export const TOOL_DISCOVERY_MS = 2_000;
/** How long the full tool list must stay unchanged before a contract snapshot reads it. */
export const TOOL_LIST_QUIET_MS = 1_000;

/** Where the page's WebMCP global lives, if anywhere. Chromium: `document`; Firefox: `navigator`. */
export type ApiLocation = 'document.modelContext' | 'navigator.modelContext' | 'none';

export type ToolInfo = {
  name: string;
  description: string;
  inputSchema?: unknown;
  annotations?: { readOnly?: boolean; untrustedContent?: boolean; consequential?: boolean };
  /** True when the tool is a `<form toolname>` (declarative). */
  declarative: boolean;
  frame: Frame;
};

const browserNameOf = (page: Page) => page.context().browser()?.browserType().name() ?? 'chromium';

/** Feature-detects the WebMCP global in a frame: `document.modelContext` first, then `navigator.modelContext`. */
export async function probe(frame: Frame): Promise<ApiLocation> {
  return frame.evaluate(() => {
    const d = (document as unknown as Record<string, unknown>).modelContext;
    if (d !== undefined && d !== null) return 'document.modelContext' as const;
    const n = (navigator as unknown as Record<string, unknown>).modelContext;
    if (n !== undefined && n !== null) return 'navigator.modelContext' as const;
    return 'none' as const;
  });
}

/** Says why a page has no WebMCP: no page loaded, an insecure page, or the browser setting is off. */
async function explainMissing(page: Page): Promise<WebMCPUnavailableError> {
  const url = page.url();
  if (url === '' || url === 'about:blank') return new WebMCPUnavailableError(browserNameOf(page), url || 'blank', 'no-page');
  const secure = await page.evaluate(() => window.isSecureContext).catch(() => true);
  if (!secure) return new WebMCPUnavailableError(browserNameOf(page), url, 'insecure');
  return new WebMCPUnavailableError(browserNameOf(page));
}

async function declarativeNames(frame: Frame): Promise<Set<string>> {
  const names = await frame
    .evaluate(() => [...document.querySelectorAll('form[toolname]')].map((f) => f.getAttribute('toolname') ?? ''))
    .catch(() => [] as string[]);
  return new Set(names);
}

async function listFrame(frame: Frame): Promise<ToolInfo[]> {
  const [tools, forms] = await Promise.all([frame.webmcp.tools({ timeout: 5_000 }), declarativeNames(frame)]);
  return tools.map((t) => ({ ...t, declarative: forms.has(t.name), frame }));
}

/**
 * Lists every tool the page registers, in the main frame and every child frame
 * (Playwright's `page.webmcp` sees the main frame only).
 */
export async function listTools(page: Page): Promise<ToolInfo[]> {
  const location = await probe(page.mainFrame()).catch(() => 'none' as const);
  if (location === 'none') throw await explainMissing(page);
  const all: ToolInfo[] = [];
  for (const frame of page.frames()) {
    try {
      all.push(...(await listFrame(frame)));
    } catch (err) {
      const msg = cleanRejection((err as Error).message);
      if (PLAYWRIGHT_ERRORS.notEnabled.test(msg)) throw new WebMCPUnavailableError(browserNameOf(page), msg);
      // A child frame that navigated or detached while we listed it has no tools to offer.
      // The main frame failing is a real problem: never report it as "no tools".
      if (frame === page.mainFrame()) throw err;
    }
  }
  return all;
}

/**
 * Lists every tool once the listing has settled: unchanged for `quietMs` and holding every name in
 * `expectNames`. Pages register tools after load (often after a fetch), so one early read would miss some.
 * At `timeoutMs` it returns what it has: the caller reports the missing names, it does not guess.
 * `settled` is false when the listing was still changing at the deadline, so no pass may rest on it.
 */
export async function listToolsSettled(
  page: Page,
  expectNames: readonly string[],
  { quietMs, timeoutMs }: { quietMs: number; timeoutMs: number },
): Promise<{ tools: ToolInfo[]; settled: boolean }> {
  // Registering is rarer and slower than a page update: hold the listing at least a second, so a first
  // snapshot does not miss a tool that waits on a fetch.
  quietMs = Math.max(quietMs, TOOL_LIST_QUIET_MS);
  const deadline = Date.now() + Math.max(timeoutMs, TOOL_DISCOVERY_MS, quietMs * 2);
  let last = '';
  let since = Date.now();
  for (;;) {
    const all = await listTools(page);
    const key = JSON.stringify(all.map(({ name, description, inputSchema, annotations }) => [name, description, inputSchema, annotations]));
    if (key !== last) {
      last = key;
      since = Date.now();
    }
    const names = new Set(all.map((t) => t.name));
    const complete = expectNames.every((n) => names.has(n));
    const quiet = Date.now() - since >= quietMs;
    if (complete && quiet) return { tools: all, settled: true };
    // At the deadline a quiet but incomplete list is settled: the expected names are missing, not late.
    if (Date.now() >= deadline) return { tools: all, settled: quiet };
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** More than one frame registers a tool with the name the case gives. */
export class ToolAmbiguousError extends WebMCPParityError {
  override name = 'ToolAmbiguousError';
  constructor(toolName: string, frames: Frame[]) {
    const page = frames[0]!.page().frames();
    // Frame names and URLs come from the page: escaped, so they cannot inject control characters or lines.
    const where = frames.map((f) => `frame ${page.indexOf(f) + 1}${f.name() ? ` (name "${safeText(f.name())}")` : ''}: ${safeText(f.url())}`);
    super(
      'setup/tool-ambiguous',
      `${frames.length} frames register a WebMCP tool named \`${safeText(toolName)}\`:${where.join('; ')}. The check would call the first and never the others.`,
      "give each frame's tool its own name, or point `start` at a page that loads only one of them.",
    );
  }
}

/**
 * Finds a tool by name, waiting up to `waitMs` for the page to register it. Returns every tool listed.
 * Throws {@link ToolAmbiguousError} when more than one frame lists the name, rather than pick one.
 */
export async function findTool(page: Page, name: string, waitMs = TOOL_DISCOVERY_MS): Promise<{ tool: ToolInfo; all: ToolInfo[] }> {
  const deadline = Date.now() + waitMs;
  for (;;) {
    const all = await listTools(page);
    const matches = all.filter((t) => t.name === name);
    const frames = [...new Set(matches.map((t) => t.frame))];
    if (frames.length > 1) throw new ToolAmbiguousError(name, frames);
    const tool = matches[0];
    if (tool) return { tool, all };
    if (Date.now() >= deadline) throw new ToolNotFoundError(name, all.map((t) => t.name), waitMs);
    await new Promise((r) => setTimeout(r, 100));
  }
}

/**
 * Calls a tool and returns its outcome in one shape. A tool that throws, returns an error result or
 * navigates the page is an outcome (a {@link ToolResult}), not an exception. Exceptions mean the check
 * cannot run: WebMCP off, tool missing, or no answer in time.
 */
export async function callTool(
  page: Page,
  name: string,
  input: Record<string, unknown> = {},
  timeoutMs = DEFAULT_TOOL_TIMEOUT_MS,
): Promise<{ tool: ToolInfo; all: ToolInfo[]; result: ToolResult }> {
  const { tool, all } = await findTool(page, name);
  // A handle to the frame's document before the call: it dies only if the document is replaced (a real
  // navigation), which a page's own error text cannot fake.
  const doc = await tool.frame.evaluateHandle(() => document).catch(() => undefined);
  try {
    // Always pass a timeout: Playwright's default (0) waits forever on a form without toolautosubmit.
    const raw = await tool.frame.webmcp.callTool(name, input as never, { timeout: timeoutMs });
    return { tool, all, result: normaliseResult(raw) };
  } catch (err) {
    const msg = cleanRejection((err as Error).message);
    const outcome = resultFromRejection(msg, await documentReplaced(doc));
    if (outcome) return { tool, all, result: outcome };
    if (PLAYWRIGHT_ERRORS.timeout.test(msg)) throw new ToolTimeoutError(name, timeoutMs, tool.declarative);
    if (PLAYWRIGHT_ERRORS.notEnabled.test(msg)) throw new WebMCPUnavailableError(browserNameOf(page), msg);
    throw err;
  } finally {
    await doc?.dispose().catch(() => undefined);
  }
}

/** Whether a document handle taken before the call no longer works. Unknown (no handle, no answer) is no. */
async function documentReplaced(doc: JSHandle | undefined): Promise<boolean> {
  if (!doc) return false;
  const probe = doc.evaluate(() => false).then(
    () => false,
    () => true,
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  const giveUp = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), 1_000);
  });
  try {
    return await Promise.race([probe, giveUp]);
  } finally {
    clearTimeout(timer);
  }
}
