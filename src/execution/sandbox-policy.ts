/**
 * The sandbox policy for the code of the user (ADR 0007).
 * One file holds all the values, so a reviewer can change a rule in one place.
 * The Worker, the runtime adapter and the Content Security Policy (`csp.ts`) read them.
 */

// --- Time limit -------------------------------------------------------------

/** A run cannot have a time limit below this value. */
export const MIN_TIMEOUT_MS = 100;
/** A run cannot have a time limit above this value. */
export const MAX_TIMEOUT_MS = 60_000;

/** The time limit of a run: the given value, kept between the minimum and the maximum. */
export function clampTimeout(requested: number, fallback: number): number {
  if (!Number.isFinite(requested)) return fallback;
  return Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, requested));
}

// --- fetch ------------------------------------------------------------------

/**
 * `fetch` is allowed for the library blocks `fetchJson` and `fetchText`.
 * The default is the most strict rule that keeps these blocks working:
 * only absolute `https:` URLs, without cookies.
 * To allow only some servers, set `FETCH_ORIGINS` to a list such as
 * `['https://api.example.com']`. To forbid `fetch`, set `FETCH_PROTOCOLS` to `[]`.
 */
export const FETCH_PROTOCOLS: readonly string[] = ['https:'];
/** `null` means any server. A list means only these origins. */
export const FETCH_ORIGINS: readonly string[] | null = null;

/** The reason why the sandbox blocks this URL, or `null` when the URL is allowed. */
export function fetchProblem(
  url: string,
  protocols: readonly string[] = FETCH_PROTOCOLS,
  origins: readonly string[] | null = FETCH_ORIGINS,
): string | null {
  if (protocols.length === 0) return 'The sandbox does not allow fetch.';
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return 'The sandbox allows only absolute URLs.';
  }
  if (!protocols.includes(parsed.protocol)) {
    return `The sandbox allows only these protocols: ${protocols.join(', ')}.`;
  }
  if (origins !== null && !origins.includes(parsed.origin)) {
    return `The sandbox does not allow the server ${parsed.origin}.`;
  }
  return null;
}

// --- Worker globals ---------------------------------------------------------

/**
 * Names that the Worker removes before the code of the user runs.
 * The code of the user gets no way to read the run history, to open a network
 * channel other than `fetch`, to start more workers, or to send messages to the main thread.
 */
export const BLOCKED_WORKER_GLOBALS: readonly string[] = [
  'indexedDB',
  'IDBFactory',
  'caches',
  'importScripts',
  'WebSocket',
  'EventSource',
  'XMLHttpRequest',
  'Worker',
  'SharedWorker',
  'BroadcastChannel',
  'postMessage',
  'close',
];

/**
 * Removes the names from `scope` and from every object in its prototype chain.
 * Returns the names that it removed.
 */
export function removeGlobals(scope: object, names: readonly string[]): string[] {
  const removed = new Set<string>();
  for (let o: object | null = scope; o !== null; o = Object.getPrototypeOf(o)) {
    for (const name of names) {
      const descriptor = Object.getOwnPropertyDescriptor(o, name);
      if (descriptor?.configurable && Reflect.deleteProperty(o, name)) {
        removed.add(name);
      }
    }
  }
  return [...removed];
}
