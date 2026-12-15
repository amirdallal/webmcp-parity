---
title: The result names a different size from the one added
summary: The tool adds the large mug, but its result says it added the small one picked on the page.
check: result-honesty
surface: imperative
expect: result-honesty/value-differs
---

# The result names a different size from the one added

## What goes wrong

The page sells a mug in two sizes. A person picks the size in a list and presses Add to cart. The
`add_to_cart` tool takes the size as input and adds the right one. But its result text was copied from the
button's handler, which reads the size from the list on the page. The result is right whenever the agent asks
for the size the list already shows, so a test that uses the default passes. When the agent asks for the large
mug while the list still says Small, the cart gets the large mug and the result says "Added Sample mug, small."

## Why it matters

The agent now believes the cart holds a different item from the one it does. It may tell the person the wrong
thing, add the large mug again to "fix" it, or check out with an order it describes wrongly. The count in the
result is right, so a test that only checks the count passes. It names the right *number* of items but the wrong
*item*, unlike [wrong count in result](../wrong-count-in-result/README.md), where the number itself is off.

## How the check catches it

From a fresh page, the check asks the tool for the large mug and then reads the page.

- The result says: Sample mug, small; 1 item.
- The page shows: Sample mug, large; 1 item.

The item differs, so the check fails with `result-honesty/value-differs`. The real output is in
[output.txt](output.txt). The case asks for the size the page does *not* have picked; asking for the one already
picked would hide the bug, because the two sources would agree by chance.

## The fix

Build the result from what the tool just changed, not from what the page has selected. In
[fixed.html](fixed.html), the result names the last item in the cart, the same value the page renders.
Compare it with [broken.html](broken.html); the check is in [check.ts](check.ts).
