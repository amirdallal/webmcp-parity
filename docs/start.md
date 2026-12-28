# Your first red check

This page runs a check on a small made-up store and shows it fail, then pass. The store's "Add to cart"
button refuses an item that is out of stock. Its WebMCP tool, `add_to_cart`, adds the item anyway. A person
cannot order the mug; an agent can.

![The six-line test fails on the broken demo store with effect-parity/state-diverged, one word changes to 'fixed', and it passes. Full description in media/README.md.](media/demo.gif)

> [!TIP]
> In a hurry? `npx webmcp-parity demo` does steps 2 to 4 for you, after step 1.

## 1. Install

In a folder with a `package.json` (`npm init -y` makes one; without it, npm may install into a parent folder):

```sh
npm i -D webmcp-parity @playwright/test@1.66
npx playwright install chromium
```

On Debian or Ubuntu, make the second command `npx playwright install --with-deps chromium`. It also installs the
system libraries Chromium needs, which a clean machine or container often does not have, and asks for sudo if you
are not root. On other Linux systems, install those libraries with your package manager.

You need no Playwright config. The `test` from `webmcp-parity` switches WebMCP on in the browser for you.

## 2. Paste the test

Save this as `first-red-check.spec.ts` in your project folder, or in your `testDir` if you have a
Playwright config ([the file](examples/first-red-check.example.ts)):

<!-- embed: examples/first-red-check.example.ts -->
```ts
import { test, expect } from 'webmcp-parity';
import { openDemo, demoCase } from 'webmcp-parity/demo';

test('the tool and the button agree', async ({ page }) => {
  await openDemo(page, 'broken');
  await expect(page).toHaveToolParity(demoCase);
});
```
<!-- /embed -->

`openDemo` opens the store. `demoCase` adds the out-of-stock mug twice, each time from a fresh page: once
with the `add_to_cart` tool, once by clicking the mug's "Add to cart" button. The check then compares the
cart and the message on the two pages.

## 3. Run it: red

```sh
npx playwright test
```

The test fails. The report says where the two paths parted
([the file](examples/output/first-red-check.txt), written by a real run):

<!-- embed: examples/output/first-red-check.txt -->
```text
effect-parity/state-diverged (default severity: high)
  The tool path and the UI path ended in different states, so an agent and a person get different outcomes.
  tool call:   add_to_cart {"id":"mug"}
  tool result: "Added the Blue mug. Cart has 1 item."
  state read by: your state function
  differences:
    cart:
      tool path: "1"
      UI path:   "0"
    message:
      tool path: "Added the Blue mug. Cart has 1 item."
      UI path:   "Sorry, the Blue mug is out of stock."
Next step:
  Make the tool and the UI call the same function, so both apply the same rules.
  If the difference comes from state outside the browser (a server cart, a database), add a reset hook:
  test.use({ webmcpParity: { reset } }), so both paths start equal.
```
<!-- /embed -->

The tool's own result is honest: it says the cart has 1 item, and the cart shows 1. A test that only reads
the tool's result passes here. Only running both paths shows that the button refused the same thing.

## 4. Change one word: green

In the test, change `'broken'` to `'fixed'`:

```ts
  await openDemo(page, 'fixed');
```

Run `npx playwright test` again. It passes. In the fixed store, the button and the tool call the same
function, so both check stock.

## Next: check your own page

Write the same kind of case for your own tool and button: [Check your own page](guides/your-page.md).
