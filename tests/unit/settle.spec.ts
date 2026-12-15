// The settle loop and the rule that no green verdict rests on a read that ran out of time.
// Pure: fake pages and scripted state readers, no browser.
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { effectParity } from '../../src/checks/effect-parity.js';
import { resultHonesty } from '../../src/checks/result-honesty.js';
import type { CheckContext } from '../../src/core/check.js';
import { defineToolCase } from '../../src/core/check.js';
import { openSession } from '../../src/core/context.js';
import { resolveSettings } from '../../src/core/settings.js';
import { settle } from '../../src/core/settle.js';
import type { Verdict } from '../../src/core/types.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const noPage = null as unknown as Page;

test.describe('settle', () => {
  test('refuses a quiet window longer than the timeout instead of overrunning the budget', async () => {
    const t0 = Date.now();
    const out = await settle(noPage, async () => 0, { quietMs: 40, timeoutMs: 10 }).catch((e: Error) => e);
    expect(out).toBeInstanceOf(Error);
    expect((out as Error & { code?: string }).code).toBe('setup/settle-settings-invalid');
    expect(Date.now() - t0).toBeLessThan(40); // refused before any wait (the old loop took about 51 ms)
  });

  test('refuses settings that are not numbers of milliseconds', async () => {
    for (const bad of [{ quietMs: -1, timeoutMs: 100 }, { quietMs: Number.NaN, timeoutMs: 100 }, { quietMs: 10, timeoutMs: Infinity }]) {
      await expect(settle(noPage, async () => 0, bad), JSON.stringify(bad)).rejects.toMatchObject({ code: 'setup/settle-settings-invalid' });
    }
  });

  test('a page that never goes quiet stops inside the budget, as soon as the quiet window cannot fit', async () => {
    let n = 0;
    const t0 = Date.now();
    const out = await settle(noPage, async () => n++, { quietMs: 200, timeoutMs: 250 });
    const took = Date.now() - t0;
    expect(out.settled).toBe(false);
    // Once a change lands later than 50 ms in, 200 ms of quiet cannot fit before 250 ms, so the wait stops
    // then. The old loop polled on to the timeout and slept one more 50 ms poll past it.
    expect(took).toBeLessThan(200);
  });

  test('a quiet window that elapses during a slow read takes one more read, so a stale sample is never "settled"', async () => {
    // Each read samples at its start and takes 100 ms. The value changes at 370 ms. The old loop's third
    // read started at about 300 ms, ended at 400 ms, and counted 300 ms of quiet from the first read's end.
    const t0 = Date.now();
    const read = async () => {
      const v = Date.now() - t0 < 370 ? 'old' : 'new';
      await sleep(100);
      return v;
    };
    const out = await settle(noPage, read, { quietMs: 300, timeoutMs: 3000 });
    expect(out).toEqual({ state: 'new', settled: true });
  });

  test('settles on a quiet page within the quiet window plus one read', async () => {
    const t0 = Date.now();
    const out = await settle(noPage, async () => 'same', { quietMs: 60, timeoutMs: 1000 });
    expect(out).toEqual({ state: 'same', settled: true });
    expect(Date.now() - t0).toBeLessThan(200);
  });
});

// A fake page: its state is `value`; a page marked slow takes longer to read than the whole settle budget.
type FakePage = { value: number; slow: boolean };
const budget = { quietMs: 20, timeoutMs: 1500 };

function fakeCtx(): CheckContext {
  const theCase = defineToolCase({
    tool: { name: 'add' },
    ui: async () => {},
    state: async (p) => {
      const page = p as unknown as FakePage;
      if (page.slow) await sleep(budget.timeoutMs + 100);
      return { count: page.value };
    },
  });
  const startPage = { context: () => ({ browser: () => null }), url: () => 'https://example.test/' } as unknown as Page;
  const { ctx } = openSession(effectParity as never, theCase, startPage, resolveSettings({ settle: budget }));
  return {
    ...ctx,
    startFresh: async () => ({ value: 0, slow: false }) as unknown as Page,
    callTool: async (p) => {
      const page = p as unknown as FakePage;
      page.value = 1;
      page.slow = true; // the tool path's read after the call runs out of time
      return { result: { status: 'ok', text: 'Added.', content: [], raw: null }, tool: { name: 'add' } as never };
    },
    runUi: async (p) => {
      (p as unknown as FakePage).value = 1;
    },
  };
}

test.describe('no green verdict on a read that timed out', () => {
  test('effect parity: equal states, one of them read after the timeout, is blocked, not a pass', async () => {
    const ctx = fakeCtx();
    const v: Verdict = await effectParity.runCase(ctx, defineToolCase({ tool: { name: 'add' }, ui: async () => {} }) as never);
    expect(v).toMatchObject({ status: 'blocked', code: 'setup/settle-timeout' });
    expect(v.status === 'blocked' && v.hint).toContain('timeoutMs');
  });

  test('result honesty: both reads agree but the page never settled after the call (decide finds nothing): blocked, not a pass', async () => {
    const ctx = fakeCtx();
    const v: Verdict = await resultHonesty.runCase(ctx, defineToolCase({ tool: { name: 'add' } }) as never);
    expect(v).toMatchObject({ status: 'blocked', code: 'setup/settle-timeout' });
  });

  test('a failure stays a failure when a read timed out', async () => {
    const ctx = fakeCtx();
    await ctx.settle({ value: 0, slow: true } as unknown as Page);
    expect(ctx.fail('state-diverged' as never, {})).toMatchObject({ status: 'fail' });
  });

  test('a pass with every read settled is still a pass', async () => {
    const ctx = fakeCtx();
    await ctx.settle({ value: 0, slow: false } as unknown as Page);
    expect(ctx.pass()).toMatchObject({ status: 'pass' });
  });
});
