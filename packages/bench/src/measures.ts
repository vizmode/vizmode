/**
 * The objective measures of a story (notebooks/bench.md, "Objective
 * measures"), read from its record alone, with no model: what the
 * story came to, how the model got there, what it read, whether it
 * found the catalog's assets, and what it cost.
 */

import fs from "node:fs/promises";
import path from "node:path";
import type { AuthorMeta, CallRecord, RequestRecord } from "./author.ts";
import type { Prompt } from "./prompts.ts";

/** The words a second of narration takes, for a story's estimated length. */
export const WORDS_A_SECOND = 2.9;

/** Why a beat was refused, from its errors' words. */
export type RefusalClass =
  | "format"
  | "reference"
  | "timing"
  | "check"
  | "other";

/** A standing warning's kind, from its words. */
export type WarningKind =
  | "overlap"
  | "off-camera"
  | "small-text"
  | "wraps"
  | "edge"
  | "callouts"
  | "slow"
  | "other";

export interface Measures {
  /** At least one committed beat, and the run ended by itself. */
  readonly completed: boolean;
  readonly beats: number;
  readonly words: number;
  /** Seconds, at WORDS_A_SECOND. */
  readonly length: number;
  readonly beatCalls: number;
  readonly refusals: number;
  readonly refusalsBy: Readonly<Record<RefusalClass, number>>;
  /** Refusals answered by a commit within three tries. */
  readonly recovered: number;
  /** Refusals never followed by a commit within three tries. */
  readonly abandoned: number;
  readonly warningsStanding: number;
  readonly warningsBy: Readonly<Record<WarningKind, number>>;
  /** Drafts, scene_frame and scene_film calls. */
  readonly looked: number;
  readonly manualReads: number;
  readonly topics: readonly string[];
  readonly searches: readonly string[];
  readonly libraryCalls: number;
  /** Characters of guide, manual and library answers read. */
  readonly guideChars: number;
  readonly assets: {
    /** The rubric names assets the seed has. */
    readonly exists: boolean;
    /** An asset search was made. */
    readonly searched: boolean;
    /** An expected asset was among the answers to its searches. */
    readonly found: boolean;
    /** An expected or acceptable asset is drawn in the final story. */
    readonly used: boolean;
    /** Every asset the final story draws. */
    readonly drawn: readonly string[];
  };
  readonly ownComponents: readonly string[];
  readonly ownLines: number;
  /** Characters of chat text written outside the story. */
  readonly chatChars: number;
  readonly asked: boolean;
  readonly feedback: number;
}

/** Reads a JSON-lines file, or none. */
export async function readLines<T>(file: string): Promise<T[]> {
  const text = await fs.readFile(file, "utf8").catch(() => "");
  return text
    .split("\n")
    .filter((l) => l.trim() !== "")
    .map((l) => JSON.parse(l) as T);
}

export function refusalClass(text: string): RefusalClass {
  if (
    /expected|must be (a|an|one of)|is not a (number|string|boolean)|unknown (field|key|prop)|not an? (object|array)|takes no|invalid JSON|has no prop/i.test(
      text,
    )
  ) {
    return "format";
  }
  if (
    /no such (node|part|anchor|line|component|param)|there is no (node|part|line)|no (node|part|anchor|line|component) |unknown (node|part|component)|which this beat does not|is not (defined|in the scene)|names? (a )?(node|line|part)/i.test(
      text,
    )
  ) {
    return "reference";
  }
  if (/\bword\b|\bwords\b|"at"|"after"|"with"|timing/i.test(text)) {
    return "timing";
  }
  if (
    /overlap|off camera|outside|too small|check|render|compile|threw|error in/i.test(
      text,
    )
  ) {
    return "check";
  }
  return "other";
}

export function warningKind(text: string): WarningKind {
  if (/callout|leader/i.test(text)) {
    return "callouts";
  }
  if (/overlap|cross|covers|hides|on top of|collid/i.test(text)) {
    return "overlap";
  }
  if (
    /off camera|off-camera|outside the (frame|view)|out of frame|cut off/i.test(
      text,
    )
  ) {
    return "off-camera";
  }
  if (/small|px|legib|too tiny/i.test(text)) {
    return "small-text";
  }
  if (/wraps?\b/i.test(text)) {
    return "wraps";
  }
  if (/edge|margin/i.test(text)) {
    return "edge";
  }
  if (/slow|ms a frame|render(s|ing)? (in|took)|frame cost/i.test(text)) {
    return "slow";
  }
  return "other";
}

const zero = <K extends string>(keys: readonly K[]): Record<K, number> =>
  Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;

/** The session record's parts the measures read. */
interface StoryRecord {
  readonly beats: readonly {
    readonly id: string;
    readonly lines: readonly { readonly text: string }[];
    readonly assets?: Readonly<Record<string, unknown>>;
  }[];
  readonly libraries: readonly {
    readonly sources?: Readonly<Record<string, string | null>>;
  }[];
}

/** A story's measures, from its folder. */
export async function measure(
  dir: string,
  prompt: Prompt,
  seed: ReadonlySet<string>,
): Promise<Measures> {
  const meta = JSON.parse(
    await fs.readFile(path.join(dir, "meta.json"), "utf8"),
  ) as AuthorMeta;
  const calls = await readLines<CallRecord>(path.join(dir, "mcp.jsonl"));
  const requests = await readLines<RequestRecord>(
    path.join(dir, "transcript.jsonl"),
  );
  const record: StoryRecord | null =
    meta.session === null
      ? null
      : (JSON.parse(
          await fs.readFile(
            path.join(dir, "home", "sessions", meta.session, "session.json"),
            "utf8",
          ),
        ) as StoryRecord);
  const feedback = (
    await fs
      .readFile(path.join(dir, "home", "feedback.jsonl"), "utf8")
      .catch(() => "")
  )
    .split("\n")
    .filter((l) => l.trim() !== "").length;
  return measureFrom(meta, calls, requests, record, prompt, seed, feedback);
}

/** A story's measures, from its record already read. */
export function measureFrom(
  meta: AuthorMeta,
  calls: readonly CallRecord[],
  requests: readonly RequestRecord[],
  record: StoryRecord | null,
  prompt: Prompt,
  seed: ReadonlySet<string>,
  feedback = 0,
): Measures {
  const beats = record?.beats ?? [];
  const words = beats
    .flatMap((b) => b.lines)
    .reduce(
      (n, l) => n + l.text.split(/\s+/).filter((w) => w !== "").length,
      0,
    );

  // Each scene_beat call, in order: committed, refused or a draft.
  const beatCalls = calls.filter(
    (c) => c.name === "scene_beat" && c.cut !== true,
  );
  const refusalsBy = zero<RefusalClass>([
    "format",
    "reference",
    "timing",
    "check",
    "other",
  ]);
  let refusals = 0;
  let recovered = 0;
  let abandoned = 0;
  for (const [i, c] of beatCalls.entries()) {
    if (!c.isError) {
      continue;
    }
    refusals++;
    const errors = c.text
      .split("\n")
      .filter((l) => l.startsWith("error: "))
      .join("\n");
    refusalsBy[refusalClass(errors === "" ? c.text : errors)]++;
    const next = beatCalls.slice(i + 1, i + 4);
    if (next.some((n) => !n.isError)) {
      recovered++;
    } else {
      abandoned++;
    }
  }

  // The warnings each final beat's last commit returned.
  const lastCommit = new Map<string, CallRecord>();
  for (const c of beatCalls) {
    if (!c.isError && c.beat !== undefined && c.text.startsWith("ok:")) {
      lastCommit.set(c.beat, c);
    }
  }
  const warningsBy = zero<WarningKind>([
    "overlap",
    "off-camera",
    "small-text",
    "wraps",
    "edge",
    "callouts",
    "slow",
    "other",
  ]);
  let warningsStanding = 0;
  for (const b of beats) {
    const c = lastCommit.get(b.id);
    for (const line of c?.text.split("\n") ?? []) {
      if (line.startsWith("warning: ")) {
        warningsStanding++;
        warningsBy[warningKind(line)]++;
      }
    }
  }

  const looked = calls.filter(
    (c) =>
      c.name === "scene_frame" ||
      c.name === "scene_film" ||
      (c.name === "scene_beat" && c.input["draft"] !== undefined),
  ).length;
  const guides = calls.filter((c) => c.name === "scene_guide");
  const searches = guides
    .map((c) => c.input["search"])
    .filter((s): s is string => typeof s === "string");
  const topics = guides
    .map((c) => c.input["topic"])
    .filter((s): s is string => typeof s === "string");
  const manualReads = guides.filter(
    (c) => c.input["search"] === undefined && c.input["topic"] === undefined,
  ).length;
  const library = calls.filter((c) => c.name === "scene_library");
  const guideChars = [...guides, ...library].reduce(
    (n, c) => n + c.text.length,
    0,
  );

  const expected = prompt.assets.expected;
  const fits = new Set([...expected, ...prompt.assets.acceptable]);
  const assetSearches = library.filter((c) => c.input["assets"] !== undefined);
  const drawn = [
    ...new Set(beats.flatMap((b) => Object.keys(b.assets ?? {}))),
  ].sort();
  const answers = [
    ...assetSearches,
    ...guides.filter((c) => typeof c.input["search"] === "string"),
  ]
    .map((c) => c.text)
    .join("\n");

  const lastLibrary = record?.libraries.at(-1)?.sources ?? {};
  const own = Object.entries(lastLibrary).filter(
    ([name, src]) => /^[A-Z]/.test(name) && typeof src === "string",
  );
  const chatChars = requests
    .flatMap((r) => r.content)
    .filter((b) => b.type === "text")
    .reduce((n, b) => n + (b.type === "text" ? b.text.length : 0), 0);

  return {
    completed: beats.length > 0 && meta.ending === "done",
    beats: beats.length,
    words,
    length: words / WORDS_A_SECOND,
    beatCalls: beatCalls.length,
    refusals,
    refusalsBy,
    recovered,
    abandoned,
    warningsStanding,
    warningsBy,
    looked,
    manualReads,
    topics,
    searches,
    libraryCalls: library.length,
    guideChars,
    assets: {
      exists: expected.some((a) => seed.has(a)),
      searched: assetSearches.length > 0 || searches.length > 0,
      found: expected.some((a) => new RegExp(`\\b${a}\\b`).test(answers)),
      used: drawn.some((a) => fits.has(a)),
      drawn,
    },
    ownComponents: own.map(([name]) => name),
    ownLines: own.reduce(
      (n, [, src]) => n + (src as string).split("\n").length,
      0,
    ),
    chatChars,
    asked: meta.asked,
    feedback,
  };
}
