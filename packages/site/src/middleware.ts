/**
 * Before any page renders: the viewer's API is answered here
 * (viewer.ts), and every page the Worker renders leaves with the site's
 * headers (security.ts). Prerendered pages get the same headers from
 * public/_headers, since they never reach the Worker.
 */

import { defineMiddleware } from "astro:middleware";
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
  // A copy, since a redirect's headers can't be changed in place.
  const response = new Response(...(await responseParts(next)));
  const issuer = new URL(env.VIZMODE_ISSUER).origin;
  const site = new URL(env.VIZMODE_ORIGIN).origin;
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
