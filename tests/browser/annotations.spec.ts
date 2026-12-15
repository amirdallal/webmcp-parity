// How each bundled browser lists a tool's readOnlyHint. Firefox 162 lists `readOnlyHint: false` as
// `readOnly: true`; Chromium leaves `readOnly` out. The contract check does NOT normalise this (see
// docs/explanation/webmcp-changes.md, "Firefox"): snapshots are saved per browser, so neither browser goes red
// on its own, and a normaliser could not tell false from true on Firefox without hiding real changes.
// If this test fails after a browser bump, the quirk changed: update EXPECTED and that page together.
import { expect, test } from 'webmcp-parity';
import { HOST, serveAdapterPages } from './pages.js';

type Listed = { hintTrue?: boolean; hintFalse?: boolean; emptyAnnotations?: boolean; noAnnotations?: boolean };

/** `annotations.readOnly` as each browser lists it, for each way a page can register the tool. */
const EXPECTED: Record<string, Listed> = {
  chromium: { hintTrue: true, hintFalse: undefined, emptyAnnotations: undefined, noAnnotations: undefined },
  firefox: { hintTrue: true, hintFalse: true, emptyAnnotations: undefined, noAnnotations: undefined },
};

const REGISTER: Record<keyof Listed, unknown> = {
  hintTrue: { readOnlyHint: true },
  hintFalse: { readOnlyHint: false },
  emptyAnnotations: {},
  noAnnotations: undefined,
};

test.beforeEach(async ({ context }) => {
  await serveAdapterPages(context);
});

test('readOnlyHint is listed as each browser is known to list it', async ({ page, browserName, browser }) => {
  const expected = EXPECTED[browserName];
  test.skip(!expected, `${browserName} has no WebMCP.`);
  await page.goto(`${HOST}/other.html`);
  await page.evaluate(async (register) => {
    const d = (document as unknown as Record<string, unknown>).modelContext;
    const mc = (d ?? (navigator as unknown as Record<string, unknown>).modelContext) as { registerTool(t: unknown): unknown };
    for (const [name, annotations] of Object.entries(register)) {
      await mc.registerTool({
        name,
        description: `Annotations: ${JSON.stringify(annotations)}.`,
        inputSchema: { type: 'object', properties: {} },
        ...(annotations === null ? {} : { annotations }),
        async execute() {
          return { content: [{ type: 'text', text: 'ok' }] };
        },
      });
    }
  }, Object.fromEntries(Object.entries(REGISTER).map(([k, v]) => [k, v ?? null])));

  const tools = await page.webmcp.tools({ timeout: 3_000 });
  const seen: Listed = {};
  for (const key of Object.keys(REGISTER) as (keyof Listed)[]) {
    seen[key] = tools.find((t) => t.name === key)?.annotations?.readOnly;
  }
  expect(seen, `${browserName} ${browser.version()} lists readOnlyHint differently now: update EXPECTED here and the Firefox section of docs/explanation/webmcp-changes.md`).toEqual(expected);
});
