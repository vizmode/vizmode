/**
 * HTTPS on an https issuer, always. Sign-in, consent and the token
 * endpoint are this origin's, so a page of it served over plain HTTP
 * is one a network attacker can rewrite: a request for the issuer's
 * host over HTTP is sent to HTTPS before anything reads it, and every
 * answer tells the browser to use nothing but HTTPS here from then on
 * (HSTS), so later visits never start in the clear. An http issuer,
 * as in local development, gets neither.
 */

/** A year, as HSTS is commonly kept. */
export const HSTS = "max-age=31536000";

function httpsIssuer(issuer: string): URL | undefined {
  const url = URL.parse(issuer);
  return url?.protocol === "https:" ? url : undefined;
}

/**
 * A request for the https issuer's host over HTTP, sent to the same
 * path and query over HTTPS: permanent, and 308 for any method but GET
 * and HEAD, so a form posted is posted again. Undefined otherwise.
 */
export function toHttps(issuer: string, url: URL): Response | undefined {
  const secure = httpsIssuer(issuer);
  if (
    secure === undefined ||
    url.protocol !== "http:" ||
    url.hostname !== secure.hostname
  ) {
    return undefined;
  }
  return new Response(null, {
    status: 308,
    headers: {
      location: `${secure.origin}${url.pathname}${url.search}`,
      "cache-control": "no-store",
    },
  });
}

/** The answer, with HSTS where the issuer is https. */
export function withHsts(issuer: string, response: Response): Response {
  if (httpsIssuer(issuer) === undefined || response.status === 101) {
    return response;
  }
  const out = new Response(response.body, response);
  out.headers.set("strict-transport-security", HSTS);
  return out;
}
