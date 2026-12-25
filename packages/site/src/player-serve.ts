/**
 * The site's player (player.ts), sent already compressed: the build
 * keeps a Brotli copy beside it (scripts/assets.ts), a third of its
 * size. Cloudflare's edge doesn't compress it, since it carries
 * `no-transform`, which keeps the analytics beacon out of the story
 * document (security.ts); a file that arrives compressed, it passes on.
 *
 * It is answered before the middleware makes its own copy of a page's
 * response (middleware.ts), which would compress it a second time, so it
 * carries all its headers itself.
 */

import { PLAYER_PATH } from "./player.ts";
import { PLAYER_CACHE, STORY_CSP, headersFor } from "./security.ts";

/** The static files' binding, as the site calls it (env.ts). */
interface Assets {
  fetch(request: Request): Promise<Response>;
}

/** The player's files under its digest: whole, and its Brotli copy. */
export const PLAYER_WHOLE = "player.html";
export const PLAYER_BROTLI = "player.br";

/** Whether a request asks for this build's player. */
export function isPlayer(request: Request, pathname: string): boolean {
  return (
    pathname === PLAYER_PATH &&
    (request.method === "GET" || request.method === "HEAD")
  );
}

/**
 * Whether the browser takes Brotli. The edge rewrites `accept-encoding`
 * to its own before the Worker sees it, and says in `cf` what the
 * browser sent.
 */
export function takesBrotli(request: Request): boolean {
  const cf = (request as { cf?: { clientAcceptEncoding?: string } }).cf;
  return [
    request.headers.get("accept-encoding") ?? "",
    ...(cf?.clientAcceptEncoding === undefined
      ? []
      : [cf.clientAcceptEncoding]),
  ].every((accepts) =>
    accepts
      .split(",")
      .some((a) => /^\s*br\s*(?:;\s*q=(?!0(?:\.0*)?\s*$)|$)/i.test(a)),
  );
}

/** This build's player, compressed for a browser that takes it. */
export async function servePlayer(
  assets: Assets,
  request: Request,
  url: URL,
  path: string = PLAYER_PATH,
): Promise<Response> {
  const brotli = takesBrotli(request);
  const file = brotli ? PLAYER_BROTLI : PLAYER_WHOLE.replace(/\.html$/, "");
  const asset = await assets.fetch(
    new Request(new URL(path.replace(/[^/]*$/, file), url)),
  );
  if (!asset.ok) {
    await asset.body?.cancel();
    return new Response("Not found", {
      status: 404,
      headers: {
        ...headersFor(url.pathname),
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  }
  return new Response(request.method === "HEAD" ? null : asset.body, {
    headers: {
      ...headersFor(url.pathname),
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": STORY_CSP,
      "cache-control": `${PLAYER_CACHE}, no-transform`,
      vary: "accept-encoding",
      ...(brotli ? { "content-encoding": "br" } : {}),
    },
    // Workers': the body is encoded already, as its header says.
    ...(brotli ? { encodeBody: "manual" } : {}),
  });
}
