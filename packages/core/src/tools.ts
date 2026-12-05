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
import type { Session } from "./session.ts";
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
              `ok: committed ${r.beat}. The viewer is at ${options.viewerUrl()}`,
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
    () => ({ content: [text(session.snapshot())] }),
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

function base64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}
