import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { suite, test } from "node:test";
import type { Asset } from "@vizmode/scene/catalog";
import type { CatalogEntry } from "../src/catalog.ts";
import {
  entryOf,
  parseQuery,
  publishStatements,
  schemaStatements,
  scoreOf,
  sqlCatalog,
} from "../src/catalog.ts";
import type { Question } from "./anatomy-questions.ts";
import { HELD_OUT, QUESTIONS } from "./anatomy-questions.ts";

/**
 * How the library's first answer serves a question (notebooks/anatomy.md,
 * "Measured by what people ask"):
 *
 * - found: it is a figure that shows it, with every part it needs;
 * - other first: there is such a figure, and another came first;
 * - no part: a figure shows it, without a part it needs;
 * - not drawn: no figure shows it.
 */
type Result = "found" | "other first" | "no part" | "not drawn";

/** Everything the library holds that a question could find. */
function library(): CatalogEntry[] {
  return ["anatomy/figures/", "rigs/species/"].flatMap((dir) => {
    const at = new URL(`../../scene/${dir}`, import.meta.url);
    return fs.readdirSync(at).map((f) => {
      const text = fs.readFileSync(new URL(f, at), "utf8");
      return entryOf(
        JSON.parse(text) as Asset,
        "0123456789abcdef",
        text.length,
      );
    });
  });
}

const entries = new Map(library().map((e) => [e.name, e]));

const db = new DatabaseSync(":memory:");
for (const sql of schemaStatements()) {
  db.exec(sql);
}
for (const e of entries.values()) {
  for (const { sql, params } of publishStatements(e, "2026-12-14")) {
    db.prepare(sql).run(...params);
  }
}
const catalog = sqlCatalog({
  all: (sql, params) =>
    Promise.resolve(
      db.prepare(sql).all(...params) as Record<string, unknown>[],
    ),
});

/** Whether an entry has every part a question needs. */
function hasParts(e: CatalogEntry, x: Question): boolean {
  return x.parts.every((p) =>
    p.split("|").some((key) => e.parts.some((y) => y.key === key)),
  );
}

async function measure(x: Question): Promise<Result> {
  const drawn = x.figures.flatMap((n) => entries.get(n) ?? []);
  if (drawn.length === 0) {
    return "not drawn";
  }
  const full = drawn.filter((e) => hasParts(e, x)).map((e) => e.name);
  if (full.length === 0) {
    return "no part";
  }
  const [first] = await catalog.search(x.ask, { limit: 1 });
  return full.includes(first?.name ?? "") ? "found" : "other first";
}

async function table(
  questions: readonly Question[],
): Promise<Record<Result, number>> {
  const out = { found: 0, "other first": 0, "no part": 0, "not drawn": 0 };
  for (const x of questions) {
    out[await measure(x)] += 1;
  }
  return out;
}

void suite("what people ask of the anatomy figures", () => {
  // The counts as they stand, so a change that moves one says so here and
  // in the notebook's table.
  void test("answers them as the notebook's table says", async () => {
    assert.deepEqual(await table(QUESTIONS), {
      found: 101,
      "other first": 29,
      "no part": 21,
      "not drawn": 10,
    });
    assert.deepEqual(await table(HELD_OUT), {
      found: 27,
      "other first": 15,
      "no part": 2,
      "not drawn": 1,
    });
  });

  void test("asks each once, and over every asker", () => {
    const all = [...QUESTIONS, ...HELD_OUT];
    assert.equal(new Set(all.map((x) => x.ask)).size, all.length);
    assert.deepEqual([...new Set(all.map((x) => x.by))].sort(), [
      "medical",
      "patient",
      "student",
    ]);
  });

  void test("finds a condition by its whole name, where it happens", async () => {
    const first = async (query: string) =>
      (await catalog.search(query, { limit: 1 }))[0]?.name;
    assert.equal(await first("carpal tunnel syndrome"), "carpal_tunnel");
    assert.equal(await first("cataract"), "eye_front_inside");
    assert.equal(await first("nosebleed"), "nose_inside");
    assert.equal(await first("why noses bleed"), "nose_inside");
    // Part of a condition's name is none of it.
    const elbow = parseQuery("tennis");
    const whole = parseQuery("tennis elbow");
    const forearm = entries.get("forearm_muscles_back");
    assert.ok(forearm !== undefined);
    assert.equal(scoreOf(forearm, elbow), 0);
    assert.ok(scoreOf(forearm, whole) > 0);
    // The bones a muscle figure is drawn on are no site of its.
    const bones = forearm.parts.filter((p) => p.system === "bone");
    assert.ok(bones.length > 0);
    assert.ok(bones.every((p) => p.conditions === undefined));
  });
});
