// The contract check against real WebMCP: each kind of change turns it red with its own code,
// tools that register late are waited for, and every frame is read.
import { contract, defineCheck, defineContractCase, defineToolCase, expect, formatVerdict, matchers, runCheck, test, type ContractSnapshot, type Verdict } from 'webmcp-parity';
import { CONTRACT_HOST, serveContractPages } from './contract-pages.js';

test.use({ webmcpParity: { prepareContext: serveContractPages } });

test.beforeEach(async ({ context }) => {
  await serveContractPages(context);
});

/** Reads the page's contracts the way the matcher does when no snapshot is saved yet. */
async function capture(page: import('@playwright/test').Page, url: string): Promise<ContractSnapshot> {
  await page.goto(url);
  const v = await runCheck(contract, defineContractCase({ baseline: null }), page);
  expect(v, formatVerdict(v)).toMatchObject({ status: 'fail', code: 'contract/no-snapshot' });
  return (v as Verdict & { status: 'fail' }).evidence.actual as ContractSnapshot;
}

const compare = async (page: import('@playwright/test').Page, baseline: ContractSnapshot, query: string) => {
  await page.goto(`${CONTRACT_HOST}/tools.html${query}`);
  return runCheck(contract, defineContractCase({ baseline }), page);
};

test('waits for late tools, then the same page matches its own snapshot', async ({ page }) => {
  const baseline = await capture(page, `${CONTRACT_HOST}/tools.html`);
  expect(baseline.tools.map((t) => t.name)).toEqual(['add_to_cart', 'checkout', 'search_products']);
  expect(baseline.tools[2]).toEqual({
    name: 'search_products',
    description: 'Find products by name.',
    inputSchema: { properties: { query: { type: 'string' } }, required: ['query'], type: 'object' },
    annotations: { readOnly: true },
  });
  const v = await compare(page, baseline, '');
  expect(v.status, formatVerdict(v)).toBe('pass');
  expect(formatVerdict(v)).toBe('contract: passed');
});

const cases: [string, string, string[]][] = [
  ['?description', 'contract/description-changed', ['search_products', 'before: "Find products by name."', 'after:  "Search the catalogue."']],
  ['?schema', 'contract/schema-changed', ['add_to_cart', '/properties/qty/minimum: 1 → 2']],
  ['?annotations', 'contract/annotations-changed', ['search_products', '/readOnly: true → (none)']],
  ['?added', 'contract/tool-added', ['apply_coupon', 'added: the page registers it']],
  ['?removed', 'contract/tool-removed', ['add_to_cart', 'removed: it is in the snapshot']],
];

for (const [query, code, shows] of cases) {
  test(`${query.slice(1)}: red with ${code}`, async ({ page }) => {
    const baseline = await capture(page, `${CONTRACT_HOST}/tools.html`);
    const v = await compare(page, baseline, query);
    const report = formatVerdict(v);
    expect(v, report).toMatchObject({ status: 'fail', code });
    for (const s of shows) expect(report).toContain(s);
    expect(report).not.toContain('tool call:'); // nothing was called
  });
}

test('several changes: the most severe sets the code, and every change is listed', async ({ page }) => {
  const baseline = await capture(page, `${CONTRACT_HOST}/tools.html`);
  const v = await compare(page, baseline, '?description&removed&added');
  const report = formatVerdict(v);
  expect(v, report).toMatchObject({ status: 'fail', code: 'contract/tool-removed', severity: 'high' });
  expect(report).toMatch(/contract\/tool-removed {2}add_to_cart[\s\S]*contract\/description-changed {2}search_products[\s\S]*contract\/tool-added {2}apply_coupon/);
});

test('the matcher passes against the committed snapshot', async ({ page }) => {
  await page.goto(`${CONTRACT_HOST}/tools.html`);
  await expect(page).toMatchToolContracts();
});

test('reads tools in every frame, declarative forms included @chromium-only', async ({ page }) => {
  const snap = await capture(page, `${CONTRACT_HOST}/framed.html`);
  expect(snap.tools.map((t) => t.name)).toEqual(['add_to_cart', 'checkout', 'search_products', 'subscribe']);
});

test('a page with no tools and no snapshot is blocked, never saved empty', async ({ page }) => {
  await page.goto(`${CONTRACT_HOST}/missing.html`);
  const v = await runCheck(contract, defineContractCase({ baseline: null }), page);
  expect(v, formatVerdict(v)).toMatchObject({ status: 'blocked', code: 'setup/no-tools' });
});

test('a page with no tools against an empty saved snapshot is blocked, never passed', async ({ page }) => {
  await page.goto(`${CONTRACT_HOST}/missing.html`);
  const v = await runCheck(contract, defineContractCase({ baseline: { webmcpParityContracts: 1, tools: [] } }), page);
  expect(v, formatVerdict(v)).toMatchObject({ status: 'blocked', code: 'setup/no-tools' });
  expect(formatVerdict(v)).toContain('the saved snapshot holds none either');
});

test('the pass message of a .not matcher escapes the tool name', async ({ page }) => {
  await page.goto(`${CONTRACT_HOST}/tools.html`);
  const always = defineCheck({
    name: 'always-passes',
    apiVersion: 1,
    reasons: { never: { severity: 'low', says: 'never', hint: 'never' } },
    parseCase: (c) => c,
    runCase: async (ctx) => ctx.pass(),
  });
  const result = await matchers.toPassToolCheck.call({ isNot: true } as never, page, always, defineToolCase({ tool: { name: 'x\u001b[2J\nFAKE' } }));
  expect(result.pass).toBe(true);
  expect(result.message()).toBe('Expected the always-passes check to fail, but it passed (tool x\\u001b[2J\\nFAKE).');
});
