import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { suite, test } from "node:test";
import type { Asset } from "@vizmode/scene/catalog";
import { CONDITION_NAMES } from "@vizmode/scene/conditions";
import type { CatalogEntry } from "../src/catalog.ts";
import {
  entryOf,
  isOf,
  parseQuery,
  publishStatements,
  schemaStatements,
  scoreOf,
  sqlCatalog,
} from "../src/catalog.ts";
import type { Question } from "./anatomy-questions.ts";
import { MOTION_SEARCH } from "@vizmode/scene/fold";
import { HELD_OUT } from "./anatomy-held-out.ts";
import { QUESTIONS } from "./anatomy-questions.ts";

/**
 * How the library's first answer serves a question (notebooks/anatomy.md,
 * "Measured by what people ask"):
 *
 * - found: it is a figure that shows it, with every part it needs, or
 *   the first of several that show it together, all in the one answer;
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
  if (x.together === true) {
    const has = (p: string) =>
      drawn.some((e) => e.parts.some((y) => y.key === p));
    if (!x.parts.every((p) => p.split("|").some(has))) {
      return "no part";
    }
    const answer = (await catalog.search(x.ask)).map((e) => e.name);
    return x.figures.includes(answer[0] ?? "") &&
      x.figures.every((n) => answer.includes(n))
      ? "found"
      : "other first";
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
      found: 360,
      "other first": 17,
      "no part": 4,
      "not drawn": 4,
    });
    assert.deepEqual(await table(HELD_OUT), {
      found: 24,
      "other first": 19,
      "no part": 1,
      "not drawn": 4,
    });
  });

  // Search and coverage apart: of the questions of a condition that find
  // their figure first, how many find a drawing of the condition itself,
  // and how many only where it happens, each a drawing wanted.
  void test("finds a drawing of a condition, or only where it happens", async () => {
    const found = { drawn: 0, place: 0 };
    for (const x of QUESTIONS) {
      if (x.condition !== undefined && (await measure(x)) === "found") {
        found[x.condition] += 1;
      }
    }
    assert.deepEqual(found, { drawn: 71, place: 65 });
  });

  // A title is read by its words, so what each is taken to be of is held
  // here: a drawing that comes to say a condition is added once it's seen
  // to draw it.
  void test("takes a drawing to be of a condition only where it draws it", () => {
    const of = [...entries.values()].flatMap((e) => {
      const said = CONDITION_NAMES.flat().filter((n) => isOf(e, n));
      return said.length === 0 ? [] : [[e.name, [...new Set(said)].sort()]];
    });
    assert.deepEqual(Object.fromEntries(of), {
      acid_reflux: ["acid reflux"],
      allergy: ["hay fever"],
      atrial_fibrillation: ["AFib", "atrial fibrillation"],
      atherosclerosis: [
        "angina",
        "carotid artery stenosis",
        "heart attack",
        "ischemic stroke",
        "myocardial infarction",
      ],
      sciatica: ["low back pain", "sciatica"],
      cataract: ["cataract"],
      celiac_disease: ["celiac disease"],
      alzheimers_disease: ["Alzheimer disease", "Alzheimer's disease"],
      eczema: ["eczema"],
      collapsed_lung: ["collapsed lung", "pneumothorax"],
      concussion: ["concussion"],
      copd: ["COPD", "emphysema"],
      fatty_liver: ["cirrhosis", "fatty liver"],
      colonoscopy: ["colonoscopy"],
      endometriosis: ["endometriosis"],
      epilepsy: ["epilepsy"],
      otitis_media: ["ear infection", "otitis media"],
      parkinsons_disease: ["Parkinson disease", "Parkinson's disease"],
      glaucoma: ["glaucoma"],
      herniated_disk: ["herniated disk"],
      hiccup: ["hiccup", "hiccups"],
      insulin_uptake: ["type 1 diabetes"],
      gallstones: ["cholelithiasis", "gallstones"],
      appendicitis: ["appendectomy", "appendicitis"],
      kidney_stone: ["kidney stone", "kidney stones"],
      neck_pinched_nerve: ["herniated disk", "pinched nerve"],
      pulmonary_embolism: ["deep vein thrombosis", "pulmonary embolism"],
      sleep_apnea: ["sleep apnea", "snoring"],
      stroke: ["hemorrhagic stroke", "ischemic stroke", "stroke"],
      knee_injuries: ["torn meniscus"],
      hernia: [
        "hiatal hernia",
        "inguinal hernia",
        "umbilical hernia",
        "ventral hernia",
      ],
      osteoarthritis: ["knee osteoarthritis", "knee replacement"],
      pneumonia: ["pneumonia"],
      tooth_decay: ["cavities", "dental caries", "tooth decay"],
      tooth_inside: ["root canal", "tooth abscess"],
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
    assert.equal(await first("cataract"), "cataract");
    assert.equal(await first("nosebleed"), "nose_inside");
    assert.equal(await first("why noses bleed"), "nose_inside");
    assert.equal(await first("what a sprained ankle is"), "ankle_ligaments");
    assert.equal(await first("what a hole in the heart is"), "heart_chambers");
    assert.equal(await first("what trigger finger is"), "finger_tendons");
    assert.equal(await first("spinal stenosis"), "cervical_vertebra");
    // An everyday name of one, which no ontology has.
    assert.equal(await first("whiplash"), "cervical_spine");
    // What draws the condition comes before where it happens, by any of
    // the condition's names, whatever else it draws: the herniated disk
    // with its vertebra and roots, before the healthy disk alone.
    assert.equal(await first("what a herniated disc is"), "herniated_disk");
    assert.equal(await first("what a slipped disk is"), "herniated_disk");
    assert.equal(
      await first("what a herniated disc in the neck presses on"),
      "neck_pinched_nerve",
    );
    assert.equal(await first("what a tooth abscess is"), "tooth_inside");
    // A title that only mentions the condition is of a healthy place.
    const capsule = entries.get("shoulder_capsule");
    assert.ok(capsule !== undefined);
    assert.match(capsule.title, /, the sleeve .* in a frozen shoulder/);
    const frozen = parseQuery("frozen shoulder");
    assert.ok(
      scoreOf(capsule, frozen) <
        scoreOf(
          { ...capsule, title: `Frozen shoulder: ${capsule.title}` },
          frozen,
        ),
    );
    // What is commonly done is filed as what goes wrong is.
    assert.equal(await first("what a tracheostomy is"), "larynx");
    assert.equal(await first("where a chest tube goes"), "lungs_inside");
    assert.equal(await first("spinal tap"), "lumbar_vertebra");
    // And what a library of health lists, whether or not it was ever asked.
    assert.equal(await first("Achilles tendonitis"), "achilles_tendon");
    // The drawing of a hiccup comes before the muscle that has them.
    assert.deepEqual(
      (await catalog.search("why do we get hiccups"))
        .slice(0, 2)
        .map((c) => c.name),
      ["hiccup", "diaphragm"],
    );
    assert.equal(await first("what the diaphragm is"), "diaphragm");
    assert.equal(await first("how the diaphragm moves"), "diaphragm");
    assert.equal(await first("what an IUD is"), "uterus_inside");
    assert.equal(await first("what strabismus is"), "eye_muscles_side");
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

  void test("reads a region as where to look, but not for what is asked for by name and has a place", async () => {
    const first = async (query: string) =>
      (await catalog.search(query, { limit: 1 }))[0]?.name;
    // The cord and the spine are where they are; the region is what each
    // acts on.
    assert.equal(
      await first("which spinal cord segment controls the arms"),
      "spinal_cord",
    );
    assert.equal(
      await first("how the spine carries the weight of the head"),
      "spine",
    );
    // A clot has no place of its own, and is where the question puts it:
    // in the arm, whose veins and arteries say alike of a clot.
    assert.deepEqual(
      (await catalog.search("a blood clot in the arm", { limit: 2 }))
        .map((e) => e.name)
        .sort(),
      ["arm_arteries", "arm_veins"],
    );
    // A condition's name asks for no figure by a word of it, and is
    // answered by what draws it, not by the arm.
    assert.equal(
      await first("why a heart attack hurts in the left arm"),
      "atherosclerosis",
    );
  });

  void test("reads a word by what it asks for, not only where it is found", async () => {
    const first = async (query: string) =>
      (await catalog.search(query, { limit: 1 }))[0]?.name ?? "";
    // A figure named for how it is seen is of the same thing, after the
    // one named for the thing alone, unless the query asks to see it so.
    assert.equal(await first("heart"), "heart");
    // The drawing with blood going through it, and of the hearts true to
    // life the one cut open.
    assert.deepEqual(
      (
        await catalog.search("how blood flows through the heart", { limit: 2 })
      ).map((e) => e.name),
      ["beating_heart", "heart_inside"],
    );
    assert.equal(await first("what the tailbone is"), "tailbone");
    assert.equal(await first("why my tailbone hurts"), "tailbone");
    // Where a part lies is not what it is: the radius, on the thumb's
    // side, is no bone of the thumb, so its forearm is no figure of one.
    // Before it comes only the drawing of what arthritis is.
    assert.deepEqual(
      (
        await catalog.search("what arthritis in the thumb is", { limit: 2 })
      ).map((e) => e.name),
      ["rheumatoid_arthritis", "wrist_side"],
    );
    // A word in capitals is a name, and what hasn't it is something else:
    // not the eye's tear system, which is one of the few that has "tear".
    for (const query of ["why the ACL tears", "ACL tear"]) {
      assert.equal(await first(query), "knee_injuries");
    }
    assert.equal(await first("torn PCL"), "knee_cruciates");
    assert.deepEqual(parseQuery("why the ACL tears").capitals, ["acl"]);
    assert.equal(parseQuery("WHY THE ACL TEARS").capitals, undefined);
    // Which of two sides is no view.
    assert.equal(parseQuery("the opposite side of the brain").view, undefined);
    assert.equal(parseQuery("the brain from the side").view, "lateral");
    // A system asked for by name: no figure without it comes first.
    for (const [query, system] of [
      ["muscles for lower back pain", "muscular"],
      ["where a breathing tube goes", "respiratory"],
    ] as const) {
      const name = await first(query);
      assert.ok(
        entries.get(name)?.systems?.includes(system) === true,
        `${query}: ${name}`,
      );
    }
  });

  void test("finds what moves by what it does", async () => {
    const first = async (query: string) =>
      (await catalog.search(query, { limit: 1 }))[0];
    for (const [query, name] of [
      ["how the heart beats", "beating_heart"],
      ["how we breathe", "chest_inside"],
      ["how the diaphragm moves when you breathe in", "chest_inside"],
      ["how food gets down to the stomach", "esophagus"],
      ["how the stomach empties", "stomach"],
      ["how we hear", "ear_inside"],
      ["how the knee bends", "knee_hinge"],
      ["how the elbow bends", "elbow_hinge"],
      ["how do muscles move bones", "elbow_muscles"],
      ["why muscles work in pairs", "elbow_muscles"],
      ["how the eye focuses", "eye_focus"],
      ["how the eye focuses near and far", "eye_focus"],
      ["what the ciliary muscle does", "eye_focus"],
      ["why the pupil gets smaller in bright light", "eye_pupil"],
    ]) {
      assert.equal((await first(query!))?.name, name, query);
    }
    // Of the hearts true to life that beat, the one with both its sides.
    const beats = await catalog.search("how the heart beats");
    assert.equal(
      beats.find((e) => e.motions?.[0]?.[0] === "heartbeat")?.name,
      "heart_chambers",
    );
    // What a refusal says to search for leads to a figure that does it.
    for (const [prop, query] of Object.entries(MOTION_SEARCH)) {
      const found = await first(query);
      assert.equal(found?.motions?.[0]?.[0], prop, `${query}: ${found?.name}`);
    }
    // Which muscles move a thing is no wish to see it move.
    assert.equal(parseQuery("how the knee moves").moves, true);
    assert.equal(parseQuery("muscles that move the eye").moves, undefined);
  });

  void test("puts a figure about where a condition happens before one that has it too", () => {
    const score = (name: string, query: string) =>
      scoreOf(entries.get(name)!, parseQuery(query));
    assert.ok(
      score("bile_ducts", "gallstones") > score("liver_vessels", "gallstones"),
    );
    assert.ok(
      score("digestive", "stomach ulcer") > score("diaphragm", "stomach ulcer"),
    );
    assert.ok(
      score("brain_arteries", "brain aneurysm") >
        score("arteries", "brain aneurysm"),
    );
  });

  void test("files a condition on both sides, or on neither", () => {
    // FMA says more of one side than of the other, and gives parts drawn
    // together, or in lobes, terms that are no pair: one term each alone.
    const uneven: string[] = [];
    for (const dir of fs.readdirSync(
      new URL("../../scene/anatomy/figures/", import.meta.url),
    )) {
      const asset = JSON.parse(
        fs.readFileSync(
          new URL(`../../scene/anatomy/figures/${dir}`, import.meta.url),
          "utf8",
        ),
      ) as Asset;
      const terms = new Map(
        asset.parts.map((p) => [p.key, p.terms?.fma?.length ?? 0]),
      );
      const parts = entries.get(asset.name)!.parts;
      for (const p of parts) {
        const twin = parts.find(
          (x) =>
            p.key.startsWith("left_") && x.key === `right_${p.key.slice(5)}`,
        );
        if (
          twin !== undefined &&
          terms.get(p.key) === 1 &&
          terms.get(twin.key) === 1 &&
          [...(p.conditions ?? [])].sort().join() !==
            [...(twin.conditions ?? [])].sort().join()
        ) {
          uneven.push(`${asset.name}.${p.key}`);
        }
      }
    }
    assert.deepEqual(uneven, []);
  });
});
