// The expect matchers. Each runs a check through runCheck and turns the Verdict into a message.
import { expect as base, type ExpectMatcherState, type Page } from '@playwright/test';
import { effectParity } from '../checks/effect-parity.js';
import { resultHonesty } from '../checks/result-honesty.js';
import type { Check } from '../core/check.js';
import { matchToolContracts, type ToolContractOptions } from './contract-snapshot.js';
import { formatVerdict } from '../core/format.js';
import { runCheck } from '../core/run.js';
import { safeText } from '../core/text.js';
import type { ParitySettings, ToolCase } from '../core/types.js';

async function assertCheck(
  this: { isNot: boolean },
  name: string,
  page: Page,
  check: Check<string, any>,
  theCase: ToolCase,
  options?: ParitySettings,
) {
  const verdict = await runCheck(check, theCase, page, options);
  if (verdict.status === 'blocked') {
    // A blocked check never passes, with or without .not: nothing was judged.
    return { pass: this.isNot, name, message: () => formatVerdict(verdict) };
  }
  const pass = verdict.status === 'pass';
  return {
    pass,
    name,
    message: () =>
      pass
        ? `Expected the ${verdict.check} check to fail, but it passed${verdict.trace.toolName ? ` (tool ${safeText(verdict.trace.toolName)})` : ''}.`
        : formatVerdict(verdict),
  };
}

/** The matchers on their own, for `expect.extend(matchers)` or `mergeExpects`. */
export const matchers = {
  /** Effect parity: the tool path and the UI path, each from a fresh start, end in the same state. */
  async toHaveToolParity(this: ExpectMatcherState, page: Page, theCase: ToolCase, options?: ParitySettings) {
    return assertCheck.call(this, 'toHaveToolParity', page, effectParity, theCase, options);
  },
  /** Result honesty: the tool's result matches what the page then shows. */
  async toHaveHonestToolResult(this: ExpectMatcherState, page: Page, theCase: ToolCase, options?: ParitySettings) {
    return assertCheck.call(this, 'toHaveHonestToolResult', page, resultHonesty, theCase, options);
  },
  /**
   * Contract snapshots: every tool's name, description, input schema and annotations match the saved
   * snapshot. A change fails until `npx playwright test --update-snapshots` saves it on purpose.
   */
  async toMatchToolContracts(this: ExpectMatcherState, page: Page, options?: ToolContractOptions) {
    return matchToolContracts.call(this, page, options);
  },
  /** Runs any check, built in or your own, made with defineCheck. */
  async toPassToolCheck(this: ExpectMatcherState, page: Page, check: Check<string, any>, theCase: ToolCase, options?: ParitySettings) {
    return assertCheck.call(this, 'toPassToolCheck', page, check, theCase, options);
  },
};

export const expect = base.extend(matchers);
