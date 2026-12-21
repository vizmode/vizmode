/**
 * How well the library answers the questions people ask of it
 * (species-questions.ts, unseen-questions.ts), by what scene_library
 * answers, not by what files there are: whether a question, as it is
 * asked, finds a drawing that shows it; whether that comes first; and
 * whether what it draws has the parts and the motions the explanation
 * points at.
 *
 *   node packages/core/test/species-coverage.ts [--unseen] [--all]
 *
 * prints the count of each, and every question that is not found first,
 * or with --all every question. With --unseen it asks the questions
 * written by someone who hadn't seen the library, and ends with what they
 * want drawn, most wanted first.
 */

import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { STANDARD_COMPONENTS } from "@vizmode/scene";
import type { Asset } from "@vizmode/scene/catalog";
import { motionOf } from "@vizmode/scene/fold";
import { TAXA, TAXON_NAMES } from "@vizmode/scene/taxa";
import { WAYS, WAY_WORDS } from "@vizmode/scene/ways";
import type { Catalog } from "../src/catalog.ts";
import {
  ASSETS_LIMIT,
  entryOf,
  publishStatements,
  schemaStatements,
  sqlCatalog,
} from "../src/catalog.ts";
import type { Question } from "./species-questions.ts";
import { QUESTIONS } from "./species-questions.ts";
import type { UnseenQuestion } from "./unseen-questions.ts";
import { UNSEEN } from "./unseen-questions.ts";

/** What a question finds, best first. */
export const ANSWERS = [
  "found first",
  "found, not first",
  "drawn, not found",
  "drawn without the part or the motion",
  "not drawn",
] as const;

export type Answer = (typeof ANSWERS)[number];

/** A question, whoever asks it, with what would answer it. */
export type Asked = Pick<
  Question,
  "ask" | "species" | "parts" | "shows" | "together"
>;

export interface Measured<Q extends Asked = Question> {
  readonly question: Q;
  readonly answer: Answer;
  /** What scene_library answers with, in order. */
  readonly found: readonly string[];
  /** The parts and props the nearest drawing lacks, where it lacks any. */
  readonly lacks: readonly string[];
}

type SpeciesAsset = Asset<{
  readonly plan: string;
  readonly build: Readonly<Record<string, unknown>>;
}>;

const DIRS = ["anatomy/figures/", "rigs/species/"].map(
  (d) => new URL(`../../scene/${d}`, import.meta.url),
);

function assets(): Map<string, { asset: Asset; bytes: number }> {
  const out = new Map<string, { asset: Asset; bytes: number }>();
  for (const dir of DIRS) {
    for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".json"))) {
      const text = fs.readFileSync(new URL(f, dir), "utf8");
      const asset = JSON.parse(text) as Asset;
      out.set(asset.name, { asset, bytes: text.length });
    }
  }
  return out;
}

/** The whole catalog's index, figures and species, as scene_library has it. */
function catalogOf(all: ReturnType<typeof assets>): Catalog {
  const db = new DatabaseSync(":memory:");
  for (const sql of schemaStatements()) {
    db.exec(sql);
  }
  for (const { asset, bytes } of all.values()) {
    const entry = entryOf(asset, "0123456789abcdef", bytes);
    for (const { sql, params } of publishStatements(entry, "2026-12-17")) {
      db.prepare(sql).run(...params);
    }
  }
  return sqlCatalog({
    all: (sql, params) =>
      Promise.resolve(
        db.prepare(sql).all(...params) as Record<string, unknown>[],
      ),
  });
}

/** Every species of a kind, or of a way of life, by its plain name. */
function ofKind(all: ReturnType<typeof assets>, kind: string): string[] {
  return [...all.values()]
    .filter(({ asset }) => {
      const taxa = (asset.terms?.ncbitaxon ?? []).flatMap(
        (t) => TAXA[t.replace(/^NCBITaxon:/, "")] ?? [],
      );
      return (
        taxa.some((i) => TAXON_NAMES[i]!.split(" ").includes(kind)) ||
        (WAYS[asset.name] ?? []).some((i) => WAY_WORDS[i] === kind)
      );
    })
    .map(({ asset }) => asset.name);
}

/** What a drawing lacks of what a question points at: parts, then props. */
function lacking(s: SpeciesAsset, q: Asked): string[] {
  const keys = new Set(
    s.parts.filter((p) => p.offered !== false).map((p) => p.key),
  );
  const parts = q.parts.filter((p) => !p.split("|").some((k) => keys.has(k)));
  if (s.family === "anatomy") {
    // A figure of the body has one motion, or none.
    const motion = motionOf(s);
    return [
      ...parts,
      ...q.shows.filter((w) => !w.split("|").some((k) => k === motion)),
    ];
  }
  const comp = STANDARD_COMPONENTS.get(s.body.plan)!;
  const shape = (comp.props as { shape?: object }).shape ?? {};

  // Either of two, "gulp|breathe", is the one this component draws with.
  const named = q.shows.map(
    (w) => w.split("|").find((k) => k.split("=")[0]! in shape) ?? w,
  );
  const asked = named.map((w): [string, unknown[]] => {
    const [prop, value] = w.split("=") as [string, string | undefined];
    return [
      prop,
      value === undefined
        ? // A count that runs either way from 0 may have nothing above it.
          [0.5, 1, -1, true, "calm", "stand"]
        : [
            value === "true"
              ? true
              : value === "false"
                ? false
                : // "week=20": a number is asked as one.
                  /^-?\d+(\.\d+)?$/.test(value)
                  ? Number(value)
                  : value,
          ],
    ];
  });
  // A prop asked for with its value is given to draw the others with.
  const given = Object.fromEntries(
    asked.filter(([, vs]) => vs.length === 1).map(([k, [v]]) => [k, v]),
  );
  const shows = asked
    .filter(
      ([prop, values]) =>
        !values.some((v) =>
          draws(comp, { ...s.body.build, ...given, [prop]: v }, prop),
        ),
    )
    .map(([prop, vs]) => (vs.length === 1 ? `${prop}=${String(vs[0])}` : prop));
  return [...parts, ...shows];
}

/** Whether a component takes a prop and draws with it. */
function draws(
  comp: NonNullable<ReturnType<typeof STANDARD_COMPONENTS.get>>,
  props: Record<string, unknown>,
  prop: string,
): boolean {
  const read = comp.props.safeParse(props);
  if (!read.success || !(prop in (read.data as object))) {
    return false;
  }
  try {
    comp.render(read.data, {} as Parameters<typeof comp.render>[1]);
    return true;
  } catch {
    return false;
  }
}

export async function measure<Q extends Asked>(
  questions: readonly Q[],
): Promise<Measured<Q>[]> {
  const all = assets();
  const catalog = catalogOf(all);
  const out: Measured<Q>[] = [];
  for (const question of questions) {
    const found = (
      await catalog.search(question.ask, { limit: ASSETS_LIMIT })
    ).map((c) => c.name);
    const of = (side: string): string[] =>
      side
        .split("|")
        .flatMap((n) =>
          n.startsWith("*") ? ofKind(all, n.slice(1)) : all.has(n) ? [n] : [],
        );
    const drawn = question.species.flatMap(of);
    const lacks = new Map(
      drawn.map((n) => [
        n,
        lacking(all.get(n)!.asset as SpeciesAsset, question),
      ]),
    );
    const whole = drawn.filter((n) => lacks.get(n)!.length === 0);
    const answer: Answer =
      question.together === true
        ? together(question, of, lacks, found)
        : drawn.length === 0
          ? "not drawn"
          : whole.length === 0
            ? "drawn without the part or the motion"
            : whole.includes(found[0] ?? "")
              ? "found first"
              : whole.some((n) => found.includes(n))
                ? "found, not first"
                : "drawn, not found";
    const nearest = [...lacks.values()].sort((a, b) => a.length - b.length)[0];
    out.push({
      question,
      answer,
      found,
      lacks: whole.length > 0 ? [] : (nearest ?? []),
    });
  }
  return out;
}

/**
 * How a comparison is answered: by a drawing of each side, which between
 * them have every part and prop it asks, all among the first answers and
 * one of them first.
 */
function together(
  question: Asked,
  of: (side: string) => string[],
  lacks: ReadonlyMap<string, readonly string[]>,
  found: readonly string[],
): Answer {
  const sides = question.species.map(of);
  const drawn = sides.flat();
  if (sides.some((side) => side.length === 0)) {
    return "not drawn";
  }
  const asked = new Set([...lacks.values()].flat());
  if ([...asked].some((w) => drawn.every((n) => lacks.get(n)!.includes(w)))) {
    return "drawn without the part or the motion";
  }
  return drawn.includes(found[0] ?? "") &&
    sides.every((side) => side.some((n) => found.includes(n)))
    ? "found first"
    : drawn.some((n) => found.includes(n))
      ? "found, not first"
      : "drawn, not found";
}

/** Something to draw, and the questions that want it. */
export interface Wanted {
  /** The drawing to make, or the drawing there is and what it lacks. */
  readonly name: string;
  readonly questions: readonly UnseenQuestion[];
}

const weight = (w: Wanted): number =>
  w.questions.reduce((sum, q) => sum + q.common, 0);
const askers = (w: Wanted): number =>
  new Set(w.questions.map((q) => q.by)).size;

/**
 * What is to be drawn, most wanted first: by how many kinds of asker want
 * it, then by how often it is asked, the sum of its questions' "common".
 * Questions one drawing would answer name it alike, so they count together.
 */
export function wanted(
  measured: readonly Measured<UnseenQuestion>[],
): Wanted[] {
  const by = new Map<string, UnseenQuestion[]>();
  for (const { question, answer, lacks } of measured) {
    if (answer === "not drawn" || answer === ANSWERS[3]) {
      const [first] = question.species;
      const name = [first, ...lacks.map((k) => `+${k}`)].join(" ");
      by.set(name, [...(by.get(name) ?? []), question]);
    }
  }
  return [...by]
    .map(([name, questions]) => ({ name, questions }))
    .sort(
      (a, b) =>
        askers(b) - askers(a) ||
        weight(b) - weight(a) ||
        (a.name < b.name ? -1 : 1),
    );
}

if (import.meta.main) {
  const unseen = process.argv.includes("--unseen")
    ? await measure(UNSEEN)
    : undefined;
  const measured: readonly Measured<Asked>[] =
    unseen ?? (await measure(QUESTIONS));
  for (const a of ANSWERS) {
    console.log(
      `${String(measured.filter((m) => m.answer === a).length).padStart(4)}  ${a}`,
    );
  }
  console.log(`${String(measured.length).padStart(4)}  asked\n`);
  const all = process.argv.includes("--all");
  for (const a of ANSWERS) {
    for (const m of measured) {
      if (m.answer === a && (all || a !== ANSWERS[0])) {
        console.log(
          `${a}: ${m.question.ask} · ${m.lacks.join(" ") || "-"} · ${m.found.join(" ")}`,
        );
      }
    }
  }
  if (unseen !== undefined) {
    console.log("\nWanted: kinds of asker, how often, what");
    for (const w of wanted(unseen)) {
      console.log(
        `${askers(w)} ${weight(w)} ${w.name} · ${w.questions.map((q) => `${q.by}: ${q.ask}`).join(" / ")}`,
      );
    }
  }
}
