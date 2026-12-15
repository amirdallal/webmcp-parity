#!/usr/bin/env node
// agent-files-check: the files that tell coding agents how to use webmcp-parity must never name an API
// that does not exist. Standard library only. Run from the repo root:
//   node scripts/agent-files-check.mjs           check; exit 1 with one line per problem
//   node scripts/agent-files-check.mjs --write   regenerate the generated blocks, then check
//
// For AGENTS.md, skills/webmcp-parity/SKILL.md and README.md it checks that:
//   - every `import { … } from 'webmcp-parity[/sub]'` names an entry in package.json `exports`, and only
//     names that entry exports;
//   - every matcher named like `to…Tool…` is one of the package's matchers;
//   - every API-shaped name (defineX, runX, formatX, withX, openX, XError, CONST_CASE…) that is called
//     or quoted as code is exported;
//   - every `expect(…).toX(` matcher is this package's or Playwright's; no default import from the package;
//   - every key written in `defineToolCase({ … })` or `webmcpParity: { … }` is a real field;
//   - every reason code `<check>/<reason>` belongs to a real check and is in its table;
//   - every `npm run <script>` exists in package.json;
//   - the generated blocks (exports, reason codes) match the source;
//   - SKILL.md's front matter follows the Agent Skills rules, and its body stays under the 5k-token budget.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkCode } from './agent-files-rules.mjs';
import { readSource } from './agent-files-source.mjs';

export const FILES = ['AGENTS.md', 'skills/webmcp-parity/SKILL.md', 'README.md'];
const SKILL = 'skills/webmcp-parity/SKILL.md';
// Names that look like API but belong to JavaScript, the browser or Playwright.
const NOT_OURS = new Set(['Error', 'TypeError', 'RangeError', 'SyntaxError', 'OperationError', 'AbortError', 'DOMException', 'TimeoutError']);
const API_SHAPE = /^(?:(?:define|run|format|with|open|builtIn|default|create|make)[A-Z][\w]*|[A-Z][A-Za-z]*Error|[A-Z][A-Z0-9]*_[A-Z0-9_]+)$/;
const ENV_VAR = /^(?:PW|PLAYWRIGHT|NODE|CI|DEBUG|GITHUB)_/;
// Matchers named like this package's, even in prose (expect(...).toX( calls are checked in agent-files-rules.mjs).
const MATCHER_SHAPE = /\b(to[A-Z]\w*(?:Tool|Contract|Parity)\w*)\b/g;
const CODE_SHAPE = /(?<![\w./-])([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\/([a-z][a-z0-9]*(?:-[a-z0-9]+)*)(?![\w/.-])/g;
const IMPORT = /import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g;
// Markdown fences, both the code inside them and inline `code` spans: where API names are written as code.
const FENCED = /^(```|~~~)[^\n]*\n([\s\S]*?)^\1\s*$/gm;
const INLINE = /`([^`\n]+)`/g;

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

/** The generated blocks, keyed by marker name, built from the source. */
export function generatedBlocks(src) {
  const exportsBlock = [...src.entries]
    .map(([spec, names]) => `- \`${spec}\`: ${[...names].sort().map((n) => `\`${n}\``).join(', ')}`)
    .join('\n');
  const rows = [...src.codes].map(([code, r]) =>
    `| \`${code}\` | ${r.severity} | ${(r.says || 'The check could not run, so nothing was judged. The report says why and what to fix.').replace(/\|/g, '\\|')} |`);
  const reasonsBlock = ['| Code | Severity | Meaning |', '|---|---|---|', ...rows].join('\n');
  return { exports: exportsBlock, reasons: reasonsBlock };
}

const marker = (name) => new RegExp(`(<!-- generated:${name} start[^>]*-->\\n)([\\s\\S]*?)\\n?(<!-- generated:${name} end -->)`);

/** Rewrites every generated block in `text`; returns the new text. */
export function fillBlocks(text, blocks) {
  let out = text;
  for (const [name, body] of Object.entries(blocks)) out = out.replace(marker(name), (_, a, _b, c) => `${a}${body}\n${c}`);
  return out;
}

function checkSkillFrontMatter(text, problems) {
  const fm = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!fm) return problems.push(`${SKILL}:1: missing front matter (name, description)`);
  const field = (k) => fm[1].match(new RegExp(`^${k}:\\s*(.*)$`, 'm'))?.[1]?.trim().replace(/^(['"])(.*)\1$/, '$2');
  const name = field('name');
  const description = field('description');
  if (!name || name.length > 64 || !/^[a-z0-9-]+$/.test(name) || /anthropic|claude/.test(name)) {
    problems.push(`${SKILL}: front matter name "${name ?? ''}" must be 1-64 lowercase letters, digits or hyphens, without "anthropic" or "claude"`);
  }
  if (!description || description.length > 1024) {
    problems.push(`${SKILL}: front matter description must be 1-1024 characters (now ${description?.length ?? 0})`);
  }
  const body = text.slice(fm[0].length);
  if (body.length > 20000) problems.push(`${SKILL}: body is ${body.length} characters; keep it under 20000 (about 5k tokens)`);
}

/** Checks one file's text against the source. Returns problem lines. */
export function checkText(file, text, src, scripts) {
  const problems = [];
  const say = (index, msg) => problems.push(`${file}:${lineOf(text, index)}: ${msg}`);

  for (const m of text.matchAll(IMPORT)) {
    const spec = m[2];
    if (!spec.startsWith(src.name)) continue;
    const names = src.entries.get(spec);
    if (!names) {
      say(m.index, `imports from '${spec}', which package.json "exports" does not offer (it offers ${[...src.entries.keys()].join(', ')})`);
      continue;
    }
    for (const part of m[1].split(',')) {
      const n = part.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0];
      if (n && !names.has(n)) say(m.index, `\`${n}\` is not exported by '${spec}'`);
    }
  }
  for (const m of text.matchAll(MATCHER_SHAPE)) {
    if (!src.matchers.has(m[1])) say(m.index, `matcher \`${m[1]}\` does not exist (matchers: ${[...src.matchers].join(', ')})`);
  }
  const codeSpans = [...text.matchAll(FENCED)].map((m) => ({ text: m[2], at: m.index + m[0].indexOf(m[2]) }));
  for (const m of text.replace(FENCED, (s) => ' '.repeat(s.length)).matchAll(INLINE)) codeSpans.push({ text: m[1], at: m.index + 1 });
  for (const span of codeSpans) {
    for (const t of span.text.matchAll(/(?<![\w.$])([A-Za-z_$][\w$]*)/g)) {
      const n = t[1];
      if (!API_SHAPE.test(n) || NOT_OURS.has(n) || ENV_VAR.test(n) || src.allExports.has(n) || src.members.has(n)) continue;
      // AGENTS.md is for contributors, so it may also name the repo's internal exports.
      if (file === 'AGENTS.md' && src.repoExports.has(n)) continue;
      say(span.at + t.index, `\`${n}\` looks like part of the API but is not exported (check src/index.ts)`);
    }
    checkCode(span, src, say);
  }
  const reasonSuffixes = new Set([...src.codes.keys()].map((c) => c.split('/')[1]));
  for (const m of text.matchAll(CODE_SHAPE)) {
    const code = `${m[1]}/${m[2]}`;
    if (src.checkNames.has(m[1]) && !src.codes.has(code)) say(m.index, `reason code \`${code}\` does not exist in the source`);
  }
  // A whole code span shaped like a reason code, with a real reason but an unknown check name.
  for (const m of text.matchAll(INLINE)) {
    const c = m[1].match(/^([a-z][a-z0-9-]*)\/([a-z][a-z0-9-]*)$/);
    if (c && !src.checkNames.has(c[1]) && reasonSuffixes.has(c[2])) {
      say(m.index, `reason code \`${m[1]}\` names no real check (checks: ${[...src.checkNames].join(', ')})`);
    }
  }
  for (const m of text.matchAll(/\bnpm run ([\w:-]+)/g)) {
    if (!(m[1] in scripts)) say(m.index, `\`npm run ${m[1]}\` is not a script in package.json`);
  }
  const blocks = generatedBlocks(src);
  for (const [name, body] of Object.entries(blocks)) {
    const found = text.match(marker(name));
    if (found && found[2] !== body) say(found.index, `the generated ${name} block is stale: run node scripts/agent-files-check.mjs --write`);
  }
  if (file === SKILL) checkSkillFrontMatter(text, problems);
  return problems;
}

/** Checks (and with `write`, first regenerates) every agent file under `root`. */
export function run(root, { write = false } = {}) {
  const src = readSource(root);
  const scripts = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts ?? {};
  const problems = [];
  for (const file of FILES) {
    const path = join(root, file);
    if (!existsSync(path)) {
      if (file !== 'README.md') problems.push(`${file}: missing`);
      continue;
    }
    let text = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
    if (write) {
      const filled = fillBlocks(text, generatedBlocks(src));
      if (filled !== text) writeFileSync(path, filled);
      text = filled;
    }
    problems.push(...checkText(file, text, src, scripts));
  }
  return problems;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const problems = run(process.cwd(), { write: process.argv.includes('--write') });
  for (const p of problems) console.log(p);
  console.error(problems.length ? `agent-files-check: ${problems.length} problem(s)` : 'agent-files-check: every name in the agent files exists');
  process.exit(problems.length ? 1 : 0);
}
