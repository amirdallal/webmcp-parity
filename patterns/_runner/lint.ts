// Checks a pattern folder's shape: the five files (plus an optional per-browser output), the four headings, the H1, the diff cap between
// broken.html and fixed.html, and the one registration line. Returns every problem found.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FrontMatter } from './frontmatter.js';
// The runner is repo code, not user code, so it may use an internal helper.
import { lineDiff } from '../../src/core/diff.js';

export const FILES = ['README.md', 'broken.html', 'fixed.html', 'check.ts', 'output.txt'];
export const HEADINGS = ['## What goes wrong', '## Why it matters', '## How the check catches it', '## The fix'];
/** Every imperative fixture reaches WebMCP through exactly this line (see CONTENT-MODEL.md). */
export const REGISTRATION_LINE = 'const mc = document.modelContext ?? navigator.modelContext;';
export const MAX_DIFF_LINES = 40;
/** A browser's own report, where it differs from output.txt (Chromium's). */
export const OUTPUT_VARIANT = /^output\.(firefox|webkit)\.txt$/;

export function lintPattern(dir: string, fm: FrontMatter, body: string, opts: { outputMayBeMissing: boolean }): string[] {
  const errs: string[] = [];
  const present = readdirSync(dir);
  for (const f of present) {
    if (FILES.includes(f)) continue;
    if (OUTPUT_VARIANT.test(f)) {
      const text = (name: string) => readFileSync(join(dir, name), 'utf8').replace(/\r\n/g, '\n');
      const same = existsSync(join(dir, 'output.txt')) && text(f) === text('output.txt');
      if (same) errs.push(`\`${f}\` equals output.txt; delete it (a variant exists only where that browser's report differs).`);
      continue;
    }
    errs.push(`unexpected file \`${f}\`; a pattern folder holds only ${FILES.join(', ')} (and output.firefox.txt or output.webkit.txt where that browser's report differs).`);
  }
  for (const f of FILES) {
    if (!existsSync(join(dir, f)) && !(f === 'output.txt' && opts.outputMayBeMissing)) errs.push(`missing \`${f}\`.`);
  }

  const lines = body.split(/\r?\n/);
  const h1 = lines.filter((l) => /^# /.test(l));
  if (h1.length !== 1 || h1[0] !== `# ${fm.title}`) errs.push(`the README needs exactly one H1, equal to the title: "# ${fm.title}".`);
  const h2 = lines.filter((l) => /^## /.test(l));
  if (h2.join('\n') !== HEADINGS.join('\n')) {
    errs.push(`the README's H2 headings must be, in order: ${HEADINGS.join(' | ')}. Found: ${h2.join(' | ') || 'none'}.`);
  }

  const broken = existsSync(join(dir, 'broken.html')) ? readFileSync(join(dir, 'broken.html'), 'utf8') : '';
  const fixed = existsSync(join(dir, 'fixed.html')) ? readFileSync(join(dir, 'fixed.html'), 'utf8') : '';
  const { onlyA, onlyB } = lineDiff(broken.split(/\r?\n/), fixed.split(/\r?\n/));
  if (onlyA.length + onlyB.length > MAX_DIFF_LINES) {
    errs.push(`broken.html and fixed.html differ by ${onlyA.length + onlyB.length} lines; keep the fix within ${MAX_DIFF_LINES}.`);
  }
  if (fm.surface === 'imperative') {
    for (const [name, html] of [['broken.html', broken], ['fixed.html', fixed]] as const) {
      const count = html.split(/\r?\n/).filter((l) => l.trim() === REGISTRATION_LINE).length;
      const other = /modelContext/.test(html.split(/\r?\n/).filter((l) => l.trim() !== REGISTRATION_LINE).join('\n'));
      if (count !== 1 || other) errs.push(`${name} must reach WebMCP through exactly one line, \`${REGISTRATION_LINE}\`, and nowhere else.`);
    }
  }
  if (/https?:\/\/(?!patterns\.test)/.test(broken + fixed)) errs.push('fixtures must be self-contained: no external hosts.');
  return errs;
}
