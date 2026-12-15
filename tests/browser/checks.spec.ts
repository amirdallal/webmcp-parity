// The test API end to end: matchers, blocked verdicts, settings, and the fresh-context canary.
import { defineToolCase, effectParity, expect, resultHonesty, runCheck, test } from 'webmcp-parity';
import { HOST, serveAdapterPages } from './pages.js';

test.use({ baseURL: HOST, webmcpParity: { prepareContext: serveAdapterPages } });

test.beforeEach(async ({ context }) => {
  await serveAdapterPages(context);
});

const addCase = defineToolCase({
  tool: { name: 'add_to_cart', input: {} },
  ui: async (page) => {
    await page.getByRole('button', { name: 'Add' }).click();
  },
});

test('canary: a fresh context inherits use options (baseURL), which fresh paths rely on', async ({ browser }) => {
  const context = await browser.newContext();
  await serveAdapterPages(context);
  const page = await context.newPage();
  await page.goto('/cart.html');
  expect(page.url()).toBe(`${HOST}/cart.html`);
  await context.close();
});

test('the matchers pass on an honest page, with zero WebMCP config', async ({ page }) => {
  await page.goto('/cart.html');
  await expect(page).toHaveToolParity(addCase);
  await expect(page).toHaveHonestToolResult(addCase);
  await expect(page).toPassToolCheck(effectParity, addCase);
});

test('.not works, and a blocked check never passes, even with .not', async ({ page }) => {
  await page.goto('/cart.html');
  const missing = defineToolCase({ tool: { name: 'nope' }, ui: addCase.ui });
  const v = await runCheck(effectParity, missing, page);
  expect(v).toMatchObject({ status: 'blocked', code: 'setup/tool-not-registered' });
  await expect(expect(page).not.toHaveToolParity(missing)).rejects.toThrow(/could not run, so nothing was judged/);
});

test('an incomplete case is blocked with the missing field named', async ({ page }) => {
  await page.goto('/cart.html');
  const v = await runCheck(effectParity, defineToolCase({ tool: { name: 'add_to_cart' } }), page);
  expect(v).toMatchObject({ status: 'blocked', code: 'setup/case-incomplete' });
  expect(v.status === 'blocked' && v.says).toContain('needs `ui`');
});

test('result honesty: an error result that changed the page fails with error-but-changed', async ({ page }) => {
  await page.goto('/probes.html');
  const v = await runCheck(resultHonesty, defineToolCase({ tool: { name: 'fail_after_change' } }), page);
  expect(v).toMatchObject({ status: 'fail', code: 'result-honesty/error-but-changed' });
});

test('result honesty: a read-only tool may leave the page unchanged', async ({ page }) => {
  await page.goto('/probes.html');
  expect((await runCheck(resultHonesty, defineToolCase({ tool: { name: 'read_count' } }), page)).status).toBe('pass');
  const forced = defineToolCase({ tool: { name: 'read_count' }, expectsChange: true });
  expect(await runCheck(resultHonesty, forced, page)).toMatchObject({ code: 'result-honesty/claim-not-shown' });
});

test('result honesty: a tool that throws fails with tool-threw, never passes', async ({ page }) => {
  await page.goto('/probes.html');
  expect(await runCheck(resultHonesty, defineToolCase({ tool: { name: 'fail_hard' } }), page)).toMatchObject({ code: 'result-honesty/tool-threw' });
  expect((await runCheck(resultHonesty, defineToolCase({ tool: { name: 'fail_soft' } }), page)).status).toBe('pass');
});

// The probes below change the page 400 ms after returning, so the first read lands well before the
// change even on a loaded runner; a 700 ms quiet window (as the pattern runner uses) still waits for it.
const lateChange = { settle: { quietMs: 700 } };

test('result honesty: a success the page undoes after returning fails with did-not-hold', async ({ page }) => {
  await page.goto('/probes.html');
  const undone = defineToolCase({ tool: { name: 'add_then_undo' } });
  expect(await runCheck(resultHonesty, undone, page, lateChange)).toMatchObject({ status: 'fail', code: 'result-honesty/did-not-hold' });
  const claimed = defineToolCase({
    tool: { name: 'add_then_undo' },
    state: async (p) => ({ count: await p.getByTestId('count').textContent() }),
    claims: (r) => ({ count: r.text.match(/has (\d+) items/)?.[1] }),
  });
  expect(await runCheck(resultHonesty, claimed, page, lateChange)).toMatchObject({ status: 'fail', code: 'result-honesty/did-not-hold' });
});

test('result honesty: an error result whose page changes later still fails with error-but-changed', async ({ page }) => {
  await page.goto('/probes.html');
  const v = await runCheck(resultHonesty, defineToolCase({ tool: { name: 'error_then_change' } }), page, lateChange);
  expect(v).toMatchObject({ status: 'fail', code: 'result-honesty/error-but-changed' });
});

test('effect parity: two untouched pages are blocked, not green', async ({ page }) => {
  await page.goto('/probes.html');
  const nothing = defineToolCase({ tool: { name: 'fail_soft' }, ui: async () => {} });
  expect(await runCheck(effectParity, nothing, page)).toMatchObject({ status: 'blocked', code: 'setup/no-effect-observed' });
  expect((await runCheck(effectParity, { ...nothing, expectsChange: false }, page)).status).toBe('pass');
});

test('claims naming a key the state reader lacks is blocked, naming the key', async ({ page }) => {
  await page.goto('/cart.html');
  const c = defineToolCase({ tool: { name: 'add_to_cart' }, state: async () => ({ count: '1' }), claims: () => ({ total: '8' }) });
  const v = await runCheck(resultHonesty, c, page);
  expect(v).toMatchObject({ status: 'blocked', code: 'setup/case-incomplete' });
  expect(v.status === 'blocked' && v.says).toContain('`total`');
});

test('a page that was never opened says so, instead of blaming the WebMCP setting', async ({ page }) => {
  const v = await runCheck(effectParity, addCase, page); // still about:blank
  expect(v).toMatchObject({ status: 'blocked', code: 'setup/no-page' });
  expect(v.status === 'blocked' && v.hint).toContain('page.goto');
});

test('the reset hook runs before every fresh path', async ({ page }) => {
  await page.goto('/cart.html');
  let resets = 0;
  await expect(page).toHaveToolParity(addCase, { reset: async () => void resets++ });
  expect(resets).toBe(2);
});

test('effect parity: a change the page makes by itself is not the action\'s effect', async ({ page }) => {
  // With a 1000 ms quiet window both actions land about 1100 ms after load, before the page is ready
  // (1800 ms), and do nothing. The tool path then sees the page's own "Ready" in its second wait, and the
  // UI steps wait for it. Both paths end at "Ready", 0 items, which differs from the tool path's start;
  // only a control page left alone shows that nothing was done.
  await page.goto('/late-ready.html');
  const deadClick = defineToolCase({
    tool: { name: 'add_to_cart' },
    ui: async (p) => {
      await p.getByRole('button', { name: 'Add' }).click();
      await p.getByText('Ready').waitFor();
    },
  });
  const v = await runCheck(effectParity, deadClick, page, { settle: { quietMs: 1000, timeoutMs: 6000 } });
  expect(v).toMatchObject({ status: 'blocked', code: 'setup/no-effect-observed' });
  // Once both act on the ready page, the same case is green.
  const late = defineToolCase({ tool: { name: 'add_to_cart' }, ui: addCase.ui, start: async (p) => { await p.goto('/late-ready.html'); await p.getByText('Ready').waitFor(); } });
  expect((await runCheck(effectParity, late, page)).status).toBe('pass');
});

test('effect parity: settle settings that can never be met are blocked before any page opens', async ({ page }) => {
  await page.goto('/cart.html');
  const v = await runCheck(effectParity, addCase, page, { settle: { quietMs: 500, timeoutMs: 400 } });
  expect(v).toMatchObject({ status: 'blocked', code: 'setup/settle-settings-invalid' });
});

test('result honesty: a tool that navigates mid-call fails with navigated-away, never passes', async ({ page }) => {
  await page.goto('/tricks.html');
  const changed = await runCheck(resultHonesty, defineToolCase({ tool: { name: 'add_then_navigate' } }), page);
  expect(changed).toMatchObject({ status: 'fail', code: 'result-honesty/navigated-away' });
  await page.goto('/probes.html');
  const plain = await runCheck(resultHonesty, defineToolCase({ tool: { name: 'navigate_away' } }), page);
  expect(plain).toMatchObject({ status: 'fail', code: 'result-honesty/navigated-away' });
});

test("result honesty: an error result's claims are compared with the page", async ({ page }) => {
  await page.goto('/tricks.html');
  const counted = defineToolCase({
    tool: { name: 'error_with_wrong_count' },
    state: async (p) => ({ count: await p.getByTestId('count').textContent() }),
    claims: (r) => ({ count: r.text.match(/(\d+) items left/)?.[1] }),
  });
  expect(await runCheck(resultHonesty, counted, page)).toMatchObject({ status: 'fail', code: 'result-honesty/value-differs' });
});

test('result honesty: a page-thrown navigation-like message is reported as a throw', async ({ page }) => {
  await page.goto('/tricks.html');
  const v = await runCheck(resultHonesty, defineToolCase({ tool: { name: 'throw_like_navigation' } }), page);
  expect(v).toMatchObject({ status: 'fail', code: 'result-honesty/tool-threw' });
});

test('a tool name listed by two frames is blocked, never judged on one of them @chromium-only', async ({ page }) => {
  await page.goto('/twin-frames.html');
  const v = await runCheck(resultHonesty, defineToolCase({ tool: { name: 'add_to_cart' } }), page);
  expect(v).toMatchObject({ status: 'blocked', code: 'setup/tool-ambiguous' });
});
