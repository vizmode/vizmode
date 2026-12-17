import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { assetNames, encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import {
  CNIDARIAN_MOODS,
  PULSE,
  bellOf,
  cnidarianBuild,
  edgeOf,
  fineness,
  flinchAt,
  mealAt,
  solveMedusa,
  solvePolyp,
  squeezeAt,
} from "../src/cnidarian.ts";
import type { CnidarianBuild } from "../src/cnidarian.ts";
import {
  BACKGROUND,
  LIGHT_BACKGROUND,
  contrast,
  parseColor,
} from "../src/color.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { exactMarkBox, formatIssue, markBox } from "../src/mark.ts";
import { madeEachFrame } from "../src/made.ts";
import type { Scene } from "../src/scene.ts";
import type { SpeciesBody } from "../src/species.ts";
import { BUILD_PROPS, PLAN_PARTS, speciesProblems } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { curveLength } from "../src/strand.ts";
import { TAXA } from "../src/taxa.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const JELLYFISH = ["moon_jelly", "lions_mane_jellyfish", "pacific_sea_nettle"];
const MEDUSAE = [...JELLYFISH, "australian_box_jellyfish"];
const ANEMONES = ["giant_green_anemone", "beadlet_anemone"];
const POLYPS = [...ANEMONES, "brown_hydra"];
const SPECIES = [...MEDUSAE, ...POLYPS];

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

function draw(props: Record<string, unknown>): Frame {
  const scene: Scene = {
    name: "t",
    nodes: [{ id: "n", use: "Cnidarian", props }],
    params: {},
    camera: {},
  };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets: PINS });
}

async function drawn(props: Record<string, unknown>): Promise<Frame> {
  await draw(props).pending;
  return draw(props);
}

const errors = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "error").map(formatIssue);

const keys = (f: Frame): Set<string> =>
  new Set(f.marks.flatMap((m) => m.key.split("/")));

const marksOf = (f: Frame, part: string): Mark[] =>
  f.marks.filter((m) => m.key.split("/").includes(part));

const anchor = (f: Frame, name: string): Vec =>
  f.nodes.get("n")!.anchors[name]!;

const box = (f: Frame): readonly [number, number, number, number] => {
  const b = f.nodes.get("n")!.box;
  return [b.x0, b.y0, b.x1, b.y1];
};

const body = (name: string): SpeciesBody =>
  (JSON.parse(text(name)) as Asset<SpeciesBody>).body;

const buildOf = (
  name: string,
  more: Record<string, unknown> = {},
): CnidarianBuild => cnidarianBuild({ ...body(name).build, ...more });

const extent = (marks: readonly Mark[]): [number, number, number, number] => {
  const boxes = marks.map(exactMarkBox);
  return [
    Math.min(...boxes.map((b) => b.x0)),
    Math.min(...boxes.map((b) => b.y0)),
    Math.max(...boxes.map((b) => b.x1)),
    Math.max(...boxes.map((b) => b.y1)),
  ];
};

const near = (a: number, b: number, by: number, what: string): void => {
  assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`);
};

void suite("cnidarian", () => {
  void test("every species is an asset that keeps the contract, its body all build", () => {
    for (const name of SPECIES) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Cnidarian");
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      assert.equal(encodeAsset(s), t);
      for (const key of Object.keys(s.body.build)) {
        assert.ok(BUILD_PROPS.Cnidarian!.includes(key), `${name} ${key}`);
      }
      const [taxon] = s.terms?.ncbitaxon ?? [];
      assert.ok(TAXA[taxon!.slice("NCBITaxon:".length)] !== undefined, name);
    }
    assert.deepEqual(
      assetNames({
        add: [{ id: "j", use: "Cnidarian", props: { asset: "moon_jelly" } }],
      }),
      ["moon_jelly"],
    );
  });

  void test("each form draws its own parts, whole and cut in half", async () => {
    const has = async (
      props: Record<string, unknown>,
      want: readonly string[],
      not: readonly string[],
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
    const inside = ["stomach", "gonads", "manubrium", "mouth"];
    const bell = ["exumbrella", "subumbrella", "margin", "rhopalia"];
    for (const asset of JELLYFISH) {
      await has(
        { asset },
        [...bell, ...inside, "lappets", "arm1", "arm4", "tentacles"],
        ["velarium", "pedalia", "column", "mesoglea"],
      );
      await has(
        { asset, section: true },
        [...inside, "mesoglea", "exumbrella", "subumbrella", "arm1"],
        ["column", "lappets"],
      );
    }
    await has({ asset: "moon_jelly" }, ["canals", "ringCanal"], ["pouches"]);
    await has({ asset: "pacific_sea_nettle" }, ["pouches", "rays"], ["canals"]);
    for (const section of [false, true]) {
      await has(
        { asset: "australian_box_jellyfish", section },
        [...inside, "velarium", "pedalia", "pouches", "rhopalia"],
        ["arm1", "lappets", "canals"],
      );
    }
    for (const asset of ANEMONES) {
      await has(
        { asset },
        ["column", "pedalDisc", "oralDisc", "mouth", "tentacles"],
        ["exumbrella", "hypostome", "mesoglea"],
      );
      await has(
        { asset, section: true },
        ["ectoderm", "mesoglea", "endoderm", "pharynx", "mesenteries"],
        ["hypostome"],
      );
    }
    await has({ asset: "giant_green_anemone" }, ["tubercles"], ["beads"]);
    await has({ asset: "beadlet_anemone" }, ["beads"], ["tubercles"]);
    await has(
      { asset: "brown_hydra" },
      ["column", "stalk", "basalDisc", "hypostome", "mouth", "bud1"],
      ["oralDisc", "pharynx", "pedalDisc"],
    );
    await has(
      { asset: "brown_hydra", section: true },
      ["ectoderm", "mesoglea", "endoderm", "cavity", "mouth"],
      ["mesenteries", "pharynx"],
    );
  });

  void test("the species keep their cited proportions as drawn", () => {
    // A bell's height over its width, open and squeezed (Mayer 1910,
    // Morandini and Marques 2010, Colin and others 2013).
    for (const [name, open, shut] of [
      ["moon_jelly", 70 / 195, 0.5],
      ["pacific_sea_nettle", 0.5, 0.64],
      ["australian_box_jellyfish", 0.96, 1.28],
    ] as const) {
      const form = buildOf(name).form;
      near(fineness(solveMedusa(buildOf(name)).outer, form), open, 0.01, name);
      const peak = PULSE[form === "box" ? "box" : "jellyfish"].squeeze;
      near(
        fineness(solveMedusa(buildOf(name, { pulse: peak })).outer, form),
        shut,
        0.01,
        `${name} squeezed`,
      );
    }
    // A box jellyfish's margin narrows by about 27 percent, and its
    // walls less and less above it (Colin and others 2013, figure 3).
    const b = buildOf("australian_box_jellyfish");
    const [open, shut] = [bellOf(b, b.q.bell), bellOf(b, b.q.squeezed)];
    const narrowed = (s: number): number => {
      const i = Math.round(s * (open.length - 1));
      return 1 - shut[i]![0] / open[i]![0];
    };
    near(narrowed(1), 0.27, 0.05, "margin");
    assert.ok(narrowed(0.85) < 0.2 && narrowed(0.7) < 0.1, "the walls");
    assert.ok(Math.abs(narrowed(0.4)) < 0.05, "the crown");

    // Over the bell's width, 2 across as drawn.
    const longest = (name: string, part: "tentacles" | "arms"): number =>
      Math.max(
        ...solveMedusa(buildOf(name))[part].map((t) => curveLength(t.pts)),
      ) / 2;
    near(longest("moon_jelly", "arms"), 75 / 170, 0.01, "moon jelly's arms");
    near(longest("moon_jelly", "tentacles"), 0.12, 0.01, "its tentacles");
    near(longest("lions_mane_jellyfish", "arms"), 1, 0.01, "curtains");
    near(longest("pacific_sea_nettle", "tentacles"), 3, 0.05, "a nettle's");
    near(
      longest("australian_box_jellyfish", "tentacles"),
      150 / 160,
      0.01,
      "a box jellyfish's tentacles swimming",
    );

    // An anemone's crown, tip to tip, and its column, over its height.
    const green = buildOf("giant_green_anemone");
    const { tentacles, column, height } = solvePolyp(green);
    const tips = tentacles.map((t) =>
      Math.hypot(...(t.pts.at(-1)!.slice(0, 2) as [number, number])),
    );
    const crown = tips.toSorted((p, q) => q - p).slice(0, 12);
    near(
      (2 * crown.reduce((x, y) => x + y, 0)) / 12 / height,
      25 / 30,
      0.04,
      "crown",
    );
    const middle = column[Math.round(column.length / 2)]![0];
    near((2 * middle) / height, 17.5 / 30, 0.05, "column");
    // Widest at its base.
    assert.ok(column.every(([r]) => r <= column.at(-1)![0] + 1e-9));
    // Wider than tall, with its full 192 tentacles in six rings.
    const beadlet = solvePolyp(buildOf("beadlet_anemone"));
    assert.ok(2 * beadlet.column.at(-1)![0] > beadlet.height);
    assert.equal(beadlet.tentacles.length, 192);
    const rings = new Set(
      beadlet.tentacles.map((t) =>
        Math.hypot(t.pts[0]![0], t.pts[0]![1]).toFixed(4),
      ),
    );
    assert.equal(rings.size, 6);
    // A hydra ten times as tall as it is wide.
    const hydra = solvePolyp(buildOf("brown_hydra"));
    near(
      (2 * Math.max(...hydra.column.map(([r]) => r))) / hydra.height,
      0.1,
      0.015,
      "hydra",
    );
  });

  void test("a moon jelly's gonads are four horseshoes about a third of the way out, seen from above", async () => {
    const f = await drawn({ asset: "moon_jelly", view: "above" });
    const gonads = [1, 2, 3, 4].map((i) => marksOf(f, `gonad${i}`));
    assert.ok(gonads.every((g) => g.length === 1));
    const bell = extent(marksOf(f, "margin"));
    const [x0, y0, x1, y1] = extent(gonads.flat());
    const wide = bell[2] - bell[0];
    const share = (x1 - x0) / wide;
    // 51 mm across on a bell 170 mm wide, and a third by Mayer's text.
    assert.ok(share > 0.27 && share < 0.42, `${share}`);
    near((x0 + x1) / 2, (bell[0] + bell[2]) / 2, 0.02, "centered");
    near((y0 + y1) / 2, (bell[1] + bell[3]) / 2, 0.02, "centered");
  });

  void test("a bell's meridian keeps its length as it squeezes, and its widest part narrows", () => {
    const length = (m: readonly Vec[]): number =>
      m
        .slice(1)
        .reduce(
          (t, p, i) => t + Math.hypot(p[0] - m[i]![0], p[1] - m[i]![1]),
          0,
        );
    for (const name of MEDUSAE) {
      const b = buildOf(name);
      const open = bellOf(b, b.q.bell);
      const shut = bellOf(b, b.q.squeezed);
      near(length(shut), length(open), 1e-3, name);
      assert.ok(shut.at(-1)![0] < open.at(-1)![0], name);
    }
  });

  void test("tentacles and arms keep their length in every mood and through a pulse, and follow it later toward their tips", () => {
    const lengths = (name: string, more: Record<string, unknown>): number[] => {
      const md = solveMedusa(buildOf(name, more));
      return [...md.tentacles, ...md.arms].map((t) => curveLength(t.pts));
    };
    for (const name of MEDUSAE) {
      const rest = lengths(name, {});
      for (const more of [
        { pulse: 0.15 },
        { pulse: 0.4 },
        { mood: "swimming", pulse: 0.3 },
        { mood: "hunting" },
      ]) {
        lengths(name, more).forEach((l, i) => {
          near(l, rest[i]!, 1e-9, `${name} ${i}`);
        });
      }
    }
    // Midway through the squeeze the roots have turned and the tips have
    // not; as it coasts, the tips turn and the roots lie still.
    const way = (pulse: number, u: number): number => {
      const md = solveMedusa(buildOf("pacific_sea_nettle", { pulse }));
      const t = md.tentacles.find(
        ({ a }) => Math.abs(Math.cos(a / 57.3)) > 0.9,
      )!;
      const i = Math.round(u * (t.pts.length - 2));
      const [p, q] = [t.pts[i]!, t.pts[i + 1]!];
      return Math.atan2(
        Math.hypot(q[0], q[1]) - Math.hypot(p[0], p[1]),
        p[2] - q[2],
      );
    };
    const moved = (pulse: number, u: number): number =>
      Math.abs(way(pulse, u) - way(0, u));
    assert.ok(moved(0.15, 0.3) > 5 * moved(0.15, 1), "roots first");
    assert.ok(moved(0.65, 1) > 5 * moved(0.65, 0.05), "tips last");
  });

  void test("a polyp's tentacles keep their length through a meal, and the feeding one ends at the mouth", () => {
    for (const name of POLYPS) {
      const rest = solvePolyp(buildOf(name)).tentacles;
      const meal = solvePolyp(buildOf(name, { feed: 0.64 }));
      meal.tentacles.forEach((t, i) => {
        near(
          curveLength(t.pts),
          curveLength(rest[i]!.pts),
          1e-9,
          `${name} ${i}`,
        );
      });
      const gap = Math.min(
        ...meal.tentacles.map((t) => {
          const p = t.pts.at(-1)!;
          return Math.hypot(
            p[0] - meal.mouth[0],
            p[1] - meal.mouth[1],
            p[2] - meal.mouth[2],
          );
        }),
      );
      // Within its lips.
      assert.ok(gap < 0.1, `${name} ${gap}`);
    }
    // Food shows once caught and is gone once swallowed.
    assert.equal(mealAt(0).food, 0);
    assert.equal(mealAt(0.3).food, 1);
    assert.equal(mealAt(0.8).food, 0);
  });

  void test("it pulses, feeds and contracts by counts, at rest on whole ones", async () => {
    const same = (a: Frame, b: Frame): boolean =>
      JSON.stringify(a.marks) === JSON.stringify(b.marks);
    const cases: [string, string][] = [
      ...MEDUSAE.map((n): [string, string] => [n, "pulse"]),
      ...POLYPS.flatMap((n): [string, string][] => [
        [n, "feed"],
        [n, "contract"],
      ]),
    ];
    for (const [asset, count] of cases) {
      const rest = await drawn({ asset });
      for (const n of [1, 2, 3]) {
        assert.ok(same(draw({ asset, [count]: n }), rest), `${asset} ${count}`);
      }
      const moving = draw({ asset, [count]: 0.3 });
      assert.deepEqual(errors(moving), [], `${asset} ${count}`);
      assert.ok(!same(moving, rest), `${asset} ${count} moves`);
    }
    // It squeezes faster than it refills, then coasts; a flinch is fast
    // in and slow out.
    const { squeeze, refill } = PULSE.jellyfish;
    assert.ok(squeeze < refill && 1 - squeeze - refill >= 0.45);
    assert.equal(squeezeAt("jellyfish", squeeze), 1);
    assert.equal(squeezeAt("jellyfish", squeeze + refill + 0.01), 0);
    assert.ok(flinchAt(0.14) === 1 && flinchAt(0.6) > 0.5);
  });

  void test("a frame of a meal draws only what bends, and the guide's jelly pulses within a frame", async () => {
    // A polyp is kept apart from its meal: a frame of it solves and draws
    // again only the tentacles that bend, the mouth and the morsel. A
    // pulse moves all of a medusa, drawn to the points the eye can tell
    // apart; the guide's jelly is under the 12,500 numbers a phone's
    // frame leaves for renders (core's frame-cost.ts).
    const at = (props: Record<string, unknown>, count: string, c: number) => {
      const scene: Scene = {
        name: "t",
        nodes: [
          {
            id: "n",
            use: "Cnidarian",
            props: { ...props, [count]: { $: "c" } },
          },
        ],
        params: { c: { value: c, min: 0, max: 3 } },
        camera: {},
      };
      return evaluateScene(scene, STANDARD_COMPONENTS, shaper, {
        assets: PINS,
      });
    };
    const made = (now: Frame, before: Frame): number =>
      madeEachFrame(now.renders!.get("n")!, before.renders!.get("n"))
        .filter((c) => c.part === undefined)
        .reduce((n, c) => n + c.size + c.ticks + c.cells, 0);
    const cases: [Record<string, unknown>, string, number][] = [
      ...POLYPS.flatMap((asset) =>
        [{}, { view: "above" }, { section: true }].map(
          (more): [Record<string, unknown>, string, number] => [
            { asset, ...more },
            "feed",
            2000,
          ],
        ),
      ),
      [{}, "pulse", 12500],
    ];
    for (const [props, count, most] of cases) {
      await drawn(props);
      const a = at(props, count, 0.2);
      const b = at(props, count, 0.8);
      const name = `${JSON.stringify(props)} ${count}`;
      assert.deepEqual(errors(b), [], name);
      for (const [now, before] of [
        [b, a],
        [a, b],
      ] as const) {
        const n = made(now, before);
        assert.ok(n < most, `${name}: ${n}`);
      }
    }
    // At a meal the column is the same shape, and only the feeder bends.
    const [rest, meal] = [
      at({ asset: "brown_hydra" }, "feed", 0),
      at({ asset: "brown_hydra" }, "feed", 0.5),
    ];
    const paths = (f: Frame, part: string) =>
      f.marks.filter((m) => m.key.split("/").includes(part)).map((m) => m.path);
    assert.deepEqual(paths(meal, "column"), paths(rest, "column"));
    assert.notDeepEqual(paths(meal, "tentacles"), paths(rest, "tentacles"));
    // The part kept apart reads its props through, never a copy: a prop
    // the first frame lacked, given in a later one, draws it anew.
    const open = at({ asset: "brown_hydra" }, "feed", 0.2);
    const shut = at({ asset: "brown_hydra", withdraw: 1 }, "feed", 0.2);
    assert.notDeepEqual(paths(shut, "column"), paths(open, "column"));
  });

  void test("each mood changes how it holds itself, and a number given wins", async () => {
    const wide = (f: Frame): number => {
      const [x0, , x1] = extent(f.marks);
      return x1 - x0;
    };
    for (const asset of MEDUSAE) {
      const calm = await drawn({ asset });
      const hunting = await drawn({ asset, mood: "hunting" });
      assert.ok(wide(hunting) > 1.1 * wide(calm), asset);
      // Swimming it tips its bell the way it faces, all else behind.
      for (const [facing, way] of [
        ["right", 1],
        ["left", -1],
      ] as const) {
        const f = await drawn({ asset, mood: "swimming", facing });
        const lean = (anchor(f, "bell")[0] - anchor(f, "mouth")[0]) * way;
        assert.ok(lean > 0.1, `${asset} ${facing} ${lean}`);
      }
      const upright = await drawn({ asset, mood: "swimming", lean: 0 });
      near(anchor(upright, "bell")[0], anchor(calm, "bell")[0], 0.3, asset);
    }
    for (const asset of POLYPS) {
      const tall = (f: Frame): number => {
        const [, y0, , y1] = extent(f.marks);
        return y1 - y0;
      };
      const calm = await drawn({ asset });
      const shut = await drawn({ asset, mood: "withdrawn" });
      assert.ok(tall(shut) < 0.75 * tall(calm), asset);
      assert.ok(wide(shut) < wide(calm), asset);
      const half = tall(await drawn({ asset, withdraw: 0.5 }));
      assert.ok(half < tall(calm) && half > tall(shut), asset);
      const open = await drawn({ asset, mood: "withdrawn", withdraw: 0 });
      assert.ok(tall(open) > 0.9 * tall(calm), asset);
    }
  });

  void test("a see-through bell has an edge that shows on white and on the dark ground", async () => {
    for (const color of ["#ffffff", "#111111", "#bccddd", "#c98f45"]) {
      const edge = parseColor(edgeOf(color));
      assert.ok(contrast(edge, parseColor(LIGHT_BACKGROUND)) > 2.2, color);
      assert.ok(contrast(edge, parseColor(BACKGROUND)) > 3, color);
    }
    for (const asset of MEDUSAE) {
      const f = await drawn({ asset });
      const [margin] = marksOf(f, "margin");
      assert.ok(margin!.width > 0.01 && margin!.stroke![3] === 1, asset);
      // The gonads lie under the bell and still show through it.
      const bell = f.marks.findIndex((m) => m.key.includes("/exumbrella"));
      const gonad = f.marks.findIndex((m) => m.key.includes("/gonads/"));
      assert.ok(gonad >= 0 && gonad < bell, asset);
    }
  });

  void test("anchors lie on the parts they name, in both views and facing either way", async () => {
    const parts: Readonly<Record<string, string>> = {
      bell: "margin",
      margin: "margin",
      mouth: "mouth",
      arm: "arm1",
      pedalium: "pedalia",
      column: "column",
      foot: "column",
      bud: "bud1",
    };
    for (const asset of SPECIES) {
      for (const more of [{}, { view: "above" }, { section: true }]) {
        for (const facing of ["right", "left"]) {
          const f = await drawn({ asset, facing, ...more });
          assert.deepEqual(errors(f), [], asset);
          for (const [name, p] of Object.entries(f.nodes.get("n")!.anchors)) {
            if (["center", "top", "bottom", "left", "right"].includes(name)) {
              continue;
            }
            const part = name === "tentacle" ? "tentacles" : parts[name];
            if (part === undefined || !keys(f).has(part)) {
              continue;
            }
            const on = marksOf(f, part)
              .map(markBox)
              .some(
                (b) =>
                  p[0] > b.x0 - 0.06 &&
                  p[0] < b.x1 + 0.06 &&
                  p[1] > b.y0 - 0.06 &&
                  p[1] < b.y1 + 0.06,
              );
            assert.ok(on, `${asset} ${JSON.stringify(more)} ${facing} ${name}`);
          }
        }
      }
    }
  });

  void test("facing left mirrors it, and it never leaves its box in any mood, count or view", async () => {
    for (const asset of SPECIES) {
      const med = MEDUSAE.includes(asset);
      const moods = Object.keys(CNIDARIAN_MOODS[med ? "medusa" : "polyp"]);
      for (const view of ["side", "above"]) {
        const want = box(await drawn({ asset, view }));
        const left = box(await drawn({ asset, view, facing: "left" }));
        near(left[2] - left[0], want[2] - want[0], 1e-6, asset);
        for (const mood of moods) {
          const counts: Record<string, number>[] = med
            ? [
                {},
                { pulse: 0.13 },
                { pulse: 0.2 },
                { pulse: 0.37 },
                { pulse: 0.66 },
              ]
            : [
                {},
                { feed: 0.22 },
                { feed: 0.5 },
                { feed: 0.63 },
                { contract: 0.1 },
                { contract: 0.77 },
              ];
          for (const count of counts) {
            const f = draw({ asset, view, mood, ...count });
            const what = `${asset} ${view} ${mood} ${JSON.stringify(count)}`;
            assert.deepEqual(errors(f), [], what);
            box(f).forEach((v, i) => near(v, want[i]!, 1e-9, what));
            const [x0, y0, x1, y1] = extent(f.marks);
            const slack = 0.03;
            assert.ok(
              x0 > want[0] - slack &&
                y0 > want[1] - slack &&
                x1 < want[2] + slack &&
                y1 < want[3] + slack,
              `${what}: ${[x0, y0, x1, y1].join(" ")} in ${want.join(" ")}`,
            );
          }
        }
      }
    }
  });

  void test("what a form lacks is refused in words that name the prop", () => {
    const refused: [Record<string, unknown>, string, RegExp][] = [
      [
        { form: "anemone", pulse: 0.2 },
        "pulse",
        /"contract".*leave "pulse" out/,
      ],
      [{ form: "hydra", lean: 1 }, "lean", /fixed by its foot/],
      [{ form: "jellyfish", withdraw: 1 }, "withdraw", /has no column/],
      [{ form: "box", feed: 1.5 }, "feed", /"mood": "hunting"/],
      [{ form: "box", arms: "frilled" }, "arms", /a box jellyfish has none/],
      [{ form: "box", flat: 1 }, "flat", /keeps its walls upright/],
      [{ form: "hydra", rows: 3 }, "rows", /one ring round its mouth/],
      [{ form: "jellyfish", buds: 1 }, "buds", /give "form": "hydra"/],
      [{ form: "jellyfish", tubercles: true }, "tubercles", /sea anemone/],
      [
        { form: "anemone", clarity: 0.5 },
        "clarity",
        /give its column a "color"/,
      ],
      [
        { form: "hydra", mood: "swimming" },
        "mood",
        /does not swim; a hydra's moods are calm, hunting, withdrawn/,
      ],
      [{ mood: "withdrawn" }, "mood", /has no column to draw into/],
      [{ mood: "huntng" }, "mood", /did you mean "hunting"/],
      [{ section: true, view: "above" }, "section", /"view": "side"/],
      [{ view: "above", lean: 0.5 }, "lean", /straight down its axis/],
      [
        { form: "anemone", section: true, mood: "withdrawn" },
        "mood",
        /draws it in/,
      ],
      [
        { form: "anemone", section: true, contract: 0.2 },
        "contract",
        /draws it in/,
      ],
      [
        { form: "anemone", proportions: { arms: 1 } },
        "proportions.arms",
        /its are width, tentacles, thickness/,
      ],
      [{ coil: 3 }, "coil", /"arms": "frilled"/],
    ];
    for (const [props, prop, words] of refused) {
      const [e = ""] = errors(draw(props));
      assert.ok(e.startsWith(`node "n": prop "${prop}"`), `${prop}: ${e}`);
      assert.match(e, words);
      assert.doesNotMatch(e, /[{}]form|\{a\}|undefined/, e);
    }
    // At its resting value a prop another form owns is no request.
    assert.deepEqual(
      errors(draw({ form: "hydra", pulse: 0, rays: undefined })),
      [],
    );
  });

  void test("every part a species lists is one the plan names", () => {
    const named = new Map(PLAN_PARTS.Cnidarian!.map(([k, n]) => [k, n]));
    for (const name of SPECIES) {
      const { parts } = JSON.parse(text(name)) as Asset;
      assert.ok(parts.length >= 8, `${name} ${parts.length}`);
      assert.ok(
        parts.every((p) => named.has(p.key)),
        name,
      );
    }
  });
});
