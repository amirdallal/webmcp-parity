import { test, expect, defineToolCase } from 'webmcp-parity';
import { SHOP, serveShop } from './honest-shop.js';

const addMug = defineToolCase({
  tool: { name: 'add_to_cart', input: {} },
});

// Serve the shop on each fresh page the check opens...
test.use({ webmcpParity: { prepareContext: serveShop } });

test('the result matches the page', async ({ page }) => {
  await serveShop(page.context()); // ...and on this one.
  await page.goto(`${SHOP}/broken.html`);
  await expect(page).toHaveHonestToolResult(addMug);
});
