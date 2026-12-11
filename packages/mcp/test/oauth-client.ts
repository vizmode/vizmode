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

/** The MCP Apps capability, as a client that renders them advertises it. */
const RENDERS_APPS = {
  extensions: {
    "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] },
  },
};

/**
 * What real clients say of themselves as they connect: their name and
 * the capabilities they advertise, which decide whether the server shows
 * them views (core's clientViews).
 */
export const CLIENTS = {
  /**
   * Claude Code 2.1.337 in a terminal: no MCP Apps, as VizMode's local
   * server logs it ("client claude-code 2.1.337 does not say it renders
   * MCP Apps").
   */
  "claude-code": { name: "claude-code", capabilities: {} },
  /**
   * Claude Desktop's chat and claude.ai, which render MCP Apps and say
   * so, as the local server logs it ("client claude-ai 0.1.0 renders
   * MCP Apps").
   */
  "claude-ai": { name: "claude-ai", capabilities: RENDERS_APPS },
  /**
   * Codex's CLI in a terminal (codex-rs/codex-mcp/src/rmcp_client.rs,
   * mcp_initialize_request_params): elicitation, and no extensions.
   */
  codex: { name: "codex-mcp-client", capabilities: { elicitation: {} } },
  /**
   * An app built on Codex whose front end renders MCP Apps: the same
   * name as the CLI, with the extension its front end declared
   * (codex-rs/protocol's MCP_APP_UI_EXTENSION_ID).
   */
  "codex-app": {
    name: "codex-mcp-client",
    capabilities: { elicitation: {}, ...RENDERS_APPS },
  },
  /**
   * Gemini CLI (packages/core/src/tools/mcp-client.ts): roots, and no
   * extensions.
   */
  "gemini-cli": {
    name: "gemini-cli-mcp-client",
    capabilities: { roots: { listChanged: true } },
  },
} as const;

export type ClientName = keyof typeof CLIENTS;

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

  /**
   * Forgets what the server said no longer holds, as a client should:
   * a refresh token refused as invalid_grant, say, after its person's
   * account was deleted.
   */
  invalidateCredentials(
    scope: "all" | "client" | "tokens" | "verifier" | "discovery",
  ): void {
    if (scope === "all" || scope === "client") {
      this.client = undefined;
    }
    if (scope === "all" || scope === "tokens") {
      this.saved = undefined;
    }
    if (scope === "all" || scope === "verifier") {
      this.verifier = "";
    }
    if (scope === "all" || scope === "discovery") {
      this.#discovery = undefined;
    }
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
    /** The client it connects as; Claude Code by default. */
    readonly client?: ClientName;
    /** Signed in already: reuse its client and tokens. */
    readonly provider?: TestOAuthProvider;
    /**
     * Calls as sent, never named for the test: for a test of what the
     * service does with a call that names no story (namingStories).
     */
    readonly raw?: boolean;
  },
): Promise<{ client: Client; provider: TestOAuthProvider }> {
  const provider = o.provider ?? new TestOAuthProvider(o);
  const given = o.fetch;
  // The client runs where its browser does, so it calls from the
  // browser's address, as Cloudflare would report it: the Workers'
  // per-address limits then count each test's client apart, as they
  // count real people's.
  //
  // A test's fetch answers with the Response of the undici that wrangler
  // bundles, not Node's own. The SDK reads an OAuth error only from a
  // Response it knows (`instanceof Response`), and took any other for a
  // string, "[object Response]", so it never saw the token endpoint's
  // JSON error. The client gets Node's Response, as a real client does.
  const fetch =
    given === undefined
      ? undefined
      : async (input: string | URL, init?: RequestInit) => {
          const headers = new Headers(init?.headers);
          headers.set("cf-connecting-ip", o.browser.address);
          // Typed as a Response, which at run time it may not be.
          const r: Pick<
            Response,
            "body" | "status" | "statusText" | "headers"
          > = await given(input, { ...init, headers });
          return r instanceof Response
            ? r
            : new Response(r.body, {
                status: r.status,
                statusText: r.statusText,
                headers: r.headers,
              });
        };
  const options = {
    authProvider: provider,
    ...(fetch === undefined ? {} : { fetch }),
  };
  const as = CLIENTS[o.client ?? "claude-code"];
  const make = () =>
    new Client(
      { name: as.name, version: "0" },
      {
        capabilities: structuredClone(as.capabilities),
        ...(o.modern === true
          ? { versionNegotiation: { mode: { pin: "2026-07-28" } } }
          : {}),
      },
    );
  // A 2026 client that shows views names its story, as the manual has
  // its model do; the others are left as they call.
  const named = (c: Client): Client =>
    o.modern === true && o.raw !== true && "extensions" in as.capabilities
      ? namingStories(c)
      : c;
  const first = make();
  try {
    await first.connect(new StreamableHTTPClientTransport(mcpUrl, options));
    return { client: named(first), provider };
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
  return { client: named(client), provider };
}

/** The calls that put work into a story, which name it or are refused. */
const STORY_WORK = new Set(["scene_beat", "scene_check", "scene_picture"]);

/**
 * A client that starts its stories as the manual has a model start them
 * over the 2026 protocol where views show: with scene_show, whose
 * answer names the story the calls after it pass. A beat, check or
 * picture naming none, which started a story before #198 and is now
 * refused (service.ts), is sent after a scene_show naming none, with
 * the story it started: what a test meant by leaving the name out. A
 * call that names a story is sent as it is.
 */
function namingStories(client: Client): Client {
  const callTool = client.callTool.bind(client);
  const named: typeof client.callTool = async (params, ...rest) => {
    const args = (params.arguments ?? {}) as Record<string, unknown>;
    if (!STORY_WORK.has(params.name) || args["session"] !== undefined) {
      return callTool(params, ...rest);
    }
    const shown = (await callTool(
      { name: "scene_show", arguments: {} },
      ...rest,
    )) as { structuredContent?: { session?: unknown } };
    const story = shown.structuredContent?.session;
    assert.ok(typeof story === "string", "scene_show named no story");
    return callTool(
      { ...params, arguments: { ...args, session: story } },
      ...rest,
    );
  };
  client.callTool = named;
  return client;
}
