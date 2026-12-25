/**
 * Before any page renders: the story player is answered here
 * (player-serve.ts), and the viewer's API (viewer.ts); a public page is answered from the edge where it is kept
 * there (edge-cache.ts), and kept if it asks to be; and every page the
 * Worker renders leaves with the site's headers (security.ts), from
 * the edge or not. Prerendered pages get the same headers from
 * public/_headers, since they never reach the Worker.
 */

import { defineMiddleware } from "astro:middleware";
import { sessionToken } from "./account.ts";
import { defaultStore, throughEdge } from "./edge-cache.ts";
import { siteEnv } from "./env.ts";
import { analyticsAllowed } from "./analytics.ts";
import {
  astroPolicy,
  headersFor,
  scriptHashes,
  toHttps,
  withoutEdgeInjection,
} from "./security.ts";
import { limited } from "./limits.ts";
import { isPlayer, servePlayer } from "./player-serve.ts";
import { isViewerApi } from "./routes.ts";
import { serveViewerApi } from "./viewer.ts";

async function responseParts(
  next: () => Promise<Response>,
): Promise<[BodyInit | null, ResponseInit]> {
  const r = await next();
  return [
    r.body,
    {
      status: r.status,
      statusText: r.statusText,
      headers: new Headers(r.headers),
    },
  ];
}

export const onRequest = defineMiddleware(async (context, next) => {
  const env = siteEnv();
  const secure = toHttps(env.VIZMODE_ORIGIN, context.url);
  if (secure !== undefined) {
    return secure;
  }
  if (isPlayer(context.request, context.url.pathname)) {
    return servePlayer(env.ASSETS, context.request, context.url);
  }
  const flood = await limited(
    env.PAGE_LIMIT,
    context.request,
    context.url.pathname,
  );
  if (flood !== undefined) {
    return flood;
  }
  if (isViewerApi(context.url.pathname)) {
    return serveViewerApi(env, context.request);
  }
  const issuer = new URL(env.VIZMODE_ISSUER).origin;
  const site = new URL(env.VIZMODE_ORIGIN).origin;
  const waitUntil = (
    context.locals as { cfContext?: { waitUntil(p: Promise<unknown>): void } }
  ).cfContext;
  // A copy, since a redirect's headers can't be changed in place.
  const response = new Response(
    ...(await responseParts(() =>
      throughEdge({
        request: context.request,
        url: context.url,
        origin: site,
        enabled: env.VIZMODE_EDGE_CACHE === "on",
        signedIn: sessionToken(context.request) !== undefined,
        store: defaultStore(),
        render: next,
        later: (work) => {
          if (waitUntil === undefined) {
            void work;
          } else {
            waitUntil.waitUntil(work);
          }
        },
      }),
    )),
  );
  // The CSP Astro rendered for the page names its inline scripts'
  // hashes (astro.config.ts): they join the site's policy, which takes
  // its place.
  const rendered = response.headers.get("content-security-policy");
  if (astroPolicy(rendered)) {
    response.headers.delete("content-security-policy");
  }
  const headers = headersFor(
    context.url.pathname,
    issuer === site ? undefined : issuer,
    astroPolicy(rendered) ? scriptHashes(rendered) : [],
  );
  for (const [k, v] of Object.entries(headers)) {
    // A story's data carries its own CSP (media.ts).
    if (!response.headers.has(k)) {
      response.headers.set(k, v);
    }
  }
  if (!analyticsAllowed(context.url.pathname)) {
    response.headers.set(
      "cache-control",
      withoutEdgeInjection(response.headers.get("cache-control")),
    );
  }
  return response;
});
