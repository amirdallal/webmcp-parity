// runCheck: the one way to run a check. The matchers use it, and so does the pattern runner.
import type { Page } from '@playwright/test';
import { WebMCPParityError } from '../surface/errors.js';
import { CaseError, isToolCase, type Check } from './check.js';
import { openSession } from './context.js';
import { resolveSettings, settingsOf } from './settings.js';
import { assertSettleOptions } from './settle.js';
import type { ParitySettings, ToolCase, Trace, Verdict } from './types.js';

const emptyTrace = (theCase: unknown): Trace => {
  const tool = isToolCase(theCase) ? theCase.tool : { name: '?', input: {} };
  return { toolName: tool?.name, toolInput: tool?.input ?? {}, toolsListed: [], toolCalled: false, uiRan: false };
};

function blocked(check: Check<string, unknown>, code: string, message: string, trace: Trace): Verdict {
  const [says = message, ...rest] = message.split('\n');
  const hint = rest.join('\n').replace(/^Next step:\s*/, '');
  return { status: 'blocked', check: check.name, code, says, hint, trace };
}

/**
 * Runs one check on one case, starting both paths fresh from `page`'s current URL (or the case's
 * `start`). Returns a Verdict; throws only for a bug in a check or in webmcp-parity itself.
 */
export async function runCheck(
  check: Check<string, any>,
  theCase: ToolCase,
  page: Page,
  options?: ParitySettings,
): Promise<Verdict> {
  if (!isToolCase(theCase)) {
    return blocked(
      check,
      'setup/case-incomplete',
      'The case was not made with defineToolCase.\nNext step: wrap it: defineToolCase({ tool: { name, input }, ... }).',
      emptyTrace(theCase),
    );
  }
  let parsed: unknown;
  try {
    parsed = check.parseCase(theCase);
  } catch (err) {
    if (err instanceof CaseError) {
      const next = err.hint ?? 'add that field to the case.';
      return blocked(check, 'setup/case-incomplete', `${err.message}\nNext step: ${next}`, emptyTrace(theCase));
    }
    throw err;
  }
  const settings = resolveSettings(settingsOf(page.context()), options);
  try {
    assertSettleOptions(settings.settle);
  } catch (err) {
    if (err instanceof WebMCPParityError) return blocked(check, err.code, err.message, emptyTrace(theCase));
    throw err;
  }
  const session = openSession(check, theCase, page, settings);
  try {
    return await check.runCase(session.ctx, parsed);
  } catch (err) {
    if (err instanceof WebMCPParityError) return { status: 'blocked', check: check.name, code: err.code, says: err.says, hint: err.hint, trace: session.trace };
    throw err;
  } finally {
    await session.close();
  }
}
