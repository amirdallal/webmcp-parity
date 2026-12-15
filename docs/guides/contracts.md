# Snapshot tool contracts

An agent reads a tool's contract before it calls the tool: the name, the description, the input schema and the
annotations (`readOnly`, `consequential`, `untrustedContent`, as Playwright reports them). Change one of these, and an agent that learned the
old one may call the tool wrongly or not at all. A contract snapshot saves the contracts once. After that, any
change turns the test red until you save it again on purpose.

## Save the first snapshot

<!-- embed: ../examples/contracts.spec.ts#first-snapshot -->
```ts
test('the shop keeps its tool contracts', async ({ page }) => {
  await page.goto('/');
  await expect(page).toMatchToolContracts();
});
```
<!-- /embed -->

`test` and `expect` come from `webmcp-parity`. The first run finds no snapshot. It saves one and fails with
"No saved tool contracts at …, so they were saved now". With Playwright's default settings, a run in CI cannot pass
without a saved snapshot. Open the file, check that it lists the tools you expect, and commit it. The next run
compares against it.

The check opens the page's URL again in a fresh browser context, as every check does, and reads the tools there.
Routes, sign-in and other start state that page needs go in the settings described in
[Start both paths from the same place](start-state.md). It waits until the list of tools has stopped changing for a
second, so tools that register after a fetch are saved too. A tool that registers later than that is missed on the
first save: raise `settle.quietMs` for that page. It reads tools in every frame where the browser lists them
(Chromium does; Firefox 162 lists the main frame only).

## Read a red check

Here a tool's description was reworded. This is the report a real run wrote:

<!-- embed: ../examples/output/contracts-description-changed.txt -->
```text
contract/description-changed (default severity: medium)
  A tool's description changed since the saved snapshot. Agents choose a tool by its description.
  saved snapshot: docs/examples/contracts.spec.ts-snapshots/shop-docs.json
  changes (1), most severe first:
    contract/description-changed  search_products
      description changed
      before: "Find products by name."
      after:  "Search the catalogue."
Next step:
  If the change is on purpose, update the snapshot: npx playwright test docs/examples/contracts.spec.ts --update-snapshots, then review the file diff and commit it.
  If not, restore the description.
```
<!-- /embed -->

Every change is listed, most severe first. The first line's code is the most severe one. A schema change names
each field that moved, by its JSON Pointer, for example `/properties/qty/minimum: 1 → 2`: up to 12 lines per tool,
with long values cut at 160 characters (the snapshot file's diff has the rest). Every `contract/`
code and its default severity is in the [cheat sheet](which-check.md#cheat-sheet).

## Update it on purpose

When the change is the one you meant to make, save the new contracts with one command, the one the red report
prints under "Next step": `npx playwright test <spec file> --update-snapshots`. The report fills in your spec file,
so the command rewrites only that file's snapshots, not your screenshots elsewhere.

Then review the snapshot file's diff, as you would review code, and commit it. A reviewer sees the contract
change in the pull request.

## Name a snapshot

By default a snapshot is named after its test. Give it a name when you want a shorter file name, or when one test
checks more than one page:

<!-- embed: ../examples/contracts.spec.ts#named-snapshot -->
```ts
test('search and cart tools', async ({ page }) => {
  await page.goto('/');
  await expect(page).toMatchToolContracts({ name: 'shop' });
});
```
<!-- /embed -->

## Where snapshots live

Next to the spec, in `<spec file>-snapshots/`, one file per Playwright project: `<name>-<project>.json`, for
example `shop-chromium.json` and `shop-firefox.json`. Each browser gets its own file because browsers list different tools. Firefox 162, for
example, does not list `<form toolname>` tools. The file name has no operating system in it, so a snapshot saved
on a laptop matches in CI. A `snapshotPathTemplate` in your Playwright config moves the files.

The file is plain JSON, with tools in name order and schema keys sorted, so its diff shows only real changes.
In a schema, the `required` and `type` lists are sorted too, since their order means nothing. Data in a schema
keeps its order: the lists inside `const`, `enum`, `default` and `examples` are saved as the page wrote them, so
reordering them is a change.

Each call in a test saves to its own file. A name is the exact file name. Calls with no name count up from the
test's title: `<title>-contracts`, then `-contracts-2`. If two calls in one test would save to the same file
(the same name twice, or names such as `a b` and `a-b` that become the same file name), the second call throws
and names both, instead of overwriting the first snapshot.

## Good to know

- Text in a snapshot comes from your page. `webmcp-parity` stores and compares it, and never acts on it.
- When the project retries failed tests, a missing snapshot is saved on the last attempt only, so a retry cannot
  find the new file and pass.
- An update never saves an empty list: a page that registers no tools fails instead. A page with no tools never
  passes, even against a saved snapshot that lists none (one edited by hand, for example).
- Page text in a report (tool names, schema keys, messages) has its control characters, line separators, bidi
  marks and zero-width spaces escaped, so it cannot restyle the terminal or add lines to the report.
- Playwright 1.66 does not return a tool's `outputSchema`, so a snapshot cannot cover it yet. See
  [WebMCP changes that affect you](../explanation/webmcp-changes.md).
- The code on this page runs in CI: [`docs/examples/contracts.spec.ts`](../examples/contracts.spec.ts).
