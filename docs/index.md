# webmcp-parity docs

A Playwright helper for developers whose pages register WebMCP tools: it fails a test when a tool and the page's
own buttons disagree. Start with the tutorial; each other page answers one question.

## Tutorial

- [Your first red check](start.md): see a check catch a real mismatch on a demo store, then pass.

## How-to guides

- [Check your own page](guides/your-page.md): write a parity case for your tool and your button.
- [Which check do I need?](guides/which-check.md): result honesty, effect parity or contract.
- [Choose what to compare](guides/state.md): read the state that matters and ignore ids and times.
- [Start both paths from the same place](guides/start-state.md): sign-in, seeded data and resets.
- [Run it in CI](guides/ci.md): GitHub Actions, and which browser build.
- [Read a red check](guides/red-check.md): what each line of the report means, and what to fix.
- [Snapshot tool contracts](guides/contracts.md): catch a tool's name, description or schema changing.

## Mismatch patterns

Each folder in [`patterns/`](../patterns/) is one bug a check catches: a broken page, a fixed page, the check,
and the exact report. CI runs every one on every pull request.

## Explanation

- [How it works](explanation/how-it-works.md): same start, settle, normalise, and what a green check proves.
- [WebMCP changes that affect you](explanation/webmcp-changes.md): browser API moves, and what to do.
