#!/usr/bin/env node
// Prints the Playwright version and the version of the browser the canary project launches: the bundled
// Chromium, or the channel in WEBMCP_CANARY_CHANNEL (chrome-beta, say). The canary workflow puts this in its
// issue, so a report says which build moved. Run: node scripts/canary-version.mjs
import { createRequire } from 'node:module';
import { chromium } from '@playwright/test';

const channel = process.env.WEBMCP_CANARY_CHANNEL || undefined;
const playwright = createRequire(import.meta.url)('@playwright/test/package.json').version;
console.log(`Playwright ${playwright}`);
try {
  const browser = await chromium.launch({ channel });
  console.log(`${channel ?? 'bundled Chromium'} ${browser.version()}`);
  await browser.close();
} catch (err) {
  console.log(`${channel ?? 'bundled Chromium'}: could not launch (${String(err.message).split('\n')[0]})`);
  process.exitCode = 1;
}
