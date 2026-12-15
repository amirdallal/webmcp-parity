// The code on docs/explanation/how-it-works.md. Each `#region` is copied into the page word for word,
// and `npm run docs:check` fails if they drift apart.
import { defineToolCase, expect, test } from 'webmcp-parity';
import { serveSite, SITE } from './site.js';

test.use({ baseURL: SITE, webmcpParity: { prepareContext: serveSite } });
test.beforeEach(async ({ context }) => serveSite(context));

const addMug = defineToolCase({
  tool: { name: 'add_to_cart', input: {} },
  ui: async (page) => {
    await page.getByRole('button', { name: 'Add to cart' }).click();
  },
});

test('a slower page: a wider settle window', async ({ page }) => {
  await page.goto('/shop.html');
  // #region settle
  // Wait for 700 ms without a change (default 300), and at most 5 seconds (default 3).
  await expect(page).toHaveToolParity(addMug, { settle: { quietMs: 700, timeoutMs: 5000 } });
  // #endregion
});
