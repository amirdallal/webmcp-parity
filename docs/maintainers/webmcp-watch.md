# The WebMCP watcher

The WebMCP browser API changes often. `scripts/webmcp-watch.mjs` tells you when it does, before a user does.

## What it does

It reads six sources and compares them with what it saw last time:

| Source | What it reads | A change here |
|---|---|---|
| [Chrome's WebMCP updates page](https://developer.chrome.com/docs/ai/webmcp/updates) | every "Chrome NNN" section and each change heading under it | needs a look |
| [Playwright release notes](https://playwright.dev/docs/release-notes) | each version, and the Chromium and Firefox it bundles | needs a look |
| [Playwright WebMCP class page](https://playwright.dev/docs/api/class-webmcp) | the methods, their "Added in" version, and the field names they return | needs a look |
| [Firefox bugs](https://bugzilla.mozilla.org/show_bug.cgi?id=2018306) under Mozilla's WebMCP meta bug | each bug's title and status | needs a look |
| [Spec commits](https://github.com/webmachinelearning/webmcp/commits/main) (the latest 20) | commit titles | for information |
| [Spec implementation status](https://github.com/webmachinelearning/webmcp/blob/main/implementation-status.md) | one heading per browser or agent | for information |

What it saw is saved in `scripts/webmcp-watch.state.json`, which is committed.

The report lists each new item with its link, for example:

```
New, needs a look:
  Chrome 161: Rename registerTool, https://developer.chrome.com/docs/ai/webmcp/updates#...
  Playwright 1.67: bundles Chromium 162.0.1.2, Firefox 164.0, https://playwright.dev/docs/release-notes#version-167
  Playwright 1.67 moves bundled Chromium from 160 to 162. Chrome WebMCP changes in that range: ...
  Firefox: bug 2019743 "Allow iframes to register WebMCP tools" (RESOLVED FIXED 165 Branch) (was: NEW), https://...
```

Spec changes are printed under "For information". They reach users only when a browser ships them, and then
Chrome's page or a Firefox bug reports them too.

It treats every page as data. It only pulls headings, ids and version numbers out with patterns. It runs
nothing from a page, follows no link or redirect, and strips control characters before printing.

## How to run it

Node 20 or later. No install needed: it uses only Node's standard library.

```sh
node scripts/webmcp-watch.mjs            # report only
node scripts/webmcp-watch.mjs --update   # report, then save what it saw
```

| Exit code | Means |
|---|---|
| 0 | Nothing new that needs a look. "For information" lines may still be printed. |
| 10 | Something new needs a look. |
| 1 | No source could be read cleanly (or the state file is broken). |
| 2 | Wrong arguments. |

**Warnings do not change the exit code.** One source down is a warning, and the others still run. Read the
warnings every time. "Parser found nothing" or "the parser may be broken" means a page changed its layout and
the watcher is blind to that source until the parser is fixed. A source that fails or looks broken keeps its
old saved state, even with `--update`.

Without `--update` the state file is never written, so you can run it as often as you like.

### Tests

The parsers are tested against saved copies of each page in `scripts/fixtures/`, with no network:

```sh
node --test "scripts/*.test.mjs"
```

On Node 20, `node --test scripts/` also works. On Node 21 and later, `node --test` takes file patterns, not
folders, so use the quoted pattern above.

The fixtures are trimmed: they keep each page's heading markup as served on 2026-12-14 and drop the rest. To try
the watcher on them: `node scripts/webmcp-watch.mjs --fixtures scripts/fixtures`. When a page changes its
layout, save the new page, trim it the same way, and fix the parser until the tests pass.

## What to do when it reports a change

1. **Read the change.** Open the link. Decide if it touches the adapter (`src/surface/`), the launch setting,
   or only users' pages.
2. **Run the suite on the new build.** Install the Playwright or browser version the change ships in and run
   the full test suite with the browser that changed.
3. **Update the adapter if needed.** A move of the API or a renamed method belongs in `src/surface/` and the
   fixtures' shared registration line, in one pull request. Change the CI guide too if the launch setting
   changed.
4. **Add a row to [`docs/explanation/webmcp-changes.md`](../explanation/webmcp-changes.md).** Say the
   version, what changed, whether it touches users and why, and link the source.
5. **Release.** Ship the adapter change, then run `node scripts/webmcp-watch.mjs --update` and commit the state
   file so the next run starts from here.

If a change needs no work, still do steps 4 and 5, so the page and the state stay current.

## When it runs

By hand: before each release, and once a week whenever the canary is not running. Pull-request CI does not run
the watcher.

The weekly canary runs it too (below), on a public repository only: on a private copy every canary job is
skipped. The guard reads the repository's visibility from the event; if a scheduled run ever skips on the public
repository, run the workflow by hand from the Actions tab and compare.

## The weekly canary

[`.github/workflows/canary.yml`](../../.github/workflows/canary.yml) runs every Monday at 07:23 UTC, and by hand
from the Actions tab (`workflow_dispatch`). It has three browser legs and the watcher:

| Leg | Playwright | Browser | Answers |
|---|---|---|---|
| `playwright-latest` | newest stable (`@latest`) | its bundled Chromium | Does upgrading Playwright today break users? |
| `playwright-next` | next release (`@next`) | its newer bundled Chromium | What breaks soon, with lead time? |
| `chrome-beta` | the pinned version | Chrome Beta | Does the next Chrome move the API? Only the browser changes. |
| `watch` | none | none | Did Chrome's updates page, Playwright, Firefox or the spec report a change? |

Each browser leg runs the live API probe (`tests/browser/live-api.spec.ts`) and the whole pattern catalogue in
the `canary` Playwright project, which exists only when `WEBMCP_CANARY` is set. Tests get two retries, so a
timing flake does not open an issue.

When a leg fails, or the watcher exits non-zero or prints warnings, `scripts/canary-issue.mjs` opens ONE issue
titled "Canary: a browser or Playwright release moved WebMCP" in this repo, with what failed, the Playwright and
browser versions, and the output. While that issue is open, a later failure adds a comment, and the same failure
again adds nothing (each report carries a signature). It writes to this repository only.

What to do with the issue:

1. A browser leg failed: read the output, then follow the steps above for the change it found. The probe's
   message names what moved.
2. Only the watcher failed: do the steps above, then commit the state file (`--update`), so next week's run is
   quiet.
3. Close the issue when the fix is merged. The next failure opens a new one.

To try the issue script without writing anything:

```sh
GITHUB_REPOSITORY=owner/webmcp-parity node scripts/canary-issue.mjs --dir <downloaded artifacts> --dry-run
```

GitHub stops scheduled workflows in a public repo after 60 days with no activity. If the canary goes quiet for
that long, re-enable it from the Actions tab.
