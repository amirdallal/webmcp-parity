// The contract check never passes on a tool list that was still changing when the wait ran out.
// A fake page stands in for the browser: its one tool carries an annotation key the snapshot does not
// keep, and that key changes on every read. The listing never goes quiet, yet every snapshot built from
// it equals the saved one, so only the settle rule stands between it and a pass.
import { expect, test } from '@playwright/test';
import { contract, defineContractCase } from '../../src/checks/contract.js';
import { toSnapshot } from '../../src/checks/contract-model.js';
import { openSession } from '../../src/core/context.js';
import { resolveSettings } from '../../src/core/settings.js';

function fakePage(churn: boolean) {
  let reads = 0;
  const frame = {
    // probe() asks for the WebMCP global; declarativeNames() asks for <form toolname> names.
    evaluate: async (fn: () => unknown) => (String(fn).includes('modelContext') ? 'navigator.modelContext' : []),
    webmcp: {
      tools: async () => [{ name: 'search', description: 'Find products.', inputSchema: {}, annotations: { readOnly: true, ...(churn ? { tick: reads++ } : {}) } }],
    },
  };
  return { mainFrame: () => frame, frames: () => [frame], url: () => 'https://shop.test/', context: () => ({ browser: () => null }) } as never;
}

const baseline = toSnapshot([{ name: 'search', description: 'Find products.', inputSchema: {}, annotations: { readOnly: true } }]);

async function runContract(churn: boolean) {
  const page = fakePage(churn);
  const session = openSession(contract as never, defineContractCase({ baseline }), page, resolveSettings({ settle: { quietMs: 50, timeoutMs: 100 } }));
  // The fake page is the fresh page: no browser is needed to read it.
  return contract.runCase({ ...session.ctx, startFresh: async () => page }, { baseline });
}

test('a matching tool list that never went quiet is blocked with setup/settle-timeout, not passed', async () => {
  expect(await runContract(true)).toMatchObject({ status: 'blocked', check: 'contract', code: 'setup/settle-timeout' });
});

test('the same tool list, quiet, passes', async () => {
  expect(await runContract(false)).toMatchObject({ status: 'pass', check: 'contract' });
});
