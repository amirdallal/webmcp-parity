// Live API probe: the early warning when a browser bump moves WebMCP. It reads the real global in the
// bundled browser and fails loudly, naming what moved, before a user meets a confusing red check.
// If this fails after a Playwright upgrade: read docs/explanation/webmcp-changes.md, then change
// src/surface/adapter.ts (the only code that touches the API) and this file's EXPECTED table.
import { expect, test } from 'webmcp-parity';
import { HOST, serveAdapterPages } from './pages.js';

/** Where each bundled browser exposes WebMCP today (Playwright 1.66). */
const EXPECTED: Record<string, 'document.modelContext' | 'navigator.modelContext'> = {
  chromium: 'document.modelContext',
  firefox: 'navigator.modelContext',
};

type Shape = { document: string; navigator: string; registerTool: string; listed: unknown };

test.beforeEach(async ({ context }) => {
  await serveAdapterPages(context);
});

test('the WebMCP global and registerTool are where the adapter expects them', async ({ page, browserName, browser }) => {
  const where = EXPECTED[browserName];
  test.skip(!where, `${browserName} has no WebMCP.`);
  await page.goto(`${HOST}/other.html`);
  const seen: Shape = await page.evaluate(async (path) => {
    const owner = (path === 'document.modelContext' ? document : navigator) as unknown as Record<string, unknown>;
    const mc = owner.modelContext as Record<string, unknown> | undefined;
    const kind = (v: unknown) => (v === null ? 'null' : typeof v);
    const out = {
      document: kind((document as unknown as Record<string, unknown>).modelContext),
      navigator: kind((navigator as unknown as Record<string, unknown>).modelContext),
      registerTool: kind(mc?.registerTool),
      listed: null as unknown,
    };
    if (typeof mc?.registerTool === 'function') {
      try {
        await (mc.registerTool as (t: unknown) => unknown).call(mc, {
          name: 'live_probe',
          description: 'Probe tool.',
          inputSchema: { type: 'object', properties: { q: { type: 'string' } } },
          annotations: { readOnlyHint: true },
          async execute() {
            return { content: [{ type: 'text', text: 'ok' }] };
          },
        });
        out.listed = 'registered';
      } catch (err) {
        out.listed = `registerTool threw: ${(err as Error).message}`;
      }
    }
    return out;
  }, where!);

  const build = `${browserName} ${browser.version()}`;
  const moved = (what: string) =>
    [
      `WebMCP API moved in ${build}: ${what}.`,
      `Seen: document.modelContext is ${seen.document}, navigator.modelContext is ${seen.navigator}, registerTool is ${seen.registerTool}.`,
      'Next step: check docs/explanation/webmcp-changes.md and the watcher report, then update src/surface/adapter.ts and EXPECTED in this file.',
    ].join('\n');

  const global = where === 'document.modelContext' ? seen.document : seen.navigator;
  expect(global, moved(`${where} is gone`)).toBe('object');
  expect(seen.registerTool, moved(`${where}.registerTool is no longer a function`)).toBe('function');
  expect(seen.listed, moved('registerTool rejected a { name, description, inputSchema, execute } tool')).toBe('registered');

  // Playwright's side of the API: the tool comes back with the fields a contract snapshot stores.
  const tools = await page.webmcp.tools({ timeout: 3_000 });
  const probe = tools.find((t) => t.name === 'live_probe');
  expect(probe, moved("Playwright's webmcp.tools() does not list a registered tool")).toBeDefined();
  expect(Object.keys(probe!).sort(), moved("Playwright's webmcp.tools() returns different fields")).toEqual(
    expect.arrayContaining(['description', 'inputSchema', 'name']),
  );
  expect(typeof probe!.inputSchema, moved('inputSchema is no longer an object')).toBe('object');
  // Contract snapshots keep only the annotation keys they know; a rename would drop them silently.
  expect(probe!.annotations?.readOnly, moved('readOnlyHint no longer comes back as annotations.readOnly')).toBe(true);
});
