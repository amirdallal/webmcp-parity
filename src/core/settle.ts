// The settle model: when is the page done reacting?
//
// A page has settled when its state, as the check's state reader sees it (after normalising), stays
// the same for `quietMs` in a row. The reader is polled every 50 ms, for at most `timeoutMs`.
// Reading the state that the check compares (not network or animation frames) means the wait ends
// exactly when the thing being compared stops changing. An update that starts more than `quietMs`
// after the last change is not waited for; raise `quietMs` for pages that are that slow.
//
// The quiet window counts from the end of the read that saw the last change, and only a read that
// STARTS after the window has passed can confirm it: a slow read that began inside the window may
// hold a sample older than the window, so it is followed by one more read. Every sleep stops at the
// deadline, no read starts after it, and a read that ends after it confirms nothing.
import type { Page } from '@playwright/test';
import { WebMCPParityError } from '../surface/errors.js';
import { stableJson } from './diff.js';

export const POLL_MS = 50;

export type Settled = { state: unknown; settled: boolean };
export type SettleOptions = { quietMs: number; timeoutMs: number };

const isMs = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** Throws `setup/settle-settings-invalid` for settle settings no page could ever meet. */
export function assertSettleOptions(opts: SettleOptions): void {
  if (!isMs(opts.quietMs) || !isMs(opts.timeoutMs) || opts.quietMs >= opts.timeoutMs) {
    throw new WebMCPParityError(
      'setup/settle-settings-invalid',
      `The settle settings can never be met (quietMs ${String(opts.quietMs)}, timeoutMs ${String(opts.timeoutMs)}): both must be finite milliseconds, 0 or more, and the quiet window must be shorter than the timeout.`,
      'set settle: { quietMs, timeoutMs } with quietMs below timeoutMs, e.g. { quietMs: 300, timeoutMs: 3000 }.',
    );
  }
}

const now = () => performance.now();

export async function settle(page: Page, read: (page: Page) => Promise<unknown>, opts: SettleOptions): Promise<Settled> {
  assertSettleOptions(opts);
  const deadline = now() + opts.timeoutMs;
  let last = await read(page);
  let lastJson = stableJson(last);
  let quietSince = now();
  for (;;) {
    const confirmAt = quietSince + opts.quietMs;
    const t = now();
    // The window can no longer fit before the deadline: stop now rather than read in vain.
    if (t >= deadline || confirmAt > deadline) return { state: last, settled: false };
    const wait = Math.min(POLL_MS, Math.max(0, confirmAt - t), deadline - t);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    const readStart = now();
    if (readStart > deadline) return { state: last, settled: false };
    const next = await read(page);
    const readEnd = now();
    const nextJson = stableJson(next);
    if (nextJson !== lastJson) {
      last = next;
      lastJson = nextJson;
      quietSince = readEnd;
    } else if (readStart >= confirmAt) {
      return { state: last, settled: readEnd <= deadline };
    }
  }
}
