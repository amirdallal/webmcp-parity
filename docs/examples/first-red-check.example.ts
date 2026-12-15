import { test, expect } from 'webmcp-parity';
import { openDemo, demoCase } from 'webmcp-parity/demo';

test('the tool and the button agree', async ({ page }) => {
  await openDemo(page, 'broken');
  await expect(page).toHaveToolParity(demoCase);
});
