/**
 * How well the species answer the questions people ask of them
 * (species-questions.ts), by what scene_library answers, not by what
 * files there are: whether a question, as it is asked, finds a species
 * that shows it; whether that comes first; and whether what it draws has
 * the parts and the motions the explanation points at.
 *
 *   node packages/core/test/species-coverage.ts [--all]
 *
 * prints the count of each, and every question that is not found first,
 * or with --all every question.
 */

import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { STANDARD_COMPONENTS } from "@vizmode/scene";
import type { Asset } from "@vizmode/scene/catalog";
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

/** What a question finds, best first. */
export const ANSWERS = [
  "found first",
  "found, not first",
  "drawn, not found",
  "drawn without the part or the motion",
  "not drawn",
] as const;

export type Answer = (typeof ANSWERS)[number];

export interface Measured {
  readonly question: Question;
  readonly answer: Answer;
  /** What scene_library answers with, in order. */
  readonly found: readonly string[];
  /** The parts and props the nearest species lacks, where it lacks any. */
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

/** What a species lacks of what a question points at: parts, then props. */
function lacking(s: SpeciesAsset, q: Question): string[] {
  const keys = new Set(
    s.parts.filter((p) => p.offered !== false).map((p) => p.key),
  );
  const parts = q.parts.filter((p) => !p.split("|").some((k) => keys.has(k)));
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
        : [value === "true" ? true : value === "false" ? false : value],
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

export async function measure(
  questions: readonly Question[] = QUESTIONS,
): Promise<Measured[]> {
  const all = assets();
  const catalog = catalogOf(all);
  const out: Measured[] = [];
  for (const question of questions) {
    const found = (
      await catalog.search(question.ask, { limit: ASSETS_LIMIT })
    ).map((c) => c.name);
    const drawn = question.species.flatMap((n) =>
      n.startsWith("*") ? ofKind(all, n.slice(1)) : all.has(n) ? [n] : [],
    );
    const lacks = new Map(
      drawn.map((n) => [
        n,
        lacking(all.get(n)!.asset as SpeciesAsset, question),
      ]),
    );
    const whole = drawn.filter((n) => lacks.get(n)!.length === 0);
    const answer: Answer =
      drawn.length === 0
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

if (import.meta.main) {
  const measured = await measure();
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
}
