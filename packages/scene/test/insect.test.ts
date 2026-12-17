import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { builtByCount, testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { ASSET_PROPS, assetNames, encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import type { SpeciesBody } from "../src/species.ts";
import {
  BUILD_PROPS,
  PLAN_PARTS,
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

const INSECTS = [
  "western_honey_bee",
  "monarch_butterfly",
  "seven_spot_ladybird",
  "red_wood_ant",
  "common_green_darner",
];

const PINS: AssetTable = Object.fromEntries(
  [...INSECTS, "emperor_scorpion"].map((n) => [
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

  void test("a frame of a walk or a wingbeat builds the legs or the wings, the body kept", async () => {
    // A walk moves only the legs and a wingbeat only the wings and
    // halteres: the head, thorax and abdomen are kept apart from both
    // counts and a frame builds what moves, well under a phone's 12,500.
    for (const asset of INSECTS) {
      for (const view of ["side", "above"]) {
        // A worker ant has no wings to beat.
        for (const count of asset === "red_wood_ant"
          ? ["stride"]
          : ["stride", "flap"]) {
          const { made, errors } = await builtByCount(
            "Insect",
            { asset, view },
            count,
            PINS,
          );
          const name = `${asset} ${view} ${count}`;
          assert.deepEqual(errors, [], name);
          assert.ok(made < 6000, `${name}: ${made}`);
        }
      }
    }
  });

  void test("a frame of flying, spreading, rising or curling builds the legs, wings or plates, the body moved", async () => {
    // Flying or spreading moves only the legs and wings, which are slots;
    // rising moves the body up whole, the drawing kept and moved, and the
    // legs reach down from it to the ground; curling moves only the
    // plates, carried from points of the curl, and the sting.
    for (const asset of INSECTS) {
      for (const view of ["side", "above"]) {
        for (const drive of asset === "red_wood_ant"
          ? ["raise", "curl"]
          : ["fly", "spread", "raise", "curl"]) {
          const { made, errors } = await builtByCount(
            "Insect",
            { asset, view },
            drive,
            PINS,
          );
          const name = `${asset} ${view} ${drive}`;
          assert.deepEqual(errors, [], name);
          assert.ok(made < 12500, `${name}: ${made}`);
        }
      }
    }
  });
});
