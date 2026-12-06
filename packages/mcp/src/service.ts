/**
 * The Worker: the MCP endpoint, a protected resource of vizmode-auth's,
 * and the viewer's page and API, for whoever signed in. Everything
 * stateful is a Durable Object's; this decides which, and whose.
 *
 *   POST /                            MCP, with a bearer token for this origin
 *   GET  /.well-known/oauth-protected-resource   RFC 9728 metadata
 *   GET  /                            a browser: the person's latest explainer
 *   *    /mcp                         308 to /, where MCP was until it moved
 *   GET  /s/:id                       a viewer page, if the explainer is theirs
 *   GET  /api/sessions/:id            what a viewer loads first
 *   GET  /api/sessions/:id/live       a viewer's WebSocket, into its story
 *   GET  /api/sessions/:id/assets/:k  narration audio and pictures it holds, from R2
 *   GET  /api/sessions/:id/export.html  the story as one page, a download
 *   GET  /api/sessions/:id/export.mp4   501: video waits for the Container
 *   GET  /api/sessions/:id/poster.png   the story's poster
 *   GET  /api/explainers              the signed-in person's explainers
 *   GET  /auth/callback               a viewer's sign-in, back from vizmode-auth
 *   POST /auth/signout                a viewer's sign-out
 *   GET  /viewer/*, /fonts/*          static assets (dist/public)
 */

import { getUiCapability } from "@modelcontextprotocol/ext-apps/server";
import type {
  OAuthResourceContext,
  OAuthResourceTokenValidation,
} from "@cloudflare/workers-oauth-provider";
import {
  OAuthResourceServer,
  insufficientScope,
} from "@cloudflare/workers-oauth-provider";
import { WorkerEntrypoint } from "cloudflare:workers";
import type { GrantProps } from "@vizmode/auth/service";
import { clientViews } from "@vizmode/core/hosted";
import type { Env } from "./cloudflare.ts";
import { VIDEO_UNAVAILABLE } from "./export/export-ops.ts";
import * as ExportR2 from "./export/export-r2.ts";
import * as MediaR2 from "./media/media-r2.ts";
import * as PosterR2 from "./poster/poster-r2.ts";
import {
  CALLER_HEADER,
  ORIGIN_HEADER,
  VIEWS_HEADER,
  story,
} from "./story/story-client.ts";
import * as StoryClient from "./story/story-client.ts";
import type * as Studio from "./studio/studio.ts";
import { studio } from "./studio/studio-client.ts";
import { HttpError, json, toHttpErrorResponse } from "./util/http.ts";
import { guardNetwork } from "./util/net.ts";
import * as ViewerSignin from "./viewer/viewer-signin.ts";

/** The one scope VizMode's tools need (vizmode-auth's oauth.ts). */
const SCOPE = "explainers";

/** The conversation of a client that names none, for what is not a tool call. */
const DEFAULT_CONVERSATION = "default";

const SESSION_HEADER = "mcp-session-id";

let resource:
  | { key: string; server: OAuthResourceServer<Env, GrantProps> }
  | undefined;

/**
 * The origin as a protected resource, MCP being served at its root:
 * its RFC 9728 metadata, at the well-known path with no suffix since
 * the resource has no path, the 401 that points a client at it, and
 * every token checked by vizmode-auth for this resource, and no other,
 * before the handler sees the request. The resource is written as the
 * origin, without a trailing slash, as vizmode-auth binds tokens to it.
 */
function resourceServer(env: Env): OAuthResourceServer<Env, GrantProps> {
  const key = `${env.VIZMODE_ORIGIN} ${env.VIZMODE_ISSUER}`;
  if (resource?.key !== key) {
    resource = {
      key,
      server: new OAuthResourceServer<Env, GrantProps>({
        resourceMetadata: {
          resource: env.VIZMODE_ORIGIN,
          authorization_servers: [env.VIZMODE_ISSUER],
          bearer_methods_supported: ["header"],
          resource_name: "VizMode",
        },
        requiredScopes: [SCOPE],
        validateToken: (e) => async (resourceId, token) => {
          const checked: unknown = await e.AUTH.validateToken(
            resourceId,
            token,
          );
          return checked as OAuthResourceTokenValidation<GrantProps> | null;
        },
        handler: { fetch: mcp },
      }),
    };
  }
  return resource.server;
}

export class VizModeService extends WorkerEntrypoint<Env> {
  override async fetch(request: Request): Promise<Response> {
    guardNetwork(this.env);
    const url = new URL(request.url);
    const p = url.pathname;
    try {
      if (p === "/mcp") {
        return moved(url);
      }
      if (
        (p === "/" && speaksMcp(request)) ||
        p.startsWith("/.well-known/oauth-protected-resource")
      ) {
        // A browser's request carries its page's origin; refuse any but
        // this one's, so no web page can drive MCP with a token it came
        // by (and DNS rebinding finds nothing to rebind).
        const origin = request.headers.get("origin");
        if (origin !== null && origin !== this.env.VIZMODE_ORIGIN) {
          return new Response("Forbidden origin.", { status: 403 });
        }
        return await resourceServer(this.env).fetch(
          request,
          this.env,
          this.ctx,
        );
      }
      if (p === "/auth/callback") {
        await limited(this.env.SIGNIN_LIMIT, addressOf(request));
        return await ViewerSignin.callback(this.env, request);
      }
      if (p === "/auth/signout" && request.method === "POST") {
        return await ViewerSignin.signOut(this.env, request);
      }
      return await this.#viewer(request, url);
    } catch (error) {
      if (!(error instanceof HttpError)) {
        console.error(error);
      }
      return toHttpErrorResponse(error);
    }
  }

  /**
   * The viewer's page, API and live socket, each for the signed-in
   * person's own explainers alone. A page asked for by a browser not
   * signed in here goes to sign in; its API answers 401. Another
   * person's explainer is not found, as one that does not exist is
   * not, so a name says nothing of whose it is.
   */
  async #viewer(request: Request, url: URL): Promise<Response> {
    const p = url.pathname;
    const page = p === "/" || /^\/s\/[\w-]+\/?$/.test(p);
    const api =
      /^\/api\/sessions\/([\w-]+)(?:\/(live|assets\/(.+)|export\.html|export\.mp4|poster\.png))?$/.exec(
        p,
      );
    const list = p === "/api/explainers";
    if (!page && api === null && !list) {
      // The viewer's code and fonts, the same for everyone.
      return this.env.ASSETS.fetch(request);
    }
    const viewer = await ViewerSignin.viewerOf(this.env, request);
    if (viewer === undefined) {
      if (page && request.method === "GET") {
        return ViewerSignin.signIn(this.env, `${p}${url.search}`);
      }
      throw new HttpError(401, "sign in to see this explainer");
    }
    const s = studio(this.env, viewer);
    await s.ensure(viewer);
    if (p === "/") {
      // The latest with something to show: a conversation that has only
      // connected has an explainer that is still empty.
      const latest = (await s.explainers()).find((e) => e.beats > 0);
      if (latest === undefined) {
        throw new HttpError(404, "no explainers yet: commit a beat first");
      }
      return Response.redirect(
        new URL(`/s/${latest.storyId}`, url).toString(),
        302,
      );
    }
    if (list) {
      return json(await explainerList(s));
    }
    const storyId = page ? /^\/s\/([\w-]+)/.exec(p)![1]! : api![1]!;
    if (!(await s.has(storyId))) {
      throw new HttpError(404, "no such explainer");
    }
    if (page) {
      const html = await this.env.ASSETS.fetch(
        new URL("/viewer/index.html", url).toString(),
      );
      return new Response(html.body, {
        status: html.status,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-cache",
        },
      });
    }
    const [, , part, key] = api!;
    if (part === undefined) {
      return json(await StoryClient.viewerState(this.env, { storyId }, viewer));
    }
    if (part === "live") {
      // A cross-site page may open a WebSocket here, and its browser
      // would send the cookie: only this origin's own pages may.
      if (request.headers.get("origin") !== this.env.VIZMODE_ORIGIN) {
        throw new HttpError(403, "a viewer's socket opens from its own page");
      }
      const inner = new Request(new URL("/live", url), request);
      inner.headers.set(CALLER_HEADER, viewer.studioId);
      return story(this.env, { storyId }).fetch(inner);
    }
    const ref = { storyId };
    if (key !== undefined) {
      // The explainer is the person's; the key must be the explainer's
      // too, since R2 is keyed by content across everyone's (#77).
      if (!(await StoryClient.holdsAsset(this.env, ref, viewer, key))) {
        throw new HttpError(404, "no such asset");
      }
      return MediaR2.serveAsset(this.env.media, key);
    }
    if (part === "export.html") {
      const exported = await StoryClient.exportPage(this.env, ref, viewer);
      if (exported === null) {
        throw new HttpError(404, "nothing to export yet: commit a beat first");
      }
      return ExportR2.servePage(this.env.media, ref);
    }
    if (part === "poster.png") {
      if ((await StoryClient.poster(this.env, ref, viewer)) === null) {
        throw new HttpError(404, "no poster yet: commit a beat first");
      }
      return PosterR2.servePoster(
        this.env.media,
        ref,
        request.headers.get("if-none-match"),
      );
    }
    throw new HttpError(501, VIDEO_UNAVAILABLE);
  }
}

/**
 * The person's explainers, newest first, each with its poster's address
 * once it has a beat to show. An explainer still empty is listed too,
 * since a conversation may be about to fill it.
 */
async function explainerList(
  s: ReturnType<typeof studio>,
): Promise<Record<string, unknown>[]> {
  const explainers: unknown = await s.explainers();
  return (explainers as Studio.ExplainerVal[]).map((e) => ({
    id: e.storyId,
    title: e.title,
    beats: e.beats,
    created: new Date(e.createdAt).toISOString(),
    updated: new Date(e.updatedAt).toISOString(),
    page: `/s/${e.storyId}`,
    poster: e.beats > 0 ? `/api/sessions/${e.storyId}/poster.png` : null,
  }));
}

/**
 * Whether a request to `/` is MCP's rather than a browser's. The root
 * is both MCP's endpoint and the viewer's front door, and a browser
 * asks for it only by GET (or HEAD), with no header MCP sends. So
 * anything else is MCP's: every POST, the methods a client may use
 * there (DELETE, an OPTIONS preflight) and those it may not, which the
 * handler refuses as it always has; and a GET that names MCP, by
 * accepting the event stream that a client's GET opens (Streamable
 * HTTP requires it in the Accept header), by carrying a bearer token
 * (the viewer signs in by cookie), or by carrying MCP's own session or
 * protocol header.
 */
function speaksMcp(request: Request): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return true;
  }
  const h = request.headers;
  return (
    h.has("authorization") ||
    h.has(SESSION_HEADER) ||
    h.has("mcp-protocol-version") ||
    /\btext\/event-stream\b/i.test(h.get("accept") ?? "")
  );
}

/**
 * Where MCP was until it moved to the root: a permanent redirect there,
 * for a while, since a client may have been added with the old URL.
 * 308 keeps the method and body, and a client follows it within the
 * origin with its token: the MCP SDK does by its default redirect
 * policy, and Claude Code 2.1.337 does on every request, GET, POST and
 * all, without remembering it. The token it holds is for the old
 * resource, so the root answers 401 and the client signs in again, for
 * the new one. The body says what changed, for anyone who reads the
 * response rather than following it.
 */
function moved(url: URL): Response {
  const to = new URL(`/${url.search}`, url).toString();
  return new Response(
    `VizMode's MCP endpoint moved to ${url.origin}, with no /mcp; connect to it there.\n`,
    {
      status: 308,
      headers: { location: to, "content-type": "text/plain; charset=utf-8" },
    },
  );
}

/**
 * An MCP request with a valid token: passed to the explainer it is
 * for. Which one that is, in order:
 *
 * - The explainer a tool call names in its `session` argument, if it
 *   is the person's. Every tool takes one here (mcp-ops.ts), and every
 *   readout begins with the name, so a conversation that has made one
 *   call keeps its explainer whatever else is running. This is how the
 *   2026 protocol carries state across calls: a handle the server
 *   minted, passed back as an argument. Neither the token (one grant
 *   serves every conversation of a client, and a CIMD client's id is
 *   the same for everyone) nor the protocol (no sessions) can tell two
 *   conversations apart, and Claude Code sends no conversation id.
 * - A 2025-protocol client's MCP session: the conversation it began
 *   when it initialized, which keeps its explainer, and follows the
 *   names its calls give.
 * - A tool call from a 2026-protocol client that names none: a new
 *   explainer. It is a conversation's first call, or one that forgot
 *   the name; sending it to the person's latest would join two
 *   conversations started together on one explainer.
 * - Anything else (discovery, lists, the view's page): the person's
 *   default conversation, since these read nothing of an explainer.
 */
async function mcp(
  request: Request,
  env: Env,
  ctx: OAuthResourceContext<GrantProps>,
): Promise<Response> {
  if (!ctx.auth.scope.includes(SCOPE)) {
    return insufficientScope(ctx.auth, [SCOPE]);
  }
  if (new URL(request.url).pathname !== "/") {
    return new Response("Not found.", { status: 404 });
  }
  if (request.method !== "POST") {
    // No stream is ever held open, so the object can sleep.
    return new Response("Method not allowed.", {
      status: 405,
      headers: { allow: "POST" },
    });
  }
  const ref: Studio.Ref = { studioId: ctx.props.personId };
  const message = await firstMessage(request);
  const { success } = await env.MCP_LIMIT.limit({ key: ref.studioId });
  if (!success) {
    return rpcError(message, -32000, "too many requests; wait a minute");
  }
  if (message?.method === "subscriptions/listen") {
    // Nothing is announced (the server says its lists never change),
    // and a stream held open would keep its story awake.
    return rpcError(message, -32601, "subscriptions are not offered");
  }
  const s = studio(env, ref);
  await s.ensure(ref);
  const given = request.headers.get(SESSION_HEADER);
  const initializing = message?.method === "initialize";
  // The client says what it renders when it initializes (2025), or on
  // every request (2026); a request that does not say leaves it.
  const said = viewsSaid(message);
  const views = said === undefined ? {} : { views: said };
  const named = namedExplainer(message);
  let conversationId: string | undefined;
  let storyId: string;
  let rendersViews = said ?? false;
  if (named !== undefined) {
    if (!(await s.has(named))) {
      return toolError(
        message,
        `no explainer of yours is named ${named}; leave "session" out to start a new one, or pass the name from a readout of this conversation's`,
      );
    }
    storyId = named;
    if (given !== null) {
      await s.switchTo({ conversationId: given, storyId, ...views });
      rendersViews =
        said ??
        (await s.conversation({ conversationId: given, ...views })).views;
    }
  } else if (given !== null || initializing) {
    conversationId = given ?? crypto.randomUUID();
    const c = await s.conversation({ conversationId, ...views });
    storyId = c.storyId;
    rendersViews = c.views;
  } else if (message?.method === "tools/call") {
    storyId = await s.start();
  } else {
    const c = await s.conversation({
      conversationId: DEFAULT_CONVERSATION,
      ...views,
    });
    storyId = c.storyId;
    rendersViews = said ?? c.views;
  }
  console.log(
    `vizmode mcp ${message?.method ?? "?"} ${named === undefined ? "" : `named ${named} `}studio ${ref.studioId} story ${storyId}`,
  );
  // The story's own route for MCP, inside the object; not a public path.
  const inner = new Request(new URL("/mcp", request.url), request);
  inner.headers.delete("authorization");
  inner.headers.set(CALLER_HEADER, ref.studioId);
  inner.headers.set(ORIGIN_HEADER, env.VIZMODE_ORIGIN);
  inner.headers.set(VIEWS_HEADER, rendersViews ? "1" : "0");
  const answer = await story(env, { storyId }).fetch(inner);
  if (!initializing || conversationId === undefined || !answer.ok) {
    return answer;
  }
  // The SDK's stateless serving gives no session id, so this Worker
  // gives its own, the conversation's.
  const out = new Response(answer.body, answer);
  out.headers.set(SESSION_HEADER, conversationId);
  return out;
}

/** A JSON-RPC message as far as routing reads it. */
interface RpcMessage {
  readonly id?: string | number;
  readonly method?: string;
  readonly params?: unknown;
}

/** The request's message, or the first of a batch; read from a copy. */
async function firstMessage(request: Request): Promise<RpcMessage | undefined> {
  try {
    const body = await request.clone().json<unknown>();
    const first: unknown = Array.isArray(body) ? body[0] : body;
    return typeof first === "object" && first !== null ? first : undefined;
  } catch {
    // Not JSON: the SDK answers it as it answers any malformed request.
    return undefined;
  }
}

/** The explainer a tool call names, if it names one. */
function namedExplainer(message: RpcMessage | undefined): string | undefined {
  if (message?.method !== "tools/call") {
    return undefined;
  }
  const args = (message.params as { arguments?: { session?: unknown } })
    ?.arguments;
  return typeof args?.session === "string" && args.session !== ""
    ? args.session
    : undefined;
}

function rpcError(
  message: RpcMessage | undefined,
  code: number,
  text: string,
): Response {
  return json({
    jsonrpc: "2.0",
    id: message?.id ?? null,
    error: { code, message: text },
  });
}

/** A tool's answer that it could not run, as the tool itself would give. */
function toolError(message: RpcMessage | undefined, text: string): Response {
  return json({
    jsonrpc: "2.0",
    id: message?.id ?? null,
    result: {
      resultType: "complete",
      isError: true,
      content: [{ type: "text", text }],
    },
  });
}

/** Whether the client shows scenes, if this message says. */
function viewsSaid(message: RpcMessage | undefined): boolean | undefined {
  const params = message?.params as
    | {
        capabilities?: Record<string, unknown>;
        clientInfo?: { name?: string };
        _meta?: Record<string, unknown>;
      }
    | undefined;
  if (message?.method === "initialize") {
    return clientViews(
      params?.clientInfo,
      getUiCapability(params?.capabilities ?? {}) !== undefined,
    );
  }
  const meta = params?._meta;
  const caps = meta?.["io.modelcontextprotocol/clientCapabilities"];
  const info = meta?.["io.modelcontextprotocol/clientInfo"];
  if (caps === undefined && info === undefined) {
    return undefined;
  }
  return clientViews(
    info as { name?: string } | undefined,
    getUiCapability(caps ?? {}) !== undefined,
  );
}

function addressOf(request: Request): string {
  return request.headers.get("cf-connecting-ip") ?? "unknown";
}

async function limited(limiter: RateLimit, key: string): Promise<void> {
  const { success } = await limiter.limit({ key });
  if (!success) {
    throw new HttpError(429, "too many sign-ins; wait a minute");
  }
}
