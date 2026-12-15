// The pattern runner, written once. For each folder under patterns/ it proves the pattern red on
// broken.html (with exactly the `expect` reason code), proves every `also_passes` check green on
// broken.html, proves the check green on fixed.html, and compares the report with output.txt
// (or output.<browser>.txt, where that browser's report differs from Chromium's).
// Adding a pattern never touches this file.
//
// Update output.txt files with: npx playwright test --project=chromium --update-snapshots
import { existsSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { BrowserContext, Page } from '@playwright/test';
import { builtInChecks, expect, formatVerdict, runCheck, test, type ToolCase, type Verdict } from 'webmcp-parity';
import { splitFrontMatter, validateFrontMatter } from './frontmatter.js';
import { lintPattern } from './lint.js';

const ROOT = new URL('..', import.meta.url);
const HOST = 'https://patterns.test';
const ids = readdirSync(ROOT, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith('_'))
  .map((d) => d.name)
  .sort();

/** Serves the pattern folder at https://patterns.test/<id>/ (a secure context with no real host). */
async function serve(context: BrowserContext, id: string, dir: string) {
  await context.route(`${HOST}/${id}/*.html`, (route) => {
    const file = new URL(route.request().url()).pathname.split('/').pop()!;
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: readFileSync(join(dir, file), 'utf8') });
  });
}

/** A runner error: the pattern could go red or green for the wrong reason. Not a reason code. */
function assertRan(v: Verdict, label: string) {
  if (v.status === 'blocked' || !v.trace.toolCalled) {
    throw new Error(`runner: tool not called on ${label} (${v.trace.toolName}).\n${formatVerdict(v)}`);
  }
}

for (const id of ids) {
  const dir = fileURLToPath(new URL(`${id}/`, ROOT));
  test(id, async ({ page, browserName }, testInfo) => {
    const updating = testInfo.config.updateSnapshots === 'all' || testInfo.config.updateSnapshots === 'changed';
    const { data, body } = splitFrontMatter(readFileSync(join(dir, 'README.md'), 'utf8'));
    const fm = validateFrontMatter(data);
    testInfo.annotations.push({ type: 'pattern', description: id });

    const problems = lintPattern(dir, fm, body, { outputMayBeMissing: updating });
    const check = builtInChecks.get(fm.check);
    if (!check) problems.push(`\`check: ${fm.check}\` is not a registered check (${[...builtInChecks.keys()].join(', ')}).`);
    const reason = fm.expect.split('/')[1]!;
    if (check && (!fm.expect.startsWith(`${fm.check}/`) || !(reason in check.reasons))) {
      problems.push(`\`expect: ${fm.expect}\` is not a reason code of ${fm.check} (${Object.keys(check.reasons).map((r) => `${fm.check}/${r}`).join(', ')}).`);
    }
    for (const name of fm.also_passes ?? []) if (!builtInChecks.has(name)) problems.push(`\`also_passes\` names unknown check \`${name}\`.`);
    expect(problems, `pattern folder ${id} is malformed`).toEqual([]);

    test.skip(browserName === 'firefox' && fm.surface === 'declarative', 'Firefox 162 does not list declarative tools.');
    test.skip(browserName === 'firefox' && /<iframe\b/i.test(readFileSync(join(dir, 'broken.html'), 'utf8')), 'Firefox 162 lists no tools inside iframes.');
    const theCase = (await import(pathToFileURL(join(dir, 'check.ts')).href)).default as ToolCase;
    // A wider quiet window than the default: patterns run on loaded CI runners, and pattern
    // result-before-settle's 300 ms page delay must land well inside it.
    const settings = { prepareContext: (c: BrowserContext) => serve(c, id, dir), settle: { quietMs: 700 } };
    await serve(page.context(), id, dir);
    // The start state: cookies on the test's page carry over to every fresh path (docs/guides/start-state.md).
    await page.context().addCookies((fm.start_cookies ?? []).map((pair) => {
      const [name, value] = pair.split(/=(.*)/s) as [string, string];
      return { name, value, url: HOST };
    }));
    const open = async (variant: 'broken' | 'fixed'): Promise<Page> => {
      await page.goto(`${HOST}/${id}/${variant}.html`);
      return page;
    };

    // 1. Red on broken.html, with exactly the expected code.
    const red = await runCheck(check!, theCase, await open('broken'), settings);
    assertRan(red, 'broken.html');
    const report = formatVerdict(red);
    expect(red.status === 'fail' ? red.code : `${red.status} (no failure)`, `${id}: broken.html must fail with ${fm.expect}\n${report}`).toBe(fm.expect);

    // 2. The report equals output.txt, or output.<browser>.txt where that browser's report differs
    // (Firefox passes a thrown message through; Chromium replaces it). Rewritten only with
    // --update-snapshots: Chromium owns output.txt, another browser writes its variant only when it differs.
    // Update Chromium first, then the others (npm run patterns:update, then patterns:update:firefox).
    const baseFile = join(dir, 'output.txt');
    const variantFile = join(dir, `output.${browserName}.txt`);
    const read = (f: string) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
    if (updating && browserName === 'chromium') writeFileSync(baseFile, `${report}\n`);
    else if (updating) {
      expect(existsSync(baseFile), `${id}: output.txt is missing; run npm run patterns:update (Chromium) first`).toBe(true);
      if (read(baseFile) !== `${report}\n`) writeFileSync(variantFile, `${report}\n`);
      else if (existsSync(variantFile)) unlinkSync(variantFile);
    }
    const outFile = browserName !== 'chromium' && existsSync(variantFile) ? variantFile : baseFile;
    const rerun = outFile === baseFile ? 'npm run patterns:update' : `npm run patterns:update:${browserName}`;
    expect(`${report}\n`, `${id}: ${basename(outFile)} is stale; rerun ${rerun} and review the diff`).toBe(read(outFile));

    // 3. Each also_passes check passes on broken.html: a check that only does that would miss this bug.
    const brokenVerdicts = [red];
    for (const name of fm.also_passes ?? []) {
      const v = await runCheck(builtInChecks.get(name)!, theCase, await open('broken'), settings);
      assertRan(v, `broken.html (${name})`);
      brokenVerdicts.push(v);
      expect(v.status, `${id}: ${name} must pass on broken.html\n${formatVerdict(v)}`).toBe('pass');
    }

    // 4. Green on fixed.html.
    const green = await runCheck(check!, theCase, await open('fixed'), settings);
    assertRan(green, 'fixed.html');
    expect(green.status, `${id}: ${fm.check} must pass on fixed.html\n${formatVerdict(green)}`).toBe('pass');

    // 5. A case with a UI path must have run it on both variants, so green is not empty.
    if (theCase.ui) {
      expect(brokenVerdicts.some((v) => v.trace.uiRan) && green.trace.uiRan, `${id}: runner: UI path did not run`).toBe(true);
    }
  });
}
