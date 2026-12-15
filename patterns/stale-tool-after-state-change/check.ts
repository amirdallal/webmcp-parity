// The case for pattern stale-tool-after-state-change: the code a user would write for their own page.
// It holds no URL: the runner (or your test) opens the page first, and both paths start there.
// In your own test:
//   await page.goto('/orders/1042');
//   await expect(page).toHaveToolParity(cancelCase);
import { defineToolCase, expect } from 'webmcp-parity';

export default defineToolCase({
  // The tool path: ask the tool to cancel the order, once the page has settled.
  tool: { name: 'cancel_order', input: {} },

  // The UI path: a person waits for the page to load the order, sees it has shipped, and finds no
  // Cancel button. The first line waits for the shipped status, so the UI path judges the same
  // page the tool path does, not the moment before the server answered.
  ui: async (page) => {
    await expect(page.getByTestId('status')).toHaveText('Shipped');
    await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0);
  },

  // Cancelling a shipped order is meant to change nothing. Without this, the fixed page (where
  // neither path changes the order) would stop with setup/no-effect-observed instead of passing.
  expectsChange: false,

  // What to compare: the status and the note. The note keeps the fixed page's green honest: both
  // paths must show the shipped order, not a page that never loaded it.
  state: async (page) => ({
    status: await page.getByTestId('status').textContent(),
    note: await page.getByTestId('note').textContent(),
  }),

  // The status the tool's result claims, so result honesty compares a real value with the page.
  claims: (result) => ({ status: result.text.match(/Status: (\w+)\./)?.[1] }),
});
