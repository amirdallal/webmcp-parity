// The case for pattern result-names-wrong-item. `state` reads the item the page says was added;
// `claims` picks the item the tool's result names. In your own test:
//   await page.goto('/product/sample-mug');
//   await expect(page).toHaveHonestToolResult(sizeCase);
import { defineToolCase } from 'webmcp-parity';

export default defineToolCase({
  // Ask for the size the page does not have picked, so a result built from the page's own pick shows.
  tool: { name: 'add_to_cart', input: { size: 'large' } },
  state: async (page) => ({
    item: await page.getByTestId('last-added').textContent(),
    count: await page.getByTestId('cart-count').textContent(),
  }),
  claims: (result) => ({
    item: result.text.match(/^Added (.+?)\. Cart has/)?.[1],
    count: result.text.match(/Cart has (\d+) items/)?.[1],
  }),
});
