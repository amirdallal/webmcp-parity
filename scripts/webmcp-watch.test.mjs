// Unit tests for the WebMCP watcher. No network: every page comes from scripts/fixtures/.
// Run: node --test "scripts/*.test.mjs" (CI runs this; `node --test scripts/` fails on Node 21+)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXIT, fetchText, run } from './webmcp-watch.mjs';
import { SOURCES, cleanText, safeId } from './webmcp-watch-sources.mjs';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const source = (key) => SOURCES.find((s) => s.key === key);
const fixture = (key) => readFile(join(FIXTURES, source(key).fixture), 'utf8');

async function sandbox() {
  const dir = await mkdtemp(join(tmpdir(), 'webmcp-watch-'));
  await cp(FIXTURES, join(dir, 'fixtures'), { recursive: true });
  return { dir, fixtures: join(dir, 'fixtures'), statePath: join(dir, 'state.json'), done: () => rm(dir, { recursive: true, force: true }) };
}

async function runQuiet(opts) {
  const lines = [];
  const code = await run({ ...opts, print: (l) => lines.push(l), now: new Date('2026-12-14T12:00:00Z') });
  return { code, out: lines.join('\n') };
}

test('Chrome parser reads every version and change heading', async () => {
  const items = source('chrome').parse(await fixture('chrome'));
  assert.equal(items['chrome-152#navigator-modelcontext-removed'].t, 'Remove navigator.modelContext');
  assert.equal(items['chrome-160#waitfortoolsuntil'].t, 'Add waitForToolsUntil method to document.modelContext');
  assert.equal(Object.keys(items).filter((k) => !k.includes('#')).length, 12, 'Chrome 147-160 minus 157 and 158');
  assert.equal(Object.keys(items).filter((k) => k.includes('#')).length, 16);
});

test('Playwright parsers read bundled browsers, methods and result fields', async () => {
  const notes = source('playwright-notes').parse(await fixture('playwright-notes'));
  assert.deepEqual(notes['version-166'], { t: 'Version 1.66', v: 'Chromium 160.0.8195.19, Firefox 162.0' });
  assert.equal(notes['version-164'].v, 'Chromium 156.0.8078.4, Firefox 157.0');
  const api = source('playwright-api').parse(await fixture('playwright-api'));
  assert.deepEqual(api['web-mcp-call-tool'], { t: 'callTool', v: 'Added in v1.64' });
  assert.ok(api['web-mcp-tools:consequential']);
  assert.equal(api['web-mcp-tools:outputSchema'], undefined);
});

test('spec, implementation-status and Firefox parsers', async () => {
  const commits = source('spec-commits').parse(await fixture('spec-commits'));
  assert.equal(Object.keys(commits).length, 20);
  assert.ok(Object.keys(commits).every((k) => /^[0-9a-f]{40}$/.test(k)));
  const status = source('implementation-status').parse(await fixture('implementation-status'));
  assert.equal(status.firefox.t, 'Firefox');
  const bugs = source('firefox').parse(await fixture('firefox'));
  assert.deepEqual(bugs['2018320'], { t: 'Add implementation of the content-process only version of imperative WebMCP', v: 'RESOLVED FIXED 150 Branch' });
  assert.equal(bugs['2019743'].v, 'NEW');
});

test('first run is a baseline, then nothing is new (exit 0)', async () => {
  const s = await sandbox();
  try {
    const first = await runQuiet({ fixtures: s.fixtures, statePath: s.statePath, update: true });
    assert.equal(first.code, EXIT.NOTHING_NEW);
    assert.match(first.out, /chrome: first run, baseline of 28 entries/);
    const second = await runQuiet({ fixtures: s.fixtures, statePath: s.statePath });
    assert.equal(second.code, EXIT.NOTHING_NEW);
    assert.match(second.out, /Nothing new that needs a look/);
  } finally {
    await s.done();
  }
});

test('a new Chrome heading is reported with exit 10, and only --update saves it', async () => {
  const s = await sandbox();
  try {
    await runQuiet({ fixtures: s.fixtures, statePath: s.statePath, update: true });
    const file = join(s.fixtures, source('chrome').fixture);
    const html = await readFile(file, 'utf8');
    await writeFile(file, html.replace('<article>', '<article>\n<h2 id="chrome-999">Chrome 999</h2>\n<h3 id="registertool-renamed">registerTool renamed</h3>'));
    const seen = await runQuiet({ fixtures: s.fixtures, statePath: s.statePath });
    assert.equal(seen.code, EXIT.NEW);
    assert.match(seen.out, /Chrome 999: registerTool renamed, https:\/\/developer\.chrome\.com\/docs\/ai\/webmcp\/updates#registertool-renamed/);
    assert.doesNotMatch(seen.out, /new version section/, 'the section line is folded into its change line');
    assert.equal((await runQuiet({ fixtures: s.fixtures, statePath: s.statePath })).code, EXIT.NEW, 'state not written without --update');
    await runQuiet({ fixtures: s.fixtures, statePath: s.statePath, update: true });
    assert.equal((await runQuiet({ fixtures: s.fixtures, statePath: s.statePath })).code, EXIT.NOTHING_NEW);
  } finally {
    await s.done();
  }
});

test('a Firefox status change and a Playwright Chromium bump are reported', async () => {
  const s = await sandbox();
  try {
    await runQuiet({ fixtures: s.fixtures, statePath: s.statePath, update: true });
    const bugsFile = join(s.fixtures, source('firefox').fixture);
    const bugs = JSON.parse(await readFile(bugsFile, 'utf8'));
    Object.assign(bugs.bugs.find((b) => b.id === 2019743), { status: 'RESOLVED', resolution: 'FIXED', target_milestone: '165 Branch' });
    await writeFile(bugsFile, JSON.stringify(bugs));
    const notesFile = join(s.fixtures, source('playwright-notes').fixture);
    const notes = await readFile(notesFile, 'utf8');
    await writeFile(notesFile, notes.replace('<article>', '<article>\n<h2 id=version-167>Version 1.67</h2>\n<ul><li>Chromium 160.0.1.2</li><li>Mozilla Firefox 163.0</li></ul>'));
    const { code, out } = await runQuiet({ fixtures: s.fixtures, statePath: s.statePath });
    assert.equal(code, EXIT.NEW);
    assert.match(out, /Firefox: bug 2019743 "Allow iframes to register WebMCP tools" \(RESOLVED FIXED 165 Branch\) \(was: NEW\)/);
    assert.match(out, /Playwright 1\.67: bundles Chromium 160\.0\.1\.2, Firefox 163\.0/);
  } finally {
    await s.done();
  }
});

test('spec commits are information only: printed, exit stays 0', async () => {
  const s = await sandbox();
  try {
    await runQuiet({ fixtures: s.fixtures, statePath: s.statePath, update: true });
    const file = join(s.fixtures, source('spec-commits').fixture);
    const xml = await readFile(file, 'utf8');
    const entry = `<entry><id>tag:github.com,2008:Grit::Commit/${'a'.repeat(40)}</id><title>Rename registerTool</title></entry>`;
    await writeFile(file, xml.replace('<entry>', `${entry}\n<entry>`));
    const { code, out } = await runQuiet({ fixtures: s.fixtures, statePath: s.statePath });
    assert.equal(code, EXIT.NOTHING_NEW);
    assert.match(out, /For information:\n {2}Spec: Rename registerTool, https:\/\/github\.com\/webmachinelearning\/webmcp\/commit\/a{40}/);
  } finally {
    await s.done();
  }
});

test('one source down is a warning and keeps its state; a broken parse is flagged and not saved', async () => {
  const s = await sandbox();
  try {
    await runQuiet({ fixtures: s.fixtures, statePath: s.statePath, update: true });
    const saved = JSON.parse(await readFile(s.statePath, 'utf8'));
    await rm(join(s.fixtures, source('playwright-api').fixture));
    await writeFile(join(s.fixtures, source('chrome').fixture), '<html><body>redesigned page</body></html>');
    const { code, out } = await runQuiet({ fixtures: s.fixtures, statePath: s.statePath, update: true });
    assert.equal(code, EXIT.NOTHING_NEW);
    assert.match(out, /playwright-api: could not read/);
    assert.match(out, /chrome: parser found nothing/);
    assert.match(out, /Warnings \(4 of 6 sources read cleanly\)/);
    const after = JSON.parse(await readFile(s.statePath, 'utf8'));
    assert.deepEqual(after.sources.chrome, saved.sources.chrome);
    assert.deepEqual(after.sources['playwright-api'], saved.sources['playwright-api']);
  } finally {
    await s.done();
  }
});

test('a pruned canary entry is a note, not a blind spot: the diff still runs', async () => {
  const s = await sandbox();
  try {
    await runQuiet({ fixtures: s.fixtures, statePath: s.statePath, update: true });
    const file = join(s.fixtures, source('chrome').fixture);
    const html = await readFile(file, 'utf8');
    await writeFile(file, html.replace(/<h2 id="chrome-152"[\s\S]*?(?=<h2 id="chrome-151")/, ''));
    const { code, out } = await runQuiet({ fixtures: s.fixtures, statePath: s.statePath, update: true });
    assert.equal(code, EXIT.NEW);
    assert.match(out, /REMOVED Chrome 152: Remove navigator\.modelContext/);
    assert.match(out, /long-standing entry "chrome-152" is gone/);
    const next = await runQuiet({ fixtures: s.fixtures, statePath: s.statePath });
    assert.equal(next.code, EXIT.NOTHING_NEW);
    assert.doesNotMatch(next.out, /chrome-152/, 'once saved, the note does not repeat');
  } finally {
    await s.done();
  }
});

test('every source failing exits 1', async () => {
  const s = await sandbox();
  try {
    await rm(s.fixtures, { recursive: true });
    const { code, out } = await runQuiet({ fixtures: s.fixtures, statePath: s.statePath });
    assert.equal(code, EXIT.ALL_FAILED);
    assert.match(out, /0 of 6 sources read cleanly/);
  } finally {
    await s.done();
  }
});

test('fetched text is data: control characters stripped, ids sanitized, redirects not followed', async () => {
  assert.equal(cleanText('<b>a</b>\u001b[31mred‮&lt;x&gt;'), 'a [31mred <x>');
  assert.equal(safeId('ok-id_1'), 'ok-id_1');
  assert.equal(safeId('x" onclick="y'), '');
  const items = source('chrome').parse('<h2 id="chrome-161">Chrome 161</h2><h3 id="javascript:alert(1)">Bad</h3>');
  assert.deepEqual(Object.keys(items), ['chrome-161']);
  const moved = async () => new Response('', { status: 301, headers: { location: 'https://elsewhere.test/\u001b[2J' } });
  await assert.rejects(fetchText('https://example.test/', moved), /source moved \(HTTP 301 to https:\/\/elsewhere\.test\/ \[2J\)/);
});
