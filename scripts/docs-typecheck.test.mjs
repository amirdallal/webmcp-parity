// docs:typecheck's extractor and error mapping, with no tsc run. Run: node --test "scripts/*.test.mjs"
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapErrors, tsBlocks } from './docs-typecheck.mjs';

const page = [
  '# Title', //                                                   1
  '```sh', //                                                     2
  '```ts inside a shell block is not a block', //                 3
  '```', //                                                       4
  '<!-- ts-preamble: declare const page: unknown; -->', //        5
  '```ts', //                                                     6
  'const a = 1;', //                                              7
  '```', //                                                       8
  '````typescript', //                                            9
  'const b = "```";', //                                          10
  '````', //                                                      11
].join('\n');

test('finds ts and typescript blocks with their first line and hidden preamble, and skips other languages', () => {
  assert.deepEqual(tsBlocks(page), [
    { line: 7, code: 'const a = 1;', preamble: 'declare const page: unknown;' },
    { line: 10, code: 'const b = "```";', preamble: '' },
  ]);
});

test('refuses a TypeScript block it could not check: indented, tsx, or with a title', () => {
  assert.throws(() => tsBlocks('1. Step\n\n   ```ts\n   const a = 1;\n   ```'), /line 3: a TypeScript block/);
  assert.throws(() => tsBlocks('```tsx\nconst a = <b />;\n```'), /line 1/);
  assert.throws(() => tsBlocks('```ts title="x.ts"\nconst a = 1;\n```'), /line 1/);
  assert.doesNotThrow(() => tsBlocks('```text\n   ```ts inside text\n```'));
});

test('maps tsc locations back to the page and line the reader sees', () => {
  const written = [{ file: 'README_md_1.ts', page: 'README.md', line: 7 }];
  assert.equal(mapErrors('.docs-typecheck/README_md_1.ts(2,5): error TS1', written), 'README.md:7:5: error TS1');
  assert.equal(mapErrors('README_md_1.ts(1,9): error TS2', written), 'README.md:5 (hidden ts-preamble): error TS2');
  assert.equal(mapErrors('other.ts(3,1): error TS3', written), 'other.ts(3,1): error TS3');
});
