#!/usr/bin/env node
// docs:check: keeps the hand-written docs honest. Node standard library only. Run: npm run docs:check
//
// It fails when:
//   1. a hand-written page names the browser global (modelContext) outside the two pages allowed to
//      (the churn rule: when Chrome moves the API, only those two pages change);
//   2. a page links a file that does not exist;
//   3. an embedded block differs from its source: `<!-- embed: <file>#<region> -->` ... `<!-- /embed -->`
//      must hold exactly that region of the file, or the whole file (output and markdown files);
//   4. a page that must embed all its code has a code block outside an embed;
//   5. a `#region` in docs/examples is not embedded anywhere, or an output file is never shown;
//   6. a page embeds all its code blocks but is missing from EMBED_PAGES.
// `npm run docs:check -- --write` copies every embed's source into its page, then checks the rest.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = join(ROOT, 'docs');
const EXAMPLES = join(DOCS, 'examples');
const rel = (p) => relative(ROOT, p).split(sep).join('/');

/** The only hand-written pages that may name the browser global. */
const GLOBAL_ALLOWED = new Set(['docs/guides/ci.md', 'docs/explanation/webmcp-changes.md']);
/** Not hand-written user docs: folders the docs build generates. */
const NOT_HAND_WRITTEN = ['docs/patterns/', 'docs/reference/', 'docs/examples/'];
/**
 * Pages whose every code block must be embedded from a file CI runs. A page that embeds all its code today
 * must be listed (rule 6), so a later hand-pasted block cannot slip in.
 */
export const EMBED_PAGES = new Set([
  'docs/guides/your-page.md',
  'docs/guides/which-check.md',
  'docs/guides/state.md',
  'docs/guides/start-state.md',
  'docs/guides/red-check.md',
  'docs/explanation/how-it-works.md',
  'docs/guides/contracts.md',
]);
const GLOBAL = /modelContext/;
const FENCE_LANG = { '.ts': 'ts', '.txt': 'text' };

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)],
  );
}

/** `// #region name` ... `// #endregion` blocks of a source file, dedented by their smallest indent. */
export function regionsOf(text, file, problems) {
  const regions = new Map();
  let open = null;
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const start = line.match(/^\s*\/\/ #region (\S+)\s*$/);
    if (start) {
      if (open) problems.push(`${file}: region "${start[1]}" starts inside region "${open.name}".`);
      if (regions.has(start[1])) problems.push(`${file}: region "${start[1]}" is defined twice.`);
      open = { name: start[1], lines: [] };
    } else if (/^\s*\/\/ #endregion\s*$/.test(line)) {
      if (!open) problems.push(`${file}: #endregion with no #region.`);
      else regions.set(open.name, dedent(open.lines));
      open = null;
    } else if (open) open.lines.push(line);
  }
  if (open) problems.push(`${file}: region "${open.name}" is never closed.`);
  return regions;
}

function dedent(lines) {
  const indents = lines.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length);
  const by = indents.length ? Math.min(...indents) : 0;
  return lines.map((l) => l.slice(by)).join('\n').trim();
}

/** The page text with fenced code blocks blanked out, line count kept. */
const withoutFences = (text) => text.replace(/^```[\s\S]*?^```/gm, (m) => m.replace(/[^\n]/g, ''));

/** With `write`, embedded blocks are rewritten from their sources instead of reported. */
export function checkDocs({ write = false } = {}) {
  const problems = [];
  const pages = walk(DOCS).filter((f) => f.endsWith('.md'));
  const handWritten = pages.filter((f) => !NOT_HAND_WRITTEN.some((p) => rel(f).startsWith(p)));
  const sources = new Map(); // file -> regions
  const used = new Set(); // "file#region" and whole files that some page embeds

  const regionsFor = (file) => {
    if (!sources.has(file)) sources.set(file, regionsOf(readFileSync(file, 'utf8'), rel(file), problems));
    return sources.get(file);
  };
  for (const f of walk(EXAMPLES).filter((f) => f.endsWith('.spec.ts'))) regionsFor(f);

  for (const page of pages) {
    const name = rel(page);
    const text = readFileSync(page, 'utf8').replace(/\r\n/g, '\n');
    const lineOf = (index) => text.slice(0, index).split('\n').length;

    // 1. The churn rule.
    if (handWritten.includes(page) && !GLOBAL_ALLOWED.has(name)) {
      text.split('\n').forEach((line, i) => {
        if (GLOBAL.test(line)) {
          problems.push(`${name}:${i + 1}: names the browser global (modelContext). Only ${[...GLOBAL_ALLOWED].join(' and ')} may; link to them instead.`);
        }
      });
    }

    // 2. Relative links.
    for (const m of withoutFences(text).matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      const target = m[1];
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#')) continue;
      const path = resolve(dirname(page), decodeURIComponent(target.split('#')[0]));
      if (!existsSync(path)) {
        problems.push(`${name}:${lineOf(m.index)}: links ${target}, which does not exist.`);
      }
    }

    // 3. Embeds, and 4. code outside them.
    const embedded = [];
    const fixes = [];
    for (const m of text.matchAll(/<!-- embed: (\S+?) -->\n([\s\S]*?)\n?<!-- \/embed -->/g)) {
      embedded.push([m.index, m.index + m[0].length]);
      const [path, region] = m[1].split('#');
      const file = resolve(dirname(page), path);
      const where = `${name}:${lineOf(m.index)}`;
      if (!existsSync(file)) {
        problems.push(`${where}: embeds ${m[1]}, which does not exist.`);
        continue;
      }
      let expected;
      if (region) {
        expected = regionsFor(file).get(region);
        if (expected === undefined) {
          problems.push(`${where}: embeds ${m[1]}, but ${rel(file)} has no region "${region}".`);
          continue;
        }
        used.add(`${rel(file)}#${region}`);
      } else {
        expected = readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trim();
        used.add(rel(file));
      }
      const ext = file.slice(file.lastIndexOf('.'));
      if (ext !== '.md') {
        const lang = FENCE_LANG[ext];
        if (!lang) {
          problems.push(`${where}: embeds ${m[1]}; only .ts, .txt and .md files can be embedded.`);
          continue;
        }
        expected = `\`\`\`${lang}\n${expected}\n\`\`\``;
      }
      if (m[2].trim() !== expected) {
        if (write) fixes.push([m[0], `<!-- embed: ${m[1]} -->\n${expected}\n<!-- /embed -->`]);
        else problems.push(`${where}: the block differs from ${m[1]}. Run \`npm run docs:check -- --write\` and review the diff.`);
      }
    }
    if (fixes.length) writeFileSync(page, fixes.reduce((t, [from, to]) => t.replace(from, () => to), text));
    const opens = (text.match(/<!-- embed: /g) ?? []).length;
    if (opens !== embedded.length) problems.push(`${name}: an <!-- embed: ... --> marker has no matching <!-- /embed -->.`);
    const loose = [...text.matchAll(/^```/gm)].filter((m) => !embedded.some(([a, b]) => m.index > a && m.index < b));
    if (EMBED_PAGES.has(name)) {
      for (const m of loose) {
        problems.push(`${name}:${lineOf(m.index)}: a code block outside an embed. Put the code in docs/examples and embed it.`);
      }
    } else if (embedded.length && !loose.length) {
      // 6. A page whose code is all embedded joins the list, so it stays that way.
      problems.push(`${name}: every code block is embedded, so add the page to EMBED_PAGES in scripts/docs-check.mjs.`);
    }
  }

  // 5. Nothing in docs/examples is written for no page.
  for (const [file, regions] of sources) {
    for (const region of regions.keys()) {
      if (!used.has(`${rel(file)}#${region}`)) problems.push(`${rel(file)}: region "${region}" is not embedded by any page.`);
    }
  }
  for (const file of walk(join(EXAMPLES, 'output'))) {
    if (!used.has(rel(file))) problems.push(`${rel(file)}: no page embeds this output.`);
  }
  for (const page of EMBED_PAGES) if (!existsSync(join(ROOT, page))) problems.push(`${page}: listed in EMBED_PAGES but missing.`);
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const problems = checkDocs({ write: process.argv.includes('--write') });
  if (problems.length) {
    console.error(`docs:check found ${problems.length} problem(s):\n`);
    for (const p of problems) console.error(`- ${p}\n`);
    process.exit(1);
  }
  console.log('docs:check: ok');
}
