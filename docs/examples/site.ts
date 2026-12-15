// Serves the fictional pages in docs/examples/site/ at https://shop.test, so the docs examples run
// anywhere with no server. On your own project you do not need this: your Playwright config's
// baseURL points at your dev server. A secure origin matters: WebMCP works only on https or localhost.
import { readFileSync } from 'node:fs';
import type { BrowserContext } from '@playwright/test';

export const SITE = 'https://shop.test';

// The "server" side of account.html: a cart that lives outside the browser, like a real one.
// Each Playwright worker is its own process, so tests in different workers never share it.
let serverCart = 0;

/** Empties the server-side cart. The start-state example passes it as the `reset` hook. */
export async function resetServerCart(): Promise<void> {
  serverCart = 0;
}

/** Routes https://shop.test/* on `context` to the example pages and the /api/cart endpoint. */
export async function serveSite(context: BrowserContext): Promise<void> {
  await context.route(`${SITE}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/api/cart') {
      if (route.request().method() === 'POST') serverCart += 1;
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ count: serverCart }) });
    }
    const name = pathname.slice(1);
    if (!/^[a-z-]+\.html$/.test(name)) return route.fulfill({ status: 404, body: 'not found' });
    try {
      const body = readFileSync(new URL(`./site/${name}`, import.meta.url), 'utf8');
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body });
    } catch {
      return route.fulfill({ status: 404, body: 'not found' });
    }
  });
}
