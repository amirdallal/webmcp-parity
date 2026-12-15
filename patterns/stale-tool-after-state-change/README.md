---
title: The tool still cancels after the page took Cancel away
summary: The page removes Cancel once the order ships; the tool registered on load still cancels it.
check: effect-parity
surface: imperative
expect: effect-parity/state-diverged
also_passes: [result-honesty]
---

# The tool still cancels after the page took Cancel away

## What goes wrong

The order page loads with the order as Processing and a Cancel order button, and registers a `cancel_order`
tool at the same moment. A moment later the server answers: the order has shipped. The page takes the button
away and says it can no longer be cancelled. Nobody told the tool. It was right when it was registered, and it
still cancels the shipped order.

## Why it matters

Pages change after they load: a status arrives, a sale ends, a slot fills up. A tool that was registered once,
when the action was still allowed, keeps acting on the old state. An agent cancels an order that is already on
its way, and the person finds out when the parcel arrives anyway. The tool's result is honest about what it did
("Order cancelled. Status: Cancelled.", and the page shows Cancelled), so a check that only compares the result
with the screen passes. The runner proves that through `also_passes`. Unlike
[permission bypass](../permission-bypass/README.md), the rule held when the tool was registered; it is the
page's state that moved on while the page stayed open. A test that calls the tool right after load passes on
the broken page; the check catches it because it waits for the page to settle first.

## How the check catches it

Both paths start from a fresh page and wait for it to settle, so both see the shipped order.

- UI path: the person sees Status: Shipped and the note, and no Cancel order button. The order stays Shipped.
- Tool path: the tool cancels anyway. The page shows Cancelled.

The states differ, so the check fails with `effect-parity/state-diverged`. The real output is in
[output.txt](output.txt). The case sets `expectsChange: false`, because cancelling a shipped order is meant to
change nothing; without it, the fixed page would stop because neither path changed anything. The UI path waits
for the Shipped status first, so it judges the same page the tool path does.

## The fix

Check the rule when the tool runs, not when it is registered. In [fixed.html](fixed.html), the button and the
tool both call `cancelOrder()`, which asks `canCancel()` first; for a shipped order the tool returns
`isError: true` with the page's own sentence. The tool stays registered on purpose: the guard at call time is
the fix. Unregistering the tool when the button goes is only a courtesy, because an agent may still hold the old
tool list and call it. On a real site the server must refuse too.
Compare it with [broken.html](broken.html); the check is in [check.ts](check.ts).
