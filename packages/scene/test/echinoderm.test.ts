import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { assetNames, encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import {
  COUNTS,
  ECHINODERM_MOODS,
  echinodermBuild,
  echinodermMeasures,
} from "../src/echinoderm.ts";
import type { EchinodermForm } from "../src/echinoderm.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { madeEachFrame } from "../src/made.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { exactMarkBox, formatIssue, markBox } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import type { SpeciesBody } from "../src/species.ts";
import { BUILD_PROPS, PLAN_PARTS, speciesProblems } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { TAXA } from "../src/taxa.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const SPECIES = [
  "common_starfish",
  "ochre_star",
  "purple_sea_urchin",
  "common_brittle_star",
];
const FORM: Readonly<Record<string, EchinodermForm>> = {
  common_starfish: "star",
  ochre_star: "star",
  purple_sea_urchin: "urchin",
  common_brittle_star: "brittle",
};
const VIEWS = ["above", "side", "below"];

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
    nodes: [{ id: "n", use: "Echinoderm", props }],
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

const box = (f: Frame): readonly [number, number, number, number] => {
  const b = f.nodes.get("n")!.box;
  return [b.x0, b.y0, b.x1, b.y1];
};

const body = (name: string): SpeciesBody =>
  (JSON.parse(text(name)) as Asset<SpeciesBody>).body;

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

void suite("echinoderm", () => {
  void test("every species is an asset that keeps the contract, its body all build", () => {
    for (const name of SPECIES) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Echinoderm");
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      assert.equal(encodeAsset(s), t);
      for (const key of Object.keys(s.body.build)) {
        assert.ok(BUILD_PROPS.Echinoderm!.includes(key), `${name} ${key}`);
      }
      const [taxon] = s.terms?.ncbitaxon ?? [];
      assert.ok(TAXA[taxon!.slice("NCBITaxon:".length)] !== undefined, name);
      assert.equal(body(name).build.form, FORM[name]);
    }
    assert.deepEqual(
      assetNames({
        add: [{ id: "s", use: "Echinoderm", props: { asset: "ochre_star" } }],
      }),
      ["ochre_star"],
    );
  });

  void test("each form draws its own parts, whole, from below and cut", async () => {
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
    await has(
      { asset: "common_starfish" },
      ["arms", "disc", "madreporite", "spines"],
      ["test", "teeth", "armSpines", "mouth", "stomach"],
    );
    await has(
      { asset: "common_starfish", view: "below" },
      [
        "tubeFeet",
        "ambulacralGroove",
        "oralSurface",
        "mouth",
        "peristome",
        "eyespots",
      ],
      ["madreporite", "stomach"],
    );
    await has(
      { asset: "ochre_star", view: "below", mood: "feeding" },
      ["stomach", "tubeFeet"],
      [],
    );
    await has(
      { asset: "common_starfish", section: "along" },
      [
        "bodyWall",
        "coelom",
        "ossicles",
        "madreporite",
        "stoneCanal",
        "ringCanal",
        "tiedemannBodies",
        "radialCanal",
        "ampullae",
        "tubeFeet",
        "cardiacStomach",
        "pyloricStomach",
        "pyloricCeca",
        "intestine",
        "rectalCeca",
        "anus",
        "gonad",
        "eyespots",
      ],
      ["arms", "lantern", "esophagus"],
    );
    await has(
      { asset: "purple_sea_urchin" },
      ["test", "ambulacra", "spines", "tubeFeet"],
      ["arms", "teeth", "apicalDisc"],
    );
    await has(
      { asset: "purple_sea_urchin", view: "above" },
      ["apicalDisc", "madreporite", "periproct"],
      ["teeth"],
    );
    await has(
      { asset: "purple_sea_urchin", view: "below" },
      ["peristome", "teeth", "gills", "buccalFeet", "mouth"],
      ["madreporite"],
    );
    await has(
      { asset: "purple_sea_urchin", section: "along" },
      [
        "test",
        "coelom",
        "madreporite",
        "stoneCanal",
        "axialGland",
        "ringCanal",
        "radialCanal",
        "ampullae",
        "tubeFeet",
        "lantern",
        "teeth",
        "esophagus",
        "stomach",
        "intestine",
        "rectum",
        "anus",
        "gonad",
        "gonopore",
        "gills",
      ],
      ["cardiacStomach", "pyloricCeca", "arms"],
    );
    await has(
      { asset: "common_brittle_star" },
      ["arms", "disc", "armSpines", "bands", "radialShields"],
      ["test", "tubeFeet", "eyespots"],
    );
    await has(
      { asset: "common_brittle_star", view: "below" },
      ["jaws", "oralShields", "bursalSlits", "tubeFeet", "mouth"],
      ["radialShields"],
    );
  });

  void test("the species keep their cited proportions as drawn", () => {
    const cited: [string, Record<string, number>, number][] = [
      // Mortensen 1927: R about 4.5 r; Burgaard and others 2023: arm
      // width W/L 0.23, thickness at the disc T/L 0.20.
      ["common_starfish", { disc: 1 / 4.5, arm: 0.23, height: 0.2 }, 0.01],
      // Fisher 1930, Monterey Bay: R 140 mm, r 40 mm, ray 40 mm broad at its base.
      ["ochre_star", { disc: 40 / 140, arm: 40 / 140 }, 0.01],
      // Grupe 2006: height over diameter 0.51-0.54, ambitus spines
      // 0.92-1.03 cm and peristome 1.90-1.92 cm on 5.6-5.7 cm tests;
      // Sease and Lane: aboral spines 0.58-0.77 cm, lateral 0.87-1.24.
      [
        "purple_sea_urchin",
        { height: 0.525, spines: 0.172, peristome: 0.338, aboral: 0.66 },
        0.02,
      ],
      // Mortensen 1927 and MarLIN: the arms about five times the disc's diameter.
      ["common_brittle_star", { arms: 5 }, 0.15],
    ];
    for (const [name, want, by] of cited) {
      const m = echinodermMeasures(echinodermBuild(body(name).build));
      for (const [k, v] of Object.entries(want)) {
        near(m[k]!, v, by, `${name} ${k}`);
      }
    }
  });

  void test("it moves by counts, at rest on whole ones", async () => {
    const same = (a: Frame, b: Frame): boolean =>
      JSON.stringify(a.marks) === JSON.stringify(b.marks);
    for (const asset of SPECIES) {
      const view = FORM[asset] === "urchin" ? "below" : "side";
      const rest = await drawn({ asset, view });
      for (const count of COUNTS[FORM[asset]!]) {
        for (const n of [1, 2, 3]) {
          assert.ok(
            same(draw({ asset, view, [count]: n }), rest),
            `${asset} ${count} ${n}`,
          );
        }
        const moving = draw({ asset, view, [count]: 0.3 });
        assert.deepEqual(errors(moving), [], asset);
        assert.ok(!same(moving, rest), `${asset} ${count} moves`);
      }
    }
  });

  void test("each mood changes how it holds itself, and a number given wins", async () => {
    for (const asset of SPECIES) {
      const form = FORM[asset]!;
      const view = form === "urchin" ? "below" : "side";
      const rest = JSON.stringify((await drawn({ asset, view })).marks);
      for (const mood of Object.keys(ECHINODERM_MOODS[form])) {
        if (mood === "calm") {
          continue;
        }
        const f = draw({ asset, view, mood });
        assert.deepEqual(errors(f), [], `${asset} ${mood}`);
        assert.notEqual(JSON.stringify(f.marks), rest, `${asset} ${mood}`);
      }
    }
    const b = echinodermBuild({ form: "star", mood: "feeding", evert: 0.25 });
    assert.equal(b.state.evert, 0.25);
    assert.equal(b.state.hump, 1);
  });

  void test("anchors lie on the parts they name, in every view and facing either way", async () => {
    const parts: Readonly<Record<string, string[]>> = {
      madreporite: ["madreporite"],
      spines: ["spines"],
      tubeFeet: ["tubeFeet"],
      mouth: ["mouth", "peristome", "teeth"],
      test: ["test"],
      teeth: ["teeth"],
      periproct: ["periproct"],
      gills: ["gills"],
      eyespot: ["eyespots", "arms"],
      armSpines: ["armSpines", "arms"],
      radialShields: ["radialShields"],
      jaws: ["jaws"],
      stomach: ["stomach"],
      ringCanal: ["ringCanal"],
      stoneCanal: ["stoneCanal"],
      ampullae: ["ampullae"],
      gonad: ["gonad"],
      lantern: ["lantern"],
    };
    const cases: Record<string, unknown>[] = [];
    for (const asset of SPECIES) {
      for (const view of VIEWS) {
        cases.push({ asset, view });
      }
      if (FORM[asset] !== "brittle") {
        cases.push({ asset, section: "along" });
      }
    }
    for (const c of cases) {
      for (const facing of ["right", "left"]) {
        const f = await drawn({ ...c, facing });
        const what = `${JSON.stringify(c)} ${facing}`;
        assert.deepEqual(errors(f), [], what);
        for (const [name, p] of Object.entries(f.nodes.get("n")!.anchors)) {
          const want = (parts[name] ?? []).filter((k) => keys(f).has(k));
          if (want.length === 0) {
            continue;
          }
          const on = want
            .flatMap((k) => marksOf(f, k))
            .map(markBox)
            .some(
              (b) =>
                p[0] > b.x0 - 0.08 &&
                p[0] < b.x1 + 0.08 &&
                p[1] > b.y0 - 0.08 &&
                p[1] < b.y1 + 0.08,
            );
          assert.ok(on, `${what} ${name}`);
        }
      }
    }
  });

  void test("facing left turns it the same size, and it never leaves its box in any mood, count, view or cut", async () => {
    for (const asset of SPECIES) {
      const form = FORM[asset]!;
      const cuts: Record<string, unknown>[] =
        form === "brittle" ? [{}] : [{}, { section: "along" }];
      for (const cut of cuts) {
        for (const view of cut.section === undefined ? VIEWS : ["side"]) {
          const base = { asset, view, ...cut };
          const want = box(await drawn(base));
          const left = box(await drawn({ ...base, facing: "left" }));
          near(left[2] - left[0], want[2] - want[0], 2e-3, asset);
          const still = cut.section !== undefined;
          const moods = still
            ? [undefined]
            : Object.keys(ECHINODERM_MOODS[form]);
          for (const mood of moods) {
            const counts = still
              ? [{}]
              : [
                  {},
                  ...COUNTS[form].flatMap((c) =>
                    [0.1, 0.45, 0.8].map((at) => ({ [c]: at })),
                  ),
                ];
            for (const c of counts) {
              const f = draw({
                ...base,
                ...(mood === undefined ? {} : { mood }),
                ...c,
              });
              const what = `${asset} ${view} ${JSON.stringify(cut)} ${mood} ${JSON.stringify(c)}`;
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
    }
  });

  void test("what a form lacks is refused in words that name the prop", () => {
    const refused: [Record<string, unknown>, string, RegExp][] = [
      [{ form: "urchin", arms: 6 }, "arms", /give "form": "star"/],
      [
        { form: "brittle", pattern: "net" },
        "pattern",
        /a brittle star has no such thing/,
      ],
      [{ form: "star", erect: 1 }, "erect", /give "form": "urchin"/],
      [{ form: "star", chew: 0.5 }, "chew", /give "form": "urchin"/],
      [{ form: "urchin", raise: 1 }, "raise", /give "form": "brittle"/],
      [{ form: "urchin", eyeColor: "red" }, "eyeColor", /eyespots/],
      [{ form: "brittle", stomachColor: "red" }, "stomachColor", /stomach/],
      [
        { form: "urchin", proportions: { disc: 0.3 } },
        "proportions.disc",
        /its proportions are height, feet, spines, peristome/,
      ],
      [
        { form: "brittle", section: "along" },
        "section",
        /a brittle star is not cut/,
      ],
      [
        { form: "star", arms: 6, section: "along" },
        "arms",
        /odd number of "arms"/,
      ],
      [
        { form: "star", section: "along", view: "above" },
        "view",
        /leave "view" out/,
      ],
      [
        { form: "urchin", section: "along", chew: 0.3 },
        "chew",
        /no mood, count or pose/,
      ],
      [
        { form: "star", section: "along", lift: 1 },
        "lift",
        /no mood, count or pose/,
      ],
      [
        { form: "brittle", mood: "alert" },
        "mood",
        /brittle star's moods are calm, feeding/,
      ],
      [{ mood: "feedng" }, "mood", /did you mean "feeding"/],
    ];
    for (const [props, prop, words] of refused) {
      const [e = ""] = errors(draw(props));
      assert.ok(e.startsWith(`node "n": prop "${prop}"`), `${prop}: ${e}`);
      assert.match(e, words);
      assert.doesNotMatch(e, /\{\w+\}|undefined|NaN/, e);
    }
    // At its resting value a prop another form owns is no request.
    assert.deepEqual(errors(draw({ form: "urchin", lift: 0, chew: 0 })), []);
  });

  void test("every part a species lists is one the plan names", () => {
    const named = new Map(PLAN_PARTS.Echinoderm!.map(([k, n]) => [k, n]));
    for (const name of SPECIES) {
      const { parts } = JSON.parse(text(name)) as Asset;
      assert.ok(parts.length >= 8, `${name} ${parts.length}`);
      for (const p of parts) {
        assert.ok(named.has(p.key), `${name} ${p.key}`);
      }
    }
  });

  void test("a frame of a crawl or a chew builds only what steps, carrying the rest", async () => {
    // A crawl carries a star, an urchin or a brittle star on whole and
    // steps its feet (an urchin's oral spines, a brittle star's rowing
    // and trailing arms); a chew moves the teeth. The animal is kept
    // apart from the counts and a frame draws what moves, under the
    // 12,500 numbers a phone's frame leaves for renders (core's
    // frame-cost.ts).
    const at = async (
      props: Record<string, unknown>,
      count: "crawl" | "chew",
      c: number,
    ): Promise<Frame> => {
      const scene: Scene = {
        name: "t",
        nodes: [
          {
            id: "n",
            use: "Echinoderm",
            props: { ...props, [count]: { $: "c" } },
          },
        ],
        params: { c: { value: c, min: 0, max: 3 } },
        camera: {},
      };
      let f = evaluateScene(scene, STANDARD_COMPONENTS, shaper, {
        assets: PINS,
      });
      while (f.pending !== undefined) {
        await f.pending;
        f = evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets: PINS });
      }
      return f;
    };
    const cases = [
      ...["side", "above", "below"].flatMap((view) => [
        [{ asset: "common_starfish", view, mood: "alert" }, "crawl"] as const,
        [{ asset: "ochre_star", view }, "crawl"] as const,
        [{ asset: "purple_sea_urchin", view }, "crawl"] as const,
        [{ asset: "purple_sea_urchin", view }, "chew"] as const,
        [{ asset: "common_brittle_star", view }, "crawl"] as const,
      ]),
    ];
    for (const [props, count] of cases) {
      const a = await at(props, count, 0.2);
      const b = await at(props, count, 0.8);
      const name = `${JSON.stringify(props)} ${count}`;
      assert.deepEqual(
        b.issues.filter((i) => i.severity === "error").map(formatIssue),
        [],
        name,
      );
      for (const [now, before] of [
        [b, a],
        [a, b],
      ] as const) {
        const own = madeEachFrame(
          now.renders!.get("n")!,
          before.renders!.get("n"),
        ).filter((c) => c.part === undefined);
        const made = own.reduce((n, c) => n + c.size + c.ticks + c.cells, 0);
        assert.ok(made < 12500, `${name}: ${made}`);
      }
    }
    // The part kept apart reads its props through, never a copy: a view
    // the first frame lacked, given in a later one, draws it anew.
    await at({ asset: "common_starfish" }, "crawl", 0.2);
    const side = await at(
      { asset: "common_starfish", view: "side" },
      "crawl",
      0.2,
    );
    assert.ok(side.marks.some((m) => m.key.split("/").includes("tubeFeet")));
    // Carried on whole: at rest and half a step on, the star's arms are
    // the same shapes, moved.
    const still = await at(
      { asset: "common_starfish", view: "side" },
      "crawl",
      0,
    );
    const on = await at(
      { asset: "common_starfish", view: "side" },
      "crawl",
      0.5,
    );
    const arms = (f: Frame) =>
      f.marks.filter((m) => m.key.split("/").at(-1) === "arms");
    assert.deepEqual(
      arms(on).map((m) => m.path),
      arms(still).map((m) => m.path),
    );
    assert.notDeepEqual(
      arms(on).map((m) => m.matrix),
      arms(still).map((m) => m.matrix),
    );
    // A brittle star's leading arm and its disc are carried on whole;
    // the arms beside it row.
    const brittle = async (c: number) =>
      at({ asset: "common_brittle_star" }, "crawl", c);
    const [rest, rowing] = [await brittle(0), await brittle(0.3)];
    const of = (f: Frame, arm: string) =>
      f.marks.filter((m) => m.key.split("/").includes(arm));
    for (const [arm, same] of [
      ["arm0", true],
      ["discParts", true],
      ["arm1", false],
    ] as const) {
      const paths = (f: Frame) => of(f, arm).map((m) => m.path);
      assert.ok(of(rest, arm).length > 0, arm);
      if (same) {
        assert.deepEqual(paths(rowing), paths(rest), arm);
        assert.notDeepEqual(
          of(rowing, arm).map((m) => m.matrix),
          of(rest, arm).map((m) => m.matrix),
          arm,
        );
      } else {
        assert.notDeepEqual(paths(rowing), paths(rest), arm);
      }
    }
  });
});
