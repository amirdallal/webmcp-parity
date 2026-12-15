// Every `setup/...` code in one table. A setup code means "the check could not run, so nothing was judged";
// the codes are raised in errors.ts, context.ts, run.ts and the checks, each with words for its situation.
// This table gives each one shared meaning, for the cheat sheet in docs/guides/which-check.md. A unit test
// (tests/unit/setup-codes.spec.ts) fails when a code is raised in src/ but missing here, or the other way.

/** What a setup code means, and which check raises it (`undefined`: any check, or the runner). */
export type SetupCodeInfo = { readonly says: string; readonly check?: string };

export const setupCodes = {
  'setup/webmcp-off': {
    says: 'WebMCP is switched off in this browser, or the browser has none (WebKit), so the page cannot register tools.',
  },
  'setup/no-page': {
    says: 'No page was open when the check started (a blank page), so there were no tools to check.',
  },
  'setup/insecure-page': {
    says: 'The page is not a secure page (https, or http://localhost / 127.0.0.1), and WebMCP works only on secure pages.',
  },
  'setup/no-fresh-context': {
    says: 'The page belongs to a persistent browser context, so the check cannot open a fresh context for each path.',
  },
  'setup/case-incomplete': {
    says: 'The case lacks a field the check needs, or was not built with its define function.',
  },
  'setup/tool-not-registered': {
    says: 'The page never registered the tool the case names, in any frame, within the wait.',
  },
  'setup/tool-ambiguous': {
    says: 'More than one frame registers a tool with the name the case gives, so the check cannot tell which one to call.',
  },
  'setup/tool-timeout': {
    says: 'The tool did not answer in time. A `<form toolname>` without `toolautosubmit` and `respondWith` never answers.',
  },
  'setup/no-effect-observed': {
    check: 'effect-parity',
    says: 'Neither the tool path nor the UI path changed what the check reads, so the two agreeing proves nothing.',
  },
  'setup/page-never-settles': {
    check: 'result-honesty',
    says: 'The page kept changing before the tool was called, so a before/after comparison means nothing.',
  },
  'setup/settle-timeout': {
    says: 'The page was still changing when the settle wait ran out, and a pass cannot rest on a state read before the page went quiet.',
  },
  'setup/settle-settings-invalid': {
    says: 'The settle settings can never be met: quietMs and timeoutMs must be 0 or more, and quietMs below timeoutMs.',
  },
  'setup/no-tools': {
    check: 'contract',
    says: 'The page registers no WebMCP tools, so there is no contract to save.',
  },
} as const satisfies Record<`setup/${string}`, SetupCodeInfo>;

/** One of the codes a `blocked` verdict can carry. */
export type SetupCode = keyof typeof setupCodes;
