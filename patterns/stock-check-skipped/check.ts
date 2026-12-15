// The case for pattern stock-check-skipped: the code a user would write for their own page.
// It holds no URL: the runner (or your test) opens the page first, and both paths start there.
// In your own test:
//   await page.goto('/product/sample-mug');
//   await expect(page).toHaveToolParity(stockCase);
import { defineToolCase } from 'webmcp-parity';

export default defineToolCase({
  // The tool path: call this tool with this input, from a fresh page.
  tool: { name: 'add_to_cart', input: {} },

  // The UI path: do the same thing a person would, from another fresh page.
  ui: async (page) => {
    await page.getByRole('button', { name: 'Add to cart' }).click();
  },

  // What to compare. Without it, the default reader compares what a person sees. Naming the values
  // that matter keeps unrelated text out. The message is included so the fixed page's green is not
  // empty: both paths must show the same refusal, not merely leave the cart untouched.
  state: async (page) => ({
    cart: await page.getByTestId('cart-count').textContent(),
    stock: await page.getByTestId('stock').textContent(),
    message: await page.getByTestId('message').textContent(),
  }),
});
