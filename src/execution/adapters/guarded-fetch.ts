/**
 * The `fetch` that the code of the user gets in the Worker.
 * It checks the URL with the sandbox policy and sends no cookies.
 * The Content Security Policy of the Worker (`connect-src`) enforces the same rule
 * in the browser, so this check only gives a clear error message.
 */

import { fetchProblem } from '../sandbox-policy';

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

export function guardedFetch(
  real: FetchLike,
  problemOf: (url: string) => string | null = fetchProblem,
): FetchLike {
  return (input, init) => {
    const problem = problemOf(urlOf(input));
    if (problem !== null) return Promise.reject(new TypeError(problem));
    return real(input, {
      ...init,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
  };
}
