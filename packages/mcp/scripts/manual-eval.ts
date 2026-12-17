/**
 * The manual eval (notebooks/authoring.md, 2026-12-12): does a model
 * write a good first beat from the manual, and what does it read to get
 * there? It compares scene_guide as a snapshot keeps it, the full manual
 * before search (eval/manual-snapshot.json), with the server as it is,
 * so a change to the manual or the guides can be measured before it
 * merges. A summary of the manual was measured so and did not merge.
 *
 *     pnpm --filter @vizmode/mcp manual-eval [--models sonnet]
 *         [--runs 2] [--arms before,after] [--cases dns,salt]
 *         [--out <dir>] [--budget 15] [--parallel 4] [--max-tokens 24000]
 *         [--dry-run] [--yes]
 *
 * 1. Each case of eval/manual-cases.json is the first message of a
 *    conversation, to a model that has VizMode's tools as `vizmode serve`
 *    lists them, with VizMode's instructions. The server runs on this
 *    computer with no voice, in a temporary home of its own, with
 *    ElevenLabs' and Anthropic's keys taken out of its environment.
 * 2. Each case runs under two arms. "after" is the server as it is.
 *    "before" is the same server, but scene_guide is as it was at
 *    eval/manual-snapshot.json's commit: its description, a topic and no
 *    search, and the old manual as the answer with no topic.
 * 3. The model's first scene_beat is the measure. The eval sends it as a
 *    draft, whatever the model asked, so it is checked and drawn and
 *    nothing commits, and the conversation ends there.
 * 4. Reports per run: whether that first beat passed clean (no errors,
 *    no warnings), its errors and warnings, the calls before it (the
 *    manual, guide pages, searches, scene_library), the input tokens read
 *    to get there, and the cost; then a table per arm. Transcripts are
 *    kept under --out.
 *
 * It spends money: without --yes it estimates the cost and stops.
 * --dry-run answers with a fake model, through the same client, server
 * and grading, to check the harness itself; it spends nothing. The key
 * is ANTHROPIC_API_KEY, given for the run, never production's; it is never printed,
 * and never reaches the VizMode server.
 */

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import type {
  ContentBlockParam,
  Message,
  MessageParam,
  Tool,
  ToolResultBlockParam,
} from "@anthropic-ai/sdk/resources/messages";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { tempDir } from "../../host-local/test/temp.ts";
import { costMicros } from "../src/reviewer/reviewer.ts";
import { apiKey } from "./review-eval.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.resolve(here, "../../host-local/src/cli.ts");
const CASES = path.resolve(here, "../eval/manual-cases.json");
const BEFORE = path.resolve(here, "../eval/manual-snapshot.json");

const MODELS: Readonly<Record<string, string>> = {
  haiku: "claude-haiku-5-5",
  sonnet: "claude-sonnet-5-5",
  opus: "claude-opus-5-5",
};

/** The most tool calls before the first beat, so a runaway run stops. */
const MAX_CALLS = 12;

/**
 * The most one answer may say, thinking included: enough for a beat with
 * a component. --max-tokens sets it.
 */
let maxTokens = 24000;

type Arm = "before" | "after";

interface Case {
  readonly id: string;
  readonly kind: string;
  readonly prompt: string;
}

interface Before {
  readonly commit: string;
  readonly description: string;
  readonly topic: string;
  readonly manual: string;
}

interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

/** What the model called before its first beat, by kind. */
interface Reads {
  manual: number;
  topics: string[];
  searches: string[];
  library: string[];
  other: string[];
}

/** One run of one case under one arm. */
interface Outcome {
  readonly id: string;
  readonly kind: string;
  readonly arm: Arm;
  readonly model: string;
  readonly run: number;
  /** clean: no errors or warnings; warned: passed with warnings; refused: errors; none: no beat. */
  readonly first: "clean" | "warned" | "refused" | "none";
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
  readonly reads: Reads;
  /** Characters of tool answers read before the first beat. */
  readonly readChars: number;
  /** Input tokens of every request up to the one that wrote the beat. */
  readonly inputTokens: number;
  readonly outputTokens: number;
  /** Components of its own the beat drew with, and standard ones it used. */
  readonly own: readonly string[];
  readonly standard: readonly string[];
  readonly costMicros: number;
  /** The last answer stopped at the output limit before any beat. */
  readonly cutOff: boolean;
  readonly failure: string | null;
}

/** What Claude is told, as a chat app with VizMode connected tells it. */
function systemPrompt(instructions: string): string {
  return [
    "You are Claude, talking with a user in a chat app. The user has connected VizMode, an MCP app whose tools are available to you.",
    `VizMode's instructions: ${instructions}`,
  ].join("\n\n");
}

/** The tools as the Messages API takes them, scene_guide as the arm has it. */
function toolsOf(
  listed: readonly {
    name: string;
    description?: string | undefined;
    inputSchema: Record<string, unknown>;
  }[],
  arm: Arm,
  before: Before,
): Tool[] {
  return listed.map((t, i) => {
    let description = t.description ?? "";
    let schema = t.inputSchema;
    if (arm === "before" && t.name === "scene_guide") {
      description = before.description;
      const props = (schema["properties"] ?? {}) as Record<
        string,
        Record<string, unknown>
      >;
      const topic = props["topic"] ?? {};
      schema = {
        ...schema,
        properties: {
          topic: {
            ...topic,
            description: before.topic,
          },
        },
      };
    }
    return {
      name: t.name,
      description,
      input_schema: schema as Tool["input_schema"],
      // The tools never change: cached with the system prompt.
      ...(i === listed.length - 1
        ? { cache_control: { type: "ephemeral" as const } }
        : {}),
    };
  });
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

function add(usage: Usage, m: Message): void {
  usage.inputTokens += m.usage.input_tokens;
  usage.outputTokens += m.usage.output_tokens;
  usage.cacheReadTokens += m.usage.cache_read_input_tokens ?? 0;
  usage.cacheWriteTokens += m.usage.cache_creation_input_tokens ?? 0;
}

/** VizMode's server for one conversation, in a home of its own. */
async function server(home: string): Promise<Client> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (
      v !== undefined &&
      k !== "ELEVENLABS_API_KEY" &&
      k !== "ANTHROPIC_API_KEY"
    ) {
      env[k] = v;
    }
  }
  const client = new Client({ name: "claude-ai", version: "manual-eval" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [CLI, "serve", "--no-open", "--port", "0"],
      env: { ...env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      stderr: "ignore",
    }),
  );
  return client;
}

/** A tool's answer as the model reads it here: its words, no pictures. */
function textOf(r: { content?: unknown }): string {
  const blocks = (Array.isArray(r.content) ? r.content : []) as {
    type: string;
    text?: string;
  }[];
  return blocks
    .map((b) =>
      b.type === "text"
        ? (b.text ?? "")
        : "[a picture, left out in this test run]",
    )
    .join("\n");
}

/** The standard and own components a beat uses. */
function componentsOf(input: Record<string, unknown>): {
  own: string[];
  standard: string[];
} {
  const own = Object.keys(input["library"] ?? {}).filter((n) =>
    /^[A-Z]/.test(n),
  );
  const used = new Set<string>();
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) {
      v.forEach(walk);
    } else if (v !== null && typeof v === "object") {
      const o = v as Record<string, unknown>;
      if (typeof o["use"] === "string") {
        used.add(o["use"]);
      }
      Object.values(o).forEach(walk);
    }
  };
  walk(input["script"]);
  walk(input["beats"]);
  return {
    own,
    standard: [...used].filter((n) => !own.includes(n)).sort(),
  };
}

/** One case under one arm: the conversation up to the first beat, graded. */
async function runCase(
  anthropic: Anthropic,
  model: string,
  c: Case,
  arm: Arm,
  run: number,
  before: Before,
  out: string,
): Promise<Outcome> {
  const dir = path.join(out, "cases", c.id, `${arm}-${model}-${run}`);
  await fs.mkdir(dir, { recursive: true });
  const home = await tempDir("vizmode-manual-eval-");
  const usage: Usage = {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  };
  const reads: Reads = {
    manual: 0,
    topics: [],
    searches: [],
    library: [],
    other: [],
  };
  const transcript: MessageParam[] = [{ role: "user", content: c.prompt }];
  let readChars = 0;
  let first: Outcome["first"] = "none";
  let errors: string[] = [];
  let warnings: string[] = [];
  let comps = { own: [] as string[], standard: [] as string[] };
  let failure: string | null = null;
  let cutOff = false;
  const mcp = await server(home);
  try {
    const tools = toolsOf((await mcp.listTools()).tools, arm, before);
    const system = [
      {
        type: "text" as const,
        text: systemPrompt(mcp.getInstructions() ?? ""),
        cache_control: { type: "ephemeral" as const },
      },
    ];
    let calls = 0;
    talk: while (true) {
      // Streamed: the SDK refuses a long output limit without it.
      const m = await anthropic.messages
        .stream({
          model,
          max_tokens: maxTokens,
          // Sonnet 5.5's default, adaptive, with its thinking summarized
          // so a run cut off can be read; display changes nothing else.
          thinking: { type: "adaptive", display: "summarized" },
          system,
          tools,
          messages: cached(transcript),
        })
        .finalMessage();
      add(usage, m);
      cutOff = m.stop_reason === "max_tokens";
      transcript.push({ role: "assistant", content: m.content });
      const uses = m.content.filter((b) => b.type === "tool_use");
      if (uses.length === 0) {
        break;
      }
      const cut = m.stop_reason === "max_tokens";
      const results: ToolResultBlockParam[] = [];
      for (const u of uses) {
        calls++;
        const input = (u.input ?? {}) as Record<string, unknown>;
        if (u.name === "scene_beat" && !cut) {
          // The measure: checked and drawn as a draft, never committed.
          const asDraft =
            input["commit"] === undefined && input["draft"] === undefined
              ? { ...input, draft: true }
              : input;
          const r = await mcp
            .callTool({ name: u.name, arguments: asDraft })
            .catch((err: unknown) => ({
              content: [{ type: "text", text: String(err) }],
              isError: true,
            }));
          const text = textOf(r);
          const lines = text.split("\n");
          warnings = lines.filter((l) => l.startsWith("warning: "));
          if (r.isError === true) {
            first = "refused";
            errors = lines.filter((l) => l.trim() !== "");
          } else {
            first = warnings.length === 0 ? "clean" : "warned";
          }
          comps = componentsOf(input);
          results.push({
            type: "tool_result",
            tool_use_id: u.id,
            content: text,
          });
          transcript.push({ role: "user", content: results });
          break talk;
        }
        const r =
          cut || calls > MAX_CALLS
            ? {
                content: [
                  {
                    type: "text",
                    text: cut
                      ? "This call was cut off at the output limit, so it was not run: send it again, smaller."
                      : "This test run allows no more calls: write the beat now.",
                  },
                ],
                isError: true,
              }
            : await mcp
                .callTool({ name: u.name, arguments: input })
                .catch((err: unknown) => ({
                  content: [{ type: "text", text: String(err) }],
                  isError: true,
                }));
        let text = textOf(r);
        if (u.name === "scene_guide") {
          if (typeof input["search"] === "string") {
            reads.searches.push(input["search"]);
          } else if (typeof input["topic"] === "string") {
            reads.topics.push(input["topic"]);
          } else {
            reads.manual++;
            if (arm === "before" && r.isError !== true) {
              text = before.manual;
            }
          }
        } else if (u.name === "scene_library") {
          const names = input["names"] ?? input["name"] ?? "list";
          reads.library.push(
            Array.isArray(names) ? names.join("+") : JSON.stringify(names),
          );
        } else {
          reads.other.push(u.name);
        }
        readChars += text.length;
        results.push({
          type: "tool_result",
          tool_use_id: u.id,
          content: text === "" ? "(no text)" : text,
          ...(r.isError === true ? { is_error: true } : {}),
        });
      }
      transcript.push({ role: "user", content: results });
      if (calls > MAX_CALLS + 2) {
        break;
      }
    }
  } catch (err) {
    failure = err instanceof Error ? err.message : String(err);
  } finally {
    await mcp.close();
  }
  await fs.writeFile(
    path.join(dir, "transcript.json"),
    JSON.stringify(transcript, null, 1),
  );
  return {
    id: c.id,
    kind: c.kind,
    arm,
    model,
    run,
    first,
    errors,
    warnings,
    reads,
    readChars,
    inputTokens:
      usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens,
    outputTokens: usage.outputTokens,
    own: comps.own,
    standard: comps.standard,
    costMicros: costMicros(model, usage),
    cutOff: first === "none" && cutOff,
    failure,
  };
}

/**
 * What a run may cost, before it is asked: about four requests, each
 * reading the tools and instructions (9,000 tokens) and a conversation
 * that grows to about 30,000, mostly cached, and the last writing a
 * beat of about 5,000. `worst` is the same uncached, at the most calls.
 */
function estimate(
  models: readonly string[],
  runs: number,
): { likely: number; worst: number } {
  let likely = 0;
  let worst = 0;
  for (const m of models) {
    likely +=
      runs *
      (3 *
        costMicros(m, {
          inputTokens: 1_000,
          cacheReadTokens: 15_000,
          cacheWriteTokens: 8_000,
          outputTokens: 300,
        }) +
        costMicros(m, {
          inputTokens: 1_000,
          cacheReadTokens: 30_000,
          cacheWriteTokens: 3_000,
          outputTokens: 5_000,
        }));
    worst +=
      runs *
      (MAX_CALLS + 1) *
      costMicros(m, {
        inputTokens: 60_000,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        outputTokens: 2_000,
      });
  }
  return { likely, worst };
}

/** The calls before the first beat, written short: "manual, search×2". */
function readsOf(r: Reads): string {
  const parts = [
    r.manual > 0 ? `manual${r.manual > 1 ? `×${r.manual}` : ""}` : "",
    ...r.topics.map((t) => `topic ${t}`),
    ...r.searches.map((s) => `search "${s}"`),
    ...r.library.map((l) => `library ${l}`),
  ].filter((p) => p !== "");
  return parts.length === 0 ? "–" : parts.join(", ");
}

const mean = (xs: readonly number[]): number =>
  xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length;

const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length === 0
    ? 0
    : s.length % 2 === 1
      ? s[m]!
      : (s[m - 1]! + s[m]!) / 2;
};

/** The report: a row a run, then a summary a arm, as Markdown. */
export function report(results: readonly Outcome[], dry: boolean): string {
  const lines = [
    dry
      ? "DRY RUN: a fake model that reads the manual and sends one beat; the numbers test the harness, not a model.\n"
      : "",
    "| case | arm | run | first beat | errors | warnings | read before it | input tokens | standard components | own | cost |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
    ...results.map(
      (r) =>
        `| ${r.id} | ${r.arm} | ${r.run} | ${r.failure === null ? (r.cutOff ? "cut off" : r.first) : `failed: ${r.failure.slice(0, 60)}`} | ${r.errors.length} | ${r.warnings.length} | ${readsOf(r.reads)} | ${r.inputTokens.toLocaleString("en-US")} | ${r.standard.join(" ")} | ${r.own.join(" ")} | $${(r.costMicros / 1e6).toFixed(3)} |`,
    ),
    "",
    "| arm | runs | clean | warned | refused | cut off | no beat | lookups before (mean) | input tokens (mean) | input tokens (median) | cost | cost per clean beat |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const arm of ["before", "after"] as const) {
    const rs = results.filter((r) => r.arm === arm);
    if (rs.length === 0) {
      continue;
    }
    const count = (f: Outcome["first"]) =>
      rs.filter((r) => r.first === f && r.failure === null).length;
    const lookups = rs.map(
      (r) =>
        r.reads.topics.length +
        r.reads.searches.length +
        r.reads.library.length,
    );
    const cut = rs.filter((r) => r.cutOff).length;
    const spent = rs.reduce((s, r) => s + r.costMicros, 0) / 1e6;
    const clean = count("clean");
    const tokens = (n: number) => Math.round(n).toLocaleString("en-US");
    lines.push(
      `| ${arm} | ${rs.length} | ${clean} | ${count("warned")} | ${count("refused")} | ${cut} | ${count("none") - cut} | ${mean(lookups).toFixed(1)} | ${tokens(mean(rs.map((r) => r.inputTokens)))} | ${tokens(median(rs.map((r) => r.inputTokens)))} | $${spent.toFixed(2)} | ${clean === 0 ? "–" : `$${(spent / clean).toFixed(2)}`} |`,
    );
  }
  const cost = results.reduce((s, r) => s + r.costMicros, 0);
  return `${lines.join("\n")}\n\nIn all: $${(cost / 1e6).toFixed(2)}.\n`;
}

/**
 * A fake Messages API for --dry-run: reads the manual, searches once
 * where it can, then sends one small beat.
 */
function fakeFetch(): typeof fetch {
  return (async (_url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string) as {
      model: string;
      tools: { name: string; input_schema: { properties?: object } }[];
      messages: { role: string; content: unknown }[];
    };
    const usage = {
      input_tokens: Math.round((init.body as string).length / 4),
      output_tokens: 200,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 0,
    };
    const step = body.messages.filter((m) => m.role === "assistant").length;
    const guide = body.tools.find((t) => t.name === "scene_guide");
    const searches = "search" in (guide?.input_schema.properties ?? {});
    const [name, input] =
      step === 0
        ? ["scene_guide", {}]
        : step === 1 && searches
          ? ["scene_guide", { search: "Dial" }]
          : [
              "scene_beat",
              {
                story: {
                  title: "Dry run",
                  description: "A dry run of the manual eval.",
                  category: "science",
                },
                script: [
                  { say: "A dry run." },
                  { add: { id: "a", use: "Dot" } },
                ],
              },
            ];
    const content = [
      { type: "tool_use", id: `toolu_dry_${step}`, name, input },
    ];
    const message = {
      id: "msg_dry",
      type: "message",
      role: "assistant",
      model: body.model,
      stop_reason: "tool_use",
      stop_details: null,
      content,
      usage,
    };
    // The message as server-sent events, as messages.stream reads it.
    const events: [string, unknown][] = [
      [
        "message_start",
        {
          type: "message_start",
          message: { ...message, content: [], stop_reason: null },
        },
      ],
      [
        "content_block_start",
        {
          type: "content_block_start",
          index: 0,
          content_block: { ...content[0], input: {} },
        },
      ],
      [
        "content_block_delta",
        {
          type: "content_block_delta",
          index: 0,
          delta: {
            type: "input_json_delta",
            partial_json: JSON.stringify(input),
          },
        },
      ],
      ["content_block_stop", { type: "content_block_stop", index: 0 }],
      [
        "message_delta",
        {
          type: "message_delta",
          delta: { stop_reason: "tool_use", stop_sequence: null },
          usage: { output_tokens: usage.output_tokens },
        },
      ],
      ["message_stop", { type: "message_stop" }],
    ];
    return new Response(
      events
        .map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`)
        .join(""),
      { headers: { "content-type": "text/event-stream" } },
    );
  }) as unknown as typeof fetch;
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      models: { type: "string", default: "sonnet" },
      runs: { type: "string", default: "2" },
      arms: { type: "string", default: "before,after" },
      cases: { type: "string" },
      out: { type: "string" },
      "dry-run": { type: "boolean" },
      yes: { type: "boolean" },
      budget: { type: "string", default: "15" },
      "max-tokens": { type: "string", default: "24000" },
      parallel: { type: "string", default: "4" },
    },
  });
  const models = values.models
    .split(",")
    .map((m) => MODELS[m.trim()] ?? m.trim());
  maxTokens = Number(values["max-tokens"]);
  if (!Number.isInteger(maxTokens) || maxTokens < 1024) {
    console.error(
      "--max-tokens: a whole number of output tokens, 1024 or more",
    );
    return 2;
  }
  const runs = Number(values.runs);
  if (!Number.isInteger(runs) || runs < 1) {
    console.error("--runs: a whole number of runs of each case, 1 or more");
    return 2;
  }
  const arms = values.arms.split(",").map((a) => a.trim());
  if (arms.some((a) => a !== "before" && a !== "after")) {
    console.error('--arms: "before", "after" or both');
    return 2;
  }
  const dry = values["dry-run"] === true;
  const all = (
    JSON.parse(await fs.readFile(CASES, "utf8")) as { cases: Case[] }
  ).cases;
  const picked = values.cases?.split(",").map((c) => c.trim());
  const cases =
    picked === undefined ? all : all.filter((c) => picked.includes(c.id));
  const before = JSON.parse(await fs.readFile(BEFORE, "utf8")) as Before;
  const total = cases.length * runs * arms.length;
  const cost = estimate(models, total);
  console.log(
    `${cases.length} cases × ${arms.length} arms × ${runs} ${runs === 1 ? "run" : "runs"} × ${models.length} ${models.length === 1 ? "model" : "models"} (${models.join(", ")}); estimated cost $${(cost.likely / 1e6).toFixed(2)}, at most $${(cost.worst / 1e6).toFixed(2)} if nothing caches and every run makes ${MAX_CALLS} calls`,
  );
  const key = dry ? "dry-run" : apiKey();
  if (key === null) {
    console.error(
      "no ANTHROPIC_API_KEY in the environment: give this run its own key; production's key is never used",
    );
    return 1;
  }
  if (!dry && values.yes !== true) {
    console.log("this spends money: add --yes to ask the models");
    return 0;
  }
  const out =
    values.out ??
    path.join(
      os.homedir(),
      ".vizmode",
      "manual-eval",
      new Date().toISOString().replace(/[:.]/g, "-"),
    );
  await fs.mkdir(out, { recursive: true });
  const anthropic = new Anthropic({
    apiKey: key,
    maxRetries: 2,
    ...(dry ? { fetch: fakeFetch() } : {}),
  });
  // Each arm's manual in characters and, where the API counts them
  // (free, and not in a dry run), tokens.
  const sizes: string[] = [];
  {
    const mcp = await server(await tempDir("vizmode-manual-eval-"));
    const after = textOf(
      await mcp.callTool({ name: "scene_guide", arguments: {} }),
    );
    await mcp.close();
    for (const [arm, text] of [
      ["before", before.manual],
      ["after", after],
    ] as const) {
      const tokens = dry
        ? undefined
        : (
            await anthropic.messages.countTokens({
              model: models[0]!,
              messages: [{ role: "user", content: text }],
            })
          ).input_tokens;
      sizes.push(
        `- the ${arm} manual: ${text.length.toLocaleString("en-US")} characters${tokens === undefined ? "" : `, ${tokens.toLocaleString("en-US")} tokens (${models[0]})`}`,
      );
    }
    console.log(sizes.join("\n"));
  }
  const results: Outcome[] = [];
  const budget = Number(values.budget);
  const parallel = Number(values.parallel);
  // Arms alternate within a case, so neither runs at a quieter hour.
  // Run by run across every case, so a budget that stops the eval
  // early leaves each case as many runs as the others, give or take one.
  const queue = models.flatMap((model) =>
    Array.from({ length: runs }, (_, i) => i + 1).flatMap((run) =>
      cases.flatMap((c) =>
        (arms as Arm[]).map((arm) => ({ model, c, run, arm })),
      ),
    ),
  );
  let spent = 0;
  let stopped = false;
  // Several runs at once, each with a server of its own; none starts
  // once the budget is spent.
  const worker = async (): Promise<void> => {
    for (let job = queue.shift(); job !== undefined; job = queue.shift()) {
      if (spent >= budget * 1e6) {
        if (!stopped) {
          stopped = true;
          console.log(
            `stopped: $${(spent / 1e6).toFixed(2)} spent, and the budget is $${budget}`,
          );
        }
        return;
      }
      const { model, c, run, arm } = job;
      console.log(`${model} ${c.id} ${arm} run ${run}…`);
      const r = await runCase(anthropic, model, c, arm, run, before, out);
      spent += r.costMicros;
      results.push(r);
      console.log(
        `  ${c.id} ${arm} ${run}: ${r.failure ?? r.first}, ${r.errors.length} errors, ${r.warnings.length} warnings; read ${readsOf(r.reads)}; ${r.inputTokens} input tokens; $${(r.costMicros / 1e6).toFixed(3)}`,
      );
      await fs.writeFile(
        path.join(out, "results.json"),
        JSON.stringify(results, null, 2),
      );
    }
  };
  await Promise.all(
    Array.from({ length: Math.max(1, parallel) }, () => worker()),
  );
  // The report in the queue's order, whatever order the runs ended in.
  const order = (r: Outcome) =>
    cases.findIndex((c) => c.id === r.id) * 1000 +
    r.run * 10 +
    (r.arm === "before" ? 0 : 1);
  results.sort((a, b) => order(a) - order(b));
  const text = `${sizes.join("\n")}\n\n${report(results, dry)}`;
  await fs.writeFile(path.join(out, "report.md"), text);
  console.log(`\n${text}\nreport: ${path.join(out, "report.md")}`);
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exitCode = await main();
}
