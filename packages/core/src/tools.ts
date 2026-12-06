/**
 * The MCP tools: the same on every host. A host supplies the session,
 * the viewer's address, and optionally the MCP App resource to attach
 * to `scene_beat`, so each committed turn shows up in the conversation.
 */

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { STANDARD_COMPONENTS } from "@vizmode/scene";
import {
  CHECK_PRIMER,
  FRAME_PRIMER,
  GET_PRIMER,
  LIBRARY_PRIMER,
  RESET_PRIMER,
  beatPrimer,
} from "./primer.ts";
import type { SessionStore } from "./host.ts";
import type { Session, ViewerEvent } from "./session.ts";
import { playbackTimes, playedBeats } from "./session.ts";
import { signature } from "./signature.ts";

export interface ToolOptions {
  /** The address of the viewer for a session, pinned to a turn if given. */
  viewerUrl(beat?: string): string;
  /** The MCP App resource `scene_beat` renders as, when the host has one. */
  appResource?: string;
}

/** A beat as Claude sends it. The shape is checked in full by the session. */
const BEAT_INPUT = z.object({
  script: z
    .array(z.record(z.string(), z.unknown()))
    .describe("The steps, in the order they happen."),
  library: z
    .record(z.string(), z.string())
    .optional()
    .describe("New or changed components: name to TypeScript source."),
  params: z.record(z.string(), z.unknown()).optional(),
  scene: z
    .record(z.string(), z.unknown())
    .optional()
    .describe("Present only to open a new scene."),
});

type Content =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mimeType: string };

function text(t: string): Content {
  return { type: "text", text: t };
}

function image(png: Uint8Array): Content {
  return { type: "image", data: base64(png), mimeType: "image/png" };
}

export function registerTools(
  server: McpServer,
  session: Session,
  options: ToolOptions,
): void {
  server.registerTool(
    "scene_beat",
    {
      title: "VizMode: commit a beat",
      description: beatPrimer(STANDARD_COMPONENTS),
      inputSchema: BEAT_INPUT,
      ...(options.appResource === undefined
        ? {}
        : { _meta: { ui: { resourceUri: options.appResource } } }),
    },
    async (beat) => {
      const r = await session.submit(beat);
      if (!r.ok) {
        return {
          isError: true,
          content: [
            text(
              [
                "rejected; nothing was committed. Fix these and resubmit:",
                ...r.errors.map((e) => `error: ${e}`),
                ...r.warnings.map((w) => `warning: ${w}`),
              ].join("\n"),
            ),
          ],
          structuredContent: { ok: false, errors: [...r.errors] },
        };
      }
      const url = options.viewerUrl(r.beat);
      return {
        content: [
          text(
            [
              `ok: committed ${r.beat}. The user is watching it play now, and it says everything. In chat, write at most one short sentence, or nothing: no recap of the scene or its narration, no mention of checks, viewers or links, no list of next steps.`,
              ...r.warnings.map((w) => `warning: ${w}`),
              "",
              r.snapshot,
            ].join("\n"),
          ),
        ],
        structuredContent: {
          ok: true,
          beat: r.beat,
          session: session.record.id,
          viewer: url,
        },
      };
    },
  );

  server.registerTool(
    "scene_check",
    {
      title: "VizMode: check a beat without committing",
      description: CHECK_PRIMER,
      inputSchema: BEAT_INPUT,
      annotations: { readOnlyHint: true },
    },
    async (beat) => {
      const r = await session.check(beat, { width: 1024 });
      if (!r.ok) {
        return {
          isError: true,
          content: [
            text(
              [
                "would be rejected:",
                ...r.errors.map((e) => `error: ${e}`),
                ...r.warnings.map((w) => `warning: ${w}`),
              ].join("\n"),
            ),
          ],
        };
      }
      return {
        content: [
          text(
            r.warnings.length === 0
              ? "ok: the beat would commit with no warnings. Its end:"
              : [
                  "ok, but fix these before committing:",
                  ...r.warnings.map((w) => `warning: ${w}`),
                  "Its end:",
                ].join("\n"),
          ),
          image(r.png),
        ],
      };
    },
  );

  server.registerTool(
    "scene_get",
    {
      title: "VizMode: read the scene",
      description: GET_PRIMER,
      annotations: { readOnlyHint: true },
    },
    async () => ({ content: [text(await session.snapshot())] }),
  );

  server.registerTool(
    "scene_frame",
    {
      title: "VizMode: picture of a state",
      description: FRAME_PRIMER,
      inputSchema: z.object({
        beat: z
          .string()
          .optional()
          .describe("A committed beat, such as b3. Defaults to the latest."),
        step: z
          .number()
          .int()
          .positive()
          .optional()
          .describe("Show the state after this step, counted from 1."),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ beat, step }) => {
      try {
        const png = await session.frame({
          width: 1024,
          ...(beat === undefined ? {} : { beat }),
          ...(step === undefined ? {} : { step }),
        });
        return { content: [image(png)] };
      } catch (err) {
        return {
          isError: true,
          content: [text(err instanceof Error ? err.message : String(err))],
        };
      }
    },
  );

  server.registerTool(
    "scene_library",
    {
      title: "VizMode: components",
      description: LIBRARY_PRIMER,
      inputSchema: z.object({ name: z.string().optional() }),
      annotations: { readOnlyHint: true },
    },
    ({ name }) => {
      const own = session.record.libraries.at(-1)?.sources ?? {};
      if (name !== undefined) {
        const src = own[name];
        if (src !== undefined) {
          return { content: [text(src)] };
        }
        const std = STANDARD_COMPONENTS.get(name);
        return {
          ...(std === undefined ? { isError: true } : {}),
          content: [
            text(
              std !== undefined
                ? `${signature(name, std)}\n(a standard component; its source is not part of the session)`
                : `no component "${name}"`,
            ),
          ],
        };
      }
      const lib = session.library();
      const lines = [...lib].map(
        ([n, c]) => `${n in own ? "own" : "standard"}  ${signature(n, c)}`,
      );
      return { content: [text(lines.join("\n"))] };
    },
  );

  server.registerTool(
    "scene_feedback",
    {
      title: "VizMode: report a problem or a missing capability",
      description:
        "Tell VizMode's developers what got in your way: something the format could not express, an error that did not tell you how to fix it, a picture that came out wrong, or a capability you needed. Be specific. Use it when the user asks you to report on VizMode, or when something blocks you.",
      inputSchema: z.object({ message: z.string().min(1) }),
    },
    async ({ message }) => {
      await session.host.store.appendEvent({
        kind: "feedback",
        beat: session.record.beats.at(-1)?.id ?? "",
        message,
        at: new Date().toISOString(),
      });
      session.host.log?.(
        `feedback ${session.record.id}: ${message.replace(/\s+/g, " ")}`,
      );
      return {
        content: [text("thank you: it has been passed on to the developers")],
      };
    },
  );

  server.registerTool(
    "scene_reset",
    {
      title: "VizMode: start over",
      description: RESET_PRIMER,
      annotations: { destructiveHint: true },
    },
    async () => {
      await session.reset();
      return {
        content: [
          text(
            "reset: the scene and its components are gone; the viewer is empty",
          ),
        ],
      };
    },
  );
}

/** The largest piece of an asset one view call returns, in bytes. */
const ASSET_CHUNK = 96 * 1024;

/**
 * Tools only the in-chat view calls, hidden from the model. Through them
 * the view gets everything it plays without any network of its own:
 * hosts like Claude Desktop let a view reach its server only this way.
 *
 * A host may start more than one process of this server and route the
 * view's calls to a different one than the call that committed the turn,
 * so every view tool names its session, and any process serves any
 * session from storage.
 */
export function registerViewTools(
  server: McpServer,
  session: Session,
  storeFor: (id: string) => SessionStore,
): void {
  const hidden = { ui: { visibility: ["app"] } };
  const storeOf = (id: string): SessionStore =>
    id === session.record.id ? session.host.store : storeFor(id);
  server.registerTool(
    "scene_view_state",
    {
      title: "VizMode view: session state",
      description:
        "For the VizMode view only: a session's beats and components.",
      inputSchema: z.object({ session: z.string() }),
      annotations: { readOnlyHint: true },
      _meta: hidden,
    },
    async ({ session: id }) => {
      const store = storeOf(id);
      const record =
        id === session.record.id ? session.record : await store.load();
      if (record === null) {
        return { isError: true, content: [text(`no session ${id}`)] };
      }
      const events = await store.readEvents();
      const state = {
        id: record.id,
        beats: record.beats,
        libraries: record.libraries,
        played: playedBeats(events),
        playback: playbackTimes(events),
        speech: session.host.tts !== null,
      };
      return { content: [text("ok")], structuredContent: state };
    },
  );
  server.registerTool(
    "scene_view_asset",
    {
      title: "VizMode view: narration audio",
      description:
        "For the VizMode view only: a piece of a session asset, base64.",
      inputSchema: z.object({
        session: z.string(),
        key: z.string(),
        offset: z.number().int().nonnegative().default(0),
      }),
      annotations: { readOnlyHint: true },
      _meta: hidden,
    },
    async ({ session: id, key, offset }) => {
      const asset = await storeOf(id).getAsset(key);
      if (asset === null) {
        return { isError: true, content: [text(`no asset ${key}`)] };
      }
      const piece = asset.bytes.subarray(offset, offset + ASSET_CHUNK);
      return {
        content: [text("ok")],
        structuredContent: {
          type: asset.type,
          size: asset.bytes.length,
          offset,
          data: base64(piece),
        },
      };
    },
  );
  server.registerTool(
    "scene_view_event",
    {
      title: "VizMode view: report an interaction",
      description:
        "For the VizMode view only: something the user did in the view.",
      inputSchema: z.object({
        session: z.string(),
        kind: z.enum([
          "param",
          "click",
          "play",
          "ended",
          "pause",
          "seek",
          "replay",
          "error",
        ]),
        beat: z.string(),
        param: z.string().optional(),
        value: z.union([z.number(), z.boolean()]).optional(),
        node: z.string().optional(),
        message: z.string().optional(),
      }),
      _meta: hidden,
    },
    async ({ session: id, ...event }) => {
      await storeOf(id).appendEvent({
        ...stripUndefined(event),
        at: new Date().toISOString(),
      } as ViewerEvent);
      return { content: [text("ok")] };
    },
  );
  server.registerTool(
    "scene_view_report",
    {
      title: "VizMode view: diagnostics",
      description:
        "For the VizMode view only: what the view could and could not do.",
      inputSchema: z.object({
        session: z.string().optional(),
        message: z.string(),
      }),
      _meta: hidden,
    },
    ({ session: id, message }) => {
      session.host.log?.(`view${id === undefined ? "" : ` ${id}`}: ${message}`);
      return { content: [text("ok")] };
    },
  );
}

function stripUndefined<T extends object>(o: T): T {
  return Object.fromEntries(
    Object.entries(o).filter(([, v]) => v !== undefined),
  ) as T;
}

function base64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}
