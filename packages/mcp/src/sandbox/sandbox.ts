/**
 * The sandbox, `/sandbox` (notebooks/hosting.md, 2026-12-11, "The
 * sandbox"): MCP that calls no third party and makes no speech, for
 * Anthropic's Connectors Directory. Its promise is kept here, by the
 * request rather than at each call site.
 *
 * - **The mark.** A story is one Durable Object whichever endpoint
 *   reaches it, and its session is one in memory, so being in the
 *   sandbox is a property of the request, not of the story. The Worker
 *   runs a sandbox request in the mark, and tells the story so
 *   (SANDBOX_HEADER), which runs it in the mark too. Everything the
 *   request sets off, at once or later in its promises and timers,
 *   sees it: the story's host then has no speech service, no meter and
 *   no picture fetcher (story-ops.ts's hostOf). A request to the full
 *   endpoint, or the story's alarm, runs outside, as before.
 * - **The fetch.** Within the mark, the isolate's fetch refuses every
 *   origin but the service's own (guardSandbox), so a call that would
 *   reach anyone else fails, and is logged, whatever code made it.
 *   Bindings (R2, D1, KV, Durable Objects, service bindings, ASSETS)
 *   are not fetches to an origin, and are untouched.
 */

import { AsyncLocalStorage } from "node:async_hooks";

const requests = new AsyncLocalStorage<boolean>();

/** Runs `work` as a request that is the sandbox's or not. */
export function asRequest<T>(sandbox: boolean, work: () => T): T {
  return requests.run(sandbox, work);
}

/** Whether the work running now came from a sandbox request. */
export function sandboxNow(): boolean {
  return requests.getStore() === true;
}

/** What the sandbox's fetch logs as it refuses, for the tests to find. */
export const SANDBOX_REFUSED = "vizmode: the sandbox refused a fetch to";

/** The service's own origins, the only ones the sandbox fetches. */
export interface OwnOrigins {
  readonly VIZMODE_ORIGIN: string;
  readonly VIZMODE_APP_ORIGIN: string;
  readonly VIZMODE_ISSUER: string;
}

let own: ReadonlySet<string> | undefined;

/**
 * Installs the sandbox's fetch in this isolate, once: within the mark,
 * a fetch to any origin but `env`'s own is refused with an error and a
 * logged line; outside it, fetch is as it was. Called by the Worker and
 * by every story's object as they start, since either may run in an
 * isolate of its own.
 */
export function guardSandbox(env: OwnOrigins): void {
  if (own !== undefined) {
    return;
  }
  own = new Set(
    [env.VIZMODE_ORIGIN, env.VIZMODE_APP_ORIGIN, env.VIZMODE_ISSUER].flatMap(
      (o) => URL.parse(o)?.origin ?? [],
    ),
  );
  const inner = globalThis.fetch.bind(globalThis);
  globalThis.fetch = (input, init) => {
    if (sandboxNow()) {
      const href =
        input instanceof Request
          ? input.url
          : input instanceof URL
            ? input.href
            : String(input);
      const url = URL.parse(href);
      if (url === null || !own!.has(url.origin)) {
        const where = url === null ? href : `${url.origin}${url.pathname}`;
        console.error(`${SANDBOX_REFUSED} ${where}`);
        return Promise.reject(
          new Error(
            `the sandbox calls no one outside VizMode, and refused ${where}`,
          ),
        );
      }
    }
    return inner(input, init);
  };
}
