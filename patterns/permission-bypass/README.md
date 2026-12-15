---
title: The tool deletes what the page hides from a viewer
summary: The page shows a viewer no Delete button; the delete tool deletes the item anyway.
check: effect-parity
surface: imperative
expect: effect-parity/state-diverged
also_passes: [result-honesty]
start_cookies: [role=viewer]
---

# The tool deletes what the page hides from a viewer

## What goes wrong

The page lists a team's items. Editors get a Delete button on each item; a viewer gets none, only the line
"Only editors can delete items." The `delete_item` tool was written separately and never asks who is signed in.
So an agent working for a viewer can delete what that viewer cannot.

## Why it matters

This is a permission check that exists only in the page's buttons. Anyone whose agent can call the tool gets
the editor's power without the editor's role, and the item is gone for the whole team. The tool's result is
honest ("Deleted "Q3 plan". 2 items left.", and the page shows 2), so a check that only compares the result
with the screen passes. The runner proves that through `also_passes`. Only comparing the two paths shows the
bug.

## How the check catches it

Both paths start from a fresh page, signed in as a viewer. The front matter's `start_cookies` line sets that
cookie on the test's page, and every fresh path starts with its cookies, the same way a sign-in in your own
test does.

- UI path: the viewer sees the three items and the rule, and no Delete button. The list stays at 3.
- Tool path: the tool deletes "Q3 plan". The list shows 2.

The states differ, so the check fails with `effect-parity/state-diverged`. The real output is in
[output.txt](output.txt). The case sets `expectsChange: false`, because a viewer's delete is meant to change
nothing; without it, the fixed page would stop because neither path changed anything. The pattern starts as a
viewer only, so it proves the viewer is refused; it does not prove an editor can still delete. Give that its
own case with an editor's sign-in.

## The fix

Give both paths one function, and put the permission rule inside it. In [fixed.html](fixed.html), the Delete
button and the tool both call `deleteItem()`, which asks `canDelete()` first. For a viewer the tool returns
`isError: true` with the page's own sentence ("Only editors can delete items."). The cookie here only stands in
for a signed-in session: on a real site the rule belongs on the server, and the tool and the button should both
reach it. Compare it with [broken.html](broken.html); the check is in [check.ts](check.ts).
