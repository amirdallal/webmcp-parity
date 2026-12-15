// The case for pattern partial-update. No state reader: the default one compares what a person sees
// (the page's accessibility snapshot), so a value nobody thought to name is still compared.
// In your own test:
//   await page.goto('/cart');
//   await expect(page).toHaveToolParity(addCase);
import { defineToolCase } from 'webmcp-parity';

export default defineToolCase({
  tool: { name: 'add_to_cart', input: {} },
  ui: async (page) => {
    await page.getByRole('button', { name: 'Add to cart' }).click();
  },
});
