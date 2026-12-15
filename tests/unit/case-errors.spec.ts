// A case the check cannot use is `blocked` with setup/case-incomplete, and its next step fits the case:
// a tool case missing a field says to add it; a contract case with a bad snapshot never does.
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { contract, defineContractCase } from '../../src/checks/contract.js';
import { effectParity } from '../../src/checks/effect-parity.js';
import { CaseError, defineToolCase } from '../../src/core/check.js';
import { runCheck } from '../../src/core/run.js';
import type { ContractSnapshot } from '../../src/checks/contract-model.js';
import type { Verdict } from '../../src/core/types.js';

// parseCase runs before the page is touched, so these verdicts need no browser.
const noPage = {} as Page;
const blockedText = (v: Verdict) => (v.status === 'blocked' ? { says: v.says, hint: v.hint } : { says: '', hint: '' });

test('a tool case missing a field: the next step is to add it', async () => {
  const v = await runCheck(effectParity, defineToolCase({ tool: { name: 'add_to_cart', input: {} } }), noPage);
  expect(v).toMatchObject({ status: 'blocked', code: 'setup/case-incomplete', hint: 'add that field to the case.' });
});

test('a contract case whose baseline is not a snapshot: the next step is to save the snapshot again', async () => {
  const bad = defineContractCase({ baseline: { version: 99, tools: 'none' } as unknown as ContractSnapshot });
  const v = await runCheck(contract, bad, noPage);
  expect(v).toMatchObject({ status: 'blocked', code: 'setup/case-incomplete' });
  expect(blockedText(v).says).toContain('is not a contract snapshot');
  expect(blockedText(v).hint).toContain('--update-snapshots');
  expect(blockedText(v).hint).not.toContain('add that field');
});

test('a tool case handed to the contract check: the next step names toMatchToolContracts', async () => {
  const v = await runCheck(contract, defineToolCase({ tool: { name: 'add_to_cart', input: {} } }), noPage);
  expect(v).toMatchObject({ status: 'blocked', code: 'setup/case-incomplete' });
  expect(blockedText(v).hint).toContain('toMatchToolContracts()');
  expect(blockedText(v).hint).not.toContain('add that field');
});

test('CaseError keeps its hint and cause', () => {
  const cause = new Error('inner');
  const err = new CaseError('outer', { hint: 'do this.', cause });
  expect([err.message, err.hint, err.cause]).toEqual(['outer', 'do this.', cause]);
  expect(new CaseError('plain').hint).toBeUndefined();
});
