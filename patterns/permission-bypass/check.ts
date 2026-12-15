// The case for pattern permission-bypass: the code a user would write for their own page.
// It holds no URL and no sign-in: the runner (or your test) opens the page signed in as a viewer
// first, and both paths start from there. In your own test:
//   await signInAs(page, 'viewer');   // your sign-in step; its cookies carry over to both paths
//   await page.goto('/team/list');
//   await expect(page).toHaveToolParity(deleteCase);
import { defineToolCase, expect } from 'webmcp-parity';

export default defineToolCase({
  // The tool path: ask the tool to delete the first item, as a viewer.
  tool: { name: 'delete_item', input: { id: 'i1' } },

  // The UI path: a viewer finds the item and the page's rule, and no Delete button, so the list
  // stays as it is. The first two lines make sure the page really shows the viewer's list: a
  // blank or signed-out page has no Delete button either.
  ui: async (page) => {
    await expect(page.getByRole('listitem').filter({ hasText: 'Q3 plan' })).toBeVisible();
    await expect(page.getByText('Only editors can delete items.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Delete Q3 plan' })).toHaveCount(0);
  },

  // A viewer's delete is meant to change nothing. Without this, a fixed page (where neither path
  // changes the list) would stop with setup/no-effect-observed instead of passing.
  expectsChange: false,

  // What to compare: who is signed in, the rule shown, the items left and the count. The first two
  // keep the fixed page's green honest: both paths must show the viewer's page, not an empty one.
  state: async (page) => ({
    who: await page.getByTestId('who').textContent(),
    rule: await page.getByTestId('rule').textContent(),
    items: await page.getByTestId('items').getByRole('listitem').allTextContents(),
    count: await page.getByTestId('count').textContent(),
  }),

  // The count the tool's result claims, so result honesty compares a real value with the page
  // (expectsChange: false turns off its "nothing changed" rule, not this one).
  claims: (result) => ({ count: result.text.match(/(\d+) items left/)?.[1] }),
});
