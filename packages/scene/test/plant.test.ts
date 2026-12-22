import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { assetNames, encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { apply, lerp } from "../src/geometry.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { plantState } from "../src/plant.ts";
import { leafYear } from "../src/plant-tree.ts";
import { trapPose } from "../src/plant-trap.ts";
import type { Scene } from "../src/scene.ts";
import type { SpeciesBody } from "../src/species.ts";
import { BUILD_PROPS, speciesProblems } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { TAXA } from "../src/taxa.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const SPECIES = [
  "garden_tulip",
  "common_sunflower",
  "garden_pea",
  "english_oak",
  "maize",
  "male_fern",
  "common_haircap_moss",
  "saguaro",
  "scots_pine",
  "venus_flytrap",
  "white_water_lily",
  "dog_rose",
  "highbush_blueberry",
  "common_wheat",
  "rice",
  "common_duckweed",
  "aloe_vera",
  "banana",
  "giant_kelp",
  "bull_kelp",
  "moth_orchid",
  "raffles_pitcher_plant",
  "potato",
  "tomato",
  "apple",
  "common_dandelion",
  "garden_strawberry",
  "zucchini",
];
const FORM: Readonly<Record<string, string>> = {
  garden_tulip: "herb",
  common_sunflower: "herb",
  garden_pea: "herb",
  english_oak: "tree",
  maize: "grass",
  male_fern: "fern",
  common_haircap_moss: "moss",
  saguaro: "cactus",
  scots_pine: "tree",
  venus_flytrap: "herb",
  white_water_lily: "aquatic",
  dog_rose: "shrub",
  highbush_blueberry: "shrub",
  common_wheat: "grass",
  rice: "grass",
  common_duckweed: "aquatic",
  aloe_vera: "rosette",
  banana: "pseudostem",
  giant_kelp: "kelp",
  bull_kelp: "kelp",
  moth_orchid: "epiphyte",
  raffles_pitcher_plant: "vine",
  potato: "herb",
  tomato: "herb",
  apple: "tree",
  common_dandelion: "scapose",
  garden_strawberry: "scapose",
  zucchini: "herb",
};

/** Whether a species floats free on the water, its roots hanging in it. */
const floating = (asset: string): boolean =>
  (body(asset).build.root as { type?: string } | undefined)?.type === "free";

/** Whether a species does not sway: a cactus and a rosette are stiff, a rooted water plant held up by the water, a vine bound to its support. */
const still = (asset: string): boolean =>
  FORM[asset] === "cactus" ||
  FORM[asset] === "rosette" ||
  FORM[asset] === "epiphyte" ||
  FORM[asset] === "vine" ||
  (FORM[asset] === "aquatic" && !floating(asset));

/** Whether a species wilts: not a cactus or anything in water. */
const wilts = (asset: string): boolean =>
  FORM[asset] !== "cactus" && FORM[asset] !== "aquatic" && !alga(asset);

/** Whether a species is a kelp: a brown alga Plant draws, not a plant. */
const alga = (asset: string): boolean => FORM[asset] === "kelp";

/** The poses that show its roots: a floating plant's and an epiphyte's always hang in sight, and a kelp has none. */
const rootsShown = (asset: string): Record<string, unknown>[] =>
  floating(asset) || alga(asset) || FORM[asset] === "epiphyte"
    ? []
    : [{ roots: true }];

/** Whether a tree keeps its leaves the year round. */
const evergreen = (asset: string): boolean => asset === "scots_pine";

/** Whether a species sets seed: a seedless banana's fruit grows without. */
const seedless = (asset: string): boolean =>
  (body(asset).build.fruit as { seeds?: number } | undefined)?.seeds === 0;

/** Whether a species' seed is cut: not a cactus's, a water lily's, a rosette's, a pseudostem herb's or a conifer's, nor one of the garden plants', none measured. */
const seedCut = (asset: string): boolean =>
  !spores(asset) &&
  FORM[asset] !== "cactus" &&
  FORM[asset] !== "aquatic" &&
  FORM[asset] !== "rosette" &&
  FORM[asset] !== "pseudostem" &&
  FORM[asset] !== "epiphyte" &&
  FORM[asset] !== "vine" &&
  FORM[asset] !== "scapose" &&
  !["scots_pine", "potato", "tomato", "apple"].includes(asset);

/** Whether a species makes spores, not flowers and seeds: a fern, a moss, a kelp's zoospores. */
const spores = (asset: string): boolean =>
  FORM[asset] === "fern" || FORM[asset] === "moss" || alga(asset);

/** The organs a species' close views draw, and the one its first stages grow from. */
/** Whether a kelp's stipe ends in one bulb, its blades streaming from it: it has no apical blade. */
const bulb = (asset: string): boolean =>
  (body(asset).build.thallus as { bladder?: string } | undefined)?.bladder ===
  "terminal";

const organsOf = (asset: string): string[] =>
  alga(asset)
    ? bulb(asset)
      ? ["blade", "holdfast", "spores"]
      : ["blade", "holdfast", "apex", "spores"]
    : spores(asset)
      ? ["leaf", "spores"]
      : floating(asset)
        ? ["leaf", "flower", "fruit", "seed", "root"]
        : FORM[asset] === "vine"
          ? ["leaf", "flower", "fruit", "seed", "pitcher"]
          : seedless(asset)
            ? ["leaf", "flower", "fruit"]
            : ["leaf", "flower", "fruit", "seed"];
/** A water plant and a pseudostem herb grown from a sucker draw no first stages up close. */
const earlyOf = (asset: string): string | null =>
  FORM[asset] === "aquatic" || FORM[asset] === "pseudostem"
    ? null
    : spores(asset)
      ? "spores"
      : "seed";

const PINS: AssetTable = Object.fromEntries(
  SPECIES.map((n) => [
    n,
    {
      version: versionOf(text(n)),
      sources: (JSON.parse(text(n)) as Asset).sources.map((s) => s.id),
    },
  ]),
);

setAssetLoader((name, version) => {
  const t = text(name);
  return versionOf(t) === version ? (JSON.parse(t) as Asset) : undefined;
});

const scene = (
  props: Record<string, unknown>,
  params: Scene["params"] = {},
): Scene => ({
  name: "t",
  nodes: [{ id: "n", use: "Plant", props }],
  params,
  camera: {},
});

function draw(props: Record<string, unknown>): Frame {
  return evaluateScene(scene(props), STANDARD_COMPONENTS, shaper, {
    assets: PINS,
  });
}

async function drawn(props: Record<string, unknown>): Promise<Frame> {
  await draw(props).pending;
  return draw(props);
}

const errors = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "error").map(formatIssue);

const keys = (f: Frame): Set<string> =>
  new Set(f.marks.flatMap((m) => m.key.split("/")));

/** The outlines drawn under keys that match, in the scene's own units, in the order painted. */
const outlines = (
  f: Frame,
  key: RegExp,
): { key: string; line: [number, number][] }[] =>
  f.marks
    .filter((m) => m.fill !== null && key.test(m.key))
    .map((m) => {
      const { pts } = m.path[0]!;
      const line: [number, number][] = [];
      for (let i = 0; i < pts.length; i += 6) {
        line.push(apply(m.matrix, pts[i]!, pts[i + 1]!) as [number, number]);
      }
      return { key: m.key, line };
    });

/** Every outline drawn under keys that match, of a path of many each one. */
const shapes = (
  f: Frame,
  key: RegExp,
): { key: string; line: [number, number][] }[] =>
  f.marks
    .filter((m) => m.fill !== null && key.test(m.key))
    .flatMap((m) =>
      m.path.map(({ pts }) => ({
        key: m.key,
        line: Array.from(
          { length: Math.ceil(pts.length / 6) },
          (_, i) =>
            apply(m.matrix, pts[i * 6]!, pts[i * 6 + 1]!) as [number, number],
        ),
      })),
    );

const within = (line: [number, number][], x: number, y: number): boolean => {
  let odd = false;
  for (const [i, [x0, y0]] of line.entries()) {
    const [x1, y1] = line.at(i - 1)!;
    if (y0 > y !== y1 > y && x < ((x1 - x0) * (y - y0)) / (y1 - y0) + x0) {
      odd = !odd;
    }
  }
  return odd;
};

const areaOf = (line: [number, number][]): number =>
  Math.abs(
    line.reduce((sum, [x, y], i) => {
      const [px, py] = line.at(i - 1)!;
      return sum + px * y - x * py;
    }, 0) / 2,
  );

/** Points spread evenly inside an outline. */
const inside = (line: [number, number][]): [number, number][] => {
  const [xs, ys] = [line.map((p) => p[0]), line.map((p) => p[1])];
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const out: [number, number][] = [];
  for (let i = 0; i < 24; i++) {
    for (let j = 0; j < 24; j++) {
      const x = x0 + ((i + 0.5) / 24) * (x1 - x0);
      const y = y0 + ((j + 0.5) / 24) * (y1 - y0);
      if (within(line, x, y)) {
        out.push([x, y]);
      }
    }
  }
  return out;
};

/** An outline's area over that of the least convex shape round it: 1 for an edge with no notch in it. */
const fullness = (line: [number, number][]): number => {
  const sorted = [...line].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const half = (list: [number, number][]): [number, number][] => {
    const out: [number, number][] = [];
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = [out.at(-2)!, out.at(-1)!];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) {
          break;
        }
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  const hull = [...half(sorted), ...half(sorted.reverse())];
  return areaOf(line) / areaOf(hull);
};

const body = (name: string): SpeciesBody =>
  (JSON.parse(text(name)) as Asset<SpeciesBody>).body;

void suite("Plant", () => {
  void test("every species is an asset that keeps the contract, its body all build", () => {
    for (const name of SPECIES) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Plant");
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      assert.equal(encodeAsset(s), t);
      for (const key of Object.keys(s.body.build)) {
        assert.ok(BUILD_PROPS.Plant!.includes(key), `${name} ${key}`);
      }
      const [taxon] = s.terms?.ncbitaxon ?? [];
      assert.ok(TAXA[taxon!.slice("NCBITaxon:".length)] !== undefined, name);
      assert.equal(body(name).build.form, FORM[name]);
    }
    assert.deepEqual(
      assetNames({
        add: [{ id: "s", use: "Plant", props: { asset: "english_oak" } }],
      }),
      ["english_oak"],
    );
  });

  void test("every species draws whole, up close and cut in every pose, cleanly", async () => {
    for (const asset of SPECIES) {
      const form = FORM[asset]!;
      const tree = form === "tree";
      const early = earlyOf(asset);
      const poses: Record<string, unknown>[] = [
        {},
        ...rootsShown(asset),
        { grow: 0 },
        { grow: 2.5 },
        { grow: 4 },
        { grow: 6 },
        // A cactus is too stiff to sway, and a water plant is held up
        // by the water; each says so (below).
        ...(still(asset) ? [] : [{ sway: 0.25, wind: 1 }]),
        ...(wilts(asset) ? [{ mood: "wilted" }] : []),
        // A kelp has no flowers to shut, and refuses the night (below).
        ...(alga(asset) ? [] : [{ days: 0.5 }, { mood: "night" }]),
        { outline: "ink" },
        ...organsOf(asset).map((organ) => ({ organ })),
        // A catkin and a cone have nothing to open, and a spore plant no flower.
        ...(tree || spores(asset) ? [] : [{ organ: "flower", open: 0 }]),
        ...(early === null
          ? []
          : [
              { organ: early, grow: 1.5 },
              { organ: early, grow: 3 },
            ]),
        ...(seedCut(asset) ? [{ organ: "seed", section: true }] : []),
        ...(form === "herb" || form === "grass"
          ? [{ light: 0.8 }, { light: -1, grow: 3 }]
          : []),
        ...(tree && !evergreen(asset)
          ? [{ season: "autumn" }, { season: "winter" }, { year: 0.88 }]
          : []),
      ];
      for (const pose of poses) {
        const props = { asset, ...pose };
        const f = await drawn(props);
        assert.deepEqual(errors(f), [], JSON.stringify(props));
        assert.ok(f.marks.length > 0, JSON.stringify(props));
      }
    }
  });

  void test("each form draws the parts that make it", async () => {
    const has = async (
      props: Record<string, unknown>,
      want: readonly string[],
      not: readonly string[] = [],
    ): Promise<void> => {
      const f = await drawn(props);
      assert.deepEqual(errors(f), [], JSON.stringify(props));
      const k = keys(f);
      for (const key of want) {
        assert.ok(k.has(key), `${JSON.stringify(props)} ${key}`);
      }
      for (const key of not) {
        assert.ok(!k.has(key), `${JSON.stringify(props)} no ${key}`);
      }
    };
    await has(
      { asset: "garden_tulip", roots: true },
      [
        "stem",
        "leaves",
        "flower",
        "outerTepal",
        "innerTepal",
        "bulb",
        "tunic",
        "soil",
      ],
      ["trunk", "crown"],
    );
    await has(
      { asset: "common_sunflower" },
      [
        "stem",
        "petiole",
        "blade",
        "head",
        "rays",
        "disc",
        "openFlorets",
        "bracts",
      ],
      ["discFlorets"],
    );
    await has({ asset: "garden_pea", roots: true }, [
      "rachis",
      "leaflets",
      "tendrils",
      "stipules",
      "cane",
      "standard",
      "keel",
      "nodules",
    ]);
    await has({ asset: "garden_pea", grow: 6 }, ["pod"]);
    await has(
      { asset: "english_oak" },
      ["trunk", "limbs", "crown"],
      ["stem", "soil"],
    );
    await has({ asset: "english_oak", roots: true }, ["roots", "soil"]);
    // A sunflower's florets are drawn on its head up close.
    await has({ asset: "common_sunflower", organ: "flower" }, [
      "florets",
      "discFlorets",
      "openFlorets",
    ]);
    await has({ asset: "english_oak", organ: "flower" }, [
      "catkins",
      "femaleFlower",
    ]);
    await has({ asset: "english_oak", organ: "fruit" }, [
      "acorns",
      "nut",
      "cup",
    ]);
    await has({ asset: "garden_pea", organ: "fruit" }, [
      "pod",
      "openPod",
      "seeds",
    ]);
    // A grass: two ranks of sheathing leaves, its tassel and its ear.
    await has(
      { asset: "maize", roots: true },
      [
        "stem",
        "leaves",
        "sheaths",
        "tassel",
        "ear",
        "silks",
        "braceRoots",
        "soil",
      ],
      ["petiole", "trunk"],
    );
    await has({ asset: "maize", organ: "leaf" }, [
      "sheath",
      "ligule",
      "auricles",
      "blade",
      "veins",
      "midrib",
    ]);
    await has({ asset: "maize", organ: "flower" }, [
      "glumes",
      "anthers",
      "filaments",
      "husk",
      "silks",
    ]);
    await has({ asset: "maize", organ: "fruit" }, [
      "kernels",
      "husks",
      "silks",
    ]);
    await has({ asset: "maize", organ: "seed" }, [
      "pericarp",
      "embryo",
      "tipCap",
    ]);
    await has(
      { asset: "maize", organ: "seed", grow: 3 },
      ["radicle", "coleoptile", "firstLeaves"],
      ["cotyledons"],
    );
    // A fern: its fronds from the rhizome, unrolling from fiddleheads.
    await has(
      { asset: "male_fern" },
      ["frond0", "pinnae", "stipe", "rachis", "rhizome"],
      ["crozier", "flower"],
    );
    await has({ asset: "male_fern", grow: 4.2 }, ["crozier"]);
    await has({ asset: "male_fern", organ: "leaf" }, [
      "pinnae",
      "stipe",
      "rachis",
      "scales",
    ]);
    await has({ asset: "male_fern", organ: "spores" }, [
      "segments",
      "costa",
      "indusium",
      "sporangia",
    ]);
    await has({ asset: "male_fern", organ: "spores", grow: 0 }, ["spore"]);
    await has({ asset: "male_fern", organ: "spores", grow: 3 }, [
      "prothallus",
      "rhizoids",
      "youngFern",
    ]);
    // A moss: its carpet of shoots, its sporophytes hooded, then bare.
    await has({ asset: "common_haircap_moss" }, [
      "shoots",
      "splashCups",
      "setae",
      "capsules",
      "calyptra",
    ]);
    await has(
      { asset: "common_haircap_moss", grow: 6 },
      ["capsules", "operculum"],
      ["calyptra"],
    );
    await has({ asset: "common_haircap_moss", organ: "leaf" }, [
      "sheath",
      "blade",
      "lamellae",
      "midrib",
    ]);
    await has({ asset: "common_haircap_moss", organ: "spores" }, [
      "calyptra",
      "capsule",
      "operculum",
      "peristome",
      "epiphragm",
      "setae",
    ]);
    await has({ asset: "common_haircap_moss", organ: "spores", grow: 2 }, [
      "protonema",
      "youngShoots",
    ]);
    // A cactus: its ribbed column and arms; its leaves its spines.
    await has({ asset: "saguaro" }, ["trunk", "arms"], ["leaves", "petiole"]);
    await has({ asset: "saguaro", organ: "leaf" }, [
      "rib",
      "crest",
      "areoles",
      "spines",
      "centralSpines",
    ]);
    await has({ asset: "saguaro", organ: "flower" }, [
      "floralTube",
      "outerTepal",
      "innerTepal",
      "stamens",
      "stigma",
    ]);
    await has({ asset: "saguaro", organ: "fruit" }, [
      "fruit",
      "rind",
      "pulp",
      "seeds",
    ]);
    await has({ asset: "saguaro", organ: "seed", grow: 3 }, [
      "cotyledons",
      "hypocotyl",
      "spines",
    ]);
    // A conifer: its needles in fascicles, its cones in flower, a cone
    // over its two seasons, a winged seed, and a whorl of seed leaves.
    await has(
      { asset: "scots_pine" },
      ["trunk", "upperBark", "limbs", "crown"],
      ["flowers"],
    );
    await has({ asset: "scots_pine", organ: "leaf" }, [
      "fascicles",
      "needles",
      "sheath",
    ]);
    await has({ asset: "scots_pine", organ: "flower" }, [
      "pollenCones",
      "seedCones",
      "scales",
    ]);
    await has(
      { asset: "scots_pine", organ: "fruit", grow: 0 },
      ["seedCone"],
      ["seeds"],
    );
    await has({ asset: "scots_pine", organ: "fruit" }, [
      "seedCone",
      "scales",
      "umbo",
      "seeds",
      "wing",
    ]);
    await has({ asset: "scots_pine", organ: "seed" }, ["seed", "wing"]);
    await has(
      { asset: "scots_pine", organ: "seed", grow: 3 },
      ["cotyledon0", "cotyledon5", "firstLeaves"],
      ["cotyledona", "veins"],
    );
    // A snap trap: set, its prey on it, shut, sealed, open again.
    await has({ asset: "venus_flytrap", organ: "leaf" }, [
      "petiole",
      "trap",
      "lobe",
      "otherLobe",
      "trapFace",
      "triggerHairs",
      "cilia",
      "glands",
    ]);
    await has({ asset: "venus_flytrap", organ: "leaf", catch: 1 }, ["prey"]);
    await has(
      { asset: "venus_flytrap", organ: "leaf", catch: 4 },
      [],
      ["prey"],
    );
    await has({ asset: "venus_flytrap", organ: "leaf", catch: 6 }, ["remains"]);
    await has({ asset: "venus_flytrap", catch: 1 }, ["trap", "prey"]);
    await has({ asset: "venus_flytrap" }, [
      "flowers",
      "pedicel",
      "petal",
      "sepal",
    ]);
    // A water lily: its pads on the water, their stalks down to the
    // rhizome in the mud; its flowers closing at night, its fruit drawn under.
    await has({ asset: "white_water_lily" }, [
      "mud",
      "water",
      "waterSurface",
      "rhizome",
      "blade",
      "petal",
      "sepal",
      "peduncle",
    ]);
    await has({ asset: "white_water_lily", grow: 6 }, ["fruit", "coil"]);
    await has({ asset: "white_water_lily", organ: "leaf" }, [
      "blade",
      "underside",
      "petiole",
    ]);
    // A shrub: canes from its crown at the ground, no trunk, the rose's
    // armed with prickles; its flowers, then its hips or berries.
    await has(
      { asset: "dog_rose" },
      ["canes", "prickles", "leaves", "flowers", "ground"],
      ["trunk", "hips"],
    );
    await has({ asset: "dog_rose", grow: 6 }, ["hips"], ["flowers"]);
    await has(
      { asset: "highbush_blueberry", grow: 6 },
      ["berries"],
      ["prickles"],
    );
    // Bare in winter, its hips kept.
    await has(
      { asset: "dog_rose", grow: 6, season: "winter" },
      ["hips"],
      ["leaves"],
    );
    await has({ asset: "dog_rose", organ: "fruit" }, [
      "hip",
      "skin",
      "scar",
      "wall",
      "cavity",
      "achenes",
      "hairs",
    ]);
    await has({ asset: "dog_rose", organ: "leaf" }, ["leaflets", "leafletEnd"]);
    await has({ asset: "highbush_blueberry", organ: "flower" }, [
      "raceme",
      "corolla",
      "pedicel",
      "calyx",
    ]);
    await has({ asset: "highbush_blueberry", organ: "fruit" }, [
      "berries",
      "bloom",
      "calyx",
      "flesh",
      "seeds",
    ]);
    // A small-grain cereal: a head at the top of each culm, no tassel or
    // ear; wheat's a spike of awned spikelets, rice's a panicle in water.
    await has(
      { asset: "common_wheat", grow: 6 },
      ["spike", "rachis", "headSpikelets", "awns", "tillers"],
      ["tassel", "ear", "braceRoots", "water"],
    );
    await has(
      { asset: "rice", grow: 6 },
      ["panicle", "branches", "headSpikelets", "water", "waterSurface"],
      ["tassel", "ear", "awns"],
    );
    await has({ asset: "common_wheat", organ: "flower" }, [
      "glumes",
      "lemmas",
      "lemma",
      "awn",
      "anthers",
      "stigma",
    ]);
    // Rice's glumes are vestigial: its spikelet shows its sterile lemmas.
    await has({ asset: "rice", organ: "flower" }, [
      "sterileLemmas",
      "lemma",
      "palea",
      "anthers",
    ]);
    await has({ asset: "common_wheat", organ: "seed" }, ["crease", "brush"]);
    await has({ asset: "rice", organ: "seed" }, ["paddyHull"]);
    // A floating plant: a colony of fronds on the water, each with one
    // root hanging free, no mud, rhizome or stalks; one frond at grow 0.
    await has(
      { asset: "common_duckweed" },
      ["frond", "daughters", "roots", "rootCap", "water", "waterSurface"],
      ["mud", "rhizome", "petiole", "peduncle", "flower", "stem"],
    );
    await has({ asset: "common_duckweed", grow: 0 }, ["frond"], ["daughters"]);
    // Its rare flower only when a story opens it; a wind ripples the water.
    await has({ asset: "common_duckweed", open: 1 }, ["flower"]);
    await has({ asset: "common_duckweed", sway: 0.25, wind: 1 }, ["ripples"]);
    await has(
      { asset: "common_duckweed", organ: "leaf" },
      ["frond", "veins", "node", "pouch", "daughter", "stipe", "freeRoot"],
      ["petiole", "blade"],
    );
    // The root's sheath at its base and its cap at its tip, two parts.
    await has({ asset: "common_duckweed", organ: "root" }, [
      "rootSheath",
      "freeRoot",
      "rootCap",
    ]);
    await has(
      { asset: "common_duckweed", organ: "flower" },
      [
        "spathe",
        "stamens",
        "anthers",
        "filaments",
        "pistil",
        "ovary",
        "stigma",
      ],
      ["petal", "sepal", "tepal"],
    );
    await has({ asset: "common_duckweed", organ: "fruit" }, [
      "utricle",
      "seed",
      "ribs",
      "operculum",
    ]);
    // A rosette: stemless, its leaves at the ground, offsets round its
    // base, a scape from its middle flowering from the raceme's foot up.
    await has(
      { asset: "aloe_vera" },
      [
        "leaves",
        "offsets",
        "scape",
        "raceme",
        "flowers",
        "buds",
        "floralBracts",
      ],
      ["stem", "areoles", "spines", "rib", "capsules"],
    );
    await has(
      { asset: "aloe_vera", grow: 4 },
      ["leaves", "offsets"],
      ["scape"],
    );
    await has({ asset: "aloe_vera", grow: 6 }, ["capsules"], ["flowers"]);
    await has(
      { asset: "aloe_vera", organ: "leaf" },
      ["blade", "sheath", "spots", "bloom", "marginalTeeth"],
      ["spines", "areoles"],
    );
    // Its tube hides its stamens until it opens.
    await has(
      { asset: "aloe_vera", organ: "flower" },
      [
        "axis",
        "floralBract",
        "pedicel",
        "perianthTube",
        "tepal",
        "stamens",
        "anthers",
        "filaments",
        "style",
        "stigma",
      ],
      ["petal", "sepal"],
    );
    await has(
      { asset: "aloe_vera", organ: "flower", open: 0 },
      ["perianthTube"],
      ["stamens", "style"],
    );
    await has({ asset: "aloe_vera", organ: "fruit" }, [
      "capsule",
      "valves",
      "seeds",
    ]);
    // Its seed with neither wing nor aril.
    await has({ asset: "aloe_vera", organ: "seed" }, ["seed"], ["wing"]);
    await has({ asset: "aloe_vera", organ: "seed", grow: 3 }, [
      "seed",
      "radicle",
      "cotyledon",
      "firstLeaves",
    ]);
    // A pseudostem herb: its leaf sheaths rolled into a pseudostem over
    // a corm, a crown of torn leaves, suckers round its foot; no wood.
    await has(
      { asset: "banana", roots: true },
      [
        "pseudostem",
        "leaves",
        "petiole",
        "lamina",
        "midrib",
        "suckers",
        "follower",
        "corm",
        "roots",
        "soil",
      ],
      ["stem", "trunk", "crown", "bark", "limbs", "taproot"],
    );
    // Its planting sucker, the cigar leaf unrolling at its middle.
    await has(
      { asset: "banana", grow: 0 },
      ["pseudostem", "leaves", "cigarLeaf"],
      ["follower", "bunch"],
    );
    await has(
      { asset: "banana", grow: 3 },
      ["cigarLeaf", "follower"],
      ["bunch"],
    );
    // Its bunch: female hands nearest the plant, neutral flowers, the
    // bare rachis and the male bud at its end, bracts lifting.
    await has(
      { asset: "banana" },
      [
        "bunch",
        "peduncle",
        "hand",
        "finger",
        "neutralFlowers",
        "rachis",
        "maleBud",
        "bracts",
      ],
      ["cigarLeaf"],
    );
    await has(
      { asset: "banana", grow: 4.1 },
      ["peduncle", "maleBud"],
      ["hand", "rachis"],
    );
    await has({ asset: "banana", grow: 6 }, ["bunch", "hand", "finger"]);
    await has(
      { asset: "banana", organ: "leaf" },
      ["sheath", "petiole", "midrib", "lamina", "veins", "tears"],
      ["blade", "teeth"],
    );
    await has(
      { asset: "banana", organ: "flower" },
      [
        "femaleFlower",
        "maleFlower",
        "bracts",
        "compoundTepal",
        "freeTepal",
        "stamens",
        "anthers",
        "staminodes",
        "inferiorOvary",
        "style",
        "stigma",
      ],
      ["petal", "sepal", "perianthTube"],
    );
    await has(
      { asset: "banana", organ: "fruit" },
      ["hand", "finger", "pedicel", "floralRelic"],
      ["seeds"],
    );
    // A kelp, a brown alga: a holdfast of haptera on the rock, fronds
    // rising through the water to trail along its surface, blades on
    // gas bladders; none of a plant's parts.
    const plantParts = [
      "stem",
      "leaves",
      "roots",
      "flowers",
      "fruit",
      "seeds",
      "soil",
      "trunk",
      "crown",
    ];
    await has(
      { asset: "giant_kelp" },
      [
        "rock",
        "holdfast",
        "haptera",
        "stipes",
        "blades",
        "pneumatocysts",
        "apicalBlade",
        "canopy",
        "sporophylls",
        "sori",
        "water",
        "waterSurface",
      ],
      plantParts,
    );
    // Its microscopic life, in the lens: zoospores, then gametophytes,
    // an egg on the female, and the young sporophyte.
    await has(
      { asset: "giant_kelp", grow: 0 },
      ["spores", "rock"],
      ["maleGametophyte", "blades", "canopy"],
    );
    await has(
      { asset: "giant_kelp", grow: 1 },
      ["maleGametophyte", "femaleGametophyte"],
      ["spores", "egg"],
    );
    await has({ asset: "giant_kelp", grow: 2 }, [
      "egg",
      "oogonium",
      "antherozoids",
      "femaleGametophyte",
    ]);
    await has(
      { asset: "giant_kelp", grow: 3 },
      ["youngSporophyte", "femaleGametophyte"],
      ["egg", "canopy"],
    );
    // Its fronds reach the surface at 4, before its sporophylls.
    await has(
      { asset: "giant_kelp", grow: 4 },
      ["stipes", "blades", "pneumatocysts", "apicalBlade"],
      ["sporophylls", "sori"],
    );
    await has(
      { asset: "giant_kelp", organ: "blade" },
      ["blade", "pneumatocyst", "stipe", "corrugations", "marginalTeeth"],
      ["leaf", "petiole", "veins", "midrib"],
    );
    await has(
      { asset: "giant_kelp", organ: "holdfast" },
      ["rock", "holdfast", "haptera", "primaryStipe", "dichotomies", "stipe"],
      ["roots", "soil"],
    );
    await has(
      { asset: "giant_kelp", organ: "spores" },
      ["sporophylls", "sori", "sporangia", "spores", "stipe"],
      ["indusium", "annulus", "capsule"],
    );
    await has({ asset: "giant_kelp", organ: "apex" }, [
      "apicalBlade",
      "splitting",
      "pneumatocysts",
      "blades",
      "stipe",
    ]);
    // A bull kelp: one stipe for life, hollow at its top and widening
    // into one bulb, two clusters of blades streaming from it, its sori
    // on the blades; no forks, fronds, apical blade or sporophylls.
    await has(
      { asset: "bull_kelp" },
      [
        "rock",
        "holdfast",
        "haptera",
        "stipe",
        "apophysis",
        "pneumatocyst",
        "blades",
        "sori",
        "water",
        "waterSurface",
      ],
      [
        ...plantParts,
        "stipes",
        "pneumatocysts",
        "apicalBlade",
        "canopy",
        "sporophylls",
        "dichotomies",
      ],
    );
    await has(
      { asset: "bull_kelp", grow: 4 },
      ["stipe", "pneumatocyst", "blades"],
      ["sori"],
    );
    await has(
      { asset: "bull_kelp", organ: "blade" },
      ["apophysis", "pneumatocyst", "bladeBases", "blades"],
      ["marginalTeeth", "corrugations", "leaf", "petiole"],
    );
    await has(
      { asset: "bull_kelp", organ: "holdfast" },
      ["rock", "holdfast", "haptera", "stipe"],
      ["primaryStipe", "dichotomies", "roots"],
    );
    await has(
      { asset: "bull_kelp", organ: "spores" },
      ["blade", "sori", "fallingSorus", "sporangia", "spores"],
      ["sporophylls"],
    );
    // A moth orchid: an epiphyte on a branch, its aerial roots on the
    // bark and in the air, an arching spike of orchid flowers.
    await has(
      { asset: "moth_orchid" },
      [
        "host",
        "aerialRoots",
        "rootTips",
        "stem",
        "leaves",
        "flowerSpike",
        "flowers",
      ],
      ["soil", "ground", "roots", "capsules"],
    );
    await has(
      { asset: "moth_orchid", grow: 4 },
      ["host", "aerialRoots", "leaves"],
      ["flowerSpike", "flowers"],
    );
    await has(
      { asset: "moth_orchid", grow: 6 },
      ["flowerSpike", "capsules"],
      ["flowers", "buds"],
    );
    await has(
      { asset: "moth_orchid", organ: "flower" },
      [
        "pedicelOvary",
        "dorsalSepal",
        "lateralSepals",
        "petals",
        "lip",
        "sideLobes",
        "midlobe",
        "callus",
        "cirri",
        "column",
        "antherCap",
        "pollinia",
        "pollinariumStipe",
        "viscidium",
        "rostellum",
        "stigma",
      ],
      ["outerTepal", "anther", "ovary"],
    );
    await has(
      { asset: "moth_orchid", organ: "flower", open: 0.1 },
      ["bud", "pedicelOvary"],
      ["petals", "column"],
    );
    await has({ asset: "moth_orchid", organ: "fruit" }, [
      "capsule",
      "valves",
      "dustSeeds",
      "floralRelic",
    ]);
    await has(
      { asset: "moth_orchid", organ: "seed" },
      ["seedCoat", "embryo", "airSpace"],
      ["endosperm", "cotyledons"],
    );
    await has(
      { asset: "moth_orchid", organ: "seed", grow: 2 },
      ["protocorm", "pelotons", "hyphae", "rhizoids", "bark"],
      ["radicle", "cotyledons"],
    );
    await has({ asset: "moth_orchid", organ: "seed", grow: 3 }, [
      "protocorm",
      "firstLeaves",
      "root",
    ]);
    await has({ asset: "moth_orchid", organ: "leaf" }, [
      "blade",
      "midrib",
      "sheath",
    ]);
    // Raffles' pitcher plant: a vine climbing its support from a
    // rosette of leaves at the ground, each leaf's tendril ending in a
    // pitcher, lower ones on the ground, upper ones hanging from coils.
    await has(
      { asset: "raffles_pitcher_plant" },
      [
        "support",
        "stem",
        "leaves",
        "tendrils",
        "upperPitchers",
        "lowerPitchers",
        "peduncle",
        "flowers",
      ],
      ["soil", "roots", "capsules"],
    );
    await has(
      { asset: "raffles_pitcher_plant", grow: 4 },
      ["lowerPitchers", "leaves"],
      ["flowers", "peduncle"],
    );
    // A female plant's flowers ripen into capsules; a male's are spent.
    await has(
      { asset: "raffles_pitcher_plant", grow: 6 },
      ["capsules", "upperPitchers"],
      ["spentFlowers"],
    );
    await has(
      { asset: "raffles_pitcher_plant", grow: 5.6, sex: "male" },
      ["spentFlowers"],
      ["capsules"],
    );
    await has({ asset: "raffles_pitcher_plant", organ: "pitcher" }, [
      "pitcher",
      "lid",
      "spur",
      "peristome",
      "column",
      "wings",
      "fringe",
      "waxyZone",
      "digestiveZone",
      "fluid",
      "cutWall",
      "tendril",
      "glands",
      "lunateCells",
      "wax",
      "nectarGlands",
    ]);
    await has(
      { asset: "raffles_pitcher_plant", organ: "flower" },
      ["tepals", "nectarGlands", "ovary", "stigmas", "pedicel"],
      ["androphore", "antherHead"],
    );
    await has(
      { asset: "raffles_pitcher_plant", organ: "flower", sex: "male" },
      ["tepals", "androphore", "antherHead"],
      ["ovary", "stigmas"],
    );
    await has(
      { asset: "raffles_pitcher_plant", organ: "flower", open: 0.1 },
      ["tepals"],
      ["ovary", "stigmas"],
    );
    await has({ asset: "raffles_pitcher_plant", organ: "fruit" }, [
      "capsule",
      "valves",
      "seeds",
    ]);
    await has({ asset: "raffles_pitcher_plant", organ: "seed" }, [
      "seedBody",
      "appendages",
    ]);
    await has({ asset: "raffles_pitcher_plant", organ: "seed", grow: 3 }, [
      "cotyledons",
      "firstPitchers",
      "radicle",
    ]);
    await has({ asset: "raffles_pitcher_plant", organ: "leaf" }, [
      "blade",
      "petiole",
      "tendril",
      "coil",
      "pitcher",
      "lid",
    ]);
  });

  void test("a rosette's leaf cut keeps CAM's hours and gives its water up in a drought", async () => {
    const at = async (props: Record<string, unknown>) => {
      const f = await drawn({
        asset: "aloe_vera",
        organ: "leaf",
        section: true,
        ...props,
      });
      assert.deepEqual(errors(f), [], JSON.stringify(props));
      return f;
    };
    const fill = (f: Frame, key: string): string =>
      JSON.stringify(f.marks.find((m) => m.key.endsWith(`/${key}`))!.fill);
    const shape = (f: Frame, key: string): string =>
      JSON.stringify(
        f.marks.filter((m) => m.key.includes(`/${key}`)).map((m) => m.path),
      );
    // Its vacuoles fill with acid by night and spend it by day: least
    // at dusk, most at dawn.
    const dusk = await at({ days: 0.25 });
    const dawn = await at({ days: 0.75 });
    assert.notEqual(fill(dusk, "vacuoles"), fill(dawn, "vacuoles"));
    // Its stomata stand open by night and shut at midday.
    const noon = await at({});
    const night = await at({ days: 0.5 });
    assert.notEqual(shape(noon, "guardCells"), shape(night, "guardCells"));
    // A drought thins it, its water store shrinking.
    const dry = await at({ wilt: 1 });
    assert.notEqual(shape(noon, "hydrenchyma"), shape(dry, "hydrenchyma"));
    // The same hours on a day the next week.
    assert.deepEqual(
      fill(await at({ days: 7.75 }), "vacuoles"),
      fill(dawn, "vacuoles"),
    );
  });

  void test("the sections are cut through the tissues their species measured", async () => {
    const cut = async (
      asset: string,
      organ: string,
      want: readonly string[],
      not: readonly string[] = [],
    ): Promise<void> => {
      const f = await drawn({ asset, organ, section: true });
      assert.deepEqual(errors(f), [], `${asset} ${organ}`);
      const k = keys(f);
      for (const key of want) {
        assert.ok(k.has(key), `${asset} ${organ} ${key}`);
      }
      for (const key of not) {
        assert.ok(!k.has(key), `${asset} ${organ} no ${key}`);
      }
    };
    const leaf = [
      "cuticle",
      "upperEpidermis",
      "palisade",
      "spongy",
      "airSpaces",
      "chloroplasts",
      "lowerEpidermis",
      "stomata",
      "guardCells",
      "vein",
      "bundleSheath",
      "xylem",
      "phloem",
    ];
    await cut("common_sunflower", "leaf", [...leaf, "hairs"]);
    await cut("english_oak", "leaf", leaf, ["hairs"]);
    await cut("garden_pea", "leaf", leaf);
    const stem = [
      "epidermis",
      "collenchyma",
      "cortex",
      "bundles",
      "xylem",
      "phloem",
      "cambium",
      "fibers",
      "pith",
    ];
    await cut("common_sunflower", "stem", [...stem, "hairs"], ["hollow"]);
    await cut("garden_pea", "stem", [...stem, "hollow"]);
    await cut("english_oak", "stem", [
      "bark",
      "cambium",
      "sapwood",
      "heartwood",
      "rings",
      "rays",
      "pores",
      "pith",
    ]);
    await cut("garden_tulip", "flower", [
      "tepal",
      "receptacle",
      "ovary",
      "locule",
      "ovules",
      "stigma",
      "filament",
      "anther",
    ]);
    await cut("common_sunflower", "flower", [
      "receptacle",
      "bracts",
      "ovaries",
      "discFlorets",
      "anthers",
      "chaff",
      "ray",
    ]);
    await cut("garden_pea", "flower", [
      "standard",
      "wings",
      "keel",
      "calyx",
      "staminalTube",
      "freeStamen",
      "anthers",
      "ovary",
      "ovules",
      "style",
      "stigma",
    ]);
    await cut(
      "garden_pea",
      "seed",
      ["seedCoat", "cotyledons", "embryoAxis", "plumule", "hilum"],
      ["pericarp", "endosperm"],
    );
    await cut("common_sunflower", "seed", [
      "pericarp",
      "seedCoat",
      "cotyledons",
      "embryoAxis",
    ]);
    await cut("english_oak", "seed", [
      "pericarp",
      "seedCoat",
      "cotyledons",
      "embryoAxis",
    ]);
    await cut(
      "garden_tulip",
      "seed",
      ["seedCoat", "endosperm", "embryo"],
      ["cotyledon"],
    );
    // A C4 grass's leaf: its veins in their wreaths, its bulliform cells.
    await cut("maize", "leaf", [
      "epidermis",
      "bulliform",
      "bundleSheath",
      "chloroplasts",
      "wreath",
      "mesophyll",
      "xylem",
      "phloem",
      "stomata",
    ]);
    // A C3 grass's leaf: no wreath, its veins in a mestome sheath inside
    // a pale outer sheath, its lobed mesophyll round air spaces.
    for (const asset of ["common_wheat", "rice"]) {
      await cut(
        asset,
        "leaf",
        [
          "epidermis",
          "bulliform",
          "bundleSheath",
          "mestome",
          "mesophyll",
          "airSpaces",
          "xylem",
          "phloem",
          "stomata",
        ],
        ["wreath"],
      );
      // A small-grain cereal's culm: hollow, its bundles in two rings.
      await cut(
        asset,
        "stem",
        ["epidermis", "rind", "bundles", "chlorenchyma", "hollow"],
        ["lacuna", "cambium"],
      );
      // Its grain: round in section, no dent of floury endosperm, and
      // no tip cap, which is a maize kernel's.
      await cut(
        asset,
        "seed",
        ["pericarp", "aleurone", "endosperm", "scutellum"],
        ["flouryEndosperm", "tipCap"],
      );
      // Named as its own anatomy names them, not as maize's.
      const names = new Map(
        (JSON.parse(text(asset)) as Asset).parts.map((p) => [p.key, p.name]),
      );
      assert.equal(names.get("pericarp"), "pericarp", asset);
      assert.equal(names.get("rind"), "sclerenchyma", asset);
      assert.ok(!names.has("tipCap"), asset);
    }
    await cut("maize", "leaf", ["wreath"], ["mestome", "airSpaces"]);
    // A grass's stem: its bundles scattered, no ring, no cambium.
    await cut(
      "maize",
      "stem",
      [
        "epidermis",
        "rind",
        "groundTissue",
        "bundles",
        "xylem",
        "lacuna",
        "phloem",
        "bundleSheath",
      ],
      ["cambium", "pith"],
    );
    // A grain: endospermic, the other side of the endosperm flag.
    await cut(
      "maize",
      "seed",
      [
        "pericarp",
        "aleurone",
        "endosperm",
        "flouryEndosperm",
        "scutellum",
        "coleoptile",
        "plumule",
        "coleorhiza",
        "radicle",
        "tipCap",
      ],
      ["cotyledons"],
    );
    await cut("maize", "root", [
      "rootCap",
      "columella",
      "quiescentCenter",
      "meristem",
      "elongationZone",
      "maturationZone",
      "rootHairs",
      "epidermis",
      "cortex",
      "endodermis",
      "stele",
    ]);
    await cut("male_fern", "spores", [
      "blade",
      "receptacle",
      "sporangia",
      "annulus",
      "stalks",
      "spores",
      "indusium",
    ]);
    await cut("common_haircap_moss", "leaf", [
      "blade",
      "lamellae",
      "terminalCells",
      "chloroplasts",
    ]);
    await cut("common_haircap_moss", "spores", [
      "capsuleWall",
      "sporeSac",
      "spores",
      "columella",
      "operculum",
      "peristome",
      "epiphragm",
    ]);
    await cut("scots_pine", "leaf", [
      "epidermis",
      "hypodermis",
      "mesophyll",
      "folds",
      "resinCanals",
      "epithelium",
      "stomata",
      "stomatalPits",
      "endodermis",
      "transfusion",
      "xylem",
      "xylem2",
      "phloem",
      "phloem2",
    ]);
    await cut("venus_flytrap", "leaf", [
      "outerEpidermis",
      "innerEpidermis",
      "mesophyll",
      "stomata",
      "glands",
      "glandCells",
      "triggerHair",
      "sensoryCells",
      "xylem",
      "phloem",
    ]);
    // A floating leaf breathes through its top: stomata above, none below.
    await cut("white_water_lily", "leaf", [
      "upperEpidermis",
      "stomata",
      "palisade",
      "spongy",
      "airSpaces",
      "sclereids",
      "lowerEpidermis",
    ]);
    // A frond: stomata above only, green cells over one layer of air
    // chambers, a strand with no xylem.
    await cut(
      "common_duckweed",
      "leaf",
      [
        "upperEpidermis",
        "stomata",
        "guardCells",
        "chlorenchyma",
        "chloroplasts",
        "airChambers",
        "raphides",
        "strand",
        "lowerEpidermis",
      ],
      ["xylem", "palisade", "spongy"],
    );
    // A rosette's leaf: a green rind round a colorless water store, one
    // ring of bundles with latex in their pericyclic cells; no cactus's
    // parts and no raphides.
    await cut(
      "aloe_vera",
      "leaf",
      [
        "cuticle",
        "epidermis",
        "stomata",
        "guardCells",
        "pore",
        "substomatal",
        "chlorenchyma",
        "rindCells",
        "chloroplasts",
        "vacuoles",
        "bundles",
        "xylem",
        "phloem",
        "pericyclic",
        "hydrenchyma",
        "storageCells",
        "marginalTeeth",
      ],
      ["parenchyma", "woodyRods", "stoma", "raphides", "palisade", "spongy"],
    );
    // A pseudostem: its sheaths rolled one inside the next, each with a
    // row of air chambers, the peduncle at the middle.
    await cut(
      "banana",
      "stem",
      [
        "sheaths",
        "airChambers",
        "diaphragms",
        "laticifers",
        "bundles",
        "epidermis",
        "peduncle",
      ],
      ["pith", "cambium", "rings", "bark"],
    );
    // A finger: its peel and pulp, three locules, its ovules aborted.
    await cut(
      "banana",
      "fruit",
      [
        "peel",
        "exocarp",
        "mesocarp",
        "pulp",
        "locules",
        "abortedOvules",
        "laticifers",
      ],
      ["seeds"],
    );
    // Its lamina: a hypodermis under each epidermis, stomata on both faces.
    await cut(
      "banana",
      "leaf",
      [
        "upperEpidermis",
        "upperHypodermis",
        "palisade",
        "spongy",
        "lowerHypodermis",
        "lowerEpidermis",
        "stomata",
        "guardCells",
        "vein",
        "xylem",
        "phloem",
      ],
      ["hairs"],
    );
    // A kelp's stipe: meristoderm, cortex, the trumpet hyphae that
    // carry its sugars where the cortex meets the medulla; no phloem,
    // xylem or bundles, which are a plant's.
    await cut(
      "giant_kelp",
      "stipe",
      ["meristoderm", "cortex", "trumpetHyphae", "medulla"],
      ["phloem", "xylem", "bundles", "epidermis", "pith"],
    );
    await cut(
      "giant_kelp",
      "blade",
      ["meristoderm", "cortex", "medulla"],
      ["phloem", "xylem", "palisade", "spongy", "stomata"],
    );
    // A bull kelp's stipe cut under its bulb: a wall round the gas-filled
    // cavity, the solid lower stipe beside it; its blade smooth, flat.
    await cut(
      "bull_kelp",
      "stipe",
      [
        "meristoderm",
        "cortex",
        "trumpetHyphae",
        "medulla",
        "lumen",
        "lowerStipe",
      ],
      ["phloem", "xylem", "pith"],
    );
    await cut("bull_kelp", "blade", ["meristoderm", "cortex", "medulla"]);
    // A moth orchid's aerial root across: velamen, exodermis, a green
    // cortex, endodermis and pericycle round xylem arches and a pith;
    // its leaf with a hypodermis under its upper face, stomata below.
    await cut(
      "moth_orchid",
      "root",
      [
        "velamen",
        "exodermis",
        "cortex",
        "chloroplasts",
        "endodermis",
        "pericycle",
        "stele",
        "xylem",
        "phloem",
        "pith",
        "velamenCells",
        "passageCells",
      ],
      ["rootCap", "meristem", "rootHairs"],
    );
    await cut(
      "moth_orchid",
      "leaf",
      ["cuticle", "upperHypodermis", "stomata"],
      ["palisade"],
    );
    // A pitcher's wall cut through its digestive zone: the fluid on
    // its inner face, the glands sunk in it under their hoods, the
    // mesophyll with its spiral cells and bundles, the outer epidermis
    // with its stomata; a gland magnified to its three layers.
    await cut(
      "raffles_pitcher_plant",
      "pitcher",
      [
        "fluid",
        "innerEpidermis",
        "cuticle",
        "glands",
        "hoods",
        "mesophyll",
        "spiralCells",
        "bundles",
        "outerEpidermis",
        "stomata",
        "headCells",
        "secondLayer",
        "thirdLayer",
      ],
      ["palisade", "xylem"],
    );
    await cut("white_water_lily", "petiole", [
      "epidermis",
      "airCanals",
      "smallCanals",
      "groundTissue",
      "sclereids",
      "xylem",
      "phloem",
    ]);
    await cut("saguaro", "stem", [
      "epidermis",
      "chlorenchyma",
      "parenchyma",
      "bundles",
      "woodyRods",
      "pith",
      "cuticle",
      "hypodermis",
      "stoma",
      "airChannel",
    ]);
  });

  void test("a section with nothing measured, or of an organ the plant cannot be cut through, is refused", async () => {
    for (const [props, prop, says] of [
      [
        { asset: "garden_tulip", organ: "leaf", section: true },
        "section",
        /no measured section/,
      ],
      [
        { asset: "garden_tulip", organ: "stem", section: true },
        "section",
        /no measured section/,
      ],
      [
        { asset: "english_oak", organ: "flower", section: true },
        "section",
        /catkin/,
      ],
      [{ asset: "garden_tulip", section: true }, "section", /organ/],
      [{ asset: "garden_tulip", organ: "stem" }, "organ", /section/],
      [{ asset: "garden_tulip", year: 0.5 }, "year", /tree/],
      [{ asset: "garden_tulip", trunk: { width: 30 } }, "trunk", /tree/],
      [{ asset: "garden_tulip", mood: "asleep" }, "mood", /day, night, wilted/],
      [{ asset: "garden_pea", organ: "leaf", sway: 0.3 }, "sway", /./],
      [
        { asset: "english_oak", organ: "flower", open: 0.5 },
        "open",
        /catkin does not open/,
      ],
      [{ asset: "english_oak", open: 0 }, "open", /catkin does not open/],
      [
        { asset: "garden_pea", organ: "root", section: true },
        "section",
        /no measured section/,
      ],
      // Asked for a tree's root, how it drinks may be what was meant.
      [
        { asset: "english_oak", organ: "root", section: true },
        "section",
        /root hairs and up the plant, give "water"/,
      ],
      [{ asset: "maize", organ: "root" }, "organ", /section/],
      [
        { asset: "maize", organ: "flower", section: true },
        "section",
        /spikelets/,
      ],
      [{ asset: "garden_tulip", organ: "spores" }, "organ", /makes seeds/],
      [{ asset: "male_fern", organ: "flower" }, "organ", /spores/],
      [{ asset: "common_haircap_moss", organ: "seed" }, "organ", /spores/],
      [{ asset: "male_fern", open: 0.5 }, "open", /no flowers/],
      [
        { asset: "male_fern", organ: "leaf", section: true },
        "section",
        /sorus/,
      ],
      [
        { asset: "male_fern", organ: "spores", grow: 4 },
        "grow",
        /spore growing/,
      ],
      [{ asset: "saguaro", sway: 0.25 }, "sway", /stiff/],
      [{ asset: "saguaro", light: 0.5 }, "light", /./],
      [{ asset: "saguaro", organ: "leaf", section: true }, "section", /spines/],
      [{ asset: "garden_tulip", frond: { length: 30 } }, "frond", /fern/],
      [{ asset: "garden_tulip", stem: { ribs: 12 } }, "stem", /cactus/],
      [{ asset: "garden_tulip", root: { brace: 2 } }, "root", /grass/],
      [{ asset: "garden_tulip", flower: { tracks: true } }, "flower", /head/],
      [{ asset: "maize", flower: { type: "cup" } }, "flower", /spikelets/],
      [
        { asset: "common_sunflower", light: 0.5, organ: "leaf" },
        "light",
        /organ/,
      ],
      [{ asset: "garden_tulip", catch: 2 }, "catch", /trap/],
      [{ asset: "venus_flytrap", catch: 7 }, "catch", /./],
      [{ asset: "venus_flytrap", organ: "flower", catch: 2 }, "catch", /./],
      [{ asset: "english_oak", leaf: { kind: "trap" } }, "leaf", /herb/],
      [{ asset: "garden_tulip", leaf: { kind: "needle" } }, "leaf", /tree/],
      [{ asset: "garden_tulip", leaf: { triggers: 3 } }, "leaf", /trap/],
      [{ asset: "english_oak", leaf: { fascicle: 2 } }, "leaf", /needle/],
      [
        { asset: "garden_tulip", flower: { type: "cone" } },
        "flower",
        /conifer/,
      ],
      [{ asset: "english_oak", fruit: { type: "cone" } }, "fruit", /cone/],
      [
        { asset: "garden_tulip", flower: { spread: 60, type: "head" } },
        "flower",
        /cup/,
      ],
      [{ asset: "scots_pine", organ: "fruit", grow: 4 }, "grow", /two seasons/],
      [
        { asset: "scots_pine", organ: "seed", section: true },
        "section",
        /gametophyte/,
      ],
      [
        { asset: "scots_pine", organ: "flower", section: true },
        "section",
        /cone/,
      ],
      [{ asset: "scots_pine", season: "winter" }, "season", /keeps its leaves/],
      [
        { asset: "garden_tulip", organ: "petiole", section: true },
        "organ",
        /./,
      ],
      [{ asset: "white_water_lily", organ: "petiole" }, "organ", /section/],
      [{ asset: "white_water_lily", sway: 0.3 }, "sway", /./],
      [{ asset: "white_water_lily", mood: "wilted" }, "mood", /./],
      [{ asset: "white_water_lily", organ: "seed", grow: 2 }, "grow", /./],
      [
        { asset: "white_water_lily", organ: "flower", section: true },
        "section",
        /carpels/,
      ],
      // A shrub's own: prickles on its canes, its crown's shapes, its
      // urns, hips and crowned fruit; a cereal's heads, tillers and paddy.
      [{ asset: "garden_tulip", stem: { prickles: 3 } }, "stem", /shrub/],
      [{ asset: "dog_rose", crown: { shape: "oval" } }, "crown", /arching/],
      [{ asset: "english_oak", crown: { shape: "arching" } }, "crown", /oval/],
      [{ asset: "garden_tulip", flower: { type: "urn" } }, "flower", /shrub/],
      [{ asset: "garden_tulip", fruit: { type: "hip" } }, "fruit", /rose/],
      [{ asset: "garden_pea", fruit: { calyx: true } }, "fruit", /calyx/],
      [{ asset: "garden_tulip", stem: { tillers: 2 } }, "stem", /grass/],
      [{ asset: "garden_tulip", root: { water: 4 } }, "root", /grass/],
      [{ asset: "dog_rose", flower: { awn: 2 } }, "flower", /spikelets/],
      [{ asset: "maize", fruit: { type: "grain" } }, "fruit", /ear/],
      [
        { asset: "common_wheat", flower: { inflorescence: "tassel" } },
        "fruit",
        /ear/,
      ],
      [{ asset: "dog_rose", fruit: { type: "grain" } }, "fruit", /grass/],
      // A floating plant: no rooted aquatic's stem, stalks or canals, no
      // roots to uncover, no wilt and no year; and its own parts off it.
      [{ asset: "common_duckweed", stem: { nodes: 4 } }, "stem", /frond/],
      [{ asset: "common_duckweed", leaf: { wing: 0.5 } }, "leaf", /stalks/],
      [{ asset: "common_duckweed", leaf: { canals: 4 } }, "leaf", /stalks/],
      [
        { asset: "common_duckweed", organ: "petiole", section: true },
        "organ",
        /no stalks/,
      ],
      [{ asset: "common_duckweed", roots: true }, "roots", /always drawn/],
      [{ asset: "common_duckweed", wilt: 0.5 }, "wilt", /./],
      [
        { asset: "common_duckweed", year: 0.3 },
        "year",
        /fronds at the surface/,
      ],
      [{ asset: "common_duckweed", organ: "seed", grow: 1 }, "grow", /budding/],
      [{ asset: "common_duckweed", leaf: { kind: "simple" } }, "leaf", /frond/],
      [
        { asset: "common_duckweed", flower: { type: "cup" } },
        "flower",
        /spathe/,
      ],
      [
        { asset: "common_duckweed", organ: "stem", section: true },
        "section",
        /one frond/,
      ],
      [
        { asset: "common_duckweed", organ: "flower", section: true },
        "section",
        /not cut here/,
      ],
      [{ asset: "white_water_lily", leaf: { kind: "frond" } }, "leaf", /free/],
      [{ asset: "white_water_lily", leaf: { colony: 3 } }, "leaf", /colony/],
      [{ asset: "garden_tulip", root: { type: "free" } }, "root", /aquatic/],
      [
        { asset: "garden_tulip", fruit: { type: "utricle" } },
        "fruit",
        /floating/,
      ],
      [{ asset: "garden_tulip", seed: { ribs: 10 } }, "seed", /floating/],
      // A rosette: stemless, stiff and evergreen; its hours only on its
      // leaf's cut; its own measures off it.
      [{ asset: "aloe_vera", stem: { nodes: 3 } }, "stem", /stemless/],
      [{ asset: "aloe_vera", sway: 0.25 }, "sway", /stiff/],
      [{ asset: "aloe_vera", year: 0.3 }, "year", /evergreen/],
      [{ asset: "aloe_vera", season: "winter" }, "season", /evergreen/],
      [{ asset: "aloe_vera", organ: "flower", days: 0.5 }, "days", /section/],
      [{ asset: "aloe_vera", leaf: { kind: "compound" } }, "leaf", /simple/],
      [{ asset: "aloe_vera", flower: { type: "cup" } }, "flower", /tube/],
      [{ asset: "aloe_vera", fruit: { type: "berry" } }, "fruit", /capsule/],
      [
        { asset: "aloe_vera", organ: "stem", section: true },
        "section",
        /stemless/,
      ],
      [
        { asset: "aloe_vera", organ: "flower", section: true },
        "section",
        /not cut here/,
      ],
      // A pseudostem herb: evergreen, seedless here, grown from a sucker;
      // its own measures off it.
      [{ asset: "banana", year: 0.3 }, "year", /evergreen/],
      [{ asset: "banana", season: "winter" }, "season", /evergreen/],
      [{ asset: "banana", organ: "seed" }, "organ", /aborted ovules/],
      [{ asset: "banana", stem: { nodes: 3 } }, "stem", /pseudostem/],
      [{ asset: "banana", leaf: { kind: "compound" } }, "leaf", /simple/],
      [{ asset: "banana", leaf: { margin: "serrate" } }, "leaf", /entire|tear/],
      [{ asset: "banana", flower: { type: "cup" } }, "flower", /bracted/],
      [{ asset: "banana", fruit: { type: "capsule" } }, "fruit", /berry/],
      [{ asset: "banana", root: { type: "taproot" } }, "root", /fibrous/],
      [
        { asset: "banana", organ: "flower", section: true },
        "section",
        /not cut here/,
      ],
      [
        { asset: "banana", organ: "petiole", section: true },
        "organ",
        /not cut here/,
      ],
      // A kelp: a brown alga, not a plant; each plant part refused,
      // naming the kelp's own to ask for.
      [{ asset: "giant_kelp", organ: "leaf" }, "organ", /"organ": "blade"/],
      [{ asset: "giant_kelp", organ: "stem" }, "organ", /"organ": "stipe"/],
      [{ asset: "giant_kelp", organ: "root" }, "organ", /"organ": "holdfast"/],
      [{ asset: "giant_kelp", organ: "flower" }, "organ", /"organ": "spores"/],
      [{ asset: "giant_kelp", organ: "fruit" }, "organ", /"organ": "spores"/],
      [{ asset: "giant_kelp", organ: "seed" }, "organ", /zoospore/],
      [{ asset: "giant_kelp", organ: "petiole" }, "organ", /pneumatocyst/],
      [{ asset: "giant_kelp", roots: true }, "roots", /holdfast/],
      [{ asset: "giant_kelp", wilt: 0.5 }, "wilt", /does not wilt/],
      [{ asset: "giant_kelp", mood: "wilted" }, "mood", /does not wilt/],
      [{ asset: "giant_kelp", year: 0.3 }, "year", /fronds? lives?/],
      [{ asset: "giant_kelp", season: "winter" }, "season", /"grow"/],
      [{ asset: "giant_kelp", days: 0.5 }, "days", /no flowers/],
      [{ asset: "giant_kelp", mood: "night" }, "mood", /no flowers/],
      [{ asset: "giant_kelp", light: 1 }, "light", /pneumatocysts/],
      [{ asset: "giant_kelp", open: 0.5 }, "open", /sori/],
      [{ asset: "giant_kelp", leaf: { length: 30 } }, "leaf", /"thallus"/],
      [{ asset: "giant_kelp", stem: { width: 2 } }, "stem", /stipes/],
      [{ asset: "giant_kelp", root: { depth: 20 } }, "root", /holdfast/],
      [{ asset: "giant_kelp", spores: { size: 9 } }, "spores", /zoospore/],
      [{ asset: "giant_kelp", organ: "stipe" }, "organ", /"section": true/],
      [{ asset: "giant_kelp", section: true }, "section", /"stipe" or "blade"/],
      [
        { asset: "giant_kelp", organ: "spores", grow: 5 },
        "grow",
        /young sporophyte/,
      ],
      [
        { asset: "giant_kelp", thallus: { bladder: "terminal" } },
        "thallus",
        /"blades"/,
      ],
      [
        { asset: "giant_kelp", organ: "holdfast", section: true },
        "section",
        /not cut here.*"organ": "stipe"/,
      ],
      // A kelp whose one stipe ends in a bulb: no apical blade or
      // spaced blades, its sori on its blades, its stipe one for life.
      [{ asset: "bull_kelp", organ: "apex" }, "organ", /"organ": "blade"/],
      [{ asset: "bull_kelp", thallus: { apex: 30 } }, "thallus", /one bulb/],
      [
        { asset: "bull_kelp", thallus: { spacing: 20 } },
        "thallus",
        /"bladder": "each"/,
      ],
      [{ asset: "bull_kelp", organ: "flower" }, "organ", /on its blades/],
      [{ asset: "bull_kelp", open: 0.5 }, "open", /on its blades/],
      [{ asset: "bull_kelp", year: 0.3 }, "year", /one stipe/],
      [{ asset: "bull_kelp", wilt: 0.5 }, "wilt", /its bulb/],
      [{ asset: "bull_kelp", organ: "petiole" }, "organ", /bulb/],
      [{ asset: "bull_kelp", leaf: { length: 30 } }, "leaf", /clusters/],
      [
        { asset: "bull_kelp", thallus: { sorus: 0 } },
        "thallus",
        /"sporophylls" or "sorus"/,
      ],
      [
        { asset: "giant_kelp", thallus: { clusters: 2 } },
        "thallus",
        /"bladder": "terminal"/,
      ],
      [
        { asset: "giant_kelp", thallus: { apophysis: 5 } },
        "thallus",
        /"hollow"/,
      ],
      // An epiphyte grows on bark: its roots aerial, always shown.
      [{ asset: "moth_orchid", roots: true }, "roots", /always drawn/],
      [{ asset: "moth_orchid", sway: 1 }, "sway", /stiff/],
      [{ asset: "moth_orchid", year: 0.5 }, "year", /evergreen/],
      [{ asset: "moth_orchid", root: { type: "taproot" } }, "root", /"aerial"/],
      [{ asset: "moth_orchid", flower: { type: "cup" } }, "flower", /"orchid"/],
      [
        { asset: "moth_orchid", stem: { nodes: 4 } },
        "stem",
        /width, length and color/,
      ],
      [
        { asset: "moth_orchid", organ: "stem", section: true },
        "section",
        /aerial root/,
      ],
      [
        { asset: "moth_orchid", organ: "flower", section: true },
        "section",
        /inferior ovary/,
      ],
      [
        { asset: "garden_tulip", flower: { lip: 2 } },
        "flower",
        /"form": "epiphyte"/,
      ],
      [
        { asset: "garden_tulip", flower: { type: "orchid" } },
        "flower",
        /epiphyte/,
      ],
      [{ asset: "garden_tulip", root: { type: "aerial" } }, "root", /epiphyte/],
      // A vine: a pitcher plant, bound to its support, of one sex.
      [{ asset: "raffles_pitcher_plant", sway: 1 }, "sway", /support/],
      [
        { asset: "raffles_pitcher_plant", leaf: { kind: "simple" } },
        "leaf",
        /"pitcher"/,
      ],
      [
        { asset: "raffles_pitcher_plant", flower: { type: "cup" } },
        "flower",
        /"apetalous"/,
      ],
      [
        { asset: "raffles_pitcher_plant", root: { type: "taproot" } },
        "root",
        /"fibrous"/,
      ],
      [
        { asset: "raffles_pitcher_plant", stem: { hairs: true } },
        "stem",
        /width, color and nodes/,
      ],
      [
        { asset: "raffles_pitcher_plant", organ: "leaf", section: true },
        "section",
        /"organ": "pitcher"/,
      ],
      [
        { asset: "raffles_pitcher_plant", organ: "fruit", sex: "male" },
        "sex",
        /./,
      ],
      [{ asset: "garden_tulip", leaf: { kind: "pitcher" } }, "leaf", /vine/],
      [{ asset: "garden_tulip", leaf: { climbing: 20 } }, "leaf", /vine/],
      [
        { asset: "garden_tulip", flower: { type: "apetalous" } },
        "flower",
        /vine/,
      ],
      [{ asset: "garden_tulip", sex: "male" }, "sex", /vine/],
      [{ asset: "garden_tulip", organ: "pitcher" }, "organ", /vine/],
      [{ asset: "garden_tulip", stem: { length: 3 } }, "stem", /epiphyte/],
      [
        { asset: "garden_tulip", root: { anatomy: { velamen: 100 } } },
        "root",
        /aerial root/,
      ],
      // A kelp's parts, and its thallus, no plant's.
      [{ asset: "garden_tulip", organ: "blade" }, "organ", /brown alga/],
      [{ asset: "garden_tulip", organ: "holdfast" }, "organ", /"roots": true/],
      [{ asset: "english_oak", organ: "stipe" }, "organ", /"organ": "stem"/],
      [{ asset: "garden_tulip", thallus: { fronds: 3 } }, "thallus", /kelp/],
      [{ asset: "garden_tulip", stem: { corm: 30 } }, "stem", /pseudostem/],
      [{ asset: "garden_tulip", leaf: { tears: 4 } }, "leaf", /pseudostem/],
      [
        { asset: "garden_tulip", flower: { rachis: 50 } },
        "flower",
        /pseudostem/,
      ],
      [
        { asset: "garden_tulip", flower: { type: "bracted" } },
        "flower",
        /pseudostem/,
      ],
      [{ asset: "garden_tulip", fruit: { hands: 5 } }, "fruit", /pseudostem/],
      [{ asset: "garden_tulip", fruit: { seeds: 0 } }, "fruit", /pseudostem/],
      [
        { asset: "garden_tulip", leaf: { anatomy: { upperHypodermis: 2 } } },
        "leaf",
        /pseudostem/,
      ],
      [{ asset: "garden_tulip", leaf: { tooth: 0.2 } }, "leaf", /rosette/],
      [{ asset: "garden_tulip", stem: { offsets: 2 } }, "stem", /rosette/],
      [{ asset: "garden_tulip", flower: { scape: 50 } }, "flower", /rosette/],
      [
        { asset: "garden_tulip", flower: { type: "tube" } },
        "flower",
        /rosette/,
      ],
      [
        { asset: "garden_tulip", leaf: { anatomy: { acidDawn: 40 } } },
        "leaf",
        /rosette/,
      ],
    ] as const) {
      const e = errors(await drawn(props));
      assert.equal(e.length, 1, `${JSON.stringify(props)}: ${e.join("; ")}`);
      assert.match(
        e[0]!,
        new RegExp(`prop "${prop.replace(".", "\\.")}"`),
        JSON.stringify(props),
      );
      assert.match(e[0]!, says, JSON.stringify(props));
    }
  });

  void test("a refused cut names only what its species is cut through", () => {
    const plant = STANDARD_COMPONENTS.get("Plant")!;
    // Why a cut is refused, or undefined where it draws.
    const refusal = (asset: string, organ: string): string | undefined => {
      try {
        plant.render(
          plant.props.parse({ ...body(asset).build, organ, section: true }),
          undefined as never,
        );
        return undefined;
      } catch (err) {
        return (err as Error).message;
      }
    };
    const organs = [
      "leaf",
      "stem",
      "flower",
      "seed",
      "root",
      "spores",
      "pitcher",
    ];
    // A kelp's parts, which no plant has.
    const alga = ["stipe", "blade", "holdfast", "apex"];
    for (const asset of SPECIES) {
      const cut = [...organs, "petiole", "fruit", ...alga].filter(
        (o) => refusal(asset, o) === undefined,
      );
      for (const organ of [...organs, "fruit", "petiole", ...alga]) {
        const why = refusal(asset, organ);
        if (
          why === undefined ||
          !/not cut here|no measured section/.test(why)
        ) {
          continue;
        }
        const named = [...why.matchAll(/\("organ": "(\w+)"\)/g)].map(
          (m) => m[1]!,
        );
        assert.deepEqual(
          named,
          cut.filter((o) => o !== organ),
          `${asset} ${organ}: ${why}`,
        );
      }
    }
  });

  void test("a part is named only while it is drawn to read", async () => {
    const label = (props: Record<string, unknown>, part: string) =>
      evaluateScene(
        {
          ...scene(props),
          nodes: [
            { id: "n", use: "Plant", props },
            {
              id: "c",
              use: "Callouts",
              props: { labels: [{ to: `n.${part}`, text: part }] },
            },
          ],
        },
        STANDARD_COMPONENTS,
        shaper,
        { assets: PINS },
      );
    const refused = async (
      props: Record<string, unknown>,
      part: string,
      says: RegExp,
    ) => {
      await label(props, part).pending;
      const e = errors(label(props, part));
      assert.equal(e.length, 1, `${part} ${JSON.stringify(props)}`);
      assert.match(e[0]!, new RegExp(`"n\\.${part}" is not drawn now`));
      assert.match(e[0]!, says, e[0]);
    };
    const named = async (props: Record<string, unknown>, part: string) => {
      await label(props, part).pending;
      assert.deepEqual(errors(label(props, part)), [], part);
    };
    // A tree still a seed in the lens has no trunk, limbs or crown to
    // point at, though drawn so that it grows on from there; it reads
    // once the lens is gone. A pine is slower to read than an oak.
    for (const [asset, stages] of [
      ["scots_pine", [0.5, 1.5, 2.5]],
      ["english_oak", [0.5, 1.5]],
    ] as const) {
      for (const grow of stages) {
        for (const part of ["trunk", "limbs", "crown"]) {
          await refused(
            { asset, grow, roots: true },
            part,
            /too small to read.*reads from grow 3/,
          );
        }
      }
      await named({ asset, grow: 3.5 }, "crown");
    }
    // A herb's stem the same, while its seed and root show in the lens.
    await refused({ asset: "garden_pea", grow: 1 }, "stem", /from grow 3/);
    await named({ asset: "garden_pea", grow: 1 }, "radicle");
    await named({ asset: "garden_pea", grow: 1 }, "cane");
    // The seedling's roots are the lens's while the plant's are too
    // small to read, and the plant's once it is grown.
    const roots = async (grow: number) => {
      const f = await drawn({ asset: "scots_pine", grow, roots: true });
      const info = f.nodes.get("n")!;
      return info.anchors["roots"]!;
    };
    const [lens, grown] = [await roots(2.5), await roots(4)];
    assert.ok(lens[1] > grown[1], "the lens's roots, above the ground");
    // A part of another stage says when it shows.
    await refused({ asset: "garden_tulip", grow: 3 }, "flower", /from grow 4/);
    await refused({ asset: "scots_pine", grow: 4 }, "seed", /at grow 0 to 2/);
    // An anchor goes with its part, and a focus on it is refused too.
    const seed = await drawn({ asset: "scots_pine", grow: 0.5 });
    const info = seed.nodes.get("n")!;
    assert.equal(info.anchors["crown"], undefined);
    assert.match(info.absent!("crown")!, /reads from grow 3/);
    const focused = evaluateScene(
      { ...scene({ asset: "scots_pine", grow: 0.5 }), focus: ["n.crown"] },
      STANDARD_COMPONENTS,
      shaper,
      { assets: PINS },
    );
    assert.match(errors(focused).join(), /"n\.crown" is not drawn now/);
  });

  void test("is asked what it does not draw only when a name reaches for it", async () => {
    // A plant says why by drawing itself at every stage: seven drawings,
    // a quarter of a water lily's arrival (notebooks/authoring.md).
    let asked = 0;
    const plant = STANDARD_COMPONENTS.get("Plant")!;
    const counted = new Map(STANDARD_COMPONENTS);
    counted.set("Plant", {
      ...plant,
      absent: (p: never, ctx: never) => {
        asked++;
        return plant.absent!(p, ctx);
      },
    });
    const lily = { asset: "white_water_lily", grow: 3 };
    const frame = (nodes: Scene["nodes"]) =>
      evaluateScene({ ...scene(lily), nodes }, counted, shaper, {
        assets: PINS,
      });
    const alone: Scene["nodes"] = [{ id: "n", use: "Plant", props: lily }];
    await frame(alone).pending;
    assert.deepEqual(errors(frame(alone)), []);
    assert.equal(asked, 0, "no name reached into it, and it was not asked");
    const labeled: Scene["nodes"] = [
      ...alone,
      {
        id: "c",
        use: "Callouts",
        props: { labels: [{ to: "n.petal", text: "petal" }] },
      },
    ];
    assert.match(
      errors(frame(labeled)).join(),
      /"n\.petal" is not drawn now.*from grow 4/,
    );
    assert.equal(asked, 1, "asked once, by the label's name");
  });

  void test("a hook that throws saying what it does not draw is its own fault, and the name is judged without it", async () => {
    const plant = STANDARD_COMPONENTS.get("Plant")!;
    const broken = new Map(STANDARD_COMPONENTS);
    broken.set("Plant", {
      ...plant,
      absent: () => {
        throw new Error("no stages here");
      },
    });
    const lily = { asset: "white_water_lily", grow: 3 };
    const nodes = (to: string): Scene["nodes"] => [
      { id: "n", use: "Plant", props: lily },
      { id: "c", use: "Callouts", props: { labels: [{ to, text: "it" }] } },
    ];
    const frame = (to: string) =>
      evaluateScene({ ...scene(lily), nodes: nodes(to) }, broken, shaper, {
        assets: PINS,
      });
    await frame("n.petal").pending;
    const said = errors(frame("n.petal"));
    assert.ok(
      said.some((e) =>
        /Plant threw working out which of its parts it does not draw now \(its absent hook\), asked because a name reaches into "n": no stages here/.test(
          e,
        ),
      ),
      said.join("\n"),
    );
    // The label is refused as a name of no part, not with a stage.
    const label = said.find((e) => e.includes('"n.petal"'));
    assert.ok(label !== undefined && !/grow/.test(label), label);
  });

  void test("the motion counts rest on whole numbers", () => {
    const tulip = (days: number) =>
      plantState({ flower: { closes: true }, days });
    // A day: the flower that closes is open at midday and shut at midnight.
    assert.equal(tulip(3).open, 1);
    assert.ok(tulip(3.5).open < 0.01);
    // A gust: the stem is upright on whole numbers.
    assert.ok(Math.abs(plantState({ sway: 2 }).bend) < 1e-9);
    assert.ok(Math.abs(plantState({ sway: 2.25, wind: 1 }).bend - 1) < 1e-9);
    // A year from midsummer: the same tree on every whole number.
    assert.equal(plantState({ form: "tree", year: 4 }).year, 0);
    assert.equal(plantState({ form: "tree", season: "winter" }).year, 0.5);
    // The oak is bare in winter, in full leaf in summer, colored in autumn.
    assert.equal(leafYear(0).amount, 1);
    assert.equal(leafYear(0.5).amount, 0);
    assert.ok(leafYear(0.36).autumn > 0.9);
    assert.ok(leafYear(0.9).young > 0);
    // A trap: open and still at the first touch, shut at the second,
    // sealed, digesting, and open again on whole numbers.
    const trap = (c: number) => trapPose(c);
    assert.equal(trap(0).shut, 0);
    assert.equal(trap(1).shut, 0);
    assert.equal(trap(2).shut, 0);
    assert.equal(trap(3).shut, 1);
    assert.equal(trap(4).sealed, 1);
    assert.equal(trap(5).shut, 1);
    assert.equal(trap(6).shut, 0);
    assert.ok(trap(1).first > 0.99);
    assert.ok(trap(6).husk > 0.99);
  });

  void test("a herb grows from seed to fruit as its count goes from 0 to 6", async () => {
    const at = async (grow: number) =>
      keys(await drawn({ asset: "common_sunflower", grow, roots: true }));
    const seed = await at(0.5);
    assert.ok(seed.has("seedling") && !seed.has("head"));
    const leafy = await at(3.5);
    assert.ok(leafy.has("leaves") && !leafy.has("rays"));
    const flowering = await at(5);
    assert.ok(flowering.has("rays"));
    // A tulip comes up from its bulb, not from seed.
    assert.ok(
      !keys(await drawn({ asset: "garden_tulip", grow: 1, roots: true })).has(
        "seedling",
      ),
    );
    // The seed up close: the radicle out first, then the shoot.
    const close = async (grow: number) =>
      keys(await drawn({ asset: "garden_pea", organ: "seed", grow }));
    assert.ok(!(await close(0)).has("radicle"));
    assert.ok((await close(1)).has("radicle"));
    assert.ok((await close(3)).has("firstLeaves"));
    // The pea keeps its cotyledons underground; the sunflower lifts them.
    assert.ok(!(await close(3)).has("cotyledons"));
    assert.ok(
      keys(
        await drawn({ asset: "common_sunflower", organ: "seed", grow: 3 }),
      ).has("cotyledons"),
    );
  });

  void test("a young sunflower follows the sun by day and turns back by night, and stops once it flowers", async () => {
    const topAt = async (grow: number, days: number): Promise<number> => {
      const f = await drawn({ asset: "common_sunflower", grow, days });
      assert.deepEqual(errors(f), []);
      const top = f.nodes.get("n")?.anchors?.["top"];
      assert.ok(top);
      return top[0];
    };
    // East is to the right as the view has it: at dawn it leans east,
    // at dusk west, upright at midday, and east again before dawn.
    const dawn = await topAt(3.5, 0.75);
    const noon = await topAt(3.5, 1);
    const dusk = await topAt(3.5, 1.25);
    const late = await topAt(3.5, 1.7);
    assert.ok(dawn > noon + 0.02, `dawn ${dawn} noon ${noon}`);
    assert.ok(dusk < noon - 0.02, `dusk ${dusk} noon ${noon}`);
    assert.ok(late > noon, `before dawn ${late}`);
    // In flower it faces east for good, whatever the hour.
    assert.equal(await topAt(5.5, 0.75), await topAt(5.5, 0.25));
    // And it follows nothing but the sun: a plant with no head never does.
    const pea = async (days: number) =>
      (await drawn({ asset: "garden_pea", grow: 3.5, days })).nodes.get("n")
        ?.anchors?.["top"];
    assert.deepEqual(await pea(0.75), await pea(0.25));
  });

  void test("a light from one side turns the leaves and bends the top toward it", async () => {
    for (const asset of ["common_sunflower", "maize"]) {
      const topAt = async (light: number) => {
        const f = await drawn({ asset, grow: 4, light });
        const top = f.nodes.get("n")?.anchors?.["top"];
        assert.ok(top);
        return top[0];
      };
      const left = await topAt(-1);
      const above = await topAt(0);
      const right = await topAt(1);
      assert.ok(
        left < above && above < right,
        `${asset} ${left} ${above} ${right}`,
      );
    }
  });

  void test("a fern's fronds unroll from fiddleheads, as many as its stage has", async () => {
    const at = async (grow: number) =>
      keys(await drawn({ asset: "male_fern", grow }));
    const count = (k: Set<string>) =>
      [...k].filter((x) => /^frond\d+$/.test(x)).length;
    assert.equal(count(await at(1)), 0);
    const young = await at(2.5);
    assert.ok(count(young) > 0 && count(young) <= 3);
    const unrolling = await at(4.2);
    assert.ok(unrolling.has("crozier"));
    const grown = await at(5.5);
    assert.equal(count(grown), 10);
    assert.ok(!grown.has("crozier"));
  });

  void test("the box holds the plant in every pose, and its anchors lie in it", async () => {
    // Every mark's points lie in the box, a stroke's half width aside.
    const inks = (
      f: Awaited<ReturnType<typeof drawn>>,
      b: { x0: number; y0: number; x1: number; y1: number },
      what: string,
    ) => {
      const slack = 0.08;
      for (const m of f.marks) {
        const [a, c, d, e, x, y] = m.matrix;
        for (const sub of m.path) {
          for (let i = 0; i < sub.pts.length; i += 2) {
            const px = a * sub.pts[i]! + d * sub.pts[i + 1]! + x;
            const py = c * sub.pts[i]! + e * sub.pts[i + 1]! + y;
            assert.ok(
              px >= b.x0 - slack &&
                px <= b.x1 + slack &&
                py >= b.y0 - slack &&
                py <= b.y1 + slack,
              `${what}: ${m.key} at ${px.toFixed(2)}, ${py.toFixed(2)}`,
            );
          }
        }
      }
    };
    for (const asset of SPECIES) {
      for (const extra of [
        {},
        ...rootsShown(asset),
        ...organsOf(asset).map((organ) => ({ organ })),
        ...(earlyOf(asset) === null
          ? []
          : [{ organ: earlyOf(asset), grow: 3 }]),
      ] as Record<string, unknown>[]) {
        const props = { asset, ...extra };
        const f = await drawn(props);
        const n = f.nodes.get("n")!;
        const b = n.box;
        inks(f, b, JSON.stringify(props));
        for (const [k, a] of Object.entries(n.anchors ?? {})) {
          const [x, y] = a as unknown as [number, number];
          assert.ok(
            x >= b.x0 - 1e-6 &&
              x <= b.x1 + 1e-6 &&
              y >= b.y0 - 1e-6 &&
              y <= b.y1 + 1e-6,
            `${JSON.stringify(props)}.${k}`,
          );
        }
        // The box holds still while the plant sways, wilts or grows.
        for (const pose of [
          ...(still(asset) ? [] : [{ sway: 0.25 }, { sway: 0.75 }]),
          ...(wilts(asset) ? [{ mood: "wilted" }] : []),
          // A trap shutting, sealed and open again.
          ...(asset === "venus_flytrap"
            ? [{ catch: 2.6 }, { catch: 3 }, { catch: 4 }, { catch: 6 }]
            : []),
          // A runner reaching out, its new plant rooting.
          ...(asset === "garden_strawberry"
            ? [{ runner: 0 }, { runner: 1 }, { runner: 3 }, { runner: 4 }]
            : []),
          { grow: 6 },
          // A head opening rises tallest before it nods; a young one
          // following the sun, tallest at dusk.
          { grow: 4.7 },
          // A kelp, which has no days to keep, its fronds reaching the surface.
          ...(alga(asset) ? [{ grow: 4 }] : [{ grow: 4.6, days: 0.25 }]),
        ]) {
          if ("organ" in extra) {
            continue;
          }
          const g = await drawn({ ...props, ...pose });
          assert.deepEqual(
            g.nodes.get("n")!.box,
            b,
            `${JSON.stringify(props)} ${JSON.stringify(pose)}`,
          );
          inks(g, b, `${JSON.stringify(props)} ${JSON.stringify(pose)}`);
        }
      }
    }
  });

  void test("a potato's tubers swell at the tips of stolons, from its buried stem and not its roots", async () => {
    const at = async (grow: number) =>
      drawn({ asset: "potato", roots: true, grow });
    const planted = keys(await at(1));
    assert.ok(planted.has("seedTuber"));
    assert.ok(!planted.has("stolons"));
    const grown = await at(6);
    assert.deepEqual(errors(grown), []);
    for (const m of grown.marks) {
      const path = m.key.split("/");
      if (path.includes("tubers") || path.includes("stolons")) {
        assert.ok(!path.includes("roots"), m.key);
      }
    }
    const k = keys(grown);
    for (const key of ["buriedStem", "stolons", "tubers", "roots"]) {
      assert.ok(k.has(key), key);
    }
    const part = (key: string): string =>
      (JSON.parse(text("potato")) as Asset).parts.find((p) => p.key === key)!
        .name;
    assert.match(part("tubers"), /stem/);
    assert.match(part("stolons"), /stem/);
  });

  void test("a dandelion's fruits leave the head by whole numbers, and none come back", async () => {
    const held: number[] = [];
    const flying: boolean[] = [];
    for (const scatter of [0, 1, 2, 3, 4]) {
      const f = await drawn({
        asset: "common_dandelion",
        organ: "fruit",
        scatter,
      });
      assert.deepEqual(errors(f), [], `${scatter}`);
      held.push(
        f.marks
          .filter((m) => /\/clock\/.*achenes/.test(m.key))
          .reduce((n, m) => n + JSON.stringify(m).length, 0),
      );
      flying.push(keys(f).has("flying"));
    }
    for (const [i, n] of held.entries()) {
      assert.ok(i === 0 || n < held[i - 1]!, held.join(", "));
    }
    assert.equal(held[4], 0);
    assert.deepEqual(flying.slice(0, 4), [false, true, true, true]);
    // The flight stays in the box the whole plant has.
    for (const scatter of [1, 2, 3, 4]) {
      const f = await drawn({ asset: "common_dandelion", scatter });
      assert.deepEqual(errors(f), []);
      assert.deepEqual(
        f.nodes.get("n")!.box,
        (await drawn({ asset: "common_dandelion", scatter: 0 })).nodes.get("n")!
          .box,
      );
    }
  });

  void test("a dandelion's fruits on the wind are each seen apart, and clear of the head", async () => {
    for (const props of [{ organ: "fruit" }, {}]) {
      for (const scatter of [2, 3]) {
        const f = await drawn({ asset: "common_dandelion", ...props, scatter });
        const says = `${JSON.stringify(props)} ${scatter}`;
        const aloft = f.marks.filter(
          (m) => /\/clock\/flying\//.test(m.key) && m.opacity > 0.3,
        );
        // Where each one's parachute opens, and how wide it is.
        const sails = aloft
          .filter((m) => m.path.length === (props.organ === undefined ? 8 : 12))
          .map((m) => {
            const all = m.path.flatMap((sub) => [
              apply(m.matrix, sub.pts[0]!, sub.pts[1]!),
              apply(m.matrix, sub.pts.at(-2)!, sub.pts.at(-1)!),
            ]);
            const xs = all.map((q) => q[0]);
            return {
              at: all[0]!,
              left: Math.min(...xs),
              wide: Math.max(...xs) - Math.min(...xs),
            };
          });
        assert.ok(sails.length >= 5, `${says}: ${sails.length}`);
        for (const [i, p] of sails.entries()) {
          for (const q of sails.slice(i + 1)) {
            const apart = Math.hypot(p.at[0] - q.at[0], p.at[1] - q.at[1]);
            assert.ok(apart > p.wide, `${says}: ${apart} of ${p.wide}`);
          }
        }
        if (props.organ !== undefined) {
          const held = f.marks
            .filter((m) => /\/clock\/pappus/.test(m.key))
            .flatMap((m) =>
              m.path.map(
                (sub) => apply(m.matrix, sub.pts.at(-2)!, sub.pts.at(-1)!)[0],
              ),
            );
          for (const p of sails) {
            assert.ok(p.left > Math.max(...held), says);
          }
        }
      }
    }
  });

  void test("most leaves of a strawberry plant show three leaflets apart, and of its daughter", async () => {
    for (const props of [
      { grow: 4 },
      { grow: 5, runner: 3 },
      { grow: 6, runner: 4 },
    ]) {
      const f = await drawn({ asset: "garden_strawberry", ...props });
      const all = outlines(f, /leaflet\d\/lamina$/);
      for (const daughter of props.runner === undefined
        ? [false]
        : [false, true]) {
        const ours = all.filter(
          (o) => o.key.includes("daughterPlant") === daughter,
        );
        const leaves = [
          ...new Set(ours.map((o) => o.key.split("/leaflets/")[0]!)),
        ];
        assert.ok(leaves.length >= 5);
        let show = 0;
        for (const leaf of leaves) {
          const says = `${JSON.stringify(props)} ${leaf}`;
          const three = ours.filter((o) => o.key.startsWith(`${leaf}/`));
          assert.equal(three.length, 3, says);
          const areas = three.map((o) => areaOf(o.line));
          // Turned alike, and none laid over another of its own leaf.
          assert.ok(Math.min(...areas) > 0.6 * Math.max(...areas), says);
          const seen = three.map((o) => {
            const at = inside(o.line);
            const share = (over: typeof ours): number =>
              at.filter(([x, y]) => over.some((q) => within(q.line, x, y)))
                .length / at.length;
            assert.ok(share(three.filter((q) => q !== o)) < 0.04, says);
            return 1 - share(ours.slice(ours.indexOf(o) + 1));
          });
          show += Math.min(...seen) > 0.25 ? 1 : 0;
        }
        assert.ok(
          show >= leaves.length * 0.7,
          `${JSON.stringify(props)} ${daughter}: ${show} of ${leaves.length}`,
        );
      }
    }
  });

  void test("a toothed leaflet is toothed at every size, and a strawberry's teeth run round its tip", async () => {
    const edges = async (
      asset: string,
      props: Record<string, unknown> = {},
    ): Promise<[number, number][][]> =>
      outlines(await drawn({ asset, ...props }), /leaflet[^/]*\/lamina$/)
        .map((o) => o.line)
        .filter((line) => areaOf(line) > 0.002);
    // A tomato's leaflets are cut into teeth, a potato's are not.
    for (const props of [{}, { organ: "leaf" }]) {
      for (const line of await edges("tomato", props)) {
        assert.ok(fullness(line) < 0.92, `tomato ${fullness(line)}`);
      }
      for (const line of await edges("potato", props)) {
        assert.ok(fullness(line) > 0.97, `potato ${fullness(line)}`);
      }
    }
    for (const props of [{}, { grow: 5, runner: 3 }, { organ: "leaf" }]) {
      for (const line of await edges("garden_strawberry", props)) {
        assert.ok(fullness(line) < 0.92);
      }
    }
    // Up close the end leaflet stands upright: at its top, the tooth at
    // the tip between two that reach past it.
    const end = (await edges("garden_strawberry", { organ: "leaf" })).at(-1)!;
    const top = end.reduce((most, p) => Math.max(most, p[1]), -Infinity);
    const foot = end.reduce((least, p) => Math.min(least, p[1]), Infinity);
    const tips = end.filter(
      ([, y], i) =>
        y > lerp(foot, top, 0.93) &&
        y > end.at(i - 1)![1] &&
        y > end[(i + 1) % end.length]![1],
    );
    assert.ok(tips.length >= 5, `${tips.length}`);
    const middle = tips[(tips.length - 1) / 2]!;
    assert.ok(middle[1] < top);
  });

  void test("a strawberry's runner makes a plant that roots, then withers behind it", async () => {
    const at = async (runner: number): Promise<Set<string>> => {
      const f = await drawn({
        asset: "garden_strawberry",
        runner,
        roots: true,
      });
      assert.deepEqual(errors(f), [], `${runner}`);
      return keys(f);
    };
    assert.ok(!(await at(0)).has("runners"));
    const out = await at(1);
    assert.ok(out.has("runners") && !out.has("daughterPlant"));
    const leafy = await at(2);
    assert.ok(leafy.has("daughterPlant") && !leafy.has("daughterRoots"));
    assert.ok((await at(3)).has("daughterRoots"));
    assert.ok((await at(4)).has("daughterPlant"));
  });

  void test("an apple and a strawberry are followed from the flower cut open to the ripe fruit", async () => {
    const at = async (asset: string, grow: number): Promise<Set<string>> => {
      const f = await drawn({ asset, organ: "fruit", section: true, grow });
      assert.deepEqual(errors(f), [], `${asset} ${grow}`);
      return keys(f);
    };
    for (const [asset, always] of [
      ["apple", ["hypanthium", "core", "carpels"]],
      ["garden_strawberry", ["receptacle", "bundles", "pith"]],
    ] as const) {
      for (const grow of [0, 1, 2, 3]) {
        const k = await at(asset, grow);
        for (const key of always) {
          assert.ok(k.has(key), `${asset} ${grow} ${key}`);
        }
        assert.equal(k.has("petals"), grow === 0, `${asset} ${grow} petals`);
      }
    }
    assert.ok((await at("apple", 3)).has("seeds"));
    assert.ok((await at("garden_strawberry", 3)).has("achenes"));
    assert.ok(!(await at("garden_strawberry", 3)).has("seeds"));
  });

  void test("pollen is followed to an ovule by whole numbers, and the ovule on to the seed", async () => {
    const cut = { asset: "apple", organ: "fruit", section: true };
    const at = async (pollen: number, grow?: number): Promise<Frame> => {
      const f = await drawn({
        ...cut,
        pollen,
        ...(grow === undefined ? {} : { grow }),
      });
      assert.deepEqual(errors(f), [], `${pollen} ${grow}`);
      return f;
    };
    // What each step has drawn, and what it has not yet, or no more.
    for (const [pollen, grow, has, not] of [
      [0, undefined, "petals ovules egg centralCell", "pollen pollenTubes"],
      [1, undefined, "pollen egg", "pollenTubes pollenTube spermCells"],
      [2, undefined, "pollen pollenTubes egg", "pollenTube spermCells"],
      [3, undefined, "pollenTube spermCells egg", "zygote spermNuclei"],
      [4, undefined, "pollenTube spermNuclei zygote petals", "egg spermCells"],
      [4, 1, "embryo suspensor endosperm integuments", "zygote petals"],
      [4, 2, "seeds embryo endosperm seedCoat", "pollen suspensor"],
      [4, 3, "seeds embryo cotyledons seedCoat", "integuments nucellus"],
    ] as const) {
      const k = keys(await at(pollen, grow));
      for (const key of has.split(" ")) {
        assert.ok(k.has(key), `${pollen} ${grow}: no ${key}`);
      }
      for (const key of not.split(" ")) {
        assert.ok(!k.has(key), `${pollen} ${grow}: ${key}`);
      }
    }
    // A tube ends inside each ovule, and in the lens inside the sac.
    const ends = (f: Frame, key: RegExp): [number, number][] =>
      f.marks
        .filter((m) => key.test(m.key))
        .map((m) => {
          const pts = m.path[0]!.pts;
          return apply(m.matrix, pts.at(-2)!, pts.at(-1)!) as [number, number];
        });
    const three = await at(3);
    const pips = outlines(three, /\/ovules\//).filter(
      (o, i, all) => i % (all.length / 2) === 0,
    );
    assert.equal(pips.length, 2);
    const tips = ends(three, /\/pollenTubes\//);
    for (const { line } of pips) {
      assert.ok(
        tips.some(([x, y]) =>
          line.some((p) => Math.hypot(p[0] - x, p[1] - y) < 0.08),
        ),
        "a tube at each ovule",
      );
    }
    const sac = (f: Frame) => outlines(f, /\/centralCell\//)[0]!.line;
    const [end] = ends(three, /\/pollenTube(\/|$)/);
    assert.ok(within(sac(three), ...end!), "the tube is in at the sac");
    const middle = (line: [number, number][]): [number, number] => [
      line.reduce((s, p) => s + p[0], 0) / line.length,
      line.reduce((s, p) => s + p[1], 0) / line.length,
    ];
    // Let out, both sperm cells are in the sac and neither has joined.
    const free = outlines(three, /\/spermCells\//).map((o) => middle(o.line));
    assert.equal(free.length, 2);
    const egg = outlines(three, /\/egg\//)[0]!.line;
    for (const c of free) {
      assert.ok(within(sac(three), ...c) && !within(egg, ...c));
    }
    // Joined, one is in the egg and the other at the two polar nuclei.
    const four = await at(4);
    const joined = outlines(four, /\/spermNuclei\//).map((o) => middle(o.line));
    const zygote = outlines(four, /\/zygote\//)[0]!.line;
    assert.equal(joined.filter((c) => within(zygote, ...c)).length, 1);
    const other = joined.find((c) => !within(zygote, ...c))!;
    const polar = outlines(four, /\/polarNuclei\//);
    const wide = Math.sqrt(areaOf(polar[0]!.line));
    for (const { line } of polar) {
      const [x, y] = middle(line);
      assert.ok(Math.hypot(other[0] - x, other[1] - y) < 1.6 * wide);
    }
    // The box holds still from the open flower to the ripe fruit.
    const box = three.nodes.get("n")!.box;
    for (const [pollen, grow] of [
      [0, 0],
      [2.5, 0],
      [4, 0.5],
      [4, 1.5],
      [4, 3],
    ] as const) {
      const n = (await at(pollen, grow)).nodes.get("n")!;
      assert.deepEqual(n.box, box, `${pollen} ${grow}`);
      for (const [name, [x, y]] of Object.entries(n.anchors ?? {})) {
        assert.ok(
          x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1,
          name,
        );
      }
    }
    // Without it the same cut has no lens.
    assert.ok(!keys(await drawn({ ...cut, grow: 0 })).has("ovuleClose"));
  });

  void test("water is drawn up a plant by what leaves it, and stops when its stomata shut", async () => {
    const at = async (
      props: Record<string, unknown>,
      asset = "tomato",
    ): Promise<Frame> => {
      const f = await drawn({ asset, water: 0, ...props });
      assert.deepEqual(errors(f), [], JSON.stringify({ asset, ...props }));
      return f;
    };
    // Every broad-leaved plant takes it, whatever its form.
    for (const asset of [
      "apple",
      "english_oak",
      "dog_rose",
      "highbush_blueberry",
      "common_sunflower",
      "garden_pea",
      "garden_tulip",
      "potato",
      "garden_strawberry",
      "common_dandelion",
      "raffles_pitcher_plant",
    ]) {
      const k = keys(await at({}, asset));
      for (const key of "rootHairs soilWater xylem water stomata vapor carbonDioxide".split(
        " ",
      )) {
        assert.ok(k.has(key), `${asset}: no ${key}`);
      }
    }
    const firm = await at({});
    // A whole number further on is the same picture, to the last digit.
    const marks = (f: Frame) =>
      f.marks.map((m) => [m.key, m.matrix, m.path.map((s) => s.pts)]);
    const same = (a: unknown, b: unknown): boolean =>
      JSON.stringify(a) === JSON.stringify(b);
    assert.ok(same(marks(await at({ water: 3 })), marks(firm)));
    assert.ok(!same(marks(await at({ water: 0.3 })), marks(firm)));
    // Open, carbon dioxide is inside the leaf and vapor outside it. Shut,
    // neither has crossed.
    const height = (f: Frame, key: RegExp): number[] =>
      shapes(f, key).map(
        (o) => o.line.reduce((s, p) => s + p[1], 0) / o.line.length,
      );
    const pore = (f: Frame): number =>
      height(f, /\/leafClose\/.*guardCells(\/|$)/)[0]!;
    const inside = (f: Frame, key: RegExp): number =>
      height(f, key).filter((y) => y > pore(f)).length;
    const outside = (f: Frame, key: RegExp): number =>
      height(f, key).filter((y) => y < pore(f)).length;
    const [GAS, VAPOR] = [/\/carbonDioxide(\/|$)/, /\/vapor(\/|$)/];
    assert.ok(inside(firm, GAS) > 0 && outside(firm, VAPOR) > 0);
    const shut = await at({ stomata: 0 });
    assert.equal(inside(shut, GAS), 0);
    assert.equal(outside(shut, VAPOR), 0);
    assert.ok(outside(shut, GAS) > 0 && inside(shut, VAPOR) > 0);
    // Dry, the soil's water is gone, its stomata shut by themselves, its
    // cells smaller, and the column still whole.
    const dry = await at({ wilt: 1 });
    assert.ok(keys(firm).has("soilWater") && !keys(dry).has("soilWater"));
    assert.equal(inside(dry, GAS), 0);
    const area = (f: Frame, key: RegExp): number =>
      shapes(f, key).reduce((s, o) => s + areaOf(o.line), 0);
    for (const key of [/\/cellWater(\/|$)/, /\/guardCells(\/|$)/]) {
      assert.ok(area(dry, key) < 0.8 * area(firm, key), String(key));
    }
    const column = (f: Frame) =>
      marks(f).filter(([k]) => /\/stemClose\/.*water(\/|$)/.test(k as string));
    assert.ok(column(firm).length > 0 && same(column(dry), column(firm)));
    // Watered, it is as it was.
    assert.ok(same(marks(await at({ wilt: 0 })), marks(firm)));
    // Its stomata shut by night too.
    assert.equal(inside(await at({ mood: "night" }), GAS), 0);
    // The box holds still.
    const box = firm.nodes.get("n")!.box;
    for (const props of [
      { wilt: 0.5 },
      { wilt: 1 },
      { stomata: 0 },
      { water: 1.4 },
      { grow: 4 },
      { grow: 6 },
    ]) {
      const n = (await at(props)).nodes.get("n")!;
      assert.deepEqual(n.box, box, JSON.stringify(props));
      for (const [name, [x, y]] of Object.entries(n.anchors ?? {})) {
        assert.ok(
          x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1,
          name,
        );
      }
    }
    // Without it there are no lenses.
    assert.ok(!keys(await drawn({ asset: "tomato" })).has("leafClose"));
  });

  void test("a stoma opens as its guard cells fill, and is shut as they slacken", async () => {
    const at = (stomata?: number): Promise<Frame> =>
      drawn({
        asset: "tomato",
        organ: "stoma",
        ...(stomata === undefined ? {} : { stomata }),
      });
    const [open, shut] = [await at(), await at(0)];
    assert.deepEqual([...errors(open), ...errors(shut)], []);
    assert.ok(keys(open).has("pore") && !keys(shut).has("pore"));
    const water = (f: Frame): number =>
      shapes(f, /\/cellWater(\/|$)/).reduce((s, o) => s + areaOf(o.line), 0);
    assert.ok(water(open) > 1.5 * water(shut));
    // Potassium is in the guard cells when they are full, and out when not.
    const ions = (f: Frame): number => {
      const guards = shapes(f, /\/guardCells(\/|$)/).map((o) => o.line);
      return shapes(f, /\/potassium(\/|$)/).filter(({ line }) => {
        const x = line.reduce((s, p) => s + p[0], 0) / line.length;
        const y = line.reduce((s, p) => s + p[1], 0) / line.length;
        return guards.some((g) => within(g, x, y));
      }).length;
    };
    assert.equal(ions(shut), 0);
    assert.ok(ions(open) > 0);
    assert.deepEqual(open.nodes.get("n")!.box, shut.nodes.get("n")!.box);
  });

  void test("an apple tree blossoms in spring, bears by autumn and is bare of both in winter", async () => {
    const at = async (season: string): Promise<Set<string>> =>
      keys(await drawn({ asset: "apple", season }));
    const spring = await at("spring");
    assert.ok(spring.has("flowers") && !spring.has("fruit"));
    const autumn = await at("autumn");
    assert.ok(autumn.has("fruit") && autumn.has("windfalls"));
    assert.ok(!autumn.has("flowers"));
    const winter = await at("winter");
    assert.ok(!winter.has("flowers") && !winter.has("fruit"));
    // A tree too young to flower bears nothing, whatever the season.
    const young = keys(
      await drawn({ asset: "apple", grow: 4, season: "spring" }),
    );
    assert.ok(!young.has("flowers"));
  });

  void test("what only a garden plant does is refused elsewhere, by name", async () => {
    for (const [props, says] of [
      [{ asset: "garden_tulip", scatter: 1 }, /"scatter"/],
      [{ asset: "garden_tulip", runner: 1 }, /"runner"/],
      [{ asset: "tomato", organ: "tuber" }, /"tuber"/],
      [{ asset: "common_dandelion", scatter: 5 }, /outside/],
      [{ asset: "common_dandelion", scatter: 1, grow: 5 }, /"grow" 6/],
      [{ asset: "garden_strawberry", runner: 2, grow: 2 }, /"grow" 4/],
      [{ asset: "garden_tulip", pollen: 1 }, /"pollen"/],
      [{ asset: "scots_pine", water: 1 }, /with needles/],
      [{ asset: "saguaro", water: 1 }, /broad-leaved/],
      [{ asset: "tomato", water: 1, grow: 2 }, /from "grow" 4/],
      [{ asset: "tomato", water: 1, roots: false }, /"roots": false/],
      [{ asset: "tomato", water: 1, organ: "leaf" }, /the whole plant/],
      [{ asset: "apple", water: 1, season: "winter" }, /full leaf/],
      [{ asset: "tomato", stomata: 0 }, /"organ": "stoma"/],
      [{ asset: "maize", organ: "stoma" }, /dumbbells/],
      [{ asset: "tomato", organ: "stoma", section: true }, /face on/],
      [{ asset: "apple", pollen: 1 }, /"organ": "fruit" and "section": true/],
      [{ asset: "apple", organ: "fruit", section: true, pollen: 5 }, /outside/],
      [
        { asset: "apple", organ: "fruit", section: true, pollen: 1, grow: 2 },
        /bring "pollen" to 4/,
      ],
      [{ asset: "apple", organ: "seed", section: true }, /unmeasured/],
      [{ asset: "potato", organ: "tuber", section: true }, /unmeasured/],
      [
        { asset: "apple", organ: "flower", section: true },
        /"organ": "fruit" with "section": true and "grow": 0/,
      ],
    ] as const) {
      const issues = errors(await drawn(props));
      assert.equal(issues.length, 1, JSON.stringify(props));
      assert.match(issues[0]!, says, JSON.stringify(props));
    }
  });

  void test("a tree's or a shrub's wood stays drawn while its year turns", async () => {
    // Its wood, and a shrub's leaves' shapes, which the year only colors.
    for (const [asset, parts] of [
      ["english_oak", ["wood"]],
      ["dog_rose", ["shrubWood", "shrubLeaves"]],
    ] as const) {
      const s = scene(
        { asset, year: { $: "y" } },
        { y: { value: 0.3, min: 0, max: 1 } },
      );
      const f = evaluateScene(s, STANDARD_COMPONENTS, shaper, {
        assets: PINS,
        params: { y: 0.3 },
      });
      await f.pending;
      const g = evaluateScene(s, STANDARD_COMPONENTS, shaper, {
        assets: PINS,
        params: { y: 0.3 },
      });
      for (const part of parts) {
        const kept = g.renders!.get("n")!.find((c) => c.part === part);
        assert.ok(kept !== undefined, `${asset} ${part}`);
        assert.ok(!(kept.props ?? []).includes("year"), `${asset} ${part}`);
      }
    }
  });
});

void suite("a squash's flowers and the bee between them", () => {
  const SQUASH = { asset: "zucchini", organ: "flower" };
  const box = (f: Frame, part: string) => {
    const bs = f.marks
      .filter((m) => m.key.split("/").includes(part))
      .map(markBox);
    return {
      x0: Math.min(...bs.map((b) => b.x0)),
      x1: Math.max(...bs.map((b) => b.x1)),
      y0: Math.min(...bs.map((b) => b.y0)),
      y1: Math.max(...bs.map((b) => b.y1)),
    };
  };

  void test("up close, a male and a female flower, each with its own parts", async () => {
    const f = await drawn(SQUASH);
    assert.deepEqual(errors(f), []);
    const k = keys(f);
    for (const part of [
      "maleFlower",
      "femaleFlower",
      "anthers",
      "filament",
      "ovary",
      "style",
      "stigma",
      "nectar",
      "corolla",
      "calyx",
      "pedicel",
      "flight",
    ]) {
      assert.ok(k.has(part), part);
    }
    // The anthers are the male's, the ovary and stigma the female's.
    const male = box(f, "maleFlower");
    const female = box(f, "femaleFlower");
    assert.ok(
      box(f, "anthers").x1 <= male.x1 && box(f, "anthers").x0 >= male.x0,
    );
    assert.ok(
      box(f, "stigma").x0 >= female.x0 && box(f, "ovary").x0 >= female.x0,
    );
    // Her ovary is under her corolla, inferior; his stalk is the longer.
    assert.ok(box(f, "ovary").y1 <= box(f, "stigma").y0);
    assert.ok(!k.has("pollen") && !k.has("scent"));
  });

  void test("a bee rides from the male's anthers to the female's stigma, and the pollen it brings stays", async () => {
    const at = async (s: number, pollen: number) => {
      const sc: Scene = {
        name: "t",
        nodes: [
          { id: "n", use: "Plant", props: { ...SQUASH, pollen } },
          {
            id: "bee",
            use: "Insect",
            props: { asset: "western_honey_bee", mood: "flying", dusted: 1 },
            place: [{ along: "n.flight", param: "s" }, { scale: 0.1 }],
          },
        ],
        params: { s: { value: s, min: 0, max: 1 } },
        camera: {},
      };
      const bee = text("western_honey_bee");
      const o = {
        assets: {
          ...PINS,
          western_honey_bee: {
            version: versionOf(bee),
            sources: (JSON.parse(bee) as Asset).sources.map((x) => x.id),
          },
        },
      };
      await evaluateScene(sc, STANDARD_COMPONENTS, shaper, o).pending;
      return evaluateScene(sc, STANDARD_COMPONENTS, shaper, o);
    };
    const start = await at(0, 0);
    assert.deepEqual(errors(start), []);
    const near = (f: Frame, part: string) => {
      const b = box(f, part);
      const bee = f.nodes.get("bee")!.anchors["thorax"]!;
      const dx = Math.max(b.x0 - bee[0], 0, bee[0] - b.x1);
      const dy = Math.max(b.y0 - bee[1], 0, bee[1] - b.y1);
      return Math.hypot(dx, dy);
    };
    // At its start it is on the anthers, at its end on the stigma.
    assert.ok(near(start, "anthers") < 0.2);
    const end = await at(1, 1);
    assert.ok(near(end, "stigma") < 0.2);
    // Its pollen is drawn in its hair, the flower's on the stigma.
    assert.ok(keys(end).has("pollenGrains"));
    const p = box(end, "pollen");
    const st = box(end, "stigma");
    assert.ok(p.x0 >= st.x0 - 0.05 && p.x1 <= st.x1 + 0.05);
    const some = (await drawn({ ...SQUASH, pollen: 0.25 })).marks.filter((m) =>
      m.key.split("/").includes("pollen"),
    ).length;
    const all = end.marks.filter((m) =>
      m.key.split("/").includes("pollen"),
    ).length;
    assert.ok(some > 0 && some < all);
  });

  void test("scent rises from both flowers between whole counts", async () => {
    const f = await drawn({ ...SQUASH, scent: 0.5 });
    assert.deepEqual(errors(f), []);
    const scent = box(f, "scent");
    assert.ok(scent.y0 > box(f, "corolla").y1 - 0.3);
    assert.ok(!keys(await drawn({ ...SQUASH, scent: 1 })).has("scent"));
  });

  void test("refuses what a squash's flowers can't draw, and names when its parts show", async () => {
    for (const [props, prop, says] of [
      [{ ...SQUASH, pollen: 2 }, "pollen", /0 \(none on the stigma\) to 1/],
      [{ asset: "zucchini", pollen: 0.5 }, "pollen", /give "organ": "flower"/],
      [{ asset: "zucchini", scent: 0.5 }, "scent", /give "organ": "flower"/],
      [
        { asset: "tomato", organ: "flower", scent: 0.5 },
        "scent",
        /not a squash's/,
      ],
      [{ ...SQUASH, section: true }, "section", /cut away already/],
      [
        { asset: "zucchini", organ: "fruit", section: true },
        "section",
        /not cut here/,
      ],
    ] as const) {
      const e = errors(await drawn(props));
      assert.ok(e.length >= 1, JSON.stringify(props));
      assert.match(e.join(" "), new RegExp(`"${prop}"`));
      assert.match(e.join(" "), says);
    }
    const said = async (part: string) => {
      const sc: Scene = {
        name: "t",
        nodes: [
          { id: "n", use: "Plant", props: SQUASH },
          {
            id: "c",
            use: "Callouts",
            props: { labels: [{ to: `n.${part}`, text: part }] },
          },
        ],
        params: {},
        camera: {},
      };
      const o = { assets: PINS };
      await evaluateScene(sc, STANDARD_COMPONENTS, shaper, o).pending;
      return errors(evaluateScene(sc, STANDARD_COMPONENTS, shaper, o)).join(
        " ",
      );
    };
    assert.match(await said("pollen"), /give "pollen"/);
    assert.match(await said("scent"), /animate "scent"/);
  });

  void test("a zucchini is a bush: broad leaves on long stalks over a short stem, its flowers low among them", async () => {
    const f = await drawn({ asset: "zucchini", grow: 5 });
    assert.deepEqual(errors(f), []);
    const top = (part: RegExp) =>
      Math.max(
        ...f.marks
          .filter((m) => m.key.split("/").some((k) => part.test(k)))
          .map((m) => markBox(m).y1),
      );
    const leaves = top(/^leaves(Near)?$/);
    const stem = top(/^stem$/);
    const flowers = top(/^(male|female)Flower$/);
    assert.ok(stem < leaves * 0.6, `${stem} ${leaves}`);
    assert.ok(flowers < leaves * 0.75, `${flowers} ${leaves}`);
    // Palmate: a leaf about as broad as it is long, up close.
    const leaf = await drawn({ asset: "zucchini", organ: "leaf" });
    const b = box(leaf, "lamina");
    assert.ok(b.x1 - b.x0 > (b.y1 - b.y0) * 0.9, JSON.stringify(b));
  });

  void test("on the whole plant, male flowers outnumber the female, whose ovary grows into the fruit", async () => {
    const flowering = await drawn({ asset: "zucchini", grow: 5 });
    assert.deepEqual(errors(flowering), []);
    const count = (f: Frame, part: string) =>
      new Set(
        f.marks
          .filter((m) => m.key.split("/").includes(part))
          .map((m) =>
            m.key.split("/").slice(0, m.key.split("/").indexOf(part)).join("/"),
          ),
      ).size;
    assert.ok(
      count(flowering, "maleFlower") > count(flowering, "femaleFlower"),
    );
    assert.ok(count(flowering, "femaleFlower") >= 1);
    const fruiting = await drawn({ asset: "zucchini", grow: 6 });
    assert.ok(keys(fruiting).has("fruit"));
  });
});

void suite("what yellows a herb's leaves", () => {
  const HERB = { asset: "common_sunflower", grow: 4 };
  /** How yellow a leaf's blade is: its red over its green, a green leaf's under 0.7. */
  const yellowOf = (f: Frame, i: number, part = "lamina"): number => {
    const m = f.marks.find((x) => {
      const ks = x.key.split("/");
      return ks.includes(`leaf${i}`) && ks.includes(part);
    })!;
    const c = (part === "lamina" ? m.fill : m.stroke)!;
    return c[0] / c[1];
  };
  const ends = (f: Frame): [number, number] => {
    const leaves = [...keys(f)]
      .filter((k) => /^leaf\d+$/.test(k))
      .map((k) => Number(k.slice(4)));
    return [Math.min(...leaves), Math.max(...leaves)];
  };

  void test("too little nitrogen yellows the lowest, oldest leaves first, the whole leaf", async () => {
    const f = await drawn({ ...HERB, nitrogenShort: 0.6 });
    assert.deepEqual(errors(f), []);
    const [low, high] = ends(f);
    assert.ok(yellowOf(f, low) > 0.9, `${yellowOf(f, low)}`);
    assert.ok(yellowOf(f, high) < 0.7, `${yellowOf(f, high)}`);
    // Veins and all: its veins are as yellow as the blade round them.
    assert.ok(yellowOf(f, low, "veins") > 0.85);
  });

  void test("too little iron yellows the young, upper leaves first, between veins that stay green", async () => {
    const f = await drawn({ ...HERB, ironShort: 0.6 });
    assert.deepEqual(errors(f), []);
    const [low, high] = ends(f);
    assert.ok(yellowOf(f, high) > 0.9, `${yellowOf(f, high)}`);
    assert.ok(yellowOf(f, low) < 0.7, `${yellowOf(f, low)}`);
    // The youngest leaf large enough to draw its veins keeps them green
    // in a yellowed blade.
    const veined = Math.max(
      ...f.marks
        .filter((m) => m.key.split("/").includes("veins"))
        .flatMap((m) => m.key.split("/").filter((k) => /^leaf\d+$/.test(k)))
        .map((k) => Number(k.slice(4))),
    );
    assert.ok(veined > (low + high) / 2, `${veined}`);
    assert.ok(yellowOf(f, veined, "veins") < 0.7);
    assert.ok(yellowOf(f, veined) > yellowOf(f, veined, "veins") + 0.2);
  });

  void test("soil too wet stands water on it and yellows and wilts the lower leaves", async () => {
    const at = await drawn(HERB);
    const f = await drawn({ ...HERB, waterlogged: 0.8 });
    assert.deepEqual(errors(f), []);
    assert.ok(keys(f).has("standingWater") && !keys(at).has("standingWater"));
    const [low, high] = ends(f);
    assert.ok(yellowOf(f, low) > yellowOf(f, high) + 0.2);
    // Wilted, the lowest leaf hangs lower than it stood.
    const lowest = (g: Frame) =>
      Math.min(
        ...g.marks
          .filter((m) => m.key.split("/").includes(`leaf${low}`))
          .map((m) => markBox(m).y0),
      );
    assert.ok(lowest(f) < lowest(at));
  });

  void test("refuses each where a herb's leaves along its stem aren't drawn, and names the water while it stands", async () => {
    for (const [props, prop, says] of [
      [
        { asset: "tomato", nitrogenShort: 0.5 },
        "nitrogenShort",
        /leaves are compound/,
      ],
      [
        { asset: "garden_tulip", ironShort: 0.5 },
        "ironShort",
        /rise from its base/,
      ],
      [{ asset: "english_oak", waterlogged: 0.5 }, "waterlogged", /a tree/],
      [
        { ...HERB, organ: "leaf", ironShort: 0.5 },
        "ironShort",
        /"organ" draws one organ/,
      ],
      [{ ...HERB, nitrogenShort: 1.5 }, "nitrogenShort", /0 \(none\) to 1/],
    ] as const) {
      const e = errors(await drawn(props));
      assert.equal(e.length, 1, JSON.stringify(props));
      assert.match(e[0]!, new RegExp(`"${prop}"`));
      assert.match(e[0]!, says);
    }
    const said = async (props: Record<string, unknown>) => {
      const sc: Scene = {
        name: "t",
        nodes: [
          { id: "n", use: "Plant", props },
          {
            id: "c",
            use: "Callouts",
            props: { labels: [{ to: "n.standingWater", text: "water" }] },
          },
        ],
        params: {},
        camera: {},
      };
      const o = { assets: PINS };
      await evaluateScene(sc, STANDARD_COMPONENTS, shaper, o).pending;
      return errors(evaluateScene(sc, STANDARD_COMPONENTS, shaper, o)).join(
        " ",
      );
    };
    assert.match(await said(HERB), /give "waterlogged"/);
    assert.equal(await said({ ...HERB, waterlogged: 1 }), "");
  });
});
