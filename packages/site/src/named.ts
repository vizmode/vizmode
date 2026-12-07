/**
 * A story's name changing on a page that shows it, told to the rest of
 * the page: the owner edited its details (DetailsDialog.tsx), and the
 * page has the story as it now stands; or the model named it, and the
 * owner's live player heard it from the session (StoryPlayer), with only
 * what the model set. The story page's heading and the browser's title, the
 * Share sheet, and My stories' row follow, without a reload.
 */

import type { MyStory } from "./contract/contract.ts";

const EVENT = "vizmode:named";

/** A story's new name, as the page is told it. */
export type Named =
  | {
      /** The person renamed it: the story as it now stands. */
      readonly story: MyStory;
    }
  | {
      /** The model named it, in the session this story's id names. */
      readonly id: string;
      readonly title?: string;
      readonly description?: string;
    };

/** Tells the page a story's name changed. */
export function announceName(named: Named): void {
  window.dispatchEvent(new CustomEvent<Named>(EVENT, { detail: named }));
}

/** Calls `heard` with each name the page is told; returns a stop. */
export function onName(heard: (named: Named) => void): () => void {
  const listener = (event: Event) =>
    heard((event as CustomEvent<Named>).detail);
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
