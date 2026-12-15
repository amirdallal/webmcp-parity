---
title: The tool throws, and the agent loses the reason
summary: The tool lets the page's "out of stock" error escape instead of returning it as an error result.
check: result-honesty
surface: imperative
expect: result-honesty/tool-threw
---

# The tool throws, and the agent loses the reason

## What goes wrong

The page's cart function throws "The sample mug is out of stock." when it cannot add the item. The button
catches it and shows the message. The tool calls the same function and lets the error escape from `execute()`.

## Why it matters

A throw is not a result. Chromium replaces the page's message with "Tool execution failed.", so the agent learns
only that something broke, not why. It may retry, pick another tool, or tell the user the shop is down, when
the honest answer was "out of stock". Firefox passes the message through, so the bug can look harmless there.

## How the check catches it

From a fresh page, the check calls the tool. The call rejects instead of returning a result, and the cart did
not change, so the check fails with `result-honesty/tool-threw`. The report quotes what the browser told the
agent: [output.txt](output.txt) is Chromium's, [output.firefox.txt](output.firefox.txt) is Firefox's.

## The fix

In [fixed.html](fixed.html), the tool catches the error and returns it as an error result,
`isError: true` with the page's reason, so every browser hands the agent the same answer. Compare it with
[broken.html](broken.html); the check is in [check.ts](check.ts).
