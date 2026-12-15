// Effect parity: calling the tool and using the page, each from a fresh start, end in the same state.
import { CaseError, defineCheck } from '../core/check.js';
import { describeDiff, sameState } from '../core/diff.js';
import type { Page } from '@playwright/test';
import type { Settled } from '../core/settle.js';
import type { ToolCase } from '../core/types.js';
import { WebMCPParityError } from '../surface/errors.js';

type ParityCase = ToolCase & { ui: NonNullable<ToolCase['ui']> };

/**
 * How long a page has been alive, in ms: the page's own clock (which starts at navigation, before the
 * page's timers do), or the time since `startFresh` returned, whichever is larger. The page clock
 * restarts when the page navigates, and the test-side clock misses load time; the larger is closer.
 */
function ager(page: Page): () => Promise<number> {
  const opened = performance.now();
  return async () => {
    const own = await Promise.resolve()
      .then(() => page.evaluate(() => performance.now()))
      .catch(() => 0);
    return Math.max(own, performance.now() - opened);
  };
}

export const effectParity = defineCheck({
  name: 'effect-parity',
  apiVersion: 1,
  reasons: {
    'state-diverged': {
      severity: 'high',
      says: 'The tool path and the UI path ended in different states, so an agent and a person get different outcomes.',
      hint: [
        'Make the tool and the UI call the same function, so both apply the same rules.',
        'If the difference comes from state outside the browser (a server cart, a database), add a reset hook:',
        'test.use({ webmcpParity: { reset } }), so both paths start equal.',
      ].join('\n'),
    },
  },
  parseCase(theCase): ParityCase {
    if (!theCase.tool) throw new CaseError('Effect parity needs `tool: { name, input }`, the WebMCP tool to call.');
    if (!theCase.ui) {
      throw new CaseError('Effect parity needs `ui`: the steps a person takes for the same action, e.g. ui: (page) => page.getByRole(...).click().');
    }
    return theCase as ParityCase;
  },
  async runCase(ctx, theCase) {
    const wantsChange = theCase.expectsChange !== false;
    const toolPage = await ctx.startFresh();
    const toolAge = ager(toolPage);
    // A control page from the same reset that nobody acts on. A change the page makes by itself (a
    // startup timer, a late fetch) lands in it too, so that change cannot pass for the action's effect.
    const control = wantsChange ? await ctx.startFresh({ reset: false }) : undefined;
    const controlAge = control && ager(control);
    const before = await ctx.settle(toolPage);
    await ctx.callTool(toolPage);
    const afterTool = await ctx.settle(toolPage);
    let idle: Settled | undefined;
    if (control && controlAge) {
      // Read the control once it is at least as old as the tool page was after its last read, and before
      // the UI path resets anything, so it had the same time to change by itself.
      const target = await toolAge();
      for (let wait = target - (await controlAge()); wait > 0; wait = target - (await controlAge())) {
        await new Promise((r) => setTimeout(r, Math.min(wait, 250)));
      }
      idle = await ctx.settle(control);
    }

    const uiPage = await ctx.startFresh();
    await ctx.settle(uiPage); // the UI acts on a settled page, as the tool did
    await ctx.runUi(uiPage);
    const afterUi = await ctx.settle(uiPage);

    if (sameState(afterTool.state, afterUi.state)) {
      // Two untouched pages are equal too, and so are two pages that only changed by themselves.
      // Without this, a case whose paths never ran would be green.
      if (wantsChange && (sameState(before.state, afterTool.state) || (idle && sameState(idle.state, afterTool.state)))) {
        throw new WebMCPParityError(
          'setup/no-effect-observed',
          'Neither the tool nor the UI path changed what the check reads, so agreeing proves nothing.',
          'make sure `state` reads what the action changes (or use the default reader), that `ui` really performs the action, and that the page updates within the settle window. A page opened the same way and left alone ended in the same state, so a change the page makes by itself does not count. A page that shows server changes live (polling, sockets) shows the tool\'s change in that page too: give the case a `state` reader that leaves that live view out. If the action is meant to change nothing, set expectsChange: false.',
        );
      }
      return ctx.pass();
    }
    const unsettled = [afterTool, afterUi].some((s) => !s.settled);
    return ctx.fail('state-diverged', {
      expected: afterUi.state,
      actual: afterTool.state,
      lines: [
        `state read by: ${theCase.state?.readerName ?? (theCase.state ? 'your state function' : 'the default reader (accessibility snapshot)')}`,
        'differences:',
        ...describeDiff(afterTool.state, afterUi.state, 'tool path', 'UI path').map((l) => `  ${l}`),
        ...(unsettled ? ['note: the page was still changing when the check stopped waiting (settle timeout).'] : []),
      ],
    });
  },
});
