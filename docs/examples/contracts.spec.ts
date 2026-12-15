// The code in docs/guides/contracts.md: each #region is embedded in the page (scripts/docs-check.mjs
// keeps them equal). output/contracts-description-changed.txt is the red report a real run wrote.
import type { BrowserContext } from '@playwright/test';
import { expect, test } from 'webmcp-parity';
import { matchOutput } from './output.js';

// A small fictional shop at https://shop.test. `?v=2` rewords one tool's description.
const SHOP = (v2: boolean) => `<!doctype html><html lang="en"><body><main><h1>Shop</h1></main>
<script type="module">
const mc = document.modelContext ?? navigator.modelContext;
await mc?.registerTool({ name: 'search_products', description: ${JSON.stringify(v2 ? 'Search the catalogue.' : 'Find products by name.')},
  inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] }, annotations: { readOnlyHint: true },
  async execute() { return { content: [{ type: 'text', text: 'No products.' }] }; } });
await mc?.registerTool({ name: 'add_to_cart', description: 'Add a product to the cart.',
  inputSchema: { type: 'object', properties: { sku: { type: 'string' } }, required: ['sku'] },
  async execute() { return { content: [{ type: 'text', text: 'Added.' }] }; } });
</script></body></html>`;

const serveShop = async (context: BrowserContext): Promise<void> => {
  await context.route('https://shop.test/**', (route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: SHOP(new URL(route.request().url()).searchParams.get('v') === '2') }),
  );
};

test.use({ baseURL: 'https://shop.test', webmcpParity: { prepareContext: serveShop } });
test.beforeEach(async ({ context }) => serveShop(context));

// #region first-snapshot
test('the shop keeps its tool contracts', async ({ page }) => {
  await page.goto('/');
  await expect(page).toMatchToolContracts();
});
// #endregion

// Serial: the red test compares against the `shop` snapshot the first test saves.
test.describe.serial('the shop snapshot', () => {
  // #region named-snapshot
  test('search and cart tools', async ({ page }) => {
    await page.goto('/');
    await expect(page).toMatchToolContracts({ name: 'shop' });
  });
  // #endregion

  test('a reworded description is red, with the report the guide shows', async ({ page }, testInfo) => {
    await page.goto('/?v=2');
    // Test-only: compare without saving, even in an update run, since the saved file is the unchanged shop.
    const mode = testInfo.config.updateSnapshots;
    (testInfo.config as { updateSnapshots: string }).updateSnapshots = 'none';
    const report = await expect(page)
      .toMatchToolContracts({ name: 'shop' })
      .then(() => 'passed', (err: Error) => err.message.replace(/\u001b\[[0-9;]*m/g, ''))
      .finally(() => ((testInfo.config as { updateSnapshots: string }).updateSnapshots = mode));
    expect(report).toContain('contract/description-changed');
    // The guide shows the Chromium report, which names the Chromium snapshot file; other browsers save their own.
    if (testInfo.project.name === 'docs') matchOutput(testInfo, 'contracts-description-changed.txt', report);
    else expect(report).toContain(`shop-${testInfo.project.name}.json`);
  });
});
