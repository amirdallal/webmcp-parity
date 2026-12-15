// The code on docs/guides/your-page.md. Each `#region` is copied into the page word for word, and
// `npm run docs:check` fails if they drift apart.
import { serveSite, SITE } from './site.js';
// #region import
import { test, expect, defineToolCase } from 'webmcp-parity';
// #endregion

// On your project, baseURL comes from your Playwright config. Here, site.ts serves a fictional page,
// on the test's own context and on each fresh context a check opens (see docs/guides/start-state.md).
test.use({ baseURL: SITE, webmcpParity: { prepareContext: serveSite } });
test.beforeEach(async ({ context }) => serveSite(context));

// #region case
const addTwoMugs = defineToolCase({
  // The tool path: the tool an agent would call, with its input.
  tool: { name: 'add_to_cart', input: { quantity: 2 } },

  // The UI path: what a person does for the same result.
  ui: async (page) => {
    await page.getByLabel('Quantity').fill('2');
    await page.getByRole('button', { name: 'Add to cart' }).click();
  },
});
// #endregion

// #region test
test('adding two mugs: the tool and the button agree', async ({ page }) => {
  await page.goto('/shop.html');

  // Effect parity: both paths end with the same page.
  await expect(page).toHaveToolParity(addTwoMugs);

  // Result honesty: what the tool says is what the page shows.
  await expect(page).toHaveHonestToolResult(addTwoMugs);
});
// #endregion
