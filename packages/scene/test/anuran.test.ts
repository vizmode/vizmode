import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { lostOnGround } from "./ground.ts";
import {
  ANURAN_SPAWNS,
  anuranBuild,
  drawAnuran,
  growthOf,
  pinnedHindLeg,
  stageNumber,
} from "../src/anuran.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { ASSET_PROPS, assetNames, encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import type { Frame } from "../src/mark.ts";
import { exactMarkBox, formatIssue, markBox } from "../src/mark.ts";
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

const shaper = await testShaper();

const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);

const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const FROGS = [
  "american_bullfrog",
  "common_toad",
  "red_eyed_tree_frog",
  "african_clawed_frog",
  "strawberry_poison_frog",
];

const PINS: AssetTable = Object.fromEntries(
  [...FROGS, "orca"].map((n) => [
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

function draw(
  props: Record<string, unknown>,
  blend?: { from: Record<string, unknown>; t: number },
): Frame {
  const scene: Scene = {
    name: "t",
    nodes: [{ id: "n", use: "Anuran", props }],
    params: {},
    camera: {},
  };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper, {
    assets: PINS,
    ...(blend === undefined ? {} : { blend: new Map([["n", blend]]) }),
  });
}

async function drawn(props: Record<string, unknown>): Promise<Frame> {
  await draw(props).pending;
  return draw(props);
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

/** The drawing, its box and anchors, as one comparable value. */
function drawing(f: Frame): string {
  const n = f.nodes.get("n")!;
  return JSON.stringify({ marks: f.marks, box: n.box, anchors: n.anchors });
}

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

void suite("Anuran", () => {
  void test("its eye, mouth and throat anchors sit on the near side, where they are drawn", () => {
    for (const asset of FROGS) {
      for (const facing of ["right", "left"]) {
        for (const mood of ["calm", "calling"]) {
          const f = draw({ asset, facing, mood });
          const what = `${asset} ${facing} ${mood}`;
          assert.ok(within(f, "eye", anchor(f, "eye")), what);
          assert.ok(within(f, "head", anchor(f, "mouth"), 0.01), what);
          // The throat is named only where it is drawn: the African
          // clawed frog has no vocal sac drawn.
          const throat = f.nodes.get("n")!.anchors["throat"];
          assert.equal(throat !== undefined, keys(f).has("throat"), what);
          if (throat !== undefined) {
            assert.ok(within(f, "head", throat, 0.02), what);
          }
          // The head anchor is the head's top: above the mouth.
          assert.ok(anchor(f, "head")[1] > anchor(f, "mouth")[1], what);
        }
      }
    }
  });

  void test("names a part only from the stage it grows at", async () => {
    const label = (props: Record<string, unknown>, part: string): Frame =>
      evaluateScene(
        {
          name: "t",
          nodes: [
            { id: "n", use: "Anuran", props },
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
    const toad = { asset: "common_toad" };
    // A spawn has none of a frog's parts.
    for (const part of ["eye", "head", "tail", "foot", "hand"]) {
      await refused({ ...toad, stage: "egg" }, part, /a spawn of eggs/);
    }
    await refused({ ...toad, stage: "egg" }, "eye", /"stage" 1 \("tadpole"\)/);
    // A tadpole's legs come one pair at a time.
    await refused({ ...toad, stage: "tadpole" }, "foot", /hind legs/);
    await refused({ ...toad, stage: "tadpole" }, "hand", /"stage" 2\.5/);
    await refused({ ...toad, stage: "hindlegs" }, "hand", /stage is 2 here/);
    assert.deepEqual(await named({ ...toad, stage: "hindlegs" }, "foot"), []);
    assert.deepEqual(await named({ ...toad, stage: "tadpole" }, "tail"), []);
    assert.deepEqual(await named({ ...toad, stage: "froglet" }, "hand"), []);
    // A frog's tail, absorbed, is named at the vent.
    assert.deepEqual(await named(toad, "tail"), []);
  });

  void test("draws a frog's parts at every stage, each keyed by its plain name", () => {
    const builds = [
      { fold: true, markings: "spots", mood: "calling" },
      { skin: "warty", parotoids: true, mood: "defensive" },
      {
        lateralLine: true,
        claws: true,
        aquatic: true,
        markings: "bars",
        hop: 0,
        swim: 0.4,
      },
      { toes: "pads", webbing: "half", hop: 0.5, flank: "#3a68b4" },
      { view: "above" },
      { shoot: 0.42 },
      { stage: "tadpole" },
      { stage: 1.6, view: "above" },
      { stage: "egg", spawn: "clutch" },
      { stage: "egg", spawn: "strings" },
      { section: true },
    ];
    const k = new Set(builds.flatMap((b) => [...keys(draw(b))]));
    for (const [part] of PLAN_PARTS.Anuran!) {
      assert.ok(k.has(part), part);
    }
    for (const b of builds) {
      assert.deepEqual(errors(draw(b)), [], JSON.stringify(b));
    }
    const f = draw({});
    for (const a of [
      "nose",
      "mouth",
      "eye",
      "head",
      "back",
      "throat",
      "hand",
      "foot",
      "tail",
    ]) {
      assert.ok(anchor(f, a) !== undefined, a);
    }
  });

  void test("its options draw what varies across frogs", () => {
    const plain = keys(draw({}));
    for (const k of [
      "warts",
      "parotoid",
      "fold",
      "lateralLine",
      "pads",
      "claws",
      "pattern",
      "tail",
      "gills",
    ]) {
      assert.ok(!plain.has(k), k);
    }
    // A throat sac by default; none for a frog without one, and a pair
    // at the corners of the mouth.
    assert.ok(keys(draw({ mood: "calling" })).has("vocalSac"));
    assert.ok(
      !keys(draw({ mood: "calling", vocalSac: "none" })).has("vocalSac"),
    );
    // No eardrum is drawn when the frog has none to see.
    assert.ok(plain.has("tympanum"));
    assert.ok(!keys(draw({ proportions: { tympanum: 0 } })).has("tympanum"));
    // Webbing shows where the foot's face is turned to the viewer: from
    // above, and mid-jump, never under a foot flat on the ground.
    assert.ok(!plain.has("web"));
    assert.ok(keys(draw({ view: "above" })).has("web"));
    assert.ok(!keys(draw({ view: "above", webbing: "none" })).has("web"));
    // Each spawn lays its count of eggs.
    for (const [spawn, n] of [
      ["clump", 7],
      ["film", 9],
      ["strings", 11],
      ["single", 1],
      ["clutch", 5],
    ] as const) {
      const eggs = [...keys(draw({ stage: "egg", spawn, eggs: n }))].filter(
        (k) => /^e\d+$/.test(k),
      );
      assert.equal(eggs.length, n, spawn);
    }
    // An aquatic frog floats at rest, its legs spread behind it, lower
    // than a frog sitting up on land.
    assert.ok(
      anchor(draw({ aquatic: true }), "foot")[0] <
        anchor(draw({}), "foot")[0] - 0.1,
    );
  });

  void test("it hops and swims by counts, at rest on whole counts", () => {
    const rest = draw({});
    assert.equal(drawing(draw({ hop: 3 })), drawing(rest));
    const push = draw({ hop: 3.3 });
    const air = draw({ hop: 3.56 });
    // At the push the body has risen; in the air the hind foot is lifted
    // off the ground and reaches back, the legs straight.
    assert.ok(anchor(push, "back")[1] > anchor(rest, "back")[1] + 0.05);
    assert.ok(anchor(air, "foot")[1] > anchor(rest, "foot")[1] + 0.05);
    assert.ok(anchor(air, "foot")[0] < anchor(rest, "foot")[0] - 0.2);
    assert.deepEqual(marks(draw({ hop: 3.9 })), marks(rest));
    // A frog in the water kicks both hind legs back.
    const water = { mood: "swimming" };
    const still = draw(water);
    assert.equal(drawing(draw({ ...water, swim: 2 })), drawing(still));
    const kick = draw({ ...water, swim: 2.5 });
    assert.ok(anchor(kick, "foot")[0] < anchor(still, "foot")[0] - 0.1);
    // A tadpole's tail beats side to side, at rest on whole counts.
    const tad = { stage: "tadpole" };
    assert.equal(drawing(draw({ ...tad, swim: 1 })), drawing(draw(tad)));
    const beat = (s: number) =>
      anchor(draw({ ...tad, swim: s }), "tail")[1] -
      anchor(draw(tad), "tail")[1];
    assert.ok(
      Math.abs(beat(1.25)) > 0.01 && Math.abs(beat(1.75)) > 0.01,
      `${beat(1.25)} ${beat(1.75)}`,
    );
    assert.ok(Math.sign(beat(1.25)) !== Math.sign(beat(1.75)));
    // The vocal sac swells with each call and empties between.
    const call = (c: number) =>
      draw({ mood: "calling", call: c })
        .marks.filter((m) => m.key.includes("vocalSac"))
        .map(markBox);
    const width = (c: number) => {
      const b = call(c)[0]!;
      return b.x1 - b.x0;
    };
    assert.ok(width(1.5) > width(1) * 1.2, `${width(1)} ${width(1.5)}`);
    assert.equal(width(2), width(1));
  });

  void test("each mood changes the body as a frog's does, and a number given wins", () => {
    const calm = draw({});
    const alert = draw({ mood: "alert" });
    const defensive = draw({ mood: "defensive" });
    const calling = draw({ mood: "calling" });
    const y = (f: Frame, a: string) => anchor(f, a)[1];
    // Alert sits up, the head raised.
    assert.ok(y(alert, "head") > y(calm, "head") + 0.05);
    // Defensive raises the hindquarters and lowers the head.
    assert.ok(y(defensive, "back") > y(calm, "back") + 0.05);
    assert.ok(
      y(defensive, "nose") - y(defensive, "back") <
        y(calm, "nose") - y(calm, "back") - 0.1,
    );
    // Calling fills the sac under the throat.
    const sac = calling.marks
      .filter((m) => m.key.includes("vocalSac"))
      .map(markBox)[0]!;
    assert.ok(sac.y1 < y(calling, "eye"));
    // The layout box holds whatever the mood, gait or stage.
    for (const f of [
      alert,
      defensive,
      calling,
      draw({ mood: "swimming" }),
      draw({ hop: 0.5 }),
      draw({ stage: "tadpole" }),
    ]) {
      assert.deepEqual(box(f), box(calm));
    }
    // A number given wins over the mood's.
    assert.equal(
      drawing(draw({ mood: "alert", rise: 0, tilt: 0 })),
      drawing(calm),
    );
  });

  void test("its stages run egg to adult: named, numbered and interpolated", () => {
    for (const [i, name] of [
      "egg",
      "tadpole",
      "hindlegs",
      "froglet",
      "adult",
    ].entries()) {
      assert.equal(stageNumber(name), i);
      assert.equal(drawing(draw({ stage: name })), drawing(draw({ stage: i })));
    }
    // Gills first, then none; hind legs grow before the forelegs break
    // out; the tail is absorbed after.
    const g = (s: number) => growthOf(s);
    assert.ok(g(1).gills === 1 && g(1.5).gills === 0);
    assert.ok(g(2).hind > 0.5 && !g(2).fore && g(2.6).fore);
    assert.ok(
      g(2.4).tail === 1 && g(3).tail > 0 && g(3).tail < 1 && g(3.5).tail === 0,
    );
    // Hatching, at 1, is a cut; after it, nothing jumps.
    for (let s = 1; s <= 4; s += 0.05) {
      for (const k of [
        "gills",
        "hind",
        "tail",
        "meta",
        "adult",
        "water",
      ] as const) {
        const d = g(s + 0.05)[k] - g(s)[k];
        assert.ok(Math.abs(d) < 0.35, `${k} jumps at ${s.toFixed(2)}`);
      }
    }
    const parts = (s: number) => keys(draw({ stage: s }));
    assert.ok(parts(0).has("spawn") && !parts(0).has("body"));
    assert.ok(
      parts(1).has("gills") && parts(1).has("tail") && !parts(1).has("hindleg"),
    );
    assert.ok(parts(2).has("hindleg") && !parts(2).has("foreleg"));
    assert.ok(parts(3).has("foreleg") && parts(3).has("tail"));
    assert.ok(!parts(4).has("tail") && !parts(4).has("gills"));
    // A set from one stage to another draws each stage between, by key.
    assert.equal(
      drawing(
        draw({ stage: "froglet" }, { from: { stage: "hindlegs" }, t: 0.5 }),
      ),
      drawing(draw({ stage: 2.5 })),
    );
    assert.equal(
      drawing(draw({ stage: 4 }, { from: { stage: "tadpole" }, t: 0.25 })),
      drawing(draw({ stage: 1.75 })),
    );
  });

  void test("a spawn's embryos grow inside eggs kept apart from stage, as drawn afresh", () => {
    for (const spawn of ANURAN_SPAWNS) {
      for (const view of ["side", "above"]) {
        for (let i = 0; i < 20; i++) {
          const props = { spawn, view, stage: i / 20 };
          const f = draw(props);
          assert.deepEqual(errors(f), []);
          assert.equal(
            JSON.stringify(f.renders!.get("n")![0]!.drawing),
            JSON.stringify(drawAnuran(anuranBuild(props))),
            JSON.stringify(props),
          );
        }
      }
    }
  });

  void test("facing left mirrors it", () => {
    for (const props of [
      { mood: "alert" },
      { stage: "tadpole" },
      { view: "above" },
    ]) {
      const right = draw(props);
      const left = draw({ ...props, facing: "left" });
      for (const k of [
        "nose",
        "eye",
        "mouth",
        "head",
        "back",
        "foot",
        "tail",
      ]) {
        // A tadpole's legs not grown yet have no anchor either way.
        if (right.nodes.get("n")!.anchors[k] === undefined) {
          assert.equal(left.nodes.get("n")!.anchors[k], undefined);
          continue;
        }
        const a = anchor(right, k);
        const b = anchor(left, k);
        assert.ok(
          Math.abs(a[0] + b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9,
          `${JSON.stringify(props)} ${k}`,
        );
      }
    }
  });

  void test("refuses in words, naming the prop", () => {
    let [e] = errors(draw({ mood: "angry" }));
    assert.match(
      e!,
      /^node "n": prop "mood": there is no mood "angry".*an Anuran's moods are calm, alert, calling, defensive, swimming/,
    );
    [e] = errors(draw({ mood: "caling" }));
    assert.match(e!, /did you mean "calling"/);
    [e] = errors(draw({ stage: "tadpole", mood: "calling" }));
    assert.match(
      e!,
      /prop "mood": a tadpole has no mood "calling": it is calm or swimming until it is a froglet/,
    );
    [e] = errors(draw({ aquatic: true, mood: "defensive" }));
    assert.match(e!, /prop "mood": "defensive" is a frog on land puffed up/);
    [e] = errors(draw({ stage: "tadpole", hop: 1 }));
    assert.match(
      e!,
      /prop "hop": "hop" counts jumps, and a tadpole has no legs to jump on/,
    );
    [e] = errors(draw({ mood: "swimming", hop: 1 }));
    assert.match(
      e!,
      /prop "hop": "hop" counts jumps on land, and this frog is in the water: count "swim" instead/,
    );
    [e] = errors(draw({ swim: 1 }));
    assert.match(
      e!,
      /prop "swim": "swim" counts kicks in the water, and this frog is on land: give "mood": "swimming"/,
    );
    [e] = errors(draw({ stage: "egg", swim: 1 }));
    assert.match(
      e!,
      /prop "swim": "swim" counts kicks or tail beats, and eggs do not swim/,
    );
    [e] = errors(draw({ call: 1 }));
    assert.match(
      e!,
      /prop "call": "call" counts calls: give "mood": "calling" too/,
    );
    [e] = errors(draw({ stage: "toadlet" }));
    assert.match(e!, /prop "stage"/);
  });

  void test("its species round-trip: pinned, drawn by Anuran alone, and the node's props over the build", async () => {
    assert.equal(ASSET_PROPS.Anuran, "asset");
    assert.deepEqual(
      assetNames({
        add: [{ id: "f", use: "Anuran", props: { asset: "common_toad" } }],
      }),
      ["common_toad"],
    );
    for (const name of FROGS) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Anuran");
      // Every grown frog can be cut open.
      assert.deepEqual(s.views, ["lateral", "top", "section"]);
      assert.equal(encodeAsset(s), t, name);
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      const taxon = s.terms!.ncbitaxon![0]!.slice("NCBITaxon:".length);
      assert.ok(TAXA[taxon] !== undefined, name);
      const aquatic = s.body.build.aquatic === true;
      for (const stage of ["egg", "tadpole", "hindlegs", "froglet", "adult"]) {
        for (const view of ["side", "above"]) {
          const f = await drawn({
            asset: name,
            stage,
            view,
            ...(stage === "egg" ? {} : { swim: 0.4 }),
            ...(aquatic || !["froglet", "adult"].includes(stage)
              ? {}
              : { mood: "swimming" }),
          });
          assert.deepEqual(errors(f), [], `${name} ${stage} ${view}`);
        }
      }
      for (const mood of [
        "calm",
        "alert",
        "calling",
        ...(aquatic ? [] : ["defensive"]),
      ]) {
        const f = await drawn({
          asset: name,
          mood,
          ...(aquatic ? {} : { hop: 0.4 }),
        });
        assert.deepEqual(errors(f), [], `${name} ${mood}`);
      }
      // What the species says it has, it draws, at some stage, mood or gait.
      const k = new Set(
        (
          await Promise.all(
            [
              {},
              { mood: "calling" },
              { view: "above" },
              { stage: "egg" },
              { stage: 1.2 },
              { stage: 2 },
              { stage: 2, view: "above" },
            ].map((p) => drawn({ asset: name, ...p })),
          )
        ).flatMap((f) => [...keys(f)]),
      );
      for (const shown of PLAN_SHOWS.Anuran!) {
        const f = await drawn({ asset: name, ...shown });
        if (errors(f).length === 0) {
          keys(f).forEach((key) => k.add(key));
        }
      }
      for (const p of s.parts) {
        assert.ok(k.has(p.key), `${name}.${p.key}`);
      }
    }
    const toad = (JSON.parse(text("common_toad")) as Asset<SpeciesBody>).body
      .build;
    const longer = await drawn({
      asset: "common_toad",
      proportions: { legs: 1.2 },
    });
    assert.deepEqual(
      longer.marks,
      draw(overBuild(toad, { proportions: { legs: 1.2 } })).marks,
    );
    const [e] = errors(await drawn({ asset: "orca" }));
    assert.match(e!, /prop "asset": "orca" is drawn by Cetacean, not Anuran/);
    // A build holds what the animal is, never what it does.
    for (const k of [
      "mood",
      "stage",
      "hop",
      "swim",
      "call",
      "rise",
      "tilt",
      "puff",
      "inflate",
      "view",
      "facing",
    ]) {
      assert.ok(!BUILD_PROPS.Anuran!.includes(k), k);
    }
  });

  void test("every part shows where it meets the bare ground, on dark and on white", async () => {
    // At rest and in every state a species is drawn in; the clawed
    // frog's claws, past its toes, were once black on the dark ground.
    for (const name of FROGS) {
      for (const shown of [{}, ...PLAN_SHOWS.Anuran!]) {
        const f = await drawn({ asset: name, ...shown });
        assert.deepEqual(
          lostOnGround(f),
          [],
          `${name} ${JSON.stringify(shown)}`,
        );
      }
    }
  });

  void test("a frog cut open lies on its back, each organ where a dissection finds it", async () => {
    for (const name of FROGS) {
      const f = await drawn({ asset: name, section: true });
      assert.deepEqual(errors(f), [], name);
      const box = (part: string) => {
        const bs = f.marks
          .filter((m) => m.key.split("/").includes(part))
          .map((m) => exactMarkBox(m));
        assert.ok(bs.length > 0, `${name}.${part}`);
        return {
          x:
            (Math.min(...bs.map((b) => b.x0)) +
              Math.max(...bs.map((b) => b.x1))) /
            2,
          y:
            (Math.min(...bs.map((b) => b.y0)) +
              Math.max(...bs.map((b) => b.y1))) /
            2,
        };
      };
      // It faces right on its back, so its left is the lower side.
      const [heart, liver, gut, bladder, cloaca, stomach, spine] = [
        "heart",
        "liver",
        "smallIntestine",
        "bladder",
        "cloaca",
        "stomach",
        "spine",
      ].map<ReturnType<typeof box>>((p) => box(p));
      assert.ok(heart!.x > liver!.x && liver!.x > gut!.x, name);
      assert.ok(gut!.x > bladder!.x && bladder!.x > cloaca!.x, name);
      assert.ok(stomach!.y < spine!.y, name);
      for (const pair of ["lung", "kidney", "testis", "fatBody"]) {
        assert.ok(box(pair).y > spine!.y, `${name}.${pair}`);
        assert.ok(box(`${pair}2`).y < spine!.y, `${name}.${pair}2`);
      }
      // The testes at the kidneys' fronts, the liver in three lobes.
      assert.ok(box("testis").x > box("kidney").x, name);
      const lobes = f.marks.filter((m) => m.key.split("/").includes("liver"));
      assert.equal(lobes.length, 3, name);
      // Of the drawn hind toes, the fourth is the longest.
      const toe = (i: number) => {
        const b = exactMarkBox(
          f.marks.find(
            (m) => m.key.split("/").slice(-2).join("/") === `hindleg/toe${i}`,
          )!,
        );
        return Math.hypot(b.x1 - b.x0, b.y1 - b.y0);
      };
      for (const i of [0, 1, 2, 4]) {
        assert.ok(toe(3) > toe(i), `${name}: toe ${i + 1} against the fourth`);
      }
    }
    // Pinned, the foot, from the ankle to the fourth toe's tip, is longer
    // than the shank, and its fourth toe the longest, on either side.
    const dist = (a: readonly number[], c: readonly number[]) =>
      Math.hypot(a[0]! - c[0]!, a[1]! - c[1]!, a[2]! - c[2]!);
    for (const side of [-1, 1] as const) {
      const { joints, toes } = pinnedHindLeg([0, 0, 0], side, 1);
      const shank = dist(joints[1]!, joints[2]!);
      const foot = dist(joints[2]!, joints[3]!) + dist(joints[3]!, joints[4]!);
      const tip = toes[3]![1];
      assert.ok(foot + dist(joints[4]!, tip) > 1.4 * shank);
      const lengths = toes.map(([a, c]) => dist(a, c));
      assert.deepEqual(
        lengths.map((_, i) => i).toSorted((a, c) => lengths[c]! - lengths[a]!),
        [3, 2, 4, 1, 0],
        "the fourth, third, fifth, second and first",
      );
      // Fanned modestly: the first and fifth toes within 90 degrees.
      const dir = (i: number) => {
        const [a, c] = toes[i]!;
        const l = dist(a, c);
        return [(c[0] - a[0]) / l, (c[1] - a[1]) / l];
      };
      const [d0, d4] = [dir(0), dir(4)];
      assert.ok(
        d0[0]! * d4[0]! + d0[1]! * d4[1]! > 0,
        "fanned under 90 degrees",
      );
    }
    // Grown, still, and from below: what else is asked is refused in words.
    for (const [given, said] of [
      [{ stage: "tadpole" }, /prop "section": .*grown frog.*"stage": "adult"/],
      [{ view: "above" }, /prop "view": .*from below/],
      [{ hop: 0.5 }, /prop "hop": a frog cut open lies still/],
      [{ mood: "calling" }, /prop "mood": a frog cut open lies still/],
    ] as const) {
      const props = { asset: "american_bullfrog", section: true, ...given };
      assert.match(errors(await drawn(props))[0]!, said);
    }
  });
});
