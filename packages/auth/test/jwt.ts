/**
 * Auto-connect's parties, played with keys made here: Claude's client,
 * which signs its client assertions with a key its metadata document's
 * jwks_uri publishes, and issuers of identity assertions, each with a
 * discovery document and a key set. The documents are served to the
 * Worker as fixtures (src/util/net.ts), so nothing reaches the network.
 */

import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import type { KeyObject } from "node:crypto";

/** Claude's confidential client, as its metadata document names it. */
export const CLAUDE_CLIENT =
  "https://claude.ai/oauth/mcp-oauth-client-metadata/confidential_client";
export const CLAUDE_JWKS = "https://claude.ai/v1/mcp/jwks";

export const JWT_BEARER = "urn:ietf:params:oauth:grant-type:jwt-bearer";
export const CLIENT_ASSERTION_TYPE =
  "urn:ietf:params:oauth:client-assertion-type:jwt-bearer";

export interface Signer {
  readonly kid: string;
  readonly key: KeyObject;
  /** The public key, as a key set lists it. */
  readonly jwk: Record<string, unknown>;
}

export function signer(kid = randomBytes(6).toString("hex")): Signer {
  const { privateKey, publicKey } = generateKeyPairSync("ec", {
    namedCurve: "P-256",
  });
  return {
    kid,
    key: privateKey,
    jwk: {
      ...publicKey.export({ format: "jwk" }),
      kid,
      alg: "ES256",
      use: "sig",
    },
  };
}

/** A compact JWS, ES256, with the header and claims as given. */
export function jwt(
  s: Signer,
  claims: Record<string, unknown>,
  header: Record<string, unknown> = {},
): string {
  const part = (v: unknown) => base64url(JSON.stringify(v));
  const input = `${part({ alg: "ES256", kid: s.kid, ...header })}.${part(claims)}`;
  const signature = sign("sha256", new TextEncoder().encode(input), {
    key: s.key,
    dsaEncoding: "ieee-p1363",
  });
  return `${input}.${signature.toString("base64url")}`;
}

/** Text, or bytes, as base64url without padding, as a JWS writes its parts. */
export function base64url(value: string | Uint8Array): string {
  const bytes =
    typeof value === "string" ? new TextEncoder().encode(value) : value;
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export const now = (): number => Math.floor(Date.now() / 1000);

export function jti(): string {
  return randomBytes(16).toString("base64url");
}

/** A client's metadata document that authenticates with private_key_jwt. */
export function confidentialClient(clientId: string, jwksUri: string): string {
  return JSON.stringify({
    client_id: clientId,
    client_name: "Claude",
    client_uri: "https://claude.ai",
    redirect_uris: ["https://claude.ai/api/mcp/auth_callback"],
    grant_types: ["authorization_code", "refresh_token", JWT_BEARER],
    response_types: ["code"],
    token_endpoint_auth_method: "private_key_jwt",
    token_endpoint_auth_signing_alg: "ES256",
    jwks_uri: jwksUri,
  });
}

/** An issuer's discovery document and key set, as fixtures by URL. */
export function issuerFixtures(
  iss: string,
  keys: readonly Signer[],
  jwksUri = `${iss}/jwks.json`,
): Record<string, string> {
  return {
    [`${iss}/.well-known/openid-configuration`]: JSON.stringify({
      issuer: iss,
      jwks_uri: jwksUri,
      response_types_supported: ["id_token"],
      subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["ES256"],
    }),
    [jwksUri]: JSON.stringify({ keys: keys.map((k) => k.jwk) }),
  };
}

/** Claude's client assertion: iss and sub the client, aud the server. */
export function clientAssertion(
  client: Signer,
  aud: string,
  o: { clientId?: string; exp?: number } = {},
): string {
  const id = o.clientId ?? CLAUDE_CLIENT;
  const t = now();
  return jwt(client, {
    iss: id,
    sub: id,
    aud,
    iat: t,
    exp: o.exp ?? t + 60,
    jti: jti(),
  });
}

/** An identity assertion (ID-JAG) as Claude's docs show one, with overrides. */
export function idJag(
  issuerKey: Signer,
  claims: Record<string, unknown>,
  header: Record<string, unknown> = {},
): string {
  const t = now();
  return jwt(
    issuerKey,
    {
      client_id: CLAUDE_CLIENT,
      iat: t,
      exp: t + 45,
      jti: jti(),
      ...claims,
    },
    { typ: "oauth-id-jag+jwt", ...header },
  );
}

/** The token request's form, as Claude sends it. */
export function tokenForm(o: {
  assertion: string;
  clientAssertion: string;
  clientId?: string;
  resource?: string;
  scope?: string;
}): URLSearchParams {
  const form = new URLSearchParams({
    grant_type: JWT_BEARER,
    assertion: o.assertion,
    client_id: o.clientId ?? CLAUDE_CLIENT,
    client_assertion_type: CLIENT_ASSERTION_TYPE,
    client_assertion: o.clientAssertion,
  });
  if (o.resource !== undefined) {
    form.set("resource", o.resource);
  }
  if (o.scope !== undefined) {
    form.set("scope", o.scope);
  }
  return form;
}
