/**
 * Settings for property-based tests. Test code only.
 *
 * CI uses a fixed seed, so a failure is the same on each run.
 * When a property fails, fast-check prints the seed, the path and the shrunk
 * counterexample. This helper adds the command to replay the failure.
 *
 * Set `FC_SEED` to replay a failure or to try another seed.
 * Set `FC_RUNS` to change the number of runs for all properties.
 */

import * as fc from 'fast-check';

export const FC_SEED = Number(process.env.FC_SEED ?? 20260707);

function runsOf(fallback: number): number {
  const fromEnv = Number(process.env.FC_RUNS);
  return Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : fallback;
}

/** Run a property with the fixed seed. The error message holds the seed and the counterexample. */
export function check<T>(property: fc.IPropertyWithHooks<T>, numRuns = 200): void {
  try {
    fc.assert(property, { seed: FC_SEED, numRuns: runsOf(numRuns) });
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    throw new Error(`${text}\n\nReplay with: FC_SEED=${FC_SEED} npm test`, {
      cause: error,
    });
  }
}

/** Like `check`, for a property that returns a promise. */
export async function checkAsync<T>(
  property: fc.IAsyncPropertyWithHooks<T>,
  numRuns = 200,
): Promise<void> {
  try {
    await fc.assert(property, { seed: FC_SEED, numRuns: runsOf(numRuns) });
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    throw new Error(`${text}\n\nReplay with: FC_SEED=${FC_SEED} npm test`, {
      cause: error,
    });
  }
}
