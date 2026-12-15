---
title: The form refuses a quantity the tool accepts
summary: The form refuses more than 5 mugs; the tool adds 9 without a word.
check: effect-parity
surface: imperative
expect: effect-parity/state-diverged
---

# The form refuses a quantity the tool accepts

## What goes wrong

The page lets a person add up to 5 mugs at a time. Its form checks the quantity and refuses anything above 5.
The `add_to_cart` tool takes a `quantity` too, but it never checks it. An agent can add 9 mugs in one call.

## Why it matters

Limits like this exist for a reason: stock, fraud rules, shipping. An agent that gets past them produces orders
the shop has said it will not take. Someone has to notice and undo them by hand, and the agent's person is told
an order succeeded that will be cancelled.

## How the check catches it

Both paths start from a fresh page and try to add 9 mugs.

- UI path: the person types 9 and presses Add. The page says "You can add at most 5 mugs at a time." The cart stays at 0.
- Tool path: the tool adds 9. The cart shows 9.

The states differ, so the check fails with `effect-parity/state-diverged`. The real output is in
[output.txt](output.txt).

## The fix

In [fixed.html](fixed.html), the form and the tool call one `addToCart(quantity)` that checks the limit. The tool
returns `isError: true` with the same sentence the page shows. Compare it with [broken.html](broken.html); the
check is in [check.ts](check.ts).
