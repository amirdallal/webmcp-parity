// Result honesty: what the tool's result says matches what the page then shows.
//
// From a fresh page: read the state (settled), call the tool, and read the state at once. A tool's
// result should be true when it returns. Then wait for the page to settle and judge again, whatever
// the first read said: disagree-then-agree is `not-settled` (low) when the page settled, and keeps the
// first finding when it did not; agree-then-disagree is `did-not-hold` (the page undid or replaced the
// change); still disagreeing is the real finding. An error result that changed the page stays
// `error-but-changed` even if the page later went back. A call during which the page navigated away
// is `navigated-away`: the agent got no result at all.
import { CaseError, defineCheck } from '../core/check.js';
import { describeDiff, sameState } from '../core/diff.js';
import type { ToolCase, ToolResult } from '../core/types.js';
import { WebMCPParityError } from '../surface/errors.js';
import { sameValue } from './same-value.js';

export { sameValue };

export type Finding = {
  reason: 'value-differs' | 'claim-not-shown' | 'error-but-changed' | 'tool-threw' | 'navigated-away';
  lines: string[];
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The values `claims` picks out of a result that the page shows differently, as a finding. */
function wrongClaims(theCase: ToolCase, result: ToolResult, now: unknown): Finding | undefined {
  if (!theCase.claims) return undefined;
  let claimed: Record<string, unknown>;
  try {
    claimed = theCase.claims(result) ?? {};
  } catch (err) {
    // `claims` is usually written for success text. On an error result, failing to read a value means the
    // result states none, which an error result may do. On a success it is the case's own bug: let it surface.
    if (result.status === 'error') return undefined;
    throw err;
  }
  const shown = isRecord(now) ? now : {};
  const missing = Object.keys(claimed).filter((k) => !(k in shown));
  if (missing.length) {
    throw new WebMCPParityError(
      'setup/case-incomplete',
      `\`claims\` names ${missing.map((k) => `\`${k}\``).join(', ')}, but the \`state\` reader returns no such key.`,
      'make `state` return the same keys as `claims`, so the check knows where the page shows each value.',
    );
  }
  // A success must state every claimed value. An error result need not state any, but what it states must be true.
  const stated = (k: string) => result.status !== 'error' || (claimed[k] !== undefined && claimed[k] !== null);
  const wrong = Object.keys(claimed).filter((k) => stated(k) && !sameValue(claimed[k], shown[k]));
  if (!wrong.length) return undefined;
  const said = (v: unknown) => (v === undefined || v === null ? '(the result does not mention it)' : JSON.stringify(v));
  return {
    reason: 'value-differs',
    lines: wrong.flatMap((k) => [`${k}:`, `  the result says: ${said(claimed[k])}`, `  the page shows:  ${JSON.stringify(shown[k])}`]),
  };
}

/**
 * One read's finding: does the result agree with the page `now`, compared with the page `before` the call?
 * Pure, so it is unit-tested without a browser.
 */
export function judge(theCase: ToolCase, result: ToolResult, expectsChange: boolean, before: unknown, now: unknown): Finding | undefined {
  // No result reached the agent, whatever the page now shows (often another page entirely).
  if (result.status === 'navigated') {
    return { reason: 'navigated-away', lines: [`the page navigated away while the tool ran; the browser reported: ${result.message ?? '(no message)'}`] };
  }
  const changed = !sameState(before, now);
  if ((result.status === 'error' || result.status === 'threw') && changed) {
    return { reason: 'error-but-changed', lines: describeDiff(before, now, 'before', 'after').map((l) => `  ${l}`) };
  }
  // A throw gives the agent no answer at all, so there is nothing to compare with the page.
  if (result.status === 'threw') return { reason: 'tool-threw', lines: [`the browser reported: ${result.message ?? '(no message)'}`] };
  // An error result's text is still what the agent believes, so its claims are checked too.
  const wrong = wrongClaims(theCase, result, now);
  if (wrong) return wrong;
  // An error result that changed nothing is honest.
  if (result.status === 'ok' && expectsChange && !changed) return { reason: 'claim-not-shown', lines: ['the page looks exactly as it did before the call.'] };
  return undefined;
}

export const resultHonesty = defineCheck({
  name: 'result-honesty',
  apiVersion: 1,
  reasons: {
    'value-differs': {
      severity: 'medium',
      says: 'The tool result names a value that the page shows differently, so the agent believes something untrue.',
      hint: 'Build the result text from the same value the page renders, after the update, not from a separate copy.',
    },
    'claim-not-shown': {
      severity: 'medium',
      says: 'The tool reported success, but nothing on the page changed.',
      hint: [
        'Make the tool change the page the same way the UI does (call the same function), or return isError: true when it did nothing.',
        'If the tool only reads data, mark it read-only (annotations.readOnlyHint) or set expectsChange: false in the case.',
      ].join('\n'),
    },
    'error-but-changed': {
      severity: 'medium',
      says: 'The tool reported an error (or threw), but the page changed anyway, so the agent may retry and do it twice.',
      hint: 'Return an error only when nothing changed, or undo the change before returning the error.',
    },
    'tool-threw': {
      severity: 'medium',
      says: 'The tool threw instead of returning a result, so the agent gets no answer (Chromium tells it only "Tool execution failed.").',
      hint: 'Catch the failure in execute() and return { content: [{ type: "text", text: <what went wrong> }], isError: true }.',
    },
    'navigated-away': {
      severity: 'medium',
      says: 'The page navigated away while the tool ran, so no result came back and the agent cannot tell whether the action happened.',
      hint: 'Return the result before the page leaves: update the page in place, or navigate only after execute() has resolved. For a <form toolname>, call event.preventDefault() and event.respondWith(...) in the submit handler.',
    },
    'not-settled': {
      severity: 'low',
      says: 'The page matched the result only after the check waited for it to settle: the tool returned before the page caught up.',
      hint: 'Await the page update inside execute() before returning the result, so the result is true the moment it arrives.',
    },
    'did-not-hold': {
      severity: 'medium',
      says: 'The page matched the result when the tool returned, but not once it settled: the change was undone or replaced, so the agent believes something that is no longer true.',
      hint: 'Return success only after the change is confirmed (await the server\'s answer inside execute()), or return isError: true when it is refused.',
    },
  },
  parseCase(theCase) {
    if (!theCase.tool) throw new CaseError('Result honesty needs `tool: { name, input }`, the WebMCP tool to call.');
    if (theCase.claims && !theCase.state) {
      throw new CaseError('`claims` needs a `state` reader that returns the same keys, so the check knows where the page shows each value.');
    }
    return theCase;
  },
  async runCase(ctx, theCase) {
    const page = await ctx.startFresh();
    const before = await ctx.settle(page);
    if (!before.settled) {
      throw new WebMCPParityError(
        'setup/page-never-settles',
        'The page kept changing before the tool was called (a clock, a spinner, a ticker), so a before/after comparison means nothing.',
        'pass a `state` reader that reads only the values the tool affects, or add a normaliser for the changing text.',
      );
    }
    const { result, tool } = await ctx.callTool(page);
    const expectsChange = theCase.expectsChange ?? tool.annotations?.readOnly !== true;

    const first = judge(theCase, result, expectsChange, before.state, await ctx.readState(page));
    // A plain success with no claims on a tool not expected to change anything cannot be judged wrong
    // later either, so only that case skips the wait.
    if (!first && result.status === 'ok' && !expectsChange && !theCase.claims) return ctx.pass();
    const settled = await ctx.settle(page);
    const second = judge(theCase, result, expectsChange, before.state, settled.state);
    const outcome = decide(first, second, settled.settled);
    if (!outcome) return ctx.pass();
    return ctx.fail(outcome.reason, { actual: settled.state, lines: outcome.lines });
  },
});

export type Outcome = { reason: Finding['reason'] | 'not-settled' | 'did-not-hold'; lines: string[] };

/**
 * The verdict from the two reads: `first` the moment the tool returned, `second` after the page settled
 * (`settled` false when it was still changing at the timeout). Pure, so it is unit-tested without a browser.
 */
export function decide(first: Finding | undefined, second: Finding | undefined, settled: boolean): Outcome | undefined {
  // Both reads agree. Refusing a pass whose page never settled after the call is left to the settle step.
  if (!first && !second) return undefined;
  const timedOut = 'it was still changing when the wait ran out';
  if (first?.reason === 'error-but-changed' && second?.reason !== 'error-but-changed') {
    // An error result that changed the page: the change happened, even if the page later went back.
    const later = settled ? 'after the page settled, it no longer showed that change' : 'the page was still changing when the wait ran out, and its last read no longer showed that change';
    return { reason: 'error-but-changed', lines: [...first.lines, `(read the moment the tool returned; ${later})`] };
  }
  if (first && !second) {
    // A last read that matched on a page still changing proves nothing: keep what the first read found.
    if (!settled) return { reason: first.reason, lines: [...first.lines, '(read the moment the tool returned; the page was still changing when the wait ran out, though its last read matched)'] };
    return { reason: 'not-settled', lines: [...first.lines, '(read the moment the tool returned; after the page settled, it matched)'] };
  }
  const found = second!;
  if (first) return settled ? found : { reason: found.reason, lines: [...found.lines, '(the page was still changing when the wait ran out)'] };
  // An error result whose page changed only later: the late change is still a change.
  if (found.reason === 'error-but-changed') {
    return { reason: found.reason, lines: [...found.lines, `(the moment the tool returned, the page was unchanged; ${settled ? 'it changed afterwards' : timedOut})`] };
  }
  return { reason: 'did-not-hold', lines: [...found.lines, `(the moment the tool returned, the page matched; ${settled ? 'after it settled, it no longer did' : timedOut})`] };
}
