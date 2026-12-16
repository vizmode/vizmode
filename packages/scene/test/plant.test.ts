import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { assetNames, encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { plantState } from "../src/plant.ts";
import { leafYear } from "../src/plant-tree.ts";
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
];
const FORM: Readonly<Record<string, string>> = {
  garden_tulip: "herb",
  common_sunflower: "herb",
  garden_pea: "herb",
  english_oak: "tree",
};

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

const body = (name: string): SpeciesBody =>
  (JSON.parse(text(name)) as Asset<SpeciesBody>).body;

/** What a frame's renders draw again when `prop` moves, as a mid phone's milliseconds. */
async function costOf(
  props: Record<string, unknown>,
  prop: string,
  value: number,
): Promise<number> {
  const s = scene(
    { ...props, [prop]: { $: "p" } },
    { p: { value, min: -10, max: 10 } },
  );
  const at = () =>
    evaluateScene(s, STANDARD_COMPONENTS, shaper, {
      assets: PINS,
      params: { p: value },
    });
  await at().pending;
  const f = at();
  assert.deepEqual(errors(f), [], `${JSON.stringify(props)} ${prop}`);
  const costs = f.renders!.get("n")!;
  const again = costs.filter(
    (c) => c.part === undefined || (c.props ?? []).includes(prop),
  );
  const work = again.reduce(
    (n, c) => n + c.ticks * 100 + c.cells * 180 + c.size * 80,
    0,
  );
  return (4 * work) / 1e6;
}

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
      const tree = FORM[asset] === "tree";
      const poses: Record<string, unknown>[] = [
        {},
        { roots: true },
        { grow: 0 },
        { grow: 2.5 },
        { grow: 4 },
        { grow: 6 },
        { sway: 0.25, wind: 1 },
        { days: 0.5 },
        { mood: "night" },
        { mood: "wilted" },
        { outline: "ink" },
        { organ: "leaf" },
        { organ: "flower" },
        // A catkin has nothing to open, and says so (below).
        ...(tree ? [] : [{ organ: "flower", open: 0 }]),
        { organ: "fruit" },
        { organ: "seed" },
        { organ: "seed", grow: 1.5 },
        { organ: "seed", grow: 3 },
        { organ: "seed", section: true },
        ...(tree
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
        { roots: true },
        { organ: "leaf" },
        { organ: "flower" },
        { organ: "fruit" },
        { organ: "seed" },
        { organ: "seed", grow: 3 },
        { organ: "seed", section: true },
      ]) {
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
          { sway: 0.25 },
          { sway: 0.75 },
          { mood: "wilted" },
          { grow: 6 },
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

  void test("animating a count draws again within the frame's budget", async () => {
    const BUDGET = 4;
    const cases: [string, Record<string, unknown>, string, number][] = [];
    for (const asset of SPECIES) {
      cases.push(
        [asset, {}, "sway", 0.3],
        [asset, {}, "grow", 6],
        [asset, {}, "grow", 4.5],
        [asset, {}, "days", 0.3],
      );
      cases.push([asset, { organ: "seed" }, "grow", 2]);
      if (FORM[asset] !== "tree") {
        cases.push([asset, { organ: "flower" }, "open", 0.5]);
      }
      cases.push(
        [asset, { roots: true }, "grow", 4.5],
        [asset, { roots: true }, "grow", 6],
      );
    }
    cases.push(
      ["english_oak", {}, "year", 0.3],
      ["english_oak", {}, "year", 0.9],
    );
    for (const [asset, extra, prop, value] of cases) {
      const ms = await costOf({ asset, ...extra }, prop, value);
      assert.ok(
        ms < BUDGET,
        `${asset} ${JSON.stringify(extra)} ${prop} ${value}: ${ms.toFixed(2)} ms`,
      );
    }
    // A tree's wood stays drawn while its year turns, and its leaves
    // while it sways.
    const s = scene(
      { asset: "english_oak", year: { $: "y" } },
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
    const wood = g.renders!.get("n")!.find((c) => c.part === "wood")!;
    assert.ok(!(wood.props ?? []).includes("year"));
  });
});
