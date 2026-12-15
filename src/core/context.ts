// Builds the CheckContext a check's runCase works with, and cleans up every context it opened.
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { callTool, listToolsSettled } from '../surface/adapter.js';
import { WebMCPParityError } from '../surface/errors.js';
import type { CheckContext, Check } from './check.js';
import { settle } from './settle.js';
import { defaultStateReader, normaliseState } from './state.js';
import type { Evidence, Reason, ResolvedSettings, ToolCase, Trace, Verdict } from './types.js';

/** The page has no browser to open fresh contexts from (a persistent context). */
export class NoBrowserError extends WebMCPParityError {
  override name = 'NoBrowserError';
  constructor() {
    super(
      'setup/no-fresh-context',
      'This page belongs to a persistent browser context, so the check cannot open a fresh context for each path.',
      "run the check on a page from Playwright's normal `page` fixture (or browser.newContext()).",
    );
  }
}

/** A pass was about to rest on a read taken when the settle wait ran out, so nothing was judged. */
export class SettleTimeoutError extends WebMCPParityError {
  override name = 'SettleTimeoutError';
  constructor(timeoutMs: number, reads: number) {
    super(
      'setup/settle-timeout',
      `The page was still changing when the settle wait ran out (${timeoutMs} ms) on ${reads === 1 ? 'one read' : `${reads} reads`}, so the states that agreed may not be the final ones.`,
      'raise settle.timeoutMs, or make the page go quiet: read only the values the action changes with a `state` reader, or add a normaliser for the text that keeps changing.',
    );
  }
}

export type Session = { ctx: CheckContext; trace: Trace; close(): Promise<void> };

export function openSession(
  check: Check<string, unknown>,
  theCase: ToolCase,
  startPage: Page,
  settings: ResolvedSettings,
): Session {
  const browser: Browser | null = startPage.context().browser();
  const start = theCase.start ?? startPage.url();
  const reader = theCase.state ?? defaultStateReader;
  const opened: BrowserContext[] = [];
  let storage: Awaited<ReturnType<BrowserContext['storageState']>> | undefined;
  const input = theCase.tool?.input ?? {};
  const trace: Trace = { toolName: theCase.tool?.name, toolInput: input, toolsListed: [], toolCalled: false, uiRan: false };
  const readNormalised = async (page: Page) => normaliseState(await reader(page), settings.normalisers);
  // Sticky for the session: once any settle ran out of time, no pass can rest on what was read.
  let timedOutReads = 0;

  const ctx: CheckContext = {
    settings,
    async startFresh(options) {
      if (!browser) throw new NoBrowserError();
      if (options?.reset !== false) await settings.reset?.();
      // Cookies and storage the start page holds (a sign-in, say) are the start state of both paths.
      storage ??= await startPage.context().storageState();
      const context = await browser.newContext({ storageState: storage });
      opened.push(context);
      await settings.prepareContext?.(context);
      const page = await context.newPage();
      if (typeof start === 'string') await page.goto(start);
      else await start(page);
      return page;
    },
    async listTools(page, options) {
      const { tools, settled } = await listToolsSettled(page, options?.expectNames ?? [], settings.settle);
      // A tool list still changing at the deadline counts like any other timed-out read: no pass rests on it.
      if (!settled) timedOutReads += 1;
      trace.toolsListed = tools.map((t) => t.name);
      return tools;
    },
    async callTool(page) {
      if (!theCase.tool) throw new Error('callTool called on a case without `tool`; parseCase should have caught this.');
      const { tool, all, result } = await callTool(page, theCase.tool.name, input, settings.toolTimeoutMs);
      trace.toolsListed = all.map((t) => t.name);
      trace.toolCalled = true;
      trace.result = result;
      // A rejection that reads like a navigation the adapter did not confirm may still be one under way:
      // wait for the load, so the next state read does not race it (instant when nothing is loading).
      const maybeNavigating = result.status === 'threw' && /^Execution context was destroyed/.test(result.message ?? '');
      if (result.status === 'navigated' || maybeNavigating) await page.waitForLoadState('load').catch(() => undefined);
      return { result, tool };
    },
    async runUi(page) {
      if (!theCase.ui) throw new Error('runUi called on a case without `ui`; parseCase should have caught this.');
      await theCase.ui(page);
      trace.uiRan = true;
    },
    readState: readNormalised,
    async settle(page) {
      const out = await settle(page, readNormalised, settings.settle);
      if (!out.settled) timedOutReads += 1;
      return out;
    },
    pass: (): Verdict => {
      if (timedOutReads > 0) {
        const e = new SettleTimeoutError(settings.settle.timeoutMs, timedOutReads);
        return { status: 'blocked', check: check.name, code: e.code, says: e.says, hint: e.hint, trace };
      }
      return { status: 'pass', check: check.name, trace };
    },
    fail: (reason: string, evidence: Evidence): Verdict => {
      const r = (check.reasons as Record<string, Reason | undefined>)[reason];
      if (!r) throw new Error(`Check "${check.name}" has no reason "${reason}" in its reasons table.`);
      return { status: 'fail', check: check.name, code: `${check.name}/${reason}`, ...r, evidence, trace };
    },
  };
  return {
    ctx,
    trace,
    async close() {
      await Promise.all(opened.map((c) => c.close().catch(() => undefined)));
    },
  };
}
