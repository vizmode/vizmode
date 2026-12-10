/**
 * A story's poster, content, assets and page, served on the site's own
 * paths from what the story service answers. Data (a story's content,
 * its public form, a narration, a picture) leaves as data no browser
 * runs, and its page as a file to save, under the story's sandbox,
 * whatever the service sent: only the site's player runs a story, in
 * its sandbox (security.ts). A published story's page to download
 * carries its license (licensed-page.ts).
 */

import { storyFileName } from "@vizmode/core/story";
import type {
  GalleryStory,
  MediaOf,
  MediaPart,
  RevisionPart,
} from "./contract/contract.ts";
import { REVISION_SECONDS, markEdge } from "./edge-cache.ts";
import type { Env } from "./env.ts";
import { SITE_CARD } from "./social.ts";
import type { PageLicense } from "./license.ts";
import { licensedPage } from "./licensed-page.ts";
import { lightPoster } from "./poster.ts";
import { STORY_CSP } from "./security.ts";
import { ServiceUnavailable, storiesOf } from "./stories.ts";
import { posterPath } from "./story-paths.ts";

function text(status: number, body: string): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

/** Never run as a document, whatever its type says. */
const DATA_CSP = "default-src 'none'; sandbox";

/** What the service answered, or the plain words for why there is none. */
async function answered(
  ask: () => Promise<Response | null>,
): Promise<Response> {
  let found: Response | null;
  try {
    found = await ask();
  } catch (error) {
    if (error instanceof ServiceUnavailable) {
      return text(
        503,
        "VizMode's story service did not answer. Try again in a minute.",
      );
    }
    throw error;
  }
  return found ?? text(404, "There is no such story here.");
}

function rebuilt(found: Response, headers: Headers): Response {
  return new Response(found.body, {
    status: found.status,
    statusText: found.statusText,
    headers,
  });
}

export async function serveMedia(
  env: Env,
  of: MediaOf,
  part: MediaPart,
  about: {
    readonly title: string | null;
    /** A published story's license, which its page to download carries. */
    readonly license?: PageLicense;
  } = { title: null },
): Promise<Response> {
  const found = await answered(() => storiesOf(env).media(of, part));
  if (!found.ok && found.status !== 304 && found.status !== 302) {
    return found;
  }
  const headers = new Headers(found.headers);
  if (part === "page") {
    // Always a file to save, never a page that runs as this site; and
    // under the story's sandbox should anything open it here anyway.
    headers.set("content-security-policy", STORY_CSP);
    headers.set("x-content-type-options", "nosniff");
    if (!headers.has("content-disposition")) {
      const name = storyFileName(about.title ?? undefined, "story", "html");
      headers.set("content-disposition", `attachment; filename="${name}"`);
    }
  } else if (part === "fork" || part === "story") {
    // Data for a program, never a document a browser runs.
    headers.set("content-security-policy", DATA_CSP);
    headers.set("x-content-type-options", "nosniff");
  }
  if ("personId" in of) {
    // One person's own: never kept by a shared cache.
    headers.set("cache-control", "private, no-cache");
  } else if ("share" in of) {
    // Kept nowhere, so a story unshared stops showing everywhere at once.
    headers.set("cache-control", "no-store");
  }
  return part === "page" && about.license !== undefined
    ? licensedPage(rebuilt(found, headers), about.license)
    : rebuilt(found, headers);
}

/**
 * How long a browser keeps an older gallery poster's redirect: as long
 * as the gallery itself, so a change review approved, or a story taken
 * out of the gallery, shows as soon as there.
 */
const MOVED_POSTER_CACHE = "public, max-age=60";

/**
 * A published story's poster by its gallery id
 * (/gallery/<id>/poster.png), an older address that links and pages
 * saved before may name: a redirect to the poster of the revision the
 * story's page plays, which browsers keep for good and the edge keeps
 * too (edge-cache.ts), so the picture is seldom read again.
 */
export async function serveGalleryPoster(
  env: Env,
  galleryId: string,
  part: "poster" | "poster-light",
): Promise<Response> {
  let story: GalleryStory | null;
  try {
    story = /^[\w-]{1,64}$/.test(galleryId)
      ? await storiesOf(env).galleryStory(galleryId)
      : null;
  } catch (error) {
    if (error instanceof ServiceUnavailable) {
      return text(
        503,
        "VizMode's story service did not answer. Try again in a minute.",
      );
    }
    throw error;
  }
  if (story === null) {
    return text(404, "There is no such story here.");
  }
  const dark = posterPath(story.page, story.revision);
  return new Response(null, {
    status: 302,
    headers: {
      location: part === "poster" ? dark : lightPoster(dark),
      "cache-control": MOVED_POSTER_CACHE,
    },
  });
}

/**
 * A part of a story's revision, by its page and revision
 * (/story/<page>/r/<revision>/...), the same for anyone: what is kept
 * under a revision never changes, so it leaves with the service's
 * long-lived Cache-Control (public for a published story's, private for
 * one shared by link alone). The edge keeps a public one, tagged with
 * its page: until a purge empties it as the story leaves view, a day
 * at most; or, where no purge reaches it, ten minutes (edge-cache.ts).
 * A private one it never keeps. A share card that
 * can't be drawn falls back to the revision's poster, and that to the
 * site's own card.
 */
export async function serveRevision(
  env: Env,
  page: string,
  revision: string,
  part: RevisionPart,
): Promise<Response> {
  const ask = (p: RevisionPart) =>
    answered(() => storiesOf(env).revision(page, revision, p));
  let found = await ask(part);
  if (part === "card" && found.status === 404) {
    found = await ask("poster");
    if (found.status === 404) {
      return new Response(null, {
        status: 302,
        headers: { location: SITE_CARD, "cache-control": "no-store" },
      });
    }
  }
  return revisionResponse(found, page, part === "story" || part === "fork");
}

/** A narration or picture of a story's revision, by its key, as serveRevision. */
export async function serveRevisionAsset(
  env: Env,
  page: string,
  revision: string,
  key: string,
): Promise<Response> {
  return revisionResponse(
    await answered(() => storiesOf(env).revisionAsset(page, revision, key)),
    page,
    true,
  );
}

function revisionResponse(
  found: Response,
  page: string,
  data: boolean,
): Response {
  if (!found.ok && found.status !== 304) {
    return found;
  }
  const headers = new Headers(found.headers);
  if (data) {
    headers.set("content-security-policy", DATA_CSP);
  }
  headers.set("x-content-type-options", "nosniff");
  if (found.status === 200) {
    markEdge(headers, { seconds: REVISION_SECONDS, tags: [`p:${page}`] });
  }
  return rebuilt(found, headers);
}

/**
 * A narration or picture of a story, by its key. An asset's key is its
 * content, so the visitor's browser may keep it for good; no shared
 * cache keeps it, so a story unshared or taken out of the gallery
 * stops being served to anyone who has not loaded it already.
 */
export async function serveAsset(
  env: Env,
  of: MediaOf,
  key: string,
): Promise<Response> {
  const found = await answered(() => storiesOf(env).asset(of, key));
  if (!found.ok && found.status !== 302) {
    return found;
  }
  const headers = new Headers(found.headers);
  headers.set("content-security-policy", DATA_CSP);
  headers.set("x-content-type-options", "nosniff");
  if (found.status !== 302) {
    headers.set("cache-control", "private, max-age=31536000, immutable");
  }
  return rebuilt(found, headers);
}
