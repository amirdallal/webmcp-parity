// The case for pattern success-without-change. No state reader: the default one compares what a
// person sees. In your own test:
//   await page.goto('/product/sample-mug');
//   await expect(page).toHaveHonestToolResult(addCase);
import { defineToolCase } from 'webmcp-parity';

export default defineToolCase({
  tool: { name: 'add_to_cart', input: {} },
});
