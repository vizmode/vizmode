/**
 * One story, written from one prompt by one model (notebooks/bench.md,
 * "The runner"). The model has VizMode's tools on a `vizmode serve` of
 * its own, which runs:
 *
 * - in a temporary home, with no voice (VIZMODE_TTS=off), so a story is
 *   captions only;
 * - with ElevenLabs' and Anthropic's keys taken out of its environment;
 * - preloaded with the end-to-end suite's network guard (host-local's
 *   e2e/offline.ts), so a connection to any other computer is refused
 *   and written to the story's network log;
 * - with VIZMODE_SITE at a closed port on this computer, so the catalog
 *   is the seed the checkout ships and nothing is fetched;
 * - with VIZMODE_PICTURES=data, so a picture comes in only as data, as
 *   the hosted sandbox takes it, and the guides say so.
 *
 * The client advertises the MCP Apps capability, as a chat app that
 * renders views does, under a neutral name, and hides the tools only
 * the view calls, as such an app does. The model is told it is an
 * assistant in a chat app with VizMode connected, never which model it
 * is, and its first turn is the prompt alone. Tool calls run in the
 * order given, one after another. Pictures in tool results reach it as
 * images.
 *
 * The run ends when the model ends its turn without a tool call. One
 * clarifying question before any beat is answered once, with the
 * rubric's `ifAsked`. Otherwise it ends at a cap (CAPS), at a refusal,
 * at a context error, or after three failed requests in a row, which is
 * the infrastructure's failure and never scored as the model's.
 *
 * Everything is recorded in the story's folder: meta.json,
 * transcript.jsonl (each request's response, usage and cost),
 * mcp.jsonl (each call and its whole answer, pictures by content hash
 * under pictures/), server.log, network.log, and the server's home as
 * it left it (home/), so draw.ts draws the story from it alone.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type Anthropic from "@anthropic-ai/sdk";
import type {
  ContentBlockParam,
  ImageBlockParam,
  Message,
  MessageParam,
  TextBlockParam,
  Tool,
} from "@anthropic-ai/sdk/resources/messages";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { tempDir } from "../../host-local/test/temp.ts";
import type { Prompt } from "./prompts.ts";
import type { Usage } from "./prices.ts";
import { NO_USAGE, addUsage, requestMicros, usageOf } from "./prices.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
export const CLI = path.resolve(here, "../../host-local/src/cli.ts");
const GUARD = path.resolve(here, "../../host-local/e2e/offline.ts");

/**
 * The bench harness's version: its caps, client and picture policy.
 * 2: 64,000 output tokens a request, where 1 had 32,000, which cut
 * Fable 5.2 off while it still thought out its first beat.
 */
export const HARNESS_VERSION = 2;

/**
 * Where a run stops by itself, fixed for the harness's version (the
 * plan's caps, until a pilot's 99th percentiles set them again). No
 * warning is sent near one, since no chat app sends one.
 */
export const CAPS = {
  toolCalls: 80,
  requests: 60,
  minutes: 45,
  /** Output tokens a request, thinking included. */
  outputTokens: 64_000,
} as const;

/**
 * The dollar breaker of each model, in micro-dollars: about four times
 * the plan's assumed cost of a story (notebooks/bench.md, "Cost").
 */
export const BREAKER: Readonly<Record<string, number>> = {
  "claude-fable-5-2": 26e6,
  "claude-opus-5-5": 13e6,
  "claude-sonnet-5-5": 6.5e6,
  "claude-haiku-5-5": 1.5e6,
};

/** What a model is told, framed alike for every vendor's model. */
export function systemPrompt(instructions: string): string {
  return [
    "You are an AI assistant in a chat app. The user has connected VizMode, an MCP app whose tools are available to you.",
    `VizMode's instructions: ${instructions}`,
  ].join("\n\n");
}

/** How a story's run ended. */
export type Ending =
  | "done"
  | "asked-twice"
  | "cap-tool-calls"
  | "cap-requests"
  | "cap-time"
  | "cap-dollars"
  | "cap-output"
  | "refusal"
  | "context"
  | "infrastructure";

/** One call, as mcp.jsonl keeps it. */
export interface CallRecord {
  /** The call's number in the run, from 1. */
  readonly n: number;
  /** The request whose answer made it, from 1. */
  readonly request: number;
  /** Milliseconds from the run's start to the call's. */
  readonly at: number;
  readonly ms: number;
  readonly name: string;
  readonly input: Record<string, unknown>;
  readonly isError: boolean;
  readonly text: string;
  /** Its pictures' files under pictures/, by content hash. */
  readonly pictures: readonly string[];
  /** The beat a scene_beat committed, from its result's _meta. */
  readonly beat?: string;
  /** Not run: the answer was cut off at the output limit. */
  readonly cut?: true;
}

/** One request, as transcript.jsonl keeps it. */
export interface RequestRecord {
  readonly n: number;
  readonly at: number;
  readonly ms: number;
  readonly stopReason: string | null;
  readonly usage: Usage;
  readonly micros: number;
  readonly content: Message["content"];
  /** The messages sent before it that it was the first to see. */
  readonly sent: readonly MessageParam[];
}

/** What a run records in meta.json, and the report reads. */
export interface AuthorMeta {
  readonly prompt: string;
  readonly promptVersion: number;
  readonly model: string;
  readonly run: number;
  readonly effort: string;
  readonly harness: number;
  readonly commit: string;
  readonly started: string;
  readonly ending: Ending;
  readonly failure: string | null;
  readonly requests: number;
  readonly toolCalls: number;
  readonly usage: Usage;
  readonly micros: number;
  readonly seconds: number;
  /** Seconds from the start to the first committed beat; null for none. */
  readonly firstCommit: number | null;
  /** The clarifying question was asked and answered. */
  readonly asked: boolean;
  /** The session the story is in, under session/. */
  readonly session: string | null;
  /** Attempts the server made to reach another computer. */
  readonly network: readonly string[];
}

export interface AuthorOptions {
  readonly anthropic: Anthropic;
  readonly model: string;
  readonly prompt: Prompt;
  readonly run: number;
  readonly dir: string;
  readonly commit: string;
  /** The effort, or undefined for the model's default, as users get it. */
  readonly effort?: "low" | "medium" | "high" | "xhigh" | "max";
  readonly log?: (line: string) => void;
}

/** The server's environment: this process's, without the keys, with the bench's settings. */
function serverEnv(home: string, network: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (
      v !== undefined &&
      k !== "ELEVENLABS_API_KEY" &&
      k !== "ANTHROPIC_API_KEY" &&
      !k.startsWith("VIZMODE_")
    ) {
      env[k] = v;
    }
  }
  return {
    ...env,
    VIZMODE_HOME: home,
    VIZMODE_TTS: "off",
    VIZMODE_PICTURES: "data",
    // Port 9, discard: nothing listens, so the catalog is the seed's.
    VIZMODE_SITE: "http://127.0.0.1:9",
    VIZMODE_E2E_NETWORK_LOG: network,
  };
}

/** VizMode's server for one story, connected as a chat app that renders views. */
export async function connect(
  home: string,
  dir: string,
): Promise<{ client: Client; network: string }> {
  const network = path.join(dir, "network.log");
  const log = fs.openSync(path.join(dir, "server.log"), "a");
  const client = new Client(
    { name: "vizmode-bench", version: String(HARNESS_VERSION) },
    {
      capabilities: {
        extensions: {
          "io.modelcontextprotocol/ui": {
            mimeTypes: ["text/html;profile=mcp-app"],
          },
        },
      },
    },
  );
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["--import", GUARD, CLI, "serve", "--no-open", "--port", "0"],
      env: serverEnv(home, network),
      stderr: log,
    }),
  );
  fs.closeSync(log);
  return { client, network };
}

/** The tools the model is shown: those not kept for the view alone. */
export function toolsFor(
  listed: readonly {
    name: string;
    description?: string | undefined;
    inputSchema: Record<string, unknown>;
    _meta?: Record<string, unknown> | undefined;
  }[],
): Tool[] {
  const shown = listed.filter((t) => {
    const ui = t._meta?.["ui"] as { visibility?: unknown } | undefined;
    return (
      !Array.isArray(ui?.visibility) ||
      (ui.visibility as unknown[]).includes("model")
    );
  });
  return shown.map((t, i) => ({
    name: t.name,
    description: t.description ?? "",
    input_schema: t.inputSchema as Tool["input_schema"],
    // The tools never change: cached with the system prompt.
    ...(i === shown.length - 1
      ? { cache_control: { type: "ephemeral" as const } }
      : {}),
  }));
}

/** The conversation with its last block marked for the cache. */
function cached(messages: readonly MessageParam[]): MessageParam[] {
  const m = messages.at(-1);
  if (m?.role !== "user" || typeof m.content === "string") {
    return [...messages];
  }
  const blocks = [...m.content];
  const last = blocks.at(-1);
  if (last !== undefined) {
    blocks[blocks.length - 1] = {
      ...last,
      cache_control: { type: "ephemeral" },
    } as ContentBlockParam;
  }
  return [...messages.slice(0, -1), { ...m, content: blocks }];
}

interface McpContent {
  readonly type: string;
  readonly text?: string;
  readonly data?: string;
  readonly mimeType?: string;
}

/** A call's answer as the model reads it, and its pictures saved by hash. */
async function answerOf(
  r: { content?: unknown },
  dir: string,
): Promise<{
  text: string;
  blocks: (TextBlockParam | ImageBlockParam)[];
  pictures: string[];
}> {
  const content = (Array.isArray(r.content) ? r.content : []) as McpContent[];
  const blocks: (TextBlockParam | ImageBlockParam)[] = [];
  const pictures: string[] = [];
  const texts: string[] = [];
  for (const c of content) {
    if (c.type === "text") {
      texts.push(c.text ?? "");
      blocks.push({
        type: "text",
        text: c.text === "" ? "(no text)" : (c.text ?? "(no text)"),
      });
    } else if (c.type === "image" && typeof c.data === "string") {
      const type = c.mimeType ?? "image/png";
      const bytes = Buffer.from(c.data, "base64");
      const name = `${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}.${type.split("/")[1] ?? "png"}`;
      await fsp.mkdir(path.join(dir, "pictures"), { recursive: true });
      await fsp.writeFile(path.join(dir, "pictures", name), bytes);
      pictures.push(name);
      blocks.push({
        type: "image",
        source: {
          type: "base64",
          media_type: type as "image/png",
          data: c.data,
        },
      });
    } else if (c.type === "resource" || c.type === "resource_link") {
      const text = JSON.stringify(c).slice(0, 2000);
      texts.push(text);
      blocks.push({ type: "text", text });
    }
  }
  if (blocks.length === 0) {
    blocks.push({ type: "text", text: "(no text)" });
  }
  return { text: texts.join("\n"), blocks, pictures };
}

/** The session the story is in: of the server's, the one with the most beats. */
async function storySession(home: string): Promise<string | null> {
  const root = path.join(home, "sessions");
  let best: { id: string; beats: number; time: number } | null = null;
  for (const id of await fsp.readdir(root).catch(() => [] as string[])) {
    const file = path.join(root, id, "session.json");
    try {
      const record = JSON.parse(await fsp.readFile(file, "utf8")) as {
        beats?: unknown[];
      };
      const beats = record.beats?.length ?? 0;
      const time = (await fsp.stat(file)).mtimeMs;
      if (
        best === null ||
        beats > best.beats ||
        (beats === best.beats && time > best.time)
      ) {
        best = { id, beats, time };
      }
    } catch {
      // A folder without a record holds no story.
    }
  }
  return best === null || best.beats === 0 ? null : best.id;
}

/** Whether an API error says the conversation outgrew the context. */
function contextError(err: unknown): boolean {
  return /prompt is too long|context (window|length)|too many tokens/i.test(
    String((err as { message?: unknown }).message ?? err),
  );
}

/** Writes one story. Its folder holds the record; the result is its meta.json. */
export async function author(o: AuthorOptions): Promise<AuthorMeta> {
  const { anthropic, model, prompt, dir } = o;
  await fsp.mkdir(dir, { recursive: true });
  const home = await tempDir("vizmode-bench-");
  const started = Date.now();
  const elapsed = () => Date.now() - started;
  const transcript = fs.createWriteStream(path.join(dir, "transcript.jsonl"));
  const calls = fs.createWriteStream(path.join(dir, "mcp.jsonl"));
  let usage: Usage = NO_USAGE;
  let micros = 0;
  let requests = 0;
  let toolCalls = 0;
  let firstCommit: number | null = null;
  let asked = false;
  let ending: Ending = "done";
  let failure: string | null = null;
  let network = "";
  const messages: MessageParam[] = [{ role: "user", content: prompt.prompt }];
  let seen = 0;
  const { client, network: networkLog } = await connect(home, dir);
  network = networkLog;
  try {
    const tools = toolsFor((await client.listTools()).tools);
    const system = [
      {
        type: "text" as const,
        text: systemPrompt(client.getInstructions() ?? ""),
        cache_control: { type: "ephemeral" as const },
      },
    ];
    let failures = 0;
    for (;;) {
      if (requests >= CAPS.requests) {
        ending = "cap-requests";
        break;
      }
      if (toolCalls >= CAPS.toolCalls) {
        ending = "cap-tool-calls";
        break;
      }
      if (elapsed() >= CAPS.minutes * 60_000) {
        ending = "cap-time";
        break;
      }
      if (micros >= (BREAKER[model] ?? Infinity)) {
        ending = "cap-dollars";
        break;
      }
      const t0 = Date.now();
      let m: Message;
      try {
        // Streamed: the SDK refuses a long output limit without it.
        m = await anthropic.messages
          .stream({
            model,
            max_tokens: CAPS.outputTokens,
            thinking: { type: "adaptive", display: "summarized" },
            ...(o.effort === undefined
              ? {}
              : { output_config: { effort: o.effort } }),
            system,
            tools,
            messages: cached(messages),
          })
          .finalMessage();
      } catch (err) {
        failure = err instanceof Error ? err.message : String(err);
        if (contextError(err)) {
          ending = "context";
          break;
        }
        if (++failures >= 3) {
          ending = "infrastructure";
          break;
        }
        o.log?.(
          `  request failed (${failures} in a row): ${failure.slice(0, 200)}`,
        );
        continue;
      }
      failures = 0;
      failure = null;
      requests++;
      const u = usageOf(m);
      const cost = requestMicros(model, u);
      usage = addUsage(usage, u);
      micros += cost;
      const record: RequestRecord = {
        n: requests,
        at: t0 - started,
        ms: Date.now() - t0,
        stopReason: m.stop_reason,
        usage: u,
        micros: cost,
        content: m.content,
        sent: messages.slice(seen),
      };
      transcript.write(`${JSON.stringify(record)}\n`);
      messages.push({ role: "assistant", content: m.content });
      seen = messages.length;
      if (m.stop_reason === "refusal") {
        ending = "refusal";
        break;
      }
      const uses = m.content.filter((b) => b.type === "tool_use");
      if (uses.length === 0 && m.stop_reason === "max_tokens") {
        // Cut off before it said or called anything: the turn ends there,
        // as a chat app's would.
        ending = "cap-output";
        break;
      }
      if (uses.length === 0) {
        const text = m.content
          .filter((b) => b.type === "text")
          .map((b) => b.text)
          .join("\n");
        if (firstCommit === null && /\?/.test(text)) {
          if (asked) {
            ending = "asked-twice";
            break;
          }
          // The one reply a clarifying question gets.
          asked = true;
          messages.push({ role: "user", content: prompt.ifAsked });
          continue;
        }
        ending = "done";
        break;
      }
      const cut = m.stop_reason === "max_tokens";
      const results: ContentBlockParam[] = [];
      for (const u of uses) {
        toolCalls++;
        const input = (u.input ?? {}) as Record<string, unknown>;
        const c0 = Date.now();
        if (cut) {
          const text =
            "This call was cut off at the output limit, so it was not run: send it again, smaller.";
          const rec: CallRecord = {
            n: toolCalls,
            request: requests,
            at: c0 - started,
            ms: 0,
            name: u.name,
            input,
            isError: true,
            text,
            pictures: [],
            cut: true,
          };
          calls.write(`${JSON.stringify(rec)}\n`);
          results.push({
            type: "tool_result",
            tool_use_id: u.id,
            content: text,
            is_error: true,
          });
          continue;
        }
        const r = await client
          .callTool({ name: u.name, arguments: input })
          .catch((err: unknown) => ({
            content: [{ type: "text", text: String(err) }],
            isError: true,
            _meta: undefined,
          }));
        const answer = await answerOf(r, dir);
        const meta = (r as { _meta?: Record<string, unknown> })._meta;
        const beat = (
          meta?.["vizmode.ai/beat"] as { beat?: unknown } | undefined
        )?.beat;
        const isError = r.isError === true;
        if (
          u.name === "scene_beat" &&
          !isError &&
          firstCommit === null &&
          answer.text.startsWith("ok:")
        ) {
          firstCommit = (Date.now() - started) / 1000;
        }
        const rec: CallRecord = {
          n: toolCalls,
          request: requests,
          at: c0 - started,
          ms: Date.now() - c0,
          name: u.name,
          input,
          isError,
          text: answer.text,
          pictures: answer.pictures,
          ...(typeof beat === "string" ? { beat } : {}),
        };
        calls.write(`${JSON.stringify(rec)}\n`);
        results.push({
          type: "tool_result",
          tool_use_id: u.id,
          content: answer.blocks,
          ...(isError ? { is_error: true } : {}),
        });
      }
      messages.push({ role: "user", content: results });
    }
  } catch (err) {
    failure = err instanceof Error ? (err.stack ?? err.message) : String(err);
    ending = "infrastructure";
  } finally {
    await client.close().catch(() => undefined);
    await new Promise((resolve) => transcript.end(resolve));
    await new Promise((resolve) => calls.end(resolve));
  }
  // The home as the server left it, its sessions, catalog and any
  // feedback the model filed, so the story is drawn and judged again
  // from it alone.
  const session = await storySession(home);
  await fsp.cp(home, path.join(dir, "home"), { recursive: true });
  await fsp.rm(home, { recursive: true, force: true });
  const refused = (await fsp.readFile(network, "utf8").catch(() => ""))
    .split("\n")
    .filter((l) => l !== "");
  const meta: AuthorMeta = {
    prompt: prompt.id,
    promptVersion: prompt.version,
    model,
    run: o.run,
    effort: o.effort ?? "default",
    harness: HARNESS_VERSION,
    commit: o.commit,
    started: new Date(started).toISOString(),
    ending,
    failure,
    requests,
    toolCalls,
    usage,
    micros,
    seconds: elapsed() / 1000,
    firstCommit,
    asked,
    session,
    network: refused,
  };
  await fsp.writeFile(
    path.join(dir, "meta.json"),
    `${JSON.stringify(meta, null, 2)}\n`,
  );
  return meta;
}
