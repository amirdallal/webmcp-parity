// The `test` users import instead of @playwright/test's. It switches WebMCP on for each browser, so a
// user writes no config, and attaches the webmcpParity option to every browser context.
import { test as base, type LaunchOptions } from '@playwright/test';
import { attachSettings } from '../core/settings.js';
import type { ParitySettings } from '../core/types.js';

/** Chromium's switch for WebMCP (Chromium 160 has WebMCP behind this flag). */
export const CHROMIUM_FEATURE = 'WebMCP';
/** Firefox's two preferences for WebMCP (Firefox 162: imperative tools only). */
export const FIREFOX_PREFS = { 'dom.modelcontext.enabled': true, 'dom.modelcontext.testing.enabled': true } as const;

/** Adds the WebMCP switch to launch options, keeping everything the user set. */
export function withWebMCP(browserName: string, options: LaunchOptions = {}): LaunchOptions {
  if (browserName === 'chromium') {
    const args = [...(options.args ?? [])];
    const i = args.findIndex((a) => a.startsWith('--enable-features='));
    if (i === -1) args.push(`--enable-features=${CHROMIUM_FEATURE}`);
    else if (!args[i]!.slice('--enable-features='.length).split(',').includes(CHROMIUM_FEATURE)) args[i] += `,${CHROMIUM_FEATURE}`;
    return { ...options, args };
  }
  if (browserName === 'firefox') {
    return { ...options, firefoxUserPrefs: { ...FIREFOX_PREFS, ...(options.firefoxUserPrefs ?? {}) } };
  }
  return options; // WebKit has no WebMCP; the checks say so when they run.
}

export type WebMCPParityFixtures = {
  /** Settings for every check in the test. See {@link ParitySettings}. */
  webmcpParity: ParitySettings;
};

export const test = base.extend<WebMCPParityFixtures>({
  webmcpParity: [{}, { option: true }],
  launchOptions: [
    async ({ launchOptions, browserName }, use) => {
      await use(withWebMCP(browserName, launchOptions));
    },
    { scope: 'worker' },
  ],
  context: async ({ context, webmcpParity }, use) => {
    attachSettings(context, webmcpParity);
    await use(context);
  },
});
