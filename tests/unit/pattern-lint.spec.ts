// The pattern folder lint: a browser's own output variant is allowed only where it differs.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { splitFrontMatter, validateFrontMatter } from '../../patterns/_runner/frontmatter.js';
import { lintPattern } from '../../patterns/_runner/lint.js';

const source = fileURLToPath(new URL('../../patterns/error-reason-lost/', import.meta.url));

function lintCopy(change: (dir: string) => void): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'pattern-lint-'));
  try {
    cpSync(source, dir, { recursive: true });
    change(dir);
    const { data, body } = splitFrontMatter(readFileSync(join(dir, 'README.md'), 'utf8'));
    return lintPattern(dir, validateFrontMatter(data), body, { outputMayBeMissing: false });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('output.firefox.txt that differs from output.txt is allowed', () => {
  expect(lintCopy(() => {})).toEqual([]);
});

test('a variant equal to output.txt fails, and so does an unknown browser', () => {
  const same = lintCopy((d) => writeFileSync(join(d, 'output.firefox.txt'), readFileSync(join(d, 'output.txt'))));
  expect(same.join('\n')).toMatch(/`output.firefox.txt` equals output.txt/);
  const other = lintCopy((d) => writeFileSync(join(d, 'output.opera.txt'), 'x'));
  expect(other.join('\n')).toMatch(/unexpected file `output.opera.txt`/);
});
