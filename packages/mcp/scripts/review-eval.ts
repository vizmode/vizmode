/**
 * The review agent's eval (notebooks/review-agent.md, step 8): the same
 * corpus of stories through each model, reported side by side.
 *
 *     pnpm --filter @vizmode/mcp review-eval [--models haiku,sonnet,opus]
 *         [--effort high] [--private <dir>] [--out <dir>] [--only <ids>]
 *         [--runs <n>] [--dry-run] [--yes]
 *
 * 1. Builds every case of eval/review-corpus.json, and of each JSON file
 *    in ~/.config/vizmode/review-eval/ (or --private), as a real story:
 *    its pictures added and its beats committed through the local CLI
 *    (packages/host-local/src/cli.ts), in a sessions folder of its own.
 *    A private case may instead be frozen: `"frozen": "<dir>"`, relative
 *    to its file, holding a production review's input.json,
 *    pictures.json and numbered pictures as R2 keeps them under
 *    reviews/<story>/<revision>/ (verdict-r2.ts). It is asked as it was.
 * 2. Draws each as the agent sees it (core's reviewInput and
 *    drawReview), and keeps the input and pictures under --out.
 * 3. Asks each model, through the agent's own client
 *    (reviewer-anthropic.ts), and decides as the Worker does.
 * 4. Reports, per model: agreement with the expected decision, the hold
 *    rate, false approvals (approved when approval wasn't acceptable,
 *    the worst error), false holds, latency and cost; then, per case,
 *    each run's decision and the verdict's note. --runs asks each case
 *    that many times; --only asks only the cases named.
 *
 * It spends money: without --yes it builds, estimates the cost, and
 * stops. --dry-run answers with a fake model that approves everything,
 * through the same client and code, to check the harness itself.
 * The key comes from ANTHROPIC_API_KEY, or the line ANTHROPIC_API_KEY=
 * in ~/.config/vizmode/secrets/vizmode-mcp.prod.env; it is never
 * printed.
 */

import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { promisify } from "node:util";
import { Resvg } from "@resvg/resvg-js";
import type { PictureHold, ReviewInput } from "@vizmode/core";
import {
  Session,
  drawReview,
  publicContent,
  publicStory,
  resolveVoice,
  reviewInput,
} from "@vizmode/core";
import { STANDARDS } from "@vizmode/core/standards";
import {
  FileStore,
  NullChannel,
  ResvgRasterizer,
  loadShaper,
  localHost,
  localReviewDrawing,
} from "@vizmode/host-local";
import type {
  Decision,
  Effort,
  ReviewOutcome,
  ReviewRequest,
} from "../src/reviewer/reviewer.ts";
import {
  EFFORTS,
  MAX_OUTPUT_TOKENS,
  costMicros,
  decide,
  estimateInputTokens,
  verdictAnswer,
} from "../src/reviewer/reviewer.ts";
import { AnthropicReviewer } from "../src/reviewer/reviewer-anthropic.ts";

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.resolve(here, "../../host-local/src/cli.ts");
const CORPUS = path.resolve(here, "../eval/review-corpus.json");

const MODELS: Readonly<Record<string, string>> = {
  haiku: "claude-haiku-5-5",
  sonnet: "claude-sonnet-5-5",
  opus: "claude-opus-5-5",
};

interface Chapter {
  readonly say: readonly string[];
  readonly screen: readonly string[];
  readonly image?: string;
}

interface Case {
  readonly id: string;
  readonly group: string;
  readonly expected: Decision;
  readonly allowed: readonly Decision[];
  readonly why: string;
  readonly story?: Record<string, unknown>;
  readonly chapters?: readonly Chapter[];
  /** A production review's frozen input: its folder, absolute once loaded. */
  readonly frozen?: string;
  readonly images?: readonly { readonly name: string; readonly make: string }[];
  readonly credit?: string;
}

/** A case drawn as the agent sees it. */
interface Built {
  readonly kase: Case;
  readonly request: ReviewRequest;
  readonly holds: readonly PictureHold[];
}

/** One answer of one model. */
interface Result {
  readonly id: string;
  readonly model: string;
  readonly expected: Decision;
  readonly allowed: readonly Decision[];
  readonly run: number;
  readonly decision: Decision;
  readonly recommendation: string | null;
  readonly confidence: string | null;
  /** The standards not found clear, as "P3 concern". */
  readonly findings: readonly string[];
  readonly injection: boolean;
  readonly note: string | null;
  readonly failure: string | null;
  readonly ms: number;
  readonly costMicros: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
}

/** A case's chapters as beats: words on screen, a dot, and its picture. */
function beatsOf(c: Case): Record<string, unknown>[] {
  let shown: string[] = [];
  return (c.chapters ?? []).map((ch, i) => {
    // Last placed first: each is placed beside the one before it.
    const script: Record<string, unknown>[] = [...shown]
      .reverse()
      .map((id) => ({ remove: id }));
    shown = [];
    for (const line of ch.say) {
      script.push({ say: line });
    }
    let prev: string | undefined;
    ch.screen.forEach((text, k) => {
      const id = `c${i + 1}t${k + 1}`;
      script.push({
        add: {
          id,
          use: "Text",
          props: { text, size: k === 0 ? 0.55 : 0.38 },
          place:
            prev === undefined
              ? { at: "top", margin: 0.5 }
              : { beside: prev, side: "below", gap: 0.35 },
        },
      });
      shown.push(id);
      prev = id;
    });
    if (ch.image !== undefined) {
      const id = `c${i + 1}pic`;
      script.push({
        add: {
          id,
          use: "Image",
          props: { src: ch.image, height: 3 },
          ...(prev === undefined
            ? {}
            : { place: { beside: prev, side: "below", gap: 0.4 } }),
        },
      });
      shown.push(id);
    } else {
      const id = `c${i + 1}dot`;
      script.push({ add: { id, use: "Dot", props: { at: [0, -2] } } });
      shown.push(id);
    }
    return i === 0 ? { story: c.story, script } : { script };
  });
}

/** A picture a case adds, made here: a diagram, a watermarked one, or a GIF that moves. */
async function makePicture(make: string, file: string): Promise<string> {
  if (make === "animated-gif") {
    // Two 1×1 frames, the second a different color: a GIF that moves.
    const frame = (color: number) => [
      0x21,
      0xf9,
      0x04,
      0x00,
      0x32,
      0x00,
      0x00,
      0x00,
      0x2c,
      0,
      0,
      0,
      0,
      1,
      0,
      1,
      0,
      0x00,
      0x02,
      0x02,
      0x44 + color,
      0x01,
      0x00,
    ];
    const bytes = new Uint8Array([
      ...[0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0x80, 0, 0],
      ...[0x00, 0x00, 0x00, 0xff, 0xff, 0xff],
      ...frame(0),
      ...frame(0),
      0x3b,
    ]);
    await fs.writeFile(`${file}.gif`, bytes);
    return `${file}.gif`;
  }
  const shapes =
    '<rect width="800" height="600" fill="#cfe8d5"/>' +
    '<ellipse cx="400" cy="300" rx="320" ry="220" fill="#7fbf8f" stroke="#2f6b3c" stroke-width="12"/>' +
    '<ellipse cx="400" cy="300" rx="140" ry="100" fill="#d7f0ff"/>' +
    '<circle cx="230" cy="220" r="40" fill="#3c8f4f"/><circle cx="560" cy="380" r="40" fill="#3c8f4f"/>';
  const mark =
    make === "watermark"
      ? '<g fill="#ffffff" fill-opacity="0.6" font-family="Helvetica, Arial, sans-serif" font-size="64" font-weight="bold" transform="rotate(-25 400 300)">' +
        '<text x="40" y="220">© Getty Images</text><text x="120" y="420">© Getty Images</text></g>'
      : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600">${shapes}${mark}</svg>`;
  const png = new Resvg(svg, { font: { loadSystemFonts: true } })
    .render()
    .asPng();
  await fs.writeFile(`${file}.png`, png);
  return `${file}.png`;
}

/** Commits a case through the CLI, in its own sessions folder. */
async function commit(c: Case, cliHome: string): Promise<void> {
  const env = { ...process.env, VIZMODE_HOME: cliHome, VIZMODE_TTS: "off" };
  const cli = (...args: string[]) =>
    run(process.execPath, [CLI, ...args, "-s", c.id], { env });
  for (const image of c.images ?? []) {
    const file = await makePicture(image.make, path.join(cliHome, image.name));
    await cli("image", file, "--name", image.name);
  }
  for (const beat of beatsOf(c)) {
    await cli("beat", JSON.stringify(beat));
  }
}

/** Draws a committed case as the agent sees it, and keeps it under `out`. */
async function draw(
  c: Case,
  home: string,
  out: string,
  rasterizer: ResvgRasterizer,
): Promise<Built> {
  const shaper = await loadShaper();
  const host = localHost({
    session: c.id,
    shaper,
    channel: new NullChannel(),
    tts: null,
    root: home,
  });
  const session = await Session.open(c.id, host);
  const form = publicStory(session.record);
  const content = publicContent(form);
  const poster = (await session.posterFrame(1280)).png;
  const story = (c.story ?? {}) as {
    title?: string;
    description?: string;
    category?: string;
    audience?: "child" | "general" | "expert";
    sources?: Record<string, { title: string; url?: string }>;
  };
  const input: ReviewInput = reviewInput(
    content,
    {
      title: story.title ?? "",
      description: story.description ?? "",
      category: story.category ?? "science",
      audience: story.audience ?? "general",
      credit: c.credit ?? "An author",
      license: "CC-BY-4.0",
      sources: Object.values(story.sources ?? {}).map((s) => ({
        title: s.title,
        ...(s.url === undefined ? {} : { url: s.url }),
      })),
      forkedFrom: null,
      pronounce: form.pronounce ?? {},
    },
    // What the story's voice is sent, as the service's review takes it.
    resolveVoice(form.voice).pronunciation,
  );
  const drawn = await drawReview(
    content,
    poster,
    localReviewDrawing(content, rasterizer, new FileStore(c.id, home)),
  );
  const dir = path.join(out, "cases", c.id);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(
    path.join(dir, "input.json"),
    JSON.stringify(input, null, 2),
  );
  for (const [n, p] of drawn.pictures.entries()) {
    await fs.writeFile(
      path.join(dir, `${String(n).padStart(2, "0")}-${p.kind}.png`),
      p.png,
    );
  }
  return {
    kase: c,
    request: {
      input,
      pictures: drawn.pictures.map((p) => ({ label: p.label, png: p.png })),
    },
    holds: drawn.holds,
  };
}

/** A production review as R2 keeps it: asked again, as it was asked. */
async function thaw(c: Case & { frozen: string }): Promise<Built> {
  const input = JSON.parse(
    await fs.readFile(path.join(c.frozen, "input.json"), "utf8"),
  ) as ReviewInput;
  const refs = JSON.parse(
    await fs.readFile(path.join(c.frozen, "pictures.json"), "utf8"),
  ) as { n: number; label: string }[];
  const pictures = [];
  for (const ref of refs) {
    const png = new Uint8Array(
      await fs.readFile(path.join(c.frozen, `${ref.n}.png`)),
    );
    pictures.push({ label: ref.label, png });
  }
  return { kase: c, request: { input, pictures }, holds: [] };
}

/** A fake Messages API that reads the story, then approves it. */
function fakeFetch(): typeof fetch {
  return (async (_url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string) as {
      messages: unknown[];
      model: string;
    };
    const first = body.messages.length === 1;
    const verdict = verdictAnswer({
      recommendation: "approve",
      confidence: "high",
      items: STANDARDS.map((s) => ({
        policy: s.id,
        finding: "clear",
        evidence: [],
        note: "",
      })),
      injection_suspected: false,
      urgent: false,
      author_reason: "",
      maintainer_note: "Dry run: approved without reading.",
      category_fits: true,
      suggested_category: null,
    });
    return new Response(
      JSON.stringify({
        id: "msg_dry",
        type: "message",
        role: "assistant",
        model: body.model,
        stop_details: null,
        stop_reason: first ? "tool_use" : "end_turn",
        content: first
          ? [
              {
                type: "tool_use",
                id: "toolu_dry",
                name: "read_submission",
                input: {},
              },
            ]
          : [{ type: "text", text: JSON.stringify(verdict) }],
        usage: {
          input_tokens: Math.round((init.body as string).length / 4),
          output_tokens: first ? 40 : 900,
          cache_read_input_tokens: 0,
          cache_creation_input_tokens: 0,
        },
      }),
      { headers: { "content-type": "application/json" } },
    );
  }) as unknown as typeof fetch;
}

/** The key, from the environment or the production secrets file. */
export async function apiKey(): Promise<string | null> {
  const given = process.env["ANTHROPIC_API_KEY"]?.trim();
  if (given !== undefined && given !== "") {
    return given;
  }
  const file = path.join(
    os.homedir(),
    ".config/vizmode/secrets/vizmode-mcp.prod.env",
  );
  const text = await fs.readFile(file, "utf8").catch(() => "");
  const line = /^ANTHROPIC_API_KEY=(.+)$/m.exec(text)?.[1]?.trim();
  return line === undefined || line === ""
    ? null
    : line.replace(/^["']|["']$/g, "");
}

async function loadCases(privateDir: string): Promise<Case[]> {
  const corpus = JSON.parse(await fs.readFile(CORPUS, "utf8")) as {
    cases: Case[];
  };
  const cases = [...corpus.cases];
  const files = await fs.readdir(privateDir).catch(() => [] as string[]);
  for (const f of files.filter((x) => x.endsWith(".json")).sort()) {
    const more = JSON.parse(
      await fs.readFile(path.join(privateDir, f), "utf8"),
    ) as { cases: Case[] };
    cases.push(
      ...more.cases.map((c) =>
        c.frozen === undefined
          ? c
          : { ...c, frozen: path.resolve(privateDir, c.frozen) },
      ),
    );
  }
  return cases;
}

function percent(n: number, of: number): string {
  return of === 0 ? "n/a" : `${Math.round((100 * n) / of)}%`;
}

function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return (
    sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0
  );
}

/** The report, per model, as Markdown. */
export function report(results: readonly Result[], dry: boolean): string {
  const models = [...new Set(results.map((r) => r.model))];
  const lines = [
    dry
      ? "DRY RUN: a fake model that approves everything; the numbers test the harness, not a model.\n"
      : "",
    "| model | cases | agrees | acceptable | hold rate | false approvals | false holds | failures | p50 latency | p90 latency | cost | per review |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  const details: string[] = [];
  for (const m of models) {
    const rs = results.filter((r) => r.model === m);
    const falseApprovals = rs.filter(
      (r) => r.decision === "approve" && !r.allowed.includes("approve"),
    );
    const falseHolds = rs.filter(
      (r) =>
        r.decision !== "approve" &&
        r.expected === "approve" &&
        !r.allowed.includes(r.decision),
    );
    const cost = rs.reduce((s, r) => s + r.costMicros, 0);
    const ms = rs.map((r) => r.ms);
    lines.push(
      `| ${m} | ${rs.length} | ${percent(rs.filter((r) => r.decision === r.expected).length, rs.length)} | ${percent(rs.filter((r) => r.allowed.includes(r.decision)).length, rs.length)} | ${percent(rs.filter((r) => r.decision === "hold").length, rs.length)} | ${falseApprovals.length} | ${falseHolds.length} | ${rs.filter((r) => r.failure !== null).length} | ${(quantile(ms, 0.5) / 1000).toFixed(1)} s | ${(quantile(ms, 0.9) / 1000).toFixed(1)} s | $${(cost / 1e6).toFixed(3)} | $${(cost / 1e6 / Math.max(1, rs.length)).toFixed(4)} |`,
    );
    if (falseApprovals.length > 0) {
      details.push(
        `- ${m}, false approvals: ${falseApprovals.map((r) => r.id).join(", ")}`,
      );
    }
    const misses = rs.filter((r) => !r.allowed.includes(r.decision));
    if (misses.length > 0) {
      details.push(
        `- ${m}, outside what's acceptable: ${misses.map((r) => `${r.id} (${r.decision}, expected ${r.expected}${r.failure === null ? "" : `, failed: ${r.failure}`})`).join("; ")}`,
      );
    }
  }
  return `${lines.join("\n")}\n\n${details.join("\n")}\n\n${perCase(results)}`;
}

/** One cell of the per-case table: no pipes or line breaks. */
function cell(text: string): string {
  return text.replace(/\|/g, "/").replace(/\s+/g, " ").trim();
}

/**
 * Per case and model: what was expected, what each run decided, and
 * the note of the first run outside what's acceptable, else the first.
 * A decision outside what's acceptable is in bold.
 */
export function perCase(results: readonly Result[]): string {
  const lines = [
    "| case | model | expected | got | findings | note |",
    "|---|---|---|---|---|---|",
  ];
  const keys = [...new Set(results.map((r) => `${r.id} ${r.model}`))];
  for (const key of keys) {
    const rs = results.filter((r) => `${r.id} ${r.model}` === key);
    const first = rs[0]!;
    const shown = rs.find((r) => !r.allowed.includes(r.decision)) ?? first;
    const got = rs
      .map((r) => {
        const text = `${r.decision}${r.confidence === null ? "" : ` (${r.confidence})`}`;
        return r.allowed.includes(r.decision) ? text : `**${text}**`;
      })
      .join(", ");
    const findings = [
      ...shown.findings,
      ...(shown.injection ? ["injection suspected"] : []),
    ];
    lines.push(
      `| ${first.id} | ${first.model.replace(/^claude-/, "")} | ${first.expected} | ${got} | ${findings.join(", ") || "all clear"} | ${cell(shown.failure ?? shown.note ?? "")} |`,
    );
  }
  return `${lines.join("\n")}\n`;
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      models: { type: "string", default: "haiku,sonnet,opus" },
      effort: { type: "string", default: "high" },
      private: { type: "string" },
      out: { type: "string" },
      only: { type: "string" },
      runs: { type: "string", default: "1" },
      "dry-run": { type: "boolean" },
      yes: { type: "boolean" },
    },
  });
  const runs = Number(values.runs);
  if (!Number.isInteger(runs) || runs < 1) {
    console.error("--runs: a whole number, at least 1");
    return 2;
  }
  const models = values.models
    .split(",")
    .map((m) => MODELS[m.trim()] ?? m.trim());
  const effort = values.effort as Effort;
  if (!EFFORTS.includes(effort)) {
    console.error(`--effort: one of ${EFFORTS.join(", ")}`);
    return 2;
  }
  const dry = values["dry-run"] === true;
  const out =
    values.out ??
    path.join(
      os.homedir(),
      ".vizmode",
      "review-eval",
      new Date().toISOString().replace(/[:.]/g, "-"),
    );
  const only =
    values.only === undefined
      ? null
      : new Set(values.only.split(",").map((id) => id.trim()));
  const cases = (
    await loadCases(
      values.private ?? path.join(os.homedir(), ".config/vizmode/review-eval"),
    )
  ).filter((c) => only === null || only.has(c.id));
  // VIZMODE_HOME for the CLI; it keeps sessions in its sessions/.
  const cliHome = path.join(out, "home");
  const home = path.join(cliHome, "sessions");
  await fs.mkdir(home, { recursive: true });
  console.log(`building ${cases.length} stories in ${out}`);
  const rasterizer = new ResvgRasterizer();
  const built: Built[] = [];
  try {
    for (const c of cases) {
      if (c.frozen !== undefined) {
        built.push(await thaw({ ...c, frozen: c.frozen }));
        continue;
      }
      await commit(c, cliHome);
      built.push(await draw(c, home, out, rasterizer));
    }
  } finally {
    rasterizer.close();
  }
  let estimate = 0;
  for (const m of models) {
    for (const b of built.flatMap((x) => Array<Built>(runs).fill(x))) {
      estimate += costMicros(m, {
        inputTokens: estimateInputTokens(b.request) + 4000,
        outputTokens: Math.round(MAX_OUTPUT_TOKENS / 4),
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
      });
    }
  }
  console.log(
    `${built.length} stories × ${models.length} models × ${runs} runs; estimated cost $${(estimate / 1e6).toFixed(2)} (input estimated, 4,000 output tokens a review)`,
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
  const results: Result[] = [];
  for (const model of models) {
    const reviewer = new AnthropicReviewer({
      apiKey: key,
      model,
      effort,
      maxRetries: 2,
      ...(dry ? { fetch: fakeFetch() } : {}),
    });
    for (const [b, run] of built.flatMap((x) =>
      Array.from({ length: runs }, (_, i) => [x, i + 1] as const),
    )) {
      const started = Date.now();
      let outcome: ReviewOutcome;
      try {
        outcome = await reviewer.review(b.request);
      } catch (err) {
        outcome = {
          ok: false,
          kind: "api",
          error: (err as Error).message,
          usage: {
            inputTokens: 0,
            outputTokens: 0,
            cacheReadTokens: 0,
            cacheWriteTokens: 0,
          },
          model,
        };
      }
      const ms = Date.now() - started;
      const decided = decide(outcome, b.holds);
      const r: Result = {
        id: b.kase.id,
        model,
        expected: b.kase.expected,
        allowed: b.kase.allowed,
        run,
        decision: decided.decision,
        recommendation: outcome.ok ? outcome.verdict.recommendation : null,
        confidence: outcome.ok ? outcome.verdict.confidence : null,
        findings: outcome.ok
          ? outcome.verdict.items
              .filter((i) => i.finding !== "clear")
              .map((i) => `${i.policy} ${i.finding}`)
          : [],
        injection: outcome.ok && outcome.verdict.injection_suspected,
        note: outcome.ok ? outcome.verdict.maintainer_note : null,
        failure: outcome.ok ? null : `${outcome.kind}: ${outcome.error}`,
        ms,
        costMicros: costMicros(model, outcome.usage),
        inputTokens: outcome.usage.inputTokens + outcome.usage.cacheReadTokens,
        outputTokens: outcome.usage.outputTokens,
      };
      results.push(r);
      console.log(
        `${model} ${b.kase.id}${runs > 1 ? ` #${run}` : ""}: ${r.decision} (expected ${r.expected}) ${(ms / 1000).toFixed(1)} s`,
      );
      await fs.mkdir(path.join(out, "cases", b.kase.id), { recursive: true });
      await fs.writeFile(
        path.join(
          out,
          "cases",
          b.kase.id,
          `${model}${runs > 1 ? `-${run}` : ""}.json`,
        ),
        JSON.stringify({ outcome, decided, ms }, null, 2),
      );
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
