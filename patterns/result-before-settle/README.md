---
title: The tool returns before the page shows its change
summary: The tool reports the new count at once; the page shows it a moment later.
check: result-honesty
surface: imperative
expect: result-honesty/not-settled
---

# The tool returns before the page shows its change

## What goes wrong

The tool starts the cart update, then returns "Cart has 1 items" without waiting for the update to reach the
page. For a short while the result and the page disagree. The page catches up, so nothing stays wrong.

## Why it matters

An agent often acts on a result straight away: it reads the page, takes a screenshot or calls the next tool. In
that window it sees the old cart and may add the item again. It is the mildest of these bugs, which is why its
default severity is low, but it makes agents flaky in ways that are hard to reproduce.

## How the check catches it

From a fresh page, the check calls the tool and reads the cart the moment the result arrives.

- The result says: count 1.
- The page shows, at that moment: count 0. After the page settles: count 1.

The result was true only after a wait, so the check fails with `result-honesty/not-settled`. A result that never
matched would fail with `result-honesty/value-differs` instead. The real output is in [output.txt](output.txt).

## The fix

In [fixed.html](fixed.html), the tool awaits the update before it returns, so the result is true the moment the
agent gets it. Compare it with [broken.html](broken.html); the check is in [check.ts](check.ts).
