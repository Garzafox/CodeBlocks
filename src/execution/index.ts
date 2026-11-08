/**
 * Public interface of the Execution context.
 * Other contexts import only this file (see ADR 0003).
 * The adapters have their own entry: `adapters/index.ts` (see ADR 0005).
 */

export { MAX_RUNS, DEFAULT_TIMEOUT_MS } from './limits';
