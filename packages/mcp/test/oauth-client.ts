/**
 * An MCP client that signs in as Claude Code does, with the MCP SDK's
 * own OAuth support: the 401 from the endpoint, protected-resource and
 * authorization-server discovery, a client known by its metadata
 * document or registered dynamically, PKCE, the resource indicator,
 * and the code exchange. Where Claude Code opens a browser, this one
 * hands the authorization URL to a test Browser, which signs in through
 * the stand-in and approves consent, and stops at the redirect URI.
 *
 * Used by the tests, and by scripts/drive.ts against `pnpm dev`.
 */

import assert from "node:assert/strict";
import type {
  OAuthClientMetadata,
  OAuthClientProvider,
  OAuthDiscoveryState,
  StoredOAuthClientInformation,
  StoredOAuthTokens,
} from "@modelcontextprotocol/client";
import {
  Client,
  StreamableHTTPClientTransport,
  UnauthorizedError,
} from "@modelcontextprotocol/client";
import type { Browser, Fetch } from "../../auth/test/browser.ts";
import { signInThroughStandin } from "../../auth/test/browser.ts";

/** Where this client's authorization codes are sent; nothing listens. */
export const REDIRECT_URI = "http://127.0.0.1:33418/callback";

export interface SignIn {
  readonly browser: Browser;
  /** Who signs in at the stand-in. */
  readonly email: string;
  /** A Client ID Metadata Document's URL, or none to register (DCR). */
  readonly clientMetadataUrl?: string;
  readonly fetch?: Fetch;
  /** "Deny" on the consent page. */
  readonly deny?: boolean;
}

/** An OAuth client's state, in memory, as a test inspects it. */
export class TestOAuthProvider implements OAuthClientProvider {
  readonly #o: SignIn;
  client: StoredOAuthClientInformation | undefined;
  saved: StoredOAuthTokens | undefined;
  verifier = "";
  /** The authorization URL the SDK built, and where the browser ended. */
  authorizationUrl: URL | undefined;
  callback: URL | undefined;
  readonly clientMetadataUrl?: string;

  constructor(o: SignIn) {
    this.#o = o;
    if (o.clientMetadataUrl !== undefined) {
      this.clientMetadataUrl = o.clientMetadataUrl;
    }
  }

  get redirectUrl(): string {
    return REDIRECT_URI;
  }

  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: "VizMode test client",
      redirect_uris: [REDIRECT_URI],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    };
  }

  clientInformation(): StoredOAuthClientInformation | undefined {
    return this.client;
  }

  saveClientInformation(info: StoredOAuthClientInformation): void {
    this.client = info;
  }

  tokens(): StoredOAuthTokens | undefined {
    return this.saved;
  }

  saveTokens(tokens: StoredOAuthTokens): void {
    this.saved = tokens;
  }

  // Kept so the SDK can check that the code goes back to the
  // authorization server that issued it.
  #discovery: OAuthDiscoveryState | undefined;

  saveDiscoveryState(state: OAuthDiscoveryState): void {
    this.#discovery = state;
  }

  discoveryState(): OAuthDiscoveryState | undefined {
    return this.#discovery;
  }

  saveCodeVerifier(verifier: string): void {
    this.verifier = verifier;
  }

  codeVerifier(): string {
    return this.verifier;
  }

  async redirectToAuthorization(url: URL): Promise<void> {
    this.authorizationUrl = url;
    const done = await signInThroughStandin(
      this.#o.browser,
      url,
      this.#o.email,
      (to) => to.toString().startsWith(REDIRECT_URI),
      { approve: this.#o.deny !== true },
    );
    assert.ok(
      done.stopped !== undefined,
      `sign-in did not return to the client: ${done.response.status} at ${done.url.toString()}`,
    );
    this.callback = done.stopped;
  }
}

/**
 * Connects, signing in when the endpoint asks: the first connect fails
 * with the SDK's UnauthorizedError once the browser has the code, the
 * code is exchanged, and the second connect goes through.
 */
export async function connectSignedIn(
  mcpUrl: URL,
  o: SignIn & {
    /** 2026: no MCP sessions, as Claude Code speaks; else 2025's. */
    readonly modern?: boolean;
    readonly name?: string;
    /** Signed in already: reuse its client and tokens. */
    readonly provider?: TestOAuthProvider;
  },
): Promise<{ client: Client; provider: TestOAuthProvider }> {
  const provider = o.provider ?? new TestOAuthProvider(o);
  const given = o.fetch;
  // The client runs where its browser does, so it calls from the
  // browser's address, as Cloudflare would report it: the Workers'
  // per-address limits then count each test's client apart, as they
  // count real people's.
  const fetch =
    given === undefined
      ? undefined
      : (input: string | URL, init?: RequestInit) => {
          const headers = new Headers(init?.headers);
          headers.set("cf-connecting-ip", o.browser.address);
          return given(input, { ...init, headers });
        };
  const options = {
    authProvider: provider,
    ...(fetch === undefined ? {} : { fetch }),
  };
  const make = () =>
    new Client(
      { name: o.name ?? "claude-code", version: "0" },
      o.modern === true
        ? { versionNegotiation: { mode: { pin: "2026-07-28" } } }
        : {},
    );
  const first = make();
  try {
    await first.connect(new StreamableHTTPClientTransport(mcpUrl, options));
    return { client: first, provider };
  } catch (error) {
    if (!(error instanceof UnauthorizedError)) {
      throw error;
    }
  }
  assert.ok(provider.callback !== undefined, "no authorization code");
  const transport = new StreamableHTTPClientTransport(mcpUrl, options);
  await transport.finishAuth(provider.callback.searchParams);
  const client = make();
  await client.connect(transport);
  return { client, provider };
}
