---
title: The tool says "Added" and nothing on the page changes
summary: The tool reports success, but the cart on the page stays exactly as it was.
check: result-honesty
surface: imperative
expect: result-honesty/claim-not-shown
upstream: https://github.com/GoogleChromeLabs/webmcp-tools/issues/553
---

# The tool says "Added" and nothing on the page changes

## What goes wrong

The `add_to_cart` tool builds its success message and returns it, but it never updates the cart the page
shows. The button works. The tool only says it worked.

## Why it matters

The agent tells its person "Done, the mug is in your cart." The person opens the cart and finds it empty. They
stop trusting the agent, or they buy nothing and nobody knows why. A test that only checks the tool's result
text passes, because the text is exactly what the tool meant to say.

## How the check catches it

From a fresh page, the check reads what a person sees (the default reader, an accessibility snapshot of
the page), calls the tool, and reads the page again.

- The tool returned "Added. Cart has 1 items."
- The page looks exactly as it did before the call.

A successful result with no visible change fails with `result-honesty/claim-not-shown`. The real output is in
[output.txt](output.txt).

## The fix

In [fixed.html](fixed.html), the tool calls the same `addToCart()` the button calls, so the page changes and the
result describes that change. Compare it with [broken.html](broken.html); the check is in [check.ts](check.ts).
