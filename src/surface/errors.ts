// Errors that mean "the check could not run". Each carries a stable `code`, what happened (`says`)
// and the next step (`hint`), written for a reader who has never used WebMCP. The runner turns them
// into a `blocked` verdict. A check failing is a Verdict, never one of these.
import { safeText } from '../core/text.js';

/** Base class: "the check could not run", as opposed to "the check ran and failed". */
export class WebMCPParityError extends Error {
  override name = 'WebMCPParityError';
  constructor(
    /** Stable setup code, reported in a `blocked` verdict, e.g. `setup/tool-not-registered`. */
    readonly code: string,
    /** What happened. */
    readonly says: string,
    /** The next step. */
    readonly hint: string,
  ) {
    super(`${says}\nNext step: ${hint}`);
  }
}

const CHROMIUM_FIX = "launch Chromium with args: ['--enable-features=WebMCP']";
const FIREFOX_FIX =
  "launch Firefox with firefoxUserPrefs: { 'dom.modelcontext.enabled': true, 'dom.modelcontext.testing.enabled': true }";

/** WebMCP is not switched on in this browser, or the browser has none, or the page cannot use it. */
export class WebMCPUnavailableError extends WebMCPParityError {
  override name = 'WebMCPUnavailableError';
  constructor(browserName: string, rawDetail?: string, why: 'off' | 'no-page' | 'insecure' = 'off') {
    // The browser's words can quote the page (a URL, or a page's own throw in Firefox): escape them.
    const detail = rawDetail === undefined ? undefined : safeText(rawDetail);
    if (browserName === 'webkit') {
      super('setup/webmcp-off', 'WebKit (Safari) does not implement WebMCP yet, so there are no tools to check.', 'run this test in the chromium or firefox project.');
      return;
    }
    if (why === 'no-page') {
      super('setup/no-page', `The page is ${detail ?? 'blank'}, so there are no tools to check.`, 'call page.goto(...) on your page before the check; both paths start from that URL.');
      return;
    }
    if (why === 'insecure') {
      super(
        'setup/insecure-page',
        `WebMCP works only on secure pages (https, or http://localhost / 127.0.0.1). This page is ${detail}.`,
        'serve the page over https, or from localhost / 127.0.0.1.',
      );
      return;
    }
    const fix = browserName === 'firefox' ? FIREFOX_FIX : CHROMIUM_FIX;
    super(
      'setup/webmcp-off',
      `WebMCP is switched off in this ${browserName} browser, so the page cannot register tools.${detail ? ` (The browser said: ${detail})` : ''}`,
      `import { test, expect } from 'webmcp-parity' instead of '@playwright/test'; its test switches WebMCP on for you. If you launch the browser yourself, ${fix}.`,
    );
  }
}

/** The page never registered the tool the case names. */
export class ToolNotFoundError extends WebMCPParityError {
  override name = 'ToolNotFoundError';
  constructor(toolName: string, available: string[], waitedMs: number) {
    // The listed names come from the page: escaped, so they cannot inject control characters or lines.
    const list = available.length ? available.map((n) => `\`${safeText(n)}\``).join(', ') : 'none';
    super(
      'setup/tool-not-registered',
      `The page has no WebMCP tool named \`${safeText(toolName)}\` (waited ${waitedMs} ms, searched every frame). Tools the page registered: ${list}.`,
      [
        available.length
          ? 'fix the tool name in your case, or check that the page registers it before the check calls it.'
          : 'check that the page calls registerTool (or has a <form toolname>) on load, and that no script error stops it.',
        'Each path runs in a new browser context opened at your page URL, with its cookies and storage; routes and clicks from your test are not carried over. Use prepareContext or the case\'s start for those.',
      ].join('\n'),
    );
  }
}

/** The tool did not answer in time. */
export class ToolTimeoutError extends WebMCPParityError {
  override name = 'ToolTimeoutError';
  constructor(toolName: string, timeoutMs: number, declarative: boolean) {
    super(
      'setup/tool-timeout',
      `The WebMCP tool \`${safeText(toolName)}\` did not answer within ${timeoutMs} ms.${declarative ? ' It is a <form toolname>.' : ''}`,
      declarative
        ? 'give the form the toolautosubmit attribute and call event.respondWith(...) in its submit handler; without both, a form tool never answers.'
        : "make sure the tool's execute() resolves, or raise toolTimeoutMs in test.use({ webmcpParity: { toolTimeoutMs } }).",
    );
  }
}
