# Decisions

Append-only. A later entry may supersede an earlier one; earlier entries are never edited.

## D-001 · 2026-12-14 · Name: webmcp-parity
The package is `webmcp-parity`, unscoped, on npm and GitHub. The working title "WebMCP Twin" was dropped because "twin" reads as "test double", the opposite of what the tool does. A descriptive name is easier to find.

## D-002 · 2026-12-14 · What it proves
Two checks, both in v1: result honesty (a tool's returned result matches what the page then shows) and effect parity (the tool path and the click path, from the same start, end in the same state). Contract snapshots of each tool's name, description and input schema ship in the same package, so one install covers it. Defaults work with no configuration; a custom state reader is optional.

## D-003 · 2026-12-14 · Claim only what CI proves
The README's browser matrix lists only builds CI runs. Chromium is required. Firefox is included only if a real run proves it. WebKit is unsupported until it implements WebMCP.

## D-004 · 2026-12-14 · No test double
If no available browser build exposes real WebMCP, the project pauses. It does not ship a check that only ever runs against an injected stand-in.

## D-005 · 2026-12-14 · Page-supplied tool data is untrusted
Tool names, descriptions, schemas and results come from the page under test. The library reports and asserts on them and never follows them. It tests the developer's own pages; examples never point at third-party sites.

## D-006 · 2026-12-14 · Playwright first, MIT
v1 is a Playwright helper. The licence is MIT.

## D-007 · 2026-12-14 · Contract snapshots include annotations
Extends D-002. A contract snapshot also stores each tool's annotations as Playwright reports them (`readOnly`, `consequential`, `untrustedContent`), compared under `contract/annotations-changed` (high). Snapshot format version 1 includes them, so no migration is needed later. Drafted during the contract-check work; accepted; reversible.

## D-008 · 2026-12-15 · Public home
The repository went public with a fresh history of one commit. The earlier build history stays in a private, archived repository. Development continues here, in public: every change lands through a pull request, and `main` requires the CI checks to pass. Workflows on pull requests from outside contributors' forks run only after a maintainer approves them.
