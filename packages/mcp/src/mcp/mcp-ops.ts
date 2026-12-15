/**
 * The MCP endpoint as an explainer serves it: core's tools, the same as
 * the local server registers, over its session, answered one request
 * at a time (the SDK's per-request serving), with no stream left open,
 * so the object can hibernate between requests.
 *
 * The Worker chooses the explainer (service.ts): the one a tool call
 * names in its `session` argument, which every tool here takes, or the
 * one its conversation is working on; scene_open is routed to the
 * explainer of the person's it names, by name, link or title words
 * (open-ops.ts), whose session then opens as itself.
 */

import {
  RESOURCE_MIME_TYPE,
  registerAppResource,
} from "@modelcontextprotocol/ext-apps/server";
import type { McpHttpHandler } from "@modelcontextprotocol/server";
import { McpServer, createMcpHandler } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Session, SessionStore, Sessions } from "@vizmode/core/hosted";
import {
  APP_URI,
  CHUNK_FILE,
  MAX_ARGUMENTS,
  MAX_PICTURE_ARGUMENTS,
  SERVER_INFO,
  SERVER_INFO_UNVOICED,
  SERVER_INSTRUCTIONS,
  SERVER_INSTRUCTIONS_UNVOICED,
  boundArguments,
  guardTools,
  registerShowTool,
  registerTools,
  registerViewTools,
} from "@vizmode/core/hosted";
import { parseAssetFile } from "@vizmode/scene/catalog";
import * as CatalogOps from "../catalog/catalog-ops.ts";
import type { Env } from "../cloudflare.ts";
import { videoElsewhere } from "../export/export-ops.ts";
import type { StoredPage } from "../export/export-r2.ts";
import * as MediaR2 from "../media/media-r2.ts";
import { registerShareTools } from "./share-tools.ts";
import { sharerOf } from "./sharing-ops.ts";
import type * as Story from "../story/story.ts";
import * as StoryClient from "../story/story-client.ts";
import {
  CARRIED_HEADER,
  NEW_HEADER,
  OPENED_HEADER,
  ORIGIN_HEADER,
  SANDBOX_HEADER,
  VIEWS_HEADER,
} from "../story/story-client.ts";

/**
 * The most a request's body may be, in bytes: four times the arguments
 * a tool call may carry (core's MAX_ARGUMENTS), which a tool refuses in
 * words for the model; past this, the Worker refuses the request before
 * it is parsed, as nothing a client sends comes near it (service.ts). A
 * request of one scene_picture call alone may be larger, up to
 * MAX_PICTURE_BODY.
 */
export const MAX_BODY = 4 * MAX_ARGUMENTS;

/**
 * The most a request of one scene_picture call may be: the most its
 * arguments may be (core's MAX_PICTURE_ARGUMENTS, which the tool
 * refuses past in words), and MAX_BODY besides, for the envelope. The
 * story's handler reads a body as large, past the SDK's 4 MB.
 */
export const MAX_PICTURE_BODY = MAX_PICTURE_ARGUMENTS + MAX_BODY;

/** What the handler needs of the story serving it. */
export interface McpStory {
  readonly env: Env;
  readonly caller: Story.Caller;
  session(): Promise<Session>;
  /** Whether this story may serve the asset by this key (#77). */
  holdsAsset(key: string): boolean;
  /** The story's page in R2, made now if it changed (export-ops.ts). */
  exportPage(): Promise<StoredPage>;
  /**
   * Before a beat is tried: whether it would start the story, which
   * is a new story made, and if so, whether the person may start one
   * now; a refusal is said for the model (usage-ops.ts).
   */
  startsStory(): Promise<{
    readonly first: boolean;
    readonly refused?: string;
  }>;
  /** After a story's first beat was tried: counts it if it committed. */
  startedStory(): void;
}

/** The MCP handler of one story, made once per object in memory. */
export function mcpHandler(s: McpStory): McpHttpHandler {
  return createMcpHandler(
    async ({ requestInfo }) => {
      const session = await s.session();
      const origin =
        requestInfo?.headers.get(ORIGIN_HEADER) ?? "http://localhost";
      const views = requestInfo?.headers.get(VIEWS_HEADER) === "1";
      // A request to the sandbox, which the story runs asking for no
      // speech and fetching nothing outside the service (sandbox.ts):
      // its tools, instructions and view promise no voice, and take
      // pictures as data alone.
      const sandbox = requestInfo?.headers.get(SANDBOX_HEADER) === "1";
      const made = requestInfo?.headers.get(NEW_HEADER) === session.record.id;
      const opened = requestInfo?.headers.get(OPENED_HEADER);
      // What the Worker carried into it from the story the conversation
      // was on (fork-ops.ts), said only of a story it made for this call.
      const carried = made
        ? StoryClient.carriedOf(requestInfo?.headers.get(CARRIED_HEADER))
        : undefined;
      const sessions: Sessions = {
        current: session,
        // The Worker found the story a scene_open names among the
        // person's, by name, link or title words, and routed the call to
        // it (open-ops.ts); any other name is not theirs.
        open: (id) =>
          Promise.resolve(
            id === session.record.id || opened === session.record.id
              ? session
              : null,
          ),
        // The Worker made a new explainer for a scene_new, copied from
        // the story it names if it names one, and routed the call to it
        // (service.ts, fork-ops.ts): this one is new already. A call it
        // did not route so, as one in a batch behind another, made none.
        start: () =>
          made
            ? Promise.resolve({
                session,
                ...(carried === undefined ? {} : { carried }),
              })
            : Promise.reject(
                new Error(
                  "scene_new: no new story was made; call scene_new on its own, not in a batch with other calls",
                ),
              ),
      };
      // The lists never change while a client is connected, so no client
      // is invited to hold a stream open to hear that they did.
      const server = new McpServer(
        sandbox ? SERVER_INFO_UNVOICED : SERVER_INFO,
        {
          instructions: sandbox
            ? SERVER_INSTRUCTIONS_UNVOICED
            : SERVER_INSTRUCTIONS,
          capabilities: {
            tools: { listChanged: false },
            resources: { listChanged: false },
          },
        },
      );
      namingExplainers(server, session.record.id);
      // A failure that escapes a tool, or the wrappers below, is answered
      // in words, with the explainer it reached, never with the error's
      // own; its stack goes to the Worker's error log.
      guardTools(server, (line) =>
        console.error(`vizmode ${session.record.id}: ${line}`),
      );
      // A call past MAX_ARGUMENTS is refused before any work.
      boundArguments(server);
      guardingAssets(server, session.record.id, (id, key) =>
        id === session.record.id
          ? Promise.resolve(s.holdsAsset(key))
          : StoryClient.holdsAsset(s.env, { storyId: id }, s.caller, key).catch(
              () => false,
            ),
      );
      admittingStories(server, s);
      registerTools(server, sessions, {
        viewerUrl: (id, beat) =>
          `${origin}/s/${id}${beat === undefined ? "" : `?beat=${beat}`}`,
        viewsRender: () => views,
        // Nothing opens on the person's computer from here, so a client
        // that shows no view gets the story's page: the owner's address
        // on the site, by the story's id, which sends its owner, through
        // sign-in, to the page where it plays as beats commit, and is
        // not found for anyone else, shared or not (the site's
        // /s/[id].astro). Never the page's own address, which is the
        // public one once the owner shares it.
        storyLink: (id) => (views ? undefined : `${origin}/s/${id}`),
        seriesLink: (id) => `${origin}/series/${id}`,
        // A story and a series have a link here, which scene_share
        // turns on or off when the person asks, through the checks the
        // view's Share makes (sharing-ops.ts).
        sharer: sharerOf(s),
        // A report reaches VizMode's developers from here (FeedbackSink),
        // so the model is offered one only when the person asks.
        feedbackReach: "developers",
        // The user reaches this service only through a browser, so the
        // page goes to R2 and the answer is a link that downloads it,
        // for the person signed in; there is no file on their computer,
        // and a video is made on the story's page on the site. The tool
        // offers the page alone; a format or path an older client sends
        // is answered with what to do instead.
        exportKind: "page",
        ...(sandbox ? { unvoiced: true, webPictures: false } : {}),
        exportStory: async (exported, format, path) => {
          if (format === "video") {
            throw new Error(videoElsewhere(origin, exported.record.id));
          }
          if (path !== undefined) {
            throw new Error(
              `path: the hosted VizMode service cannot write to the user's computer; leave "path" out, and the answer gives a link the user downloads the page from`,
            );
          }
          const page = await s.exportPage();
          return {
            bytes: page.bytes,
            url: `${origin}/api/sessions/${exported.record.id}/export.html`,
          };
        },
      });
      // The view, scene_show and its hidden tools, for a client that
      // shows scenes in the conversation, as host-local decides it.
      if (views) {
        registerAppResource(
          server,
          "VizMode scene",
          APP_URI,
          {
            mimeType: RESOURCE_MIME_TYPE,
            description:
              "The VizMode viewer, playing one reply's turns of the scene.",
          },
          async () => ({
            contents: [
              {
                uri: APP_URI,
                mimeType: RESOURCE_MIME_TYPE,
                text: await shell(s.env, sandbox),
                _meta: {
                  ui: {
                    // Asks the host to let the view's Share copy a link
                    // with the clipboard API (the frame's clipboard-write
                    // policy); without it the view falls back to the copy
                    // command, then a selected link (viewer's copy.ts).
                    permissions: { clipboardWrite: {} },
                    // Asks the host to let the view fetch its fonts and
                    // MathJax from the site, which serves and keeps them
                    // (viewer's chat-chunks.ts); refused, the view gets
                    // them through scene_view_chunk instead.
                    csp: {
                      connectDomains: [
                        new URL(s.env.VIZMODE_APP_ORIGIN).origin,
                      ],
                    },
                  },
                },
              },
            ],
          }),
        );
        registerShowTool(server, sessions, APP_URI);
        registerViewTools(
          server,
          sessions,
          (id) => otherStore(s.env, s.caller, id),
          (file) => viewerChunk(s.env, file),
        );
        // Sharing from the view, which a story has only here, on the
        // site this service names (share-tools.ts).
        registerShareTools(server, s);
      }
      return server;
    },
    {
      legacy: "stateless",
      maxRequestBodySize: MAX_PICTURE_BODY,
      onerror: (err) => console.error(err),
    },
  );
}

/**
 * What the `session` argument every tool takes here tells Claude. The
 * name is the one each readout begins with, and the local server's
 * tools have no such argument, since each conversation there has a
 * process of its own.
 */
export const SESSION_ARGUMENT =
  'The explainer this call is for: the name on the "session:" line that heads every scene readout. Once you have one, pass it on every call, so this conversation keeps working on its own explainer, and after scene_new the new one\'s; leave it out only before you have one, and a new explainer starts.';

/**
 * The tool that leaves the explainer a conversation is on for a new
 * one, which the Worker makes before the call reaches it. Its `session`
 * names the explainer it leaves (LEAVING_ARGUMENT), not one it is for,
 * since it is for none there is yet.
 */
export const NEW_STORY_TOOL = "scene_new";

/**
 * What scene_new's `session` tells Claude: the explainer it leaves,
 * which its `library` copies from (#170).
 */
export const LEAVING_ARGUMENT =
  'The explainer this conversation is on, which the new one follows: the name on the "session:" line of its readouts. Pass it as on every call; "library" copies from it.';

/**
 * Tools that read nothing of an explainer: the manual and the guides,
 * and the view's fonts and MathJax, the same for every story. A call to one that names no explainer makes
 * none (service.ts), and is not told the name of the one that served
 * it, which is no explainer of its conversation's (#118).
 */
export const EXPLAINER_FREE_TOOLS: ReadonlySet<string> = new Set([
  "scene_guide",
  "scene_view_chunk",
]);

/**
 * Tools that put work into an explainer: a beat or a draft, a picture.
 * For a client that shows views and has no conversation of its own,
 * only scene_show (or scene_new) starts an explainer, so such a call
 * naming none is refused (service.ts).
 */
export const VIEWED_WORK_TOOLS: ReadonlySet<string> = new Set([
  "scene_beat",
  "scene_picture",
]);

/**
 * What such a call naming no explainer is told: the view scene_show
 * opened plays the explainer its answer names, and one this call
 * started would play in no view.
 */
export const NAME_THE_SHOWN =
  'session: this call names no explainer, and nothing was done. Pass "session" with the name on the "session:" line of scene_show\'s answer, on this call and every call after it; on a first reply, call scene_show first: it starts the story its view plays.';

/**
 * Makes every tool registered on `server` take the explainer it is for
 * as `session`, the handle by which a conversation names its explainer
 * when its client has no MCP session (the 2026 protocol's way: state
 * across calls is a server-minted handle the model passes back). The
 * Worker routes a call by it (service.ts), so here it only has to be
 * this story's; it is taken out before the tool sees the arguments, so
 * a beat's own check never meets it. A tool that takes a `session` of
 * its own already, as scene_open and the view's tools do, keeps it, and
 * scene_new, which the Worker sent to a new explainer, takes the one it
 * leaves.
 */
function namingExplainers(server: McpServer, storyId: string): void {
  type Handler = (...args: unknown[]) => unknown;
  type Config = { inputSchema?: unknown } & Record<string, unknown>;
  const register = server.registerTool.bind(server) as unknown as (
    name: string,
    config: Config,
    handler: Handler,
  ) => unknown;
  const argument = z.string().min(1).optional().describe(SESSION_ARGUMENT);
  const elsewhere = (named: unknown) => ({
    isError: true,
    content: [
      {
        type: "text" as const,
        text: `session: this call reached the explainer ${storyId}, not ${String(named)}; pass the name the readouts give`,
      },
    ],
  });
  /**
   * A call that named no explainer learns which one it reached, as its
   * last line, whatever the tool: a rejected first beat says nothing
   * of its session otherwise, and the retry, naming none, would start
   * another explainer. A readout that names it already is left alone.
   */
  const named = async (result: unknown): Promise<unknown> => {
    const r = (await result) as { content?: { type: string; text?: string }[] };
    const line = `session: ${storyId}`;
    if (
      Array.isArray(r?.content) &&
      !r.content.some((c) => c.type === "text" && (c.text ?? "").includes(line))
    ) {
      r.content.push({ type: "text", text: line });
    }
    return r;
  };
  const patched = (name: string, config: Config, handler: Handler) => {
    const schema = config.inputSchema;
    if (schema === undefined) {
      return register(
        name,
        { ...config, inputSchema: z.object({ session: argument }) },
        (args: unknown, extra: unknown) => {
          const given = (args as { session?: unknown }).session;
          if (given === undefined) {
            return named(handler(extra));
          }
          return given === storyId ? handler(extra) : elsewhere(given);
        },
      );
    }
    if (name === NEW_STORY_TOOL && schema instanceof z.ZodObject) {
      // The Worker routed it already, and read its `session` as the
      // explainer it leaves, which `library` copies from (service.ts).
      return register(
        name,
        {
          ...config,
          inputSchema: schema.extend({
            session: z.string().min(1).optional().describe(LEAVING_ARGUMENT),
          }),
        },
        (args: unknown, extra: unknown) => {
          const { session: _, ...rest } = args as Record<string, unknown>;
          return handler(rest, extra);
        },
      );
    }
    if (!(schema instanceof z.ZodObject) || "session" in schema.shape) {
      return register(name, config, handler);
    }
    return register(
      name,
      { ...config, inputSchema: schema.extend({ session: argument }) },
      (args: unknown, extra: unknown) => {
        const { session: given, ...rest } = args as Record<string, unknown>;
        if (given === undefined) {
          return EXPLAINER_FREE_TOOLS.has(name)
            ? handler(rest, extra)
            : named(handler(rest, extra));
        }
        return given === storyId ? handler(rest, extra) : elsewhere(given);
      },
    );
  };
  server.registerTool = patched as unknown as typeof server.registerTool;
}

/**
 * Makes the view's asset tool serve only what the explainer it names
 * holds (#77), as the Worker's asset route does. The view asks for an
 * asset by the key its story names, so a key the explainer does not
 * hold is one no view of it asks for; R2 is keyed by content across
 * everyone's explainers, and without this a person could read another's
 * asset through an explainer of their own by its key. Registered before
 * the view's tools, so it wraps them as they register.
 */
function guardingAssets(
  server: McpServer,
  storyId: string,
  holds: (session: string, key: string) => Promise<boolean>,
): void {
  type Handler = (args: unknown, extra: unknown) => unknown;
  const register = server.registerTool.bind(server) as unknown as (
    name: string,
    config: unknown,
    handler: Handler,
  ) => unknown;
  const patched = (name: string, config: unknown, handler: Handler) => {
    if (name !== "scene_view_asset") {
      return register(name, config, handler);
    }
    return register(name, config, async (args: unknown, extra: unknown) => {
      const { session, key } = args as { session?: unknown; key?: unknown };
      const id = typeof session === "string" ? session : storyId;
      if (typeof key !== "string" || !(await holds(id, key))) {
        return {
          isError: true,
          content: [{ type: "text" as const, text: `no asset ${String(key)}` }],
        };
      }
      return handler(args, extra);
    });
  };
  server.registerTool = patched as unknown as typeof server.registerTool;
}

/**
 * Makes a story's first beat a new story made: admitted against the
 * person's limit on new stories before it is tried, refused with the
 * limit's words if they are past it, and counted once it commits. A
 * story copied by scene_new is admitted as it is copied (fork-ops.ts),
 * and comes here with beats committed already. Registered before the
 * tools, so it wraps scene_beat as it registers.
 */
function admittingStories(server: McpServer, s: McpStory): void {
  type Handler = (...args: unknown[]) => unknown;
  const register = server.registerTool.bind(server) as unknown as (
    name: string,
    config: unknown,
    handler: Handler,
  ) => unknown;
  const patched = (name: string, config: unknown, handler: Handler) => {
    if (name !== "scene_beat") {
      return register(name, config, handler);
    }
    return register(name, config, async (...args: unknown[]) => {
      const start = await s.startsStory();
      if (start.refused !== undefined) {
        return {
          isError: true,
          content: [{ type: "text" as const, text: start.refused }],
        };
      }
      try {
        return await handler(...args);
      } finally {
        // Counting it must never turn a beat that committed into an
        // error: the model would send it again.
        if (start.first) {
          try {
            s.startedStory();
          } catch (err) {
            console.error("vizmode story: a new story was not counted", err);
          }
        }
      }
    });
  };
  server.registerTool = patched as unknown as typeof server.registerTool;
}

/**
 * The MCP App's page, a static asset (scripts/build.ts), naming the site
 * that holds this service's stories, whose pages the view's Share links
 * to and opens (packages/viewer's share.ts), and, from the sandbox,
 * saying that it makes no narration. The view takes the site from here,
 * never from anything a story wrote.
 */
async function shell(env: Env, sandbox: boolean): Promise<string> {
  // A static asset of this Worker's, whatever origin links point at.
  const res = await env.ASSETS.fetch(
    new URL("/viewer/shell.html", env.VIZMODE_ORIGIN).toString(),
  );
  if (!res.ok) {
    throw new Error(`the viewer's shell is not built (${res.status})`);
  }
  return withSite(
    await res.text(),
    env.VIZMODE_APP_ORIGIN,
    env.VIZMODE_ISSUER,
    sandbox,
  );
}

/**
 * One of the viewer's chunks, its fonts or MathJax, for the view
 * through scene_view_chunk: a static asset of this Worker's, beside the
 * shell (scripts/build.ts), of this build only; the site keeps those of
 * earlier builds, which a view reaches there. Or an asset of the
 * catalog a story draws, from R2. Null for one not here.
 */
async function viewerChunk(env: Env, file: string): Promise<Uint8Array | null> {
  if (parseAssetFile(file) !== undefined) {
    // An asset a story draws, from the catalog (catalog-ops.ts).
    const bytes = await CatalogOps.objectOf(env, file);
    return bytes === null ? null : new Uint8Array(bytes);
  }
  if (!CHUNK_FILE.test(file)) {
    return null;
  }
  const res = await env.ASSETS.fetch(
    new URL(`/viewer/lib/${file}`, env.VIZMODE_ORIGIN).toString(),
  );
  return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
}

/**
 * The meta tag the view reads its site from, packages/viewer's
 * SITE_META; test/worker.test.ts holds the two to one name.
 */
const SITE_META = "vizmode-site";

/**
 * The meta tag the view reads where sign-in links lead from, its
 * SIGNIN_META: vizmode-auth's issuer, the site's own origin in
 * production.
 */
const SIGNIN_META = "vizmode-signin";

/**
 * The meta tag that tells the view the sandbox sent it, its
 * SANDBOX_META: its player then says new lines play with captions.
 */
const SANDBOX_META = "vizmode-sandbox";

/**
 * The page with the site's origin in its head, and the issuer's, where
 * a work account's sign-in links lead, and, from the sandbox, that it
 * makes no narration, for the view to read.
 */
function withSite(
  html: string,
  site: string,
  issuer: string,
  sandbox: boolean,
): string {
  const origin = new URL(site).origin;
  const captions = sandbox ? `<meta name="${SANDBOX_META}" content="1">` : "";
  return html.replace(
    "<head>",
    `<head><meta name="${SITE_META}" content="${origin}"><meta name="${SIGNIN_META}" content="${new URL(issuer).origin}">${captions}`,
  );
}

/**
 * Another explainer's store, for a view of an earlier reply that names
 * its own: what the view tools read and the events they add, through
 * that story, which checks it is the person's.
 */
function otherStore(
  env: Env,
  caller: Story.Caller,
  storyId: string,
): SessionStore {
  const other = { storyId };
  const notHere = () =>
    Promise.reject(new Error("another explainer is written by its own story"));
  return {
    load: () => StoryClient.record(env, other, caller).catch(() => null),
    readEvents: () => StoryClient.events(env, other, caller),
    appendEvent: (event) => StoryClient.appendEvent(env, other, caller, event),
    getAsset: (key) => MediaR2.getAsset(env.media, key),
    save: notHere,
    putAsset: notHere,
    clearEvents: notHere,
  };
}
