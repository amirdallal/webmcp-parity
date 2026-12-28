# Run it in CI

## Enable WebMCP

WebMCP is an experimental browser feature, off by default. `test` from `webmcp-parity` switches it on for you,
so with it you need no browser settings at all:

```ts
import { test, expect, defineToolCase } from 'webmcp-parity';
```

If you launch browsers yourself (your own fixture, or plain `@playwright/test`), use these settings. They are
what `test` applies, and what CI proves:

| Browser (Playwright 1.66.0) | Setting | Where the page finds the API | Proven in CI |
|---|---|---|---|
| Bundled Chromium 160 | `launchOptions: { args: ['--enable-features=WebMCP'] }` | `document.modelContext` | imperative and declarative tools, main frame and iframes |
| Bundled Firefox 162 | `launchOptions: { firefoxUserPrefs: { 'dom.modelcontext.enabled': true, 'dom.modelcontext.testing.enabled': true } }` | `navigator.modelContext` | imperative tools, main frame only |
| WebKit | none | none | unsupported: WebKit has no WebMCP yet |

In a Playwright config, `launchOptions` goes inside `use`. At the top level of the config, Playwright ignores it.
One project per browser:

```ts
// playwright.config.ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium', launchOptions: { args: ['--enable-features=WebMCP'] } },
    },
    {
      name: 'firefox',
      use: {
        browserName: 'firefox',
        launchOptions: {
          firefoxUserPrefs: { 'dom.modelcontext.enabled': true, 'dom.modelcontext.testing.enabled': true },
        },
      },
    },
  ],
});
```

Firefox needs both preferences. When a setting is missing, the check fails with `setup/webmcp-off`, and its
"Next step" names the setting for that browser. The matchers come from this package's `expect`, so import `expect`
from `webmcp-parity` even when your `test` comes from `@playwright/test`.

If you call `chromium.launch()` or `firefox.launch()` yourself, pass it
`withWebMCP(browserName, launchOptions)`, also exported by `webmcp-parity`. It returns your launch options with the
setting added, keeping your own `args` and prefs. A page that should work in both engines registers its tools through
`document.modelContext ?? navigator.modelContext`.

## GitHub Actions

Install only the browsers you test. The Chromium headless shell is the smallest download that runs WebMCP:

```yaml
- run: npm ci
- run: npx playwright install --with-deps --only-shell chromium
- run: npx playwright test --project=chromium
```

`--project=chromium` needs a project with that name in your Playwright config, like the one above (with this
package's `test`, you can leave its `launchOptions` out). With no config, or no projects in it, run `npx playwright test`.

This repository's own workflow is [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml).
