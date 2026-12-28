// The paths a contract report prints, in a project that keeps its tests in a subfolder (`testDir: 'tests'`):
// they start from the folder the command ran in, so the file can be opened and the update command pasted.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { expect, test } from 'webmcp-parity';

const CLI = createRequire(import.meta.url).resolve('@playwright/test/cli');

const SPEC = `import { test, expect } from 'webmcp-parity';
import { openDemo } from 'webmcp-parity/demo';
test('tools', async ({ page }) => {
  await openDemo(page, 'fixed');
  await expect(page).toMatchToolContracts({ name: 'shop' });
});
`;

test('paths in a contract report start from the folder the command ran in', async ({ browserName }, testInfo) => {
  test.setTimeout(200_000);
  const dir = testInfo.outputPath('project');
  mkdirSync(join(dir, 'tests'), { recursive: true });
  const spec = join(dir, 'tests', 'contracts.spec.ts');
  writeFileSync(spec, SPEC);
  // Its own outputDir: the default is this repo's test-results/, which Playwright empties, and we are in it.
  writeFileSync(
    join(dir, 'playwright.config.ts'),
    `export default { testDir: 'tests', outputDir: 'out', reporter: 'line', projects: [{ name: 'p', use: { browserName: '${browserName}' } }] };\n`,
  );
  // The outer run's worker variables would confuse the inner Playwright run.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(TEST_|PW_|PLAYWRIGHT_(?!BROWSERS_PATH))/.test(k)));
  const run = () => {
    const r = spawnSync(process.execPath, [CLI, 'test'], { cwd: dir, encoding: 'utf8', env: { ...env, FORCE_COLOR: '0' }, timeout: 90_000 });
    return `${r.stdout}${r.stderr}`;
  };

  const snapshot = 'tests/contracts.spec.ts-snapshots/shop-p.json';
  expect(run()).toContain(`No saved tool contracts at ${snapshot}`);
  expect(existsSync(join(dir, snapshot))).toBe(true);

  writeFileSync(join(dir, snapshot), '{ "webmcpParityContracts": 1, "tools": [] }\n');
  const red = run();
  expect(red).toContain(`saved snapshot: ${snapshot}`);
  expect(red).toContain('npx playwright test tests/contracts.spec.ts --update-snapshots');
});
