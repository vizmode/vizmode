/**
 * A fake Messages API for the bench's --dry-run, which drives the whole
 * harness, the server, the drawing, the judge and the report, and
 * spends nothing.
 *
 * As an author it replays part of a fixture story (host-local's
 * test/fixtures/story-6502): it reads the manual, commits the first
 * beat, sends a second with a deliberate mistake, which is refused, then
 * the second as it should be, looks at it with scene_frame, commits a
 * third, and ends its turn. As a judge it answers each schema with its
 * middle values, citing chapter 1.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.resolve(
  here,
  "../../host-local/test/fixtures/story-6502/session.json",
);

interface FixtureBeat {
  readonly id: string;
  readonly beat: { readonly script: unknown[] };
}

/** The author's steps, by how many answers it has given. */
function authorStep(step: number): {
  tool?: { name: string; input: Record<string, unknown> };
  text?: string;
} {
  const beats = (
    JSON.parse(fs.readFileSync(FIXTURE, "utf8")) as { beats: FixtureBeat[] }
  ).beats;
  const beat = (i: number) => ({
    id: beats[i]!.id,
    script: beats[i]!.beat.script,
  });
  switch (step) {
    case 0:
      return { tool: { name: "scene_guide", input: {} } };
    case 1:
      return {
        tool: {
          name: "scene_beat",
          input: {
            story: {
              title: "How the 6502 works",
              description: "A dry run of the story bench.",
              category: "computing",
            },
            ...beat(0),
          },
        },
      };
    case 2:
      // A mistake: a place inside a node no beat added.
      return {
        tool: {
          name: "scene_beat",
          input: {
            id: beats[1]!.id,
            script: [
              { say: "Each instruction begins with a fetch." },
              {
                add: {
                  id: "note",
                  use: "Text",
                  props: { text: "fetch" },
                  place: [{ inside: "nowhere", at: "top" }],
                },
              },
            ],
          },
        },
      };
    case 3:
      return { tool: { name: "scene_beat", input: beat(1) } };
    case 4:
      return { tool: { name: "scene_frame", input: {} } };
    case 5:
      return { tool: { name: "scene_beat", input: beat(2) } };
    default:
      return { text: "The story is ready to play." };
  }
}

type Schema = Record<string, unknown>;

/** A value for a JSON schema: its middle enum, 3 for a number, one item an array. */
function fill(schema: Schema, defs: Record<string, Schema>): unknown {
  const ref = schema["$ref"];
  if (typeof ref === "string") {
    return fill(defs[ref.replace("#/$defs/", "")] ?? {}, defs);
  }
  const values = schema["enum"];
  if (Array.isArray(values)) {
    return values[Math.floor(values.length / 2)];
  }
  switch (schema["type"]) {
    case "object": {
      const props = (schema["properties"] ?? {}) as Record<string, Schema>;
      return Object.fromEntries(
        Object.entries(props).map(([k, v]) => [
          k,
          k === "chapter" ? 1 : fill(v, defs),
        ]),
      );
    }
    case "array":
      return [fill((schema["items"] ?? {}) as Schema, defs)];
    case "integer":
    case "number":
      return 3;
    case "boolean":
      return false;
    default:
      return "line one, as a dry run reads it";
  }
}

/** The message as server-sent events, as messages.stream reads it. */
function events(message: Record<string, unknown>, content: Schema[]): string {
  const out: [string, unknown][] = [
    [
      "message_start",
      {
        type: "message_start",
        message: { ...message, content: [], stop_reason: null },
      },
    ],
  ];
  content.forEach((block, index) => {
    if (block["type"] === "tool_use") {
      out.push(
        [
          "content_block_start",
          {
            type: "content_block_start",
            index,
            content_block: { ...block, input: {} },
          },
        ],
        [
          "content_block_delta",
          {
            type: "content_block_delta",
            index,
            delta: {
              type: "input_json_delta",
              partial_json: JSON.stringify(block["input"]),
            },
          },
        ],
      );
    } else {
      out.push(
        [
          "content_block_start",
          {
            type: "content_block_start",
            index,
            content_block: { type: "text", text: "" },
          },
        ],
        [
          "content_block_delta",
          {
            type: "content_block_delta",
            index,
            delta: { type: "text_delta", text: block["text"] },
          },
        ],
      );
    }
    out.push(["content_block_stop", { type: "content_block_stop", index }]);
  });
  out.push(
    [
      "message_delta",
      {
        type: "message_delta",
        delta: { stop_reason: message["stop_reason"], stop_sequence: null },
        usage: { output_tokens: 300 },
      },
    ],
    ["message_stop", { type: "message_stop" }],
  );
  return out
    .map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`)
    .join("");
}

/** The fake API, as the SDK's `fetch`. */
export function fakeFetch(): typeof fetch {
  return (async (_url: string, init: RequestInit) => {
    const raw = init.body as string;
    const body = JSON.parse(raw) as {
      model: string;
      messages: { role: string }[];
      output_config?: { format?: { schema?: Schema } };
    };
    const usage = {
      input_tokens: Math.round(raw.length / 4),
      output_tokens: 300,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 0,
    };
    const schema = body.output_config?.format?.schema;
    let content: Schema[];
    let stop: string;
    if (schema !== undefined) {
      content = [
        {
          type: "text",
          text: JSON.stringify(
            fill(schema, (schema["$defs"] ?? {}) as Record<string, Schema>),
          ),
        },
      ];
      stop = "end_turn";
    } else {
      const step = body.messages.filter((m) => m.role === "assistant").length;
      const s = authorStep(step);
      content =
        s.tool === undefined
          ? [{ type: "text", text: s.text }]
          : [
              {
                type: "tool_use",
                id: `toolu_dry_${step}`,
                name: s.tool.name,
                input: s.tool.input,
              },
            ];
      stop = s.tool === undefined ? "end_turn" : "tool_use";
    }
    const message = {
      id: "msg_dry",
      type: "message",
      role: "assistant",
      model: body.model,
      stop_reason: stop,
      stop_details: null,
      content,
      usage,
    };
    return new Response(events(message, content), {
      headers: { "content-type": "text/event-stream" },
    });
  }) as unknown as typeof fetch;
}
