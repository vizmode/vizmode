/**
 * The unvoiced endpoint's requests inside a story (notebooks/hosting.md,
 * 2026-12-10, "The unvoiced endpoint"). A story is one Durable Object
 * whatever endpoint reaches it, and its session is one in memory, so
 * whether speech may be asked for is a property of the request, not of
 * the story. A request the Worker marks unvoiced (UNVOICED_HEADER) runs
 * here, and everything it sets off, at once or later in its promises
 * and timers, sees the story's host with no speech service and no
 * meter (story-ops.ts's hostOf): a beat it commits asks for no speech,
 * a view it opens voices nothing, its readouts say nothing of voice,
 * and nothing is counted against voice minutes. Narration a story
 * already has still plays, since playing it makes nothing. A request
 * to the full endpoint, or the story's alarm, runs outside, and
 * voices as before.
 */

import { AsyncLocalStorage } from "node:async_hooks";

const requests = new AsyncLocalStorage<boolean>();

/** Runs `work` as a request that is unvoiced or not. */
export function asRequest<T>(unvoiced: boolean, work: () => T): T {
  return requests.run(unvoiced, work);
}

/** Whether the work running now came from an unvoiced request. */
export function unvoicedNow(): boolean {
  return requests.getStore() === true;
}
