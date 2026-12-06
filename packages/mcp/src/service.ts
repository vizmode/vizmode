/**
 * The Worker: the MCP endpoint, the viewer's page and API, and the
 * static assets, for one local person with no sign-in yet (step 3 adds
 * it). Everything stateful is a Durable Object's; this decides which.
 *
 *   POST /mcp                         MCP, routed to a conversation's explainer
 *   GET  /                            the latest explainer's viewer
 *   GET  /s/:id                       a viewer page
 *   GET  /api/sessions/:id            what a viewer loads first
 *   GET  /api/sessions/:id/live       a viewer's WebSocket, into its story
 *   GET  /api/sessions/:id/assets/:k  narration audio and pictures, from R2
 *   GET  /viewer/*, /fonts/*          static assets (dist/public)
 */

import { getUiCapability } from "@modelcontextprotocol/ext-apps/server";
import {
  hostHeaderValidationResponse,
  localhostAllowedHostnames,
  localhostAllowedOrigins,
  originValidationResponse,
} from "@modelcontextprotocol/server";
import { WorkerEntrypoint } from "cloudflare:workers";
import { clientViews } from "@vizmode/core/hosted";
import type { Env } from "./cloudflare.ts";
import * as MediaR2 from "./media/media-r2.ts";
import {
  CALLER_HEADER,
  ORIGIN_HEADER,
  VIEWS_HEADER,
  story,
} from "./story/story-client.ts";
import * as StoryClient from "./story/story-client.ts";
import { studio } from "./studio/studio-client.ts";
import { HttpError, json, toHttpErrorResponse } from "./util/http.ts";
import { guardNetwork } from "./util/net.ts";

/**
 * The one person this serves until there is sign-in: their studio.
 * With sign-in, the studio is the signed-in person's.
 */
const LOCAL_STUDIO = { studioId: "local" } as const;

/** The conversation of a client that sends no MCP session id. */
const DEFAULT_CONVERSATION = "default";

const SESSION_HEADER = "mcp-session-id";

export class VizModeService extends WorkerEntrypoint<Env> {
  override async fetch(request: Request): Promise<Response> {
    guardNetwork(this.env);
    const url = new URL(request.url);
    try {
      if (url.pathname === "/mcp") {
        return await this.#mcp(request, url);
      }
      // The person's studio, made on first use while there is one.
      await studio(this.env, LOCAL_STUDIO).ensure(LOCAL_STUDIO);
      return await this.#viewer(request, url);
    } catch (error) {
      if (!(error instanceof HttpError)) {
        console.error(error);
      }
      return toHttpErrorResponse(error);
    }
  }

  /**
   * An MCP request, passed to the explainer its conversation is working
   * on. A conversation is the client's MCP session where it has one:
   * the 2025 protocol names one in a header, which this Worker gives out
   * when a client initializes, since the SDK's stateless serving gives
   * none, and each starts a new explainer.
   *
   * The 2026 protocol, which Claude Code speaks, has no sessions and
   * names no conversation. So all of a person's requests that name none
   * are one conversation, `default`, and each `server/discover`, which a
   * client sends as it connects, starts it on a new explainer: as a
   * local server does when Claude Code starts it, and a resumed
   * conversation reopens its explainer with scene_open, as the empty
   * readout tells Claude to. Two conversations at once share the latest.
   */
  async #mcp(request: Request, url: URL): Promise<Response> {
    // An unauthenticated endpoint on localhost: refuse a request a web
    // page in a browser made, and one to a name that is not local, as
    // a DNS rebinding attack would send.
    const refused =
      hostHeaderValidationResponse(request, localhostAllowedHostnames()) ??
      originValidationResponse(request, localhostAllowedOrigins());
    if (refused !== undefined) {
      return refused;
    }
    if (request.method !== "POST") {
      // No stream is ever held open, so the object can sleep.
      return new Response("Method not allowed.", {
        status: 405,
        headers: { allow: "POST" },
      });
    }
    await studio(this.env, LOCAL_STUDIO).ensure(LOCAL_STUDIO);
    const message = await firstMessage(request);
    if (message?.method === "subscriptions/listen") {
      // Nothing is announced (the server says its lists never change),
      // and a stream held open would keep its story awake.
      return json({
        jsonrpc: "2.0",
        id: message.id ?? null,
        error: { code: -32601, message: "subscriptions are not offered" },
      });
    }
    const given = request.headers.get(SESSION_HEADER);
    const initializing = message?.method === "initialize";
    const conversationId =
      given ?? (initializing ? crypto.randomUUID() : DEFAULT_CONVERSATION);
    const s = studio(this.env, LOCAL_STUDIO);
    // The client says what it renders when it initializes (2025), or on
    // every request (2026); a request that does not say leaves it.
    const said = viewsSaid(message);
    if (given === null && message?.method === "server/discover") {
      await s.begin({
        conversationId,
        ...(said === undefined ? {} : { views: said }),
      });
    } else if (message?.method === "tools/call") {
      const params = message.params as
        | { name?: unknown; arguments?: { session?: unknown } }
        | undefined;
      const name = params?.arguments?.session;
      if (params?.name === "scene_open" && typeof name === "string") {
        await s.switchTo({
          conversationId,
          storyId: name,
          ...(said === undefined ? {} : { views: said }),
        });
      }
    }
    const conversation = await s.conversation({
      conversationId,
      ...(said === undefined ? {} : { views: said }),
    });
    console.log(
      `vizmode mcp ${message?.method ?? "?"} conversation ${conversationId} story ${conversation.storyId}`,
    );
    const inner = new Request(new URL("/mcp", url), request);
    inner.headers.set(CALLER_HEADER, LOCAL_STUDIO.studioId);
    inner.headers.set(ORIGIN_HEADER, url.origin);
    inner.headers.set(VIEWS_HEADER, conversation.views ? "1" : "0");
    const answer = await story(this.env, conversation).fetch(inner);
    if (given !== null || !initializing || !answer.ok) {
      return answer;
    }
    const out = new Response(answer.body, answer);
    out.headers.set(SESSION_HEADER, conversationId);
    return out;
  }

  /** The viewer's page, API and live socket. */
  async #viewer(request: Request, url: URL): Promise<Response> {
    const p = url.pathname;
    let m: RegExpExecArray | null;
    if (p === "/") {
      // The latest with something to show: a conversation that has only
      // connected has an explainer that is still empty.
      const latest = (await studio(this.env, LOCAL_STUDIO).explainers()).find(
        (e) => e.beats > 0,
      );
      if (latest === undefined) {
        throw new HttpError(404, "no explainers yet: commit a beat first");
      }
      return Response.redirect(
        new URL(`/s/${latest.storyId}`, url).toString(),
        302,
      );
    }
    if (/^\/s\/[\w-]+\/?$/.test(p)) {
      const page = await this.env.ASSETS.fetch(
        new URL("/viewer/index.html", url).toString(),
      );
      return new Response(page.body, {
        status: page.status,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-cache",
        },
      });
    }
    if ((m = /^\/api\/sessions\/([\w-]+)\/assets\/(.+)$/.exec(p)) !== null) {
      return MediaR2.serveAsset(this.env.media, m[2]!);
    }
    if ((m = /^\/api\/sessions\/([\w-]+)\/live$/.exec(p)) !== null) {
      const inner = new Request(new URL("/live", url), request);
      inner.headers.set(CALLER_HEADER, LOCAL_STUDIO.studioId);
      return story(this.env, { storyId: m[1]! }).fetch(inner);
    }
    if (
      (m = /^\/api\/sessions\/([\w-]+)\/export\.(html|mp4)$/.exec(p)) !== null
    ) {
      throw new HttpError(
        501,
        "exports are not served here yet; the local server makes them",
      );
    }
    if ((m = /^\/api\/sessions\/([\w-]+)$/.exec(p)) !== null) {
      return json(
        await StoryClient.viewerState(
          this.env,
          { storyId: m[1]! },
          LOCAL_STUDIO,
        ),
      );
    }
    return this.env.ASSETS.fetch(request);
  }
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
