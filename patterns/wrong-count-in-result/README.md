---
title: The tool result names a count the page does not show
summary: The tool says the cart has 2 items and costs $16.00; the page shows 1 item and $8.00.
check: result-honesty
surface: imperative
expect: result-honesty/value-differs
---

# The tool result names a count the page does not show

## What goes wrong

The tool adds the mug, then writes its result from its own arithmetic instead of from the cart the page
renders. The arithmetic counts the new item twice. The page shows 1 item and $8.00; the result says 2 items
and $16.00.

## Why it matters

The agent repeats the result to its person: "Your cart has 2 mugs, $16.00." The person either pays for what they
think is two mugs, or removes one and ends with none. Either way the agent said something the page never showed.

## How the check catches it

From a fresh page, the check calls the tool and reads the cart count and the total from the page. The case's
`claims` function picks the same two values out of the result text.

- The result says: count 2, total 16.00.
- The page shows: count 1, total 8.00.

A value the result names but the page shows differently fails with `result-honesty/value-differs`. The real
output is in [output.txt](output.txt).

## The fix

In [fixed.html](fixed.html), the tool builds its result from the cart after the page updated it, the same values
the page renders. Compare it with [broken.html](broken.html); the check is in [check.ts](check.ts).
