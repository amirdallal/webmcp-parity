// Contract snapshots: every tool's name, description, input schema and annotations match the saved
// snapshot, so a changed contract fails until someone updates it on purpose. Built with the public
// extension API (defineCheck), like the other checks. The matcher toMatchToolContracts saves and
// reads the snapshot file; this check only compares, so runCheck works without Playwright's runner.
import { CaseError, defineCheck } from '../core/check.js';
import type { ToolCase } from '../core/types.js';
import { WebMCPParityError } from '../surface/errors.js';
import { CHANGE_ORDER, diffSnapshots, parseSnapshot, serialiseSnapshot, toolLabel, toSnapshot, type ContractSnapshot } from './contract-model.js';

export type { ContractAnnotations, ContractSnapshot, ToolContract } from './contract-model.js';

/** The input to {@link defineContractCase}. */
export type ContractCaseInput = {
  /** The saved snapshot to compare with, or `null` when none is saved yet. */
  baseline: ContractSnapshot | null;
  /** Where to read the tools. Default: the page's current URL. */
  start?: ToolCase['start'];
};

type ContractCase = { baseline: ContractSnapshot | null };

const UPDATE =
  'If the change is on purpose, update the snapshot: npx playwright test <spec file> --update-snapshots, then review the file diff and commit it.';

/** Builds the case the contract check takes. `toMatchToolContracts` builds it for you. */
export function defineContractCase({ baseline, start }: ContractCaseInput): ToolCase {
  return { kind: 'webmcp-parity/case', version: 1, ...(start === undefined ? {} : { start }), with: { contract: { baseline } } };
}

export const contract = defineCheck({
  name: 'contract',
  apiVersion: 1,
  reasons: {
    'tool-removed': {
      severity: 'high',
      says: 'A tool in the saved contract snapshot is gone from the page, so an agent that learned it now fails to call it.',
      hint: `${UPDATE}\nIf not, find out why the page stopped registering it.`,
    },
    'schema-changed': {
      severity: 'high',
      says: "A tool's input schema changed since the saved snapshot, so input an agent learned may now be refused or mean something else.",
      hint: `${UPDATE}\nIf not, restore the schema.`,
    },
    'annotations-changed': {
      severity: 'high',
      says: "A tool's annotations (readOnly, consequential, untrustedContent) changed, so an agent may now call it with less care than it needs.",
      hint: `${UPDATE}\nIf not, restore the annotations.`,
    },
    'description-changed': {
      severity: 'medium',
      says: "A tool's description changed since the saved snapshot. Agents choose a tool by its description.",
      hint: `${UPDATE}\nIf not, restore the description.`,
    },
    'tool-added': {
      severity: 'low',
      says: 'The page registers a tool the saved contract snapshot does not have.',
      hint: `${UPDATE}\nIf not, find out what registers it.`,
    },
    'no-snapshot': {
      severity: 'high',
      says: 'There is no saved contract snapshot to compare with, so nothing guards these tools.',
      hint: 'Save one: npx playwright test <spec file> --update-snapshots, then review the file and commit it.',
    },
  },
  parseCase(theCase): ContractCase {
    const c = theCase.with?.contract as { baseline?: unknown } | undefined;
    if (!c || !('baseline' in c)) {
      throw new CaseError('The contract check was given a case with no saved snapshot to compare with.', {
        hint: 'use expect(page).toMatchToolContracts(), which reads the snapshot file for you, or build the case with defineContractCase({ baseline }), with baseline: null when none is saved yet.',
      });
    }
    if (c.baseline === null) return { baseline: null };
    try {
      // Re-reading through the file parser validates the shape and normalises it the same way.
      return { baseline: parseSnapshot(serialiseSnapshot(c.baseline as ContractSnapshot)) };
    } catch (err) {
      throw new CaseError(`The contract case's baseline is not a contract snapshot: ${(err as Error).message}`, {
        hint: 'pass the snapshot exactly as toMatchToolContracts saved it. If the saved file was edited by hand, save it again: npx playwright test <spec file> --update-snapshots, then review the file diff and commit it.',
      });
    }
  },
  async runCase(ctx, { baseline }) {
    const page = await ctx.startFresh();
    const current = toSnapshot(await ctx.listTools(page, { expectNames: baseline?.tools.map((t) => t.name) ?? [] }));
    // A page with no tools is never judged against nothing: an empty list would match a broken page forever.
    if (current.tools.length === 0 && (!baseline || baseline.tools.length === 0)) {
      throw new WebMCPParityError(
        'setup/no-tools',
        baseline
          ? 'The page registers no WebMCP tools, and the saved snapshot holds none either, so there is nothing to compare.'
          : 'The page registers no WebMCP tools, so there is no contract to save.',
        baseline
          ? 'make sure the case starts on the page that registers the tools, then save the snapshot again with --update-snapshots and review the file diff.'
          : 'make sure the case starts on the page that registers the tools, and that they register within the settle timeout.',
      );
    }
    if (!baseline) {
      const names = current.tools.map((t) => toolLabel(t.name));
      return ctx.fail('no-snapshot', { actual: current, lines: [`contract/no-snapshot  the page registers ${names.length}: ${names.join(', ')}`] });
    }
    const changes = diffSnapshots(baseline, current);
    if (changes.length === 0) return ctx.pass();
    const worst = CHANGE_ORDER.find((k) => changes.some((c) => c.kind === k))!;
    return ctx.fail(worst, {
      expected: baseline,
      actual: current,
      lines: [
        `changes (${changes.length}), most severe first:`,
        ...changes.flatMap((c) => [`  contract/${c.kind}  ${c.tool}`, ...c.lines.map((l) => `    ${l}`)]),
      ],
    });
  },
});
