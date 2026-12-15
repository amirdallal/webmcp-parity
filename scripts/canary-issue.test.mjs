// canary-issue: what counts as a failure, the issue text, and open-vs-update-vs-skip, with a fake gh.
// Run: node --test "scripts/*.test.mjs"
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { clean, collect, failures, fence, fileIssue, repoOf, report, TITLE } from './canary-issue.mjs';

const RED = [
  'Running 8 tests using 2 workers',
  '  1) [canary] › tests/browser/live-api.spec.ts:20:1 › the WebMCP global and registerTool are where the adapter expects them ─────',
  '    Error: WebMCP API moved in chromium 162.0.1.2: document.modelContext is gone.',
  '  2) [canary] › patterns/_runner/patterns.spec.ts:39:3 › partial-update ─────',
  '    Retry #1 ─────',
  '  1 failed',
  '    [canary] › tests/browser/live-api.spec.ts:20:1 › the WebMCP global and registerTool are where the adapter expects them ─────',
  '  1 flaky',
  '    [canary] › patterns/_runner/patterns.spec.ts:39:3 › partial-update ─────',
  '  6 passed (12.0s)',
].join('\n');

function artifacts(files) {
  const dir = mkdtempSync(join(tmpdir(), 'canary-test-'));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

const fakeGh = (open = [], seen = {}) => {
  const calls = [];
  const gh = (args) => {
    calls.push(args.join(' '));
    if (args[1] === 'list') return JSON.stringify(open);
    if (args[1] === 'view') return JSON.stringify(seen);
    return '';
  };
  return { gh, calls };
};

test('all green: nothing to report', () => {
  const dir = artifacts({
    'canary-chrome-beta/outcome.txt': 'success\n',
    'canary-watch/code.txt': '0\n',
    'canary-watch/watch.txt': 'WebMCP watch.\n\nFor information:\n  spec: a commit\n\nNothing new that needs a look.\n',
  });
  assert.equal(failures(collect(dir), ['chrome-beta']).signature, null);
});

test('a failed leg names the test and the browser version; the signature ignores line numbers and run noise', () => {
  const dir = artifacts({
    'canary-playwright-next/outcome.txt': 'failure',
    'canary-playwright-next/version.txt': 'Playwright 1.67.0-next\nbundled Chromium 162.0.1.2',
    'canary-playwright-next/output.txt': RED,
  });
  const found = failures(collect(dir));
  assert.equal(found.problems[0].heading, 'playwright-next: tests failed');
  // The flaky test (passed on a retry) is not a failure, and does not enter the signature.
  assert.deepEqual(found.problems[0].lines, [
    'playwright-next [canary] › tests/browser/live-api.spec.ts › the WebMCP global and registerTool are where the adapter expects them',
  ]);
  const body = report(found, 'https://example.test/run/1');
  assert.match(body, /bundled Chromium 162\.0\.1\.2/);
  assert.match(body, /<!-- canary-signature: [0-9a-f]{16} -->/);
  const moved = artifacts({
    'canary-playwright-next/outcome.txt': 'failure',
    'canary-playwright-next/output.txt': RED.replaceAll(':20:1', ':22:1').replace('2 workers', '4 workers').replaceAll('─────', '──').replace('  1 flaky\n    [canary] › patterns/_runner/patterns.spec.ts:39:3 › partial-update ──\n', ''),
  });
  assert.equal(failures(collect(moved)).signature, found.signature);
});

test('a leg with no artifact, or no output, is reported as failing before the tests ran', () => {
  const found = failures(collect(artifacts({ 'canary-playwright-latest/outcome.txt': 'skipped' })), ['playwright-latest', 'chrome-beta']);
  assert.deepEqual(found.problems.map((p) => p.heading), ['chrome-beta: no results', 'playwright-latest: did not finish (skipped)']);
});

test('the watcher: exit 10, or warnings at exit 0, is reported; "For information" alone is not', () => {
  const warn = 'WebMCP watch.\n\nWarnings (5 of 6 sources read cleanly):\n  chrome: parser found nothing\n\nNothing new that needs a look.\n';
  const found = failures(collect(artifacts({ 'canary-watch/code.txt': '0', 'canary-watch/watch.txt': warn })));
  assert.deepEqual(found.problems[0].lines, ['watch chrome: parser found nothing']);
  const news = 'WebMCP watch.\n\nNew, needs a look:\n  Chrome 161: Rename registerTool, https://x.test\n';
  assert.equal(failures(collect(artifacts({ 'canary-watch/code.txt': '10', 'canary-watch/watch.txt': news }))).problems.length, 1);
});

test('page text cannot break out of its fence or restyle the issue', () => {
  const bidi = String.fromCodePoint(0x202e);
  assert.equal(clean(`a\u001b[31mred\u001b[0m\u0007${bidi}b\r\nc`), 'aredb\nc');
  const f = fence('``` not the end');
  assert.ok(f.startsWith('````text\n') && f.endsWith('\n````'));
});

test('the body fits an issue, and every fence stays closed', () => {
  const lines = `${'y'.repeat(900)}\n`.repeat(200);
  const huge = artifacts(Object.fromEntries(['a', 'b', 'c', 'd'].flatMap((l) => [[`canary-${l}/outcome.txt`, 'failure'], [`canary-${l}/output.txt`, lines]])));
  const body = report(failures(collect(huge)), '');
  assert.ok(body.length <= 60_000);
  assert.equal((body.match(/^```text$/gm) ?? []).length, 4);
  assert.equal((body.match(/^```$/gm) ?? []).length, 4);
});

test('a watcher that uploaded nothing is reported when the workflow expects it', () => {
  const dir = artifacts({ 'canary-chrome-beta/outcome.txt': 'success' });
  assert.equal(failures(collect(dir), ['chrome-beta']).signature, null);
  assert.deepEqual(failures(collect(dir), ['chrome-beta'], true).problems.map((p) => p.heading), ['WebMCP watcher: no results']);
});

test('no open canary issue: opens one; one already open: comments; same failure again: adds nothing', () => {
  const opened = fakeGh([{ number: 3, title: 'Something else' }]);
  assert.match(fileIssue({ repo: 'o/r', body: 'b', signature: 'abc', gh: opened.gh }), /opened/);
  assert.ok(opened.calls.some((c) => c.startsWith(`issue create --repo o/r --title ${TITLE} --body-file `)));
  assert.ok(opened.calls[0].includes('--author app/github-actions'));

  const updated = fakeGh([{ number: 7, title: TITLE }], { body: '<!-- canary-signature: old -->', comments: [] });
  assert.equal(fileIssue({ repo: 'o/r', body: 'b', signature: 'abc', gh: updated.gh }), 'commented on issue #7');
  assert.ok(updated.calls.at(-1).startsWith('issue comment 7 --repo o/r --body-file '));

  const same = fakeGh([{ number: 7, title: TITLE }], { body: 'x', comments: [{ body: '<!-- canary-signature: abc -->' }] });
  assert.match(fileIssue({ repo: 'o/r', body: 'b', signature: 'abc', gh: same.gh }), /already reports/);
  assert.ok(!same.calls.some((c) => c.startsWith('issue comment') || c.startsWith('issue create')));
});

test('files issues only in the repository the workflow runs in', () => {
  assert.equal(repoOf('', 'owner/webmcp-parity'), 'owner/webmcp-parity');
  assert.throws(() => repoOf('someone/else', 'owner/webmcp-parity'), /refusing/);
  assert.throws(() => repoOf('', undefined), /GITHUB_REPOSITORY/);
});
