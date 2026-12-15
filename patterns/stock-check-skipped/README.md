---
title: The tool skips the stock check the button does
summary: The button refuses an out-of-stock item; the tool adds it to the cart anyway.
check: effect-parity
surface: imperative
expect: effect-parity/state-diverged
also_passes: [result-honesty]
---

# The tool skips the stock check the button does

## What goes wrong

The page has an "Add to cart" button and an `add_to_cart` tool. The button checks stock first and refuses
when none is left. The tool was written separately and skips that check. So an agent can add an item
that a person cannot.

## Why it matters

A customer's agent orders something the shop cannot ship. The cart now says one item, the shop's stock says
zero, and someone has to cancel the order by hand. The tool's own result is honest ("Cart has 1 items", and the
cart shows 1), so a check that only compares the result with the screen passes. The runner proves that through
`also_passes`. Only comparing the two paths shows the bug.

## How the check catches it

Both paths start from a fresh page with zero mugs in stock.

- UI path: the button shows "Sorry, this item is out of stock." The cart stays at 0.
- Tool path: the tool adds the mug. The cart shows 1, and the message says "Added to cart."

The states differ, so the check fails with `effect-parity/state-diverged`. The real output is in
[output.txt](output.txt).

## The fix

Give both paths one function. In [fixed.html](fixed.html), the button and the tool both call `addToCart()`. The
tool returns `isError: true` with the same sentence the page shows ("Sorry, this item is out of stock."), so the
result stays honest too. Compare it with [broken.html](broken.html); the check is in [check.ts](check.ts).
