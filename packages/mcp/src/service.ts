/**
 * The Worker: the MCP endpoint, a protected resource of vizmode-auth's.
 * Everything stateful is a Durable Object's; this decides which, and
 * whose. People see their stories on the web app at VIZMODE_APP_ORIGIN
 * (vizmode.ai), which serves the viewer through ViewerRpc
 * (viewer/viewer-rpc.ts); this host serves no page of its own.
 *
 *   POST /                            MCP, with a bearer token for this origin
 *   POST /sandbox                     the sandbox: MCP that calls no third
 *                                     party and voices nothing, with a bearer
 *                                     token for that resource (SANDBOX_PATH)
 *   GET  /.well-known/oauth-protected-resource   RFC 9728 metadata
 *   GET  /.well-known/oauth-protected-resource/sandbox   and the sandbox's
 *   GET  /, /sandbox                  a browser: 302 to the app's /mcp page
 *   *    /mcp                         308 to /, where MCP was until it moved
 *   *    /s/*, /api/*, /auth/*        308 to the same path on the app, where
 *                                     the viewer moved
 *   GET  /viewer/*, /fonts/*          static assets (dist/public), which the
 *                                     stories also read through ASSETS
 *   *    /review/*                    the gallery's review, for the
 *                                     maintainer's token alone (review-api.ts)
 *
 * In local development, until the web app serves the viewer, the app's
 * origin is this Worker's own, and it serves the viewer itself, as it
 * did before the viewer moved: a browser's `/` goes to the signed-in
 * person's latest explainer, and these answer for whoever signed in
 * here through vizmode-auth:
 *
 *   GET  /s/:id                       a viewer page, if the explainer is theirs
 *   GET  /api/explainers, /api/sessions/:id/...   the viewer API (viewer-api.ts)
 *   GET  /auth/callback               a viewer's sign-in, back from vizmode-auth
 *   POST /auth/signout                a viewer's sign-out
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
import type { Carried } from "@vizmode/core/hosted";
import type { GrantProps } from "@vizmode/auth/service";
import {
  MAX_ARGUMENTS,
  MAX_IMAGE_BYTES,
  PICTURE_TOOL,
  appsSdkHost,
  clientViews,
} from "@vizmode/core/hosted";
import type { Env } from "./cloudflare.ts";
import * as ForkOps from "./fork/fork-ops.ts";
import {
  EXPLAINER_FREE_TOOLS,
  MAX_BODY,
  MAX_PICTURE_BODY,
  NAME_THE_SHOWN,
  NEW_STORY_TOOL,
  VIEWED_WORK_TOOLS,
} from "./mcp/mcp-ops.ts";
import * as OpenOps from "./mcp/open-ops.ts";
import {
  CALLER_HEADER,
  CARRIED_HEADER,
  CLIENT_HEADER,
  NEW_HEADER,
  OPENED_HEADER,
  ORIGIN_HEADER,
  SANDBOX_HEADER,
  VIEWS_HEADER,
  carriedHeader,
  story,
} from "./story/story-client.ts";
import { dailyAudit } from "./audit/audit-daily.ts";
import * as Review from "./review/review-api.ts";
import type * as Studio from "./studio/studio.ts";
import { studio } from "./studio/studio-client.ts";
import { DEFAULT_CONVERSATION } from "./studio/studio-ops.ts";
import { HttpError, json, toHttpErrorResponse } from "./util/http.ts";
import { guardNetwork } from "./util/net.ts";
import { asRequest, guardSandbox } from "./sandbox/sandbox.ts";
import * as ViewerApi from "./viewer/viewer-api.ts";
import * as ViewerSignin from "./viewer/viewer-signin.ts";

/** The one scope VizMode's tools need (vizmode-auth's oauth.ts). */
const SCOPE = "explainers";

const SESSION_HEADER = "mcp-session-id";

/**
 * The sandbox's path: MCP as the root serves it, calling no third party
 * and asking for no speech (sandbox.ts), for the Connectors Directory,
 * whose policy lists no server that makes audio (notebooks/hosting.md,
 * 2026-12-11, "The sandbox"). It is a protected resource of its own,
 * `${VIZMODE_ORIGIN}/sandbox`, as vizmode-auth's oauth-resource.ts
 * names it: a token for one endpoint is refused at the other.
 */
export const SANDBOX_PATH = "/sandbox";

/** The two endpoints, each a protected resource: the root, and SANDBOX_PATH. */
type Endpoint = "full" | "sandbox";

const resources = new Map<
  Endpoint,
  { key: string; server: OAuthResourceServer<Env, GrantProps> }
>();

/**
 * An endpoint as a protected resource: its RFC 9728 metadata, at the
 * well-known path with the resource's path as its suffix (none for the
 * root, `/sandbox` for the sandbox), the 401 that points a
 * client at it, and every token checked by vizmode-auth for this
 * resource, and no other, before the handler sees the request. The
 * root's resource is written as the origin, without a trailing slash,
 * as vizmode-auth binds tokens to it.
 */
function resourceServer(
  env: Env,
  endpoint: Endpoint,
): OAuthResourceServer<Env, GrantProps> {
  const key = `${env.VIZMODE_ORIGIN} ${env.VIZMODE_ISSUER}`;
  const had = resources.get(endpoint);
  if (had?.key === key) {
    return had.server;
  }
  const sandbox = endpoint === "sandbox";
  const server = new OAuthResourceServer<Env, GrantProps>({
    resourceMetadata: {
      resource: sandbox
        ? `${env.VIZMODE_ORIGIN}${SANDBOX_PATH}`
        : env.VIZMODE_ORIGIN,
      authorization_servers: [env.VIZMODE_ISSUER],
      bearer_methods_supported: ["header"],
      resource_name: "VizMode",
    },
    requiredScopes: [SCOPE],
    validateToken: (e) => async (resourceId, token) => {
      const checked: unknown = await e.AUTH.validateToken(resourceId, token);
      return checked as OAuthResourceTokenValidation<GrantProps> | null;
    },
    handler: {
      // A sandbox request, and all it sets off here and in its story,
      // runs in the sandbox's mark (sandbox.ts).
      fetch: (request, e, ctx) =>
        asRequest(sandbox, () => mcp(request, e, ctx, sandbox)),
    },
  });
  resources.set(endpoint, { key, server });
  return server;
}

/**
 * Which endpoint a request to this path is for, as MCP or its metadata,
 * or null for a path of neither.
 */
function endpointOf(p: string): Endpoint | null {
  if (p === "/" || p === WELL_KNOWN) {
    return "full";
  }
  if (p === SANDBOX_PATH || p === `${WELL_KNOWN}${SANDBOX_PATH}`) {
    return "sandbox";
  }
  return p.startsWith(WELL_KNOWN) ? "full" : null;
}

/** RFC 9728's well-known path, before a resource's own. */
const WELL_KNOWN = "/.well-known/oauth-protected-resource";

export class VizModeService extends WorkerEntrypoint<Env> {
  /**
   * The schedule (`triggers.crons` in wrangler.jsonc): the billing
   * audit's daily run (audit/audit-daily.ts), which anchors the ledger's
   * log and reconciles a day with Stripe and ElevenLabs, recording what
   * disagrees and acting on nothing.
   */
  override async scheduled(controller: ScheduledController): Promise<void> {
    guardNetwork(this.env);
    const runs = await dailyAudit(this.env, controller.scheduledTime);
    for (const r of runs) {
      console.log(`vizmode-mcp: audit ${r.part} ${r.day}: ${r.state}`);
    }
  }

  override async fetch(request: Request): Promise<Response> {
    guardNetwork(this.env);
    guardSandbox(this.env);
    const url = new URL(request.url);
    const p = url.pathname;
    try {
      if (p === "/mcp") {
        return moved(url);
      }
      if (p.startsWith(Review.REVIEW_PREFIX)) {
        return await Review.serve(this.env, request);
      }
      const endpoint = endpointOf(p);
      if (
        endpoint !== null &&
        (p.startsWith(WELL_KNOWN) || speaksMcp(request))
      ) {
        // A browser's request carries its page's origin; refuse any but
        // this one's, so no web page can drive MCP with a token it came
        // by (and DNS rebinding finds nothing to rebind).
        const origin = request.headers.get("origin");
        if (origin !== null && origin !== this.env.VIZMODE_ORIGIN) {
          return new Response("Forbidden origin.", { status: 403 });
        }
        return await resourceServer(this.env, endpoint).fetch(
          request,
          this.env,
          this.ctx,
        );
      }
      if (!servesViewer(this.env)) {
        return await toApp(this.env, request, url);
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
   * The viewer's pages and API, served here only while this Worker is
   * the app (local development): each for the signed-in person's own
   * explainers alone. A page asked for by a browser not signed in here
   * goes to sign in; the API answers 401.
   */
  async #viewer(request: Request, url: URL): Promise<Response> {
    const p = url.pathname;
    const page = p === "/" || /^\/s\/[\w-]+\/?$/.test(p);
    if (!page && !ViewerApi.isApiPath(p)) {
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
    if (!page) {
      return ViewerApi.serve(
        this.env,
        viewer,
        request,
        this.env.VIZMODE_APP_ORIGIN,
      );
    }
    if (p === "/") {
      const latest = await ViewerApi.latest(this.env, viewer);
      if (latest === undefined) {
        throw new HttpError(404, "no explainers yet: commit a beat first");
      }
      return Response.redirect(new URL(`/s/${latest}`, url).toString(), 302);
    }
    if (
      !(await ViewerApi.has(this.env, viewer, /^\/s\/([\w-]+)/.exec(p)![1]!))
    ) {
      throw new HttpError(404, "no such explainer");
    }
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
}

/**
 * Whether this Worker is also the app, serving the viewer itself: in
 * local development, until the web app serves it, the app's origin is
 * this Worker's own. In production the app is vizmode.ai.
 */
function servesViewer(env: Env): boolean {
  return env.VIZMODE_APP_ORIGIN === env.VIZMODE_ORIGIN;
}

/**
 * Everything on this host that is not MCP's, once the viewer lives on
 * the app. A browser that came to the endpoint's address goes to the
 * app's page about adding VizMode to an AI app, a page rather than a
 * moved resource, hence 302. The viewer's old paths, its pages, API and
 * sign-in, go to the same path and query on the app, permanently, so
 * no link shared before the move breaks. The rest are static assets.
 */
function toApp(
  env: Env,
  request: Request,
  url: URL,
): Response | Promise<Response> {
  const p = url.pathname;
  if (p === "/" || p === SANDBOX_PATH) {
    return Response.redirect(
      new URL("/mcp", env.VIZMODE_APP_ORIGIN).toString(),
      302,
    );
  }
  if (/^\/(?:s|api|auth)(?:\/|$)/.test(p)) {
    return new Response(null, {
      status: 308,
      headers: {
        location: new URL(
          `${p}${url.search}`,
          env.VIZMODE_APP_ORIGIN,
        ).toString(),
      },
    });
  }
  return env.ASSETS.fetch(request);
}

/**
 * Whether a request to `/` is MCP's rather than a browser's. The root
 * is MCP's endpoint, and the address a person may type into a browser
 * by mistake instead of adding it to an AI app, and a browser
 * asks for it only by GET (or HEAD), with no header MCP sends. So
 * anything else is MCP's: every POST, the methods a client may use
 * there (DELETE, an OPTIONS preflight) and those it may not, which the
 * handler refuses as it always has; and a GET that names MCP, by
 * accepting the event stream that a client's GET opens (Streamable
 * HTTP requires it in the Accept header), by carrying a bearer token
 * (a browser sends none of its own), or by carrying MCP's own session or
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
 * - For scene_new, a new explainer, made here before the call reaches
 *   it, and copied from the shared or published story the call names
 *   in `from`, if it names one (fork/fork-ops.ts), with what `library`
 *   names carried from the explainer the call leaves: the one its
 *   `session` names, or else its conversation's. A 2025-protocol
 *   conversation is switched to it.
 * - For scene_open, the person's story its `session` names, by name,
 *   by any link to it, or by words from its title (mcp/open-ops.ts),
 *   from whichever conversation; nothing else's, and words naming
 *   several or none are answered here, routed nowhere. A 2025-protocol
 *   conversation is switched to it.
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
 *   names its calls give. It is given one with its first tool call that
 *   works on one; until then, what it asks is served as anything else
 *   is, below, since a client begins one as it connects, and most never
 *   call a tool (studio-ops.ts's conversation).
 * - A tool call from a 2026-protocol client that names none: a new
 *   explainer. It is a conversation's first call, or one that forgot
 *   the name; sending it to the person's latest would join two
 *   conversations started together on one explainer. For a client that
 *   shows views, only scene_show (or scene_new) starts one: a beat,
 *   check or picture naming none is refused, makes nothing, and is told
 *   to name the explainer scene_show's view plays, since one it started
 *   would play in no view.
 * - Anything else (discovery, lists, the view's page, and the guides,
 *   EXPLAINER_FREE_TOOLS): the person's default conversation's
 *   explainer, since these read nothing of one.
 *
 * A tool call naming a story the person deleted, or made in a
 * conversation whose story they deleted, is told so (deletedStory),
 * and goes nowhere; the conversation keeps the name until scene_new or
 * scene_open moves it on.
 *
 * At the sandbox (`sandbox`), the story is told so, and runs the
 * request asking for no speech and fetching nothing outside the service
 * (sandbox.ts); everything else is as at the root.
 */
async function mcp(
  request: Request,
  env: Env,
  ctx: OAuthResourceContext<GrantProps>,
  sandbox: boolean,
): Promise<Response> {
  if (!ctx.auth.scope.includes(SCOPE)) {
    return insufficientScope(ctx.auth, [SCOPE]);
  }
  if (new URL(request.url).pathname !== (sandbox ? SANDBOX_PATH : "/")) {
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
  const { message, count, tooLarge, viewReads } = await messagesOf(request);
  if (tooLarge === true) {
    return rpcError(
      undefined,
      -32600,
      `this request is larger than the ${MAX_BODY / 1024} KB a request may be, and a tool call's arguments may be at most ${MAX_ARGUMENTS / 1024} KB; nothing was done: split the work over several beats. A picture's data goes in with ${PICTURE_TOOL} alone, one picture a call, up to ${MAX_IMAGE_BYTES / (1024 * 1024)} MB`,
    );
  }
  if (count > MAX_BATCH) {
    return rpcError(
      message,
      -32600,
      `a batch of ${count} messages; send at most ${MAX_BATCH} at once`,
    );
  }
  // Each message of a batch is a request, and is counted as one: a
  // batch once passed hundreds of tool calls for the price of one. The
  // in-chat views' reads count apart (VIEW_READS), so a conversation
  // full of views opening at once never spends what Claude's own calls,
  // and a view's Share, need.
  const limit = viewReads ? env.VIEW_LIMIT : env.MCP_LIMIT;
  for (let n = 0; n < Math.max(1, count); n++) {
    const { success } = await limit.limit({ key: ref.studioId });
    if (!success) {
      return rpcError(message, -32000, "too many requests; wait a minute");
    }
  }
  if (message?.method === "subscriptions/listen") {
    // Nothing is announced (the server says its lists never change),
    // and a stream held open would keep its story awake.
    return rpcError(message, -32601, "subscriptions are not offered");
  }
  const given = request.headers.get(SESSION_HEADER);
  if (given !== null && !MINTED_SESSION.test(given)) {
    // Only an id this Worker gave out names a conversation; any other
    // would be kept as one, of any length, as often as it was sent.
    // Not found, so the client begins a session again (Streamable
    // HTTP's answer for a session the server does not know).
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        id: message?.id ?? null,
        error: { code: -32001, message: "session not found" },
      }),
      { status: 404, headers: { "content-type": "application/json" } },
    );
  }
  const s = studio(env, ref);
  await s.ensure(ref);
  const initializing = message?.method === "initialize";
  // The client says what it renders when it initializes (2025), or on
  // every request (2026); a request that does not say leaves it.
  const said = viewsSaid(message);
  // Its name likewise, kept with a 2025 conversation for the feedback
  // its explainer files later (feedback-sink.ts).
  let client = clientSaid(message);
  const asked = {
    ...(said === undefined ? {} : { views: said }),
    ...(client === undefined ? {} : { client }),
  };
  const named = namedExplainer(message);
  const fresh = newStory(message);
  let conversationId: string | undefined;
  let storyId: string;
  let rendersViews = said ?? false;
  let carried: Carried | undefined;
  /** Whether this is a scene_open the Worker found its story for. */
  let opened = false;
  if (fresh !== undefined || named !== undefined) {
    if (fresh !== undefined) {
      if ("error" in fresh) {
        return toolError(message, fresh.error);
      }
      let carry: ForkOps.CarryAsk | undefined;
      if (fresh.library !== undefined) {
        // What it carries comes from the explainer it leaves, which must
        // be the person's own.
        if (named !== undefined && !(await s.has(named))) {
          return toolError(
            message,
            `session: no explainer of yours is named ${named}, so "library" has nothing to copy from; pass the name from a readout of this conversation's. Nothing was made.`,
          );
        }
        carry = {
          library: fresh.library,
          source:
            named ??
            (given === null
              ? undefined
              : ((await s.conversationStory(given)) ?? undefined)),
        };
      }
      const made = await ForkOps.startStory(
        env,
        ref,
        fresh.from,
        carry,
        sandbox,
      );
      if ("error" in made) {
        return toolError(message, made.error);
      }
      storyId = made.storyId;
      carried = made.carried;
    } else if (
      named !== undefined &&
      message !== undefined &&
      toolName(message) === OPEN_TOOL
    ) {
      // scene_open names one of the person's stories however the user
      // gave it: by name, link or title words (open-ops.ts).
      const found = await OpenOps.findOwn(env, ref, s, named);
      if ("refusal" in found) {
        return toolError(message, found.refusal);
      }
      if ("deleted" in found) {
        return toolError(message, deletedStory(found.deleted));
      }
      storyId = found.storyId;
      opened = true;
    } else if (named !== undefined && (await s.has(named))) {
      storyId = named;
    } else if (named !== undefined && (await s.deleted(named))) {
      return toolError(message, deletedStory(named));
    } else {
      return toolError(
        message,
        `no explainer of yours is named ${named}; leave "session" out to start a new one, or pass the name from a readout of this conversation's`,
      );
    }
    if (given !== null) {
      await s.switchTo({ conversationId: given, storyId, ...asked });
      if (said === undefined || client === undefined) {
        const c = await s.conversation({ conversationId: given, ...asked });
        rendersViews = said ?? c.views;
        client ??= c.client ?? undefined;
      }
    }
  } else if (given !== null || initializing) {
    conversationId = given ?? crypto.randomUUID();
    const c = await s.conversation({
      conversationId,
      ...asked,
      binds: message?.method === "tools/call" && !explainerFree(message),
    });
    rendersViews = c.views;
    client ??= c.client ?? undefined;
    if (!c.deleted) {
      storyId = c.storyId;
    } else if (message?.method === "tools/call") {
      // The person deleted the story this conversation was working on;
      // it stays on that name, and is told, until scene_new or
      // scene_open moves it.
      return toolError(message, deletedStory(c.storyId));
    } else {
      // Lists and the view's page read nothing of a story.
      storyId = (
        await s.conversation({
          conversationId: DEFAULT_CONVERSATION,
          renew: true,
        })
      ).storyId;
    }
  } else if (message?.method === "tools/call" && !explainerFree(message)) {
    // Where views show, a story is started by scene_show (or scene_new),
    // whose view plays it; work naming none would start another that no
    // view plays, so it is refused, and told to name the shown one.
    const views =
      rendersViews || (client !== undefined && clientViews(undefined, client));
    if (views && VIEWED_WORK_TOOLS.has(toolName(message) ?? "")) {
      return toolError(message, NAME_THE_SHOWN);
    }
    storyId = await s.start();
  } else {
    const c = await s.conversation({
      conversationId: DEFAULT_CONVERSATION,
      renew: true,
      ...asked,
    });
    storyId = c.storyId;
    rendersViews = said ?? c.views;
  }
  // A client known by name to render views always gets them, whatever a
  // conversation stored: a check that once misread claude.ai's capability
  // left its conversations marked "no views" (2026-12-07).
  if (!rendersViews && client !== undefined && clientViews(undefined, client)) {
    rendersViews = true;
  }
  // The client and whether it is shown views: the evidence of what each
  // client advertises, as host-local logs it.
  console.log(
    `vizmode mcp ${message?.method ?? "?"} ${fresh !== undefined ? `new${"from" in fresh && fresh.from !== undefined ? " fork" : ""}${carried === undefined ? "" : " carrying"} ` : named === undefined ? "" : `named ${named} `}studio ${ref.studioId} story ${storyId} client ${client ?? "?"} ${rendersViews ? "views" : "no views"} ${advertised(message)}`,
  );
  // The story's own route for MCP, inside the object; not a public path.
  const inner = new Request(new URL("/mcp", request.url), request);
  inner.headers.delete("authorization");
  inner.headers.set(CALLER_HEADER, ref.studioId);
  // Viewer and export links in its answers point at the app.
  inner.headers.set(ORIGIN_HEADER, env.VIZMODE_APP_ORIGIN);
  inner.headers.set(VIEWS_HEADER, rendersViews ? "1" : "0");
  // Only this Worker says a request came to the sandbox.
  inner.headers.set(SANDBOX_HEADER, sandbox ? "1" : "0");
  // Only this Worker names the client to a story, never the request,
  // and only it says the story is one it made for this scene_new.
  inner.headers.delete(CLIENT_HEADER);
  if (client !== undefined) {
    inner.headers.set(CLIENT_HEADER, client);
  }
  inner.headers.delete(NEW_HEADER);
  inner.headers.delete(CARRIED_HEADER);
  inner.headers.delete(OPENED_HEADER);
  if (fresh !== undefined) {
    inner.headers.set(NEW_HEADER, storyId);
  }
  if (opened) {
    inner.headers.set(OPENED_HEADER, storyId);
  }
  if (carried !== undefined) {
    inner.headers.set(CARRIED_HEADER, carriedHeader(carried));
  }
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

/**
 * The most messages one request may carry. The 2025-03-26 protocol
 * allows a batch, which later ones dropped; a client sends a few at
 * most, and every message of one is routed as the first is.
 */
const MAX_BATCH = 10;

/** A conversation's id as this Worker mints them: crypto.randomUUID(). */
const MINTED_SESSION =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A body as text, or null once it runs past `max` bytes. */
async function capped(
  request: Request,
  max: number,
): Promise<{ readonly text: string; readonly bytes: number } | null> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) {
    await request.body?.cancel();
    return null;
  }
  if (request.body === null) {
    return { text: "", bytes: 0 };
  }
  const reader = (request.body as ReadableStream<Uint8Array>).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.byteLength;
  }
  return { text: new TextDecoder().decode(all), bytes: size };
}

/**
 * The request's message, or the first of a batch, and how many it
 * carries; read from a copy.
 */
async function messagesOf(request: Request): Promise<{
  readonly message: RpcMessage | undefined;
  readonly count: number;
  /**
   * Past MAX_BODY, and not one scene_picture call alone within
   * MAX_PICTURE_BODY: nothing of it was parsed, or nothing done.
   */
  readonly tooLarge?: true;
  /** Every message is a call of a view's read (VIEW_READS). */
  readonly viewReads: boolean;
}> {
  const tooLarge = {
    message: undefined,
    count: 1,
    tooLarge: true,
    viewReads: false,
  } as const;
  const read = await capped(request.clone(), MAX_PICTURE_BODY);
  if (read === null) {
    return tooLarge;
  }
  try {
    const body: unknown = JSON.parse(read.text);
    const all: unknown[] = Array.isArray(body) ? body : [body];
    const first: unknown = all[0];
    if (read.bytes > MAX_BODY && !(all.length === 1 && isPictureCall(first))) {
      return tooLarge;
    }
    return {
      message: typeof first === "object" && first !== null ? first : undefined,
      count: all.length,
      viewReads: all.length > 0 && all.every(isViewRead),
    };
  } catch {
    // Not JSON: the SDK answers it as it answers any malformed request,
    // unless it is past what any request but a picture's may be.
    return read.bytes > MAX_BODY
      ? tooLarge
      : { message: undefined, count: 1, viewReads: false };
  }
}

/** Whether a message calls scene_picture, which alone may be large. */
function isPictureCall(m: unknown): boolean {
  const message = m as RpcMessage | null;
  return (
    message?.method === "tools/call" &&
    (message.params as { name?: unknown } | undefined)?.name === PICTURE_TOOL
  );
}

/**
 * The app-only tools an in-chat view reads with, which count against a
 * person's VIEW_LIMIT rather than MCP_LIMIT: its state, its narration
 * and pictures, its fonts and MathJax, and whether its story is shared.
 * A long conversation's views opening together ask these by the
 * hundred. What changes anything (scene_view_event and _report, and
 * sharing's set, embed and site link) stays on MCP_LIMIT, with
 * Claude's own calls.
 */
export const VIEW_READS: ReadonlySet<string> = new Set([
  "scene_view_state",
  "scene_view_chunk",
  "scene_view_asset",
  "scene_view_sharing",
]);

function isViewRead(m: unknown): boolean {
  const message = m as RpcMessage | null;
  const name = (message?.params as { name?: unknown } | undefined)?.name;
  return (
    message?.method === "tools/call" &&
    typeof name === "string" &&
    VIEW_READS.has(name)
  );
}

/**
 * What a scene_new call asks for, if the message is one: `from`, the
 * link to copy, when it gives one, as text, so that one which is no
 * link is refused before anything is made; and `library`, the names to
 * carry, when it gives any, or why they are no list of names. Its
 * `session`, if any, names the explainer it leaves, so it routes
 * nothing.
 */
function newStory(message: RpcMessage | undefined):
  | {
      readonly from: string | undefined;
      readonly library: readonly string[] | undefined;
    }
  | { readonly error: string }
  | undefined {
  if (message?.method !== "tools/call") {
    return undefined;
  }
  const params = message.params as
    | { name?: unknown; arguments?: { from?: unknown; library?: unknown } }
    | undefined;
  if (params?.name !== NEW_STORY_TOOL) {
    return undefined;
  }
  const from = params.arguments?.from;
  const library = params.arguments?.library;
  if (
    library !== undefined &&
    !(
      Array.isArray(library) &&
      library.length <= 100 &&
      library.every((n) => typeof n === "string" && n !== "")
    )
  ) {
    return {
      error:
        'library: give a list of up to 100 names of components and modules, such as ["Gear", "palette"]. Nothing was made.',
    };
  }
  return {
    from:
      from === undefined || typeof from === "string"
        ? from
        : JSON.stringify(from),
    library:
      library === undefined || library.length === 0
        ? undefined
        : (library as string[]),
  };
}

/** Whether a tool call is to a tool that reads nothing of an explainer. */
function explainerFree(message: RpcMessage): boolean {
  const name = toolName(message);
  return name !== undefined && EXPLAINER_FREE_TOOLS.has(name);
}

/** The tool the Worker finds a story for, by name, link or title words. */
const OPEN_TOOL = "scene_open";

/** The tool a tool call calls. */
function toolName(message: RpcMessage): string | undefined {
  const name = (message.params as { name?: unknown } | undefined)?.name;
  return typeof name === "string" ? name : undefined;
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

/**
 * What a tool call on a story the person deleted is told: what
 * happened, that nothing brings it back, and how to go on.
 */
export function deletedStory(storyId: string): string {
  return `session: the story ${storyId} was deleted by its owner on vizmode.ai, with everything in it; it can't be opened, changed or brought back, so don't retry it. To go on, start a new story with scene_new and use the session name its readout gives. If the user didn't expect this, tell them the story was deleted.`;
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

/**
 * Whether the client shows scenes, if this message says: by the MCP
 * Apps capability it advertises (clientViews), in `initialize` (2025)
 * or in every request's metadata (2026). A 2026 request that names its
 * client but advertises nothing renders nothing.
 */
/**
 * What the client said it renders, word for word and bounded, for the
 * log line: the evidence when a client's views are in question.
 */
function advertised(message: RpcMessage | undefined): string {
  const params = message?.params as
    | { capabilities?: unknown; _meta?: Record<string, unknown> }
    | undefined;
  const caps =
    message?.method === "initialize"
      ? params?.capabilities
      : params?._meta?.["io.modelcontextprotocol/clientCapabilities"];
  // The OpenAI Apps SDK's client fields, as Microsoft 365 Copilot sends
  // them: whether they came, and the user agent's first words.
  const agent = params?._meta?.["openai/userAgent"];
  const sdk = appsSdkHost(params?._meta)
    ? ` apps-sdk ${typeof agent === "string" ? JSON.stringify(agent.slice(0, 80)) : "yes"}`
    : "";
  if (caps === null || typeof caps !== "object") {
    return `caps -${sdk}`;
  }
  const ui = getUiCapability(caps);
  return `caps ${Object.keys(caps).join(",") || "none"} ui ${ui === undefined ? "-" : JSON.stringify(ui).slice(0, 120)}${sdk}`;
}

function viewsSaid(message: RpcMessage | undefined): boolean | undefined {
  const params = message?.params as
    | {
        capabilities?: Record<string, unknown>;
        _meta?: Record<string, unknown>;
      }
    | undefined;
  if (message?.method === "initialize") {
    return (
      appsSdkHost(params?._meta) ||
      clientViews(
        getUiCapability(params?.capabilities ?? {}),
        clientSaid(message),
      )
    );
  }
  const meta = params?._meta;
  // A host of the OpenAI Apps SDK's widgets, as Microsoft 365 Copilot,
  // which says so by the fields it sends rather than a capability.
  if (appsSdkHost(meta)) {
    return true;
  }
  const caps = meta?.["io.modelcontextprotocol/clientCapabilities"];
  const info = meta?.["io.modelcontextprotocol/clientInfo"];
  if (caps === undefined && info === undefined) {
    return undefined;
  }
  return clientViews(getUiCapability(caps ?? {}), clientSaid(message));
}

/**
 * The client's name, if this message says it: in `initialize` (2025),
 * or in every request's metadata (2026). Printable ASCII and short, as
 * it travels on in a header and into feedback.
 */
function clientSaid(message: RpcMessage | undefined): string | undefined {
  const params = message?.params as
    | { clientInfo?: { name?: unknown }; _meta?: Record<string, unknown> }
    | undefined;
  const info =
    message?.method === "initialize"
      ? params?.clientInfo
      : (params?._meta?.["io.modelcontextprotocol/clientInfo"] as
          | { name?: unknown }
          | undefined);
  const name =
    typeof info?.name === "string"
      ? info.name
          .replace(/[^\x20-\x7e]/g, "")
          .trim()
          .slice(0, 100)
      : "";
  return name === "" ? undefined : name;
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
