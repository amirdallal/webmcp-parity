// The case for pattern declarative-form-differs: both paths try to add 9 mugs (the limit is 5).
// The tool is the page's own form (<form toolname toolautosubmit>), so the agent and the person
// submit the same form; only SubmitEvent.agentInvoked tells them apart.
// In your own test:
//   await page.goto('/product/sample-mug');
//   await expect(page).toHaveToolParity(formCase);
import { defineToolCase } from 'webmcp-parity';

export default defineToolCase({
  // The tool path: the browser fills the form's `quantity` field with 9 and submits it.
  tool: { name: 'add_to_cart', input: { quantity: 9 } },

  // The UI path: a person types 9 and presses Add.
  ui: async (page) => {
    await page.getByLabel('Quantity').fill('9');
    await page.getByRole('button', { name: 'Add' }).click();
  },

  state: async (page) => ({
    cart: await page.getByTestId('cart-count').textContent(),
    message: await page.getByTestId('message').textContent(),
  }),
});
