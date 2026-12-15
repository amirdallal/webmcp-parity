// Sample Shop: the fictional store behind `webmcp-parity/demo`. Plain JS, no framework.
// This file is the page and two of its three WebMCP tools (search_products, checkout). Each tool calls
// the same function as the button a person uses, so those two always agree with the page.
// The third tool, add_to_cart, is registered by broken.html and fixed.html: that is where they differ.

const products = [
  { id: 'mug', name: 'Blue mug', price: 12, stock: 0 },
  { id: 'tote', name: 'Canvas tote', price: 18, stock: 3 },
  { id: 'notebook', name: 'Grid notebook', price: 6, stock: 5 },
];

const state = { query: '', cart: [], message: '' };

const find = (id) => products.find((p) => p.id === id);
const count = () => state.cart.length;
const items = (n) => `${n} ${n === 1 ? 'item' : 'items'}`;
const say = (text) => { state.message = text; render(); return text; };

/** Shows the products whose name contains `query`. The search form and search_products both call it. */
export function search(query) {
  state.query = String(query ?? '').trim().toLowerCase();
  document.getElementById('q').value = String(query ?? '');
  const found = visible();
  say(found.length ? `${items(found.length)} found.` : 'Nothing found.');
  return found;
}

/** The button's rule: refuse when none is left. Returns what happened, in the words the page shows. */
export function addToCart(id) {
  const p = find(id);
  if (!p) return { ok: false, text: say('There is no such product.') };
  if (p.stock < 1) return { ok: false, text: say(`Sorry, the ${p.name} is out of stock.`) };
  return { ok: true, text: putInCart(p) };
}

/** Puts one of the product in the cart. No checks: callers decide whether it may. */
export function putInCart(p) {
  p.stock -= 1;
  state.cart.push(p.id);
  return say(`Added the ${p.name}. Cart has ${items(count())}.`);
}

/** Places the order for everything in the cart. The Check out button and the checkout tool both call it. */
export function checkout() {
  if (count() === 0) return { ok: false, text: say('Your cart is empty.') };
  const total = state.cart.reduce((sum, id) => sum + find(id).price, 0);
  const placed = `Order placed: ${items(count())}, $${total}.`;
  state.cart = [];
  return { ok: true, text: say(placed) };
}

export { find, products };

const visible = () => products.filter((p) => p.name.toLowerCase().includes(state.query));
const el = (tag, attrs = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), attrs);
  node.append(...kids);
  return node;
};

function render() {
  const list = document.getElementById('products');
  list.replaceChildren(
    ...visible().map((p) => {
      const add = el('button', { type: 'button', textContent: 'Add to cart' });
      add.addEventListener('click', () => addToCart(p.id));
      const card = el('li', { className: 'card' },
        el('h2', { textContent: p.name }),
        el('p', { className: 'price', textContent: `$${p.price}` }),
        el('p', { className: 'stock' }, 'In stock: ', el('span', { textContent: String(p.stock) })),
        add);
      card.setAttribute('aria-label', p.name);
      card.dataset.product = p.id;
      return card;
    }),
  );
  document.querySelector('[data-testid="cart-count"]').textContent = String(count());
  document.querySelector('[data-testid="cart-items"]').replaceChildren(
    ...state.cart.map((id) => el('li', { textContent: find(id).name })),
  );
  document.querySelector('[data-testid="message"]').textContent = state.message;
}

document.querySelector('main').innerHTML = `
  <header><h1>Sample Shop</h1><p class="note">A made-up store for the webmcp-parity demo.</p></header>
  <form id="search" role="search">
    <label for="q">Search</label> <input id="q" name="q" type="search"> <button type="submit">Search</button>
  </form>
  <p role="status" class="message" data-testid="message"></p>
  <div class="layout">
    <ul id="products" class="products" aria-label="Products"></ul>
    <aside class="cart" aria-label="Cart">
      <h2>Cart: <span data-testid="cart-count">0</span></h2>
      <ul data-testid="cart-items"></ul>
      <button type="button" id="checkout">Check out</button>
    </aside>
  </div>`;
document.getElementById('search').addEventListener('submit', (e) => {
  e.preventDefault();
  search(new FormData(e.target).get('q'));
});
document.getElementById('checkout').addEventListener('click', () => checkout());
render();

// The two tools that share the buttons' functions, so they agree with the page on every variant.
const text = (t, isError = false) => ({ content: [{ type: 'text', text: t }], ...(isError ? { isError } : {}) });
export const modelContext = document.modelContext ?? navigator.modelContext;
await modelContext?.registerTool({
  name: 'search_products',
  description: 'Show the products whose name contains the query, as the search box does.',
  inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  annotations: { readOnlyHint: true },
  async execute({ query }) {
    const found = search(query);
    return text(found.length ? `Found: ${found.map((p) => p.name).join(', ')}.` : 'Nothing found.');
  },
});
await modelContext?.registerTool({
  name: 'checkout',
  description: 'Place the order for everything in the cart.',
  inputSchema: { type: 'object', properties: {} },
  async execute() {
    const r = checkout();
    return text(r.text, !r.ok);
  },
});
