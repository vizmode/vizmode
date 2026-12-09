/**
 * A person's own stories in the viewer, on the apex. The viewer runs
 * the code Claude wrote for a story, so it never runs as vizmode.ai,
 * and the site embeds it as Claude embeds the in-chat view
 * (security.ts):
 *
 * - /s/<id> is the site's own page (pages/s/[id].astro): it signs the
 *   person in, holds the session's source (packages/viewer's
 *   Connection: the viewer API over HTTP and its live socket), and
 *   frames the viewer with `sandbox="allow-scripts"`, answering its
 *   calls by postMessage (packages/viewer's relay.ts).
 * - The site's player (player.ts) is the viewer itself: the in-chat
 *   view's code, one file with chunks beside it, static and kept for good at
 *   an address of its own digest, served under STORY_CSP, which lets it
 *   reach nothing. It holds nothing private and needs no sign-in.
 * - /api/... is the viewer API, which this passes to vizmode-mcp's
 *   ViewerRpc with the signed-in person in PERSON_HEADER. A
 *   PERSON_HEADER from a browser is always dropped.
 */

import type { Env } from "./env.ts";
import { PERSON_HEADER } from "./person.ts";
import { STORY_CSP } from "./security.ts";
import { visitorOf } from "./session.ts";

/** Never run as a document, whatever its type says (as media.ts's). */
const DATA_CSP = "default-src 'none'; sandbox";

/**
 * The viewer API's answer as it leaves the site, which the middleware
 * answers before any page's headers are set: one person's own story,
 * so data no browser runs, or, for the page to download, a file under
 * the story's sandbox, never nosniffed into something else, and never
 * kept by a shared cache. A live socket's upgrade passes as it came.
 */
export function asViewerData(pathname: string, found: Response): Response {
  if (found.status === 101 || found.webSocket != null) {
    return found;
  }
  const headers = new Headers(found.headers);
  headers.set(
    "content-security-policy",
    pathname.endsWith("/export.html") ? STORY_CSP : DATA_CSP,
  );
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  const cache = headers.get("cache-control");
  if (cache === null || /\bpublic\b/i.test(cache)) {
    headers.set(
      "cache-control",
      cache === null ? "private, no-cache" : cache.replace(/\bpublic\b/i, "private"),
    );
  }
  return new Response(found.body, {
    status: found.status,
    statusText: found.statusText,
    headers,
  });
}

/** The viewer API, for whoever is signed in, through vizmode-mcp. */
export async function serveViewerApi(
  env: Env,
  request: Request,
): Promise<Response> {
  const visitor = await visitorOf(env, request);
  if (visitor === undefined) {
    return Response.json(
      { error: "sign in to see this story" },
      { status: 401 },
    );
  }
  const inner = new Request(request);
  inner.headers.delete(PERSON_HEADER);
  inner.headers.set(PERSON_HEADER, visitor.personId);
  try {
    return asViewerData(
      new URL(request.url).pathname,
      await env.VIEWER.fetch(inner),
    );
  } catch (error) {
    console.error("vizmode: ViewerRpc did not answer", error);
    return new Response(
      "The player is not available right now: VizMode's story service did not answer. Try again in a minute.",
      {
        status: 503,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "no-store",
        },
      },
    );
  }
}
