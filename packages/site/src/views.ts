/**
 * Counting a view: the page around a story's player says, once, that
 * the person started it playing, by a post to the story's page's
 * /view (pages/story/[id]/view.ts), which the service counts at most
 * once per browser a day. The story's own frame can reach nothing, so
 * the page posts for it, when the player says so (relay.ts's
 * onPlaying). Used by the site's player (islands/StoryPlayer) and the
 * embed page alike.
 */

/** Where a story's page counts its views. */
export function viewPath(page: string): string {
  return `/story/${encodeURIComponent(page)}/view`;
}

/**
 * A function that says the story started playing, the first time it
 * is called and never again: sent even as the page goes, and a failure
 * troubles no one watching.
 */
export function viewCounter(url: string): () => void {
  let counted = false;
  return () => {
    if (counted) {
      return;
    }
    counted = true;
    void fetch(url, { method: "POST", keepalive: true }).catch(() => {
      // Not counted: nothing to do about it here.
    });
  };
}
