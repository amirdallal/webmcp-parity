// The case for pattern validation-path-differs: both paths try to add 9 mugs (the limit is 5).
// In your own test:
//   await page.goto('/product/sample-mug');
//   await expect(page).toHaveToolParity(tooManyCase);
import { defineToolCase } from 'webmcp-parity';

export default defineToolCase({
  tool: { name: 'add_to_cart', input: { quantity: 9 } },
  ui: async (page) => {
    await page.getByLabel('Quantity').fill('9');
    await page.getByRole('button', { name: 'Add' }).click();
  },
  state: async (page) => ({
    cart: await page.getByTestId('cart-count').textContent(),
    message: await page.getByTestId('message').textContent(),
  }),
});
