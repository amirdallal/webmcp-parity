// The made-up page behind honest-result.example.ts, served at https://shop.test with no server.
// One mug, a cart count and an add_to_cart tool. The two pages differ only in what that tool does:
//   broken.html: the tool says "Added" and never touches the cart (result-honesty/claim-not-shown);
//   fixed.html:  the tool calls the same addToCart() the button calls, then says what happened.
// On your own project you do not need this: your Playwright config's baseURL points at your dev server.
import type { BrowserContext } from '@playwright/test';

export const SHOP = 'https://shop.test';

const TOOL = {
  broken: '// BUG: says "Added" but never adds the mug.\n        return text(`Added. Cart has ${cart + 1} items.`);',
  fixed: 'addToCart();\n        return text(`Added. Cart has ${cart} items.`);',
};

const page = (variant: keyof typeof TOOL) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Sample mug (${variant})</title>
  <style>body { font: 24px/1.4 system-ui, sans-serif; margin: 20px 24px; } h1 { margin: 0 0 4px; } p { margin: 0 0 12px; }
    button { font: inherit; padding: 4px 14px; }</style>
</head>
<body>
  <main>
    <h1>Sample mug</h1>
    <p>Cart: <span data-testid="cart-count">0</span> items</p>
    <button type="button" id="add">Add to cart</button>
  </main>
  <script type="module">
    let cart = 0;
    const render = () => { document.querySelector('[data-testid="cart-count"]').textContent = String(cart); };
    function addToCart() { cart += 1; render(); }
    document.getElementById('add').addEventListener('click', addToCart);

    const text = (t) => ({ content: [{ type: 'text', text: t }] });
    await (document.modelContext ?? navigator.modelContext)?.registerTool({
      name: 'add_to_cart',
      description: 'Add the sample mug to the cart.',
      inputSchema: { type: 'object', properties: {} },
      async execute() {
        ${TOOL[variant]}
      },
    });
    render();
  </script>
</body>
</html>
`;

/** Routes https://shop.test/broken.html and /fixed.html on `context`. Pass it as `prepareContext` too. */
export async function serveShop(context: BrowserContext): Promise<void> {
  await context.route(`${SHOP}/**`, (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    if (name !== 'broken.html' && name !== 'fixed.html') return route.fulfill({ status: 404, body: 'not found' });
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: page(name === 'broken.html' ? 'broken' : 'fixed') });
  });
}
