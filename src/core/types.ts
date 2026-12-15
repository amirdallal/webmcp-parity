// Public types shared by the test API and the extension API.
import type { BrowserContext, Page } from '@playwright/test';
import type { ToolResult } from '../surface/result.js';

export type { ToolResult };

/** Reads the state a check compares. Returns plain JSON. Use {@link defineStateReader} to give it a name. */
export type StateReader = ((page: Page) => Promise<unknown>) & { readerName?: string };

/** Rewrites a state value so that ids, times and other noise compare equal. */
export type Normaliser = { name: string; apply: (value: unknown) => unknown };

/** One case: a tool call plus whatever the checks need to judge it. Build it with `defineToolCase`. */
export type ToolCase = {
  /** Brand and version, set by `defineToolCase`. */
  readonly kind: 'webmcp-parity/case';
  readonly version: 1;
  /** The tool path: call this tool with this input. `defineToolCase` requires it; a contract case has none. */
  tool?: { name: string; input?: Record<string, unknown> };
  /** The UI path: do with the page what a person would do. Effect parity needs it. */
  ui?: (page: Page) => Promise<void>;
  /** What to compare. Default: what a person sees (the accessibility snapshot of `<body>`). */
  state?: StateReader;
  /**
   * Result honesty: the values the tool's result claims, keyed like `state`'s output.
   * Example: `(r) => ({ count: r.text.match(/(\d+) items/)?.[1] })`.
   */
  claims?: (result: ToolResult) => Record<string, unknown>;
  /** Result honesty: does a successful call change the page? Default: yes, unless the tool says it is read-only. */
  expectsChange?: boolean;
  /** Where both paths start. A URL, or a function that brings a fresh page there. Default: the page's current URL. */
  start?: string | ((page: Page) => Promise<void>);
  /** Fields for custom checks, keyed by check name. */
  with?: Record<string, unknown>;
};

/** The input to `defineToolCase`. */
export type ToolCaseInput = Omit<ToolCase, 'kind' | 'version' | 'tool'> & { tool: NonNullable<ToolCase['tool']> };

export type Severity = 'low' | 'medium' | 'high';

/** One way a check can fail. The code is stable; the words may improve between releases. */
export type Reason = { severity: Severity; says: string; hint: string };

/** What a check observed, for the report. `lines` are shown as they are, indented. */
export type Evidence = { expected?: unknown; actual?: unknown; lines?: string[] };

/** What the check saw happen, so a runner can tell "red for the right reason" from "never ran". */
export type Trace = {
  /** The case's tool. Absent for checks that call no tool (contract snapshots). */
  toolName?: string;
  toolInput: Record<string, unknown>;
  toolsListed: string[];
  toolCalled: boolean;
  uiRan: boolean;
  result?: ToolResult;
};

/**
 * A check's answer.
 * - `pass`: the tool and the page agree.
 * - `fail`: they disagree; `code` says how.
 * - `blocked`: the check could not run (WebMCP off, tool missing, case incomplete); nothing was judged.
 */
export type Verdict =
  | { status: 'pass'; check: string; trace: Trace }
  | ({ status: 'fail'; check: string; code: string; evidence: Evidence; trace: Trace } & Reason)
  | { status: 'blocked'; check: string; code: string; says: string; hint: string; trace: Trace };

/** Options that tune how checks run. Set them with `test.use({ webmcpParity: {...} })` or per call. */
export type ParitySettings = {
  /** Runs before each fresh path starts: reset anything outside the browser (a test database, a mock server). */
  reset?: () => Promise<void>;
  /** Runs on each fresh browser context before its page opens: add routes, cookies, init scripts. */
  prepareContext?: (context: BrowserContext) => Promise<void>;
  /** Longest a tool call may take, in ms. Default 10000. */
  toolTimeoutMs?: number;
  /** When the page counts as settled: the state is unchanged for `quietMs` (default 300), at most `timeoutMs` (default 3000). */
  settle?: { quietMs?: number; timeoutMs?: number };
  /** Extra normalisers, run after the default one. */
  normalisers?: Normaliser[];
};

export type ResolvedSettings = Required<Pick<ParitySettings, 'toolTimeoutMs' | 'normalisers'>> &
  Pick<ParitySettings, 'reset' | 'prepareContext'> & { settle: { quietMs: number; timeoutMs: number } };
