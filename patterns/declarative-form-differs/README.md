---
title: The form checks a person's quantity but not an agent's
summary: The form refuses more than 5 mugs from a person; submitted by an agent as a tool, it adds 9.
check: effect-parity
surface: declarative
expect: effect-parity/state-diverged
also_passes: [result-honesty]
---

# The form checks a person's quantity but not an agent's

## What goes wrong

The page's "Add" form is also a WebMCP tool: `<form toolname="add_to_cart" toolautosubmit>`. A person may add at
most 5 mugs at a time, and the form's submit handler refuses more. But the handler answers an agent's submission
(`event.agentInvoked`) early, assuming the agent's input already matches the form's schema. The schema has no
maximum, so an agent adds 9 mugs in one call.

## Why it matters

A declarative tool looks safe because it is the same form a person uses. It is only as safe as the code behind
its submit event. Here the agent gets past a limit the shop set, and is told "Added 9. Cart has 9 items." for
an order someone must cancel by hand. The tool's answer matches the page (the cart shows 9), so a check that only
compares the result with the screen passes. The runner proves that through `also_passes`. Only comparing the two
paths shows the bug.

## How the check catches it

Both paths start from a fresh page and try to add 9 mugs.

- UI path: the person types 9 and presses Add. The page says "You can add at most 5 mugs at a time." The cart stays at 0.
- Tool path: the browser fills the form with 9 and submits it as the agent. The cart shows 9.

The states differ, so the check fails with `effect-parity/state-diverged`. The real output is in
[output.txt](output.txt). Firefox 162 does not list declarative tools, so the runner skips this pattern there.

## The fix

In [fixed.html](fixed.html), both submissions call one `addToCart(quantity)` that checks the limit. The agent's
submission then answers with `event.respondWith(...)`. A refusal is the same sentence the page shows.
Compare it with [broken.html](broken.html); the check is in [check.ts](check.ts).
