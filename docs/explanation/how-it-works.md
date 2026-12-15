# How it works

This page explains three ideas the checks rest on (the same start, settling, and normalising) and what a green
check does and does not tell you. You do not need it to write a check. Read it when a result surprises you.

## The same start

A check never acts on your test's page. For each path it:

1. runs your `reset` hook, if you set one;
2. copies the cookies and local storage your test's page has (once per check, the first time a path starts);
3. opens a new browser context with them;
4. runs your `prepareContext` hook on that context;
5. opens a page and goes to your test's page URL, or runs the case's `start`.

Effect parity does this three times: for the tool path, for a control page that nothing acts on, and for the UI
path. The control opens right after the tool page, before either acts, and shares the tool path's `reset`, so
`reset` runs twice and `prepareContext` three times. Result honesty does it once.

The control page is how effect parity knows the action did something. Some pages change by themselves (a
startup timer turns on a button, a late fetch fills a list), and that change shows on both paths, so the two
would agree even if neither action worked. The control is read once it has been open at least as long as the
tool page was when the check read it. If the paths agree and the tool path ended where the control did, the
check stops with `setup/no-effect-observed` instead of passing. A page that shows server changes live (polling,
sockets) shows the tool's change in the control as well, and is stopped the same way: give the case a `state`
reader that leaves that live view out.

A new context per path is what makes the comparison fair. If the UI path ran on the page the tool path had
just changed, it would start from a different place, and the check could not tell a real difference from a
leftover. The cost is that anything not on that list stays behind. [Start both paths from the same
place](../guides/start-state.md) shows how to carry over what your page needs.

## Settling

A page often updates a moment after a click or a tool call: a fetch returns, a framework re-renders. Comparing
too early would compare a half-updated page.

So the check waits until the page has **settled**. It reads the state, the same state it will compare, every
50 ms. When the state has not changed for 300 ms in a row, the page has settled. The 300 ms count from the end
of the read that saw the last change, and only a read that starts after them confirms the quiet, so a slow
read cannot vouch for a moment it did not see. The wait never runs past 3 seconds: if the page has not settled
by then, the check stops waiting and keeps the last state it read, marked as not settled.

A check never passes on a state that was not settled. When every comparison agrees but any read ran out of
time, the check is blocked with `setup/settle-timeout`: raise `timeoutMs`, or make the page go quiet (a
`state` reader that reads only what the action changes, or a normaliser for the text that keeps changing). A
failure stays a failure, because the difference was seen; its report adds a note that the page was still
changing.

Waiting on the compared state, not on network requests or animations, means the wait ends as soon as the
thing being compared stops changing. Two limits follow from it:

- An update that starts more than 300 ms after the last change is not waited for. Raise `quietMs` for a page
  that slow.
- A page that never stops changing (a clock, a ticker) never settles. Result honesty stops with
  `setup/page-never-settles` before it calls the tool. Effect parity cannot pass on it either: it is blocked
  with `setup/settle-timeout`, or red with the note that the page was still changing.

Both numbers are settings. Unlike other settings, the two are set one at a time: a matcher's `quietMs` keeps the
`timeoutMs` from `test.use`. The quiet window must be shorter than the timeout; settings that can never be met
are blocked with `setup/settle-settings-invalid` before any page opens.

<!-- embed: ../examples/how-it-works.spec.ts#settle -->
```ts
// Wait for 700 ms without a change (default 300), and at most 5 seconds (default 3).
await expect(page).toHaveToolParity(addMug, { settle: { quietMs: 700, timeoutMs: 5000 } });
```
<!-- /embed -->

Result honesty reads the settled page before the call. After the call it reads the page twice. First, the
moment the tool returns, because a tool's result should be true when the agent receives it. Then it waits for
the page to settle and reads again, whatever the first read said:

- Disagreeing first and agreeing after the page settled is `result-honesty/not-settled`, a low-severity
  finding: the tool returned before the page caught up. If the page was still changing when the wait ran out,
  a last read that matched proves nothing, so the first read's finding stands, and the report says the page was
  still changing.
- Agreeing first and disagreeing after the wait is `result-honesty/did-not-hold`: the page undid or replaced
  the change after the tool reported it, for example an optimistic update the server then refused. The one
  exception is an error result whose page changes only later: that is still `result-honesty/error-but-changed`.
- Disagreeing both times is the finding the settled read shows.
- A call during which the page navigated away is `result-honesty/navigated-away`: no result came back, so the
  agent cannot tell whether the action happened.

If the page is still changing when the timeout runs out, the second judgement uses the last state read. A
finding is reported, and says the page was still changing. Agreeing both times on a page that never settled is
not a pass: the check is blocked with `setup/settle-timeout`.

The second read costs one quiet window (300 ms by default) on every case, even an honest one, and up to the
timeout on a page that keeps changing after the call. The only case that skips it is a successful result with
no `claims` from a tool not expected to change the page, because nothing there can turn wrong. The quiet window
is also the rollback window: a page that undoes a change more than `quietMs` after the last change is not
waited for, so lowering `quietMs` shrinks what the check catches.

## Normalising

Before any comparison, each state passes through the normalisers. The built-in one replaces UUIDs and ISO
timestamps with placeholders. Yours run after it, in order. Each one rewrites strings inside the state, so two
values that differ only in noise become equal.

The built-in normaliser is small on purpose. It leaves numbers, prices and order numbers alone, because those
are often exactly what a check should catch. [Choose what to compare](../guides/state.md) shows how to add
your own.

The states are compared as JSON with their keys sorted, so the order of keys never matters. The order of
lines in the default reader's snapshot does.

## What a green check proves

A green check means: **from the same start, these two paths agreed on what the check compared.**

- Effect parity: the tool path and the UI path ended with equal states, as your reader read them, after
  normalising, and every read had settled. It also checks that the tool path changed something, compared both
  with its own start and with a control page left alone for as long, unless the case sets
  `expectsChange: false`. So two untouched pages cannot pass, and neither can two pages whose only change is
  one the page makes by itself on a timer. A change the page makes by itself at an unsteady moment (when a
  slow request returns) can still land in the tool path and not in the control.
- Result honesty: the tool's result agreed with the page, judged by the rules on
  [Which check do I need?](../guides/which-check.md), both the moment the tool returned and after the page
  settled. A change the page undid within the quiet window fails; one undone later is not seen. A page that
  never settled after the call is blocked, not green.

## What a green check does not prove

- **That the page is correct.** If the tool and the button share the same bug, they agree, and the check is
  green.
- **Anything it did not compare.** A state reader that returns two values compares two values. The default
  reader sees what the accessibility snapshot shows, not hidden elements, styles or data that never reaches the
  page.
- **What happens later.** The check stops after 300 ms of quiet, or at the timeout. Two paths that both sit on
  the same "Loading…" text agree.
- **Other inputs or other starts.** One case is one input from one start. A tool can agree with the button for
  one mug and disagree for ten. Write a case for each input that matters.
- **That an agent will use the tool well.** The check calls the tool itself, with the input you give. It says
  nothing about what an AI model would send or do with the result.

A red check shows a difference, and the report prints it. Decide whether it comes from the page, from noise, or
from a start that was not the same ([Read a red check](../guides/red-check.md)).

## Waiting for the tool

Before calling a tool, the check waits up to 2 seconds for the page to register it, in every frame. The call
itself may take up to 10 seconds; raise `toolTimeoutMs` in `test.use({ webmcpParity: { ... } })` for a slower
tool.
