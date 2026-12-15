# WebMCP changes that affect you

WebMCP is a young browser API. It changes often: Chrome lists 16 changes in 12 of the 14 versions from 147 to
160. This page lists every change and says whether it touches you.

Two kinds of code can be touched:

- **Your tests.** They call `webmcp-parity`, not the browser API. Browser changes should stay out of your
  tests. When one gets in, this page says so.
- **Your page.** It registers the tools. If your page calls an old form of the API, the browser may ignore it.
  Then the browser lists no tools for your page, and a parity check has nothing to compare.

A "contract snapshot" below means a saved copy of each tool's name, description and input schema, compared on
later runs.

Last checked: 2026-12-14. Newest first in each table.

## What turns WebMCP on today

WebMCP is off by default in every browser. Playwright must start the browser with it on.

| Browser | Setting | Where the API lives | Source |
|---|---|---|---|
| Chromium and Google Chrome | launch argument `--enable-features=WebMCP` | `document.modelContext` | [Playwright WebMCP class](https://playwright.dev/docs/api/class-webmcp) (Google Chrome rests on this page alone); proven in CI on the Chromium 160 headless shell that the pinned Playwright 1.66 bundles ([`package.json`](../../package.json)), on Linux, by [`live-api.spec.ts`](../../tests/browser/live-api.spec.ts) and [`adapter.spec.ts`](../../tests/browser/adapter.spec.ts) |
| Firefox | prefs `dom.modelcontext.enabled` and `dom.modelcontext.testing.enabled`, both `true` | `navigator.modelContext` | [Playwright WebMCP class](https://playwright.dev/docs/api/class-webmcp); [Firefox `ModelContext.webidl` and `Navigator.webidl`](https://searchfox.org/mozilla-central/search?q=dom.modelcontext); proven in CI on the Firefox 162 that the pinned Playwright 1.66 bundles, on Linux, by [`live-api.spec.ts`](../../tests/browser/live-api.spec.ts) and [`adapter.spec.ts`](../../tests/browser/adapter.spec.ts) |
| WebKit and Safari | none | none | Playwright: "WebKit does not implement it." ([class page](https://playwright.dev/docs/api/class-webmcp)) |

Without the setting, webmcp-parity stops with an error that names the setting to turn on
(the "WebMCP switched off" test in [`adapter.spec.ts`](../../tests/browser/adapter.spec.ts)).

Outside Playwright, Chrome users turn it on with `about:flags#enable-webmcp-testing`. Chrome 149 and later also
run an origin trial ([implementation status](https://github.com/webmachinelearning/webmcp/blob/main/implementation-status.md)).

The two browsers put the API in different places. A page that registers tools for both must check both:

```js
const mc = document.modelContext ?? navigator.modelContext;
```

## Chrome

Dates are the Chrome stable release dates from [Chromium Dash](https://chromiumdash.appspot.com/schedule).
Chrome 160 is in beta until 2027-01-05. Every change is from Chrome's
[WebMCP updates page](https://developer.chrome.com/docs/ai/webmcp/updates).

| Chrome (stable) | What changed | Does it touch you? |
|---|---|---|
| 160 (2027-01-05) | [`document.modelContext.waitForToolsUntil(promise)` added](https://developer.chrome.com/docs/ai/webmcp/updates#waitfortoolsuntil). A page calls it while its tools are still loading. | Your tests: no. Your page: optional. Use it if your tools register after async work. |
| 160 (2027-01-05) | [`getTools()` returns `Tool` objects, not `RegisteredTool` dictionaries](https://developer.chrome.com/docs/ai/webmcp/updates#tool-interface). The `window` member is renamed `source`. | No. On Chromium 160, Playwright 1.66's `page.webmcp` lists tools ([`live-api.spec.ts`](../../tests/browser/live-api.spec.ts)) and webmcp-parity calls them ([`adapter.spec.ts`](../../tests/browser/adapter.spec.ts)). |
| 159 (2026-12-08) | [`registerTool()` accepts an optional `outputSchema`](https://developer.chrome.com/docs/ai/webmcp/updates#output-schema). | No. Playwright 1.66's `tools()` returns `name`, `description`, `inputSchema` and `annotations` only ([class page](https://playwright.dev/docs/api/class-webmcp#web-mcp-tools)). So a contract snapshot cannot see `outputSchema`. |
| 156 (2026-10-20) | [`ontoolactivated` and `ontoolcancel` move from `window` to `document.modelContext`](https://developer.chrome.com/docs/ai/webmcp/updates#ontoolactivated-ontoolcancel). | Your tests: no. Your page: yes, if it listens for these on `window`. |
| 156 (2026-10-20) | [`debugging` added to tool annotations](https://developer.chrome.com/docs/ai/webmcp/updates#debugging-annotation). | No. Playwright 1.66 does not report it: it reports `readOnly`, `untrustedContent` and `consequential` only ([class page](https://playwright.dev/docs/api/class-webmcp#web-mcp-tools)). |
| 155 (2026-10-06) | [`executeTool()` takes an object, not a string](https://developer.chrome.com/docs/ai/webmcp/updates#executetool-input-arguments). | No. Playwright's `callTool(name, input)` takes an object ([class page](https://playwright.dev/docs/api/class-webmcp#web-mcp-call-tool)). |
| 155 (2026-10-06) | [`inputSchema` from `getTools()` is an object, not a string](https://developer.chrome.com/docs/ai/webmcp/updates#inputschema-type). | Only for contract snapshots taken on Chrome 154 or older: there the schema was a string. Every Chromium that Playwright 1.64 or later bundles is 156 or newer. |
| 154 (2026-09-22) | [`consequentialHint` added to tool annotations](https://developer.chrome.com/docs/ai/webmcp/updates#consequential-hint). | No. Playwright reports it as `annotations.consequential` ([class page](https://playwright.dev/docs/api/class-webmcp#web-mcp-tools)). |
| 153 (2026-09-08) | [A tool's `execute` gets `{ signal }` as its second argument](https://developer.chrome.com/docs/ai/webmcp/updates#execute-abort-signal). | Your tests: no. Your page: optional. Use the signal to stop long work when a call is cancelled. |
| 152 (2026-08-25) | [`navigator.modelContext` removed](https://developer.chrome.com/docs/ai/webmcp/updates#navigator-modelcontext-removed). | Your tests: no. Your page: yes, if it registers through `navigator.modelContext` only. Chrome then sees no tools. Check both places (see the snippet above). |
| 151 (2026-07-28) | [`registerTool()` returns a Promise](https://developer.chrome.com/docs/ai/webmcp/updates#registertool-promise). It resolves when other documents can see the tool. | Your tests: no. Your page: await it if later code needs the tool to be listed. |
| 150 (2026-06-30) | [`navigator.modelContext` deprecated for `document.modelContext`](https://developer.chrome.com/docs/ai/webmcp/updates#navigator-modelcontext-deprecated). | See Chrome 152. |
| 149 (2026-06-02) | [`untrustedContentHint` added to tool annotations](https://developer.chrome.com/docs/ai/webmcp/updates#untrusted-content-hint). | No. Playwright reports it as `annotations.untrustedContent` ([class page](https://playwright.dev/docs/api/class-webmcp#web-mcp-tools)). |
| 148 (2026-05-05) | [`unregisterTool()` removed. Pass an `AbortSignal` to `registerTool()` and abort it instead](https://developer.chrome.com/docs/ai/webmcp/updates#unregister-tool-signal). | Your tests: no. Your page: yes, if it calls `unregisterTool()`. |
| 148 (2026-05-05) | [The `toolparamtitle` attribute removed](https://developer.chrome.com/docs/ai/webmcp/updates#toolparamtitle-removed). Form-based tools no longer get a `title` in their schema. | Your tests: no. Your page: you can drop the attribute. |
| 147 (2026-04-07) | [`provideContext()` and `clearContext()` removed](https://developer.chrome.com/docs/ai/webmcp/updates#providecontext-clearcontext-removed). | Your tests: no. Your page: yes, if it calls them. Use `registerTool()`. |

## Firefox

Firefox has a prototype behind two prefs. The work is tracked in Mozilla's
[meta bug 2018306](https://bugzilla.mozilla.org/show_bug.cgi?id=2018306). Mozilla's
[standards position](https://github.com/mozilla/standards-positions/issues/1412) on WebMCP is "neutral".

| Firefox | What changed | Does it touch you? |
|---|---|---|
| 162 (bundled with Playwright 1.66) | Imperative tools work behind the prefs, on Linux ([`live-api.spec.ts`](../../tests/browser/live-api.spec.ts) and [`adapter.spec.ts`](../../tests/browser/adapter.spec.ts) in the CI `firefox` job). Mozilla has not shipped form-based tools ([bug 2018326](https://bugzilla.mozilla.org/show_bug.cgi?id=2018326)) or tools inside iframes ([bug 2019743](https://bugzilla.mozilla.org/show_bug.cgi?id=2019743)), so CI skips those on Firefox. | Yes: on Firefox, check imperative tools in the main frame only. |
| 162 (bundled with Playwright 1.66) | A tool registered with `annotations: { readOnlyHint: false }` is listed as `readOnly: true`. Chromium 160 leaves `readOnly` out. With `{}` or no annotations, both leave it out. Pinned by `tests/browser/annotations.spec.ts`, which goes red when this changes. | Contract snapshots: no. Each browser saves its own snapshot, so neither goes red, and webmcp-parity does not rewrite the value: from the listing alone, `false` cannot be told from `true` on Firefox. Result honesty: yes. On Firefox it takes such a tool as read-only and does not expect the page to change. Leave the hint out instead of setting it `false`, or set `expectsChange: true` in the case. |
| 150 | Imperative WebMCP prototype landed ([bug 2018320](https://bugzilla.mozilla.org/show_bug.cgi?id=2018320), [bug 2018323](https://bugzilla.mozilla.org/show_bug.cgi?id=2018323), fixed for 150). The API is on `navigator.modelContext`. | Yes: your page must check `navigator.modelContext` for Firefox (see the snippet above). |
| open bugs | Open under the meta bug: form-based tools ([2018326](https://bugzilla.mozilla.org/show_bug.cgi?id=2018326)) and invoking them ([2022029](https://bugzilla.mozilla.org/show_bug.cgi?id=2022029)), iframes ([2019743](https://bugzilla.mozilla.org/show_bug.cgi?id=2019743)), a WebDriver API ([2022028](https://bugzilla.mozilla.org/show_bug.cgi?id=2022028)), an extension API ([2019124](https://bugzilla.mozilla.org/show_bug.cgi?id=2019124)), and `unregisterTool` ([2025548](https://bugzilla.mozilla.org/show_bug.cgi?id=2025548)). | Not until one closes. The watcher reports it when it does, and we test it before we claim it. |

## Playwright

Playwright 1.64 is the first version with built-in WebMCP support (`page.webmcp`).

| Playwright | What changed | Does it touch you? |
|---|---|---|
| 1.66 | No WebMCP changes in the notes. Bundles Chromium 160.0.8195.19 and Firefox 162.0 ([release notes](https://playwright.dev/docs/release-notes#version-166)). | No. These are the builds CI runs: [`package.json`](../../package.json) pins Playwright 1.66.0, and [`ci.yml`](../../.github/workflows/ci.yml) installs its browsers. |
| 1.65 | No WebMCP changes in the notes. Bundles Chromium 158.0.8127.18 and Firefox 159.0 ([release notes](https://playwright.dev/docs/release-notes#version-165)). | No. |
| 1.64 | `page.webmcp` and `frame.webmcp` added: list and call a page's tools. Bundles Chromium 156.0.8078.4 and Firefox 157.0 ([release notes](https://playwright.dev/docs/release-notes#version-164)). | Yes: older Playwright versions have no `page.webmcp`. |
| docs, today | The [WebMCP class page](https://playwright.dev/docs/api/class-webmcp) says the API lives at `navigator.modelContext`. | No. That is out of date for Chromium 152 and later, but `page.webmcp` works on Chromium 160 and Firefox 162 anyway ([`live-api.spec.ts`](../../tests/browser/live-api.spec.ts), which runs in both CI browser jobs). |

The spec itself lives at [webmachinelearning/webmcp](https://github.com/webmachinelearning/webmcp). Spec
changes reach you only when a browser ships them, so they get a row here then.

## How we handle API moves

These are the project's rules. They keep an API move small.

- **One place in the code knows where the API lives.** Only the adapter in `src/surface/` may touch the browser
  global. Your tests call `webmcp-parity` and never name it.
- **Two places in the docs name it.** This page and the "enable WebMCP" block in the CI guide. No other
  hand-written page does.
- **A browser move is one pull request.** It changes the adapter, the one registration line every fixture
  shares, a new row on this page, and the CI guide if the flag changed. No tutorial or guide changes.
- **We list only what CI proved.** A browser build is listed as supported only when CI ran every check on it
  and they passed. Nothing is listed as "partly works".
- **We hear first.** A watcher script reads Chrome's updates page, Playwright's release notes and WebMCP
  class page, Firefox's bugs and the spec repo, and reports what is new. Maintainers:
  [`docs/maintainers/webmcp-watch.md`](../maintainers/webmcp-watch.md).
