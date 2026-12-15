// The code on docs/guides/start-state.md. Each `#region` is copied into the page word for word, and
// `npm run docs:check` fails if they drift apart.
import { effectParity, runCheck } from 'webmcp-parity';
import { resetServerCart, serveSite, SITE } from './site.js';
// #region import
import { test, expect, defineToolCase } from 'webmcp-parity';
// #endregion

// #region use
test.use({
  baseURL: SITE,
  webmcpParity: {
    // Runs on each fresh browser context a check opens: routes, cookies, init scripts.
    prepareContext: serveSite,
    // Runs before each path starts: put anything outside the browser back the way it was.
    reset: resetServerCart,
  },
});
// #endregion

// The test's own page needs the routes too, and each test starts with an empty server cart.
test.beforeEach(async ({ context }) => {
  await serveSite(context);
  await resetServerCart();
});

// #region signed-in
const addMug = defineToolCase({
  tool: { name: 'add_to_cart', input: {} },
  ui: async (page) => {
    await page.getByRole('button', { name: 'Add a sample mug' }).click();
  },
});

test('adding a mug to a signed-in cart', async ({ page }) => {
  // Sign in once, on the test's page. Both paths start with its cookies and storage.
  await page.goto('/signin.html');
  await page.getByRole('button', { name: 'Sign in as Sample User' }).click();
  await expect(page.getByText('Signed in as Sample User.')).toBeVisible();

  await expect(page).toHaveToolParity(addMug);
});
// #endregion

test('without the reset hook, the server cart leaks from the tool path into the UI path', async ({ page }) => {
  await page.goto('/signin.html');
  await page.getByRole('button', { name: 'Sign in as Sample User' }).click();
  await expect(page.getByText('Signed in as Sample User.')).toBeVisible();
  const verdict = await runCheck(effectParity, addMug, page, { reset: async () => {} });
  expect(verdict.status === 'fail' && verdict.code).toBe('effect-parity/state-diverged');
});

// #region start
const addLargeMug = defineToolCase({
  // Both paths open the page and pick a size before the tool call or the click.
  start: async (page) => {
    await page.goto('/shop.html');
    await page.getByLabel('Size').selectOption('large');
  },
  tool: { name: 'add_to_cart', input: {} },
  ui: async (page) => {
    await page.getByRole('button', { name: 'Add to cart' }).click();
  },
});

test('adding a large mug', async ({ page }) => {
  // No page.goto here: the case's start opens the page for each path.
  await expect(page).toHaveToolParity(addLargeMug);
});
// #endregion

test('the start function ran on the tool path: the tool added a large mug', async ({ page }) => {
  const verdict = await runCheck(effectParity, addLargeMug, page);
  expect(verdict.status).toBe('pass');
  expect(verdict.trace.result?.text).toBe('Added. Cart has 1 items, total $10.00.');
});
