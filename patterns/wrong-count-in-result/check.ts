// The case for pattern wrong-count-in-result. `state` reads the values from the page; `claims`
// picks the same keys out of the tool's result. In your own test:
//   await page.goto('/product/sample-mug');
//   await expect(page).toHaveHonestToolResult(countCase);
import { defineToolCase } from 'webmcp-parity';

export default defineToolCase({
  tool: { name: 'add_to_cart', input: {} },
  state: async (page) => ({
    count: await page.getByTestId('cart-count').textContent(),
    total: await page.getByTestId('total').textContent(),
  }),
  claims: (result) => ({
    count: result.text.match(/Cart has (\d+) items/)?.[1],
    total: result.text.match(/total \$(\d+\.\d{2})/)?.[1],
  }),
});
