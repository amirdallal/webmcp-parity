#!/usr/bin/env node
// `npx webmcp-parity demo`: the first run. Writes the tutorial's test into this folder as
// webmcp-parity-demo.spec.ts, runs it on the broken demo store (red), changes one word to 'fixed',
// and runs it again (green). Plain JS on purpose: it runs before anything is compiled.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const FILE = 'webmcp-parity-demo.spec.ts';
const RED_CODE = 'effect-parity/state-diverged';
const BROKEN = "openDemo(page, 'broken')";
const FIXED = "openDemo(page, 'fixed')";
const USAGE = `Usage: npx webmcp-parity demo [--browser chromium|firefox]

Writes ${FILE} into this folder, runs it on the demo store's broken variant (red),
changes one word to 'fixed', and runs it again (green).`;

const say = (line = '') => process.stdout.write(`${line}\n`);
class Stop extends Error {}
/** Ends the demo with a message. Thrown, so the temp folder is still removed. */
const fail = (lines) => {
  throw new Stop(lines.join('\n'));
};
process.on('uncaughtException', (err) => {
  process.stderr.write(err instanceof Stop ? `\n${err.message}\n` : `${err.stack}\n`);
  process.exit(1);
});

// `--browser=firefox` reads the same as `--browser firefox`.
const args = process.argv.slice(2).flatMap((a) => (a.startsWith('--browser=') ? ['--browser', a.slice('--browser='.length)] : [a]));
if (args[0] !== 'demo' || args.includes('--help') || args.includes('-h')) {
  say(USAGE);
  process.exit(args[0] === 'demo' || args.includes('--help') || args.includes('-h') ? 0 : 1);
}
const bi = args.indexOf('--browser');
const browser = bi === -1 ? 'chromium' : args[bi + 1];
if (browser !== 'chromium' && browser !== 'firefox') fail([`--browser is chromium or firefox, not ${JSON.stringify(browser)}.`]);

const cwd = process.cwd();
const template = readFileSync(new URL('../docs/examples/first-red-check.example.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const target = join(cwd, FILE);
if (existsSync(target)) {
  const have = readFileSync(target, 'utf8').replace(/\r\n/g, '\n');
  if (have !== template && have !== template.replace(BROKEN, FIXED)) {
    fail([`${FILE} already exists here and is not the demo's file, so it was left alone.`, 'Next step: run the demo in another folder, or rename that file.']);
  }
}

// The test imports both packages from this folder, so both must be installed here (not only in npx's cache).
const local = createRequire(join(cwd, 'package.json'));
const installed = (name) => {
  try {
    return local.resolve(name);
  } catch (err) {
    // Only "no such package" counts. A package found but not built (this repo, before a build) still runs.
    return String(err?.message).includes(`'${name}'`) ? undefined : name;
  }
};
const cli = installed('@playwright/test/cli');
if (!cli || !installed('webmcp-parity')) {
  fail([`${cli ? 'webmcp-parity' : '@playwright/test'} is not installed in this folder.`, 'Next step: npm i -D webmcp-parity @playwright/test']);
}

// A config of our own, outside the folder, so the user's playwright.config (if any) is not touched.
const dir = mkdtempSync(join(tmpdir(), 'webmcp-parity-demo-'));
const config = join(dir, 'demo.config.mjs');
writeFileSync(
  config,
  `export default ${JSON.stringify({
    testDir: cwd,
    testMatch: FILE,
    // Playwright empties outputDir first: a folder of our own, so the project's own results stay.
    outputDir: join(cwd, 'test-results', 'webmcp-parity-demo'),
    reporter: 'list',
    workers: 1,
    projects: [{ name: browser, use: { browserName: browser } }],
  })};\n`,
);

function run() {
  const r = spawnSync(process.execPath, [cli, 'test', '--config', config], { cwd, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } });
  return { code: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

try {
  say(`1. Wrote ${FILE}: the six-line test from the tutorial. It opens the demo store's broken variant.`);
  writeFileSync(target, template);
  say(`   Running it on ${browser}...`);
  const red = run();
  process.stdout.write(red.out);
  if (red.code === 0 || !red.out.includes(RED_CODE)) {
    // Libraries first: Playwright's message about them can also name `npx playwright install`.
    const next = /cannot open shared object file|Host system is missing dependencies/.test(red.out)
      ? `npx playwright install --with-deps ${browser}\nThe browser needs Linux system libraries that are not installed. The command asks for sudo if you are not root.`
      : /Executable doesn't exist|npx playwright install/.test(red.out)
        ? `npx playwright install ${browser}`
        : 'read the first error above; it names what is missing.';
    fail([
      red.code === 0
        ? 'The broken store passed, so the demo did not show the mismatch. Please report this as a bug.'
        : `The test did not fail with ${RED_CODE}, so it did not reach the check (see the output above).`,
      `Next step: ${next}`,
    ]);
  }
  say('');
  say(`   Red, as expected: the tool added the out-of-stock mug; the button refused it (${RED_CODE}).`);
  say('');
  say(`2. Changing one word in ${FILE}: ${BROKEN}  ->  ${FIXED}`);
  writeFileSync(target, template.replace(BROKEN, FIXED));
  const green = run();
  process.stdout.write(green.out);
  if (green.code !== 0) fail(['The fixed store did not pass. Please report this as a bug, with the output above.']);
  say('');
  say('   Green: the tool and the button now call the same function, so both check stock.');
  say('');
  say(`Next: point the same check at your own page. ${FILE} stays here for you to edit.`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
