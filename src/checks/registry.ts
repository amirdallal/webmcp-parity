// The built-in checks, by name. The pattern runner looks checks up here, so a pattern's `check`
// front-matter key is validated against the code, not a hand-kept list.
import type { Check } from '../core/check.js';
import { contract } from './contract.js';
import { effectParity } from './effect-parity.js';
import { resultHonesty } from './result-honesty.js';

export const builtInChecks: ReadonlyMap<string, Check<string, any>> = new Map<string, Check<string, any>>([
  [effectParity.name, effectParity],
  [resultHonesty.name, resultHonesty],
  // A pattern cannot use it (it has no saved snapshot to give): parseCase blocks it with a clear message.
  [contract.name, contract],
]);
