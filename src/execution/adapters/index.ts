/**
 * Adapters of the Execution context. Only the composition root
 * (`src/main.ts`) imports this file (see ADR 0005).
 */

export { WorkerRuntime } from './worker-runtime';
export { IndexedDbRunHistory } from './indexeddb-run-history';
