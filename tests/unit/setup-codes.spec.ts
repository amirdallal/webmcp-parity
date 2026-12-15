// The setup-code table lists exactly the `setup/...` codes the source raises, so the cheat sheet built
// from it cannot miss one or list one that no longer exists.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { builtInChecks } from '../../src/checks/registry.js';
import { setupCodes } from '../../src/surface/setup-codes.js';

const SRC = new URL('../../src/', import.meta.url);

function sourceFiles(dir: URL): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((d) => d.isFile() && d.name.endsWith('.ts'))
    .map((d) => join(d.parentPath, d.name));
}

test('every setup code raised in src/ is in the table, and every code in the table is raised', () => {
  const raised = new Set<string>();
  for (const file of sourceFiles(SRC)) {
    if (file.endsWith('setup-codes.ts')) continue;
    for (const m of readFileSync(file, 'utf8').matchAll(/['"`](setup\/[a-z0-9-]+)['"`]/g)) raised.add(m[1]!);
  }
  expect([...raised].sort()).toEqual(Object.keys(setupCodes).sort());
});

test('a setup code names only a check that exists, and says what happened on one line', () => {
  for (const [code, info] of Object.entries(setupCodes)) {
    if ('check' in info) expect(builtInChecks.has(info.check), `${code} names check "${info.check}"`).toBe(true);
    expect(info.says, code).toMatch(/^[A-Z].*\.$/);
    expect(info.says, `${code}: one line in the cheat sheet`).not.toContain('\n');
  }
});
