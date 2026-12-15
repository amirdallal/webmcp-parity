// Runs honest-result.example.ts the way the result-honesty recording does (docs/media/demo-result-honesty.gif,
// made by `npm run demo:record:honesty`): `playwright test` on the example as written, which must fail with
// result-honesty/claim-not-shown, then with 'broken' changed to 'fixed', which must pass. CI runs it on both
// browsers, so the example in the recording keeps working.
//
// The folder sits under test-results/, so 'webmcp-parity' resolves to src/ through tsconfig paths.
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'webmcp-parity';

const at = (name: string) => fileURLToPath(new URL(name, import.meta.url));
const CLI = createRequire(import.meta.url).resolve('@playwright/test/cli');
const EXAMPLE = readFileSync(at('honest-result.example.ts'), 'utf8').replace(/\r\n/g, '\n');

/** One `playwright test` run of `source` in its own folder, on the outer test's browser. */
function run(dir: string, source: string, browserName: string) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'honest-result.spec.ts'), source);
  copyFileSync(at('honest-shop.ts'), join(dir, 'honest-shop.ts'));
  const config = { testDir: dir, outputDir: join(dir, 'test-results'), projects: [{ name: browserName, use: { browserName } }] };
  writeFileSync(join(dir, 'run.config.mjs'), `export default ${JSON.stringify(config)};\n`);
  // The outer run's worker variables would confuse the inner Playwright run.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(TEST_|PW_|PLAYWRIGHT_)/.test(k)));
  const args = [CLI, 'test', '--config', join(dir, 'run.config.mjs'), '--reporter=list', '--workers=1'];
  const r = spawnSync(process.execPath, args, { cwd: dir, encoding: 'utf8', env: { ...env, FORCE_COLOR: '0' }, timeout: 120_000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

test.setTimeout(240_000);

test('the result-honesty recording: red with claim-not-shown on broken, green on fixed', async ({ browserName }, testInfo) => {
  // The recorder changes the one word 'broken'; a second one would change the wrong place.
  expect(EXAMPLE.split('broken').length - 1, 'the example says broken exactly once').toBe(1);

  const red = run(testInfo.outputPath('red'), EXAMPLE, browserName);
  expect(red.status, red.out).not.toBe(0);
  expect(red.out).toContain('result-honesty/claim-not-shown');
  expect(red.out).toContain('1 failed');

  const green = run(testInfo.outputPath('green'), EXAMPLE.replace('broken', 'fixed'), browserName);
  expect(green.status, green.out).toBe(0);
  expect(green.out).toContain('1 passed');
});
