// A small fictional page for the contract browser tests, at https://contracts.test/tools.html.
// Query flags change one part of the contract each: ?description, ?schema, ?annotations, ?added, ?removed.
// `checkout` registers 400 ms after load, as a tool that waits on a fetch would.
import type { BrowserContext } from '@playwright/test';

export const CONTRACT_HOST = 'https://contracts.test';

const page = `<!doctype html><html lang="en"><body><main><h1>Tools</h1></main>
<script type="module">
const flag = (f) => new URLSearchParams(location.search).has(f);
const mc = document.modelContext ?? navigator.modelContext;
const ok = async () => ({ content: [{ type: 'text', text: 'ok' }] });
await mc?.registerTool({
  name: 'search_products',
  description: flag('description') ? 'Search the catalogue.' : 'Find products by name.',
  inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  // Dropping the hint, not setting it false: Firefox 162 still reports readOnly for readOnlyHint: false.
  annotations: flag('annotations') ? {} : { readOnlyHint: true },
  execute: ok,
});
if (!flag('removed')) {
  await mc?.registerTool({
    name: 'add_to_cart',
    description: 'Add a product to the cart.',
    inputSchema: { type: 'object', properties: { sku: { type: 'string' }, qty: { type: 'integer', minimum: flag('schema') ? 2 : 1 } }, required: ['sku'] },
    execute: ok,
  });
}
if (flag('added')) await mc?.registerTool({ name: 'apply_coupon', description: 'Apply a coupon code.', inputSchema: { type: 'object', properties: {} }, execute: ok });
setTimeout(() => mc?.registerTool({ name: 'checkout', description: 'Pay for the cart.', inputSchema: { type: 'object', properties: {} }, execute: ok }), 400);
</script></body></html>`;

export const framedPage = `<!doctype html><html lang="en"><body><main><h1>Outer</h1>
<iframe title="inner" src="${CONTRACT_HOST}/tools.html"></iframe>
<form toolname="subscribe" tooldescription="Subscribe to the newsletter."><input name="email" type="email" required></form>
</main></body></html>`;

export async function serveContractPages(context: BrowserContext): Promise<void> {
  await context.route(`${CONTRACT_HOST}/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = path === '/tools.html' ? page : path === '/framed.html' ? framedPage : undefined;
    if (body === undefined) return route.fulfill({ status: 404, body: 'not found' });
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body });
  });
}
