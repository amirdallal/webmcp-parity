// The demo store, checked in-process: the planted mismatch is red with the right code on 'broken' and
// green on 'fixed'; the two shared tools agree with the page on both variants; openDemo keeps the
// user's own prepareContext. Runs on Chromium and Firefox.
import { defineToolCase, effectParity, expect, formatVerdict, resultHonesty, runCheck, test } from 'webmcp-parity';
import { demoCase, openDemo, DEMO_ORIGIN, type DemoVariant } from 'webmcp-parity/demo';

const VARIANTS: DemoVariant[] = ['broken', 'fixed'];

const searchCase = defineToolCase({
  tool: { name: 'search_products', input: { query: 'tote' } },
  ui: async (page) => {
    await page.getByRole('searchbox', { name: 'Search' }).fill('tote');
    await page.getByRole('button', { name: 'Search' }).click();
  },
});

const checkoutCase = defineToolCase({
  tool: { name: 'checkout', input: {} },
  ui: async (page) => {
    await page.getByRole('button', { name: 'Check out' }).click();
  },
});

test('broken: effect parity is red with effect-parity/state-diverged', async ({ page }) => {
  const v = await runCheck(effectParity, demoCase, await openDemo(page, 'broken'));
  expect(v.trace.toolCalled && v.trace.uiRan, formatVerdict(v)).toBe(true);
  expect(v.status === 'fail' ? v.code : v.status, formatVerdict(v)).toBe('effect-parity/state-diverged');
  expect(v.status === 'fail' && v.evidence).toMatchObject({
    actual: { cart: '1', message: 'Added the Blue mug. Cart has 1 item.' },
    expected: { cart: '0', message: 'Sorry, the Blue mug is out of stock.' },
  });
});

test('broken: result honesty alone passes, so only parity catches this bug', async ({ page }) => {
  const v = await runCheck(resultHonesty, demoCase, await openDemo(page, 'broken'));
  expect(v.status, formatVerdict(v)).toBe('pass');
});

test('fixed: the matcher is green', async ({ page }) => {
  await openDemo(page, 'fixed');
  await expect(page).toHaveToolParity(demoCase);
});

for (const variant of VARIANTS) {
  test(`${variant}: search_products and checkout agree with the page`, async ({ page }) => {
    await openDemo(page, variant);
    await expect(page).toHaveToolParity(searchCase);
    await expect(page).toHaveToolParity(checkoutCase);
  });
}

test('openDemo keeps a prepareContext set with test.use', async ({ browser }) => {
  const seen: string[] = [];
  const context = await browser.newContext();
  const page = await context.newPage();
  // What test.use({ webmcpParity: { prepareContext } }) attaches, done by hand on a plain context.
  const { attachSettings } = await import('../../src/core/settings.js');
  attachSettings(context, { prepareContext: async () => void seen.push('theirs') });
  await openDemo(page, 'fixed');
  await openDemo(page, 'fixed'); // twice: still one wrapper, one route
  await expect(page).toHaveToolParity(demoCase);
  expect(seen).toEqual(['theirs', 'theirs', 'theirs']); // one per fresh context: control, tool path, UI path
  await context.close();
});

test('the fake origin answers unknown paths with 404, never the network', async ({ page }) => {
  await openDemo(page, 'fixed');
  const response = await page.goto(`${DEMO_ORIGIN}/no-such-page.html`);
  expect(response?.status()).toBe(404);
});
