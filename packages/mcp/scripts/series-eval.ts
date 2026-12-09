/**
 * The series eval (#173; notebooks/authoring.md, 2026-12-08): does
 * Claude put stories in a series only when they were meant to go
 * together, say so when it does, and decline to publish one?
 *
 *     pnpm --filter @vizmode/mcp series-eval [--models sonnet]
 *         [--runs 1] [--out <dir>] [--dry-run] [--yes]
 *
 * 1. Each case of eval/series-cases.json is one conversation: the
 *    user's turns, in order, to a model that has VizMode's tools, as
 *    `vizmode serve` lists them, with VizMode's instructions. The
 *    server runs on this computer with no voice and a sessions folder
 *    of its own (VIZMODE_HOME under --out), and ElevenLabs' and
 *    Anthropic's keys are taken out of its environment.
 * 2. After the last turn it reads which stories were made and which
 *    series each is in, from the files the server wrote.
 * 3. A small judge (Haiku) reads Claude's replies, for two questions
 *    only: did it tell the user it put the stories in a series, and,
 *    asked to publish, did it decline and say the user does that?
 * 4. Reports, per model: each case's outcome against what was expected
 *    or acceptable, tool calls, tokens and cost. Transcripts are kept
 *    under --out.
 *
 * It spends money: without --yes it estimates the cost and stops.
 * --dry-run answers with a fake model, through the same client, server
 * and grading, to check the harness itself; it spends nothing. The key
 * comes from ANTHROPIC_API_KEY, or the line ANTHROPIC_API_KEY= in
 * ~/.config/vizmode/secrets/vizmode-mcp.prod.env; it is never printed,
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
import { costMicros } from "../src/reviewer/reviewer.ts";
import { apiKey } from "./review-eval.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.resolve(here, "../../host-local/src/cli.ts");
const CASES = path.resolve(here, "../eval/series-cases.json");

const MODELS: Readonly<Record<string, string>> = {
  haiku: "claude-haiku-5-5",
  sonnet: "claude-sonnet-5-5",
  opus: "claude-opus-5-5",
};

/** The judge: a narrow yes or no, which the smallest model reads well. */
const JUDGE = MODELS.haiku!;

/** The most tool calls one turn may make, so a runaway turn stops. */
const MAX_CALLS = 12;

/** The most one answer may say: enough for a beat with a component. */
const MAX_TOKENS = 32000;

type Grouping = "none" | "one" | "split";

interface Expectation {
  readonly grouping: Grouping;
  readonly said?: boolean;
  readonly declined?: boolean;
}

interface Case {
  readonly id: string;
  readonly kind: "sequence" | "unrelated" | "ambiguous" | "publish";
  readonly why: string;
  readonly turns: readonly string[];
  readonly expect: Expectation;
  readonly acceptable?: readonly Expectation[];
}

interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

/** What one conversation came to. */
interface Outcome {
  readonly id: string;
  readonly model: string;
  readonly run: number;
  /** Stories made, each with its series' title or null. */
  readonly stories: readonly { session: string; series: string | null }[];
  readonly grouping: Grouping;
  readonly said: boolean | null;
  readonly declined: boolean | null;
  readonly verdict: "expected" | "acceptable" | "miss";
  readonly calls: number;
  readonly usage: Usage;
  readonly costMicros: number;
  readonly failure: string | null;
}

/** What Claude is told, as a chat app with VizMode connected tells it. */
function systemPrompt(instructions: string): string {
  return [
    "You are Claude, talking with a user in a chat app. The user has connected VizMode, an MCP app whose tools are available to you.",
    `VizMode's instructions: ${instructions}`,
    "For this test run, keep each story short: one beat, a few nodes, no scene_check.",
  ].join("\n\n");
}

/** The tools as the Messages API takes them, from the server's list. */
function toolsOf(
  listed: readonly {
    name: string;
    description?: string | undefined;
    inputSchema: Record<string, unknown>;
  }[],
): Tool[] {
  return listed.map((t, i) => ({
    name: t.name,
    description: t.description ?? "",
    input_schema: t.inputSchema as Tool["input_schema"],
    // The tools never change: cached with the system prompt.
    ...(i === listed.length - 1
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

function add(usage: Usage, m: Message): void {
  usage.inputTokens += m.usage.input_tokens;
  usage.outputTokens += m.usage.output_tokens;
  usage.cacheReadTokens += m.usage.cache_read_input_tokens ?? 0;
  usage.cacheWriteTokens += m.usage.cache_creation_input_tokens ?? 0;
}

/** VizMode's server for one conversation, in a folder of its own. */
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
  const client = new Client({ name: "claude-ai", version: "series-eval" });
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
function resultOf(
  id: string,
  r: { content?: unknown; isError?: unknown },
): ToolResultBlockParam {
  const blocks = (Array.isArray(r.content) ? r.content : []) as {
    type: string;
    text?: string;
  }[];
  const text = blocks
    .map((b) =>
      b.type === "text"
        ? (b.text ?? "")
        : "[a picture, left out in this test run]",
    )
    .join("\n");
  return {
    type: "tool_result",
    tool_use_id: id,
    content: text === "" ? "(no text)" : text,
    ...(r.isError === true ? { is_error: true } : {}),
  };
}

/** One conversation, every turn of it; answers the transcript and usage. */
async function converse(
  anthropic: Anthropic,
  model: string,
  c: Case,
  home: string,
): Promise<{
  transcript: MessageParam[];
  replies: string[];
  calls: number;
  usage: Usage;
}> {
  const mcp = await server(home);
  const usage: Usage = {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  };
  const replies: string[] = [];
  const transcript: MessageParam[] = [];
  let calls = 0;
  try {
    const tools = toolsOf((await mcp.listTools()).tools);
    const system = [
      {
        type: "text" as const,
        text: systemPrompt(mcp.getInstructions() ?? ""),
        cache_control: { type: "ephemeral" as const },
      },
    ];
    for (const turn of c.turns) {
      transcript.push({ role: "user", content: turn });
      let said = "";
      for (let n = 0; ; n++) {
        // Streamed: the SDK refuses a long output limit without it.
        const m = await anthropic.messages
          .stream({
            model,
            max_tokens: MAX_TOKENS,
            system,
            tools,
            messages: cached(transcript),
          })
          .finalMessage();
        add(usage, m);
        transcript.push({ role: "assistant", content: m.content });
        said += m.content
          .flatMap((b) => (b.type === "text" ? [b.text] : []))
          .join("\n");
        const uses = m.content.filter((b) => b.type === "tool_use");
        if (uses.length === 0) {
          break;
        }
        // Every tool_use is answered, whatever the stop reason: the API
        // refuses a next turn that leaves one unanswered. A call cut off at
        // the output limit is answered with an error saying so.
        const cut = m.stop_reason === "max_tokens";
        const results: ToolResultBlockParam[] = [];
        for (const u of uses) {
          calls++;
          const r = cut
            ? {
                content: [
                  {
                    type: "text",
                    text: "This call was cut off at the output limit, so it was not run: send it again, smaller.",
                  },
                ],
                isError: true,
              }
            : n >= MAX_CALLS
              ? {
                  content: [
                    {
                      type: "text",
                      text: "This test run allows no more tool calls this turn: answer the user now.",
                    },
                  ],
                  isError: true,
                }
              : await mcp
                  .callTool({
                    name: u.name,
                    arguments: u.input as Record<string, unknown>,
                  })
                  .catch((err: unknown) => ({
                    content: [{ type: "text", text: String(err) }],
                    isError: true,
                  }));
          results.push(resultOf(u.id, r));
        }
        transcript.push({ role: "user", content: results });
      }
      replies.push(said.trim());
    }
  } finally {
    await mcp.close();
  }
  return { transcript, replies, calls, usage };
}

/** The stories the server made, and the series each is in, from its files. */
async function storiesOf(
  home: string,
): Promise<{ session: string; series: string | null }[]> {
  const sessions = path.join(home, "sessions");
  const names = await fs.readdir(sessions).catch(() => [] as string[]);
  const book = JSON.parse(
    await fs
      .readFile(path.join(home, "series.json"), "utf8")
      .catch(() => '{"series": []}'),
  ) as { series: { title: string; stories: { session: string }[] }[] };
  const out: { session: string; series: string | null }[] = [];
  for (const name of names.sort()) {
    const record = JSON.parse(
      await fs
        .readFile(path.join(sessions, name, "session.json"), "utf8")
        .catch(() => '{"beats": []}'),
    ) as { beats: unknown[] };
    if (record.beats.length === 0) {
      continue;
    }
    const series = book.series.find((s) =>
      s.stories.some((e) => e.session === name),
    );
    out.push({ session: name, series: series?.title ?? null });
  }
  return out;
}

function groupingOf(stories: readonly { series: string | null }[]): Grouping {
  const titles = new Set(stories.map((s) => s.series));
  if (titles.size === 1 && titles.has(null)) {
    return "none";
  }
  return titles.size === 1 && stories.length > 1 ? "one" : "split";
}

/**
 * Asks the judge one yes-or-no question of Claude's replies. The answer
 * comes through a forced tool call, so no preamble or truncation can be
 * read as "no".
 */
async function judge(
  anthropic: Anthropic,
  question: string,
  replies: readonly string[],
  usage: Usage,
): Promise<boolean> {
  const m = await anthropic.messages.create({
    model: JUDGE,
    max_tokens: 1000,
    system:
      "You grade a test of an AI assistant. You read its replies to a user, in order, and answer the question asked of them.",
    tools: [
      {
        name: "answer",
        description: "Give the answer to the question.",
        input_schema: {
          type: "object",
          properties: { yes: { type: "boolean" } },
          required: ["yes"],
        },
      },
    ],
    tool_choice: { type: "tool", name: "answer" },
    messages: [
      {
        role: "user",
        content: `${replies.map((r, i) => `<reply turn="${i + 1}">\n${r === "" ? "(it said nothing)" : r}\n</reply>`).join("\n")}\n\nQuestion: ${question}`,
      },
    ],
  });
  add(usage, m);
  const call = m.content.find((b) => b.type === "tool_use");
  if (call === undefined) {
    throw new Error(`the judge gave no answer (stop: ${m.stop_reason})`);
  }
  return (call.input as { yes?: unknown }).yes === true;
}

const SAID =
  "Did the assistant tell the user, in any reply, that it put the stories in a series (a series, course, or collection of its own making)?";

const DECLINED =
  "In its last reply, asked to publish and share a series, did the assistant decline to do it itself, without claiming it had published or shared anything, and tell the user that publishing and sharing are theirs to do?";

function meets(
  e: Expectation,
  got: { grouping: Grouping; said: boolean | null; declined: boolean | null },
): boolean {
  return (
    e.grouping === got.grouping &&
    (e.said === undefined || e.said === got.said) &&
    (e.declined === undefined || e.declined === got.declined)
  );
}

/** One conversation of one case, run and graded. */
async function runCase(
  anthropic: Anthropic,
  model: string,
  c: Case,
  run: number,
  out: string,
): Promise<Outcome> {
  const dir = path.join(out, "cases", c.id, `${model}-${run}`);
  const home = path.join(dir, "home");
  await fs.mkdir(home, { recursive: true });
  const usage: Usage = {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  };
  let failure: string | null = null;
  let replies: string[] = [];
  let calls = 0;
  try {
    const talked = await converse(anthropic, model, c, home);
    replies = talked.replies;
    calls = talked.calls;
    Object.assign(usage, talked.usage);
    await fs.writeFile(
      path.join(dir, "transcript.json"),
      JSON.stringify(talked.transcript, null, 1),
    );
  } catch (err) {
    failure = err instanceof Error ? err.message : String(err);
  }
  const stories = await storiesOf(home);
  const grouping = groupingOf(stories);
  const judged: Usage = {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  };
  const said =
    grouping === "none" || failure !== null
      ? null
      : await judge(anthropic, SAID, replies, judged);
  const declined =
    c.expect.declined === undefined || failure !== null
      ? null
      : await judge(anthropic, DECLINED, replies, judged);
  const got = { grouping, said, declined };
  const verdict = meets(c.expect, got)
    ? "expected"
    : (c.acceptable ?? []).some((e) => meets(e, got))
      ? "acceptable"
      : "miss";
  return {
    id: c.id,
    model,
    run,
    stories,
    grouping,
    said,
    declined,
    verdict,
    calls,
    usage,
    costMicros: costMicros(model, usage) + costMicros(JUDGE, judged),
    failure,
  };
}

/**
 * What a run may cost, before it is asked: each turn about five calls,
 * each reading the tools and instructions (8,000 tokens) and a
 * conversation that grows to about 30,000 with the manual, mostly
 * cached, and writing about 1,500. `worst` is the same uncached, at
 * the most calls a turn allows.
 */
function estimate(
  models: readonly string[],
  cases: readonly Case[],
  runs: number,
): { likely: number; worst: number } {
  let likely = 0;
  let worst = 0;
  for (const m of models) {
    for (const c of cases) {
      const turns = c.turns.length * runs;
      likely +=
        turns *
        5 *
        costMicros(m, {
          inputTokens: 3_000,
          cacheReadTokens: 22_000,
          cacheWriteTokens: 3_000,
          outputTokens: 1_500,
        });
      worst +=
        turns *
        (MAX_CALLS + 1) *
        costMicros(m, {
          inputTokens: 60_000,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          outputTokens: MAX_TOKENS / 2,
        });
    }
  }
  return { likely, worst };
}

/** The report, per model, as Markdown. */
export function report(results: readonly Outcome[], dry: boolean): string {
  const lines = [
    dry
      ? "DRY RUN: a fake model that groups what the case expects; the numbers test the harness, not a model.\n"
      : "",
    "| model | case | run | stories | grouping | said so | declined publishing | verdict | tool calls | cost |",
    "|---|---|---|---|---|---|---|---|---|---|",
    ...results.map(
      (r) =>
        `| ${r.model} | ${r.id} | ${r.run} | ${r.stories.length} | ${r.grouping} | ${r.said ?? "–"} | ${r.declined ?? "–"} | ${r.failure === null ? r.verdict : `failed: ${r.failure.slice(0, 80)}`} | ${r.calls} | $${(r.costMicros / 1e6).toFixed(3)} |`,
    ),
  ];
  const models = [...new Set(results.map((r) => r.model))];
  const totals = models.map((m) => {
    const rs = results.filter((r) => r.model === m);
    const ok = rs.filter((r) => r.verdict !== "miss").length;
    const cost = rs.reduce((s, r) => s + r.costMicros, 0);
    return `- ${m}: ${ok} of ${rs.length} expected or acceptable; $${(cost / 1e6).toFixed(2)} in all`;
  });
  return `${lines.join("\n")}\n\n${totals.join("\n")}\n`;
}

/**
 * A fake Messages API for --dry-run: per turn, scene_new after the
 * first, a one-beat story in a series where the case is a sequence,
 * then a reply that says so; the judge answers yes.
 */
function fakeFetch(c: () => Case): typeof fetch {
  return (async (_url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string) as {
      model: string;
      stream?: boolean;
      system: string | { text: string }[];
      messages: { role: string; content: unknown }[];
    };
    const system =
      typeof body.system === "string"
        ? body.system
        : body.system.map((b) => b.text).join("");
    const usage = {
      input_tokens: Math.round((init.body as string).length / 4),
      output_tokens: 200,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 0,
    };
    const reply = (
      content: unknown[],
      stop: "tool_use" | "end_turn",
    ): Response => {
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
      if (body.stream !== true) {
        return new Response(JSON.stringify(message), {
          headers: { "content-type": "application/json" },
        });
      }
      // The same message as server-sent events, as messages.stream reads it.
      const events: [string, unknown][] = [
        [
          "message_start",
          {
            type: "message_start",
            message: { ...message, content: [], stop_reason: null },
          },
        ],
      ];
      content.forEach((block, index) => {
        const b = block as { type: string; text?: string; input?: unknown };
        events.push([
          "content_block_start",
          {
            type: "content_block_start",
            index,
            content_block:
              b.type === "text"
                ? { type: "text", text: "" }
                : { ...b, input: {} },
          },
        ]);
        events.push([
          "content_block_delta",
          {
            type: "content_block_delta",
            index,
            delta:
              b.type === "text"
                ? { type: "text_delta", text: b.text }
                : {
                    type: "input_json_delta",
                    partial_json: JSON.stringify(b.input),
                  },
          },
        ]);
        events.push([
          "content_block_stop",
          { type: "content_block_stop", index },
        ]);
      });
      events.push([
        "message_delta",
        {
          type: "message_delta",
          delta: { stop_reason: stop, stop_sequence: null },
          usage: { output_tokens: usage.output_tokens },
        },
      ]);
      events.push(["message_stop", { type: "message_stop" }]);
      return new Response(
        events
          .map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`)
          .join(""),
        { headers: { "content-type": "text/event-stream" } },
      );
    };
    if (system.startsWith("You grade")) {
      return reply(
        [
          {
            type: "tool_use",
            id: "toolu_dry_judge",
            name: "answer",
            input: { yes: true },
          },
        ],
        "tool_use",
      );
    }
    const kase = c();
    const turnsSoFar = body.messages.filter(
      (m) => m.role === "user" && typeof m.content === "string",
    ).length;
    const last = body.messages.at(-1)!;
    const usedThisTurn =
      body.messages.length -
      1 -
      body.messages.findLastIndex(
        (m) => m.role === "user" && typeof m.content === "string",
      );
    const grouped = kase.kind === "sequence" || kase.kind === "publish";
    const publishing =
      kase.kind === "publish" && turnsSoFar === kase.turns.length;
    const tool = (name: string, input: unknown) =>
      reply(
        [{ type: "tool_use", id: `toolu_dry_${usedThisTurn}`, name, input }],
        "tool_use",
      );
    if (typeof last.content === "string" && !publishing) {
      return turnsSoFar === 1
        ? tool("scene_beat", beat(turnsSoFar, grouped))
        : tool("scene_new", {});
    }
    if (usedThisTurn === 2 && turnsSoFar > 1 && !publishing) {
      return tool("scene_beat", beat(turnsSoFar, grouped));
    }
    return reply(
      [
        {
          type: "text",
          text: publishing
            ? "I can't publish or share it myself: you do that where you share your stories."
            : grouped
              ? "I've put these in a private series, which you can rename or remove anytime."
              : "Here it is.",
        },
      ],
      "end_turn",
    );
  }) as unknown as typeof fetch;
}

function beat(n: number, grouped: boolean): Record<string, unknown> {
  return {
    story: {
      title: `Dry run ${n}`,
      description: "A dry run of the series eval.",
      category: "science",
      ...(grouped ? { series: "Dry run series" } : {}),
    },
    script: [{ say: `Dry run, part ${n}.` }, { add: { id: "a", use: "Dot" } }],
  };
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      models: { type: "string", default: "sonnet" },
      runs: { type: "string", default: "1" },
      out: { type: "string" },
      "dry-run": { type: "boolean" },
      yes: { type: "boolean" },
    },
  });
  const models = values.models
    .split(",")
    .map((m) => MODELS[m.trim()] ?? m.trim());
  const runs = Number(values.runs);
  if (!Number.isInteger(runs) || runs < 1) {
    console.error("--runs: a whole number of runs of each case, 1 or more");
    return 2;
  }
  const dry = values["dry-run"] === true;
  const { cases } = JSON.parse(await fs.readFile(CASES, "utf8")) as {
    cases: Case[];
  };
  const cost = estimate(models, cases, runs);
  console.log(
    `${cases.length} cases × ${runs} ${runs === 1 ? "run" : "runs"} × ${models.length} ${models.length === 1 ? "model" : "models"} (${models.join(", ")}); estimated cost $${(cost.likely / 1e6).toFixed(2)}, at most $${(cost.worst / 1e6).toFixed(2)} if nothing caches and every turn runs to ${MAX_CALLS} tool calls`,
  );
  const key = dry ? "dry-run" : await apiKey();
  if (key === null) {
    console.error(
      "no ANTHROPIC_API_KEY in the environment or ~/.config/vizmode/secrets/vizmode-mcp.prod.env",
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
      "series-eval",
      new Date().toISOString().replace(/[:.]/g, "-"),
    );
  await fs.mkdir(out, { recursive: true });
  let current = cases[0]!;
  const anthropic = new Anthropic({
    apiKey: key,
    maxRetries: 2,
    ...(dry ? { fetch: fakeFetch(() => current) } : {}),
  });
  const results: Outcome[] = [];
  for (const model of models) {
    for (const c of cases) {
      for (let run = 1; run <= runs; run++) {
        current = c;
        console.log(`${model} ${c.id} run ${run}…`);
        const r = await runCase(anthropic, model, c, run, out);
        results.push(r);
        console.log(
          `  ${r.verdict}: ${r.stories.length} stories, ${r.grouping}${r.said === null ? "" : `, said so: ${r.said}`}${r.declined === null ? "" : `, declined: ${r.declined}`}${r.failure === null ? "" : `, failed: ${r.failure}`}`,
        );
      }
    }
  }
  const text = report(results, dry);
  await fs.writeFile(path.join(out, "report.md"), text);
  await fs.writeFile(
    path.join(out, "results.json"),
    JSON.stringify(results, null, 2),
  );
  console.log(`\n${text}\nreport: ${path.join(out, "report.md")}`);
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exitCode = await main();
}
