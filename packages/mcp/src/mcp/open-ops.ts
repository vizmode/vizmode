/**
 * scene_open as the Worker answers it before routing the call
 * (service.ts): which of the person's own stories its argument names,
 * by name, by any link to it, or by words from its title (core's
 * find-story.ts), or what the model is told instead.
 *
 * Only the person's own studio is opened from or searched. What anyone
 * else's story is, the answer never tells, but for one its owner shared
 * by link or published, which anyone with the link may watch and copy:
 * a link or name of another person's private story finds what a link
 * or name of nothing finds, along the same lookups, and is answered
 * with the same words (core's noneFound, which repeats nothing asked).
 */

import {
  OTHERS_SHARED,
  noneFound,
  notAStory,
  notHere,
  openAsk,
  severalFound,
} from "@vizmode/core/hosted";
import type { Env } from "../cloudflare.ts";
import * as ReadsOps from "../reads/reads-ops.ts";
import type * as Studio from "../studio/studio.ts";
import type { StudioDomain } from "../studio/studio-domain.ts";

/** What scene_open's argument came to. */
export type Opened =
  /** One of the person's stories, to route the call to. */
  | { readonly storyId: string }
  /** One of theirs they deleted, which service.ts's deletedStory tells. */
  | { readonly deleted: string }
  /** Nothing to open, and why, for the model. */
  | { readonly refusal: string };

/**
 * Which of the person's stories scene_open's argument names. Reads
 * only: the studio, and the read model (D1) for a page or gallery
 * link; changes nothing.
 */
export async function findOwn(
  env: Pick<Env, "VIZMODE_APP_ORIGIN" | "reads">,
  person: Studio.Ref,
  own: DurableObjectStub<StudioDomain>,
  asked: string,
  now: number = Date.now(),
): Promise<Opened> {
  const site = env.VIZMODE_APP_ORIGIN;
  const ask = openAsk(asked, [site]);
  /** What words find among the person's own stories. */
  const words = async (text: string): Promise<Opened> => {
    const found = await own.findStories(text);
    switch (found.kind) {
      case "one":
        return { storyId: found.story.id };
      case "several":
        return { refusal: severalFound(found, now) };
      case "none":
        return { refusal: noneFound(found, now) };
    }
  };
  /** One of the person's stories by its name, else what `otherwise` finds. */
  const byName = async (
    storyId: string,
    otherwise: () => Promise<Opened>,
  ): Promise<Opened> =>
    (await own.has(storyId))
      ? { storyId }
      : (await own.deleted(storyId))
        ? { deleted: storyId }
        : otherwise();
  switch (ask.kind) {
    case "name":
      return byName(ask.name, () => words(ask.name));
    case "words":
      return words(ask.text);
    case "elsewhere":
      return { refusal: notHere(site, ask.url, false) };
    case "link": {
      const link = ask.link;
      switch (link.by) {
        case "none":
          return { refusal: notAStory(site) };
        case "story":
          // The owner's own addresses: another person's opens for no
          // one else, on the site as here.
          return byName(link.id, () => words(""));
        case "page": {
          const page = await ReadsOps.pageOf(ReadsOps.dbOf(env), link.id);
          if (page !== null && page.studioId === person.studioId) {
            return byName(page.storyId, () => words(""));
          }
          if (page !== null && (page.shared || page.galleryId !== null)) {
            return { refusal: OTHERS_SHARED };
          }
          return words("");
        }
        case "gallery": {
          // A gallery id names only a published story, which anyone
          // may see: the person's own opens, anyone else's is copied.
          const kept = await ReadsOps.snapshotOf(ReadsOps.dbOf(env), link.id);
          if (kept === null) {
            return words("");
          }
          return byName(kept.storyId, () =>
            Promise.resolve({ refusal: OTHERS_SHARED }),
          );
        }
      }
    }
  }
}
