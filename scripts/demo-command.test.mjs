// `npx webmcp-parity demo` when the browser cannot start: the last line must name the command that fixes it.
// A stand-in @playwright/test prints what the real one printed on a clean machine, so no browser is needed.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const BIN = fileURLToPath(new URL('../bin/webmcp-parity.mjs', import.meta.url));

/** Runs the demo in a folder whose Playwright only prints `output` and fails. */
function demo(output, ...args) {
  const dir = mkdtempSync(join(tmpdir(), 'webmcp-parity-demo-test-'));
  try {
    const add = (name, files) => {
      const at = join(dir, 'node_modules', name);
      mkdirSync(at, { recursive: true });
      for (const [file, text] of Object.entries(files)) writeFileSync(join(at, file), text);
    };
    add('@playwright/test', {
      'package.json': JSON.stringify({ name: '@playwright/test', exports: { './cli': './cli.js' } }),
      'cli.js': `console.log(${JSON.stringify(output)}); process.exit(1);`,
    });
    add('webmcp-parity', { 'package.json': JSON.stringify({ name: 'webmcp-parity', main: 'index.js' }), 'index.js': '' });
    writeFileSync(join(dir, 'package.json'), '{}');
    const r = spawnSync(process.execPath, [BIN, 'demo', ...args], { cwd: dir, encoding: 'utf8' });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const CHROMIUM_LIBS = 'chrome-headless-shell: error while loading shared libraries: libnspr4.so: cannot open shared object file: No such file or directory';
const FIREFOX_LIBS = '║ Host system is missing dependencies to run browsers. ║\n║ Missing libraries: ║\n║     libgtk-3.so.0 ║';

test('missing system libraries: the next step installs them', () => {
  const chromium = demo(CHROMIUM_LIBS);
  assert.equal(chromium.code, 1);
  assert.match(chromium.out, /Next step: npx playwright install --with-deps chromium/);
  assert.match(demo(FIREFOX_LIBS, '--browser', 'firefox').out, /Next step: npx playwright install --with-deps firefox/);
});

test('missing libraries win over a hint that also names `npx playwright install`', () => {
  const out = demo(`${FIREFOX_LIBS}\n║     sudo npx playwright install-deps ║`).out;
  assert.match(out, /Next step: npx playwright install --with-deps chromium/);
});

test('missing browser: the next step installs the browser', () => {
  assert.match(demo("browserType.launch: Executable doesn't exist at /x").out, /Next step: npx playwright install chromium\n/);
});

test('any other failure points at the first error', () => {
  assert.match(demo('SyntaxError: nope').out, /Next step: read the first error above/);
});

test('--browser=firefox is the same as --browser firefox', () => {
  assert.match(demo('', '--browser=firefox').out, /Running it on firefox/);
  assert.match(demo('', '--browser=safari').out, /--browser is chromium or firefox, not "safari"/);
});
