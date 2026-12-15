---
title: The widget's tool skips the limit its own button keeps
summary: An embedded booking widget refuses 4 tickets from its button; its tool books them anyway.
check: effect-parity
surface: imperative
expect: effect-parity/state-diverged
also_passes: [result-honesty]
---

# The widget's tool skips the limit its own button keeps

## What goes wrong

The class page embeds a booking widget in an iframe. The widget's Book button keeps a limit of 2 tickets per
order. The widget also registers a `book_tickets` tool, and that tool books whatever number it is given. It is
the same bug as [stock check skipped](../stock-check-skipped/README.md); what is new is where it hides. The page
around the widget has no tools of its own, so the bug sits in a frame most tests never look inside.

## Why it matters

Widgets are often built by another team and dropped into many pages, so one tool bug ships everywhere the widget
goes. An agent books 4 tickets where a person can book 2, and the organiser finds out at the door. Tests of the
host page miss it: its own (empty) tool list is fine, and Playwright's `page.webmcp` sees the main frame
only. The check looks for tools in every frame, so it finds the widget's tool by name. That works on Chromium;
Firefox 162 lists no tools inside iframes, so this pattern runs on Chromium only. The
tool's result is honest about what it booked, so a check that only compares the result with the widget passes;
the runner proves that through `also_passes`. This pattern proves a same-origin frame; a widget served from
another origin is not covered here.

## How the check catches it

Both paths start from a fresh page. The case's UI path and state reader reach into the widget's frame, the way a
person's clicks and eyes do.

- UI path: the person types 4 and presses Book. The widget says the limit is 2 tickets per order. 0 tickets.
- Tool path: the tool books 4. The widget shows 4 tickets.

The states differ, so the check fails with `effect-parity/state-diverged`. The real output is in
[output.txt](output.txt). On the fixed page both paths show the same refusal, so the green compares two pages
that really answered, not two untouched ones.

## The fix

Inside the widget, give both paths one function and put the limit in it. In [fixed.html](fixed.html), the Book
button and the tool both call `book()`; over the limit, the tool returns `isError: true` with the widget's own
sentence. The fixture keeps the widget's page in a `<template>` and loads it with `srcdoc`, so the fixture stays
one file; a real widget is served from its own URL, and on the same origin the check works the same.
Compare it with [broken.html](broken.html); the check is in [check.ts](check.ts).
