// The demo recordings scripts/record-demo.mjs knows how to make. Each scene names the example it runs for real,
// the one word changed between the red run and the green run, the reason code the red run must print, the
// pictures of the page, the captions and the GIF it writes. Nothing in a scene is test output: that is
// always the real run's.
import { readFileSync } from 'node:fs';

/** Serves the demo store's shipped files (src/demo/store) on `context`, as `webmcp-parity/demo` does. */
async function serveStore(context, at) {
  await context.route('https://sample-shop.test/**', (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    const type = { html: 'text/html', js: 'text/javascript', css: 'text/css' }[name.split('.').pop()];
    if (!type) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ contentType: type, body: readFileSync(at(`src/demo/store/${name}`)) });
  });
}

// The palette seed every scene uses: the terminal's red and green and the changed word's highlight
// (scripts/demo-scene.html) always get a palette slot, so they keep their colours instead of turning grey.
const keep = ['#ff7b72', '#3fb950', '#fff8c5', '#d4a72c'];
// Grey text without LCD colour fringes, which would otherwise snap to the kept red.
const launchArgs = ['--disable-lcd-text'];

export const scenes = {
  // docs/media/demo.gif: effect parity on the tutorial's test.
  parity: {
    work: 'test-results/demo-record/',
    example: 'docs/examples/first-red-check.example.ts',
    spec: 'first-red-check.spec.ts',
    from: "'broken'",
    to: "'fixed'",
    code: 'effect-parity/state-diverged',
    out: 'docs/media/demo.gif',
    viewport: { width: 700, height: 560 },
    keep,
    launchArgs,
    /** One picture for the whole recording: the broken store as a person first sees it. */
    async pictures(context, at) {
      await serveStore(context, at);
      const shop = await context.newPage();
      await shop.goto('https://sample-shop.test/broken.html');
      await shop.getByRole('listitem', { name: 'Blue mug' }).waitFor();
      return { red: await shop.screenshot({ fullPage: true }) };
    },
    captions: {
      intro: "The store's button refuses an out-of-stock mug. Its add_to_cart tool adds it.",
      running: 'Run the test on the broken store...',
      red: 'Red: the tool put the mug in the cart; the button refused it.',
      change: 'Change one word: broken to fixed.',
      again: 'Run it again.',
      green: 'Green: the tool and the button now call the same function.',
    },
  },

  // docs/media/demo-result-honesty.gif: result honesty, a success the page never shows.
  'result-honesty': {
    work: 'test-results/demo-record-honesty/',
    example: 'docs/examples/honest-result.example.ts',
    helpers: ['docs/examples/honest-shop.ts'],
    spec: 'honest-result.spec.ts',
    from: 'broken',
    to: 'fixed',
    code: 'result-honesty/claim-not-shown',
    out: 'docs/media/demo-result-honesty.gif',
    viewport: { width: 520, height: 190 },
    codeTab: 'honest-result.spec.ts',
    storeTab: 'the page, after the tool call (made up)',
    columns: 470,
    keep,
    launchArgs,
    /** The page right after an agent's add_to_cart call: the broken page for the red run, the fixed one for green. */
    async pictures(context, at) {
      const { serveShop, SHOP } = await import(new URL('../docs/examples/honest-shop.ts', import.meta.url).href);
      await serveShop(context);
      const shot = async (variant) => {
        const page = await context.newPage();
        await page.goto(`${SHOP}/${variant}.html`);
        await page.mainFrame().webmcp.callTool('add_to_cart', {}, { timeout: 10_000 });
        await page.getByTestId('cart-count').filter({ hasText: variant === 'fixed' ? '1' : '0' }).waitFor();
        return page.screenshot();
      };
      return { red: await shot('broken'), green: await shot('fixed') };
    },
    captions: {
      intro: 'The add_to_cart tool answers "Added. Cart has 1 items." The page says 0.',
      running: 'Run the test on the broken page...',
      red: 'Red: the tool reported success, but nothing on the page changed.',
      change: 'Change one word: broken to fixed.',
      again: 'Run it again.',
      green: 'Green: the tool now adds the mug, and the page shows what it claims.',
    },
  },
};
