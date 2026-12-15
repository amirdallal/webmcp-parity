// The extension API: defineCheck, defineToolCase, and the rules every check follows.
import type { Page } from '@playwright/test';
import type { ToolInfo } from '../surface/adapter.js';
import type { Evidence, Reason, ResolvedSettings, StateReader, ToolCase, ToolCaseInput, ToolResult, Verdict } from './types.js';

/** The extension API version this release supports. A check written for another version is refused. */
export const SUPPORTED_API_VERSIONS = [1] as const;

/** What a check's `runCase` gets to work with. Every path it opens starts from a fresh browser context. */
export interface CheckContext<R extends string = string> {
  readonly settings: ResolvedSettings;
  /**
   * Opens a new browser context, runs the reset and prepare hooks, and brings a page to the case's start.
   * `reset: false` skips the reset hook: only for a second page opened right after another `startFresh`,
   * before either page acts, so both share one reset (effect parity's control page does this).
   */
  startFresh(options?: { reset?: boolean }): Promise<Page>;
  /** Calls the case's tool on `page`. A throw, error result or navigation is a result, not an exception. */
  callTool(page: Page): Promise<{ result: ToolResult; tool: ToolInfo }>;
  /**
   * Lists every tool on `page`, in every frame, once the listing has settled: unchanged for the settle
   * quiet window, and holding every name in `expectNames` (or the settle timeout passed).
   */
  listTools(page: Page, options?: { expectNames?: readonly string[] }): Promise<ToolInfo[]>;
  /** Runs the case's UI path on `page`. */
  runUi(page: Page): Promise<void>;
  /** Reads the state now, normalised. Uses the case's reader, else the default one. */
  readState(page: Page): Promise<unknown>;
  /**
   * Waits until the state stops changing (see the settle model), and returns it normalised. A read with
   * `settled: false` (the timeout ran out) is remembered: after one, {@link pass} cannot pass.
   */
  settle(page: Page): Promise<{ state: unknown; settled: boolean }>;
  /** The pass verdict, or `blocked` with `setup/settle-timeout` when any settle in this run timed out. */
  pass(): Verdict;
  fail(reason: R, evidence: Evidence): Verdict;
}

export type CheckDefinition<R extends string, C> = {
  /** kebab-case and permanent: it prefixes every reason code. */
  name: string;
  /** The extension API version this check was written for. */
  apiVersion: number;
  /** Every way this check can fail. Codes are `<name>/<reason>` and are part of the public API. */
  reasons: Record<R, Reason>;
  /** Takes what this check needs from a case. Throw a {@link CaseError} naming the missing field. */
  parseCase: (theCase: ToolCase) => C;
  /** The one entry point. Returns a Verdict; never throws for a page problem. */
  runCase: (ctx: CheckContext<R>, theCase: C) => Promise<Verdict>;
};

export type Check<R extends string = string, C = unknown> = Readonly<CheckDefinition<R, C>> & {
  readonly kind: 'webmcp-parity/check';
};

/**
 * A case lacks a field the check needs. Reported as a `blocked` verdict, `setup/case-incomplete`.
 * `hint` is the next step; without one the report says "add that field to the case."
 */
export class CaseError extends Error {
  override name = 'CaseError';
  /** The next step, when "add that field to the case" would be wrong (a bad saved snapshot, say). */
  readonly hint?: string;
  constructor(message: string, options?: ErrorOptions & { hint?: string }) {
    super(message, options);
    if (options?.hint !== undefined) this.hint = options.hint;
  }
}

const KEBAB = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/** Defines a check. Built-in checks use this same function. */
export function defineCheck<R extends string, C>(def: CheckDefinition<R, C>): Check<R, C> {
  if (!(SUPPORTED_API_VERSIONS as readonly number[]).includes(def.apiVersion)) {
    throw new Error(
      [
        `Check "${def.name}" was written for extension API version ${def.apiVersion}, but this release of webmcp-parity supports version ${SUPPORTED_API_VERSIONS.join(', ')}.`,
        'Next step: upgrade the check (see the Breaking section of the changelog for the migration line), or use a webmcp-parity release that supports its version.',
      ].join('\n'),
    );
  }
  if (!KEBAB.test(def.name)) throw new Error(`Check name "${def.name}" must be kebab-case, like "effect-parity".`);
  if (def.name === 'setup') throw new Error('The check name "setup" is reserved for the codes of checks that could not run.');
  for (const reason of Object.keys(def.reasons)) {
    if (!KEBAB.test(reason)) throw new Error(`Reason "${reason}" of check "${def.name}" must be kebab-case.`);
  }
  return Object.freeze({ ...def, kind: 'webmcp-parity/check' as const });
}

/** Builds a case. One case can be handed to several checks; each takes the fields it needs. */
export function defineToolCase(input: ToolCaseInput): ToolCase {
  if (!input || typeof input.tool?.name !== 'string' || input.tool.name === '') {
    throw new CaseError('defineToolCase needs `tool: { name, input }`, the WebMCP tool to call.');
  }
  return { ...input, kind: 'webmcp-parity/case', version: 1 };
}

/** True when `value` came from {@link defineToolCase}. */
export const isToolCase = (value: unknown): value is ToolCase =>
  typeof value === 'object' && value !== null && (value as ToolCase).kind === 'webmcp-parity/case';

