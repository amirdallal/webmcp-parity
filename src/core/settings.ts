// Where settings live. The fixture attaches them to the browser context, not to a module variable,
// so two copies of the package, parallel workers or a test without the fixture cannot mix them up.
// Precedence: options passed to the call, then test.use({ webmcpParity }), then the defaults.
import type { BrowserContext } from '@playwright/test';
import { DEFAULT_TOOL_TIMEOUT_MS } from '../surface/adapter.js';
import type { ParitySettings, ResolvedSettings } from './types.js';

const KEY = Symbol.for('webmcp-parity/settings');

type Holder = { [KEY]?: ParitySettings };

export const DEFAULT_SETTLE = { quietMs: 300, timeoutMs: 3_000 };

export function attachSettings(context: BrowserContext, settings: ParitySettings): void {
  (context as unknown as Holder)[KEY] = settings;
}

export function settingsOf(context: BrowserContext): ParitySettings {
  return (context as unknown as Holder)[KEY] ?? {};
}

export function resolveSettings(...layers: Array<ParitySettings | undefined>): ResolvedSettings {
  // Later layers win; the first argument is the lowest precedence.
  const merged: ParitySettings = {};
  for (const layer of layers) if (layer) Object.assign(merged, Object.fromEntries(Object.entries(layer).filter(([, v]) => v !== undefined)));
  const settle = { ...DEFAULT_SETTLE };
  for (const layer of layers) {
    for (const [k, v] of Object.entries(layer?.settle ?? {})) if (typeof v === 'number') settle[k as keyof typeof settle] = v;
  }
  return {
    reset: merged.reset,
    prepareContext: merged.prepareContext,
    toolTimeoutMs: merged.toolTimeoutMs ?? DEFAULT_TOOL_TIMEOUT_MS,
    normalisers: merged.normalisers ?? [],
    settle,
  };
}
