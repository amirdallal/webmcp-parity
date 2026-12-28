// toMatchToolContracts: saves and reads the contract snapshot file with Playwright's snapshot paths and
// update modes, then runs the contract check. Update semantics follow testConfig.updateSnapshots:
//   none     never writes; a missing or changed snapshot fails
//   default  writes a missing snapshot but fails, so CI cannot pass silently (on the last retry only)
//   missing  writes a missing snapshot and passes
//   changed, all (what --update-snapshots sets)  rewrite a differing snapshot and pass
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative } from 'node:path';
import { test, type ExpectMatcherState, type Page, type TestInfo } from '@playwright/test';
import { contract, defineContractCase, type ContractCaseInput } from '../checks/contract.js';
import { parseSnapshot, serialiseSnapshot, type ContractSnapshot } from '../checks/contract-model.js';
import { formatVerdict } from '../core/format.js';
import { runCheck } from '../core/run.js';
import { safeText } from '../core/text.js';
import type { ParitySettings, Verdict } from '../core/types.js';

/** Options for toMatchToolContracts: the snapshot's name, where to read the tools, and check settings. */
export type ToolContractOptions = ParitySettings & {
  /** Snapshot name. Default: the test's title. Saved as `<name>-<project>.json` beside the spec. */
  name?: string;
  start?: ContractCaseInput['start'];
};

/** Per test: how many unnamed calls there were, and which file each name took (so no two calls share one). */
type Allocated = { unnamed: number; files: Map<string, string> };
const calls = new WeakMap<TestInfo, Allocated>();
const slug = (text: string) => text.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100);

/**
 * The snapshot file: Playwright's path template, minus the platform (a contract does not depend on the OS).
 * An explicit name is the exact file; an unnamed call takes the test's title, then `-2`, `-3` like
 * Playwright. Each call allocates a file, and two calls in one test that would share a file throw, so an
 * update can never overwrite one baseline with another page's tools.
 */
export function contractSnapshotPath(testInfo: TestInfo, name?: string): string {
  const seen = calls.get(testInfo) ?? { unnamed: 0, files: new Map<string, string>() };
  calls.set(testInfo, seen);
  let file: string;
  let label: string;
  if (!name) {
    seen.unnamed += 1;
    file = `${slug(testInfo.titlePath.slice(1).join(' ')) || 'tool'}-contracts${seen.unnamed > 1 ? `-${seen.unnamed}` : ''}`;
    label = seen.unnamed > 1 ? `the test's title (call ${seen.unnamed})` : "the test's title";
  } else {
    file = slug(name) || 'tool-contracts';
    label = `name ${JSON.stringify(safeText(name))}`;
  }
  const earlier = seen.files.get(file);
  if (earlier !== undefined) {
    throw new Error(
      `toMatchToolContracts: ${label} and ${earlier} both save to the snapshot ${file}.json, so one would overwrite the other.\nNext step: give each call in this test its own name, for example toMatchToolContracts({ name: 'cart' }).`,
    );
  }
  seen.files.set(file, label);
  const suffix = testInfo.snapshotSuffix;
  // The fixture sets the suffix to the platform; a suffix the user chose stays.
  if (suffix === process.platform) testInfo.snapshotSuffix = '';
  try {
    return testInfo.snapshotPath(`${file}.json`);
  } finally {
    testInfo.snapshotSuffix = suffix;
  }
}

function save(file: string, snapshot: ContractSnapshot, testInfo: TestInfo, shown: string) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, serialiseSnapshot(snapshot));
  testInfo.annotations.push({ type: 'webmcp-parity', description: `saved tool contracts: ${shown}` });
  console.log(`webmcp-parity: saved tool contracts (${snapshot.tools.length} tools) to ${shown}`);
}

/** A path as the reader's terminal knows it: from the folder the command ran in, not from `testDir`. */
const fromCwd = (path: string) => relative(process.cwd(), path).replace(/\\/g, '/');

/** Adds the snapshot file, and names this spec in the update command so only its snapshots are rewritten. */
const withFile = (v: Verdict & { status: 'fail' }, shown: string, spec: string): Verdict => ({
  ...v,
  hint: v.hint.replaceAll('<spec file>', spec),
  evidence: { ...v.evidence, lines: [`saved snapshot: ${shown}`, ...(v.evidence.lines ?? [])] },
});

export async function matchToolContracts(this: ExpectMatcherState, page: Page, options: ToolContractOptions = {}) {
  const name = 'toMatchToolContracts';
  const testInfo = test.info();
  const { name: snapshotName, start, ...settings } = options;
  const file = contractSnapshotPath(testInfo, snapshotName);
  const shown = fromCwd(file);
  const mode = testInfo.config.updateSnapshots;
  const fail = (message: string) => ({ pass: this.isNot, name, message: () => message });

  let baseline: ContractSnapshot | null = null;
  let savedText = '';
  if (existsSync(file)) {
    savedText = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    try {
      baseline = parseSnapshot(savedText);
    } catch (err) {
      return fail(
        // The parser's message can quote the file, and the file holds page text.
        `The saved tool contracts at ${shown} cannot be read: ${safeText((err as Error).message)}\nNext step: fix the file (resolve the merge, if any), or delete it and run with --update-snapshots to save it again.`,
      );
    }
  }

  const verdict = await runCheck(contract, defineContractCase({ baseline, start }), page, settings);
  // A blocked check never passes, with or without .not: nothing was judged.
  if (verdict.status === 'blocked') return fail(formatVerdict(verdict));
  if (verdict.status === 'pass') {
    if (!this.isNot && mode === 'all' && baseline && savedText !== serialiseSnapshot(baseline)) save(file, baseline, testInfo, shown);
    return { pass: true, name, message: () => `Expected the tool contracts to differ from ${shown}, but they match.` };
  }
  const current = verdict.evidence.actual as ContractSnapshot;
  // Playwright reads the argument as a pattern, and `../` may match nothing: then name the spec from testDir.
  const fromHere = fromCwd(testInfo.file);
  const spec = fromHere.startsWith('../') ? relative(testInfo.config.rootDir, testInfo.file).replace(/\\/g, '/') : fromHere;
  const report = () => formatVerdict(withFile(verdict, shown, spec));
  if (this.isNot) return { pass: false, name, message: report }; // .not never writes a snapshot
  const missing = verdict.code === 'contract/no-snapshot';
  const updating = mode === 'all' || mode === 'changed' || (missing && mode === 'missing');
  if (updating && current.tools.length === 0) {
    // Never save an empty snapshot: [] would match a broken page forever.
    return fail(
      `The page registers no WebMCP tools, so the snapshot at ${shown} was not updated.\nNext step: make sure the test opens the page that registers the tools, then update again.`,
    );
  }
  if (updating) {
    save(file, current, testInfo, shown);
    return { pass: true, name, message: () => '' };
  }
  if (missing && mode === 'default') {
    // Like Playwright's `default`: save the missing snapshot but fail. Save only on the last attempt, so
    // a retry cannot find the new file and pass as "flaky".
    if (testInfo.retry < testInfo.project.retries) return { pass: false, name, message: report };
    save(file, current, testInfo, shown);
    return {
      pass: false,
      name,
      message: () => `No saved tool contracts at ${shown}, so they were saved now (${current.tools.length} tools).\nNext step: review the file and commit it. The next run compares against it.`,
    };
  }
  return { pass: false, name, message: report };
}
