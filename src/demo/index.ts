// webmcp-parity/demo: a small made-up store to try the checks on, with one planted mismatch.
//
//   import { test, expect } from 'webmcp-parity';
//   import { openDemo, demoCase } from 'webmcp-parity/demo';
//
//   test('the tool and the button agree', async ({ page }) => {
//     await openDemo(page, 'broken');
//     await expect(page).toHaveToolParity(demoCase);
//   });
//
// 'broken': the add_to_cart tool skips the stock check the "Add to cart" button does. Red.
// 'fixed':  the tool and the button call the same function. Green.
import { readFileSync } from 'node:fs';
import type { BrowserContext, Page } from '@playwright/test';
import { defineToolCase } from '../core/check.js';
import { attachSettings, settingsOf } from '../core/settings.js';

export type DemoVariant = 'broken' | 'fixed';

/** Where the store is served: a secure origin on a reserved name, answered by Playwright, never the network. */
export const DEMO_ORIGIN = 'https://sample-shop.test';

const FILES: Record<string, string> = {
  '/broken.html': 'text/html',
  '/fixed.html': 'text/html',
  '/store.js': 'text/javascript',
  '/store.css': 'text/css',
};
const read = (name: string) => readFileSync(new URL(`./store${name}`, import.meta.url), 'utf8');
const SERVED = Symbol.for('webmcp-parity/demo-served');

/** Answers every request to {@link DEMO_ORIGIN} in this context from the files shipped with the package. */
async function serve(context: BrowserContext): Promise<void> {
  const holder = context as unknown as { [SERVED]?: boolean };
  if (holder[SERVED]) return;
  holder[SERVED] = true;
  await context.route(`${DEMO_ORIGIN}/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    const type = FILES[path];
    if (!type) return route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
    return route.fulfill({ contentType: `${type}; charset=utf-8`, body: read(path) });
  });
}

/**
 * Opens the demo store on `page`. Both paths of a check start from here: the store is served in
 * every fresh context the check opens too, alongside any `prepareContext` you set with test.use.
 * A `prepareContext` passed to the matcher call itself replaces that; set yours with test.use instead.
 */
export async function openDemo(page: Page, variant: DemoVariant): Promise<Page> {
  if (variant !== 'broken' && variant !== 'fixed') {
    throw new Error(`openDemo: the variant is 'broken' or 'fixed', not ${JSON.stringify(variant)}.`);
  }
  const context = page.context();
  const current = settingsOf(context);
  if (!(current.prepareContext as { demo?: true } | undefined)?.demo) {
    const theirs = current.prepareContext;
    const prepareContext = Object.assign(
      async (c: BrowserContext) => {
        await theirs?.(c);
        await serve(c);
      },
      { demo: true as const },
    );
    attachSettings(context, { ...current, prepareContext });
  }
  await serve(context);
  await page.goto(`${DEMO_ORIGIN}/${variant}.html`);
  return page;
}

/**
 * The demo's case: add the out-of-stock Blue mug to the cart, once with the add_to_cart tool and
 * once with the mug's "Add to cart" button, then compare the cart and the message the page shows.
 */
export const demoCase = defineToolCase({
  tool: { name: 'add_to_cart', input: { id: 'mug' } },
  ui: async (page) => {
    await page.getByRole('listitem', { name: 'Blue mug' }).getByRole('button', { name: 'Add to cart' }).click();
  },
  state: async (page) => ({
    cart: await page.getByTestId('cart-count').textContent(),
    message: await page.getByTestId('message').textContent(),
  }),
});
