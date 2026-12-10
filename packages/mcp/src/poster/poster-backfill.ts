/**
 * The maintainer's backfill of kept revisions' posters (scripts/
 * review.ts's `review posters backfill`): every revision kept for the
 * gallery (publication-r2.ts) or for a story shared by link
 * (share-r2.ts) that lacks a look of its poster, light above all, kept
 * before posters were drawn light. Each is drawn from the revision's
 * own content, as review froze it, by the engine, at the moment the
 * story names or its last beat's end, as a story's poster is drawn
 * (core's review.ts posterJob), and kept under the revision. A revision
 * that has both is never touched.
 */

import { drawPoster } from "@vizmode/core/review";
import type { StoryContent } from "@vizmode/core/hosted";
import type { Env } from "../cloudflare.ts";
import { CPU_MS, IsolateRasterizer, engine } from "../engine/isolates.ts";
import * as MediaR2 from "../media/media-r2.ts";
import * as PublicationR2 from "../publication/publication-r2.ts";
import * as ShareR2 from "../share/share-r2.ts";
import { POSTER_WIDTH } from "./poster-ops.ts";
import type { Look } from "./poster-r2.ts";

/** Where a revision is kept: for the gallery, or for a link. */
export type Kind = "published" | "shared";

export const KINDS: readonly Kind[] = ["published", "shared"];

/** A kept revision, and the looks of poster it lacks. */
export interface Missing {
  readonly kind: Kind;
  readonly storyId: string;
  readonly revision: string;
  readonly looks: readonly Look[];
}

/** What a look-up of every kept revision found. */
export interface Found {
  /** Revisions kept with both posters, which the backfill leaves alone. */
  readonly whole: number;
  readonly missing: readonly Missing[];
}

const PREFIX: Readonly<Record<Kind, string>> = {
  published: "publications/",
  shared: "shared/",
};

/**
 * The endings that say a revision is kept: a submission's content, its
 * form or its page (one kept before contents were has only those); a
 * shared snapshot's content, which is kept last.
 */
const KEPT: Readonly<Record<Kind, readonly string[]>> = {
  published: ["content.json", "fork.json", "html"],
  shared: ["content.json"],
};

/** Every revision kept of `kind`, by `<storyId>/<revision>`, with its endings. */
async function keptOf(
  media: R2Bucket,
  kind: Kind,
): Promise<Map<string, Set<string>>> {
  const prefix = PREFIX[kind];
  const kept = new Map<string, Set<string>>();
  let cursor: string | undefined;
  do {
    const listed = await media.list({
      prefix,
      ...(cursor === undefined ? {} : { cursor }),
    });
    for (const o of listed.objects) {
      const rest = o.key.slice(prefix.length);
      const slash = rest.indexOf("/");
      const dot = rest.indexOf(".", slash + 1);
      if (slash < 1 || dot < 0) {
        continue;
      }
      const at = rest.slice(0, dot);
      const endings = kept.get(at) ?? new Set<string>();
      endings.add(rest.slice(dot + 1));
      kept.set(at, endings);
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor !== undefined);
  return kept;
}

/** Every kept revision that lacks a look of its poster, of both kinds. */
export async function findMissing(media: R2Bucket): Promise<Found> {
  let whole = 0;
  const missing: Missing[] = [];
  for (const kind of KINDS) {
    for (const [at, endings] of await keptOf(media, kind)) {
      if (!KEPT[kind].some((e) => endings.has(e))) {
        continue;
      }
      const looks: Look[] = [];
      if (!endings.has("png")) {
        looks.push("dark");
      }
      if (!endings.has("light.png")) {
        looks.push("light");
      }
      if (looks.length === 0) {
        whole++;
        continue;
      }
      const [storyId, revision] = at.split("/") as [string, string];
      missing.push({ kind, storyId, revision, looks });
    }
  }
  return { whole, missing };
}

/** What drawing one revision's posters did. */
export interface Drawn {
  /** The looks drawn and kept; none on a dry run. */
  readonly drawn: readonly Look[];
  /** The looks it lacked when asked; none for one that has both. */
  readonly lacked: readonly Look[];
  /** Each drawn poster's size in bytes, by look. */
  readonly bytes: Partial<Record<Look, number>>;
}

function contentOf(
  media: R2Bucket,
  kind: Kind,
  ref: { readonly storyId: string },
  revision: string,
): Promise<StoryContent | null> {
  return kind === "published"
    ? PublicationR2.getContent(media, ref, revision)
    : ShareR2.getContent(media, ref, revision);
}

/**
 * Draws each look of poster the revision lacks from its own content,
 * and keeps it under the revision, unless `dryRun`. Null for a revision
 * kept with no content to draw from.
 */
export async function drawRevision(
  env: Pick<Env, "LOADER" | "media">,
  kind: Kind,
  storyId: string,
  revision: string,
  dryRun: boolean,
): Promise<Drawn | null> {
  const media = env.media;
  const ref = { storyId };
  const posters =
    kind === "published"
      ? await PublicationR2.postersKept(media, ref, revision)
      : await ShareR2.postersKept(media, ref, revision);
  const lacked = (["dark", "light"] as const).filter((look) => !posters[look]);
  if (lacked.length === 0) {
    return { drawn: [], lacked, bytes: {} };
  }
  const content = await contentOf(media, kind, ref, revision);
  if (content === null || content.beats.length === 0) {
    return null;
  }
  if (dryRun) {
    return { drawn: [], lacked, bytes: {} };
  }
  const versions = Object.fromEntries(
    content.libraries.map((v) => [v.version, v.compiled]),
  );
  // An isolate of the story's own, as review's is (review-workflow.ts).
  const rpc = await engine(
    env.LOADER,
    versions,
    undefined,
    `poster-${storyId}`,
    CPU_MS.engine,
  );
  const raster = new IsolateRasterizer(env.LOADER);
  const drawn: Look[] = [];
  const bytes: Partial<Record<Look, number>> = {};
  for (const look of lacked) {
    const png = await drawPoster(content, POSTER_WIDTH, look === "light", {
      draw: (job) => rpc.call("draw", job),
      png: (svg) => raster.png(svg),
      asset: (key) => MediaR2.getAsset(media, key),
    });
    if (png === null) {
      return null;
    }
    await (kind === "published"
      ? PublicationR2.putPoster(media, ref, revision, look, png)
      : ShareR2.putPoster(media, ref, revision, look, png));
    drawn.push(look);
    bytes[look] = png.length;
  }
  return { drawn, lacked, bytes };
}
