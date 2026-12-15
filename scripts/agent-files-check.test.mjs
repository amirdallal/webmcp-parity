// Unit tests for the agent-file check. Run: node --test scripts/agent-files-check.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkText, fillBlocks, generatedBlocks, run } from './agent-files-check.mjs';
import { exportedNames, readSource } from './agent-files-source.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readSource(ROOT);
const scripts = { 'test:unit': '' };
const check = (text, file = 'SKILL-test.md') => checkText(file, text, src, scripts);

test('the committed agent files pass', () => {
  assert.deepEqual(run(ROOT), []);
});

test('exports that point at the dist/ build are read from their src/ source', () => {
  assert.ok(src.entries.get('webmcp-parity/demo')?.has('openDemo'), 'webmcp-parity/demo exports openDemo');
  assert.match(check("import { openDemoStore } from 'webmcp-parity/demo';").join('\n'), /`openDemoStore` is not exported/);
});

test('reads the real public API: matchers, exports and reason codes', () => {
  assert.ok(src.entries.get('webmcp-parity').has('defineToolCase'));
  assert.ok(src.matchers.has('toHaveToolParity'));
  assert.ok(src.codes.has('effect-parity/state-diverged'));
  assert.ok(src.codes.has('setup/webmcp-off'));
});

test('an import of a name the package does not export is red', () => {
  const out = check("```ts\nimport { test, defineParityCase } from 'webmcp-parity';\n```\n");
  assert.ok(out.some((l) => /`defineParityCase` is not exported by 'webmcp-parity'/.test(l)), out.join('\n'));
  assert.ok(!out.some((l) => /`test`/.test(l)), 'a real export is not reported');
});

test('an import from a subpath package.json does not offer is red', () => {
  assert.match(check("import { x } from 'webmcp-parity/nowhere';")[0], /does not offer/);
});

test('an invented matcher is red, a real one is not', () => {
  assert.equal(check('`expect(page).toHaveToolParity(c)`').length, 0);
  assert.match(check('`expect(page).toMatchToolSnapshot(c)`')[0], /matcher `toMatchToolSnapshot` does not exist/);
});

test('an API-shaped name written as code must be exported; method calls and prose are ignored', () => {
  assert.match(check('Call `defineParity(...)` first.')[0], /`defineParity` looks like part of the API/);
  assert.match(check('```ts\nconst v = await runParity(c);\n```\n')[0], /`runParity`/);
  assert.equal(check('```ts\nawait ctx.runUi(page);\n```\n').length, 0);
  assert.equal(check('Prose may say defineSomething without code marks.').length, 0);
  assert.equal(check('Chromium reports `OperationError`.').length, 0);
});

test('internal repo exports are allowed in AGENTS.md only', () => {
  assert.equal(check('See `REGISTRATION_LINE`.', 'AGENTS.md').length, 0);
  assert.equal(check('See `REGISTRATION_LINE`.').length, 1);
});

test('an unknown reason code of a real check is red; paths are not codes', () => {
  assert.match(check('Fails with `effect-parity/state-differs`.')[0], /reason code `effect-parity\/state-differs`/);
  assert.equal(check('See patterns/stock-check-skipped/ and src/checks/effect-parity.ts.').length, 0);
  assert.equal(check('Fails with `result-honesty/value-differs` or setup/webmcp-off.').length, 0);
});

test('an npm script that does not exist is red', () => {
  assert.equal(check('`npm run test:unit`').length, 0);
  assert.match(check('`npm run test:all`')[0], /`npm run test:all` is not a script/);
});

test('a stale generated block is red, and fillBlocks repairs it', () => {
  const stale = '<!-- generated:reasons start -->\n| old |\n<!-- generated:reasons end -->\n';
  assert.match(check(stale)[0], /generated reasons block is stale/);
  assert.equal(check(fillBlocks(stale, generatedBlocks(src))).length, 0);
  const empty = '<!-- generated:exports start -->\n<!-- generated:exports end -->\n';
  assert.match(fillBlocks(empty, generatedBlocks(src)), /`defineToolCase`/);
});

test('SKILL.md front matter follows the Agent Skills rules', () => {
  const file = 'skills/webmcp-parity/SKILL.md';
  const ok = '---\nname: webmcp-parity\ndescription: Use it when a page has WebMCP tools.\n---\n# x\n';
  assert.equal(checkText(file, ok, src, scripts).length, 0);
  assert.match(checkText(file, ok.replace('webmcp-parity', 'Claude_Parity'), src, scripts)[0], /front matter name/);
  assert.match(checkText(file, ok.replace(/description: .*/, `description: ${'x'.repeat(1025)}`), src, scripts)[0], /description/);
  assert.match(checkText(file, ok + 'y'.repeat(20001), src, scripts)[0], /body is/);
});

test('names the review found missing are now red', () => {
  const hits = (text) => check(text).join('\n');
  assert.match(hits('`expect(page).toMatchContractSnapshot()`'), /toMatchContractSnapshot/);
  assert.match(hits('```ts\nawait expect(page).not.toMatchSnapshotOfTools(c);\n```\n'), /toMatchSnapshotOfTools/);
  assert.match(hits('Call `createToolCase()`.'), /createToolCase/);
  assert.match(hits('Fails with `parity/state-diverged`.'), /names no real check/);
  assert.match(hits("```ts\nimport parity from 'webmcp-parity';\n```\n"), /has no default export/);
  assert.match(hits('```ts\ntest.use({ webmcpParity: { settleMs: 5, toolTimeoutMs: 1 } });\n```\n'), /`settleMs` is not a field of the settings/);
  assert.match(hits('```ts\nconst c = defineToolCase({ tool: { name: "x" }, expectChange: false });\n```\n'), /`expectChange` is not a field of a case/);
});

test('real members, Playwright matchers and env vars are not red', () => {
  assert.deepEqual(check('A check implements `runCase(ctx, theCase)` and `parseCase`.'), []);
  assert.deepEqual(check('```ts\nawait expect(page.getByText("x")).toHaveText("y");\n```\n'), []);
  assert.deepEqual(check('Playwright throws `TimeoutError`; set `PW_TEST_HTML_REPORT_OPEN`.'), []);
  assert.deepEqual(check('```ts\ndefineToolCase({ tool: { name: "a", input: { qty: 1 } }, ui, state: async (page) => ({ n: 1 }) });\ntest.use({ webmcpParity: { reset, settle: { quietMs: 700 } } });\n```\n'), []);
});

test('a renamed export turns the real agent files red', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agent-files-'));
  try {
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'webmcp-parity', exports: { '.': './src/index.ts' } }));
    writeFileSync(join(dir, 'src/index.ts'), "export { test, expect, defineCase as renamed, type ToolCase } from './x.js';\nexport const CHROMIUM_FEATURE = 'x';\n");
    const names = exportedNames(join(dir, 'src/index.ts'));
    assert.deepEqual([...names].sort(), ['CHROMIUM_FEATURE', 'ToolCase', 'expect', 'renamed', 'test']);
    const out = checkText('x.md', "import { defineToolCase } from 'webmcp-parity';", readSource(dir), {});
    assert.match(out[0], /`defineToolCase` is not exported/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
