/**
 * The MCP endpoint as an explainer serves it: core's tools, the same as
 * the local server registers, over its session, answered one request
 * at a time (the SDK's per-request serving), with no stream left open,
 * so the object can hibernate between requests.
 *
 * The Worker chooses the explainer (service.ts): the one a tool call
 * names in its `session` argument, which every tool here takes, or the
 * one its conversation is working on; scene_open is routed to the
 * explainer it names, whose session then opens as itself.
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
  SERVER_INSTRUCTIONS,
  registerShowTool,
  registerTools,
  registerViewTools,
} from "@vizmode/core/hosted";
import type { Env } from "../cloudflare.ts";
import * as MediaR2 from "../media/media-r2.ts";
import type * as Story from "../story/story.ts";
import * as StoryClient from "../story/story-client.ts";
import { ORIGIN_HEADER, VIEWS_HEADER } from "../story/story-client.ts";

/** What the handler needs of the story serving it. */
export interface McpStory {
  readonly env: Env;
  readonly caller: Story.Caller;
  session(): Promise<Session>;
}

/** The MCP handler of one story, made once per object in memory. */
export function mcpHandler(s: McpStory): McpHttpHandler {
  return createMcpHandler(
    async ({ requestInfo }) => {
      const session = await s.session();
      const origin =
        requestInfo?.headers.get(ORIGIN_HEADER) ?? "http://localhost";
      const views = requestInfo?.headers.get(VIEWS_HEADER) === "1";
      const sessions: Sessions = {
        current: session,
        // The Worker routed a scene_open naming another explainer of the
        // person's to that one; any other name is not theirs.
        open: (id) =>
          Promise.resolve(id === session.record.id ? session : null),
      };
      // The lists never change while a client is connected, so no client
      // is invited to hold a stream open to hear that they did.
      const server = new McpServer(
        { name: "vizmode", version: "0.0.0" },
        {
          instructions: SERVER_INSTRUCTIONS,
          capabilities: {
            tools: { listChanged: false },
            resources: { listChanged: false },
          },
        },
      );
      namingExplainers(server, session.record.id);
      registerTools(server, sessions, {
        viewerUrl: (id, beat) =>
          `${origin}/s/${id}${beat === undefined ? "" : `?beat=${beat}`}`,
        viewsRender: () => views,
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
                text: await shell(s.env, origin),
              },
            ],
          }),
        );
        registerShowTool(server, sessions, APP_URI);
        registerViewTools(server, sessions, (id) =>
          otherStore(s.env, s.caller, id),
        );
      }
      return server;
    },
    {
      legacy: "stateless",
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
  'The explainer this call is for: the name on the "session:" line that heads every scene readout. Once you have one, pass it on every call, so this conversation keeps working on its own explainer; leave it out only before you have one, and a new explainer starts.';

/**
 * Makes every tool registered on `server` take the explainer it is for
 * as `session`, the handle by which a conversation names its explainer
 * when its client has no MCP session (the 2026 protocol's way: state
 * across calls is a server-minted handle the model passes back). The
 * Worker routes a call by it (service.ts), so here it only has to be
 * this story's; it is taken out before the tool sees the arguments, so
 * a beat's own check never meets it. A tool that takes a `session` of
 * its own already, as scene_open and the view's tools do, keeps it.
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
    if (!(schema instanceof z.ZodObject) || "session" in schema.shape) {
      return register(name, config, handler);
    }
    return register(
      name,
      { ...config, inputSchema: schema.extend({ session: argument }) },
      (args: unknown, extra: unknown) => {
        const { session: given, ...rest } = args as Record<string, unknown>;
        if (given === undefined) {
          return named(handler(rest, extra));
        }
        return given === storyId ? handler(rest, extra) : elsewhere(given);
      },
    );
  };
  server.registerTool = patched as unknown as typeof server.registerTool;
}

/** The MCP App's page, a static asset (scripts/build.ts). */
async function shell(env: Env, origin: string): Promise<string> {
  const res = await env.ASSETS.fetch(
    new URL("/viewer/shell.html", origin).toString(),
  );
  if (!res.ok) {
    throw new Error(`the viewer's shell is not built (${res.status})`);
  }
  return res.text();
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
