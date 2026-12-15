// Real output for the docs. A spec writes its report to docs/examples/output/<name> only when run with
// --update-snapshots, and otherwise fails when the file differs, so a page that embeds the file always
// shows what a real run printed. Update with: npx playwright test --project=docs --update-snapshots
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, type TestInfo } from '@playwright/test';

export function matchOutput(testInfo: TestInfo, name: string, text: string): void {
  const file = new URL(`./output/${name}`, import.meta.url);
  const body = text.endsWith('\n') ? text : `${text}\n`;
  if (testInfo.config.updateSnapshots === 'all' || testInfo.config.updateSnapshots === 'changed') writeFileSync(file, body);
  let saved = '';
  try {
    saved = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  } catch {
    // A missing file fails below, with the same message as a stale one.
  }
  expect(body, `docs/examples/output/${name} is stale; rerun with --update-snapshots and review the diff`).toBe(saved);
}
