/**
 * Where an issuer's signing keys are: its discovery document, at
 * `<iss>/.well-known/openid-configuration`, as claude.com's Enterprise
 * Managed Auth docs ask, whose `issuer` must be the issuer itself and
 * whose `jwks_uri` is the key set. A Claude issuer's document is not a
 * full OpenID configuration, so only those two fields are read. Nothing
 * the assertion itself names (a `jku`, `x5u` or `jwk` header) is ever
 * fetched or used; the library ignores them too.
 *
 * Claude's issuers keep their keys on identity.anthropic.com, as the
 * agents issuer beside them does (notebooks/hosting.md); a Claude
 * issuer's document naming keys anywhere else is refused.
 */

import { CLAUDE_ISSUER_ORIGIN, isClaudeIssuer } from "../issuer/issuer.ts";

/** What an issuer's discovery says, as the grant uses it. */
export interface Discovered {
  readonly issuer: string;
  readonly jwksUri: string;
}

export type Discovery =
  | { readonly ok: true; readonly value: Discovered }
  | { readonly ok: false; readonly problem: string };

/** The largest discovery document read. */
const MAX_BYTES = 64 * 1024;
const TIMEOUT_MS = 10_000;
/** How long a document is kept, unless its Cache-Control says otherwise, in s. */
const DEFAULT_TTL = 300;
const MIN_TTL = 60;
const MAX_TTL = 3600;
/** Issuers whose documents are kept at once in one isolate. */
const MAX_ENTRIES = 256;

const cache = new Map<string, { value: Discovered; until: number }>();

/** The discovery document's URL: the issuer, then the well-known path. */
export function discoveryUrl(iss: string): string {
  return `${iss.replace(/\/$/, "")}/.well-known/openid-configuration`;
}

/** How long to keep a response, from its Cache-Control's max-age, in s. */
export function ttlOf(cacheControl: string | null): number {
  const m = /(?:^|[,\s])max-age=(\d+)/i.exec(cacheControl ?? "");
  const asked = m === null ? DEFAULT_TTL : Number(m[1]);
  return Math.min(MAX_TTL, Math.max(MIN_TTL, asked));
}

/** Reads and checks a discovery document's body, for issuer `iss`. */
export function readDiscovery(iss: string, body: string): Discovery {
  let doc: unknown;
  try {
    doc = JSON.parse(body);
  } catch {
    return { ok: false, problem: "its discovery document is not JSON" };
  }
  if (typeof doc !== "object" || doc === null) {
    return {
      ok: false,
      problem: "its discovery document is not a JSON object",
    };
  }
  const { issuer, jwks_uri: jwksUri } = doc as Record<string, unknown>;
  if (issuer !== iss) {
    return {
      ok: false,
      problem: `its discovery document names the issuer ${JSON.stringify(issuer)}, not ${iss}`,
    };
  }
  const keys = typeof jwksUri === "string" ? URL.parse(jwksUri) : null;
  if (
    keys?.protocol !== "https:" ||
    keys.username !== "" ||
    keys.password !== "" ||
    keys.hash !== ""
  ) {
    return {
      ok: false,
      problem: "its discovery document has no https jwks_uri",
    };
  }
  if (isClaudeIssuer(iss) && keys.origin !== CLAUDE_ISSUER_ORIGIN) {
    return {
      ok: false,
      problem: `its discovery document puts its keys on ${keys.origin}, not ${CLAUDE_ISSUER_ORIGIN}`,
    };
  }
  return { ok: true, value: { issuer: iss, jwksUri: keys.href } };
}

/** The network, looked up when called: the tests' guard replaces it. */
const network = (url: string, init: RequestInit) => fetch(url, init);

/**
 * The issuer's discovery, from this isolate's cache while it is fresh,
 * else fetched: no redirect followed, at most 64 KiB, in 10 seconds.
 */
export async function discover(
  iss: string,
  now = Date.now(),
  get: (url: string, init: RequestInit) => Promise<Response> = network,
): Promise<Discovery> {
  const kept = cache.get(iss);
  if (kept !== undefined && kept.until > now) {
    return { ok: true, value: kept.value };
  }
  const url = discoveryUrl(iss);
  let response: Response;
  try {
    response = await get(url, {
      headers: { accept: "application/json" },
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return {
      ok: false,
      problem: `its discovery document ${url} could not be fetched`,
    };
  }
  if (response.status !== 200) {
    await response.body?.cancel();
    return {
      ok: false,
      problem: `its discovery document ${url} answered ${response.status}`,
    };
  }
  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES) {
    await response.body?.cancel();
    return { ok: false, problem: `its discovery document ${url} is too large` };
  }
  const body = await response.text();
  if (body.length > MAX_BYTES) {
    return { ok: false, problem: `its discovery document ${url} is too large` };
  }
  const read = readDiscovery(iss, body);
  if (read.ok) {
    if (cache.size >= MAX_ENTRIES) {
      cache.delete(cache.keys().next().value!);
    }
    cache.set(iss, {
      value: read.value,
      until: now + ttlOf(response.headers.get("cache-control")) * 1000,
    });
  }
  return read;
}

/** Forgets every kept document, for the tests. */
export function forgetDiscoveries(): void {
  cache.clear();
}
