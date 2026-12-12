/**
 * scene_open's finding on this computer (core's find-story.ts): a
 * story by its session name, by a viewer link to this server
 * (/s/<name>, at any port, since an earlier run may have had another),
 * or by words from its title, over the sessions folder. Every session
 * there is the user's own.
 */

import fs from "node:fs/promises";
import path from "node:path";
import type { StoryListing } from "@vizmode/core";
import {
  findStories,
  forkLink,
  noneFound,
  notAStory,
  notHere,
  openAsk,
  openingOf,
  severalFound,
} from "@vizmode/core";
import { FileStore, sessionsDir } from "./store.ts";

/** Where this server is, and the site scene_new copies shared stories from. */
export interface LocalPlaces {
  /** This server's origin, as its viewer links name it. */
  readonly origin: string;
  /** The VizMode site (fork.ts's siteOrigin). */
  readonly site: string;
  /** The session open now. */
  readonly current: string;
}

/**
 * The session scene_open's argument names, or the refusal for the model.
 * `now` is the moment lists measure "changed … ago" from.
 */
export async function findLocal(
  asked: string,
  places: LocalPlaces,
  now: number = Date.now(),
): Promise<{ readonly id: string } | { readonly refusal: string }> {
  const ask = openAsk(asked, [places.origin]);
  // The session open now may have nothing on disk yet.
  const exists = async (name: string) =>
    name === places.current || (await new FileStore(name).load()) !== null;
  const words = async (text: string) => {
    const found = findStories(await localStories(), text);
    switch (found.kind) {
      case "one":
        return { id: found.story.id };
      case "several":
        return { refusal: severalFound(found, now) };
      case "none":
        return { refusal: noneFound(found, now) };
    }
  };
  switch (ask.kind) {
    case "name":
      return (await exists(ask.name)) ? { id: ask.name } : words(ask.name);
    case "words":
      return words(ask.text);
    case "elsewhere":
      return {
        refusal: notHere(places.origin, ask.url, copies(asked, places)),
      };
    case "link":
      if (ask.link.by === "story") {
        return (await exists(ask.link.id)) ? { id: ask.link.id } : words("");
      }
      // A story's page or gallery link is the site's, never this
      // server's, unless the site runs on this computer too.
      return copies(asked, places)
        ? { refusal: notHere(places.origin, places.site, true) }
        : { refusal: notAStory(places.origin) };
  }
}

/** Whether scene_new's `from` would copy from the link. */
function copies(asked: string, places: LocalPlaces): boolean {
  try {
    forkLink(asked, [places.site]);
    return URL.canParse(asked.trim());
  } catch {
    return false;
  }
}

/** Every session on disk with a turn to show, as scene_open lists them. */
async function localStories(): Promise<StoryListing[]> {
  const root = sessionsDir();
  const names = (await fs.readdir(root).catch(() => [] as string[])).filter(
    (n) => /^[\w-]+$/.test(n),
  );
  const found = await Promise.all(
    names.map(async (id): Promise<StoryListing | null> => {
      try {
        const record = await new FileStore(id, root).load();
        if (record === null || record.beats.length === 0) {
          return null;
        }
        const { mtimeMs } = await fs.stat(path.join(root, id, "session.json"));
        return {
          id,
          title: record.title ?? null,
          description: record.description ?? null,
          opening: openingOf(record.beats),
          changedAt: mtimeMs,
        };
      } catch {
        // A folder that is no session, or one half written, is passed by.
        return null;
      }
    }),
  );
  return found.filter((s) => s !== null);
}
