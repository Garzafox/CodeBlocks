/**
 * Public interface of the Compilation context.
 * Other contexts import only this file (see ADR 0003).
 * The adapters have their own entry: `adapters/index.ts` (see ADR 0005).
 */

export { codegen } from './codegen';
