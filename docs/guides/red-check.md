# Read a red check

A red check prints a report. A failed check's report has the same parts, in the same order: a code, what it
means, the tool call, the evidence, and the next step. A check that could not run prints only the code, what
happened and the next step. This page reads real reports line by line. Each one is a file that
a CI run writes and compares, so what you see here is what the check prints.

## A failed check

This is the report from the [stock check skipped](../../patterns/stock-check-skipped/README.md) pattern. The
page's button refuses an out-of-stock mug; its tool adds it anyway.

<!-- embed: ../../patterns/stock-check-skipped/output.txt -->
```text
effect-parity/state-diverged (default severity: high)
  The tool path and the UI path ended in different states, so an agent and a person get different outcomes.
  tool call:   add_to_cart {}
  tool result: "Added. Cart has 1 items."
  state read by: your state function
  differences:
    cart:
      tool path: "1"
      UI path:   "0"
    message:
      tool path: "Added to cart."
      UI path:   "Sorry, this item is out of stock."
Next step:
  Make the tool and the UI call the same function, so both apply the same rules.
  If the difference comes from state outside the browser (a server cart, a database), add a reset hook:
  test.use({ webmcpParity: { reset } }), so both paths start equal.
```
<!-- /embed -->

Line by line:

| Line | What it tells you |
|---|---|
| `effect-parity/state-diverged` | The code: `<check>/<reason>`. It is stable, so you can search for it. [The cheat sheet](which-check.md#cheat-sheet) lists them all. |
| `(default severity: high)` | How serious this kind of failure usually is: high, medium or low. Your project may weigh it differently. |
| `The tool path and the UI path ended…` | What the code means, in one sentence. |
| `tool call:` | The tool's name and the exact input the check sent. |
| `tool result:` | What the tool returned. Here it says "Added": the result was honest about the wrong thing. |
| `state read by:` | Which state reader produced the values below: your function, a named reader, or the default one. |
| `differences:` | Only the values that differ. `tool path` is how the tool path ended, `UI path` how the UI path ended. |
| `Next step:` | What to try first. It is a starting point, not a diagnosis. |

Two more lines can appear in the evidence. `note: the page was still changing when the check stopped waiting`
means a path never settled ([How it works](../explanation/how-it-works.md#settling)), so the difference may be
timing. (When the paths agree but one of them never settled, the check does not pass: it is blocked with
`setup/settle-timeout`.) `(read the moment the tool returned; after the page settled, it matched)` ends a
`result-honesty/not-settled` report: the values shown are from the first read.

Here the UI path refused the mug (cart `"0"`, an out-of-stock message), and the tool path added it (cart
`"1"`). The fix is the first line of the next step: make the tool call the same function as the button.

## When the default reader ran

With the default reader, the differences are lines of the page's accessibility snapshot. Each line exists after
one path and not the other. From the [partial update](../../patterns/partial-update/README.md) pattern:

<!-- embed: ../../patterns/partial-update/output.txt -->
```text
effect-parity/state-diverged (default severity: high)
  The tool path and the UI path ended in different states, so an agent and a person get different outcomes.
  tool call:   add_to_cart {}
  tool result: "Added. Cart has 2 items."
  state read by: the default reader (accessibility snapshot)
  differences:
    screen:
      only after the tool path: - paragraph: "Total: $8.00"
      only after the UI path: - paragraph: "Total: $16.00"
      only after the UI path: - paragraph: Free shipping on this order.
Next step:
  Make the tool and the UI call the same function, so both apply the same rules.
  If the difference comes from state outside the browser (a server cart, a database), add a reset hook:
  test.use({ webmcpParity: { reset } }), so both paths start equal.
```
<!-- /embed -->

The tool path shows a total of $8.00; the UI path shows $16.00 and a free-shipping line. The tool updated the
count but not the total.

## A result-honesty report

Result honesty compares the tool's result with the page, so its evidence names both. From the
[wrong count in result](../../patterns/wrong-count-in-result/README.md) pattern:

<!-- embed: ../../patterns/wrong-count-in-result/output.txt -->
```text
result-honesty/value-differs (default severity: medium)
  The tool result names a value that the page shows differently, so the agent believes something untrue.
  tool call:   add_to_cart {}
  tool result: "Added. Cart has 2 items, total $16.00."
  count:
    the result says: "2"
    the page shows:  "1"
  total:
    the result says: "16.00"
    the page shows:  "8.00"
Next step:
  Build the result text from the same value the page renders, after the update, not from a separate copy.
```
<!-- /embed -->

`the result says` is the value your case's `claims` picked out of the result. `the page shows` is the value
your `state` reader read from the page. A value the result does not contain shows as
`(the result does not mention it)`: check the pattern in `claims` before you blame the tool.

## A check that could not run

A code that starts with `setup/` is not a finding about your page: the check could not run, so nothing was
judged. The test still fails.
This report comes from [`docs/examples/red-check.spec.ts`](../examples/red-check.spec.ts), a test that opened
the [account page](../examples/site/account.html) without signing in:

<!-- embed: ../examples/output/blocked-not-signed-in.txt -->
```text
setup/tool-not-registered: the effect-parity check could not run, so nothing was judged.
  The page has no WebMCP tool named `add_to_cart` (waited 2000 ms, searched every frame). Tools the page registered: none.
Next step:
  check that the page calls registerTool (or has a <form toolname>) on load, and that no script error stops it.
  Each path runs in a new browser context opened at your page URL, with its cookies and storage; routes and clicks from your test are not carried over. Use prepareContext or the case's start for those.
```
<!-- /embed -->

The page showed "Please sign in" and registered no tool, so there was nothing to call. The fix is in the test,
not the page: sign in before the check ([Start both paths from the same place](start-state.md)).

A blocked check is never green, not even with `.not`. `expect(page).not.toHaveToolParity(case)` still fails
when the check could not run, so a broken test cannot pass by accident.

## What to do next

1. Read the code and the differences. Decide whether the page is wrong, or the test compares the wrong thing.
2. If the page is wrong, start from the next step.
3. If the test is wrong (noise, a different start), see [Choose what to compare](state.md) or
   [Start both paths from the same place](start-state.md).
