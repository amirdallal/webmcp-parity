// webmcp-parity: check that a page's WebMCP tools and its UI agree.
//
// Test API (what most users need):   test, expect, defineToolCase
// Extension API (new checks, readers): defineCheck, runCheck, defineStateReader, defineNormaliser, types
// Everything else is internal and not reachable through the package's exports map.

// Test API
export { test, withWebMCP, FIREFOX_PREFS, CHROMIUM_FEATURE, type WebMCPParityFixtures } from './test/fixture.js';
export { expect, matchers } from './test/matchers.js';
export { defineToolCase } from './core/check.js';

// Extension API
export { defineCheck, CaseError, SUPPORTED_API_VERSIONS, type Check, type CheckContext, type CheckDefinition } from './core/check.js';
export { runCheck } from './core/run.js';
export { formatVerdict } from './core/format.js';
export { defineStateReader, defineNormaliser, defaultStateReader, defaultNormaliser } from './core/state.js';
export { effectParity } from './checks/effect-parity.js';
export { resultHonesty } from './checks/result-honesty.js';
export { builtInChecks } from './checks/registry.js';
export { contract, defineContractCase, type ContractCaseInput, type ContractSnapshot, type ToolContract, type ContractAnnotations } from './checks/contract.js';
export type { ToolContractOptions } from './test/contract-snapshot.js';
export { WebMCPParityError, WebMCPUnavailableError, ToolNotFoundError, ToolTimeoutError } from './surface/errors.js';
export { setupCodes, type SetupCode, type SetupCodeInfo } from './surface/setup-codes.js';
export { ToolAmbiguousError } from './surface/adapter.js';
export type {
  Evidence,
  Normaliser,
  ParitySettings,
  Reason,
  Severity,
  StateReader,
  ToolCase,
  ToolCaseInput,
  ToolResult,
  Trace,
  Verdict,
} from './core/types.js';
