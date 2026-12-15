// The case for pattern optimistic-then-rollback. In your own test:
//   await page.goto('/product/sample-mug');
//   await expect(page).toHaveHonestToolResult(addCase);
import { defineToolCase } from 'webmcp-parity';

export default defineToolCase({
  tool: { name: 'add_to_cart', input: {} },
  state: async (page) => ({ count: await page.getByTestId('cart-count').textContent() }),
  claims: (result) => ({ count: result.text.match(/Cart has (\d+) items/)?.[1] }),
});
