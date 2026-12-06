/**
 * vizmode-auth: the authorization server's routes, all on the issuer's
 * origin, and the RPC that vizmode-mcp calls over its service binding.
 *
 *   GET  /.well-known/oauth-authorization-server   RFC 8414 metadata
 *   POST /oauth/token                               codes, refresh, revocation
 *   POST /oauth/register                            dynamic registration
 *   GET  /authorize, POST /authorize                sign-in gate and consent
 *   GET  /signin…, POST /signout                    our own sign-in
 *   /standin/…                                      the local stand-in provider
 *   any request to www.<issuer host>                 301 to the issuer, same path
 */

import { WorkerEntrypoint } from "cloudflare:workers";
import { handleAuthorize } from "./authorize/authorize-routes.ts";
import type { GrantProps } from "./authorize/authorize-routes.ts";
import type { Env } from "./cloudflare.ts";
import { authorizationServer } from "./oauth/oauth.ts";
import { canonicalResource } from "./oauth/oauth-resource.ts";
import { person } from "./person/person-client.ts";
import { signedIn } from "./signin/signin-flow.ts";
import { handleSignin } from "./signin/signin-routes.ts";
import { personOf } from "./session/session.ts";
import { handleStandin } from "./standin/standin.ts";
import {
  HttpError,
  escapeHtml,
  page,
  toHttpErrorResponse,
} from "./util/http.ts";
import { limited, limitedOAuth } from "./util/limits.ts";
import { guardNetwork } from "./util/net.ts";

/**
 * A request to the issuer's www host, sent to the same path and query
 * on the issuer, before this Worker reads anything of it. Production
 * routes all of www.vizmode.ai here (wrangler.jsonc), so the redirect
 * is deployed and tested with the rest, and needs no rule set by hand
 * in the dashboard. Permanent, and 308 for any method but GET and
 * HEAD, so a form posted to www is posted again to the apex.
 */
function toApex(env: Env, request: Request, url: URL): Response | undefined {
  let issuer: URL;
  try {
    issuer = new URL(env.VIZMODE_ISSUER);
  } catch {
    return undefined;
  }
  if (url.host !== `www.${issuer.host}`) {
    return undefined;
  }
  const read = request.method === "GET" || request.method === "HEAD";
  return new Response(null, {
    status: read ? 301 : 308,
    headers: { location: `${issuer.origin}${url.pathname}${url.search}` },
  });
}

export class AuthService extends WorkerEntrypoint<Env> {
  override async fetch(request: Request): Promise<Response> {
    guardNetwork(this.env);
    const url = new URL(request.url);
    const p = url.pathname;
    const apex = toApex(this.env, request, url);
    if (apex !== undefined) {
      return apex;
    }
    try {
      if (p === "/authorize") {
        // Limited as sign-in is: each request with a new client id can
        // send this Worker to fetch a metadata document.
        await limited(this.env.SIGNIN_LIMIT, request);
        return await handleAuthorize(request, this.env);
      }
      if (p === "/signin" || p.startsWith("/signin/") || p === "/signout") {
        return await handleSignin(request, this.env);
      }
      if (p.startsWith("/standin/")) {
        return await handleStandin(request, this.env);
      }
      if (p === "/") {
        return await this.#home(request);
      }
      // The library's own: metadata, token, revocation, registration,
      // each behind a limit on how often one address may call it.
      if (p === "/oauth/token") {
        const refused = await limitedOAuth(this.env.TOKEN_LIMIT, request);
        if (refused !== undefined) {
          return refused;
        }
      }
      if (p === "/oauth/register") {
        const refused = await limitedOAuth(this.env.REGISTER_LIMIT, request);
        if (refused !== undefined) {
          return refused;
        }
      }
      return await authorizationServer(this.env).fetch(
        request,
        this.env,
        this.ctx,
      );
    } catch (error) {
      return toHttpErrorResponse(error);
    }
  }

  /** Who is signed in here, and a way out. */
  async #home(request: Request): Promise<Response> {
    const me = await signedIn(this.env, request);
    return page(
      "VizMode",
      me === undefined
        ? "<p>You are not signed in. Connect VizMode from Claude to sign in.</p>"
        : `<p>Signed in as ${escapeHtml(me.person.email)}.</p>
<form method="post" action="/signout"><button>Sign out</button></form>`,
    );
  }
}

export type { GrantProps };

/** What a signed-in viewer is, as vizmode-mcp learns it. */
export interface Viewer {
  readonly personId: string;
  readonly email: string;
}

/** A viewer's session as issued: its cookie's value, and when it ends. */
export interface ViewerSession {
  readonly token: string;
  readonly personId: string;
  readonly expiresAt: number;
}

/**
 * The calls vizmode-mcp makes, over a service binding to this named
 * entrypoint; nothing on the network reaches them. The binding names
 * its caller in `props`, which only a Worker's own configuration can
 * set, and every call checks it.
 */
export class AuthRpc extends WorkerEntrypoint<Env, { caller?: string }> {
  #caller(): void {
    if (this.ctx.props.caller !== "vizmode-mcp") {
      throw new HttpError(403, "not a caller of vizmode-auth");
    }
  }

  /**
   * workers-oauth-provider's check, for the one resource it serves. A
   * token bound to any other, such as the `/mcp` resource of before the
   * endpoint moved, is no token here.
   */
  async validateToken(resource: string, token: string) {
    this.#caller();
    const canonical = canonicalResource(this.env, resource);
    if (canonical === null) {
      return null;
    }
    return authorizationServer(this.env).validateToken<GrantProps>(
      canonical,
      token,
      this.env,
    );
  }

  /** The person a viewer's cookie on vizmode-mcp's origin belongs to. */
  async viewer(token: string): Promise<Viewer | null> {
    this.#caller();
    const personId = personOf(token);
    if (personId === undefined) {
      return null;
    }
    const found = await person(this.env, { personId }).recognize(
      token,
      this.env.VIZMODE_MCP_ORIGIN,
    );
    return found === null
      ? null
      : { personId: found.personId, email: found.email };
  }

  /**
   * A session on vizmode-mcp's origin, for the browser that holds the
   * verifier of the code's challenge; null for anything else.
   */
  async redeem(code: string, verifier: string): Promise<ViewerSession | null> {
    this.#caller();
    const personId = personOf(code);
    if (personId === undefined) {
      return null;
    }
    return person(this.env, { personId }).redeem(
      code,
      verifier,
      this.env.VIZMODE_MCP_ORIGIN,
    );
  }

  async endViewer(token: string): Promise<void> {
    this.#caller();
    const personId = personOf(token);
    if (personId !== undefined) {
      await person(this.env, { personId }).endSession(token);
    }
  }

  /** Where a viewer's browser goes to sign in: this issuer's /signin. */
  issuer(): string {
    this.#caller();
    return this.env.VIZMODE_ISSUER;
  }
}
