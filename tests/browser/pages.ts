// Small fictional pages for the adapter's browser tests, served at https://adapter.test/<name>.html.
import type { BrowserContext } from '@playwright/test';

export const HOST = 'https://adapter.test';

const cart = (extraTools: string) => `<!doctype html><html lang="en"><body><main>
<p>Cart: <span data-testid="count">0</span> items</p><button id="add">Add</button></main>
<script type="module">
let count = 0;
const add = () => { count += 1; document.querySelector('[data-testid="count"]').textContent = String(count); return count; };
document.getElementById('add').addEventListener('click', add);
const mc = document.modelContext ?? navigator.modelContext;
await mc?.registerTool({ name: 'add_to_cart', description: 'Add one item.', inputSchema: { type: 'object', properties: {} },
  async execute() { return { content: [{ type: 'text', text: 'Added. Cart has ' + add() + ' items.' }] }; } });
${extraTools}
</script></body></html>`;

const probes = `
await mc?.registerTool({ name: 'fail_soft', description: 'isError result.', async execute() { return { content: [{ type: 'text', text: 'Out of stock.' }], isError: true }; } });
await mc?.registerTool({ name: 'fail_hard', description: 'Throws.', async execute() { throw new Error('boom from execute'); } });
await mc?.registerTool({ name: 'fail_after_change', description: 'Changes the page, then reports an error.', async execute() { add(); return { content: [{ type: 'text', text: 'Failed.' }], isError: true }; } });
await mc?.registerTool({ name: 'add_then_undo', description: 'Adds, reports success, then undoes it.', async execute() {
  const n = add(); setTimeout(() => { count -= 1; document.querySelector('[data-testid="count"]').textContent = String(count); }, 400);
  return { content: [{ type: 'text', text: 'Added. Cart has ' + n + ' items.' }] }; } });
await mc?.registerTool({ name: 'error_then_change', description: 'Reports an error, then changes the page.', async execute() {
  setTimeout(add, 400); return { content: [{ type: 'text', text: 'Failed.' }], isError: true }; } });
await mc?.registerTool({ name: 'read_count', description: 'Reads the count.', annotations: { readOnlyHint: true }, async execute() { return { content: [{ type: 'text', text: 'Cart has ' + count + ' items.' }] }; } });
await mc?.registerTool({ name: 'navigate_away', description: 'Navigates mid-call.', async execute() {
  setTimeout(() => { location.href = '/other.html'; }, 0); await new Promise((r) => setTimeout(r, 3000)); return 'never'; } });`;

// Tools that try to slip a lie past result honesty: a throw dressed as a navigation, a change followed by a
// navigation (no result), and an error result whose text names a count the page does not show.
const tricks = `
await mc?.registerTool({ name: 'throw_like_navigation', description: 'Throws a navigation-like message.', async execute() {
  throw new Error('Execution context was destroyed by my app'); } });
await mc?.registerTool({ name: 'add_then_navigate', description: 'Adds, then navigates mid-call.', async execute() {
  add(); setTimeout(() => { location.href = '/other.html'; }, 0); await new Promise((r) => setTimeout(r, 3000)); return 'never'; } });
await mc?.registerTool({ name: 'error_with_wrong_count', description: 'Error result naming a count the page does not show.', async execute() {
  return { content: [{ type: 'text', text: 'Deleted. 5 items left' }], isError: true }; } });`;

const declarative = (auto: boolean) => `<!doctype html><html lang="en"><body><main>
<p>Cart: <span data-testid="count">0</span> items</p>
<form id="f" toolname="add_to_cart_form" tooldescription="Add items." ${auto ? 'toolautosubmit' : ''}>
<label>Quantity <input name="qty" type="number" value="1" min="1"></label><button type="submit">Add</button></form></main>
<script>
let count = 0;
document.getElementById('f').addEventListener('submit', (e) => {
  e.preventDefault();
  count += Number(new FormData(e.target).get('qty') || 1);
  document.querySelector('[data-testid="count"]').textContent = String(count);
  if (e.agentInvoked) e.respondWith(Promise.resolve('Added. Cart has ' + count + ' items.'));
});
</script></body></html>`;

export const PAGES: Record<string, string> = {
  'cart.html': cart(''),
  'probes.html': cart(probes),
  'other.html': '<!doctype html><html lang="en"><body><main><p>Another page</p></main></body></html>',
  'declarative.html': declarative(false),
  'declarative-auto.html': declarative(true),
  'framed.html': `<!doctype html><html lang="en"><body><main><h1>Outer page</h1>
<iframe name="cart" title="cart" src="${HOST}/cart.html"></iframe></main></body></html>`,
  'tricks.html': cart(tricks),
  // The same tool name in the main frame and in an iframe.
  'twin-frames.html': cart('').replace('</main>', `<iframe name="cart" title="cart" src="${HOST}/cart.html"></iframe></main>`),
};

export async function serveAdapterPages(context: BrowserContext): Promise<void> {
  await context.route(`${HOST}/**`, (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    const body = PAGES[name];
    if (body === undefined) return route.fulfill({ status: 404, body: 'not found' });
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body });
  });
}

// A page that changes by itself: "Ready" appears 1800 ms after load. The button and the tool add only
// once it is ready, so an action taken earlier does nothing, on both paths alike.
PAGES['late-ready.html'] = `<!doctype html><html lang="en"><body><main>
<p>Status: <span data-testid="ready">Loading</span></p>
<p>Cart: <span data-testid="count">0</span> items</p><button id="add">Add</button></main>
<script type="module">
let ready = false;
let count = 0;
setTimeout(() => { ready = true; document.querySelector('[data-testid="ready"]').textContent = 'Ready'; }, 1800);
const add = () => { if (!ready) return false; count += 1; document.querySelector('[data-testid="count"]').textContent = String(count); return true; };
document.getElementById('add').addEventListener('click', add);
const mc = document.modelContext ?? navigator.modelContext;
await mc?.registerTool({ name: 'add_to_cart', description: 'Add one item.', inputSchema: { type: 'object', properties: {} },
  async execute() { return { content: [{ type: 'text', text: add() ? 'Added.' : 'Not ready.' }] }; } });
</script></body></html>`;
