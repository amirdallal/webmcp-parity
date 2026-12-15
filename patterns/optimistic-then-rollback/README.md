---
title: The tool reports success, then the page undoes it
summary: The tool says "Added" from an optimistic update; the server refuses and the page rolls the cart back.
check: result-honesty
surface: imperative
expect: result-honesty/did-not-hold
---

# The tool reports success, then the page undoes it

## What goes wrong

The page adds the item to the cart at once and asks the server afterwards: an optimistic update. The tool
reuses that function and returns "Added. Cart has 1 items." straight away. A moment later the server refuses
(the mug sold out), and the page puts the cart back to 0.

## Why it matters

A person sees the cart go back to 0 and the notice appear. An agent does not watch the page: it has the result,
and the result says the mug is in the cart. It tells the user the order is ready, or goes on to checkout with
an empty cart. Read at the moment the tool returns, the page agrees with the result, so a check that stops
there passes.

## How the check catches it

From a fresh page, the check calls the tool, reads the cart at once, then waits for the page to settle and reads
it again.

- The result says: count 1.
- The page shows, the moment the tool returns: count 1. After the page settles: count 0.

The result was true only until the page undid the change, so the check fails with
`result-honesty/did-not-hold`. The real output is in [output.txt](output.txt).

## The fix

In [fixed.html](fixed.html), the tool waits for the server's answer before it returns, and reports the refusal
as an error result with the server's reason. The button keeps its optimistic update, which is fine for a person
who can see it. Compare it with [broken.html](broken.html); the check is in [check.ts](check.ts).
