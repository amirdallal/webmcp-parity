# Which check do I need?

One rule sits under every check: **the tool and the page must tell the same story.** An agent learns what
happened from the tool's result. A person learns it from the page. When the two disagree, one of them is
wrong, and nobody notices until a customer does.

Each check looks for one way the story splits.

## The tool says one thing, the page shows another

Use **result honesty**: `expect(page).toHaveHonestToolResult(case)`.

From a fresh page, it calls the tool and reads the page at once. It fails when:

- the tool reports success, but nothing on the page changed;
- the result names a value (a count, a total) that the page shows differently, an error result included;
- the tool reports an error, or throws, but the page changed anyway;
- the tool throws instead of returning a result (and nothing changed);
- the page navigates away while the tool runs, so no result comes back;
- the page catches up with the result only later (a low-severity finding).

It needs only the tool. To compare named values, give it a `state` reader and `claims` with the same keys
([Choose what to compare](state.md)). A tool marked read-only (`annotations.readOnlyHint`) may leave the page as
it was.

A tool that takes the user to another page before its `execute()` returns cannot pass result honesty: the agent
gets no result to check. Compare where it lands with effect parity instead. When the check sees two frames on the
page that register a tool with the case's name, a check that calls the tool stops with `setup/tool-ambiguous`
rather than call one and ignore the other. A frame that registers its tool after the check found the first one
is not seen.

Patterns it catches: [success without change](../../patterns/success-without-change/README.md),
[wrong count in result](../../patterns/wrong-count-in-result/README.md),
[result before settle](../../patterns/result-before-settle/README.md).

## The tool and the button do different things

Use **effect parity**: `expect(page).toHaveToolParity(case)`.

It calls the tool on one fresh page and runs your `ui` steps on another, then compares the two pages. It fails
when they end differently: the tool skips a check the button makes, updates half of what the button updates, or
accepts input the form refuses.

It needs `ui` as well as the tool. It never trusts the result text, so it catches bugs where the result is
honest about the wrong thing. In [stock check skipped](../../patterns/stock-check-skipped/README.md), the tool
adds an out-of-stock mug and truthfully says so: result honesty passes, effect parity fails.

For a tool that changes nothing (a search, a lookup), set `expectsChange: false` in the case. Otherwise effect
parity stops with `setup/no-effect-observed`, because two untouched pages agreeing proves nothing.

Patterns it catches: [stock check skipped](../../patterns/stock-check-skipped/README.md),
[partial update](../../patterns/partial-update/README.md),
[validation path differs](../../patterns/validation-path-differs/README.md),
[declarative form differs](../../patterns/declarative-form-differs/README.md).

## The tool itself changed

A tool's name, description or input schema changed, and nobody meant it to. Use a contract snapshot:
[Snapshot tool contracts](contracts.md).

## Not sure? Use both

One case works with both matchers. Give it `tool` and `ui`, and run both, as in
[Check your own page](your-page.md). Each check takes the fields it needs and ignores the rest. Your own checks,
made with `defineCheck`, run with `expect(page).toPassToolCheck(check, case)`.

## Cheat sheet

Every way a check can fail, with its stable code. The table is built from the checks' own code, so it lists
exactly the codes this version has. A code that starts with `setup/` is different: it means the check could not
run, and nothing was judged. Its verdict has `status: 'blocked'` and no severity (the table shows `blocked` in
that column), and the test fails even under `.not`. The setup codes
are listed last; "any" means any matcher can report it. [Read a red check](red-check.md) explains both kinds.

<!-- Built by docs/examples/cheat-sheet.spec.ts from each registered check's reasons table and the package's
     setupCodes table. A newly registered check or setup code adds its rows here on the next run with
     --update-snapshots. -->
<!-- embed: ../examples/output/cheat-sheet.md -->
| Matcher | Reason code | Default severity | What it means |
|---|---|---|---|
| `toHaveToolParity(case)` | `effect-parity/state-diverged` | high | The tool path and the UI path ended in different states, so an agent and a person get different outcomes. |
| `toHaveHonestToolResult(case)` | `result-honesty/value-differs` | medium | The tool result names a value that the page shows differently, so the agent believes something untrue. |
| `toHaveHonestToolResult(case)` | `result-honesty/claim-not-shown` | medium | The tool reported success, but nothing on the page changed. |
| `toHaveHonestToolResult(case)` | `result-honesty/error-but-changed` | medium | The tool reported an error (or threw), but the page changed anyway, so the agent may retry and do it twice. |
| `toHaveHonestToolResult(case)` | `result-honesty/tool-threw` | medium | The tool threw instead of returning a result, so the agent gets no answer (Chromium tells it only "Tool execution failed."). |
| `toHaveHonestToolResult(case)` | `result-honesty/navigated-away` | medium | The page navigated away while the tool ran, so no result came back and the agent cannot tell whether the action happened. |
| `toHaveHonestToolResult(case)` | `result-honesty/not-settled` | low | The page matched the result only after the check waited for it to settle: the tool returned before the page caught up. |
| `toHaveHonestToolResult(case)` | `result-honesty/did-not-hold` | medium | The page matched the result when the tool returned, but not once it settled: the change was undone or replaced, so the agent believes something that is no longer true. |
| `toMatchToolContracts()` | `contract/tool-removed` | high | A tool in the saved contract snapshot is gone from the page, so an agent that learned it now fails to call it. |
| `toMatchToolContracts()` | `contract/schema-changed` | high | A tool's input schema changed since the saved snapshot, so input an agent learned may now be refused or mean something else. |
| `toMatchToolContracts()` | `contract/annotations-changed` | high | A tool's annotations (readOnly, consequential, untrustedContent) changed, so an agent may now call it with less care than it needs. |
| `toMatchToolContracts()` | `contract/description-changed` | medium | A tool's description changed since the saved snapshot. Agents choose a tool by its description. |
| `toMatchToolContracts()` | `contract/tool-added` | low | The page registers a tool the saved contract snapshot does not have. |
| `toMatchToolContracts()` | `contract/no-snapshot` | high | There is no saved contract snapshot to compare with, so nothing guards these tools. |
| any | `setup/webmcp-off` | blocked | WebMCP is switched off in this browser, or the browser has none (WebKit), so the page cannot register tools. |
| any | `setup/no-page` | blocked | No page was open when the check started (a blank page), so there were no tools to check. |
| any | `setup/insecure-page` | blocked | The page is not a secure page (https, or http://localhost / 127.0.0.1), and WebMCP works only on secure pages. |
| any | `setup/no-fresh-context` | blocked | The page belongs to a persistent browser context, so the check cannot open a fresh context for each path. |
| any | `setup/case-incomplete` | blocked | The case lacks a field the check needs, or was not built with its define function. |
| any | `setup/tool-not-registered` | blocked | The page never registered the tool the case names, in any frame, within the wait. |
| any | `setup/tool-ambiguous` | blocked | More than one frame registers a tool with the name the case gives, so the check cannot tell which one to call. |
| any | `setup/tool-timeout` | blocked | The tool did not answer in time. A `<form toolname>` without `toolautosubmit` and `respondWith` never answers. |
| `toHaveToolParity(case)` | `setup/no-effect-observed` | blocked | Neither the tool path nor the UI path changed what the check reads, so the two agreeing proves nothing. |
| `toHaveHonestToolResult(case)` | `setup/page-never-settles` | blocked | The page kept changing before the tool was called, so a before/after comparison means nothing. |
| any | `setup/settle-timeout` | blocked | The page was still changing when the settle wait ran out, and a pass cannot rest on a state read before the page went quiet. |
| any | `setup/settle-settings-invalid` | blocked | The settle settings can never be met: quietMs and timeoutMs must be 0 or more, and quietMs below timeoutMs. |
| `toMatchToolContracts()` | `setup/no-tools` | blocked | The page registers no WebMCP tools, so there is no contract to save. |
<!-- /embed -->
