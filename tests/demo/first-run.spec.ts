// The first run, as a newcomer gets it: `npx webmcp-parity demo` in an empty folder writes the tutorial's
// test (docs/examples/first-red-check.example.ts), runs it red on the broken store, changes one word and
// runs it green. The red report it prints is docs/examples/output/first-red-check.txt, which docs/start.md
// embeds; a stale file fails here. Rewrite it with --update-snapshots and review the diff.
//
// In-repo the folder sits under test-results/, so 'webmcp-parity' resolves to src/ through tsconfig paths.
// The same run against `npm pack` output, from a clean folder, is scripts/pack-smoke.mjs (a CI step).
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'webmcp-parity';

const ROOT = new URL('../../', import.meta.url);
const BIN = fileURLToPath(new URL('bin/webmcp-parity.mjs', ROOT));
const EXAMPLE = new URL('docs/examples/first-red-check.example.ts', ROOT);
const OUTPUT = new URL('docs/examples/output/first-red-check.txt', ROOT);

/** The report the matcher printed: from "Error: <code>" to the end of its "Next step" lines, dedented. */
function reportFrom(out: string): string {
  const lines = out.replace(/\r\n/g, '\n').split('\n');
  const start = lines.findIndex((l) => /^\s*Error: [a-z-]+\/[a-z-]+ /.test(l));
  if (start === -1) return '';
  const blank = lines.findIndex((l, i) => i > start && l.trim() === '');
  const end = blank === -1 ? lines.length : blank;
  const indent = lines[start]!.indexOf('Error: ');
  return `${lines
    .slice(start, end)
    .map((l) => l.slice(indent))
    .join('\n')
    .replace(/^Error: /, '')}\n`;
}

test.setTimeout(180_000);

test('npx webmcp-parity demo: red on broken, one word, green on fixed', async ({ browserName }, testInfo) => {
  const dir = testInfo.outputPath('first-run');
  mkdirSync(dir, { recursive: true });
  // The outer run's worker variables would confuse the inner Playwright run.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(TEST_|PW_|PLAYWRIGHT_)/.test(k)));
  const r = spawnSync(process.execPath, [BIN, 'demo', '--browser', browserName], { cwd: dir, encoding: 'utf8', env, timeout: 170_000 });
  const out = `${r.stdout}${r.stderr}`;
  expect(r.status, out).toBe(0);
  expect(out).toContain('1 failed');
  expect(out).toContain('1 passed');

  const report = reportFrom(out);
  expect(report, out).toMatch(/^effect-parity\/state-diverged /);
  const updating = testInfo.config.updateSnapshots === 'all' || testInfo.config.updateSnapshots === 'changed';
  if (updating && browserName === 'chromium') writeFileSync(OUTPUT, report);
  expect(report, 'docs/examples/output/first-red-check.txt is stale; rerun with --update-snapshots and review the diff').toBe(
    readFileSync(OUTPUT, 'utf8').replace(/\r\n/g, '\n'),
  );

  // The file left behind is the tutorial's file with one word changed.
  const left = readFileSync(`${dir}/webmcp-parity-demo.spec.ts`, 'utf8');
  expect(left).toBe(readFileSync(EXAMPLE, 'utf8').replace(/\r\n/g, '\n').replace("openDemo(page, 'broken')", "openDemo(page, 'fixed')"));
});
