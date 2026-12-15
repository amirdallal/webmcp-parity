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
