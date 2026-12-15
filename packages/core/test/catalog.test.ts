import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { suite, test } from "node:test";
import type { Asset } from "@vizmode/scene/catalog";
import type { CatalogDb, CatalogEntry } from "../src/catalog.ts";
import {
  entryOf,
  parseQuery,
  publishStatements,
  schemaStatements,
  searchAnswer,
  sqlCatalog,
} from "../src/catalog.ts";

const FIGURES = new URL("../../scene/anatomy/figures/", import.meta.url);

/** The catalog's index in memory, as a computer keeps it. */
function index(entries: readonly CatalogEntry[]): CatalogDb {
  const db = new DatabaseSync(":memory:");
  for (const sql of schemaStatements()) {
    db.exec(sql);
  }
  for (const e of entries) {
    for (const { sql, params } of publishStatements(e, "2026-12-14")) {
      db.prepare(sql).run(...params);
    }
  }
  return {
    all: (sql, params) =>
      Promise.resolve(
        db.prepare(sql).all(...params) as Record<string, unknown>[],
      ),
  };
}

/** Today's figures, as the index holds them. */
function figures(): CatalogEntry[] {
  return fs
    .readdirSync(FIGURES)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const text = fs.readFileSync(new URL(f, FIGURES), "utf8");
      return entryOf(
        JSON.parse(text) as Asset,
        "0123456789abcdef",
        text.length,
      );
    });
}

const catalog = sqlCatalog(index(figures()));

async function names(query: string, limit = 3): Promise<string[]> {
  return (await catalog.search(query, { limit })).map((c) => c.name);
}

/** A figure's entry, by name. */
function entry(name: string): CatalogEntry {
  const found = figures().find((e) => e.name === name);
  assert.ok(found !== undefined, name);
  return found;
}

void suite("the catalog", () => {
  void test("reads a query's side and view apart from its words", () => {
    const q = parseQuery("the left femur, side view");
    assert.equal(q.side, "left");
    assert.equal(q.view, "lateral");
    assert.deepEqual(q.words, [["femur"]]);
    assert.deepEqual(parseQuery("heart inside").view, "section");
    // A limb's inner side, and the views from above and below.
    assert.equal(parseQuery("foot from the inner side").view, "medial");
    assert.equal(parseQuery("pelvis from above").view, "top");
    assert.equal(parseQuery("skull base").view, "bottom");
    assert.deepEqual(parseQuery("skull base").words, [["skull"]]);
    // "side" alone is a word to find, not a view.
    assert.equal(parseQuery("side").view, undefined);
    assert.deepEqual(parseQuery("leg bones").words, [
      ["leg", "lower limb"],
      ["bones", "skeletal"],
    ]);
  });

  void test("finds the figures a query describes, best first", async () => {
    // Whatever figures there are, the first are side views with a left
    // and a femur: today the hip's and the knee's.
    const femur = await names("left femur side view");
    for (const name of femur.slice(0, 2)) {
      const e = entry(name);
      assert.ok(e.views.includes("lateral"), name);
      assert.ok(e.sides?.includes("left") === true, name);
      assert.ok(
        e.parts.some((p) => p.key === "femur"),
        name,
      );
    }
    assert.equal((await names("heart chambers"))[0], "heart_inside");
    assert.equal((await names("heart valves"))[0], "heart_inside");
    assert.equal((await names("heart"))[0], "heart");
    assert.equal((await names("knee"))[0], "knee");
    assert.equal((await names("knee from the side"))[0], "knee_side");
    assert.equal((await names("kneecap"))[0], "knee");
    // The figures whose subject is the thing asked for come first: the
    // bronchial tree before the airways, the bile ducts before the gut.
    assert.equal((await names("bronchi"))[0], "bronchial_tree");
    assert.ok((await names("bronchi")).includes("airways"));
    assert.equal((await names("lungs inside"))[0], "lungs_inside");
    assert.equal((await names("gallbladder"))[0], "bile_ducts");
    assert.equal((await names("liver lobes"))[0], "liver");
    // The brain's figures by lobe each have it, by side or not.
    const [lobe] = await names("frontal lobe", 1);
    assert.ok(
      entry(lobe!).parts.some((p) =>
        /^((right|left)_)?frontal_lobe$/.test(p.key),
      ),
      lobe,
    );
    assert.equal((await names("retina"))[0], "retina");
    assert.equal((await names("eye in section"))[0], "eye_inside");
    // The bladder: first a figure of the urinary tract that draws it.
    const bladder = entry((await names("bladder"))[0]!);
    assert.ok(
      bladder.parts.some((p) => p.key === "bladder"),
      bladder.name,
    );
    assert.ok(bladder.systems?.includes("urinary") === true, bladder.name);
    assert.ok((await names("leg bones", 5)).includes("leg"));
    // A figure wholly of the parts named, over one they are only in.
    assert.deepEqual(await names("radius and ulna", 2), [
      "forearm",
      "forearm_side",
    ]);
    assert.equal((await names("humerus"))[0], "upper_arm");
    assert.equal((await names("femur"))[0], "thigh");
    // A system asked for alone: the figure of it alone, and of the most
    // of the body.
    assert.equal((await names("skeletal system"))[0], "skeleton");
    for (const name of await names("circulatory system", 2)) {
      assert.deepEqual(entry(name).systems, ["cardiovascular"], name);
    }
    assert.equal((await names("bones"))[0], "skeleton");
    // A system's word is met by a figure of that system, never by its
    // parts' names alone.
    for (const name of await names("bones of the back", 3)) {
      assert.ok(entry(name).systems?.includes("skeletal") === true, name);
    }
    // "Of the back" is a place; "from the back" is a view.
    const ofBack = await names("bones of the back", 3);
    assert.ok(
      ofBack.every((n) => entry(n).regions?.includes("back") === true),
      ofBack.join(", "),
    );
    // By a source's term for a part: every figure with the right femur.
    const withFemur = figures().filter((e) => e.terms.includes("FMA24474"));
    assert.ok(withFemur.length >= 5);
    const byTerm = await names("FMA24474", 12);
    assert.equal(byTerm.length, Math.min(12, withFemur.length));
    for (const name of byTerm) {
      assert.ok(entry(name).terms.includes("FMA24474"), name);
    }
    // By a cell's type in the Cell Ontology, however its id is written:
    // the hepatocyte's figures, and none with only some other CL type.
    const withHepatocyte = figures().filter((e) =>
      e.terms.includes("CL:0000182"),
    );
    assert.ok(withHepatocyte.length >= 2);
    for (const q of ["CL:0000182", "CL_0000182", "cl 0000182"]) {
      assert.deepEqual(
        (await names(q, 12)).sort(),
        withHepatocyte.map((e) => e.name).sort(),
        q,
      );
    }
  });

  void test("finds a tissue's figure by its cells", async () => {
    assert.equal((await names("liver lobule"))[0], "liver_lobule");
    assert.ok((await names("hepatocytes")).includes("liver_lobule"));
    assert.ok((await names("podocytes")).includes("renal_corpuscle"));
    assert.ok((await names("goblet cells")).includes("intestinal_villus"));
  });

  void test("finds nothing for what it has nothing of", async () => {
    assert.deepEqual(await names("spaceship"), []);
    assert.deepEqual(await names("the of a"), []);
    // An operator in a query is a word, never FTS5 syntax.
    const quoted = await names('heart" OR "*', 3);
    assert.equal(quoted[0], "heart");
    for (const name of quoted) {
      assert.ok(
        entry(name).title.toLowerCase().includes("heart") ||
          entry(name).parts.some((p) => p.key.includes("heart")),
        name,
      );
    }
  });

  void test("measures how much of a figure each part is", () => {
    const forearm = entry("forearm");
    const shares = forearm.parts.map((p) => p.share ?? 0);
    assert.ok(
      Math.abs(shares.reduce((a, b) => a + b, 0) - 1) < 0.01,
      "the shares make the whole",
    );
    const share = (key: string) =>
      forearm.parts.find((p) => p.key === key)!.share!;
    assert.ok(
      share("radius") + share("ulna") > 0.5,
      "the forearm is its bones",
    );
    assert.ok(share("radius") > share("capitate"));
  });

  void test("resolves names to their current versions, and no others", async () => {
    const found = await catalog.resolve(["heart", "nowhere", "knee"]);
    assert.deepEqual(Object.keys(found).sort(), ["heart", "knee"]);
    assert.deepEqual(found.knee, {
      version: "0123456789abcdef",
      sources: ["bodyparts3d"],
    });
  });

  void test("answers with each candidate's name, views, sides and parts", async () => {
    const found = await catalog.search("left femur side view");
    const answer = searchAnswer("left femur side view", found);
    assert.match(answer, /^Assets for "left femur side view", best first\./);
    assert.match(answer, /"props": \{"figure": "\w+_side"\}/);
    assert.match(
      answer,
      /sides: right, left \("side": "left" draws the left\)/,
    );
    assert.match(answer, /femur \(Thigh bone \(femur\)\)/);
    assert.match(searchAnswer("spaceship", []), /No asset answers "spaceship"/);
  });

  void test("publishes a new version over the old, which stays kept", async () => {
    const db = index(figures());
    const [heart] = figures().filter((e) => e.name === "heart");
    const newer = { ...heart!, version: "fedcba9876543210" };
    for (const { sql, params } of publishStatements(newer, "2026-12-15")) {
      await db.all(sql, params);
    }
    const c = sqlCatalog(db);
    assert.equal(
      (await c.resolve(["heart"])).heart?.version,
      "fedcba9876543210",
    );
    // Indexed once, not twice.
    assert.equal(
      (await c.search("heart", { limit: 12 })).filter((x) => x.name === "heart")
        .length,
      1,
    );
    const kept = await db.all(
      "SELECT version FROM CatalogVersion WHERE name = ? ORDER BY version",
      ["heart"],
    );
    assert.deepEqual(
      kept.map((r) => r.version),
      ["0123456789abcdef", "fedcba9876543210"],
    );
  });

  void test("leaves a retired asset out of search and resolution", async () => {
    // "brain" is retired: it labeled the superior parietal lobule as
    // white matter. Search finds the brain's other figures instead.
    assert.equal(entry("brain").standing, "retired");
    const found = await names("brain", 12);
    assert.ok(!found.includes("brain"), found.join(", "));
    assert.ok(found.includes("brain_lobes"), found.join(", "));
    assert.deepEqual(await catalog.resolve(["brain"]), {});
    assert.deepEqual(Object.keys(await catalog.resolve(["brain_lobes"])), [
      "brain_lobes",
    ]);
  });
});
