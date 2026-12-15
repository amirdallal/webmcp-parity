// Builds the cheat-sheet table on docs/guides/which-check.md from the checks' own `reasons` tables,
// so the page cannot list a code the code does not have. The page embeds output/cheat-sheet.md.
// A check registered in builtInChecks joins the table on the next --update-snapshots run.
// The setup/* rows come from the package's setupCodes table: codes for a check that could not run.
import { builtInChecks, setupCodes, test } from 'webmcp-parity';
import { matchOutput } from './output.js';

/** The matcher that runs each built-in check. A check missing here is shown with toPassToolCheck. */
const MATCHERS: Record<string, string> = {
  'result-honesty': 'toHaveHonestToolResult',
  'effect-parity': 'toHaveToolParity',
  contract: 'toMatchToolContracts',
};
/** What each matcher takes. A contract snapshot needs no case. */
const ARGS: Record<string, string> = { contract: '' };

const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
const matcherOf = (name: string) =>
  MATCHERS[name] ? `\`${MATCHERS[name]}(${ARGS[name] ?? 'case'})\`` : `\`toPassToolCheck(${name}, case)\``;

test('the cheat sheet matches the checks', async ({}, testInfo) => {
  const rows = ['| Matcher | Reason code | Default severity | What it means |', '|---|---|---|---|'];
  for (const [name, check] of builtInChecks) {
    for (const [reason, r] of Object.entries(check.reasons)) {
      rows.push(`| ${matcherOf(name)} | \`${name}/${reason}\` | ${r.severity} | ${cell(r.says)} |`);
    }
  }
  // Not a finding about the page: the check could not run. The test fails even under .not.
  for (const [code, info] of Object.entries(setupCodes)) {
    const matcher = 'check' in info ? matcherOf(info.check) : 'any';
    rows.push(`| ${matcher} | \`${code}\` | blocked | ${cell(info.says)} |`);
  }
  matchOutput(testInfo, 'cheat-sheet.md', rows.join('\n'));
});
