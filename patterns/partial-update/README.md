---
title: The tool updates the count but not the total
summary: The tool path updates the item count and leaves the total stale; the button updates both.
check: effect-parity
surface: imperative
expect: effect-parity/state-diverged
---

# The tool updates the count but not the total

## What goes wrong

The button calls the full update: item count, total and the "free shipping" note. The `add_to_cart` tool was
written against an older page and updates only the count. After the tool runs, the page says 2 items but still
shows the total for 1.

## Why it matters

The page now disagrees with itself. A person who looks after the agent's call sees a total that is wrong, and
the checkout that reads it may charge the wrong amount. Each value looks plausible on its own, so this is easy to
miss in a manual test.

## How the check catches it

The case gives no state reader, so the check compares what a person sees: the accessibility snapshot of
the page. Both paths start from a fresh page with one mug in the cart and add another.

- UI path: 2 items, total $16.00, free shipping note shown.
- Tool path: 2 items, total $8.00, no note.

The snapshots differ, so the check fails with `effect-parity/state-diverged`, listing the lines only one path
shows. The real output is in [output.txt](output.txt).

## The fix

In [fixed.html](fixed.html), the tool calls the same `addToCart()` as the button, so every part of the page
updates. Compare it with [broken.html](broken.html); the check is in [check.ts](check.ts).
