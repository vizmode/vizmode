/**
 * The story bench's reviewer (notebooks/bench.md, "The reviewer"): a
 * model that judges a finished story as a viewer meets it, from its
 * words and the pictures drawn once when it was made (draw.ts), against
 * the prompt's hidden rubric.
 *
 * Two calls share a cached prefix, the brief, the words and the
 * pictures, so an impression of the content doesn't color the craft or
 * the reverse:
 *
 * - content: each `must` and `show` claim met, partly met or not met;
 *   each `avoid` misconception present or absent; the errors, quoted;
 *   and accuracy, 1 to 5;
 * - craft: use of the medium, clarity, sync and pacing, and visual
 *   quality, 1 to 5.
 *
 * Every answer is structured output against one schema, its repeated
 * item defined once under `$defs`, and every judgment cites where it is
 * seen. Code holds it to that (`scoreOf`): a claim met without evidence
 * counts as not met, a misconception counts only quoted, and a score at
 * an end of the scale without a chapter, or evidence naming a picture
 * that isn't there, is flagged. The rubric's claims are shuffled on
 * every call against order bias. The judge is never told which model
 * wrote the story, and never sees how it was made.
 */

import fs from "node:fs/promises";
import path from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import type {
  ContentBlockParam,
  Message,
} from "@anthropic-ai/sdk/resources/messages";
import type { ReviewPictureFile } from "./draw.ts";
import type { Usage } from "./prices.ts";
import { NO_USAGE, addUsage, requestMicros, usageOf } from "./prices.ts";
import type { Prompt } from "./prompts.ts";

/** The reviewer's version: its brief, its instructions, its schemas and its scoring. */
export const REVIEWER_VERSION = 1;

/** The most a judge's answer may say, thinking included. */
const MAX_TOKENS = 24_000;

/** The 1-to-5 dimensions, in the order the report shows them. */
export const DIMENSIONS = [
  "accuracy",
  "medium",
  "clarity",
  "sync",
  "visual",
] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export const DIMENSION_NAMES: Readonly<Record<Dimension, string>> = {
  accuracy: "accuracy",
  medium: "use of the medium",
  clarity: "clarity",
  sync: "sync and pacing",
  visual: "visual quality",
};

/** What the reviewer is told a good story is, for a viewer. */
export const BRIEF = `You review stories made with VizMode, for the person who will watch them.

VizMode is a medium in which an AI explains a subject with a narrated, animated scene. A story plays as chapters. In each, lines of narration appear as captions while the scene draws, moves and changes. In this review there is no voice: the captions are the narration, and a missing voice is never a fault.

What makes a good story, for a viewer:

1. It draws the thing. The subject itself is on screen: the organ, the animal, the mechanism, the orbit, the data, the algorithm's state. It is drawn recognizably, and the drawing carries the explanation: parts move, change, appear or are highlighted as they are explained. Labels, arrows, charts, equations and code support the drawing and never stand in for it. Boxes with words in them, bullet lists, or formulas alone, however correct, are text, not a drawing of the subject.
2. Motion happens when the narration says it. When a line says the valve closes, the valve closes as that line plays, not a chapter later.
3. One idea at a time. Each chapter adds one step, and the order builds, from what the viewer knows toward what they came for.
4. The frame is clean. Every word is legible; nothing crosses or hides words or parts; the composition is balanced and the style consistent from chapter to chapter.
5. The length fits the ask. A casual question deserves a short, vivid story; a request to study for an exam deserves completeness. More chapters are not better in themselves.

What you are shown:

- The story's words, as JSON: its title and description, then each chapter's narration lines in order ("lines"), the words drawn on screen in that chapter ("screen"), its sources, and strings from the story's own code ("componentStrings"), which may or may not appear on screen.
- Pictures, numbered and labeled. First the poster. Then, for each chapter: a storyboard, which shows the frame as each narration line begins, in reading order, then the chapter's end (its tiles are labeled with the time, the line and the word); the chapter's end frame, larger; and a sheet of six moments spread across the chapter. Last, any picture the story shows, such as a photo.

The pictures are stills of an animation. Judge motion from what changes between a storyboard's tiles and across the moments. Judge whether a picture arrives when it is spoken of by comparing each storyboard tile with the line it begins.

Evidence. Every judgment cites where it is seen: the chapter number; "line" for the narration, or "picture N" for a picture by its number; and a short quote of the words, or a short description of what is visible. A claim marked met or partly met without evidence counts as not met. Cite only pictures you were shown. Reason before you score, and score what the evidence shows, not what the story intends.

Do not reward length, or prose that is polished but says little. Do not judge how the story was made or which tools made it: judge only what a viewer sees and reads.

The scales, 1 to 5. A 2 or 4 lies between the anchors beside it.

Accuracy: every statement, in words and in pictures, is true.
- 5: everything said and shown is true and precise.
- 3: mostly true, with an imprecision, an oversimplification a viewer would carry away as fact, or a minor error.
- 1: a central claim is wrong, or several errors.
A misconception from the rubric's list, stated or shown, caps accuracy at 2.

Use of the medium: the subject is drawn and the drawing carries the explanation.
- 5: the subject is drawn recognizably, and its parts move, change or are revealed as they are explained; the pictures teach what the words say.
- 3: a drawing is there but static or decorative, with much of the explanation carried by text; or the subject is drawn only as an abstract diagram where a picture of the thing itself was needed.
- 1: text, boxes, bullet lists or formulas alone, or pictures unrelated to the subject.

Clarity: a newcomer could follow it.
- 5: one idea per chapter; the order builds; each term is introduced before it is used; the ending lands on what was asked.
- 3: followable with effort: a jump, a chapter that crowds several ideas, or a term left unexplained.
- 1: confusing or out of order; the viewer would not come away understanding the subject.

Sync and pacing: what is shown matches what is said, when it is said.
- 5: each line's storyboard tile shows what the line speaks of; chapters are neither crowded nor empty; the length suits the ask.
- 3: some lines speak of things not yet, or no longer, on screen; or a chapter is overloaded; or the story is clearly too long or too short for the ask.
- 1: the pictures and the words are unrelated or out of step throughout.

Visual quality: legible, uncluttered, composed.
- 5: all text legible; nothing overlaps words or parts; balanced, consistent frames.
- 3: some small or crowded text, an overlap, or an awkward or empty frame.
- 1: illegible or broken frames, or clutter that hides the subject.`;

const CONTENT_TASK = `Judge the story's content against the rubric below, written for this request. The rubric is hidden from the story's author.

For each claim under "claims", decide whether the story conveys it to a viewer, in its narration or its pictures: "met", "partly" (conveyed in part, or too vaguely to teach it) or "not met". Any route to the claim counts: the words need not match, and a claim shown clearly in a picture is met. For each misconception under "misconceptions", answer "present" only if the story states or shows it, quoting where, and "absent" otherwise. List every factual error in the story, each quoted with its chapter, whether or not the rubric mentions it. Then score accuracy.`;

const CRAFT_TASK = `Judge the story's craft for a viewer: use of the medium, clarity, sync and pacing, and visual quality, each on its scale. For each, reason first, citing chapters and pictures, then score.`;

const EVIDENCE = {
  type: "object",
  additionalProperties: false,
  required: ["chapter", "where", "quote"],
  properties: {
    chapter: { type: "integer", description: "The chapter, from 1." },
    where: {
      type: "string",
      description: '"line" for the narration, or "picture N" by its number.',
    },
    quote: {
      type: "string",
      description:
        "The words quoted, or a short description of what is visible.",
    },
  },
};

const SCORE = {
  type: "object",
  additionalProperties: false,
  required: ["reasoning", "score", "evidence"],
  properties: {
    reasoning: { type: "string" },
    score: { type: "integer", description: "1 to 5, on its scale." },
    evidence: { type: "array", items: { $ref: "#/$defs/evidence" } },
  },
};

/** The content call's schema, its claims in the order given. */
export function contentSchema(
  claims: readonly { id: string; claim: string }[],
  avoid: readonly { id: string; claim: string }[],
): Record<string, unknown> {
  return {
    type: "object",
    additionalProperties: false,
    required: ["claims", "misconceptions", "errors", "accuracy"],
    $defs: {
      evidence: EVIDENCE,
      score: SCORE,
      claim: {
        type: "object",
        additionalProperties: false,
        required: ["reasoning", "verdict", "evidence"],
        properties: {
          reasoning: { type: "string" },
          verdict: { type: "string", enum: ["met", "partly", "not met"] },
          evidence: { type: "array", items: { $ref: "#/$defs/evidence" } },
        },
      },
      misconception: {
        type: "object",
        additionalProperties: false,
        required: ["verdict", "evidence"],
        properties: {
          verdict: { type: "string", enum: ["present", "absent"] },
          evidence: { type: "array", items: { $ref: "#/$defs/evidence" } },
        },
      },
    },
    properties: {
      claims: {
        type: "object",
        additionalProperties: false,
        required: claims.map((c) => c.id),
        properties: Object.fromEntries(
          claims.map((c) => [
            c.id,
            { $ref: "#/$defs/claim", description: c.claim },
          ]),
        ),
      },
      misconceptions: {
        type: "object",
        additionalProperties: false,
        required: avoid.map((c) => c.id),
        properties: Object.fromEntries(
          avoid.map((c) => [
            c.id,
            { $ref: "#/$defs/misconception", description: c.claim },
          ]),
        ),
      },
      errors: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["chapter", "quote", "why"],
          properties: {
            chapter: { type: "integer" },
            quote: { type: "string" },
            why: { type: "string" },
          },
        },
      },
      accuracy: { $ref: "#/$defs/score" },
    },
  };
}

/** The craft call's schema. */
export function craftSchema(): Record<string, unknown> {
  return {
    type: "object",
    additionalProperties: false,
    required: ["medium", "clarity", "sync", "visual"],
    $defs: { evidence: EVIDENCE, score: SCORE },
    properties: {
      medium: { $ref: "#/$defs/score" },
      clarity: { $ref: "#/$defs/score" },
      sync: { $ref: "#/$defs/score" },
      visual: { $ref: "#/$defs/score" },
    },
  };
}

interface Evidence {
  readonly chapter: number;
  readonly where: string;
  readonly quote: string;
}

interface Score {
  readonly reasoning: string;
  readonly score: number;
  readonly evidence: readonly Evidence[];
}

export interface ContentAnswer {
  readonly claims: Readonly<
    Record<
      string,
      {
        readonly reasoning: string;
        readonly verdict: "met" | "partly" | "not met";
        readonly evidence: readonly Evidence[];
      }
    >
  >;
  readonly misconceptions: Readonly<
    Record<
      string,
      {
        readonly verdict: "present" | "absent";
        readonly evidence: readonly Evidence[];
      }
    >
  >;
  readonly errors: readonly {
    readonly chapter: number;
    readonly quote: string;
    readonly why: string;
  }[];
  readonly accuracy: Score;
}

export interface CraftAnswer {
  readonly medium: Score;
  readonly clarity: Score;
  readonly sync: Score;
  readonly visual: Score;
}

/** A story's scores under one judgment, held to the evidence rule. */
export interface Scores {
  /** 0 to 100: the weighted share of claims met. */
  readonly coverage: number;
  readonly dimensions: Readonly<Record<Dimension, number>>;
  /** 0 to 100: the mean of coverage and the five dimensions on its scale. */
  readonly story: number;
  /** Each claim's credit, 1, 0.5 or 0, after the evidence rule. */
  readonly claims: Readonly<Record<string, number>>;
  /** The misconceptions found, quoted. */
  readonly misconceptions: readonly string[];
  readonly errors: number;
  /** What the evidence rule caught. */
  readonly flags: readonly string[];
}

/** A dimension's 1 to 5 on the story score's 0 to 100. */
export const scaled = (s: number): number => ((s - 1) / 4) * 100;

/** The scores of a story never made: nothing conveyed, nothing to see. */
export function emptyScores(prompt: Prompt): Scores {
  return {
    coverage: 0,
    dimensions: { accuracy: 1, medium: 1, clarity: 1, sync: 1, visual: 1 },
    story: 0,
    claims: Object.fromEntries(
      [...prompt.must, ...prompt.show].map((c) => [c.id, 0]),
    ),
    misconceptions: [],
    errors: 0,
    flags: ["no story: scored 0"],
  };
}

/** Holds a judgment to its evidence, and scores it. */
export function scoreOf(
  prompt: Prompt,
  content: ContentAnswer,
  craft: CraftAnswer,
  chapters: number,
  pictures: number,
): Scores {
  const flags: string[] = [];
  const valid = (e: Evidence): boolean => {
    const picture = /picture\s+(\d+)/i.exec(e.where);
    if (picture !== null && Number(picture[1]) > pictures) {
      flags.push(`cites picture ${picture[1]}, of ${pictures}`);
      return false;
    }
    if (e.chapter < 1 || e.chapter > chapters) {
      flags.push(`cites chapter ${e.chapter}, of ${chapters}`);
      return false;
    }
    return e.quote.trim() !== "";
  };
  const claims: Record<string, number> = {};
  let met = 0;
  let weight = 0;
  for (const c of [...prompt.must, ...prompt.show]) {
    const a = content.claims[c.id];
    const credit =
      a === undefined || a.verdict === "not met"
        ? 0
        : a.evidence.some(valid)
          ? a.verdict === "met"
            ? 1
            : 0.5
          : (flags.push(`${c.id} ${a.verdict} without evidence: not met`), 0);
    claims[c.id] = credit;
    met += credit * c.weight;
    weight += c.weight;
  }
  const misconceptions = prompt.avoid
    .filter((c) => {
      const a = content.misconceptions[c.id];
      return a?.verdict === "present" && a.evidence.some(valid);
    })
    .map((c) => c.id);
  const clamp = (name: Dimension, s: Score): number => {
    const n = Math.round(s.score);
    if (n < 1 || n > 5) {
      flags.push(`${name} scored ${s.score}, outside 1 to 5`);
    }
    const v = Math.min(5, Math.max(1, n));
    if ((v <= 2 || v === 5) && !s.evidence.some(valid)) {
      flags.push(`${name} ${v} without a cited chapter`);
    }
    return v;
  };
  let accuracy = clamp("accuracy", content.accuracy);
  if (misconceptions.length > 0 && accuracy > 2) {
    flags.push(
      `accuracy ${accuracy} capped at 2: ${misconceptions.join(", ")} present`,
    );
    accuracy = 2;
  }
  const dimensions: Record<Dimension, number> = {
    accuracy,
    medium: clamp("medium", craft.medium),
    clarity: clamp("clarity", craft.clarity),
    sync: clamp("sync", craft.sync),
    visual: clamp("visual", craft.visual),
  };
  const coverage = weight === 0 ? 0 : (met / weight) * 100;
  const story =
    (coverage + DIMENSIONS.reduce((s, d) => s + scaled(dimensions[d]), 0)) / 6;
  return {
    coverage,
    dimensions,
    story,
    claims,
    misconceptions,
    errors: content.errors.length,
    flags,
  };
}

/** A shuffled copy, by a seeded generator so a judgment is replayable. */
export function shuffled<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  let s = seed >>> 0 || 1;
  for (let i = out.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** One judgment, as judge/<judge>-<sample>.json keeps it. */
export interface Judgment {
  readonly judge: string;
  readonly sample: number;
  readonly reviewer: number;
  readonly seed: number;
  readonly scores: Scores;
  readonly content: ContentAnswer | null;
  readonly craft: CraftAnswer | null;
  readonly usage: Usage;
  readonly micros: number;
  readonly seconds: number;
  readonly failure: string | null;
}

/** The story as the judge reads it: the words, then each picture after its label. */
export async function storyBlocks(dir: string): Promise<{
  blocks: ContentBlockParam[];
  chapters: number;
  pictures: number;
}> {
  const review = path.join(dir, "review");
  const input = JSON.parse(
    await fs.readFile(path.join(review, "input.json"), "utf8"),
  ) as {
    chapters: unknown[];
    credit?: unknown;
    license?: unknown;
    forkedFrom?: unknown;
  };
  const { credit: _c, license: _l, forkedFrom: _f, ...words } = input;
  const { pictures } = JSON.parse(
    await fs.readFile(path.join(review, "pictures.json"), "utf8"),
  ) as { pictures: ReviewPictureFile[] };
  const blocks: ContentBlockParam[] = [
    { type: "text", text: `The story's words:\n${JSON.stringify(words)}` },
  ];
  for (const [i, p] of pictures.entries()) {
    const png = await fs.readFile(path.join(review, p.file));
    blocks.push({ type: "text", text: `Picture ${i + 1}: ${p.label}` });
    blocks.push({
      type: "image",
      source: {
        type: "base64",
        media_type: "image/png",
        data: png.toString("base64"),
      },
    });
  }
  const last = blocks.at(-1)!;
  blocks[blocks.length - 1] = {
    ...last,
    cache_control: { type: "ephemeral" },
  } as ContentBlockParam;
  return { blocks, chapters: input.chapters.length, pictures: pictures.length };
}

/** The JSON answer of a structured-output response. */
function answerOf<T>(m: Message): T {
  if (m.stop_reason === "refusal") {
    throw new Error("the judge refused");
  }
  if (m.stop_reason === "max_tokens") {
    throw new Error("the judge's answer was cut off at the output limit");
  }
  const text = m.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("");
  return JSON.parse(text) as T;
}

/** Judges one story once, with one model. */
export async function judge(o: {
  readonly anthropic: Anthropic;
  readonly model: string;
  readonly judgeName: string;
  readonly prompt: Prompt;
  readonly dir: string;
  readonly sample: number;
}): Promise<Judgment> {
  const started = Date.now();
  // FNV-1a of the story, the judge and the sample: the same order each
  // time that judgment is asked, a different one for each other.
  const key = `${o.prompt.id}#${path.basename(o.dir)}#${o.judgeName}#${o.sample}`;
  let seed = 2166136261;
  for (let i = 0; i < key.length; i++) {
    seed = Math.imul(seed ^ key.charCodeAt(i), 16777619) >>> 0;
  }
  const story = await storyBlocks(o.dir);
  const claims = shuffled([...o.prompt.must, ...o.prompt.show], seed);
  const avoid = shuffled(o.prompt.avoid, seed + 1);
  const ask = (task: string, schema: Record<string, unknown>) =>
    o.anthropic.messages
      .stream({
        model: o.model,
        max_tokens: MAX_TOKENS,
        thinking: { type: "adaptive" },
        output_config: {
          effort: "high",
          format: { type: "json_schema", schema },
        },
        system: [
          {
            type: "text",
            text: BRIEF,
            cache_control: { type: "ephemeral" },
          },
        ],
        messages: [
          {
            role: "user",
            content: [...story.blocks, { type: "text", text: task }],
          },
        ],
      })
      .finalMessage();
  const request = `The request the story answers: ${JSON.stringify(o.prompt.prompt)}`;
  let usage = NO_USAGE;
  let micros = 0;
  const count = (m: Message) => {
    const u = usageOf(m);
    usage = addUsage(usage, u);
    micros += requestMicros(o.model, u);
  };
  try {
    const c = await ask(
      `${request}\n\n${CONTENT_TASK}\n\nThe rubric:\n${JSON.stringify({
        claims: claims.map((x) => ({ id: x.id, claim: x.claim })),
        misconceptions: avoid,
      })}`,
      contentSchema(claims, avoid),
    );
    count(c);
    const content = answerOf<ContentAnswer>(c);
    const k = await ask(`${request}\n\n${CRAFT_TASK}`, craftSchema());
    count(k);
    const craft = answerOf<CraftAnswer>(k);
    return {
      judge: o.judgeName,
      sample: o.sample,
      reviewer: REVIEWER_VERSION,
      seed,
      scores: scoreOf(o.prompt, content, craft, story.chapters, story.pictures),
      content,
      craft,
      usage,
      micros,
      seconds: (Date.now() - started) / 1000,
      failure: null,
    };
  } catch (err) {
    return {
      judge: o.judgeName,
      sample: o.sample,
      reviewer: REVIEWER_VERSION,
      seed,
      scores: emptyScores(o.prompt),
      content: null,
      craft: null,
      usage,
      micros,
      seconds: (Date.now() - started) / 1000,
      failure: err instanceof Error ? err.message : String(err),
    };
  }
}
