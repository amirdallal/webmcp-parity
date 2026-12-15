# Start both paths from the same place

A check is only fair if both paths start from the same page in the same state. This page shows how to get
there when your page needs a sign-in, test routes, a choice made first, or data that lives on a server.

The code is part of [`docs/examples/start-state.spec.ts`](../examples/start-state.spec.ts), which runs in CI
against [`site/account.html`](../examples/site/account.html): a cart page that needs a sign-in and keeps the
cart on the server.

<!-- embed: ../examples/start-state.spec.ts#import -->
```ts
import { test, expect, defineToolCase } from 'webmcp-parity';
```
<!-- /embed -->

## What each path starts with

Each path runs on its own new page, in its own new browser context. That page gets:

- **the URL** of your test's page, or the case's `start`;
- **the cookies and local storage** your test's page had when the check began.

It does not get anything else from your test's page. Clicks you made, text you typed, session storage,
IndexedDB, and routes or init scripts you added to your test's context are all left behind. That is on purpose: a path that
inherited the other path's clicks would not be a fair comparison.

## Sign in once, in the test

Cookies and local storage carry over, so sign in on your test's page before the check. Both paths then start
signed in.

<!-- embed: ../examples/start-state.spec.ts#signed-in -->
```ts
const addMug = defineToolCase({
  tool: { name: 'add_to_cart', input: {} },
  ui: async (page) => {
    await page.getByRole('button', { name: 'Add a sample mug' }).click();
  },
});

test('adding a mug to a signed-in cart', async ({ page }) => {
  // Sign in once, on the test's page. Both paths start with its cookies and storage.
  await page.goto('/signin.html');
  await page.getByRole('button', { name: 'Sign in as Sample User' }).click();
  await expect(page.getByText('Signed in as Sample User.')).toBeVisible();

  await expect(page).toHaveToolParity(addMug);
});
```
<!-- /embed -->

The cookies and storage are copied once per check, the first time a path starts. If your sign-in is in a
saved storage file, Playwright's own `test.use({ storageState })` works the same way.

## Routes, cookies and scripts for every fresh page

Anything you add to a browser context, add in `prepareContext`. It runs on each new context before its page
opens. In the example, `serveSite` and `resetServerCart` come from [`site.ts`](../examples/site.ts):
`serveSite` serves the fictional site, the same routes the test's own context gets in `beforeEach`.

<!-- embed: ../examples/start-state.spec.ts#use -->
```ts
test.use({
  baseURL: SITE,
  webmcpParity: {
    // Runs on each fresh browser context a check opens: routes, cookies, init scripts.
    prepareContext: serveSite,
    // Runs before each path starts: put anything outside the browser back the way it was.
    reset: resetServerCart,
  },
});
```
<!-- /embed -->

Use `prepareContext` for `context.route(...)` mocks, `context.addCookies(...)` and
`context.addInitScript(...)`. If you pass settings to a matcher too, they replace the `test.use` setting with
the same name; they are not merged with it. (`settle` is the one exception: its two numbers are set one at a
time.)

## Data outside the browser: the reset hook

The example cart lives on the server. The tool path adds a mug, and the server cart now holds 1. The UI path
then opens a new page, sees 1, clicks, and ends at 2. The paths differ, but the page is not wrong: the second
path did not start where the first one did. The spec proves this: without `reset`, the same case is red.

`reset` runs before each path starts, so both see the same server state. In the example it empties the cart.
(Effect parity also opens a control page that nothing acts on, right after the tool page; it shares the tool
path's `reset`, and gets its own `prepareContext`.)
On your project it might truncate a test database or call your mock server's reset endpoint.

`reset` runs in your test's process, between paths. If tests run in parallel against one shared server, give
each test its own data (a user, a cart id), or a reset in one test will clear another's.

## A choice before the action: `start`

If both paths must make a choice before the action (pick a size, open a dialog), put it in the case's `start`.
It receives each fresh page and brings it to the starting point:

<!-- embed: ../examples/start-state.spec.ts#start -->
```ts
const addLargeMug = defineToolCase({
  // Both paths open the page and pick a size before the tool call or the click.
  start: async (page) => {
    await page.goto('/shop.html');
    await page.getByLabel('Size').selectOption('large');
  },
  tool: { name: 'add_to_cart', input: {} },
  ui: async (page) => {
    await page.getByRole('button', { name: 'Add to cart' }).click();
  },
});

test('adding a large mug', async ({ page }) => {
  // No page.goto here: the case's start opens the page for each path.
  await expect(page).toHaveToolParity(addLargeMug);
});
```
<!-- /embed -->

Picking the size on your test's page instead would not work: each path opens the URL afresh and gets the
default size. Both paths would agree, so the check would pass while testing the wrong thing. `start` can also be a
URL string, used in place of your test's page URL.

## If the tool is not found

A path that starts in the wrong place often cannot see the tool at all. The check then stops with
`setup/tool-not-registered` and lists the tools it found. [Read a red check](red-check.md) shows that report
for a test that forgot to sign in.
