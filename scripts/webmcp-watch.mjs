#!/usr/bin/env node
// WebMCP watch: tells the maintainer when Chrome, Playwright, Firefox or the spec changes WebMCP.
//
//   node scripts/webmcp-watch.mjs            report what is new since the last run (exit 0: nothing, 10: something)
//   node scripts/webmcp-watch.mjs --update   same report, then save what was seen to the state file
//   node scripts/webmcp-watch.mjs --fixtures scripts/fixtures   read saved pages instead of the network
//
// Node 20+, standard library only. What to do with a report: docs/maintainers/webmcp-watch.md.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SOURCES, cleanText } from './webmcp-watch-sources.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_STATE = join(HERE, 'webmcp-watch.state.json');
const MAX_BYTES = 5 * 1024 * 1024;
export const EXIT = { NOTHING_NEW: 0, ALL_FAILED: 1, BAD_ARGS: 2, NEW: 10 };

/** Fetch one source as text. Refuses redirects (a moved page is reported, not followed) and big bodies. */
export async function fetchText(url, fetchImpl = fetch) {
  const res = await fetchImpl(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(20_000),
    headers: { 'User-Agent': 'webmcp-watch (Node.js script)', 'Accept-Language': 'en' },
  });
  if (res.status >= 300 && res.status < 400) {
    throw new Error(`source moved (HTTP ${res.status} to ${cleanText(res.headers.get('location') ?? '?')})`);
  }
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  if (Number(res.headers.get('content-length')) > MAX_BYTES) throw new Error(`response over ${MAX_BYTES} bytes`);
  const text = await res.text();
  if (Buffer.byteLength(text) > MAX_BYTES) throw new Error(`response over ${MAX_BYTES} bytes`);
  return text;
}

/** Compare one source's items with what the state file saw last time. */
export function diffItems(source, before, after) {
  const changes = [];
  for (const [k, it] of Object.entries(after)) {
    const old = before[k];
    if (!old) changes.push({ type: 'new', key: k, item: it });
    else if (old.t !== it.t || (old.v ?? '') !== (it.v ?? '')) changes.push({ type: 'changed', key: k, item: it, old });
  }
  if (!source.window) {
    for (const [k, it] of Object.entries(before)) if (!after[k]) changes.push({ type: 'removed', key: k, item: it });
  }
  // A new section ("chrome-999") is said by its new entries ("chrome-999#..."); keep it only when it has none.
  return changes.filter((c) => !(c.type === 'new' && changes.some((o) => o.type === 'new' && o.key.startsWith(`${c.key}#`))));
}

/**
 * Checks a parse against the last run. `broken`: the parse looks wrong, so the source is neither diffed nor saved.
 * `notes`: worth reading, but the diff still runs (a feed gap; a long-standing canary entry that went away).
 */
export function health(source, before, after) {
  const known = Object.keys(before);
  const found = Object.keys(after);
  if (found.length === 0) return { broken: [`${source.key}: parser found nothing; the page layout may have changed`], notes: [] };
  if (known.length === 0) return { broken: [], notes: [] };
  const notes = [];
  if (source.canary && before[source.canary] && !after[source.canary]) {
    notes.push(`${source.key}: long-standing entry "${source.canary}" is gone; check the page, the parser may be broken`);
  }
  if (source.window) {
    if (!known.some((k) => after[k])) notes.push(`${source.key}: none of the last-seen entries are in the feed; more may have changed than it shows (${source.url})`);
    return { broken: [], notes };
  }
  if (known.filter((k) => after[k]).length < known.length / 2) {
    return { broken: [`${source.key}: fewer than half of the last-seen entries were found; the parser may be broken`], notes };
  }
  return { broken: [], notes };
}

function describe(source, c) {
  const text = source.line(c.key, c.item);
  if (c.type === 'removed') return `REMOVED ${text}, ${source.link(c.key)}`;
  if (c.type === 'changed') return `${text} (was: ${c.old.v || c.old.t}), ${source.link(c.key)}`;
  return `${text}, ${source.link(c.key)}`;
}

/** Chrome changes a Playwright upgrade brings: Chrome versions above the old bundled Chromium, up to the new. */
function upgradeNotes(changes, prevNotes, chromeItems) {
  const major = (v) => Number((v ?? '').match(/Chromium (\d+)/)?.[1] ?? NaN);
  const oldMax = Math.max(...Object.values(prevNotes).map((it) => major(it.v)).filter(Number.isFinite));
  const lines = [];
  for (const c of changes) {
    const m = major(c.item.v);
    if (c.type !== 'new' || !Number.isFinite(m) || !Number.isFinite(oldMax) || m <= oldMax) continue;
    const hits = Object.entries(chromeItems)
      .filter(([k]) => k.includes('#') && Number(k.slice(7, k.indexOf('#'))) > oldMax && Number(k.slice(7, k.indexOf('#'))) <= m)
      .map(([k, it]) => `Chrome ${k.slice(7, k.indexOf('#'))}: ${it.t}`);
    lines.push(`Playwright ${c.item.t.replace(/^Version /, '')} moves bundled Chromium from ${oldMax} to ${m}. Chrome WebMCP changes in that range: ${hits.length ? hits.join('; ') : 'none listed'}`);
  }
  return lines;
}

async function readState(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return { checkedAt: null, sources: {} };
    throw new Error(`cannot read state file ${path}: ${e.message}`);
  }
}

/** Run the watcher once. Returns the exit code; writes the report through `print`. */
export async function run({ update = false, fixtures = null, statePath = DEFAULT_STATE, now = new Date(), print = console.log, fetchImpl } = {}) {
  const state = await readState(statePath);
  const action = [];
  const info = [];
  const warnings = [];
  const fresh = {};
  for (const source of SOURCES) {
    const before = state.sources?.[source.key]?.items ?? {};
    let after;
    try {
      const text = fixtures ? await readFile(join(fixtures, source.fixture), 'utf8') : await fetchText(source.url, fetchImpl);
      after = source.parse(text);
    } catch (e) {
      warnings.push(`${source.key}: could not read (${cleanText(e.message)}); kept its last state`);
      continue;
    }
    const check = health(source, before, after);
    warnings.push(...check.broken, ...check.notes);
    if (check.broken.length > 0) continue; // a broken parse would report everything as removed; warn instead
    fresh[source.key] = after;
    if (Object.keys(before).length === 0) {
      info.push(`${source.key}: first run, baseline of ${Object.keys(after).length} entries`);
      continue;
    }
    const changes = diffItems(source, before, after);
    const lines = changes.map((c) => describe(source, c));
    if (source.key === 'playwright-notes') lines.push(...upgradeNotes(changes, before, fresh.chrome ?? state.sources?.chrome?.items ?? {}));
    (source.kind === 'action' ? action : info).push(...lines);
  }

  const read = Object.keys(fresh).length;
  print(`WebMCP watch, ${now.toISOString().slice(0, 10)}. Last saved run: ${state.checkedAt ?? 'never'}.`);
  if (action.length) print(`\nNew, needs a look:\n${action.map((l) => `  ${l}`).join('\n')}`);
  if (info.length) print(`\nFor information:\n${info.map((l) => `  ${l}`).join('\n')}`);
  if (warnings.length) print(`\nWarnings (${read} of ${SOURCES.length} sources read cleanly):\n${warnings.map((l) => `  ${l}`).join('\n')}`);
  print(action.length ? `\n${action.length} change(s) need a look. What to do: docs/maintainers/webmcp-watch.md` : '\nNothing new that needs a look.');

  if (update) {
    const next = { checkedAt: now.toISOString().slice(0, 10), sources: { ...state.sources } };
    for (const [k, items] of Object.entries(fresh)) next.sources[k] = { items: Object.fromEntries(Object.entries(items).sort(([a], [b]) => a.localeCompare(b))) };
    await writeFile(statePath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    const skipped = SOURCES.map((s) => s.key).filter((k) => !fresh[k]);
    print(`State saved to ${statePath}${skipped.length ? `; not saved (read failed or looked broken): ${skipped.join(', ')}` : ''}.`);
  }
  if (read === 0) return EXIT.ALL_FAILED;
  return action.length ? EXIT.NEW : EXIT.NOTHING_NEW;
}

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--update') opts.update = true;
    else if (a === '--fixtures' && argv[i + 1]) opts.fixtures = resolve(argv[++i]);
    else if (a === '--state' && argv[i + 1]) opts.statePath = resolve(argv[++i]);
    else return null;
  }
  return opts;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts) {
    console.error('Usage: node scripts/webmcp-watch.mjs [--update] [--fixtures <dir>] [--state <file>]');
    process.exit(EXIT.BAD_ARGS);
  }
  run(opts).then(
    (code) => process.exit(code),
    (e) => {
      console.error(`webmcp-watch failed: ${e.message}`);
      process.exit(EXIT.ALL_FAILED);
    },
  );
}
