#!/usr/bin/env node
// docs:typecheck: every TypeScript block a reader sees in README.md, AGENTS.md and the skill file compiles
// against the package's two entry points, `webmcp-parity` and `webmcp-parity/demo`. Run: npm run docs:typecheck
//
// Each ```ts block becomes one file in .docs-typecheck/ and tsc checks them all with the repo's settings
// (tsconfig.json's `paths` map the two entry points to their source; any other `webmcp-parity/...` path fails).
// A block that is a fragment (it uses `page` or `expect` from the surrounding text) gets a hidden preamble:
// an HTML comment on the line right above the fence, which the reader never sees:
//   <!-- ts-preamble: import { expect } from 'webmcp-parity'; declare const page: import('@playwright/test').Page; -->
// Errors are reported at the line of the Markdown file. Node standard library + the repo's typescript only.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** The pages whose code blocks a reader copies. */
export const PAGES = ['README.md', 'AGENTS.md', 'skills/webmcp-parity/SKILL.md'];
const OUT = join(ROOT, '.docs-typecheck');
const PREAMBLE = /^<!-- ts-preamble: (.*) -->$/;

/**
 * The TypeScript blocks of one Markdown text: `{ line, code, preamble }`, where `line` is the 1-based line of
 * the block's first code line and `preamble` the hidden comment's code ('' when there is none).
 */
export function tsBlocks(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  for (let i = 0; i < lines.length; i++) {
    // A TypeScript block this script would not check (indented in a list, tsx, or with a title) is refused, so
    // "every block compiles" holds. Rewrite it as a top-level ```ts block.
    const odd = lines[i].match(/^(\s*)(`{3,}|~{3,})\s*(\w+)(.*)$/);
    if (odd && /^(ts|tsx|typescript|mts|cts)$/.test(odd[3]) && (odd[1] || odd[4].trim() || !/^(ts|typescript)$/.test(odd[3]))) {
      throw new Error(`line ${i + 1}: a TypeScript block docs:typecheck cannot check ("${lines[i].trim()}"); make it a top-level \`\`\`ts block`);
    }
    const open = lines[i].match(/^(`{3,}|~{3,})\s*(ts|typescript)\s*$/);
    if (!open) {
      const fence = lines[i].match(/^(`{3,}|~{3,})/);
      if (fence) i = closingFence(lines, i, fence[1]); // skip other languages' blocks whole
      continue;
    }
    const end = closingFence(lines, i, open[1]);
    const preamble = i > 0 ? (lines[i - 1].match(PREAMBLE)?.[1] ?? '') : '';
    blocks.push({ line: i + 2, code: lines.slice(i + 1, end).join('\n'), preamble });
    i = end;
  }
  return blocks;
}

function closingFence(lines, start, fence) {
  for (let j = start + 1; j < lines.length; j++) if (lines[j].startsWith(fence[0].repeat(fence.length)) && !lines[j].slice(fence.length).trim()) return j;
  return lines.length;
}

/** Writes one .ts file per block and the tsconfig that checks them. Returns `[{ file, page, line }]`. */
export function writeBlocks(root = ROOT, out = OUT) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const written = [];
  for (const page of PAGES) {
    let blocks;
    try {
      blocks = tsBlocks(readFileSync(join(root, page), 'utf8'));
    } catch (err) {
      console.error(`docs:typecheck: ${page} ${err.message}`);
      process.exit(1);
    }
    blocks.forEach((b, n) => {
      const file = `${page.replace(/[/.]/g, '_')}_${n + 1}.ts`;
      // The preamble shares line 1 with nothing else, so tsc's line L is the page's line b.line + L - 2.
      writeFileSync(join(out, file), `${b.preamble}\n${b.code}\n`);
      written.push({ file, page, line: b.line });
    });
  }
  const tsconfig = { extends: '../tsconfig.json', compilerOptions: { moduleDetection: 'force', noEmit: true }, include: ['*.ts'] };
  writeFileSync(join(out, 'tsconfig.json'), `${JSON.stringify(tsconfig, null, 2)}\n`);
  return written;
}

/** Rewrites tsc's `file(line,col)` locations to the Markdown page and line the reader sees. */
export function mapErrors(output, written) {
  const byFile = new Map(written.map((w) => [w.file, w]));
  return output.replace(/(?:\.docs-typecheck[\\/])?([\w-]+\.ts)\((\d+),(\d+)\)/g, (all, file, line, col) => {
    const w = byFile.get(file);
    if (!w) return all;
    const l = Number(line);
    return l === 1 ? `${w.page}:${w.line - 2} (hidden ts-preamble)` : `${w.page}:${w.line + l - 2}:${col}`;
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const written = writeBlocks();
  const pkgJson = createRequire(import.meta.url).resolve('typescript/package.json');
  const tsc = join(dirname(pkgJson), JSON.parse(readFileSync(pkgJson, 'utf8')).bin.tsc);
  const r = spawnSync(process.execPath, [tsc, '-p', join(OUT, 'tsconfig.json'), '--pretty', 'false'], { cwd: ROOT, encoding: 'utf8' });
  const output = mapErrors(`${r.stdout ?? ''}${r.stderr ?? ''}`, written).trim();
  if (r.status !== 0) {
    console.error(`docs:typecheck: a code block does not compile:\n\n${output}`);
    process.exit(1);
  }
  console.log(`docs:typecheck: ${written.length} TypeScript blocks in ${PAGES.join(', ')} compile`);
}
