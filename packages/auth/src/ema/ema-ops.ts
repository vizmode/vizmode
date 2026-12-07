/**
 * The JWT bearer grant's decisions that are VizMode's (ema.ts): which
 * issuers to trust and where their keys are, who an assertion signs in,
 * and what to tell the admin when it is refused.
 *
 * The library calls trustedIssuers, then checks the assertion, then
 * calls mapClaims; it answers whatever either refuses as a generic
 * `invalid_grant`. So each refusal here is written into the request's
 * trace first, and exchange() answers it in place of the generic one.
 */

import type {
  ClientInfo,
  EmaClaimsMapperInput,
  EmaClaimsMapperResult,
  EmaTrustedIssuer,
  EmaTrustedIssuerResolverInput,
  OAuthErrorInternal,
} from "@cloudflare/workers-oauth-provider";
import type { GrantProps } from "../authorize/authorize-routes.ts";
import type { Env } from "../cloudflare.ts";
import { directory, emailHash } from "../directory/directory-client.ts";
import { isClaudeIssuer, kindOf } from "../issuer/issuer.ts";
import { issuer } from "../issuer/issuer-client.ts";
import { person } from "../person/person-client.ts";
import { personIdOf } from "../person/person-ops.ts";
import type * as Person from "../person/person.ts";
import type { Denial, Trace } from "./ema.ts";
import { ALGORITHMS, CLAUDE_CLIENT } from "./ema.ts";
import { discover } from "./ema-discovery.ts";

/** The scope a token for vizmode-mcp carries (oauth/oauth.ts's SCOPE). */
const SCOPE = "explainers";

const traces = new WeakMap<Request, Trace>();

/**
 * The trace of a token request, made as it arrives. The library hands
 * its callbacks the very Request this Worker was given, so they find it.
 */
export function trace(request: Request): Trace {
  let t = traces.get(request);
  if (t === undefined) {
    t = {};
    traces.set(request, t);
  }
  return t;
}

function deny(request: Request, denial: Denial): null {
  console.warn(
    `vizmode-auth: auto-connect refused: ${denial.error}: ${denial.description}`,
  );
  trace(request).denial = denial;
  return null;
}

/** Whether a client may use the grant: Claude's confidential client alone. */
export function mayUseGrant(client: Pick<ClientInfo, "clientId">): boolean {
  return client.clientId === CLAUDE_CLIENT;
}

/**
 * The issuer an assertion names, if VizMode trusts it, with where its
 * keys are. The `iss` is not yet verified: it only chooses the keys the
 * signature must then verify against, which come from the issuer's own
 * discovery, never from the assertion.
 */
export async function trustedIssuers(
  input: EmaTrustedIssuerResolverInput<Env>,
): Promise<EmaTrustedIssuer | null> {
  const { iss, env, request, clientInfo } = input;
  if (!mayUseGrant(clientInfo)) {
    return deny(request, {
      error: "unauthorized_client",
      description: `auto-connect is for Claude's client, ${CLAUDE_CLIENT}, alone`,
    });
  }
  if (!isClaudeIssuer(iss)) {
    // Checked before any key is fetched: an issuer no one registered
    // sends this Worker nowhere.
    const registered = await issuer(env, { issuer: iss }).registration(iss);
    if (registered === null) {
      return deny(request, {
        error: "invalid_grant",
        description: `VizMode does not trust the issuer ${iss}. Claude-issued identities (https://identity.anthropic.com/issuers/…) are trusted as they are; an identity provider's issuer must be registered with VizMode first.`,
      });
    }
  }
  const found = await discover(iss);
  if (!found.ok) {
    return deny(request, {
      error: "invalid_grant",
      description: `VizMode could not find the keys of the issuer ${iss}: ${found.problem}`,
    });
  }
  return { issuer: iss, jwksUri: found.value.jwksUri, algorithms: ALGORITHMS };
}

/**
 * Who a verified assertion signs in, and the token they get: the
 * account made for this issuer's subject, or one made now. Never
 * anyone else's, whatever the assertion's email says: accounts are
 * keyed by issuer and subject (person/person-ops.ts), so an issuer
 * reaches only the accounts its own assertions made.
 *
 * In order: the assertion's scope must allow VizMode's; the issuer's
 * object refuses an unregistered issuer, a tenant that does not match
 * the registration, and a jti spent before, and spends this one; an
 * account not yet made takes one from the issuer's bucket on new
 * accounts. The token is VizMode's ordinary one, for vizmode-mcp.
 */
export async function mapClaims(
  input: EmaClaimsMapperInput<Env>,
): Promise<EmaClaimsMapperResult | null> {
  const { claims, env, request } = input;
  const scopes =
    typeof claims.scope === "string" ? claims.scope.split(" ") : [];
  if (claims.scope !== undefined && !scopes.includes(SCOPE)) {
    return deny(request, {
      error: "invalid_scope",
      description: `the assertion's scope must include ${SCOPE}, VizMode's one scope`,
    });
  }
  const iss = claims.iss;
  const kind = kindOf(iss);
  try {
    const spent = await issuer(env, { issuer: iss }).spend({
      issuer: iss,
      jti: claims.jti,
      exp: claims.exp,
      tenant: claims["aud_tenant"],
      registered: kind !== "claude",
    });
    if (!spent.ok) {
      return deny(request, refusal(spent.reason, iss));
    }
    const email = typeof claims.email === "string" ? claims.email : "";
    const def: Person.Def = {
      personId: await personIdOf(kind, `${iss}#${claims.sub}`),
      provider: kind,
      subject: `${iss}#${claims.sub}`,
      email,
      name: null,
    };
    const stub = person(env, def);
    let found = await stub.assert(def, false);
    if (found === null) {
      const admitted = await issuer(env, { issuer: iss }).admitAccount();
      if (!admitted.ok) {
        return deny(request, {
          error: "temporarily_unavailable",
          description:
            "this organization's members have made many VizMode accounts in the last hour; this member's will be made when they try again later",
          retryAfterSeconds: admitted.retryAfterSeconds,
        });
      }
      found = await stub.assert(def, true);
      if (found === null) {
        throw new Error("the account was not made");
      }
      await directory(env).recordMember({
        personId: found.personId,
        issuer: iss,
        emailHash: await emailHash(email),
        createdAt: found.createdAt,
      });
      console.log(
        `vizmode-auth: auto-connect made an account for a member of ${iss}`,
      );
    }
    const props: GrantProps = {
      personId: found.personId,
      since: found.createdAt,
    };
    return {
      userId: found.personId,
      scope: [SCOPE],
      // Stored unencrypted beside the grant, so nothing personal.
      metadata: { via: "auto-connect" },
      props,
    };
  } catch (error) {
    console.error("vizmode-auth: auto-connect failed", error);
    return deny(request, {
      error: "temporarily_unavailable",
      description:
        "VizMode could not finish connecting this member just now; try again in a minute",
      retryAfterSeconds: 60,
    });
  }
}

function refusal(
  reason: "unregistered" | "tenant" | "replayed",
  iss: string,
): Denial {
  switch (reason) {
    case "unregistered":
      return {
        error: "invalid_grant",
        description: `VizMode does not trust the issuer ${iss}: it is no longer registered`,
      };
    case "tenant":
      return {
        error: "invalid_grant",
        description:
          "the assertion's aud_tenant does not match the tenant ID registered with VizMode for this issuer. VizMode needs no tenant ID: leave the field empty, or enter the one VizMode registered.",
      };
    case "replayed":
      return {
        error: "invalid_grant",
        description:
          "this assertion was exchanged before; each assertion is accepted once",
      };
  }
}

/**
 * Words for a failure the library found, which it answers generically:
 * the check that failed, from its `internal` reason, for the grant and
 * for client authentication. Undefined keeps the library's own words.
 * Nothing here is secret: what VizMode expects is in its metadata.
 */
export function describe(
  code: string,
  internal: OAuthErrorInternal | undefined,
): string | undefined {
  if (internal === undefined) {
    return undefined;
  }
  const d = (internal.detail ?? {}) as Record<string, unknown>;
  const show = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));
  if (internal.category === "enterprise-managed-authorization") {
    switch (internal.reason) {
      case "client_authentication_required":
        return "auto-connect needs the client to authenticate, with private_key_jwt";
      case "assertion_too_large":
      case "assertion_malformed":
        return "the assertion is not a well-formed signed JWT";
      case "invalid_typ":
        return `the assertion's typ header must be oauth-id-jag+jwt, not ${show(d["got"])}`;
      case "invalid_alg":
        return `the assertion must be signed with ES256 or RS256, not ${show(d["got"])}`;
      case "issuer_not_trusted":
        return `VizMode does not trust the issuer ${show(d["iss"])}`;
      case "no_matching_key":
        return "no key in the issuer's key set matches the assertion's kid";
      case "signature_failed":
        return "the assertion's signature does not verify against the issuer's keys";
      case "jwks_fetch_failed":
        return "VizMode could not fetch the issuer's key set";
      case "invalid_claim":
        return `the assertion's ${show(d["claim"])} claim is missing or malformed`;
      case "aud_mismatch":
        return `the assertion's aud must be ${show(d["expected"])}, VizMode's issuer, not ${show(d["got"])}`;
      case "unsupported_claim":
        return `the assertion carries ${show(d["claim"])}, which VizMode does not accept`;
      case "client_id_mismatch":
        return `the assertion's client_id must be the client presenting it, ${show(d["expected"])}, not ${show(d["got"])}`;
      case "resource_invalid":
      case "resource_mismatch":
        return `the resource must be VizMode's MCP server${d["expected"] === undefined ? "" : `, ${show(d["expected"])}`}`;
      case "expired":
      case "assertion_expired_after_processing":
        return "the assertion has expired";
      case "iat_in_future":
        return "the assertion's iat is in the future";
      case "nbf_in_future":
        return "the assertion's nbf is in the future";
      case "lifetime_too_long":
        return `the assertion lives longer than VizMode accepts, ${show(d["max"])} seconds`;
      case "replayed":
        return "this assertion was exchanged before; each assertion is accepted once";
      default:
        return undefined;
    }
  }
  if (
    internal.category === "client-authentication" &&
    internal.reason === "client_assertion_invalid"
  ) {
    switch (d["reason"]) {
      case "aud_mismatch":
        return `the client assertion's aud must be VizMode's issuer, ${show(d["expected"])}, or its token endpoint`;
      case "client_id_mismatch":
        return "the client assertion's iss and sub must both be the client_id";
      case "expired":
        return "the client assertion has expired";
      case "lifetime_too_long":
        return "the client assertion lives longer than an hour";
      case "replayed":
        return "the client assertion was used before; sign a new one for each request";
      case "signature_failed":
      case "no_matching_key":
        return "the client assertion's signature does not verify against the keys of the client's metadata document";
      case "jwks_fetch_failed":
        return "VizMode could not fetch the keys of the client's metadata document";
      case "invalid_alg":
        return "the client assertion must be signed with ES256 or RS256";
      default:
        return `the client assertion is not valid (${show(d["reason"])})`;
    }
  }
  if (
    internal.category === "client-authentication" &&
    internal.reason === "token_endpoint_auth_method_mismatch"
  ) {
    return `the client authenticated with ${show(d["presentedMethod"])}, not as it registered, ${show(d["registeredMethod"])}`;
  }
  if (
    internal.category === "client-id-metadata-document" &&
    code === "invalid_client"
  ) {
    const url = d["metadataUrl"];
    return `VizMode could not load the client's metadata document${typeof url === "string" ? `, ${url}` : ""}`;
  }
  return undefined;
}

/**
 * Answers a token request with the authorization server, then, if our
 * checks refused it on the way, with that refusal in place of the
 * library's generic one, keeping its headers.
 */
export async function exchange(
  request: Request,
  answer: (request: Request) => Promise<Response>,
): Promise<Response> {
  const t = trace(request);
  const response = await answer(request);
  const denial = t.denial;
  if (response.ok || denial === undefined) {
    return response;
  }
  const headers = new Headers(response.headers);
  headers.set("content-type", "application/json");
  headers.set("cache-control", "no-store");
  headers.delete("content-length");
  let status = 400;
  if (denial.error === "temporarily_unavailable") {
    status = 429;
    headers.set("retry-after", String(denial.retryAfterSeconds ?? 60));
  }
  return new Response(
    JSON.stringify({
      error: denial.error,
      error_description: denial.description,
    }),
    { status, headers },
  );
}
