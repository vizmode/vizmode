/**
 * A story put in a series, moved to another, or taken out, told to the
 * rest of the page (as named.ts tells a story's new name): its More
 * menu did it, and My stories' row shows where it now stands, without
 * a reload.
 */

import type { StoryPlace } from "./contract/series.ts";

const EVENT = "vizmode:placed";

/** Where a story now stands among the person's series. */
export interface Placed {
  readonly storyId: string;
  readonly series: StoryPlace | null;
}

/** Tells the page a story's series changed. */
export function announcePlace(placed: Placed): void {
  window.dispatchEvent(new CustomEvent<Placed>(EVENT, { detail: placed }));
}

/** Calls `heard` with each change the page is told of; returns a stop. */
export function onPlace(heard: (placed: Placed) => void): () => void {
  const listener = (event: Event) =>
    heard((event as CustomEvent<Placed>).detail);
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
