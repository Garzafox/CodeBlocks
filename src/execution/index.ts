/**
 * Public interface of the Execution context.
 * Other contexts import only this file (see ADR 0003).
 */

export { execute } from './runtime';
export { createRunHistory } from './history';
