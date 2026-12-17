import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { assetNames, encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import {
  COUNTS,
  GASTROPOD_MOODS,
  LENGTH,
  STRIDE,
  gastropodBuild,
  retreatAt,
  solveBody,
} from "../src/gastropod.ts";
import type { GastropodForm } from "../src/gastropod.ts";
import { madeEachFrame } from "../src/made.ts";
import { keepRenders } from "../src/memo.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { exactMarkBox, formatIssue, markBox } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import { coilOf } from "../src/shell.ts";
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

const SPECIES = ["garden_snail", "common_whelk", "leopard_slug", "sea_lemon"];
const FORM: Readonly<Record<string, GastropodForm>> = {
  garden_snail: "snail",
  common_whelk: "seasnail",
  leopard_slug: "slug",
  sea_lemon: "nudibranch",
};
const SHELLED = ["garden_snail", "common_whelk"];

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
    nodes: [{ id: "n", use: "Gastropod", props }],
    params: {},
    camera: {},
  };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets: PINS });
}

async function drawn(props: Record<string, unknown>): Promise<Frame> {
  await draw(props).pending;
  return draw(props);
}

/** The pose props, and the value of each that is at rest in a mood. */
const POSES = ["extend", "tentacles", "raise"] as const;

/** Each pose prop a species takes, at two points a frame apart. */
const posesOf = (asset: string): [string, number, number][] => [
  ...POSES.map((p): [string, number, number] => [p, 0.25, 0.5]),
  ...COUNTS[FORM[asset]!].map((c): [string, number, number] => [c, 0.25, 0.6]),
];

/** Node "n" with `pose` driven by the param `e`, from 0 to 2. */
function posed(
  props: Record<string, unknown>,
  pose: string,
): (e: number) => Frame {
  const scene: Scene = {
    name: "t",
    nodes: [
      { id: "n", use: "Gastropod", props: { ...props, [pose]: { $: "e" } } },
    ],
    params: { e: { value: 0, min: 0, max: 2 } },
    camera: {},
  };
  return (e) =>
    evaluateScene(scene, STANDARD_COMPONENTS, shaper, {
      assets: PINS,
      params: { e },
    });
}

/**
 * The numbers node "n" builds in frame `now`, as the check weighs them:
 * what neither a part kept apart nor `before` holds.
 */
const builtEachFrame = (now: Frame, before: Frame): number =>
  madeEachFrame(now.renders!.get("n")!, before.renders!.get("n"))
    .filter((c) => c.part === undefined)
    .reduce((n, c) => n + c.size + c.ticks + c.cells, 0);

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

const views = (asset: string): string[] =>
  SHELLED.includes(asset) ? ["side", "above", "aperture"] : ["side", "above"];

void suite("gastropod", () => {
  void test("every species is an asset that keeps the contract, its body all build", () => {
    for (const name of SPECIES) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Gastropod");
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      assert.equal(encodeAsset(s), t);
      for (const key of Object.keys(s.body.build)) {
        assert.ok(BUILD_PROPS.Gastropod!.includes(key), `${name} ${key}`);
      }
      const [taxon] = s.terms?.ncbitaxon ?? [];
      assert.ok(TAXA[taxon!.slice("NCBITaxon:".length)] !== undefined, name);
    }
    assert.deepEqual(
      assetNames({
        add: [{ id: "s", use: "Gastropod", props: { asset: "garden_snail" } }],
      }),
      ["garden_snail"],
    );
  });

  void test("each form draws its own parts, whole and cut", async () => {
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
    const shell = ["spire", "bodyWhorl", "suture", "lip"];
    await has(
      { asset: "garden_snail" },
      [
        ...shell,
        "bands",
        "foot",
        "head",
        "tentacles",
        "lowerTentacles",
        "eyes",
        "mantle",
        "pneumostome",
        "pedalWaves",
      ],
      ["operculum", "siphon", "siphonalCanal", "keel", "rhinophores"],
    );
    await has(
      { asset: "garden_snail", view: "aperture" },
      [...shell, "aperture", "callus"],
      ["tentacles"],
    );
    await has(
      { asset: "garden_snail", section: "along" },
      [
        "shellWall",
        "columella",
        "gonad",
        "digestiveGland",
        "mantleCavity",
        "heart",
        "kidney",
        "columellarMuscle",
      ],
      ["gill", "tentacles"],
    );
    await has(
      { asset: "common_whelk" },
      [
        ...shell,
        "siphonalCanal",
        "foot",
        "head",
        "tentacles",
        "eyes",
        "siphon",
        "operculum",
      ],
      ["pneumostome", "lowerTentacles", "keel", "bands"],
    );
    await has(
      { asset: "common_whelk", view: "aperture" },
      [...shell, "aperture", "siphonalCanal", "operculum"],
      [],
    );
    await has(
      { asset: "common_whelk", section: "along" },
      ["shellWall", "columella", "gill", "heart", "radula"],
      ["pneumostome"],
    );
    await has(
      { asset: "leopard_slug" },
      [
        "body",
        "head",
        "tentacles",
        "lowerTentacles",
        "eyes",
        "mantle",
        "pneumostome",
        "keel",
        "spots",
        "stripes",
      ],
      ["spire", "bodyWhorl", "operculum", "gills"],
    );
    await has(
      { asset: "sea_lemon" },
      ["body", "rhinophores", "gills", "tubercles", "spots"],
      ["spire", "tentacles", "pneumostome", "keel"],
    );
  });

  void test("the shells keep their cited proportions as drawn", () => {
    // Height over width, and the aperture's height over the shell's.
    const cited: [string, number, number | null, number][] = [
      // 25 to 35 mm high, 25 to 40 across (Wikipedia): their middles.
      ["garden_snail", 30 / 32.5, null, 0.02],
      // Magnúsdóttir and others 2018, site B1: 72.44 by 41.74, its aperture 35.99.
      ["common_whelk", 72.44 / 41.74, 35.99 / 72.44, 0.01],
    ];
    for (const [name, hw, ah, by] of cited) {
      const b = gastropodBuild(body(name).build);
      const co = coilOf(b.shell!);
      near(co.height / co.width, hw, by, `${name} height over width`);
      if (ah !== null) {
        near(co.apertureHeight / co.height, ah, by, `${name} aperture`);
      }
    }
    // The shell's turns are the cited whorls: four or five, seven or eight.
    assert.ok(
      Math.abs(gastropodBuild(body("garden_snail").build).shell!.whorls - 4.5) <
        0.51,
    );
    assert.ok(
      Math.abs(gastropodBuild(body("common_whelk").build).shell!.whorls - 7.5) <
        0.51,
    );
    // A slug's mantle is a third of its length (Wikipedia), a sea lemon's gills eight or nine (MarLIN).
    near(
      gastropodBuild(body("leopard_slug").build).q.mantle,
      1 / 3,
      0.01,
      "mantle",
    );
    const gills = gastropodBuild(body("sea_lemon").build).gills;
    assert.ok(gills === 8 || gills === 9, `${gills} gills`);
  });

  void test("a shell's handedness is its own: a left-handed shell is the right-handed one mirrored", () => {
    const right = coilOf({
      ...gastropodBuild(body("garden_snail").build).shell!,
      coil: "right",
    });
    const left = coilOf({
      ...gastropodBuild(body("garden_snail").build).shell!,
      coil: "left",
    });
    near(left.height, right.height, 1e-9, "height");
    near(left.width, right.width, 1e-9, "width");
    const r = draw({ asset: "garden_snail", view: "aperture" });
    const l = draw({
      asset: "garden_snail",
      view: "aperture",
      shell: { coil: "left" },
    });
    assert.deepEqual(errors(l), []);
    const middle = (f: Frame, part: string): number => {
      const [x0, , x1] = extent(marksOf(f, part));
      return (x0 + x1) / 2;
    };
    // Held apex up, a right-handed shell's aperture is on its right, a left-handed one's on its left.
    assert.ok(middle(r, "aperture") > middle(r, "spire"));
    assert.ok(middle(l, "aperture") < middle(l, "spire"));
  });

  void test("the shell never changes shape: it moves as one through every count and mood", () => {
    for (const asset of SHELLED) {
      const form = FORM[asset]!;
      const rest = gastropodBuild(body(asset).build);
      for (const count of COUNTS[form]) {
        for (const at of [0.2, 0.5, 0.8]) {
          const b = gastropodBuild({ ...body(asset).build, [count]: at });
          assert.deepEqual(b.shell, rest.shell, `${asset} ${count} ${at}`);
        }
      }
    }
  });

  void test("a glide moves it on a stride a count, and a withdrawal is fast in and slow out", () => {
    for (const asset of SPECIES) {
      const b0 = solveBody(gastropodBuild(body(asset).build));
      const b = solveBody(gastropodBuild({ ...body(asset).build, glide: 0.5 }));
      near(b.carried - b0.carried, STRIDE * LENGTH * 0.5, 1e-9, asset);
    }
    // In by a fifth of the count, out over the rest.
    assert.ok(retreatAt(0.2) > 0.95);
    assert.ok(retreatAt(0.6) > 0.3 && retreatAt(0.6) < 0.9);
    near(retreatAt(0), 0, 1e-9, "at rest");
  });

  void test("it moves by counts, at rest on whole ones", async () => {
    const same = (a: Frame, b: Frame): boolean =>
      JSON.stringify(a.marks) === JSON.stringify(b.marks);
    for (const asset of SPECIES) {
      const rest = await drawn({ asset });
      for (const count of COUNTS[FORM[asset]!]) {
        for (const n of [1, 2, 3]) {
          assert.ok(
            same(draw({ asset, [count]: n }), rest),
            `${asset} ${count} ${n}`,
          );
        }
        const moving = draw({ asset, [count]: 0.3 });
        assert.deepEqual(errors(moving), [], asset);
        assert.ok(!same(moving, rest), `${asset} ${count} moves`);
      }
    }
  });

  void test("each mood changes how it holds itself, and a number given wins", async () => {
    for (const asset of SPECIES) {
      const form = FORM[asset]!;
      const rest = JSON.stringify((await drawn({ asset })).marks);
      for (const mood of Object.keys(GASTROPOD_MOODS[form])) {
        if (mood === "calm") {
          continue;
        }
        const f = draw({ asset, mood });
        assert.deepEqual(errors(f), [], `${asset} ${mood}`);
        assert.notEqual(JSON.stringify(f.marks), rest, `${asset} ${mood}`);
      }
    }
    const b = gastropodBuild({ form: "snail", mood: "withdrawn", extend: 0.5 });
    assert.equal(b.state.extend, 0.5);
  });

  void test("anchors lie on the parts they name, in every view and facing either way", async () => {
    const parts: Readonly<Record<string, string[]>> = {
      head: ["head", "body"],
      mouth: ["mouth"],
      tail: ["foot", "body", "sole"],
      apex: ["spire"],
      aperture: ["aperture", "lip", "operculum", "bodyWhorl"],
      tentacles: ["tentacles", "rhinophores"],
      eye: ["eyes"],
      pneumostome: ["pneumostome"],
      siphon: ["siphon"],
      operculum: ["operculum"],
      mantle: ["mantle"],
      gills: ["gills"],
      rhinophores: ["rhinophores"],
    };
    for (const asset of SPECIES) {
      for (const view of views(asset)) {
        for (const facing of ["right", "left"]) {
          const f = await drawn({ asset, facing, view });
          assert.deepEqual(errors(f), [], asset);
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
            assert.ok(on, `${asset} ${view} ${facing} ${name}`);
          }
        }
      }
    }
  });

  void test("facing left shows its other side the same size, and it never leaves its box in any mood, count, view or cut", async () => {
    for (const asset of SPECIES) {
      const form = FORM[asset]!;
      const cuts: Record<string, unknown>[] = SHELLED.includes(asset)
        ? [{}, { section: "along" }]
        : [{}];
      for (const cut of cuts) {
        for (const view of cut.section === undefined
          ? views(asset)
          : ["side"]) {
          const base = { asset, view, ...cut };
          const want = box(await drawn(base));
          const left = box(await drawn({ ...base, facing: "left" }));
          // Its other side, seen through the other camera: the same
          // outline mirrored, to within the sampling of the shell.
          near(left[2] - left[0], want[2] - want[0], 2e-3, asset);
          const still = cut.section !== undefined || view === "aperture";
          const moods = still
            ? [undefined]
            : Object.keys(GASTROPOD_MOODS[form]);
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
      [
        { form: "slug", shell: { whorls: 4 } },
        "shell",
        /small plate inside its mantle/,
      ],
      [
        { form: "nudibranch", withdraw: 0.5 },
        "withdraw",
        /no shell to withdraw into/,
      ],
      [{ form: "seasnail", retract: 0.5 }, "retract", /count "withdraw"/],
      [
        { form: "snail", gills: 9 },
        "gills",
        /breathes air through its pneumostome/,
      ],
      [{ form: "snail", stripes: 2 }, "stripes", /give "form": "slug"/],
      [{ form: "slug", view: "aperture" }, "view", /no shell to hold/],
      [
        { form: "nudibranch", section: "along" },
        "section",
        /its inside is not drawn/,
      ],
      [
        { form: "snail", section: "along", glide: 0.4 },
        "glide",
        /neither moves nor takes a mood/,
      ],
      [
        { form: "snail", section: "along", view: "above" },
        "view",
        /leave "view" out/,
      ],
      [{ form: "snail", view: "aperture", mood: "alert" }, "mood", /withdrawn/],
      [
        { form: "snail", view: "aperture", glide: 0.2 },
        "glide",
        /give "view": "side"/,
      ],
      [
        { form: "snail", shell: { spire: 60, expansion: 2 } },
        "shell.expansion",
        /"spire" or "expansion", not both/,
      ],
      [
        { form: "snail", bands: [[0.5, 0.2]] },
        "bands",
        /\[0.5, 0.2\] does not/,
      ],
      [
        { form: "slug", proportions: { siphon: 0.2 } },
        "proportions.siphon",
        /its are/,
      ],
      [
        { form: "slug", mood: "withdrawn" },
        "mood",
        /a slug's moods are calm, alert, contracted/,
      ],
      [{ mood: "alrt" }, "mood", /did you mean "alert"/],
      [
        { form: "snail", shell: { shape: 0.5, aperture: 0.2, spire: 20 } },
        "shell",
        /no shell grows/,
      ],
    ];
    for (const [props, prop, words] of refused) {
      const [e = ""] = errors(draw(props));
      assert.ok(e.startsWith(`node "n": prop "${prop}"`), `${prop}: ${e}`);
      assert.match(e, words);
      assert.doesNotMatch(e, /\{\w+\}|undefined|NaN/, e);
    }
    // At its resting value a prop another form owns is no request.
    assert.deepEqual(
      errors(draw({ form: "slug", withdraw: 0, flecked: false })),
      [],
    );
  });

  void test("every pose is posed from a drawing kept apart from it, and a frame of it builds what a phone draws in time", async () => {
    for (const asset of SPECIES) {
      await drawn({ asset });
      for (const show of [{}, { view: "above" }, { facing: "left" }]) {
        for (const [pose, from, to] of posesOf(asset)) {
          const what = `${asset} ${JSON.stringify(show)} ${pose}`;
          const at = posed({ asset, ...show }, pose);
          const a = at(from);
          const b = at(to);
          assert.deepEqual(errors(b), [], what);
          // The animal at rest is drawn apart, reading no pose prop, so
          // no pose draws it again.
          const kept = b.renders!.get("n")!.find((c) => c.part === "body")!;
          assert.ok(kept !== undefined, what);
          for (const p of [...POSES, ...COUNTS[FORM[asset]!]]) {
            assert.ok(!kept.props!.includes(p), `${what}: reads ${p}`);
          }
          // A frame builds less than a phone draws in time, 12,500 numbers
          // to the check's 4 ms (core's frame-cost.ts), either way.
          for (const [now, before] of [
            [b, a],
            [a, b],
          ] as const) {
            const made = builtEachFrame(now, before);
            assert.ok(made < 12_500, `${what}: ${made} numbers`);
          }
        }
      }
    }
  });

  void test("posed at rest, it is the drawing drawn afresh", async () => {
    for (const asset of SPECIES) {
      const moods = GASTROPOD_MOODS[FORM[asset]!];
      for (const mood of Object.keys(moods)) {
        for (const show of [{}, { view: "above" }, { facing: "left" }]) {
          const props = { asset, mood, ...show };
          const fresh = JSON.stringify((await drawn(props)).marks);
          const rest: Record<string, number> = {
            ...moods[mood]!,
            glide: 0,
            withdraw: 0,
            retract: 0,
          };
          for (const [pose] of posesOf(asset)) {
            const at = posed(props, pose);
            // Through a pose and back to rest.
            assert.deepEqual(errors(at(0.4)), [], `${asset} ${mood} ${pose}`);
            assert.equal(
              JSON.stringify(at(rest[pose]!).marks),
              fresh,
              `${asset} ${mood} ${JSON.stringify(show)} ${pose}`,
            );
          }
        }
      }
    }
  });

  void test("a prop given that the drawing kept at rest was drawn without draws it again", async () => {
    for (const asset of SPECIES) {
      const [, mood] = Object.keys(GASTROPOD_MOODS[FORM[asset]!]);
      for (const [name, value] of [
        ["mood", mood],
        ["soleColor", "#c04020"],
      ] as const) {
        const props = { asset, [name]: value };
        // Drawn afresh, keeping nothing, so no kept drawing has read it.
        keepRenders(false);
        const fresh = JSON.stringify((await drawn(props)).marks);
        keepRenders(true);
        assert.deepEqual(errors(posed({ asset }, "glide")(0.4)), [], asset);
        assert.equal(
          JSON.stringify(posed(props, "glide")(0).marks),
          fresh,
          `${asset} ${name}`,
        );
      }
    }
  });

  void test("every part a species lists is one the plan names", () => {
    const named = new Map(PLAN_PARTS.Gastropod!.map(([k, n]) => [k, n]));
    for (const name of SPECIES) {
      const { parts } = JSON.parse(text(name)) as Asset;
      assert.ok(parts.length >= 8, `${name} ${parts.length}`);
      for (const p of parts) {
        assert.ok(named.has(p.key), `${name} ${p.key}`);
      }
    }
  });
});
