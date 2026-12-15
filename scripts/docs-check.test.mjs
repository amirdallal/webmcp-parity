// docs:check against the real docs tree: clean today, and rule 6 catches a fully embedded page left off
// EMBED_PAGES. Run: node --test "scripts/*.test.mjs"
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkDocs, EMBED_PAGES } from './docs-check.mjs';

test('the docs pass docs:check', () => {
  assert.deepEqual(checkDocs(), []);
});

test('a page whose code is all embedded must be listed in EMBED_PAGES', () => {
  const page = 'docs/guides/contracts.md';
  assert.ok(EMBED_PAGES.has(page));
  EMBED_PAGES.delete(page);
  try {
    const problems = checkDocs();
    assert.deepEqual(problems, [`${page}: every code block is embedded, so add the page to EMBED_PAGES in scripts/docs-check.mjs.`]);
  } finally {
    EMBED_PAGES.add(page);
  }
});

test('a page with a hand-written code block is not required to join', () => {
  // docs/start.md embeds its test and output, but shows shell commands and a one-line edit as plain blocks.
  assert.ok(!EMBED_PAGES.has('docs/start.md'));
  assert.ok(!checkDocs().some((p) => p.startsWith('docs/start.md')));
});
