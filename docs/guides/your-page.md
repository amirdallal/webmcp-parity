# Check your own page

You have a page with a WebMCP tool and a button that do the same job. This page shows how to write one test
that checks they agree. New to `webmcp-parity`? [Your first red check](../start.md) shows a check catching a
real bug first.

Every code block here is part of [`docs/examples/your-page.spec.ts`](../examples/your-page.spec.ts), which runs
in CI against a small fictional shop page, [`site/shop.html`](../examples/site/shop.html).

## 1. Import from `webmcp-parity`

Use the package's `test` and `expect` in place of Playwright's. Its `test` switches WebMCP on in the browser,
so you need no browser settings. If you launch browsers yourself, see [Run it in CI](ci.md).

<!-- embed: ../examples/your-page.spec.ts#import -->
```ts
import { test, expect, defineToolCase } from 'webmcp-parity';
```
<!-- /embed -->

## 2. Describe the action, two ways

A case names the same action twice: once as a tool call, once as the steps a person takes.

<!-- embed: ../examples/your-page.spec.ts#case -->
```ts
const addTwoMugs = defineToolCase({
  // The tool path: the tool an agent would call, with its input.
  tool: { name: 'add_to_cart', input: { quantity: 2 } },

  // The UI path: what a person does for the same result.
  ui: async (page) => {
    await page.getByLabel('Quantity').fill('2');
    await page.getByRole('button', { name: 'Add to cart' }).click();
  },
});
```
<!-- /embed -->

- `tool` is the tool's name and the input an agent would send.
- `ui` gets a page and does with it what a person does. Use any Playwright locator.

`defineToolCase` only builds the case. Nothing runs yet.

## 3. Open the page, then check

<!-- embed: ../examples/your-page.spec.ts#test -->
```ts
test('adding two mugs: the tool and the button agree', async ({ page }) => {
  await page.goto('/shop.html');

  // Effect parity: both paths end with the same page.
  await expect(page).toHaveToolParity(addTwoMugs);

  // Result honesty: what the tool says is what the page shows.
  await expect(page).toHaveHonestToolResult(addTwoMugs);
});
```
<!-- /embed -->

The check never clicks on your test's page. It takes that page's URL, cookies and local storage, and opens
new pages from them. Effect parity opens two:

- On one, it calls the tool.
- On the other, it runs `ui`.

Then it compares the two pages. Result honesty opens one, and compares it before and after the tool call. So
`page.goto` comes first: without a URL there is nothing to start from (unless the case has its own `start`).
On your project, `baseURL` in your Playwright config points at your dev server. WebMCP works only on secure
pages: https, or `http://localhost`.

The two matchers ask different questions about the same case:

| Matcher | Asks |
|---|---|
| `toHaveToolParity` | Do the tool path and the UI path end with the same page? |
| `toHaveHonestToolResult` | Does what the tool returns match what the page then shows? |

[Which check do I need?](which-check.md) says when to use each one.

## What the check compares

By default, it compares everything a person sees on the page: the text, the buttons, the form fields and their
values. It reads the page's accessibility snapshot of the whole `<body>`, so layout and styling never make a
difference, but every piece of text does. That includes the parts you did not think about: if the UI path leaves
a 2 in the quantity box and the tool path leaves a 1, the pages differ. The example page puts the box back to 1
after each click for that reason.

To compare less, or to ignore values that change on every visit, see [Choose what to compare](state.md).

## When the start is not just a URL

If your page needs a sign-in, test data or a reset between the two paths, see
[Start both paths from the same place](start-state.md).

## Run it

Run `npx playwright test`, as for any Playwright test. A passing check prints nothing of its own: the test is
green, like any other.

## When it goes red

The report says which check failed, what differed and what to try next. [Read a red check](red-check.md) goes
through one line by line.
