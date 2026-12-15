import { defineConfig, devices } from '@playwright/test';

// No WebMCP launch flags here on purpose: `test` from 'webmcp-parity' sets them per browser, and this
// config proves it (a user writes zero config). Projects:
//   unit      pure functions, no browser
//   chromium  adapter browser tests + the pattern catalogue (bundled Chromium headless shell)
//   firefox   the same, minus @chromium-only tests (Firefox 162: imperative tools, main frame only)
//   docs      the docs examples (docs/examples/*.spec.ts) on bundled Chromium
export default defineConfig({
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: [[process.env.CI ? 'line' : 'list'], ['./patterns/_runner/reporter.ts']],
  projects: [
    { name: 'unit', testDir: './tests/unit' },
    {
      name: 'chromium',
      testDir: '.',
      testMatch: ['patterns/_runner/patterns.spec.ts', 'tests/browser/**/*.spec.ts', 'tests/demo/**/*.spec.ts'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      testDir: '.',
      testMatch: ['patterns/_runner/patterns.spec.ts', 'tests/browser/**/*.spec.ts', 'tests/demo/**/*.spec.ts'],
      grepInvert: /@chromium-only/,
      use: { ...devices['Desktop Firefox'] },
    },
    // Every code block in docs/guides and docs/explanation is a region of one of these specs.
    { name: 'docs', testDir: './docs/examples', use: { ...devices['Desktop Chrome'] } },
    // The same docs examples on bundled Firefox. Every example page registers imperative tools, which
    // Firefox 162 lists; a test that cannot run there says why in its own test.skip.
    { name: 'docs-firefox', testDir: './docs/examples', grepInvert: /@chromium-only/, use: { ...devices['Desktop Firefox'] } },
    // The weekly canary (.github/workflows/canary.yml) only: the live API probe and the pattern catalogue on
    // a newer Chromium, or a Chrome channel such as chrome-beta. Absent unless WEBMCP_CANARY is set.
    ...(process.env.WEBMCP_CANARY
      ? [
          {
            name: 'canary',
            testDir: '.',
            testMatch: ['patterns/_runner/patterns.spec.ts', 'tests/browser/live-api.spec.ts'],
            use: { ...devices['Desktop Chrome'], channel: process.env.WEBMCP_CANARY_CHANNEL || undefined },
          },
        ]
      : []),
  ],
});
