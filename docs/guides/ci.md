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

`withWebMCP(browserName, launchOptions)` returns your launch options with the setting added, keeping your own
`args` and prefs. A page that should work in both engines registers its tools through
`document.modelContext ?? navigator.modelContext`.

## GitHub Actions

Install only the browsers you test. The Chromium headless shell is the smallest download that runs WebMCP:

```yaml
- run: npm ci
- run: npx playwright install --with-deps --only-shell chromium
- run: npx playwright test --project=chromium
```

This repository's own workflow is [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml).
