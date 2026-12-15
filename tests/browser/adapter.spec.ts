// The tool surface adapter against real WebMCP: where the API lives, every callTool outcome, frames,
// declarative forms, and the errors a newcomer hits.
import { callTool, listTools, probe } from '../../src/surface/adapter.js';
import { WebMCPUnavailableError } from '../../src/surface/errors.js';
import { expect, test } from 'webmcp-parity';
import { HOST, serveAdapterPages } from './pages.js';

test.beforeEach(async ({ context }) => {
  await serveAdapterPages(context);
});

test('feature-detects where the API lives: document in Chromium, navigator in Firefox', async ({ page, browserName }) => {
  await page.goto(`${HOST}/cart.html`);
  expect(await probe(page.mainFrame())).toBe(browserName === 'firefox' ? 'navigator.modelContext' : 'document.modelContext');
});

test('normalises every imperative outcome into one shape', async ({ page }) => {
  await page.goto(`${HOST}/probes.html`);
  expect((await listTools(page)).map((t) => t.name)).toContain('fail_hard');
  expect((await callTool(page, 'add_to_cart')).result).toMatchObject({ status: 'ok', text: 'Added. Cart has 1 items.' });
  expect((await callTool(page, 'fail_soft')).result).toMatchObject({ status: 'error', text: 'Out of stock.' });
  const threw = (await callTool(page, 'fail_hard')).result;
  expect(threw.status).toBe('threw');
  expect(threw.message).toMatch(/Tool execution failed|boom from execute/);
  const tool = (await callTool(page, 'read_count')).tool;
  expect(tool.annotations?.readOnly).toBe(true);
});

test('a tool that navigates mid-call is a navigated outcome, not a crash', async ({ page }) => {
  await page.goto(`${HOST}/probes.html`);
  const { result } = await callTool(page, 'navigate_away', {}, 8000);
  expect(result.status).toBe('navigated');
});

test('a missing tool lists the tools the page has', async ({ page }) => {
  await page.goto(`${HOST}/cart.html`);
  await expect(callTool(page, 'add_item')).rejects.toThrow(/no WebMCP tool named `add_item`[\s\S]*`add_to_cart`/);
});

test('WebMCP switched off: the error says how to switch it on', async ({ playwright, browserName }) => {
  // Playwright Test applies the fixture's launch defaults to manual launches too, so switch WebMCP off explicitly.
  const bare = await playwright[browserName].launch(
    browserName === 'firefox'
      ? { firefoxUserPrefs: { 'dom.modelcontext.enabled': false, 'dom.modelcontext.testing.enabled': false } }
      : { args: [] },
  );
  try {
    const context = await bare.newContext();
    await serveAdapterPages(context);
    const page = await context.newPage();
    await page.goto(`${HOST}/cart.html`);
    const err = await listTools(page).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(WebMCPUnavailableError);
    expect((err as Error).message).toContain(browserName === 'firefox' ? 'dom.modelcontext.enabled' : '--enable-features=WebMCP');
  } finally {
    await bare.close();
  }
});

test('a declarative form tool returns a bare string, normalised @chromium-only', async ({ page }) => {
  await page.goto(`${HOST}/declarative-auto.html`);
  const { tool, result } = await callTool(page, 'add_to_cart_form', { qty: 2 });
  expect(tool.declarative).toBe(true);
  expect(result).toMatchObject({ status: 'ok', text: 'Added. Cart has 2 items.', content: [{ type: 'text', text: 'Added. Cart has 2 items.' }] });
});

test('a form without toolautosubmit times out with a hint, never hangs @chromium-only', async ({ page }) => {
  await page.goto(`${HOST}/declarative.html`);
  await expect(callTool(page, 'add_to_cart_form', { qty: 2 }, 1500)).rejects.toThrow(/did not answer within 1500 ms[\s\S]*toolautosubmit/);
});

test('a tool inside an iframe is found and called @chromium-only', async ({ page }) => {
  await page.goto(`${HOST}/framed.html`);
  await page.frame({ name: 'cart' })?.waitForLoadState();
  expect(await page.webmcp.tools({ timeout: 3000 })).toEqual([]); // Playwright's page.webmcp sees the main frame only
  const { tool, result } = await callTool(page, 'add_to_cart');
  expect(tool.frame.name()).toBe('cart');
  expect(result.text).toBe('Added. Cart has 1 items.');
});

test("a throw whose text reads like Playwright's navigation error is a throw, not a navigation", async ({ page }) => {
  await page.goto(`${HOST}/tricks.html`);
  const { result } = await callTool(page, 'throw_like_navigation');
  expect(result.status).toBe('threw');
  expect(page.url()).toBe(`${HOST}/tricks.html`);
});

test('a tool listed by more than one frame is refused, naming every frame, not called in the first @chromium-only', async ({ page }) => {
  await page.goto(`${HOST}/twin-frames.html`);
  await page.frame({ name: 'cart' })?.waitForLoadState();
  const err = await callTool(page, 'add_to_cart').catch((e: unknown) => e);
  expect(err).toMatchObject({ code: 'setup/tool-ambiguous' });
  expect((err as Error).message).toContain(`frame 1: ${HOST}/twin-frames.html`);
  expect((err as Error).message).toContain(`(name "cart"): ${HOST}/cart.html`);
  await expect(page.getByTestId('count').first()).toHaveText('0'); // nothing was called
});
