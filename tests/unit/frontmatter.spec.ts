// The pattern front-matter schema: unknown keys fail, every rule names the problem.
import { expect, test } from '@playwright/test';
import { splitFrontMatter, validateFrontMatter } from '../../patterns/_runner/frontmatter.js';

const good = ['title: T', 'summary: S.', 'check: effect-parity', 'surface: imperative', 'expect: effect-parity/state-diverged'];
const parse = (lines: string[]) => splitFrontMatter(`---\n${lines.join('\n')}\n---\n\n# T\n`).data;

test('a valid front matter passes, with a list', () => {
  const fm = validateFrontMatter(parse([...good, 'also_passes: [result-honesty]']));
  expect(fm.also_passes).toEqual(['result-honesty']);
});

test('start_cookies takes name=value pairs and refuses anything else', () => {
  expect(validateFrontMatter(parse([...good, 'start_cookies: [role=viewer, team=t1]'])).start_cookies).toEqual(['role=viewer', 'team=t1']);
  expect(() => validateFrontMatter(parse([...good, 'start_cookies: [viewer]']))).toThrow(/`start_cookies\[0\]`.*must match/);
  expect(() => validateFrontMatter(parse([...good, 'start_cookies: [role=]']))).toThrow(/`start_cookies\[0\]`.*must match/);
  expect(() => validateFrontMatter(parse([...good, 'start_cookies: [role=a b]']))).toThrow(/`start_cookies\[0\]`.*must match/);
  expect(() => validateFrontMatter(parse([...good, 'start_cookies: role=viewer']))).toThrow(/`start_cookies` must be a list/);
});

test('an unknown key fails and names the allowed keys', () => {
  expect(() => validateFrontMatter(parse([...good, 'severity: high']))).toThrow(/unknown key `severity`.*derived/);
});

test('a misspelt key fails', () => {
  expect(() => validateFrontMatter(parse([...good, 'also_pass: [x]']))).toThrow(/unknown key `also_pass`/);
});

test('missing keys, bad enums and over-long text all fail at once', () => {
  const lines = ['title: ' + 'x'.repeat(71), 'summary: S.', 'check: effect-parity', 'surface: both'];
  let message = '';
  try {
    validateFrontMatter(parse(lines));
  } catch (e) {
    message = (e as Error).message;
  }
  expect(message).toContain('missing required key `expect`');
  expect(message).toContain('`surface` must be one of: imperative, declarative');
  expect(message).toContain('`title` is 71 characters; the limit is 70');
});

test('duplicate keys and malformed lines fail', () => {
  expect(() => parse([...good, 'title: again'])).toThrow(/appears twice/);
  expect(() => parse([...good, 'not a pair'])).toThrow(/not `key: value`/);
  expect(() => splitFrontMatter('# no front matter')).toThrow(/must start with front matter/);
});
