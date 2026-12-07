/**
 * Keeping a story's share card current: the picture a link to its page
 * unfurls as (card-draw.ts). A card is drawn when it is first asked for
 * after what it shows changed, and kept in R2 until then, so a crawler
 * asking again costs a lookup, never a drawing.
 *
 * What it shows is its stamp: the design, the title, the category, the
 * running time and the poster's own stamp (for a story as it stands,
 * the digest poster-ops.ts draws it from; for the gallery's version,
 * the revision review approved, whose poster never changes). A rename,
 * a new poster, new narration or a published change each make a new
 * stamp, and the next ask draws the card again.
 */

import type { Env } from "../cloudflare.ts";
import type * as Story from "../story/story.ts";
import type { CardSource } from "./card.ts";
import { cardStamp } from "./card.ts";
import type { CardOf } from "./card-r2.ts";
import * as CardR2 from "./card-r2.ts";

export type { CardSource };

/**
 * The story's card, drawn now if what it shows changed since it was
 * drawn, as a response with its ETag; null when it can't be drawn (no
 * poster, or a failure, logged), so the page's picture falls back to
 * the plain poster.
 */
export async function serve(
  env: Pick<Env, "media" | "LOADER">,
  ref: Story.Ref,
  of: CardOf,
  source: CardSource,
  poster: () => Promise<Uint8Array | null>,
  ifNoneMatch: string | null,
): Promise<Response | null> {
  try {
    const stamp = await cardStamp(source);
    if ((await CardR2.stampOf(env.media, ref, of)) !== stamp) {
      const picture = await poster();
      if (picture === null) {
        return null;
      }
      const began = Date.now();
      // The isolates are loaded only to draw: the site's pages reach
      // this module, and so do the tests that load them in Node.
      const { drawCard } = await import("../engine/isolates.ts");
      const png = await drawCard(env.LOADER, source.facts, picture);
      // Logged, for what a card costs: in a Worker the clock moves
      // only across I/O, so this is the isolate's call as a whole.
      console.log(
        `drew the ${of} card of ${ref.storyId} in ${Date.now() - began} ms, ${png.length} bytes`,
      );
      await CardR2.putCard(env.media, ref, of, png, stamp);
    }
    return await CardR2.serveCard(env.media, ref, of, ifNoneMatch);
  } catch (error) {
    console.error("drawing a share card", ref.storyId, of, error);
    return null;
  }
}
