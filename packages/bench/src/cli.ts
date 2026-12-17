/**
 * The story bench (#241; notebooks/bench.md): whole stories from short
 * prompts, written by each model with VizMode's tools, drawn, measured,
 * and judged by a model that knows what a good story is.
 *
 *     pnpm --filter @vizmode/bench bench [--models fable,opus,sonnet,haiku]
 *         [--runs 1] [--prompts kidneys-clean,…] [--categories anatomy,…]
 *         [--split dev|<file>] [--effort high] [--judges opus]
 *         [--samples 1] [--no-judge] [--budget 300] [--parallel 3]
 *         [--judge-parallel 8] [--out <dir>] [--dry-run] [--yes]
 *     pnpm --filter @vizmode/bench judge <run> [--judges …] [--samples 2]
 *         [--parallel 8] [--budget 100] [--dry-run] [--yes]
 *     pnpm --filter @vizmode/bench report <run>
 *
 * `bench` writes every story (author.ts), draws it once (draw.ts),
 * measures it (measures.ts), then judges it (judge.ts) and writes
 * report.md and results.json at the run's root, by default
 * ~/.vizmode/bench/<time>. `judge` judges a run's stories again, with
 * other judges or more samples, from the pictures drawn when they were
 * made; `report` writes the report again.
 *
 * The judge is Opus 5.5 by default: on the first slate it agreed with
 * Fable 5.2 as closely as either agreed with itself, at 40% of the cost,
 * and Sonnet and Haiku didn't (notebooks/bench.md, "The first run").
 * `--judges haiku,sonnet,opus,fable --samples 2` measures that again.
 *
 * It spends money: without --yes it prints its estimate and stops, and
 * --budget stops starting stories, and then verdicts, once spent.
 * --dry-run drives everything with a fake model (fake.ts) and spends
 * nothing; it is what the bench's test runs. Nothing in `pnpm test`
 * calls a model. The key is ANTHROPIC_API_KEY, given for the run, never
 * production's; it is never printed and never reaches the VizMode server, which runs
 * offline.
 */

import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import { tempDir } from "../../host-local/test/temp.ts";
import { seedFiles } from "../../host-local/src/figures.ts";
import { apiKey } from "../../mcp/scripts/review-eval.ts";
import type { AuthorOptions } from "./author.ts";
import { HARNESS_VERSION, author, connect } from "./author.ts";
import { fakeFetch } from "./fake.ts";
import type { Judgment } from "./judge.ts";
import { REVIEWER_VERSION, emptyScores, judge } from "./judge.ts";
import { measure } from "./measures.ts";
import { modelTexts } from "./model-text.ts";
import { MODELS, dollars, isPriced, shortName } from "./prices.ts";
import type { Prompt, PromptSet } from "./prompts.ts";
import { DEV, leaks, loadPrompts, promptProblems } from "./prompts.ts";
import type { RunInfo, StoryResult } from "./report.ts";
import { report } from "./report.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const DRAW = path.join(here, "draw.ts");

/**
 * The cost of a story by its author, and of one verdict by a judge, in
 * dollars, for the estimate a run prints before it asks: the means the
 * first slate measured (notebooks/bench.md, "The first run").
 */
const PLANNED_STORY: Readonly<Record<string, number>> = {
  fable: 4.3,
  opus: 1.06,
  sonnet: 0.58,
  haiku: 0.01,
};
const PLANNED_VERDICT: Readonly<Record<string, number>> = {
  fable: 0.48,
  opus: 0.2,
  sonnet: 0.08,
  haiku: 0.01,
};

/** Minutes a story takes to write and draw, for the estimate. */
const PLANNED_MINUTES = 7;

function modelsOf(list: string): string[] {
  return list
    .split(",")
    .map((m) => m.trim())
    .filter((m) => m !== "")
    .map((m) => MODELS[m] ?? m);
}

/** The commit the bench runs at, marked when the tree has changes. */
function commit(): string {
  try {
    const head = execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
    const dirty =
      execFileSync("git", ["status", "--porcelain"], {
        encoding: "utf8",
      }).trim() !== "";
    return dirty ? `${head}+changes` : head;
  } catch {
    return "unknown";
  }
}

/** The client for the models, or the fake for a dry run. */
async function client(dry: boolean): Promise<Anthropic | null> {
  if (dry) {
    return new Anthropic({
      apiKey: "dry-run",
      fetch: fakeFetch(),
      maxRetries: 0,
    });
  }
  const key = apiKey();
  return key === null
    ? null
    : new Anthropic({ apiKey: key, maxRetries: 4, timeout: 30 * 60_000 });
}

/** Runs jobs, `parallel` at a time, in the order given. */
async function pool<T>(
  jobs: readonly T[],
  parallel: number,
  work: (job: T) => Promise<void>,
): Promise<void> {
  const queue = [...jobs];
  const worker = async () => {
    for (let job = queue.shift(); job !== undefined; job = queue.shift()) {
      await work(job);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, parallel) }, worker));
}

/** Draws a story in a process of its own (draw.ts), its output in draw.log. */
async function draw(dir: string): Promise<boolean> {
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
  const log = await fs.open(path.join(dir, "draw.log"), "w");
  try {
    const code = await new Promise<number | null>((resolve) => {
      const child = spawn(process.execPath, [DRAW, dir], {
        env: {
          ...env,
          VIZMODE_HOME: path.join(dir, "home"),
          VIZMODE_TTS: "off",
        },
        stdio: ["ignore", log.fd, log.fd],
      });
      const timer = setTimeout(() => child.kill("SIGTERM"), 20 * 60_000);
      child.on("exit", (c) => {
        clearTimeout(timer);
        resolve(c);
      });
    });
    return code === 0;
  } finally {
    await log.close();
  }
}

/** The texts a model reads from a server at this checkout, checked against a split. */
async function leakCheck(set: PromptSet): Promise<string[]> {
  const dir = await tempDir("vizmode-bench-leaks-");
  const { client: c } = await connect(path.join(dir, "home"), dir);
  try {
    return leaks(set, await modelTexts(c));
  } finally {
    await c.close();
  }
}

async function writeResults(
  root: string,
  info: RunInfo,
  stories: readonly StoryResult[],
): Promise<void> {
  const order = (s: StoryResult) =>
    info.prompts.indexOf(s.prompt) * 1e4 +
    info.models.indexOf(s.model) * 1e2 +
    s.run;
  const sorted = [...stories].sort((a, b) => order(a) - order(b));
  await fs.writeFile(
    path.join(root, "results.json"),
    `${JSON.stringify({ run: info, stories: sorted }, null, 1)}\n`,
  );
}

/** Judges every story a judge and sample haven't, then writes the results. */
async function judgeAll(o: {
  readonly anthropic: Anthropic;
  readonly root: string;
  readonly info: RunInfo;
  readonly prompts: readonly Prompt[];
  readonly stories: Mutable<StoryResult>[];
  readonly judges: readonly string[];
  readonly samples: number;
  readonly parallel: number;
  readonly budget: number;
}): Promise<void> {
  // A story the infrastructure failed is never judged: it is no
  // measure of its author.
  const jobs = o.stories.flatMap((s, i) =>
    s.meta.ending === "infrastructure"
      ? []
      : o.judges.flatMap((j) =>
          Array.from({ length: o.samples }, (_, k) => k + 1)
            .filter(
              (sample) =>
                !s.judgments.some(
                  (x) =>
                    x.judge === j &&
                    x.sample === sample &&
                    x.failure === null &&
                    x.reviewer === REVIEWER_VERSION,
                ),
            )
            .map((sample) => ({ i, j, sample })),
        ),
  );
  console.log(`${jobs.length} verdicts to ask`);
  let spent = 0;
  let stopped = false;
  await pool(jobs, o.parallel, async ({ i, j, sample }) => {
    if (spent >= o.budget * 1e6) {
      if (!stopped) {
        stopped = true;
        console.log(
          `judging stopped: ${dollars(spent)} spent, the budget is $${o.budget}`,
        );
      }
      return;
    }
    const s = o.stories[i]!;
    const prompt = o.prompts.find((p) => p.id === s.prompt)!;
    const dir = path.join(o.root, s.dir);
    const model = MODELS[j] ?? j;
    const made = await fs
      .access(path.join(dir, "review", "pictures.json"))
      .then(() => true)
      .catch(() => false);
    const verdict: Judgment =
      s.meta.session === null
        ? {
            judge: j,
            sample,
            reviewer: REVIEWER_VERSION,
            seed: 0,
            scores: emptyScores(prompt),
            content: null,
            craft: null,
            usage: {
              inputTokens: 0,
              outputTokens: 0,
              cacheReadTokens: 0,
              cacheWriteTokens: 0,
            },
            micros: 0,
            seconds: 0,
            failure: null,
          }
        : !made
          ? {
              judge: j,
              sample,
              reviewer: REVIEWER_VERSION,
              seed: 0,
              scores: emptyScores(prompt),
              content: null,
              craft: null,
              usage: {
                inputTokens: 0,
                outputTokens: 0,
                cacheReadTokens: 0,
                cacheWriteTokens: 0,
              },
              micros: 0,
              seconds: 0,
              failure: "the story was never drawn (draw.log says why)",
            }
          : await judge({
              anthropic: o.anthropic,
              model,
              judgeName: j,
              prompt,
              dir,
              sample,
            });
    spent += verdict.micros;
    await fs.mkdir(path.join(dir, "judge"), { recursive: true });
    await fs.writeFile(
      path.join(dir, "judge", `${j}-${sample}.json`),
      `${JSON.stringify(verdict, null, 1)}\n`,
    );
    s.judgments = [
      ...s.judgments.filter((x) => !(x.judge === j && x.sample === sample)),
      verdict,
    ];
    console.log(
      `  ${s.dir} by ${j} #${sample}: ${verdict.failure === null ? `story ${verdict.scores.story.toFixed(0)}, coverage ${verdict.scores.coverage.toFixed(0)}` : `failed: ${verdict.failure.slice(0, 120)}`}; ${dollars(verdict.micros)}`,
    );
    await writeResults(o.root, o.info, o.stories);
  });
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

async function finish(
  root: string,
  info: RunInfo,
  prompts: readonly Prompt[],
  stories: readonly StoryResult[],
): Promise<void> {
  await writeResults(root, info, stories);
  const text = report(info, prompts, stories);
  await fs.writeFile(path.join(root, "report.md"), text);
  console.log(`\nreport: ${path.join(root, "report.md")}`);
}

async function runCommand(argv: string[]): Promise<number> {
  const { values } = parseArgs({
    args: argv,
    options: {
      models: { type: "string", default: "fable,opus,sonnet,haiku" },
      runs: { type: "string", default: "1" },
      prompts: { type: "string" },
      categories: { type: "string" },
      split: { type: "string", default: "dev" },
      effort: { type: "string" },
      judges: { type: "string", default: "opus" },
      samples: { type: "string", default: "1" },
      "no-judge": { type: "boolean" },
      budget: { type: "string", default: "300" },
      parallel: { type: "string", default: "3" },
      "judge-parallel": { type: "string", default: "8" },
      out: { type: "string" },
      "dry-run": { type: "boolean" },
      yes: { type: "boolean" },
    },
  });
  const dry = values["dry-run"] === true;
  const models = modelsOf(values.models);
  const unpriced = models.filter((m) => !isPriced(m));
  if (unpriced.length > 0) {
    console.error(`no price is known for ${unpriced.join(", ")}`);
    return 2;
  }
  const runs = Number(values.runs);
  if (!Number.isInteger(runs) || runs < 1) {
    console.error("--runs: a whole number of runs of each prompt, 1 or more");
    return 2;
  }
  const effort = values.effort as AuthorOptions["effort"];
  if (
    effort !== undefined &&
    !["low", "medium", "high", "xhigh", "max"].includes(effort)
  ) {
    console.error("--effort: low, medium, high, xhigh or max");
    return 2;
  }
  const split = values.split === "dev" ? DEV : path.resolve(values.split);
  const { set, digest } = await loadPrompts(split);
  const problems = promptProblems(set);
  if (problems.length > 0) {
    console.error(
      `the ${set.split} split has problems:\n${problems.join("\n")}`,
    );
    return 1;
  }
  const picked = values.prompts?.split(",").map((p) => p.trim());
  const categories = values.categories?.split(",").map((c) => c.trim());
  const prompts = set.prompts.filter(
    (p) =>
      (picked === undefined || picked.includes(p.id)) &&
      (categories === undefined || categories.includes(p.category)),
  );
  if (prompts.length === 0) {
    console.error("no prompt matches --prompts and --categories");
    return 2;
  }
  const judges =
    values["no-judge"] === true
      ? []
      : values.judges.split(",").map((j) => j.trim());
  const samples = Number(values.samples);
  const stories = prompts.length * runs * models.length;
  const writing = models.reduce(
    (n, m) => n + (PLANNED_STORY[shortName(m)] ?? 5) * prompts.length * runs,
    0,
  );
  const judging = judges.reduce(
    (n, j) => n + (PLANNED_VERDICT[j] ?? 0.5) * stories * samples,
    0,
  );
  const parallel = Number(values.parallel);
  console.log(
    `${prompts.length} prompts × ${runs} ${runs === 1 ? "run" : "runs"} × ${models.length} authors (${models.map(shortName).join(", ")}) = ${stories} stories; ${judges.length === 0 ? "no judging" : `judged by ${judges.join(", ")}, ${samples} ${samples === 1 ? "sample" : "samples"} each`}`,
  );
  console.log(
    `estimated: $${writing.toFixed(0)} writing and $${judging.toFixed(0)} judging, from the first slate's means; about ${((stories * PLANNED_MINUTES) / parallel / 60).toFixed(1)} hours at ${parallel} at a time; the budget, $${values.budget}, stops it sooner`,
  );
  console.log(
    "checking that no guide or tool text shares a phrase with a prompt…",
  );
  const leaked = await leakCheck(set);
  if (leaked.length > 0) {
    console.error(
      `the guides share phrases with the ${set.split} split, so it would measure recall:\n${leaked.join("\n")}`,
    );
    return 1;
  }
  if (!dry && values.yes !== true) {
    console.log("this spends money: add --yes to ask the models");
    return 0;
  }
  const anthropic = await client(dry);
  if (anthropic === null) {
    console.error(
      "no ANTHROPIC_API_KEY in the environment: give this run its own key; production's key is never used",
    );
    return 1;
  }
  const started = new Date();
  const root =
    values.out ??
    path.join(
      os.homedir(),
      ".vizmode",
      "bench",
      `${started.toISOString().replace(/[:.]/g, "-").slice(0, 19)}${dry ? "-dry" : ""}`,
    );
  await fs.mkdir(root, { recursive: true });
  // A folder that holds a run already is carried on: its stories are
  // kept, but those the infrastructure failed, which are written again,
  // and the run grows by any author or prompt asked for anew.
  const before = await fs
    .readFile(path.join(root, "run.json"), "utf8")
    .then((t) => JSON.parse(t) as RunInfo)
    .catch(() => null);
  const kept = before === null ? [] : (await readRun(root)).stories;
  const info: RunInfo = {
    id: path.basename(root),
    started: before?.started ?? started.toISOString(),
    commit: commit(),
    split: set.split,
    splitVersion: set.version,
    digest,
    harness: HARNESS_VERSION,
    models: [...new Set([...(before?.models ?? []), ...models])],
    runs: Math.max(before?.runs ?? 0, runs),
    prompts: [
      ...new Set([...(before?.prompts ?? []), ...prompts.map((p) => p.id)]),
    ],
    dry,
    effort: effort ?? "default",
  };
  if (before !== null && before.commit !== info.commit) {
    console.log(
      `carrying on a run begun at ${before.commit.slice(0, 10)}, now at ${info.commit.slice(0, 10)}`,
    );
  }
  await fs.writeFile(
    path.join(root, "run.json"),
    `${JSON.stringify({ ...info, splitFile: split }, null, 2)}\n`,
  );
  const seed = new Set(seedFiles().map((f) => f.name.replace(/\.json$/, "")));
  const results: Mutable<StoryResult>[] = kept.filter(
    (s) => s.meta.ending !== "infrastructure",
  );
  // Run by run across every prompt, each prompt's authors together, so
  // a budget that stops the run early leaves each author as many
  // stories as the others, give or take one, and no author runs at a
  // quieter hour.
  const queue = Array.from({ length: runs }, (_, i) => i + 1)
    .flatMap((run) =>
      prompts.flatMap((p) => models.map((model) => ({ run, p, model }))),
    )
    .filter(
      (j) =>
        !results.some(
          (s) => s.prompt === j.p.id && s.model === j.model && s.run === j.run,
        ),
    );
  if (results.length > 0) {
    console.log(`${results.length} stories kept; ${queue.length} to write`);
  }
  let spent = 0;
  let stopped = false;
  await pool(queue, parallel, async ({ run, p, model }) => {
    if (spent >= Number(values.budget) * 1e6) {
      if (!stopped) {
        stopped = true;
        console.log(
          `stopped: ${dollars(spent)} spent, the budget is $${values.budget}`,
        );
      }
      return;
    }
    const rel = path.join(p.id, `${shortName(model)}-${run}`);
    const dir = path.join(root, rel);
    console.log(`${rel}…`);
    await fs.rm(dir, { recursive: true, force: true });
    const meta = await author({
      anthropic,
      model,
      prompt: p,
      run,
      dir,
      commit: info.commit,
      ...(effort === undefined ? {} : { effort }),
      log: (line) => console.log(`${rel}: ${line}`),
    });
    spent += meta.micros;
    const drawn = meta.session === null ? false : await draw(dir);
    const measures = await measure(dir, p, seed);
    results.push({
      prompt: p.id,
      category: p.category,
      model,
      run,
      dir: rel,
      meta,
      measures,
      judgments: [],
    });
    console.log(
      `${rel}: ${meta.ending}, ${measures.beats} beats, ${measures.refusals} refused, ${measures.warningsStanding} warnings standing, ${meta.requests} requests, ${meta.toolCalls} calls, ${(meta.seconds / 60).toFixed(1)} min, ${dollars(meta.micros)}${meta.session !== null && !drawn ? "; NOT DRAWN (draw.log)" : ""}${meta.failure === null ? "" : `; ${meta.failure.slice(0, 160)}`}`,
    );
    await writeResults(root, info, results);
  });
  console.log(`written: ${dollars(spent)}`);
  if (judges.length > 0) {
    await judgeAll({
      anthropic,
      root,
      info,
      prompts: set.prompts,
      stories: results,
      judges,
      samples,
      parallel: Number(values["judge-parallel"]),
      budget: Math.max(0, Number(values.budget) - spent / 1e6),
    });
  }
  await finish(root, info, set.prompts, results);
  return 0;
}

async function readRun(root: string): Promise<{
  info: RunInfo;
  prompts: Prompt[];
  stories: Mutable<StoryResult>[];
}> {
  const run = JSON.parse(
    await fs.readFile(path.join(root, "run.json"), "utf8"),
  ) as RunInfo & {
    splitFile: string;
  };
  const { splitFile, ...info } = run;
  const { set } = await loadPrompts(splitFile);
  const { stories } = JSON.parse(
    await fs
      .readFile(path.join(root, "results.json"), "utf8")
      .catch(() => '{"stories": []}'),
  ) as { stories: Mutable<StoryResult>[] };
  // The verdicts as their files keep them, which a judging run may have
  // written after results.json last was.
  for (const s of stories) {
    const dir = path.join(root, s.dir, "judge");
    const files = await fs.readdir(dir).catch(() => [] as string[]);
    const judgments: Judgment[] = [];
    for (const f of files.filter((f) => f.endsWith(".json")).sort()) {
      judgments.push(
        JSON.parse(await fs.readFile(path.join(dir, f), "utf8")) as Judgment,
      );
    }
    s.judgments = judgments;
  }
  return { info, prompts: [...set.prompts], stories };
}

async function judgeCommand(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      judges: { type: "string", default: "opus" },
      samples: { type: "string", default: "1" },
      parallel: { type: "string", default: "8" },
      budget: { type: "string", default: "100" },
      "dry-run": { type: "boolean" },
      yes: { type: "boolean" },
    },
  });
  const root = positionals[0];
  if (root === undefined) {
    console.error("usage: judge <run folder> [--judges opus] [--samples 1]");
    return 2;
  }
  const { info, prompts, stories } = await readRun(path.resolve(root));
  const judges = values.judges.split(",").map((j) => j.trim());
  const samples = Number(values.samples);
  const missing = stories.length * judges.length * samples;
  const estimate = judges.reduce(
    (n, j) => n + (PLANNED_VERDICT[j] ?? 0.5) * stories.length * samples,
    0,
  );
  console.log(
    `up to ${missing} verdicts on ${stories.length} stories; estimated $${estimate.toFixed(0)} at most, ±50%; the budget is $${values.budget}`,
  );
  const dry = values["dry-run"] === true;
  if (!dry && values.yes !== true) {
    console.log("this spends money: add --yes to ask the judges");
    return 0;
  }
  const anthropic = await client(dry);
  if (anthropic === null) {
    console.error("no ANTHROPIC_API_KEY");
    return 1;
  }
  await judgeAll({
    anthropic,
    root: path.resolve(root),
    info,
    prompts,
    stories,
    judges,
    samples,
    parallel: Number(values.parallel),
    budget: Number(values.budget),
  });
  await finish(path.resolve(root), info, prompts, stories);
  return 0;
}

async function reportCommand(argv: string[]): Promise<number> {
  const root = argv[0];
  if (root === undefined) {
    console.error("usage: report <run folder>");
    return 2;
  }
  const { info, prompts, stories } = await readRun(path.resolve(root));
  await finish(path.resolve(root), info, prompts, stories);
  return 0;
}

export async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  switch (command) {
    case "run":
      return runCommand(rest);
    case "judge":
      return judgeCommand(rest);
    case "report":
      return reportCommand(rest);
    default:
      console.error("usage: cli.ts run|judge|report …");
      return 2;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exitCode = await main(process.argv.slice(2));
}
