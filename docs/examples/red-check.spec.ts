// The real reports docs/guides/red-check.md shows. It has no code regions: the page embeds the output
// files this spec checks (and pattern output.txt files, which the pattern runner checks).
import { defineToolCase, effectParity, expect, formatVerdict, runCheck, test } from 'webmcp-parity';
import { matchOutput } from './output.js';
import { resetServerCart, serveSite, SITE } from './site.js';

test.use({ baseURL: SITE, webmcpParity: { prepareContext: serveSite, reset: resetServerCart } });
test.beforeEach(async ({ context }) => serveSite(context));

test('a check that could not run: the test forgot to sign in', async ({ page }, testInfo) => {
  await page.goto('/account.html');
  const addMug = defineToolCase({
    tool: { name: 'add_to_cart', input: {} },
    ui: async (p) => {
      await p.getByRole('button', { name: 'Add a sample mug' }).click();
    },
  });
  const verdict = await runCheck(effectParity, addMug, page);
  expect(verdict.status === 'blocked' && verdict.code).toBe('setup/tool-not-registered');
  matchOutput(testInfo, 'blocked-not-signed-in.txt', formatVerdict(verdict));
});
