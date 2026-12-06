/**
 * The MCP endpoint as an explainer serves it: core's tools, the same as
 * the local server registers, over its session, answered one request
 * at a time (the SDK's per-request serving), with no stream left open,
 * so the object can hibernate between requests.
 *
 * The Worker chooses the explainer: a conversation's requests reach the
 * story its studio says it is working on (service.ts), and a scene_open
 * that names another of the person's explainers is routed to that one,
 * whose session then opens as itself.
 */

import {
  RESOURCE_MIME_TYPE,
  registerAppResource,
} from "@modelcontextprotocol/ext-apps/server";
import type { McpHttpHandler } from "@modelcontextprotocol/server";
import { McpServer, createMcpHandler } from "@modelcontextprotocol/server";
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
