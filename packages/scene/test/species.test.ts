import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import type { SpeciesSpec } from "../scripts/species.ts";
import { speciesAsset } from "../scripts/species.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import {
  ASSET_PROPS,
  assetNames,
  assetProblems,
  encodeAsset,
} from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { settle } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import {
  SPECIES_FAMILY,
  SPECIES_KIND,
  kindOf,
  overBuild,
  speciesProblems,
} from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { TAXA, TAXON_NAMES } from "../src/taxa.ts";
import type { Species } from "./species-drawn.ts";
import {
  KEPT,
  NAMES,
  PINS,
  draw,
  drawn,
  errors,
  keptText,
  made,
  read,
  text,
  versionOf,
} from "./species-drawn.ts";
import { SHARES, shareOf } from "./species-parts.ts";

/**
 * Marks as compared across components: the root key each draws under
 * ("dog", "animal") left out wherever a key is, and whether strokes
 * scale with the figure, which an alias keeps as it drew and its
 * component does not (aliases.ts); numbers settled, as a drawing's
 * digest settles them, past a last bit the two reach differently.
 */
function unrooted(marks: readonly Mark[]): unknown {
  return JSON.parse(
    JSON.stringify(marks, (k, v: unknown) =>
      k === "scaleWidth"
        ? undefined
        : typeof v === "number"
          ? settle(v)
          : typeof v === "string" && /^n\/[a-z]+\//.test(v)
            ? v.replace(/^n\/[a-z]+\//, "n/")
            : v,
    ),
  ) as unknown;
}

void suite("species", () => {
  void test("each species' parts are checked in one share, and each share has its file", () => {
    const all = Array.from({ length: SHARES }, (_, k) => shareOf(k + 1));
    assert.deepEqual(all.flat().toSorted(), NAMES);
    assert.deepEqual(
      fs
        .readdirSync(import.meta.dirname)
        .filter((f) => /^species-parts-\d+\.test\.ts$/.test(f))
        .toSorted(),
      all.map((_, k) => `species-parts-${k + 1}.test.ts`),
    );
    for (const k of all.keys()) {
      assert.match(
        fs.readFileSync(
          `${import.meta.dirname}/species-parts-${k + 1}.test.ts`,
          "utf8",
        ),
        new RegExp(`^partsSuite\\(${k + 1}\\);$`, "m"),
      );
    }
  });

  void test("every species is what its spec and its plan make now, to the byte", () => {
    const specs = new URL("../rigs/specs/", import.meta.url);
    const files = fs.readdirSync(specs).filter((f) => f.endsWith(".json"));
    assert.deepEqual(files.map((f) => f.slice(0, -5)).sort(), NAMES);
    for (const name of NAMES) {
      const spec = JSON.parse(
        fs.readFileSync(new URL(`${name}.json`, specs), "utf8"),
      ) as SpeciesSpec;
      const s = JSON.parse(text(name)) as Species;
      // Its making and the version it follows are the asset's own; all
      // else is the spec's, or follows from what the plan draws for it.
      const now = {
        ...speciesAsset(spec, s.provenance.made),
        ...(s.follows === undefined ? {} : { follows: s.follows }),
      };
      assert.equal(
        encodeAsset(now),
        text(name),
        `${name}: run node packages/scene/scripts/species.ts ${name}`,
      );
    }
  });

  void test("every species is an asset that keeps the contract and its family's rules", () => {
    assert.ok(NAMES.length >= 11, `${NAMES.length}`);
    for (const name of NAMES) {
      const t = text(name);
      const s = JSON.parse(t) as Species;
      assert.deepEqual(assetProblems(s), [], name);
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      assert.equal(s.name, name);
      assert.equal(s.family, SPECIES_FAMILY);
      assert.equal(s.kind, kindOf(s.body.plan), name);
      assert.equal(encodeAsset(s), t, `${name} is stored as encoded`);
      // Its names, plain and scientific, and its NCBI taxon, which the
      // taxon table knows.
      const terms = s.terms ?? {};
      assert.ok((terms.common ?? []).length > 0, `${name} has a common name`);
      // A cell of many-celled life is of no one species: its cell type
      // or its Plant Ontology term says what it is, or, where what is
      // drawn is a place in cells and no whole one, its Gene Ontology
      // component. A feather is of every bird, a gill of every bony fish, and
      // an ear, a molar, the skin and an airway of a person, and Uberon
      // says which.
      if (s.kind !== SPECIES_KIND && terms.scientific === undefined) {
        if (
          ["feather", "gill", "ear", "molar", "integument", "airway"].includes(
            s.kind,
          )
        ) {
          assert.match(terms["uberon"]?.[0] ?? "", /^UBERON:\d{7}$/, name);
          continue;
        }
        // A crowd, of people or of bacteria, shows what a term of the NCI
        // Thesaurus names: herd immunity, antibiotic resistance. So does a
        // trait, which people inherit and differ in: a blood type.
        // An imaging test is a procedure, which it names too: MRI, CT. So
        // is what a laboratory measures in blood: A1C. And so is what is
        // done to a person, or to what is taken from one: a biopsy.
        if (
          ["crowd", "trait", "imaging", "measurement", "procedure"].includes(
            s.kind,
          )
        ) {
          assert.match(terms["ncit"]?.[0] ?? "", /^NCIT:C\d+$/, name);
          continue;
        }
        // A stretch of life's history no gene or disease ontology names:
        // it is filed under the subject heading of the National Library of
        // Medicine that covers it, as evolution or extinction.
        if (s.kind === "history") {
          assert.match(terms["mesh"]?.[0] ?? "", /^MESH:D\d{6}$/, name);
          continue;
        }
        // So is a cycle of matter, which has a heading of its own, and
        // what an animal does each year, as Animal Migration, and an
        // experiment, as Cloning, Organism.
        if (
          s.kind === "cycle" ||
          s.kind === "behavior" ||
          s.kind === "experiment"
        ) {
          assert.match(terms["mesh"]?.[0] ?? "", /^MESH:D\d{6}$/, name);
          continue;
        }
        // An injury is no disease, and the Disease Ontology has none of
        // decompression: it is filed under its own subject heading.
        if (s.kind === "injury") {
          assert.match(terms["mesh"]?.[0] ?? "", /^MESH:D\d{6}$/, name);
          continue;
        }
        // A disease is named by the Disease Ontology.
        if (s.kind === "disease") {
          assert.match(terms["doid"]?.[0] ?? "", /^DOID:\d+$/, name);
          continue;
        }
        const [cell] = terms.cl ?? terms.po ?? terms.go ?? [];
        assert.match(cell ?? "", /^(CL|PO|GO):\d{7}$/, name);
        assert.equal(
          cell!.startsWith("GO:"),
          [
            "Membrane",
            "Dna",
            "Ribosome",
            "Pcr",
            "Chromatin",
            "Telomere",
            "OpenChromatin",
            "GasExchange",
            "Antibody",
            "ImmuneResponse",
            "KillerTCell",
            "Plasmodium",
            "Enzyme",
            "Fever",
            "Antibiotic",
            "Vaccination",
            "Allergy",
            "InsulinUptake",
            "Clot",
            "MuscleRepair",
            "Transfusion",
            "RhPregnancy",
            "Chemotherapy",
            "Immunotherapy",
            "Inheritance",
            "DrugReceptor",
            "Healing",
            "Photosynthesis",
            "Respiration",
            "MenstrualCycle",
            "Menopause",
            "Endometriosis",
            "EarInfection",
            "Pregnancy",
            "Sleep",
            "BabyTeeth",
            "ReflexArc",
            "Atp",
            "Taste",
            "Sneeze",
            "Hiccup",
            "Smell",
            "Cough",
            "CellCycle",
            "Placenta",
            "BeatingHeart",
            "OneBreath",
            "Digestion",
            "BloodSugarBalance",
            "HemoglobinOxygen",
            "Dialysis",
            "Osteoporosis",
            "Pacemaker",
            "FattyLiver",
            "Ivf",
            "RadiationTherapy",
            "Migraine",
            "Concussion",
            "Parkinsons",
            "Memory",
            "Alzheimers",
            "NeuromuscularJunction",
            "VentilationPerfusion",
            "Gastrulation",
            "Complement",
            "ApoptosisPathways",
            "LoopOfHenle",
            "Gluconeogenesis",
            "LeftRight",
            "Pneumonia",
            "Gallstones",
            "Appendicitis",
            "Splicing",
            "LacOperon",
            "SleepApnea",
            "Eczema",
            "Cataract",
            "GramStain",
            "KneeOsteoarthritis",
            "KneeInjuries",
            "EnzymeAction",
            "CardiacArrest",
            "CollapsedLung",
            "Copd",
            "Depression",
            "BackPain",
            "Osmosis",
            "Hernia",
            "Seizures",
            "Fermentation",
            "Ketosis",
            "AutoimmuneDisease",
            "CeliacDisease",
            "AtrialFibrillation",
            "MultipleSclerosis",
            "CysticFibrosis",
            "GutBrain",
            "Endocytosis",
            "Sepsis",
            "FrankStarling",
            "StomachAcid",
            "Glaucoma",
            "RheumatoidArthritis",
          ].includes(s.body.plan) || ["sarcomere", "synapse"].includes(name),
          name,
        );
        continue;
      }
      assert.equal((terms.scientific ?? []).length, 1, name);
      const [taxon] = terms.ncbitaxon ?? [];
      assert.match(taxon ?? "", /^NCBITaxon:\d+$/, name);
      assert.ok(TAXA[taxon!.slice("NCBITaxon:".length)] !== undefined, name);
      // Each fact cited in one of its sources.
      assert.ok((s.body.cites ?? []).length > 0, `${name} cites its facts`);
    }
  });

  void test("the species the retired aliases drew, as they were, draw as the aliases do", async () => {
    setAssetLoader(read);
    // The versions before these were drawn as one outline, which the
    // stories that pinned them draw still.
    const plain: AssetTable = Object.fromEntries(
      KEPT.flatMap(({ name, version }) => {
        const s = JSON.parse(keptText(name, version)) as Species;
        return s.body.plan === "Quadruped" && s.body.build.modeled !== true
          ? [[name, { version, sources: s.sources.map((x) => x.id) }]]
          : [];
      }),
    );
    const pairs: [
      string,
      Record<string, unknown>,
      string,
      Record<string, unknown>,
    ][] = [
      [
        "Dog",
        { pose: "sit", mood: "happy" },
        "dog",
        { pose: "sit", mood: "happy" },
      ],
      ["Dog", { mood: "afraid" }, "dog", { mood: "afraid" }],
      ["Rodent", {}, "house_mouse", {}],
      ["Rodent", { kind: "rat", pose: "run" }, "brown_rat", { pose: "run" }],
    ];
    for (const [alias, given, species, props] of pairs) {
      const a = draw(alias, given);
      const b = await drawn("Quadruped", { asset: species, ...props }, plain);
      assert.deepEqual(errors(b), []);
      assert.deepEqual(unrooted(b.marks), unrooted(a.marks), species);
    }
  });

  void test("a node's props change only what they name of the build", async () => {
    setAssetLoader(read);
    const fox = (JSON.parse(text("red_fox")) as Species).body.build;
    const longer = await drawn("Quadruped", {
      asset: "red_fox",
      proportions: { tail: 2 },
    });
    const composed = draw(
      "Quadruped",
      overBuild(fox, { proportions: { tail: 2 } }),
    );
    assert.deepEqual(errors(longer), []);
    assert.deepEqual(longer.marks, composed.marks);
    assert.deepEqual(
      overBuild(
        { color: "a", proportions: { tail: 1, ears: 2 }, joints: { tail: 3 } },
        { proportions: { tail: 4 }, joints: null, mood: "happy" },
      ),
      {
        color: "a",
        proportions: { tail: 4, ears: 2 },
        joints: null,
        mood: "happy",
      },
    );
  });

  void test("a species is pinned as a figure is, by the prop that names it", () => {
    assert.equal(ASSET_PROPS.Quadruped, "asset");
    assert.equal(ASSET_PROPS.Avian, "asset");
    const beat = {
      add: [
        { id: "f", use: "Quadruped", props: { asset: "red_fox" } },
        { id: "o", use: "Avian", props: { asset: "barn_owl" } },
      ],
    };
    assert.deepEqual(assetNames(beat), ["barn_owl", "red_fox"]);
  });

  void test("a species the story lacks, or another component draws, is refused in words", async () => {
    setAssetLoader(read);
    let [e] = errors(draw("Quadruped", { asset: "red_fxo" }));
    assert.match(
      e!,
      /^node "n": prop "asset": Quadruped has no species "red_fxo"/,
    );
    assert.match(e!, /did you mean "red_fox"/);
    assert.match(e!, /scene_library \{"assets": "red fxo"\} finds species/);
    [e] = errors(await drawn("Avian", { asset: "red_fox" }));
    assert.match(
      e!,
      /prop "asset": "red_fox" is drawn by Quadruped, not Avian: \{"use": "Quadruped", "props": \{"asset": "red_fox"\}\}/,
    );
    [e] = errors(draw("Quadruped", { asset: 3 }));
    assert.match(e!, /prop "asset": "asset" names a species, as a string/);
  });

  void test("a species whose build its component refuses is said, never drawn", async () => {
    const good = JSON.parse(text("dog")) as Species;
    const bad: Species = {
      ...good,
      body: { ...good.body, build: { ...good.body.build, legs: "six" } },
    };
    assert.match(
      speciesProblems(bad, STANDARD_COMPONENTS).join("\n"),
      /build: .*legs/,
    );
    const version = versionOf(encodeAsset(bad));
    made.set(`dog@${version}`, bad);
    setAssetLoader(read);
    const [e] = errors(
      await drawn(
        "Quadruped",
        { asset: "dog" },
        { dog: { version, sources: ["adw", "wikipedia"] } },
      ),
    );
    assert.match(
      e!,
      /prop "asset": the species "dog" has a build Quadruped refuses: .*legs/,
    );
    // A build holds what the animal is, never a pose.
    const posed: Species = {
      ...good,
      body: { ...good.body, build: { ...good.body.build, pose: "sit" } },
    };
    assert.match(
      speciesProblems(posed, STANDARD_COMPONENTS).join("\n"),
      /"pose" is not one of Quadruped's/,
    );
    // Nor what a sex changes, for a plan that has no sexes.
    const sexed: Species = {
      ...good,
      body: { ...good.body, sexes: { female: { color: "#886644" } } },
    };
    assert.match(
      speciesProblems(sexed, STANDARD_COMPONENTS).join("\n"),
      /Quadruped has no "sex"/,
    );
  });

  void test("the picture waits while a species comes, then draws it", async () => {
    let arrive!: (a: Asset) => void;
    setAssetLoader(
      () =>
        new Promise<Asset>((done) => {
          arrive = done;
        }),
    );
    // Props no other test draws: renders are kept by their props.
    const props = { asset: "cat", stride: 0.37 };
    const waiting = draw("Quadruped", props);
    assert.ok(waiting.pending !== undefined, "it waits");
    arrive(read("cat", PINS.cat!.version)!);
    await waiting.pending;
    assert.deepEqual(errors(draw("Quadruped", props)), []);
  });

  void test("the taxon table names each species' groups, and every name it holds is used", () => {
    const used = new Set<number>();
    for (const ids of Object.values(TAXA)) {
      assert.ok(ids.length > 0);
      for (const i of ids) {
        assert.ok(TAXON_NAMES[i] !== undefined);
        used.add(i);
      }
    }
    assert.equal(used.size, TAXON_NAMES.length);
  });
});
