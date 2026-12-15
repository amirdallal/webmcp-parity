#!/usr/bin/env node
// canary-issue: after a failed weekly canary run (.github/workflows/canary.yml), opens or updates ONE issue in
// this repository with what failed, the browser and Playwright versions, and the output. It never comments
// twice on the same failure: each report carries a signature, and a report whose signature the issue already
// has is skipped.
//
//   node scripts/canary-issue.mjs --dir canary [--run-url URL] [--dry-run]
//
// `--dir` holds one folder per downloaded artifact: canary-<leg>/{version.txt,outcome.txt,output.txt} for each
// browser leg and canary-watch/{watch.txt,code.txt} for the watcher. The repository is $GITHUB_REPOSITORY;
// `--repo` may only repeat it. `--dry-run` prints the gh commands instead of running them.
// Everything read here is output of tests and of web pages: data, printed inside code fences, never run.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const TITLE = 'Canary: a browser or Playwright release moved WebMCP';
const AUTHOR = 'app/github-actions';
const MAX_BODY = 60_000; // GitHub refuses bodies over 65,536 characters
const TAIL_LINES = 150;

// Control characters, line and paragraph separators, and bidi overrides. Built from code points so that no
// invisible character sits in this file.
const range = (a, b) => `${String.fromCodePoint(a)}-${String.fromCodePoint(b)}`;
const INVISIBLE = new RegExp(
  `[${[[0x00, 0x08], [0x0b, 0x1f], [0x7f, 0x9f], [0x2028, 0x2029], [0x202a, 0x202e], [0x2066, 0x2069]].map(([a, b]) => range(a, b)).join('')}]`,
  'g',
);

/** Strips ANSI colours and control characters other than newline and tab. */
export const clean = (text) =>
  text
    .replace(/\r\n?/g, '\n')
    .replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '')
    .replace(INVISIBLE, '');

/** A fenced block that no backtick run inside `text` can close early. */
export function fence(text) {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const f = '`'.repeat(longest + 1);
  return `${f}text\n${text}\n${f}`;
}

const tail = (text, n = TAIL_LINES) => {
  const lines = text.trimEnd().split('\n');
  return lines.length > n ? [`(first ${lines.length - n} lines cut)`, ...lines.slice(-n)].join('\n') : lines.join('\n');
};
const read = (file) => (existsSync(file) ? clean(readFileSync(file, 'utf8')) : null);

/** Reads every artifact folder into `{ legs, watch }`. A missing file is `null`. */
export function collect(dir) {
  const legs = [];
  let watch = null;
  for (const name of existsSync(dir) ? readdirSync(dir).sort() : []) {
    const d = join(dir, name);
    if (name === 'canary-watch') watch = { code: read(join(d, 'code.txt'))?.trim() ?? null, text: read(join(d, 'watch.txt')) };
    else if (name.startsWith('canary-')) {
      legs.push({
        leg: name.slice('canary-'.length),
        version: read(join(d, 'version.txt'))?.trim() || null,
        outcome: read(join(d, 'outcome.txt'))?.trim() || null,
        output: read(join(d, 'output.txt')),
      });
    }
  }
  return { legs, watch };
}

// Drop the line:column and the ─── rule Playwright pads a title with to the terminal's width.
const title = (t) => t.replace(/:\d+:\d+ ›/, ' ›').replace(/\s*─+\s*$/, '').trim();

/**
 * Titles of the tests that failed, from the summary Playwright's line and list reporters end with:
 * `  2 failed` then one `    [canary] › file:12:3 › title` per test. Tests listed under `N flaky` (passed on a
 * retry) are left out, so a different flake next week does not change the signature.
 */
export function failedTests(output) {
  const found = [];
  let inFailed = false;
  for (const line of (output ?? '').split('\n')) {
    const header = line.match(/^ {2}\d+ (failed|flaky|passed|skipped|interrupted|did not run)\b/);
    if (header) inFailed = header[1] === 'failed';
    else if (inFailed && /^ {4}\[[^\]]+\] › /.test(line)) found.push(title(line));
    else if (inFailed && !/^ {4}/.test(line)) inFailed = false;
  }
  return found;
}

/** What failed, as `{ problems: [{ heading, version, lines, text }], signature }`. Empty when all passed. */
export function failures({ legs, watch }, expectedLegs = [], expectWatch = false) {
  const problems = [];
  if (expectWatch && !watch) {
    problems.push({ heading: 'WebMCP watcher: no results', version: null, lines: ['watch: no artifact'], text: 'The watcher job uploaded nothing: it failed before the watcher ran. See the run.' });
  }
  for (const leg of expectedLegs.filter((l) => !legs.some((x) => x.leg === l))) {
    problems.push({ heading: `${leg}: no results`, version: null, lines: [`${leg}: no artifact`], text: 'The job uploaded nothing: it failed or timed out before the tests ran. See the run.' });
  }
  for (const l of legs) {
    if (l.outcome === 'success') continue;
    const tests = failedTests(l.output);
    problems.push({
      heading: `${l.leg}: ${l.outcome === 'failure' ? 'tests failed' : `did not finish (${l.outcome ?? 'no outcome recorded'})`}`,
      version: l.version,
      lines: tests.length ? tests.map((t) => `${l.leg} ${t}`) : [`${l.leg} ${l.outcome ?? 'unknown'}`],
      text: l.output ? tail(l.output) : 'No test output: the job failed before the tests ran (install or launch). See the run.',
    });
  }
  if (watch) {
    const text = watch.text ?? '';
    const flagged = text.split('\n').filter((line, i, all) => /^ {2}\S/.test(line) && sectionOf(all, i) !== 'For information');
    if ((watch.code ?? '0') !== '0' || flagged.length) {
      problems.push({ heading: `WebMCP watcher: exit ${watch.code ?? '?'}`, version: null, lines: flagged.map((f) => `watch ${f.trim()}`), text: tail(text) });
    }
  }
  const signature = problems.length ? createHash('sha256').update(problems.flatMap((p) => p.lines).sort().join('\n')).digest('hex').slice(0, 16) : null;
  return { problems, signature };
}

function sectionOf(lines, i) {
  for (let j = i; j >= 0; j--) if (/^\S/.test(lines[j])) return lines[j].replace(/[:(].*$/, '').trim();
  return '';
}

/** The issue or comment text. */
export function report({ problems, signature }, runUrl) {
  const parts = [
    `<!-- canary-signature: ${signature} -->`,
    `The weekly canary failed${runUrl ? ` ([run](${runUrl}))` : ''}. A browser or Playwright release may have moved the WebMCP API.`,
    'Next step: read docs/explanation/webmcp-changes.md and the watcher report, then change src/surface/adapter.ts (the only code that touches the API). See docs/maintainers/webmcp-watch.md.',
  ];
  // Each problem's output gets an equal share of the room, cut from its start, so every fence stays closed.
  const share = Math.floor((MAX_BODY - 4_000) / Math.max(1, problems.length));
  for (const p of problems) {
    const text = p.text.length > share ? `(cut to fit an issue: the full output is in the run's artifacts)\n…${p.text.slice(-share)}` : p.text;
    parts.push(`### ${p.heading}`, ...(p.version ? [`Versions:\n\n${fence(p.version)}`] : []), fence(text));
  }
  return parts.join('\n\n');
}

/** Decides and does what to do. `gh(args)` runs gh and returns stdout. Returns a one-line summary. */
export function fileIssue({ repo, body, signature, gh }) {
  const open = JSON.parse(gh(['issue', 'list', '--repo', repo, '--state', 'open', '--author', AUTHOR, '--json', 'number,title', '--limit', '100']) || '[]');
  const existing = open.find((i) => i.title === TITLE);
  const file = join(mkdtempSync(join(tmpdir(), 'canary-')), 'body.md');
  writeFileSync(file, body);
  if (!existing) {
    gh(['issue', 'create', '--repo', repo, '--title', TITLE, '--body-file', file]);
    return `opened a new issue: ${TITLE}`;
  }
  const seen = JSON.parse(gh(['issue', 'view', String(existing.number), '--repo', repo, '--json', 'body,comments']) || '{}');
  const texts = [seen.body ?? '', ...(seen.comments ?? []).map((c) => c.body ?? '')];
  if (texts.some((t) => t.includes(`canary-signature: ${signature}`))) return `issue #${existing.number} already reports this failure (${signature}); nothing added`;
  gh(['issue', 'comment', String(existing.number), '--repo', repo, '--body-file', file]);
  return `commented on issue #${existing.number}`;
}

/** The repository to write to: $GITHUB_REPOSITORY, and nothing else. */
export function repoOf(argRepo, envRepo) {
  if (!envRepo) throw new Error('GITHUB_REPOSITORY is not set: this script files issues only in the repository the workflow runs in.');
  if (argRepo && argRepo !== envRepo) throw new Error(`--repo ${argRepo} is not this repository (${envRepo}); refusing.`);
  return envRepo;
}

function parseArgs(argv) {
  const o = { dir: 'canary', runUrl: '', dryRun: false, repo: '', legs: [], watch: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dir') o.dir = argv[++i];
    else if (a === '--run-url') o.runUrl = argv[++i];
    else if (a === '--repo') o.repo = argv[++i];
    else if (a === '--legs') o.legs = argv[++i].split(',').filter(Boolean);
    else if (a === '--expect-watch') o.watch = true;
    else if (a === '--dry-run') o.dryRun = true;
    else throw new Error(`unknown argument ${a}`);
  }
  return o;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let o;
  let repo;
  try {
    o = parseArgs(process.argv.slice(2));
    repo = repoOf(o.repo, process.env.GITHUB_REPOSITORY);
  } catch (err) {
    console.error(`canary-issue: ${err.message}`);
    process.exit(2);
  }
  const found = failures(collect(resolve(o.dir)), o.legs, o.watch);
  if (!found.signature) {
    console.log('canary-issue: every leg passed; nothing to report.');
  } else {
    const body = report(found, o.runUrl);
    const gh = o.dryRun
      ? (args) => (console.log(`[dry-run] gh ${args.join(' ')}`), args[1] === 'list' ? process.env.CANARY_DRY_RUN_ISSUES ?? '[]' : '{}')
      : (args) => execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
    if (o.dryRun) console.log(`[dry-run] body:\n${body}\n`);
    console.log(`canary-issue: ${fileIssue({ repo, body, signature: found.signature, gh })}`);
  }
}
