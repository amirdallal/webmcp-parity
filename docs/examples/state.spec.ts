// The code on docs/guides/state.md. Each `#region` is copied into the page word for word, and
// `npm run docs:check` fails if they drift apart.
import { effectParity, runCheck } from 'webmcp-parity';
import { serveSite, SITE } from './site.js';
// #region import
import { test, expect, defineToolCase, defineStateReader, defineNormaliser } from 'webmcp-parity';
// #endregion

test.use({ baseURL: SITE, webmcpParity: { prepareContext: serveSite } });
test.beforeEach(async ({ context }) => serveSite(context));

// #region default-case
// No `state`: the check compares everything a person sees on the page.
const save = defineToolCase({
  tool: { name: 'save_for_later', input: {} },
  ui: async (page) => {
    await page.getByRole('button', { name: 'Save for later' }).click();
  },
});
// #endregion

// #region normaliser
// The page prints a clock time and a basket code that differ on every visit.
const timesAndCodes = defineNormaliser('clock times and basket codes', [
  [/\b\d{2}:\d{2}:\d{2}\b/, '<time>'],
  [/\bbasket [A-Z0-9]{5}\b/i, 'basket <code>'],
]);

test('saving for later, with the noise normalised', async ({ page }) => {
  await page.goto('/saved.html');
  await expect(page).toHaveToolParity(save, { normalisers: [timesAndCodes] });
});
// #endregion

test('without the normaliser, the same case is red with state-diverged', async ({ page }) => {
  await page.goto('/saved.html');
  const verdict = await runCheck(effectParity, save, page);
  expect(verdict.status === 'fail' && verdict.code).toBe('effect-parity/state-diverged');
});

// #region reader
// Compare only the values that matter. The reader returns plain JSON, one key per value.
const savedCount = defineStateReader('saved count', async (page) => ({
  saved: await page.getByTestId('saved-count').textContent(),
}));

const saveAndCount = defineToolCase({
  tool: { name: 'save_for_later', input: {} },
  ui: async (page) => {
    await page.getByRole('button', { name: 'Save for later' }).click();
  },
  state: savedCount,
  // Result honesty: pick the same key out of the tool's result text.
  claims: (result) => ({ saved: result.text.match(/(\d+) saved/)?.[1] }),
});

test('saving for later, comparing the saved count only', async ({ page }) => {
  await page.goto('/saved.html');
  await expect(page).toHaveToolParity(saveAndCount);
  await expect(page).toHaveHonestToolResult(saveAndCount);
});
// #endregion
