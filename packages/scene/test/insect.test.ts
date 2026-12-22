import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { misnamed, testShaper, topAt } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { ASSET_PROPS, assetNames, encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import type { RenderContext } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import type { Dome } from "../src/insect-cases.ts";
import { casesOf } from "../src/insect-cases.ts";
import { Insect } from "../src/insect.ts";
import { STANDING, chirpAt, jumpAt } from "../src/insect-jump.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { keepRenders } from "../src/memo.ts";
import type { Scene } from "../src/scene.ts";
import type { SpeciesBody } from "../src/species.ts";
import {
  BUILD_PROPS,
  PLAN_PARTS,
  PLAN_SHOWS,
  overBuild,
  speciesProblems,
} from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { TAXA } from "../src/taxa.ts";
import { sub3 } from "../src/tube.ts";

const shaper = await testShaper();

const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);

const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const INSECTS = [
  "western_honey_bee",
  "monarch_butterfly",
  "seven_spot_ladybird",
  "stag_beetle",
  "red_wood_ant",
  "common_green_darner",
  "desert_locust",
  "common_field_grasshopper",
  "cat_flea",
];

const PINS: AssetTable = Object.fromEntries(
  [...INSECTS, "buff_tailed_bumblebee", "emperor_scorpion"].map((n) => [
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

function draw(props: Record<string, unknown>, use = "Insect"): Frame {
  const scene: Scene = {
    name: "t",
    nodes: [{ id: "n", use, props }],
    params: {},
    camera: {},
  };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets: PINS });
}

async function drawn(
  props: Record<string, unknown>,
  use = "Insect",
): Promise<Frame> {
  await draw(props, use).pending;
  return draw(props, use);
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

/** Every key a drawing holds, at any depth. */
function keys(f: Frame): Set<string> {
  return new Set(f.marks.flatMap((m) => m.key.split("/")));
}

/** A node's mark keys: what transitions match on. */
function marks(f: Frame): Set<string> {
  return new Set(f.marks.map((m) => m.key));
}

function anchor(f: Frame, name: string): Vec {
  return f.nodes.get("n")!.anchors[name]!;
}

const box = (f: Frame): readonly number[] => {
  const b = f.nodes.get("n")!.box;
  return [b.x0, b.y0, b.x1, b.y1];
};

/** Whether a point lies in the box of the marks under a keyed part. */
function within(f: Frame, part: string, p: Vec, pad = 0): boolean {
  return f.marks
    .filter((m) => m.key.split("/").includes(part))
    .map(markBox)
    .some(
      (b) =>
        p[0] >= b.x0 - pad &&
        p[0] <= b.x1 + pad &&
        p[1] >= b.y0 - pad &&
        p[1] <= b.y1 + pad,
    );
}

/** A butterfly's young. */
const CATERPILLAR = {
  larva: "caterpillar",
  filaments: 2,
  pupa: "chrysalis",
  egg: "cone",
};

/** A grasshopper that sings, by its build. */
const GRASSHOPPER = {
  wings: "tegmina",
  abdomen: "tapered",
  jumps: "knee",
  sings: true,
};

void suite("Insect", () => {
  void test("its eye and mouth anchors sit on the near side, where they are drawn", () => {
    for (const asset of INSECTS) {
      for (const facing of ["right", "left"]) {
        for (const mood of ["calm", "alert", "feeding"]) {
          const f = draw({ asset, facing, mood });
          const what = `${asset} ${facing} ${mood}`;
          const [mouth, eye, head] = ["mouth", "eye", "head"].map((a) =>
            anchor(f, a),
          );
          // On the near eye as drawn, not the far one behind the head.
          assert.ok(within(f, "eye", eye!), what);
          // The head anchor is the head's top: the mouth lies across the
          // eye from it.
          assert.ok((mouth![1] - eye![1]) * (head![1] - eye![1]) < 0, what);
        }
      }
    }
  });

  void test("draws an insect's parts, each keyed by its plain name", () => {
    const builds = [
      {
        wings: "membranous",
        sting: true,
        ocelli: true,
        markings: "bands",
        waist: "narrow",
        mood: "defensive",
      },
      { wings: "scaled", mouth: "proboscis", mood: "feeding" },
      { wings: "elytra", abdomen: "round", markings: "spots", marks: 7 },
      { wings: "halteres", mouth: "piercing" },
      { hairs: true },
      { abdomen: "deep", jumps: "hip", combs: true, spring: true },
      { ...GRASSHOPPER, spring: true },
      { ...GRASSHOPPER, chirp: 0.3 },
      {
        mouth: "piercing",
        wings: "none",
        cornicles: true,
        cerci: 0.1,
        stem: true,
        sap: 0.6,
      },
      { squeezes: true, gap: true, squeeze: 0.5 },
      { wings: "elytra", lantern: {}, glow: 0.5 },
      { wings: "elytra", lantern: {}, close: "lantern" },
      {
        wings: "tegmina",
        rest: "flat",
        sings: "wings",
        close: "file",
      },
      { forelegs: "raptorial", legSpots: "#1d1a18", strike: 0.5 },
      { young: CATERPILLAR, stage: "egg" },
      { young: CATERPILLAR, stage: "larva" },
      { young: CATERPILLAR, stage: "pupa" },
      {
        young: { larva: "maggot", pupa: "puparium", egg: "capsule" },
        stage: "larva",
      },
      { hive: true, colony: true, honey: 0.2, lay: 1 },
      { mood: "flying", dusted: 1 },
      ...(["larva", "pupa"] as const).map((stage) => ({
        young: { larva: "bristled", pupa: "cocoon", egg: "capsule" },
        stage,
      })),
      // A flea's home, its eggs falling, and then its adults coming out.
      ...[0, 1.5].map((treat) => ({
        young: {
          larva: "bristled",
          pupa: "cocoon",
          egg: "capsule",
          days: {
            egg: [2, 5],
            larva: [8, 15],
            pupa: [5, 365],
            adult: [30, 40],
          },
        },
        home: true,
        treat,
      })),
    ];
    const k = new Set(builds.flatMap((b) => [...keys(draw(b))]));
    for (const [part] of PLAN_PARTS.Insect!) {
      assert.ok(k.has(part), part);
    }
    const f = draw(builds[0]!);
    assert.deepEqual(errors(f), []);
    for (const a of [
      "head",
      "eye",
      "antenna",
      "mouth",
      "thorax",
      "wing",
      "abdomen",
      "foot",
    ]) {
      assert.ok(anchor(f, a) !== undefined, a);
    }
  });

  void test("names a wing only on an insect that has wings", async () => {
    const label = (props: Record<string, unknown>, part: string): Frame =>
      evaluateScene(
        {
          name: "t",
          nodes: [
            { id: "n", use: "Insect", props },
            {
              id: "c",
              use: "Callouts",
              props: { labels: [{ to: `n.${part}`, text: part }] },
            },
          ],
          params: {},
          camera: {},
        },
        STANDARD_COMPONENTS,
        shaper,
        { assets: PINS },
      );
    const named = async (props: Record<string, unknown>, part: string) => {
      await label(props, part).pending;
      return errors(label(props, part));
    };
    const refused = async (
      props: Record<string, unknown>,
      part: string,
      says: RegExp,
    ) => {
      const e = await named(props, part);
      assert.equal(
        e.length,
        1,
        `${part} ${JSON.stringify(props)} ${e.join(" ")}`,
      );
      assert.match(e[0]!, new RegExp(`"n\\.${part}" is not drawn now`));
      assert.match(e[0]!, says);
      // A part not drawn has no anchor for a label to end on.
      assert.equal(
        (await drawn(props)).nodes.get("n")!.anchors[part],
        undefined,
      );
    };
    await refused({ asset: "red_wood_ant" }, "wing", /give "wings"/);
    assert.deepEqual(await named({ asset: "western_honey_bee" }, "wing"), []);
    // A beetle's elytra shut, its wing is named on the thorax.
    assert.deepEqual(await named({ asset: "seven_spot_ladybird" }, "wing"), []);
  });

  void test("its options draw what varies across insects", () => {
    const plain = keys(draw({ wings: "none" }));
    for (const k of [
      "forewing",
      "hindwing",
      "elytra",
      "sting",
      "ocelli",
      "pattern",
      "proboscis",
    ]) {
      assert.ok(!plain.has(k), k);
    }
    assert.ok(plain.has("mandible"));
    // Two clear pairs, or a beetle's elytra over hind wings it shows
    // only in flight.
    const bee = keys(draw({ wings: "membranous" }));
    assert.ok(bee.has("forewing") && bee.has("hindwing") && !bee.has("elytra"));
    const beetle = keys(draw({ wings: "elytra" }));
    assert.ok(beetle.has("elytra") && !beetle.has("hindwing"));
    assert.ok(keys(draw({ wings: "elytra", mood: "flying" })).has("hindwing"));
    // A butterfly's proboscis coils under its head; a bee's shows only
    // to feed.
    assert.ok(keys(draw({ mouth: "proboscis" })).has("proboscis"));
    assert.ok(!keys(draw({ mouth: "lapping" })).has("proboscis"));
    assert.ok(
      keys(draw({ mouth: "lapping", mood: "feeding" })).has("proboscis"),
    );
    // A fly's one pair of wings, halteres behind; a mosquito's piercing
    // proboscis, always out; a house fly's sponging one, put down to
    // feed; and legs ringed pale.
    const fly = keys(draw({ wings: "halteres" }));
    assert.ok(
      fly.has("forewing") && fly.has("haltere") && !fly.has("hindwing"),
    );
    assert.ok(keys(draw({ mouth: "piercing" })).has("proboscis"));
    assert.ok(!keys(draw({ mouth: "sponging" })).has("proboscis"));
    const lapping = keys(draw({ mouth: "sponging", mood: "feeding" }));
    assert.ok(lapping.has("proboscis") && lapping.has("pad"));
    assert.ok(keys(draw({ rings: "#ffffff" })).has("band"));
    assert.ok(!keys(draw({})).has("band"));
    // An ant's node waist, a sting shown when the abdomen curls.
    assert.ok(keys(draw({ waist: "node" })).has("waist"));
    assert.ok(!keys(draw({ waist: "broad" })).has("waist"));
    assert.ok(!keys(draw({ sting: true })).has("sting"));
    assert.ok(keys(draw({ sting: true, mood: "defensive" })).has("sting"));
    // Spots counted, each keyed apart: from above, all seven.
    const spots = [
      ...keys(draw({ markings: "spots", marks: 7, view: "above" })),
    ].filter((k) => /^spot\d+$/.test(k));
    assert.equal(spots.length, 7);
    // From above, every leg shows; from the side, the far ones lie behind.
    const above = keys(draw({ view: "above" }));
    for (const leg of [
      "foreleg",
      "midleg",
      "hindleg",
      "forelegFar",
      "midlegFar",
      "hindlegFar",
    ]) {
      assert.ok(above.has(leg), leg);
    }
  });

  void test("it walks on alternating tripods and beats its wings, at rest on whole counts", () => {
    const rest = draw({ wings: "membranous" });
    assert.deepEqual(
      draw({ wings: "membranous", stride: 3 }).marks,
      rest.marks,
    );
    const quarter = draw({ wings: "membranous", stride: 3.25 });
    // The near foreleg swings ahead, lifted, in the first half of a
    // stride, and pushes back on the ground in the second.
    const ahead = (f: Frame) => anchor(f, "foot")[0] - anchor(rest, "foot")[0];
    const lift = (f: Frame) => anchor(f, "foot")[1] - anchor(rest, "foot")[1];
    const half = draw({ wings: "membranous", stride: 3.5 });
    const late = draw({ wings: "membranous", stride: 3.75 });
    assert.ok(ahead(quarter) > 0.01 && lift(quarter) > 0.01);
    assert.ok(ahead(half) > ahead(quarter) && Math.abs(lift(half)) < 1e-9);
    assert.ok(ahead(late) < ahead(half) - 0.01 && Math.abs(lift(late)) < 1e-9);
    assert.deepEqual(marks(quarter), marks(rest));
    // Wingbeats, counted: whole beats rest where the wings rest in flight.
    const flying = draw({ wings: "membranous", mood: "flying" });
    assert.deepEqual(
      draw({ wings: "membranous", mood: "flying", flap: 2 }).marks,
      flying.marks,
    );
    const up = draw({ wings: "membranous", mood: "flying", flap: 2.25 });
    const down = draw({ wings: "membranous", mood: "flying", flap: 2.75 });
    const wy = (f: Frame) => anchor(f, "wing")[1];
    assert.ok(wy(up) > wy(flying) + 0.02 && wy(down) < wy(flying) - 0.02);
    assert.deepEqual(marks(up), marks(flying));
  });

  void test("each mood changes the body as an insect's does, and a number given wins", () => {
    const opts = { wings: "membranous", sting: true, mouth: "lapping" };
    const calm = draw(opts);
    const alert = draw({ ...opts, mood: "alert" });
    const flying = draw({ ...opts, mood: "flying" });
    const defensive = draw({ ...opts, mood: "defensive" });
    const feeding = draw({ ...opts, mood: "feeding" });
    const y = (f: Frame, a: string) => anchor(f, a)[1];
    // Alert stands taller, antennae up.
    assert.ok(y(alert, "thorax") > y(calm, "thorax") + 0.02);
    assert.ok(y(alert, "antenna") > y(calm, "antenna"));
    // Flying spreads the wings out from the back.
    assert.notDeepEqual(anchor(flying, "wing"), anchor(calm, "wing"));
    // Defensive curls the abdomen under, its sting out.
    assert.ok(y(defensive, "abdomen") < y(calm, "abdomen") - 0.02);
    assert.ok(keys(defensive).has("sting"));
    // Feeding bows the head and puts out the proboscis.
    assert.ok(y(feeding, "mouth") < y(calm, "mouth"));
    assert.ok(keys(feeding).has("proboscis"));
    // The layout box holds whatever the mood, so a mood never moves it.
    for (const f of [alert, flying, defensive, feeding]) {
      assert.deepEqual(box(f), box(calm));
    }
    // A number given wins over the mood's.
    assert.ok(y(draw({ ...opts, raise: 0.85 }), "thorax") > y(calm, "thorax"));
    assert.deepEqual(
      anchor(draw({ ...opts, mood: "flying", fly: 0, spread: 0 }), "wing"),
      anchor(calm, "wing"),
    );
  });

  void test("facing left mirrors it", () => {
    const props = { wings: "membranous", sting: true, mood: "defensive" };
    const right = draw(props);
    const left = draw({ ...props, facing: "left" });
    for (const k of ["head", "eye", "mouth", "abdomen", "foot", "wing"]) {
      const a = anchor(right, k);
      const b = anchor(left, k);
      assert.ok(
        Math.abs(a[0] + b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9,
        k,
      );
    }
  });

  void test("refuses in words, naming the prop", () => {
    let [e] = errors(draw({ mood: "angry" }));
    assert.match(
      e!,
      /^node "n": prop "mood": there is no mood "angry".*an Insect's moods are calm, alert, flying, defensive, feeding/,
    );
    [e] = errors(draw({ mood: "flyin" }));
    assert.match(e!, /did you mean "flying"/);
    [e] = errors(draw({ marks: 4 }));
    assert.match(
      e!,
      /prop "marks": "marks" counts spots, and this insect has no markings: give "markings": "spots" too/,
    );
    [e] = errors(draw({ wings: "none", flap: 2 }));
    assert.match(
      e!,
      /prop "flap": "flap" counts wingbeats, and this insect has no wings/,
    );
    [e] = errors(draw({ wings: "none", mood: "flying" }));
    assert.match(
      e!,
      /prop "mood": mood "flying" draws an insect in flight, and this insect has no wings/,
    );
    [e] = errors(draw({ wings: "elytra", rest: "spread" }));
    assert.match(
      e!,
      /prop "rest": "rest" says how wings are held at rest, and a beetle's elytra always close over its back/,
    );
    [e] = errors(draw({ wings: "feathers" }));
    assert.match(e!, /prop "wings"/);
    assert.match(e!, /elytra/);
  });

  void test("its species round-trip: pinned, drawn by Insect alone, and the node's props over the build", async () => {
    assert.equal(ASSET_PROPS.Insect, "asset");
    assert.deepEqual(
      assetNames({
        add: [{ id: "c", use: "Insect", props: { asset: "red_wood_ant" } }],
      }),
      ["red_wood_ant"],
    );
    for (const name of INSECTS) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Insect");
      assert.deepEqual(s.views, ["lateral", "top"]);
      assert.equal(encodeAsset(s), t, name);
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      const taxon = s.terms!.ncbitaxon![0]!.slice("NCBITaxon:".length);
      assert.ok(TAXA[taxon] !== undefined, name);
      const winged = s.body.build.wings !== "none";
      for (const mood of ["calm", "alert", "flying", "defensive", "feeding"]) {
        if (mood === "flying" && !winged) {
          continue;
        }
        for (const view of ["side", "above"]) {
          const f = await drawn({ asset: name, mood, view, stride: 0.4 });
          assert.deepEqual(errors(f), [], `${name} ${mood} ${view}`);
        }
      }
      // What the species says it has, it draws, at rest or in a mood
      // that shows it.
      const k = new Set(
        (
          await Promise.all(
            ["calm", "feeding", "defensive", ...(winged ? ["flying"] : [])].map(
              (mood) => drawn({ asset: name, mood }),
            ),
          )
        ).flatMap((f) => [...keys(f)]),
      );
      for (const shown of PLAN_SHOWS.Insect!) {
        const f = await drawn({ asset: name, ...shown });
        if (errors(f).length === 0) {
          keys(f).forEach((key) => k.add(key));
        }
      }
      for (const p of s.parts) {
        assert.ok(k.has(p.key), `${name}.${p.key}`);
      }
    }
    const bee = (JSON.parse(text("western_honey_bee")) as Asset<SpeciesBody>)
      .body.build;
    const longer = await drawn({
      asset: "western_honey_bee",
      proportions: { abdomen: 1.3 },
    });
    assert.deepEqual(
      longer.marks,
      draw(overBuild(bee, { proportions: { abdomen: 1.3 } })).marks,
    );
    let [e] = errors(await drawn({ asset: "emperor_scorpion" }));
    assert.match(
      e!,
      /prop "asset": "emperor_scorpion" is drawn by Arachnid, not Insect/,
    );
    [e] = errors(await drawn({ asset: "red_wood_ant" }, "Arachnid"));
    assert.match(e!, /"red_wood_ant" is drawn by Insect, not Arachnid/);
    // A build holds what the animal is, never what it does.
    for (const k of [
      "mood",
      "stride",
      "flap",
      "raise",
      "fly",
      "spread",
      "gape",
      "curl",
      "feed",
      "view",
      "facing",
    ]) {
      assert.ok(!BUILD_PROPS.Insect!.includes(k), k);
    }
  });

  void test("a furred insect's labels end on what they name", () => {
    // Its coat covers its rings, so each is pointed at where it shows.
    const c = STANDARD_COMPONENTS.get("Insect")!;
    const asset = "buff_tailed_bumblebee";
    const { build } = (JSON.parse(text(asset)) as Asset<SpeciesBody>).body;
    for (const view of ["side", "above"]) {
      const props = { ...build, view };
      const at = c.anchors!(c.props.parse(props), {} as never);
      const f = draw({ asset, view });
      for (const [key, shows] of [
        ["abdomen", /abdomen\/hairs\/pile/],
        ["pattern", /hairs\/collar\/pattern/],
        ["hairs", /thorax\/hairs\/pile/],
      ] as const) {
        assert.ok(at[key] !== undefined, key);
        assert.match(topAt(f, at[key]) ?? "", shows, `${view} ${key}`);
      }
    }
  });

  void test("a frame of a walk, a wingbeat, a spread or the fangs is the animal drawn alone", async () => {
    // These move only the legs, the wings or the fangs, so the body is
    // kept apart from them and they are drawn in its place: a frame
    // drawn after another is the frame drawn with nothing kept. Flight
    // is not among them.
    for (const [props, use, prop] of [
      [{ asset: "seven_spot_ladybird" }, "Insect", "stride"],
      [{ asset: "seven_spot_ladybird", fly: 1 }, "Insect", "flap"],
      [{ asset: "monarch_butterfly", view: "above" }, "Insect", "spread"],
      // Flying lifts a beetle's elytra off its back, so it draws the
      // body anew.
      [{ asset: "seven_spot_ladybird" }, "Insect", "fly"],
      [{ asset: "stag_beetle", view: "above" }, "Insect", "stride"],
      [{ asset: "emperor_scorpion" }, "Arachnid", "stride"],
      [{ asset: "emperor_scorpion" }, "Arachnid", "fangs"],
    ] as const) {
      const name = `${use} ${JSON.stringify(props)} ${prop}`;
      await drawn({ ...props, [prop]: 0.8 }, use);
      const after = draw({ ...props, [prop]: 0.3 }, use);
      assert.deepEqual(errors(after), [], name);
      keepRenders(false);
      const alone = await drawn({ ...props, [prop]: 0.3 }, use);
      keepRenders(true);
      assert.deepEqual(after.marks, alone.marks, name);
    }
  });
});

void suite("a beetle's elytra, the halves of its dome", () => {
  const BEETLES = ["seven_spot_ladybird", "stag_beetle"];
  const dome = {
    root: {
      front: [0, 0, 1],
      dir: [-1, 0, 0],
      up: [0, 0, 1],
    },
    length: 2,
    rx: 0.6,
    ry: 0.5,
    shape: (u: number) => Math.sqrt(1 - u * u),
  } as unknown as Dome;
  const places = [0, 0.3, 0.7, 1].flatMap((u) =>
    [0, 0.4, 1].map((r) => [u, r] as const),
  );

  void test("meet down the middle shut, and turn whole: none bends or shrinks", () => {
    const shut = casesOf(dome, 0);
    for (const u of [0.1, 0.5, 0.9]) {
      assert.ok(Math.hypot(...sub3(shut[0].at(u, 0), shut[1].at(u, 0))) < 1e-9);
    }
    for (const share of [0.01, 0.4, 1]) {
      for (const [i, c] of casesOf(dome, share).entries()) {
        const s = shut[i]!;
        for (const [u, r] of places) {
          for (const [v, q] of places) {
            const now = Math.hypot(...sub3(c.at(u, r), c.at(v, q)));
            const was = Math.hypot(...sub3(s.at(u, r), s.at(v, q)));
            assert.ok(Math.abs(now - was) < 1e-9, `${share} ${u} ${r}`);
          }
        }
      }
      // They part evenly, to either side.
      const [a, b] = casesOf(dome, share);
      const [p, q] = [a.at(0.8, 0.3), b.at(0.8, 0.3)];
      assert.ok(p[1] > 0 && Math.abs(p[1] + q[1]) < 1e-9, `${share}`);
    }
  });

  void test("open from shut without a jump, the hind wings under them", async () => {
    const box = (f: Frame, parts: readonly string[]) => {
      const bs = f.marks
        .filter((m) => m.key.split("/").some((k) => parts.includes(k)))
        .map(markBox);
      return [
        Math.min(...bs.map((b) => b.x0)),
        Math.min(...bs.map((b) => b.y0)),
        Math.max(...bs.map((b) => b.x1)),
        Math.max(...bs.map((b) => b.y1)),
      ];
    };
    for (const asset of BEETLES) {
      await drawn({ asset });
      for (const view of ["side", "above"]) {
        const what = `${asset} ${view}`;
        const at = (fly: number) => draw({ asset, view, fly });
        const cover = ["elytra", "elytraFar"];
        const shut = at(0);
        assert.ok(!keys(shut).has("hindwing"), what);
        const ajar = at(0.02);
        const [x0, y0, x1, y1] = box(shut, cover);
        const size = Math.hypot(x1! - x0!, y1! - y0!);
        for (const [i, v] of box(ajar, cover).entries()) {
          assert.ok(
            Math.abs(v - [x0, y0, x1, y1][i]!) < 0.02 * size,
            `${what} ${i}`,
          );
        }
        // What was folded under them was never outside them.
        const hind = box(ajar, ["hindwing", "hindwingFar"]);
        const over = box(ajar, cover);
        assert.ok(hind[0]! >= over[0]! && hind[2]! <= over[2]!, what);
        assert.ok(hind[1]! >= over[1]! && hind[3]! <= over[3]!, what);
        // Out in flight, they reach well past them.
        const out = at(1);
        const spread = box(out, ["hindwing", "hindwingFar"]);
        assert.ok(
          spread[3]! - spread[1]! > box(out, cover)[3]! - box(out, cover)[1]!,
          what,
        );
      }
    }
  });

  void test("a build that does not ask for it keeps the older drawing, and one with no elytra is told so", () => {
    const build = { wings: "elytra", abdomen: "round", mood: "flying" };
    const tops = (f: Frame) =>
      f.marks.filter((m) => /\/inner$/.test(m.key)).length;
    assert.equal(tops(draw(build)), 0);
    assert.ok(tops(draw({ ...build, domed: true })) > 0);
    const [e] = errors(draw({ wings: "membranous", domed: true }));
    assert.match(
      e!,
      /prop "domed": .*this insect has none: give "wings": "elytra" too/,
    );
  });

  void test("a label to any part of a beetle ends on that part", async () => {
    const looks: [Record<string, unknown>, string[]][] = [
      [{}, ["head", "antenna", "mandible", "thorax", "elytra", "foreleg"]],
      [{ fly: 0.5 }, ["elytra", "abdomen", "thorax"]],
      [{ mood: "flying" }, ["elytra", "hindwing", "abdomen"]],
      [{ stage: "larva" }, ["larvaBody", "larvaHead"]],
      [{ stage: "pupa" }, ["pupa"]],
    ];
    const found: string[] = [];
    for (const asset of BEETLES) {
      await drawn({ asset });
      for (const facing of ["right", "left"]) {
        for (const view of ["side", "above"]) {
          for (const [props, parts] of looks) {
            if (view === "above" && props["stage"] !== undefined) {
              continue;
            }
            for (const part of parts) {
              const scene: Scene = {
                name: "t",
                nodes: [
                  {
                    id: "n",
                    use: "Insect",
                    props: { asset, facing, view, ...props },
                  },
                  {
                    id: "c",
                    use: "Callouts",
                    props: { labels: [{ to: `n.${part}`, text: part }] },
                  },
                ],
                params: {},
                camera: {},
              };
              const f = evaluateScene(scene, STANDARD_COMPONENTS, shaper, {
                assets: PINS,
              });
              // The markings of elytra are on them.
              const made = { elytra: ["pattern"] };
              found.push(
                ...misnamed(f, "c", "n", [part], made).map(
                  (m) =>
                    `${asset} ${facing} ${view} ${JSON.stringify(props)} ${m}`,
                ),
              );
            }
          }
        }
      }
    }
    assert.deepEqual(found, []);
  });
});

void suite("an insect's jump and its song", () => {
  const JUMPERS = ["desert_locust", "common_field_grasshopper", "cat_flea"];
  const boxOf = (f: Frame, parts: readonly string[]) => {
    const bs = f.marks
      .filter((m) => m.key.split("/").some((k) => parts.includes(k)))
      .map(markBox);
    return {
      x:
        (Math.min(...bs.map((b) => b.x0)) + Math.max(...bs.map((b) => b.x1))) /
        2,
      y0: Math.min(...bs.map((b) => b.y0)),
      y1: Math.max(...bs.map((b) => b.y1)),
    };
  };

  void test("is drawn back slowly and let go at once, at rest on whole counts", () => {
    assert.equal(jumpAt(0), STANDING);
    assert.equal(jumpAt(3), STANDING);
    const at = (n: number) => jumpAt(n / 1000);
    const steps = Array.from({ length: 1000 }, (_, i) => i);
    const drawing = steps.filter((i) => at(i).load > 0 && i < 500).length;
    const pushing = steps.filter((i) => at(i).push > 0 && at(i).air === 0);
    assert.ok(drawing > 5 * pushing.length, `${drawing} ${pushing.length}`);
    for (const i of steps.slice(1)) {
      const [a, b] = [at(i - 1), at(i)];
      // The spring only fills until it is let go, the legs held shut.
      if (i < 500) {
        assert.ok(b.load >= a.load && b.push === 0, `${i}`);
      }
      // Nothing jumps from one place to another.
      for (const k of ["bent", "load", "air", "landing"] as const) {
        // The legs take up a landing about as fast as they let go.
        const most = k === "load" || k === "landing" ? 0.05 : 0.02;
        assert.ok(
          Math.abs(b[k] - a[k]) < most || (k === "bent" && i === 560),
          `${k} ${i}`,
        );
      }
    }
    assert.equal(chirpAt(2).raised, 0);
    assert.equal(chirpAt(2).stroke, 0);
  });

  void test("the hind feet stay on the ground until they leave it", async () => {
    for (const asset of JUMPERS) {
      const rest = await drawn({ asset });
      assert.deepEqual(draw({ asset, hop: 2 }).marks, rest.marks, asset);
      const ground = boxOf(rest, ["foreleg"]).y0;
      const tall = boxOf(rest, ["abdomen"]).y1 - ground;
      const foot = (hop: number) =>
        boxOf(draw({ asset, hop }), ["hindleg"]).y0 - ground;
      // Drawn in under the body as they fold, then planted where they are.
      for (const hop of [0.2, 0.3, 0.49, 0.52, 0.54, 0.559]) {
        assert.ok(
          Math.abs(foot(hop) - foot(0.14)) < 0.02 * tall,
          `${asset} ${hop} ${foot(hop)} ${foot(0.14)} ${tall}`,
        );
      }
      assert.ok(foot(0.7) > 0.25 * tall, `${asset} ${foot(0.7)}`);
      // Held, only the spring moves; let go, the body is up at once.
      const body = (hop: number) => boxOf(draw({ asset, hop }), ["abdomen"]).y0;
      assert.ok(Math.abs(body(0.49) - body(0.2)) < 1e-6, asset);
      assert.ok(body(0.56) - body(0.49) > 0.3 * tall, asset);
    }
  });

  void test("keeps one box through a jump and a song, so nothing else moves", () => {
    const bounds = (p: object) =>
      Insect.bounds!(Insect.props.parse(p), {} as RenderContext);
    for (const view of ["side", "above"]) {
      for (const build of [
        GRASSHOPPER,
        { abdomen: "deep", jumps: "hip", combs: true },
      ]) {
        const still = bounds({ ...build, view });
        for (const hop of [0.14, 0.4, 0.53, 0.56, 0.7, 0.9, 1]) {
          assert.deepEqual(bounds({ ...build, view, hop }), still);
        }
        const [x0, y0, x1, y1] = still as readonly number[];
        const moments: object[] = Array.from({ length: 50 }, (_, i) => ({
          hop: i / 50,
        }));
        if (build === GRASSHOPPER) {
          assert.deepEqual(bounds({ ...build, view, chirp: 0.3 }), still);
          moments.push(
            ...Array.from({ length: 25 }, (_, i) => ({ chirp: i / 25 })),
          );
        }
        for (const m of moments) {
          for (const b of draw({ ...build, view, ...m }).marks.map(markBox)) {
            assert.ok(
              b.x0 >= x0! - 1e-6 &&
                b.y0 >= y0! - 1e-6 &&
                b.x1 <= x1! + 1e-6 &&
                b.y1 <= y1! + 1e-6,
              `${view} ${JSON.stringify(m)} ${JSON.stringify(b)} ${JSON.stringify(still)}`,
            );
          }
        }
      }
    }
  });

  void test("shows what stores it, and its strain, only when asked", async () => {
    for (const asset of JUMPERS) {
      await drawn({ asset });
      assert.ok(!keys(draw({ asset })).has("spring"), asset);
      const fills = (hop: number) =>
        JSON.stringify(
          draw({ asset, hop, spring: true }).marks.filter((m) =>
            m.key.split("/").includes("spring"),
          ),
        );
      assert.notEqual(fills(0.15), fills(0.48), asset);
    }
  });

  void test("refuses, in words, a jump or a song its legs are not for", () => {
    for (const [props, says] of [
      [{ hop: 1 }, /prop "hop": "hop" counts jumps, .*give "jumps"/],
      [{ spring: true }, /prop "spring": .*does not jump: give "jumps"/],
      [{ jumps: "knee", chirp: 1 }, /prop "chirp": .*does not sing so/],
      [{ sings: true }, /prop "sings": .*give "jumps": "knee" and "wings"/],
      [{ ...GRASSHOPPER, hop: 0.5, chirp: 0.5 }, /prop "hop": .*"chirp" in/],
      [
        { ...GRASSHOPPER, chirp: 0.5, mood: "flying" },
        /prop "chirp": .*leave "mood" out/,
      ],
      [
        { ...GRASSHOPPER, spring: true, view: "above" },
        /prop "spring": .*give "view": "side"/,
      ],
      [
        { jumps: "hip", hop: 1, young: CATERPILLAR, stage: "larva" },
        /prop "hop": .*only the adult/,
      ],
    ] as const) {
      const [e] = errors(draw(props));
      assert.match(e ?? "", says);
    }
  });

  void test("a label to any part of a jumper ends on that part", async () => {
    const looks: [string, Record<string, unknown>, string[]][] = [
      [
        "desert_locust",
        {},
        ["head", "antenna", "pronotum", "forewing", "hindleg", "foreleg"],
      ],
      [
        "desert_locust",
        { spring: true, hop: 0.4 },
        ["jumpMuscle", "flexor", "catch", "spring"],
      ],
      ["desert_locust", { hop: 0.7 }, ["hindleg", "forewing"]],
      ["desert_locust", { mood: "flying" }, ["hindwing", "abdomen"]],
      ["common_field_grasshopper", { chirp: 0.31 }, ["pegs", "forewing"]],
      ["cat_flea", {}, ["head", "combs", "proboscis", "abdomen", "hindleg"]],
      ["cat_flea", { spring: true, hop: 0.4 }, ["jumpMuscle", "spring"]],
    ];
    const found: string[] = [];
    for (const [asset, props, parts] of looks) {
      await drawn({ asset });
      for (const facing of ["right", "left"]) {
        for (const part of parts) {
          const scene: Scene = {
            name: "t",
            nodes: [
              { id: "n", use: "Insect", props: { asset, facing, ...props } },
              {
                id: "c",
                use: "Callouts",
                props: { labels: [{ to: `n.${part}`, text: part }] },
              },
            ],
            params: {},
            camera: {},
          };
          const f = evaluateScene(scene, STANDARD_COMPONENTS, shaper, {
            assets: PINS,
          });
          found.push(
            ...misnamed(f, "c", "n", [part], {}).map(
              (m) => `${asset} ${facing} ${JSON.stringify(props)} ${m}`,
            ),
          );
        }
      }
    }
    assert.deepEqual(found, []);
  });
});

void suite("a honey bee colony", () => {
  const BEE = { asset: "western_honey_bee" };
  const COLONY = { ...BEE, colony: true };

  /** The box round the marks under a keyed part. */
  const extent = (f: Frame, part: string) => {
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

  void test("its castes are to scale, the queen longer, the drone larger", async () => {
    const long = (f: Frame) => extent(f, "head").x1 - extent(f, "abdomen").x0;
    const worker = await drawn(BEE);
    const queen = await drawn({ ...BEE, caste: "queen" });
    const drone = await drawn({ ...BEE, caste: "drone" });
    // Workers 10 to 15 mm, queens 18 to 20 and drones 15 to 17.
    assert.ok(Math.abs(long(queen) / long(worker) - 19 / 12.5) < 0.05);
    assert.ok(Math.abs(long(drone) / long(worker) - 16 / 12.5) < 0.05);
    // The queen's head is a worker's; a drone's eyes are twice as large.
    const wide = (f: Frame, k: string) => extent(f, k).x1 - extent(f, k).x0;
    assert.ok(Math.abs(wide(queen, "head") / wide(worker, "head") - 1) < 0.03);
    assert.ok(
      Math.abs(wide(drone, "eye") / wide(worker, "eye") - 2) < 0.15,
      `${wide(drone, "eye") / wide(worker, "eye")}`,
    );
    // Its sting shows as it rears; a drone has none.
    const rears = async (caste: string) =>
      keys(await drawn({ ...BEE, caste, mood: "defensive" })).has("sting");
    assert.ok((await rears("queen")) && !(await rears("drone")));
  });

  void test("refuses, in words, a colony of an insect that keeps none", async () => {
    for (const [props, prop, says] of [
      [{ asset: "red_wood_ant", caste: "queen" }, "caste", /lives in a hive/],
      [{ asset: "red_wood_ant", colony: true }, "colony", /lives in a hive/],
      [{ ...BEE, honey: 0.5 }, "honey", /give "colony": true/],
      [{ ...BEE, lay: 0.5 }, "lay", /give "colony": true/],
      [{ ...COLONY, caste: "drone" }, "caste", /every caste/],
      [{ ...COLONY, stride: 1 }, "stride", /count "honey" or "lay"/],
      [{ ...COLONY, stage: "larva" }, "stage", /leave "stage" out/],
    ] as const) {
      const e = errors(await drawn(props));
      assert.equal(e.length, 1, `${prop} ${e.join(" ")}`);
      assert.match(e[0]!, new RegExp(`"${prop}"`));
      assert.match(e[0]!, says);
    }
  });

  void test("draws the comb and every bee inside its box at every moment", async () => {
    for (const at of [
      {},
      { honey: 0.13 },
      { honey: 0.3 },
      { honey: 0.6, lay: 0.45 },
      { honey: 1, lay: 1 },
    ]) {
      const f = await drawn({ ...COLONY, ...at });
      assert.deepEqual(errors(f), [], JSON.stringify(at));
      const [x0, y0, x1, y1] = box(f);
      for (const m of f.marks.filter((m) => m.node === "n")) {
        const b = markBox(m);
        assert.ok(
          b.x0 >= x0! - 1e-6 &&
            b.x1 <= x1! + 1e-6 &&
            b.y0 >= y0! - 1e-6 &&
            b.y1 <= y1! + 1e-6,
          `${JSON.stringify(at)} ${m.key}`,
        );
      }
      for (const k of [
        "honeycomb",
        "queen",
        "drone",
        "nurse",
        "forager",
        "fanner",
        "cappedBrood",
        "droneCells",
      ]) {
        assert.ok(keys(f).has(k), k);
      }
    }
  });

  void test("passes the nectar mouth to mouth, into the cell, and caps it", async () => {
    const at = async (honey: number) => {
      const f = await drawn({ ...COLONY, honey });
      return { f, a: f.nodes.get("n")!.anchors };
    };
    const near = (p: Vec, q: Vec, d: number) =>
      Math.hypot(p[0] - q[0], p[1] - q[1]) < d;
    const start = await at(0.03);
    assert.ok(within(start.f, "forager", start.a["nectarDrop"]!));
    const met = await at(0.23);
    assert.ok(within(met.f, "receiver", met.a["nectarDrop"]!, 0.05));
    const put = await at(0.399);
    assert.ok(near(put.a["nectarDrop"]!, put.a["storeCell"]!, 0.05));
    assert.equal((await at(0.45)).a["nectarDrop"], undefined);
    // It thickens as it is fanned, and only then is it capped.
    assert.ok(keys((await at(0.6)).f).has("water"));
    assert.ok(!keys((await at(0.6)).f).has("waxCap"));
    assert.ok(keys((await at(1)).f).has("waxCap"));
    assert.ok(!keys((await at(1)).f).has("water"));
  });

  void test("the queen lays a fertilized egg in a worker cell, then one not in a drone cell", async () => {
    // Each laid as her abdomen is in its cell; done, she walks on.
    const first = await drawn({ ...COLONY, lay: 0.15 });
    const a = first.nodes.get("n")!.anchors;
    assert.ok(within(first, "queen", a["fertilizedEgg"]!));
    assert.equal(a["unfertilizedEgg"], undefined);
    const second = await drawn({ ...COLONY, lay: 0.67 });
    const c = second.nodes.get("n")!.anchors;
    assert.ok(within(second, "queen", c["unfertilizedEgg"]!));
    assert.ok(!within(second, "queen", c["fertilizedEgg"]!));
    const both = await drawn({ ...COLONY, lay: 1 });
    const b = both.nodes.get("n")!.anchors;
    assert.ok(!within(both, "queen", b["unfertilizedEgg"]!));
    // The drone cell is the larger, as its egg's cell is.
    assert.ok(within(both, "droneEggCell", b["unfertilizedEgg"]!));
    assert.ok(within(both, "workerEggCell", b["fertilizedEgg"]!));
    const w = extent(both, "workerEggCell");
    const d = extent(both, "droneEggCell");
    assert.ok(Math.abs((d.x1 - d.x0) / (w.x1 - w.x0) - 6.3 / 5.3) < 0.03);
  });

  void test("names a part only when it is drawn, and says what draws it", async () => {
    const said = async (props: Record<string, unknown>, part: string) => {
      const scene: Scene = {
        name: "t",
        nodes: [
          { id: "n", use: "Insect", props },
          {
            id: "c",
            use: "Callouts",
            props: { labels: [{ to: `n.${part}`, text: part }] },
          },
        ],
        params: {},
        camera: {},
      };
      await evaluateScene(scene, STANDARD_COMPONENTS, shaper, {
        assets: PINS,
      }).pending;
      return errors(
        evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets: PINS }),
      );
    };
    for (const [props, part, says] of [
      [BEE, "queen", /give "colony": true/],
      [BEE, "nectarDrop", /give "colony": true/],
      [COLONY, "nectarDrop", /"honey" runs from 0/],
      [COLONY, "fertilizedEgg", /give "lay" past it/],
      [{ ...COLONY, lay: 0.3 }, "unfertilizedEgg", /give "lay" past it/],
      [COLONY, "head", /name a bee/],
    ] as const) {
      const e = await said(props, part);
      assert.equal(e.length, 1, `${part} ${e.join(" ")}`);
      assert.match(e[0]!, new RegExp(`"n\\.${part}" is not drawn now`));
      assert.match(e[0]!, says);
    }
  });

  void test("a label to any part of it ends on that part", async () => {
    const looks: [Record<string, unknown>, string[]][] = [
      [
        {},
        [
          "cappedHoney",
          "nectar",
          "pollen",
          "broodEggs",
          "broodLarvae",
          "cappedBrood",
          "droneCells",
          "storeCell",
          "queen",
          "drone",
          "nurse",
          "builder",
          "receiver",
          "forager",
          "fanner",
        ],
      ],
      [
        { honey: 0.15, lay: 1 },
        ["nectarDrop", "fertilizedEgg", "unfertilizedEgg"],
      ],
    ];
    const found: string[] = [];
    for (const [props, parts] of looks) {
      await drawn({ ...COLONY, ...props });
      for (const facing of ["right", "left"]) {
        // Turned, the anchors are mirrored as the drawing is: a few show it.
        for (const part of facing === "right" ? parts : parts.slice(0, 2)) {
          const scene: Scene = {
            name: "t",
            nodes: [
              {
                id: "n",
                use: "Insect",
                props: { ...COLONY, facing, ...props },
              },
              {
                id: "c",
                use: "Callouts",
                props: { labels: [{ to: `n.${part}`, text: part }] },
              },
            ],
            params: {},
            camera: {},
          };
          const f = evaluateScene(scene, STANDARD_COMPONENTS, shaper, {
            assets: PINS,
          });
          found.push(
            ...misnamed(f, "c", "n", [part], {}).map(
              (m) => `${facing} ${JSON.stringify(props)} ${m}`,
            ),
          );
        }
      }
    }
    assert.deepEqual(found, []);
  });

  void test("draws each close view and all in it inside its box at every moment", async () => {
    for (const at of [
      { close: "honey" },
      { close: "honey", honey: 0.15 },
      { close: "honey", honey: 0.37 },
      { close: "honey", honey: 0.62 },
      { close: "honey", honey: 1 },
      ...[0, 0.1, 0.2, 0.3, 0.42, 0.53, 0.6, 0.7, 0.8, 0.9, 1].map((lay) => ({
        close: "lay",
        lay,
      })),
    ]) {
      const f = await drawn({ ...COLONY, ...at });
      assert.deepEqual(errors(f), [], JSON.stringify(at));
      const [x0, y0, x1, y1] = box(f);
      for (const m of f.marks.filter((m) => m.node === "n")) {
        const b = markBox(m);
        assert.ok(
          b.x0 >= x0! - 1e-6 &&
            b.x1 <= x1! + 1e-6 &&
            b.y0 >= y0! - 1e-6 &&
            b.y1 <= y1! + 1e-6,
          `${JSON.stringify(at)} ${m.key}`,
        );
      }
      const shown =
        at.close === "honey"
          ? ["honeycomb", "storeCell", "forager", "receiver", "fanner"]
          : ["honeycomb", "queen", "workerEggCell", "droneEggCell"];
      for (const k of shown) {
        assert.ok(keys(f).has(k), `${JSON.stringify(at)} ${k}`);
      }
      // Up close, only the bees at that work.
      for (const k of at.close === "honey" ? ["queen", "nurse"] : ["forager"]) {
        assert.ok(!keys(f).has(k), `${JSON.stringify(at)} ${k}`);
      }
    }
  });

  void test("up close, the drop passes, fills the cell, deepens as it is fanned, and is capped", async () => {
    const HONEY = { ...COLONY, close: "honey" };
    const at = async (honey: number) => {
      const f = await drawn({ ...HONEY, honey });
      return { f, a: f.nodes.get("n")!.anchors };
    };
    const start = await at(0.03);
    assert.ok(within(start.f, "forager", start.a["nectarDrop"]!));
    const met = await at(0.23);
    assert.ok(within(met.f, "receiver", met.a["nectarDrop"]!, 0.1));
    // Drawn large: the drop is a fifth of a bee's width or more.
    const d = extent(met.f, "nectarDrop");
    const bee = extent(met.f, "forager");
    assert.ok(
      d.x1 - d.x0 > 0.2 * Math.min(bee.x1 - bee.x0, bee.y1 - bee.y0) * 0.5,
    );
    const color = (f: Frame) =>
      f.marks.find((m) => m.key.split("/").includes("storedNectar"))!.fill;
    const thin = color((await at(0.47)).f);
    const thick = color((await at(0.79)).f);
    assert.notEqual(thin, thick);
    // Its wings beat as it fans.
    const wings = (f: Frame) =>
      JSON.stringify(
        f.marks
          .filter((m) => m.key.includes("fanner") && m.key.includes("wing"))
          .map(markBox),
      );
    assert.notEqual(wings((await at(0.5)).f), wings((await at(0.53)).f));
    assert.ok(keys((await at(1)).f).has("waxCap"));
  });

  void test("up close, the queen lays an egg standing in each of two cells", async () => {
    const LAY = { ...COLONY, close: "lay" };
    const first = await drawn({ ...LAY, lay: 0.1 });
    assert.ok(!keys(first).has("fertilizedEgg"));
    const one = await drawn({ ...LAY, lay: 0.3 });
    const egg = extent(one, "fertilizedEgg");
    // It stands on its small end: taller than wide.
    assert.ok(egg.y1 - egg.y0 > 2.5 * (egg.x1 - egg.x0));
    assert.ok(!keys(one).has("unfertilizedEgg"));
    const both = await drawn({ ...LAY, lay: 1 });
    const a = both.nodes.get("n")!.anchors;
    assert.ok(within(both, "workerEggCell", a["fertilizedEgg"]!));
    assert.ok(within(both, "droneEggCell", a["unfertilizedEgg"]!));
    const w = extent(both, "workerEggCell");
    const dr = extent(both, "droneEggCell");
    assert.ok(Math.abs((dr.x1 - dr.x0) / (w.x1 - w.x0) - 6.3 / 5.3) < 0.03);
    // As she lays, her abdomen is in the cell.
    const laying = await drawn({ ...LAY, lay: 0.62 });
    const ab = extent(laying, "abdomen");
    const cell = extent(laying, "droneEggCell");
    assert.ok(ab.y0 < cell.y1 - 0.5 * (cell.y1 - cell.y0));
  });

  void test("up close, the queen's lowest foot is on the rims at every moment", async () => {
    for (let i = 0; i <= 40; i++) {
      const lay = i / 40;
      const f = await drawn({ ...COLONY, close: "lay", lay });
      const rim = extent(f, "honeycomb").y1;
      const feet = f.marks
        .filter((m) => {
          const k = m.key.split("/");
          return (
            k.includes("queen") && (k.includes("tarsus") || k.includes("claw"))
          );
        })
        .map(markBox);
      const lowest = Math.min(...feet.map((b) => b.y0));
      assert.ok(Math.abs(lowest - rim) < 0.15, `lay ${lay}: ${lowest - rim}`);
    }
  });

  void test("refuses a close view it can't draw, and names only what it shows", async () => {
    for (const [props, prop, says] of [
      [{ ...BEE, close: "honey" }, "close", /give "colony": true/],
      [{ ...COLONY, close: "honey", lay: 0.5 }, "lay", /give "close": "lay"/],
      [
        { ...COLONY, close: "lay", honey: 0.5 },
        "honey",
        /give "close": "honey"/,
      ],
      [{ ...COLONY, close: "lantern" }, "close", /"honey" or "lay"/],
    ] as const) {
      const e = errors(await drawn(props));
      assert.equal(e.length, 1, `${prop} ${e.join(" ")}`);
      assert.match(e[0]!, new RegExp(`"${prop}"`));
      assert.match(e[0]!, says);
    }
    const said = async (props: Record<string, unknown>, part: string) => {
      const scene: Scene = {
        name: "t",
        nodes: [
          { id: "n", use: "Insect", props },
          {
            id: "c",
            use: "Callouts",
            props: { labels: [{ to: `n.${part}`, text: part }] },
          },
        ],
        params: {},
        camera: {},
      };
      await evaluateScene(scene, STANDARD_COMPONENTS, shaper, {
        assets: PINS,
      }).pending;
      return evaluateScene(scene, STANDARD_COMPONENTS, shaper, {
        assets: PINS,
      });
    };
    for (const [props, part, says] of [
      [{ ...COLONY, close: "honey" }, "queen", /give "close": "lay"/],
      [{ ...COLONY, close: "honey" }, "fertilizedEgg", /give "close": "lay"/],
      [{ ...COLONY, close: "lay" }, "storeCell", /give "close": "honey"/],
      [{ ...COLONY, close: "lay" }, "fertilizedEgg", /give "lay" past it/],
    ] as const) {
      const e = errors(await said(props, part));
      assert.equal(e.length, 1, `${part} ${e.join(" ")}`);
      assert.match(e[0]!, says);
    }
    // And a label to what it shows ends on it.
    const found: string[] = [];
    for (const [props, parts] of [
      [
        { close: "honey", honey: 0.15 },
        ["storeCell", "forager", "receiver", "fanner", "nectarDrop"],
      ],
      [{ close: "lay", lay: 1 }, ["queen", "fertilizedEgg", "unfertilizedEgg"]],
    ] as const) {
      for (const part of parts) {
        const f = await said({ ...COLONY, ...props }, part);
        found.push(
          ...misnamed(f, "c", "n", [part], {}).map(
            (m) => `${JSON.stringify(props)} ${m}`,
          ),
        );
      }
    }
    assert.deepEqual(found, []);
  });
});

void suite("pollen in an insect's hair", () => {
  const BEE = { asset: "western_honey_bee", mood: "flying" };
  const grains = (f: Frame) =>
    f.marks.filter((m) => m.key.split("/").includes("pollenGrains"));

  void test("dusted catches more grains as it goes from 0 to 1, on its thorax and abdomen", async () => {
    const none = await drawn(BEE);
    assert.equal(grains(none).length, 0);
    const some = await drawn({ ...BEE, dusted: 0.3 });
    const all = await drawn({ ...BEE, dusted: 1 });
    assert.deepEqual(errors(all), []);
    assert.ok(grains(some).length > 0);
    assert.ok(grains(all).length > grains(some).length);
    // Each a millimeter or so across on a bee 12.5 mm long, drawn 2.
    for (const m of grains(all)) {
      const b = markBox(m);
      assert.ok(b.x1 - b.x0 < 0.2 && b.x1 - b.x0 > 0.08);
    }
    // Never off the body: inside the box of its thorax and abdomen.
    const body = all.marks
      .filter((m) => /(^|\/)(thorax|abdomen)(\/|$)/.test(m.key))
      .map(markBox);
    const x0 = Math.min(...body.map((b) => b.x0));
    const x1 = Math.max(...body.map((b) => b.x1));
    for (const m of grains(all)) {
      const b = markBox(m);
      assert.ok(b.x0 > x0 - 0.15 && b.x1 < x1 + 0.15);
    }
  });

  void test("refuses dusted out of its range, and names pollenGrains only while drawn", async () => {
    const e = errors(await drawn({ ...BEE, dusted: 2 }));
    assert.equal(e.length, 1);
    assert.match(e[0]!, /"dusted"/);
    const said = async (props: Record<string, unknown>) => {
      const scene: Scene = {
        name: "t",
        nodes: [
          { id: "n", use: "Insect", props },
          {
            id: "c",
            use: "Callouts",
            props: { labels: [{ to: "n.pollenGrains", text: "pollen" }] },
          },
        ],
        params: {},
        camera: {},
      };
      const o = { assets: PINS };
      await evaluateScene(scene, STANDARD_COMPONENTS, shaper, o).pending;
      return errors(evaluateScene(scene, STANDARD_COMPONENTS, shaper, o));
    };
    assert.match((await said(BEE)).join(" "), /give "dusted"/);
    assert.deepEqual(await said({ ...BEE, dusted: 1 }), []);
  });
});
