# Choose what to compare

A check compares page states: the two paths' end states for effect parity, the page before and after the tool
call for result honesty. This page shows how to choose what goes into that state, and how to make values that
change on every visit compare equal.

The code is part of [`docs/examples/state.spec.ts`](../examples/state.spec.ts), which runs in CI against
[`site/saved.html`](../examples/site/saved.html). Each save on that page prints a clock time, and every visit
gets a new basket code.

<!-- embed: ../examples/state.spec.ts#import -->
```ts
import { test, expect, defineToolCase, defineStateReader, defineNormaliser } from 'webmcp-parity';
```
<!-- /embed -->

## The default: what a person sees

With no `state` in the case, the check reads the page's accessibility snapshot of the whole `<body>`: the text,
headings, buttons and form values, one line each. Hidden elements are left out, and layout or styling cannot
cause a difference.

<!-- embed: ../examples/state.spec.ts#default-case -->
```ts
// No `state`: the check compares everything a person sees on the page.
const save = defineToolCase({
  tool: { name: 'save_for_later', input: {} },
  ui: async (page) => {
    await page.getByRole('button', { name: 'Save for later' }).click();
  },
});
```
<!-- /embed -->

This is the safest choice: a value you forgot to name is still compared. A cart badge in the header or a toast
outside `<main>` counts too. The cost is that every piece of text must match, including text that is different
on every visit.

## Ignore noise with a normaliser

On the example page, the two paths print different basket codes (and usually different times), so the case above
is red. A
normaliser rewrites those values before the check compares them:

<!-- embed: ../examples/state.spec.ts#normaliser -->
```ts
// The page prints a clock time and a basket code that differ on every visit.
const timesAndCodes = defineNormaliser('clock times and basket codes', [
  [/\b\d{2}:\d{2}:\d{2}\b/, '<time>'],
  [/\bbasket [A-Z0-9]{5}\b/i, 'basket <code>'],
]);

test('saving for later, with the noise normalised', async ({ page }) => {
  await page.goto('/saved.html');
  await expect(page).toHaveToolParity(save, { normalisers: [timesAndCodes] });
});
```
<!-- /embed -->

Each rule is a regular expression and its replacement, applied to every string in the state. To use a
normaliser in every test of a file, add `normalisers: [timesAndCodes]` to the file's
`test.use({ webmcpParity: { ... } })`. A setting you pass to a matcher replaces the `test.use` setting with the
same name; it is not added to it. (`settle` is the one exception: its two numbers are set one at a time.)

The built-in normaliser always runs first. It replaces only UUIDs and ISO timestamps
(`2026-12-14T10:42:00Z`), because those are never the point of a check. Prices, counts and order numbers are
left alone, so a difference in them still shows. Add your own rules for anything else.

Keep each rule narrow. A rule that turns every number into `<n>` would also hide a wrong count.

## Name the values that matter

A state reader returns the values to compare, as plain JSON:

<!-- embed: ../examples/state.spec.ts#reader -->
```ts
// Compare only the values that matter. The reader returns plain JSON, one key per value.
const savedCount = defineStateReader('saved count', async (page) => ({
  saved: await page.getByTestId('saved-count').textContent(),
}));

const saveAndCount = defineToolCase({
  tool: { name: 'save_for_later', input: {} },
  ui: async (page) => {
    await page.getByRole('button', { name: 'Save for later' }).click();
  },
  state: savedCount,
  // Result honesty: pick the same key out of the tool's result text.
  claims: (result) => ({ saved: result.text.match(/(\d+) saved/)?.[1] }),
});

test('saving for later, comparing the saved count only', async ({ page }) => {
  await page.goto('/saved.html');
  await expect(page).toHaveToolParity(saveAndCount);
  await expect(page).toHaveHonestToolResult(saveAndCount);
});
```
<!-- /embed -->

- `defineStateReader` gives the reader a name, so a red report says which reader ran.
- The reader runs on both paths, and again while the check waits for the page to settle. Read; never click.
- A reader compares only what it returns. Here a wrong message would pass. Name every value a person relies on.

`claims` belongs to result honesty. It picks values out of the tool's result, and its keys must match the
reader's keys, so the check knows where the page shows each one. Both sides are compared as text, after
trimming, or as exact decimal numbers when both are plain decimals: `"2"` equals `2` and `"16.00"` equals `"16"`,
but `"$16.00"` does not equal `"16.00"`. Hex (`"0x10"`) and exponent (`"1e2"`) text stay text, and large integers
are compared digit for digit, never rounded. Objects and arrays are compared by structure, each value inside by
the same rules, never as text, and never equal a single value. A result marked `isError` need not state the
claimed values, but any value it does state is checked too. Write `claims` so it copes with error text (`?.[1]`,
not `![1]`): a `claims` that throws on an error result counts as stating nothing.
Normalisers run on the page's state, not on the claims, so do not normalise a value you also claim.

## Which to pick

| Your page | Use |
|---|---|
| Shows nothing that changes on its own | the default reader |
| Shows times, codes or ids | the default reader and a normaliser |
| Has a clock, a ticker or ads you cannot normalise | a state reader with the values that matter |
| You want result honesty to check named values | a state reader and `claims` |

A page that keeps changing by itself stops result honesty with `setup/page-never-settles`. A normaliser or a
narrower reader fixes it. [How it works](../explanation/how-it-works.md) explains settling.
