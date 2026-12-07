/**
 * A story's poster and player page, served on the site's own paths
 * from what the story service answers. A player page always leaves
 * with the sandbox CSP (security.ts), whatever the service sent.
 */

import { storyFileName } from "@vizmode/core/story";
import type { MediaOf, MediaPart } from "./contract/contract.ts";
import type { Env } from "./env.ts";
import { STORY_CSP } from "./security.ts";
import { ServiceUnavailable, storiesOf } from "./stories.ts";

function text(status: number, body: string): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

export async function serveMedia(
  env: Env,
  of: MediaOf,
  part: MediaPart,
  about: { readonly title: string | null } = { title: null },
): Promise<Response> {
  let found: Response | null;
  try {
    found = await storiesOf(env).media(of, part);
  } catch (error) {
    if (error instanceof ServiceUnavailable) {
      return text(
        503,
        "VizMode's story service did not answer. Try again in a minute.",
      );
    }
    throw error;
  }
  if (found === null) {
    return text(404, "There is no such story here.");
  }
  const headers = new Headers(found.headers);
  if (part === "play") {
    headers.set("content-security-policy", STORY_CSP);
    headers.set("x-content-type-options", "nosniff");
    // The service may send the page as a download (vizmode-mcp's export
    // is one), which a frame would save rather than play.
    headers.delete("content-disposition");
  } else if (part === "page") {
    // Always a file to save, never a page that runs as this site; and
    // under the story's sandbox should anything open it here anyway.
    headers.set("content-security-policy", STORY_CSP);
    headers.set("x-content-type-options", "nosniff");
    if (!headers.has("content-disposition")) {
      const name = storyFileName(about.title ?? undefined, "story", "html");
      headers.set("content-disposition", `attachment; filename="${name}"`);
    }
  } else if (part === "fork") {
    // Data for a program, never a document a browser runs.
    headers.set("content-security-policy", "default-src 'none'; sandbox");
    headers.set("x-content-type-options", "nosniff");
  }
  if ("personId" in of) {
    // One person's own: never kept by a shared cache.
    headers.set("cache-control", "private, no-cache");
  } else if ("share" in of) {
    // Kept nowhere, so a story unshared stops showing everywhere at once.
    headers.set("cache-control", "no-store");
  }
  return new Response(found.body, {
    status: found.status,
    statusText: found.statusText,
    headers,
  });
}
