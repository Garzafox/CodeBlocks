/**
 * Limits of Execution. The adapters, the fakes and the Editor use the same values.
 */

/** The run history keeps at most this number of unpinned runs. Pinned runs stay. */
export const MAX_RUNS = 20;
/** A run ends with the status `timeout` after this time. */
export const DEFAULT_TIMEOUT_MS = 10_000;
/** The trace stops recording after this number of events. */
export const DEFAULT_MAX_EVENTS = 10_000;
